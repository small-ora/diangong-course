/**
 * 低压电工课程 · 多设备进度同步 Worker（Cloudflare Workers，ES module）
 *
 * 契约来源：docs/SPEC.md §14.2（冻结基线 6049172）。
 * 存储：Cloudflare D1（SQLite，binding `DG_DB`），单条 SQL 原子 CAS，替代原 KV 实现。
 *
 * 表结构（部署时必须先执行，Worker 不会自动建表）：
 *   CREATE TABLE IF NOT EXISTS state (k TEXT PRIMARY KEY, rev INTEGER NOT NULL, data TEXT NOT NULL, updated_at INTEGER NOT NULL);
 *   CREATE TABLE IF NOT EXISTS rate (k TEXT NOT NULL, hour INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(k, hour));
 *
 * 保留策略（D1 无原生 TTL）：每日 Cron（wrangler.toml `[triggers] crons = ["17 3 * * *"]`，UTC 03:17）执行
 *   - `DELETE FROM state WHERE updated_at < ?`（now - 180 天）
 *   - `DELETE FROM rate  WHERE hour < ?`（当前小时 - 48）
 *   清理失败静默吞掉（不抛错、不打印日志），次日重试；手动清理 SQL 见 README。
 *
 * 并发语义（无内存锁，依赖 D1 单条语句原子性）：
 *   - 首次推送（baseRev=0）：`INSERT ... ON CONFLICT(k) DO NOTHING`；meta.changes=0 说明已有记录
 *     → 读当前行返回 409，绝不覆盖。
 *   - 递增推送（baseRev>0）：`UPDATE ... WHERE k=? AND rev=?`；meta.changes=0 说明 rev 不匹配
 *     → 读当前行返回 409；若当前无记录（baseRev>0 但服务端为空）→ 409 {rev:0, data:null}，绝不写 rev=1 覆盖。
 *   - 限流：`INSERT INTO rate ... ON CONFLICT(k,hour) DO UPDATE SET n=n+1 RETURNING n` 原子计数。
 *   - D1 写操作在主库串行化，单条语句原子；因此跨 isolate 的相同 baseRev 并发推送也只会有一个成功。
 *
 * 隐私：不打日志（不输出数据/同步码/IP/UA）；D1 只保存学习进度 JSON 与限流计数。
 *
 * 约定：
 *   - key 必须匹配 `^[A-Z2-7]{10}$`（用 length 严格校验，避免 `$` 匹配末尾换行）。
 *   - `updatedAt` 为写入时刻的 Unix 毫秒时间戳（Date.now()）。
 *   - 任何 D1 异常/表缺失/数据损坏 → 500 {ok:false, error:'db_error'}（原 KV 实现的 kv_error 已改名）。
 *   - 表不存在时返回 500 db_error；部署时按 worker/README.md 先执行 schema。
 */

const SYNC_KEY_RE = /^[A-Z2-7]{10}$/;
const MAX_BODY_BYTES = 64 * 1024; // 请求体上限 64KB
const DEFAULT_RATE_LIMIT = 120; // 每同步码每小时请求上限
const HOUR_MS = 60 * 60 * 1000;
const STATE_RETENTION_MS = 180 * 24 * 60 * 60 * 1000; // state 保留 180 天
const RATE_RETENTION_HOURS = 48; // rate 保留 48 小时

/** 与 README 的 schema 保持一致；Fake D1 测试按这些模板识别语句。 */
const SQL = {
  insertFirst:
    'INSERT INTO state(k,rev,data,updated_at) VALUES(?,1,?,?) ON CONFLICT(k) DO NOTHING',
  casUpdate: 'UPDATE state SET rev=rev+1, data=?, updated_at=? WHERE k=? AND rev=?',
  selectState: 'SELECT rev, data, updated_at FROM state WHERE k=?',
  rateUpsert:
    'INSERT INTO rate(k,hour,n) VALUES(?,?,1) ON CONFLICT(k,hour) DO UPDATE SET n=n+1 RETURNING n',
  deleteExpiredState: 'DELETE FROM state WHERE updated_at < ?',
  deleteExpiredRate: 'DELETE FROM rate WHERE hour < ?',
};

const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

