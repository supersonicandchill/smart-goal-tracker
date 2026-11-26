/* SMART Goal Tracker - vanilla JS. All data lives in localStorage on this device. */
(function () {
  'use strict';

  var KEY = 'smartGoalTracker.v1';
  var APP_ID = 'smart-goal-tracker';
  var state = { goals: [], reviews: [] };
  var loadError = '';
  var app = document.getElementById('app');

  /* ---------- small helpers ---------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseDay(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function endOfDay(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2] + 1).getTime() - 1; }
  function fmtDay(s) { return parseDay(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); }
  function fmtDate(iso) { return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); }
  function fmtDateTime(iso) {
    return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  function daysAgo(iso) {
    var a = new Date(iso), t = new Date();
    a.setHours(0, 0, 0, 0); t.setHours(0, 0, 0, 0);
    var d = Math.round((t - a) / 86400000);
    return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago';
  }
  function fmtNum(n) { return String(Math.round(n * 100) / 100); }
  function withUnit(n, u) { return fmtNum(n) + (u ? ' ' + u : ''); }
  function parseNum(str) {
    if (str === null || str === undefined || String(str).trim() === '') return null;
    var n = Number(str);
    return isFinite(n) ? n : null;
  }
  var toastTimer;
  function toast(msg, bad) {
    var t = document.getElementById('toast');
    t.textContent = msg;
    t.className = 'show' + (bad ? ' bad' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = ''; }, 3500);
  }

  /* ---------- progress math (pure) ---------- */
  // Works for increasing AND decreasing goals: the sign of (target - start) cancels out.
  function numProgress(start, current, target) {
    var span = target - start;
    if (span === 0) return current === target ? 100 : 0;
    var p = ((current - start) / span) * 100;
    if (!isFinite(p)) return 0;
    return Math.max(0, Math.min(100, p));
  }
  function doneCount(g) { return g.milestones.filter(function (m) { return m.done; }).length; }
  function goalPct(g) {
    if (g.type === 'numeric') return numProgress(g.start, g.current, g.target);
    var total = g.milestones.length;
    return total ? (doneCount(g) / total) * 100 : 0;
  }
  function pctLabel(p) { var r = Math.round(p); if (r >= 100 && p < 100) r = 99; return r; }
  function statusOf(g) {
    if (g.status === 'completed') return { label: 'Completed', cls: 'done' };
    if (g.status === 'archived') return { label: 'Archived', cls: 'muted' };
    var pct = goalPct(g);
    if (pct >= 100) return { label: 'Target reached', cls: 'ok' };
    var end = endOfDay(g.deadline), now = Date.now();
    if (now > end) return { label: 'Overdue', cls: 'bad' };
    var start = new Date(g.createdAt).getTime();
    var frac = Math.max(0, Math.min(1, (now - start) / Math.max(1, end - start)));
    return pct >= frac * 100 - 10 ? { label: 'On track', cls: 'ok' } : { label: 'Behind', cls: 'warn' };
  }

  /* ---------- validation of stored / imported data ---------- */
  function str(v) { return typeof v === 'string' ? v : ''; }
  function validDay(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var d = parseDay(s);
    return !isNaN(d.getTime()) && todayStrOf(d) === s;
  }
  function todayStrOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function validIso(s) { return typeof s === 'string' && !isNaN(new Date(s).getTime()); }
  function fin(v) { return typeof v === 'number' && isFinite(v); }

  function cleanGoal(g) {
    if (!g || typeof g !== 'object') return 'is not an object.';
    if (typeof g.id !== 'string' || !g.id) return 'is missing an id.';
    if (typeof g.title !== 'string' || !g.title.trim()) return 'is missing a title.';
    if (g.type !== 'numeric' && g.type !== 'milestone') return 'has an unknown type.';
    if (['active', 'completed', 'archived'].indexOf(g.status) < 0) return 'has an unknown status.';
    if (!validDay(g.deadline)) return 'has an invalid deadline.';
    if (!validIso(g.createdAt)) return 'has an invalid created date.';
    var out = {
      id: g.id, title: g.title, specific: str(g.specific), measure: str(g.measure),
      achievable: str(g.achievable), relevant: str(g.relevant), deadline: g.deadline,
      firstAction: str(g.firstAction), category: str(g.category), type: g.type, status: g.status,
      createdAt: g.createdAt, completedAt: validIso(g.completedAt) ? g.completedAt : null,
      unit: str(g.unit), start: null, current: null, target: null, milestones: [], checkins: []
    };
    if (g.type === 'numeric') {
      if (!fin(g.start) || !fin(g.current) || !fin(g.target)) return 'has invalid start/current/target numbers.';
      out.start = g.start; out.current = g.current; out.target = g.target;
    }
    if (g.milestones !== undefined) {
      if (!Array.isArray(g.milestones)) return 'has an invalid milestones list.';
      for (var i = 0; i < g.milestones.length; i++) {
        var m = g.milestones[i];
        if (!m || typeof m.id !== 'string' || typeof m.text !== 'string' || typeof m.done !== 'boolean') return 'has an invalid milestone.';
        out.milestones.push({ id: m.id, text: m.text, done: m.done, doneAt: validIso(m.doneAt) ? m.doneAt : null });
      }
    }
    if (!Array.isArray(g.checkins)) return 'has an invalid check-in list.';
    for (var j = 0; j < g.checkins.length; j++) {
      var c = g.checkins[j];
      if (!c || typeof c.id !== 'string' || !validIso(c.at)) return 'has an invalid check-in.';
      out.checkins.push({
        id: c.id, at: c.at, progress: str(c.progress), accomplished: str(c.accomplished),
        obstacles: str(c.obstacles), next: str(c.next), value: fin(c.value) ? c.value : null,
        pct: fin(c.pct) ? c.pct : 0,
        milestonesCompleted: Array.isArray(c.milestonesCompleted) ? c.milestonesCompleted.filter(function (x) { return typeof x === 'string'; }) : []
      });
    }
    out.checkins.sort(function (a, b) { return new Date(a.at) - new Date(b.at); });
    return out;
  }
  function cleanReview(r) {
    if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !validIso(r.at)) return null;
    return { id: r.id, at: r.at, progress: str(r.progress), change: str(r.change), priorities: str(r.priorities) };
  }
  function validateData(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return { ok: false, error: 'This file is not a SMART Goal Tracker backup.' };
    if (d.app !== APP_ID) return { ok: false, error: 'This file is not a SMART Goal Tracker backup.' };
    if (typeof d.version !== 'number' || d.version > 1) return { ok: false, error: 'This backup comes from a newer version of the app.' };
    if (!Array.isArray(d.goals)) return { ok: false, error: 'The backup has no goals list.' };
    var goals = [], seen = {}, i;
    for (i = 0; i < d.goals.length; i++) {
      var g = cleanGoal(d.goals[i]);
      if (typeof g === 'string') return { ok: false, error: 'Goal ' + (i + 1) + ' ' + g };
      if (seen[g.id]) return { ok: false, error: 'Goal ' + (i + 1) + ' has a duplicate id.' };
      seen[g.id] = true; goals.push(g);
    }
    var reviews = [];
    if (d.reviews !== undefined) {
      if (!Array.isArray(d.reviews)) return { ok: false, error: 'The reviews list is invalid.' };
      for (i = 0; i < d.reviews.length; i++) {
        var r = cleanReview(d.reviews[i]);
        if (!r) return { ok: false, error: 'Weekly review ' + (i + 1) + ' is invalid.' };
        reviews.push(r);
      }
    }
    return { ok: true, data: { goals: goals, reviews: reviews } };
  }

  /* ---------- storage ---------- */
  function exportObject() {
    return { app: APP_ID, version: 1, exportedAt: new Date().toISOString(), goals: state.goals, reviews: state.reviews };
  }
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(exportObject())); return true; }
    catch (e) { toast('Could not save. Storage may be full or blocked. Export a backup now.', true); return false; }
  }
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { loadError = 'Browser storage is blocked, so nothing can be saved.'; return; }
    if (!raw) return;
    var problem = '';
    try {
      var v = validateData(JSON.parse(raw));
      if (v.ok) { state = v.data; return; }
      problem = v.error;
    } catch (e) { problem = 'The saved data is unreadable.'; }
    loadError = 'Your saved data could not be loaded (' + problem + ') A copy was kept in this browser. Importing a backup will restore your goals.';
    try { localStorage.setItem(KEY + '.corrupt', raw); } catch (e) { /* ignore */ }
  }
  function findGoal(id) { for (var i = 0; i < state.goals.length; i++) if (state.goals[i].id === id) return state.goals[i]; return null; }

  /* ---------- confirm dialog ---------- */
  function ask(o) {
    return new Promise(function (resolve) {
      var d = document.getElementById('dlg');
      if (typeof d.showModal !== 'function') { resolve(window.confirm(o.title + '\n\n' + o.body)); return; }
      d.innerHTML = '<form method="dialog"><h2>' + esc(o.title) + '</h2><p>' + esc(o.body) + '</p><div class="actions">' +
        '<button class="btn" value="cancel">' + esc(o.cancel || 'Cancel') + '</button>' +
        '<button class="btn ' + (o.danger ? 'danger solid' : 'primary') + '" value="ok">' + esc(o.ok) + '</button></div></form>';
      d.returnValue = '';
      d.addEventListener('close', function h() { d.removeEventListener('close', h); resolve(d.returnValue === 'ok'); });
      d.showModal();
    });
  }

  /* ---------- view helpers ---------- */
  function barHtml(p) {
    return '<div class="prog"><div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pctLabel(p) +
      '"><span style="width:' + p.toFixed(1) + '%"></span></div><strong class="pct">' + pctLabel(p) + '%</strong></div>';
  }
  function fact(label, valHtml) { return '<div><dt>' + label + '</dt><dd>' + valHtml + '</dd></div>'; }
  function badge(st) { return '<span class="badge ' + st.cls + '">' + st.label + '</span>'; }
  function lastCheckin(g) { return g.checkins.length ? g.checkins[g.checkins.length - 1] : null; }
  function nextAction(g) {
    for (var i = g.checkins.length - 1; i >= 0; i--) if (g.checkins[i].next.trim()) return g.checkins[i].next;
    return g.firstAction;
  }
  function field(label, name, opts) {
    opts = opts || {};
    var letter = opts.letter ? '<span class="letter" aria-hidden="true">' + opts.letter + '</span>' : '';
    var hint = opts.hint ? '<span class="hint">' + esc(opts.hint) + '</span>' : '';
    var req = opts.required ? ' required' : '';
    var val = opts.value !== undefined ? esc(opts.value) : '';
    var control = opts.type === 'textarea'
      ? '<textarea id="f-' + name + '" name="' + name + '"' + req + '>' + val + '</textarea>'
      : '<input id="f-' + name + '" name="' + name + '" type="' + (opts.type || 'text') + '"' + req +
        (opts.type === 'number' ? ' step="any" inputmode="decimal"' : '') +
        (opts.min ? ' min="' + opts.min + '"' : '') + ' value="' + val + '">';
    return '<div class="field"><label for="f-' + name + '">' + letter + esc(label) + hint + '</label>' + control + '</div>';
  }
  function showErrors(form, list) {
    var old = form.querySelector('.error');
    if (old) old.remove();
    var el = document.createElement('div');
    el.className = 'error'; el.setAttribute('role', 'alert');
    el.innerHTML = list.length === 1 ? esc(list[0]) : '<ul>' + list.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') + '</ul>';
    form.insertBefore(el, form.firstChild);
    el.scrollIntoView({ block: 'center' });
  }

  /* ---------- views ---------- */
  function cardHtml(g) {
    var p = goalPct(g), st = statusOf(g), last = lastCheckin(g), f = '';
    if (g.type === 'numeric') {
      f += fact('Start', esc(withUnit(g.start, g.unit))) + fact('Current', esc(withUnit(g.current, g.unit))) + fact('Target', esc(withUnit(g.target, g.unit)));
    } else {
      f += fact('Milestones', g.milestones.length ? doneCount(g) + ' of ' + g.milestones.length + ' done' : '<span class="muted">None yet</span>');
    }
    f += fact('Target date', esc(fmtDay(g.deadline)));
    f += fact('Last check-in', last ? esc(fmtDate(last.at)) + ' <span class="muted">(' + daysAgo(last.at) + ')</span>' : '<span class="muted">None yet</span>');
    var active = g.status === 'active';
    return '<article class="card"><div class="card-head"><h3><a href="#/goal/' + esc(g.id) + '">' + esc(g.title) + '</a></h3>' + badge(st) + '</div>' +
      (g.category ? '<p class="cat">' + esc(g.category) + '</p>' : '') + barHtml(p) + '<dl class="facts">' + f + '</dl>' +
      (active ? '<p class="next"><b>Next:</b> ' + esc(nextAction(g)) + '</p>' : '') +
      '<div class="actions">' + (active ? '<a class="btn primary" href="#/checkin/' + esc(g.id) + '">Check In</a>' : '') +
      '<a class="btn" href="#/goal/' + esc(g.id) + '">Details</a></div></article>';
  }
  function viewHome() {
    var by = function (s) { return state.goals.filter(function (g) { return g.status === s; }); };
    var active = by('active').sort(function (a, b) { return a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : 0; });
    var done = by('completed'), arch = by('archived');
    var h = '';
    if (loadError) h += '<div class="error" role="alert">' + esc(loadError) + '</div>';
    h += '<h1 class="dash-title">My SMART Goals</h1><a class="btn primary big" href="#/new">+ New Goal</a>';
    h += '<section class="group"><h2>Active Goals <span class="count">(' + active.length + ')</span></h2>';
    h += active.length ? active.map(cardHtml).join('') : '<div class="empty">No active goals yet. Tap “New Goal” to set your first one.</div>';
    h += '</section>';
    h += '<details class="group"><summary>Completed Goals (' + done.length + ')</summary>' + (done.length ? done.map(cardHtml).join('') : '<p class="muted">Nothing completed yet.</p>') + '</details>';
    h += '<details class="group"><summary>Archived Goals (' + arch.length + ')</summary>' + (arch.length ? arch.map(cardHtml).join('') : '<p class="muted">Nothing archived.</p>') + '</details>';
    return h;
  }

  function viewNew() {
    return '<h1>New SMART Goal</h1><form data-form="new" novalidate>' +
      field('Goal title', 'title', { required: true, hint: 'A short name for the card.' }) +
      field('What exactly do you want to accomplish?', 'specific', { type: 'textarea', required: true, letter: 'S' }) +
      field('How will you measure success?', 'measure', { type: 'textarea', required: true, letter: 'M' }) +
      '<fieldset><legend>Track progress by</legend>' +
      '<label class="choice"><input type="radio" name="type" value="numeric" checked> A number (weight, dollars, miles…)</label>' +
      '<label class="choice"><input type="radio" name="type" value="milestone"> Milestones (steps I check off)</label></fieldset>' +
      '<div id="numeric-fields"><div class="row three">' +
      field('Starting', 'start', { type: 'number' }) + field('Current', 'current', { type: 'number', hint: 'Blank = same as starting' }) + field('Target', 'target', { type: 'number' }) +
      '</div>' + field('Unit (optional)', 'unit', { hint: 'For example: lbs, $, miles' }) + '</div>' +
      '<div id="milestone-fields" hidden>' + field('Milestones', 'milestones', { type: 'textarea', hint: 'One per line. You can add more later.' }) + '</div>' +
      field('Why is this goal realistic and achievable?', 'achievable', { type: 'textarea', required: true, letter: 'A' }) +
      field('Why is this goal important to you?', 'relevant', { type: 'textarea', required: true, letter: 'R' }) +
      field('What is your deadline?', 'deadline', { type: 'date', required: true, letter: 'T', min: todayStr() }) +
      field('First action step', 'firstAction', { required: true, hint: 'The very next thing you will do.' }) +
      field('Category (optional)', 'category') +
      '<div class="actions"><button class="btn primary" type="submit">Save Goal</button><a class="btn" href="#/">Cancel</a></div></form>';
  }
  function submitNew(f) {
    var fd = new FormData(f);
    var v = function (n) { return (fd.get(n) || '').toString().trim(); };
    var type = v('type') === 'milestone' ? 'milestone' : 'numeric';
    var g = {
      id: uid(), title: v('title'), specific: v('specific'), measure: v('measure'), achievable: v('achievable'),
      relevant: v('relevant'), deadline: v('deadline'), firstAction: v('firstAction'), category: v('category'),
      type: type, status: 'active', createdAt: new Date().toISOString(), completedAt: null,
      unit: '', start: null, current: null, target: null, milestones: [], checkins: []
    };
    var errs = [];
    ['title', 'specific', 'measure', 'achievable', 'relevant', 'firstAction'].forEach(function (k) { if (!g[k]) errs.push('Please fill in: ' + k.replace('firstAction', 'first action step') + '.'); });
    if (!validDay(g.deadline)) errs.push('Choose a valid deadline.');
    else if (g.deadline < todayStr()) errs.push('The deadline cannot be in the past.');
    if (type === 'numeric') {
      var s = parseNum(v('start')), t = parseNum(v('target')), c = v('current') === '' ? s : parseNum(v('current'));
      if (s === null) errs.push('Enter a starting number, or choose Milestones instead.');
      if (t === null) errs.push('Enter a target number, or choose Milestones instead.');
      if (v('current') !== '' && c === null) errs.push('Current must be a number.');
      if (s !== null && t !== null && s === t) errs.push('Starting and target numbers must be different.');
      g.start = s; g.current = c; g.target = t; g.unit = v('unit');
    } else {
      v('milestones').split('\n').forEach(function (line) {
        if (line.trim()) g.milestones.push({ id: uid(), text: line.trim(), done: false, doneAt: null });
      });
    }
    if (errs.length) { showErrors(f, errs); return; }
    state.goals.push(g);
    if (persist()) toast('Goal saved.');
    location.hash = '#/goal/' + g.id;
  }

  function viewCheckin(id) {
    var g = findGoal(id);
    if (!g || g.status !== 'active') return notFound();
    var h = '<h1>Check In</h1><div class="panel"><h3>' + esc(g.title) + '</h3>' + barHtml(goalPct(g)) + '</div>';
    h += '<form data-form="checkin" data-id="' + esc(g.id) + '" novalidate>';
    if (g.type === 'numeric') {
      h += field('Current measurement' + (g.unit ? ' (' + g.unit + ')' : ''), 'value', { type: 'number', value: fmtNum(g.current), hint: 'Start ' + withUnit(g.start, g.unit) + ' → Target ' + withUnit(g.target, g.unit) });
    } else {
      var open = g.milestones.filter(function (m) { return !m.done; });
      h += '<fieldset><legend>Milestones completed</legend>' + (open.length
        ? open.map(function (m) { return '<label class="choice"><input type="checkbox" name="ms" value="' + esc(m.id) + '"> ' + esc(m.text) + '</label>'; }).join('')
        : '<p class="muted">No open milestones. You can add more on the goal’s detail page.</p>') + '</fieldset>';
    }
    h += field('What progress have you made since your last check-in?', 'progress', { type: 'textarea' }) +
      field('What did you accomplish?', 'accomplished', { type: 'textarea' }) +
      field('What obstacles or setbacks did you encounter?', 'obstacles', { type: 'textarea' }) +
      field('What is your next action?', 'next', { type: 'textarea' }) +
      '<div class="actions"><button class="btn primary" type="submit">Save Check-In</button><a class="btn" href="#/">Cancel</a></div></form>';
    return h;
  }
  function submitCheckin(f) {
    var g = findGoal(f.getAttribute('data-id'));
    if (!g || g.status !== 'active') return;
    var fd = new FormData(f);
    var tx = function (n) { return (fd.get(n) || '').toString().trim(); };
    var ci = { id: uid(), at: new Date().toISOString(), progress: tx('progress'), accomplished: tx('accomplished'), obstacles: tx('obstacles'), next: tx('next'), value: null, pct: 0, milestonesCompleted: [] };
    var changed = false, newVal = null, ticked = [];
    if (g.type === 'numeric') {
      newVal = parseNum(tx('value'));
      if (newVal === null) { showErrors(f, ['Enter your current measurement as a number.']); return; }
      changed = newVal !== g.current;
    } else {
      ticked = fd.getAll('ms').filter(function (mid) { return g.milestones.some(function (m) { return m.id === mid && !m.done; }); });
      changed = ticked.length > 0;
    }
    if (!changed && !ci.progress && !ci.accomplished && !ci.obstacles && !ci.next) {
      showErrors(f, ['Add a note or update your progress before saving.']); return;
    }
    if (g.type === 'numeric') { g.current = newVal; ci.value = newVal; }
    else g.milestones.forEach(function (m) { if (ticked.indexOf(m.id) >= 0) { m.done = true; m.doneAt = ci.at; ci.milestonesCompleted.push(m.text); } });
    ci.pct = goalPct(g);
    g.checkins.push(ci);               // append only: earlier check-ins are never modified
    if (persist()) toast('Check-in saved.');
    var reached = ci.pct >= 100;
    var go = function () { location.hash = '#/goal/' + g.id; render(); };
    if (reached) {
      ask({ title: 'Target reached', body: 'You reached 100% on “' + g.title + '”. Mark this goal as completed?', ok: 'Mark Completed', cancel: 'Keep Active' }).then(function (yes) {
        if (yes) { g.status = 'completed'; g.completedAt = new Date().toISOString(); persist(); }
        go();
      });
    } else go();
  }

  function viewGoal(id) {
    var g = findGoal(id);
    if (!g) return notFound();
    var p = goalPct(g), st = statusOf(g), e = esc, h = '';
    h += '<a href="#/" class="small">← All goals</a><h1>' + e(g.title) + '</h1>';
    h += '<div class="panel">' + badge(st) + barHtml(p) + '<dl class="facts">';
    if (g.type === 'numeric') h += fact('Starting', e(withUnit(g.start, g.unit))) + fact('Current', e(withUnit(g.current, g.unit))) + fact('Target', e(withUnit(g.target, g.unit)));
    else h += fact('Milestones', doneCount(g) + ' of ' + g.milestones.length + ' done');
    h += fact('Deadline', e(fmtDay(g.deadline))) + fact('Check-ins', String(g.checkins.length)) + fact('Created', e(fmtDate(g.createdAt)));
    h += '</dl>';
    if (g.status === 'active') h += '<p class="next"><b>Next:</b> ' + e(nextAction(g)) + '</p>';
    h += '<div class="actions">';
    if (g.status === 'active') h += '<a class="btn primary" href="#/checkin/' + e(g.id) + '">Check In</a><button class="btn" data-act="complete" data-id="' + e(g.id) + '">Mark Completed</button><button class="btn" data-act="archive" data-id="' + e(g.id) + '">Archive</button>';
    else h += '<button class="btn primary" data-act="restore" data-id="' + e(g.id) + '">Move to Active</button>' + (g.status === 'completed' ? '<button class="btn" data-act="archive" data-id="' + e(g.id) + '">Archive</button>' : '');
    h += '</div></div>';

    h += '<div class="panel"><h2>My SMART Goal</h2><dl class="smart">' +
      '<dt><span class="letter">S</span>Specific</dt><dd class="text">' + e(g.specific) + '</dd>' +
      '<dt><span class="letter">M</span>Measurable</dt><dd class="text">' + e(g.measure) + '</dd>' +
      '<dt><span class="letter">A</span>Achievable</dt><dd class="text">' + e(g.achievable) + '</dd>' +
      '<dt><span class="letter">R</span>Relevant</dt><dd class="text">' + e(g.relevant) + '</dd>' +
      '<dt><span class="letter">T</span>Time-bound</dt><dd>' + e(fmtDay(g.deadline)) + '</dd></dl>' +
      '<p class="small muted" style="margin-top:14px">First action step: ' + e(g.firstAction) + (g.category ? ' · Category: ' + e(g.category) : '') + '</p></div>';

    if (g.type === 'milestone') {
      h += '<div class="panel"><h2>Milestones</h2>';
      h += g.milestones.length ? '<ul class="plain">' + g.milestones.map(function (m) {
        return '<li class="ms' + (m.done ? ' done' : '') + '"><span class="box" aria-hidden="true"></span><span class="t">' + e(m.text) +
          (m.done ? ' <span class="small muted">(' + (m.doneAt ? 'done ' + e(fmtDate(m.doneAt)) : 'done') + ')</span>' : '') + '</span></li>';
      }).join('') + '</ul>' : '<p class="muted">No milestones yet.</p>';
      h += '<form data-form="addms" data-id="' + e(g.id) + '" class="actions" style="align-items:flex-end"><div style="flex:1;min-width:180px"><label class="small" for="f-ms">Add a milestone</label><input id="f-ms" name="text" type="text"></div><button class="btn sm" type="submit">Add</button></form></div>';
    }

    h += '<div class="panel"><h2>Progress History</h2><div>';
    h += '<div class="hist"><span><b>' + e(fmtDate(g.createdAt)) + '</b> <span class="muted">Started' + (g.type === 'numeric' ? ' at ' + e(withUnit(g.start, g.unit)) : '') + '</span></span><b>0%</b></div>';
    g.checkins.forEach(function (c) {
      h += '<div class="hist"><span><b>' + e(fmtDate(c.at)) + '</b> <span class="muted">' + (g.type === 'numeric' && c.value !== null ? e(withUnit(c.value, g.unit)) : c.milestonesCompleted.length ? c.milestonesCompleted.length + ' milestone(s) done' : 'Note only') +
        '</span></span><b>' + pctLabel(c.pct) + '%</b><div class="bar"><span style="width:' + c.pct.toFixed(1) + '%"></span></div></div>';
    });
    h += '</div></div>';

    h += '<div class="panel"><h2>Check-Ins</h2>';
    if (!g.checkins.length) h += '<p class="muted">No check-ins yet.</p>';
    g.checkins.slice().reverse().forEach(function (c) {
      h += '<div class="entry"><div class="when">' + e(fmtDateTime(c.at)) + ' · ' + pctLabel(c.pct) + '%' + (g.type === 'numeric' && c.value !== null ? ' · ' + e(withUnit(c.value, g.unit)) : '') + '</div>';
      if (c.milestonesCompleted.length) h += '<h4>Milestones completed</h4><p class="text">' + c.milestonesCompleted.map(function (t) { return '✓ ' + e(t); }).join('\n') + '</p>';
      if (c.progress) h += '<h4>Progress</h4><p class="text">' + e(c.progress) + '</p>';
      if (c.accomplished) h += '<h4>Accomplished</h4><p class="text">' + e(c.accomplished) + '</p>';
      if (c.obstacles) h += '<h4>Obstacles</h4><p class="text">' + e(c.obstacles) + '</p>';
      if (c.next) h += '<h4>Next action</h4><p class="text">' + e(c.next) + '</p>';
      h += '</div>';
    });
    h += '</div>';

    var obs = g.checkins.filter(function (c) { return c.obstacles; });
    h += '<div class="panel"><h2>Notes &amp; Obstacles</h2>' + (obs.length ? obs.map(function (c) {
      return '<p class="text"><b>' + e(fmtDate(c.at)) + ':</b> ' + e(c.obstacles) + '</p>';
    }).join('') : '<p class="muted">No obstacles recorded.</p>') + '</div>';

    h += '<div class="panel"><button class="btn danger" data-act="delete" data-id="' + e(g.id) + '">Delete Goal…</button></div>';
    return h;
  }

  function viewReview() {
    var active = state.goals.filter(function (g) { return g.status === 'active'; });
    var revs = state.reviews.slice().sort(function (a, b) { return new Date(b.at) - new Date(a.at); });
    var h = '<h1>Weekly Review</h1>';
    h += '<p class="muted">' + (revs.length ? 'Last review: ' + esc(fmtDate(revs[0].at)) + ' (' + daysAgo(revs[0].at) + ').' : 'No reviews yet.') + '</p>';
    if (active.length) {
      h += '<div class="panel"><h2>Where my goals stand</h2>' + active.map(function (g) {
        return '<div class="hist"><span><a href="#/goal/' + esc(g.id) + '">' + esc(g.title) + '</a> ' + badge(statusOf(g)) + '</span><b>' + pctLabel(goalPct(g)) + '%</b><div class="bar"><span style="width:' + goalPct(g).toFixed(1) + '%"></span></div></div>';
      }).join('') + '</div>';
    }
    h += '<form data-form="review" novalidate>' +
      field('Am I making progress toward my goals?', 'progress', { type: 'textarea' }) +
      field('What needs to change?', 'change', { type: 'textarea' }) +
      field('What are my priorities for next week?', 'priorities', { type: 'textarea' }) +
      '<button class="btn primary" type="submit">Save Weekly Review</button></form>';
    h += '<section class="group"><h2>Previous Reviews</h2>';
    h += revs.length ? revs.map(function (r) {
      return '<details class="panel"><summary><b>' + esc(fmtDateTime(r.at)) + '</b></summary>' +
        (r.progress ? '<div class="entry"><h4>Making progress?</h4><p class="text">' + esc(r.progress) + '</p></div>' : '') +
        (r.change ? '<div class="entry"><h4>What needs to change</h4><p class="text">' + esc(r.change) + '</p></div>' : '') +
        (r.priorities ? '<div class="entry"><h4>Priorities for next week</h4><p class="text">' + esc(r.priorities) + '</p></div>' : '') + '</details>';
    }).join('') : '<p class="muted">Saved reviews will appear here.</p>';
    return h + '</section>';
  }
  function submitReview(f) {
    var fd = new FormData(f);
    var tx = function (n) { return (fd.get(n) || '').toString().trim(); };
    var r = { id: uid(), at: new Date().toISOString(), progress: tx('progress'), change: tx('change'), priorities: tx('priorities') };
    if (!r.progress && !r.change && !r.priorities) { showErrors(f, ['Answer at least one question before saving.']); return; }
    state.reviews.push(r);
    if (persist()) toast('Weekly review saved.');
    render();
  }

  function viewBackup() {
    return '<h1>Backup</h1><div class="panel"><h2>Your data stays on this device</h2>' +
      '<p>Goals are saved in this browser’s local storage. Nothing is sent anywhere. Clearing browser data or switching devices removes them, so export a backup now and then.</p>' +
      '<p class="muted small">Currently saved: ' + state.goals.length + ' goal(s), ' + state.reviews.length + ' weekly review(s).</p>' +
      '<div class="actions"><button class="btn primary" data-act="export">Export Backup (JSON)</button></div></div>' +
      '<div class="panel"><h2>Restore from backup</h2><p>Importing replaces everything currently saved. You will be asked to confirm.</p>' +
      '<div id="import-msg"></div><label class="btn" for="import-file" style="cursor:pointer">Choose Backup File…</label>' +
      '<input id="import-file" type="file" accept=".json,application/json" style="position:absolute;left:-9999px" aria-label="Choose backup file"></div>';
  }
  function exportData() {
    var json = JSON.stringify(exportObject(), null, 2), name = 'smart-goals-backup-' + todayStr() + '.json';
    var cap = window.Capacitor;
    if (cap && cap.isNativePlatform && cap.isNativePlatform() && cap.Plugins && cap.Plugins.Filesystem && cap.Plugins.Share) {
      // iOS app: write the file, then open the share sheet (Save to Files, AirDrop, etc.)
      cap.Plugins.Filesystem.writeFile({ path: name, data: json, directory: 'CACHE', encoding: 'utf8' })
        .then(function (r) { return cap.Plugins.Share.share({ title: 'SMART Goals backup', url: r.uri }); })
        .catch(function (err) { if (!/cancel/i.test(String(err && err.message))) toast('Could not export the backup.', true); });
      return;
    }
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast('Backup downloaded.');
  }
  function importFile(file) {
    var msg = document.getElementById('import-msg');
    var fail = function (t) { msg.innerHTML = '<div class="error" role="alert">' + esc(t) + '</div>'; };
    msg.innerHTML = '';
    var reader = new FileReader();
    reader.onerror = function () { fail('Could not read that file.'); };
    reader.onload = function () {
      var parsed;
      try { parsed = JSON.parse(reader.result); } catch (e) { fail('That file is not valid JSON.'); return; }
      var v = validateData(parsed);
      if (!v.ok) { fail(v.error + ' Nothing was changed.'); return; }
      ask({
        title: 'Replace your data?',
        body: 'This will overwrite what is saved now (' + state.goals.length + ' goals, ' + state.reviews.length + ' reviews) with the backup (' + v.data.goals.length + ' goals, ' + v.data.reviews.length + ' reviews). This cannot be undone. Export a backup first if you are unsure.',
        ok: 'Replace My Data', danger: true
      }).then(function (yes) {
        if (!yes) return;
        state = v.data; loadError = '';
        if (persist()) toast('Backup restored.');
        render();
      });
    };
    reader.readAsText(file);
  }

  function notFound() { return '<h1>Not found</h1><p>That goal does not exist.</p><a class="btn" href="#/">Back to goals</a>'; }

  /* ---------- routing + events ---------- */
  function render() {
    var p = location.hash.replace(/^#\/?/, '').split('/'), name = p[0] || 'home', id = p[1] || '', html, nav = 'home';
    switch (name) {
      case 'new': html = viewNew(); break;
      case 'goal': html = viewGoal(id); break;
      case 'checkin': html = viewCheckin(id); break;
      case 'review': html = viewReview(); nav = 'review'; break;
      case 'backup': html = viewBackup(); nav = 'backup'; break;
      default: html = viewHome();
    }
    app.innerHTML = html;
    Array.prototype.forEach.call(document.querySelectorAll('[data-nav]'), function (a) {
      if (a.getAttribute('data-nav') === nav) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }
  window.addEventListener('hashchange', function () { render(); window.scrollTo(0, 0); });

  app.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, kind = f.getAttribute('data-form');
    if (kind === 'new') submitNew(f);
    else if (kind === 'checkin') submitCheckin(f);
    else if (kind === 'review') submitReview(f);
    else if (kind === 'addms') {
      var g = findGoal(f.getAttribute('data-id')), t = (new FormData(f).get('text') || '').toString().trim();
      if (g && t) { g.milestones.push({ id: uid(), text: t, done: false, doneAt: null }); persist(); render(); }
    }
  });
  app.addEventListener('change', function (e) {
    if (e.target.name === 'type') {
      var ms = e.target.value === 'milestone';
      document.getElementById('numeric-fields').hidden = ms;
      document.getElementById('milestone-fields').hidden = !ms;
    }
    if (e.target.id === 'import-file' && e.target.files[0]) { importFile(e.target.files[0]); e.target.value = ''; }
  });
  app.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t) return;
    var act = t.getAttribute('data-act'), g = findGoal(t.getAttribute('data-id'));
    if (act === 'export') { exportData(); return; }
    if (!g) return;
    if (act === 'complete') { g.status = 'completed'; g.completedAt = new Date().toISOString(); persist(); toast('Goal completed. Well done.'); render(); }
    else if (act === 'archive') { g.status = 'archived'; persist(); toast('Goal archived.'); render(); }
    else if (act === 'restore') { g.status = 'active'; g.completedAt = null; persist(); toast('Goal moved to Active.'); render(); }
    else if (act === 'delete') {
      ask({
        title: 'Delete this goal?',
        body: '“' + g.title + '” and its ' + g.checkins.length + ' check-in(s) will be permanently deleted. This cannot be undone. Archiving keeps the history instead.',
        ok: 'Delete Permanently', danger: true
      }).then(function (yes) {
        if (!yes) return;
        state.goals = state.goals.filter(function (x) { return x.id !== g.id; });
        persist(); toast('Goal deleted.'); location.hash = '#/';
      });
    }
  });

  window.SGT = { numProgress: numProgress, goalPct: goalPct, validateData: validateData };
  load();
  render();
})();
