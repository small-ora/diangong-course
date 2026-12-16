# SPEC v1 — 低压电工考证互动课程网站

- 任务级别：**L2**（跨模块、>3 文件、新增 CI 配置）；含 **L3 要素：部署链路**（GitHub Pages）。
  部署与 push 已获用户在任务中明确授权（"上传到我的 github 仓库，然后自动部署成网页"）。
- SPEC 确认门禁：实现开工前需用户确认本 SPEC（与"开通 flash 子代理模型"一并确认）。
- 实现模型：用户指定 deepseek-v4.1-flash-1017 子代理（待授权）；lead 负责调度、共享文件、集成、审查处置与部署。

## 1. 背景与目标

用户报名低压电工（特种作业操作证）培训，官方视频冗长枯燥。做一个**精美、好操作、信息完善、讲解细致、
带交互动画**的中文自学课程网站，部署到 GitHub Pages 随时访问（手机为主）。

目标（一句话）：17 章结构化课程 + 16 个交互动画 + ≥320 题带解析题库 + 模拟考试/错题本/进度/口诀/搜索，
纯静态零依赖，push 后 Actions 自动部署，线上 URL 可访问。

## 2. 非目标

- 不做账号体系/用户注册；不收集任何个人信息（进度仅存本机 localStorage）；不做视频；不做付费内容。
- **v1.1 修订**：提供**可选**的多设备同步（家里服务器 Go+SQLite（Docker），无账号，同步码即凭证，可随时关闭），
  同步失败不影响本地学习。除此唯一端点和用户主动开启的同步外，无其他后端/外联。
- 不引入任何外部 CDN（字体/JS 库/图标库全部本地或内联；中国大陆访问 GitHub Pages 可能较慢，**资源**必须零外链，
  唯一例外是 §14 的同步 API 端点）。
- 不引入构建步骤与 npm 依赖：原生 HTML/CSS/JS，`python3 -m http.server` 即可预览。
- 不承诺押题命中率；不编造法规条文号与精确统计数据（不确定处用定性表述）。
- 不做多语言；不做 PWA Service Worker（避免缓存更新问题）。

## 3. 技术架构

- 单页应用，hash 路由：`#/`、`#/chapter/ch01`、`#/exam`、`#/wrong`、`#/mnemonics`、`#/search?q=...`。
- 数据即代码：章节/题目/演示均为 JS 文件，调用全局注册函数写入 `window.DG`；无 fetch、无 JSON 加载，`file://` 直开也能用。
- 渲染器按 block 类型渲染（见 §5），内容作者不写整页 HTML，只写结构化数据 + 受限内联 HTML。
- 动画：SVG + CSS animation/transition + requestAnimationFrame；全部可控（播放/暂停/重置），尊重 `prefers-reduced-motion`。
- 持久化：localStorage 键 `dg.v1`（进度/错题/考试历史/主题/最后学习章节）。
- 图标：内联 SVG（统一 2px 描边线性风格），禁止用 emoji 当结构图标。

## 4. 文件清单与写所有权（并行子代理互不重叠）

| 路径 | Owner | 说明 |
| --- | --- | --- |
| `index.html` | lead 建骨架；ui 可改 DOM 但**必须保留全部 script 标签与顺序** | 聚合入口 |
| `assets/css/style.css` | **ui** | 设计系统 + 全部样式 |
| `assets/js/app.js` | **ui** | 注册函数/路由/渲染器/练习考试引擎/进度/错题/搜索/主题 |
| `tools/validate.mjs` | **ui** | 校验脚本（§10） |
| `data/chapters/ch01..ch06.js` | **content-a** | 每文件一章 |
| `data/chapters/ch07..ch12.js` | **content-b** | 同上 |
| `data/chapters/ch13..ch17.js` | **content-c** | 同上 |
| `data/questions/qbank-a.js` | **quiz-a** | ch01–ch08 题目，id `q0001`–`q0199` |
| `data/questions/qbank-b.js` | **quiz-b** | ch09–ch17 题目，id `q0200`–`q0399` |
| `assets/js/demos/circuits.js` | **demo-a** | ohm-law / series-parallel / ac-wave |
| `assets/js/demos/safety.js` | **demo-b** | shock-path / tn-systems / rcd / cpr-trainer |
| `assets/js/demos/motor.js` | **demo-c** | motor-rotate / self-lock / forward-reverse / star-delta / two-way-switch |
| `assets/js/demos/tools.js` | **demo-d** | multimeter / megger / wire-colors / safety-signs |
| `README.md` `docs/*` `.github/workflows/deploy-pages.yml` `.gitignore` | **lead** | 共享文件 |

加载顺序（index.html 固定）：`app.js` → ch01…ch17 → qbank-a → qbank-b → circuits → safety → motor → tools。
`app.js` 先定义注册函数，`DOMContentLoaded` 后初始化（此时全部数据已注册）。

