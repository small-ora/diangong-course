/*!
 * tools.js — 仪表工具类交互动画（demo-d）
 * 演示 id（保持不变）：multimeter（万用表使用）/ megger（兆欧表测绝缘）/
 *                     wire-colors（导线颜色识别）/ safety-signs（安全标志翻牌）
 *
 * 契约（SPEC §5.5）：registerDemo(id,{title,mount(el)})；mount 内自建 DOM；样式注入并全部以
 * .dg-demo-<id> 前缀 scoped；颜色用 §6 设计变量 + 回退值；容器宽 100%，SVG 用 viewBox 缩放；
 * 控件触控目标 ≥44px；动画可暂停/重置；prefers-reduced-motion 时静态分步（按钮手动推进）；
 * mount 重复调用返回 cleanup 且不泄漏定时器；零外部依赖；全部文案简体中文。
 *
 * 事实锚点（SPEC §7，本文件严格遵循）：
 * 9  导线颜色 L1 黄 / L2 绿 / L3 红 / N 淡蓝 / PE 黄绿双色（黄绿双色线只能作 PE）；
 *    插座左零右火（面对插座）、三孔上接地。
 * 10 绝缘电阻：低压设备/线路 ≥0.5MΩ（500V 兆欧表）；兆欧表 L 线路 / E 接地 / G 屏蔽；
 *    摇速约 120r/min、1min 后读数；测前测后被测物放电；严禁带电测量；使用前开路试验指 ∞、短路试验指 0。
 * 11 万用表：测电阻必须断电放电、严禁带电测电阻；量程不明先选最大（先大后小）；用完拨交流电压最高档或 OFF；
 *    测电流串联、测电压并联。
 * 17 标示牌四类：禁止（红，如“禁止合闸，有人工作”）、警告（黄，如“止步，高压危险”）、
 *    指令（蓝，如“必须戴安全帽”）、提示（绿，如“在此工作”）。
 */
