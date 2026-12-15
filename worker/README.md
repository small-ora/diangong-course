> ⚠️ **备选方案（未部署）**：当前线上同步服务为家里服务器上的 Go + SQLite 实现（`server/`），端点 `https://dgsync.zhencheng.win`（Cloudflare Tunnel → `192.168.31.170:8787`）。
> 本目录的 Cloudflare Worker + D1 实现保留作参考，未部署、未配置路由；如要启用需改 `wrangler.toml` 路由/域名并更换客户端 `SYNC_ENDPOINT`。

# 同步 Worker（Cloudflare Workers + D1）

低压电工课程「多设备进度同步」的后端：一个无状态 Cloudflare Worker + Cloudflare D1（SQLite），
用**单条 SQL 原子 CAS** 做 rev 冲突检测。契约见 [`docs/SPEC.md` §14](../docs/SPEC.md)；
站点始终离线优先，同步失败不影响本地学习。

- 端点：`https://sync.zhencheng.win`（`ALLOWED_ORIGINS` 仅放行站点源 `https://diangong.zhencheng.win`）
- 实现：`sync-worker.js`（ES module，`export default { fetch(request, env), scheduled(event, env, ctx) }`）；配置：`wrangler.toml`
- 存储：D1 binding `DG_DB`（database_name `dg-sync`），两张表：

  ```sql
  CREATE TABLE IF NOT EXISTS state (k TEXT PRIMARY KEY, rev INTEGER NOT NULL, data TEXT NOT NULL, updated_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS rate (k TEXT NOT NULL, hour INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(k, hour));
  ```

  - `state`：每个同步码一行。`k` = 10 位同步码，`rev` 单调递增，`data` = 学习进度 JSON 文本，
    `updated_at` = 写入时刻 Unix **毫秒**。
  - `rate`：每个同步码每小时一行。`hour` = Unix 小时序号（`floor(Date.now()/3600000)`），`n` = 该小时请求计数。
- 保留策略：D1 无原生 TTL，由**每日 Cron**（`[triggers] crons = ["17 3 * * *"]`，UTC 03:17 = 北京时间 11:17）
  清理：`state` 保留 180 天、`rate` 保留 48 小时（`scheduled` 处理器，见下）。
- 隐私：Worker 不打印日志、不记录 IP/UA；D1 只存学习进度与限流计数，不含任何个人信息。

## API 速查

| 方法/路径 | 请求 | 响应 |
| --- | --- | --- |
| `GET /api/pull?key=K` | key = 10 位 base32（`^[A-Z2-7]{10}$`） | `200 {ok:true, rev, data, updatedAt}`；无记录 `rev:0, data:null, updatedAt:0` |
| `POST /api/push` | JSON `{key, baseRev:int, data:object}`，≤64KB | `200 {ok:true, rev}`；否则 `409 {ok:false, conflict:true, rev, data}`（不写入） |
| `OPTIONS /api/*` | 预检 | `204` + CORS 头（不回 body） |

push 的 rev 规则（存储无记录时按 rev=0 看待）：

| 情形 | 行为 |
| --- | --- |
| `baseRev=0` 且无记录 | `INSERT ... ON CONFLICT(k) DO NOTHING` → 写入 `rev=1`，返回 `{ok:true, rev:1}` |
| `baseRev` 等于当前 `rev`（≥1） | `UPDATE ... WHERE k=? AND rev=?` → `rev+1`，返回 `{ok:true, rev:baseRev+1}` |
| 其他（含已有记录时的 `baseRev=0`、无记录时的 `baseRev>0`） | **不写入**，返回 `409 {ok:false, conflict:true, rev, data}`；无记录时为 `{rev:0, data:null}` |

- 错误统一为 `{ok:false, error:'<code>'}`：`400`（`invalid_key` / `invalid_json` / `invalid_body` / `invalid_base_rev` / `invalid_data`）、`413 payload_too_large`、`405 method_not_allowed`、`404 not_found`、`429 rate_limited`、`500 db_error`。
- `500 db_error`：D1 异常/表缺失/行损坏/绑定缺失统一返回（原 KV 版的 `kv_error` 已改名；客户端按 HTTP 状态处理即可）。**表不存在时不会自动建表，先执行下方 schema**。
- 限流：每同步码每小时 `RATE_LIMIT` 次（默认 120）；`OPTIONS`、非法 key、400/413 不计数；409 与 429 计数。
  计数用 D1 原子 UPSERT（`ON CONFLICT(k,hour) DO UPDATE SET n=n+1 RETURNING n`）；超限 `429` + `Retry-After`。
  如需调整，在 `wrangler.toml` 的 `[vars]` 增加 `RATE_LIMIT = "120"`。
