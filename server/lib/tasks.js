import { store, taskWorkspace } from './store.js';
import { uid, DEFAULT_WORKSPACE } from './defaults.js';
import { emitLocal } from './events.js';

export function makeTitle(text) {
  let t = String(text || '').replace(/\s+/g, ' ').trim();
  t = t.replace(/^(请|帮我|帮忙|麻烦|给我|我想|我要|你能不能|可以)+/g, '').trim();
  t = t.replace(/[。！？!?].*$/, '');
  if (!t) t = '新任务';
  return t.length > 28 ? t.slice(0, 28) + '…' : t;
}

export function newTask(input = {}) {
  const settings = store.settings();
  const models = store.models();
  const now = new Date().toISOString();
  const task = {
    id: uid('task'),
    title: input.title || '新任务',
    category: input.category || 'chat',
    workspace: input.workspace || settings.general.defaultWorkspace || DEFAULT_WORKSPACE,
    model: input.model || (settings.models.assistantModel && settings.models.assistantModel !== 'auto' ? settings.models.assistantModel : models.selected) || 'openbuddy-local',
    planMode: !!input.planMode,
    restricted: !!input.restricted,
    trustStatus: input.trustStatus || 'trusted',
    groupId: input.groupId || null,
    expertId: input.expertId || null,
    skillIds: input.skillIds || [],
    connectorIds: input.connectorIds || [],
    scheduledId: input.scheduledId || null,
    isSubagent: false,
    pinned: false,
    shared: false,
    status: 'idle',
    error: null,
    running: false,
    messages: input.messages || [],
    artifacts: [],
    changes: [],
    preserved: [],
    savedArtifacts: [],
    usage: { credits: 0, tokens: 0 },
    createdAt: now,
    updatedAt: now,
  };
  return task;
}

export function insertTask(task) {
  const list = store.tasks();
  list.unshift(task);
  // 保留上限，避免无限增长：最多 500 个任务
  if (list.length > 500) list.length = 500;
  store.saveTasks(list);
  emitLocal('task-upserted', { taskId: task.id, action: 'created' });
  return task;
}

export function createTask(input = {}) {
  const task = newTask(input);
  insertTask(task);
  try { taskWorkspace(task); } catch {}
  return task;
}

export function getTask(id) {
  return store.tasks().find((t) => t.id === id) || null;
}

export function updateTask(id, updater) {
  const list = store.tasks();
  const i = list.findIndex((t) => t.id === id);
  if (i < 0) return null;
  const cur = list[i];
  const next = typeof updater === 'function' ? (updater(cur) || cur) : { ...cur, ...updater };
  next.updatedAt = new Date().toISOString();
  list[i] = next;
  store.saveTasks(list);
  return next;
}

export function saveTask(task) {
  task.updatedAt = new Date().toISOString();
  const list = store.tasks();
  const i = list.findIndex((t) => t.id === task.id);
  if (i >= 0) list[i] = task; else list.unshift(task);
  store.saveTasks(list);
  return task;
}

export function deleteTask(id) {
  const list = store.tasks();
  const next = list.filter((t) => t.id !== id);
  if (next.length === list.length) return false;
  store.saveTasks(next);
  emitLocal('task-upserted', { taskId: id, action: 'deleted' });
  return true;
}

export function broadcastTask(task, extra = {}) {
  emitLocal('task-updated', { taskId: task.id, task, ...extra });
}

export function createTaskFromSchedule(sch) {
  const settings = store.settings();
  const task = newTask({
    title: sch.title,
    category: 'scheduled',
    workspace: sch.workspace || settings.general.defaultWorkspace || DEFAULT_WORKSPACE,
    model: sch.modelId || undefined,
    scheduledId: sch.id,
  });
  task.messages.push({ id: uid('msg'), role: 'user', content: sch.prompt || sch.title, createdAt: new Date().toISOString(), attachments: [] });
  insertTask(task);
  // 通知
  const ntf = store.notifications();
  ntf.unshift({ id: uid('ntf'), title: '定时任务已开始运行', body: sch.title, createdAt: new Date().toISOString(), read: false, type: 'scheduled', taskId: task.id });
  store.saveNotifications(ntf);
  emitLocal('notifications-updated', {});
  return task;
}

/** 按分类/置顶/更新时间排序 */
export function listTasks() {
  const tasks = store.tasks();
  return [...tasks].sort((a, b) => (Number(b.pinned) - Number(a.pinned)) || (new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt)));
}

/** 合并内置专家、自定义专家和内置技能，返回任务生效的提示词增强。 */
export function taskEnhancements(task) {
  const settings = store.settings();
  const out = { expert: null, skills: [], connectors: [] };
  if (task.expertId) {
    const all = [...store.experts()];
    out.expert = all.find((e) => e.id === task.expertId) || null;
    // 前端「我的专家」自定义专家存在 settings.customExperts
    if (!out.expert) {
      const ce = settings.customExperts?.find?.((e) => e.id === task.expertId);
      if (ce) out.expert = ce;
    }
  }
  const allSkills = [...store.skills(), ...(settings.customSkills || [])];
  out.skills = (task.skillIds || []).map((id) => allSkills.find((s) => s.id === id)).filter(Boolean);
  const allConnectors = [...store.connectors(), ...(settings.customConnectors || [])];
  out.connectors = (task.connectorIds || []).map((id) => allConnectors.find((c) => c.id === id)).filter(Boolean);
  return out;
}
