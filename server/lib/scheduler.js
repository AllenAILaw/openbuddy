import { store } from './store.js';
import { uid } from './defaults.js';
import { emitLocal } from './events.js';

function parseField(field, min, max, dow = false) {
  const vals = new Set();
  for (const part of String(field).split(',')) {
    const stepMatch = part.match(/^(\*|\d+-\d+)\/(\d+)$/);
    let range = part; let step = 1;
    if (stepMatch) { range = stepMatch[1]; step = Number(stepMatch[2]); }
    let a, b;
    if (range === '*') { a = min; b = max; }
    else if (range.includes('-')) { const [x, y] = range.split('-').map(Number); a = x; b = y; }
    else { a = b = Number(range); if (stepMatch) b = max; }
    if (Number.isNaN(a) || Number.isNaN(b) || a < min || b > max || a > b) throw new Error(`无效的 cron 字段：${field}`);
    for (let v = a; v <= b; v += step) vals.add(dow && v === 7 ? 0 : v);
  }
  return vals;
}

export function parseCron(expr) {
  const parts = String(expr || '').trim().split(/\s+/);
  if (parts.length !== 5) throw new Error('cron 表达式需要 5 个字段：分 时 日 月 周');
  return {
    minute: parseField(parts[0], 0, 59),
    hour: parseField(parts[1], 0, 23),
    dom: parseField(parts[2], 1, 31),
    month: parseField(parts[3], 1, 12),
    dow: parseField(parts[4], 0, 7, true),
    raw: parts,
  };
}

function matches(c, d) {
  if (!c.minute.has(d.getMinutes())) return false;
  if (!c.hour.has(d.getHours())) return false;
  if (!c.month.has(d.getMonth() + 1)) return false;
  const domWild = c.raw[2] === '*';
  const dowWild = c.raw[4] === '*';
  const domOk = c.dom.has(d.getDate());
  const dowOk = c.dow.has(d.getDay());
  if (domWild && dowWild) return true;
  if (!domWild && !dowWild) return domOk || dowOk; // 与 Vixie cron 一致：两者均指定时取并集
  return domWild ? dowOk : domOk;
}

export function computeNextRun(expr, from = new Date()) {
  let c;
  try { c = parseCron(expr); } catch { return null; }
  const d = new Date(from.getTime());
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() + 1);
  const limit = 366 * 24 * 60 * 2; // 最长搜索两年
  for (let i = 0; i < limit; i++) {
    if (matches(c, d)) return d.toISOString();
    d.setMinutes(d.getMinutes() + 1);
  }
  return null;
}

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
export function describeCron(expr) {
  try {
    const c = parseCron(expr);
    const pad = (n) => String(n).padStart(2, '0');
    if (c.raw[0] === '*' && c.raw[1] === '*') return '每分钟';
    if (c.raw[0].startsWith('*/')) return `每 ${c.raw[0].slice(2)} 分钟`;
    const minute = [...c.minute][0]; const hour = [...c.hour][0];
    if (c.raw[1] === '*') return `每小时第 ${minute} 分`;
    const time = `${pad(hour)}:${pad(minute)}`;
    if (c.raw[2] === '*' && c.raw[3] === '*' && c.raw[4] === '*') return `每天 ${time}`;
    if (c.raw[2] === '*' && c.raw[3] === '*' && c.raw[4] !== '*') return `每周${[...c.dow].sort().map((d) => WEEK[d]).join('、')} ${time}`;
    if (c.raw[4] === '*' && c.raw[3] === '*') return `每月 ${[...c.dom].join('、')} 日 ${time}`;
    if (c.raw[4] === '*' && c.raw[2] === '*' && c.raw[3] === '*') return `每天 ${time}`;
    return `${expr}`;
  } catch { return expr || '未设置时间'; }
}

let timer = null;
let ticking = false;

