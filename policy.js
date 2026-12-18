/**
 * dsh-workspace-review 策略层。
 *
 * 纯函数、零依赖、可被 test/ 直接 import。职责：判断一次工具调用是否落在
 * 「工作区审核」范围内，并给出规则初判类别。只审核工作区外的**写 / 删除 /
 * 命令执行 / 远程主机 / 数据库 / 外部服务 / 代码执行**；工作区内的任何操作、
 * 工作区外的只读操作一律放行。
 *
 * 路径规范化、shell 写标记、opaque 判定、通配符匹配等工具函数沿用
 * dsh-auto-approve/policy.js（保留其 @AI-* 标记），本文件只新增审核所需的
 * 分类逻辑，不做任何 IO。
 */

// @AI-Begin Wr3K9 20261209 Claude Code
/** 「工作区审核」模式的权限预设名（必须与 cordis.patch.yml 中 permission.presets 的键一致）。 */
export const PRESET_ID = 'workspace-review';

/** AI 与规则共用的封闭类别集合，顺序即默认展示顺序。 */
export const CATEGORIES = Object.freeze([
  '文件写入',
  '文件删除',
  '命令执行',
  '远程主机',
  '数据库',
  '外部服务',
  '代码执行',
  '其他',
]);

/** 默认视为工作区外的工具（支持 `*` 通配）；更具体的类别在 classifyCall 里先行判定。 */
export const DEFAULT_EXTERNAL_TOOLS = Object.freeze(['ssh*', 'db_*', 'database*', 'mcp__*']);

/** 上表中按「只读」放行的默认子集；未命中的外部工具一律需要审核。 */
export const DEFAULT_EXTERNAL_READ_TOOLS = Object.freeze([
  'db_query',
  'db_list_connections',
  'db_list_tables',
  'ssh_read_file',
  'ssh_list_*',
  'ssh_test_connection',
  'mcp__*__list_*',
  'mcp__*__query_*',
  'mcp__*__get_*',
  'mcp__*__read_*',
  'mcp__*__search_*',
]);

/** 命令型工具：命令字符串由本插件自行解析。 */
export const SHELL_TOOLS = Object.freeze(['bash', 'pwsh', 'ops_bash', 'shell', 'command', 'run_command']);

/** 进程内代码执行工具（支持 `*` 通配）：内容不可解析，一律审核。 */
export const CODE_TOOL_PATTERNS = Object.freeze([
  'run_code',
  'run_python',
  'run_js',
  'run_javascript',
  'run_script',
  'execute_code',
  'code_exec',
  'code_interpreter',
  'python_exec',
  'node_exec',
]);

/** 文件写入/修改工具 → 参数里的路径字段。 */
export const FS_WRITE_TOOL_FIELDS = Object.freeze({
  write: { files: ['file_path', 'path'] },
  edit: { files: ['file_path', 'path'] },
  multi_edit: { files: ['file_path', 'path'] },
  str_replace_editor: { files: ['path'] },
  notebook_edit: { files: ['path'] },
  create_file: { files: ['file_path', 'path'] },
  move: { files: ['source', 'destination', 'from', 'to', 'path'] },
  rename: { files: ['source', 'destination', 'from', 'to', 'path'] },
});

/** 文件删除工具 → 参数里的路径字段；类别固定为「文件删除」。 */
export const FS_DELETE_TOOL_FIELDS = Object.freeze({
  delete: { files: ['file_path', 'path'] },
  delete_file: { files: ['file_path', 'path'] },
  remove_file: { files: ['file_path', 'path'] },
  remove_directory: { files: ['file_path', 'path'] },
  rm_file: { files: ['file_path', 'path'] },
  trash: { files: ['file_path', 'path'] },
});
// @AI-End Wr3K9 20261209 Claude Code

// @AI-Begin cD7m2 20261111 DSH
/**
 * 无法安全解析的 shell 构造。命中即视为「内容不可判定」：该调用每次都询问、
 * 且不写入授权记忆（避免一次授权覆盖任意后续命令）。
 */
