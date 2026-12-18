/**
 * classifier.js 单元测试：AI 成功/失败回退、宽松 JSON 解析、标题截断。
 *
 * 不依赖真实 LLM：用假 `ctx.get('llm')` 注入 prepareCall/stream。
 */
// @AI-Begin Qv1Sk 20261209 Claude Code
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildRuleResult, classify, parseAiText, summarizeCommand } from '../classifier.js';
import { classifyCall } from '../policy.js';

const WORKSPACE = 'D:\\ws';

/**
 * 用固定平台跑一次规则分类。
 * @param name 工具名。
 * @param args 参数。
 * @returns policy.classifyCall 的结果。
 */
function ruleOf(name, args) {
  return classifyCall({ name, args }, { workspaceRoot: WORKSPACE, platform: 'win32' });
}

/**
 * 造一个返回固定文本的假 LLM。
 * @param text 模型文本。
 * @param capture 可选：接收 prepareCall 参数的容器。
 * @returns `ctx.get` 可返回的 llm 对象。
 */
function fakeLlm(text, capture) {
  return {
    async prepareCall(options) {
      if (capture !== undefined) capture.options = options;
      return {
        config: { temperature: 0.2 },
        async *stream() {
          yield { type: 'text-delta', text };
        },
      };
    },
  };
}

/**
 * 造一个只暴露 llm 的假 ctx。
 * @param llm LLM 服务或抛错函数。
 * @returns 假 ctx。
 */
function ctxWith(llm) {
  return {
    get(name) {
      if (name === 'llm') {
        if (typeof llm === 'function') return llm();
        return llm;
      }
      return undefined;
    },
  };
}
// @AI-End Qv1Sk 20261209 Claude Code

// @AI-Begin Rw5Tl 20261209 Claude Code
test('rules 模式跳过 AI，直接用规则结果', async () => {
  const rule = ruleOf('write', { file_path: 'D:\\other\\a.txt' });
  const result = await classify({
    ctx: { get: () => { throw new Error('不应调用 LLM'); } },
    toolName: 'write',
    args: { file_path: 'D:\\other\\a.txt' },
    workspaceRoot: WORKSPACE,
    config: { classifier: 'rules' },
    rule,
  });
  assert.equal(result.classifier, 'rules');
  assert.equal(result.category, '文件写入');
  assert.match(result.title, /写入工作区外文件/);
  assert.match(result.detail, /原文：/);
  assert.match(result.detail, /d:\\other\\a\.txt/);
});

test('LLM 不可用 / 抛错时回退规则', async () => {
  const rule = ruleOf('delete_file', { path: 'D:\\other\\a.txt' });
  const unavailable = await classify({
    ctx: { get: () => undefined },
    toolName: 'delete_file',
    args: { path: 'D:\\other\\a.txt' },
    workspaceRoot: WORKSPACE,
    rule,
  });
  assert.equal(unavailable.classifier, 'rules');
  assert.equal(unavailable.category, '文件删除');

  const broken = await classify({
    ctx: ctxWith(() => { throw new Error('no service'); }),
    toolName: 'delete_file',
    args: { path: 'D:\\other\\a.txt' },
    workspaceRoot: WORKSPACE,
    rule,
  });
  assert.equal(broken.classifier, 'rules');
  assert.equal(broken.category, '文件删除');
});
// @AI-End Rw5Tl 20261209 Claude Code

// @AI-Begin Sx8Um 20261209 Claude Code
test('AI 成功：宽松解析 markdown 围栏，采用 AI 类别与标题', async () => {
  const capture = {};
  const text = '```json\n{"category":"命令执行","title":"执行工作区外命令","detail":"将向工作区外写入文件。"}\n```';
  const rule = ruleOf('bash', { command: 'echo hi > D:\\other\\a.txt' });
  const result = await classify({
    ctx: ctxWith(fakeLlm(text, capture)),
    // @AI-Begin Bq8Tn 20261209 Claude Code
    // DSH Session 没有 events 属性，路由改从 snapshotEvents 快照读取。
    session: {
      seq: 1,
      snapshotEvents: () => [
        { type: 'request/header', data: { header: { config: { provider: 'deepseek', model: 'chat' } } } },
      ],
    },
    // @AI-End Bq8Tn 20261209 Claude Code
    toolName: 'bash',
    args: { command: 'echo hi > D:\\other\\a.txt' },
    workspaceRoot: WORKSPACE,
    rule,
  });
  assert.equal(result.classifier, 'ai');
  assert.equal(result.category, '命令执行');
  assert.equal(result.title, '执行工作区外命令');
  assert.match(result.detail, /原文：echo hi > D:\\other\\a\.txt/, 'AI 漏掉原文时应自动补上');
  assert.equal(capture.options.provider, 'deepseek');
  assert.equal(capture.options.model, 'chat');
  // @AI-Begin Cf3Wp 20261209 Claude Code
  assert.equal(capture.options.maxTokens, 768, 'maxTokens 应提到 768，给作用说明留空间');
  // @AI-End Cf3Wp 20261209 Claude Code
});