async function tick() {
  if (ticking) return;
  ticking = true;
  try {
    const now = new Date();
    const list = store.scheduled();
    let changed = false;
    for (const sch of list) {
      if (sch.status !== 'active') continue;
      if (!sch.nextRunAt) { sch.nextRunAt = computeNextRun(sch.cron, now); changed = true; continue; }
      if (new Date(sch.nextRunAt) <= now) {
        sch.lastRunAt = now.toISOString();
        sch.nextRunAt = computeNextRun(sch.cron, now);
        changed = true;
        store.saveScheduled(list);
        const { createTaskFromSchedule } = await import('./tasks.js');
        const task = createTaskFromSchedule(sch);
        const { runTask } = await import('./agent.js');
        runTask(task.id).catch((e) => console.error('[scheduler] run task failed:', e));
        emitLocal('task-updated', { taskId: task.id, task, created: true });
      }
    }
    if (changed) { store.saveScheduled(list); emitLocal('scheduled-updated', {}); }
  } catch (e) {
    console.error('[scheduler] tick error:', e);
  } finally { ticking = false; }
}

export function startScheduler() {
  if (timer) return;
  timer = setInterval(() => { tick().catch(() => {}); }, 15000);
  setTimeout(() => { tick().catch(() => {}); }, 1500);
}

export function stopScheduler() { if (timer) clearInterval(timer); timer = null; }

export function createScheduled(input) {
  const list = store.scheduled();
  const cron = String(input.cron || '0 9 * * *').trim();
  const next = computeNextRun(cron);
  if (!next) throw new Error('无法解析定时规则，请检查 cron 表达式');
  const sch = {
    id: uid('sch'),
    title: String(input.title || '未命名定时任务').slice(0, 120),
    prompt: String(input.prompt || input.title || ''),
    cron,
    scheduleLabel: describeCron(cron),
    status: input.status === 'paused' ? 'paused' : 'active',
    recommended: false,
    createdAt: new Date().toISOString(),
    lastRunAt: null,
    nextRunAt: next,
    modelId: input.modelId || store.models().selected || 'openbuddy-local',
    workspace: input.workspace || '',
    category: input.category || 'work',
    notify: input.notify !== false,
  };
  list.unshift(sch);
  store.saveScheduled(list);
  return sch;
}

export function updateScheduled(id, patch) {
  const list = store.scheduled();
  const i = list.findIndex((s) => s.id === id);
  if (i < 0) throw new Error('定时任务不存在');
  const sch = list[i];
  if (patch.cron && patch.cron !== sch.cron) {
    const next = computeNextRun(patch.cron);
    if (!next) throw new Error('无法解析定时规则，请检查 cron 表达式');
    sch.cron = patch.cron; sch.nextRunAt = next; sch.scheduleLabel = describeCron(patch.cron);
  }
  if (patch.title != null) sch.title = String(patch.title).slice(0, 120);
  if (patch.prompt != null) sch.prompt = String(patch.prompt);
  if (patch.status === 'active' || patch.status === 'paused') {
    sch.status = patch.status;
    if (sch.status === 'active' && !sch.nextRunAt) sch.nextRunAt = computeNextRun(sch.cron);
  }
  if (patch.modelId) sch.modelId = patch.modelId;
  if (patch.workspace != null) sch.workspace = patch.workspace;
  if (patch.notify != null) sch.notify = !!patch.notify;
  if (patch.category) sch.category = patch.category;
  store.saveScheduled(list);
  return sch;
}

export function removeScheduled(id) {
  const list = store.scheduled();
  const next = list.filter((s) => s.id !== id);
  if (next.length === list.length) throw new Error('定时任务不存在');
  store.saveScheduled(next);
  return true;
}

export function runScheduledNow(id) {
  const list = store.scheduled();
  const sch = list.find((s) => s.id === id);
  if (!sch) throw new Error('定时任务不存在');
  sch.lastRunAt = new Date().toISOString();
  store.saveScheduled(list);
  return sch;
}
