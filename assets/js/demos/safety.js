// safety.js — 安全类交互动画（demo-b）
// 演示 id（保持不变）：shock-path / tn-systems / rcd / cpr-trainer
// 规格来源：docs/SPEC.md §5.5（演示通用要求）、§6（设计变量）、§7（事实锚点）、§8（各演示精确规格）
// 说明：所有样式注入为带 .dg-demo-<id> 前缀的 scoped 选择器；颜色使用 §6 设计变量并带回退值；
//       mount 重复调用时先清理上一次的定时器/动画/监听器；prefers-reduced-motion 时进入静态分步模式。
(function () {
  'use strict';

  /* ============================== 通用工具 ============================== */

  // 通用样式：所有选择器均以 scope（.dg-demo-<id>）开头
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
      s + ' .dg-btn{min-height:44px;min-width:44px;padding:8px 16px;border-radius:10px;border:1px solid var(--border,#DCE3EE);background:var(--card,#FFFFFF);color:var(--text,#0F172A);font:inherit;font-size:14px;line-height:1.25;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;transition:background .2s,border-color .2s,color .2s}',
      s + ' .dg-btn:hover{border-color:var(--accent,#2563EB)}',
      s + ' .dg-btn:focus-visible{outline:3px solid var(--accent,#2563EB);outline-offset:2px}',
      s + ' .dg-btn[aria-pressed="true"]{background:var(--accent-soft,#E3ECFD);border-color:var(--accent,#2563EB);color:var(--accent-ink,#1D4ED8);font-weight:600}',
      s + ' .dg-btn:disabled{opacity:.45;cursor:not-allowed}',
      s + ' .dg-btn.is-ghost{background:var(--bg-soft,#EDF1F8)}',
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
      s + ' .dg-check{display:inline-flex;align-items:center;gap:8px;min-height:44px;font-size:13.5px;color:var(--text-dim,#51607A);cursor:pointer}',
      s + ' .dg-check input{width:20px;height:20px;accent-color:var(--accent,#2563EB)}',
      s + ' .dg-stepchips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}',
      s + ' .dg-chip{min-height:44px;min-width:44px;padding:6px 10px;border-radius:10px;border:1px solid var(--border,#DCE3EE);background:var(--card,#FFFFFF);color:var(--text-dim,#51607A);font:inherit;font-size:13px;line-height:1.25;cursor:pointer;display:inline-flex;align-items:center;gap:6px;transition:background .2s,border-color .2s,color .2s}',
      s + ' .dg-chip[aria-current="step"]{background:var(--accent-soft,#E3ECFD);border-color:var(--accent,#2563EB);color:var(--accent-ink,#1D4ED8);font-weight:600}',
      s + ' .dg-chip:focus-visible{outline:3px solid var(--accent,#2563EB);outline-offset:2px}',
      s + ' .dg-chip .n{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:999px;background:var(--bg-soft,#EDF1F8);color:var(--text-dim,#51607A);font-size:12px;font-weight:700}',
      s + ' .dg-chip[aria-current="step"] .n{background:var(--accent,#2563EB);color:var(--on-strong,#FFFFFF)}'
    ].join('\n');
  }

  // 全局的 reduced-motion 兜底（选择器仍带 scope 前缀）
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
      addCleanup: function (fn) { if (typeof fn === 'function') { cleanups.push(fn); } },
      interval: function (fn, ms) { var t = setInterval(fn, ms); cleanups.push(function () { clearInterval(t); }); return t; },
      timeout: function (fn, ms) { var t = setTimeout(fn, ms); cleanups.push(function () { clearTimeout(t); }); return t; }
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

  // 工频电流危险等级（§7 条 2：感知 1mA、摆脱 10mA、致命 50mA）
  function dangerInfo(mA) {
    if (mA < 1) { return { cls: 'is-ok', text: '几乎无感觉' }; }
    if (mA < 10) { return { cls: 'is-warn', text: '麻感、刺痛' }; }
    if (mA < 50) { return { cls: 'is-danger', text: '危险：肌肉痉挛' }; }
    return { cls: 'is-danger', text: '致命：心室颤动' };
  }

  function fmt(v, digits) {
    var p = Math.pow(10, digits);
    return (Math.round(v * p) / p).toFixed(digits);
  }

  function svgWrap(vb, label, inner) {
    return '<svg viewBox="' + vb + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + label + '">' + inner + '</svg>';
  }

  // 接地符号（向下三横线；返回 g 片段）
  function groundSym(x, y) {
    return '<g>' +
      '<path d="M' + x + ' ' + y + ' v10" class="dg-earth-solid"/>' +
      '<path d="M' + (x - 14) + ' ' + (y + 10) + ' H' + (x + 14) + '" class="dg-earth-solid"/>' +
      '<path d="M' + (x - 9) + ' ' + (y + 16) + ' H' + (x + 9) + '" class="dg-earth-solid"/>' +
      '<path d="M' + (x - 4) + ' ' + (y + 22) + ' H' + (x + 4) + '" class="dg-earth-solid"/>' +
      '</g>';
  }

  /* ============================== 1) shock-path 触电方式演示 ============================== */

  function shockCss() {
    var s = '.dg-demo-shock-path';
    return [
      s + ' .dg-wire{fill:none;stroke:var(--text-dim,#51607A);stroke-width:2.5;stroke-linecap:round}',
      s + ' .dg-wire-live{stroke:var(--amber,#B45309)}',
      s + ' .dg-wire-neutral{stroke:var(--accent,#2563EB)}',
      s + ' .dg-body{fill:none;stroke:var(--text,#0F172A);stroke-width:3;stroke-linecap:round;stroke-linejoin:round}',
      s + ' .dg-body-fill{fill:var(--bg-soft,#EDF1F8);stroke:var(--text,#0F172A);stroke-width:2}',
      s + ' .dg-earth-dash{stroke:var(--text-dim,#51607A);stroke-width:2;stroke-dasharray:5 5;fill:none}',
      s + ' .dg-earth-solid{stroke:var(--text-dim,#51607A);stroke-width:2.5;fill:none;stroke-linecap:round}',
      s + ' .dg-flow{stroke:var(--danger,#B91C1C);stroke-width:4.5;fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:11 10;animation:dgsp-flow .85s linear infinite}',
      s + '.is-paused .dg-flow{animation-play-state:paused}',
      s + '.is-reduced .dg-flow{animation:none}',
      '@keyframes dgsp-flow{to{stroke-dashoffset:-42}}',
      s + ' .dg-label{font-size:13px;fill:var(--text-dim,#51607A)}',
      s + ' .dg-label-strong{font-size:13.5px;fill:var(--text,#0F172A);font-weight:600}',
      s + ' .dg-label-danger{font-size:13px;fill:var(--danger,#B91C1C);font-weight:600}',
      s + ' .dg-label-warn{font-size:13px;fill:var(--amber-ink,#92400E);font-weight:600}',
      s + ' .dg-spark{stroke:var(--danger,#B91C1C);stroke-width:3;fill:none;stroke-linejoin:round}',
      s + ' .dg-zone4{fill:none;stroke:var(--danger,#B91C1C);stroke-width:2;stroke-dasharray:8 6}',
      s + ' .dg-zone8{fill:none;stroke:var(--amber,#B45309);stroke-width:2;stroke-dasharray:10 7}',
      s + ' .dg-ground-plane{fill:var(--bg-soft,#EDF1F8);stroke:var(--border,#DCE3EE)}',
      s + ' .dg-voltage-arrow{stroke:var(--danger,#B91C1C);stroke-width:2;stroke-dasharray:4 4;fill:none}',
      reducedCss(s)
    ].join('\n');
  }

  registerDemo('shock-path', {
    title: '触电方式演示',
    mount: function (el) {
      var m = beginMount(el, 'shock-path');
      var root = m.root;
      root.innerHTML = '<style>' + baseCss('.dg-demo-shock-path') + '\n' + shockCss() + '</style>' + [
        '<div class="dg-tabs" role="group" aria-label="选择触电场景">',
        '<button type="button" class="dg-tab" data-scene="single" aria-pressed="true">单相触电</button>',
        '<button type="button" class="dg-tab" data-scene="two" aria-pressed="false">两线触电</button>',
        '<button type="button" class="dg-tab" data-scene="step" aria-pressed="false">跨步电压</button>',
        '</div>',
        '<div class="dg-stage" data-stage></div>',
        '<div class="dg-metrics">',
        '<div class="dg-metric"><div class="k">承受电压</div><div class="v" data-m="voltage">—</div></div>',
        '<div class="dg-metric"><div class="k">估算电流</div><div class="v" data-m="current">—</div></div>',
        '<div class="dg-metric"><div class="k">危险等级</div><div class="v"><span class="dg-badge is-muted" data-m="danger">—</span></div></div>',
        '</div>',
        '<div class="dg-note" data-result aria-live="polite"></div>',
        '<div class="dg-field" data-field-r><label><span>人体电阻 <span class="dg-val" data-rval>1000 Ω</span></span>' +
          '<input type="range" min="1000" max="2000" step="50" value="1000" aria-label="人体电阻（欧姆）" data-r></label></div>',
        '<div class="dg-field" data-field-d hidden><label><span>距故障点 <span class="dg-val" data-dval>1.0 m</span></span>' +
          '<input type="range" min="0.5" max="10" step="0.5" value="1" aria-label="距故障点距离（米）" data-d></label></div>',
        '<div class="dg-row dg-mt">',
        '<button type="button" class="dg-btn" data-play>暂停</button>',
        '<button type="button" class="dg-btn is-ghost" data-reset>重置</button>',
        '<button type="button" class="dg-btn" data-hop hidden>单脚跳撤离</button>',
        '<button type="button" class="dg-btn" data-next hidden>下一步</button>',
        '<span class="dg-hint" data-mode-hint></span>',
        '</div>',
        '<div class="dg-steps" data-steps><b>静态分步模式</b>　<span class="dg-hint" data-step-count></span><br><span data-step-text></span></div>'
      ].join('');

      var state = { scene: 'single', R: 1000, dist: 1, playing: true, hopped: false, hopping: false, stepIndex: 0, reduce: false };
      var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
      state.reduce = !!(mq && mq.matches);
      var hopRaf = 0;

      var refs = {
        stage: root.querySelector('[data-stage]'),
        voltage: root.querySelector('[data-m="voltage"]'),
        current: root.querySelector('[data-m="current"]'),
        danger: root.querySelector('[data-m="danger"]'),
        result: root.querySelector('[data-result]'),
        fieldD: root.querySelector('[data-field-d]'),
        rval: root.querySelector('[data-rval]'),
        dval: root.querySelector('[data-dval]'),
        sliderR: root.querySelector('[data-r]'),
        sliderD: root.querySelector('[data-d]'),
        play: root.querySelector('[data-play]'),
        reset: root.querySelector('[data-reset]'),
        hop: root.querySelector('[data-hop]'),
        next: root.querySelector('[data-next]'),
        modeHint: root.querySelector('[data-mode-hint]'),
        steps: root.querySelector('[data-steps]'),
        stepCount: root.querySelector('[data-step-count]'),
        stepText: root.querySelector('[data-step-text]'),
        tabs: Array.prototype.slice.call(root.querySelectorAll('[data-scene]'))
      };

      function stepsFor(scene) {
        if (scene === 'two') {
          return [
            '第 1 步：两手分别接触两根相线（L1、L2），电流从一只手进入人体，经胸腔从另一只手流出。',
            '第 2 步：人体承受的是线电压 380V，约为单相触电的 1.73 倍，是最严重的触电方式。',
            '第 3 步：两线触电电流不经过大地，漏电保护器检测不到剩余电流、不会动作；只能靠绝缘、安全间距和停电措施预防。'
          ];
        }
        if (scene === 'step') {
          return [
            '第 1 步：导线落地后，故障点周围地面的电位呈同心圆分布，离故障点越近，地面电位越高。',
            '第 2 步：两脚站在不同电位的两点上，两脚之间就存在电压差（跨步电压），电流经一条腿流入、另一条腿流出。',
            '第 3 步：室内不得接近故障点 4m 内，室外不得接近 8m 内；已处于危险区时，应单脚跳或双脚并拢跳出，切勿大步跑。'
          ];
        }
        return [
          '第 1 步：单手接触一根相线，电流经手 → 躯干 → 脚 → 大地，再回到电源中性点构成回路。',
          '第 2 步：人体承受相电压 220V。按 1000Ω 估算约 220mA，远超 50mA 致命值。',
          '第 3 步：左手 → 脚路径经过心脏，最危险。救护时应先断电，再用干燥木棒等绝缘物使触电者脱离电源，不得徒手拉拽。'
        ];
      }

      function compute() {
        var U;
        if (state.scene === 'single') { U = 220; }
        else if (state.scene === 'two') { U = 380; }
        else { U = Math.min(380, 35 * Math.pow(4 / state.dist, 2)); }
        return { U: U, I: U / state.R * 1000 };
      }

      /* -------- SVG 场景 -------- */

      function svgSingle() {
        return svgWrap('0 0 700 380', '单相触电电流路径示意', [
          '<rect x="20" y="20" width="660" height="340" rx="12" class="dg-ground-plane" opacity="0.45"/>',
          // 电源
          '<rect x="40" y="110" width="90" height="110" rx="10" fill="var(--card,#FFFFFF)" stroke="var(--border,#DCE3EE)"/>',
          '<circle cx="85" cy="158" r="20" fill="none" stroke="var(--accent,#2563EB)" stroke-width="2.5"/>',
          '<path d="M75 158 q10 -14 20 0" fill="none" stroke="var(--accent,#2563EB)" stroke-width="2.5"/>',
          '<text x="85" y="104" text-anchor="middle" class="dg-label-strong">电源 220V</text>',
          '<path d="M85 220 V262" class="dg-earth-dash"/>',
          '<text x="120" y="244" class="dg-label">中性点接地</text>',
          groundSym(85, 262),
          // 相线
          '<path d="M130 145 H290" class="dg-wire dg-wire-live"/>',
          '<text x="200" y="136" text-anchor="middle" class="dg-label-warn">L 相线 220V</text>',
          // 人体（手→躯干→脚）
          '<circle cx="335" cy="128" r="17" class="dg-body-fill"/>',
          '<path d="M335 145 V255" class="dg-body"/>',
          '<path d="M335 152 L290 145" class="dg-body"/>',
          '<path d="M335 162 L372 212" class="dg-body"/>',
          '<path d="M335 255 L320 300 M335 255 L350 300" class="dg-body"/>',
          '<text x="392" y="150" class="dg-label">人体</text>',
          // 大地与接地线
          '<path d="M40 300 H560" class="dg-earth-dash"/>',
          '<path d="M320 300 H85 V262" class="dg-earth-dash"/>',
          '<text x="470" y="288" text-anchor="middle" class="dg-label">大地</text>',
          // 电流路径
          '<path d="M130 145 H290 L335 155 V255 L320 300 H85 V262" class="dg-flow"/>',
          // 电压标注
          '<path d="M305 160 V292" class="dg-voltage-arrow"/>',
          '<text x="300" y="232" text-anchor="end" class="dg-label-danger">U≈220V</text>',
          '<text x="360" y="330" text-anchor="middle" class="dg-label-danger">手 → 脚路径（经心脏，最危险）</text>'
        ].join(''));
      }

      function svgTwo() {
        return svgWrap('0 0 700 380', '两线触电电流路径示意', [
          '<rect x="20" y="20" width="660" height="340" rx="12" class="dg-ground-plane" opacity="0.45"/>',
          '<rect x="40" y="90" width="90" height="150" rx="10" fill="var(--card,#FFFFFF)" stroke="var(--border,#DCE3EE)"/>',
          '<circle cx="85" cy="165" r="20" fill="none" stroke="var(--accent,#2563EB)" stroke-width="2.5"/>',
          '<path d="M75 165 q10 -14 20 0" fill="none" stroke="var(--accent,#2563EB)" stroke-width="2.5"/>',
          '<text x="85" y="84" text-anchor="middle" class="dg-label-strong">三相电源</text>',
          // 两根相线
          '<path d="M130 125 H300" class="dg-wire dg-wire-live"/>',
          '<path d="M130 245 H420" class="dg-wire dg-wire-live"/>',
          '<text x="200" y="116" text-anchor="middle" class="dg-label-warn">L1 相线</text>',
          '<text x="200" y="264" text-anchor="middle" class="dg-label-warn">L2 相线</text>',
          // 人体：左手 L1、右手 L2，电流经胸腔
          '<circle cx="360" cy="168" r="17" class="dg-body-fill"/>',
          '<path d="M360 185 V285" class="dg-body"/>',
          '<path d="M360 195 L300 125" class="dg-body"/>',
          '<path d="M360 205 L420 245" class="dg-body"/>',
          '<path d="M360 285 L346 315 M360 285 L374 315" class="dg-body"/>',
          '<text x="378" y="168" class="dg-label">人体</text>',
          '<path d="M40 315 H560" class="dg-earth-dash"/>',
          // 电流路径：L1 → 手 → 胸腔 → 另一手 → L2
          '<path d="M130 125 H300 L360 195 V205 L420 245 H130" class="dg-flow"/>',
          // 线电压标注
          '<path d="M492 125 V245" class="dg-voltage-arrow"/>',
          '<path d="M484 125 H500 M484 245 H500" class="dg-voltage-arrow"/>',
          '<text x="504" y="180" class="dg-label-danger">380V</text>',
          '<text x="504" y="200" class="dg-label-danger">线电压</text>',
          '<text x="290" y="352" text-anchor="middle" class="dg-label-danger">两线触电：电流经两手与胸腔，承受线电压 380V，最危险</text>'
        ].join(''));
      }

      function svgStep() {
        var cx = 340;
        var cy = 200;
        var scale = 15; // 1m = 15px
        var ang = -42 * Math.PI / 180;
        var px = cx + state.dist * scale * Math.cos(ang);
        var py = cy + state.dist * scale * Math.sin(ang);
        var perp = { x: Math.cos(ang + Math.PI / 2), y: Math.sin(ang + Math.PI / 2) };
        var f1 = { x: px + 7 * perp.x, y: py + 7 * perp.y };
        var f2 = { x: px - 7 * perp.x, y: py - 7 * perp.y };
        var head = { x: px + 10 * Math.cos(ang), y: py + 10 * Math.sin(ang) };
        var parts = [
          '<rect x="20" y="20" width="660" height="340" rx="12" class="dg-ground-plane" opacity="0.45"/>',
          '<text x="40" y="44" class="dg-label-strong">地面（俯视）</text>',
          // 电线杆与落地导线
          '<path d="M60 320 V90" class="dg-wire"/>',
          '<path d="M40 90 H80" class="dg-wire"/>',
          '<path d="M80 90 H250" class="dg-wire dg-wire-live"/>',
          '<path d="M250 90 Q330 100 ' + cx + ' ' + cy + '" class="dg-wire dg-wire-live"/>',
          '<text x="150" y="80" text-anchor="middle" class="dg-label-warn">L 相线断落</text>',
          // 故障点
          '<circle cx="' + cx + '" cy="' + cy + '" r="13" fill="none" stroke="var(--danger,#B91C1C)" stroke-width="2.5" opacity="0.55"/>',
          '<path d="M' + (cx - 9) + ' ' + (cy - 14) + ' l10 9 l-13 3 l11 9" class="dg-spark"/>',
          '<text x="' + cx + '" y="' + (cy + 30) + '" text-anchor="middle" class="dg-label-danger">故障点（导线落地）</text>',
          // 同心圆禁区：室内 4m、室外 8m
          '<circle cx="' + cx + '" cy="' + cy + '" r="60" class="dg-zone4"/>',
          '<circle cx="' + cx + '" cy="' + cy + '" r="120" class="dg-zone8"/>',
          '<text x="' + cx + '" y="' + (cy - 68) + '" text-anchor="middle" class="dg-label-danger">室内禁区 4m</text>',
          '<text x="' + cx + '" y="' + (cy - 128) + '" text-anchor="middle" class="dg-label-warn">室外禁区 8m</text>',
          // 人（俯视）：双脚 + 身体
          '<circle cx="' + px + '" cy="' + py + '" r="11" class="dg-body-fill"/>',
          '<circle cx="' + head.x + '" cy="' + head.y + '" r="5.5" class="dg-body-fill"/>',
          '<circle cx="' + f1.x + '" cy="' + f1.y + '" r="4" class="dg-body-fill"/>',
          '<circle cx="' + f2.x + '" cy="' + f2.y + '" r="4" class="dg-body-fill"/>',
          // 跨步电压电流：两脚之间经身体
          '<path d="M' + f1.x + ' ' + f1.y + ' L' + px + ' ' + py + ' L' + f2.x + ' ' + f2.y + '" class="dg-flow"/>',
          '<text x="' + (px + 18) + '" y="' + (py - 8) + '" class="dg-label-danger">跨步电压</text>',
          '<text x="' + (px + 18) + '" y="' + (py + 10) + '" class="dg-label">两脚间电位差</text>'
        ];
        if (state.hopped) {
          parts.push('<text x="' + Math.min(620, px + 20) + '" y="' + (py + 30) + '" class="dg-label" style="fill:var(--ok,#15803D)">已撤离至安全区</text>');
          parts.push('<path d="M' + (f1.x + 16) + ' ' + (f1.y + 14) + ' l26 -14 l-6 16" fill="none" stroke="var(--ok,#15803D)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>');
        }
        return svgWrap('0 0 700 380', '跨步电压示意（俯视）', parts.join(''));
      }

      function render() {
        refs.stage.innerHTML = state.scene === 'single' ? svgSingle() : (state.scene === 'two' ? svgTwo() : svgStep());
      }

      function noteFor(info) {
        if (state.scene === 'single') {
          return '<b>电流路径：</b>手 → 躯干 → 脚 → 大地 → 电源中性点（经心脏，最危险）。' +
            '<br><b>说明：</b>单相触电承受相电压 220V；按人体电阻 ' + state.R + 'Ω 估算约 ' + fmt(info.I, 0) + 'mA。实际电流受接触面积、皮肤潮湿程度等影响。';
        }
        if (state.scene === 'two') {
          return '<b>电流路径：</b>一手进、另一手出，电流经两手和胸腔构成回路。' +
            '<br><b>说明：</b>两线触电承受线电压 380V，约为单相触电的 1.73 倍，最危险；电流不经过大地，漏电保护器不会动作。';
        }
        var zone;
        if (state.dist < 4) { zone = '<span class="dg-badge is-danger">已进入室内禁区（4m 内）</span>'; }
        else if (state.dist < 8) { zone = '<span class="dg-badge is-warn">处于室外禁区（8m 内）</span>'; }
        else { zone = '<span class="dg-badge is-ok">已到 8m 危险区外</span>'; }
        return '<b>跨步电压：</b>导线落地后，故障点周围地面的电位呈同心圆分布，两脚站在不同电位点就会被电压差击中。' +
          '<br>' + zone + ' 室内不得接近故障点 <b>4m</b> 内，室外不得接近 <b>8m</b> 内。' +
          '<br><b>说明：</b>跨步电压按示意模型估算；已处于危险区时应<b>单脚跳或双脚并拢</b>跳出，切勿大步跑（步幅越大电压差越大）。' +
          (state.hopped ? '<br><b>已撤离：</b>到达危险区外后立即呼救并拨打 120，不要返回。' : '');
      }

      function update() {
        var info = compute();
        refs.voltage.textContent = (state.scene === 'step' ? fmt(info.U, 1) : String(info.U)) + ' V';
        refs.current.textContent = fmt(info.I, 1) + ' mA';
        var d;
        if (state.scene === 'step' && state.hopped) {
          d = { cls: 'is-ok', text: '已撤离危险区' };
        } else {
          d = dangerInfo(info.I);
        }
        refs.danger.className = 'dg-badge ' + d.cls;
        refs.danger.textContent = d.text;
        refs.result.innerHTML = noteFor(info);
        refs.rval.textContent = state.R + ' Ω';
        refs.dval.textContent = fmt(state.dist, 1) + ' m';
      }

      function updateSteps() {
        var arr = stepsFor(state.scene);
        var i = state.stepIndex % arr.length;
        refs.stepCount.textContent = '（步骤 ' + (i + 1) + '/' + arr.length + '）';
        refs.stepText.textContent = arr[i];
      }

      function applyMode() {
        root.classList.toggle('is-reduced', state.reduce);
        root.classList.toggle('is-paused', !state.playing);
        refs.play.hidden = state.reduce;
        refs.next.hidden = !state.reduce;
        refs.steps.classList.toggle('is-on', state.reduce);
        refs.modeHint.textContent = state.reduce
          ? '静态分步模式：点击「下一步」查看讲解步骤'
          : '可暂停/继续电流动画；拖动滑杆观察数值变化';
        refs.play.textContent = state.playing ? '暂停' : '播放';
        updateSteps();
      }

      function setScene(scene) {
        state.scene = scene;
        state.hopped = false;
        state.hopping = false;
        state.stepIndex = 0;
        state.playing = true;
        refs.hop.disabled = false;
        refs.hop.textContent = '单脚跳撤离';
        refs.hop.hidden = false;
        refs.tabs.forEach(function (t) {
          t.setAttribute('aria-pressed', t.getAttribute('data-scene') === scene ? 'true' : 'false');
        });
        refs.fieldD.hidden = scene !== 'step';
        refs.hop.hidden = scene !== 'step';
        render();
        update();
        applyMode();
      }

      function togglePlay() {
        if (state.reduce) { return; }
        state.playing = !state.playing;
        root.classList.toggle('is-paused', !state.playing);
        refs.play.textContent = state.playing ? '暂停' : '播放';
      }

      function reset() {
        state.R = 1000;
        state.dist = 1;
        state.playing = true;
        state.hopped = false;
        state.hopping = false;
        state.stepIndex = 0;
        refs.sliderR.value = '1000';
        refs.sliderD.value = '1';
        refs.hop.disabled = false;
        refs.hop.textContent = '单脚跳撤离';
        render();
        update();
        applyMode();
      }

      function hopOut() {
        if (state.scene !== 'step' || state.hopping || state.dist >= 10) { return; }
        var startD = state.dist;
        var target = 10;
        if (state.reduce) {
          state.dist = target;
          state.hopped = true;
          refs.sliderD.value = String(target);
          render();
          update();
          refs.hop.disabled = true;
          refs.hop.textContent = '已撤离';
          return;
        }
        state.hopping = true;
        refs.sliderD.disabled = true;
        refs.hop.disabled = true;
        var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
        var dur = 1200;
        function frame(now) {
          var p = Math.min(1, (now - t0) / dur);
          var eased = 1 - Math.pow(1 - p, 3);
          state.dist = Math.round((startD + (target - startD) * eased) * 10) / 10;
          refs.sliderD.value = String(state.dist);
          render();
          update();
          if (p < 1) {
            hopRaf = window.requestAnimationFrame(frame);
          } else {
            state.hopping = false;
            state.hopped = true;
            refs.sliderD.disabled = false;
            refs.hop.disabled = true;
            refs.hop.textContent = '已撤离';
            render();
            update();
          }
        }
        hopRaf = window.requestAnimationFrame(frame);
      }

      function onClick(e) {
        var tab = e.target.closest ? e.target.closest('[data-scene]') : null;
        if (tab) { setScene(tab.getAttribute('data-scene')); return; }
        if (e.target.closest('[data-play]')) { togglePlay(); return; }
        if (e.target.closest('[data-reset]')) { reset(); return; }
        if (e.target.closest('[data-hop]')) { hopOut(); return; }
        if (e.target.closest('[data-next]')) {
          state.stepIndex += 1;
          updateSteps();
        }
      }

      root.addEventListener('click', onClick);
      m.addCleanup(function () { root.removeEventListener('click', onClick); });
      m.addCleanup(function () { if (hopRaf) { window.cancelAnimationFrame(hopRaf); } });

      refs.sliderR.addEventListener('input', function () {
        state.R = parseInt(refs.sliderR.value, 10) || 1000;
        update();
      });
      refs.sliderD.addEventListener('input', function () {
        if (state.hopping) { return; }
        state.dist = parseFloat(refs.sliderD.value) || 1;
        state.hopped = false;
        refs.hop.disabled = false;
        refs.hop.textContent = '单脚跳撤离';
        render();
        update();
      });

      m.addCleanup(watchReduce(function (isReduce) {
        state.reduce = isReduce;
        applyMode();
      }));

      render();
      update();
      applyMode();
      return m.cleanup;
    }
  });

  /* ============================== 2) tn-systems 接地系统对比 ============================== */

  var TN_SYS = {
    'tn-c': {
      short: 'TN-C',
      name: 'TN-C（三相四线）',
      summary: 'TN-C 系统 N 与 PE 全程合一为 PEN。设备外壳接 PEN；PE 线上严禁装开关或熔断器。'
    },
    'tn-s': {
      short: 'TN-S',
      name: 'TN-S（三相五线）',
      summary: 'TN-S 系统 N 与 PE 全程分开。设备外壳接 PE；PE 不得装开关/熔断器，N 必须穿过漏保零序互感器，PE 不得穿过。'
    },
    'tn-cs': {
      short: 'TN-C-S',
      name: 'TN-C-S（前合后分）',
      summary: 'TN-C-S 前段 PEN 合一、后段分开为 N 和 PE。分开后 N 不得再接地，也不得与 PE 合并；PE 不得装开关/熔断器。'
    },
    'tt': {
      short: 'TT',
      name: 'TT（外壳单独接地）',
      summary: 'TT 系统电源中性点接地，设备外壳单独接地。碰壳时故障电流经大地回电源，回路阻抗大、电流小，断路器/熔断器可能不动作，必须配漏保（RCD）。'
    }
  };

  function tnCss() {
    var s = '.dg-demo-tn-systems';
    return [
      s + ' .dg-wire{fill:none;stroke-width:3;stroke-linecap:round}',
      s + ' .dg-wire-l{stroke:var(--amber,#B45309)}',
      s + ' .dg-wire-n{stroke:var(--accent,#2563EB)}',
      s + ' .dg-wire-pe{stroke:var(--ok,#15803D)}',
      s + ' .dg-wire-pen{stroke:var(--accent,#2563EB)}',
      s + ' .dg-wire-pen-dash{stroke:var(--ok,#15803D);stroke-dasharray:7 9}',
      s + ' .dg-earth-dash{stroke:var(--text-dim,#51607A);stroke-width:2;stroke-dasharray:5 5;fill:none}',
      s + ' .dg-earth-solid{stroke:var(--text-dim,#51607A);stroke-width:2.5;fill:none;stroke-linecap:round}',
      s + ' .dg-shell{fill:var(--card,#FFFFFF);stroke:var(--border,#DCE3EE);stroke-width:3;transition:stroke .2s,fill .2s}',
      s + ' .dg-label{font-size:13px;fill:var(--text-dim,#51607A)}',
      s + ' .dg-label-strong{font-size:13.5px;fill:var(--text,#0F172A);font-weight:600}',
      s + ' .dg-label-danger{font-size:13px;fill:var(--danger,#B91C1C);font-weight:600}',
      s + ' .dg-label-warn{font-size:13px;fill:var(--amber-ink,#92400E);font-weight:600}',
      s + ' .dg-spark{stroke:var(--danger,#B91C1C);stroke-width:3;fill:none;stroke-linejoin:round}',
      s + ' .dg-flow-source,' + s + ' .dg-flow-tn,' + s + ' .dg-flow-ground,' + s + ' .dg-flow-earth,' + s + ' .dg-flow-human{fill:none;stroke-linecap:round;stroke-linejoin:round;opacity:0;transition:opacity .15s}',
      s + ' .dg-flow-source,' + s + ' .dg-flow-tn,' + s + ' .dg-flow-ground,' + s + ' .dg-flow-human{stroke:var(--danger,#B91C1C);stroke-width:4.5;stroke-dasharray:11 9;animation:dgts-flow .85s linear infinite}',
      s + ' .dg-flow-human{stroke-dasharray:9 10}',
      s + ' .dg-flow-earth{stroke:var(--text-dim,#51607A);stroke-width:3;stroke-dasharray:7 8;animation:dgts-flow 1.1s linear infinite}',
      s + '.is-fault .dg-flow-source{opacity:1}',
      s + '.is-fault:not(.is-pen-broken) .dg-flow-tn{opacity:1}',
      s + '.is-fault .dg-flow-ground{opacity:1}',
      s + '.is-fault.is-human-risk .dg-flow-human{opacity:1}',
      s + '.is-fault.is-human-risk .dg-flow-earth{opacity:1}',
      s + '.is-fault .dg-shell{stroke:var(--danger,#B91C1C);fill:var(--danger-soft,#FBE7E7)}',
      s + ' .dg-fault-label{opacity:0}',
      s + '.is-fault .dg-fault-label{opacity:1}',
      s + ' .dg-pen-break{display:none}',
      s + '.is-pen-broken .dg-pen-break{display:block}',
      s + ' .dg-person-fill{fill:var(--bg-soft,#EDF1F8);stroke:var(--text,#0F172A);stroke-width:2}',
      s + ' .dg-person-body{fill:none;stroke:var(--text,#0F172A);stroke-width:2.5;stroke-linecap:round}',
      s + '.is-human-risk .dg-person-body,' + s + '.is-human-risk .dg-person-fill{stroke:var(--danger,#B91C1C)}',
      s + '.is-paused .dg-flow-source,' + s + '.is-paused .dg-flow-tn,' + s + '.is-paused .dg-flow-ground,' + s + '.is-paused .dg-flow-earth,' + s + '.is-paused .dg-flow-human{animation-play-state:paused}',
      s + '.is-reduced .dg-flow-source,' + s + '.is-reduced .dg-flow-tn,' + s + '.is-reduced .dg-flow-ground,' + s + '.is-reduced .dg-flow-earth,' + s + '.is-reduced .dg-flow-human{animation:none}',
      '@keyframes dgts-flow{to{stroke-dashoffset:-40}}',
      s + ' .dg-metric .v.is-small{font-size:13.5px;font-weight:600;line-height:1.5}',
      s + ' .dg-person-pair .dg-person-label{font-size:13px;fill:var(--text-dim,#51607A)}',
      reducedCss(s)
    ].join('\n');
  }

  registerDemo('tn-systems', {
    title: '接地系统对比',
    mount: function (el) {
      var m = beginMount(el, 'tn-systems');
      var root = m.root;
      root.innerHTML = '<style>' + baseCss('.dg-demo-tn-systems') + '\n' + tnCss() + '</style>' + [
        '<div class="dg-tabs" role="group" aria-label="选择接地系统">',
        '<button type="button" class="dg-tab" data-system="tn-c" aria-pressed="true">TN-C 三相四线</button>',
        '<button type="button" class="dg-tab" data-system="tn-s" aria-pressed="false">TN-S 三相五线</button>',
        '<button type="button" class="dg-tab" data-system="tn-cs" aria-pressed="false">TN-C-S 前合后分</button>',
        '<button type="button" class="dg-tab" data-system="tt" aria-pressed="false">TT 外壳单独接地</button>',
        '</div>',
        '<div class="dg-stage" data-stage></div>',
        '<div class="dg-metrics">',
        '<div class="dg-metric"><div class="k">接地系统</div><div class="v" data-m="system">TN-C</div></div>',
        '<div class="dg-metric"><div class="k">故障电流回路</div><div class="v is-small" data-m="path">—</div></div>',
        '<div class="dg-metric"><div class="k">保护结果</div><div class="v"><span class="dg-badge is-muted" data-m="protect">—</span></div></div>',
        '</div>',
        '<div class="dg-note" data-result aria-live="polite"></div>',
        '<div class="dg-row dg-mt">',
        '<button type="button" class="dg-btn" data-fault>模拟碰壳漏电</button>',
        '<button type="button" class="dg-btn is-ghost" data-reset>复位</button>',
        '<button type="button" class="dg-btn" data-pen aria-pressed="false" hidden>PEN 断线</button>',
        '<button type="button" class="dg-btn" data-play>暂停</button>',
        '<button type="button" class="dg-btn" data-next hidden>下一步</button>',
        '<span class="dg-hint" data-mode-hint></span>',
        '</div>',
        '<div class="dg-steps" data-steps><b>静态分步模式</b>　<span class="dg-hint" data-step-count></span><br><span data-step-text></span></div>'
      ].join('');

      var state = { system: 'tn-c', fault: false, penBroken: false, playing: true, stepIndex: 0, reduce: false };
      var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
      state.reduce = !!(mq && mq.matches);

      var refs = {
        stage: root.querySelector('[data-stage]'),
        system: root.querySelector('[data-m="system"]'),
        path: root.querySelector('[data-m="path"]'),
        protect: root.querySelector('[data-m="protect"]'),
        result: root.querySelector('[data-result]'),
        fault: root.querySelector('[data-fault]'),
        reset: root.querySelector('[data-reset]'),
        pen: root.querySelector('[data-pen]'),
        play: root.querySelector('[data-play]'),
        next: root.querySelector('[data-next]'),
        modeHint: root.querySelector('[data-mode-hint]'),
        steps: root.querySelector('[data-steps]'),
        stepCount: root.querySelector('[data-step-count]'),
        stepText: root.querySelector('[data-step-text]'),
        tabs: Array.prototype.slice.call(root.querySelectorAll('[data-system]'))
      };

      function tnSvg(system) {
        var parts = [];
        // 变压器 + 中性点接地
        parts.push('<rect x="30" y="70" width="80" height="150" rx="10" fill="var(--card,#FFFFFF)" stroke="var(--border,#DCE3EE)"/>');
        parts.push('<circle cx="70" cy="118" r="16" fill="none" stroke="var(--accent,#2563EB)" stroke-width="2"/>');
        parts.push('<path d="M62 118 q8 -10 16 0" fill="none" stroke="var(--accent,#2563EB)" stroke-width="2"/>');
        parts.push('<text x="70" y="243" text-anchor="middle" class="dg-label">变压器</text>');
        parts.push('<path d="M110 160 V240" class="dg-earth-dash"/>');
        parts.push(groundSym(110, 240));
        // L 相线
        parts.push('<path d="M110 120 H720" class="dg-wire dg-wire-l"/>');
        parts.push('<text x="260" y="108" class="dg-label-warn">L 相线</text>');
        // 负载（灯）
        parts.push('<circle cx="720" cy="140" r="13" fill="none" stroke="var(--text-dim,#51607A)" stroke-width="2.5"/>');
        parts.push('<path d="M710 130 L730 150 M730 130 L710 150" stroke="var(--text-dim,#51607A)" stroke-width="2" fill="none"/>');
        parts.push('<path d="M720 120 V127" class="dg-wire dg-wire-l"/>');
        parts.push('<path d="M720 153 V160" class="dg-wire dg-wire-n"/>');
        parts.push('<text x="720" y="174" text-anchor="middle" class="dg-label">负载</text>');

        // 中性线 / 保护线
        if (system === 'tn-c') {
          parts.push('<path d="M110 160 H720" class="dg-wire dg-wire-pen"/>');
          parts.push('<path d="M110 160 H720" class="dg-wire dg-wire-pen-dash"/>');
          parts.push('<text x="180" y="150" class="dg-label-strong">PEN（N 与 PE 合一）</text>');
          parts.push('<path d="M650 160 V250" class="dg-wire dg-wire-pen"/>');
          parts.push('<path d="M650 160 V250" class="dg-wire dg-wire-pen-dash"/>');
          // PEN 断线标记（默认隐藏）
          parts.push('<g class="dg-pen-break">');
          parts.push('<rect x="390" y="150" width="28" height="20" fill="var(--bg-soft,#EDF1F8)"/>');
          parts.push('<path d="M396 162 l8 -12 M404 162 l-8 12" stroke="var(--danger,#B91C1C)" stroke-width="2.5" fill="none" stroke-linecap="round"/>');
          parts.push('<text x="404" y="142" text-anchor="middle" class="dg-label-danger">PEN 断线</text>');
          parts.push('</g>');
        } else if (system === 'tn-s') {
          parts.push('<path d="M110 160 H720" class="dg-wire dg-wire-n"/>');
          parts.push('<text x="330" y="150" class="dg-label-strong">N（中性线）</text>');
          parts.push('<path d="M110 160 V205 H650 V250" class="dg-wire dg-wire-pe"/>');
          parts.push('<text x="300" y="197" class="dg-label-strong">PE（保护线，全程分开）</text>');
        } else if (system === 'tn-cs') {
          parts.push('<path d="M110 160 H400" class="dg-wire dg-wire-pen"/>');
          parts.push('<path d="M110 160 H400" class="dg-wire dg-wire-pen-dash"/>');
          parts.push('<path d="M400 160 H720" class="dg-wire dg-wire-n"/>');
          parts.push('<path d="M400 160 V205 H650 V250" class="dg-wire dg-wire-pe"/>');
          parts.push('<text x="235" y="150" class="dg-label-strong">PEN</text>');
          parts.push('<text x="520" y="150" class="dg-label-strong">N</text>');
          parts.push('<text x="470" y="197" class="dg-label-strong">PE（分开后不得再合并）</text>');
          parts.push('<circle cx="400" cy="160" r="4.5" fill="var(--amber,#B45309)"/>');
          parts.push('<text x="400" y="137" text-anchor="middle" class="dg-label-warn">PEN 分开点</text>');
        } else {
          parts.push('<path d="M110 160 H720" class="dg-wire dg-wire-n"/>');
          parts.push('<text x="330" y="150" class="dg-label-strong">N（外壳不接 N）</text>');
          parts.push('<path d="M645 345 V362" class="dg-earth-dash"/>');
          parts.push(groundSym(645, 362));
          parts.push('<text x="645" y="394" text-anchor="middle" class="dg-label-warn">外壳单独接地</text>');
        }

        // 设备外壳（金属外壳 + 电动机）
        parts.push('<rect x="540" y="250" width="140" height="95" rx="12" class="dg-shell"/>');
        parts.push('<circle cx="610" cy="297" r="20" fill="none" stroke="var(--text-dim,#51607A)" stroke-width="2.5"/>');
        parts.push('<text x="610" y="303" text-anchor="middle" class="dg-label-strong">M</text>');
        parts.push('<text x="610" y="242" text-anchor="middle" class="dg-label">设备外壳</text>');
        parts.push('<path d="M600 120 V242" class="dg-wire dg-wire-l"/>');
        parts.push('<path d="M600 238 l8 5 l-16 6 l8 5" class="dg-spark"/>');
        parts.push('<text x="556" y="210" class="dg-label-danger dg-fault-label">碰壳</text>');

        // 人体（在设备右侧）
        parts.push('<circle cx="730" cy="268" r="10" class="dg-person-fill"/>');
        parts.push('<path d="M730 280 V332" class="dg-person-body"/>');
        parts.push('<path d="M730 292 L682 300" class="dg-person-body"/>');
        parts.push('<path d="M730 332 L720 358 M730 332 L740 358" class="dg-person-body"/>');
        parts.push(groundSym(730, 358));
        parts.push('<text x="730" y="252" text-anchor="middle" class="dg-label">人体</text>');

        // 故障电流路径
        parts.push('<path class="dg-flow dg-flow-source" d="M110 120 H600 V246"/>');
        if (system === 'tn-c') {
          parts.push('<path class="dg-flow dg-flow-tn" d="M600 250 H650 V160 H110"/>');
          parts.push('<path class="dg-flow dg-flow-earth" d="M730 358 H110 V240"/>');
        } else if (system === 'tn-s') {
          parts.push('<path class="dg-flow dg-flow-tn" d="M600 250 H650 V205 H110 V160"/>');
        } else if (system === 'tn-cs') {
          parts.push('<path class="dg-flow dg-flow-tn" d="M600 250 H650 V205 H400 V160 H110"/>');
        } else {
          parts.push('<path class="dg-flow dg-flow-ground" d="M600 250 H645 V362"/>');
          parts.push('<path class="dg-flow dg-flow-earth" d="M730 358 H110 V240"/>');
        }
        parts.push('<path class="dg-flow dg-flow-human" d="M682 300 L730 292 V332 L730 358"/>');

        if (system === 'tt') {
          parts.push('<text x="360" y="392" text-anchor="middle" class="dg-label-danger">故障电流经大地回电源，阻抗大 → 可能不跳闸</text>');
        }
        return svgWrap('0 0 780 400', TN_SYS[system].name + ' 故障电流路径示意', parts.join(''));
      }

      function stepsFor() {
        return [
          '第 1 步：正常供电状态，设备外壳不应带电。',
          '第 2 步：模拟一相导线绝缘损坏、碰触设备金属外壳（碰壳漏电），观察故障电流从哪里回到电源。',
          '第 3 步：对比结果：TN 系统故障电流经 PE/PEN 回中性点，回路阻抗小，保护电器迅速切断；TT 系统经大地回源、必须配漏保；TN-C 若 PEN 断线，外壳带电且保护可能不动作，极危险。'
        ];
      }

      function noteFor() {
        var sys = TN_SYS[state.system];
        var html = '<b>' + sys.name + '：</b>' + sys.summary;
        if (!state.fault) {
          if (state.system === 'tn-c' && state.penBroken) {
            return html + '<br><b>PEN 断线：</b>设备外壳与电源中性点断开。此时若发生碰壳，外壳将带上危险电压，保护电器可能不动作。';
          }
          return html + '<br><span class="dg-hint">点击「模拟碰壳漏电」查看故障电流路径；TN-C 还可点「PEN 断线」查看危险场景。</span>';
        }
        if (state.system === 'tt') {
          return html + '<br><b>碰壳结果：</b>故障电流经大地回电源，回路阻抗大、电流小，断路器/熔断器可能不动作，外壳长期带电；人触碰外壳时电流经人体 → 大地 → 电源，<b>必须配漏保（RCD）</b>。';
        }
        if (state.system === 'tn-c' && state.penBroken) {
          return html + '<br><b>碰壳 + PEN 断线：</b>外壳与电源中性点断开，故障电流经人体 → 大地 → 变压器接地极回源。电流可能不足以使保护电器动作，<b>触电危险极大</b>。';
        }
        if (state.system === 'tn-s') {
          return html + '<br><b>碰壳结果：</b>故障电流经 PE 回到电源中性点，回路阻抗很小、短路电流大，保护电器迅速切断电源；人触碰外壳的危险时间极短。注意 PE 线上严禁装开关/熔断器。';
        }
        if (state.system === 'tn-cs') {
          return html + '<br><b>碰壳结果：</b>后段 PE 与 N 已分开，故障电流经 PE 回到电源中性点，保护电器迅速切断。注意：分开后 N 不得再接地，也不得与 PE 合并。';
        }
        return html + '<br><b>碰壳结果：</b>故障电流经 PEN 回到电源中性点，回路阻抗小，保护电器迅速切断；PEN 对外壳分流，人触碰外壳时通过人体的电流很小。';
      }

      function updateSteps() {
        var arr = stepsFor();
        var i = state.stepIndex % arr.length;
        refs.stepCount.textContent = '（步骤 ' + (i + 1) + '/' + arr.length + '）';
        refs.stepText.textContent = arr[i];
      }

      function update() {
        var sys = TN_SYS[state.system];
        var risk = state.fault && (state.system === 'tt' || (state.system === 'tn-c' && state.penBroken));
        root.classList.toggle('is-fault', !!state.fault);
        root.classList.toggle('is-pen-broken', state.system === 'tn-c' && !!state.penBroken);
        root.classList.toggle('is-human-risk', !!risk);
        root.classList.toggle('is-paused', !state.playing);
        root.classList.toggle('is-reduced', state.reduce);

        refs.system.textContent = sys.short;
        var pathText = '—';
        if (state.fault) {
          if (state.system === 'tn-c' && state.penBroken) { pathText = '经人体 → 大地回源'; }
          else if (state.system === 'tt') { pathText = '经大地回源（阻抗大）'; }
          else { pathText = '经 PE/PEN 回源（阻抗小）'; }
        }
        refs.path.textContent = pathText;

        var badge;
        if (!state.fault) { badge = { cls: 'is-muted', text: '未发生故障' }; }
        else if (state.system === 'tn-c' && state.penBroken) { badge = { cls: 'is-danger', text: '外壳带电，极危险' }; }
        else if (state.system === 'tt') { badge = { cls: 'is-danger', text: '可能不动作' }; }
        else { badge = { cls: 'is-ok', text: '迅速切断电源' }; }
        refs.protect.className = 'dg-badge ' + badge.cls;
        refs.protect.textContent = badge.text;

        refs.result.innerHTML = noteFor();
        refs.pen.hidden = state.system !== 'tn-c';
        refs.pen.setAttribute('aria-pressed', state.penBroken ? 'true' : 'false');
        refs.play.textContent = state.playing ? '暂停' : '播放';
      }

      function applyMode() {
        root.classList.toggle('is-reduced', state.reduce);
        refs.play.hidden = state.reduce;
        refs.next.hidden = !state.reduce;
        refs.steps.classList.toggle('is-on', state.reduce);
        refs.modeHint.textContent = state.reduce
          ? '静态分步模式：点击「下一步」推进故障场景'
          : '可暂停/继续故障电流动画';
        updateSteps();
      }

      function setSystem(system) {
        state.system = system;
        state.fault = false;
        state.penBroken = false;
        state.playing = true;
        state.stepIndex = 0;
        refs.tabs.forEach(function (t) {
          t.setAttribute('aria-pressed', t.getAttribute('data-system') === system ? 'true' : 'false');
        });
        refs.stage.innerHTML = tnSvg(system);
        update();
        applyMode();
      }

      function reset() {
        state.fault = false;
        state.penBroken = false;
        state.playing = true;
        state.stepIndex = 0;
        update();
        applyMode();
      }

      function applyStep(i) {
        state.stepIndex = i;
        if (i === 0) { state.fault = false; state.penBroken = false; }
        else if (i === 1) { state.fault = true; state.penBroken = false; }
        else { state.fault = true; }
        update();
        updateSteps();
      }

      function onClick(e) {
        var tab = e.target.closest ? e.target.closest('[data-system]') : null;
        if (tab) { setSystem(tab.getAttribute('data-system')); return; }
        if (e.target.closest('[data-fault]')) {
          state.fault = true;
          state.stepIndex = 1;
          update();
          updateSteps();
          return;
        }
        if (e.target.closest('[data-reset]')) { reset(); return; }
        if (e.target.closest('[data-pen]')) {
          if (state.system !== 'tn-c') { return; }
          state.penBroken = !state.penBroken;
          state.stepIndex = 2;
          update();
          updateSteps();
          return;
        }
        if (e.target.closest('[data-play]')) {
          if (state.reduce) { return; }
          state.playing = !state.playing;
          update();
          return;
        }
        if (e.target.closest('[data-next]')) {
          applyStep((state.stepIndex + 1) % 3);
        }
      }

      root.addEventListener('click', onClick);
      m.addCleanup(function () { root.removeEventListener('click', onClick); });
      m.addCleanup(watchReduce(function (isReduce) {
        state.reduce = isReduce;
        applyMode();
        update();
      }));

      refs.stage.innerHTML = tnSvg('tn-c');
      update();
      applyMode();
      return m.cleanup;
    }
  });

  /* ============================== 3) rcd 漏电保护器原理 ============================== */

  function rcdCss() {
    var s = '.dg-demo-rcd';
    return [
      s + ' .dg-ground-plane{fill:var(--bg-soft,#EDF1F8);stroke:var(--border,#DCE3EE)}',
      s + ' .dg-wire{fill:none;stroke-width:3;stroke-linecap:round}',
      s + ' .dg-wire-l{stroke:var(--amber,#B45309)}',
      s + ' .dg-wire-n{stroke:var(--accent,#2563EB)}',
      s + ' .dg-earth-dash{stroke:var(--text-dim,#51607A);stroke-width:2;stroke-dasharray:5 5;fill:none}',
      s + ' .dg-earth-solid{stroke:var(--text-dim,#51607A);stroke-width:2.5;fill:none;stroke-linecap:round}',
      s + ' .dg-rcd-box{fill:var(--card-2,#F8FAFD);stroke:var(--border,#DCE3EE);stroke-width:2.5}',
      s + ' .dg-ct-outer{fill:none;stroke:var(--text-dim,#51607A);stroke-width:4}',
      s + ' .dg-ct-inner{fill:none;stroke:var(--text-dim,#51607A);stroke-width:2;stroke-dasharray:6 5}',
      s + ' .dg-contact{fill:var(--text,#0F172A)}',
      s + ' .dg-lever{stroke:var(--text,#0F172A);stroke-width:4;stroke-linecap:round}',
      s + ' .dg-lever-open{display:none}',
      s + '.is-tripped .dg-lever-closed{display:none}',
      s + '.is-tripped .dg-lever-open{display:block}',
      s + ' .dg-person-fill{fill:var(--bg-soft,#EDF1F8);stroke:var(--text,#0F172A);stroke-width:2}',
      s + ' .dg-person-body{fill:none;stroke:var(--text,#0F172A);stroke-width:2.5;stroke-linecap:round}',
      s + ' .dg-label{font-size:13px;fill:var(--text-dim,#51607A)}',
      s + ' .dg-label-strong{font-size:13.5px;fill:var(--text,#0F172A);font-weight:600}',
      s + ' .dg-label-danger{font-size:13px;fill:var(--danger,#B91C1C);font-weight:600}',
      s + ' .dg-label-warn{font-size:13px;fill:var(--amber-ink,#92400E);font-weight:600}',
      s + ' .dg-cur{fill:none;stroke-width:4;stroke-linecap:round;stroke-dasharray:10 9;animation:dgr-flow .7s linear infinite}',
      s + ' .dg-cur-l{stroke:var(--amber,#B45309)}',
      s + ' .dg-cur-n{stroke:var(--accent,#2563EB)}',
      s + ' .dg-cur-leak{stroke:var(--danger,#B91C1C);stroke-dasharray:8 8;animation:dgr-flow .55s linear infinite}',
      s + ' .dg-cur-two{stroke:var(--danger,#B91C1C);stroke-dasharray:8 8;animation:dgr-flow .55s linear infinite}',
      s + ' .dg-cur-leak{opacity:0}',
      s + '.is-leaking .dg-cur-leak{opacity:1}',
      s + '.is-tripped .dg-cur{opacity:0}',
      s + ' .dg-arrow{fill:var(--amber,#B45309)}',
      s + ' .dg-arrow-n{fill:var(--accent,#2563EB)}',
      s + '.is-tripped .dg-arrow,' + s + '.is-tripped .dg-arrow-n{opacity:0}',
      s + ' .dg-label-i{font-size:13px;fill:var(--amber-ink,#92400E);font-weight:700}',
      s + ' .dg-label-i-n{font-size:13px;fill:var(--accent,#2563EB);font-weight:700}',
      s + ' .dg-tripped-label{font-size:14px;fill:var(--ok-ink,#166534);font-weight:700;opacity:0}',
      s + '.is-tripped .dg-tripped-label{opacity:1}',
      s + '.is-paused .dg-cur{animation-play-state:paused}',
      s + '.is-reduced .dg-cur{animation:none}',
      '@keyframes dgr-flow{to{stroke-dashoffset:-38}}',
      s + ' .dg-progress{height:10px;border-radius:999px;background:var(--bg-soft,#EDF1F8);overflow:hidden;margin-top:6px}',
      s + ' .dg-progress i{display:block;height:100%;width:0;background:var(--danger,#B91C1C);border-radius:999px;transition:width .1s linear}',
      s + ' .dg-progress.done i{width:100%;background:var(--ok,#15803D)}',
      reducedCss(s)
    ].join('\n');
  }

  registerDemo('rcd', {
    title: '漏电保护器原理',
    mount: function (el) {
      var m = beginMount(el, 'rcd');
      var root = m.root;
      root.innerHTML = '<style>' + baseCss('.dg-demo-rcd') + '\n' + rcdCss() + '</style>' + [
        '<div class="dg-tabs" role="group" aria-label="选择触电方式">',
        '<button type="button" class="dg-tab" data-mode="single" aria-pressed="true">单相触电（相线 → 大地）</button>',
        '<button type="button" class="dg-tab" data-mode="two" aria-pressed="false">两线触电（相间）</button>',
        '</div>',
        '<div class="dg-stage" data-stage></div>',
        '<div class="dg-metrics">',
        '<div class="dg-metric"><div class="k">剩余电流 IΔ</div><div class="v" data-m="residual">0 mA</div></div>',
        '<div class="dg-metric"><div class="k">动作阈值</div><div class="v">30 mA</div></div>',
        '<div class="dg-metric"><div class="k">动作时间</div><div class="v">≤0.1s</div></div>',
        '<div class="dg-metric"><div class="k">状态</div><div class="v"><span class="dg-badge is-muted" data-m="status">—</span></div></div>',
        '</div>',
        '<div class="dg-note" data-result aria-live="polite"></div>',
        '<div class="dg-field"><label><span data-leak-label>漏电电流 IΔ（经人体入地）<span class="dg-val" data-leakval>0 mA</span></span>' +
          '<input type="range" min="0" max="50" step="1" value="0" aria-label="漏电电流（毫安）" data-leak></label></div>',
        '<div class="dg-row dg-mt">',
        '<button type="button" class="dg-btn" data-reset>复位 / 合闸</button>',
        '<button type="button" class="dg-btn" data-test>试验按钮</button>',
        '<button type="button" class="dg-btn" data-play>暂停</button>',
        '<button type="button" class="dg-btn" data-next hidden>下一步</button>',
        '<span class="dg-hint" data-mode-hint></span>',
        '</div>',
        '<div class="dg-steps" data-steps><b>静态分步模式</b>　<span class="dg-hint" data-step-count></span><br><span data-step-text></span></div>'
      ].join('');

      var state = { mode: 'single', leak: 0, tripped: false, tripping: false, manualHold: false, testPressed: false, playing: true, stepIndex: 0, reduce: false, tripTimer: 0 };
      var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
      state.reduce = !!(mq && mq.matches);

      var refs = {
        stage: root.querySelector('[data-stage]'),
        residual: root.querySelector('[data-m="residual"]'),
        status: root.querySelector('[data-m="status"]'),
        result: root.querySelector('[data-result]'),
        leakLabel: root.querySelector('[data-leak-label]'),
        leakval: root.querySelector('[data-leakval]'),
        leak: root.querySelector('[data-leak]'),
        reset: root.querySelector('[data-reset]'),
        test: root.querySelector('[data-test]'),
        play: root.querySelector('[data-play]'),
        next: root.querySelector('[data-next]'),
        modeHint: root.querySelector('[data-mode-hint]'),
        steps: root.querySelector('[data-steps]'),
        stepCount: root.querySelector('[data-step-count]'),
        stepText: root.querySelector('[data-step-text]'),
        tabs: Array.prototype.slice.call(root.querySelectorAll('[data-mode]'))
      };

      function svgSingle() {
        return svgWrap('0 0 720 340', '单相漏电时漏电保护器动作原理示意', [
          '<rect x="20" y="20" width="680" height="300" rx="12" class="dg-ground-plane" opacity="0.4"/>',
          '<rect x="20" y="90" width="80" height="110" rx="10" fill="var(--card,#FFFFFF)" stroke="var(--border,#DCE3EE)"/>',
          '<circle cx="60" cy="145" r="18" fill="none" stroke="var(--accent,#2563EB)" stroke-width="2.5"/>',
          '<path d="M50 145 q10 -14 20 0" fill="none" stroke="var(--accent,#2563EB)" stroke-width="2.5"/>',
          '<text x="60" y="78" text-anchor="middle" class="dg-label-strong">电源 220V</text>',
          // L / N 导线
          '<path d="M100 130 H620" class="dg-wire dg-wire-l"/>',
          '<path d="M100 190 H600" class="dg-wire dg-wire-n"/>',
          '<text x="130" y="120" class="dg-label-warn">L 相线</text>',
          '<text x="130" y="208" class="dg-label">N 中性线</text>',
          // 负载
          '<path d="M600 130 V147" class="dg-wire dg-wire-l"/>',
          '<path d="M600 173 V190" class="dg-wire dg-wire-n"/>',
          '<circle cx="600" cy="160" r="14" fill="none" stroke="var(--text-dim,#51607A)" stroke-width="2.5"/>',
          '<path d="M591 151 L609 169 M609 151 L591 169" stroke="var(--text-dim,#51607A)" stroke-width="2" fill="none"/>',
          '<text x="600" y="200" text-anchor="middle" class="dg-label">负载</text>',
          // 漏保本体与零序互感器
          '<rect x="170" y="60" width="220" height="200" rx="12" class="dg-rcd-box"/>',
          '<text x="280" y="48" text-anchor="middle" class="dg-label-strong">漏电保护器（RCD）</text>',
          '<circle cx="280" cy="160" r="76" class="dg-ct-outer"/>',
          '<circle cx="280" cy="160" r="58" class="dg-ct-inner"/>',
          '<text x="280" y="88" text-anchor="middle" class="dg-label">零序电流互感器</text>',
          '<text x="280" y="166" text-anchor="middle" class="dg-label-strong" data-ct>ΣI = 0</text>',
          // 开关
          '<circle cx="192" cy="130" r="4" class="dg-contact"/>',
          '<circle cx="212" cy="130" r="4" class="dg-contact"/>',
          '<path d="M192 130 H212" class="dg-lever dg-lever-closed"/>',
          '<path d="M192 130 L208 108" class="dg-lever dg-lever-open"/>',
          // 脱扣器
          '<rect x="322" y="222" width="46" height="24" rx="5" fill="var(--bg-soft,#EDF1F8)" stroke="var(--border,#DCE3EE)"/>',
          '<text x="345" y="238" text-anchor="middle" class="dg-label">脱扣器</text>',
          // 人体（站在负载右侧，手触相线，身体不压到 N 线）
          '<circle cx="620" cy="130" r="4.5" class="dg-contact"/>',
          '<path d="M620 130 L660 188" class="dg-person-body"/>',
          '<circle cx="660" cy="166" r="14" class="dg-person-fill"/>',
          '<path d="M660 188 V258" class="dg-person-body"/>',
          '<path d="M660 258 L648 290 M660 258 L672 290" class="dg-person-body"/>',
          groundSym(660, 292),
          '<text x="682" y="162" class="dg-label">人体</text>',
          // 地线回路
          '<path d="M100 190 V250" class="dg-earth-dash"/>',
          groundSym(100, 250),
          '<path d="M660 302 H100 V250" class="dg-earth-dash"/>',
          // 电流方向箭头（L 向右、N 向左，正常时 I_L 与 I_N 平衡）
          '<path d="M158 125 L168 130 L158 135 Z" class="dg-arrow"/>',
          '<path d="M418 125 L428 130 L418 135 Z" class="dg-arrow"/>',
          '<path d="M168 185 L158 190 L168 195 Z" class="dg-arrow-n"/>',
          '<path d="M428 185 L418 190 L428 195 Z" class="dg-arrow-n"/>',
          '<text x="438" y="122" class="dg-label-i">I_L</text>',
          '<text x="438" y="212" class="dg-label-i-n">I_N</text>',
          // 电流动画
          '<path d="M100 130 H620" class="dg-cur dg-cur-l"/>',
          '<path d="M600 190 H100" class="dg-cur dg-cur-n"/>',
          '<path d="M620 130 L660 188 V258 L660 302 H100 V250" class="dg-cur dg-cur-leak"/>',
          '<text x="280" y="322" text-anchor="middle" class="dg-tripped-label">已脱扣 · 切断电源</text>'
        ].join(''));
      }

      function svgTwo() {
        return svgWrap('0 0 700 340', '两线触电时漏电保护器不动作示意', [
          '<rect x="20" y="20" width="660" height="300" rx="12" class="dg-ground-plane" opacity="0.4"/>',
          '<rect x="20" y="70" width="80" height="170" rx="10" fill="var(--card,#FFFFFF)" stroke="var(--border,#DCE3EE)"/>',
          '<circle cx="60" cy="155" r="18" fill="none" stroke="var(--accent,#2563EB)" stroke-width="2.5"/>',
          '<path d="M50 155 q10 -14 20 0" fill="none" stroke="var(--accent,#2563EB)" stroke-width="2.5"/>',
          '<text x="60" y="58" text-anchor="middle" class="dg-label-strong">三相电源</text>',
          '<path d="M100 115 H450" class="dg-wire dg-wire-l"/>',
          '<path d="M100 235 H450" class="dg-wire dg-wire-l"/>',
          '<text x="140" y="104" class="dg-label-warn">L1 相线</text>',
          '<text x="140" y="255" class="dg-label-warn">L2 相线</text>',
          // 漏保本体与零序互感器（两相导线都穿过）
          '<rect x="170" y="45" width="220" height="235" rx="12" class="dg-rcd-box"/>',
          '<text x="280" y="33" text-anchor="middle" class="dg-label-strong">漏电保护器（RCD）</text>',
          '<circle cx="280" cy="175" r="95" class="dg-ct-outer"/>',
          '<circle cx="280" cy="175" r="75" class="dg-ct-inner"/>',
          '<text x="280" y="95" text-anchor="middle" class="dg-label">零序电流互感器</text>',
          '<text x="280" y="181" text-anchor="middle" class="dg-label-strong" data-ct>ΣI = 0</text>',
          // 开关（画在 L1 上）
          '<circle cx="192" cy="115" r="4" class="dg-contact"/>',
          '<circle cx="212" cy="115" r="4" class="dg-contact"/>',
          '<path d="M192 115 H212" class="dg-lever dg-lever-closed"/>',
          '<path d="M192 115 L208 93" class="dg-lever dg-lever-open"/>',
          // 人体（两手分别接触两相）
          '<circle cx="490" cy="150" r="15" class="dg-person-fill"/>',
          '<path d="M490 165 V265" class="dg-person-body"/>',
          '<path d="M490 175 L450 118" class="dg-person-body"/>',
          '<path d="M490 205 L450 235" class="dg-person-body"/>',
          '<path d="M490 265 L478 300 M490 265 L502 300" class="dg-person-body"/>',
          '<text x="512" y="150" class="dg-label">人体</text>',
          // 电流方向箭头（一相向右流入人体，另一相向左流回电源）
          '<path d="M418 110 L428 115 L418 120 Z" class="dg-arrow"/>',
          '<path d="M428 230 L418 235 L428 240 Z" class="dg-arrow"/>',
          '<text x="438" y="108" class="dg-label-i">I_L1</text>',
          '<text x="438" y="258" class="dg-label-i">I_L2</text>',
          // 两线电流：一相进、另一相出，两根导线都穿过互感器
          '<path d="M100 115 H450 L490 175 V205 L450 235 H100" class="dg-cur dg-cur-two"/>',
          '<text x="350" y="322" text-anchor="middle" class="dg-label-danger">I_L1 与 I_L2 大小相等、方向相反，矢量和为 0 → 漏保不动作</text>',
          '<text x="280" y="215" text-anchor="middle" class="dg-tripped-label">已脱扣 · 切断电源</text>'
        ].join(''));
      }

      function stepsFor() {
        if (state.mode === 'two') {
          return [
            '第 1 步：两线触电时，电流从一相（L1）流入人体，再从另一相（L2）流回电源。',
            '第 2 步：两根相线都穿过零序互感器，电流大小相等、方向相反，矢量和仍为 0，互感器检测不到剩余电流。',
            '第 3 步：漏保不动作——即使 50mA 也不会跳闸。漏保不能保护两线（相间）触电，必须靠绝缘、安全间距、停电等措施防护。'
          ];
        }
        return [
          '第 1 步：合闸正常运行时，L 与 N 电流大小相等、方向相反，穿过零序互感器的矢量和为 0。',
          '第 2 步：发生单相漏电时，部分电流经人体入地，I_L 与 I_N 不再相等，互感器检测到剩余电流 IΔ。',
          '第 3 步：IΔ ≥ 30mA 时脱扣器动作，开关在 ≤0.1s 内断开，切断电源（直接接触保护：≤30mA、≤0.1s）。'
        ];
      }

      function updateSteps() {
        var arr = stepsFor();
        var i = state.stepIndex % arr.length;
        refs.stepCount.textContent = '（步骤 ' + (i + 1) + '/' + arr.length + '）';
        refs.stepText.textContent = arr[i];
      }

      function noteFor(residual) {
        if (state.mode === 'two') {
          var t = '<b>两线触电（相间触电）：</b>电流从一相流入人体、从另一相流出，两根相线都穿过零序互感器，电流大小相等、方向相反，矢量和为 0，漏保检测不到剩余电流，因此不会动作。' +
            '<br><b>重要考点：</b>漏电保护器不能保护两线（相间）触电，即使 50mA 也不脱扣；两线触电必须靠绝缘、安全间距、停电等措施防护。';
          if (state.testPressed) {
            t += '<br><b>试验按钮：</b>试验按钮制造约 30mA 的不平衡电流来检查漏保是否完好，正常应迅速脱扣；应每月按一次。';
          }
          return t;
        }
        var html = '<b>漏保原理：</b>正常时 L、N 电流大小相等、方向相反，零序互感器检测到的矢量和为 0；发生漏电时部分电流经人体入地，I_L ≠ I_N，互感器检测到剩余电流 IΔ。直接接触保护要求额定动作电流 ≤30mA、动作时间 ≤0.1s。' +
          '<br><b>注意：</b>PE 线不得穿过零序互感器，N 线必须穿过；装漏保后原有接地/接零保护不得拆除，漏保后的 N 不得重复接地。';
        if (state.tripped) {
          html += '<br><b>动作结果：</b>IΔ=' + residual + 'mA ≥30mA，脱扣器动作，开关在 ≤0.1s 内断开、切断电源（演示计时约 0.08s，标准要求 ≤0.1s）。';
        } else if (state.manualHold) {
          html += '<br><b>当前状态：</b>检测到剩余电流 IΔ=' + residual + 'mA；点击「下一步」观察脱扣动作。';
        } else if (residual > 0) {
          html += '<br><b>当前状态：</b>IΔ=' + residual + 'mA <30mA，未达动作值，漏保不动作；但 30mA 以下长时间通过人体仍有危险，潮湿场所/手持电动工具应选 15mA 级漏保。';
        } else {
          html += '<br><span class="dg-hint">拖动滑杆模拟漏电：≥30mA 触发脱扣；切到「两线触电」看漏保为什么不动作。</span>';
        }
        if (state.testPressed) {
          html += '<br><b>试验按钮：</b>试验按钮制造约 30mA 的不平衡电流来检查漏保是否完好，正常应迅速脱扣；应每月按一次。';
        }
        return html;
      }

      function update() {
        var residual = (state.mode === 'single' || state.testPressed) ? state.leak : 0;
        root.classList.toggle('is-leaking', state.mode === 'single' && !state.tripped && state.leak > 0);
        root.classList.toggle('is-tripped', !!state.tripped);
        root.classList.toggle('is-paused', !state.playing);
        root.classList.toggle('is-reduced', state.reduce);
        if (state.tripped) { root.classList.remove('is-leaking'); }

        refs.residual.textContent = residual + ' mA';
        refs.leakval.textContent = state.leak + ' mA';
        var ct = root.querySelector('[data-ct]');
        if (ct) {
          if (state.tripped) { ct.textContent = '已切断'; }
          else if (state.mode === 'two') { ct.textContent = 'ΣI = 0'; }
          else { ct.textContent = residual > 0 ? 'ΣI = IΔ' : 'ΣI = 0'; }
        }

        var badge;
        if (state.tripping) { badge = { cls: 'is-warn', text: '脱扣动作中…' }; }
        else if (state.tripped) { badge = { cls: 'is-ok', text: '已脱扣·切断电源' }; }
        else if (state.mode === 'two') { badge = state.leak > 0 ? { cls: 'is-danger', text: '漏保不动作' } : { cls: 'is-muted', text: '两线回路' }; }
        else if (state.leak > 0 && state.manualHold) { badge = { cls: 'is-warn', text: '检测到剩余电流' }; }
        else if (state.leak >= 30) { badge = { cls: 'is-danger', text: '达到动作值' }; }
        else if (state.leak > 0) { badge = { cls: 'is-warn', text: '未达动作值' }; }
        else { badge = { cls: 'is-muted', text: '正常运行' }; }
        refs.status.className = 'dg-badge ' + badge.cls;
        refs.status.textContent = badge.text;

        refs.result.innerHTML = noteFor(residual);
        refs.result.className = 'dg-note' + (state.tripped ? ' is-ok' : (state.mode === 'two' && state.leak > 0 ? ' is-danger' : ''));
        refs.leakLabel.textContent = state.mode === 'two' ? '人体电流（相间）' : '漏电电流 IΔ（经人体入地）';
        refs.play.textContent = state.playing ? '暂停' : '播放';
      }

      function applyMode() {
        root.classList.toggle('is-reduced', state.reduce);
        refs.play.hidden = state.reduce;
        refs.next.hidden = !state.reduce;
        refs.steps.classList.toggle('is-on', state.reduce);
        refs.modeHint.textContent = state.reduce
          ? '静态分步模式：点击「下一步」推进讲解步骤'
          : '可暂停/继续电流动画';
        updateSteps();
      }

      function clearTripTimer() {
        if (state.tripTimer) { clearTimeout(state.tripTimer); state.tripTimer = 0; }
      }

      function applyTripped() {
        state.tripping = false;
        root.classList.add('is-tripped');
        root.classList.remove('is-leaking');
        update();
      }

      function triggerTrip() {
        if (state.tripped || state.tripping) { return; }
        if (state.reduce) {
          state.tripped = true;
          state.tripping = false;
          applyTripped();
          return;
        }
        state.tripping = true;
        update();
        clearTripTimer();
        state.tripTimer = m.timeout(function () {
          state.tripTimer = 0;
          state.tripped = true;
          applyTripped();
        }, 70);
      }

      function resetAll() {
        clearTripTimer();
        state.leak = 0;
        state.tripped = false;
        state.tripping = false;
        state.manualHold = false;
        state.testPressed = false;
        state.playing = true;
        state.stepIndex = 0;
        refs.leak.value = '0';
        root.classList.remove('is-tripped');
        root.classList.remove('is-leaking');
        update();
        updateSteps();
      }

      function onLeakInput() {
        clearTripTimer();
        state.tripping = false;
        state.manualHold = false;
        state.testPressed = false;
        state.leak = parseInt(refs.leak.value, 10) || 0;
        if (state.mode === 'single' && !state.tripped && state.leak >= 30) {
          triggerTrip();
        }
        update();
      }

      function applyStep(i) {
        state.stepIndex = i;
        if (state.mode === 'single') {
          if (i === 0) { resetAll(); state.stepIndex = 0; }
          else if (i === 1) {
            clearTripTimer();
            state.tripped = false; state.tripping = false; state.manualHold = true; state.testPressed = false;
            root.classList.remove('is-tripped');
            state.leak = 35;
            refs.leak.value = '35';
            update();
          } else {
            state.manualHold = false;
            triggerTrip();
          }
        } else {
          if (i === 0) { resetAll(); state.stepIndex = 0; }
          else if (i === 1) {
            state.tripped = false; state.tripping = false;
            root.classList.remove('is-tripped');
            state.leak = 50;
            refs.leak.value = '50';
            update();
          } else {
            state.leak = 50;
            refs.leak.value = '50';
            state.tripped = false; state.tripping = false;
            root.classList.remove('is-tripped');
            update();
          }
        }
        updateSteps();
      }

      function setMode(mode) {
        state.mode = mode;
        refs.tabs.forEach(function (t) {
          t.setAttribute('aria-pressed', t.getAttribute('data-mode') === mode ? 'true' : 'false');
        });
        refs.stage.innerHTML = mode === 'single' ? svgSingle() : svgTwo();
        resetAll();
        applyMode();
      }

      function onClick(e) {
        var tab = e.target.closest ? e.target.closest('[data-mode]') : null;
        if (tab) { setMode(tab.getAttribute('data-mode')); return; }
        if (e.target.closest('[data-reset]')) { resetAll(); return; }
        if (e.target.closest('[data-test]')) {
          clearTripTimer();
          state.testPressed = true;
          state.manualHold = false;
          state.leak = 30;
          refs.leak.value = '30';
          state.tripped = false;
          state.tripping = false;
          root.classList.remove('is-tripped');
          triggerTrip();
          update();
          return;
        }
        if (e.target.closest('[data-play]')) {
          if (state.reduce) { return; }
          state.playing = !state.playing;
          update();
          return;
        }
        if (e.target.closest('[data-next]')) {
          applyStep((state.stepIndex + 1) % 3);
        }
      }

      root.addEventListener('click', onClick);
      m.addCleanup(function () { root.removeEventListener('click', onClick); });
      refs.leak.addEventListener('input', onLeakInput);
      m.addCleanup(function () { refs.leak.removeEventListener('input', onLeakInput); });
      m.addCleanup(clearTripTimer);
      m.addCleanup(watchReduce(function (isReduce) {
        state.reduce = isReduce;
        applyMode();
        update();
      }));

      refs.stage.innerHTML = svgSingle();
      update();
      applyMode();
      return m.cleanup;
    }
  });

  /* ============================== 4) cpr-trainer CPR 节奏训练器 ============================== */

  var CPR_STEPS = [
    {
      title: '判断意识与呼吸',
      body: '轻拍双肩、高声呼唤；观察胸廓起伏，判断时间 ≤10 秒。无反应、无呼吸或仅有濒死叹息 → 立即开始心肺复苏。先确认现场安全（触电场景必须先断电再施救）。'
    },
    {
      title: '呼救并取 AED',
      body: '大声呼救，拨打 120，并请人就近取 AED（自动体外除颤器）。不要因等待救援而延误胸外按压。'
    },
    {
      title: '胸外按压 30 次',
      body: '位置：胸骨下半段（两乳头连线中点）；深度 5~6cm；频率 100~120 次/分；每次按压后让胸廓充分回弹。'
    },
    {
      title: '人工呼吸 2 次',
      body: '仰头抬颏开放气道，捏住鼻孔；每次吹气约 1 秒，见胸廓起伏即可，避免过度吹气。'
    },
    {
      title: '循环 30:2',
      body: '继续按压:通气 = 30:2，尽量减少中断（中断 <10 秒），持续到医护接手或 AED 到达。AED 到达立即使用；触电者“假死”状态必须持续 CPR，不得轻易放弃，不得打强心针。'
    }
  ];

  function cprCss() {
    var s = '.dg-demo-cpr-trainer';
    return [
      s + ' .dg-label{font-size:13px;fill:var(--text-dim,#51607A)}',
      s + ' .dg-label-strong{font-size:13.5px;fill:var(--text,#0F172A);font-weight:600}',
      s + ' .dg-label-danger{font-size:13px;fill:var(--danger,#B91C1C);font-weight:600}',
      s + ' .dg-body-outline{fill:var(--bg-soft,#EDF1F8);stroke:var(--border,#DCE3EE);stroke-width:2.5}',
      s + ' .dg-skin{fill:none;stroke:var(--text-dim,#51607A);stroke-width:2.5;stroke-linecap:round}',
      s + ' .dg-rib{fill:none;stroke:var(--border,#DCE3EE);stroke-width:3}',
      s + ' .dg-heart{fill:var(--danger-soft,#FBE7E7);stroke:var(--danger,#B91C1C);stroke-width:2}',
      s + ' .dg-hands{fill:var(--amber-soft,#FDF0DC);stroke:var(--amber,#B45309);stroke-width:2.5}',
      s + ' .dg-sink{transform-box:fill-box;transform-origin:center;transition:transform .13s ease-out}',
      s + '.is-pressing .dg-sink{transform:translateY(var(--sink,0px))}',
      s + '.is-reduced .dg-sink{transform:none !important;transition:none}',
      s + ' .dg-depth-band{fill:var(--ok-soft,#E2F4E8);stroke:var(--ok,#15803D);stroke-width:1.5}',
      s + ' .dg-depth-line{stroke:var(--danger,#B91C1C);stroke-width:2;stroke-dasharray:4 3;fill:none}',
      s + ' .dg-beat-wrap{display:flex;align-items:center;gap:10px;margin-right:4px}',
      s + ' .dg-beat-dot{width:48px;height:48px;border-radius:999px;background:var(--accent-soft,#E3ECFD);border:2px solid var(--accent,#2563EB);display:flex;align-items:center;justify-content:center;color:var(--accent-ink,#1D4ED8);font-weight:700;font-size:16px;font-variant-numeric:tabular-nums;transition:transform .12s ease-out,background .12s,color .12s}',
      s + '.dg-beat-dot.is-beat{transform:scale(1.18);background:var(--accent,#2563EB);color:var(--on-strong,#FFFFFF)}',
      s + '.is-reduced .dg-beat-dot{transition:none}',
      s + ' .dg-counter-note{font-size:12px;color:var(--text-dim,#51607A);line-height:1.4}',
      reducedCss(s)
    ].join('\n');
  }

  registerDemo('cpr-trainer', {
    title: 'CPR 节奏训练器',
    mount: function (el) {
      var m = beginMount(el, 'cpr-trainer');
      var root = m.root;
      root.innerHTML = '<style>' + baseCss('.dg-demo-cpr-trainer') + '\n' + cprCss() + '</style>' + [
        '<div class="dg-stepchips" role="group" aria-label="CPR 步骤">',
        '<button type="button" class="dg-chip" data-step="1" aria-current="step"><span class="n">1</span>判断意识</button>',
        '<button type="button" class="dg-chip" data-step="2"><span class="n">2</span>呼救取 AED</button>',
        '<button type="button" class="dg-chip" data-step="3"><span class="n">3</span>按压 30 次</button>',
        '<button type="button" class="dg-chip" data-step="4"><span class="n">4</span>吹气 2 次</button>',
        '<button type="button" class="dg-chip" data-step="5"><span class="n">5</span>循环 30:2</button>',
        '</div>',
        '<div class="dg-note dg-mt" data-step-detail><b data-step-title></b><br><span data-step-body></span></div>',
        '<div class="dg-stage" data-stage></div>',
        '<div class="dg-metrics">',
        '<div class="dg-metric"><div class="k">节拍</div><div class="v" data-m="beats">0</div></div>',
        '<div class="dg-metric"><div class="k">按压次数</div><div class="v" data-m="comp">0/30</div></div>',
        '<div class="dg-metric"><div class="k">通气次数</div><div class="v" data-m="breath">0/2</div></div>',
        '<div class="dg-metric"><div class="k">循环</div><div class="v" data-m="cycle">0</div></div>',
        '</div>',
        '<div class="dg-row dg-mt">',
        '<div class="dg-beat-wrap"><div class="dg-beat-dot" data-beat-dot>0</div>' +
          '<div><div class="dg-hint">节拍器</div><div class="dg-val" data-bpm-label>110 次/分</div></div></div>',
        '<button type="button" class="dg-btn" data-start>开始练习</button>',
        '<button type="button" class="dg-btn is-ghost" data-reset>重置</button>',
        '<button type="button" class="dg-btn" data-next hidden>下一步</button>',
        '<label class="dg-check"><input type="checkbox" data-sound> 节拍提示音（默认关闭）</label>',
        '<span class="dg-hint" data-mode-hint></span>',
        '</div>',
        '<div class="dg-field"><label><span>节拍频率 <span class="dg-val" data-bpm-show>110 次/分</span></span>' +
          '<input type="range" min="100" max="120" step="1" value="110" aria-label="节拍频率（次每分）" data-bpm></label></div>',
        '<div class="dg-field"><label><span>按压深度 <span class="dg-val" data-depth-show>5.5 cm</span> ' +
          '<span class="dg-badge is-ok" data-depth-badge>深度合格</span></span>' +
          '<input type="range" min="0" max="7" step="0.5" value="5.5" aria-label="按压深度（厘米）" data-depth></label></div>',
        '<div class="dg-note is-warn dg-mt">成人 CPR 要点：判断意识呼吸 ≤10s；按压位置胸骨下半段（两乳头连线中点）；深度 5~6cm；频率 100~120 次/分；按压:通气 = 30:2；每次吹气约 1s 见胸廓起伏；按压后胸廓充分回弹；中断 <10s；黄金 4 分钟；不得给触电者打强心针；AED 到达立即使用。</div>',
        '<div class="dg-steps" data-steps><b>静态分步模式</b>　<span class="dg-hint" data-step-count></span><br><span data-step-text></span></div>'
      ].join('');

      var state = {
        step: 1, running: false, bpm: 110, depth: 5.5, sound: false,
        comp: 0, breath: 0, cycle: 0, beats: 0,
        reduce: false, breathing: false
      };
      var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
      state.reduce = !!(mq && mq.matches);
      var tickTimer = 0;
      var breatheTimer = 0;
      var pressTimer = 0;
      var pulseTimer = 0;
      var audioCtx = null;

      var refs = {
        stage: root.querySelector('[data-stage]'),
        stepTitle: root.querySelector('[data-step-title]'),
        stepBody: root.querySelector('[data-step-body]'),
        stepDetail: root.querySelector('[data-step-detail]'),
        beats: root.querySelector('[data-m="beats"]'),
        comp: root.querySelector('[data-m="comp"]'),
        breath: root.querySelector('[data-m="breath"]'),
        cycle: root.querySelector('[data-m="cycle"]'),
        beatDot: root.querySelector('[data-beat-dot]'),
        bpmLabel: root.querySelector('[data-bpm-label]'),
        bpmShow: root.querySelector('[data-bpm-show]'),
        bpm: root.querySelector('[data-bpm]'),
        depthShow: root.querySelector('[data-depth-show]'),
        depthBadge: root.querySelector('[data-depth-badge]'),
        depth: root.querySelector('[data-depth]'),
        start: root.querySelector('[data-start]'),
        reset: root.querySelector('[data-reset]'),
        next: root.querySelector('[data-next]'),
        sound: root.querySelector('[data-sound]'),
        modeHint: root.querySelector('[data-mode-hint]'),
        steps: root.querySelector('[data-steps]'),
        stepCount: root.querySelector('[data-step-count]'),
        stepText: root.querySelector('[data-step-text]'),
        chips: Array.prototype.slice.call(root.querySelectorAll('[data-step]'))
      };

      function depthInfo(d) {
        if (d < 5) { return { cls: 'is-warn', text: '过浅：无效按压' }; }
        if (d <= 6) { return { cls: 'is-ok', text: '深度合格' }; }
        return { cls: 'is-danger', text: '过深：可能损伤' };
      }

      function chestSvg() {
        var sink = Math.round(state.depth * 12);
        var ref = 122;
        var depthY = ref + sink;
        var y5 = ref + 5 * 12;
        var y6 = ref + 6 * 12;
        return svgWrap('0 0 640 300', '胸外按压深度示意：按压深度 ' + fmt(state.depth, 1) + ' 厘米', [
          '<path d="M120 254 L120 152 Q120 120 186 110 L454 110 Q520 120 520 152 L520 254 Z" class="dg-body-outline"/>',
          '<path d="M160 252 Q320 268 480 252" class="dg-skin"/>',
          '<path d="M180 180 Q320 152 460 180" class="dg-rib"/>',
          '<path d="M180 212 Q320 186 460 212" class="dg-rib"/>',
          // 深度 5~6cm 合格带
          '<rect x="552" y="' + y5 + '" width="16" height="' + (y6 - y5) + '" rx="3" class="dg-depth-band"/>',
          '<text x="544" y="' + (y5 + 11) + '" text-anchor="end" class="dg-label">5cm</text>',
          '<text x="544" y="' + (y6 + 11) + '" text-anchor="end" class="dg-label">6cm</text>',
          '<text x="574" y="' + (y5 + 2) + '" class="dg-label">合格区</text>',
          // 参考线
          '<path d="M180 ' + ref + ' H520" stroke="var(--border,#DCE3EE)" stroke-width="1.5" stroke-dasharray="4 5" fill="none"/>',
          // 按压下沉组（胸壁 + 手 + 心脏）
          '<g class="dg-sink" style="--sink:' + sink + 'px">',
          '<path d="M150 140 Q320 104 490 140" class="dg-skin"/>',
          '<rect x="292" y="84" width="64" height="15" rx="7.5" class="dg-hands"/>',
          '<rect x="286" y="100" width="76" height="15" rx="7.5" class="dg-hands"/>',
          '<ellipse cx="336" cy="188" rx="32" ry="23" class="dg-heart"/>',
          '</g>',
          // 深度标注
          '<path d="M336 ' + ref + ' V' + depthY + '" class="dg-depth-line"/>',
          '<path d="M328 ' + depthY + ' H344" stroke="var(--danger,#B91C1C)" stroke-width="2" fill="none"/>',
          '<text x="378" y="' + (depthY + 5) + '" class="dg-label-danger">约 ' + fmt(state.depth, 1) + ' cm</text>',
          '<text x="320" y="72" text-anchor="middle" class="dg-label">按压位置：胸骨下半段（两乳头连线中点）</text>'
        ].join(''));
      }

      function updateChips() {
        refs.chips.forEach(function (chip) {
          var n = parseInt(chip.getAttribute('data-step'), 10);
          if (n === state.step) {
            chip.setAttribute('aria-current', 'step');
          } else {
            chip.removeAttribute('aria-current');
          }
        });
      }

      function update() {
        var s = CPR_STEPS[state.step - 1];
        refs.stepTitle.textContent = '第 ' + state.step + ' 步：' + s.title;
        refs.stepBody.textContent = s.body;
        updateChips();
        refs.beats.textContent = String(state.beats);
        refs.comp.textContent = state.comp + '/30';
        refs.breath.textContent = state.breath + '/2';
        refs.cycle.textContent = String(state.cycle);
        refs.beatDot.textContent = String(state.beats);
        refs.bpmLabel.textContent = state.bpm + ' 次/分';
        refs.bpmShow.textContent = state.bpm + ' 次/分';
        refs.depthShow.textContent = fmt(state.depth, 1) + ' cm';
        var d = depthInfo(state.depth);
        refs.depthBadge.className = 'dg-badge ' + d.cls;
        refs.depthBadge.textContent = d.text;
        refs.start.textContent = state.running ? '暂停' : ((state.comp > 0 || state.cycle > 0) ? '继续' : '开始练习');
        refs.start.hidden = state.reduce;
        refs.next.hidden = !state.reduce;
        root.classList.toggle('is-reduced', state.reduce);
        var arr = [{ n: '1', t: '判断意识' }, { n: '2', t: '呼救取 AED' }, { n: '3', t: '按压 30 次' }, { n: '4', t: '吹气 2 次' }, { n: '5', t: '循环 30:2' }];
        var i = state.step - 1;
        refs.stepCount.textContent = '（步骤 ' + (i + 1) + '/' + arr.length + '）';
        refs.stepText.textContent = '当前：' + CPR_STEPS[i].title + '。' + CPR_STEPS[i].body;
      }

      function applyMode() {
        root.classList.toggle('is-reduced', state.reduce);
        refs.steps.classList.toggle('is-on', state.reduce);
        refs.start.hidden = state.reduce;
        refs.next.hidden = !state.reduce;
        refs.modeHint.textContent = state.reduce
          ? '静态分步模式：点击「下一步」手动推进（每按一次算一次按压/一次吹气）'
          : '点击「开始练习」按节拍计数；30 次按压后自动进入 2 次吹气。';
        update();
      }

      function pulse() {
        if (state.reduce) { return; }
        refs.beatDot.classList.add('is-beat');
        clearTimeout(pulseTimer);
        pulseTimer = setTimeout(function () {
          refs.beatDot.classList.remove('is-beat');
        }, 130);
      }

      function ensureAudio() {
        if (audioCtx) { return audioCtx; }
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) { return null; }
        try { audioCtx = new AC(); } catch (e) { audioCtx = null; }
        return audioCtx;
      }

      function beep() {
        if (!state.sound || state.reduce) { return; }
        var ctx = ensureAudio();
        if (!ctx) { return; }
        try {
          var osc = ctx.createOscillator();
          var gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = 880;
          var t = ctx.currentTime;
          gain.gain.setValueAtTime(0.0001, t);
          gain.gain.exponentialRampToValueAtTime(0.08, t + 0.005);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.06);
        } catch (e) { /* 音频不可用时静默，不影响节拍 */ }
      }

      function pressChest() {
        if (state.reduce) { return; }
        root.classList.add('is-pressing');
        clearTimeout(pressTimer);
        pressTimer = setTimeout(function () {
          root.classList.remove('is-pressing');
        }, 150);
      }

      function stopTimers() {
        state.running = false;
        clearInterval(tickTimer);
        tickTimer = 0;
        clearTimeout(breatheTimer);
        breatheTimer = 0;
        clearTimeout(pressTimer);
        pressTimer = 0;
        clearTimeout(pulseTimer);
        pulseTimer = 0;
        root.classList.remove('is-pressing');
      }

      function breathe(i) {
        if (!state.running) { return; }
        state.breath = i;
        update();
        clearTimeout(breatheTimer);
        breatheTimer = setTimeout(function () {
          if (!state.running) { return; }
          if (i < 2) {
            breathe(i + 1);
          } else {
            state.cycle += 1;
            state.comp = 0;
            state.breath = 0;
            setStep(5);
          }
        }, 1200);
      }

      function startBreathing() {
        setStep(4);
        state.comp = 30;
        state.breath = 0;
        breathe(1);
      }

      function onTick() {
        if (!state.running) { return; }
        state.beats += 1;
        pulse();
        beep();
        if (state.step === 3 || state.step === 5) {
          state.comp += 1;
          if (state.comp >= 30) {
            state.comp = 30;
            update();
            startBreathing();
            return;
          }
          pressChest();
        }
        update();
      }

      function startTicker() {
        clearInterval(tickTimer);
        tickTimer = setInterval(onTick, Math.max(300, Math.round(60000 / state.bpm)));
      }

      function startRunning() {
        if (state.reduce) { return; }
        if (state.step === 4) {
          state.running = true;
          startTicker();
          breathe(state.breath || 1);
          update();
          return;
        }
        if (state.step < 3) { setStep(3); }
        state.running = true;
        startTicker();
        update();
      }

      function pause() {
        stopTimers();
        update();
      }

      function setStep(n) {
        state.step = Math.max(1, Math.min(5, n));
        if (state.step !== 4) {
          clearTimeout(breatheTimer);
          breatheTimer = 0;
          state.breath = 0;
        }
        if (state.step === 3 || state.step === 5) {
          state.comp = 0;
        }
        update();
      }

      function reset() {
        stopTimers();
        state.step = 1;
        state.comp = 0;
        state.breath = 0;
        state.cycle = 0;
        state.beats = 0;
        state.bpm = 110;
        state.depth = 5.5;
        state.sound = false;
        refs.bpm.value = '110';
        refs.depth.value = '5.5';
        if (refs.sound) { refs.sound.checked = false; }
        refs.stage.innerHTML = chestSvg();
        update();
        applyMode();
      }

      function manualNext() {
        if (!state.reduce) { return; }
        if (state.step < 3) { setStep(state.step + 1); return; }
        if (state.step === 3 || state.step === 5) {
          state.comp += 1;
          if (state.comp >= 30) {
            state.comp = 30;
            update();
            setStep(4);
          } else {
            update();
          }
          return;
        }
        // step 4：吹气
        state.breath += 1;
        if (state.breath >= 2) {
          state.cycle += 1;
          state.comp = 0;
          state.breath = 0;
          setStep(5);
        } else {
          update();
        }
      }

      function onClick(e) {
        var chip = e.target.closest ? e.target.closest('[data-step]') : null;
        if (chip && chip !== refs.next) {
          var n = parseInt(chip.getAttribute('data-step'), 10);
          if (state.running) { pause(); }
          setStep(n);
          return;
        }
        if (e.target.closest('[data-start]')) {
          if (state.running) { pause(); } else { startRunning(); }
          return;
        }
        if (e.target.closest('[data-reset]')) { reset(); return; }
        if (e.target.closest('[data-next]')) { manualNext(); return; }
      }

      root.addEventListener('click', onClick);
      m.addCleanup(function () { root.removeEventListener('click', onClick); });

      refs.bpm.addEventListener('input', function () {
        state.bpm = parseInt(refs.bpm.value, 10) || 110;
        if (state.running) { startTicker(); }
        update();
      });
      refs.depth.addEventListener('input', function () {
        state.depth = parseFloat(refs.depth.value);
        if (isNaN(state.depth)) { state.depth = 5.5; }
        refs.stage.innerHTML = chestSvg();
        update();
      });
      refs.sound.addEventListener('change', function () {
        state.sound = !!refs.sound.checked;
        if (state.sound) {
          var ctx = ensureAudio();
          if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
            try { ctx.resume(); } catch (e) { /* 忽略 */ }
          }
        }
      });

      m.addCleanup(function () {
        stopTimers();
        if (audioCtx && typeof audioCtx.close === 'function') {
          try { audioCtx.close(); } catch (e) { /* 忽略 */ }
        }
        audioCtx = null;
      });
      m.addCleanup(watchReduce(function (isReduce) {
        state.reduce = isReduce;
        if (isReduce) { stopTimers(); }
        applyMode();
      }));

      refs.stage.innerHTML = chestSvg();
      update();
      applyMode();
      return m.cleanup;
    }
  });
})();
