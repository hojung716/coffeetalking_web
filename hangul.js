/* Virtual Hangul keyboard (2-beolsik layout).
   Builds syllables the way a real Korean input method does: ㅎ + ㅏ + ㄴ → 한.
   Exposes window.Hangul = { panel, press, state }. */
(function () {
  'use strict';
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
  const JONG = ['','ㄱ','ㄲ','ㄳ','ㄴ','ㄵ','ㄶ','ㄷ','ㄹ','ㄺ','ㄻ','ㄼ','ㄽ','ㄾ','ㄿ','ㅀ','ㅁ','ㅂ','ㅄ','ㅅ','ㅆ','ㅇ','ㅈ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
  const VCOMB = {'ㅗㅏ':'ㅘ','ㅗㅐ':'ㅙ','ㅗㅣ':'ㅚ','ㅜㅓ':'ㅝ','ㅜㅔ':'ㅞ','ㅜㅣ':'ㅟ','ㅡㅣ':'ㅢ'};
  const TCOMB = {'ㄱㅅ':'ㄳ','ㄴㅈ':'ㄵ','ㄴㅎ':'ㄶ','ㄹㄱ':'ㄺ','ㄹㅁ':'ㄻ','ㄹㅂ':'ㄼ','ㄹㅅ':'ㄽ','ㄹㅌ':'ㄾ','ㄹㅍ':'ㄿ','ㄹㅎ':'ㅀ','ㅂㅅ':'ㅄ'};
  const ROWS = [['q','w','e','r','t','y','u','i','o','p'],['a','s','d','f','g','h','j','k','l'],['z','x','c','v','b','n','m']];
  const QMAP = {q:'ㅂ',w:'ㅈ',e:'ㄷ',r:'ㄱ',t:'ㅅ',y:'ㅛ',u:'ㅕ',i:'ㅑ',o:'ㅐ',p:'ㅔ',a:'ㅁ',s:'ㄴ',d:'ㅇ',f:'ㄹ',g:'ㅎ',h:'ㅗ',j:'ㅓ',k:'ㅏ',l:'ㅣ',z:'ㅋ',x:'ㅌ',c:'ㅊ',v:'ㅍ',b:'ㅠ',n:'ㅜ',m:'ㅡ'};
  const QSHIFT = {q:'ㅃ',w:'ㅉ',e:'ㄸ',r:'ㄲ',t:'ㅆ',o:'ㅒ',p:'ㅖ'};

  const state = { open: { dText: true, trialText: true, practiceText: false }, shift: false, qwerty: false };
  let comp = null; // the syllable still being built; new jamo join it only while the caret has not moved

  const jamoFor = (k, shift) => (shift && QSHIFT[k]) || QMAP[k];
  function splitPair(map, v) { for (const k in map) if (map[k] === v) return [k[0], k[1]]; return null; }
  function dec(ch) {
    if (!ch) return null;
    const c = ch.charCodeAt(0) - 0xAC00;
    if (c < 0 || c > 11171) return null;
    return { L: Math.floor(c / 588), V: Math.floor((c % 588) / 28), T: c % 28 };
  }
  const syl = (L, V, T = 0) => String.fromCharCode(0xAC00 + (L * 21 + V) * 28 + T);

  function compose(prev, j) {
    const d = dec(prev);
    if (!JUNG.includes(j)) {
      if (d) {
        if (d.T === 0) { const t = JONG.indexOf(j); if (t > 0) return syl(d.L, d.V, t); }
        else { const c = TCOMB[JONG[d.T] + j]; if (c) return syl(d.L, d.V, JONG.indexOf(c)); }
      }
      return prev + j;
    }
    if (d) {
      if (d.T === 0) { const c = VCOMB[JUNG[d.V] + j]; return c ? syl(d.L, JUNG.indexOf(c)) : prev + j; }
      const tj = JONG[d.T], sp = splitPair(TCOMB, tj);
      if (sp) return syl(d.L, d.V, JONG.indexOf(sp[0])) + syl(CHO.indexOf(sp[1]), JUNG.indexOf(j));
      const L = CHO.indexOf(tj);
      if (L >= 0) return syl(d.L, d.V, 0) + syl(L, JUNG.indexOf(j));
      return prev + j;
    }
    if (prev && CHO.includes(prev)) return syl(CHO.indexOf(prev), JUNG.indexOf(j));
    if (prev && VCOMB[prev + j]) return VCOMB[prev + j];
    return prev + j;
  }
  function decompose(ch) {
    const d = dec(ch);
    if (d) {
      if (d.T) { const sp = splitPair(TCOMB, JONG[d.T]); return syl(d.L, d.V, sp ? JONG.indexOf(sp[0]) : 0); }
      const sp = splitPair(VCOMB, JUNG[d.V]);
      return sp ? syl(d.L, JUNG.indexOf(sp[0])) : CHO[d.L];
    }
    const sp = splitPair(VCOMB, ch);
    return sp ? sp[0] : '';
  }
  const composing = el => !!comp && comp.el === el && el.selectionStart === el.selectionEnd && el.selectionStart === comp.pos && el.value === comp.val;
  function setVal(el, before, after, keep) {
    el.value = before + after;
    el.selectionStart = el.selectionEnd = before.length;
    comp = keep ? { el, pos: before.length, val: el.value } : null;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function typeJamo(el, j) {
    const s = el.selectionStart, e = el.selectionEnd, v = el.value;
    let before = v.slice(0, s);
    if (composing(el)) before = before.slice(0, -1) + compose(before.slice(-1), j); else before += j;
    setVal(el, before, v.slice(e), true);
  }
  function insert(el, txt) { const s = el.selectionStart, e = el.selectionEnd, v = el.value; setVal(el, v.slice(0, s) + txt, v.slice(e), false); }
  function backspace(el) {
    const s = el.selectionStart, e = el.selectionEnd, v = el.value;
    if (s !== e) return setVal(el, v.slice(0, s), v.slice(e), false);
    if (composing(el)) { const before = v.slice(0, s), rest = decompose(before.slice(-1)); return setVal(el, before.slice(0, -1) + rest, v.slice(e), !!rest); }
    setVal(el, v.slice(0, Math.max(0, s - 1)), v.slice(e), false);
  }
  function refresh() {
    document.querySelectorAll('.kbkey').forEach(b => { const j = jamoFor(b.dataset.k, state.shift); b.querySelector('.j').textContent = j; b.setAttribute('aria-label', j); });
    document.querySelectorAll('[data-k="shift"]').forEach(b => b.classList.toggle('on', state.shift));
  }

  /* Called by the app when an on-screen key is clicked. */
  function press(targetId, k) {
    const el = document.getElementById(targetId);
    if (!el) return;
    if (k === 'shift') { state.shift = !state.shift; refresh(); return; }
    if (k === 'back') backspace(el);
    else if (k === 'enter') insert(el, '\n');
    else if (QMAP[k]) { typeJamo(el, jamoFor(k, state.shift)); if (state.shift) { state.shift = false; refresh(); } }
    else insert(el, k);
  }

  /* HTML for the keyboard under a writing box. */
  function panel(target) {
    if (!state.open[target]) return `<div class="row"><button type="button" class="btn small" data-act="kbToggle" data-v="${target}">⌨ Show Korean keyboard · 한글 자판</button></div>`;
    const key = k => { const j = jamoFor(k, state.shift);
      return `<button type="button" class="kbkey ${JUNG.includes(QMAP[k]) ? 'vowel' : ''}" data-act="kb" data-k="${k}" data-target="${target}" aria-label="${j}"><span class="j">${j}</span><small>${k}</small></button>`; };
    const sp = (lbl, k, cls = '', aria = '') => `<button type="button" class="${cls}" data-act="kb" data-k="${k}" data-target="${target}"${aria ? ` aria-label="${aria}"` : ''}>${lbl}</button>`;
    return `<div class="kb" role="group" aria-label="Korean keyboard">
      <div class="kb-row">${ROWS[0].map(key).join('')}</div>
      <div class="kb-row">${ROWS[1].map(key).join('')}</div>
      <div class="kb-row">${sp('⇧ Shift', 'shift', 'wide' + (state.shift ? ' on' : ''))}${ROWS[2].map(key).join('')}${sp('⌫', 'back', 'wide', 'Backspace')}</div>
      <div class="kb-row">${sp('.', '.')}${sp(',', ',')}${sp('?', '?')}${sp('!', '!')}${sp('space', ' ', 'space', 'Space')}${sp('↵', 'enter', 'wide', 'New line')}</div>
      <div class="row between small"><label class="row"><input type="checkbox" id="qw-${target}" data-change="qwerty" ${state.qwerty ? 'checked' : ''}> Type Korean with my own keyboard (r → ㄱ, k → ㅏ)</label>
        <button type="button" class="linkish" data-act="kbToggle" data-v="${target}">Hide keyboard</button></div>
      <p class="small muted">Blue keys are vowels. Shift gives ㄲ ㄸ ㅃ ㅆ ㅉ ㅒ ㅖ.</p>
    </div>`;
  }

  // Physical keyboard: when the option is on, QWERTY letters type Hangul inside writing boxes (.ko-input).
  document.addEventListener('keydown', e => {
    const el = e.target;
    if (!state.qwerty || !el.classList || !el.classList.contains('ko-input') || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (/^[a-zA-Z]$/.test(e.key)) { e.preventDefault(); typeJamo(el, jamoFor(e.key.toLowerCase(), e.shiftKey)); }
    else if (e.key === 'Backspace' && composing(el)) { e.preventDefault(); backspace(el); }
  });
  // Keep the caret in the writing box while tapping on-screen keys.
  document.addEventListener('mousedown', e => { if (e.target.closest('.kb-row button')) e.preventDefault(); });

  /* The keys you press to type `text`, one jamo per key: 마셨 → ㅁ ㅏ ㅅ ㅕ ㅆ.
     Used by the type-along practice to know which key comes next. */
  const VSPLIT = {};
  for (const k in VCOMB) VSPLIT[VCOMB[k]] = k;
  function strokes(text) {
    const out = [];
    for (const ch of String(text)) {
      const d = dec(ch);
      if (d) {
        out.push(CHO[d.L]);
        out.push(...(VSPLIT[JUNG[d.V]] || JUNG[d.V]));
        if (d.T) { const sp = splitPair(TCOMB, JONG[d.T]); if (sp) out.push(sp[0], sp[1]); else out.push(JONG[d.T]); }
      } else if (VSPLIT[ch]) out.push(...VSPLIT[ch]);
      else { const sp = splitPair(TCOMB, ch); if (sp) out.push(sp[0], sp[1]); else out.push(ch); }
    }
    return out;
  }
  /* Which on-screen key types this jamo: { k: 'd', shift: false } for ㅇ, { k: 'r', shift: true } for ㄲ. */
  function keyOf(j) {
    for (const k in QMAP) if (QMAP[k] === j) return { k, shift: false };
    for (const k in QSHIFT) if (QSHIFT[k] === j) return { k, shift: true };
    if (j === ' ') return { k: ' ', shift: false };
    if ('.,?!'.includes(j)) return { k: j, shift: false };
    return null;
  }

  window.Hangul = { panel, press, state, strokes, keyOf };
})();
