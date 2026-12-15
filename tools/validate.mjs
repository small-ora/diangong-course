#!/usr/bin/env node
/**
 * 低压电工课程数据校验（SPEC v1 §10 检查项 1–7）
 *
 * 用法：
 *   node tools/validate.mjs                  # 全量校验（CI 门禁）
 *   node tools/validate.mjs --stubs          # 骨架/占位数据：跳过项 2/3 数量断言，仍查注册/script 清单/零外链/16 demo
 *   node tools/validate.mjs --chapters ch01-ch06
 *   node tools/validate.mjs --chapters ch01,ch02,ch03   # 只校验指定章的项 2（跳过跨段 quiz qids / demo 存在性）
 *   node tools/validate.mjs --bank a         # 只校验题库 A（ch01–ch08）的项 3，跳过跨段
 *   node tools/validate.mjs --bank b         # 只校验题库 B（ch09–ch17）的项 3，跳过跨段
 *
 * 仅使用 Node 内置模块；用 vm 沙箱 stub window/document 加载全部 data/demos JS。
 * 任一 FAIL → 退出码 1；参数错误 → 退出码 2。
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ARGS = process.argv.slice(2);

/* ============================================================
 * 常量（SPEC §4 / §5 / §8 / §10）
 * ============================================================ */
const PARTS = ['基础篇', '安全篇', '设备技能篇', '考试篇'];
const CHAPTER_IDS = Array.from({ length: 17 }, (_, i) => 'ch' + String(i + 1).padStart(2, '0'));
const EXPECTED_DEMOS = [
  'ohm-law', 'series-parallel', 'ac-wave',
  'shock-path', 'tn-systems', 'rcd', 'cpr-trainer',
  'motor-rotate', 'self-lock', 'forward-reverse', 'star-delta', 'two-way-switch',
  'multimeter', 'megger', 'wire-colors', 'safety-signs'
];
const EXPECTED_SCRIPTS = [
  'assets/js/app.js',
  ...CHAPTER_IDS.map((id) => `data/chapters/${id}.js`),
  'data/questions/qbank-a.js',
  'data/questions/qbank-b.js',
  'assets/js/demos/circuits.js',
  'assets/js/demos/safety.js',
  'assets/js/demos/motor.js',
  'assets/js/demos/tools.js'
];
const BANK_RANGES = {
  a: { label: '题库 A（ch01–ch08）', min: 1, max: 8, target: 160, judge: 90, single: 70, idMin: 1, idMax: 199 },
  b: { label: '题库 B（ch09–ch17）', min: 9, max: 17, target: 160, judge: 100, single: 75, idMin: 200, idMax: 399 }
};
const Q_BANK_TOTAL = { total: 320, judge: 180, single: 140 };
/* SPEC §14：同步服务是唯一允许的外部端点；项 6 仅放行该 origin，其余外链仍 FAIL */
const SYNC_ORIGIN = 'https://dgsync.zhencheng.win';

/* ============================================================
 * 参数解析
 * ============================================================ */
function die(msg) {
  console.error('[validate] ' + msg);
  console.error('用法: node tools/validate.mjs [--stubs] [--chapters ch01-ch06|ch01,ch02] [--bank a|b]');
  process.exit(2);
}
function parseChapterList(raw) {
  const set = new Set();
  for (const part of String(raw).split(',')) {
    const seg = part.trim();
    if (!seg) continue;
    const range = /^ch?(\d{1,2})\s*[-–—~至]\s*ch?(\d{1,2})$/i.exec(seg);
    if (range) {
      let a = Number(range[1]);
      let b = Number(range[2]);
      if (a > b) { const t = a; a = b; b = t; }
      if (a < 1 || b > 17) die('章节范围超出 ch01–ch17: ' + seg);
      for (let n = a; n <= b; n++) set.add('ch' + String(n).padStart(2, '0'));
      continue;
    }
    const single = /^ch?(\d{1,2})$/i.exec(seg);
    if (single) {
      const n = Number(single[1]);
      if (n < 1 || n > 17) die('章节编号超出 ch01–ch17: ' + seg);
      set.add('ch' + String(n).padStart(2, '0'));
      continue;
    }
    die('无法解析 --chapters 参数: ' + seg);
  }
  if (!set.size) die('--chapters 未指定任何章节');
  return Array.from(set).sort();
}

