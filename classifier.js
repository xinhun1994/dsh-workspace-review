/**
 * dsh-workspace-review 归类层。
 *
 * 职责：为一次「需要审核」的调用生成弹窗所需的 `{ category, title, detail }`。
 * 优先让当前会话模型做一次性归类（`classifier: 'ai'`）；LLM 不可用、超时、
 * 输出解析失败或类别非法时，回退到 policy.js 的规则初判（`classifier: 'rules'`）。
 *
 * 不静态 import 任何 `@deepseek-ai/*` 包：LLM 服务经 `ctx.get('llm')` 动态获取，
 * 全部可选链 + try/catch 兜底。
 */

// @AI-Begin Qp8Lm 20261209 Claude Code
import { CATEGORIES, classifyCall } from './policy.js';

/** 要求模型严格输出 JSON 的系统提示。 */
const SYSTEM_PROMPT = [
  '你是 DSH 工作区审核的归类助手。根据工具名、工作区路径和参数，判断这次操作的类型，并生成中文审核说明。',
  '只能输出一个 JSON 对象，不要 markdown 围栏，不要任何多余文字：',
  '{"category":"...","title":"...","detail":"..."}',
  'category 只能取以下值之一：文件写入、文件删除、命令执行、远程主机、数据库、外部服务、代码执行、其他。',
  'title 是一句话中文标题，不超过 40 字。',
  'detail 是 2-5 行中文说明，必须原样包含关键命令或路径（可截断，最多 800 字），并说明会影响哪个目标、可能造成什么后果。',
  // @AI-Begin Cm7Sx 20261209 Claude Code
  '当 category 为「命令执行」时，title 必须概括命令的目的或作用（中文动宾短语），禁止只写「执行命令」「执行工作区外命令」这类笼统标题。',
  '命令作用示例：rm -rf /data 概括为「递归强制删除 /data 目录」；echo x > D:\\a.txt 概括为「向 D:\\a.txt 写入内容」；curl -O http://x/y.zip 概括为「从远程下载 y.zip」；其它命令依此类推。',
  '命令执行的 detail 第一行必须用普通人能懂的话解释这条命令在做什么，并说明关键参数含义（如 -rf 表示递归强制、> 表示写入覆盖），后面再列原文与影响。',
  '即使命令很长或包含管道，也要先总结整体作用，再附原文。',
  // @AI-End Cm7Sx 20261209 Claude Code
].join('\n');

/** 规则回退时每个类别的动作短语。 */
const ACTION_BY_CATEGORY = {
  文件写入: '写入或修改工作区外的文件',
  文件删除: '删除工作区外的文件或目录',
  命令执行: '在工作区外执行命令',
  远程主机: '操作远程主机',
  数据库: '操作数据库',
  外部服务: '调用外部服务',
  代码执行: '执行代码',
  其他: '执行需要审核的操作',
};

/** 规则回退时的标题短语。 */
const TITLE_BY_CATEGORY = {
  文件写入: '写入工作区外文件',
  文件删除: '删除工作区外文件',
  命令执行: '执行工作区外命令',
  远程主机: '远程主机操作',
  数据库: '数据库操作',
  外部服务: '调用外部服务',
  代码执行: '执行代码',
  其他: '需审核的操作',
};

/** 规则回退时每个类别的影响说明。 */
const CONSEQUENCE_BY_CATEGORY = {
  文件写入: '可能在工作区外创建或修改文件，影响该路径下的数据。',
  文件删除: '可能永久删除工作区外的文件或目录，删除后通常无法恢复。',
  命令执行: '可能在工作区外产生写入、删除或进程副作用，具体取决于命令内容。',
  远程主机: '可能对远程主机执行变更操作，影响远端服务或数据。',
  数据库: '可能修改数据库中的数据或结构，影响线上业务。',
  外部服务: '可能调用外部服务并产生副作用，影响第三方系统。',
  代码执行: '可能执行任意代码并产生不可预知的影响。',
  其他: '可能产生工作区外的影响，建议确认后再放行。',
};
// @AI-End Qp8Lm 20261209 Claude Code

