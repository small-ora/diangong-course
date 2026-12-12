// 题库A占位（quiz-a 重写：ch01–ch08，q0001–q0199，≥160题，判断≥90单选≥70）
registerQuestions([
  { id: 'q0001', type: 'judge', chapter: 'ch01', stem: '根据欧姆定律，导体中的电流与导体两端电压成正比，与导体电阻成反比。', answer: true, explain: '欧姆定律 I=U/R：电压越大电流越大，电阻越大电流越小，这是电路分析的基本规律。', difficulty: 1 },
  { id: 'q0002', type: 'single', chapter: 'ch01', stem: '电流的单位是（ ）。', options: ['伏特', '安培', '欧姆', '瓦特'], answer: 1, explain: '电流单位安培(A)，电压单位伏特(V)，电阻单位欧姆(Ω)，功率单位瓦特(W)，注意区分。', difficulty: 1 }
]);
