/* My coffee farm — the place the coffee trees grow, decorated with harvested coffee beans.
   scene() draws the farm: hills, a soil bed with this season's trees, and 8 spots for decorations.
   ITEMS costs must match supabase/009_farm.sql (farm_item_cost).
   Exposes window.CoffeeFarm = { ITEMS, SLOTS, itemArt, scene }. */
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f = n => (+n).toFixed(1);

  const ITEMS = [
    { key: 'sign',     name: 'Farm sign',    ko: '농장 팻말',   cost: 0 },
    { key: 'flowers',  name: 'Flower bed',   ko: '꽃밭',        cost: 5 },
    { key: 'fence',    name: 'Wooden fence', ko: '나무 울타리', cost: 5 },
    { key: 'bench',    name: 'Bench',        ko: '벤치',        cost: 10 },
    { key: 'lantern',  name: 'Silk lantern', ko: '청사초롱',    cost: 10 },
    { key: 'jars',     name: 'Onggi jars',   ko: '장독대',      cost: 15 },
    { key: 'bike',     name: 'Bicycle',      ko: '자전거',      cost: 15 },
    { key: 'cat',      name: 'Cat',          ko: '고양이',      cost: 20 },
    { key: 'dog',      name: 'Puppy',        ko: '강아지',      cost: 20 },
    { key: 'pond',     name: 'Pond',         ko: '연못',        cost: 25 },
    { key: 'pavilion', name: 'Pavilion',     ko: '정자',        cost: 35 },
    { key: 'cafe',     name: 'Little café',  ko: '작은 카페',   cost: 40 }
  ];
  const byKey = Object.fromEntries(ITEMS.map(i => [i.key, i]));

  // Where decorations can go: x, y = bottom centre, s = size (things at the back are smaller).
  const SLOTS = [
    { x: 84,  y: 338, s: .85, label: 'Left' },
    { x: 716, y: 338, s: .85, label: 'Right' },
    { x: 205, y: 262, s: .55, label: 'Back left', back: true },
    { x: 595, y: 262, s: .55, label: 'Back right', back: true },
    { x: 128, y: 428, s: .9,  label: 'Front left' },
    { x: 312, y: 432, s: .9,  label: 'Front' },
    { x: 488, y: 432, s: .9,  label: 'Front' },
    { x: 672, y: 428, s: .9,  label: 'Front right' }
  ];

  /* Each decoration is drawn around (0,0) = its bottom centre, about 130 wide and up to 115 tall. */
  function itemArt(key, o) {
    o = o || {};
    switch (key) {
      case 'sign': {
        const label = `${o.name || 'My'}의 농장`;
        const fit = label.length > 7 ? ` textLength="108" lengthAdjust="spacingAndGlyphs"` : '';
        return `<rect x="-4" y="-82" width="8" height="82" rx="2" fill="#7A4E30"/>
          <rect x="-62" y="-84" width="124" height="40" rx="7" fill="#C99460" stroke="#7A4E30" stroke-width="3"/>
          <text x="0" y="-57" text-anchor="middle" font-family="Jua, 'Noto Sans KR', sans-serif" font-size="19" fill="#3A2416"${fit}>${esc(label)}</text>`;
      }
      case 'flowers': {
        const cols = ['#F28CA8', '#F6C744', '#FFFFFF', '#B48CF2', '#F28CA8', '#FF9F6B', '#FFFFFF'];
        return `<ellipse cx="0" cy="-5" rx="60" ry="11" fill="#5E9A4C"/>` + cols.map((c, i) => {
          const x = -48 + i * 16, h = 22 + ((i * 7) % 3) * 8;
          return `<path d="M${x} -4V${-h}" stroke="#467F38" stroke-width="2.4"/><circle cx="${x}" cy="${-h}" r="6.5" fill="${c}"/><circle cx="${x}" cy="${-h}" r="2.4" fill="#F2C14E"/>`;
        }).join('');
      }
      case 'fence':
        return `<rect x="-66" y="-36" width="132" height="6" rx="2" fill="#C9A273"/><rect x="-66" y="-18" width="132" height="6" rx="2" fill="#C9A273"/>` +
          [-60, -36, -12, 12, 36, 60].map(x => `<path d="M${x - 6} 0V-44L${x} -52L${x + 6} -44V0Z" fill="#EAD5B3" stroke="#B58E60" stroke-width="2"/>`).join('');
      case 'bench':
        return `<rect x="-46" y="-34" width="6" height="34" fill="#5B4636"/><rect x="40" y="-34" width="6" height="34" fill="#5B4636"/>
          <rect x="-46" y="-70" width="5" height="40" fill="#5B4636"/><rect x="41" y="-70" width="5" height="40" fill="#5B4636"/>
          <rect x="-54" y="-38" width="108" height="9" rx="3" fill="#A86E3E"/>
          <rect x="-54" y="-68" width="108" height="8" rx="3" fill="#B97D49"/><rect x="-54" y="-55" width="108" height="8" rx="3" fill="#B97D49"/>`;
      case 'lantern':
        return `<circle cx="10" cy="-76" r="32" fill="#FFD98A" opacity=".28"/>
          <path d="M-30 0V-114H10" stroke="#5B4636" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M10 -114V-100" stroke="#5B4636" stroke-width="2"/>
          <rect x="-6" y="-102" width="32" height="6" rx="2" fill="#2F2A26"/>
          <path d="M-4 -96H24L28 -78H-8Z" fill="#C8302C"/><path d="M-8 -78H28L24 -60H-4Z" fill="#2B5DAA"/>
          <rect x="-2" y="-60" width="24" height="5" rx="2" fill="#2F2A26"/><path d="M10 -55V-40" stroke="#C8302C" stroke-width="3" stroke-linecap="round"/>`;
      case 'jars': {
        const jar = (x, s) => `<path d="M${f(x - 17 * s)} -10C${f(x - 27 * s)} ${f(-10 - 30 * s)} ${f(x - 15 * s)} ${f(-10 - 48 * s)} ${f(x)} ${f(-10 - 48 * s)}C${f(x + 15 * s)} ${f(-10 - 48 * s)} ${f(x + 27 * s)} ${f(-10 - 30 * s)} ${f(x + 17 * s)} -10Z" fill="#5A3A26"/>
          <ellipse cx="${f(x)}" cy="${f(-10 - 48 * s)}" rx="${f(13 * s)}" ry="${f(4.5 * s)}" fill="#3E281A"/>
          <path d="M${f(x - 12 * s)} ${f(-10 - 34 * s)}C${f(x - 14 * s)} ${f(-10 - 22 * s)} ${f(x - 10 * s)} ${f(-10 - 12 * s)} ${f(x - 6 * s)} -14" stroke="#fff" stroke-opacity=".22" stroke-width="${f(3 * s)}" fill="none" stroke-linecap="round"/>`;
        return `<rect x="-64" y="-11" width="128" height="11" rx="3" fill="#A9A39A"/>${jar(-36, .8)}${jar(34, .9)}${jar(0, 1.15)}`;
      }
      case 'bike':
        return `<circle cx="-30" cy="-20" r="18" fill="none" stroke="#2F2A26" stroke-width="4"/><circle cx="32" cy="-20" r="18" fill="none" stroke="#2F2A26" stroke-width="4"/>
          <path d="M-30 -20L-4 -20L16 -46L-14 -46ZM-4 -20L-16 -52M16 -46L32 -20M16 -46L12 -58" stroke="#3F8F8A" stroke-width="4.5" fill="none" stroke-linejoin="round" stroke-linecap="round"/>
          <rect x="-24" y="-57" width="16" height="5" rx="2.5" fill="#2F2A26"/><path d="M6 -59H22" stroke="#2F2A26" stroke-width="4" stroke-linecap="round"/>
          <path d="M20 -54H42L38 -38H24Z" fill="#C9965E"/><circle cx="27" cy="-56" r="3.5" fill="#F28CA8"/><circle cx="35" cy="-57" r="3.5" fill="#F6C744"/>`;
      case 'cat':
        return `<path d="M18 -8C42 -10 42 -40 30 -46" stroke="#E59A4A" stroke-width="7" fill="none" stroke-linecap="round"/>
          <ellipse cx="0" cy="-24" rx="21" ry="24" fill="#E59A4A"/><ellipse cx="0" cy="-18" rx="11" ry="15" fill="#FFF3E3"/>
          <path d="M-14 -60L-11 -77L-1 -66ZM14 -60L11 -77L1 -66Z" fill="#E59A4A"/><circle cx="0" cy="-55" r="16" fill="#E59A4A"/>
          <path d="M-6 -70V-64M0 -71V-65M6 -70V-64" stroke="#C26F28" stroke-width="2" stroke-linecap="round"/>
          <circle cx="-6" cy="-56" r="2" fill="#2B1D15"/><circle cx="6" cy="-56" r="2" fill="#2B1D15"/><path d="M-2 -50L0 -48L2 -50" stroke="#2B1D15" stroke-width="1.5" fill="none"/>`;
      case 'dog':
        return `<path d="M18 -26C34 -30 34 -48 22 -46C16 -45 20 -36 26 -38" stroke="#E6B97E" stroke-width="7" fill="none" stroke-linecap="round"/>
          <ellipse cx="0" cy="-24" rx="22" ry="24" fill="#E6B97E"/><ellipse cx="0" cy="-17" rx="12" ry="15" fill="#FFF6EA"/>
          <path d="M-16 -62L-12 -79L-2 -68ZM16 -62L12 -79L2 -68Z" fill="#D9A465"/><circle cx="0" cy="-56" r="17" fill="#E6B97E"/>
          <ellipse cx="0" cy="-49" rx="9" ry="7" fill="#FFF6EA"/><circle cx="0" cy="-52" r="2.6" fill="#2B1D15"/>
          <circle cx="-7" cy="-59" r="2" fill="#2B1D15"/><circle cx="7" cy="-59" r="2" fill="#2B1D15"/>
          <path d="M-3 -46Q0 -43 3 -46" stroke="#2B1D15" stroke-width="1.5" fill="none"/>`;
      case 'pond':
        return `<ellipse cx="0" cy="-15" rx="66" ry="17" fill="#6FA9CB"/><ellipse cx="0" cy="-17" rx="55" ry="11" fill="#98CBE6"/>
          <path d="M-30 -18Q-10 -22 10 -18" stroke="#fff" stroke-opacity=".6" stroke-width="2" fill="none"/>
          <circle cx="-24" cy="-15" r="6.5" fill="#5E9A4C"/><circle cx="20" cy="-19" r="5.5" fill="#5E9A4C"/><circle cx="20" cy="-22" r="3.2" fill="#F5A3BE"/>
          <ellipse cx="-62" cy="-8" rx="9" ry="5" fill="#B8B1A6"/><ellipse cx="60" cy="-10" rx="10" ry="6" fill="#A9A39A"/><ellipse cx="44" cy="-3" rx="7" ry="4" fill="#C4BDB2"/>`;
      case 'pavilion':
        return `<rect x="-58" y="-20" width="116" height="14" rx="2" fill="#8A5A36"/><rect x="-52" y="-6" width="10" height="6" fill="#6E4A31"/><rect x="42" y="-6" width="10" height="6" fill="#6E4A31"/>
          <rect x="-48" y="-84" width="7" height="64" fill="#A43A2E"/><rect x="41" y="-84" width="7" height="64" fill="#A43A2E"/><rect x="-4" y="-84" width="7" height="64" fill="#A43A2E" opacity=".75"/>
          <rect x="-52" y="-88" width="104" height="7" fill="#3F8F6A"/>
          <path d="M-78 -86Q-44 -92 -18 -112H18Q44 -92 78 -86Q70 -82 60 -86H-60Q-70 -82 -78 -86Z" fill="#3E4A45"/>
          <path d="M-18 -112H18" stroke="#2A332F" stroke-width="5" stroke-linecap="round"/>`;
      case 'cafe':
        return `<rect x="-52" y="-72" width="104" height="72" fill="#FAF3EA" stroke="#6B4226" stroke-width="3"/>
          <path d="M-62 -70L0 -108L62 -70Z" fill="#6B4226"/>
          ${[0, 1, 2, 3, 4, 5].map(i => `<path d="M${-52 + i * 17.3} -66h17.3v10a8.65 8.65 0 0 1 -17.3 0Z" fill="${i % 2 ? '#FFFFFF' : '#E9B872'}"/>`).join('')}
          <rect x="-14" y="-40" width="26" height="40" rx="2" fill="#A86E3E"/><circle cx="7" cy="-20" r="2" fill="#F2C14E"/>
          <rect x="20" y="-46" width="24" height="20" fill="#CFE6F1" stroke="#6B4226" stroke-width="2"/><path d="M32 -46V-26M20 -36H44" stroke="#6B4226" stroke-width="1.5"/>
          <circle cx="0" cy="-84" r="11" fill="#FAF3EA"/><path d="M-5 -88h9v5a4.5 4.5 0 0 1 -9 0Z" fill="#6B4226"/><path d="M4 -86h2a2 2 0 0 1 0 4h-2" stroke="#6B4226" stroke-width="1.5" fill="none"/>
          <text x="-38" y="-30" font-family="Jua, sans-serif" font-size="12" fill="#6B4226">카페</text>`;
      default: return '';
    }
  }
  // An item drawn on its own (for the shop list), sized to fit a 140×130 box.
  const itemIcon = key => `<svg viewBox="-70 -122 140 130" class="farm-icon" aria-hidden="true">${itemArt(key, { name: '나' })}</svg>`;

  /* ---------- the farm picture ----------
     A coffee plantation on a hillside: misty mountains, terraced slopes lined with rows of coffee shrubs and shade trees,
     then the learner's own soil bed with this season's trees, and the decorations in front.
     The sky follows the learner's own clock: dawn, day, dusk or night. */
  const SKIES = {
    dawn:  { top: '#F3B4A2', bot: '#FDE6C6', sun: '#FFC67A', sunX: 150, sunY: 196, far: '#C3A9B2', far2: '#B5A6A8', mist: '#FFE6D6', mid: '#93AE84', row: '#56804A', near: '#88AC70', grass: '#8FB86C', grass2: '#76A156', light: '#FFC99A', lightOp: .3 },
    day:   { top: '#86C1E6', bot: '#EEF5F0', sun: '#FFE59C', sunX: 690, sunY: 118, far: '#A6BDCB', far2: '#97B3B2', mist: '#FFFFFF', mid: '#8BB282', row: '#4B7C44', near: '#83B06A', grass: '#8EBC69', grass2: '#74A553', light: '#FFF1BE', lightOp: .2 },
    dusk:  { top: '#5C6BA6', bot: '#F4AB78', sun: '#FF995C', sunX: 600, sunY: 200, far: '#8A83A3', far2: '#7D8794', mist: '#F7C6A6', mid: '#7A9776', row: '#46693F', near: '#76985F', grass: '#7CA05D', grass2: '#66894C', light: '#FFAF78', lightOp: .28 },
    night: { top: '#141C38', bot: '#33416A', sun: '#F4EDD2', sunX: 660, sunY: 118, far: '#323F63', far2: '#2E4152', mist: '#7584B0', mid: '#38534F', row: '#26403A', near: '#3A5948', grass: '#41634A', grass2: '#34543D', light: '#9FB4FF', lightOp: 0, night: true }
  };
  const timeOf = hour => (hour >= 20 || hour < 5) ? 'night' : hour < 8 ? 'dawn' : hour < 17 ? 'day' : 'dusk';
  const rnd = i => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

  const cloud = (x, y, s, fill, op) => `<g class="farm-cloud" transform="translate(${x} ${y}) scale(${s})" opacity="${op}">
      <ellipse cx="0" cy="0" rx="34" ry="12" fill="${fill}"/><ellipse cx="-16" cy="-6" rx="18" ry="12" fill="${fill}"/>
      <ellipse cx="10" cy="-11" rx="20" ry="15" fill="${fill}"/><ellipse cx="28" cy="-3" rx="14" ry="9" fill="${fill}"/></g>`;
  // A shade tree (farms grow coffee under taller trees): a thin trunk and a layered round crown.
  const shadeTree = (x, y, s, sk) => `<g transform="translate(${x} ${y}) scale(${s})">
      <path d="M-2 0L-1.5 -46L1.5 -46L2 0Z" fill="${sk.night ? '#2A2B2E' : '#6B5444'}"/>
      <ellipse cx="0" cy="-54" rx="26" ry="15" fill="${sk.row}"/><ellipse cx="-12" cy="-62" rx="16" ry="11" fill="${sk.row}"/>
      <ellipse cx="11" cy="-64" rx="17" ry="12" fill="${sk.row}"/><ellipse cx="4" cy="-70" rx="12" ry="8" fill="${sk.mid}" opacity=".55"/></g>`;
  // Rows of coffee shrubs following the slope, smaller and denser further away.
  function coffeeRows(sk) {
    let out = '';
    const yAt = (x, r) => 214 + r * 11 + 7 * Math.sin(x / 120 + r * .7);
    for (let r = 0; r < 5; r++) {
      const size = 3.4 + r * 1.15, step = 7 + r * 1.8;
      // the earth path between the rows of the terrace
      let path = '';
      for (let x = -10; x <= 820; x += 20) path += `${x === -10 ? 'M' : 'L'}${x} ${f(yAt(x, r) + size * .9)}`;
      out += `<path d="${path}" stroke="${sk.night ? '#2A3530' : '#A88B63'}" stroke-width="${f(1 + r * .5)}" fill="none" opacity=".45"/>`;
      // the shrubs: a dark base, a fuller middle and a sunlit top, slightly different every time
      for (let x = -10, i = 0; x < 820; x += step * (.8 + rnd(r * 131 + i) * .45), i++) {
        const y = yAt(x, r) + rnd(r * 97 + i) * 1.2, s = size * (.8 + rnd(r * 53 + i) * .4);
        out += `<ellipse cx="${f(x)}" cy="${f(y + s * .25)}" rx="${f(s * 1.35)}" ry="${f(s * .75)}" fill="#1F3A22" opacity=".45"/>` +
          `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(s * 1.2)}" ry="${f(s * .95)}" fill="${sk.row}"/>` +
          (sk.night ? '' : `<ellipse cx="${f(x - s * .25)}" cy="${f(y - s * .45)}" rx="${f(s * .7)}" ry="${f(s * .45)}" fill="${sk.mid}" opacity=".7"/>`);
      }
    }
    return out;
  }

  // Sunbeams fanning down from the sun (not at night).
  const rays = (sk, id) => sk.night ? '' : `<g opacity="${sk === SKIES.day ? .16 : .24}" filter="url(#${id}soft)">${[-58, -34, -12, 10, 32].map((a, i) => {
      const r = a * Math.PI / 180, len = 520, w = 26 + i * 6;
      const x1 = sk.sunX + Math.sin(r) * len, y1 = sk.sunY + Math.cos(r) * len;
      const nx = Math.cos(r) * w, ny = -Math.sin(r) * w;
      return `<path d="M${sk.sunX} ${sk.sunY}L${f(x1 - nx)} ${f(y1 - ny)}L${f(x1 + nx)} ${f(y1 + ny)}Z" fill="${sk.light}"/>`;
    }).join('')}</g>`;
  // Big soft leaves in the very front corners, for depth.
  const foliage = (x, y, flip, sk) => {
    const c1 = sk.night ? '#1E3326' : '#3F6E3A', c2 = sk.night ? '#264232' : '#5A8F4A';
    return `<g transform="translate(${x} ${y}) scale(${flip ? -1 : 1} 1)" opacity=".96">
      <path d="M0 0C10 -40 40 -62 74 -66C60 -40 40 -14 0 0Z" fill="${c1}"/><path d="M0 0C30 -30 52 -36 70 -64" stroke="${c2}" stroke-width="2" fill="none"/>
      <path d="M-6 0C-8 -34 6 -66 30 -86C34 -52 22 -22 -6 0Z" fill="${c2}"/>
      <path d="M4 0C30 -14 62 -12 92 -2C64 8 30 10 4 0Z" fill="${c1}"/></g>`;
  };
  // Floating motes in the light by day, fireflies at night (animated in styles.css, still when motion is reduced).
  const motes = sk => Array.from({ length: sk.night ? 14 : 12 }, (_, i) => {
    const x = 40 + rnd(i + 900) * 720, y = sk.night ? 250 + rnd(i + 950) * 160 : 150 + rnd(i + 950) * 230;
    const style = `style="--d:-${f(rnd(i + 990) * 12)}s;--dur:${f(sk.night ? 3 + rnd(i + 970) * 3 : 12 + rnd(i + 970) * 8)}s"`;
    return sk.night
      ? `<g class="farm-firefly" ${style}><circle cx="${f(x)}" cy="${f(y)}" r="7" fill="#FFE98A" opacity=".25"/><circle cx="${f(x)}" cy="${f(y)}" r="2" fill="#FFF6C8"/></g>`
      : `<circle class="farm-mote" ${style} cx="${f(x)}" cy="${f(y)}" r="${f(1.2 + rnd(i + 930) * 1.6)}" fill="#FFFFFF" opacity=".7"/>`;
  }).join('');
  // A stepping-stone path from the front up to the soil bed (the squirrel stands on it).
  const path = id => `<path d="M352 440C362 414 396 398 386 372C380 358 394 350 392 346H432C432 352 446 362 440 376C430 400 446 418 456 440Z" fill="url(#${id}path)"/>` +
    [[404, 432, 15], [414, 408, 12.5], [405, 386, 10.5], [414, 366, 8.5], [410, 352, 7]].map(([x, y, r]) =>
      `<ellipse cx="${x}" cy="${y + 1.5}" rx="${f(r * 1.25)}" ry="${f(r * .5)}" fill="#6E5640" opacity=".35"/><ellipse cx="${x}" cy="${y}" rx="${f(r * 1.2)}" ry="${f(r * .48)}" fill="#D8CDBD"/><ellipse cx="${x - r * .25}" cy="${y - r * .12}" rx="${f(r * .6)}" ry="${f(r * .2)}" fill="#F1EADF" opacity=".8"/>`).join('');
  // The raised wooden bed the trees grow in: a back rim, the soil, then the front boards with grain and nails.
  const bedBack = `<rect x="146" y="292" width="508" height="14" rx="5" fill="#6E4529"/><rect x="146" y="292" width="508" height="4" rx="2" fill="#A0704A"/>`;
  const bedFront = id => `<rect x="142" y="330" width="516" height="24" rx="5" fill="url(#${id}wood)"/>
      <rect x="142" y="330" width="516" height="4" rx="2" fill="#D3A271"/>
      ${[0, 1, 2, 3, 4, 5, 6, 7].map(i => { const x = 142 + i * 64.5; return (i ? `<path d="M${f(x)} 333V353" stroke="#5E3B22" stroke-width="2" opacity=".55"/>` : '') +
        `<circle cx="${f(x + 8)}" cy="340" r="1.6" fill="#4A2E1C"/><circle cx="${f(x + 56)}" cy="340" r="1.6" fill="#4A2E1C"/>`; }).join('')}
      <path d="M160 344q60 -4 120 0t120 0t120 0t120 0" stroke="#5E3B22" stroke-width="1.2" fill="none" opacity=".35"/>
      <rect x="136" y="288" width="14" height="68" rx="4" fill="#7A4E30"/><rect x="650" y="288" width="14" height="68" rx="4" fill="#7A4E30"/>
      <rect x="136" y="288" width="14" height="5" rx="2" fill="#B07F55"/><rect x="650" y="288" width="14" height="5" rx="2" fill="#B07F55"/>
      <ellipse cx="400" cy="358" rx="270" ry="6" fill="#1E140E" opacity=".22"/>`;

  /* scene({ trees, points, thirsty, fallen, items:{slot:key}, name, edit, sel, sway, hour }) */
  function scene(o) {
    o = o || {};
    const T = window.CoffeeTree, n = Math.max(1, o.trees || 1), p = o.points || 0, items = o.items || {};
    const tod = o.hour == null ? 'day' : timeOf(o.hour), sk = SKIES[tod], id = 'f' + tod;
    const put = (i, key) => {
      const s = SLOTS[i]; if (!s || !byKey[key]) return '';
      const flat = key === 'pond' || key === 'flowers';
      return `<g class="farm-item" transform="translate(${s.x} ${s.y}) scale(${s.s})">
        ${flat ? '' : `<ellipse cx="6" cy="-1" rx="54" ry="7" fill="#1E140E" opacity="${sk.night ? .32 : .2}"/>`}${itemArt(key, { name: o.name })}</g>`;
    };
    // trees across the soil bed, a little different in size, every other one mirrored, each with a soft shadow
    const span = 440, gap = span / n, w = Math.min(n === 1 ? 260 : 230, gap * 1.35);
    let treesSvg = '', shadows = '';
    for (let i = 0; i < n; i++) {
      const cx = 400 - span / 2 + gap * (i + .5), tw = w * (.9 + .1 * ((i * 5) % 3) / 2), sc = tw / 240;
      shadows += `<ellipse cx="${f(cx + 10)}" cy="324" rx="${f(tw * .34)}" ry="7" fill="#1E140E" opacity="${sk.night ? .34 : .24}"/>`;
      // inline size: the page's .ctree { width:100% } would otherwise stretch a tree inside the farm picture
      const attrs = `x="${f(cx - tw / 2)}" y="${f(322 - 196 * sc)}" width="${f(tw)}" height="${f(214 * sc)}" style="width:${f(tw)}px;height:${f(214 * sc)}px"`;
      const t = T ? T.svg(p, { ground: true, thirsty: o.thirsty, fallen: i === 0 ? o.fallen : 0, sway: o.sway, attrs }) : '';
      treesSvg += i % 2 ? `<g transform="translate(${f(2 * cx)} 0) scale(-1 1)">${t}</g>` : t;
    }
    const target = i => {
      const s = SLOTS[i], r = 30 * s.s + 6, cy = s.y - 34 * s.s, has = !!items[i];
      return `<g class="farm-slot${o.sel === i ? ' sel' : ''}${has ? ' has' : ''}" data-act="farmSlot" data-v="${i}" role="button" aria-label="Spot ${i + 1}${has ? ': ' + esc(byKey[items[i]] ? byKey[items[i]].name : '') : ', empty'}">
        <circle cx="${s.x}" cy="${f(cy)}" r="${f(r)}"/>${has ? '' : `<path d="M${s.x - 8} ${f(cy)}h16M${s.x} ${f(cy - 8)}v16"/>`}</g>`;
    };
    // sky details
    const stars = sk.night ? Array.from({ length: 46 }, (_, i) =>
      `<circle cx="${f(rnd(i) * 800)}" cy="${f(74 + rnd(i + 50) * 120)}" r="${f(.6 + rnd(i + 99) * 1.2)}" fill="#fff" opacity="${f(.35 + rnd(i + 7) * .6)}"/>`).join('') : '';
    const sunOrMoon = sk.night
      ? `<circle cx="${sk.sunX}" cy="${sk.sunY}" r="40" fill="url(#${id}glow)"/><circle cx="${sk.sunX}" cy="${sk.sunY}" r="17" fill="${sk.sun}"/><circle cx="${sk.sunX + 7}" cy="${sk.sunY - 5}" r="15" fill="${sk.top}"/>`
      : `<circle cx="${sk.sunX}" cy="${sk.sunY}" r="120" fill="url(#${id}glow)"/><circle cx="${sk.sunX}" cy="${sk.sunY}" r="${tod === 'day' ? 24 : 30}" fill="${sk.sun}"/>`;
    const birds = tod === 'day' || tod === 'dawn'
      ? `<g fill="none" stroke="#4A4A55" stroke-width="1.6" stroke-linecap="round" opacity=".55"><path d="M300 120q5 -5 10 0q5 -5 10 0"/><path d="M326 108q4 -4 8 0q4 -4 8 0"/><path d="M342 126q3.5 -3.5 7 0q3.5 -3.5 7 0"/></g>` : '';
    const cloudFill = sk.night ? '#4D5B85' : '#FFFFFF';
    // the soil bed's texture: little clods, stones and dry leaves
    const soil = Array.from({ length: 70 }, (_, i) => {
      const x = 162 + rnd(i + 300) * 476, y = 304 + rnd(i + 400) * 34, r = .8 + rnd(i + 500) * 2;
      return `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(r * 1.5)}" ry="${f(r)}" fill="${i % 3 ? '#5C3B25' : '#A07A5A'}" opacity="${i % 3 ? .55 : .45}"/>`;
    }).join('');
    // grass blades along the bed and in the front
    const blades = (y0, count, seed, hMax) => Array.from({ length: count }, (_, i) => {
      const x = (i + rnd(i + seed) * .8) * (820 / count) - 10, h = hMax * (.45 + rnd(i + seed + 1) * .55), lean = (rnd(i + seed + 2) - .5) * 8;
      return `<path d="M${f(x)} ${y0}q${f(lean * .4)} ${f(-h * .6)} ${f(lean)} ${f(-h)}" stroke="${i % 2 ? sk.grass2 : sk.grass}" stroke-width="${f(1.6 + rnd(i + seed + 3) * 1.4)}" fill="none" stroke-linecap="round"/>`;
    }).join('');
    const wild = sk.night ? '' : Array.from({ length: 16 }, (_, i) =>
      `<circle cx="${f(20 + rnd(i + 700) * 760)}" cy="${f(414 + rnd(i + 760) * 20)}" r="${f(1.6 + rnd(i + 800))}" fill="${['#FFFFFF', '#F6D25C', '#F3A6C0'][i % 3]}"/>`).join('');
    const lanternGlow = sk.night ? Object.entries(items).filter(([, k]) => k === 'lantern').map(([i]) => {
      const s = SLOTS[i]; return `<circle cx="${f(s.x + 10 * s.s)}" cy="${f(s.y - 78 * s.s)}" r="${f(70 * s.s)}" fill="url(#${id}lamp)"/>`;
    }).join('') : '';
    const back = [2, 3].map(i => put(i, items[i])).join('');
    const front = [0, 1, 4, 5, 6, 7].map(i => put(i, items[i])).join('');
    const MID = 'M0 222Q140 182 300 208T600 198T800 212V440H0Z';
    return `<svg class="farm-svg farm-${tod}" viewBox="0 70 800 370" role="img" aria-label="${esc((o.name || 'My') + '’s coffee farm')} with ${n} coffee tree${n > 1 ? 's' : ''}">
      <defs>
        <linearGradient id="${id}sky" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${sk.top}"/><stop offset="1" stop-color="${sk.bot}"/></linearGradient>
        <radialGradient id="${id}glow"><stop offset="0" stop-color="${sk.sun}" stop-opacity=".75"/><stop offset="1" stop-color="${sk.sun}" stop-opacity="0"/></radialGradient>
        <radialGradient id="${id}light" gradientUnits="userSpaceOnUse" cx="${sk.sunX}" cy="${sk.sunY}" r="560"><stop offset="0" stop-color="${sk.light}" stop-opacity="1"/><stop offset="1" stop-color="${sk.light}" stop-opacity="0"/></radialGradient>
        <radialGradient id="${id}lamp"><stop offset="0" stop-color="#FFD98A" stop-opacity=".7"/><stop offset="1" stop-color="#FFD98A" stop-opacity="0"/></radialGradient>
        <linearGradient id="${id}soil" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#8E6445"/><stop offset="1" stop-color="#5E3D27"/></linearGradient>
        <linearGradient id="${id}field" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${sk.near}"/><stop offset="1" stop-color="${sk.grass2}"/></linearGradient>
        <linearGradient id="${id}dark" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#0B1230" stop-opacity=".15"/><stop offset="1" stop-color="#0B1230" stop-opacity=".45"/></linearGradient>
        <filter id="${id}blur" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="9"/></filter>
        <filter id="${id}soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="14"/></filter>
        <linearGradient id="${id}far" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${sk.far}"/><stop offset="1" stop-color="${sk.mist}" stop-opacity=".9"/></linearGradient>
        <linearGradient id="${id}far2" x1="0" x2="0" y1="0" y2="1"><stop offset=".1" stop-color="${sk.far2}"/><stop offset="1" stop-color="${sk.mid}"/></linearGradient>
        <linearGradient id="${id}midg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${sk.mid}"/><stop offset=".5" stop-color="${sk.near}"/></linearGradient>
        <linearGradient id="${id}path" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${sk.night ? '#5B5148' : '#C7A77E'}"/><stop offset="1" stop-color="${sk.night ? '#6E6052' : '#D9BD93'}"/></linearGradient>
        <linearGradient id="${id}wood" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#B07F55"/><stop offset="1" stop-color="#7A4E30"/></linearGradient>
        <radialGradient id="${id}vig" cx=".5" cy=".42" r=".78"><stop offset=".62" stop-color="#1E140E" stop-opacity="0"/><stop offset="1" stop-color="#1E140E" stop-opacity="${sk.night ? .45 : .22}"/></radialGradient>
        <clipPath id="${id}mid"><path d="${MID}"/></clipPath>
      </defs>
      <rect y="70" width="800" height="370" fill="url(#${id}sky)"/>
      <g class="farm-px" style="--k:14;--s:1.05">${stars}${sunOrMoon}
      ${cloud(140, 112, 1.1, cloudFill, sk.night ? .5 : .9)}${cloud(470, 96, .8, cloudFill, sk.night ? .4 : .75)}${cloud(760, 140, .7, cloudFill, sk.night ? .35 : .7)}
      ${rays(sk, id)}
      ${birds}</g>
      <g class="farm-px" style="--k:10;--s:1.04">
      <path d="M0 184Q90 138 180 160T360 130T520 152T680 126T800 142V440H0Z" fill="${sk.far}" opacity=".45"/>
      <path d="M0 196Q70 150 150 172T290 150T430 168T580 140T700 160T800 150V440H0Z" fill="url(#${id}far)"/>
      <path d="M0 206Q110 176 210 196T420 186T620 178T800 194V440H0Z" fill="url(#${id}far2)"/>
      <ellipse cx="400" cy="206" rx="460" ry="16" fill="${sk.mist}" opacity=".55" filter="url(#${id}blur)"/></g>
      <g class="farm-px" style="--k:5;--s:1.03">
      <path d="${MID}" fill="url(#${id}midg)"/>
      <g clip-path="url(#${id}mid)">${coffeeRows(sk)}</g>
      ${shadeTree(70, 214, .8, sk)}${shadeTree(540, 204, .7, sk)}${shadeTree(752, 214, .9, sk)}${shadeTree(300, 208, .55, sk)}</g>
      <path d="M0 262Q200 238 400 252T800 248V440H0Z" fill="url(#${id}field)"/>
      <path d="M0 266Q200 242 400 256T800 252" fill="none" stroke="#1E140E" stroke-width="12" opacity=".14" filter="url(#${id}blur)"/>
      <path d="M0 262Q200 238 400 252T800 248" fill="none" stroke="${sk.row}" stroke-width="2" opacity=".35"/>
      ${back}
      <g opacity=".9">${blades(300, 70, 1200, 9)}</g>
      ${bedBack}
      <rect x="150" y="300" width="500" height="34" fill="url(#${id}soil)"/>
      <path d="M172 306H628" stroke="#A47B58" stroke-width="2" stroke-linecap="round" opacity=".55"/>
      <path d="M182 314H618M178 322H622" stroke="#4E321F" stroke-width="2" stroke-dasharray="16 9" opacity=".6"/>
      ${soil}
      ${shadows}
      ${treesSvg}
      ${bedFront(id)}
      <path d="M0 400Q200 388 400 396T800 394V440H0Z" fill="${sk.grass}"/>
      ${path(id)}
      ${blades(442, 110, 2000, 16)}
      ${wild}
      ${front}
      <g class="farm-px" style="--k:-9">${foliage(-8, 446, false, sk)}${foliage(808, 446, true, sk)}</g>
      ${sk.night ? `<rect y="150" width="800" height="290" fill="url(#${id}dark)"/>${lanternGlow}` : `<rect y="70" width="800" height="370" fill="url(#${id}light)" opacity="${sk.lightOp}"/>`}
      ${motes(sk)}
      <rect y="70" width="800" height="370" fill="url(#${id}vig)" pointer-events="none"/>
      ${o.edit ? `<g class="farm-slots">${SLOTS.map((_, i) => target(i)).join('')}</g>` : ''}
    </svg>`;
  }

  /* Depth: the farm is drawn in layers (sky, mountains, hills, the ground, the front leaves). Moving the pointer
     over a farm shifts the far layers one way and the front leaves the other, like looking around a real place.
     The ground layer never moves, so decorations, slots and the squirrel over it stay where they are. */
  let pxSvg = null;
  document.addEventListener('pointermove', e => {
    const t = e.target && e.target.closest ? e.target : null;
    const svg = t && (t.closest('.farm-svg') || (t.closest('.farm-scene') && t.closest('.farm-scene').querySelector('.farm-svg')));
    if (pxSvg && pxSvg !== svg) { pxSvg.style.removeProperty('--fx'); pxSvg.style.removeProperty('--fy'); }
    pxSvg = svg || null;
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    svg.style.setProperty('--fx', f(((e.clientX - r.left) / r.width - .5) * 2));
    svg.style.setProperty('--fy', f(((e.clientY - r.top) / r.height - .5) * 2));
  }, { passive: true });

  window.CoffeeFarm = { ITEMS, SLOTS, byKey, itemArt, itemIcon, scene, timeOf, SKIES };
})();