const UNSAFE_COMMAND_MARKERS = [
  '$env:',
  '${',
  '%SystemRoot%',
  '%windir%',
  '%USERPROFILE%',
  '%APPDATA%',
  '%LOCALAPPDATA%',
  '%ProgramFiles%',
  '%ProgramData%',
  '%TEMP%',
  '%TMP%',
  '~',
  '`',
  'Start-Process',
  'Invoke-Expression',
  'cmd /c',
  'cmd.exe',
  'wsl',
  'bash -c',
  'bash -lc',
  'bash -l ',
  'sh -c',
  'sh -lc',
  'zsh -c',
  'dash -c',
  'sudo ',
  // @AI-Begin wQ2nH 20261111 DSH
  // -EncodedCommand / -enc 把命令体完全藏在 base64 里，解析规则看不到任何路径，
  // 必须按「不可解析」处理，否则等于零确认放行。
  '-encodedcommand',
  '--encodedcommand',
  '-enc ',
  // @AI-End wQ2nH 20261111 DSH
  'New-PSDrive',
  'Set-ExecutionPolicy',
  'reg add',
  'reg delete',
  'schtasks',
  'netsh',
  'takeown',
  'icacls',
  'robocopy',
  'xcopy',
  'diskpart',
  'bcdedit',
  '\\\\?\\',
];

/** 命令里出现即认为可能产生写效果的标记；无标记时按「读」处理。 */
const COMMAND_WRITE_MARKERS = [
  '>',
  '>>',
  'Set-Content',
  'Add-Content',
  'Out-File',
  'New-Item',
  'Remove-Item',
  'Move-Item',
  'Copy-Item',
  'Rename-Item',
  'Clear-Content',
  'Set-ItemProperty',
  'New-ItemProperty',
  'Remove-ItemProperty',
  'mkdir',
  'md ',
  'rmdir',
  'New-Item -ItemType Directory',
  'touch ',
  'rm ',
  'mv ',
  'cp ',
  'tee ',
  'sed -i',
  'chmod',
  'chown',
  'truncate',
  'dd ',
  'npm install -g',
  'pip install',
  'git clean',
  'git checkout --',
  'git reset --hard',
  // @AI-Begin tM7xE 20261111 DSH
  // .NET / PowerShell 直写 API：不写标记就会被记成「读」，随后读授权会放行写。
  'WriteAllText',
  'WriteAllLines',
  'WriteAllBytes',
  'AppendAllText',
  'AppendAllLines',
  'OpenWrite',
  'StreamWriter',
  'Tee-Object',
  'Out-File',
  'ConvertTo-Json -OutFile',
  // @AI-Begin zL8mC 20261111 DSH
  // 其它语言/工具的直写形态：漏掉就会被记成「读」，随后读授权会放行写。
  'writefilesync',
  'appendfilesync',
  'writefile',
  'unlink',
  'rmsync',
  'renamesync',
  'mkdirsync',
  'copyfilesync',
  'createwritestream',
  'shutil.',
  'os.remove',
  'os.rename',
  'curl -o',
  'curl --output',
  'wget -o',
  // @AI-End zL8mC 20261111 DSH
  // @AI-End tM7xE 20261111 DSH
];
// @AI-End cD7m2 20261111 DSH

