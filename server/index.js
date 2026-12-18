// OpenBuddy local server: REST API + SSE event stream + static web app host.
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync, execFile, spawn } from 'node:child_process';
import { createUploader } from './lib/multipart.js';
import XLSX from 'xlsx';

import { store, taskWorkspace, DATA_HOME } from './lib/store.js';
import {
  defaultSettings, defaultAccount, defaultModels, MODEL_TIERS, APP_VERSION, uid,
  builtinExperts, builtinSkills, builtinConnectors, defaultDiscoverItems, defaultPromoSlides,
  INSPIRATIONS, DEFAULT_WORKSPACE,
} from './lib/defaults.js';
import { addClient, emitLocal } from './lib/events.js';
import { listApprovals, resolveApproval, cancelApprovalsForTask } from './lib/approvals.js';
import {
  authorize, clearSessionAllows, trustWorkspace, needsTrust,
} from './lib/permissions.js';
import { audit, backupFile, restoreBackup, moveToTrash, lineDiff, backupsForTask } from './lib/security.js';
import {
  newTask, insertTask, getTask, saveTask, deleteTask, broadcastTask, listTasks,
  createTaskFromSchedule, makeTitle, taskEnhancements,
} from './lib/tasks.js';
import { runTask, stopTask, isRunning } from './lib/agent.js';
import { sanitizeModels, saveModelsInput, testModel, getModelForClient } from './lib/models-api.js';
import {
  createScheduled, updateScheduled, removeScheduled, runScheduledNow, computeNextRun, describeCron,
} from './lib/scheduler.js';
import { addMemoryItem, nightlyMemoryCleanup } from './lib/memory.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const WEB_DIST = path.join(ROOT, 'web', 'dist');
const HOME_DIR = os.homedir();

// ---------------------------------------------------------------------------
// Startup defaults
// ---------------------------------------------------------------------------
const isPlainObject = (v) => v && typeof v === 'object' && !Array.isArray(v);
function mergeDefaults(def, cur) {
  if (!isPlainObject(def) || !isPlainObject(cur)) return cur === undefined ? structuredClone(def) : cur;
  for (const k of Object.keys(def)) {
    if (!(k in cur)) cur[k] = structuredClone(def[k]);
    else if (isPlainObject(def[k]) && isPlainObject(cur[k])) mergeDefaults(def[k], cur[k]);
  }
  return cur;
}
function ensureDefaults() {
  store.init();
  try {
    const before = JSON.stringify(store.settings());
    const merged = mergeDefaults(defaultSettings(), store.settings() || {});
    if (JSON.stringify(merged) !== before) store.saveSettings(merged);
  } catch (e) { console.warn('[init] settings defaults', e.message); }
  try {
    const acct = mergeDefaults({
      ledger: [], lastClaimDate: '', lastCheckinDate: '', invitees: 0, totalInviteReward: 0, usedCredits: 0,
    }, store.account() || defaultAccount());
    store.saveAccount(acct);
  } catch (e) { console.warn('[init] account defaults', e.message); }
  try {
    const m = store.models();
    if (!m || !Array.isArray(m.list) || !m.list.length) store.saveModels(defaultModels());
    fs.mkdirSync(DEFAULT_WORKSPACE, { recursive: true });
    fs.mkdirSync(path.join(DATA_HOME, 'uploads'), { recursive: true });
    fs.mkdirSync(path.join(DATA_HOME, 'backups'), { recursive: true });
    fs.mkdirSync(path.join(DATA_HOME, 'trash'), { recursive: true });
  } catch (e) { console.warn('[init] storage defaults', e.message); }
}

function settings() { return store.settings() || defaultSettings(); }
function deepMerge(target, patch) {
  if (!isPlainObject(patch)) return patch;
  const out = isPlainObject(target) ? { ...target } : {};
  for (const [k, v] of Object.entries(patch)) {
    if (isPlainObject(v) && isPlainObject(out[k])) out[k] = deepMerge(out[k], v);
    else out[k] = v;
  }
  return out;
}
function todayStr(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// ---------------------------------------------------------------------------
// API helpers
// ---------------------------------------------------------------------------
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

const api = (fn) => async (req, res) => {
  try { await fn(req, res); }
  catch (err) {
    if (res.headersSent) { try { res.end(); } catch {} return; }
    const code = err?.status || 400;
    if (code >= 500) console.error('[api]', req.method, req.originalUrl, err);
    res.status(code).json({ ok: false, error: err?.message || String(err) });
  }
};
const bad = (msg, status = 400) => { const e = new Error(msg); e.status = status; return e; };
const MASK = '••••••••';

function pushNotification(n) {
  const list = store.notifications() || [];
  const item = { id: uid('ntf'), read: false, createdAt: new Date().toISOString(), ...n };
  list.unshift(item);
  store.saveNotifications(list.slice(0, 100));
  emitLocal('notifications-updated', {});
  return item;
}
function patchAccount(fn) {
  const acct = store.account();
  fn(acct);
  store.saveAccount(acct);
  emitLocal('account-updated', {});
  return acct;
}
function addLedger(acct, entry) {
  acct.ledger = Array.isArray(acct.ledger) ? acct.ledger : [];
  acct.ledger.unshift({ id: uid('txn'), createdAt: new Date().toISOString(), ...entry });
  acct.ledger = acct.ledger.slice(0, 200);
}
function emitSettings() {
  emitLocal('settings-updated', { settings: settings() });
}
function patchSettings(patch) {
  const cur = settings();
  const next = deepMerge(cur, patch);
  store.saveSettings(next);
  emitSettings();
  return next;
}

// ---------------------------------------------------------------------------
// Public routes (before login gate)
// ---------------------------------------------------------------------------
app.get('/api/health', (req, res) => res.json({ ok: true, name: 'OpenBuddy', version: APP_VERSION }));

app.get('/api/session', (req, res) => {
  const s = store.session() || { loggedIn: false };
  res.json({ ok: true, loggedIn: !!s.loggedIn, phone: s.phone || '', account: store.account() });
});

app.post('/api/login', api(async (req, res) => {
  const { phone = '', code = '', password = '' } = req.body || {};
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length < 6 || digits.length > 15) throw bad('请输入正确的手机号或账号（6-15 位数字）');
  const s = store.session() || {};
  store.saveSession({ ...s, loggedIn: true, phone: digits, loginAt: new Date().toISOString() });
  // 首次登录时如果账号名仍是默认 Allen，则根据手机号保持默认名称；不覆盖用户已改的名字
  pushNotification({ type: 'system', title: '登录成功', body: '欢迎回来，OpenBuddy 已准备就绪。' });
  emitLocal('session-updated', { loggedIn: true });
  res.json({ ok: true, loggedIn: true, account: store.account() });
}));

app.post('/api/logout', api(async (req, res) => {
  const s = store.session() || {};
  store.saveSession({ ...s, loggedIn: false, logoutAt: new Date().toISOString() });
  emitLocal('session-updated', { loggedIn: false });
  res.json({ ok: true });
}));

app.get('/api/events', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  const off = addClient(res);
  const hb = setInterval(() => { try { res.write(': hb\n\n'); } catch {} }, 25000);
  req.on('close', () => { clearInterval(hb); off(); });
});

// Public share routes
app.get('/api/shares/:id', api(async (req, res) => {
  const sh = (store.shares() || []).find((s) => s.id === req.params.id);
  if (!sh) throw bad('分享不存在或已取消', 404);
  res.json({ ok: true, share: sh });
}));
app.get('/api/library/shared/:token', api(async (req, res) => {
  const item = (store.library() || []).find((i) => i.shareToken && i.shareToken === req.params.token);
  if (!item) throw bad('分享不存在或已取消', 404);
  res.json({ ok: true, item });
}));
app.post('/api/library/shared/:token/comments', api(async (req, res) => {
  const list = store.library() || [];
  const item = list.find((i) => i.shareToken && i.shareToken === req.params.token);
  if (!item) throw bad('分享不存在或已取消', 404);
  const content = String(req.body?.content || '').trim();
  if (!content) throw bad('评论内容不能为空');
  item.comments = Array.isArray(item.comments) ? item.comments : [];
  const c = { id: uid('cmt'), author: String(req.body?.author || req.body?.name || '访客').slice(0, 60), content: content.slice(0, 2000), createdAt: new Date().toISOString() };
  item.comments.push(c);
  store.saveLibrary(list);
  emitLibrary();
  res.json({ ok: true, comment: c, item });
}));
app.get('/api/agreements', api(async (req, res) => {
  res.json({ ok: true, agreements: [
    { id: 'terms', title: '用户协议', updatedAt: '2025-01-01', content: '欢迎使用 OpenBuddy（下称“本软件”）。本软件是运行在你本机上的 AI 工作台，所有对话、文件与数据默认保存在本机数据目录。\n\n一、服务内容\n本软件提供对话、文档处理、本地文件操作、定时任务等功能。你可以连接自己选择的模型服务商，相关服务由对应服务商提供。\n\n二、使用规范\n你应确保上传与处理的内容合法合规，不得利用本软件从事违法违规活动。\n\n三、数据与隐私\n我们不会主动上传你的本地文件与对话内容；调用第三方模型时，相关请求会直接发送至你配置的模型接口。\n\n四、免责声明\nAI 生成内容仅供参考，请自行核实重要信息。' },
    { id: 'privacy', title: '隐私政策', updatedAt: '2025-01-01', content: '我们重视你的隐私。\n\n一、我们收集的信息\n本软件默认在本地保存你的账号信息、设置、对话记录、工作区文件与任务产物，用于提供产品功能。\n\n二、信息的使用\n本地数据仅用于向你展示与管理你的工作内容；除你主动分享或调用外部模型接口外，不会对外传输。\n\n三、你的权利\n你可以随时在「设置 - 数据与安全」中导出、清理或删除本地数据。\n\n四、联系我们\n如对本政策有疑问，可通过「意见反馈」联系我们。' },
  ] });
}));
app.post('/api/app/autostart', api(async (req, res) => {
  const enabled = !!req.body?.enabled;
  try {
    if (process.versions.electron) {
      const { app } = await import('electron');
      if (app?.setLoginItemSettings) app.setLoginItemSettings({ openAtLogin: enabled, openAsHidden: false });
      return res.json({ ok: true, enabled, applied: !!app });
    }
  } catch (e) {
    console.warn('[OpenBuddy] 设置开机启动失败：', e?.message || e);
  }
  res.json({ ok: true, enabled, applied: false });
}));