/** 校验同步码：10 位 base32（A–Z、2–7）。 */
function isValidKey(key) {
  return typeof key === 'string' && key.length === 10 && SYNC_KEY_RE.test(key);
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseAllowedOrigins(env) {
  const raw = env && env.ALLOWED_ORIGINS;
  if (typeof raw !== 'string') return [];
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function normalizeOrigin(origin) {
  return origin.trim().replace(/\/+$/, '').toLowerCase();
}

/**
 * CORS：仅当请求 Origin 在 ALLOWED_ORIGINS（逗号分隔）内才回显该 Origin；
 * 否则返回 null（不设 Access-Control-Allow-Origin，但响应仍带 Vary: Origin）。
 */
function resolveOrigin(request, env) {
  let raw;
  try {
    raw = request.headers.get('origin');
  } catch {
    return null;
  }
  if (!raw) return null;
  const candidate = raw.trim();
  if (!candidate) return null;
  const normalized = normalizeOrigin(candidate);
  const allowed = parseAllowedOrigins(env).some((entry) => normalizeOrigin(entry) === normalized);
  return allowed ? candidate : null;
}

function buildJsonHeaders(origin, extra) {
  const headers = new Headers();
  headers.set('content-type', 'application/json; charset=utf-8');
  headers.set('cache-control', 'no-store');
  headers.set('x-content-type-options', 'nosniff');
  headers.set('vary', 'Origin');
  if (origin) headers.set('access-control-allow-origin', origin);
  if (extra) {
    for (const [name, value] of Object.entries(extra)) {
      headers.set(name, value);
    }
  }
  return headers;
}

function jsonResponse(body, status, origin, extra) {
  return new Response(JSON.stringify(body), {
    status,
    headers: buildJsonHeaders(origin, extra),
  });
}

function errorResponse(status, code, origin, extra) {
  return jsonResponse({ ok: false, error: code }, status, origin, extra);
}

/** OPTIONS /api/* 预检：204 + CORS 头，无响应体。 */
function preflightResponse(origin) {
  const headers = new Headers();
  headers.set('cache-control', 'no-store');
  headers.set('x-content-type-options', 'nosniff');
  headers.set('vary', 'Origin');
  headers.set('access-control-allow-methods', 'GET,POST,OPTIONS');
  headers.set('access-control-allow-headers', 'Content-Type');
  headers.set('access-control-max-age', '86400');
  if (origin) headers.set('access-control-allow-origin', origin);
  return new Response(null, { status: 204, headers });
}

/** env.RATE_LIMIT（字符串或数字）；非法/缺省回落到 120。 */
function resolveRateLimit(env) {
  const raw = env ? env.RATE_LIMIT : undefined;
  if (raw === undefined || raw === null || raw === '') return DEFAULT_RATE_LIMIT;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return DEFAULT_RATE_LIMIT;
  return Math.floor(parsed);
}

/**
 * 每同步码每小时最多 RATE_LIMIT 次：D1 原子 UPSERT 自增并 RETURNING 新值。
 * 返回 429 响应表示超限，返回 null 表示放行；计数含 409/429，不含 OPTIONS/400/413。
 */
async function enforceRateLimit(env, key, origin) {
  const limit = resolveRateLimit(env);
  const now = Date.now();
  const hour = Math.floor(now / HOUR_MS);
  const row = await env.DG_DB.prepare(SQL.rateUpsert).bind(key, hour).first();
  if (!isPlainObject(row) || !Number.isSafeInteger(row.n) || row.n < 1) {
    throw new Error('invalid rate row');
  }
  if (row.n > limit) {
    const retryAfter = Math.max(1, 3600 - Math.floor((now % HOUR_MS) / 1000));
    return errorResponse(429, 'rate_limited', origin, { 'retry-after': String(retryAfter) });
  }
  return null;
}

/** 校验 state 行：rev>=1 的整数、data 为 JSON 对象字符串、updated_at 毫秒整数。 */
function parseStateRow(row) {
  if (!isPlainObject(row)) throw new Error('invalid state row');
  const { rev, data, updated_at: updatedAt } = row;
  if (!Number.isSafeInteger(rev) || rev < 1) throw new Error('invalid state rev');
  if (!Number.isSafeInteger(updatedAt) || updatedAt < 0) throw new Error('invalid state updated_at');
  if (typeof data !== 'string') throw new Error('invalid state data');
  let parsed;
  try {
    parsed = JSON.parse(data);
  } catch {
    throw new Error('corrupt state data');
  }
  if (!isPlainObject(parsed)) throw new Error('state data must be a JSON object');
  return { rev, data: parsed, updatedAt };
}

/** 读取当前 state 行；无记录返回 null；行损坏抛错（→ 500 db_error）。 */
async function selectState(env, key) {
  const row = await env.DG_DB.prepare(SQL.selectState).bind(key).first();
  if (row === null || row === undefined) return null;
  return parseStateRow(row);
}

/**
 * 每日 Cron 清理：state 保留 180 天、rate 保留 48 小时。
 * 优先用 D1 batch（单事务，任一语句失败则整体回滚）；环境不支持 batch 时退化为两条 run()。
 * 任何异常（表缺失/绑定缺失/语句失败）都在此吞掉：不抛出、不打印日志；返回结果仅供本地测试，运行时忽略。
 * @returns {Promise<{ok: boolean, stateCutoff?: number, rateCutoff?: number}>}
 */
async function runCleanup(env, now = Date.now()) {
  const stateCutoff = now - STATE_RETENTION_MS;
  const rateCutoff = Math.floor(now / HOUR_MS) - RATE_RETENTION_HOURS;
  try {
    const db = env && env.DG_DB;
    if (!db) return { ok: false };
    if (typeof db.batch === 'function') {
      await db.batch([
        db.prepare(SQL.deleteExpiredState).bind(stateCutoff),
        db.prepare(SQL.deleteExpiredRate).bind(rateCutoff),
      ]);
    } else {
      await db.prepare(SQL.deleteExpiredState).bind(stateCutoff).run();
      await db.prepare(SQL.deleteExpiredRate).bind(rateCutoff).run();
    }
    return { ok: true, stateCutoff, rateCutoff };
  } catch {
    return { ok: false };
  }
}

/** 读取请求体，硬上限 64KB：先看 Content-Length，再流式累计字节数。 */
async function readBodyWithLimit(request, limit) {
  const declared = request.headers.get('content-length');
  if (declared !== null && declared !== '') {
    const size = Number(declared);
    if (Number.isFinite(size) && size > limit) return { tooLarge: true };
  }
  const body = request.body;
  if (body === null || body === undefined) return { bytes: new Uint8Array(0) };
  let reader;
  try {
    reader = body.getReader();
  } catch {
    return { invalid: true };
  }
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        total += value.byteLength;
        if (total > limit) {
          try {
            await reader.cancel();
          } catch {
            /* 忽略取消异常 */
          }
          return { tooLarge: true };
        }
        chunks.push(value);
      }
    }
  } catch {
    return { invalid: true };
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { bytes };
}

