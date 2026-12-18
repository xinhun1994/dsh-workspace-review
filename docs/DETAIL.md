# dsh-workspace-review · 插件详情

## 中文

「工作区审核」是一个介于「工作区内修改」和「完全访问」之间的权限模式。它把工作区当作默认信任边界：工作区内的读写、命令与代码执行直接通过；一旦操作越出工作区，或者本身就是远程主机、数据库、外部服务调用，就会先由当前会话模型做一次归类，生成一句话标题与 2–5 行摘要，再在会话下方弹出审核卡片。卡片上的「AI 分析」徽标表示标题与摘要由模型生成；模型不可用、超时或输出不合法时回退为规则模板，徽标显示「规则摘要」。

审核卡片固定四个按钮：

- **本次通过**：只放行这一次。
- **同类型申请全部通过**：本会话内该类别（如「命令执行」）后续申请自动通过，不再弹出审核卡片。
- **本次拒绝**：只拒绝这一次。
- **同类型申请全部拒绝**：本会话内该类别后续申请自动拒绝，不再弹出审核卡片。

「同类型」规则只保存在内存里，会话销毁即清空，绝不落盘、不跨会话。所有审核结果——人工通过、人工拒绝、规则自动通过/拒绝、超时拒绝、调用取消——都会写入 `$DSH_HOME/dsh-workspace-review/records.jsonl`。侧栏「工作区审核」页面可以按结果与来源筛选、刷新、清空全部记录。

限制：shell 命令靠启发式解析，变量展开、动态执行等无法安全判定的构造会直接要求审核；AI 归类失败时回退到规则标题；本插件不改变沙箱本身，预设仍是 `danger-full-access`，因此禁用/卸载插件前应先切回其他模式。

## English

“Workspace review” is a permission mode between “workspace write” and “full access”. It treats the workspace as the default trust boundary: reads, writes, commands and code execution inside it pass directly. As soon as an operation leaves the workspace, or is itself a remote-host, database or external-service call, the current session model classifies it, writes a one-line title and a 2–5 line summary, and shows a review card.

The card always offers four choices:

- **Allow once**: allow this request only.
- **Allow all of this type**: later requests of the same category (for example “command execution”) in this session are auto-allowed without a dialog.
- **Deny once**: deny this request only.
- **Deny all of this type**: later requests of the same category in this session are auto-denied without a dialog.

Per-type rules live in memory only, are cleared when the session ends, and are never persisted or shared across sessions. Every decision — manual allow/deny, automatic allow/deny, timeout and cancellation — is appended to `$DSH_HOME/dsh-workspace-review/records.jsonl`. The “Workspace review” page in the sidebar filters by result and source, refreshes, and clears all records.

Limits: shell commands are parsed heuristically; constructs that cannot be parsed safely always require review. When AI classification fails the plugin falls back to rule-based titles. The plugin does not change the sandbox itself — the preset still uses `danger-full-access` — so switch to another mode before disabling or uninstalling it.