## 5. 数据契约（冻结，改动需 lead 批准并升 SPEC 版本）

### 5.1 注册 API（app.js 提供）

```js
window.DG = { chapters: [], questions: [], demos: {} };
window.registerChapter(chapterObj);        // push 到 DG.chapters
window.registerQuestions(arrayOfQuestion); // concat 到 DG.questions
window.registerDemo(id, { title, mount(el) {} }); // DG.demos[id] = def
```

### 5.2 章节对象

```js
registerChapter({
  id: 'ch01', num: 1, part: '基础篇',      // part ∈ 基础篇|安全篇|设备技能篇|考试篇
  title: '电工基础知识', minutes: 25, weight: 3, // weight 1..3 考试重要度
  intro: '一句话导读（40~80字）',
  goals: ['学完你能…', '…'],               // 3~5 条
  sections: [{ id: 'ch01-s1', title: '…', blocks: [ /* 见 5.3 */ ] }],
  summary: ['本章小结条目（html）', '…'],   // 3~6 条
  mnemonics: [{ title: '可选', text: '口诀/记忆技巧（html）' }] // ≥1 条
});
```

### 5.3 block 类型（渲染器必须全部支持）

| t | 字段 | 渲染 |
| --- | --- | --- |
| `p` | html | 正文段落；内联允许 `<b> <i> <sub> <sup> <code> <br> <span class>` |
| `h3` | text | 小节内三级标题 |
| `list` | items[html], ordered? | 无序/有序列表 |
| `table` | head[], rows[][], caption? | 响应式表格（移动端横向滚动） |
| `key` | title?, html | 考点卡（琥珀色，"考点"徽标） |
| `warn` | title?, html | 安全警告卡（红色） |
| `tip` | title?, html | 记忆技巧/经验卡（绿色） |
| `formula` | html, note? | 公式卡（等宽字体居中） |
| `svg` | html, caption? | 内联 SVG 图（可含 SMIL/CSS 动画；viewBox 自适应） |
| `demo` | id, caption? | 挂载 DG.demos[id]，带标题栏与说明 |
| `quiz` | qids[] | 内联随堂练习（即时反馈+解析） |
| `steps` | items[{title, html}] | 编号流程卡（操作步骤） |

内容量要求：每章 4~8 个 section、正文 ≥2000 字（不含表格）、≥2 个 `key`、≥1 个 `warn`、
≥1 个 `table` 或 `svg`、≥1 个 `demo` 引用（ch16/ch17 可用 quiz/steps 替代 demo）、章末 quiz 引用本章 ≥4 题。
讲解风格：先讲"是什么/为什么"，再给考点与口诀；多用生活类比；把官方教材的书面语翻译成大白话，但术语准确。

### 5.4 题目对象

```js
{ id:'q0001', type:'judge', chapter:'ch01',
  stem:'题干（html）',
  answer:true,                  // judge: true=正确 false=错误
  explain:'解析：为什么对/错，错在哪（≥25字）', difficulty:1 }
{ id:'q0100', type:'single', chapter:'ch01',
  stem:'题干', options:['A选项','B选项','C选项','D选项'],
  answer:2,                     // 0..3
  explain:'…', difficulty:2 }
```

题库要求：总量 ≥320（判断 ≥180、单选 ≥140）；每章 ≥10 题；每章单选 ≥4；
难度分布 1:2:3 ≈ 4:4:2；题干/选项/解析不得互相矛盾；答案必须正确（对照 §7 事实锚点）；
禁止"以上都对/都不对"类选项；判断题错误项要写出**具体错因**。id 全局唯一、按文件分配区间。

### 5.5 演示 API 与通用要求

`registerDemo(id, { title, mount(el) })`：mount 内自建 DOM；样式用注入 `<style>`，选择器一律以
`.dg-demo-<id>` 前缀 scoped；颜色只用 §6 设计变量；容器宽度 100%，SVG 用 viewBox 缩放。
每个演示必须：有明确交互控件（按钮/滑杆/开关，触控目标 ≥44px）；动画可暂停/重置；
`prefers-reduced-motion` 时呈现静态分步模式（按钮手动推进）；mount 重复调用不泄漏定时器
（返回 cleanup 或在重建前 clearInterval/cancelAnimationFrame）；无 console 报错。

## 6. 设计系统（ui 落地，demo 作者引用变量）

风格：现代专业"电力蓝"学习仪表盘（成人职教，**不用**儿童化 claymorphism/Comic 字体——
ui-ux-pro-max 数据集两次检索均返回儿童教育风格，经评估不适合本产品，改用下述定向方案；
保留其"进度用主色、成就/警示用琥珀橙"的配色思想与全部通用 UX 门禁）。

CSS 变量（light / dark 双主题，`html[data-theme="dark"]` 切换，默认跟随系统）：

