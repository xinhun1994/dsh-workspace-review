/**
 * 端到端自检：假 ctx 驱动真实的 index.js / store.js / http-api.js 串接。
 *
 * 覆盖任务书验收项：
 * 1. 工作区外写入触发一次待决审核；
 * 2. `POST decision { choice: 'type-allow' }` 后关卡返回 `{ kind: 'allow' }`；
 * 3. 第二次同类型申请直接 `{ kind: 'allow' }`，日志 `source: 'auto'`；
 * 4. 记录接口能读到两条。
 */
// @AI-Begin Uz6Wo 20261209 Claude Code
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';

import { apply } from '../index.js';
import { API_PATHS } from '../http-api.js';

/** 未接管决策时的透传返回值（对应 waterfall 的 next()）。 */
const PASSTHROUGH = Symbol('next');
const nextFn = () => PASSTHROUGH;

const createdHomes = [];
after(() => {
  for (const dir of createdHomes) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // 清理失败不影响结论
    }
  }
});

/**
 * 新建一个临时 DSH_HOME。
 * @returns 目录路径。
 */
function freshHome() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-wr-smoke-'));
  createdHomes.push(dir);
  return dir;
}

/**
 * 造一个假 ctx。
 * @param options `{ preset, names }`。
 * @returns 句柄。
 */
function makeCtx(options = {}) {
  const listeners = new Map();
  const effects = [];
  const routes = new Map();
  const warnings = [];
  // @AI-Begin Cx6Lr 20261209 Claude Code
  /** 捕获 ctx.emit 的事件，供跨插件事件断言。 */
  const emitted = [];
  // @AI-End Cx6Lr 20261209 Claude Code
  const preset = options.preset ?? 'workspace-review';
  const current = options.current ?? (() => preset);
  const services = new Map();
  const webServer = {
    register(route) {
      routes.set(route.path, route);
      return () => routes.delete(route.path);
    },
  };
  services.set('webServer', webServer);
  const ctx = {
    logger: {
      warn: (message) => warnings.push(String(message)),
      info: () => {},
      error: () => {},
    },
    permissionPresets: {
      names: options.names ?? ['read-only', 'workspace-write', 'danger-full-access', 'workspace-review'],
      current: (session) => current(session),
      set: () => {},
    },
    sessions: { list: () => [] },
    get: (name) => services.get(name),
    // @AI-Begin Dy3Vw 20261209 Claude Code
    emit(name, payload) {
      emitted.push({ name, payload });
      return true;
    },
    // @AI-End Dy3Vw 20261209 Claude Code
    inject: () => {},
    on(name, fn) {
      const entry = { fn };
      const list = listeners.get(name) ?? [];
      list.push(entry);
      listeners.set(name, list);
      return () => {
        const bucket = listeners.get(name) ?? [];
        const index = bucket.indexOf(entry);
        if (index >= 0) bucket.splice(index, 1);
      };
    },
    effect(fn, label) {
      let dispose = () => {};
      const produced = fn();
      if (produced !== null && typeof produced === 'object' && typeof produced.next === 'function') {
        const yielded = [];
        let step = produced.next();
        while (step.done !== true) {
          yielded.push(step.value);
          step = produced.next();
        }
        dispose = () => {
          for (const item of [...yielded].reverse()) {
            if (typeof item === 'function') item();
          }
        };
      } else if (typeof produced === 'function') {
        dispose = produced;
      }
      effects.push({ label, dispose });
      return dispose;
    },
  };
  // @AI-Begin Ez9Ax 20261209 Claude Code
  return { ctx, listeners, effects, routes, warnings, emitted, webServer };
  // @AI-End Ez9Ax 20261209 Claude Code
}

/**
 * 安装插件并返回驱动句柄。
 * @param options `{ preset, config, dshHome }`。
 * @returns 句柄。
 */
function install(options = {}) {
  process.env.DSH_HOME = options.dshHome ?? freshHome();
  const harness = makeCtx(options);
  apply(harness.ctx, {
    classifier: 'rules',
    aiTimeoutMs: 1000,
    decisionTimeoutMs: options.decisionTimeoutMs ?? 5000,
    ...(options.config ?? {}),
  });
  const pre = (harness.listeners.get('tools/pre-execute') ?? [])[0];
  const disposed = (harness.listeners.get('session/disposed') ?? [])[0];
  assert.ok(pre !== undefined, 'tools/pre-execute 监听器必须注册');
  assert.ok(disposed !== undefined, 'session/disposed 监听器必须注册');
  assert.strictEqual(pre.fn.length, 2, 'pre-execute 必须是 (exec, next) 形式');
  assert.strictEqual(pre.fn.constructor.name, 'AsyncFunction', 'pre-execute 必须返回 Promise');
  return { ...harness, pre, disposed };
}

/**
 * 调一个已注册的 HTTP 路由。
 * @param harness install 返回的句柄。
 * @param method HTTP 方法。
 * @param target 路径（可带 query）。
 * @param body 请求体对象。
 * @returns 假响应。
 */