- CORS：仅回显 `ALLOWED_ORIGINS`（逗号分隔）内的 Origin，否则不带头；始终 `Vary: Origin`。
- 响应头：`Cache-Control: no-store`、`Content-Type: application/json; charset=utf-8`、`X-Content-Type-Options: nosniff`。
- `updatedAt` 为写入时刻的 Unix **毫秒**时间戳（`Date.now()`）；`rev` 单调递增。
- 冲突：`409` 不写入；客户端先合并远端 `data`（无记录时 `data:null`，合并为空操作），再以返回的 `rev` 作 `baseRev` 重推（SPEC §14.3）。
- 并发：不使用内存锁；首次 push 用 `INSERT ... DO NOTHING` 的 `meta.changes` 判成败，递增 push 用
  `UPDATE ... WHERE k=? AND rev=?` 的 `meta.changes` 判成败，`0` 即冲突（读当前行返回 409）。
  D1 单条 SQL 原子、写操作在主库串行化，跨 isolate 并发也不会静默覆盖。
- 保留策略：每日 Cron（UTC 03:17）自动删除 180 天未更新的 `state` 与 48 小时前的 `rate`；
  手动清理命令保留在「轮换与删除」。

## 部署

前置：Cloudflare 账号；`zhencheng.win` 已接入 Cloudflare；Node 20+；下方权限的 API Token。

1. 建 D1 数据库并记下返回的 `database_id`（可选 `--location apac` 指定主库区域）：

   ```bash
   npx wrangler d1 create dg-sync
   ```

2. 把 `wrangler.toml` 中 `REPLACE_WITH_D1_DATABASE_ID` 换成该 `database_id`。

3. 执行 schema（**必须在首次请求前**；Worker 不会自动建表）：

   ```bash
   cat > /tmp/dg-sync-schema.sql <<'SQL'
   CREATE TABLE IF NOT EXISTS state (k TEXT PRIMARY KEY, rev INTEGER NOT NULL, data TEXT NOT NULL, updated_at INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS rate (k TEXT NOT NULL, hour INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(k, hour));
   SQL
   npx wrangler d1 execute dg-sync --remote --file=/tmp/dg-sync-schema.sql
   ```

   也可用 `--command "CREATE TABLE ...; CREATE TABLE ...;"`（`;` 分隔的多条语句）。校验：

   ```bash
   npx wrangler d1 execute dg-sync --remote --command "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('state','rate')"
   # 期望返回 state、rate 两行
   ```

   本地开发可用 `--local`（如 `npx wrangler d1 execute dg-sync --local --file=/tmp/dg-sync-schema.sql`）。

4. 配置 Token（环境变量/密码管理器，勿入库；多账号时显式指定 Account）：

   ```bash
   export CLOUDFLARE_API_TOKEN=...
   export CLOUDFLARE_ACCOUNT_ID=...   # 可选
   ```

5. 部署（`worker/` 目录下）：

   ```bash
   npx wrangler deploy
   ```

   输出应包含路由 `sync.zhencheng.win/*`；`workers_dev = false` 表示不暴露 `*.workers.dev`。
   配置中的 `[triggers] crons = ["17 3 * * *"]` 会随 `deploy` 一起生效（每日 UTC 03:17 触发 `scheduled` 清理）；
   可在 Dashboard → Workers → `dg-sync` → Settings → Triggers 查看 Cron Trigger 并手动 Trigger test。

6. 冒烟验证：

   ```bash
   curl -si 'https://sync.zhencheng.win/api/pull?key=AAAAAAAAAA' \
     -H 'Origin: https://diangong.zhencheng.win'
   # 期望 200 {"ok":true,"rev":0,"data":null,"updatedAt":0}
   # 且带 access-control-allow-origin / cache-control: no-store / vary: Origin

   curl -si -X OPTIONS 'https://sync.zhencheng.win/api/push' \
     -H 'Origin: https://diangong.zhencheng.win' \
     -H 'Access-Control-Request-Method: POST'
   # 期望 204 + access-control-allow-methods: GET,POST,OPTIONS + max-age: 86400
   ```

