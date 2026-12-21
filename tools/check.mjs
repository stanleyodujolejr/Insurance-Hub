#!/usr/bin/env node
/**
 * Every local check in one command. Run this before pushing; the pre-push hook
 * in tools/hooks calls it. The first failure stops the run and keeps its exit
 * code, so the output points at the step that broke.
 *
 *   node tools/check.mjs
 */
import { spawnSync } from 'node:child_process';

const steps = [
  ['inline confidence copies', ['tools/inline_confidence.mjs', '--check']],
  ['inline stats copies', ['tools/inline_stats.mjs', '--check']],
  ['inline store copies', ['tools/inline_store.mjs', '--check']],
  ['inline blueprint copies', ['tools/inline_blueprint.mjs', '--check']],
  ['inline study copies', ['tools/inline_study.mjs', '--check']],
  ['study module tests', ['tests/study-module.mjs']],
  ['inliner tests', ['tests/inline-confidence.mjs']],
  ['confidence module tests', ['tests/confidence-module.mjs']],
  ['stats module tests', ['tests/stats-module.mjs']],
  ['srs orphan sweep', ['tests/srs-prune.mjs']],
  ['card orphan sweep', ['tests/cards-prune.mjs']],
  ['store module tests', ['tests/store-module.mjs']],
  ['blueprint module tests', ['tests/blueprint-module.mjs']],
  ['new state generator', ['tests/new-state.mjs']],
  ['question banks', ['tests/bank-check.mjs']],
  ['answer-length ratchet', ['tools/answer-tell.mjs', '--ratchet']],
  ['offline assets', ['tests/offline-check.mjs']],
  ['sync payload', ['tests/sync-payload.mjs']],
  ['sync hardening', ['tests/sync-hardening.mjs']],
  ['offline mode navigation', ['tools/inline_navigation.mjs', '--check']],
  ['Maryland pilot tests', ['tests/md-pilot.mjs']],
  ['conversation lab tests', ['tests/conversation-lab.mjs']],
  ['coach huddle tests', ['tests/coach-huddle.mjs']],
  ['MD and VA page suite', ['tests/md-va-exam-check.mjs']],
  ['GA page suite', ['tests/ga-exam-check.mjs']]
];

for (const [label, args] of steps) {
  const result = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (result.status !== 0) {
    console.error(`\ncheck failed: ${label}`);
    process.exit(result.status ?? 1);
  }
}

console.log('\nall checks passed');
