# 同步 Worker（Cloudflare Workers + KV）

低压电工课程「多设备进度同步」的后端：一个无状态 Cloudflare Worker，把学习进度 JSON 存进 KV。
契约见 [`docs/SPEC.md` §14](../docs/SPEC.md)；站点始终离线优先，同步失败不影响本地学习。

- 端点：`https://sync.zhencheng.win`（`ALLOWED_ORIGINS` 仅放行站点源 `https://diangong.zhencheng.win`）
- 实现：`sync-worker.js`（ES module，`export default { fetch(request, env) }`）；配置：`wrangler.toml`
- KV binding：`DG_KV`
  - `s:<同步码>`：`{rev, data, updatedAt}`，TTL 180 天（`expirationTtl: 15552000`）
  - `r:<同步码>:<小时时间戳>`：每小时限流计数，TTL 2 小时（`7200`）
- 隐私：Worker 不打印日志、不记录 IP/UA；KV 只存学习进度与限流计数，不含任何个人信息。

## API 速查

| 方法/路径 | 请求 | 响应 |
| --- | --- | --- |
| `GET /api/pull?key=K` | key = 10 位 base32（`^[A-Z2-7]{10}$`） | `200 {ok:true, rev, data, updatedAt}`；无记录 `rev:0, data:null, updatedAt:0` |
| `POST /api/push` | JSON `{key, baseRev:int, data:object}`，≤64KB | `200 {ok:true, rev}`；`baseRev` 与存储不符 → `409 {ok:false, conflict:true, rev, data}`（不写入） |
| `OPTIONS /api/*` | 预检 | `204` + CORS 头（不回 body） |

- 错误统一为 `{ok:false, error:'<code>'}`：`400`（`invalid_key` / `invalid_json` / `invalid_body` / `invalid_base_rev` / `invalid_data`）、`413 payload_too_large`、`405 method_not_allowed`、`404 not_found`、`429 rate_limited`、`500 kv_error`。
- 限流：每同步码每小时 `RATE_LIMIT` 次（默认 120；`OPTIONS`、非法 key、400/413 请求不计数；409 与 429 计数）；超限 `429` 并带 `Retry-After`。如需调整，在 `wrangler.toml` 的 `[vars]` 增加 `RATE_LIMIT = "120"`。
- CORS：仅回显 `ALLOWED_ORIGINS`（逗号分隔）内的 Origin，否则不带头；始终 `Vary: Origin`。
- 响应头：`Cache-Control: no-store`、`Content-Type: application/json; charset=utf-8`、`X-Content-Type-Options: nosniff`。
- `updatedAt` 为写入时刻的 Unix **毫秒**时间戳（`Date.now()`）；`rev` 单调递增，KV 无记录时首次 push 固定从 `1` 开始。
- 冲突：`409` 不写入；客户端先合并远端 `data`，再以返回的 `rev` 作为 `baseRev` 重推（SPEC §14.3）。
- 并发：同 isolate 内同一同步码的 push 用内存串行锁排队，并发相同 `baseRev` 的第二次必得 `409`；KV 跨边缘最终一致（通常 ≤60s，见下）。

## 部署

前置：Cloudflare 账号；`zhencheng.win` 已接入 Cloudflare；Node 20+；下方权限的 API Token。

1. 建 KV namespace 并记下返回的 `id`：

   ```bash
   npx wrangler kv namespace create DG_KV
   ```

2. 把 `wrangler.toml` 中 `REPLACE_WITH_KV_NAMESPACE_ID` 换成该 id。

3. 配置 Token（环境变量/密码管理器，勿入库；多账号时显式指定 Account）：

   ```bash
   export CLOUDFLARE_API_TOKEN=...
   export CLOUDFLARE_ACCOUNT_ID=...   # 可选
   ```

4. 部署（`worker/` 目录下）：

   ```bash
   npx wrangler deploy
   ```

   输出应包含路由 `sync.zhencheng.win/*`；`workers_dev = false` 表示不暴露 `*.workers.dev`。

5. 冒烟验证：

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

用自定义 API Token（或 "Edit Cloudflare Workers" 模板 + DNS 权限），至少包含：

| 权限 | 用途 |
| --- | --- |
| Account · Workers Scripts:Edit | 部署/删除 Worker |
| Account · Workers KV Storage:Edit | 建/删 KV namespace，读写/删除 key |
| Account · Workers Routes:Edit | 管理 Worker 路由 |
| Zone · Zone:Read | 解析 `zone_name` 与路由 |
| Zone · DNS:Edit | 建/改/删 `sync` 的 A 记录（如由本流程管理） |

Account 资源限定为对应账号，Zone 资源限定为 `zhencheng.win`。

## 轮换与删除

- **换同步码**（用户侧）：站点内生成新同步码即完成轮换，旧码不再被客户端使用；旧数据 180 天后自动过期。需要立即清除旧码数据：

  ```bash
  npx wrangler kv key delete --binding=DG_KV --remote "s:<旧同步码>"
  ```

- **查看/删除单个同步码数据**：`npx wrangler kv key get --binding=DG_KV --remote "s:<同步码>"`；限流键 `r:<同步码>:*` 2 小时后自动过期，无需清理。
- **下线同步服务**：站点关闭同步入口（客户端停止发请求）→ `npx wrangler delete`（删 Worker 与路由）→ 删除 `sync` 的 A 记录 → 不再使用时删 KV：

  ```bash
  npx wrangler kv namespace delete --namespace-id <KV_NAMESPACE_ID>
  ```

  用户本地学习记录不受影响。

## 费用（Cloudflare 免费额度）

- Workers 免费：10 万请求/天；KV 免费：10 万读/天、1 千写/天、1 千删除/天、1 GB 存储。
- 注意：每次计限流请求写 1 次计数（`r:*`，含被限流的请求），每次 push 另写 1 次数据（`s:*`）。
  免费额度下先触顶的是 KV 写：总计约 1000 次计限流请求/天，或约 500 次推送/天。个人/小范围使用足够；
  流量变大需升级 Workers Paid 或调整计数实现。
- 已知限制：KV 是最终一致存储（跨区域通常 ≤60s），不是强一致 CAS；同 isolate 并发已串行化，
  但跨边缘的并发 push 仍可能因读到旧 rev 而都返回 200（静默覆盖）。客户端推送前先拉取合并、
  409 后重推可降低概率，但不能完全消除；若未来需要严格线性一致，应换 Durable Objects / D1。

## 本地自测

本次交付的契约测试脚本放在仓库外 `/tmp/sync-worker-test.mjs`（不入库），用内存 KV stub 覆盖全部契约：

```bash
node --check worker/sync-worker.js
node /tmp/sync-worker-test.mjs
```
