/**
 * A page's SRS store is keyed by question id. When a bank edit drops a
 * question, its record stayed behind: the page could never schedule or show it
 * again, both mirrors already ignored it, and `srsCounts` still counted it in
 * its tracked, mastered, learning and due lines. The pages now prune those
 * records on load, and the next save writes the pruned store.
 *
 * Each page is booted on a save holding two real records and one id the bank
 * does not have, so the check covers the real load path rather than the module
 * on its own. `tests/stats-module.mjs` covers the guards.
 *
 * Run: node tests/srs-prune.mjs
 */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert';
import { bootPage } from './page-boot.mjs';

/* `state` is declared with `let`, so it lives in the context's lexical scope
   rather than on the sandbox. */
const stateOf = (page) => vm.runInContext('state', page);

const root = new URL('..', import.meta.url);
const read = (name) => fs.readFileSync(new URL(name, root), 'utf8');

const PAGES = [
  ['MD_Exam_Prep.html', 'MD', 'md_exam_v2'],
  ['VA_Exam_Prep.html', 'VA', 'va_exam_v5'],
  ['GA_Exam_Prep.html', 'GA', 'ga_exam_v1']
];

const ORPHAN = 'a-question-the-bank-dropped';
const DUE = Date.UTC(2020, 0, 1);

for (const [file, code, key] of PAGES) {
  const html = read(file);
  const probe = bootPage(html, code);
  const ids = Object.keys(probe.qidTopics());
  assert.ok(ids.length > 1, `${code} has questions to key the store by`);
  const [keep, other] = ids;

  const save = {
    total: 0, correct: 0, streak: 0, topicScores: {},
    topicGuessed: { T: 9 }, topicSkipped: {},
    reviewHistory: [], examHistory: [],
    srs: {
      [keep]: { b: 2, seen: 3, missed: 1, due: DUE },
      [other]: { b: 5, seen: 9, missed: 0, due: DUE },
      [ORPHAN]: { b: 5, seen: 12, missed: 0, due: DUE, guessed: 4, skips: 3 }
    },
    cards: {}, seenIds: {}
  };
  const text = JSON.stringify(save);

  const page = bootPage(html, code, { seed: { [key]: text } });
  const st = stateOf(page);
  assert.equal(typeof st, 'object', `${code} exposes its state`);
  assert.equal(st.srs[ORPHAN], undefined, `${code} drops the record for a question that left the bank`);
  assert.ok(st.srs[keep] && st.srs[other], `${code} keeps the records for questions the bank still holds`);
  assert.deepEqual(Object.keys(st.srs).sort(), [keep, other].sort(), `${code} keeps nothing else`);
  assert.equal(st.srs[keep].due, DUE, `${code} keeps the surviving record as it was`);
  assert.equal(page.srsCounts().tracked, 2, `${code} counts only the questions it can still show`);
  assert.deepEqual(st.topicGuessed, {}, `${code} derives the mirrors after the prune`);
  assert.equal(page.localStorage.getItem(key), text, `${code} writes nothing just for loading`);

  page.save();
  const written = JSON.parse(page.localStorage.getItem(key));
  assert.equal(written.srs[ORPHAN], undefined, `${code} writes the pruned store on the next save`);
  assert.equal(written.srs[keep].b, 2, `${code} saves the surviving record`);
  assert.equal(written.srs[keep].due, DUE);
}

console.log('srs-prune: ok (3 pages, an orphan goes on load and on the next save)');
