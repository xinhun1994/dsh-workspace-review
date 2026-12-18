// @AI-Begin Cn5Vd 20261209 Claude Code
/**
 * client.js 契约测试：锁定侧栏行状态与卡片选择所依赖的关键约定。
 *
 * DSH 侧栏的行状态只认 `approval` / `plan-review` / `question` 三种 pending kind
 * （`dsh-client-ui-workspace/src/client/tree.ts` 的 `visiblePendingKind`），
 * 本插件的待决必须声明为 `approval` 才能显示黄色警告点与「等待审批」文案。
 * 这里直接读源码文本做断言，避免为纯静态契约引入浏览器运行时。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** 插件根目录：本文件位于 `<root>/test/` 下。 */
const pluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** 被测源码文本。 */
const source = fs.readFileSync(path.join(pluginRoot, 'client.js'), 'utf8');

test('PendingReview 的 kind 声明为 approval', () => {
  assert.match(source, /this\.kind\s*=\s*'approval'/, '待决 kind 必须为 approval，否则侧栏只会显示运行中');
});

test('PendingReview 不再把 kind 赋值为 workspace-review', () => {
  assert.doesNotMatch(source, /this\.kind\s*=\s*'workspace-review'/, '旧的 kind 会让侧栏行状态落到 running 分支');
});

test('conversation.composer 的 select 仍按 instanceof PendingReview 选中卡片', () => {
  assert.match(source, /pendingInteraction\s+instanceof\s+PendingReview/, 'select 必须用 instanceof 判断，不能改成按 kind 判断');
});

test('client.js 不使用 shell.overlay，卡片保持内联呈现', () => {
  assert.doesNotMatch(source, /shell\.overlay/, '审核卡片不得回退成全屏遮罩');
});
// @AI-End Cn5Vd 20261209 Claude Code