let stubs = false;
let chaptersFilter = null;
let bankMode = null;
for (let i = 0; i < ARGS.length; i++) {
  const a = ARGS[i];
  if (a === '--stubs') stubs = true;
  else if (a === '--chapters') {
    if (!ARGS[i + 1]) die('--chapters 缺少取值');
    chaptersFilter = parseChapterList(ARGS[++i]);
  } else if (a.startsWith('--chapters=')) {
    chaptersFilter = parseChapterList(a.slice('--chapters='.length));
  } else if (a === '--bank') {
    if (!ARGS[i + 1]) die('--bank 缺少取值（a|b）');
    bankMode = String(ARGS[++i]).toLowerCase();
    if (bankMode !== 'a' && bankMode !== 'b') die('--bank 只支持 a 或 b');
  } else if (a.startsWith('--bank=')) {
    bankMode = a.slice('--bank='.length).toLowerCase();
    if (bankMode !== 'a' && bankMode !== 'b') die('--bank 只支持 a 或 b');
  } else if (a === '-h' || a === '--help') {
    console.log('用法: node tools/validate.mjs [--stubs] [--chapters ch01-ch06] [--bank a|b]');
    process.exit(0);
  } else {
    die('未知参数: ' + a);
  }
}
if (chaptersFilter && bankMode) die('--chapters 与 --bank 不能同时使用');
const MODE = stubs ? 'stubs' : chaptersFilter ? 'chapters' : bankMode ? 'bank' : 'full';
const MODE_LABEL = {
  full: '全量校验',
  stubs: '占位/骨架模式（--stubs：跳过项 2/3 数量断言）',
  chapters: '分段校验（--chapters：仅项 2 指定章）',
  bank: '分段校验（--bank ' + (bankMode || '') + '：仅项 3 对应题库）'
}[MODE];

/* ============================================================
 * 工具函数
 * ============================================================ */
const results = [];   /* { item, status: PASS|FAIL|SKIP, detail } */
const warnings = [];
function warn(msg) { warnings.push(msg); }
function addResult(item, status, detail) { results.push({ item, status, detail }); }
function stripTags(html) {
  return String(html == null ? '' : html)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|li|h[1-6]|tr|div|section|figure|blockquote)>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}
function textLen(html) { return stripTags(html).replace(/\s+/g, '').length; }
function blockText(b) {
  if (!b || !b.t) return '';
  switch (b.t) {
    case 'p': case 'formula': return stripTags(b.html);
    case 'h3': return String(b.text || '');
    case 'list': return (Array.isArray(b.items) ? b.items : []).map(stripTags).join(' ');
    case 'key': case 'warn': case 'tip': return (b.title ? stripTags(b.title) + ' ' : '') + stripTags(b.html);
    case 'steps': return (Array.isArray(b.items) ? b.items : []).map((it) => (it.title || '') + ' ' + stripTags(it.html)).join(' ');
    case 'quiz': return '';
    default: return '';
  }
}
function chapterBodyText(ch) {
  const parts = [];
  for (const sec of ch.sections || []) {
    for (const b of sec.blocks || []) {
      if (!b) continue;
      if (b.t === 'table' || b.t === 'svg' || b.t === 'demo' || b.t === 'quiz') continue;
      const t = blockText(b);
      if (t) parts.push(t);
    }
  }
  return parts.join(' ');
}
function walkFiles(dir, ext, acc) {
  if (!existsSync(dir)) return acc;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walkFiles(p, ext, acc);
    else if (name.endsWith(ext)) acc.push(p);
  }
  return acc;
}
function rel(p) { return relative(ROOT, p).split('\\').join('/'); }
function shortList(arr, max = 8) {
  if (!arr.length) return '';
  const shown = arr.slice(0, max);
  return shown.join('；') + (arr.length > max ? `；等 ${arr.length} 项` : '');
}

/* ============================================================
 * 沙箱加载（项 1 的基础）
 * ============================================================ */
const sandbox = {};
const elementStub = () => ({
  style: {},
  dataset: {},
  innerHTML: '',
  textContent: '',
  className: '',
  classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
  setAttribute() {}, getAttribute() { return null; }, removeAttribute() {},
  addEventListener() {}, removeEventListener() {},
  appendChild() {}, removeChild() {}, insertBefore() {}, remove() {},
  querySelector() { return null; }, querySelectorAll() { return []; },
  closest() { return null; },
  focus() {}, blur() {}, scrollIntoView() {}
});
const documentStub = {
  readyState: 'loading',
  title: '',
  documentElement: elementStub(),
  body: elementStub(),
  head: elementStub(),
  addEventListener() {}, removeEventListener() {},
  getElementById() { return null; },
  querySelector() { return null; },
  querySelectorAll() { return []; },
  createElement() { return elementStub(); },
  createTextNode() { return elementStub(); },
  createDocumentFragment() { return elementStub(); }
};
Object.assign(sandbox, {
  window: sandbox,
  self: sandbox,
  globalThis: sandbox,
  document: documentStub,
  console: { log() {}, info() {}, warn() {}, error() {}, debug() {} },
  location: { hash: '', href: 'file:///index.html', pathname: '/index.html', search: '' },
  history: { replaceState() {}, pushState() {}, back() {} },
  navigator: { userAgent: 'node-validate', language: 'zh-CN' },
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {}, clear() {} },
  sessionStorage: { getItem() { return null; }, setItem() {}, removeItem() {}, clear() {} },
  matchMedia(query) {
    return {
      matches: false, media: String(query || ''),
      addEventListener() {}, removeEventListener() {},
      addListener() {}, removeListener() {}
    };
  },
  IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } },
  ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
  MutationObserver: class { observe() {} disconnect() {} takeRecords() { return []; } },
  requestAnimationFrame(fn) { return 0; },
  cancelAnimationFrame() {},
  setTimeout() { return 0; },
  clearTimeout() {},
  setInterval() { return 0; },
  clearInterval() {},
  performance: { now() { return Date.now(); } },
  URLSearchParams,
  URL,
  fetch() { return Promise.resolve({ ok: false, json: () => Promise.resolve({}) }); },
  alert() {}, confirm() { return false; }, prompt() { return null; }, print() {},
  addEventListener() {}, removeEventListener() {}
});
vm.createContext(sandbox);
const sharedWindow = sandbox;

