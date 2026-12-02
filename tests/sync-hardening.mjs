/**
 * The progress send used to be fire-and-forget: one failed POST was never
 * retried, and the web app is deployed to Anyone, so a stranger who found the
 * URL could write a row under any name.
 *
 * This checks the three guards the pages now carry, on all three pages:
 *
 *   - the key from a team link (?k=) reaches the payload, and a page without
 *     one still builds a valid payload with an empty key;
 *   - a failed send is kept as pending and retried on a backoff, and a refusal
 *     is not retried (the same body would be refused again);
 *   - delete posts the delete op with the key and nothing else, and turning it
 *     off locally only happens once the Sheet confirms the row is gone.
 *
 * Run: node tests/sync-hardening.mjs
 */
import fs from 'node:fs';
import assert from 'node:assert';
import { bootPage } from './page-boot.mjs';

const root = new URL('..', import.meta.url);
const read = (name) => fs.readFileSync(new URL(name, root), 'utf8');

const PAGES = [
  ['MD_Exam_Prep.html', 'MD'],
  ['VA_Exam_Prep.html', 'VA'],
  ['GA_Exam_Prep.html', 'GA']
];

const syncKeyFor = (code) => 'ihub_sync_' + code;
const cfgOf = (page, code) => JSON.parse(page.localStorage.getItem(syncKeyFor(code)) || '{}');
const putCfg = (page, code, cfg) => page.syncPut(cfg);

/* The page's handlers are promise chains; two microtask turns drain them. */
const settle = () => new Promise((resolve) => setImmediate(resolve)).then(() => new Promise((r) => setImmediate(r)));

function installFetch(page, handler) {
  const calls = [];
  page.fetch = (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return handler();
  };
  return calls;
}

for (const [file, code] of PAGES) {
  const html = read(file);

  /* --- the key travels with the team link ------------------------------- */
  const keyed = bootPage(html, code, { search: '?team=Team-7&k=s3cret' });
  assert.equal(keyed.localStorage.getItem('ihub_team'), 'team-7', `${code} keeps the team code from the link`);
  assert.equal(keyed.syncToken(), 's3cret', `${code} keeps the key from the link`);
  const keyedPayload = keyed.syncPayload({ name: 'Ada' });
  assert.equal(keyedPayload.token, 's3cret', `${code} sends the key it was given`);
  assert.equal(keyedPayload.team, 'team-7', `${code} still sends the team code`);

  const plain = bootPage(html, code);
  assert.equal(plain.syncToken(), '', `${code} has no key until a link carries one`);
  assert.equal(plain.syncPayload({ name: 'Ada' }).token, '', `${code} sends an empty key without a link`);

  /* --- backoff ---------------------------------------------------------- */
  const page = bootPage(html, code);
  assert.equal(page.syncBackoff(1), 60000, `${code} first retry waits a minute`);
  assert.equal(page.syncBackoff(2), 4 * 60000, `${code} second retry waits four minutes`);
  assert.equal(page.syncBackoff(3), 16 * 60000, `${code} third retry waits sixteen minutes`);
  assert.equal(page.syncBackoff(9), 60 * 60000, `${code} retries are capped at an hour`);

  /* --- a failed send is kept and retried -------------------------------- */
  putCfg(page, code, { on: true, name: 'Ada', tried: 0, sentTotal: -1 });
  const failing = installFetch(page, () => Promise.reject(new Error('offline')));
  page.syncSend(true);
  await settle();

  let cfg = cfgOf(page, code);
  assert.equal(failing.length, 1, `${code} tried the send once`);
  assert.equal(cfg.pending, 1, `${code} keeps the unsent report`);
  assert.equal(cfg.tries, 1, `${code} counts the failed try`);
  assert.ok(cfg.nextTry > Date.now(), `${code} schedules the next try in the future`);
  assert.equal(cfg.err, 'offline', `${code} says why it was not sent`);

  page.syncSend(false);
  page.syncRetry();
  await settle();
  assert.equal(failing.length, 1, `${code} waits out the backoff instead of retrying at once`);

  /* The schedule is up: a plain send (no new answers) must retry anyway. */
  cfg.nextTry = 0;
  putCfg(page, code, cfg);
  const succeeding = installFetch(page, () => Promise.resolve({ json: () => ({ ok: true, lead: 'Coach Lee' }) }));
  page.syncSend(false);
  await settle();
  cfg = cfgOf(page, code);
  assert.equal(succeeding.length, 1, `${code} retries the pending report with nothing new to say`);
  assert.equal(cfg.pending, 0, `${code} clears the retry once the Sheet has it`);
  assert.equal(cfg.tries, 0, `${code} resets the failure count`);
  assert.equal(cfg.nextTry, 0, `${code} drops the schedule`);
  assert.equal(cfg.err, '', `${code} clears the error`);
  assert.ok(cfg.ok > 0, `${code} records the send time`);
  assert.equal(cfg.lead, 'Coach Lee', `${code} keeps the lead the Sheet named`);

  /* --- a refusal is not retried ----------------------------------------- */
  putCfg(page, code, { on: true, name: 'Ada', tried: 0, sentTotal: -1 });
  installFetch(page, () => Promise.resolve({ json: () => ({ ok: false, error: 'unauthorized' }) }));
  page.syncSend(true);
  await settle();
  cfg = cfgOf(page, code);
  assert.equal(cfg.pending, 0, `${code} does not queue a report the Sheet refused`);
  assert.equal(cfg.tries, 0, `${code} does not count a refusal as a network failure`);
  assert.equal(cfg.err, 'unauthorized', `${code} shows the refusal`);

  /* --- delete ----------------------------------------------------------- */
  putCfg(page, code, { on: true, name: 'Ada', sentTotal: 0, pending: 1, nextTry: 1 });
  const dels = installFetch(page, () => Promise.resolve({ json: () => ({ ok: true, removed: 3 }) }));
  page.syncDelete();
  await settle();
  cfg = cfgOf(page, code);
  assert.equal(dels.length, 1, `${code} posted the delete once`);
  const body = dels[0].body;
  assert.equal(body.op, 'delete', `${code} marks the post as a delete`);
  assert.equal(body.name, 'Ada', `${code} deletes by name`);
  assert.equal(body.state, code, `${code} deletes only its own state`);
  assert.equal(typeof body.team, 'string', `${code} scopes the delete to the team`);
  assert.equal(typeof body.token, 'string', `${code} sends the key with the delete`);
  assert.equal(cfg.on, false, `${code} turns auto-send off only after the Sheet confirms`);
  assert.ok(cfg.deleted > 0, `${code} records when the report was removed`);
  assert.equal(cfg.pending, 0, `${code} stops retrying a report that was deleted`);

  /* A refused delete leaves auto-send on: the row is still there. */
  putCfg(page, code, { on: true, name: 'Ada', sentTotal: 0 });
  installFetch(page, () => Promise.resolve({ json: () => ({ ok: false, error: 'unauthorized' }) }));
  page.syncDelete();
  await settle();
  cfg = cfgOf(page, code);
  assert.equal(cfg.on, true, `${code} keeps auto-send on when the delete was refused`);
  assert.equal(cfg.err, 'unauthorized', `${code} shows why the delete failed`);
}

console.log(`sync-hardening: ok (${PAGES.length} pages, key, retry, delete)`);
