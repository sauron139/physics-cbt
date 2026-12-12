/* 100L Physics CBT: a small offline practice app. Questions come from questions.json (bundled).
   Scores and an unfinished exam are kept in this phone's localStorage only. */
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const app = $('#app'), sheet = $('#sheet'), timerEl = $('#timer'), homeBtn = $('#homeBtn'), barSub = $('#barSub');
const LETTERS = 'ABCDEF';
const SEC_PER_Q = 60;                       // exam mode: 1 minute per question
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('cbt.' + k)) ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem('cbt.' + k, JSON.stringify(v)); },
  del(k) { localStorage.removeItem('cbt.' + k); }
};
let BANK = null, run = null, tick = null, deferredInstall = null;

const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const fmt = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const course = id => BANK.courses.find(c => c.id === id);
const qById = id => BANK.questions.find(q => q.id === id);

async function load() {
  const r = await fetch('questions.json', { cache: 'no-cache' }).catch(() => fetch('questions.json'));
  BANK = await r.json();
  const saved = store.get('run');
  if (saved && !saved.done) { run = saved; return showQuestion(); }
  home();
}

/* ---------- screens ---------- */
function setBar(sub, showHome) { barSub.textContent = sub; homeBtn.hidden = !showHome; }
function stopTimer() { clearInterval(tick); tick = null; timerEl.hidden = true; timerEl.classList.remove('low'); }

function home() {
  stopTimer(); run = null; setBar('UNILAG · Past questions practice', false);
  const best = store.get('best', {});
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  app.innerHTML = `
    <h1>Choose a course</h1>
    <p class="lead">Past questions in CBT style. Practise with a timer like the real exam, or learn with instant answers.</p>
    ${BANK.courses.map(c => {
      const n = BANK.questions.filter(q => q.course === c.id).length, b = best[c.id];
      return `<button class="card course" style="--c:${c.color}" data-c="${c.id}" ${n ? '' : 'disabled'}>
        <b>${c.title}</b><small>${c.subtitle}</small>
        <div class="meta">${n ? `${n} questions` : 'Coming soon'}${b ? ` · Best exam score: ${b.pct}%` : ''}</div></button>`;
    }).join('')}
    ${standalone ? '' : `<div class="card install"><b>📲 Install this app</b>
      <p class="note">${isIOS ? 'On iPhone: tap the Share button in Safari, then <b>Add to Home Screen</b>.'
        : 'Tap <b>Install</b> below (or your browser menu → <b>Install app</b> / <b>Add to Home screen</b>). It then works offline too.'}</p>
      ${isIOS ? '' : `<button class="btn" id="installBtn" ${deferredInstall ? '' : 'hidden'}>Install</button>`}</div>`}
    <p class="note">Answers are worked out by the course rep's study assistant, not official marking schemes. If you think one is wrong, tell the course rep. Question bank version ${BANK.version}.</p>`;
  app.querySelectorAll('.course').forEach(b => b.onclick = () => chooseMode(b.dataset.c));
  const ib = $('#installBtn'); if (ib) ib.onclick = doInstall;
  scrollTo(0, 0);
}