(function () {
  'use strict';

  if (typeof registerDemo !== 'function') { return; }

  /* ============================== 通用工具 ============================== */

  // 通用样式：所有选择器均以 scope（.dg-demo-<id>）开头，颜色只用 §6 设计变量 + 回退值
  function baseCss(scope) {
    var s = scope;
    return [
      s + '{width:100%;box-sizing:border-box;color:var(--text,#0F172A);font-size:15px;line-height:1.7}',
      s + ' *,' + s + ' *::before,' + s + ' *::after{box-sizing:border-box}',
      s + ' [hidden]{display:none !important}',
      s + ' .dg-tabs{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}',
      s + ' .dg-tab{min-height:44px;padding:8px 16px;border-radius:999px;border:1px solid var(--border,#DCE3EE);background:var(--card,#FFFFFF);color:var(--text-dim,#51607A);font:inherit;font-size:14px;line-height:1.25;cursor:pointer;transition:background .2s,border-color .2s,color .2s}',
      s + ' .dg-tab:hover{border-color:var(--accent,#2563EB)}',
      s + ' .dg-tab[aria-pressed="true"]{background:var(--accent-soft,#E3ECFD);border-color:var(--accent,#2563EB);color:var(--accent-ink,#1D4ED8);font-weight:600}',
      s + ' .dg-tab:focus-visible{outline:3px solid var(--accent,#2563EB);outline-offset:2px}',
      s + ' .dg-btn{min-height:44px;min-width:44px;padding:8px 16px;border-radius:10px;border:1px solid var(--border,#DCE3EE);background:var(--card,#FFFFFF);color:var(--text,#0F172A);font:inherit;font-size:14px;line-height:1.25;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;touch-action:manipulation;transition:background .2s,border-color .2s,color .2s}',
      s + ' .dg-btn:hover{border-color:var(--accent,#2563EB)}',
      s + ' .dg-btn:focus-visible{outline:3px solid var(--accent,#2563EB);outline-offset:2px}',
      s + ' .dg-btn[aria-pressed="true"]{background:var(--accent-soft,#E3ECFD);border-color:var(--accent,#2563EB);color:var(--accent-ink,#1D4ED8);font-weight:600}',
      s + ' .dg-btn:disabled{opacity:.45;cursor:not-allowed}',
      s + ' .dg-btn.is-ghost{background:var(--bg-soft,#EDF1F8)}',
      s + ' .dg-btn.is-danger{background:var(--danger-soft,#FBE7E7);border-color:var(--danger,#B91C1C);color:var(--danger-ink,#991B1B);font-weight:600}',
      s + ' .dg-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}',
      s + ' .dg-mt{margin-top:8px}',
      s + ' .dg-stage{margin-top:8px;padding:6px;border-radius:12px;background:var(--bg-soft,#EDF1F8);border:1px solid var(--border,#DCE3EE);overflow:hidden}',
      s + ' .dg-stage svg{display:block;width:100%;height:auto}',
      s + ' .dg-stage svg text{font-family:inherit}',
      s + ' .dg-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(112px,1fr));gap:8px;margin-top:10px}',
      s + ' .dg-metric{padding:8px 10px;border-radius:10px;background:var(--card-2,#F8FAFD);border:1px solid var(--border,#DCE3EE)}',
      s + ' .dg-metric .k{font-size:12px;line-height:1.4;color:var(--text-dim,#51607A)}',
      s + ' .dg-metric .v{margin-top:2px;font-size:18px;font-weight:700;line-height:1.35;font-variant-numeric:tabular-nums;color:var(--text,#0F172A)}',
      s + ' .dg-metric .dg-badge{white-space:normal;justify-content:center;text-align:center}',
      s + ' .dg-badge{display:inline-flex;align-items:center;gap:6px;padding:2px 10px;border-radius:999px;border:1px solid transparent;font-size:13px;font-weight:600;line-height:1.6}',
      s + ' .dg-badge.is-ok{background:var(--ok-soft,#E2F4E8);color:var(--ok-ink,#166534)}',
      s + ' .dg-badge.is-warn{background:var(--amber-soft,#FDF0DC);color:var(--amber-ink,#92400E)}',
      s + ' .dg-badge.is-danger{background:var(--danger-soft,#FBE7E7);color:var(--danger-ink,#991B1B)}',
      s + ' .dg-badge.is-muted{background:var(--bg-soft,#EDF1F8);color:var(--text-dim,#51607A)}',
      s + ' .dg-note{margin-top:10px;padding:10px 12px;border-radius:10px;background:var(--accent-soft,#E3ECFD);border-left:3px solid var(--accent,#2563EB);font-size:13.5px;line-height:1.75;color:var(--text,#0F172A)}',
      s + ' .dg-note.is-warn{background:var(--amber-soft,#FDF0DC);border-left-color:var(--amber,#B45309)}',
      s + ' .dg-note.is-danger{background:var(--danger-soft,#FBE7E7);border-left-color:var(--danger,#B91C1C)}',
      s + ' .dg-note.is-ok{background:var(--ok-soft,#E2F4E8);border-left-color:var(--ok,#15803D)}',
      s + ' .dg-hint{font-size:13px;line-height:1.6;color:var(--text-dim,#51607A)}',
      s + ' .dg-field{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;margin-top:6px}',
      s + ' .dg-field label{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;width:100%;font-size:13.5px;color:var(--text-dim,#51607A)}',
      s + ' .dg-field input[type="range"]{flex:1 1 180px;width:100%;height:44px;margin:0;accent-color:var(--accent,#2563EB);cursor:pointer}',
      s + ' .dg-val{font-weight:700;font-variant-numeric:tabular-nums;color:var(--accent,#2563EB)}',
      s + ' .dg-kbd{font-family:ui-monospace,Consolas,monospace;font-size:13px;padding:1px 5px;border-radius:5px;background:var(--bg-soft,#EDF1F8);border:1px solid var(--border,#DCE3EE)}',
      s + ' .dg-steps{display:none;margin-top:10px;padding:10px 12px;border-radius:10px;background:var(--amber-soft,#FDF0DC);border-left:3px solid var(--amber,#B45309);font-size:13.5px;line-height:1.8;color:var(--text,#0F172A)}',
      s + ' .dg-steps.is-on{display:block}',
      s + ' .dg-chip{min-height:44px;min-width:44px;padding:6px 12px;border-radius:10px;border:1px solid var(--border,#DCE3EE);background:var(--card,#FFFFFF);color:var(--text-dim,#51607A);font:inherit;font-size:13.5px;line-height:1.25;cursor:pointer;display:inline-flex;align-items:center;gap:6px;transition:background .2s,border-color .2s,color .2s}',
      s + ' .dg-chip[aria-pressed="true"],' + s + ' .dg-chip.is-on{background:var(--accent-soft,#E3ECFD);border-color:var(--accent,#2563EB);color:var(--accent-ink,#1D4ED8);font-weight:600}',
      s + ' .dg-chip:focus-visible{outline:3px solid var(--accent,#2563EB);outline-offset:2px}',
      s + ' .dg-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px;margin-top:10px}',
      s + ' .dg-card2{padding:10px 12px;border-radius:12px;background:var(--card-2,#F8FAFD);border:1px solid var(--border,#DCE3EE)}',
      s + ' .dg-label{font-size:13px;font-weight:600;color:var(--text,#0F172A);margin:12px 0 6px}',
      s + ' .dg-progress{height:10px;border-radius:999px;background:var(--bg-soft,#EDF1F8);overflow:hidden;border:1px solid var(--border,#DCE3EE);margin-top:6px}',
      s + ' .dg-progress i{display:block;height:100%;width:0;background:var(--accent,#2563EB);transition:width .25s}',
      s + ' .dg-mono{font-family:ui-monospace,Consolas,monospace;font-variant-numeric:tabular-nums}',
      s + ' .is-hidden' + '{display:none !important}'
    ].join('\n');
  }

  // reduced-motion 兜底（选择器仍带 scope 前缀）
  function reducedCss(scope) {
    return '@media (prefers-reduced-motion: reduce){' + scope + ' *{animation-duration:1ms !important;animation-iteration-count:1 !important;transition-duration:1ms !important}}';
  }

  // 每次 mount 的上下文：清理旧挂载、创建根节点、登记定时器/监听器清理函数
  function beginMount(el, id) {
    if (el && typeof el.__dgCleanup === 'function') {
      try { el.__dgCleanup(); } catch (e) { /* 旧演示清理失败不影响新挂载 */ }
    }
    if (el) { el.textContent = ''; }
    var root = document.createElement('div');
    root.className = 'dg-demo-' + id;
    if (el) { el.appendChild(root); }
    var cleanups = [];
    function cleanup() {
      var list = cleanups.slice();
      cleanups.length = 0;
      for (var i = 0; i < list.length; i++) {
        try { list[i](); } catch (e) { /* 清理异常不抛出 */ }
      }
      if (el && el.__dgCleanup === cleanup) { el.__dgCleanup = null; }
    }
    if (el) { el.__dgCleanup = cleanup; }
    return {
      root: root,
      cleanup: cleanup,
      addCleanup: function (fn) { if (typeof fn === 'function') { cleanups.push(fn); } }
    };
  }

  // 监听系统 reduced-motion 设置变化；返回取消监听函数
  function watchReduce(cb) {
    if (!window.matchMedia) { return function () {}; }
    var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    var handler = function () { cb(!!mq.matches); };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handler);
      return function () { mq.removeEventListener('change', handler); };
    }
    if (typeof mq.addListener === 'function') {
      mq.addListener(handler);
      return function () { mq.removeListener(handler); };
    }
    return function () {};
  }

  function fmt(v, d) {
    var p = Math.pow(10, d);
    return (Math.round(v * p) / p).toFixed(d);
  }

  // 静态分步模式（prefers-reduced-motion 时显示，按钮手动推进）
  function attachSteps(root, list, onStep) {
    var panel = root.querySelector('[data-steps]');
    var textEl = root.querySelector('[data-step-text]');
    var next = root.querySelector('[data-step-next]');
    var reset = root.querySelector('[data-step-reset]');
    var idx = 0;
    var active = false;
    function render() {
      if (!active || !panel) { return; }
      panel.classList.add('is-on');
      textEl.innerHTML = '<b>静态分步模式</b>　<span class="dg-hint">第 ' + (idx + 1) + ' / ' + list.length + ' 步</span><br>' + list[idx];
      next.disabled = idx >= list.length - 1;
      next.textContent = idx >= list.length - 1 ? '已是最后一步' : '下一步';
      if (typeof onStep === 'function') { onStep(idx); }
    }
    if (next) {
      next.addEventListener('click', function () { if (idx < list.length - 1) { idx++; render(); } });
    }
    if (reset) {
      reset.addEventListener('click', function () { idx = 0; render(); });
    }
    return {
      setReduce: function (on) {
        active = !!on;
        if (!panel) { return; }
        panel.classList.toggle('is-on', active);
        if (active) { render(); }
      },
      reset: function () { if (active && idx !== 0) { idx = 0; render(); } },
      isActive: function () { return active; }
    };
  }

  function svgWrap(vb, label, inner) {
    return '<svg viewBox="' + vb + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + label + '">' + inner + '</svg>';
  }

  /* ============================== 1) multimeter 万用表使用 ============================== */

  var MM_POS = [
    { id: 'off', name: 'OFF', angle: -110 },
    { id: 'acv', name: '交流 V', angle: -55 },
    { id: 'dcv', name: '直流 V', angle: 0 },
    { id: 'ohm', name: 'Ω 电阻', angle: 55 },
    { id: 'amp', name: '电流 A', angle: 110 }
  ];

  var MM_RANGES = {
    off: [],
    acv: [{ label: '750V', max: 750 }, { label: '250V', max: 250 }, { label: '50V', max: 50 }],
    dcv: [{ label: '500V', max: 500 }, { label: '50V', max: 50 }, { label: '2.5V', max: 2.5 }],
    ohm: [{ label: '×1（20Ω）', max: 20 }, { label: '×10（200Ω）', max: 200 }, { label: '×100（2kΩ）', max: 2000 }],
    amp: [{ label: '10A', max: 10 }, { label: '500mA', max: 0.5 }]
  };

  var MM_POINTS = {
    battery: { label: '电池 1.5V', kind: 'dc', value: 1.5 },
    resistor: { label: '电阻 22Ω', kind: 'res', value: 22 },
    socket: { label: '插座 220V', kind: 'ac', value: 220, live: true }
  };

  var MM_STEPS = [
    '第 1 步：先认档位——测电压用电压档、测电阻用电阻档、测电流用电流档，档位不能错。',
    '第 2 步：量程不明时先选最大量程（交流 750V），读数后再逐步换小量程（先大后小），防止打表。',
    '第 3 步：测电压时表笔<b>并联</b>在带电体两端；测电流时电流档必须<b>串联</b>在回路中，严禁并联在电源两端。',
    '第 4 步：测电阻前必须<b>断电、验电并放电</b>，<b>严禁带电测电阻</b>。',
    '第 5 步：读数稳定后记录；用毕把旋钮拨到<b>交流电压最高档或 OFF</b>（用毕归位）。'
  ];

  function mmCss() {
    var s = '.dg-demo-multimeter';
    return [
      s + ' .dg-mm-scene{position:relative}',
      s + ' .dg-mm-scene svg{display:block;width:100%;height:auto;max-height:380px}',
      s + ' .dg-mm-body{fill:var(--card,#FFFFFF);stroke:var(--border,#DCE3EE);stroke-width:2}',
      s + ' .dg-mm-display{fill:var(--bg-soft,#EDF1F8);stroke:var(--border,#DCE3EE);stroke-width:1.5}',
      s + ' .dg-mm-digits{font-family:ui-monospace,Consolas,monospace;font-size:30px;font-weight:700;fill:var(--accent,#2563EB)}',
      s + ' .dg-mm-sub{font-size:12.5px;fill:var(--text-dim,#51607A)}',
      s + ' .dg-mm-knob{fill:var(--card-2,#F8FAFD);stroke:var(--border,#DCE3EE);stroke-width:2}',
      s + ' .dg-mm-pointer{stroke:var(--accent,#2563EB);stroke-width:5;stroke-linecap:round}',
      s + ' .dg-mm-knob-dot{fill:var(--accent,#2563EB)}',
      s + ' .dg-mm-dial-label{font-size:12.5px;font-weight:600;fill:var(--text-dim,#51607A)}',
      s + ' .dg-mm-probe{fill:none;stroke-width:2.5;stroke-linecap:round}',
      s + ' .dg-mm-probe.is-red{stroke:var(--danger,#B91C1C)}',
      s + ' .dg-mm-probe.is-black{stroke:var(--text,#0F172A)}',
      s + ' .dg-mm-tip.is-red{fill:var(--danger,#B91C1C)}',
      s + ' .dg-mm-tip.is-black{fill:var(--text,#0F172A)}',
      s + ' .dg-mm-object{fill:none;stroke:var(--text,#0F172A);stroke-width:2}',
      s + ' .dg-mm-obj-label{font-size:12.5px;fill:var(--text-dim,#51607A)}',
      s + ' .dg-mm-obj-body{fill:var(--card,#FFFFFF);stroke:var(--text-dim,#51607A);stroke-width:2}',
      s + ' .dg-mm-obj-hole{fill:var(--text,#0F172A)}',
      s + ' .dg-mm-live{fill:var(--danger,#B91C1C)}',
      s + ' .dg-mm-live-text{font-size:12.5px;font-weight:700;fill:var(--danger,#B91C1C)}',
      s + ' .dg-mm-selected{stroke:var(--accent,#2563EB)!important;stroke-width:3!important}',
      s + ' .dg-mm-point-btn[aria-pressed="true"]{border-color:var(--accent,#2563EB);background:var(--accent-soft,#E3ECFD);color:var(--accent-ink,#1D4ED8);font-weight:600}',
      reducedCss(s)
    ].join('\n');
  }

  function mmDialButtons() {
    return MM_POS.map(function (p) {
      return '<button type="button" class="dg-tab" data-pos="' + p.id + '" aria-pressed="' + (p.id === 'off') + '">' + p.name + '</button>';
    }).join('');
  }

  function mmDialLabels() {
    var defs = [[-110, 'OFF'], [-55, 'ACV'], [0, 'DCV'], [55, 'Ω'], [110, 'A']];
    var out = '';
    for (var i = 0; i < defs.length; i++) {
      var a = defs[i][0] * Math.PI / 180;
      var x = (169 + 76 * Math.sin(a)).toFixed(1);
      var y = (208 - 76 * Math.cos(a)).toFixed(1);
      out += '<text x="' + x + '" y="' + y + '" text-anchor="middle" class="dg-mm-dial-label">' + defs[i][1] + '</text>';
    }
    return out;
  }

  function mmProbes(ax, ay, bx, by) {
    return '<path class="dg-mm-probe is-red" d="M314 150 C 342 150, ' + (ax - 40) + ' ' + (ay - 26) + ', ' + ax + ' ' + ay + '"/>' +
      '<path class="dg-mm-probe is-black" d="M314 262 C 352 270, ' + (bx - 36) + ' ' + (by + 30) + ', ' + bx + ' ' + by + '"/>' +
      '<circle class="dg-mm-tip is-red" cx="' + ax + '" cy="' + ay + '" r="5"/>' +
      '<circle class="dg-mm-tip is-black" cx="' + bx + '" cy="' + by + '" r="5"/>';
  }

  function mmScene(key) {
    if (!key) {
      return '<text x="450" y="140" text-anchor="middle" class="dg-mm-obj-label">点击下方按钮</text>' +
        '<text x="450" y="166" text-anchor="middle" class="dg-mm-obj-label">选择被测物</text>';
    }
    if (key === 'battery') {
      return '<g class="' + (key === 'battery' ? 'dg-mm-selected' : '') + '">' + mmProbes(380, 120, 520, 120) + '</g>' +
        '<text x="450" y="62" text-anchor="middle" class="dg-mm-obj-label">电池（直流电源）</text>' +
        '<line x1="380" y1="120" x2="425" y2="120" class="dg-mm-object"/>' +
        '<line x1="425" y1="95" x2="425" y2="145" class="dg-mm-object"/>' +
        '<line x1="450" y1="108" x2="450" y2="132" class="dg-mm-object"/>' +
        '<line x1="450" y1="120" x2="520" y2="120" class="dg-mm-object"/>' +
        '<text x="410" y="86" text-anchor="middle" class="dg-mm-obj-label">+</text>' +
        '<text x="465" y="86" text-anchor="middle" class="dg-mm-obj-label">−</text>' +
        '<text x="438" y="172" text-anchor="middle" class="dg-mm-obj-label">1.5V</text>';
    }
    if (key === 'resistor') {
      return '<g>' + mmProbes(380, 130, 520, 130) + '</g>' +
        '<text x="450" y="78" text-anchor="middle" class="dg-mm-obj-label">电阻（无源元件）</text>' +
        '<line x1="380" y1="130" x2="420" y2="130" class="dg-mm-object"/>' +
        '<rect x="420" y="108" width="80" height="44" rx="9" class="dg-mm-obj-body"/>' +
        '<text x="460" y="136" text-anchor="middle" class="dg-mm-obj-label">22Ω</text>' +
        '<line x1="500" y1="130" x2="520" y2="130" class="dg-mm-object"/>';
    }
    return '<g>' + mmProbes(449, 136, 481, 136) + '</g>' +
      '<text x="465" y="56" text-anchor="middle" class="dg-mm-obj-label">插座（交流带电）</text>' +
      '<rect x="425" y="70" width="80" height="130" rx="12" class="dg-mm-obj-body"/>' +
      '<circle cx="465" cy="98" r="7" class="dg-mm-obj-hole"/>' +
      '<rect x="444" y="124" width="10" height="28" rx="5" class="dg-mm-obj-hole"/>' +
      '<rect x="476" y="124" width="10" height="28" rx="5" class="dg-mm-obj-hole"/>' +
      '<g><path d="M522 84 l-12 20 h8 l-6 16 14-22 h-8z" class="dg-mm-live"/>' +
      '<text x="540" y="80" class="dg-mm-live-text">带电</text></g>';
  }

  function mmSvg() {
    return '<svg viewBox="0 0 560 300" role="img" aria-label="万用表与测试点示意">' +
      '<rect x="24" y="20" width="290" height="260" rx="18" class="dg-mm-body"/>' +
      '<rect x="44" y="40" width="250" height="86" rx="10" class="dg-mm-display"/>' +
      '<text x="169" y="78" text-anchor="middle" class="dg-mm-digits" data-svg-readout>—</text>' +
      '<text x="169" y="106" text-anchor="middle" class="dg-mm-sub" data-svg-mode>OFF · 未选档位</text>' +
      '<circle cx="169" cy="208" r="56" class="dg-mm-knob"/>' +
      '<g data-knob transform="rotate(-110 169 208)">' +
      '<line x1="169" y1="208" x2="169" y2="160" class="dg-mm-pointer"/>' +
      '<circle cx="169" cy="208" r="9" class="dg-mm-knob-dot"/>' +
      '</g>' + mmDialLabels() +
      '<g data-scene>' + mmScene('') + '</g>' +
      '</svg>';
  }

  registerDemo('multimeter', {
    title: '万用表使用',
    mount: function (el) {
      var m = beginMount(el, 'multimeter');
      var root = m.root;
      root.innerHTML = '<style>' + baseCss('.dg-demo-multimeter') + '\n' + mmCss() + '</style>' +
        '<div class="dg-stage dg-mm-scene">' + mmSvg() + '</div>' +
        '<div class="dg-mm-panel">' +
        '<div class="dg-label">① 档位旋钮（点击选择）</div>' +
        '<div class="dg-tabs" role="group" aria-label="档位旋钮" data-dial>' + mmDialButtons() + '</div>' +
        '<div class="dg-label">② 量程（量程先大后小）</div>' +
        '<div class="dg-tabs" role="group" aria-label="量程" data-range></div>' +
        '<div class="dg-label">③ 用表笔点击测试点</div>' +
        '<div class="dg-row">' +
        '<button type="button" class="dg-btn dg-mm-point-btn" data-point="battery">电池 1.5V</button>' +
        '<button type="button" class="dg-btn dg-mm-point-btn" data-point="resistor">电阻 22Ω</button>' +
        '<button type="button" class="dg-btn dg-mm-point-btn" data-point="socket">插座 220V</button>' +
        '</div>' +
        '<div class="dg-metrics">' +
        '<div class="dg-metric"><div class="k">测量结果</div><div class="v dg-mono" data-m="reading">—</div></div>' +
        '<div class="dg-metric"><div class="k">判断</div><div class="v"><span class="dg-badge is-muted" data-m="verdict">待测</span></div></div>' +
        '</div>' +
        '<div class="dg-note" data-result role="status"></div>' +
        '<div class="dg-row dg-mt">' +
        '<button type="button" class="dg-btn" data-play aria-pressed="false">暂停动画</button>' +
        '<button type="button" class="dg-btn is-ghost" data-reset>重置</button>' +
        '<button type="button" class="dg-btn" data-park>用毕归位检查</button>' +
        '</div>' +
        '<div class="dg-steps" data-steps><div data-step-text></div>' +
        '<div class="dg-row dg-mt"><button type="button" class="dg-btn" data-step-next>下一步</button>' +
        '<button type="button" class="dg-btn is-ghost" data-step-reset>从头开始</button></div></div>' +
        '</div>';

      var refs = {
        svgReadout: root.querySelector('[data-svg-readout]'),
        svgMode: root.querySelector('[data-svg-mode]'),
        scene: root.querySelector('[data-scene]'),
        knob: root.querySelector('[data-knob]'),
        dial: root.querySelector('[data-dial]'),
        range: root.querySelector('[data-range]'),
        points: Array.prototype.slice.call(root.querySelectorAll('[data-point]')),
        readout: root.querySelector('[data-m="reading"]'),
        verdict: root.querySelector('[data-m="verdict"]'),
        note: root.querySelector('[data-result]'),
        play: root.querySelector('[data-play]'),
        reset: root.querySelector('[data-reset]'),
        park: root.querySelector('[data-park]')
      };

      var state = {
        pos: 'off', range: 0, point: '', paused: false, reduce: false,
        display: null, target: 0, unit: '', digits: 1, text: '—', raf: 0, last: 0
      };
      var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
      state.reduce = !!(mq && mq.matches);

      var steps = attachSteps(root, MM_STEPS, function (i) { onStep(i); });

      function note(cls, html) {
        refs.note.className = 'dg-note' + (cls ? ' ' + cls : '');
        refs.note.innerHTML = html;
      }
      function verdict(cls, label) {
        refs.verdict.className = 'dg-badge ' + cls;
        refs.verdict.textContent = label;
      }
      function modeText() {
        if (state.pos === 'off') { return 'OFF · 未选档位'; }
        var name = state.pos;
        for (var i = 0; i < MM_POS.length; i++) { if (MM_POS[i].id === state.pos) { name = MM_POS[i].name; } }
        var rg = MM_RANGES[state.pos][state.range];
        return name + (rg ? ' · ' + rg.label : '');
      }
      function defaultNote(pos) {
        if (pos === 'off') {
          note('', '档位在 OFF。先选档位，再用表笔点击测试点。测电压并联、测电流串联、测电阻必须断电放电。');
        } else if (pos === 'acv') {
          note('', '交流电压档：测 220V 插座选 250V 或 750V 档。量程不明时先选最大量程，再换小（先大后小）。');
        } else if (pos === 'dcv') {
          note('', '直流电压档：红表笔接正极、黑表笔接负极，表笔<b>并联</b>在被测电源两端。');
        } else if (pos === 'ohm') {
          note('is-warn', '<b>测电阻前必须断电、验电并充分放电，严禁带电测电阻！</b>电阻档由表内电池供电，带电测量会损坏万用表。');
        } else {
          note('is-warn', '电流档必须<b>串联</b>在回路中测量；严禁把电流档并联在电源或插座两端（相当于短路，会烧表）。');
        }
      }

      function renderReadout() {
        var txt;
        if (state.text !== null) {
          txt = state.text;
        } else if (state.display === null) {
          txt = '—';
        } else {
          txt = fmt(state.display, state.digits) + ' ' + state.unit;
        }
        refs.readout.textContent = txt;
        refs.svgReadout.textContent = txt;
      }

      function startAnim() {
        if (state.raf) { cancelAnimationFrame(state.raf); }
        state.raf = 0;
        state.last = 0;
        function step(now) {
          state.raf = 0;
          if (state.paused || state.reduce) { return; }
          if (!state.last) { state.last = now; }
          var dt = Math.min(64, now - state.last);
          state.last = now;
          var diff = state.target - state.display;
          if (Math.abs(diff) <= Math.abs(state.target) * 0.002 + 0.0005) {
            state.display = state.target;
            renderReadout();
            return;
          }
          state.display += diff * Math.min(1, dt / 180);
          renderReadout();
          state.raf = requestAnimationFrame(step);
        }
        state.raf = requestAnimationFrame(step);
      }

      function setReading(value, unit, digits) {
        state.text = null;
        state.unit = unit;
        state.digits = digits;
        state.target = value;
        state.display = 0;
        if (state.reduce) {
          state.display = value;
          renderReadout();
          return;
        }
        if (state.paused) { renderReadout(); return; }
        startAnim();
      }
      function setText(t) {
        if (state.raf) { cancelAnimationFrame(state.raf); state.raf = 0; }
        state.text = t;
        state.display = null;
        renderReadout();
      }
      function setPaused(p) {
        state.paused = !!p;
        refs.play.setAttribute('aria-pressed', String(state.paused));
        refs.play.textContent = state.paused ? '继续动画' : '暂停动画';
        if (state.paused) {
          if (state.raf) { cancelAnimationFrame(state.raf); state.raf = 0; }
        } else if (!state.reduce && state.text === null && state.display !== state.target) {
          startAnim();
        }
      }

      function updateDial() {
        for (var i = 0; i < MM_POS.length; i++) {
          if (MM_POS[i].id === state.pos) {
            refs.knob.setAttribute('transform', 'rotate(' + MM_POS[i].angle + ' 169 208)');
            break;
          }
        }
        var btns = refs.dial.querySelectorAll('[data-pos]');
        for (var j = 0; j < btns.length; j++) {
          btns[j].setAttribute('aria-pressed', String(btns[j].getAttribute('data-pos') === state.pos));
        }
      }
      function renderRanges() {
        var list = MM_RANGES[state.pos];
        if (!list.length) {
          refs.range.innerHTML = '<span class="dg-hint">旋钮在 OFF，无量程可选。</span>';
          return;
        }
        var html = '';
        for (var i = 0; i < list.length; i++) {
          html += '<button type="button" class="dg-chip" data-range-i="' + i + '" aria-pressed="' + (i === state.range) + '">' + list[i].label + '</button>';
        }
        refs.range.innerHTML = html;
      }
      function updateScene(key) {
        refs.scene.innerHTML = mmScene(key);
        refs.svgMode.textContent = modeText();
      }
      function updatePointButtons() {
        for (var i = 0; i < refs.points.length; i++) {
          refs.points[i].setAttribute('aria-pressed', String(refs.points[i].getAttribute('data-point') === state.point));
        }
      }

      function setPos(id) {
        state.pos = id;
        state.range = 0;
        state.point = '';
        state.paused = false;
        if (state.raf) { cancelAnimationFrame(state.raf); state.raf = 0; }
        refs.play.setAttribute('aria-pressed', 'false');
        refs.play.textContent = '暂停动画';
        updateDial();
        renderRanges();
        updateScene('');
        updatePointButtons();
        setText('—');
        verdict('is-muted', '待测');
        defaultNote(id);
      }

      function showResult(res) {
        verdict(res.verdictCls, res.verdict);
        note(res.noteCls, res.note);
        if (res.value === null || typeof res.value === 'undefined') { setText(res.text || '—'); }
        else { setReading(res.value, res.unit, res.digits); }
      }

      function measure(key) {
        state.point = key;
        updateScene(key);
        updatePointButtons();
        var pt = MM_POINTS[key];
        var pos = state.pos;
        var r = MM_RANGES[pos][state.range];
        if (pos === 'off') {
          showResult({
            verdictCls: 'is-muted', verdict: '无效',
            note: '旋钮在 <b>OFF</b>，先把旋钮拨到对应测量档位，再测量。',
            text: '—'
          });
          return;
        }
        if (pos === 'ohm') {
          if (pt.live) {
            showResult({
              verdictCls: 'is-danger', verdict: '危险',
              noteCls: 'is-danger',
              note: '<b>严禁带电测电阻！</b>电阻档由表内电池供电，测量时表笔间有电压；对 220V 插座测电阻会损坏万用表，还可能造成触电。必须先<b>断电、验电、充分放电</b>后再测。',
              text: '—'
            });
            return;
          }
          if (pt.kind === 'dc') {
            showResult({
              verdictCls: 'is-warn', verdict: '错误',
              noteCls: 'is-warn',
              note: '电阻档不能测量电源两端：电池本身有电压，应先断开电源并放电。测电阻只能对<b>无电</b>的电阻/线路进行。',
              text: '—'
            });
            return;
          }
          if (r.max < pt.value) {
            showResult({
              verdictCls: 'is-danger', verdict: '量程过小',
              noteCls: 'is-danger',
              note: '量程过小：读数为 <b>OL（溢出）</b>。应换用更大量程再测（量程先大后小），否则可能打表。',
              text: 'OL'
            });
            return;
          }
          if (r.max >= 2000) {
            showResult({
              verdictCls: 'is-warn', verdict: '正常（精度低）',
              noteCls: 'is-warn',
              note: '读数 22.0Ω，但当前 ×100（2kΩ）档量程偏大、精度较低；在不超量程的前提下可换 ×10（200Ω）档（先大后小）。',
              value: 22, unit: 'Ω', digits: 1
            });
            return;
          }
          showResult({
            verdictCls: 'is-ok', verdict: '正常',
            noteCls: 'is-ok',
            note: '读数 22.0Ω，与标称值一致。被测电阻已断电，×10（200Ω）档量程合适。',
            value: 22, unit: 'Ω', digits: 1
          });
          return;
        }
        if (pos === 'amp') {
          if (pt.live) {
            showResult({
              verdictCls: 'is-danger', verdict: '危险',
              noteCls: 'is-danger',
              note: '<b>严禁用电流档直接跨接插座两端！</b>电流档内阻极小，跨接 220V 相当于把电源短路，会烧坏万用表甚至引发电弧短路。测电流必须把电流档<b>串联</b>在负载回路中。',
              text: '—'
            });
            return;
          }
          if (pt.kind === 'dc') {
            showResult({
              verdictCls: 'is-danger', verdict: '危险',
              noteCls: 'is-danger',
              note: '<b>严禁把电流档并联在电池两端！</b>电流档内阻极小，直接跨接电源相当于短路。测电流应把表<b>串联</b>在回路中。',
              text: '—'
            });
            return;
          }
          showResult({
            verdictCls: 'is-warn', verdict: '方法不对',
            noteCls: 'is-warn',
            note: '测电流要把电流档<b>串联</b>在回路中；本演示的电阻没有构成回路，电流档并联在电阻两端测不到电流。',
            value: 0, unit: 'A', digits: 2
          });
          return;
        }
        // 电压档（acv / dcv）
        if (pt.kind === 'res') {
          showResult({
            verdictCls: 'is-warn', verdict: '0V',
            noteCls: 'is-warn',
            note: '电阻两端没有电压，读数为 0V。测电压时表笔应<b>并联</b>在带电体（电源、插座）两端。',
            value: 0, unit: 'V', digits: 1
          });
          return;
        }
        if (pos === 'acv' && pt.kind === 'dc') {
          showResult({
            verdictCls: 'is-warn', verdict: '≈0V',
            noteCls: 'is-warn',
            note: '直流电源用交流电压档测量，读数≈0。应选<b>直流电压档（DCV）</b>测电池。',
            value: 0, unit: 'V', digits: 1
          });
          return;
        }
        if (pos === 'dcv' && pt.kind === 'ac') {
          showResult({
            verdictCls: 'is-warn', verdict: '≈0V',
            noteCls: 'is-warn',
            note: '交流电不能用直流电压档测量，读数≈0（或显示错误）。测 220V 插座应选<b>交流电压档（ACV）</b>。',
            value: 0, unit: 'V', digits: 1
          });
          return;
        }
        if (pt.kind === 'ac') {
          if (r.max < pt.value) {
            showResult({
              verdictCls: 'is-danger', verdict: '量程过小',
              noteCls: 'is-danger',
              note: '量程过小：读数溢出 <b>OL</b>。220V 插座至少选 250V 档，可以先用 750V 档再换 250V 档（量程先大后小）。',
              text: 'OL'
            });
            return;
          }
          if (r.max === 750) {
            showResult({
              verdictCls: 'is-ok', verdict: '正常',
              noteCls: 'is-ok',
              note: '读数 220V，正常。750V 档安全但偏大；在不超量程时可换 250V 档提高精度（量程先大后小）。',
              value: 220, unit: 'V', digits: 0
            });
            return;
          }
          showResult({
            verdictCls: 'is-ok', verdict: '正常',
            noteCls: 'is-ok',
            note: '读数 220V，正常。250V 档量程合适，读数清晰。',
            value: 220, unit: 'V', digits: 0
          });
          return;
        }
        if (r.max < pt.value) {
          showResult({
            verdictCls: 'is-danger', verdict: '量程过小',
            noteCls: 'is-danger',
            note: '量程过小：读数溢出 <b>OL</b>。测 1.5V 电池至少选 2.5V 档，应换更大量程（量程先大后小）。',
            text: 'OL'
          });
          return;
        }
        if (r.max === 2.5) {
          showResult({
            verdictCls: 'is-ok', verdict: '正常',
            noteCls: 'is-ok',
            note: '读数 1.50V，正常。2.5V 档量程合适（电池标称 1.5V）。',
            value: 1.5, unit: 'V', digits: 2
          });
          return;
        }
        showResult({
          verdictCls: 'is-ok', verdict: '正常（精度低）',
          noteCls: 'is-ok',
          note: '读数 1.50V，正常；当前量程偏大、精度较低，可换 2.5V 档（先大后小）。',
          value: 1.5, unit: 'V', digits: 2
        });
      }

      function parkCheck() {
        var ok = state.pos === 'off' || (state.pos === 'acv' && state.range === 0);
        if (ok) {
          verdict('is-ok', '已归位');
          note('is-ok', '<b>已归位：</b>旋钮在 OFF 或交流电压最高档（750V），符合“用毕归位”的安全习惯，可防止下次误用打表。');
        } else {
          verdict('is-danger', '未归位');
          note('is-danger', '<b>用毕未归位！</b>请把旋钮拨到<b>交流电压最高档或 OFF</b>。残留档位（尤其电阻档、电流档）下次直接测电压会打表甚至短路烧表。');
        }
      }

      function onStep(i) {
        if (i === 0) { setPos('off'); return; }
        if (i === 1) { setPos('acv'); return; }
        if (i === 2) { setPos('acv'); measure('socket'); return; }
        if (i === 3) { setPos('ohm'); measure('resistor'); return; }
        if (i === 4) { setPos('off'); parkCheck(); }
      }

      // 事件：档位 / 量程 / 测试点 / 控制按钮
      refs.dial.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-pos]') : null;
        if (!b) { return; }
        var id = b.getAttribute('data-pos');
        if (id === state.pos) { return; }
        setPos(id);
      });
      refs.range.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-range-i]') : null;
        if (!b) { return; }
        state.range = parseInt(b.getAttribute('data-range-i'), 10) || 0;
        renderRanges();
        refs.svgMode.textContent = modeText();
        if (state.point) { measure(state.point); }
        else { setText('—'); }
      });
      for (var pi = 0; pi < refs.points.length; pi++) {
        (function (btn) {
          btn.addEventListener('click', function () {
            if (state.paused) { setPaused(false); }
            measure(btn.getAttribute('data-point'));
          });
        })(refs.points[pi]);
      }
      refs.play.addEventListener('click', function () { setPaused(!state.paused); });
      refs.park.addEventListener('click', parkCheck);
      refs.reset.addEventListener('click', function () {
        setPaused(false);
        setPos('off');
        steps.reset();
      });

      m.addCleanup(watchReduce(function (r) {
        state.reduce = r;
        steps.setReduce(r);
        refs.play.hidden = r;
        if (r && state.raf) { cancelAnimationFrame(state.raf); state.raf = 0; }
        if (!r && !state.paused && state.text === null && state.display !== state.target) { startAnim(); }
      }));
      m.addCleanup(function () { if (state.raf) { cancelAnimationFrame(state.raf); state.raf = 0; } });

      // 初始化
      refs.play.hidden = state.reduce;
      steps.setReduce(state.reduce);
      setPos('off');

      return m.cleanup;
    }
  });

  /* ============================== 2) megger 兆欧表测绝缘 ============================== */

  var MG_STEPS_META = [
    { n: 1, title: '停电验电放电' },
    { n: 2, title: '选 500V 表' },
    { n: 3, title: '开路/短路试验' },
    { n: 4, title: '接 L/E/G' },
    { n: 5, title: '摇测 120r/min' },
    { n: 6, title: '1min 读数判定' },
    { n: 7, title: '测后放电' }
  ];

  var MG_OBJECTS = {
    dry: { label: '干燥电缆（绝缘良好）', value: 50 },
    damp: { label: '受潮电机（绝缘下降）', value: 0.3 },
    broken: { label: '绝缘击穿（故障线路）', value: 0 }
  };

  // 模拟表盘标尺：角度（0° 指向正上方，负左正右）
  var MG_SCALE = [[0, -58], [0.5, -46], [1, -34], [2, -20], [5, -2], [10, 16], [50, 40], [1000, 58]];

  function mgAngle(v) {
    v = Math.max(0, v || 0);
    if (v <= 0) { return -58; }
    for (var i = 1; i < MG_SCALE.length; i++) {
      if (v <= MG_SCALE[i][0]) {
        var a0 = MG_SCALE[i - 1][0];
        var a1 = MG_SCALE[i][0];
        var l0 = a0 > 0 ? Math.log(a0) : Math.log(0.05);
        var l1 = Math.log(a1);
        var t = (Math.log(v) - l0) / (l1 - l0);
        t = Math.max(0, Math.min(1, t));
        return MG_SCALE[i - 1][1] + (MG_SCALE[i][1] - MG_SCALE[i - 1][1]) * t;
      }
    }
    return 58;
  }

  function mgTickMark(a) {
    var rad = a * Math.PI / 180;
    var x1 = 170 + 84 * Math.sin(rad);
    var y1 = 185 - 84 * Math.cos(rad);
    var x2 = 170 + 76 * Math.sin(rad);
    var y2 = 185 - 76 * Math.cos(rad);
    return '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" class="dg-mg-tick"/>';
  }

  function mgTickLabel(a, text) {
    var rad = a * Math.PI / 180;
    var x = 170 + 66 * Math.sin(rad);
    var y = 185 - 66 * Math.cos(rad) + 4;
    return '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" text-anchor="middle" class="dg-mg-tick-label">' + text + '</text>';
  }

  function mgSvg() {
    var marks = [[-58, '0'], [-46, '0.5'], [-34, '1'], [-20, '2'], [-2, '5'], [16, '10'], [40, '50'], [58, '∞']];
    var ticks = '';
    var labels = '';
    for (var i = 0; i < marks.length; i++) {
      ticks += mgTickMark(marks[i][0]);
      labels += mgTickLabel(marks[i][0], marks[i][1]);
    }
    return '<svg viewBox="0 0 560 300" role="img" aria-label="兆欧表与被测绝缘示意">' +
      '<rect x="20" y="20" width="300" height="260" rx="18" class="dg-mg-body"/>' +
      '<text x="170" y="52" text-anchor="middle" class="dg-mg-title" data-svg-meter>兆欧表 · 500V</text>' +
      '<path class="dg-mg-scale" d="M98.8 140.5 A 84 84 0 0 1 241.2 140.5"/>' +
      ticks + labels +
      '<g data-mg-pointer transform="rotate(-58 170 185)">' +
      '<line x1="170" y1="185" x2="170" y2="113" class="dg-mg-pointer"/>' +
      '</g>' +
      '<circle cx="170" cy="185" r="6" class="dg-mg-pivot"/>' +
      '<circle cx="282" cy="246" r="18" class="dg-mg-crank"/>' +
      '<g data-mg-crank transform="rotate(0 282 246)">' +
      '<line x1="282" y1="246" x2="282" y2="230" class="dg-mg-crank-arm"/>' +
      '</g>' +
      '<text x="170" y="248" text-anchor="middle" class="dg-mg-label">绝缘电阻</text>' +
      '<text x="170" y="270" text-anchor="middle" class="dg-mg-value" data-svg-reading>—</text>' +
      // 端子 L / E / G
      '<circle cx="320" cy="72" r="8" class="dg-mg-term" data-term="L"/>' +
      '<circle cx="320" cy="104" r="8" class="dg-mg-term" data-term="E"/>' +
      '<circle cx="320" cy="136" r="8" class="dg-mg-term" data-term="G"/>' +
      '<text x="304" y="76" text-anchor="end" class="dg-mg-term-label">L</text>' +
      '<text x="304" y="108" text-anchor="end" class="dg-mg-term-label">E</text>' +
      '<text x="304" y="140" text-anchor="end" class="dg-mg-term-label">G</text>' +
      // 接线
      '<path class="dg-mg-wire" data-wire="L" d="M320 72 C 342 72, 350 110, 368 110"/>' +
      '<path class="dg-mg-wire" data-wire="E" d="M320 104 C 348 104, 362 170, 400 206"/>' +
      '<path class="dg-mg-wire" data-wire="G" d="M320 136 C 346 136, 354 158, 368 158"/>' +
      // 被测对象：导体—绝缘—屏蔽—地
      '<text x="450" y="58" text-anchor="middle" class="dg-mg-label" data-svg-object>被测对象：干燥电缆</text>' +
      '<line x1="368" y1="110" x2="515" y2="110" class="dg-mg-cond" data-mg-cond/>' +
      '<text x="440" y="98" text-anchor="middle" class="dg-mg-label">导体（接 L）</text>' +
      '<rect x="380" y="118" width="135" height="80" rx="8" class="dg-mg-ins"/>' +
      '<text x="392" y="138" class="dg-mg-label">绝缘层</text>' +
      '<path class="dg-mg-dashed" d="M368 158 H515"/>' +
      '<text x="497" y="174" text-anchor="middle" class="dg-mg-label">屏蔽层（接 G）</text>' +
      '<line x1="380" y1="206" x2="515" y2="206" class="dg-mg-cond"/>' +
      '<text x="440" y="246" text-anchor="middle" class="dg-mg-label">外壳 / 接地（接 E）</text>' +
      '<path class="dg-mg-dashed" d="M450 206 v10 M436 216 H464 M441 222 H459 M446 228 H454"/>' +
      '<path class="dg-mg-leak" data-leak d="M450 110 C 436 140, 464 172, 450 206"/>' +
      // 带电指示
      '<g data-live-bolt>' +
      '<path d="M536 74 l-13 22 h9 l-7 18 15-24 h-9z" class="dg-mg-live"/>' +
      '<text x="542" y="70" class="dg-mg-live-text">带电</text>' +
      '</g>' +
      '</svg>';
  }

  function mgCss() {
    var s = '.dg-demo-megger';
    return [
      s + ' .dg-mg-scene svg{display:block;width:100%;height:auto;max-height:380px}',
      s + ' .dg-mg-body{fill:var(--card,#FFFFFF);stroke:var(--border,#DCE3EE);stroke-width:2}',
      s + ' .dg-mg-title{font-size:13px;font-weight:600;fill:var(--text-dim,#51607A)}',
      s + ' .dg-mg-scale{fill:none;stroke:var(--text-dim,#51607A);stroke-width:2}',
      s + ' .dg-mg-tick{stroke:var(--text-dim,#51607A);stroke-width:1.5}',
      s + ' .dg-mg-tick-label{font-size:11px;fill:var(--text-dim,#51607A)}',
      s + ' .dg-mg-pointer{stroke:var(--danger,#B91C1C);stroke-width:3;stroke-linecap:round}',
      s + ' .dg-mg-pivot{fill:var(--danger,#B91C1C)}',
      s + ' .dg-mg-crank{fill:var(--card-2,#F8FAFD);stroke:var(--text-dim,#51607A);stroke-width:2}',
      s + ' .dg-mg-crank-arm{stroke:var(--text,#0F172A);stroke-width:4;stroke-linecap:round}',
      s + ' .dg-mg-term{fill:var(--card-2,#F8FAFD);stroke:var(--text-dim,#51607A);stroke-width:2}',
      s + ' .dg-mg-term.is-on{fill:var(--accent-soft,#E3ECFD);stroke:var(--accent,#2563EB);stroke-width:3}',
      s + ' .dg-mg-term-label{font-size:12px;font-weight:700;fill:var(--text-dim,#51607A)}',
      s + ' .dg-mg-wire{fill:none;stroke:var(--text-dim,#51607A);stroke-width:2;stroke-dasharray:4 4;opacity:.45}',
      s + ' .dg-mg-wire.is-on{stroke:var(--accent,#2563EB);stroke-dasharray:none;opacity:1;stroke-width:2.5}',
      s + ' .dg-mg-cond{stroke:var(--amber,#B45309);stroke-width:3;stroke-linecap:round}',
      s + ' .dg-mg-cond.is-live{stroke:var(--danger,#B91C1C)}',
      s + ' .dg-mg-ins{fill:var(--bg-soft,#EDF1F8);stroke:var(--border,#DCE3EE);stroke-dasharray:5 4}',
      s + ' .dg-mg-dashed{stroke:var(--text-dim,#51607A);stroke-width:1.5;stroke-dasharray:6 5;fill:none}',
      s + ' .dg-mg-live{fill:var(--danger,#B91C1C)}',
      s + ' .dg-mg-live-text{font-size:12.5px;font-weight:700;fill:var(--danger,#B91C1C)}',
      s + ' .dg-mg-label{font-size:12px;fill:var(--text-dim,#51607A)}',
      s + ' .dg-mg-value{font-family:ui-monospace,Consolas,monospace;font-size:18px;font-weight:700;fill:var(--text,#0F172A)}',
      s + ' .dg-mg-leak{stroke:var(--danger,#B91C1C);stroke-width:3;fill:none;stroke-dasharray:7 7;opacity:0;animation:dgmg-flow .9s linear infinite}',
      s + ' .dg-mg-leak.is-on{opacity:1}',
      s + ' .dg-mg-wizard{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}',
      s + ' .dg-wchip{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:999px;border:1px solid var(--border,#DCE3EE);background:var(--card,#FFFFFF);color:var(--text-dim,#51607A);font-size:12.5px;line-height:1.5}',
      s + ' .dg-wchip b{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:999px;background:var(--bg-soft,#EDF1F8);font-size:11px}',
      s + ' .dg-wchip.is-done{background:var(--ok-soft,#E2F4E8);color:var(--ok-ink,#166534);border-color:transparent}',
      s + ' .dg-wchip.is-done b{background:var(--ok,#15803D);color:var(--on-strong,#FFFFFF)}',
      s + ' .dg-wchip[aria-current="step"]{background:var(--accent-soft,#E3ECFD);color:var(--accent-ink,#1D4ED8);border-color:var(--accent,#2563EB);font-weight:600}',
      s + ' .dg-wchip[aria-current="step"] b{background:var(--accent,#2563EB);color:var(--on-strong,#FFFFFF)}',
      s + ' .dg-mg-crankbtn{touch-action:none;user-select:none}',
      s + ' .dg-mg-crankbtn:active{background:var(--accent-soft,#E3ECFD)}',
      s + ' .dg-mg-reading{font-family:ui-monospace,Consolas,monospace;font-variant-numeric:tabular-nums}',
      reducedCss(s)
    ].join('\n');
  }

  registerDemo('megger', {
    title: '兆欧表测绝缘',
    mount: function (el) {
      var m = beginMount(el, 'megger');
      var root = m.root;
      var objectChips = '';
      for (var oi in MG_OBJECTS) {
        if (Object.prototype.hasOwnProperty.call(MG_OBJECTS, oi)) {
          objectChips += '<button type="button" class="dg-chip" data-object="' + oi + '" aria-pressed="' + (oi === 'dry') + '">' + MG_OBJECTS[oi].label + '</button>';
        }
      }
      root.innerHTML = '<style>' + baseCss('.dg-demo-megger') + '\n' + mgCss() + '</style>' +
        '<div class="dg-stage dg-mg-scene">' + mgSvg() + '</div>' +
        '<div class="dg-wizard" data-wizard aria-label="兆欧表操作步骤"></div>' +
        '<div class="dg-note" data-guide role="status"></div>' +
        '<div class="dg-grid2">' +
        '<div class="dg-card2"><div class="dg-label">① 停电、验电、放电</div>' +
        '<div class="dg-row"><button type="button" class="dg-btn" data-live-toggle>设备状态：带电</button>' +
        '<button type="button" class="dg-btn" data-discharge>断电并充分放电</button></div>' +
        '<div class="dg-hint dg-mt">兆欧表<b>严禁带电测量</b>；测前、测后都必须对被试设备放电。</div></div>' +
        '<div class="dg-card2"><div class="dg-label">② 选择兆欧表电压等级</div>' +
        '<div class="dg-row">' +
        '<button type="button" class="dg-chip" data-meter="500" aria-pressed="false">500V（低压）</button>' +
        '<button type="button" class="dg-chip" data-meter="1000" aria-pressed="false">1000V</button>' +
        '<button type="button" class="dg-chip" data-meter="2500" aria-pressed="false">2500V</button>' +
        '</div><div class="dg-hint dg-mt">低压设备/线路应选 500V 兆欧表（§7 条 10）。</div></div>' +
        '<div class="dg-card2"><div class="dg-label">③ 使用前开路 / 短路试验</div>' +
        '<div class="dg-row"><button type="button" class="dg-btn" data-test="open">开路试验（指针 ∞）</button>' +
        '<button type="button" class="dg-btn" data-test="short">短路试验（指针 0）</button></div>' +
        '<div class="dg-row dg-mt"><span class="dg-badge is-muted" data-m="open">开路：未试验</span>' +
        '<span class="dg-badge is-muted" data-m="short">短路：未试验</span></div></div>' +
        '<div class="dg-card2"><div class="dg-label">④ 接线端子 L / E / G</div>' +
        '<div class="dg-row"><button type="button" class="dg-chip" data-conn="L" aria-pressed="false">L 线路</button>' +
        '<button type="button" class="dg-chip" data-conn="E" aria-pressed="false">E 接地</button>' +
        '<button type="button" class="dg-chip" data-conn="G" aria-pressed="false">G 屏蔽</button></div>' +
        '<div class="dg-hint dg-mt">L 接被测导体、E 接外壳/地、G 接屏蔽层（消除表面泄漏电流）。</div></div>' +
        '</div>' +
        '<div class="dg-card2 dg-mt"><div class="dg-label">⑤ 摇测：约 120r/min，持续 1min 后读数</div>' +
        '<div class="dg-row">' + objectChips + '</div>' +
        '<div class="dg-row dg-mt">' +
        '<button type="button" class="dg-btn dg-mg-crankbtn" data-crank>按住摇柄摇动</button>' +
        '<button type="button" class="dg-btn" data-auto aria-pressed="false">自动摇动（120r/min）</button>' +
        '</div>' +
        '<div class="dg-metrics">' +
        '<div class="dg-metric"><div class="k">转速</div><div class="v"><span class="dg-mg-reading" data-m="rpm">0</span> r/min</div></div>' +
        '<div class="dg-metric"><div class="k">摇测时间</div><div class="v dg-mg-reading" data-m="time">0:00 / 1:00</div></div>' +
        '<div class="dg-metric"><div class="k">绝缘电阻读数</div><div class="v dg-mg-reading" data-m="reading">—</div></div>' +
        '<div class="dg-metric"><div class="k">判定（≥0.5MΩ）</div><div class="v"><span class="dg-badge is-muted" data-m="verdict">待测</span></div></div>' +
        '</div>' +
        '<div class="dg-progress"><i data-progress></i></div>' +
        '<div class="dg-hint dg-mt">演示加速计时：约 5 秒模拟 1 分钟摇测；转速不足 120r/min 时读数不稳定。</div></div>' +
        '<div class="dg-note is-danger" data-feedback role="alert" hidden></div>' +
        '<div class="dg-row dg-mt">' +
        '<button type="button" class="dg-btn" data-play aria-pressed="false">暂停动画</button>' +
        '<button type="button" class="dg-btn is-ghost" data-reset>重置演示</button>' +
        '<button type="button" class="dg-btn" data-discharge-after>测后放电并拆线</button>' +
        '</div>' +
        '<div class="dg-steps" data-steps><div data-step-text></div>' +
        '<div class="dg-row dg-mt"><button type="button" class="dg-btn" data-step-next>下一步</button>' +
        '<button type="button" class="dg-btn is-ghost" data-step-reset>从头开始</button></div></div>';

      var refs = {
        wizard: root.querySelector('[data-wizard]'),
        guide: root.querySelector('[data-guide]'),
        feedback: root.querySelector('[data-feedback]'),
        liveToggle: root.querySelector('[data-live-toggle]'),
        discharge: root.querySelector('[data-discharge]'),
        meters: Array.prototype.slice.call(root.querySelectorAll('[data-meter]')),
        tests: Array.prototype.slice.call(root.querySelectorAll('[data-test]')),
        conns: Array.prototype.slice.call(root.querySelectorAll('[data-conn]')),
        objects: Array.prototype.slice.call(root.querySelectorAll('[data-object]')),
        crank: root.querySelector('[data-crank]'),
        auto: root.querySelector('[data-auto]'),
        play: root.querySelector('[data-play]'),
        reset: root.querySelector('[data-reset]'),
        dischargeAfter: root.querySelector('[data-discharge-after]'),
        rpm: root.querySelector('[data-m="rpm"]'),
        time: root.querySelector('[data-m="time"]'),
        reading: root.querySelector('[data-m="reading"]'),
        verdict: root.querySelector('[data-m="verdict"]'),
        openBadge: root.querySelector('[data-m="open"]'),
        shortBadge: root.querySelector('[data-m="short"]'),
        progress: root.querySelector('[data-progress]'),
        pointer: root.querySelector('[data-mg-pointer]'),
        crankArm: root.querySelector('[data-mg-crank]'),
        svgReading: root.querySelector('[data-svg-reading]'),
        svgMeter: root.querySelector('[data-svg-meter]'),
        svgObject: root.querySelector('[data-svg-object]'),
        liveBolt: root.querySelector('[data-live-bolt]'),
        cond: root.querySelector('[data-mg-cond]'),
        leak: root.querySelector('[data-leak]'),
        terms: Array.prototype.slice.call(root.querySelectorAll('[data-term]')),
        wires: Array.prototype.slice.call(root.querySelectorAll('[data-wire]'))
      };

      var state = {
        live: true, discharged: false, meterV: 0,
        tests: { open: false, short: false },
        conn: { L: false, E: false, G: false },
        object: 'dry',
        holding: false, auto: false, rpm: 0, sim: 0, preview: 0,
        stable: false, reading: null, afterDischarged: false,
        paused: false, reduce: false, raf: 0, last: 0, crankAngle: 0, testText: '', testAngle: null
      };
      var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
      state.reduce = !!(mq && mq.matches);
      var wizardHtml = '';
      for (var wi = 0; wi < MG_STEPS_META.length; wi++) {
        wizardHtml += '<span class="dg-wchip" data-wstep="' + wi + '"><b>' + MG_STEPS_META[wi].n + '</b>' + MG_STEPS_META[wi].title + '</span>';
      }
      refs.wizard.innerHTML = wizardHtml;

      function feedback(cls, html) {
        if (!html) { refs.feedback.hidden = true; refs.feedback.innerHTML = ''; return; }
        refs.feedback.hidden = false;
        refs.feedback.className = 'dg-note ' + (cls || 'is-warn');
        refs.feedback.innerHTML = html;
      }
      function valText(v) {
        if (v >= 10) { return fmt(v, 0); }
        if (v >= 1) { return fmt(v, 1); }
        return fmt(v, 2);
      }
      function currentStep() {
        if (state.stable) { return state.afterDischarged ? 6 : 5; }
        if (state.live || !state.discharged) { return 0; }
        if (state.meterV !== 500) { return 1; }
        if (!(state.tests.open && state.tests.short)) { return 2; }
        if (!(state.conn.L && state.conn.E)) { return 3; }
        return 4;
      }
      function crankable() {
        return !state.live && state.discharged && state.meterV === 500 &&
          state.tests.open && state.tests.short && state.conn.L && state.conn.E && !state.stable;
      }
      function guideText(step) {
        var obj = MG_OBJECTS[state.object];
        if (step === 0) {
          return '第 1 步：先<b>停电、验电</b>，再对被试设备<b>充分放电</b>。设备当前状态：' +
            (state.live ? '<b>带电（严禁摇测！）</b>' : (state.discharged ? '已断电并放电' : '<b>已断电但未放电</b>')) + '。';
        }
        if (step === 1) {
          return '第 2 步：选表——低压设备/线路用 <b>500V</b> 兆欧表（1000V/2500V 用于高压设备）。当前：' +
            (state.meterV ? state.meterV + 'V' : '未选') + '。';
        }
        if (step === 2) {
          return '第 3 步：使用前做<b>开路试验</b>（指针指 ∞）和<b>短路试验</b>（指针指 0），确认兆欧表完好。';
        }
        if (step === 3) {
          return '第 4 步：接线——<b>L</b> 接被测线路导体、<b>E</b> 接设备外壳/接地、<b>G</b> 接电缆屏蔽层（消除表面泄漏电流）。';
        }
        if (step === 4) {
          return '第 5 步：以约 <b>120r/min</b> 摇动摇柄并保持，摇测约 <b>1min</b> 后读数（本演示加速计时：约 5 秒）。被试对象：' + obj.label + '。';
        }
        if (step === 5) {
          return '第 6 步：读数 <b>' + valText(state.reading) + ' MΩ</b>，判定：' +
            (state.reading >= 0.5 ? '<b>合格</b>（≥0.5MΩ）' : '<b>不合格</b>（＜0.5MΩ）') +
            '。低压设备/线路绝缘电阻 ≥0.5MΩ 为合格（500V 兆欧表）。';
        }
        return '第 7 步：测后先对被试设备<b>放电</b>，再拆线。' +
          (state.afterDischarged ? '<b>已完成放电，操作全部结束。</b>' : '点击“测后放电并拆线”。');
      }

      function render() {
        var step = currentStep();
        refs.guide.innerHTML = guideText(step);
        // 步骤条
        var chips = refs.wizard.querySelectorAll('[data-wstep]');
        for (var i = 0; i < chips.length; i++) {
          var idx = parseInt(chips[i].getAttribute('data-wstep'), 10);
          chips[i].classList.toggle('is-done', idx < step);
          if (idx === step) { chips[i].setAttribute('aria-current', 'step'); }
          else { chips[i].removeAttribute('aria-current'); }
        }
        // 数值
        refs.rpm.textContent = String(Math.round(state.rpm));
        var simSec = Math.min(60, Math.floor(state.sim));
        refs.time.textContent = (simSec < 10 ? '0' : '') + simSec + ' / 60';
        var readText = '—';
        if (state.stable) {
          readText = valText(state.reading) + ' MΩ';
        } else if (state.sim > 0) {
          readText = valText(state.preview) + ' MΩ…';
        } else if (state.testText) {
          readText = state.testText;
        }
        refs.reading.textContent = readText;
        refs.svgReading.textContent = readText;
        // 指针
        var angle = -58;
        if (state.stable) { angle = mgAngle(state.reading); }
        else if (state.testAngle !== null) { angle = state.testAngle; }
        else if (state.sim > 0) { angle = mgAngle(state.preview); }
        if (state.rpm >= 118 && !state.stable && state.sim > 0) { angle += (Math.random() - 0.5) * 2.4; }
        refs.pointer.setAttribute('transform', 'rotate(' + angle.toFixed(1) + ' 170 185)');
        refs.crankArm.setAttribute('transform', 'rotate(' + (state.crankAngle % 360).toFixed(1) + ' 282 246)');
        // 判定
        if (state.stable) {
          if (state.reading >= 0.5) {
            refs.verdict.className = 'dg-badge is-ok';
            refs.verdict.textContent = '合格';
          } else {
            refs.verdict.className = 'dg-badge is-danger';
            refs.verdict.textContent = '不合格';
          }
        } else {
          refs.verdict.className = 'dg-badge is-muted';
          refs.verdict.textContent = '待测';
        }
        refs.progress.style.width = Math.min(100, state.sim / 60 * 100) + '%';
        // 试验徽标
        refs.openBadge.className = 'dg-badge ' + (state.tests.open ? 'is-ok' : 'is-muted');
        refs.openBadge.textContent = state.tests.open ? '开路：∞ 正常' : '开路：未试验';
        refs.shortBadge.className = 'dg-badge ' + (state.tests.short ? 'is-ok' : 'is-muted');
        refs.shortBadge.textContent = state.tests.short ? '短路：0 正常' : '短路：未试验';
        // 按钮状态
        refs.liveToggle.textContent = state.live ? '设备状态：带电（点击停电）' : '设备状态：已断电';
        refs.liveToggle.classList.toggle('is-danger', state.live);
        refs.liveToggle.setAttribute('aria-pressed', String(state.live));
        refs.discharge.disabled = state.live || state.discharged;
        refs.auto.setAttribute('aria-pressed', String(state.auto));
        refs.crank.setAttribute('aria-pressed', String(state.holding));
        refs.play.setAttribute('aria-pressed', String(state.paused));
        refs.play.textContent = state.paused ? '继续动画' : '暂停动画';
        refs.dischargeAfter.disabled = !state.stable;
        refs.svgMeter.textContent = '兆欧表 · ' + (state.meterV ? state.meterV + 'V' : '未选档');
        refs.svgObject.textContent = '被测对象：' + MG_OBJECTS[state.object].label;
        for (var mi = 0; mi < refs.meters.length; mi++) {
          refs.meters[mi].setAttribute('aria-pressed', String(parseInt(refs.meters[mi].getAttribute('data-meter'), 10) === state.meterV));
        }
        for (var ci = 0; ci < refs.conns.length; ci++) {
          var ck = refs.conns[ci].getAttribute('data-conn');
          refs.conns[ci].setAttribute('aria-pressed', String(!!state.conn[ck]));
        }
        for (var oi2 = 0; oi2 < refs.objects.length; oi2++) {
          refs.objects[oi2].setAttribute('aria-pressed', String(refs.objects[oi2].getAttribute('data-object') === state.object));
        }
        for (var ti = 0; ti < refs.terms.length; ti++) {
          var tk = refs.terms[ti].getAttribute('data-term');
          refs.terms[ti].classList.toggle('is-on', !!state.conn[tk]);
        }
        for (var wj = 0; wj < refs.wires.length; wj++) {
          var wk = refs.wires[wj].getAttribute('data-wire');
          refs.wires[wj].classList.toggle('is-on', !!state.conn[wk]);
        }
        refs.liveBolt.style.display = state.live ? '' : 'none';
        refs.cond.classList.toggle('is-live', state.live);
        var leaking = (state.auto || state.holding) && crankable() && state.sim > 0;
        refs.leak.classList.toggle('is-on', leaking);
      }

      function stopLoop() {
        if (state.raf) { cancelAnimationFrame(state.raf); state.raf = 0; }
      }
      function startLoop() {
        if (state.raf || state.reduce) { return; }
        state.last = 0;
        function loop(now) {
          state.raf = 0;
          if (state.paused || state.reduce) { return; }
          if (!state.last) { state.last = now; }
          var dt = Math.min(80, now - state.last);
          state.last = now;
          var want = (state.auto || state.holding) && crankable();
          var target = want ? 120 : 0;
          state.rpm += (target - state.rpm) * Math.min(1, dt / 300);
          if (state.rpm < 0.4 && target === 0) { state.rpm = 0; }
          state.crankAngle = (state.crankAngle + state.rpm / 60 * 360 * dt / 1000);
          if (want && state.rpm >= 118) {
            state.sim = Math.min(60, state.sim + dt / 1000 * 12);
            state.preview = MG_OBJECTS[state.object].value * (0.65 + 0.35 * (state.sim / 60));
            if (state.sim >= 60) { finishMeasurement(); }
          }
          render();
          if (!state.paused && !state.reduce) { state.raf = requestAnimationFrame(loop); }
        }
        state.raf = requestAnimationFrame(loop);
      }

      function startCrank() {
        if (state.stable) {
          feedback('is-ok', '已完成 1min 摇测读数，请先执行“测后放电并拆线”。');
          return false;
        }
        if (state.live) {
          feedback('is-danger', '<b>兆欧表严禁带电测量！</b>设备仍带电，摇测会损坏仪表并危及人身安全。必须先停电、验电、放电。');
          return false;
        }
        if (!state.discharged) {
          feedback('is-danger', '还没对被试设备<b>放电</b>：测前必须充分放电，否则残余电荷会损坏兆欧表。');
          return false;
        }
        if (state.meterV !== 500) {
          feedback('is-warn', '还没选表：低压设备应选 <b>500V</b> 兆欧表。');
          return false;
        }
        if (!(state.tests.open && state.tests.short)) {
          feedback('is-warn', '使用前必须先做<b>开路试验</b>（指 ∞）和<b>短路试验</b>（指 0），确认表计完好。');
          return false;
        }
        if (!(state.conn.L && state.conn.E)) {
          feedback('is-warn', '接线不完整：至少把 <b>L</b> 接被测导体、<b>E</b> 接外壳/地。');
          return false;
        }
        if (state.testText) { state.testText = ''; state.testAngle = null; }
        return true;
      }

      function finishMeasurement() {
        state.stable = true;
        state.reading = MG_OBJECTS[state.object].value;
        state.auto = false;
        state.holding = false;
        state.testText = '';
        state.testAngle = null;
        if (state.reading >= 0.5) {
          feedback('is-ok', '摇测 1min 读数 <b>' + valText(state.reading) + ' MΩ</b>，判定 <b>合格</b>（低压设备/线路 ≥0.5MΩ）。接下来请测后放电。');
        } else {
          feedback('is-danger', '摇测 1min 读数 <b>' + valText(state.reading) + ' MΩ</b>，判定 <b>不合格</b>（＜0.5MΩ）。绝缘受潮或击穿，应检修/干燥处理后再测。');
        }
        render();
      }

      function toggleLive() {
        if (state.stable) { feedback('is-warn', '测后必须先放电再改变设备状态。'); return; }
        state.live = !state.live;
        state.discharged = false;
        state.auto = false;
        state.holding = false;
        state.rpm = 0;
        state.sim = 0;
        state.preview = 0;
        state.testText = '';
        state.testAngle = null;
        if (state.live) {
          feedback('is-warn', '设备已恢复带电状态。兆欧表<b>严禁带电测量</b>，请先停电、验电并放电。');
        } else {
          feedback('', '');
        }
        render();
      }
      function doDischarge() {
        if (state.live) { feedback('is-danger', '设备仍带电，不能直接放电！必须先停电、验电。'); return; }
        state.discharged = true;
        feedback('is-ok', '已断电并充分放电。可以选表、做试验、接线。');
        render();
      }
      function setMeter(v) {
        if (state.stable) { feedback('is-warn', '测后必须先放电再更换表计/档位。'); return; }
        if (state.live) { feedback('is-danger', '设备带电时不得操作兆欧表！先停电验电。'); return; }
        state.meterV = v;
        state.tests.open = false;
        state.tests.short = false;
        state.testText = '';
        state.testAngle = null;
        if (v === 500) {
          feedback('is-ok', '已选 500V 兆欧表，适合低压设备/线路绝缘测量。');
        } else {
          feedback('is-warn', '<b>选表不当：</b>低压设备/线路应选 <b>500V</b> 兆欧表；' + v + 'V 用于高压设备，测低压绝缘可能造成误判或损坏绝缘。');
        }
        render();
      }
      function doTest(kind) {
        if (state.live) { feedback('is-danger', '设备带电，严禁测量！先停电、验电、放电。'); return; }
        if (!state.discharged) { feedback('is-danger', '先对被试设备放电，再做开路/短路试验。'); return; }
        if (state.meterV !== 500) { feedback('is-warn', '先选择 500V 兆欧表，再做开路/短路试验。'); return; }
        state.tests[kind] = true;
        if (kind === 'open') {
          state.testText = '∞';
          state.testAngle = 58;
          feedback('is-ok', '开路试验：指针指 <b>∞</b>，说明表内电源与测量回路正常。');
        } else {
          state.testText = '0';
          state.testAngle = -58;
          feedback('is-ok', '短路试验：指针指 <b>0</b>，说明表计能正常偏转（注意：短路试验时间要短，防止损坏表计）。');
        }
        if (state.tests.open && state.tests.short) {
          feedback('is-ok', '开路试验指 ∞、短路试验指 0，兆欧表完好，可以接线摇测。');
        }
        render();
      }
      function setConn(kind, on) {
        if (state.stable) { feedback('is-warn', '测后必须先放电，再拆线/换线。'); return; }
        if (state.live) { feedback('is-danger', '设备带电时严禁接线！先停电、验电、放电。'); return; }
        if (!(state.tests.open && state.tests.short)) {
          feedback('is-warn', '请先完成“断电放电 → 选 500V 表 → 开路/短路试验”，再接线。');
          return;
        }
        state.conn[kind] = !!on;
        if (kind === 'L' && !on) { state.testText = ''; state.testAngle = null; }
        feedback('', '');
        render();
      }

      // 事件绑定
      refs.liveToggle.addEventListener('click', toggleLive);
      refs.discharge.addEventListener('click', doDischarge);
      for (var mi2 = 0; mi2 < refs.meters.length; mi2++) {
        (function (b) {
          b.addEventListener('click', function () { setMeter(parseInt(b.getAttribute('data-meter'), 10)); });
        })(refs.meters[mi2]);
      }
      for (var ti2 = 0; ti2 < refs.tests.length; ti2++) {
        (function (b) {
          b.addEventListener('click', function () { doTest(b.getAttribute('data-test')); });
        })(refs.tests[ti2]);
      }
      for (var ci2 = 0; ci2 < refs.conns.length; ci2++) {
        (function (b) {
          b.addEventListener('click', function () {
            var k = b.getAttribute('data-conn');
            setConn(k, !state.conn[k]);
          });
        })(refs.conns[ci2]);
      }
      for (var oi3 = 0; oi3 < refs.objects.length; oi3++) {
        (function (b) {
          b.addEventListener('click', function () {
            if (state.stable) { feedback('is-warn', '测后先放电，再更换被测对象。'); return; }
            if (state.live) { feedback('is-danger', '设备带电时不得换被测对象！'); return; }
            state.object = b.getAttribute('data-object');
            state.sim = 0;
            state.preview = 0;
            state.stable = false;
            state.reading = null;
            state.testText = '';
            state.testAngle = null;
            state.auto = false;
            state.holding = false;
            feedback('', '');
            render();
          });
        })(refs.objects[oi3]);
      }
      refs.auto.addEventListener('click', function () {
        if (state.auto) {
          state.auto = false;
          render();
          return;
        }
        if (!startCrank()) { return; }
        if (state.reduce) {
          state.sim = 60;
          state.preview = MG_OBJECTS[state.object].value;
          state.rpm = 120;
          finishMeasurement();
          return;
        }
        state.auto = true;
        state.holding = false;
        feedback('', '摇测中：保持约 120r/min，1min 后读数（演示加速，约 5 秒）。');
        render();
      });
      refs.crank.addEventListener('pointerdown', function (e) {
        if (e && e.preventDefault) { e.preventDefault(); }
        if (!startCrank()) { return; }
        if (state.reduce) {
          state.sim = 60;
          state.preview = MG_OBJECTS[state.object].value;
          state.rpm = 120;
          finishMeasurement();
          return;
        }
        state.auto = false;
        state.holding = true;
        feedback('', '摇测中：按住摇柄保持约 120r/min（松开会停）。');
        render();
      });
      function endHold() {
        if (!state.holding) { return; }
        state.holding = false;
        if (!state.stable && state.sim > 0) {
          feedback('is-warn', '摇速不足会读数偏低；需保持约 120r/min 连续摇测 1min。');
        }
        render();
      }
      refs.crank.addEventListener('pointerup', endHold);
      refs.crank.addEventListener('pointercancel', endHold);
      refs.crank.addEventListener('pointerleave', function (e) {
        // 指针仍按着（如在按钮上持续按住）时不结束摇动，避免布局微动误触发
        if (e && e.buttons) { return; }
        endHold();
      });
      refs.crank.addEventListener('keydown', function (e) {
        if (e.key !== ' ' && e.key !== 'Enter' && e.key !== 'Spacebar') { return; }
        e.preventDefault();
        if (!startCrank()) { return; }
        if (state.reduce) { state.sim = 60; state.preview = MG_OBJECTS[state.object].value; finishMeasurement(); return; }
        state.auto = false;
        state.holding = true;
        render();
      });
      refs.crank.addEventListener('keyup', function (e) {
        if (e.key !== ' ' && e.key !== 'Enter' && e.key !== 'Spacebar') { return; }
        e.preventDefault();
        endHold();
      });
      refs.dischargeAfter.addEventListener('click', function () {
        if (!state.stable) { feedback('is-warn', '还没有完成 1min 摇测读数，暂时不需要放电。'); return; }
        if (state.afterDischarged) { return; }
        state.afterDischarged = true;
        state.conn = { L: false, E: false, G: false };
        state.auto = false;
        state.holding = false;
        feedback('is-ok', '测后放电并拆线完成：先对被试设备充分放电，再拆线，防止残余电荷伤人。操作全部结束。');
        render();
      });
      refs.play.addEventListener('click', function () {
        state.paused = !state.paused;
        if (state.paused) { stopLoop(); }
        else { startLoop(); }
        render();
      });
      refs.reset.addEventListener('click', function () {
        state.live = true;
        state.discharged = false;
        state.meterV = 0;
        state.tests = { open: false, short: false };
        state.conn = { L: false, E: false, G: false };
        state.object = 'dry';
        state.holding = false;
        state.auto = false;
        state.rpm = 0;
        state.sim = 0;
        state.preview = 0;
        state.stable = false;
        state.reading = null;
        state.afterDischarged = false;
        state.paused = false;
        state.crankAngle = 0;
        state.testText = '';
        state.testAngle = null;
        feedback('', '');
        steps.reset();
        startLoop();
        render();
      });

      var steps = attachSteps(root, [
        '第 1 步：停电 → 验电 → 对被测设备充分放电（兆欧表严禁带电测量）。',
        '第 2 步：低压设备/线路选 <b>500V</b> 兆欧表。',
        '第 3 步：使用前做开路试验（指针 ∞）和短路试验（指针 0）。',
        '第 4 步：接 L（线路）、E（接地）、G（屏蔽）。',
        '第 5 步：以约 120r/min 摇动摇柄，持续 1min。',
        '第 6 步：读取绝缘电阻，按 <b>≥0.5MΩ</b> 判定合格/不合格。',
        '第 7 步：测后对被试设备放电，再拆线。'
      ], function (i) {
        if (i === 0) {
          state.live = false;
          state.discharged = true;
        } else if (i === 1) {
          state.meterV = 500;
        } else if (i === 2) {
          state.tests.open = true;
          state.tests.short = true;
          state.testText = '∞';
          state.testAngle = 58;
        } else if (i === 3) {
          state.conn = { L: true, E: true, G: true };
        } else if (i === 4) {
          state.sim = 60;
          state.preview = MG_OBJECTS[state.object].value;
          state.rpm = 120;
          state.stable = true;
          state.reading = MG_OBJECTS[state.object].value;
          state.testText = '';
          state.testAngle = null;
        } else if (i === 5) {
          state.afterDischarged = false;
        } else if (i === 6) {
          state.afterDischarged = true;
          state.conn = { L: false, E: false, G: false };
        }
        render();
      });

      m.addCleanup(watchReduce(function (r) {
        state.reduce = r;
        steps.setReduce(r);
        refs.play.hidden = r;
        if (r) { stopLoop(); }
        else { startLoop(); }
        render();
      }));
      m.addCleanup(stopLoop);

      // 初始化
      refs.play.hidden = state.reduce;
      steps.setReduce(state.reduce);
      startLoop();
      render();

      return m.cleanup;
    }
  });

  /* ============================== 3) wire-colors 导线颜色识别 ============================== */

  var WC_WIRES = [
    { key: 'yellow', name: '黄色导线', tag: 'L1', tagName: 'L1 相线', color: '#F5C518' },
    { key: 'green', name: '绿色导线', tag: 'L2', tagName: 'L2 相线', color: '#16A34A' },
    { key: 'red', name: '红色导线', tag: 'L3', tagName: 'L3 相线', color: '#DC2626' },
    { key: 'blue', name: '淡蓝色导线', tag: 'N', tagName: 'N 零线', color: '#60A5FA' },
    { key: 'pe', name: '黄绿双色导线', tag: 'PE', tagName: 'PE 保护接地', color: '#16A34A' }
  ];

  var WC_TAGS = [
    { tag: 'L1', sub: '相线' }, { tag: 'L2', sub: '相线' }, { tag: 'L3', sub: '相线' },
    { tag: 'N', sub: '零线' }, { tag: 'PE', sub: '保护接地' }
  ];

  var WC_SOCKET = {
    left: { want: 'blue', label: '左孔' },
    right: { want: 'red', label: '右孔' },
    top: { want: 'pe', label: '上孔（接地孔）' }
  };

  var WC_PALETTE = [
    { key: 'red', label: '红色导线（相线）', swatch: '#DC2626' },
    { key: 'blue', label: '淡蓝色导线（零线）', swatch: '#60A5FA' },
    { key: 'pe', label: '黄绿双色导线（PE）', swatch: 'repeating-linear-gradient(45deg,#F5C518 0 5px,#16A34A 5px 10px)' }
  ];

  var WC_UID = 0;

  function wcCss() {
    var s = '.dg-demo-wire-colors';
    return [
      s + ' .dg-wc-wires{display:grid;gap:8px}',
      s + ' .dg-wc-wire{display:flex;align-items:center;gap:10px;width:100%;min-height:58px;padding:6px 12px;border-radius:12px;border:2px solid var(--border,#DCE3EE);background:var(--card,#FFFFFF);cursor:pointer;font:inherit;text-align:left;transition:border-color .2s,background .2s}',
      s + ' .dg-wc-wire:hover{border-color:var(--accent,#2563EB)}',
      s + ' .dg-wc-wire:focus-visible{outline:3px solid var(--accent,#2563EB);outline-offset:2px}',
      s + ' .dg-wc-wire[aria-pressed="true"]{border-color:var(--accent,#2563EB);background:var(--accent-soft,#E3ECFD)}',
      s + ' .dg-wc-wire.is-matched{border-color:var(--ok,#15803D);background:var(--ok-soft,#E2F4E8);cursor:default}',
      s + ' .dg-wc-wire svg{width:104px;height:36px;flex:0 0 auto;display:block}',
      s + ' .dg-wc-wire .dg-wc-wname{font-size:13.5px;font-weight:600;color:var(--text,#0F172A)}',
      s + ' .dg-wc-wire.is-matched .dg-wc-wname{color:var(--ok-ink,#166534)}',
      s + ' .dg-wc-tags{display:grid;grid-template-columns:repeat(auto-fit,minmax(92px,1fr));gap:8px}',
      s + ' .dg-wc-tag{min-height:54px;padding:6px 8px;border-radius:12px;border:1px solid var(--border,#DCE3EE);background:var(--card,#FFFFFF);color:var(--text,#0F172A);font:inherit;font-size:16px;font-weight:700;line-height:1.2;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;transition:border-color .2s,background .2s}',
      s + ' .dg-wc-tag .sm{font-size:11.5px;font-weight:400;color:var(--text-dim,#51607A)}',
      s + ' .dg-wc-tag:hover{border-color:var(--accent,#2563EB)}',
      s + ' .dg-wc-tag:focus-visible{outline:3px solid var(--accent,#2563EB);outline-offset:2px}',
      s + ' .dg-wc-tag:disabled{opacity:.9;cursor:default}',
      s + ' .dg-wc-tag.is-done{background:var(--ok-soft,#E2F4E8);border-color:var(--ok,#15803D);color:var(--ok-ink,#166534)}',
      s + ' .dg-wc-stripes{animation:dgwc-stripe .9s linear infinite}',
      s + '@keyframes dgwc-stripe{to{transform:translateX(12px)}}',
      s + ' .is-paused .dg-wc-stripes{animation-play-state:paused}',
      s + ' .dg-wc-socketwrap{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start}',
      s + ' .dg-wc-socketwrap .dg-wc-socket-svg{flex:0 0 auto;width:170px;max-width:100%}',
      s + ' .dg-wc-socketwrap svg{display:block;width:100%;height:auto}',
      s + ' .dg-wc-plate{fill:var(--card-2,#F8FAFD);stroke:var(--border,#DCE3EE);stroke-width:2}',
      s + ' .dg-wc-plate-label{font-size:12px;fill:var(--text-dim,#51607A)}',
      s + ' .dg-wc-sockpanel{flex:1 1 220px;min-width:0}',
      s + ' .dg-wc-palette{display:flex;flex-wrap:wrap;gap:8px}',
      s + ' .dg-wc-pal{min-height:44px;padding:6px 12px;border-radius:10px;border:1px solid var(--border,#DCE3EE);background:var(--card,#FFFFFF);color:var(--text,#0F172A);font:inherit;font-size:13px;line-height:1.25;cursor:pointer;display:inline-flex;align-items:center;gap:8px;transition:border-color .2s,background .2s}',
      s + ' .dg-wc-pal[aria-pressed="true"]{border-color:var(--accent,#2563EB);background:var(--accent-soft,#E3ECFD);font-weight:600}',
      s + ' .dg-wc-pal:focus-visible{outline:3px solid var(--accent,#2563EB);outline-offset:2px}',
      s + ' .dg-wc-swatch{width:28px;height:14px;border-radius:7px;flex:0 0 auto;border:1px solid rgba(15,23,42,.25)}',
      s + ' .dg-wc-hole-btn{min-height:44px;padding:6px 12px;border-radius:10px;border:1px dashed var(--border,#DCE3EE);background:var(--card,#FFFFFF);color:var(--text,#0F172A);font:inherit;font-size:13px;line-height:1.25;cursor:pointer;display:inline-flex;align-items:center;gap:6px}',
      s + ' .dg-wc-hole-btn:focus-visible{outline:3px solid var(--accent,#2563EB);outline-offset:2px}',
      s + ' .dg-wc-hole-btn.is-set{border-style:solid;border-color:var(--ok,#15803D);background:var(--ok-soft,#E2F4E8);color:var(--ok-ink,#166534);font-weight:600}',
      s + ' .dg-wc-shake{animation:dgwc-shake .4s}',
      s + '@keyframes dgwc-shake{0%,100%{transform:translateX(0)}20%{transform:translateX(-5px)}40%{transform:translateX(5px)}60%{transform:translateX(-4px)}80%{transform:translateX(3px)}}',
      s + ' .dg-wc-dot{width:10px;height:10px;border-radius:999px;display:inline-block;flex:0 0 auto}',
      reducedCss(s)
    ].join('\n');
  }

  function wcWireSvg(key) {
    if (key !== 'pe') {
      var c = '#F5C518';
      for (var i = 0; i < WC_WIRES.length; i++) { if (WC_WIRES[i].key === key) { c = WC_WIRES[i].color; } }
      return '<svg viewBox="0 0 140 48" aria-hidden="true">' +
        '<rect x="6" y="17" width="128" height="14" rx="7" fill="' + c + '"/>' +
        '<rect x="10" y="20" width="120" height="3" rx="1.5" fill="rgba(255,255,255,.55)"/>' +
        '</svg>';
    }
    WC_UID++;
    var cid = 'dgwc-clip-' + WC_UID;
    var stripes = '';
    for (var x = 2; x <= 140; x += 12) {
      stripes += '<rect x="' + x + '" y="15" width="6" height="18" fill="#16A34A"/>';
    }
    return '<svg viewBox="0 0 140 48" aria-hidden="true">' +
      '<defs><clipPath id="' + cid + '"><rect x="6" y="17" width="128" height="14" rx="7"/></clipPath></defs>' +
      '<rect x="6" y="17" width="128" height="14" rx="7" fill="#F5C518"/>' +
      '<g clip-path="url(#' + cid + ')"><g class="dg-wc-stripes">' + stripes + '</g></g>' +
      '<rect x="10" y="20" width="120" height="3" rx="1.5" fill="rgba(255,255,255,.35)"/>' +
      '</svg>';
  }

  function wcSocketSvg(assign) {
    var fill = { left: 'var(--text-dim,#51607A)', right: 'var(--text-dim,#51607A)', top: 'var(--text-dim,#51607A)' };
    if (assign.left === 'blue') { fill.left = '#60A5FA'; }
    if (assign.right === 'red') { fill.right = '#DC2626'; }
    if (assign.top === 'pe') { fill.top = '#16A34A'; }
    return '<svg viewBox="0 0 200 172" role="img" aria-label="三孔插座接线示意">' +
      '<rect x="14" y="8" width="172" height="150" rx="18" class="dg-wc-plate"/>' +
      '<circle cx="100" cy="46" r="12" fill="' + fill.top + '"/>' +
      '<rect x="64" y="76" width="20" height="38" rx="10" fill="' + fill.left + '"/>' +
      '<rect x="116" y="76" width="20" height="38" rx="10" fill="' + fill.right + '"/>' +
      '<text x="100" y="146" text-anchor="middle" class="dg-wc-plate-label">面对插座</text>' +
      '</svg>';
  }

  registerDemo('wire-colors', {
    title: '导线颜色识别',
    mount: function (el) {
      var m = beginMount(el, 'wire-colors');
      var root = m.root;
      root.innerHTML = '<style>' + baseCss('.dg-demo-wire-colors') + '\n' + wcCss() + '</style>' +
        '<div class="dg-grid2">' +
        '<div class="dg-card2"><div class="dg-label">第一步：看颜色，点一根导线，再点对应标号</div>' +
        '<div class="dg-wc-wires" data-wires></div></div>' +
        '<div class="dg-card2"><div class="dg-label">第二步：点对应标号完成匹配（答对 +20，答错 −5）</div>' +
        '<div class="dg-wc-tags" data-tags></div>' +
        '<div class="dg-metrics">' +
        '<div class="dg-metric"><div class="k">得分</div><div class="v" data-m="score">0</div></div>' +
        '<div class="dg-metric"><div class="k">正确</div><div class="v" data-m="correct">0</div></div>' +
        '<div class="dg-metric"><div class="k">错误</div><div class="v" data-m="wrong">0</div></div>' +
        '</div>' +
        '<div class="dg-note" data-result role="status"></div>' +
        '<div class="dg-row dg-mt">' +
        '<button type="button" class="dg-btn" data-play aria-pressed="false">暂停动画</button>' +
        '<button type="button" class="dg-btn is-ghost" data-restart>重玩</button>' +
        '</div></div>' +
        '</div>' +
        '<div class="dg-card2 dg-mt"><div class="dg-label">第三步：插座接线练习（面对插座：左零右火上接地）</div>' +
        '<div class="dg-wc-socketwrap">' +
        '<div class="dg-wc-socket-svg" data-socket></div>' +
        '<div class="dg-wc-sockpanel">' +
        '<div class="dg-row dg-wc-palette" data-palette></div>' +
        '<div class="dg-row dg-mt" data-holes></div>' +
        '<div class="dg-note" data-sock-result role="status"></div>' +
        '<div class="dg-hint dg-mt">先点选一根导线，再点插座的对应孔；接错会提示并扣分。</div>' +
        '</div></div></div>' +
        '<div class="dg-steps" data-steps><div data-step-text></div>' +
        '<div class="dg-row dg-mt"><button type="button" class="dg-btn" data-step-next>下一步</button>' +
        '<button type="button" class="dg-btn is-ghost" data-step-reset>从头开始</button></div></div>';

      var refs = {
        wires: root.querySelector('[data-wires]'),
        tags: root.querySelector('[data-tags]'),
        score: root.querySelector('[data-m="score"]'),
        correct: root.querySelector('[data-m="correct"]'),
        wrong: root.querySelector('[data-m="wrong"]'),
        result: root.querySelector('[data-result]'),
        socket: root.querySelector('[data-socket]'),
        palette: root.querySelector('[data-palette]'),
        holes: root.querySelector('[data-holes]'),
        sockResult: root.querySelector('[data-sock-result]'),
        play: root.querySelector('[data-play]'),
        restart: root.querySelector('[data-restart]')
      };

      var state = {
        selected: null,
        matched: { yellow: false, green: false, red: false, blue: false, pe: false },
        tagUsed: { L1: false, L2: false, L3: false, N: false, PE: false },
        score: 0, correct: 0, wrong: 0,
        pal: null,
        assign: { left: null, right: null, top: null },
        socketDone: false,
        paused: false, reduce: false
      };
      var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
      state.reduce = !!(mq && mq.matches);
      var shakeTimer = 0;

      function renderWires() {
        var html = '';
        for (var i = 0; i < WC_WIRES.length; i++) {
          var w = WC_WIRES[i];
          var matched = state.matched[w.key];
          html += '<button type="button" class="dg-wc-wire' + (matched ? ' is-matched' : '') + '" data-wire="' + w.key + '" aria-pressed="' + (state.selected === w.key) + '">' +
            wcWireSvg(w.key) +
            '<span class="dg-wc-wname">' + (matched ? '✓ ' + w.tag + ' ' + w.tagName.replace(w.tag + ' ', '') : w.name) + '</span>' +
            '</button>';
        }
        refs.wires.innerHTML = html;
      }
      function renderTags() {
        var html = '';
        for (var i = 0; i < WC_TAGS.length; i++) {
          var t = WC_TAGS[i];
          html += '<button type="button" class="dg-wc-tag' + (state.tagUsed[t.tag] ? ' is-done' : '') + '" data-tag="' + t.tag + '"' +
            (state.tagUsed[t.tag] ? ' disabled' : '') + '>' + t.tag + '<span class="sm">' + t.sub + '</span></button>';
        }
        refs.tags.innerHTML = html;
      }
      function renderPalette() {
        var html = '';
        for (var i = 0; i < WC_PALETTE.length; i++) {
          var p = WC_PALETTE[i];
          html += '<button type="button" class="dg-wc-pal" data-pal="' + p.key + '" aria-pressed="' + (state.pal === p.key) + '">' +
            '<span class="dg-wc-swatch" style="background:' + p.swatch + '"></span>' + p.label + '</button>';
        }
        refs.palette.innerHTML = html;
      }
      function renderHoles() {
        var html = '';
        var order = ['left', 'right', 'top'];
        var colorOf = { red: '#DC2626', blue: '#60A5FA', pe: '#16A34A' };
        for (var i = 0; i < order.length; i++) {
          var k = order[i];
          var a = state.assign[k];
          var name = a ? (a === 'red' ? '红色（相线 L）' : a === 'blue' ? '淡蓝（零线 N）' : '黄绿（PE）') : '未接';
          html += '<button type="button" class="dg-wc-hole-btn' + (a ? ' is-set' : '') + '" data-hole="' + k + '">' +
            '<span class="dg-wc-dot" style="background:' + (a ? colorOf[a] : 'transparent') + ';border:1px solid var(--border,#DCE3EE)"></span>' +
            WC_SOCKET[k].label + '：' + name + '</button>';
        }
        refs.holes.innerHTML = html;
      }
      function renderSocket() {
        refs.socket.innerHTML = wcSocketSvg(state.assign);
        if (state.socketDone) {
          refs.sockResult.className = 'dg-note is-ok';
          refs.sockResult.innerHTML = '<b>接线正确！</b>面对插座：左孔接零线（N，淡蓝色）、右孔接相线（L，红色）、上孔接地（PE，黄绿双色）。“左零右火上接地”，PE 黄绿双色线只能作保护接地。';
        } else {
          refs.sockResult.className = 'dg-note';
          refs.sockResult.innerHTML = '口诀：<b>左零右火上接地</b>。黄绿双色线只能作 PE，严禁当相线或零线用。';
        }
      }
      function renderMetrics() {
        refs.score.textContent = String(state.score);
        refs.correct.textContent = String(state.correct);
        refs.wrong.textContent = String(state.wrong);
      }
      function note(cls, html) {
        refs.result.className = 'dg-note' + (cls ? ' ' + cls : '');
        refs.result.innerHTML = html;
      }
      function allMatched() {
        for (var k in state.matched) {
          if (Object.prototype.hasOwnProperty.call(state.matched, k) && !state.matched[k]) { return false; }
        }
        return true;
      }
      function renderAll() {
        renderWires();
        renderTags();
        renderPalette();
        renderHoles();
        renderSocket();
        renderMetrics();
        refs.play.setAttribute('aria-pressed', String(state.paused));
        refs.play.textContent = state.paused ? '继续动画' : '暂停动画';
      }

      function shake(node) {
        if (!node) { return; }
        node.classList.remove('dg-wc-shake');
        // 强制重排以重启动画
        void node.offsetWidth;
        node.classList.add('dg-wc-shake');
        if (shakeTimer) { clearTimeout(shakeTimer); }
        shakeTimer = setTimeout(function () { node.classList.remove('dg-wc-shake'); }, 420);
      }

      function pickWire(key) {
        if (state.matched[key]) { return; }
        state.selected = state.selected === key ? null : key;
        renderWires();
        if (state.selected) {
          var w = null;
          for (var i = 0; i < WC_WIRES.length; i++) { if (WC_WIRES[i].key === state.selected) { w = WC_WIRES[i]; } }
          if (w) { note('', '已选中<b>' + w.name + '</b>，请点击它对应的标号。'); }
        }
      }

      function matchTag(tag) {
        if (!state.selected) {
          note('is-warn', '先点选一根导线，再点对应标号。');
          return;
        }
        if (state.tagUsed[tag]) { return; }
        var w = null;
        for (var i = 0; i < WC_WIRES.length; i++) { if (WC_WIRES[i].key === state.selected) { w = WC_WIRES[i]; } }
        if (!w) { return; }
        if (w.tag === tag) {
          state.matched[w.key] = true;
          state.tagUsed[tag] = true;
          state.correct++;
          state.score += 20;
          state.selected = null;
          var extra = '';
          if (w.key === 'pe') { extra = ' <b>黄绿双色线只能作 PE（保护接地）；严禁当相线或零线用。</b>'; }
          if (w.key === 'blue') { extra = ' 零线（N）用淡蓝色，中性线不接地（TN-S 系统中 N 与 PE 分开）。'; }
          note('is-ok', '✓ 正确：<b>' + w.name + ' = ' + w.tagName + '</b>。' + extra);
          renderAll();
          if (allMatched()) {
            note('is-ok', '✓ 全部匹配正确！得分 <b>' + state.score + '</b>。颜色标准：L1 黄、L2 绿、L3 红、N 淡蓝、PE 黄绿双色；黄绿双色线只能作 PE。继续完成插座接线练习。');
          }
          return;
        }
        state.wrong++;
        state.score = Math.max(0, state.score - 5);
        var hint;
        if (tag === 'PE') {
          hint = '黄绿双色线只能作 <b>PE（保护接地）</b>，不能给其他导线标号。';
        } else if (w.key === 'pe') {
          hint = '黄绿双色线只能作 <b>PE</b>，不能当作 ' + tag + ' 使用！';
        } else {
          hint = '再想想：L1 黄、L2 绿、L3 红、N 淡蓝、PE 黄绿双色。';
        }
        note('is-warn', '✗ 不对。' + hint);
        var card = refs.wires.querySelector('[data-wire="' + state.selected + '"]');
        shake(card);
        renderMetrics();
      }

      function palSelect(key) {
        state.pal = state.pal === key ? null : key;
        renderPalette();
      }
      function assignHole(hole) {
        if (state.socketDone) { return; }
        if (!state.pal) {
          refs.sockResult.className = 'dg-note is-warn';
          refs.sockResult.innerHTML = '先在上方点选一根导线，再点这个孔。';
          shake(refs.holes.querySelector('[data-hole="' + hole + '"]'));
          return;
        }
        var wire = state.pal;
        var want = WC_SOCKET[hole].want;
        var label = WC_SOCKET[hole].label;
        if (state.assign[hole] === want) { return; }
        if (wire !== want) {
          state.wrong++;
          state.score = Math.max(0, state.score - 5);
          var msg;
          if (wire === 'pe') {
            msg = '黄绿双色线<b>只能作 PE（保护接地）</b>，严禁接相线或零线！';
          } else if (hole === 'top') {
            msg = '上孔是<b>接地孔</b>，只能接 PE 黄绿双色线。';
          } else if (hole === 'left') {
            msg = '面对插座<b>左孔接零线（N，淡蓝色）</b>，不是相线。口诀：左零右火。';
          } else {
            msg = '面对插座<b>右孔接相线（L，红色）</b>。口诀：左零右火。';
          }
          refs.sockResult.className = 'dg-note is-warn';
          refs.sockResult.innerHTML = '✗ ' + msg;
          shake(refs.holes.querySelector('[data-hole="' + hole + '"]'));
          renderMetrics();
          return;
        }
        state.assign[hole] = wire;
        state.score += 10;
        state.correct++;
        var okMsg = hole === 'left' ? '✓ 左孔接零线（N，淡蓝色），正确。'
          : hole === 'right' ? '✓ 右孔接相线（L，红色），正确。'
            : '✓ 上孔接地，接 PE 黄绿双色线，正确。';
        refs.sockResult.className = 'dg-note is-ok';
        refs.sockResult.innerHTML = okMsg;
        renderHoles();
        renderSocket();
        renderMetrics();
        var done = !!(state.assign.left && state.assign.right && state.assign.top);
        if (done) {
          state.socketDone = true;
          state.score += 20;
          renderSocket();
          renderMetrics();
          refs.sockResult.className = 'dg-note is-ok';
          refs.sockResult.innerHTML = '<b>插座接线完成且正确！</b>面对插座：<b>左零（N，淡蓝）、右火（L，红）、上接地（PE，黄绿）</b>；PE 黄绿双色线只能作保护接地。';
        }
      }

      function restart() {
        state.selected = null;
        state.matched = { yellow: false, green: false, red: false, blue: false, pe: false };
        state.tagUsed = { L1: false, L2: false, L3: false, N: false, PE: false };
        state.score = 0;
        state.correct = 0;
        state.wrong = 0;
        state.pal = null;
        state.assign = { left: null, right: null, top: null };
        state.socketDone = false;
        state.paused = false;
        root.classList.remove('is-paused');
        if (shakeTimer) { clearTimeout(shakeTimer); shakeTimer = 0; }
        note('', '颜色标准（§7 条 9）：<b>L1 黄、L2 绿、L3 红、N 淡蓝、PE 黄绿双色</b>；黄绿双色线只能作 PE。先点导线，再点标号。');
        renderAll();
        steps.reset();
      }

      var steps = attachSteps(root, [
        '第 1 步：记住颜色标准——L1 黄、L2 绿、L3 红、N 淡蓝、PE 黄绿双色；<b>黄绿双色线只能作 PE</b>。',
        '第 2 步：先点选一根导线，再点对应标号；答对 +20 分、答错 −5 分。',
        '第 3 步：插座接线（面对插座）——<b>左零（N，淡蓝）、右火（L，红）、上接地（PE，黄绿）</b>。'
      ], function (i) {
        if (i === 1) {
          var key = null;
          for (var k = 0; k < WC_WIRES.length; k++) {
            if (!state.matched[WC_WIRES[k].key]) { key = WC_WIRES[k].key; break; }
          }
          if (key) { state.selected = key; renderWires(); }
        }
        if (i === 2) {
          if (!state.pal) { state.pal = 'blue'; renderPalette(); }
        }
      });

      refs.wires.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-wire]') : null;
        if (!b) { return; }
        pickWire(b.getAttribute('data-wire'));
      });
      refs.tags.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-tag]') : null;
        if (!b) { return; }
        matchTag(b.getAttribute('data-tag'));
      });
      refs.palette.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-pal]') : null;
        if (!b) { return; }
        palSelect(b.getAttribute('data-pal'));
      });
      refs.holes.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-hole]') : null;
        if (!b) { return; }
        assignHole(b.getAttribute('data-hole'));
      });
      refs.play.addEventListener('click', function () {
        state.paused = !state.paused;
        root.classList.toggle('is-paused', state.paused);
        refs.play.setAttribute('aria-pressed', String(state.paused));
        refs.play.textContent = state.paused ? '继续动画' : '暂停动画';
      });
      refs.restart.addEventListener('click', restart);

      m.addCleanup(watchReduce(function (r) {
        state.reduce = r;
        steps.setReduce(r);
        refs.play.hidden = r;
      }));
      m.addCleanup(function () { if (shakeTimer) { clearTimeout(shakeTimer); shakeTimer = 0; } });

      // 初始化
      refs.play.hidden = state.reduce;
      steps.setReduce(state.reduce);
      note('', '颜色标准（§7 条 9）：<b>L1 黄、L2 绿、L3 红、N 淡蓝、PE 黄绿双色</b>；黄绿双色线只能作 PE。先点导线，再点标号。');
      renderAll();

      return m.cleanup;
    }
  });

  /* ============================== 4) safety-signs 安全标志翻牌 ============================== */

  var SS_CATS = {
    prohibit: { name: '禁止标志', short: '禁止', color: '#DC2626', ink: '#0F172A', desc: '红色圆环 + 斜杠，白底黑图形' },
    warn: { name: '警告标志', short: '警告', color: '#F5C518', ink: '#0F172A', desc: '黄色正三角形，黑边框黑图形' },
    mandate: { name: '指令标志', short: '指令', color: '#2563EB', ink: '#FFFFFF', desc: '蓝色圆形，白色图形' },
    notice: { name: '提示标志', short: '提示', color: '#15803D', ink: '#FFFFFF', desc: '绿色方形，白色图形' }
  };

  var SS_SIGNS = [
    { id: 's01', cat: 'prohibit', icon: 'switch', name: '禁止合闸，有人工作', scene: '检修时挂在开关、隔离开关的操作手柄上，防止他人误合闸送电。' },
    { id: 's02', cat: 'prohibit', icon: 'climb', name: '禁止攀登，高压危险', scene: '挂在高压设备构架、杆塔上，禁止人员攀爬，防止触电坠落。' },
    { id: 's03', cat: 'prohibit', icon: 'smoke', name: '禁止吸烟', scene: '挂在油库、配电室等易燃易爆场所，防止明火引发火灾爆炸。' },
    { id: 's04', cat: 'warn', icon: 'bolt', name: '止步，高压危险', scene: '挂在高压设备围栏、通道口，提示前方有高压危险，不得靠近。' },
    { id: 's05', cat: 'warn', icon: 'shock', name: '当心触电', scene: '挂在配电箱、用电设备附近，提示存在触电危险。' },
    { id: 's06', cat: 'warn', icon: 'fire', name: '当心火灾', scene: '挂在易燃物附近、电气火灾风险处，提示注意防火。' },
    { id: 's07', cat: 'mandate', icon: 'helmet', name: '必须戴安全帽', scene: '进入施工现场、配电室等作业场所必须佩戴安全帽。' },
    { id: 's08', cat: 'mandate', icon: 'boot', name: '必须穿绝缘鞋', scene: '电气作业、带电作业场所必须穿绝缘鞋（绝缘靴）。' },
    { id: 's09', cat: 'mandate', icon: 'glove', name: '必须戴绝缘手套', scene: '倒闸操作、使用验电器等作业必须戴绝缘手套。' },
    { id: 's10', cat: 'notice', icon: 'work', name: '在此工作', scene: '挂在检修设备处，标明工作人员的工作地点。' },
    { id: 's11', cat: 'notice', icon: 'ground', name: '已接地', scene: '挂在已装设接地线的设备上，表示设备已接地、可以安全工作。' },
    { id: 's12', cat: 'notice', icon: 'ladder', name: '从此上下', scene: '挂在允许上下的通道、梯子处，提示安全的登高路径。' }
  ];

  function ssPictogram(kind, color) {
    var st = 'stroke="' + color + '" fill="none" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"';
    var fl = 'fill="' + color + '" stroke="none"';
    var inner;
    if (kind === 'switch') {
      inner = '<path d="M8 36 H40" ' + st + '/><path d="M14 36 L36 14" ' + st + '/>' +
        '<circle cx="14" cy="36" r="3.5" ' + fl + '/><path d="M34 36 h8" ' + st + '/>';
    } else if (kind === 'climb') {
      inner = '<path d="M17 6 V42 M31 6 V42" ' + st + '/><path d="M17 14 H31 M17 22 H31 M17 30 H31 M17 38 H31" ' + st + '/>';
    } else if (kind === 'smoke') {
      inner = '<rect x="12" y="28" width="22" height="7" rx="3.5" ' + st + '/><path d="M34 31 h4" ' + st + '/>' +
        '<path d="M20 24 c0 -4 6 -4 6 -8 M30 24 c0 -4 6 -4 6 -8" ' + st + '/>';
    } else if (kind === 'bolt') {
      inner = '<path d="M27 4 L13 28 h9 l-4 16 16 -24 h-9 z" ' + fl + '/>';
    } else if (kind === 'shock') {
      inner = '<path d="M30 4 L18 24 h7 l-3 13 12 -18 h-7 z" ' + fl + '/>' +
        '<path d="M10 38 v-8 h7 v-5 h7 v-5 h7 v18 h-7 v5 h-7 v-5 z" ' + st + '/>';
    } else if (kind === 'fire') {
      inner = '<path d="M24 5 c-3 8 -11 10 -9 19 c-3 -2 -4 4 0 7 c3 2 9 3 12 0 c6 -5 3 -11 1 -15 c-2 3 -4 2 -4 -3 z" ' + fl + '/>';
    } else if (kind === 'helmet') {
      inner = '<path d="M12 32 a12 12 0 0 1 24 0" ' + st + '/><path d="M7 32 H41" ' + st + '/><path d="M24 20 V10" ' + st + '/>';
    } else if (kind === 'boot') {
      inner = '<path d="M16 8 V30 H12 V38 H38 V30 c-8 0 -10 -6 -10 -12 V8 z" ' + st + '/>';
    } else if (kind === 'glove') {
      inner = '<path d="M14 40 V20 a4 4 0 0 1 8 0 v2 h2 v-6 a4 4 0 0 1 8 0 v6 h2 v-4 a4 4 0 0 1 8 0 v22 z" ' + st + '/>' +
        '<path d="M14 28 h-3 a4 4 0 0 0 0 8 h3" ' + st + '/>';
    } else if (kind === 'work') {
      inner = '<circle cx="24" cy="12" r="5" ' + st + '/><path d="M24 18 v10 M16 24 h16 M24 28 l-6 10 M24 28 l6 10" ' + st + '/>' +
        '<path d="M10 42 H38" ' + st + '/>';
    } else if (kind === 'ground') {
      inner = '<path d="M24 8 V26 M12 26 H36 M16 33 H32 M20 40 H28" ' + st + '/>';
    } else if (kind === 'ladder') {
      inner = '<path d="M18 6 V42 M30 6 V42 M18 14 H30 M18 22 H30 M18 30 H30 M18 38 H30" ' + st + '/>' +
        '<path d="M39 26 L44 21 M39 26 v7" ' + st + '/>';
    } else {
      inner = '<circle cx="24" cy="24" r="12" ' + st + '/>';
    }
    return '<g>' + inner + '</g>';
  }

  function ssSignSvg(sign) {
    var cat = SS_CATS[sign.cat];
    var pic = ssPictogram(sign.icon, cat.ink);
    if (sign.cat === 'prohibit') {
      return '<svg viewBox="0 0 120 120" role="img" aria-hidden="true">' +
        '<circle cx="60" cy="60" r="46" fill="#FFFFFF" stroke="#DC2626" stroke-width="10"/>' +
        '<line x1="33" y1="33" x2="87" y2="87" stroke="#DC2626" stroke-width="10" stroke-linecap="round"/>' +
        '<g transform="translate(36 36)">' + pic + '</g></svg>';
    }
    if (sign.cat === 'warn') {
      return '<svg viewBox="0 0 120 120" role="img" aria-hidden="true">' +
        '<path d="M60 8 L112 108 H8 Z" fill="#F5C518" stroke="#0F172A" stroke-width="7" stroke-linejoin="round"/>' +
        '<g transform="translate(36 52)">' + pic + '</g></svg>';
    }
    if (sign.cat === 'mandate') {
      return '<svg viewBox="0 0 120 120" role="img" aria-hidden="true">' +
        '<circle cx="60" cy="60" r="52" fill="#2563EB"/>' +
        '<g transform="translate(36 36)">' + pic + '</g></svg>';
    }
    return '<svg viewBox="0 0 120 120" role="img" aria-hidden="true">' +
      '<rect x="8" y="8" width="104" height="104" rx="10" fill="#15803D"/>' +
      '<g transform="translate(36 36)">' + pic + '</g></svg>';
  }

  function ssLegendSvg(cat) {
    if (cat === 'prohibit') {
      return '<svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="22" fill="#FFFFFF" stroke="#DC2626" stroke-width="6"/>' +
        '<line x1="15" y1="15" x2="45" y2="45" stroke="#DC2626" stroke-width="6" stroke-linecap="round"/></svg>';
    }
    if (cat === 'warn') {
      return '<svg viewBox="0 0 60 60" aria-hidden="true"><path d="M30 5 L56 54 H4 Z" fill="#F5C518" stroke="#0F172A" stroke-width="4" stroke-linejoin="round"/></svg>';
    }
    if (cat === 'mandate') {
      return '<svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="26" fill="#2563EB"/></svg>';
    }
    return '<svg viewBox="0 0 60 60" aria-hidden="true"><rect x="4" y="4" width="52" height="52" rx="6" fill="#15803D"/></svg>';
  }

  function ssCss() {
    var s = '.dg-demo-safety-signs';
    return [
      s + ' .dg-ss-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px;margin-top:10px;perspective:1100px}',
      s + ' .dg-ss-card{position:relative;min-height:204px;padding:0;border:1px solid var(--border,#DCE3EE);border-radius:14px;background:var(--card,#FFFFFF);cursor:pointer;display:block;font:inherit;transition:border-color .2s,box-shadow .2s}',
      s + ' .dg-ss-card:hover{border-color:var(--accent,#2563EB)}',
      s + ' .dg-ss-card:focus-visible{outline:3px solid var(--accent,#2563EB);outline-offset:2px}',
      s + ' .dg-ss-flip{position:absolute;inset:0;transform-style:preserve-3d;will-change:transform}',
      s + ' .dg-ss-face{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:10px;border-radius:13px;background:var(--card,#FFFFFF);backface-visibility:hidden;-webkit-backface-visibility:hidden;overflow:hidden}',
      s + ' .dg-ss-front svg{width:100%;max-width:110px;height:auto;display:block}',
      s + ' .dg-ss-tap{font-size:11px;color:var(--text-dim,#51607A)}',
      s + ' .dg-ss-back{transform:rotateY(180deg);background:var(--card-2,#F8FAFD);justify-content:flex-start;padding-top:12px}',
      s + ' .dg-ss-cat{font-size:11px;font-weight:700;padding:1px 9px;border-radius:999px;line-height:1.7}',
      s + ' .dg-ss-cat.cat-prohibit{background:var(--danger-soft,#FBE7E7);color:var(--danger-ink,#991B1B)}',
      s + ' .dg-ss-cat.cat-warn{background:var(--amber-soft,#FDF0DC);color:var(--amber-ink,#92400E)}',
      s + ' .dg-ss-cat.cat-mandate{background:var(--accent-soft,#E3ECFD);color:var(--accent-ink,#1D4ED8)}',
      s + ' .dg-ss-cat.cat-notice{background:var(--ok-soft,#E2F4E8);color:var(--ok-ink,#166534)}',
      s + ' .dg-ss-name{font-size:13px;font-weight:700;line-height:1.35;text-align:center;color:var(--text,#0F172A)}',
      s + ' .dg-ss-scene{font-size:11px;line-height:1.5;color:var(--text-dim,#51607A);text-align:center;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}',
      s + ' .dg-ss-legend{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin-top:10px}',
      s + ' .dg-ss-legend-item{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:var(--card-2,#F8FAFD);border:1px solid var(--border,#DCE3EE);font-size:12px;line-height:1.4}',
      s + ' .dg-ss-legend-item svg{width:30px;height:30px;flex:0 0 auto}',
      s + ' .dg-ss-legend-item b{display:block;font-size:12.5px;color:var(--text,#0F172A)}',
      s + ' .dg-ss-legend-item span{color:var(--text-dim,#51607A)}',
      s + ' .dg-ss-quiz-sign{display:flex;justify-content:center;margin:6px 0}',
      s + ' .dg-ss-quiz-sign svg{width:124px;height:auto}',
      s + ' .dg-ss-quiz-cats{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px}',
      s + ' .dg-ss-qcat{min-height:48px;padding:8px 12px;border-radius:10px;border:1px solid var(--border,#DCE3EE);background:var(--card,#FFFFFF);color:var(--text,#0F172A);font:inherit;font-size:14px;font-weight:600;line-height:1.25;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;transition:border-color .2s,background .2s}',
      s + ' .dg-ss-qcat:hover:not(:disabled){border-color:var(--accent,#2563EB)}',
      s + ' .dg-ss-qcat:focus-visible{outline:3px solid var(--accent,#2563EB);outline-offset:2px}',
      s + ' .dg-ss-qcat:disabled{cursor:default;opacity:.85}',
      s + ' .dg-ss-qcat.is-right{background:var(--ok-soft,#E2F4E8);border-color:var(--ok,#15803D);color:var(--ok-ink,#166534)}',
      s + ' .dg-ss-qcat.is-wrong{background:var(--danger-soft,#FBE7E7);border-color:var(--danger,#B91C1C);color:var(--danger-ink,#991B1B)}',
      s + ' .dg-ss-qdot{width:10px;height:10px;border-radius:999px;display:inline-block;flex:0 0 auto}',
      reducedCss(s)
    ].join('\n');
  }

  registerDemo('safety-signs', {
    title: '安全标志翻牌',
    mount: function (el) {
      var m = beginMount(el, 'safety-signs');
      var root = m.root;
      var legend = '';
      var catKeys = ['prohibit', 'warn', 'mandate', 'notice'];
      for (var li = 0; li < catKeys.length; li++) {
        var ck = catKeys[li];
        legend += '<div class="dg-ss-legend-item">' + ssLegendSvg(ck) +
          '<div><b>' + SS_CATS[ck].name + '</b><span>' + SS_CATS[ck].desc + '</span></div></div>';
      }
      root.innerHTML = '<style>' + baseCss('.dg-demo-safety-signs') + '\n' + ssCss() + '</style>' +
        '<div class="dg-label">点击卡片翻牌，看标志名称与使用场景（共 12 张）</div>' +
        '<div class="dg-row"><span class="dg-badge is-muted" data-m="flipped">已翻开 0 / 12</span>' +
        '<button type="button" class="dg-btn" data-play aria-pressed="false">暂停动画</button>' +
        '<button type="button" class="dg-btn is-ghost" data-reset>重置</button></div>' +
        '<div class="dg-ss-cards" data-cards></div>' +
        '<div class="dg-ss-legend" data-legend>' + legend + '</div>' +
        '<div class="dg-card2 dg-mt"><div class="dg-label">测验模式：看标志选类别（8 题）</div>' +
        '<div data-quiz></div></div>' +
        '<div class="dg-steps" data-steps><div data-step-text></div>' +
        '<div class="dg-row dg-mt"><button type="button" class="dg-btn" data-step-next>下一步</button>' +
        '<button type="button" class="dg-btn is-ghost" data-step-reset>从头开始</button></div></div>';

      var refs = {
        cards: root.querySelector('[data-cards]'),
        legend: root.querySelector('[data-legend]'),
        flipped: root.querySelector('[data-m="flipped"]'),
        quiz: root.querySelector('[data-quiz]'),
        play: root.querySelector('[data-play]'),
        reset: root.querySelector('[data-reset]')
      };

      var state = {
        flipped: {}, angle: {}, target: {}, raf: 0, last: 0,
        paused: false, reduce: false,
        quiz: { active: false, done: false, list: [], idx: 0, score: 0, answered: false, lastSign: null, lastCat: '' }
      };
      for (var si = 0; si < SS_SIGNS.length; si++) {
        state.flipped[SS_SIGNS[si].id] = false;
        state.angle[SS_SIGNS[si].id] = 0;
        state.target[SS_SIGNS[si].id] = 0;
      }
      var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
      state.reduce = !!(mq && mq.matches);

      function renderCards() {
        var html = '';
        for (var i = 0; i < SS_SIGNS.length; i++) {
          var sg = SS_SIGNS[i];
          var cat = SS_CATS[sg.cat];
          var isFlip = !!state.flipped[sg.id];
          html += '<button type="button" class="dg-ss-card' + (isFlip ? ' is-flipped' : '') + '" data-card="' + sg.id + '" data-cat="' + sg.cat + '" aria-pressed="' + isFlip + '" aria-label="安全标志：' + cat.name + '——' + sg.name + '">' +
            '<span class="dg-ss-flip" data-flip="' + sg.id + '" style="transform:rotateY(' + (state.angle[sg.id] || 0) + 'deg)">' +
            '<span class="dg-ss-face dg-ss-front">' + ssSignSvg(sg) + '<span class="dg-ss-tap">点击翻牌</span></span>' +
            '<span class="dg-ss-face dg-ss-back"><span class="dg-ss-cat cat-' + sg.cat + '">' + cat.name + '</span>' +
            '<span class="dg-ss-name">' + sg.name + '</span>' +
            '<span class="dg-ss-scene">' + sg.scene + '</span></span>' +
            '</span></button>';
        }
        refs.cards.innerHTML = html;
      }
      function renderProgress() {
        var n = 0;
        for (var k in state.flipped) {
          if (Object.prototype.hasOwnProperty.call(state.flipped, k) && state.flipped[k]) { n++; }
        }
        refs.flipped.textContent = '已翻开 ' + n + ' / ' + SS_SIGNS.length;
      }
      function applyFlip(id) {
        var el = refs.cards.querySelector('[data-flip="' + id + '"]');
        if (!el) { return; }
        var a = state.angle[id] || 0;
        el.style.transform = 'rotateY(' + a.toFixed(1) + 'deg)';
        var card = el.parentNode;
        if (card && card.classList) {
          card.classList.toggle('is-flipped', a >= 90);
          card.setAttribute('aria-pressed', String(a >= 90));
        }
      }
      function stopLoop() {
        if (state.raf) { cancelAnimationFrame(state.raf); state.raf = 0; }
      }
      function startLoop() {
        if (state.raf || state.reduce) { return; }
        state.last = 0;
        function tick(now) {
          state.raf = 0;
          if (state.paused) { return; }
          if (!state.last) { state.last = now; }
          var dt = Math.min(64, now - state.last);
          state.last = now;
          var speed = 360 / 340;
          var active = false;
          for (var i = 0; i < SS_SIGNS.length; i++) {
            var id = SS_SIGNS[i].id;
            var cur = state.angle[id] || 0;
            var tgt = state.target[id] || 0;
            if (cur === tgt) { continue; }
            var dir = tgt > cur ? 1 : -1;
            var next = cur + dir * speed * dt;
            if ((dir > 0 && next >= tgt) || (dir < 0 && next <= tgt)) { next = tgt; }
            state.angle[id] = next;
            applyFlip(id);
            if (next !== tgt) { active = true; }
          }
          if (active && !state.paused) { state.raf = requestAnimationFrame(tick); }
          else { state.last = 0; }
        }
        state.raf = requestAnimationFrame(tick);
      }
      function setFlip(id, flip) {
        state.flipped[id] = !!flip;
        state.target[id] = flip ? 180 : 0;
        if (state.reduce) {
          state.angle[id] = flip ? 180 : 0;
          applyFlip(id);
          renderProgress();
          return;
        }
        renderProgress();
        startLoop();
      }
      function pending() {
        for (var i = 0; i < SS_SIGNS.length; i++) {
          var id = SS_SIGNS[i].id;
          if ((state.angle[id] || 0) !== (state.target[id] || 0)) { return true; }
        }
        return false;
      }

      function shuffle(arr) {
        var a = arr.slice();
        for (var i = a.length - 1; i > 0; i--) {
          var j = Math.floor(Math.random() * (i + 1));
          var t = a[i]; a[i] = a[j]; a[j] = t;
        }
        return a;
      }
      function startQuiz() {
        var pool = shuffle(SS_SIGNS).slice(0, 8);
        state.quiz = { active: true, done: false, list: pool, idx: 0, score: 0, answered: false, lastSign: null, lastCat: '' };
        renderQuiz();
      }
      function answerQuiz(cat) {
        var q = state.quiz;
        if (!q.active || q.done || q.answered) { return; }
        var sign = q.list[q.idx];
        q.answered = true;
        q.lastSign = sign;
        q.lastCat = cat;
        if (sign.cat === cat) { q.score++; }
        renderQuiz();
      }
      function nextQuiz() {
        var q = state.quiz;
        if (!q.active || q.done) { return; }
        q.idx++;
        q.answered = false;
        if (q.idx >= q.list.length) { q.done = true; }
        renderQuiz();
      }
      function renderQuiz() {
        var q = state.quiz;
        if (!q.active) {
          refs.quiz.innerHTML = '<div class="dg-row"><button type="button" class="dg-btn" data-quiz-start>开始测验</button>' +
            '<span class="dg-hint">共 8 题：看标志图形，选出它属于哪一类。</span></div>';
          return;
        }
        if (q.done) {
          refs.quiz.innerHTML = '<div class="dg-note is-ok"><b>测验结束：答对 ' + q.score + ' / ' + q.list.length + ' 题。</b>' +
            '四类标志记忆：禁止=红圈斜杠、警告=黄三角、指令=蓝圆、提示=绿方。</div>' +
            '<div class="dg-row dg-mt"><button type="button" class="dg-btn" data-quiz-retry>再测一次</button></div>';
          return;
        }
        var sign = q.list[q.idx];
        var answered = q.answered;
        var cats = '';
        for (var i = 0; i < catKeys.length; i++) {
          var ck = catKeys[i];
          var cls = '';
          if (answered) {
            if (ck === sign.cat) { cls = ' is-right'; }
            else if (ck === q.lastCat) { cls = ' is-wrong'; }
          }
          cats += '<button type="button" class="dg-ss-qcat' + cls + '" data-quiz-cat="' + ck + '"' + (answered ? ' disabled' : '') + '>' +
            '<span class="dg-ss-qdot" style="background:' + SS_CATS[ck].color + '"></span>' + SS_CATS[ck].name + '</button>';
        }
        var feedback = '';
        if (answered) {
          var ok = q.lastCat === sign.cat;
          if (ok) {
            feedback = '<div class="dg-note is-ok" data-quiz-feedback>✓ 正确：它是<b>' + SS_CATS[sign.cat].name + '——' + sign.name + '</b>。' +
              SS_CATS[sign.cat].desc + '。使用场景：' + sign.scene + '</div>';
          } else {
            feedback = '<div class="dg-note is-warn" data-quiz-feedback>✗ 不对。它是<b>' + SS_CATS[sign.cat].name + '——' + sign.name + '</b>。' +
              SS_CATS[sign.cat].desc + '。使用场景：' + sign.scene + '</div>';
          }
        } else {
          feedback = '<div class="dg-hint" data-quiz-feedback>看左/上方的标志图形，选出它属于哪一类。</div>';
        }
        refs.quiz.innerHTML = '<div class="dg-row"><span class="dg-badge is-muted" data-m="quiz-score">第 ' + (q.idx + 1) + ' / ' + q.list.length + ' 题 · 得分 ' + q.score + '</span></div>' +
          '<div class="dg-ss-quiz-sign" data-quiz-sign data-cat="' + sign.cat + '">' + ssSignSvg(sign) + '</div>' +
          '<div class="dg-ss-quiz-cats">' + cats + '</div>' + feedback +
          (answered ? '<div class="dg-row dg-mt"><button type="button" class="dg-btn" data-quiz-next>' +
            (q.idx + 1 >= q.list.length ? '查看成绩' : '下一题') + '</button></div>' : '');
      }

      var steps = attachSteps(root, [
        '第 1 步：记四类标志——禁止（红圈+斜杠）、警告（黄三角）、指令（蓝圆）、提示（绿方）。',
        '第 2 步：点击卡片翻牌，看名称与使用场景（下一步帮你翻开下一张）。',
        '第 3 步：继续翻牌，把 12 张标志的图形、名称、场景对应起来。',
        '第 4 步：完成下方“测验模式”，看标志图形选类别。'
      ], function (i) {
        if (i === 1 || i === 2) {
          var nextId = null;
          for (var j = 0; j < SS_SIGNS.length; j++) {
            if (!state.flipped[SS_SIGNS[j].id]) { nextId = SS_SIGNS[j].id; break; }
          }
          if (nextId) { setFlip(nextId, true); }
        }
        if (i === 3) { startQuiz(); }
      });

      refs.cards.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-card]') : null;
        if (!b) { return; }
        var id = b.getAttribute('data-card');
        setFlip(id, !state.flipped[id]);
      });
      refs.quiz.addEventListener('click', function (e) {
        var t = e.target;
        var start = t.closest ? t.closest('[data-quiz-start]') : null;
        if (start) { startQuiz(); return; }
        var cat = t.closest ? t.closest('[data-quiz-cat]') : null;
        if (cat) { answerQuiz(cat.getAttribute('data-quiz-cat')); return; }
        var next = t.closest ? t.closest('[data-quiz-next]') : null;
        if (next) { nextQuiz(); return; }
        var retry = t.closest ? t.closest('[data-quiz-retry]') : null;
        if (retry) { startQuiz(); }
      });
      refs.play.addEventListener('click', function () {
        state.paused = !state.paused;
        refs.play.setAttribute('aria-pressed', String(state.paused));
        refs.play.textContent = state.paused ? '继续动画' : '暂停动画';
        if (state.paused) { stopLoop(); }
        else if (pending()) { startLoop(); }
      });
      refs.reset.addEventListener('click', function () {
        for (var i = 0; i < SS_SIGNS.length; i++) {
          var id = SS_SIGNS[i].id;
          state.flipped[id] = false;
          state.angle[id] = 0;
          state.target[id] = 0;
        }
        state.paused = false;
        refs.play.setAttribute('aria-pressed', 'false');
        refs.play.textContent = '暂停动画';
        stopLoop();
        state.quiz = { active: false, done: false, list: [], idx: 0, score: 0, answered: false, lastSign: null, lastCat: '' };
        renderCards();
        renderProgress();
        renderQuiz();
        steps.reset();
      });

      m.addCleanup(watchReduce(function (r) {
        state.reduce = r;
        steps.setReduce(r);
        refs.play.hidden = r;
        if (r) {
          stopLoop();
          for (var i = 0; i < SS_SIGNS.length; i++) {
            var id = SS_SIGNS[i].id;
            state.angle[id] = state.target[id];
            applyFlip(id);
          }
        } else if (pending()) {
          startLoop();
        }
      }));
      m.addCleanup(stopLoop);

      // 初始化
      refs.play.hidden = state.reduce;
      renderCards();
      renderProgress();
      renderQuiz();
      steps.setReduce(state.reduce);

      return m.cleanup;
    }
  });
})();