```
--bg:#F5F7FB  --bg-soft:#EDF1F8  --card:#FFFFFF  --card-2:#F8FAFD
--text:#0F172A  --text-dim:#51607A  --border:#DCE3EE
--accent:#2563EB  --accent-soft:#E3ECFD  --amber:#B45309  --amber-soft:#FDF0DC
--ok:#15803D  --ok-soft:#E2F4E8  --danger:#B91C1C  --danger-soft:#FBE7E7
--radius:14px  --shadow:0 1px 2px rgba(15,23,42,.06),0 8px 24px rgba(15,23,42,.07)
--sidebar-w:288px
dark: --bg:#0B1220 --bg-soft:#0E1729 --card:#121C30 --card-2:#182338
      --text:#E6ECF7 --text-dim:#9AA9C4 --border:#24324E --accent:#5B8DEF
      --accent-soft:#1B2A4A --amber:#F0B25E --amber-soft:#3A2C14
      --ok:#5BD08A --ok-soft:#12301F --danger:#F08A8A --danger-soft:#3A1A1A
```

字体：`-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC",sans-serif`；
正文 16px/1.75，标题层级分明；公式/代码 `ui-monospace,Consolas,monospace`。
正文对比度 ≥4.5:1（两主题分别校验）；焦点可见；过渡 150~300ms；卡片 hover 轻抬升不改变布局边界。

布局：桌面固定左侧栏（课程目录树：篇→章，含进度点与分钟数）+ 顶栏（搜索框、主题切换、模拟考入口）+ 内容区（max-width 880px）；
≤1024px 侧栏变抽屉（汉堡按钮+遮罩）；≤640px 单列、表格横滚、考试答题卡可折叠。
首页：hero（课程名+考试信息 chips+继续学习按钮）、总进度环、四篇卡片（章列表+进度）、快捷入口（模拟考/错题本/口诀）、考试须知卡。
章节页：面包屑、目标卡、右侧浮动小节目录（宽屏）、blocks、章末练习、上一章/下一章、"标记已学完"。
微动效：IntersectionObserver 卡片入场 stagger（reduced-motion 关闭）；阅读进度条；答题对错即时反馈动画。

## 7. 事实锚点（内容必须遵守；审查以此为准；不确定处定性表述，不得编造）