const poolFor = (cid, topic) => BANK.questions.filter(q => q.course === cid && (!topic || q.topic === topic));
function chooseMode(cid, topic = '') {
  const c = course(cid), all = poolFor(cid), pool = poolFor(cid, topic);
  setBar(c.title, true);
  const order = BANK.topicOrder || [];
  const topics = [...new Set(all.map(q => q.topic))].sort((a, b) => ((order.indexOf(a) + 1) || 99) - ((order.indexOf(b) + 1) || 99) || a.localeCompare(b));
  const counts = [10, 20, 30, 40, 50].filter(n => n < pool.length).concat(pool.length);
  app.innerHTML = `
    <h1>${c.title}</h1><p class="lead">${c.subtitle} · ${all.length} questions</p>
    <div class="card"><label class="pick">Topic:
      <select id="t"><option value="">All topics (${all.length})</option>${topics.map(t => `<option ${t === topic ? 'selected' : ''} value="${t}">${t} (${all.filter(q => q.topic === t).length})</option>`).join('')}</select></label>
      <label class="pick">Number of questions:
      <select id="n">${counts.map(n => `<option ${n === Math.min(20, pool.length) ? 'selected' : ''} value="${n}">${n}${n === pool.length ? ' (all)' : ''}</option>`).join('')}</select></label>
      <p class="note">Questions and options are shuffled on every attempt.</p></div>
    <button class="card mode" id="exam"><b>⏱ Exam mode</b><span>Timed: 1 minute per question. Move freely between questions, flag the ones to revisit, then submit. Score and full review at the end.</span></button>
    <button class="card mode" id="practice"><b>📖 Practice mode</b><span>No timer. See the right answer and the explanation as soon as you choose.</span></button>`;
  $('#t').onchange = e => chooseMode(cid, e.target.value);
  $('#exam').onclick = () => start(cid, 'exam', +$('#n').value, topic);
  $('#practice').onclick = () => start(cid, 'practice', +$('#n').value, topic);
  scrollTo(0, 0);
}

function start(cid, mode, n, topic = '') {
  const qs = shuffle(poolFor(cid, topic)).slice(0, n).map(q => ({
    id: q.id, order: q.fixed ? q.o.map((_, i) => i) : shuffle(q.o.map((_, i) => i)), pick: null, flag: false
  }));
  run = { cid, mode, topic, qs, i: 0, startedAt: Date.now(), limit: mode === 'exam' ? n * SEC_PER_Q : 0, done: false };
  save(); showQuestion();
}
function save() { if (run) store.set('run', run); }

function timeLeft() { return Math.max(0, run.limit - Math.floor((Date.now() - run.startedAt) / 1000)); }
function startTimer() {
  if (run.mode !== 'exam' || tick) return;
  timerEl.hidden = false;
  const upd = () => {
    const t = timeLeft(); timerEl.textContent = fmt(t); timerEl.classList.toggle('low', t <= 120);
    if (t <= 0) { stopTimer(); finish(true); }
  };
  upd(); tick = setInterval(upd, 1000);
}

function showQuestion() {
  const c = course(run.cid), cur = run.qs[run.i], q = qById(cur.id);
  setBar(`${c.title}${run.topic ? ' · ' + run.topic : ''} · ${run.mode === 'exam' ? 'Exam' : 'Practice'}`, true);
  startTimer();
  const answered = run.mode === 'practice' && cur.pick !== null;
  app.innerHTML = `
    <div class="qhead"><span>Question <b>${run.i + 1}</b> of ${run.qs.length}</span>
      <span>${cur.flag ? '<span class="flagged">⚑ Flagged</span>' : q.topic}</span></div>
    <div class="card">
      <p class="qtext">${q.q}</p>
      ${q.fig ? `<div class="fig"><img src="${q.fig}" alt="Diagram for this question"></div>` : ''}
      ${cur.order.map((oi, k) => {
        let cls = 'opt';
        if (answered) { if (oi === q.a) cls += ' right'; else if (oi === cur.pick) cls += ' wrong'; }
        else if (cur.pick === oi) cls += ' sel';
        return `<button class="${cls}" data-o="${oi}" ${answered ? 'disabled' : ''}><span class="L">${LETTERS[k]}</span><span>${q.o[oi]}</span></button>`;
      }).join('')}
      ${answered ? `<div class="explain ${cur.pick === q.a ? '' : 'no'}"><b>${cur.pick === q.a ? '✓ Correct.' : `✗ The answer is ${LETTERS[cur.order.indexOf(q.a)]}.`}</b> ${q.e}</div>` : ''}
      <div class="src">${q.src}</div>
    </div>`;
  app.querySelectorAll('.opt').forEach(b => b.onclick = () => { cur.pick = +b.dataset.o; save(); showQuestion(); });
  navBar();
  scrollTo(0, 0);
}

