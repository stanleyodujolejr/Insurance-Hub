#!/usr/bin/env node
/**
 * Build a new state exam page from a JSON content outline.
 *
 * The page is copied from an existing MD or VA page so the practice, final
 * exam, coach, sync, print and storage wiring stay the same as the pages that
 * are already checked. Only the state content is swapped: title, header,
 * state law mode, final exam text, topic list, question banks, outline
 * weights, track labels, storage key, coach state and coach chips, and the
 * optional glossary terms. Each shared layer is then rebuilt from the current
 * ihub_*.js source, so the generated page never carries a stale copy.
 *
 * Usage:
 *   node tools/new_state.mjs --outline examples/new_state_outline.json
 *   node tools/new_state.mjs --outline states/tx.json --out TX_Exam_Prep.html
 *   node tools/new_state.mjs --outline states/tx.json --check
 *
 * See the README section "Adding a new state page" for the outline fields.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const LAYERS = ['ihub_confidence.js', 'ihub_stats.js', 'ihub_store.js', 'ihub_blueprint.js'];
const DEFAULT_LICENSING = 'Life & Health';
const DEFAULT_CHIPS = [
  'What is a MEC?',
  'Elimination period vs probationary period',
  'COBRA vs conversion',
  'Own occupation vs any occupation',
  'Medigap open enrollment rules',
  'Explain nonforfeiture options',
  'Which 1035 exchanges are allowed?'
];

function escHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function jsStr(s) {
  return JSON.stringify(String(s));
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* Spell a word as \uXXXX escapes so a regex that drops base-state glossary
   terms never leaves the old state name as plain text in the new page. */
