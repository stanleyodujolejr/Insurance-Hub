/* ihub_confidence.js - source of truth for the shared confidence layer.
 *
 * MD_Exam_Prep.html, VA_Exam_Prep.html and GA_Exam_Prep.html each carry a
 * generated copy of this file, inline between a BEGIN and an END marker
 * comment inside its own script block. The pages are handed out as single
 * files and must keep working offline, so the copy is never loaded with a
 * script-src tag. Edit this file, not the copy in a page, then rebuild:
 *
 *   node tools/inline_confidence.mjs
 *
 * Both test suites fail when a page copy has drifted from this file.
 * Everything here takes `state` as its first argument and touches no DOM, so
 * the page wrappers stay one line and the logic is testable on its own.
 */
var IHUB_CONF = (function () {
  'use strict';

  function knownCorrect(state, tp) {
    var s = state.topicScores[tp], g = state.topicGuessed || {}, k = state.topicSkipped || {};
    return s ? Math.max(0, s.correct - (g[tp] || 0) - (k[tp] || 0)) : 0;
  }

  function topicTotal(map) {
    var m = map || {}, n = 0;
    Object.keys(m).forEach(function (k) { n += m[k] || 0; });
    return n;
  }

  function totalGuessed(state) { return topicTotal(state.topicGuessed); }

  function totalSkippedRight(state) { return topicTotal(state.topicSkipped); }

  /* How the student's own confidence held up: for each answer marked knew or
     guessed, the next attempt on the same question. */
  function confCalibration(state) {
    var h = state.reviewHistory || [], out = { knewRight: 0, knewN: 0, guessRight: 0, guessN: 0 };
    for (var i = 0; i < h.length; i++) {
      var r = h[i];
      if (r.conf !== 'knew' && r.conf !== 'guessed') continue;
      for (var j = i + 1; j < h.length; j++) {
        if (h[j].question !== r.question) continue;
        var kk = (r.conf === 'knew') ? 'knew' : 'guess';
        out[kk + 'N']++;
        if (h[j].isCorrect) out[kk + 'Right']++;
        break;
      }
    }
    return out;
  }

  /* The OVERALL confidence lines of the progress report, in report order.
     progSince/guessedSince stay page-local: they count this device's log. */
  function reportLines(state, opts) {
    var h = opts || {}, L = [];
    var known = Math.max(0, state.correct - totalGuessed(state) - totalSkippedRight(state));
    L.push('  Known accuracy: ' + (state.total ? Math.round(known / state.total * 100) + '%' : '--') + ' (excludes guessed and skipped answers)');
    L.push('  Guessed right: ' + totalGuessed(state) + ' (right without knowing, not counted toward readiness)');
    if (typeof h.progSince === 'function') {
      var a7 = h.progSince(7), g7 = typeof h.guessedSince === 'function' ? h.guessedSince(7) : 0;
      if (a7) L.push('  Guessed this week: ' + g7 + ' of ' + a7 + ' (' + Math.round(g7 / a7 * 100) + '%)');
    }
    if (state.confAsked) L.push('  Confidence answered: ' + (state.confAnswered || 0) + ' of ' + state.confAsked + ' (' + Math.round((state.confAnswered || 0) / state.confAsked * 100) + '%)');
    if (state.confSkipped) L.push('  Skipped the prompt: ' + state.confSkipped + ' (not counted as known or guessed)');
    var cal = confCalibration(state);
    if (cal.knewN) L.push('  Said knew it, next try right: ' + cal.knewRight + ' of ' + cal.knewN + ' (' + Math.round(cal.knewRight / cal.knewN * 100) + '%)');
    if (cal.guessN) L.push('  Said guessed, next try right: ' + cal.guessRight + ' of ' + cal.guessN + ' (' + Math.round(cal.guessRight / cal.guessN * 100) + '%)');
    return L;
  }

  /* ---- The prompt and note wording --------------------------------------
     MD and VA build the prompt as an HTML string and GA builds it as DOM
     nodes, so only the words live here. `ok` is whether the answer was right. */
  var TEXT = {
    question: 'Did you know it, or did you guess?',
    ariaLabel: 'Did you know this answer or guess?',
    knew: 'I knew it',
    guessed: 'I guessed',
    skip: 'Skip',
    change: 'Change',
    hint: function (ok) {
      return 'Answer and explanation stay hidden until you choose. ' +
        (ok ? 'A guess does not move this question up the review schedule.' : 'A guess is recorded in your report.');
    },
    note: function (choice, ok) {
      if (choice === 'guessed') return ok ? 'Marked guessed. It comes back on its current step, not one higher.' : 'Marked guessed.';
      return ok ? 'Marked as known.' : 'Marked as known, but it stays on your review list.';
    }
  };

  /* ---- The confidence state machine -------------------------------------
     The pages keep a pending answer in different shapes: MD and VA index a
     practice set, GA keys an open-prompt map. Both hand this layer the same
     pair, so the recording happens once:
       ctx = {id, ok, q, prevB}       the pending answer
       env = {all, qid, days, max}    the page's srsAll, qid, SRS_DAYS, SRS_MAX
     Only the counters, the review entry and the review schedule live here; the
     page wrappers repaint and clear what is on screen. */

  /* Mark one answer knew or guessed. A correct answer was already recorded as
     knowledge when it was answered, so choosing "guessed" undoes that one
     advance and a later "knew" puts the advance back. A wrong answer is
     already on the review list, so the choice only records the confidence.
     Returns the choice it applied, or null when the card already had it. */
  function choose(state, ctx, raw, prev, env) {
    var choice = raw === 'guessed' ? 'guessed' : 'knew';
    if (prev === choice) return null;
    if (!prev) state.confAnswered = (state.confAnswered || 0) + 1;
    try { state.reviewHistory.forEach(function (r) { if (r.id === ctx.id) r.conf = choice; }); } catch (e) {}
    if (ctx.ok) try {
      var q = ctx.q, m = env.all(), id = env.qid(q), r = m[id], base = (ctx.prevB === null ? 0 : ctx.prevB);
      if (r) {
        if (prev === 'guessed') {
          r.guessed = Math.max(0, (r.guessed || 0) - 1);
          if (state.topicGuessed && state.topicGuessed[q.topic]) state.topicGuessed[q.topic] = Math.max(0, state.topicGuessed[q.topic] - 1);
        }
        if (choice === 'guessed') {
          r.b = base;
          r.due = Date.now() + Math.min(env.days[base], 1) * 86400000;
          r.guessed = (r.guessed || 0) + 1;
          r.lastConf = 'guessed';
          if (!state.topicGuessed) state.topicGuessed = {};
          state.topicGuessed[q.topic] = (state.topicGuessed[q.topic] || 0) + 1;
        } else {
          if (prev === 'guessed') r.b = Math.min(env.max, base + 1);
          /* A guess from an earlier attempt stops counting once the question is known. */
          if (!prev && r.lastConf === 'guessed') {
            if (state.topicGuessed && state.topicGuessed[q.topic]) state.topicGuessed[q.topic] = Math.max(0, state.topicGuessed[q.topic] - 1);
            r.guessed = Math.max(0, (r.guessed || 0) - 1);
          }
          /* The same for skips: answering it and marking it known lifts every skip
             this question was carrying. */
          if (!prev && r.skips) {
            if (state.topicSkipped && state.topicSkipped[q.topic]) state.topicSkipped[q.topic] = Math.max(0, state.topicSkipped[q.topic] - r.skips);
            r.skips = 0;
          }
          r.due = Date.now() + env.days[r.b] * 86400000;
          r.lastConf = 'knew';
        }
        m[id] = r;
      }
    } catch (e) {}
    return choice;
  }

  /* A skipped prompt is recorded, not treated as knowledge. A skip on a correct
     answer is subtracted from that topic's known answers, the same way a guess
     is, and the question is pulled back to the box it held before the answer so
     it returns early instead of keeping the advance the skip just disowned.
     Pulling is for the Skip button only: a prompt abandoned because the set was
     replaced says nothing about the question, so it leaves the schedule alone. */
  function skip(state, ctx, pull, env) {
    if (!ctx) return;
    try { state.reviewHistory.forEach(function (r) { if (r.id === ctx.id) r.conf = 'skipped'; }); } catch (e) {}
    state.confSkipped = (state.confSkipped || 0) + 1;
    if (ctx.ok) {
      if (!state.topicSkipped) state.topicSkipped = {};
      var tp = (ctx.q && ctx.q.topic) || '';
      state.topicSkipped[tp] = (state.topicSkipped[tp] || 0) + 1;
      try {
        var m = env.all(), id = ctx.q ? env.qid(ctx.q) : null, r = id ? m[id] : null;
        if (r) {
          /* Remember it on the question, so a later known answer can lift it. */
          r.skips = (r.skips || 0) + 1;
          if (pull) {
            var base = ctx.prevB == null ? 0 : ctx.prevB;
            r.b = base;
            r.due = Date.now() + Math.min(env.days[base], 1) * 86400000;
            r.lastConf = 'skipped';
          }
          m[id] = r;
        }
      } catch (e) {}
    }
  }

  /* A prompt that outlives its set is resolved as skipped, so an unanswered
     prompt is never lost unrecorded. The page supplies the pending entries and
     releases its own UI in `release`; this decides which entries count and what
     each records. `revealed` marks the cards already answered or skipped. */
  function abandon(state, pending, revealed, env, release) {
    for (var i = 0; i < pending.length; i++) {
      var p = pending[i];
      if (!p || (revealed && revealed[i])) continue;
      pending[i] = null;
      skip(state, p, false, env);
      if (release) release(p, i);
    }
  }

  return {
    knownCorrect: knownCorrect,
    totalGuessed: totalGuessed,
    totalSkippedRight: totalSkippedRight,
    confCalibration: confCalibration,
    reportLines: reportLines,
    TEXT: TEXT,
    choose: choose,
    skip: skip,
    abandon: abandon
  };
})();
