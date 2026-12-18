/**
 * dsh-workspace-review HTTP 接口层（host 半）。
 *
 * 四个同源接口，供侧栏页面与弹窗轮询：
 * - `GET  /api/dsh-workspace-review/pending`        → 当前待决审核
 * - `POST /api/dsh-workspace-review/decision`       → 四选一结算
 * - `GET  /api/dsh-workspace-review/records?limit=` → 审核记录
 * - `POST /api/dsh-workspace-review/records/clear`  → 清空记录
 *
 * `webServer` 一律经 `ctx.get('webServer')` 动态获取；未就绪时走 `ctx.inject`
 * 延迟注册。请求体上限 64KB，JSON 非法回 400。
 */

// @AI-Begin Jk3Xc 20261209 Claude Code
import { DECISION_CHOICES } from './store.js';

/** 接口前缀。 */
const BASE_PATH = '/api/dsh-workspace-review';

/** 四个接口的固定路径。 */
export const API_PATHS = Object.freeze({
  pending: `${BASE_PATH}/pending`,
  decision: `${BASE_PATH}/decision`,
  records: `${BASE_PATH}/records`,
  clearRecords: `${BASE_PATH}/records/clear`,
});

/** POST 请求体上限：64KB。 */
const MAX_BODY_BYTES = 64 * 1024;

/**
 * 判断一个值是否为普通对象。
 * @param value 候选值。
 * @returns 普通对象返回 true。
 */
function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
// @AI-End Jk3Xc 20261209 Claude Code

// @AI-Begin Qx4Aa 20261209 Claude Code
/**
 * 取请求方法（大写）。
 * @param req Node 请求。
 * @returns 方法名。
 */
function methodOf(req) {
  return typeof req?.method === 'string' ? req.method.toUpperCase() : '';
}
// @AI-End Qx4Aa 20261209 Claude Code

// @AI-Begin Ry7Bb 20261209 Claude Code
/**
 * 回写一条 JSON 响应：固定 UTF-8 与 no-store。
 * @param res Node 响应。
 * @param status HTTP 状态码。
 * @param body 可序列化响应体。
 * @returns 无。
 */
export function sendJson(res, status, body) {
  if (res?.writableEnded === true) return;
  const text = JSON.stringify(body === undefined ? null : body);
  try {
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    });
    res.end(text);
  } catch {
    try {
      res.end();
    } catch {
      // 连接已断开，无从回写
    }
  }
}
// @AI-End Ry7Bb 20261209 Claude Code

// @AI-Begin Sz2Cc 20261209 Claude Code
/**
 * 读取并解析 JSON 请求体，超过上限立即拒绝。
 * @param req Node 请求。
 * @param limitBytes 字节上限。
 * @returns 解析后的 JSON 值。
 * @throws Error 超限、空体或 JSON 非法（消息可直接回给调用方）。
 */
export function readJsonBody(req, limitBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const fail = (message) => {
      if (settled) return;
      settled = true;
      reject(new Error(message));
    };
    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > limitBytes) {
        fail(`请求体超过 ${Math.trunc(limitBytes / 1024)}KB 上限`);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').replace(/^﻿/, '').trim();
      if (raw === '') {
        reject(new Error('请求体不能为空，需要 JSON 对象'));
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('请求体不是合法 JSON'));
      }
    });
    req.on('error', (error) => {
      fail(error instanceof Error ? error.message : String(error));
    });
  });
}
// @AI-End Sz2Cc 20261209 Claude Code

// @AI-Begin Km6Yt 20261209 Claude Code
/**
 * `GET /pending` handler。
 * @param store 存储实例。
 * @returns Node handler。
 */
function pendingHandler(store) {
  return (req, res) => {
    if (methodOf(req) !== 'GET') {
      sendJson(res, 405, { ok: false, error: '只支持 GET' });
      return;
    }
    sendJson(res, 200, { ok: true, pending: store.listPending() });
  };
}
// @AI-End Km6Yt 20261209 Claude Code

// @AI-Begin Ub5Ee 20261209 Claude Code
/**
 * `POST /decision` handler：body `{ id, choice }`。
 * @param store 存储实例。
 * @returns Node handler。
 */
function decisionHandler(store) {
  return async (req, res) => {
    if (methodOf(req) !== 'POST') {
      sendJson(res, 405, { ok: false, error: '只支持 POST' });
      return;
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (error) {
      sendJson(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) });
      return;
    }
    if (!isRecord(body)) {
      sendJson(res, 400, { ok: false, error: '请求体必须是 JSON 对象' });
      return;
    }
    const id = typeof body.id === 'string' ? body.id : '';
    const choice = typeof body.choice === 'string' ? body.choice : '';
    if (id.length === 0) {
      sendJson(res, 400, { ok: false, error: '缺少 id' });
      return;
    }
    if (!DECISION_CHOICES.includes(choice)) {
      sendJson(res, 400, { ok: false, error: 'choice 必须是 once-allow / type-allow / once-deny / type-deny' });
      return;
    }
    let result;
    try {
      result = await store.decide(id, choice);
    } catch (error) {
      sendJson(res, 500, { ok: false, error: error instanceof Error ? error.message : String(error) });
      return;
    }
    if (!result.ok) {
      sendJson(res, 404, { ok: false, error: result.error });
      return;
    }
    sendJson(res, 200, { ok: true });
  };
}
// @AI-End Ub5Ee 20261209 Claude Code

