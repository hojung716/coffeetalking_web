/* coffeetalking — main app. Plain JavaScript, no build step.
   Data lives in Supabase; the rules (one diary a day, roles, local dates, who sees which video)
   are enforced in supabase/schema.sql and supabase/002_youtube.sql. */
'use strict';

const CFG = window.APP_CONFIG || {};
const CATS = {cvs:'편의점', oy:'올리브영', pc:'PC방', diary:'한국어 일기', other:'기타'};
const CAT_EN = {cvs:'Convenience store', oy:'Olive Young', pc:'PC bang', diary:'Korean diary', other:'Korean life'};
const WD = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const WD_KO = ['일','월','화','수','목','금','토'];
const DEL_REASONS = {'욕설·혐오 표현':'offensive or hateful language','스팸·광고':'spam or advertising','개인정보 노출':'personal information','주제와 무관한 내용':'off-topic content'};
const TZ_OPTIONS = ['Asia/Seoul','America/New_York','America/Chicago','America/Los_Angeles','America/Sao_Paulo','America/Mexico_City','America/Lima','America/Bogota','America/Argentina/Buenos_Aires','Europe/London','Europe/Paris','Europe/Berlin','Europe/Madrid','Europe/Warsaw','Europe/Istanbul','Europe/Moscow','Africa/Cairo','Asia/Riyadh','Asia/Kolkata','Asia/Almaty','Asia/Bangkok','Asia/Ho_Chi_Minh','Asia/Jakarta','Asia/Manila','Asia/Kuala_Lumpur','Asia/Taipei','Asia/Shanghai','Asia/Tokyo','Asia/Ulaanbaatar','Australia/Sydney','UTC'];
// Roughly ordered by how many people learn Korean / follow Korean content in each country (an estimate, not exact data).
const COUNTRIES = ['United States','Philippines','Indonesia','India','Brazil','Mexico','Vietnam','Japan','Thailand','Malaysia',
  'United Kingdom','France','Germany','Turkey','Russia','Spain','Canada','Australia','Argentina','Peru',
  'Chile','Colombia','Saudi Arabia','Egypt','Poland','Italy','Kazakhstan','Mongolia','Taiwan','China'];
const COUNTRY_EXTRA = ['South Korea','Other'];
const DIARY_SELECT = 'id, author_id, local_date, prompt, body, featured, like_count, report_count, created_at, ' +
  'author:profiles!diaries_author_id_fkey(display_name, country), ' +
  'corrections(id, author_id, role, body, note, created_at, author:profiles!corrections_author_id_fkey(display_name))';

/* ---------- time zone helpers ---------- */
function detectTz(){ try{ return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; }catch(e){ return 'UTC'; } }
function tzParts(tz, d = new Date()){
  const f = new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const p = {}; f.formatToParts(d).forEach(x => p[x.type] = x.value); return p;
}
function localDate(tz){ const p = tzParts(tz); return `${p.year}-${p.month}-${p.day}`; }
function localTime(tz){ const p = tzParts(tz); return `${p.hour}:${p.minute}`; }
function addDays(ds, n){ const d = new Date(ds + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0,10); }
function dayNum(ds){ return Math.floor(Date.parse(ds + 'T00:00:00Z') / 864e5); }
function weekday(ds){ return new Date(ds + 'T00:00:00Z').getUTCDay(); }
function msToMidnight(tz){ const p = tzParts(tz); return (86400 - ((+p.hour)*3600 + (+p.minute)*60 + (+p.second))) * 1000; }
function fmtDur(ms){ const m = Math.max(0, Math.floor(ms/60000)); return `${Math.floor(m/60)}h ${String(m%60).padStart(2,'0')}m`; }
function shortDate(ds){ const [, m, d] = ds.split('-'); return `${+m}/${+d}`; }
function hoursAgo(iso){ return Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 36e5)); }
function fmtTime(s){ s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s/3600), m = Math.floor(s%3600/60), x = s%60;
  return (h ? `${h}:${String(m).padStart(2,'0')}` : `${m}`) + ':' + String(x).padStart(2,'0'); }