function navBar() {
  let nav = $('.nav'); if (!nav) { nav = document.createElement('div'); nav.className = 'nav'; document.body.appendChild(nav); }
  const last = run.i === run.qs.length - 1, cur = run.qs[run.i];
  nav.innerHTML = `<div class="in">
    <button class="btn alt" id="prev" ${run.i === 0 ? 'disabled' : ''}>‹ Prev</button>
    ${run.mode === 'exam' ? `<button class="btn alt" id="flag">${cur.flag ? 'Unflag' : '⚑ Flag'}</button>` : ''}
    <button class="btn alt" id="all">☰ ${run.qs.filter(x => x.pick !== null).length}/${run.qs.length}</button>
    ${last ? `<button class="btn" id="sub">Submit</button>` : `<button class="btn" id="next">Next ›</button>`}</div>`;
  $('#prev').onclick = () => go(run.i - 1);
  if ($('#next')) $('#next').onclick = () => go(run.i + 1);
  if ($('#flag')) $('#flag').onclick = () => { cur.flag = !cur.flag; save(); showQuestion(); };
  $('#all').onclick = openGrid;
  if ($('#sub')) $('#sub').onclick = confirmSubmit;
}
function hideNav() { const n = $('.nav'); if (n) n.remove(); }
function go(i) { if (i < 0 || i >= run.qs.length) return; run.i = i; save(); showQuestion(); }

function openGrid() {
  const left = run.qs.filter(x => x.pick === null).length;
  sheet.innerHTML = `<div class="box"><h2 style="margin-top:0">All questions</h2>
    <div class="grid">${run.qs.map((x, k) => {
      let cls = x.pick !== null ? 'ans' : '';
      if (run.mode === 'practice' && x.pick !== null) cls = x.pick === qById(x.id).a ? 'r' : 'w';
      return `<button class="${cls} ${x.flag ? 'fl' : ''} ${k === run.i ? 'cur' : ''}" data-k="${k}">${k + 1}</button>`;
    }).join('')}</div>
    <div class="legend"><span>🟦 answered</span><span>⬜ not answered (${left})</span>${run.mode === 'exam' ? '<span style="color:var(--flag)">▁ flagged</span>' : ''}</div>
    <div class="row"><button class="btn alt" id="close" style="flex:1">Close</button><button class="btn" id="sub2" style="flex:1">Submit</button></div></div>`;
  sheet.hidden = false;
  sheet.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { sheet.hidden = true; go(+b.dataset.k); });
  $('#close').onclick = () => sheet.hidden = true;
  $('#sub2').onclick = () => { sheet.hidden = true; confirmSubmit(); };
  sheet.onclick = e => { if (e.target === sheet) sheet.hidden = true; };
}

function confirmSubmit() {
  const left = run.qs.filter(x => x.pick === null).length, fl = run.qs.filter(x => x.flag).length;
  sheet.innerHTML = `<div class="box"><h2 style="margin-top:0">Submit now?</h2>
    <p>${left ? `You have <b>${left}</b> unanswered question${left > 1 ? 's' : ''}.` : 'You have answered every question.'}
    ${fl ? ` <b>${fl}</b> flagged for review.` : ''}</p>
    <div class="row"><button class="btn alt" id="no" style="flex:1">Go back</button><button class="btn" id="yes" style="flex:1">Submit</button></div></div>`;
  sheet.hidden = false;
  $('#no').onclick = () => sheet.hidden = true;
  $('#yes').onclick = () => { sheet.hidden = true; finish(false); };
}

