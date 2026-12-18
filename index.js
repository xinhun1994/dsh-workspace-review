/**
 * dsh-workspace-review —— 「工作区审核」访问模式（host 半）。
 *
 * 语义：
 * - 仅在当前会话预设为 `workspace-review` 时生效；其它模式完全不受影响。
 * - 工作区内的操作直接放行；工作区外的**只读**操作（读文件、列目录、纯读 shell、
 *   ssh_read_file / db_query / mcp__*__list_* 等）也直接放行。
 * - 工作区外的写 / 删除 / 命令执行 / 远程主机 / 数据库 / 外部服务 / 代码执行：
 *   先由 AI 归类（失败回退规则），再弹窗四选一审核。
 * - 「同类型全部通过/拒绝」只写内存规则，本会话内该类别后续申请自动结算，
 *   不落盘、不跨会话；`session/disposed` 时清空。
 * - 所有审核（人工通过/拒绝、自动通过/拒绝、超时、取消）都写审核日志。
 *
 * 模式预设 = sandbox: danger-full-access + approval: ask（见 cordis.patch.yml）：
 * 沙箱不拦截，全部把关交由本插件的 tools/pre-execute 前置关卡完成。
 */

// @AI-Begin Mn2Wq 20261209 Claude Code
import { classify } from './classifier.js';
import { registerHttpApi } from './http-api.js';
import {
  DEFAULT_EXTERNAL_READ_TOOLS,
  DEFAULT_EXTERNAL_TOOLS,
  PRESET_ID,
  argumentsOf,
  classifyCall,
  normalizePath,
  rawTargets,
} from './policy.js';
import { PENDING_LIMIT, createStore } from './store.js';

/** cordis 插件名（loader 诊断用）。 */
export const name = 'workspace-review';

/** 依赖的宿主服务：权限预设与（卸载时迁移会话用的）会话清单。 */
export const inject = ['permissionPresets', 'sessions'];

/** 中止哨兵：关卡等待期间调用被取消。 */
const ABORTED = Symbol('workspace-review-aborted');
// @AI-End Mn2Wq 20261209 Claude Code

// @AI-Begin Ev5Nt 20261209 Claude Code
/**
 * host 侧 cordis 事件名：会话提醒等外部插件据此感知待决审核。
 * 与 store.js 的 onAsked/onSettled 回调一一对应，不写入会话日志。
 */
export const REVIEW_EVENTS = Object.freeze({
  asked: 'workspace-review/asked',
  decided: 'workspace-review/decided',
});
// @AI-End Ev5Nt 20261209 Claude Code

// @AI-Begin Np7Er 20261209 Claude Code
/** 归一化字符串数组配置。 */
function stringList(value, fallback) {
  if (!Array.isArray(value)) return [...fallback];
  const out = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const text = item.trim();
    if (text.length === 0 || out.includes(text)) continue;
    out.push(text);
  }
  return out.length > 0 ? out : [...fallback];
}
// @AI-End Np7Er 20261209 Claude Code

// @AI-Begin Zg8Jj 20261209 Claude Code
/** 归一化正数配置。 */
function positiveNumber(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}
// @AI-End Zg8Jj 20261209 Claude Code

// @AI-Begin Ah2Kk 20261209 Claude Code
/**
 * 归一化插件配置，容忍缺字段与错误类型。
 * @param config `apply(ctx, config)` 传入的配置。
 * @returns 完整配置。
 */
export function normalizePluginConfig(config) {
  const source = config !== null && typeof config === 'object' && !Array.isArray(config) ? config : {};
  return {
    classifier: source.classifier === 'rules' ? 'rules' : 'ai',
    // @AI-Begin Nc4Jx 20261209 Claude Code
    // 慢模型留余量：默认超时由 8s 提到 12s，配置默认值只在此处维护。
    aiTimeoutMs: positiveNumber(source.aiTimeoutMs, 12000),
    // @AI-End Nc4Jx 20261209 Claude Code
    decisionTimeoutMs: positiveNumber(source.decisionTimeoutMs, 900000),
    externalTools: stringList(source.externalTools, DEFAULT_EXTERNAL_TOOLS),
    externalReadTools: stringList(source.externalReadTools, DEFAULT_EXTERNAL_READ_TOOLS),
  };
}
// @AI-End Ah2Kk 20261209 Claude Code