1. 安全电压额定等级：42/36/24/12/6V；一般场所行灯 ≤36V；潮湿、金属容器内等特别危险环境 ≤12V。
2. 工频 50Hz 交流最危险；感知电流约 1mA，摆脱电流约 10mA，致命（室颤）电流约 50mA；人体电阻一般按 1000~2000Ω 估；左手→脚路径最危险（过心脏）。
3. 触电分直接接触（单相/两线）与间接接触（故障外壳带电）；两线触电承受线电压最危险。跨步电压：室内不得接近故障点 4m 内、室外 8m 内；已处于危险区用单脚跳或双脚并拢跳出。
4. 脱离电源五法：拉（开关）、切（绝缘柄工具剪线）、挑（干燥木竹挑线）、拽（干燥衣物单手拖）、垫（塞干木板绝缘）；救护人不得徒手接触触电者皮肤；高压须通知停电并用相应电压等级绝缘棒。
5. CPR（成人）：判断意识呼吸 ≤10s；呼救并取 AED/拨 120；按压位置胸骨下半段（两乳头连线中点）；深度 5~6cm；频率 100~120 次/min；按压:通气=30:2；每次吹气约 1s 见胸廓起伏；按压后胸廓充分回弹；中断 <10s；黄金 4 分钟；不得轻易放弃、不得给触电者打强心针；AED 到达立即使用。
6. 接地系统：TN-C（N/PE 全程合一 PEN）、TN-S（全程分开，三相五线）、TN-C-S（前段合一后段分开；分开后 N 不得再接地或与 PE 合并）；TT（外壳单独接地，必须配漏保）；IT（电源不接地或经阻抗接地，用于连续性要求高场所）。PE 线上严禁装开关/熔断器；PE 不得穿过漏保零序互感器，N 必须穿过。
7. 接地电阻：变压器中性点工作接地 ≤4Ω（容量 ≤100kVA 时 ≤10Ω）；保护接地 ≤4Ω；重复接地 ≤10Ω；防雷接地 ≤10Ω；防静电接地 ≤100Ω。
8. 漏保：直接接触保护额定漏电动作电流 ≤30mA、动作时间 ≤0.1s；潮湿/手持工具等选 15mA 级；每月按试验按钮检查；**漏保不能保护两线（相间）触电**；装漏保后原有接地/接零保护不得拆除；漏保后 N 不得重复接地。
9. 导线颜色：L1 黄、L2 绿、L3 红、N 淡蓝、PE 黄绿双色（黄绿双色线只能作 PE）；插座左零右火（面对插座）、三孔上接地；开关必须控相线；螺口灯头相线接中心端子、零线接螺纹壳。
10. 绝缘电阻：低压设备/线路 ≥0.5MΩ（500V 兆欧表）；手持电动工具 I 类 ≥2MΩ、II 类 ≥7MΩ、III 类 ≥1MΩ。兆欧表 L 线路/E 接地/G 屏蔽；摇速约 120r/min，1min 后读数；测前测后被测物放电；严禁带电测量；使用前开路试验指 ∞、短路试验指 0。
11. 万用表：测电阻必须断电放电、严禁带电测电阻；量程不明先选最大；用完拨交流电压最高档或 OFF；测电流串联、测电压并联。钳形表：不断开电路测电流，先大量程，单根导线置钳口中央。
12. 低压电器：熔断器主作短路保护（电动机回路熔体额定电流取电机额定 1.5~2.5 倍）；热继电器作过载保护（双金属片，不能作短路保护）；接触器频繁通断主电路、有失压/欠压释放保护（不能作过载保护）；断路器兼具过载+短路（部分带欠压）保护；自锁=自身辅助常开触点并联启动按钮；互锁=对方辅助常闭触点串入本方线圈回路；按钮启动绿常开、停止红常闭。
13. 电动机：同步转速 n1=60f/p（p 极对数），50Hz 下 2 极 3000、4 极 1500、6 极 1000r/min，额定转速略低（转差率约 2%~6%）；380V 电机额定电流约 2A/kW；直接起动电流为额定 4~7 倍，小容量（一般 ≤7.5kW）可直接起动；星-三角起动：起动电流与转矩均为直接起动的 1/3，仅适用正常运行为 △ 接法的电机、轻载/空载起动；正反转=对调任意两相；保护配置：短路（熔断器/断路器）+过载（热继电器）+失压欠压（接触器）。
14. 电气火灾：成因短路/过载/接触电阻过大/漏电/电火花电弧；先断电后灭火；带电灭火用 CO2、干粉，严禁水/泡沫（普通水枪）；CO2 防冻伤（不触金属喇叭筒）防密闭空间窒息；剪断电线时用绝缘工具、不同相线在不同部位剪断防短路。
15. 防雷：防直击雷=接闪器（针/线/网/带）+引下线+接地装置；防雷电波侵入=避雷器；雷雨天远离避雷针与引下线、不在树下避雨、室内关门窗防球雷、不用有线电话。防静电：接地泄漏、增湿、抗静电剂、静电消除器；油罐车拖地铁链/导电橡胶拖地带。
16. 安全用具：绝缘手套/靴/垫/毯、验电器、携带型接地线、标示牌、安全帽、绝缘棒/夹钳；绝缘手套、绝缘靴、验电器预防性试验每 6 个月一次，绝缘棒每年一次；验电前先在有电设备上验证验电器良好；接地线先接接地端后接导体端，拆除相反，用专用线夹不得缠绕。
17. 停电检修四步：停电→验电→装设接地线→悬挂标示牌和装设遮栏。标示牌四类：禁止（红，如"禁止合闸，有人工作"）、警告（黄，如"止步，高压危险"）、指令（蓝，如"必须戴安全帽"）、提示（绿，如"在此工作"）。
18. 法规：《安全生产法》方针"安全第一、预防为主、综合治理"；从业人员有权拒绝违章指挥和强令冒险作业；特种作业人员必须持证上岗；操作证有效期 6 年、每 3 年复审一次（连续从事本工种 10 年以上且无违法，经同意可延至每 6 年一次）；复审在期满前 60 日内提出申请；报考条件：年满 18 周岁且不超过法定退休年龄、体检合格、初中及以上文化程度；发证机关为应急管理部门；理论与实操均 80 分合格；理论考试一般 100 题（判断+单选）每题 1 分、80 分及格、时长以当地通知为准（常见 90 分钟）。
19. 实操考试科目：科目一安全用具使用（仪表/绝缘用具/标示牌）；科目二安全操作技术（电动机单向连续运转、正反转、导线连接与绝缘恢复、照明线路）；科目三作业现场安全隐患排除；科目四应急处置（触电急救/CPR、电气灭火）。
20. 导线连接：铜铝连接必须用铜铝过渡接头/线夹（防电化学腐蚀）；连接方式压接/焊接/螺栓连接；接头不得承受拉力；管内导线不得有接头（接头放接线盒）；绝缘恢复用绝缘带半叠包缠 ≥2 层。
21. 照明：白炽灯/卤钨灯高温远离可燃物；荧光灯需镇流器与启辉器；LED 节能；室内灯具距地一般 ≥2.5m；两地控制用两只单刀双掷开关。
22. 电路：I=U/R；串联电流相等、电压按阻值分配、R=R1+R2；并联电压相等、电流按阻值反比分配、1/R=1/R1+1/R2；P=UI=I²R=U²/R；W=Pt（1kWh=1 度）；正弦交流 Um=√2·U（220V 峰值≈311V）；三相四线制线电压=√3×相电压（380=√3×220）；cosφ=P/S，提高功率因数并联电容器。
23. 电子：二极管单向导电（正偏导通反偏截止）；整流半波/全波/桥式；稳压二极管工作在反向击穿区稳压；三极管放大/开关；晶闸管可控整流。
24. 触电急救补充：触电者"假死"状态须持续 CPR 直到医护接手；移至通风干燥处保暖；神志清醒者就地安静休息并观察。
25. 低压带电作业：须审批+专人监护；用绝缘工具、站干燥绝缘物上、穿长袖衣戴手套安全帽；防止相间与相对地短路（邻近带电体绝缘遮蔽）。

