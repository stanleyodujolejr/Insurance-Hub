/**
 * Write a generated copy of a source file into each page that carries it.
 *
 * The exam pages are handed around as single files and must keep working
 * offline, so a shared layer is never loaded with <script src>. Each page holds
 * a generated copy between two marker comments instead. This module does the
 * rewriting; tools/inline_confidence.mjs is the command for the confidence
 * layer and the tests drive this directly.
 */
import fs from 'node:fs';

export function inlineLayer({ dir, module, pages, check = false }) {
  const begin = `/* BEGIN ${module}`;
  const end = `/* END ${module} */`;
  const source = fs.readFileSync(new URL(module, dir), 'utf8');
  /* A "</script" anywhere in the source would close the page's script block
     early, so the page would load without the layer and nothing would say so. */
  if (/<\/script/i.test(source)) {
    throw new Error(`${module} contains "</script", which would close the page's script block early`);
  }
  const body = source.trimEnd() + '\n';
  const stale = [];
  for (const page of pages) {
    const url = new URL(page, dir);
    const html = fs.readFileSync(url, 'utf8');
    const next = rebuild(page, html, begin, end, body);
    if (next === html) continue;
    stale.push(page);
    if (!check) fs.writeFileSync(url, next);
  }
  return stale;
}

function rebuild(page, html, begin, end, body) {
  const start = html.indexOf(begin);
  if (start < 0) throw new Error(`${page}: missing "${begin}" marker`);
  if (html.indexOf(begin, start + 1) >= 0) throw new Error(`${page}: "${begin}" appears more than once`);
  const stop = html.indexOf(end, start);
  if (stop < 0) throw new Error(`${page}: missing "${end}" marker`);
  const bodyStart = html.indexOf('\n', start) + 1;
  if (!bodyStart || bodyStart > stop) throw new Error(`${page}: the BEGIN marker needs its own line`);
  return html.slice(0, bodyStart) + body + html.slice(stop);
}
