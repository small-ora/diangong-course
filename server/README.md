> **2026-12-16 起暂停**：170 不再运行 Docker，后端已停止；站点入口已隐藏。恢复：把 `dg-sync-image.tar.gz` 在其它 Docker 主机 `docker load`（或按本文重新构建），`ports` 改为目标机 LAN IP，启动后把 Cloudflare Tunnel 的 `dgsync.zhencheng.win` Public Hostname 指到 `http://<目标机>:8787`，再把 `assets/js/app.js` 的 `SYNC_FEATURE_ENABLED` 改回 `true` 并部署站点。

# dg-sync — 家里服务器同步后端（Go + SQLite，Docker）

低压电工课程「多设备同步」的服务端。契约见 `docs/SPEC.md` §14（v1.2）。站点其它部分仍是纯静态。

- **技术**：Go 1.24 单二进制（`modernc.org/sqlite` 纯 Go 驱动，`CGO_ENABLED=0` 静态链接）+ SQLite；运行镜像 `FROM scratch`，**约 10MB**。
- **部署**：家里服务器 `170` 的 Docker 容器 `dg-sync`，监听 `192.168.31.170:8787`（仅 LAN）；
  对外经现有 Cloudflare Tunnel 暴露为 `https://dgsync.zhencheng.win`（无需公网端口/API Token）。
- **备选**：`worker/` 目录是研究阶段的 Cloudflare Worker + D1 实现（未部署）。

## 目录

```
server/
├── main.go               # 全部服务代码（HTTP/CORS/限流/CAS/SQLite/清理/备份/health）
├── go.mod / go.sum       # 唯一依赖 modernc.org/sqlite
├── Dockerfile            # FROM scratch + 静态二进制
├── compose.example.yaml  # 部署示例
└── dg-sync               # 构建产物（gitignore）
```

## 构建

```bash
cd server
# 产出静态二进制（约 9.7MB）
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o dg-sync .
# 镜像（约 10MB）
docker build -t dg-sync:1 .
```

> 国内 Go 模块代理可用 `GOPROXY=https://goproxy.cn,direct`；`go mod tidy` 需要网络，运行镜像本身不需要。

## 部署（170）

```bash
mkdir -p /opt/dg-sync/data /opt/dg-sync/backups
chown -R 65532:65532 /opt/dg-sync/data /opt/dg-sync/backups   # 容器以非 root 运行
cp server/compose.example.yaml /opt/dg-sync/docker-compose.yml
cd /opt/dg-sync && docker compose up -d
curl -s http://192.168.31.170:8787/healthz   # {"ok":true}
```

Cloudflare Tunnel（Zero Trust 面板，现有隧道）Public Hostname：`dgsync.zhencheng.win` → `http://192.168.31.170:8787`。

## 环境变量

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `LISTEN_ADDR` | `:8787` | 监听地址 |
| `DB_PATH` | `/data/sync.db` | SQLite 文件（WAL） |
| `ALLOWED_ORIGINS` | `https://diangong.zhencheng.win` | CORS 白名单，逗号分隔；`OPTIONS` 预检只对白名单回 ACAO |
| `RATE_LIMIT` | `120` | 每同步码每小时请求数上限（pull/push 共享） |
| `STATE_RETENTION_DAYS` | `180` | 同步数据保留天数 |
| `RATE_RETENTION_HOURS` | `48` | 限流计数保留小时数 |
| `MAX_BODY_BYTES` | `65536` | 请求体上限 |
| `BACKUP_DIR` | 空=不备份 | 备份目录；启动时 + 每日约 04:00 UTC 用 `VACUUM INTO` 备份并轮转 |
| `BACKUP_KEEP` | `14` | 备份保留份数 |

## 运维

```bash
docker compose logs --tail 50          # 仅启动/清理/备份/错误日志，无请求日志、无同步码
docker compose restart
docker compose down && docker compose up -d   # 重建（数据在 /opt/dg-sync/data）
# 手动备份
docker run --rm --entrypoint /dg-sync -v /opt/dg-sync/data:/data -v /opt/dg-sync/backups:/backups dg-sync:1 backup /data/sync.db /backups/manual.db
# 恢复：停容器 → 用备份文件替换 /opt/dg-sync/data/sync.db（并删 -wal/-shm）→ 启动
```

## 数据与隐私

- 表：`state(k, rev, data, updated_at)`、`rate(k, hour, n)`；`k` 是 10 位随机同步码，`data` 只含学习进度（`completed/wrong/history/lastChapter`）。
- 无账号、无个人信息；不记录 IP/UA；日志只记启动/清理行数/备份文件名/错误。
- 并发：单连接串行 + 事务；首次 `INSERT ... ON CONFLICT DO NOTHING`、递增 `UPDATE ... WHERE rev=?`，冲突返回 409 + 当前数据。

## 切换回 Worker 方案

`worker/README.md` 有完整步骤；客户端只需把 `assets/js/app.js` 的 `SYNC_ENDPOINT` 与 `tools/validate.mjs` 的 `SYNC_ORIGIN` 改回 Worker 域名并重新部署。
