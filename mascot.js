/* coffeetalking mascot: a 3D squirrel who plants coffee beans.
 *
 * Usage (ES module, no build step):
 *   <script type="module" src="mascot.js"></script>
 *   const m = CoffeeMascot.create(el, { expression: 'neutral', growth: 0.3 });
 *   m.setExpression('happy');            // neutral | happy | excited | thinking | sleepy
 *   await m.play('plant');               // wave | cheer | think | write | plant | water | celebrate | sleep
 *   m.setGrowth(0.5);                    // 0..1, the sprout on its head (1 = ripe coffee cherries)
 *   m.destroy();
 * The global CoffeeMascot appears once this module has loaded; listen for
 * the 'coffeemascot:ready' event on window if your code may run first.
 *
 * The model is built from simple shapes so it can be tuned here. A sculpted GLB model
 * can later replace buildModel() while keeping the same API. */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

export const EXPRESSIONS = ['neutral', 'happy', 'excited', 'thinking', 'sleepy'];
export const ACTIONS = ['wave', 'cheer', 'think', 'write', 'plant', 'water', 'celebrate', 'sleep'];

const P = {
  fur: 0xa65c33, furDeep: 0x83472a, stripe: 0x5e321d, cream: 0xfbe5c8, innerEar: 0xf3a796,
  blush: 0xf59a8c, eye: 0x22120a, dark: 0x3a2015, mouth: 0x7c2b25, tongue: 0xf27e74,
  leaf: 0x7fae4e, cherry: 0xc9372f, bean: 0x6a3a20, seam: 0xe9c79a, soil: 0x6b4226,
  book: 0x6b4226, page: 0xfffaf0, pencil: 0xf2c14e, can: 0x7d9ee6
};

const EXPR = {
  neutral:  { eyes: 'open',   mouth: 'smile', blush: 0.5,  eyeScale: 1 },
  happy:    { eyes: 'happy',  mouth: 'open',  blush: 0.75, eyeScale: 1 },
  excited:  { eyes: 'open',   mouth: 'open',  blush: 0.8,  eyeScale: 1.14 },
  thinking: { eyes: 'open',   mouth: 'o',     blush: 0.4,  eyeScale: 0.95, tilt: 0.14 },
  sleepy:   { eyes: 'sleepy', mouth: 'small', blush: 0.45, eyeScale: 1, droop: 0.18, zzz: true }
};

const LIGHTS = {
  dawn:  { sky: 0xffe4d0, ground: 0x9a7352, hemi: 1.4, key: 0xffc89a, keyI: 2.2, rim: 0xffb38a, rimI: 1.4, fillI: 0.6 },
  day:   { sky: 0xfff4e2, ground: 0x9a7352, hemi: 1.6, key: 0xffe6c4, keyI: 2.4, rim: 0xffd27a, rimI: 1.5, fillI: 0.7 },
  dusk:  { sky: 0xffd0b4, ground: 0x6a5060, hemi: 1.15, key: 0xffa070, keyI: 2.0, rim: 0x9fa8ff, rimI: 1.2, fillI: 0.5 },
  night: { sky: 0x8ea0ff, ground: 0x202840, hemi: 0.6, key: 0x9fb4ff, keyI: 0.7, rim: 0xffd98a, rimI: 1.0, fillI: 0.25 }
};

const ease = {
  inOut: (x) => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2,
  outBack: (x) => 1 + 2.7 * Math.pow(x - 1, 3) + 1.7 * Math.pow(x - 1, 2),
  hop: (x) => Math.sin(Math.PI * Math.min(1, Math.max(0, x)))
};
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const seg = (p, a, b) => clamp01((p - a) / (b - a)); // progress of p within [a, b]

function textTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const paint = () => { ctx.clearRect(0, 0, w, h); draw(ctx, w, h); tex.needsUpdate = true; };
  paint();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(paint);
  return tex;
}