test('AI 输出类别非法或 JSON 损坏时回退规则', async () => {
  const rule = ruleOf('mcp__github__create_issue', {});
  const illegal = await classify({
    ctx: ctxWith(fakeLlm('{"category":"未知类别","title":"x","detail":"y"}')),
    toolName: 'mcp__github__create_issue',
    args: {},
    workspaceRoot: WORKSPACE,
    rule,
  });
  assert.equal(illegal.classifier, 'rules');
  assert.equal(illegal.category, '外部服务');

  const broken = await classify({
    ctx: ctxWith(fakeLlm('抱歉，我无法处理')),
    toolName: 'mcp__github__create_issue',
    args: {},
    workspaceRoot: WORKSPACE,
    rule,
  });
  assert.equal(broken.classifier, 'rules');

  const missing = await classify({
    ctx: ctxWith(fakeLlm('{"category":"其他","title":"","detail":"y"}')),
    toolName: 'mcp__github__create_issue',
    args: {},
    workspaceRoot: WORKSPACE,
    rule,
  });
  assert.equal(missing.classifier, 'rules', 'title 为空应回退');
});

test('AI 超时回退规则', async () => {
  const llm = {
    async prepareCall() {
      return {
        config: {},
        async *stream(options) {
          await new Promise((resolve) => {
            if (options.signal.aborted === true) {
              resolve();
              return;
            }
            options.signal.addEventListener('abort', () => resolve(), { once: true });
          });
        },
      };
    },
  };
  const rule = ruleOf('run_code', { code: 'x' });
  const started = Date.now();
  const result = await classify({
    ctx: ctxWith(llm),
    toolName: 'run_code',
    args: { code: 'x' },
    workspaceRoot: WORKSPACE,
    config: { classifier: 'ai', aiTimeoutMs: 25 },
    rule,
  });
  assert.equal(result.classifier, 'rules');
  assert.equal(result.category, '代码执行');
  assert.ok(Date.now() - started < 2000, '超时后应立即回退');
});
// @AI-End Sx8Um 20261209 Claude Code

// @AI-Begin Dg7Vm 20261209 Claude Code
test('路由来源：只给 agent.model.current() 时生效且优先级最高', async () => {
  const capture = {};
  const text = '{"category":"其他","title":"AI 标题","detail":"AI 说明"}';
  const rule = ruleOf('write', { file_path: 'D:\\other\\a.txt' });
  const result = await classify({
    ctx: ctxWith(fakeLlm(text, capture)),
    agent: { model: { current: () => ({ provider: 'agent-provider', model: 'agent-model', reasoningEffort: 'low' }) } },
    // 同时提供请求头，验证 agent 优先于 requestHeader。
    session: { requestHeader: () => ({ config: { provider: 'header-provider', model: 'header-model' } }) },
    toolName: 'write',
    args: { file_path: 'D:\\other\\a.txt' },
    workspaceRoot: WORKSPACE,
    rule,
  });
  assert.equal(result.classifier, 'ai');
  assert.equal(capture.options.provider, 'agent-provider');
  assert.equal(capture.options.model, 'agent-model');
  assert.equal(capture.options.maxTokens, 768);
});
// @AI-End Dg7Vm 20261209 Claude Code

// @AI-Begin Fh6Bp 20261209 Claude Code
test('路由来源：只给 session.requestHeader() 时生效', async () => {
  const capture = {};
  const text = '{"category":"其他","title":"AI 标题","detail":"AI 说明"}';
  const rule = ruleOf('write', { file_path: 'D:\\other\\a.txt' });
  const result = await classify({
    ctx: ctxWith(fakeLlm(text, capture)),
    session: { requestHeader: () => ({ config: { provider: 'header-provider', model: 'header-model' } }) },
    toolName: 'write',
    args: { file_path: 'D:\\other\\a.txt' },
    workspaceRoot: WORKSPACE,
    rule,
  });
  assert.equal(result.classifier, 'ai');
  assert.equal(capture.options.provider, 'header-provider');
  assert.equal(capture.options.model, 'header-model');
});
// @AI-End Fh6Bp 20261209 Claude Code