// ---------------------------------------------------------------------------
// Login gate for remaining API routes
// ---------------------------------------------------------------------------
app.use('/api', (req, res, next) => {
  // 启动引导接口在未登录时也必须可用，用于返回登录页所需的公共配置
  if (req.path === '/bootstrap') return next();
  const s = store.session() || {};
  if (!s.loggedIn) return res.status(401).json({ ok: false, error: '未登录', code: 'UNAUTHENTICATED' });
  next();
});

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------
function sanitizeSettings(s) {
  const out = structuredClone(s);
  return out;
}
function expertsAll() {
  return store.experts() || [];
}
function skillsAll() { return store.skills() || []; }
function connectorsAll() { return store.connectors() || []; }
function taskSummary(t) {
  const msgs = t.messages || [];
  const last = [...msgs].reverse().find((m) => m.role === 'assistant' || m.role === 'user');
  return {
    id: t.id, title: t.title, category: t.category, workspace: t.workspace, model: t.model,
    planMode: !!t.planMode, restricted: !!t.restricted, trustStatus: t.trustStatus || 'untrusted',
    groupId: t.groupId || null, expertId: t.expertId || null, skillIds: t.skillIds || [],
    connectorIds: t.connectorIds || [], pinned: !!t.pinned, createdAt: t.createdAt, updatedAt: t.updatedAt,
    messageCount: msgs.length, lastMessagePreview: (last?.content || '').slice(0, 160),
    lastMessageRole: last?.role || '', artifactCount: (t.artifacts || []).length,
    changeCount: (t.changes || []).length, running: isRunning(t.id), status: isRunning(t.id) ? 'running' : (t.status || 'idle'),
    usage: t.usage || { credits: 0, tokens: 0 }, isSubagent: !!t.isSubagent, parentTaskId: t.parentTaskId || null,
    scheduledId: t.scheduledId || null,
  };
}

app.get('/api/bootstrap', api(async (req, res) => {
  const settingsData = sanitizeSettings(settings());
  const customExperts = settingsData.customExperts || [];
  const customSkills = settingsData.customSkills || [];
  const customConnectors = settingsData.customConnectors || [];
  const mergeById = (base, extra) => {
    const out = [...base];
    for (const e of extra || []) if (!out.some((x) => x.id === e.id)) out.push(e);
    return out;
  };
  const experts = mergeById(expertsAll(), customExperts);
  const skills = mergeById(skillsAll(), customSkills);
  const connectors = mergeById(connectorsAll(), customConnectors);
  res.json({
    ok: true,
    version: APP_VERSION,
    home: { dataHome: DATA_HOME, defaultWorkspace: settingsData.general?.defaultWorkspace || DEFAULT_WORKSPACE, platform: process.platform },
    account: store.account(),
    session: store.session(),
    settings: settingsData,
    models: sanitizeModels(),
    tasks: listTasks().filter((t) => !t.isSubagent || true).map(taskSummary),
    experts, skills, connectors,
    groups: store.groups() || [],
    memory: store.memory() || { items: [], lastNightlyRun: null },
    scheduled: store.scheduled() || [],
    library: store.library() || [],
    notifications: store.notifications() || [],
    apps: store.apps() || [],
    projects: store.projects() || [],
    shares: store.shares() || [],
    feedback: store.feedback() || [],
    discoverItems: defaultDiscoverItems(),
    inspirations: INSPIRATIONS,
    slides: defaultPromoSlides(store.account()),
    tiers: MODEL_TIERS,
  });
}));

// ---------------------------------------------------------------------------
// Settings / account / models
// ---------------------------------------------------------------------------
app.patch('/api/settings', api(async (req, res) => {
  const patch = req.body || {};
  // 对敏感的文件/命令/网络规则允许整段替换
  const next = patchSettings(patch);
  res.json({ ok: true, settings: next });
}));
app.post('/api/settings/reset', api(async (req, res) => {
  const section = String(req.body?.section || '');
  const def = defaultSettings();
  if (!(section in def)) throw bad('未知的设置分区');
  const cur = settings();
  cur[section] = section === 'security' ? { ...def[section], auditLog: cur.security?.auditLog || [] } : def[section];
  store.saveSettings(cur);
  emitSettings();
  res.json({ ok: true, settings: cur });
}));

app.patch('/api/account', api(async (req, res) => {
  const acct = patchAccount((a) => {
    if (req.body?.name != null) a.name = String(req.body.name).trim().slice(0, 40) || a.name;
    if (req.body?.avatar != null) a.avatar = String(req.body.avatar).slice(0, 2000);
    if (req.body?.signature != null) a.signature = String(req.body.signature).slice(0, 200);
  });
  res.json({ ok: true, account: acct });
}));
app.post('/api/account/credits/claim', api(async (req, res) => {
  const today = todayStr();
  const acct = store.account();
  if (acct.lastClaimDate === today) {
    res.json({ ok: false, error: '今日已领取，明天再来吧', account: acct });
    return;
  }
  const reward = 100;
  const next = patchAccount((a) => {
    a.credits = Number(a.credits || 0) + reward;
    a.lastClaimDate = today;
    addLedger(a, { type: 'claim', amount: reward, title: '每日积分领取' });
  });
  pushNotification({ type: 'credits', title: '积分已到账', body: `每日领取 +${reward} 积分已到账，当前积分余额 ${next.credits}。` });
  res.json({ ok: true, reward, account: next });
}));
app.post('/api/account/credits/checkin', api(async (req, res) => {
  const today = todayStr();
  const acct = store.account();
  if (acct.lastCheckinDate === today) {
    res.json({ ok: false, error: '今日已签到', account: acct });
    return;
  }
  const reward = 5;
  const next = patchAccount((a) => {
    a.credits = Number(a.credits || 0) + reward;
    a.lastCheckinDate = today;
    a.checkinStreak = (a.checkinStreak || 0) + 1;
    addLedger(a, { type: 'checkin', amount: reward, title: '每日签到' });
  });
  res.json({ ok: true, reward, account: next });
}));
app.post('/api/account/invite/simulate', api(async (req, res) => {
  const reward = 650;
  const next = patchAccount((a) => {
    a.invitees = Number(a.invitees || 0) + 1;
    a.totalInviteReward = Number(a.totalInviteReward || 0) + reward;
    a.credits = Number(a.credits || 0) + reward;
    addLedger(a, { type: 'invite', amount: reward, title: '邀请好友奖励（本地模拟）' });
  });
  res.json({ ok: true, reward, account: next });
}));
app.post('/api/account/upgrade', api(async (req, res) => {
  const plan = String(req.body?.plan || '');
  const plans = {
    '体验版': { price: 0, credits: 0 },
    '专业版': { price: 49, credits: 2000 },
    '团队版': { price: 199, credits: 10000 },
  };
  if (!(plan in plans)) throw bad('未知套餐');
  const next = patchAccount((a) => {
    a.plan = plan;
    if (plans[plan].credits) {
      a.credits = Number(a.credits || 0) + plans[plan].credits;
      addLedger(a, { type: 'upgrade', amount: plans[plan].credits, title: `模拟开通${plan}，赠送积分` });
    }
  });
  res.json({ ok: true, account: next, simulated: true });
}));
app.post('/api/account/credits/buy', api(async (req, res) => {
  const amount = Number(req.body?.amount || 0);
  if (![100, 500, 1000].includes(amount)) throw bad('无效的积分包');
  const price = amount / 10;
  const next = patchAccount((a) => {
    a.credits = Number(a.credits || 0) + amount;
    addLedger(a, { type: 'buy', amount, title: `模拟购买 ${amount} 积分（¥${price}）` });
  });
  res.json({ ok: true, account: next, simulated: true });
}));

// Models
app.get('/api/models', api(async (req, res) => res.json({ ok: true, models: sanitizeModels() })));
app.patch('/api/models', api(async (req, res) => {
  const next = saveModelsInput(req.body || {}, MASK);
  emitLocal('models-updated', { models: sanitizeModels() });
  res.json({ ok: true, models: sanitizeModels(), message: '模型配置已保存', tier: next.tier });
}));
app.post('/api/models/test', api(async (req, res) => {
  const body = req.body || {};
  let model = null;
  if (body.model && typeof body.model === 'object') {
    const input = { ...body.model };
    if (!input.apiKey || input.apiKey === MASK) {
      const existing = getModelForClient(input.id);
      input.apiKey = existing?.apiKey || '';
    }
    model = input;
  } else {
    model = getModelForClient(body.id || '');
  }
  if (!model) throw bad('模型不存在');
  if (!model.baseUrl && model.provider !== 'local') {
    // 内置预设模型通过 model 字段直接发起请求
  }
  const reply = await testModel(model);
  res.json({ ok: true, reply });
}));

