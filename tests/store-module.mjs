/**
 * The store layer, tested directly: no DOM, no page, a fake localStorage that
 * can be told to run out of room.
 *
 * The point of the layer is that a save survives the three ways a page used to
 * lose one silently, so most of these tests are about the failure paths rather
 * than the happy one.
 *
 * Run: node tests/store-module.mjs
 */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert';

const root = new URL('..', import.meta.url);
const source = fs.readFileSync(new URL('ihub_store.js', root), 'utf8');
const PAGES = ['MD_Exam_Prep.html', 'VA_Exam_Prep.html', 'GA_Exam_Prep.html'];

function makeStorage(limit) {
  const data = new Map();
  const size = (m) => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    data,
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k, v) {
      const next = new Map(data);
      next.set(k, String(v));
      if (limit && size(next) > limit) {
        const err = new Error('quota');
        err.name = 'QuotaExceededError';
        throw err;
      }
      data.set(k, String(v));
    },
    removeItem(k) { data.delete(k); }
  };
}

function load(options = {}) {
  const sandbox = { console };
  if (options.storage !== null) sandbox.localStorage = options.storage || makeStorage(options.limit);
  if (options.document) sandbox.document = options.document;
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'ihub_store.js' });
  return { api: sandbox.IHUB_STORE, storage: sandbox.localStorage };
}

const KEY = 'test_save';

/* ---- the happy path and the rotation ---- */
{
  const { api, storage } = load();
  assert.equal(api.read(KEY).ok, false, 'nothing stored yet');
  assert.equal(api.read(KEY).corrupt, false, 'an empty slot is not a corrupt one');

  assert.equal(api.write(KEY, { total: 1 }).ok, true);
  let r = api.read(KEY);
  assert.equal(r.ok, true);
  assert.equal(r.source, 'current');
  assert.equal(r.data.total, 1);

  assert.equal(api.write(KEY, { total: 2 }).ok, true);
  assert.equal(api.read(KEY).data.total, 2);
  assert.ok(storage.getItem(KEY + ':prev'), 'the copy about to be replaced is kept');
  assert.equal(JSON.parse(storage.getItem(KEY + ':prev')).total, 1);

  assert.equal(api.write(KEY, { total: 2 }).ok, true);
  assert.equal(JSON.parse(storage.getItem(KEY + ':prev')).total, 1, 'an unchanged rewrite does not rotate');
}

/* ---- a corrupt main slot falls back to the previous one ---- */
{
  const { api, storage } = load();
  api.write(KEY, { total: 1 });
  api.write(KEY, { total: 2 });
  storage.setItem(KEY, '{"total": 2');           /* torn write */
  const r = api.read(KEY);
  assert.equal(r.ok, true, 'the previous copy is still readable');
  assert.equal(r.source, 'previous');
  assert.equal(r.corrupt, true, 'the caller is told the main slot is broken');
  assert.equal(r.data.total, 1);
}

/* ---- both slots corrupt: readable nothing, and the caller must not write ---- */
{
  const { api, storage } = load();
  api.write(KEY, { total: 1 });
  storage.setItem(KEY, 'not json');
  storage.setItem(KEY + ':prev', 'also not json');
  const r = api.read(KEY);
  assert.equal(r.ok, false);
  assert.equal(r.corrupt, true, 'something is there, it just cannot be read');
  const bytes = [...storage.data.values()].join('');
  assert.ok(bytes.includes('not json'), 'reading does not destroy the broken copy');
}

/* ---- a write with a corrupt main slot must not promote the junk ---- */
{
  const { api, storage } = load();
  api.write(KEY, { total: 1 });
  api.write(KEY, { total: 2 });
  const goodPrev = storage.getItem(KEY + ':prev');
  storage.setItem(KEY, '{{{');
  api.write(KEY, { total: 3 });
  assert.equal(storage.getItem(KEY + ':prev'), goodPrev, 'the last good save is still the backup');
  assert.equal(api.read(KEY).data.total, 3);
}

