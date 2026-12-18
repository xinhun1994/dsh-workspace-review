/**
 * dsh-workspace-review 存储层。
 *
 * 三块内存/磁盘状态：
 * 1. 审核日志：`$DSH_HOME/dsh-workspace-review/records.jsonl`，追加写、单行一条 JSON，
 *    读取时坏行跳过；文件超过 5MB 时只取最后 2000 行。
 * 2. 会话规则：`Map<sessionId, Map<category, 'allow'|'deny'>>`，只在内存，
 *    会话销毁即清空，绝不落盘、不跨会话。
 * 3. 待决审核：`Map<id, entry>`，由 HTTP 决策、超时或 abort 结算。
 *
 * 本模块不做鉴权与 HTTP，纯状态管理，便于 test/ 直接构造。
 */

// @AI-Begin Yz7Cf 20261209 Claude Code
import { randomBytes } from 'node:crypto';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/** 日志文件超过该大小时，读取只取最后 2000 行。 */
const TAIL_THRESHOLD_BYTES = 5 * 1024 * 1024;

/** 大文件回读时最多保留的行数。 */
const TAIL_MAX_LINES = 2000;

/** 页面单次最多返回的记录数。 */
const MAX_READ_ITEMS = 500;

/** 待决审核上限，超过后新申请直接拒绝，避免内存被撑爆。 */
const MAX_PENDING = 500;

/** 允许的决策选项。 */
export const DECISION_CHOICES = Object.freeze(['once-allow', 'type-allow', 'once-deny', 'type-deny']);

/**
 * 判断一个值是否为普通对象。
 * @param value 候选值。
 * @returns 普通对象返回 true。
 */
function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
// @AI-End Yz7Cf 20261209 Claude Code

// @AI-Begin Jq3Np 20261209 Claude Code
/**
 * 取字符串字段，非字符串回退空串。
 * @param value 候选值。
 * @returns 字符串。
 */
function stringOf(value) {
  return typeof value === 'string' ? value : '';
}
// @AI-End Jq3Np 20261209 Claude Code

// @AI-Begin Kr6Oq 20261209 Claude Code
/**
 * 把数字夹到闭区间内。
 * @param value 候选值。
 * @param min 下限。
 * @param max 上限。
 * @param fallback 非数字时的默认值。
 * @returns 夹取后的整数。
 */
function clampInt(value, min, max, fallback) {
  const number = typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : fallback;
  return Math.min(max, Math.max(min, number));
}
// @AI-End Kr6Oq 20261209 Claude Code

// @AI-Begin Ls9Pr 20261209 Claude Code
/**
 * 统计一段字节里的换行数量。
 * @param buffer Buffer。
 * @returns 换行符个数。
 */
function countNewlines(buffer) {
  let count = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    if (buffer[i] === 0x0a) count += 1;
  }
  return count;
}
// @AI-End Ls9Pr 20261209 Claude Code

// @AI-Begin Mt2Qs 20261209 Claude Code
/**
 * 默认存储目录：`$DSH_HOME/dsh-workspace-review/`，`DSH_HOME` 缺省 `~/.dsh`。
 * @param env 环境变量对象。
 * @returns 绝对目录。
 */
export function defaultRecordsDir(env = process.env) {
  const configured = typeof env?.DSH_HOME === 'string' ? env.DSH_HOME.trim() : '';
  const home = configured === '' ? path.join(os.homedir(), '.dsh') : configured;
  return path.join(home, 'dsh-workspace-review');
}
// @AI-End Mt2Qs 20261209 Claude Code

// @AI-Begin Nu5Rt 20261209 Claude Code
/**
 * 默认审核日志文件路径。
 * @param env 环境变量对象。
 * @returns 绝对路径。
 */
export function defaultRecordsFile(env = process.env) {
  return path.join(defaultRecordsDir(env), 'records.jsonl');
}
// @AI-End Nu5Rt 20261209 Claude Code

