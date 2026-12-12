// ch06 漏电保护器（占位骨架，content agent 按 SPEC §5/§7/§8 重写本文件）
// 大纲（lead 规划，必须覆盖，可增小节）：
//   s1 为什么需要漏保：接地接零的局限
//   s2 工作原理：零序电流互感器矢量和（demo rcd）
//   s3 选型：≤30mA/≤0.1s，潮湿15mA级（table）
//   s4 安装：N穿过PE不穿、漏保后N不得重复接地、原有保护不得拆（warn）
//   s5 局限：不能保护两线触电（key，demo 场景）
//   s6 运行维护：每月试验按钮
// 必须引用 demo：rcd
registerChapter({
  id: 'ch06', num: 6, part: '安全篇', title: '漏电保护器',
  minutes: 20, weight: 3,
  intro: '占位导读：本章内容编写中。',
  goals: ['占位目标'],
  sections: [
    { id: 'ch06-s1', title: '占位小节', blocks: [
      { t: 'p', html: '本章内容编写中（占位）。' },
      { t: 'demo', id: 'rcd' },
    ] }
  ],
  summary: ['占位小结'],
  mnemonics: [{ text: '占位口诀' }]
});
