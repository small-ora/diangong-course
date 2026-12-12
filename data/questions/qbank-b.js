// 题库B占位（quiz-b 重写：ch09–ch17，q0200–q0399，≥160题，判断≥90单选≥70）
registerQuestions([
  { id: 'q0200', type: 'judge', chapter: 'ch09', stem: '成人心肺复苏胸外按压频率应为每分钟 100~120 次。', answer: true, explain: '按压频率 100~120 次/min、深度 5~6cm、按压与通气比 30:2，过快过慢都会降低复苏效果。', difficulty: 1 },
  { id: 'q0201', type: 'single', chapter: 'ch16', stem: '特种作业操作证一般每（ ）年复审一次。', options: ['1', '2', '3', '6'], answer: 2, explain: '操作证有效期 6 年，每 3 年复审一次；连续从事本工种 10 年以上且无违法，经同意可延长至每 6 年一次。', difficulty: 1 }
]);
