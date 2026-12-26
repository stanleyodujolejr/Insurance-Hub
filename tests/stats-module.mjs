/**
 * Unit tests for ihub_stats.js, run in a bare vm with no DOM.
 *
 * The page suites drive the counters through three page harnesses; these cover
 * the fold itself: the counters against a naive model over 1,200 answers, the
 * checkpoint surviving the log trim, migration from a save written before the
 * checkpoint existed, and the gate that stops hand counting coming back.
 *
 * Run: node tests/stats-module.mjs
 */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert';
import { inlineLayer } from '../tools/inline.mjs';

const PAGES = ['MD_Exam_Prep.html', 'VA_Exam_Prep.html', 'GA_Exam_Prep.html'];
const source = fs.readFileSync(new URL('../ihub_stats.js', import.meta.url), 'utf8');
const sandbox = { console };
vm.runInNewContext(source, sandbox, { filename: 'ihub_stats.js' });
const STATS = sandbox.IHUB_STATS;

for (const name of ['blankBase', 'dayKey', 'fold', 'mirrors', 'prune', 'pruneCards', 'apply', 'migrate', 'trim', 'days']) {
  assert.equal(typeof STATS[name], 'function', `module exposes ${name}`);
}
assert.equal(STATS.LIMIT, 500, 'the log keeps its 500 entries');

const blank = () => ({ total: 0, correct: 0, topicScores: {}, reviewHistory: [], base: null });

/* A naive model of the counters, written the way the pages used to count. */
function reference(entries) {
  const out = { n: 0, correct: 0, byTopic: {}, days: {} };
  for (const e of entries) {
    if (!e || typeof e !== 'object' || typeof e.topic !== 'string' || !e.topic) continue;
    out.n++;
    if (e.isCorrect) out.correct++;
    const s = out.byTopic[e.topic || ''] || (out.byTopic[e.topic || ''] = { n: 0, c: 0 });
    s.n++;
    if (e.isCorrect) s.c++;
    if (e.ts) out.days[STATS.dayKey(e.ts)] = 1;
  }
  return out;
}

function rng(seed) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}

/* A fresh state folds to zero and creates no topic scores. */
let s = blank();
STATS.migrate(s);
STATS.apply(s);
assert.equal(s.total, 0);
assert.equal(s.correct, 0);
assert.deepEqual(s.topicScores, {});
assert.deepEqual(s.base, { n: 0, correct: 0, byTopic: {}, days: {} }, 'migration stores a checkpoint even for an empty profile');

/* 1,200 answers, trimmed at the same limit the pages use, folded after each
   one: the counters stay equal to the naive lifetime model throughout. */
s = blank();
const topics = ['A', 'B', 'C', 'D', 'E'];
const rand = rng(7);
const all = [];
const start = Date.UTC(2026, 0, 1);
for (let i = 0; i < 1200; i++) {
  const e = {
    id: i,
    topic: topics[Math.floor(rand() * topics.length)],
    isCorrect: rand() < 0.65,
    ts: start + i * 3600000
  };
  all.push(e);
  s.reviewHistory.push(e);
  STATS.trim(s);
  STATS.apply(s);
  const ref = reference(all);
  assert.equal(s.total, ref.n, `total after ${i + 1} answers`);
  assert.equal(s.correct, ref.correct, `correct after ${i + 1} answers`);
  for (const tp of topics) {
    const want = ref.byTopic[tp];
    if (!want) { assert.equal(s.topicScores[tp], undefined, `topic ${tp} has no score before it is answered`); continue; }
    assert.deepEqual(s.topicScores[tp], { total: want.n, correct: want.c }, `topic ${tp} after ${i + 1} answers`);
  }
  assert.ok(s.reviewHistory.length <= STATS.LIMIT, 'the log stays at its limit');
}
assert.equal(s.reviewHistory.length, STATS.LIMIT);
assert.equal(s.total, 1200, 'the lifetime total survives 700 trimmed answers');

/* Right after a trim the log is exactly at its limit, so dropping an extra
   entry cannot slip past a check taken at the end of a longer loop. */