function unicodeEscaped(s) {
  return [...String(s)].map((c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
}

function isStr(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function outlineError(errors) {
  const err = new Error('outline is not valid:\n  - ' + errors.join('\n  - '));
  err.outlineErrors = errors;
  return err;
}

/*
 * Check an outline object without touching the file system or a page.
 * Returns a list of plain-text problems; an empty list means the outline can
 * be built. `options.baseStorageKey` catches a save key collision with the
 * template page.
 */
export function validateOutline(outline, options = {}) {
  const errors = [];
  if (!outline || typeof outline !== 'object' || Array.isArray(outline)) {
    return ['the outline must be a JSON object'];
  }

  const code = outline.code;
  if (typeof code !== 'string' || !/^[A-Z]{2}$/.test(code)) {
    errors.push('code must be two capital letters, for example TX');
  }
  const name = outline.name;
  if (typeof name !== 'string' || !/^[A-Za-z][A-Za-z .'-]*$/.test(name) || name.length > 40) {
    errors.push('name must be a state name of letters, spaces, periods, hyphens or apostrophes');
  }
  const licensing = outline.licensing === undefined ? DEFAULT_LICENSING : outline.licensing;
  if (typeof licensing !== 'string' || !/^[A-Za-z][A-Za-z&.\- ]*$/.test(licensing)) {
    errors.push('licensing must be plain words such as "Life & Health"');
  }

  const exam = outline.exam;
  if (!exam || typeof exam !== 'object' || Array.isArray(exam)) {
    errors.push('exam must be an object with scored, unscored and minutes');
  } else {
    if (!Number.isInteger(exam.scored) || exam.scored < 1) {
      errors.push('exam.scored must be a whole number of 1 or more');
    }
    if (!Number.isInteger(exam.unscored) || exam.unscored < 0) {
      errors.push('exam.unscored must be a whole number of 0 or more');
    }
    if (!Number.isInteger(exam.minutes) || exam.minutes < 1) {
      errors.push('exam.minutes must be a whole number of 1 or more');
    }
    if (exam.items !== undefined && exam.items !== exam.scored + exam.unscored) {
      errors.push('exam.items, when set, must equal exam.scored + exam.unscored');
    }
    if (exam.passPercent !== undefined && exam.passPercent !== 70) {
      errors.push('exam.passPercent must be 70 when set; the page template uses a 70% pass mark');
    }
    if (exam.label !== undefined && !isStr(exam.label)) {
      errors.push('exam.label must be a non-empty string when set');
    }
    if (exam.series !== undefined && !isStr(exam.series)) {
      errors.push('exam.series must be a non-empty string when set');
    }
  }

  const labels = new Set();
  const lawGroups = [];
  if (!Array.isArray(outline.topics) || outline.topics.length === 0) {
    errors.push('topics must be a non-empty array of topic groups');
  } else {
    outline.topics.forEach((g, gi) => {
      const where = `topics[${gi}]`;
      if (!g || typeof g !== 'object' || Array.isArray(g)) {
        errors.push(`${where} must be an object with group and topics`);
        return;
      }
      if (!isStr(g.group)) errors.push(`${where}.group must be a non-empty string`);
      if (g.stateLaw !== undefined && typeof g.stateLaw !== 'boolean') {
        errors.push(`${where}.stateLaw must be true or false when set`);
      }
      if (g.stateLaw === true) lawGroups.push(gi);
      if (!Array.isArray(g.topics) || g.topics.length === 0) {
        errors.push(`${where}.topics must be a non-empty array`);
        return;
      }
      g.topics.forEach((t, ti) => {
        const at = `${where}.topics[${ti}]`;
        if (!t || typeof t !== 'object' || Array.isArray(t)) {
          errors.push(`${at} must be an object with ch and label`);
          return;
        }
        if (!isStr(t.ch)) errors.push(`${at}.ch must be a non-empty string`);
        if (!isStr(t.label)) {
          errors.push(`${at}.label must be a non-empty string`);
        } else if (labels.has(t.label)) {
          errors.push(`topic "${t.label}" is listed more than once`);
        } else {
          labels.add(t.label);
        }
      });
    });
    if (lawGroups.length > 1) errors.push('mark only one topic group with stateLaw: true');
  }

  if (!Array.isArray(outline.outline) || outline.outline.length === 0) {
    errors.push('outline must be a non-empty array of weighted domains');
  } else {
    const keys = new Set();
    const usedTopics = new Set();
    let weightSum = 0;
    let itemSum = 0;
    let weightOk = true;
    let itemOk = true;
    outline.outline.forEach((d, di) => {
      const where = `outline[${di}]`;
      if (!d || typeof d !== 'object' || Array.isArray(d)) {
        errors.push(`${where} must be an object with key, name, weight, items and topics`);
        return;
      }
      if (!isStr(d.key)) {
        errors.push(`${where}.key must be a non-empty string`);
      } else if (keys.has(d.key)) {
        errors.push(`outline domain key "${d.key}" is used twice`);
      } else {
        keys.add(d.key);
      }
      if (!isStr(d.name)) errors.push(`${where}.name must be a non-empty string`);
      if (typeof d.weight !== 'number' || !(d.weight > 0) || d.weight > 1) {
        errors.push(`${where}.weight must be a number above 0 and at most 1`);
        weightOk = false;
      } else {
        weightSum += d.weight;
      }
      if (!Number.isInteger(d.items) || d.items < 1) {
        errors.push(`${where}.items must be a whole number of 1 or more`);
        itemOk = false;
      } else {
        itemSum += d.items;
      }
      if (!Array.isArray(d.topics) || d.topics.length === 0) {
        errors.push(`${where}.topics must be a non-empty array`);
        return;
      }
      d.topics.forEach((tp) => {
        if (typeof tp !== 'string' || !labels.has(tp)) {
          errors.push(`${where} lists an unknown topic: ${JSON.stringify(tp)}`);
          return;
        }
        if (usedTopics.has(tp)) errors.push(`topic "${tp}" is weighted by more than one outline domain`);
        usedTopics.add(tp);
      });
    });
    if (weightOk && Math.abs(weightSum - 1) > 0.005) {
      errors.push(`outline weights must add up to 1 (they add up to ${Math.round(weightSum * 1000) / 1000})`);
    }
    if (itemOk && exam && Number.isInteger(exam.scored) && itemSum !== exam.scored) {
      errors.push(`outline items must add up to exam.scored (${exam.scored}); they add up to ${itemSum}`);
    }
    labels.forEach((tp) => {
      if (!usedTopics.has(tp)) errors.push(`topic "${tp}" is not in any outline domain`);
    });
  }

  const bank = outline.bank;
  const extra = outline.newBank === undefined ? [] : outline.newBank;
  if (!Array.isArray(bank) || bank.length === 0) errors.push('bank must be a non-empty array of questions');
  if (!Array.isArray(extra)) errors.push('newBank must be an array when set');
  const questions = [];
  if (Array.isArray(bank)) questions.push(...bank);
  if (Array.isArray(extra)) questions.push(...extra);
  const stems = new Set();
  questions.forEach((q, qi) => {
    const where = `question ${qi + 1}`;
    if (!q || typeof q !== 'object' || Array.isArray(q)) {
      errors.push(`${where} must be an object`);
      return;
    }
    if (typeof q.topic !== 'string' || !labels.has(q.topic)) {
      errors.push(`${where} uses topic ${JSON.stringify(q.topic)}, which is not in topics`);
    }
    if (typeof q.question !== 'string' || q.question.trim().length < 10) {
      errors.push(`${where} needs a question stem of 10 or more characters`);
    } else if (stems.has(q.question.trim())) {
      errors.push(`${where} repeats an earlier question stem`);
    } else {
      stems.add(q.question.trim());
    }
    if (!q.options || typeof q.options !== 'object' || Array.isArray(q.options)) {
      errors.push(`${where} needs options A, B, C and D`);
    } else {
      const keys = Object.keys(q.options).sort().join('');
      if (keys !== 'ABCD') errors.push(`${where} must have exactly options A, B, C and D`);
      for (const k of ['A', 'B', 'C', 'D']) {
        if (typeof q.options[k] !== 'string' || !q.options[k].trim()) {
          errors.push(`${where} option ${k} has no text`);
        }
      }
    }
    if (!['A', 'B', 'C', 'D'].includes(q.correct)) {
      errors.push(`${where} correct must be A, B, C or D`);
    }
    if (typeof q.explanation !== 'string' || q.explanation.trim().length < 40) {
      errors.push(`${where} needs an explanation of 40 or more characters`);
    }
  });
  if (labels.size > 0 && questions.length > 0) {
    const covered = new Set(questions.filter((q) => q && typeof q.topic === 'string').map((q) => q.topic));
    labels.forEach((tp) => {
      if (!covered.has(tp)) errors.push(`topic "${tp}" has no questions in bank or newBank`);
    });
  }

  const key = outline.storageKey === undefined
    ? (typeof code === 'string' ? code.toLowerCase() + '_exam_v1' : '')
    : outline.storageKey;
  if (typeof key !== 'string' || !/^[a-z][a-z0-9_]*$/.test(key)) {
    errors.push('storageKey must be lowercase letters, digits and underscores');
  } else if (options.baseStorageKey && key === options.baseStorageKey) {
    errors.push(`storageKey "${key}" is the base page key; choose a new key`);
  }

  if (outline.targetPage !== undefined && (typeof outline.targetPage !== 'string' || !/^[A-Za-z0-9_.-]+\.html$/.test(outline.targetPage))) {
    errors.push('targetPage must be a file name ending in .html, for example TX_Exam_Prep.html');
  }

  if (outline.exportTitle !== undefined && !isStr(outline.exportTitle)) {
    errors.push('exportTitle must be a non-empty string when set');
  }

  if (outline.glossary !== undefined) {
    if (!Array.isArray(outline.glossary)) {
      errors.push('glossary must be an array when set');
    } else {
      outline.glossary.forEach((g, gi) => {
        const where = `glossary[${gi}]`;
        if (Array.isArray(g)) {
          if (g.length !== 3 || !g.every((x) => typeof x === 'string' && x.trim())) {
            errors.push(`${where} as an array needs [term, aliases, definition] with text in each`);
          }
        } else if (g && typeof g === 'object') {
          if (!isStr(g.term)) errors.push(`${where}.term must be a non-empty string`);
          if (!isStr(g.definition)) errors.push(`${where}.definition must be a non-empty string`);
          if (g.aliases !== undefined && typeof g.aliases !== 'string') {
            errors.push(`${where}.aliases must be a string when set`);
          }
        } else {
          errors.push(`${where} must be {term, aliases, definition}`);
        }
      });
    }
  }

  if (outline.chips !== undefined) {
    if (!Array.isArray(outline.chips) || !outline.chips.every(isStr)) {
      errors.push('chips must be an array of non-empty strings when set');
    }
  }

  const scan = [];
  (function walk(value, where) {
    if (typeof value === 'string') {
      if (/<\/script/i.test(value)) scan.push(`${where} must not contain "</script"`);
      if (where !== 'question.explanation' && where !== 'glossary.definition' && /[\r\n]/.test(value)) {
        scan.push(`${where} must be one line`);
      }
    } else if (Array.isArray(value)) {
      value.forEach((v, i) => walk(v, `${where}[${i}]`));
    } else if (value && typeof value === 'object') {
      Object.keys(value).forEach((k) => walk(value[k], where ? `${where}.${k}` : k));
    }
  })(outline, '');
  errors.push(...scan);

  return errors;
}

function baseIdentity(html) {
  const state = html.match(/^var COACH_STATE='([A-Z]{2})', COACH_STATE_NAME='([^']+)';$/m);
  if (!state) throw new Error('base page: expected "var COACH_STATE=\'XX\', COACH_STATE_NAME=\'...\';" (use MD_Exam_Prep.html or VA_Exam_Prep.html)');
  const key = html.match(/^const SK='([^']+)';$/m);
  if (!key) throw new Error('base page: expected a save key line starting "const SK="');
  return { code: state[1], name: state[2], storageKey: key[1] };
}

function derive(outline, base) {
  const code = outline.code;
  const lc = code.toLowerCase();
  const name = outline.name;
  const licensing = (outline.licensing === undefined ? DEFAULT_LICENSING : outline.licensing).trim();
  const exam = outline.exam;
  const scored = exam.scored;
  const unscored = exam.unscored;
  const minutes = exam.minutes;
  const totalItems = scored + unscored;
  const needed = Math.ceil((scored * 70) / 100);
  const halfScored = Math.round(scored / 2);
  const halfUnscored = Math.round((unscored * halfScored) / scored);
  const halfMinutes = Math.round((minutes * halfScored) / scored);
  const label = (exam.label === undefined ? licensing : exam.label).trim();
  const series = (exam.series === undefined ? `${name} producer exam` : exam.series).trim();
  const lawIdx = outline.topics.findIndex((g) => g.stateLaw === true);
  const lawGroupIndex = lawIdx >= 0 ? lawIdx : outline.topics.length - 1;
  const bank = outline.bank;
  const newBank = outline.newBank === undefined ? [] : outline.newBank;
  const glossary = (outline.glossary === undefined ? [] : outline.glossary).map((g) =>
    Array.isArray(g) ? [g[0].trim(), g[1].trim(), g[2].trim()] : [g.term.trim(), (g.aliases === undefined ? g.term : g.aliases).trim(), g.definition.trim()]);
  const chips = outline.chips === undefined ? DEFAULT_CHIPS.slice() : outline.chips.slice();
  const storageKey = outline.storageKey === undefined ? code.toLowerCase() + '_exam_v1' : outline.storageKey;
  const topicCount = outline.topics.reduce((n, g) => n + g.topics.length, 0);
  const questionCount = bank.length + newBank.length;
  const subtitleBase = outline.subtitle === undefined ? `${name} ${licensing}` : outline.subtitle.trim();
  const exportTitle = outline.exportTitle === undefined ? `${code} Exam Prep \u2014 ${name} L&H Review Export` : outline.exportTitle.trim();
  const source = `${series} (${name}). Scored section counts on this page sum to ${scored}. This mock adds ${unscored} unscored practice items in a ${minutes}-minute sitting. Pass mark on this page: 70% of scored items (${needed} of ${scored}).`;
  const who = `${name} ${licensing} (${code} Exam Prep)`;
  const finalLine = `Simulated final exam for ${escHtml(series)} (${escHtml(name)}). The scored outline on this page is ${scored} items. This mock mixes in ${unscored} unscored practice items (${minutes} minutes) and does not count them. Pass mark on this page: <strong>70% of the scored items</strong> (${needed} of ${scored}).`;

  return {
    code, lc, name, licensing, scored, unscored, minutes, totalItems, label, series,
    halfScored, halfUnscored, halfMinutes, lawGroupIndex, bank, newBank, glossary, chips,
    storageKey, topicCount, questionCount, subtitleBase, exportTitle, source, who, finalLine,
    topicGroups: outline.topics, outlineDomains: outline.outline,
    oldCode: base.code, oldName: base.name, oldLc: base.code.toLowerCase(), oldKey: base.storageKey
  };
}

function replaceLineBy(html, predicate, build, label) {
  const lines = html.split('\n');
  let hits = 0;
  const next = lines.map((line) => {
    if (!predicate(line)) return line;
    hits++;
    return build(line);
  });
  if (hits !== 1) throw new Error(`base page: expected one ${label}, found ${hits}`);
  return next.join('\n');
}

function replaceBlock(html, startText, endText, build, label) {
  const lines = html.split('\n');
  let start = -1;
  let hits = 0;
  lines.forEach((line, i) => {
    if (line === startText) {
      start = i;
      hits++;
    }
  });
  if (hits !== 1) throw new Error(`base page: expected one ${label} block, found ${hits}`);
  let end = -1;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === endText) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error(`base page: could not find the end of the ${label} block`);
  lines.splice(start, end - start + 1, ...build());
  return lines.join('\n');
}

function insertAfterBlock(html, startText, endText, added, label) {
  const lines = html.split('\n');
  let start = -1;
  let hits = 0;
  lines.forEach((line, i) => {
    if (line === startText) {
      start = i;
      hits++;
    }
  });
  if (hits !== 1) throw new Error(`base page: expected one ${label} block, found ${hits}`);
  let end = -1;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === endText) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error(`base page: could not find the end of the ${label} block`);
  lines.splice(end + 1, 0, ...added);
  return lines.join('\n');
}

