/* ihub_store.js - the one place a page reads, writes and backs up its save.
 *
 * Three ways a page could lose a student's progress, all of them silent:
 *
 *   1. `save()` swallowed every error. A full or blocked storage wrote nothing
 *      and said nothing, while the student kept answering.
 *   2. `load()` swallowed a parse failure and left the defaults in place, so
 *      the next answer saved those defaults over a blob that was still on disk
 *      and might still have been recoverable.
 *   3. `boot()` deleted the whole save when any step of starting up threw.
 *
 * So a write keeps the copy it is about to replace in a second slot, a read
 * falls back to that slot, a save that cannot be read is left untouched (the
 * page blocks writing rather than overwriting it), and a failure is put in
 * front of the student instead of in a console nobody reads.
 *
 * `exportText` and `parseImport` are the manual escape hatch: a JSON file that
 * can leave the device and come back, which is the only backup a student has
 * if they clear the browser or change phones.
 *
 * Each page carries a generated copy inline, between a BEGIN and an END marker
 * comment, because the pages are handed out as single files and must work
 * offline. Edit this file, not the copy, then rebuild:
 *
 *   node tools/inline_store.mjs
 *
 * Everything here takes the page's storage key as its first argument and knows
 * nothing about what the save contains.
 */
var IHUB_STORE = (function () {
  'use strict';

  var PREV = ':prev';            /* the copy that was current before this write */
  var NOTICE_ID = 'ihub-store-notice';
  var FILE = 'insurance-hub-backup';
  var VERSION = 1;

  function storage() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
      if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    } catch (e) { /* a blocked storage throws on the property itself */ }
    return null;
  }

  function get(key) {
    try {
      var s = storage();
      return s ? s.getItem(key) : null;
    } catch (e) { return null; }
  }

  function parse(text) {
    if (typeof text !== 'string' || !text) return { ok: false };
    try { return { ok: true, data: JSON.parse(text) }; } catch (e) { return { ok: false }; }
  }

  /* The save, or the one before it. `corrupt` says there was something in the
     main slot that would not parse - the caller must not overwrite it. */
  function read(key) {
    var main = get(key), prev = get(key + PREV);
    if (main !== null) {
      var a = parse(main);
      if (a.ok) return { ok: true, data: a.data, source: 'current', corrupt: false };
    }
    if (prev !== null) {
      var b = parse(prev);
      if (b.ok) return { ok: true, data: b.data, source: 'previous', corrupt: main !== null };
    }
    return { ok: false, data: null, source: null, corrupt: main !== null || prev !== null };
  }

  /* Rotate the outgoing copy into the previous slot, then write the new one.
     Only a copy that parses is rotated: promoting a corrupt blob into the
     backup slot would throw away the last good save. A rotation that fails
     (quota) is ignored, because the new save matters more. */
  function write(key, object) {
    var text;
    try { text = JSON.stringify(object); } catch (e) { return { ok: false, error: 'encode' }; }
    var s = storage();
    if (!s) return { ok: false, error: 'unavailable' };
    var current = get(key);
    if (current && current !== text && parse(current).ok) {
      try { s.setItem(key + PREV, current); } catch (e) { /* keep going */ }
    }
    try {
      s.setItem(key, text);
      return { ok: true, bytes: text.length };
    } catch (e) {
      return { ok: false, error: (e && e.name) || 'write' };
    }
  }

  /* Only the student's own choice may erase both slots. */
  function reset(key) {
    var s = storage();
    if (!s) return { ok: false };
    try {
      s.removeItem(key);
      s.removeItem(key + PREV);
      return { ok: true };
    } catch (e) { return { ok: false }; }
  }

  /* A file that identifies itself, so a stray JSON file cannot be restored as
     a save by accident. */
  function exportText(object, meta) {
    return JSON.stringify({
      _file: FILE,
      _version: VERSION,
      _page: (meta && meta.page) || '',
      _at: new Date().toISOString(),
      data: object
    }, null, 2);
  }

  function parseImport(text) {
    var parsed = parse(text);
    if (!parsed.ok) return { ok: false, error: 'not-json' };
    var value = parsed.data;
    if (!value || typeof value !== 'object') return { ok: false, error: 'not-object' };
    var data = (value._file === FILE && value.data && typeof value.data === 'object') ? value.data : value;
    var looksLikeSave = data && typeof data === 'object' &&
      (typeof data.total !== 'undefined' || typeof data.reviewHistory !== 'undefined' || typeof data.srs !== 'undefined');
    if (!looksLikeSave) return { ok: false, error: 'not-a-save' };
    return { ok: true, data: data, page: value._page || '' };
  }

  function clearNotice() {
    if (typeof document === 'undefined' || !document) return;
    var box = document.getElementById ? document.getElementById(NOTICE_ID) : null;
    if (box && box.parentNode) box.parentNode.removeChild(box);
  }

  /* A failure the student can see. Deliberately not a toast: it stays until it
     is dismissed, because it describes a condition that is still true. */
  function notice(title, text, tone) {
    if (typeof document === 'undefined' || !document || !document.createElement) return null;
    clearNotice();
    var parent = document.body || document.documentElement;
    if (!parent || !parent.appendChild) return null;
    var box = document.createElement('div');
    box.id = NOTICE_ID;
    box.setAttribute('role', 'alert');
    box.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;margin:0 auto;max-width:560px;' +
      'border-radius:12px;padding:14px 16px;font:14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;' +
      'box-shadow:0 10px 30px rgba(0,0,0,.28);color:#fff;background:' + (tone === 'info' ? '#1B6F50' : '#8a1c1c');
    var head = document.createElement('div');
    head.textContent = String(title || '');
    head.style.cssText = 'font-weight:700;margin-bottom:5px';
    var body = document.createElement('div');
    body.textContent = String(text || '');
    var close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Dismiss';
    close.style.cssText = 'margin-top:10px;border:0;border-radius:8px;padding:8px 12px;font:inherit;cursor:pointer;' +
      'background:rgba(255,255,255,.18);color:#fff';
    close.onclick = clearNotice;
    box.appendChild(head);
    box.appendChild(body);
    box.appendChild(close);
    parent.appendChild(box);
    return box;
  }

  /* What every page calls after a write. Success clears a standing warning, so
     the notice disappears when storage starts working again. */
  function writeStatus(result) {
    if (result && result.ok) { clearNotice(); return result; }
    notice('Your progress is not being saved',
      'This browser is out of storage space or is blocking it. Nothing you answer from now on is written to this device. ' +
      'Use Download backup in the Report tab to keep the session before closing the page.', 'error');
    return result;
  }

  return {
    read: read,
    write: write,
    reset: reset,
    exportText: exportText,
    parseImport: parseImport,
    notice: notice,
    clearNotice: clearNotice,
    writeStatus: writeStatus
  };
})();
