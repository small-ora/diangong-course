/*!
 * circuits.js — 电路类交互动画（demo-a）
 * 3 个演示：ohm-law（欧姆定律实验室）/ series-parallel（串并联电路对比）/ ac-wave（交流电波形）
 *
 * 契约（SPEC §5.5）：registerDemo(id,{title,mount(el)})；mount 内自建 DOM；样式注入并全部以
 * .dg-demo-<id> 前缀 scoped；颜色只用设计变量 + 回退值；容器宽 100%，SVG 用 viewBox 缩放；
 * 控件触控目标 ≥44px；动画可暂停/重置；prefers-reduced-motion 时静态分步（按钮手动推进）；
 * mount 重复调用返回 cleanup 且不泄漏定时器；零外部依赖。
 *
 * 物理关系（SPEC §7 第 22 条）：I=U/R、P=UI、串联 R=R1+R2、并联 1/R=1/R1+1/R2、
 * 正弦交流 Um=√2·U（220V 峰值≈311V）、T=1/f（50Hz 周期 20ms）。
 */
(function () {
  'use strict';

  /* 注册函数由 app.js 提供；独立打开本文件时静默退出，避免脚本报错。 */
  if (typeof registerDemo !== 'function') return;

  var REDUCE_MQ = (typeof window !== 'undefined' && window.matchMedia)
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

  /* ============================== 公共工具 ============================== */

  function injectStyle(key, css) {
    var id = 'dg-demo-css-' + key;
    if (document.getElementById(id)) return;
    var style = document.createElement('style');
    style.id = id;
    style.textContent = css;
    document.head.appendChild(style);
  }

  function q(sel, ctx) {
    return (ctx || document).querySelector(sel);
  }

  function qa(sel, ctx) {
    return Array.prototype.slice.call((ctx || document).querySelectorAll(sel));
  }

  function fmt(n, digits) {
    if (!isFinite(n)) return '∞';
    return Number(n).toFixed(digits);
  }

  /* 通用控件：滑杆行（label + range + output），触控高度 44px 由 CSS 提供 */
  function rangeRow(label, key, min, max, step, value, unit) {
    return '<div class="dg-field">' +
      '<span class="dg-field-label">' + label + '</span>' +
      '<input type="range" data-slider="' + key + '" min="' + min + '" max="' + max +
      '" step="' + step + '" value="' + value + '" aria-label="' + label + '">' +
      '<output data-out="' + key + '">' + value + ' ' + unit + '</output>' +
      '</div>';
  }

  function statMarkup(label, key, initial, cls) {
    return '<div class="dg-stat"><span class="dg-k">' + label + '</span>' +
      '<span class="dg-v' + (cls ? ' ' + cls : '') + '" data-stat="' + key + '">' + initial + '</span></div>';
  }

  /* 演示内沿折线运动的点（不依赖 SVG getPointAtLength，脱离文档也能算） */
  function polylineLength(pts) {
    var total = 0;
    for (var i = 1; i < pts.length; i++) {
      total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    }
    return total;
  }

  function pointOnPolyline(pts, dist) {
    var len = polylineLength(pts);
    var d = dist % len;
    if (d < 0) d += len;
    for (var i = 1; i < pts.length; i++) {
      var x1 = pts[i - 1][0], y1 = pts[i - 1][1];
      var x2 = pts[i][0], y2 = pts[i][1];
      var seg = Math.hypot(x2 - x1, y2 - y1);
      if (d <= seg || i === pts.length - 1) {
        var t = seg === 0 ? 0 : d / seg;
        return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];
      }
      d -= seg;
    }
    return [pts[0][0], pts[0][1]];
  }

  /* requestAnimationFrame 循环：start/stop 可反复调用，stop 后取消回调 */
  function createTicker(stepFn, rootEl) {
    var rafId = 0;
    var running = false;
    var last = 0;

    function stopLoop() {
      running = false;
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = 0;
      last = 0;
    }

    function frame(ts) {
      if (!running) return;
      /* 宿主被整体移出文档（如路由重渲染但未调用 cleanup）时自动停机，避免 rAF 泄漏 */
      if (rootEl) {
        if (rootEl.isConnected) rootEl.__dgConnected = true;
        else if (rootEl.__dgConnected) { stopLoop(); return; }
      }
      if (!last) last = ts;
      var dt = (ts - last) / 1000;
      last = ts;
      if (dt > 0.12) dt = 0.12; /* 切回标签页时避免一次性大跳 */
      stepFn(dt);
      if (!running) return;
      rafId = window.requestAnimationFrame(frame);
    }

    return {
      start: function () {
        if (running) return;
        running = true;
        last = 0;
        rafId = window.requestAnimationFrame(frame);
      },
      stop: stopLoop,
      isRunning: function () {
        return running;
      }
    };
  }

  function watchReducedMotion(cb) {
    if (!REDUCE_MQ) return function () {};
    var handler = function (ev) { cb(!!ev.matches); };
    if (REDUCE_MQ.addEventListener) REDUCE_MQ.addEventListener('change', handler);
    else if (REDUCE_MQ.addListener) REDUCE_MQ.addListener(handler);
    return function () {
      if (REDUCE_MQ.removeEventListener) REDUCE_MQ.removeEventListener('change', handler);
      else if (REDUCE_MQ.removeListener) REDUCE_MQ.removeListener(handler);
    };
  }

  /* 设计变量 + 回退值；选择器全部以 .dg-demo-<id> 前缀 scoped */
  function baseCss(scope) {
    return [
      scope + '{display:block;width:100%;font-size:15px;line-height:1.55;color:var(--text,#0F172A);}',
      scope + ' *{box-sizing:border-box;}',
      scope + ' svg{display:block;width:100%;height:auto;}',
      scope + ' .dg-stage{width:100%;padding:6px;background:var(--card-2,#F8FAFD);border:1px solid var(--border,#DCE3EE);border-radius:var(--radius,14px);overflow:hidden;}',
      scope + ' .dg-controls{display:grid;gap:10px;margin-top:14px;}',
      scope + ' .dg-field{display:grid;grid-template-columns:96px minmax(0,1fr) 96px;align-items:center;gap:10px;}',
      scope + ' .dg-field--seg{grid-template-columns:96px minmax(0,1fr);}',
      scope + ' .dg-field-label{font-size:14px;font-weight:600;color:var(--text,#0F172A);}',
      scope + ' .dg-field output{font-family:ui-monospace,Consolas,monospace;font-size:14px;font-weight:700;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap;}',
      scope + ' input[type="range"]{width:100%;height:44px;margin:0;accent-color:var(--accent,#2563EB);cursor:pointer;touch-action:pan-y;}',
      scope + ' .dg-actions{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:12px;}',
      scope + ' .dg-btn{min-height:44px;min-width:44px;padding:0 16px;border-radius:10px;border:1px solid var(--border,#DCE3EE);background:var(--card,#FFFFFF);color:var(--text,#0F172A);font:inherit;font-size:14px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;transition:background-color .2s ease,border-color .2s ease,color .2s ease,transform .15s ease;}',
      scope + ' .dg-btn:hover{border-color:var(--accent,#2563EB);}',
      scope + ' .dg-btn:active{transform:translateY(1px);}',
      scope + ' .dg-btn:focus-visible{outline:3px solid var(--accent-soft,#E3ECFD);outline-offset:2px;}',
      scope + ' .dg-btn[aria-pressed="true"]{background:var(--accent-soft,#E3ECFD);border-color:var(--accent,#2563EB);color:var(--accent-ink,#1D4ED8);}',
      scope + ' .dg-btn--primary{background:var(--accent,#2563EB);border-color:var(--accent,#2563EB);color:var(--on-strong,#FFFFFF);}',
      scope + ' .dg-btn[hidden]{display:none !important;}',
      scope + ' .dg-seg{display:flex;flex-wrap:wrap;gap:8px;}',
      scope + ' .dg-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(128px,1fr));gap:10px;margin-top:14px;}',
      scope + ' .dg-stat{min-width:0;padding:10px 12px;background:var(--card,#FFFFFF);border:1px solid var(--border,#DCE3EE);border-radius:10px;}',
      scope + ' .dg-k{display:block;font-size:12px;line-height:1.4;color:var(--text-dim,#51607A);white-space:nowrap;}',
      scope + ' .dg-v{display:block;font-family:ui-monospace,Consolas,monospace;font-size:17px;font-weight:700;line-height:1.35;font-variant-numeric:tabular-nums;color:var(--accent,#2563EB);white-space:nowrap;}',
      scope + ' .dg-v--amber{color:var(--amber,#B45309);}',
      scope + ' .dg-v--ok{color:var(--ok,#15803D);}',
      scope + ' .dg-formula{margin-top:14px;padding:10px 12px;background:var(--accent-soft,#E3ECFD);border:1px solid var(--border,#DCE3EE);border-radius:10px;font-family:ui-monospace,Consolas,monospace;font-size:13px;line-height:1.75;overflow-wrap:anywhere;}',
      scope + ' .dg-formula b{font-weight:700;}',
      scope + ' .dg-hint{margin:10px 0 0;font-size:13px;line-height:1.65;color:var(--text-dim,#51607A);}',
      scope + ' .dg-hint b{color:var(--text,#0F172A);}',
      scope + ' .dg-note{margin:8px 0 0;font-size:13px;line-height:1.6;color:var(--amber,#B45309);}',
      scope + ' .dg-legend{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:10px;font-size:12.5px;color:var(--text-dim,#51607A);}',
      scope + ' .dg-legend i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;vertical-align:-1px;}',
      scope + ' .dg-svg-label{fill:var(--text-dim,#51607A);font-size:12px;}',
      scope + ' .dg-svg-value{fill:var(--text,#0F172A);font-size:13px;font-weight:700;font-family:ui-monospace,Consolas,monospace;}',
      scope + ' .dg-wire{fill:none;stroke:var(--text-dim,#51607A);stroke-width:3;stroke-linecap:round;stroke-linejoin:round;transition:stroke .25s ease,opacity .25s ease;}',
      scope + ' .dg-wire.is-live{stroke:var(--accent,#2563EB);}',
      scope + ' .dg-symbol{fill:none;stroke:var(--text,#0F172A);stroke-width:3;stroke-linecap:round;stroke-linejoin:round;}',
      scope + ' .dg-dot{fill:var(--accent,#2563EB);}',
      scope + ' .dg-time-label{fill:var(--text-dim,#51607A);font-size:11.5px;}',
      '@media (max-width:480px){' +
        scope + ' .dg-field{grid-template-columns:76px minmax(0,1fr) 86px;gap:8px;}' +
        scope + ' .dg-field--seg{grid-template-columns:76px minmax(0,1fr);}' +
        scope + ' .dg-field-label{font-size:13px;}' +
      '}',
      '@media (prefers-reduced-motion: reduce){' +
        scope + ' *,' + scope + ' *::before,' + scope + ' *::after{transition:none !important;animation:none !important;}' +
      '}'
    ].join('\n');
  }

  /* ============================== 1. ohm-law 欧姆定律实验室 ============================== */

  var OHM_LOOP = [[80, 250], [80, 80], [420, 80], [420, 250]];
  var OHM_LOOP_LEN = polylineLength(OHM_LOOP); /* 1020 */
  var OHM_DOTS = 8;
  var OHM_DEFAULT_U = 36;
  var OHM_DEFAULT_R = 100;
  var ohmSeq = 0;
  var OHM_CLEANUPS = new WeakMap();

  var OHM_CSS = baseCss('.dg-demo-ohm-law') + '\n' + [
    '.dg-demo-ohm-law .dg-wire{stroke:var(--accent,#2563EB);}',
    '.dg-demo-ohm-law .dg-symbol--thick{stroke-width:4.5;}',
    '.dg-demo-ohm-law .dg-resistor{stroke:var(--accent,#2563EB);transition:stroke .25s ease;}',
    '.dg-demo-ohm-law .dg-resistor.is-hot{stroke:var(--danger,#B91C1C);}',
    '.dg-demo-ohm-law .dg-arrow-line{fill:none;stroke:var(--accent,#2563EB);stroke-width:2;opacity:.75;transition:opacity .3s ease;}',
    '.dg-demo-ohm-law .dg-ammeter-a{fill:var(--text,#0F172A);font-size:16px;font-weight:700;font-family:inherit;}',
    '.dg-demo-ohm-law .dg-dots{pointer-events:none;}'
  ].join('\n');

  function ohmMarkup(uid) {
    var arrowId = 'dg-ohm-arrow-' + uid;
    return '' +
      '<div class="dg-stage">' +
        '<svg viewBox="0 0 480 300" role="img" aria-label="欧姆定律电路：电源、电阻与电流表串联；蓝色光点表示自由电子，箭头表示电流方向">' +
          '<title>欧姆定律电路示意</title>' +
          '<defs><marker id="' + arrowId + '" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">' +
            '<path d="M0 0 L10 5 L0 10 Z" style="fill:var(--accent,#2563EB)"></path>' +
          '</marker></defs>' +
          '<g class="dg-wires">' +
            '<path class="dg-wire" d="M80 250 L420 250"></path>' +
            '<path class="dg-wire" d="M420 250 L420 200"></path>' +
            '<path class="dg-wire" d="M420 160 L420 80"></path>' +
            '<path class="dg-wire" d="M420 80 L300 80"></path>' +
            '<path class="dg-wire" d="M160 80 L80 80"></path>' +
            '<path class="dg-wire" d="M80 80 L80 158"></path>' +
            '<path class="dg-wire" d="M80 172 L80 250"></path>' +
          '</g>' +
          '<line class="dg-symbol" x1="62" y1="158" x2="98" y2="158"></line>' +
          '<line class="dg-symbol dg-symbol--thick" x1="71" y1="172" x2="89" y2="172"></line>' +
          '<text class="dg-svg-label" x="106" y="150">电源电压</text>' +
          '<text class="dg-svg-value" x="106" y="168" data-u-label>36 V</text>' +
          '<path class="dg-symbol dg-resistor" data-resistor d="M160 80 L180 66 L200 94 L220 66 L240 94 L260 66 L280 94 L300 80"></path>' +
          '<text class="dg-svg-label" x="230" y="120" text-anchor="middle">电阻 R</text>' +
          '<text class="dg-svg-value" x="230" y="138" text-anchor="middle" data-r-label>100 Ω</text>' +
          '<circle class="dg-symbol" cx="420" cy="180" r="20"></circle>' +
          '<text class="dg-ammeter-a" x="420" y="186" text-anchor="middle">A</text>' +
          '<text class="dg-svg-label" x="392" y="160" text-anchor="end">电流表示数</text>' +
          '<text class="dg-svg-value" x="392" y="178" text-anchor="end" data-i-label>0.36 A</text>' +
          '<g data-flow-arrows>' +
            '<path class="dg-arrow-line" d="M340 80 L374 80" marker-end="url(#' + arrowId + ')"></path>' +
            '<path class="dg-arrow-line" d="M420 118 L420 148" marker-end="url(#' + arrowId + ')"></path>' +
            '<path class="dg-arrow-line" d="M80 208 L80 178" marker-end="url(#' + arrowId + ')"></path>' +
          '</g>' +
          '<g class="dg-dots" data-dots></g>' +
          '<text class="dg-svg-label" x="80" y="30">电流方向：顺时针（箭头）</text>' +
          '<text class="dg-svg-label" x="80" y="48">蓝色光点：自由电子，与电流方向相反</text>' +
        '</svg>' +
      '</div>' +
      '<div class="dg-controls">' +
        rangeRow('电压 U', 'u', 0, 220, 1, OHM_DEFAULT_U, 'V') +
        rangeRow('电阻 R', 'r', 10, 1000, 1, OHM_DEFAULT_R, 'Ω') +
      '</div>' +
      '<div class="dg-actions">' +
        '<button type="button" class="dg-btn dg-btn--primary" data-act="pause" aria-pressed="false">暂停</button>' +
        '<button type="button" class="dg-btn" data-act="reset">重置</button>' +
        '<button type="button" class="dg-btn" data-act="step" hidden>下一步（推进光点）</button>' +
      '</div>' +
      '<div class="dg-formula" data-formula></div>' +
      '<div class="dg-stats">' +
        statMarkup('电流 I', 'i', '0.36 A') +
        statMarkup('功率 P', 'p', '12.96 W', 'dg-v--amber') +
        statMarkup('动画状态', 'state', '播放中', 'dg-v--ok') +
      '</div>' +
      '<p class="dg-note" data-heat hidden></p>' +
      '<p class="dg-hint">拖动滑杆改变 U 与 R：光点移动速度与电流大小成正比（I = U ÷ R），P = U·I 是电阻消耗的功率。光点是自由电子，运动方向与电流方向相反。</p>';
  }

  function mountOhmLaw(el) {
    if (!el) return function () {};
    var prev = OHM_CLEANUPS.get(el);
    if (typeof prev === 'function') prev();

    injectStyle('ohm-law', OHM_CSS);
    el.innerHTML = '';
    var uid = ++ohmSeq;
    var root = document.createElement('div');
    root.className = 'dg-demo-ohm-law';
    root.setAttribute('data-demo', 'ohm-law');
    root.innerHTML = ohmMarkup(uid);
    el.appendChild(root);

    var uSlider = q('[data-slider="u"]', root);
    var rSlider = q('[data-slider="r"]', root);
    var pauseBtn = q('[data-act="pause"]', root);
    var stepBtn = q('[data-act="step"]', root);
    var dotsGroup = q('[data-dots]', root);
    var resistor = q('[data-resistor]', root);

    var dotHtml = '';
    for (var d = 0; d < OHM_DOTS; d++) {
      dotHtml += '<circle class="dg-dot" data-dot="' + d + '" r="4"></circle>';
    }
    dotsGroup.innerHTML = dotHtml;

    var st = {
      u: OHM_DEFAULT_U,
      r: OHM_DEFAULT_R,
      paused: false,
      reduced: false,
      offset: 0
    };

    function paintDots() {
      var dots = dotsGroup.children;
      for (var i = 0; i < dots.length; i++) {
        /* offset 沿顺时针增加，电子取反方向 → 逆时针移动 */
        var dist = (OHM_LOOP_LEN - ((st.offset + i * OHM_LOOP_LEN / dots.length) % OHM_LOOP_LEN)) % OHM_LOOP_LEN;
        var pt = pointOnPolyline(OHM_LOOP, dist);
        dots[i].setAttribute('cx', pt[0].toFixed(1));
        dots[i].setAttribute('cy', pt[1].toFixed(1));
      }
    }

    function current() {
      return st.r > 0 ? st.u / st.r : 0;
    }

    function refresh() {
      st.u = Number(uSlider.value);
      st.r = Number(rSlider.value);
      var i = current();
      var p = st.u * i;

      root.setAttribute('data-u', String(st.u));
      root.setAttribute('data-r', String(st.r));
      root.setAttribute('data-i', i.toFixed(4));
      root.setAttribute('data-p', p.toFixed(3));

      q('[data-u-label]', root).textContent = st.u + ' V';
      q('[data-r-label]', root).textContent = st.r + ' Ω';
      q('[data-i-label]', root).textContent = fmt(i, 2) + ' A';
      q('[data-out="u"]', root).textContent = st.u + ' V';
      q('[data-out="r"]', root).textContent = st.r + ' Ω';
      q('[data-stat="i"]', root).textContent = fmt(i, 2) + ' A';
      q('[data-stat="p"]', root).textContent = fmt(p, 2) + ' W';
      q('[data-formula]', root).innerHTML =
        'I = U ÷ R = ' + st.u + ' V ÷ ' + st.r + ' Ω = <b>' + fmt(i, 2) + ' A</b><br>' +
        'P = U × I = ' + st.u + ' V × ' + fmt(i, 2) + ' A = <b>' + fmt(p, 2) + ' W</b>';

      var hot = p > 100;
      resistor.classList.toggle('is-hot', hot);
      var heat = q('[data-heat]', root);
      heat.hidden = !hot;
      if (hot) {
        heat.textContent = '提示：功率已超过 100 W。实物的电阻会严重发热，必须选择额定功率足够的电阻；本演示不模拟烧毁。';
      }
      q('[data-flow-arrows]', root).style.opacity = i > 0 ? '1' : '0';
      updateStateText();
      paintDots();
    }

    function updateStateText() {
      var text = st.reduced ? '分步模式' : (st.paused ? '已暂停' : '播放中');
      q('[data-stat="state"]', root).textContent = text;
      pauseBtn.textContent = st.paused ? '继续' : '暂停';
      pauseBtn.setAttribute('aria-pressed', st.paused ? 'true' : 'false');
    }

    var ticker = createTicker(function (dt) {
      st.offset = (st.offset + current() * 110 * dt) % OHM_LOOP_LEN;
      paintDots();
    }, root);

    function syncRun() {
      var run = !st.paused && !st.reduced;
      if (run) ticker.start();
      else ticker.stop();
      root.setAttribute('data-running', run ? 'true' : 'false');
      updateStateText();
    }

    function applyReduced(isReduced) {
      st.reduced = isReduced;
      root.setAttribute('data-reduced', isReduced ? 'true' : 'false');
      pauseBtn.hidden = isReduced;
      stepBtn.hidden = !isReduced;
      syncRun();
    }

    uSlider.addEventListener('input', refresh);
    rSlider.addEventListener('input', refresh);

    root.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('[data-act]') : null;
      if (!btn) return;
      var act = btn.getAttribute('data-act');
      if (act === 'pause') {
        st.paused = !st.paused;
        syncRun();
      } else if (act === 'reset') {
        st.paused = false;
        st.offset = 0;
        uSlider.value = String(OHM_DEFAULT_U);
        rSlider.value = String(OHM_DEFAULT_R);
        refresh();
        syncRun();
      } else if (act === 'step') {
        st.offset = (st.offset + OHM_LOOP_LEN / 12) % OHM_LOOP_LEN;
        paintDots();
      }
    });

    var unwatch = watchReducedMotion(applyReduced);
    var cleanup = function () {
      ticker.stop();
      unwatch();
      OHM_CLEANUPS.delete(el);
      if (root.parentNode === el) el.innerHTML = '';
    };
    OHM_CLEANUPS.set(el, cleanup);

    refresh();
    applyReduced(!!(REDUCE_MQ && REDUCE_MQ.matches));
    return cleanup;
  }

  registerDemo('ohm-law', {
    title: '欧姆定律实验室',
    mount: mountOhmLaw
  });

  /* ============================== 2. series-parallel 串并联对比 ============================== */

  var SP_U = 220;          /* 电源电压 V */
  var SP_R_LAMP = 484;     /* 220V/100W 灯泡电阻 R=U²/P=484Ω */
  var SP_P_RATED = 100;    /* 灯泡额定功率 W */

  var SP_SERIES_LOOP = [[70, 250], [70, 80], [410, 80], [410, 250]];
  var SP_B1_LOOP = [[70, 250], [70, 80], [220, 80], [220, 250]];
  var SP_B2_LOOP = [[70, 250], [70, 80], [340, 80], [340, 250]];
  var SP_LOOPS = {
    series: { pts: SP_SERIES_LOOP, len: polylineLength(SP_SERIES_LOOP) },
    b1: { pts: SP_B1_LOOP, len: polylineLength(SP_B1_LOOP) },
    b2: { pts: SP_B2_LOOP, len: polylineLength(SP_B2_LOOP) }
  };
  var SP_CLEANUPS = new WeakMap();

  var SP_CSS = baseCss('.dg-demo-series-parallel') + '\n' + [
    '.dg-demo-series-parallel .dg-switch{cursor:pointer;}',
    '.dg-demo-series-parallel .dg-switch .dg-lever{stroke:var(--text,#0F172A);stroke-width:3;stroke-linecap:round;}',
    '.dg-demo-series-parallel .dg-switch.is-open .dg-lever--closed{display:none;}',
    '.dg-demo-series-parallel .dg-switch:not(.is-open) .dg-lever--open{display:none;}',
    '.dg-demo-series-parallel .dg-switch.is-open .dg-lever--open{stroke:var(--text-dim,#51607A);}',
    '.dg-demo-series-parallel .dg-contact{fill:var(--text,#0F172A);}',
    '.dg-demo-series-parallel .dg-hit{fill:transparent;cursor:pointer;pointer-events:all;}',
    '.dg-demo-series-parallel .dg-switch:focus-visible .dg-hit{stroke:var(--accent,#2563EB);stroke-width:2;stroke-dasharray:4 4;}',
    '.dg-demo-series-parallel .dg-bulb-body{fill:var(--bg-soft,#EDF1F8);stroke:var(--text-dim,#51607A);stroke-width:2.5;}',
    '.dg-demo-series-parallel .dg-bulb-lit{fill:var(--amber,#B45309);opacity:0;transition:opacity .25s ease;}',
    '.dg-demo-series-parallel .dg-bulb-glow{fill:var(--amber,#B45309);opacity:0;filter:blur(7px);transition:opacity .25s ease;}',
    '.dg-demo-series-parallel .dg-bulb-fil{fill:none;stroke:var(--text-dim,#51607A);stroke-width:2;}',
    '.dg-demo-series-parallel .dg-source-value{fill:var(--text,#0F172A);font-size:13px;font-weight:700;font-family:ui-monospace,Consolas,monospace;}',
    '.dg-demo-series-parallel .dg-dots{pointer-events:none;}'
  ].join('\n');

  function spLamp(n, x, y) {
    return '<g class="dg-lamp" data-lamp="' + n + '" transform="translate(' + x + ' ' + y + ')">' +
      '<circle class="dg-bulb-glow" data-glow r="32"></circle>' +
      '<circle class="dg-bulb-body" r="18"></circle>' +
      '<circle class="dg-bulb-lit" data-lit r="18"></circle>' +
      '<path class="dg-bulb-fil" d="M-7 6 L-3 -5 L1 6 L5 -5 L8 5"></path>' +
    '</g>';
  }

  function spSwitch(n, hx, hy, cx, cy, ox, oy) {
    var mx = (hx + cx) / 2;
    var my = (hy + cy) / 2;
    return '<g class="dg-switch" data-switch="' + n + '" role="button" tabindex="0" aria-label="开关 S' + n + '">' +
      '<circle class="dg-hit" cx="' + mx + '" cy="' + my + '" r="38"></circle>' +
      '<line class="dg-lever dg-lever--closed" x1="' + hx + '" y1="' + hy + '" x2="' + cx + '" y2="' + cy + '"></line>' +
      '<line class="dg-lever dg-lever--open" x1="' + hx + '" y1="' + hy + '" x2="' + ox + '" y2="' + oy + '"></line>' +
      '<circle class="dg-contact" cx="' + hx + '" cy="' + hy + '" r="3.5"></circle>' +
      '<circle class="dg-contact" cx="' + cx + '" cy="' + cy + '" r="3.5"></circle>' +
    '</g>';
  }

  function spSource() {
    return '<line class="dg-symbol" x1="54" y1="160" x2="86" y2="160"></line>' +
      '<line class="dg-symbol" x1="60" y1="173" x2="80" y2="173" style="stroke-width:4.5"></line>' +
      '<text class="dg-svg-label" x="94" y="151">电源</text>' +
      '<text class="dg-source-value" x="94" y="169">220 V</text>';
  }

  function spSeriesSvg() {
    return '<svg viewBox="0 0 480 300" role="img" aria-label="串联电路：两只灯泡与两只开关接在同一条回路中">' +
      '<title>串联电路</title>' +
      '<g class="dg-wires">' +
        '<path class="dg-wire" data-wire="main" d="M70 250 L226 250"></path>' +
        '<path class="dg-wire" data-wire="main" d="M254 250 L410 250"></path>' +
        '<path class="dg-wire" data-wire="main" d="M70 80 L122 80"></path>' +
        '<path class="dg-wire" data-wire="main" d="M158 80 L226 80"></path>' +
        '<path class="dg-wire" data-wire="main" d="M254 80 L322 80"></path>' +
        '<path class="dg-wire" data-wire="main" d="M358 80 L410 80"></path>' +
        '<path class="dg-wire" data-wire="main" d="M70 80 L70 158"></path>' +
        '<path class="dg-wire" data-wire="main" d="M70 172 L70 250"></path>' +
        '<path class="dg-wire" data-wire="main" d="M410 80 L410 250"></path>' +
      '</g>' +
      spSource() +
      spLamp(1, 140, 80) +
      spLamp(2, 340, 80) +
      spSwitch(1, 226, 80, 254, 80, 250, 66) +
      spSwitch(2, 226, 250, 254, 250, 250, 266) +
      '<text class="dg-svg-label" x="140" y="124" text-anchor="middle">L1</text>' +
      '<text class="dg-svg-label" x="340" y="124" text-anchor="middle">L2</text>' +
      '<text class="dg-svg-label" x="240" y="60" text-anchor="middle">S1</text>' +
      '<text class="dg-svg-label" x="240" y="286" text-anchor="middle">S2</text>' +
      '<g class="dg-dots" data-loop="series"></g>' +
    '</svg>';
  }

  function spParallelSvg() {
    return '<svg viewBox="0 0 480 300" role="img" aria-label="并联电路：两只灯泡分别接在两条支路上，每条支路各带一只开关">' +
      '<title>并联电路</title>' +
      '<g class="dg-wires">' +
        '<path class="dg-wire" data-wire="main" d="M70 80 L340 80"></path>' +
        '<path class="dg-wire" data-wire="main" d="M70 250 L340 250"></path>' +
        '<path class="dg-wire" data-wire="main" d="M70 80 L70 158"></path>' +
        '<path class="dg-wire" data-wire="main" d="M70 172 L70 250"></path>' +
        '<path class="dg-wire" data-wire="b1" d="M220 80 L220 150"></path>' +
        '<path class="dg-wire" data-wire="b1" d="M220 180 L220 202"></path>' +
        '<path class="dg-wire" data-wire="b1" d="M220 238 L220 250"></path>' +
        '<path class="dg-wire" data-wire="b2" d="M340 80 L340 150"></path>' +
        '<path class="dg-wire" data-wire="b2" d="M340 180 L340 202"></path>' +
        '<path class="dg-wire" data-wire="b2" d="M340 238 L340 250"></path>' +
      '</g>' +
      spSource() +
      spLamp(1, 220, 220) +
      spLamp(2, 340, 220) +
      spSwitch(1, 220, 150, 220, 180, 238, 174) +
      spSwitch(2, 340, 150, 340, 180, 358, 174) +
      '<text class="dg-svg-label" x="208" y="156" text-anchor="end">S1</text>' +
      '<text class="dg-svg-label" x="220" y="272" text-anchor="middle">L1</text>' +
      '<text class="dg-svg-label" x="352" y="156">S2</text>' +
      '<text class="dg-svg-label" x="340" y="272" text-anchor="middle">L2</text>' +
      '<g class="dg-dots" data-loop="b1"></g>' +
      '<g class="dg-dots" data-loop="b2"></g>' +
    '</svg>';
  }

  var SP_HTML = '' +
    '<div class="dg-stage" data-stage></div>' +
    '<div class="dg-controls">' +
      '<div class="dg-field dg-field--seg">' +
        '<span class="dg-field-label">连接方式</span>' +
        '<div class="dg-seg" role="group" aria-label="连接方式">' +
          '<button type="button" class="dg-btn" data-mode-btn="series" aria-pressed="true">串联</button>' +
          '<button type="button" class="dg-btn" data-mode-btn="parallel" aria-pressed="false">并联</button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="dg-actions">' +
      '<button type="button" class="dg-btn" data-act="sw1" aria-pressed="true">S1 支路开关：闭合</button>' +
      '<button type="button" class="dg-btn" data-act="sw2" aria-pressed="true">S2 支路开关：闭合</button>' +
      '<button type="button" class="dg-btn dg-btn--primary" data-act="pause" aria-pressed="false">暂停</button>' +
      '<button type="button" class="dg-btn" data-act="reset">重置</button>' +
      '<button type="button" class="dg-btn" data-act="step" hidden>下一步（推进光点）</button>' +
    '</div>' +
    '<div class="dg-formula" data-formula></div>' +
    '<div class="dg-stats">' +
      statMarkup('总电阻', 'rtot', '968.0 Ω') +
      statMarkup('总电流', 'itot', '0.23 A') +
      statMarkup('L1 支路电流', 'i1', '0.23 A') +
      statMarkup('L2 支路电流', 'i2', '0.23 A') +
      statMarkup('L1 实际功率', 'p1', '25.0 W', 'dg-v--amber') +
      statMarkup('L2 实际功率', 'p2', '25.0 W', 'dg-v--amber') +
    '</div>' +
    '<p class="dg-hint" data-hint></p>' +
    '<p class="dg-hint">两只灯泡规格相同：额定 220 V / 100 W，电阻 R = U² ÷ P = 484 Ω。灯的光晕越亮表示实际功率越大。</p>';

  function mountSeriesParallel(el) {
    if (!el) return function () {};
    var prev = SP_CLEANUPS.get(el);
    if (typeof prev === 'function') prev();

    injectStyle('series-parallel', SP_CSS);
    el.innerHTML = '';
    var root = document.createElement('div');
    root.className = 'dg-demo-series-parallel';
    root.setAttribute('data-demo', 'series-parallel');
    root.innerHTML = SP_HTML;
    el.appendChild(root);

    var stage = q('[data-stage]', root);
    var pauseBtn = q('[data-act="pause"]', root);
    var stepBtn = q('[data-act="step"]', root);
    var modeBtns = qa('[data-mode-btn]', root);

    var st = {
      mode: 'series',
      sw1: true,
      sw2: true,
      paused: false,
      reduced: false,
      offsets: { series: 0, b1: 0, b2: 0 }
    };

    function rebuild() {
      stage.innerHTML = st.mode === 'series' ? spSeriesSvg() : spParallelSvg();
      var counts = st.mode === 'series' ? { series: 8 } : { b1: 6, b2: 8 };
      qa('[data-loop]', stage).forEach(function (group) {
        var key = group.getAttribute('data-loop');
        var n = counts[key] || 6;
        var html = '';
        for (var i = 0; i < n; i++) {
          html += '<circle class="dg-dot" data-dot="' + i + '" r="4"></circle>';
        }
        group.innerHTML = html;
      });
    }

    function paintDots() {
      qa('[data-loop]', stage).forEach(function (group) {
        var key = group.getAttribute('data-loop');
        var loop = SP_LOOPS[key];
        if (!loop) return;
        var offset = st.offsets[key] || 0;
        var dots = group.children;
        for (var i = 0; i < dots.length; i++) {
          var pt = pointOnPolyline(loop.pts, (offset + i * loop.len / dots.length) % loop.len);
          dots[i].setAttribute('cx', pt[0].toFixed(1));
          dots[i].setAttribute('cy', pt[1].toFixed(1));
        }
      });
    }

    function calc() {
      var r1 = SP_R_LAMP;
      var r2 = SP_R_LAMP;
      if (st.mode === 'series') {
        var closed = st.sw1 && st.sw2;
        var rtot = r1 + r2;
        var itot = closed ? SP_U / rtot : 0;
        var ul = itot * r1;
        var p = ul * itot;
        return {
          rtot: rtot,
          itot: itot,
          i1: itot,
          i2: itot,
          p1: closed ? p : 0,
          p2: closed ? p : 0,
          b1: closed ? Math.min(1, p / SP_P_RATED) : 0,
          b2: closed ? Math.min(1, p / SP_P_RATED) : 0,
          ul: closed ? ul : 0
        };
      }
      var v1 = st.sw1 ? SP_U : 0;
      var v2 = st.sw2 ? SP_U : 0;
      var i1 = st.sw1 ? SP_U / r1 : 0;
      var i2 = st.sw2 ? SP_U / r2 : 0;
      var itot2 = i1 + i2;
      var rtot2 = itot2 > 0 ? SP_U / itot2 : Infinity;
      return {
        rtot: rtot2,
        itot: itot2,
        i1: i1,
        i2: i2,
        p1: st.sw1 ? v1 * i1 : 0,
        p2: st.sw2 ? v2 * i2 : 0,
        b1: st.sw1 ? 1 : 0,
        b2: st.sw2 ? 1 : 0,
        ul: SP_U
      };
    }

    function setStat(key, value) {
      var node = q('[data-stat="' + key + '"]', root);
      if (node) node.textContent = value;
    }

    function setLamp(n, brightness) {
      var group = q('[data-lamp="' + n + '"]', stage);
      if (!group) return;
      var glow = q('[data-glow]', group);
      var lit = q('[data-lit]', group);
      if (glow) glow.style.opacity = (brightness * 0.6).toFixed(3);
      if (lit) lit.style.opacity = brightness > 0 ? (0.25 + 0.75 * brightness).toFixed(3) : '0';
    }

    function render() {
      var c = calc();

      root.setAttribute('data-mode', st.mode);
      root.setAttribute('data-r-total', isFinite(c.rtot) ? c.rtot.toFixed(3) : 'inf');
      root.setAttribute('data-i-total', c.itot.toFixed(4));
      root.setAttribute('data-i1', c.i1.toFixed(4));
      root.setAttribute('data-i2', c.i2.toFixed(4));
      root.setAttribute('data-p1', c.p1.toFixed(2));
      root.setAttribute('data-p2', c.p2.toFixed(2));

      modeBtns.forEach(function (btn) {
        btn.setAttribute('aria-pressed', btn.getAttribute('data-mode-btn') === st.mode ? 'true' : 'false');
      });

      qa('[data-switch]', stage).forEach(function (group) {
        var n = Number(group.getAttribute('data-switch'));
        var closed = n === 1 ? st.sw1 : st.sw2;
        group.classList.toggle('is-open', !closed);
        group.setAttribute('aria-label', '开关 S' + n + '，' + (closed ? '闭合' : '断开') + '（点击切换）');
      });

      var sw1Btn = q('[data-act="sw1"]', root);
      var sw2Btn = q('[data-act="sw2"]', root);
      sw1Btn.textContent = 'S1 支路开关：' + (st.sw1 ? '闭合' : '断开');
      sw2Btn.textContent = 'S2 支路开关：' + (st.sw2 ? '闭合' : '断开');
      sw1Btn.setAttribute('aria-pressed', st.sw1 ? 'true' : 'false');
      sw2Btn.setAttribute('aria-pressed', st.sw2 ? 'true' : 'false');

      qa('[data-wire]', stage).forEach(function (path) {
        var kind = path.getAttribute('data-wire');
        var live = kind === 'main' ? c.itot > 0 : (kind === 'b1' ? c.i1 > 0 : c.i2 > 0);
        path.classList.toggle('is-live', live);
      });

      qa('[data-loop]', stage).forEach(function (group) {
        var key = group.getAttribute('data-loop');
        var live = key === 'series' ? c.itot > 0 : (key === 'b1' ? c.i1 > 0 : c.i2 > 0);
        group.style.display = live ? '' : 'none';
      });

      setLamp(1, c.b1);
      setLamp(2, c.b2);

      setStat('rtot', isFinite(c.rtot) ? fmt(c.rtot, 1) + ' Ω' : '∞（开路）');
      setStat('itot', fmt(c.itot, 2) + ' A');
      setStat('i1', fmt(c.i1, 2) + ' A');
      setStat('i2', fmt(c.i2, 2) + ' A');
      setStat('p1', fmt(c.p1, 1) + ' W');
      setStat('p2', fmt(c.p2, 1) + ' W');

      var formula = q('[data-formula]', root);
      var hint = q('[data-hint]', root);

      if (st.mode === 'series') {
        if (st.sw1 && st.sw2) {
          formula.innerHTML =
            '串联：R总 = R1 + R2 = 484 Ω + 484 Ω = <b>968 Ω</b>；' +
            'I = U ÷ R总 = 220 V ÷ 968 Ω ≈ <b>' + fmt(c.itot, 2) + ' A</b><br>' +
            '两灯电流相等，各分得 U/2 = 110 V，单灯实际功率 ' + fmt(c.p1, 1) + ' W（额定 100 W）。';
          hint.innerHTML = '<b>串联</b>：电流处处相等；电压按阻值分配，两只相同灯泡各分一半电压，所以亮度明显变暗。';
        } else {
          formula.innerHTML = '开关断开 → 串联回路断路：I = <b>0 A</b>，两灯都不亮（串联电路任一处断开，整条回路都没电）。';
          hint.innerHTML = '<b>串联</b>：任一只开关断开，整条回路都不通 → 两灯同时熄灭、电流为 0。';
        }
      } else {
        var formulaTop;
        if (st.sw1 && st.sw2) {
          formulaTop =
            '并联：1/R总 = 1/484 + 1/484 → R总 = <b>242.0 Ω</b>；' +
            'I总 = I1 + I2 = 0.45 A + 0.45 A = <b>0.91 A</b>';
        } else if (st.sw1) {
          formulaTop = '并联：S2 断开，仅 L1 支路接入 → R总 = R1 = <b>484.0 Ω</b>；I总 = I1 = <b>0.45 A</b>，I2 = 0 A';
        } else if (st.sw2) {
          formulaTop = '并联：S1 断开，仅 L2 支路接入 → R总 = R2 = <b>484.0 Ω</b>；I总 = I2 = <b>0.45 A</b>，I1 = 0 A';
        } else {
          formulaTop = '并联：两条支路都断开 → 电路开路，R总 = <b>∞</b>，I总 = <b>0 A</b>';
        }
        formula.innerHTML = formulaTop + '<br>' +
          '各支路电压都等于电源电压 220 V；L1 实际功率 ' + fmt(c.p1, 1) + ' W、L2 实际功率 ' + fmt(c.p2, 1) + ' W（额定 100 W）。';
        hint.innerHTML = '<b>并联</b>：各支路电压相等（220 V）；断开一条支路，另一条仍照常发光，互不影响。';
      }
    }

    function updateStateText() {
      var running = !st.paused && !st.reduced;
      root.setAttribute('data-running', running ? 'true' : 'false');
      pauseBtn.textContent = st.paused ? '继续' : '暂停';
      pauseBtn.setAttribute('aria-pressed', st.paused ? 'true' : 'false');
    }

    var ticker = createTicker(function (dt) {
      var c = calc();
      if (st.mode === 'series') {
        if (c.itot > 0) st.offsets.series = (st.offsets.series + 200 * c.itot * dt) % SP_LOOPS.series.len;
      } else {
        if (c.i1 > 0) st.offsets.b1 = (st.offsets.b1 + 200 * c.i1 * dt) % SP_LOOPS.b1.len;
        if (c.i2 > 0) st.offsets.b2 = (st.offsets.b2 + 200 * c.i2 * dt) % SP_LOOPS.b2.len;
      }
      paintDots();
    }, root);

    function syncRun() {
      var run = !st.paused && !st.reduced;
      if (run) ticker.start();
      else ticker.stop();
      updateStateText();
    }

    function applyReduced(isReduced) {
      st.reduced = isReduced;
      root.setAttribute('data-reduced', isReduced ? 'true' : 'false');
      pauseBtn.hidden = isReduced;
      stepBtn.hidden = !isReduced;
      syncRun();
    }

    function toggleSwitch(n) {
      if (n === 1) st.sw1 = !st.sw1;
      else st.sw2 = !st.sw2;
      render();
    }

    function setMode(mode) {
      if (mode !== 'series' && mode !== 'parallel') return;
      if (mode === st.mode) return;
      st.mode = mode;
      st.offsets = { series: 0, b1: 0, b2: 0 };
      rebuild();
      render();
      paintDots();
    }

    function stepDots() {
      var c = calc();
      if (st.mode === 'series') {
        if (c.itot > 0) st.offsets.series = (st.offsets.series + 130) % SP_LOOPS.series.len;
      } else {
        if (c.i1 > 0) st.offsets.b1 = (st.offsets.b1 + 130) % SP_LOOPS.b1.len;
        if (c.i2 > 0) st.offsets.b2 = (st.offsets.b2 + 130) % SP_LOOPS.b2.len;
      }
      paintDots();
    }

    function resetAll() {
      st.mode = 'series';
      st.sw1 = true;
      st.sw2 = true;
      st.paused = false;
      st.offsets = { series: 0, b1: 0, b2: 0 };
      rebuild();
      render();
      paintDots();
      syncRun();
    }

    root.addEventListener('click', function (ev) {
      var target = ev.target;
      if (!target || !target.closest) return;
      var sw = target.closest('[data-switch]');
      if (sw) {
        toggleSwitch(Number(sw.getAttribute('data-switch')));
        return;
      }
      var modeBtn = target.closest('[data-mode-btn]');
      if (modeBtn) {
        setMode(modeBtn.getAttribute('data-mode-btn'));
        return;
      }
      var btn = target.closest('[data-act]');
      if (!btn) return;
      var act = btn.getAttribute('data-act');
      if (act === 'sw1') toggleSwitch(1);
      else if (act === 'sw2') toggleSwitch(2);
      else if (act === 'pause') { st.paused = !st.paused; syncRun(); }
      else if (act === 'step') stepDots();
      else if (act === 'reset') resetAll();
    });

    root.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ' && ev.key !== 'Spacebar') return;
      var target = ev.target;
      if (!target || !target.closest) return;
      var sw = target.closest('[data-switch]');
      if (!sw) return;
      ev.preventDefault();
      toggleSwitch(Number(sw.getAttribute('data-switch')));
    });

    var unwatch = watchReducedMotion(applyReduced);
    var cleanup = function () {
      ticker.stop();
      unwatch();
      SP_CLEANUPS.delete(el);
      if (root.parentNode === el) el.innerHTML = '';
    };
    SP_CLEANUPS.set(el, cleanup);

    rebuild();
    render();
    paintDots();
    applyReduced(!!(REDUCE_MQ && REDUCE_MQ.matches));
    return cleanup;
  }

  registerDemo('series-parallel', {
    title: '串并联电路对比',
    mount: mountSeriesParallel
  });

  /* ============================== 3. ac-wave 交流电波形 ============================== */

  var AC_WINDOW = 0.04;      /* 示波器时间窗 40ms = 50Hz 两个周期 */
  var AC_VIS = 2.5;          /* 慢放：2.5 秒扫完一个时间窗 */
  var AC_X0 = 280;
  var AC_XW = 440;
  var AC_CY = 175;
  var AC_SCALE = 0.32;       /* 每伏对应像素（峰值 400V → 128px） */
  var AC_PCX = 130;
  var AC_PCY = 175;
  var AC_PR = 0.25;          /* 相量长度：每伏 0.25px（400V → 100px） */
  var AC_DEFAULT_F = 50;
  var AC_DEFAULT_UM = 311;
  var AC_CLEANUPS = new WeakMap();

  var AC_CSS = baseCss('.dg-demo-ac-wave') + '\n' + [
    '.dg-demo-ac-wave .dg-ref-circle{fill:none;stroke:var(--border,#DCE3EE);stroke-width:1.5;stroke-dasharray:5 6;}',
    '.dg-demo-ac-wave .dg-axis{stroke:var(--border,#DCE3EE);stroke-width:1.5;}',
    '.dg-demo-ac-wave .dg-grid line{stroke:var(--border,#DCE3EE);stroke-width:1;opacity:.65;}',
    '.dg-demo-ac-wave .dg-phasor{stroke:var(--accent,#2563EB);stroke-width:3;stroke-linecap:round;}',
    '.dg-demo-ac-wave .dg-phasor-tip{fill:var(--accent,#2563EB);}',
    '.dg-demo-ac-wave .dg-proj{stroke:var(--amber,#B45309);stroke-width:2;stroke-dasharray:4 4;}',
    '.dg-demo-ac-wave .dg-proj-dot{fill:var(--amber,#B45309);}',
    '.dg-demo-ac-wave .dg-wave{fill:none;stroke:var(--accent,#2563EB);stroke-width:2.5;stroke-linejoin:round;stroke-linecap:round;}',
    '.dg-demo-ac-wave .dg-playhead{stroke:var(--text-dim,#51607A);stroke-width:1.5;stroke-dasharray:4 4;opacity:.65;}',
    '.dg-demo-ac-wave .dg-wave-dot{fill:var(--accent,#2563EB);stroke:var(--card,#FFFFFF);stroke-width:2;}',
    '.dg-demo-ac-wave .dg-level--peak{stroke:var(--amber,#B45309);stroke-width:1.5;stroke-dasharray:6 5;opacity:.8;}',
    '.dg-demo-ac-wave .dg-level--rms{stroke:var(--ok,#15803D);stroke-width:1.5;stroke-dasharray:2 4;opacity:.85;}',
    '.dg-demo-ac-wave .dg-label--peak{fill:var(--amber,#B45309);font-size:12px;font-weight:600;}',
    '.dg-demo-ac-wave .dg-label--rms{fill:var(--ok,#15803D);font-size:12px;font-weight:600;}',
    '.dg-demo-ac-wave .dg-scale-row{display:flex;justify-content:space-between;gap:8px;margin-top:2px;font-size:12px;color:var(--text-dim,#51607A);}',
    '.dg-demo-ac-wave .dg-scale-row .is-on{color:var(--amber,#B45309);font-weight:700;}'
  ].join('\n');

  function acWavePath(f, um) {
    var parts = [];
    var n = 160;
    for (var i = 0; i <= n; i++) {
      var t = AC_WINDOW * i / n;
      var u = um * Math.sin(2 * Math.PI * f * t);
      var x = AC_X0 + AC_XW * (i / n);
      var y = AC_CY - u * AC_SCALE;
      parts.push((i === 0 ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1));
    }
    return parts.join(' ');
  }

  function acMarkup() {
    var grid = '';
    var xs = [390, 500, 610, 720];
    for (var i = 0; i < xs.length; i++) {
      grid += '<line x1="' + xs[i] + '" y1="45" x2="' + xs[i] + '" y2="315"></line>';
    }
    var tickLabels = ['0', '10 ms', '20 ms', '30 ms', '40 ms'];
    var ticks = '';
    for (var k = 0; k < tickLabels.length; k++) {
      var anchor = k === 0 ? 'start' : (k === tickLabels.length - 1 ? 'end' : 'middle');
      ticks += '<text class="dg-time-label" x="' + (280 + k * 110) + '" y="334" text-anchor="' + anchor + '">' + tickLabels[k] + '</text>';
    }
    return '' +
      '<div class="dg-stage">' +
        '<svg viewBox="0 0 760 350" role="img" aria-label="交流电波形：左侧旋转相量，右侧正弦波形，横轴为时间">' +
          '<title>交流电正弦波形</title>' +
          '<text class="dg-svg-label" x="130" y="40" text-anchor="middle">旋转相量</text>' +
          '<circle class="dg-ref-circle" cx="130" cy="175" r="100"></circle>' +
          '<line class="dg-axis" x1="20" y1="175" x2="240" y2="175"></line>' +
          '<line class="dg-axis" x1="130" y1="55" x2="130" y2="295"></line>' +
          '<line class="dg-proj" data-proj x1="130" y1="100" x2="130" y2="100"></line>' +
          '<circle class="dg-proj-dot" data-proj-dot cx="130" cy="100" r="4"></circle>' +
          '<line class="dg-phasor" data-phasor x1="130" y1="175" x2="130" y2="100"></line>' +
          '<circle class="dg-phasor-tip" data-phasor-tip cx="130" cy="100" r="6"></circle>' +
          '<text class="dg-svg-label" x="130" y="320" text-anchor="middle">相量在纵轴上的投影 = 瞬时值</text>' +
          '<text class="dg-svg-label" x="280" y="26">正弦波形 u = Um·sin(ωt)</text>' +
          '<g class="dg-grid">' + grid + '</g>' +
          '<line class="dg-axis" x1="280" y1="45" x2="280" y2="315"></line>' +
          '<line class="dg-axis" x1="280" y1="175" x2="720" y2="175"></line>' +
          '<line class="dg-level--peak" data-peak-line x1="280" y1="75" x2="720" y2="75"></line>' +
          '<line class="dg-level--rms" data-rms-line x1="280" y1="105" x2="720" y2="105"></line>' +
          '<text class="dg-label--peak" data-peak-label x="716" y="69" text-anchor="end">峰值 311 V</text>' +
          '<text class="dg-label--rms" data-rms-label x="716" y="99" text-anchor="end">有效值 220 V</text>' +
          '<path class="dg-wave" data-wave d=""></path>' +
          '<line class="dg-playhead" data-playhead x1="280" y1="45" x2="280" y2="305"></line>' +
          '<circle class="dg-wave-dot" data-wave-dot cx="280" cy="175" r="5"></circle>' +
          ticks +
        '</svg>' +
      '</div>' +
      '<div class="dg-controls">' +
        rangeRow('频率 f', 'f', 10, 60, 1, AC_DEFAULT_F, 'Hz') +
        rangeRow('峰值 Um', 'um', 50, 400, 1, AC_DEFAULT_UM, 'V') +
      '</div>' +
      '<div class="dg-scale-row" aria-hidden="true">' +
        '<span data-scale="10">10 Hz</span>' +
        '<span data-scale="30">30 Hz</span>' +
        '<span data-scale="50">50 Hz 工频</span>' +
        '<span data-scale="60">60 Hz</span>' +
      '</div>' +
      '<div class="dg-actions">' +
        '<button type="button" class="dg-btn dg-btn--primary" data-act="pause" aria-pressed="false">暂停</button>' +
        '<button type="button" class="dg-btn" data-act="reset">重置</button>' +
        '<button type="button" class="dg-btn" data-act="step" hidden>下一步（推进波形）</button>' +
      '</div>' +
      '<div class="dg-formula" data-formula></div>' +
      '<div class="dg-stats">' +
        statMarkup('峰值 Um', 'um', '311 V') +
        statMarkup('有效值 U', 'irms', '219.9 V', 'dg-v--ok') +
        statMarkup('频率 f', 'f', '50 Hz') +
        statMarkup('周期 T', 'period', '20.0 ms') +
        statMarkup('角频率 ω', 'omega', '314.2 rad/s') +
      '</div>' +
      '<p class="dg-hint" data-hint></p>' +
      '<p class="dg-hint">波形动画为慢放示意：真实 50 Hz 交流电每秒变化 50 个周期，肉眼无法跟踪。</p>';
  }

  function mountAcWave(el) {
    if (!el) return function () {};
    var prev = AC_CLEANUPS.get(el);
    if (typeof prev === 'function') prev();

    injectStyle('ac-wave', AC_CSS);
    el.innerHTML = '';
    var root = document.createElement('div');
    root.className = 'dg-demo-ac-wave';
    root.setAttribute('data-demo', 'ac-wave');
    root.innerHTML = acMarkup();
    el.appendChild(root);

    var stage = q('.dg-stage', root);
    var fSlider = q('[data-slider="f"]', root);
    var umSlider = q('[data-slider="um"]', root);
    var pauseBtn = q('[data-act="pause"]', root);
    var stepBtn = q('[data-act="step"]', root);

    var st = {
      f: AC_DEFAULT_F,
      um: AC_DEFAULT_UM,
      t: 0,
      paused: false,
      reduced: false
    };

    function setStat(key, value) {
      var node = q('[data-stat="' + key + '"]', root);
      if (node) node.textContent = value;
    }

    function applyStatic() {
      var irms = st.um / Math.SQRT2;
      var period = 1000 / st.f;
      var omega = 2 * Math.PI * st.f;

      root.setAttribute('data-f', String(st.f));
      root.setAttribute('data-um', String(st.um));
      root.setAttribute('data-irms', irms.toFixed(2));
      root.setAttribute('data-period', period.toFixed(2));
      root.setAttribute('data-omega', omega.toFixed(2));

      q('[data-out="f"]', root).textContent = st.f + ' Hz';
      q('[data-out="um"]', root).textContent = st.um + ' V';

      q('[data-wave]', stage).setAttribute('d', acWavePath(st.f, st.um));

      var peakY = AC_CY - st.um * AC_SCALE;
      var rmsY = AC_CY - irms * AC_SCALE;
      var peakLine = q('[data-peak-line]', stage);
      peakLine.setAttribute('y1', peakY.toFixed(1));
      peakLine.setAttribute('y2', peakY.toFixed(1));
      var rmsLine = q('[data-rms-line]', stage);
      rmsLine.setAttribute('y1', rmsY.toFixed(1));
      rmsLine.setAttribute('y2', rmsY.toFixed(1));

      var peakLabel = q('[data-peak-label]', stage);
      peakLabel.setAttribute('y', (peakY - 7).toFixed(1));
      peakLabel.textContent = '峰值 ' + st.um + ' V';
      var rmsLabel = q('[data-rms-label]', stage);
      var close = (peakY - rmsY) < 24;
      rmsLabel.setAttribute('y', (close ? rmsY + 16 : rmsY - 7).toFixed(1));
      rmsLabel.textContent = '有效值 ' + irms.toFixed(1) + ' V';

      setStat('um', st.um + ' V');
      setStat('irms', irms.toFixed(1) + ' V');
      setStat('f', st.f + ' Hz');
      setStat('period', period.toFixed(1) + ' ms');
      setStat('omega', omega.toFixed(1) + ' rad/s');

      var omegaTxt = st.f === 50 ? '100π' : omega.toFixed(1);
      q('[data-formula]', root).innerHTML =
        'u = Um·sin(ωt) = ' + st.um + '·sin(' + omegaTxt + 't) V<br>' +
        'U = Um ÷ √2 = ' + st.um + ' V ÷ 1.414 ≈ <b>' + irms.toFixed(1) + ' V</b>；' +
        'T = 1 ÷ f = <b>' + period.toFixed(1) + ' ms</b>；ω = 2πf ≈ ' + omega.toFixed(1) + ' rad/s';

      var hint = q('[data-hint]', root);
      if (st.f === 50) {
        hint.innerHTML = '<b>50 Hz 是我国工频</b>：周期 20 ms，每秒 50 个周期；日常说的 220 V 是有效值，峰值 = √2 × 220 V ≈ 311 V。';
      } else {
        hint.innerHTML = '我国工频为 50 Hz（周期 20 ms）。当前 f = ' + st.f + ' Hz，周期 ' + period.toFixed(1) + ' ms；把频率拖回 50 Hz 可对照工频波形。';
      }

      qa('[data-scale]', root).forEach(function (node) {
        node.classList.toggle('is-on', Number(node.getAttribute('data-scale')) === st.f);
      });
    }

    function paint() {
      var theta = 2 * Math.PI * st.f * st.t;
      var len = st.um * AC_PR;
      var tipX = AC_PCX + len * Math.cos(theta);
      var tipY = AC_PCY - len * Math.sin(theta);

      var phasor = q('[data-phasor]', stage);
      phasor.setAttribute('x2', tipX.toFixed(1));
      phasor.setAttribute('y2', tipY.toFixed(1));
      var tip = q('[data-phasor-tip]', stage);
      tip.setAttribute('cx', tipX.toFixed(1));
      tip.setAttribute('cy', tipY.toFixed(1));
      var proj = q('[data-proj]', stage);
      proj.setAttribute('x1', tipX.toFixed(1));
      proj.setAttribute('y1', tipY.toFixed(1));
      proj.setAttribute('x2', AC_PCX.toFixed(1));
      proj.setAttribute('y2', tipY.toFixed(1));
      q('[data-proj-dot]', stage).setAttribute('cx', AC_PCX);
      q('[data-proj-dot]', stage).setAttribute('cy', tipY.toFixed(1));

      var x = AC_X0 + AC_XW * (st.t / AC_WINDOW);
      var y = AC_CY - st.um * Math.sin(theta) * AC_SCALE;
      var playhead = q('[data-playhead]', stage);
      playhead.setAttribute('x1', x.toFixed(1));
      playhead.setAttribute('x2', x.toFixed(1));
      var dot = q('[data-wave-dot]', stage);
      dot.setAttribute('cx', x.toFixed(1));
      dot.setAttribute('cy', y.toFixed(1));

      root.setAttribute('data-t', st.t.toFixed(4));
    }

    function refresh() {
      st.f = Number(fSlider.value);
      st.um = Number(umSlider.value);
      applyStatic();
      paint();
    }

    function updateStateText() {
      root.setAttribute('data-running', (!st.paused && !st.reduced) ? 'true' : 'false');
      pauseBtn.textContent = st.paused ? '继续' : '暂停';
      pauseBtn.setAttribute('aria-pressed', st.paused ? 'true' : 'false');
    }

    var ticker = createTicker(function (dt) {
      st.t = (st.t + (AC_WINDOW / AC_VIS) * dt) % AC_WINDOW;
      paint();
    }, root);

    function syncRun() {
      var run = !st.paused && !st.reduced;
      if (run) ticker.start();
      else ticker.stop();
      updateStateText();
    }

    function applyReduced(isReduced) {
      st.reduced = isReduced;
      root.setAttribute('data-reduced', isReduced ? 'true' : 'false');
      pauseBtn.hidden = isReduced;
      stepBtn.hidden = !isReduced;
      syncRun();
    }

    fSlider.addEventListener('input', refresh);
    umSlider.addEventListener('input', refresh);

    root.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('[data-act]') : null;
      if (!btn) return;
      var act = btn.getAttribute('data-act');
      if (act === 'pause') {
        st.paused = !st.paused;
        syncRun();
      } else if (act === 'reset') {
        st.paused = false;
        st.t = 0;
        fSlider.value = String(AC_DEFAULT_F);
        umSlider.value = String(AC_DEFAULT_UM);
        refresh();
        syncRun();
      } else if (act === 'step') {
        st.t = (st.t + AC_WINDOW / 12) % AC_WINDOW;
        paint();
      }
    });

    var unwatch = watchReducedMotion(applyReduced);
    var cleanup = function () {
      ticker.stop();
      unwatch();
      AC_CLEANUPS.delete(el);
      if (root.parentNode === el) el.innerHTML = '';
    };
    AC_CLEANUPS.set(el, cleanup);

    refresh();
    applyReduced(!!(REDUCE_MQ && REDUCE_MQ.matches));
    return cleanup;
  }

  registerDemo('ac-wave', {
    title: '交流电波形',
    mount: mountAcWave
  });
})();
