/**
 * The inlined confidence layer, shared by both exam suites.
 *
 * The pages are handed around as single files and must work offline, so each
 * one carries a generated copy of ihub_confidence.js inside its own script
 * block. Both suites fail here when a copy has drifted from the module.
 */
import fs from 'node:fs';
import assert from 'assert';

const root = new URL('..', import.meta.url);
export const confidenceSource = fs.readFileSync(new URL('ihub_confidence.js', root), 'utf8');

const CONF_BEGIN = '/* BEGIN ihub_confidence.js';
const CONF_END = '/* END ihub_confidence.js */';

export function assertInlinedConfidence(name, html) {
  const start = html.indexOf(CONF_BEGIN);
  assert.notEqual(start, -1, name + ' carries the inlined confidence layer');
  assert.equal(html.indexOf(CONF_BEGIN, start + 1), -1, name + ' inlines the confidence layer once');
  const end = html.indexOf(CONF_END, start);
  assert.notEqual(end, -1, name + ' closes the inlined confidence layer');
  const body = html.slice(html.indexOf('\n', start) + 1, end).trim();
  assert.equal(body, confidenceSource.trim(), name + ' inlined confidence layer is stale - rebuild it with: node tools/inline_confidence.mjs');
  assert.equal(/<script[^>]*\bsrc=[^>]*ihub_confidence\.js/.test(html), false, name + ' keeps the confidence layer inline for offline copies');
}