## 8. 交互动画规格（16 个，全部 §5.5 通用要求）

### circuits.js（demo-a）
- **ohm-law** 欧姆定律实验室：滑杆 U(0~220V)/R(10~1000Ω)；SVG 电路（电源-电阻-电流表）电子点沿导线流动，速度∝I；实时显示 I=U/R、P=UI；暂停/重置。
- **series-parallel** 串并联对比：切换串联/并联；两只灯泡+支路开关；亮度∝实际功率；显示总电阻/各支路电流；断路时灯灭、电流为 0。
- **ac-wave** 交流电波形：左侧旋转相量→右侧正弦轨迹 u=311sin(100πt)；滑杆频率/幅值；显示有效值=峰值/√2、周期、频率；标注 50Hz 工频。

### safety.js（demo-b）
- **shock-path** 触电方式演示：选择单相/两线/跨步电压场景；人体 SVG 上电流动画路径；显示承受电压（220/380V）与估算电流、危险等级；跨步电压场景展示 4m/8m 禁区与单脚跳撤离。
- **tn-systems** 接地系统对比：TN-C/TN-S/TN-C-S/TT 四个标签页；变压器→线路→设备外壳 SVG；"模拟碰壳漏电"按钮动画故障电流路径（经 PE 回源 vs 经人体）；TN-C 增加"PEN 断线"场景演示外壳带电危险。
- **rcd** 漏保原理：零序互感器中 L/N 电流箭头平衡动画；漏电滑杆 0~50mA；≥30mA 触发脱扣动画（开关断开、计时 ≤0.1s）；复位按钮；"试验按钮"说明每月检查；两线触电场景演示漏保不动作（重要考点）。
- **cpr-trainer** CPR 节奏训练器：分步引导（判断意识→呼救 120→30 次按压→2 次吹气循环）；节拍器 100~120bpm 视觉节拍+计数（可选 WebAudio 提示音，默认关闭）；按压深度指示 5~6cm；开始/暂停/重置；reduced-motion 用手动"下一步"。

### motor.js（demo-c）
- **motor-rotate** 旋转磁场：三相绕组 SVG+三相信号条；合成磁场箭头旋转、转子跟随（转差滑杆）；极对数 1/2/3 切换→n1=3000/1500/1000r/min 实时公式。
- **self-lock** 接触器自锁控制：SB1 停止/SB2 启动按钮可按下；KM 线圈得电→主触头闭合电机转、辅助常开闭合自锁（高亮"松开 SB2 仍保持"）；FR 过载按钮触发跳闸；点动/连续切换对比；电流动画路径。
- **forward-reverse** 正反转互锁：正转/反转/停止按钮；KM1/KM2 主触头换相动画（对调两相高亮）；电气互锁常闭触点高亮；同时按下演示互锁防相间短路。
- **star-delta** 星三角起动：KM/KMY/KMΔ 三接触器状态动画；绕组 Y→△ 重接 SVG；起动/运行电流与转矩对比条（1/3 关系）；时间继电器自动切换+手动步进；说明仅适用 △ 运行电机。
- **two-way-switch** 两地控制一盏灯：两只单刀双掷开关均可点击切换；相线经旅行线到灯的通断路径动画；任一开关都能开/关灯；标注正确接法（开关控相线）。

### tools.js（demo-d）
- **multimeter** 万用表使用：档位旋钮（OFF/交流V/直流V/Ω/A）；表笔点击测试点（电池/电阻/插座）；档位正确→读数；带电测电阻→红色警告"严禁带电测电阻"；量程选择提示先大后小；用完归位交流最高档/OFF 提醒。
- **megger** 兆欧表测绝缘：步骤条（断电放电→选 500V 表→开路/短路试验→接 L/E/G→摇测 120r/min→1min 读数→放电）；摇柄按住/点击加速动画+指针摆动；读数与 0.5MΩ 判定合格/不合格；带电测量→警告。
- **wire-colors** 导线颜色识别：黄/绿/红/淡蓝/黄绿双色导线卡片→点击匹配 L1/L2/L3/N/PE；PE 黄绿条纹动画；计分与重玩；附插座"左零右火上接地"接线小练习。
- **safety-signs** 安全标志翻牌：SVG 绘制禁止（红圈斜杠）/警告（黄三角）/指令（蓝圆）/提示（绿方）标志卡（禁止合闸、止步高压危险、必须戴安全帽、在此工作等 ≥8 张）；翻牌看名称+使用场景；测验模式：看标志选类别。

