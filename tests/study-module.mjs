/**
 * Unit tests for ihub_study.js, run in a bare vm with no DOM.
 *
 * The page suites boot each page with the layer mounted; these cover the pure
 * logic: drill counts (right twice in a row, wrong resets), seeded misses,
 * quiz pass mark, readiness threshold, trend buckets, deck pack files, the
 * exam-day sheet numbers, the daily review schedule and the weakest topic.
 *
 * Run: node tests/study-module.mjs
 */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert';
import { inlineLayer } from '../tools/inline.mjs';

const PAGES = ['MD_Exam_Prep.html', 'VA_Exam_Prep.html', 'GA_Exam_Prep.html'];
const source = fs.readFileSync(new URL('../ihub_study.js', import.meta.url), 'utf8');
const sandbox = { console };
vm.runInNewContext(source, sandbox, { filename: 'ihub_study.js' });
const ST = sandbox.IHUB_STUDY;

for (const name of ['mount', 'startDrill', 'startDaily', 'startWeakDrill', 'startQuiz', 'openExamDay', 'deckImportText', 'readinessRows', 'trendPoints', 'trendSvg', 'drillAfter', 'seedDrill', 'quizOutcome', 'deckPack', 'parseDeck', 'examSheet', 'dailyNext', 'dailyDue', 'dailyQueue', 'weakestTopic']) {
  assert.equal(typeof ST[name], 'function', `module exposes ${name}`);
}
assert.equal(typeof ST.RECALL, 'object', 'module exposes RECALL');

/* ---- readiness per topic ---- */

const ready = ST.readinessRows(
  ['A', 'B', 'C', 'D'],
  [
    ...Array.from({ length: 5 }, (_, i) => ({ topic: 'A', isCorrect: i < 4 })),
    ...Array.from({ length: 5 }, (_, i) => ({ topic: 'B', isCorrect: i < 3 })),
    ...Array.from({ length: 4 }, () => ({ topic: 'C', isCorrect: true })),
    { topic: 'Z', isCorrect: true },
    null
  ]
);
assert.equal(ready.length, 4);
assert.deepEqual(ready[0], { topic: 'A', n: 5, correct: 4, pct: 80, ready: true, band: 'Ready' });
assert.deepEqual(ready[1], { topic: 'B', n: 5, correct: 3, pct: 60, ready: false, band: 'Review' });
assert.equal(ready[2].n, 4);
assert.equal(ready[2].pct, 100);
assert.equal(ready[2].ready, false, 'four right answers are not enough attempts yet');
assert.deepEqual(ready[3], { topic: 'D', n: 0, correct: 0, pct: 0, ready: false, band: 'Review' }, 'no attempts shows as not started');
assert.equal(ST.readinessRows(['A'], [...Array.from({ length: 4 }, () => ({ topic: 'A', isCorrect: true })), { topic: 'A', isCorrect: false }])[0].ready, true, '4 of 5 is 80% and ready');

/* ---- progress trend ---- */

