/* My coffee tree — a real-looking coffee plant growing out of a coffee cup.
   Growth points: +1 for each diary day. A week (7 days in a row) without a diary drops one leaf
   (−1 point), and so does every further week away. At 100 points the coffee is harvested,
   the beans go onto the coffee shelf, and a new season starts from a fresh coffee bean.
   Stages: bean → sprout → seedling → young plant → coffee shrub → blossoms (30) →
           green cherries (50) → ripe cherries (75) → harvest (100).
   Exposes window.CoffeeTree = { svg, info, simulate, STAGES, MAX, LOSS_EVERY }. */
(function () {
  'use strict';
  const MAX = 100, LOSS_EVERY = 7;
  // Coffee beans along the way, the first time a season reaches these leaves (× the trees growing that season).
  // Same numbers as farm_beans_earned in supabase/009_farm.sql.
  const MILESTONE_BEANS = { 7: 1, 14: 1, 30: 2, 50: 3, 75: 3 };
  const STAGES = [
    { min: 0,   name: 'Coffee bean',        ko: '커피콩' },
    { min: 1,   name: 'Sprout',             ko: '새싹' },
    { min: 3,   name: 'Seedling',           ko: '떡잎' },
    { min: 7,   name: 'Young coffee plant', ko: '어린 커피나무' },
    { min: 14,  name: 'Coffee shrub',       ko: '자라는 커피나무' },
    { min: 30,  name: 'Coffee blossoms',    ko: '커피꽃' },
    { min: 50,  name: 'Green coffee cherries', ko: '초록 커피 열매' },
    { min: 75,  name: 'Ripe coffee cherries',  ko: '빨간 커피 열매' },
    { min: 100, name: 'Harvest',            ko: '수확' }
  ];
  const G = 196, CX = 120;
  const rnd = i => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
  const f = n => n.toFixed(1);

  function stageIndex(p) { let s = 0; STAGES.forEach((st, i) => { if (p >= st.min) s = i; }); return s; }
  function info(p) {
    const i = stageIndex(p), stage = STAGES[i], next = STAGES[i + 1] || null;
    return { index: i, stage, next, toNext: next ? next.min - p : 0, progress: next ? (p - stage.min) / (next.min - stage.min) : 1 };
  }

  /* ---------- growth rules, replayed from the diary dates ---------- */
  const addD = (ds, n) => { const d = new Date(ds + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  // dates: 'YYYY-MM-DD' of each diary (learner's local date); today: learner's local date.
  // Leaves drop only after a whole week away: every 7th day in a row without a diary drops one leaf.
  function simulate(dates, today) {
    const set = new Set(dates), sorted = [...set].sort();
    const out = { points: 0, season: 1, harvests: [], milestones: [], lostSinceLast: 0, totalLost: 0,
                  missedRun: 0, daysToLoss: LOSS_EVERY, wroteToday: set.has(today), wroteYesterday: set.has(addD(today, -1)) };
    if (!sorted.length) return out;
    let pts = 0, lost = 0, peak = 0, run = 0;
    for (let d = sorted[0]; d <= today; d = addD(d, 1)) {
      if (set.has(d)) {
        pts++; lost = 0; run = 0;
        if (pts > peak) {                                            // a new high this season: milestone beans (once per season)
          peak = pts;
          const m = MILESTONE_BEANS[pts];
          if (m) out.milestones.push({ season: out.harvests.length + 1, at: pts, beans: m, date: d });
        }
        if (pts >= MAX) { out.harvests.push(d); pts = 0; peak = 0; }  // harvest, then a new season
      } else if (d < today) {                                        // a past day without a diary
        run++;
        if (run % LOSS_EVERY === 0 && pts > 0) { pts--; lost++; out.totalLost++; }   // a full week away: drop a leaf
      }
    }
    out.points = pts; out.season = out.harvests.length + 1; out.lostSinceLast = lost;
    out.missedRun = out.wroteToday ? 0 : run;                        // past days in a row without a diary
    out.daysToLoss = LOSS_EVERY - (out.missedRun % LOSS_EVERY);     // 1 = skipping today too drops a leaf tonight
    return out;
  }

  /* ---------- drawing ---------- */
  // Coffee leaf: long, pointed at both ends, glossy, with a midrib.
  // Glossy coffee leaf: a lit upper half, a darker edge and a pale midrib, so the crown has depth.
  const leaf = (x, y, rot, s, fill) =>
    `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)})"><path d="M0 0Q${f(s * 0.5)} ${f(-s * 0.36)} ${f(s)} 0Q${f(s * 0.5)} ${f(s * 0.36)} 0 0Z" fill="${fill}" stroke="#1E3A22" stroke-opacity=".28" stroke-width=".7"/>` +
    `<path d="M${f(s * 0.06)} 0Q${f(s * 0.5)} ${f(-s * 0.3)} ${f(s * 0.94)} 0Z" fill="#fff" opacity=".13"/>` +
    `<path d="M${f(s * 0.08)} 0H${f(s * 0.9)}" stroke="#fff" stroke-opacity=".38" stroke-width=".8"/></g>`;
  // Coffee blossom cluster: a few white five-pointed stars.
  const blossom = (x, y, k) => `<g transform="translate(${f(x)} ${f(y)})">${[0, 1, 2].slice(0, 2 + (k % 2)).map(j => {
      const dx = (j - 1) * 3.4, dy = j % 2 ? -2.4 : 1;
      return `<g transform="translate(${f(dx)} ${f(dy)})">${[0, 72, 144, 216, 288].map(a => `<ellipse rx="2.3" ry=".9" cx="1.9" fill="#FFFEF8" transform="rotate(${a})"/>`).join('')}<circle r=".8" fill="#F1D98A"/></g>`;
    }).join('')}</g>`;
  // Coffee cherries: a tight cluster, green while unripe, red when ripe.
  const cherries = (x, y, color, k) => `<g transform="translate(${f(x)} ${f(y)})">${[[0, 0], [3.6, 1.2], [-3.2, 1.6], [0.6, 3.4]].slice(0, 2 + (k % 3)).map(([dx, dy]) =>
      `<circle cx="${dx}" cy="${dy}" r="2.6" fill="${color}"/><circle cx="${dx - 0.8}" cy="${dy - 0.9}" r=".7" fill="#fff" opacity=".5"/>`).join('')}</g>`;
  const bean = (x, y, s) => `<g transform="translate(${f(x)} ${f(y)}) rotate(-20)"><ellipse rx="${f(s)}" ry="${f(s * 0.7)}" fill="#6B4226"/>` +
    `<path d="M${f(-s * 0.8)} 0C${f(-s * 0.3)} ${f(-s * 0.35)} ${f(s * 0.3)} ${f(s * 0.35)} ${f(s * 0.8)} 0" stroke="#C99A6B" stroke-width="1.3" fill="none"/></g>`;

  function parts(p, o) {
    const out = [], thirsty = !!o.thirsty, wood = o.wood || '#6B4226';
    const green = i => thirsty ? (i % 2 ? '#A89F55' : '#958F4C') : (['#2E5E34', '#3B7A40', '#2A5230'][i % 3]);
    if (p <= 0) { out.push({ key: 'bean', svg: bean(CX, G - 14, 11) }); return out; }
    if (p < 3) {                                   // sprout: a hook-shaped stem still wearing the bean husk
      const h = 14 + p * 9;
      out.push({ key: 'trunk', svg: `<path d="M${CX} ${G} C ${CX - 4} ${G - h * 0.5}, ${CX + 4} ${G - h * 0.8}, ${CX} ${G - h}" stroke="#6E9A43" stroke-width="3" fill="none" stroke-linecap="round"/>` });
      if (p === 1) out.push({ key: 'husk', svg: bean(CX + 1, G - h - 3, 5.5) });
      else {
        out.push({ key: 'cot1', svg: `<ellipse cx="${CX - 7}" cy="${G - h}" rx="8" ry="5" fill="${thirsty ? '#A89F55' : '#6FAE52'}" transform="rotate(-18 ${CX - 7} ${G - h})"/>` });
        out.push({ key: 'cot2', svg: `<ellipse cx="${CX + 7}" cy="${G - h}" rx="8" ry="5" fill="${thirsty ? '#958F4C' : '#7DBA5C'}" transform="rotate(18 ${CX + 7} ${G - h})"/>` });
      }
      return out;
    }
    const g = Math.sqrt(Math.min(p, MAX) / MAX);
    const trunkH = 40 + 138 * g, w = 4 + 9 * g, topY = G - trunkH;
    out.push({ key: 'trunk', svg:
      `<path d="M${f(CX - w / 2)} ${G} C ${f(CX - w / 2)} ${f(G - trunkH * 0.45)}, ${f(CX - w * 0.2)} ${f(G - trunkH * 0.85)}, ${CX - 1} ${f(topY)} L ${CX + 1} ${f(topY)} ` +
      `C ${f(CX + w * 0.2)} ${f(G - trunkH * 0.85)}, ${f(CX + w / 2)} ${f(G - trunkH * 0.45)}, ${f(CX + w / 2)} ${G} Z" fill="${wood}"/>` +
      // light on the left of the trunk, bark lines
      `<path d="M${f(CX - w * .32)} ${G - 2} C ${f(CX - w * .3)} ${f(G - trunkH * .45)}, ${f(CX - w * .12)} ${f(G - trunkH * .8)}, ${CX - .5} ${f(topY + 6)}" stroke="#fff" stroke-opacity=".16" stroke-width="${f(Math.max(1, w * .18))}" fill="none" stroke-linecap="round"/>` +
      (p >= 14 ? [0.25, 0.5, 0.72].map(u => `<path d="M${f(CX - w * .22)} ${f(G - trunkH * u)} q${f(w * .2)} -3 ${f(w * .42)} 0" stroke="#000" stroke-opacity=".14" stroke-width=".9" fill="none"/>`).join('') : '') });

    // Tiers of opposite branches, spreading almost sideways and drooping a little at the tips.
    const tiers = Math.min(6, Math.max(1, Math.floor((p - 3) / 5) + 1));
    const branches = [];
    for (let t = 0; t < tiers; t++) {
      const y = G - trunkH * (0.32 + t * 0.105);
      const reach = (30 + 66 * g) * (1 - t * 0.09) * Math.min(1, 0.5 + (p - (3 + t * 5)) / 14);
      for (const side of [-1, 1]) {
        const ex = CX + side * reach, ey = y - reach * 0.12 + reach * 0.16 * rnd(t * 2 + (side > 0 ? 1 : 0));
        const key = `br${t}${side > 0 ? 'r' : 'l'}`;
        out.push({ key, svg: `<path d="M${CX} ${f(y)} Q ${f(CX + side * reach * 0.55)} ${f(y - reach * 0.22)} ${f(ex)} ${f(ey)}" stroke="${wood}" stroke-width="${f(Math.max(1.4, w * 0.3))}" fill="none" stroke-linecap="round"/>` });
        branches.push({ y, ex, ey, side, reach });
      }
    }
    // Leaf slots: the crown first, then node by node outward on every branch (pairs facing each other).
    const at = (b, u) => {               // point on branch b's curve at 0..1
      const mx = CX + b.side * b.reach * 0.55, my = b.y - b.reach * 0.22;
      const x = (1 - u) * (1 - u) * CX + 2 * (1 - u) * u * mx + u * u * b.ex;
      const y = (1 - u) * (1 - u) * b.y + 2 * (1 - u) * u * my + u * u * b.ey;
      return { x, y };
    };
    const slots = [{ x: CX, y: topY, rot: -60 }, { x: CX, y: topY, rot: -120 }, { x: CX, y: topY + 8, rot: -25 }, { x: CX, y: topY + 8, rot: -155 }];
    for (const u of [0.35, 0.6, 0.82, 1]) for (const b of branches) {
      const pt = at(b, u), base = b.side > 0 ? 0 : 180;
      slots.push({ x: pt.x, y: pt.y, rot: base - b.side * 42, node: true }, { x: pt.x, y: pt.y, rot: base + b.side * 48 });
    }
    const leafSize = 13 + 5 * g, nLeaves = Math.min(p, slots.length);
    for (let i = 0; i < nLeaves; i++) {
      const s = slots[i], droop = thirsty ? (s.rot > -90 && s.rot < 90 ? 24 : -24) : 0;
      out.push({ key: 'lf' + i, svg: leaf(s.x, s.y + (thirsty ? 1.5 : 0), s.rot + droop, leafSize, green(i)) });
    }
    // Blossoms and cherries sit at the nodes (where leaves meet the branch).
    const nodes = slots.filter(s => s.node);
    // Blossoms open from 30, then give way to cherries after 50.
    const bloom = p < 30 ? 0 : p < 50 ? Math.min(nodes.length, p - 26) : Math.max(0, Math.min(nodes.length, 10 - (p - 50)));
    for (let i = 0; i < bloom; i++) { const n = nodes[(i * 7) % nodes.length]; out.push({ key: 'fl' + i, svg: blossom(n.x, n.y + 2, i) }); }
    const fruit = p < 50 ? 0 : Math.min(nodes.length, 8 + Math.round((p - 50) * 1.2));
    const ripe = p < 75 ? 0 : (p - 74) / 26;      // share of red clusters
    for (let i = 0; i < fruit; i++) {
      const n = nodes[(i * 5 + 3) % nodes.length];
      const color = (i / Math.max(1, fruit)) < ripe || p >= MAX ? '#C8402F' : (i % 3 === 0 && p >= 70 ? '#D98E2B' : '#7DB24A');
      out.push({ key: 'ch' + i, svg: cherries(n.x + 2, n.y + 4, color, i) });
    }
    return out;
  }

  const POT =
    `<path d="M178 202h7a17 17 0 0 1 0 34h-12" fill="none" stroke="#F3E2C7" stroke-width="9" stroke-linecap="round"/>` +
    `<path d="M66 192h108v20a54 48 0 0 1-54 48a54 48 0 0 1-54-48z" fill="#F3E2C7"/>` +
    `<ellipse cx="${CX}" cy="192" rx="54" ry="9" fill="#FFF6E8"/><ellipse cx="${CX}" cy="193" rx="47" ry="6.5" fill="#4A3426"/>` +
    `<path d="M84 214c0 18 10 30 22 36" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".5"/>`;
  // Leaves lost to missed days lie on the soil (up to 6 shown).
  const fallen = n => Array.from({ length: Math.min(6, n) }, (_, i) =>
    leaf(CX - 34 + i * 13 + rnd(i + 900) * 4, 191 + rnd(i + 950) * 3, -10 + rnd(i + 990) * 40 - 20, 9, i % 2 ? '#8C6A3B' : '#A07A41')).join('');

  // Planted in the ground (the farm) instead of in a coffee cup.
  // a soft shadow, a mound of soil with a few pebbles, and grass tufts around it
  const MOUND = `<ellipse cx="${CX}" cy="${G + 8}" rx="62" ry="9" fill="#000" opacity=".14"/>` +
    `<ellipse cx="${CX}" cy="${G + 3}" rx="48" ry="10" fill="#6E4A31"/><ellipse cx="${CX}" cy="${G}" rx="38" ry="6" fill="#8A6040"/>` +
    `<ellipse cx="${CX - 18}" cy="${G + 1}" rx="3" ry="1.6" fill="#B08560"/><ellipse cx="${CX + 21}" cy="${G + 3}" rx="2.4" ry="1.3" fill="#B08560"/><ellipse cx="${CX + 6}" cy="${G - 2}" rx="1.8" ry="1" fill="#B08560"/>` +
    [[-46, 6], [-38, 9], [40, 8], [47, 5]].map(([dx, dy]) => `<path d="M${CX + dx - 5} ${G + dy} l2.5 -9 l2.5 9 l2.5 -12 l2.5 12 l2.5 -8 l1.5 8" fill="#5E9A4C" stroke="#467F38" stroke-width=".8" stroke-linejoin="round"/>`).join('');

  /* svg(points, { thirsty, fallen, prevPoints, wood, sway, ground, attrs })
     prevPoints marks new pieces so they pop in. ground: plant it in soil, not in a cup. attrs: extra attributes for the <svg> tag. */
  function svg(p, o = {}) {
    const list = parts(p, o);
    const before = o.prevPoints != null ? new Set(parts(o.prevPoints, o).map(x => x.key)) : null;
    let k = 0;
    const body = list.map(x => {
      const isNew = before && !before.has(x.key);
      return `<g class="tp${isNew ? ' pop' : ''}"${isNew ? ` style="--d:${(k++ * 0.06).toFixed(2)}s"` : ''}>${x.svg}</g>`;
    }).join('');
    const glow = p >= MAX
      ? `<defs><radialGradient id="ctGlow"><stop offset="0" stop-color="#FFE7A8" stop-opacity=".9"/><stop offset="1" stop-color="#FFE7A8" stop-opacity="0"/></radialGradient></defs>` +
        `<circle class="ct-glow" cx="${CX}" cy="80" r="96" fill="url(#ctGlow)"/>` : '';
    return `<svg class="ctree${o.sway ? ' sway' : ''}${o.thirsty ? ' thirsty' : ''}" viewBox="0 0 240 ${o.ground ? 214 : 264}" ${o.attrs || ''} role="img" aria-label="Coffee tree, ${p} leaves">` +
      `${glow}${o.ground ? MOUND : ''}<g class="canopy">${body}</g>${o.ground ? '' : POT}${o.fallen ? `<g class="fallen">${fallen(o.fallen)}</g>` : ''}</svg>`;
  }

  /* ---------- the farm grows with every harvest ----------
     Each harvest gives seeds: season 1 grows 1 tree, season 2 grows 2, … up to MAX_TREES.
     All trees grow together from the same diaries, so the same effort brings a bigger harvest.
     Each tree gives BEANS_PER_TREE coffee beans at harvest; beans decorate the farm.
     Same numbers as supabase/009_farm.sql. */
  const MAX_TREES = 6, BEANS_PER_TREE = 10;
  const trees = season => Math.max(1, Math.min(season, MAX_TREES));
  const beansFor = harvestNo => BEANS_PER_TREE * trees(harvestNo);          // beans from the n-th harvest
  const milestoneBeans = m => m.beans * trees(m.season);                     // beans from a growth milestone
  const seasonBeans = season => beansFor(season) + Object.values(MILESTONE_BEANS).reduce((s, b) => s + b, 0) * trees(season);
  // Everything earned so far: harvests + milestones. Takes a simulate() result (or just a harvest count).
  const beansEarned = sim => {
    if (typeof sim === 'number') { let s = 0; for (let k = 1; k <= sim; k++) s += beansFor(k); return s; }
    let s = 0;
    for (let k = 1; k <= (sim ? sim.harvests.length : 0); k++) s += beansFor(k);
    for (const m of (sim && sim.milestones) || []) s += milestoneBeans(m);
    return s;
  };

  window.CoffeeTree = { svg, info, simulate, STAGES, MAX, LOSS_EVERY, MAX_TREES, BEANS_PER_TREE, MILESTONE_BEANS,
                        trees, beansFor, milestoneBeans, seasonBeans, beansEarned };
})();
