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
import { inlineLayer } from './inline.mjs';

const module = 'ihub_confidence.js';
const pages = ['MD_Exam_Prep.html', 'VA_Exam_Prep.html', 'GA_Exam_Prep.html'];
const check = process.argv.includes('--check');

try {
  const stale = inlineLayer({ dir: new URL('..', import.meta.url), module, pages, check });
  if (!check) {
    console.log(`inline confidence updated in ${stale.length} of ${pages.length} pages`);
  } else if (stale.length) {
    console.error(`${module} has drifted from ${stale.join(', ')}.`);
    console.error(`Rebuild the inline copies with: node tools/inline_confidence.mjs`);
    process.exit(1);
  } else {
    console.log(`inline confidence copies match ${module}`);
  }
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
