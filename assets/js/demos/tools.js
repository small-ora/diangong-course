// tools.js 占位（demo agent 按 SPEC §8 重写，保持 demo id 不变）
registerDemo('multimeter', {
  title: '万用表使用',
  mount(el) { el.innerHTML = '<div class="dg-demo-placeholder" style="padding:24px;text-align:center;color:var(--text-dim,#666)">演示「万用表使用」实现中…</div>'; }
});

registerDemo('megger', {
  title: '兆欧表测绝缘',
  mount(el) { el.innerHTML = '<div class="dg-demo-placeholder" style="padding:24px;text-align:center;color:var(--text-dim,#666)">演示「兆欧表测绝缘」实现中…</div>'; }
});

registerDemo('wire-colors', {
  title: '导线颜色识别',
  mount(el) { el.innerHTML = '<div class="dg-demo-placeholder" style="padding:24px;text-align:center;color:var(--text-dim,#666)">演示「导线颜色识别」实现中…</div>'; }
});

registerDemo('safety-signs', {
  title: '安全标志翻牌',
  mount(el) { el.innerHTML = '<div class="dg-demo-placeholder" style="padding:24px;text-align:center;color:var(--text-dim,#666)">演示「安全标志翻牌」实现中…</div>'; }
});