// ---------------------------------------------------------------------------
// File system helpers & uploads
// ---------------------------------------------------------------------------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8', '.markdown': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8', '.tsv': 'text/tab-separated-values; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.bmp': 'image/bmp', '.ico': 'image/x-icon', '.pdf': 'application/pdf',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.zip': 'application/zip', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.doc': 'application/msword',
  '.ppt': 'application/vnd.ms-powerpoint', '.xls': 'application/vnd.ms-excel', '.woff2': 'font/woff2', '.woff': 'font/woff',
};
const TEXT_EXT = new Set(['.md', '.markdown', '.txt', '.json', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.css', '.scss', '.html', '.htm', '.xml', '.yml', '.yaml', '.toml', '.py', '.sh', '.zsh', '.java', '.go', '.rs', '.c', '.h', '.cpp', '.sql', '.csv', '.tsv', '.log', '.env', '.gitignore', '.vue', '.svelte', '.php', '.rb']);
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg', '.ico']);
const MEDIA_EXT = new Set(['.mp4', '.webm', '.mov', '.mp3', '.wav', '.m4a', '.ogg']);

function allowedRoots() {
  const s = settings();
  const roots = new Set();
  const add = (p) => { if (p && typeof p === 'string') { try { roots.add(fs.realpathSync(path.resolve(p))); } catch { roots.add(path.resolve(p)); } } };
  add(DEFAULT_WORKSPACE);
  add(s.general?.defaultWorkspace);
  for (const t of store.tasks() || []) add(t.workspace);
  for (const g of store.groups() || []) add(g.workspace);
  for (const p of store.projects() || []) add(p.workspace);
  add(path.join(DATA_HOME, 'uploads'));
  add(path.join(DATA_HOME, 'files'));
  add(path.join(DATA_HOME, 'trash'));
  return [...roots];
}
function isAllowedPath(p) {
  const abs = path.resolve(String(p || ''));
  return allowedRoots().some((root) => abs === root || abs.startsWith(root + path.sep));
}
function safeUserPath(p) {
  const abs = path.resolve(String(p || ''));
  if (!isAllowedPath(abs)) throw bad('路径不在允许的工作区范围内');
  return abs;
}
function safeName(name) {
  return String(name || 'file').replace(/[\/\\:*?"<>|\u0000-\u001f]/g, '_').slice(0, 160) || 'file';
}
function fixOriginalName(name) {
  const s = String(name || '');
  // multer 解析 multipart 文件名时按 latin1 解码，中文需要转回 utf8
  try {
    if (/[ÃÂâåæçèéä]/.test(s)) {
      const decoded = Buffer.from(s, 'latin1').toString('utf8');
      if (!decoded.includes('\uFFFD')) return decoded;
    }
  } catch {}
  return s;
}
const uploadDir = path.join(DATA_HOME, 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const upload = createUploader({
  uploadDir,
  filename: ({ originalname }) => `${uid('up')}-${safeName(fixOriginalName(originalname))}`,
  limits: { fileSize: 500 * 1024 * 1024, files: 30 },
});

function stripXml(xml) {
  return String(xml || '')
    .replace(/<\/(w:p|a:p|p|row)>/g, '\n')
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<w:br\/>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(Number(n)))
    .replace(/\n{3,}/g, '\n\n').trim();
}
function unzipText(filePath, entry) {
  try {
    return execFileSync('unzip', ['-p', filePath, entry], { timeout: 8000, maxBuffer: 30 * 1024 * 1024 }).toString('utf8');
  } catch { return ''; }
}
function extractPreview(filePath, name) {
  const ext = path.extname(name || filePath).toLowerCase();
  try {
    if (TEXT_EXT.has(ext)) {
      const fd = fs.openSync(filePath, 'r');
      const buf = Buffer.alloc(30000);
      const n = fs.readSync(fd, buf, 0, buf.length, 0);
      fs.closeSync(fd);
      return buf.subarray(0, n).toString('utf8');
    }
    if (ext === '.xlsx' || ext === '.xls') {
      const wb = XLSX.readFile(filePath);
      const out = [];
      for (const sn of wb.SheetNames.slice(0, 3)) {
        const csv = XLSX.utils.sheet_to_csv(wb.Sheets[sn]);
        out.push(`### 工作表：${sn}\n${csv.slice(0, 12000)}`);
      }
      return out.join('\n\n').slice(0, 30000);
    }
    if (ext === '.docx') {
      return stripXml(unzipText(filePath, 'word/document.xml')).slice(0, 30000);
    }
    if (ext === '.pptx') {
      let names = [];
      try { names = execFileSync('unzip', ['-Z1', filePath], { timeout: 8000, maxBuffer: 10 * 1024 * 1024 }).toString('utf8').split('\n'); } catch {}
      const slides = names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
        .sort((a, b) => Number(a.match(/(\d+)/)[1]) - Number(b.match(/(\d+)/)[1]));
      const out = [];
      slides.forEach((s, i) => { out.push(`### 第 ${i + 1} 页\n${stripXml(unzipText(filePath, s))}`); });
      return out.join('\n\n').slice(0, 30000);
    }
  } catch (e) { return ''; }
  return '';
}

app.get('/api/fs/list', api(async (req, res) => {
  const requested = req.query.path ? String(req.query.path) : (settings().general?.defaultWorkspace || DEFAULT_WORKSPACE);
  const abs = safeUserPath(requested);
  if (!fs.existsSync(abs)) throw bad('目录不存在', 404);
  const stat = fs.statSync(abs);
  if (!stat.isDirectory()) throw bad('不是目录');
  const showHidden = req.query.hidden === '1';
  let entries = [];
  try { entries = fs.readdirSync(abs, { withFileTypes: true }); } catch (e) { throw bad(`无法读取目录：${e.message}`); }
  const items = [];
  for (const e of entries) {
    if (!showHidden && e.name.startsWith('.')) continue;
    const full = path.join(abs, e.name);
    let st = null;
    try { st = fs.statSync(full); } catch {}
    if (!st) continue;
    items.push({
      name: e.name, path: full, isDir: st.isDirectory(), size: st.isDirectory() ? 0 : st.size,
      mtime: st.mtime.toISOString(), ext: st.isDirectory() ? '' : path.extname(e.name).toLowerCase(),
    });
    if (items.length >= 800) break;
  }
  items.sort((a, b) => (Number(b.isDir) - Number(a.isDir)) || a.name.localeCompare(b.name, 'zh-CN'));
  res.json({ ok: true, path: abs, parent: path.dirname(abs), roots: allowedRoots().filter((r) => fs.existsSync(r)), items });
}));

app.post('/api/fs/folder', api(async (req, res) => {
  const base = req.body?.base ? safeUserPath(req.body.base) : (settings().general?.defaultWorkspace || DEFAULT_WORKSPACE);
  const name = safeName(req.body?.name || '').trim();
  if (!name) throw bad('请输入文件夹名称');
  const target = path.join(base, name);
  if (!isAllowedPath(target)) throw bad('路径不在允许范围内');
  if (fs.existsSync(target)) throw bad('同名文件夹已存在');
  fs.mkdirSync(target, { recursive: true });
  res.json({ ok: true, path: target });
}));

app.post('/api/uploads', upload.any(), api(async (req, res) => {
  const files = Array.isArray(req.files) ? req.files : [];
  if (!files.length) throw bad('没有收到文件');
  const out = files.map((f) => ({
    id: uid('att'), name: f.originalname, path: f.path, size: f.size, mime: f.mimetype || 'application/octet-stream',
    textPreview: extractPreview(f.path, f.originalname),
  }));
  res.json({ ok: true, files: out });
}));

app.get('/api/files/raw', api(async (req, res) => {
  const abs = safeUserPath(req.query.path);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw bad('文件不存在', 404);
  const ext = path.extname(abs).toLowerCase();
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(path.basename(abs))}`);
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(abs);
}));
app.get('/api/files/download', api(async (req, res) => {
  const abs = safeUserPath(req.query.path);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw bad('文件不存在', 404);
  const name = req.query.name ? safeName(String(req.query.name)) : path.basename(abs);
  res.download(abs, name);
}));
app.get('/api/files/preview', api(async (req, res) => {
  const abs = safeUserPath(req.query.path);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw bad('文件不存在', 404);
  const stat = fs.statSync(abs);
  const ext = path.extname(abs).toLowerCase();
  const rawUrl = `/api/files/raw?path=${encodeURIComponent(abs)}&t=${Date.now()}`;
  const info = { name: path.basename(abs), path: abs, size: stat.size, mtime: stat.mtime.toISOString(), ext: ext.slice(1), rawUrl };
  if (ext === '.xlsx' || ext === '.xls') {
    try {
      const wb = XLSX.readFile(abs);
      const sheets = wb.SheetNames.slice(0, 12).map((sn) => {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: '', raw: false }).slice(0, 300);
        return { name: sn, rows, totalRows: wb.Sheets[sn]?.['!ref'] ? XLSX.utils.decode_range(wb.Sheets[sn]['!ref']).e.r + 1 : rows.length };
      });
      res.json({ ok: true, kind: 'spreadsheet', ...info, sheets });
    } catch { res.json({ ok: true, kind: 'binary', ...info }); }
    return;
  }
  if (ext === '.csv' || ext === '.tsv') {
    const content = fs.readFileSync(abs, 'utf8').slice(0, 300000);
    res.json({ ok: true, kind: 'text', language: 'csv', content, ...info });
    return;
  }
  if (ext === '.docx' || ext === '.pptx') {
    const content = extractPreview(abs, abs);
    res.json({ ok: true, kind: ext === '.pptx' ? 'slides' : 'document', content, ...info });
    return;
  }
  if (ext === '.pdf') { res.json({ ok: true, kind: 'pdf', ...info }); return; }
  if (IMAGE_EXT.has(ext)) { res.json({ ok: true, kind: 'image', ...info }); return; }
  if (MEDIA_EXT.has(ext)) { res.json({ ok: true, kind: 'media', ...info }); return; }
  if (ext === '.html' || ext === '.htm') { res.json({ ok: true, kind: 'html', ...info }); return; }
  if (TEXT_EXT.has(ext) || stat.size <= 2 * 1024 * 1024) {
    let content = '';
    try {
      const buf = fs.readFileSync(abs);
      if (!buf.includes(0)) content = buf.toString('utf8').slice(0, 300000);
      else { res.json({ ok: true, kind: 'binary', ...info }); return; }
    } catch { res.json({ ok: true, kind: 'binary', ...info }); return; }
    let language = ext.slice(1);
    if (ext === '.md' || ext === '.markdown') language = 'markdown';
    res.json({ ok: true, kind: 'text', language, content, ...info });
    return;
  }
  res.json({ ok: true, kind: 'binary', ...info });
}));
app.post('/api/files/reveal', api(async (req, res) => {
  const abs = safeUserPath(req.body?.path);
  if (!fs.existsSync(abs)) throw bad('文件不存在', 404);
  const mode = req.body?.mode === 'open' ? 'open' : 'folder';
  try {
    if (process.platform === 'darwin') {
      if (mode === 'open') spawn('open', [abs], { detached: true, stdio: 'ignore' }).unref();
      else spawn('open', ['-R', abs], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'win32') {
      if (mode === 'open') spawn('cmd', ['/c', 'start', '', abs], { detached: true, stdio: 'ignore' }).unref();
      else spawn('explorer', ['/select,', abs], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [mode === 'open' ? abs : path.dirname(abs)], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch (e) { throw bad(`无法打开：${e.message}`); }
  res.json({ ok: true });
}));
app.get('/api/fs/search', api(async (req, res) => {
  const q = String(req.query.query || '').trim().toLowerCase();
  if (!q) throw bad('请输入搜索关键词');
  const roots = [settings().general?.defaultWorkspace || DEFAULT_WORKSPACE];
  const results = [];
  const walk = (dir, depth) => {
    if (depth > 3 || results.length >= 60) return;
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const full = path.join(dir, e.name);
      if (e.name.toLowerCase().includes(q)) results.push({ name: e.name, path: full, isDir: e.isDirectory() });
      if (results.length >= 60) return;
      if (e.isDirectory()) walk(full, depth + 1);
      if (results.length >= 60) return;
    }
  };
  for (const r of roots) walk(r, 0);
  res.json({ ok: true, query: q, results });
}));

// ---------------------------------------------------------------------------
// Groups
// ---------------------------------------------------------------------------
function emitGroups() { emitLocal('groups-updated', { groups: store.groups() || [] }); }
app.get('/api/groups', api(async (req, res) => res.json({ ok: true, groups: store.groups() || [] })));
app.post('/api/groups', api(async (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 60);
  let workspace = req.body?.folderPath ? String(req.body.folderPath).trim() : '';
  if (!name && !workspace) throw bad('请输入分组名称或选择文件夹');
  let groupName = name;
  if (workspace) {
    try {
      const abs = path.resolve(workspace.startsWith('~') ? workspace.replace(/^~/, HOME_DIR) : workspace);
      if (!fs.existsSync(abs)) throw new Error('目录不存在');
      if (!fs.statSync(abs).isDirectory()) throw new Error('不是文件夹');
      workspace = fs.realpathSync(abs);
      if (!groupName) groupName = path.basename(workspace);
      const exists = (store.groups() || []).find((g) => g.workspace === workspace);
      if (exists) return res.json({ ok: true, group: exists, existing: true });
    } catch (e) { throw bad(`文件夹不可用：${e.message}`); }
  } else {
    workspace = '';
  }
  const list = store.groups() || [];
  const group = { id: uid('grp'), name: groupName, workspace, color: req.body?.color || '', createdAt: new Date().toISOString() };
  list.unshift(group);
  store.saveGroups(list);
  emitGroups();
  res.json({ ok: true, group });
}));
app.patch('/api/groups/:id', api(async (req, res) => {
  const list = store.groups() || [];
  const g = list.find((x) => x.id === req.params.id);
  if (!g) throw bad('分组不存在', 404);
  if (req.body?.name != null) g.name = String(req.body.name).trim().slice(0, 60) || g.name;
  if (req.body?.color != null) g.color = String(req.body.color);
  store.saveGroups(list);
  emitGroups();
  res.json({ ok: true, group: g });
}));
app.delete('/api/groups/:id', api(async (req, res) => {
  const list = store.groups() || [];
  const next = list.filter((x) => x.id !== req.params.id);
  if (next.length === list.length) throw bad('分组不存在', 404);
  store.saveGroups(next);
  for (const t of store.tasks() || []) {
    if (t.groupId === req.params.id) { t.groupId = null; saveTask(t); broadcastTask(t); }
  }
  emitGroups();
  res.json({ ok: true });
}));

// ---------------------------------------------------------------------------
// Tasks & messages
// ---------------------------------------------------------------------------
function taskOr404(id) {
  const t = getTask(id);
  if (!t) throw bad('任务不存在或已删除', 404);
  return t;
}
function snapshotTask(t) { return JSON.parse(JSON.stringify(t)); }
function cleanInputAttachments(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const p = String(raw.path || '');
    if (!p || !fs.existsSync(p) || !fs.statSync(p).isFile()) continue;
    if (!isAllowedPath(p)) continue;
    const ext = path.extname(p).toLowerCase();
    out.push({
      id: String(raw.id || uid('att')), name: String(raw.name || path.basename(p)).slice(0, 300), path: p,
      size: fs.statSync(p).size, mime: String(raw.mime || MIME[ext] || 'application/octet-stream'),
      textPreview: raw.textPreview != null ? String(raw.textPreview).slice(0, 30000) : extractPreview(p, raw.name || p),
    });
  }
  return out;
}

app.get('/api/tasks', api(async (req, res) => {
  const tasks = listTasks().map(taskSummary);
  res.json({ ok: true, tasks });
}));

app.post('/api/tasks', api(async (req, res) => {
  const b = req.body || {};
  const input = {};
  if (b.title) input.title = String(b.title).slice(0, 120);
  if (b.category) input.category = String(b.category);
  if (b.workspace) input.workspace = safeUserPath(b.workspace);
  else input.workspace = settings().general?.defaultWorkspace || DEFAULT_WORKSPACE;
  if (b.model) input.model = String(b.model);
  if (b.planMode != null) input.planMode = !!b.planMode;
  if (b.restricted != null) input.restricted = !!b.restricted;
  if (b.groupId) {
    const g = (store.groups() || []).find((x) => x.id === b.groupId);
    if (!g) throw bad('分组不存在');
    input.groupId = g.id;
    if (g.workspace) input.workspace = g.workspace;
  }
  if (b.expertId) {
    const ex = expertsAll().find((e) => e.id === b.expertId) || (settings().customExperts || []).find((e) => e.id === b.expertId);
    if (ex) { input.expertId = ex.id; if (!b.category) input.category = ex.category || 'expert'; }
  }
  if (Array.isArray(b.skillIds)) input.skillIds = b.skillIds.filter((id) => typeof id === 'string');
  if (Array.isArray(b.connectorIds)) input.connectorIds = b.connectorIds.filter((id) => typeof id === 'string');
  if (b.scheduledId) input.scheduledId = String(b.scheduledId);
  const task = newTask(input);
  insertTask(task);
  broadcastTask(task, { created: true });
  res.json({ ok: true, task: snapshotTask(task) });
}));

app.get('/api/tasks/:id', api(async (req, res) => {
  const task = taskOr404(req.params.id);
  res.json({ ok: true, task: snapshotTask(task), running: isRunning(task.id) });
}));

app.patch('/api/tasks/:id', api(async (req, res) => {
  const task = taskOr404(req.params.id);
  const b = req.body || {};
  if (b.title != null) task.title = String(b.title).trim().slice(0, 120) || task.title;
  if (b.pinned != null) task.pinned = !!b.pinned;
  if (b.planMode != null) task.planMode = !!b.planMode;
  if (b.restricted != null) task.restricted = !!b.restricted;
  if (b.model != null) task.model = String(b.model) || task.model;
  if (b.workspace != null) task.workspace = safeUserPath(b.workspace);
  if (b.groupId !== undefined) {
    if (b.groupId) {
      const g = (store.groups() || []).find((x) => x.id === b.groupId);
      if (!g) throw bad('分组不存在');
      task.groupId = g.id;
      if (g.workspace) task.workspace = g.workspace;
    } else task.groupId = null;
  }
  if (b.expertId !== undefined) task.expertId = b.expertId || null;
  if (Array.isArray(b.skillIds)) task.skillIds = b.skillIds.filter((x) => typeof x === 'string');
  if (Array.isArray(b.connectorIds)) task.connectorIds = b.connectorIds.filter((x) => typeof x === 'string');
  if (b.trustStatus === 'trusted' && task.workspace) {
    trustWorkspace(task.workspace);
    task.trustStatus = 'trusted';
  }
  task.updatedAt = new Date().toISOString();
  saveTask(task);
  broadcastTask(task);
  res.json({ ok: true, task: snapshotTask(task) });
}));

app.delete('/api/tasks/:id', api(async (req, res) => {
  const task = taskOr404(req.params.id);
  if (isRunning(task.id)) {
    stopTask(task.id);
    cancelApprovalsForTask(task.id);
  }
  deleteTask(task.id);
  res.json({ ok: true });
}));

app.post('/api/tasks/:id/messages', api(async (req, res) => {
  const task = taskOr404(req.params.id);
  if (isRunning(task.id)) throw bad('当前任务正在运行，请先停止或等待完成', 409);
  const content = String(req.body?.content ?? '');
  const attachments = cleanInputAttachments(req.body?.attachments);
  if (!content.trim() && !attachments.length) throw bad('消息内容不能为空');
  const msg = {
    id: uid('msg'), role: 'user', content, createdAt: new Date().toISOString(), attachments,
  };
  task.messages.push(msg);
  if (!task.title || task.title === '新任务') task.title = makeTitle(content || attachments[0]?.name || '新任务');
  task.updatedAt = new Date().toISOString();
  task.status = 'pending';
  saveTask(task);
  broadcastTask(task);
  const snapshot = snapshotTask(task);
  setImmediate(() => { runTask(task.id).catch((e) => console.error('[runTask]', e)); });
  res.json({ ok: true, task: snapshot, message: msg });
}));

app.post('/api/tasks/:id/stop', api(async (req, res) => {
  const task = taskOr404(req.params.id);
  const wasRunning = isRunning(task.id);
  stopTask(task.id);
  cancelApprovalsForTask(task.id);
  emitLocal('task-stopping', { taskId: task.id });
  if (!wasRunning) {
    // 任务可能已失败后残留状态
    if (task.status === 'pending' || task.status === 'running') { task.status = 'stopped'; task.running = false; saveTask(task); }
    broadcastTask(task, { running: false });
  }
  res.json({ ok: true, stopped: wasRunning });
}));

app.post('/api/tasks/:id/retry', api(async (req, res) => {
  const task = taskOr404(req.params.id);
  if (isRunning(task.id)) throw bad('当前任务正在运行中', 409);
  let lastUserIdx = -1;
  for (let i = task.messages.length - 1; i >= 0; i--) if (task.messages[i].role === 'user') { lastUserIdx = i; break; }
  if (lastUserIdx < 0) throw bad('没有可重试的消息');
  task.messages = task.messages.slice(0, lastUserIdx + 1);
  task.status = 'pending'; task.error = null; task.planState = null; task.updatedAt = new Date().toISOString();
  saveTask(task);
  broadcastTask(task);
  const snapshot = snapshotTask(task);
  setImmediate(() => { runTask(task.id).catch((e) => console.error('[runTask retry]', e)); });
  res.json({ ok: true, task: snapshot });
}));

app.post('/api/tasks/:id/edit-message', api(async (req, res) => {
  const task = taskOr404(req.params.id);
  if (isRunning(task.id)) throw bad('当前任务正在运行，请先停止', 409);
  const { messageId, content } = req.body || {};
  if (!messageId) throw bad('缺少 messageId');
  const idx = task.messages.findIndex((m) => m.id === messageId && m.role === 'user');
  if (idx < 0) throw bad('消息不存在', 404);
  const nextContent = String(content ?? task.messages[idx].content);
  if (!nextContent.trim() && !(task.messages[idx].attachments || []).length) throw bad('消息内容不能为空');
  task.messages[idx].content = nextContent;
  if (req.body?.attachments !== undefined) task.messages[idx].attachments = cleanInputAttachments(req.body.attachments);
  task.messages[idx].editedAt = new Date().toISOString();
  task.messages = task.messages.slice(0, idx + 1);
  task.updatedAt = new Date().toISOString();
  task.status = 'pending';
  saveTask(task);
  broadcastTask(task);
  const snapshot = snapshotTask(task);
  if (req.body?.send !== false) {
    setImmediate(() => { runTask(task.id).catch((e) => console.error('[runTask edit]', e)); });
  }
  res.json({ ok: true, task: snapshot });
}));

app.post('/api/tasks/:id/plan', api(async (req, res) => {
  const task = taskOr404(req.params.id);
  if (isRunning(task.id)) throw bad('当前任务正在运行', 409);
  const { messageId, approved } = req.body || {};
  const msg = [...task.messages].reverse().find((m) => m.role === 'assistant' && m.plan && (!messageId || m.id === messageId));
  if (!msg) throw bad('没有待确认的计划', 404);
  if (!approved) {
    msg.plan = { ...msg.plan, status: 'rejected', approved: false };
    task.planState = null;
    task.updatedAt = new Date().toISOString();
    saveTask(task);
    broadcastTask(task);
    res.json({ ok: true, task: snapshotTask(task) });
    return;
  }
  msg.plan = { ...msg.plan, status: 'approved', approved: true };
  task.planState = { approved: true };
  task.updatedAt = new Date().toISOString();
  saveTask(task);
  broadcastTask(task);
  const snapshot = snapshotTask(task);
  setImmediate(() => { runTask(task.id, { planApproved: true }).catch((e) => console.error('[runTask plan]', e)); });
  res.json({ ok: true, task: snapshot });
}));

app.post('/api/tasks/:id/compact', api(async (req, res) => {
  const task = taskOr404(req.params.id);
  if (isRunning(task.id)) throw bad('当前任务正在运行', 409);
  const msgs = task.messages || [];
  if (msgs.length <= 6) { res.json({ ok: true, task: snapshotTask(task), compacted: false, message: '上下文较短，无需压缩' }); return; }
  const keep = msgs.slice(-6);
  const removed = msgs.slice(0, -6);
  const summary = removed.map((m) => `${m.role === 'user' ? '用户' : '助手'}：${String(m.content || '').replace(/\s+/g, ' ').slice(0, 80)}`).join('；').slice(0, 2000);
  task.contextSummary = summary;
  task.messages = keep;
  task.compactedAt = new Date().toISOString();
  task.updatedAt = new Date().toISOString();
  saveTask(task);
  broadcastTask(task);
  res.json({ ok: true, task: snapshotTask(task), compacted: true, removed: removed.length });
}));

app.post('/api/tasks/:id/share', api(async (req, res) => {
  const task = taskOr404(req.params.id);
  const share = {
    id: uid('sh'),
    taskId: task.id,
    title: task.title,
    createdAt: new Date().toISOString(),
    messages: (task.messages || []).filter((m) => m.role === 'user' || m.role === 'assistant').map((m) => ({
      id: m.id, role: m.role, content: m.content, createdAt: m.createdAt, attachmentNames: (m.attachments || []).map((a) => a.name),
      reasoning: m.reasoning || '', plan: m.plan || null,
    })),
    artifacts: (task.artifacts || []).map((a) => ({ name: a.name, kind: a.kind, size: a.size, change: a.change })),
    changes: (task.changes || []).map((c) => ({ path: c.relativePath || c.originalPath, action: c.action, diffStat: c.diff?.stat || null })),
    author: store.account()?.name || 'OpenBuddy 用户',
  };
  const list = store.shares() || [];
  list.unshift(share);
  store.saveShares(list.slice(0, 100));
  emitLocal('shares-updated', {});
  res.json({ ok: true, share, url: `${req.protocol}://${req.get('host')}/#/share/${share.id}` });
}));
app.delete('/api/shares/:id', api(async (req, res) => {
  const list = store.shares() || [];
  const next = list.filter((s) => s.id !== req.params.id);
  store.saveShares(next);
  res.json({ ok: true });
}));

// File changes undo
app.post('/api/tasks/:id/changes/:changeId/undo', api(async (req, res) => {
  const task = taskOr404(req.params.id);
  const change = (task.changes || []).find((c) => c.id === req.params.changeId);
  if (!change) throw bad('变更记录不存在', 404);
  if (change.undoneAt) throw bad('该变更已经撤销过了');
  if (change.action === 'create') {
    if (fs.existsSync(change.path)) {
      try { moveToTrash(change.path); } catch (e) { throw bad(`撤销失败：${e.message}`); }
    }
    // 删除该文件对应的产物记录
    task.artifacts = (task.artifacts || []).filter((a) => a.id !== change.artifactId && a.path !== change.path);
  } else {
    const backups = (store.backups() || []).filter((b) => b.originalPath === change.originalPath)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const backupId = req.body?.backupId;
    const target = backupId ? backups.find((b) => b.id === backupId) : backups[0];
    if (!target) throw bad('找不到可恢复的备份文件');
    restoreBackup(target.id);
    task.artifacts = (task.artifacts || []).filter((a) => a.id !== change.artifactId);
  }
  change.undoneAt = new Date().toISOString();
  task.updatedAt = new Date().toISOString();
  saveTask(task);
  broadcastTask(task);
  audit({ taskId: task.id, category: '文件', action: '撤销变更', result: '成功', detail: change.relativePath || change.originalPath || '' }, settings());
  res.json({ ok: true, task: snapshotTask(task) });
}));

// Task artifacts
app.post('/api/tasks/:id/artifacts/:artifactId/save', api(async (req, res) => {
  const task = taskOr404(req.params.id);
  const art = (task.artifacts || []).find((a) => a.id === req.params.artifactId);
  if (!art) throw bad('产物不存在', 404);
  if (!fs.existsSync(art.path)) throw bad('文件已被删除', 404);
  const libDir = path.join(DATA_HOME, 'files', 'library');
  fs.mkdirSync(libDir, { recursive: true });
  const dest = path.join(libDir, `${uid('lib')}-${safeName(path.basename(art.path))}`);
  fs.copyFileSync(art.path, dest);
  const item = {
    id: uid('lib'), title: art.name, content: '', type: 'file', fileName: path.basename(art.path), filePath: dest,
    kind: art.kind, size: fs.statSync(dest).size, tags: ['文档产物'], source: 'artifact', sourceTaskId: task.id,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), published: false, shareToken: null, comments: [], collaborators: [],
  };
  const list = store.library() || [];
  list.unshift(item);
  store.saveLibrary(list);
  emitLocal('library-updated', { itemId: item.id });
  task.savedArtifacts = Array.isArray(task.savedArtifacts) ? task.savedArtifacts : [];
  if (!task.savedArtifacts.includes(art.id)) task.savedArtifacts.push(art.id);
  saveTask(task);
  broadcastTask(task);
  audit({ taskId: task.id, category: '资料库', action: '保存产物到资料库', result: '成功', detail: art.name }, settings());
  res.json({ ok: true, item });
}));

// Approvals
app.get('/api/approvals', api(async (req, res) => res.json({ ok: true, approvals: listApprovals() })));
app.post('/api/approvals/:id/resolve', api(async (req, res) => {
  const decision = String(req.body?.decision || 'deny');
  const ok = resolveApproval(req.params.id, decision);
  if (!ok) throw bad('审批请求不存在或已过期', 404);
  res.json({ ok: true, decision });
}));

// Memory
function emitMemory() { emitLocal('memory-updated', { memory: store.memory() }); }
app.get('/api/memory', api(async (req, res) => res.json({ ok: true, memory: store.memory() })));
app.post('/api/memory', api(async (req, res) => {
  const content = String(req.body?.content || '').trim();
  if (!content) throw bad('记忆内容不能为空');
  const item = addMemoryItem(content, { source: 'user', type: req.body?.type || 'manual' });
  emitMemory();
  res.json({ ok: true, item, memory: store.memory() });
}));
app.patch('/api/memory/:id', api(async (req, res) => {
  const mem = store.memory();
  const it = (mem.items || []).find((x) => x.id === req.params.id);
  if (!it) throw bad('记忆条目不存在', 404);
  if (req.body?.content != null) {
    const c = String(req.body.content).trim();
    if (!c) throw bad('记忆内容不能为空');
    it.content = c;
    it.updatedAt = new Date().toISOString();
  }
  if (req.body?.type != null) it.type = String(req.body.type);
  store.saveMemory(mem);
  emitMemory();
  res.json({ ok: true, item: it, memory: mem });
}));
app.delete('/api/memory/:id', api(async (req, res) => {
  const mem = store.memory();
  const next = (mem.items || []).filter((x) => x.id !== req.params.id);
  if (next.length === (mem.items || []).length) throw bad('记忆条目不存在', 404);
  mem.items = next;
  store.saveMemory(mem);
  emitMemory();
  res.json({ ok: true, memory: mem });
}));
app.delete('/api/memory', api(async (req, res) => {
  const mem = store.memory();
  mem.items = [];
  store.saveMemory(mem);
  emitMemory();
  res.json({ ok: true, memory: mem });
}));
app.post('/api/memory/cleanup', api(async (req, res) => {
  const result = nightlyMemoryCleanup();
  emitMemory();
  res.json({ ok: true, ...(result || {}) });
}));

// ---------------------------------------------------------------------------
// Library
// ---------------------------------------------------------------------------
function emitLibrary() { emitLocal('library-updated', {}); }
app.get('/api/library', api(async (req, res) => {
  const q = String(req.query.query || '').trim().toLowerCase();
  const kind = String(req.query.kind || '').trim();
  let items = store.library() || [];
  if (kind === 'note') items = items.filter((i) => i.type === 'note');
  else if (kind === 'file') items = items.filter((i) => i.type !== 'note');
  if (q) items = items.filter((i) => `${i.title || ''} ${i.content || ''} ${(i.tags || []).join(' ')} ${i.fileName || ''}`.toLowerCase().includes(q));
  res.json({ ok: true, items });
}));
app.post('/api/library', api(async (req, res) => {
  const title = String(req.body?.title || '').trim();
  if (!title) throw bad('请输入资料标题');
  const item = {
    id: uid('lib'), title: title.slice(0, 200), content: String(req.body?.content || ''),
    rules: undefined, type: 'note', tags: Array.isArray(req.body?.tags) ? req.body.tags.map(String).slice(0, 12) : [],
    source: 'user', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    published: false, shareToken: null, comments: [], collaborators: [],
  };
  delete item.rules;
  const list = store.library() || [];
  list.unshift(item);
  store.saveLibrary(list);
  emitLibrary();
  res.json({ ok: true, item });
}));
app.post('/api/library/upload', upload.any(), api(async (req, res) => {
  const f = (req.files || [])[0];
  if (!f) throw bad('没有收到文件');
  const libDir = path.join(DATA_HOME, 'files', 'library');
  fs.mkdirSync(libDir, { recursive: true });
  const dest = path.join(libDir, `${uid('lib')}-${safeName(f.originalname)}`);
  fs.copyFileSync(f.path, dest);
  try { fs.unlinkSync(f.path); } catch {}
  const item = {
    id: uid('lib'), title: String(req.body?.title || f.originalname || path.basename(dest)).slice(0, 200),
    content: String(req.body?.content || extractPreview(dest, f.originalname)).slice(0, 30000),
    type: 'file', fileName: f.originalname, filePath: dest, size: fs.statSync(dest).size,
    kind: path.extname(f.originalname).slice(1) || 'file',
    tags: Array.isArray(req.body?.tags) ? req.body.tags : [], source: 'upload',
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    published: false, shareToken: null, comments: [], collaborators: [],
  };
  const list = store.library() || [];
  list.unshift(item);
  store.saveLibrary(list);
  emitLibrary();
  res.json({ ok: true, item });
}));
app.patch('/api/library/:id', api(async (req, res) => {
  const list = store.library() || [];
  const it = list.find((x) => x.id === req.params.id);
  if (!it) throw bad('资料不存在', 404);
  if (req.body?.title != null) it.title = String(req.body.title).trim().slice(0, 200) || it.title;
  if (req.body?.content != null) it.content = String(req.body.content);
  if (Array.isArray(req.body?.tags)) it.tags = req.body.tags.map(String).slice(0, 12);
  it.updatedAt = new Date().toISOString();
  store.saveLibrary(list);
  emitLibrary();
  res.json({ ok: true, item: it });
}));
app.delete('/api/library/:id', api(async (req, res) => {
  const list = store.library() || [];
  const next = list.filter((x) => x.id !== req.params.id);
  if (next.length === list.length) throw bad('资料不存在', 404);
  store.saveLibrary(next);
  emitLibrary();
  res.json({ ok: true });
}));
app.post('/api/library/:id/share', api(async (req, res) => {
  const list = store.library() || [];
  const it = list.find((x) => x.id === req.params.id);
  if (!it) throw bad('资料不存在', 404);
  if (!it.shareToken) it.shareToken = uid('shr');
  it.published = true;
  it.updatedAt = new Date().toISOString();
  store.saveLibrary(list);
  emitLibrary();
  res.json({ ok: true, item: it, url: `${req.protocol}://${req.get('host')}/#/share-library/${it.shareToken}` });
}));
app.post('/api/library/:id/comments', api(async (req, res) => {
  const list = store.library() || [];
  const it = list.find((x) => x.id === req.params.id);
  if (!it) throw bad('资料不存在', 404);
  const content = String(req.body?.content || '').trim();
  if (!content) throw bad('评论内容不能为空');
  it.comments = Array.isArray(it.comments) ? it.comments : [];
  const c = { id: uid('cmt'), author: String(req.body?.author || store.account()?.name || '我'), content: content.slice(0, 2000), createdAt: new Date().toISOString() };
  it.comments.push(c);
  store.saveLibrary(list);
  emitLibrary();
  res.json({ ok: true, comment: c, item: it });
}));
app.post('/api/library/:id/collaborators', api(async (req, res) => {
  const list = store.library() || [];
  const it = list.find((x) => x.id === req.params.id);
  if (!it) throw bad('资料不存在', 404);
  const name = String(req.body?.name || '').trim().slice(0, 60);
  if (!name) throw bad('请输入协作者名称');
  it.collaborators = Array.isArray(it.collaborators) ? it.collaborators : [];
  if (!it.collaborators.some((c) => c.name === name)) it.collaborators.push({ name, role: String(req.body?.role || '可查看'), addedAt: new Date().toISOString() });
  store.saveLibrary(list);
  emitLibrary();
  res.json({ ok: true, item: it });
}));

// ---------------------------------------------------------------------------
// Scheduled tasks
// ---------------------------------------------------------------------------
function emitScheduled() { emitLocal('scheduled-updated', { scheduled: store.scheduled() || [] }); }
app.get('/api/scheduled', api(async (req, res) => res.json({ ok: true, scheduled: store.scheduled() || [] })));
app.post('/api/scheduled', api(async (req, res) => {
  const b = req.body || {};
  if (!String(b.title || '').trim()) throw bad('请输入定时任务名称');
  if (!String(b.prompt || '').trim()) throw bad('请输入任务指令');
  const cron = String(b.cron || '').trim();
  if (!cron) throw bad('请设置执行时间');
  const sch = createScheduled({
    title: b.title, prompt: b.prompt, cron, status: b.status === 'paused' ? 'paused' : 'active',
    modelId: b.modelId, workspace: b.workspace, category: b.category || 'work', notify: b.notify,
  });
  emitScheduled();
  res.json({ ok: true, scheduled: sch });
}));
app.patch('/api/scheduled/:id', api(async (req, res) => {
  const b = req.body || {};
  const patch = {};
  for (const k of ['title', 'prompt', 'cron', 'status', 'modelId', 'workspace', 'notify', 'category']) {
    if (b[k] !== undefined) patch[k] = b[k];
  }
  if (patch.title != null && !String(patch.title).trim()) throw bad('任务名称不能为空');
  const sch = updateScheduled(req.params.id, patch);
  emitScheduled();
  res.json({ ok: true, scheduled: sch });
}));
app.delete('/api/scheduled/:id', api(async (req, res) => {
  removeScheduled(req.params.id);
  emitScheduled();
  res.json({ ok: true });
}));
app.post('/api/scheduled/:id/run', api(async (req, res) => {
  const sch = runScheduledNow(req.params.id);
  const task = createTaskFromSchedule(sch);
  task.running = false;
  saveTask(task);
  broadcastTask(task, { created: true });
  emitScheduled();
  setImmediate(() => { runTask(task.id).catch((e) => console.error('[runScheduledNow]', e)); });
  res.json({ ok: true, task: snapshotTask(task) });
}));
app.post('/api/scheduled/next', api(async (req, res) => {
  const cron = String(req.body?.cron || '');
  const next = computeNextRun(cron);
  if (!next) throw bad('无法解析定时规则，请检查 cron 表达式');
  res.json({ ok: true, nextRunAt: next, label: describeCron(cron) });
}));

// ---------------------------------------------------------------------------
// Notifications / apps / discover / projects / services / custom menus
// ---------------------------------------------------------------------------
app.get('/api/notifications', api(async (req, res) => res.json({ ok: true, notifications: store.notifications() || [] })));
app.post('/api/notifications/read-all', api(async (req, res) => {
  const list = store.notifications() || [];
  for (const n of list) n.read = true;
  store.saveNotifications(list);
  emitLocal('notifications-updated', {});
  res.json({ ok: true });
}));
app.post('/api/notifications/:id/read', api(async (req, res) => {
  const list = store.notifications() || [];
  const n = list.find((x) => x.id === req.params.id);
  if (n) { n.read = true; store.saveNotifications(list); emitLocal('notifications-updated', {}); }
  res.json({ ok: true });
}));
app.delete('/api/notifications/:id', api(async (req, res) => {
  const list = store.notifications() || [];
  store.saveNotifications(list.filter((n) => n.id !== req.params.id));
  emitLocal('notifications-updated', {});
  res.json({ ok: true });
}));

function emitApps() { emitLocal('apps-updated', { apps: store.apps() || [] }); }
app.get('/api/apps', api(async (req, res) => res.json({ ok: true, apps: store.apps() || [] })));
const DEFAULT_APPS = [
  { id: 'moka-hr', name: 'Moka HR', description: '招聘管理与候选人跟进，支持将候选人信息、面试安排同步到对话中。', icon: 'users', color: '#4f8cff' },
  { id: 'tencent-stock', name: '腾讯自选股', description: '查询股票行情、自选股与市场资讯，辅助投资研究与行情跟踪。', icon: 'trending-up', color: '#ff7a45' },
  { id: 'xiaoetong', name: '小鹅通', description: '访问课程、知识店铺与学员数据，快速整理运营资料。', icon: 'book-open', color: '#22b07d' },
  { id: 'fabao-lingjing', name: '法宝灵境', description: '检索法律法规与案例信息，辅助法律检索与合规审查。', icon: 'scale', color: '#7c5cff' },
];
app.post('/api/apps/authorize', api(async (req, res) => {
  const id = String(req.body?.id || '');
  const def = DEFAULT_APPS.find((a) => a.id === id);
  if (!def) throw bad('未知应用');
  const apps = store.apps() || [];
  if (!apps.some((a) => a.id === id)) apps.push({ ...def, authorizedAt: new Date().toISOString() });
  store.saveApps(apps);
  const s = settings();
  if (!s.customMenus.discover.includes(id)) { s.customMenus.discover.push(id); store.saveSettings(s); emitSettings(); }
  emitApps();
  res.json({ ok: true, apps });
}));
app.post('/api/apps/:id/revoke', api(async (req, res) => {
  const id = req.params.id;
  const apps = (store.apps() || []).filter((a) => a.id !== id);
  store.saveApps(apps);
  const s = settings();
  if (Array.isArray(s.customMenus?.discover)) {
    s.customMenus.discover = s.customMenus.discover.filter((x) => x !== id);
    store.saveSettings(s);
    emitSettings();
  }
  emitApps();
  res.json({ ok: true, apps });
}));

app.post('/api/discover/star', api(async (req, res) => {
  const type = String(req.body?.type || '');
  const id = String(req.body?.id || '');
  if (!['expert', 'skill', 'inspiration', 'connector'].includes(type) || !id) throw bad('参数无效');
  const s = settings();
  s.discovered = isPlainObject(s.discovered) ? s.discovered : {};
  s.discovered.stars = isPlainObject(s.discovered.stars) ? s.discovered.stars : {};
  const list = Array.isArray(s.discovered.stars[type]) ? s.discovered.stars[type] : [];
  const idx = list.indexOf(id);
  if (idx >= 0) list.splice(idx, 1); else list.push(id);
  s.discovered.stars[type] = list;
  store.saveSettings(s);
  emitSettings();
  res.json({ ok: true, starred: idx < 0, stars: s.discovered.stars });
}));

app.patch('/api/custom-menus', api(async (req, res) => {
  const b = req.body || {};
  const s = settings();
  const menus = isPlainObject(s.customMenus) ? s.customMenus : { primary: [], discover: [] };
  if (Array.isArray(b.primary)) menus.primary = [...new Set(b.primary.map(String))];
  if (Array.isArray(b.discover)) menus.discover = [...new Set(b.discover.map(String))];
  s.customMenus = menus;
  store.saveSettings(s);
  emitSettings();
  res.json({ ok: true, customMenus: menus });
}));

// Projects
function emitProjects() { emitLocal('projects-updated', { projects: store.projects() || [] }); }
app.get('/api/projects', api(async (req, res) => res.json({ ok: true, projects: store.projects() || [] })));
app.post('/api/projects', api(async (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) throw bad('请输入项目名称');
  const base = path.join(DATA_HOME, 'files', 'projects');
  fs.mkdirSync(base, { recursive: true });
  const dir = path.join(base, `${safeName(name)}-${Date.now().toString(36)}`);
  fs.mkdirSync(dir, { recursive: true });
  const project = {
    id: uid('prj'), name: name.slice(0, 80), description: String(req.body?.description || '').slice(0, 500),
    workspace: dir, color: String(req.body?.color || '#4f8cff'), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
  const list = store.projects() || [];
  list.unshift(project);
  store.saveProjects(list);
  emitProjects();
  res.json({ ok: true, project });
}));
app.patch('/api/projects/:id', api(async (req, res) => {
  const list = store.projects() || [];
  const p = list.find((x) => x.id === req.params.id);
  if (!p) throw bad('项目不存在', 404);
  if (req.body?.name != null) p.name = String(req.body.name).trim().slice(0, 80) || p.name;
  if (req.body?.description != null) p.description = String(req.body.description).slice(0, 500);
  p.updatedAt = new Date().toISOString();
  store.saveProjects(list);
  emitProjects();
  res.json({ ok: true, project: p });
}));
app.delete('/api/projects/:id', api(async (req, res) => {
  const list = store.projects() || [];
  const next = list.filter((x) => x.id !== req.params.id);
  if (next.length === list.length) throw bad('项目不存在', 404);
  store.saveProjects(next);
  emitProjects();
  res.json({ ok: true });
}));

// External services (我的邮箱 / 腾讯文档 / ima / 乐享知识库)
function emitServices() { emitLocal('services-updated', { services: settings().services || {} }); }
app.get('/api/services', api(async (req, res) => res.json({ ok: true, services: settings().services || {} })));
app.put('/api/services/:id', api(async (req, res) => {
  const id = String(req.params.id);
  const allowed = ['email', 'tencent-doc', 'ima', 'lexiang'];
  if (!allowed.includes(id)) throw bad('未知服务');
  const s = settings();
  s.services = isPlainObject(s.services) ? s.services : {};
  const prev = isPlainObject(s.services[id]) ? s.services[id] : {};
  const b = req.body || {};
  const next = { ...prev };
  if (b.connected != null) next.connected = !!b.connected;
  for (const k of ['address', 'imapHost', 'imapPort', 'secure', 'note', 'account', 'spaceId', 'folder']) {
    if (b[k] !== undefined) next[k] = typeof b[k] === 'string' ? b[k].slice(0, 300) : b[k];
  }
  next.updatedAt = new Date().toISOString();
  s.services[id] = next;
  store.saveSettings(s);
  emitServices();
  emitSettings();
  res.json({ ok: true, service: next, simulated: true, message: id === 'email' ? '已保存邮箱连接配置（本机离线模式不会上传账号密码）' : '已保存服务配置（需要对应平台授权后才能在对话中调用）' });
}));

// ---------------------------------------------------------------------------
// Experts / Skills / Connectors
// ---------------------------------------------------------------------------
function emitExperts() { emitLocal('experts-updated', {}); }
app.get('/api/experts', api(async (req, res) => res.json({ ok: true, experts: expertsAll() })));
app.post('/api/experts', api(async (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  if (!name) throw bad('请输入专家名称');
  const systemPrompt = String(b.systemPrompt || '').trim();
  if (!systemPrompt) throw bad('请输入专家设定（系统提示词）');
  const list = store.experts() || [];
  const expert = {
    id: uid('exp'), name: name.slice(0, 40), desc: String(b.desc || b.description || '').slice(0, 200) || '我的自定义专家',
    systemPrompt: systemPrompt.slice(0, 8000), category: '我的专家', tags: Array.isArray(b.tags) ? b.tags.map(String).slice(0, 6) : [],
    usage: 0, color: String(b.color || '#4f8cff'), team: null, builtin: false, mine: true,
    createdAt: new Date().toISOString(),
  };
  list.unshift(expert);
  store.saveExperts(list);
  emitExperts();
  res.json({ ok: true, expert });
}));
app.patch('/api/experts/:id', api(async (req, res) => {
  const list = store.experts() || [];
  const e = list.find((x) => x.id === req.params.id);
  if (!e) throw bad('专家不存在', 404);
  if (e.builtin) throw bad('内置专家不可编辑，可以将其加入我的专家或直接开始任务');
  for (const k of ['name', 'desc', 'systemPrompt']) {
    if (req.body?.[k] != null) e[k] = String(req.body[k]).trim().slice(0, k === 'systemPrompt' ? 8000 : 400);
  }
  if (Array.isArray(req.body?.tags)) e.tags = req.body.tags.map(String).slice(0, 6);
  list[list.indexOf(e)] = e;
  store.saveExperts(list);
  emitExperts();
  res.json({ ok: true, expert: e });
}));
app.delete('/api/experts/:id', api(async (req, res) => {
  const list = store.experts() || [];
  const e = list.find((x) => x.id === req.params.id);
  if (!e) throw bad('专家不存在', 404);
  if (e.builtin) throw bad('内置专家不可删除');
  store.saveExperts(list.filter((x) => x.id !== req.params.id));
  emitExperts();
  res.json({ ok: true });
}));

function emitSkills() { emitLocal('skills-updated', {}); }
app.get('/api/skills', api(async (req, res) => res.json({ ok: true, skills: skillsAll() })));
app.post('/api/skills', api(async (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const instructions = String(b.instructions || '').trim();
  if (!name) throw bad('请输入技能名称');
  if (!instructions) throw bad('请输入技能指令');
  const list = store.skills() || [];
  const skill = {
    id: uid('skl'), name: name.slice(0, 40), desc: String(b.description || b.desc || '').slice(0, 200) || '我的自定义技能',
    instructions: instructions.slice(0, 12000), tags: Array.isArray(b.tags) ? b.tags.map(String).slice(0, 8) : [],
    category: String(b.category || '我的技能'), installed: true, builtin: false, mine: true,
    color: String(b.color || '#4f8cff'), createdAt: new Date().toISOString(),
  };
  list.unshift(skill);
  store.saveSkills(list);
  emitSkills();
  res.json({ ok: true, skill });
}));
app.patch('/api/skills/:id', api(async (req, res) => {
  const list = store.skills() || [];
  const s = list.find((x) => x.id === req.params.id);
  if (!s) throw bad('技能不存在', 404);
  if (s.builtin) {
    if (req.body?.installed != null) s.installed = !!req.body.installed;
  } else {
    for (const k of ['name', 'desc', 'instructions']) {
      if (req.body?.[k] != null) s[k] = String(req.body[k]).trim().slice(0, k === 'instructions' ? 12000 : 400);
    }
    if (Array.isArray(req.body?.tags)) s.tags = req.body.tags.map(String).slice(0, 8);
    if (req.body?.installed != null) s.installed = !!req.body.installed;
  }
  store.saveSkills(list);
  emitSkills();
  res.json({ ok: true, skill: s });
}));
app.delete('/api/skills/:id', api(async (req, res) => {
  const list = store.skills() || [];
  const s = list.find((x) => x.id === req.params.id);
  if (!s) throw bad('技能不存在', 404);
  if (s.builtin) throw bad('内置技能不可删除');
  store.saveSkills(list.filter((x) => x.id !== req.params.id));
  emitSkills();
  res.json({ ok: true });
}));

function emitConnectors() { emitLocal('connectors-updated', {}); }
app.get('/api/connectors', api(async (req, res) => res.json({ ok: true, connectors: connectorsAll() })));
app.post('/api/connectors', api(async (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  if (!name) throw bad('请输入连接器名称');
  const list = store.connectors() || [];
  const c = {
    id: uid('con'), name: name.slice(0, 40), desc: String(b.desc || b.description || '').slice(0, 200) || '自定义连接器',
    category: String(b.category || '自定义'), icon: String(b.icon || 'plug'), color: String(b.color || '#4f8cff'),
    mode: 'local-config', connected: false, configFields: [], builtin: false, mine: true,
    createdAt: new Date().toISOString(),
  };
  list.unshift(c);
  store.saveConnectors(list);
  emitConnectors();
  res.json({ ok: true, connector: c });
}));
app.patch('/api/connectors/:id', api(async (req, res) => {
  const list = store.connectors() || [];
  const c = list.find((x) => x.id === req.params.id);
  if (!c) throw bad('连接器不存在', 404);
  if (!c.builtin) {
    if (req.body?.name != null) c.name = String(req.body.name).trim().slice(0, 40) || c.name;
    if (req.body?.desc != null) c.desc = String(req.body.desc).slice(0, 200);
  }
  if (req.body?.connected != null) c.connected = !!req.body.connected;
  if (req.body?.config != null && typeof req.body.config === 'object') {
    c.config = { ...(c.config || {}) };
    for (const [k, v] of Object.entries(req.body.config)) {
      if (typeof v === 'string') c.config[k] = v.slice(0, 1000);
      else c.config[k] = v;
    }
  }
  c.updatedAt = new Date().toISOString();
  store.saveConnectors(list);
  emitConnectors();
  res.json({ ok: true, connector: c, simulated: true });
}));
app.delete('/api/connectors/:id', api(async (req, res) => {
  const list = store.connectors() || [];
  const c = list.find((x) => x.id === req.params.id);
  if (!c) throw bad('连接器不存在', 404);
  if (c.builtin) throw bad('内置连接器不可删除');
  store.saveConnectors(list.filter((x) => x.id !== req.params.id));
  emitConnectors();
  res.json({ ok: true });
}));

// ---------------------------------------------------------------------------
// Data management / import / export / update / feedback
// ---------------------------------------------------------------------------
function dirSize(dir, maxEntries = 60000) {
  let total = 0; let count = 0;
  const stack = [dir];
  while (stack.length && count < maxEntries) {
    const cur = stack.pop();
    let entries = [];
    try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      count++;
      const full = path.join(cur, e.name);
      if (e.isDirectory()) stack.push(full);
      else if (e.isFile()) { try { total += fs.statSync(full).size; } catch {} }
      if (count >= maxEntries) break;
    }
  }
  return { bytes: total, count };
}
app.get('/api/data/storage', api(async (req, res) => {
  const backups = store.backups() || [];
  const trash = dirSize(path.join(DATA_HOME, 'trash'));
  const ws = dirSize(settings().general?.defaultWorkspace || DEFAULT_WORKSPACE, 30000);
  const files = dirSize(path.join(DATA_HOME, 'files'));
  let tasksBytes = 0; try { tasksBytes = fs.statSync(path.join(DATA_HOME, 'tasks.json')).size; } catch {}
  res.json({
    ok: true,
    dataHome: DATA_HOME,
    workspace: settings().general?.defaultWorkspace || DEFAULT_WORKSPACE,
    tasks: { count: (store.tasks() || []).length, bytes: tasksBytes },
    backups: { count: backups.length, bytes: backups.reduce((a, b) => a + (Number(b.size) || 0), 0) },
    trash, workspaceUsage: ws, libraryFiles: files,
    library: (store.library() || []).length,
    shares: (store.shares() || []).length,
  });
}));
app.post('/api/data/cleanup', api(async (req, res) => {
  const targets = Array.isArray(req.body?.targets) ? req.body.targets : [req.body?.target];
  const done = [];
  for (const t of targets) {
    if (t === 'backups') {
      const bdir = path.join(DATA_HOME, 'backups');
      try { fs.rmSync(bdir, { recursive: true, force: true }); } catch {}
      fs.mkdirSync(bdir, { recursive: true });
      store.saveBackups([]);
      for (const task of store.tasks() || []) for (const c of task.changes || []) c.diff = c.diff ? { ...c.diff, lines: [] } : c.diff;
      done.push('backups');
    } else if (t === 'trash') {
      const tdir = path.join(DATA_HOME, 'trash');
      try { fs.rmSync(tdir, { recursive: true, force: true }); } catch {}
      fs.mkdirSync(tdir, { recursive: true });
      done.push('trash');
    } else if (t === 'tasks') {
      for (const task of store.tasks() || []) { if (isRunning(task.id)) { stopTask(task.id); cancelApprovalsForTask(task.id); } }
      for (const task of [...(store.tasks() || [])]) deleteTask(task.id);
      emitLocal('tasks-cleared', {});
      done.push('tasks');
    } else if (t === 'shares') {
      store.saveShares([]);
      done.push('shares');
    } else if (t === 'feedback') {
      store.saveFeedback([]);
      done.push('feedback');
    }
  }
  audit({ category: '数据管理', action: '清理数据', result: '成功', detail: done.join('、') || '无' }, settings());
  res.json({ ok: true, cleaned: done });
}));
function buildBackup() {
  const s = settings();
  const models = store.models();
  const safeModels = { ...models, list: (models.list || []).map((m) => ({ ...m, apiKey: m.apiKey ? '' : '' })) };
  const payload = {
    format: 'openbuddy-backup', version: APP_VERSION, exportedAt: new Date().toISOString(),
    settings: s, models: safeModels, account: store.account(), tasks: store.tasks(), groups: store.groups(),
    experts: store.experts(), skills: store.skills(), connectors: store.connectors(), library: store.library(),
    memory: store.memory(), scheduled: store.scheduled(), projects: store.projects(), apps: store.apps(),
    shares: store.shares(), notifications: store.notifications(), feedback: store.feedback(),
  };
  const dir = path.join(DATA_HOME, 'files', 'exports');
  fs.mkdirSync(dir, { recursive: true });
  const name = `openbuddy-backup-${todayStr()}.json`;
  const file = path.join(dir, name);
  fs.writeFileSync(file, JSON.stringify(payload, null, 2));
  audit({ category: '数据管理', action: '导出全部数据', result: '成功', detail: name }, s); // s 是 settings() 返回的设置对象
  return { ok: true, path: file, name, size: fs.statSync(file).size, downloadUrl: `/api/files/download?path=${encodeURIComponent(file)}` };
}
const exportHandler = api(async (req, res) => { res.json(buildBackup()); });
app.get('/api/data/export', exportHandler);
app.post('/api/data/export', exportHandler);
app.post('/api/data/import', upload.any(), api(async (req, res) => {
  const f = (req.files || [])[0];
  if (!f) throw bad('请选择要导入的备份文件');
  let payload;
  try { payload = JSON.parse(fs.readFileSync(f.path, 'utf8')); } catch { throw bad('文件格式不正确，请选择 OpenBuddy 导出的 JSON 备份'); }
  try { fs.unlinkSync(f.path); } catch {}
  if (!payload || payload.format !== 'openbuddy-backup') throw bad('不是有效的 OpenBuddy 备份文件');
  let importedTasks = 0;
  const existingTasks = store.tasks() || [];
  const byId = new Map(existingTasks.map((t) => [t.id, t]));
  for (const t of payload.tasks || []) {
    if (!t || !t.id) continue;
    if (!byId.has(t.id)) { existingTasks.push(t); importedTasks++; }
  }
  store.saveTasks(existingTasks);
  const mergeList = (cur, incoming, key = 'id') => {
    const out = [...(cur || [])];
    for (const it of incoming || []) if (it && it[key] && !out.some((x) => x[key] === it[key])) out.push(it);
    return out;
  };
  if (Array.isArray(payload.experts)) store.saveExperts(mergeList(store.experts(), payload.experts));
  if (Array.isArray(payload.skills)) store.saveSkills(mergeList(store.skills(), payload.skills));
  if (Array.isArray(payload.connectors)) store.saveConnectors(mergeList(store.connectors(), payload.connectors));
  if (Array.isArray(payload.groups)) store.saveGroups(mergeList(store.groups(), payload.groups));
  if (Array.isArray(payload.library)) store.saveLibrary(mergeList(store.library(), payload.library));
  if (Array.isArray(payload.projects)) store.saveProjects(mergeList(store.projects(), payload.projects));
  if (Array.isArray(payload.scheduled)) store.saveScheduled(mergeList(store.scheduled(), payload.scheduled));
  if (Array.isArray(payload.apps)) store.saveApps(mergeList(store.apps(), payload.apps));
  if (payload.memory && Array.isArray(payload.memory.items)) {
    const mem = store.memory();
    mem.items = mergeList(mem.items, payload.memory.items);
    store.saveMemory(mem);
  }
  if (payload.settings) {
    const cur = settings();
    // 导入设置时保留本机路径、模型密钥与安全审计日志
    const incoming = payload.settings;
    const keep = {
      general: { defaultWorkspace: cur.general?.defaultWorkspace, autoStart: cur.general?.autoStart },
      security: { auditLog: cur.security?.auditLog || [] },
      services: cur.services,
    };
    const merged = deepMerge(cur, incoming);
    merged.general.defaultWorkspace = keep.general.defaultWorkspace || DEFAULT_WORKSPACE;
    merged.general.autoStart = keep.general.autoStart;
    merged.security.auditLog = keep.security.auditLog;
    merged.services = keep.services;
    store.saveSettings(merged);
    emitSettings();
  }
  emitLocal('library-updated', {}); emitExperts(); emitSkills(); emitConnectors(); emitScheduled();
  emitGroups(); emitProjects(); emitApps(); emitMemory(); emitLocal('notifications-updated', {});
  for (const t of store.tasks() || []) broadcastTask(t);
  audit({ category: '数据管理', action: '导入数据', result: '成功', detail: `导入任务 ${importedTasks} 个` }, settings());
  res.json({ ok: true, importedTasks });
}));

const updateCheckHandler = api(async (req, res) => {
  res.json({ ok: true, current: APP_VERSION, version: APP_VERSION, latest: APP_VERSION, hasUpdate: false, checkedAt: new Date().toISOString(), message: '当前已是最新版本' });
});
app.get('/api/update/check', updateCheckHandler);
app.get('/api/app/check-update', updateCheckHandler);
app.post('/api/feedback', api(async (req, res) => {
  const content = String(req.body?.content || '').trim();
  if (!content) throw bad('请填写反馈内容');
  const list = store.feedback() || [];
  const item = { id: uid('fb'), type: String(req.body?.type || '建议'), content: content.slice(0, 4000), contact: String(req.body?.contact || '').slice(0, 200), status: 'submitted', createdAt: new Date().toISOString() };
  list.unshift(item);
  store.saveFeedback(list.slice(0, 200));
  emitLocal('feedback-updated', {});
  res.json({ ok: true, item });
}));
app.get('/api/feedback', api(async (req, res) => res.json({ ok: true, items: store.feedback() || [] })));

app.post('/api/open-external', api(async (req, res) => {
  const url = String(req.body?.url || '');
  if (!/^https?:\/\//i.test(url)) throw bad('只支持 http/https 链接');
  const mode = settings().general?.linkOpenMode || 'smart';
  if (mode === 'internal') return res.json({ ok: true, mode: 'internal', url });
  try {
    if (process.platform === 'darwin') spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    else if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    else spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  } catch (e) { throw bad(`无法打开链接：${e.message}`); }
  res.json({ ok: true, mode: 'external', url });
}));

// Multer error handler for /api
app.use((err, req, res, next) => {
  if (!err) return next();
  if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ ok: false, error: '文件过大，单个文件最大支持 500MB' });
  return res.status(400).json({ ok: false, error: err?.message || '请求处理失败' });
});

