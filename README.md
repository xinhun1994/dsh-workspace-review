# dsh-workspace-review

DSH 的「工作区审核」权限模式：**工作区内直接放行；工作区外的写入、删除、命令、远程主机、数据库、外部服务与代码执行先由 AI 归类，再由你四选一审核，同类型可在本会话内自动通过或拒绝。**

## 它解决什么

DSH 原有的三个权限模式里，`workspace-write` 每次访问工作区外都要重新确认，`danger-full-access` 则完全不问。「工作区审核」取中间：默认信任工作区，越界操作先归类、再人工决策，并允许用户把「同一类」的后续申请在本会话内一次性放行或拒绝。

## 行为表

| 调用 | 判定 |
| --- | --- |
| 工作区内的任何操作 | 直接放行 |
| 工作区外的**只读**操作（读文件、列目录、`cat`/`type` 等纯读 shell、`ssh_read_file`、`db_query`、`mcp__*__list_*` 等） | 直接放行 |
| 工作区外的文件写入/修改（`write`、`edit`、`move`、`rename` 等） | 审核，类型「文件写入」 |
| 工作区外的文件删除（`delete`、`remove_file`、`trash` 等） | 审核，类型「文件删除」 |
| shell 命令出现工作区外的写，或命令无法安全解析 | 审核，类型「命令执行」 |
| 工具名匹配 `ssh*`（只读工具除外） | 审核，类型「远程主机」 |
| 工具名匹配 `db_*` / `database*`（`db_query` 等只读工具除外） | 审核，类型「数据库」 |
| 工具名匹配 `mcp__*`（`*__list_*` / `*__get_*` 等只读工具除外） | 审核，类型「外部服务」 |
| `run_code` / `run_python` 等代码执行工具 | 审核，类型「代码执行」 |
| 其它命中 `externalTools` 配置模式的工具 | 审核，类型「外部服务」 |

会话下方的审核卡片固定四个按钮：

| 按钮 | 效果 |
| --- | --- |
| 本次通过 | 只放行这一次 |
| 同类型申请全部通过 | 本会话内该类型后续申请自动通过，不再弹出审核卡片 |
| 本次拒绝 | 只拒绝这一次 |
| 同类型申请全部拒绝 | 本会话内该类型后续申请自动拒绝，不再弹出审核卡片 |

同类型规则只存在内存，**仅当前会话有效**，会话销毁即清空，绝不落盘、不跨会话。

## 安装与启用

1. 把 `dsh-workspace-review` 安装为 bundle 包（`dsh.bundle.patch` 指向本目录的 `cordis.patch.yml`），并加入当前 profile 的 `dsh.profile.bundles`。
2. 重启 DSH，在会话的权限选择器里选「工作区审核」（或 `/permission workspace-review`）。
3. 第一次越界操作时，审核卡片会显示在会话输入区上方，展示 `{类型}：{标题}`、会话/时间/工具、AI 或规则来源徽标，以及具体申请内容；选择四个按钮之一即可。

侧栏「工作区审核」页面展示全部审核记录（时间、类型、标题、会话、结果、来源），支持按结果与来源筛选、刷新和清空。

## 插件版本与升级

审核页底部展示本插件（`dsh-workspace-review`）的本地版本、GitHub Release 最新版本与更新状态；有新版本时可一键升级（点击后二次确认）。

- 版本检测与升级由 `dsh-plugin-groups` 提供的同源路由统一完成：`GET /api/dsh-plugin-groups/versions/list`、`POST /api/dsh-plugin-groups/versions/upgrade`（body `{ name: 'dsh-workspace-review' }`），本插件只做展示与调用。
- 未安装 `dsh-plugin-groups` 或路由不可用（404 / 请求异常）时，版本区降级显示「版本中心未启用」，不影响审核记录页其它功能。
- 升级运行态在面板内共享，关闭再打开面板不会丢失升级中状态或结果；检查失败时展示「检查失败」及详情。

### 与其它覆盖 `permission` 的 bundle 冲突

`cordis.patch.yml` 的 `config` 是**整字段替换**而非深合并，因此本文件重述了 `dsh-base` 原有的三个预设。若同时安装 `dsh-auto-approve` 这类同样覆盖 `id: permission` 的 bundle，两者会互相覆盖预设表（后加载者生效），**不要同时启用**。若 profile 层（`profiles/<p>/cordis.patch.yml`）出现 `id: permission` 的覆盖项，也会整体接管预设表，需要把 `workspace-review` 一并写进去。

## 配置

默认值写在 `cordis.patch.yml` 的插件行 `config` 里：