### 前置 DNS

`sync.zhencheng.win` 必须先在 Cloudflare DNS 有一条**代理开启（橙云）**的 A 记录，指向占位 IP（如 `192.0.2.1`）：

- 橙云让流量先到 Cloudflare，Worker 路由 `sync.zhencheng.win/*` 在回源前拦截，占位 IP 不会被访问；
- 不开代理（灰云）会直连占位 IP 而失败；没有 DNS 记录则请求根本不会到达 Worker（路由不生效）。

Dashboard：`zhencheng.win` → DNS → Records → Add record：Type `A`、Name `sync`、IPv4 `192.0.2.1`、Proxy status **Proxied**。
或用 API（`ZONE_ID` 为 `zhencheng.win` 的 Zone ID）：

```bash
curl -sS -X POST "https://api.cloudflare.com/client/v4/zones/$ZONE_ID/dns_records" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H 'Content-Type: application/json' \
  --data '{"type":"A","name":"sync","content":"192.0.2.1","ttl":1,"proxied":true}'
```

### Token 权限

用自定义 API Token（或 "Edit Cloudflare Workers" 模板 + D1 + DNS 权限），至少包含：

| 权限 | 用途 |
| --- | --- |
| Account · Workers Scripts:Edit | 部署/删除 Worker |
| Account · D1:Edit | 建/删 D1 数据库、执行 schema 与查询、Worker 绑定读写 |
| Account · Workers Routes:Edit | 管理 Worker 路由 |
| Zone · Zone:Read | 解析 `zone_name` 与路由 |
| Zone · DNS:Edit | 建/改/删 `sync` 的 A 记录（如由本流程管理） |

Account 资源限定为对应账号，Zone 资源限定为 `zhencheng.win`。不再需要 Workers KV Storage:Edit（本方案已无 KV）。

## 轮换与删除

- **换同步码**（用户侧）：站点内生成新同步码即完成轮换，客户端不再使用旧码；旧码在服务端的数据不会自动过期，需要时手动清理：

  ```bash
  npx wrangler d1 execute dg-sync --remote --command "DELETE FROM state WHERE k='<旧同步码>'"
  npx wrangler d1 execute dg-sync --remote --command "DELETE FROM rate WHERE k='<旧同步码>'"
  ```

- **查看单个同步码**：

  ```bash
  npx wrangler d1 execute dg-sync --remote --command "SELECT k, rev, updated_at FROM state WHERE k='<同步码>'"
  npx wrangler d1 execute dg-sync --remote --command "SELECT * FROM rate WHERE k='<同步码>' ORDER BY hour DESC"
  ```

- **自动清理（每日 Cron）**：`sync-worker.js` 的 `scheduled` 处理器每天 UTC 03:17（北京时间 11:17）执行：

  - `DELETE FROM state WHERE updated_at < now - 180 天`（`now - 180*24*3600*1000`，Unix 毫秒）
  - `DELETE FROM rate WHERE hour < 当前小时 - 48`（Unix 小时序号）

  两条 DELETE 用 `env.DG_DB.batch([...])` 在同一事务中执行：任一失败则整体回滚；清理失败静默吞掉
  （不抛错、不打印日志），次日 Cron 自动重试。`state` 数据最迟在下一次 Cron 后过期（即过期时间点后
  最多约 24 小时），符合「保留 180 天 / 48 小时」的策略。可在 Dashboard 的 Cron Trigger 处手动 Trigger test。

- **手动清理（立即生效，可选）**：与 Cron 使用相同条件，适合需要立刻删除旧数据时：

  ```bash
  # 清理 48 小时前的限流计数（hour 为 Unix 小时序号）
  npx wrangler d1 execute dg-sync --remote --command "DELETE FROM rate WHERE hour < CAST(strftime('%s','now') AS INTEGER)/3600 - 48"
  # 清理 180 天未更新的同步数据（updated_at 为 Unix 毫秒）
  npx wrangler d1 execute dg-sync --remote --command "DELETE FROM state WHERE updated_at < (CAST(strftime('%s','now') AS INTEGER) - 180*86400) * 1000"
  ```