// @AI-Begin Ab4Kd 20261209 Claude Code
/**
 * 读取文件尾部文本：文件超过 5MB 时从后往前分块读，直到凑够 2001 行。
 * @param file 目标文件。
 * @param size 文件大小（字节）。
 * @returns 尾部文本。
 */
async function readTailText(file, size) {
  const chunkSize = 256 * 1024;
  const chunks = [];
  let lines = 0;
  let position = size;
  const handle = await fsp.open(file, 'r');
  try {
    while (position > 0 && lines <= TAIL_MAX_LINES) {
      const length = Math.min(chunkSize, position);
      position -= length;
      const buffer = Buffer.alloc(length);
      await handle.read(buffer, 0, length, position);
      chunks.unshift(buffer);
      lines += countNewlines(buffer);
    }
  } finally {
    await handle.close();
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text.split(/\r?\n/).slice(-TAIL_MAX_LINES).join('\n');
}
// @AI-End Ab4Kd 20261209 Claude Code

// @AI-Begin Pw1Vv 20261209 Claude Code
/**
 * 读取日志文件里的全部有效记录（坏行跳过）。
 * @param file 日志文件。
 * @returns 记录数组（文件顺序，旧的在前）。
 */
async function readAllRecords(file) {
  let text;
  try {
    const stat = await fsp.stat(file);
    if (stat.isFile() !== true) return [];
    text = stat.size > TAIL_THRESHOLD_BYTES ? await readTailText(file, stat.size) : await fsp.readFile(file, 'utf8');
  } catch {
    return [];
  }
  const records = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    try {
      const parsed = JSON.parse(trimmed.replace(/^﻿/, ''));
      if (isRecord(parsed)) records.push(parsed);
    } catch {
      // 坏行（写了一半/外部编辑）直接跳过
    }
  }
  return records;
}
// @AI-End Pw1Vv 20261209 Claude Code

// @AI-Begin Cd9Mf 20261209 Claude Code
/**
 * 创建存储实例。
 *
 * @param options {{
 *   file?: string,
 *   now?: () => Date,
 *   randomId?: () => string,
 *   onError?: (error: Error) => void,
 * }} 可注入文件路径、时钟与随机源，便于测试。
 * @returns 存储 API（日志 / 规则 / 待决三组方法）。
 */