function childContext() {
  const child = Object.create(sandbox);
  vm.createContext(child);
  return child;
}
const loadErrors = [];
function runFile(relPath, ctx) {
  const abs = join(ROOT, relPath);
  if (!existsSync(abs)) {
    loadErrors.push({ file: relPath, message: '文件不存在' });
    return;
  }
  try {
    vm.runInContext(readFileSync(abs, 'utf8'), ctx, { filename: relPath, timeout: 10000 });
  } catch (err) {
    loadErrors.push({ file: relPath, message: err && err.message ? err.message : String(err) });
  }
}

/* 1) app.js（定义注册 API） */
runFile('assets/js/app.js', sandbox);
/* 2) 17 章章节数据 */
for (const id of CHAPTER_IDS) runFile(`data/chapters/${id}.js`, childContext());
/* 3) 两个题库 */
runFile('data/questions/qbank-a.js', childContext());
runFile('data/questions/qbank-b.js', childContext());
/* 4) 四个演示文件 */
for (const f of ['circuits', 'safety', 'motor', 'tools']) runFile(`assets/js/demos/${f}.js`, childContext());

const win = sharedWindow;
const DG = win.DG && typeof win.DG === 'object' ? win.DG : { chapters: [], questions: [], demos: {} };
let chapters = Array.isArray(DG.chapters) ? DG.chapters : [];
const questions = Array.isArray(DG.questions) ? DG.questions : [];
const demos = DG.demos && typeof DG.demos === 'object' ? DG.demos : {};
const qmap = new Map();
for (const q of questions) if (q && q.id) qmap.set(q.id, q);

/* ============================================================
 * 项 1：脚本加载与注册 API
 * ============================================================ */
{
  const errors = [];
  if (typeof win.registerChapter !== 'function') errors.push('window.registerChapter 未定义');
  if (typeof win.registerQuestions !== 'function') errors.push('window.registerQuestions 未定义');
  if (typeof win.registerDemo !== 'function') errors.push('window.registerDemo 未定义');
  if (!win.DG) errors.push('window.DG 未定义');
  for (const e of loadErrors) errors.push(`${e.file}: ${e.message}`);
  const demoIds = Object.keys(demos);
  const detail = `${chapters.length} 章 / ${questions.length} 题 / ${demoIds.length} 演示${stubs ? '（占位数据）' : ''}`;
  if (errors.length) addResult(1, 'FAIL', `${detail}；${shortList(errors, 6)}`);
  else addResult(1, 'PASS', detail);
}

/* ============================================================
 * 项 2：章节结构（全量 / --chapters；--stubs / --bank 跳过）
 * ============================================================ */
