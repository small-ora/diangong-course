// safety.js 占位（demo agent 按 SPEC §8 重写，保持 demo id 不变）
registerDemo('shock-path', {
  title: '触电方式演示',
  mount(el) { el.innerHTML = '<div class="dg-demo-placeholder" style="padding:24px;text-align:center;color:var(--text-dim,#666)">演示「触电方式演示」实现中…</div>'; }
});

registerDemo('tn-systems', {
  title: '接地系统对比',
  mount(el) { el.innerHTML = '<div class="dg-demo-placeholder" style="padding:24px;text-align:center;color:var(--text-dim,#666)">演示「接地系统对比」实现中…</div>'; }
});

registerDemo('rcd', {
  title: '漏电保护器原理',
  mount(el) { el.innerHTML = '<div class="dg-demo-placeholder" style="padding:24px;text-align:center;color:var(--text-dim,#666)">演示「漏电保护器原理」实现中…</div>'; }
});

registerDemo('cpr-trainer', {
  title: 'CPR 节奏训练器',
  mount(el) { el.innerHTML = '<div class="dg-demo-placeholder" style="padding:24px;text-align:center;color:var(--text-dim,#666)">演示「CPR 节奏训练器」实现中…</div>'; }
});
