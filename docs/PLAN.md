# PLAN v1 — 低压电工课程网站（对应 docs/SPEC.md v1）

执行模型：lead 调度；实现由子代理完成（用户指定 deepseek-v4.1-flash-1017，待授权；
未授权前不开工实现，lead 先完成步骤 0–2）。所有子代理 prompt 自包含：先读 docs/SPEC.md 对应节 + 本表写范围。

## 步骤

| # | 主题 | Owner | 写范围 | 验证 | 回滚点 |
| --- | --- | --- | --- | --- | --- |
| 0 | 仓库初始化+README+.gitignore | lead | 根 | git log | main 基线 |
| 1 | SPEC 冻结 | lead | docs/SPEC.md | 单独 commit=SPEC_BASE | SPEC_BASE |
| 2 | 骨架：index.html+17 章占位+2 题库占位+4 demo 占位+workflow+PLAN | lead | index.html, data/**占位, assets/js/demos/**占位, .github/**, docs/PLAN.md | node --check 全部占位 js | commit S2 |
| 3a | UI 壳：style.css/app.js/validate.mjs（可改 index.html DOM，保留 script 清单） | ui 子代理 | assets/css/style.css, assets/js/app.js, tools/validate.mjs, index.html(DOM) | node --check + validate（占位数据下项 2/3 允许 SKIP 模式：--stubs）+ 浏览器冒烟 | commit S3a |
| 3b | 内容 ch01–06 | content-a | data/chapters/ch01..06.js | node --check + validate --chapters ch01-ch06 | commit S3b |
| 3c | 内容 ch07–12 | content-b | data/chapters/ch07..12.js | 同上 ch07-ch12 | commit S3c |
| 3d | 内容 ch13–17 | content-c | data/chapters/ch13..17.js | 同上 ch13-ch17 | commit S3d |
| 3e | 题库 A（ch01–08, q0001–0199, ≥160 题） | quiz-a | data/questions/qbank-a.js | node --check + validate --bank a | commit S3e |
| 3f | 题库 B（ch09–17, q0200–0399, ≥160 题） | quiz-b | data/questions/qbank-b.js | 同上 --bank b | commit S3f |
| 3g | demo circuits.js（3 个） | demo-a | assets/js/demos/circuits.js | node --check + Playwright 单 demo 挂载 | commit S3g |
| 3h | demo safety.js（4 个） | demo-b | assets/js/demos/safety.js | 同上 | commit S3h |
| 3i | demo motor.js（5 个） | demo-c | assets/js/demos/motor.js | 同上 | commit S3i |
| 3j | demo tools.js（4 个） | demo-d | assets/js/demos/tools.js | 同上 | commit S3j |
| 4 | 集成：全量 validate + Playwright FULL 冒烟 + 修复回路（问题退回对应 owner） | lead（修复可派 fix 子代理） | 视问题归属 | VALIDATION_FULL 全绿 + 截图证据 | commit S4 |
| 5 | 独立审查（fresh reviewer，只读，SPEC_BASE..HEAD） | reviewer 子代理 | 无（只读） | REVIEW.md + P0/P1 处置 | — |
| 6 | 修复审查发现 + 复跑门禁 | lead/fix 子代理 | 视 finding | FULL 复绿 | commit S6 |
| 7 | 人工验收包（含 SPEC 确认、授权记录）；用户已授权 push+部署 | lead | .ai/**（不入库） | ACCEPTANCE.md | — |
| 8 | 合入 main → gh repo create --push → Pages(workflow) → run watch → curl 200 | lead | git 远端 | gh run + curl 证据 | revert+push 自动回滚 |
| 9 | 交付：URL+功能清单+验收摘要+截图 | lead | — | 最终消息 | — |

3a–3j 并行（写范围互不重叠；ui 依赖骨架占位即可开工，内容/demo/题库不依赖 ui 完成）。
validate 的 --stubs/--chapters/--bank 分段模式由 ui 在 3a 实现，供各 owner 自验；集成时跑全量。

## 重分级触发

超出写范围 / 改数据契约 / 新增依赖或外链 / 工作量翻倍 → 停止，回 SPEC 升版本并经用户确认。

## 人工门禁

- SPEC 确认 + flash 模型开通（开工前，一并问用户）。
- push/部署：任务已明确授权（记录于 ACCEPTANCE.md）。
- 删仓库：未授权，不做。

## 题目 id 按章分配（lead 协调约定，供 content/quiz 子代理对齐 quiz 引用；不改变 SPEC 契约）

- qbank-a（quiz-a，ch01–ch08，每章 24 题=判断 14+单选 10）：
  ch01 q0001–q0024 / ch02 q0025–q0048 / ch03 q0049–q0072 / ch04 q0073–q0096 /
  ch05 q0097–q0120 / ch06 q0121–q0144 / ch07 q0145–q0168 / ch08 q0169–q0192（q0193–0199 机动）
- qbank-b（quiz-b，ch09–ch17，每章 22 题=判断 12+单选 10）：
  ch09 q0200–q0221 / ch10 q0222–q0243 / ch11 q0244–q0265 / ch12 q0266–q0287 / ch13 q0288–q0309 /
  ch14 q0310–q0331 / ch15 q0332–q0353 / ch16 q0354–q0375 / ch17 q0376–q0397（q0398–0399 机动）
- 合计 390 题（判断 220 / 单选 170），满足 SPEC ≥320（判≥180/单≥140）、每章≥10 且单选≥4。
- content 子代理章末 quiz 引用本章区间内 4–8 个 id；跨段引用存在性只在全量 validate 检查。

## 执行记录

- 2026-12-12：步骤 0–2 由 lead 完成（见 git log）。用户选择"暂停等 flash 模型开通"，3a–3j 待命。
- 2026-12-12 20:45（新会话 lead）：用户确认 SPEC v1（大纲+功能，ask_user_question 答复"确认，开工"）；
  flash 模型 dsh-opencode-go/deepseek-v4.1-flash 本会话可用。SPEC 确认门禁通过，3a–3j 并行开工。
  SPEC_BASE=5f42c23 不变；当前 HEAD=3e408f1。
- 2026-12-12 21:40：3a–3j 全部完成（10 个 flash 子代理，各自本地提交+自查证据）。集成首轮 FULL 冒烟 31/37，
  AC6 顶栏 375px 溢出 125px（CJK 字体下暴露）→ ui 修复 6c3c9ea → 复跑 37/37 绿。
- 2026-12-12 22:12：fresh reviewer 独立审查（5f42c23..6c3c9ea）：P0=0/P1=1/P2=5。
  修复：875602c（content 口径+demo 引用）/8df2037（ui 存储防御+validate 反向断言）/d03be2e（demo 对比度+热区）。
- 2026-12-12 23:20：reviewer Round 2 复核 6 条全部闭环；新 P2（内容 SVG 图注对比度）→ 80ff765；
  ch14 插座图标签裁切 → 1ae0710。最终门禁：validate 7/7 WARN 0 + FULL 冒烟 37/37，exit 0。
- 2026-12-12 23:35：步骤 7 验收包 v1 完成（.ai/diangong-course/ACCEPTANCE.md）；按任务预授权执行步骤 8 部署。
- 2026-12-12 20:35：用户已在 profile 开通 dsh-opencode-go/deepseek-v4.1-flash，但子代理模型授权为会话级持久快照，
  本会话（创建时仅 qwen4-max）及其子代理树无法使用 flash（源码依据：dsh-tool-subagent/lib/model-selection-settings.js）。
  已写交接文档 .ai/diangong-course/HANDOFF.md：新顶层会话可记录新授权并继续 3a–3j；或经用户同意在本会话用 qwen4-max 子代理。

## 第二阶段：多设备同步（SPEC v1.1，2026-12-15）

| # | 主题 | Owner | 写范围 | 验证 | 回滚点 |
| --- | --- | --- | --- | --- | --- |
| 10 | SPEC v1.1 冻结（§14 同步契约 + AC13/14） | lead | docs/SPEC.md | 单独 commit = SPEC_BASE_2 | 5f42c23 |
| 11 | Worker 端：`worker/sync-worker.js` + `wrangler.toml` + README（KV 绑定/路由/限流/CORS/409） | sync-worker 子代理 | worker/** | node 内联测试（stub Request/KV）+ 契约用例 | SPEC_BASE_2 |
| 12 | 客户端：app.js 同步引擎（生成/绑定同步码、拉取/防抖推送/409 合并/退避重试/状态）+ 页脚入口与弹窗 UI + style.css + validate 白名单 | sync-client 子代理 | assets/js/app.js, assets/css/style.css, tools/validate.mjs | Playwright 双上下文 + route mock（AC13/14）+ validate 全量 | commit S12 |
| 13 | 集成：部署 Worker（Cloudflare token）→ 站点端点联调 → 线上双设备实测 | lead | worker 部署/线上 | AC13/14 线上证据 | 删除 Worker/关闭同步 |
| 13' | **改道（用户 12-15 决定）**：同步服务部署到家里服务器 170：Go+SQLite、Docker（scratch 镜像 14.6MB）、Cloudflare Tunnel `dgsync.zhencheng.win`→`192.168.31.170:8787`；不再需要 Cloudflare token/Worker/D1（`worker/` 降为备选） | lead | server/**、assets/js/app.js、tools/validate.mjs、docs/** | 双设备真实 E2E（本地站点↔隧道↔170 服务）10/10；线上双设备实测 | 停容器 + 回退端点 |
| 14 | 审查（fresh reviewer 复核同步安全面）+ 验收包 v2 + 合入 main 自动部署 | lead | .ai/** | REVIEW/ACCEPTANCE 更新 | — |

依赖：10 → 11/12 并行 → 13（需 Cloudflare 凭据）→ 14。
人工门禁：Cloudflare API Token（Workers Scripts/KV/Routes 编辑 + 该域 DNS 编辑）由用户提供，存放 `/root/1/.secrets/cloudflare-zhencheng.env`（不入库）。

### 执行记录（2026-12-15 同步服务落地）
- 用户确认：域名 `dgsync.zhencheng.win`；Docker 跑在 170；Go/Node 选镜像小的 → Go（scratch 镜像 14.6MB；Node 基础镜像 >100MB）；SQLite。
- 实现：`server/`（Go 1.24 + modernc.org/sqlite，静态二进制 9.7MB；API 契约同 SPEC §14，原子 CAS/限流/CORS/清理/每日备份/health）。
  部署：`/root/1/dgsync`（compose + data + backups），容器 `dg-sync` 仅 LAN 监听 `192.168.31.170:8787`；Tunnel 现有 `dgsync.zhencheng.win` 指向该端口。
- 验证：curl 契约 13 项；真实 E2E（本地站点↔Tunnel↔170）10/10（A 生成码→ch01→B 绑定→ch03 合并→A 刷新拉取）；CORS 仅生产源。
- 测试数据已清理；测试临时目录已删除；Go 工具链保留在 `/root/1/.tools/go1.24`（重建用，可删）。

### 2026-12-16：同步暂停（用户指示）
- 用户要求停掉 170 上的 Docker 后端（docker 不能跑在 170 上），并选择「同步先停着」。
- 已执行：`docker compose down` + `docker rmi dg-sync:1`（170 运行中容器 = 0；docker daemon 保持；用户原有镜像未动）；镜像迁移包 `/root/1/dgsync/dg-sync-image.tar.gz`（4.3MB）与空库/备份保留。
- 站点：`SYNC_FEATURE_ENABLED=false`——隐藏页脚「多设备同步」入口、暂停期间不初始化同步/不发任何请求；更新 README 与 SPEC §14 暂停说明（v1.3）。
- `dgsync.zhencheng.win` 目前 502（Tunnel Public Hostname 仍指向 170:8787）；待恢复时改指新主机或在 Cloudflare 面板删除。