function checkChapterStructure(only) {
  const errors = [];
  const target = only ? chapters.filter((ch) => ch && only.includes(ch.id)) : chapters;
  const seen = new Set();
  let bodyTotal = 0;
  for (const ch of target) {
    const tag = ch && ch.id ? ch.id : '(无 id 章节)';
    if (!ch || typeof ch !== 'object') { errors.push('章节对象非法'); continue; }
    if (seen.has(ch.id)) errors.push(`${tag}: id 重复`);
    seen.add(ch.id);
    if (!/^ch\d{2}$/.test(String(ch.id))) errors.push(`${tag}: id 格式应为 chNN`);
    if (!Number.isInteger(ch.num) || ch.num < 1 || ch.num > 17) errors.push(`${tag}: num 非法`);
    if (String(ch.id) !== 'ch' + String(ch.num).padStart(2, '0')) errors.push(`${tag}: id 与 num 不一致`);
    if (!PARTS.includes(ch.part)) errors.push(`${tag}: part 非法（${ch.part}）`);
    if (!ch.title || typeof ch.title !== 'string') errors.push(`${tag}: 缺少 title`);
    if (!Number.isFinite(Number(ch.minutes)) || Number(ch.minutes) <= 0) errors.push(`${tag}: minutes 非法`);
    if (!Number.isInteger(ch.weight) || ch.weight < 1 || ch.weight > 3) errors.push(`${tag}: weight 非法`);
    if (!Array.isArray(ch.sections) || ch.sections.length < 4) errors.push(`${tag}: section 不足 4 个（${Array.isArray(ch.sections) ? ch.sections.length : 0}）`);
    if (!Array.isArray(ch.mnemonics) || ch.mnemonics.length < 1) errors.push(`${tag}: mnemonics 不足 1 条`);
    else if (!ch.mnemonics.some((m) => m && textLen(m.text) >= 4)) errors.push(`${tag}: mnemonics 内容为空`);
    const body = chapterBodyText(ch);
    const bodyLen = body.replace(/\s+/g, '').length;
    bodyTotal += bodyLen;
    if (bodyLen < 2000) errors.push(`${tag}: 正文 ${bodyLen} 字 < 2000`);
    let keys = 0, warns = 0, demosRef = 0, tables = 0, svgs = 0;
    const secIds = new Set();
    for (const sec of ch.sections || []) {
      if (!sec || !sec.id) { errors.push(`${tag}: 存在无 id 的 section`); continue; }
      if (secIds.has(sec.id)) errors.push(`${tag}: section id 重复 ${sec.id}`);
      secIds.add(sec.id);
      if (!sec.title) errors.push(`${tag}/${sec.id}: 缺少小节标题`);
      for (const b of sec.blocks || []) {
        if (!b || !b.t) { errors.push(`${tag}/${sec.id}: 存在无类型 block`); continue; }
        if (b.t === 'key') keys++;
        else if (b.t === 'warn') warns++;
        else if (b.t === 'demo') { demosRef++; if (!b.id) errors.push(`${tag}/${sec.id}: demo block 缺少 id`); }
        else if (b.t === 'table') tables++;
        else if (b.t === 'svg') svgs++;
        else if (b.t === 'quiz' && (!Array.isArray(b.qids) || !b.qids.length)) errors.push(`${tag}/${sec.id}: quiz 缺少 qids`);
      }
    }
    if (keys < 2) errors.push(`${tag}: key 考点卡 ${keys} 个 < 2`);
    if (warns < 1) errors.push(`${tag}: warn 安全警告卡 ${warns} 个 < 1`);
    // §5.3 附加内容量（以 WARN 提示，不阻塞 §10 项 2）
    const allowNoDemo = ch.id === 'ch16' || ch.id === 'ch17';
    if (tables < 1 && svgs < 1) warn(`${tag}: 建议至少 1 个 table 或 svg（§5.3）`);
    if (!demosRef && !allowNoDemo) warn(`${tag}: 建议至少引用 1 个 demo（§5.3）`);
    if (!Array.isArray(ch.goals) || ch.goals.length < 3) warn(`${tag}: goals 建议 3–5 条`);
    if (!Array.isArray(ch.summary) || ch.summary.length < 3) warn(`${tag}: summary 建议 3–6 条`);
    if (!ch.intro || textLen(ch.intro) < 20) warn(`${tag}: intro 建议 40–80 字`);
  }
  if (!only) {
    if (chapters.length !== 17) errors.push(`章节总数 ${chapters.length} ≠ 17`);
    const nums = chapters.map((c) => Number(c.num)).sort((a, b) => a - b);
    const expectedNums = Array.from({ length: 17 }, (_, i) => i + 1);
    if (JSON.stringify(nums) !== JSON.stringify(expectedNums)) errors.push(`num 不连续：${nums.join(',')}`);
    for (const id of CHAPTER_IDS) if (!chapters.some((c) => c && c.id === id)) errors.push(`缺少章节 ${id}`);
    const ids = chapters.map((c) => c && c.id);
    const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
    if (dup.length) errors.push(`重复章节 id：${Array.from(new Set(dup)).join(',')}`);
  }
  const detail = `${target.length} 章通过${only ? '（指定范围）' : ''}；正文合计 ${bodyTotal} 字，平均 ${target.length ? Math.round(bodyTotal / target.length) : 0} 字/章`;
  addResult(2, errors.length ? 'FAIL' : 'PASS', errors.length ? `${detail}；${shortList(errors, 10)}` : detail);
}

/* ============================================================
 * 项 3：题库（全量 / --bank；--stubs / --chapters 跳过）
 * ============================================================ */