// @AI-Begin Gj3Rw 20261209 Claude Code
test('路由来源：只给 session.snapshotEvents() 旧路径时生效', async () => {
  const capture = {};
  const calls = [];
  const text = '{"category":"其他","title":"AI 标题","detail":"AI 说明"}';
  const rule = ruleOf('write', { file_path: 'D:\\other\\a.txt' });
  const result = await classify({
    ctx: ctxWith(fakeLlm(text, capture)),
    session: {
      seq: 3,
      snapshotEvents: (from, to) => {
        calls.push([from, to]);
        return [
          { type: 'request/header', data: { header: { config: { provider: 'old-provider', model: 'old-model' } } } },
          { type: 'other', data: {} },
        ];
      },
    },
    toolName: 'write',
    args: { file_path: 'D:\\other\\a.txt' },
    workspaceRoot: WORKSPACE,
    rule,
  });
  assert.equal(result.classifier, 'ai');
  assert.equal(capture.options.provider, 'old-provider');
  assert.equal(capture.options.model, 'old-model');
  assert.deepEqual(calls, [[0, 3]], '应按 (0, session.seq) 读取事件快照');
});
// @AI-End Gj3Rw 20261209 Claude Code

// @AI-Begin Hk8Xs 20261209 Claude Code
test('路由来源：三级都没有时回退规则', async () => {
  // @AI-Begin P8mKw 20261209 Claude Code
  let called = 0;
  // @AI-End P8mKw 20261209 Claude Code
  const strictLlm = {
    async prepareCall(options) {
      // @AI-Begin Q2vHs 20261209 Claude Code
      called += 1;
      // @AI-End Q2vHs 20261209 Claude Code
      if (options.provider === undefined || options.model === undefined) throw new Error('缺少 provider/model');
      return {
        config: {},
        async *stream() {
          yield { type: 'text-delta', text: '{"category":"其他","title":"不应出现","detail":"不应出现"}' };
        },
      };
    },
  };
  // @AI-Begin R6yBn 20261209 Claude Code
  const args = { command: 'rm -rf /data' };
  const rule = ruleOf('bash', args);
  // @AI-End R6yBn 20261209 Claude Code
  const result = await classify({
    ctx: ctxWith(strictLlm),
    session: {},
    // @AI-Begin S9cJd 20261209 Claude Code
    toolName: 'bash',
    args,
    // @AI-End S9cJd 20261209 Claude Code
    workspaceRoot: WORKSPACE,
    rule,
  });
  assert.equal(result.classifier, 'rules');
  // @AI-Begin T7wFm 20261209 Claude Code
  assert.equal(result.category, '命令执行');
  assert.match(result.title, /删除/, '标题应为规则摘要，含「删除」');
  assert.equal(called, 0, '无路由时不应调用 prepareCall');
  // @AI-End T7wFm 20261209 Claude Code
});
// @AI-End Hk8Xs 20261209 Claude Code

// @AI-Begin Ip4Mv 20261209 Claude Code
test('AI 结果：命令执行类采用模型给出的作用标题', async () => {
  const args = { command: 'rm -rf /data' };
  const text =
    '{"category":"命令执行","title":"递归强制删除 /data 目录","detail":"作用：递归删除整个 /data 目录，无法恢复。\\n原文：rm -rf /data"}';
  const result = await classify({
    ctx: ctxWith(fakeLlm(text)),
    agent: { model: { current: () => ({ provider: 'p', model: 'm' }) } },
    toolName: 'bash',
    args,
    workspaceRoot: WORKSPACE,
    rule: ruleOf('bash', args),
  });
  assert.equal(result.classifier, 'ai');
  assert.equal(result.title, '递归强制删除 /data 目录');
  assert.match(result.detail, /作用：递归删除整个 \/data 目录/);
});
// @AI-End Ip4Mv 20261209 Claude Code

// @AI-Begin Ty2Vn 20261209 Claude Code
test('parseAiText：截取第一个 { 到最后一个 }，并校验字段', () => {
  const parsed = parseAiText('前言 {"category":"其他","title":"标题","detail":"说明 {含花括号}"} 后缀');
  assert.deepEqual(parsed, { category: '其他', title: '标题', detail: '说明 {含花括号}' });
  assert.equal(parseAiText('没有 JSON'), null);
  assert.equal(parseAiText('{坏 JSON}'), null);
  assert.equal(parseAiText('{"category":"其他"}'), null, '缺 title/detail 应拒绝');
  const long = parseAiText(`{"category":"其他","title":"${'标'.repeat(60)}","detail":"说明"}`);
  assert.equal(Array.from(long.title).length, 40, '标题应截断到 40 字');
});