// @AI-Begin Pt4Yu 20261209 Claude Code
/** 会话身份键。 */
function sessionKeyOf(session) {
  return String(session?.id ?? '');
}
// @AI-End Pt4Yu 20261209 Claude Code

// @AI-Begin Bi5Ll 20261209 Claude Code
/** 会话展示标题：会话标题优先，否则取会话 id 前 8 位。 */
function sessionTitleOf(session, sessionId) {
  const raw = session?.title ?? session?.header?.title;
  if (typeof raw === 'string' && raw.trim().length > 0) return raw.trim();
  return sessionId.slice(0, 8);
}
// @AI-End Bi5Ll 20261209 Claude Code

// @AI-Begin Cj9Mm 20261209 Claude Code
/** 解析当前会话的工作区根目录，优先用沙箱策略的判定结果。 */
function workspaceRootOf(ctx, agent) {
  let sandboxPolicy;
  try {
    sandboxPolicy = typeof ctx?.get === 'function' ? ctx.get('sandboxPolicy') : undefined;
  } catch {
    sandboxPolicy = undefined;
  }
  if (sandboxPolicy !== undefined && sandboxPolicy !== null && typeof sandboxPolicy.resolve === 'function') {
    try {
      const policy = sandboxPolicy.resolve(agent === undefined ? undefined : { session: agent.session });
      if (policy !== undefined && typeof policy.workspaceRoot === 'string' && policy.workspaceRoot.length > 0) {
        return policy.workspaceRoot;
      }
    } catch {
      // 策略服务未就绪时回落到会话头
    }
  }
  const cwd = agent?.session?.header?.cwd;
  return typeof cwd === 'string' && cwd.length > 0 ? cwd : process.cwd();
}
// @AI-End Cj9Mm 20261209 Claude Code

// @AI-Begin Dk4Nn 20261209 Claude Code
/**
 * 用 ctx.fs 规范化候选路径（穿透 junction/symlink）；不可用时返回 undefined。
 * @param ctx Host 上下文。
 * @param raw rawTargets 的结果。
 * @param exec 工具执行描述（提供 signal）。
 * @returns 解析函数或 undefined。
 */
async function makeCanonicalizer(ctx, raw, exec) {
  let fs;
  try {
    fs = typeof ctx?.get === 'function' ? ctx.get('fs') : undefined;
  } catch {
    fs = undefined;
  }
  const candidates = [...(raw?.paths ?? []), ...(raw?.dirs ?? [])];
  if (candidates.length === 0 || fs === undefined || fs === null || typeof fs.resolve !== 'function') return undefined;
  const resolved = new Map();
  await Promise.all(
    candidates.map(async (candidate) => {
      try {
        const target = await fs.resolve(candidate, { cwd: raw.cwd, signal: exec.signal });
        const key = typeof target?.targetKey === 'string'
          ? target.targetKey
          : typeof target?.displayPath === 'string'
            ? target.displayPath
            : undefined;
        if (key !== undefined) resolved.set(candidate, key);
      } catch {
        // 目标不存在或不可解析：保留纯 JS 规范化结果
      }
    }),
  );
  return (candidate) => resolved.get(candidate) ?? normalizePath(candidate, process.platform);
}
// @AI-End Dk4Nn 20261209 Claude Code

// @AI-Begin El7Oo 20261209 Claude Code
/**
 * 组装分类上下文并分类。
 * @param ctx Host 上下文。
 * @param config 归一化配置。
 * @param exec 工具执行描述。
 * @param agent 执行代理。
 * @returns policy.classifyCall 的结果。
 */
async function evaluateCall(ctx, config, exec, agent) {
  const platform = process.platform;
  const context = {
    workspaceRoot: workspaceRootOf(ctx, agent),
    externalTools: config.externalTools,
    externalReadTools: config.externalReadTools,
    platform,
  };
  const raw = rawTargets(exec, context);
  const resolvePath = await makeCanonicalizer(ctx, raw, exec);
  return classifyCall(exec, resolvePath === undefined ? context : { ...context, resolvePath });
}
// @AI-End El7Oo 20261209 Claude Code

// @AI-Begin Qw8Io 20261209 Claude Code
/**
 * 等待关卡 Promise，同时监听调用中止。
 * @param promise 待决 Promise。
 * @param signal AbortSignal（可空）。
 * @returns Promise 结果；中止时返回 {@link ABORTED}。
 */