function bankQuestions(bank) {
  if (!bank) return questions.slice();
  const r = BANK_RANGES[bank];
  return questions.filter((q) => {
    const ch = chapters.find((c) => c && q && c.id === q.chapter);
    const num = ch ? Number(ch.num) : Number(String(q && q.chapter || '').replace(/\D/g, ''));
    return num >= r.min && num <= r.max;
  });
}
function checkQuestionBank(scopeBank) {
  const errors = [];
  const list = bankQuestions(scopeBank);
  const classes = list.filter((q) => q && q.type === 'judge');
  const singles = list.filter((q) => q && q.type === 'single');
  const chapterNums = new Map();
  const idSeen = new Map();
  for (const ch of chapters) if (ch && ch.id) chapterNums.set(ch.id, Number(ch.num));
  const perChapter = new Map();
  const diffCount = { 1: 0, 2: 0, 3: 0 };

  for (const q of list) {
    const tag = q && q.id ? q.id : '(无 id 题目)';
    if (!q || typeof q !== 'object') { errors.push('题目对象非法'); continue; }
    if (!q.id || typeof q.id !== 'string') { errors.push('题目缺少字符串 id'); continue; }
    if (idSeen.has(q.id)) errors.push(`${tag}: id 重复（另见 ${idSeen.get(q.id)}）`);
    else idSeen.set(q.id, tag);
    if (!/^q\d{4}$/.test(q.id)) errors.push(`${tag}: id 格式应为 qNNNN`);
    if (q.type !== 'judge' && q.type !== 'single') errors.push(`${tag}: type 非法（${q.type}）`);
    if (!q.stem || textLen(q.stem) < 5) errors.push(`${tag}: 题干为空或过短`);
    if (!q.explain || textLen(q.explain) < 25) errors.push(`${tag}: 解析不足 25 字（${q.explain ? textLen(q.explain) : 0}）`);
    if (!chapterNums.has(q.chapter)) errors.push(`${tag}: chapter 引用不存在（${q.chapter}）`);
    if (q.difficulty === undefined) warn(`${tag}: 缺少 difficulty`);
    else if (![1, 2, 3].includes(Number(q.difficulty))) errors.push(`${tag}: difficulty 非法（${q.difficulty}）`);
    else diffCount[Number(q.difficulty)]++;
    if (q.type === 'judge') {
      if (typeof q.answer !== 'boolean') errors.push(`${tag}: 判断题 answer 必须为布尔值`);
    } else if (q.type === 'single') {
      if (!Array.isArray(q.options) || q.options.length !== 4) errors.push(`${tag}: 单选题 options 必须为 4 项（当前 ${Array.isArray(q.options) ? q.options.length : 0}）`);
      else {
        const emptyOpt = q.options.findIndex((o) => !o || !String(stripTags(o)).trim());
        if (emptyOpt >= 0) errors.push(`${tag}: 第 ${emptyOpt + 1} 个选项为空`);
        const banned = q.options.findIndex((o) => /以上(都|均)?(对|正确|错|不正确)|都不对|均不正确/.test(String(stripTags(o))));
        if (banned >= 0) errors.push(`${tag}: 选项含"以上都对/都不对"类表述（第 ${banned + 1} 项）`);
      }
      if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) errors.push(`${tag}: 单选题 answer 必须为 0..3 的整数`);
    }
    if (q.chapter) {
      if (!perChapter.has(q.chapter)) perChapter.set(q.chapter, { total: 0, judge: 0, single: 0 });
      const pc = perChapter.get(q.chapter);
      pc.total++;
      if (q.type === 'judge') pc.judge++;
      else if (q.type === 'single') pc.single++;
    }
    if (scopeBank) {
      const r = BANK_RANGES[scopeBank];
      const numMatch = /^q(\d{4})$/.exec(q.id);
      if (numMatch) {
        const n = Number(numMatch[1]);
        if (n < r.idMin || n > r.idMax) warn(`${tag}: 不在 ${r.label} 约定 id 区间 q${String(r.idMin).padStart(4, '0')}–q${String(r.idMax).padStart(4, '0')}`);
      }
    }
  }

  const scopeNums = scopeBank
    ? Array.from({ length: BANK_RANGES[scopeBank].max - BANK_RANGES[scopeBank].min + 1 }, (_, i) => BANK_RANGES[scopeBank].min + i)
    : Array.from({ length: 17 }, (_, i) => i + 1);
  for (const num of scopeNums) {
    const chId = 'ch' + String(num).padStart(2, '0');
    const pc = perChapter.get(chId) || { total: 0, judge: 0, single: 0 };
    if (pc.total < 10) errors.push(`${chId}: 题目 ${pc.total} 道 < 10`);
    if (pc.single < 4) errors.push(`${chId}: 单选题 ${pc.single} 道 < 4`);
  }

  if (!scopeBank) {
    if (list.length < Q_BANK_TOTAL.total) errors.push(`题库总量 ${list.length} < ${Q_BANK_TOTAL.total}`);
    if (classes.length < Q_BANK_TOTAL.judge) errors.push(`判断题 ${classes.length} < ${Q_BANK_TOTAL.judge}`);
    if (singles.length < Q_BANK_TOTAL.single) errors.push(`单选题 ${singles.length} < ${Q_BANK_TOTAL.single}`);
  } else {
    const r = BANK_RANGES[scopeBank];
    if (list.length < r.target) warn(`${r.label}: 当前 ${list.length} 题，低于规划目标 ${r.target} 题`);
    if (classes.length < r.judge) warn(`${r.label}: 判断题 ${classes.length}，低于规划 ${r.judge}`);
    if (singles.length < r.single) warn(`${r.label}: 单选题 ${singles.length}，低于规划 ${r.single}`);
  }

  const scopeText = scopeBank ? BANK_RANGES[scopeBank].label : '全量';
  const detail = `${scopeText}：${list.length} 题（判断 ${classes.length} / 单选 ${singles.length}），覆盖 ${new Set(list.map((q) => q && q.chapter)).size} 章；难度 1:2:3 = ${diffCount[1]}:${diffCount[2]}:${diffCount[3]}`;
  addResult(3, errors.length ? 'FAIL' : 'PASS', errors.length ? `${detail}；${shortList(errors, 12)}` : detail);
}

/* ============================================================
 * 项 4：演示注册与章节引用一致性
 * ============================================================ */
