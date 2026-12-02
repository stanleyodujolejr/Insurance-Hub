/**
 * The sync payload is the only data that leaves the device, and the Google
 * Sheet's columns are filled by name. Nothing checked that the names the Apps
 * Script reads are the names the pages send: a rename on either side would
 * blank a column silently, in the team lead's spreadsheet, months after the
 * fact.
 *
 * So the expected field list is not written here by hand. It is read out of
 * the Apps Script's own handler, then asserted against the payload each page
 * builds. Change either side and this fails with the field that no longer
 * matches.
 *
 * Run: node tests/sync-payload.mjs
 */
import fs from 'node:fs';
import assert from 'node:assert';
import { bootPage } from './page-boot.mjs';

const root = new URL('..', import.meta.url);
const read = (name) => fs.readFileSync(new URL(name, root), 'utf8');

const script = read('apps-script/live/user_progress.gs');
const start = script.indexOf('function storeReport(p) {');
const end = script.indexOf("var log = sheet('Log')");
assert.ok(start > 0 && end > start, 'user_progress.gs still builds a row where this check looks');

/* Only the handler body that turns a posted payload into a row, so unrelated
   uses of `s.` or `p.` elsewhere in the script cannot leak in. */
const handler = script.slice(start, end);
const names = (pattern) => [...new Set([...handler.matchAll(pattern)].map((m) => m[1]))];

const topFields = names(/\bp\.([A-Za-z_$][\w$]*)/g);
const summaryFields = names(/\bs\.([A-Za-z_$][\w$]*)/g);
const resultFields = names(/\bres\.([A-Za-z_$][\w$]*)/g);

assert.ok(topFields.includes('name') && topFields.includes('state'), 'the handler still reads name and state');
assert.ok(summaryFields.length >= 20, `the handler reads the summary columns (${summaryFields.length})`);
assert.ok(resultFields.length >= 4, `the handler reads the result columns (${resultFields.length})`);

/* The sync key and the delete op are handled before a row is built, so they are
   deliberately not payload columns. They are still a contract with the pages. */
assert.match(script, /getProperty\('SYNC_TOKEN'\)/, 'the script can read the optional SYNC_TOKEN property');
assert.match(script, /return 'unauthorized'/, 'a wrong key is refused, not ignored');
assert.match(script, /p\.op \|\| ''\) === 'delete'/, 'a delete op reaches its own path, not the row writer');
assert.match(script, /\?team=' \+ code \+ \(syncKey/, 'team links carry the key the script checks');
const del = script.slice(script.indexOf('function deletePerson'), start);
assert.ok(del.length > 0, 'deletePerson is still there');
for (const name of ['Latest', 'Results', 'Log']) {
  assert.ok(del.includes(`'${name}'`), `a delete removes the person from ${name}`);
}

const PAGES = [
  ['MD_Exam_Prep.html', 'MD'],
  ['VA_Exam_Prep.html', 'VA'],
  ['GA_Exam_Prep.html', 'GA']
];

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

for (const [file, code] of PAGES) {
  const page = bootPage(read(file), code);
  assert.equal(typeof page.syncPayload, 'function', `${code} page builds a sync payload`);
  const payload = page.syncPayload({ name: 'Check Student' });

  for (const field of topFields) {
    assert.ok(has(payload, field), `${code} payload is missing "${field}", which user_progress.gs reads`);
  }
  assert.equal(payload.state, code, `${code} payload reports its own state`);
  assert.equal(payload.name, 'Check Student', `${code} payload carries the student name`);
  assert.equal(typeof payload.token, 'string', `${code} payload carries a sync key field, empty without a key`);
  assert.equal(payload.token, '', `${code} sends no key until the team link gave it one`);

  for (const field of summaryFields) {
    assert.ok(has(payload.summary, field),
      `${code} summary is missing "${field}", which user_progress.gs reads into a column`);
  }

  /* A column the script writes but nothing sends would be permanently blank. */
  const blank = summaryFields.filter((f) => payload.summary[f] === undefined);
  assert.equal(blank.length, 0, `${code} sends an undefined value for: ${blank.join(', ')}`);

  /* The script deliberately ignores a result that is not a real sitting
     (`if (!(res.examTaken && ...)) res = {}`), so a fresh profile sends none. */
  assert.equal(Object.keys(payload.result).length, 0, `${code} sends no result until one is recorded`);

  /* Once a result is recorded, every column filled from it must be present:
     a renamed or dropped field would blank it silently in the team's Sheet. */
  page.resPut([{
    passed: true, score: 82, date: '2026-12-01', readiness: 74,
    track: 'Life & Health', mockAvg: 76, answered: 120, mastered: 40
  }]);
  const graded = page.syncPayload({ name: 'Check Student' }).result;
  for (const field of resultFields) {
    assert.ok(has(graded, field),
      `${code} result is missing "${field}", which user_progress.gs reads into a column`);
  }
  assert.equal(graded.examResult, 'Passed', `${code} sends the pass/fail the script stores`);
  assert.equal(graded.examTaken, '2026-12-01', `${code} sends the sitting date the script stores`);
}

console.log(`sync-payload: ok (${topFields.length} top-level, ${summaryFields.length} summary, ${resultFields.length} result fields)`);
