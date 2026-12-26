/**
 * Unit tests for ihub_confidence.js, run in a bare vm with no DOM.
 *
 * The page suites cover the layer through three page harnesses; these cover
 * the module's own edges: a repeated choice, a null or missing previous box, a
 * question with no SRS record, and the abandon pass.
 *
 * Run: node tests/confidence-module.mjs
 */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert';

const source = fs.readFileSync(new URL('../ihub_confidence.js', import.meta.url), 'utf8');
const sandbox = { console };
vm.runInNewContext(source, sandbox, { filename: 'ihub_confidence.js' });
const CONF = sandbox.IHUB_CONF;

for (const name of ['knownCorrect', 'totalGuessed', 'totalSkippedRight', 'confCalibration', 'reportLines', 'choose', 'skip', 'abandon']) {
  assert.equal(typeof CONF[name], 'function', `module exposes ${name}`);
}
assert.equal(typeof CONF.TEXT, 'object', 'module exposes the wording');

const blank = () => ({
  total: 0,
  correct: 0,
  topicScores: {},
  topicGuessed: {},
  topicSkipped: {},
  reviewHistory: [],
  srs: {},
  confAsked: 0,
  confAnswered: 0,
  confSkipped: 0
});
const env = (srs) => ({ all: () => srs, qid: (q) => q.question, days: [0, 1, 3, 7, 14, 30], max: 5 });
const day = 86400000;

/* Known answers subtract both guesses and skips, and never go negative. */
let state = blank();
state.topicScores = { A: { total: 5, correct: 3 } };
assert.equal(CONF.knownCorrect(state, 'A'), 3);
state.topicGuessed = { A: 2 };
assert.equal(CONF.knownCorrect(state, 'A'), 1);
state.topicSkipped = { A: 2 };
assert.equal(CONF.knownCorrect(state, 'A'), 0);
assert.equal(CONF.knownCorrect(state, 'missing'), 0);

/* A guessed correct answer keeps the box it held and returns tomorrow. */
state = blank();
const srs = { q1: { b: 2, due: 0 } };
const entry = { id: 7 };
state.reviewHistory = [entry];
const q1 = { question: 'q1', topic: 'T' };
const ctx1 = { id: 7, ok: true, q: q1, prevB: 2 };
assert.equal(CONF.choose(state, ctx1, 'guessed', null, env(srs)), 'guessed');
assert.equal(srs.q1.b, 2, 'a guess keeps the current box');
assert.equal(srs.q1.guessed, 1, 'the guess is counted on the question');
assert.equal(srs.q1.lastConf, 'guessed');
assert.deepEqual(state.topicGuessed, {}, 'the topic mirror is left to IHUB_STATS');
assert.equal(state.confAnswered, 1);
assert.equal(entry.conf, 'guessed', 'the review entry carries the choice');
assert.ok(srs.q1.due - Date.now() <= day + 100, 'a guess returns within a day');

/* Repeating the same choice changes nothing. */
assert.equal(CONF.choose(state, ctx1, 'guessed', 'guessed', env(srs)), null);
assert.equal(srs.q1.guessed, 1);
assert.equal(state.confAnswered, 1);

/* Changing to knew puts the advance back and lifts the guess count. */
assert.equal(CONF.choose(state, ctx1, 'knew', 'guessed', env(srs)), 'knew');
assert.equal(srs.q1.b, 3, 'knew restores the advance the answer earned');
assert.equal(srs.q1.guessed, 0, 'the guess stops counting');
assert.equal(srs.q1.lastConf, 'knew');
assert.equal(entry.conf, 'knew');

/* A guess from an earlier attempt stops counting once the question is known. */
state = blank();
const srs2 = { q2: { b: 2, guessed: 1, lastConf: 'guessed' } };
state.topicGuessed = { T: 1 };
state.reviewHistory = [{ id: 8 }];
CONF.choose(state, { id: 8, ok: true, q: { question: 'q2', topic: 'T' }, prevB: 2 }, 'knew', null, env(srs2));
assert.equal(srs2.q2.lastConf, 'knew');
assert.equal(srs2.q2.guessed, 0, 'the old guess is lifted from the record');
assert.deepEqual(state.topicGuessed, { T: 1 }, 'the layer does not write the mirror');

