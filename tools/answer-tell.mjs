#!/usr/bin/env node
/**
 * Measure the "wordiest option is the answer" tell in the three question banks.
 *
 * The pages shuffle the four options at display time, so the key letter is not
 * exploitable. Length still is: if the correct option is usually the longest,
 * a student can answer by picking the longest string without knowing anything.
 * That inflates their accuracy, their readiness and the numbers the coach sees,
 * and it trains a habit the real exam punishes.
 *
 * The three banks sat at 81%, 76% and 78% when this tool was written, against
 * roughly 25% by chance. So this is a ratchet, not a wall:
 *
 *   node tools/answer-tell.mjs                  report only, always exits 0
 *   node tools/answer-tell.mjs --write-baseline record today's rates as ceilings
 *   node tools/answer-tell.mjs --ratchet        fail only if a page gets worse
 *   node tools/answer-tell.mjs --max 70         absolute target, fails today
 *
 * The ceilings live in tools/answer-tell-baseline.json. New questions may not
 * raise one; lowering a ceiling is how a content pass shows its progress.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PAGES = ['MD_Exam_Prep.html', 'VA_Exam_Prep.html', 'GA_Exam_Prep.html'];
const BASELINE = path.join(root, 'tools', 'answer-tell-baseline.json');
const TARGET = 70;
const EPS = 0.005; // two-decimal storage, so ignore float noise below this
const MIN_TOPIC = 8;
const OFFENDERS = 8;
const STEM = 80;

function usage(message) {
  if (message) console.error(`answer-tell: ${message}\n`);
  console.error(`Usage: node tools/answer-tell.mjs [mode]

Modes (one at a time; report is the default):
  --write-baseline   record each page's current rate as its ceiling
  --ratchet          fail when a page is worse than its recorded ceiling
  --max <pct>        fail when a page is above an absolute rate

The ceiling file is tools/answer-tell-baseline.json. Writing refuses to raise
an existing ceiling; lower it as the content improves.`);
  process.exit(2);
}

/* The pages declare BANK and OUTLINE_WEIGHTS on one line each, the way
   tests/bank-check.mjs reads them. OUTLINE_WEIGHTS is JavaScript, not JSON. */
function declaration(html, name) {
  const line = html.split('\n').find((row) => row.startsWith(`const ${name}=`));
  if (!line) throw new Error(`${name} is not declared on one line`);
  return line;
}

function readPage(file) {
  const html = fs.readFileSync(path.join(root, file), 'utf8');
  const line = declaration(html, 'BANK');
  const bank = JSON.parse(line.slice('const BANK='.length, line.lastIndexOf('];') + 1));
  /* MD and VA append a NEW_BANK after BANK. Include it so the ratchet
     measures every question the page shows. */
  const extra = html.split('\n').find((row) => row.startsWith('const NEW_BANK='));
  if (extra) {
    bank.push(...JSON.parse(extra.slice('const NEW_BANK='.length, extra.lastIndexOf('];') + 1)));
  }
  const outline = vm.runInNewContext(declaration(html, 'OUTLINE_WEIGHTS') + '\nOUTLINE_WEIGHTS');
  return { bank, outline };
}

const letters = ['A', 'B', 'C', 'D'];
const stemOf = (text) => {
  const clean = String(text).replace(/\s+/g, ' ').trim();
  return clean.length > STEM ? clean.slice(0, STEM - 1) + '…' : clean;
};

function measure(bank) {
  const byTopic = new Map();
  const offenders = [];
  let longest = 0;
  let tie = 0;
  let shortest = 0;

  for (const q of bank) {
    const lengths = letters.map((l) => String(q.options[l] ?? '').length);
    const correctLen = String(q.options[q.correct] ?? '').length;
    const others = letters.filter((l) => l !== q.correct).map((l) => String(q.options[l] ?? '').length);
    const longestOther = Math.max(...others);
    const shortestOther = Math.min(...others);

    const entry = byTopic.get(q.topic) || { n: 0, longest: 0, tie: 0 };
    entry.n++;

    if (correctLen > longestOther) {
      longest++;
      entry.longest++;
    } else if (correctLen === longestOther) {
      tie++;
      entry.tie++;
    }
    if (correctLen < shortestOther) shortest++;

    byTopic.set(q.topic, entry);
    if (correctLen > longestOther) {
      offenders.push({
        margin: correctLen - longestOther,
        topic: q.topic,
        stem: stemOf(q.question),
        correctLen,
        longestOther
      });
    }
  }

  const total = bank.length;
  return {
    total,
    longest,
    tie,
    shortest,
    rate: total ? (100 * longest) / total : 0,
    byTopic,
    offenders: offenders.sort((a, b) => b.margin - a.margin || a.stem.localeCompare(b.stem))
  };
}

function readBaseline() {
  if (!fs.existsSync(BASELINE)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
    return parsed && typeof parsed === 'object' && parsed.pages && typeof parsed.pages === 'object' ? parsed : null;
  } catch (err) {
    throw new Error(`tools/answer-tell-baseline.json is not valid JSON: ${err.message}`);
  }
}

const round2 = (n) => Number(n.toFixed(2));
const fixed2 = (n) => n.toFixed(2) + '%';
const fixed1 = (n) => n.toFixed(1) + '%';

/* ---------- arguments ---------- */
const argv = process.argv.slice(2);
let mode = 'report';
let max = null;
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i];
  if (arg === '--ratchet') {
    if (mode !== 'report') usage('pass only one mode');
    mode = 'ratchet';
  } else if (arg === '--write-baseline') {
    if (mode !== 'report') usage('pass only one mode');
    mode = 'baseline';
  } else if (arg === '--max' || arg.startsWith('--max=')) {
    if (mode !== 'report') usage('--max cannot be combined with another mode');
    const value = arg.includes('=') ? arg.slice('--max='.length) : argv[++i];
    max = Number(value);
    if (value === undefined || !isFinite(max) || max <= 0 || max > 100) usage('--max needs a percentage between 0 and 100');
    mode = 'max';
  } else if (arg === '--help' || arg === '-h') {
    usage();
  } else {
    usage(`unknown argument "${arg}"`);
  }
}

