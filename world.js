/* Coffee World — a 3D globe of the countries where learners grow coffee trees.
   Drawn on a <canvas> at the screen's pixel density (sharp on phones and retina screens).
   Drag (mouse or finger) to spin it, with inertia; it turns slowly by itself when nobody touches it.
   Every country with coffee growers has a little grove of coffee trees standing on the globe (up to 5 trees,
   grown to the country's average leaves) — they lean outwards towards the edge, like on a tiny planet.
   Countries with trees glow leaf-green; water drops fall where someone wrote a diary in the last 24 hours.
   Tap a country to visit its farm. The map data (Natural Earth via world-atlas) and d3-geo load from jsDelivr only when a globe is first shown.

   CoffeeGlobe.create(opts) -> globe
     opts: { countries:[world_farms().countries], mine:'South Korea', selected, compact, onSelect(name) }
     globe.el                    the element to place on the page (keep it: moving it keeps the globe's state)
     globe.update(opts)          new data / selection
     globe.flyTo(name)           turn the globe to a country
     globe.zoom(+1 | -1)
   Exposes window.CoffeeGlobe = { create, ready }. */
(function () {
  'use strict';
  const LIBS = [
    'https://cdn.jsdelivr.net/npm/d3-array@3.2.4/dist/d3-array.min.js',
    'https://cdn.jsdelivr.net/npm/d3-geo@3.1.1/dist/d3-geo.min.js',
    'https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/dist/topojson-client.min.js'
  ];
  const ATLAS = 'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json';
  const C = {                        // colours: espresso night sky, deep sea, latte land, coffee-leaf greens, crema highlights
    ocean0: '#24495C', ocean1: '#122635', ocean2: '#0A1621',
    land: '#C9A882', landEdge: 'rgba(74,52,38,.55)',
    leaf0: [125, 186, 92], leaf1: [46, 122, 64],
    crema: '#E9B872', cremaGlow: 'rgba(233,184,114,', ink: '#2B1D15', grat: 'rgba(255,255,255,.07)'
  };
  const reduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rad = Math.PI / 180;

  let readyP = null, LAND = null;
  function loadScript(src) {
    return new Promise((ok, fail) => {
      const s = document.createElement('script'); s.src = src; s.async = false; s.crossOrigin = 'anonymous';
      s.onload = ok; s.onerror = () => fail(new Error('Could not load ' + src)); document.head.appendChild(s);
    });
  }
  // d3-geo + topojson + the world map, once per page
  function ready() {
    if (!readyP) readyP = (async () => {
      if (!(window.d3 && d3.geoOrthographic)) for (const src of LIBS) await loadScript(src);
      else if (!window.topojson) await loadScript(LIBS[2]);
      const topo = await (await fetch(ATLAS)).json();
      LAND = topojson.feature(topo, topo.objects.countries).features;
      LAND.forEach(f => { f.bounds = d3.geoBounds(f); });
      return true;
    })().catch(e => { readyP = null; throw e; });
    return readyP;
  }
  // which map shape a country's point falls in (cached)
  const shapeOf = new Map();
  function featureFor(name) {
    if (shapeOf.has(name)) return shapeOf.get(name);
    const p = window.CountryGeo && CountryGeo.pos(name); let hit = null;
    if (p && LAND) hit = LAND.find(f => d3.geoContains(f, p)) || null;
    shapeOf.set(name, hit); return hit;
  }
  /* The trees standing on the globe are the same coffee trees as in the app (tree.js), drawn once per growth stage
     into a picture at high resolution, then stamped onto the globe. */
  const SPRITE_W = 240, SPRITE_H = 214, SPRITE_BASE = 199 / 214;
  const sprites = new Map(), redraws = new Set();
  const stageOf = p => p <= 0 ? 1 : p < 3 ? 2 : p < 7 ? 5 : p < 14 ? 10 : p < 30 ? 20 : p < 50 ? 40 : p < 75 ? 62 : 88;
  function sprite(points, empty) {
    if (!window.CoffeeTree) return null;
    const p = empty ? 1 : stageOf(points);
    let s = sprites.get(p);
    if (!s) {
      const img = new Image();
      const svg = CoffeeTree.svg(p, { ground: true, attrs: `xmlns="http://www.w3.org/2000/svg" width="${SPRITE_W * 3}" height="${SPRITE_H * 3}"` });
      s = { img, ready: false };
      img.onload = () => { s.ready = true; redraws.forEach(f => f()); };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      sprites.set(p, s);
    }
    return s.ready ? s.img : null;
  }
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  function create(opts) {
    const el = document.createElement('div');
    el.className = 'globe' + (opts.compact ? ' compact' : '');
    el.innerHTML = `<canvas class="globe-canvas" tabindex="0" role="img"></canvas>
      <div class="globe-tip" hidden></div>
      <div class="globe-loading"><span class="globe-spinner" aria-hidden="true"></span>Loading the world…</div>`;
    const cv = el.querySelector('canvas'), tip = el.querySelector('.globe-tip'), loading = el.querySelector('.globe-loading');
    const ctx = cv.getContext('2d');
    let o = Object.assign({ countries: [], mine: '', selected: '' }, opts);
    const home = (window.CountryGeo && CountryGeo.pos(o.mine)) || [127.8, 30];
    let rot = [-home[0] + 20, -Math.max(-35, Math.min(35, home[1])) + 6], zoomK = 1;
    let W = 0, H = 0, R = 0, dpr = 1, proj = null, path = null, ok = false;
    let drag = null, vel = [0, 0], lastTouch = 0, fly = null, hover = null, raf = 0, visible = true;
    const t0 = performance.now();

    function size() {
      const w = el.clientWidth || 600;
      const h = o.compact ? Math.min(w, 460) : Math.min(w, 560);
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      W = w; H = h; R = Math.min(w, h) * 0.42;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      cv.style.width = w + 'px'; cv.style.height = h + 'px';
      if (proj) proj.translate([W / 2, H / 2]);
      kick();
    }
    const byName = () => { const m = new Map(); (o.countries || []).forEach(c => m.set(c.country, c)); return m; };
    let data = byName();
    const maxLeaves = () => Math.max(10, ...[...data.values()].map(c => c.avg_leaves || 0));
    const label = c => {
      if (!c) return '';
      return `<b>${esc(c.country)}</b><br>` +
        (c.trees ? `🌳 ${c.trees} coffee tree${c.trees === 1 ? '' : 's'} · ${c.avg_leaves} leaves on average`
                 : `🌱 ${c.learners ? c.learners + ' learner' + (c.learners === 1 ? '' : 's') + ', ' : ''}no tree planted yet`) +
        (c.watering ? '<br><span class="globe-water">💧 Watered in the last 24 hours</span>' : '') +
        '<br><span>Tap to visit the farm</span>';
    };
    function esc(s) { return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }

    function visibleAt(p, m = .03) { return d3.geoDistance(p, [-rot[0], -rot[1]]) < Math.PI / 2 - m; }
    // A little grove per country: up to 5 trees standing on the globe, sized by how many are planted there.
    // where the trees of one grove stand, in tree widths from the country's spot (back row first, then the front)
    const GROVE = [[0, 0], [.52, -.2], [-.5, -.22], [.3, .16], [-.32, .18]];
    function groves() {
      const out = [], k = R * zoomK, cx = W / 2, cy = H / 2;
      for (const c of data.values()) {
        const p = CountryGeo.pos(c.country); if (!p || !visibleAt(p)) continue;
        const xy = proj(p); if (!xy) continue;
        const n = c.trees ? Math.min(5, c.trees) : 1;
        const base = standing(xy[0], xy[1], k, cx, cy), cos = Math.cos(base.lean), sin = Math.sin(base.lean);
        const trees = [];
        for (let i = 0; i < n; i++) {                  // offsets follow the grove's lean, so the grove leans as one
          const ox = GROVE[i][0] * base.s, oy = GROVE[i][1] * base.s, sc = i === 0 ? 1 : (oy < 0 ? .78 : .9);
          trees.push({ x: xy[0] + ox * cos - oy * sin, y: xy[1] + ox * sin + oy * cos, lean: base.lean, s: base.s * sc, d: base.d, z: oy });
        }
        trees.sort((a, b) => a.z - b.z);
        out.push({ c, x: xy[0], y: xy[1], trees, size: base.s });
      }
      return out;
    }
    // A tree stands straight up in the middle of the globe and leans outwards towards the edge, like on a tiny planet.
    function standing(x, y, k, cx, cy) {
      const vx = (x - cx) / k, vy = (y - cy) / k, d = Math.min(1, Math.hypot(vx, vy));
      const lean = Math.atan2(vx, -vy) * Math.pow(d, 1.6);
      const s = (R / 6 + 7 * Math.sqrt(zoomK)) * (.7 + .3 * Math.sqrt(1 - d * d));
      return { x, y, lean, s, d };
    }

    function draw(now) {
      if (!ok) return;
      const k = R * zoomK;
      proj.scale(k).rotate([rot[0], rot[1]]);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const cx = W / 2, cy = H / 2;
      // atmosphere glow
      let g = ctx.createRadialGradient(cx, cy, k * 0.92, cx, cy, k * 1.22);
      g.addColorStop(0, C.cremaGlow + '.34)'); g.addColorStop(.35, C.cremaGlow + '.12)'); g.addColorStop(1, C.cremaGlow + '0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, k * 1.22, 0, 2 * Math.PI); ctx.fill();
      // sea, lit from the upper left
      g = ctx.createRadialGradient(cx - k * .38, cy - k * .42, k * .05, cx, cy, k);
      g.addColorStop(0, C.ocean0); g.addColorStop(.62, C.ocean1); g.addColorStop(1, C.ocean2);
      ctx.fillStyle = g; ctx.beginPath(); path({ type: 'Sphere' }); ctx.fill();
      // graticule
      ctx.beginPath(); path(d3.geoGraticule10()); ctx.strokeStyle = C.grat; ctx.lineWidth = .6; ctx.stroke();
      // land
      ctx.beginPath(); LAND.forEach(f => path(f)); ctx.fillStyle = C.land; ctx.fill();
      // countries where coffee trees grow: greener = more leaves
      const mx = maxLeaves();
      for (const c of data.values()) {
        const f = featureFor(c.country); if (!f) continue;
        const t = c.trees ? .25 + .75 * Math.min(1, (c.avg_leaves || 0) / mx) : .08;
        const sel = c.country === o.selected, me = c.country === o.mine;
        ctx.beginPath(); path(f);
        ctx.fillStyle = sel ? C.crema : rgb(mix(C.leaf0, C.leaf1, t), .95); ctx.fill();
        if (sel || me) { ctx.lineWidth = sel ? 2 : 1.4; ctx.strokeStyle = sel ? '#FFF4DC' : C.crema; ctx.stroke(); }
      }
      ctx.beginPath(); LAND.forEach(f => path(f)); ctx.strokeStyle = C.landEdge; ctx.lineWidth = .5; ctx.stroke();
      // shading: darker towards the edge, a soft highlight top-left
      g = ctx.createRadialGradient(cx - k * .3, cy - k * .35, k * .1, cx, cy, k * 1.02);
      g.addColorStop(0, 'rgba(255,248,235,.16)'); g.addColorStop(.55, 'rgba(255,248,235,0)'); g.addColorStop(1, 'rgba(8,4,2,.5)');
      ctx.fillStyle = g; ctx.beginPath(); path({ type: 'Sphere' }); ctx.fill();
      ctx.beginPath(); path({ type: 'Sphere' }); ctx.strokeStyle = 'rgba(233,184,114,.35)'; ctx.lineWidth = 1; ctx.stroke();
      // the trees, back to front
      const time = (now - t0) / 1000, gs = groves();
      gs.sort((a, b) => b.trees[0].d - a.trees[0].d || a.y - b.y);   // groves near the edge first, the ones facing us last
      const all = [];
      gs.forEach(g => g.trees.forEach(t => all.push({ g, t })));      // inside a grove: back row first (already sorted)
      for (const { g, t } of all) {
        const img = sprite(g.c.trees ? g.c.avg_leaves : 0, g.c.trees ? 0 : 1); if (!img) continue;
        const sel = g.c.country === o.selected, me = g.c.country === o.mine;
        ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(t.lean);
        ctx.fillStyle = 'rgba(20,10,4,.35)';             // shadow on the ground
        ctx.beginPath(); ctx.ellipse(0, 0, t.s * .42, t.s * .12, 0, 0, 2 * Math.PI); ctx.fill();
        if (sel || me) {                                 // a warm glow under my country / the chosen country
          const gl = ctx.createRadialGradient(0, -t.s * .4, 0, 0, -t.s * .4, t.s * 1.1);
          gl.addColorStop(0, sel ? 'rgba(255,240,200,.55)' : 'rgba(233,184,114,.4)'); gl.addColorStop(1, 'rgba(233,184,114,0)');
          ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, -t.s * .4, t.s * 1.1, 0, 2 * Math.PI); ctx.fill();
        }
        const w = t.s * 1.12, h = w * SPRITE_H / SPRITE_W;
        ctx.globalAlpha = g.c.trees ? 1 : .85;
        ctx.drawImage(img, -w / 2, -h * SPRITE_BASE, w, h);
        ctx.restore();
      }
      // water drops falling on countries where someone wrote a diary in the last 24 hours
      for (const g of gs) {
        if (!g.c.watering) continue;
        const t = g.trees[0];
        ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(t.lean);
        for (let i = 0; i < 3; i++) {
          const ph = reduced() ? (.3 + i * .25) : ((time * .7 + i / 3) % 1);
          const dx = (i - 1) * t.s * .32, dy = -t.s * 1.55 + ph * t.s * .9;
          ctx.globalAlpha = reduced() ? .9 : Math.sin(ph * Math.PI);
          drop(dx, dy, Math.max(2.4, t.s * .1));
        }
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      // labels: the chosen country and my country
      ctx.textBaseline = 'middle'; ctx.font = `600 ${o.compact ? 11 : 12}px "Noto Sans KR", system-ui, sans-serif`;
      for (const g of gs) {
        const sel = g.c.country === o.selected, me = g.c.country === o.mine;
        if (!(sel || me)) continue;
        const txt = `${g.c.country}${g.c.trees ? ' · 🌳 ' + g.c.trees : ''}${me && !sel ? ' · you' : ''}`;
        const tw = ctx.measureText(txt).width, x = g.x + g.size * .7, y = g.y - g.size * 1.25;
        ctx.fillStyle = sel ? C.crema : 'rgba(43,29,21,.85)';
        roundRect(x - 6, y - 10, tw + 12, 20, 10); ctx.fill();
        ctx.fillStyle = sel ? C.ink : '#FFF4DC'; ctx.fillText(txt, x, y);
      }
    }
    function drop(x, y, r) {
      ctx.beginPath(); ctx.moveTo(x, y - r * 1.6);
      ctx.bezierCurveTo(x + r * .9, y - r * .3, x + r, y + r * .6, x, y + r);
      ctx.bezierCurveTo(x - r, y + r * .6, x - r * .9, y - r * .3, x, y - r * 1.6);
      ctx.fillStyle = '#8FCBF2'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = .8; ctx.stroke();
    }
    function roundRect(x, y, w, h, r) {
      ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    }

    // ---------- motion ----------
    function step(now) {
      raf = 0;
      if (!el.isConnected) return;                       // taken off the page: stop; kick() restarts when it's back
      let moving = false;
      if (fly) {
        const t = Math.min(1, (now - fly.start) / fly.ms), e = ease(t);
        rot = [fly.from[0] + fly.d[0] * e, fly.from[1] + fly.d[1] * e];
        if (t >= 1) fly = null; moving = true;
      } else if (!drag) {
        if (Math.abs(vel[0]) > .01 || Math.abs(vel[1]) > .01) {       // inertia after a flick
          rot = [rot[0] + vel[0], clampLat(rot[1] + vel[1])]; vel = [vel[0] * .92, vel[1] * .92]; moving = true;
        } else if (!reduced() && now - lastTouch > 2600) { rot[0] += o.compact ? .09 : .06; moving = true; }   // slow turn by itself
      }
      draw(now);
      const pulsing = !reduced() && [...data.values()].some(c => c.watering);
      if (visible && !document.hidden && (moving || pulsing || drag)) raf = requestAnimationFrame(step);
    }
    function kick() { if (!raf && ok) raf = requestAnimationFrame(step); }
    redraws.add(kick);
    const clampLat = v => Math.max(-75, Math.min(75, v));

    // ---------- pointer: drag to spin, tap to choose, hover for details ----------
    function at(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    function hit(pt) {
      let best = null, bd = 1e9;
      for (const g of groves()) for (const t of g.trees) {   // the tree's trunk and crown, not just its foot
        const hx = t.x + Math.sin(t.lean) * t.s * .5, hy = t.y - Math.cos(t.lean) * t.s * .5;
        const d = Math.hypot(hx - pt[0], hy - pt[1]); if (d < t.s * .75 && d < bd) { bd = d; best = g.c; }
      }
      if (best) return best;
      const ll = proj.invert(pt); if (!ll || d3.geoDistance(ll, [-rot[0], -rot[1]]) > Math.PI / 2) return null;
      for (const c of data.values()) { const f = featureFor(c.country); if (f && d3.geoContains(f, ll)) return c; }
      return null;
    }
    cv.addEventListener('pointerdown', e => {
      if (!ok) return;
      cv.setPointerCapture(e.pointerId);
      drag = { p: at(e), start: at(e), moved: 0, t: performance.now() }; vel = [0, 0]; fly = null; lastTouch = performance.now();
      el.classList.add('dragging'); kick();
    });
    cv.addEventListener('pointermove', e => {
      if (!ok) return;
      const p = at(e);
      if (drag) {
        const s = 57.3 / (R * zoomK);              // degrees per pixel: the point under the finger follows it
        const dx = p[0] - drag.p[0], dy = p[1] - drag.p[1];
        rot = [rot[0] + dx * s, clampLat(rot[1] - dy * s)];
        const cap = v => Math.max(-4, Math.min(4, v));   // a flick spins it, but never wildly
        vel = [cap(dx * s * .6), cap(-dy * s * .6)];
        drag.moved += Math.abs(dx) + Math.abs(dy); drag.p = p; drag.lastMove = lastTouch = performance.now();
        tip.hidden = true; kick(); return;
      }
      if (e.pointerType === 'mouse') {
        const c = hit(p);
        if (c !== hover) { hover = c; cv.style.cursor = c ? 'pointer' : 'grab'; }
        if (c) { tip.innerHTML = label(c); tip.hidden = false; tip.style.left = p[0] + 'px'; tip.style.top = p[1] + 'px'; }
        else tip.hidden = true;
      }
    });
    const end = e => {
      if (!drag) return;
      const tap = drag.moved < 6;
      if (performance.now() - (drag.lastMove || 0) > 90) vel = [0, 0];   // held still before letting go: no spin
      if (tap) { const c = hit(at(e)); vel = [0, 0]; if (c) choose(c.country, true); }
      drag = null; el.classList.remove('dragging'); lastTouch = performance.now(); kick();
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', () => { drag = null; el.classList.remove('dragging'); });
    cv.addEventListener('pointerleave', () => { if (!drag) { tip.hidden = true; hover = null; } });
    cv.addEventListener('keydown', e => {
      const d = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -6], ArrowDown: [0, 6] }[e.key];
      if (d) { e.preventDefault(); rot = [rot[0] + d[0], clampLat(rot[1] + d[1])]; lastTouch = performance.now(); kick(); }
      if (e.key === '+' || e.key === '=') api.zoom(1); if (e.key === '-') api.zoom(-1);
    });
    function choose(name, fromTap) {
      o.selected = name; kick();
      if (o.onSelect) o.onSelect(name, fromTap);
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
        o = Object.assign(o, n); data = byName();
        cv.setAttribute('aria-label', `Globe of coffee trees: ${data.size} countries`);
        kick();
      },
      flyTo(name) {
        const p = window.CountryGeo && CountryGeo.pos(name); if (!p || !ok) return;
        let dl = (-p[0] - rot[0]) % 360; if (dl > 180) dl -= 360; if (dl < -180) dl += 360;
        const target = [rot[0] + dl, clampLat(-p[1])];
        vel = [0, 0]; lastTouch = performance.now() + 2000;
        if (reduced()) { rot = target; kick(); return; }
        fly = { from: rot.slice(), d: [target[0] - rot[0], target[1] - rot[1]], start: performance.now(), ms: 900 }; kick();
      },
      zoom(dir) { zoomK = Math.max(.8, Math.min(2.6, zoomK * (dir > 0 ? 1.25 : .8))); lastTouch = performance.now(); kick(); },
      wake() { if (el.clientWidth && Math.abs(el.clientWidth - W) > 1) size(); kick(); }
    };
    api.update({});
    ready().then(() => {
      proj = d3.geoOrthographic().clipAngle(90).precision(.4);
      path = d3.geoPath(proj, ctx);
      ok = true; loading.remove(); size(); draw(performance.now()); kick();
      if (o.selected) api.flyTo(o.selected);
    }).catch(err => {
      console.error(err);
      loading.innerHTML = 'The globe could not load. Check your connection and refresh.';
    });
    requestAnimationFrame(size);
    return api;
  }

  window.CoffeeGlobe = { create, ready };
})();