/* A missing previous box is treated as box zero rather than NaN. */
state = blank();
const srs3 = { q3: { b: 3, due: 0 } };
state.reviewHistory = [{ id: 9 }];
CONF.choose(state, { id: 9, ok: true, q: { question: 'q3', topic: 'T' } }, 'guessed', null, env(srs3));
assert.equal(srs3.q3.b, 0);
assert.equal(Number.isNaN(srs3.q3.due), false);

/* A wrong answer records the choice but leaves the schedule alone. */
state = blank();
const srs4 = {};
state.reviewHistory = [{ id: 3 }];
CONF.choose(state, { id: 3, ok: false, q: { question: 'q4', topic: 'T' }, prevB: null }, 'guessed', null, env(srs4));
assert.equal(state.confAnswered, 1);
assert.deepEqual(Object.keys(srs4), []);
assert.equal(state.reviewHistory[0].conf, 'guessed');

/* A guessed miss is stored as a guess on the question. */
state = blank();
const srsW = { q4b: { b: 0, seen: 1, missed: 1, due: 0 } };
state.reviewHistory = [{ id: 31 }];
CONF.choose(state, { id: 31, ok: false, q: { question: 'q4b', topic: 'T' }, prevB: null }, 'guessed', null, env(srsW));
assert.equal(srsW.q4b.lastConf, 'guessed', 'a guessed miss is stored as guessed');
assert.equal(state.confAnswered, 1, 'the guessed miss is counted as answered confidence');

/* A miss marked known is still a miss on the question. */
state = blank();
const srsW2 = { q4c: { b: 0, seen: 1, missed: 1, due: 0, lastConf: 'missed' } };
state.reviewHistory = [{ id: 32 }];
CONF.choose(state, { id: 32, ok: false, q: { question: 'q4c', topic: 'T' }, prevB: null }, 'knew', null, env(srsW2));
assert.equal(srsW2.q4c.lastConf, 'missed', 'a miss marked known keeps its miss status');

/* A skip with pull sends the question back and remembers the skip. */
state = blank();
const srs5 = { q5: { b: 2, due: 0 } };
const entry5 = { id: 10 };
state.reviewHistory = [entry5];
const ctx5 = { id: 10, ok: true, q: { question: 'q5', topic: 'T' }, prevB: 2 };
CONF.skip(state, ctx5, true, env(srs5));
assert.equal(state.confSkipped, 1);
assert.deepEqual(state.topicSkipped, {}, 'the skip mirror is left to IHUB_STATS');
assert.equal(srs5.q5.skips, 1, 'the skip is counted on the record');
assert.equal(srs5.q5.b, 2);
assert.equal(srs5.q5.lastConf, 'skipped');
assert.equal(entry5.conf, 'skipped');
assert.ok(srs5.q5.due - Date.now() <= day + 100, 'a skipped question returns within a day');

/* A skip without pull, which is what an abandoned prompt does, leaves the box. */
const dueBefore = srs5.q5.due;
CONF.skip(state, ctx5, false, env(srs5));
assert.equal(srs5.q5.b, 2);
assert.equal(srs5.q5.due, dueBefore, 'an abandoned prompt does not reschedule');
assert.equal(srs5.q5.skips, 2);

/* A skip with pull never clears a miss or an earlier guess. */
for (const kept of ['missed', 'guessed']) {
  state = blank();
  const srsKeep = { q5b: { b: 1, due: 0, lastConf: kept } };
  CONF.skip(state, { id: 12, ok: true, q: { question: 'q5b', topic: 'T' }, prevB: 1 }, true, env(srsKeep));
  assert.equal(srsKeep.q5b.lastConf, kept, 'a skip keeps an earlier ' + kept + ' on the question');
  assert.equal(srsKeep.q5b.skips, 1, 'the skip is still counted for a ' + kept + ' question');
}

