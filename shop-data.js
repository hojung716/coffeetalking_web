/* coffeetalking shop: the starter catalog and the box illustrations.
   The catalog is the default list of products. The admin page copies it into the Supabase "products" table
   (주문·상품 tab → 기본 상품 넣기); after that the table is the source of truth and the admin can change it.
   The pictures are our own drawings, not the maker's package photos. To use real photos, take your own
   pictures of the boxes, put them in web/img/shop/, and set the product's image to img/shop/<file>.
   Exposes window.ShopData = { CATALOG, FLAVORS, art, SHIP_COUNTRIES }. */
(function () {
  'use strict';

  const CATALOG = [
    { slug: 'kanu-vanilla-latte', brand: 'KANU', name: 'KANU Vanilla Latte', name_ko: '카누 바닐라 라떼', pack: '24 sticks',
      flavor: 'vanilla', allergens: 'Milk', harvest_cost: 1, sort: 1,
      description: 'Sweet vanilla and soft, milky foam. An easy first Korean latte if you like your coffee sweet.' },
    { slug: 'kanu-tiramisu-latte', brand: 'KANU', name: 'KANU Tiramisu Latte', name_ko: '카누 티라미수 라떼', pack: '24 sticks',
      flavor: 'tiramisu', allergens: 'Milk', harvest_cost: 1, sort: 2,
      description: 'Cocoa, cream and coffee, like the dessert in a mug. Rich, but not heavy.' },
    { slug: 'kanu-chocolate-latte', brand: 'KANU', name: 'KANU Chocolate Latte', name_ko: '카누 초콜릿 라떼', pack: '24 sticks',
      flavor: 'chocolate', allergens: 'Milk', harvest_cost: 1, sort: 3,
      description: 'Chocolate first, coffee second. Warm and cosy for an evening diary.' },
    { slug: 'kanu-double-shot-latte', brand: 'KANU', name: 'KANU Double Shot Latte', name_ko: '카누 더블샷 라떼', pack: '24 sticks',
      flavor: 'doubleshot', allergens: 'Milk', harvest_cost: 1, sort: 4,
      description: 'Two shots of coffee in every stick, still smooth and creamy. For long study days.' },
    { slug: 'kanu-americano', brand: 'KANU', name: 'KANU Americano', name_ko: '카누 아메리카노', pack: '24 sticks',
      flavor: 'americano', allergens: '', harvest_cost: 1, sort: 5,
      description: 'Clean, simple black coffee. Add hot or iced water. No milk, no sugar.' }
  ];

  // box: front face, side: darker side, ink: text on the box, label: the label band, stick: the stick packets
  const FLAVORS = {
    vanilla:    { box: '#F2DDA4', side: '#DDC283', top: '#F8EAC4', ink: '#5A3B12', label: '#FFFDF6', labelInk: '#5A3B12', stick: '#F2DDA4', en: 'Vanilla Latte',     ko: '바닐라 라떼' },
    tiramisu:   { box: '#9A6849', side: '#7C5137', top: '#B28264', ink: '#FFF6EA', label: '#F3E3CC', labelInk: '#4A2C1B', stick: '#9A6849', en: 'Tiramisu Latte',    ko: '티라미수 라떼' },
    chocolate:  { box: '#5B3425', side: '#42251A', top: '#734635', ink: '#FBE9DA', label: '#E7C3A4', labelInk: '#3A1F14', stick: '#5B3425', en: 'Chocolate Latte',   ko: '초콜릿 라떼' },
    doubleshot: { box: '#C8905D', side: '#AA7546', top: '#D9A678', ink: '#2B1D15', label: '#FFF3E3', labelInk: '#2B1D15', stick: '#C8905D', en: 'Double Shot Latte', ko: '더블샷 라떼' },
    americano:  { box: '#26211E', side: '#161311', top: '#3A332E', ink: '#F4E6D4', label: '#E9B872', labelInk: '#26211E', stick: '#26211E', en: 'Americano',         ko: '아메리카노' }
  };

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* A box of 24 coffee sticks with three sticks leaning in front. Our own drawing, sized 240×200. */
  function art(flavor, o) {
    o = o || {};
    const c = FLAVORS[flavor] || FLAVORS.americano;
    const id = 'g' + Math.random().toString(36).slice(2, 8);
    const stick = (x, rot, h) => `<g transform="rotate(${rot} ${x + 5} 186)">
        <rect x="${x}" y="${186 - h}" width="11" height="${h}" rx="2.5" fill="${c.stick}" stroke="rgb(0 0 0 / .12)"/>
        <rect x="${x}" y="${186 - h}" width="11" height="15" rx="2.5" fill="${c.label}"/>
        <path d="M${x} ${186 - h + 15}h11" stroke="rgb(0 0 0 / .18)" stroke-dasharray="1.5 1.5"/>
        <text x="${x + 5.5}" y="${186 - h / 2 + 6}" font-family="Jua, sans-serif" font-size="6.5" fill="${c.ink}" text-anchor="middle" transform="rotate(-90 ${x + 5.5} ${186 - h / 2 + 4})">${esc(c.ko)}</text>
      </g>`;
    return `<svg class="box-art" viewBox="0 0 240 200" role="img" aria-label="${esc(o.label || 'A box of 24 ' + c.en + ' coffee sticks')}">
      <defs>
        <linearGradient id="${id}f" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></linearGradient>
        <radialGradient id="${id}s"><stop offset="0" stop-color="#2B1D15" stop-opacity=".28"/><stop offset="1" stop-color="#2B1D15" stop-opacity="0"/></radialGradient>
      </defs>
      <ellipse cx="122" cy="186" rx="96" ry="11" fill="url(#${id}s)"/>
      <path d="M58 50 L82 36 L198 36 L174 50 Z" fill="${c.top}"/>
      <path d="M174 50 L198 36 L198 166 L174 180 Z" fill="${c.side}"/>
      <rect x="58" y="50" width="116" height="130" fill="${c.box}"/>
      <rect x="58" y="50" width="116" height="130" fill="url(#${id}f)"/>
      <rect x="58" y="74" width="116" height="46" fill="${c.label}"/>
      <text x="116" y="97" font-family="Jua, sans-serif" font-size="17" fill="${c.labelInk}" text-anchor="middle">${esc(c.ko)}</text>
      <text x="116" y="111" font-family="'Noto Sans KR', sans-serif" font-size="8.5" font-weight="700" letter-spacing=".6" fill="${c.labelInk}" opacity=".75" text-anchor="middle">${esc(c.en.toUpperCase())}</text>
      <g transform="translate(96 132)" fill="none" stroke="${c.ink}" stroke-width="2.4" stroke-linecap="round" opacity=".9">
        <path d="M0 6h22v8a9 9 0 0 1-9 9h-4a9 9 0 0 1-9-9z" fill="${c.ink}" fill-opacity=".14"/>
        <path d="M22 9h3a4 4 0 0 1 0 8h-3"/>
        <path d="M6 -2c-2-3 2-5 0-8M13 -2c-2-3 2-5 0-8"/>
      </g>
      <circle cx="152" cy="158" r="14" fill="${c.label}"/>
      <text x="152" y="160" font-family="Jua, sans-serif" font-size="13" fill="${c.labelInk}" text-anchor="middle">24</text>
      <text x="152" y="167" font-family="'Noto Sans KR', sans-serif" font-size="4.6" font-weight="700" fill="${c.labelInk}" text-anchor="middle">STICKS</text>
      <path d="M174 50 L198 36" stroke="#fff" stroke-opacity=".25"/>
      ${stick(30, -14, 96)}${stick(44, -5, 104)}${stick(58, 5, 90)}
    </svg>`;
  }

  // Where we can ship. Same order as the sign-up country list.
  const SHIP_COUNTRIES = ['United States', 'Philippines', 'Indonesia', 'India', 'Brazil', 'Mexico', 'Vietnam', 'Japan', 'Thailand', 'Malaysia',
    'United Kingdom', 'France', 'Germany', 'Turkey', 'Russia', 'Spain', 'Canada', 'Australia', 'Argentina', 'Peru',
    'Chile', 'Colombia', 'Saudi Arabia', 'Egypt', 'Poland', 'Italy', 'Kazakhstan', 'Mongolia', 'Taiwan', 'China', 'South Korea'];

  window.ShopData = { CATALOG, FLAVORS, art, SHIP_COUNTRIES };
})();
