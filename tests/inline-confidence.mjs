/**
 * Tests for the inliner that keeps the pages' generated copies current.
 * No network, no browser, no page boot: the tool is driven on temporary files.
 *
 * Run: node tests/inline-confidence.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';
import { pathToFileURL } from 'node:url';
import { inlineLayer } from '../tools/inline.mjs';

const PAGES = ['MD_Exam_Prep.html', 'VA_Exam_Prep.html', 'GA_Exam_Prep.html'];
const PAGE = '<script>\n/* BEGIN layer.js - generated */\nold body\n/* END layer.js */\n</script>\n';
const PAGE_NAME = 'page.html';

/* The copies committed in the three pages are current. */
assert.deepEqual(
  inlineLayer({ dir: new URL('..', import.meta.url), module: 'ihub_confidence.js', pages: PAGES, check: true }),
  [],
  'the three pages carry the current confidence copy'
);

function fixture(moduleSource, pageHtml) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ihub-inline-'));
  fs.writeFileSync(path.join(dir, 'layer.js'), moduleSource);
  fs.writeFileSync(path.join(dir, PAGE_NAME), pageHtml);
  return { dir, url: pathToFileURL(dir + path.sep), read: () => fs.readFileSync(path.join(dir, PAGE_NAME), 'utf8') };
}

const run = (fixtureDir, extra = {}) =>
  inlineLayer({ dir: fixtureDir.url, module: 'layer.js', pages: [PAGE_NAME], ...extra });

/* Rewrites the body and leaves the markers and the rest of the page alone. */
let f = fixture('var A = 1;\n', PAGE);
assert.deepEqual(run(f), [PAGE_NAME], 'a stale copy is reported as changed');
assert.match(f.read(), /\/\* BEGIN layer\.js - generated \*\/\nvar A = 1;\n\/\* END layer\.js \*\/\n<\/script>/);
assert.equal(f.read().includes('old body'), false, 'the old body is replaced');

/* A second run changes nothing. */
assert.deepEqual(run(f), [], 'a current copy is left alone');

/* --check reports the page but does not write it. */
fs.writeFileSync(path.join(f.dir, 'layer.js'), 'var A = 2;\n');
assert.deepEqual(run(f, { check: true }), [PAGE_NAME], 'check mode reports drift');
assert.equal(f.read().includes('var A = 1;'), true, 'check mode leaves the page untouched');
assert.deepEqual(run(f), [PAGE_NAME]);
assert.equal(f.read().includes('var A = 2;'), true, 'build mode writes the new body');

/* A missing or doubled marker fails loudly, naming the page. */
assert.throws(() => run(fixture('var A = 1;\n', '<script>\nplain page\n</script>\n')), /page\.html: missing "\/\* BEGIN layer\.js" marker/);
assert.throws(
  () => run(fixture('var A = 1;\n', '<script>\n/* BEGIN layer.js */\n/* BEGIN layer.js */\nold\n/* END layer.js */\n</script>\n')),
  /page\.html: "\/\* BEGIN layer\.js" appears more than once/
);
assert.throws(
  () => run(fixture('var A = 1;\n', '<script>\n/* BEGIN layer.js */\nold\n</script>\n')),
  /page\.html: missing "\/\* END layer\.js \*\/" marker/
);

/* The BEGIN marker needs its own line, so the END marker can be found. */
assert.throws(
  () => run(fixture('var A = 1;\n', '<script>/* BEGIN layer.js */old/* END layer.js */</script>\n')),
  /page\.html: the BEGIN marker needs its own line/
);

/* A source that would close the page's script block early is refused. */
assert.throws(
  () => run(fixture("var A = '</script>';\n", PAGE)),
  /contains "<\/script", which would close the page's script block early/
);

/* Trailing blank lines in the source do not leak into the page. */
f = fixture('var A = 1;\n\n\n', PAGE);
run(f);
assert.equal(f.read().includes('var A = 1;\n\n\n'), false, 'the body is trimmed to one trailing newline');

console.log('inline-confidence: ok');
