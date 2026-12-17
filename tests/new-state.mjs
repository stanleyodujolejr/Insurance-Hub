/**
 * Tests for tools/new_state.mjs, the starter generator for a new state page.
 *
 * The generator copies the MD page, swaps the state content from a JSON
 * outline, and refreshes the four shared layers. These tests build the sample
 * outline in examples/ into a temp directory (never the repo root), check the
 * page content, the layer copies, the old-state leaks and a full page boot,
 * then check outline validation and the --check / --force behaviour.
 *
 * Run: node tests/new-state.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { bootPage } from './page-boot.mjs';
import { validateOutline } from '../tools/new_state.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUTLINE_PATH = path.join(ROOT, 'examples', 'new_state_outline.json');
const outline = JSON.parse(fs.readFileSync(OUTLINE_PATH, 'utf8'));
const LAYERS = ['ihub_confidence.js', 'ihub_stats.js', 'ihub_store.js', 'ihub_blueprint.js'];
const ALLOWED_REMOTE = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
const TOPICS = outline.topics.flatMap((g) => g.topics.map((t) => t.label));
const LAW_TOPICS = outline.topics.find((g) => g.stateLaw).topics.map((t) => t.label);
const QUESTIONS = outline.bank.concat(outline.newBank);

function run(args) {
  return spawnSync(process.execPath, ['tools/new_state.mjs', ...args], { cwd: ROOT, encoding: 'utf8' });
}

function stripShared(html) {
  return html.replace(/\/\* BEGIN ihub_[a-z_]+\.js[^\n]*\*\/[\s\S]*?\/\* END ihub_[a-z_]+\.js \*\//g, '');
}

function layerBody(html, mod) {
  const begin = html.indexOf(`/* BEGIN ${mod}`);
  assert.ok(begin >= 0, `BEGIN marker for ${mod}`);
  const start = html.indexOf('\n', begin) + 1;
  const end = html.indexOf(`/* END ${mod} */`, start);
  assert.ok(end >= 0, `END marker for ${mod}`);
  return html.slice(start, end);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ihub-new-state-'));
try {
  const outFile = path.join(tmp, 'XX_Exam_Prep.html');
  const result = run(['--outline', OUTLINE_PATH, '--out', outFile]);
  assert.equal(result.status, 0, 'generator runs: ' + result.stderr);
  const html = fs.readFileSync(outFile, 'utf8');

  /* Marker, header and state identity */
  assert.ok(html.includes('<!-- ihub:generated-state code=XX -->'), 'generated marker');
  assert.ok(html.includes(`<title>XX Exam Prep \u2014 Example State Life &amp; Health Licensing</title>`), 'title');
  assert.ok(html.includes('<h1>XX Exam Prep</h1>'), 'header h1');
  assert.ok(html.includes(`Example State Life &amp; Health &middot; ${TOPICS.length} topics &middot; ${QUESTIONS.length} questions &middot; answers shuffled each attempt`), 'header subtitle with counts');
  assert.ok(html.includes('var COACH_STATE="XX", COACH_STATE_NAME="Example State";'), 'coach state');
  assert.ok(html.includes('id="mode-xx" onclick="setMode(\'xx\')"'), 'state law mode button');
  assert.ok(html.includes("bind('#mode-xx',function(){setMode('xx');});"), 'state law button binding');
  assert.ok(html.includes('const XX_TOPICS=TOPIC_GROUPS[1].topics.map(t=>t.label);'), 'state-law topic list');
  assert.ok(html.includes("const SK='xx_exam_v1';"), 'save key');
  assert.ok(html.includes('var TRACK_DEFS={"XX":{}};'), 'track defs');
  assert.ok(html.includes('var TRACK_LH={label:"Life & Health",items:10,minutes:20,scored:8,unscored:2,'), 'track label and counts');
  assert.ok(html.includes('var FINAL_FULL_SIGNAL=10;'), 'full exam signal');
  assert.ok(html.includes('Simulated final exam for Demo Series 00-00 (Example State).'), 'final exam text');
  assert.ok(html.includes('Half (4 scored + 1 unscored &middot; 10 min)'), 'half exam button');
  assert.ok(html.includes('Real exam (8 scored + 2 unscored &middot; 20 min)'), 'full exam button');
  assert.ok(html.includes('doc.text("XX Exam Prep \u2014 Example State L&H Review Export",ML,11);'), 'PDF title');

  /* New content */
  QUESTIONS.forEach((q) => {
    assert.ok(html.includes(JSON.stringify(q.question)), 'question in page: ' + q.question.slice(0, 50));
  });
  TOPICS.forEach((label) => {
    assert.ok(html.includes(JSON.stringify(label)), 'topic in page: ' + label);
  });
  assert.ok(html.includes('"Example licensing rule"'), 'glossary term in page');
  assert.ok(html.includes('"Example free look"'), 'second glossary term in page');
  assert.ok(html.includes('"What is insurable interest?"'), 'coach chip in page');

  /* No old-state content outside the shared layers */
  assert.equal(html.includes('const MD_TOPICS'), false, 'old topic list name is gone');
  assert.equal(html.includes("bind('#mode-md'"), false, 'old mode binding is gone');
  const stripped = stripShared(html).split('Example State').join('\u00a7').split('XX').join('\u00a7');
  assert.equal(/Maryland/i.test(stripped), false, 'no Maryland text outside shared layers');
  assert.equal(/\bMD\b/.test(stripped), false, 'no MD code outside shared layers');
  assert.equal(/md_exam|mode-md|MD laws only|MD Exam Prep/.test(stripped), false, 'no MD identifiers outside shared layers');

  /* Shared layers are the current module copies and stay inline */
  for (const mod of LAYERS) {
    const source = fs.readFileSync(path.join(ROOT, mod), 'utf8').trimEnd() + '\n';
    assert.equal(layerBody(html, mod), source, `${mod} copy is current`);
    assert.equal(/<script[^>]*\bsrc=[^>]*ihub_/.test(html), false, `${mod} is not loaded with a script src`);
  }
  const remote = [...html.matchAll(/<(?:script|link|img)\b[^>]*\b(?:src|href)=["'](https?:\/\/[^"']+)["']/gi)].map((m) => m[1]);
  assert.deepEqual(remote.filter((u) => u !== ALLOWED_REMOTE), [], 'no remote asset except the documented PDF helper');
  assert.ok(/\nboot\(\);/.test(html), 'page calls boot()');

  /* The generated page boots and runs its own state-law mode */
  const page = bootPage(html, 'XX');
  assert.equal(page.COACH_STATE, 'XX');
  assert.equal(page.COACH_STATE_NAME, 'Example State');
  const info = vm.runInContext('({bank: BANK.length, topics: ALL_TOPICS.slice(), law: XX_TOPICS.slice(), sk: SK, outline: OUTLINE_WEIGHTS.length, cards: cardTerms().length})', page);
  assert.equal(info.bank, QUESTIONS.length, 'bank holds the outline questions');
  assert.deepEqual(info.topics, TOPICS, 'all topics reach ALL_TOPICS');
  assert.deepEqual(info.law, LAW_TOPICS, 'state law topics come from the marked group');
  assert.equal(info.sk, 'xx_exam_v1');
  assert.equal(info.outline, outline.outline.length);
  assert.ok(info.cards > outline.glossary.length, 'coach glossary and card deck still hold the base terms');
  assert.equal(vm.runInContext('COACH_G.filter(function(g){return g[0]==="Example free look";}).length', page), 1, 'outline glossary term reaches COACH_G');
  page.setMode('xx');
  assert.deepEqual(vm.runInContext('getTopics()', page), LAW_TOPICS, 'state law mode selects the state law topics');
  page.setMode('random');
  page.generateQuestions();
  assert.equal(vm.runInContext('state.mode', page), 'random');

  /* A second run replaces its own output; --check reports matches and stale files */
  const checkOk = run(['--outline', OUTLINE_PATH, '--out', outFile, '--check']);
  assert.equal(checkOk.status, 0, '--check accepts a current page: ' + checkOk.stderr);
  const rewritten = run(['--outline', OUTLINE_PATH, '--out', outFile]);
  assert.equal(rewritten.status, 0, 'generator replaces its own output without --force');
  fs.writeFileSync(outFile, 'stale copy');
  const checkStale = run(['--outline', OUTLINE_PATH, '--out', outFile, '--check']);
  assert.notEqual(checkStale.status, 0, '--check fails on a stale page');

  /* A file the generator did not make is protected unless --force is passed */
  const guardFile = path.join(tmp, 'guard.html');
  fs.writeFileSync(guardFile, '<html>keep me</html>');
  const blocked = run(['--outline', OUTLINE_PATH, '--out', guardFile]);
  assert.notEqual(blocked.status, 0, 'generator refuses a file it did not make');
  assert.equal(fs.readFileSync(guardFile, 'utf8'), '<html>keep me</html>', 'blocked file is untouched');
  const forced = run(['--outline', OUTLINE_PATH, '--out', guardFile, '--force']);
  assert.equal(forced.status, 0, '--force replaces it: ' + forced.stderr);
  assert.ok(fs.readFileSync(guardFile, 'utf8').includes('<!-- ihub:generated-state code=XX -->'), 'forced output is generated');

  /* Optional fields fall back to sane defaults */
  const minimal = {
    code: 'YY',
    name: 'Example Two',
    exam: { scored: 2, unscored: 0, minutes: 5 },
    topics: [{ group: 'BASICS', topics: [{ ch: 'Ch. 1', label: 'Alpha topic' }, { ch: 'Ch. 2', label: 'Beta topic' }] }],
    outline: [{ key: '1', name: 'All content', weight: 1, items: 2, topics: ['Alpha topic', 'Beta topic'] }],
    bank: [
      { topic: 'Alpha topic', question: 'Which choice is the correct demo answer?', options: { A: 'First choice', B: 'Second choice', C: 'Third choice', D: 'Fourth choice' }, correct: 'A', explanation: 'This demo explanation is long enough to pass the outline check and teach nothing else.' },
      { topic: 'Beta topic', question: 'Which letter is the correct second demo answer?', options: { A: 'Wrong choice', B: 'Another wrong choice', C: 'The right choice', D: 'Last wrong choice' }, correct: 'C', explanation: 'A second demo explanation that clears the forty character floor set by the outline validator.' }
    ]
  };
  assert.deepEqual(validateOutline(minimal), [], 'minimal outline is valid');
  const minimalPath = path.join(tmp, 'yy.json');
  const minimalOut = path.join(tmp, 'YY_Exam_Prep.html');
  fs.writeFileSync(minimalPath, JSON.stringify(minimal));
  const minRun = run(['--outline', minimalPath, '--out', minimalOut]);
  assert.equal(minRun.status, 0, 'minimal outline builds: ' + minRun.stderr);
  const minHtml = fs.readFileSync(minimalOut, 'utf8');
  assert.ok(minHtml.includes("const SK='yy_exam_v1';"), 'default storage key');
  assert.ok(minHtml.includes('var TRACK_DEFS={"YY":{}};'), 'default track defs');
  assert.ok(minHtml.includes('var TRACK_LH={label:"Life & Health",items:2,minutes:5,scored:2,unscored:0,source:"Example Two producer exam (Example Two).'), 'default track source');
  assert.ok(minHtml.includes('var COACH_STATE="YY", COACH_STATE_NAME="Example Two";'), 'minimal coach state');
  assert.ok(minHtml.includes('<!-- ihub:generated-state code=YY -->'), 'minimal marker');
  assert.equal(/Maryland|md_exam|mode-md/.test(stripShared(minHtml).split('Example Two').join('\u00a7')), false, 'minimal page has no old-state text');
  const minPage = bootPage(minHtml, 'YY');
  assert.equal(minPage.COACH_STATE, 'YY');
  assert.equal(vm.runInContext('BANK.length', minPage), 2);

  /* Outline validation catches broken content with a clear message */
  const base = JSON.parse(JSON.stringify(outline));
  function expectError(mutate, needle, options) {
    const copy = JSON.parse(JSON.stringify(base));
    mutate(copy);
    const errors = validateOutline(copy, options);
    assert.ok(errors.some((e) => e.includes(needle)), `expected error with "${needle}", got: ${JSON.stringify(errors)}`);
  }
  expectError((o) => { delete o.code; }, 'code');
  expectError((o) => { o.name = 'Bad <name>'; }, 'name');
  expectError((o) => { o.exam.passPercent = 65; }, 'passPercent');
  expectError((o) => { o.exam.items = 12; }, 'exam.items');
  expectError((o) => { o.topics[0].topics.push({ ch: 'X', label: o.topics[0].topics[0].label }); }, 'more than once');
  expectError((o) => { o.topics.push({ group: 'Empty', topics: [] }); }, 'non-empty array');
  expectError((o) => { delete o.bank[0].options.D; }, 'exactly options A, B, C and D');
  expectError((o) => { o.bank[0].correct = 'E'; }, 'correct must be');
  expectError((o) => { o.bank[0].explanation = 'Too short.'; }, 'explanation');
  expectError((o) => { o.bank[0].topic = 'Unknown topic'; }, 'not in topics');
  expectError((o) => { delete o.bank[0].topic; }, 'uses topic');
  expectError((o) => { o.bank[0].question = 'Bad </script> stem in the question bank'; }, '</script');
  expectError((o) => { o.outline[0].weight = 0.7; }, 'add up to 1');
  expectError((o) => { o.outline[0].items = 2; }, 'add up to exam.scored');
  expectError((o) => { o.outline[0].topics.push('No such topic'); }, 'unknown topic');
  expectError((o) => { o.newBank = [JSON.parse(JSON.stringify(o.bank[0]))]; }, 'repeats an earlier question stem');
  expectError((o) => { o.storageKey = 'md_exam_v2'; }, 'base page key', { baseStorageKey: 'md_exam_v2' });
  expectError((o) => { o.bank = []; }, 'bank must be a non-empty array');
  expectError((o) => { o.outline = []; }, 'outline must be a non-empty array');
  /* A topic in the topic list with no questions is caught too */
  const uncovered = JSON.parse(JSON.stringify(outline));
  uncovered.bank = uncovered.bank.filter((q) => q.topic !== 'Policy provisions and riders');
  uncovered.newBank = uncovered.newBank.filter((q) => q.topic !== 'Policy provisions and riders');
  assert.ok(validateOutline(uncovered).some((e) => e.includes('topic "Policy provisions and riders" has no questions')), 'empty topic is reported');

  console.log('new-state: ok');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
