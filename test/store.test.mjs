/**
 * store.js 单元测试：jsonl 追加/读取/坏行/清空、会话规则、待决结算与超时。
 *
 * 每个用例用独立的临时目录，互不影响；时钟与随机源注入，断言可复现。
 */
// @AI-Begin Mr6Og 20261209 Claude Code
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createStore } from '../store.js';

const createdDirs = [];
after(() => {
  for (const dir of createdDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // 清理失败不影响结论
    }
  }
});

/**
 * 造一个独立 store。
 * @returns {{ store: object, file: string }} store 与日志文件路径。
 */
function makeStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-wr-store-'));
  createdDirs.push(dir);
  const file = path.join(dir, 'records.jsonl');
  let counter = 0;
  const store = createStore({
    file,
    now: () => new Date('2026-12-09T00:00:00.000Z'),
    randomId: () => {
      counter += 1;
      return `id${counter}`;
    },
  });
  return { store, file };
}

/**
 * 一条基础待决条目。
 * @param overrides 覆盖字段。
 * @returns 待决条目。
 */
function entryOf(overrides = {}) {
  return {
    sessionId: 's1',
    sessionTitle: '演示会话',
    category: '文件写入',
    title: '写入工作区外文件：a.txt',
    detail: '目标：d:\\other\\a.txt',
    tool: 'write',
    workspaceRoot: 'D:\\ws',
    classifier: 'rules',
    ...overrides,
  };
}
// @AI-End Mr6Og 20261209 Claude Code

// @AI-Begin Ns9Ph 20261209 Claude Code
test('审核日志：追加、读取（最新在前）、limit、坏行跳过', async () => {
  const { store, file } = makeStore();
  await store.appendRecord({ sessionId: 's1', title: 'first', decision: 'allow', source: 'manual', choice: 'once-allow' });
  await store.appendRecord({ sessionId: 's1', title: 'second', decision: 'deny', source: 'auto', choice: 'rule-deny' });
  await store.appendRecord({ sessionId: 's2', title: 'third', decision: 'allow', source: 'manual', choice: 'type-allow', classifier: 'ai' });

  const all = await store.readRecords(200);
  assert.equal(all.total, 3);
  assert.equal(all.items.length, 3);
  assert.equal(all.items[0].title, 'third', '最新的记录应排在最前');
  assert.equal(all.items[2].title, 'first');
  assert.equal(all.items[0].classifier, 'ai');
  assert.match(all.items[0].id, /^r-/);
  assert.equal(all.items[0].at, '2026-12-09T00:00:00.000Z');

  const limited = await store.readRecords(2);
  assert.equal(limited.total, 3);
  assert.equal(limited.items.length, 2);
  assert.equal(limited.items[0].title, 'third');
  assert.equal(limited.items[1].title, 'second');

  // 手动塞一行坏 JSON，读取时应跳过
  fs.appendFileSync(file, '{不是合法 JSON}\n');
  const afterBad = await store.readRecords(200);
  assert.equal(afterBad.total, 3, '坏行必须跳过');
});

test('审核日志：清空返回删除条数', async () => {
  const { store } = makeStore();
  await store.appendRecord({ title: 'a' });
  await store.appendRecord({ title: 'b' });
  const removed = await store.clearRecords();
  assert.equal(removed, 2);
  const after = await store.readRecords(100);
  assert.equal(after.total, 0);
  assert.deepEqual(after.items, []);
});

test('会话规则：写入、命中、按会话清空', () => {
  const { store } = makeStore();
  assert.equal(store.getRule('s1', '文件写入'), undefined);
  store.setRule('s1', '文件写入', 'allow');
  store.setRule('s1', '命令执行', 'deny');
  store.setRule('s2', '文件写入', 'deny');
  assert.equal(store.getRule('s1', '文件写入'), 'allow');
  assert.equal(store.getRule('s1', '命令执行'), 'deny');
  assert.equal(store.getRule('s2', '文件写入'), 'deny');

  store.clearRules('s1');
  assert.equal(store.getRule('s1', '文件写入'), undefined);
  assert.equal(store.getRule('s2', '文件写入'), 'deny', '清空 s1 不应影响 s2');

  store.setRule('s1', '文件写入', 'bogus');
  assert.equal(store.getRule('s1', '文件写入'), undefined, '非法规则值应被忽略');
});
// @AI-End Ns9Ph 20261209 Claude Code