function finish(timeUp) {
  stopTimer(); hideNav();
  run.done = true; run.endedAt = Date.now();
  const right = run.qs.filter(x => x.pick === qById(x.id).a).length, pct = Math.round(right / run.qs.length * 100);
  run.result = { right, pct, timeUp };
  if (run.mode === 'exam' && !run.topic) {
    const best = store.get('best', {}), b = best[run.cid];
    if (!b || pct > b.pct) { best[run.cid] = { pct, at: run.endedAt }; store.set('best', best); }
  }
  store.del('run');
  results('all');
}

function results(filter) {
  const c = course(run.cid), { right, pct, timeUp } = run.result, n = run.qs.length;
  const used = Math.round((run.endedAt - run.startedAt) / 1000);
  setBar(`${c.title} · Result`, true);
  const msg = pct >= 70 ? 'Excellent! 🎉' : pct >= 50 ? 'Good, keep practising 💪🏽' : 'Keep going: review the explanations below 📖';
  const list = run.qs.map((x, k) => ({ x, k, q: qById(x.id) })).filter(({ x, q }) =>
    filter === 'all' || (filter === 'wrong' && x.pick !== q.a) || (filter === 'flag' && x.flag));
  app.innerHTML = `
    <div class="card score">${timeUp ? '<p><b>⏰ Time up!</b> Your answers were submitted automatically.</p>' : ''}
      <div class="big">${right}/${n}</div><div><b>${pct}%</b> · ${msg}</div>
      <p class="note">${run.mode === 'exam' ? `Time used: ${fmt(used)} of ${fmt(run.limit)}` : 'Practice mode'}</p>
      <div class="row" style="justify-content:center"><button class="btn" id="again">Try again</button><button class="btn alt" id="toHome">Home</button></div></div>
    <h2>Review</h2>
    <div class="tabs"><button data-f="all" class="${filter === 'all' ? 'on' : ''}">All</button>
      <button data-f="wrong" class="${filter === 'wrong' ? 'on' : ''}">Wrong / skipped (${n - right})</button>
      ${run.mode === 'exam' ? `<button data-f="flag" class="${filter === 'flag' ? 'on' : ''}">Flagged</button>` : ''}</div>
    ${list.length ? '' : '<p class="note">Nothing here.</p>'}
    ${list.map(({ x, k, q }) => `<div class="card">
      <div class="qhead"><span>Question ${k + 1}</span><span>${x.pick === q.a ? '✅' : x.pick === null ? '⚪ skipped' : '❌'}</span></div>
      <p class="qtext">${q.q}</p>${q.fig ? `<div class="fig"><img src="${q.fig}" alt=""></div>` : ''}
      ${x.order.map((oi, j) => `<div class="opt ${oi === q.a ? 'right' : oi === x.pick ? 'wrong' : ''}"><span class="L">${LETTERS[j]}</span><span>${q.o[oi]}</span></div>`).join('')}
      <div class="explain">${q.e}</div><div class="src">${q.src}</div></div>`).join('')}`;
  $('#again').onclick = () => start(run.cid, run.mode, n, run.topic);
  $('#toHome').onclick = home;
  app.querySelectorAll('.tabs button').forEach(b => b.onclick = () => results(b.dataset.f));
  scrollTo(0, 0);
}

/* ---------- home button, install, offline ---------- */
homeBtn.onclick = () => {
  if (run && !run.done) {
    sheet.innerHTML = `<div class="box"><h2 style="margin-top:0">Leave this test?</h2><p>Your progress is saved on this phone, but the timer keeps running. Leaving ends this attempt.</p>
      <div class="row"><button class="btn alt" id="stay" style="flex:1">Stay</button><button class="btn warn" id="leave" style="flex:1">Leave</button></div></div>`;
    sheet.hidden = false;
    $('#stay').onclick = () => sheet.hidden = true;
    $('#leave').onclick = () => { sheet.hidden = true; store.del('run'); hideNav(); home(); };
  } else { hideNav(); home(); }
};
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; const b = $('#installBtn'); if (b) b.hidden = false; });
async function doInstall() { if (!deferredInstall) return; deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; home(); }
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js'));

load();
