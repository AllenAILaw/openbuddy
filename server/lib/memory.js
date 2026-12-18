import { store } from './store.js';
import { uid } from './defaults.js';
import { emitLocal } from './events.js';

const MEMORY_PATTERNS = [
  /(?:记住|请记住|你要记住|帮我记住)[：:，,\s]*(.{4,200})/,
  /(?:以后|今后|往后)(?:请|都|要|每次|一律)?\s*(.{4,200})/,
  /我的(?:偏好|习惯|要求|原则)是[：:，,\s]*(.{4,200})/,
  /\b(?:remember that|remember to|from now on)\b[：:，,\s]*(.{4,200})/i,
];

export function extractMemoryCandidates(text) {
  const out = [];
  const t = String(text || '').trim();
  for (const re of MEMORY_PATTERNS) {
    const m = t.match(re);
    if (m && m[1]) {
      let fact = m[1].trim().replace(/^[，,。.\s]+|[，,。.\s]+$/g, '');
      if (fact.length >= 4 && !/^(帮我|给我|写|生成|做|把|查|搜索|翻译|总结)/.test(fact)) out.push(fact);
      break;
    }
  }
  return [...new Set(out)];
}

export function addMemoryItem(content, meta = {}) {
  const mem = store.memory();
  const norm = String(content || '').trim();
  if (!norm) return null;
  if ((mem.items || []).some((i) => i.content === norm)) return null;
  const item = {
    id: uid('mem'), content: norm,
    source: meta.source || 'manual', taskId: meta.taskId || null,
    type: meta.type || 'preference',
    createdAt: new Date().toISOString(),
  };
  mem.items = mem.items || [];
  mem.items.unshift(item);
  store.saveMemory(mem);
  emitLocal('memory-updated', { item });
  return item;
}

/** 对话结束后从用户消息中自动提取“记住…”类长期记忆。 */
export function captureMemoryFromTask(task) {
  if (!task?.messages) return [];
  const userMsgs = task.messages.filter((m) => m.role === 'user');
  const added = [];
  for (const m of userMsgs.slice(-4)) {
    for (const fact of extractMemoryCandidates(m.content)) {
      const item = addMemoryItem(fact, { source: 'auto', taskId: task.id });
      if (item) added.push(item);
    }
  }
  return added;
}

/** 生成注入系统提示词的用户画像文本。 */
export function buildMemoryText(settings) {
  const lines = [];
  const p = settings.personalization || {};
  if (p.nickname) lines.push(`用户昵称：${p.nickname}`);
  if (p.buddyName) lines.push(`用户希望你被称作：${p.buddyName}`);
  if (p.persona) lines.push(`用户设定的你的角色：${p.persona}`);
  if (p.replyStyle && p.replyStyle !== 'default') lines.push(`回复风格偏好：${{ concise: '简洁直接', detailed: '详尽完整', warm: '温暖友好', professional: '专业正式', humorous: '幽默轻松' }[p.replyStyle] || p.replyStyle}`);
  if (p.instructions) lines.push(`用户自定义指令：\n${p.instructions}`);
  if (p.longTermMemory) lines.push(`用户补充画像：\n${p.longTermMemory}`);
  const mem = store.memory();
  if (mem.items?.length) {
    lines.push('长期记忆（用户希望你在后续对话中记住的事实与偏好）：');
    for (const it of mem.items.slice(0, 40)) lines.push(`- [${it.type || '记忆'}] ${it.content}`);
  }
  return lines.join('\n');
}

/** 夜间整理：合并近 48 小时对话中重复/明显过期的记忆。此处做保守去重。 */
export function nightlyMemoryCleanup() {
  const mem = store.memory();
  const seen = new Set(); const next = [];
  for (const it of mem.items || []) {
    const key = it.content.replace(/\s+/g, '').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key); next.push(it);
  }
  mem.items = next;
  mem.lastNightlyRun = new Date().toISOString();
  store.saveMemory(mem);
  return mem;
}
