/* coffeetalking Land — one hexagon island, one tile per learner.
   Drawn on a <canvas> in a 3/4 view: each tile has a top and an earthy side, the coast has sand and shallow water,
   and every learner's own coffee tree stands on their tile (the same tree as on their Home page).
   Each country's capital tile holds its village: flag → hut (10 diaries) → roastery (50) → café (150) → clock tower (500).
   Drag to move around, pinch / Ctrl+scroll / double-click / the buttons to zoom, tap a tile to see what's on it.
   Data: land_map() in supabase/013_coffeetalking_land.sql. The island shape is the same formula as there.

   CoffeeLand.create(opts) -> land
     opts: { data, mine:'Japan', compact, claim:false, onSelect(info) }
     land.el                       the element to place on the page (keep it: moving it keeps the camera)
     land.update(opts)             new data / claim mode
     land.flyTo(q, r, zoomed)      move the camera to a tile
     land.select(q, r)             select a tile (and report it through onSelect)
     land.zoom(+1 | -1)
   Also: CoffeeLand.islandTiles(), CoffeeLand.anchor(lon, lat), CoffeeLand.LEVELS, CoffeeLand.levelOf(diaries)
   Exposes window.CoffeeLand. */
(function () {
  'use strict';
  const SQ3 = Math.sqrt(3), TILT = 0.62, THICK = 0.5;
  const DIRS = [[0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1], [1, 0]];   // neighbour across edge i (corner i → corner i+1)
  const LEVELS = [
    { at: 0,   key: 'flag',   name: 'Flag',        ko: '깃발',   icon: '🚩' },
    { at: 10,  key: 'hut',    name: 'Hut',         ko: '오두막', icon: '🛖' },
    { at: 50,  key: 'roast',  name: 'Roastery',    ko: '로스터리', icon: '🔥' },
    { at: 150, key: 'cafe',   name: 'Café',        ko: '카페',   icon: '☕' },
    { at: 500, key: 'tower',  name: 'Clock tower', ko: '시계탑', icon: '🕰' }
  ];
  const levelOf = n => { let k = 0; LEVELS.forEach((l, i) => { if (n >= l.at) k = i; }); return k; };
  const reduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hash = (q, r, s = 0) => Math.abs((q * 92821 + r * 68917 + q * r * 31 + s * 40503) % 100);

  // The island: same formula as supabase/013_coffeetalking_land.sql
  let ISLAND = null;
  function islandTiles() {
    if (ISLAND) return ISLAND;
    const out = [];
    for (let q = -20; q <= 20; q++) for (let r = -20; r <= 20; r++) {
      const d = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)), h = hash(q, r);
      if (d <= 17 || (d === 18 && h < 60) || (d === 19 && h < 35) || (d === 20 && h < 15)) out.push([q, r]);
    }
    out.sort((a, b) => a[1] - b[1] || a[0] - b[0]);                 // back to front
    return (ISLAND = out);
  }
  // Where a country sits on the island, from its place on the real map (Asia east, Europe north-west, South America south-west…)
  function anchor(lon, lat) {
    const x = lon / 180 * 16, y = -lat / 70 * 13;
    const r = Math.round(y), q = Math.round(x - r / 2);
    return [Math.max(-15, Math.min(15, q)), Math.max(-14, Math.min(14, r))];
  }
  // a calm colour per country, the same everywhere
  function hue(name) { let h = 0; for (const ch of name || '') h = (h * 31 + ch.charCodeAt(0)) % 360; return h; }
  const countryColor = (c, l = 46, a = 1) => `hsla(${hue(c)}, 58%, ${l}%, ${a})`;

  // ---------- tree sprites: CoffeeTree.svg drawn once into small canvases ----------
  const SPR = new Map(); let onSprite = null;
  function sprite(p, dry) {
    const key = p + '|' + dry;
    if (SPR.has(key)) return SPR.get(key);
    SPR.set(key, null);
    if (!window.CoffeeTree) return null;
    const svg = CoffeeTree.svg(p, { ground: true, thirsty: dry > 0, fallen: dry > 1 ? 3 : 0 })
      .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="214" ');
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas'); cv.width = 240; cv.height = 214;
      cv.getContext('2d').drawImage(img, 0, 0, 240, 214);
      SPR.set(key, cv); if (onSprite) onSprite();
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    return null;
  }

  function create(opts) {
    const el = document.createElement('div');
    el.className = 'land' + (opts.compact ? ' compact' : '');
    el.innerHTML = `<canvas class="land-canvas" tabindex="0" role="img" aria-label="coffeetalking Land: a hexagon island where each learner grows a coffee tree"></canvas>
      <div class="land-tip" hidden></div>
      <div class="land-ctrl">
        <button class="land-btn" type="button" data-z="1" aria-label="Zoom in">+</button>
        <button class="land-btn" type="button" data-z="-1" aria-label="Zoom out">−</button>
        <button class="land-btn" type="button" data-z="0" aria-label="See the whole island">⤢</button>
      </div>`;
    const cv = el.querySelector('canvas'), tip = el.querySelector('.land-tip'), ctx = cv.getContext('2d');
    let o = Object.assign({ data: null, mine: '', claim: false }, opts);
    let W = 0, H = 0, dpr = 1, cam = { x: 0, y: 0, s: 10 }, fitS = 10, fly = null, raf = 0, visible = true, sel = null, hover = null;
    const ptrs = new Map(); let drag = null, pinch = null, lastTap = 0;
    const t0 = performance.now();
    let idx = build();

    // ---------- data → lookup tables ----------
    function build() {
      const d = o.data || {}, tile = new Map(), tree = new Map(), village = new Map(), front = new Set();
      islandTiles().forEach(([q, r]) => tile.set(q + ',' + r, true));
      (d.trees || []).forEach(t => tree.set(t.q + ',' + t.r, t));
      (d.villages || []).forEach(v => village.set(v.q + ',' + v.r, v));
      const me = d.me || null;
      if (me && me.frontier) me.frontier.forEach(([q, r]) => front.add(q + ',' + r));
      const owner = new Map();                                  // tile → country (trees and capitals)
      tree.forEach((t, k) => owner.set(k, t.c)); village.forEach((v, k) => owner.set(k, v.c));
      return { tile, tree, village, front, owner, me };
    }
    const K = (q, r) => q + ',' + r;
    const toScreen = (x, y) => [W / 2 + (x - cam.x) * cam.s, H / 2 + (y - cam.y) * cam.s * TILT];
    const hexXY = (q, r) => [SQ3 * (q + r / 2), 1.5 * r];
    function toHex(sx, sy) {
      const x = cam.x + (sx - W / 2) / cam.s, y = cam.y + (sy - H / 2) / (cam.s * TILT);
      let q = (SQ3 / 3 * x - y / 3), r = 2 / 3 * y, s = -q - r;
      let rq = Math.round(q), rr = Math.round(r), rs = Math.round(s);
      const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
      if (dq > dr && dq > ds) rq = -rr - rs; else if (dr > ds) rr = -rq - rs;
      return [rq, rr];
    }

    function size() {
      const w = el.clientWidth || 640, h = o.compact ? Math.round(Math.min(520, Math.max(340, w * .72))) : Math.round(Math.min(620, Math.max(380, w * .68)));
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const first = !W;
      W = w; H = h; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      cv.style.width = w + 'px'; cv.style.height = h + 'px';
      fitS = Math.min(W / 74, H / (64 * TILT));
      if (first) home(); else cam.s = Math.max(cam.s, fitS * .9);
      kick();
    }
    // the first view: my tree, else my country's village, else the whole island
    function home() {
      const me = idx.me, mineV = [...idx.village.values()].find(v => v.c === o.mine);
      if (me && me.tile) { const [x, y] = hexXY(me.tile[0], me.tile[1]); cam = { x, y, s: Math.max(fitS * 2.6, 26) }; }
      else if (mineV) { const [x, y] = hexXY(mineV.q, mineV.r); cam = { x, y, s: Math.max(fitS * 2.2, 22) }; }
      else cam = { x: 0, y: 0, s: fitS };
    }

    // ---------- drawing ----------
    function hexPath(cx, cy, s, grow = 0) {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 180 * (30 + 60 * i), x = cx + Math.cos(a) * s * (1 + grow), y = cy + Math.sin(a) * s * (1 + grow) * TILT;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath();
    }
    function corner(cx, cy, s, i) { const a = Math.PI / 180 * (30 + 60 * (i % 6)); return [cx + Math.cos(a) * s, cy + Math.sin(a) * s * TILT]; }

    function draw(now) {
      const t = (now - t0) / 1000, s = cam.s, still = reduced();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // sea
      let g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#5FB3C9'); g.addColorStop(1, '#2F7E9A');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      // light on the water
      if (!still) for (let i = 0; i < 9; i++) {
        const y = ((i * 97 + t * 14) % (H + 40)) - 20, x = (i * 173) % W;
        ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 14, y - 4, x + 28, y); ctx.stroke();
      }
      const tiles = islandTiles(), margin = s * 3;
      const vis = tiles.filter(([q, r]) => { const [x, y] = toScreen(...hexXY(q, r)); return x > -margin && x < W + margin && y > -margin && y < H + margin * 1.6; });
      // shallow water around the coast
      ctx.fillStyle = 'rgba(160,224,232,.55)';
      vis.forEach(([q, r]) => { if (coast(q, r)) { const [x, y] = toScreen(...hexXY(q, r)); hexPath(x, y + s * THICK * .6, s, .55); ctx.fill(); } });
      const detail = s > 13, labels = [];
      for (const [q, r] of vis) {
        const k = K(q, r), [x, y] = toScreen(...hexXY(q, r));
        const tree = idx.tree.get(k), vil = idx.village.get(k), ctry = idx.owner.get(k), isCoast = coast(q, r);
        // side of the tile (earth)
        const c0 = corner(x, y, s, 0), c1 = corner(x, y, s, 1), c2 = corner(x, y, s, 2), dh = s * THICK;
        ctx.beginPath(); ctx.moveTo(...c0); ctx.lineTo(...c1); ctx.lineTo(...c2);
        ctx.lineTo(c2[0], c2[1] + dh); ctx.lineTo(c1[0], c1[1] + dh); ctx.lineTo(c0[0], c0[1] + dh); ctx.closePath();
        ctx.fillStyle = isCoast ? '#C9A66B' : '#7A5236'; ctx.fill();
        // top of the tile
        const h = hash(q, r, 7);
        hexPath(x, y, s * .985);
        ctx.fillStyle = vil ? '#E8DCC6' : isCoast ? '#EAD9A8' : `hsl(${92 + (h % 14) - 7}, ${40 + (h % 10)}%, ${54 + (h % 8)}%)`;
        ctx.fill();
        if (ctry && !vil) {                                       // a learner's farm plot: tinted soil with rows
          hexPath(x, y, s * .985); ctx.fillStyle = countryColor(ctry, 50, .28); ctx.fill();
          if (detail) { ctx.strokeStyle = 'rgba(92,60,36,.22)'; ctx.lineWidth = Math.max(1, s * .05);
            for (let j = -1; j <= 1; j++) { ctx.beginPath(); ctx.moveTo(x - s * .55, y + j * s * .32 * TILT); ctx.lineTo(x + s * .55, y + j * s * .32 * TILT); ctx.stroke(); } }
        }
        if (vil) { hexPath(x, y, s * .985); ctx.fillStyle = countryColor(vil.c, 50, .22); ctx.fill(); }
        // country borders
        if (ctry) {
          ctx.strokeStyle = countryColor(ctry, 34, .95); ctx.lineWidth = Math.max(1.5, s * .1); ctx.lineCap = 'round';
          for (let i = 0; i < 6; i++) {
            const n = K(q + DIRS[i][0], r + DIRS[i][1]);
            if (idx.owner.get(n) !== ctry) { const a = corner(x, y, s * .93, i), b = corner(x, y, s * .93, i + 1); ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); }
          }
        }
        // wild land: bushes, flowers, stones
        if (!ctry && !vil && detail && !isCoast) decor(x, y, s, q, r);
        // claim mode: free tiles next to my country glow
        if (o.claim && idx.front.has(k)) {
          const pulse = still ? .6 : .45 + .35 * Math.sin(t * 3 + (q + r) * .4);
          hexPath(x, y, s * .9); ctx.fillStyle = `rgba(255,236,170,${pulse * .55})`; ctx.fill();
          ctx.setLineDash([s * .18, s * .12]); ctx.strokeStyle = '#B8741A'; ctx.lineWidth = Math.max(1.5, s * .08); ctx.stroke(); ctx.setLineDash([]);
          if (s > 16) { ctx.fillStyle = '#8A5300'; ctx.font = `700 ${Math.round(s * .55)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('+', x, y); }
        }
        if (sel && sel[0] === q && sel[1] === r) { hexPath(x, y, s * .96); ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = Math.max(2, s * .12); ctx.stroke(); }
        // what stands on the tile
        if (tree) drawTree(tree, x, y, s, t, still);
        if (vil) { drawVillage(vil, x, y, s, t, still); labels.push({ v: vil, x, y }); }
      }
      // village names on top of everything
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const { v, x, y } of labels) {
        const mine = v.c === o.mine, big = s > 9 || mine || (sel && idx.village.get(K(sel[0], sel[1])) === v);
        if (!big) continue;
        const fs = Math.max(11, Math.min(14, s * .5)), txt = (mine ? '★ ' : '') + v.c;
        ctx.font = `700 ${fs}px "Noto Sans KR", system-ui, sans-serif`;
        const w = ctx.measureText(txt).width + 14, ly = y - s * 2.5;
        ctx.fillStyle = mine ? '#E9B872' : 'rgba(43,29,21,.86)';
        rr(x - w / 2, ly - fs * .8, w, fs * 1.6, fs * .8); ctx.fill();
        ctx.fillStyle = mine ? '#2B1D15' : '#FFF4DC'; ctx.fillText(txt, x, ly + 1);
      }
    }
    const coast = (q, r) => DIRS.some(([dq, dr]) => !idx.tile.has(K(q + dq, r + dr)));
    function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
    function decor(x, y, s, q, r) {
      const h = hash(q, r, 3);
      if (h < 16) {                                               // a wild bush
        ctx.fillStyle = '#4E8A3E'; ctx.beginPath(); ctx.ellipse(x - s * .15, y - s * .08, s * .22, s * .16, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#5FA048'; ctx.beginPath(); ctx.ellipse(x + s * .08, y - s * .14, s * .18, s * .14, 0, 0, 7); ctx.fill();
      } else if (h < 24) {                                        // flowers
        ['#F6E27A', '#F2A7B8', '#FFFFFF'].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x + (i - 1) * s * .22, y + ((i % 2) - .5) * s * .14, s * .065, 0, 7); ctx.fill(); });
      } else if (h < 29) {                                        // a stone
        ctx.fillStyle = '#A9A39A'; ctx.beginPath(); ctx.ellipse(x + s * .1, y, s * .2, s * .12, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#C8C2B8'; ctx.beginPath(); ctx.ellipse(x + s * .05, y - s * .03, s * .1, s * .06, 0, 0, 7); ctx.fill();
      }
    }
    function drawTree(tr, x, y, s, t, still) {
      const idle = (o.data && o.data.idle_days) || 30;
      const dry = tr.dry >= idle - 9 ? 2 : tr.dry >= 7 ? 1 : 0;
      const img = sprite(tr.p, dry);
      const w = s * 2.35, h = w * 214 / 240, bx = x - w / 2, by = y + s * .42 - h;
      if (tr.me) {                                                // my tile: a warm glow
        const gl = ctx.createRadialGradient(x, y, 0, x, y, s * 1.2); gl.addColorStop(0, 'rgba(255,226,140,.65)'); gl.addColorStop(1, 'rgba(255,226,140,0)');
        ctx.fillStyle = gl; ctx.beginPath(); ctx.ellipse(x, y, s * 1.2, s * 1.2 * TILT, 0, 0, 7); ctx.fill();
      }
      if (img) ctx.drawImage(img, bx, by, w, h);
      else { ctx.fillStyle = '#3B7A40'; ctx.beginPath(); ctx.arc(x, y - s * .4, s * .3, 0, 7); ctx.fill(); }
      if (tr.w && s > 8) {                                        // watered in the last 24 hours: drops
        for (let i = 0; i < 3; i++) {
          const ph = still ? (i + 1) / 4 : ((t * .9 + i / 3) % 1);
          const dx = x + (i - 1) * s * .28, dy = by + h * .05 + ph * h * .45;
          ctx.globalAlpha = still ? .9 : Math.sin(ph * Math.PI);
          ctx.fillStyle = '#7FC4F0'; ctx.beginPath(); ctx.moveTo(dx, dy - s * .12); ctx.quadraticCurveTo(dx + s * .08, dy, dx, dy + s * .05); ctx.quadraticCurveTo(dx - s * .08, dy, dx, dy - s * .12); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      if (tr.me) {                                                // ⭐ only I see it
        const bob = still ? 0 : Math.sin(t * 2.4) * s * .08, sy = by - s * .15 + bob;
        star(x, sy, Math.max(6, s * .32));
      }
    }
    function star(x, y, R) {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? R * .45 : R; ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); }
      ctx.closePath(); ctx.fillStyle = '#FFD45E'; ctx.fill(); ctx.lineWidth = Math.max(1, R * .18); ctx.strokeStyle = '#8A5A00'; ctx.stroke();
    }
    // ---------- the village on a country's capital tile ----------
    function drawVillage(v, x, y, s, t, still) {
      const lv = levelOf(v.diaries), col = countryColor(v.c, 48), dark = countryColor(v.c, 30);
      const u = s / 10;                                           // 1 tile = 10 u wide-ish
      const base = y + u * 1.2;
      const flag = (fx, fy, hgt) => {                              // pole + waving flag in the country colour
        ctx.strokeStyle = '#4A3426'; ctx.lineWidth = Math.max(1, u * .5);
        ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - hgt); ctx.stroke();
        const wv = still ? 0 : Math.sin(t * 4) * u * .6;
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(fx, fy - hgt); ctx.quadraticCurveTo(fx + u * 3, fy - hgt - u + wv, fx + u * 6, fy - hgt + wv * .5);
        ctx.lineTo(fx + u * 6, fy - hgt + u * 3.4 + wv * .5); ctx.quadraticCurveTo(fx + u * 3, fy - hgt + u * 2.4 + wv, fx, fy - hgt + u * 3.4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#FFF4DC'; ctx.beginPath(); ctx.arc(fx + u * 3, fy - hgt + u * 1.7 + wv * .7, u * .8, 0, 7); ctx.fill();
      };
      const house = (hx, hy, w, hh, wall, roof) => {
        ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.beginPath(); ctx.ellipse(hx, hy + u * .3, w * .62, w * .2, 0, 0, 7); ctx.fill();
        ctx.fillStyle = wall; ctx.fillRect(hx - w / 2, hy - hh, w, hh);
        ctx.fillStyle = 'rgba(0,0,0,.08)'; ctx.fillRect(hx, hy - hh, w / 2, hh);
        ctx.fillStyle = roof; ctx.beginPath(); ctx.moveTo(hx - w * .62, hy - hh); ctx.lineTo(hx, hy - hh - w * .5); ctx.lineTo(hx + w * .62, hy - hh); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#5A3A26'; ctx.fillRect(hx - w * .1, hy - hh * .55, w * .2, hh * .55);
      };
      const smoke = (sx, sy) => {
        if (!v.watered) return;
        for (let i = 0; i < 3; i++) {
          const ph = still ? (i + 1) / 4 : ((t * .35 + i / 3) % 1);
          ctx.fillStyle = `rgba(245,240,232,${(1 - ph) * .75})`;
          ctx.beginPath(); ctx.arc(sx + Math.sin(ph * 5 + i) * u * 1.2, sy - ph * u * 9, u * (0.8 + ph * 1.6), 0, 7); ctx.fill();
        }
      };
      if (lv === 0) { flag(x - u, base, u * 9); return; }
      if (lv === 1) { house(x + u * .5, base, u * 7, u * 4.2, '#E9D2A6', '#8C5A33'); flag(x - u * 5, base, u * 10); smoke(x + u * 2, base - u * 7); return; }
      if (lv === 2) {                                             // roastery: a long building with a chimney
        house(x + u, base, u * 10, u * 5, '#D9B98C', '#6B4226');
        ctx.fillStyle = '#8C5A33'; ctx.fillRect(x + u * 3.5, base - u * 11, u * 1.8, u * 4.6);
        smoke(x + u * 4.4, base - u * 11.5); flag(x - u * 6, base, u * 11); return;
      }
      if (lv === 3) {                                             // café: striped awning
        house(x + u, base, u * 10, u * 6, '#F4E7CF', '#4A3426');
        for (let i = 0; i < 5; i++) { ctx.fillStyle = i % 2 ? '#FFF7E6' : col; ctx.fillRect(x - u * 4 + i * u * 2, base - u * 4.6, u * 2, u * 1.6); }
        ctx.fillStyle = '#5A3A26'; ctx.beginPath(); ctx.arc(x + u * 5.5, base - u * .4, u * .9, 0, 7); ctx.fill();
        smoke(x + u * 3, base - u * 12); flag(x - u * 6, base, u * 12); return;
      }
      // clock tower
      house(x - u * 2.5, base, u * 7, u * 4.5, '#F4E7CF', '#6B4226');
      ctx.fillStyle = '#E6D2B0'; ctx.fillRect(x + u * 2, base - u * 15, u * 4.5, u * 15);
      ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(x + u * 1.4, base - u * 15); ctx.lineTo(x + u * 4.25, base - u * 19.5); ctx.lineTo(x + u * 7.1, base - u * 15); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#FFFDF5'; ctx.beginPath(); ctx.arc(x + u * 4.25, base - u * 11.5, u * 1.6, 0, 7); ctx.fill();
      ctx.strokeStyle = '#2B1D15'; ctx.lineWidth = Math.max(1, u * .3);
      const m = still ? 0 : t * .5; ctx.beginPath(); ctx.moveTo(x + u * 4.25, base - u * 11.5); ctx.lineTo(x + u * 4.25 + Math.cos(m) * u, base - u * 11.5 + Math.sin(m) * u); ctx.stroke();
      smoke(x - u * 1, base - u * 9); flag(x - u * 7.5, base, u * 12);
    }

    // ---------- loop ----------
    function step(now) {
      raf = 0;
      if (!el.isConnected || !W) return;
      let moving = false;
      if (fly) {
        const k = Math.min(1, (now - fly.t) / fly.ms), e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        cam = { x: fly.a.x + (fly.b.x - fly.a.x) * e, y: fly.a.y + (fly.b.y - fly.a.y) * e, s: fly.a.s + (fly.b.s - fly.a.s) * e };
        if (k >= 1) fly = null; moving = true;
      }
      draw(now);
      if (visible && !document.hidden && (moving || !reduced())) raf = requestAnimationFrame(step);
    }
    function kick() { if (!raf) raf = requestAnimationFrame(step); }
    onSprite = kick;
    const clampCam = () => {
      cam.s = Math.max(fitS * .85, Math.min(70, cam.s));
      cam.x = Math.max(-40, Math.min(40, cam.x)); cam.y = Math.max(-34, Math.min(34, cam.y));
    };
    function zoomAt(f, sx = W / 2, sy = H / 2) {
      const bx = cam.x + (sx - W / 2) / cam.s, by = cam.y + (sy - H / 2) / (cam.s * TILT);
      cam.s *= f; clampCam();
      cam.x = bx - (sx - W / 2) / cam.s; cam.y = by - (sy - H / 2) / (cam.s * TILT); clampCam(); fly = null; kick();
    }

    // ---------- pointer ----------
    const at = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    function info(q, r) {
      const k = K(q, r);
      if (!idx.tile.has(k)) return null;
      const tree = idx.tree.get(k), vil = idx.village.get(k);
      return { q, r, tree: tree || null, village: vil || null, frontier: idx.front.has(k), type: vil ? 'village' : tree ? 'tree' : 'empty' };
    }
    function choose(q, r) {
      const i = info(q, r); sel = i ? [q, r] : null; kick();
      if (o.onSelect) o.onSelect(i);
    }
    cv.addEventListener('pointerdown', e => {
      cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, at(e)); fly = null;
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: cam.s }; drag = null; }
      else drag = { p: at(e), moved: 0 };
      el.classList.add('dragging'); tip.hidden = true;
    });
    cv.addEventListener('pointermove', e => {
      const p = at(e);
      if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, p);
      if (pinch && ptrs.size === 2) {
        const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        zoomAt((pinch.s * d / pinch.d) / cam.s, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); return;
      }
      if (drag) {
        const dx = p[0] - drag.p[0], dy = p[1] - drag.p[1];
        cam.x -= dx / cam.s; cam.y -= dy / (cam.s * TILT); clampCam();
        drag.moved += Math.abs(dx) + Math.abs(dy); drag.p = p; kick(); return;
      }
      if (e.pointerType === 'mouse') {
        const [q, r] = toHex(p[0], p[1] + cam.s * .3), i = info(q, r);
        const key = i ? K(q, r) : null;
        if (key !== hover) { hover = key; cv.style.cursor = i && i.type !== 'empty' || (i && i.frontier && o.claim) ? 'pointer' : 'grab'; }
        if (i && i.type !== 'empty') { tip.innerHTML = tipText(i); tip.hidden = false; tip.style.left = p[0] + 'px'; tip.style.top = p[1] + 'px'; }
        else tip.hidden = true;
      }
    });
    const up = e => {
      const tap = drag && drag.moved < 6, p = at(e);
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = null;
      if (tap) {
        const now = performance.now();
        if (now - lastTap < 300) zoomAt(1.8, p[0], p[1]);         // double tap: zoom in
        else { const [q, r] = toHex(p[0], p[1] + cam.s * .3); choose(q, r); }
        lastTap = now;
      }
      if (!ptrs.size) { drag = null; el.classList.remove('dragging'); }
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); drag = null; pinch = null; el.classList.remove('dragging'); });
    cv.addEventListener('pointerleave', () => { tip.hidden = true; hover = null; });
    cv.addEventListener('wheel', e => {
      if (!(e.ctrlKey || e.metaKey)) { el.classList.add('hint'); clearTimeout(el._h); el._h = setTimeout(() => el.classList.remove('hint'), 1200); return; }
      e.preventDefault(); const p = at(e); zoomAt(Math.exp(-e.deltaY * .0025), p[0], p[1]);
    }, { passive: false });
    cv.addEventListener('keydown', e => {
      const m = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key];
      if (m) { e.preventDefault(); cam.x += m[0]; cam.y += m[1]; clampCam(); kick(); }
      if (e.key === '+' || e.key === '=') zoomAt(1.25); if (e.key === '-') zoomAt(.8);
    });
    el.querySelector('.land-ctrl').addEventListener('click', e => {
      const b = e.target.closest('[data-z]'); if (!b) return;
      const z = +b.dataset.z; if (z) zoomAt(z > 0 ? 1.35 : 1 / 1.35); else api.flyTo(0, 0, false);
    });
    function tipText(i) {
      const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
      if (i.village) { const v = i.village, L = LEVELS[levelOf(v.diaries)]; return `<b>${esc(v.c)} village</b><br>${L.icon} ${L.name} · ${v.trees} coffee tree${v.trees === 1 ? '' : 's'}`; }
      if (i.tree) { const t = i.tree; return `<b>${t.me ? '⭐ Your coffee tree' : 'A learner from ' + esc(t.c)}</b><br>${t.p} leaves${t.w ? ' · 💧 watered today' : t.dry >= 7 ? ' · thirsty' : ''}`; }
      return '';
    }

    // ---------- life cycle ----------
    const ro = window.ResizeObserver ? new ResizeObserver(() => { if (el.clientWidth && Math.abs(el.clientWidth - W) > 1) size(); }) : null;
    if (ro) ro.observe(el);
    const io = window.IntersectionObserver ? new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible) kick(); }) : null;
    if (io) io.observe(el);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });

    const api = {
      el,
      update(n) {
        const hadData = !!(o.data && o.data.trees);
        o = Object.assign(o, n); idx = build();
        if (!hadData && o.data && o.data.trees && W) home();     // first real data: start where my tree is
        kick();
      },
      flyTo(q, r, zoomed = true) {
        const [x, y] = hexXY(q, r), b = { x, y, s: zoomed ? Math.max(cam.s, fitS * 2.6, 26) : fitS };
        if (reduced() || !W) { cam = b; kick(); return; }
        fly = { a: { ...cam }, b, t: performance.now(), ms: 850 }; kick();
      },
      select(q, r) { choose(q, r); },
      zoom(dir) { zoomAt(dir > 0 ? 1.35 : 1 / 1.35); },
      wake() { if (el.clientWidth && Math.abs(el.clientWidth - W) > 1) size(); kick(); }
    };
    requestAnimationFrame(() => size());
    return api;
  }

  window.CoffeeLand = { create, islandTiles, anchor, LEVELS, levelOf, countryColor };
})();