const justTrimmed = { ...blank(), reviewHistory: all.slice(0, STATS.LIMIT + 1).map((e) => ({ ...e })) };
STATS.trim(justTrimmed);
assert.equal(justTrimmed.reviewHistory.length, STATS.LIMIT, 'a trim keeps exactly 500 entries');
assert.equal(justTrimmed.reviewHistory[0].id, 1, 'the trim drops only the entries over the limit');
assert.equal(STATS.days(s), Object.keys(reference(all).days).length, 'days studied counts the trimmed history too');

/* The checkpoint does the work: a state saved before the trim and the same
   state after it fold to identical numbers. */
const untrimmed = { ...blank(), reviewHistory: all.slice() };
STATS.apply(untrimmed);
const trimmed = { ...blank(), reviewHistory: all.slice() };
STATS.trim(trimmed);
STATS.apply(trimmed);
assert.equal(trimmed.total, untrimmed.total);
assert.equal(trimmed.correct, untrimmed.correct);
assert.deepEqual(trimmed.topicScores, untrimmed.topicScores);
assert.equal(STATS.days(trimmed), STATS.days(untrimmed));

/* apply() is idempotent and is the only thing that moves the counters. */
const snapshot = JSON.stringify({ total: trimmed.total, correct: trimmed.correct, topicScores: trimmed.topicScores, base: trimmed.base });
STATS.apply(trimmed);
assert.equal(JSON.stringify({ total: trimmed.total, correct: trimmed.correct, topicScores: trimmed.topicScores, base: trimmed.base }), snapshot, 'a second fold changes nothing');

/* The mirrors are the sum of the per-question records, and the streak and the
   prompt counters are not this layer's business. */
const qtopics = { q1: 'T', q2: 'T', q3: 'U' };
assert.deepEqual(
  STATS.mirrors({ q1: { guessed: 2, skips: 1 }, q2: { guessed: 1 }, q3: {}, orphan: { guessed: 4, skips: 4 }, junk: null }, qtopics),
  { guessed: { T: 3 }, skipped: { T: 1 } },
  'a guess and a skip are summed per topic and an orphaned question counts nowhere'
);
assert.deepEqual(STATS.mirrors({ q1: { guessed: 'two' } }, qtopics), { guessed: {}, skipped: {} }, 'junk counts never reach the mirrors');
assert.deepEqual(STATS.mirrors(null, qtopics), { guessed: {}, skipped: {} }, 'a profile with no records has no mirrors');
assert.deepEqual(STATS.mirrors({ q1: { guessed: 2 } }, (id) => qtopics[id]), { guessed: { T: 2 }, skipped: {} }, 'a lookup function works too');

/* A record whose question left the bank is dropped, because the page cannot
   schedule or show it and the counts still included it. */
const srsOnLoad = { srs: { q1: { guessed: 1, b: 2 }, q2: { skips: 2, b: 4 }, gone: { guessed: 9, skips: 9, b: 5 } } };
assert.equal(STATS.prune(srsOnLoad, qtopics), 1, 'one record for a question that left the bank goes');
assert.deepEqual(Object.keys(srsOnLoad.srs).sort(), ['q1', 'q2'], 'the bank questions keep their records');
assert.equal(STATS.prune({ srs: { gone: {} } }, qtopics), 1, 'prune reports what it dropped, not what is left');
assert.equal(STATS.prune({ srs: { gone: {}, other: {} } }, qtopics), 2, 'every orphan goes, even when none of them is left');
assert.equal(STATS.prune(null, qtopics), 0, 'no state drops nothing');
assert.equal(STATS.prune({}, qtopics), 0, 'a profile with no SRS store drops nothing');

/* A page whose bank did not load must keep the schedule it has. */
const unloaded = { srs: { q1: {}, gone: {} } };
assert.equal(STATS.prune(unloaded, {}), 0, 'an empty question map drops nothing');
assert.equal(STATS.prune(unloaded, null), 0, 'no question map drops nothing');
assert.equal(STATS.prune(unloaded, (id) => qtopics[id]), 0, 'a lookup function is not a full map');
assert.deepEqual(Object.keys(unloaded.srs).sort(), ['gone', 'q1'], 'nothing went while the bank was missing');

/* The mirrors were already ignoring an orphan, so pruning moves no mirror. */
const before = JSON.stringify(STATS.mirrors(unloaded.srs, qtopics));
STATS.prune(unloaded, qtopics);
assert.equal(JSON.stringify(STATS.mirrors(unloaded.srs, qtopics)), before, 'pruning does not change the derived mirrors');