## 9. UI 页面与功能规格（ui）

- **首页**：hero+考试信息 chips（100 题/80 分及格/证 6 年 3 年复审）、总进度环（已学章数/17）、四篇章节卡（进度点、分钟、重要度★）、快捷入口、继续学习（上次章节）、考试须知与免责声明。
- **章节页**：§6 布局；blocks 全类型渲染；demo 挂载失败显示占位错误卡（不白屏）；章末"本章练习"（本章全部题，练习模式：即时反馈+解析+计入错题本）；"标记已学完"按钮+滚动到底自动提示；上一章/下一章导航；小节锚点目录。
- **模拟考试**：开始页说明（100 题=判断 60+单选 40、90 分钟、80 及格、可标记待检查）→ 考试界面（倒计时、题号答题卡网格、标记、上一题/下一题、交卷二次确认）→ 成绩页（分数/是否及格/用时、逐题回顾含解析、错题自动入错题本、再考一次）。考试历史存最近 10 次。
- **错题本**：按章分组、错误次数、练习模式（答对一次标记"已掌握"可移除，答错保留并+1）、清空需确认；空态引导。
- **口诀速记**：汇总全部章 mnemonics + key 卡摘要，按篇分组，支持打印样式。
- **搜索**：顶栏输入→`#/search?q=`；对章节标题/小节标题/正文/key 全文检索，结果带上下文摘要与跳转锚点；无结果提示。
- **通用**：主题切换持久化；移动端抽屉侧栏；返回顶部；toast 反馈；404 路由回首页；键盘可达（焦点可见、按钮语义化）；`prefers-reduced-motion` 全局降级；所有文案简体中文。

## 10. 验证（VALIDATION）

- `VALIDATION_QUICK`：`node --check <改动的js>` + `node tools/validate.mjs`（退出码 0）。
- `VALIDATION_FULL`：QUICK + Playwright（playwright-core 1.51.1 复用 `/root/amazonProject/amazon-font/node_modules/.pnpm/...`，浏览器 `/root/amazonProject/.ai/bins/chrome`，Chromium 134）冒烟：
  本地 `python3 -m http.server` 起服务；访问全部 6 类路由；console error=0；
  逐个挂载 16 demo 无异常；考试全流程自动化（开始→答 3 题→交卷→成绩页→错题本出现记录）；
  375px 视口无横向溢出；深色模式截图；证据截图存 `.ai/diangong-course/evidence/`。
- `tools/validate.mjs` 检查项（node 内置模块，无依赖）：
  1) 用 stub `window/document` 加载全部 data/demos JS（vm 沙箱），收集注册结果；
  2) 17 章齐全、id/num 连续、part 合法、每章 section≥4、正文字数≥2000、key≥2、warn≥1、mnemonics≥1；
  3) 题目 ≥320（判断≥180/单选≥140）、id 唯一、chapter 引用存在、每章≥10 题且单选≥4、answer 类型合法、explain≥25 字、single 选项=4；
  4) 16 demo id 全部注册；章节引用的 demo id 与 quiz qids 全部存在；
  5) index.html script 清单与文件一一对应；
  6) 零外链：index/css/js/data 中不得出现 `http(s)://` 资源引用（README/docs 除外；数据内法规名称等纯文本除外——只检查 src/href/@import/url()/fetch 形态）；
     **v1.2 白名单**：仅允许同步端点 `https://dgsync.zhencheng.win`（见 §14），其余仍 FAIL。
  7) 输出统计摘要（章/题/demo 计数、字数）与逐项 PASS/FAIL，任一 FAIL 退出码 1。

## 11. 部署（lead 执行，已获用户授权）

1. `gh repo create small-ora/diangong-course --public --source . --push`（先合入 main：feat/course-site → main，--no-ff）。
2. Pages 启用 Actions 源：`gh api repos/small-ora/diangong-course/pages -X POST -f build_type=workflow`。
3. `.github/workflows/deploy-pages.yml`：push main + workflow_dispatch；permissions contents:read pages:write id-token:write；
   concurrency group pages；job：checkout@v4 → setup-node@v4(node 20) → `node tools/validate.mjs`（门禁）→ configure-pages@v5 → upload-pages-artifact@v3(path '.') → deploy-pages@v4。
   （CI checkout 不含 gitignore 的 .ai/，产物干净。）
4. 验证：`gh run watch` 成功；`curl -sI https://small-ora.github.io/diangong-course/` 200；抓取首页 HTML 含课程标题；
   再推一个小提交验证自动触发第二次部署（可选）。
