#!/usr/bin/env node
/**
 * Copy ihub_confidence.js into the inline block of each exam page.
 *
 * The pages are handed around as single files and must keep working offline,
 * so they cannot load the module with a script-src tag. Each page holds a
 * generated copy between its BEGIN and END marker comments.
 *
 * Rebuild every copy after editing ihub_confidence.js:
 *   node tools/inline_confidence.mjs
 * Check that every copy is current (both test suites do this too):
 *   node tools/inline_confidence.mjs --check
 */
import fs from 'node:fs';

const root = new URL('..', import.meta.url);
const MODULE = 'ihub_confidence.js';
const PAGES = ['MD_Exam_Prep.html', 'VA_Exam_Prep.html', 'GA_Exam_Prep.html'];
const BEGIN = `/* BEGIN ${MODULE}`;
const END = `/* END ${MODULE} */`;
const REBUILD = 'node tools/inline_confidence.mjs';

const read = (name) => fs.readFileSync(new URL(name, root), 'utf8');
const source = read(MODULE).trimEnd() + '\n';

function bounds(page, html) {
  const start = html.indexOf(BEGIN);
  if (start < 0) throw new Error(`${page}: missing "${BEGIN}" marker`);
  if (html.indexOf(BEGIN, start + 1) >= 0) throw new Error(`${page}: "${BEGIN}" appears more than once`);
  const end = html.indexOf(END, start);
  if (end < 0) throw new Error(`${page}: missing "${END}" marker`);
  const bodyStart = html.indexOf('\n', start) + 1;
  if (!bodyStart || bodyStart > end) throw new Error(`${page}: the BEGIN marker needs its own line`);
  return { bodyStart, end };
}

function rebuilt(page, html) {
  const { bodyStart, end } = bounds(page, html);
  return html.slice(0, bodyStart) + source + html.slice(end);
}

const check = process.argv.includes('--check');
const pages = PAGES.map((page) => ({ page, html: read(page) }));
const stale = [];
let updated = 0;

for (const { page, html } of pages) {
  const next = rebuilt(page, html);
  if (next === html) continue;
  if (check) { stale.push(page); continue; }
  fs.writeFileSync(new URL(page, root), next);
  updated += 1;
}

if (check) {
  if (stale.length) {
    console.error(`${MODULE} has drifted from ${stale.join(', ')}.`);
    console.error(`Rebuild the inline copies with: ${REBUILD}`);
    process.exit(1);
  }
  console.log(`inline confidence copies match ${MODULE}`);
} else {
  console.log(`inline confidence updated in ${updated} of ${PAGES.length} pages`);
}
