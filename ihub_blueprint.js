/* ihub_blueprint.js - what to practise, in the proportion the real exam asks.
 *
 * The pages draw practice questions a topic at a time, uniformly: every topic
 * has the same chance whether the official outline gives it 2% or 30% of the
 * exam. A student's "random mix" therefore over-samples the cheap material and
 * under-samples the domain worth nearly a third of their score, and the three
 * topics the outline names but the bank does not cover are drawn and dropped.
 *
 * This layer turns the outline the page already holds (`OUTLINE_WEIGHTS`) into
 * an allocation of a practice set across its domains, in proportion to weight,
 * and then into concrete questions. It is pure: the outline, the count, the
 * per-topic pools and the random source are all arguments, so a test can drive
 * it with a seeded rng and no DOM.
 *
 * MD_Exam_Prep.html, VA_Exam_Prep.html and GA_Exam_Prep.html each carry a
 * generated copy inline between a BEGIN and an END marker comment, because the
 * pages are handed out as single files and must work offline. Edit this file,
 * not a page, then rebuild:
 *
 *   node tools/inline_blueprint.mjs
 *
 * Largest-remainder rounding is what makes an allocation sum exactly to the
 * count that was asked for: floor every exact share, then give the leftover
 * seats to the largest fractions. Ties go to the rng, so a 50/50 outline does
 * not always hand the odd question to the first domain in the array.
 */