export function createMascot(container, options = {}) {
  const opts = Object.assign({
    expression: 'neutral', growth: 0.35, turn: -0.3, holdBean: true,
    interactive: true, fallbackSrc: null,
    framing: 'full',      // 'full' = the whole squirrel and tail · 'portrait' = head and chest, for profile pictures
    pixelRatio: null      // null = the screen's own (at most 2)
  }, options);
  const reduceMotion = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const amp = reduceMotion ? 0 : 1;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch (err) {
    return fallback(container, opts);
  }
  renderer.setPixelRatio(opts.pixelRatio || Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:manipulation';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'coffeetalking squirrel mascot');
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 60);
  const portrait = opts.framing === 'portrait';
  const target = portrait ? new THREE.Vector3(0.2, 2.3, 0) : new THREE.Vector3(0.45, 1.9, 0);
  const halfH = portrait ? 1.95 : 2.25, halfW = portrait ? 1.95 : 2.0;
  const camDir = new THREE.Vector3(0.05, 0.08, 1).normalize();

  const hemi = new THREE.HemisphereLight(0xfff4e2, 0x9a7352, 1.6); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffe6c4, 2.4); key.position.set(-4, 6, 6); scene.add(key);
  const fill = new THREE.DirectionalLight(0xfff0dc, 0.7); fill.position.set(5, 2, 5); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffd27a, 1.5); rim.position.set(3, 4, -5); scene.add(rim);

  /* ---------- materials and shape helpers ---------- */
  const furMat = (c, sheen = 0xffe2c0) => new THREE.MeshPhysicalMaterial({
    color: c, roughness: 0.8, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color(sheen)
  });
  const M = {
    fur: furMat(P.fur), furDeep: furMat(P.furDeep), stripe: furMat(P.stripe, 0xc99a74), cream: furMat(P.cream, 0xffffff),
    innerEar: furMat(P.innerEar, 0xffd6cc),
    blush: new THREE.MeshBasicMaterial({ color: P.blush, transparent: true, opacity: 0.5, depthWrite: false }),
    eye: new THREE.MeshPhysicalMaterial({ color: P.eye, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 }),
    shine: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    dark: new THREE.MeshStandardMaterial({ color: P.dark, roughness: 0.45 }),
    mouth: new THREE.MeshStandardMaterial({ color: P.mouth, roughness: 0.6 }),
    tongue: new THREE.MeshStandardMaterial({ color: P.tongue, roughness: 0.5 }),
    tooth: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }),
    leaf: new THREE.MeshStandardMaterial({ color: P.leaf, roughness: 0.5 }),
    cherry: new THREE.MeshPhysicalMaterial({ color: P.cherry, roughness: 0.3, clearcoat: 0.6 }),
    bean: new THREE.MeshStandardMaterial({ color: P.bean, roughness: 0.45 }),
    seam: new THREE.MeshStandardMaterial({ color: P.seam, roughness: 0.6 }),
    soil: new THREE.MeshStandardMaterial({ color: P.soil, roughness: 0.95 }),
    book: new THREE.MeshStandardMaterial({ color: P.book, roughness: 0.7 }),
    pencil: new THREE.MeshStandardMaterial({ color: P.pencil, roughness: 0.5 }),
    can: new THREE.MeshPhysicalMaterial({ color: P.can, roughness: 0.35, clearcoat: 0.5 })
  };
  const geos = new Map();
  const sphereGeo = (n) => { if (!geos.has(n)) geos.set(n, new THREE.SphereGeometry(1, n, Math.round(n * 0.75))); return geos.get(n); };
  const blob = (parent, mat, pos, scl, n = 32, rot) => {
    const m = new THREE.Mesh(sphereGeo(n), mat);
    m.position.set(pos[0], pos[1], pos[2]); m.scale.set(scl[0], scl[1], scl[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(m); return m;
  };
  const tube = (parent, mat, pts, r, caps = true) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, r, 8, false), mat));
    if (caps) { blob(g, mat, pts[0], [r, r, r], 10); blob(g, mat, pts[pts.length - 1], [r, r, r], 10); }
    parent.add(g); return g;
  };

  /* ---------- model ---------- */
  const root = new THREE.Group(); root.rotation.y = opts.turn; scene.add(root);

  // soft contact shadow
  const shadowTex = textTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(60,35,20,0.32)'); g.addColorStop(1, 'rgba(60,35,20,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.2),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.set(0.35, 0.005, 0); scene.add(shadow);

  const hips = new THREE.Group(); root.add(hips);
  for (const s of [-1, 1]) blob(root, M.furDeep, [s * 0.36, 0.17, 0.24], [0.3, 0.17, 0.38]); // feet
  blob(hips, M.fur, [0, 1.02, 0], [0.8, 0.84, 0.7], 40);           // body
  blob(hips, M.cream, [0, 0.95, 0.4], [0.54, 0.6, 0.34], 32);      // belly
  for (const s of [-1, 1]) blob(hips, M.fur, [s * 0.42, 0.5, 0.18], [0.32, 0.3, 0.34]); // haunches

  // tail: a chain of soft spheres; the upper half bends on its own for a fluffy follow-through
  const tailPivot = new THREE.Group(); tailPivot.position.set(0.45, 0.7, -0.5); hips.add(tailPivot);
  const tailCurve = new THREE.CatmullRomCurve3([
    [0, 0, 0], [0.55, 0.05, -0.1], [1.1, 0.5, -0.2], [1.3, 1.15, -0.25], [1.25, 1.75, -0.25],
    [0.95, 2.05, -0.2], [0.62, 1.9, -0.15], [0.6, 1.55, -0.1], [0.85, 1.45, -0.05]
  ].map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const SPLIT = 0.4;
  const tailTip = new THREE.Group(); tailTip.position.copy(tailCurve.getPointAt(SPLIT)); tailPivot.add(tailTip);
  const TAIL_N = 72;
  for (let i = 0; i < TAIL_N; i++) {
    const t = i / (TAIL_N - 1);
    const r = 0.28 + 0.24 * Math.sin(Math.PI * t) + 0.08 * t;
    const p = tailCurve.getPointAt(t);
    const parent = t < SPLIT ? tailPivot : tailTip;
    const local = t < SPLIT ? p : p.clone().sub(tailTip.position);
    blob(parent, M.fur, [local.x, local.y, local.z], [r, r, r * 0.92], 20);
    // a soft cream band on the inside of the curl, fading in and out at its ends
    const band = Math.sin(Math.PI * seg(t, 0.2, 0.88));
    if (band > 0.05) blob(parent, M.cream, [local.x, local.y, local.z + r * 0.42], [r * 0.5 * band, r * 0.5 * band, r * 0.55], 16);
  }

  // arms: pivot at the shoulder, pointing down; rotation.x < 0 swings forward, rotation.z > 0 swings to +x
  const arms = {};
  for (const [name, s] of [['armL', -1], ['armR', 1]]) {
    const arm = new THREE.Group(); arm.position.set(s * 0.6, 1.42, 0.18); hips.add(arm);
    const cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.36, 6, 16), M.fur);
    cap.position.y = -0.25; arm.add(cap);
    blob(arm, M.fur, [0, -0.56, 0], [0.16, 0.15, 0.15], 24);
    arms[name] = arm;
  }

  // head
  const neck = new THREE.Group(); neck.position.set(0, 1.62, 0.04); hips.add(neck);
  const head = new THREE.Group(); neck.add(head);
  const HC = new THREE.Vector3(0, 0.85, 0), HR = new THREE.Vector3(1.05, 0.93, 0.88);
  blob(head, M.fur, [HC.x, HC.y, HC.z], [HR.x, HR.y, HR.z], 56);
  const onHead = (dx, dy, dz, inset) => {
    const d = new THREE.Vector3(dx, dy, dz).normalize();
    const k = 1 / Math.sqrt((d.x / HR.x) ** 2 + (d.y / HR.y) ** 2 + (d.z / HR.z) ** 2);
    return { pos: d.clone().multiplyScalar(k - inset).add(HC), d };
  };
  // chipmunk stripes lying on the crown
  for (const [dx, sx, sy, rz] of [[0, 0.08, 0.24, 0], [-0.3, 0.055, 0.18, 0.22], [0.3, 0.055, 0.18, -0.22]]) {
    const { pos, d } = onHead(dx, 0.85, 0.75, 0.045);
    blob(head, M.stripe, [pos.x, pos.y, pos.z], [sx, sy, 0.065], 20, [-Math.atan2(d.y, d.z), 0, rz]);
  }
  // cream face: cheeks, muzzle and soft eye patches
  for (const s of [-1, 1]) {
    blob(head, M.cream, [s * 0.36, 0.55, 0.52], [0.46, 0.37, 0.38], 32);
    blob(head, M.cream, [s * 0.37, 0.93, 0.55], [0.3, 0.31, 0.3], 28);
  }
  blob(head, M.cream, [0, 0.56, 0.62], [0.4, 0.26, 0.3], 28);
  const blushes = [-1, 1].map((s) => blob(head, M.blush, [s * 0.6, 0.56, 0.82], [0.15, 0.09, 0.05], 20, [0, s * 0.5, 0]));
  blob(head, M.dark, [0, 0.7, 0.9], [0.1, 0.07, 0.06], 20); // nose

  // ears
  const ears = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group(); ear.position.set(s * 0.6, 1.6, 0); ear.rotation.z = -s * 0.32; head.add(ear);
    blob(ear, M.fur, [0, 0, 0], [0.3, 0.36, 0.2], 28);
    blob(ear, M.innerEar, [0, -0.01, 0.13], [0.18, 0.24, 0.07], 20);
    ears.push(ear);
  }

  // eyes: open (glossy with two highlights), happy arcs, sleepy arcs
  const eyes = [];
  for (const s of [-1, 1]) {
    const g = new THREE.Group(); g.position.set(s * 0.37, 0.93, 0.84); g.rotation.y = s * 0.28; head.add(g);
    const open = new THREE.Group(); g.add(open);
    blob(open, M.eye, [0, 0, 0], [0.2, 0.25, 0.11], 32);
    blob(open, M.shine, [-0.06, 0.09, 0.09], [0.065, 0.075, 0.03], 16);
    blob(open, M.shine, [0.07, -0.08, 0.085], [0.03, 0.035, 0.02], 12);
    const happy = tube(g, M.dark, [[-0.13, -0.03, 0.06], [0, 0.07, 0.09], [0.13, -0.03, 0.06]], 0.03);
    const sleepy = tube(g, M.dark, [[-0.13, 0.03, 0.06], [0, -0.04, 0.09], [0.13, 0.03, 0.06]], 0.028);
    eyes.push({ open, happy, sleepy });
  }

  // mouths
  const mouthG = new THREE.Group(); mouthG.position.set(0, 0.5, 0.915); head.add(mouthG);
  tube(mouthG, M.dark, [[0, 0.17, -0.01], [0, 0.08, 0.005]], 0.016); // philtrum
  const mouths = {
    smile: tube(mouthG, M.dark, [[-0.14, 0.05, -0.01], [-0.07, 0, 0.01], [0, -0.02, 0.015], [0.07, 0, 0.01], [0.14, 0.05, -0.01]], 0.022),
    open: new THREE.Group(),
    o: new THREE.Group(),
    small: tube(mouthG, M.dark, [[-0.05, 0.01, 0], [0, -0.012, 0.01], [0.05, 0.01, 0]], 0.018)
  };
  mouthG.add(mouths.open, mouths.o);
  blob(mouths.open, M.mouth, [0, -0.04, 0], [0.13, 0.11, 0.05], 24);
  blob(mouths.open, M.tongue, [0, -0.09, 0.02], [0.08, 0.045, 0.03], 16);
  for (const s of [-1, 1]) {
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.055, 0.02), M.tooth);
    tooth.position.set(s * 0.025, 0.045, 0.035); mouths.open.add(tooth);
  }
  blob(mouths.o, M.mouth, [0, -0.02, 0], [0.055, 0.065, 0.04], 16);

  // sprout on the head: grows with the learner's progress
  const sprout = new THREE.Group(); sprout.position.set(0, 1.74, 0.02); head.add(sprout);
  function buildSprout(group, mat) {
    const stem = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 1, 4, 8), mat);
    group.add(stem);
    const leaves = [-1, 1].map((s) => {
      const pivot = new THREE.Group(); group.add(pivot);
      blob(pivot, mat, [s * 0.16, 0.03, 0], [0.17, 0.08, 0.05], 20, [0, 0, -s * 0.35]);
      return pivot;
    });
    const cherries = [-1, 1].map((s) => blob(group, M.cherry, [s * 0.06, 0, 0.07], [0.06, 0.06, 0.06], 16));
    return { stem, leaves, cherries };
  }
  function sizeSprout(sp, g) {
    const h = 0.14 + 0.24 * g, ls = 0.55 + 0.65 * g;
    sp.stem.scale.set(1, h, 1); sp.stem.position.y = h / 2;
    sp.leaves.forEach((l) => { l.position.y = h; l.scale.setScalar(ls); });
    sp.cherries.forEach((c) => { c.position.y = h * 0.7; c.visible = g >= 1; });
  }
  const headSprout = buildSprout(sprout, M.leaf);
  let growth = clamp01(opts.growth);
  sizeSprout(headSprout, growth);

  /* ---------- props ---------- */
  const bean = new THREE.Group(); bean.position.set(0, 1.33, 0.8); bean.rotation.z = -0.25; hips.add(bean);
  blob(bean, M.bean, [0, 0, 0], [0.2, 0.27, 0.14], 28);
  tube(bean, M.seam, [[0, -0.22, 0.115], [0.04, -0.11, 0.135], [-0.03, 0, 0.14], [0.04, 0.11, 0.135], [0, 0.22, 0.115]], 0.016);
  const beanHome = { pos: bean.position.clone(), rot: bean.rotation.clone() };

  // ground sprout that the squirrel plants and waters
  const plot = new THREE.Group(); plot.position.set(-1.05, 0, 0.85); plot.visible = false; root.add(plot);
  blob(plot, M.soil, [0, 0.02, 0], [0.32, 0.1, 0.26], 24);
  const plotSproutG = new THREE.Group(); plotSproutG.position.y = 0.08; plot.add(plotSproutG);
  const plotSprout = buildSprout(plotSproutG, M.leaf);
  sizeSprout(plotSprout, 0.4);
  plotSproutG.scale.setScalar(0);

  // open diary + pencil
  const diaryTex = textTexture(512, 320, (ctx, w, h) => {
    ctx.fillStyle = '#fffaf0'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#e3d3bd'; ctx.lineWidth = 3;
    for (let y = 90; y < h - 20; y += 44) { ctx.beginPath(); ctx.moveTo(24, y); ctx.lineTo(w / 2 - 20, y); ctx.moveTo(w / 2 + 20, y); ctx.lineTo(w - 24, y); ctx.stroke(); }
    ctx.fillStyle = '#d8c3a5'; ctx.fillRect(w / 2 - 2, 0, 4, h);
    ctx.fillStyle = '#5a3820'; ctx.font = '34px Gaegu, Jua, sans-serif';
    ctx.fillText('오늘의 일기', 36, 70); ctx.fillText('커피를 마셨어요.', w / 2 + 30, 128);
    ctx.fillText('한국어 재미있어요!', w / 2 + 30, 172);
  });
  const diary = new THREE.Group(); diary.position.set(0, 1.12, 0.95); diary.rotation.x = 0.95; diary.visible = false; hips.add(diary);
  const cover = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.03, 0.5), M.book); diary.add(cover);
  const pages = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.45), new THREE.MeshStandardMaterial({ map: diaryTex, roughness: 0.9 }));
  pages.rotation.x = -Math.PI / 2; pages.position.y = 0.02; diary.add(pages);
  const pencil = new THREE.Group(); pencil.position.set(0, -0.6, 0.06); pencil.rotation.set(0.4, 0, 0.6); pencil.visible = false; arms.armR.add(pencil);
  const pBody = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.38, 10), M.pencil); pencil.add(pBody);
  const pTip = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 10), M.dark); pTip.position.y = -0.23; pTip.rotation.x = Math.PI; pencil.add(pTip);

  // watering can, held at the left
  const can = new THREE.Group(); can.position.set(-0.85, 1.1, 0.55); can.visible = false; hips.add(can);
  const canBody = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.28, 20), M.can); can.add(canBody);
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.4, 10), M.can);
  spout.position.set(-0.26, 0.06, 0); spout.rotation.z = Math.PI / 2 + 0.45; can.add(spout);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 8, 20, Math.PI), M.can);
  handle.position.set(0.04, 0.14, 0); can.add(handle);
  const spoutTip = new THREE.Object3D(); spoutTip.position.set(-0.43, 0.15, 0); can.add(spoutTip);

  // the 100-day book
  const bookTex = textTexture(256, 320, (ctx, w, h) => {
    ctx.fillStyle = '#6b4226'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#3e2617'; ctx.fillRect(0, 0, 22, h);
    ctx.fillStyle = '#f3cd8e'; ctx.textAlign = 'center';
    ctx.font = '110px Jua, sans-serif'; ctx.fillText('100', w / 2 + 10, 175);
    ctx.font = '30px Jua, sans-serif'; ctx.fillText('나의 한국어 일기', w / 2 + 10, 240);
  });
  const book = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.78, 0.1), [M.book, M.book, M.book, M.book,
    new THREE.MeshStandardMaterial({ map: bookTex, roughness: 0.7 }), M.book]);
  book.position.set(0, 1.3, 0.9); book.visible = false; hips.add(book);

  /* ---------- particles (confetti, water drops, zzz) ---------- */
  const particles = [];
  const confettiGeo = new THREE.PlaneGeometry(0.08, 0.14);
  const dropGeo = new THREE.SphereGeometry(0.035, 8, 6);
  const zTex = textTexture(64, 64, (ctx) => { ctx.fillStyle = '#8a5a34'; ctx.font = 'bold 48px Jua, sans-serif'; ctx.fillText('z', 16, 48); });
  function spawn(obj, pos, vel, life, extra = {}) {
    obj.position.copy(pos);
    obj.userData = { v: vel, life, age: 0, gravity: extra.gravity ?? -5, spin: extra.spin || 0, fade: !!extra.fade };
    scene.add(obj); particles.push(obj);
  }
  function confettiBurst(origin) {
    if (!amp) return;
    const colors = [0xe9b872, 0x7fae4e, 0xf59a8c, 0x7d9ee6, 0xf2c14e];
    for (let i = 0; i < 46; i++) {
      const m = new THREE.Mesh(confettiGeo, new THREE.MeshBasicMaterial({ color: colors[i % colors.length], side: THREE.DoubleSide, transparent: true }));
      const a = Math.random() * Math.PI * 2, sp = 1.5 + Math.random() * 2.2;
      spawn(m, origin, new THREE.Vector3(Math.cos(a) * sp * 0.6, 3 + Math.random() * 2.5, Math.sin(a) * sp * 0.4), 2.4, { gravity: -4.2, spin: 6 + Math.random() * 6, fade: true });
    }
  }
  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const o = particles[i], u = o.userData;
      u.age += dt; u.v.y += u.gravity * dt; o.position.addScaledVector(u.v, dt);
      if (u.spin) { o.rotation.x += u.spin * dt; o.rotation.y += u.spin * 0.7 * dt; }
      if (u.fade && o.material) o.material.opacity = 1 - clamp01(u.age / u.life);
      if (u.age >= u.life) { scene.remove(o); if (o.material) o.material.dispose(); particles.splice(i, 1); }
    }
  }
  const tmpV = new THREE.Vector3();

  /* ---------- expression ---------- */
  let baseExpression = EXPR[opts.expression] ? opts.expression : 'neutral';
  let expression = baseExpression;
  function applyExpression(name) {
    expression = EXPR[name] ? name : 'neutral';
    const e = EXPR[expression];
    eyes.forEach((x) => { x.open.visible = e.eyes === 'open'; x.happy.visible = e.eyes === 'happy'; x.sleepy.visible = e.eyes === 'sleepy'; });
    Object.entries(mouths).forEach(([k, m]) => { m.visible = k === e.mouth; });
    M.blush.opacity = e.blush;
  }
  applyExpression(expression);

  /* ---------- actions ---------- */
  let holdBean = !!opts.holdBean;
  function basePose() {
    const e = EXPR[expression];
    return {
      armL: holdBean ? { x: -1.25, z: 0.55 } : { x: -0.2, z: -0.22 },
      armR: holdBean ? { x: -1.25, z: -0.55 } : { x: -0.2, z: 0.22 },
      headX: e.droop || 0, headZ: e.tilt || 0, lean: 0, jump: 0, spin: 0, squash: 0, look: 1, wag: 1, armK: 10
    };
  }
  function resetProps() {
    if (bean.parent !== hips) hips.attach(bean);
    bean.position.copy(beanHome.pos); bean.rotation.copy(beanHome.rot); bean.scale.setScalar(1);
    bean.visible = holdBean;
    diary.visible = false; pencil.visible = false; can.visible = false; can.rotation.set(0, 0, 0); book.visible = false;
  }
  resetProps();
  const ACT = {
    wave: () => ({ dur: 1.9, start() { bean.visible = false; applyExpression('happy'); },
      update(p, e, pose) {
        pose.armR = { x: -0.25, z: 2.45 + 0.35 * Math.sin(e * 13) * amp }; pose.armK = 16;
        pose.headZ = 0.1 * Math.sin(e * 6.5) * amp; pose.wag = 2.2;
      } }),
    cheer: () => ({ dur: 1.7, start() { bean.visible = false; applyExpression('happy'); },
      update(p, e, pose) {
        const pump = 0.2 * Math.sin(e * 12) * amp;
        pose.armL = { x: -0.3, z: -2.55 - pump }; pose.armR = { x: -0.3, z: 2.55 + pump }; pose.armK = 16;
        const hop = Math.abs(Math.sin(Math.PI * p * 2));
        pose.jump = 0.38 * hop * amp; pose.squash = (hop < 0.15 ? -0.06 : 0.03) * amp; pose.wag = 2.6;
      } }),
    think: () => ({ dur: 2.6, start() { bean.visible = false; applyExpression('thinking'); },
      update(p, e, pose) {
        pose.armR = { x: -2.05, z: -0.75 }; pose.armL = { x: -1.0, z: 0.7 };
        pose.headZ = 0.2; pose.headX = -0.12; pose.look = 0.2; pose.wag = 0.5;
      } }),
    write: () => ({ dur: 3.4, start() { bean.visible = false; diary.visible = true; pencil.visible = true; applyExpression('neutral'); },
      update(p, e, pose) {
        pose.armL = { x: -1.0, z: 0.45 };
        pose.armR = { x: -0.95 + 0.07 * Math.sin(e * 17) * amp, z: -0.32 + 0.12 * Math.sin(e * 5) * amp }; pose.armK = 16;
        pose.headX = 0.32; pose.look = 0.15; pose.headZ = 0.06 * Math.sin(e * 1.8) * amp;
        if (p > 0.82) applyExpression('happy');
      } }),
    plant: () => {
      let planted = false;
      return { dur: 3.6,
        start() { plot.visible = true; plotSproutG.scale.setScalar(0); sizeSprout(plotSprout, 0.4); root.attach(bean); applyExpression('neutral'); },
        update(p, e, pose) {
          const a = ease.inOut(seg(p, 0, 0.38));
          pose.armL = { x: -0.7, z: 0.15 }; pose.armR = { x: -0.7, z: -0.15 };
          pose.lean = 0.28 * ease.hop(seg(p, 0, 0.6)); pose.squash = -0.08 * ease.hop(seg(p, 0, 0.6)) * amp;
          pose.headX = 0.3 * ease.hop(seg(p, 0, 0.62));
          // the bean travels from the chest down into the soil
          tmpV.set(plot.position.x, 0.28 - 0.25 * seg(p, 0.38, 0.5), plot.position.z);
          bean.position.lerpVectors(bean.userData.from || (bean.userData.from = bean.position.clone()), tmpV, a);
          if (p > 0.38) bean.position.y = tmpV.y;
          bean.visible = p < 0.5;
          const g = seg(p, 0.55, 0.85);
          plotSproutG.scale.setScalar(g > 0 ? Math.max(0, ease.outBack(g)) : 0);
          if (p > 0.55 && !planted) { planted = true; applyExpression('happy'); }
          if (p > 0.7) { pose.jump = 0.22 * ease.hop(seg(p, 0.7, 0.92)) * amp; pose.wag = 2.4; pose.armL = { x: -0.3, z: -2.4 }; pose.armR = { x: -0.3, z: 2.4 }; }
        },
        end() { delete bean.userData.from; } };
    },
    water: () => {
      let dropT = 0;
      return { dur: 3.2,
        start() {
          bean.visible = false; can.visible = true; applyExpression('happy');
          if (!plot.visible || plotSproutG.scale.x < 0.5) { plot.visible = true; plotSproutG.scale.setScalar(0.7); }
          this.g0 = plotSproutG.scale.x;
        },
        update(p, e, pose, dt) {
          pose.armL = { x: -1.15, z: -0.35 }; pose.armR = { x: -0.4, z: 0.25 };
          pose.headX = 0.18; pose.headZ = -0.08; pose.look = 0.2;
          const tilt = 0.75 * ease.hop(seg(p, 0.1, 0.85));
          can.rotation.z = tilt;
          if (tilt > 0.5 && amp) {
            dropT += dt;
            while (dropT > 0.05) {
              dropT -= 0.05;
              spoutTip.getWorldPosition(tmpV);
              spawn(new THREE.Mesh(dropGeo, new THREE.MeshBasicMaterial({ color: 0x8fb6f0, transparent: true })),
                tmpV.clone(), new THREE.Vector3(-0.4 + Math.random() * 0.2, -0.4, Math.random() * 0.2), 0.7, { gravity: -6, fade: true });
            }
          }
          plotSproutG.scale.setScalar(this.g0 + (1.3 - this.g0) * ease.inOut(seg(p, 0.35, 0.95)));
          plotSprout.leaves.forEach((l, i) => { l.rotation.z = 0.15 * Math.sin(e * 9 + i) * amp; });
        } };
    },
    celebrate: () => {
      let burst = false;
      return { dur: 4.4,
        start() { bean.visible = false; applyExpression('excited'); },
        update(p, e, pose) {
          if (!burst) { burst = true; neck.getWorldPosition(tmpV); tmpV.y += 1.2; confettiBurst(tmpV.clone()); }
          if (p < 0.5) {
            const q = seg(p, 0, 0.5);
            pose.armL = { x: -0.3, z: -2.6 }; pose.armR = { x: -0.3, z: 2.6 }; pose.armK = 14;
            pose.jump = 0.42 * Math.abs(Math.sin(Math.PI * q * 2)) * amp;
            pose.spin = Math.PI * 2 * ease.inOut(seg(q, 0.25, 0.85)) * amp;
            pose.wag = 3;
          } else {
            if (!book.visible) { book.visible = true; applyExpression('happy'); }
            pose.armL = { x: -1.35, z: 0.6 }; pose.armR = { x: -1.35, z: -0.6 };
            pose.headZ = 0.12 * Math.sin(e * 4) * amp; pose.wag = 2;
            book.rotation.z = 0.08 * Math.sin(e * 4) * amp;
          }
        } };
    },
    sleep: () => ({ dur: 4, start() { applyExpression('sleepy'); },
      update(p, e, pose) { pose.headX = 0.26; pose.look = 0; pose.wag = 0.3; } })
  };

  let active = null;
  let clockT = 0;
  function finishActive() {
    if (!active) return;
    const a = active; active = null;
    if (a.def.end) a.def.end();
    resetProps(); applyExpression(baseExpression);
    a.resolve(a.name);
    container.dispatchEvent(new CustomEvent('mascot:actionend', { detail: a.name }));
  }
  function play(name) {
    if (!ACT[name]) return Promise.resolve(null);
    finishActive();
    if (name !== 'plant' && name !== 'water') plot.visible = false;
    return new Promise((resolve) => {
      const def = ACT[name]();
      active = { name, def, t0: clockT, resolve };
      if (def.start) def.start();
      wake();
    });
  }

  /* ---------- pointer look + click reaction ---------- */
  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  function onPointer(ev) {
    const r = container.getBoundingClientRect();
    if (!r.width) return;
    look.tx = Math.max(-1, Math.min(1, (ev.clientX - (r.left + r.width / 2)) / (r.width * 1.2)));
    look.ty = Math.max(-1, Math.min(1, (ev.clientY - (r.top + r.height * 0.35)) / (r.height * 1.2)));
  }
  function onClick() { if (!active) play(Math.random() < 0.5 ? 'wave' : 'cheer'); }
  if (opts.interactive) {
    window.addEventListener('pointermove', onPointer, { passive: true });
    canvas.addEventListener('click', onClick);
    canvas.style.cursor = 'pointer';
  }

  /* ---------- sizing ---------- */
  function fit() {
    const w = container.clientWidth || 300, h = container.clientHeight || 300;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dist = Math.max(halfH / tanH, halfW / (tanH * camera.aspect)) * 1.04;
    camera.position.copy(target).addScaledVector(camDir, dist);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    wake();
  }
  const ro = new ResizeObserver(fit); ro.observe(container);

  /* ---------- loop (pauses when off screen or tab hidden) ---------- */
  let raf = 0, last = performance.now(), destroyed = false;
  const onScreen = () => {
    const r = container.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  };
  const io = new IntersectionObserver(() => wake());
  io.observe(container);
  const onVis = () => wake();
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('scroll', onVis, { passive: true });
  function wake() { if (!raf && !destroyed && !document.hidden && onScreen()) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  const cur = { armL: { x: -1.25, z: 0.55 }, armR: { x: -1.25, z: -0.55 }, headX: 0, headY: 0, headZ: 0, lean: 0, jump: 0, spin: 0, wag: 1 };
  let nextBlink = 1.5, blinkAt = -1, nextTwitch = 3, twitchAt = -1, twitchEar = 0, zTimer = 0;

  function frame(now) {
    raf = 0;
    if (destroyed || document.hidden || !onScreen()) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now; clockT += dt;
    const t = clockT;
    const pose = basePose();
    if (active) {
      const e = t - active.t0, p = clamp01(e / active.def.dur);
      active.def.update.call(active.def, p, e, pose, dt);
      if (p >= 1) finishActive();
    }
    const k = 1 - Math.exp(-dt * pose.armK), ks = 1 - Math.exp(-dt * 8);
    for (const side of ['armL', 'armR']) {
      cur[side].x += (pose[side].x - cur[side].x) * k; cur[side].z += (pose[side].z - cur[side].z) * k;
      arms[side].rotation.set(cur[side].x, 0, cur[side].z);
    }
    look.x += (look.tx - look.x) * ks; look.y += (look.ty - look.y) * ks;
    cur.headY += (look.x * 0.4 * pose.look - cur.headY) * ks;
    cur.headX += (pose.headX + look.y * 0.18 * pose.look - cur.headX) * ks;
    cur.headZ += (pose.headZ - cur.headZ) * ks;
    head.rotation.set(cur.headX, cur.headY, cur.headZ);
    cur.lean += (pose.lean - cur.lean) * ks; hips.rotation.x = cur.lean;
    cur.jump += (pose.jump - cur.jump) * Math.min(1, k * 1.6); root.position.y = cur.jump;
    cur.spin += (pose.spin - cur.spin) * Math.min(1, k * 1.6); root.rotation.y = opts.turn + cur.spin;
    shadow.scale.setScalar(1 - cur.jump * 0.6);

    const breath = Math.sin(t * 2.2) * amp;
    const sq = pose.squash + 0.012 * breath * (expression === 'sleepy' ? 2 : 1);
    hips.scale.set(1 - sq * 0.6, 1 + sq, 1 - sq * 0.6);

    cur.wag += (pose.wag - cur.wag) * ks;
    const wf = 1.7 + cur.wag * 0.8;
    tailPivot.rotation.z = 0.06 * cur.wag * Math.sin(t * wf) * amp;
    tailPivot.rotation.x = 0.04 * Math.sin(t * 1.1) * amp;
    tailTip.rotation.z = 0.13 * cur.wag * Math.sin(t * wf - 0.9) * amp;

    headSprout.leaves.forEach((l, i) => { l.rotation.z = 0.08 * Math.sin(t * 2 + i * 1.3) * amp; });

    // blink (only with open eyes)
    if (t > nextBlink) { blinkAt = t; nextBlink = t + 2.5 + Math.random() * 3; }
    const bp = blinkAt >= 0 ? (t - blinkAt) / 0.14 : 2;
    const lid = bp < 1 ? 1 - 0.9 * Math.sin(Math.PI * bp) : 1;
    const es = EXPR[expression].eyeScale;
    eyes.forEach((x) => x.open.scale.set(es, es * lid, es));

    // ear twitch
    if (amp && t > nextTwitch) { twitchAt = t; twitchEar = Math.random() < 0.5 ? 0 : 1; nextTwitch = t + 4 + Math.random() * 4; }
    const tp = twitchAt >= 0 ? (t - twitchAt) / 0.3 : 2;
    ears.forEach((ear, i) => { ear.rotation.x = i === twitchEar && tp < 1 ? -0.35 * Math.sin(Math.PI * tp) : 0; });

    // sleepy zzz
    if (EXPR[expression].zzz && amp) {
      zTimer -= dt;
      if (zTimer <= 0) {
        zTimer = 1.1;
        const z = new THREE.Sprite(new THREE.SpriteMaterial({ map: zTex, transparent: true, depthWrite: false }));
        z.scale.setScalar(0.4); neck.getWorldPosition(tmpV); tmpV.add(new THREE.Vector3(0.9, 1.7, 0.3));
        spawn(z, tmpV.clone(), new THREE.Vector3(0.25, 0.5, 0), 2, { gravity: 0, fade: true });
      }
    }
    updateParticles(dt);

    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  fit();

  /* ---------- public API ---------- */
  return {
    canvas,
    get expression() { return baseExpression; },
    setExpression(name) { baseExpression = EXPR[name] ? name : 'neutral'; if (!active) applyExpression(baseExpression); wake(); },
    play,
    stop: finishActive,
    setGrowth(g) { growth = clamp01(g); sizeSprout(headSprout, growth); wake(); },
    setHoldBean(v) { holdBean = !!v; if (!active) bean.visible = holdBean; wake(); },
    // draw the current pose right now and hand back the canvas (read it in the same task, e.g. drawImage / toDataURL)
    snapshot() { renderer.render(scene, camera); return canvas; },
    setShadow(v) { shadow.visible = !!v; wake(); },
    // match the light of the scene around it: 'dawn' | 'day' | 'dusk' | 'night'
    setTimeOfDay(tod) {
      const L = LIGHTS[tod] || LIGHTS.day;
      hemi.color.setHex(L.sky); hemi.groundColor.setHex(L.ground); hemi.intensity = L.hemi;
      key.color.setHex(L.key); key.intensity = L.keyI;
      rim.color.setHex(L.rim); rim.intensity = L.rimI; fill.intensity = L.fillI;
      wake();
    },
    lookAt(x, y) { look.tx = Math.max(-1, Math.min(1, x)); look.ty = Math.max(-1, Math.min(1, y)); wake(); },
    destroy() {
      destroyed = true; if (raf) cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('scroll', onVis);
      window.removeEventListener('pointermove', onPointer); canvas.removeEventListener('click', onClick);
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach((x) => { if (x.map) x.map.dispose(); x.dispose(); }); });
      renderer.dispose(); canvas.remove();
    }
  };
}

function fallback(container, opts) {
  if (opts.fallbackSrc) {
    const img = document.createElement('img');
    img.src = opts.fallbackSrc; img.alt = 'coffeetalking squirrel mascot';
    img.style.cssText = 'display:block;width:100%;height:100%;object-fit:contain';
    container.appendChild(img);
  }
  const noop = () => {};
  return { canvas: null, expression: 'neutral', setExpression: noop, play: () => Promise.resolve(null), stop: noop,
    setGrowth: noop, setHoldBean: noop, setTimeOfDay: noop, lookAt: noop, snapshot: () => null, setShadow: noop, destroy: () => { container.innerHTML = ''; } };
}

window.CoffeeMascot = { create: createMascot, EXPRESSIONS, ACTIONS };
window.dispatchEvent(new Event('coffeemascot:ready'));
