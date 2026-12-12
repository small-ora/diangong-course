/*!
 * motor.js — 低压电工考证互动课程 · 电动机控制类交互动画（demo-c）
 * 5 个演示：motor-rotate 旋转磁场 / self-lock 接触器自锁 / forward-reverse 正反转互锁 /
 *          star-delta 星三角起动 / two-way-switch 两地控制一盏灯
 *
 * 约定：纯原生 JS、零外部依赖；样式注入 <style> 且所有选择器以 .dg-demo-<id> 前缀作用域；
 *      颜色取 SPEC §6 设计变量并带回退值；mount 自建 DOM 并返回 cleanup；尊重 prefers-reduced-motion。
 * 事实锚点（SPEC §7-12/13/21）：
 *   自锁 = 自身辅助常开触点并联启动按钮；互锁 = 对方辅助常闭触点串入本方线圈回路；
 *   正反转 = 对调任意两相；星-三角起动电流与转矩均为直接起动的 1/3，仅适用正常运行为 △ 接法的电机；
 *   两地控制 = 两只单刀双掷开关，开关控相线。
 */
(function () {
  'use strict';

  var DEMO_IDS = ['motor-rotate', 'self-lock', 'forward-reverse', 'star-delta', 'two-way-switch'];

  /* ============================== 通用工具 ============================== */

  function register(id, def) {
    if (typeof window !== 'undefined' && typeof window.registerDemo === 'function') {
      window.registerDemo(id, def);
      return;
    }
    if (typeof registerDemo === 'function') registerDemo(id, def);
  }

  function mk(tag, cls, html) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (html != null) node.innerHTML = html;
    return node;
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function setPressed(node, on) {
    if (!node) return;
    node.setAttribute('aria-pressed', on ? 'true' : 'false');
    node.classList.toggle('is-active', !!on);
  }

  function setText(root, sel, text) {
    var node = root.querySelector(sel);
    if (node) node.textContent = text;
  }

  function round1(v) { return (Math.round(v * 10) / 10).toFixed(1); }

  /** 一次性清理器：统一管理 rAF / 定时器 / 事件监听，mount 返回的 cleanup 调 dispose。 */
  function createRuntime() {
    var cleanups = [];
    var disposed = false;
    var rt = {
      isDisposed: function () { return disposed; },
      add: function (fn) { if (typeof fn === 'function') cleanups.push(fn); },
      on: function (target, type, fn, opts) {
        if (!target) return;
        target.addEventListener(type, fn, opts);
        rt.add(function () { target.removeEventListener(type, fn, opts); });
      },
      timeout: function (fn, ms) {
        var id = setTimeout(function () { if (!disposed) fn(); }, ms);
        rt.add(function () { clearTimeout(id); });
        return id;
      },
      interval: function (fn, ms) {
        var id = setInterval(function () { if (!disposed) fn(); }, ms);
        rt.add(function () { clearInterval(id); });
        return id;
      },
      frame: function (loop) {
        var id = 0;
        var alive = true;
        var tick = function (t) {
          if (!alive || disposed) return;
          loop(t);
          if (alive && !disposed) id = requestAnimationFrame(tick);
        };
        id = requestAnimationFrame(tick);
        rt.add(function () { alive = false; cancelAnimationFrame(id); });
      },
      dispose: function () {
        if (disposed) return;
        disposed = true;
        for (var i = cleanups.length - 1; i >= 0; i--) {
          try { cleanups[i](); } catch (e) { /* 清理失败不抛出 */ }
        }
        cleanups = [];
      }
    };
    return rt;
  }

  /** 监听 reduced-motion，返回 { reduced, dispose }；不支持 matchMedia 时视为 false。 */
  function watchReduced(cb) {
    var mq = (typeof window !== 'undefined' && window.matchMedia)
      ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var handler = function () { cb(!!(mq && mq.matches)); };
    if (mq) {
      if (mq.addEventListener) mq.addEventListener('change', handler);
      else if (mq.addListener) mq.addListener(handler);
    }
    return {
      reduced: !!(mq && mq.matches),
      dispose: function () {
        if (!mq) return;
        if (mq.removeEventListener) mq.removeEventListener('change', handler);
        else if (mq.removeListener) mq.removeListener(handler);
      }
    };
  }

  function beginMount(host) {
    if (host && typeof host.__dgMotorCleanup === 'function') {
      try { host.__dgMotorCleanup(); } catch (e) { /* 旧实例清理失败不阻塞新实例 */ }
    }
  }

  function finishMount(host, rt) {
    var cleaned = false;
    var cleanup = function () {
      if (cleaned) return;
      cleaned = true;
      rt.dispose();
      try { if (host) host.innerHTML = ''; } catch (e) { /* ignore */ }
      if (host && host.__dgMotorCleanup === cleanup) host.__dgMotorCleanup = null;
    };
    if (host) host.__dgMotorCleanup = cleanup;
    return cleanup;
  }

  /** 通用 SVG 片段工具 */
  function svgText(x, y, str, cls, anchor) {
    return '<text x="' + x + '" y="' + y + '" class="' + (cls || 't-sm') + '" text-anchor="' +
      (anchor || 'middle') + '">' + esc(str) + '</text>';
  }
  function svgLine(x1, y1, x2, y2, cls) {
    return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" class="' +
      (cls || 'w') + '"/>';
  }
  function svgPath(d, cls, extra) {
    return '<path d="' + d + '" class="' + (cls || 'w') + '"' + (extra || '') + '/>';
  }

  /* ============================== 样式 ============================== */

  var COMMON_CSS = [
    '__P__{width:100%;max-width:100%;box-sizing:border-box;color:var(--text,#0F172A);font-size:15px;line-height:1.6}',
    '__P__ *{box-sizing:border-box}',
    '__P__ [hidden]{display:none!important}',
    '__P__ .dg-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 10px}',
    '__P__ .dg-row:last-child{margin-bottom:0}',
    '__P__ .dg-label{font-size:13px;font-weight:600;color:var(--text-dim,#51607A)}',
    '__P__ .dg-btn{min-height:44px;min-width:44px;padding:9px 14px;border:1px solid var(--border,#DCE3EE);border-radius:10px;background:var(--card,#FFFFFF);color:var(--text,#0F172A);font-family:inherit;font-size:14px;line-height:1.25;font-weight:500;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:background .18s,border-color .18s,color .18s}',
    '__P__ .dg-btn:hover{background:var(--bg-soft,#EDF1F8)}',
    '__P__ .dg-btn:focus-visible{outline:2px solid var(--accent,#2563EB);outline-offset:2px}',
    '__P__ .dg-btn.is-active{background:var(--accent,#2563EB);border-color:var(--accent,#2563EB);color:var(--on-strong,#FFFFFF)}',
    '__P__ .dg-btn.is-ok{background:var(--ok,#15803D);border-color:var(--ok,#15803D);color:var(--on-strong,#FFFFFF)}',
    '__P__ .dg-btn.is-danger{background:var(--danger,#B91C1C);border-color:var(--danger,#B91C1C);color:var(--on-strong,#FFFFFF)}',
    '__P__ .dg-btn.is-amber{background:var(--amber,#B45309);border-color:var(--amber,#B45309);color:var(--on-strong,#FFFFFF)}',
    '__P__ .dg-btn[disabled]{opacity:.5;cursor:not-allowed}',
    '__P__ .dg-badge{display:inline-flex;align-items:center;gap:6px;min-height:30px;padding:3px 10px;border:1px solid var(--border,#DCE3EE);border-radius:999px;background:var(--bg-soft,#EDF1F8);color:var(--text-dim,#51607A);font-size:12.5px;line-height:1.4}',
    '__P__ .dg-badge.is-live{background:var(--ok-soft,#E2F4E8);border-color:var(--ok,#15803D);color:var(--ok-ink,#166534)}',
    '__P__ .dg-badge.is-warn{background:var(--amber-soft,#FDF0DC);border-color:var(--amber,#B45309);color:var(--amber-ink,#92400E)}',
    '__P__ .dg-badge.is-danger{background:var(--danger-soft,#FBE7E7);border-color:var(--danger,#B91C1C);color:var(--danger-ink,#991B1B)}',
    '__P__ .dg-slider{display:inline-flex;align-items:center;gap:10px;min-height:44px;font-size:13.5px;font-weight:600;color:var(--text-dim,#51607A)}',
    '__P__ .dg-slider input[type="range"]{width:clamp(120px,34vw,240px);height:44px;margin:0;accent-color:var(--accent,#2563EB);cursor:pointer}',
    '__P__ .dg-slider output{min-width:3.2em;font-variant-numeric:tabular-nums;font-weight:700;color:var(--text,#0F172A)}',
    '__P__ .dg-svg{display:block;width:100%;height:auto;background:var(--card-2,#F8FAFD);border:1px solid var(--border,#DCE3EE);border-radius:12px;overflow:visible}',
    '__P__ .dg-svg text{font-family:inherit;fill:var(--text,#0F172A)}',
    '__P__ .dg-svg .t-sm{font-size:12px}',
    '__P__ .dg-svg .t-xs{font-size:10.5px}',
    '__P__ .dg-svg .t-bold{font-size:12px;font-weight:700}',
    '__P__ .dg-svg .t-dim{fill:var(--text-dim,#51607A)}',
    '__P__ .dg-svg .w{fill:none;stroke:var(--text-dim,#51607A);stroke-width:2;stroke-linecap:round;stroke-linejoin:round}',
    '__P__ .dg-svg .w-l1{stroke:var(--amber,#B45309)}',
    '__P__ .dg-svg .w-l2{stroke:var(--ok,#15803D)}',
    '__P__ .dg-svg .w-l3{stroke:var(--danger,#B91C1C)}',
    '__P__ .dg-svg .w-n{stroke:var(--accent,#2563EB)}',
    '__P__ .dg-svg .w-live{fill:none;stroke:var(--accent,#2563EB);stroke-width:3.5;stroke-linecap:round;stroke-linejoin:round;opacity:0;transition:opacity .15s}',
    '__P__ .dg-svg .w-live.is-on{opacity:1}',
    '__P__ .dg-svg .contact{fill:none;stroke:var(--text,#0F172A);stroke-width:2.5;stroke-linecap:round}',
    '__P__ .dg-svg .contact.is-closed{stroke:var(--ok,#15803D)}',
    '__P__ .dg-svg .term{fill:var(--text-dim,#51607A)}',
    '__P__ .dg-svg .coil{fill:var(--card,#FFFFFF);stroke:var(--text,#0F172A);stroke-width:2.5}',
    '__P__ .dg-svg .coil.is-on{fill:var(--accent-soft,#E3ECFD);stroke:var(--accent,#2563EB)}',
    '__P__ .dg-svg .flow{fill:none;stroke:var(--accent,#2563EB);stroke-width:3;stroke-linecap:round;stroke-dasharray:7 9;opacity:0}',
    '__P__ .dg-svg .flow.is-on{opacity:1;animation:dgMotorFlow 1s linear infinite}',
    '@keyframes dgMotorFlow{to{stroke-dashoffset:-32}}',
    '__P__.is-paused .dg-svg .flow.is-on{animation-play-state:paused}',
    '__P__ .dg-svg .spin{transform-box:fill-box;transform-origin:center}',
    '__P__ .dg-svg .spin.is-running{animation:dgMotorSpin 1.4s linear infinite}',
    '__P__ .dg-svg .spin.is-reverse{animation-direction:reverse}',
    '__P__.is-paused .dg-svg .spin.is-running{animation-play-state:paused}',
    '@keyframes dgMotorSpin{to{transform:rotate(360deg)}}',
    '__P__ .dg-svg [data-press]{cursor:pointer}',
    '__P__ .dg-svg [data-press]:focus-visible{outline:2px solid var(--accent,#2563EB);outline-offset:1px}',
    '__P__ .dg-explain{margin:10px 0 0;padding:10px 12px;border-left:3px solid var(--accent,#2563EB);background:var(--card-2,#F8FAFD);border-radius:8px;font-size:13.5px;min-height:46px}',
    '__P__ .dg-note{margin:10px 0 0;padding:10px 12px;border:1px solid var(--border,#DCE3EE);border-radius:10px;background:var(--bg-soft,#EDF1F8);color:var(--text-dim,#51607A);font-size:13px}',
    '__P__ .dg-note b{color:var(--text,#0F172A)}',
    '__P__ .dg-note.is-warn{background:var(--amber-soft,#FDF0DC);border-color:var(--amber,#B45309);color:var(--amber-ink,#92400E)}',
    '__P__ .dg-note.is-danger{background:var(--danger-soft,#FBE7E7);border-color:var(--danger,#B91C1C);color:var(--danger-ink,#991B1B)}',
    '__P__ .dg-stats{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 0}',
    '__P__ .dg-stat{flex:1 1 170px;min-width:150px;padding:8px 12px;border:1px solid var(--border,#DCE3EE);border-radius:10px;background:var(--card,#FFFFFF);font-size:13px;color:var(--text-dim,#51607A)}',
    '__P__ .dg-stat b{color:var(--text,#0F172A);font-variant-numeric:tabular-nums}',
    '@media (prefers-reduced-motion:reduce){__P__ .dg-svg .flow.is-on{animation:none}__P__ .dg-svg .spin.is-running{animation:none}}'
  ].join('\n');

  var MOTOR_ROTATE_CSS = [
    '__P__ .mr-stator{fill:var(--card,#FFFFFF);stroke:var(--border,#DCE3EE);stroke-width:2}',
    '__P__ .mr-stator2{fill:none;stroke:var(--border,#DCE3EE);stroke-width:1.5;stroke-dasharray:4 4}',
    '__P__ .mr-pole{stroke-width:9;stroke-linecap:round}',
    '__P__ .mr-pole.is-n{stroke:var(--danger,#B91C1C)}',
    '__P__ .mr-pole.is-s{stroke:var(--accent,#2563EB)}',
    '__P__ .mr-pole-t{font-size:11px;font-weight:700}',
    '__P__ .mr-arrow{stroke:var(--amber,#B45309);stroke-width:5;stroke-linecap:round}',
    '__P__ .mr-arrow-head{fill:var(--amber,#B45309)}',
    '__P__ .mr-rotor{fill:var(--card-2,#F8FAFD);stroke:var(--text-dim,#51607A);stroke-width:2.5}',
    '__P__ .mr-hub{fill:var(--text-dim,#51607A)}',
    '__P__ .mr-cage{stroke:var(--text-dim,#51607A);stroke-width:4;stroke-linecap:round}',
    '__P__ .mr-bar{stroke-width:0}',
    '__P__ .mr-bar.u{fill:var(--amber,#B45309)}',
    '__P__ .mr-bar.v{fill:var(--ok,#15803D)}',
    '__P__ .mr-bar.w{fill:var(--danger,#B91C1C)}',
    '__P__ .mr-grid{fill:none;stroke:var(--border,#DCE3EE);stroke-width:1}'
  ].join('\n');

  var DEMO_CSS = {
    'motor-rotate': MOTOR_ROTATE_CSS,
    'self-lock': '',
    'forward-reverse': '',
    'star-delta': '',
    'two-way-switch': ''
  };

  var STYLE_ID = 'dg-motor-demo-style';
  var styleInjected = false;

  function buildStyleText() {
    var out = [];
    for (var i = 0; i < DEMO_IDS.length; i++) {
      var id = DEMO_IDS[i];
      var sel = '.dg-demo-' + id;
      out.push(COMMON_CSS.split('__P__').join(sel));
      var extra = DEMO_CSS[id];
      if (extra) out.push(extra.split('__P__').join(sel));
    }
    return out.join('\n');
  }

  function injectStyles() {
    if (styleInjected || typeof document === 'undefined') return;
    styleInjected = true;
    var old = document.getElementById(STYLE_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.appendChild(document.createTextNode(buildStyleText()));
    (document.head || document.documentElement).appendChild(style);
  }

  /* ============================== 1. motor-rotate 旋转磁场 ============================== */

  function mountMotorRotate(host) {
    injectStyles();
    beginMount(host);
    var rt = createRuntime();
    var root = mk('div', 'dg-demo dg-demo-motor-rotate');
    root.setAttribute('data-demo', 'motor-rotate');

    var st = { p: 1, slip: 0.04, playing: true, reduced: false, thetaE: 0 };

    root.innerHTML = [
      '<div class="dg-row">',
      '  <button type="button" class="dg-btn" data-act="play" aria-pressed="true">暂停</button>',
      '  <button type="button" class="dg-btn" data-act="reset">重置</button>',
      '  <button type="button" class="dg-btn" data-act="step" hidden>分步 +30°</button>',
      '  <span class="dg-badge" data-status aria-live="polite">动画播放中</span>',
      '</div>',
      '<div class="dg-row" role="group" aria-label="极对数选择">',
      '  <span class="dg-label">极对数 p</span>',
      '  <button type="button" class="dg-btn" data-p="1" aria-pressed="true">p=1 · 2 极</button>',
      '  <button type="button" class="dg-btn" data-p="2" aria-pressed="false">p=2 · 4 极</button>',
      '  <button type="button" class="dg-btn" data-p="3" aria-pressed="false">p=3 · 6 极</button>',
      '</div>',
      '<div class="dg-row">',
      '  <label class="dg-slider">转差率 s',
      '    <input type="range" data-act="slip" min="1" max="8" step="1" value="4" aria-label="转差率百分比">',
      '    <output data-slip-out>4%</output>',
      '  </label>',
      '</div>',
      '<svg class="dg-svg" viewBox="0 0 580 340" role="img" aria-label="三相异步电动机旋转磁场与转子示意">',
      '  <circle class="mr-stator" cx="190" cy="170" r="132"/>',
      '  <circle class="mr-stator2" cx="190" cy="170" r="104"/>',
      '  <g data-poles></g>',
      '  <g data-field>',
      svgLine(190, 170, 300, 170, 'mr-arrow'),
      '    <polygon class="mr-arrow-head" points="306,170 284,158 284,182"/>',
      '  </g>',
      '  <g data-rotor>',
      '    <circle class="mr-rotor" cx="190" cy="170" r="74"/>',
      '    <g data-cage></g>',
      '    <circle class="mr-hub" cx="190" cy="170" r="9"/>',
      '  </g>',
      svgText(190, 28, '定子三相绕组', 't-sm'),
      svgText(150, 56, 'U', 't-bold'),
      svgText(340, 258, 'V', 't-bold'),
      svgText(40, 258, 'W', 't-bold'),
      svgText(190, 328, '旋转磁场（合成磁通）带动转子旋转', 't-xs t-dim'),
      svgText(190, 200, '转子', 't-xs t-dim'),
      // 右侧三相信号条
      svgText(466, 34, '三相对称电流（互差 120°）', 't-sm'),
      svgLine(384, 170, 550, 170, 'mr-grid'),
      svgLine(384, 130, 550, 130, 'mr-grid'),
      svgLine(384, 210, 550, 210, 'mr-grid'),
      '<rect class="mr-bar u" data-bar="0" x="398" y="150" width="34" height="20" rx="5"/>',
      '<rect class="mr-bar v" data-bar="1" x="452" y="150" width="34" height="20" rx="5"/>',
      '<rect class="mr-bar w" data-bar="2" x="506" y="150" width="34" height="20" rx="5"/>',
      svgText(415, 292, 'iU', 't-xs'),
      svgText(469, 292, 'iV', 't-xs'),
      svgText(523, 292, 'iW', 't-xs'),
      svgText(415, 306, '黄', 't-xs t-dim'),
      svgText(469, 306, '绿', 't-xs t-dim'),
      svgText(523, 306, '红', 't-xs t-dim'),
      svgText(466, 322, '相序 U→V→W：磁场顺时针旋转', 't-xs t-dim'),
      '</svg>',
      '<div class="dg-stats">',
      '  <div class="dg-stat">同步转速 <b data-formula-n1>n₁=60f/p=3000</b> r/min</div>',
      '  <div class="dg-stat">转子转速 <b data-n>2880</b> r/min</div>',
      '  <div class="dg-stat">转差 n₁−n = <b data-slip-rpm>120</b> r/min（s=<b data-s-val>4%</b>）</div>',
      '</div>',
      '<div class="dg-explain" data-explain>旋转磁场由三相绕组通入三相对称电流产生。极对数 p 越大，同步转速越低：n₁=60f/p。转子转速 n=n₁(1−s)，永远略低于同步转速，差值就是“转差”。</div>',
      '<div class="dg-note"><b>记忆：</b>f=50Hz 时 p=1 → 3000、p=2 → 1500、p=3 → 1000 r/min（同步转速）；实际额定转速因转差率约 2%~6% 略低。</div>'
    ].join('\n');

    host.innerHTML = '';
    host.appendChild(root);

    var polesG = root.querySelector('[data-poles]');
    var cageG = root.querySelector('[data-cage]');
    var fieldG = root.querySelector('[data-field]');
    var rotorG = root.querySelector('[data-rotor]');
    var bars = [
      root.querySelector('[data-bar="0"]'),
      root.querySelector('[data-bar="1"]'),
      root.querySelector('[data-bar="2"]')
    ];
    var playBtn = root.querySelector('[data-act="play"]');
    var stepBtn = root.querySelector('[data-act="step"]');
    var resetBtn = root.querySelector('[data-act="reset"]');
    var statusBadge = root.querySelector('[data-status]');
    var slipInput = root.querySelector('[data-act="slip"]');
    var slipOut = root.querySelector('[data-slip-out]');
    var pBtns = root.querySelectorAll('[data-p]');

    // 转子鼠笼导条（随转子组一起旋转）
    (function buildCage() {
      var html = [];
      for (var i = 0; i < 12; i++) {
        var deg = i * 30;
        html.push('<line class="mr-cage" x1="190" y1="100" x2="190" y2="112" transform="rotate(' +
          deg + ' 190 170)"/>');
      }
      cageG.innerHTML = html.join('');
    })();

    function drawPoles() {
      var p = st.p;
      var html = [];
      for (var i = 0; i < 2 * p; i++) {
        var deg = i * (180 / p) - 90;
        var rad = deg * Math.PI / 180;
        var x1 = 190 + Math.cos(rad) * 104;
        var y1 = 170 + Math.sin(rad) * 104;
        var x2 = 190 + Math.cos(rad) * 128;
        var y2 = 170 + Math.sin(rad) * 128;
        var tx = 190 + Math.cos(rad) * 117;
        var ty = 170 + Math.sin(rad) * 117 + 4;
        var isN = i % 2 === 0;
        html.push('<line class="mr-pole ' + (isN ? 'is-n' : 'is-s') + '" x1="' + round1(x1) +
          '" y1="' + round1(y1) + '" x2="' + round1(x2) + '" y2="' + round1(y2) + '"/>');
        html.push('<text x="' + round1(tx) + '" y="' + round1(ty) +
          '" class="mr-pole-t" text-anchor="middle">' + (isN ? 'N' : 'S') + '</text>');
      }
      polesG.innerHTML = html.join('');
    }

    function draw() {
      var fieldDeg = (st.thetaE / st.p) * 180 / Math.PI;
      var rotorDeg = (st.thetaE * (1 - st.slip) / st.p) * 180 / Math.PI;
      fieldG.setAttribute('transform', 'rotate(' + round1(fieldDeg % 360) + ' 190 170)');
      rotorG.setAttribute('transform', 'rotate(' + round1(rotorDeg % 360) + ' 190 170)');
      var offsets = [0, -2 * Math.PI / 3, 2 * Math.PI / 3];
      for (var i = 0; i < 3; i++) {
        var v = Math.sin(st.thetaE + offsets[i]);
        var h = Math.max(3, Math.round(Math.abs(v) * 78));
        var y = v >= 0 ? 170 - h : 170;
        bars[i].setAttribute('y', String(y));
        bars[i].setAttribute('height', String(h));
      }
      root.setAttribute('data-angle', round1(fieldDeg % 360));
    }

    function updateInfo() {
      var n1 = 3000 / st.p;
      var n = Math.round(n1 * (1 - st.slip));
      var slipPct = Math.round(st.slip * 100);
      setText(root, '[data-formula-n1]', 'n₁ = 60f/p = 60×50/' + st.p + ' = ' + n1);
      setText(root, '[data-n]', String(n));
      setText(root, '[data-slip-rpm]', String(n1 - n));
      setText(root, '[data-s-val]', slipPct + '%');
      if (slipOut) slipOut.textContent = slipPct + '%';
      root.setAttribute('data-p', String(st.p));
      root.setAttribute('data-n1', String(n1));
      root.setAttribute('data-n', String(n));
      root.setAttribute('data-slip', String(st.slip));
    }

    function syncMode() {
      var staticMode = st.reduced;
      if (playBtn) {
        playBtn.disabled = staticMode;
        playBtn.textContent = staticMode ? '静态模式' : (st.playing ? '暂停' : '继续播放');
        setPressed(playBtn, !staticMode && st.playing);
      }
      if (stepBtn) stepBtn.hidden = !staticMode;
      if (statusBadge) {
        statusBadge.textContent = staticMode
          ? '静态分步模式：点「分步 +30°」手动推进'
          : (st.playing ? '动画播放中' : '已暂停');
        statusBadge.className = 'dg-badge' + (staticMode ? ' is-warn' : (st.playing ? ' is-live' : ''));
      }
      root.classList.toggle('is-paused', staticMode || !st.playing);
      root.setAttribute('data-playing', (st.playing && !staticMode) ? 'true' : 'false');
      root.setAttribute('data-reduced', staticMode ? 'true' : 'false');
    }

    function applyReduced(reduced) {
      st.reduced = reduced;
      if (reduced) st.playing = false;
      else st.playing = true;
      syncMode();
    }

    // 交互
    rt.on(playBtn, 'click', function () {
      if (st.reduced) return;
      st.playing = !st.playing;
      syncMode();
    });
    rt.on(stepBtn, 'click', function () {
      st.thetaE += Math.PI / 3;
      draw();
    });
    rt.on(resetBtn, 'click', function () {
      st.thetaE = 0;
      st.p = 1;
      st.slip = 0.04;
      st.playing = !st.reduced;
      for (var i = 0; i < pBtns.length; i++) {
        setPressed(pBtns[i], pBtns[i].getAttribute('data-p') === '1');
      }
      if (slipInput) slipInput.value = '4';
      drawPoles();
      updateInfo();
      draw();
      syncMode();
    });
    for (var i = 0; i < pBtns.length; i++) {
      (function (btn) {
        rt.on(btn, 'click', function () {
          st.p = parseInt(btn.getAttribute('data-p'), 10) || 1;
          for (var j = 0; j < pBtns.length; j++) setPressed(pBtns[j], pBtns[j] === btn);
          drawPoles();
          updateInfo();
          draw();
        });
      })(pBtns[i]);
    }
    rt.on(slipInput, 'input', function () {
      var val = parseInt(slipInput.value, 10);
      st.slip = (isNaN(val) ? 4 : val) / 100;
      updateInfo();
      draw();
    });

    var reduced = watchReduced(applyReduced);
    rt.add(reduced.dispose);

    // 初始化
    drawPoles();
    updateInfo();
    applyReduced(reduced.reduced);
    draw();

    // 动画循环（reduced-motion 下不推进角度）
    var lastT = 0;
    rt.frame(function (t) {
      if (!lastT) lastT = t;
      var dt = t - lastT;
      lastT = t;
      if (!st.playing || st.reduced) return;
      st.thetaE += Math.min(dt, 50) * (2 * Math.PI / 2400);
      if (st.thetaE > Math.PI * 2 * 1000) st.thetaE -= Math.PI * 2 * 1000;
      draw();
    });

    return finishMount(host, rt);
  }

  /* ============================== 2. self-lock 接触器自锁控制 ============================== */

  var SELF_LOCK_CSS = [
    '__P__ .sl-stator{fill:var(--card,#FFFFFF)}',
    '__P__ .sl-fr-hot{stroke:var(--danger,#B91C1C);stroke-width:3}',
    '__P__ .sl-em{font-weight:700}',
    '__P__ .fr-thermal{fill:var(--danger-soft,#FBE7E7);stroke:var(--danger,#B91C1C);stroke-width:2}',
    '__P__ .mr-arrow{stroke:var(--amber,#B45309);stroke-width:5;stroke-linecap:round}',
    '__P__ .mr-arrow-head{fill:var(--amber,#B45309)}'
  ].join('\n');
  DEMO_CSS['self-lock'] = SELF_LOCK_CSS;

  function mountSelfLock(host) {
    injectStyles();
    beginMount(host);
    var rt = createRuntime();
    var root = mk('div', 'dg-demo dg-demo-self-lock');
    root.setAttribute('data-demo', 'self-lock');

    var st = {
      mode: 'continuous', km: false, sb2Held: false, tripped: false,
      paused: false, reduced: false, stepIdx: 0, sb1Flash: false
    };

    root.innerHTML = [
      '<div class="dg-row">',
      '  <button type="button" class="dg-btn is-ok" data-act="sb2">启动 SB2（常开）</button>',
      '  <button type="button" class="dg-btn is-danger" data-act="sb1">停止 SB1（常闭）</button>',
      '  <button type="button" class="dg-btn is-amber" data-act="fr">FR 过载试验</button>',
      '  <button type="button" class="dg-btn" data-act="fr-reset">FR 复位</button>',
      '  <button type="button" class="dg-btn" data-act="pause" aria-pressed="true">暂停动画</button>',
      '  <button type="button" class="dg-btn" data-act="step" hidden>分步</button>',
      '  <button type="button" class="dg-btn" data-act="reset">重置</button>',
      '  <span class="dg-badge" data-status aria-live="polite">待机</span>',
      '</div>',
      '<div class="dg-row" role="group" aria-label="控制方式">',
      '  <span class="dg-label">控制方式</span>',
      '  <button type="button" class="dg-btn" data-mode="continuous" aria-pressed="true">连续运转（自锁）</button>',
      '  <button type="button" class="dg-btn" data-mode="jog" aria-pressed="false">点动（无自锁）</button>',
      '</div>',
      '<svg class="dg-svg" viewBox="0 0 780 430" role="img" aria-label="接触器自锁控制电路">',
      // ---- 控制电路：先导线 → 电流动画 → 触点线圈 → 文字（触点不被动画遮盖）----
      '  <g>',
      svgPath('M30,70 H88', 'w'),
      svgPath('M128,70 H168', 'w'),
      svgPath('M208,70 H280', 'w'),
      svgPath('M280,70 V104', 'w'),
      svgPath('M280,136 V190', 'w'),
      svgPath('M280,70 H360 V104', 'w'),
      svgPath('M360,136 V190 H280', 'w'),
      svgPath('M280,190 V216', 'w'),
      svgPath('M280,274 V390 H60', 'w'),
      svgPath('M30,70 H280', 'flow', ' data-flow="common"'),
      svgPath('M280,70 V190', 'flow', ' data-flow="sb2"'),
      svgPath('M280,70 H360 V190', 'flow', ' data-flow="aux"'),
      svgPath('M280,190 V390 H60', 'flow', ' data-flow="coil"'),
      '    <line class="contact" data-blade="fr" x1="128" y1="70" x2="88" y2="70"/>',
      '    <line class="contact" data-blade="sb1" x1="208" y1="70" x2="168" y2="70"/>',
      '    <line class="contact" data-blade="sb2" x1="280" y1="136" x2="280" y2="104"/>',
      '    <line class="contact" data-blade="aux" x1="360" y1="136" x2="360" y2="104"/>',
      '<circle class="term" cx="280" cy="70" r="3.5"/>',
      '<circle class="term" cx="280" cy="190" r="3.5"/>',
      '    <rect class="coil" data-coil="km" x="252" y="216" width="56" height="58" rx="8"/>',
      svgText(30, 32, '控制电路（自锁）', 't-xs t-dim', 'start'),
      svgText(30, 54, 'L（相线）', 't-xs', 'start'),
      svgText(56, 408, 'N（零线）', 't-xs', 'middle'),
      svgText(120, 44, 'FR 常闭（过载保护）', 't-xs t-dim'),
      svgText(200, 44, 'SB1 停止', 't-xs t-dim'),
      svgText(304, 124, 'SB2 启动', 't-xs t-dim', 'start'),
      svgText(374, 124, 'KM 辅助常开（自锁）', 't-xs t-dim', 'start'),
      svgText(280, 250, 'KM 线圈', 't-xs t-bold'),
      '  </g>',
      // ---- 主电路 ----
      '  <g>',
      svgPath('M470,60 V86', 'w w-l1'), svgPath('M510,60 V86', 'w w-l2'), svgPath('M550,60 V86', 'w w-l3'),
      svgPath('M470,114 V146', 'w'), svgPath('M510,114 V146', 'w'), svgPath('M550,114 V146', 'w'),
      svgPath('M470,174 V190', 'w'), svgPath('M510,174 V190', 'w'), svgPath('M550,174 V190', 'w'),
      svgPath('M470,240 V252 H610 V275 H636', 'w'),
      svgPath('M510,240 V300 H636', 'w'),
      svgPath('M550,240 V330 H610 V325 H636', 'w'),
      svgPath('M470,60 V252 H610 V275 H636', 'flow', ' data-flow="main1"'),
      svgPath('M510,60 V300 H636', 'flow', ' data-flow="main2"'),
      svgPath('M550,60 V330 H610 V325 H636', 'flow', ' data-flow="main3"'),
      '    <line class="contact" data-blade="qf1" x1="470" y1="114" x2="470" y2="86"/>',
      '    <line class="contact" data-blade="qf2" x1="510" y1="114" x2="510" y2="86"/>',
      '    <line class="contact" data-blade="qf3" x1="550" y1="114" x2="550" y2="86"/>',
      '    <line class="contact" data-blade="km1" x1="470" y1="174" x2="470" y2="146"/>',
      '    <line class="contact" data-blade="km2" x1="510" y1="174" x2="510" y2="146"/>',
      '    <line class="contact" data-blade="km3" x1="550" y1="174" x2="550" y2="146"/>',
      '<rect class="fr-thermal" x="463" y="190" width="14" height="50" rx="4"/>',
      '<rect class="fr-thermal" x="503" y="190" width="14" height="50" rx="4"/>',
      '<rect class="fr-thermal" x="543" y="190" width="14" height="50" rx="4"/>',
      '    <circle class="sl-stator" cx="690" cy="300" r="54" stroke="var(--text-dim,#51607A)" stroke-width="2.5"/>',
      '    <g class="spin" data-motor-rotor style="transform-box:view-box;transform-origin:690px 300px">',
      svgLine(690, 300, 690, 264, 'mr-arrow'),
      '      <polygon class="mr-arrow-head" points="690,258 681,276 699,276"/>',
      '    </g>',
      svgText(470, 32, '主电路', 't-xs t-dim', 'start'),
      svgText(470, 50, 'L1', 't-bold'), svgText(510, 50, 'L2', 't-bold'), svgText(550, 50, 'L3', 't-bold'),
      svgText(430, 104, 'QF', 't-xs t-dim', 'end'),
      svgText(430, 164, 'KM 主触头', 't-xs t-dim', 'end'),
      svgText(430, 222, 'FR 热元件', 't-xs t-dim', 'end'),
      svgText(690, 374, 'M 3~', 't-bold'),
      '  </g>',
      '</svg>',
      '<div class="dg-stats">',
      '  <div class="dg-stat">控制方式 <b data-stat-mode>连续运转（自锁）</b></div>',
      '  <div class="dg-stat">KM 线圈 <b data-stat-km>失电</b></div>',
      '  <div class="dg-stat">主触头 / 电机 <b data-stat-motor>断开 · 停转</b></div>',
      '  <div class="dg-stat">自锁回路 <b data-stat-lock>未接通</b></div>',
      '  <div class="dg-stat">FR 热继电器 <b data-stat-fr>正常</b></div>',
      '</div>',
      '<div class="dg-explain" data-explain aria-live="polite">按绿色启动按钮 SB2，接触器 KM 线圈得电，主触头闭合，电机起动；同时 KM 辅助常开触点闭合，为自锁做准备。</div>',
      '<div class="dg-note is-warn" data-trip-note hidden><b>热继电器 FR 已跳闸：</b>双金属片受热弯曲，常闭触点断开，KM 线圈失电、电机停转。排除过载原因后按「FR 复位」，才能重新起动。</div>',
      '<div class="dg-note"><b>考点：</b>自锁 = 接触器自身辅助常开触点并联在启动按钮两端。松开 SB2 后，电流经辅助常开触点继续供给线圈，实现连续运转；按停止按钮 SB1 或热继电器 FR 动作即停机。点动则不接自锁。</div>'
    ].join('\n');

    host.innerHTML = '';
    host.appendChild(root);

    var el = {
      status: root.querySelector('[data-status]'),
      explain: root.querySelector('[data-explain]'),
      tripNote: root.querySelector('[data-trip-note]'),
      playBtn: root.querySelector('[data-act="pause"]'),
      stepBtn: root.querySelector('[data-act="step"]'),
      sb2: root.querySelector('[data-act="sb2"]'),
      rotor: root.querySelector('[data-motor-rotor]'),
      modeBtns: root.querySelectorAll('[data-mode]')
    };

    function blade(name, closed, closedPts, openPts) {
      var node = root.querySelector('[data-blade="' + name + '"]');
      if (!node) return;
      var p = closed ? closedPts : openPts;
      node.setAttribute('x2', String(p[0]));
      node.setAttribute('y2', String(p[1]));
      node.classList.toggle('is-closed', !!closed);
    }
    function flow(name, on) {
      var node = root.querySelector('[data-flow="' + name + '"]');
      if (node) node.classList.toggle('is-on', !!on);
    }
    function coil(name, on) {
      var node = root.querySelector('[data-coil="' + name + '"]');
      if (node) node.classList.toggle('is-on', !!on);
    }

    function energized() { return st.km; }

    function render() {
      var km = energized();
      var auxClosed = km && st.mode === 'continuous';
      // 控制电路触点
      blade('fr', !st.tripped, [88, 64], [88, 50]);
      blade('sb1', !st.sb1Flash, [168, 64], [168, 50]);
      blade('sb2', st.sb2Held, [274, 104], [294, 104]);
      blade('aux', auxClosed, [354, 104], [374, 104]);
      // 主电路
      blade('qf1', true, [464, 86], [484, 86]);
      blade('qf2', true, [504, 86], [524, 86]);
      blade('qf3', true, [544, 86], [564, 86]);
      blade('km1', km, [464, 146], [484, 146]);
      blade('km2', km, [504, 146], [524, 146]);
      blade('km3', km, [544, 146], [564, 146]);
      coil('km', km);
      flow('common', !st.tripped);
      flow('sb2', st.sb2Held && !st.tripped);
      flow('aux', auxClosed);
      flow('coil', km);
      flow('main1', km);
      flow('main2', km);
      flow('main3', km);
      if (el.rotor) {
        el.rotor.classList.toggle('is-running', km);
        el.rotor.classList.remove('is-reverse');
      }
      // 状态文本
      var modeText = st.mode === 'continuous' ? '连续运转（自锁）' : '点动（无自锁）';
      setText(root, '[data-stat-mode]', modeText);
      setText(root, '[data-stat-km]', km ? '得电' : '失电');
      setText(root, '[data-stat-motor]', km ? '闭合 · 运转' : '断开 · 停转');
      setText(root, '[data-stat-lock]', st.tripped ? '断开（FR 动作）'
        : (st.mode === 'jog' ? '点动不接入' : (auxClosed ? '已接通（松开 SB2 仍保持）' : '未接通')));
      setText(root, '[data-stat-fr]', st.tripped ? '已跳闸' : '正常');
      if (el.tripNote) el.tripNote.hidden = !st.tripped;
      // 操作说明
      var text;
      if (st.tripped) {
        text = '热继电器 FR 动作：双金属片受热弯曲，常闭触点断开，KM 线圈失电 → 主触头断开 → 电机停转。排除过载原因并按「FR 复位」后才能重新起动。';
      } else if (!km) {
        text = st.mode === 'jog'
          ? '点动模式：按住 SB2 电机运转，松开立即停转（KM 辅助常开未接入自锁回路）。'
          : '按绿色启动按钮 SB2：SB2 常开闭合 → KM 线圈得电 → 主触头闭合，电机起动；同时 KM 辅助常开触点闭合。';
      } else if (st.sb2Held) {
        text = 'SB2 按下：启动回路接通，KM 线圈得电，主触头闭合，电机运转；KM 辅助常开触点同时闭合，等待自锁。';
      } else if (st.mode === 'jog') {
        text = '点动（无自锁）：松开 SB2，启动回路断开，KM 失电，电机立即停转。';
      } else {
        text = '松开 SB2：KM 自身辅助常开触点已并联在 SB2 两端（自锁），线圈经辅助触点持续得电，电机连续运转。按 SB1 或 FR 动作即停机。';
      }
      if (el.explain) el.explain.textContent = text;
      // 徽标
      if (el.status) {
        if (st.reduced) {
          el.status.textContent = '静态分步模式：点「分步」逐步演示';
          el.status.className = 'dg-badge is-warn';
        } else if (st.tripped) {
          el.status.textContent = 'FR 已跳闸';
          el.status.className = 'dg-badge is-danger';
        } else if (km) {
          el.status.textContent = '电机运转中';
          el.status.className = 'dg-badge is-live';
        } else {
          el.status.textContent = '待机';
          el.status.className = 'dg-badge';
        }
      }
      root.classList.toggle('is-paused', st.paused || st.reduced);
      root.setAttribute('data-km', km ? 'on' : 'off');
      root.setAttribute('data-motor', km ? 'running' : 'stopped');
      root.setAttribute('data-tripped', st.tripped ? 'true' : 'false');
      root.setAttribute('data-mode', st.mode);
      root.setAttribute('data-sb2', st.sb2Held ? 'held' : 'released');
      root.setAttribute('data-paused', (st.paused || st.reduced) ? 'true' : 'false');
      root.setAttribute('data-reduced', st.reduced ? 'true' : 'false');
      if (el.playBtn) {
        el.playBtn.disabled = st.reduced;
        el.playBtn.textContent = st.reduced ? '静态模式' : (st.paused ? '继续动画' : '暂停动画');
        setPressed(el.playBtn, !st.reduced && !st.paused);
      }
      if (el.stepBtn) el.stepBtn.hidden = !st.reduced;
      for (var i = 0; i < el.modeBtns.length; i++) {
        setPressed(el.modeBtns[i], el.modeBtns[i].getAttribute('data-mode') === st.mode);
      }
    }

    function pressStart() {
      if (st.tripped) { render(); return; }
      if (st.km) { st.sb2Held = true; render(); return; }
      st.sb2Held = true;
      st.km = true;
      render();
    }
    function releaseStart() {
      if (!st.sb2Held) return;
      st.sb2Held = false;
      if (st.mode === 'jog') st.km = false;
      render();
    }
    function pressStop() {
      st.km = false;
      st.sb2Held = false;
      st.sb1Flash = true;
      render();
      rt.timeout(function () { st.sb1Flash = false; render(); }, 220);
    }
    function trip() {
      st.tripped = true;
      st.km = false;
      st.sb2Held = false;
      render();
    }
    function resetFR() {
      st.tripped = false;
      render();
    }
    function setMode(mode) {
      if (st.mode === mode) return;
      st.mode = mode;
      if (mode === 'jog' && st.km && !st.sb2Held) st.km = false;
      render();
    }
    function resetAll() {
      st.mode = 'continuous';
      st.km = false;
      st.sb2Held = false;
      st.tripped = false;
      st.paused = false;
      st.stepIdx = 0;
      render();
    }
    function stepForward() {
      var n = st.stepIdx % 4;
      st.stepIdx += 1;
      if (n === 0) { pressStart(); }
      else if (n === 1) { releaseStart(); }
      else if (n === 2) { pressStop(); }
      else { resetFR(); }
    }

    // 启动按钮：按下得电、松开在连续模式下靠自锁保持
    (function bindMomentary(node, onPress, onRelease) {
      if (!node) return;
      var lastPointer = 0;
      rt.on(node, 'pointerdown', function (e) {
        lastPointer = Date.now();
        if (e.cancelable) e.preventDefault();
        onPress();
      });
      rt.on(node, 'pointerup', function () { onRelease(); });
      rt.on(node, 'pointercancel', function () { onRelease(); });
      rt.on(node, 'pointerleave', function () { if (st.sb2Held) onRelease(); });
      rt.on(node, 'click', function () {
        if (Date.now() - lastPointer < 800) return;
        onPress();
        rt.timeout(onRelease, 180);
      });
    })(el.sb2, pressStart, releaseStart);

    rt.on(root.querySelector('[data-act="sb1"]'), 'pointerdown', function (e) {
      if (e.cancelable) e.preventDefault();
      pressStop();
    });
    rt.on(root.querySelector('[data-act="sb1"]'), 'click', function () { pressStop(); });
    rt.on(root.querySelector('[data-act="fr"]'), 'click', function () { trip(); });
    rt.on(root.querySelector('[data-act="fr-reset"]'), 'click', function () { resetFR(); });
    rt.on(root.querySelector('[data-act="reset"]'), 'click', function () { resetAll(); });
    rt.on(el.playBtn, 'click', function () {
      if (st.reduced) return;
      st.paused = !st.paused;
      render();
    });
    rt.on(el.stepBtn, 'click', function () { stepForward(); });
    for (var mi = 0; mi < el.modeBtns.length; mi++) {
      (function (btn) {
        rt.on(btn, 'click', function () { setMode(btn.getAttribute('data-mode')); });
      })(el.modeBtns[mi]);
    }

    var reduced = watchReduced(function (isReduced) {
      st.reduced = isReduced;
      if (!isReduced) st.paused = false;
      render();
    });
    rt.add(reduced.dispose);

    st.reduced = reduced.reduced;
    render();

    return finishMount(host, rt);
  }

  /* ============================== 3. forward-reverse 正反转互锁 ============================== */

  var FORWARD_REVERSE_CSS = [
    '__P__ .dg-svg .swap{fill:none;stroke:var(--amber,#B45309);stroke-width:4;stroke-linecap:round;opacity:0;transition:opacity .15s}',
    '__P__ .dg-svg .swap.is-on{opacity:1}',
    '__P__ .dg-svg .junction{fill:var(--text-dim,#51607A)}',
    '__P__ .dg-svg .motor-box{fill:var(--card,#FFFFFF);stroke:var(--text-dim,#51607A);stroke-width:2.5}',
    '__P__ .dg-svg .rotor-arrow{stroke:var(--accent,#2563EB);stroke-width:3.5;stroke-linecap:round}',
    '__P__ .dg-svg .rotor-head{fill:var(--accent,#2563EB)}',
    '__P__ .dg-svg .dir-label{font-size:13px;font-weight:700}'
  ].join('\n');
  DEMO_CSS['forward-reverse'] = FORWARD_REVERSE_CSS;

  function mountForwardReverse(host) {
    injectStyles();
    beginMount(host);
    var rt = createRuntime();
    var root = mk('div', 'dg-demo dg-demo-forward-reverse');
    root.setAttribute('data-demo', 'forward-reverse');

    var st = {
      km1: false, km2: false, dir: 'none', blocked: '',
      paused: false, reduced: false, stepIdx: 0
    };

    root.innerHTML = [
      '<div class="dg-row">',
      '  <button type="button" class="dg-btn is-ok" data-act="fwd">正转 SB2F</button>',
      '  <button type="button" class="dg-btn is-ok" data-act="rev">反转 SB2R</button>',
      '  <button type="button" class="dg-btn is-danger" data-act="stop">停止 SB1</button>',
      '  <button type="button" class="dg-btn is-amber" data-act="both">同时按正/反转</button>',
      '  <button type="button" class="dg-btn" data-act="pause" aria-pressed="true">暂停动画</button>',
      '  <button type="button" class="dg-btn" data-act="step" hidden>分步</button>',
      '  <button type="button" class="dg-btn" data-act="reset">重置</button>',
      '  <span class="dg-badge" data-status aria-live="polite">待机</span>',
      '</div>',
      '<svg class="dg-svg" viewBox="0 0 700 470" role="img" aria-label="正反转主电路：KM2 对调两相">',
      // 电源与 QF
      svgPath('M60,50 V76', 'w w-l1'), svgPath('M100,50 V76', 'w w-l2'), svgPath('M140,50 V76', 'w w-l3'),
      svgPath('M60,104 V310', 'w'), svgPath('M100,104 V285', 'w'), svgPath('M140,104 V310', 'w'),
      // 正转支路（KM1）导线
      svgPath('M60,160 H232', 'w'), svgPath('M262,160 H360', 'w'),
      svgPath('M100,185 H232', 'w'), svgPath('M262,185 H360', 'w'),
      svgPath('M140,210 H232', 'w'), svgPath('M262,210 H360', 'w'),
      // 反转支路（KM2）导线
      svgPath('M60,260 H232', 'w w-l1'), svgPath('M262,260 H360', 'w w-l1'),
      svgPath('M100,285 H232', 'w w-l2'), svgPath('M262,285 H360', 'w w-l2'),
      svgPath('M140,310 H232', 'w w-l3'), svgPath('M262,310 H360', 'w w-l3'),
      // 电动机母线
      svgPath('M440,150 V350', 'w'), svgPath('M490,150 V350', 'w'), svgPath('M540,150 V350', 'w'),
      // 正转接入：L1→U、L2→V、L3→W
      svgPath('M360,160 H440', 'w'), svgPath('M360,185 H490', 'w'), svgPath('M360,210 H540', 'w'),
      // 反转接入：对调 L1、L3，L1→W、L3→U
      svgPath('M360,260 H540', 'w'), svgPath('M360,285 H490', 'w'), svgPath('M360,310 H440', 'w'),
      // 电流动画（位于导线之上、触点之下）
      svgPath('M60,160 H440 V350', 'flow', ' data-flow="fwd1"'),
      svgPath('M100,185 H490 V350', 'flow', ' data-flow="fwd2"'),
      svgPath('M140,210 H540 V350', 'flow', ' data-flow="fwd3"'),
      svgPath('M60,260 H540 V350', 'flow', ' data-flow="rev1"'),
      svgPath('M100,285 H490 V350', 'flow', ' data-flow="rev2"'),
      svgPath('M140,310 H440 V350', 'flow', ' data-flow="rev3"'),
      // 换相高亮（反转时高亮对调的两相）
      svgPath('M360,260 H540', 'swap', ' data-swap="a"'),
      svgPath('M360,310 H440', 'swap', ' data-swap="b"'),
      // QF 触点
      '    <line class="contact" data-blade="qf1" x1="60" y1="104" x2="60" y2="76"/>',
      '    <line class="contact" data-blade="qf2" x1="100" y1="104" x2="100" y2="76"/>',
      '    <line class="contact" data-blade="qf3" x1="140" y1="104" x2="140" y2="76"/>',
      // KM1 主触头
      '    <line class="contact" data-blade="km1a" x1="232" y1="160" x2="262" y2="160"/>',
      '    <line class="contact" data-blade="km1b" x1="232" y1="185" x2="262" y2="185"/>',
      '    <line class="contact" data-blade="km1c" x1="232" y1="210" x2="262" y2="210"/>',
      // KM2 主触头
      '    <line class="contact" data-blade="km2a" x1="232" y1="260" x2="262" y2="260"/>',
      '    <line class="contact" data-blade="km2b" x1="232" y1="285" x2="262" y2="285"/>',
      '    <line class="contact" data-blade="km2c" x1="232" y1="310" x2="262" y2="310"/>',
      // 分支与母线接点
      '<circle class="junction" cx="60" cy="160" r="4"/><circle class="junction" cx="60" cy="260" r="4"/>',
      '<circle class="junction" cx="100" cy="185" r="4"/><circle class="junction" cx="100" cy="285" r="4"/>',
      '<circle class="junction" cx="140" cy="210" r="4"/><circle class="junction" cx="140" cy="310" r="4"/>',
      '<circle class="junction" cx="440" cy="160" r="4"/><circle class="junction" cx="490" cy="185" r="4"/><circle class="junction" cx="540" cy="210" r="4"/>',
      '<circle class="junction" cx="540" cy="260" r="4"/><circle class="junction" cx="490" cy="285" r="4"/><circle class="junction" cx="440" cy="310" r="4"/>',
      // 电动机
      '<rect class="motor-box" x="435" y="350" width="110" height="100" rx="18"/>',
      '  <g class="spin" data-motor-rotor style="transform-box:view-box;transform-origin:490px 400px">',
      svgLine(490, 414, 490, 386, 'rotor-arrow'),
      '    <polygon class="rotor-head" points="490,380 481,396 499,396"/>',
      '  </g>',
      '<circle class="junction" cx="440" cy="350" r="4"/><circle class="junction" cx="490" cy="350" r="4"/><circle class="junction" cx="540" cy="350" r="4"/>',
      // 文字
      svgText(60, 40, 'L1', 't-bold'), svgText(100, 40, 'L2', 't-bold'), svgText(140, 40, 'L3', 't-bold'),
      svgText(40, 30, '主电路（换相）', 't-xs t-dim', 'start'),
      svgText(168, 84, 'QF 断路器', 't-xs t-dim', 'start'),
      svgText(240, 142, 'KM1 主触头（正转）', 't-xs t-dim'),
      svgText(240, 242, 'KM2 主触头（反转）', 't-xs t-dim'),
      svgText(440, 138, 'U', 't-xs t-dim'), svgText(490, 138, 'V', 't-xs t-dim'), svgText(540, 138, 'W', 't-xs t-dim'),
      svgText(490, 378, 'M 3~', 't-bold'),
      svgText(120, 342, '反转 = 对调任意两相（图中对调 L1、L3）', 't-xs t-dim', 'start'),
      svgText(490, 466, '正转 / 反转由对调两相决定', 't-xs t-dim'),
      '</svg>',
      '<svg class="dg-svg" viewBox="0 0 700 300" role="img" aria-label="正反转控制电路：KM1/KM2 辅助常闭互锁" style="margin-top:10px">',
      // 导线
      svgPath('M30,40 H88', 'w'),
      svgPath('M112,40 H168', 'w'),
      svgPath('M192,40 H250', 'w'),
      svgPath('M250,40 V200', 'w'),
      svgPath('M250,110 H280', 'w'), svgPath('M310,110 H390', 'w'),
      svgPath('M280,110 V85 H335', 'w'), svgPath('M365,85 H390 V110', 'w'),
      svgPath('M390,110 H430', 'w'), svgPath('M460,110 H540', 'w'),
      svgPath('M620,110 H660 V230', 'w'),
      svgPath('M250,200 H280', 'w'), svgPath('M310,200 H390', 'w'),
      svgPath('M280,200 V175 H335', 'w'), svgPath('M365,175 H390 V200', 'w'),
      svgPath('M390,200 H430', 'w'), svgPath('M460,200 H540', 'w'),
      svgPath('M620,200 H660', 'w'),
      svgPath('M30,230 H690', 'w'),
      // 电流路径动画
      svgPath('M30,40 H250', 'flow', ' data-flow="common"'),
      svgPath('M250,110 H660 V230', 'flow', ' data-flow="fwd"'),
      svgPath('M250,200 H660', 'flow', ' data-flow="rev"'),
      // 触点
      '    <line class="contact" data-blade="fr" x1="112" y1="40" x2="88" y2="40"/>',
      '    <line class="contact" data-blade="sb1" x1="192" y1="40" x2="168" y2="40"/>',
      '    <line class="contact" data-blade="sb2f" x1="280" y1="110" x2="304" y2="110"/>',
      '    <line class="contact" data-blade="sb2r" x1="280" y1="200" x2="304" y2="200"/>',
      '    <line class="contact" data-blade="auxf" x1="335" y1="85" x2="365" y2="85"/>',
      '    <line class="contact" data-blade="auxr" x1="335" y1="175" x2="365" y2="175"/>',
      '    <line class="contact" data-blade="intkm2" x1="460" y1="110" x2="430" y2="110"/>',
      '    <line class="contact" data-blade="intkm1" x1="460" y1="200" x2="430" y2="200"/>',
      // 线圈
      '<rect class="coil" data-coil="km1" x="540" y="86" width="80" height="48" rx="8"/>',
      '<rect class="coil" data-coil="km2" x="540" y="176" width="80" height="48" rx="8"/>',
      // 接点
      '<circle class="junction" cx="250" cy="110" r="3.5"/><circle class="junction" cx="250" cy="200" r="3.5"/>',
      '<circle class="junction" cx="280" cy="110" r="3.5"/><circle class="junction" cx="390" cy="110" r="3.5"/>',
      '<circle class="junction" cx="280" cy="200" r="3.5"/><circle class="junction" cx="390" cy="200" r="3.5"/>',
      '<circle class="junction" cx="660" cy="200" r="3.5"/>',
      // 文字
      svgText(30, 22, '控制电路（电气互锁）', 't-xs t-dim', 'start'),
      svgText(30, 28, 'L（相线）', 't-xs', 'start'),
      svgText(30, 248, 'N（零线）', 't-xs', 'start'),
      svgText(100, 24, 'FR 常闭', 't-xs t-dim'),
      svgText(180, 24, 'SB1 停止', 't-xs t-dim'),
      svgText(295, 100, 'SB2F', 't-xs t-dim'),
      svgText(350, 70, 'KM1 辅助常开', 't-xs t-dim'),
      svgText(445, 132, 'KM2 常闭（互锁）', 't-xs t-dim'),
      svgText(580, 114, 'KM1', 't-bold'),
      svgText(295, 190, 'SB2R', 't-xs t-dim'),
      svgText(350, 160, 'KM2 辅助常开', 't-xs t-dim'),
      svgText(445, 222, 'KM1 常闭（互锁）', 't-xs t-dim'),
      svgText(580, 204, 'KM2', 't-bold'),
      '</svg>',
      '<div class="dg-stats">',
      '  <div class="dg-stat">正转接触器 KM1 <b data-stat-km1>失电</b></div>',
      '  <div class="dg-stat">反转接触器 KM2 <b data-stat-km2>失电</b></div>',
      '  <div class="dg-stat">电机转向 <b data-stat-dir>停止</b></div>',
      '  <div class="dg-stat">互锁保护 <b data-stat-lock>待命</b></div>',
      '</div>',
      '<div class="dg-explain" data-explain aria-live="polite">按「正转」或「反转」起动：正转 KM1 按 L1→U、L2→V、L3→W 接线；反转 KM2 对调 L1、L3 两相（L1→W、L3→U），旋转磁场反向，电机反转。</div>',
      '<div class="dg-note is-danger" data-blocked-note hidden></div>',
      '<div class="dg-note"><b>考点：</b>正反转 = 对调任意两相。<b>互锁</b> = 对方接触器的辅助常闭触点串入本方线圈回路：KM1 吸合时其常闭断开，KM2 线圈回路被切断；反之亦然。这样即使误按或同时按下两只按钮，也不会让 KM1、KM2 同时吸合造成主电路相间短路。</div>'
    ].join('\n');

    host.innerHTML = '';
    host.appendChild(root);

    var el = {
      status: root.querySelector('[data-status]'),
      explain: root.querySelector('[data-explain]'),
      blockedNote: root.querySelector('[data-blocked-note]'),
      playBtn: root.querySelector('[data-act="pause"]'),
      stepBtn: root.querySelector('[data-act="step"]'),
      rotor: root.querySelector('[data-motor-rotor]'),
      swapA: root.querySelector('[data-swap="a"]'),
      swapB: root.querySelector('[data-swap="b"]')
    };

    function blade(name, closed, closedPts, openPts) {
      var node = root.querySelector('[data-blade="' + name + '"]');
      if (!node) return;
      var p = closed ? closedPts : openPts;
      node.setAttribute('x2', String(p[0]));
      node.setAttribute('y2', String(p[1]));
      node.classList.toggle('is-closed', !!closed);
    }
    function flow(name, on) {
      var nodes = root.querySelectorAll('[data-flow="' + name + '"]');
      for (var i = 0; i < nodes.length; i++) nodes[i].classList.toggle('is-on', !!on);
    }
    function coil(name, on) {
      var node = root.querySelector('[data-coil="' + name + '"]');
      if (node) node.classList.toggle('is-on', !!on);
    }

    function render() {
      var fwd = st.km1;
      var rev = st.km2;
      // 主触头
      blade('km1a', fwd, [262, 154], [262, 146]);
      blade('km1b', fwd, [262, 179], [262, 171]);
      blade('km1c', fwd, [262, 204], [262, 196]);
      blade('km2a', rev, [262, 254], [262, 246]);
      blade('km2b', rev, [262, 279], [262, 271]);
      blade('km2c', rev, [262, 304], [262, 296]);
      // QF 断路器始终闭合
      blade('qf1', true, [54, 76], [74, 76]);
      blade('qf2', true, [94, 76], [114, 76]);
      blade('qf3', true, [134, 76], [154, 76]);
      // 控制电路：互锁常闭在对方吸合时断开
      blade('fr', true, [88, 34], [88, 24]);
      blade('sb1', true, [168, 34], [168, 24]);
      blade('sb2f', false, [310, 116], [310, 124]);
      blade('sb2r', false, [310, 176], [310, 184]);
      blade('auxf', fwd, [365, 80], [379, 95]);
      blade('auxr', rev, [365, 170], [379, 185]);
      blade('intkm2', !rev, [430, 114], [430, 104]);
      blade('intkm1', !fwd, [430, 174], [430, 164]);
      coil('km1', fwd);
      coil('km2', rev);
      flow('common', true);
      flow('fwd1', fwd); flow('fwd2', fwd); flow('fwd3', fwd);
      flow('rev1', rev); flow('rev2', rev); flow('rev3', rev);
      if (el.swapA) el.swapA.classList.toggle('is-on', rev);
      if (el.swapB) el.swapB.classList.toggle('is-on', rev);
      // 电机转向动画
      if (el.rotor) {
        el.rotor.classList.toggle('is-running', fwd || rev);
        el.rotor.classList.toggle('is-reverse', rev);
      }
      setText(root, '[data-stat-km1]', fwd ? '吸合' : '失电');
      setText(root, '[data-stat-km2]', rev ? '吸合' : '失电');
      setText(root, '[data-stat-dir]', fwd ? '正转' : (rev ? '反转' : '停止'));
      setText(root, '[data-stat-lock]', (fwd || rev) ? '互锁生效（对方被锁住）' : '待命');
      var text;
      if (fwd) {
        text = 'KM1 吸合：L1→U、L2→V、L3→W，旋转磁场按 U→V→W 方向，电机正转。KM1 辅助常开自锁、辅助常闭断开，锁住反转回路。';
      } else if (rev) {
        text = 'KM2 吸合：主电路对调了 L1、L3 两相（L1→W、L3→U），旋转磁场反向，电机反转。KM2 辅助常闭断开，锁住正转回路。';
      } else if (st.blocked) {
        text = '互锁生效：' + st.blocked;
      } else {
        text = '按「正转」或「反转」起动。两只接触器的辅助常闭触点互相串入对方线圈回路，构成电气互锁，防止同时吸合造成相间短路。';
      }
      if (el.explain) el.explain.textContent = text;
      if (el.blockedNote) {
        el.blockedNote.hidden = !st.blocked;
        el.blockedNote.textContent = st.blocked;
      }
      if (el.status) {
        if (st.reduced) {
          el.status.textContent = '静态分步模式：点「分步」逐步演示';
          el.status.className = 'dg-badge is-warn';
        } else if (rev) {
          el.status.textContent = '反转运行';
          el.status.className = 'dg-badge is-warn';
        } else if (fwd) {
          el.status.textContent = '正转运行';
          el.status.className = 'dg-badge is-live';
        } else if (st.blocked) {
          el.status.textContent = '互锁保护动作';
          el.status.className = 'dg-badge is-danger';
        } else {
          el.status.textContent = '待机';
          el.status.className = 'dg-badge';
        }
      }
      root.classList.toggle('is-paused', st.paused || st.reduced);
      root.setAttribute('data-km1', fwd ? 'on' : 'off');
      root.setAttribute('data-km2', rev ? 'on' : 'off');
      root.setAttribute('data-dir', fwd ? 'forward' : (rev ? 'reverse' : 'none'));
      root.setAttribute('data-blocked', st.blocked ? 'true' : 'false');
      root.setAttribute('data-paused', (st.paused || st.reduced) ? 'true' : 'false');
      root.setAttribute('data-reduced', st.reduced ? 'true' : 'false');
      if (el.playBtn) {
        el.playBtn.disabled = st.reduced;
        el.playBtn.textContent = st.reduced ? '静态模式' : (st.paused ? '继续动画' : '暂停动画');
        setPressed(el.playBtn, !st.reduced && !st.paused);
      }
      if (el.stepBtn) el.stepBtn.hidden = !st.reduced;
    }

    function startForward() {
      if (st.km1) return;
      if (st.km2) {
        st.blocked = '反转接触器 KM2 正在吸合，串在正转线圈回路中的 KM2 常闭触点已断开，KM1 无法吸合；先按「停止 SB1」再起动正转。';
        render();
        return;
      }
      st.km1 = true;
      st.dir = 'forward';
      st.blocked = '';
      render();
    }
    function startReverse() {
      if (st.km2) return;
      if (st.km1) {
        st.blocked = '正转接触器 KM1 正在吸合，串在反转线圈回路中的 KM1 常闭触点已断开，KM2 无法吸合；先按「停止 SB1」再起动反转。';
        render();
        return;
      }
      st.km2 = true;
      st.dir = 'reverse';
      st.blocked = '';
      render();
    }
    function startBoth() {
      // 模拟同时按下：先吸合的接触器立即锁住对方
      st.km1 = true;
      st.km2 = false;
      st.dir = 'forward';
      st.blocked = '同时按下正转与反转：先吸合的 KM1 立即断开其辅助常闭触点，KM2 线圈回路被切断而无法吸合，避免主电路相间短路。';
      render();
    }
    function stopAll() {
      st.km1 = false;
      st.km2 = false;
      st.dir = 'none';
      st.blocked = '';
      render();
    }
    function resetAll() {
      st.paused = false;
      st.stepIdx = 0;
      stopAll();
      render();
    }
    function stepForward() {
      var n = st.stepIdx % 4;
      st.stepIdx += 1;
      if (n === 0) startForward();
      else if (n === 1) stopAll();
      else if (n === 2) startReverse();
      else stopAll();
    }

    rt.on(root.querySelector('[data-act="fwd"]'), 'click', function () { startForward(); });
    rt.on(root.querySelector('[data-act="rev"]'), 'click', function () { startReverse(); });
    rt.on(root.querySelector('[data-act="stop"]'), 'click', function () { stopAll(); });
    rt.on(root.querySelector('[data-act="both"]'), 'click', function () { startBoth(); });
    rt.on(root.querySelector('[data-act="reset"]'), 'click', function () { resetAll(); });
    rt.on(el.playBtn, 'click', function () {
      if (st.reduced) return;
      st.paused = !st.paused;
      render();
    });
    rt.on(el.stepBtn, 'click', function () { stepForward(); });

    var reduced = watchReduced(function (isReduced) {
      st.reduced = isReduced;
      if (!isReduced) st.paused = false;
      render();
    });
    rt.add(reduced.dispose);

    st.reduced = reduced.reduced;
    render();

    return finishMount(host, rt);
  }

  /* ============================== 4. star-delta 星三角起动 ============================== */

  var STAR_DELTA_CSS = [
    '__P__ .dg-svg .wind{fill:none;stroke:var(--border,#DCE3EE);stroke-width:2;stroke-dasharray:5 5}',
    '__P__ .dg-svg .conn{transition:opacity .2s}',
    '__P__ .dg-svg .conn[data-conn="y"]{opacity:.32}',
    '__P__ .dg-svg .conn[data-conn="y"].is-active{opacity:1}',
    '__P__ .dg-svg .conn[data-conn="delta"]{opacity:.32}',
    '__P__ .dg-svg .conn[data-conn="delta"].is-active{opacity:1}',
    '__P__ .dg-svg .delta-wire{fill:none;stroke:var(--amber,#B45309);stroke-width:3.5;stroke-linecap:round}',
    '__P__ .dg-svg .y-wire{fill:none;stroke:var(--ok,#15803D);stroke-width:3.5;stroke-linecap:round}',
    '__P__ .dg-bars{margin:10px 0 0;display:flex;flex-direction:column;gap:7px}',
    '__P__ .dg-bar-row{display:flex;align-items:center;gap:10px;font-size:12.5px;color:var(--text-dim,#51607A)}',
    '__P__ .dg-bar-row>span{flex:0 0 180px}',
    '__P__ .dg-bar-track{position:relative;flex:1 1 auto;height:16px;border-radius:999px;background:var(--bg-soft,#EDF1F8);border:1px solid var(--border,#DCE3EE);overflow:hidden}',
    '__P__ .dg-bar-fill{display:block;height:100%;border-radius:999px;background:var(--accent,#2563EB);transition:width .3s}',
    '__P__ .dg-bar-fill.is-ok{background:var(--ok,#15803D)}',
    '__P__ .dg-bar-fill.is-amber{background:var(--amber,#B45309)}',
    '__P__ .dg-bar-row b{flex:0 0 54px;text-align:right;font-variant-numeric:tabular-nums;color:var(--text,#0F172A)}',
    '__P__ .dg-bar-row.is-active{color:var(--text,#0F172A);font-weight:700}',
    '__P__ .dg-bar-row.is-active .dg-bar-track{box-shadow:0 0 0 2px var(--accent-soft,#E3ECFD)}',
    '@media (max-width:560px){__P__ .dg-bar-row{flex-wrap:wrap;gap:4px 10px}__P__ .dg-bar-row>span{flex:0 0 100%}}'
  ].join('\n');
  DEMO_CSS['star-delta'] = STAR_DELTA_CSS;

  function mountStarDelta(host) {
    injectStyles();
    beginMount(host);
    var rt = createRuntime();
    var root = mk('div', 'dg-demo dg-demo-star-delta');
    root.setAttribute('data-demo', 'star-delta');

    var st = {
      stage: 'idle', auto: true, paused: false, reduced: false, countdown: 3.0, stepIdx: 0
    };
    var timerId = 0;

    root.innerHTML = [
      '<div class="dg-row">',
      '  <button type="button" class="dg-btn is-ok" data-act="start">起动（Y→△）</button>',
      '  <button type="button" class="dg-btn" data-act="step" hidden>下一步</button>',
      '  <button type="button" class="dg-btn" data-act="mode-auto" aria-pressed="true">自动切换（KT 时间继电器）</button>',
      '  <button type="button" class="dg-btn" data-act="mode-manual" aria-pressed="false">手动步进</button>',
      '  <button type="button" class="dg-btn" data-act="pause" aria-pressed="true">暂停</button>',
      '  <button type="button" class="dg-btn" data-act="reset">重置</button>',
      '  <span class="dg-badge" data-status aria-live="polite">待机</span>',
      '</div>',
      '<svg class="dg-svg" viewBox="0 0 760 440" role="img" aria-label="星三角起动主电路与绕组重接">',
      // ---- 电源与主电路 ----
      svgText(32, 52, 'L1', 't-xs', 'start'),
      svgText(32, 77, 'L2', 't-xs', 'start'),
      svgText(32, 102, 'L3', 't-xs', 'start'),
      svgPath('M32,60 H80', 'w w-l1'),
      svgPath('M32,85 H80', 'w w-l2'),
      svgPath('M32,110 H80', 'w w-l3'),
      svgPath('M110,60 H170', 'w'),
      svgPath('M110,85 H170', 'w'),
      svgPath('M110,110 H170', 'w'),
      svgPath('M200,60 H400 V130', 'w'),
      svgPath('M200,85 H490 V130', 'w'),
      svgPath('M200,110 H580 V130', 'w'),
      svgText(95, 44, 'QF 断路器', 't-xs t-dim'),
      svgText(185, 44, 'KM 主触头', 't-xs t-dim'),
      // ---- 端子与绕组（虚线表示内部绕组）----
      '  <line class="wind" x1="400" y1="130" x2="490" y2="290"/>',
      '  <line class="wind" x1="490" y1="130" x2="580" y2="290"/>',
      '  <line class="wind" x1="580" y1="130" x2="400" y2="290"/>',
      svgText(392, 134, 'U1', 't-sm', 'end'),
      svgText(482, 134, 'V1', 't-sm', 'end'),
      svgText(572, 134, 'W1', 't-sm', 'end'),
      svgText(392, 294, 'W2', 't-sm', 'end'),
      svgText(482, 294, 'U2', 't-sm', 'end'),
      svgText(572, 294, 'V2', 't-sm', 'end'),
      svgText(300, 222, '三相绕组', 't-xs t-dim'),
      svgText(300, 238, 'U / V / W', 't-xs t-dim'),
      // ---- 电流动画 ----
      svgPath('M32,60 H400 V130', 'flow', ' data-flow="l1"'),
      svgPath('M32,85 H490 V130', 'flow', ' data-flow="l2"'),
      svgPath('M32,110 H580 V130', 'flow', ' data-flow="l3"'),
      svgPath('M400,290 V340 H580 V290', 'flow', ' data-flow="y"'),
      svgPath('M400,130 V290', 'flow', ' data-flow="d1"'),
      svgPath('M490,130 V290', 'flow', ' data-flow="d2"'),
      svgPath('M580,130 V290', 'flow', ' data-flow="d3"'),
      // ---- QF / KM 触点 ----
      '  <line class="contact" data-blade="qf1" x1="80" y1="60" x2="110" y2="60"/>',
      '  <line class="contact" data-blade="qf2" x1="80" y1="85" x2="110" y2="85"/>',
      '  <line class="contact" data-blade="qf3" x1="80" y1="110" x2="110" y2="110"/>',
      '  <line class="contact" data-blade="km1" x1="170" y1="60" x2="200" y2="60"/>',
      '  <line class="contact" data-blade="km2" x1="170" y1="85" x2="200" y2="85"/>',
      '  <line class="contact" data-blade="km3" x1="170" y1="110" x2="200" y2="110"/>',
      // ---- Y 接法（KMY）----
      '  <g class="conn" data-conn="y">',
      '    <path class="y-wire" d="M400,290 V296"/>',
      '    <path class="y-wire" d="M490,290 V296"/>',
      '    <path class="y-wire" d="M580,290 V296"/>',
      '    <line class="contact" data-blade="kmy1" x1="400" y1="324" x2="400" y2="296"/>',
      '    <line class="contact" data-blade="kmy2" x1="490" y1="324" x2="490" y2="296"/>',
      '    <line class="contact" data-blade="kmy3" x1="580" y1="324" x2="580" y2="296"/>',
      '    <path class="y-wire" d="M400,324 V340 H580 V324"/>',
      '    <circle class="term" cx="490" cy="340" r="4"/>',
      '    <circle class="term" cx="400" cy="290" r="4"/>',
      '    <circle class="term" cx="490" cy="290" r="4"/>',
      '    <circle class="term" cx="580" cy="290" r="4"/>',
      svgText(490, 364, 'KMY 闭合：U2、V2、W2 短接成星点（每相 220V）', 't-xs'),
      '  </g>',
      // ---- △ 接法（KMΔ）----
      '  <g class="conn" data-conn="delta">',
      '    <path class="delta-wire" d="M400,130 V196"/>',
      '    <path class="delta-wire" d="M490,130 V196"/>',
      '    <path class="delta-wire" d="M580,130 V196"/>',
      '    <line class="contact" data-blade="kmd1" x1="400" y1="224" x2="400" y2="196"/>',
      '    <line class="contact" data-blade="kmd2" x1="490" y1="224" x2="490" y2="196"/>',
      '    <line class="contact" data-blade="kmd3" x1="580" y1="224" x2="580" y2="196"/>',
      '    <path class="delta-wire" d="M400,224 V290"/>',
      '    <path class="delta-wire" d="M490,224 V290"/>',
      '    <path class="delta-wire" d="M580,224 V290"/>',
      '    <circle class="term" cx="400" cy="130" r="4"/>',
      '    <circle class="term" cx="490" cy="130" r="4"/>',
      '    <circle class="term" cx="580" cy="130" r="4"/>',
      svgText(490, 412, 'KMΔ 闭合：U1—W2、V1—U2、W1—V2，绕组接成 △，每相 380V', 't-xs'),
      '  </g>',
      // 端子圆点（顶层，避免被连线覆盖）
      '<circle class="term" cx="400" cy="130" r="4"/><circle class="term" cx="490" cy="130" r="4"/><circle class="term" cx="580" cy="130" r="4"/>',
      '<circle class="term" cx="400" cy="290" r="4"/><circle class="term" cx="490" cy="290" r="4"/><circle class="term" cx="580" cy="290" r="4"/>',
      '</svg>',
      '<div class="dg-bars" aria-label="起动电流与起动转矩对比（以全压直接起动为 100%）">',
      '  <div class="dg-bar-row" data-row="cur-direct"><span>直接起动电流（△ 全压）</span><div class="dg-bar-track"><i class="dg-bar-fill" style="width:100%"></i></div><b>100%</b></div>',
      '  <div class="dg-bar-row" data-row="cur-y"><span>Y 起动电流</span><div class="dg-bar-track"><i class="dg-bar-fill is-ok" style="width:33.3%"></i></div><b>≈1/3</b></div>',
      '  <div class="dg-bar-row" data-row="tor-direct"><span>直接起动转矩（△ 全压）</span><div class="dg-bar-track"><i class="dg-bar-fill" style="width:100%"></i></div><b>100%</b></div>',
      '  <div class="dg-bar-row" data-row="tor-y"><span>Y 起动转矩</span><div class="dg-bar-track"><i class="dg-bar-fill is-ok" style="width:33.3%"></i></div><b>≈1/3</b></div>',
      '</div>',
      '<div class="dg-stats">',
      '  <div class="dg-stat">主接触器 KM <b data-stat-km>断开</b></div>',
      '  <div class="dg-stat">星点接触器 KMY <b data-stat-kmy>断开</b></div>',
      '  <div class="dg-stat">三角形接触器 KMΔ <b data-stat-kmd>断开</b></div>',
      '  <div class="dg-stat">时间继电器 KT <b data-stat-kt>—</b></div>',
      '</div>',
      '<div class="dg-explain" data-explain aria-live="polite">星-三角（Y-△）起动：起动时绕组接成星形，每相电压降到 220V，起动电流与起动转矩都只有直接起动的 1/3；起动结束后切换成三角形全压运行。</div>',
      '<div class="dg-note is-warn"><b>适用条件：</b>仅适用于<b>正常运行为 △ 接法</b>的电机（铭牌标 380V/△）。若电机正常运行为星形接法，不能用 Y-△ 起动；一般用于轻载或空载起动。</div>'
    ].join('\n');

    host.innerHTML = '';
    host.appendChild(root);

    var el = {
      status: root.querySelector('[data-status]'),
      explain: root.querySelector('[data-explain]'),
      startBtn: root.querySelector('[data-act="start"]'),
      stepBtn: root.querySelector('[data-act="step"]'),
      pauseBtn: root.querySelector('[data-act="pause"]'),
      autoBtn: root.querySelector('[data-act="mode-auto"]'),
      manualBtn: root.querySelector('[data-act="mode-manual"]'),
      rows: {
        curDirect: root.querySelector('[data-row="cur-direct"]'),
        curY: root.querySelector('[data-row="cur-y"]'),
        torDirect: root.querySelector('[data-row="tor-direct"]'),
        torY: root.querySelector('[data-row="tor-y"]')
      },
      yGroup: root.querySelector('[data-conn="y"]'),
      deltaGroup: root.querySelector('[data-conn="delta"]')
    };

    function blade(name, closed, closedPts, openPts) {
      var node = root.querySelector('[data-blade="' + name + '"]');
      if (!node) return;
      var p = closed ? closedPts : openPts;
      node.setAttribute('x2', String(p[0]));
      node.setAttribute('y2', String(p[1]));
      node.classList.toggle('is-closed', !!closed);
    }
    function flow(name, on) {
      var node = root.querySelector('[data-flow="' + name + '"]');
      if (node) node.classList.toggle('is-on', !!on);
    }
    function clearTimer() {
      if (timerId) { clearInterval(timerId); timerId = 0; }
    }

    function render() {
      var km = st.stage !== 'idle';
      var kmy = st.stage === 'ystart';
      var kmd = st.stage === 'delta';
      blade('qf1', true, [110, 66], [124, 66]);
      blade('qf2', true, [110, 91], [124, 91]);
      blade('qf3', true, [110, 116], [124, 116]);
      blade('km1', km, [200, 66], [214, 66]);
      blade('km2', km, [200, 91], [214, 91]);
      blade('km3', km, [200, 116], [214, 116]);
      blade('kmy1', kmy, [405, 296], [414, 296]);
      blade('kmy2', kmy, [495, 296], [504, 296]);
      blade('kmy3', kmy, [585, 296], [594, 296]);
      blade('kmd1', kmd, [405, 196], [414, 196]);
      blade('kmd2', kmd, [495, 196], [504, 196]);
      blade('kmd3', kmd, [585, 196], [594, 196]);
      if (el.yGroup) el.yGroup.classList.toggle('is-active', kmy);
      if (el.deltaGroup) el.deltaGroup.classList.toggle('is-active', kmd);
      flow('l1', km); flow('l2', km); flow('l3', km);
      flow('y', kmy);
      flow('d1', kmd); flow('d2', kmd); flow('d3', kmd);
      setText(root, '[data-stat-km]', km ? '闭合' : '断开');
      setText(root, '[data-stat-kmy]', kmy ? '闭合（星点）' : '断开');
      setText(root, '[data-stat-kmd]', kmd ? '闭合（三角形）' : '断开');
      setText(root, '[data-stat-kt]', st.stage === 'ystart' ? ('倒计时 ' + st.countdown.toFixed(1) + ' s') : (kmd ? '计时结束' : '—'));
      // 对比条高亮
      var yActive = kmy;
      var dActive = kmd;
      if (el.rows.curY) el.rows.curY.classList.toggle('is-active', yActive);
      if (el.rows.torY) el.rows.torY.classList.toggle('is-active', yActive);
      if (el.rows.curDirect) el.rows.curDirect.classList.toggle('is-active', dActive);
      if (el.rows.torDirect) el.rows.torDirect.classList.toggle('is-active', dActive);
      // 文案
      var text;
      if (st.stage === 'idle') {
        text = '待机：按「起动」后先接成星形（Y）限流起动，约 3 秒后由时间继电器 KT 自动切换为三角形（△）全压运行。';
      } else if (st.stage === 'ystart') {
        text = 'Y 起动：KM、KMY 闭合，U2、V2、W2 短接成星点，每相电压为 220V（380V 的 1/√3）；起动电流、起动转矩均为直接起动的 1/3，起到限流作用。';
      } else if (st.stage === 'transition') {
        text = '切换过程：KMY 先断开、KMΔ 后闭合（先断后合），避免星点与三角形接法同时接通造成相间短路。';
      } else {
        text = '△ 运行：KMY 断开、KMΔ 闭合，U1—W2、V1—U2、W1—V2 连成三角形，每相承受 380V 线电压，电机进入全压运行。';
      }
      if (el.explain) el.explain.textContent = text;
      // 状态徽标/按钮
      if (el.status) {
        if (st.reduced) {
          el.status.textContent = '静态分步模式：点「下一步」逐步演示';
          el.status.className = 'dg-badge is-warn';
        } else if (st.paused && st.stage === 'ystart') {
          el.status.textContent = '已暂停（倒计时冻结）';
          el.status.className = 'dg-badge is-warn';
        } else if (st.stage === 'ystart') {
          el.status.textContent = 'Y 起动中（限流）';
          el.status.className = 'dg-badge is-live';
        } else if (st.stage === 'delta') {
          el.status.textContent = '△ 全压运行';
          el.status.className = 'dg-badge is-live';
        } else if (st.stage === 'transition') {
          el.status.textContent = '切换中（先断后合）';
          el.status.className = 'dg-badge is-warn';
        } else {
          el.status.textContent = '待机';
          el.status.className = 'dg-badge';
        }
      }
      if (el.startBtn) el.startBtn.hidden = !st.auto || st.reduced;
      if (el.stepBtn) el.stepBtn.hidden = st.auto && !st.reduced;
      if (el.pauseBtn) {
        el.pauseBtn.hidden = !st.auto || st.reduced;
        el.pauseBtn.textContent = st.paused ? '继续' : '暂停';
        setPressed(el.pauseBtn, !st.paused);
      }
      if (el.autoBtn) {
        setPressed(el.autoBtn, st.auto && !st.reduced);
        el.autoBtn.disabled = st.reduced;
      }
      if (el.manualBtn) setPressed(el.manualBtn, !st.auto || st.reduced);
      root.classList.toggle('is-paused', st.paused || st.reduced);
      root.setAttribute('data-stage', st.stage);
      root.setAttribute('data-km', km ? 'on' : 'off');
      root.setAttribute('data-kmy', kmy ? 'on' : 'off');
      root.setAttribute('data-kmd', kmd ? 'on' : 'off');
      root.setAttribute('data-auto', (st.auto && !st.reduced) ? 'true' : 'false');
      root.setAttribute('data-countdown', st.countdown.toFixed(1));
      root.setAttribute('data-paused', (st.paused || st.reduced) ? 'true' : 'false');
      root.setAttribute('data-reduced', st.reduced ? 'true' : 'false');
    }

    function setStage(stage) {
      st.stage = stage;
      st.countdown = stage === 'ystart' ? 3.0 : 0;
      render();
    }
    function startAuto() {
      if (!st.auto || st.reduced || st.stage !== 'idle') return;
      st.paused = false;
      setStage('ystart');
      clearTimer();
      timerId = setInterval(function () {
        if (st.paused || st.reduced || st.stage !== 'ystart') return;
        st.countdown = Math.round((st.countdown - 0.1) * 10) / 10;
        if (st.countdown <= 0) {
          clearTimer();
          setStage('transition');
          rt.timeout(function () {
            if (st.stage === 'transition') setStage('delta');
          }, 320);
        } else {
          render();
        }
      }, 100);
    }
    function stepManual() {
      var order = ['idle', 'ystart', 'transition', 'delta'];
      var i = order.indexOf(st.stage);
      clearTimer();
      st.paused = false;
      setStage(order[(i + 1) % 4]);
      if (st.stage === 'idle') st.countdown = 3.0;
      render();
    }
    function setAuto(isAuto) {
      if (st.reduced && isAuto) return;
      st.auto = isAuto;
      if (!st.auto) clearTimer();
      render();
    }
    function resetAll() {
      clearTimer();
      st.auto = !st.reduced;
      st.paused = false;
      st.countdown = 3.0;
      setStage('idle');
    }

    rt.on(el.startBtn, 'click', startAuto);
    rt.on(el.stepBtn, 'click', stepManual);
    rt.on(root.querySelector('[data-act="reset"]'), 'click', resetAll);
    rt.on(el.autoBtn, 'click', function () { setAuto(true); });
    rt.on(el.manualBtn, 'click', function () { setAuto(false); });
    rt.on(el.pauseBtn, 'click', function () {
      if (st.reduced) return;
      st.paused = !st.paused;
      render();
    });
    rt.add(clearTimer);

    var reduced = watchReduced(function (isReduced) {
      st.reduced = isReduced;
      if (isReduced) { st.auto = false; st.paused = false; clearTimer(); }
      else { st.auto = true; }
      render();
    });
    rt.add(reduced.dispose);

    st.reduced = reduced.reduced;
    if (st.reduced) st.auto = false;
    render();

    return finishMount(host, rt);
  }

  /* ============================== 5. two-way-switch 两地控制一盏灯 ============================== */

  var TWO_WAY_CSS = [
    '__P__ .dg-svg .lamp{fill:var(--card,#FFFFFF);stroke:var(--text-dim,#51607A);stroke-width:2.5}',
    '__P__ .dg-svg .lamp.is-on{fill:var(--amber-soft,#FDF0DC);stroke:var(--amber,#B45309);stroke-width:3}',
    '__P__ .dg-svg .lamp-x{stroke:var(--text-dim,#51607A);stroke-width:2.5;stroke-linecap:round}',
    '__P__ .dg-svg .lamp.is-on .lamp-x{stroke:var(--amber,#B45309)}',
    '__P__ .dg-svg .glow{fill:var(--amber,#B45309);opacity:0;transition:opacity .2s}',
    '__P__ .dg-svg .glow.is-on{opacity:.26}',
    '__P__ .dg-svg .blade{stroke:var(--text,#0F172A);stroke-width:3.5;stroke-linecap:round;transition:all .18s}',
    '__P__ .dg-svg .pivot{fill:var(--text,#0F172A)}',
    '__P__ .dg-svg .throw-dot{fill:var(--text-dim,#51607A)}',
    '__P__ .dg-svg .presszone{fill:rgba(37,99,235,0);cursor:pointer}',
    '__P__ .dg-svg .sw-plate{fill:var(--card,#FFFFFF);stroke:var(--border,#DCE3EE);stroke-width:1.5}',
    '__P__ .dg-svg .presszone:focus-visible{outline:2px solid var(--accent,#2563EB);outline-offset:1px}',
    '__P__ .dg-svg .sw-label{font-size:12px;font-weight:700}',
    '@media (prefers-reduced-motion:reduce){__P__ .dg-svg .blade{transition:none}__P__ .dg-svg .glow{transition:none}}'
  ].join('\n');
  DEMO_CSS['two-way-switch'] = TWO_WAY_CSS;

  function mountTwoWaySwitch(host) {
    injectStyles();
    beginMount(host);
    var rt = createRuntime();
    var root = mk('div', 'dg-demo dg-demo-two-way-switch');
    root.setAttribute('data-demo', 'two-way-switch');

    var st = { a: 'T1', b: 'T1', paused: false, reduced: false, stepIdx: 0 };

    root.innerHTML = [
      '<div class="dg-row">',
      '  <button type="button" class="dg-btn" data-act="sw-a">拨动开关 A（楼下）</button>',
      '  <button type="button" class="dg-btn" data-act="sw-b">拨动开关 B（楼上）</button>',
      '  <button type="button" class="dg-btn" data-act="pause" aria-pressed="true">暂停动画</button>',
      '  <button type="button" class="dg-btn" data-act="step" hidden>分步（拨 A）</button>',
      '  <button type="button" class="dg-btn" data-act="reset">重置</button>',
      '  <span class="dg-badge" data-status aria-live="polite">灯亮</span>',
      '</div>',
      '<svg class="dg-svg" viewBox="0 0 700 320" role="img" aria-label="两地控制一盏灯：两只单刀双掷开关">',
      svgText(34, 58, 'L（相线）', 't-xs', 'start'),
      svgPath('M40,70 H140', 'w w-l1'),
      // 开关 A
      '  <rect class="sw-plate" x="112" y="26" width="130" height="88" rx="12"/>',
      '<g data-press="a" role="switch" tabindex="0" aria-label="拨动开关 A（楼下）" aria-checked="false">',
      '  <rect class="presszone" x="102" y="16" width="150" height="108" rx="12"/>',
      '  <circle class="pivot" cx="140" cy="70" r="5"/>',
      '  <circle class="throw-dot" cx="220" cy="40" r="4"/>',
      '  <circle class="throw-dot" cx="220" cy="100" r="4"/>',
      '  <line class="blade" data-blade="a" x1="140" y1="70" x2="220" y2="40"/>',
      svgText(177, 18, '开关 A（楼下）', 'sw-label'),
      svgText(177, 132, '点击拨动', 't-xs t-dim'),
      '  <text x="238" y="44" class="t-xs t-dim">Ⅰ</text>',
      '  <text x="238" y="104" class="t-xs t-dim">Ⅱ</text>',
      '</g>',
      // 旅行线
      svgPath('M220,40 H500', 'w'),
      svgPath('M220,100 H500', 'w'),
      svgText(360, 28, '旅行线 Ⅰ', 't-xs t-dim'),
      svgText(360, 122, '旅行线 Ⅱ', 't-xs t-dim'),
      // 开关 B
      '  <rect class="sw-plate" x="484" y="26" width="130" height="88" rx="12"/>',
      '<g data-press="b" role="switch" tabindex="0" aria-label="拨动开关 B（楼上）" aria-checked="false">',
      '  <rect class="presszone" x="474" y="16" width="150" height="108" rx="12"/>',
      '  <circle class="pivot" cx="560" cy="70" r="5"/>',
      '  <circle class="throw-dot" cx="500" cy="40" r="4"/>',
      '  <circle class="throw-dot" cx="500" cy="100" r="4"/>',
      '  <line class="blade" data-blade="b" x1="560" y1="70" x2="500" y2="40"/>',
      svgText(549, 18, '开关 B（楼上）', 'sw-label'),
      svgText(549, 132, '点击拨动', 't-xs t-dim'),
      '</g>',
      // 灯与零线
      svgPath('M560,70 H616', 'w w-n'),
      '<circle class="glow" data-glow cx="642" cy="70" r="34"/>',
      '<circle class="lamp" data-lamp cx="642" cy="70" r="24"/>',
      '<line class="lamp-x" x1="625" y1="53" x2="659" y2="87"/>',
      '<line class="lamp-x" x1="659" y1="53" x2="625" y2="87"/>',
      svgText(642, 118, '照明灯', 't-xs'),
      svgPath('M642,94 V240', 'w w-n'),
      svgPath('M40,240 H680', 'w w-n'),
      svgText(40, 262, 'N（零线）', 't-xs', 'start'),
      // 电流路径
      svgPath('M40,70 H140', 'flow', ' data-flow="lamp"'),
      svgText(360, 178, '开关必须控相线：相线（L）进开关、经旅行线到另一只开关，灯的另一端接零线（N）', 't-xs t-dim'),
      '</svg>',
      '<div class="dg-stats">',
      '  <div class="dg-stat">开关 A（楼下） <b data-stat-a>接通 Ⅰ</b></div>',
      '  <div class="dg-stat">开关 B（楼上） <b data-stat-b>接通 Ⅰ</b></div>',
      '  <div class="dg-stat">照明灯 <b data-stat-lamp>亮</b></div>',
      '</div>',
      '<div class="dg-explain" data-explain aria-live="polite">两只单刀双掷（双联）开关的旅行线两两相连，组成两地控制。任一开关拨动一下，电路状态就翻转：楼下能开、楼上能关，楼上也能开、楼下也能关。</div>',
      '<div class="dg-note"><b>正确接法：</b>相线（L）先进开关、再经旅行线到另一只开关，最后到灯，灯的零线直接回 N。开关必须控相线；若把开关接在零线上，灯虽然能开关，但关灯后灯头仍带电，检修时容易触电，属于重大隐患。</div>'
    ].join('\n');

    host.innerHTML = '';
    host.appendChild(root);

    var el = {
      status: root.querySelector('[data-status]'),
      explain: root.querySelector('[data-explain]'),
      lamp: root.querySelector('[data-lamp]'),
      glow: root.querySelector('[data-glow]'),
      flowPath: root.querySelector('[data-flow="lamp"]'),
      bladeA: root.querySelector('[data-blade="a"]'),
      bladeB: root.querySelector('[data-blade="b"]'),
      groupA: root.querySelector('[data-press="a"]'),
      groupB: root.querySelector('[data-press="b"]'),
      btnA: root.querySelector('[data-act="sw-a"]'),
      btnB: root.querySelector('[data-act="sw-b"]'),
      pauseBtn: root.querySelector('[data-act="pause"]'),
      stepBtn: root.querySelector('[data-act="step"]')
    };

    function render() {
      var on = st.a === st.b;
      var aY = st.a === 'T1' ? 40 : 100;
      var bY = st.b === 'T1' ? 40 : 100;
      if (el.bladeA) { el.bladeA.setAttribute('x2', '220'); el.bladeA.setAttribute('y2', String(aY)); }
      if (el.bladeB) { el.bladeB.setAttribute('x2', '500'); el.bladeB.setAttribute('y2', String(bY)); }
      if (el.lamp) el.lamp.classList.toggle('is-on', on);
      if (el.glow) el.glow.classList.toggle('is-on', on);
      // 电流路径：L → A 公共端 → 所选旅行线 → B 公共端 → 灯（回路闭合时到 N）
      var d = 'M40,70 L140,70 L220,' + aY + ' L500,' + aY;
      if (on) d += ' L560,70 L616,70 M642,94 L642,240 L40,240';
      if (el.flowPath) {
        el.flowPath.setAttribute('d', d);
        el.flowPath.classList.toggle('is-on', on);
      }
      if (el.groupA) el.groupA.setAttribute('aria-checked', st.a === 'T2' ? 'true' : 'false');
      if (el.groupB) el.groupB.setAttribute('aria-checked', st.b === 'T2' ? 'true' : 'false');
      setText(root, '[data-stat-a]', '接通 ' + (st.a === 'T1' ? 'Ⅰ' : 'Ⅱ'));
      setText(root, '[data-stat-b]', '接通 ' + (st.b === 'T1' ? 'Ⅰ' : 'Ⅱ'));
      setText(root, '[data-stat-lamp]', on ? '亮' : '灭');
      if (el.btnA) {
        el.btnA.textContent = '拨动开关 A（楼下）· 当前 ' + (st.a === 'T1' ? 'Ⅰ' : 'Ⅱ');
        setPressed(el.btnA, st.a === 'T2');
      }
      if (el.btnB) {
        el.btnB.textContent = '拨动开关 B（楼上）· 当前 ' + (st.b === 'T1' ? 'Ⅰ' : 'Ⅱ');
        setPressed(el.btnB, st.b === 'T2');
      }
      if (el.explain) {
        el.explain.textContent = on
          ? '灯亮：两只开关同时接通同一条旅行线，相线经 A → 旅行线 → B → 灯 → 零线形成闭合回路。此时拨动任意一只开关，都会切断回路使灯熄灭。'
          : '灯灭：两只开关接通的旅行线不同，回路在开关处断开。此时拨动任意一只开关，都能让两只开关重新接通同一条旅行线，使灯点亮。';
      }
      if (el.status) {
        if (st.reduced) {
          el.status.textContent = '静态分步模式：点「分步」或直接拨动开关';
          el.status.className = 'dg-badge is-warn';
        } else {
          el.status.textContent = on ? '灯亮' : '灯灭';
          el.status.className = 'dg-badge' + (on ? ' is-warn' : '');
        }
      }
      if (el.pauseBtn) {
        el.pauseBtn.disabled = st.reduced;
        el.pauseBtn.textContent = st.reduced ? '静态模式' : (st.paused ? '继续动画' : '暂停动画');
        setPressed(el.pauseBtn, !st.reduced && !st.paused);
      }
      if (el.stepBtn) el.stepBtn.hidden = !st.reduced;
      root.classList.toggle('is-paused', st.paused || st.reduced);
      root.setAttribute('data-lamp', on ? 'on' : 'off');
      root.setAttribute('data-switch-a', st.a);
      root.setAttribute('data-switch-b', st.b);
      root.setAttribute('data-paused', (st.paused || st.reduced) ? 'true' : 'false');
      root.setAttribute('data-reduced', st.reduced ? 'true' : 'false');
    }

    function toggleA() { st.a = st.a === 'T1' ? 'T2' : 'T1'; render(); }
    function toggleB() { st.b = st.b === 'T1' ? 'T2' : 'T1'; render(); }
    function resetAll() {
      st.a = 'T1';
      st.b = 'T1';
      st.paused = false;
      st.stepIdx = 0;
      render();
    }

    rt.on(el.btnA, 'click', toggleA);
    rt.on(el.btnB, 'click', toggleB);
    rt.on(root.querySelector('[data-act="reset"]'), 'click', resetAll);
    rt.on(el.pauseBtn, 'click', function () {
      if (st.reduced) return;
      st.paused = !st.paused;
      render();
    });
    rt.on(el.stepBtn, 'click', toggleA);

    function bindSwitchGroup(group, toggle) {
      if (!group) return;
      rt.on(group, 'click', function (e) {
        e.preventDefault();
        toggle();
      });
      rt.on(group, 'keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          e.preventDefault();
          toggle();
        }
      });
    }
    bindSwitchGroup(el.groupA, toggleA);
    bindSwitchGroup(el.groupB, toggleB);

    var reduced = watchReduced(function (isReduced) {
      st.reduced = isReduced;
      if (!isReduced) st.paused = false;
      render();
    });
    rt.add(reduced.dispose);

    st.reduced = reduced.reduced;
    render();

    return finishMount(host, rt);
  }

  /* ============================== 注册 ============================== */

  register('motor-rotate', { title: '旋转磁场与转子', mount: mountMotorRotate });
  register('self-lock', { title: '接触器自锁控制', mount: mountSelfLock });
  register('forward-reverse', { title: '正反转互锁', mount: mountForwardReverse });
  register('star-delta', { title: '星三角起动', mount: mountStarDelta });
  register('two-way-switch', { title: '两地控制一盏灯', mount: mountTwoWaySwitch });
})();