function topicGroupsLiteral(groups) {
  const lines = ['const TOPIC_GROUPS=['];
  groups.forEach((g, gi) => {
    const flag = g.stateLaw === true ? ',stateLaw:true' : '';
    lines.push(`  {group:${JSON.stringify(g.group)}${flag},topics:[`);
    g.topics.forEach((t, ti) => {
      lines.push(`    {ch:${JSON.stringify(t.ch)},label:${JSON.stringify(t.label)}}${ti < g.topics.length - 1 ? ',' : ''}`);
    });
    lines.push(`  ]}${gi < groups.length - 1 ? ',' : ''}`);
  });
  lines.push('];');
  return lines;
}

function applyTemplate(html, d) {
  html = replaceLineBy(html, (l) => l.startsWith('<title>'), () =>
    `<title>${escHtml(d.code)} Exam Prep \u2014 ${escHtml(d.name)} ${escHtml(d.licensing)} Licensing</title>`, 'title line');
  html = replaceLineBy(html, (l) => /^(\s*)<h1>[^<]*<\/h1>$/.test(l), (l) => {
    const indent = l.match(/^(\s*)/)[1];
    return `${indent}<h1>${escHtml(d.code)} Exam Prep</h1>`;
  }, 'header h1');
  html = replaceLineBy(html, (l) => l.startsWith('      <p>') && l.includes('answers shuffled each attempt</p>'), (l) => {
    const indent = l.match(/^(\s*)/)[1];
    return `${indent}<p>${escHtml(d.subtitleBase)} &middot; ${d.topicCount} topics &middot; ${d.questionCount} questions &middot; answers shuffled each attempt</p>`;
  }, 'header subtitle');
  html = replaceLineBy(html, (l) => /id="mode-[a-z]{2,3}" onclick="setMode\('[a-z]{2,3}'\)"/.test(l) && l.includes('laws only</button>'), (l) => {
    if (!/id="mode-[a-z]{2,3}" onclick="setMode\('[a-z]{2,3}'\)"/.test(l)) throw new Error('base page: state law button does not match');
    return l
      .replace(/id="mode-[a-z]{2,3}" onclick="setMode\('[a-z]{2,3}'\)"/, `id="mode-${d.lc}" onclick="setMode('${d.lc}')"`)
      .replace(/&#9878;&#65039; [A-Z]{2} laws only/, `&#9878;&#65039; ${d.code} laws only`);
  }, 'state law mode button');
  html = replaceLineBy(html, (l) => l.trim().startsWith('Simulated final exam for ') && l.includes('Pass mark on this page:'), (l) => {
    const indent = l.match(/^(\s*)/)[1];
    return indent + d.finalLine;
  }, 'final exam description');
  html = replaceLineBy(html, (l) => l.includes('id="final-75"'), (l) => {
    const indent = l.match(/^(\s*)/)[1];
    return `${indent}<button class="mode-btn" id="final-75" type="button">Half (${d.halfScored} scored + ${d.halfUnscored} unscored &middot; ${d.halfMinutes} min)</button>`;
  }, 'half exam button');
  html = replaceLineBy(html, (l) => l.includes('id="final-150"'), (l) => {
    const indent = l.match(/^(\s*)/)[1];
    return `${indent}<button class="mode-btn active" id="final-150" type="button">Real exam (${d.scored} scored + ${d.unscored} unscored &middot; ${d.minutes} min)</button>`;
  }, 'full exam button');

  html = replaceLineBy(html, (l) => l.startsWith('const BANK=['), () => `const BANK=${JSON.stringify(d.bank)};`, 'BANK line');
  html = replaceBlock(html, 'const TOPIC_GROUPS=[', '];', () => topicGroupsLiteral(d.topicGroups), 'TOPIC_GROUPS');
  html = replaceLineBy(html, (l) => /^const [A-Z]{2}_TOPICS=TOPIC_GROUPS\[\d+\]\.topics\.map\(t=>t\.label\);$/.test(l), () =>
    `const ${d.code}_TOPICS=TOPIC_GROUPS[${d.lawGroupIndex}].topics.map(t=>t.label);`, 'state-law topics line');
  html = replaceLineBy(html, (l) => l.startsWith('const SK='), () => `const SK='${d.storageKey}';`, 'save key line');
  html = replaceLineBy(html, (l) => l.startsWith('const NEW_BANK=['), () => `const NEW_BANK=${JSON.stringify(d.newBank)};`, 'NEW_BANK line');
  html = replaceLineBy(html, (l) => l.startsWith('const OUTLINE_WEIGHTS=['), () => `const OUTLINE_WEIGHTS=${JSON.stringify(d.outlineDomains)};`, 'OUTLINE_WEIGHTS line');

  html = replaceLineBy(html, (l) => l.startsWith('function getTopics(){'), (line) => {
    const from = `state.mode==='${d.oldLc}')return ${d.oldCode}_TOPICS.filter(inTrack).length?${d.oldCode}_TOPICS.filter(inTrack):${d.oldCode}_TOPICS;`;
    const to = `state.mode==='${d.lc}')return ${d.code}_TOPICS.filter(inTrack).length?${d.code}_TOPICS.filter(inTrack):${d.code}_TOPICS;`;
    if (!line.includes(from)) throw new Error('base page: getTopics has no state-law branch to replace');
    return line.replace(from, to);
  }, 'getTopics line');
  html = replaceLineBy(html, (l) => l.startsWith('var TRACK_DEFS='), () => `var TRACK_DEFS=${JSON.stringify({ [d.code]: {} })};`, 'TRACK_DEFS line');
  html = replaceLineBy(html, (l) => l.startsWith('var TRACK_LH='), () =>
    `var TRACK_LH={label:${jsStr(d.label)},items:${d.totalItems},minutes:${d.minutes},scored:${d.scored},unscored:${d.unscored},source:${jsStr(d.source)}};`, 'TRACK_LH line');
  html = replaceLineBy(html, (l) => l.startsWith('var FINAL_FULL_SIGNAL='), () =>
    `var FINAL_FULL_SIGNAL=${d.totalItems === 75 ? 76 : d.totalItems};`, 'FINAL_FULL_SIGNAL line');
  html = replaceLineBy(html, (l) => l.startsWith('  var who=(COACH_STATE==='), () => `  var who=${jsStr(d.who)};`, 'report title line');
  html = replaceLineBy(html, (l) => l.includes("Review Export',ML,11);"), (line) => {
    if (!/doc\.text\('[^']*Review Export',ML,11\);/.test(line)) throw new Error('base page: PDF title line has an unexpected shape');
    return line.replace(/doc\.text\('[^']*Review Export',ML,11\);/, `doc.text(${jsStr(d.exportTitle)},ML,11);`);
  }, 'PDF export title line');
  html = replaceLineBy(html, (l) => l.startsWith('var COACH_STATE='), () =>
    `var COACH_STATE=${jsStr(d.code)}, COACH_STATE_NAME=${jsStr(d.name)};`, 'COACH_STATE line');
  html = replaceLineBy(html, (l) => l.startsWith('var COACH_CHIPS=['), () => `var COACH_CHIPS=${JSON.stringify(d.chips)};`, 'COACH_CHIPS line');
  const oldBind = `bind('#mode-${d.oldLc}',function(){setMode('${d.oldLc}');});`;
  html = replaceLineBy(html, (l) => l.trim() === oldBind, (line) => {
    const indent = line.match(/^(\s*)/)[1];
    return `${indent}bind('#mode-${d.lc}',function(){setMode('${d.lc}');});`;
  }, 'state law button binding');

  const oldNameRe = unicodeEscaped(d.oldName);
  const oldCodeRe = unicodeEscaped(d.oldCode);
  const dropLine = `COACH_G=COACH_G.filter(function(g){var s=String(g[0])+' '+String(g[1])+' '+String(g[2]);return !/${oldNameRe}/i.test(s)&&!/${oldCodeRe}/.test(s);});`;
  const glossaryLines = ['/* new_state: drop terms from the base state, then add the outline glossary */', dropLine];
  if (d.glossary.length) glossaryLines.push(`COACH_G.push(...${JSON.stringify(d.glossary)});`);
  html = insertAfterBlock(html, 'var COACH_G=[', '];', glossaryLines, 'COACH_G');

  if (!html.includes('<!DOCTYPE html>')) throw new Error('base page: missing DOCTYPE');
  html = replaceLineBy(html, (l) => l.trim() === '<!DOCTYPE html>', () => `<!DOCTYPE html>\n<!-- ihub:generated-state code=${d.code} -->`, 'DOCTYPE line');
  return html;
}

function refreshLayers(html, root) {
  for (const mod of LAYERS) {
    const source = fs.readFileSync(path.join(root, mod), 'utf8');
    if (/<\/script/i.test(source)) throw new Error(`${mod} contains "</script"`);
    const lines = html.split('\n');
    const starts = [];
    lines.forEach((line, i) => {
      if (line.startsWith(`/* BEGIN ${mod}`)) starts.push(i);
    });
    if (starts.length !== 1) throw new Error(`base page: expected one BEGIN marker for ${mod}, found ${starts.length}`);
    const start = starts[0] + 1;
    let end = -1;
    for (let i = start; i < lines.length; i++) {
      if (lines[i] === `/* END ${mod} */`) {
        end = i;
        break;
      }
    }
    if (end < 0) throw new Error(`base page: missing END marker for ${mod}`);
    lines.splice(start, end - start, ...source.trimEnd().split('\n'));
    html = lines.join('\n');
  }
  return html;
}

function stripSharedLayers(html) {
  return html.replace(/\/\* BEGIN ihub_[a-z_]+\.js[^\n]*\*\/[\s\S]*?\/\* END ihub_[a-z_]+\.js \*\//g, '');
}

function leakErrors(html, d) {
  const stripped = stripSharedLayers(html);
  const masked = stripped.split(d.name).join('\u00a7').split(d.code).join('\u00a7');
  const problems = [];
  const nameRe = new RegExp('\\b' + escapeRegExp(d.oldName) + '\\b', 'i');
  if (nameRe.test(masked)) problems.push(`base state name "${d.oldName}" is still in the page`);
  const codeRe = new RegExp('\\b' + escapeRegExp(d.oldCode) + '\\b');
  if (codeRe.test(masked)) problems.push(`base state code "${d.oldCode}" is still in the page`);
  return problems;
}

/*
 * Build the page text for an outline. Reads the base page and the shared
 * layer sources from disk; writes nothing.
 */
export function generate({ outline, basePath, root = ROOT }) {
  const baseFile = basePath || path.join(root, 'MD_Exam_Prep.html');
  const baseHtml = fs.readFileSync(baseFile, 'utf8')
    .replace(/<!-- BEGIN ihub-navigation(?:-style)? -->[\s\S]*?<!-- END ihub-navigation(?:-style)? -->\r?\n/g, '');
  const base = baseIdentity(baseHtml);
  const errors = validateOutline(outline, { baseStorageKey: base.storageKey });
  if (errors.length) throw outlineError(errors);
  const data = derive(outline, base);
  let html = applyTemplate(baseHtml, data);
  html = refreshLayers(html, root);
  const leaks = leakErrors(html, data);
  if (leaks.length) {
    throw new Error('generated page still mentions the base state:\n  - ' + leaks.join('\n  - '));
  }
  return { html, data };
}

function parseArgs(argv) {
  const args = { outline: null, out: null, base: 'MD_Exam_Prep.html', check: false, force: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--outline' || a === '--out' || a === '--base') {
      if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error(`${a} needs a file path`);
      args[a.slice(2)] = argv[++i];
    } else if (a === '--check') {
      args.check = true;
    } else if (a === '--force') {
      args.force = true;
    } else if (a === '-h' || a === '--help') {
      args.help = true;
    } else {
      throw new Error(`unknown option ${a}`);
    }
  }
  return args;
}

function resolveInput(file, root) {
  if (path.isAbsolute(file)) return file;
  const inCwd = path.resolve(process.cwd(), file);
  if (fs.existsSync(inCwd)) return inCwd;
  const inRoot = path.resolve(root, file);
  if (fs.existsSync(inRoot)) return inRoot;
  return inCwd;
}

function usage() {
  return `Usage: node tools/new_state.mjs --outline <file> [options]

Build a new state exam page from a JSON content outline.

Options:
  --outline <file>  Content outline to read (required)
  --out <file>      Page to write. Defaults to targetPage in the outline or
                    <CODE>_Exam_Prep.html in the repo root
  --base <file>     Page to copy the wiring from. Default MD_Exam_Prep.html (the
                    only template with the expected layout today)
  --check           Compare the existing output with the outline; write nothing
  --force           Replace an output file that was not made by this generator
`;
}

export function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(usage());
    return 0;
  }
  if (!args.outline) throw new Error('missing --outline <file>\n\n' + usage());
  const outlinePath = resolveInput(args.outline, ROOT);
  const raw = fs.readFileSync(outlinePath, 'utf8');
  let outline;
  try {
    outline = JSON.parse(raw);
  } catch (e) {
    throw new Error(`outline is not valid JSON: ${e.message}`);
  }
  const basePath = resolveInput(args.base, ROOT);
  const { html, data } = generate({ outline, basePath, root: ROOT });

  let outPath;
  if (args.out) outPath = path.resolve(process.cwd(), args.out);
  else if (typeof outline.targetPage === 'string') outPath = path.resolve(ROOT, outline.targetPage);
  else outPath = path.resolve(ROOT, `${data.code}_Exam_Prep.html`);

  if (args.check) {
    if (!fs.existsSync(outPath)) throw new Error(`${path.basename(outPath)} does not exist yet`);
    const existing = fs.readFileSync(outPath, 'utf8');
    if (existing !== html) {
      throw new Error(`${path.basename(outPath)} is out of date with ${path.basename(outlinePath)}; run the generator again`);
    }
    process.stdout.write(`new_state: ${path.basename(outPath)} matches ${path.basename(outlinePath)}\n`);
    return 0;
  }

  if (fs.existsSync(outPath)) {
    const existing = fs.readFileSync(outPath, 'utf8');
    if (!existing.includes('<!-- ihub:generated-state ') && !args.force) {
      throw new Error(`${outPath} exists and was not made by this generator. Pass --force to replace it.`);
    }
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html);
  process.stdout.write(`new_state: wrote ${outPath} (${data.questionCount} questions, ${data.topicCount} topics, ${LAYERS.length} shared layers refreshed)\n`);
  return 0;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  try {
    main();
  } catch (e) {
    process.stderr.write(`new_state: ${e.message}\n`);
    process.exit(1);
  }
}
