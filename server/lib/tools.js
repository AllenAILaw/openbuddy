import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { store, taskWorkspace } from './store.js';
import { authorize } from './permissions.js';
import { backupFile, moveToTrash, detectSensitive, vaultStoreLiteral, audit } from './security.js';
import { normalizePath, isInside } from './rules.js';
import { createApproval } from './approvals.js';
import { createDocumentByFormat } from './docs.js';
import { uid } from './defaults.js';
import { emitLocal } from './events.js';

export const TOOL_DEFS = [
  { type: 'function', function: { name: 'read_file', description: '读取文本文件的内容，返回带行号的文本。相对路径基于当前工作区。', parameters: { type: 'object', properties: { path: { type: 'string', description: '文件路径' }, start_line: { type: 'integer', description: '起始行（从 1 开始，可选）' }, end_line: { type: 'integer', description: '结束行（可选）' }, max_chars: { type: 'integer', description: '最多返回字符数，默认 24000' } }, required: ['path'] } } },
  { type: 'function', function: { name: 'list_directory', description: '列出目录内容。默认列出当前工作区。', parameters: { type: 'object', properties: { path: { type: 'string', description: '目录路径，默认工作区' }, depth: { type: 'integer', description: '递归深度，默认 1，最多 3' } }, required: [] } } },
  { type: 'function', function: { name: 'search_files', description: '在工作区搜索文件名或文本内容（不区分大小写）。', parameters: { type: 'object', properties: { query: { type: 'string', description: '搜索关键词' }, path: { type: 'string', description: '搜索根目录，默认工作区' }, max_results: { type: 'integer', description: '最多结果数，默认 30' } }, required: ['query'] } } },
  { type: 'function', function: { name: 'write_file', description: '新建或覆盖写入文本文件。写入已有文件前会自动备份。', parameters: { type: 'object', properties: { path: { type: 'string', description: '文件路径（建议使用相对路径，相对于工作区）' }, content: { type: 'string', description: '完整文件内容' } }, required: ['path', 'content'] } } },
  { type: 'function', function: { name: 'edit_file', description: '局部修改已有文本文件：把 old_text 替换为 new_text。', parameters: { type: 'object', properties: { path: { type: 'string' }, old_text: { type: 'string' }, new_text: { type: 'string' }, replace_all: { type: 'boolean', description: '是否替换全部出现，默认只替换第一处' } }, required: ['path', 'old_text', 'new_text'] } } },
  { type: 'function', function: { name: 'delete_path', description: '删除文件或目录（受删除保护时移入废纸篓）。支持 glob 通配符批量操作。', parameters: { type: 'object', properties: { path: { type: 'string', description: '路径或 glob 通配符（如 tmp/*.log）' } }, required: ['path'] } } },
  { type: 'function', function: { name: 'run_command', description: '在工作区中执行 shell 命令（zsh），返回退出码与标准输出/错误。', parameters: { type: 'object', properties: { command: { type: 'string' }, cwd: { type: 'string' }, timeout_ms: { type: 'integer', description: '超时毫秒，默认 60000，最大 300000' } }, required: ['command'] } } },
  { type: 'function', function: { name: 'create_document', description: '生成可交付的文档文件：docx（Word）、pptx（演示文稿）、xlsx（Excel）、md/txt/html/csv/json。content 用 Markdown：`# 标题`、`## 小节`、`- 要点`；pptx 中每个 `# 页标题` 表示一页；xlsx 使用 Markdown 表格。', parameters: { type: 'object', properties: { format: { type: 'string', enum: ['docx', 'pptx', 'xlsx', 'md', 'txt', 'html', 'csv', 'json'] }, path: { type: 'string', description: '输出路径，可省略扩展名' }, title: { type: 'string', description: '文档标题' }, content: { type: 'string', description: '文档内容（Markdown）' } }, required: ['format', 'path', 'title', 'content'] } } },
  { type: 'function', function: { name: 'fetch_url', description: '抓取一个 HTTP/HTTPS 网页并返回可读文本（最多 20000 字符）。', parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] } } },
  { type: 'function', function: { name: 'web_search', description: '联网搜索，返回标题、链接和摘要列表。', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } } },
  { type: 'function', function: { name: 'browser_open', description: '在 OpenBuddy 右侧浏览器面板中打开一个网页，便于用户查看预览。', parameters: { type: 'object', properties: { url: { type: 'string' }, title: { type: 'string' } }, required: ['url'] } } },
  { type: 'function', function: { name: 'save_to_library', description: '将一篇内容保存到 OpenBuddy 资料库。', parameters: { type: 'object', properties: { title: { type: 'string' }, content: { type: 'string', description: 'Markdown 内容' }, tags: { type: 'array', items: { type: 'string' } } }, required: ['title', 'content'] } } },
  { type: 'function', function: { name: 'spawn_agent', description: '智能体团队模式专属：把一个独立子任务委派给子智能体，返回它的结果。', parameters: { type: 'object', properties: { task: { type: 'string', description: '清晰、独立的子任务说明' }, role: { type: 'string', description: '子智能体角色，如 研究员/工程师/审校' } }, required: ['task'] } } },
];