async function request(harness, method, target, body) {
  const lookup = target.split('?')[0];
  const route = harness.routes.get(lookup);
  assert.ok(route !== undefined, `路由必须注册：${lookup}（当前 ${JSON.stringify([...harness.routes.keys()])}）`);
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  req.method = method;
  req.url = target;
  const res = {
    status: 0,
    headers: {},
    writableEnded: false,
    raw: '',
    payload: undefined,
    setHeader(key, value) {
      this.headers[key] = value;
    },
    writeHead(status, headers) {
      this.status = status;
      if (headers !== undefined) Object.assign(this.headers, headers);
    },
    end(text) {
      this.writableEnded = true;
      this.raw = text ?? '';
      this.payload = this.raw === '' ? null : JSON.parse(this.raw);
    },
  };
  await route.handler(req, res);
  return res;
}

/**
 * 轮询直到条件成立。
 * @param predicate 异步条件。
 * @param label 失败说明。
 * @param timeoutMs 上限。
 * @returns 无。
 */
async function waitFor(predicate, label, timeoutMs = 3000) {
  const started = Date.now();
  for (;;) {
    if (await predicate()) return;
    if (Date.now() - started > timeoutMs) throw new Error(`等待超时：${label}`);
    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
  }
}

/**
 * 造一个会话。
 * @param id 会话 id。
 * @returns 会话对象。
 */
function mkSession(id) {
  return { id, title: '演示会话', header: { cwd: 'D:\\ws' } };
}
// @AI-End Uz6Wo 20261209 Claude Code

// @AI-Begin Va9Xp 20261209 Claude Code
test('端到端：待决 → type-allow → 同类型自动放行 → 两条日志', async () => {
  const harness = install();
  const session = mkSession('sess-1');
  const controller = new AbortController();

  const first = harness.pre.fn({
    name: 'write',
    args: { file_path: 'D:\\other\\a.txt', content: 'x' },
    callId: 'c1',
    signal: controller.signal,
    agent: { session },
  }, nextFn);

  await waitFor(async () => {
    const res = await request(harness, 'GET', API_PATHS.pending);
    return res.payload.pending.length === 1;
  }, '等待第一条待决审核');

  const pendingRes = await request(harness, 'GET', API_PATHS.pending);
  assert.equal(pendingRes.status, 200);
  const pending = pendingRes.payload.pending[0];
  assert.equal(pending.category, '文件写入');
  assert.match(pending.title, /写入工作区外文件/);
  assert.equal(pending.sessionTitle, '演示会话');
  assert.match(pending.detail, /d:\\other\\a\.txt/);
  assert.equal(pending.tool, 'write');
  // @AI-Begin Sm3Nc 20261209 Claude Code
  assert.equal(pending.classifier, 'rules', '强制 rules 配置下卡片来源应为规则摘要');
  // @AI-End Sm3Nc 20261209 Claude Code

  // @AI-Begin Fw2By 20261209 Claude Code
  const askedEvents = harness.emitted.filter((row) => row.name === 'workspace-review/asked');
  assert.equal(askedEvents.length, 1, '新建待决必须转发 workspace-review/asked');
  assert.equal(askedEvents[0].payload.id, pending.id);
  assert.equal(askedEvents[0].payload.sessionId, 'sess-1');
  assert.equal(askedEvents[0].payload.sessionTitle, '演示会话');
  assert.equal(askedEvents[0].payload.category, '文件写入');
  assert.equal(askedEvents[0].payload.tool, 'write');
  // @AI-End Fw2By 20261209 Claude Code

  const decision = await request(harness, 'POST', API_PATHS.decision, { id: pending.id, choice: 'type-allow' });
  assert.equal(decision.status, 200);
  assert.deepEqual(decision.payload, { ok: true });

  assert.deepEqual(await first, { kind: 'allow' }, '决策后原关卡必须放行');

  // @AI-Begin Gx7Cd 20261209 Claude Code
  const decidedEvents = harness.emitted.filter((row) => row.name === 'workspace-review/decided');
  assert.equal(decidedEvents.length, 1, '结算必须转发 workspace-review/decided');
  assert.equal(decidedEvents[0].payload.id, pending.id);
  assert.equal(decidedEvents[0].payload.decision, 'allow');
  assert.equal(decidedEvents[0].payload.choice, 'type-allow');
  assert.equal(decidedEvents[0].payload.source, 'manual');
  assert.equal(decidedEvents[0].payload.reason, undefined, '事件不应携带可能很长的 reason');
  // @AI-End Gx7Cd 20261209 Claude Code

  const second = await harness.pre.fn({
    name: 'write',
    args: { file_path: 'D:\\other\\b.txt', content: 'y' },
    callId: 'c2',
    signal: new AbortController().signal,
    agent: { session },
  }, nextFn);
  assert.deepEqual(second, { kind: 'allow' }, '同类型第二次申请应直接放行');

  // @AI-Begin Hy4Ef 20261209 Claude Code
  assert.equal(
    harness.emitted.filter((row) => row.name === 'workspace-review/asked').length,
    1,
    '同类型自动放行路径不得发审核申请事件',
  );
  // @AI-End Hy4Ef 20261209 Claude Code

  const pendingAfter = await request(harness, 'GET', API_PATHS.pending);
  assert.deepEqual(pendingAfter.payload.pending, [], '不应残留待决申请');

  const records = await request(harness, 'GET', `${API_PATHS.records}?limit=50`);
  assert.equal(records.status, 200);
  assert.equal(records.payload.total, 2);
  assert.equal(records.payload.items.length, 2);
  const [newest, oldest] = records.payload.items;
  assert.equal(newest.source, 'auto');
  assert.equal(newest.choice, 'rule-allow');
  assert.equal(newest.decision, 'allow');
  assert.equal(oldest.source, 'manual');
  assert.equal(oldest.choice, 'type-allow');
  assert.equal(oldest.decision, 'allow');

  const cleared = await request(harness, 'POST', API_PATHS.clearRecords, {});
  assert.equal(cleared.status, 200);
  assert.deepEqual(cleared.payload, { ok: true, removed: 2 });
  const empty = await request(harness, 'GET', `${API_PATHS.records}?limit=50`);
  assert.equal(empty.payload.total, 0);
});