// ---------------------------------------------------------------------------
// Static web app
// ---------------------------------------------------------------------------
if (fs.existsSync(WEB_DIST)) {
  app.use(express.static(WEB_DIST, { index: false, maxAge: 0 }));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(WEB_DIST, 'index.html')));
} else {
  app.get('/', (req, res) => res.type('text/plain; charset=utf-8').send('OpenBuddy API 服务运行中。前端尚未构建：请运行 npm run build:web，或使用 npm run dev 启动开发模式。'));
}
app.use('/api', (req, res) => res.status(404).json({ ok: false, error: '接口不存在' }));

// ---------------------------------------------------------------------------
// Server start
// ---------------------------------------------------------------------------
export function startServer({ port = Number(process.env.PORT) || 3210, host = '127.0.0.1' } = {}) {
  ensureDefaults();
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    server.on('error', reject);
    server.listen(port, host, () => {
      const actualPort = server.address().port;
      const url = `http://${host}:${actualPort}`;
      console.log(`[OpenBuddy] server listening at ${url}`);
      // 启动定时任务调度器（幂等；CLI 与 Electron 入口都生效）
      import('./lib/scheduler.js').then((m) => m.startScheduler()).catch(() => {});
      resolve({ server, port: actualPort, url });
    });
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  startServer().then(({ url }) => {
    console.log(`[OpenBuddy] Web UI: ${url}`);
    import('./lib/scheduler.js').then((m) => m.startScheduler()).catch(() => {});
  }).catch((e) => { console.error('[OpenBuddy] 启动失败：', e); process.exit(1); });
}

export { app, ensureDefaults };