export function createStore(options = {}) {
  const source = isRecord(options) ? options : {};
  const clock = typeof source.now === 'function' ? source.now : () => new Date();
  const randomId = typeof source.randomId === 'function' ? source.randomId : () => randomBytes(4).toString('hex');
  const file = typeof source.file === 'string' && source.file.length > 0 ? source.file : defaultRecordsFile();
  const onError = typeof source.onError === 'function' ? source.onError : null;
  // @AI-Begin Aq7Km 20261209 Claude Code
  const onAsked = typeof source.onAsked === 'function' ? source.onAsked : null;
  const onSettled = typeof source.onSettled === 'function' ? source.onSettled : null;
  // @AI-End Aq7Km 20261209 Claude Code
  /** sessionId → Map<category, 'allow'|'deny'>，只在内存。 */
  const rules = new Map();
  /** id → 待决条目。 */
  const pending = new Map();
  /** 串行化追加写，避免并发 append 交错。 */
  let appendChain = Promise.resolve();

  /**
   * 上报内部错误（写盘失败等），不影响主流程。
   * @param error 抛出的值。
   */
  function reportError(error) {
    if (onError === null) return;
    try {
      onError(error instanceof Error ? error : new Error(String(error)));
    } catch {
      // 上报回调自身异常不影响主流程
    }
  }

  /**
   * 组装一条完整记录。
   * @param fields 记录字段。
   * @returns 带 id/at 的记录对象。
   */
  function makeRecord(fields) {
    const input = isRecord(fields) ? fields : {};
    const now = clock();
    const time = now instanceof Date && Number.isFinite(now.getTime()) ? now : new Date();
    const id = stringOf(input.id).length > 0 ? input.id : `r-${time.getTime().toString(36)}-${randomId()}`;
    return {
      id,
      at: time.toISOString(),
      sessionId: stringOf(input.sessionId),
      sessionTitle: stringOf(input.sessionTitle),
      category: stringOf(input.category),
      title: stringOf(input.title),
      detail: stringOf(input.detail),
      decision: input.decision === 'allow' ? 'allow' : 'deny',
      source: input.source === 'auto' ? 'auto' : 'manual',
      choice: stringOf(input.choice),
      classifier: input.classifier === 'ai' ? 'ai' : 'rules',
      tool: stringOf(input.tool),
      workspaceRoot: stringOf(input.workspaceRoot),
    };
  }

  /**
   * 追加一条审核日志。写盘失败只上报、不抛错，避免拖垮关卡。
   * @param fields 记录字段。
   * @returns 写入的记录。
   */
  async function appendRecord(fields) {
    const record = makeRecord(fields);
    appendChain = appendChain
      .then(async () => {
        await fsp.mkdir(path.dirname(file), { recursive: true });
        await fsp.appendFile(file, `${JSON.stringify(record)}\n`, 'utf8');
      })
      .catch((error) => {
        reportError(error);
      });
    await appendChain;
    return record;
  }

  /**
   * 读取审核记录（最新的在前）。
   * @param limit 最多返回多少条（默认 200，夹在 1..500）。
   * @returns `{ total, items }`，total 为本次读取到的有效记录数。
   */
  async function readRecords(limit = 200) {
    const max = clampInt(limit, 1, MAX_READ_ITEMS, 200);
    await appendChain;
    const records = await readAllRecords(file);
    return { total: records.length, items: records.slice(-max).reverse() };
  }

  /**
   * 清空审核记录。
   * @returns 被清掉的记录条数。
   */
  async function clearRecords() {
    await appendChain;
    const records = await readAllRecords(file);
    try {
      await fsp.mkdir(path.dirname(file), { recursive: true });
      await fsp.writeFile(file, '', 'utf8');
    } catch (error) {
      reportError(error);
      throw error;
    }
    return records.length;
  }
  /**
   * 记录一条会话级同类型规则（只在内存）。
   * @param sessionId 会话 id。
   * @param category 类别。
   * @param value `'allow'` 或 `'deny'`。
   * @returns 无。
   */
  function setRule(sessionId, category, value) {
    if (typeof sessionId !== 'string' || sessionId.length === 0) return;
    if (value !== 'allow' && value !== 'deny') return;
    const bucket = rules.get(sessionId) ?? new Map();
    bucket.set(stringOf(category), value);
    rules.set(sessionId, bucket);
  }

  /**
   * 查询会话级规则。
   * @param sessionId 会话 id。
   * @param category 类别。
   * @returns `'allow'` / `'deny'` / undefined。
   */
  function getRule(sessionId, category) {
    if (typeof sessionId !== 'string' || sessionId.length === 0) return undefined;
    return rules.get(sessionId)?.get(stringOf(category));
  }

  /**
   * 清掉某个会话的全部规则。
   * @param sessionId 会话 id。
   * @returns 无。
   */
  function clearRules(sessionId) {
    rules.delete(sessionId);
  }
  /**
   * 结算一条待决审核：移除待决、按需落规则、写日志、resolve 关卡 Promise。
   * @param id 待决 id。
   * @param outcome `{ decision, source, choice, setRule?, reason? }`。
   * @returns `{ entry, record }`；待决不存在时返回 null。
   */
  async function finish(id, outcome) {
    const entry = pending.get(id);
    if (entry === undefined) return null;
    pending.delete(id);
    // @AI-Begin Em8Qw 20261209 Claude Code
    if (onSettled !== null) {
      try {
        onSettled(pendingView(entry), {
          decision: outcome.decision,
          source: outcome.source,
          choice: outcome.choice,
          reason: outcome.reason,
        });
      } catch {
        // 结算回调异常只吞掉，不影响审核结算
      }
    }
    // @AI-End Em8Qw 20261209 Claude Code
    if (entry.timer !== null) clearTimeout(entry.timer);
    if (outcome.setRule === 'allow' || outcome.setRule === 'deny') {
      setRule(entry.sessionId, entry.category, outcome.setRule);
    }
    const record = await appendRecord({
      sessionId: entry.sessionId,
      sessionTitle: entry.sessionTitle,
      category: entry.category,
      title: entry.title,
      detail: entry.detail,
      decision: outcome.decision,
      source: outcome.source,
      choice: outcome.choice,
      classifier: entry.classifier,
      tool: entry.tool,
      workspaceRoot: entry.workspaceRoot,
    });
    const result = outcome.decision === 'allow'
      ? { kind: 'allow' }
      : { kind: 'deny', reason: stringOf(outcome.reason).length > 0 ? outcome.reason : `工作区审核：已拒绝「${entry.title}」` };
    entry.settle(result);
    return { entry, record };
  }

  /**
   * 创建一条待决审核，并在 `timeoutMs` 后自动拒绝。
   * @param entry `{ sessionId, sessionTitle, category, title, detail, tool, workspaceRoot, classifier }`。
   * @param timeoutMs 超时毫秒数；非正数表示不超时。
   * @returns `{ id, promise }`；promise 结算为 `{ kind: 'allow' }` 或 `{ kind: 'deny', reason }`。
   */
  function createPending(entry, timeoutMs) {
    const input = isRecord(entry) ? entry : {};
    const now = clock();
    const time = now instanceof Date && Number.isFinite(now.getTime()) ? now : new Date();
    const id = `p-${time.getTime().toString(36)}-${randomId()}`;
    let settle = () => {};
    const promise = new Promise((resolve) => {
      settle = resolve;
    });
    const timer = typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0
      ? setTimeout(() => {
        void finish(id, {
          decision: 'deny',
          source: 'auto',
          choice: 'timeout',
          reason: '工作区审核：审核超时，已自动拒绝',
        });
      }, Math.min(timeoutMs, 2_147_483_647))
      : null;
    pending.set(id, {
      id,
      sessionId: stringOf(input.sessionId),
      sessionTitle: stringOf(input.sessionTitle),
      category: stringOf(input.category),
      title: stringOf(input.title),
      detail: stringOf(input.detail),
      tool: stringOf(input.tool),
      workspaceRoot: stringOf(input.workspaceRoot),
      classifier: input.classifier === 'ai' ? 'ai' : 'rules',
      createdAt: time.toISOString(),
      promise,
      settle,
      timer,
    });
    // @AI-Begin Dk5Nv 20261209 Claude Code
    if (onAsked !== null) {
      try {
        onAsked(pendingView(pending.get(id)));
      } catch {
        // 提醒回调异常只吞掉，不影响审核关卡
      }
    }
    // @AI-End Dk5Nv 20261209 Claude Code
    return { id, promise };
  }

  /**
   * 按用户的四选一结算待决审核。
   * `type-allow` / `type-deny` 会同时写入本会话该类别规则。
   * @param id 待决 id。
   * @param choice `once-allow` | `type-allow` | `once-deny` | `type-deny`。
   * @returns `{ ok: true, record }` 或 `{ ok: false, error }`。
   */
  async function decide(id, choice) {
    if (typeof id !== 'string' || id.length === 0) return { ok: false, error: '缺少待审核申请 id' };
    const table = {
      'once-allow': { decision: 'allow', source: 'manual', choice: 'once-allow' },
      'type-allow': { decision: 'allow', source: 'manual', choice: 'type-allow', setRule: 'allow' },
      'once-deny': { decision: 'deny', source: 'manual', choice: 'once-deny' },
      'type-deny': { decision: 'deny', source: 'manual', choice: 'type-deny', setRule: 'deny' },
    };
    // 用 hasOwn 防止 choice='__proto__' / 'toString' 命中原型链。
    const outcome = Object.hasOwn(table, choice) ? table[choice] : undefined;
    if (outcome === undefined) return { ok: false, error: '不支持的审核选项' };
    const done = await finish(id, outcome);
    if (done === null) return { ok: false, error: '待审核申请不存在或已处理' };
    return { ok: true, record: done.record };
  }

  /**
   * 取消一条待决审核（调用被 abort / 插件卸载）。
   * @param id 待决 id。
   * @param reason 拒绝原因。
   * @returns 结算结果或 null。
   */
  async function cancel(id, reason) {
    return finish(id, {
      decision: 'deny',
      source: 'auto',
      choice: 'cancelled',
      reason: stringOf(reason).length > 0 ? reason : '工作区审核：调用已取消',
    });
  }

  // @AI-Begin Bn4Wq 20261209 Claude Code
  /**
   * 组装一条待决审核的对外视图（纯函数）。
   * 审核弹窗、host 事件与内部列表共用同一字段集合，避免两边漂移。
   * @param entry 待决条目。
   * @returns 公开字段对象。
   */
  function pendingView(entry) {
    return {
      id: entry.id,
      sessionId: entry.sessionId,
      sessionTitle: entry.sessionTitle,
      category: entry.category,
      title: entry.title,
      detail: entry.detail,
      tool: entry.tool,
      // 暴露归类来源，客户端据此显示「AI 分析 / 规则摘要」徽标。
      classifier: entry.classifier,
      createdAt: entry.createdAt,
    };
  }
  // @AI-End Bn4Wq 20261209 Claude Code

  /**
   * 当前待决列表（按创建时间从早到晚），只含弹窗需要的公开字段。
   * @returns 待决数组。
   */
  function listPending() {
    return [...pending.values()]
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      // @AI-Begin Cp8Zr 20261209 Claude Code
      .map(pendingView);
      // @AI-End Cp8Zr 20261209 Claude Code
  }

  /**
   * 当前待决数量。
   * @returns 待决条数。
   */
  function pendingCount() {
    return pending.size;
  }

  /**
   * 会话销毁：清掉该会话规则，并把它的待决申请全部拒绝。
   * @param sessionId 会话 id。
   * @param reason 拒绝原因。
   * @returns 被拒绝的待决条数。
   */
  async function clearSession(sessionId, reason) {
    if (typeof sessionId !== 'string' || sessionId.length === 0) return 0;
    rules.delete(sessionId);
    const ids = [...pending.values()].filter((entry) => entry.sessionId === sessionId).map((entry) => entry.id);
    let removed = 0;
    for (const id of ids) {
      const done = await finish(id, {
        decision: 'deny',
        source: 'auto',
        choice: 'session-disposed',
        reason: stringOf(reason).length > 0 ? reason : '工作区审核：会话已结束，申请自动拒绝',
      });
      if (done !== null) removed += 1;
    }
    return removed;
  }

  /**
   * 插件卸载：拒绝全部待决申请并清空规则。
   * @returns 被拒绝的待决条数。
   */
  async function disposePending() {
    const ids = [...pending.keys()];
    let removed = 0;
    for (const id of ids) {
      const done = await finish(id, {
        decision: 'deny',
        source: 'auto',
        choice: 'cancelled',
        reason: '工作区审核：插件已卸载，申请自动拒绝',
      });
      if (done !== null) removed += 1;
    }
    rules.clear();
    return removed;
  }

  return {
    file,
    appendRecord,
    readRecords,
    clearRecords,
    setRule,
    getRule,
    clearRules,
    createPending,
    decide,
    cancel,
    listPending,
    pendingCount,
    clearSession,
    disposePending,
  };
}
// @AI-End Cd9Mf 20261209 Claude Code

// @AI-Begin Hj8Wz 20261209 Claude Code
/** 待决上限导出，index.js 用它决定是否直接拒绝新申请。 */
export const PENDING_LIMIT = MAX_PENDING;
// @AI-End Hj8Wz 20261209 Claude Code