5. 回滚：Pages 重新部署上一 commit（revert + push 即自动回滚）；仓库可整库删除需用户另行授权（token 无 delete_repo）。

## 12. AC（验收标准，全部可观察可验证）

| # | AC | 验证方式 |
| --- | --- | --- |
| AC1 | 17 章齐全，每章≥4 节、正文≥2000 字、key≥2、warn≥1、口诀≥1 | validate 项 2 |
| AC2 | 题库≥320（判≥180/单≥140），每章≥10 题含≥4 单选，逐题解析≥25 字，答案合法 | validate 项 3 |
| AC3 | 16 demo 全注册且被章节引用；每个可交互、动画可控、无报错 | validate 项 4 + Playwright 逐 demo 挂载 |
| AC4 | 模拟考试全流程可用，错题自动入本 | Playwright 考试流程脚本 |
| AC5 | 进度/错题/主题刷新后保留 | Playwright reload 断言 localStorage 与 UI |
| AC6 | 375px 无横向溢出、抽屉可用、深色模式对比度达标 | Playwright 视口截图+scrollWidth 断言 |
| AC7 | 零外部网络依赖 | validate 项 6 + Playwright 拦截外部请求计数=0 |
| AC8 | 全部 JS 语法通过、validate 退出码 0 | node --check / validate |
| AC9 | 6 类路由渲染正常、console error=0、截图留证 | Playwright 冒烟 |
| AC10 | 仓库创建+push 成功、Actions 部署成功、线上 URL 200 且内容正确 | gh run list / curl |
| AC11 | 内容准确性：事实锚点抽查+独立审查无 P0/P1 | reviewer + lead 抽查记录 |
| AC12 | reduced-motion 降级可用 | CSS 检查 + Playwright emulateMedia |

## 13. 风险与对策

- **内容准确性**（最大风险）：§7 事实锚点强制约束 + 独立 reviewer 逐锚点抽查 + lead 终审抽查；不确定处定性表述。
- **flash 模型未授权**：等待用户开通；期间 lead 完成 SPEC/骨架/部署配置（不写实现代码）。
- **并行写冲突**：文件所有权表（§4）互不重叠；共享文件 lead 统一改；validate 兜底集成一致性。
- **子代理产出质量/偷懒**：每代理 prompt 附完整契约+验收自查清单；集成时 validate+浏览器实测，不达标退回重做。
- **国内访问 Pages 慢**：零外链、总体积控制（目标 <1.5MB）、系统字体。
- **localStorage 隐私**：仅存学习数据，无个人信息；README 说明。

## 14. 多设备进度同步（v1.2，2026-12-15）

> **2026-12-16 暂停**：用户要求停止 170 上的 Docker 后端（「docker 不能跑在 170 上」），选择「同步先停着」。站点已隐藏「多设备同步」入口（`SYNC_FEATURE_ENABLED=false`），暂停期间不发任何同步请求，本机数据不受影响；服务端代码、镜像迁移包（`/root/1/dgsync/dg-sync-image.tar.gz`）与本节契约保留。恢复步骤见 `server/README.md`（加载镜像到其它 Docker 主机 → Tunnel 的 `dgsync` Public Hostname 指过去 → 前端开关改回 `true` 并部署）。

> 用户 2026-12-15 选择「自动同步」方案；因家里已有服务器与 Cloudflare Tunnel，最终改为**家里服务器部署**（数据留在家、无需 Cloudflare API Token）。
> 端点 `https://dgsync.zhencheng.win`（Cloudflare Tunnel → `192.168.31.170:8787`）；后端 **Go + SQLite**，Docker 运行在 170。
> 本节是对 v1 非目标与零外链约束的**受控修订**，其余契约不变。

### 14.1 架构与边界

- 同步服务：家里服务器 170 上的 Docker 容器 `dg-sync`（Go 单二进制 + SQLite，`FROM scratch` 镜像约 10MB），只监听 LAN `192.168.31.170:8787`；
  对外经现有 Cloudflare Tunnel 暴露为 `https://dgsync.zhencheng.win`（不开放公网端口、不需要 Cloudflare API Token）。代码在 `server/`；
  `worker/` 为研究阶段的 Cloudflare Worker + D1 备选实现（未部署，保留作参考）。
- 该端点是**唯一允许的外部请求**（validate 项 6 白名单，§10）；其余资源仍零外链、零第三方依赖。
- 站点继续离线优先：localStorage `dg.v1` 是唯一真相源，同步只做合并；同步失败/关闭/家里服务离线时本地功能完全不受影响。
- 同步标识：10 位 base32（`A–Z2–7`）随机「同步码」，存 localStorage `dg.sync`。同步码即凭证，**无账号、无密码、无个人信息**。
- 同步数据：`completed` / `wrong` / `history` / `lastChapter`（**不含** theme、不含任何个人信息）。
- 关闭同步后不再发请求；服务端副本保留 180 天（每小时清理 `state.updated_at` 早于 180 天者、`rate` 早于 48 小时者）；每日自动备份到 `/backups`（保留 14 份）。

