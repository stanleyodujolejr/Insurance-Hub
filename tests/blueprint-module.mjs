/**
 * Unit tests for ihub_blueprint.js, run in a bare vm with no DOM.
 *
 * The page suites drive practice through three page harnesses; these cover the
 * allocation itself: seats that always add up, an outline's weight actually
 * steering the mix, empty and zero-weight domains giving their share back, a
 * short pool redistributing instead of duplicating, and coverage reporting the
 * topics that carry exam weight but have no questions.
 *
 * Run: node tests/blueprint-module.mjs
 */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert';
import { inlineLayer } from '../tools/inline.mjs';

const PAGES = ['MD_Exam_Prep.html', 'VA_Exam_Prep.html', 'GA_Exam_Prep.html'];
const source = fs.readFileSync(new URL('../ihub_blueprint.js', import.meta.url), 'utf8');
const sandbox = { console };
vm.runInNewContext(source, sandbox, { filename: 'ihub_blueprint.js' });
const BP = sandbox.IHUB_BLUEPRINT;

for (const name of ['normalize', 'plan', 'coverage', 'pick']) {
  assert.equal(typeof BP[name], 'function', `module exposes ${name}`);
}

function rng(seed) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}
const sum = (list) => list.reduce((a, b) => a + b, 0);
const outline = (rows) => rows.map(([key, weight, topics]) => ({ key, name: key, weight, topics }));

/* ---- the outline is read defensively ---- */

assert.deepEqual(BP.normalize(null), []);
assert.deepEqual(BP.normalize('nope'), []);
assert.deepEqual(
  BP.normalize([null, 'x', { weight: 'nope', topics: ['a'] }, { weight: 2, topics: 'abc' }, {}, { weight: 3, topics: ['t', 't', 'u', ''] }]),
  [{ key: '5', name: '', weight: 3, topics: ['t', 'u'], at: 0 }],
  'junk rows are dropped, a repeated topic counts once, and the original index survives as the key'
);

/* ---- an allocation always sums to the count that was asked for ---- */

const six = outline([['a', 30, ['t1']], ['b', 20, ['t2']], ['c', 15, ['t3']], ['d', 12, ['t4']], ['e', 10, ['t5']], ['f', 13, ['t6']]]);
for (let count = 1; count <= 40; count++) {
  const seats = BP.plan(six, count, rng(count));
  assert.equal(sum(seats.map((s) => s.count)), count, `plan of ${count} adds up`);
  seats.forEach((s) => assert.ok(s.count > 0, 'a domain with no seats is not listed'));
}
assert.deepEqual(BP.plan(six, 0), [], 'a plan for nothing is empty');
assert.deepEqual(BP.plan(six, -3), [], 'a negative count is nothing');

/* Largest remainder is exact, not approximate: 1000 questions on a 30/70
   outline is 300 and 700, with no seat lost to rounding. */
const weighted = outline([['regulation', 30, ['reg']], ['product', 70, ['prod']]]);
const big = BP.plan(weighted, 1000, rng(1));
assert.equal(big.find((s) => s.key === 'regulation').count, 300);
assert.equal(big.find((s) => s.key === 'product').count, 700);

/* And repeatedly, from small sets: over 1,000 ten-question sets the split is
   the outline's split, not an even one. */
const totals = { regulation: 0, product: 0 };
const rand = rng(9);
for (let i = 0; i < 1000; i++) {
  for (const seat of BP.plan(weighted, 10, rand)) totals[seat.key] += seat.count;
}
assert.equal(totals.regulation + totals.product, 10000);
assert.ok(Math.abs(totals.regulation - 3000) <= 150, `30% outline drew ${totals.regulation} of 10000`);

/* Equal weights stay within one question of each other, whatever the remainder. */
for (let count = 1; count <= 30; count++) {
  const seats = BP.plan(outline([['a', 1, ['t1']], ['b', 1, ['t2']], ['c', 1, ['t3']]]), count, rng(count));
  const counts = seats.map((s) => s.count);
  assert.equal(sum(counts), count);
  assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, `even split of ${count}`);
}

/* ---- domains that cannot be practised give their share back ---- */

const withZero = BP.plan(outline([['a', 50, ['t1']], ['zero', 0, ['t2']], ['b', 50, ['t3']]]), 10, rng(3));
assert.equal(withZero.find((s) => s.key === 'zero'), undefined, 'a zero-weight domain is skipped');
assert.equal(sum(withZero.map((s) => s.count)), 10, 'its share is redistributed');

const empty = BP.plan(
  outline([['covered', 30, ['t1']], ['bare', 70, ['t2']]]),
  10, rng(4), { t1: 40, t2: 0 }
);
assert.deepEqual(empty.map((s) => s.key), ['covered'], 'a domain with no questions is skipped when availability is known');
assert.equal(empty[0].count, 10);

/* A bank array or a lookup function works as well as a count map. */
const bank = [{ topic: 't1' }, { topic: 't1' }, { topic: 't1' }];
assert.deepEqual(BP.plan(outline([['a', 50, ['t1']], ['b', 50, ['t2']]]), 4, rng(5), bank).map((s) => s.key), ['a']);
assert.deepEqual(BP.plan(outline([['a', 50, ['t1']], ['b', 50, ['t2']]]), 4, rng(5), (tp) => (tp === 't1' ? 3 : 0)).map((s) => s.key), ['a']);

/* ---- coverage: what the bank actually covers against the outline ---- */