const day = (d, h = 10) => new Date(2026, 0, d, h).getTime();
const hist = [
  { ts: day(5), isCorrect: true }, { ts: day(5, 11), isCorrect: false },
  { ts: day(1), isCorrect: true }, { ts: day(1, 12), isCorrect: true },
  { ts: day(9), isCorrect: false },
  { ts: 'not a date', isCorrect: true },
  { isCorrect: true }
];
assert.deepEqual(ST.trendPoints(hist, 2), [
  { day: '2026-01-05', n: 2, pct: 50 },
  { day: '2026-01-09', n: 1, pct: 0 }
]);
assert.equal(ST.trendPoints(hist).length, 3);
assert.deepEqual(ST.trendPoints([], 5), []);
const svg = ST.trendSvg(ST.trendPoints(hist));
assert.match(svg, /<svg /);
assert.match(svg, /70% goal/);
assert.match(svg, /<path d="M/);
assert.equal(ST.trendSvg([]), '');

/* ---- missed-question drill ---- */

let map = {};
map = ST.drillAfter(map, 'q1', false);
assert.equal(map.q1, 0, 'a wrong answer tracks the question at zero');
assert.equal(ST.drillAfter({}, 'untracked', true).untracked, undefined, 'right answers do not start tracking new items');
map = ST.drillAfter(map, 'q1', true);
assert.equal(map.q1, 1);
map = ST.drillAfter(map, 'q1', true);
assert.equal(map.q1, 2);
map = ST.drillAfter(map, 'q1', true);
assert.equal(map.q1, 2, 'a cleared item stays cleared');
map = ST.drillAfter(map, 'q1', false);
assert.equal(map.q1, 0, 'a later miss resets the count');

const q = (question) => ({ question });
const seeded = ST.seedDrill({ old: 1 }, [
  { question: 'Missed one', isCorrect: false },
  { question: 'Right one', isCorrect: true },
  { question: 'Missed one', isCorrect: false },
  { question: 'Old missed item', isCorrect: false },
  { question: 'Cleared item with a long name to cut', isCorrect: false }
]);
assert.equal(seeded['Missed one'], 0);
assert.equal(seeded['Old missed item'], 0);
assert.equal(seeded['Right one'], undefined);
assert.equal(seeded.old, 1, 'existing drill progress is kept');
assert.equal(Object.keys(seeded).length, 4, 'duplicate misses count once');
const long = ST.seedDrill({}, [{ question: 'x'.repeat(60), isCorrect: false }]);
assert.deepEqual(Object.keys(long), ['x'.repeat(48)], 'drill keys are capped at 48 characters');

/* ---- timed topic quiz ---- */

assert.deepEqual(ST.quizOutcome(7, 10), { passed: true, pct: 70, need: 7, expired: false });
assert.equal(ST.quizOutcome(6, 10).passed, false);
assert.equal(ST.quizOutcome(10, 10).pct, 100);
assert.equal(ST.quizOutcome(0, 0).passed, true, 'nothing to answer cannot fail a pass mark of zero');
assert.equal(ST.quizOutcome(9, 10, true).expired, true);
assert.equal(ST.quizOutcome(7, 10, true).passed, true, 'a timeout still keeps the score');

/* ---- deck packs ---- */

const pack = JSON.parse(ST.deckPack([['Deductible', ['ded'], 'Amount the insured pays first'], { term: 'Premium', def: 'Cost of cover' }, ['', '', 'skip'], ['NoDef', '', '']], 'MD'));
assert.equal(pack.format, 'ihub-deck');
assert.equal(pack.version, 1);
assert.equal(pack.state, 'MD');
assert.deepEqual(pack.cards, [
  { term: 'Deductible', def: 'Amount the insured pays first' },
  { term: 'Premium', def: 'Cost of cover' }
]);
const parsed = ST.parseDeck(JSON.stringify(pack));
assert.deepEqual(parsed, { ok: true, state: 'MD', cards: pack.cards });
assert.equal(ST.parseDeck('not json').ok, false);
assert.equal(ST.parseDeck(JSON.stringify({ format: 'other', cards: [] })).ok, false);
assert.equal(ST.parseDeck(JSON.stringify({ format: 'ihub-deck', version: 1, cards: [{ term: 'A', def: 'B' }, { term: 'a', def: 'other' }, { term: 'C', def: '' }] })).cards.length, 1, 'duplicate terms collapse and blank definitions are dropped');
assert.equal(ST.parseDeck(JSON.stringify({ format: 'ihub-deck', cards: [{ term: ' ', def: 'Breath' }] })).ok, false);

/* ---- exam-day sheet ---- */

for (const code of ['MD', 'VA', 'GA']) {
  assert.ok(ST.RECALL[code].length >= 8, `${code} recall sheet has at least 8 facts`);
}
const md = ST.examSheet({ code: 'MD', name: 'Maryland', exam: 'Life & Health', scored: 130, unscored: 10, minutes: 150, missed: [{ question: 'What is <the> free look?', answer: '10 days' }] });
assert.match(md, /Exam-day sheet: Maryland/);
assert.match(md, /130 scored items \+ 10 unscored/);
assert.match(md, /150 minutes/);
assert.match(md, /pass mark 70% \(91 of 130\)/);
assert.match(md, /Maryland Insurance Administration/);
assert.match(md, /10 days/);
assert.match(md, /What is &lt;the&gt; free look\?/, 'saved question text is escaped');
const va = ST.examSheet({ code: 'VA', name: 'Virginia', exam: 'Life & Health', scored: 140, unscored: 10, minutes: 150 });
assert.match(va, /98 of 140/);
const ga = ST.examSheet({ code: 'GA', name: 'Georgia', exam: 'Life & Health', scored: 125, unscored: 10, minutes: 150 });
assert.match(ga, /88 of 125/, '70% of 125 rounds up to 88');
assert.match(ga, /120-2-24/);
assert.equal((ST.examSheet({ code: 'XX', name: 'Nowhere' }).match(/st-sheet-list/g) || []).length, 1, 'an unknown state still gets the checklist');

/* ---- daily smart review queue ---- */

const DAY = 86400000;
const t0 = day(10, 10);
const dMiss = ST.dailyNext(null, { isCorrect: false, ts: t0 });
assert.equal(dMiss.misses, 1);
assert.equal(dMiss.streak, 0);
assert.equal(dMiss.due, t0, 'a missed question is due the same day');
const dGuess = ST.dailyNext(null, { isCorrect: true, conf: 'guessed', ts: t0 });
assert.equal(dGuess.guesses, 1);
assert.equal(dGuess.due, t0 + DAY, 'a guessed right answer comes back the next day');
assert.equal(ST.dailyNext(null, { isCorrect: true, conf: 'skipped', ts: t0 }).due, t0 + DAY, 'a skipped prompt comes back the next day');
const dK1 = ST.dailyNext({ misses: 1, guesses: 0, streak: 0, due: t0 }, { isCorrect: true, conf: 'knew', ts: t0 });
assert.equal(dK1.streak, 1);
assert.equal(dK1.due, t0 + 3 * DAY, 'one known answer after a miss moves out 3 days');
const dK2 = ST.dailyNext(dK1, { isCorrect: true, conf: 'knew', ts: t0 });
assert.equal(dK2.due, t0 + 7 * DAY, 'a second known answer in a row moves out 7 days');
const dK3 = ST.dailyNext(dK2, { isCorrect: true, ts: t0 });
assert.equal(dK3.streak, 3);
assert.equal(dK3.due, t0 + 14 * DAY, 'no confidence choice counts as known');
assert.equal(ST.dailyNext(dK3, { isCorrect: true, conf: 'knew', ts: t0 }).due, t0 + 30 * DAY, 'a fourth known answer in a row moves out 30 days');
assert.equal(ST.dailyNext({ streak: 4, misses: 1, guesses: 0 }, { isCorrect: true, conf: 'knew', ts: t0 }).due, t0 + 30 * DAY, 'the wait stays at 30 days');
assert.equal(ST.dailyNext({ streak: 4, misses: 2, guesses: 0 }, { isCorrect: true, conf: 'knew', ts: t0 }).due, t0 + 15 * DAY, 'a question missed twice moves out half as far after a known answer');
assert.equal(ST.dailyNext({ misses: 1, streak: 2 }, { isCorrect: true, conf: 'guessed', ts: t0 }).streak, 0, 'a guess resets the known run');

const dailyBank = [
  { topic: 't1', question: 'Missed Q' },
  { topic: 't2', question: 'Guessed Q' },
  { topic: 't1', question: 'Known Q' },
  { topic: 't2', question: 'Fresh Q' }
];
const dailyHist = [
  { question: 'Missed Q', isCorrect: false, conf: null, ts: t0 },
  { question: 'Guessed Q', isCorrect: true, conf: 'guessed', ts: t0 },
  { question: 'Known Q', isCorrect: false, conf: null, ts: t0 - 5 * DAY },
  { question: 'Known Q', isCorrect: true, conf: 'knew', ts: t0 }
];
assert.deepEqual(ST.dailyDue(dailyHist, dailyBank, t0 + 3600000).map((x) => x.q.question), ['Missed Q'], 'same day: only the miss is due');
assert.deepEqual(ST.dailyDue(dailyHist, dailyBank, t0 + DAY).map((x) => x.q.question), ['Missed Q', 'Guessed Q'], 'next day: the guess joins the miss');
assert.deepEqual(ST.dailyDue(dailyHist, dailyBank, t0 + 3 * DAY).map((x) => x.q.question), ['Missed Q', 'Known Q', 'Guessed Q'], 'three days on: the missed question answered known comes back too, weakest first');
assert.equal(ST.dailyDue(dailyHist, dailyBank, t0 + 3600000).some((x) => x.q.question === 'Fresh Q'), false, 'a question never missed or guessed stays out');
assert.deepEqual(ST.dailyDue([{ question: 'Guessed Q', isCorrect: true, conf: 'knew', ts: t0 }], dailyBank, t0 + 3600000), [], 'a question only ever known stays out');
const oldMiss = [{ question: 'Missed Q', isCorrect: false, ts: t0 }, { question: 'Missed Q', isCorrect: true, conf: 'knew', ts: t0 + DAY }];
assert.deepEqual(ST.dailyDue(oldMiss, dailyBank, t0 + 2 * DAY), [], 'a missed question answered known waits at least 3 days');
assert.equal(ST.dailyDue(oldMiss, dailyBank, t0 + 4 * DAY).length, 1, 'then it is due again');
const manyMissed = Array.from({ length: 15 }, (_, i) => ({ topic: 't1', question: 'Missed ' + i }));
const manyHist = manyMissed.map((q) => ({ question: q.question, isCorrect: false, ts: t0 }));
const capped = ST.dailyQueue(manyHist, manyMissed, t0);
assert.equal(capped.length, 12, 'a daily review queues 12 questions');
assert.equal(capped.every((q) => manyMissed.includes(q)), true, 'the queue comes from the missed questions');

/* ---- weakest-topic drill ---- */

const weakRows = ST.readinessRows(['A', 'B', 'C', 'D'], [
  ...Array.from({ length: 5 }, (_, i) => ({ topic: 'A', isCorrect: i < 4 })),
  ...Array.from({ length: 6 }, (_, i) => ({ topic: 'B', isCorrect: i < 3 })),
  ...Array.from({ length: 4 }, (_, i) => ({ topic: 'C', isCorrect: i < 2 })),
  { topic: 'D', isCorrect: true }
]);
assert.equal(ST.weakestTopic(weakRows).topic, 'B', 'weakest is the lowest accuracy, then most tries');
assert.equal(ST.weakestTopic(ST.readinessRows(['A'], Array.from({ length: 5 }, () => ({ topic: 'A', isCorrect: true })))), null, 'no weak topic when every topic is ready');
assert.equal(ST.weakestTopic(ST.readinessRows(['A'], [])), null, 'no weak topic before any tries');

/* ---- mount(): wrappers drive drill, quiz, exam sheet and deck against a stub page ---- */
{
  const els = {};
  const makeEl = (tag) => {
    const o = {
      tagName: tag || 'div', style: {}, dataset: {}, className: '', innerHTML: '', textContent: '', value: '', hidden: false,
      children: [], parentNode: null,
      classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, contains(c) { return this._s.has(c); } },
      appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
      insertBefore(c) { this.children.unshift(c); c.parentNode = this; return c; },
      removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; },
      _attrs: {},
      setAttribute(k, v) { this._attrs[k] = String(v); }, removeAttribute(k) { delete this._attrs[k]; },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(this._attrs, k) ? this._attrs[k] : null; },
      querySelector() { return null; }, querySelectorAll() { return []; },
      addEventListener() {}, focus() {}
    };
    Object.defineProperty(o, 'id', { get() { return this._id || ''; }, set(v) { this._id = v; els[v] = o; } });
    return o;
  };
  const head = makeEl('head');
  const body = makeEl('body');
  const document = { getElementById: (id) => els[id] || null, querySelector: () => null, querySelectorAll: () => [], createElement: (t) => makeEl(t), head, documentElement: head, body };
  const tp = makeEl('div'); tp.id = 'tab-practice';
  tp.appendChild(Object.assign(makeEl('div'), { _id: 'questions-container' }));
  tp.children[0].id = 'questions-container';
  const alerts = [];
  let confirmResult = false;
  const savedData = {
    total: 3,
    reviewHistory: [
      { question: 'A correct answer from before', topic: 't1', isCorrect: true, ts: day(1) },
      { question: 'Missed question one', topic: 't1', isCorrect: false, ts: day(2) }
    ],
    drill: { 'Saved half-cleared item': 1, 'Saved cleared item': 2, 'Saved wild count': 7 },
    deck: [['Saved card', '', 'Saved definition']]
  };
  let quizTick = null;
  const sandbox = { console, document, alert: (m) => alerts.push(String(m)), confirm: () => confirmResult, IHUB_STORE: { read: () => ({ ok: true, data: savedData }) }, setTimeout: () => 0, setInterval: (fn) => { quizTick = fn; return 1; } };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext('var __realNow = Date.now; var __offset = 0; Date.now = function () { return __realNow() + __offset; };', sandbox);
  vm.runInContext(`
    var SK='test', COACH_STATE='MD', COACH_STATE_NAME='Maryland', ALL_TOPICS=['t1','t2'];
    var COACH_G=[['Base term','','Base def']];
    var BANK=(function(){ var a=[]; for(var i=1;i<=10;i++) a.push({topic:'t1',question:'Topic one question number '+i,options:{A:'a',B:'b',C:'c',D:'d'},correct:'A'}); a.push({topic:'t1',question:'Missed question one',options:{A:'a',B:'b',C:'c',D:'d'},correct:'A'}); a.push({topic:'t2',question:'Other topic question',options:{A:'a',B:'b',C:'c',D:'d'},correct:'B'}); return a; })();
    var QDB={}, practiceSet={qs:[],i:0,done:[],uid:1}, rendered=null, saves=0, lastSavedDrill='';
    var state={mode:'random',selectedTopic:null,total:0,reviewHistory:[],drill:{},deck:[],quizLog:[]};
    function trackTopics(){return ['t1','t2'];}
    function trackDef(){return {items:140,minutes:150,label:'Life & Health'};}
    function saveData(){return {total:state.total};}
    function save(){saves++; lastSavedDrill=JSON.stringify(saveData().drill);}
    function load(){var r=IHUB_STORE.read(SK); if(!r||!r.ok)return; var p=r.data; state.total=p.total||0; state.reviewHistory=p.reviewHistory||[];}
    function clearAll(){if(!confirm('sure?'))return; state={mode:'random',selectedTopic:null,total:0,reviewHistory:[],drill:{},deck:[],quizLog:[]};}
    function renderQs(qs,label){rendered={qs:qs,label:label}; QDB={}; qs.forEach(function(q,i){QDB[i]=q;}); practiceSet.qs=qs.slice(); practiceSet.i=0; practiceSet.done=[];}
    function paintPractice(){}
    function ans(btn,chosen,correct,k){var q=QDB[k]; if(!q)return; var opts=document.getElementById('o-'+k); if(!opts||opts.dataset.done)return; opts.dataset.done='1'; var ok=chosen===correct; state.reviewHistory.push({id:Date.now()+Math.random(),topic:q.topic,question:q.question,options:q.options,correct:q.correct,userAnswer:chosen,isCorrect:ok,ts:Date.now()}); paintPractice(); save();}
    function setMode(m){state.mode=m;}
    function selTopic(){}
    function updateStats(){}
    function generateQuestions(){renderQs(BANK.slice(0,3),'gen');}
    function progRender(){}
  `, sandbox);
  vm.runInContext(source, sandbox, { filename: 'ihub_study.js' });
  const M = sandbox.IHUB_STUDY;
  M.mount();
  assert.equal(typeof els['drill-info'].innerHTML, 'string', 'mount adds the drill line');
  assert.equal(typeof els['quiz-ctl'].innerHTML, 'string', 'mount adds the quiz control');

  sandbox.load();
  assert.equal(sandbox.state.drill['Missed question one'], 0, 'load seeds a missed question at zero');
  assert.equal(sandbox.state.drill['A correct answer from before'], undefined, 'load does not seed right answers');
  assert.equal(sandbox.state.drill['Saved half-cleared item'], 1, 'load restores a half-cleared drill count');
  assert.equal(sandbox.state.drill['Saved cleared item'], 2, 'load keeps a cleared item out of the drill');
  assert.equal(sandbox.state.drill['Saved wild count'], 2, 'load caps a saved drill count at two');
  assert.ok(sandbox.COACH_G.some((g) => g[0] === 'Saved card'), 'load merges saved deck cards');
  assert.equal(Array.isArray(sandbox.saveData().quizLog), true, 'saveData carries the quiz log');
  assert.equal(sandbox.saveData().drill['Missed question one'], 0, 'saveData carries drill counts');

  const answer = (chosen, k) => { const e = makeEl('div'); e.id = 'o-' + k; sandbox.ans(null, chosen, sandbox.QDB[k].correct, k); };

  M.startDrill();
  assert.equal(sandbox.state.mode, 'drill');
  assert.equal(sandbox.rendered.qs.length, 1, 'drill starts with only the missed questions');
  assert.equal(sandbox.rendered.qs[0].question, 'Missed question one');
  assert.equal(els['drill-info'].style.display, 'block');

  answer('B', 0);
  assert.equal(sandbox.state.drill['Missed question one'], 0, 'a wrong answer keeps the count at zero');
  const histLen = sandbox.state.reviewHistory.length;
  sandbox.ans(null, 'A', sandbox.QDB[0].correct, 0);
  assert.equal(sandbox.state.reviewHistory.length, histLen, 'a second click on the same options is ignored');
  answer('A', 0);
  assert.equal(sandbox.state.drill['Missed question one'], 1);
  assert.equal(JSON.parse(sandbox.lastSavedDrill)['Missed question one'], 1, 'the first correct answer saves the drill count at once');
  assert.equal(sandbox.practiceSet.qs.length, 2, 'one correct answer puts the question at the end again');
  answer('A', 0);
  assert.equal(sandbox.state.drill['Missed question one'], 2, 'two correct in a row clears the question');
  assert.equal(JSON.parse(sandbox.lastSavedDrill)['Missed question one'], 2, 'the cleared count is saved at once');
  answer('B', 0);
  assert.equal(sandbox.state.drill['Missed question one'], 0, 'a later wrong answer puts it back in the drill');
  assert.equal(JSON.parse(sandbox.lastSavedDrill)['Missed question one'], 0, 'a wrong answer saves the reset count at once');

  sandbox.state.mode = 'topic';
  sandbox.state.selectedTopic = 't1';
  M.startQuiz('t1');
  assert.equal(sandbox.rendered.qs.length, 10, 'a timed quiz has 10 questions');
  assert.ok(sandbox.rendered.qs.every((q) => q.topic === 't1'), 'a timed quiz stays inside one topic');
  assert.match(els['quiz-bar'].innerHTML, /10:00/);
  for (let k = 0; k < 10; k++) answer(sandbox.QDB[k].correct, k);
  assert.equal(sandbox.state.quizLog.length, 1);
  assert.equal(sandbox.state.quizLog[0].total, 10);
  assert.equal(sandbox.state.quizLog[0].correct, 10);
  assert.equal(sandbox.state.quizLog[0].passed, true);
  assert.match(els['quiz-bar'].className, /st-pass/);
  assert.match(els['quiz-bar'].innerHTML, /PASS/);
  const afterQuiz = sandbox.state.reviewHistory.length;
  answer('B', 0);
  assert.equal(sandbox.state.reviewHistory.length, afterQuiz, 'answers after the quiz ends are ignored');

  /* The 10-minute timeout puts inert on the question container; Retake and Close remove it. */
  M.startQuiz('t1');
  const con = els['questions-container'];
  assert.equal(typeof quizTick, 'function', 'the quiz starts a timer tick');
  assert.equal(con.getAttribute('inert'), null, 'a running quiz is not inert');
  const retryBtn = makeEl('button'); retryBtn.id = 'quiz-retry';
  const closeBtn = makeEl('button'); closeBtn.id = 'quiz-close';
  const logBeforeExpiry = sandbox.state.quizLog.length;
  sandbox.__offset += 601000;
  quizTick();
  assert.equal(con.getAttribute('inert'), '', 'time up puts inert on the question container');
  assert.equal(con.style.pointerEvents, 'none', 'time up blocks the mouse too');
  assert.match(els['quiz-bar'].innerHTML, /Time is up\./);
  assert.equal(sandbox.state.quizLog.length, logBeforeExpiry + 1, 'time up saves one quiz result');
  assert.equal(sandbox.state.quizLog[sandbox.state.quizLog.length - 1].passed, false);
  quizTick();
  assert.equal(sandbox.state.quizLog.length, logBeforeExpiry + 1, 'a second tick after time up saves nothing more');

  retryBtn.onclick();
  assert.equal(con.getAttribute('inert'), null, 'Retake removes inert');
  assert.equal(con.style.pointerEvents, '');
  assert.match(els['quiz-bar'].innerHTML, /10:00/);
  assert.equal(sandbox.rendered.qs.length, 10, 'Retake starts a fresh quiz');

  sandbox.__offset += 601000;
  quizTick();
  assert.equal(con.getAttribute('inert'), '', 'time up sets inert again on the retaken quiz');
  closeBtn.onclick();
  assert.equal(con.getAttribute('inert'), null, 'Close removes inert');
  assert.equal(con.style.pointerEvents, '');
  assert.equal(els['quiz-bar'].style.display, 'none');
  M.startQuiz('t1');
  assert.equal(con.getAttribute('inert'), null, 'a quiz started after Close is not inert');
  assert.match(els['quiz-bar'].innerHTML, /10:00/);
  assert.equal(sandbox.rendered.qs.length, 10);

  M.openExamDay();
  assert.equal(els['exam-day-ov'].style.display, 'flex');
  assert.match(els['exam-day-ov'].innerHTML, /Exam-day sheet: Maryland/);
  assert.match(els['exam-day-ov'].innerHTML, /91 of 130/);
  assert.match(els['exam-day-ov'].innerHTML, /Maryland Insurance Administration/);
  assert.match(els['exam-day-ov'].innerHTML, /From your own misses/);
  assert.match(els['exam-day-print'].innerHTML, /Exam-day sheet: Maryland/);

  const glossBefore = sandbox.COACH_G.length;
  const addedCards = M.deckImportText(JSON.stringify({ format: 'ihub-deck', version: 1, state: 'MD', cards: [{ term: 'New shared term', def: 'Shared definition' }, { term: 'Base term', def: 'already there' }] }));
  assert.equal(addedCards >= 1, true);
  assert.ok(sandbox.state.deck.some((c) => c[0] === 'New shared term'));
  assert.equal(sandbox.COACH_G.length, glossBefore + 1, 'import adds only cards not already in the glossary');
  assert.equal(M.deckImportText('nope'), false);
  assert.ok(alerts.length >= 1, 'a bad deck file tells the user');

  const before = sandbox.state;
  confirmResult = false;
  sandbox.clearAll();
  assert.equal(sandbox.state, before, 'cancelled clear keeps the state');
  confirmResult = true;
  sandbox.clearAll();
  assert.deepEqual(sandbox.state.drill, {});
  assert.equal(sandbox.state.deck.length, 0);
  assert.equal(sandbox.state.quizLog.length, 0);
  assert.equal(sandbox.COACH_G.length, 1, 'clear removes imported cards from the glossary');

  M.startDrill();
  assert.match(els['questions-container'].innerHTML, /No missed questions to drill yet/);

  /* Daily review: count, queue, and the done state when the queue is empty. */
  assert.equal(els['daily-start'].disabled, true, 'nothing is due after a clear');
  assert.match(els['daily-start'].innerHTML, /Daily review done/);
  assert.match(els['daily-info'].innerHTML, /Nothing due today/);
  els['daily-start'].onclick();
  assert.match(els['questions-container'].innerHTML, /Nothing is due today/, 'starting an empty daily review says so');

  const nowMs = vm.runInContext('Date.now()', sandbox);
  sandbox.state.reviewHistory.push(
    { question: 'Missed question one', topic: 't1', isCorrect: false, conf: null, ts: nowMs - 5 * 86400000 },
    { question: 'Topic one question number 1', topic: 't1', isCorrect: true, conf: 'guessed', ts: nowMs - 2 * 86400000 },
    { question: 'Topic one question number 2', topic: 't1', isCorrect: true, conf: 'knew', ts: nowMs - 3600000 },
    { question: 'Topic one question number 3', topic: 't1', isCorrect: false, ts: nowMs - 3 * 86400000 },
    { question: 'Topic one question number 3', topic: 't1', isCorrect: true, conf: 'knew', ts: nowMs - 3600000 }
  );
  sandbox.updateStats();
  assert.match(els['daily-info'].innerHTML, /2 due today &middot; 2 questions, about 10 minutes/);
  assert.equal(els['daily-start'].disabled, false);
  els['daily-start'].onclick();
  assert.equal(sandbox.state.mode, 'daily');
  assert.equal(sandbox.rendered.qs.length, 2, 'daily review serves only the questions due today');
  assert.equal(sandbox.rendered.qs[0].question, 'Missed question one', 'the missed question comes before the guessed one');
  assert.equal(sandbox.rendered.qs[1].question, 'Topic one question number 1');
  assert.match(sandbox.rendered.label, /Daily review/);
  answer(sandbox.QDB[0].correct, 0);
  assert.match(els['daily-info'].innerHTML, /1 due today/, 'answering one due question leaves the other due');
  answer(sandbox.QDB[1].correct, 1);
  assert.equal(els['daily-start'].disabled, true, 'an empty queue disables the button');
  assert.match(els['daily-start'].innerHTML, /Daily review done/);
  assert.match(els['daily-info'].innerHTML, /Nothing due today/);

  /* Weakest-topic drill: readiness callout, rounds, pass mark and result. */
  confirmResult = true;
  sandbox.clearAll();
  const pb = makeEl('div'); pb.id = 'prog-body';
  const t1Bank = vm.runInContext('BANK.filter(function (q) { return q.topic === "t1"; })', sandbox);
  assert.ok(t1Bank.length >= 11, 'topic one has enough questions for the drill');
  const wNow = vm.runInContext('Date.now()', sandbox);
  const seedMisses = (list) => list.forEach((q) => sandbox.state.reviewHistory.push({ question: q.question, topic: 't1', isCorrect: false, conf: null, ts: wNow - 86400000 }));
  seedMisses(t1Bank.slice(0, 7));
  sandbox.state.reviewHistory.push({ question: 'Other topic question', topic: 't2', isCorrect: true, conf: 'knew', ts: wNow - 86400000 });
  sandbox.progRender();
  assert.match(els['prog-body'].innerHTML, /Weakest topic: <b>t1<\/b> &middot; 0% \(0\/7\)/);
  assert.match(els['prog-body'].innerHTML, /class="st-btn st-sm st-wdrill" data-topic="t1"/);

  const contBtn = makeEl('button'); contBtn.id = 'weak-continue';
  const wClose = makeEl('button'); wClose.id = 'weak-close';
  M.startWeakDrill('t1');
  assert.equal(sandbox.state.mode, 'weakdrill');
  assert.equal(sandbox.rendered.qs.length, 10, 'a weak drill round holds 10 questions');
  assert.equal(sandbox.rendered.qs.every((q) => q.topic === 't1'), true, 'a weak drill serves only that topic');
  assert.match(sandbox.rendered.label, /Weak drill/);
  assert.equal(els['weak-drill'].style.display, 'block');
  assert.match(els['weak-drill'].innerHTML, /0 answered/);
  assert.match(els['weak-drill'].innerHTML, /goal 75% with at least 5 tries/);
  for (let k = 0; k < 10; k++) answer(sandbox.QDB[k].correct, k);
  assert.match(els['weak-drill'].innerHTML, /10 answered &middot; 10 right/);
  assert.match(els['weak-drill'].innerHTML, /Continue drill \(1 left\)/, 'a finished round offers the rest of the topic');
  contBtn.onclick();
  assert.equal(sandbox.rendered.qs.length, 1, 'the next round serves the questions left in the topic');
  answer(sandbox.QDB[0].correct, 0);
  assert.match(els['weak-drill'].className, /st-wout/);
  assert.match(els['weak-drill'].innerHTML, /Ran out of questions/);
  assert.match(els['weak-drill'].innerHTML, /0% \(0\/7\) to 61% \(11\/18\)/, 'the result shows what changed');
  wClose.onclick();
  assert.equal(els['weak-drill'].style.display, 'none');
  assert.equal(els['weak-drill'].innerHTML, '');

  sandbox.clearAll();
  seedMisses(t1Bank.slice(0, 2));
  M.startWeakDrill('t1');
  for (let k = 0; k < 6; k++) answer(sandbox.QDB[k].correct, k);
  assert.match(els['weak-drill'].className, /st-pass/);
  assert.match(els['weak-drill'].innerHTML, /Pass mark reached/);
  assert.match(els['weak-drill'].innerHTML, /0% \(0\/2\) to 75% \(6\/8\)/, 'reaching the topic pass mark ends the drill');
}

/* ---- the layer only loads with the pages, and the copies stay current ---- */

assert.equal(/<\/script/i.test(source), false, 'the source cannot close a page script block early');

let pending = 0;
let stale = [];
try {
  stale = inlineLayer({ dir: new URL('..', import.meta.url), module: 'ihub_study.js', pages: PAGES, check: true });
} catch (err) {
  assert.match(err.message, /missing "\/\* BEGIN ihub_study\.js" marker/, 'only a missing marker explains this');
  pending = PAGES.filter((page) => !fs.readFileSync(new URL(`../${page}`, import.meta.url), 'utf8').includes('BEGIN ihub_study.js')).length;
  assert.equal(pending, PAGES.length, 'the layer is either wired into every page or none');
}
if (pending) {
  console.log(`study-module: ok (inline copy not wired into ${pending} pages yet; add the markers, then this asserts the copies match)`);
} else {
  assert.deepEqual(stale, [], 'each page copy matches ihub_study.js');
  for (const page of PAGES) {
    const html = fs.readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
    assert.ok(html.includes('IHUB_STUDY.mount();'), `${page} mounts the study layer`);
  }
  console.log('study-module: ok');
}
