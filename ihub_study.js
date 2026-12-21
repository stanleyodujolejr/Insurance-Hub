/* ihub_study.js - source of truth for the shared study tools layer.
 *
 * MD_Exam_Prep.html, VA_Exam_Prep.html and GA_Exam_Prep.html each carry a
 * generated copy of this file, inline between a BEGIN and an END marker
 * comment inside the shared script block. The pages are handed out as single
 * files and must keep working offline, so the copy is never loaded with a
 * script-src tag. Edit this file, not the copy in a page, then rebuild:
 *
 *   node tools/inline_study.mjs
 *
 * The layer adds these study tools on top of the page code:
 *   - Readiness per topic and a daily progress trend in the progress report.
 *   - Missed-question drill: wrong answers repeat until 2 correct in a row.
 *   - Timed topic quiz: 10 questions from one chapter, 10 minutes, pass at 70%.
 *   - Audio mode: reads the current question and options with speech synthesis.
 *   - Print styles for the review list and the exam-day sheet.
 *   - Deck packs: export and import cards as a JSON file.
 *   - Exam-day mode: a one-page checklist and 10-minute recall sheet.
 *   - Daily review queue: missed and guessed questions on a spaced schedule.
 *   - Weakest-topic drill from the readiness view, until the topic is ready.
 *
 * The page code declares its functions as globals. This layer wraps a few of
 * them in mount(), which each page calls just before boot(). Every wrapper
 * checks for missing DOM or browser APIs so the page still starts in tests.
 */
