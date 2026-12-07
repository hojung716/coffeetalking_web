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
let DIARY_SELECT = 'id, author_id, local_date, prompt, body, featured, like_count, report_count, created_at, ' +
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
function seeded(arr, seedStr){
  const a = arr.slice(); let h = 0; for(const c of seedStr) h = (h*31 + c.charCodeAt(0)) >>> 0;
  for(let i = a.length - 1; i > 0; i--){ h = (h*1103515245 + 12345) >>> 0; const j = h % (i+1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/* Word-by-word comparison of a diary and its correction: [{t:'eq'|'del'|'ins', w}] */
function diffOps(a, b){
  const A = a.split(/\s+/).filter(Boolean), B = b.split(/\s+/).filter(Boolean), n = A.length, m = B.length;
  const dp = Array.from({length:n+1}, () => new Array(m+1).fill(0));
  for(let i=n-1;i>=0;i--) for(let j=m-1;j>=0;j--) dp[i][j] = A[i]===B[j] ? dp[i+1][j+1]+1 : Math.max(dp[i+1][j], dp[i][j+1]);
  const ops = []; let i = 0, j = 0;
  while(i<n && j<m){ if(A[i]===B[j]){ ops.push({ t:'eq', w:A[i] }); i++; j++; } else if(dp[i+1][j] >= dp[i][j+1]) ops.push({ t:'del', w:A[i++] }); else ops.push({ t:'ins', w:B[j++] }); }
  while(i<n) ops.push({ t:'del', w:A[i++] }); while(j<m) ops.push({ t:'ins', w:B[j++] });
  return ops;
}
function diffWords(a, b){
  return diffOps(a, b).map(o => o.t === 'eq' ? esc(o.w) : o.t === 'del' ? `<del>${esc(o.w)}</del>` : `<ins>${esc(o.w)}</ins>`).join(' ');
}
/* What changed, as "from → to" pairs: "편의점에 → 편의점에서". Used by the mistake notebook. */
function mistakePairs(a, b){
  const out = []; let del = [], ins = [];
  const flush = () => { if(del.length || ins.length) out.push({ from:del.join(' '), to:ins.join(' ') }); del = []; ins = []; };
  for(const o of diffOps(a, b)){ if(o.t === 'eq') flush(); else (o.t === 'del' ? del : ins).push(o.w); }
  flush();
  return out;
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
function exampleBox(target, max = EXAMPLES.length){
  const g = ui.typeGoal && ui.typeGoal.target === target ? ui.typeGoal : null;
  const done = ui.typeDone || new Set();
  return `<div class="ex-box">
    <div class="row between"><span class="small"><b>Example sentences</b> · 예시 문장</span><span class="small muted">Pick one and type it yourself</span></div>
    <div class="ex-list">${EXAMPLES.map(([ko, en], i) => i >= max && !(g && g.idx === i) ? '' : `<button type="button" class="ex-item ${done.has(target + ':' + i) ? 'used' : ''}" data-act="exPick" data-v="${i}" data-target="${target}" aria-pressed="${!!g && g.idx === i}">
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
// Country <select>: the 30 countries with the most Korean learners first, then every country A to Z (places.js).
function countryOptions(cur){
  if(window.Places) return Places.countryOptions(cur, [...COUNTRIES, 'South Korea']);
  const list = [...COUNTRIES, ...COUNTRY_EXTRA]; if(cur && !list.includes(cur)) list.unshift(cur);
  return `<option value="" ${cur ? '' : 'selected'} disabled>Choose your country</option>` + list.map(c => `<option ${c === cur ? 'selected' : ''}>${esc(c)}</option>`).join('');
}
// The country <select> at sign-up: one line per country ("United States (UTC-5)"), value "country|its time zone".
// Each country has one representative clock (Places.COUNTRY_TZ), so a country is never split by time zone.
function placeSelect(id, change, country){
  return `<select id="${id}" ${change ? `data-change="${change}"` : ''} required>${Places.countryPlaceOptions(country, [...COUNTRIES, 'South Korea'])}</select>`;
}
// After sign-up the country is fixed (it decides which coffee farm you belong to): shown, never edited.
function countryLine(){
  return `<div class="country-line"><span class="country-pin" aria-hidden="true">📍</span>
    <span><b>${esc(st.me.country || 'Not set')}</b> <span class="muted small">· your coffee farm and your day's clock</span><br>
    <span class="small muted">Your time <b data-clock="local">${localTime(st.me.timezone)}</b> · Seoul <b data-clock="seoul">${localTime('Asia/Seoul')}</b></span></span></div>`;
}
// Time zone <select>: grouped by country ("United States · New York"), the learner's own country first.
function tzOptions(cur, country){
  if(window.Places) return Places.tzOptions(cur, country);
  return Array.from(new Set([cur, ...TZ_OPTIONS])).map(z => `<option ${z === cur ? 'selected' : ''}>${esc(z)}</option>`).join('');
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
/* Today's writing expression: the list rotates one per day (by each learner's own date). */
function todayWriting(ds){
  const list = st.writing || []; if(!list.length) return null;
  const d = ds || (st.me ? todayStr() : localDate(detectTz()));
  return list[dayNum(d) % list.length];
}
function todayPrompt(ds = todayStr()){ const list = activePrompts(st.prompts); return list[dayNum(ds) % list.length]; }
/* Diary topics that make people write a real diary: what happened, who was there, how it felt and why.
   Used until the admin saves topics of their own (관리자 → 콘텐츠 → 일기 주제). */
const DIARY_PROMPTS = [
  { ko:'오늘 가장 기억에 남는 순간', en:'The moment you remember most from today' },
  { ko:'오늘 나를 웃게 한 일', en:'Something that made you smile today' },
  { ko:'오늘 조금 힘들었던 일', en:'Something that was a little hard today' },
  { ko:'오늘 처음 해 본 것', en:'Something you did for the first time' },
  { ko:'오늘 만난 사람과 나눈 이야기', en:'Someone you met today and what you talked about' },
  { ko:'오늘 먹은 것 중 제일 맛있었던 것', en:'The best thing you ate today, and how it made you feel' },
  { ko:'오늘 고마웠던 사람', en:'Someone you felt thankful to today' },
  { ko:'오늘 내 기분을 날씨로 말하면', en:'If your mood today were the weather, what would it be?' },
  { ko:'요즘 나를 설레게 하는 것', en:'Something that makes you excited these days' },
  { ko:'오늘 새로 배운 것', en:'Something new you learned today' },
  { ko:'오늘 나를 칭찬하고 싶은 일', en:'Something you want to praise yourself for today' },
  { ko:'오늘 아쉬웠던 일과 내일 해 보고 싶은 것', en:'Something you wish went better, and what you will try tomorrow' },
  { ko:'이번 주말에 한 일과 그때의 기분', en:'What you did this weekend and how you felt' },
  { ko:'자유 주제: 나의 하루', en:'Free topic: my day' }
];
// The first starter topics (shopping, K-beauty …) read like product reviews, not diaries: replace them with DIARY_PROMPTS.
const OLD_PROMPTS = new Set(['오늘 편의점에서 산 것', '내가 제일 좋아하는 K-뷰티 제품', '이번 주말에 한 일', '요즘 빠진 한국 음식', '한국에 가면 제일 먼저 하고 싶은 것']);
// The English line for a topic (from the admin's list, or the built-in one).
function promptEn(ko){ const hit = [...(st.prompts || []), ...DIARY_PROMPTS].find(x => x.ko === ko); return hit ? hit.en : ''; }
function usingStarterPrompts(list){ return !list || !list.length || list.every(p => OLD_PROMPTS.has(p.ko)); }
function activePrompts(list){ return usingStarterPrompts(list) ? DIARY_PROMPTS : list; }
/* The diary guide under the writing box: questions that lead to a real diary, with starters and feeling words to tap in. */
const DIARY_STEPS = [
  ['무엇을 했어요?', 'What did you do?', ['오늘은 ', '아침에 ', '저녁에 ']],
  ['누구와, 어디에서?', 'Who with? Where?', ['친구하고 같이 ', '혼자 ', '집에서 ']],
  ['기분이 어땠어요?', 'How did you feel?', ['그래서 기분이 ', '정말 ']],
  ['왜 그랬어요?', 'Why did you feel that way?', ['왜냐하면 ', '그래서 ', '그런데 ']],
  ['내일은?', 'And tomorrow?', ['내일은 ', '다음에는 ']]
];
const FEELINGS = [['좋았어요','good (기분이 좋았어요)'],['안 좋았어요','not good'],['기뻤어요','happy'],['행복했어요','so happy'],['설렜어요','excited'],['뿌듯했어요','proud'],['재미있었어요','fun'],['편안했어요','relaxed'],
  ['신기했어요','amazed'],['고마웠어요','thankful'],['피곤했어요','tired'],['심심했어요','bored'],['긴장됐어요','nervous'],['속상했어요','upset'],['아쉬웠어요','wish it went better'],['외로웠어요','lonely']];
function diaryGuide(target){
  return `<details class="dguide" ${ui.guideClosed ? '' : 'open'}>
    <summary data-act="guideToggle">Diary guide · 이렇게 써 보세요 <span class="muted small">Tap to add a starter</span></summary>
    <ol class="dg-steps">${DIARY_STEPS.map(([ko, en, starts]) => `<li><span class="dg-q"><b>${esc(ko)}</b> <span class="muted small">${esc(en)}</span></span>
      <span class="dg-starts">${starts.map(s => `<button type="button" class="chip-btn" data-act="dgInsert" data-v="${esc(s)}" data-target="${target}">${esc(s.trim())}…</button>`).join('')}</span></li>`).join('')}</ol>
    <div class="dg-feel"><span class="small"><b>Feeling words</b> · 기분 표현</span>
      <div class="dg-feel-list">${FEELINGS.map(([ko, en]) => `<button type="button" class="feel" data-act="dgInsert" data-v="${esc(ko)} " data-target="${target}" title="${esc(en)}">${esc(ko)}<small>${esc(en)}</small></button>`).join('')}</div></div>
  </details>`;
}
function hasTeacher(d){ return d.corrections.some(c => c.role === 'teacher'); }
function unread(){ return st.notifs.filter(n => !n.read).length; }
function isAdmin(){ return st.me && st.me.role === 'admin'; }
// Who may correct diaries: the teacher (admin) and the helpers the admin picks on 회원. Enforced by 010_teacher_only_corrections.sql.
function canCorrect(){ return !!st.me && (st.me.role === 'admin' || st.me.role === 'helper'); }
function deadlineText(){
  const ms = fmtDur(msToMidnight(st.me.timezone)), s = streak();
  if(isDone(todayStr())) return `Today counts. Your next day starts in ${ms}.`;
  if(s > 0) return `Practice or write within ${ms} to keep your ${s}-day streak.`;
  return `Start a new streak: practice or write within ${ms}.`;
}

/* ---------- loading data ---------- */
const WRITING_SELECT = 'id, pattern, meaning, example_ko, example_en, tip, sort';
// Starter set, loaded once from the admin page (content tab) into an empty writing_expressions table.
const STARTER_WX = [
  ['-고 싶어요', 'I want to ~', '한국 친구와 여행을 가고 싶어요.', 'I want to travel with a Korean friend.', 'Add -고 싶어요 to a verb stem: 가다 → 가고 싶어요.'],
  ['-았/었어요', 'did ~ (past)', '오늘 카페에서 커피를 마셨어요.', 'I had coffee at a café today.', "A diary is about today, so you'll use the past tense a lot: 마시다 → 마셨어요."],
  ['-(으)ㄹ 거예요', 'will ~ / going to ~', '내일은 일찍 일어날 거예요.', "I'm going to get up early tomorrow.", "End your diary with tomorrow's plan."],
  ['-아/어서', 'so / because', '피곤해서 일찍 잤어요.', 'I was tired, so I went to bed early.', '피곤하다 → 피곤해서. Gives the reason for what comes next.'],
  ['-지만', 'but', '비가 왔지만 기분이 좋았어요.', 'It rained, but I was in a good mood.', 'Joins two opposite feelings in one sentence.'],
  ['-(으)면서', 'while ~ing', '음악을 들으면서 공부했어요.', 'I studied while listening to music.', 'Two things at the same time: 듣다 → 들으면서.'],
  ['-기로 했어요', 'decided to ~', '다음 주부터 운동하기로 했어요.', 'I decided to work out from next week.', 'Great for writing down a promise to yourself.'],
  ['-(으)ㄴ 것 같아요', 'it seems ~', '겨울이 온 것 같아요.', 'It seems winter has come.', 'Softens what you say. Very natural in Korean.'],
  ['처음으로', 'for the first time', '오늘 처음으로 떡볶이를 만들었어요.', 'Today I made tteokbokki for the first time.', 'Put it before the verb to share a new experience.'],
  ['-는 게 좋아요', 'I like ~ing', '아침에 산책하는 게 좋아요.', 'I like taking a walk in the morning.', 'Turns an action into a thing you like: 산책하다 → 산책하는 게.'],
  ['-아/어 보고 싶어요', 'want to try ~', '한복을 입어 보고 싶어요.', 'I want to try wearing hanbok.', '-아/어 보다 = try. Add -고 싶어요 to wish for it.'],
  ['-기 전에', 'before ~ing', '자기 전에 일기를 써요.', 'I write my diary before going to bed.', 'Verb stem + 기 전에: 자다 → 자기 전에.'],
  ['-(으)ㄴ 후에', 'after ~ing', '수업이 끝난 후에 친구를 만났어요.', 'I met a friend after class ended.', '끝나다 → 끝난 후에. Shows the order of your day.'],
  ['덕분에', 'thanks to', '친구 덕분에 즐거운 하루였어요.', 'Thanks to my friend, it was a fun day.', 'Noun + 덕분에. A warm way to end a diary.']
];
async function loadWriting(){
  try{ return await q(sb.from('writing_expressions').select(WRITING_SELECT).order('sort').order('id')); }
  catch(e){ console.warn('writing_expressions unavailable. Run supabase/007_writing_expressions.sql', e); return []; }
}
async function loadContent(){
  const [prompts, mission, writing] = await Promise.all([
    q(sb.from('prompts').select('id, ko, en, sort').order('sort').order('id')),
    q(sb.from('mission').select('en, ko, alt').eq('id', 1).maybeSingle()),
    loadWriting()
  ]);
  st.prompts = prompts; st.mission = mission || {en:'', ko:'', alt:''};
  st.writing = writing;
  st.videos = []; st.calendar = {};   // video practice was retired; the tables stay in the database
}
async function loadMine(){
  const uid = st.me.id;
  const [acts, notifs, likes, reports, mine] = await Promise.all([
    q(sb.from('activities').select('local_date, sentence, diary').eq('user_id', uid).gte('local_date', addDays(todayStr(), -400))),
    q(sb.from('notifications').select('id, text, read, created_at').eq('user_id', uid).order('created_at', {ascending:false}).limit(30)),
    q(sb.from('diary_likes').select('diary_id').eq('user_id', uid)),
    q(sb.from('reports').select('diary_id').eq('user_id', uid)),
    q(sb.from('diaries').select(DIARY_SELECT).eq('author_id', uid).order('created_at', {ascending:false}).limit(1000)),
    loadFarm()
  ]);
  st.myDiaries = mine;   // the whole journal, newest first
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
/* Free launch period: everything is free until CFG.freeUntil (the database has the final say via my_plan().free_period). */
function freeUntilDate(){ return (st.plan && st.plan.free_until) || CFG.freeUntil || '2027-02-07'; }
function freeDaysLeft(){ return Math.ceil((Date.parse(freeUntilDate() + 'T00:00:00Z') - Date.now()) / 864e5); }
function inFreePeriod(){ return st.plan && typeof st.plan.free_period === 'boolean' ? st.plan.free_period : freeDaysLeft() > 0; }
function freeDateLabel(){ return new Date(freeUntilDate() + 'T00:00:00Z').toLocaleDateString('en-US', { month:'short', day:'numeric', year:'numeric', timeZone:'UTC' }); }
function launchPrice(){ return CFG.launchPrice || '$6.9'; }
function isMember(){ return !st.plan || st.plan.member || inFreePeriod(); }
function freeLeft(){ return st.plan && !inFreePeriod() ? Math.max(0, st.plan.free_limit - st.plan.used) : Infinity; }

/* ---------- Paddle checkout ---------- */
let paddleReady = false;
function paddleConfigured(){
  const p = CFG.paddle || {};
  const vals = [p.clientToken, p.priceMonthly];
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
    items:[{ priceId: p.priceMonthly, quantity:1 }],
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
// One plan after the free launch period. The price must match the price created in Paddle (config.js → paddle.priceMonthly).
const PLANS = [
  { id:'monthly', name:'Monthly', price:CFG.launchPrice || '$6.9', per:'/ month', sub:'Cancel anytime', best:true }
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
function freePeriodCard(){
  const days = freeDaysLeft();
  return `<section class="card member-card is-free">
    <div class="row between"><span class="eyebrow">Membership</span><span class="chip good">Free launch period${days > 0 ? ` · ${days} days left` : ''}</span></div>
    <p class="ko-mid">Everything is free until ${freeDateLabel()}</p>
    <p class="small">After that, coffeetalking will be <b>${launchPrice()} a month</b>. Your journal and mistake notebook stay yours either way.</p>
  </section>`;
}
function membershipCard(){
  const p = st.plan; if(!p) return '';
  if(inFreePeriod() && !(p.member && p.sub)) return freePeriodCard();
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
    <p>You've used <b>${Math.min(p.used, p.free_limit)} of ${p.free_limit}</b> free diaries. Become a member to write every day and get every diary corrected by the teacher. Your journal stays free to read.</p>
    ${planCards()}
  </section>`;
}
function paywallCard(){
  return `<section class="card paywall">
    <span class="eyebrow">Your free diaries are used up</span>
    <h2 class="lp-h2">Keep your streak going ☕</h2>
    <p class="muted">You wrote ${st.plan.used} diaries. Nice work! Members write a diary every day and get every one corrected by the teacher. Everything you already wrote stays in your journal.</p>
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
  await loadShopAdmin();
}
/* Coffee shop (008_shop.sql). null = the tables are not there yet. */
async function loadShopAdmin(){
  const [orders, products] = await Promise.all([
    q(sb.from('orders').select('*, order_items(name, qty), who:profiles!orders_user_id_fkey(display_name, country)').order('created_at', {ascending:false}).limit(300)).catch(e => { console.warn(e); return null; }),
    q(sb.from('products').select('*').order('sort').order('id')).catch(e => { console.warn(e); return null; })
  ]);
  Object.assign(st.admin || (st.admin = {}), { orders, products });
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
  // A browser can keep an old tree.js / farm.js in its cache right after an update. Then the pieces don't fit together,
  // so ask for a refresh instead of showing a broken page.
  if(!window.CoffeeTree || !CoffeeTree.trees || !CoffeeTree.MILESTONE_BEANS || !window.CoffeeFarm || !window.Places || !Places.placeOptions){
    appColumn().innerHTML = `<section class="card setup"><h1>coffeetalking was just updated ☕</h1>
      <p>Please refresh the page to load the new version: press <b>Ctrl + Shift + R</b> (Mac: <b>Cmd + Shift + R</b>), or pull down to refresh on your phone.</p>
      <div><button class="btn primary" type="button" onclick="location.reload()">Refresh</button></div></section>`;
    return;
  }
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
    loadWorld().then(() => { if(!st.session) updateLpWorld(); });   // the globe section fills in by itself
    return;
  }
  try{
    st.me = await q(sb.from('profiles').select('*').eq('id', st.session.user.id).maybeSingle());
    if(!st.me) st.me = await q(sb.rpc('ensure_my_profile'));   // profile row was deleted: make a fresh one
  }
  catch(e){ fail(e, 'Could not load your profile. Run supabase/004_profile_repair.sql in Supabase.'); return renderMessage('Your profile could not be loaded.'); }
  if(!st.me.onboarded) return renderOnboarding();
  // after 012_private_diaries_and_world.sql: diaries carry 🔒/🌏 visibility
  if(hasVisibility() && !DIARY_SELECT.includes('visibility')) DIARY_SELECT = DIARY_SELECT.replace('featured,', 'featured, visibility,');
  // links from emails open a page directly: ?view=journal, ?view=book, ?view=me …
  try{
    const u = new URL(location.href), v = u.searchParams.get('view');
    if(v && ['home','today','diary','farm','book','journal','world','me'].includes(v)){ ui.studentView = v; if(v === 'book') fbState('app').page = null; }
    if(v){ u.searchParams.delete('view'); history.replaceState(null, '', u.pathname + u.search + u.hash); }
  }catch(e){}
  renderMessage('Loading…');
  try{ await refresh(); }catch(e){ fail(e); }
  render();
  applyTrialDraft();
  loadWorld().then(() => { if(st.mode === 'student' && ['home', 'world'].includes(ui.studentView)) rerenderKeep(); });
  // A visitor who clicked a plan on the landing page goes straight to checkout after signing in.
  let wanted = null; try{ wanted = localStorage.getItem('coffeetalking-plan'); localStorage.removeItem('coffeetalking-plan'); }catch(e){}
  if(wanted && st.plan && !st.plan.member && !inFreePeriod()) openCheckout(wanted);
}

/* ---------- screens outside the app ---------- */
function setChrome(signedIn){
  const right = document.getElementById('topRight');
  if(!signedIn){
    right.innerHTML = sb && !st.session ? '<a class="btn small" href="shop.html">☕ Shop <span class="badge">Soon</span></a><button class="btn small primary" data-act="google">Sign in</button>' : '';
    document.getElementById('nav').innerHTML = ''; return;
  }
  right.innerHTML = `${isAdmin() ? `<div class="seg" role="group" aria-label="View as">
      <button data-act="mode" data-v="student" aria-pressed="${st.mode === 'student'}">Student view</button>
      <button data-act="mode" data-v="admin" aria-pressed="${st.mode === 'admin'}">관리자 화면</button></div>` : ''}
    <a class="btn small" href="shop.html">☕ Shop <span class="badge">Soon</span></a>
    <button class="btn small" data-act="signout">Sign out</button>`;
}
// The landing page runs edge to edge; every other screen sits in the normal centered column.
function appColumn(){ const a = document.getElementById('app'); a.classList.remove('landing-mode'); document.body.classList.remove('on-landing'); return a; }
function renderMessage(msg){ setChrome(!!st.me && st.me.onboarded); appColumn().innerHTML = `<p class="loading">${esc(msg)}</p>`; }
function renderSetup(){
  setChrome(false);
  appColumn().innerHTML = `<section class="card setup">
    <h1>Connect Supabase first</h1>
    <p>이 사이트는 Supabase에 연결해야 작동해요. <code>web/config.js</code> 파일에 Project URL과 공개용 키를 넣어 주세요.</p>
    <p class="small muted">자세한 순서는 <code>README.md</code>를 보세요.</p></section>`;
}
/* Public content for the landing page: today's diary topic and today's writing expression. */
async function loadPublic(){
  try{
    const t = localDate(detectTz());
    const [prompts, writing] = await Promise.all([
      q(sb.from('prompts').select('ko, en').order('sort').order('id')),
      loadWriting()
    ]);
    st.public = { videos:[], today: writing.length ? writing[dayNum(t) % writing.length] : null,
                  prompt: (ps => ps[dayNum(t) % ps.length])(activePrompts(prompts)) };
  }catch(e){ console.error(e); st.public = { videos:[], today:null, prompt:null }; }
}

/* Landing page: names the learner's real problems, shows how coffeetalking fixes each one, then asks them to start.
   Order: hero → "sound familiar?" checklist → bridge → six fixes → try today's sentence → 3 steps → teacher → episodes → FAQ → final call. */
/* ---------- landing page ----------
   Reading order: one big promise (dark hero) → try it → "sound familiar?" → what fixes it → episodes → price → FAQ → last call.
   Every section gets one large title and at most one short line. The rest is shown, not written.
   Sections alternate tones (dark / milk / crema) so each new idea starts with a visible change. */
const LP_INCLUDES = ['Daily diary + teacher corrections', 'Your journal & mistake notebook', "Read & like others' diaries",
  'Your own coffee farm', 'A writing expression every day', 'Built-in Hangul keyboard'];
const HERO_WOOD = '#A9764F';   // lighter trunk so the tree reads on the dark hero
const LP_PAINS = [
  'I freeze when I have to make my own sentence.',
  'Nobody tells me if my Korean is right.',
  'My apps only teach textbook Korean.',
  'I always quit after a week.',
  'Studying alone is lonely.',
  "I don't have a Korean keyboard."
];
function renderLanding(){
  setChrome(false);
  const app = document.getElementById('app');
  app.classList.add('landing-mode');
  document.body.classList.add('on-landing');
  const p = st.public || {}, picked = ui.lpPains || [];
  const prompt = p.prompt || DIARY_PROMPTS[0];
  const lit =idxs => idxs.some(i => picked.includes(i)) ? 'is-picked' : '';
  const stamps = `<div class="week lp-stamps">${[16,17,18,19,20,21,22].map((d, i) =>
    `<div class="day"><span class="dot ${i < 6 ? 'done' : 'today'}" style="--i:${i}">${d}</span>${WD[(i + 1) % 7]}</div>`).join('')}</div>`;
  const jamo = ['ㄱ','ㅏ','한','ㅎ','글','ㅓ','커','ㄴ','피','ㅣ','말','ㅗ'].map((c, i) =>
    `<span style="left:${(i * 37 + 7) % 96}%;top:${(i * 53 + 11) % 88}%;animation-delay:${(i * 0.9) % 7}s;font-size:${26 + (i * 9) % 34}px">${c}</span>`).join('');
  // The hero picture: your own photo or video if config.js sets one, otherwise the animated cup.
  const visual = CFG.heroVideo
    ? `<video class="lp-photo" src="${esc(CFG.heroVideo)}" autoplay muted loop playsinline></video>`
    : CFG.heroImage
    ? `<img class="lp-photo" src="${esc(CFG.heroImage)}" alt="">`
    : `<div class="lp-tree-stage">
        <div class="lp-tree-box" id="lpTree">${window.CoffeeTree ? CoffeeTree.svg(100, { wood:HERO_WOOD }) : ''}</div>
        <div class="lp-mascot" id="lpMascot"></div>
        <div class="lp-tree-label" id="lpTreeLabel"><b>Day 100</b> · Harvest</div>
        <p class="lp-tree-cap" id="lpTreeCap">100 diaries = a harvest, and your own Korean diary book.</p>
      </div>`;

  app.innerHTML = `<div class="landing">

  <section class="lp-sec tone-dark lp-hero2">
    <div class="lp-jamo" aria-hidden="true">${jamo}</div>
    <div class="lp-inner lp-hero2-grid">
      <div class="lp-hero2-text">
        <span class="lp-kicker">커피 한 잔과 함께하는 한국어</span>
        <h1 class="lp-mega">You understand Korean.<br><span class="hl">Now write it.</span></h1>
        <p class="lp-sub">A short diary every day turns the Korean you know into Korean you can use. A Korean teacher corrects every one.</p>
        <div class="lp-cta-row"><button class="btn cta" data-act="lpTrialGo">Write my first diary →</button></div>
        <p class="lp-micro">${inFreePeriod() ? `<b class="hl">Free until ${freeDateLabel()}</b> · ` : ''}Try it right here · No Korean keyboard needed</p>
      </div>
      <div class="lp-hero2-visual" aria-hidden="true">
        ${visual}
      </div>
    </div>
    <button class="lp-scroll" data-act="lpTrialGo" aria-label="Scroll to the diary trial">↓</button>
  </section>

  <section class="lp-sec tone-milk">
    <div class="lp-inner lp-reveal">
      <span class="lp-kicker dark lp-center-k">Why a diary?</span>
      <h2 class="lp-h center">Writing is how Korean sticks.</h2>
      <p class="lp-lede center">Apps make you tap the right answer. A diary makes you build your own sentences, and that's exactly the skill you need when you talk.</p>
      <div class="lp-why">
        <div class="lp-why-card"><span class="lp-why-ico">쓰기</span><h3>Use what you know</h3>
          <p>Reading fills your head with words. Writing pulls them out and turns them into sentences you own.</p></div>
        <div class="lp-why-card"><span class="lp-why-ico">나</span><h3>Your life is your vocabulary</h3>
          <p>You write about your café, your friends, your day. That's the Korean you'll actually need.</p></div>
        <div class="lp-why-card"><span class="lp-why-ico">첨삭</span><h3>Your mistakes become lessons</h3>
          <p>A fix on a sentence <b>you</b> wrote sticks far longer than a rule in a textbook.</p></div>
        <div class="lp-why-card"><span class="lp-why-ico">성장</span><h3>You can see yourself grow</h3>
          <p>Every diary is saved in your journal. A few months in, read your first entry next to today's.</p></div>
      </div>
      <p class="lp-why-here center">coffeetalking gives you all four: a topic every day, a guided Hangul keyboard, a teacher's corrections, and a journal that keeps everything.</p>
    </div>
  </section>

  <section class="lp-sec tone-white" id="lpTrial">
    <div class="lp-inner lp-narrow lp-reveal">
      <span class="lp-kicker dark">Try it now · 지금 써 보세요</span>
      <h2 class="lp-h">Write one sentence.<br>We'll guide every key.</h2>
      <p class="lp-lede">Today's topic: <b class="ko-inline">${esc(prompt.ko)}</b>${prompt.en ? ` · ${esc(prompt.en)}` : ''}</p>
      <div class="card lp-trial2">
        ${exampleBox('trialText', 3)}
        <textarea id="trialText" class="genkoji ko-input lp-trial-box" maxlength="500" placeholder="오늘은..." aria-label="Your Korean diary"></textarea>
        ${Hangul.panel('trialText')}
        <div class="row between"><span class="small muted" id="trialCount">0 characters</span>
          <button class="btn primary big" data-act="trialSend">Send it to the teacher →</button></div>
      </div>
    </div>
  </section>

  <section class="lp-sec tone-crema lp-world-sec">
    <div class="lp-inner">
      <span class="lp-kicker dark lp-center-k">Coffee World · 커피 월드</span>
      <h2 class="lp-h center">Coffee trees are growing<br><span class="hl-dark">all over the world.</span></h2>
      <p class="lp-lede center">Every country has its own coffee farm. Learners plant a tree with their name on it and water it with a Korean diary. Spin the globe and see where coffee is growing today.</p>
      <div id="lpWorld">${lpWorld()}</div>
      <div id="lpFarm" class="lp-farm">${lpFarm()}</div>
    </div>
  </section>

  <section class="lp-sec tone-milk lp-book-sec">
    <div class="lp-inner lp-reveal">
      <span class="lp-kicker dark lp-center-k">Your own diary book · 나만의 일기 책</span>
      <h2 class="lp-h center">Every diary becomes a page<br>of <span class="hl-dark">your own book.</span></h2>
      <p class="lp-lede center">You don't wait 100 days for it. Write your first diary and page 1 is there. Flip back any time and watch your Korean grow.</p>
      <ul class="lp-book-points">
        <li><b>📖 Page 1 on day 1</b><span>Your book starts with your first diary.</span></li>
        <li><b>✏️ The teacher's red pen</b><span>Corrections right on your page.</span></li>
        <li><b>🔒 Yours to keep private</b><span>Only you and the teacher, or share it. You choose.</span></li>
        <li><b>📄 100 pages, yours to keep</b><span>At harvest, save it as a PDF.</span></li>
      </ul>
      ${lpBookDemo()}
    </div>
  </section>

  <section class="lp-sec tone-dark lp-levels-sec">
    <div class="lp-inner lp-reveal">
      <span class="lp-kicker lp-center-k">Your coffee tree</span>
      <h2 class="lp-h center">From one coffee bean to your first harvest</h2>
      <p class="lp-sub center">Every diary adds a leaf. You'll see something new long before day 100.</p>
      ${levelsTimeline(null, { dark:true, wood:HERO_WOOD })}
      <div class="lp-tree-rules">
        <span><b>+1 leaf</b> for every diary</span>
        <span><b>Busy week?</b> Missing a day costs nothing</span>
        <span><b>−1 leaf</b> only after a whole week away</span>
        <span><b>+coffee beans</b> at 7, 14, 30, 50 and 75 leaves</span>
        <span><b>Harvest</b> at 100: your diary book + one more tree</span>
      </div>
      ${harvestRewardStrip()}
    </div>
  </section>

  <section class="lp-sec tone-crema">
    <div class="lp-inner lp-reveal">
      <h2 class="lp-h center">Sound familiar?</h2>
      <p class="lp-lede center">Tap the ones that sound like you.</p>
      <div class="lp-chips">${LP_PAINS.map((t, i) => `<button class="lp-chipq" data-act="lpPain" data-v="${i}" aria-pressed="${picked.includes(i)}">
        <span class="box" aria-hidden="true">${picked.includes(i) ? '✓' : ''}</span>“${esc(t)}”</button>`).join('')}</div>
      ${picked.length ? `<p class="lp-count center">${picked.length} of ${LP_PAINS.length}. coffeetalking was made for exactly this ↓</p>` : ''}
    </div>
  </section>

  <section class="lp-sec tone-dark lp-bridge2">
    <div class="lp-inner lp-reveal">
      <p class="lp-statement">You're not bad at Korean.<br>You just never had <span class="hl">a place to use it.</span></p>
    </div>
  </section>

  <section class="lp-sec tone-milk">
    <div class="lp-inner">
      <h2 class="lp-h center lp-reveal">How coffeetalking fixes it</h2>
      <div class="lp-bento">
        <article class="lp-tile wide lp-reveal ${lit([0, 1])}">
          <span class="lp-tag">첨삭</span><h3>Real corrections from a Korean teacher</h3><p>See exactly what changed, and why.</p>
          <div class="lp-demo lp-fixdemo">
            <div class="row between"><span class="small"><b>Sofia</b> <span class="muted">· Mexico · 6 sentences</span></span><span class="chip teacher">Teacher · 3 fixes</span></div>
            <p class="diff lp-diff-big">어제 <del>카페에</del> <ins>카페에서</ins><sup>1</sup> 친구를 만났어요. 우리는 아이스 아메리카노를 두 잔 시켰어요.
              친구는 다음 달에 한국에 <del>가요.</del> <ins>갈 거예요.</ins><sup>2</sup> 그래서 같이 서울 여행 <del>계획을 만들었어요.</del> <ins>계획을 세웠어요.</ins><sup>3</sup> <span class="lp-more">…</span></p>
            <ol class="lp-fixnotes">
              <li><b>카페에서</b> Use 에서 for the place where something happens.</li>
              <li><b>갈 거예요</b> Next month is the future: use -(으)ㄹ 거예요.</li>
              <li><b>계획을 세웠어요</b> In Korean you "set up" a plan: 계획을 세우다.</li>
            </ol>
          </div>
        </article>
        <article class="lp-tile lp-reveal ${lit([3])}">
          <span class="lp-tag">나무</span><h3>Grow your own coffee tree</h3><p>Every diary adds a leaf. Coffee blossoms at 30, coffee cherries (the fruit that holds the beans) at 50, harvest at 100. Stay away a whole week and it drops a leaf.</p>
          <div class="lp-demo lp-demo-tree">${window.CoffeeTree ? CoffeeTree.svg(80, { sway:true }) : ''}
            <span class="chip good">80 leaves · Ripe coffee cherries</span></div>
        </article>
        <article class="lp-tile lp-reveal ${lit([2, 4])}">
          <span class="lp-tag">구경</span><h3>Learn from other learners</h3><p>Read their diaries and how they got fixed.</p>
          <div class="lp-demo lp-feed">
            <div class="diary"><span class="small"><b>Lucas</b> <span class="muted">· Brazil</span></span>
              <p class="text lp-clamp">주말에 친구랑 PC방에 갔어요. 처음에는 게임을 잘 못했어요. 그런데 친구가 친절하게 가르쳐 줬어요. 우리는 라면도 먹고 콜라도 마셨어요. 한국 PC방은 정말 편하고 재미있어요. 다음 주말에도 또 가고 싶어요.</p>
              <span class="row small muted"><span class="chip teacher">Teacher checked</span>6 sentences</span></div>
            <div class="diary"><span class="small"><b>Aisha</b> <span class="muted">· Indonesia</span></span>
              <p class="text lp-clamp">오늘 올리브영에서 선크림을 샀어요. 직원이 새로운 제품을 추천해 줬어요. 한국어로 질문했는데 직원이 다 알아들었어요! 정말 기뻤어요. 그리고 마스크팩도 세 개 샀어요. 집에 와서 바로 사용해 봤어요.</p>
              <span class="row small muted"><span class="chip accent">Corrected</span>6 sentences</span></div>
          </div>
        </article>
        <article class="lp-tile wide lp-reveal ${lit([4])}">
          <span class="lp-tag">응원</span><h3>Cheer each other on</h3><p>Like a diary you enjoyed. Every heart says "keep going."</p>
          <div class="lp-demo lp-likes">
            <div class="lp-like-row"><div><span class="small"><b>Mina</b> <span class="muted">· Vietnam</span></span><p class="text lp-clamp two">오늘 처음으로 한국어로 커피를 주문했어요! 너무 떨렸지만 직원이 제 말을 이해했어요. "따뜻한 라떼 한 잔 주세요"라고 말했어요. 작은 일이지만 정말 뿌듯했어요. 내일은 빵도 주문해 볼 거예요.</p></div>
              <span class="lp-heart is-on" aria-label="24 likes">♥ 24</span></div>
            <div class="lp-like-row"><div><span class="small"><b>Daniel</b> <span class="muted">· Mexico</span></span><p class="text lp-clamp two">요즘 매일 일기를 쓰고 있어요. 처음에는 한 문장도 어려웠어요. 지금은 다섯 문장을 쓸 수 있어요. 선생님 첨삭 덕분에 실수가 많이 줄었어요. 앞으로도 계속 쓸 거예요.</p></div>
              <span class="lp-heart" aria-label="9 likes">♡ 9</span></div>
          </div>
        </article>
        <article class="lp-tile full lp-reveal ${lit([0, 3])}">
          <span class="lp-tag">기록</span><h3>Your diaries become your own textbook</h3>
          <p>Every correction goes into your mistake notebook, and the ones you repeat rise to the top. Your journal is yours to keep.</p>
          <div class="lp-demo mk-list">
            <div class="mk"><span class="mk-from">편의점에</span><span class="mk-arrow">→</span><span class="mk-to">편의점에서</span><span class="mk-meta"><span class="chip streak">×3</span><span class="chip teacher">Teacher</span></span></div>
            <div class="mk"><span class="mk-from">맛있어요.</span><span class="mk-arrow">→</span><span class="mk-to">맛있었어요.</span><span class="mk-meta"><span class="chip streak">×2</span><span class="chip teacher">Teacher</span></span></div>
            <div class="mk"><span class="mk-from">좋아요</span><span class="mk-arrow">→</span><span class="mk-to">좋았어요</span><span class="mk-meta"><span class="chip teacher">Teacher</span></span></div>
          </div>
        </article>
      </div>
    </div>
  </section>

  ${p.today ? `<section class="lp-sec tone-white">
    <div class="lp-inner lp-reveal lp-wx">
      <div>
        <span class="lp-kicker dark">A new one every day</span>
        <h2 class="lp-h">Today's writing expression</h2>
        <p class="lp-lede">Each day you get one pattern you can put straight into your diary, with an example and a tip.</p>
        <div class="lp-cta-row"><button class="btn primary big" data-act="lpTrialGo">Try it in your first diary →</button></div>
      </div>
      <div class="card lp-wx-card">
        <span class="eyebrow">Today · 오늘의 표현</span>
        <p class="wx-big">${esc(p.today.pattern)}</p>
        <p class="wx-mean">${esc(p.today.meaning)}</p>
        <div class="wx-example"><p class="ko-mid">${esc(p.today.example_ko)}</p><p class="muted">${esc(p.today.example_en)}</p></div>
        ${p.today.tip ? `<p class="note"><b>Tip:</b> ${esc(p.today.tip)}</p>` : ''}
      </div>
    </div>
  </section>` : ''}

  <section class="lp-sec tone-crema" id="pricing">
    <div class="lp-inner lp-reveal">
    ${inFreePeriod() ? `
      <span class="lp-kicker dark lp-center-k">Launch offer · ${freeDaysLeft()} days left</span>
      <h2 class="lp-h center">Free until ${freeDateLabel()}</h2>
      <p class="lp-lede center">Everything is free while we launch. Start now and build your journal before it becomes paid.</p>
      <div class="lp-free">
        <div class="lp-free-now"><span class="eyebrow">Now</span><b>Free</b><span>Every feature · no card needed</span></div>
        <div class="lp-free-arrow" aria-hidden="true">→</div>
        <div class="lp-free-later"><span class="eyebrow">From ${freeDateLabel()}</span><b>${esc(launchPrice())}<small> / month</small></b><span>Your journal stays yours</span></div>
      </div>
      <div class="lp-incl">${LP_INCLUDES.map(t => `<span>${esc(t)}</span>`).join('')}</div>
      <div class="lp-cta-row center"><button class="btn cta" data-act="lpTrialGo">Start free →</button></div>
      <p class="small muted center"><a href="terms.html">Terms</a> · <a href="refund.html">Refund Policy</a></p>`
    : `
      <h2 class="lp-h center">Simple pricing</h2>
      <p class="lp-lede center">One plan. Cancel anytime. Your journal stays yours.</p>
      <div class="lp-incl">${LP_INCLUDES.map(t => `<span>${esc(t)}</span>`).join('')}</div>
      ${planCards(false)}
      <p class="small muted center">14-day money-back guarantee · Prices in USD, tax may be added at checkout · Payments by Paddle ·
        <a href="terms.html">Terms</a> · <a href="refund.html">Refund Policy</a></p>`}
    </div>
  </section>

  <section class="lp-sec tone-milk">
    <div class="lp-inner lp-narrow lp-reveal">
      <h2 class="lp-h center">Questions</h2>
      <div class="lp-faq">
        <details><summary>What level do I need?</summary><p>If you can read Hangul, you can start. Everything comes with English and romanization.</p></details>
        <details><summary>How much time does it take?</summary><p>About five minutes a day.</p></details>
        <details><summary>Who corrects my diary?</summary><p>The coffeetalking teacher, and a few helpers the teacher picked. Other learners can read your diary, but they can't change it.</p></details>
        <details><summary>Can other people read my diary?</summary><p>You choose, diary by diary. <b>🔒 Only me &amp; teacher</b> keeps it between you and the teacher. <b>🌏 Community</b> lets signed-in members read and like it and see the teacher's corrections. Either way they never see your email.</p></details>
        <details><summary>Is it free?</summary><p>${inFreePeriod()
          ? `Yes, everything is free until ${freeDateLabel()}. After that it's ${esc(launchPrice())} a month.`
          : `Membership is ${esc(launchPrice())} a month, and you can cancel anytime.`} The diaries you write are saved in your journal, and you can always read them.</p></details>
        <details><summary>Why write a diary instead of using an app?</summary><p>Apps mostly ask you to recognize answers. Writing makes you produce Korean yourself, and getting your own sentences corrected shows exactly what to fix.</p></details>
      </div>
    </div>
  </section>

  <section class="lp-sec tone-dark lp-final">
    <div class="lp-inner center lp-reveal">
      <h2 class="lp-h">Your first cup is ready.</h2>
      <p class="lp-sub center">Write two sentences today. Tomorrow you'll know what to fix.</p>
      <div class="lp-cta-row center"><button class="btn cta" data-act="lpTrialGo">Write my first diary →</button></div>
    </div>
  </section>

  <footer class="lp-inner lp-foot">
    <span class="wordmark">coffee<b>talking</b></span>
    <span class="row small"><a href="terms.html">Terms</a><a href="refund.html">Refund Policy</a><a href="privacy.html">Privacy Policy</a></span>
  </footer>
  </div>`;
  mountGlobes();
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
  const els = document.querySelectorAll('.landing .lp-reveal');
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
  mountLpMascot();
  if(!reducedMotion()){ runTypeFx(gen); runTreeFx(gen); }
}
/* Landing hero: the 3D squirrel (mascot.js) stands by the growing tree. Like the farm's, it is made once and moved
   into each new drawing of the landing page. */
let lpPal = null, lpPalWaiting = false;
function mountLpMascot(){
  const slot = document.getElementById('lpMascot'); if(!slot) return;
  if(!lpPal){
    if(!window.CoffeeMascot){
      if(!lpPalWaiting){ lpPalWaiting = true; window.addEventListener('coffeemascot:ready', () => { lpPalWaiting = false; mountLpMascot(); }, { once:true }); }
      return;
    }
    const el = document.createElement('div'); el.style.cssText = 'width:100%;height:100%';
    slot.appendChild(el);
    lpPal = { el, m:CoffeeMascot.create(el, { growth:1, turn:0.25, fallbackSrc:'squirrel-retro.svg' }) };
    lpPal.m.setTimeOfDay('dusk');
  } else if(lpPal.el.parentNode !== slot) slot.appendChild(lpPal.el);
}
// the squirrel's part in the hero's growing tree: plant the bean, water it, celebrate the harvest
function lpMascotCue(day){
  if(!lpPal) return;
  if(day === 0) lpPal.m.play('plant');
  else if(day === 30) lpPal.m.play('water');
  else if(day === 100) lpPal.m.play('celebrate');
}
/* Hero: the coffee tree grows from a seed to coffee cherries, then starts again. */
async function runTreeFx(gen){
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const seq = [0, 1, 2, 3, 5, 7, 10, 14, 20, 30, 40, 50, 65, 80, 100];
  await sleep(3200);                      // first show the finished harvest tree (the goal) …
  while(gen === fxGen){
    let prev = null;
    for(const d of seq){                  // … then grow it again from a single coffee bean
      const box = document.getElementById('lpTree'), label = document.getElementById('lpTreeLabel'), cap = document.getElementById('lpTreeCap');
      if(gen !== fxGen || !box || !window.CoffeeTree) return;
      box.innerHTML = CoffeeTree.svg(d, { prevPoints: prev, wood:HERO_WOOD });
      if(label) label.innerHTML = `<b>Day ${d}</b> · ${esc(CoffeeTree.info(d).stage.name)}`;
      if(cap) cap.textContent = d === 100 ? '100 diaries = a harvest, and your own Korean diary book.' : 'Every diary grows your coffee tree.';
      lpMascotCue(d);
      prev = d;
      await sleep(d === 100 ? 4200 : d >= 30 ? 1500 : 1050);
    }
  }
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
  // suggest the country this device's clock belongs to
  const guess = (st.me.country && st.me.country !== 'Other' ? st.me.country : null) || (Places.countryOfTz(detectTz()) || '');
  appColumn().innerHTML = `<section class="card login">
    <span class="eyebrow">Welcome · 환영해요</span>
    <h1 class="hero">Tell us a little about you</h1>
    <form id="onboardForm" class="stack">
      <div class="field"><label for="obName">Display name</label><input type="text" id="obName" maxlength="30" required value="${esc(st.me.display_name)}"></div>
      <div class="field"><label for="obPlace">Which country do you live in? · 사는 나라</label>
        ${placeSelect('obPlace', '', guess)}
        <span class="small muted">Your coffee tree grows on this country's farm, and your day resets at midnight on its clock. We picked it from this device.</span>
        <span class="small country-warn">⚠️ <b>You can't change your country later</b>, so please check it.</span></div>
      <button class="btn primary big" type="submit">Start learning</button>
    </form></section>`;
}

/* ---------- navigation ---------- */
function renderNav(){
  const tabs = st.mode === 'student'
    ? [['home','Home'],['diary','Diary'],['farm','My farm'],['world','🌍 World'],['me','Me', unread()]]
    : [['dash','대시보드'],['content','콘텐츠'],['review','첨삭', st.admin.diaries.filter(d => !hasTeacher(d)).length],
       ['orders','주문·상품', (st.admin.orders || []).filter(o => o.status === 'requested').length],['members','회원']];
  // Today's expression opens from Home, My journal from Diary: their tab stays lit while you're there
  const PARENT_TAB = { today:'home', journal:'diary' };
  const cur = st.mode === 'student' ? (PARENT_TAB[ui.studentView] || ui.studentView) : ui.adminView;
  document.getElementById('nav').innerHTML = tabs.map(([k, l, b]) =>
    `<button data-act="go" data-v="${k}" ${k === cur ? 'aria-current="page"' : ''}>${esc(l)}${b ? `<span class="badge">${b}</span>` : ''}</button>`).join('');
}
function render(){
  if(!st.me) return;
  setChrome(true);
  document.documentElement.lang = st.mode === 'admin' ? 'ko' : 'en';
  renderNav();
  const v = st.mode === 'student' ? ui.studentView : ui.adminView;
  const views = {home:sHome, today:sToday, diary:sDiary, farm:sFarm, book:sBook, world:sWorld, journal:sJournal, videos:sVideos, me:sMe, dash:aDash, content:aContent, calendar:aCalendar, review:aReview, orders:aOrders, members:aMembers};
  appColumn().innerHTML = (views[v] || sHome)();
  mountGlobes(); centerLand(); mountFarmMascot();
  updateGuide();
}
/* The 3D squirrel who lives on the learner's farm (mascot.js). It is created once and then moved into each new
   drawing of the farm, so redrawing the page does not restart it. Off the farm page it is detached and stops drawing. */
let farmPal = null, farmPalWaiting = false;
function mountFarmMascot(){
  const slot = document.getElementById('farmMascot'); if(!slot) return;
  if(!farmPal){
    if(!window.CoffeeMascot){
      if(!farmPalWaiting){ farmPalWaiting = true; window.addEventListener('coffeemascot:ready', () => { farmPalWaiting = false; mountFarmMascot(); }, { once:true }); }
      return;
    }
    const el = document.createElement('div'); el.style.cssText = 'width:100%;height:100%';
    slot.appendChild(el);
    farmPal = { el, tod:null, greeted:false, m:CoffeeMascot.create(el, { growth:+slot.dataset.growth || 0, fallbackSrc:'squirrel-retro.svg' }) };
  } else if(farmPal.el.parentNode !== slot) slot.appendChild(farmPal.el);
  const m = farmPal.m, tod = slot.dataset.tod;
  if(tod !== farmPal.tod){ farmPal.tod = tod; m.setTimeOfDay(tod); }
  // asleep at night, worried when the tree is thirsty, otherwise its usual self
  m.setExpression(tod === 'night' ? 'sleepy' : slot.dataset.thirsty === '1' ? 'thinking' : 'neutral');
  m.setGrowth(+slot.dataset.growth || 0);
  if(slot.dataset.event === 'planted') m.play('plant');
  else if(!farmPal.greeted && tod !== 'night'){ farmPal.greeted = true; m.play('wave'); }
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
function tzSelect(){ return countryLine(); }
function sHome(){
  const t = todayStr(), w = todayWriting(), p = todayPrompt(), a = st.activity[t] || {}, s = streak();
  return `
  <div class="row between"><h1>Hi ${esc(st.me.display_name)} 👋 <span class="ko-sub">안녕하세요</span></h1><span class="chip">${esc(shortDate(t))} · ${WD[weekday(t)]} (your date)</span></div>
  ${treeCard()}
  ${worldTeaser()}
  <div class="grid2">
    <section class="card streak-card" aria-label="Streak">
      <div class="row">${CUP}<span class="streak-num">${s}</span><div><b>day streak</b><br><span class="small">연속 학습 도장</span></div></div>
      ${weekDots()}
      <p class="deadline" data-clock="deadline">${esc(deadlineText())}</p>
      ${tzSelect()}
      <p class="rule"><b>How it counts:</b> practice today's expression <b>or</b> write a diary. Either one keeps your streak. Your day resets at midnight in your own time zone.</p>
    </section>
    <div class="stack">
      <section class="card">
        <div class="row between"><span class="eyebrow">Today's writing expression · 오늘의 표현</span>${a.sentence ? '<span class="chip good">Done</span>' : '<span class="chip streak">Counts for streak</span>'}</div>
        ${w ? `<p class="wx-pattern">${esc(w.pattern)} <span class="wx-meaning">${esc(w.meaning)}</span></p>
        <p class="ko-mid">${esc(w.example_ko)}</p><p class="muted">${esc(w.example_en)}</p>
        <div class="row"><button class="btn primary" data-act="go" data-v="today">${a.sentence ? 'Practice again' : 'Write a sentence with it'}</button></div>`
        : '<p class="muted">No expressions yet. The teacher will add some soon.</p>'}
      </section>
      <section class="card">
        <div class="row between"><span class="eyebrow">Diary prompt · 오늘의 일기 주제</span>${a.diary ? '<span class="chip good">Written</span>' : '<span class="chip streak">Counts for streak</span>'}</div>
        <p class="ko-mid">${esc(p.ko)}</p><p class="muted">${esc(p.en)}</p>
        <div class="row">${a.diary ? `<button class="btn" data-act="go" data-v="diary">See today's diary</button><span class="small muted">One diary a day</span>` : '<button class="btn" data-act="writeDiary">Write in Korean</button>'}</div>
      </section>
      ${st.mission.en || st.mission.ko ? `<section class="card">
        <span class="eyebrow">This week's mission · 이번 주 미션</span>
        <p><b>${esc(st.mission.en)}</b></p><p class="muted small">${esc(st.mission.ko)}</p>
        ${st.mission.alt ? `<p class="small">${esc(st.mission.alt)}</p>` : ''}
      </section>` : ''}
    </div>
  </div>
  ${communityPeek()}`;
}
/* Home: the newest diaries from other learners (examples fill in while the community is small). */
function communityPeek(){
  const others = st.diaries.filter(d => d.author_id !== st.me.id).slice(0, 3);
  if(!others.length) return '';
  return `<section class="card">
    <div class="row between"><h2>From other learners <span class="ko-sub">다른 학습자들의 일기</span></h2>
      <button class="btn small" data-act="go" data-v="diary">See all</button></div>
    <div class="peek-list">${others.map(d => `<button class="peek" data-act="peekDiary" data-v="${d.id}">
      <span class="small"><b>${esc(d.author ? d.author.display_name : '')}</b> <span class="muted">· ${esc(d.author ? d.author.country : '')} · ${esc(shortDate(d.local_date))}</span></span>
      <span class="text lp-clamp two">${esc(d.body)}</span>
      <span class="small muted">${hasTeacher(d) ? '✓ Teacher checked' : d.corrections.length ? `${d.corrections.length} correction${d.corrections.length > 1 ? 's' : ''}` : 'Waiting for correction'} · ♡ ${d.like_count}</span>
    </button>`).join('')}</div>
  </section>`;
}
/* Today's writing expression: learn the pattern → write one sentence of your own with it → take it into today's diary. */
function sToday(){
  const t = todayStr(), w = todayWriting(), a = st.activity[t] || {};
  if(!w) return `<h1>Today's writing expression</h1><p class="muted">No expressions yet. The teacher will add some soon.</p>`;
  const mine = ui.practiceText || '';
  return `
  <div class="row between"><h1>Today's writing expression <span class="ko-sub">오늘의 표현</span></h1><span class="chip">${esc(shortDate(t))} · a new one every day</span></div>
  <section class="card wx-card">
    <p class="wx-big">${esc(w.pattern)}</p>
    <p class="wx-mean">${esc(w.meaning)}</p>
    <div class="wx-example"><span class="eyebrow">Example</span><p class="ko-mid">${esc(w.example_ko)}</p><p class="muted">${esc(w.example_en)}</p></div>
    ${w.tip ? `<p class="note"><b>Tip:</b> ${esc(w.tip)}</p>` : ''}
  </section>
  <section class="card">
    <div class="row between"><h2>Your turn <span class="ko-sub">직접 써 보기</span></h2>${a.sentence ? '<span class="chip good">Done · counts for your streak</span>' : '<span class="chip streak">Counts for your streak</span>'}</div>
    <p class="muted">Write one sentence about your own life using <b>${esc(w.pattern)}</b>.</p>
    <textarea id="practiceText" class="genkoji ko-input wx-box" maxlength="300" placeholder="${esc(w.example_ko)}">${esc(mine)}</textarea>
    ${Hangul.panel('practiceText')}
    <div class="row"><button class="btn primary" data-act="practiceDone">I wrote my sentence</button>
      ${a.sentence || mine ? '<button class="btn" data-act="useInDiary">Use it in today\'s diary →</button>' : ''}</div>
  </section>`;
}
/* 🔒 private / 🌏 community diaries (012_private_diaries_and_world.sql). Before 012 runs, none of this shows. */
const VIS = {
  public:  { icon:'🌏', name:'Community', ko:'커뮤니티 공개', desc:'Other learners can read it, like it and learn from it.' },
  private: { icon:'🔒', name:'Only me & teacher', ko:'나만 보기', desc:'Only you and the teacher (and helpers who correct) can read it.' }
};
const hasVisibility = () => !!st.me && 'diary_private' in st.me;
function diaryVis(){ return ui.diaryVis || (st.me && st.me.diary_private ? 'private' : 'public'); }
function visPicker(){
  if(!hasVisibility()) return '';
  const cur = diaryVis();
  return `<div class="vis-pick" role="radiogroup" aria-label="Who can read this diary?">
    <span class="eyebrow">Who can read it? · 공개 범위</span>
    <div class="vis-options">${['public', 'private'].map(k => `<button type="button" class="vis-opt${cur === k ? ' on' : ''}" role="radio" aria-checked="${cur === k}" data-act="pickVis" data-v="${k}">
      <span class="vis-ico" aria-hidden="true">${VIS[k].icon}</span><span><b>${VIS[k].name}</b> <span class="muted small">${VIS[k].ko}</span><br><span class="small muted">${VIS[k].desc}</span></span></button>`).join('')}</div>
    <p class="small muted">Either way, the teacher corrects it and it grows your coffee tree. You can change this later.</p>
  </div>`;
}
function visChip(d){
  if(!hasVisibility() || !d.visibility) return '';
  return d.visibility === 'private' ? '<span class="chip vis-chip private" title="Only the writer and the teacher can read this">🔒 Private</span>' : '';
}
// on your own diary: a small switch between private and community
function visSwitch(d){
  if(!hasVisibility() || !d.visibility || d.author_id !== st.me.id) return '';
  const next = d.visibility === 'private' ? 'public' : 'private';
  return `<div class="vis-switch"><span class="small">${VIS[d.visibility].icon} <b>${VIS[d.visibility].name}</b></span>
    <button class="linkish small" data-act="setVis" data-v="${next}" data-id="${d.id}">${next === 'private' ? '🔒 Make it private' : '🌏 Share with the community'}</button></div>`;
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
      <p class="diff">${diffWords(d.body, c.body)}</p>${c.note ? `<p class="note">${esc(c.note)}</p>` : ''}</div>`).join('') || '<p class="small muted">The teacher will correct it soon.</p>';
    if(!mine && canCorrect()){                     // only the teacher and the helpers the teacher picked
      const tid = 'sug-' + d.id;
      body += ui.suggestFor === d.id
        ? `<div class="field"><label for="${tid}">Your corrected version</label><textarea id="${tid}" class="ko-input" rows="3">${esc(d.body)}</textarea></div>
           ${Hangul.panel(tid)}
           <div class="field"><label for="sugn-${d.id}">Short note (optional)</label><input type="text" id="sugn-${d.id}" maxlength="500" placeholder="Why did you change it?"></div>
           <div class="row"><button class="btn primary small" data-act="sendSuggest" data-v="${d.id}">Send correction</button><button class="btn small" data-act="cancelSuggest">Cancel</button></div>`
        : `<button class="btn small" data-act="suggest" data-v="${d.id}">${isAdmin() ? 'Correct as the teacher' : 'Correct this diary'}</button>`;
    }
  }
  return `<article class="diary${d.visibility === 'private' ? ' is-private' : ''}">
    <div class="row between"><span class="small"><b>${esc(d.author ? d.author.display_name : '')}</b> <span class="muted">· ${esc(d.author ? d.author.country : '')} · ${esc(shortDate(d.local_date))}</span> ${visChip(d)}</span>${status}</div>
    ${d.prompt ? `<span class="small muted">주제: ${esc(d.prompt)}</span>` : ''}
    <p class="text">${esc(d.body)}</p>
    ${mine ? visSwitch(d) : ''}
    <div class="row between"><button class="linkish small" data-act="toggleDiary" data-v="${d.id}">${open ? 'Hide details' : 'See corrections'}</button>
      <span class="row">${!mine ? (st.myReports.has(d.id) ? '<span class="small muted">Reported</span>' : `<button class="btn small" data-act="report" data-v="${d.id}">Report</button>`) : ''}
      <button class="btn small" data-act="like" data-v="${d.id}" aria-pressed="${st.myLikes.has(d.id)}" aria-label="Like">${st.myLikes.has(d.id) ? '♥' : '♡'} ${d.like_count}</button></span></div>
    ${body}</article>`;
}
function sDiary(){
  const t = todayStr(), p = ui.diaryPrompt || todayPrompt().ko;
  const mineToday = st.diaries.find(d => d.author_id === st.me.id && d.local_date === t);
  let list = st.diaries;
  if(ui.feedTab === 'pending' && !canCorrect()) ui.feedTab = 'all';   // 'Needs correction' is only for the teacher and helpers
  if(ui.feedTab === 'pending') list = list.filter(d => !d.corrections.length && d.author_id !== st.me.id);
  if(ui.feedTab === 'mine') list = list.filter(d => d.author_id === st.me.id);
  const promptOpts = Array.from(new Set([p, ...activePrompts(st.prompts).map(x => x.ko)]));
  return `
  <h1>Korean diary <span class="ko-sub">한국어 일기</span></h1>
  ${mineToday ? `<section class="card done-card">
    <div class="row between"><span class="eyebrow">Today's diary · 오늘의 일기</span><span class="chip good">Written · 작성 완료</span></div>
    ${mineToday.prompt ? `<span class="small muted">주제: ${esc(mineToday.prompt)}</span>` : ''}
    <p class="text" style="font-size:17px">${esc(mineToday.body)}</p>
    ${visSwitch(mineToday)}
    <p class="small">You can post one diary a day. Your next diary opens in <b data-clock="next">${fmtDur(msToMidnight(st.me.timezone))}</b> (midnight in ${esc(st.me.timezone)}).</p>
    <div class="row">${canCorrect() ? `<button class="btn primary" data-act="feed" data-v="pending">Correct someone else's diary</button>` : `<button class="btn primary" data-act="feed" data-v="all">Read other learners' diaries</button>`}</div>
  </section>` : !isMember() && freeLeft() <= 0 ? paywallCard() : `<section class="card">
    <div class="row between"><span class="eyebrow">Write · 쓰기</span>${!isMember()
      ? `<span class="chip streak">Free diary ${st.plan.used + 1} of ${st.plan.free_limit}</span>`
      : '<span class="chip streak">One diary a day · counts for your streak</span>'}</div>
    <div class="dtopic">
      <span class="eyebrow">Today's topic · 오늘의 주제</span>
      <p class="dtopic-ko" id="dTopicKo">${esc(p)}</p>
      <p class="dtopic-en" id="dTopicEn">${esc(promptEn(p))}</p>
      <div class="dtopic-change"><label class="small muted" for="dPrompt">Change topic</label>
        <select id="dPrompt" data-change="dPrompt">${promptOpts.map(x => `<option value="${esc(x)}" ${x === p ? 'selected' : ''}>${esc(x)}${promptEn(x) ? ` — ${esc(promptEn(x))}` : ''}</option>`).join('')}</select></div>
    </div>
    ${needsLand() ? `<div class="land-first"><span>🌱 <b>First, choose your land.</b> Your coffee tree gets a spot with your name on the ${esc(myCountry())} farm, and this diary waters it.</span>
      <button class="btn small" data-act="pickLand">Choose my spot</button></div>` : ''}
    ${todayWriting() ? `<p class="wx-hint">Try today's expression: <b>${esc(todayWriting().pattern)}</b> <span class="muted">(${esc(todayWriting().meaning)})</span></p>` : ''}
    ${diaryGuide('dText')}
    <div class="field"><label for="dText">Write about your day in Korean: what you did and how you felt. 3–6 sentences. Mistakes are welcome.</label>
      <textarea id="dText" class="genkoji ko-input" maxlength="2000" placeholder="오늘은 ... 그래서 기분이 ..."></textarea></div>
    ${Hangul.panel('dText')}
    ${visPicker()}
    <div class="row"><button class="btn primary" data-act="postDiary">Post today's diary</button><span class="small muted">You can post once a day. The teacher (or a helper the teacher picked) corrects it.</span></div>
  </section>`}
  <div class="row" aria-label="Diary feed">
    ${[['all','Latest'], ...(canCorrect() ? [['pending','Needs correction']] : []), ['mine','My diaries']].map(([k, l]) => `<button class="btn small ${ui.feedTab === k ? 'primary' : ''}" data-act="feed" data-v="${k}">${l}</button>`).join('')}
    <button class="btn small" data-act="reload">Refresh</button>
    <button class="btn small" data-act="go" data-v="journal">📒 My journal &amp; mistake notebook</button>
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
        <div><p class="ko-line">${esc(l.ko)}</p>${ui.showEn && l.en ? `<p class="small muted">${esc(l.en)}</p>` : ''}</div></div>`).join('')}</div></section>` : ''}
    ${v.expressions.length ? `<section class="card"><h2>Key expressions <span class="ko-sub">핵심 표현 ${v.expressions.length}개</span></h2>
      <div>${v.expressions.map(e => `<div class="expr expr-text"><div><p class="ko-mid">${esc(e.ko)}</p><p class="small muted">${esc(e.en)}${e.rom ? ` · <span class="rom">${esc(e.rom)}</span>` : ''}</p></div></div>`).join('')}</div></section>` : ''}
    ${v.expressions.length > 1 ? `<section class="card"><div class="row between"><h2>Quick quiz <span class="ko-sub">퀴즈</span></h2>
      <button class="btn small" data-act="vStart">${qz ? 'Restart' : 'Start quiz'}</button></div>${quiz}</section>` : ''}`;
  }
  return `<h1>Practice by video <span class="ko-sub">영상별 표현 연습</span></h1>
  <div class="grid4">${visibleVideos().map(x => { const yid = videoYtId(x); return `<button class="vcard" data-act="openVideo" data-v="${x.id}">
    ${yid ? `<img class="vimg" src="https://i.ytimg.com/vi/${esc(yid)}/mqdefault.jpg" alt="" loading="lazy">` : `<span class="vthumb">${esc(CATS[x.category])}</span>`}
    <span class="vbody"><b>${esc(x.title)}</b><span class="small muted">${esc(CAT_EN[x.category])} · ${x.expressions.length} expressions</span></span></button>`; }).join('') || '<p class="muted">No videos yet.</p>'}</div>`;
}
/* ---------- My coffee tree ----------
   +1 leaf for each diary day. Every 7 days in a row without a diary drops one leaf.
   At 100 leaves the coffee is harvested: the beans go onto the coffee shelf and a new season starts. */
function diaryDays(){ return new Set((st.myDiaries || []).map(d => d.local_date)).size; }
function wroteOn(ds){ return (st.myDiaries || []).some(d => d.local_date === ds); }
function treeSim(){ return window.CoffeeTree ? CoffeeTree.simulate((st.myDiaries || []).map(d => d.local_date), todayStr()) : null; }
function treeThirsty(sim = treeSim()){ return !!sim && diaryDays() > 0 && !sim.wroteToday && !sim.wroteYesterday; }
function fmtDay(ds){ return new Date(ds + 'T00:00:00Z').toLocaleDateString('en-US', { month:'short', day:'numeric', year:'numeric', timeZone:'UTC' }); }
function treeCard(){
  const sim = treeSim(); if(!sim) return '';
  const p = sim.points, inf = CoffeeTree.info(p), thirsty = treeThirsty(sim), today = sim.wroteToday;
  const toHarvest = CoffeeTree.MAX - p;
  let status;
  if(today) status = '<p class="tree-note good">Watered today ✓ See you tomorrow.</p>';
  else if(sim.lostSinceLast) status = `<p class="tree-note bad">Your tree dropped <b>${sim.lostSinceLast} ${sim.lostSinceLast === 1 ? 'leaf' : 'leaves'}</b> while you were away. Write today to start growing again.</p>`;
  else if(thirsty) status = `<p class="tree-note thirsty">Your tree is thirsty. ${sim.daysToLoss === 1
      ? "It's been almost a week. Write today, or it drops a leaf tonight."
      : `Write a diary within ${sim.daysToLoss} days to keep every leaf.`}</p>`;
  else status = `<p class="tree-note">${diaryDays() ? (CoffeeTree.trees(sim.season) > 1 ? "Water your trees: one diary waters them all." : "Water your tree: write today's diary.") : 'Plant your coffee bean: write your first diary.'}</p>`;
  const n = CoffeeTree.trees(sim.season);
  const art = n > 1
    ? `<div class="tree-row" style="--n:${n}">${Array.from({ length:n }, (_, i) => CoffeeTree.svg(p, { thirsty, fallen:i ? 0 : sim.lostSinceLast, sway:true })).join('')}</div>`
    : CoffeeTree.svg(p, { thirsty, fallen:sim.lostSinceLast, sway:true });
  return `<section class="card tree-card">
    <div class="tree-art">${art}</div>
    <div class="tree-info">
      <div class="row between"><span class="eyebrow">${n > 1 ? `My ${n} coffee trees · 나의 커피나무 ${n}그루` : 'My coffee tree · 나의 커피나무'}</span>
        <span class="row">${sim.harvests.length ? `<span class="chip streak">☕ ${sim.harvests.length} harvest${sim.harvests.length > 1 ? 's' : ''}</span>` : ''}<span class="chip">Season ${sim.season}</span></span></div>
      <h2 class="tree-stage">${esc(inf.stage.name)} <span class="ko-sub">${esc(inf.stage.ko)}</span></h2>
      <p class="tree-days"><b>${p}</b> / ${CoffeeTree.MAX} leaves · ${toHarvest} more to harvest${n > 1 ? ` · harvest = <b>${CoffeeTree.beansFor(sim.season)} beans</b>` : ''}</p>
      <div class="tree-bar" role="progressbar" aria-label="Progress to harvest" aria-valuemin="0" aria-valuemax="${CoffeeTree.MAX}" aria-valuenow="${p}"><span style="width:${Math.max(3, p)}%"></span></div>
      ${inf.next && inf.next.min < CoffeeTree.MAX ? `<p class="small muted">${inf.toNext} more until <b>${esc(inf.next.name)}</b>${(() => { const m = nextMilestone(sim);
        return m ? ` · <span class="bean-hint">☕ +${m.beans * n} bean${m.beans * n > 1 ? 's' : ''} at ${m.at} leaves</span>` : ''; })()}</p>` : ''}
      ${status}
      <p class="small muted tree-rule">+1 leaf per diary · a whole week without a diary drops 1 leaf · <b>Harvest at 100:</b> your own diary book 📖 + coffee beans + one more tree next season</p>
      <div class="row">${today ? '' : `<button class="btn primary" data-act="go" data-v="diary">${diaryDays() ? (n > 1 ? 'Water them with a diary' : 'Water it with a diary') : 'Plant my coffee bean'}</button>`}
        <button class="btn" data-act="openBook" data-v="${sim.season}">📖 My diary book${diaryDays() ? ` · ${seasonDiaries(sim, sim.season).length}p` : ''}</button>
        <button class="btn" data-act="go" data-v="farm">🏡 My farm</button></div>
    </div>
    <details class="lv-details"${ui.levelsOpen ? ' open' : ''}>
      <summary data-act="toggleLevels">See all growth levels · 성장 단계 보기</summary>
      ${levelsTimeline(p, { unit:'leaves' })}
    </details>
  </section>`;
}
/* Full-screen moment after a new diary: water drops fall, new leaves pop out; a new stage or a harvest is celebrated. */
function showTreeGrowth(before, after){
  if(!window.CoffeeTree || !before || !after) return;
  const harvested = after.harvests.length > before.harvests.length;
  const fromP = before.points, toP = harvested ? CoffeeTree.MAX : after.points;
  const b = CoffeeTree.info(fromP), a = CoffeeTree.info(toP), up = harvested || a.index > b.index;
  const el = document.createElement('div');
  el.className = 'grow-overlay';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', harvested ? 'Coffee harvest' : 'Your coffee tree grew');
  const title = harvested ? `Harvest time! <span class="hl">☕ Season ${before.season}</span>`
    : up ? `Your tree${CoffeeTree.trees(after.season) > 1 ? 's' : ''} reached<br><span class="hl">${esc(a.stage.name)}</span>!`
    : before.lostSinceLast ? 'Welcome back! Your tree is growing again.' : 'Your coffee tree grew!';
  const seeds = CoffeeTree.trees(after.season), beans = CoffeeTree.beansFor(before.season);
  // growth milestones reached with this diary (7, 14, 30, 50, 75 leaves) give coffee beans
  const gotBeans = (after.milestones || []).slice((before.milestones || []).length).reduce((s, m) => s + CoffeeTree.milestoneBeans(m), 0);
  const sub = harvested
    ? `You harvested <b>${beans} coffee beans</b> to decorate your farm, and your own <b>Korean diary book</b> is ready. Your harvest also gave you <b>${seeds} seeds</b>: Season ${after.season} grows ${seeds} trees from the same diaries.`
    : `${toP === 30 ? 'The first coffee blossoms are out. ' : toP === 50 ? 'Your first green coffee cherries! Each one holds two coffee beans. ' : toP === 75 ? 'Your coffee cherries are turning red. ' : ''}${CoffeeTree.MAX - toP} more leaves to harvest.`;
  el.innerHTML = `<div class="grow-card${up ? ' stage-up' : ''}${harvested ? ' harvest' : ''}">
    <div class="grow-art">${CoffeeTree.svg(fromP, { fallen:before.lostSinceLast })}
      <div class="drops" aria-hidden="true">${Array.from({ length:9 }, (_, i) => `<i style="--x:${30 + (i * 37) % 40}%;--d:${(i * 0.11).toFixed(2)}s"></i>`).join('')}</div>
      ${up ? `<div class="sparkles" aria-hidden="true">${Array.from({ length:12 }, (_, i) => `<i style="--a:${i * 30}deg;--d:${(1.2 + (i % 4) * 0.08).toFixed(2)}s"></i>`).join('')}</div>` : ''}
    </div>
    <span class="eyebrow">${toP} / ${CoffeeTree.MAX} leaves · 오늘도 물을 줬어요</span>
    <h2>${title}</h2>
    <p class="muted">${sub}</p>
    ${!harvested && gotBeans ? `<p class="grow-beans">☕ <b>+${gotBeans} coffee bean${gotBeans > 1 ? 's' : ''}</b> for your farm!</p>` : ''}
    ${harvested ? `<div class="row grow-actions"><button class="btn cta" type="button" data-close data-to="farm">Plant my ${seeds} seeds 🌱</button>
      <button class="btn" type="button" data-close data-to="book">Open my diary book 📖</button></div>`
      : `<div class="row grow-actions"><button class="btn cta" type="button" data-close>Keep going</button>
      <button class="btn" type="button" data-close data-to="book">See today's page 📖</button></div>`}
  </div>`;
  document.body.appendChild(el);
  const close = to => { el.classList.add('closing'); setTimeout(() => el.remove(), 250); document.removeEventListener('keydown', onKey);
    if(to === 'book'){   // the diary book opens on the page this diary just became (or on the cover after a harvest)
      ui.studentView = 'book'; ui.bookSeason = harvested ? before.season : after.season; fbState('app').page = null;
      render(); window.scrollTo(0, 0);
    } else if(harvested){
      ui.studentView = 'farm'; ui.farmPlanted = after.season;   // the farm shows the new seeds going in
      render(); window.scrollTo(0, 0);
    } else rerenderKeep(); };
  const onKey = e => { if(e.key === 'Escape') close(); };
  el.addEventListener('click', e => { const b = e.target.closest('[data-close]'); if(e.target === el || b) close(b && b.dataset.to); });
  document.addEventListener('keydown', onKey);
  setTimeout(() => el.querySelector('[data-close]').focus(), 50);
  setTimeout(() => {                                   // after the water falls, the tree grows
    const art = el.querySelector('.grow-art svg'); if(!art) return;
    art.outerHTML = CoffeeTree.svg(toP, { prevPoints:fromP });
    el.querySelector('.grow-art').classList.add('grown');
  }, reducedMotion() ? 0 : 1100);
}
/* The whole journey in one row: coffee bean → … → harvest. `current` (leaves) marks "You are here". */
function levelsTimeline(current = null, o = {}){
  if(!window.CoffeeTree) return '';
  const here = current == null ? -1 : CoffeeTree.info(current).index;
  const unit = o.unit || 'day';
  return `<ol class="levels${o.dark ? ' dark' : ''}">${CoffeeTree.STAGES.map((s, i) => `<li class="lv${i <= here ? ' reached' : ''}${i === here ? ' here' : ''}${s.min === CoffeeTree.MAX ? ' goal' : ''}">
      <div class="lv-art">${CoffeeTree.svg(s.min, o.wood ? { wood:o.wood } : {})}</div>
      <span class="lv-day">${s.min === 0 ? 'Start' : unit === 'day' ? `Day ${s.min}` : `${s.min} leaves`}</span>
      <b>${esc(s.name)}</b><span class="lv-ko">${esc(s.ko)}</span>
      ${s.min === CoffeeTree.MAX ? `<span class="lv-bean">+${CoffeeTree.BEANS_PER_TREE} ☕ · 📖 book</span>`
        : CoffeeTree.MILESTONE_BEANS[s.min] ? `<span class="lv-bean">+${CoffeeTree.MILESTONE_BEANS[s.min]} ☕</span>` : ''}
      ${i === here ? '<span class="chip good">You are here</span>' : ''}
    </li>`).join('')}</ol>`;
}
/* Landing: a real flip book a visitor can turn. The diaries are a made-up example learner, never real ones. */
const LP_BOOK = [
  { local_date:'2026-12-01', prompt:'자기소개를 해 보세요.', body:'저는 한국어를 공부해요. 한국어 정말 어려워요. 하지만 재미있어요.',
    fix:{ role:'teacher', body:'저는 한국어를 공부해요. 한국어가 정말 어려워요. 하지만 재미있어요.', note:'The subject takes 이/가: 한국어가. Great first diary!' } },
  { local_date:'2026-12-02', prompt:'오늘 어디에 갔어요?', body:'오늘 카페에 갔어요. 아이스 아메리카노 마셨어요. 날씨가 추운데 차가운 커피를 좋아해요.',
    fix:{ role:'teacher', body:'오늘 카페에 갔어요. 아이스 아메리카노를 마셨어요. 날씨가 추운데도 차가운 커피를 좋아해요.', note:'“Even though it’s cold” = 추운데도.' } },
  { local_date:'2026-12-03', prompt:'', body:'친구를 만났어요. 우리는 회를 먹고 같이 산책했어요. 정말 행복했어요.',
    fix:{ role:'teacher', body:'친구를 만났어요. 우리는 회를 먹고 같이 산책했어요. 정말 행복했어요.', note:'Perfect! 완벽해요 👏' } },
  { local_date:'2026-12-04', prompt:'가을 하면 뭐가 생각나요?', body:'나뭇잎을 밟으면 바스락바스락 소리가 나요. 가을이 정말 좋아요.', fix:null }
];
function lpBookDemo(){
  if(!window.CoffeeTree) return '';
  const n = LP_BOOK.length;
  const pages = [
    fbCover('Mina', n, 1, `${fmtDay(LP_BOOK[0].local_date)} – writing now`),
    ...LP_BOOK.map((d, i) => fbDiaryPage(d, i + 1, d.fix)),
    `<div class="fb-page fb-diary fb-blank">
      <div class="fb-head"><span class="fb-day">Day ${n + 1}</span><span class="fb-date">today</span></div>
      <div class="fb-body fb-waiting"><p>Your book starts with your very first diary.</p>
        <button class="btn primary" data-act="lpTrialGo">✏️ Write my page 1</button></div>
      <span class="fb-num">${n + 1}</span></div>`
  ];
  FB_VIEWS.lp = lpBookDemo;
  return fbView('lp', pages, { start:0, label:(i, last) => i === 0 ? 'Cover' : i === last ? 'Your turn' : `Day ${i}`,
    aria:"An example learner's Korean diary book", hint:'Tap a page or swipe to turn it. This is an example book; real diaries are never shown here.' });
}

/* ---------- Coffee World: the globe and every country's coffee farm ----------
   world_farms()  (supabase/013_country_farms.sql): per country, how many trees are planted and how big they are. No names.
   country_farm() (signed-in members only): the trees planted in one country, with their planters' display names.
   Planting is each learner's own choice, so only people who planted a tree show up on a farm. */
async function loadWorld(force){
  if(!sb) return;
  if(!force && st.world && Date.now() - (st.worldAt || 0) < 5 * 60e3) return;
  try{ st.world = await q(sb.rpc('world_farms')); }
  catch(e){ console.warn('world_farms unavailable: run supabase/013_country_farms.sql', e); }
  await loadMyPlot();
  st.worldAt = Date.now();
}
// st.myPlot: my spot on my country's farm · null = no tree planted yet · undefined = farms not set up (013) or not loaded
async function loadMyPlot(){
  if(!sb || !st.me) return;
  try{ st.myPlot = await q(sb.from('farm_plots').select('country, x, y').eq('user_id', st.me.id).maybeSingle()); }catch(e){ st.myPlot = undefined; }
}
const needsLand = () => st.myPlot === null && !!myCountry();

/* "Choose your land": before the first diary is posted, the learner picks a spot on their country's farm.
   Opens over the page (what they typed stays as it is); after planting, the diary they were posting goes out. */
async function openPlantModal(){
  closePlantModal();
  const el = document.createElement('div');
  el.className = 'plant-overlay';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Choose your land');
  el.innerHTML = `<div class="plant-card"><div class="plant-body"><p class="loading">Walking over to the ${esc(myCountry())} farm…</p></div></div>`;
  document.body.appendChild(el);
  el.addEventListener('click', e => { if(e.target === el || e.target.closest('[data-close-plant]')){ ui.postAfterPlant = false; closePlantModal(); } });
  await loadCountryFarm(myCountry(), true);
  redrawPlantModal();
}
function closePlantModal(){ const el = document.querySelector('.plant-overlay'); if(el) el.remove(); }
function redrawPlantModal(){
  const body = document.querySelector('.plant-overlay .plant-body'); if(!body) return;
  const name = myCountry(), f = st.farms && st.farms[name];
  if(!f || f.error || !f.data){ body.innerHTML = `<p class="muted">The farm can't be opened right now.</p><button class="btn" data-close-plant>Close</button>`; return; }
  const trees = f.data.trees || [];
  body.innerHTML = `
    <span class="eyebrow">Step 1 of 2 · 땅 고르기</span>
    <h2 class="plant-title">Choose your land on the ${esc(name)} farm 🌱</h2>
    <p class="muted">Tap a free spot <span class="plus">+</span>. Your coffee tree grows there with your name on it, and every diary you write waters it.${ui.postAfterPlant ? ' Your diary is posted right after.' : ''}</p>
    <div class="land-wrap plant-land">${CountryLand.svg({ country:name, trees, hour:countryHour(name), planting:true, sel:null })}</div>
    <div class="row between"><span class="small muted">${trees.length ? `${num(trees.length)} neighbour${trees.length === 1 ? '' : 's'} already growing here.` : 'You are the very first! Pick any spot you like.'} You can move your tree later.</span>
      <button class="btn" data-close-plant>Not now</button></div>`;
  const w = body.querySelector('.land-wrap'); if(w && w.scrollWidth > w.clientWidth) w.scrollLeft = (w.scrollWidth - w.clientWidth) / 2;
}
async function loadCountryFarm(name, force){
  if(!sb || !st.me || !name) return;
  st.farms = st.farms || {};
  const c = st.farms[name];
  if(!force && c && (c.loading || (c.data && Date.now() - c.at < 60e3))) return;
  st.farms[name] = Object.assign({}, c, { loading:true });
  try{ st.farms[name] = { data:await q(sb.rpc('country_farm', { p_country:name })), at:Date.now() }; }
  catch(e){ console.warn('country_farm unavailable', e); st.farms[name] = { error:true, at:Date.now() }; }
}
const worldCountry = (name, w = st.world) => (w && name && w.countries.find(c => c.country === name)) || null;
const myCountry = () => (st.me && st.me.country && st.me.country !== 'Other' ? st.me.country : '');
const num = n => Number(n || 0).toLocaleString('en-US');
function countryTz(name){ const z = window.Places && (Places.TIME_ZONES || []).find(r => r[0] === name); return z ? z[2] : null; }
function countryHour(name){
  const tz = countryTz(name);
  if(tz){ try{ const h = +tzParts(tz).hour; if(!isNaN(h)) return h % 24; }catch(e){} }
  const p = window.CountryGeo && CountryGeo.pos(name);
  return ((new Date().getUTCHours() + Math.round((p ? p[0] : 0) / 15)) % 24 + 24) % 24;
}
function countryClock(name){
  const tz = countryTz(name);
  try{ if(tz) return new Date().toLocaleTimeString('en-US', { hour:'numeric', minute:'2-digit', timeZone:tz }); }catch(e){}
  return '';
}
const TOD_EN = { dawn:'🌅 morning', day:'☀️ daytime', dusk:'🌇 evening', night:'🌙 night' };

/* The globes keep living between redraws: each screen leaves an empty slot, and the same globe moves into it. */
const GLOBES = {};
const globeSlot = key => `<div class="globe-slot" data-globe="${key}"></div>`;
function globeOpts(key){
  const w = st.world, app = key === 'world';
  return { countries: w ? w.countries : [], mine: myCountry(), compact: !app,
    selected: (app ? ui.worldSel : ui.lpWorldSel) || '', onSelect: name => showCountry(key, name) };
}
function mountGlobes(){
  if(!window.CoffeeGlobe) return;
  document.querySelectorAll('.globe-slot[data-globe]').forEach(slot => {
    const key = slot.dataset.globe;
    const g = GLOBES[key] || (GLOBES[key] = CoffeeGlobe.create(globeOpts(key)));
    g.update(globeOpts(key));
    slot.appendChild(g.el); g.wake();
  });
}
// pick a country: the globe turns to it, the side panel shows it, and (in the app) its farm opens below
function showCountry(key, name, fly){
  if(key === 'world'){ ui.worldSel = name; ui.landSel = null; ui.farmMove = false; } else ui.lpWorldSel = name;
  const g = GLOBES[key];
  if(g){ g.update({ selected:name }); if(fly) g.flyTo(name); }
  const p = document.getElementById(key === 'world' ? 'worldPanel' : 'lpWorldPanel');
  if(p) p.innerHTML = worldPanel(name, key);
  if(key === 'world'){ redrawFarm(); loadCountryFarm(name).then(redrawFarm); }
  else { redrawLpFarm(); loadPublicFarm(name).then(redrawLpFarm); }
}
/* Landing: visitors walk around any country's farm. Trees and their sizes only, never names (country_farm_public, 014). */
async function loadPublicFarm(name){
  if(!sb || !name) return;
  st.pubFarms = st.pubFarms || {};
  const c = st.pubFarms[name];
  if(c && (c.loading || (c.data && Date.now() - c.at < 60e3))) return;
  st.pubFarms[name] = { loading:true };
  try{ st.pubFarms[name] = { data:await q(sb.rpc('country_farm_public', { p_country:name })), at:Date.now() }; }
  catch(e){ console.warn('country_farm_public unavailable: run supabase/014_fixed_country_and_public_farms.sql', e); st.pubFarms[name] = { error:true, at:Date.now() }; }
}
function lpFarm(){
  const name = ui.lpWorldSel; if(!name) return '';
  const f = st.pubFarms && st.pubFarms[name];
  if(!f) loadPublicFarm(name).then(redrawLpFarm);   // first visit: fetch it, then draw again (only once)
  const trees = f && f.data ? f.data.trees || [] : [];
  const lv = CountryLand.level(trees.length), clock = countryClock(name);
  const all = Places.COUNTRIES_ALL.filter(c => Places.countryTz(c));
  return `<div class="lp-farm-head">
      <h3>🏡 ${esc(name)} coffee farm</h3>
      <span class="row">${clock ? `<span class="chip">🕐 ${esc(clock)} there</span>` : ''}<span class="chip streak">${num(trees.length)} tree${trees.length === 1 ? '' : 's'} · Lv ${lv.n}</span>
        <select class="lp-farm-select" data-change="lpFarmPick" aria-label="Visit another country's farm">${all.map(c => `<option${c === name ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></span>
    </div>
    <div class="land-wrap">${CountryLand.svg({ country:name, trees:trees.map(t => Object.assign({ name:'' }, t)), hour:countryHour(name), planting:false, sel:null })}</div>
    <p class="small muted">${trees.length ? `Every tree here belongs to a learner in ${esc(name)} and grows one leaf with every Korean diary. Names show once you join.`
      : `No tree here yet. <b>Be the first coffee grower in ${esc(name)}!</b>`} <button class="linkish" data-act="lpTrialGo">Plant my tree →</button></p>`;
}
function redrawLpFarm(){
  const el = document.getElementById('lpFarm'); if(!el) return;
  el.innerHTML = lpFarm();
  const w = el.querySelector('.land-wrap'); if(w && w.scrollWidth > w.clientWidth) w.scrollLeft = (w.scrollWidth - w.clientWidth) / 2;
}
function redrawFarm(){ const el = document.getElementById('worldFarm'); if(el){ el.innerHTML = farmSection(ui.worldSel); centerLand(); } }
// on a narrow screen the field scrolls sideways: start in the middle, where most trees are
function centerLand(){ const w = document.querySelector('.land-wrap'); if(w && w.scrollWidth > w.clientWidth) w.scrollLeft = (w.scrollWidth - w.clientWidth) / 2; }
function refreshGlobes(){ Object.keys(GLOBES).forEach(k => GLOBES[k].update(globeOpts(k))); }
function worldTotals(w){
  const W = w.world;
  return `<div class="world-totals">
    <div><b>${num(W.countries)}</b><span>countries</span></div>
    <div><b>${num(W.trees)}</b><span>coffee trees planted</span></div>
    <div><b>${num(W.learners)}</b><span>learners</span></div>
    <div><b>${num(W.watered)}</b><span>trees watered today 💧</span></div>
  </div>`;
}
function worldPanel(name, key = 'world'){
  if(!st.world || !name) return '<p class="wp-empty">Tap a country on the globe to visit its coffee farm.</p>';
  const c = worldCountry(name), mine = name === myCountry(), clock = countryClock(name);
  const tod = window.CoffeeFarm ? CoffeeFarm.timeOf(countryHour(name)) : 'day';
  const head = `<div class="wp-head"><h3 class="wp-name">${esc(name)}</h3>${mine ? '<span class="chip">Your country</span>' : ''}</div>
    <p class="wp-clock">${clock ? `${esc(clock)} there · ` : ''}${TOD_EN[tod]}</p>`;
  const body = !c || !c.trees
    ? `<p>🌱 No coffee tree planted here yet.${c && c.learners ? ` ${num(c.learners)} learner${c.learners === 1 ? '' : 's'} here write${c.learners === 1 ? 's' : ''} Korean diaries.` : ''}</p>`
    : `<div class="wp-tree">${CoffeeTree.svg(c.avg_leaves || 0, { ground:true })}<span><b>${num(c.trees)}</b> coffee tree${c.trees === 1 ? '' : 's'}<br>${c.avg_leaves} leaves on average${c.harvests ? `<br>☕ ${num(c.harvests)} harvest${c.harvests === 1 ? '' : 's'}` : ''}</span></div>
       ${c.watering ? '<p class="wp-water">💧 Someone here watered their tree in the last 24 hours.</p>' : ''}`;
  const cta = key === 'world'
    ? `<button class="btn primary small" data-act="worldVisit">${mine && st.myPlot === null ? '🌱 Plant my tree here ↓' : `Visit the ${esc(name)} farm ↓`}</button>`
    : '<p class="small muted">Its farm is open below ↓ Join to plant your own named tree.</p>';
  return head + body + cta;
}
function sWorld(){
  const w = st.world;
  if(!w) return `<h1>Coffee World <span class="ko-sub">커피 월드</span></h1>
    <section class="card"><p class="muted">${st.worldAt ? 'Coffee World is opening soon.' + (isAdmin() ? ' (관리자: supabase/013_country_farms.sql을 실행하세요.)' : '') : 'Loading the world…'}</p></section>`;
  const mine = myCountry();
  if(ui.worldSel == null) ui.worldSel = mine || ((w.countries.slice().sort((a, b) => b.trees - a.trees)[0]) || {}).country || '';
  if(ui.worldSel && !(st.farms && st.farms[ui.worldSel])) loadCountryFarm(ui.worldSel).then(redrawFarm);
  return `
  <div class="row between"><h1>Coffee World <span class="ko-sub">커피 월드</span></h1>
    <span class="chip">🌳 ${num(w.world.trees)} trees growing in ${num(w.world.countries)} countries</span></div>
  <section class="card world-hero">
    <div class="world-stage">
      ${globeSlot('world')}
      <div class="globe-ctrl">
        <button class="globe-btn" data-act="worldZoom" data-v="1" aria-label="Zoom in">+</button>
        <button class="globe-btn" data-act="worldZoom" data-v="-1" aria-label="Zoom out">−</button>
        ${mine && window.CountryGeo && CountryGeo.pos(mine) ? `<button class="globe-btn wide" data-act="worldPick" data-v="${esc(mine)}">📍 My country</button>` : ''}
      </div>
      <p class="globe-help">Drag to spin · tap a country to visit its farm</p>
    </div>
    <div class="world-side">
      ${worldTotals(w)}
      <div id="worldPanel" class="world-panel">${worldPanel(ui.worldSel)}</div>
    </div>
  </section>
  <div id="worldFarm">${farmSection(ui.worldSel)}</div>`;
}
/* One country's farm: the field, my tree (plant / move / take out), and everyone growing a tree there. */
function farmSection(name){
  if(!name) return '';
  const f = st.farms && st.farms[name], mine = name === myCountry();
  if(!f || (!f.data && !f.error)) return `<section class="card farm-sec"><p class="loading">Walking over to the ${esc(name)} farm…</p></section>`;
  if(f.error) return `<section class="card farm-sec"><p class="muted">This farm can't be opened right now.${isAdmin() ? ' (관리자: supabase/013_country_farms.sql을 실행하세요.)' : ''}</p></section>`;
  const d = f.data, trees = d.trees || [], lv = CountryLand.level(trees.length);
  const meIdx = trees.findIndex(t => t.mine), planted = meIdx >= 0, planting = mine && (!planted || !!ui.farmMove);
  const sel = ui.landSel != null && trees[ui.landSel] ? ui.landSel : (planted && !planting ? meIdx : null);
  const clock = countryClock(name);
  const banner = !mine
    ? `<div class="farm-banner visit"><span>👋 You're visiting <b>${esc(name)}</b>. Say hi with a diary, and they'll see the farms grow together.</span>${myCountry() ? `<button class="btn small" data-act="worldPick" data-v="${esc(myCountry())}">🏡 My country's farm</button>` : ''}</div>`
    : !planted
    ? `<div class="farm-banner plant"><span>🌱 <b>Plant your coffee tree on the ${esc(name)} farm.</b> Tap any free spot <span class="plus">+</span>. Your name goes on it, and every diary you write makes it grow.</span></div>`
    : ui.farmMove
    ? `<div class="farm-banner plant"><span>Tap a free spot <span class="plus">+</span> to move your tree there.</span><button class="btn small" data-act="farmMove">Cancel</button></div>`
    : `<div class="farm-banner mine"><span>🌳 <b>Your tree is growing here</b> · ${trees[meIdx].points} leaves</span>
        <span class="row"><button class="btn small" data-act="worldInvite">✉️ Invite a friend to plant next to you</button><button class="btn small" data-act="farmMove">Move my tree</button></span></div>`;
  return `<section class="card farm-sec" id="farmSec">
    <div class="row between farm-head"><h2>${esc(name)} coffee farm <span class="ko-sub">커피 농장</span></h2>
      <span class="row">${clock ? `<span class="chip">🕐 ${esc(clock)} there</span>` : ''}<span class="chip streak">Lv ${lv.n} · ${esc(lv.name)}</span></span></div>
    ${banner}
    <div class="land-wrap">${CountryLand.svg({ country:name, trees, hour:countryHour(name), planting, sel })}</div>
    <p class="small muted land-level">${lv.next ? `🌱 <b>${lv.nextAt - trees.length}</b> more tree${lv.nextAt - trees.length === 1 ? '' : 's'} and this farm grows into a <b>${esc(lv.next)}</b>.` : 'This farm has grown into a whole coffee village. ☕'}
      ${num(trees.length)} of ${num(d.learners)} learner${d.learners === 1 ? '' : 's'} here planted a tree.</p>
    <div class="grid2 farm-info">${landTreeCard(trees, sel)}${growersList(trees, sel, name)}</div>
  </section>`;
}
function landTreeCard(trees, sel){
  const t = sel != null ? trees[sel] : null;
  if(!t) return `<div class="land-card empty"><p class="muted">Tap a tree on the farm to see how it's growing.</p></div>`;
  const inf = CoffeeTree.info(t.points);
  return `<div class="land-card">
    <div class="land-card-art">${CoffeeTree.svg(t.points, { ground:true, sway:true })}</div>
    <div class="land-card-text">
      <div class="row"><b class="land-card-name">${esc(t.name)}</b>${t.mine ? '<span class="chip streak">You</span>' : ''}${t.teacher ? '<span class="chip teacher">Teacher · 선생님</span>' : ''}</div>
      <p class="land-card-stage">${esc(inf.stage.name)} <span class="ko-sub">${esc(inf.stage.ko)}</span></p>
      <div class="tree-bar" aria-hidden="true"><span style="width:${Math.max(3, t.points)}%"></span></div>
      <p class="small">${t.points} / ${CoffeeTree.MAX} leaves${t.season > 1 ? ` · Season ${t.season} · ☕ ${t.season - 1} harvest${t.season > 2 ? 's' : ''}` : ''}</p>
      <p class="small"><b>+${t.week}</b> diar${t.week === 1 ? 'y' : 'ies'} in the last 7 days${t.watered ? ' · 💧 watered today' : ''}</p>
      <p class="small muted">Planted ${esc(fmtDay(String(t.planted_at).slice(0, 10)))}</p>
    </div></div>`;
}
function growersList(trees, sel, name){
  if(!trees.length) return `<div class="growers empty"><p class="muted">No one has planted a tree in ${esc(name)} yet.${name === myCountry() ? ' Be the first! 🌱' : ''}</p></div>`;
  const order = trees.map((t, i) => [t, i]).sort((a, b) => (b[0].mine - a[0].mine) || (b[0].season - a[0].season) || (b[0].points - a[0].points) || a[0].name.localeCompare(b[0].name));
  return `<div class="growers"><span class="eyebrow">Growing in ${esc(name)} · ${num(trees.length)}</span>
    <ul class="grower-list">${order.map(([t, i]) => `<li><button class="grower${i === sel ? ' on' : ''}${t.mine ? ' mine' : ''}" data-act="landTree" data-v="${i}">
      <span class="grower-art">${CoffeeTree.svg(t.points, { ground:true })}</span>
      <span class="grower-name">${esc(t.name)}${t.mine ? ' <span class="chip streak">You</span>' : ''}${t.teacher ? ' <span class="chip teacher">선생님</span>' : ''}</span>
      <span class="grower-bar" aria-hidden="true"><span style="width:${Math.max(3, t.points)}%"></span></span>
      <span class="grower-num">${t.points}🍃${t.week ? ` <small>+${t.week}</small>` : ''}${t.watered ? ' 💧' : ''}</span></button></li>`).join('')}</ul>
    <p class="small muted">🍃 leaves this season · <small>+N</small> diaries in the last 7 days</p></div>`;
}
// Home: one line about my country's farm
function worldTeaser(){
  const w = st.world; if(!w) return '';
  const mine = myCountry(), c = worldCountry(mine);
  const msg = !mine ? 'Choose your country on the Me page, then plant your coffee tree on its farm.'
    : st.myPlot === null ? `<b>Plant your named coffee tree</b> on the ${esc(mine)} farm 🌱`
    : c && c.trees ? `The ${esc(mine)} farm has <b>${num(c.trees)} coffee tree${c.trees === 1 ? '' : 's'}</b>${st.myPlot ? ', and one of them is yours' : ''}.${c.watering ? ' 💧 Watered today.' : ''}`
    : `Visit the ${esc(mine)} coffee farm.`;
  return `<button class="card world-teaser" data-act="go" data-v="world">
    <span class="wt-globe" aria-hidden="true">🌍</span>
    <span class="wt-text"><span class="eyebrow">Coffee World · 커피 월드</span><span>${msg}</span></span>
    <span class="wt-go">${st.myPlot === null && mine ? 'Plant it →' : 'See the globe →'}</span></button>`;
}
// Landing: the same globe for visitors (counts only, no names)
function lpWorld(){
  const w = st.world, W = w && w.world;
  // a visitor first sees the farm of the country their device is in (or the biggest farm)
  if(ui.lpWorldSel == null) ui.lpWorldSel = Places.countryOfTz(detectTz()) || ((w && w.countries.slice().sort((a, b) => b.trees - a.trees)[0]) || {}).country || 'South Korea';
  return `<div class="lp-world">
    <div class="lp-world-globe">${globeSlot('lp')}<p class="globe-help">Drag to spin · tap a country</p></div>
    <div class="lp-world-side">
      ${W && W.trees >= 5 ? worldTotals(w)
        : `<div class="lp-world-first"><b>🌱 The first coffee trees are being planted.</b><span>Every country has its own coffee farm. Plant a tree with your name on it and grow it with a diary a day.</span></div>`}
      <div id="lpWorldPanel" class="world-panel">${worldPanel(ui.lpWorldSel, 'lp')}</div>
      <button class="btn cta" data-act="lpTrialGo">Plant my coffee tree →</button>
      <p class="small muted">The globe only counts trees per country. Your diaries stay yours: 🔒 keep one between you and the teacher, or 🌏 share it.</p>
    </div>
  </div>`;
}
function updateLpWorld(){ const el = document.getElementById('lpWorld'); if(el){ el.innerHTML = lpWorld(); mountGlobes(); redrawLpFarm(); } }
/* Landing: what a harvest turns into — your own diary book and a farm that keeps growing. */
function harvestRewardStrip(){
  if(!window.CoffeeFarm || !window.CoffeeTree) return '';
  const demo = CoffeeFarm.scene({ trees:2, points:62, name:'Mina', items:{ 0:'lantern', 1:'bench', 2:'pavilion', 4:'flowers', 5:'sign', 7:'fence' } });
  return `<div class="lp-reward">
    <div class="lp-reward-farm" aria-hidden="true">${demo}</div>
    <div class="lp-reward-text">
      <span class="lp-kicker">Harvest reward · 수확 보상</span>
      <p class="lp-reward-big">Every harvest = <span class="hl">your own Korean diary book</span> and a farm that keeps growing.</p>
      <ul class="lp-reward-list">
        <li><b>📖 Your 100-day book.</b> All your diaries and corrections in one PDF to keep.</li>
        <li><b>🌱 More trees.</b> Season 2 grows 2 trees, then 3… The same diaries, a bigger harvest.</li>
        <li><b>🏡 Your farm.</b> Spend your coffee beans on a lantern, a pond, a little café…</li>
      </ul>
    </div>
  </div>`;
}

/* ---------- My farm: trees for this season + decorations bought with harvested coffee beans ---------- */
async function loadFarm(){
  try{ st.farm = await q(sb.from('farm_items').select('slot, item').eq('user_id', st.me.id)); }
  catch(e){ console.warn('farm_items unavailable', e); st.farm = null; }   // 009_farm.sql not run yet
}
const farmCost = key => ((window.CoffeeFarm && CoffeeFarm.byKey[key]) || {}).cost || 0;
function farmItems(){ return Object.fromEntries((st.farm || []).map(r => [r.slot, r.item])); }
function farmBeans(sim){ return Math.max(0, CoffeeTree.beansEarned(sim) - (st.farm || []).reduce((s, r) => s + farmCost(r.item), 0)); }
const FARM_TIME = { dawn:'🌅 Morning', day:'☀️ Daytime', dusk:'🌇 Evening', night:'🌙 Night' };
// The next growth milestone this season that still gives beans: { at, beans } (beans per tree), or null.
function nextMilestone(sim){
  const got = new Set(sim.milestones.filter(m => m.season === sim.season).map(m => m.at));
  const at = Object.keys(CoffeeTree.MILESTONE_BEANS).map(Number).sort((a, b) => a - b).find(k => k > sim.points && !got.has(k));
  return at ? { at, beans:CoffeeTree.MILESTONE_BEANS[at] } : null;
}
function bookShelf(sim){
  const hs = sim ? sim.harvests : [];
  return `<section class="card" id="coffeeShelf">
    <div class="row between"><h2>My diary books <span class="ko-sub">나의 일기 책</span></h2><span class="chip streak">📖 ${hs.length}</span></div>
    <p class="small muted">Every diary becomes a page of this season's book. Flip through it any time. At harvest it's finished, and you can save it as a PDF.</p>
    <div class="shelf">${hs.map((d, i) => `<button class="bag book-bag" data-act="openBook" data-v="${i + 1}">
        <span class="book-mini"><b>나의 한국어<br>100일</b><small>Season ${i + 1}</small></span><span class="small muted">${esc(fmtDay(d))}</span></button>`).join('')}
      ${sim ? `<button class="bag book-bag" data-act="openBook" data-v="${sim.season}">
        <span class="book-mini writing"><b>나의 한국어<br>일기</b><small>Season ${sim.season} ✏️</small></span>
        <span class="small muted">${seasonDiaries(sim, sim.season).length} pages · writing now</span></button>` : ''}</div>
  </section>`;
}
function sFarm(){
  const sim = treeSim(); if(!sim || !window.CoffeeFarm) return '<p class="loading">Loading…</p>';
  const n = CoffeeTree.trees(sim.season), beans = farmBeans(sim), items = farmItems(), edit = !!ui.farmEdit;
  const sel = edit && ui.farmSlot != null ? ui.farmSlot : null;
  const planted = ui.farmPlanted === sim.season; ui.farmPlanted = null;
  const hour = +tzParts(st.me.timezone || detectTz()).hour, next = nextMilestone(sim);
  let panel = '';
  if(edit){
    if(st.farm === null) panel = `<div class="alert warn"><span>Farm decorations are opening soon.${isAdmin() ? ' (관리자: supabase/009_farm.sql을 실행하세요.)' : ''}</span></div>`;
    else {
      const cur = sel != null ? items[sel] : null, back = cur ? farmCost(cur) : 0;
      panel = `<div class="farm-panel">
        <div class="farm-spots" role="group" aria-label="Spots on your farm">${CoffeeFarm.SLOTS.map((s, i) => `<button class="chip-btn" data-act="farmSlot" data-v="${i}" aria-pressed="${sel === i}">
          ${i + 1}. ${items[i] ? esc(CoffeeFarm.byKey[items[i]] ? CoffeeFarm.byKey[items[i]].name : items[i]) : 'empty'}</button>`).join('')}</div>
        ${sel == null ? '<p class="small muted">Tap a spot on your farm, or pick one above.</p>' : `
        <div class="row between"><b>Spot ${sel + 1}${cur ? ` · ${esc(CoffeeFarm.byKey[cur] ? CoffeeFarm.byKey[cur].name : cur)}` : ' is empty'}</b>
          ${cur ? `<button class="btn small" data-act="farmRemove" data-v="${sel}">Put it away${back ? ` (+${back} beans back)` : ''}</button>` : ''}</div>
        <div class="farm-shop">${CoffeeFarm.ITEMS.map(it => { const ok = it.key !== cur && it.cost <= beans + back;
          return `<button class="farm-item-btn" data-act="farmPlace" data-v="${it.key}" ${ok ? '' : 'disabled'} aria-label="${esc(it.name)}, ${it.cost ? it.cost + ' beans' : 'free'}">
            ${CoffeeFarm.itemIcon(it.key)}<b>${esc(it.name)}</b><span class="small muted">${esc(it.ko)}</span>
            <span class="chip ${it.cost ? 'streak' : 'good'}">${it.key === cur ? 'Placed' : it.cost ? '☕ ' + it.cost : 'Free'}</span></button>`; }).join('')}</div>`}
        ${!sim.harvests.length ? `<p class="small muted">Your tree gives coffee beans as it grows: at 7, 14, 30, 50 and 75 leaves, and the most at harvest. The farm sign is free, so put it up now!</p>` : ''}
      </div>`;
    }
  }
  const rows = Array.from({ length:CoffeeTree.MAX_TREES }, (_, i) => i + 1).map(k => `<tr class="${k === Math.min(sim.season, CoffeeTree.MAX_TREES) ? 'here' : ''}">
      <td>Season ${k}${k === CoffeeTree.MAX_TREES ? '+' : ''}</td><td>${'🌳'.repeat(CoffeeTree.trees(k))}</td><td><b>${CoffeeTree.seasonBeans(k)}</b> beans</td></tr>`).join('');
  return `<div class="row between"><h1>My coffee farm <span class="ko-sub">나의 커피 농장</span></h1><span class="chip streak farm-beans">☕ ${beans} coffee beans</span></div>
  ${planted ? `<div class="alert good"><span>🌱 <b>You planted ${n} coffee beans.</b> Season ${sim.season} has begun. Every diary now waters all ${n} trees.</span></div>` : ''}
  <section class="card farm-card">
    <div class="farm-scene${edit ? ' editing' : ''}">${CoffeeFarm.scene({ trees:n, points:sim.points, thirsty:treeThirsty(sim), fallen:sim.lostSinceLast, items, name:st.me.display_name, edit, sel, sway:!edit, hour })}
      <div class="farm-mascot" id="farmMascot" data-tod="${CoffeeFarm.timeOf(hour)}" data-growth="${(sim.points / CoffeeTree.MAX).toFixed(2)}"
        data-thirsty="${treeThirsty(sim) ? 1 : 0}"${planted ? ' data-event="planted"' : ''}></div>
      <span class="farm-time">${FARM_TIME[CoffeeFarm.timeOf(hour)]} on your farm</span></div>
    <div class="row between farm-bar">
      <span><span class="chip">Season ${sim.season}</span> <b>${n} tree${n > 1 ? 's' : ''}</b> · ${sim.points} / ${CoffeeTree.MAX} leaves${next ? ` · next: <b>+${next.beans * n} beans</b> at ${next.at} leaves` : ''} · harvest = <b>${CoffeeTree.beansFor(sim.season)} beans</b></span>
      <button class="btn ${edit ? 'primary' : ''}" data-act="farmEdit">${edit ? 'Done' : '🎨 Decorate my farm'}</button>
    </div>
    ${panel}
  </section>
  <div class="grid2">
    <section class="card">
      <h2>How your farm grows <span class="ko-sub">수확할수록 커지는 농장</span></h2>
      <p class="small muted">Every harvest gives you seeds. Next season you plant one more tree, and all of them grow from the same diaries. Same effort, a bigger harvest.</p>
      <p class="small muted">Beans along the way: <b>7</b> leaves +1 · <b>14</b> +1 · <b>30</b> +2 · <b>50</b> +3 · <b>75</b> +3 · <b>harvest</b> +10, all × the trees growing.</p>
      <table class="farm-table"><thead><tr><th>Season</th><th>Trees</th><th>Beans per season</th></tr></thead><tbody>${rows}</tbody></table>
    </section>
    ${bookShelf(sim)}
  </div>`;
}

/* ---------- The harvest book: one season's diaries and corrections, laid out to print or save as a PDF ---------- */
function seasonDiaries(sim, k){
  const hs = sim.harvests, start = k > 1 ? hs[k - 2] : '', end = hs[k - 1] || '9999-12-31';
  return (st.myDiaries || []).filter(d => d.local_date > start && d.local_date <= end).sort((a, b) => a.local_date.localeCompare(b.local_date));
}
/* ---------- My diary book ----------
   The book exists from the very first diary: every diary is one page, and the learner flips through it like a
   real diary (two pages side by side on a wide screen, one page on a phone). At harvest the season's book is
   finished and the printable layout below (Save as PDF) opens. */
const BOOK_WIDE = '(min-width: 820px)';
function bookWide(){ return window.matchMedia(BOOK_WIDE).matches; }
function fbCover(name, points, season, range){
  return `<div class="fb-page fb-cover">
    <span class="fb-cover-season">Season ${season} · coffeetalking</span>
    <div class="fb-cover-tree">${CoffeeTree.svg(points)}</div>
    <h2 class="fb-cover-title">나의 한국어 일기</h2>
    <p class="fb-cover-sub">My Korean Diary</p>
    <p class="fb-cover-author">${esc(name)}</p>
    ${range ? `<p class="fb-cover-range">${esc(range)}</p>` : ''}
  </div>`;
}
// c: the correction to show (the learner's book picks it; the landing demo passes its own)
function fbDiaryPage(d, n, c = chosenCorrection(d)){
  return `<div class="fb-page fb-diary">
    <div class="fb-head"><span class="fb-day">Day ${n}</span><span class="fb-date">${esc(fmtDay(d.local_date))} · ${WD[weekday(d.local_date)]}</span></div>
    ${d.prompt ? `<p class="fb-prompt">주제 · ${esc(d.prompt)}</p>` : ''}
    <div class="fb-body"><p class="fb-text">${c ? diffWords(d.body, c.body) : esc(d.body)}</p>
      ${c && c.note ? `<p class="fb-note">${esc(c.note)}</p>` : ''}</div>
    ${c ? `<span class="fb-stamp${c.role === 'teacher' ? ' teacher' : ''}">${c.role === 'teacher' ? '선생님 첨삭 ✓' : '첨삭 ✓'}</span>`
        : '<span class="fb-stamp wait">Waiting for correction</span>'}
    <span class="fb-num">${n}</span>
  </div>`;
}
function flipBook(sim, k, ds, done){
  const name = st.me.display_name, today = sim.wroteToday, next = ds.length + 1;
  const cover = fbCover(name, done ? CoffeeTree.MAX : sim.points, k,
    ds.length ? `${fmtDay(ds[0].local_date)} – ${done ? fmtDay(ds[ds.length - 1].local_date) : 'writing now'}` : '');
  const tail = done
    ? `<div class="fb-page fb-end"><h2 class="fb-end-title">The End · 끝</h2>
        <p>${ds.length} diaries. Every sentence in this book is one you built yourself.</p>
        <button class="btn primary" data-act="printBook">📄 Save as PDF</button></div>`
    : `<div class="fb-page fb-diary fb-blank">
        <div class="fb-head"><span class="fb-day">Day ${next}</span><span class="fb-date">${today ? 'tomorrow' : 'today'}</span></div>
        <div class="fb-body fb-waiting">
          <p>${today ? 'See you tomorrow. Your next page is waiting here.' : ds.length ? "Today's page is still empty." : 'Your book starts with your very first diary.'}</p>
          ${today ? '' : `<button class="btn primary" data-act="go" data-v="diary">✏️ Write ${ds.length ? "today's page" : 'page 1'}</button>`}
        </div>
        <span class="fb-num">${next}</span></div>`;
  const pages = [cover, ...ds.map((d, i) => fbDiaryPage(d, i + 1)), tail];
  FB_VIEWS.app = () => flipBook(sim, k, ds, done);
  return fbView('app', pages, {
    // a finished book opens on its cover, the book being written on its newest page
    start: done ? 0 : ds.length,
    label: (i, lastAt) => i === 0 ? 'Cover' : i === lastAt ? (done ? 'The end' : `Day ${next}`) : `Day ${i}`,
    aria: `My Korean diary, Season ${k}`,
    hint: 'Tap a page, swipe, or use the ← → keys to turn the page.'
  });
}
/* One flip book on screen. key: 'app' (the learner's book) or 'lp' (the landing page demo).
   Turning a page redraws only this book (FB_VIEWS[key]), so the page around it never jumps. */
const FB_VIEWS = {};
function fbState(key){ const all = ui.fb || (ui.fb = {}); return all[key] || (all[key] = { page:null }); }
function fbView(key, pages, o){
  const s = fbState(key), wide = bookWide(), lastAt = pages.length - 1;
  let at = s.page == null ? (o.start || 0) : s.page;
  at = Math.max(0, Math.min(lastAt, at));
  if(wide) at -= at % 2;
  s.page = at; s.lastAt = lastAt;
  const sheet = (i, side) => {
    const go = side === 'left' ? 'prev' : 'next';
    return i <= lastAt ? `<div class="fb-sheet fb-${side}" data-act="bookFlip" data-v="${go}">${pages[i]}</div>`
      : `<div class="fb-sheet fb-${side} fb-backcover" aria-hidden="true"></div>`;
  };
  // The page turn: a leaf with the old page on its front and the new page on its back swings over the spine.
  // "under" keeps the old page visible on the half the leaf hasn't covered yet.
  const dir = s.dir, from = s.from; s.dir = null;
  const face = i => i == null || i < 0 ? '' : i > lastAt ? '<div class="fb-page fb-backcover"></div>' : pages[i];
  let turn = '';
  if(dir && from != null && from !== at && !reducedMotion()){
    const leaf = (cls, front, back) => `<div class="fb-leaf ${cls}" aria-hidden="true"><div class="fb-face">${front}</div><div class="fb-face back">${back}</div></div>`;
    const under = (cls, html) => `<div class="fb-under ${cls}" aria-hidden="true">${html}</div>`;
    if(wide) turn = dir === 'next'
      ? under('fb-under-l', face(from)) + leaf('fb-leaf-r', face(from + 1), face(at))
      : under('fb-under-r', face(from + 1)) + leaf('fb-leaf-l', face(from), face(at + 1));
    else turn = dir === 'next'
      ? leaf('fb-leaf-s fwd', face(from), '')
      : under('fb-under-s', face(from)) + leaf('fb-leaf-s back-in', face(at), '');
  }
  const shown = wide ? [at, at + 1] : [at];
  const label = shown.filter(i => i <= lastAt).map(i => o.label(i, lastAt)).join(' – ');
  const canPrev = at > 0, canNext = at + (wide ? 2 : 1) <= lastAt;
  return `<div class="flipbook${wide ? ' wide' : ''}" id="fb-${key}" data-book="${key}" aria-roledescription="book" aria-label="${esc(o.aria)}">
    <div class="fb-spread" aria-live="polite">${wide ? sheet(at, 'left') + sheet(at + 1, 'right') : sheet(at, 'single')}${turn}</div>
    <div class="fb-nav">
      <button class="btn small" data-act="bookFlip" data-v="first" ${canPrev ? '' : 'disabled'} aria-label="Cover">⏮</button>
      <button class="btn" data-act="bookFlip" data-v="prev" ${canPrev ? '' : 'disabled'}>‹ Prev</button>
      <span class="fb-label">${label}</span>
      <button class="btn" data-act="bookFlip" data-v="next" ${canNext ? '' : 'disabled'}>Next ›</button>
      <button class="btn small" data-act="bookFlip" data-v="last" ${canNext ? '' : 'disabled'} aria-label="Newest page">⏭</button>
    </div>
    <p class="small muted fb-hint">${esc(o.hint)}</p>
  </div>`;
}
// Turn a book's page: prev / next / first / last. Returns false when there is nowhere to go.
function fbTurn(key, v){
  const s = fbState(key), step = bookWide() ? 2 : 1, at = s.page || 0;
  const to = v === 'first' ? 0 : v === 'last' ? 1e6 : v === 'prev' ? at - step : at + step;
  if(to < 0 || (v === 'prev' && at === 0) || (v === 'next' && to > (s.lastAt ?? 1e6)) || (v === 'first' && at === 0)) return false;
  s.dir = to < at ? 'prev' : 'next'; s.from = at; s.page = to;
  const el = document.getElementById('fb-' + key), make = FB_VIEWS[key];
  if(el && make) el.outerHTML = make();
  return true;
}
function sBook(){
  const sim = treeSim(); if(!sim) return '<p class="loading">Loading…</p>';
  const k = Math.min(sim.season, Math.max(1, ui.bookSeason || sim.season));
  const done = k <= sim.harvests.length, preview = !done && isAdmin();
  const ds = seasonDiaries(sim, k);
  const seasons = Array.from({ length:sim.season }, (_, i) => i + 1);
  const pdf = done || preview
    ? '<button class="btn primary" data-act="printBook">📄 Save as PDF</button>'
    : `<span class="chip">🔒 PDF at harvest · ${CoffeeTree.MAX - sim.points} leaves to go</span>`;
  return `<div class="book-toolbar no-print">
    <div class="row between"><button class="btn" data-act="go" data-v="farm">← My farm</button>${pdf}</div>
    <div class="row between"><h1>My diary book <span class="ko-sub">나의 일기 책</span></h1>
      ${seasons.length > 1 ? `<span class="row">${seasons.map(s => `<button class="btn small ${s === k ? 'primary' : ''}" data-act="openBook" data-v="${s}">Season ${s}${s <= sim.harvests.length ? ' ✓' : ''}</button>`).join('')}</span>` : ''}</div>
    <p class="small muted">${done ? `Season ${k} is finished: ${ds.length} pages. In the print window, choose <b>Save as PDF</b>. On a phone: Share → Print → Save as PDF.`
      : `Every diary you write becomes a page. <b>${ds.length}</b> page${ds.length === 1 ? '' : 's'} so far. At harvest (100 leaves) your book is finished and you can save it as a PDF.`}</p>
    ${preview && ds.length ? '<div class="alert warn"><span>관리자 미리보기: 아직 수확 전인 시즌도 PDF로 저장해 볼 수 있어요. 학생에게는 수확 후에 열려요.</span></div>' : ''}
  </div>
  <div class="no-print">${flipBook(sim, k, ds, done)}</div>
  ${(done || preview) && ds.length ? `<div class="book-print">${bookPrint(k, ds)}</div>` : ''}`;
}
/* The printable book (Save as PDF): cover, a letter, every diary with its correction, the mistake notebook. */
function bookPrint(k, ds){
  const name = st.me.display_name, first = ds[0], last = ds[ds.length - 1];
  const len = d => d.body.replace(/\s/g, '').length;
  const chars = ds.reduce((s, d) => s + len(d), 0), corrected = ds.filter(d => chosenCorrection(d)).length;
  const mk = myMistakes(ds), nextTrees = CoffeeTree.trees(k + 1);
  const entry = (d, i) => { const c = chosenCorrection(d); return `<article class="book-entry">
      <div class="book-entry-head"><span class="book-day">Day ${i + 1}</span><span>${esc(fmtDay(d.local_date))} · ${WD[weekday(d.local_date)]}</span></div>
      ${d.prompt ? `<p class="book-prompt">주제 · ${esc(d.prompt)}</p>` : ''}
      <p class="book-text">${esc(d.body)}</p>
      ${c ? `<div class="book-fix"><span class="book-fix-label">${c.role === 'teacher' ? 'Teacher’s correction · 선생님 첨삭' : 'Correction · 첨삭'}</span>
        <p class="diff">${diffWords(d.body, c.body)}</p>${c.note ? `<p class="note">${esc(c.note)}</p>` : ''}</div>` : ''}
    </article>`; };
  return `<div class="book">
    <section class="book-sheet book-cover">
      <span class="book-season">Season ${k} · coffeetalking</span>
      <div class="book-tree">${CoffeeTree.svg(100)}</div>
      <h1 class="book-title">나의 한국어 100일</h1>
      <p class="book-sub">My 100 Days of Korean</p>
      <p class="book-author">${esc(name)}</p>
      <p class="book-range">${esc(fmtDay(first.local_date))} – ${esc(fmtDay(last.local_date))}</p>
    </section>
    <section class="book-sheet">
      <h2 class="book-h">To ${esc(name)} · ${esc(name)}님께</h2>
      <p>Congratulations! You wrote <b>${ds.length} diaries</b> in Korean and grew a coffee tree all the way to harvest. Every sentence in this book is one you built yourself.</p>
      <p>처음 쓴 일기와 마지막 일기를 비교해 보세요. 그동안 정말 많이 늘었어요. 이 책은 당신이 직접 쓴 첫 한국어 책이에요.</p>
      <p class="book-sign">— coffeetalking 선생님</p>
      <div class="book-stats">
        <div><b>${ds.length}</b><span>diaries</span></div><div><b>${chars.toLocaleString('en-US')}</b><span>Korean letters</span></div>
        <div><b>${corrected}</b><span>corrected</span></div><div><b>${mk.length}</b><span>lessons</span></div>
      </div>
      <h3 class="book-h3">Day 1 → Day ${ds.length}</h3>
      <div class="book-compare">
        <div><span>Day 1 · ${esc(fmtDay(first.local_date))}</span><p>${esc(first.body)}</p></div>
        <div><span>Day ${ds.length} · ${esc(fmtDay(last.local_date))}</span><p>${esc(last.body)}</p></div>
      </div>
    </section>
    <section class="book-sheet book-diaries">
      <h2 class="book-h">My diaries · 나의 일기</h2>
      ${ds.map(entry).join('')}
    </section>
    ${mk.length ? `<section class="book-sheet">
      <h2 class="book-h">My mistake notebook · 실수 노트</h2>
      <p class="small muted">The fixes from this season, the ones you got most often first.</p>
      <div class="book-mk">${mk.slice(0, 40).map(m => `<div><span class="mk-from">${m.from ? esc(m.from) : '(nothing)'}</span> → <span class="mk-to">${m.to ? esc(m.to) : '(remove)'}</span>${m.count > 1 ? ` <b>×${m.count}</b>` : ''}</div>`).join('')}</div>
    </section>` : ''}
    <section class="book-sheet book-end">
      <div class="book-seeds">${Array.from({ length:nextTrees }, () => CoffeeTree.svg(2, { ground:true })).join('')}</div>
      <h2 class="book-h">To be continued…</h2>
      <p>Season ${k + 1}: ${nextTrees} seeds planted. 다음 시즌에도 같이 써요!</p>
    </section>
  </div>`;
}

/* ---------- My Korean journal: the learner's own diaries turned into stats, a mistake notebook and a timeline ---------- */
function bestStreak(){
  const days = Object.keys(st.activity).filter(isDone).sort(); let best = 0, run = 0, prev = null;
  for(const d of days){ run = prev && addDays(prev, 1) === d ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  return best;
}
function chosenCorrection(d){
  const cs = d.corrections.filter(c => c.author_id !== st.me.id);
  return cs.find(c => c.role === 'teacher') || cs.slice().sort((a, b) => a.id - b.id)[0] || null;
}
function myMistakes(list = st.myDiaries || []){
  const map = new Map();
  for(const d of list){
    const c = chosenCorrection(d); if(!c) continue;
    for(const pr of mistakePairs(d.body, c.body)){
      const key = pr.from + '→' + pr.to;
      const e = map.get(key) || { ...pr, count:0, last:d.local_date, note:c.note, teacher:c.role === 'teacher' };
      e.count++; if(d.local_date > e.last) e.last = d.local_date;
      map.set(key, e);
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
}
function sJournal(){
  const ds = st.myDiaries || [];
  const promise = `<section class="card journal-promise">
    <b>Your journal is yours.</b> Every diary and every correction you get is saved here and grows into your own Korean textbook.
    ${inFreePeriod() ? `Even after coffeetalking becomes paid on ${freeDateLabel()}, you can always read your journal and mistake notebook.` : 'You can always read it, member or not.'}
  </section>`;
  if(!ds.length) return `<h1>My Korean journal <span class="ko-sub">나의 한국어 일기장</span></h1>${promise}
    <section class="card j-empty"><p class="ko-mid">Your journal starts with one sentence.</p>
    <p class="muted">Write today's diary. When it gets corrected, your mistakes turn into lessons here.</p>
    <div><button class="btn primary big" data-act="go" data-v="diary">Write today's diary</button></div></section>`;
  const len = d => d.body.replace(/\s/g, '').length;
  const chars = ds.reduce((s, d) => s + len(d), 0);
  const corrected = ds.filter(d => chosenCorrection(d)).length;
  const received = ds.reduce((s, d) => s + d.corrections.filter(c => c.author_id !== st.me.id).length, 0);
  const chron = ds.slice().reverse();
  let growth = '';
  if(chron.length >= 6){
    const avg = a => a.reduce((s, d) => s + len(d), 0) / a.length;
    const first = avg(chron.slice(0, 3)), last = avg(chron.slice(-3));
    const pct = first ? Math.round((last - first) / first * 100) : 0;
    const recent = chron.slice(-24), max = Math.max(...recent.map(len), 1);
    growth = `<section class="card j-growth">
      <div class="row between"><h2>Your growth <span class="ko-sub">성장 기록</span></h2>
        ${pct > 0 ? `<span class="chip good">+${pct}% longer diaries</span>` : ''}</div>
      <p class="muted">${pct > 0 ? `Your latest diaries are <b>${pct}% longer</b> than your first ones.` : 'Keep writing. Your growth shows up here as your diaries get longer.'}</p>
      <div class="j-bars" aria-label="Diary length over time">${recent.map(d => `<span style="height:${Math.max(6, Math.round(len(d) / max * 100))}%" title="${esc(shortDate(d.local_date))} · ${len(d)} characters"></span>`).join('')}</div>
      <div class="row between small muted"><span>${esc(shortDate(recent[0].local_date))}</span><span>Characters per diary</span><span>${esc(shortDate(recent[recent.length - 1].local_date))}</span></div>
    </section>`;
  }
  const mk = myMistakes();
  return `<h1>My Korean journal <span class="ko-sub">나의 한국어 일기장</span></h1>
  ${promise}
  <div class="grid4 j-stats">
    <div class="card kpi"><span class="eyebrow">Diaries</span><span class="v">${ds.length}</span><span class="small muted">written so far</span></div>
    <div class="card kpi"><span class="eyebrow">Korean letters</span><span class="v">${chars.toLocaleString('en-US')}</span><span class="small muted">you typed yourself</span></div>
    <div class="card kpi"><span class="eyebrow">Corrections</span><span class="v">${received}</span><span class="small muted">on ${corrected} diaries</span></div>
    <div class="card kpi"><span class="eyebrow">Best streak</span><span class="v">${bestStreak()}</span><span class="small muted">days in a row</span></div>
  </div>
  ${growth}
  ${window.CoffeeTree ? bookShelf(treeSim()) : ''}
  <section class="card">
    <div class="row between"><h2>Mistake notebook <span class="ko-sub">실수 노트</span></h2>${mk.length ? `<span class="chip accent">${mk.length} lessons</span>` : ''}</div>
    <p class="small muted">Made automatically from the corrections on your diaries. The mistakes you repeat are at the top.</p>
    ${mk.length ? `<div class="mk-list">${mk.slice(0, 40).map(m => `<div class="mk">
        <span class="mk-from">${m.from ? esc(m.from) : '<i>(nothing)</i>'}</span><span class="mk-arrow" aria-label="becomes">→</span><span class="mk-to">${m.to ? esc(m.to) : '<i>(remove)</i>'}</span>
        <span class="mk-meta">${m.count > 1 ? `<span class="chip streak">×${m.count}</span>` : ''}${m.teacher ? '<span class="chip teacher">Teacher</span>' : ''}<span class="small muted">${esc(shortDate(m.last))}</span></span>
      </div>`).join('')}</div>`
      : '<p class="muted">No corrections yet. When your diaries get corrected, each fix becomes a lesson here.</p>'}
  </section>
  <section class="card">
    <h2>All my diaries <span class="ko-sub">${ds.length}개</span></h2>
    <div class="j-timeline">${ds.map(d => { const c = chosenCorrection(d); return `<article class="j-entry">
      <div class="row between"><b>${esc(shortDate(d.local_date))} <span class="small muted">${WD[weekday(d.local_date)]}</span></b>
        ${c ? (c.role === 'teacher' ? '<span class="chip teacher">Teacher checked</span>' : '<span class="chip accent">Corrected</span>') : '<span class="chip warn">Waiting for correction</span>'}</div>
      ${d.prompt ? `<span class="small muted">주제: ${esc(d.prompt)}</span>` : ''}
      ${c ? `<p class="diff">${diffWords(d.body, c.body)}</p>${c.note ? `<p class="note">${esc(c.note)}</p>` : ''}` : `<p class="text">${esc(d.body)}</p>`}
    </article>`; }).join('')}</div>
  </section>`;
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
    <div class="field"><span class="label-like">Country · 나라</span>${countryLine()}<span class="small muted">Your country was set when you joined and can't be changed.</span></div></div>
    <div><button class="btn small" data-act="saveProfile">Save profile</button></div></section>
  ${'email_corrections' in st.me ? `<section class="card"><h2>Email <span class="ko-sub">이메일 알림</span></h2>
    <label class="row"><input type="checkbox" data-change="emailPref" ${st.me.email_corrections ? 'checked' : ''}>
      <span>Email me when my diary gets corrected</span></label>
    <p class="small muted">We send it to the Google account you signed in with, at most one every 10 minutes. Nothing else.</p></section>` : ''}
  <section class="card"><h2>My diaries <span class="ko-sub">최근 ${mine.length}개</span></h2>
    <div class="stack">${mine.map(diaryCard).join('') || '<p class="small muted">You have not written a diary yet.</p>'}</div></section>`;
}

/* ---------- admin views (Korean) ---------- */
function gapDays(n = 7){ const s = localDate('Asia/Seoul'), g = []; for(let i = 0; i < n; i++){ const d = addDays(s, i); if(!st.calendar[d] || !exprById(st.calendar[d])) g.push(d); } return g; }
function aDash(){
  const s = st.admin.stats || {}, feat = st.admin.diaries.filter(d => d.featured);
  const pend = st.admin.diaries.filter(d => !hasTeacher(d)).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  const k = localDate('Asia/Seoul'), rate = s.members ? Math.round(100 * s.streak7 / s.members) : 0;
  return `<div class="row between"><h1>대시보드</h1><div class="row"><span class="chip">서울 기준 ${esc(shortDate(k))} (${WD_KO[weekday(k)]})</span><button class="btn small" data-act="reload">새로고침</button></div></div>
  ${s.reported ? `<div class="alert bad"><span><b>신고된 일기 ${s.reported}개</b>가 확인을 기다리고 있어요.</span><button class="btn small" data-act="go" data-v="review">확인하기</button></div>` : ''}
  ${(() => { const n = (st.admin.orders || []).filter(o => o.status === 'requested').length;
    return n ? `<div class="alert warn"><span>☕ <b>커피 주문 ${n}건</b>이 발송을 기다리고 있어요.</span><button class="btn small" data-act="go" data-v="orders">주문 보기</button></div>` : ''; })()}
  ${(st.writing || []).length ? '' : '<div class="alert warn"><span>오늘의 표현이 아직 없어요. <b>supabase/007_writing_expressions.sql</b>을 실행하거나 콘텐츠에서 추가하세요.</span><button class="btn small" data-act="go" data-v="content">콘텐츠</button></div>'}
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
  const ws = st.writing || [], tw = todayWriting(localDate('Asia/Seoul'));
  return `<h1>콘텐츠 관리</h1>
  <section class="card">
    <div class="row between"><h2>오늘의 표현 <span class="ko-sub">${ws.length}개 · 하루에 하나씩 순서대로 돌아가요</span></h2>
      ${tw ? `<span class="chip accent">오늘(서울): ${esc(tw.pattern)}</span>` : ''}</div>
    <p class="small muted">학생은 각자 날짜 기준으로 목록을 하나씩 돌아가며 봐요. 일기에 바로 쓸 수 있는 문형(예: -고 싶어요)과 예문을 넣어 주세요.</p>
    <div class="wx-admin">${ws.map(w => `<div class="wx-row">
      <div class="grid3">
        <div class="field"><label for="wx-pattern-${w.id}">표현</label><input type="text" id="wx-pattern-${w.id}" maxlength="60" value="${esc(w.pattern)}"></div>
        <div class="field"><label for="wx-meaning-${w.id}">영어 뜻</label><input type="text" id="wx-meaning-${w.id}" maxlength="160" value="${esc(w.meaning)}"></div>
        <div class="field"><label for="wx-tip-${w.id}">팁 (선택)</label><input type="text" id="wx-tip-${w.id}" maxlength="300" value="${esc(w.tip)}"></div>
      </div>
      <div class="grid2">
        <div class="field"><label for="wx-ko-${w.id}">예문 (한국어)</label><input type="text" id="wx-ko-${w.id}" maxlength="200" value="${esc(w.example_ko)}"></div>
        <div class="field"><label for="wx-en-${w.id}">예문 (영어)</label><input type="text" id="wx-en-${w.id}" maxlength="200" value="${esc(w.example_en)}"></div>
      </div>
      <div class="row"><button class="btn small" data-act="saveWx" data-v="${w.id}">저장</button><button class="btn small danger" data-act="delWx" data-v="${w.id}">삭제</button></div>
    </div>`).join('') || `<div class="alert warn"><span>아직 표현이 없어요. 버튼 한 번으로 <b>기본 표현 ${STARTER_WX.length}개</b>(-고 싶어요, -았/었어요, 덕분에 …)를 넣을 수 있어요.</span>
      <button class="btn primary small" data-act="seedWx">기본 표현 ${STARTER_WX.length}개 넣기</button></div>`}</div>
  </section>
  <section class="card"><h2>표현 추가</h2>
    <div class="grid3">
      <div class="field"><label for="wxPattern">표현</label><input type="text" id="wxPattern" maxlength="60" placeholder="예: -고 싶어요"></div>
      <div class="field"><label for="wxMeaning">영어 뜻</label><input type="text" id="wxMeaning" maxlength="160" placeholder="I want to ~"></div>
      <div class="field"><label for="wxTip">팁 (선택)</label><input type="text" id="wxTip" maxlength="300" placeholder="가다 → 가고 싶어요"></div>
    </div>
    <div class="grid2">
      <div class="field"><label for="wxKo">예문 (한국어)</label><input type="text" id="wxKo" maxlength="200" placeholder="한국 친구와 여행을 가고 싶어요."></div>
      <div class="field"><label for="wxEn">예문 (영어)</label><input type="text" id="wxEn" maxlength="200" placeholder="I want to travel with a Korean friend."></div>
    </div>
    <div><button class="btn primary small" data-act="addWx">표현 추가</button></div>
  </section>
  <div class="grid2">
    <section class="card"><h2>일기 주제 <span class="ko-sub">매일 순서대로 돌아가요</span></h2>
      <p class="small muted">좋은 주제는 "무엇을 했는지 + 기분이 어땠는지"를 쓰게 만들어요. 물건 소개(편의점에서 산 것, K-뷰티 제품)는 일기보다 리뷰가 되기 쉬워요.</p>
      ${usingStarterPrompts(st.prompts) ? `<div class="alert warn"><span>지금 DB에는 ${st.prompts.length ? '처음 넣은 기본 주제만 있어서' : '주제가 없어서'} 학생에게는 <b>추천 일기 주제 ${DIARY_PROMPTS.length}개</b>(오늘 가장 기억에 남는 순간, 오늘 나를 웃게 한 일 …)가 보이고 있어요. DB에 저장하면 여기서 고치거나 지울 수 있어요.</span>
        <button class="btn primary small" data-act="seedPrompts">추천 주제 ${DIARY_PROMPTS.length}개로 바꾸기</button></div>` : ''}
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
      ${d.visibility === 'private' ? '<span class="chip vis-chip private" title="학생이 나만 보기로 쓴 일기라 영상 소개 후보로 고를 수 없어요">🔒 나만 보기 일기</span>'
        : `<label class="row small"><input type="checkbox" id="feat" data-change="feat" data-d="${d.id}" ${d.featured ? 'checked' : ''}> 영상 소개 후보</label>`}</div>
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
  <section class="card"><p class="small muted">첨삭은 <b>선생님(관리자)과 여기서 "첨삭 도우미"로 지정한 회원만</b> 할 수 있어요. 일반 학생은 첨삭할 수 없어요. 도우미의 첨삭에는 "Helper" 배지가 붙어요. 관리자 지정은 README의 SQL로 해요.</p>
  <div class="tablewrap"><table><thead><tr><th>이름</th><th>국가</th><th>가입일</th><th>역할</th></tr></thead><tbody>
  ${st.admin.members.map(m => `<tr><td>${esc(m.display_name)}</td><td>${esc(m.country)}</td><td class="num">${esc(m.created_at.slice(0, 10))}</td>
    <td>${m.role === 'admin' ? '<span class="chip teacher">관리자</span>' : `<select id="role-${m.id}" data-change="memberRole" data-id="${m.id}" aria-label="${esc(m.display_name)} 역할">
      ${['student', 'helper'].map(k => `<option value="${k}" ${k === m.role ? 'selected' : ''}>${roleKo[k]}</option>`).join('')}</select>`}</td></tr>`).join('')}
  </tbody></table></div></section>`;
}

/* ---------- admin: coffee orders and products (008_shop.sql) ---------- */
const ORDER_STATUS = { requested:'요청됨', paid:'결제됨', packing:'포장 중', shipped:'발송됨', delivered:'배송 완료', cancelled:'취소됨' };
const ORDER_FILTERS = [['open','처리할 주문'], ['shipped','발송됨'], ['delivered','배송 완료'], ['cancelled','취소됨'], ['all','전체']];
const CARRIERS = ['우체국 EMS', '우체국 K-Packet', '우체국 소형포장물', 'DHL', '기타'];
function shipLabel(o){
  return [o.ship_name, o.ship_line1, o.ship_line2, [o.ship_city, o.ship_region, o.ship_postal].filter(Boolean).join(', '), o.ship_country.toUpperCase(), 'Tel ' + o.ship_phone]
    .filter(Boolean).join('\n');
}
function aOrders(){
  const A = st.admin;
  if(A.orders == null || A.products == null) return `<h1>주문·상품</h1>
    <div class="alert warn"><span>쇼핑몰 테이블이 아직 없어요. Supabase SQL Editor에서 <b>supabase/008_shop.sql</b>을 실행한 뒤 새로고침하세요.</span><button class="btn small" data-act="reload">새로고침</button></div>`;
  const f = ui.orderFilter || 'open';
  const list = A.orders.filter(o => f === 'all' || (f === 'open' ? ['requested','paid','packing'].includes(o.status) : o.status === f));
  const count = k => A.orders.filter(o => k === 'all' || (k === 'open' ? ['requested','paid','packing'].includes(o.status) : o.status === k)).length;
  const orderRow = o => `<section class="card order-admin">
    <div class="row between"><b>#${o.id} · ${esc((o.order_items || []).map(i => i.name + (i.qty > 1 ? ' × ' + i.qty : '')).join(', '))}</b>
      <span class="row"><span class="chip ${o.kind === 'harvest' ? 'streak' : 'accent'}">${o.kind === 'harvest' ? '수확 보상' : '구매'}</span>
      <span class="chip ${o.status === 'cancelled' ? 'bad' : o.status === 'delivered' ? 'good' : o.status === 'requested' ? 'warn' : ''}">${ORDER_STATUS[o.status]}</span></span></div>
    <p class="small muted">${esc(o.who ? o.who.display_name : '')} · ${esc(o.who ? o.who.country : '')} · ${esc(new Date(o.created_at).toLocaleString('ko-KR', {timeZone:'Asia/Seoul', month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit'}))} 신청</p>
    <div class="grid2 order-admin-grid">
      <div class="stack">
        <pre class="ship-label">${esc(shipLabel(o))}</pre>
        ${o.note ? `<p class="small"><b>요청사항:</b> ${esc(o.note)}</p>` : ''}
        <div><button class="btn small" data-act="copyAddr" data-v="${o.id}">주소 복사</button></div>
      </div>
      <div class="stack">
        <div class="grid2">
          <div class="field"><label for="os-${o.id}">상태</label><select id="os-${o.id}">${Object.entries(ORDER_STATUS).map(([k, l]) => `<option value="${k}" ${k === o.status ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
          <div class="field"><label for="oc-${o.id}">택배사</label><select id="oc-${o.id}"><option value="">—</option>${CARRIERS.map(c => `<option ${c === o.carrier ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
        </div>
        <div class="field"><label for="ot-${o.id}">송장 번호</label><input type="text" id="ot-${o.id}" maxlength="60" value="${esc(o.tracking_no)}" placeholder="예: EE123456789KR"></div>
        <div class="field"><label for="on-${o.id}">관리자 메모 (학생에게 안 보여요)</label><input type="text" id="on-${o.id}" maxlength="500" value="${esc(o.admin_note)}"></div>
        <div class="row"><button class="btn primary small" data-act="saveOrder" data-v="${o.id}">저장</button>
          <span class="small muted">상태를 바꾸면 학생에게 알림이 가요.</span></div>
      </div>
    </div>
  </section>`;
  const P = A.products;
  const productRow = p => `<div class="wx-row">
    <div class="row between"><b>${esc(p.name)} <span class="muted small">${esc(p.name_ko)} · ${esc(p.pack)}</span></b>
      <label class="row small"><input type="checkbox" id="pa-${p.id}" ${p.active ? 'checked' : ''}> 판매대에 보이기</label></div>
    <div class="grid4">
      <div class="field"><label for="ph-${p.id}">필요한 수확 수</label><input type="number" id="ph-${p.id}" min="0" max="10" value="${p.harvest_cost}"></div>
      <div class="field"><label for="ps-${p.id}">재고 (비우면 무제한)</label><input type="number" id="ps-${p.id}" min="0" value="${p.stock ?? ''}"></div>
      <div class="field"><label for="pp-${p.id}">판매가 USD (나중에)</label><input type="number" id="pp-${p.id}" min="0" step="0.01" value="${p.price_cents == null ? '' : (p.price_cents / 100).toFixed(2)}"></div>
      <div class="field"><label for="pi-${p.id}">사진 경로 (선택)</label><input type="text" id="pi-${p.id}" maxlength="300" value="${esc(p.image_url)}" placeholder="img/shop/vanilla.jpg"></div>
    </div>
    <div class="field"><label for="pd-${p.id}">설명 (영어)</label><input type="text" id="pd-${p.id}" maxlength="600" value="${esc(p.description)}"></div>
    <div><button class="btn small" data-act="saveProduct" data-v="${p.id}">저장</button></div>
  </div>`;
  return `<div class="row between"><h1>주문·상품 <span class="ko-sub">수확 보상 커피 · 나중엔 쇼핑몰</span></h1>
    <span class="row"><a class="btn small" href="shop.html" target="_blank" rel="noopener">쇼핑몰 페이지 보기</a><button class="btn small" data-act="reload">새로고침</button></span></div>
  <div class="seg order-filter" role="group" aria-label="주문 필터">${ORDER_FILTERS.map(([k, l]) => `<button data-act="orderFilter" data-v="${k}" aria-pressed="${k === f}">${l} ${count(k)}</button>`).join('')}</div>
  ${list.length ? list.map(orderRow).join('') : '<section class="card"><p class="muted">여기에 해당하는 주문이 없어요.</p></section>'}
  <section class="card">
    <div class="row between"><h2>상품 <span class="ko-sub">${P.length}개</span></h2></div>
    <p class="small muted">수확 1번 = 커피 1박스가 기본이에요. 비용이 부담되면 "필요한 수확 수"를 2로 올리거나, 재고를 정해 두세요. 판매가는 나중에 유료 쇼핑몰을 열 때 써요(지금은 학생에게 안 보여요).
      사진은 직접 찍은 상품 사진만 쓰세요. 제조사 홈페이지 사진은 저작권이 있어요.</p>
    ${P.length ? P.map(productRow).join('') : `<div class="alert warn"><span>아직 상품이 없어요. 카누 24개입 5종(바닐라, 티라미수, 초콜릿, 더블샷, 아메리카노)을 한 번에 넣을 수 있어요.</span>
      <button class="btn primary small" data-act="seedProducts">기본 상품 5개 넣기</button></div>`}
  </section>`;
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
  toggleLevels(){ ui.levelsOpen = !ui.levelsOpen; return 'noRender'; },   // <details> opens itself; just remember it
  // today's writing expression
  async practiceDone(){
    const text = (document.getElementById('practiceText')?.value || '').trim();
    if(text.replace(/\s/g, '').length < 4) return toast('Write a short sentence first. Use the keyboard below if you need it.');
    ui.practiceText = text;
    const was = isDone(todayStr());
    await q(sb.rpc('record_sentence_practice')); await refresh('mine');
    toast(was ? 'Nice sentence! Use it in your diary too.' : `Nice! Streak +1. You're on ${streak()} days.`);
    return 'keep';
  },
  useInDiary(){
    const text = (document.getElementById('practiceText')?.value || ui.practiceText || '').trim();
    ui.practiceText = text; ui.studentView = 'diary'; render(); window.scrollTo(0, 0);
    const el = document.getElementById('dText');
    if(el && text && !el.value.includes(text)){ el.value = (el.value.trim() ? el.value.trim() + ' ' : '') + text; el.dispatchEvent(new Event('input', { bubbles:true })); }
    if(!el) toast("You've already written today's diary. Try it tomorrow!");
    return 'noRender';
  },
  // my farm and harvest books
  farmEdit(){ ui.farmEdit = !ui.farmEdit;
    if(ui.farmEdit && ui.farmSlot == null){ const it = farmItems(); const free = CoffeeFarm.SLOTS.findIndex((_, i) => !it[i]); ui.farmSlot = free < 0 ? 0 : free; }
    return 'keep'; },
  farmSlot(v){ ui.farmEdit = true; ui.farmSlot = +v; return 'keep'; },
  async farmPlace(v){
    const it = CoffeeFarm.byKey[v]; if(!it || ui.farmSlot == null) return 'noRender';
    try{ await q(sb.rpc('place_farm_item', { p_slot:ui.farmSlot, p_item:v })); }
    catch(e){ const m = (e && e.message) || '';
      if(/not_enough_beans/.test(m)) return toast("You don't have enough coffee beans yet. Keep writing!");
      if(/does not exist|schema cache/i.test(m)) return toast('Farm decorations are opening soon.');
      throw e; }
    await loadFarm(); toast(`${it.name} is on your farm!`); return 'keep';
  },
  async farmRemove(v){
    await q(sb.from('farm_items').delete().eq('user_id', st.me.id).eq('slot', +v));
    await loadFarm(); toast('Put away. Your beans are back.'); return 'keep';
  },
  openBook(v){ ui.studentView = 'book'; ui.bookSeason = +v; fbState('app').page = null; window.scrollTo(0, 0); },
  bookFlip(v, b){   // turn a book's page (the learner's book or the landing demo); only that book redraws
    const box = b.closest('[data-book]');
    fbTurn(box ? box.dataset.book : 'app', v);
    return 'noRender';
  },
  printBook(){ window.print(); return 'noRender'; },
  // admin: coffee orders and products
  orderFilter(v){ ui.orderFilter = v; },
  async copyAddr(v){
    const o = (st.admin.orders || []).find(x => x.id === +v); if(!o) return 'noRender';
    try{ await navigator.clipboard.writeText(shipLabel(o)); toast('주소를 복사했어요.'); }catch(e){ toast('복사가 안 돼요. 주소를 직접 선택해서 복사하세요.'); }
    return 'noRender';
  },
  async saveOrder(v){
    const get = p => (document.getElementById(`${p}-${v}`)?.value || '').trim();
    const row = { status:get('os'), carrier:get('oc'), tracking_no:get('ot'), admin_note:get('on') };
    if(row.status === 'shipped' && !row.tracking_no && !confirm('송장 번호 없이 "발송됨"으로 바꿀까요?')) return 'noRender';
    const rows = await q(sb.from('orders').update(row).eq('id', +v).select('id'));
    if(!rows || !rows.length) return toast('저장되지 않았어요. 관리자 계정인지 확인하세요.');
    await loadShopAdmin(); toast(`#${v} 주문을 저장했어요.`); return 'keep';
  },
  async seedProducts(){
    if(!window.ShopData) return toast('shop-data.js를 불러오지 못했어요.');
    if((st.admin.products || []).length) return toast('이미 상품이 있어요.');
    const rows = ShopData.CATALOG.map(({ slug, brand, name, name_ko, description, pack, flavor, allergens, harvest_cost, sort }) =>
      ({ slug, brand, name, name_ko, description, pack, flavor, allergens, harvest_cost, sort }));
    await q(sb.from('products').insert(rows)); await loadShopAdmin(); toast(`기본 상품 ${rows.length}개를 넣었어요.`);
  },
  async saveProduct(v){
    const get = p => (document.getElementById(`${p}-${v}`)?.value || '').trim();
    const num = s => s === '' ? null : Math.max(0, Math.round(+s));
    const img = get('pi');
    if(img && !/^(https:\/\/|img\/)/i.test(img)) return toast('사진 경로는 img/로 시작하거나 https:// 주소여야 해요.');
    const price = get('pp');
    const row = { active:document.getElementById(`pa-${v}`).checked, harvest_cost:Math.min(10, num(get('ph')) ?? 1), stock:num(get('ps')),
      price_cents: price === '' ? null : Math.round(+price * 100), image_url:img, description:get('pd') };
    await q(sb.from('products').update(row).eq('id', +v)); await loadShopAdmin(); toast('상품을 저장했어요.'); return 'keep';
  },
  // admin: writing expressions
  async seedWx(){
    if((st.writing || []).length) return toast('이미 표현이 있어요.');
    const rows = STARTER_WX.map(([pattern, meaning, example_ko, example_en, tip], i) => ({ pattern, meaning, example_ko, example_en, tip, sort:i + 1 }));
    await q(sb.from('writing_expressions').insert(rows)); await refresh('content'); toast(`기본 표현 ${rows.length}개를 넣었어요.`);
  },
  async addWx(){
    const get = id => (document.getElementById(id)?.value || '').trim();
    const row = { pattern:get('wxPattern'), meaning:get('wxMeaning'), example_ko:get('wxKo'), example_en:get('wxEn'), tip:get('wxTip'),
      sort: Math.max(0, ...(st.writing || []).map(w => w.sort)) + 1 };
    if(!row.pattern || !row.meaning || !row.example_ko) return toast('표현, 뜻, 예문(한국어)은 꼭 입력하세요.');
    await q(sb.from('writing_expressions').insert(row)); await refresh('content'); toast('표현을 추가했어요.');
  },
  async saveWx(v){
    const get = f => (document.getElementById(`wx-${f}-${v}`)?.value || '').trim();
    const row = { pattern:get('pattern'), meaning:get('meaning'), example_ko:get('ko'), example_en:get('en'), tip:get('tip') };
    if(!row.pattern || !row.meaning || !row.example_ko) return toast('표현, 뜻, 예문(한국어)은 비울 수 없어요.');
    await q(sb.from('writing_expressions').update(row).eq('id', +v)); await refresh('content'); toast('저장했어요.'); return 'keep';
  },
  async delWx(v, b){
    if(b.dataset.confirm !== '1'){ b.dataset.confirm = '1'; b.textContent = '한 번 더 누르면 삭제'; return 'noRender'; }
    if((st.writing || []).length <= 1) return toast('표현이 최소 1개는 있어야 해요.');
    await q(sb.from('writing_expressions').delete().eq('id', +v)); await refresh('content'); toast('삭제했어요.');
  },
  // Pricing buttons. Until Paddle is connected: visitors sign in first (the chosen plan is remembered), members see a notice.
  async subscribe(v){
    const plan = PLAN_IDS.includes(v) ? v : 'monthly';
    try{ localStorage.setItem('coffeetalking-plan', plan); }catch(e){}
    if(inFreePeriod()){
      try{ localStorage.removeItem('coffeetalking-plan'); }catch(e){}
      toast(`Everything is free until ${freeDateLabel()}. Enjoy!`);
      if(!st.me) await actions.google();
      return 'noRender';
    }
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
  go(v){ if(st.mode === 'student'){ ui.studentView = v; ui.video = null; } else ui.adminView = v; window.scrollTo(0, 0);
    if(v === 'world') loadWorld().then(() => { if(ui.studentView === 'world') rerenderKeep(); });   // fresh numbers at most every 5 minutes
  },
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
    // no land yet: choose a spot on the country's farm first, then this diary goes out (plantHere carries on)
    if(st.myPlot === undefined) await loadMyPlot();
    if(needsLand()){ ui.postAfterPlant = true; await openPlantModal(); return 'noRender'; }
    const was = isDone(todayStr());
    const treeBefore = treeSim();
    const row = { prompt: document.getElementById('dPrompt').value, body: text };
    if(hasVisibility()) row.visibility = diaryVis();
    const { error } = await sb.from('diaries').insert(row);
    if(error){
      if(error.code === '23505') return toast('You already posted today. Your next diary opens at midnight.');
      if(/subscription_required/.test(error.message || '')){ await loadPlan(); toast('Your free diaries are used up. Become a member to keep writing.'); return 'keep'; }
      throw error;
    }
    if(hasVisibility() && (row.visibility === 'private') !== !!st.me.diary_private){   // remember the choice for next time
      try{ st.me = await q(sb.from('profiles').update({ diary_private:row.visibility === 'private' }).eq('id', st.me.id).select().single()); }catch(e){ console.warn(e); }
    }
    ui.diaryVis = null;
    clearTrial(); ui.feedTab = 'mine'; ui.diaryPrompt = null; await refresh('feed', 'mine');
    // my tree just grew (private diaries count too): the globe and my farm show it next time they are drawn
    if(st.farms) delete st.farms[myCountry()];
    loadWorld(true).then(refreshGlobes);
    const treeAfter = treeSim();
    if(treeBefore && treeAfter && (treeAfter.points !== treeBefore.points || treeAfter.harvests.length > treeBefore.harvests.length))
      showTreeGrowth(treeBefore, treeAfter);   // watering moment: the tree grows (or is harvested) on screen
    else toast(was ? 'Posted. Corrections will show up in your notifications.' : `Posted. Streak +1. You're on ${streak()} days.`);
  },
  feed(v){ ui.feedTab = v; },
  pickVis(v){ ui.diaryVis = v; return 'keep'; },
  // Coffee World
  worldPick(v){
    const key = st.me ? 'world' : 'lp';
    showCountry(key, v, true);
    const hero = document.querySelector(key === 'world' ? '.world-hero' : '.lp-world');
    if(hero && hero.getBoundingClientRect().top < 0) hero.scrollIntoView({ behavior:reducedMotion() ? 'auto' : 'smooth', block:'start' });
    return 'noRender';
  },
  worldZoom(v){ if(GLOBES.world) GLOBES.world.zoom(+v); return 'noRender'; },
  worldVisit(){
    const el = document.getElementById('worldFarm');
    if(el) el.scrollIntoView({ behavior:reducedMotion() ? 'auto' : 'smooth', block:'start' });
    return 'noRender';
  },
  landTree(v){ ui.landSel = +v; redrawFarm(); return 'noRender'; },
  farmMove(){ ui.farmMove = !ui.farmMove; ui.landSel = null; redrawFarm(); return 'noRender'; },
  async plantHere(v){
    const [x, y] = v.split(',').map(Number), name = myCountry(), moving = !!st.myPlot;
    try{ await q(sb.rpc('plant_my_tree', { p_x:x, p_y:y })); }
    catch(e){
      if(/spot_taken/.test(e.message || '')){ toast('Someone just planted there. Pick another spot!'); await loadCountryFarm(name, true); redrawFarm(); redrawPlantModal(); return 'noRender'; }
      throw e;
    }
    ui.farmMove = false; ui.landSel = null;
    await Promise.all([loadCountryFarm(name, true), loadWorld(true)]);
    refreshGlobes(); redrawFarm(); showCountry('world', name);
    toast(moving ? '🌳 Your tree has a new spot.' : `🌱 Your coffee tree is planted on the ${name} farm! Every diary makes it grow.`);
    if(document.querySelector('.plant-overlay')){            // chosen from "Choose your land"
      closePlantModal();
      if(ui.postAfterPlant){ ui.postAfterPlant = false; return actions.postDiary(); }   // …and now the diary goes out
      rerenderKeep();
    }
    return 'noRender';
  },
  pickLand(){ ui.postAfterPlant = false; openPlantModal(); return 'noRender'; },
  async worldInvite(){
    const url = location.origin + location.pathname;
    const text = `I write a short Korean diary every day on coffeetalking and grow a coffee tree with my name on the ${myCountry() || 'my country'} farm. Come plant yours next to mine! ☕🌱`;
    if(navigator.share){ try{ await navigator.share({ title:'coffeetalking', text, url }); }catch(e){} return 'noRender'; }
    try{ await navigator.clipboard.writeText(`${text} ${url}`); toast('Invite copied. Paste it to a friend!'); }catch(e){ toast(url); }
    return 'noRender';
  },
  async setVis(v, b){
    await q(sb.rpc('set_diary_visibility', { p_diary_id:+b.dataset.id, p_visibility:v }));
    st.me.diary_private = v === 'private';
    await refresh('feed', 'mine');
    toast(v === 'private' ? '🔒 Now only you and the teacher can read it.' : '🌏 Shared with the community.');
  },
  // diary guide: put a starter or a feeling word where the cursor is
  dgInsert(v, b){
    const el = document.getElementById(b.dataset.target || 'dText'); if(!el) return 'noRender';
    const at = el.selectionStart ?? el.value.length, end = el.selectionEnd ?? at;
    let before = el.value.slice(0, at);
    const starter = DIARY_STEPS.some(s => s[2].includes(v));          // a sentence starter begins a new sentence
    // "…기뻤어요" + "왜냐하면" → "…기뻤어요. 왜냐하면": close the last sentence first
    if(starter && /[요다]\s*$/.test(before)) before = before.replace(/\s*$/, '') + '.';
    const sep = !before || /\s$/.test(before) ? '' : starter && !/[.!?]$/.test(before) ? '. ' : ' ';
    el.value = before + sep + v + el.value.slice(end);
    const pos = (before + sep + v).length; el.selectionStart = el.selectionEnd = pos;
    if(window.matchMedia && matchMedia('(pointer:fine)').matches) el.focus();
    el.dispatchEvent(new Event('input', { bubbles:true }));
    return 'noRender';
  },
  guideToggle(){ ui.guideClosed = !ui.guideClosed; return 'noRender'; },   // <details> opens and closes itself
  async seedPrompts(v, b){
    if(b.dataset.confirm !== '1'){ b.dataset.confirm = '1'; b.textContent = '한 번 더 누르면 지금 주제를 지우고 바꿔요'; return 'noRender'; }
    await q(sb.from('prompts').delete().gt('id', 0));
    await q(sb.from('prompts').insert(DIARY_PROMPTS.map((p, i) => ({ ko:p.ko, en:p.en, sort:i + 1 }))));
    await refresh('content'); toast(`일기 주제 ${DIARY_PROMPTS.length}개로 바꿨어요.`);
  },
  peekDiary(v){ ui.studentView = 'diary'; ui.feedTab = 'all'; ui.openDiary = +v; render();
    setTimeout(() => document.querySelector(`[data-act="toggleDiary"][data-v="${v}"]`)?.closest('.diary')?.scrollIntoView({ behavior:'smooth', block:'center' }), 50);
    return 'noRender'; },
  toggleDiary(v){ const id = +v; ui.openDiary = ui.openDiary === id ? null : id; ui.suggestFor = null; },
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
    st.me = await q(sb.from('profiles').update({ display_name:name }).eq('id', st.me.id).select().single());   // the country is fixed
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
  const sync = ['kb','kbToggle','addRow','delVideo','delWx','seek','exPick','exStop','toggleLevels','dgInsert','guideToggle','bookFlip','worldPick','worldZoom','worldVisit','landTree','farmMove'].includes(b.dataset.act);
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
    if(k === 'dPrompt'){   // diary topic changed: update the big Korean line and its English, keep what was typed
      ui.diaryPrompt = el.value;
      const ko = document.getElementById('dTopicKo'), en = document.getElementById('dTopicEn');
      if(ko) ko.textContent = el.value; if(en) en.textContent = promptEn(el.value);
      return; }
    if(k === 'lpFarmPick'){ showCountry('lp', el.value, true); return; }   // landing: visit another country's farm
    if(k === 'cal'){
      if(el.value) await q(sb.from('sentence_calendar').upsert({ day:el.dataset.d, expression_id:+el.value }));
      else await q(sb.from('sentence_calendar').delete().eq('day', el.dataset.d));
      await refresh('content'); render(); return; }
    if(k === 'feat'){ await q(sb.from('diaries').update({ featured:el.checked }).eq('id', +el.dataset.d)); await refresh('admin');
      toast(el.checked ? '영상 소개 후보로 표시했어요.' : '후보에서 뺐어요.'); return; }
    if(k === 'emailPref'){
      st.me = await q(sb.from('profiles').update({ email_corrections:el.checked }).eq('id', st.me.id).select().single());
      toast(el.checked ? "We'll email you when your diary is corrected." : 'Correction emails are off.'); return; }
    if(k === 'memberRole'){ await q(sb.from('profiles').update({ role:el.value }).eq('id', el.dataset.id)); await refresh('admin'); toast('역할을 바꿨어요.'); return; }
  }catch(err){ fail(err); render(); }
});

document.addEventListener('submit', async e => {
  e.preventDefault();
  try{
    if(e.target.id === 'onboardForm'){
      const name = document.getElementById('obName').value.trim(), place = Places.parsePlace(document.getElementById('obPlace').value);
      if(!name) return toast('Enter a display name.');
      if(!place) return toast('Choose where you live.');
      st.me = await q(sb.from('profiles').update({ display_name:name, country:place.country, timezone:place.timezone, onboarded:true })
        .eq('id', st.me.id).select().single());
      await start();
    }
  }catch(err){ fail(err); }
});

/* Farm spots and trees are drawn in SVG: Enter or Space on a focused one works like a click. */
document.addEventListener('keydown', e => {
  if(e.key !== 'Enter' && e.key !== ' ') return;
  const g = e.target.closest && e.target.closest('.land-svg [data-act]');
  if(g){ e.preventDefault(); g.dispatchEvent(new MouseEvent('click', { bubbles:true })); }
});
/* The diary book: ← → keys and swipes turn the page; switching between one page and two pages redraws it. */
const inBook = () => st.me && st.mode === 'student' && ui.studentView === 'book';
document.addEventListener('keydown', e => {
  if(!inBook() || e.altKey || e.ctrlKey || e.metaKey || e.target.closest('input, textarea, select, [contenteditable]')) return;
  if(document.querySelector('.grow-overlay')) return;
  if(e.key === 'ArrowLeft'){ e.preventDefault(); fbTurn('app', 'prev'); }
  else if(e.key === 'ArrowRight'){ e.preventDefault(); fbTurn('app', 'next'); }
});
let swipe = null;
document.addEventListener('touchstart', e => {
  const box = e.touches.length === 1 && e.target.closest('.fb-spread') && e.target.closest('[data-book]');
  swipe = box ? { key:box.dataset.book, x:e.touches[0].clientX, y:e.touches[0].clientY } : null;
}, { passive:true });
document.addEventListener('touchend', e => {
  if(!swipe) return;
  const t = e.changedTouches[0], dx = t.clientX - swipe.x, dy = t.clientY - swipe.y, key = swipe.key; swipe = null;
  if(Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5){ e.preventDefault(); fbTurn(key, dx < 0 ? 'next' : 'prev'); }
});
// one page ↔ two pages: redraw every book on screen
if(window.matchMedia) matchMedia(BOOK_WIDE).addEventListener('change', () => {
  document.querySelectorAll('[data-book]').forEach(el => { const make = FB_VIEWS[el.dataset.book]; if(make) el.outerHTML = make(); });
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