test('非 workspace-review 预设完全透传', async () => {
  const harness = install({ preset: 'workspace-write' });
  const session = mkSession('sess-2');
  const result = await harness.pre.fn({
    name: 'write',
    args: { file_path: 'D:\\other\\a.txt' },
    callId: 'c1',
    signal: new AbortController().signal,
    agent: { session },
  }, nextFn);
  assert.strictEqual(result, PASSTHROUGH);
  const pending = await request(harness, 'GET', API_PATHS.pending);
  assert.deepEqual(pending.payload.pending, []);
});
// @AI-End Va9Xp 20261209 Claude Code

// @AI-Begin Wb3Yq 20261209 Claude Code
test('调用中止：关卡拒绝并记 auto/cancelled', async () => {
  const harness = install();
  const session = mkSession('sess-3');
  const controller = new AbortController();
  const gate = harness.pre.fn({
    name: 'delete_file',
    args: { path: 'D:\\other\\a.txt' },
    callId: 'c1',
    signal: controller.signal,
    agent: { session },
  }, nextFn);

  await waitFor(async () => (await request(harness, 'GET', API_PATHS.pending)).payload.pending.length === 1, '等待待决');
  controller.abort();
  const result = await gate;
  assert.equal(result.kind, 'deny');
  assert.match(result.reason, /已取消/);
  const pending = await request(harness, 'GET', API_PATHS.pending);
  assert.deepEqual(pending.payload.pending, []);
  const records = await request(harness, 'GET', `${API_PATHS.records}?limit=10`);
  assert.equal(records.payload.total, 1);
  assert.equal(records.payload.items[0].source, 'auto');
  assert.equal(records.payload.items[0].choice, 'cancelled');
  assert.equal(records.payload.items[0].category, '文件删除');
});

test('会话销毁：待决自动拒绝并清空规则', async () => {
  const harness = install();
  const session = mkSession('sess-4');
  const gate = harness.pre.fn({
    name: 'mcp__github__create_issue',
    args: {},
    callId: 'c1',
    signal: new AbortController().signal,
    agent: { session },
  }, nextFn);
  await waitFor(async () => (await request(harness, 'GET', API_PATHS.pending)).payload.pending.length === 1, '等待待决');
  await harness.disposed.fn(session);
  const result = await gate;
  assert.equal(result.kind, 'deny');
  assert.match(result.reason, /会话已结束/);
  const pending = await request(harness, 'GET', API_PATHS.pending);
  assert.deepEqual(pending.payload.pending, []);
  const records = await request(harness, 'GET', `${API_PATHS.records}?limit=10`);
  assert.equal(records.payload.items[0].choice, 'session-disposed');
  assert.equal(records.payload.items[0].category, '外部服务');
});

test('审核超时：自动拒绝并记 auto/timeout', async () => {
  const harness = install({ decisionTimeoutMs: 30 });
  const session = mkSession('sess-5');
  const result = await harness.pre.fn({
    name: 'run_code',
    args: { code: 'print(1)' },
    callId: 'c1',
    signal: new AbortController().signal,
    agent: { session },
  }, nextFn);
  assert.equal(result.kind, 'deny');
  assert.match(result.reason, /超时/);
  const records = await request(harness, 'GET', `${API_PATHS.records}?limit=10`);
  assert.equal(records.payload.items[0].choice, 'timeout');
  assert.equal(records.payload.items[0].source, 'auto');
  assert.equal(records.payload.items[0].category, '代码执行');
});
// @AI-End Wb3Yq 20261209 Claude Code