### 14.2 API 契约（冻结）

| 方法/路径 | 请求 | 响应 |
| --- | --- | --- |
| `GET /api/pull?key=K` | key=10 位 base32 | `200 {ok:true, rev:int, data:object\|null, updatedAt:int}`；无记录 `rev:0, data:null` |
| `POST /api/push` | JSON `{key, baseRev:int, data:object}` | `200 {ok:true, rev:int}`；`baseRev` 与存储 rev 不符 → `409 {ok:false, conflict:true, rev, data}` |
| `OPTIONS /api/*` | 预检 | `204` + CORS 头 |
| 错误 | — | `400` 参数/JSON 非法；`413` 请求体 >64KB；`405` 方法不允许；`429` 频率超限；`500` 存储错误 |

- 存储：SQLite（WAL）表 `state(k TEXT PRIMARY KEY, rev INTEGER, data TEXT, updated_at INTEGER)` 与 `rate(k, hour, n)`；
  首次写入 `INSERT ... ON CONFLICT DO NOTHING`，递增 `UPDATE ... WHERE k=? AND rev=?`，changes=0 → 409 返回当前行；
  无记录且 `baseRev>0` → 409 `rev:0, data:null`。单连接串行 + 事务，按 baseRev 原子判重，防并发覆盖。
- 清理与备份：服务启动时及每小时清理过期数据；每日 04:00 UTC 左右 `VACUUM INTO` 备份并轮转保留 14 份；`healthz` 供容器健康检查。
- CORS：仅允许站点源（生产 `https://diangong.zhencheng.win`；本地开发源由容器变量 `ALLOWED_ORIGINS` 控制）。
- 头：`Cache-Control: no-store`、`Content-Type: application/json; charset=utf-8`、`X-Content-Type-Options: nosniff`、`Vary: Origin`。
- 请求体上限 64KB；key 必须匹配 `^[A-Z2-7]{10}$`；rev 单调递增。
- 限流（防滥用）：每同步码每小时最多 120 次请求（pull/push 共享），超限 429 + `Retry-After`。
- 隐私：服务端只存学习进度 JSON，不记录 IP/UA/同步码请求日志，不存任何可识别个人的信息。

### 14.3 合并语义（客户端，纯函数）

- `completed`：并集；同一章保留**较早**完成时间戳；
- `wrong`：按 qid 合并，`n` 取较大值、`at` 取较晚值；
- `history`：按 `(at, score, total)` 去重合并，保留最近 10 条；
- `lastChapter`：本机为空则取远端，否则保留本机（“最后阅读”属本机体验）；
- `theme`：不同步（各设备独立）。
- 冲突（409）：先把远端合并进本地，再以服务端 rev 重推，最多 3 次；仍失败则保留本地并在 UI 提示“稍后自动重试”。

### 14.4 同步时机与降级

- 页面初始化后（同步已开启）拉取一次并合并；本地变更后 2.5s 防抖推送；页面隐藏 `pagehide` 时尽力冲刷。
- 网络失败：状态显示“离线”，退避重试（15s/30s/60s/300s 封顶），`online` 事件立即重试；不阻塞任何学习功能。
- 延迟：同步延迟主要来自 2.5s 防抖与失败退避；家里服务离线/断网时自动重试，恢复后补同步。
- 可用性：家里服务器/宽带离线期间不能同步（本地学习不受影响）；服务端数据由 SQLite 备份覆盖。

### 14.5 追加 AC

| # | AC | 验证方式 |
| --- | --- | --- |
| AC13 | 两台设备使用同一同步码可同步进度/错题/考试历史；并发冲突不丢数据（合并语义生效） | 线上双上下文 + 真实端点；409 场景断言合并结果 |
| AC14 | 同步失败（离线/端点 5xx）不影响本地学习，恢复后自动补同步；关闭同步后不再外发请求 | 断网/停服注入 + 请求计数断言 |

## 15. 版本记录

| 版本 | 日期 | 变更 |
| --- | --- | --- |
| v1 | 2026-12-12 | 初版（17 章/390 题/16 动画/考试/部署 Pages） |
| v1.1 | 2026-12-15 | 多设备同步（Cloudflare Worker + D1）；域名 `diangong.zhencheng.win` |
| v1.2 | 2026-12-15 | 同步服务改部署在家里服务器：Go + SQLite，Docker on 170，端点 `dgsync.zhencheng.win`；Worker + D1 降为备选（`worker/`） |
| v1.3 | 2026-12-16 | 同步暂停：170 上的 Docker 后端停止并移除；站点入口隐藏（代码保留）；契约不变 |