/** 解析 JSON body；失败区分 413（too_large）与 400（invalid_json）。 */
async function parseJsonBody(request) {
  const result = await readBodyWithLimit(request, MAX_BODY_BYTES);
  if (result.tooLarge) return { ok: false, error: 'too_large' };
  if (result.invalid) return { ok: false, error: 'invalid_json' };
  if (result.bytes.byteLength === 0) return { ok: false, error: 'invalid_json' };
  let text;
  try {
    text = UTF8_DECODER.decode(result.bytes);
  } catch {
    return { ok: false, error: 'invalid_json' };
  }
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, error: 'invalid_json' };
  }
}

/** 读取 D1 run() 结果里的 meta.changes；缺失/异常直接抛错（→ 500）。 */
function changesOf(result) {
  if (!isPlainObject(result) || !isPlainObject(result.meta)) {
    throw new Error('unexpected D1 result');
  }
  const changes = result.meta.changes;
  if (!Number.isSafeInteger(changes) || changes < 0) throw new Error('unexpected D1 changes');
  return changes;
}

function conflictResponse(stored, origin) {
  return jsonResponse(
    { ok: false, conflict: true, rev: stored.rev, data: stored.data },
    409,
    origin,
  );
}

/** GET /api/pull?key=K */
async function handlePull(url, env, origin) {
  const key = url.searchParams.get('key');
  if (!isValidKey(key)) return errorResponse(400, 'invalid_key', origin);

  const limited = await enforceRateLimit(env, key, origin);
  if (limited) return limited;

  const stored = await selectState(env, key);
  if (stored === null) {
    return jsonResponse({ ok: true, rev: 0, data: null, updatedAt: 0 }, 200, origin);
  }
  return jsonResponse(
    { ok: true, rev: stored.rev, data: stored.data, updatedAt: stored.updatedAt },
    200,
    origin,
  );
}

