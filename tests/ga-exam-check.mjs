/**
 * Repeatable checks for the Georgia exam page. No network. No browser.
 * Run: node tests/ga-exam-check.mjs
 */
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
import { spawnSync } from 'node:child_process';
import { confidenceSource, assertInlinedConfidence } from './confidence-source.mjs';

const root = new URL('..', import.meta.url);
const read = (name) => fs.readFileSync(new URL(name, root), 'utf8');
const gaHtml = read('GA_Exam_Prep.html');
const indexHtml = read('index.html');
const mdHtml = read('MD_Exam_Prep.html');
const vaHtml = read('VA_Exam_Prep.html');

function scriptsOf(html) {
  return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
}
for (const [name, html] of [['GA', gaHtml], ['index', indexHtml]]) {
  scriptsOf(html).forEach((src, i) => {
    new vm.Script(src, { filename: `${name}-${i}.js` });
  });
}

assertInlinedConfidence('GA', gaHtml);
assert.equal(gaHtml.includes('script.google.com'), true);
assert.equal(gaHtml.includes("const SK='ga_exam_v1'"), true);
assert.equal(gaHtml.includes("var COACH_STATE='GA'"), true);
assert.equal(gaHtml.includes('ihub_coach_apikey_GA'), true);
assert.match(gaHtml, /ihub_coach_log_'\+COACH_STATE/);
assert.equal(gaHtml.includes("COACH_LS_KEY='ihub_coach_apikey',"), false);
assert.equal(gaHtml.includes('md_exam_v2'), false);
assert.equal(gaHtml.includes('va_exam_v5'), false);
assert.equal(gaHtml.includes("COACH_STATE='MD'"), false);
assert.equal(gaHtml.includes("COACH_STATE='VA'"), false);
assert.equal(gaHtml.includes('Maryland Life'), false);
assert.equal(gaHtml.includes('Prometric'), false);
assert.match(gaHtml, /Georgia Life, Accident & Sickness practice \(GA Exam Prep\)/);
assert.match(gaHtml, /Life, Accident &amp; Sickness combo/);
assert.equal(gaHtml.includes("'>Life &amp; Health</option>'"), false);
assert.equal(gaHtml.includes('GA_SYNC_OFF'), false);
assert.match(gaHtml, /var GA_SYNC_LIVE=true;/);
assert.equal(gaHtml.includes('Only the numbers in this report are sent'), false);
assert.match(gaHtml, /Your name and your progress report are sent/);
assert.match(gaHtml, /Team sending isn\\'t switched on yet/);
assert.match(gaHtml, /Did you know it, or did you guess\?/);
assert.match(gaHtml, /function askConfidence\(/);
assert.equal(/if\(ok&&typeof askConfidence/.test(gaHtml), false, 'GA asks on every answer');
assert.match(gaHtml, /_asked=askConfidence\(q,k,entry\.id,prevB,chosen\)===true/, 'GA always asks for confidence');
assert.match(gaHtml, /ok:picked===q\.correct/, 'GA prompt knows whether the answer was right');
assert.equal(/if\(!ok\)\{ext\.textContent/.test(gaHtml), false, 'GA wrong answers wait for the prompt');
assert.match(gaHtml, /function setConfidence\(/);
assert.match(gaHtml, /if\(guessed\)\{ r\.guessed/);
assert.match(gaHtml, /topicGuessed/);
assert.match(gaHtml, /Misconceptions/);
assert.match(gaHtml, /Guessed right:/);
assert.match(gaHtml, /Confidence answered: /);
assert.match(gaHtml, /Known accuracy: /);
assert.match(gaHtml, /BY OFFICIAL EXAM DOMAIN \(KNOWN ANSWERS\)/);
assert.match(gaHtml, /prog-note/);
assert.match(gaHtml, /viewport-fit=cover/, 'GA viewport-fit cover');
assert.equal(/maximum-scale/.test(gaHtml), false, 'GA allows pinch zoom');
assert.match(gaHtml, /safe-area-inset-bottom/, 'GA safe-area padding');
assert.match(gaHtml, /\.opt\.picked\{background:#e8f0fe;border-color:#1B6F50\}/, 'GA practice picked option style (light)');
assert.match(gaHtml, /\[data-theme="dark"\] \.opt\.picked\{background:#1e2b3d;border-color:#1B6F50\}/, 'GA practice picked option style (dark)');
assert.match(confidenceSource, /hint: function \(\) \{/, 'GA prompt hint ignores the result');
assert.match(gaHtml, /prefers-reduced-motion/, 'GA reduced motion respected');
assert.match(gaHtml, /aria-label',IHUB_CONF\.TEXT\.ariaLabel/, 'GA prompt group label');
assert.match(confidenceSource, /ariaLabel: 'Did you know this answer or guess\?'/, 'GA prompt label text');
assert.match(gaHtml, /note.setAttribute\('role','status'\)/, 'GA note status');
assert.match(gaHtml, /Practice misconceptions/, 'GA misconceptions button');
assert.match(gaHtml, /if\(picked&&!isC\)/, 'GA mock records misses only');
assert.match(confidenceSource, /Math\.min\(env\.days\[base\], ?1\)/, 'GA guessed due within a day');
assert.match(gaHtml, /Guessed this week: /, 'GA weekly guess line');
assert.match(gaHtml, /AMBIGUOUS QUESTIONS/, 'GA ambiguous question list');
assert.match(gaHtml, /conf-change/, 'GA confidence change button');
assert.match(gaHtml, /statHoldPush\(k\);/, 'GA header stats wait for every answer');
assert.equal(/if\(ok\)statHoldPush/.test(gaHtml), false, 'GA a wrong answer holds the header too');
assert.match(gaHtml, /statHoldClear\(ctx\.k\);/, 'GA reveal releases the header stats');
assert.match(gaHtml, /function confSkipped/, 'GA skip recorder');
assert.match(gaHtml, /skip\.setAttribute\('data-conf-skip','1'\)/, 'GA skip button carries the shared selector');
assert.match(gaHtml, /function confAbandonAll/, 'GA abandoned prompts resolved');
assert.match(gaHtml, /Q'\+\(prior\+i\+1\)/, 'GA question numbers do not repeat across sets');
assert.match(gaHtml, /Skipped the prompt: /, 'GA report skip line');
assert.match(gaHtml, /id="fc-no" type="button">Still learning<\/button>/, 'GA flashcard still learning grade');
assert.match(gaHtml, /id="fc-guess" type="button">Guessed it<\/button>/, 'GA flashcard guessed grade');
assert.match(gaHtml, /id="fc-yes" type="button">Knew it<\/button>/, 'GA flashcard known grade');
assert.equal(gaHtml.includes('data-fc-grade'), false, 'GA no dead grade attributes');
assert.equal(gaHtml.includes('>Got it</button>'), false, 'GA two-way card grade is gone');
assert.match(gaHtml, /function cardRecord\(t,conf\)/, 'GA card grade takes one confidence');
assert.match(gaHtml, /r\.lastConf=conf==='known'\?'knew':conf/, 'GA card confidence recorded');
assert.match(gaHtml, /conf==='guessed'\?1:SRS_DAYS\[r\.b\]/, 'GA guessed cards return tomorrow');
assert.match(gaHtml, /if\(!fcDeck\|\|window\.innerWidth>560\)return;/, 'GA card scroll stays on phones');
assert.match(gaHtml, /padding-bottom:calc\(72px \+ env\(safe-area-inset-bottom\)\)/, 'GA deck reserves one nav height');
assert.match(gaHtml, /function confCalibration/, 'GA calibration helper');
assert.match(gaHtml, /Answer and explanation stay hidden until you choose/, 'GA prompt hides the reveal');
assert.equal(/if\(!ok\)\{ext\.textContent=q\.explanation/.test(gaHtml), false, 'GA wrong answers now wait for the prompt');
assert.match(gaHtml, /if\(!_asked\)revealAnswered/, 'GA reveals if the prompt cannot be placed');
assert.match(gaHtml, /askConfidence\(q,k,entry\.id,prevB,chosen\)/, 'GA prompt gets the chosen letter');
assert.match(gaHtml, /function revealAnswered\(/, 'GA reveal helper');
assert.match(gaHtml, /function skipConfidence\(/, 'GA skip helper');
const mdSyncUrl = mdHtml.match(/var IHUB_SYNC_URL='([^']+)'/)[1];
assert.equal(gaHtml.includes(mdSyncUrl), true);
assert.match(indexHtml, /href="GA_Exam_Prep\.html"/);
assert.match(indexHtml, /ihub_team/);
assert.match(mdHtml, /const SK='md_exam_v2'/);
assert.match(vaHtml, /const SK='va_exam_v5'/);
assert.match(mdHtml, /var COACH_STATE='MD'/);
assert.match(vaHtml, /var COACH_STATE='VA'/);

function boot(search) {
  let html = gaHtml.replace(
    'boot();',
    'globalThis.__bank=BANK; globalThis.__outline=OUTLINE_WEIGHTS.slice(); globalThis.__tracks=TRACK_DEFS; globalThis.__lh=TRACK_LH; globalThis.__groups=TOPIC_GROUPS; globalThis.__gaTopics=GA_TOPICS; globalThis.__qdb=QDB; globalThis.__final=function(){return finalState;}; globalThis.__state=function(){return state;}; boot();'
  );
  const scripts = scriptsOf(html);
  function el(id) {
    return {
      style: {}, dataset: {}, className: '', innerHTML: '', textContent: '',
      value: (id === 'rev-topic' || id === 'rev-result') ? '' : '10', hidden: false,
      classList: { toggle() {}, add() {}, remove() {}, contains() { return false } },
      addEventListener() {}, appendChild(c) { return c; }, removeChild() {},
      setAttribute() {}, getAttribute() { return ''; }, focus() {},
      querySelector() { return el(); }, querySelectorAll() { return []; },
      parentNode: { removeChild() {}, insertBefore(c) { return c; } }
    };
  }
  const store = {};
  const localStorage = {
    getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; }
  };
  let fetches = 0;
  const els = {};
  const sandbox = {
    console, localStorage, document: {
      getElementById(id) { if (!els[id]) els[id] = el(id); return els[id]; }, querySelector() { return el(); }, querySelectorAll() { return []; },
      addEventListener() {}, createElement() { return el(); },
      documentElement: { setAttribute() {}, getAttribute() { return null; } },
      body: el(), readyState: 'complete'
    },
    navigator: { sendBeacon() { fetches += 1; throw new Error('beacon'); } },
    location: { search },
    fetch() { fetches += 1; throw new Error('fetch'); },
    setTimeout() { return 0; }, clearTimeout() {}, clearInterval() {}, setInterval() { return 0; },
    confirm() { return false; }, alert() {},
    URLSearchParams, Blob, Date, Math, JSON, Object, Array, String, Number, RegExp,
    parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent,
    addEventListener() {}, removeEventListener() {}, scrollTo() {}
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  for (const src of scripts) vm.runInContext(src, sandbox, { filename: 'GA_Exam_Prep.html' });
  sandbox.__fetches = () => fetches;
  sandbox.__store = store;
  return sandbox;
}

const page = boot('?team=qa-team');
assert.equal(page.COACH_STATE, 'GA');
assert.equal(page.GA_SYNC_OFF, undefined);
assert.equal(page.GA_SYNC_LIVE, true);
assert.equal(page.IHUB_SYNC_URL, mdSyncUrl);
assert.equal(page.__bank.length, 571);
assert.equal(page.__fetches(), 0);
page.syncSend(true);
page.syncBeacon();
assert.equal(page.__fetches(), 0, 'Georgia sync must not post before opt-in');
page.syncPaint();
const syncBox = page.document.getElementById('sync-box').innerHTML;
assert.match(syncBox, /Auto-send to your team lead/);
assert.match(syncBox, /Turn on/);
assert.equal(/isn't switched on yet/.test(syncBox), false);

let posted = null;
let beacons = 0;
page.fetch = function (url, opts) {
  posted = { url, body: opts.body };
  return Promise.resolve({ json() { return Promise.resolve({ ok: true, lead: 'Lead' }); } });
};
page.navigator.sendBeacon = function () { beacons += 1; return true; };
page.syncPut({ on: true, name: 'Ada', tried: 0 });
assert.ok(page.__store.ihub_sync_GA);
assert.equal(page.__store.ihub_sync_MD, undefined);
assert.equal(page.__store.ihub_sync_VA, undefined);
page.localStorage.setItem('ihub_track_GA', 'life');
page.trackApply();
page.syncSend(true);
assert.equal(posted.url, mdSyncUrl);
let payload = JSON.parse(posted.body);
assert.equal(payload.state, 'GA');
assert.equal(payload.exam, '12-GA-01');
assert.equal(payload.summary.track, 'Life 12-GA-01');
page.localStorage.setItem('ihub_track_GA', 'health');
page.trackApply();
page.syncSend(true);
payload = JSON.parse(posted.body);
assert.equal(payload.exam, '12-GA-02');
assert.equal(payload.summary.track, 'A&S 12-GA-02');
page.localStorage.setItem('ihub_track_GA', 'lh');
page.trackApply();
page.syncSend(true);
payload = JSON.parse(posted.body);
assert.equal(payload.exam, '12-GA-05');
assert.equal(payload.summary.track, 'Combo 12-GA-05');
page.syncBeacon();
assert.equal(beacons, 1);
posted = null;
beacons = 0;
page.GA_SYNC_LIVE = false;
page.syncSend(true);
page.syncBeacon();
assert.equal(posted, null);
assert.equal(beacons, 0);

const report = page.progReportText();
assert.match(report, /Georgia Life, Accident & Sickness practice/);
assert.match(report, /Team code: qa-team/);
assert.equal(/Maryland/.test(report), false);

page.save();
assert.ok(page.__store.ga_exam_v1, 'progress key');
assert.equal(page.__store.md_exam_v2, undefined);
assert.equal(page.__store.va_exam_v5, undefined);
assert.equal(page.__store.ihub_team, 'qa-team');
for (const key of Object.keys(page.__store)) {
  assert.equal(/md_exam|va_exam|ihub_sync_MD|ihub_sync_VA|ihub_plan_MD|ihub_plan_VA/.test(key), false, key);
}

const leak = /maryland|virginia|\bCOMAR\b|Title 38\.2|14 VAC/i;
for (const q of page.__bank) {
  const text = [q.question, q.explanation, ...Object.values(q.options)].join(' ');
  assert.equal(leak.test(text), false, q.question.slice(0, 80));
  assert.equal(q.provenance === 'reused-national-screened' || q.provenance === 'original-georgia', true);
  assert.ok(q.options.A && q.options.B && q.options.C && q.options.D);
  assert.ok('ABCD'.includes(q.correct));
}
const originals = page.__bank.filter((q) => q.provenance === 'original-georgia');
assert.equal(originals.length, 84);
assert.ok(originals.filter((q) => q.topic.startsWith('Georgia laws common')).length >= 27);
assert.ok(originals.filter((q) => q.topic.startsWith('Georgia rules for life')).length >= 7);
assert.ok(originals.filter((q) => q.topic.startsWith('Georgia rules for accident')).length >= 7);

function draw(weight, length) {
  if (!weight) return 0;
  return Math.max(1, Math.round(length * weight));
}
function pool(topics) {
  return page.__bank.filter((q) => topics.includes(q.topic)).length;
}
function checkTrack(def, length) {
  let sum = 0;
  for (const d of def.domains) {
    sum += d.weight;
    const n = draw(d.weight, length);
    const have = pool(d.topics);
    assert.ok(have >= n, `${def.label} ${d.name} draws ${n} from ${have}`);
  }
  assert.ok(Math.abs(sum - 1) < 1e-9, def.label + ' weights ' + sum);
}
checkTrack(page.__tracks.GA.life, 90);
checkTrack(page.__tracks.GA.health, 90);
checkTrack({ label: 'combo', domains: page.__outline }, 135);
assert.equal(page.__tracks.GA.life.items, 90);
assert.equal(page.__tracks.GA.life.minutes, 120);
assert.equal(page.__tracks.GA.health.items, 90);
assert.equal(page.__tracks.GA.health.minutes, 120);
assert.equal(page.__lh.items, 135);
assert.equal(page.__lh.minutes, 150);
assert.equal(Object.keys(page.__tracks).join(), 'GA');
assert.deepEqual(page.__gaTopics, page.__groups[2].topics.map((t) => t.label));
assert.equal(page.__gaTopics.length, 3);

page.setMode('ga');
const laws = page.getTopics();
assert.deepEqual(laws, page.__gaTopics);
for (const topic of laws) assert.match(topic, /^Georgia /);

page.localStorage.setItem('ihub_track_GA', 'life');
page.trackApply();
const lifeLaws = page.getTopics();
assert.equal(lifeLaws.includes('Georgia rules for accident and sickness only'), false);
assert.equal(lifeLaws.includes('Georgia rules for life insurance only'), true);
assert.equal(lifeLaws.every((t) => t.startsWith('Georgia ')), true);

page.localStorage.setItem('ihub_track_GA', 'health');
page.trackApply();
const healthLaws = page.getTopics();
assert.equal(healthLaws.includes('Georgia rules for life insurance only'), false);
assert.equal(healthLaws.includes('Georgia rules for accident and sickness only'), true);

page.setMode('random');
page.localStorage.setItem('ihub_track_GA', 'lh');
page.trackApply();
const mixed = page.getTopics();
assert.ok(mixed.includes('Life: types of policies and annuities'));
assert.ok(mixed.includes('Accident and sickness: types of policies'));
assert.equal(mixed.includes('Georgia rules for life insurance only'), true);

for (const mode of ['random', 'topic', 'weak', 'ga', 'srs', 'cards']) page.setMode(mode);
for (const tab of ['practice', 'review', 'final']) page.switchTab(tab);
page.generateQuestions();
page.startFinalExam(135);
assert.equal(page.__final().questions.length, 135);
assert.equal(page.__final().duration, 150);
page.startFinalExam(75);
assert.equal(page.__final().questions.length, Math.round(135 / 2));
page.localStorage.setItem('ihub_track_GA', 'life');
page.trackApply();
page.startFinalExam(135);
assert.equal(page.__final().questions.length, 90);
assert.equal(page.__final().duration, 120);
page.localStorage.setItem('ihub_track_GA', 'health');
page.trackApply();
page.startFinalExam(75);
assert.equal(page.__final().questions.length, 45);
assert.equal(page.__final().duration, 60);

const fresh = boot('');
fresh.save();
assert.notEqual(fresh.__store, page.__store);
assert.ok(fresh.__store.ga_exam_v1);
assert.equal(fresh.__store.md_exam_v2, undefined);
assert.equal(fresh.__store.ihub_team, undefined);
assert.equal(/Team code/.test(fresh.progReportText()), false);
assert.equal(fresh.__fetches(), 0);

function assertSitting(label, track, startLen, expectLen) {
  page.localStorage.setItem('ihub_track_GA', track);
  page.trackApply();
  page.startFinalExam(startLen);
  const qs = page.__final().questions;
  assert.equal(qs.length, expectLen, label + ' length');
  const seen = {};
  qs.forEach((q) => {
    assert.notEqual(q._dn, 'Mixed', label + ' mixed');
    assert.ok(q._dn, label + ' category');
    assert.equal(seen[q.question], undefined, label + ' duplicate');
    seen[q.question] = 1;
  });
}
assertSitting('life', 'life', 90, 90);
assertSitting('health', 'health', 90, 90);
assertSitting('combo', 'lh', 135, 135);

page.localStorage.setItem('ihub_track_GA', 'life');
page.trackApply();
page.__state().reviewHistory.push({
  topic: 'Georgia laws common to life and accident and sickness',
  question: 'Sample <b>question</b>',
  options: { A: 'a', B: 'b', C: 'c', D: 'd' },
  correct: 'A', userAnswer: 'A', isCorrect: true, explanation: 'because'
});
const pdfText = [];
let pdfName = '';
page.jspdf = { jsPDF: function () {
  return {
    internal: { getNumberOfPages() { return 1; } },
    setFontSize() {}, setFont() {}, setTextColor() {}, setFillColor() {}, setDrawColor() {},
    rect() {}, line() {}, addPage() {}, setPage() {},
    splitTextToSize(s) { return [String(s)]; },
    text(s) { pdfText.push(String(s)); },
    save(name) { pdfName = name; }
  };
}};
page.exportPDF();
assert.equal(pdfName, 'GA_Exam_Prep_Review.pdf');
assert.match(pdfText[0], /GA Exam Prep — Life only/);
assert.equal(/Maryland/.test(pdfText.join(' ')), false);

page.renderReview();
assert.match(page.document.getElementById('review-container').innerHTML, /&lt;b&gt;/);

for (const q of page.__bank) {
  assert.ok('ABCD'.includes(q.correct), q.question.slice(0, 40));
  const texts = ['A', 'B', 'C', 'D'].map((k) => q.options[k]);
  assert.equal(new Set(texts).size, 4, q.question.slice(0, 60));
}
const deductible = page.__bank.find((q) => q.question.startsWith('A health plan has a $1,500 individual deductible'));
assert.equal(deductible.correct, 'C');
assert.equal(deductible.options.C, '$3,200');
const keyPerson = page.__bank.find((q) => q.question.includes('pays the business if an owner or partner'));
assert.equal(keyPerson.correct, 'A');
assert.match(keyPerson.options.A, /Key person disability/);
const chapter30 = page.__bank.find((q) => q.question.includes('end of Chapter 33-30'));
assert.equal(chapter30.correct, 'A');
assert.match(chapter30.options.A, /33-30-28 and 33-30-29 have no enacted text/);
assert.equal(page.__bank.length, 571);

assert.equal(/length:\s*140|__finalLen=140|\|\|140|140 q/.test(gaHtml), false);
assert.match(gaHtml, /Half-length practice exam/);
assert.match(gaHtml, /Full-length exam \(timed like the real test\)/);
function labelsFor(track) {
  page.localStorage.setItem('ihub_track_GA', track);
  page.trackApply();
  page.trackFinalLabels();
  return {
    full: page.document.getElementById('final-150').innerHTML,
    half: page.document.getElementById('final-75').innerHTML
  };
}
const lifeLabels = labelsFor('life');
const healthLabels = labelsFor('health');
const comboLabels = labelsFor('lh');
assert.equal(lifeLabels.full, 'Full practice sim (90 q &middot; 120 min)');
assert.equal(lifeLabels.half, 'Shorter practice (45 q &middot; 60 min)');
assert.equal(healthLabels.full, lifeLabels.full);
assert.equal(healthLabels.half, lifeLabels.half);
assert.equal(comboLabels.full, 'Full practice sim (135 q &middot; 150 min)');
assert.equal(comboLabels.half, 'Shorter practice (68 q &middot; 76 min)');
labelsFor('life');
assert.equal(page.document.getElementById('final-150').innerHTML, lifeLabels.full);

const gs = read('apps-script/live/user_progress.gs');
const claspUrl = new URL('apps-script/live/.clasp.json', root);
if (fs.existsSync(claspUrl)) {
  const clasp = JSON.parse(fs.readFileSync(claspUrl, 'utf8'));
  assert.equal(clasp.scriptId, '1lmwo8X8yWRHlt3xlIQVq_pfODLmXAktrmhGusopHLvcerdJGPLI7N3bk');
  assert.equal(clasp.rootDir, '.');
}
assert.match(gs, /st !== 'MD' && st !== 'VA' && st !== 'GA'/);
assert.match(gs, /if \(rec\['State'\] !== 'GA'\) return row;/);
assert.match(gs, /return row\.map\(gaWrite\);/);
assert.match(gs, /if \(st === 'GA'\) row = row\.map\(gaWrite\);/);
assert.match(gs, /if \(iState >= 0 && v\[i\]\[iState\] === 'GA'\) flat = asText\(flat\);/);
assert.match(gs, /function cleanupGeorgiaTestRows/);
assert.match(gs, /removed = cleanupGeorgiaTestRows\(\)/);
assert.match(gs, /values\[i\]\[iN\] === '=Sync test'/);
assert.match(gs, /getFormula\(\) !== ''/);
assert.equal(gs.includes("insertSheet('Georgia')"), false);
assert.equal(gs.includes('function handleGeorgia_'), false);
assert.equal(gs.includes('GA_SYNC_PROPOSED'), false);
const cellFn = gs.slice(gs.indexOf('function oneLine'), gs.indexOf('function tidyRows'))
  + gs.slice(gs.indexOf('function asText'), gs.indexOf('/* One row per person per exam date'));
const cellBox = { String, Object, Date };
vm.runInNewContext(cellFn + '\nthis.asText=asText; this.gaWrite=gaWrite; this.oneLine=oneLine;', cellBox);
assert.equal(cellBox.asText('=cmd'), "'=cmd");
assert.equal(cellBox.asText('+1'), "'+1");
assert.equal(cellBox.asText('-1'), "'-1");
assert.equal(cellBox.asText('@sum'), "'@sum");
assert.equal(cellBox.asText('\t1'), "'\t1");
assert.equal(cellBox.asText('\r1'), "'\r1");
assert.equal(cellBox.asText('Ada'), 'Ada');
assert.equal(cellBox.asText(3), 3);
assert.equal(cellBox.asText(''), '');
assert.equal(cellBox.gaWrite('=X\nY'), "'=X | Y");
assert.equal(cellBox.gaWrite('Ada\nBee'), 'Ada | Bee');
assert.equal(cellBox.gaWrite(3), 3);
assert.equal(cellBox.oneLine('=X\nY'), '=X | Y');

(function confidenceChecks() {
  const q = page.__bank[0];
  const id = page.qid(q);
  const st = page.__state();

  page.srsAll()[id] = { b: 2, seen: 2, missed: 0, due: 0 };
  page.srsRecord(q, true, false);
  assert.equal(page.srsGet(q).b, 3, 'GA known correct advances');
  page.srsAll()[id] = { b: 2, seen: 2, missed: 0, due: 0 };
  page.srsRecord(q, true, true);
  assert.equal(page.srsGet(q).b, 2, 'GA guessed correct does not advance');
  assert.equal(page.srsGet(q).guessed, 1, 'GA guess counted on the record');
  page.srsRecord(q, false);
  assert.equal(page.srsGet(q).b, 0, 'GA a miss still resets');

  st.total = 40;
  st.topicScores = {};
  st.topicGuessed = {};
  const topic = page.__outline[0].topics[0];
  st.topicScores[topic] = { total: 20, correct: 20 };
  const before = page.readiness();
  assert.ok(before && before.practice > 0, 'GA readiness available');
  st.topicGuessed[topic] = 10;
  const after = page.readiness();
  assert.ok(after.practice < before.practice, 'GA guessed answers lower readiness');
  assert.equal(page.totalGuessed(), 10, 'GA totalGuessed');
  assert.match(page.progReportText(), /Guessed right: 10 /, 'GA report line');
  assert.ok(page.getWeak().indexOf(topic) >= 0, 'GA guessed topic counts as weak');
  const rankRow = page.todayRank().filter(function (r) { return r.d.topics.indexOf(topic) >= 0; })[0];
  assert.equal(rankRow && rankRow.pct, 50, 'GA guessed answers lower the today rank');
  const domRow = page.progDomains().filter(function (d) { return d.total > 0; })[0];
  assert.equal(domRow && domRow.pct, 50, 'GA domain table uses known answers');
  assert.equal(domRow && domRow.correct, 10, 'GA domain row counts known answers');
  const reportText = page.progReportText();
  const domLine = reportText.split('\n').filter(function (l) { return l.indexOf(domRow.name) >= 0 && l.indexOf('(10/20)') >= 0; })[0];
  assert.ok(domLine && domLine.indexOf('50%') >= 0, 'GA by-domain line excludes guesses');
  const focus = reportText.slice(reportText.indexOf('FOCUS NEXT'));
  assert.ok(focus.indexOf(domRow.name + ' - 50%') >= 0, 'GA FOCUS NEXT uses known answers');

  const hist = st.reviewHistory;
  hist.length = 0;
  const base = { topic: 'T', options: { A: 'a', B: 'b', C: 'c', D: 'd' }, correct: 'A', explanation: 'e', ts: 1 };
  hist.push({ ...base, id: 1, question: 'solid one', userAnswer: 'A', isCorrect: true, conf: 'knew' });
  hist.push({ ...base, id: 2, question: 'guessed one', userAnswer: 'A', isCorrect: true, conf: 'guessed' });
  hist.push({ ...base, id: 3, question: 'missed one', userAnswer: 'B', isCorrect: false, conf: null });
  page.document.getElementById('rev-result').value = 'mis';
  page.renderReview();
  const review = page.document.getElementById('review-container').innerHTML;
  assert.match(review, /guessed one/, 'GA misconceptions includes guesses');
  assert.match(review, /missed one/, 'GA misconceptions includes misses');
  assert.equal(/solid one/.test(review), false, 'GA misconceptions excludes solid answers');
  assert.match(review, /rev-guess/, 'GA guessed tag');
  page.document.getElementById('rev-result').value = '';
  page.renderReview();

  hist.length = 0;
  hist.push({ ...base, id: 'g1', question: 'guess undo', userAnswer: 'A', isCorrect: true, conf: null });
  st.topicGuessed = {};
  page.srsAll()[id] = { b: 2, seen: 2, missed: 0, due: 0 };
  const ctx = { q: q, prevB: 1, id: 'g1', k: 'zz', done: false, ok: true };
  page.setConfidence('guessed', ctx);
  assert.equal(page.srsGet(q).b, 1, 'GA guessed undoes the advance');
  assert.equal(hist[0].conf, 'guessed', 'GA review entry marked guessed');
  assert.equal(st.topicGuessed[q.topic], 1, 'GA topic guess counted');
  page.setConfidence('guessed', ctx);
  assert.equal(st.topicGuessed[q.topic], 1, 'GA confidence applies once');

  st.topicGuessed = {};
  page.srsAll()[id] = { b: 2, seen: 2, missed: 0, due: 0 };
  const cctx = { q: q, prevB: 1, id: 'c1', k: 'cz', done: false, ok: true };
  page.setConfidence('guessed', cctx);
  assert.equal(page.srsGet(q).b, 1, 'GA change starts from the guess');
  page.setConfidence('knew', cctx);
  assert.equal(page.srsGet(q).b, 2, 'GA change to knew restores the advance');
  assert.equal(page.srsGet(q).guessed, 0, 'GA change to knew removes the guess count');
  assert.equal(st.topicGuessed[q.topic] || 0, 0, 'GA change to knew clears the topic guess');
  assert.equal(page.srsGet(q).lastConf, 'knew', 'GA change stores the new confidence');
  page.setConfidence('guessed', cctx);
  assert.equal(page.srsGet(q).b, 1, 'GA change back to guessed undoes the advance');
  assert.equal(page.srsGet(q).guessed, 1, 'GA change back to guessed counts once');

  const fakeOpts = ['A', 'B', 'C', 'D'].map(function (l) {
    const s = new Set();
    return { getAttribute() { return l; }, classList: { add(c) { s.add(c); }, remove(c) { s.delete(c); }, contains(c) { return s.has(c); } }, disabled: false };
  });
  const fakeEx = { style: {} }, fakeExt = { textContent: '' };
  const prompt = { parentNode: { removeChild() {} } };
  const realGet = page.document.getElementById.bind(page.document);
  page.document.getElementById = function (id) {
    if (id === 'o-fake') return { querySelectorAll() { return fakeOpts; } };
    if (id === 'ex-fake') return fakeEx;
    if (id === 'ext-fake') return fakeExt;
    if (id === 'conf-fake') return prompt;
    return realGet(id);
  };
  page.revealAnswered({ k: 'fake', q: q, picked: q.correct });
  assert.equal(fakeExt.textContent, q.explanation, 'GA reveal writes the explanation');
  assert.equal(fakeEx.style.display, 'block', 'GA reveal shows the explanation block');
  assert.equal(fakeOpts.find(function (o) { return o.getAttribute() === q.correct; }).classList.contains('correct'), true, 'GA reveal marks the correct option');
  page.skipConfidence({ k: 'fake', q: q, picked: q.correct });
  assert.equal(fakeExt.textContent, q.explanation, 'GA skip still reveals the explanation');
  page.document.getElementById = realGet;

  hist.length = 0;
  hist.push({ ...base, id: 'k1', question: 'knew one', userAnswer: 'A', isCorrect: true, conf: null });
  st.topicGuessed = {};
  page.srsAll()[id] = { b: 1, seen: 1, missed: 0, due: 0 };
  const kctx = { q: q, prevB: 1, id: 'k1', k: 'kz', done: false, ok: true };
  st.confAsked = 1;
  st.confAnswered = 0;
  page.setConfidence('knew', kctx);
  assert.equal(st.confAnswered, 1, 'GA confidence answered counted');
  assert.match(page.progReportText(), /Confidence answered: 1 of 1 \(100%\)/, 'GA adoption line');
  assert.equal(page.srsGet(q).b, 1, 'GA knew leaves the box alone');
  assert.equal(hist[0].conf, 'knew', 'GA knew recorded');
  assert.equal(st.topicGuessed[q.topic], undefined, 'GA knew is not a guess');

  const high = page.__bank[20];
  page.srsAll()[page.qid(high)] = { b: 4, seen: 4, missed: 0, due: 0 };
  page.setConfidence('guessed', { q: high, prevB: 4, id: 'h4', k: 'hz', done: false, ok: true });
  const hr = page.srsGet(high);
  assert.equal(hr.b, 4, 'GA guessed high box is kept');
  assert.equal(hr.lastConf, 'guessed', 'GA last confidence is stored');
  const highDays = (hr.due - Date.now()) / 86400000;
  assert.ok(highDays >= 0 && highDays <= 1.01, 'GA guessed high box is due within a day, got ' + highDays);

  /* The mirrors are derived from the whole SRS store, so this block starts
     from an empty one. */
  const fresh = page.__bank[3];
  Object.keys(page.srsAll()).forEach((k) => delete page.srsAll()[k]);
  page.srsRecord(fresh, true);
  const fctx = { q: fresh, prevB: null, id: 'f1', k: 'fz', done: false, ok: true };
  page.GA_SYNC_LIVE = true;
  const syncBodies = [];
  page.fetch = function (url, opts) { syncBodies.push(opts && opts.body); return { then: function () { return this; }, catch: function () { return this; } }; };
  page.syncPut({ on: true, name: 'Ada', sentTotal: st.total, sentExams: 0, tried: Date.now() });
  st.topicGuessed = {};
  page.setConfidence('guessed', fctx);
  assert.equal(syncBodies.length, 1, 'GA a guess sends its own sync');
  assert.equal(JSON.parse(syncBodies[0]).summary.guessed, 1, 'GA forced sync carries the guess');
  assert.equal(typeof JSON.parse(syncBodies[0]).summary.guessed7d, 'number', 'GA sync carries the weekly guess count');
  assert.equal(typeof JSON.parse(syncBodies[0]).summary.ambiguous, 'number', 'GA sync carries the ambiguous count');
  assert.equal(page.srsGet(fresh).b, 0, 'GA guessed first answer returns to box 0');
  assert.equal(page.srsGet(fresh).guessed, 1, 'GA guessed first answer counted');

  const mis = page.__bank[21], guessed = page.__bank[23], solid = page.__bank[22];
  page.srsAll()[page.qid(mis)] = { b: 1, seen: 1, missed: 1, due: 0 };
  page.srsAll()[page.qid(guessed)] = { b: 2, seen: 2, missed: 0, due: 0, lastConf: 'guessed' };
  page.srsAll()[page.qid(solid)] = { b: 3, seen: 3, missed: 0, due: 0, lastConf: 'knew' };
  const misSet = page.misconceptionQs().map(function (x) { return x.question; });
  assert.ok(misSet.includes(mis.question), 'GA misconceptions include an old miss');
  assert.ok(misSet.includes(guessed.question), 'GA misconceptions include a guess');
  assert.equal(misSet.includes(solid.question), false, 'GA misconceptions exclude known answers');

  const mq = page.__bank[24];
  page.srsAll()[page.qid(mq)] = { b: 2, seen: 2, missed: 0, due: 0 };
  const fs = page.__final();
  fs.questions = [Object.assign({}, mq, { _unscored: false, _dk: '1' })];
  fs.answers = { 0: mq.correct };
  fs.submitted = false;
  fs.timerId = null;
  try { page.submitFinalExam(); } catch (e) {}
  assert.equal(page.srsGet(mq).b, 2, 'GA mock correct does not advance the box');
  fs.submitted = false;
  fs.questions = [Object.assign({}, mq, { _unscored: false, _dk: '1' })];
  fs.answers = { 0: 'Z' };
  try { page.submitFinalExam(); } catch (e) {}
  assert.equal(page.srsGet(mq).b, 0, 'GA mock miss still resets the box');

  hist.length = 0;
  const now = Date.now();
  hist.push({ ...base, id: 'w1', conf: 'guessed', ts: now - 86400000 });
  hist.push({ ...base, id: 'w2', conf: null, ts: now - 2 * 86400000 });
  hist.push({ ...base, id: 'w3', conf: 'guessed', ts: now - 8 * 86400000 });
  assert.match(page.progReportText(), /Guessed this week: 1 of 2 \(50%\)/, 'GA weekly guess rate');
  const ambQ = page.__bank[25], cleanQ = page.__bank[26];
  page.srsAll()[page.qid(ambQ)] = { b: 1, seen: 1, missed: 2, due: 0, guessed: 1 };
  page.srsAll()[page.qid(cleanQ)] = { b: 1, seen: 1, missed: 0, due: 0, guessed: 1 };
  const ambText = page.progReportText();
  assert.match(ambText, /AMBIGUOUS QUESTIONS/, 'GA ambiguous section');
  assert.ok(ambText.includes(ambQ.question.slice(0, 90)), 'GA ambiguous item listed');
  assert.equal(ambText.includes(cleanQ.question.slice(0, 90)), false, 'GA single flag is not ambiguous');

  st.total = 40;
  st.topicScores = {}; st.topicGuessed = {};
  st.topicScores[topic] = { total: 5, correct: 5 };
  st.topicGuessed[topic] = 9;
  const floor = page.readiness();
  assert.ok(floor && floor.practice >= 0, 'GA readiness never goes negative');

  /* The header stays put until the confidence choice or Skip reveals the answer. */
  const holdQ = page.__bank[5];
  st.total = 0; st.correct = 0; st.streak = 0;
  st.topicScores = {}; st.topicGuessed = {};
  hist.length = 0;
  page.__qdb['hold-0'] = holdQ;
  page.srsAll()[page.qid(holdQ)] = { b: 1, seen: 1, missed: 0, due: 0 };
  const realAskHold = page.askConfidence;
  page.askConfidence = function () { return true; };
  page.ans(null, holdQ.correct, holdQ.correct, 'hold-0');
  assert.equal(page.document.getElementById('stat-correct').textContent, 0, 'GA header Correct waits for the choice');
  assert.equal(page.document.getElementById('stat-total').textContent, 0, 'GA header Done waits for the choice');
  assert.equal(page.document.getElementById('stat-pct').textContent, '\u2014', 'GA header Score waits for the choice');
  assert.equal(page.document.getElementById('stat-streak').textContent, 0, 'GA header Streak waits for the choice');
  page.skipConfidence({ k: 'hold-0', q: holdQ, picked: holdQ.correct, ok: true, prevB: 1 });
  page.askConfidence = realAskHold;
  assert.equal(page.srsGet(holdQ).b, 1, 'GA skip undoes the advance');
  assert.ok(page.srsGet(holdQ).due - Date.now() <= 86400000 + 60000, 'GA a skipped question returns within a day');
  assert.equal(page.srsGet(holdQ).lastConf, 'skipped', 'GA skip records its confidence on the question');
  assert.equal(page.document.getElementById('stat-correct').textContent, 1, 'GA skip releases header Correct');
  assert.equal(page.document.getElementById('stat-total').textContent, 1, 'GA skip releases header Done');
  assert.equal(page.document.getElementById('stat-pct').textContent, '100%', 'GA skip releases header Score');
  assert.equal(page.document.getElementById('stat-streak').textContent, 1, 'GA skip releases header Streak');

  /* A wrong answer asks too, holds the header, and releases on Skip. The mirrors
     are derived from the whole SRS store, so this block starts from an empty
     one and leaves the skip above out of it. */
  const wrongQ = page.__bank[6];
  st.total = 0; st.correct = 0; st.streak = 0;
  st.topicScores = {}; st.topicGuessed = {}; st.topicSkipped = {}; st.confAsked = 0; st.confAnswered = 0; st.confSkipped = 0;
  hist.length = 0;
  Object.keys(page.srsAll()).forEach((k) => delete page.srsAll()[k]);
  const realAsk = page.askConfidence;
  const asked = [];
  page.askConfidence = function (q, k, id, prevB, picked) { asked.push({ q: q, k: k, picked: picked }); return true; };
  page.srsAll()[page.qid(wrongQ)] = { b: 2, seen: 2, missed: 0, due: 0 };
  page.__qdb['wrong-0'] = wrongQ;
  const badPick = wrongQ.correct === 'A' ? 'B' : 'A';
  page.ans(null, badPick, wrongQ.correct, 'wrong-0');
  assert.equal(asked.length, 1, 'GA a wrong answer asks for confidence');
  assert.equal(asked[0].picked, badPick, 'GA the prompt gets the wrong pick');
  assert.equal(st.confAsked, 1, 'GA a wrong answer counts as asked');
  assert.equal(page.srsGet(wrongQ).b, 0, 'GA the miss resets the box at once');
  assert.equal(page.document.getElementById('stat-total').textContent, 0, 'GA header Done waits on a wrong answer');
  assert.equal(page.document.getElementById('stat-correct').textContent, 0, 'GA header Correct stays put');
  assert.equal(page.document.getElementById('stat-streak').textContent, 0, 'GA header Streak stays put');
  const wrongEntry = hist[hist.length - 1];
  page.skipConfidence({ k: 'wrong-0', q: wrongQ, picked: badPick, id: wrongEntry.id });
  assert.equal(page.document.getElementById('stat-total').textContent, 1, 'GA skip releases header Done after a wrong answer');
  assert.equal(page.document.getElementById('stat-correct').textContent, 0, 'GA a wrong answer never counts as Correct');
  assert.equal(st.confSkipped, 1, 'GA a skipped prompt is counted');
  assert.equal(st.topicSkipped[wrongQ.topic], undefined, 'GA a skipped miss is not a skipped known answer');
  assert.equal(wrongEntry.conf, 'skipped', 'GA the skipped entry is marked skipped');

  /* Choosing guessed on a miss records the confidence without a second penalty. */
  page.srsAll()[page.qid(wrongQ)] = { b: 0, seen: 1, missed: 1, due: 0 };
  st.topicGuessed = {};
  hist.length = 0;
  page.__qdb['wrong-1'] = wrongQ;
  page.ans(null, badPick, wrongQ.correct, 'wrong-1');
  const missEntry = hist[hist.length - 1];
  page.setConfidence('guessed', { q: wrongQ, prevB: 2, id: missEntry.id, k: 'wrong-1', done: false, picked: badPick, ok: false });
  assert.equal(page.srsGet(wrongQ).b, 0, 'GA a guessed miss keeps the box');
  assert.equal(page.srsGet(wrongQ).guessed, undefined, 'GA a guessed miss is not a right guess');
  assert.equal(st.topicGuessed[wrongQ.topic], undefined, 'GA a guessed miss is not subtracted from known answers');
  assert.equal(missEntry.conf, 'guessed', 'GA the missed entry is marked guessed');
  assert.equal(st.confAnswered, 1, 'GA the wrong-answer choice counts as answered');
  page.setConfidence('knew', { q: wrongQ, prevB: 2, id: missEntry.id, k: 'wrong-1', done: true, picked: badPick, ok: false });
  assert.equal(page.srsGet(wrongQ).b, 0, 'GA marking a miss known keeps the miss');
  assert.equal(missEntry.conf, 'knew', 'GA the change updates the missed entry');
  page.askConfidence = realAsk;

  /* A prompt left behind when a new set starts releases its hold and is counted. */
  st.total = 0; st.correct = 0; st.streak = 0;
  st.topicScores = {}; st.topicGuessed = {}; st.topicSkipped = {}; st.confAsked = 0; st.confAnswered = 0; st.confSkipped = 0;
  hist.length = 0;
  page.askConfidence = function () { return true; };
  page.__qdb['ghost-0'] = wrongQ;
  page.ans(null, wrongQ.correct, wrongQ.correct, 'ghost-0');
  assert.equal(page.document.getElementById('stat-correct').textContent, 0, 'GA header holds the abandoned answer');
  const ghostEntry = hist[hist.length - 1];
  page.confOpen['ghost-0'] = { ctx: { q: wrongQ, k: 'ghost-0', id: ghostEntry.id, ok: true } };
  const ghostBox = page.srsGet(wrongQ).b;
  page.confAbandonAll(true);
  assert.equal(page.srsGet(wrongQ).b, ghostBox, 'GA an abandoned prompt leaves the schedule alone');
  assert.equal(st.confSkipped, 1, 'GA an abandoned prompt is counted as skipped');
  assert.equal(ghostEntry.conf, 'skipped', 'GA an abandoned entry is marked skipped');
  assert.equal(st.topicSkipped[wrongQ.topic], 1, 'GA an abandoned known answer stops counting as known');
  assert.equal(page.srsGet(wrongQ).skips, 1, 'GA the abandoned skip is remembered on the question');
  assert.equal(page.document.getElementById('stat-correct').textContent, 1, 'GA abandoning releases the header');
  page.askConfidence = realAsk;

  /* A skipped question stops penalising the student once it is answered and marked known.
     The mirrors are derived, so this block starts from an empty SRS store. */
  st.total = 0; st.correct = 0; st.streak = 0;
  st.topicGuessed = {}; st.topicSkipped = { [wrongQ.topic]: 2 }; st.confAsked = 0; st.confAnswered = 0; st.confSkipped = 0;
  hist.length = 0;
  hist.push({ ...base, id: 'kp', topic: wrongQ.topic, question: wrongQ.question, userAnswer: wrongQ.correct, isCorrect: true, conf: null });
  Object.keys(page.srsAll()).forEach((k) => delete page.srsAll()[k]);
  page.srsAll()[page.qid(wrongQ)] = { b: 2, seen: 3, missed: 0, due: 0, lastConf: 'knew', skips: 2 };
  page.setConfidence('knew', { q: wrongQ, prevB: 2, id: 'kdec', k: 'kdec', done: false, ok: true, picked: wrongQ.correct });
  assert.equal(st.topicSkipped[wrongQ.topic] || 0, 0, 'GA old skips stop counting when the question is known');
  assert.equal(page.srsGet(wrongQ).skips, 0, 'GA the skip record is cleared');
  assert.equal(page.knownCorrect(wrongQ.topic), 1, 'GA a known answer lifts the skip penalty');

  /* Calibration pairs a stated confidence with the next attempt on that question. */
  hist.length = 0;
  hist.push({ id: 'c1', question: 'same one', userAnswer: 'A', isCorrect: true, conf: 'knew', topic: 'T', options: { A: 'a' }, correct: 'A', explanation: 'e', ts: 1 });
  hist.push({ id: 'c2', question: 'same one', userAnswer: 'A', isCorrect: true, conf: null, topic: 'T', options: { A: 'a' }, correct: 'A', explanation: 'e', ts: 2 });
  hist.push({ id: 'c3', question: 'guess one', userAnswer: 'B', isCorrect: false, conf: 'guessed', topic: 'T', options: { A: 'a' }, correct: 'A', explanation: 'e', ts: 3 });
  hist.push({ id: 'c4', question: 'guess one', userAnswer: 'A', isCorrect: true, conf: null, topic: 'T', options: { A: 'a' }, correct: 'A', explanation: 'e', ts: 4 });
  const gcal = page.confCalibration();
  assert.equal(gcal.knewN, 1, 'GA calibration counts a knew claim');
  assert.equal(gcal.knewRight, 1, 'GA calibration follows a knew claim');
  assert.equal(gcal.guessN, 1, 'GA calibration counts a guess claim');
  assert.equal(gcal.guessRight, 1, 'GA calibration sees the right next try after a guess');
  assert.match(page.progReportText(), /Said guessed, next try right: 1 of 1 \(100%\)/, 'GA report shows calibration');

  const persisted = Object.keys(page.__store).map(function (k) {
    try { return JSON.parse(page.__store[k]); } catch (e) { return null; }
  }).filter(function (v) { return v && v.topicGuessed; })[0];
  assert.ok(persisted, 'GA topicGuessed saved');
})();


/* MF2 and MF6: a later miss, and a Skip after an earlier miss or guess, stay in
   Practice misconceptions. */
(function gaMisconceptionChecks() {
  const st = page.__state();
  const hist = st.reviewHistory;
  const clear = () => {
    Object.keys(page.srsAll()).forEach((k) => delete page.srsAll()[k]);
    hist.length = 0;
    st.topicGuessed = {}; st.topicSkipped = {};
  };
  const inMis = (q) => page.misconceptionQs().some(function (x) { return x.question === q.question; });
  const entry = (q, ok) => {
    const e = { id: 'mis-' + hist.length + '-' + q.question.slice(0, 6), topic: q.topic, question: q.question, userAnswer: ok ? q.correct : 'Z', isCorrect: ok, conf: null, ts: Date.now() };
    hist.push(e); return e;
  };

  const qKnew = page.__bank[30];
  clear();
  let id = page.qid(qKnew), e = entry(qKnew, true);
  page.srsRecord(qKnew, true, false);
  page.setConfidence('knew', { id: e.id, q: qKnew, prevB: 0, k: 'ga-mk', ok: true, done: false });
  assert.equal(page.srsAll()[id].lastConf, 'knew', 'GA knew is recorded on the question');
  page.srsRecord(qKnew, false);
  assert.equal(page.srsAll()[id].lastConf, 'missed', 'GA a later miss replaces knew');
  assert.ok(inMis(qKnew), 'GA knew-then-miss stays in misconceptions');

  const qSkip = page.__bank[31];
  clear();
  id = page.qid(qSkip); e = entry(qSkip, true);
  page.srsRecord(qSkip, true, false);
  page.confSkipped({ id: e.id, q: qSkip, prevB: 0, ok: true }, true);
  assert.equal(page.srsAll()[id].lastConf, 'skipped', 'GA a skip on a fresh right answer is skipped');
  page.srsRecord(qSkip, false);
  assert.ok(inMis(qSkip), 'GA skipped-then-miss stays in misconceptions');

  const qWrong = page.__bank[32];
  clear();
  page.srsRecord(qWrong, false);
  e = entry(qWrong, false);
  page.setConfidence('guessed', { id: e.id, q: qWrong, prevB: null, k: 'ga-mw', ok: false, done: false });
  assert.equal(page.srsAll()[page.qid(qWrong)].lastConf, 'guessed', 'GA a guessed miss records guessed');
  assert.ok(inMis(qWrong), 'GA wrong+guessed stays in misconceptions');

  const qMissSkip = page.__bank[33];
  clear();
  page.srsRecord(qMissSkip, false);
  e = entry(qMissSkip, true);
  page.srsRecord(qMissSkip, true, false);
  page.confSkipped({ id: e.id, q: qMissSkip, prevB: 0, ok: true }, true);
  assert.equal(page.srsAll()[page.qid(qMissSkip)].lastConf, 'missed', 'GA a skip after a miss keeps the miss');
  assert.ok(inMis(qMissSkip), 'GA miss-then-right+Skip stays in misconceptions');

  const qGuessSkip = page.__bank[34];
  clear();
  page.srsRecord(qGuessSkip, true, false);
  e = entry(qGuessSkip, true);
  page.setConfidence('guessed', { id: e.id, q: qGuessSkip, prevB: 0, k: 'ga-mg', ok: true, done: false });
  assert.equal(page.srsAll()[page.qid(qGuessSkip)].lastConf, 'guessed', 'GA guessed-right records guessed');
  page.srsRecord(qGuessSkip, true, false);
  page.confSkipped({ id: entry(qGuessSkip, true).id, q: qGuessSkip, prevB: 1, ok: true }, true);
  assert.equal(page.srsAll()[page.qid(qGuessSkip)].lastConf, 'guessed', 'GA a skip after a guessed-right keeps the guess');
  assert.ok(inMis(qGuessSkip), 'GA guessed-then-right+Skip stays in misconceptions');
  clear();
})();

/* MF3: starting flashcards releases the header hold the open prompt left. */
(function gaFcStartHold() {
  const st = page.__state();
  const q = page.__bank[35];
  st.total = 0; st.correct = 0; st.streak = 0; st.topicScores = {}; st.topicGuessed = {}; st.topicSkipped = {};
  st.reviewHistory.length = 0;
  Object.keys(page.srsAll()).forEach((k) => delete page.srsAll()[k]);
  const realAsk = page.askConfidence;
  page.askConfidence = function () { return true; };
  page.__qdb['fc-hold-0'] = q;
  page.ans(null, q.correct, q.correct, 'fc-hold-0');
  assert.equal(page.document.getElementById('stat-total').textContent, 0, 'GA header holds the answered question');
  page.fcStart();
  assert.equal(page.statHold.length, 0, 'GA fcStart releases the header hold');
  assert.equal(page.document.getElementById('stat-total').textContent, st.total, 'GA Done matches total after fcStart');
  page.askConfidence = realAsk;
})();

/* SF1: the progress report counts days from the checkpoint and the log. */
(function gaDaysRollover() {
  const st = page.__state();
  const savedBase = st.base, savedHist = st.reviewHistory;
  st.base = { n: 0, correct: 0, byTopic: {}, days: { '2025-12-1': 1 } };
  st.reviewHistory = [{ topic: page.__bank[0].topic, isCorrect: true, ts: Date.UTC(2026, 0, 2) }];
  try {
    assert.equal(page.progDaysStudied(), 2, 'GA days studied counts the trimmed checkpoint and the log');
  } finally {
    st.base = savedBase; st.reviewHistory = savedHist;
  }
})();

const cards = page.__state();
cards.cards = {};
const probe = '__card_probe__';
page.cardRecord(probe, 'known');
assert.equal(page.cardGet(probe).b, 1, 'GA a known card advances a box');
page.cardRecord(probe, 'guessed');
assert.equal(page.cardGet(probe).b, 0, 'GA a guessed card starts again');
assert.equal(page.cardGet(probe).lastConf, 'guessed', 'GA a guessed card records the guess');
assert.ok(page.cardGet(probe).due > Date.now() + 23 * 3600000, 'GA a guessed card returns tomorrow');
page.cardRecord(probe, 'learning');
assert.equal(page.cardGet(probe).lastConf, 'learning', 'GA still learning is recorded');
assert.equal(page.cardGet(probe).missed, 1, 'GA still learning counts a miss');
assert.ok(page.cardGet(probe).due <= Date.now(), 'GA still learning comes back now');

cards.cards = {};
page.fcStart();
assert.equal(page.fcDeck.list.length, 10, 'GA a card deck starts');
const firstC = page.fcDeck.list[0].term, secondC = page.fcDeck.list[1].term, thirdC = page.fcDeck.list[2].term;
page.fcFlip();
page.fcGrade('guessed');
assert.equal(page.cardGet(firstC).b, 0, 'GA the deck records a guess');
page.fcFlip();
page.fcGrade('known');
assert.equal(page.cardGet(secondC).b, 1, 'GA the deck records a known card');
page.fcFlip();
page.fcGrade('learning');
assert.equal(page.cardGet(thirdC).missed, 1, 'GA the deck records still learning');
while (page.fcDeck.i < page.fcDeck.list.length) { page.fcFlip(); page.fcGrade('known'); }
const cardsDone = page.document.getElementById('fc-wrap').innerHTML;
assert.match(cardsDone, /You knew 8 of 10/, 'GA the done screen counts known cards');
assert.match(cardsDone, /1 still learning and 1 guessed will be back tomorrow/, 'GA the done screen explains both resets');
assert.match(page.progReportText(), /Guessed last try: 1/, 'GA the report counts guessed cards');

/* A save written before the counter checkpoint loads with the numbers it
   already showed, and saving it again keeps them. */
(function savedCountersCheck() {
  const st = page.__state();
  const tp = page.__bank[0].topic;
  const other = page.__bank.find((q) => q.topic !== tp).topic;
  const start = Date.UTC(2026, 0, 1);
  const log = [];
  for (let i = 0; i < 40; i++) {
    log.push({
      id: 'L' + i, topic: tp, question: 'q' + i, options: {}, correct: 'A', explanation: '',
      userAnswer: 'A', isCorrect: i % 2 === 0, conf: null, ts: start + i * 60000
    });
  }
  const scores = { [tp]: { total: 620, correct: 420 }, [other]: { total: 20, correct: 10 } };
  const srs = { [page.qid(page.__bank[0])]: { b: 1, seen: 1, missed: 0, due: 0, guessed: 2, skips: 1 } };
  page.localStorage.setItem('ga_exam_v1', JSON.stringify({ total: 640, correct: 430, topicScores: scores, reviewHistory: log, topicGuessed: { [tp]: 99 }, topicSkipped: { [tp]: 99 }, srs }));
  page.load();
  assert.deepEqual(st.topicGuessed, { [tp]: 2 }, 'GA the mirrors come from the per-question records, not the save');
  assert.deepEqual(st.topicSkipped, { [tp]: 1 }, 'GA the skipped mirror is derived the same way');
  assert.equal(st.total, 640, 'GA a save from before the checkpoint keeps its total');
  assert.equal(st.correct, 430, 'GA a save from before the checkpoint keeps its correct count');
  assert.deepEqual(st.topicScores, scores, 'GA a save from before the checkpoint keeps its topic scores');
  assert.deepEqual(st.base.days, {}, 'GA the existing log stays the day source');
  page.statHold.length = 0;
  page.updateStats();
  assert.equal(page.document.getElementById('stat-total').textContent, 640, 'GA the header shows the same total');
  assert.equal(page.document.getElementById('stat-correct').textContent, 430, 'GA the header shows the same correct count');
  assert.equal(page.document.getElementById('stat-pct').textContent, '67%', 'GA the header shows the same score');

  page.save();
  const written = JSON.parse(page.localStorage.getItem('ga_exam_v1'));
  assert.deepEqual(written.topicGuessed, { [tp]: 2 }, 'GA the derived mirror is what is saved');
  assert.equal(written.base && written.base.n, 600, 'GA the checkpoint is saved on the next save');
  assert.equal(written.reviewHistory.length, 40, 'GA the log is saved as it was');
  page.load();
  assert.equal(st.total, 640, 'GA a reloaded checkpoint keeps its total');
  assert.equal(st.correct, 430, 'GA a reloaded checkpoint keeps its correct count');
  assert.deepEqual(st.topicScores, scores, 'GA a reloaded checkpoint keeps its topic scores');
})();

console.log('ga-exam-check: ok', page.__bank.length, 'questions');

const extra = spawnSync(process.execPath, [new URL('./md-va-exam-check.mjs', import.meta.url).pathname], { stdio: 'inherit' });
if (extra.status !== 0) process.exit(extra.status || 1);