/* The flashcard store is keyed by term text, so the deck's terms are its keys. */
const cardSave = { cards: { Deductible: { b: 2 }, Coinsurance: { b: 4 }, 'a term the deck dropped': { b: 5 } } };
assert.equal(STATS.pruneCards(cardSave, ['Deductible', 'Coinsurance', 'Copay']), 1, 'the record for a term that left the deck goes');
assert.deepEqual(Object.keys(cardSave.cards).sort(), ['Coinsurance', 'Deductible'], 'the deck terms keep their records');
assert.equal(STATS.pruneCards(cardSave, ['Deductible', 'Coinsurance', 'Copay']), 0, 'a pruned deck prunes nothing');
assert.equal(STATS.pruneCards({ cards: { gone: {} } }, ['Deductible']), 1, 'a record for a term that left the deck goes even when it is the only one');
const unusableDeck = { cards: { Deductible: {} } };
assert.equal(STATS.pruneCards(unusableDeck, ['', null, 7]), 0, 'a deck list with no usable term drops nothing');
assert.deepEqual(Object.keys(unusableDeck.cards), ['Deductible'], 'nothing went while the deck list was unusable');
assert.equal(STATS.pruneCards({ cards: { Deductible: {} } }, []), 0, 'an empty deck drops nothing');
assert.equal(STATS.pruneCards({ cards: { Deductible: {} } }, null), 0, 'no deck drops nothing');
assert.equal(STATS.pruneCards({}, ['Deductible']), 0, 'a profile with no card store drops nothing');

s = blank();
s.streak = 4;
s.confAsked = 9;
s.topicGuessed = { T: 9, A: 2 };
s.topicSkipped = { A: 1 };
s.srs = { q1: { guessed: 2, skips: 1 }, q2: { guessed: 1 } };
s.reviewHistory = [{ topic: 'A', isCorrect: true, ts: start }];
STATS.apply(s, qtopics);
assert.equal(s.streak, 4);
assert.equal(s.confAsked, 9);
assert.deepEqual(s.topicGuessed, { T: 3 }, 'a drifted mirror is replaced by the records');
assert.deepEqual(s.topicSkipped, { T: 1 });
const derived = JSON.stringify({ g: s.topicGuessed, k: s.topicSkipped });
STATS.apply(s, qtopics);
assert.equal(JSON.stringify({ g: s.topicGuessed, k: s.topicSkipped }), derived, 'a second fold leaves the mirrors alone');

/* Asked for the counters alone, the fold leaves the stored mirrors untouched. */
s.topicGuessed = { T: 7 };
s.topicSkipped = { T: 5 };
STATS.apply(s);
assert.deepEqual(s.topicGuessed, { T: 7 });
assert.deepEqual(s.topicSkipped, { T: 5 });
s.topicGuessed = {};
s.topicSkipped = {};

/* Migration from a save written before the checkpoint existed reproduces its
   counters exactly, including a topic the trimmed log no longer holds. */
const log = [];
for (let i = 0; i < 100; i++) log.push({ topic: 'A', isCorrect: i < 60, ts: start + i * 3600000 });
const legacy = JSON.parse(JSON.stringify({
  total: 260,
  correct: 170,
  topicScores: { A: { total: 240, correct: 150 }, B: { total: 20, correct: 20 } },
  reviewHistory: log
}));
STATS.migrate(legacy);
assert.deepEqual(legacy.base.byTopic.A, { n: 140, c: 90 }, 'the checkpoint covers what the log dropped');
assert.deepEqual(legacy.base.byTopic.B, { n: 20, c: 20 }, 'a topic with no log entry is kept');
assert.equal(legacy.base.n, 160);
assert.equal(legacy.base.correct, 110);
STATS.apply(legacy);
assert.equal(legacy.total, 260, 'migration keeps the saved count');
assert.equal(legacy.correct, 170);
assert.deepEqual(legacy.topicScores, { A: { total: 240, correct: 150 }, B: { total: 20, correct: 20 } }, 'migration keeps every topic score');
assert.deepEqual(legacy.base.days, {}, 'migration trusts the existing log for days');

/* A save that already carries a checkpoint keeps it as it is. */
const carried = JSON.parse(JSON.stringify({ ...legacy }));
carried.base.n = 7;
carried.reviewHistory = [{ topic: 'A', isCorrect: true, ts: start }];
STATS.migrate(carried);
assert.equal(carried.base.n, 7, 'an existing checkpoint is not derived again');

