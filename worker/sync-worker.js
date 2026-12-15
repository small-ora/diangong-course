/**
 * 低压电工课程 · 多设备进度同步 Worker（Cloudflare Workers，ES module）
 *
 * 契约来源：docs/SPEC.md §14.2（冻结基线 6049172）。
 * 存储：KV binding `DG_KV`
 *   - `s:<key>`          同步数据 `{rev, data, updatedAt}`，TTL 180 天（15552000s）
 *   - `r:<key>:<hour>`   每同步码每小时限流计数，TTL 2 小时（7200s）
 *
 * 隐私：不打日志（不输出数据/同步码/IP/UA），KV 只保存学习进度 JSON 与限流计数。
 *
 * 约定：
 *   - key 必须匹配 `^[A-Z2-7]{10}$`（用 length 严格校验，避免 `$` 匹配末尾换行）。
 *   - `updatedAt` 为写入时刻的 Unix 毫秒时间戳（Date.now()）。
 *   - 409 不写入；KV 无记录时首次 push 强制 rev=1。
 *   - KV 最终一致：同 isolate 内用按 key 的内存串行锁避免并发 push 静默覆盖；
 *     跨 isolate/边缘节点仍依赖 KV 的最终一致性（见 README 与交付报告）。
 */

const SYNC_KEY_RE = /^[A-Z2-7]{10}$/;
const MAX_BODY_BYTES = 64 * 1024; // 请求体上限 64KB
const DATA_TTL_SECONDS = 15552000; // 180 天
const RATE_TTL_SECONDS = 7200; // 2 小时
const DEFAULT_RATE_LIMIT = 120; // 每同步码每小时请求上限
const HOUR_MS = 60 * 60 * 1000;
const DATA_PREFIX = 's:';
const RATE_PREFIX = 'r:';

const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

/** 同 isolate 内按同步码串行化 push 的读-改-写；防止同一 isolate 并发推送静默覆盖。 */
const PUSH_LOCKS = new Map();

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
 * 每同步码每小时最多 RATE_LIMIT 次（非原子读改写，可接受）：
 * 计数键 `r:<key>:<hourEpoch>`，TTL 2 小时。
 * 返回 429 响应表示超限，返回 null 表示放行。
 */
async function enforceRateLimit(env, key, origin) {
  const limit = resolveRateLimit(env);
  const now = Date.now();
  const hourEpoch = Math.floor(now / HOUR_MS);
  const counterKey = `${RATE_PREFIX}${key}:${hourEpoch}`;
  const raw = await env.DG_KV.get(counterKey);
  let previous = 0;
  if (raw !== null && raw !== undefined) {
    const parsed = Number.parseInt(String(raw), 10);
    if (Number.isFinite(parsed) && parsed > 0) previous = parsed;
  }
  const count = previous + 1;
  await env.DG_KV.put(counterKey, String(count), { expirationTtl: RATE_TTL_SECONDS });
  if (count > limit) {
    const retryAfter = Math.max(1, 3600 - Math.floor((now % HOUR_MS) / 1000));
    return errorResponse(429, 'rate_limited', origin, { 'retry-after': String(retryAfter) });
  }
  return null;
}

/** 读取并校验 KV 中的同步记录；无记录返回 null；记录损坏抛错（→ 500 kv_error）。 */
async function readStored(env, key) {
  const raw = await env.DG_KV.get(`${DATA_PREFIX}${key}`);
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') throw new Error('unexpected KV value type');
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('corrupt KV record');
  }
  if (
    !isPlainObject(parsed) ||
    !Number.isSafeInteger(parsed.rev) ||
    parsed.rev < 1 ||
    !Number.isSafeInteger(parsed.updatedAt) ||
    parsed.updatedAt < 0 ||
    !isPlainObject(parsed.data)
  ) {
    throw new Error('invalid KV record');
  }
  return { rev: parsed.rev, data: parsed.data, updatedAt: parsed.updatedAt };
}

async function writeStored(env, key, record) {
  await env.DG_KV.put(`${DATA_PREFIX}${key}`, JSON.stringify(record), {
    expirationTtl: DATA_TTL_SECONDS,
  });
}

/**
 * 读取请求体，硬上限 64KB：先看 Content-Length，再流式累计字节数；
 * 超限立即取消读取并返回 { tooLarge: true }，不会把整个大 body 读进内存。
 */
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

/** 同 isolate 内按 key 串行执行 fn（push 的读-改-写临界区）。 */
async function withKeyLock(key, fn) {
  while (PUSH_LOCKS.has(key)) {
    try {
      await PUSH_LOCKS.get(key);
    } catch {
      /* 前一个临界区异常也继续排队 */
    }
  }
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  PUSH_LOCKS.set(key, gate);
  try {
    return await fn();
  } finally {
    if (PUSH_LOCKS.get(key) === gate) PUSH_LOCKS.delete(key);
    release();
  }
}

/** GET /api/pull?key=K */
async function handlePull(url, env, origin) {
  const key = url.searchParams.get('key');
  if (!isValidKey(key)) return errorResponse(400, 'invalid_key', origin);

  const limited = await enforceRateLimit(env, key, origin);
  if (limited) return limited;

  const stored = await readStored(env, key);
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

  return withKeyLock(key, async () => {
    const stored = await readStored(env, key);
    if (stored === null) {
      // 无记录：丢弃客户端 baseRev，首次写入固定 rev=1（SPEC §14.2）。
      await writeStored(env, key, { rev: 1, data, updatedAt: Date.now() });
      return jsonResponse({ ok: true, rev: 1 }, 200, origin);
    }
    if (baseRev !== stored.rev) {
      // 冲突：不写入，返回服务端当前 rev 与 data，供客户端合并后重推。
      return jsonResponse(
        { ok: false, conflict: true, rev: stored.rev, data: stored.data },
        409,
        origin,
      );
    }
    const nextRev = stored.rev + 1;
    await writeStored(env, key, { rev: nextRev, data, updatedAt: Date.now() });
    return jsonResponse({ ok: true, rev: nextRev }, 200, origin);
  });
}

export default {
  /**
   * Cloudflare Worker 入口。
   * @param {Request} request
   * @param {{ DG_KV: KVNamespace, ALLOWED_ORIGINS?: string, RATE_LIMIT?: string }} env
   */
  async fetch(request, env) {
    let origin = null;
    try {
      origin = resolveOrigin(request, env);
      const url = new URL(request.url);
      const path = url.pathname;
      const method = request.method;

      // 预检：OPTIONS /api/* → 204 + CORS 头（不消耗限流配额）。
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
      // 任何 KV 异常（或未预期异常）都返回 JSON 500；不打日志，避免泄露同步码/数据。
      return errorResponse(500, 'kv_error', origin);
    }
  },
};