/** POST /api/push  body: {key, baseRev:int, data:object} */
async function handlePush(request, env, origin) {
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) {
    return parsed.error === 'too_large'
      ? errorResponse(413, 'payload_too_large', origin)
      : errorResponse(400, 'invalid_json', origin);
  }

  const payload = parsed.value;
  if (!isPlainObject(payload)) return errorResponse(400, 'invalid_body', origin);
  const { key, baseRev, data } = payload;
  if (!isValidKey(key)) return errorResponse(400, 'invalid_key', origin);
  if (!Number.isSafeInteger(baseRev) || baseRev < 0) {
    return errorResponse(400, 'invalid_base_rev', origin);
  }
  if (!isPlainObject(data)) return errorResponse(400, 'invalid_data', origin);

  const limited = await enforceRateLimit(env, key, origin);
  if (limited) return limited;

  const now = Date.now();
  const dataText = JSON.stringify(data);

  if (baseRev === 0) {
    // 首次推送：单条原子 INSERT-OR-IGNORE。并发/已有记录 → changes=0 → 读当前行 409，绝不覆盖。
    const result = await env.DG_DB.prepare(SQL.insertFirst).bind(key, dataText, now).run();
    const changes = changesOf(result);
    if (changes === 1) {
      return jsonResponse({ ok: true, rev: 1 }, 200, origin);
    }
    if (changes !== 0) throw new Error('unexpected insert changes');
    const stored = await selectState(env, key);
    if (stored === null) throw new Error('insert ignored but state row missing');
    return conflictResponse(stored, origin);
  }

  // 递增推送：单条原子 CAS（baseRev 必须等于当前 rev）。changes=0 → 读当前行 409。
  const result = await env.DG_DB
    .prepare(SQL.casUpdate)
    .bind(dataText, now, key, baseRev)
    .run();
  const changes = changesOf(result);
  if (changes === 1) {
    return jsonResponse({ ok: true, rev: baseRev + 1 }, 200, origin);
  }
  if (changes !== 0) throw new Error('unexpected update changes');
  const stored = await selectState(env, key);
  if (stored === null) {
    // baseRev>0 但服务端无记录：服务端当前为 rev 0 / 无数据 → 409；绝不写 rev=1 覆盖。
    return jsonResponse({ ok: false, conflict: true, rev: 0, data: null }, 409, origin);
  }
  return conflictResponse(stored, origin);
}

export default {
  /**
   * Cloudflare Worker 入口。
   * @param {Request} request
   * @param {{ DG_DB: D1Database, ALLOWED_ORIGINS?: string, RATE_LIMIT?: string }} env
   */
  async fetch(request, env) {
    let origin = null;
    try {
      origin = resolveOrigin(request, env);
      const url = new URL(request.url);
      const path = url.pathname;
      const method = request.method;

      // 预检：OPTIONS /api/* → 204 + CORS 头（不消耗限流配额，不访问 D1）。
      if (method === 'OPTIONS') {
        if (path.startsWith('/api/')) return preflightResponse(origin);
        return errorResponse(404, 'not_found', origin);
      }

      if (path === '/api/pull') {
        if (method === 'GET') return await handlePull(url, env, origin);
        return errorResponse(405, 'method_not_allowed', origin, { allow: 'GET, OPTIONS' });
      }

      if (path === '/api/push') {
        if (method === 'POST') return await handlePush(request, env, origin);
        return errorResponse(405, 'method_not_allowed', origin, { allow: 'POST, OPTIONS' });
      }

      return errorResponse(404, 'not_found', origin);
    } catch {
      // D1 异常（表缺失/超限/连接失败/行损坏等）统一 500 db_error；不打日志，避免泄露同步码/数据。
      return errorResponse(500, 'db_error', origin);
    }
  },

  /**
   * 每日 Cron（wrangler.toml `[triggers] crons = ["17 3 * * *"]`，UTC 03:17）：
   * 清理 180 天前的 state 与 48 小时前的 rate 计数。
   * 异常已在 runCleanup 内吞掉（不抛错、不打印）；返回结果仅供本地测试，运行时忽略。
   */
  async scheduled(event, env, ctx) {
    const work = runCleanup(env);
    if (ctx && typeof ctx.waitUntil === 'function') {
      try {
        // 与下方 await 同一个 promise；即使运行时只等待 waitUntil，也能保证清理完成。
        ctx.waitUntil(work);
      } catch {
        /* waitUntil 不可用时忽略，下方仍会 await */
      }
    }
    return await work;
  },
};
