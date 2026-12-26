/**
 * Maryland and Virginia exam-page checks. No network. No browser.
 * Run: node tests/md-va-exam-check.mjs
 * Also invoked at the end of tests/ga-exam-check.mjs.
 */
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
import { confidenceSource, assertInlinedConfidence } from './confidence-source.mjs';

const root = new URL('..', import.meta.url);
const read = (name) => fs.readFileSync(new URL(name, root), 'utf8');
const mdHtml = read('MD_Exam_Prep.html');
const vaHtml = read('VA_Exam_Prep.html');

function scriptsOf(html) {
  return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
}
for (const [name, html] of [['MD', mdHtml], ['VA', vaHtml]]) {
  scriptsOf(html).forEach((src, i) => {
    new vm.Script(src, { filename: `${name}-${i}.js` });
  });
  assert.equal(html.includes('maximum-scale'), false, name + ' viewport');
  assert.equal(html.includes('apps-script/live'), false);
  assertInlinedConfidence(name, html);
  assert.match(html, /Did you know it, or did you guess\?/, name + ' confidence prompt');
  assert.match(html, /function setConfidence\(/, name + ' confidence handler');
  assert.match(html, /if\(guessed\)\{ r\.guessed/, name + ' guessed branch');
  assert.match(html, /topicGuessed/, name + ' guessed counter');
  assert.match(html, /Misconceptions/, name + ' review option');
  assert.match(html, /if\(rf==='mis'\)items=items\.filter\(r=>!r\.isCorrect\|\|r\.conf==='guessed'\)/, name + ' review filter');
  assert.match(html, /Guessed right:/, name + ' report line');
  assert.match(html, /Confidence answered: /, name + ' confidence adoption line');
  assert.match(html, /Known accuracy: /, name + ' known accuracy line');
  assert.match(html, /BY OFFICIAL EXAM DOMAIN \(KNOWN ANSWERS\)/, name + ' known domain label');
  assert.match(html, /prog-note/, name + ' report note');
  assert.match(html, /viewport-fit=cover/, name + ' viewport-fit cover');
  assert.match(html, /safe-area-inset-bottom/, name + ' safe-area padding');
  assert.match(html, /prefers-reduced-motion/, name + ' reduced motion respected');
  assert.match(html, /role="group" aria-label="'\+IHUB_CONF\.TEXT\.ariaLabel\+'" tabindex="-1"/, name + ' prompt group');
  assert.match(confidenceSource, /ariaLabel: 'Did you know this answer or guess\?'/, name + ' prompt group label');
  assert.match(html, /class="conf-done[^"]*" role="status" tabindex="-1"/, name + ' note status');
  assert.match(html, /Practice misconceptions/, name + ' misconceptions button');
  assert.match(html, /if\(picked&&!isC\)/, name + ' mock records misses only');
  assert.match(confidenceSource, /Math\.min\(env\.days\[base\], ?1\)/, name + ' guessed due within a day');
  assert.match(html, /Guessed this week: /, name + ' weekly guess line');
  assert.match(html, /AMBIGUOUS QUESTIONS/, name + ' ambiguous question list');
  assert.match(html, /data-conf-change/, name + ' confidence change button');
  assert.match(html, /statHoldPush\(k\);/, name + ' header stats wait for every answer');
  assert.equal(/if\(ok\)statHoldPush/.test(html), false, name + ' a wrong answer holds the header too');
  assert.equal(html.indexOf('if(done&&picked===q.correct)'), -1, name + ' the prompt is not limited to correct answers');
  assert.match(html, /if\(done&&!revealed\)/, name + ' every answer asks before revealing');
  assert.match(html, /statHoldClear\(ps\.uid\+'-'\+i\);/, name + ' the choice releases the header stats');
  assert.match(html, /topicSkipped/, name + ' skips tracked by topic');
  assert.match(html, /function confSkipped/, name + ' skip recorder');
  assert.match(html, /function confAbandon/, name + ' abandoned prompts resolved');
  assert.match(html, /Skipped the prompt: /, name + ' report skip line');
  assert.match(html, /function confCalibration/, name + ' calibration helper');
  assert.match(html, /Said knew it, next try right: /, name + ' calibration report line');
  assert.match(html, /id="fc-no" type="button">Still learning<\/button>/, name + ' flashcard still learning grade');
  assert.match(html, /id="fc-guess" type="button">Guessed it<\/button>/, name + ' flashcard guessed grade');
  assert.match(html, /id="fc-yes" type="button">Knew it<\/button>/, name + ' flashcard known grade');
  assert.equal(html.includes('data-fc-grade'), false, name + ' no dead grade attributes');
  assert.equal(html.includes('>Got it</button>'), false, name + ' the two-way card grade is gone');
  assert.match(html, /function cardRecord\(t,conf\)/, name + ' card grade takes one confidence');
  assert.match(html, /r\.lastConf=conf==='known'\?'knew':conf/, name + ' card confidence recorded');
  assert.match(html, /conf==='guessed'\?1:SRS_DAYS\[r\.b\]/, name + ' guessed cards return tomorrow');
  assert.match(html, /fcGrade\('guessed'\);/, name + ' guess button grades a guess');
  assert.match(html, /fcGrade\('known'\);/, name + ' knew button grades a known card');
  assert.equal(/fcGrade\((true|false)\)/.test(html), false, name + ' no two-way grade call left');
  assert.match(html, /if\(!fcDeck\|\|window\.innerWidth>560\)return;/, name + ' card scroll stays on phones');
  assert.match(html, /padding-bottom:calc\(72px \+ env\(safe-area-inset-bottom\)\)/, name + ' deck reserves one nav height');
}

function boot(html, stateCode) {
  const hooked = html.replace(
    'boot();',
    'globalThis.__bank=BANK; globalThis.__outline=function(){return OUTLINE_WEIGHTS.map(function(d){return Object.assign({},d,{topics:d.topics.slice()});});}; globalThis.__tracks=TRACK_DEFS; globalThis.__lh=TRACK_LH; globalThis.__final=function(){return finalState;}; globalThis.__seen=function(){return state.seenIds;}; globalThis.__hist=function(){return state.reviewHistory;}; globalThis.__state=function(){return state;}; boot();'
  );
  const scripts = scriptsOf(hooked);
  function el(id) {
    return {
      style: {}, dataset: {}, className: '', innerHTML: '', textContent: '',
      value: (id === 'rev-topic' || id === 'rev-result') ? '' : '10', hidden: false,
      classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
      addEventListener() {}, appendChild(c) { return c; }, removeChild() {},
      setAttribute() {}, getAttribute() { return ''; }, focus() {},
      querySelector() { return el(); }, querySelectorAll() { return []; },
      parentNode: { removeChild() {} }
    };
  }
  const store = {};
  const localStorage = {
    getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; }
  };
  const els = {};
  const sandbox = {
    console, localStorage,
    document: {
      getElementById(id) { if (!els[id]) els[id] = el(id); return els[id]; },
      querySelector() { return el(); }, querySelectorAll() { return []; },
      addEventListener() {}, createElement() { return el(); },
      documentElement: { setAttribute() {}, getAttribute() { return null; } },
      body: el(), readyState: 'complete'
    },
    navigator: { sendBeacon() { return false; } },
    location: { search: '' },
    fetch() { throw new Error('fetch'); },
    setTimeout() { return 0; }, clearTimeout() {}, clearInterval() {}, setInterval() { return 0; },
    confirm() { return false; }, alert() {},
    URLSearchParams, Blob, Date, Math, JSON, Object, Array, String, Number, RegExp,
    parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent,
    addEventListener() {}, removeEventListener() {}, scrollTo() {}
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  for (const src of scripts) vm.runInContext(src, sandbox, { filename: stateCode + '_Exam_Prep.html' });
  sandbox.__store = store;
  assert.equal(sandbox.COACH_STATE, stateCode);
  return sandbox;
}

function sumItems(domains) {
  return domains.filter((d) => d.weight).reduce((s, d) => s + d.items, 0);
}
function sumWeights(domains) {
  return domains.filter((d) => d.weight).reduce((s, d) => s + d.weight, 0);
}
function topicsOf(domains) {
  const seen = {};
  domains.forEach((d) => {
    if (!d.weight) return;
    d.topics.forEach((t) => {
      assert.equal(seen[t], undefined, 'topic on two weighted sections: ' + t);
      seen[t] = d.key;
    });
  });
  return seen;
}
function poolSize(bank, topics) {
  return bank.filter((q) => topics.includes(q.topic)).length;
}

const gaLeak = /\bO\.C\.G\.A\b|12-GA-|Georgia law|Georgia Insurance Code|Pearson VUE Georgia/i;
const prelicenseRequired = /must (still )?(finish|complete)[^.]{0,80}pre-licen|requires \d+ hours of pre-licen|complete approved pre-licensing|pre-licensing education requirement before/i;

function checkBank(bank, label) {
  const stems = new Map();
  const ids = new Set();
  for (const q of bank) {
    assert.ok(q.question && q.explanation && q.explanation.length > 20, label + ' ' + q.question);
    assert.ok(q.options && q.options.A && q.options.B && q.options.C && q.options.D, q.question);
    assert.equal(Object.keys(q.options).length, 4, q.question);
    assert.equal(new Set(['A', 'B', 'C', 'D'].map((k) => q.options[k])).size, 4, q.question.slice(0, 60));
    assert.ok('ABCD'.includes(q.correct) && q.correct.length === 1, q.question.slice(0, 40));
    const blob = [q.question, q.explanation, ...Object.values(q.options)].join('\n');
    assert.equal(gaLeak.test(blob), false, q.question.slice(0, 80));
    assert.equal(stems.has(q.question), false, 'duplicate stem ' + q.question.slice(0, 80));
    stems.set(q.question, 1);
    const id = q.question.slice(0, 48);
    ids.add(id);
  }
  return ids;
}

function checkQids(page) {
  const seen = new Map();
  for (const q of page.__bank) {
    const id = page.qid(q);
    assert.equal(seen.has(id), false, id);
    seen.set(id, q.question);
    const base = q.question.slice(0, 48);
    const n = page.__bank.filter((x) => x.question.slice(0, 48) === base).length;
    if (n === 1) assert.equal(id, base, q.question.slice(0, 40));
    else assert.notEqual(id, base);
  }
}

function domainCounts(qs) {
  const by = {};
  qs.filter((q) => !q._unscored).forEach((q) => { by[q._dk] = (by[q._dk] || 0) + 1; });
  return by;
}

function assertFull(page, startLen, scored, unscored, minutes, domains) {
  page.startFinalExam(startLen);
  const st = page.__final();
  const qs = st.questions;
  assert.equal(qs.filter((q) => !q._unscored).length, scored);
  assert.equal(qs.filter((q) => q._unscored).length, unscored);
  assert.equal(qs.length, scored + unscored);
  assert.equal(st.duration, minutes);
  assert.equal(st.length, scored + unscored);
  const stems = new Set();
  qs.forEach((q) => {
    assert.equal(stems.has(q.question), false, q.question.slice(0, 60));
    stems.add(q.question);
    assert.equal(typeof q._unscored, 'boolean');
    assert.ok(Array.isArray(q._order) && q._order.length === 4);
  });
  const by = domainCounts(qs);
  domains.filter((d) => d.weight).forEach((d) => {
    assert.equal(by[d.key], d.items, d.name);
  });
  const html = page.document.getElementById('final-questions').innerHTML;
  assert.equal((html.match(/class="qcard"/g) || []).length, 1);
  assert.equal(/Unscored practice item/.test(html), false);
  assert.match(html, /Flag for review/);
  assert.match(html, /aria-pressed="false"/);
  assert.match(html, /aria-current="true"/);
  assert.match(html, /id="final-qtext"/);
  assert.match(html, /id="final-prev"/);
  assert.match(html, /id="final-next"/);
  assert.match(html, /data-jump=/);
}

function assertHalf(page, domains, scored, unscored, minutes) {
  page.startFinalExam(75);
  const st = page.__final();
  const scoredQs = st.questions.filter((q) => !q._unscored);
  assert.equal(scoredQs.length, scored);
  assert.equal(st.questions.filter((q) => q._unscored).length, unscored);
  assert.equal(st.duration, minutes);
  const by = domainCounts(st.questions);
  const totalItems = sumItems(domains);
  let got = 0;
  domains.filter((d) => d.weight).forEach((d) => {
    const exact = scored * d.items / totalItems;
    const n = by[d.key] || 0;
    assert.ok(n === Math.floor(exact) || n === Math.ceil(exact), d.name + ' ' + n + ' vs ' + exact);
    got += n;
  });
  assert.equal(got, scored);
  const stems = new Set();
  st.questions.forEach((q) => {
    assert.equal(stems.has(q.question), false);
    stems.add(q.question);
  });
}

function grade(page, startLen, wantCorrect) {
  page.startFinalExam(startLen);
  const st = page.__final();
  let seen = 0;
  st.questions.forEach((q, i) => {
    if (q._unscored) {
      st.answers[i] = q.correct === 'A' ? 'B' : 'A';
      return;
    }
    const ok = seen < wantCorrect;
    seen += 1;
    st.answers[i] = ok ? q.correct : (q.correct === 'A' ? 'B' : 'A');
  });
  page.submitFinalExam(true);
  return page.document.getElementById('final-results').innerHTML;
}

function checkTrackPools(bank, def) {
  const covered = new Set();
  let weight = 0;
  let items = 0;
  def.domains.forEach((d) => {
    weight += d.weight;
    items += d.items;
    const have = poolSize(bank, d.topics);
    assert.ok(have >= d.items, def.label + ' ' + d.name + ' draws ' + d.items + ' from ' + have);
    d.topics.forEach((t) => {
      assert.equal(covered.has(t), false, def.label + ' overlap ' + t);
      covered.add(t);
    });
  });
  assert.ok(Math.abs(weight - 1) < 1e-9, def.label + ' weights ' + weight);
  assert.equal(items, def.scored, def.label + ' scored');
  const inTrack = bank.filter((q) => covered.has(q.topic)).length;
  assert.ok(inTrack >= def.scored + def.unscored, def.label + ' bank ' + inTrack);
}

const md = boot(mdHtml, 'MD');
const va = boot(vaHtml, 'VA');

assert.equal(md.__bank.length, 320);
assert.equal(va.__bank.length, 391);
checkBank(md.__bank, 'MD');
checkBank(va.__bank, 'VA');
checkQids(md);
checkQids(va);

for (const q of md.__bank) {
  const correctText = q.options[q.correct] + '\n' + q.explanation;
  assert.equal(/\bPSI\b/.test(correctText), false, q.question.slice(0, 70));
  assert.equal(/scores are valid|valid for 1 year/i.test(q.explanation), false, q.question.slice(0, 70));
  assert.equal(prelicenseRequired.test(correctText), false, q.question.slice(0, 80));
}
const vendor = md.__bank.find((q) => q.question.startsWith('Maryland uses which testing provider'));
assert.equal(vendor.correct, 'A');
assert.equal(vendor.options.A, 'Prometric');
assert.match(vendor.options.C, /PSI/);

const mdOutline = md.__outline();
assert.equal(sumItems(mdOutline), 130);
assert.ok(Math.abs(sumWeights(mdOutline) - 1) < 1e-9);
assert.equal(mdOutline.some((d) => !d.weight || d.key === 'S'), false);
topicsOf(mdOutline);
mdOutline.forEach((d) => {
  if (!d.weight) return;
  assert.ok(poolSize(md.__bank, d.topics) >= d.items, d.name);
});
assert.equal(md.__lh.scored, 130);
assert.equal(md.__lh.unscored, 10);
assert.equal(md.__lh.minutes, 150);
checkTrackPools(md.__bank, md.__tracks.MD.life);
checkTrackPools(md.__bank, md.__tracks.MD.health);
assert.equal(md.__tracks.MD.life.scored, 80);
assert.equal(md.__tracks.MD.life.unscored, 10);
assert.equal(md.__tracks.MD.life.minutes, 105);
assert.equal(md.__tracks.MD.health.minutes, 105);

for (let n = 0; n < 3; n++) assertFull(md, 140, 130, 10, 150, mdOutline);
assertHalf(md, mdOutline, 65, 5, 75);
md.localStorage.setItem('ihub_track_MD', 'life');
md.trackApply();
for (let n = 0; n < 2; n++) assertFull(md, 140, 80, 10, 105, md.__outline());
assertHalf(md, md.__outline(), 40, 5, 53);
md.localStorage.setItem('ihub_track_MD', 'health');
md.trackApply();
assertFull(md, 140, 80, 10, 105, md.__outline());
assertHalf(md, md.__outline(), 40, 5, 53);
md.localStorage.setItem('ihub_track_MD', 'lh');
md.trackApply();

let html = grade(md, 140, 90);
assert.match(html, /Below 70%/);
assert.match(html, /90 of 130 scored/);
assert.match(html, /10 unscored practice/);
html = grade(md, 140, 91);
assert.match(html, /PASS \(70% of scored items\)/);
assert.match(html, /91 of 130 scored/);
assert.doesNotMatch(html, /91 of 140/);

md.trackFinalLabels();
assert.equal(md.document.getElementById('final-150').innerHTML, 'Real exam (130 scored + 10 unscored &middot; 150 min)');
assert.equal(md.document.getElementById('final-75').innerHTML, 'Half (65 scored + 5 unscored &middot; 75 min)');
md.localStorage.setItem('ihub_track_MD', 'life');
md.trackApply();
md.trackFinalLabels();
assert.equal(md.document.getElementById('final-150').innerHTML, 'Real exam (80 scored + 10 unscored &middot; 105 min)');
assert.equal(md.document.getElementById('final-75').innerHTML, 'Half (40 scored + 5 unscored &middot; 53 min)');

const freeA = md.__bank.find((q) => q.question === "The 'free look' period for a life insurance policy in Maryland allows the policyowner to:");
const freeB = md.__bank.find((q) => q.question === "The 'free look' period for a life insurance policy in Maryland is at least:");
const freeBase = freeA.question.slice(0, 48);
assert.equal(freeBase, freeB.question.slice(0, 48));
assert.notEqual(md.qid(freeA), md.qid(freeB));
md.localStorage.setItem('md_exam_v2', JSON.stringify({
  srs: { [freeBase]: { b: 4, seen: 2, missed: 1, due: 9 } },
  seenIds: { [freeA.topic]: [freeBase], [freeB.topic]: [freeBase] },
  total: 3, correct: 1
}));
md.load();
assert.equal(md.srsGet(freeA).b, 4);
assert.equal(md.srsGet(freeB).b, 4);
assert.equal(md.srsAll()[freeBase], undefined);
assert.equal(md.__seen()[freeA.topic].has(freeBase), false);
assert.equal(md.__seen()[freeA.topic].has(md.qid(freeA)), true);
assert.equal(md.__seen()[freeB.topic].has(md.qid(freeB)), true);
const unique = md.__bank[0];
assert.equal(md.qid(unique), unique.question.slice(0, 48));
md.localStorage.setItem('md_exam_v2', JSON.stringify({ srs: { [md.qid(unique)]: { b: 1, seen: 1, missed: 0, due: 2 } } }));
md.load();
assert.equal(md.srsGet(unique).b, 1);
assert.equal(md.srsAll()[md.qid(unique)].b, 1);

md.localStorage.setItem('ihub_track_MD', 'lh');
md.trackApply();
md.generateQuestions();
const practice = md.document.getElementById('questions-container').innerHTML;
assert.equal((practice.match(/class="qcard"/g) || []).length, 1);
assert.match(practice, /of 10/);
assert.match(practice, /id="prac-next"[^>]*disabled/);
assert.match(practice, /display:none/);
assert.doesNotMatch(practice, /class="qcard"[\s\S]*class="qcard"/);

const vaOutline = va.__outline();
assert.equal(sumItems(vaOutline), 140);
assert.ok(Math.abs(sumWeights(vaOutline) - 1) < 1e-9);
assert.equal(vaOutline.some((d) => d.key === 'S' || !d.weight), false);
const vaReg = vaOutline.find((d) => d.key === '1');
assert.ok(vaReg.topics.includes('Virginia-specific health & Medicare regulations'));
assert.equal(vaReg.items, 14);
const vaSenior = vaOutline.find((d) => d.key === '15');
assert.ok(vaSenior.topics.includes('Medicare, Medigap & senior health plans'));
assert.equal(vaSenior.items, 15);
topicsOf(vaOutline);
vaOutline.forEach((d) => {
  if (!d.weight) return;
  assert.ok(poolSize(va.__bank, d.topics) >= d.items, d.name);
});
assert.ok(va.__bank.filter((q) => q.topic === 'Virginia-specific health & Medicare regulations').length >= 10);

for (const q of va.__bank) {
  const correct = q.options[q.correct];
  if (/Medallion 4\.0/.test(correct)) assert.match(correct, /Cardinal Care Managed Care/);
  assert.doesNotMatch(q.explanation, /program is called Medallion 4\.0|administered through Medallion/i);
}
const cardinal = va.__bank.find((q) => q.question.startsWith('Virginia Medicaid managed care'));
assert.equal(cardinal.correct, 'B');
assert.match(cardinal.options.B, /Cardinal Care Managed Care/);
assert.match(cardinal.explanation, /October 1, 2023/);
assert.match(cardinal.explanation, /did not reduce or change existing coverage/);
assert.equal(cardinal.topic, 'Medicare, Medigap & senior health plans');
assert.equal(va.__bank.filter((q) => q.question === "'Twisting' in insurance is defined as:").length, 1);
assert.equal(va.__bank.filter((q) => q.question === 'Medicare Advantage (Part C) plans:').length, 1);
assert.equal(va.__bank.filter((q) => q.question.startsWith('Which statement about Medicare Advantage')).length, 1);
assert.equal(va.__bank.filter((q) => q.question.startsWith('Which unfair trade practice is a producer committing by misrepresenting')).length, 1);

assert.equal(va.__lh.scored, 140);
assert.equal(va.__lh.unscored, 10);
assert.equal(va.__lh.minutes, 150);
assert.ok(va.__tracks.VA.life);
assert.ok(va.__tracks.VA.health);
assert.equal(va.__tracks.VA.life.scored, 90);
assert.equal(va.__tracks.VA.life.unscored, 15);
assert.equal(va.__tracks.VA.life.minutes, 120);
assert.equal(va.__tracks.VA.health.scored, 90);
assert.equal(va.__tracks.VA.health.unscored, 15);
assert.equal(va.__tracks.VA.health.minutes, 120);
assert.equal(va.__tracks.VA.life.topics, undefined);
checkTrackPools(va.__bank, va.__tracks.VA.life);
checkTrackPools(va.__bank, va.__tracks.VA.health);
assert.equal(va.__tracks.VA.life.domains.some((d) => d.topics.includes('Virginia-specific health & Medicare regulations')), false);
assert.equal(va.__tracks.VA.health.domains.some((d) => d.topics.includes('Virginia-specific health & Medicare regulations')), true);

for (let n = 0; n < 3; n++) assertFull(va, 150, 140, 10, 150, vaOutline);
assertHalf(va, vaOutline, 70, 5, 75);
va.localStorage.setItem('ihub_track_VA', 'life');
va.trackApply();
assertFull(va, 150, 90, 15, 120, va.__outline());
assertHalf(va, va.__outline(), 45, 8, 60);
va.localStorage.setItem('ihub_track_VA', 'health');
va.trackApply();
assertFull(va, 150, 90, 15, 120, va.__outline());
assertHalf(va, va.__outline(), 45, 8, 60);
va.localStorage.setItem('ihub_track_VA', 'lh');
va.trackApply();

html = grade(va, 150, 97);
assert.match(html, /Below this page's pass mark \(70% of scored items\)/);
assert.match(html, /97 of 140 scored/);
html = grade(va, 150, 98);
assert.match(html, /PASS \(this page's pass mark: 70% of scored items\)/);
assert.match(html, /98 of 140 scored/);
assert.equal(/official pass mark/i.test(html), false);

va.trackFinalLabels();
assert.equal(va.document.getElementById('final-150').innerHTML, 'Real exam (140 scored + 10 unscored &middot; 150 min)');
assert.equal(va.document.getElementById('final-75').innerHTML, 'Half (70 scored + 5 unscored &middot; 75 min)');

const death = va.__bank.filter((q) => q.question.slice(0, 48) === 'Life insurance death benefits paid to a named be');
assert.equal(death.length, 2);
const deathBase = death[0].question.slice(0, 48);
va.localStorage.setItem('va_exam_v5', JSON.stringify({
  srs: { [deathBase]: { b: 3, seen: 4, missed: 1, due: 8 } }
}));
va.load();
assert.equal(va.srsGet(death[0]).b, 3);
assert.equal(va.srsGet(death[1]).b, 3);
assert.equal(va.srsAll()[deathBase], undefined);

va.generateQuestions();
const vaPractice = va.document.getElementById('questions-container').innerHTML;
assert.equal((vaPractice.match(/class="qcard"/g) || []).length, 1);
assert.match(vaPractice, /id="prac-next"[^>]*disabled/);

function assertReviewEscapes(page) {
  page.__hist().push({
    topic: 'Topic <x>',
    question: 'Sample <b>question</b>',
    options: { A: '<i>a</i>', B: 'b', C: 'c', D: 'd' },
    correct: 'A',
    userAnswer: 'B',
    isCorrect: false,
    explanation: '<script>no</script>'
  });
  page.renderReview();
  const review = page.document.getElementById('review-container').innerHTML;
  assert.match(review, /&lt;b&gt;question&lt;\/b&gt;/);
  assert.match(review, /&lt;i&gt;a&lt;\/i&gt;/);
  assert.match(review, /&lt;script&gt;no&lt;\/script&gt;/);
  assert.match(review, /Topic &lt;x&gt;/);
  assert.equal(/<b>|<script>|<i>/.test(review), false);
}
assertReviewEscapes(md);
assertReviewEscapes(va);

function confidenceChecks(page, label) {
  const st = page.__state();
  const q = page.__bank[0];
  const id = page.qid(q);

  page.srsAll()[id] = { b: 2, seen: 2, missed: 0, due: 0 };
  page.srsRecord(q, true, false);
  assert.equal(page.srsGet(q).b, 3, label + ' known correct advances');
  page.srsAll()[id] = { b: 2, seen: 2, missed: 0, due: 0 };
  page.srsRecord(q, true, true);
  assert.equal(page.srsGet(q).b, 2, label + ' guessed correct does not advance');
  assert.equal(page.srsGet(q).guessed, 1, label + ' guess counted on the record');
  page.srsAll()[id] = { b: 4, seen: 4, missed: 0, due: 0 };
  page.srsRecord(q, true, true);
  assert.equal(page.srsGet(q).b, 4, label + ' guessed correct keeps a high box');
  page.srsRecord(q, false);
  assert.equal(page.srsGet(q).b, 0, label + ' a miss still resets');

  st.total = 40;
  st.topicScores = {};
  st.topicGuessed = {};
  const topic = page.__outline()[0].topics[0];
  st.topicScores[topic] = { total: 20, correct: 20 };
  const before = page.readiness();
  assert.ok(before && before.practice > 0, label + ' readiness available');
  st.topicGuessed[topic] = 10;
  const after = page.readiness();
  assert.ok(after.practice < before.practice, label + ' guessed answers lower readiness');
  assert.equal(page.totalGuessed(), 10, label + ' totalGuessed');
  assert.match(page.progReportText(), /Guessed right: 10 /, label + ' report line');
  assert.ok(page.getWeak().indexOf(topic) >= 0, label + ' guessed topic counts as weak');
  const rankRow = page.todayRank().filter(function (r) { return r.d.topics.indexOf(topic) >= 0; })[0];
  assert.equal(rankRow && rankRow.pct, 50, label + ' guessed answers lower the today rank');
  const domRow = page.progDomains().filter(function (d) { return d.total > 0; })[0];
  assert.equal(domRow && domRow.pct, 50, label + ' domain table uses known answers');
  assert.equal(domRow && domRow.correct, 10, label + ' domain row counts known answers');
  const reportText = page.progReportText();
  const domLine = reportText.split('\n').filter(function (l) { return l.indexOf(domRow.name) >= 0 && l.indexOf('(10/20)') >= 0; })[0];
  assert.ok(domLine && domLine.indexOf('50%') >= 0, label + ' by-domain line excludes guesses');
  const focus = reportText.slice(reportText.indexOf('FOCUS NEXT'));
  assert.ok(focus.indexOf(domRow.name + ' - 50%') >= 0, label + ' FOCUS NEXT uses known answers');

  const hist = page.__hist();
  hist.length = 0;
  const base = { topic: 'T', options: { A: 'a', B: 'b', C: 'c', D: 'd' }, correct: 'A', explanation: 'e', ts: 1 };
  hist.push(Object.assign({}, base, { id: 1, question: 'solid one', userAnswer: 'A', isCorrect: true, conf: 'knew' }));
  hist.push(Object.assign({}, base, { id: 2, question: 'guessed one', userAnswer: 'A', isCorrect: true, conf: 'guessed' }));
  hist.push(Object.assign({}, base, { id: 3, question: 'missed one', userAnswer: 'B', isCorrect: false, conf: null }));
  page.document.getElementById('rev-result').value = 'mis';
  page.renderReview();
  let review = page.document.getElementById('review-container').innerHTML;
  assert.match(review, /guessed one/, label + ' misconceptions includes guesses');
  assert.match(review, /missed one/, label + ' misconceptions includes misses');
  assert.equal(/solid one/.test(review), false, label + ' misconceptions excludes solid answers');
  assert.match(review, /rev-guess/, label + ' guessed tag');
  page.document.getElementById('rev-result').value = '';
  page.renderReview();

  st.total = 0;
  st.correct = 0;
  st.streak = 0;
  st.topicScores = {};
  st.topicGuessed = {};
  st.confAsked = 0;
  st.confAnswered = 0;
  hist.length = 0;
  page.srsAll()[id] = { b: 1, seen: 1, missed: 0, due: 0 };
  page.practiceSet = { qs: [q], i: 0, label: '', uid: 'cf', orders: [], picks: [], done: [], confs: [], pend: [] };
  page.paintPractice();
  page.ans(null, q.correct, q.correct, 'cf-0');
  assert.equal(st.confAsked, 1, label + ' a correct answer asks for confidence');
  assert.equal(page.document.getElementById('stat-correct').textContent, 0, label + ' header Correct waits for the choice');
  assert.equal(page.document.getElementById('stat-total').textContent, 0, label + ' header Done waits for the choice');
  assert.equal(page.document.getElementById('stat-pct').textContent, '\u2014', label + ' header Score waits for the choice');
  assert.equal(page.document.getElementById('stat-streak').textContent, 0, label + ' header Streak waits for the choice');
  assert.equal(st.confAnswered, 0, label + ' the prompt is not answered yet');
  assert.match(page.progReportText(), /Confidence answered: 0 of 1 \(0%\)/, label + ' adoption before choosing');
  assert.match(page.document.getElementById('questions-container').innerHTML, /Did you know it, or did you guess\?/, label + ' prompt after a correct answer');
  assert.equal(page.srsGet(q).b, 2, label + ' correct answer advances before the prompt');
  const preK = page.practiceSet.uid + '-0';
  const preHtml = page.document.getElementById('questions-container').innerHTML;
  assert.equal(/reveal-correct|class="opt correct"/.test(preHtml), false, label + ' correct answer is not revealed yet');
  assert.match(preHtml, /data-conf-skip/, label + ' skip is offered');
  assert.ok(preHtml.includes('id="ext-' + preK + '"></div>'), label + ' explanation text is withheld');
  assert.equal(page.practiceSet.revealed[0], 0, label + ' card is still unrevealed');
  page.setConfidence('guessed');
  assert.equal(page.document.getElementById('stat-correct').textContent, 1, label + ' the choice releases header Correct');
  assert.equal(page.document.getElementById('stat-total').textContent, 1, label + ' the choice releases header Done');
  assert.equal(page.document.getElementById('stat-pct').textContent, '100%', label + ' the choice releases header Score');
  const postHtml = page.document.getElementById('questions-container').innerHTML;
  assert.equal(page.practiceSet.revealed[0], 1, label + ' choice reveals the card');
  assert.match(postHtml, /class="opt correct"/, label + ' correct option is shown after the choice');
  assert.match(postHtml, new RegExp('id="ext-' + preK + '">[^<]'), label + ' explanation is shown after the choice');
  assert.equal(st.confAnswered, 1, label + ' the guess counts as answered confidence');
  assert.match(page.progReportText(), /Confidence answered: 1 of 1 \(100%\)/, label + ' adoption after choosing');
  assert.match(page.progReportText(), /Known accuracy: 0% \(excludes guessed and skipped answers\)/, label + ' known accuracy excludes the guess');
  assert.equal(page.srsGet(q).b, 1, label + ' guessed undoes the advance');
  assert.equal(hist[0].conf, 'guessed', label + ' review entry marked guessed');
  assert.equal(st.topicGuessed[q.topic], 1, label + ' topic guess counted');
  assert.match(page.document.getElementById('questions-container').innerHTML, /Marked guessed/, label + ' prompt replaced by the note');
  page.setConfidence('guessed');
  assert.equal(st.topicGuessed[q.topic], 1, label + ' confidence applies once');

  /* Skip reveals the answer without recording a confidence choice. */
  st.total = 0; st.correct = 0; st.streak = 0; st.topicScores = {}; st.topicGuessed = {}; st.confAsked = 0; st.confAnswered = 0;
  hist.length = 0;
  page.srsAll()[id] = { b: 1, seen: 1, missed: 0, due: 0 };
  page.practiceSet = { qs: [q], i: 0, label: '', uid: 'skip', orders: [], picks: [], done: [], revealed: [], confs: [], pend: [] };
  page.paintPractice();
  page.ans(null, q.correct, q.correct, 'skip-0');
  assert.match(page.document.getElementById('questions-container').innerHTML, /data-conf-skip/, label + ' skip prompt visible');
  assert.equal(page.document.getElementById('stat-correct').textContent, 0, label + ' the skip prompt still holds header Correct');
  page.skipConfidence();
  assert.equal(page.document.getElementById('stat-correct').textContent, 1, label + ' skip releases header Correct');
  assert.equal(page.document.getElementById('stat-total').textContent, 1, label + ' skip releases header Done');
  const skipHtml = page.document.getElementById('questions-container').innerHTML;
  assert.equal(st.confAnswered, 0, label + ' skip does not count as answered confidence');
  assert.equal(page.practiceSet.revealed[0], 1, label + ' skip reveals the answer');
  assert.equal(page.practiceSet.pend[0], null, label + ' skip clears the pending choice');
  assert.ok(skipHtml.includes('id="ext-skip-0">') && /id="ext-skip-0">[^<]/.test(skipHtml), label + ' skip shows the explanation');
  assert.equal(/data-conf-skip/.test(skipHtml), false, label + ' skip removes the prompt');
  assert.equal(hist[0].conf, 'skipped', label + ' skip marks the review entry');
  assert.equal(st.confSkipped, 1, label + ' skip is counted');
  assert.equal(st.topicSkipped[q.topic], 1, label + ' a skipped correct answer is not knowledge');
  assert.equal(page.srsGet(q).skips, 1, label + ' the skip is remembered on the question');
  assert.equal(page.knownCorrect(q.topic), 0, label + ' known answers exclude the skip');
  assert.match(page.progReportText(), /Skipped the prompt: 1/, label + ' report shows the skip');
  assert.equal(page.srsGet(q).b, 1, label + ' skip undoes the advance');
  assert.ok(page.srsGet(q).due - Date.now() <= 86400000 + 60000, label + ' a skipped question returns within a day');
  assert.equal(page.srsGet(q).lastConf, 'skipped', label + ' skip records its confidence on the question');

  /* A prompt left behind when a new set starts is recorded and stops holding the header. */
  st.total = 0; st.correct = 0; st.streak = 0; st.topicScores = {}; st.topicGuessed = {}; st.topicSkipped = {}; st.confAsked = 0; st.confAnswered = 0; st.confSkipped = 0;
  hist.length = 0;
  page.srsAll()[id] = { b: 1, seen: 1, missed: 0, due: 0 };
  page.practiceSet = { qs: [q], i: 0, label: '', uid: 'ab', orders: [], picks: [], done: [], revealed: [], confs: [], pend: [] };
  page.paintPractice();
  page.ans(null, q.correct, q.correct, 'ab-0');
  assert.equal(page.document.getElementById('stat-total').textContent, 0, label + ' the header holds the abandoned answer');
  const abBox = page.srsGet(q).b;
  page.renderQs([page.__bank[2]], 'next');
  assert.equal(page.srsGet(q).b, abBox, label + ' an abandoned prompt leaves the schedule alone');
  assert.equal(st.confSkipped, 1, label + ' an abandoned prompt is counted as skipped');
  assert.equal(st.topicSkipped[q.topic], 1, label + ' an abandoned correct answer stops counting as known');
  assert.equal(hist[0].conf, 'skipped', label + ' the abandoned entry is marked skipped');
  assert.equal(page.document.getElementById('stat-total').textContent, 1, label + ' the header unfreezes when the set is replaced');

  /* A prompt that was answered is not recorded a second time when the set is replaced. */
  st.total = 0; st.correct = 0; st.streak = 0; st.topicScores = {}; st.topicGuessed = {}; st.topicSkipped = {}; st.confAsked = 0; st.confAnswered = 0; st.confSkipped = 0;
  hist.length = 0;
  page.srsAll()[id] = { b: 1, seen: 1, missed: 0, due: 0 };
  page.practiceSet = { qs: [q], i: 0, label: '', uid: 'keep', orders: [], picks: [], done: [], revealed: [], confs: [], pend: [] };
  page.paintPractice();
  page.ans(null, q.correct, q.correct, 'keep-0');
  page.setConfidence('knew');
  page.renderQs([page.__bank[2]], 'next');
  assert.equal(st.confSkipped, 0, label + ' an answered prompt is not counted as skipped on a set change');
  assert.equal(hist[0].conf, 'knew', label + ' the answered entry keeps its confidence');
  assert.equal(st.topicSkipped[q.topic], undefined, label + ' the known answer is not turned into a skip');

  /* A former guess stops counting once the same question is answered and marked known. */
  st.total = 0; st.correct = 0; st.streak = 0; st.topicScores = {}; st.topicGuessed = {}; st.topicSkipped = {}; st.confAsked = 0; st.confAnswered = 0; st.confSkipped = 0;
  hist.length = 0;
  page.srsAll()[id] = { b: 2, seen: 3, missed: 0, due: 0, lastConf: 'guessed', guessed: 1 };
  st.topicGuessed[q.topic] = 1;
  page.practiceSet = { qs: [q], i: 0, label: '', uid: 'old', orders: [], picks: [], done: [], revealed: [], confs: [], pend: [] };
  page.paintPractice();
  page.ans(null, q.correct, q.correct, 'old-0');
  page.setConfidence('knew');
  assert.equal(st.topicGuessed[q.topic] || 0, 0, label + ' an old guess stops counting when the question is known');
  assert.equal(page.srsGet(q).lastConf, 'knew', label + ' the old guess classification is replaced');
  assert.equal(page.knownCorrect(q.topic), 1, label + ' the known answer counts again');

  /* A skipped question stops penalising the student once it is answered and marked known. */
  st.total = 0; st.correct = 0; st.streak = 0; st.topicScores = {}; st.topicGuessed = {}; st.topicSkipped = {}; st.confAsked = 0; st.confAnswered = 0; st.confSkipped = 0;
  hist.length = 0;
  page.srsAll()[id] = { b: 2, seen: 3, missed: 0, due: 0, lastConf: 'knew', skips: 2 };
  st.topicSkipped[q.topic] = 2;
  page.practiceSet = { qs: [q], i: 0, label: '', uid: 'skp', orders: [], picks: [], done: [], revealed: [], confs: [], pend: [] };
  page.paintPractice();
  page.ans(null, q.correct, q.correct, 'skp-0');
  page.setConfidence('knew');
  assert.equal(st.topicSkipped[q.topic] || 0, 0, label + ' old skips stop counting when the question is known');
  assert.equal(page.srsGet(q).skips, 0, label + ' the skip record is cleared');
  assert.equal(page.knownCorrect(q.topic), 1, label + ' a known answer lifts the skip penalty');
  assert.equal(page.srsGet(q).lastConf, 'knew', label + ' the known answer still stores its confidence');

  /* Calibration pairs a stated confidence with the next attempt on that question. */
  hist.length = 0;
  hist.push({ id: 'c1', question: 'same one', userAnswer: 'A', isCorrect: true, conf: 'knew', topic: 'T', options: { A: 'a' }, correct: 'A', explanation: 'e', ts: 1 });
  hist.push({ id: 'c2', question: 'same one', userAnswer: 'A', isCorrect: true, conf: null, topic: 'T', options: { A: 'a' }, correct: 'A', explanation: 'e', ts: 2 });
  hist.push({ id: 'c3', question: 'guess one', userAnswer: 'A', isCorrect: true, conf: 'guessed', topic: 'T', options: { A: 'a' }, correct: 'A', explanation: 'e', ts: 3 });
  hist.push({ id: 'c4', question: 'guess one', userAnswer: 'B', isCorrect: false, conf: null, topic: 'T', options: { A: 'a' }, correct: 'A', explanation: 'e', ts: 4 });
  const cal = page.confCalibration();
  assert.equal(cal.knewN, 1, label + ' calibration counts a knew claim');
  assert.equal(cal.knewRight, 1, label + ' calibration follows a knew claim');
  assert.equal(cal.guessN, 1, label + ' calibration counts a guess claim');
  assert.equal(cal.guessRight, 0, label + ' calibration sees the miss after a guess');
  assert.match(page.progReportText(), /Said knew it, next try right: 1 of 1 \(100%\)/, label + ' report shows calibration');

  /* Changing the choice reverses the old effect, then applies the new one. */
  st.total = 0; st.correct = 0; st.streak = 0; st.topicScores = {}; st.topicGuessed = {}; st.confAsked = 0; st.confAnswered = 0;
  hist.length = 0;
  page.srsAll()[id] = { b: 1, seen: 1, missed: 0, due: 0 };
  page.practiceSet = { qs: [q], i: 0, label: '', uid: 'chg', orders: [], picks: [], done: [], confs: [], pend: [] };
  page.paintPractice();
  page.ans(null, q.correct, q.correct, 'chg-0');
  page.setConfidence('guessed');
  assert.equal(page.srsGet(q).b, 1, label + ' change starts from the guess');
  page.setConfidence('knew');
  assert.equal(page.srsGet(q).b, 2, label + ' change to knew restores the advance');
  assert.equal(page.srsGet(q).guessed, 0, label + ' change to knew removes the guess count');
  assert.equal(st.topicGuessed[q.topic] || 0, 0, label + ' change to knew clears the topic guess');
  assert.equal(page.srsGet(q).lastConf, 'knew', label + ' change stores the new confidence');
  assert.equal(hist[0].conf, 'knew', label + ' change updates the review entry');
  page.setConfidence('guessed');
  assert.equal(page.srsGet(q).b, 1, label + ' change back to guessed undoes the advance');
  assert.equal(page.srsGet(q).guessed, 1, label + ' change back to guessed counts once');

  /* A wrong answer asks too, and holds its marks, explanation and header. */
  const qNext = page.__bank[1];
  st.total = 0; st.correct = 0; st.streak = 0; st.topicScores = {}; st.topicGuessed = {}; st.confAsked = 0; st.confAnswered = 0;
  hist.length = 0;
  page.srsAll()[id] = { b: 2, seen: 2, missed: 0, due: 0 };
  page.practiceSet = { qs: [q, qNext], i: 0, label: '', uid: 'wrong', orders: [], picks: [], done: [], revealed: [], confs: [], pend: [] };
  page.paintPractice();
  const wrongPick = q.correct === 'A' ? 'B' : 'A';
  page.ans(null, wrongPick, q.correct, 'wrong-0');
  const wrongHtml = page.document.getElementById('questions-container').innerHTML;
  assert.match(wrongHtml, /Did you know it, or did you guess\?/, label + ' prompt after a wrong answer');
  assert.match(wrongHtml, /data-conf-skip/, label + ' skip after a wrong answer');
  assert.equal(/class="opt correct"|reveal-correct|class="opt wrong"/.test(wrongHtml), false, label + ' wrong answer keeps its option marks hidden');
  assert.ok(wrongHtml.includes('id="ext-wrong-0"></div>'), label + ' wrong answer withholds the explanation');
  assert.ok(/id="prac-next"[^>]*disabled/.test(wrongHtml), label + ' next waits for the choice after a wrong answer');
  assert.equal(page.document.getElementById('stat-total').textContent, 0, label + ' header Done waits on a wrong answer');
  assert.equal(page.document.getElementById('stat-correct').textContent, 0, label + ' header Correct stays put');
  assert.equal(page.document.getElementById('stat-streak').textContent, 0, label + ' header Streak stays put');
  assert.equal(st.confAsked, 1, label + ' a wrong answer asks for confidence');
  assert.equal(page.srsGet(q).b, 0, label + ' the miss resets the box at once');
  page.setConfidence('guessed');
  assert.equal(page.document.getElementById('stat-total').textContent, 1, label + ' the choice releases header Done after a wrong answer');
  assert.equal(st.confAnswered, 1, label + ' the wrong-answer choice counts as answered');
  assert.equal(st.topicGuessed[q.topic], undefined, label + ' a guessed miss is not subtracted twice from known answers');
  assert.equal(hist[0].conf, 'guessed', label + ' the missed entry is marked guessed');
  const wrongPost = page.document.getElementById('questions-container').innerHTML;
  assert.match(wrongPost, /class="opt[^"]*wrong"/, label + ' the pick is marked after the choice');
  assert.ok(/id="ext-wrong-0">[^<]/.test(wrongPost), label + ' the explanation appears after the choice');
  assert.match(wrongPost, /Marked guessed/, label + ' the note replaces the prompt');
  assert.equal(/id="prac-next"[^>]*disabled/.test(wrongPost), false, label + ' next opens after the choice');
  page.setConfidence('knew');
  assert.equal(page.srsGet(q).b, 0, label + ' a wrong answer keeps its miss when marked known');
  assert.equal(st.topicGuessed[q.topic], undefined, label + ' marking a miss known adds no guess');
  assert.equal(hist[0].conf, 'knew', label + ' the change updates the missed entry');
  assert.match(page.document.getElementById('questions-container').innerHTML, /Marked as known, but it stays on your review list/, label + ' the miss note is honest');

  /* "I knew it" leaves the advance in place. */
  st.total = 0; st.correct = 0; st.streak = 0; st.topicScores = {}; st.topicGuessed = {};
  hist.length = 0;
  page.srsAll()[id] = { b: 1, seen: 1, missed: 0, due: 0 };
  page.practiceSet = { qs: [q], i: 0, label: '', uid: 'knew', orders: [], picks: [], done: [], confs: [], pend: [] };
  page.paintPractice();
  page.ans(null, q.correct, q.correct, 'knew-0');
  page.setConfidence('knew');
  assert.equal(page.srsGet(q).b, 2, label + ' knew keeps the advance');
  assert.equal(st.topicGuessed[q.topic], undefined, label + ' knew is not a guess');
  assert.equal(hist[0].conf, 'knew', label + ' knew recorded on the entry');
  assert.match(page.document.getElementById('questions-container').innerHTML, /Marked as known/, label + ' knew note');

  /* A guessed first answer lands on box 0, not box 1. */
  const fresh = page.__bank[3];
  delete page.srsAll()[page.qid(fresh)];
  st.total = 0; st.correct = 0; st.streak = 0; st.topicScores = {}; st.topicGuessed = {};
  hist.length = 0;
  page.practiceSet = { qs: [fresh], i: 0, label: '', uid: 'fresh', orders: [], picks: [], done: [], confs: [], pend: [] };
  page.paintPractice();
  page.ans(null, fresh.correct, fresh.correct, 'fresh-0');
  assert.equal(page.srsGet(fresh).b, 1, label + ' first correct lands on box 1');
  page.setConfidence('guessed');
  assert.equal(page.srsGet(fresh).b, 0, label + ' guessed first answer returns to box 0');
  assert.equal(page.srsGet(fresh).guessed, 1, label + ' guessed first answer is counted');

  /* A guessed high-box answer keeps its box but comes back within a day. */
  const high = page.__bank[20];
  page.srsAll()[page.qid(high)] = { b: 4, seen: 4, missed: 0, due: 0 };
  st.total = 0; st.correct = 0; st.streak = 0; st.topicScores = {}; st.topicGuessed = {}; st.confAsked = 0; st.confAnswered = 0;
  hist.length = 0;
  page.practiceSet = { qs: [high], i: 0, label: '', uid: 'high', orders: [], picks: [], done: [], confs: [], pend: [] };
  page.paintPractice();
  page.ans(null, high.correct, high.correct, 'high-0');
  page.setConfidence('guessed');
  const hr = page.srsGet(high);
  assert.equal(hr.b, 4, label + ' guessed high box is kept');
  assert.equal(hr.lastConf, 'guessed', label + ' last confidence is stored');
  const highDays = (hr.due - Date.now()) / 86400000;
  assert.ok(highDays >= 0 && highDays <= 1.01, label + ' guessed high box is due within a day, got ' + highDays);

  /* Misconceptions practice pulls guesses and unprompted misses only. */
  const mis = page.__bank[21], guessed = page.__bank[23], solid = page.__bank[22];
  page.srsAll()[page.qid(mis)] = { b: 1, seen: 1, missed: 1, due: 0 };
  page.srsAll()[page.qid(guessed)] = { b: 2, seen: 2, missed: 0, due: 0, lastConf: 'guessed' };
  page.srsAll()[page.qid(solid)] = { b: 3, seen: 3, missed: 0, due: 0, lastConf: 'knew' };
  page.practiceMisconceptions();
  const misSet = page.practiceSet.qs.map(function (x) { return x.question; });
  assert.ok(misSet.includes(mis.question), label + ' misconceptions include an old miss');
  assert.ok(misSet.includes(guessed.question), label + ' misconceptions include a guess');
  assert.equal(misSet.includes(solid.question), false, label + ' misconceptions exclude known answers');

  /* Mock exams record misses only, never lucky corrects. */
  const mockQ = page.__bank[24];
  page.srsAll()[page.qid(mockQ)] = { b: 2, seen: 2, missed: 0, due: 0 };
  const fs = page.__final();
  fs.questions = [Object.assign({}, mockQ, { _unscored: false, _dk: '1' })];
  fs.answers = { 0: mockQ.correct };
  fs.submitted = false; fs.timerId = null;
  try { page.submitFinalExam(true); } catch (e) {}
  assert.equal(page.srsGet(mockQ).b, 2, label + ' mock correct does not advance the box');
  fs.submitted = false;
  fs.questions = [Object.assign({}, mockQ, { _unscored: false, _dk: '1' })];
  fs.answers = { 0: 'Z' };
  try { page.submitFinalExam(true); } catch (e) {}
  assert.equal(page.srsGet(mockQ).b, 0, label + ' mock miss still resets the box');

  /* Weekly guess rate and the ambiguous-question list. */
  hist.length = 0;
  const now = Date.now();
  hist.push({ ...base, id: 'w1', conf: 'guessed', ts: now - 86400000 });
  hist.push({ ...base, id: 'w2', conf: null, ts: now - 2 * 86400000 });
  hist.push({ ...base, id: 'w3', conf: 'guessed', ts: now - 8 * 86400000 });
  assert.match(page.progReportText(), /Guessed this week: 1 of 2 \(50%\)/, label + ' weekly guess rate');
  const ambQ = page.__bank[25], cleanQ = page.__bank[26];
  page.srsAll()[page.qid(ambQ)] = { b: 1, seen: 1, missed: 2, due: 0, guessed: 1 };
  page.srsAll()[page.qid(cleanQ)] = { b: 1, seen: 1, missed: 0, due: 0, guessed: 1 };
  const ambText = page.progReportText();
  assert.match(ambText, /AMBIGUOUS QUESTIONS/, label + ' ambiguous section');
  assert.ok(ambText.includes(ambQ.question.slice(0, 90)), label + ' ambiguous item listed');
  assert.equal(ambText.includes(cleanQ.question.slice(0, 90)), false, label + ' single flag is not ambiguous');

  /* A pending prompt belongs to its own card. The mirrors are derived from the
     whole SRS store, so this block starts from an empty one. */
  const q2 = page.__bank[4];
  st.total = 0; st.correct = 0; st.streak = 0; st.topicScores = {}; st.topicGuessed = {};
  hist.length = 0;
  Object.keys(page.srsAll()).forEach((k) => delete page.srsAll()[k]);
  page.srsAll()[id] = { b: 0, seen: 1, missed: 0, due: 0 };
  page.srsAll()[page.qid(q2)] = { b: 0, seen: 1, missed: 0, due: 0 };
  page.practiceSet = { qs: [q, q2], i: 0, label: '', uid: 'nav', orders: [], picks: [], done: [], confs: [], pend: [] };
  page.paintPractice();
  page.ans(null, q.correct, q.correct, 'nav-0');
  page.practiceSet.i = 1;
  page.paintPractice();
  page.ans(null, q2.correct, q2.correct, 'nav-1');
  page.setConfidence('guessed', 1);
  page.practiceSet.i = 0;
  page.paintPractice();
  let navHtml = page.document.getElementById('questions-container').innerHTML;
  assert.match(navHtml, /class="conf"/, label + ' pending prompt survives navigation');
  assert.equal(/Marked guessed/.test(navHtml), false, label + ' note stays on its own card');
  assert.equal(page.srsGet(q2).b, 0, label + ' second card guess was undone');
  const syncBodies = [];
  page.fetch = function (url, opts) { syncBodies.push(opts && opts.body); return { then: function () { return this; }, catch: function () { return this; } }; };
  page.syncPut({ on: true, name: 'Ada', sentTotal: st.total, sentExams: 0, tried: Date.now() });
  page.setConfidence('guessed', 0);
  assert.match(page.document.getElementById('questions-container').innerHTML, /Marked guessed/, label + ' first card resolves on its own');
  assert.equal(syncBodies.length, 1, label + ' a guess sends its own sync');
  assert.equal(JSON.parse(syncBodies[0]).summary.guessed, 2, label + ' the forced sync carries the guess');

  const persisted = Object.keys(page.__store).map(function (k) {
    try { return JSON.parse(page.__store[k]); } catch (e) { return null; }
  }).filter(function (v) { return v && v.topicGuessed; })[0];
  assert.ok(persisted, label + ' topicGuessed saved');

  /* Shrink-to-guessing floors a topic at zero, never below. */
  st.total = 40;
  st.topicScores = {}; st.topicGuessed = {};
  st.topicScores[topic] = { total: 5, correct: 5 };
  st.topicGuessed[topic] = 9;
  const floor = page.readiness();
  assert.ok(floor && floor.practice >= 0, label + ' readiness never goes negative');
}
function cardChecks(page, label) {
  const st = page.__state();
  st.cards = {};
  const term = '__card_probe__';
  page.cardRecord(term, 'known');
  assert.equal(page.cardGet(term).b, 1, label + ' a known card advances a box');
  assert.equal(page.cardGet(term).lastConf, 'knew', label + ' a known card records knew');
  page.cardRecord(term, 'guessed');
  const guess = page.cardGet(term);
  assert.equal(guess.b, 0, label + ' a guessed card starts again');
  assert.equal(guess.lastConf, 'guessed', label + ' a guessed card records the guess');
  const day = 86400000;
  assert.ok(guess.due > Date.now() + day - 3600000 && guess.due <= Date.now() + day + 3600000, label + ' a guessed card returns tomorrow');
  page.cardRecord(term, 'learning');
  assert.equal(page.cardGet(term).b, 0, label + ' still learning stays in the first box');
  assert.equal(page.cardGet(term).missed, 1, label + ' still learning counts a miss');
  assert.equal(page.cardGet(term).lastConf, 'learning', label + ' still learning is recorded');
  assert.ok(page.cardGet(term).due <= Date.now(), label + ' still learning comes back now');

  st.cards = {};
  page.fcStart();
  assert.equal(page.fcDeck.list.length, 10, label + ' a card deck starts');
  const first = page.fcDeck.list[0].term, second = page.fcDeck.list[1].term, third = page.fcDeck.list[2].term;
  page.fcFlip();
  page.fcGrade('guessed');
  assert.equal(page.cardGet(first).b, 0, label + ' the deck records a guess');
  page.fcFlip();
  page.fcGrade('known');
  assert.equal(page.cardGet(second).b, 1, label + ' the deck records a known card');
  page.fcFlip();
  page.fcGrade('learning');
  assert.equal(page.cardGet(third).missed, 1, label + ' the deck records still learning');
  while (page.fcDeck.i < page.fcDeck.list.length) { page.fcFlip(); page.fcGrade('known'); }
  const done = page.document.getElementById('fc-wrap').innerHTML;
  assert.match(done, /You knew 8 of 10/, label + ' the done screen counts known cards');
  assert.match(done, /1 still learning and 1 guessed will be back tomorrow/, label + ' the done screen explains both resets');
  assert.match(page.progReportText(), /Guessed last try: 1/, label + ' the report counts guessed cards');
  st.cards = {};
}
cardChecks(md, 'MD');
cardChecks(va, 'VA');

confidenceChecks(md, 'MD');
confidenceChecks(va, 'VA');

/* MF2 and MF6: a later miss, and a Skip after an earlier miss or guess, stay in
   Practice misconceptions. Also covers the MF3 header hold and the MF5 prompt. */
function extraChecks(page, label) {
  const st = page.__state();
  const hist = st.reviewHistory;
  const clearStore = () => {
    Object.keys(page.srsAll()).forEach((k) => delete page.srsAll()[k]);
    hist.length = 0;
    st.topicGuessed = {}; st.topicSkipped = {}; st.topicSkipped = {};
  };
  const inMis = (q) => page.misconceptionQs().some(function (x) { return x.question === q.question; });
  const open = (q, pick, uid) => {
    page.practiceSet = { qs: [q], i: 0, label: '', uid: uid, orders: [], picks: [], done: [], revealed: [], confs: [], pend: [] };
    page.paintPractice();
    page.ans(null, pick, q.correct, uid + '-0');
  };
  const wrongPick = (q) => (q.correct === 'A' ? 'B' : 'A');

  const qKnew = page.__bank[30];
  clearStore();
  open(qKnew, qKnew.correct, 'mk1');
  page.setConfidence('knew');
  assert.equal(page.srsGet(qKnew).lastConf, 'knew', label + ' knew is recorded on the question');
  open(qKnew, wrongPick(qKnew), 'mk2');
  assert.equal(page.srsGet(qKnew).lastConf, 'missed', label + ' a later miss replaces knew');
  assert.ok(inMis(qKnew), label + ' knew-then-miss stays in misconceptions');

  const qSkip = page.__bank[31];
  clearStore();
  open(qSkip, qSkip.correct, 'ms1');
  page.skipConfidence();
  assert.equal(page.srsGet(qSkip).lastConf, 'skipped', label + ' a skip on a fresh right answer is skipped');
  open(qSkip, wrongPick(qSkip), 'ms2');
  assert.ok(inMis(qSkip), label + ' skipped-then-miss stays in misconceptions');

  const qWrong = page.__bank[32];
  clearStore();
  open(qWrong, wrongPick(qWrong), 'mw1');
  page.setConfidence('guessed');
  assert.equal(page.srsGet(qWrong).lastConf, 'guessed', label + ' a guessed miss records guessed');
  assert.ok(inMis(qWrong), label + ' wrong+guessed stays in misconceptions');

  const qMissSkip = page.__bank[33];
  clearStore();
  open(qMissSkip, wrongPick(qMissSkip), 'mm1');
  page.setConfidence('knew');
  assert.equal(page.srsGet(qMissSkip).lastConf, 'missed', label + ' a miss marked known keeps the miss');
  open(qMissSkip, qMissSkip.correct, 'mm2');
  page.skipConfidence();
  assert.equal(page.srsGet(qMissSkip).lastConf, 'missed', label + ' a skip after a miss keeps the miss');
  assert.ok(inMis(qMissSkip), label + ' miss-then-right+Skip stays in misconceptions');

  const qGuessSkip = page.__bank[34];
  clearStore();
  open(qGuessSkip, qGuessSkip.correct, 'mg1');
  page.setConfidence('guessed');
  assert.equal(page.srsGet(qGuessSkip).lastConf, 'guessed', label + ' guessed-right records guessed');
  open(qGuessSkip, qGuessSkip.correct, 'mg2');
  page.skipConfidence();
  assert.equal(page.srsGet(qGuessSkip).lastConf, 'guessed', label + ' a skip after a guessed-right keeps the guess');
  assert.ok(inMis(qGuessSkip), label + ' guessed-then-right+Skip stays in misconceptions');

  /* MF5: the hint is the same for right and wrong picks, and the missed tag
     stays hidden while the prompt is open. */
  const qHint = page.__bank[36];
  clearStore();
  page.srsAll()[page.qid(qHint)] = { b: 1, seen: 1, missed: 1, due: 0 };
  open(qHint, qHint.correct, 'hr1');
  const rightHtml = page.document.getElementById('questions-container').innerHTML;
  const rightHint = (rightHtml.match(/<div class="conf-hint">([^<]*)<\/div>/) || [])[1];
  assert.ok(rightHint, label + ' right pick shows the prompt hint');
  assert.equal(/srs-tag/.test(rightHtml), false, label + ' missed tag stays hidden while the right prompt is open');
  page.setConfidence('knew');
  assert.match(page.document.getElementById('questions-container').innerHTML, /missed 1/, label + ' missed tag shows after the choice');

  clearStore();
  page.srsAll()[page.qid(qHint)] = { b: 1, seen: 1, missed: 1, due: 0 };
  open(qHint, wrongPick(qHint), 'hw1');
  const wrongHtml = page.document.getElementById('questions-container').innerHTML;
  const wrongHint = (wrongHtml.match(/<div class="conf-hint">([^<]*)<\/div>/) || [])[1];
  assert.ok(wrongHint, label + ' wrong pick shows the prompt hint');
  assert.equal(wrongHint, rightHint, label + ' prompt hint is the same for right and wrong picks');
  assert.equal(/srs-tag/.test(wrongHtml), false, label + ' missed tag stays hidden while the wrong prompt is open');

  /* MF3: starting flashcards releases the header hold the open prompt left. */
  const qFc = page.__bank[35];
  st.total = 0; st.correct = 0; st.streak = 0; st.topicScores = {}; st.topicGuessed = {}; st.topicSkipped = {};
  hist.length = 0;
  Object.keys(page.srsAll()).forEach((k) => delete page.srsAll()[k]);
  st.cards = {};
  page.statHold.length = 0;
  open(qFc, qFc.correct, 'fc-hold');
  assert.equal(page.document.getElementById('stat-total').textContent, 0, label + ' header holds the answered question');
  page.fcStart();
  assert.equal(page.statHold.length, 0, label + ' fcStart releases the header hold');
  assert.equal(page.document.getElementById('stat-total').textContent, st.total, label + ' Done matches total after fcStart');

  /* SF1: the progress report counts days from the checkpoint and the log. */
  const savedBase = st.base, savedHist = st.reviewHistory;
  st.base = { n: 0, correct: 0, byTopic: {}, days: { '2025-12-1': 1 } };
  st.reviewHistory = [{ topic: page.__bank[0].topic, isCorrect: true, ts: Date.UTC(2026, 0, 2) }];
  try {
    assert.equal(page.progDaysStudied(), 2, label + ' days studied counts the trimmed checkpoint and the log');
  } finally {
    st.base = savedBase; st.reviewHistory = savedHist;
  }
}

extraChecks(md, 'MD');
extraChecks(va, 'VA');

/* A save written before the counter checkpoint loads with the numbers it
   already showed, and saving it again keeps them: the fold reproduces the
   counters rather than replacing them. */
function savedCountersCheck(page, key, label) {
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
  page.localStorage.setItem(key, JSON.stringify({ total: 640, correct: 430, topicScores: scores, reviewHistory: log, topicGuessed: { [tp]: 99 }, topicSkipped: { [tp]: 99 }, srs }));
  page.load();
  assert.deepEqual(st.topicGuessed, { [tp]: 2 }, label + ' the mirrors come from the per-question records, not the save');
  assert.deepEqual(st.topicSkipped, { [tp]: 1 }, label + ' the skipped mirror is derived the same way');
  assert.equal(st.total, 640, label + ' a save from before the checkpoint keeps its total');
  assert.equal(st.correct, 430, label + ' a save from before the checkpoint keeps its correct count');
  assert.deepEqual(st.topicScores, scores, label + ' a save from before the checkpoint keeps its topic scores');
  assert.deepEqual(st.base.days, {}, label + ' the existing log stays the day source');
  page.statHold.length = 0;
  page.updateStats();
  assert.equal(page.document.getElementById('stat-total').textContent, 640, label + ' the header shows the same total');
  assert.equal(page.document.getElementById('stat-correct').textContent, 430, label + ' the header shows the same correct count');
  assert.equal(page.document.getElementById('stat-pct').textContent, '67%', label + ' the header shows the same score');

  page.save();
  const written = JSON.parse(page.localStorage.getItem(key));
  assert.deepEqual(written.topicGuessed, { [tp]: 2 }, label + ' the derived mirror is what is saved');
  assert.equal(written.base && written.base.n, 600, label + ' the checkpoint is saved on the next save');
  assert.equal(written.reviewHistory.length, 40, label + ' the log is saved as it was');
  page.load();
  assert.equal(st.total, 640, label + ' a reloaded checkpoint keeps its total');
  assert.equal(st.correct, 430, label + ' a reloaded checkpoint keeps its correct count');
  assert.deepEqual(st.topicScores, scores, label + ' a reloaded checkpoint keeps its topic scores');
}
savedCountersCheck(md, 'md_exam_v2', 'MD');
savedCountersCheck(va, 'va_exam_v5', 'VA');

assert.equal(md.FINAL_FULL_SIGNAL, 140);
assert.equal(md.__finalLen, 140);

console.log('md-va-exam-check: ok', md.__bank.length, va.__bank.length);
