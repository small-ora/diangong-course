// ch12 异步电动机（占位骨架，content agent 按 SPEC §5/§7/§8 重写本文件）
// 大纲（lead 规划，必须覆盖，可增小节）：
//   s1 结构：定子转子气隙
//   s2 旋转磁场与转动原理：n1=60f/p、转差率（demo motor-rotate）
//   s3 铭牌与额定值：380V约2A/kW、接法、绝缘等级（table）
//   s4 起动：直接（≤7.5kW、4~7倍）/星三角（1/3电流转矩、△运行电机、轻载）（demo star-delta）
//   s5 正反转对调两相与制动（demo forward-reverse）
//   s6 保护配置：短路+过载+失压欠压+断相（key）
//   s7 常见故障诊断：不转/嗡嗡/过热/跳闸（table）
// 必须引用 demo：motor-rotate, forward-reverse, star-delta
registerChapter({
  id: 'ch12', num: 12, part: '设备技能篇', title: '异步电动机',
  minutes: 35, weight: 3,
  intro: '占位导读：本章内容编写中。',
  goals: ['占位目标'],
  sections: [
    { id: 'ch12-s1', title: '占位小节', blocks: [
      { t: 'p', html: '本章内容编写中（占位）。' },
      { t: 'demo', id: 'motor-rotate' },
      { t: 'demo', id: 'forward-reverse' },
      { t: 'demo', id: 'star-delta' },
    ] }
  ],
  summary: ['占位小结'],
  mnemonics: [{ text: '占位口诀' }]
});