/* ---------- measure ---------- */
const results = PAGES.map((file) => {
  const { bank, outline } = readPage(file);
  const m = measure(bank);
  return { file, outline, ...m };
});

/* ---------- report ---------- */
const modeLine = {
  report: 'report mode (reports only, no gate)',
  ratchet: `ratchet mode (ceiling from ${path.relative(root, BASELINE)})`,
  baseline: 'write-baseline mode',
  max: `absolute mode (target ${max}%)`
}[mode];
console.log(`answer-tell: ${modeLine}`);
console.log(`            target ${TARGET}% of questions with the correct option strictly the longest\n`);

for (const r of results) {
  console.log(`${r.file}  ${r.total} questions  correct-is-longest ${fixed1(r.rate)} (${r.longest})` +
    `  tie ${r.tie}  correct-is-shortest ${r.shortest}`);
}

if (mode === 'baseline') {
  const existing = readBaseline();
  const pages = existing ? { ...existing.pages } : {};
  const refused = [];
  console.log('');
  for (const r of results) {
    const rate = round2(r.rate);
    const ceiling = pages[r.file];
    if (typeof ceiling === 'number' && rate > ceiling + EPS) {
      refused.push(`${r.file}: ${fixed2(rate)} would raise the ${fixed2(ceiling)} ceiling — kept ${fixed2(ceiling)}`);
      continue;
    }
    if (typeof ceiling === 'number') {
      console.log(`${r.file}: ${fixed2(ceiling)} -> ${fixed2(rate)} (lowered)`);
    } else {
      console.log(`${r.file}: ${fixed2(rate)} recorded`);
    }
    pages[r.file] = rate;
  }
  fs.writeFileSync(BASELINE, JSON.stringify({
    note: 'Ceilings for tools/answer-tell.mjs --ratchet: the share of questions whose correct option is strictly the longest. New questions may not raise one. Lower them as the content is fixed.',
    target: TARGET,
    recorded: new Date().toISOString().slice(0, 10),
    pages
  }, null, 2) + '\n');
  console.log(`\nwrote ${path.relative(root, BASELINE)}`);
  if (refused.length) {
    refused.forEach((line) => console.error(`refused to raise ${line}`));
    console.error('\nanswer-tell: refused to raise an existing ceiling');
    process.exit(1);
  }
  console.log('answer-tell: ok');
  process.exit(0);
}

if (mode === 'ratchet') {
  const baseline = readBaseline();
  if (!baseline) {
    console.error(`\nanswer-tell: no ceiling recorded. Run: node tools/answer-tell.mjs --write-baseline`);
    process.exit(2);
  }
  let worse = 0;
  console.log('');
  for (const r of results) {
    const rate = round2(r.rate);
    const ceiling = baseline.pages[r.file];
    if (typeof ceiling !== 'number') {
      console.error(`${r.file}  ${fixed2(rate)}  no ceiling recorded  WORSE`);
      worse++;
      continue;
    }
    const delta = rate - ceiling;
    const status = delta > EPS ? `WORSE by ${fixed2(delta)}` : delta < -EPS ? `better by ${fixed2(-delta)}` : 'at ceiling';
    console.log(`${r.file}  ${fixed2(rate)}  ceiling ${fixed2(ceiling)}  ${status}`);
    if (delta > EPS) worse++;
  }
  if (worse) {
    console.error(`\nanswer-tell: ${worse} page(s) worse than the recorded ceiling`);
    process.exit(1);
  }
  console.log('\nanswer-tell: ok (no page above its ceiling)');
  process.exit(0);
}

/* Report and absolute modes both print the per-topic rates and the worst
   offenders, because those are what a content pass needs. */
for (const r of results) {
  const topics = [...r.byTopic.entries()]
    .filter(([, t]) => t.n >= MIN_TOPIC)
    .sort((a, b) => (100 * b[1].longest) / b[1].n - (100 * a[1].longest) / a[1].n || a[0].localeCompare(b[0]));
  if (!topics.length) continue;
  console.log(`\n${r.file} per topic (${MIN_TOPIC}+ questions)`);
  for (const [topic, t] of topics) {
    const rate = (100 * t.longest) / t.n;
    console.log(`  ${fixed1(rate).padStart(7)}  (${String(t.n).padStart(3)}q)  ${topic}`);
  }
  console.log(`${r.file} worst offenders (correct option longer than every distractor)`);
  for (const o of r.offenders.slice(0, OFFENDERS)) {
    console.log(`  +${String(o.margin).padStart(3)}  ${o.topic}  "${o.stem}"  correct ${o.correctLen}ch vs longest distractor ${o.longestOther}ch`);
  }
}

if (mode === 'max') {
  const over = results.filter((r) => r.rate > max);
  console.log('');
  for (const r of results) {
    console.log(`${r.file}  ${fixed1(r.rate)}  target ${max}%  ${r.rate > max ? 'OVER' : 'ok'}`);
  }
  if (over.length) {
    console.error(`\nanswer-tell: ${over.length} page(s) above the ${max}% target`);
    process.exit(1);
  }
  console.log(`\nanswer-tell: ok (every page at or below ${max}%)`);
  process.exit(0);
}

console.log('\nanswer-tell: report complete (exit 0 by design; use --ratchet or --max to gate)');