test('buildRuleResult：类别、标题、详情模板', () => {
  const decision = ruleOf('write', { file_path: 'D:\\other\\a.txt' });
  const result = buildRuleResult('write', { file_path: 'D:\\other\\a.txt' }, decision);
  assert.equal(result.classifier, 'rules');
  assert.equal(result.category, '文件写入');
  assert.ok(Array.from(result.title).length <= 40);
  const lines = result.detail.split('\n');
  assert.ok(lines.length >= 2 && lines.length <= 5, `详情应为 2-5 行，实际 ${lines.length} 行`);
  assert.match(result.detail, /工具 write/);
  assert.match(result.detail, /影响：/);

  const fallback = buildRuleResult('weird_tool', {}, null);
  assert.equal(fallback.category, '其他');
  assert.match(fallback.detail, /未识别到具体路径/);
});
// @AI-End Ty2Vn 20261209 Claude Code

// @AI-Begin Kv5Re 20261209 Claude Code
test('summarizeCommand：常见命令返回中文作用摘要且不超过 40 字', () => {
  const cases = [
    ['rm -rf /data', /递归删除/],
    ['Remove-Item -Recurse -Force D:\\tmp\\cache', /递归删除/],
    ['echo hello > D:\\a.txt', /写入/],
    ['curl -O http://example.com/y.zip', /下载|网络/],
    ['chmod 755 /etc/passwd', /权限/],
    ['git push origin main', /Git/],
    ['frobnicate --now', /人工确认/],
  ];
  for (const [command, expected] of cases) {
    const summary = summarizeCommand(command);
    assert.match(summary, expected, `${command} 的摘要应匹配 ${expected}`);
    assert.ok(Array.from(summary).length <= 40, `${command} 的摘要应不超过 40 字，实际：${summary}`);
  }
  assert.equal(summarizeCommand(''), '执行 shell 命令（作用需人工确认）');
  assert.equal(summarizeCommand(null), '执行 shell 命令（作用需人工确认）');
});

test('buildRuleResult：命令执行类标题与首行改为作用摘要', () => {
  const args = { command: 'rm -rf /data' };
  const decision = ruleOf('bash', args);
  assert.equal(decision.category, '命令执行');
  const result = buildRuleResult('bash', args, decision);
  assert.equal(result.classifier, 'rules');
  assert.equal(result.category, '命令执行');
  assert.match(result.title, /删除/);
  assert.doesNotMatch(result.title, /执行工作区外命令/);
  const lines = result.detail.split('\n');
  assert.ok(lines.length >= 2 && lines.length <= 5, `详情应为 2-5 行，实际 ${lines.length} 行`);
  assert.ok(lines[0].startsWith('作用：'), `首行应以「作用：」开头，实际：${lines[0]}`);
  assert.match(lines[0], /删除/);
  assert.match(result.detail, /原文：rm -rf \/data/);
});

test('AI 路径：命令执行类原样保留作用标题与首行说明', async () => {
  const args = { command: 'rm -rf /data' };
  const rule = ruleOf('bash', args);
  const text =
    '{"category":"命令执行","title":"递归强制删除 /data 目录","detail":"作用：递归删除整个 /data 目录。\\n原文：rm -rf /data"}';
  const result = await classify({
    ctx: ctxWith(fakeLlm(text)),
    // @AI-Begin U2bGq 20261209 Claude Code
    // 新语义下无路由不再调用模型，这里显式给一级路由来源。
    agent: { model: { current: () => ({ provider: 'p', model: 'm' }) } },
    // @AI-End U2bGq 20261209 Claude Code
    toolName: 'bash',
    args,
    workspaceRoot: WORKSPACE,
    rule,
  });
  assert.equal(result.classifier, 'ai');
  assert.equal(result.title, '递归强制删除 /data 目录');
  assert.equal(result.detail, '作用：递归删除整个 /data 目录。\n原文：rm -rf /data');
});

test('AI 输入：命令执行类把命令原文单独成行', async () => {
  const args = { command: 'rm -rf /data' };
  const rule = ruleOf('bash', args);
  let streamOptions;
  const llm = {
    async prepareCall() {
      return {
        config: {},
        async *stream(options) {
          streamOptions = options;
          yield { type: 'text-delta', text: '{"category":"命令执行","title":"递归删除 /data","detail":"作用：递归删除 /data。"}' };
        },
      };
    },
  };
  // @AI-Begin V5nLr 20261209 Claude Code
  // 新语义下无路由不再调用模型，这里显式给一级路由来源。
  const agent = { model: { current: () => ({ provider: 'p', model: 'm' }) } };
  // @AI-End V5nLr 20261209 Claude Code
  await classify({ ctx: ctxWith(llm), agent, toolName: 'bash', args, workspaceRoot: WORKSPACE, rule });
  const input = streamOptions.messages[0].content[0].text;
  assert.match(input, /命令原文：rm -rf \/data/);
});
// @AI-End Kv5Re 20261209 Claude Code