var IHUB_BLUEPRINT = (function () {
  'use strict';

  /* Same defensive reading of numbers as ihub_stats: a weight, a count or an
     availability is used only when it is a positive finite number. */
  function num(v) {
    return (typeof v === 'number' && isFinite(v) && v > 0) ? v : 0;
  }

  function text(v) {
    return typeof v === 'string' ? v : '';
  }

  function listOf(v) {
    return (v && typeof v === 'object' && typeof v.length === 'number') ? v : [];
  }

  /* The outline as the page declares it, with nothing trusted: a domain with no
     weight or no topics is dropped rather than given a share of nothing, and a
     topic listed twice in one domain counts once. `at` keeps declaration order
     available as a last-resort tie-break. */
  function normalize(outline) {
    var out = [];
    var rows = listOf(outline);
    for (var i = 0; i < rows.length; i++) {
      var d = rows[i];
      if (!d || typeof d !== 'object') continue;
      var w = num(d.weight);
      if (!w) continue;
      var topics = [], seen = {};
      var names = listOf(d.topics);
      for (var j = 0; j < names.length; j++) {
        var tp = names[j];
        if (typeof tp !== 'string' || !tp || seen[tp]) continue;
        seen[tp] = 1;
        topics.push(tp);
      }
      if (!topics.length) continue;
      out.push({
        key: text(d.key) || String(i),
        name: text(d.name),
        weight: w,
        topics: topics,
        at: out.length
      });
    }
    return out;
  }

  /* How many questions a topic has to draw on. `available` is optional: a
     topic -> count map, a bank array, or a lookup function. Without it every
     weighted topic is treated as available, which is what a caller that only
     wants the weights passes. */
  function availableIn(available, topic) {
    if (!available) return Infinity;
    if (typeof available === 'function') return num(available(topic));
    if (typeof available === 'string') return Infinity;
    if (typeof available.length === 'number') {
      var n = 0;
      for (var i = 0; i < available.length; i++) {
        var q = available[i];
        if (q && q.topic === topic) n++;
      }
      return n;
    }
    if (typeof available === 'object') return num(available[topic]);
    return Infinity;
  }

  function domainAvailable(domain, available) {
    if (!available) return Infinity;
    var total = 0;
    for (var i = 0; i < domain.topics.length; i++) total += availableIn(available, domain.topics[i]);
    return total;
  }

  /* Floor every exact share, then hand the leftover seats to the largest
     fractions. The result always sums to `count` (for count > 0), and the rng
     only ever decides ties. */
  function allocate(weights, count, rng) {
    var n = weights.length, out = [], total = 0, given = 0, i;
    if (!n || count <= 0) return out;
    for (i = 0; i < n; i++) total += weights[i];
    if (total <= 0) return out;

    var fracs = [], tie = [];
    for (i = 0; i < n; i++) {
      var share = count * weights[i] / total;
      var floor = Math.floor(share);
      out.push(floor);
      fracs.push(share - floor);
      tie.push(rng());
      given += floor;
    }
    var left = count - given;
    var order = [];
    for (i = 0; i < n; i++) order.push(i);
    order.sort(function (a, b) {
      if (fracs[b] !== fracs[a]) return fracs[b] - fracs[a];
      if (tie[b] !== tie[a]) return tie[b] - tie[a];
      return a - b;
    });
    for (i = 0; i < left && i < order.length; i++) out[order[i]]++;
    return out;
  }

  /* An allocation of `count` practice questions across the outline's weighted
     domains, in proportion to weight. A domain with no questions at all is
     skipped when `available` is given, and its share goes to the rest; the
     allocation is not capped by what the domain can actually fill, because
     pick() is where a shortfall is redistributed - keeping the two steps apart
     means the seats still add up to what was asked for. */
  function plan(outline, count, rng, available) {
    var rand = (typeof rng === 'function') ? rng : Math.random;
    var want = Math.floor(num(count));
    if (!want) return [];
    var domains = normalize(outline), keep = [], weights = [], i;
    for (i = 0; i < domains.length; i++) {
      if (available && domainAvailable(domains[i], available) <= 0) continue;
      keep.push(domains[i]);
      weights.push(domains[i].weight);
    }
    var seats = allocate(weights, want, rand);
    var out = [];
    for (i = 0; i < keep.length; i++) {
      if (!seats[i]) continue;
      out.push({
        key: keep[i].key,
        name: keep[i].name,
        weight: keep[i].weight,
        topics: keep[i].topics.slice(),
        count: seats[i]
      });
    }
    return out;
  }

  /* What the bank actually covers against the outline: per-topic counts, per
     domain counts and shares, the empty topics, and how much outline weight is
     sitting on material nobody can practise. A check reads this to fail on a
     topic that carries exam weight but has no questions. */
  function coverage(bank, outline) {
    var topics = {}, counted = 0, i, q;
    var questions = listOf(bank);
    for (i = 0; i < questions.length; i++) {
      q = questions[i];
      if (!q || typeof q.topic !== 'string' || !q.topic) continue;
      topics[q.topic] = (topics[q.topic] || 0) + 1;
      counted++;
    }

    var domains = normalize(outline), totalWeight = 0;
    for (i = 0; i < domains.length; i++) totalWeight += domains[i].weight;

    var rows = [], emptyTopics = [], emptyWeight = 0, named = {};
    for (i = 0; i < domains.length; i++) {
      var d = domains[i], n = 0;
      for (var j = 0; j < d.topics.length; j++) {
        var tp = d.topics[j];
        named[tp] = 1;
        var c = topics[tp] || 0;
        n += c;
        if (!c) emptyTopics.push(tp);
      }
      if (!n) emptyWeight += d.weight;
      rows.push({
        key: d.key,
        name: d.name,
        weight: d.weight,
        questions: n,
        weightShare: totalWeight ? d.weight / totalWeight : 0,
        share: counted ? n / counted : 0,
        empty: n === 0
      });
    }

    var unlisted = [];
    for (var tp2 in topics) {
      if (!named[tp2]) unlisted.push(tp2);
    }

    return {
      questions: counted,
      topics: topics,
      domains: rows,
      emptyTopics: emptyTopics,
      emptyWeight: emptyWeight,
      emptyWeightShare: totalWeight ? emptyWeight / totalWeight : 0,
      unlisted: unlisted
    };
  }

  function shuffle(a, rng) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* One identity per question, so the same question can never be handed out
     twice even when two pools overlap. */
  function stem(q) {
    if (q && typeof q.question === 'string' && q.question) return 'q:' + q.question;
    return 'o:' + (typeof q === 'object' ? String(q) : q);
  }

  /* Take up to `want` unused questions from one topic's pool. The pools are
     shuffled once, so popping is random without re-scanning. */
  function takeFrom(pool, want, seen, out) {
    var took = 0;
    while (took < want && pool.length) {
      var q = pool.pop();
      var k = stem(q);
      if (seen[k]) continue;
      seen[k] = 1;
      out.push(q);
      took++;
    }
    return took;
  }

  function poolsOf(pools) {
    var out = {};
    if (!pools || typeof pools !== 'object') return out;
    for (var tp in pools) {
      var arr = pools[tp];
      if (arr && typeof arr.length === 'number') out[tp] = arr.slice();
    }
    return out;
  }

  function capacity(entry, avail) {
    var total = 0;
    var topics = listOf(entry && entry.topics);
    for (var i = 0; i < topics.length; i++) {
      if (avail[topics[i]]) total += avail[topics[i]].length;
    }
    return total;
  }

  /* Fill one domain's seats from its own topics, spread across them by how
     much each still holds. Returns how many were actually taken. */
  function fill(entry, want, avail, seen, out, rng) {
    var topics = [], weights = [], i;
    var names = listOf(entry && entry.topics);
    for (i = 0; i < names.length; i++) {
      var pool = avail[names[i]];
      if (pool && pool.length) { topics.push(names[i]); weights.push(pool.length); }
    }
    if (!topics.length) return 0;
    var seats = allocate(weights, want, rng);
    var took = 0;
    for (i = 0; i < topics.length; i++) took += takeFrom(avail[topics[i]], seats[i], seen, out);
    return took;
  }

  /* An allocation into real questions. Each domain fills its own seats first;
     whatever it cannot fill is offered to the domains that still have unused
     questions, by weight, and the loop stops as soon as a pass takes nothing.
     It never returns the same question twice, never asks for more than the
     pools hold, and never runs longer than the questions available. */
  function pick(allocation, pools, rng) {
    var rand = (typeof rng === 'function') ? rng : Math.random;
    var avail = poolsOf(pools), out = [], seen = {}, i, tp;
    for (tp in avail) shuffle(avail[tp], rand);

    var entries = [], need = [], demand = 0, capacityAll = 0;
    var rows = listOf(allocation);
    for (i = 0; i < rows.length; i++) {
      var a = rows[i];
      if (!a || typeof a !== 'object') continue;
      var want = Math.floor(num(a.count));
      if (!want) continue;
      entries.push({ topics: a.topics, weight: num(a.weight) || 1, key: a.key });
      need.push(want);
      demand += want;
    }
    for (tp in avail) capacityAll += avail[tp].length;

    /* Asked for more than the bank holds: hand back everything there is. */
    if (demand >= capacityAll) {
      for (i = 0; i < entries.length; i++) fill(entries[i], capacityAll, avail, seen, out, rand);
      return out;
    }

    var outstanding = 0;
    for (i = 0; i < entries.length; i++) {
      var took = fill(entries[i], need[i], avail, seen, out, rand);
      outstanding += need[i] - took;
    }

    for (var pass = 0; pass < 64 && outstanding > 0; pass++) {
      var weights = [], usable = 0;
      for (i = 0; i < entries.length; i++) {
        var cap = capacity(entries[i], avail);
        weights.push(cap ? entries[i].weight : 0);
        usable += cap;
      }
      if (!usable) break;
      var seats = allocate(weights, outstanding, rand);
      var moved = 0;
      for (i = 0; i < entries.length; i++) {
        if (!seats[i]) continue;
        moved += fill(entries[i], seats[i], avail, seen, out, rand);
      }
      if (!moved) break;
      outstanding -= moved;
    }

    return out;
  }

  return {
    normalize: normalize,
    plan: plan,
    coverage: coverage,
    pick: pick
  };
})();
