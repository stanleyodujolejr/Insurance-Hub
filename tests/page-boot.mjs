/**
 * Boot an exam page in a bare `vm` context with a fake DOM.
 *
 * The page suites each carry their own copy of this scaffolding, because they
 * need globals injected inside the page's script (to read `state` while the
 * page is live). This module is for checks that only need to call the page's
 * own top-level functions afterwards: the scripts run as written, `boot()`
 * included, and whatever the page declares at top level is reachable on the
 * returned sandbox.
 *
 * Run inside a Page under test, never in a browser: no network, no real DOM.
 */
import vm from 'node:vm';

export function scriptsOf(html) {
  return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
}

export function bootPage(html, label, options = {}) {
  function el(id) {
    return {
      style: {}, dataset: {}, className: '', innerHTML: '', textContent: '',
      value: (id === 'rev-topic' || id === 'rev-result') ? '' : '10',
      hidden: false, disabled: false, checked: false,
      classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
      addEventListener() {}, removeEventListener() {}, appendChild(c) { return c; },
      removeChild() {}, insertAdjacentHTML() {}, setAttribute() {},
      getAttribute() { return ''; }, removeAttribute() {}, focus() {}, blur() {},
      querySelector() { return el(); }, querySelectorAll() { return []; },
      parentNode: { removeChild() {} }
    };
  }

  const store = {};
  /* A save written before the scripts run, so a test can boot a page on a
     profile it chose. Keys are the page's own storage keys, values strings. */
  if (options.seed) Object.assign(store, options.seed);
  const localStorage = {
    getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; },
    clear() { Object.keys(store).forEach((k) => delete store[k]); },
    key(i) { return Object.keys(store)[i] ?? null; },
    get length() { return Object.keys(store).length; }
  };
  const els = {};
  const sandbox = {
    console, localStorage,
    document: {
      getElementById(id) { if (!els[id]) els[id] = el(id); return els[id]; },
      querySelector() { return el(); }, querySelectorAll() { return []; },
      addEventListener() {}, removeEventListener() {},
      createElement() { return el(); }, createTextNode() { return el(); },
      documentElement: { setAttribute() {}, getAttribute() { return null; } },
      body: el(), readyState: 'complete', visibilityState: 'visible'
    },
    navigator: { sendBeacon() { return false; }, clipboard: { writeText() { return Promise.resolve(); } } },
    location: { search: options.search || '', href: 'https://example.test/page.html', hash: '' },
    fetch() { throw new Error('fetch is not available in the page harness'); },
    setTimeout() { return 0; }, clearTimeout() {}, clearInterval() {}, setInterval() { return 0; },
    confirm() { return false; }, alert() {}, prompt() { return null; },
    URLSearchParams, Blob, Date, Math, JSON, Object, Array, String, Number, Boolean,
    RegExp, Error, Map, Set, Promise, Intl,
    parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
    addEventListener() {}, removeEventListener() {}, scrollTo() {},
    matchMedia() { return { matches: false, addEventListener() {}, addListener() {} }; }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  for (const src of scriptsOf(html)) {
    vm.runInContext(src, sandbox, { filename: label + '_Exam_Prep.html' });
  }
  Object.defineProperty(sandbox, '__store', { value: store, enumerable: false });
  return sandbox;
}