const cover = BP.coverage(
  [{ topic: 't1' }, { topic: 't1' }, { topic: 't2' }, { topic: 'stray' }, { question: 'no topic' }],
  outline([['a', 30, ['t1']], ['b', 70, ['t2', 't3']], ['c', 0, ['t4']]])
);
assert.equal(cover.questions, 4, 'questions without a topic are not counted');
assert.deepEqual(cover.topics, { t1: 2, t2: 1, stray: 1 });
assert.deepEqual(cover.domains.map((d) => [d.key, d.questions, d.empty]), [['a', 2, false], ['b', 1, false]]);
assert.deepEqual(cover.emptyTopics, ['t3'], 'an outline topic with no questions is named');
assert.equal(cover.emptyWeight, 0, 'no whole domain is empty here');
assert.deepEqual(cover.unlisted, ['stray'], 'a bank topic the outline does not name is reported');
assert.ok(Math.abs(cover.domains[0].share - 0.5) < 1e-9);
assert.ok(Math.abs(cover.domains[1].weightShare - 0.7) < 1e-9);

const hole = BP.coverage([{ topic: 't1' }], outline([['a', 30, ['t1']], ['b', 70, ['t2']]]));
assert.deepEqual(hole.emptyTopics, ['t2']);
assert.equal(hole.emptyWeight, 70, 'the whole weight of the empty domain is reported');
assert.equal(hole.emptyWeightShare, 0.7);

assert.deepEqual(BP.coverage(null, null), {
  questions: 0, topics: {}, domains: [], emptyTopics: [], emptyWeight: 0, emptyWeightShare: 0, unlisted: []
});

/* ---- pick: real questions, no duplicates, shortfalls absorbed ---- */

const q = (topic, n) => ({ topic, question: topic + ' ' + n, options: { A: 'a', B: 'b', C: 'c', D: 'd' }, correct: 'A' });
const many = (topic, n) => Array.from({ length: n }, (_, i) => q(topic, i + 1));

/* Eleven questions in total, so ten are available and the thin domain's share
   has somewhere to go: 70% of the seats are offered to a pool of one. */
const pools = { reg: many('reg', 10), prod: [q('prod', 1)] };
const picked = BP.pick(BP.plan(weighted, 10, rng(6)), pools, rng(6));
assert.equal(picked.length, 10, 'a short pool does not shorten the set');
assert.equal(new Set(picked.map((x) => x.question)).size, 10, 'no question is handed out twice');
assert.equal(picked.filter((x) => x.topic === 'prod').length, 1, 'the thin domain still contributes its one question');
assert.equal(picked.filter((x) => x.topic === 'reg').length, 9, 'the shortfall lands on the domain with questions left');

/* Asked for more than exists: everything, once, and it terminates. */
const small = { reg: many('reg', 4), prod: [q('prod', 1)] };
const everything = BP.pick(BP.plan(weighted, 50, rng(7)), small, rng(7));
assert.equal(everything.length, 5);
assert.equal(new Set(everything.map((x) => x.question)).size, 5);

/* The same question sitting in two pools is still handed out once. */
const shared = { a: [q('a', 1), q('a', 2)], b: [{ ...q('b', 1), question: 'a 1' }, q('b', 2)] };
const once = BP.pick(BP.plan(outline([['a', 50, ['a']], ['b', 50, ['b']]]), 4, rng(8)), shared, rng(8));
assert.equal(new Set(once.map((x) => x.question)).size, once.length, 'overlapping pools do not duplicate');

/* Junk in, nothing out, no throw. */
assert.deepEqual(BP.pick(null, null), []);
assert.deepEqual(BP.pick([{ topics: ['a'], count: 'x' }], { a: [] }), []);
assert.deepEqual(BP.pick([], {}), []);

/* ---- deterministic for a fixed rng ---- */
const samePlan = (seed) => BP.plan(six, 12, rng(seed)).map((s) => [s.key, s.count]);
assert.deepEqual(samePlan(42), samePlan(42), 'the same rng gives the same allocation');
const samePick = (seed) => BP.pick(BP.plan(weighted, 5, rng(seed)), pools, rng(seed)).map((x) => x.question);
assert.deepEqual(samePick(43), samePick(43), 'the same rng gives the same questions');

/* ---- the module stays pure, and the copies stay current ---- */

assert.equal(/<\/script/i.test(source), false, 'the source cannot close a page script block early');
assert.equal(/document\.|localStorage|window\./.test(source), false, 'the layer touches no DOM or storage');

let pending = 0;
let stale = [];
try {
  stale = inlineLayer({ dir: new URL('..', import.meta.url), module: 'ihub_blueprint.js', pages: PAGES, check: true });
} catch (err) {
  assert.match(err.message, /missing "\/\* BEGIN ihub_blueprint\.js" marker/, 'only a missing marker explains this');
  pending = PAGES.filter((page) => !fs.readFileSync(new URL(`../${page}`, import.meta.url), 'utf8').includes('BEGIN ihub_blueprint.js')).length;
  assert.equal(pending, PAGES.length, 'the layer is either wired into every page or none: a half-wired page would load without it');
}
if (pending) {
  console.log(`blueprint-module: ok (inline copy not wired into ${pending} pages yet; add the markers, then this asserts the copies match)`);
} else {
  assert.deepEqual(stale, [], 'each page copy matches ihub_blueprint.js');
  console.log('blueprint-module: ok');
}
