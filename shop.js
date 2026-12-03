/* coffeetalking coffee shop (shop.html).
   Today: a harvested coffee tree (100 leaves) can be redeemed for a box of Korean coffee, shipped from Seoul.
   Later: the same products / orders tables become a paid shop (price_cents, kind = 'purchase', payment_ref).
   The server decides how many harvests someone has (supabase/008_shop.sql), never this page. */
'use strict';
(function () {
  const CFG = window.APP_CONFIG || {}, SD = window.ShopData, Tree = window.CoffeeTree;
  const HERO_WOOD = '#A9764F';
  const S = { sb: null, session: null, me: null, products: [], dbReady: false, shop: null, sim: null, orders: [], modal: null, busy: false };

  /* ---------- small helpers ---------- */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = id => document.getElementById(id);
  let toastTimer;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 4000); }
  async function q(req) { const { data, error } = await req; if (error) throw error; return data; }
  function localDate(tz) {
    try { const p = {}; new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).forEach(x => p[x.type] = x.value); return `${p.year}-${p.month}-${p.day}`; }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  const fmtDate = iso => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const money = (c, cur) => { try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: cur || 'USD' }).format(c / 100); } catch (e) { return '$' + (c / 100).toFixed(2); } };
  const selling = () => !!(CFG.shop && CFG.shop.selling);
  const art = (p, label) => p.image_url
    ? `<img class="box-photo" src="${esc(p.image_url)}" alt="${esc(label || p.name)}" loading="lazy">`
    : SD.art(p.flavor, { label: label || `${p.name}, ${p.pack}` });

  /* ---------- data ---------- */
  async function loadProducts() {
    try {
      const rows = await q(S.sb.from('products').select('*').eq('active', true).order('sort').order('id'));
      S.dbReady = true;
      S.products = rows.length ? rows : SD.CATALOG.map(p => ({ ...p, id: null }));
      if (!rows.length) S.dbReady = false;   // table exists but no products yet: show the catalog, redeem stays closed
    } catch (e) {
      console.warn('products table not ready', e);
      S.dbReady = false; S.products = SD.CATALOG.map(p => ({ ...p, id: null }));
    }
  }
  async function loadMine() {
    if (!S.session) { S.me = null; S.shop = null; S.sim = null; S.orders = []; return; }
    const uid = S.session.user.id;
    S.me = await q(S.sb.from('profiles').select('id, display_name, country, timezone, onboarded').eq('id', uid).maybeSingle()).catch(() => null);
    const tz = (S.me && S.me.timezone) || 'UTC';
    const [diaries, shop, orders] = await Promise.all([
      q(S.sb.from('diaries').select('local_date').eq('author_id', uid).order('local_date').limit(2000)).catch(() => []),
      q(S.sb.rpc('my_shop')).catch(() => null),
      q(S.sb.from('orders').select('*, order_items(name, qty)').eq('user_id', uid).order('created_at', { ascending: false })).catch(() => [])
    ]);
    S.sim = Tree ? Tree.simulate(diaries.map(d => d.local_date), localDate(tz)) : null;
    S.shop = shop; S.orders = orders || [];
  }
  const available = () => (S.shop ? S.shop.available : 0);

  /* ---------- page ---------- */
  function header() {
    $('topRight').innerHTML = S.session
      ? `<a class="btn small" href="./">My diary</a><button class="btn small" data-act="signout">Sign out</button>`
      : `<a class="btn small ghost-dark" href="./">How it works</a><button class="btn small primary" data-act="google">Sign in</button>`;
  }

  function statusPanel() {
    if (!S.session) return `<div class="shop-status">
        <p class="shop-status-big">Every diary is a leaf.<br>100 leaves = a box of coffee.</p>
        <div class="lp-cta-row"><a class="btn cta" href="./">Plant my coffee bean →</a></div>
        <p class="lp-micro">Free until ${esc(freeLabel())}. Google sign-in, no card.</p></div>`;
    const p = S.sim ? S.sim.points : 0, ready = available();
    if (ready > 0) return `<div class="shop-status ready">
        <span class="lp-kicker">Harvest ready</span>
        <p class="shop-status-big">You have <span class="hl">${ready} harvest${ready > 1 ? 's' : ''}</span> on your shelf ☕</p>
        <p class="lp-sub">Pick a box below and we'll send it from Seoul.</p>
        <div class="lp-cta-row"><button class="btn cta" data-act="toProducts">Pick my coffee →</button></div></div>`;
    const left = Tree ? Tree.MAX - p : 100;
    return `<div class="shop-status">
        <span class="lp-kicker">Your coffee tree · Season ${S.sim ? S.sim.season : 1}</span>
        <p class="shop-status-big"><span class="hl">${p}</span> / 100 leaves</p>
        <div class="tree-bar dark" role="progressbar" aria-label="Leaves to harvest" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}"><span style="width:${Math.max(3, p)}%"></span></div>
        <p class="lp-sub">${left} more diar${left === 1 ? 'y' : 'ies'} to your ${S.shop && S.shop.harvests ? 'next' : 'first'} box of Korean coffee.</p>
        <div class="lp-cta-row"><a class="btn cta" href="./">${S.sim && S.sim.wroteToday ? 'See my tree' : "Write today's diary →"}</a></div></div>`;
  }
  function freeLabel() {
    const d = new Date((CFG.freeUntil || '2027-02-07') + 'T00:00:00Z');
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  }

  function productCard(p) {
    const milk = /milk/i.test(p.allergens || '');
    const cost = p.harvest_cost || 1;
    let btn;
    if (!S.session) btn = `<button class="btn primary" data-act="google">Sign in to redeem</button>`;
    else if (!S.dbReady || !p.id) btn = `<button class="btn" disabled>Opening soon</button>`;
    else if (p.stock === 0) btn = `<button class="btn" disabled>Out of stock</button>`;
    else if (cost > 0 && available() >= cost) btn = `<button class="btn primary" data-act="redeem" data-v="${esc(p.slug)}">Redeem with ${cost} harvest${cost > 1 ? 's' : ''}</button>`;
    else {
      const left = S.sim ? (Tree.MAX - S.sim.points) + (cost - 1 - available()) * Tree.MAX : 100;
      btn = `<button class="btn" disabled>🌱 ${left} leaves to go</button>`;
    }
    const price = selling() && p.price_cents != null ? `<span class="shop-price">${money(p.price_cents, p.currency)}</span>` : '';
    return `<article class="shop-card">
      <div class="shop-art f-${esc(p.flavor)}">${art(p)}</div>
      <div class="shop-body">
        <span class="eyebrow">${esc(p.brand)} · ${esc(p.pack)}</span>
        <h3 class="shop-name">${esc(p.name)}</h3>
        <p class="shop-ko">${esc(p.name_ko)}</p>
        <p class="shop-desc">${esc(p.description)}</p>
        <div class="row">${milk ? '<span class="chip warn">Contains milk</span>' : '<span class="chip good">No milk</span>'}
          <span class="chip streak">☕ ${cost} harvest</span>${price}</div>
      </div>
      <div class="shop-foot">${btn}</div>
    </article>`;
  }

  const STEPS = [['requested', 'Ordered'], ['packing', 'Packing in Seoul'], ['shipped', 'On its way'], ['delivered', 'Delivered']];
  function orderCard(o) {
    const items = (o.order_items || []).map(i => `${esc(i.name)}${i.qty > 1 ? ' × ' + i.qty : ''}`).join(', ');
    const at = Math.max(0, STEPS.findIndex(s => s[0] === (o.status === 'paid' ? 'requested' : o.status)));
    const track = o.tracking_no ? `<p class="small">Tracking${o.carrier ? ` (${esc(o.carrier)})` : ''}: <b>${esc(o.tracking_no)}</b>
        · <a href="https://t.17track.net/en#nums=${encodeURIComponent(o.tracking_no)}" target="_blank" rel="noopener">Track it</a></p>` : '';
    return `<article class="card order-card">
      <div class="row between"><b>Order #${o.id} · ${items}</b><span class="small muted">${esc(fmtDate(o.created_at))}</span></div>
      ${o.status === 'cancelled' ? '<p><span class="chip bad">Cancelled</span> <span class="small muted">Your harvest went back on your shelf.</span></p>'
        : `<ol class="order-steps">${STEPS.map((s, i) => `<li class="${i < at ? 'done' : i === at ? 'here' : ''}">${s[1]}</li>`).join('')}</ol>`}
      ${track}
      <p class="small muted">To ${esc(o.ship_name)}, ${esc(o.ship_city)}, ${esc(o.ship_country)}</p>
      ${o.status === 'requested' ? `<div><button class="btn small danger" data-act="cancelOrder" data-v="${o.id}">Cancel this order</button></div>` : ''}
    </article>`;
  }

  const FAQ = [
    ['Is the coffee really free?', 'Yes. When your coffee tree reaches 100 leaves, you can redeem the harvest for one box. The box and the shipping from Korea are on us.'],
    ['How long does it take?', 'We pack orders in Seoul and send them with Korea Post. Most parcels arrive in 1 to 3 weeks, depending on your country and customs.'],
    ['Which countries do you ship to?', 'We ship to the countries in our country list. A few countries do not accept food with milk in parcels. If we cannot send a latte to you, we will write to you and you can pick the Americano instead.'],
    ['What happens to my tree after the harvest?', 'A new season starts from a fresh coffee bean. Every 100 leaves is another harvest, so you can get a new box every season.'],
    ['Can I just buy the coffee?', 'Not yet. We are building the coffeetalking shop for Korean coffee, snacks and study goods. Members will hear about it first.'],
    ['I made a mistake in my address.', 'You can cancel the order yourself while it says "Ordered", and order again. After it is packed, message us from the app.']
  ];

  /* ---------- "coming soon" page (until config.js sets shop: { open: true }) ----------
     Harvest rewards now live in the app (diary book + farm). The order code below stays for the paid shop later. */
  const shopOpen = () => !!(CFG.shop && CFG.shop.open);
  const SOON_FAQ = [
    ['When will the shop open?', 'We are getting it ready now. Members will hear about it first, in the app.'],
    ['What will you sell?', 'Korean coffee first, then snacks and study goods that Korean learners love, packed in Seoul.'],
    ['Where will you ship?', 'We plan to ship from Seoul to the countries in our country list. We will share prices and shipping before we open.'],
    ['Where are my harvest rewards?', 'In the app. Every harvest gives you your own Korean diary book and coffee beans to decorate your farm. Open "My farm" to see them.']
  ];
  function soonCard(p) {
    const milk = /milk/i.test(p.allergens || '');
    return `<article class="shop-card soon">
      <div class="shop-art f-${esc(p.flavor)}">${art(p)}<span class="soon-ribbon">Coming soon</span></div>
      <div class="shop-body">
        <span class="eyebrow">${esc(p.brand)} · ${esc(p.pack)}</span>
        <h3 class="shop-name">${esc(p.name)}</h3>
        <p class="shop-ko">${esc(p.name_ko)}</p>
        <p class="shop-desc">${esc(p.description)}</p>
        <div class="row">${milk ? '<span class="chip warn">Contains milk</span>' : '<span class="chip good">No milk</span>'}</div>
      </div>
      <div class="shop-foot"><button class="btn" disabled>Coming soon</button></div>
    </article>`;
  }
  function renderSoon() {
    const ps = S.products.length ? S.products : SD.CATALOG;
    $('shop').innerHTML = `
    <section class="lp-sec tone-dark shop-hero">
      <div class="lp-inner shop-hero-grid">
        <div>
          <span class="lp-kicker">coffeetalking shop · 준비 중</span>
          <h1 class="lp-mega">Korean coffee &amp; study goods.<br><span class="hl">Coming soon.</span></h1>
          <p class="lp-sub">We're getting a small shop ready: Korean coffee, snacks and study goods, packed in Seoul and sent to you.</p>
          <div class="shop-status">
            <p class="shop-status-big">Opening soon ☕<br>Members will hear first.</p>
            <div class="lp-cta-row"><a class="btn cta" href="./">${S.session ? 'Back to my farm →' : 'Start writing in Korean →'}</a></div>
          </div>
        </div>
        <div class="shop-soon-art" aria-hidden="true">${ps.slice(0, 3).map(p => `<div>${art(p, '')}</div>`).join('')}<span class="soon-ribbon big">Coming soon</span></div>
      </div>
    </section>

    <section class="lp-sec tone-white" id="products">
      <div class="lp-inner">
        <span class="lp-kicker dark lp-center-k">A first look · 미리 보기</span>
        <h2 class="lp-h center">What we're preparing</h2>
        <p class="lp-lede center">Korean stick coffee is the first thing on our shelf. More is on the way.</p>
        <div class="shop-grid">${ps.map(soonCard).join('')}</div>
      </div>
    </section>

    ${S.session && S.orders.length ? `<section class="lp-sec tone-milk" id="orders">
      <div class="lp-inner lp-narrow"><h2 class="lp-h">My coffee orders</h2><div class="stack">${S.orders.map(orderCard).join('')}</div></div>
    </section>` : ''}

    <section class="lp-sec tone-crema shop-soon">
      <div class="lp-inner lp-narrow center">
        <span class="lp-kicker dark">Meanwhile · 지금은</span>
        <h2 class="lp-h">Your harvest rewards live in the app</h2>
        <p class="lp-lede center">Every harvest gives you your own Korean diary book and coffee beans to decorate your farm. The next season grows one more tree.</p>
        <div class="lp-cta-row" style="justify-content:center"><a class="btn primary big" href="./">${S.session ? 'Open my farm' : 'See how it works'}</a></div>
      </div>
    </section>

    <section class="lp-sec tone-white">
      <div class="lp-inner lp-narrow">
        <h2 class="lp-h">Questions</h2>
        <div class="lp-faq">${SOON_FAQ.map(([qq, a]) => `<details><summary>${esc(qq)}</summary><p>${esc(a)}</p></details>`).join('')}</div>
      </div>
    </section>

    <footer class="lp-inner lp-foot shop-foot-legal">
      <span class="wordmark">coffee<b>talking</b></span>
      <span class="small muted">KANU is a trademark of Dongsuh Foods Corp. coffeetalking is an independent service and is not affiliated with Dongsuh Foods. Pictures are illustrations.</span>
      <span class="row small"><a href="terms.html">Terms</a><a href="refund.html">Refund</a><a href="privacy.html">Privacy</a></span>
    </footer>`;
  }

  function render() {
    header();
    if (!shopOpen()) return renderSoon();
    const sample = S.products[0] || SD.CATALOG[0];
    const mine = S.session && S.orders.length;
    $('shop').innerHTML = `
    <section class="lp-sec tone-dark shop-hero">
      <div class="lp-inner shop-hero-grid">
        <div>
          <span class="lp-kicker">coffeetalking coffee · 커피 수확</span>
          <h1 class="lp-mega">Grow your tree.<br><span class="hl">Get real Korean coffee.</span></h1>
          <p class="lp-sub">Write one Korean diary a day and your coffee tree grows a leaf. At 100 leaves you harvest it, and we send a box of Korean coffee from Seoul to your door.</p>
          ${statusPanel()}
        </div>
        <div class="shop-hero-art" aria-hidden="true">
          <div class="shop-hero-tree">${Tree ? Tree.svg(100, { wood: HERO_WOOD }) : ''}<span>Day 100 · Harvest</span></div>
          <div class="shop-hero-arrow">→</div>
          <div class="shop-hero-box">${art(sample, '')}<span>Shipped from Seoul</span></div>
        </div>
      </div>
    </section>

    <section class="lp-sec tone-milk shop-how">
      <div class="lp-inner">
        <h2 class="lp-h center">From your diary to your mug</h2>
        <ol class="shop-steps">
          <li><span class="shop-step-n">1</span><b>Write a diary a day</b><span>Every diary is +1 leaf. A teacher corrects it.</span></li>
          <li><span class="shop-step-n">2</span><b>Harvest at 100 leaves</b><span>One rest day a week is free. Extra missed days drop a leaf.</span></li>
          <li><span class="shop-step-n">3</span><b>Pick your coffee</b><span>We pack it in Seoul and ship it to you. Free.</span></li>
        </ol>
      </div>
    </section>

    <section class="lp-sec tone-white" id="products">
      <div class="lp-inner">
        <span class="lp-kicker dark lp-center-k">Harvest rewards · 수확 보상</span>
        <h2 class="lp-h center">Pick your harvest coffee</h2>
        <p class="lp-lede center">Korean office workers and students drink these stick lattes every day. Now you can too: one box of 24 sticks for every harvest.</p>
        ${S.session && !S.dbReady ? '<div class="alert warn"><span>The coffee shelf is being set up. You can redeem as soon as it opens.</span></div>' : ''}
        <div class="shop-grid">${S.products.map(productCard).join('')}</div>
      </div>
    </section>

    ${mine ? `<section class="lp-sec tone-milk" id="orders">
      <div class="lp-inner lp-narrow">
        <h2 class="lp-h">My coffee orders</h2>
        <div class="stack">${S.orders.map(orderCard).join('')}</div>
      </div>
    </section>` : ''}

    <section class="lp-sec tone-crema shop-soon">
      <div class="lp-inner lp-narrow center">
        <span class="lp-kicker dark">Coming later · 준비 중</span>
        <h2 class="lp-h">The coffeetalking shop is brewing</h2>
        <p class="lp-lede center">Korean coffee, snacks and study goods, packed in Seoul and sent to you. Members will hear first.</p>
      </div>
    </section>

    <section class="lp-sec tone-white">
      <div class="lp-inner lp-narrow">
        <h2 class="lp-h">Questions</h2>
        <div class="lp-faq">${FAQ.map(([qq, a]) => `<details><summary>${esc(qq)}</summary><p>${esc(a)}</p></details>`).join('')}</div>
      </div>
    </section>

    <footer class="lp-inner lp-foot shop-foot-legal">
      <span class="wordmark">coffee<b>talking</b></span>
      <span class="small muted">KANU is a trademark of Dongsuh Foods Corp. coffeetalking is an independent service and is not affiliated with Dongsuh Foods. Pictures are illustrations.</span>
      <span class="row small"><a href="terms.html">Terms</a><a href="refund.html">Refund</a><a href="privacy.html">Privacy</a></span>
    </footer>`;
    if (S.modal) renderModal();
  }

  /* ---------- redeem dialog ---------- */
  function renderModal() {
    document.querySelector('.shop-modal')?.remove();
    const m = S.modal, p = S.products.find(x => x.slug === m.slug); if (!p) return;
    const el = document.createElement('div');
    el.className = 'grow-overlay shop-modal';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'shopModalTitle');
    const country = m.done ? '' : ((S.me && S.me.country) || '');
    el.innerHTML = m.done
      ? `<div class="grow-card harvest shop-done">
          <div class="shop-done-art">${art(p, '')}</div>
          <span class="eyebrow">Order #${m.done}</span>
          <h2 id="shopModalTitle">Your coffee is ordered! <span class="hl">☕</span></h2>
          <p class="muted">We'll pack your ${esc(p.name)} in Seoul. You'll get a notice in the app when it ships, with a tracking number.</p>
          <button class="btn cta" type="button" data-act="closeModal">Great!</button>
        </div>`
      : `<form class="card shop-form" id="shipForm" novalidate>
          <div class="shop-form-head">
            <div class="shop-form-art">${art(p, '')}</div>
            <div><span class="eyebrow">Redeem 1 harvest</span><h2 id="shopModalTitle">${esc(p.name)}</h2><p class="small muted">${esc(p.name_ko)} · ${esc(p.pack)} · free shipping from Korea</p></div>
          </div>
          <p class="small">Where should we send it? Please write it in English letters, the way the post office in your country writes it.</p>
          <div class="field"><label for="shName">Full name</label><input type="text" id="shName" autocomplete="name" maxlength="80" required></div>
          <div class="field"><label for="shPhone">Phone number with country code <span class="muted">(the courier may call)</span></label><input type="tel" id="shPhone" autocomplete="tel" maxlength="30" placeholder="+1 555 123 4567" required></div>
          <div class="field"><label for="shCountry">Country</label><select id="shCountry" autocomplete="country-name" required>
            <option value="">Choose your country</option>${SD.SHIP_COUNTRIES.map(c => `<option ${c === country ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
          <div class="field"><label for="shLine1">Address</label><input type="text" id="shLine1" autocomplete="address-line1" maxlength="160" placeholder="Street and number" required></div>
          <div class="field"><label for="shLine2">Apartment, suite, etc. <span class="muted">(optional)</span></label><input type="text" id="shLine2" autocomplete="address-line2" maxlength="160"></div>
          <div class="grid3 shop-addr3">
            <div class="field"><label for="shCity">City</label><input type="text" id="shCity" autocomplete="address-level2" maxlength="80" required></div>
            <div class="field"><label for="shRegion">State / province</label><input type="text" id="shRegion" autocomplete="address-level1" maxlength="80"></div>
            <div class="field"><label for="shPostal">Postal code</label><input type="text" id="shPostal" autocomplete="postal-code" maxlength="20"></div>
          </div>
          <div class="field"><label for="shNote">Note for us <span class="muted">(optional)</span></label><input type="text" id="shNote" maxlength="300" placeholder="e.g. Leave it with the building guard"></div>
          ${/milk/i.test(p.allergens || '') ? '<p class="small muted">This latte contains milk. If your country does not accept milk products in parcels, we will write to you before sending.</p>' : ''}
          <label class="row small shop-consent"><input type="checkbox" id="shOk" required><span>I agree that coffeetalking uses this name, address and phone number only to ship this order (<a href="privacy.html" target="_blank" rel="noopener">Privacy</a>).</span></label>
          <p class="shop-err small" id="shErr" role="alert"></p>
          <div class="row between"><button class="btn" type="button" data-act="closeModal">Not now</button>
            <button class="btn primary big" type="submit" ${S.busy ? 'disabled' : ''}>${S.busy ? 'Sending…' : 'Send me this coffee'}</button></div>
        </form>`;
    document.body.appendChild(el);
    el.addEventListener('click', e => { if (e.target === el) closeModal(); });
    setTimeout(() => (el.querySelector('#shName') || el.querySelector('[data-act="closeModal"]'))?.focus(), 30);
  }
  function closeModal() {
    const wasDone = S.modal && S.modal.done; S.modal = null;
    document.querySelector('.shop-modal')?.remove();
    if (wasDone) document.getElementById('orders')?.scrollIntoView({ behavior: 'smooth' });
  }
  const ERR = {
    not_enough_harvests: "You don't have a harvest ready yet. Keep writing!",
    out_of_stock: 'Sorry, this box just ran out. Please pick another one.',
    product_not_found: 'This coffee is not available right now.',
    not_a_harvest_reward: 'This item cannot be redeemed with a harvest.',
    sign_in_required: 'Please sign in again.'
  };
  async function submitShip(form) {
    const v = id => (form.querySelector('#' + id)?.value || '').trim();
    const ship = { name: v('shName'), phone: v('shPhone'), country: v('shCountry'), line1: v('shLine1'), line2: v('shLine2'), city: v('shCity'), region: v('shRegion'), postal: v('shPostal') };
    const err = form.querySelector('#shErr');
    const missing = [['name', 'your full name'], ['phone', 'a phone number'], ['country', 'your country'], ['line1', 'your address'], ['city', 'your city']].find(([k]) => !ship[k]);
    if (missing) { err.textContent = `Please add ${missing[1]}.`; return; }
    if (!/^[+\d][\d\s()-]{4,}$/.test(ship.phone)) { err.textContent = 'Please check the phone number (numbers, spaces and + only).'; return; }
    if (!form.querySelector('#shOk').checked) { err.textContent = 'Please tick the box to let us use your address for shipping.'; return; }
    S.busy = true; form.querySelector('[type=submit]').disabled = true; form.querySelector('[type=submit]').textContent = 'Sending…';
    try {
      const id = await q(S.sb.rpc('redeem_harvest', { p_product: S.modal.slug, p_ship: ship, p_note: v('shNote') }));
      S.busy = false;
      await loadMine(); S.modal = { slug: S.modal.slug, done: id }; render();
    } catch (e) {
      S.busy = false; console.error(e);
      const m = (e && e.message) || '';
      const key = Object.keys(ERR).find(k => m.includes(k));
      err.textContent = key ? ERR[key] : /address_missing/.test(m) ? 'Please fill in every address field.' : /does not exist|schema cache/i.test(m) ? 'The coffee shelf is not open yet. Please try again later.' : 'Something went wrong. Please try again.';
      const b = form.querySelector('[type=submit]'); b.disabled = false; b.textContent = 'Send me this coffee';
    }
  }

  /* ---------- actions ---------- */
  const actions = {
    async google() { const { error } = await S.sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } }); if (error) throw error; },
    async signout() { await S.sb.auth.signOut(); },
    toProducts() { $('products')?.scrollIntoView({ behavior: 'smooth' }); },
    redeem(v) { if (!shopOpen()) return; if (available() < 1) return toast("You don't have a harvest ready yet."); S.modal = { slug: v }; renderModal(); },
    closeModal() { closeModal(); },
    async cancelOrder(v, b) {
      if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = 'Tap again to cancel'; return; }
      await q(S.sb.rpc('cancel_my_order', { p_order: +v }));
      await loadMine(); render(); toast('Order cancelled. Your harvest is back on your shelf.');
    }
  };
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-act]'); if (!b || !actions[b.dataset.act]) return;
    e.preventDefault();
    try { await actions[b.dataset.act](b.dataset.v, b); } catch (err) { console.error(err); toast('Something went wrong. Please try again.'); }
  });
  document.addEventListener('submit', e => { if (e.target.id === 'shipForm') { e.preventDefault(); if (!S.busy && S.modal && !S.modal.done) submitShip(e.target); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.modal && !S.busy) closeModal(); });

  /* ---------- start ---------- */
  async function boot() {
    if (!window.supabase || !CFG.supabaseUrl) { S.products = SD.CATALOG; render(); return; }
    S.sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey);
    S.sb.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || (event === 'SIGNED_IN' && session && (!S.session || S.session.user.id !== session.user.id))) {
        S.session = session; loadMine().then(render);
      }
    });
    S.session = (await S.sb.auth.getSession()).data.session;
    await Promise.all([loadProducts(), loadMine()]);
    render();
    if (location.hash === '#products' || location.hash === '#orders') setTimeout(() => $(location.hash.slice(1))?.scrollIntoView(), 60);
  }
  boot();
})();