// @AI-Begin Ot4Qi 20261209 Claude Code
test('待决：type-allow 结算、落规则、写日志', async () => {
  const { store } = makeStore();
  const pending = store.createPending(entryOf(), 0);
  assert.equal(store.pendingCount(), 1);
  const list = store.listPending();
  assert.equal(list.length, 1);
  assert.equal(list[0].id, pending.id);
  assert.equal(list[0].tool, 'write');
  assert.equal(list[0].createdAt, '2026-12-09T00:00:00.000Z');
  assert.equal(list[0].settle, undefined, '待决公开列表不得暴露 settle');

  const decided = await store.decide(pending.id, 'type-allow');
  assert.equal(decided.ok, true);
  assert.deepEqual(await pending.promise, { kind: 'allow' });
  assert.equal(store.getRule('s1', '文件写入'), 'allow');
  assert.equal(store.pendingCount(), 0);

  const { items } = await store.readRecords(10);
  assert.equal(items.length, 1);
  assert.equal(items[0].decision, 'allow');
  assert.equal(items[0].source, 'manual');
  assert.equal(items[0].choice, 'type-allow');
  assert.equal(items[0].category, '文件写入');
  assert.equal(items[0].tool, 'write');
  assert.equal(items[0].workspaceRoot, 'D:\\ws');

  const again = await store.decide(pending.id, 'once-allow');
  assert.equal(again.ok, false, '已结算的申请不能再次结算');
});

test('待决：type-deny 落拒绝规则并返回拒绝原因', async () => {
  const { store } = makeStore();
  const pending = store.createPending(entryOf({ category: '命令执行' }), 0);
  const decided = await store.decide(pending.id, 'type-deny');
  assert.equal(decided.ok, true);
  const result = await pending.promise;
  assert.equal(result.kind, 'deny');
  assert.match(result.reason, /已拒绝/);
  assert.equal(store.getRule('s1', '命令执行'), 'deny');
});

test('待决：once-allow 不写规则', async () => {
  const { store } = makeStore();
  const pending = store.createPending(entryOf({ category: '外部服务' }), 0);
  await store.decide(pending.id, 'once-allow');
  assert.deepEqual(await pending.promise, { kind: 'allow' });
  assert.equal(store.getRule('s1', '外部服务'), undefined);
});

test('待决：非法 choice 与未知 id', async () => {
  const { store } = makeStore();
  const pending = store.createPending(entryOf(), 0);
  assert.equal((await store.decide(pending.id, 'bogus')).ok, false);
  assert.equal((await store.decide('p-missing', 'once-allow')).ok, false);
  // 未结算的申请仍在
  assert.equal(store.pendingCount(), 1);
  await store.cancel(pending.id, '测试清理');
});
// @AI-End Ot4Qi 20261209 Claude Code

// @AI-Begin St5Bm 20261209 Claude Code
test('待决：listPending 暴露 classifier 来源', async () => {
  const { store } = makeStore();
  store.createPending(entryOf({ classifier: 'ai' }), 0);
  store.createPending(entryOf({ classifier: 'rules' }), 0);
  const list = store.listPending();
  assert.deepEqual(list.map((item) => item.classifier), ['ai', 'rules']);
  for (const item of list) {
    await store.cancel(item.id, '测试清理');
  }
});
// @AI-End St5Bm 20261209 Claude Code

// @AI-Begin Pu7Rj 20261209 Claude Code
test('待决：超时自动拒绝并写 auto/timeout 日志', async () => {
  const { store } = makeStore();
  const pending = store.createPending(entryOf(), 25);
  const result = await pending.promise;
  assert.equal(result.kind, 'deny');
  assert.match(result.reason, /超时/);
  assert.equal(store.pendingCount(), 0);
  const { items } = await store.readRecords(10);
  assert.equal(items.length, 1);
  assert.equal(items[0].decision, 'deny');
  assert.equal(items[0].source, 'auto');
  assert.equal(items[0].choice, 'timeout');
});

test('待决：cancel 返回取消原因', async () => {
  const { store } = makeStore();
  const pending = store.createPending(entryOf(), 0);
  const done = await store.cancel(pending.id, '工作区审核：调用已取消');
  assert.ok(done !== null);
  const result = await pending.promise;
  assert.deepEqual(result, { kind: 'deny', reason: '工作区审核：调用已取消' });
  const { items } = await store.readRecords(10);
  assert.equal(items[0].choice, 'cancelled');
  assert.equal(items[0].source, 'auto');
});

test('会话销毁：清规则并拒绝该会话全部待决', async () => {
  const { store } = makeStore();
  store.setRule('s1', '文件写入', 'allow');
  store.setRule('s2', '文件写入', 'deny');
  const first = store.createPending(entryOf({ category: '文件写入' }), 0);
  const second = store.createPending(entryOf({ category: '命令执行' }), 0);
  const other = store.createPending(entryOf({ sessionId: 's2' }), 0);

  const removed = await store.clearSession('s1');
  assert.equal(removed, 2);
  assert.equal((await first.promise).kind, 'deny');
  assert.equal((await second.promise).kind, 'deny');
  assert.equal(store.getRule('s1', '文件写入'), undefined);
  assert.equal(store.getRule('s2', '文件写入'), 'deny');
  assert.equal(store.pendingCount(), 1, '其它会话的待决不受影响');

  const { items } = await store.readRecords(10);
  assert.equal(items.filter((item) => item.choice === 'session-disposed').length, 2);

  await store.cancel(other.id, '测试清理');
});

test('插件卸载：disposePending 拒绝剩余待决', async () => {
  const { store } = makeStore();
  const pending = store.createPending(entryOf(), 0);
  const removed = await store.disposePending();
  assert.equal(removed, 1);
  const result = await pending.promise;
  assert.equal(result.kind, 'deny');
  assert.match(result.reason, /卸载/);
  assert.equal(store.pendingCount(), 0);
});
// @AI-End Pu7Rj 20261209 Claude Code