// @AI-Begin rN7yB 20261111 DSH
/** 追加的写形态正则（大小写不敏感）：路径后紧跟写模式，如 `open(p,'w')` / `,"a"` / `,'x'`。 */
const WRITE_PATTERNS = [/,\s*['"][wax]/];

/**
 * 追加的高危形态正则（大小写不敏感）：base64 与动态执行这类解析规则看不到
 * 实参、却会真正执行内容的形态，必须按「不可解析」每次都问。
 */
const OPAQUE_PATTERNS = [
  /(?:^|[\\/\s"'])powershell(?:\.exe)?["']?\s[^\n]*-e\s/i,
  /(?:^|[\\/\s"'])pwsh(?:\.exe)?["']?\s[^\n]*-e\s/i,
  /frombase64string/i,
  /-commandfrombase64/i,
];

/**
 * 只在「没有任何可见外部路径」时才用的动态执行形态：内容不可见，按每次都问处理。
 * 若命令里同时有可见路径，则优先按路径维度把关（见 classifyCall 的 shell 分支）。
 */
const DYNAMIC_EXECUTION_PATTERNS = [
  /\biex\b/i,
  /invoke-expression/i,
  /downloadstring/i,
  /frombase64string/i,
  /convert::frombase64/i,
];
// @AI-End rN7yB 20261111 DSH

// @AI-Begin eF5p1 20261111 DSH
/** 判断一个值是否为普通对象记录。 */
function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** 路径分隔符。 */
function separator(platform) {
  return platform === 'win32' ? '\\' : '/';
}

/**
 * 纯 JS 路径规范化：统一分隔符、消解 `.`/`..`、去掉多余尾分隔符；
 * win32 下统一小写（比较用，不用于展示）。
 */
export function normalizePath(input, platform = process.platform) {
  if (typeof input !== 'string') return '';
  let text = input.trim();
  if (text.length === 0) return '';
  const win = platform === 'win32';
  if (win) text = text.replace(/\//g, '\\');
  // @AI-Begin yH6cN 20261111 DSH
  // win32 的根有三类：驱动器（C:\）、UNC 共享（\\srv\share）、posix 的 /。
  let root = '';
  if (win) {
    const unc = /^\\\\[^\\]+\\[^\\]+/.exec(text);
    const drive = /^[A-Za-z]:\\?/.exec(text);
    if (unc !== null) root = unc[0];
    else if (drive !== null) root = drive[0];
  } else if (text.startsWith('/')) {
    root = '/';
  }
  // @AI-End yH6cN 20261111 DSH
  const body = text.slice(root.length);
  const parts = [];
  for (const segment of body.split(win ? '\\' : '/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (parts.length > 0) parts.pop();
      continue;
    }
    parts.push(segment);
  }
  const sepChar = separator(platform);
  const needsSeparator = parts.length > 0 && root !== '' && !root.endsWith(sepChar) && !(win && root.length === 2 && root.endsWith(':'));
  let out = root + (needsSeparator ? sepChar : '') + parts.join(sepChar);
  if (win) {
    if (/^[A-Za-z]:$/.test(out)) out += '\\';
    out = out.toLowerCase();
  } else if (out === '') {
    out = text.startsWith('/') ? '/' : '';
  }
  return out;
}

/** 取父目录；根目录返回自身。 */
export function dirOf(input, platform = process.platform) {
  const text = normalizePath(input, platform);
  if (text === '') return '';
  const sep = separator(platform);
  if (platform === 'win32' && /^[a-z]:\\$/.test(text)) return text;
  // @AI-Begin xR6tK 20261111 DSH
  // UNC 共享根（\\srv\share）本身即根，不能再剥到 \\srv。
  if (platform === 'win32' && /^\\\\[^\\]+\\[^\\]+$/.test(text)) return text;
  // @AI-End xR6tK 20261111 DSH
  if (text === '/') return text;
  const index = text.lastIndexOf(sep);
  if (index < 0) return text;
  const head = text.slice(0, index);
  if (platform === 'win32') return /^[a-z]:$/.test(head) ? `${head}\\` : head === '' ? text : head;
  return head === '' ? '/' : head;
}

/** child 是否等于 parent 或位于 parent 之下（按路径分段比较，非字符串前缀）。 */
export function containsPath(parent, child, platform = process.platform) {
  const p = normalizePath(parent, platform);
  const c = normalizePath(child, platform);
  if (p === '' || c === '') return false;
  if (p === c) return true;
  const sep = separator(platform);
  const base = p.endsWith(sep) ? p : p + sep;
  return c.startsWith(base);
}

/** 名字是否命中任一 `*` 通配模式（大小写不敏感）。 */
export function matchesAnyPattern(name, patterns) {
  if (typeof name !== 'string' || !Array.isArray(patterns)) return false;
  const haystack = name.toLowerCase();
  for (const pattern of patterns) {
    if (typeof pattern !== 'string' || pattern.length === 0) continue;
    const escaped = pattern
      .toLowerCase()
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*');
    if (new RegExp(`^${escaped}$`).test(haystack)) return true;
  }
  return false;
}

/** 内置系统级目录：由环境变量推导，缺失项自动跳过。 */
export function builtinSystemDirectories(env = process.env, platform = process.platform) {
  const list = [];
  const push = (value) => {
    if (typeof value !== 'string' || value.trim().length === 0) return;
    const normalized = normalizePath(value, platform);
    if (normalized.length > 0 && !list.includes(normalized)) list.push(normalized);
  };
  if (platform === 'win32') {
    push(env.SystemRoot ?? 'C:\\Windows');
    push(env.windir ?? 'C:\\Windows');
    push(env.ProgramFiles ?? 'C:\\Program Files');
    push(env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)');
    push(env.ProgramW6432);
    push(env.ProgramData ?? 'C:\\ProgramData');
  } else {
    for (const dir of ['/etc', '/usr', '/bin', '/sbin', '/lib', '/lib64', '/boot', '/System', '/Library', '/Applications']) {
      push(dir);
    }
  }
  return list;
}

/** 目标（或它的目录）是否落在任一系统级目录内。 */
export function isSystemPath(target, systemDirectories, platform = process.platform) {
  if (!Array.isArray(systemDirectories)) return false;
  return systemDirectories.some((dir) => containsPath(dir, target, platform));
}

/** 是否文件系统根目录（`X:\`、`/`、UNC 共享根）——粒度过粗，永不记忆。 */
export function isFilesystemRoot(target, platform = process.platform) {
  const text = normalizePath(target, platform);
  if (text === '') return false;
  if (platform === 'win32') return /^[a-z]:\\$/.test(text) || /^\\\\[^\\]+\\[^\\]+$/.test(text);
  return text === '/';
}
// @AI-End eF5p1 20261111 DSH

// @AI-Begin gH8q4 20261111 DSH
/** 去掉包裹在路径外的引号与常见尾随标点。 */
function stripWrapper(token) {
  let text = token;
  while (text.length > 0 && (text.startsWith('"') || text.startsWith("'") || text.startsWith('('))) {
    text = text.slice(1);
  }
  while (
    text.length > 0 &&
    (text.endsWith('"') || text.endsWith("'") || text.endsWith(')') || text.endsWith(',') || text.endsWith(';'))
  ) {
    text = text.slice(0, -1);
  }
  return text;
}

/** 把相对路径按 cwd 解析成绝对路径；已是绝对路径则原样规范化。 */
function resolveAgainst(cwd, token, platform) {
  const cleaned = stripWrapper(token);
  if (cleaned.length === 0) return '';
  if (platform === 'win32') {
    if (/^[A-Za-z]:[\\/]/.test(cleaned) || cleaned.startsWith('\\\\')) return normalizePath(cleaned, platform);
  } else if (cleaned.startsWith('/')) {
    return normalizePath(cleaned, platform);
  }
  const sep = separator(platform);
  const base = normalizePath(cwd, platform);
  if (base === '') return normalizePath(cleaned, platform);
  return normalizePath(base.endsWith(sep) ? base + cleaned : base + sep + cleaned, platform);
}

/** 命令是否带有写效果标记（大小写不敏感）。 */
export function commandMayWrite(command) {
  if (typeof command !== 'string') return false;
  const haystack = command.toLowerCase();
  if (COMMAND_WRITE_MARKERS.some((marker) => haystack.includes(marker.toLowerCase()))) return true;
  // @AI-Begin vD5kQ 20261111 DSH
  // `open(path,'w')` / `,'a'` / `,"x"` 这类「路径后跟写模式」的第三方写法。
  return WRITE_PATTERNS.some((pattern) => pattern.test(command));
  // @AI-End vD5kQ 20261111 DSH
}

/**
 * 不可解析标记匹配（大小写不敏感）。形如 `sh -c`、`bash -lc`、`cmd /c`、`reg add`
 * 这类命令式标记要求词首边界，否则 `pwsh -Command` 会因含子串 `sh -c` 被误判。
 */
function opaqueMarkerMatches(haystack, marker) {
  const needle = marker.toLowerCase();
  const needsBoundary = /^[a-z][a-z0-9-]* /.test(needle);
  let from = 0;
  for (;;) {
    const index = haystack.indexOf(needle, from);
    if (index < 0) return false;
    if (!needsBoundary) return true;
    const before = index === 0 ? '' : haystack[index - 1];
    if (before === '' || !/[a-z0-9_-]/.test(before)) return true;
    from = index + 1;
  }
}

/** 命令是否含有无法安全解析的构造（大小写不敏感）。 */
export function commandIsOpaque(command) {
  if (typeof command !== 'string') return false;
  const haystack = command.toLowerCase();
  if (UNSAFE_COMMAND_MARKERS.some((marker) => opaqueMarkerMatches(haystack, marker))) return true;
  return OPAQUE_PATTERNS.some((pattern) => pattern.test(command));
}

/** token 是否含 `..` 路径段（`.\..\x`、`sub\..\..`、`..` 都算；`a..b`/`...` 不算）。 */
function hasParentSegment(token) {
  return token.replace(/\\/g, '/').split('/').some((segment) => segment === '..');
}

/**
 * 从一段命令（或路径字段拼接文本）里抽出候选文件系统路径。
 * `paths` 是文件目标（取其父目录作为授权键），`dirs` 是目录目标
 * （含 glob 模式截断到通配符之前的前缀，以及以 `..` 结尾的相对目录）。
 * @returns {{ paths: string[], dirs: string[], opaque: boolean }} 均为绝对规范化路径，已去重。
 */
/** 是否绝对路径（win32 的驱动器/UNC，posix 的 `/`）。 */
function isAbsolutePath(value, platform) {
  if (typeof value !== 'string' || value.length === 0) return false;
  if (platform === 'win32') return /^[A-Za-z]:[\\/]/.test(value) || value.startsWith('\\\\');
  return value.startsWith('/');
}

/** 扫出一段文本里的绝对路径候选（win32：驱动器 + UNC；posix：`/…`）。 */
function scanAbsolutePaths(text, platform) {
  const out = [];
  if (platform === 'win32') {
    // 盘符要求左侧不是字母数字：否则 `http://x` 里的 `p:/` 会被当成盘符（伪键 p:\）。
    for (const match of text.matchAll(/(?:^|[^A-Za-z0-9])([A-Za-z]:[\\/][^\s"'|;&<>()]*)/g)) out.push(match[1]);
    for (const match of text.matchAll(/\\\\[^\s"'|;&<>()]+/g)) out.push(match[0]);
  } else {
    for (const match of text.matchAll(/(?:^|[\s"'=:(,;|&])(\/[^\s"'|;&<>()]*)/g)) out.push(match[1]);
  }
  return out;
}

export function extractPaths(text, cwd = '', platform = process.platform) {
  const found = new Map();
  if (typeof text !== 'string' || text.trim().length === 0) {
    return { paths: [], dirs: [], opaque: false };
  }
  const opaque = commandIsOpaque(text);
  const add = (value, isDir) => {
    const cleaned = stripWrapper(value);
    if (cleaned.length > 0) found.set(cleaned, isDir);
  };
  // @AI-Begin qJ3vD 20261111 DSH
  // 引号里的整段内容按一个 token 处理（否则含空格的路径会被空白截断）。
  // 但引号内也可能是「命令 + 路径」（`pwsh -Command "Remove-Item D:\x\a.txt"`），
  // 因此整段与段内路径两种候选都要收，否则段内路径会完全不可见（零确认放行）。
  const quoted = [];
  for (const match of text.matchAll(/(["'])([^"'\n]+)\1/g)) {
    const value = match[2];
    quoted.push(value);
    // 整段就是一条路径时只收整段（保持键精确）；整段是「命令 + 路径」时再扫段内路径。
    if (isAbsolutePath(value, platform) || hasParentSegment(value)) add(value, /[\\/]$/.test(value));
    else for (const inner of scanAbsolutePaths(value, platform)) add(inner, false);
  }
  const bare = text.replace(/(["'])([^"'\n]+)\1/g, ' ');
  // @AI-End qJ3vD 20261111 DSH
  for (const candidate of scanAbsolutePaths(bare, platform)) add(candidate, false);
  // 相对 `..`：不要求在词边界（`.\..\x`、`sub\..\..\x` 都要抓），按 token 逐段判定。
  for (const token of [...bare.split(/\s+/), ...quoted]) {
    const cleaned = stripWrapper(token);
    if (cleaned.length === 0 || !hasParentSegment(cleaned)) continue;
    const trailingSeparator = /[\\/]$/.test(cleaned);
    const endsWithParent = /(^|[\\/])\.\.$/.test(cleaned);
    add(cleaned, trailingSeparator || endsWithParent);
  }
  const paths = [];
  const dirs = [];
  for (const [raw, wasDir] of found) {
    // glob 模式（`**/*.ts`）里 `*`/`?` 之后不是真实路径：截断并把前缀当目录。
    const cut = raw.search(/[*?]/);
    const isDir = wasDir || cut >= 0;
    const resolved = resolveAgainst(cwd, cut < 0 ? raw : raw.slice(0, cut), platform);
    if (resolved.length === 0) continue;
    if (isDir) {
      if (!dirs.includes(resolved)) dirs.push(resolved);
    } else if (!paths.includes(resolved)) {
      paths.push(resolved);
    }
  }
  return { paths, dirs, opaque };
}
// @AI-End gH8q4 20261111 DSH

// @AI-Begin Yk4Np 20261209 Claude Code
/**
 * 判断一段命令是否含「动态执行」形态（内容不可见，如 iex / 下载后执行 / base64）。
 * @param command 命令字符串。
 * @returns 命中返回 true。
 */
export function commandIsDynamic(command) {
  if (typeof command !== 'string') return false;
  return DYNAMIC_EXECUTION_PATTERNS.some((pattern) => pattern.test(command));
}
// @AI-End Yk4Np 20261209 Claude Code

// @AI-Begin Bc4De 20261209 Claude Code
/**
 * 取工具参数对象，兼容 `exec.args` 与 `exec.arguments` 两种宿主字段。
 * @param exec 工具执行描述。
 * @returns 参数普通对象（缺失时返回空对象）。
 */
export function argumentsOf(exec) {
  if (isRecord(exec?.args)) return exec.args;
  if (isRecord(exec?.arguments)) return exec.arguments;
  return {};
}
// @AI-End Bc4De 20261209 Claude Code

// @AI-Begin De6Fg 20261209 Claude Code
/**
 * 解析一次调用的原始目标集合。shell 命令自行抽路径；文件工具按字段取路径。
 * @param exec 工具执行描述（name/args）。
 * @param context `{ workspaceRoot, platform, externalTools }`。
 * @returns {{
 *   kind: 'shell'|'fs'|'none', tool: string, args: object, cwd: string,
 *   command: string, paths: string[], dirs: string[], opaque: boolean, isDelete: boolean,
 * }} 绝对规范化路径已去重。
 */
export function rawTargets(exec, context = {}) {
  const platform = context.platform ?? process.platform;
  const tool = typeof exec?.name === 'string' ? exec.name : '';
  const args = argumentsOf(exec);
  const workspaceRoot = normalizePath(context.workspaceRoot ?? '', platform);
  const shellCwd = args.workdir ?? args.cwd ?? args.current_directory;
  const cwd =
    typeof shellCwd === 'string' && shellCwd.trim().length > 0
      ? resolveAgainst(workspaceRoot, shellCwd, platform)
      : workspaceRoot;

  if (SHELL_TOOLS.includes(tool)) {
    const command =
      typeof args.command === 'string'
        ? args.command
        : typeof args.cmd === 'string'
          ? args.cmd
          : typeof args.script === 'string'
            ? args.script
            : '';
    const extracted = extractPaths(command, cwd, platform);
    return {
      kind: 'shell',
      tool,
      args,
      cwd,
      command,
      paths: extracted.paths,
      dirs: extracted.dirs,
      opaque: extracted.opaque,
      isDelete: false,
    };
  }

  // 用 hasOwn 避免工具名恰好是 __proto__ / toString 时命中原型链。
  const isDelete = Object.hasOwn(FS_DELETE_TOOL_FIELDS, tool);
  const writeSpec = Object.hasOwn(FS_WRITE_TOOL_FIELDS, tool) ? FS_WRITE_TOOL_FIELDS[tool] : undefined;
  const spec = isDelete ? FS_DELETE_TOOL_FIELDS[tool] : writeSpec;
  if (spec !== undefined) {
    // fs 工具的路径字段本身就是一条完整路径（可含空格），不做 shell 式分词。
    const paths = [];
    const dirs = [];
    const push = (target, list) => {
      if (typeof target !== 'string' || target.trim().length === 0) return;
      const resolved = resolveAgainst(cwd, target.trim(), platform);
      if (resolved.length > 0 && !list.includes(resolved)) list.push(resolved);
    };
    for (const field of spec.files ?? []) push(args[field], paths);
    for (const field of spec.dirs ?? []) push(args[field], dirs);
    return { kind: 'fs', tool, args, cwd, command: '', paths, dirs, opaque: false, isDelete };
  }

  return { kind: 'none', tool, args, cwd, command: '', paths: [], dirs: [], opaque: false, isDelete: false };
}
// @AI-End De6Fg 20261209 Claude Code

// @AI-Begin Zr6Tb 20261209 Claude Code
/**
 * 判断外部工具（ssh / db / mcp / 自定义模式）命中的封闭类别。
 * @param tool 工具名。
 * @param externalTools 自定义外部工具模式。
 * @returns 类别名或 null（未命中任何外部工具模式）。
 */
function externalCategoryOf(tool, externalTools) {
  if (matchesAnyPattern(tool, ['ssh*'])) return '远程主机';
  if (matchesAnyPattern(tool, ['db_*', 'database*'])) return '数据库';
  if (matchesAnyPattern(tool, ['mcp__*'])) return '外部服务';
  if (matchesAnyPattern(tool, externalTools)) return '外部服务';
  return null;
}
// @AI-End Zr6Tb 20261209 Claude Code

// @AI-Begin Hi8Jk 20261209 Claude Code
/**
 * 收集落在工作区外的目标路径。
 * @param paths 文件目标。
 * @param dirs 目录目标。
 * @param workspaceRoot 工作区根目录（已规范化）。
 * @param platform 平台。
 * @param resolvePath 可选的真实路径解析器（穿透 junction/symlink）。
 * @returns 去重后的工作区外路径列表。
 */
function outsideTargets(paths, dirs, workspaceRoot, platform, resolvePath) {
  const outside = [];
  for (const raw of [...paths, ...dirs]) {
    let resolved;
    try {
      resolved = resolvePath(raw);
    } catch {
      // 单个路径解析失败不影响其它目标
      continue;
    }
    if (typeof resolved !== 'string' || resolved.length === 0) continue;
    if (containsPath(workspaceRoot, resolved, platform)) continue;
    if (!outside.includes(resolved)) outside.push(resolved);
  }
  return outside;
}
// @AI-End Hi8Jk 20261209 Claude Code

// @AI-Begin Io2Ln 20261209 Claude Code
/**
 * 把一次工具调用分类成「放行」或「需要审核」。
 *
 * 判定顺序（先具体后笼统）：只读外部工具 → 代码执行 → ssh → 数据库 → mcp →
 * 自定义外部工具 → shell → 文件写/删。工作区内的操作与工作区外的纯读操作放行。
 *
 * @param exec 工具执行描述（name/args 或 name/arguments）。
 * @param context {{
 *   workspaceRoot: string,
 *   externalTools?: string[],
 *   externalReadTools?: string[],
 *   platform?: string,
 *   resolvePath?: (path: string) => string,
 * }}
 * @returns {{
 *   review: false,
 *   reason: string,
 *   tool: string,
 *   kind: string,
 * } | {
 *   review: true,
 *   category: string,
 *   tool: string,
 *   kind: string,
 *   targets: string[],
 *   command: string,
 * }} 需要审核时 category 一定在 {@link CATEGORIES} 内。
 */
export function classifyCall(exec, context = {}) {
  const platform = context.platform ?? process.platform;
  const resolvePath = typeof context.resolvePath === 'function' ? context.resolvePath : (path) => normalizePath(path, platform);
  const workspaceRoot = normalizePath(context.workspaceRoot ?? '', platform);
  const externalTools = Array.isArray(context.externalTools) ? context.externalTools : DEFAULT_EXTERNAL_TOOLS;
  const externalReadTools = Array.isArray(context.externalReadTools) ? context.externalReadTools : DEFAULT_EXTERNAL_READ_TOOLS;
  const targets = rawTargets(exec, { ...context, workspaceRoot });
  const tool = targets.tool;

  // 工作区外的只读工具（ssh_read_file / db_query / mcp__*__list_* 等）明确放行。
  if (matchesAnyPattern(tool, externalReadTools)) {
    return { review: false, reason: 'read-only-external', tool, kind: targets.kind };
  }

  // 进程内代码执行：内容不可解析，一律审核。
  if (matchesAnyPattern(tool, CODE_TOOL_PATTERNS)) {
    return { review: true, category: '代码执行', tool, kind: targets.kind, targets: [], command: '' };
  }

  const externalCategory = externalCategoryOf(tool, externalTools);
  if (externalCategory !== null) {
    return { review: true, category: externalCategory, tool, kind: targets.kind, targets: [], command: '' };
  }

  if (targets.kind === 'shell') {
    if (targets.command.trim().length === 0) {
      return { review: false, reason: 'empty-command', tool, kind: targets.kind };
    }
    // 无法安全解析的命令：不知道它会不会写工作区外，按审核处理。
    if (targets.opaque) {
      return { review: true, category: '命令执行', tool, kind: targets.kind, targets: [], command: targets.command };
    }
    const dirs = [...targets.dirs];
    // shell 的 cwd 本身在工作区外时，把它也算作外部目标。
    if (targets.cwd.length > 0 && !containsPath(workspaceRoot, targets.cwd, platform) && !dirs.includes(targets.cwd)) {
      dirs.push(targets.cwd);
    }
    const outside = outsideTargets(targets.paths, dirs, workspaceRoot, platform, resolvePath);
    if (outside.length > 0) {
      // 工作区外的纯读命令（type / cat / ls …）放行。
      if (!commandMayWrite(targets.command) && !commandIsDynamic(targets.command)) {
        return { review: false, reason: 'read-only-shell', tool, kind: targets.kind };
      }
      return { review: true, category: '命令执行', tool, kind: targets.kind, targets: outside, command: targets.command };
    }
    // 没有任何可解析路径：只有明显会写或动态执行时才审核，避免把 `git status` 这类误伤。
    if (targets.paths.length === 0 && targets.dirs.length === 0 && (commandMayWrite(targets.command) || commandIsDynamic(targets.command))) {
      return { review: true, category: '命令执行', tool, kind: targets.kind, targets: [], command: targets.command };
    }
    return { review: false, reason: 'inside-workspace', tool, kind: targets.kind };
  }

  if (targets.kind === 'fs') {
    if (targets.paths.length === 0 && targets.dirs.length === 0) {
      return { review: false, reason: 'no-path', tool, kind: targets.kind };
    }
    const outside = outsideTargets(targets.paths, targets.dirs, workspaceRoot, platform, resolvePath);
    if (outside.length === 0) return { review: false, reason: 'inside-workspace', tool, kind: targets.kind };
    const category = targets.isDelete ? '文件删除' : '文件写入';
    return { review: true, category, tool, kind: targets.kind, targets: outside, command: '' };
  }

  return { review: false, reason: 'not-gated-tool', tool, kind: targets.kind };
}
// @AI-End Io2Ln 20261209 Claude Code