/* ---------- small utils ---------- */
function esc(s){ return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function safeUrl(u){ return /^https?:\/\//i.test(u || '') ? u : 'https://www.youtube.com/'; }
function ytId(url){ const m = String(url || '').match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/); return m ? m[1] : null; }
function videoYtId(v){ return v.youtube_id || ytId(v.youtube_url); }
let toastTimer;
function toast(msg){ const t = document.getElementById('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 3500); }
function fail(err, msg){
  console.error(err);
  const m = err && err.message ? err.message : String(err);
  if(/does not exist|schema cache/i.test(m)) return toast('DB 업데이트가 필요해요: supabase/002_youtube.sql을 SQL Editor에서 실행하세요.');
  toast(msg || `Something went wrong: ${m}`);
}
async function q(req){ const { data, error } = await req; if(error) throw error; return data; }
function speak(text){
  try{ const u = new SpeechSynthesisUtterance(text); u.lang = 'ko-KR'; u.rate = .85; speechSynthesis.cancel(); speechSynthesis.speak(u); }
  catch(e){ toast('Audio is not available in this browser.'); }
}
function seeded(arr, seedStr){
  const a = arr.slice(); let h = 0; for(const c of seedStr) h = (h*31 + c.charCodeAt(0)) >>> 0;
  for(let i = a.length - 1; i > 0; i--){ h = (h*1103515245 + 12345) >>> 0; const j = h % (i+1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function diffWords(a, b){
  const A = a.split(/\s+/).filter(Boolean), B = b.split(/\s+/).filter(Boolean), n = A.length, m = B.length;
  const dp = Array.from({length:n+1}, () => new Array(m+1).fill(0));
  for(let i=n-1;i>=0;i--) for(let j=m-1;j>=0;j--) dp[i][j] = A[i]===B[j] ? dp[i+1][j+1]+1 : Math.max(dp[i+1][j], dp[i][j+1]);
  const out = []; let i = 0, j = 0;
  while(i<n && j<m){ if(A[i]===B[j]){ out.push(esc(A[i])); i++; j++; } else if(dp[i+1][j] >= dp[i][j+1]) out.push(`<del>${esc(A[i++])}</del>`); else out.push(`<ins>${esc(B[j++])}</ins>`); }
  while(i<n) out.push(`<del>${esc(A[i++])}</del>`); while(j<m) out.push(`<ins>${esc(B[j++])}</ins>`);
  return out.join(' ');
}
/* Example diary sentences: tap one to drop it in, then change a word to make it your own. */
const EXAMPLES = [
  ['오늘 카페에서 커피를 마셨어요.', 'I had coffee at a café today.'],
  ['한국 친구와 여행을 가고 싶어요.', 'I want to travel with a Korean friend.'],
  ['주말에 친구하고 영화를 봤어요.', 'I watched a movie with a friend on the weekend.'],
  ['요즘 한국 음식을 자주 먹어요.', 'I often eat Korean food these days.'],
  ['오늘은 조금 피곤했어요.', 'I was a little tired today.'],
  ['내일은 일찍 일어날 거예요.', "I'm going to get up early tomorrow."]
];
/* Type-along practice: pick an example, then type it yourself while the guide shows the next key. */
function exampleBox(target){
  const g = ui.typeGoal && ui.typeGoal.target === target ? ui.typeGoal : null;
  const done = ui.typeDone || new Set();
  return `<div class="ex-box">
    <div class="row between"><span class="small"><b>Example sentences</b> · 예시 문장</span><span class="small muted">Pick one and type it yourself</span></div>
    <div class="ex-list">${EXAMPLES.map(([ko, en], i) => `<button type="button" class="ex-item ${done.has(target + ':' + i) ? 'used' : ''}" data-act="exPick" data-v="${i}" data-target="${target}" aria-pressed="${!!g && g.idx === i}">
      <span class="ex-ko">${done.has(target + ':' + i) ? '✓ ' : ''}${esc(ko)}</span><span class="ex-en">${esc(en)}</span></button>`).join('')}</div>
    ${g ? `<div class="type-guide" id="tg-${target}">
        <div class="row between"><span class="eyebrow">Type this · 따라 써 보세요</span><button type="button" class="linkish small" data-act="exStop" data-v="${target}">Stop</button></div>
        <div class="tg-goal" aria-label="${esc(EXAMPLES[g.idx][0])}">${[...EXAMPLES[g.idx][0]].map(c => `<span>${c === ' ' ? '&nbsp;' : esc(c)}</span>`).join('')}</div>
        <div class="small muted">${esc(EXAMPLES[g.idx][1])}</div>
        <div class="tg-hint" aria-live="polite"></div>
      </div>`
      : `<p class="small muted"><b>How it works:</b> pick a sentence, then type it with the keyboard below. We'll show you which key comes next. Then change one word to make it yours: 카페 → 집, 커피 → 차.</p>`}
  </div>`;
}
/* Compares what was typed with the chosen sentence, key by key, and updates the guide and the glowing key. */
function updateGuide(){
  const g = ui.typeGoal; if(!g) return;
  const box = document.getElementById('tg-' + g.target), el = document.getElementById(g.target);
  document.querySelectorAll('.kb-row button.next').forEach(b => b.classList.remove('next'));
  if(!box || !el) return;
  const start = Math.min(g.start, el.value.length);   // never move the start here: the page may be mid-redraw
  const goal = EXAMPLES[g.idx][0], gs = Hangul.strokes(goal), ss = Hangul.strokes(el.value.slice(start));
  const ok = ss.length <= gs.length && ss.every((s, i) => s === gs[i]);
  let doneChars = 0, acc = 0;
  if(ok) for(const ch of goal){ const n = Hangul.strokes(ch).length; if(acc + n <= ss.length){ acc += n; doneChars++; } else break; }
  else { for(const ch of goal){ const n = Hangul.strokes(ch).length; if(acc + n <= ss.length && Hangul.strokes(goal.slice(0, doneChars + 1)).every((s, i) => s === ss[i])){ acc += n; doneChars++; } else break; } }
  box.querySelectorAll('.tg-goal span').forEach((s, i) => { s.className = i < doneChars ? 'done' : (i === doneChars ? (ok ? 'cur' : 'bad') : ''); });
  const hint = box.querySelector('.tg-hint'), finished = ok && ss.length === gs.length;
  box.classList.toggle('err', !ok); box.classList.toggle('finished', finished);
  const glow = sel => document.querySelectorAll(`.kb-row button[data-target="${g.target}"]${sel}`).forEach(b => b.classList.add('next'));
  if(!ok){
    hint.innerHTML = `<b>Oops!</b> That doesn't match. Press <kbd>⌫</kbd> to go back.`;
    glow('[data-k="back"]');
  }else if(finished){
    (ui.typeDone = ui.typeDone || new Set()).add(g.target + ':' + g.idx);
    hint.innerHTML = `<b>Perfect!</b> You typed it yourself. Now change one word to make it yours, or pick another sentence.`;
  }else{
    const j = gs[ss.length], key = Hangul.keyOf(j);
    const label = j === ' ' ? 'space' : esc(j);
    const kbd = key && /^[a-z]$/.test(key.k) ? ` <span class="muted">= ${key.shift ? 'Shift + ' : ''}<b>${key.k.toUpperCase()}</b> on your keyboard</span>` : '';
    hint.innerHTML = `Next key: <kbd>${label}</kbd>${kbd}`;
    if(key){ glow(`[data-k="${key.k === ' ' ? ' ' : key.k}"]`); if(key.shift && !Hangul.state.shift) glow('[data-k="shift"]'); }
  }
}
document.addEventListener('input', e => {
  const g = ui.typeGoal; if(!g || e.target.id !== g.target) return;
  if(e.target.value.length < g.start) g.start = e.target.value.length;   // the learner deleted back past the start
  updateGuide();
});
function countryOptions(cur){
  const list = [...COUNTRIES, ...COUNTRY_EXTRA]; if(cur && !list.includes(cur)) list.unshift(cur);
  return `<option value="" ${cur ? '' : 'selected'} disabled>Choose your country</option>` + list.map(c => `<option ${c === cur ? 'selected' : ''}>${esc(c)}</option>`).join('');
}

/* ---------- subtitle files (.srt / .vtt / .sbv / plain text) ---------- */
function parseTime(t){ const p = t.trim().replace(',', '.').split(':').map(Number); if(p.some(isNaN)) return null;
  return p.length === 3 ? p[0]*3600 + p[1]*60 + p[2] : p.length === 2 ? p[0]*60 + p[1] : p[0]; }
function parseSubs(text){
  const lines = String(text).replace(/^﻿/, '').replace(/\r/g, '').split('\n');
  const arrow = /^\s*([\d:.,]+)\s*-->\s*([\d:.,]+)/, sbv = /^\s*(\d+:\d{2}:\d{2}\.\d+),(\d+:\d{2}:\d{2}\.\d+)\s*$/;
  const clean = s => s.replace(/<[^>]+>/g, '').replace(/\{[^}]+\}/g, '').replace(/\s+/g, ' ').trim();
  if(!lines.some(l => arrow.test(l) || sbv.test(l))){
    // plain script: one sentence per line; drop list numbers like "12. " at the start
    return lines.map(l => clean(l).replace(/^\d+[.)]\s+/, '')).filter(l => l && l !== 'WEBVTT').map(t => ({ start:null, end:null, text:t }));
  }
  const cues = []; let cur = null;
  for(const raw of lines){
    const line = raw.trim(), m = line.match(arrow) || line.match(sbv);
    if(m){ cur = { start:parseTime(m[1]), end:parseTime(m[2]), text:[] }; cues.push(cur); continue; }
    if(!line){ cur = null; continue; }
    if(cur){ const c = clean(line); if(c) cur.text.push(c); }
  }
  const out = [];
  for(const c of cues){ const t = c.text.join(' ').trim(); if(!t) continue;
    if(out.length && out[out.length - 1].text === t){ out[out.length - 1].end = c.end; continue; } // auto-captions repeat lines
    out.push({ start:c.start, end:c.end, text:t }); }
  return out;
}
function alignEn(ko, en){
  if(!en.length) return ko.map(c => ({ ...c, en:'' }));
  const timed = ko.every(c => c.start != null) && en.every(c => c.start != null);
  return ko.map((c, i) => {
    if(!timed) return { ...c, en:(en[i] || {}).text || '' };
    let best = '', bo = 0;
    for(const e of en){ const o = Math.min(c.end, e.end) - Math.max(c.start, e.start); if(o > bo){ bo = o; best = e.text; } }
    return { ...c, en:best };
  });
}

const PLAY = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg>';
const PLAY_INLINE = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="currentColor"><path d="M4 2.5v11l9-5.5z"/></svg>';
// coffee cup used on the streak "stamp card"
const CUP = '<svg class="streak-icon" viewBox="0 0 64 64" aria-hidden="true"><path d="M10 22h36v10a18 18 0 0 1-18 18a18 18 0 0 1-18-18z" fill="#6B4226"/>' +
  '<path d="M46 26h3a8 8 0 0 1 0 16h-4" fill="none" stroke="#6B4226" stroke-width="4" stroke-linecap="round"/>' +
  '<path d="M20 6c-3 4 3 6 0 10M28 4c-3 4 3 6 0 10M36 6c-3 4 3 6 0 10" fill="none" stroke="#E9B872" stroke-width="3" stroke-linecap="round"/>' +
  '<rect x="6" y="53" width="44" height="3" rx="1.5" fill="#2B1D15"/></svg>';
// full logo for the sign-in screen (same drawing as logo.svg)
const LOGO = '<svg class="login-mark" viewBox="0 0 64 64" aria-hidden="true">' +
  '<path d="M22 4h22a8 8 0 0 1 8 8v8a8 8 0 0 1-8 8H34l-6 6v-6h-6a8 8 0 0 1-8-8v-8a8 8 0 0 1 8-8z" fill="#E9B872"/>' +
  '<text x="33" y="22.5" text-anchor="middle" font-family="Jua, \'Noto Sans KR\', sans-serif" font-size="15" fill="#2B1D15">가</text>' +
  '<path d="M10 34h36v8a16 16 0 0 1-16 16h-4a16 16 0 0 1-16-16z" fill="#6B4226"/>' +
  '<path d="M46 37h3a7 7 0 0 1 0 14h-4" fill="none" stroke="#6B4226" stroke-width="4" stroke-linecap="round"/>' +
  '<rect x="6" y="59" width="44" height="3" rx="1.5" fill="#2B1D15"/></svg>';

/* ---------- state ---------- */
let sb = null;
const st = {
  session:null, me:null, mode:'student',
  videos:[], calendar:{}, prompts:[], mission:{en:'',ko:'',alt:''},
  activity:{}, diaries:[], notifs:[], myLikes:new Set(), myReports:new Set(), plan:null,
  admin:{ stats:null, diaries:[], modLog:[], members:[], settings:null }
};
const ui = { studentView:'home', adminView:'dash', said:false, pick:null, feedTab:'all', openDiary:null, suggestFor:null,
  video:null, vquiz:null, lines:null, showEn:true, diaryPrompt:null, adminDiary:null, newRows:3, confirmDel:null,
  editVideo:null, subDraft:null, lpReveal:false, busy:false };

/* ---------- derived ---------- */
function visibleVideos(){ return st.mode === 'admin' ? st.videos : st.videos.filter(v => v.published); }
function allExprs(){ return visibleVideos().flatMap(v => v.expressions.map(e => ({...e, vid:v.id, cat:v.category}))); }
function exprById(id){ return allExprs().find(e => e.id === id); }
function todayStr(){ return localDate(st.me.timezone); }
function isDone(ds){ const a = st.activity[ds]; return !!(a && (a.sentence || a.diary)); }
function streak(){ const t = todayStr(); let d = isDone(t) ? t : addDays(t, -1), n = 0; while(isDone(d)){ n++; d = addDays(d, -1); } return n; }
function todayExpr(ds = todayStr()){
  const e = st.calendar[ds] && exprById(st.calendar[ds]);
  if(e) return e;
  const all = allExprs(); return all.length ? all[dayNum(ds) % all.length] : null;
}
function todayPrompt(ds = todayStr()){ return st.prompts.length ? st.prompts[dayNum(ds) % st.prompts.length] : {ko:'자유 주제', en:'Free topic'}; }
function hasTeacher(d){ return d.corrections.some(c => c.role === 'teacher'); }
function unread(){ return st.notifs.filter(n => !n.read).length; }
function isAdmin(){ return st.me && st.me.role === 'admin'; }
function deadlineText(){
  const ms = fmtDur(msToMidnight(st.me.timezone)), s = streak();
  if(isDone(todayStr())) return `Today counts. Your next day starts in ${ms}.`;
  if(s > 0) return `Practice or write within ${ms} to keep your ${s}-day streak.`;
  return `Start a new streak: practice or write within ${ms}.`;
}

/* ---------- loading data ---------- */
async function loadContent(){
  const seoul = localDate('Asia/Seoul');
  const [videos, prompts, mission, cal] = await Promise.all([
    q(sb.from('videos').select('id, category, title, youtube_url, youtube_id, published, published_at, created_at, expressions(id, ko, en, rom, sort)')),
    q(sb.from('prompts').select('id, ko, en, sort').order('sort').order('id')),
    q(sb.from('mission').select('en, ko, alt').eq('id', 1).maybeSingle()),
    q(sb.from('sentence_calendar').select('day, expression_id').gte('day', addDays(seoul, -3)).lte('day', addDays(seoul, 40)))
  ]);
  videos.forEach(v => v.expressions.sort((a, b) => a.sort - b.sort || a.id - b.id));
  videos.sort((a, b) => Date.parse(b.published_at || b.created_at) - Date.parse(a.published_at || a.created_at) || b.id - a.id);
  st.videos = videos; st.prompts = prompts; st.mission = mission || {en:'', ko:'', alt:''};
  st.calendar = Object.fromEntries(cal.map(r => [r.day, r.expression_id]));
}
async function loadMine(){
  const uid = st.me.id;
  const [acts, notifs, likes, reports] = await Promise.all([
    q(sb.from('activities').select('local_date, sentence, diary').eq('user_id', uid).gte('local_date', addDays(todayStr(), -120))),
    q(sb.from('notifications').select('id, text, read, created_at').eq('user_id', uid).order('created_at', {ascending:false}).limit(30)),
    q(sb.from('diary_likes').select('diary_id').eq('user_id', uid)),
    q(sb.from('reports').select('diary_id').eq('user_id', uid))
  ]);
  st.activity = Object.fromEntries(acts.map(a => [a.local_date, a]));
  st.notifs = notifs;
  st.myLikes = new Set(likes.map(x => x.diary_id));
  st.myReports = new Set(reports.map(x => x.diary_id));
  await loadPlan();
}
// Membership status. If 003_billing.sql hasn't been run yet, everyone is treated as unlimited.
async function loadPlan(){
  try{ st.plan = await q(sb.rpc('my_plan')); }catch(e){ console.warn('my_plan unavailable', e); st.plan = null; }
}
function isMember(){ return !st.plan || st.plan.member; }
function freeLeft(){ return st.plan ? Math.max(0, st.plan.free_limit - st.plan.used) : Infinity; }

/* ---------- Paddle checkout ---------- */
let paddleReady = false;
function paddleConfigured(){
  const p = CFG.paddle || {};
  const vals = [p.clientToken, p.priceMonthly, p.priceQuarterly, p.priceYearly];
  return !!(window.Paddle && vals.every(Boolean) && !/YOUR_/.test(vals.join('')));
}
function initPaddle(){
  if(paddleReady) return true;
  if(!paddleConfigured()) return false;
  const p = CFG.paddle;
  if(p.environment !== 'production') Paddle.Environment.set('sandbox');
  Paddle.Initialize({ token:p.clientToken, eventCallback: ev => { if(ev && ev.name === 'checkout.completed') onCheckoutDone(); } });
  paddleReady = true;
  return true;
}
function openCheckout(plan){
  if(!st.me) return;
  if(!initPaddle()){ toast('Subscriptions open very soon. Thanks for waiting!'); return; }
  const p = CFG.paddle;
  Paddle.Checkout.open({
    items:[{ priceId: ({ monthly:p.priceMonthly, quarterly:p.priceQuarterly, yearly:p.priceYearly })[plan] || p.priceMonthly, quantity:1 }],
    customer: st.session && st.session.user.email ? { email: st.session.user.email } : undefined,
    customData:{ user_id: st.me.id },
    settings:{ displayMode:'overlay', theme:'light', locale:'en' }
  });
}
async function onCheckoutDone(){
  toast('Payment complete! Unlocking your membership…');
  for(let i = 0; i < 15; i++){
    await new Promise(r => setTimeout(r, 2000));
    await loadPlan();
    if(st.plan && st.plan.member){ rerenderKeep(); toast('Welcome, member! Your daily diary is unlocked.'); return; }
  }
  toast('Payment received. It can take a minute to unlock. Refresh the page shortly.');
}
// The three plans. Prices must match the prices created in Paddle (config.js → paddle).
// `was` is what the same period costs on the monthly plan ($9.80 × months), so the discount is real.
const PLANS = [
  { id:'monthly',   name:'Monthly',  price:'$9.80', per:'/ month',    sub:'Billed every month' },
  { id:'quarterly', name:'3 months', price:'$27.0', per:'/ 3 months', sub:'$9.00 a month', was:'$29.40', off:'8%',  save:'$2.40' },
  { id:'yearly',    name:'Yearly',   price:'$98.0', per:'/ year',     sub:'$8.17 a month', was:'$117.60', off:'17%', save:'$19.60', badge:'2 months free', best:true }
];
const PLAN_IDS = PLANS.map(p => p.id);
function planCards(note = true){
  return `<div class="lp-plans">${PLANS.map(p => `<div class="card lp-plan ${p.best ? 'best' : ''}">
      ${p.badge ? `<span class="lp-badge">${p.badge}</span>` : ''}
      <span class="eyebrow">${p.name}</span>
      ${p.was
        ? `<p class="lp-was"><s aria-label="was ${p.was}">${p.was}</s><span class="lp-off">${p.off} OFF</span></p>`
        : `<p class="lp-was lp-was-empty">Standard price</p>`}
      <p class="lp-price"><b>${p.price}</b><span>${p.per}</span></p>
      <p class="small muted">${p.sub}${p.was ? ` · <span class="lp-was-note">${p.was} if paid monthly</span>` : ''}</p>
      ${p.save ? `<p class="lp-save">You save ${p.save}</p>` : '<p class="lp-save lp-save-empty" aria-hidden="true">&nbsp;</p>'}
      <button class="btn ${p.best ? 'primary ' : ''}big" data-act="subscribe" data-v="${p.id}">Choose ${p.name.toLowerCase()}</button>
    </div>`).join('')}</div>
  ${note ? '<p class="small muted">Cancel anytime · 14-day money-back guarantee · <a href="refund.html">Refund Policy</a></p>' : ''}`;
}
function membershipCard(){
  const p = st.plan; if(!p) return '';
  if(p.staff && !p.sub) return `<section class="card member-card"><span class="eyebrow">Membership</span><p><b>Staff account</b> · everything is unlocked.</p></section>`;
  const s = p.sub, fmt = iso => iso ? new Date(iso).toLocaleDateString('en-US', { year:'numeric', month:'short', day:'numeric' }) : '';
  if(p.member && s){
    return `<section class="card member-card is-member">
      <div class="row between"><span class="eyebrow">Membership</span><span class="chip good">${s.status === 'past_due' ? 'Payment issue' : 'Active'}</span></div>
      <p class="ko-mid">${s.plan === 'yearly' ? 'Yearly plan' : s.plan === 'quarterly' ? '3-month plan' : 'Monthly plan'}</p>
      <p class="small">${s.cancel_at ? `Cancelled. You keep access until <b>${fmt(s.cancel_at)}</b>.` : s.current_period_end ? `Renews on <b>${fmt(s.current_period_end)}</b>.` : ''}</p>
      ${s.status === 'past_due' ? '<p class="small"><b>We couldn\'t charge your card.</b> Update your payment method to keep your membership.</p>' : ''}
      <div class="row">${s.update_payment_url ? `<a class="btn small" href="${esc(safeUrl(s.update_payment_url))}" target="_blank" rel="noopener">Update payment method</a>` : ''}
        ${s.cancel_url && !s.cancel_at ? `<a class="btn small" href="${esc(safeUrl(s.cancel_url))}" target="_blank" rel="noopener">Cancel subscription</a>` : ''}</div>
    </section>`;
  }
  return `<section class="card member-card">
    <div class="row between"><span class="eyebrow">Membership</span><span class="chip streak">Free plan</span></div>
    <p>You've used <b>${Math.min(p.used, p.free_limit)} of ${p.free_limit}</b> free diaries. Become a member to write every day and get every diary corrected by the teacher.</p>
    ${planCards()}
  </section>`;
}
function paywallCard(){
  return `<section class="card paywall">
    <span class="eyebrow">Your free diaries are used up</span>
    <h2 class="lp-h2">Keep your streak going ☕</h2>
    <p class="muted">You wrote ${st.plan.used} diaries. Nice work! Members write a diary every day and get every one corrected by the teacher.</p>
    ${planCards()}
  </section>`;
}
async function loadFeed(){ st.diaries = await q(sb.from('diaries').select(DIARY_SELECT).order('created_at', {ascending:false}).limit(60)); }
async function loadAdmin(){
  const [stats, diaries, modLog, members, settings] = await Promise.all([
    q(sb.rpc('admin_stats')),
    q(sb.from('diaries').select(DIARY_SELECT).order('created_at', {ascending:false}).limit(200)),
    q(sb.from('mod_log').select('created_at, diary_author, reason, snippet').order('created_at', {ascending:false}).limit(50)),
    q(sb.from('profiles').select('id, display_name, country, role, created_at').order('created_at')),
    q(sb.from('settings').select('*').eq('id', 1).maybeSingle())
  ]);
  st.admin = { stats, diaries, modLog, members, settings };
}
async function loadLines(videoId){
  return q(sb.from('video_lines').select('start_sec, end_sec, ko, en').eq('video_id', videoId).order('sort'));
}
async function refresh(...parts){
  const map = {content:loadContent, mine:loadMine, feed:loadFeed, admin:loadAdmin};
  const list = parts.length ? parts : ['content','mine','feed'].concat(st.mode === 'admin' ? ['admin'] : []);
  await Promise.all(list.filter(p => p !== 'admin' || isAdmin()).map(p => map[p]()));
}

/* ---------- boot & auth ---------- */
async function boot(){
  if(!CFG.supabaseUrl || !CFG.supabaseAnonKey || /YOUR_/.test(CFG.supabaseUrl + CFG.supabaseAnonKey)) return renderSetup();
  if(!window.supabase){ return renderMessage('Could not load the Supabase library. Check your internet connection and reload.'); }
  sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey);
  sb.auth.onAuthStateChange((event, session) => {
    if(event === 'SIGNED_OUT'){ st.session = null; st.me = null; setTimeout(start, 0); }
    else if(event === 'SIGNED_IN' && session && (!st.me || st.me.id !== session.user.id)){ st.session = session; setTimeout(start, 0); }
  });
  const { data } = await sb.auth.getSession();
  st.session = data.session;
  await start();
}
async function start(){
  if(!st.session){
    renderLanding();
    loadPublic().then(() => { if(!st.session) renderLanding(); });
    return;
  }
  try{ st.me = await q(sb.from('profiles').select('*').eq('id', st.session.user.id).single()); }
  catch(e){ fail(e, 'Could not load your profile. Did you run supabase/schema.sql?'); return renderMessage('Your profile could not be loaded.'); }
  if(!st.me.onboarded) return renderOnboarding();
  renderMessage('Loading…');
  try{ await refresh(); }catch(e){ fail(e); }
  render();
  applyTrialDraft();
  // A visitor who clicked a plan on the landing page goes straight to checkout after signing in.
  let wanted = null; try{ wanted = localStorage.getItem('coffeetalking-plan'); localStorage.removeItem('coffeetalking-plan'); }catch(e){}
  if(wanted && st.plan && !st.plan.member) openCheckout(wanted);
}

/* ---------- screens outside the app ---------- */
function setChrome(signedIn){
  const right = document.getElementById('topRight');
  if(!signedIn){
    right.innerHTML = sb && !st.session ? '<button class="btn small primary" data-act="google">Sign in</button>' : '';
    document.getElementById('nav').innerHTML = ''; return;
  }
  right.innerHTML = `${isAdmin() ? `<div class="seg" role="group" aria-label="View as">
      <button data-act="mode" data-v="student" aria-pressed="${st.mode === 'student'}">Student view</button>
      <button data-act="mode" data-v="admin" aria-pressed="${st.mode === 'admin'}">관리자 화면</button></div>` : ''}
    <button class="btn small" data-act="signout">Sign out</button>`;
}
function renderMessage(msg){ setChrome(!!st.me && st.me.onboarded); document.getElementById('app').innerHTML = `<p class="loading">${esc(msg)}</p>`; }
function renderSetup(){
  setChrome(false);
  document.getElementById('app').innerHTML = `<section class="card setup">
    <h1>Connect Supabase first</h1>
    <p>이 사이트는 Supabase에 연결해야 작동해요. <code>web/config.js</code> 파일에 Project URL과 공개용 키를 넣어 주세요.</p>
    <p class="small muted">자세한 순서는 <code>README.md</code>를 보세요.</p></section>`;
}
/* Public content for the landing page (visitors can read published videos and the sentence calendar). */
async function loadPublic(){
  try{
    const t = localDate(detectTz());
    const [videos, cal, prompts] = await Promise.all([
      q(sb.from('videos').select('id, title, category, youtube_url, youtube_id, published, published_at, created_at, expressions(id, ko, en, rom)')),
      q(sb.from('sentence_calendar').select('day, expression_id').eq('day', t)),
      q(sb.from('prompts').select('ko, en').order('sort').order('id'))
    ]);
    const vis = videos.filter(v => v.published)
      .sort((a, b) => Date.parse(b.published_at || b.created_at) - Date.parse(a.published_at || a.created_at));
    const all = vis.flatMap(v => v.expressions);
    let today = cal[0] && all.find(x => x.id === cal[0].expression_id);
    if(!today && all.length) today = all[dayNum(t) % all.length];
    st.public = { videos:vis, today, prompt: prompts.length ? prompts[dayNum(t) % prompts.length] : null };
  }catch(e){ console.error(e); st.public = { videos:[], today:null, prompt:null }; }
}

/* Landing page: names the learner's real problems, shows how coffeetalking fixes each one, then asks them to start.
   Order: hero → "sound familiar?" checklist → bridge → six fixes → try today's sentence → 3 steps → teacher → episodes → FAQ → final call. */
const PLAN_FEATURES = `<ul class="lp-feats">
  <li>A daily diary, corrected by a Korean teacher</li>
  <li>Today's key sentence with audio</li>
  <li>Every video with its script and quiz</li>
  <li>Read and correct other learners' diaries</li>
  <li>Stamp-card streak and built-in Hangul keyboard</li>
</ul>`;
const LP_PAINS = [
  ["I freeze when I have to make my own sentence.", "You know the words. You finished the lessons. But when it's time to write or say something real, nothing comes out."],
  ["Nobody tells me if my Korean is actually right.", "You write a sentence and maybe get a heart emoji. Was it natural? Was it even correct? You never find out."],
  ["My apps teach me textbook Korean.", "\"사과\", \"고양이\", \"저는 학생입니다\". Then a cashier in Korea asks \"봉투 필요하세요?\" and you have no idea what just happened."],
  ["I always quit after a week.", "You start strong, miss one day, then two, and the app quietly disappears from your home screen."],
  ["Studying alone is lonely.", "No classmates, no one at your level to compare with, no one to learn from but yourself."],
  ["I don't even have a Korean keyboard.", "Installing one, learning the layout, switching back and forth. It's just enough hassle to not bother."]
];
function renderLanding(){
  setChrome(false);
  const p = st.public || {}, e = p.today, vids = (p.videos || []).slice(0, 4), picked = ui.lpPains || [];
  const yt = CFG.youtubeChannelUrl;
  const cta = label => `<button class="btn primary big" data-act="google">${label}</button>`;
  const stamps = `<div class="week lp-stamps">${[16,17,18,19,20,21,22].map((d, i) => `<div class="day"><span class="dot ${i < 6 ? 'done' : 'today'}" style="--i:${i}">${d}</span>${WD[(i + 1) % 7]}</div>`).join('')}</div>`;
  const prompt = p.prompt || { ko:'오늘 마신 음료', en:'A drink you had today' };
  // Hangul letters drifting behind the hero
  const jamo = ['ㄱ','ㅏ','한','ㅎ','글','ㅓ','커','ㄴ','피','ㅣ','말','ㅗ'].map((c, i) =>
    `<span style="left:${(i * 37 + 7) % 96}%;top:${(i * 53 + 11) % 88}%;animation-delay:${(i * 0.9) % 7}s;font-size:${22 + (i * 7) % 26}px">${c}</span>`).join('');
  const scene = CFG.heroVideo
    ? `<video class="lp-video" src="${esc(CFG.heroVideo)}" autoplay muted loop playsinline></video>`
    : `<div class="lp-cupwrap">
        <div class="lp-bubble"><span class="w" id="lpWord"><b>${LP_WORDS[0][0]}</b><small>${LP_WORDS[0][1]}</small></span></div>
        <svg class="lp-steam" viewBox="0 0 120 70"><path class="s1" d="M40 66c-8-12 8-18 0-32s8-20 0-30"/><path class="s2" d="M60 66c-8-12 8-18 0-32s8-20 0-30"/><path class="s3" d="M80 66c-8-12 8-18 0-32s8-20 0-30"/></svg>
        <svg class="lp-cup" viewBox="0 0 200 150">
          <ellipse cx="100" cy="138" rx="86" ry="11" fill="#E8DDD0"/><ellipse cx="100" cy="135" rx="62" ry="6" fill="#D9C8B4"/>
          <path d="M158 62h8a19 19 0 0 1 0 38h-14" fill="none" stroke="#6B4226" stroke-width="10" stroke-linecap="round"/>
          <path d="M40 50h120v28a60 56 0 0 1-60 56a60 56 0 0 1-60-56z" fill="#6B4226"/>
          <ellipse cx="100" cy="50" rx="60" ry="12" fill="#8A5A3B"/>
          <ellipse cx="100" cy="51" rx="52" ry="9" fill="#3B2416"/>
          <path d="M100 58c-10-6-14-9-12-12 2-3 7-2 12 2 5-4 10-5 12-2 2 3-2 6-12 12z" fill="#F3E2C7"/>
          <path d="M58 70c0 26 14 44 30 50" fill="none" stroke="#8A5A3B" stroke-width="5" stroke-linecap="round" opacity=".55"/>
        </svg>
      </div>`;
  const expr = e || { ko:'봉투 필요하세요?', en:'Do you need a bag?', rom:'bongtu piryohaseyo?' };
  const fixes = [
    { tag:'일기', pain:0, title:'Write one short diary a day',
      text:"Every day there's a simple topic, and you only need 2 to 5 sentences. Small enough to start today, real enough to build the habit of making your own Korean.",
      demo:`<span class="eyebrow">Today's topic · 오늘의 주제</span><p class="ko-mid">오늘 편의점에서 산 것</p>
        <div class="genkoji lp-genkoji">오늘 편의점에서 삼각김밥을 샀어요. 맛있었어요!</div>` },
    { tag:'첨삭', pain:1, title:'Get corrected by a Korean teacher',
      text:"Your diary comes back with real corrections and a short note on why. You see exactly what changed, word by word, and you get a notification when it's ready.",
      demo:`<div class="row between"><b class="small">Your diary</b><span class="chip teacher">Teacher checked</span></div>
        <p class="diff">어제 <del>카페에</del> <ins>카페에서</ins> 친구를 만났어요. 커피가 <del>맛있어요.</del> <ins>맛있었어요.</ins></p>
        <p class="note">Use 에서 for the place where something happens, and past tense (맛있었어요) for yesterday.</p>` },
    { tag:'구경', pain:4, title:"Peek into other learners' diaries",
      text:"Read what learners from other countries wrote and how the teacher fixed it. Their mistakes teach you as much as your own, and you can suggest corrections too.",
      demo:`<div class="lp-feed">
        <div class="diary"><div class="row between"><span class="small"><b>Lucas</b> <span class="muted">· Brazil</span></span><span class="chip teacher">Teacher checked</span></div><p class="text">주말에 친구랑 PC방에 갔어요.</p></div>
        <div class="diary"><div class="row between"><span class="small"><b>Aisha</b> <span class="muted">· Indonesia</span></span><span class="chip accent">2 corrections</span></div><p class="text">올리브영에서 선크림을 샀어요.</p></div>
        <span class="small muted">Example diaries</span></div>` },
    { tag:'표현', pain:2, title:'One key expression a day, from real life',
      text:"Learn what people actually say at the convenience store, café, Olive Young and PC bang. Every sentence comes from a coffeetalking video, with audio and romanization.",
      demo:`<span class="eyebrow">Today's sentence · 오늘의 문장</span><p class="ko-mid">${esc(expr.ko)}</p>
        <p class="small muted">${esc(expr.en)}${expr.rom ? ` · <span class="rom">${esc(expr.rom)}</span>` : ''}</p>
        <div><button class="btn small" data-act="speak" data-t="${esc(expr.ko)}">${PLAY_INLINE} Listen</button></div>` },
    { tag:'도장', pain:3, title:'A stamp card that keeps you coming back',
      text:"Practice the sentence or write your diary and you get today's stamp. Your day resets at midnight in your own time zone, so the streak works wherever you live.",
      demo:`<div class="row">${CUP}<span class="streak-num">12</span><div><b>day streak</b><br><span class="small">연속 학습 도장</span></div></div>${stamps}` },
    { tag:'자판', pain:5, title:'A Hangul keyboard, built in',
      text:"Type with the on-screen keyboard, or turn your own keyboard into Hangul with one click (r → ㄱ, k → ㅏ). Nothing to install.",
      demo:`<div class="kb lp-kb" aria-hidden="true">
        <div class="kb-row">${['q','w','e','r','t','y','u','i','o','p'].map(k => `<button type="button" tabindex="-1" class="${'yuiop'.includes(k) ? 'vowel' : ''}">${({q:'ㅂ',w:'ㅈ',e:'ㄷ',r:'ㄱ',t:'ㅅ',y:'ㅛ',u:'ㅕ',i:'ㅑ',o:'ㅐ',p:'ㅔ'})[k]}<small>${k}</small></button>`).join('')}</div>
        <div class="kb-row">${['a','s','d','f','g','h','j','k','l'].map(k => `<button type="button" tabindex="-1" class="${'hjkl'.includes(k) ? 'vowel' : ''}">${({a:'ㅁ',s:'ㄴ',d:'ㅇ',f:'ㄹ',g:'ㅎ',h:'ㅗ',j:'ㅓ',k:'ㅏ',l:'ㅣ'})[k]}<small>${k}</small></button>`).join('')}</div>
      </div>` }
  ];

  document.getElementById('app').innerHTML = `<div class="landing">
  <section class="lp-hero">
    <div class="lp-jamo" aria-hidden="true">${jamo}</div>
    <div class="lp-hero-text">
      <span class="eyebrow">커피 한 잔과 함께하는 한국어</span>
      <h1 class="lp-title">You understand Korean.<br>Now <mark>write</mark> it.</h1>
      <p class="lp-lead">Write a short Korean diary every day, get it corrected by a Korean teacher, and learn from other learners' diaries. Five minutes over your morning coffee.</p>
      <div class="lp-cta"><button class="btn primary big" data-act="lpTrialGo">Write my first Korean diary</button></div>
      <p class="small muted">Try it right here · No sign-up needed · No Korean keyboard needed</p>
    </div>
    <div class="lp-scene" aria-hidden="true">
      ${scene}
      <div class="card streak-card lp-mini lp-float-a"><div class="row">${CUP}<span class="streak-num">12</span><div><b>day streak</b><br><span class="small">연속 학습 도장</span></div></div>${stamps}</div>
      <div class="card lp-mini lp-float-b">
        <div class="row between"><span class="eyebrow">Your diary</span><span class="chip teacher">Teacher checked</span></div>
        <p class="diff lp-type" id="lpType">오늘 <del>편의점에</del> <ins>편의점에서</ins> 커피를 샀어요.</p>
        <p class="note lp-type-note show" id="lpTypeNote">Use 에서 for the place where you do something.</p>
      </div>
    </div>
  </section>

  <section class="card lp-trial" id="lpTrial">
    <div class="row between"><span class="eyebrow">Try it now · 지금 써 보세요</span><span class="chip streak">No sign-up needed</span></div>
    <h2 class="lp-h2">Write your first Korean diary</h2>
    <p class="muted">Today's topic: <b class="ko-inline">${esc(prompt.ko)}</b>${prompt.en ? ` (${esc(prompt.en)})` : ''}. One or two sentences is perfect. Use the keyboard below, no Korean keyboard needed.</p>
    ${exampleBox('trialText')}
    <textarea id="trialText" class="genkoji ko-input lp-trial-box" maxlength="500" placeholder="오늘은..." aria-label="Your Korean diary"></textarea>
    ${Hangul.panel('trialText')}
    <div class="row between"><span class="small muted" id="trialCount">0 characters</span>
      <button class="btn primary big" data-act="trialSend">Send it to the teacher →</button></div>
    <p class="small muted">We'll keep what you wrote. Sign in with Google, and it's ready to post for your first correction.</p>
  </section>

  <section class="lp-section">
    <h2 class="lp-h2">Sound familiar? <span class="ko-sub">혹시 이런 고민 있으세요?</span></h2>
    <p class="muted">Tap the ones that sound like you.</p>
    <div class="lp-pains">${LP_PAINS.map(([t, d], i) => `<button class="lp-pain" data-act="lpPain" data-v="${i}" aria-pressed="${picked.includes(i)}">
      <span class="box" aria-hidden="true">${picked.includes(i) ? '✓' : ''}</span><span><b>"${esc(t)}"</b><span class="d">${esc(d)}</span></span></button>`).join('')}</div>
    ${picked.length ? `<p class="lp-count">You checked <b>${picked.length}</b> of ${LP_PAINS.length}. coffeetalking was made for exactly this. Here's how ↓</p>` : ''}
  </section>

  <p class="lp-bridge">It's not that you're bad at Korean.<br>You just never had <mark>a place to use it</mark>, and someone to tell you what to fix.</p>

  <section class="lp-section">
    <h2 class="lp-h2">How coffeetalking fixes it <span class="ko-sub">이렇게 해결해 드려요</span></h2>
    <div class="lp-fixes">${fixes.map(f => `<article class="lp-fix ${picked.includes(f.pain) ? 'is-picked' : ''}">
      <div class="lp-fix-text">
        <span class="lp-tag">${f.tag}</span>
        <span class="lp-fix-pain">For "${esc(LP_PAINS[f.pain][0])}"</span>
        <h3>${f.title}</h3>
        <p class="muted">${f.text}</p>
      </div>
      <div class="lp-fix-demo">${f.demo}</div>
    </article>`).join('')}</div>
  </section>

  <section class="lp-section">
    <h2 class="lp-h2">Five minutes a day <span class="ko-sub">하루 5분이면 충분해요</span></h2>
    <div class="lp-steps">
      <div class="lp-step"><span class="lp-num">1</span><h3>Learn today's sentence</h3><p>Listen, say it out loud, pick the meaning.</p><span class="chip">1 minute</span></div>
      <div class="lp-step"><span class="lp-num">2</span><h3>Write your diary</h3><p>Two to five sentences on today's topic.</p><span class="chip">3 minutes</span></div>
      <div class="lp-step"><span class="lp-num">3</span><h3>Read and get corrected</h3><p>Peek at other diaries while yours gets checked.</p><span class="chip">1 minute</span></div>
    </div>
  </section>

  <section class="card lp-creator">
    ${LOGO}
    <div class="stack">
      <span class="eyebrow">From the coffeetalking YouTube channel</span>
      <h2 class="lp-h2">Made by the teacher from the videos</h2>
      <p class="muted">On YouTube you hear everyday Korean: the convenience store, the café, a quiet diary before bed. coffeetalking is where you finally use it. The same teacher reads the diaries and marks the corrections, so you learn the Korean real people speak.</p>
      ${yt ? `<div><a class="btn" href="${esc(safeUrl(yt))}" target="_blank" rel="noopener">Watch on YouTube ↗</a></div>` : ''}
    </div>
  </section>

  ${vids.length ? `<section class="lp-section">
    <h2 class="lp-h2">Practice with every episode <span class="ko-sub">최신 영상</span></h2>
    <div class="grid4">${vids.map(v => { const yid = videoYtId(v); return `<button class="vcard" data-act="google" aria-label="Sign in to practice: ${esc(v.title)}">
      ${yid ? `<img class="vimg" src="https://i.ytimg.com/vi/${esc(yid)}/mqdefault.jpg" alt="" loading="lazy">` : `<span class="vthumb">${esc(CATS[v.category])}</span>`}
      <span class="vbody"><b>${esc(v.title)}</b><span class="small muted">${v.expressions.length ? `${v.expressions.length} key expressions · ` : ''}Script + quiz inside</span></span></button>`; }).join('')}</div>
  </section>` : ''}

  <section class="lp-section" id="pricing">
    <h2 class="lp-h2">Simple pricing <span class="ko-sub">요금제</span></h2>
    <p class="muted">About two cups of coffee a month. Cancel anytime, with a 14-day money-back guarantee.</p>
    <div class="card lp-included"><span class="eyebrow">Every plan includes</span>${PLAN_FEATURES}</div>
    ${planCards(false)}
    <p class="small muted">Prices in US dollars. Sales tax or VAT may be added at checkout depending on where you live. Payments are processed securely by Paddle. <a href="terms.html">Terms</a> · <a href="refund.html">Refund Policy</a></p>
  </section>

  <section class="lp-section">
    <h2 class="lp-h2">Questions <span class="ko-sub">자주 묻는 질문</span></h2>
    <div class="lp-faq">
      <details><summary>How much time does it take?</summary><p>About five minutes a day: one sentence, one short diary, and a quick look at other learners' diaries.</p></details>
      <details><summary>What level do I need?</summary><p>If you can read Hangul, you can start. Every sentence comes with English and romanization, and a diary can be just two sentences.</p></details>
      <details><summary>Who corrects my diary?</summary><p>The coffeetalking teacher, plus Korean-speaking helpers and other learners. Teacher corrections are clearly marked, so you know which ones to trust most.</p></details>
      <details><summary>Can other people read my diary?</summary><p>Yes, signed-in members can read diaries and suggest corrections. That's how everyone learns from each other. They see your display name and country, never your email.</p></details>
      <details><summary>I don't have a Korean keyboard.</summary><p>You don't need one. Use the on-screen Hangul keyboard, or switch your own keyboard to type Hangul with one click.</p></details>
      <details><summary>Can I cancel anytime?</summary><p>Yes. Cancel whenever you like and you won't be charged again. You keep access until the end of the period you paid for, and any payment from the last 14 days can be fully refunded. <a href="refund.html">Refund Policy</a></p></details>
      <details><summary>What do you do with my information?</summary><p>Your Google name and email are used only to sign you in. <a href="privacy.html">Read the privacy policy</a>.</p></details>
    </div>
  </section>

  <section class="lp-band">
    <h2 class="lp-h2">Your first cup is ready.</h2>
    <p>Today's topic is waiting. Write two sentences, and tomorrow you'll see what to fix.</p>
    ${cta('Start my first diary')}
  </section>

  <footer class="lp-foot">
    <span class="wordmark">coffee<b>talking</b></span>
    <span class="row small"><a href="terms.html">Terms</a><a href="refund.html">Refund Policy</a><a href="privacy.html">Privacy Policy</a>${yt ? `<a href="${esc(safeUrl(yt))}" target="_blank" rel="noopener">YouTube channel ↗</a>` : ''}</span>
  </footer>
  </div>`;
  setupLandingFx();
  updateGuide();
}

/* ---------- landing page motion ---------- */
const LP_WORDS = [['안녕하세요!', 'Hello!'], ['커피 한 잔 할래요?', 'Want some coffee?'], ['오늘 뭐 했어요?', 'What did you do today?'],
  ['오늘도 수고했어요', 'You did great today'], ['같이 일기 써요', "Let's write a diary"]];
let fxGen = 0;
const reducedMotion = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
function setupLandingFx(){
  const gen = ++fxGen;
  // sections slide up as they scroll into view; ones already shown stay shown when the page redraws
  const els = document.querySelectorAll('.landing .lp-trial, .landing .lp-section, .landing .lp-bridge, .landing .lp-creator, .landing .lp-band, .landing .lp-fix');
  ui.lpSeen = ui.lpSeen || new Set();
  els.forEach((el, i) => { el.dataset.fx = i; el.classList.add('reveal'); if(ui.lpSeen.has(i)) el.classList.add('in', 'no-anim'); });
  if(reducedMotion() || !('IntersectionObserver' in window)){ els.forEach(el => el.classList.add('in')); }
  else{
    const io = new IntersectionObserver(entries => entries.forEach(en => {
      if(en.isIntersecting){ en.target.classList.add('in'); ui.lpSeen.add(+en.target.dataset.fx); io.unobserve(en.target); }
    }), { threshold:.12 });
    els.forEach(el => { if(!el.classList.contains('in')) io.observe(el); });
    setTimeout(() => els.forEach(el => el.classList.add('in')), 4000); // never leave anything hidden
  }
  if(!reducedMotion()) runTypeFx(gen);
}
async function runTypeFx(gen){
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const plain = '오늘 편의점에 커피를 샀어요.';
  await sleep(1200);
  while(gen === fxGen){
    const box = document.getElementById('lpType'), note = document.getElementById('lpTypeNote');
    if(!box || !note) return;
    note.classList.remove('show'); box.textContent = '';
    for(let i = 1; i <= plain.length; i++){ if(gen !== fxGen) return; box.textContent = plain.slice(0, i); await sleep(110); }
    await sleep(900); if(gen !== fxGen) return;
    box.innerHTML = '오늘 <del class="pop">편의점에</del> <ins class="pop">편의점에서</ins> 커피를 샀어요.';
    note.classList.add('show');
    await sleep(4200);
  }
}
let lpWordIndex = 0;
setInterval(() => {
  const w = document.getElementById('lpWord'); if(!w || reducedMotion()) return;
  w.classList.add('swap');
  setTimeout(() => { lpWordIndex = (lpWordIndex + 1) % LP_WORDS.length;
    w.innerHTML = `<b>${LP_WORDS[lpWordIndex][0]}</b><small>${LP_WORDS[lpWordIndex][1]}</small>`; w.classList.remove('swap'); }, 380);
}, 2800);

/* ---------- trial diary: written on the landing page, posted after sign-in ---------- */
const TRIAL_KEY = 'coffeetalking-trial';
function readTrial(){ try{ return JSON.parse(localStorage.getItem(TRIAL_KEY) || 'null'); }catch(e){ return null; } }
function clearTrial(){ try{ localStorage.removeItem(TRIAL_KEY); }catch(e){} }
function applyTrialDraft(){
  const d = readTrial(); if(!d || !d.text) return;
  if(st.diaries.some(x => x.author_id === st.me.id && x.local_date === todayStr())) return; // already posted today; keep it for tomorrow
  ui.studentView = 'diary'; ui.diaryPrompt = d.prompt || null; render();
  const el = document.getElementById('dText');
  if(el){ el.value = d.text; toast('Your trial diary is here. Post it to get your first correction!'); }
}
document.addEventListener('input', e => {
  if(e.target.id !== 'trialText') return;
  const c = document.getElementById('trialCount'), t = e.target.value.trim();
  const sentences = t ? t.split(/[.!?。]+/).filter(s => s.trim()).length : 0;
  if(c) c.textContent = `${t.length} characters${sentences ? ` · ${sentences} sentence${sentences > 1 ? 's' : ''}` : ''}${t.length >= 10 ? ' · Nice!' : ''}`;
});
function renderLogin(){ renderLanding(); }
function renderOnboarding(){
  setChrome(false);
  const tz = detectTz(), opts = Array.from(new Set([tz, ...TZ_OPTIONS]));
  document.getElementById('app').innerHTML = `<section class="card login">
    <span class="eyebrow">Welcome · 환영해요</span>
    <h1 class="hero">Tell us a little about you</h1>
    <form id="onboardForm" class="stack">
      <div class="field"><label for="obName">Display name</label><input type="text" id="obName" maxlength="30" required value="${esc(st.me.display_name)}"></div>
      <div class="field"><label for="obCountry">Country</label><select id="obCountry" required>${countryOptions(st.me.country)}</select></div>
      <div class="field"><label for="obTz">Your time zone (your day resets at midnight here)</label>
        <select id="obTz">${opts.map(z => `<option ${z === tz ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select></div>
      <button class="btn primary big" type="submit">Start learning</button>
    </form></section>`;
}

/* ---------- navigation ---------- */
function renderNav(){
  const tabs = st.mode === 'student'
    ? [['home','Home'],['today',"Today's sentence"],['diary','Diary'],['videos','Videos'],['me','Me', unread()]]
    : [['dash','대시보드'],['content','콘텐츠', st.videos.filter(v => !v.published).length],['calendar','문장 캘린더'],['review','첨삭', st.admin.diaries.filter(d => !hasTeacher(d)).length],['members','회원']];
  const cur = st.mode === 'student' ? ui.studentView : ui.adminView;
  document.getElementById('nav').innerHTML = tabs.map(([k, l, b]) =>
    `<button data-act="go" data-v="${k}" ${k === cur ? 'aria-current="page"' : ''}>${esc(l)}${b ? `<span class="badge">${b}</span>` : ''}</button>`).join('');
}
function render(){
  if(!st.me) return;
  setChrome(true);
  document.documentElement.lang = st.mode === 'admin' ? 'ko' : 'en';
  renderNav();
  const v = st.mode === 'student' ? ui.studentView : ui.adminView;
  const views = {home:sHome, today:sToday, diary:sDiary, videos:sVideos, me:sMe, dash:aDash, content:aContent, calendar:aCalendar, review:aReview, members:aMembers};
  document.getElementById('app').innerHTML = (views[v] || sHome)();
  updateGuide();
}
// Keep what the admin typed when the page redraws (subtitle rows live in ui.subDraft instead).
function snapshotForm(){ const o = {}; document.querySelectorAll('#app input:not([type=checkbox]):not([type=file]), #app select, #app textarea').forEach(x => { if(x.id && !x.id.startsWith('sl-')) o[x.id] = x.value; }); return o; }
function restoreForm(o){ Object.entries(o).forEach(([id, val]) => { const x = document.getElementById(id); if(x) x.value = val; }); }
function rerenderKeep(){ const keep = snapshotForm(); if(st.me) render(); else renderLanding(); restoreForm(keep); updateGuide(); }

/* ---------- student views ---------- */
function weekDots(){
  const t = todayStr(); let h = '';
  for(let i = 6; i >= 0; i--){ const d = addDays(t, -i), done = isDone(d);
    h += `<div class="day"><span class="dot ${done ? 'done' : ''} ${i === 0 && !done ? 'today' : ''}">${+d.slice(8)}</span>${WD[weekday(d)]}</div>`; }
  return `<div class="week" aria-label="Last 7 days">${h}</div>`;
}
function tzSelect(){
  const opts = Array.from(new Set([st.me.timezone, detectTz(), ...TZ_OPTIONS]));
  return `<div class="field"><label for="tzSel">Your time zone · 내 시간대</label>
    <select id="tzSel" data-change="tz">${opts.map(z => `<option ${z === st.me.timezone ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select></div>
    <p class="small muted">Your time <b data-clock="local">${localTime(st.me.timezone)}</b> · Seoul <b data-clock="seoul">${localTime('Asia/Seoul')}</b></p>`;
}
function sHome(){
  const t = todayStr(), expr = todayExpr(), p = todayPrompt(), a = st.activity[t] || {}, s = streak();
  const latest = visibleVideos()[0];
  return `
  <div class="row between"><h1>Hi ${esc(st.me.display_name)} 👋 <span class="ko-sub">안녕하세요</span></h1><span class="chip">${esc(shortDate(t))} · ${WD[weekday(t)]} (your date)</span></div>
  <div class="grid2">
    <section class="card streak-card" aria-label="Streak">
      <div class="row">${CUP}<span class="streak-num">${s}</span><div><b>day streak</b><br><span class="small">연속 학습 도장</span></div></div>
      ${weekDots()}
      <p class="deadline" data-clock="deadline">${esc(deadlineText())}</p>
      ${tzSelect()}
      <p class="rule"><b>How it counts:</b> practice today's sentence <b>or</b> write a diary. Either one keeps your streak. Your day resets at midnight in your own time zone.</p>
    </section>
    <div class="stack">
      <section class="card">
        <div class="row between"><span class="eyebrow">Today's sentence · 오늘의 문장</span>${a.sentence ? '<span class="chip good">Done</span>' : '<span class="chip streak">Counts for streak</span>'}</div>
        ${expr ? `<p class="ko-mid">${esc(expr.ko)}</p><p class="muted">${esc(expr.en)}</p>
        <div class="row"><button class="btn primary" data-act="go" data-v="today">${a.sentence ? 'Practice again' : 'Practice now'}</button>
          <button class="iconbtn" data-act="speak" data-t="${esc(expr.ko)}" aria-label="Listen">${PLAY}</button>
          <span class="small muted">From: ${esc(CATS[expr.cat])} video</span></div>` : '<p class="muted">No sentences yet. The teacher will add some soon.</p>'}
      </section>
      <section class="card">
        <div class="row between"><span class="eyebrow">Diary prompt · 오늘의 일기 주제</span>${a.diary ? '<span class="chip good">Written</span>' : '<span class="chip streak">Counts for streak</span>'}</div>
        <p class="ko-mid">${esc(p.ko)}</p><p class="muted">${esc(p.en)}</p>
        <div class="row">${a.diary ? `<button class="btn" data-act="go" data-v="diary">See today's diary</button><span class="small muted">One diary a day</span>` : '<button class="btn" data-act="writeDiary">Write in Korean</button>'}</div>
      </section>
      ${latest ? `<section class="card"><span class="eyebrow">Newest video · 새 영상</span>
        <div class="row"><b>${esc(latest.title)}</b></div>
        <div class="row"><button class="btn" data-act="openVideo" data-v="${latest.id}">Watch and practice</button></div></section>` : ''}
      ${st.mission.en || st.mission.ko ? `<section class="card">
        <span class="eyebrow">This week's mission · 이번 주 미션</span>
        <p><b>${esc(st.mission.en)}</b></p><p class="muted small">${esc(st.mission.ko)}</p>
        ${st.mission.alt ? `<p class="small">${esc(st.mission.alt)}</p>` : ''}
      </section>` : ''}
    </div>
  </div>`;
}
function sToday(){
  const t = todayStr(), expr = todayExpr(), a = st.activity[t] || {};
  if(!expr) return `<h1>Today's sentence</h1><p class="muted">No sentences yet.</p>`;
  const others = seeded(allExprs().filter(e => e.id !== expr.id), t).slice(0, 2);
  const opts = seeded([expr, ...others], t + 'o');
  const answered = ui.pick !== null, right = ui.pick === expr.id;
  return `
  <div class="row between"><h1>Today's sentence <span class="ko-sub">오늘의 문장</span></h1><span class="chip">${esc(shortDate(t))} your date</span></div>
  <section class="card">
    <span class="eyebrow">${esc(CAT_EN[expr.cat])} · ${esc(CATS[expr.cat])}</span>
    <p class="ko-big">${esc(expr.ko)}</p>
    <p class="rom">${esc(expr.rom)}</p>
    <div class="steps">
      <div class="step ok"><span class="n">1</span><div class="row between"><span><b>Listen</b> · 듣기</span><button class="btn small" data-act="speak" data-t="${esc(expr.ko)}">Play audio</button></div></div>
      <div class="step ${ui.said ? 'ok' : ''}"><span class="n">2</span><div class="stack"><span><b>Say it out loud 3 times</b> · 따라 말하기</span>
        <div class="row"><button class="btn small" data-act="said" ${ui.said ? 'disabled' : ''}>${ui.said ? 'Done' : 'I said it'}</button></div></div></div>
      <div class="step ${a.sentence ? 'ok' : ''}"><span class="n">3</span><div class="stack"><span><b>What does it mean?</b> · 뜻 고르기</span>
        <div class="opts">${opts.map(o => {
          let cls = ''; if(answered){ if(o.id === expr.id) cls = 'right'; else if(o.id === ui.pick) cls = 'wrong'; }
          return `<button class="opt ${cls}" data-act="pick" data-v="${o.id}" ${answered && right ? 'disabled' : ''}>${esc(o.en)}</button>`; }).join('')}</div>
        ${answered ? (right ? `<p class="chip good">Correct. Today counts for your streak (${streak()} days).</p>` : '<p class="chip bad">Not quite. Try another answer.</p>') : ''}
      </div></div>
    </div>
  </section>
  <section class="card"><span class="eyebrow">Want more?</span>
    <div class="row"><button class="btn" data-act="openVideo" data-v="${expr.vid}">Watch the video this sentence is from</button>
    <button class="btn" data-act="writeDiary">Write today's diary</button></div></section>`;
}
function diaryCard(d){
  const mine = d.author_id === st.me.id, open = ui.openDiary === d.id;
  const status = hasTeacher(d) ? '<span class="chip teacher">Teacher checked · 선생님 첨삭</span>'
    : d.corrections.length ? `<span class="chip accent">${d.corrections.length} correction${d.corrections.length > 1 ? 's' : ''}</span>`
    : '<span class="chip warn">Waiting for correction</span>';
  let body = '';
  if(open){
    body = d.corrections.slice().sort((a, b) => a.id - b.id).map(c => `<div class="corr ${c.role}"><div class="row"><b class="small">${esc(c.author ? c.author.display_name : '')}</b>${
      c.role === 'teacher' ? '<span class="chip teacher">Teacher</span>' : c.role === 'helper' ? '<span class="chip accent">Helper</span>' : '<span class="chip">Learner</span>'}</div>
      <p class="diff">${diffWords(d.body, c.body)}</p>${c.note ? `<p class="note">${esc(c.note)}</p>` : ''}</div>`).join('') || '<p class="small muted">No corrections yet.</p>';
    if(!mine){
      const tid = 'sug-' + d.id;
      body += ui.suggestFor === d.id
        ? `<div class="field"><label for="${tid}">Your corrected version</label><textarea id="${tid}" class="ko-input" rows="3">${esc(d.body)}</textarea></div>
           ${Hangul.panel(tid)}
           <div class="field"><label for="sugn-${d.id}">Short note (optional)</label><input type="text" id="sugn-${d.id}" maxlength="500" placeholder="Why did you change it?"></div>
           <div class="row"><button class="btn primary small" data-act="sendSuggest" data-v="${d.id}">Send correction</button><button class="btn small" data-act="cancelSuggest">Cancel</button></div>`
        : `<button class="btn small" data-act="suggest" data-v="${d.id}">Suggest a correction</button>`;
    }
  }
  return `<article class="diary">
    <div class="row between"><span class="small"><b>${esc(d.author ? d.author.display_name : '')}</b> <span class="muted">· ${esc(d.author ? d.author.country : '')} · ${esc(shortDate(d.local_date))}</span></span>${status}</div>
    ${d.prompt ? `<span class="small muted">주제: ${esc(d.prompt)}</span>` : ''}
    <p class="text">${esc(d.body)}</p>
    <div class="row between"><button class="linkish small" data-act="toggleDiary" data-v="${d.id}">${open ? 'Hide details' : 'See corrections'}</button>
      <span class="row">${!mine ? (st.myReports.has(d.id) ? '<span class="small muted">Reported</span>' : `<button class="btn small" data-act="report" data-v="${d.id}">Report</button>`) : ''}
      <button class="btn small" data-act="like" data-v="${d.id}" aria-pressed="${st.myLikes.has(d.id)}" aria-label="Like">${st.myLikes.has(d.id) ? '♥' : '♡'} ${d.like_count}</button></span></div>
    ${body}</article>`;
}
function sDiary(){
  const t = todayStr(), p = ui.diaryPrompt || todayPrompt().ko;
  const mineToday = st.diaries.find(d => d.author_id === st.me.id && d.local_date === t);
  let list = st.diaries;
  if(ui.feedTab === 'pending') list = list.filter(d => !d.corrections.length && d.author_id !== st.me.id);
  if(ui.feedTab === 'mine') list = list.filter(d => d.author_id === st.me.id);
  const promptOpts = Array.from(new Set([p, ...st.prompts.map(x => x.ko), '자유 주제 (free topic)']));
  return `
  <h1>Korean diary <span class="ko-sub">한국어 일기</span></h1>
  ${mineToday ? `<section class="card done-card">
    <div class="row between"><span class="eyebrow">Today's diary · 오늘의 일기</span><span class="chip good">Written · 작성 완료</span></div>
    ${mineToday.prompt ? `<span class="small muted">주제: ${esc(mineToday.prompt)}</span>` : ''}
    <p class="text" style="font-size:17px">${esc(mineToday.body)}</p>
    <p class="small">You can post one diary a day. Your next diary opens in <b data-clock="next">${fmtDur(msToMidnight(st.me.timezone))}</b> (midnight in ${esc(st.me.timezone)}).</p>
    <div class="row"><button class="btn primary" data-act="feed" data-v="pending">Correct someone else's diary</button></div>
  </section>` : !isMember() && freeLeft() <= 0 ? paywallCard() : `<section class="card">
    <div class="row between"><span class="eyebrow">Write · 쓰기</span>${!isMember()
      ? `<span class="chip streak">Free diary ${st.plan.used + 1} of ${st.plan.free_limit}</span>`
      : '<span class="chip streak">One diary a day · counts for your streak</span>'}</div>
    <div class="field"><label for="dPrompt">Topic · 주제</label><select id="dPrompt">${promptOpts.map(x => `<option ${x === p ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
    ${exampleBox('dText')}
    <div class="field"><label for="dText">Write 2-5 sentences in Korean. Mistakes are welcome.</label>
      <textarea id="dText" class="genkoji ko-input" maxlength="2000" placeholder="오늘은..."></textarea></div>
    ${Hangul.panel('dText')}
    <div class="row"><button class="btn primary" data-act="postDiary">Post today's diary</button><span class="small muted">You can post once a day. Learners, helpers, and the teacher can correct it.</span></div>
  </section>`}
  <div class="row" aria-label="Diary feed">
    ${[['all','Latest'],['pending','Needs correction'],['mine','My diaries']].map(([k, l]) => `<button class="btn small ${ui.feedTab === k ? 'primary' : ''}" data-act="feed" data-v="${k}">${l}</button>`).join('')}
    <button class="btn small" data-act="reload">Refresh</button>
  </div>
  <div class="stack">${list.map(diaryCard).join('') || '<p class="muted">Nothing here yet.</p>'}</div>`;
}
function sVideos(){
  const v = ui.video && visibleVideos().find(x => x.id === ui.video);
  if(v){
    const yid = videoYtId(v), lines = ui.lines && ui.lines.vid === v.id ? ui.lines.list : [];
    const qz = ui.vquiz; let quiz = '';
    if(qz){
      const e = v.expressions[qz.i];
      if(!e) quiz = `<p class="chip good">Finished: ${qz.score} / ${v.expressions.length} correct</p>`;
      else { let opts = seeded(v.expressions, 'q' + e.id).slice(0, Math.min(3, v.expressions.length)); if(!opts.includes(e)) opts[0] = e;
        quiz = `<p class="small muted">Question ${qz.i + 1} of ${v.expressions.length}</p><p class="ko-mid">${esc(e.ko)}</p>
        <div class="opts">${seeded(opts, e.id + 'x').map(o => `<button class="opt" data-act="vAnswer" data-v="${o.id}">${esc(o.en)}</button>`).join('')}</div>`; }
    }
    return `<div><button class="btn small" data-act="closeVideo">← All videos</button></div>
    ${yid ? `<div class="player"><iframe id="ytFrame" src="https://www.youtube-nocookie.com/embed/${esc(yid)}?rel=0" title="${esc(v.title)}"
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>` : ''}
    <section class="card">
      <span class="eyebrow">${esc(CAT_EN[v.category])} · ${esc(CATS[v.category])}</span><h1>${esc(v.title)}</h1>
      <div class="row"><a class="btn" href="${esc(safeUrl(v.youtube_url))}" target="_blank" rel="noopener">Open on YouTube ↗</a>
        <button class="btn" data-act="writeDiary">Write a diary about this</button></div>
    </section>
    ${lines.length ? `<section class="card"><div class="row between"><h2>Script <span class="ko-sub">자막 ${lines.length}줄</span></h2>
      <button class="btn small" data-act="toggleEn">${ui.showEn ? 'Hide English' : 'Show English'}</button></div>
      <p class="small muted">Tap a time to jump there in the video.</p>
      <div class="transcript">${lines.map(l => `<div class="tline">
        ${l.start_sec != null && yid ? `<button class="ts" data-act="seek" data-v="${Math.floor(l.start_sec)}" aria-label="Play from ${fmtTime(l.start_sec)}">${fmtTime(l.start_sec)}</button>` : '<span></span>'}
        <div><p class="ko-line">${esc(l.ko)}</p>${ui.showEn && l.en ? `<p class="small muted">${esc(l.en)}</p>` : ''}</div>
        <button class="iconbtn" data-act="speak" data-t="${esc(l.ko)}" aria-label="Listen">${PLAY}</button></div>`).join('')}</div></section>` : ''}
    ${v.expressions.length ? `<section class="card"><h2>Key expressions <span class="ko-sub">핵심 표현 ${v.expressions.length}개</span></h2>
      <div>${v.expressions.map(e => `<div class="expr"><div><p class="ko-mid">${esc(e.ko)}</p><p class="small muted">${esc(e.en)}${e.rom ? ` · <span class="rom">${esc(e.rom)}</span>` : ''}</p></div>
        <button class="iconbtn" data-act="speak" data-t="${esc(e.ko)}" aria-label="Listen">${PLAY}</button></div>`).join('')}</div></section>` : ''}
    ${v.expressions.length > 1 ? `<section class="card"><div class="row between"><h2>Quick quiz <span class="ko-sub">퀴즈</span></h2>
      <button class="btn small" data-act="vStart">${qz ? 'Restart' : 'Start quiz'}</button></div>${quiz}</section>` : ''}`;
  }
  return `<h1>Practice by video <span class="ko-sub">영상별 표현 연습</span></h1>
  <div class="grid4">${visibleVideos().map(x => { const yid = videoYtId(x); return `<button class="vcard" data-act="openVideo" data-v="${x.id}">
    ${yid ? `<img class="vimg" src="https://i.ytimg.com/vi/${esc(yid)}/mqdefault.jpg" alt="" loading="lazy">` : `<span class="vthumb">${esc(CATS[x.category])}</span>`}
    <span class="vbody"><b>${esc(x.title)}</b><span class="small muted">${esc(CAT_EN[x.category])} · ${x.expressions.length} expressions</span></span></button>`; }).join('') || '<p class="muted">No videos yet.</p>'}</div>`;
}
function sMe(){
  const t = todayStr(), start = addDays(t, -27), lead = weekday(start); let cells = '';
  for(let i = 0; i < lead; i++) cells += '<span></span>';
  for(let i = 0; i < 28; i++){ const d = addDays(start, i); cells += `<span class="mcell ${isDone(d) ? 'done' : ''} ${d === t ? 'today' : ''}" title="${d}">${+d.slice(8)}</span>`; }
  const mine = st.diaries.filter(d => d.author_id === st.me.id);
  return `<h1>${esc(st.me.display_name)} <span class="ko-sub">내 페이지</span></h1>
  ${membershipCard()}
  <div class="grid2">
    <section class="card"><div class="row between"><h2>Last 4 weeks</h2><span class="chip streak">${streak()}-day streak</span></div>
      <div class="month">${WD.map(w => `<span class="small muted" style="text-align:center">${w[0]}</span>`).join('')}${cells}</div>
      ${tzSelect()}</section>
    <section class="card"><div class="row between"><h2>Notifications <span class="ko-sub">알림</span></h2>
      ${unread() ? '<button class="btn small" data-act="readAll">Mark all read</button>' : ''}</div>
      <div>${st.notifs.map(n => `<div class="notif ${n.read ? 'read' : ''}"><span class="pip"></span><span>${esc(n.text)}<br><span class="small muted">${hoursAgo(n.created_at)}h ago</span></span></div>`).join('') || '<p class="small muted">No notifications yet.</p>'}</div></section>
  </div>
  <section class="card"><h2>Profile</h2>
    <div class="grid2"><div class="field"><label for="pfName">Display name</label><input type="text" id="pfName" maxlength="30" value="${esc(st.me.display_name)}"></div>
    <div class="field"><label for="pfCountry">Country</label><select id="pfCountry">${countryOptions(st.me.country)}</select></div></div>
    <div><button class="btn small" data-act="saveProfile">Save profile</button></div></section>
  <section class="card"><h2>My diaries <span class="ko-sub">최근 ${mine.length}개</span></h2>
    <div class="stack">${mine.map(diaryCard).join('') || '<p class="small muted">You have not written a diary yet.</p>'}</div></section>`;
}

/* ---------- admin views (Korean) ---------- */
function gapDays(n = 7){ const s = localDate('Asia/Seoul'), g = []; for(let i = 0; i < n; i++){ const d = addDays(s, i); if(!st.calendar[d] || !exprById(st.calendar[d])) g.push(d); } return g; }
function aDash(){
  const s = st.admin.stats || {}, gaps = gapDays(7), feat = st.admin.diaries.filter(d => d.featured);
  const drafts = st.videos.filter(v => !v.published).length;
  const pend = st.admin.diaries.filter(d => !hasTeacher(d)).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  const k = localDate('Asia/Seoul'), rate = s.members ? Math.round(100 * s.streak7 / s.members) : 0;
  return `<div class="row between"><h1>대시보드</h1><div class="row"><span class="chip">서울 기준 ${esc(shortDate(k))} (${WD_KO[weekday(k)]})</span><button class="btn small" data-act="reload">새로고침</button></div></div>
  ${s.reported ? `<div class="alert bad"><span><b>신고된 일기 ${s.reported}개</b>가 확인을 기다리고 있어요.</span><button class="btn small" data-act="go" data-v="review">확인하기</button></div>` : ''}
  ${drafts ? `<div class="alert warn"><span><b>새로 들어온 영상 ${drafts}개</b>가 공개를 기다리고 있어요. 자막과 표현을 넣고 공개하세요.</span><button class="btn small" data-act="go" data-v="content">영상 보기</button></div>` : ''}
  ${gaps.length ? `<div class="alert warn"><span><b>다음 7일 중 ${gaps.length}일</b>에 오늘의 문장이 배정되지 않았어요 (${gaps.map(shortDate).join(', ')}). 비어 있으면 아무 표현이나 자동으로 나가요.</span><button class="btn small" data-act="go" data-v="calendar">캘린더 채우기</button></div>`
    : '<div class="alert good"><span>다음 7일 문장이 모두 배정되어 있어요.</span></div>'}
  <div class="grid4">
    <div class="card kpi"><span class="eyebrow">오늘 학습한 회원</span><span class="v">${s.active_today ?? '-'}</span><span class="small muted">전체 ${s.members ?? '-'}명 중</span></div>
    <div class="card kpi"><span class="eyebrow">최근 7일 활성</span><span class="v">${s.active_week ?? '-'}</span><span class="small muted">문장 연습 또는 일기</span></div>
    <div class="card kpi"><span class="eyebrow">7일 연속 학습</span><span class="v">${rate}%</span><span class="small muted">${s.streak7 ?? 0}명 · 리텐션 핵심 지표</span></div>
    <div class="card kpi"><span class="eyebrow">첨삭 대기</span><span class="v">${s.pending ?? '-'}</span><span class="small muted">선생님 첨삭이 없는 일기</span></div>
  </div>
  <div class="grid2">
    <section class="card"><div class="row between"><h2>오래 기다린 일기</h2><button class="btn small" data-act="go" data-v="review">첨삭하러 가기</button></div>
      ${pend.slice(0, 4).map(d => `<div class="expr"><div><b class="small">${esc(d.author ? d.author.display_name : '')}</b> <span class="small muted">· ${esc(d.author ? d.author.country : '')} · ${hoursAgo(d.created_at)}시간 전</span><p class="small">${esc(d.body.slice(0, 60))}${d.body.length > 60 ? '…' : ''}</p></div>
        <button class="btn small" data-act="reviewOne" data-v="${d.id}">첨삭</button></div>`).join('') || '<p class="muted small">대기 중인 일기가 없어요.</p>'}</section>
    <section class="card"><h2>영상 소개 후보 <span class="ko-sub">${feat.length}개</span></h2>
      ${feat.map(d => `<div class="expr"><div><b class="small">${esc(d.author ? d.author.display_name : '')}</b> <span class="small muted">· ♥ ${d.like_count}</span><p class="small">${esc(d.body)}</p></div></div>`).join('') || '<p class="muted small">첨삭 화면에서 후보로 표시할 수 있어요.</p>'}</section>
  </div>`;
}
function ytSettingsCard(){
  const s = st.admin.settings || { youtube_channel_id:'', auto_publish:false, last_sync_at:null, last_sync_result:'' };
  return `<section class="card"><h2>유튜브 자동 연동</h2>
    <p class="small muted">채널에 새 영상을 올리면 30분 안에 자동으로 아래 목록에 들어와요. 채널 ID는 YouTube Studio → 설정 → 채널 → 고급 설정에 있어요 (UC로 시작하는 24자).</p>
    <div class="grid2">
      <div class="field"><label for="ytChan">채널 ID</label><input type="text" id="ytChan" maxlength="24" placeholder="UCxxxxxxxxxxxxxxxxxxxxxx" value="${esc(s.youtube_channel_id)}"></div>
      <label class="row small"><input type="checkbox" id="ytAuto" ${s.auto_publish ? 'checked' : ''}> 새 영상을 바로 학생에게 공개하기 (끄면 자막과 표현을 넣은 뒤 직접 공개해요)</label>
    </div>
    <div class="row"><button class="btn small" data-act="saveYt">설정 저장</button><button class="btn primary small" data-act="syncYt">지금 가져오기</button>
      <span class="small muted">${s.last_sync_at ? `마지막 확인 ${esc(new Date(s.last_sync_at).toLocaleString('ko-KR', {timeZone:'Asia/Seoul', month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit'}))} · ${esc(s.last_sync_result)}` : '아직 확인한 적 없어요'}</span></div>
  </section>`;
}
function subEditor(ev){
  const d = ui.subDraft && ui.subDraft.videoId === ev.id ? ui.subDraft : null;
  return `<div class="stack sub-box">
    <h3>자막 스크립트 <span class="ko-sub">${d ? `${d.lines.length}줄` : ''}</span></h3>
    <p class="small muted">YouTube Studio → 자막에서 내려받은 .srt / .vtt / .sbv 파일을 올리거나, 스크립트를 그냥 붙여 넣어도 돼요. 영어 자막 파일을 같이 올리면 시간에 맞춰 영어 뜻이 자동으로 채워져요.</p>
    <div class="grid2">
      <div class="field"><label for="subKo">한국어 자막 파일</label><input type="file" id="subKo" accept=".srt,.vtt,.sbv,.txt"></div>
      <div class="field"><label for="subEn">영어 자막 파일 (선택)</label><input type="file" id="subEn" accept=".srt,.vtt,.sbv,.txt"></div>
    </div>
    <div class="field"><label for="subPaste">또는 한국어 스크립트 붙여넣기 (한 줄에 한 문장)</label><textarea id="subPaste" rows="3"></textarea></div>
    <div class="row"><button class="btn small" data-act="loadSubs" data-v="${ev.id}">자막 불러오기</button>${d && d.dirty ? '<span class="chip warn">아직 저장 안 됨</span>' : ''}</div>
    ${d && d.lines.length ? `<div class="tablewrap sublines"><table><thead><tr><th>표현으로</th><th>시간</th><th>한국어</th><th>영어 뜻</th></tr></thead><tbody>
      ${d.lines.map((l, i) => `<tr><td><input type="checkbox" id="sl-pick-${i}" ${l.pick ? 'checked' : ''} aria-label="${i + 1}번 줄을 표현으로 추가"></td>
        <td class="num">${l.start != null ? fmtTime(l.start) : '-'}</td>
        <td><input type="text" id="sl-ko-${i}" maxlength="500" value="${esc(l.ko)}" aria-label="${i + 1}번 줄 한국어"></td>
        <td><input type="text" id="sl-en-${i}" maxlength="500" value="${esc(l.en)}" aria-label="${i + 1}번 줄 영어 뜻"></td></tr>`).join('')}
      </tbody></table></div>
      <div class="row"><button class="btn primary small" data-act="saveSubs" data-v="${ev.id}">자막 저장</button>
        <button class="btn small" data-act="subsToExprs" data-v="${ev.id}">체크한 줄을 핵심 표현으로 추가</button>
        <span class="small muted">한국어 칸을 비우면 그 줄은 빠져요.</span></div>` : ''}
  </div>`;
}
function syncDraft(){
  const d = ui.subDraft; if(!d) return;
  d.lines.forEach((l, i) => { const ko = document.getElementById('sl-ko-' + i); if(!ko) return;
    l.ko = ko.value.trim(); l.en = document.getElementById('sl-en-' + i).value.trim(); l.pick = document.getElementById('sl-pick-' + i).checked; });
}
function aContent(){
  let rows = '';
  for(let i = 0; i < ui.newRows; i++) rows += `<div class="exprrow">
    <input type="text" id="nk${i}" maxlength="200" placeholder="한국어 (예: 봉투 필요하세요?)" aria-label="표현 ${i+1} 한국어">
    <input type="text" id="ne${i}" maxlength="200" placeholder="English meaning" aria-label="표현 ${i+1} 영어 뜻">
    <input type="text" id="nr${i}" maxlength="200" placeholder="Romanization (선택)" aria-label="표현 ${i+1} 로마자"></div>`;
  const ev = ui.editVideo && st.videos.find(x => x.id === ui.editVideo);
  const editCard = ev ? `<section class="card" id="editCard"><div class="row between"><h2>영상 수정</h2><button class="btn small" data-act="cancelEdit">닫기</button></div>
    <div class="grid3">
      <div class="field"><label for="evTitle">영상 제목</label><input type="text" id="evTitle" maxlength="120" value="${esc(ev.title)}"></div>
      <div class="field"><label for="evCat">카테고리</label><select id="evCat">${Object.entries(CATS).map(([k2, c]) => `<option value="${k2}" ${k2 === ev.category ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
      <div class="field"><label for="evUrl">유튜브 링크</label><input type="url" id="evUrl" value="${esc(ev.youtube_url)}"></div>
    </div>
    <label class="row"><input type="checkbox" id="evPub" ${ev.published ? 'checked' : ''}> <b>학생에게 공개</b> <span class="small muted">처음 공개할 때 모든 학생에게 새 영상 알림이 가요.</span></label>
    <div class="stack"><label>핵심 표현 (한국어와 영어를 둘 다 지우면 그 표현이 삭제돼요)</label>
      ${ev.expressions.map(e => `<div class="exprrow">
        <input type="text" id="ek-${e.id}" maxlength="200" value="${esc(e.ko)}" aria-label="한국어">
        <input type="text" id="ee-${e.id}" maxlength="200" value="${esc(e.en)}" aria-label="영어 뜻">
        <input type="text" id="er-${e.id}" maxlength="200" value="${esc(e.rom)}" aria-label="로마자"></div>`).join('')}
      ${[0, 1].map(i => `<div class="exprrow">
        <input type="text" id="xk${i}" maxlength="200" placeholder="새 표현 (한국어)" aria-label="새 표현 한국어">
        <input type="text" id="xe${i}" maxlength="200" placeholder="English meaning" aria-label="새 표현 영어 뜻">
        <input type="text" id="xr${i}" maxlength="200" placeholder="Romanization (선택)" aria-label="새 표현 로마자"></div>`).join('')}
    </div>
    <div class="row"><button class="btn primary" data-act="saveEditVideo" data-v="${ev.id}">영상 정보 저장</button></div>
    ${subEditor(ev)}
  </section>` : '';
  return `<h1>콘텐츠 관리</h1>
  ${editCard}
  ${ytSettingsCard()}
  <section class="card"><h2>영상 <span class="ko-sub">${st.videos.length}개 · 비공개 ${st.videos.filter(v => !v.published).length}개</span></h2>
    <div class="tablewrap"><table><thead><tr><th>상태</th><th>카테고리</th><th>제목 · 유튜브 링크</th><th>표현</th><th></th></tr></thead><tbody>
    ${st.videos.map(v => `<tr><td>${v.published ? '<span class="chip good">공개</span>' : '<span class="chip warn">비공개</span>'}</td>
      <td><span class="chip accent">${esc(CATS[v.category])}</span></td>
      <td><div class="vrow">${videoYtId(v) ? `<img class="athumb" src="https://i.ytimg.com/vi/${esc(videoYtId(v))}/mqdefault.jpg" alt="" loading="lazy">` : ''}
        <div>${esc(v.title)}<a class="urlcell" href="${esc(safeUrl(v.youtube_url))}" target="_blank" rel="noopener">${esc(v.youtube_url)}</a></div></div></td><td class="num">${v.expressions.length}</td>
      <td><div class="row"><button class="btn small" data-act="editVideo" data-v="${v.id}">수정 · 자막</button><button class="btn small danger" data-act="delVideo" data-v="${v.id}">삭제</button></div></td></tr>`).join('')}</tbody></table></div>
  </section>
  <section class="card"><h2>영상 직접 등록</h2>
    <p class="small muted">자동 연동을 쓰면 여기서 등록하지 않아도 돼요. 채널 밖의 영상이나 급하게 올릴 때 쓰세요.</p>
    <div class="grid3">
      <div class="field"><label for="nvTitle">영상 제목</label><input type="text" id="nvTitle" maxlength="120" placeholder="예: 다이소 쇼핑 한국어"></div>
      <div class="field"><label for="nvCat">카테고리</label><select id="nvCat">${Object.entries(CATS).map(([k2, c]) => `<option value="${k2}">${c}</option>`).join('')}</select></div>
      <div class="field"><label for="nvUrl">유튜브 링크</label><input type="url" id="nvUrl" placeholder="https://youtu.be/..."></div>
    </div>
    <div class="stack"><label>핵심 표현</label>${rows}</div>
    <div class="row"><button class="btn small" data-act="addRow">+ 표현 줄 추가</button><button class="btn primary" data-act="saveVideo">영상 저장 · 공개</button></div>
  </section>
  <div class="grid2">
    <section class="card"><h2>일기 주제 <span class="ko-sub">매일 순서대로 돌아가요</span></h2>
      ${st.prompts.map(p => `<div class="expr"><div><b>${esc(p.ko)}</b><p class="small muted">${esc(p.en)}</p></div><button class="btn small danger" data-act="delPrompt" data-v="${p.id}">삭제</button></div>`).join('')}
      <div class="field"><label for="npKo">새 주제 (한국어)</label><input type="text" id="npKo" maxlength="120" placeholder="예: 오늘 먹은 점심"></div>
      <div class="field"><label for="npEn">영어 설명</label><input type="text" id="npEn" maxlength="200" placeholder="e.g. What you ate for lunch"></div>
      <div><button class="btn small" data-act="addPrompt">주제 추가</button></div></section>
    <section class="card"><h2>이번 주 미션</h2>
      <div class="field"><label for="mEn">미션 (영어, 학생에게 크게 보임)</label><input type="text" id="mEn" value="${esc(st.mission.en)}"></div>
      <div class="field"><label for="mKo">미션 (한국어)</label><input type="text" id="mKo" value="${esc(st.mission.ko)}"></div>
      <div class="field"><label for="mAlt">해외 학생용 대안</label><input type="text" id="mAlt" value="${esc(st.mission.alt)}"></div>
      <div><button class="btn primary small" data-act="saveMission">미션 저장</button></div></section>
  </div>`;
}
function aCalendar(){
  const s = localDate('Asia/Seoul'); let rows = '';
  for(let i = -1; i < 21; i++){ const d = addDays(s, i), cur = st.calendar[d];
    rows += `<tr><td class="num">${shortDate(d)} (${WD_KO[weekday(d)]})${i === 0 ? ' <span class="chip accent">오늘</span>' : ''}</td>
      <td><select id="cal-${d}" data-change="cal" data-d="${d}" aria-label="${d} 문장"><option value="">— 미배정 (자동) —</option>
      ${st.videos.filter(v => v.expressions.length).map(v => `<optgroup label="${esc(CATS[v.category])} · ${esc(v.title)}${v.published ? '' : ' (비공개)'}">${v.expressions.map(e => `<option value="${e.id}" ${e.id === cur ? 'selected' : ''}>${esc(e.ko)}</option>`).join('')}</optgroup>`).join('')}</select></td>
      <td>${cur && exprById(cur) ? '<span class="chip good">배정됨</span>' : '<span class="chip warn">비어 있음</span>'}</td></tr>`; }
  return `<div class="row between"><h1>오늘의 문장 캘린더</h1><button class="btn primary" data-act="autofill">빈 날짜 자동 채우기</button></div>
  <div class="alert warn"><span>학생은 <b>각자 현지 날짜</b> 기준으로 문장을 봐요. 서울이 다음 날로 넘어가도 뉴욕 학생은 아직 전날 문장을 보고 있어요. 그래서 어제와 오늘 문장도 비워두지 마세요. 비공개 영상의 표현은 학생에게 보이지 않아요.</span></div>
  <section class="card"><div class="tablewrap cal"><table><thead><tr><th>날짜 (서울)</th><th>문장</th><th>상태</th></tr></thead><tbody>${rows}</tbody></table></div>
  <p class="small muted">자동 채우기는 공개된 영상의 표현 중 아직 안 쓴 것부터 순서대로 넣어요.</p></section>`;
}
function aReview(){
  const list = st.admin.diaries.slice().sort((a, b) =>
    ((b.report_count > 0) - (a.report_count > 0)) || (hasTeacher(a) - hasTeacher(b)) || (Date.parse(a.created_at) - Date.parse(b.created_at)));
  if(!ui.adminDiary || !list.find(d => d.id === ui.adminDiary)) ui.adminDiary = list.length ? list[0].id : null;
  const d = list.find(x => x.id === ui.adminDiary);
  let panel = '<p class="muted">아직 일기가 없어요.</p>';
  if(d){
    const t = d.corrections.find(c => c.role === 'teacher');
    panel = `<div class="row between"><span><b>${esc(d.author ? d.author.display_name : '')}</b> <span class="muted small">· ${esc(d.author ? d.author.country : '')}${d.prompt ? ` · 주제: ${esc(d.prompt)}` : ''}</span></span>
      <label class="row small"><input type="checkbox" id="feat" data-change="feat" data-d="${d.id}" ${d.featured ? 'checked' : ''}> 영상 소개 후보</label></div>
      <p class="text" style="font-size:17px">${esc(d.body)}</p>
      ${d.corrections.filter(c => c.role !== 'teacher').map(c => `<div class="corr"><b class="small">${esc(c.author ? c.author.display_name : '')} (도우미/학생 첨삭)</b><p class="diff">${diffWords(d.body, c.body)}</p>${c.note ? `<p class="note">${esc(c.note)}</p>` : ''}</div>`).join('')}
      ${t ? `<div class="corr teacher"><b class="small">선생님 첨삭</b><p class="diff">${diffWords(d.body, t.body)}</p>${t.note ? `<p class="note">${esc(t.note)}</p>` : ''}</div>`
          : `<div class="field"><label for="rvText">고친 문장 (원문에서 바로 수정하세요)</label><textarea id="rvText" rows="4" maxlength="2000">${esc(d.body)}</textarea></div>
             <div class="field"><label for="rvNote">설명 (학생이 이해하기 쉽게, 영어 섞어도 좋아요)</label><textarea id="rvNote" rows="2" maxlength="500" placeholder="예: 과거 일이니까 '쌌다'를 써요. (past tense)"></textarea></div>
             <div class="row"><button class="btn primary" data-act="saveReview" data-v="${d.id}">선생님 첨삭 등록</button><span class="small muted">학생에게 알림이 가요.</span></div>`}
      ${ui.confirmDel === d.id
        ? `<div class="confirm"><p><b>이 일기를 삭제할까요?</b> 첨삭과 좋아요도 함께 사라지고 되돌릴 수 없어요.</p>
            <div class="field"><label for="delReason">삭제 사유 (작성자에게 알림으로 가요)</label>
            <select id="delReason">${Object.keys(DEL_REASONS).map(r => `<option>${r}</option>`).join('')}</select></div>
            <div class="row"><button class="btn small danger-fill" data-act="delDiary" data-v="${d.id}">삭제하기</button><button class="btn small" data-act="delCancel">취소</button></div></div>`
        : `<div class="row between del-row"><span class="small muted">${d.report_count ? `신고 ${d.report_count}건이 들어온 일기예요.` : '욕설, 혐오, 스팸, 개인정보가 담긴 일기는 삭제할 수 있어요.'}</span>
            <button class="btn small danger" data-act="delAsk" data-v="${d.id}">일기 삭제</button></div>`}`;
  }
  const log = st.admin.modLog;
  return `<div class="row between"><h1>첨삭 <span class="ko-sub">대기 ${list.filter(x => !hasTeacher(x)).length}개 · 신고된 일기가 먼저 보여요</span></h1><button class="btn small" data-act="reload">새로고침</button></div>
  <div class="queue">
    <div class="stack">${list.map(x => `<button class="qitem" data-act="pickReview" data-v="${x.id}" aria-pressed="${x.id === ui.adminDiary}">
        <span class="row between"><b class="small">${esc(x.author ? x.author.display_name : '')} · ${esc(x.author ? x.author.country : '')}</b><span class="row">${x.report_count ? `<span class="chip bad">신고 ${x.report_count}</span>` : ''}${hasTeacher(x) ? '<span class="chip teacher">완료</span>' : '<span class="chip warn">대기</span>'}</span></span>
        <span class="small muted">${esc(x.body.slice(0, 48))}${x.body.length > 48 ? '…' : ''}</span></button>`).join('')}</div>
    <section class="card">${panel}</section>
  </div>
  ${log.length ? `<section class="card"><h2>삭제 기록 <span class="ko-sub">최근 ${log.length}건</span></h2>
    <div class="tablewrap"><table><thead><tr><th>삭제 시각</th><th>작성자</th><th>사유</th><th>내용</th></tr></thead><tbody>
    ${log.map(l => `<tr><td class="num">${esc(new Date(l.created_at).toLocaleString('ko-KR', {timeZone:'Asia/Seoul', month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit'}))}</td><td>${esc(l.diary_author)}</td><td>${esc(l.reason)}</td><td class="small muted">${esc(l.snippet)}</td></tr>`).join('')}
    </tbody></table></div></section>` : ''}`;
}
function aMembers(){
  const roleKo = {student:'학생', helper:'첨삭 도우미', admin:'관리자'};
  return `<h1>회원 관리 <span class="ko-sub">${st.admin.members.length}명</span></h1>
  <section class="card"><p class="small muted">첨삭 도우미는 일기에 "Helper" 배지로 첨삭할 수 있어요. 한국인 회원이나 실력 좋은 학생에게 주세요. 관리자 지정은 README의 SQL로 해요.</p>
  <div class="tablewrap"><table><thead><tr><th>이름</th><th>국가</th><th>가입일</th><th>역할</th></tr></thead><tbody>
  ${st.admin.members.map(m => `<tr><td>${esc(m.display_name)}</td><td>${esc(m.country)}</td><td class="num">${esc(m.created_at.slice(0, 10))}</td>
    <td>${m.role === 'admin' ? '<span class="chip teacher">관리자</span>' : `<select id="role-${m.id}" data-change="memberRole" data-id="${m.id}" aria-label="${esc(m.display_name)} 역할">
      ${['student', 'helper'].map(k => `<option value="${k}" ${k === m.role ? 'selected' : ''}>${roleKo[k]}</option>`).join('')}</select>`}</td></tr>`).join('')}
  </tbody></table></div></section>`;
}

// Saves the YouTube settings card. Returns false (and explains why) when nothing was saved.
async function saveYtSettings(){
  const id = document.getElementById('ytChan').value.trim().replace(/^.*\/channel\//, '').replace(/[/?#].*$/, '');
  if(!id) { toast('채널 ID를 입력하세요.'); return false; }
  if(!/^UC[\w-]{22}$/.test(id)){ toast('채널 ID는 UC로 시작하는 24자예요. YouTube Studio → 설정 → 채널 → 고급 설정에서 복사하세요.'); return false; }
  const rows = await q(sb.from('settings').upsert({ id:1, youtube_channel_id:id, auto_publish:document.getElementById('ytAuto').checked }).select('id'));
  if(!rows || !rows.length){ toast('저장되지 않았어요. 관리자 계정으로 로그인했는지, 002_youtube.sql을 실행했는지 확인하세요.'); return false; }
  return true;
}

/* ---------- actions ---------- */
const actions = {
  async google(){ const { error } = await sb.auth.signInWithOAuth({ provider:'google', options:{ redirectTo: location.origin + location.pathname } }); if(error) throw error; },
  async signout(){ await sb.auth.signOut(); },
  lpReveal(){ ui.lpReveal = !ui.lpReveal; return 'keep'; },
  lpPain(v){ const i = +v, list = ui.lpPains || (ui.lpPains = []); const at = list.indexOf(i);
    if(at >= 0) list.splice(at, 1); else list.push(i); return 'keep'; },
  lpTrialGo(){
    const sec = document.getElementById('lpTrial'); if(!sec) return 'noRender';
    sec.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block:'start' });
    if(window.matchMedia && matchMedia('(pointer:fine)').matches) setTimeout(() => document.getElementById('trialText')?.focus({ preventScroll:true }), 500);
    return 'noRender';
  },
  exPick(v, b){
    const target = b.dataset.target, el = document.getElementById(target); if(!el || !EXAMPLES[+v]) return 'noRender';
    if(el.value.trim() && !/\s$/.test(el.value)) el.value += ' ';   // start the new sentence after a space
    ui.typeGoal = { target, idx:+v, start:el.value.length };
    if(Hangul.state.open[target] === false) Hangul.state.open[target] = true;   // the keyboard shows which key is next
    setTimeout(() => { const t = document.getElementById(target); if(t){ t.selectionStart = t.selectionEnd = t.value.length;
      if(window.matchMedia && matchMedia('(pointer:fine)').matches) t.focus({ preventScroll:true }); } }, 0);
    return 'keep';
  },
  exStop(){ ui.typeGoal = null; return 'keep'; },
  // Pricing buttons. Until Paddle is connected: visitors sign in first (the chosen plan is remembered), members see a notice.
  async subscribe(v){
    const plan = PLAN_IDS.includes(v) ? v : 'monthly';
    try{ localStorage.setItem('coffeetalking-plan', plan); }catch(e){}
    if(!st.me){ toast('Sign in with Google first, then you can subscribe.'); await actions.google(); return 'noRender'; }
    try{ localStorage.removeItem('coffeetalking-plan'); }catch(e){}
    if(st.plan && st.plan.member && st.plan.sub){ toast("You're already a member. Thank you!"); return 'noRender'; }
    openCheckout(plan);
    return 'noRender';
  },
  async trialSend(){
    const text = (document.getElementById('trialText')?.value || '').trim();
    if(!text) return toast('Write a few words first. Try the keyboard below!'), 'noRender';
    const prompt = (st.public && st.public.prompt) ? st.public.prompt.ko : '';
    try{ localStorage.setItem(TRIAL_KEY, JSON.stringify({ text, prompt, at:Date.now() })); }catch(e){}
    toast('Saved! Sign in with Google to send it to the teacher.');
    await actions.google();
    return 'noRender';
  },
  async mode(v){ st.mode = v; if(v === 'admin') await refresh('admin', 'content'); window.scrollTo(0, 0); },
  go(v){ if(st.mode === 'student'){ ui.studentView = v; ui.video = null; } else ui.adminView = v; window.scrollTo(0, 0); },
  async reload(){ await refresh(); toast(st.mode === 'admin' ? '새로고침했어요.' : 'Updated.'); },
  said(){ ui.said = true; },
  async pick(v){
    ui.pick = +v; const expr = todayExpr();
    if(ui.pick === expr.id){
      const was = isDone(todayStr());
      await q(sb.rpc('record_sentence_practice')); await refresh('mine');
      if(!was) toast(`Streak +1. You're on ${streak()} days.`);
    }
  },
  writeDiary(v){ ui.diaryPrompt = v || null; ui.studentView = 'diary'; window.scrollTo(0, 0); },
  async postDiary(){
    const text = document.getElementById('dText').value.trim();
    if(!text) return toast('Write at least one sentence first.');
    const was = isDone(todayStr());
    const { error } = await sb.from('diaries').insert({ prompt: document.getElementById('dPrompt').value, body: text });
    if(error){
      if(error.code === '23505') return toast('You already posted today. Your next diary opens at midnight.');
      if(/subscription_required/.test(error.message || '')){ await loadPlan(); toast('Your free diaries are used up. Become a member to keep writing.'); return 'keep'; }
      throw error;
    }
    clearTrial(); ui.feedTab = 'mine'; ui.diaryPrompt = null; await refresh('feed', 'mine');
    toast(was ? 'Posted. Corrections will show up in your notifications.' : `Posted. Streak +1. You're on ${streak()} days.`);
  },
  feed(v){ ui.feedTab = v; },
  toggleDiary(v){ ui.openDiary = ui.openDiary === +v ? null : +v; ui.suggestFor = null; },
  async like(v){
    const id = +v;
    if(st.myLikes.has(id)) await q(sb.from('diary_likes').delete().eq('diary_id', id).eq('user_id', st.me.id));
    else await q(sb.from('diary_likes').insert({ diary_id:id }));
    await refresh('feed', 'mine');
  },
  async report(v){ const { error } = await sb.from('reports').insert({ diary_id:+v }); if(error && error.code !== '23505') throw error; await refresh('mine'); toast('Reported. The teacher will review it.'); },
  suggest(v){ ui.suggestFor = +v; },
  cancelSuggest(){ ui.suggestFor = null; },
  async sendSuggest(v){
    const d = st.diaries.find(x => x.id === +v), txt = document.getElementById('sug-' + v).value.trim();
    if(!txt || txt === d.body) return toast('Change something in the sentence first.');
    await q(sb.from('corrections').insert({ diary_id:+v, body:txt, note:document.getElementById('sugn-' + v).value.trim() }));
    ui.suggestFor = null; await refresh('feed'); toast('Thanks! Your correction was sent.');
  },
  async openVideo(v){
    ui.video = +v; ui.vquiz = null; ui.studentView = 'videos'; ui.lines = null;
    try{ ui.lines = { vid:+v, list: await loadLines(+v) }; }catch(e){ console.error(e); }
    window.scrollTo(0, 0);
  },
  closeVideo(){ ui.video = null; },
  seek(v){
    const f = document.getElementById('ytFrame'), vid = st.videos.find(x => x.id === ui.video);
    if(f && vid){ f.src = `https://www.youtube-nocookie.com/embed/${videoYtId(vid)}?rel=0&autoplay=1&start=${+v}`; f.scrollIntoView({ behavior:'smooth', block:'center' }); }
    return 'noRender';
  },
  toggleEn(){ ui.showEn = !ui.showEn; },
  vStart(){ ui.vquiz = { i:0, score:0 }; },
  vAnswer(v){ const vid = st.videos.find(x => x.id === ui.video), e = vid.expressions[ui.vquiz.i];
    if(+v === e.id){ ui.vquiz.score++; toast('Correct'); } else toast(`Answer: ${e.en}`); ui.vquiz.i++; },
  async readAll(){ await q(sb.from('notifications').update({ read:true }).eq('user_id', st.me.id).eq('read', false)); await refresh('mine'); },
  async saveProfile(){
    const name = document.getElementById('pfName').value.trim(); if(!name) return toast('Enter a display name.');
    st.me = await q(sb.from('profiles').update({ display_name:name, country:document.getElementById('pfCountry').value }).eq('id', st.me.id).select().single());
    await refresh('feed'); toast('Profile saved.');
  },
  // admin: diaries
  reviewOne(v){ ui.adminDiary = +v; ui.adminView = 'review'; window.scrollTo(0, 0); },
  pickReview(v){ ui.adminDiary = +v; ui.confirmDel = null; },
  async saveReview(v){
    const txt = document.getElementById('rvText').value.trim(); if(!txt) return toast('고친 문장을 입력하세요.');
    await q(sb.from('corrections').insert({ diary_id:+v, body:txt, note:document.getElementById('rvNote').value.trim() }));
    await refresh('admin', 'feed'); toast('등록했어요. 학생에게 알림이 가요.');
  },
  delAsk(v){ ui.confirmDel = +v; },
  delCancel(){ ui.confirmDel = null; },
  async delDiary(v){
    const reason = document.getElementById('delReason').value;
    await q(sb.rpc('delete_diary', { p_diary_id:+v, p_reason_ko:reason, p_reason_en:DEL_REASONS[reason] || reason }));
    ui.confirmDel = null; ui.adminDiary = null; await refresh('admin', 'feed'); toast('삭제했어요. 작성자에게 알림이 가요.');
  },
  // admin: YouTube
  async saveYt(){
    if(!(await saveYtSettings())) return;
    await refresh('admin'); toast('저장했어요.'); return 'keep';
  },
  async syncYt(){
    if(!(await saveYtSettings())) return;   // save what is typed first, so "가져오기" never runs with an old/empty ID
    const msg = await q(sb.rpc('sync_youtube'));
    await refresh('admin', 'content'); toast(msg); return 'keep';
  },
  // admin: videos
  addRow(){ ui.newRows++; return 'keep'; },
  async saveVideo(){
    const title = document.getElementById('nvTitle').value.trim(), url = document.getElementById('nvUrl').value.trim();
    if(!title) return toast('영상 제목을 입력하세요.');
    if(url && !/^https?:\/\//i.test(url)) return toast('링크는 https:// 로 시작해야 해요.');
    const exprs = [];
    for(let i = 0; i < ui.newRows; i++){ const ko = document.getElementById('nk' + i).value.trim(), en = document.getElementById('ne' + i).value.trim();
      if(ko && en) exprs.push({ ko, en, rom:document.getElementById('nr' + i).value.trim(), sort:i + 1 }); }
    if(!exprs.length) return toast('표현을 한 개 이상 (한국어 + 영어) 입력하세요.');
    const { data:vid, error } = await sb.from('videos').insert({ title, category:document.getElementById('nvCat').value,
      youtube_url:url || 'https://www.youtube.com/', youtube_id:ytId(url), published:true }).select('id').single();
    if(error){ if(error.code === '23505') return toast('이미 등록된 영상이에요. 목록에서 "수정"을 눌러 주세요.'); throw error; }
    await q(sb.from('expressions').insert(exprs.map(e => ({ ...e, video_id:vid.id }))));
    ui.newRows = 3; await refresh('content'); toast(`저장했어요. 표현 ${exprs.length}개가 문장 후보에 추가됐어요.`);
  },
  async editVideo(v){
    ui.editVideo = +v;
    const lines = await loadLines(+v);
    ui.subDraft = { videoId:+v, dirty:false, lines: lines.map(l => ({ start:l.start_sec == null ? null : +l.start_sec, end:l.end_sec == null ? null : +l.end_sec, ko:l.ko, en:l.en, pick:false })) };
    window.scrollTo(0, 0);
  },
  cancelEdit(){ ui.editVideo = null; ui.subDraft = null; },
  async saveEditVideo(v){
    const vid = st.videos.find(x => x.id === +v); if(!vid) return;
    const title = document.getElementById('evTitle').value.trim(), url = document.getElementById('evUrl').value.trim();
    if(!title) return toast('영상 제목을 입력하세요.');
    if(url && !/^https?:\/\//i.test(url)) return toast('링크는 https:// 로 시작해야 해요.');
    const published = document.getElementById('evPub').checked;
    const jobs = [q(sb.from('videos').update({ title, youtube_url:url || 'https://www.youtube.com/', youtube_id:ytId(url) || vid.youtube_id,
      category:document.getElementById('evCat').value, published }).eq('id', vid.id))];
    let maxSort = Math.max(0, ...vid.expressions.map(e => e.sort));
    for(const e of vid.expressions){
      const ko = document.getElementById('ek-' + e.id).value.trim(), en = document.getElementById('ee-' + e.id).value.trim(), rom = document.getElementById('er-' + e.id).value.trim();
      if(!ko && !en) jobs.push(q(sb.from('expressions').delete().eq('id', e.id)));
      else if(!ko || !en) return toast('표현은 한국어와 영어 뜻이 둘 다 있어야 해요.');
      else if(ko !== e.ko || en !== e.en || rom !== e.rom) jobs.push(q(sb.from('expressions').update({ ko, en, rom }).eq('id', e.id)));
    }
    const fresh = [];
    for(const i of [0, 1]){ const ko = document.getElementById('xk' + i).value.trim(), en = document.getElementById('xe' + i).value.trim();
      if(ko && en) fresh.push({ video_id:vid.id, ko, en, rom:document.getElementById('xr' + i).value.trim(), sort:++maxSort }); }
    if(fresh.length) jobs.push(q(sb.from('expressions').insert(fresh)));
    await Promise.all(jobs);
    await refresh('content');
    toast(published && !vid.published ? '공개했어요. 학생들에게 새 영상 알림이 갔어요.' : '영상 정보를 저장했어요.');
    return 'keep';
  },
  async delVideo(v, b){
    if(b.dataset.confirm !== '1'){ b.dataset.confirm = '1'; b.textContent = '한 번 더 누르면 삭제'; return 'noRender'; }
    await q(sb.from('videos').delete().eq('id', +v));
    if(ui.editVideo === +v){ ui.editVideo = null; ui.subDraft = null; }
    await refresh('content'); toast('삭제했어요. 이 영상의 표현, 자막, 캘린더 배정도 함께 지워졌어요.');
  },
  // admin: subtitles
  async loadSubs(v){
    const fKo = document.getElementById('subKo').files[0], fEn = document.getElementById('subEn').files[0];
    const koText = fKo ? await fKo.text() : document.getElementById('subPaste').value;
    if(!koText.trim()) return toast('한국어 자막 파일을 고르거나 스크립트를 붙여 넣으세요.');
    const ko = parseSubs(koText), en = fEn ? parseSubs(await fEn.text()) : [];
    if(!ko.length) return toast('자막에서 문장을 찾지 못했어요. 파일 형식을 확인하세요.');
    ui.subDraft = { videoId:+v, dirty:true, lines: alignEn(ko, en).map(c => ({ start:c.start, end:c.end, ko:c.text.slice(0, 500), en:c.en.slice(0, 500), pick:false })) };
    toast(`${ko.length}줄을 불러왔어요. 확인하고 "자막 저장"을 누르세요.`); return 'keep';
  },
  async saveSubs(v){
    const lines = ui.subDraft.lines.filter(l => l.ko);
    await q(sb.from('video_lines').delete().eq('video_id', +v));
    if(lines.length) await q(sb.from('video_lines').insert(lines.map((l, i) => ({ video_id:+v, start_sec:l.start, end_sec:l.end, ko:l.ko, en:l.en, sort:i + 1 }))));
    ui.subDraft.lines = lines; ui.subDraft.dirty = false;
    toast(`자막 ${lines.length}줄을 저장했어요.`); return 'keep';
  },
  async subsToExprs(v){
    const picked = ui.subDraft.lines.filter(l => l.pick && l.ko);
    if(!picked.length) return toast('핵심 표현으로 만들 줄을 체크하세요.');
    if(picked.some(l => !l.en)) return toast('체크한 줄의 영어 뜻을 채워 주세요.');
    const vid = st.videos.find(x => x.id === +v); let s = Math.max(0, ...vid.expressions.map(e => e.sort));
    await q(sb.from('expressions').insert(picked.map(l => ({ video_id:+v, ko:l.ko.slice(0, 200), en:l.en.slice(0, 200), rom:'', sort:++s }))));
    picked.forEach(l => l.pick = false); await refresh('content'); toast(`핵심 표현 ${picked.length}개를 추가했어요.`); return 'keep';
  },
  // admin: prompts, mission, calendar
  async addPrompt(){
    const ko = document.getElementById('npKo').value.trim(); if(!ko) return toast('주제를 입력하세요.');
    const sort = Math.max(0, ...st.prompts.map(p => p.sort)) + 1;
    await q(sb.from('prompts').insert({ ko, en:document.getElementById('npEn').value.trim(), sort })); await refresh('content'); toast('주제를 추가했어요.');
  },
  async delPrompt(v){ if(st.prompts.length <= 1) return toast('주제가 최소 1개는 있어야 해요.'); await q(sb.from('prompts').delete().eq('id', +v)); await refresh('content'); },
  async saveMission(){
    await q(sb.from('mission').upsert({ id:1, en:document.getElementById('mEn').value.trim(), ko:document.getElementById('mKo').value.trim(), alt:document.getElementById('mAlt').value.trim(), updated_at:new Date().toISOString() }));
    await refresh('content'); toast('미션을 저장했어요. 학생 홈에 바로 보여요.');
  },
  async autofill(){
    const s = localDate('Asia/Seoul'), used = new Set(Object.values(st.calendar));
    const pool = st.videos.filter(v => v.published).flatMap(v => v.expressions.map(e => e.id));
    if(!pool.length) return toast('먼저 공개된 영상에 표현을 등록하세요.');
    const order = [...pool.filter(id => !used.has(id)), ...pool], rows = []; let k = 0;
    for(let i = -1; i < 21; i++){ const d = addDays(s, i); if(!st.calendar[d] || !exprById(st.calendar[d])) rows.push({ day:d, expression_id:order[k++ % order.length] }); }
    if(!rows.length) return toast('빈 날짜가 없어요.');
    await q(sb.from('sentence_calendar').upsert(rows)); await refresh('content'); toast(`${rows.length}일을 채웠어요.`);
  },
  // keyboard
  kb(v, b){ Hangul.press(b.dataset.target, b.dataset.k); return 'noRender'; },
  kbToggle(v){ Hangul.state.open[v] = !Hangul.state.open[v]; return 'keep'; }
};

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if(!b) return;
  const fn = actions[b.dataset.act]; if(!fn) return;
  const sync = ['kb','kbToggle','addRow','delVideo','seek','exPick','exStop'].includes(b.dataset.act);
  if(ui.busy && !sync) return;
  syncDraft();
  if(!sync){ ui.busy = true; document.body.style.cursor = 'progress'; }
  try{
    const r = await fn(b.dataset.v, b);
    if(r === 'noRender') return;
    if(!st.me){ if(r === 'keep' && st.session === null) rerenderKeep(); return; }  // landing page redraws keep what was typed
    if(r === 'keep') rerenderKeep(); else render();
  }catch(err){ fail(err); rerenderKeep(); }
  finally{ if(!sync){ ui.busy = false; document.body.style.cursor = ''; } }
});

document.addEventListener('change', async e => {
  const el = e.target, k = el.dataset.change; if(!k) return;
  try{
    if(k === 'qwerty'){ Hangul.state.qwerty = el.checked; document.querySelectorAll('[data-change="qwerty"]').forEach(x => x.checked = el.checked);
      toast(el.checked ? 'Your keyboard now types Korean in the writing box (r = ㄱ, k = ㅏ).' : 'Your keyboard types normally again.'); return; }
    if(k === 'tz'){
      st.me = await q(sb.from('profiles').update({ timezone:el.value }).eq('id', st.me.id).select().single());
      ui.pick = null; ui.said = false; await refresh('mine'); render(); toast(`Your day now follows ${st.me.timezone}.`); return; }
    if(k === 'cal'){
      if(el.value) await q(sb.from('sentence_calendar').upsert({ day:el.dataset.d, expression_id:+el.value }));
      else await q(sb.from('sentence_calendar').delete().eq('day', el.dataset.d));
      await refresh('content'); render(); return; }
    if(k === 'feat'){ await q(sb.from('diaries').update({ featured:el.checked }).eq('id', +el.dataset.d)); await refresh('admin');
      toast(el.checked ? '영상 소개 후보로 표시했어요.' : '후보에서 뺐어요.'); return; }
    if(k === 'memberRole'){ await q(sb.from('profiles').update({ role:el.value }).eq('id', el.dataset.id)); await refresh('admin'); toast('역할을 바꿨어요.'); return; }
  }catch(err){ fail(err); render(); }
});

document.addEventListener('submit', async e => {
  e.preventDefault();
  try{
    if(e.target.id === 'onboardForm'){
      const name = document.getElementById('obName').value.trim(), country = document.getElementById('obCountry').value;
      if(!name) return toast('Enter a display name.');
      if(!country) return toast('Choose your country.');
      st.me = await q(sb.from('profiles').update({ display_name:name, country, timezone:document.getElementById('obTz').value, onboarded:true })
        .eq('id', st.me.id).select().single());
      await start();
    }
  }catch(err){ fail(err); }
});

/* live clock: only touch the clock text so typing is never interrupted */
let lastDay = null;
setInterval(() => {
  if(!st.me || !st.me.onboarded) return;
  const t = todayStr();
  if(lastDay && t !== lastDay){ lastDay = t; ui.pick = null; ui.said = false; refresh('mine', 'content').then(rerenderKeep).catch(fail); return; }
  lastDay = t;
  document.querySelectorAll('[data-clock]').forEach(x => {
    const c = x.dataset.clock;
    x.textContent = c === 'local' ? localTime(st.me.timezone) : c === 'seoul' ? localTime('Asia/Seoul') : c === 'next' ? fmtDur(msToMidnight(st.me.timezone)) : deadlineText();
  });
}, 20000);

boot().catch(err => { fail(err); renderMessage('The app could not start.'); });