function checkDemoRefs(fullRefs) {
  const errors = [];
  const ids = Object.keys(demos);
  const referencedDemos = new Set();
  for (const id of EXPECTED_DEMOS) if (!ids.includes(id)) errors.push(`缺少演示注册：${id}`);
  const extra = ids.filter((id) => !EXPECTED_DEMOS.includes(id));
  if (extra.length) warn(`存在规格之外的演示 id：${extra.join(', ')}`);
  for (const id of EXPECTED_DEMOS) {
    const def = demos[id];
    if (def && typeof def.mount !== 'function') errors.push(`演示 ${id} 缺少 mount 函数`);
    if (def && !def.title) warn(`演示 ${id} 缺少 title`);
  }
  if (fullRefs) {
    const qids = new Set();
    for (const ch of chapters) {
      for (const sec of ch.sections || []) {
        for (const b of sec.blocks || []) {
          if (!b) continue;
          if (b.t === 'demo' && b.id) {
            referencedDemos.add(b.id);
            if (!demos[b.id]) errors.push(`${ch.id}/${sec.id}: 引用了未注册的演示 ${b.id}`);
          }
          if (b.t === 'quiz' && Array.isArray(b.qids)) for (const qid of b.qids) qids.add(qid);
        }
      }
    }
    for (const qid of qids) if (!qmap.has(qid)) errors.push(`章节 quiz 引用了不存在的题目 ${qid}`);
    /* 反向断言（SPEC §10 项 4 / AC3）：16 个演示每个至少被 1 章引用，缺失即 FAIL */
    for (const id of EXPECTED_DEMOS) {
      if (!referencedDemos.has(id)) errors.push(`演示 ${id} 未被任何章节引用（SPEC §10 项 4 / §5.3：16 demo 均须被章节引用）`);
    }
  }
  const detail = `已注册 ${ids.length} / 16 个演示` +
    (fullRefs ? `；章节 demo/quiz 引用已校验（demo 已引用 ${EXPECTED_DEMOS.filter((id) => referencedDemos.has(id)).length} / 16）` : '');
  addResult(4, errors.length ? 'FAIL' : 'PASS', errors.length ? `${detail}；${shortList(errors, 10)}` : detail);
}

/* ============================================================
 * 项 5：index.html script 清单与文件一一对应
 * ============================================================ */