function awaitWithAbort(promise, signal) {
  if (signal === undefined || signal === null || typeof signal.addEventListener !== 'function') return promise;
  if (signal.aborted === true) return Promise.resolve(ABORTED);
  return new Promise((resolve) => {
    let done = false;
    const cleanup = () => {
      try {
        signal.removeEventListener('abort', onAbort);
      } catch {
        // 老实现可能不支持 removeEventListener
      }
    };
    const onAbort = () => {
      if (done) return;
      done = true;
      cleanup();
      resolve(ABORTED);
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        if (done) return;
        done = true;
        cleanup();
        resolve(value);
      },
      () => {
        if (done) return;
        done = true;
        cleanup();
        resolve(ABORTED);
      },
    );
  });
}
// @AI-End Qw8Io 20261209 Claude Code

// @AI-Begin Ra5Ds 20261209 Claude Code
/**
 * 安装「工作区审核」关卡、会话清理与 HTTP 接口。
 * @param ctx cordis 上下文。
 * @param config 插件配置（见 cordis.patch.yml 与 normalizePluginConfig）。
 * @returns 无。
 */
export function apply(ctx, config) {
  const defaults = normalizePluginConfig(config);
  const logger = typeof ctx?.logger === 'object' && ctx.logger !== null ? ctx.logger : null;
  const store = createStore({
    onError: (error) => {
      try {
        logger?.warn?.(`workspace-review: 审核日志写入失败：${error instanceof Error ? error.message : String(error)}`);
      } catch {
        // 日志器异常不影响主流程
      }
    },
    // @AI-Begin Fs9Gk 20261209 Claude Code
    onAsked: (view) => {
      try {
        if (typeof ctx.emit === 'function') ctx.emit(REVIEW_EVENTS.asked, view);
      } catch (error) {
        try {
          logger?.warn?.(`workspace-review: 转发审核申请事件失败：${error instanceof Error ? error.message : String(error)}`);
        } catch {
          // 日志器异常不影响主流程
        }
      }
    },
    // @AI-End Fs9Gk 20261209 Claude Code
    // @AI-Begin Gt6Hm 20261209 Claude Code
    onSettled: (view, outcome) => {
      try {
        if (typeof ctx.emit !== 'function') return;
        ctx.emit(REVIEW_EVENTS.decided, {
          id: view.id,
          sessionId: view.sessionId,
          sessionTitle: view.sessionTitle,
          category: view.category,
          title: view.title,
          decision: outcome?.decision === 'allow' ? 'allow' : 'deny',
          choice: typeof outcome?.choice === 'string' ? outcome.choice : '',
          source: outcome?.source === 'auto' ? 'auto' : 'manual',
        });
      } catch (error) {
        try {
          logger?.warn?.(`workspace-review: 转发审核结算事件失败：${error instanceof Error ? error.message : String(error)}`);
        } catch {
          // 日志器异常不影响主流程
        }
      }
    },
    // @AI-End Gt6Hm 20261209 Claude Code
  });

  registerHttpApi({ ctx, store, logger });

  ctx.effect(function* () {
    yield ctx.on(
      'tools/pre-execute',
      async (exec, next) => {
        const agent = exec?.agent;
        if (agent === undefined || agent === null) return next();
        const session = agent.session;
        if (session === undefined || session === null) return next();

        let preset;
        try {
          preset = ctx.permissionPresets.current(session);
        } catch {
          return next();
        }
        if (preset !== PRESET_ID) return next();

        const sessionId = sessionKeyOf(session);
        if (sessionId.length === 0) return next();

        let decision;
        try {
          decision = await evaluateCall(ctx, defaults, exec, agent);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          try {
            logger?.warn?.(`workspace-review: 无法判定工具 "${String(exec?.name)}"：${message}`);
          } catch {
            // 日志器异常不影响拒绝结果
          }
          return { kind: 'deny', reason: `工作区审核：无法安全判定该调用（${message}）` };
        }
        if (decision.review !== true) return next();

        const toolName = typeof exec?.name === 'string' ? exec.name : '';
        const args = argumentsOf(exec);
        const workspaceRoot = workspaceRootOf(ctx, agent);
        const sessionTitle = sessionTitleOf(session, sessionId);

        let classification;
        try {
          classification = await classify({
            ctx,
            session,
            // @AI-Begin Ld8Fw 20261209 Claude Code
            // 传执行代理，供 classifier 从 agent.model.current() 取路由。
            agent,
            // @AI-End Ld8Fw 20261209 Claude Code
            toolName,
            args,
            workspaceRoot,
            signal: exec.signal,
            config: defaults,
            rule: decision,
          });
        } catch {
          classification = null;
        }
        if (classification === null || typeof classification !== 'object') {
          classification = {
            category: decision.category,
            title: `工作区外操作：${toolName}`,
            detail: `工具 ${toolName} 请求工作区外操作。\n目标：${(decision.targets ?? []).join('、') || '未识别到具体路径'}`,
            classifier: 'rules',
          };
        }

        // 本会话内该类别已被用户「全部通过/拒绝」：直接结算，不弹窗。
        const rule = store.getRule(sessionId, classification.category);
        if (rule === 'allow' || rule === 'deny') {
          await store.appendRecord({
            sessionId,
            sessionTitle,
            category: classification.category,
            title: classification.title,
            detail: classification.detail,
            decision: rule,
            source: 'auto',
            choice: rule === 'allow' ? 'rule-allow' : 'rule-deny',
            classifier: classification.classifier,
            tool: toolName,
            workspaceRoot,
          });
          return rule === 'allow'
            ? { kind: 'allow' }
            : { kind: 'deny', reason: `工作区审核：本会话内「${classification.category}」申请已被全部拒绝` };
        }

        if (store.pendingCount() >= PENDING_LIMIT) {
          return { kind: 'deny', reason: '工作区审核：待审核申请过多，请先在侧栏「工作区审核」面板处理' };
        }

        const { id, promise } = store.createPending(
          {
            sessionId,
            sessionTitle,
            category: classification.category,
            title: classification.title,
            detail: classification.detail,
            tool: toolName,
            workspaceRoot,
            classifier: classification.classifier,
          },
          defaults.decisionTimeoutMs,
        );
        const outcome = await awaitWithAbort(promise, exec.signal);
        if (outcome === ABORTED) {
          await store.cancel(id, '工作区审核：调用已取消');
          return { kind: 'deny', reason: '工作区审核：调用已取消' };
        }
        if (outcome !== null && typeof outcome === 'object' && outcome.kind === 'allow') return { kind: 'allow' };
        const reason = outcome !== null && typeof outcome === 'object' && typeof outcome.reason === 'string'
          ? outcome.reason
          : '工作区审核：已拒绝';
        return { kind: 'deny', reason };
      },
      { prepend: true },
    );

    yield ctx.on('session/disposed', (session) => {
      const sessionId = sessionKeyOf(session);
      if (sessionId.length === 0) return undefined;
      return store.clearSession(sessionId, '工作区审核：会话已结束，申请自动拒绝').catch(() => undefined);
    });

    yield () => {
      void store.disposePending();
      // 预设是 bundle patch 里的静态配置，插件卸载后仍会留在选择器里；
      // 把关代码已经不在，因此把仍停留本模式的会话迁回「工作区内修改」。
      try {
        const listed = ctx.sessions?.list?.();
        const sessions = Array.isArray(listed) ? listed : [];
        for (const session of sessions) {
          try {
            if (ctx.permissionPresets.current(session) !== PRESET_ID) continue;
            ctx.permissionPresets.set(session, 'workspace-write');
            logger?.warn?.(`workspace-review: 插件卸载，会话 ${sessionKeyOf(session)} 已迁回 workspace-write`);
          } catch {
            // 单个会话迁移失败不影响其它会话
          }
        }
      } catch (error) {
        try {
          logger?.warn?.(`workspace-review: 卸载时迁移会话失败：${error instanceof Error ? error.message : String(error)}`);
        } catch {
          // 日志器异常不影响卸载
        }
      }
    };
  }, 'workspace-review lifecycle');

  try {
    const names = ctx.permissionPresets?.names;
    if (Array.isArray(names) && !names.includes(PRESET_ID) && logger !== null) {
      logger.warn?.(`workspace-review: 权限预设 "${PRESET_ID}" 未出现在 permissionPresets.names 中，请检查 bundle patch 层`);
    }
  } catch {
    // 预设清单不可读时静默
  }
}
// @AI-End Ra5Ds 20261209 Claude Code