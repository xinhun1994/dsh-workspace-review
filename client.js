/**
 * `dsh-workspace-review` bundle 的客户端半。
 *
 * 两个界面：
 * - `conversation.composer` 会话下方审核卡片：轮询待决申请并发布到 uiSession，
 *   chain slot 按会话接管输入区，四选一结算。
 * - `main` + `sidebar.panellist` 审核记录页：筛选、刷新、清空全部记录。
 *
 * 所有可见文案走 Client locale 服务，颜色只用 `--dsw-*` / `--dsh-*` 主题变量，
 * 类名统一 `dwr-` 前缀，不出现硬编码十六进制颜色。
 */

// @AI-Begin Xc4Zr 20261209 Claude Code
window.__ModuleLoader__.load({
  id: 'dsh-workspace-review',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    /** 本插件独占的 locale 命名空间。 */
    const NS = 'dsh-workspace-review';
    /** `main` 面板键与侧栏入口 id：外壳按 id 配对两者。 */
    const PANEL_ID = 'workspace-review';
    /** 侧栏排序：排在内置行与 order 45 的插件行之后。 */
    const PANEL_ORDER = 46;
    /** Host 半提供的同源接口路由。 */
    const API = {
      pending: '/api/dsh-workspace-review/pending',
      decision: '/api/dsh-workspace-review/decision',
      records: '/api/dsh-workspace-review/records',
      clearRecords: '/api/dsh-workspace-review/records/clear',
    };
    // @AI-End Xc4Zr 20261209 Claude Code

    // @AI-Begin Yd7As 20261209 Claude Code
    /** 简体中文词典（键集合的源）。 */
    const zh = {
      'panel.label': '工作区审核',
      'page.title': '工作区审核',
      'page.subtitle': '工作区内的操作直接放行；工作区外的写入、删除、命令、远程主机、数据库与外部服务会先归类再请你审核。同类型申请可在本会话内自动通过或拒绝。',
      'page.count': '共 {total} 条，当前显示 {shown} 条',
      'page.loading': '正在读取审核记录…',
      'page.empty': '暂无审核记录。',
      'page.emptyFiltered': '当前筛选条件下没有记录。',
      'page.refresh': '刷新',
      'page.clear': '清空记录',
      'page.confirmClear': '确认清空？',
      'page.cleared': '已清空 {count} 条记录。',
      'filter.result': '结果',
      'filter.source': '来源',
      'filter.all': '全部',
      'filter.allow': '通过',
      'filter.deny': '拒绝',
      'filter.manual': '人工',
      'filter.auto': '自动',
      'col.time': '时间',
      'col.category': '类型',
      'col.title': '标题',
      'col.detail': '详情',
      'col.session': '会话',
      'col.result': '结果',
      'col.source': '来源',
      'decision.allow': '通过',
      'decision.deny': '拒绝',
      'source.manual': '人工',
      'source.auto': '自动',
      'dialog.more': '还有 {count} 个待审核申请',
      // @AI-Begin Km7Ud 20261209 Claude Code
      'dialog.waiting': '等待审核',
      // @AI-End Km7Ud 20261209 Claude Code
      // @AI-Begin Xa6Ld 20261209 Claude Code
      'dialog.aiAnalyzed': 'AI 分析',
      'dialog.ruleSummary': '规则摘要',
      // @AI-End Xa6Ld 20261209 Claude Code
      'dialog.onceAllow': '本次通过',
      'dialog.typeAllow': '同类型申请全部通过',
      'dialog.onceDeny': '本次拒绝',
      'dialog.typeDeny': '同类型申请全部拒绝',
      'dialog.note': '「同类型」只在本会话内生效，会话结束后自动失效。',
      'dialog.tool': '工具',
      'time.justNow': '刚刚',
      'time.seconds': '{count} 秒前',
      'time.minutes': '{count} 分钟前',
      'time.hours': '{count} 小时前',
      'time.days': '{count} 天前',
      'error.network': '请求失败：{detail}',
      'error.http': '服务返回 HTTP {status}：{detail}',
      'error.payload': '响应不是合法 JSON',
      'version.title': '插件版本',
      'version.local': '本地版本',
      'version.latest': '最新版本',
      'version.upToDate': '已是最新',
      'version.hasUpdate': '有新版本',
      'version.noRelease': '暂无发布版本',
      'version.upgrade': '升级',
      'version.upgrading': '升级中…',
      'version.done': '升级完成',
      'version.failed': '升级失败',
      'version.checkFailed': '检查失败',
      'version.centerMissing': '版本中心未启用',
      'version.confirm': '确认升级 dsh-workspace-review 到最新版本？',
    };
    // @AI-End Yd7As 20261209 Claude Code

    // @AI-Begin Fm3Pp 20261209 Claude Code
    /** 与 {@link zh} 键一一对应的英文文案。 */
    const en = {
      'panel.label': 'Workspace review',
      'page.title': 'Workspace review',
      'page.subtitle': 'Operations inside the workspace run directly. Writes, deletions, commands, remote hosts, databases and external services outside it are classified first and then reviewed by you. Requests of the same type can be auto-allowed or auto-denied for this session.',
      'page.count': '{total} record(s), showing {shown}',
      'page.loading': 'Reading review records…',
      'page.empty': 'No review record yet.',
      'page.emptyFiltered': 'No record matches the current filters.',
      'page.refresh': 'Refresh',
      'page.clear': 'Clear records',
      'page.confirmClear': 'Confirm clear?',
      'page.cleared': 'Cleared {count} record(s).',
      'filter.result': 'Result',
      'filter.source': 'Source',
      'filter.all': 'All',
      'filter.allow': 'Allowed',
      'filter.deny': 'Denied',
      'filter.manual': 'Manual',
      'filter.auto': 'Automatic',
      'col.time': 'Time',
      'col.category': 'Type',
      'col.title': 'Title',
      'col.detail': 'Details',
      'col.session': 'Session',
      'col.result': 'Result',
      'col.source': 'Source',
      'decision.allow': 'Allowed',
      'decision.deny': 'Denied',
      'source.manual': 'Manual',
      'source.auto': 'Automatic',
      'dialog.more': '{count} more pending request(s)',
      // @AI-Begin Np4Xc 20261209 Claude Code
      'dialog.waiting': 'Waiting for review',
      // @AI-End Np4Xc 20261209 Claude Code
      // @AI-Begin Zr4Qe 20261209 Claude Code
      'dialog.aiAnalyzed': 'AI analyzed',
      'dialog.ruleSummary': 'Rule summary',
      // @AI-End Zr4Qe 20261209 Claude Code
      'dialog.onceAllow': 'Allow once',
      'dialog.typeAllow': 'Allow all of this type',
      'dialog.onceDeny': 'Deny once',
      'dialog.typeDeny': 'Deny all of this type',
      'dialog.note': '“This type” applies to the current session only and is cleared when the session ends.',
      'dialog.tool': 'Tool',
      'time.justNow': 'just now',
      'time.seconds': '{count}s ago',
      'time.minutes': '{count}m ago',
      'time.hours': '{count}h ago',
      'time.days': '{count}d ago',
      'error.network': 'Request failed: {detail}',
      'error.http': 'Server returned HTTP {status}: {detail}',
      'error.payload': 'Response is not valid JSON',
      'version.title': 'Plugin version',
      'version.local': 'Local version',
      'version.latest': 'Latest version',
      'version.upToDate': 'Up to date',
      'version.hasUpdate': 'Update available',
      'version.noRelease': 'No release yet',
      'version.upgrade': 'Upgrade',
      'version.upgrading': 'Upgrading…',
      'version.done': 'Upgrade complete',
      'version.failed': 'Upgrade failed',
      'version.checkFailed': 'Check failed',
      'version.centerMissing': 'Version center is not enabled',
      'version.confirm': 'Upgrade dsh-workspace-review to the latest version?',
    };
    // @AI-End Fm3Pp 20261209 Claude Code

    // @AI-Begin Ze2Bt 20261209 Claude Code
    /** 由 `apply` 绑定的翻译器；渲染拿到 `t` 之前先用它兜底。 */
    let boundTranslate = null;

    /**
     * 填充一个模板串，行为对齐 Client locale 服务。
     * @param template 含 `{name}` 占位符的词典模板。
     * @param params 替换值。
     * @returns 格式化后的字符串。
     */
    function fillTemplate(template, params) {
      if (params === undefined || params === null) return String(template);
      return String(template).replace(/\{(\w+)\}/g, (match, name) => (
        params[name] === undefined ? match : String(params[name])
      ));
    }
    // @AI-End Ze2Bt 20261209 Claude Code

    // @AI-Begin Gn6Qq 20261209 Claude Code
    /**
     * 翻译一个键：依次回退到内置词典，最后原样返回键名。
     * @param key 词典键。
     * @param params 可选的插值参数。
     * @returns 本地化文本。
     */
    function fallbackTranslate(key, params) {
      const template = typeof boundTranslate === 'function'
        ? boundTranslate(key)
        : (zh[key] ?? en[key] ?? key);
      return fillTemplate(template ?? key, params);
    }
    // @AI-End Gn6Qq 20261209 Claude Code

    // @AI-Begin Ho1Rr 20261209 Claude Code
    /**
     * 为一次渲染取翻译器。
     * @param props 插槽 props；注册时设置 locale 后外壳会传入 `t`。
     * @returns `(key, params?) => string` 形式的翻译器。
     */
    function translateOf(props) {
      const base = props !== null && props !== undefined && typeof props.t === 'function'
        ? props.t
        : fallbackTranslate;
      return (key, params) => fillTemplate(base(key), params);
    }
    // @AI-End Ho1Rr 20261209 Claude Code

    // @AI-Begin Af8Cu 20261209 Claude Code
    /** 捕获到的错误是否来自调用方取消。 */
    function isAbort(error) {
      return error !== null && typeof error === 'object' && error.name === 'AbortError';
    }
    // @AI-End Af8Cu 20261209 Claude Code

    // @AI-Begin Ip5Ss 20261209 Claude Code
    /**
     * 请求并解析一个同源 JSON 接口；非 2xx 响应转成带 `status` 与
     * Host `error` 文本的 Error，便于界面直接展示。
     * @param url 同源相对路径。
     * @param options `method`、`body` 与 `signal`。
     * @returns 解析后的 JSON 载荷。
     */
    async function requestJson(url, options) {
      const settings = options ?? {};
      const headers = { accept: 'application/json' };
      const init = { method: settings.method ?? 'GET', headers, credentials: 'same-origin' };
      if (settings.body !== undefined) {
        headers['content-type'] = 'application/json';
        init.body = JSON.stringify(settings.body);
      }
      if (settings.signal !== undefined) init.signal = settings.signal;
      const response = await fetch(url, init);
      let payload = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
      if (response.ok !== true) {
        const detail = payload !== null && typeof payload === 'object' && typeof payload.error === 'string'
          ? payload.error
          : `HTTP ${response.status}`;
        const error = new Error(detail);
        error.status = response.status;
        throw error;
      }
      if (payload === null || typeof payload !== 'object') throw new Error('响应不是合法 JSON');
      return payload;
    }
    // @AI-End Ip5Ss 20261209 Claude Code

    // @AI-Begin Jq9Tt 20261209 Claude Code
    /**
     * 把抛出的值转成一句本地化、可直接展示的错误文案。
     * @param t 翻译器。
     * @param error 抛出的值。
     * @returns 用于渲染的错误文本。
     */
    function describeError(t, error) {
      const status = error !== null && typeof error === 'object' && Number.isFinite(error.status)
        ? error.status
        : 0;
      const detail = error instanceof Error && error.message !== '' ? error.message : String(error);
      if (status === 0) return t('error.network', { detail });
      return t('error.http', { status, detail });
    }
    // @AI-End Jq9Tt 20261209 Claude Code

    /** 判断宿主返回值是否为普通对象。 */
    function isRecord(value) {
      return value !== null && typeof value === 'object';
    }

    /** 取一个对象里的数组字段；缺失或类型不符时返回空数组。 */
    function arrayOf(data, key) {
      if (!isRecord(data)) return [];
      const value = data[key];
      return Array.isArray(value) ? value : [];
    }

    /** 读取错误的可展示文本。 */
    function messageOf(error) {
      return error instanceof Error ? error.message : String(error);
    }

    // @AI-Begin Kr2Uu 20261209 Claude Code
    /**
     * 把一个 ISO 时间格式化成相对时间文案。
     * @param t 翻译器。
     * @param iso ISO 时间字符串。
     * @param nowMs 当前毫秒时间戳。
     * @returns 本地化相对时间；超过 7 天时返回本地日期时间。
     */
    function relativeTime(t, iso, nowMs) {
      const time = Date.parse(typeof iso === 'string' ? iso : '');
      if (!Number.isFinite(time)) return '';
      const diff = Math.max(0, nowMs - time);
      if (diff < 5000) return t('time.justNow');
      if (diff < 60_000) return t('time.seconds', { count: Math.floor(diff / 1000) });
      if (diff < 3_600_000) return t('time.minutes', { count: Math.floor(diff / 60_000) });
      if (diff < 86_400_000) return t('time.hours', { count: Math.floor(diff / 3_600_000) });
      if (diff < 7 * 86_400_000) return t('time.days', { count: Math.floor(diff / 86_400_000) });
      try {
        return new Date(time).toLocaleString();
      } catch {
        return '';
      }
    }
    // @AI-End Kr2Uu 20261209 Claude Code

    // @AI-Begin Ls7Vv 20261209 Claude Code
    /**
     * 把 ISO 时间格式化成记录表里的本地日期时间。
     * @param iso ISO 时间字符串。
     * @returns 本地日期时间；非法时返回空串。
     */
    function formatDateTime(iso) {
      const time = Date.parse(typeof iso === 'string' ? iso : '');
      if (!Number.isFinite(time)) return '';
      try {
        return new Date(time).toLocaleString();
      } catch {
        return '';
      }
    }
    // @AI-End Ls7Vv 20261209 Claude Code

    // @AI-Begin Bg5Dv 20261209 Claude Code
    /**
     * 规范化 Host 返回的一条待决申请。
     * @param item 原始条目。
     * @returns 干净条目；无 id 时返回 null。
     */
    function normalizePending(item) {
      if (item === null || typeof item !== 'object' || Array.isArray(item)) return null;
      const id = typeof item.id === 'string' ? item.id : '';
      if (id === '') return null;
      return {
        id,
        sessionId: typeof item.sessionId === 'string' ? item.sessionId : '',
        sessionTitle: typeof item.sessionTitle === 'string' ? item.sessionTitle : '',
        category: typeof item.category === 'string' ? item.category : '其他',
        title: typeof item.title === 'string' ? item.title : '',
        detail: typeof item.detail === 'string' ? item.detail : '',
        tool: typeof item.tool === 'string' ? item.tool : '',
        // @AI-Begin Tq7Mb 20261209 Claude Code
        // 保留归类来源；旧 Host 未返回该字段时按规则摘要展示。
        classifier: item.classifier === 'ai' ? 'ai' : 'rules',
        // @AI-End Tq7Mb 20261209 Claude Code
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : '',
      };
    }
    // @AI-End Bg5Dv 20261209 Claude Code

    // @AI-Begin Rw3Km 20261209 Claude Code
    /** 兜底序号：调用方没给 key 时生成唯一的渲染标识。 */
    let pendingReviewSeq = 0;

    /**
     * 本域的待决交互载体，等价于内建审批在 `SessionPendingInteractionMap` 里的
     * 声明合并：`uiSession.registerPendingInteraction` 按 `sessionId` 归并，
     * `answer` / `delegate` 只结算本地 promise。
     */
    // @AI-Begin Qm3Ty 20261209 Claude Code
    // DSH 侧栏的行状态只认 `approval` / `plan-review` / `question` 三种 kind
    // （`dsh-client-ui-workspace/src/client/tree.ts` 的 `visiblePendingKind`）。
    // 本插件的待决本质就是一次审批，因此 `kind` 复用 `approval`，才能拿到黄色
    // 警告点与「等待审批」文案；卡片本身由 `conversation.composer` 的
    // `instanceof PendingReview` 选中，不会和内建审批卡片冲突（内建用
    // `instanceof PendingApproval`）。
    // @AI-End Qm3Ty 20261209 Claude Code
    class PendingReview {
      /**
       * @param request Host 待决对象（已由 {@link normalizePending} 清洗）。
       * @param key 唯一渲染标识；为空时自动生成。
       * @param sessionId 归属会话 id。
       * @param more 同会话中排在本条之后的待决数量。
       */
      constructor(request, key, sessionId, more) {
        // @AI-Begin Wp8Hn 20261209 Claude Code
        this.kind = 'approval';
        // @AI-End Wp8Hn 20261209 Claude Code
        pendingReviewSeq += 1;
        this.key = typeof key === 'string' && key !== '' ? key : `dwr-${pendingReviewSeq}`;
        this.sessionId = sessionId;
        this.category = request.category;
        this.title = request.title;
        this.detail = request.detail;
        this.tool = request.tool;
        this.sessionTitle = request.sessionTitle;
        // @AI-Begin Ux5Nk 20261209 Claude Code
        this.classifier = request.classifier === 'ai' ? 'ai' : 'rules';
        // @AI-End Ux5Nk 20261209 Claude Code
        this.createdAt = request.createdAt;
        this.request = request;
        this.more = Number.isFinite(more) && more > 0 ? more : 0;
        this.settled = false;
        const completion = Promise.withResolvers();
        this.result = completion.promise;
        this.resolveResult = completion.resolve;
        this.rejectResult = completion.reject;
      }

      /** 是否仍可作答：本地尚未结算。 */
      get answerable() {
        return this.settled !== true;
      }

      /**
       * 本地结算一次选择；重复调用直接忽略。
       * @param choice 四选一结果（POST decision 成功后再调用）。
       * @returns 结算完成的 Promise。
       */
      answer(choice) {
        if (this.settled === true) return Promise.resolve();
        this.settled = true;
        this.resolveResult(choice);
        return Promise.resolve();
      }

      /**
       * 放弃本地展示：以拒绝结束 promise，不向 Host 发送任何决定。
       * @returns 无。
       */
      delegate() {
        if (this.settled === true) return;
        this.settled = true;
        const error = new Error('workspace-review: pending interaction delegated');
        error.name = 'DelegationError';
        this.rejectResult(error);
      }
    }
    // @AI-End Rw3Km 20261209 Claude Code

    // @AI-Begin Mt4Ww 20261209 Claude Code
    /**
     * 规范化 Host 返回的一条审核记录。
     * @param item 原始条目。
     * @returns 干净记录或 null。
     */
    function normalizeRecord(item) {
      if (item === null || typeof item !== 'object' || Array.isArray(item)) return null;
      return {
        id: typeof item.id === 'string' ? item.id : '',
        at: typeof item.at === 'string' ? item.at : '',
        sessionTitle: typeof item.sessionTitle === 'string' ? item.sessionTitle : '',
        category: typeof item.category === 'string' ? item.category : '其他',
        title: typeof item.title === 'string' ? item.title : '',
        detail: typeof item.detail === 'string' ? item.detail : '',
        decision: item.decision === 'allow' ? 'allow' : 'deny',
        source: item.source === 'auto' ? 'auto' : 'manual',
      };
    }
    // @AI-End Mt4Ww 20261209 Claude Code

    // @AI-Begin Ch9Ew 20261209 Claude Code
    /** 审核卡片与记录页共用的样式表；随各自界面一起挂载/卸载。 */
    const CSS_TEXT = [
      // @AI-Begin Hn5Qr 20261209 Claude Code
      '.dwr-composerRoot{display:flex;flex-direction:column;align-items:center;padding:8px calc(var(--dsh-composer-side-clearance) + 16px) 12px}',
      '.dwr-card{overflow:hidden;width:100%;max-width:var(--dsh-chat-content-width);border:1px solid var(--dsw-alias-state-warn-secondary);border-radius:var(--dsw-radius-xl);background:var(--dsw-specific-input-major);box-shadow:var(--dsw-shadow-lv2)}',
      '.dwr-strip{display:flex;align-items:center;gap:8px;padding:10px 16px;background:var(--dsw-alias-state-warn-tertiary);color:var(--dsw-alias-state-warn-primary);font-size:13px;line-height:18px}',
      '.dwr-cardBody{display:flex;flex-direction:column;gap:6px;box-sizing:border-box;max-height:var(--dsh-composer-text-max-height);overflow-y:auto;padding:12px 16px 0}',
      '.dwr-headline{color:var(--dsw-alias-label-primary);font-size:15px;font-weight:500;line-height:24px;overflow-wrap:anywhere}',
      // @AI-End Hn5Qr 20261209 Claude Code
      '.dwr-meta{color:var(--dsw-alias-label-tertiary);font-size:11.5px;line-height:17px;overflow-wrap:anywhere}',
      '.dwr-detail{margin:0;padding:11px 12px;border:.5px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:12.5px;line-height:19px;white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;overflow:auto}',
      // @AI-Begin Js8Lp 20261209 Claude Code
      '.dwr-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0;padding:14px 16px}',
      // @AI-End Js8Lp 20261209 Claude Code
      '.dwr-button{box-sizing:border-box;min-height:34px;padding:6px 12px;border:.5px solid var(--dsw-alias-border-l2);border-radius:9px;background:var(--dsw-alias-button-elevated-fill,transparent);color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;line-height:18px;cursor:pointer;overflow-wrap:anywhere}',
      '.dwr-button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,transparent)}',
      '.dwr-button:focus-visible{outline:1px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
      '.dwr-button:disabled{opacity:.55;cursor:not-allowed}',
      '.dwr-button.primary{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-inverse,var(--dsw-alias-bg-base,transparent))}',
      '.dwr-button.danger{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}',
      '.dwr-error{margin:0;padding:8px 10px;border:.5px solid var(--dsw-alias-state-error-primary);border-radius:8px;color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px;overflow-wrap:anywhere}',
      '.dwr-more{margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      '.dwr-note{margin:0;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px}',
      '.dwr-page{box-sizing:border-box;height:100%;overflow:hidden;color:var(--dsw-alias-label-primary)}',
      '.dwr-scroll{box-sizing:border-box;height:100%;overflow:auto;padding:26px 30px 36px}',
      '.dwr-head{display:flex;flex-direction:column;gap:6px;max-width:1100px}',
      '.dwr-title{margin:0;font-size:20px;line-height:28px;font-weight:600}',
      '.dwr-subtitle{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px}',
      '.dwr-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:18px 0 0;max-width:1100px}',
      '.dwr-count{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;margin-right:auto}',
      '.dwr-field{display:inline-flex;align-items:center;gap:6px;color:var(--dsw-alias-label-secondary);font-size:12px}',
      '.dwr-select{box-sizing:border-box;height:28px;padding:0 7px;border:.5px solid var(--dsw-alias-border-l2);border-radius:7px;background:var(--dsw-alias-bg-base,transparent);color:inherit;font:inherit;font-size:12px}',
      '.dwr-select:focus-visible{outline:1px solid var(--dsw-alias-brand-primary);outline-offset:0}',
      '.dwr-toolButton{box-sizing:border-box;height:28px;padding:0 11px;border:.5px solid var(--dsw-alias-border-l2);border-radius:7px;background:var(--dsw-alias-button-elevated-fill,transparent);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer}',
      '.dwr-toolButton:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,transparent)}',
      '.dwr-toolButton:disabled{opacity:.55;cursor:not-allowed}',
      '.dwr-toolButton.clear{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}',
      '.dwr-errorBanner,.dwr-noticeBanner{box-sizing:border-box;margin:12px 0 0;padding:9px 12px;border-radius:9px;font-size:12.5px;line-height:18px;overflow-wrap:anywhere;max-width:1100px}',
      '.dwr-errorBanner{border:.5px solid var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary);background:var(--dsw-alias-bg-layer-1)}',
      '.dwr-noticeBanner{border:.5px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-1)}',
      '.dwr-tableWrap{margin:14px 0 0;max-width:1100px;border:.5px solid var(--dsw-alias-border-l2);border-radius:11px;overflow:auto;background:var(--dsw-alias-bg-layer-1)}',
      '.dwr-table{width:100%;border-collapse:collapse;font-size:12.5px;line-height:18px}',
      '.dwr-table th{position:sticky;top:0;z-index:1;padding:9px 10px;text-align:left;font-weight:600;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);border-bottom:.5px solid var(--dsw-alias-border-l1);white-space:nowrap}',
      '.dwr-table td{padding:9px 10px;border-bottom:.5px solid var(--dsw-alias-border-l1);vertical-align:top}',
      '.dwr-table tr:last-child td{border-bottom:0}',
      '.dwr-table tr:hover td{background:var(--dsw-alias-interactive-bg-hover,transparent)}',
      '.dwr-time{white-space:nowrap;color:var(--dsw-alias-label-tertiary)}',
      '.dwr-category{white-space:nowrap}',
      '.dwr-recordTitle{max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dwr-recordDetail{max-width:300px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary)}',
      '.dwr-session{max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary)}',
      '.dwr-badge{display:inline-flex;align-items:center;padding:1px 7px;border-radius:999px;border:.5px solid currentColor;font-size:11px;line-height:16px;white-space:nowrap}',
      '.dwr-badge.allow{color:var(--dsw-alias-state-success-primary,currentColor)}',
      '.dwr-badge.deny{color:var(--dsw-alias-state-error-primary,currentColor)}',
      '.dwr-badge.src-manual{color:var(--dsw-alias-label-secondary,currentColor)}',
      '.dwr-badge.src-auto{color:var(--dsw-alias-brand-primary,currentColor)}',
      // @AI-Begin Vr3Gy 20261209 Claude Code
      '.dwr-badge.src-ai{color:var(--dsw-alias-brand-primary,currentColor)}',
      '.dwr-badge.src-rules{color:var(--dsw-alias-label-tertiary,currentColor)}',
      '.dwr-meta .dwr-badge{margin-left:6px}',
      // @AI-End Vr3Gy 20261209 Claude Code
      '.dwr-empty{margin:18px 0 0;padding:26px 12px;text-align:center;border:.5px dashed var(--dsw-alias-border-l2);border-radius:11px;color:var(--dsw-alias-label-tertiary);font-size:12.5px;max-width:1100px}',
      '.dwr-versionFoot{box-sizing:border-box;margin:22px 0 0;padding:10px 0 0;border-top:1px solid var(--dsw-alias-border-l2);max-width:1100px}',
      '.dwr-version{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;width:100%;min-width:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}',
      '.dwr-versionTitle{font-weight:600;color:var(--dsw-alias-label-primary);white-space:nowrap}',
      '.dwr-versionKv{display:inline-flex;align-items:baseline;gap:4px;color:var(--dsw-alias-label-tertiary);font-size:12px;font-variant-numeric:tabular-nums}',
      '.dwr-versionValue{color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}',
      '.dwr-versionState{min-width:0;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}',
      '.dwr-versionState[data-state="update"]{color:var(--dsw-alias-brand-primary)}',
      '.dwr-versionState[data-state="error"]{color:var(--dsw-alias-state-error-primary)}',
      '.dwr-versionMsg{min-width:0;overflow-wrap:anywhere}',
      '.dwr-versionMsg[data-tone="ok"]{color:var(--dsw-alias-brand-primary)}',
      '.dwr-versionMsg[data-tone="error"]{color:var(--dsw-alias-state-error-primary)}',
      '.dwr-versionSpacer{flex:1 1 auto}',
      '.dwr-versionBtn{display:inline-flex;align-items:center;justify-content:center;height:26px;padding:0 11px;border:1px solid var(--dsw-alias-brand-primary);border-radius:7px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-inverse,var(--dsw-alias-bg-base,transparent));font:inherit;font-size:12px;line-height:1;white-space:nowrap;cursor:pointer}',
      '.dwr-versionBtn:hover:not(:disabled){opacity:.88}',
      '.dwr-versionBtn:focus-visible{outline:1px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
      '.dwr-versionBtn:disabled{opacity:.55;cursor:not-allowed}',
      '@media (max-height:520px){.dwr-versionFoot{margin-top:14px;padding-top:6px}.dwr-version{gap:2px 8px;font-size:11px}.dwr-versionKv{font-size:11px}.dwr-versionBtn{height:22px;padding:0 8px}}',
      '@media (max-width:520px){.dwr-version{gap:4px 8px}.dwr-versionSpacer{display:none}.dwr-versionBtn{width:100%}}',
    ].join('\n');
    // @AI-End Ch9Ew 20261209 Claude Code

    // @AI-Begin Nu8Xx 20261209 Claude Code
    /**
     * 把插件样式表渲染成一个 React 元素，随界面卸载一起移除。
     * @returns `<style>` 元素。
     */
    function PluginStyles() {
      return h('style', { 'data-dsh-plugin-css': NS }, CSS_TEXT);
    }
    // @AI-End Nu8Xx 20261209 Claude Code

    // @AI-Begin Vt6Bn 20261209 Claude Code
    /**
     * 会话下方审核卡片的入口：chain slot 的 `select` 返回本域待决时接管输入区。
     * @param props chain props；`matched` 是 `select` 返回的 PendingReview。
     * @returns 卡片元素；未匹配本域时返回 null。
     */
    function ReviewComposerCard(props) {
      const matched = props !== null && props !== undefined ? props.matched : undefined;
      if (!(matched instanceof PendingReview)) return null;
      // 按请求 key 重挂载：换一个申请就清空上一张卡片的提交状态与错误。
      return h(ReviewCardFlow, { key: matched.key, matched, t: props.t });
    }
    // @AI-End Vt6Bn 20261209 Claude Code

    // @AI-Begin Wq2Cd 20261209 Claude Code
    /**
     * 一张审核卡片：先 POST decision，成功后再本地结算；失败恢复按钮并显示错误。
     * @param props `{ matched, t }`。
     * @returns 卡片元素。
     */
    function ReviewCardFlow(props) {
      const matched = props.matched;
      const t = translateOf(props);
      const translateRef = React.useRef(t);
      translateRef.current = t;
      const aliveRef = React.useRef(true);
      const waitingRef = React.useRef(false);
      const [state, setState] = React.useState({ answered: false, error: '' });
      const [nowMs, setNowMs] = React.useState(() => Date.now());

      React.useEffect(() => {
        aliveRef.current = true;
        const timer = setInterval(() => {
          setNowMs(Date.now());
        }, 30_000);
        return () => {
          aliveRef.current = false;
          clearInterval(timer);
        };
      }, []);

      const choose = (choice) => {
        if (waitingRef.current === true || matched.answerable !== true) return;
        waitingRef.current = true;
        setState({ answered: true, error: '' });
        requestJson(API.decision, { method: 'POST', body: { id: matched.request.id, choice } })
          .then(() => {
            // Host 已记录决定；本地结算后 uiSession 会把这枚待决撤下。
            matched.answer(choice);
          })
          .catch((error) => {
            if (aliveRef.current !== true || matched.answerable !== true) return;
            waitingRef.current = false;
            setState({ answered: false, error: describeError(translateRef.current, error) });
          });
      };

      const answered = state.answered === true;
      const heading = `${matched.category}：${matched.title}`;
      const meta = [matched.sessionTitle, matched.tool, relativeTime(t, matched.createdAt, nowMs)]
        .filter((part) => typeof part === 'string' && part.length > 0)
        .join(' · ');
      // @AI-Begin Wn9Zc 20261209 Claude Code
      // 卡片 meta 行追加来源徽标，让用户一眼分清 AI 分析还是规则摘要。
      const classifier = matched.classifier === 'ai' ? 'ai' : 'rules';
      const sourceLabel = t(classifier === 'ai' ? 'dialog.aiAnalyzed' : 'dialog.ruleSummary');
      // @AI-End Wn9Zc 20261209 Claude Code
      const action = (choice) => () => {
        choose(choice);
      };

      return h(React.Fragment, null,
        h(PluginStyles),
        h('div', { className: 'dwr-composerRoot', 'data-dsh-workspace-review-card': matched.request.id },
          h('div', {
            className: 'dwr-card',
            role: 'group',
            'aria-label': heading,
            'aria-busy': answered,
          },
          h('div', { className: 'dwr-strip' }, t('dialog.waiting')),
          h('div', { className: 'dwr-cardBody' },
            h('div', { className: 'dwr-headline' }, heading),
            // @AI-Begin Yc2Fh 20261209 Claude Code
            h('div', { className: 'dwr-meta' },
              meta === '' ? null : h('span', null, meta),
              h('span', { className: `dwr-badge src-${classifier}` }, sourceLabel)),
            // @AI-End Yc2Fh 20261209 Claude Code
            matched.detail === '' ? null : h('p', { className: 'dwr-detail' }, matched.detail),
            matched.more > 0 ? h('p', { className: 'dwr-more' }, t('dialog.more', { count: matched.more })) : null,
            state.error === '' ? null : h('p', { className: 'dwr-error', role: 'alert' }, state.error),
            h('p', { className: 'dwr-note' }, t('dialog.note'))),
          h('div', { className: 'dwr-actions' },
            h('button', {
              type: 'button',
              className: 'dwr-button primary',
              disabled: answered,
              onClick: action('once-allow'),
            }, t('dialog.onceAllow')),
            h('button', {
              type: 'button',
              className: 'dwr-button',
              disabled: answered,
              onClick: action('type-allow'),
            }, t('dialog.typeAllow')),
            h('button', {
              type: 'button',
              className: 'dwr-button',
              disabled: answered,
              onClick: action('once-deny'),
            }, t('dialog.onceDeny')),
            h('button', {
              type: 'button',
              className: 'dwr-button danger',
              disabled: answered,
              onClick: action('type-deny'),
            }, t('dialog.typeDeny'))))));
    }
    // @AI-End Wq2Cd 20261209 Claude Code

    /** 本插件在版本中心里的名称。 */
    const VERSION_PLUGIN_NAME = 'dsh-workspace-review';
    /** 版本中心（dsh-plugin-groups）提供的同源路由前缀。 */
    const VERSION_API_BASE = '/api/dsh-plugin-groups/versions';

    /** 取可用的 fetch 实现：浏览器优先 window.fetch，其余环境回退到全局 fetch。 */
    function versionFetcher() {
      if (typeof window !== 'undefined' && window !== null && typeof window.fetch === 'function') {
        return window.fetch.bind(window);
      }
      if (typeof fetch === 'function') return fetch.bind(globalThis);
      return null;
    }

    /**
     * 请求版本中心 JSON 路由。
     * @param suffix `/list` 或 `/upgrade`。
     * @param options `{ method, body }`。
     * @returns 解析后的响应体；HTTP 非 2xx 时抛出异常。
     */
    async function requestVersionJson(suffix, options) {
      const fetcher = versionFetcher();
      if (fetcher === null) throw new Error('fetch unavailable');
      const opts = isRecord(options) ? options : {};
      const method = typeof opts.method === 'string' ? opts.method : 'GET';
      const init = { method, credentials: 'same-origin', headers: { accept: 'application/json' } };
      if (opts.body !== undefined) {
        init.headers['content-type'] = 'application/json';
        init.body = JSON.stringify(opts.body);
      }
      const response = await fetcher(`${VERSION_API_BASE}${suffix}`, init);
      let payload = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
      if (!isRecord(response) || response.ok !== true) {
        const status = isRecord(response) && typeof response.status === 'number' ? response.status : 0;
        const detail = isRecord(payload) && typeof payload.message === 'string' && payload.message !== ''
          ? payload.message
          : `HTTP ${status}`;
        const failure = new Error(detail);
        failure.status = status;
        throw failure;
      }
      return payload;
    }

    /** 版本升级运行态：放在组件外，关闭面板再打开时升级中状态与结果不丢失。 */
    const versionUpgradeState = { phase: 'idle', message: '', version: '' };
    /** 订阅升级运行态变化的回调集合（同一时刻最多挂载一个版本卡片）。 */
    const versionUpgradeListeners = new Set();

    /** 更新升级运行态并通知已挂载的版本卡片。 */
    function publishVersionUpgrade(phase, message, version) {
      versionUpgradeState.phase = phase;
      versionUpgradeState.message = message;
      versionUpgradeState.version = version;
      versionUpgradeListeners.forEach((listener) => {
        try {
          listener(phase, message, version);
        } catch {
          // 单个监听器异常不应打断升级流程。
        }
      });
    }

    /**
     * 审核页底部信息区里的插件版本卡片：展示本插件版本，有新版本时可一键升级。
     * 检测与升级由 dsh-plugin-groups 的版本中心路由完成，路由不可用时降级提示。
     * @param props 插槽 props。
     * @returns 版本区元素。
     */
    function VersionCard(props) {
      const t = translateOf(props);
      const [state, setState] = React.useState({ phase: 'loading', item: null });
      const [reload, setReload] = React.useState(0);
      const [upgrade, setUpgrade] = React.useState(() => ({
        phase: versionUpgradeState.phase,
        message: versionUpgradeState.message,
      }));

      React.useEffect(() => {
        const listener = (phase, message, version) => {
          setUpgrade({ phase, message });
          if (phase !== 'done') return;
          // 成功升级后先把旧条目改为已是最新，刷新期间按钮既不可见也不会被重复点击。
          setState((previous) => {
            if (!isRecord(previous.item)) return previous;
            const nextItem = Object.assign({}, previous.item, { hasUpdate: false });
            if (version !== '') nextItem.local = version;
            return { phase: 'refreshing', item: nextItem };
          });
          setReload((value) => value + 1);
        };
        versionUpgradeListeners.add(listener);
        return () => {
          versionUpgradeListeners.delete(listener);
        };
      }, []);

      React.useEffect(() => {
        let alive = true;
        setState((previous) => ({
          phase: previous.item === null ? 'loading' : 'refreshing',
          item: previous.item,
        }));
        // 刷新失败保留上一份可用结果；只有首次探测失败才降级为未启用。
        const fallback = (previous) => (isRecord(previous.item)
          ? { phase: 'ready', item: previous.item }
          : { phase: 'missing', item: null });
        requestVersionJson('/list', { method: 'GET' })
          .then((data) => {
            if (!alive) return;
            if (!isRecord(data) || data.ok !== true) {
              setState(fallback);
              return;
            }
            const plugins = arrayOf(data, 'plugins');
            const found = plugins.find((plugin) => isRecord(plugin) && plugin.name === VERSION_PLUGIN_NAME);
            setState({ phase: 'ready', item: found === undefined ? null : found });
          })
          .catch(() => {
            // 路由不存在（404）或请求异常时首次降级为「版本中心未启用」。
            if (!alive) return;
            setState(fallback);
          });
        return () => {
          alive = false;
        };
      }, [reload]);

      /** 二次确认后调用版本中心升级本插件；完成后由监听器刷新版本列表。 */
      const doUpgrade = () => {
        if (versionUpgradeState.phase === 'upgrading' || state.phase === 'refreshing') return;
        if (typeof window !== 'undefined' && typeof window.confirm === 'function'
          && window.confirm(t('version.confirm')) !== true) {
          return;
        }
        publishVersionUpgrade('upgrading', '', '');
        requestVersionJson('/upgrade', { method: 'POST', body: { name: VERSION_PLUGIN_NAME } })
          .then((data) => {
            const ok = isRecord(data) && data.ok === true;
            const message = isRecord(data) && typeof data.message === 'string' ? data.message : '';
            const version = isRecord(data) && typeof data.version === 'string' ? data.version : '';
            publishVersionUpgrade(ok ? 'done' : 'failed', message, ok ? version : '');
          })
          .catch((error) => {
            publishVersionUpgrade('failed', messageOf(error), '');
          });
      };

      const upgrading = upgrade.phase === 'upgrading';
      const refreshing = state.phase === 'refreshing';
      const resultTone = upgrade.phase === 'failed' ? 'error' : 'ok';
      const resultText = upgrade.phase === 'done'
        ? t('version.done') + (upgrade.message !== '' ? ` · ${upgrade.message}` : '')
        : (upgrade.phase === 'failed'
          ? t('version.failed') + (upgrade.message !== '' ? ` · ${upgrade.message}` : '')
          : '');

      if (state.phase === 'missing') {
        return h('div', { className: 'dwr-version' },
          h('span', { className: 'dwr-versionTitle' }, t('version.title')),
          h('span', { className: 'dwr-versionState' }, t('version.centerMissing')),
          resultText !== ''
            ? h('span', { className: 'dwr-versionMsg', 'data-tone': resultTone, role: resultTone === 'error' ? 'alert' : 'status' }, resultText)
            : null);
      }
      if (state.phase === 'loading') {
        return h('div', { className: 'dwr-version' },
          h('span', { className: 'dwr-versionTitle' }, t('version.title')),
          h('span', { className: 'dwr-versionState' }, '…'));
      }

      const item = isRecord(state.item) ? state.item : null;
      const local = item !== null && typeof item.local === 'string' && item.local !== '' ? item.local : '—';
      const latest = item !== null && typeof item.latest === 'string' && item.latest !== '' ? item.latest : '—';
      const hasUpdate = item !== null && item.hasUpdate === true;
      const itemMessage = item !== null && typeof item.message === 'string' ? item.message : '';
      const failedCheck = item !== null && item.state === 'error';
      const checkDetail = failedCheck && itemMessage !== '' ? itemMessage : '';
      const noRelease = item === null || item.state === 'no-release' || latest === '—';
      const statusKind = failedCheck ? 'error' : (hasUpdate ? 'update' : (noRelease ? 'none' : 'ok'));
      const statusText = failedCheck
        ? t('version.checkFailed')
        : (hasUpdate ? t('version.hasUpdate') : (noRelease ? t('version.noRelease') : t('version.upToDate')));

      return h('div', { className: 'dwr-version' },
        h('span', { className: 'dwr-versionTitle' }, t('version.title')),
        h('span', { className: 'dwr-versionKv' },
          t('version.local'), ' ', h('span', { className: 'dwr-versionValue' }, local)),
        h('span', { className: 'dwr-versionKv' },
          t('version.latest'), ' ', h('span', { className: 'dwr-versionValue' }, latest)),
        h('span', { className: 'dwr-versionState', 'data-state': statusKind }, statusText),
        checkDetail !== ''
          ? h('span', { className: 'dwr-versionMsg', 'data-tone': 'error', role: 'alert' }, checkDetail)
          : null,
        resultText !== ''
          ? h('span', { className: 'dwr-versionMsg', 'data-tone': resultTone, role: resultTone === 'error' ? 'alert' : 'status' }, resultText)
          : null,
        h('span', { className: 'dwr-versionSpacer' }),
        hasUpdate
          ? h('button', {
            type: 'button',
            className: 'dwr-versionBtn',
            disabled: upgrading || refreshing,
            'aria-busy': upgrading ? 'true' : undefined,
            onClick: doUpgrade,
          }, upgrading ? t('version.upgrading') : t('version.upgrade'))
          : null);
    }

    // @AI-Begin Ej6Gy 20261209 Claude Code
    /**
     * 审核记录页：统计、结果/来源筛选、刷新、二次确认清空。
     * @param props 插槽 props；注册设置 locale 后由外壳传入 `t`。
     * @returns 页面元素。
     */
    function ReviewPage(props) {
      const t = translateOf(props);
      const translateRef = React.useRef(t);
      translateRef.current = t;
      const aliveRef = React.useRef(true);
      const [state, setState] = React.useState({
        phase: 'loading',
        items: [],
        total: 0,
        busy: false,
        confirmClear: false,
        error: '',
        notice: '',
      });
      const [filters, setFilters] = React.useState({ result: 'all', source: 'all' });

      const load = React.useCallback(async () => {
        setState((previous) => ({ ...previous, busy: true, error: '' }));
        try {
          const payload = await requestJson(`${API.records}?limit=500`);
          if (aliveRef.current !== true) return;
          const items = Array.isArray(payload.items)
            ? payload.items.map(normalizeRecord).filter((item) => item !== null)
            : [];
          const total = typeof payload.total === 'number' && Number.isFinite(payload.total) ? payload.total : items.length;
          setState((previous) => ({ ...previous, phase: 'ready', busy: false, items, total, error: '' }));
        } catch (error) {
          if (aliveRef.current !== true || isAbort(error)) return;
          setState((previous) => ({
            ...previous,
            phase: 'ready',
            busy: false,
            error: describeError(translateRef.current, error),
          }));
        }
      }, []);

      React.useEffect(() => {
        aliveRef.current = true;
        load();
        return () => {
          aliveRef.current = false;
        };
      }, [load]);

      const refresh = () => {
        setState((previous) => ({ ...previous, notice: '', confirmClear: false }));
        load();
      };

      const clear = async () => {
        if (state.busy === true) return;
        if (state.confirmClear !== true) {
          setState((previous) => ({ ...previous, confirmClear: true, notice: '', error: '' }));
          return;
        }
        setState((previous) => ({ ...previous, busy: true, error: '', notice: '' }));
        try {
          const payload = await requestJson(API.clearRecords, { method: 'POST', body: {} });
          if (aliveRef.current !== true) return;
          const removed = typeof payload.removed === 'number' && Number.isFinite(payload.removed) ? payload.removed : 0;
          setState((previous) => ({
            ...previous,
            busy: false,
            confirmClear: false,
            items: [],
            total: 0,
            notice: translateRef.current('page.cleared', { count: removed }),
          }));
        } catch (error) {
          if (aliveRef.current !== true || isAbort(error)) return;
          setState((previous) => ({
            ...previous,
            busy: false,
            error: describeError(translateRef.current, error),
          }));
        }
      };

      const shown = state.items.filter((record) => (
        (filters.result === 'all' || record.decision === filters.result)
        && (filters.source === 'all' || record.source === filters.source)
      ));

      const select = (key) => (event) => {
        const value = event.target.value;
        setFilters((previous) => ({ ...previous, [key]: value }));
        setState((previous) => ({ ...previous, confirmClear: false, notice: '' }));
      };

      return h('section', { className: 'dwr-page', 'aria-label': t('page.title'), 'data-dsh-panel': PANEL_ID },
        h(PluginStyles),
        h('div', { className: 'dwr-scroll' },
          h('header', { className: 'dwr-head' },
            h('h1', { className: 'dwr-title' }, t('page.title')),
            h('p', { className: 'dwr-subtitle' }, t('page.subtitle'))),
          state.error === '' ? null : h('p', { className: 'dwr-errorBanner', role: 'alert' }, state.error),
          state.notice === '' ? null : h('p', { className: 'dwr-noticeBanner', role: 'status' }, state.notice),
          h('div', { className: 'dwr-toolbar' },
            h('span', { className: 'dwr-count' }, t('page.count', { total: state.total, shown: shown.length })),
            h('label', { className: 'dwr-field' },
              h('span', null, t('filter.result')),
              h('select', { className: 'dwr-select', value: filters.result, disabled: state.busy, onChange: select('result') },
                h('option', { value: 'all' }, t('filter.all')),
                h('option', { value: 'allow' }, t('filter.allow')),
                h('option', { value: 'deny' }, t('filter.deny')))),
            h('label', { className: 'dwr-field' },
              h('span', null, t('filter.source')),
              h('select', { className: 'dwr-select', value: filters.source, disabled: state.busy, onChange: select('source') },
                h('option', { value: 'all' }, t('filter.all')),
                h('option', { value: 'manual' }, t('filter.manual')),
                h('option', { value: 'auto' }, t('filter.auto')))),
            h('button', {
              type: 'button',
              className: 'dwr-toolButton',
              disabled: state.busy,
              onClick: refresh,
            }, t('page.refresh')),
            h('button', {
              type: 'button',
              className: 'dwr-toolButton clear',
              disabled: state.busy,
              onClick: () => {
                clear();
              },
            }, state.confirmClear ? t('page.confirmClear') : t('page.clear'))),
          state.phase === 'loading'
            ? h('p', { className: 'dwr-empty' }, t('page.loading'))
            : state.items.length === 0
              ? h('p', { className: 'dwr-empty' }, t('page.empty'))
              : shown.length === 0
                ? h('p', { className: 'dwr-empty' }, t('page.emptyFiltered'))
                : h('div', { className: 'dwr-tableWrap' },
                  h('table', { className: 'dwr-table' },
                    h('thead', null,
                      h('tr', null,
                        h('th', null, t('col.time')),
                        h('th', null, t('col.category')),
                        h('th', null, t('col.title')),
                        h('th', null, t('col.detail')),
                        h('th', null, t('col.session')),
                        h('th', null, t('col.result')),
                        h('th', null, t('col.source')))),
                    h('tbody', null,
                      shown.map((record, index) => h('tr', { key: record.id === '' ? `row-${index}` : record.id },
                        h('td', { className: 'dwr-time' }, formatDateTime(record.at)),
                        h('td', { className: 'dwr-category' }, record.category),
                        h('td', { className: 'dwr-recordTitle', title: record.title }, record.title),
                        h('td', { className: 'dwr-recordDetail', title: record.detail }, record.detail === '' ? '—' : record.detail),
                        h('td', { className: 'dwr-session', title: record.sessionTitle }, record.sessionTitle === '' ? '—' : record.sessionTitle),
                        h('td', null, h('span', { className: `dwr-badge ${record.decision}` }, t(record.decision === 'allow' ? 'decision.allow' : 'decision.deny'))),
                        h('td', null, h('span', { className: `dwr-badge src-${record.source}` }, t(record.source === 'auto' ? 'source.auto' : 'source.manual'))))))))),
          h('div', { className: 'dwr-versionFoot' },
            h(VersionCard, { t })));
    }
    // @AI-End Ej6Gy 20261209 Claude Code

    // @AI-Begin Fk1Hz 20261209 Claude Code
    /**
     * 盾牌 + 问号图标（侧栏入口）；侧栏负责文字标签。
     * @param props 侧栏请求的图标边长。
     * @returns 内联 SVG。
     */
    function ShieldIcon({ size }) {
      const edge = typeof size === 'number' && Number.isFinite(size) ? size : 18;
      return h('svg', {
        width: edge,
        height: edge,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.3,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
      },
        h('path', { d: 'M8 1.9 13 3.6v4.3c0 2.8-2 4.8-5 6.2-3-1.4-5-3.4-5-6.2V3.6z' }),
        h('path', { d: 'M6.3 6.2a1.7 1.7 0 1 1 2.5 1.5c-.5.3-.8.6-.8 1.1v.3' }),
        h('circle', { cx: 8, cy: 11.2, r: 0.55, fill: 'currentColor', stroke: 'none' }));
    }
    // @AI-End Fk1Hz 20261209 Claude Code

    // @AI-Begin Gl4Ia 20261209 Claude Code
    /**
     * 挂载插件界面：词典、会话下方审核卡片、`main` 页面与侧栏入口（`order: 46`）。
     * @param ctx Client 根上下文。
     * @returns 无。
     */
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'workspace-review: dictionaries');
      boundTranslate = typeof ctx.locale.bind === 'function' ? ctx.locale.bind(NS) : null;
      // @AI-Begin Rf4Yt 20261209 Claude Code
      // 会话下方的审核卡片：chain slot 只在 pendingInteraction 是本域待决时接管输入区。
      ctx.slots.inject('conversation.composer', () => ctx.slots.register({
        name: 'conversation.composer',
        priority: 60,
        select: ({ pendingInteraction }) => (
          pendingInteraction instanceof PendingReview ? pendingInteraction : null
        ),
        locale: NS,
      }, ReviewComposerCard));
      // @AI-End Rf4Yt 20261209 Claude Code
      ctx.slots.inject('main', () => ctx.slots.register(
        { name: 'main', key: PANEL_ID, locale: NS },
        ReviewPage,
      ));
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
        {
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: PANEL_ORDER,
          locale: NS,
          label: () => fallbackTranslate('panel.label'),
        },
        ShieldIcon,
      ));
      // @AI-Begin Tb9Wm 20261209 Claude Code
      // 轮询 Host 的待决申请并发布到 uiSession：卡片按会话显示在输入区上方。
      ctx.inject(['uiSession', 'sessions', 'remote'], (scope) => {
        const registerPending = scope.uiSession.registerPendingInteraction(() => 100);
        scope.effect(() => {
          const seen = new Set();
          const published = new Map();
          let disposed = false;
          const tick = async () => {
            if (disposed || (typeof document !== 'undefined' && document.hidden === true)) return;
            let payload;
            try {
              payload = await requestJson(API.pending);
            } catch {
              return;
            }
            if (disposed) return;
            const bySession = new Map();
            for (const raw of (Array.isArray(payload.pending) ? payload.pending : [])) {
              const item = normalizePending(raw);
              if (item === null) continue;
              const list = bySession.get(item.sessionId) ?? [];
              list.push(item);
              bySession.set(item.sessionId, list);
            }
            const liveKeys = new Set();
            for (const [sessionId, list] of bySession) {
              // 每个会话只展示最早一条，其余条数在卡片底部注明。
              const current = list[0];
              const key = `dwr-${sessionId}-${current.id}`;
              liveKeys.add(key);
              if (seen.has(key)) continue;
              seen.add(key);
              const pending = new PendingReview(current, key, sessionId, list.length - 1);
              const remove = registerPending(pending, async () => {
                // 会话销毁或插件卸载：只撤下本地展示，不代替用户向 Host 提交决定。
                pending.delegate();
              });
              published.set(key, pending);
              pending.result.then(() => {
                published.delete(key);
                remove();
              }, () => {
                published.delete(key);
                remove();
              });
            }
            // Host 不再列出（别处已答、超时自动拒绝等）：本地撤下，避免留下过期卡片。
            for (const [key, pending] of [...published]) {
              if (liveKeys.has(key)) continue;
              published.delete(key);
              seen.delete(key);
              pending.delegate();
            }
            for (const key of [...seen]) {
              if (liveKeys.has(key)) continue;
              seen.delete(key);
            }
          };
          tick();
          const timer = setInterval(tick, 1200);
          return () => {
            disposed = true;
            clearInterval(timer);
          };
        }, 'workspace-review: pending watcher');
      });
      // @AI-End Tb9Wm 20261209 Claude Code
    }
    // @AI-End Gl4Ia 20261209 Claude Code

    return { inject: ['slots', 'locale'], apply };
  },
});