var IHUB_STUDY = (function () {
  'use strict';

  var mounted = false;
  var MODE_SINGLE = false;
  var glossBase = 0;
  var quiz = null;
  var quizTopicLast = '';
  var audioOn = false;
  var lastAutoKey = '';
  var drillPending = [];

  /* ---------- small helpers ---------- */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function byId(id) { try { return document.getElementById(id); } catch (e) { return null; } }
  function bankQs() { try { return typeof BANK !== 'undefined' && BANK ? BANK : []; } catch (e) { return []; } }
  function stem(q) { return String((q && q.question) || '').slice(0, 48); }
  function shuffle(list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function topicsNow() {
    try {
      if (typeof trackTopics === 'function') {
        var t = trackTopics();
        if (t && t && t.length) return Array.prototype.slice.call(t);
      }
    } catch (e) {}
    try {
      if (typeof ALL_TOPICS !== 'undefined' && ALL_TOPICS) return Array.prototype.slice.call(ALL_TOPICS);
    } catch (e) {}
    return [];
  }
  function saveNow() { try { if (typeof save === 'function') save(); } catch (e) {} }
  function readLS(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function writeLS(key, value) { try { localStorage.setItem(key, value); } catch (e) {} }

  function insertAfter(ref, node) {
    try {
      if (ref && ref.parentNode && typeof ref.parentNode.insertBefore === 'function') {
        ref.parentNode.insertBefore(node, ref.nextSibling);
        return true;
      }
    } catch (e) {}
    return false;
  }
  function insertBefore(ref, node) {
    try {
      if (ref && ref.parentNode && typeof ref.parentNode.insertBefore === 'function') {
        ref.parentNode.insertBefore(node, ref);
        return true;
      }
    } catch (e) {}
    return false;
  }
  function addTo(parent, child) {
    try { if (parent && typeof parent.appendChild === 'function') { parent.appendChild(child); return true; } } catch (e) {}
    return false;
  }
  function make(tag, cls, html) {
    try {
      var el = document.createElement(tag);
      if (cls) el.className = cls;
      if (html != null) el.innerHTML = html;
      return el;
    } catch (e) { return null; }
  }

  /* ---------- 3. Readiness per topic ---------- */

  /* Ready means at least 5 attempts in the topic with 75% accuracy or better. */
  var READY_MIN_TRIES = 5;
  var READY_MIN_PCT = 75;

  function readinessRows(topics, history) {
    var by = {};
    (history || []).forEach(function (r) {
      if (!r || !r.topic) return;
      var t = by[r.topic] || (by[r.topic] = { n: 0, c: 0 });
      t.n++;
      if (r.isCorrect) t.c++;
    });
    return (topics || []).map(function (topic) {
      var x = by[topic] || { n: 0, c: 0 };
      var pct = x.n ? Math.round(x.c / x.n * 100) : 0;
      var ready = x.n >= READY_MIN_TRIES && pct >= READY_MIN_PCT;
      return { topic: topic, n: x.n, correct: x.c, pct: pct, ready: ready, band: ready ? 'Ready' : 'Review' };
    });
  }

  function readinessHtml(topics, history) {
    var rows = readinessRows(topics, history);
    if (!rows.length) return '<div class="prog-note">No topics found for this exam track.</div>';
    var ready = 0, review = 0, none = 0;
    rows.forEach(function (r) {
      if (!r.n) none++;
      else if (r.ready) ready++;
      else review++;
    });
    var h = '<div class="st-sum">' + ready + ' ready &middot; ' + review + ' to review &middot; ' + none + ' not started</div>';
    var weak = weakestTopic(rows);
    if (weak) {
      h += '<div class="st-weak-cta"><span>Weakest topic: <b>' + esc(weak.topic) + '</b> &middot; ' + weak.pct + '% (' + weak.correct + '/' + weak.n + ')</span>'
        + '<button type="button" class="st-btn st-sm st-wdrill" data-topic="' + esc(weak.topic) + '">Drill weakest topic</button></div>';
    }
    h += '<div class="st-ready-list">';
    rows.forEach(function (r) {
      var label = r.n ? (r.ready ? 'Ready' : 'Review') + ' &middot; ' + r.pct + '% (' + r.correct + '/' + r.n + ')' : 'Not started';
      h += '<div class="st-rrow ' + (r.ready ? 'st-ready' : 'st-review') + '">';
      h += '<div class="st-rtop"><span class="st-rname">' + esc(r.topic) + '</span><span class="st-rband">' + label + '</span></div>';
      h += '<div class="st-bar"><div class="st-fill" style="width:' + r.pct + '%"></div></div>';
      h += '</div>';
    });
    h += '</div>';
    h += '<div class="st-note">Ready = at least ' + READY_MIN_TRIES + ' attempts and ' + READY_MIN_PCT + '% accuracy.</div>';
    return h;
  }

  /* ---------- 4. Progress trend ---------- */

  /* Group the review log by day. Return the last `limit` study days. */
  function trendPoints(history, limit) {
    var by = {};
    (history || []).forEach(function (r) {
      if (!r || !r.ts) return;
      var d = new Date(r.ts);
      if (isNaN(d.getTime())) return;
      var key = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
      var x = by[key] || (by[key] = { day: key, n: 0, c: 0 });
      x.n++;
      if (r.isCorrect) x.c++;
    });
    var days = Object.keys(by).sort();
    var keep = limit && limit > 0 ? days.slice(-limit) : days;
    return keep.map(function (k) {
      var x = by[k];
      return { day: k, n: x.n, pct: Math.round(x.c / x.n * 100) };
    });
  }

  function trendSvg(points) {
    if (!points || !points.length) return '';
    var w = 320, h = 124, l = 28, r = 14, t = 12, b = 18;
    var n = points.length;
    function xAt(i) { return n === 1 ? (l + (w - l - r) / 2) : l + (w - l - r) * i / (n - 1); }
    function yAt(p) { return t + (h - t - b) * (1 - Math.min(100, Math.max(0, p)) / 100); }
    var d = '';
    points.forEach(function (p, i) {
      d += (i ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + yAt(p.pct).toFixed(1) + ' ';
    });
    var out = '<svg class="st-chart" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Daily quiz accuracy trend">';
    [0, 50, 70, 100].forEach(function (v) {
      var y = yAt(v).toFixed(1);
      out += '<line x1="' + l + '" y1="' + y + '" x2="' + (w - r) + '" y2="' + y + '" stroke="currentColor" stroke-opacity="' + (v === 70 ? '0' : '0.12') + '" stroke-width="1"/>';
    });
    out += '<line x1="' + l + '" y1="' + yAt(70).toFixed(1) + '" x2="' + (w - r) + '" y2="' + yAt(70).toFixed(1) + '" stroke="#c0392b" stroke-opacity="0.55" stroke-width="1" stroke-dasharray="4 4"/>';
    out += '<text x="' + (w - r) + '" y="' + (yAt(70) - 4).toFixed(1) + '" text-anchor="end" font-size="9" fill="currentColor" fill-opacity="0.6">70% goal</text>';
    out += '<path d="' + d.trim() + '" fill="none" stroke="#2f9e76" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';
    points.forEach(function (p, i) {
      out += '<circle cx="' + xAt(i).toFixed(1) + '" cy="' + yAt(p.pct).toFixed(1) + '" r="3" fill="#2f9e76"/>';
    });
    var lastI = n - 1;
    out += '<text x="' + Math.min(w - r, Math.max(l + 10, xAt(lastI))).toFixed(1) + '" y="' + Math.max(10, yAt(points[lastI].pct) - 7).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="700" fill="currentColor">' + points[lastI].pct + '%</text>';
    out += '</svg>';
    return out;
  }

  function progressExtra() {
    var st = null;
    try { st = state; } catch (e) {}
    var hist = (st && st.reviewHistory) || [];
    var pts = trendPoints(hist, 14);
    var h = '<div class="st-sec">Progress trend</div>';
    if (!pts.length) {
      h += '<div class="prog-note">Answer a few questions and your daily accuracy line appears here.</div>';
    } else {
      h += '<div class="st-trend">' + trendSvg(pts) + '</div>';
      h += '<div class="st-trend-cap">' + esc(pts[0].day) + ' to ' + esc(pts[pts.length - 1].day) + ' &middot; ' + pts.length + ' study day' + (pts.length === 1 ? '' : 's') + ' &middot; daily accuracy</div>';
    }
    h += '<div class="st-sec">Readiness by topic</div>' + readinessHtml(topicsNow(), hist);
    return h;
  }

  function wireWeakButtons() {
    try {
      var btns = document.querySelectorAll ? document.querySelectorAll('#prog-body .st-wdrill') : [];
      for (var i = 0; i < btns.length; i++) {
        (function (b) {
          b.onclick = function () { startWeakDrill(b.getAttribute('data-topic') || ''); };
        })(btns[i]);
      }
    } catch (e) {}
  }

  function appendProgress() {
    var body = byId('prog-body');
    if (!body) return;
    var extra = progressExtra();
    try { body.innerHTML = String(body.innerHTML || '') + extra; } catch (e) {}
    wireWeakButtons();
  }

  /* ---------- 1. Missed-question drill ---------- */

  function drillMap() {
    var st = null;
    try { st = state; } catch (e) {}
    if (!st) return {};
    if (!st.drill || typeof st.drill !== 'object') st.drill = {};
    return st.drill;
  }

  /* A wrong answer sets the count to 0. A right answer on a tracked item adds one,
     up to 2. An item reaches 2 after 2 correct answers in a row. */
  function drillAfter(map, id, ok) {
    map = map || {};
    if (!id) return map;
    if (!ok) { map[id] = 0; return map; }
    if (map[id] === undefined) return map;
    if (map[id] < 2) map[id] = (map[id] | 0) + 1;
    return map;
  }

  /* Seed the drill list from saved misses. A miss the student has not drilled
     yet enters at 0; cleared or partly cleared items keep their count. */
  function seedDrill(map, history) {
    map = map || {};
    (history || []).forEach(function (r) {
      if (!r || !r.question) return;
      var id = String(r.question).slice(0, 48);
      if (!r.isCorrect && map[id] === undefined) map[id] = 0;
    });
    return map;
  }

  function drillList() {
    var d = drillMap();
    return bankQs().filter(function (q) {
      var v = d[stem(q)];
      return v === 0 || v === 1;
    });
  }
  function drillLeft() { return drillList().length; }

  function paintDrillInfo() {
    var box = byId('drill-info');
    if (!box) return;
    var st = null;
    try { st = state; } catch (e) {}
    var n = drillLeft();
    var inDrill = !!st && st.mode === 'drill';
    if (!n && !inDrill && !drillPending.length) {
      try { box.style.display = 'none'; } catch (e) {}
      return;
    }
    var msg;
    if (n) msg = 'Missed drill: ' + n + ' question' + (n === 1 ? '' : 's') + ' to clear. Each one leaves after 2 correct answers in a row.';
    else msg = 'Missed drill is all clear.';
    if (drillPending.length) {
      msg += ' <button type="button" class="st-btn st-sm" id="drill-continue">Continue drill (' + drillPending.length + ')</button>';
    }
    try { box.style.display = 'block'; box.innerHTML = '<span class="st-drill-txt">' + msg + '</span>'; } catch (e) {}
    var cont = byId('drill-continue');
    if (cont) cont.onclick = function () { continueDrill(); };
  }

  function clearDrillPending() { drillPending = []; }

  function continueDrill() {
    if (!drillPending.length) return;
    var qs = drillPending.slice();
    drillPending = [];
    var con = byId('questions-container');
    try { if (con) con.innerHTML = ''; } catch (e) {}
    renderQsSafe(qs, 'Missed drill · 2 correct in a row to clear');
    paintDrillInfo();
  }

  function setActiveModeBtn(id) {
    try {
      var btns = document.querySelectorAll ? document.querySelectorAll('.mode-btn') : [];
      if (btns && btns.forEach) btns.forEach(function (b) { try { b.classList.remove('active'); } catch (e) {} });
      var mb = byId(id);
      if (mb && mb.classList) mb.classList.add('active');
    } catch (e) {}
  }

  function renderQsSafe(qs, label) {
    try { renderQs(qs, label); } catch (e) { console.error('Study render failed:', e); }
  }

  function startDrill() {
    try {
      var st = state;
      if (!st) return;
      if (quiz) cancelQuiz();
      clearDrillPending();
      var qs = shuffle(drillList());
      st.mode = 'drill';
      setActiveModeBtn('mode-drill');
      try { byId('topic-section').style.display = 'none'; } catch (e) {}
      try { byId('weak-info').style.display = 'none'; } catch (e) {}
      try { byId('quiz-ctl').style.display = 'none'; } catch (e) {}
      try { if (typeof switchTab === 'function') switchTab('practice'); } catch (e) {}
      var con = byId('questions-container');
      if (!qs.length) {
        if (con) con.innerHTML = '<div class="st-empty">No missed questions to drill yet. Miss a question in practice and it lands here. Each one clears after 2 correct answers in a row.</div>';
        paintDrillInfo();
        return;
      }
      if (!MODE_SINGLE && con) con.innerHTML = '';
      renderQsSafe(qs, 'Missed drill · 2 correct in a row to clear');
      paintDrillInfo();
    } catch (e) { console.error('Study drill failed:', e); }
  }

  /* ---------- 2. Timed topic quiz ---------- */

  var QUIZ_SIZE = 10;
  var QUIZ_SECONDS = 600;
  var QUIZ_PASS_PCT = 70;

  function quizOutcome(correct, total, expired) {
    total = total || 0;
    var need = Math.ceil(total * QUIZ_PASS_PCT / 100);
    var pct = total ? Math.round(correct / total * 100) : 0;
    return { passed: correct >= need, pct: pct, need: need, expired: !!expired };
  }

  function fmtClock(ms) {
    var sec = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2);
  }

  function quizTopicNow() {
    var st = null;
    try { st = state; } catch (e) {}
    if (st && st.selectedTopic) return st.selectedTopic;
    var ts = topicsNow();
    return ts.length ? ts[0] : '';
  }

  function paintQuizCtl() {
    var ctl = byId('quiz-ctl');
    if (!ctl) return;
    var st = null;
    try { st = state; } catch (e) {}
    var show = !!st && st.mode === 'topic';
    try { ctl.style.display = show ? 'block' : 'none'; } catch (e) {}
    if (!show) return;
    var label = byId('quiz-label');
    if (label) label.textContent = 'Chapter: ' + (quizTopicNow() || 'pick one');
  }

  function paintQuizBar() {
    var bar = byId('quiz-bar');
    if (!bar || !quiz || quiz.finished) return;
    var left = Math.max(0, quiz.endsAt - Date.now());
    try {
      bar.className = 'st-quizbar';
      bar.style.display = 'block';
      bar.innerHTML = '<span class="st-q-timer">&#9201; ' + fmtClock(left) + '</span>'
        + ' <span class="st-q-meta">' + esc(quiz.topic) + ' &middot; ' + quiz.answered + ' of ' + quiz.total + ' answered &middot; pass needs ' + quizOutcome(0, quiz.total).need + '</span>';
    } catch (e) {}
  }

  function tickQuiz() {
    if (!quiz || quiz.finished) return;
    if (Date.now() >= quiz.endsAt) { finishQuiz(true); return; }
    paintQuizBar();
  }

  function cancelQuiz() {
    if (quiz && quiz.timer) { try { clearInterval(quiz.timer); } catch (e) {} }
    quiz = null;
    var bar = byId('quiz-bar');
    if (bar) { try { bar.style.display = 'none'; bar.innerHTML = ''; bar.className = 'st-quizbar'; } catch (e) {} }
    var con = byId('questions-container');
    if (con && con.style) { try { con.style.pointerEvents = ''; } catch (e) {} }
  }

  function finishQuiz(expired) {
    if (!quiz || quiz.finished) return;
    quiz.finished = true;
    if (quiz.timer) { try { clearInterval(quiz.timer); } catch (e) {} }
    var out = quizOutcome(quiz.correct, quiz.total, expired);
    if (expired) {
      var con = byId('questions-container');
      if (con && con.style) { try { con.style.pointerEvents = 'none'; } catch (e) {} }
    }
    var bar = byId('quiz-bar');
    if (bar) {
      try {
        bar.style.display = 'block';
        bar.className = 'st-quizbar ' + (out.passed ? 'st-pass' : 'st-fail');
        bar.innerHTML = '<b>' + (expired ? 'Time is up. ' : '') + (out.passed ? 'PASS' : 'FAIL') + '</b>'
          + ' <span class="st-q-meta">' + quiz.correct + ' of ' + quiz.total + ' correct (' + out.pct + '%). Pass mark: ' + out.need + ' of ' + quiz.total + '.</span>'
          + ' <button type="button" class="st-btn st-sm" id="quiz-retry">Retake</button>'
          + ' <button type="button" class="st-btn st-sm st-btn-plain" id="quiz-close">Close</button>';
      } catch (e) {}
      var retry = byId('quiz-retry');
      if (retry) retry.onclick = function () { startQuiz(quizTopicLast); };
      var close = byId('quiz-close');
      if (close) close.onclick = function () {
        var c = byId('questions-container');
        if (c && c.style) { try { c.style.pointerEvents = ''; } catch (e) {} }
        cancelQuiz();
      };
    }
    try {
      var st = state;
      if (st) {
        st.quizLog = (st.quizLog || []).slice(-29);
        st.quizLog.push({ topic: quiz.topic, correct: quiz.correct, total: quiz.total, passed: out.passed, ts: Date.now() });
      }
    } catch (e) {}
    saveNow();
  }

  function startQuiz(topic) {
    try {
      var st = state;
      var t = topic || quizTopicNow();
      var pool = bankQs().filter(function (q) { return q.topic === t; });
      if (!t || pool.length < QUIZ_SIZE) {
        try { alert('This chapter needs at least ' + QUIZ_SIZE + ' questions for a timed quiz.'); } catch (e) {}
        return;
      }
      cancelQuiz();
      clearDrillPending();
      var qs = shuffle(pool).slice(0, QUIZ_SIZE);
      var now = Date.now();
      quizTopicLast = t;
      quiz = { topic: t, start: now, endsAt: now + QUIZ_SECONDS * 1000, total: qs.length, answered: 0, correct: 0, finished: false, launch: true, timer: 0 };
      try { if (typeof switchTab === 'function') switchTab('practice'); } catch (e) {}
      var con = byId('questions-container');
      if (!MODE_SINGLE && con) con.innerHTML = '';
      renderQsSafe(qs, 'Timed quiz · ' + t + ' · 10:00');
      quiz.launch = false;
      paintQuizBar();
      if (quiz && typeof setInterval === 'function') quiz.timer = setInterval(tickQuiz, 500);
      if (st) paintDrillInfo();
    } catch (e) { console.error('Study quiz failed:', e); }
  }

  /* ---------- 5. Audio mode ---------- */

  function speechReady() {
    try { return typeof window !== 'undefined' && !!window.speechSynthesis && typeof SpeechSynthesisUtterance === 'function'; } catch (e) { return false; }
  }

  function paintAudioBtn() {
    var b = byId('audio-toggle');
    if (!b) return;
    b.textContent = (audioOn ? '🔊 Read aloud: on' : '🔇 Read aloud: off');
    try { b.setAttribute('aria-pressed', audioOn ? 'true' : 'false'); } catch (e) {}
  }

  function toggleAudio() {
    if (!speechReady()) {
      try { alert('This browser does not support read-aloud speech. Try Chrome, Edge or Safari.'); } catch (e) {}
      return;
    }
    audioOn = !audioOn;
    writeLS('ihub_audio', audioOn ? '1' : '0');
    paintAudioBtn();
    if (audioOn) {
      lastAutoKey = '';
      decorateAudio();
      speakCurrent();
    } else {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
  }

  function cardText(card) {
    if (!card) return '';
    var parts = [];
    try {
      var q = card.querySelector ? card.querySelector('.qtext') : null;
      if (q && q.textContent) parts.push(String(q.textContent));
      var opts = card.querySelectorAll ? card.querySelectorAll('.opt') : [];
      if (opts && opts.length) {
        for (var i = 0; i < opts.length; i++) {
          var t = String((opts[i].textContent || '')).replace(/^\s*[A-D][\.\)]?\s+/, '').trim();
          if (t) parts.push('Option ' + 'ABCD'.charAt(i) + '. ' + t);
        }
      }
    } catch (e) {}
    return parts.join('. ');
  }

  function speakCard(card) {
    if (!card || !speechReady()) return false;
    var text = cardText(card);
    if (!text) return false;
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.rate = 0.95;
      window.speechSynthesis.speak(u);
      return true;
    } catch (e) { return false; }
  }

  function speakCurrent() {
    if (!audioOn || !speechReady()) return;
    try {
      var cards = document.querySelectorAll ? document.querySelectorAll('#questions-container .qcard') : [];
      if (!cards || !cards.length) return;
      speakCard(cards[cards.length - 1]);
    } catch (e) {}
  }

  function autoKeyFor(card) {
    try {
      if (MODE_SINGLE && typeof practiceSet !== 'undefined' && practiceSet) return 'ps:' + practiceSet.uid + ':' + practiceSet.i;
      var q = card.querySelector ? card.querySelector('.qtext') : null;
      return 'q:' + ((q && q.textContent) || '');
    } catch (e) { return ''; }
  }

  /* Add a Read button to each card that lacks one. When audio mode is on, read
     the current card once per question. */
  function decorateAudio() {
    try {
      var cards = document.querySelectorAll ? document.querySelectorAll('#questions-container .qcard') : [];
      if (!cards || !cards.length) return;
      for (var i = 0; i < cards.length; i++) {
        var card = cards[i];
        var has = card.querySelector ? card.querySelector('[data-audio-read]') : null;
        if (!has) {
          var b = make('button', 'st-audio-btn', '&#128266; Read question');
          if (b) {
            try {
              b.type = 'button';
              b.setAttribute('data-audio-read', '1');
              b.setAttribute('aria-label', 'Read this question and its options aloud');
              b.onclick = (function (c) {
                return function (ev) {
                  try { if (ev && ev.stopPropagation) ev.stopPropagation(); } catch (e) {}
                  if (!speechReady()) { try { alert('This browser does not support read-aloud speech.'); } catch (e) {} return; }
                  speakCard(c);
                };
              })(card);
              if (typeof card.appendChild === 'function') card.appendChild(b);
            } catch (e) {}
          }
        }
      }
      if (audioOn && speechReady()) {
        var last = cards[cards.length - 1];
        var key = autoKeyFor(last);
        if (key && key !== lastAutoKey) {
          lastAutoKey = key;
          speakCard(last);
        }
      }
    } catch (e) {}
  }

  /* ---------- 6. Print styles ---------- */

  function printReview() {
    try {
      if (!document.body || !document.body.classList) return;
      document.body.classList.add('st-print-review');
      if (typeof window.print === 'function') window.print();
      else { try { alert('Printing is not available in this browser.'); } catch (e) {} }
      setTimeout(function () { try { document.body.classList.remove('st-print-review'); } catch (e) {} }, 1500);
    } catch (e) {}
  }

  function printSheet() {
    try {
      if (!document.body || !document.body.classList) return;
      document.body.classList.add('st-print-sheet');
      if (typeof window.print === 'function') window.print();
      else { try { alert('Printing is not available in this browser.'); } catch (e) {} }
      setTimeout(function () { try { document.body.classList.remove('st-print-sheet'); } catch (e) {} }, 1500);
    } catch (e) {}
  }

  /* ---------- 7. Deck packs ---------- */

  function deckPack(cards, stateCode) {
    var out = [];
    (cards || []).forEach(function (c) {
      if (!c) return;
      var term = Array.isArray(c) ? c[0] : c.term;
      var def = Array.isArray(c) ? c[2] : c.def;
      if (typeof term === 'string' && term.trim() && typeof def === 'string' && def.trim()) {
        out.push({ term: term.trim(), def: def.trim() });
      }
    });
    return JSON.stringify({ format: 'ihub-deck', version: 1, state: stateCode || '', cards: out }, null, 1);
  }

  function parseDeck(text) {
    var o;
    try { o = JSON.parse(String(text)); } catch (e) { return { ok: false, error: 'That file is not valid JSON.' }; }
    if (!o || o.format !== 'ihub-deck' || !Array.isArray(o.cards)) return { ok: false, error: 'That file is not an Insurance-Hub deck pack.' };
    var cards = [];
    var seen = {};
    o.cards.forEach(function (c) {
      if (!c || typeof c.term !== 'string' || typeof c.def !== 'string') return;
      var term = c.term.trim();
      var def = c.def.trim();
      if (!term || !def) return;
      var key = term.toLowerCase();
      if (seen[key]) return;
      seen[key] = 1;
      cards.push({ term: term, def: def });
    });
    if (!cards.length) return { ok: false, error: 'That deck pack has no usable cards.' };
    return { ok: true, state: typeof o.state === 'string' ? o.state : '', cards: cards };
  }

  function deckExport() {
    try {
      var cards = [];
      try { if (typeof COACH_G !== 'undefined' && COACH_G) cards = COACH_G; } catch (e) {}
      var json = deckPack(cards, (typeof COACH_STATE !== 'undefined' ? COACH_STATE : ''));
      var blob = new Blob([json], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = make('a', '', '');
      if (!a) return;
      a.href = url;
      a.download = String((typeof COACH_STATE !== 'undefined' ? COACH_STATE : 'state')).toLowerCase() + '-deck-pack.json';
      try { document.body.appendChild(a); a.click(); document.body.removeChild(a); } catch (e) {}
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 1000);
    } catch (e) {
      try { alert('Could not export the deck in this browser.'); } catch (e2) {}
    }
  }

  function mergeDeckGlossary(saved) {
    try {
      if (typeof COACH_G === 'undefined' || !COACH_G) return 0;
      var ex = {};
      COACH_G.forEach(function (g) { ex[String(g[0]).toLowerCase()] = 1; });
      var added = 0;
      (saved || []).forEach(function (c) {
        if (!Array.isArray(c)) return;
        var term = String(c[0] || '').trim();
        var def = String(c[2] || c[1] || '').trim();
        if (!term || !def) return;
        var key = term.toLowerCase();
        if (ex[key]) return;
        COACH_G.push([term, '', def]);
        ex[key] = 1;
        added++;
      });
      return added;
    } catch (e) { return 0; }
  }

  function deckImportText(text) {
    var res = parseDeck(text);
    if (!res.ok) { try { alert(res.error); } catch (e) {} return false; }
    try {
      var st = state;
      if (!st.deck) st.deck = [];
      var have = {};
      st.deck.forEach(function (c) { if (Array.isArray(c) && c[0]) have[String(c[0]).toLowerCase()] = 1; });
      try { if (typeof COACH_G !== 'undefined' && COACH_G) COACH_G.forEach(function (g) { have[String(g[0]).toLowerCase()] = 1; }); } catch (e) {}
      var added = 0;
      res.cards.forEach(function (c) {
        var key = c.term.toLowerCase();
        if (have[key]) return;
        have[key] = 1;
        st.deck.push([c.term, '', c.def]);
        added++;
      });
      var nowAdded = mergeDeckGlossary(st.deck);
      saveNow();
      try {
        if (typeof updateStats === 'function') updateStats();
      } catch (e) {}
      var msg = added ? 'Deck updated: ' + added + ' new card' + (added === 1 ? '' : 's') + ' added.' : 'All cards in that pack are already in your deck.';
      if (res.state && typeof COACH_STATE !== 'undefined' && res.state !== COACH_STATE) msg += ' Note: this pack was made for ' + res.state + ', not ' + COACH_STATE + '.';
      try { alert(msg); } catch (e) {}
      return nowAdded + added;
    } catch (e) {
      try { alert('Could not import the deck.'); } catch (e2) {}
      return false;
    }
  }

  function onDeckFile(ev) {
    try {
      var input = (ev && ev.target) || byId('deck-file');
      var file = input && input.files && input.files[0];
      if (!file) return;
      var fr = new FileReader();
      fr.onload = function () { deckImportText(String(fr.result || '')); };
      fr.readAsText(file);
      try { input.value = ''; } catch (e) {}
    } catch (e) {}
  }

  function openDeckFile() {
    var inp = byId('deck-file');
    if (inp && typeof inp.click === 'function') inp.click();
  }

  /* ---------- 8. Exam-day mode ---------- */

  var RECALL = {
    MD: [
      'Regulator: Maryland Insurance Administration (MIA). Law: Maryland Code, Insurance Article.',
      'Producer license: 2 years. CE: 24 hours every 2 years. Address change: tell the MIA within 30 days.',
      'Free look on a life policy: at least 10 days after delivery.',
      'Group life: minimum group size is 2 eligible lives.',
      'Health claims: clean claims paid within 45 days; acknowledge a claim within 10 business days; maternity stay 48 hours.',
      'Guaranty Corporation: up to $300,000 for an individual life death benefit.',
      'Replacement: give the applicant the Notice Regarding Replacement of Life Insurance.',
      'Exchange: Maryland Health Connection. CHIP: Maryland Children\'s Health Program (MCHP).'
    ],
    VA: [
      'Producer license: renews every 2 years. CE: 16 hours per 2-year period, with at least 3 hours of Virginia law and ethics.',
      'Long-term care producers: 8 hours of specialized initial training.',
      'Free look: 10 days on an individual life policy; 30 days at age 65 and older; a replacement policy has at least 30 days.',
      'Grace period: 31 days for life insurance; 10 days for a health policy paid monthly.',
      'Keep client records for 5 years. Reinstatement period for a lapsed life policy: 3 years.',
      'Replacement: the replacing insurer notifies the replaced insurer within 5 working days of the application.',
      'Health claims: acknowledge receipt within 10 working days.',
      'Guaranty Association: $100,000 per insured per covered contract. Small employer group: 2 to 50 employees, accept all.',
      'Managed care: emergency services use in-network cost sharing, even at an out-of-network facility.'
    ],
    GA: [
      'Pass mark: 70% of questions answered. There is no penalty for a wrong answer, so answer every item.',
      'Agent license: $100 plus a $20 processing fee. Temporary license: one per lifetime, 6 months.',
      'Move a resident license to Georgia: apply within 90 days for the Georgia resident license.',
      'Replacement notice: the replacing insurer mails it within 3 working days of the application.',
      'Existing insurer: sends the policy summary within 10 working days of the request.',
      'Replacement free look: 10 days to examine and return the policy. Keep replacement records at least 3 years.',
      'Gifts to current customers: up to $100 total value per customer per calendar year, not tied to a purchase.',
      'Willful violation of the premium rule: a felony when the amount exceeds $1,000.',
      'Domestic insurer: formed under the laws of Georgia. An insurer formed under the laws of Canada is an alien insurer.',
      'Rule 120-2-24 does not apply to annuity contracts, credit life insurance, or group life insurance unless included.'
    ]
  };

  function examInfo() {
    var code = '';
    var name = '';
    try { code = COACH_STATE || ''; } catch (e) {}
    try { name = COACH_STATE_NAME || code; } catch (e) {}
    var d = {};
    try { if (typeof trackDef === 'function') d = trackDef() || {}; } catch (e) {}
    var items = d.items || 0;
    var unscored = d.unscored != null ? d.unscored : (d.scored != null ? Math.max(0, items - d.scored) : 10);
    var scored = d.scored != null ? d.scored : Math.max(0, items - unscored);
    var minutes = d.minutes || 0;
    var exam = d.label ? (d.label + ' producer exam') : 'Producer licensing exam';
    var missed = [];
    try {
      var st = state;
      var seen = {};
      var hist = (st && st.reviewHistory) || [];
      for (var i = hist.length - 1; i >= 0 && missed.length < 5; i--) {
        var r = hist[i];
        if (!r || r.isCorrect || !r.question) continue;
        var s = String(r.question).slice(0, 48);
        if (seen[s]) continue;
        seen[s] = 1;
        var ans = r.options && r.correct ? r.options[r.correct] : '';
        missed.push({ question: r.question, answer: ans, topic: r.topic || '' });
      }
    } catch (e) {}
    return { code: code, name: name, exam: exam, scored: scored, unscored: unscored, minutes: minutes, missed: missed };
  }

  function examSheet(info) {
    info = info || {};
    var code = String(info.code || '').toUpperCase();
    var facts = RECALL[code] || [];
    var name = info.name || code || 'Your state';
    var h = '<div class="st-sheet">';
    h += '<h2 class="st-sheet-t">Exam-day sheet: ' + esc(name) + '</h2>';
    h += '<div class="st-sheet-sub">' + esc(info.exam || 'Producer licensing exam') + '</div>';
    var nums = '';
    if (info.scored) nums += esc(String(info.scored)) + ' scored items';
    if (info.unscored) nums += (nums ? ' + ' : '') + esc(String(info.unscored)) + ' unscored';
    if (info.minutes) nums += (nums ? ' &middot; ' : '') + esc(String(info.minutes)) + ' minutes';
    if (info.scored) {
      var need = Math.ceil(info.scored * 0.7);
      nums += (nums ? ' &middot; ' : '') + 'pass mark 70% (' + need + ' of ' + info.scored + ')';
    }
    if (nums) h += '<div class="st-sheet-nums">' + nums + '</div>';
    h += '<h3 class="st-sheet-h">Before you sit</h3><ul class="st-sheet-list">';
    [
      'Photo ID, plus a second ID if the test center asks for one.',
      'Your appointment details and the test center address. Arrive 30 minutes early.',
      'Leave your phone, watch and notes in a locker or at home. Nothing goes to the desk.',
      'Eat, sleep and take a short break before the exam.',
      'Read the full stem. Answer every item: a wrong answer does not count against you.',
      'Flag hard items and move on. Come back with the time you have left.',
      'On state-law items, find the state name and the exact number (days, years, hours, dollars).',
      'Breathe. You need 70% of the scored items.'
    ].forEach(function (line) { h += '<li>' + esc(line) + '</li>'; });
    h += '</ul>';
    if (facts.length) {
      h += '<h3 class="st-sheet-h">10-minute recall: ' + esc(name) + ' numbers</h3><ul class="st-sheet-list">';
      facts.forEach(function (line) { h += '<li>' + esc(line) + '</li>'; });
      h += '</ul>';
    }
    if (info.missed && info.missed.length) {
      h += '<h3 class="st-sheet-h">From your own misses</h3><ul class="st-sheet-list">';
      info.missed.forEach(function (m) {
        h += '<li><b>' + esc(m.answer || '') + '</b> &mdash; ' + esc(String(m.question || '').slice(0, 110)) + '</li>';
      });
      h += '</ul>';
    }
    h += '<div class="st-sheet-foot">Print this page. Nothing here is sent anywhere.</div>';
    h += '</div>';
    return h;
  }

  function openExamDay() {
    try {
      var info = examInfo();
      var sheet = examSheet(info);
      var printBox = byId('exam-day-print');
      if (printBox) printBox.innerHTML = sheet;
      var ov = byId('exam-day-ov');
      if (!ov) return;
      ov.innerHTML = sheet + '<div class="st-ov-btns">'
        + '<button type="button" class="st-btn" id="exam-day-print-btn">&#128424; Print sheet</button>'
        + '<button type="button" class="st-btn st-btn-plain" id="exam-day-close">Close</button></div>';
      ov.style.display = 'flex';
      var pb = byId('exam-day-print-btn');
      if (pb) pb.onclick = function () { printSheet(); };
      var cb = byId('exam-day-close');
      if (cb) cb.onclick = function () { ov.style.display = 'none'; };
      try { ov.scrollTop = 0; } catch (e) {}
    } catch (e) {}
  }

  /* ---------- 9. Daily smart review queue ---------- */

  var DAILY_SIZE = 12;
  var DAY_MS = 86400000;
  var DAILY_KNOWN_DAYS = [3, 7, 14, 30];
  var DAILY_GUESS_DAYS = 1;
  var DAILY_MISS_DAYS = 0;

  function historyNow() {
    var st = null;
    try { st = state; } catch (e) {}
    return (st && st.reviewHistory) || [];
  }

  /* A question back after a known answer waits longer with each known answer in
     a row: 3, 7, 14, then 30 days. Each extra miss or guess halves the wait. */
  function dailyKnownDays(streak, misses, guesses) {
    var base = DAILY_KNOWN_DAYS[Math.min(streak, DAILY_KNOWN_DAYS.length) - 1];
    var weak = Math.max(0, (misses || 0) + (guesses || 0) - 1);
    var days = base;
    for (var i = 0; i < weak && days > 1; i++) days = Math.max(1, Math.round(days / 2));
    return days;
  }

  /* The next schedule state for one answer: a miss is due the same day, a guess
     or skipped prompt the next day, and a known answer later. */
  function dailyNext(prev, r) {
    var p = prev || { streak: 0, misses: 0, guesses: 0, due: 0 };
    if (!r || typeof r.ts !== 'number' || !isFinite(r.ts)) return p;
    var out = { streak: p.streak || 0, misses: p.misses || 0, guesses: p.guesses || 0, due: p.due || 0 };
    if (!r.isCorrect) {
      out.misses++;
      out.streak = 0;
      out.due = r.ts + DAILY_MISS_DAYS * DAY_MS;
    } else if (r.conf === 'guessed' || r.conf === 'skipped') {
      out.guesses++;
      out.streak = 0;
      out.due = r.ts + DAILY_GUESS_DAYS * DAY_MS;
    } else {
      out.streak++;
      out.due = r.ts + dailyKnownDays(out.streak, out.misses, out.guesses) * DAY_MS;
    }
    return out;
  }

  /* Rebuild the schedule from the answer log. Only questions missed, guessed or
     skipped before are tracked, and only those due now come back. */
  function dailyDue(history, bank, now) {
    now = now || Date.now();
    var by = {};
    (history || []).forEach(function (r) {
      if (!r || !r.question) return;
      var id = stem(r);
      if (!id) return;
      by[id] = dailyNext(by[id], r);
    });
    var topics = topicsNow();
    var out = [];
    (bank || []).forEach(function (q) {
      if (!q) return;
      var r = by[stem(q)];
      if (!r || (!r.misses && !r.guesses)) return;
      if (r.due > now) return;
      if (topics.length && topics.indexOf(q.topic) < 0) return;
      out.push({ q: q, r: r });
    });
    out.sort(function (a, b) {
      var wa = a.r.misses * 2 + a.r.guesses, wb = b.r.misses * 2 + b.r.guesses;
      if (wa !== wb) return wb - wa;
      return (a.r.due || 0) - (b.r.due || 0);
    });
    return out;
  }

  function dailyQueue(history, bank, now) {
    return dailyDue(history, bank, now).slice(0, DAILY_SIZE).map(function (x) { return x.q; });
  }

  function paintDaily() {
    var btn = byId('daily-start');
    var info = byId('daily-info');
    if (!btn && !info) return;
    var n = 0;
    try { n = dailyDue(historyNow(), bankQs(), Date.now()).length; } catch (e) {}
    if (btn) {
      btn.disabled = n === 0;
      btn.className = n ? 'st-btn' : 'st-btn st-btn-plain st-done';
      btn.innerHTML = n ? '&#128197; Daily review' : '&#10003; Daily review done';
    }
    if (info) {
      if (n) {
        var k = Math.min(n, DAILY_SIZE);
        info.innerHTML = n + ' due today &middot; ' + k + ' question' + (k === 1 ? '' : 's') + ', about 10 minutes';
      } else {
        info.innerHTML = 'Nothing due today. Check back tomorrow.';
      }
    }
  }

  /* Move to the practice tab in a study-layer mode, with no page mode active. */
  function enterPractice(m) {
    var st = null;
    try { st = state; } catch (e) {}
    if (st) st.mode = m;
    setActiveModeBtn('');
    try { byId('topic-section').style.display = 'none'; } catch (e) {}
    try { byId('weak-info').style.display = 'none'; } catch (e) {}
    try { byId('quiz-ctl').style.display = 'none'; } catch (e) {}
    try { if (typeof switchTab === 'function') switchTab('practice'); } catch (e) {}
  }

  function startDaily() {
    try {
      cancelQuiz();
      clearDrillPending();
      closeWeakDrill();
      enterPractice('daily');
      var qs = dailyQueue(historyNow(), bankQs(), Date.now());
      var con = byId('questions-container');
      if (!qs.length) {
        if (con) con.innerHTML = '<div class="st-empty">Daily review is done. Nothing is due today. Miss or guess a question and it comes back here on schedule.</div>';
        paintDaily();
        return;
      }
      if (!MODE_SINGLE && con) con.innerHTML = '';
      renderQsSafe(qs, 'Daily review · ' + qs.length + ' questions · about 10 minutes');
      paintDaily();
    } catch (e) { console.error('Study daily review failed:', e); }
  }

  /* ---------- 10. Weakest-topic drill ---------- */

  var WEAK_ROUND = 10;
  var weakDrill = null;

  /* The weakest topic in a readiness table: not ready yet, at least one try,
     lowest accuracy first, then the one with more tries. */
  function weakestTopic(rows) {
    var out = null;
    (rows || []).forEach(function (r) {
      if (!r || r.ready || !r.n) return;
      if (!out || r.pct < out.pct || (r.pct === out.pct && r.n > out.n)) out = r;
    });
    return out;
  }

  function weakRow(topic) {
    return readinessRows([topic], historyNow())[0] || null;
  }

  function weakChange(before, after) {
    if (!before || !after) return '';
    var a = before.pct + '% (' + before.correct + '/' + before.n + ')';
    var b = after.pct + '% (' + after.correct + '/' + after.n + ')';
    return a + ' to ' + b + (after.ready && !before.ready ? ' &middot; Ready' : '');
  }

  function paintWeakDrill() {
    var bar = byId('weak-drill');
    if (!bar) return;
    var wd = weakDrill;
    if (!wd) {
      try { bar.style.display = 'none'; bar.innerHTML = ''; bar.className = 'st-quizbar st-weakbar'; } catch (e) {}
      return;
    }
    var now = wd.now || weakRow(wd.topic) || wd.start;
    var cls = 'st-quizbar st-weakbar';
    var h = '';
    if (wd.done) {
      cls += wd.end === 'pass' ? ' st-pass' : ' st-wout';
      h += '<b>' + (wd.end === 'pass' ? 'Pass mark reached' : 'Ran out of questions') + '</b>'
        + ' <span class="st-q-meta">' + esc(wd.topic) + ' &middot; ' + wd.asked + ' answered, ' + wd.correct + ' right &middot; topic ' + weakChange(wd.start, now) + '</span>'
        + ' <button type="button" class="st-btn st-sm st-btn-plain" id="weak-close">Close</button>';
    } else {
      h += '<b>Weak drill &middot; ' + esc(wd.topic) + '</b>'
        + ' <span class="st-q-meta">' + wd.asked + ' answered &middot; ' + wd.correct + ' right &middot; topic ' + now.pct + '% (' + now.correct + '/' + now.n + ') &middot; goal ' + READY_MIN_PCT + '% with at least ' + READY_MIN_TRIES + ' tries</span>';
      if (wd.roundDone) h += ' <button type="button" class="st-btn st-sm" id="weak-continue">Continue drill (' + wd.queue.length + ' left)</button>';
      h += ' <button type="button" class="st-btn st-sm st-btn-plain" id="weak-close">Close</button>';
    }
    try { bar.className = cls; bar.style.display = 'block'; bar.innerHTML = h; } catch (e) {}
    var cont = byId('weak-continue');
    if (cont) cont.onclick = function () { serveWeakRound(); };
    var cl = byId('weak-close');
    if (cl) cl.onclick = function () { closeWeakDrill(); };
  }

  function closeWeakDrill() {
    weakDrill = null;
    paintWeakDrill();
  }

  function finishWeak(kind) {
    var wd = weakDrill;
    if (!wd) return;
    wd.done = true;
    wd.end = kind;
    wd.roundDone = false;
    var row = weakRow(wd.topic);
    if (row) wd.now = row;
    paintWeakDrill();
  }

  function serveWeakRound() {
    var wd = weakDrill;
    if (!wd || wd.done) return;
    var round = wd.queue.splice(0, WEAK_ROUND);
    if (!round.length) { finishWeak('out'); return; }
    wd.roundAsked = 0;
    wd.roundSeen = round.length;
    wd.roundDone = false;
    wd.launch = true;
    var con = byId('questions-container');
    if (!MODE_SINGLE && con) con.innerHTML = '';
    renderQsSafe(round, 'Weak drill · ' + wd.topic);
    wd.launch = false;
    paintWeakDrill();
  }

  function startWeakDrill(topic) {
    try {
      var t = String(topic || '');
      if (!t) return;
      var pool = bankQs().filter(function (q) { return q && q.topic === t; });
      if (!pool.length) { try { alert('No questions found for ' + t + '.'); } catch (e) {} return; }
      cancelQuiz();
      clearDrillPending();
      enterPractice('weakdrill');
      var start = weakRow(t);
      weakDrill = { topic: t, queue: shuffle(pool), start: start, now: start, asked: 0, correct: 0, roundAsked: 0, roundSeen: 0, roundDone: false, done: false, end: '', launch: false };
      serveWeakRound();
    } catch (e) { console.error('Study weak drill failed:', e); }
  }

  /* One answer inside a weak drill: update the bar, and end the drill when the
     topic is ready or every question in it has been served. */
  function noteWeakAnswer(q, ok) {
    var wd = weakDrill;
    if (!wd || wd.done || !q || q.topic !== wd.topic) return;
    wd.asked++;
    wd.roundAsked++;
    if (ok) wd.correct++;
    var row = weakRow(wd.topic);
    if (row) wd.now = row;
    if (row && row.ready) { finishWeak('pass'); return; }
    if (wd.roundAsked >= wd.roundSeen) {
      if (wd.queue.length) wd.roundDone = true;
      else { finishWeak('out'); return; }
    }
    paintWeakDrill();
  }

  /* ---------- wrapping page functions ---------- */

  function noteAnswer(q, ok) {
    if (!q) return;
    var id = stem(q);
    var st = null;
    try { st = state; } catch (e) {}
    var d = drillMap();
    var was = d[id];
    drillAfter(d, id, ok);
    if (d[id] !== was) saveNow();
    if (st && st.mode === 'drill') {
      if (ok && d[id] === 1) {
        if (MODE_SINGLE && typeof practiceSet !== 'undefined' && practiceSet && practiceSet.qs) {
          /* Put the question at the end again so a Next button shows on the last card. */
          practiceSet.qs.push(q);
          try { if (typeof paintPractice === 'function') paintPractice(); } catch (e) {}
        } else if (drillPending.indexOf(q) < 0) {
          drillPending.push(q);
        }
      }
    }
    paintDrillInfo();
  }

  function bindPage() {
    /* save + load */
    if (typeof saveData === 'function') {
      var origSave = saveData;
      window.saveData = function () {
        var d = origSave.apply(this, arguments);
        try {
          var st = state;
          if (st) {
            d.drill = st.drill || {};
            d.deck = st.deck || [];
            d.quizLog = st.quizLog || [];
          }
        } catch (e) {}
        return d;
      };
    }
    if (typeof load === 'function') {
      var origLoad = load;
      window.load = function () {
        var r = origLoad.apply(this, arguments);
        try {
          var st = state;
          var raw = null;
          try { raw = (typeof SK !== 'undefined' && typeof IHUB_STORE !== 'undefined') ? IHUB_STORE.read(SK) : null; } catch (e) {}
          if (!st.drill || typeof st.drill !== 'object') st.drill = {};
          var saved = raw && raw.ok && raw.data ? raw.data : {};
          var sd = saved.drill && typeof saved.drill === 'object' ? saved.drill : null;
          if (sd) {
            Object.keys(sd).forEach(function (k) {
              var v = sd[k] | 0;
              st.drill[k] = v < 0 ? 0 : (v > 2 ? 2 : v);
            });
          }
          seedDrill(st.drill, st.reviewHistory || []);
          st.deck = Array.isArray(saved.deck) ? saved.deck : [];
          st.quizLog = Array.isArray(saved.quizLog) ? saved.quizLog : [];
          mergeDeckGlossary(st.deck);
        } catch (e) {
          try { if (!Array.isArray(state.deck)) state.deck = []; } catch (e2) {}
        }
        return r;
      };
    }
    if (typeof clearAll === 'function') {
      var origClear = clearAll;
      window.clearAll = function () {
        var before = null;
        try { before = state; } catch (e) {}
        var r = origClear.apply(this, arguments);
        try {
          /* The original builds a fresh state object only when the user says yes. */
          if (state && state !== before) {
            state.drill = {};
            state.deck = [];
            state.quizLog = [];
            if (typeof COACH_G !== 'undefined' && COACH_G && COACH_G.length > glossBase) COACH_G.length = glossBase;
            drillPending = [];
            cancelQuiz();
            closeWeakDrill();
            paintDrillInfo();
            paintDaily();
            saveNow();
          }
        } catch (e) {}
        return r;
      };
    }

    /* renderQs: quiz bookkeeping + audio buttons */
    if (typeof renderQs === 'function') {
      var origRender = renderQs;
      window.renderQs = function () {
        if (quiz && !quiz.launch) cancelQuiz();
        if (weakDrill && !weakDrill.launch) closeWeakDrill();
        var r = origRender.apply(this, arguments);
        try { decorateAudio(); } catch (e) {}
        if (quiz && quiz.launch) paintQuizBar();
        return r;
      };
    }
    if (typeof paintPractice === 'function') {
      var origPaint = paintPractice;
      window.paintPractice = function () {
        var r = origPaint.apply(this, arguments);
        try { decorateAudio(); } catch (e) {}
        return r;
      };
    }

    /* ans: drill counts + quiz score */
    if (typeof ans === 'function') {
      var origAns = ans;
      window.ans = function (btn, chosen, correct, k) {
        if (quiz && quiz.finished) return;
        var q = null;
        try { q = QDB[k]; } catch (e) {}
        var opts = byId('o-' + k);
        var dup = !!(opts && opts.dataset && opts.dataset.done);
        var r = origAns.apply(this, arguments);
        if (dup || !q) return r;
        var ok = chosen === correct;
        try { noteAnswer(q, ok); } catch (e) {}
        try { noteWeakAnswer(q, ok); } catch (e) {}
        if (quiz && !quiz.finished) {
          try {
            quiz.answered++;
            if (ok) quiz.correct++;
            paintQuizBar();
            if (quiz.answered >= quiz.total) finishQuiz(false);
          } catch (e) {}
        }
        try { paintDaily(); } catch (e) {}
        return r;
      };
    }

    /* generateQuestions, setMode, selTopic, updateStats, buildTopics */
    if (typeof generateQuestions === 'function') {
      var origGen = generateQuestions;
      window.generateQuestions = function () {
        try { if (state && state.mode === 'drill') { startDrill(); return; } } catch (e) {}
        return origGen.apply(this, arguments);
      };
    }
    if (typeof setMode === 'function') {
      var origMode = setMode;
      window.setMode = function (m) {
        try {
          if (quiz && !quiz.finished && m !== 'topic') cancelQuiz();
          if (m !== 'drill' && drillPending.length) drillPending = [];
          if (weakDrill) closeWeakDrill();
        } catch (e) {}
        var r = origMode.apply(this, arguments);
        try { updateExtraUi(); } catch (e) {}
        return r;
      };
    }
    if (typeof selTopic === 'function') {
      var origSel = selTopic;
      window.selTopic = function () {
        var r = origSel.apply(this, arguments);
        try { paintQuizCtl(); } catch (e) {}
        return r;
      };
    }
    if (typeof updateStats === 'function') {
      var origStats = updateStats;
      window.updateStats = function () {
        var r = origStats.apply(this, arguments);
        try { paintDrillInfo(); } catch (e) {}
        try { paintDaily(); } catch (e) {}
        return r;
      };
    }
    if (typeof progRender === 'function') {
      var origProg = progRender;
      window.progRender = function () {
        var r = origProg.apply(this, arguments);
        try { appendProgress(); } catch (e) {}
        return r;
      };
    }
  }

  function updateExtraUi() {
    paintQuizCtl();
    paintDrillInfo();
    paintDaily();
    var st = null;
    try { st = state; } catch (e) {}
    var deck = byId('deck-tools');
    if (deck) {
      try { deck.style.display = st && st.mode === 'cards' ? 'flex' : 'none'; } catch (e) {}
    }
  }

  /* ---------- styles ---------- */

  var CSS = [
    '.st-sec{margin-top:16px;margin-bottom:8px;font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#1B6F50}',
    '[data-theme="dark"] .st-sec{color:#7fd3ad}',
    '.st-sum{font-size:12px;opacity:.75;margin-bottom:8px}',
    '.st-ready-list{display:flex;flex-direction:column;gap:7px}',
    '.st-rtop{display:flex;justify-content:space-between;gap:8px;font-size:12px;margin-bottom:3px}',
    '.st-rname{font-weight:600}',
    '.st-rband{white-space:nowrap;opacity:.8}',
    '.st-bar{height:6px;border-radius:99px;background:rgba(127,127,127,.22);overflow:hidden}',
    '.st-fill{height:100%;border-radius:99px;background:#1B6F50}',
    '.st-review .st-fill{background:#d98b00}',
    '.st-ready .st-rband{color:#1B6F50;font-weight:700;opacity:1}',
    '[data-theme="dark"] .st-ready .st-rband{color:#7fd3ad}',
    '.st-note{font-size:11px;opacity:.65;margin-top:6px}',
    '.st-trend{margin:4px 0 2px}',
    '.st-chart{display:block;width:100%;max-width:520px;height:auto;overflow:visible}',
    '.st-trend-cap{font-size:11px;opacity:.7;margin-bottom:4px}',
    '.st-btn{padding:9px 13px;border-radius:9px;border:1.5px solid #1B6F50;background:#1B6F50;color:#fff;font-size:13px;font-weight:700;cursor:pointer;line-height:1.2}',
    '.st-btn-plain{background:transparent;color:#1B6F50}',
    '[data-theme="dark"] .st-btn-plain{color:#7fd3ad;border-color:#7fd3ad}',
    '.st-btn:disabled{cursor:default;opacity:.65}',
    '.st-btn.st-done{opacity:.75}',
    '.st-weak-cta{margin:8px 0 10px;padding:9px 11px;border-radius:9px;background:rgba(217,139,0,.12);font-size:12.5px;line-height:1.6;display:flex;flex-wrap:wrap;align-items:center;gap:8px}',
    '.st-weak-cta .st-btn{margin-left:0}',
    '.st-quizbar.st-wout{background:rgba(217,139,0,.12);border:1.5px solid #d98b00}',
    '.st-sm{padding:5px 10px;font-size:12px;border-radius:8px;margin-left:6px}',
    '.st-drill-info{margin-bottom:12px;padding:10px 12px;border-radius:9px;background:rgba(27,111,80,.09);font-size:13px;line-height:1.5}',
    '.st-empty{padding:22px 16px;text-align:center;border:1.5px dashed rgba(127,127,127,.4);border-radius:12px;font-size:14px;line-height:1.5;margin-top:8px}',
    '.st-quizctl{margin-bottom:12px}',
    '.st-qctlrow{display:flex;flex-wrap:wrap;align-items:center;gap:8px}',
    '.st-qlabel{font-size:12px;opacity:.75}',
    '.st-quizbar{display:none;margin-bottom:12px;padding:10px 12px;border-radius:10px;background:rgba(127,127,127,.12);font-size:13px;line-height:1.6}',
    '.st-quizbar .st-q-timer{font-weight:800;font-variant-numeric:tabular-nums}',
    '.st-quizbar.st-pass{background:rgba(27,111,80,.16);border:1.5px solid #1B6F50}',
    '.st-quizbar.st-fail{background:rgba(192,57,43,.12);border:1.5px solid #c0392b}',
    '.st-tools{display:none;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:12px}',
    '.st-audio-btn{margin:10px 0 0;padding:7px 11px;border-radius:8px;border:1.5px solid rgba(127,127,127,.45);background:transparent;color:inherit;font-size:12px;font-weight:600;cursor:pointer}',
    '.st-ov{display:none;position:fixed;inset:0;z-index:9999;background:rgba(15,23,35,.62);padding:18px;overflow:auto;flex-direction:column;align-items:center}',
    '.st-ov .st-sheet{background:#fff;color:#1a1a1a;max-width:680px;width:100%;border-radius:12px;padding:20px 22px;margin:0 auto 12px}',
    '.st-ov-btns{display:flex;gap:8px;margin-bottom:24px}',
    '.st-sheet-t{font-size:19px;margin:0 0 4px}',
    '.st-sheet-sub{font-size:13px;opacity:.75;margin-bottom:6px}',
    '.st-sheet-nums{font-size:13px;font-weight:700;padding:8px 10px;border-radius:8px;background:#e8f0fe;margin-bottom:10px}',
    '.st-sheet-h{font-size:14px;margin:14px 0 6px;color:#1B6F50}',
    '.st-sheet-list{margin:0;padding-left:20px;font-size:13px;line-height:1.6}',
    '.st-sheet-list li{margin-bottom:3px}',
    '.st-sheet-foot{margin-top:14px;font-size:11px;opacity:.6}',
    '#exam-day-print{display:none}',
    '@media print{',
    '  body.st-print-review>*{display:none!important}',
    '  body.st-print-review .wrap{display:block!important}',
    '  body.st-print-review .wrap>*{display:none!important}',
    '  body.st-print-review #tab-review{display:block!important}',
    '  body.st-print-review #tab-review>*{display:none!important}',
    '  body.st-print-review #review-container{display:block!important}',
    '  body.st-print-review #review-container .qcard,body.st-print-review #review-container .review-card,body.st-print-review #review-container .rev-item{break-inside:avoid;page-break-inside:avoid;box-shadow:none}',
    '  body.st-print-sheet>*{display:none!important}',
    '  body.st-print-sheet #exam-day-print{display:block!important;padding:0 8mm;background:#fff;color:#1a1a1a}',
    '  body.st-print-sheet #exam-day-print .st-sheet{max-width:none;padding:0}',
    '  body.st-print-review .st-ov,body.st-print-sheet .st-ov{display:none!important}',
    '}'
  ].join('\n');

  function injectCss() {
    try {
      var style = document.createElement('style');
      if (!style) return;
      style.id = 'st-style';
      style.textContent = CSS;
      var host = document.head || document.documentElement || document.body;
      addTo(host, style);
    } catch (e) {}
  }

  /* ---------- UI injection ---------- */

  function injectUi() {
    try {
      var modeRow = document.querySelector ? document.querySelector('.mode-row') : null;

      /* drill mode button */
      if (modeRow && byId('mode-drill') === null) {
        var db = make('button', 'mode-btn', '&#128260; Missed drill');
        if (db) {
          db.id = 'mode-drill';
          db.type = 'button';
          db.title = 'Repeat wrong answers until you get each one right twice in a row';
          db.onclick = function () { startDrill(); };
          addTo(modeRow, db);
        }
      }

      /* drill info line */
      if (byId('drill-info') === null) {
        var di = make('div', 'st-drill-info', '');
        if (di) {
          di.id = 'drill-info';
          di.style.display = 'none';
          var wi = byId('weak-info');
          if (!wi || !insertAfter(wi, di)) {
            var tp = byId('tab-practice');
            if (tp) addTo(tp, di);
          }
        }
      }

      /* quiz start control under the chapter picker */
      if (byId('quiz-ctl') === null) {
        var qc = make('div', 'st-quizctl',
          '<div class="st-qctlrow"><button type="button" class="st-btn" id="quiz-start">&#9201; Timed quiz: 10 questions &middot; 10:00</button>'
          + '<span class="st-qlabel" id="quiz-label"></span></div>');
        if (qc) {
          qc.id = 'quiz-ctl';
          qc.style.display = 'none';
          var ts = byId('topic-section');
          if (!ts || !insertAfter(ts, qc)) {
            var tp2 = byId('tab-practice');
            if (tp2) addTo(tp2, qc);
          }
          var qb = byId('quiz-start');
          if (!qb) qb = qc.querySelector ? qc.querySelector('#quiz-start') : null;
          if (qb) qb.onclick = function () { startQuiz(quizTopicNow()); };
        }
      }

      /* quiz bar above the question list */
      if (byId('quiz-bar') === null) {
        var bar = make('div', 'st-quizbar', '');
        if (bar) {
          bar.id = 'quiz-bar';
          var con = byId('questions-container');
          if (!con || !insertBefore(con, bar)) {
            var tp3 = byId('tab-practice');
            if (tp3) addTo(tp3, bar);
          }
        }
      }

      /* daily review control above the controls row */
      if (byId('daily-ctl') === null) {
        var dc = make('div', 'st-quizctl', '');
        if (dc) {
          dc.id = 'daily-ctl';
          var drow = make('div', 'st-qctlrow', '');
          var db = make('button', 'st-btn', '&#128197; Daily review');
          if (db) {
            db.id = 'daily-start';
            db.type = 'button';
            db.title = 'About 10 minutes of missed and guessed questions due today';
            db.onclick = startDaily;
          }
          var dl = make('span', 'st-qlabel', '');
          if (dl) dl.id = 'daily-info';
          if (drow) { addTo(drow, db); addTo(drow, dl); }
          addTo(dc, drow);
          var cr = document.querySelector ? document.querySelector('.controls-row') : null;
          if (!cr || !insertBefore(cr, dc)) {
            var wi2 = byId('weak-info');
            if (!wi2 || !insertAfter(wi2, dc)) addTo(byId('tab-practice'), dc);
          }
        }
      }

      /* weak drill progress bar above the question list */
      if (byId('weak-drill') === null) {
        var wb = make('div', 'st-quizbar st-weakbar', '');
        if (wb) {
          wb.id = 'weak-drill';
          var con2 = byId('questions-container');
          if (!con2 || !insertBefore(con2, wb)) addTo(byId('tab-practice'), wb);
        }
      }

      /* audio toggle in the controls row */
      if (byId('audio-toggle') === null) {
        var ctl = document.querySelector ? document.querySelector('.controls-row') : null;
        if (ctl) {
          var ab = make('button', 'mode-btn', '&#128266; Read aloud: off');
          if (ab) {
            ab.id = 'audio-toggle';
            ab.type = 'button';
            ab.title = 'Read the question and options aloud';
            ab.onclick = toggleAudio;
            addTo(ctl, ab);
            paintAudioBtn();
          }
        }
      }

      /* deck tools, shown in flashcards mode */
      if (byId('deck-tools') === null) {
        var dt = make('div', 'st-tools',
          '<button type="button" class="st-btn st-sm" id="deck-export" style="margin-left:0">&#8681; Export deck</button>'
          + '<button type="button" class="st-btn st-btn-plain st-sm" id="deck-import" style="margin-left:0">&#8679; Import deck</button>'
          + '<input type="file" id="deck-file" accept="application/json,.json" style="display:none">'
          + '<span class="st-qlabel">Share this file with your study group. Import adds new cards to your deck.</span>');
        if (dt) {
          dt.id = 'deck-tools';
          if (modeRow && insertAfter(modeRow, dt)) { /* placed under the mode row */ }
          else {
            var tp4 = byId('tab-practice');
            if (tp4) addTo(tp4, dt);
          }
          var de = byId('deck-export');
          if (de) de.onclick = deckExport;
          var di2 = byId('deck-import');
          if (di2) di2.onclick = openDeckFile;
          var df = byId('deck-file');
          if (df) df.onchange = onDeckFile;
        }
      }

      /* print list button in the review actions */
      if (byId('print-review') === null) {
        var ra = document.querySelector ? document.querySelector('.review-actions') : null;
        if (ra) {
          var pr = make('button', 'export-btn st-noprint', '&#128424; Print this list');
          if (pr) {
            pr.id = 'print-review';
            pr.type = 'button';
            pr.onclick = function () {
              var list = byId('review-container');
              var has = list && String(list.innerHTML || '').length > 40;
              if (!has) { try { alert('Answer or review some questions first, then print the list.'); } catch (e) {} return; }
              printReview();
            };
            addTo(ra, pr);
          }
        }
      }

      /* exam-day sheet button in the progress report actions */
      if (byId('exam-day-btn') === null) {
        var pa = document.querySelector ? document.querySelector('.prog-actions') : null;
        if (pa) {
          var eb = make('button', 'prog-btn', '&#128203; Exam-day sheet');
          if (eb) {
            eb.id = 'exam-day-btn';
            eb.type = 'button';
            eb.onclick = openExamDay;
            addTo(pa, eb);
          }
        }
      }

      /* overlay + print-only sheet */
      if (byId('exam-day-ov') === null && document.body) {
        var ov = make('div', 'st-ov', '');
        if (ov) {
          ov.id = 'exam-day-ov';
          ov.setAttribute('role', 'dialog');
          ov.setAttribute('aria-label', 'Exam-day checklist and recall sheet');
          addTo(document.body, ov);
        }
      }
      if (byId('exam-day-print') === null && document.body) {
        var pe = make('div', '', '');
        if (pe) {
          pe.id = 'exam-day-print';
          addTo(document.body, pe);
        }
      }
    } catch (e) { console.error('Study UI setup failed:', e); }
  }

  /* ---------- mount ---------- */

  function mount() {
    if (mounted) return;
    mounted = true;
    try {
      MODE_SINGLE = typeof paintPractice === 'function';
      try { glossBase = (typeof COACH_G !== 'undefined' && COACH_G) ? COACH_G.length : 0; } catch (e) {}
      audioOn = readLS('ihub_audio') === '1';
      injectCss();
      bindPage();
      injectUi();
      updateExtraUi();
      paintAudioBtn();
    } catch (e) {
      console.error('Study tools failed to start:', e);
    }
  }

  return {
    mount: mount,
    startDrill: startDrill,
    startDaily: startDaily,
    startWeakDrill: startWeakDrill,
    dailyNext: dailyNext,
    dailyDue: dailyDue,
    dailyQueue: dailyQueue,
    weakestTopic: weakestTopic,
    startQuiz: startQuiz,
    openExamDay: openExamDay,
    deckImportText: deckImportText,
    readinessRows: readinessRows,
    trendPoints: trendPoints,
    trendSvg: trendSvg,
    drillAfter: drillAfter,
    seedDrill: seedDrill,
    quizOutcome: quizOutcome,
    deckPack: deckPack,
    parseDeck: parseDeck,
    examSheet: examSheet,
    RECALL: RECALL
  };
})();
