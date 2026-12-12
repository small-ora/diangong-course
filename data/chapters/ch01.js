// ch01 电工基础知识（占位骨架，content agent 按 SPEC §5/§7/§8 重写本文件）
// 大纲（lead 规划，必须覆盖，可增小节）：
//   s1 电流电压电阻：水流类比，概念与单位（demo ohm-law）
//   s2 欧姆定律与电功率：I=U/R、P=UI=I²R=U²/R、W=Pt、1kWh=1度（formula+table）
//   s3 串联与并联：电流电压电阻规律对比（demo series-parallel + table）
//   s4 导体绝缘体半导体；常见电工材料
//   s5 电路三种状态：通路/断路/短路（warn 短路危害）
// 必须引用 demo：ohm-law, series-parallel
registerChapter({
  id: 'ch01', num: 1, part: '基础篇', title: '电工基础知识',
  minutes: 25, weight: 3,
  intro: '占位导读：本章内容编写中。',
  goals: ['占位目标'],
  sections: [
    { id: 'ch01-s1', title: '占位小节', blocks: [
      { t: 'p', html: '本章内容编写中（占位）。' },
      { t: 'demo', id: 'ohm-law' },
      { t: 'demo', id: 'series-parallel' },
      { t: 'quiz', qids: ['q0001', 'q0002'] },
    ] }
  ],
  summary: ['占位小结'],
  mnemonics: [{ text: '占位口诀' }]
});