| 字段 | 默认 | 含义 |
| --- | --- | --- |
| `classifier` | `ai` | `ai` 先用当前会话模型归类，失败回退规则；`rules` 只用规则 |
| `aiTimeoutMs` | `12000` | 单次 AI 归类超时（毫秒），超时回退规则 |
| `decisionTimeoutMs` | `900000` | 待决审核超时（毫秒，默认 15 分钟），超时自动拒绝 |
| `externalTools` | `ssh*`,`db_*`,`database*`,`mcp__*` | 视为工作区外的工具模式（支持 `*` 通配） |
| `externalReadTools` | `db_query`,`ssh_read_file`,`mcp__*__list_*` 等 | 上表中按只读放行的子集 |

审核日志固定写入 `$DSH_HOME/dsh-workspace-review/records.jsonl`（`DSH_HOME` 缺省 `~/.dsh`），追加写、单行一条 JSON，坏行读取时跳过；文件超过 5MB 时只读最后 2000 行，页面最多展示 500 条。

## HTTP 接口（host 半，同源）

| 方法与路径 | 说明 |
| --- | --- |
| `GET /api/dsh-workspace-review/pending` | `{ ok, pending: [{ id, sessionId, sessionTitle, category, title, detail, tool, createdAt }] }` |
| `POST /api/dsh-workspace-review/decision` | body `{ id, choice }`，choice ∈ `once-allow` / `type-allow` / `once-deny` / `type-deny` |
| `GET /api/dsh-workspace-review/records?limit=200` | `{ ok, total, items }` |
| `POST /api/dsh-workspace-review/records/clear` | `{ ok, removed }` |

请求体上限 64KB，JSON 非法回 400。

<!-- @AI-Begin Kn5Rw 20261209 Claude Code -->
## 对外事件

host 侧通过 cordis 事件把待决审核的生命周期广播给其它插件（不写入会话日志，也不新增会话事件类型）：

| 事件 | 触发时机 | payload |
| --- | --- | --- |
| `workspace-review/asked` | 新建一条待决审核之后 | `{ id, sessionId, sessionTitle, category, title, detail, tool, classifier, createdAt }` |
| `workspace-review/decided` | 任意待决审核结算之后（人工决策 / 超时 / 取消 / 会话销毁 / 插件卸载） | `{ id, sessionId, sessionTitle, category, title, decision: 'allow' \| 'deny', choice, source }` |

- `asked` 与 `decided` 成对出现，`id` 一致；`decided` 发出时该申请已从待决列表中移除。
- 命中「同类型申请全部通过 / 全部拒绝」的自动结算路径不是待决申请，**不发任何事件**。
- 监听方回调同步执行且异常被吞掉，不会污染审核关卡；`dsh-session-notify`（会话提醒）据此在审核卡片出现时弹出「需要你的确认」提醒，结算即取消。
<!-- @AI-End Kn5Rw 20261209 Claude Code -->

## 已知边界（重要）

- **卸载即降级**：预设是静态配置，插件被禁用/卸载后会话仍停留在该预设时，等于全权访问（沙箱 `danger-full-access` 且无关卡）。插件卸载时会把仍在本模式的会话迁回 `workspace-write`，但在禁用状态下重新选择该模式不会有任何把关。
- **shell 靠启发式**：命令字符串由本插件解析（绝对路径、`..` 逃逸、写标记、opaque 构造）。变量展开、管道到未知程序等无法判定的构造一律要求审核；解析规则不是安全边界，命令内部再调用其它解释器可能漏判。
- **`run_code` 一次授权覆盖整段脚本**：代码执行工具按类别记忆，首次允许后同会话内同类别直接放行，脚本内部的 `fs` 调用不再逐个把关。
- **AI 归类不是安全边界**：AI 只负责起标题与摘要，是否放行始终由审核规则与你的选择决定；AI 超时/失败会回退到规则模板。
- **同类型规则粒度是类别**：例如一次「命令执行」的 `type-allow` 会放行本会话内所有后续命令执行申请（包括其它目录/主机），请谨慎使用。
- **只对本会话有效**：规则不落盘、不跨会话、不跨 fork 继承。

## 开发与验证

- `node --check index.js policy.js classifier.js store.js http-api.js client.js`
- `npm test`（`node --test --test-isolation=none "test/*.test.mjs" "test/smoke.mjs"`）：policy / store / classifier 单测 + 端到端 smoke。
- `policy.js` 是纯函数层，`test/` 直接 import 做黑白盒断言；`test/smoke.mjs` 用假 ctx 驱动一次完整审核。