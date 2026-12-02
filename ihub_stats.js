/* ihub_stats.js - source of truth for the lifetime counters.
 *
 * MD_Exam_Prep.html, VA_Exam_Prep.html and GA_Exam_Prep.html each carry a
 * generated copy of this file, inline between a BEGIN and an END marker
 * comment inside its own script block. The pages are handed out as single
 * files and must keep working offline, so the copy is never loaded with a
 * script-src tag. Edit this file, not the copy in a page, then rebuild:
 *
 *   node tools/inline_stats.mjs
 *
 * The lifetime numbers - questions answered, answers right and the per-topic
 * scores - are no longer counted as answers happen. They are a fold over a
 * checkpoint (`state.base`) and the answer log (`state.reviewHistory`), so
 * they cannot drift from the log, the log can be trimmed without losing the
 * lifetime totals, and one test can prove it. `apply()` is the only writer.
 *
 * The two guess mirrors, `state.topicGuessed` and `state.topicSkipped`, are
 * derived the same way but from `state.srs`: each question's own record holds
 * its net `guessed` and `skips`, so the topic totals are their sum over the
 * bank. `apply()` needs the page's question id -> topic map for that, and a
 * save written before this layer existed has its mirrors replaced on the
 * first load. A record for a question the bank no longer holds is dropped on
 * load by `prune()`, and a flashcard record whose term has left the deck by
 * `pruneCards()`, so each store agrees with what the page can act on. The sync
 * payload carries neither mirror: it sends the report text, which is built
 * from them, and `summary.guessed`, the overall count.
 *
 * Everything here takes `state` as its first argument and touches no DOM.
 */