- **下线同步服务**：站点关闭同步入口（客户端停止发请求）→ `npx wrangler delete`（删 Worker 与路由）→ 删除 `sync` 的 A 记录 → 删 D1：

  ```bash
  npx wrangler d1 delete dg-sync   # 会提示确认；--skip-confirmation 可跳过
  ```

  用户本地学习记录不受影响。

## 费用（Cloudflare 免费额度）

- Workers 免费：10 万请求/天。
- D1 免费（Workers Free）：500 万行读/天、10 万行写/天、5 GB 存储、10 个数据库。
- 估算：每次 pull ≈ 2 行读 + 1 行写（限流 UPSERT + state SELECT）；每次 push ≈ 2 行读 + 2 行写
  （限流 UPSERT + state INSERT/UPDATE；冲突时多 1 行读）；429 仍写 1 行限流计数。
  按 10 万请求/天，D1 写上限约在 5 万次 push 时触顶；读与存储远不构成瓶颈。个人使用远低于额度。
- 每日 Cron 仅 1 次/天，触发 2 条 DELETE（按过期行数计写）；开销可忽略，不改变上述量级。
- 免费额度用尽：D1 日读写超限会直接报错 → Worker 返回 `500 db_error`（客户端退避重试；UTC 0 点重置）；
  升级 Workers Paid 可解除。D1 主库为单点（可用 `--location` 就近创建，延迟取决于到主库的 RTT）。

## 一致性说明与已知限制

- **为什么从 KV 换成 D1**：KV 跨边缘最终一致、没有原子 CAS，存在两处静默覆盖风险：
  (a) 无记录分支在 `baseRev>0` 时写 `rev=1` 覆盖远端；(b) 跨 isolate 相同 `baseRev` 并发双 200。
  D1 单条 SQL 原子、写操作在主库串行化，`INSERT OR IGNORE` / `UPDATE ... WHERE rev=?` 的
  `meta.changes` 即 CAS 结果，上述两处丢数据问题被根除。
- **读一致性**：本 Worker 不使用 D1 Sessions API/读复制，所有 SQL 都走主库（Cloudflare 文档：未用
  Sessions API 时所有查询均由主库执行），因此读己之写、冲突时读到的当前行是权威快照。
  若未来引入 Sessions API/读复制，需使用 `withSession('first-primary')` 保持同样保证。
- **无记录 + `baseRev>0` → 409 `{rev:0, data:null}`**：不再像旧 KV 实现那样写 `rev=1`；按
  「`baseRev` 与存储 rev 不符 → 409」处理，客户端合并（空操作）后以 `rev=0` 重推即可创建。
- **保留与清理**：D1 无原生 TTL；每日 Cron（UTC 03:17）清理 `updated_at` 早于 180 天的 `state` 与
  `hour` 早于 48 小时前的 `rate`。因此数据删除相对过期时间点最多延迟约 24 小时；Cron 失败静默吞掉、
  次日自动重试（不打印日志，无告警；如需可观测性可后续接 Workers Logs/Analytics）。需要立即删除时用
  「轮换与删除」中的手动 SQL；关闭同步后服务端副本同样按此策略过期或可手动删除。
- **限流**：按同步码计数（不记 IP/UA，隐私要求），持有同步码者可耗尽该码小时配额；`rate` 表按小时累积，
  由每日 Cron 清理 48 小时前的行（也可手动清理）。
- **从 KV 版切换**：按计划 KV 版尚未部署（部署在集成步骤），通常无需迁移数据。若此前已部署过 KV：数据不会
  自动迁移；D1 空库首次 `pull` 返回 rev 0，客户端会以本地进度以 `baseRev=0` 重推创建记录（各设备本地已有进度
  会自然汇合），也可把 KV 导出后经 `d1 execute` 导入（当前未提供迁移脚本）。
- **`db_error`**：D1 异常/表缺失/坏行统一 `500 {ok:false, error:'db_error'}`；先执行 schema 再发请求。
- `updatedAt` 单位是 **毫秒**；`rev` 从 1 开始单调递增；pull 空记录 `rev=0`。

## 本地自测

本次交付的契约测试脚本放在仓库外 `/tmp/sync-worker-test.mjs`（不入库），用语义真实的 FakeD1
（按 SQL 模板识别、真实 changes/冲突/RETURNING/事务回滚语义）覆盖全部契约、并发/CAS 与 Cron 清理场景：

```bash
node --check worker/sync-worker.js
node /tmp/sync-worker-test.mjs
```