/* A skip on a wrong answer counts but cannot subtract knowledge. */
state = blank();
const srs6 = {};
CONF.skip(state, { id: 11, ok: false, q: { question: 'q6', topic: 'T' }, prevB: null }, true, env(srs6));
assert.equal(state.confSkipped, 1);
assert.deepEqual(state.topicSkipped, {}, 'a skipped miss records no skip');
assert.deepEqual(Object.keys(srs6), []);

/* The abandon pass skips only the entries still pending and unreserved. */
state = blank();
const srs7 = { q7a: { b: 1 }, q7b: { b: 1 } };
const a = { id: 1, ok: true, q: { question: 'q7a', topic: 'T' }, prevB: 1 };
const b = { id: 2, ok: true, q: { question: 'q7b', topic: 'T' }, prevB: 1 };
const pending = [a, null, b];
const released = [];
CONF.abandon(state, pending, [0, 1, 1], env(srs7), (p, i) => released.push(i));
assert.equal(state.confSkipped, 1, 'only the abandoned prompt is counted');
assert.equal(pending[0], null, 'the abandoned entry is cleared');
assert.equal(pending[2], b, 'a revealed entry is left to its own choice');
assert.deepEqual(released, [0], 'the page releases only the abandoned card');

/* Report lines keep their order and wording. */
state = blank();
state.total = 10;
state.correct = 5;
state.topicGuessed = { T: 1 };
state.topicSkipped = { T: 1 };
state.confAsked = 4;
state.confAnswered = 3;
state.confSkipped = 1;
state.reviewHistory = [
  { question: 'x', conf: 'knew', isCorrect: true },
  { question: 'x', conf: null, isCorrect: true },
  { question: 'y', conf: 'guessed', isCorrect: false },
  { question: 'y', conf: null, isCorrect: true }
];
assert.deepEqual(CONF.reportLines(state, { progSince: () => 4, guessedSince: () => 1 }), [
  '  Known accuracy: 30% (excludes guessed and skipped answers)',
  '  Guessed right: 1 (right without knowing, not counted toward readiness)',
  '  Guessed this week: 1 of 4 (25%)',
  '  Confidence answered: 3 of 4 (75%)',
  '  Skipped the prompt: 1 (not counted as known or guessed)',
  '  Said knew it, next try right: 1 of 1 (100%)',
  '  Said guessed, next try right: 1 of 1 (100%)'
]);

/* The wording is the same four states the pages show. */
assert.deepEqual(
  [CONF.TEXT.question, CONF.TEXT.ariaLabel, CONF.TEXT.knew, CONF.TEXT.guessed, CONF.TEXT.skip, CONF.TEXT.change],
  ['Did you know it, or did you guess?', 'Did you know this answer or guess?', 'I knew it', 'I guessed', 'Skip', 'Change']
);
assert.equal(CONF.TEXT.hint(true), 'Answer and explanation stay hidden until you choose. A guess is recorded in your report.');
assert.equal(CONF.TEXT.hint(false), CONF.TEXT.hint(true), 'the prompt hint is the same for right and wrong picks');
assert.equal(CONF.TEXT.hint(), CONF.TEXT.hint(true), 'the hint does not depend on the result');
assert.equal(CONF.TEXT.note('guessed', true), 'Marked guessed. It comes back on its current step, not one higher.');
assert.equal(CONF.TEXT.note('guessed', false), 'Marked guessed.');
assert.equal(CONF.TEXT.note('knew', true), 'Marked as known.');
assert.equal(CONF.TEXT.note('knew', false), 'Marked as known, but it stays on your review list.');

/* The mirrors are derived, so this module must never write them again. */
assert.equal(/topicGuessed\s*\[/.test(source), false, 'the module does not count guesses by topic');
assert.equal(/topicSkipped\s*\[/.test(source), false, 'the module does not count skips by topic');

console.log('confidence-module: ok');