function checkScriptManifest() {
  const errors = [];
  const indexPath = join(ROOT, 'index.html');
  let html = '';
  try { html = readFileSync(indexPath, 'utf8'); } catch (e) { errors.push('index.html 无法读取'); }
  const scripts = [];
  const scriptRe = /<script\b([^>]*)>/gi;
  let m;
  while ((m = scriptRe.exec(html))) {
    const attrs = m[1] || '';
    const srcM = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs);
    if (srcM) scripts.push(srcM[1].trim());
    else if (!/type\s*=\s*["']application\/(ld\+)?json["']/i.test(attrs)) errors.push('存在无 src 的内联 script');
  }
  if (JSON.stringify(scripts) !== JSON.stringify(EXPECTED_SCRIPTS)) {
    errors.push(`script 清单/顺序与 SPEC §4 不一致（实际 ${scripts.length} 个）`);
    const max = Math.max(scripts.length, EXPECTED_SCRIPTS.length);
    for (let i = 0; i < max; i++) {
      if (scripts[i] !== EXPECTED_SCRIPTS[i]) {
        errors.push(`首个差异 @${i + 1}: 期望 ${EXPECTED_SCRIPTS[i] || '(无)'}，实际 ${scripts[i] || '(无)'}`);
        break;
      }
    }
  }
  for (const src of scripts) {
    if (/^https?:\/\//i.test(src) || /^\/\//.test(src)) errors.push(`外部脚本：${src}`);
    else if (!existsSync(join(ROOT, src))) errors.push(`脚本文件不存在：${src}`);
  }
  const styleM = /<link\b[^>]*\brel\s*=\s*["']stylesheet["'][^>]*\bhref\s*=\s*["']([^"']+)["']/i.exec(html) ||
    /<link\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*\brel\s*=\s*["']stylesheet["']/i.exec(html);
  if (!styleM) errors.push('index.html 缺少 stylesheet link');
  else if (styleM[1].trim() !== 'assets/css/style.css') errors.push(`样式表入口应为 assets/css/style.css（实际 ${styleM[1].trim()}）`);
  else if (!existsSync(join(ROOT, styleM[1].trim()))) errors.push('assets/css/style.css 不存在');

  /* 仓库内 data/** 与 assets/js/demos/** 的 JS 文件必须全部被引用 */
  const jsFiles = walkFiles(join(ROOT, 'data'), '.js', [])
    .concat(walkFiles(join(ROOT, 'assets/js/demos'), '.js', []))
    .map(rel)
    .filter((f) => f.endsWith('.js'));
  for (const f of jsFiles) if (!scripts.includes(f)) errors.push(`未被 index.html 引用的 JS 文件：${f}`);
  const detail = `script ${scripts.length} 个，顺序与 SPEC §4 ${JSON.stringify(scripts) === JSON.stringify(EXPECTED_SCRIPTS) ? '一致' : '不一致'}；样式表入口已校验`;
  addResult(5, errors.length ? 'FAIL' : 'PASS', errors.length ? `${detail}；${shortList(errors, 10)}` : detail);
}

/* ============================================================
 * 项 6：零外链（index / css / js / data；只查资源引用形态）
 * ============================================================ */
function checkNoExternal() {
  const files = [];
  for (const f of ['index.html']) {
    const p = join(ROOT, f);
    if (existsSync(p)) files.push(p);
  }
  for (const f of walkFiles(join(ROOT, 'assets/css'), '.css', [])) files.push(f);
  for (const f of walkFiles(join(ROOT, 'assets/js'), '.js', [])) files.push(f);
  for (const f of walkFiles(join(ROOT, 'data'), '.js', [])) files.push(f);
  const violations = [];
  const allowedSync = [];   /* 按 SPEC §14 白名单放行的同步端点命中记录 */
  const isRemote = (u) => /^(?:https?:)?\/\//i.test(String(u).trim());
  /* SPEC §14：仅放行同步端点 origin（https://dgsync.zhencheng.win）；其余 http(s)/协议相对引用仍 FAIL。
     协议相对 //dgsync.zhencheng.win 以站点 https 上下文解析；http:// 或其它 origin 一律不放行。 */
  const isAllowedSyncUrl = (u) => {
    try {
      const resolved = new URL(String(u).trim(), 'https://diangong.zhencheng.win/');
      return resolved.origin === SYNC_ORIGIN;
    } catch (e) { return false; }
  };
  const scan = (file, src) => {
    const lineOf = (idx) => src.slice(0, idx).split('\n').length;
    const push = (idx, kind, value) => {
      if (!isRemote(value)) return;
      if (isAllowedSyncUrl(value)) {
        allowedSync.push(`${rel(file)}:${lineOf(idx)} [${kind}]`);
        return;
      }
      violations.push(`${rel(file)}:${lineOf(idx)} [${kind}] ${String(value).trim().slice(0, 80)}`);
    };
    /* 文件内声明的绝对 URL 常量（如 SYNC_ENDPOINT = 'https://dgsync.zhencheng.win'）：
       常量本身不是资源引用；若在 fetch()/XHR 表达式中被引用，则按其值走同一白名单判定。 */
    const constUrls = new Map();
    const constRe = /\b(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*=\s*["'`]((?:https?:)?\/\/[^"'`]+)["'`]/g;
    let cm;
    while ((cm = constRe.exec(src))) {
      constUrls.set(cm[1], cm[2]);
      if (isAllowedSyncUrl(cm[2])) allowedSync.push(`${rel(file)}:${lineOf(cm.index)} [sync-endpoint]`);
    }
    const pushExpr = (idx, kind, expr) => {
      /* fetch(...) / XHR.open(...) 的 URL 参数可能是表达式（字符串/模板/拼接）：
         提取其中的绝对 URL 逐个判定；无绝对 URL 时再解析表达式中引用的 URL 常量。 */
      let found = false;
      const urlRe2 = /(?:https?:)?\/\/[^\s"'`)]+/gi;
      let um;
      while ((um = urlRe2.exec(expr))) { found = true; push(idx + um.index, kind, um[0]); }
      if (!found) {
        const identRe = /\b([A-Za-z_$][\w$]*)\b/g;
        let im;
        while ((im = identRe.exec(expr))) {
          if (constUrls.has(im[1])) { found = true; push(idx + im.index, kind, constUrls.get(im[1])); }
        }
      }
      return found;
    };
    let m;
    const attrRe = /\b(?:src|href)\s*=\s*["']([^"']*)["']/gi;
    while ((m = attrRe.exec(src))) push(m.index, 'src/href', m[1]);
    const importRe = /@import\s+(?:url\(\s*)?["']?([^"')\s;]+)/gi;
    while ((m = importRe.exec(src))) push(m.index, '@import', m[1]);
    const urlRe = /url\(\s*["']?([^"')]*)["']?\s*\)/gi;
    while ((m = urlRe.exec(src))) push(m.index, 'url()', m[1]);
    const fetchRe = /fetch\s*\(([^\n]*)/gi;
    while ((m = fetchRe.exec(src))) pushExpr(m.index, 'fetch()', m[1]);
    const xhrRe = /\.open\s*\(\s*["'][A-Z]+["']\s*,\s*([^\n]*)/gi;
    while ((m = xhrRe.exec(src))) pushExpr(m.index, 'XMLHttpRequest', m[1]);
  };
  for (const f of files) {
    try { scan(f, readFileSync(f, 'utf8')); } catch (e) { violations.push(`${rel(f)}: 读取失败 ${e.message}`); }
  }
  const whitelistNote = `已按 SPEC §14 放行同步端点 ${SYNC_ORIGIN}` + (allowedSync.length ? `（命中 ${allowedSync.length} 处）` : '');
  const detail = `扫描 ${files.length} 个文件（index/css/js/data），未发现外部资源引用；${whitelistNote}`;
  addResult(6, violations.length ? 'FAIL' : 'PASS', violations.length ? `发现 ${violations.length} 处外部资源引用（${whitelistNote}）：${shortList(violations, 10)}` : detail);
}

/* ============================================================
 * 项 7：统计摘要
 * ============================================================ */
function summary() {
  const chaptersCount = chapters.length;
  const secCount = chapters.reduce((a, c) => a + (Array.isArray(c.sections) ? c.sections.length : 0), 0);
  let bodyChars = 0;
  const blockCount = { p: 0, h3: 0, list: 0, table: 0, key: 0, warn: 0, tip: 0, formula: 0, svg: 0, demo: 0, quiz: 0, steps: 0 };
  let keys = 0, warns = 0, mnemonics = 0, demoRefs = 0, quizBlocks = 0;
  for (const ch of chapters) {
    bodyChars += chapterBodyText(ch).replace(/\s+/g, '').length;
    mnemonics += Array.isArray(ch.mnemonics) ? ch.mnemonics.length : 0;
    for (const sec of ch.sections || []) {
      for (const b of sec.blocks || []) {
        if (!b || !b.t) continue;
        if (b.t in blockCount) blockCount[b.t]++;
        if (b.t === 'key') keys++;
        if (b.t === 'warn') warns++;
        if (b.t === 'demo') demoRefs++;
        if (b.t === 'quiz') quizBlocks++;
      }
    }
  }
  const judges = questions.filter((q) => q && q.type === 'judge').length;
  const singles = questions.filter((q) => q && q.type === 'single').length;
  const banks = { a: 0, b: 0 };
  for (const q of questions) {
    const n = Number(String((q && q.chapter) || '').replace(/\D/g, ''));
    if (n >= 1 && n <= 8) banks.a++;
    else if (n >= 9 && n <= 17) banks.b++;
  }
  const byChapter = new Map();
  for (const q of questions) {
    if (!q || !q.chapter) continue;
    byChapter.set(q.chapter, (byChapter.get(q.chapter) || 0) + 1);
  }
  const perChapter = Array.from({ length: 17 }, (_, i) => byChapter.get('ch' + String(i + 1).padStart(2, '0')) || 0);
  const demoIds = Object.keys(demos);
  const scripts = (() => {
    try {
      const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
      const re = /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi;
      const arr = [];
      let m;
      while ((m = re.exec(html))) arr.push(m[1]);
      return arr.length;
    } catch (e) { return 0; }
  })();

  addResult(7, 'PASS',
    `章节 ${chaptersCount} / 小节 ${secCount} / 正文 ${bodyChars} 字；` +
    `题型分布 p=${blockCount.p} h3=${blockCount.h3} list=${blockCount.list} table=${blockCount.table} key=${keys} warn=${warns} tip=${blockCount.tip} formula=${blockCount.formula} svg=${blockCount.svg} demo=${demoRefs} quiz=${quizBlocks} steps=${blockCount.steps}`);

  const lines = [];
  lines.push('');
  lines.push('统计摘要');
  lines.push('─'.repeat(64));
  lines.push(`章节：${chaptersCount} 章 / ${secCount} 节 / 正文合计 ${bodyChars} 字${chaptersCount ? `（平均 ${Math.round(bodyChars / chaptersCount)} 字/章）` : ''}`);
  lines.push(`考点卡 ${keys} 个 / 安全警告 ${warns} 个 / 口诀 ${mnemonics} 条 / demo 引用 ${demoRefs} 处`);
  lines.push(`题库：${questions.length} 题（判断 ${judges} / 单选 ${singles}）；题库A ${banks.a} 题 / 题库B ${banks.b} 题`);
  lines.push(`每章题量：${perChapter.join(', ')}`);
  lines.push(`演示：${demoIds.length} / 16 个；index.html script：${scripts} 个`);
  console.log(lines.join('\n'));
}

/* ============================================================
 * 执行
 * ============================================================ */
console.log('低压电工课程数据校验 · 模式：' + MODE_LABEL);
console.log('仓库：' + ROOT);
console.log('─'.repeat(64));

const SKIP = (item, why) => addResult(item, 'SKIP', why);

if (MODE === 'stubs') {
  SKIP(2, '--stubs：跳过章节内容量断言');
  SKIP(3, '--stubs：跳过题库数量断言');
  checkDemoRefs(false);
} else if (MODE === 'chapters') {
  checkChapterStructure(chaptersFilter);
  SKIP(3, '--chapters：跳过跨段题库校验（用 --bank 单独校验）');
  SKIP(4, '--chapters：跳过跨段 quiz qids / demo 存在性校验');
} else if (MODE === 'bank') {
  SKIP(2, '--bank：跳过章节内容校验（内容代理用 --chapters 校验）');
  checkQuestionBank(bankMode);
  SKIP(4, '--bank：跳过跨段 demo / quiz 引用校验（全量模式统一校验）');
} else {
  checkChapterStructure(null);
  checkQuestionBank(null);
  checkDemoRefs(true);
}
checkScriptManifest();
checkNoExternal();
summary();

let fail = 0;
for (const r of results) {
  if (r.status === 'FAIL') fail++;
  console.log(`[${r.status}] ${r.item}. ${r.detail}`);
}
if (warnings.length) {
  console.log('─'.repeat(64));
  console.log(`改进提示（${warnings.length} 项，不影响退出码）：`);
  for (const w of warnings.slice(0, 30)) console.log('  · ' + w);
  if (warnings.length > 30) console.log(`  · …另有 ${warnings.length - 30} 项`);
}
console.log('─'.repeat(64));
const skipped = results.filter((r) => r.status === 'SKIP').length;
console.log(`结果：${fail ? 'FAIL' : 'PASS'}（FAIL ${fail} / SKIP ${skipped} / WARN ${warnings.length}）`);
process.exit(fail ? 1 : 0);
