// circuits.js 占位（demo agent 按 SPEC §8 重写，保持 demo id 不变）
registerDemo('ohm-law', {
  title: '欧姆定律实验室',
  mount(el) { el.innerHTML = '<div class="dg-demo-placeholder" style="padding:24px;text-align:center;color:var(--text-dim,#666)">演示「欧姆定律实验室」实现中…</div>'; }
});

registerDemo('series-parallel', {
  title: '串并联电路对比',
  mount(el) { el.innerHTML = '<div class="dg-demo-placeholder" style="padding:24px;text-align:center;color:var(--text-dim,#666)">演示「串并联电路对比」实现中…</div>'; }
});

registerDemo('ac-wave', {
  title: '交流电波形',
  mount(el) { el.innerHTML = '<div class="dg-demo-placeholder" style="padding:24px;text-align:center;color:var(--text-dim,#666)">演示「交流电波形」实现中…</div>'; }
});
