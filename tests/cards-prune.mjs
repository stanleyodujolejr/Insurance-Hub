/**
 * The flashcard store is keyed by term text. When the deck drops a term, its
 * record stayed in the save: `cardCounts` and `cardDeck` walk the deck rather
 * than the store, so nothing could reach it, and a term restored later would
 * have come back on its old schedule.
 *
 * Each page is booted on a save holding two deck terms and one term the deck
 * does not carry, so this covers the real load path and what the next save
 * writes. `tests/stats-module.mjs` covers the guards.
 *
 * Run: node tests/cards-prune.mjs
 */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert';
import { bootPage } from './page-boot.mjs';

const root = new URL('..', import.meta.url);
const read = (name) => fs.readFileSync(new URL(name, root), 'utf8');
/* `state` is declared with `let`, so it lives in the context's lexical scope. */
const stateOf = (page) => vm.runInContext('state', page);

const PAGES = [
  ['MD_Exam_Prep.html', 'MD', 'md_exam_v2'],
  ['VA_Exam_Prep.html', 'VA', 'va_exam_v5'],
  ['GA_Exam_Prep.html', 'GA', 'ga_exam_v1']
];

const GONE = 'a term the deck dropped';
const DUE = Date.UTC(2020, 0, 1);

for (const [file, code, key] of PAGES) {
  const html = read(file);
  const deck = vm.runInContext('COACH_G', bootPage(html, code));
  const terms = deck.map((g) => g[0]);
  assert.ok(terms.length > 1, `${code} has a deck to key the store by`);
  const [keep, other] = terms;

  const save = {
    total: 0, correct: 0, streak: 0, topicScores: {}, topicGuessed: {}, topicSkipped: {},
    reviewHistory: [], examHistory: [], srs: {},
    cards: {
      [keep]: { b: 2, seen: 3, missed: 1, due: DUE, lastConf: 'knew' },
      [other]: { b: 4, seen: 8, missed: 0, due: DUE },
      [GONE]: { b: 5, seen: 6, missed: 0, due: 0, lastConf: 'guessed' }
    },
    seenIds: {}
  };
  const text = JSON.stringify(save);

  const page = bootPage(html, code, { seed: { [key]: text } });
  const st = stateOf(page);
  assert.equal(st.cards[GONE], undefined, `${code} drops the record for a term the deck no longer carries`);
  assert.ok(st.cards[keep] && st.cards[other], `${code} keeps the records for terms the deck still carries`);
  assert.deepEqual(Object.keys(st.cards).sort(), [keep, other].sort(), `${code} keeps nothing else`);
  assert.equal(st.cards[keep].due, DUE, `${code} keeps the surviving record as it was`);
  assert.equal(page.cardCounts().seen, 2, `${code} counts the terms it can still show`);
  assert.equal(page.localStorage.getItem(key), text, `${code} writes nothing just for loading`);

  page.save();
  const written = JSON.parse(page.localStorage.getItem(key));
  assert.equal(written.cards[GONE], undefined, `${code} writes the pruned store on the next save`);
  assert.equal(written.cards[keep].b, 2, `${code} saves the surviving record`);
  assert.equal(written.cards[keep].due, DUE);
}

console.log('cards-prune: ok (3 pages, a term that left the deck goes on load and on the next save)');
