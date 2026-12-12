/*!
 * 低压电工考证互动课程 — 应用引擎（SPEC v1 §3 / §5 / §9）
 * 职责：注册 API、hash 路由、12 类 block 渲染、练习/考试引擎、进度/错题/搜索/主题/抽屉/动效。
 * 纯原生 JS，零依赖零外链；加载时立即定义注册函数，DOMContentLoaded 后初始化。
 */
(function () {
  'use strict';
  if (window.__DG_APP_BOOTED__) return;
  window.__DG_APP_BOOTED__ = true;

  /* ============================================================
   * §5.1 注册 API —— 必须在 app.js 脚本加载时立即可用
   * ============================================================ */
  var DG = window.DG || (window.DG = {});
  DG.chapters = DG.chapters || [];
  DG.questions = DG.questions || [];
  DG.demos = DG.demos || {};
  window.DG = DG;

  window.registerChapter = function (chapter) {
    if (!chapter || typeof chapter !== 'object' || !chapter.id) return;
    DG.chapters.push(chapter);
  };
  window.registerQuestions = function (list) {
    if (!Array.isArray(list)) return;
    for (var i = 0; i < list.length; i++) {
      var q = list[i];
      if (q && q.id) DG.questions.push(q);
    }
  };
  window.registerDemo = function (id, def) {
    if (!id || !def || typeof def.mount !== 'function') return;
    DG.demos[id] = def;
  };

  /* ============================================================
   * 常量与运行状态
   * ============================================================ */
  var STORE_KEY = 'dg.v1';
  var PARTS = ['基础篇', '安全篇', '设备技能篇', '考试篇'];
  var LETTERS = ['A', 'B', 'C', 'D'];
  var EXAM_SPEC = { judges: 60, singles: 40, minutes: 90, pass: 80, target: 100 };
  var DEFAULT_STORE = { v: 1, completed: {}, wrong: {}, history: [], lastChapter: '', theme: 'auto' };

  var store = null;
  var chapters = [];                 /* 按 num 升序 */
  var qmap = Object.create(null);    /* qid -> question */
  var searchIndexCache = null;
  var pageCleanups = [];
  var currentRoute = { name: 'home' };
  var pendingAnchor = '';
  var revealObserver = null;
  var examTimer = null;
  var toastSeq = 0;
  var hasRendered = false;
  var reducedMotionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  /* ============================================================
   * 通用工具
   * ============================================================ */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function escAttr(s) { return esc(s); }

  /* 受限内联 HTML：仅允许 <b> <i> <sub> <sup> <code> <br> <span class>（SPEC §5.3） */
  var INLINE_TAGS = { b: 1, i: 1, sub: 1, sup: 1, code: 1, br: 1, span: 1 };
  function inlineHtml(input) {
    var s = String(input == null ? '' : input);
    var out = '';
    var last = 0;
    var re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/g;
    var m;
    while ((m = re.exec(s))) {
      out += escapeText(s.slice(last, m.index));
      var closing = m[1] === '/';
      var name = m[2].toLowerCase();
      var attrs = m[3] || '';
      if (INLINE_TAGS[name]) {
        if (name === 'br') {
          if (!closing) out += '<br>';
        } else if (name === 'span' && !closing) {
          var cm = /class\s*=\s*"([^"]*)"/.exec(attrs) || /class\s*=\s*'([^']*)'/.exec(attrs);
          var cls = cm ? cm[1].replace(/[^a-zA-Z0-9 _-]/g, '').trim() : '';
          out += '<span' + (cls ? ' class="' + cls + '"' : '') + '>';
        } else {
          out += '<' + (closing ? '/' : '') + name + '>';
        }
      } else {
        out += escapeText(m[0]);
      }
      last = re.lastIndex;
    }
    out += escapeText(s.slice(last));
    return out;
  }
  function escapeText(seg) {
    return String(seg).replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function stripTags(html) {
    return String(html == null ? '' : html)
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/(p|li|h[1-6]|tr|div|section|figure|blockquote)>/gi, ' ')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&');
  }
  function textLen(html) { return stripTags(html).replace(/\s+/g, '').length; }
  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function pad2(n) { n = Number(n) || 0; return n < 10 ? '0' + n : String(n); }
  function pad(n) { n = Number(n) || 0; return n < 10 ? '0' + n : String(n); }
  function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }
  function prefersReduced() { return !!(reducedMotionQuery && reducedMotionQuery.matches); }
  function findChapter(id) {
    for (var i = 0; i < chapters.length; i++) if (chapters[i].id === id) return chapters[i];
    return null;
  }
  function chapterIndex(id) {
    for (var i = 0; i < chapters.length; i++) if (chapters[i].id === id) return i;
    return -1;
  }
  function fmtDate(ts) {
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function fmtDuration(sec) {
    sec = Math.max(0, Math.round(sec));
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    if (m >= 60) return Math.floor(m / 60) + ' 小时 ' + (m % 60) + ' 分';
    return m + ' 分 ' + pad(s) + ' 秒';
  }
  function icon(name, cls) {
    var paths = {
      bolt: '<path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z"/>',
      menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
      close: '<path d="M6 6l12 12M18 6L6 18"/>',
      search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
      sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/>',
      moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
      contrast: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none"/>',
      exam: '<path d="M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="m9 12 2 2 4-4"/>',
      wrong: '<path d="M12 3 2.5 20h19L12 3z"/><path d="M12 9v4M12 16.5v.5"/>',
      mnemonic: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
      home: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/>',
      arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
      arrowLeft: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
      arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
      check: '<path d="m4 12 5 5L20 6"/>',
      clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
      play: '<path d="M7 4l13 8-13 8V4z"/>',
      printer: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
      target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>',
      list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
      book: '<path d="M4 4h7a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4z"/><path d="M20 4h-7a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h7z"/>',
      refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/>',
      flag: '<path d="M4 21V4h11l-1.5 4H20l-1.5 4H20l-2 4H4"/>',
      chevron: '<path d="m9 6 6 6-6 6"/>',
      shield: '<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3z"/>',
      info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'
    };
    return '<svg class="icon' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (paths[name] || '') + '</svg>';
  }
  var STAR_SVG = '<svg class="icon icon-star" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 18.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z" fill="currentColor" stroke="none"/></svg>';
  function weightStars(n) {
    n = clamp(Number(n) || 0, 0, 3);
    var s = '';
    for (var i = 0; i < 3; i++) s += '<span class="star' + (i < n ? ' on' : '') + '">' + STAR_SVG + '</span>';
    return '<span class="weight-stars" title="考试重要度 ' + n + '/3" aria-label="考试重要度 ' + n + ' / 3">' + s + '</span>';
  }

  /* ============================================================
   * 持久化（localStorage 键 dg.v1）
   * ============================================================ */
  /* localStorage 里可能是"合法 JSON 但语义损坏"的数据（null 元素、字符串、
     结构错误的映射值）。这里统一规范化：结构错误的条目/值直接丢弃，其余字段
     清洗为安全类型；正常数据经清洗后保持原值不变。 */
  function isStoreObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function toStoreNumber(v) { var n = Number(v); return isFinite(n) ? n : null; }
  function sanitizeHistory(raw) {
    if (!Array.isArray(raw)) return [];
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var rec = raw[i];
      if (!isStoreObject(rec)) continue;              /* null / 数组 / 原始值 */
      var at = toStoreNumber(rec.at);
      var score = toStoreNumber(rec.score);
      if (at === null || score === null) continue;    /* 缺必要字段的条目无法展示 */
      var correct = toStoreNumber(rec.correct);
      var total = toStoreNumber(rec.total);
      var durationSec = toStoreNumber(rec.durationSec);
      rec.at = at;
      rec.score = score;
      rec.correct = correct === null ? 0 : correct;
      rec.total = total === null ? 0 : total;
      rec.durationSec = durationSec === null ? 0 : durationSec;
      rec.pass = !!rec.pass;
      rec.auto = !!rec.auto;
      rec.wrongIds = Array.isArray(rec.wrongIds) ? rec.wrongIds.filter(function (id) { return typeof id === 'string'; }) : [];
      out.push(rec);
    }
    return out;
  }
  function sanitizeCompleted(raw) {
    var out = {};
    if (!isStoreObject(raw)) return out;
    for (var k in raw) {
      if (!Object.prototype.hasOwnProperty.call(raw, k)) continue;
      /* 完成标记写入的是时间戳；非数字（如字符串 "x"）视为损坏并丢弃 */
      if (typeof raw[k] !== 'number' || !isFinite(raw[k]) || raw[k] <= 0) continue;
      out[k] = raw[k];
    }
    return out;
  }
  function sanitizeWrong(raw) {
    var out = {};
    if (!isStoreObject(raw)) return out;
    for (var k in raw) {
      if (!Object.prototype.hasOwnProperty.call(raw, k)) continue;
      var rec = raw[k];
      if (!isStoreObject(rec)) continue;              /* 非法值丢弃 */
      var n = toStoreNumber(rec.n);
      var at = toStoreNumber(rec.at);
      out[k] = { n: n === null ? 1 : Math.max(1, Math.floor(n)), at: at === null || at < 0 ? 0 : at };
    }
    return out;
  }
  function loadStore() {
    var data = null;
    try {
      var raw = window.localStorage ? window.localStorage.getItem(STORE_KEY) : null;
      if (raw) data = JSON.parse(raw);
    } catch (e) { data = null; }
    store = Object.assign({}, DEFAULT_STORE, isStoreObject(data) ? data : {});
    store.completed = sanitizeCompleted(store.completed);
    store.wrong = sanitizeWrong(store.wrong);
    store.history = sanitizeHistory(store.history);
    if (['auto', 'light', 'dark'].indexOf(store.theme) < 0) store.theme = 'auto';
    if (typeof store.lastChapter !== 'string') store.lastChapter = '';
  }
  function saveStore() {
    try {
      store.v = 1;
      if (window.localStorage) window.localStorage.setItem(STORE_KEY, JSON.stringify(store));
    } catch (e) { /* 隐私模式等场景静默降级 */ }
  }
  function completedCount() {
    var n = 0;
    for (var i = 0; i < chapters.length; i++) if (store.completed[chapters[i].id]) n++;
    return n;
  }
  function isCompleted(id) { return !!(store.completed && store.completed[id]); }
  function toggleCompleted(id) {
    var ch = findChapter(id);
    if (!ch) return false;
    if (store.completed[id]) { delete store.completed[id]; saveStore(); showToast('已取消「第 ' + ch.num + ' 章」的完成标记'); return false; }
    store.completed[id] = Date.now();
    saveStore();
    showToast('已完成「第 ' + ch.num + ' 章 ' + ch.title + '」', 'ok');
    return true;
  }
  function addWrong(qid, delta) {
    if (!qid) return;
    var w = store.wrong[qid] || { n: 0, at: 0 };
    w.n = Math.max(1, (Number(w.n) || 0) + (delta || 1));
    w.at = Date.now();
    store.wrong[qid] = w;
    saveStore();
  }
  function removeWrong(qid) {
    if (store.wrong[qid]) { delete store.wrong[qid]; saveStore(); }
  }
  function wrongCount(qid) { return store.wrong[qid] ? Number(store.wrong[qid].n) || 1 : 0; }
  function wrongTotal() { return Object.keys(store.wrong).length; }
  function addHistory(rec) {
    store.history.unshift(rec);
    if (store.history.length > 10) store.history = store.history.slice(0, 10);
    saveStore();
  }

  /* ============================================================
   * 主题（默认跟随系统，持久化）
   * ============================================================ */
  function resolvedTheme() {
    if (store.theme === 'light' || store.theme === 'dark') return store.theme;
    return reducedMotionQuery && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  function systemPrefersDark() {
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function applyTheme() {
    var t = store.theme === 'auto' ? (systemPrefersDark() ? 'dark' : 'light') : store.theme;
    var root = document.documentElement;
    root.setAttribute('data-theme', t);
    root.style.colorScheme = t;
    updateThemeUI();
  }
  function themeNext() {
    var current = store.theme === 'auto' ? (systemPrefersDark() ? 'dark' : 'light') : store.theme;
    store.theme = current === 'dark' ? 'light' : 'dark';
    saveStore();
    applyTheme();
    showToast('主题：' + (store.theme === 'dark' ? '深色' : '浅色'));
  }
  function themeIcon() {
    if (store.theme === 'auto') return icon('contrast');
    return store.theme === 'dark' ? icon('moon') : icon('sun');
  }
  function themeLabel() {
    if (store.theme === 'auto') return '主题：跟随系统';
    return store.theme === 'dark' ? '主题：深色' : '主题：浅色';
  }
  function updateThemeUI() {
    var btn = document.querySelector('.theme-btn');
    if (!btn) return;
    btn.innerHTML = themeIcon() + '<span class="sr-only" id="theme-label">' + esc(themeLabel()) + '</span>';
    btn.setAttribute('aria-label', themeLabel() + '（点击切换）');
    btn.setAttribute('title', themeLabel() + '（点击切换）');
  }

  /* ============================================================
   * 路由（#/、#/chapter/ch01、#/exam、#/wrong、#/mnemonics、#/search?q=…）
   * ============================================================ */
  function parseRoute() {
    var h = window.location.hash || '';
    if (!h || h === '#' || h === '#/') return { name: 'home' };
    if (h.indexOf('#/') !== 0) return { name: 'unknown' };
    var rest = h.slice(2);
    var qi = rest.indexOf('?');
    var qs = '';
    if (qi >= 0) { qs = rest.slice(qi + 1); rest = rest.slice(0, qi); }
    var segs = rest.split('/').filter(Boolean);
    if (!segs.length) {
      if (/^q=/.test(qs)) return { name: 'search', q: new URLSearchParams(qs).get('q') || '' };
      return { name: 'home' };
    }
    if (segs[0] === 'chapter') return segs[1] && findChapter(segs[1]) ? { name: 'chapter', chapterId: segs[1] } : { name: 'unknown' };
    if (segs[0] === 'exam' && segs.length === 1) return { name: 'exam' };
    if (segs[0] === 'wrong' && segs.length === 1) return { name: 'wrong' };
    if (segs[0] === 'mnemonics' && segs.length === 1) return { name: 'mnemonics' };
    if (segs[0] === 'search' && segs.length === 1) return { name: 'search', q: new URLSearchParams(qs).get('q') || '' };
    return { name: 'unknown' };
  }
  function resolveRoute() {
    var route = parseRoute();
    if (route.name === 'unknown') {
      try { history.replaceState(null, '', '#/'); } catch (e) { /* ignore */ }
      route = { name: 'home' };
    }
    return route;
  }
  function goto(hash) {
    if ((window.location.hash || '') === hash) renderApp({ scroll: 'top' });
    else window.location.hash = hash;
  }
  function navigateChapter(chapterId, anchor) {
    var target = '#/chapter/' + chapterId;
    pendingAnchor = anchor || '';
    if ((window.location.hash || '') === target) {
      if (pendingAnchor) scrollToAnchor(pendingAnchor);
      else window.scrollTo(0, 0);
    } else {
      window.location.hash = target;
    }
  }
  function scrollToAnchor(id) {
    if (!id) return;
    pendingAnchor = '';
    var el = document.getElementById(id);
    if (!el) return;
    try {
      el.scrollIntoView({ behavior: prefersReduced() ? 'auto' : 'smooth', block: 'start' });
    } catch (e) { el.scrollIntoView(); }
    var focusable = el.querySelector('h2, h3') || el;
    if (focusable && focusable.focus) {
      if (!focusable.hasAttribute('tabindex')) focusable.setAttribute('tabindex', '-1');
      try { focusable.focus({ preventScroll: true }); } catch (e2) { focusable.focus(); }
    }
  }

  /* ============================================================
   * 页面生命周期与渲染管线
   * ============================================================ */
  function addCleanup(fn) { if (typeof fn === 'function') pageCleanups.push(fn); }
  function cleanupPage() {
    while (pageCleanups.length) {
      var fn = pageCleanups.pop();
      try { fn(); } catch (e) { /* ignore */ }
    }
    if (revealObserver) { revealObserver.disconnect(); revealObserver = null; }
    if (examTimer) { clearInterval(examTimer); examTimer = null; }
  }
  function mainEl() { return document.getElementById('main'); }

  function renderApp(options) {
    options = options || {};
    cleanupPage();
    var route = resolveRoute();
    currentRoute = route;
    var activeChapterId = route.name === 'chapter' ? route.chapterId : null;
    renderShell(route, activeChapterId);
    var main = mainEl();
    if (!main) return;
    var html;
    switch (route.name) {
      case 'chapter': html = pageChapter(route.chapterId); break;
      case 'exam': html = pageExam(); break;
      case 'wrong': html = pageWrong(); break;
      case 'mnemonics': html = pageMnemonics(); break;
      case 'search': html = pageSearch(route.q); break;
      default: html = pageHome(); break;
    }
    main.innerHTML = html;
    if (route.name === 'chapter') {
      store.lastChapter = route.chapterId;
      saveStore();
    }
    document.title = pageTitle(route);
    mountPage(route, options);
    if (options.scroll !== 'none') {
      if (pendingAnchor && route.name === 'chapter') {
        scrollToAnchor(pendingAnchor);
      } else {
        window.scrollTo(0, 0);
        pendingAnchor = '';
      }
    }
    if (options.focus !== false) {
      try { main.focus({ preventScroll: true }); } catch (e) { try { main.focus(); } catch (e2) { /* ignore */ } }
    }
    closeDrawer();
    syncScrollUI();
    hasRendered = true;
  }

  function pageTitle(route) {
    var base = '低压电工考证互动课程';
    if (route.name === 'chapter') {
      var ch = findChapter(route.chapterId);
      return ch ? '第 ' + ch.num + ' 章 ' + ch.title + ' · ' + base : base;
    }
    if (route.name === 'exam') return '模拟考试 · ' + base;
    if (route.name === 'wrong') return '错题本 · ' + base;
    if (route.name === 'mnemonics') return '口诀速记 · ' + base;
    if (route.name === 'search') return (route.q ? '搜索「' + route.q + '」 · ' : '搜索 · ') + base;
    return base;
  }

  function renderShell(route, activeChapterId) {
    var sidebar = document.getElementById('sidebar');
    var topbar = document.getElementById('topbar');
    var footer = document.getElementById('footer');
    if (sidebar) sidebar.innerHTML = sidebarHTML(activeChapterId);
    if (topbar) topbar.innerHTML = topbarHTML(route);
    if (footer) footer.innerHTML = footerHTML();
    document.body.classList.toggle('is-chapter', route.name === 'chapter');
    document.body.classList.toggle('is-exam-running', route.name === 'exam' && exam.phase === 'running');
  }

  function sidebarHTML(activeChapterId) {
    var done = completedCount();
    var total = chapters.length || 17;
    var pct = total ? Math.round((done / total) * 100) : 0;
    var groups = '';
    for (var p = 0; p < PARTS.length; p++) {
      var part = PARTS[p];
      var list = chapters.filter(function (c) { return c.part === part; });
      if (!list.length) continue;
      var partDone = list.filter(function (c) { return isCompleted(c.id); }).length;
      groups += '<div class="nav-group">' +
        '<div class="nav-group-title"><span>' + esc(part) + '</span><span class="nav-group-count">' + partDone + '/' + list.length + '</span></div>' +
        '<ul class="nav-list">' + list.map(function (ch) {
          var isDone = isCompleted(ch.id);
          var active = ch.id === activeChapterId;
          return '<li><a class="nav-chapter' + (active ? ' active' : '') + '" href="#/chapter/' + ch.id + '"' + (active ? ' aria-current="page"' : '') + '>' +
            '<span class="nav-dot' + (isDone ? ' done' : '') + '" aria-hidden="true">' + (isDone ? icon('check') : '') + '</span>' +
            '<span class="nav-num">' + pad2(ch.num) + '</span>' +
            '<span class="nav-title">' + esc(ch.title) + '</span>' +
            (ch.minutes ? '<span class="nav-min">' + esc(ch.minutes) + '′</span>' : '') +
            '</a></li>';
        }).join('') + '</ul></div>';
    }
    return '<div class="sidebar-inner">' +
      '<a class="sidebar-brand" href="#/" aria-label="返回首页">' + icon('bolt') + '<span>低压电工课程</span></a>' +
      '<div class="sidebar-progress"><div class="sidebar-progress-head"><span>总进度</span><b>' + done + ' / ' + total + '</b></div>' +
      '<div class="progress-bar" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100" aria-label="课程总进度"><span style="width:' + pct + '%"></span></div></div>' +
      '<nav class="sidebar-nav" aria-label="课程目录">' + groups + '</nav>' +
      '<div class="sidebar-foot">' +
      '<a href="#/mnemonics">' + icon('mnemonic') + '<span>口诀速记</span></a>' +
      '<a href="#/wrong">' + icon('wrong') + '<span>错题本</span>' + (wrongTotal() ? '<b class="nav-badge">' + wrongTotal() + '</b>' : '') + '</a>' +
      '</div></div>';
  }

  function topbarHTML(route) {
    var q = route.name === 'search' ? route.q : '';
    return '<div class="topbar-inner">' +
      '<button class="icon-btn menu-btn" type="button" data-action="toggle-nav" aria-label="打开课程目录" aria-expanded="false" aria-controls="sidebar">' + icon('menu') + '</button>' +
      '<a class="topbar-brand" href="#/">' + icon('bolt') + '<span>低压电工考证</span></a>' +
      '<form class="topbar-search" data-form="search" role="search">' +
      icon('search') +
      '<input id="global-search" type="search" name="q" autocomplete="off" placeholder="搜索章节 / 小节 / 正文 / 考点…" aria-label="站内搜索" value="' + escAttr(q) + '">' +
      '</form>' +
      '<div class="topbar-actions">' +
      '<a class="icon-btn exam-btn" href="#/exam" aria-label="模拟考试" title="模拟考试">' + icon('exam') + '<span class="btn-text">模拟考</span></a>' +
      '<button class="icon-btn theme-btn" type="button" data-action="theme" aria-label="切换主题" title="切换主题">' + themeIcon() + '</button>' +
      '</div></div>';
  }

  function footerHTML() {
    return '<div class="footer-inner">' +
      '<p>本站为低压电工作业（特种作业操作证）考证自学辅助资料，依据公开培训大纲整理，不替代官方教材与培训机构课程。</p>' +
      '<p>考试题型、分值、时长以当地考试机构通知为准；电工作业具有危险性，实际操作须遵守安全规程并在具备资质与监护的条件下进行。</p>' +
      '<p class="footer-meta">纯静态 · 零依赖 · 学习记录仅保存在本机浏览器（localStorage）</p></div>';
  }

  /* ============================================================
   * 滚动相关：阅读进度条、返回顶部、章末提示
   * ============================================================ */
  function syncScrollUI() {
    var y = window.pageYOffset || document.documentElement.scrollTop || 0;
    var top = document.getElementById('back-top');
    if (top) top.classList.toggle('show', y > 600);
    var bar = document.getElementById('read-progress');
    var fill = bar ? bar.querySelector('span') : null;
    if (!bar || !fill) return;
    if (currentRoute.name !== 'chapter') { bar.classList.remove('show'); fill.style.width = '0%'; return; }
    var article = document.querySelector('.chapter-article');
    if (!article) { bar.classList.remove('show'); return; }
    var rect = article.getBoundingClientRect();
    var absTop = rect.top + y;
    var height = Math.max(1, rect.height - window.innerHeight * 0.55);
    var pct = clamp(((y - absTop + window.innerHeight * 0.4) / height) * 100, 0, 100);
    bar.classList.add('show');
    fill.style.width = pct.toFixed(1) + '%';
    var hint = document.getElementById('read-hint');
    if (hint) {
      var chId = hint.getAttribute('data-chapter');
      var atEnd = (y + window.innerHeight) >= (document.body.scrollHeight - 160);
      hint.classList.toggle('show', atEnd && !isCompleted(chId));
    }
  }

  /* ============================================================
   * toast / 确认弹窗
   * ============================================================ */
  function showToast(message, type) {
    var root = document.getElementById('toast-root');
    if (!root) return;
    var el = document.createElement('div');
    el.className = 'toast' + (type ? ' toast-' + type : '');
    el.setAttribute('role', 'status');
    el.innerHTML = '<span class="toast-ic">' + icon(type === 'ok' ? 'check' : type === 'warn' ? 'wrong' : 'info') + '</span><span class="toast-msg">' + esc(message) + '</span>';
    root.appendChild(el);
    var id = ++toastSeq;
    el.setAttribute('data-toast-id', String(id));
    window.setTimeout(function () { el.classList.add('in'); }, 10);
    var ttl = window.setTimeout(function () {
      el.classList.remove('in');
      window.setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 260);
    }, 2800);
    addCleanup(function () { clearTimeout(ttl); if (el.parentNode) el.parentNode.removeChild(el); });
  }

  var modalEl = null;
  function showConfirm(opts) {
    closeModal();
    var overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">' +
      '<h2 id="modal-title">' + esc(opts.title || '请确认') + '</h2>' +
      '<div class="modal-body">' + (opts.body || '') + '</div>' +
      '<div class="modal-actions">' +
      '<button class="btn btn-ghost" type="button" data-modal="cancel">' + esc(opts.cancelText || '取消') + '</button>' +
      '<button class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" type="button" data-modal="ok">' + esc(opts.confirmText || '确定') + '</button>' +
      '</div></div>';
    document.body.appendChild(overlay);
    modalEl = overlay;
    var okBtn = overlay.querySelector('[data-modal="ok"]');
    var cancelBtn = overlay.querySelector('[data-modal="cancel"]');
    function done(ok) {
      closeModal();
      if (ok && typeof opts.onConfirm === 'function') opts.onConfirm();
    }
    okBtn.addEventListener('click', function () { done(true); });
    cancelBtn.addEventListener('click', function () { done(false); });
    overlay.addEventListener('click', function (e) { if (e.target === overlay) done(false); });
    window.setTimeout(function () { if (okBtn) okBtn.focus(); }, 20);
    addCleanup(closeModal);
    return overlay;
  }
  function closeModal() {
    if (modalEl && modalEl.parentNode) modalEl.parentNode.removeChild(modalEl);
    modalEl = null;
  }
  function modalKeydown(e) {
    if (!modalEl) return;
    if (e.key === 'Escape') { e.preventDefault(); closeModal(); return; }
    if (e.key === 'Tab') {
      var f = modalEl.querySelectorAll('button, [href], input, select, textarea');
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }

  /* ============================================================
   * 移动端抽屉
   * ============================================================ */
  function isDrawerMode() { return window.matchMedia && window.matchMedia('(max-width: 1024px)').matches; }
  function openDrawer() {
    document.body.classList.add('nav-open');
    var scrim = document.getElementById('scrim');
    if (scrim) scrim.hidden = false;
    var btn = document.querySelector('.menu-btn');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    var sidebar = document.getElementById('sidebar');
    if (sidebar) {
      var first = sidebar.querySelector('a, button');
      if (first) window.setTimeout(function () { first.focus(); }, 30);
    }
  }
  function closeDrawer() {
    document.body.classList.remove('nav-open');
    var scrim = document.getElementById('scrim');
    if (scrim) scrim.hidden = true;
    var btn = document.querySelector('.menu-btn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }
  function toggleDrawer() {
    if (document.body.classList.contains('nav-open')) closeDrawer();
    else openDrawer();
  }

  /* ============================================================
   * 12 类 block 渲染器（SPEC §5.3）
   * ============================================================ */
  function renderBlocks(blocks) {
    if (!Array.isArray(blocks)) return '';
    var out = '';
    for (var i = 0; i < blocks.length; i++) out += renderBlock(blocks[i]);
    return out;
  }

  function renderBlock(b) {
    if (!b || !b.t) return '';
    switch (b.t) {
      case 'p':
        return '<p>' + inlineHtml(b.html) + '</p>';
      case 'h3':
        return '<h3 class="blk-h3">' + esc(b.text) + '</h3>';
      case 'list': {
        var tag = b.ordered ? 'ol' : 'ul';
        var items = Array.isArray(b.items) ? b.items : [];
        return '<' + tag + ' class="blk-list">' + items.map(function (it) { return '<li>' + inlineHtml(it) + '</li>'; }).join('') + '</' + tag + '>';
      }
      case 'table': {
        var head = Array.isArray(b.head) ? b.head : [];
        var rows = Array.isArray(b.rows) ? b.rows : [];
        var thead = head.length ? '<thead><tr>' + head.map(function (h) { return '<th scope="col">' + inlineHtml(h) + '</th>'; }).join('') + '</tr></thead>' : '';
        var tbody = '<tbody>' + rows.map(function (row) {
          return '<tr>' + (Array.isArray(row) ? row : []).map(function (cell, ci) {
            return ci === 0 ? '<th scope="row">' + inlineHtml(cell) + '</th>' : '<td>' + inlineHtml(cell) + '</td>';
          }).join('') + '</tr>';
        }).join('') + '</tbody>';
        return '<div class="table-block"><div class="table-wrap">' + (b.caption ? '<caption>' + inlineHtml(b.caption) + '</caption>' : '') +
          '<table>' + thead + tbody + '</table></div></div>';
      }
      case 'key':
        return '<div class="callout callout-key reveal"><div class="callout-head"><span class="callout-badge">' + icon('target') + '考点</span>' +
          (b.title ? '<h4>' + inlineHtml(b.title) + '</h4>' : '') + '</div><div class="callout-body">' + inlineHtml(b.html) + '</div></div>';
      case 'warn':
        return '<div class="callout callout-warn reveal"><div class="callout-head"><span class="callout-badge">' + icon('wrong') + '安全警告</span>' +
          (b.title ? '<h4>' + inlineHtml(b.title) + '</h4>' : '') + '</div><div class="callout-body">' + inlineHtml(b.html) + '</div></div>';
      case 'tip':
        return '<div class="callout callout-tip reveal"><div class="callout-head"><span class="callout-badge">' + icon('mnemonic') + '记忆技巧</span>' +
          (b.title ? '<h4>' + inlineHtml(b.title) + '</h4>' : '') + '</div><div class="callout-body">' + inlineHtml(b.html) + '</div></div>';
      case 'formula':
        return '<div class="formula-card reveal"><div class="formula-main">' + inlineHtml(b.html) + '</div>' +
          (b.note ? '<div class="formula-note">' + inlineHtml(b.note) + '</div>' : '') + '</div>';
      case 'svg':
        return '<figure class="svg-figure reveal">' + (b.caption ? '<figcaption class="svg-caption">' + inlineHtml(b.caption) + '</figcaption>' : '') +
          '<div class="svg-body">' + (b.html || '') + '</div></figure>';
      case 'demo': {
        var demoId = String(b.id || '');
        var def = DG.demos[demoId];
        var demoTitle = def && def.title ? def.title : demoId;
        return '<div class="demo-card reveal" data-demo-slot="' + escAttr(demoId) + '">' +
          '<div class="demo-head"><span class="demo-ic">' + icon('play') + '</span><span class="demo-title">' + esc(demoTitle) + '</span><span class="demo-tag">交互动画</span></div>' +
          '<div class="demo-body" data-demo-body="' + escAttr(demoId) + '"><div class="demo-loading">演示加载中…</div></div>' +
          (b.caption ? '<p class="demo-caption">' + inlineHtml(b.caption) + '</p>' : '') + '</div>';
      }
      case 'quiz': {
        var qids = Array.isArray(b.qids) ? b.qids : [];
        var cards = '';
        var n = 0;
        for (var qi = 0; qi < qids.length; qi++) {
          var q = qmap[qids[qi]];
          if (!q) continue;
          n++;
          cards += questionCardHTML(q, { label: '随堂练习 ' + n, context: 'chapter', showWrongCount: false });
        }
        if (!cards) return '<div class="callout callout-tip"><div class="callout-body">随堂练习整理中，先看讲解吧。</div></div>';
        return '<div class="inline-quiz">' + cards + '</div>';
      }
      case 'steps': {
        var st = Array.isArray(b.items) ? b.items : [];
        return '<ol class="step-list">' + st.map(function (it, idx) {
          return '<li class="step-item reveal"><span class="step-no" aria-hidden="true">' + (idx + 1) + '</span>' +
            '<div class="step-body">' + (it.title ? '<h4>' + inlineHtml(it.title) + '</h4>' : '') + '<div>' + inlineHtml(it.html) + '</div></div></li>';
        }).join('') + '</ol>';
      }
      default:
        return '';
    }
  }

  /* ============================================================
   * 题目卡片（练习模式：即时反馈 + 解析 + 错题本）
   * ============================================================ */
  function isCorrect(q, userAnswer) {
    if (!q || userAnswer === undefined || userAnswer === null) return false;
    if (q.type === 'judge') return userAnswer === q.answer;
    return Number(userAnswer) === Number(q.answer);
  }
  function answerText(q) {
    if (!q) return '';
    if (q.type === 'judge') return q.answer ? '正确' : '错误';
    return LETTERS[q.answer] || String(q.answer);
  }
  function optionText(q, index) {
    if (!q) return '';
    if (q.type === 'judge') return index === 0 ? '正确' : '错误';
    return (q.options && q.options[index] != null) ? q.options[index] : '';
  }
  function questionCardHTML(q, opts) {
    opts = opts || {};
    var ctx = opts.context || 'chapter';
    var wc = wrongCount(q.id);
    var head = '<div class="q-head"><span class="q-label">' + esc(opts.label || ('练习')) + '</span>' +
      '<span class="q-type">' + (q.type === 'judge' ? '判断题' : '单选题') + '</span>' +
      (opts.showWrongCount && wc ? '<span class="q-wrong-count">错 ' + wc + ' 次</span>' : '') +
      '<span class="q-flag" hidden>' + icon('flag') + '已掌握</span></div>';
    var options = '';
    if (q.type === 'judge') {
      options = '<button class="q-opt" type="button" data-value="true"><span class="opt-key">' + icon('check') + '</span><span class="opt-text">正确</span></button>' +
        '<button class="q-opt" type="button" data-value="false"><span class="opt-key">' + icon('close') + '</span><span class="opt-text">错误</span></button>';
    } else {
      options = (q.options || []).map(function (o, i) {
        return '<button class="q-opt" type="button" data-value="' + i + '"><span class="opt-key">' + LETTERS[i] + '</span><span class="opt-text">' + inlineHtml(o) + '</span></button>';
      }).join('');
    }
    return '<div class="q-card reveal" data-qid="' + escAttr(q.id) + '" data-context="' + escAttr(ctx) + '">' +
      head +
      '<div class="q-stem">' + inlineHtml(q.stem) + '</div>' +
      '<div class="q-options">' + options + '</div>' +
      '<div class="q-explain" hidden><div class="q-verdict"></div><div class="q-explain-body"><b>解析：</b>' + inlineHtml(q.explain) + '</div></div>' +
      '</div>';
  }

  function gradeQuestionCard(card, btn) {
    if (!card || card.classList.contains('answered')) return;
    var q = qmap[card.getAttribute('data-qid')];
    if (!q) return;
    var raw = btn.getAttribute('data-value');
    var ua = q.type === 'judge' ? raw === 'true' : Number(raw);
    var ok = isCorrect(q, ua);
    card.classList.add('answered');
    card.classList.add(ok ? 'is-correct' : 'is-wrong');
    var opts = card.querySelectorAll('.q-opt');
    for (var i = 0; i < opts.length; i++) {
      var b = opts[i];
      var isChosen = b === btn;
      b.disabled = true;
      if (isChosen) b.classList.add('chosen');
      if (!ok && isChosen) b.classList.add('bad');
    }
    var correctBtn = card.querySelector('.q-opt[data-value="' + (q.type === 'judge' ? String(q.answer) : q.answer) + '"]');
    if (correctBtn) correctBtn.classList.add('right');
    var explain = card.querySelector('.q-explain');
    var verdict = card.querySelector('.q-verdict');
    if (verdict) {
      verdict.className = 'q-verdict ' + (ok ? 'ok' : 'bad');
      verdict.innerHTML = ok
        ? icon('check') + '<span>回答正确</span>'
        : icon('close') + '<span>回答错误，正确答案：<b>' + esc(answerText(q)) + '</b></span>';
    }
    if (explain) explain.hidden = false;
    var ctx = card.getAttribute('data-context');
    if (!ok) {
      addWrong(q.id);
      showToast('已加入错题本（错 ' + wrongCount(q.id) + ' 次）', 'warn');
    } else if (ctx === 'wrong') {
      removeWrong(q.id);
      var flag = card.querySelector('.q-flag');
      if (flag) { flag.hidden = false; flag.classList.add('show'); }
      showToast('已掌握，移出错题本', 'ok');
      var t = window.setTimeout(function () {
        if (currentRoute.name === 'wrong') renderApp({ scroll: 'none', focus: false });
      }, 900);
      addCleanup(function () { clearTimeout(t); });
    }
  }

  /* ============================================================
   * 页面：首页（hero / 考试 chips / 进度环 / 四篇卡片 / 快捷入口 / 继续学习 / 考试须知）
   * ============================================================ */
  var PART_META = {
    '基础篇': '电路、交流电与电子技术打底',
    '安全篇': '考试重点：触电防护、接地接零、漏保、急救',
    '设备技能篇': '低压电器、电动机、线路、照明与仪表',
    '考试篇': '法律法规、证件复审与实操考试全攻略'
  };

  function nextIncompleteId() {
    for (var i = 0; i < chapters.length; i++) if (!isCompleted(chapters[i].id)) return chapters[i].id;
    return '';
  }
  function progressRing(done, total) {
    var r = 58;
    var c = 2 * Math.PI * r;
    var pct = total ? done / total : 0;
    var offset = c * (1 - pct);
    return '<div class="progress-ring">' +
      '<svg viewBox="0 0 140 140" role="img" aria-label="课程总进度 ' + done + ' / ' + total + ' 章">' +
      '<circle class="ring-bg" cx="70" cy="70" r="' + r + '"/>' +
      '<circle class="ring-fill" cx="70" cy="70" r="' + r + '" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + offset.toFixed(1) + '"/>' +
      '</svg>' +
      '<div class="ring-center"><b>' + done + '</b><span>/ ' + total + ' 章</span><em>已学完</em></div>' +
      '</div>';
  }
  function chip(text, iconName) {
    return '<span class="chip">' + (iconName ? icon(iconName) : '') + '<span>' + esc(text) + '</span></span>';
  }

  function pageHome() {
    var total = chapters.length;
    var done = completedCount();
    var pct = total ? Math.round((done / total) * 100) : 0;
    var lastCh = store.lastChapter ? findChapter(store.lastChapter) : null;
    var contId = lastCh ? lastCh.id : (nextIncompleteId() || (chapters[0] && chapters[0].id));
    var contCh = contId ? findChapter(contId) : null;
    var contLabel = contCh ? '继续学习：第 ' + contCh.num + ' 章 ' + contCh.title : '开始学习';
    if (!contCh) contLabel = '课程加载中…';

    var partsHtml = '';
    for (var p = 0; p < PARTS.length; p++) {
      var part = PARTS[p];
      var list = chapters.filter(function (c) { return c.part === part; });
      if (!list.length) continue;
      var pDone = list.filter(function (c) { return isCompleted(c.id); }).length;
      var mins = list.reduce(function (a, c) { return a + (Number(c.minutes) || 0); }, 0);
      var pPct = Math.round((pDone / list.length) * 100);
      partsHtml += '<article class="part-card card reveal">' +
        '<header class="part-head"><div><h3>' + esc(part) + '</h3><p class="part-desc">' + esc(PART_META[part] || '') + '</p></div>' +
        '<span class="part-stat">' + list.length + ' 章 · ' + mins + '′<br><b>' + pDone + '/' + list.length + '</b></span></header>' +
        '<div class="progress-bar small"><span style="width:' + pPct + '%"></span></div>' +
        '<ul class="part-chapters">' + list.map(function (ch) {
          var cDone = isCompleted(ch.id);
          return '<li><a class="part-ch-row' + (cDone ? ' done' : '') + '" href="#/chapter/' + ch.id + '">' +
            '<span class="part-ch-dot' + (cDone ? ' done' : '') + '" aria-hidden="true">' + (cDone ? icon('check') : '') + '</span>' +
            '<span class="part-ch-num">' + pad2(ch.num) + '</span>' +
            '<span class="part-ch-title">' + esc(ch.title) + '</span>' +
            '<span class="part-ch-meta">' + weightStars(ch.weight) + '</span>' +
            '<span class="part-ch-min">' + esc(ch.minutes) + '′</span>' +
            '<span class="part-ch-arrow" aria-hidden="true">' + icon('chevron') + '</span>' +
            '</a></li>';
        }).join('') + '</ul></article>';
    }

    var quick = '<a class="quick-card card reveal" href="#/exam">' +
      '<span class="quick-ic quick-exam">' + icon('exam') + '</span>' +
      '<h3>模拟考试</h3><p>100 题 · 90 分钟 · 80 分及格，自动判分并生成错题。</p>' +
      '<span class="quick-link">进入考场 ' + icon('arrowRight') + '</span></a>' +
      '<a class="quick-card card reveal" href="#/wrong">' +
      '<span class="quick-ic quick-wrong">' + icon('wrong') + '</span>' +
      '<h3>错题本</h3><p>' + (wrongTotal() ? '当前收录 ' + wrongTotal() + ' 道错题，答对即可移除。' : '练习与考试答错的题会自动收进这里。') + '</p>' +
      '<span class="quick-link">去攻克错题 ' + icon('arrowRight') + '</span></a>' +
      '<a class="quick-card card reveal" href="#/mnemonics">' +
      '<span class="quick-ic quick-mnemonic">' + icon('mnemonic') + '</span>' +
      '<h3>口诀速记</h3><p>汇总全书记忆口诀与考点卡，支持打印随身背。</p>' +
      '<span class="quick-link">查看口诀 ' + icon('arrowRight') + '</span></a>';

    return '<div class="page home-page">' +
      '<section class="hero reveal">' +
      '<div class="hero-grid" aria-hidden="true"></div>' +
      '<div class="hero-main">' +
      '<div class="hero-kicker">' + icon('shield') + '<span>低压电工作业 · 特种作业操作证</span></div>' +
      '<h1>低压电工考证互动课程</h1>' +
      '<p class="hero-sub">把冗长的培训视频换成 17 章结构化精讲、16 个可交互动画和 320+ 道带解析的练习题，随时随地打开就能学。</p>' +
      '<div class="hero-chips">' +
      chip('理论 100 题', 'list') + chip('80 分及格', 'target') + chip('操作证 6 年有效', 'shield') + chip('每 3 年复审', 'clock') +
      '</div>' +
      '<div class="hero-actions">' +
      '<a class="btn btn-primary btn-lg" href="#/chapter/' + (contCh ? contCh.id : '') + '">' + icon('play') + '<span>' + esc(contLabel) + '</span></a>' +
      '<a class="btn btn-ghost btn-lg" href="#/exam">' + icon('exam') + '<span>直接模拟考</span></a>' +
      '</div>' +
      '</div>' +
      '<div class="hero-side">' +
      '<div class="hero-progress card">' +
      '<div class="hero-progress-head"><span>总学习进度</span><b>' + pct + '%</b></div>' +
      progressRing(done, total) +
      '<div class="progress-bar"><span style="width:' + pct + '%"></span></div>' +
      '<p class="hero-progress-note">已完成 ' + done + ' / ' + total + ' 章</p>' +
      '</div>' +
      '</div>' +
      '</section>' +

      '<section class="home-section"><div class="section-head"><h2>' + icon('book') + '<span>课程目录</span></h2>' +
      '<span class="section-note">按篇学习，循序渐进</span></div>' +
      '<div class="part-grid">' + partsHtml + '</div></section>' +

      '<section class="home-section"><div class="section-head"><h2>' + icon('bolt') + '<span>快捷入口</span></h2></div>' +
      '<div class="quick-grid">' + quick + '</div></section>' +

      '<section class="notice-card card reveal">' +
      '<div class="notice-head">' + icon('info') + '<h2>考试须知与免责声明</h2></div>' +
      '<ul class="notice-list">' +
      '<li><b>理论考试：</b>一般 100 题（判断 60 + 单选 40），每题 1 分，<b>80 分及格</b>，时长以当地通知为准（常见 90 分钟）。</li>' +
      '<li><b>操作证：</b>有效期 6 年，每 3 年复审一次；复审应在期满前 60 日内提出申请，具体以应急管理部门要求为准。</li>' +
      '<li><b>报考条件：</b>年满 18 周岁且不超过法定退休年龄、体检合格、初中及以上文化程度。</li>' +
      '<li><b>免责声明：</b>本站为考证自学辅助资料，依据公开培训大纲整理，不替代官方教材、培训机构课程与实操训练；不承诺押题命中率。</li>' +
      '</ul></section>' +
      '</div>';
  }

  /* ============================================================
   * 页面：章节页（目标卡 / blocks / 章末练习 / 标记完成 / 上下章 / 小节目录）
   * ============================================================ */
  function chapterQuestions(chapterId) {
    return DG.questions.filter(function (q) { return q && q.chapter === chapterId; }).sort(function (a, b) {
      return String(a.id).localeCompare(String(b.id));
    });
  }

  function pageChapter(chapterId) {
    var ch = findChapter(chapterId);
    if (!ch) return '<div class="page empty-page"><h1>章节不存在</h1><p>没有找到这一章，<a href="#/">返回首页</a>。</p></div>';
    var idx = chapterIndex(chapterId);
    var prev = idx > 0 ? chapters[idx - 1] : null;
    var next = idx >= 0 && idx < chapters.length - 1 ? chapters[idx + 1] : null;
    var sections = Array.isArray(ch.sections) ? ch.sections : [];
    var qs = chapterQuestions(chapterId);
    var completed = isCompleted(chapterId);

    var toc = '<div class="toc-inner card"><div class="toc-title">' + icon('list') + '<span>本节目录</span></div><ol class="toc-list">' +
      sections.map(function (sec, si) {
        return '<li><a class="toc-link" href="#/chapter/' + ch.id + '" data-anchor="' + escAttr(sec.id) + '"><span class="toc-idx">' + pad2(si + 1) + '</span>' + esc(sec.title) + '</a></li>';
      }).join('') +
      '</ol>' +
      '<div class="toc-extra">' +
      '<a class="toc-link" href="#/chapter/' + ch.id + '" data-anchor="chapter-practice">本章练习</a>' +
      '<a class="toc-link" href="#/chapter/' + ch.id + '" data-anchor="chapter-complete">标记已学完</a>' +
      '</div></div>';

    var sectionsHtml = sections.map(function (sec, si) {
      return '<section class="chapter-section" id="' + escAttr(sec.id) + '">' +
        '<h2 class="section-title"><span class="section-idx" aria-hidden="true">' + pad2(si + 1) + '</span><span>' + esc(sec.title) + '</span></h2>' +
        renderBlocks(sec.blocks) +
        '</section>';
    }).join('');

    var summary = Array.isArray(ch.summary) && ch.summary.length
      ? '<section class="summary-card card reveal"><h2>' + icon('check') + '<span>本章小结</span></h2><ul>' +
        ch.summary.map(function (s) { return '<li>' + inlineHtml(s) + '</li>'; }).join('') + '</ul></section>'
      : '';

    var mnem = Array.isArray(ch.mnemonics) && ch.mnemonics.length
      ? '<section class="mnemonic-card card reveal"><h2>' + icon('mnemonic') + '<span>口诀速记</span></h2>' +
        ch.mnemonics.map(function (m) {
          return '<div class="mnemonic-item">' + (m.title ? '<h4>' + inlineHtml(m.title) + '</h4>' : '') + '<p>' + inlineHtml(m.text) + '</p></div>';
        }).join('') + '</section>'
      : '';

    var practiceCards = qs.length
      ? qs.map(function (q, qi) { return questionCardHTML(q, { label: '练习 ' + (qi + 1), context: 'chapter', showWrongCount: false }); }).join('')
      : '<div class="empty-inline">' + icon('info') + '<p>本章练习题目整理中，可先复习上面的讲解内容。</p></div>';

    var practice = '<section class="practice-section" id="chapter-practice">' +
      '<div class="section-head"><h2>' + icon('exam') + '<span>本章练习</span></h2>' +
      '<span class="section-note">' + (qs.length ? '共 ' + qs.length + ' 题 · 即时判分与解析' : '题库整理中') + '</span></div>' +
      '<div class="practice-list">' + practiceCards + '</div></section>';

    var completeCard = '<section class="complete-card card' + (completed ? ' is-done' : '') + '" id="chapter-complete">' +
      '<div class="complete-info">' + icon(completed ? 'check' : 'target') +
      '<div><h2>' + (completed ? '本章已学完' : '学完这一章了吗？') + '</h2>' +
      '<p>' + (completed ? '已计入总进度，点击按钮可取消标记。' : '标记后计入总进度，之后可以随时取消。') + '</p></div></div>' +
      '<button class="btn ' + (completed ? 'btn-ghost' : 'btn-primary') + '" type="button" data-action="mark-done" data-chapter="' + escAttr(ch.id) + '">' +
      icon(completed ? 'refresh' : 'check') + '<span>' + (completed ? '取消已学完' : '标记已学完') + '</span></button></section>';

    var nav = '<nav class="chapter-nav" aria-label="上一章 / 下一章">' +
      (prev ? '<a class="chapter-nav-link prev" href="#/chapter/' + prev.id + '"><span class="cnl-kicker">' + icon('arrowLeft') + '上一章</span><span class="cnl-title">第 ' + prev.num + ' 章 ' + esc(prev.title) + '</span></a>' : '<span class="chapter-nav-spacer"></span>') +
      (next ? '<a class="chapter-nav-link next" href="#/chapter/' + next.id + '"><span class="cnl-kicker">下一章' + icon('arrowRight') + '</span><span class="cnl-title">第 ' + next.num + ' 章 ' + esc(next.title) + '</span></a>' : '<span class="chapter-nav-spacer"></span>') +
      '</nav>';

    return '<div class="page chapter-page" data-chapter-page="' + escAttr(ch.id) + '">' +
      '<nav class="breadcrumb" aria-label="面包屑"><a href="#/">' + icon('home') + '<span>首页</span></a><span class="sep">/</span><span>' + esc(ch.part) + '</span><span class="sep">/</span><span class="current">' + esc(ch.title) + '</span></nav>' +
      '<header class="chapter-hero reveal">' +
      '<div class="chapter-kicker"><span class="badge badge-part">' + esc(ch.part) + '</span><span class="chapter-no">第 ' + ch.num + ' 章</span>' + weightStars(ch.weight) + '</div>' +
      '<h1>' + esc(ch.title) + '</h1>' +
      '<p class="chapter-intro">' + inlineHtml(ch.intro) + '</p>' +
      '<div class="chapter-meta">' +
      '<span>' + icon('clock') + '约 ' + esc(ch.minutes) + ' 分钟</span>' +
      '<span>' + icon('list') + sections.length + ' 节</span>' +
      '<span>' + icon('exam') + qs.length + ' 道练习</span>' +
      '<span class="chapter-meta-done' + (completed ? ' on' : '') + '">' + icon('check') + (completed ? '已学完' : '未学完') + '</span>' +
      '</div></header>' +
      '<div class="chapter-layout">' +
      '<article class="chapter-article">' +
      (Array.isArray(ch.goals) && ch.goals.length
        ? '<section class="goal-card card reveal"><h2>' + icon('target') + '<span>学习目标</span></h2><ul>' +
          ch.goals.map(function (g) { return '<li>' + inlineHtml(g) + '</li>'; }).join('') + '</ul></section>'
        : '') +
      sectionsHtml + summary + mnem + practice + completeCard + nav +
      '<div class="read-hint" id="read-hint" data-chapter="' + escAttr(ch.id) + '"><span>已读到章末，标记为已学完？</span>' +
      '<button class="btn btn-primary btn-sm" type="button" data-action="mark-done" data-chapter="' + escAttr(ch.id) + '">' + icon('check') + '标记完成</button>' +
      '<button class="icon-btn btn-sm" type="button" data-action="dismiss-hint" aria-label="关闭提示">' + icon('close') + '</button></div>' +
      '</article>' +
      '<aside class="chapter-toc" aria-label="小节目录">' + toc + '</aside>' +
      '</div></div>';
  }

  /* ============================================================
   * 页面挂载：演示、reveal 动效、小节高亮
   * ============================================================ */
  function mountPage(route) {
    setupReveal();
    if (route.name === 'chapter') {
      mountDemos();
      setupTocActive();
      syncScrollUI();
    }
    if (route.name === 'exam') mountExamPage();
    if (route.name === 'search') {
      var si = document.getElementById('page-search-input');
      if (si && !route.q) si.focus();
    }
  }

  function renderDemoError(body, id, message) {
    body.innerHTML = '<div class="demo-error" role="alert">' + icon('wrong') +
      '<div class="demo-error-text"><strong>演示暂时无法加载</strong><p>' + esc(message) + '</p></div>' +
      '<button class="btn btn-ghost btn-sm" type="button" data-action="retry-demo" data-demo="' + escAttr(id) + '">' + icon('refresh') + '重试</button></div>';
  }
  function mountDemoSlot(slot) {
    if (!slot) return;
    var id = slot.getAttribute('data-demo-slot');
    var body = slot.querySelector('[data-demo-body]');
    if (!body) return;
    var def = DG.demos[id];
    if (!def || typeof def.mount !== 'function') {
      renderDemoError(body, id, '演示「' + id + '」暂不可用。');
      return;
    }
    body.innerHTML = '';
    var mountEl = document.createElement('div');
    mountEl.className = 'dg-demo-mount';
    body.appendChild(mountEl);
    try {
      var cleanup = def.mount(mountEl);
      if (typeof cleanup === 'function') addCleanup(function () { try { cleanup(); } catch (e) { /* ignore */ } });
    } catch (err) {
      renderDemoError(body, id, '演示加载失败：' + (err && err.message ? err.message : '未知错误'));
      if (window.console && console.warn) console.warn('[DG] demo mount failed:', id, err);
    }
  }
  function mountDemos() {
    var slots = document.querySelectorAll('[data-demo-slot]');
    for (var i = 0; i < slots.length; i++) mountDemoSlot(slots[i]);
  }

  function setupReveal() {
    var items = document.querySelectorAll('.reveal');
    if (!items.length) return;
    if (prefersReduced() || !('IntersectionObserver' in window)) {
      for (var i = 0; i < items.length; i++) items[i].classList.add('in');
      return;
    }
    revealObserver = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].isIntersecting) {
          entries[i].target.classList.add('in');
          revealObserver.unobserve(entries[i].target);
        }
      }
    }, { threshold: 0.06, rootMargin: '0px 0px -40px 0px' });
    for (var j = 0; j < items.length; j++) {
      items[j].style.setProperty('--reveal-i', String(j % 6));
      revealObserver.observe(items[j]);
    }
    addCleanup(function () { if (revealObserver) revealObserver.disconnect(); });
  }

  function setupTocActive() {
    if (!('IntersectionObserver' in window) || prefersReduced()) return;
    var sections = document.querySelectorAll('.chapter-section');
    if (!sections.length) return;
    var map = {};
    var links = document.querySelectorAll('.toc-link[data-anchor]');
    for (var i = 0; i < links.length; i++) map[links[i].getAttribute('data-anchor')] = links[i];
    var obs = new IntersectionObserver(function (entries) {
      for (var k = 0; k < entries.length; k++) {
        if (!entries[k].isIntersecting) continue;
        var id = entries[k].target.id;
        for (var key in map) map[key].classList.remove('active');
        if (map[id]) map[id].classList.add('active');
      }
    }, { rootMargin: '-25% 0px -65% 0px', threshold: 0 });
    for (var s = 0; s < sections.length; s++) obs.observe(sections[s]);
    addCleanup(function () { obs.disconnect(); });
  }

  /* ============================================================
   * 模拟考试引擎（100 题 = 判断 60 + 单选 40，90 分钟，80 分及格）
   * ============================================================ */
  var exam = {
    phase: 'idle',
    questions: [],
    answers: {},
    marked: {},
    index: 0,
    startAt: 0,
    endAt: 0,
    duration: EXAM_SPEC.minutes * 60,
    result: null
  };

  function questionPool() {
    var judges = [], singles = [];
    DG.questions.forEach(function (q) {
      if (!q) return;
      if (q.type === 'judge') judges.push(q);
      else if (q.type === 'single') singles.push(q);
    });
    return { judges: judges, singles: singles };
  }
  function buildExamSet() {
    var pool = questionPool();
    shuffle(pool.judges);
    shuffle(pool.singles);
    var picked = pool.judges.slice(0, EXAM_SPEC.judges).concat(pool.singles.slice(0, EXAM_SPEC.singles));
    shuffle(picked);
    return picked;
  }
  function shortfallNotice() {
    var pool = questionPool();
    var total = pool.judges.length + pool.singles.length;
    if (total >= EXAM_SPEC.target) return '';
    return '<div class="callout callout-tip exam-shortfall">' + icon('info') +
      '<div class="callout-body">题库当前共 <b>' + total + '</b> 题（判断 ' + pool.judges.length + ' / 单选 ' + pool.singles.length + '），不足 ' +
      EXAM_SPEC.target + ' 题。本次考试将使用全部可用题目，成绩按百分比折算（' + EXAM_SPEC.pass + ' 分及格）；题库补齐后自动恢复标准抽题。</div></div>';
  }

  function startExam() {
    if (examTimer) { clearInterval(examTimer); examTimer = null; }
    var set = buildExamSet();
    if (!set.length) { showToast('题库尚未加载，暂时无法开始考试', 'warn'); return; }
    exam.phase = 'running';
    exam.questions = set;
    exam.answers = {};
    exam.marked = {};
    exam.index = 0;
    exam.startAt = Date.now();
    exam.endAt = exam.startAt + exam.duration * 1000;
    exam.result = null;
    renderApp({ scroll: 'top' });
  }

  function mountExamPage() {
    if (exam.phase !== 'running') return;
    renderExamQuestion();
    renderExamSheet();
    startExamTimer();
  }

  function updateExamTimer() {
    if (exam.phase !== 'running') return;
    var remain = Math.max(0, Math.round((exam.endAt - Date.now()) / 1000));
    var el = document.getElementById('exam-timer');
    if (el) {
      el.textContent = pad(Math.floor(remain / 60)) + ':' + pad(remain % 60);
      el.classList.toggle('danger', remain <= 300);
    }
    if (remain <= 0) {
      if (examTimer) { clearInterval(examTimer); examTimer = null; }
      window.setTimeout(function () { finishExam(true); }, 0);
    }
  }
  function startExamTimer() {
    if (examTimer) { clearInterval(examTimer); examTimer = null; }
    updateExamTimer();
    examTimer = setInterval(updateExamTimer, 1000);
    addCleanup(function () { if (examTimer) { clearInterval(examTimer); examTimer = null; } });
  }

  function updateExamHud() {
    var answered = 0;
    for (var i = 0; i < exam.questions.length; i++) if (exam.answers[exam.questions[i].id] !== undefined) answered++;
    var el = document.getElementById('exam-answered');
    if (el) el.textContent = answered + ' / ' + exam.questions.length;
  }

  function renderExamQuestion() {
    var host = document.getElementById('exam-question');
    var q = exam.questions[exam.index];
    if (!host || !q) return;
    var picked = exam.answers[q.id];
    var isMarked = !!exam.marked[q.id];
    var options = '';
    if (q.type === 'judge') {
      options = [true, false].map(function (v) {
        var cls = 'exam-opt';
        if (picked === v) cls += ' selected';
        return '<button class="' + cls + '" type="button" data-value="' + v + '"><span class="opt-key">' + (v ? icon('check') : icon('close')) + '</span><span class="opt-text">' + (v ? '正确' : '错误') + '</span></button>';
      }).join('');
    } else {
      options = (q.options || []).map(function (o, i) {
        var cls = 'exam-opt';
        if (picked === i) cls += ' selected';
        return '<button class="' + cls + '" type="button" data-value="' + i + '"><span class="opt-key">' + LETTERS[i] + '</span><span class="opt-text">' + inlineHtml(o) + '</span></button>';
      }).join('');
    }
    host.innerHTML = '<div class="q-head"><span class="q-label">第 ' + (exam.index + 1) + ' / ' + exam.questions.length + ' 题</span>' +
      '<span class="q-type">' + (q.type === 'judge' ? '判断题' : '单选题') + '</span>' +
      '<button class="btn btn-sm mark-btn' + (isMarked ? ' marked' : '') + '" type="button" data-action="exam-mark" aria-pressed="' + isMarked + '">' + icon('flag') + (isMarked ? '已标记' : '标记') + '</button></div>' +
      '<div class="q-stem exam-stem">' + inlineHtml(q.stem) + '</div>' +
      '<div class="q-options exam-options">' + options + '</div>' +
      '<div class="exam-qnav"><button class="btn btn-ghost" type="button" data-action="exam-prev"' + (exam.index === 0 ? ' disabled' : '') + '>' + icon('arrowLeft') + '上一题</button>' +
      '<span class="exam-qnav-hint">' + (picked !== undefined ? '已作答' : '未作答') + '</span>' +
      '<button class="btn btn-primary" type="button" data-action="exam-next"' + (exam.index >= exam.questions.length - 1 ? ' disabled' : '') + '>下一题' + icon('arrowRight') + '</button></div>';
    updateExamHud();
  }

  function renderExamSheet() {
    var host = document.getElementById('exam-sheet');
    if (!host) return;
    var answered = 0;
    var grid = exam.questions.map(function (q, i) {
      var cls = 'sheet-no';
      if (exam.answers[q.id] !== undefined) { cls += ' answered'; answered++; }
      if (exam.marked[q.id]) cls += ' marked';
      if (i === exam.index) cls += ' current';
      return '<button class="' + cls + '" type="button" data-action="exam-jump" data-index="' + i + '" aria-label="第 ' + (i + 1) + ' 题">' + (i + 1) + '</button>';
    }).join('');
    host.innerHTML = '<div class="sheet-head"><h3>答题卡</h3>' +
      '<button class="icon-btn sheet-close" type="button" data-action="exam-sheet" aria-label="收起答题卡">' + icon('close') + '</button></div>' +
      '<div class="sheet-legend"><span><i class="lg answered"></i>已答 ' + answered + '</span><span><i class="lg marked"></i>标记</span><span><i class="lg current"></i>当前</span></div>' +
      '<div class="sheet-grid">' + grid + '</div>' +
      '<button class="btn btn-primary sheet-submit" type="button" data-action="exam-submit">' + icon('exam') + '交卷</button>';
  }

  function examMove(delta) {
    exam.index = clamp(exam.index + delta, 0, exam.questions.length - 1);
    renderExamQuestion();
    renderExamSheet();
    scrollExamTop();
  }
  function scrollExamTop() {
    var hud = document.querySelector('.exam-hud');
    if (!hud) return;
    var y = hud.getBoundingClientRect().top + window.pageYOffset - 12;
    window.scrollTo({ top: y, behavior: prefersReduced() ? 'auto' : 'smooth' });
  }

  function computeExamResult(auto) {
    var total = exam.questions.length;
    var correct = 0;
    var wrongIds = [];
    for (var i = 0; i < total; i++) {
      var q = exam.questions[i];
      if (isCorrect(q, exam.answers[q.id])) correct++;
      else {
        wrongIds.push(q.id);
        addWrong(q.id);
      }
    }
    var score = total ? Math.round((correct / total) * 100) : 0;
    var durationSec = Math.max(1, Math.min(exam.duration, Math.round((Date.now() - exam.startAt) / 1000)));
    var rec = {
      at: Date.now(),
      score: score,
      correct: correct,
      total: total,
      pass: score >= EXAM_SPEC.pass,
      durationSec: durationSec,
      wrongIds: wrongIds,
      auto: !!auto
    };
    addHistory(rec);
    return rec;
  }

  function finishExam(auto) {
    if (exam.phase !== 'running') return;
    exam.result = computeExamResult(auto);
    exam.phase = 'result';
    renderApp({ scroll: 'top' });
    if (auto) showToast('考试时间到，已自动交卷', 'warn');
  }

  function askSubmit() {
    if (exam.phase !== 'running') return;
    var answered = 0;
    for (var i = 0; i < exam.questions.length; i++) if (exam.answers[exam.questions[i].id] !== undefined) answered++;
    var unanswered = exam.questions.length - answered;
    showConfirm({
      title: '确认交卷？',
      body: '<p>本场共 <b>' + exam.questions.length + '</b> 题，已答 <b>' + answered + '</b> 题' +
        (unanswered > 0 ? '，还有 <b class="text-danger">' + unanswered + ' 题未作答</b>' : '') + '。</p><p class="muted">交卷后不可修改答案，未作答题目按错误处理。</p>',
      confirmText: '确认交卷',
      cancelText: '继续答题',
      danger: unanswered > 0,
      onConfirm: function () { finishExam(false); }
    });
  }

  function reviewOptionsHTML(q, ua) {
    if (q.type === 'judge') {
      return [true, false].map(function (v) {
        var cls = 'review-opt';
        if (v === q.answer) cls += ' correct';
        else if (v === ua) cls += ' chosen-bad';
        return '<div class="' + cls + '"><span class="opt-key">' + (v ? icon('check') : icon('close')) + '</span><span class="opt-text">' + (v ? '正确' : '错误') + '</span>' +
          (v === q.answer ? '<span class="opt-tag">正确答案</span>' : '') + (v === ua && v !== q.answer ? '<span class="opt-tag bad">你的选择</span>' : '') + '</div>';
      }).join('');
    }
    return (q.options || []).map(function (o, i) {
      var cls = 'review-opt';
      if (i === q.answer) cls += ' correct';
      else if (i === ua) cls += ' chosen-bad';
      return '<div class="' + cls + '"><span class="opt-key">' + LETTERS[i] + '</span><span class="opt-text">' + inlineHtml(o) + '</span>' +
        (i === q.answer ? '<span class="opt-tag">正确答案</span>' : '') + (i === ua && i !== q.answer ? '<span class="opt-tag bad">你的选择</span>' : '') + '</div>';
    }).join('');
  }

  function reviewCardHTML(q, i) {
    var ua = exam.answers[q.id];
    var ok = isCorrect(q, ua);
    var userText = ua === undefined ? '未作答' : (q.type === 'judge' ? (ua ? '正确' : '错误') : (LETTERS[ua] || ''));
    return '<article class="review-card ' + (ok ? 'ok' : 'bad') + '">' +
      '<div class="review-head"><span class="q-label">第 ' + (i + 1) + ' 题</span><span class="q-type">' + (q.type === 'judge' ? '判断题' : '单选题') + '</span>' +
      '<span class="review-badge ' + (ok ? 'ok' : 'bad') + '">' + icon(ok ? 'check' : 'close') + (ok ? '回答正确' : '回答错误') + '</span></div>' +
      '<div class="q-stem">' + inlineHtml(q.stem) + '</div>' +
      '<div class="review-options">' + reviewOptionsHTML(q, ua) + '</div>' +
      '<div class="review-answer"><span>你的答案：<b class="' + (ok ? 'text-ok' : 'text-danger') + '">' + esc(userText) + '</b></span><span>正确答案：<b class="text-ok">' + esc(answerText(q)) + '</b></span></div>' +
      '<div class="review-explain"><b>解析：</b>' + inlineHtml(q.explain) + '</div>' +
      '</article>';
  }

  function examStartHTML() {
    var pool = questionPool();
    var total = pool.judges.length + pool.singles.length;
    var hist = Array.isArray(store.history) ? store.history.slice(0, 10) : [];
    var histHtml = hist.length
      ? '<ol class="history-list">' + hist.map(function (h) {
        /* 防御：即使 store 后来被外部改写，渲染也不因单条记录形状异常而整页崩溃 */
        var rec = isStoreObject(h) ? h : {};
        var at = toStoreNumber(rec.at);
        var score = toStoreNumber(rec.score);
        var totalN = toStoreNumber(rec.total);
        var dur = toStoreNumber(rec.durationSec);
        return '<li class="history-row"><span class="history-date">' + esc(at === null ? '—' : fmtDate(at)) + '</span>' +
          '<span class="history-score">' + esc(score === null ? '—' : score) + ' 分</span>' +
          '<span class="history-pass ' + (rec.pass ? 'ok' : 'bad') + '">' + (rec.pass ? '及格' : '未及格') + '</span>' +
          '<span class="history-meta">' + esc(totalN === null ? 0 : totalN) + ' 题 · ' + esc(fmtDuration(dur === null ? 0 : dur)) + '</span></li>';
      }).join('') + '</ol>'
      : '<div class="empty-inline">' + icon('info') + '<p>还没有考试记录，完成第一场模拟考后会显示在这里（保留最近 10 次）。</p></div>';

    return '<div class="page exam-page">' +
      '<nav class="breadcrumb" aria-label="面包屑"><a href="#/">' + icon('home') + '<span>首页</span></a><span class="sep">/</span><span class="current">模拟考试</span></nav>' +
      '<header class="page-head reveal"><div class="page-kicker"><span class="badge badge-exam">' + icon('exam') + '理论模拟考</span></div>' +
      '<h1>模拟考试</h1><p class="page-sub">按真实理论考试节奏抽题：判断 60 题 + 单选 40 题，限时 90 分钟，80 分及格。交卷后自动判分、逐题回顾，错题自动进错题本。</p></header>' +
      shortfallNotice() +
      '<div class="exam-facts">' +
      '<div class="exam-fact card"><span class="fact-ic">' + icon('list') + '</span><b>' + EXAM_SPEC.target + '</b><span>题目（判断 ' + EXAM_SPEC.judges + ' + 单选 ' + EXAM_SPEC.singles + '）</span></div>' +
      '<div class="exam-fact card"><span class="fact-ic">' + icon('clock') + '</span><b>' + EXAM_SPEC.minutes + '</b><span>分钟倒计时</span></div>' +
      '<div class="exam-fact card"><span class="fact-ic">' + icon('target') + '</span><b>' + EXAM_SPEC.pass + '</b><span>分及格</span></div>' +
      '<div class="exam-fact card"><span class="fact-ic">' + icon('flag') + '</span><b>可标记</b><span>待检查，随时回看</span></div>' +
      '</div>' +
      '<div class="exam-rules card reveal"><h2>' + icon('info') + '<span>考试说明</span></h2><ul>' +
      '<li>判断题只有「正确 / 错误」两个选项；单选题四选一。</li>' +
      '<li>可以标记拿不准的题目，交卷前通过答题卡快速回看。</li>' +
      '<li>倒计时结束会自动交卷；交卷后不可修改答案。</li>' +
      '<li>答错的题会自动进入错题本，可在错题本中练习移除。</li>' +
      (total < EXAM_SPEC.target ? '<li class="text-danger">当前题库共 ' + total + ' 题，不足 ' + EXAM_SPEC.target + ' 题，本次将使用全部可用题目。</li>' : '') +
      '</ul></div>' +
      '<div class="exam-start-actions"><button class="btn btn-primary btn-lg" type="button" data-action="exam-start"' + (total ? '' : ' disabled') + '>' + icon('play') + '开始考试</button>' +
      (total ? '' : '<span class="muted">题库加载中…</span>') + '</div>' +
      '<section class="history-card card reveal"><div class="section-head"><h2>' + icon('clock') + '<span>最近考试记录</span></h2><span class="section-note">最多保留 10 次</span></div>' + histHtml + '</section>' +
      '</div>';
  }

  function examRunningHTML() {
    return '<div class="page exam-page exam-running">' +
      '<div class="exam-hud card">' +
      '<div class="exam-hud-item"><span class="hud-label">剩余时间</span><strong id="exam-timer">--:--</strong></div>' +
      '<div class="exam-hud-item"><span class="hud-label">答题进度</span><b id="exam-answered">0 / ' + exam.questions.length + '</b></div>' +
      '<div class="exam-hud-actions">' +
      '<button class="btn btn-ghost" type="button" data-action="exam-sheet">' + icon('list') + '答题卡</button>' +
      '<button class="btn btn-primary" type="button" data-action="exam-submit">' + icon('exam') + '交卷</button>' +
      '</div></div>' +
      shortfallNotice() +
      '<div class="exam-layout"><section class="exam-question card" id="exam-question" aria-live="polite"></section>' +
      '<aside class="exam-sheet card" id="exam-sheet" aria-label="答题卡"></aside></div>' +
      '</div>';
  }

  function examResultHTML() {
    var r = exam.result || { score: 0, correct: 0, total: 0, pass: false, durationSec: 0, auto: false };
    var review = exam.questions.map(function (q, i) { return reviewCardHTML(q, i); }).join('');
    return '<div class="page exam-page exam-result">' +
      '<nav class="breadcrumb" aria-label="面包屑"><a href="#/">' + icon('home') + '<span>首页</span></a><span class="sep">/</span><a href="#/exam">模拟考试</a><span class="sep">/</span><span class="current">成绩</span></nav>' +
      '<section class="result-hero card ' + (r.pass ? 'pass' : 'fail') + ' reveal">' +
      '<div class="result-score"><b>' + esc(r.score) + '</b><span>分</span></div>' +
      '<div class="result-main"><h1>' + (r.pass ? '恭喜，考试及格！' : '本次未及格，继续加油') + '</h1>' +
      '<p class="result-sub">' + (r.auto ? '考试时间到，系统已自动交卷。' : '交卷完成。') + '答对 <b>' + r.correct + '</b> / ' + r.total + ' 题，用时 <b>' + esc(fmtDuration(r.durationSec)) + '</b>。</p>' +
      '<div class="result-tags"><span class="chip">' + icon('target') + (r.pass ? '达到 80 分及格线' : '未达到 80 分及格线') + '</span>' +
      '<span class="chip">' + icon('wrong') + '错题 ' + esc((r.total || 0) - (r.correct || 0)) + ' 道已入错题本</span></div>' +
      '<div class="result-actions"><button class="btn btn-primary" type="button" data-action="exam-start">' + icon('refresh') + '再考一次</button>' +
      '<button class="btn btn-ghost" type="button" data-action="exam-home">' + icon('list') + '考试首页</button>' +
      '<a class="btn btn-ghost" href="#/wrong">' + icon('wrong') + '去错题本</a>' +
      '<a class="btn btn-ghost" href="#/">' + icon('home') + '返回首页</a></div></div></section>' +
      '<section class="review-section"><div class="section-head"><h2>' + icon('list') + '<span>逐题回顾</span></h2><span class="section-note">共 ' + exam.questions.length + ' 题 · 含解析</span></div>' +
      review + '</section></div>';
  }

  function resetExam() {
    if (examTimer) { clearInterval(examTimer); examTimer = null; }
    exam.phase = 'idle';
    exam.questions = [];
    exam.answers = {};
    exam.marked = {};
    exam.index = 0;
    exam.result = null;
  }
  function pageExam() {
    if (exam.phase === 'running') return examRunningHTML();
    if (exam.phase === 'result') return examResultHTML();
    return examStartHTML();
  }

  /* ============================================================
   * 页面：错题本
   * ============================================================ */
  function pageWrong() {
    var groups = '';
    var totalWrong = 0;
    chapters.forEach(function (ch) {
      var items = chapterQuestions(ch.id).filter(function (q) { return wrongCount(q.id) > 0; });
      if (!items.length) return;
      totalWrong += items.length;
      groups += '<section class="wrong-group card reveal" data-wrong-group="' + escAttr(ch.id) + '">' +
        '<header class="wrong-group-head"><h2><span class="badge badge-part">' + esc(ch.part) + '</span><span>第 ' + ch.num + ' 章 ' + esc(ch.title) + '</span></h2>' +
        '<span class="wrong-group-count">' + items.length + ' 题</span></header>' +
        '<div class="wrong-list">' + items.map(function (q, i) {
          return questionCardHTML(q, { label: '错题 ' + (i + 1), context: 'wrong', showWrongCount: true });
        }).join('') + '</div></section>';
    });
    var head = '<nav class="breadcrumb" aria-label="面包屑"><a href="#/">' + icon('home') + '<span>首页</span></a><span class="sep">/</span><span class="current">错题本</span></nav>' +
      '<header class="page-head reveal"><div class="page-kicker"><span class="badge badge-danger">' + icon('wrong') + '错题本</span></div>' +
      '<h1>错题本</h1><p class="page-sub">练习和考试中答错的题目会自动收进这里。重新答对一次即视为掌握并移出；答错会保留并累计错误次数。</p>' +
      (totalWrong ? '<div class="page-head-actions"><button class="btn btn-ghost btn-danger-ghost" type="button" data-action="clear-wrong">' + icon('close') + '清空错题本</button></div>' : '') +
      '</header>';
    if (!totalWrong) {
      return '<div class="page wrong-page">' + head +
        '<div class="empty-state card reveal"><div class="empty-ic">' + icon('check') + '</div>' +
        '<h2>错题本还是空的</h2><p>练习或模拟考试中答错的题会自动收进这里，答对一次即可移除。</p>' +
        '<div class="empty-actions"><a class="btn btn-primary" href="#/exam">' + icon('exam') + '做一套模拟题</a>' +
        '<a class="btn btn-ghost" href="#/chapter/' + (chapters[0] ? chapters[0].id : '') + '">' + icon('book') + '继续学习章节</a></div></div></div>';
    }
    return '<div class="page wrong-page">' + head +
      '<div class="wrong-summary card reveal"><span class="wrong-total"><b>' + totalWrong + '</b> 道待攻克</span><span class="muted">答对即移除 · 答错累计次数</span></div>' +
      groups + '</div>';
  }

  /* ============================================================
   * 页面：口诀速记（按篇分组 + 打印）
   * ============================================================ */
  function pageMnemonics() {
    var groups = '';
    PARTS.forEach(function (part) {
      var list = chapters.filter(function (c) { return c.part === part; });
      var cards = list.map(function (ch) {
        var mns = Array.isArray(ch.mnemonics) ? ch.mnemonics : [];
        var keys = [];
        (ch.sections || []).forEach(function (sec) {
          (sec.blocks || []).forEach(function (b) { if (b && b.t === 'key') keys.push(b); });
        });
        if (!mns.length && !keys.length) return '';
        var mnsHtml = mns.map(function (m) {
          return '<div class="mnemonic-item">' + (m.title ? '<h4>' + inlineHtml(m.title) + '</h4>' : '') + '<p>' + inlineHtml(m.text) + '</p></div>';
        }).join('');
        var keysHtml = keys.map(function (b) {
          return '<div class="mnemonic-key"><span class="callout-badge">' + icon('target') + '考点</span><div>' +
            (b.title ? '<h4>' + inlineHtml(b.title) + '</h4>' : '') + '<div>' + inlineHtml(b.html) + '</div></div></div>';
        }).join('');
        return '<section class="mnemonic-chapter card">' +
          '<header class="mnemonic-chapter-head"><span class="mnemonic-num">第 ' + ch.num + ' 章</span>' +
          '<h3><a href="#/chapter/' + ch.id + '">' + esc(ch.title) + '</a></h3><span class="mnemonic-min">' + esc(ch.minutes) + '′</span></header>' +
          (mnsHtml ? '<div class="mnemonic-items">' + mnsHtml + '</div>' : '') +
          (keysHtml ? '<div class="mnemonic-keys"><div class="mnemonic-subtitle">考点速览</div>' + keysHtml + '</div>' : '') +
          '</section>';
      }).join('');
      if (!cards) return;
      groups += '<section class="mnemonic-part"><h2 class="mnemonic-part-title">' + esc(part) + '</h2><div class="mnemonic-grid">' + cards + '</div></section>';
    });
    var head = '<nav class="breadcrumb" aria-label="面包屑"><a href="#/">' + icon('home') + '<span>首页</span></a><span class="sep">/</span><span class="current">口诀速记</span></nav>' +
      '<header class="page-head reveal"><div class="page-kicker"><span class="badge badge-amber">' + icon('mnemonic') + '口诀速记</span></div>' +
      '<h1>口诀速记</h1><p class="page-sub">汇总全部章节的记忆口诀与考点卡摘要，按篇分组。点击「打印」可生成干净的纸质复习版。</p>' +
      '<div class="page-head-actions"><button class="btn btn-primary" type="button" data-action="print">' + icon('printer') + '打印 / 保存为 PDF</button></div></header>';
    if (!groups) {
      return '<div class="page mnemonics-page">' + head + '<div class="empty-state card"><div class="empty-ic">' + icon('book') + '</div><h2>口诀整理中</h2><p>章节内容陆续上线后，口诀与考点摘要会自动汇总到这里。</p></div></div>';
    }
    return '<div class="page mnemonics-page">' + head + groups + '</div>';
  }

  /* ============================================================
   * 页面：全文搜索（章节/小节/正文/考点）
   * ============================================================ */
  function blockPlainText(b) {
    if (!b || !b.t) return '';
    switch (b.t) {
      case 'p': case 'formula': return stripTags(b.html);
      case 'h3': return String(b.text || '');
      case 'list': return (Array.isArray(b.items) ? b.items : []).map(stripTags).join(' ');
      case 'table': {
        var rows = (Array.isArray(b.head) ? b.head : []).concat();
        (Array.isArray(b.rows) ? b.rows : []).forEach(function (r) { rows = rows.concat(Array.isArray(r) ? r : []); });
        return rows.map(stripTags).join(' ');
      }
      case 'key': case 'warn': case 'tip':
        return (b.title ? stripTags(b.title) + ' ' : '') + stripTags(b.html);
      case 'steps': return (Array.isArray(b.items) ? b.items : []).map(function (it) { return (it.title || '') + ' ' + stripTags(it.html); }).join(' ');
      case 'demo': return stripTags(b.caption || '');
      default: return '';
    }
  }
  function sectionPlainText(sec) {
    var parts = [];
    (sec.blocks || []).forEach(function (b) {
      if (b && b.t !== 'svg') {
        var t = blockPlainText(b);
        if (t) parts.push(t);
      }
    });
    return parts.join(' ');
  }
  function makeSnippet(text, query) {
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t) return '';
    var ql = query.toLowerCase();
    var pos = t.toLowerCase().indexOf(ql);
    var start = Math.max(0, pos < 0 ? 0 : pos - 36);
    var end = Math.min(t.length, start + 110);
    var seg = t.slice(start, end);
    var p2 = seg.toLowerCase().indexOf(ql);
    var mid;
    if (p2 >= 0) {
      mid = esc(seg.slice(0, p2)) + '<mark>' + esc(seg.slice(p2, p2 + query.length)) + '</mark>' + esc(seg.slice(p2 + query.length));
    } else mid = esc(seg);
    return (start > 0 ? '…' : '') + mid + (end < t.length ? '…' : '');
  }
  function searchAll(query) {
    var q = String(query || '').trim().toLowerCase();
    var hits = [];
    if (!q) return hits;
    var seen = Object.create(null);
    chapters.forEach(function (ch) {
      var chapterHay = (ch.title || '') + ' ' + stripTags(ch.intro || '');
      if (chapterHay.toLowerCase().indexOf(q) >= 0) {
        seen[ch.id + '|chapter'] = 1;
        hits.push({ kind: 'chapter', ch: ch, sec: null, snippet: makeSnippet(stripTags(ch.intro || '') || ch.title, query) });
      }
      (ch.sections || []).forEach(function (sec) {
        var body = sectionPlainText(sec);
        var hay = (sec.title || '') + ' ' + body;
        if (hay.toLowerCase().indexOf(q) >= 0) {
          var dk = ch.id + '|' + sec.id;
          if (!seen[dk]) {
            seen[dk] = 1;
            hits.push({ kind: 'section', ch: ch, sec: sec, snippet: makeSnippet(body || sec.title, query) });
          }
        }
        (sec.blocks || []).forEach(function (b) {
          if (!b || b.t !== 'key') return;
          var keyText = (b.title ? stripTags(b.title) + ' ' : '') + stripTags(b.html || '');
          if (keyText.toLowerCase().indexOf(q) >= 0) {
            var kk = ch.id + '|' + sec.id + '|key';
            if (!seen[kk]) {
              seen[kk] = 1;
              hits.push({ kind: 'key', ch: ch, sec: sec, snippet: makeSnippet(keyText, query) });
            }
          }
        });
      });
    });
    return hits;
  }

  function pageSearch(query) {
    var q = String(query || '').trim();
    var hits = q ? searchAll(q) : [];
    var results;
    if (!q) {
      results = '<div class="search-hint card reveal"><div class="empty-ic">' + icon('search') + '</div>' +
        '<h2>搜索全站内容</h2><p>支持按章节标题、小节标题、正文、考点卡关键词检索，例如：</p>' +
        '<div class="search-terms">' + ['安全电压', '接地电阻', '漏电保护器', '触电急救', '星三角起动', '导线颜色'].map(function (t) {
          return '<a class="chip chip-link" href="#/search?q=' + encodeURIComponent(t) + '">' + esc(t) + '</a>';
        }).join('') + '</div></div>';
    } else if (!hits.length) {
      results = '<div class="empty-state card reveal"><div class="empty-ic">' + icon('search') + '</div>' +
        '<h2>没有找到相关内容</h2><p>没有与「<b>' + esc(q) + '</b>」匹配的章节、小节或考点，试试更短的关键词。</p>' +
        '<div class="empty-actions"><a class="btn btn-primary" href="#/">' + icon('home') + '返回首页</a></div></div>';
    } else {
      var kindText = { chapter: '章节', section: '小节', key: '考点' };
      results = '<div class="search-summary"><b>' + hits.length + '</b> 条结果 · 关键词「' + esc(q) + '」</div><div class="search-results">' +
        hits.map(function (h) {
          var anchor = h.kind === 'chapter' ? '' : (h.sec ? h.sec.id : '');
          var href = '#/chapter/' + h.ch.id;
          var title = h.kind === 'chapter' ? h.ch.title : (h.kind === 'key' ? (h.sec ? h.sec.title : h.ch.title) : (h.sec ? h.sec.title : ''));
          return '<a class="search-result card reveal" href="' + href + '" data-chapter="' + escAttr(h.ch.id) + '"' + (anchor ? ' data-anchor="' + escAttr(anchor) + '"' : '') + '>' +
            '<div class="sr-head"><span class="sr-kind sr-' + h.kind + '">' + kindText[h.kind] + '</span>' +
            '<span class="sr-ch">第 ' + h.ch.num + ' 章 ' + esc(h.ch.title) + '</span></div>' +
            '<h3 class="sr-title">' + esc(title || h.ch.title) + '</h3>' +
            '<p class="sr-snippet">' + h.snippet + '</p>' +
            '<span class="sr-jump">跳转定位 ' + icon('arrowRight') + '</span></a>';
        }).join('') + '</div>';
    }
    return '<div class="page search-page">' +
      '<nav class="breadcrumb" aria-label="面包屑"><a href="#/">' + icon('home') + '<span>首页</span></a><span class="sep">/</span><span class="current">搜索</span></nav>' +
      '<header class="page-head search-head reveal"><h1>搜索</h1>' +
      '<form class="page-search-form" data-form="search" role="search">' + icon('search') +
      '<input id="page-search-input" type="search" name="q" autocomplete="off" placeholder="输入关键词，如：安全电压 / 接地电阻 / 星三角" aria-label="站内搜索" value="' + escAttr(q) + '">' +
      '<button class="btn btn-primary" type="submit">搜索</button></form>' +
      (q ? '<p class="search-echo">当前关键词：<b>' + esc(q) + '</b></p>' : '') + '</header>' + results + '</div>';
  }

  /* ============================================================
   * 交互：事件委托、快捷键、主题/滚动
   * ============================================================ */
  function closest(node, selector) {
    while (node && node.nodeType === 1) {
      if (node.matches && node.matches(selector)) return node;
      node = node.parentElement;
    }
    return null;
  }

  function onDocumentClick(e) {
    var target = e.target;
    if (!target || !target.nodeType) return;

    /* 练习卡片选项 */
    var optBtn = closest(target, '.q-card .q-opt');
    if (optBtn) {
      gradeQuestionCard(closest(optBtn, '.q-card'), optBtn);
      return;
    }
    /* 考试选项 */
    var examOpt = closest(target, '#exam-question .exam-opt');
    if (examOpt && exam.phase === 'running') {
      var q = exam.questions[exam.index];
      if (q) {
        var raw = examOpt.getAttribute('data-value');
        exam.answers[q.id] = q.type === 'judge' ? raw === 'true' : Number(raw);
        renderExamQuestion();
        renderExamSheet();
      }
      return;
    }
    /* 搜索/目录锚点跳转 */
    var anchorLink = closest(target, 'a[data-anchor]');
    if (anchorLink) {
      e.preventDefault();
      var anchor = anchorLink.getAttribute('data-anchor');
      var chapterId = anchorLink.getAttribute('data-chapter');
      if (chapterId) navigateChapter(chapterId, anchor);
      else if (currentRoute.name === 'chapter') scrollToAnchor(anchor);
      return;
    }
    /* 顶栏「模拟考」在考试进行中/成绩页时回到考试首页 */
    var examLink = closest(target, 'a.exam-btn');
    if (examLink && currentRoute.name === 'exam' && exam.phase !== 'idle') {
      e.preventDefault();
      if (exam.phase === 'running') {
        showConfirm({
          title: '放弃本次考试？',
          body: '<p>当前已作答的内容将丢失，返回考试首页后可以重新开始。</p>',
          confirmText: '放弃考试',
          danger: true,
          onConfirm: function () { resetExam(); renderApp({ scroll: 'top' }); }
        });
      } else {
        resetExam();
        renderApp({ scroll: 'top' });
      }
      return;
    }
    /* 行为按钮 */
    var actionEl = closest(target, '[data-action]');
    if (actionEl) {
      e.preventDefault();
      handleAction(actionEl.getAttribute('data-action'), actionEl, e);
      return;
    }
    /* 抽屉内链接点击后自动关闭 */
    if (document.body.classList.contains('nav-open') && closest(target, '#sidebar a')) closeDrawer();
  }

  function handleAction(action, el, e) {
    var chapterId;
    switch (action) {
      case 'toggle-nav': toggleDrawer(); break;
      case 'close-nav': closeDrawer(); break;
      case 'theme': themeNext(); break;
      case 'go-top':
        try { window.scrollTo({ top: 0, behavior: prefersReduced() ? 'auto' : 'smooth' }); } catch (err) { window.scrollTo(0, 0); }
        break;
      case 'mark-done':
        chapterId = el.getAttribute('data-chapter');
        if (!chapterId) break;
        var nowDone = toggleCompleted(chapterId);
        refreshCompleteUI(chapterId, nowDone);
        var hint = document.getElementById('read-hint');
        if (hint && nowDone) hint.classList.remove('show');
        break;
      case 'dismiss-hint':
        var rh = document.getElementById('read-hint');
        if (rh) { rh.classList.remove('show'); rh.style.display = 'none'; }
        break;
      case 'retry-demo': {
        var slot = closest(el, '[data-demo-slot]');
        if (slot) mountDemoSlot(slot);
        break;
      }
      case 'print': window.print(); break;
      case 'clear-wrong':
        showConfirm({
          title: '清空错题本？',
          body: '<p>将移除全部 <b>' + wrongTotal() + '</b> 道错题记录，此操作不可撤销。</p>',
          confirmText: '确认清空',
          danger: true,
          onConfirm: function () {
            store.wrong = {};
            saveStore();
            renderApp({ scroll: 'none', focus: false });
            showToast('错题本已清空');
          }
        });
        break;
      case 'exam-start': startExam(); break;
      case 'exam-home':
        resetExam();
        renderApp({ scroll: 'top' });
        break;
      case 'exam-prev': if (exam.phase === 'running') examMove(-1); break;
      case 'exam-next': if (exam.phase === 'running') examMove(1); break;
      case 'exam-mark': {
        if (exam.phase !== 'running') break;
        var cq = exam.questions[exam.index];
        if (!cq) break;
        exam.marked[cq.id] = !exam.marked[cq.id];
        renderExamQuestion();
        renderExamSheet();
        break;
      }
      case 'exam-jump': {
        if (exam.phase !== 'running') break;
        var idx = Number(el.getAttribute('data-index'));
        if (isNaN(idx)) break;
        exam.index = clamp(idx, 0, exam.questions.length - 1);
        renderExamQuestion();
        renderExamSheet();
        document.body.classList.remove('exam-sheet-open');
        scrollExamTop();
        break;
      }
      case 'exam-sheet': {
        var sheet = document.getElementById('exam-sheet');
        if (window.innerWidth > 820) {
          if (sheet) {
            try { sheet.scrollIntoView({ behavior: prefersReduced() ? 'auto' : 'smooth', block: 'start' }); } catch (err) { sheet.scrollIntoView(); }
          }
        } else {
          document.body.classList.toggle('exam-sheet-open');
        }
        break;
      }
      case 'exam-submit': askSubmit(); break;
      default: break;
    }
  }

  function refreshCompleteUI(chapterId, done) {
    var sidebar = document.getElementById('sidebar');
    if (sidebar) sidebar.innerHTML = sidebarHTML(chapterId);
    var card = document.getElementById('chapter-complete');
    if (card) {
      card.classList.toggle('is-done', done);
      var btn = card.querySelector('[data-action="mark-done"]');
      if (btn) {
        btn.className = 'btn ' + (done ? 'btn-ghost' : 'btn-primary');
        btn.innerHTML = icon(done ? 'refresh' : 'check') + '<span>' + (done ? '取消已学完' : '标记已学完') + '</span>';
      }
      var info = card.querySelector('.complete-info');
      if (info) {
        info.innerHTML = icon(done ? 'check' : 'target') +
          '<div><h2>' + (done ? '本章已学完' : '学完这一章了吗？') + '</h2><p>' +
          (done ? '已计入总进度，点击按钮可取消标记。' : '标记后计入总进度，之后可以随时取消。') + '</p></div>';
      }
    }
    var metaDone = document.querySelector('.chapter-meta-done');
    if (metaDone) {
      metaDone.classList.toggle('on', done);
      metaDone.innerHTML = icon('check') + (done ? '已学完' : '未学完');
    }
  }

  function onSubmit(e) {
    var form = e.target;
    if (!form || !form.matches || !form.matches('[data-form="search"]')) return;
    e.preventDefault();
    var input = form.querySelector('input[name="q"]');
    var q = input ? String(input.value || '').trim() : '';
    if (input) input.blur();
    goto('#/search' + (q ? '?q=' + encodeURIComponent(q) : ''));
  }

  function onKeydown(e) {
    if (e.key === 'Escape') {
      if (modalEl) { closeModal(); return; }
      if (document.body.classList.contains('nav-open')) {
        closeDrawer();
        var menuBtn = document.querySelector('.menu-btn');
        if (menuBtn) menuBtn.focus();
        return;
      }
      if (document.body.classList.contains('exam-sheet-open')) { document.body.classList.remove('exam-sheet-open'); return; }
    }
    if (modalEl) { modalKeydown(e); return; }
    var tag = document.activeElement && document.activeElement.tagName;
    if (currentRoute.name === 'exam' && exam.phase === 'running' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
      if (e.key === 'ArrowRight') { e.preventDefault(); examMove(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); examMove(-1); }
    }
  }

  var scrollTicking = false;
  function onScroll() {
    if (scrollTicking) return;
    scrollTicking = true;
    window.requestAnimationFrame(function () { scrollTicking = false; syncScrollUI(); });
  }
  function onResize() {
    if (window.innerWidth > 1024) closeDrawer();
    syncScrollUI();
  }
  function onHashChange() { renderApp({ focus: true }); }

  function ensureChrome() {
    if (!document.getElementById('read-progress')) {
      var rp = document.createElement('div');
      rp.id = 'read-progress';
      rp.setAttribute('aria-hidden', 'true');
      rp.innerHTML = '<span></span>';
      document.body.appendChild(rp);
    }
    if (!document.getElementById('back-top')) {
      var bt = document.createElement('button');
      bt.id = 'back-top';
      bt.className = 'back-top';
      bt.type = 'button';
      bt.setAttribute('data-action', 'go-top');
      bt.setAttribute('aria-label', '返回顶部');
      bt.innerHTML = icon('arrowUp');
      document.body.appendChild(bt);
    }
    var scrim = document.getElementById('scrim');
    if (scrim) scrim.addEventListener('click', closeDrawer);
  }

  /* ============================================================
   * 初始化（DOMContentLoaded：全部数据已注册）
   * ============================================================ */
  function init() {
    var app = document.getElementById('app');
    if (!app || app.getAttribute('data-dg-ready') === '1') return;
    app.setAttribute('data-dg-ready', '1');

    loadStore();
    chapters = DG.chapters.slice().sort(function (a, b) { return (Number(a.num) || 0) - (Number(b.num) || 0); });
    qmap = Object.create(null);
    DG.questions.forEach(function (q) { if (q && q.id) qmap[q.id] = q; });

    applyTheme();
    if (window.matchMedia) {
      var darkMq = window.matchMedia('(prefers-color-scheme: dark)');
      if (darkMq && darkMq.addEventListener) {
        darkMq.addEventListener('change', function () { if (store.theme === 'auto') applyTheme(); });
      }
      if (reducedMotionQuery && reducedMotionQuery.addEventListener) {
        reducedMotionQuery.addEventListener('change', function () { /* 由 CSS 媒体查询自动降级 */ });
      }
    }

    ensureChrome();
    document.addEventListener('click', onDocumentClick);
    document.addEventListener('submit', onSubmit);
    document.addEventListener('keydown', onKeydown);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    window.addEventListener('hashchange', onHashChange);
    if (window.addEventListener) {
      window.addEventListener('popstate', function () { renderApp({ focus: false }); });
    }

    if (!window.location.hash || window.location.hash === '#') {
      try { history.replaceState(null, '', '#/'); } catch (e) { /* ignore */ }
    }
    pendingAnchor = '';
    renderApp({ focus: false });
  }

  function boot() {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
    else init();
  }
  boot();

  /* 暴露少量只读调试信息（不改数据契约） */
  window.DGApp = {
    version: '1.0.0',
    route: function () { return currentRoute.name; },
    rerender: function () { renderApp({ scroll: 'none', focus: false }); }
  };
})();
