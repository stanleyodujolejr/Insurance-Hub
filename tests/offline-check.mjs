/**
 * The pages are handed out as single files and must work offline, which is the
 * reason the shared layer is inlined instead of loaded with a script tag.
 *
 * The only remote asset allowed is the PDF helper. It already degrades when it
 * is missing, and it is the one thing that cannot be inlined.
 *
 * Run: node tests/offline-check.mjs
 */
import fs from 'node:fs';
import assert from 'node:assert';

const PAGES = ['MD_Exam_Prep.html', 'VA_Exam_Prep.html', 'GA_Exam_Prep.html'];
const ALLOWED = new Set(['https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js']);

for (const page of PAGES) {
  const html = fs.readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
  const remote = [...html.matchAll(/<(?:script|link|img)\b[^>]*\b(?:src|href)=["'](https?:\/\/[^"']+)["']/gi)].map((m) => m[1]);
  const unexpected = remote.filter((url) => !ALLOWED.has(url));
  assert.deepEqual(unexpected, [], `${page} loads no remote asset except the documented PDF helper`);
  assert.equal(/@import\s+url\(\s*["']?https?:/i.test(html), false, `${page} imports no remote stylesheet`);
  assert.equal(/<script[^>]*\bsrc=[^>]*ihub_confidence\.js/.test(html), false, `${page} keeps the confidence layer inline`);
}

console.log('offline-check: ok');