// @AI-Begin Wq6Tz 20261209 Claude Code
/**
 * 造一个带事件回调的 store，并记录回调入参。
 * @param overrides 额外的回调覆盖（在内置记录之后调用）。
 * @returns store 与 onAsked / onSettled 的调用记录。
 */
function makeObservedStore(overrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-wr-events-'));
  createdDirs.push(dir);
  const file = path.join(dir, 'records.jsonl');
  const asked = [];
  const settled = [];
  let counter = 0;
  const store = createStore({
    file,
    now: () => new Date('2026-12-09T00:00:00.000Z'),
    randomId: () => {
      counter += 1;
      return `id${counter}`;
    },
    onAsked: (view) => {
      asked.push(view);
      if (typeof overrides.onAsked === 'function') overrides.onAsked(view);
    },
    onSettled: (view, outcome) => {
      settled.push({ view, outcome });
      if (typeof overrides.onSettled === 'function') overrides.onSettled(view, outcome);
    },
  });
  return { store, asked, settled };
}
// @AI-End Wq6Tz 20261209 Claude Code

// @AI-Begin Xc4Bn 20261209 Claude Code
test('事件：createPending 触发 onAsked，视图与 listPending 一致', async () => {
  const { store, asked } = makeObservedStore();
  const pending = store.createPending(entryOf(), 0);
  assert.equal(asked.length, 1, 'onAsked 必须只调用一次');
  const view = store.listPending()[0];
  assert.deepEqual(asked[0], view, '事件视图必须与待决列表字段一致');
  assert.equal(asked[0].id, pending.id);
  assert.equal(asked[0].sessionId, 's1');
  assert.equal(asked[0].category, '文件写入');
  assert.equal(asked[0].title, '写入工作区外文件：a.txt');
  assert.equal(asked[0].tool, 'write');
  await store.cancel(pending.id, '测试清理');
});
// @AI-End Xc4Bn 20261209 Claude Code

// @AI-Begin Yd9Cq 20261209 Claude Code
test('事件：decide 后 onSettled 收到决策，且待决已移除', async () => {
  let pendingInSettled = -1;
  const { store, settled } = makeObservedStore({
    onSettled: () => {
      pendingInSettled = store.listPending().length;
    },
  });
  const pending = store.createPending(entryOf(), 0);
  const result = await store.decide(pending.id, 'once-allow');
  assert.equal(result.ok, true);
  assert.equal(settled.length, 1);
  assert.equal(settled[0].view.id, pending.id);
  assert.equal(settled[0].outcome.decision, 'allow');
  assert.equal(settled[0].outcome.choice, 'once-allow');
  assert.equal(pendingInSettled, 0, 'onSettled 回调里不应再看到该待决');
});
// @AI-End Yd9Cq 20261209 Claude Code

// @AI-Begin Zf2Gh 20261209 Claude Code
test('事件：超时自动拒绝触发 onSettled（auto/timeout）', async () => {
  const { store, settled } = makeObservedStore();
  const pending = store.createPending(entryOf(), 25);
  const result = await pending.promise;
  assert.equal(result.kind, 'deny');
  assert.equal(settled.length, 1);
  assert.equal(settled[0].view.id, pending.id);
  assert.equal(settled[0].outcome.decision, 'deny');
  assert.equal(settled[0].outcome.source, 'auto');
  assert.equal(settled[0].outcome.choice, 'timeout');
  assert.equal(store.pendingCount(), 0);
});
// @AI-End Zf2Gh 20261209 Claude Code

// @AI-Begin At5Jm 20261209 Claude Code
test('事件：cancel 触发 onSettled（auto/cancelled）', async () => {
  const { store, settled } = makeObservedStore();
  const pending = store.createPending(entryOf(), 0);
  const done = await store.cancel(pending.id, '工作区审核：调用已取消');
  assert.ok(done !== null);
  assert.equal(settled.length, 1);
  assert.equal(settled[0].outcome.decision, 'deny');
  assert.equal(settled[0].outcome.source, 'auto');
  assert.equal(settled[0].outcome.choice, 'cancelled');
  assert.equal(settled[0].outcome.reason, '工作区审核：调用已取消');
});
// @AI-End At5Jm 20261209 Claude Code

// @AI-Begin Bv7Kp 20261209 Claude Code
test('事件：回调抛错不影响 createPending 与 decide', async () => {
  const { store } = makeObservedStore({
    onAsked: () => {
      throw new Error('asked boom');
    },
    onSettled: () => {
      throw new Error('settled boom');
    },
  });
  const pending = store.createPending(entryOf(), 0);
  const result = await store.decide(pending.id, 'once-allow');
  assert.equal(result.ok, true, '结算回调抛错不得改变决策结果');
  assert.deepEqual(await pending.promise, { kind: 'allow' });
});
// @AI-End Bv7Kp 20261209 Claude Code