// @AI-Begin Vc8Ff 20261209 Claude Code
/**
 * `GET /records?limit=` handler。
 * @param store 存储实例。
 * @returns Node handler。
 */
function recordsHandler(store) {
  return async (req, res) => {
    if (methodOf(req) !== 'GET') {
      sendJson(res, 405, { ok: false, error: '只支持 GET' });
      return;
    }
    let limit = 200;
    try {
      const url = new URL(typeof req.url === 'string' ? req.url : API_PATHS.records, 'http://localhost');
      const raw = url.searchParams.get('limit');
      if (raw !== null) {
        const parsed = Number.parseInt(raw, 10);
        if (Number.isFinite(parsed)) limit = parsed;
      }
    } catch {
      // URL 异常时用默认条数
    }
    try {
      const { total, items } = await store.readRecords(limit);
      sendJson(res, 200, { ok: true, total, items });
    } catch (error) {
      sendJson(res, 500, { ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  };
}
// @AI-End Vc8Ff 20261209 Claude Code

// @AI-Begin Wd3Gg 20261209 Claude Code
/**
 * `POST /records/clear` handler。
 * @param store 存储实例。
 * @returns Node handler。
 */
function clearRecordsHandler(store) {
  return async (req, res) => {
    if (methodOf(req) !== 'POST') {
      sendJson(res, 405, { ok: false, error: '只支持 POST' });
      return;
    }
    try {
      const removed = await store.clearRecords();
      sendJson(res, 200, { ok: true, removed });
    } catch (error) {
      sendJson(res, 500, { ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  };
}
// @AI-End Wd3Gg 20261209 Claude Code

// @AI-Begin Ln9Bv 20261209 Claude Code
/**
 * 取 webServer 服务：只走 `ctx.get`，任何异常都回退 null（桌面端可能没有）。
 * @param ctx Host 上下文。
 * @returns 可用的 webServer 或 null。
 */
function webServerOf(ctx) {
  if (ctx === null || ctx === undefined) return null;
  if (typeof ctx.get !== 'function') return null;
  try {
    const server = ctx.get('webServer');
    if (server !== null && server !== undefined && typeof server.register === 'function') return server;
  } catch {
    return null;
  }
  return null;
}
// @AI-End Ln9Bv 20261209 Claude Code

// @AI-Begin Xe6Hh 20261209 Claude Code
/**
 * 把四个接口注册到 webServer；服务未就绪时注入子 fiber 等待。
 * @param ctx Host 上下文。
 * @param routes `{ kind, path, handler }` 数组。
 * @param logger 可选日志器。
 * @returns 无。
 */
function installRoutes(ctx, routes, logger) {
  const install = (server) => () => {
    const disposers = [];
    for (const route of routes) {
      try {
        const dispose = server.register(route);
        if (typeof dispose === 'function') disposers.push(dispose);
      } catch (error) {
        try {
          logger?.warn?.(`workspace-review: 注册接口 ${route.path} 失败：${error instanceof Error ? error.message : String(error)}`);
        } catch {
          // 日志器异常不影响其它接口
        }
      }
    }
    return () => {
      for (const dispose of disposers.reverse()) {
        try {
          dispose();
        } catch {
          // 单个接口卸载失败不影响其它接口
        }
      }
    };
  };

  const webServer = webServerOf(ctx);
  if (webServer !== null && typeof ctx.effect === 'function') {
    ctx.effect(install(webServer), 'workspace-review: http routes');
    return;
  }
  if (typeof ctx.inject === 'function') {
    ctx.inject(['webServer'], (child) => {
      if (typeof child?.effect !== 'function') return;
      const server = child.webServer ?? webServerOf(child);
      if (server === null || server === undefined || typeof server.register !== 'function') return;
      child.effect(install(server), 'workspace-review: http routes (deferred)');
    });
  }
}
// @AI-End Xe6Hh 20261209 Claude Code

// @AI-Begin Yf1Ii 20261209 Claude Code
/**
 * 注册四个 HTTP 接口。
 * @param options `{ ctx, store, logger }`。
 * @returns 无。
 */
export function registerHttpApi(options) {
  const { ctx, store, logger } = isRecord(options) ? options : {};
  if (!store) return;
  const routes = [
    { kind: 'exact', path: API_PATHS.pending, handler: pendingHandler(store) },
    { kind: 'exact', path: API_PATHS.decision, handler: decisionHandler(store) },
    { kind: 'exact', path: API_PATHS.records, handler: recordsHandler(store) },
    { kind: 'exact', path: API_PATHS.clearRecords, handler: clearRecordsHandler(store) },
  ];
  installRoutes(ctx, routes, logger);
}
// @AI-End Yf1Ii 20261209 Claude Code