/* ---- a failed write changes nothing and says so ---- */
{
  const storage = makeStorage(120);
  const { api } = load({ storage });
  assert.equal(api.write(KEY, { total: 1 }).ok, true);
  const big = { total: 2, reviewHistory: new Array(50).fill('x'.repeat(20)) };
  const w = api.write(KEY, big);
  assert.equal(w.ok, false, 'the quota error is reported, not swallowed');
  assert.equal(w.error, 'QuotaExceededError');
  assert.equal(api.read(KEY).data.total, 1, 'the previous save is still there');
}

/* ---- no storage at all ---- */
{
  const { api } = load({ storage: null });
  assert.equal(api.write(KEY, { total: 1 }).ok, false);
  assert.equal(api.write(KEY, { total: 1 }).error, 'unavailable');
  assert.equal(api.read(KEY).ok, false);
}

/* ---- export and import ---- */
{
  const { api } = load();
  const text = api.exportText({ total: 7, reviewHistory: [] }, { page: 'MD' });
  const parsed = api.parseImport(text);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.page, 'MD');
  assert.equal(parsed.data.total, 7);

  const bare = api.parseImport(JSON.stringify({ total: 3, srs: {} }));
  assert.equal(bare.ok, true, 'a raw save object is accepted too');
  assert.equal(bare.data.total, 3);

  assert.equal(api.parseImport('nope').error, 'not-json');
  assert.equal(api.parseImport('[]').error, 'not-a-save', 'an array parses but is not a save');
  assert.equal(api.parseImport('{"hello":"world"}').error, 'not-a-save');
  assert.equal(api.parseImport('7').error, 'not-object');
}

/* ---- reset is the only thing that erases both slots ---- */
{
  const { api, storage } = load();
  api.write(KEY, { total: 1 });
  api.write(KEY, { total: 2 });
  assert.equal(api.reset(KEY).ok, true);
  assert.equal(storage.getItem(KEY), null);
  assert.equal(storage.getItem(KEY + ':prev'), null);
  assert.equal(api.read(KEY).ok, false);
}

/* ---- the notice never throws where there is no DOM ---- */
{
  const { api } = load();
  assert.equal(api.notice('title', 'body'), null);
  assert.equal(api.writeStatus({ ok: false, error: 'write' }).ok, false);
  assert.equal(api.writeStatus({ ok: true }).ok, true);
}

/* ---- a notice does render when there is a document ---- */
{
  const appended = [];
  const box = { id: '', style: {}, children: [], appendChild(c) { this.children.push(c); }, setAttribute() {} };
  const document = {
    body: { appendChild(c) { appended.push(c); } },
    documentElement: { appendChild() {} },
    getElementById() { return null; },
    createElement() { return { style: {}, textContent: '', appendChild() {}, setAttribute() {} }; }
  };
  const { api } = load({ document });
  assert.ok(api.notice('t', 'b'), 'a notice is built');
  assert.equal(appended.length, 1, 'and placed in the page');
  assert.ok(box);
}

/* ---- the pages use the layer, and only the layer ---- */
for (const page of PAGES) {
  const html = fs.readFileSync(new URL(page, root), 'utf8');
  assert.ok(html.includes('/* BEGIN ihub_store.js'), `${page} carries the inline copy`);
  assert.ok(html.includes('/* END ihub_store.js */'), `${page} closes the inline copy`);
  assert.match(html, /IHUB_STORE\.read\(SK\)/, `${page} reads through the layer`);
  assert.match(html, /IHUB_STORE\.write\(SK,/, `${page} writes through the layer`);
  assert.ok(html.includes('storeBlocked'), `${page} can stop writing over an unreadable save`);
  assert.equal(/localStorage\.removeItem\(SK\)/.test(html), false, `${page} never deletes the save while starting up`);
  assert.match(html, /function storeDownload\(/, `${page} can download a backup`);
  assert.match(html, /IHUB_STORE\.parseImport\(/, `${page} can restore one`);
  assert.equal(/localStorage\.setItem\(SK,/.test(html), false, `${page} does not write the save by hand`);
}

console.log('store-module: ok');