var IHUB_STATS = (function () {
  'use strict';

  /* The answer log the pages have always kept. */
  var LIMIT = 500;

  function num(v) {
    return (typeof v === 'number' && isFinite(v) && v > 0) ? Math.floor(v) : 0;
  }

  function blankBase() { return { n: 0, correct: 0, byTopic: {}, days: {} }; }

  function topicMap(map) {
    var out = {};
    if (!map || typeof map !== 'object') return out;
    Object.keys(map).forEach(function (k) {
      var s = map[k];
      if (!s || typeof s !== 'object') return;
      out[k] = { n: num(s.n), c: num(s.c) };
    });
    return out;
  }

  function daySet(days) {
    var out = {};
    if (!days || typeof days !== 'object') return out;
    Object.keys(days).forEach(function (k) { if (days[k]) out[k] = 1; });
    return out;
  }

  /* The local calendar day, the same key the progress report has counted. */
  function dayKey(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }

  function baseOf(state) {
    var b = state && state.base;
    if (!b || typeof b !== 'object') return blankBase();
    return { n: num(b.n), correct: num(b.correct), byTopic: topicMap(b.byTopic), days: daySet(b.days) };
  }

  /* The checkpoint plus every entry in the log, oldest first. Never mutates
     its arguments, so a caller can fold a slice without disturbing state. */
  function fold(base, log) {
    var out = base ? { n: num(base.n), correct: num(base.correct), byTopic: topicMap(base.byTopic), days: daySet(base.days) } : blankBase();
    var h = Array.isArray(log) ? log : [];
    for (var i = 0; i < h.length; i++) {
      var e = h[i];
      /* An entry without a topic is not an answer the pages wrote. */
      if (!e || typeof e !== 'object' || typeof e.topic !== 'string' || !e.topic) continue;
      out.n++;
      if (e.isCorrect) out.correct++;
      var tp = e.topic || '';
      var s = out.byTopic[tp] || (out.byTopic[tp] = { n: 0, c: 0 });
      s.n++;
      if (e.isCorrect) s.c++;
      if (e.ts) out.days[dayKey(e.ts)] = 1;
    }
    return out;
  }

  function topicOf(topics, id) {
    var tp = (typeof topics === 'function') ? topics(id) : (topics ? topics[id] : '');
    return typeof tp === 'string' ? tp : '';
  }

  /* The guess and skip mirrors, summed from the per-question records. A record
     already holds its net count - `choose` lifts a guess or a skip when the
     question is later known - so nothing here has to know about confidence.
     An id the bank no longer holds is an orphan: the question is gone, so it
     counts toward no topic. */
  function mirrors(srs, topics) {
    var out = { guessed: {}, skipped: {} };
    var m = (srs && typeof srs === 'object') ? srs : {};
    Object.keys(m).forEach(function (id) {
      var r = m[id];
      if (!r || typeof r !== 'object') return;
      var tp = topicOf(topics, id);
      if (!tp) return;
      var g = num(r.guessed), k = num(r.skips);
      if (g) out.guessed[tp] = (out.guessed[tp] || 0) + g;
      if (k) out.skipped[tp] = (out.skipped[tp] || 0) + k;
    });
    return out;
  }

  /* An SRS record is keyed by question id. Once the question leaves the bank
     the page can never show or schedule it again, and both mirrors already
     count it toward no topic, but `srsCounts` still counts it in its tracked,
     mastered, learning and due lines. Drop those records on load.

     Only a full map prunes: no map, or one with no ids, is a page whose bank
     did not load, and wiping the schedule is worse than a dead record. */
  function prune(state, topics) {
    if (!state || !state.srs || typeof state.srs !== 'object') return 0;
    if (!topics || typeof topics !== 'object' || !Object.keys(topics).length) return 0;
    var srs = state.srs, removed = 0;
    Object.keys(srs).forEach(function (id) {
      if (!Object.prototype.hasOwnProperty.call(topics, id)) { delete srs[id]; removed++; }
    });
    return removed;
  }

  /* The flashcard store is keyed by term text. `cardCounts` and `cardDeck` walk
     the deck rather than the store, so a term the deck no longer carries leaves
     a record nothing can reach - and if the term is ever restored, its old
     schedule comes back with it. Drop those records on load, under the same
     rule as `prune`: only a deck with terms prunes. */
  function pruneCards(state, terms) {
    if (!state || !state.cards || typeof state.cards !== 'object') return 0;
    if (!Array.isArray(terms) || !terms.length) return 0;
    var keep = {}, removed = 0;
    terms.forEach(function (t) { if (typeof t === 'string' && t) keep[t] = 1; });
    if (!Object.keys(keep).length) return 0;
    Object.keys(state.cards).forEach(function (t) {
      if (!Object.prototype.hasOwnProperty.call(keep, t)) { delete state.cards[t]; removed++; }
    });
    return removed;
  }

  /* Write the lifetime numbers from the stored data. The counters are a view,
     never a second record: nothing else may add to them. `topics` is the
     page's question id -> topic map; without it the stored mirrors are left
     as they are, which is what a caller that only wants the fold passes. */
  function apply(state, topics) {
    if (!state) return state;
    var f = fold(baseOf(state), state.reviewHistory);
    state.total = f.n;
    state.correct = f.correct;
    var scores = {};
    Object.keys(f.byTopic).forEach(function (tp) {
      var s = f.byTopic[tp];
      if (s.n > 0) scores[tp] = { total: s.n, correct: s.c };
    });
    state.topicScores = scores;
    if (topics) {
      var m = mirrors(state.srs, topics);
      state.topicGuessed = m.guessed;
      state.topicSkipped = m.skipped;
    }
    return state;
  }

  /* A save written before this layer existed has counters but no checkpoint.
     Take the checkpoint to be whatever the counters hold beyond the log, so
     the first fold reproduces the saved numbers exactly, drift included. A
     save that is already carrying a checkpoint keeps it. The one case the
     fold cannot reproduce is a log holding more answers than the counters:
     the log wins there, because it is the record with the per-answer detail. */
  function migrate(state) {
    if (!state) return state;
    if (state.base && typeof state.base === 'object') {
      state.base = baseOf(state);
      return state;
    }
    var seen = fold(null, state.reviewHistory);
    var scores = (state.topicScores && typeof state.topicScores === 'object') ? state.topicScores : {};
    var byTopic = {};
    Object.keys(scores).forEach(function (tp) {
      var s = scores[tp] || {};
      var inLog = seen.byTopic[tp] || { n: 0, c: 0 };
      var n = Math.max(0, num(s.total) - inLog.n);
      var c = Math.max(0, num(s.correct) - inLog.c);
      if (n || c) byTopic[tp] = { n: n, c: c };
    });
    state.base = {
      n: Math.max(0, num(state.total) - seen.n),
      correct: Math.max(0, num(state.correct) - seen.correct),
      byTopic: byTopic,
      /* The existing log holds every day this save has counted. */
      days: {}
    };
    return state;
  }

  /* Keep the log at its limit without losing what it held. The dropped prefix
     is folded into the checkpoint, so `base + log` still describes every
     answer ever given, and the day set stops "days studied" shrinking as the
     log rolls over. */
  function trim(state, limit) {
    if (!state) return state;
    var max = num(limit) || LIMIT;
    var h = Array.isArray(state.reviewHistory) ? state.reviewHistory : (state.reviewHistory = []);
    if (h.length <= max) return h;
    var drop = h.length - max;
    var b = fold(baseOf(state), h.slice(0, drop));
    state.base = { n: b.n, correct: b.correct, byTopic: b.byTopic, days: b.days };
    h.splice(0, drop);
    return h;
  }

  /* Days studied over the checkpoint and the log, not just the log. */
  function days(state) {
    if (!state) return 0;
    return Object.keys(fold(baseOf(state), state.reviewHistory).days).length;
  }

  return {
    LIMIT: LIMIT,
    blankBase: blankBase,
    dayKey: dayKey,
    fold: fold,
    mirrors: mirrors,
    prune: prune,
    pruneCards: pruneCards,
    apply: apply,
    migrate: migrate,
    trim: trim,
    days: days
  };
})();