/* A log holding more answers than the counters is the one case the fold
   cannot reproduce; the log wins and nothing goes negative. */
const reversed = { total: 2, correct: 1, topicScores: { A: { total: 2, correct: 1 } }, reviewHistory: log, base: null };
STATS.migrate(reversed);
STATS.apply(reversed);
assert.equal(reversed.base.n, 0);
assert.equal(reversed.base.correct, 0);
assert.equal(reversed.total, 100);
assert.equal(reversed.correct, 60);
assert.equal(Number.isNaN(reversed.total), false);

/* Junk in the log never reaches the counters. */
s = blank();
s.reviewHistory = [null, {}, { topic: '', isCorrect: true }, { topic: 'A', isCorrect: true }];
STATS.apply(s);
assert.equal(s.total, 1, 'only an entry with a topic counts');
assert.deepEqual(s.topicScores, { A: { total: 1, correct: 1 } });
assert.equal(STATS.days(s), 0, 'an entry with no timestamp adds no day');

/* The three pages never count by hand again, and carry the current copy. */
const handCount = /(?:\+\+|--)\s*state\.(total|correct)\b|\bstate\.(total|correct)\s*(?:\+\+|--|\+=|-=)|state\.(total|correct)\s*=\s*state\.(total|correct)\s*[+\-]/;
assert.equal(handCount.test('++state.total'), true, 'the hand-count gate catches ++state.total');
assert.equal(handCount.test('state.total=state.total+1'), true, 'the hand-count gate catches state.total=state.total+1');
assert.equal(handCount.test('state.correct--'), true, 'the hand-count gate catches state.correct--');
assert.equal(/<\/script/i.test(source), false, 'the module cannot close a page script block');
for (const page of PAGES) {
  const html = fs.readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
  assert.equal(handCount.test(html), false, `${page} does not count answers by hand`);
  assert.equal(/state\.topicScores\[[^\]]+\]\s*\.(total|correct)\s*(\+\+|\+=|-=)/.test(html), false, `${page} does not count topic scores by hand`);
  assert.equal(html.includes('reviewHistory.slice(-500)'), false, `${page} lets the fold trim the log`);
  assert.match(html, /IHUB_STATS\.trim\(state\);/, `${page} trims through the layer`);
  assert.match(html, /base:state\.base/, `${page} saves the checkpoint`);
  assert.match(html, /IHUB_STATS\.migrate\(state\);/, `${page} migrates the checkpoint`);
  assert.match(html, /IHUB_STATS\.migrate\(state\);IHUB_STATS\.prune\(state,qidTopics\(\)\);IHUB_STATS\.pruneCards\(state,cardTerms\(\)\);/, `${page} drops records whose question or term left on load`);
  assert.match(html, /IHUB_STATS\.apply\(state,qidTopics\(\)\);/, `${page} applies the fold with the question topics`);
  assert.match(html, /function qidTopics\(/, `${page} maps a question id to its topic`);
  assert.match(html, /function cardTerms\(/, `${page} lists the deck terms it keeps records for`);
  assert.match(html, /function progDaysStudied\(\)\{ ?return IHUB_STATS\.days\(state\); ?\}/, `${page} counts days studied through the checkpoint`);
  assert.equal((html.match(/IHUB_STATS\.apply\(state,qidTopics\(\)\);/g) || []).length >= 3, true, `${page} applies the fold on load, on every answer and on every repaint`);
  assert.equal(/state\.topicGuessed\[[^\]]+\]\s*(=[^=]|\+\+|--|-=|\+=)/.test(html), false, `${page} never counts guesses by hand`);
  assert.equal(/state\.topicSkipped\[[^\]]+\]\s*(=[^=]|\+\+|--|-=|\+=)/.test(html), false, `${page} never counts skips by hand`);
  assert.ok(html.indexOf('/* BEGIN ihub_stats.js') < html.indexOf('IHUB_STATS.apply(state,qidTopics());'), `${page} defines the layer before it uses it`);
}

assert.deepEqual(
  inlineLayer({ dir: new URL('..', import.meta.url), module: 'ihub_stats.js', pages: PAGES, check: true }),
  [],
  'the three pages carry the current stats copy'
);

console.log('stats-module: ok');
