/* A country's coffee farm — a floating field of grass seen from above at an angle (isometric),
   where every learner of that country can plant one coffee tree with their name on it.
   - 10 spots across; more rows appear as the country plants more trees.
   - The sky follows the time of day in that country (morning, day, evening, night).
   - The farm itself grows with the number of trees: flowers → a fence → lanterns → a pond and a little café.

   CountryLand.svg({ country, trees:[{x,y,name,points,season,mine,teacher,watered,week}], hour, planting, sel })
     planting: free spots show a "+" you can tap (data-act="plantHere" data-v="x,y")
     sel:      index of the chosen tree (data-act="landTree" data-v=index)
   CountryLand.level(treeCount) -> { n, name, next, nextAt }
   Exposes window.CountryLand. */
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f = n => (+n).toFixed(1);
  const COLS = 10, TW = 96, TH = 48, SLAB = 30, PAD = 70, TOP = 170;
  const LEVELS = [
    { at: 0,  name: 'Bare field',    ko: '빈 들판' },
    { at: 3,  name: 'Flower field',  ko: '꽃 피는 들판' },
    { at: 6,  name: 'Fenced farm',   ko: '울타리 농장' },
    { at: 12, name: 'Lantern farm',  ko: '청사초롱 농장' },
    { at: 25, name: 'Coffee village', ko: '커피 마을' }
  ];
  function level(n) {
    let i = 0; LEVELS.forEach((l, k) => { if (n >= l.at) i = k; });
    const next = LEVELS[i + 1] || null;
    return { n: i + 1, name: LEVELS[i].name, ko: LEVELS[i].ko, next: next && next.name, nextAt: next && next.at };
  }
  const rnd = i => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

  function svg(o) {
    const trees = o.trees || [], lv = level(trees.length).n;
    const maxY = trees.reduce((m, t) => Math.max(m, t.y), -1);
    const rows = Math.min(60, Math.max(5, maxY + 2 + (o.planting ? 1 : 0)));
    const X0 = PAD + rows * TW / 2, Y0 = TOP;
    const W = PAD * 2 + (COLS + rows) * TW / 2, H = TOP + (COLS + rows) * TH / 2 + SLAB + 60;
    const at = (x, y) => [X0 + (x - y) * TW / 2, Y0 + (x + y) * TH / 2 + TH / 2];     // centre of spot (x, y)
    const T = [X0, Y0], Rc = [X0 + COLS * TW / 2, Y0 + COLS * TH / 2],
          B = [X0 + (COLS - rows) * TW / 2, Y0 + (COLS + rows) * TH / 2], L = [X0 - rows * TW / 2, Y0 + rows * TH / 2];
    const tod = window.CoffeeFarm ? CoffeeFarm.timeOf(o.hour == null ? 12 : o.hour) : 'day';
    const sk = (window.CoffeeFarm && CoffeeFarm.SKIES[tod]) || { top: '#86C1E6', bot: '#EEF5F0', sun: '#FFE59C', grass: '#8EBC69', grass2: '#74A553', far: '#A6BDCB', mid: '#8BB282' };
    const night = tod === 'night', id = 'cl' + tod;
    const taken = new Map(trees.map((t, i) => [t.x + ',' + t.y, i]));
    let out = '';

    // ---- sky, sun or moon, far hills ----
    out += `<defs>
      <linearGradient id="${id}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sk.top}"/><stop offset="1" stop-color="${sk.bot}"/></linearGradient>
      <linearGradient id="${id}side" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8A5A3A"/><stop offset="1" stop-color="#5A3A24"/></linearGradient>
      <linearGradient id="${id}side2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#76492E"/><stop offset="1" stop-color="#4A2F1D"/></linearGradient>
      <radialGradient id="${id}glow"><stop offset="0" stop-color="${sk.sun}" stop-opacity=".9"/><stop offset="1" stop-color="${sk.sun}" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#${id}sky)"/>`;
    if (night) out += Array.from({ length: 40 }, (_, i) => `<circle cx="${f(rnd(i) * W)}" cy="${f(rnd(i + 50) * TOP * 1.2)}" r="${f(.6 + rnd(i + 99) * 1.3)}" fill="#fff" opacity="${f(.4 + rnd(i + 7) * .6)}"/>`).join('');
    const sx = night ? W * .82 : tod === 'dawn' ? W * .16 : tod === 'dusk' ? W * .78 : W * .86, sy = night ? 60 : tod === 'day' ? 62 : 110;
    out += `<circle cx="${f(sx)}" cy="${sy}" r="70" fill="url(#${id}glow)"/>` +
      (night ? `<circle cx="${f(sx)}" cy="${sy}" r="20" fill="#FFF6D8"/><circle cx="${f(sx + 8)}" cy="${sy - 5}" r="17" fill="${sk.top}"/>`
             : `<circle cx="${f(sx)}" cy="${sy}" r="24" fill="${sk.sun}"/>`);
    if (!night) out += [0, 1, 2].map(i => { const cx = W * (.18 + i * .3) + rnd(i) * 40, cy = 50 + rnd(i + 3) * 50;
      return `<g opacity=".85" fill="#fff"><ellipse cx="${f(cx)}" cy="${f(cy)}" rx="38" ry="13"/><ellipse cx="${f(cx + 22)}" cy="${f(cy - 9)}" rx="22" ry="13"/><ellipse cx="${f(cx - 20)}" cy="${f(cy - 5)}" rx="18" ry="10"/></g>`; }).join('');
    const hy = Y0 + 40;
    out += `<path d="M0 ${hy} Q ${W * .2} ${hy - 70} ${W * .42} ${hy - 10} T ${W * .8} ${hy - 30} T ${W} ${hy} V ${H} H 0 Z" fill="${sk.far}" opacity=".7"/>` +
           `<path d="M0 ${hy + 50} Q ${W * .3} ${hy - 10} ${W * .55} ${hy + 40} T ${W} ${hy + 20} V ${H} H 0 Z" fill="${sk.mid}" opacity=".55"/>`;

    // ---- the floating field: soil sides, then grass spots ----
    out += `<ellipse cx="${f((L[0] + Rc[0]) / 2)}" cy="${f(B[1] + SLAB + 26)}" rx="${f((Rc[0] - L[0]) * .46)}" ry="22" fill="#000" opacity=".12"/>`;
    out += `<path d="M${f(L[0])} ${f(L[1])} L${f(B[0])} ${f(B[1])} L${f(B[0])} ${f(B[1] + SLAB)} L${f(L[0])} ${f(L[1] + SLAB)} Z" fill="url(#${id}side)"/>` +
           `<path d="M${f(B[0])} ${f(B[1])} L${f(Rc[0])} ${f(Rc[1])} L${f(Rc[0])} ${f(Rc[1] + SLAB)} L${f(B[0])} ${f(B[1] + SLAB)} Z" fill="url(#${id}side2)"/>`;
    // little stones in the soil
    for (let i = 0; i < 18; i++) {
      const u = rnd(i + 300), left = i % 2 === 0;
      const a = left ? L : B, b = left ? B : Rc;
      const x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u + 8 + rnd(i + 400) * (SLAB - 14);
      out += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(2 + rnd(i) * 3)}" ry="${f(1.4 + rnd(i + 9) * 1.6)}" fill="#C9A27A" opacity=".45"/>`;
    }
    out += `<path d="M${f(T[0])} ${f(T[1])} L${f(Rc[0])} ${f(Rc[1])} L${f(B[0])} ${f(B[1])} L${f(L[0])} ${f(L[1])} Z" fill="${sk.grass2}"/>`;
    for (let y = 0; y < rows; y++) for (let x = 0; x < COLS; x++) {
      const [cx, cy] = at(x, y), key = x + ',' + y, has = taken.has(key);
      const d = `M${f(cx)} ${f(cy - TH / 2)} L${f(cx + TW / 2)} ${f(cy)} L${f(cx)} ${f(cy + TH / 2)} L${f(cx - TW / 2)} ${f(cy)} Z`;
      out += `<path d="${d}" fill="${(x + y) % 2 ? sk.grass : sk.grass2}" stroke="rgba(255,255,255,.10)" stroke-width="1"/>`;
      // a few grass tufts so the field doesn't look flat
      if (!has && rnd(x * 7 + y * 13) > .72) { const gx = cx + (rnd(x + y * 3) - .5) * TW * .5, gy = cy + (rnd(y + x * 5) - .5) * TH * .4;
        out += `<path d="M${f(gx - 4)} ${f(gy)} l2 -7 l2 7 l2 -9 l2 9 l2 -6 l1 6" fill="none" stroke="#4E7F3B" stroke-width="1.4" stroke-linecap="round" opacity=".6"/>`; }
      if (has) out += `<ellipse cx="${f(cx)}" cy="${f(cy + 2)}" rx="${f(TW * .3)}" ry="${f(TH * .28)}" fill="#7A5236"/><ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(TW * .26)}" ry="${f(TH * .22)}" fill="#8E6343"/>`;
      else if (o.planting) out += `<g class="land-spot" data-act="plantHere" data-v="${x},${y}" role="button" aria-label="Plant here, row ${y + 1} spot ${x + 1}" tabindex="0">
          <path d="${d}" fill="#FFF7E6" fill-opacity=".001"/>
          <path d="M${f(cx)} ${f(cy - TH * .32)} L${f(cx + TW * .32)} ${f(cy)} L${f(cx)} ${f(cy + TH * .32)} L${f(cx - TW * .32)} ${f(cy)} Z" fill="#FFF7E6" fill-opacity=".22" stroke="#FFF7E6" stroke-opacity=".85" stroke-width="1.6" stroke-dasharray="5 4"/>
          <path d="M${f(cx - 6)} ${f(cy)} H${f(cx + 6)} M${f(cx)} ${f(cy - 6)} V${f(cy + 6)}" stroke="#FFF7E6" stroke-width="2.4" stroke-linecap="round"/></g>`;
    }
    // ---- the farm grows with the country ----
    if (lv >= 2) {                                   // flowers along the front edges
      for (let i = 0; i < 22; i++) {
        const u = (i + .5) / 22, left = i < 11, a = left ? L : B, b = left ? B : Rc, k = left ? i / 11 : (i - 11) / 11;
        const x = a[0] + (b[0] - a[0]) * (k + .045), y = a[1] + (b[1] - a[1]) * (k + .045) - 3;
        const col = ['#F28CA8', '#F6C744', '#FFFFFF', '#B48CF2', '#FF9F6B'][i % 5];
        out += `<path d="M${f(x)} ${f(y)} v-7" stroke="#467F38" stroke-width="1.6"/><circle cx="${f(x)}" cy="${f(y - 8)}" r="3.6" fill="${col}"/><circle cx="${f(x)}" cy="${f(y - 8)}" r="1.3" fill="#F2C14E"/>`;
        void u;
      }
    }
    if (lv >= 3) {                                   // a wooden fence along the back
      const fence = (a, b, n) => { let s = ''; for (let i = 0; i <= n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, y = a[1] + (b[1] - a[1]) * i / n;
        s += `<path d="M${f(x - 2.5)} ${f(y)} V${f(y - 26)} L${f(x)} ${f(y - 30)} L${f(x + 2.5)} ${f(y - 26)} V${f(y)} Z" fill="#EAD5B3" stroke="#B58E60" stroke-width="1"/>`; }
        return `<path d="M${f(a[0])} ${f(a[1] - 18)} L${f(b[0])} ${f(b[1] - 18)} M${f(a[0])} ${f(a[1] - 8)} L${f(b[0])} ${f(b[1] - 8)}" stroke="#C9A273" stroke-width="3"/>` + s; };
      out += fence(L, T, rows) + fence(T, Rc, COLS);
    }
    // ---- the trees (back to front), name tags, water drops ----
    const order = trees.map((t, i) => [t, i]).sort((a, b) => (a[0].x + a[0].y) - (b[0].x + b[0].y) || a[0].x - b[0].x);
    let tags = '';                                   // name tags go on top of every tree, so a tree in front never hides a name
    for (const [t, i] of order) {
      const [cx, cy] = at(t.x, t.y), w = TW * 1.18, h = w * 214 / 240, top = cy + 4 - h * .93, sel = o.sel === i;
      // visitors (landing page) get trees without names: no tag, and nothing to tap
      out += t.name ? `<g class="land-tree${sel ? ' sel' : ''}${t.mine ? ' mine' : ''}" data-act="landTree" data-v="${i}" role="button" tabindex="0" aria-label="${esc(t.name)}'s coffee tree, ${t.points} leaves">`
                    : `<g class="land-tree anon" aria-label="A coffee tree, ${t.points} leaves">`;
      if (sel || t.mine) out += `<ellipse cx="${f(cx)}" cy="${f(cy + 2)}" rx="${f(TW * .4)}" ry="${f(TH * .36)}" fill="none" stroke="${sel ? '#FFF4DC' : '#E9B872'}" stroke-width="${sel ? 3 : 2}" stroke-dasharray="${sel ? '' : '6 4'}"/>`;
      // (renamed class: the page's .ctree size rules are for trees standing alone, not trees inside this picture)
      out += window.CoffeeTree ? CoffeeTree.svg(t.points, { ground: true, attrs: `x="${f(cx - w / 2)}" y="${f(top)}" width="${f(w)}" height="${f(h)}" preserveAspectRatio="xMidYMax meet"` })
        .replace('class="ctree', 'class="land-ctree') : '';
      if (t.season > 1) out += `<text x="${f(cx + w * .3)}" y="${f(top + 16)}" font-size="13" text-anchor="middle">☕</text>`;
      if (t.watered) out += `<path class="land-drop" d="M${f(cx - w * .32)} ${f(top + 6)} c3 5 5 8 5 11 a5 5 0 0 1 -10 0 c0 -3 2 -6 5 -11z" fill="#8FCBF2" stroke="#fff" stroke-width="1"/>`;
      if (!t.name) { out += `</g>`; continue; }
      const label = t.name.length > 11 ? t.name.slice(0, 10) + '…' : t.name;
      const tag = `${label}${t.teacher ? ' · 선생님' : ''}`, tw = Math.max(46, tag.length * 8.2 + 18);
      const bg = t.mine ? '#E9B872' : t.teacher ? '#6A3FD1' : 'rgba(43,29,21,.82)', fg = t.mine ? '#2B1D15' : '#FFF4DC';
      tags += `<g class="land-tag" data-act="landTree" data-v="${i}"><rect x="${f(cx - tw / 2)}" y="${f(cy + 10)}" width="${f(tw)}" height="20" rx="10" fill="${bg}"${sel ? ' stroke="#FFF4DC" stroke-width="2"' : ''}/>` +
             `<text x="${f(cx)}" y="${f(cy + 24)}" text-anchor="middle" font-family="'Noto Sans KR', system-ui, sans-serif" font-size="11.5" font-weight="700" fill="${fg}">${esc(tag)}</text></g>`;
      out += `</g>`;
    }
    out += tags;
    // ---- level 4+: lanterns on the corners; level 5: a little café and a pond beside the field ----
    const deco = (key, x, y, s) => window.CoffeeFarm ? `<g transform="translate(${f(x)} ${f(y)}) scale(${s})">${CoffeeFarm.itemArt(key, {})}</g>` : '';
    if (lv >= 4) out += deco('lantern', L[0] + 18, L[1] - 4, .5) + deco('lantern', T[0], T[1] - 6, .45) + deco('lantern', Rc[0] - 18, Rc[1] - 4, .5);
    if (lv >= 5) out += deco('cafe', L[0] + 10, B[1] + SLAB + 10, .55) + deco('pond', Rc[0] - 30, B[1] + SLAB + 8, .6);
    // farm sign hanging in the top-left corner, clear of the trees
    const sign = `${o.country || ''} Coffee Farm`, sw = Math.max(120, sign.length * 8.4 + 26);
    out += `<g transform="translate(${f(24 + sw / 2)} 62)"><path d="M${f(-sw / 2 + 14)} -34 L${f(-sw / 2 + 24)} -60 M${f(sw / 2 - 14)} -34 L${f(sw / 2 - 24)} -60" stroke="#7A4E30" stroke-width="2"/>
      <rect x="${f(-sw / 2)}" y="-34" width="${f(sw)}" height="30" rx="7" fill="#C99460" stroke="#7A4E30" stroke-width="2.5"/>
      <text x="0" y="-13" text-anchor="middle" font-family="Jua, 'Noto Sans KR', sans-serif" font-size="16" fill="#3A2416">${esc(sign)}</text></g>`;

    return `<svg class="land-svg ${tod}" viewBox="0 0 ${f(W)} ${f(H)}" width="${f(W)}" height="${f(H)}" role="img" aria-label="${esc(o.country)} coffee farm with ${trees.length} trees">${out}</svg>`;
  }

  window.CountryLand = { svg, level, LEVELS };
})();
