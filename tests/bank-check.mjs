/**
 * Validate the question bank inside each exam page.
 *
 * The bank is one JSON line per page, so this check needs no page boot and no
 * DOM. It protects content rather than code: a question with a missing option
 * or a correct letter that matches nothing teaches the wrong answer to someone
 * sitting the exam.
 *
 * Run: node tests/bank-check.mjs
 */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert';

const PAGES = ['MD_Exam_Prep.html', 'VA_Exam_Prep.html', 'GA_Exam_Prep.html'];
const LETTERS = ['A', 'B', 'C', 'D'];

function declaration(html, name) {
  const line = html.split('\n').find((row) => row.startsWith(`const ${name}=`));
  assert.ok(line, `${name} is declared on one line`);
  return line;
}

for (const page of PAGES) {
  const html = fs.readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
  const bankLine = declaration(html, 'BANK');
  const bank = JSON.parse(bankLine.slice('const BANK='.length, bankLine.lastIndexOf('];') + 1));
  /* MD and VA append a NEW_BANK after BANK. Include it so appended items get
     the same option, explanation and topic checks. */
  const extraLine = html.split('\n').find((row) => row.startsWith('const NEW_BANK='));
  if (extraLine) {
    bank.push(...JSON.parse(extraLine.slice('const NEW_BANK='.length, extraLine.lastIndexOf('];') + 1)));
  }
  /* OUTLINE_WEIGHTS is JavaScript rather than JSON (MD and VA use single
     quotes), so evaluate the one declaration instead of parsing it. */
  const outline = vm.runInNewContext(declaration(html, 'OUTLINE_WEIGHTS') + '\nOUTLINE_WEIGHTS');
  const topics = new Set(outline.flatMap((domain) => domain.topics));

  assert.ok(bank.length > 0, `${page} has questions`);
  const stems = new Set();
  const unknown = new Set();
  bank.forEach((q, i) => {
    const where = `${page} question ${i + 1}`;
    assert.equal(typeof q.question, 'string', `${where} has a question`);
    assert.ok(q.question.trim().length > 10, `${where} has a real question, not a label`);
    assert.ok(String(q.options['A']).trim().length > 0, `${where} has text in every option`);
    assert.equal(stems.has(q.question), false, `${where} repeats an earlier question`);
    stems.add(q.question);
    assert.equal(typeof q.topic, 'string', `${where} has a topic`);
    if (!topics.has(q.topic)) unknown.add(q.topic);
    assert.deepEqual(Object.keys(q.options || {}).sort(), LETTERS, `${where} has exactly options A to D`);
    assert.ok(LETTERS.includes(q.correct), `${where} answers with a letter`);
    assert.equal(typeof q.options[q.correct], 'string', `${where} points at a real option`);
    assert.ok(q.options[q.correct].trim().length > 0, `${where} correct option has text`);
    assert.equal(typeof q.explanation, 'string', `${where} has an explanation`);
    assert.ok(q.explanation.trim().length >= 40, `${where} explains more than a stub`);
  });
  assert.equal(unknown.size, 0, `${page} topics outside OUTLINE_WEIGHTS: ${[...unknown].join(', ')}`);

  /* The other direction matters as much: a topic the official outline weights,
     and the readiness model scores, with nothing to practise in it. MD and VA
     each carried three such topics (5% and 8% of the outline weight) until
     they were noticed by hand. */
  const weighted = [...new Set(outline.flatMap((d) => d.topics))];
  const empty = weighted.filter((tp) => !bank.some((q) => q.topic === tp));
  assert.equal(empty.length, 0, `${page} outline topics with no questions: ${empty.join(', ')}`);

  console.log(`${page}: ${bank.length} questions ok, every outline topic covered`);
}

console.log('bank-check: ok');
