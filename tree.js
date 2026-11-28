/* My coffee tree — grows out of a coffee cup, one leaf per diary day.
   Stages: seed → sprout → seedling → young plant → little tree → blossoms (30) → coffee cherries (60) → harvest (100).
   Missed days never shrink the tree; it only looks "thirsty" (droopy, yellowish leaves) until the next diary.
   Exposes window.CoffeeTree = { svg, info, STAGES }. */
(function () {
  'use strict';
  const STAGES = [
    { min: 0,   name: 'Coffee seed',   ko: '씨앗' },
    { min: 1,   name: 'Sprout',        ko: '새싹' },
    { min: 3,   name: 'Seedling',      ko: '떡잎' },
    { min: 7,   name: 'Young plant',   ko: '어린 나무' },
    { min: 14,  name: 'Little tree',   ko: '작은 나무' },
    { min: 30,  name: 'Blooming tree', ko: '꽃 피는 나무' },
    { min: 60,  name: 'Cherry tree',   ko: '열매 맺는 나무' },
    { min: 100, name: 'Harvest tree',  ko: '수확하는 나무' }
  ];
  const G = 196, CX = 120;                       // ground (coffee surface) and trunk centre
  const rnd = i => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
  // Fixed branch layout so the tree keeps its shape while it grows.
  const BRANCHES = Array.from({ length: 10 }, (_, i) => ({
    t: 0.36 + 0.056 * i + rnd(i) * 0.03, side: i % 2 ? 1 : -1, ang: 38 + rnd(i + 20) * 24, len: 0.95 - i * 0.05
  }));

  function stageIndex(days) { let s = 0; STAGES.forEach((st, i) => { if (days >= st.min) s = i; }); return s; }
  function info(days) {
    const i = stageIndex(days), stage = STAGES[i], next = STAGES[i + 1] || null;
    return { index: i, stage, next, toNext: next ? next.min - days : 0,
             progress: next ? (days - stage.min) / (next.min - stage.min) : 1 };
  }

  const leaf = (x, y, rot, s, fill) =>
    `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(1)})"><ellipse rx="${s.toFixed(1)}" ry="${(s * 0.47).toFixed(1)}" fill="${fill}"/>` +
    `<path d="M${(-s * 0.8).toFixed(1)} 0H${(s * 0.8).toFixed(1)}" stroke="#fff" stroke-opacity=".28" stroke-width=".8"/></g>`;
  const flower = (x, y) =>
    `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">${[0, 72, 144, 216, 288].map(a =>
      `<ellipse rx="2.6" ry="1.5" cx="2.4" fill="#FFFDF7" transform="rotate(${a})"/>`).join('')}<circle r="1.2" fill="#E9B872"/></g>`;
  const cherry = (x, y) =>
    `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><circle r="3.6" fill="#C8402F"/><circle r="1.1" cx="-1.1" cy="-1.2" fill="#fff" opacity=".55"/></g>`;

  // Every visible piece of the tree, each with a stable key so new pieces can "pop" in.
  function parts(days, thirsty, wood = '#6B4226') {
    const out = [];
    if (days <= 0) {
      out.push({ key: 'seed', svg: `<ellipse cx="${CX}" cy="${G - 13}" rx="8" ry="5.4" fill="#7A4E2D"/><path d="M${CX - 4} ${G - 13}q4 -3.5 8 0" stroke="#4A2F1C" stroke-width="1.3" fill="none"/>` });
      return out;
    }
    const green = i => thirsty ? (i % 2 ? '#A39A58' : '#8E8D4E') : (['#2F6B3A', '#3E8A4B', '#4FA05C'][i % 3]);
    if (days < 3) {                              // sprout: a stem and a couple of soft leaves
      const h = 16 + days * 7;
      out.push({ key: 'trunk', svg: `<path d="M${CX} ${G} C ${CX - 3} ${G - h * 0.5}, ${CX + 3} ${G - h * 0.7}, ${CX} ${G - h}" stroke="#5E8C3A" stroke-width="3" fill="none" stroke-linecap="round"/>` });
      out.push({ key: 'cot1', svg: leaf(CX - 6, G - h, thirsty ? -35 : -55, 9, thirsty ? '#A39A58' : '#5FA35A') });
      out.push({ key: 'cot2', svg: leaf(CX + 6, G - h, thirsty ? 35 : 55, 9, thirsty ? '#8E8D4E' : '#6DB467') });
      if (days >= 2) out.push({ key: 'cot3', svg: leaf(CX, G - h * 0.55, -25, 7, thirsty ? '#A39A58' : '#4FA05C') });
      return out;
    }
    const g = Math.sqrt(Math.min(days, 100) / 100);
    const trunkH = 34 + 138 * g, w = 4 + 11 * g, topY = G - trunkH;
    out.push({ key: 'trunk', svg:
      `<path d="M${CX - w / 2} ${G} C ${CX - w / 2} ${G - trunkH * 0.4}, ${CX - w * 0.22} ${G - trunkH * 0.82}, ${CX - 1} ${topY} L ${CX + 1} ${topY} ` +
      `C ${CX + w * 0.22} ${G - trunkH * 0.82}, ${CX + w / 2} ${G - trunkH * 0.4}, ${CX + w / 2} ${G} Z" fill="${wood}"/>` });
    const ends = [];
    const nb = Math.min(BRANCHES.length, Math.floor((days - 1) / 3));
    for (let b = 0; b < nb; b++) {
      const br = BRANCHES[b], sy = G - trunkH * br.t;
      const L = (24 + 74 * g) * br.len * Math.min(1, 0.55 + (days - (b * 3 + 1)) / 12);
      const a = br.ang * Math.PI / 180, ex = CX + br.side * Math.sin(a) * L, ey = sy - Math.cos(a) * L;
      out.push({ key: 'br' + b, svg: `<path d="M${CX} ${sy.toFixed(1)} Q ${(CX + br.side * Math.sin(a) * L * 0.55).toFixed(1)} ${(sy - Math.cos(a) * L * 0.35).toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}" stroke="${wood}" stroke-width="${Math.max(1.6, w * 0.34).toFixed(1)}" fill="none" stroke-linecap="round"/>` });
      ends.push({ sy, ex, ey, side: br.side });
    }
    // a place on the tree for piece i: along a branch, or in the crown above the trunk
    const spot = (i, salt) => {
      if (ends.length && i % 4 !== 3) {
        const e = ends[i % ends.length], u = Math.min(1, 0.45 + rnd(i + salt + 100) * 0.62);
        return { x: CX + (e.ex - CX) * u + (rnd(i + salt + 200) - 0.5) * 12, y: e.sy + (e.ey - e.sy) * u + (rnd(i + salt + 300) - 0.5) * 12, side: e.side };
      }
      const ang = rnd(i + salt + 500) * Math.PI * 2, r = (8 + 30 * g) * Math.sqrt(rnd(i + salt + 600));
      return { x: CX + Math.cos(ang) * r, y: topY + Math.sin(ang) * r * 0.7 - 4, side: Math.cos(ang) >= 0 ? 1 : -1 };
    };
    const nLeaves = Math.min(80, days);          // one new leaf for every diary day
    for (let i = 0; i < nLeaves; i++) {
      const p = spot(i, 0);
      const rot = p.side * (35 + rnd(i + 400) * 60) - 15 + (thirsty ? p.side * 28 : 0);
      out.push({ key: 'lf' + i, svg: leaf(p.x, p.y + (thirsty ? 2 : 0), rot, 7 + 3.4 * g, green(i)) });
    }
    // A new stage opens with a small burst (4 blossoms / 4 cherries), then one more each diary day.
    if (days >= 30) for (let i = 0; i < Math.min(16, days - 26); i++) { const p = spot(i * 7 + 3, 1000); out.push({ key: 'fl' + i, svg: flower(p.x, p.y) }); }
    if (days >= 60) for (let i = 0; i < Math.min(18, days - 56); i++) { const p = spot(i * 5 + 1, 2000); out.push({ key: 'ch' + i, svg: cherry(p.x, p.y) }); }
    return out;
  }

  const POT =
    `<path d="M178 202h7a17 17 0 0 1 0 34h-12" fill="none" stroke="#F3E2C7" stroke-width="9" stroke-linecap="round"/>` +
    `<path d="M66 192h108v20a54 48 0 0 1-54 48a54 48 0 0 1-54-48z" fill="#F3E2C7"/>` +
    `<ellipse cx="${CX}" cy="192" rx="54" ry="9" fill="#FFF6E8"/><ellipse cx="${CX}" cy="193" rx="47" ry="6.5" fill="#4A3426"/>` +
    `<path d="M84 214c0 18 10 30 22 36" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".5"/>`;

  /* svg(days, { thirsty, prevDays, sway }) — prevDays marks the pieces added since then, so they pop in. */
  function svg(days, o = {}) {
    const list = parts(days, !!o.thirsty, o.wood);
    const before = o.prevDays != null ? new Set(parts(o.prevDays, !!o.thirsty, o.wood).map(p => p.key)) : null;
    let k = 0;
    const body = list.map(p => {
      const isNew = before && !before.has(p.key);
      return `<g class="tp${isNew ? ' pop' : ''}"${isNew ? ` style="--d:${(k++ * 0.07).toFixed(2)}s"` : ''}>${p.svg}</g>`;
    }).join('');
    const glow = days >= 100
      ? `<defs><radialGradient id="ctGlow"><stop offset="0" stop-color="#FFE7A8" stop-opacity=".9"/><stop offset="1" stop-color="#FFE7A8" stop-opacity="0"/></radialGradient></defs>` +
        `<circle class="ct-glow" cx="${CX}" cy="70" r="92" fill="url(#ctGlow)"/>` : '';
    return `<svg class="ctree${o.sway ? ' sway' : ''}${o.thirsty ? ' thirsty' : ''}" viewBox="0 0 240 264" role="img" aria-label="Coffee tree after ${days} diary days">` +
      `${glow}<g class="canopy">${body}</g>${POT}</svg>`;
  }

  window.CoffeeTree = { svg, info, STAGES };
})();