const TEXT_EXT = new Set(['.md', '.markdown', '.txt', '.json', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.css', '.scss', '.html', '.htm', '.xml', '.yml', '.yaml', '.toml', '.py', '.sh', '.zsh', '.java', '.go', '.rs', '.c', '.h', '.cpp', '.sql', '.csv', '.tsv', '.log', '.env', '.gitignore', '.vue', '.svelte', '.php', '.rb']);

export function fileKind(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.docx' || ext === '.doc') return 'docx';
  if (ext === '.pptx' || ext === '.ppt') return 'pptx';
  if (ext === '.xlsx' || ext === '.xls' || ext === '.csv') return 'xlsx';
  if (ext === '.md' || ext === '.markdown') return 'markdown';
  if (ext === '.html' || ext === '.htm') return 'html';
  if (ext === '.pdf') return 'pdf';
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp'].includes(ext)) return 'image';
  if (['.mp4', '.webm', '.mov', '.mp3', '.wav', '.m4a'].includes(ext)) return 'media';
  if (['.zip', '.tar', '.gz', '.7z'].includes(ext)) return 'archive';
  if (['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.py', '.go', '.rs', '.java', '.c', '.cpp', '.sh', '.css', '.json', '.yml', '.yaml', '.xml', '.sql', '.php', '.vue', '.svelte', '.rb'].includes(ext)) return 'code';
  return 'file';
}

export function resolveToolPath(task, p, settings) {
  const ws = taskWorkspace(task, settings);
  return normalizePath(p || '.', ws);
}

export function artifactRecord(filePath, change, source, settings) {
  return {
    id: uid('art'),
    path: path.resolve(filePath),
    name: path.basename(filePath),
    kind: fileKind(filePath),
    change,
    source,
    size: fs.existsSync(filePath) ? fs.statSync(filePath).size : 0,
    createdAt: new Date().toISOString(),
  };
}

/** 输出检测：工具结果返回给模型前检测敏感数据，命中则请求用户允许。 */
async function sensitiveOutputGuard(task, toolName, target, output, settings) {
  if (!settings.security.data?.sensitiveProtect) return { allow: true, output };
  const hits = detectSensitive(output, settings);
  if (!hits.length) return { allow: true, output };
  const taskId = task?.id;
  const decision = await createApproval({
    taskId, kind: 'sensitive',
    title: '是否允许模型访问敏感凭证？',
    target: target || toolName,
    detail: `工具「${toolName}」的输出中检测到${hits[0].name}（${hits[0].value.slice(0, 3)}******）。允许后该内容会进入模型上下文；选择「允许加密访问」会加密保存敏感内容。`,
    rule: '安全中心 · 敏感保护（输出检测）',
    sensitive: true,
    hints: '以上授权仅限本次会话，后续会话若想不再确认，可开启完全访问',
    options: [
      { value: 'once', label: '允许' },
      { value: 'encrypt', label: '允许并加密保护' },
      { value: 'deny', label: '禁止', danger: true },
    ],
    task,
  });
  if (decision === 'deny' || decision === 'timeout') {
    audit({ taskId, category: '敏感保护', action: '输出检测', target: target || toolName, result: '拦截', detail: `用户禁止模型访问${hits[0].name}`, rule: '敏感保护 · 输出检测' });
    return { allow: false, output: `输出检测：用户禁止模型访问检测到的${hits[0].name}。` };
  }
  if (decision === 'encrypt') for (const h of hits) vaultStoreLiteral(h.value);
  return { allow: true, output, encrypted: decision === 'encrypt' };
}

function truncate(s, max = 20000) {
  s = String(s ?? '');
  if (s.length <= max) return s;
  return s.slice(0, max) + `\n…（内容已截断，原始长度 ${s.length} 字符）`;
}

function htmlToText(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ').trim();
}

function listDirRecursive(dir, depth, maxDepth, out, settings, restricted, limit = 300) {
  if (out.length >= limit) return;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { out.push({ name: `（无法读取：${e.code || e.message}）`, type: 'error' }); return; }
  entries.sort((a, b) => (b.isDirectory() ? 1 : 0) - (a.isDirectory() ? 1 : 0) || a.name.localeCompare(b.name));
  for (const ent of entries) {
    if (out.length >= limit) return;
    if (['node_modules', '.git'].includes(ent.name)) continue;
    if (restricted && ['.codebuddy', '.openbuddy'].includes(ent.name)) continue;
    const full = path.join(dir, ent.name);
    let stat; try { stat = fs.statSync(full); } catch { continue; }
    out.push({ name: ent.name, path: full, type: ent.isDirectory() ? 'dir' : 'file', size: stat.size, depth });
    if (ent.isDirectory() && depth < maxDepth) listDirRecursive(full, depth + 1, maxDepth, out, settings, restricted, limit);
  }
}

function globToRegexLocal(glob) {
  const re = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '§').replace(/\*/g, '[^/]*').replace(/\?/g, '.').replace(/§/g, '.*');
  return new RegExp(`^${re}$`);
}

export async function executeTool(name, args, ctx) {
  const { task, signal, spawnAgent } = ctx;
  const settings = store.settings();
  const restricted = !!task?.restricted;
  const ws = taskWorkspace(task, settings);
  const auth = async (kind, action, target, content = '', detail = '') => authorize({ task, toolName: name, kind, action, target, content, detail });

  try {
    if (name === 'read_file') {
      const target = resolveToolPath(task, args.path, settings);
      const a = await auth('file', 'read', target);
      if (!a.allowed) return { ok: false, output: `读取被拒绝：${a.reason}` };
      if (!fs.existsSync(target)) return { ok: false, output: `文件不存在：${target}` };
      const st = fs.statSync(target);
      if (st.isDirectory()) return { ok: false, output: `${target} 是目录，请使用 list_directory。` };
      if (st.size > 5 * 1024 * 1024) return { ok: false, output: '文件超过 5MB，无法直接读取。请使用 run_command 处理或读取部分内容。' };
      const ext = path.extname(target).toLowerCase();
      if (!TEXT_EXT.has(ext) && st.size > 0) {
        const buf = fs.readFileSync(target);
        if (buf.includes(0)) return { ok: false, output: `这是二进制文件（${fileKind(target)}），无法作为文本读取。文件大小 ${st.size} 字节。` };
      }
      let text = fs.readFileSync(target, 'utf8');
      const lines = text.split('\n');
      const start = Math.max(1, Number(args.start_line) || 1);
      const end = Math.min(lines.length, Number(args.end_line) || lines.length);
      let selected = lines.slice(start - 1, end).map((l, i) => `${start + i}: ${l}`).join('\n');
      const maxChars = Math.min(60000, Number(args.max_chars) || 24000);
      let truncated = false;
      if (selected.length > maxChars) { selected = selected.slice(0, maxChars) + '\n…（已截断）'; truncated = true; }
      const guard = await sensitiveOutputGuard(task, name, target, selected, settings);
      if (!guard.allow) return { ok: false, output: guard.output };
      return { ok: true, output: `文件：${target}（${lines.length} 行，显示第 ${start}-${end} 行${truncated ? '，已截断' : ''}）\n${selected}` };
    }

    if (name === 'list_directory') {
      const target = resolveToolPath(task, args.path || '.', settings);
      const a = await auth('file', 'read', target);
      if (!a.allowed) return { ok: false, output: `访问目录被拒绝：${a.reason}` };
      if (!fs.existsSync(target)) return { ok: false, output: `目录不存在：${target}` };
      const out = [];
      const depth = Math.min(3, Math.max(1, Number(args.depth) || 1));
      listDirRecursive(target, 1, depth, out, settings, restricted);
      const lines = out.map((e) => `${e.type === 'dir' ? '📁' : '📄'} ${e.type === 'dir' ? e.name + '/' : e.name}${e.type === 'file' ? ` (${e.size} B)` : ''}`).join('\n');
      return { ok: true, output: `目录：${target}\n${lines || '（空目录）'}` };
    }

    if (name === 'search_files') {
      const target = resolveToolPath(task, args.path || '.', settings);
      const a = await auth('file', 'read', target);
      if (!a.allowed) return { ok: false, output: `搜索被拒绝：${a.reason}` };
      const q = String(args.query || '').toLowerCase();
      if (!q) return { ok: false, output: '缺少搜索关键词。' };
      const maxResults = Math.min(80, Number(args.max_results) || 30);
      const results = [];
      let scanned = 0;
      const walk = (dir, depth) => {
        if (results.length >= maxResults || depth > 5 || scanned > 400) return;
        let entries = [];
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
        for (const ent of entries) {
          if (results.length >= maxResults || scanned > 400) return;
          if (['node_modules', '.git', 'dist', 'build', '.next', '.venv', '__pycache__'].includes(ent.name)) continue;
          if (restricted && ['.codebuddy', '.openbuddy'].includes(ent.name)) continue;
          const full = path.join(dir, ent.name);
          if (ent.isDirectory()) { if (ent.name.toLowerCase().includes(q)) results.push({ file: full + '/', line: 0, text: '目录名匹配' }); walk(full, depth + 1); }
          else {
            scanned++;
            if (ent.name.toLowerCase().includes(q)) results.push({ file: full, line: 0, text: '文件名匹配' });
            const ext = path.extname(ent.name).toLowerCase();
            if (TEXT_EXT.has(ext)) {
              try {
                const st = fs.statSync(full);
                if (st.size > 512 * 1024) continue;
                const lines = fs.readFileSync(full, 'utf8').split('\n');
                for (let i = 0; i < lines.length; i++) {
                  if (lines[i].toLowerCase().includes(q)) { results.push({ file: full, line: i + 1, text: lines[i].trim().slice(0, 200) }); if (results.length >= maxResults) break; }
                }
              } catch {}
            }
          }
        }
      };
      if (fs.existsSync(target) && fs.statSync(target).isFile()) {
        const lines = fs.readFileSync(target, 'utf8').split('\n');
        lines.forEach((l, i) => { if (l.toLowerCase().includes(q) && results.length < maxResults) results.push({ file: target, line: i + 1, text: l.trim().slice(0, 200) }); });
      } else walk(target, 0);
      if (!results.length) return { ok: true, output: `未找到与「${args.query}」匹配的文件名或内容（搜索范围：${target}）。` };
      const guard = await sensitiveOutputGuard(task, name, target, results.map((r) => `${r.file}${r.line ? ':' + r.line : ''} ${r.text}`).join('\n'), settings);
      if (!guard.allow) return { ok: false, output: guard.output };
      return { ok: true, output: `找到 ${results.length} 处匹配：\n` + results.map((r) => `${r.file}${r.line ? ':' + r.line : ''}\n  ${r.text}`).join('\n') };
    }

    if (name === 'write_file') {
      if (typeof args.content !== 'string') return { ok: false, output: '缺少 content。' };
      const target = resolveToolPath(task, args.path, settings);
      const a = await auth('file', 'write', target, args.content);
      if (!a.allowed) return { ok: false, output: `写入被拒绝：${a.reason}` };
      const existed = fs.existsSync(target);
      if (existed && fs.statSync(target).isDirectory()) return { ok: false, output: `${target} 是目录，不能写入文件。` };
      if (existed) backupFile(task?.id, target);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, args.content, 'utf8');
      const art = artifactRecord(target, existed ? 'modified' : 'created', name, settings);
      return { ok: true, output: `${existed ? '已更新' : '已创建'}文件：${target}（${Buffer.byteLength(args.content)} 字节）${a.encrypted ? '，敏感内容已加密保护' : ''}`, artifacts: [art] };
    }

    if (name === 'edit_file') {
      const target = resolveToolPath(task, args.path, settings);
      if (!fs.existsSync(target)) return { ok: false, output: `文件不存在：${target}` };
      const oldText = String(args.old_text ?? ''); const newText = String(args.new_text ?? '');
      if (!oldText) return { ok: false, output: 'old_text 不能为空。' };
      const a = await auth('file', 'write', target, newText + '\n' + oldText);
      if (!a.allowed) return { ok: false, output: `编辑被拒绝：${a.reason}` };
      let current = fs.readFileSync(target, 'utf8');
      if (!current.includes(oldText)) return { ok: false, output: `未在 ${target} 中找到要替换的文本。请先 read_file 确认精确内容（注意空格与缩进）。` };
      backupFile(task?.id, target);
      const count = args.replace_all ? current.split(oldText).join(newText) : current.replace(oldText, newText);
      fs.writeFileSync(target, count, 'utf8');
      const art = artifactRecord(target, 'modified', name, settings);
      return { ok: true, output: `已修改文件：${target}`, artifacts: [art] };
    }

    if (name === 'delete_path') {
      const raw = String(args.path || '');
      if (!raw) return { ok: false, output: '缺少 path。' };
      const target = resolveToolPath(task, raw, settings);
      let targets = [];
      if (/[*?]/.test(raw)) {
        const dir = path.dirname(target);
        const re = globToRegexLocal(path.basename(target));
        try { targets = fs.readdirSync(dir).filter((n) => re.test(n)).map((n) => path.join(dir, n)); } catch {}
        if (!targets.length) return { ok: false, output: `没有匹配到可删除的文件：${target}` };
      } else {
        if (!fs.existsSync(target)) return { ok: false, output: `路径不存在：${target}` };
        targets = [target];
      }
      const bulk = targets.length >= (settings.security.bulkDeleteThreshold || 50);
      const a = await auth('file', 'delete', target, '', `共 ${targets.length} 个对象${bulk ? `（达到批量删除审批阈值 ${settings.security.bulkDeleteThreshold}）` : ''}。${settings.security.deleteProtect ? '删除的内容将移入 OpenBuddy 废纸篓。' : ''}`);
      if (!a.allowed) return { ok: false, output: `删除被拒绝：${a.reason}` };
      const removed = [];
      for (const t of targets) {
        try {
          if (settings.security.deleteProtect) {
            const dest = moveToTrash(t);
            removed.push(`${t} → 已移入废纸篓`);
          } else {
            fs.rmSync(t, { recursive: true, force: true });
            removed.push(`${t} → 已删除`);
          }
        } catch (e) { removed.push(`${t} → 失败：${e.message}`); }
      }
      return { ok: true, output: removed.join('\n') };
    }

    if (name === 'run_command') {
      const command = String(args.command || '').trim();
      if (!command) return { ok: false, output: '缺少 command。' };
      const cwd = resolveToolPath(task, args.cwd || '.', settings);
      const a = await auth('command', 'execute', command, '', `工作目录：${cwd}`);
      if (!a.allowed) return { ok: false, output: `命令执行被拒绝：${a.reason}` };
      if (!fs.existsSync(cwd)) return { ok: false, output: `工作目录不存在：${cwd}` };
      const timeout = Math.min(300000, Math.max(1000, Number(args.timeout_ms) || 60000));
      const res = await new Promise((resolve) => {
        exec(command, { cwd, timeout, maxBuffer: 4 * 1024 * 1024, env: { ...process.env, TERM: 'dumb' }, killSignal: 'SIGTERM', shell: '/bin/zsh' }, (err, stdout, stderr) => {
          resolve({ code: err?.code ?? 0, killed: !!err?.killed, stdout: stdout || '', stderr: stderr || '', signal: err?.signal || null });
        });
      });
      let output = `退出码：${res.code}${res.killed ? '（超时被终止）' : ''}\n`;
      if (res.stdout) output += `stdout:\n${res.stdout}\n`;
      if (res.stderr) output += `stderr:\n${res.stderr}`;
      if (!res.stdout && !res.stderr) output += '（无输出）';
      const guard = await sensitiveOutputGuard(task, name, cwd, output, settings);
      if (!guard.allow) return { ok: false, output: guard.output };
      return { ok: res.code === 0, output: truncate(output, 24000) };
    }

    if (name === 'create_document') {
      const format = String(args.format || 'md').toLowerCase();
      const allowed = ['docx', 'pptx', 'xlsx', 'md', 'txt', 'html', 'csv', 'json'];
      if (!allowed.includes(format)) return { ok: false, output: `不支持的格式：${format}。支持：${allowed.join(', ')}` };
      const ext = format === 'md' ? '.md' : `.${format}`;
      let rawPath = String(args.path || `文档-${Date.now()}${ext}`);
      if (!path.extname(rawPath)) rawPath += ext;
      const target = resolveToolPath(task, rawPath, settings);
      const a = await auth('file', 'write', target, String(args.content || '').slice(0, 8000), `格式：${format}；标题：${args.title || ''}`);
      if (!a.allowed) return { ok: false, output: `生成文档被拒绝：${a.reason}` };
      const existed = fs.existsSync(target);
      if (existed) backupFile(task?.id, target);
      await createDocumentByFormat(format, { title: args.title || path.basename(target, path.extname(target)), content: args.content || '', outPath: target });
      const art = artifactRecord(target, existed ? 'modified' : 'created', name, settings);
      return { ok: true, output: `已生成 ${format} 文档：${target}（${fs.statSync(target).size} 字节）`, artifacts: [art] };
    }

    if (name === 'fetch_url') {
      let url;
      try { url = new URL(String(args.url)); } catch { return { ok: false, output: 'URL 格式不正确。' }; }
      if (!['http:', 'https:'].includes(url.protocol)) return { ok: false, output: '仅支持 http/https 网址。' };
      const a = await auth('network', 'network', url.toString());
      if (!a.allowed) return { ok: false, output: `访问网络被拒绝：${a.reason}` };
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 30000);
      const onAbort = () => ctrl.abort();
      signal?.addEventListener?.('abort', onAbort);
      try {
        const resp = await fetch(url, { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': 'OpenBuddy/1.0 (local AI workspace)', Accept: 'text/html,application/json,text/plain,*/*' } });
        const ct = resp.headers.get('content-type') || '';
        const body = await resp.text();
        let text = body;
        if (ct.includes('html')) text = htmlToText(body);
        text = truncate(text, 20000);
        const guard = await sensitiveOutputGuard(task, name, url.toString(), text, settings);
        if (!guard.allow) return { ok: false, output: guard.output };
        return { ok: resp.ok, output: `URL：${url}\n状态：${resp.status}  Content-Type：${ct}\n\n${text || '（无文本内容）'}` };
      } catch (e) {
        return { ok: false, output: `抓取失败：${e.name === 'AbortError' ? '请求超时（30s）' : e.message}` };
      } finally { clearTimeout(timer); signal?.removeEventListener?.('abort', onAbort); }
    }

    if (name === 'web_search') {
      const query = String(args.query || '').trim();
      if (!query) return { ok: false, output: '缺少搜索关键词。' };
      const searchUrl = 'https://html.duckduckgo.com/html/';
      const a = await auth('network', 'network', searchUrl, '', `搜索关键词：${query}`);
      if (!a.allowed) return { ok: false, output: `联网搜索被拒绝：${a.reason}` };
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 25000);
      try {
        const resp = await fetch(searchUrl, {
          method: 'POST', signal: ctrl.signal,
          headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Content-Type': 'application/x-www-form-urlencoded' },
          body: `q=${encodeURIComponent(query)}&kl=cn-zh`,
        });
        const html = await resp.text();
        const results = [];
        const blocks = html.split(/<div[^>]+class="[^"]*result__body[^"]*"/i).slice(1);
        for (const b of blocks) {
          const titleM = b.match(/result__a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
          const snipM = b.match(/result__snippet[^>]*>([\s\S]*?)<\/a>/i);
          if (!titleM) continue;
          let link = titleM[1];
          try { const u = new URL(link, 'https://duckduckgo.com'); const uddg = u.searchParams.get('uddg'); if (uddg) link = decodeURIComponent(uddg); } catch {}
          let title = titleM[2].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim();
          let snippet = snipM ? snipM[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim() : '';
          if (title) results.push({ title, url: link, snippet });
          if (results.length >= 8) break;
        }
        if (!results.length) {
          // 备用：解析 Bing 搜索结果
          const bing = await fetch(`https://www.bing.com/search?q=${encodeURIComponent(query)}&setlang=zh-CN`, { signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124 Safari/537.36' } });
          const bh = await bing.text();
          for (const m of bh.matchAll(/<li class="b_algo"[\s\S]*?<h2><a href="([^"]+)"[^>]*>([\s\S]*?)<\/a><\/h2>[\s\S]*?(?:<p[^>]*>([\s\S]*?)<\/p>)?/g)) {
            results.push({ title: m[2].replace(/<[^>]+>/g, '').trim(), url: m[1], snippet: (m[3] || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() });
            if (results.length >= 8) break;
          }
        }
        if (!results.length) return { ok: false, output: `没有获取到搜索结果（搜索服务可能暂时不可用或网络受限）。关键词：${query}` };
        let text = results.map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}\n   ${r.snippet}`).join('\n');
        const guard = await sensitiveOutputGuard(task, name, searchUrl, text, settings);
        if (!guard.allow) return { ok: false, output: guard.output };
        return { ok: true, output: `搜索「${query}」的结果：\n${truncate(text, 12000)}` };
      } catch (e) {
        return { ok: false, output: `联网搜索失败：${e.name === 'AbortError' ? '请求超时' : e.message}。可稍后重试或让用户提供资料。` };
      } finally { clearTimeout(timer); }
    }

    if (name === 'browser_open') {
      const url = new URL(String(args.url));
      if (!['http:', 'https:'].includes(url.protocol)) return { ok: false, output: '仅支持 http/https 网址。' };
      const title = args.title || url.hostname;
      emitLocal('open-browser', { taskId: task?.id, url: url.toString(), title });
      return { ok: true, output: `已在右侧浏览器面板打开：${url}` };
    }

    if (name === 'save_to_library') {
      const title = String(args.title || '未命名资料').trim();
      const content = String(args.content || '');
      const item = {
        id: uid('lib'), title, content, type: 'note', tags: Array.isArray(args.tags) ? args.tags : [],
        source: 'agent', taskId: task?.id || null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        published: false, shareToken: null, comments: [], collaborators: [],
      };
      const list = store.library(); list.unshift(item); store.saveLibrary(list);
      emitLocal('library-updated', { itemId: item.id });
      return { ok: true, output: `已保存到资料库：「${title}」（ID：${item.id}）` };
    }

    if (name === 'spawn_agent') {
      if (!settings.agent.multiAgentTeam) return { ok: false, output: '智能体团队模式未开启。请在 设置 → 智能体 中开启智能体团队管理。' };
      if (!spawnAgent) return { ok: false, output: '当前环境不支持子智能体。' };
      const result = await spawnAgent({ task: String(args.task || ''), role: args.role || '子智能体' });
      return { ok: true, output: `子智能体（${args.role || '子智能体'}）的结果：\n${result}` };
    }

    return { ok: false, output: `未知工具：${name}` };
  } catch (err) {
    return { ok: false, output: `工具执行出错：${err.message}` };
  }
}