// @AI-Begin Rn5Wx 20261209 Claude Code
/**
 * 判断一个值是否为普通对象。
 * @param value 候选值。
 * @returns 普通对象返回 true。
 */
function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
// @AI-End Rn5Wx 20261209 Claude Code

// @AI-Begin Ca3Df 20261209 Claude Code
/**
 * 截断文本到指定长度。
 * @param value 候选文本。
 * @param maxLength 最大字符数。
 * @returns 截断后的文本（非字符串返回空串）。
 */
function truncateText(value, maxLength) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength);
}
// @AI-End Ca3Df 20261209 Claude Code

// @AI-Begin Gs6Yb 20261209 Claude Code
/**
 * 根据命令原文推断中文作用摘要，供规则回退路径生成标题与说明。
 * 只做模式匹配，不执行命令；识别失败时返回兜底文案。
 * @param command 命令原文。
 * @param maxLength 摘要最大字符数，默认 40。
 * @returns 中文作用摘要（尽量带上抽取到的路径或 URL）。
 */
export function summarizeCommand(command, maxLength = 40) {
  const fallback = '执行 shell 命令（作用需人工确认）';
  if (typeof command !== 'string') return fallback;
  const text = command.trim();
  if (text.length === 0) return fallback;
  const lower = text.toLowerCase();

  // 引号内整体保留，避免带空格的路径被空白截断；同时去掉首尾引号与尾随标点。
  const tokens = (text.match(/"[^"]*"|'[^']*'|[^\s]+/g) ?? []).map((token) =>
    token.replace(/^["']|["']$/g, '').replace(/[;,&|]+$/, ''),
  );
  /**
   * 判断 token 是否只是命令参数，避免把 `-rf`、`/s` 之类当成目标。
   * `/data` 这类绝对路径不以「斜杠 + 1~3 个字母」结尾，不会被误判。
   */
  const isFlag = (token) => /^--?[A-Za-z][\w-]*$/.test(token) || /^\/[A-Za-z]{1,3}$/.test(token);
  /** 取命令最后一个非参数 token（移动/复制命令的目的地通常在末尾）。 */
  const lastTarget = () => {
    for (let i = tokens.length - 1; i > 0; i -= 1) {
      if (!isFlag(tokens[i])) return tokens[i];
    }
    return '';
  };
  /** 取命令后第一个像路径的目标，找不到时退回最后一个非参数 token。 */
  const pathTarget = () => {
    const candidate = tokens.find(
      (token, index) => index > 0 && !isFlag(token) && /^(?:[A-Za-z]:[\\/]|\\\\|\/|\.{1,2}[\\/])/.test(token),
    );
    return candidate !== undefined ? candidate : lastTarget();
  };
  /** 取命令里出现的第一个 http(s) URL。 */
  const urlTarget = () => tokens.find((token) => /^https?:\/\//i.test(token)) ?? '';
  /** 取重定向符 `>` / `>>` 后面的写入目标。 */
  const redirectTarget = () => {
    const match = /(?:^|[^0-9-])>>?\s*([^\s;|&]+)/.exec(text);
    return match === null ? '' : match[1].replace(/^["']|["']$/g, '');
  };
  /** 把作用短语与目标拼成一句；没有目标时只返回作用短语。 */
  const withTarget = (action, target) => (target.length > 0 ? `${action} ${target}` : action);

  let summary;
  if (/\brm\s+-[a-z]*r/i.test(lower) || /\brm\s+-[a-z]*f[a-z]*r/i.test(lower) || /remove-item[^\n]*-recurse/i.test(lower)) {
    summary = withTarget('递归删除目录', pathTarget());
  } else if (/\b(?:rm|del)\b/i.test(lower) || /remove-item/i.test(lower)) {
    summary = withTarget('删除文件', pathTarget());
  } else if (
    />>/.test(text) ||
    /\btee\b/i.test(lower) ||
    /\bset-content\b/i.test(lower) ||
    /\bout-file\b/i.test(lower) ||
    /add-content/i.test(lower) ||
    /(?<![0-9-])>/.test(text)
  ) {
    summary = withTarget(/>>/.test(text) ? '追加写入文件' : '写入文件', redirectTarget() || pathTarget());
  } else if (/\b(?:mv|move)\b/i.test(lower) || /move-item/i.test(lower)) {
    summary = withTarget('移动或重命名文件', lastTarget());
  } else if (/\b(?:cp|copy)\b/i.test(lower) || /copy-item/i.test(lower)) {
    summary = withTarget('复制文件', lastTarget());
  } else if (/\bmkdir\b/i.test(lower) || /new-item/i.test(lower)) {
    summary = withTarget('创建目录', pathTarget());
  } else if (/\b(?:chmod|chown|icacls|cacls)\b/i.test(lower)) {
    summary = withTarget('修改文件权限或属主', pathTarget());
  } else if (/\b(?:curl|wget)\b/i.test(lower) || /invoke-webrequest/i.test(lower)) {
    summary = withTarget('发起网络请求或下载文件', urlTarget() || pathTarget());
  } else if (/\bgit\s+(?:push|reset\s+--hard|clean)\b/i.test(lower)) {
    summary = 'Git 仓库变更操作';
  } else if (/\b(?:systemctl|service)\b/i.test(lower) || /stop-process/i.test(lower) || /\btaskkill\b/i.test(lower)) {
    summary = withTarget('管理服务或进程', pathTarget());
  } else if (/\b(?:npm|pnpm|yarn)\b/i.test(lower) || /\bpip\s+install\b/i.test(lower)) {
    summary = '安装或管理依赖包';
  } else {
    summary = fallback;
  }
  return truncateText(summary, maxLength);
}
// @AI-End Gs6Yb 20261209 Claude Code

// @AI-Begin Eb7Gh 20261209 Claude Code
/**
 * 安全地把参数序列化成单行 JSON。
 * @param value 参数对象。
 * @returns JSON 文本；无法序列化时返回空串。
 */
function safeJson(value) {
  try {
    const text = JSON.stringify(value);
    return typeof text === 'string' ? text : '';
  } catch {
    return '';
  }
}
// @AI-End Eb7Gh 20261209 Claude Code

// @AI-Begin Fc2Ij 20261209 Claude Code
/**
 * 按三级优先级取本次调用的 provider/model 路由：
 * `agent.model.current()` → `session.requestHeader()?.config` → `snapshotEvents()`。
 * 任一来源缺失或抛错时继续尝试下一级，全部失败才返回 null。
 * @param session 会话对象（可能为空）。
 * @param agent 执行代理（可能为空）。
 * @returns `{ provider, model }` 或 null。
 */
function routeOf(session, agent) {
  // @AI-Begin Rk3Tv 20261209 Claude Code
  // 一级：Agent 当前的模型配置，这是 DSH 推荐的非弃用取值路径。
  try {
    const current = agent?.model?.current?.();
    if (typeof current?.provider === 'string' && typeof current?.model === 'string') {
      return { provider: current.provider, model: current.model };
    }
  } catch {
    // 模型服务未就绪时继续尝试下一级
  }
  // 二级：最近一次请求头（EpochHeader）里的路由配置。
  try {
    const config = session?.requestHeader?.()?.config;
    if (typeof config?.provider === 'string' && typeof config?.model === 'string') {
      return { provider: config.provider, model: config.model };
    }
  } catch {
    // requestHeader 不可用时继续尝试下一级
  }
  // 三级：会话事件快照里的最后一条 request/header（旧路径，改用 snapshotEvents）。
  try {
    const events = typeof session?.snapshotEvents === 'function'
      ? session.snapshotEvents(0, session.seq)
      : [];
    const list = Array.isArray(events) ? events : [];
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const event = list[i];
      if (event?.type !== 'request/header') continue;
      const config = event.data?.header?.config;
      if (typeof config?.provider === 'string' && typeof config?.model === 'string') {
        return { provider: config.provider, model: config.model };
      }
    }
  } catch {
    // 事件快照不可读时按无路由处理
  }
  return null;
  // @AI-End Rk3Tv 20261209 Claude Code
}
// @AI-End Fc2Ij 20261209 Claude Code

// @AI-Begin Gd9Kl 20261209 Claude Code
/**
 * 取本次审核最值得展示的原文片段（命令优先，其次目标路径，其次参数 JSON）。
 * @param decision policy.classifyCall 的结果。
 * @param args 工具参数。
 * @returns 截断到 800 字的片段。
 */
function excerptOf(decision, args) {
  if (decision?.review === true) {
    if (typeof decision.command === 'string' && decision.command.trim().length > 0) {
      // 多行命令压成一行，保证详情能稳定落在 2-5 行。
      return truncateText(decision.command, 800).replace(/\r?\n/g, ' ');
    }
    if (Array.isArray(decision.targets) && decision.targets.length > 0) {
      return truncateText(decision.targets.slice(0, 5).join('、'), 800);
    }
  }
  return truncateText(safeJson(args), 800).replace(/\r?\n/g, ' ');
}
// @AI-End Gd9Kl 20261209 Claude Code

// @AI-Begin St2Yc 20261209 Claude Code
/**
 * 规则回退：用固定模板生成标题与说明。
 * @param toolName 工具名。
 * @param args 工具参数。
 * @param decision policy.classifyCall 的结果（可能为空对象）。
 * @returns `{ category, title, detail, classifier: 'rules' }`。
 */
export function buildRuleResult(toolName, args, decision) {
  const source = isRecord(decision) ? decision : {};
  const category = CATEGORIES.includes(source.category) ? source.category : '其他';
  const action = ACTION_BY_CATEGORY[category] ?? ACTION_BY_CATEGORY.其他;
  const consequence = CONSEQUENCE_BY_CATEGORY[category] ?? CONSEQUENCE_BY_CATEGORY.其他;
  const name = typeof toolName === 'string' && toolName.length > 0 ? toolName : '未知工具';
  const targets = Array.isArray(source.targets) ? source.targets.filter((item) => typeof item === 'string' && item.length > 0) : [];
  const targetText = targets.length > 0 ? targets.slice(0, 3).join('、') : '未识别到具体路径';
  const excerpt = excerptOf(source, args);
  const titleBase = TITLE_BY_CATEGORY[category] ?? TITLE_BY_CATEGORY.其他;
  // @AI-Begin Ht4Nc 20261209 Claude Code
  // 命令执行类：标题直接概括命令作用，不再用「执行工作区外命令：工具名」。
  const commandText =
    typeof source.command === 'string' && source.command.trim().length > 0
      ? source.command
      : isRecord(args) && typeof args.command === 'string'
        ? args.command
        : '';
  const commandSummary = summarizeCommand(commandText);
  const title = category === '命令执行' ? truncateText(commandSummary, 40) : truncateText(`${titleBase}：${name}`, 40);
  // @AI-End Ht4Nc 20261209 Claude Code
  const lines = [
    // @AI-Begin Ju8Md 20261209 Claude Code
    category === '命令执行' ? `作用：${commandSummary}` : `工具 ${name} 请求${action}。`,
    // @AI-End Ju8Md 20261209 Claude Code
    `目标：${targetText}`,
    excerpt.length > 0 ? `原文：${excerpt}` : '原文：参数为空',
    `影响：${consequence}`,
  ];
  return { category, title, detail: lines.join('\n'), classifier: 'rules' };
}
// @AI-End St2Yc 20261209 Claude Code

// @AI-Begin He5Lm 20261209 Claude Code
/**
 * 宽松解析模型输出：截取第一个 `{` 到最后一个 `}` 后再 JSON.parse。
 * 类别必须落在封闭集合内，title/detail 必须为非空字符串。
 * @param raw 模型原始文本。
 * @returns `{ category, title, detail }` 或 null（解析失败/字段非法）。
 */
export function parseAiText(raw) {
  if (typeof raw !== 'string') return null;
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let parsed;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  const category = typeof parsed.category === 'string' ? parsed.category.trim() : '';
  if (!CATEGORIES.includes(category)) return null;
  const title = truncateText(parsed.title, 40);
  const detail = truncateText(parsed.detail, 800);
  if (title.length === 0 || detail.length === 0) return null;
  return { category, title, detail };
}
// @AI-End He5Lm 20261209 Claude Code

// @AI-Begin Uv9Ad 20261209 Claude Code
/**
 * 尝试调用当前会话模型做一次归类。任何异常、超时、输出非法都返回 null，
 * 由调用方回退规则分类。
 * @param options `{ ctx, session, agent, toolName, args, workspaceRoot, ruleCategory, signal, timeoutMs }`。
 * @returns `{ category, title, detail }` 或 null。
 */
async function attemptAi(options) {
  // @AI-Begin Wm6Pz 20261209 Claude Code
  const { ctx, session, agent, toolName, args, workspaceRoot, ruleCategory, signal, timeoutMs } = options;
  // @AI-End Wm6Pz 20261209 Claude Code
  // @AI-Begin Dn3Kp 20261209 Claude Code
  /** 规则侧提供的命令原文；命令执行类用于在输入中单独强调，其它类别不展示。 */
  const ruleCommand = typeof options.ruleCommand === 'string' ? options.ruleCommand.trim() : '';
  // @AI-End Dn3Kp 20261209 Claude Code
  if (signal !== undefined && signal !== null && signal.aborted === true) return null;
  let llm;
  try {
    llm = typeof ctx?.get === 'function' ? ctx.get('llm') : undefined;
  } catch {
    return null;
  }
  if (llm === null || llm === undefined || typeof llm.prepareCall !== 'function') return null;

  const controller = new AbortController();
  let timer = null;
  const onOuterAbort = () => {
    controller.abort();
  };
  if (typeof signal?.addEventListener === 'function') signal.addEventListener('abort', onOuterAbort, { once: true });
  if (typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0) {
    timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);
  }

  try {
    // @AI-Begin Hd4Ky 20261209 Claude Code
    const route = routeOf(session, agent);
    // @AI-End Hd4Ky 20261209 Claude Code
    // @AI-Begin N4qTz 20261209 Claude Code
    // 没有可用路由时直接回退规则，不发起模型调用；maxTokens 提到 768 给作用说明留空间。
    if (route === null) return null;
    const call = await llm.prepareCall({ ...route, maxTokens: 768 }, controller.signal);
    // @AI-End N4qTz 20261209 Claude Code
    if (call === null || call === undefined || typeof call.stream !== 'function') return null;
    const userInput = [
      `工具：${toolName}`,
      `工作区：${workspaceRoot}`,
      // @AI-Begin Eq9Vt 20261209 Claude Code
      // 命令执行类把命令原文单独拎成一行，避免只埋在「参数」JSON 里。
      ...(ruleCategory === '命令执行' && ruleCommand.length > 0 ? [`命令原文：${truncateText(ruleCommand, 800)}`] : []),
      // @AI-End Eq9Vt 20261209 Claude Code
      `参数：${truncateText(safeJson(args), 3000)}`,
      `规则初判类别：${ruleCategory}`,
    ].join('\n');
    const streamOptions = {
      ...(isRecord(call.config) ? call.config : {}),
      messages: [{ role: 'user', content: [{ type: 'text', text: userInput }] }],
      system: SYSTEM_PROMPT,
      signal: controller.signal,
    };
    let text = '';
    for await (const chunk of call.stream(streamOptions)) {
      if (controller.signal.aborted === true) return null;
      if (chunk?.type === 'text-delta' && typeof chunk.text === 'string') text += chunk.text;
    }
    return parseAiText(text);
  } catch {
    return null;
  } finally {
    if (timer !== null) clearTimeout(timer);
    if (typeof signal?.removeEventListener === 'function') signal.removeEventListener('abort', onOuterAbort);
  }
}
// @AI-End Uv9Ad 20261209 Claude Code

// @AI-Begin Wx4Be 20261209 Claude Code
/**
 * 归类一次需要审核的调用：优先 AI，失败回退规则。
 *
 * @param input {{
 *   ctx?: object,
 *   session?: object,
 *   agent?: object,
 *   toolName: string,
 *   args?: object,
 *   workspaceRoot?: string,
 *   signal?: AbortSignal,
 *   config?: { classifier?: 'ai'|'rules', aiTimeoutMs?: number, externalTools?: string[], externalReadTools?: string[] },
 *   rule?: object,
 * }} 归类输入；`rule` 可传入 policy.classifyCall 的结果，避免重复分类。
 * @returns {Promise<{ category: string, title: string, detail: string, classifier: 'ai'|'rules' }>} 归类结果。
 */
export async function classify(input) {
  const source = isRecord(input) ? input : {};
  const toolName = typeof source.toolName === 'string' ? source.toolName : '';
  const args = isRecord(source.args) ? source.args : {};
  const workspaceRoot = typeof source.workspaceRoot === 'string' ? source.workspaceRoot : '';
  const config = isRecord(source.config) ? source.config : {};

  let decision = isRecord(source.rule) ? source.rule : null;
  if (decision === null) {
    try {
      decision = classifyCall(
        { name: toolName, args },
        {
          workspaceRoot,
          ...(Array.isArray(config.externalTools) ? { externalTools: config.externalTools } : {}),
          ...(Array.isArray(config.externalReadTools) ? { externalReadTools: config.externalReadTools } : {}),
        },
      );
    } catch {
      decision = null;
    }
  }

  const fallback = buildRuleResult(toolName, args, decision);
  if (config.classifier === 'rules') return fallback;

  const ai = await attemptAi({
    ctx: source.ctx,
    session: source.session,
    // @AI-Begin Jm9Qe 20261209 Claude Code
    // 把执行代理传下去，供 routeOf 优先读取 agent.model.current()。
    agent: source.agent,
    // @AI-End Jm9Qe 20261209 Claude Code
    toolName,
    args,
    workspaceRoot,
    ruleCategory: fallback.category,
    // @AI-Begin Fr2Wz 20261209 Claude Code
    // 命令执行类把规则侧解析出的命令原文传给 AI，便于输入中单独成行强调。
    ruleCommand:
      isRecord(decision) && typeof decision.command === 'string' && decision.command.trim().length > 0
        ? decision.command
        : isRecord(args) && typeof args.command === 'string'
          ? args.command
          : '',
    // @AI-End Fr2Wz 20261209 Claude Code
    signal: source.signal,
    // @AI-Begin Ks5Nw 20261209 Claude Code
    timeoutMs: typeof config.aiTimeoutMs === 'number' ? config.aiTimeoutMs : 12000,
    // @AI-End Ks5Nw 20261209 Claude Code
  });
  if (ai === null) return fallback;

  // 确保说明里带上关键命令/路径原文（AI 偶尔会漏），并把详情压到 2-5 行。
  const excerpt = excerptOf(decision, args);
  const lines = ai.detail
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 4);
  if (excerpt.length > 0 && !lines.join('\n').includes(excerpt)) lines.push(`原文：${excerpt}`);
  const detail = (lines.length > 0 ? lines : ['模型未提供说明。']).slice(0, 5).join('\n');
  return { category: ai.category, title: ai.title, detail, classifier: 'ai' };
}
// @AI-End Wx4Be 20261209 Claude Code