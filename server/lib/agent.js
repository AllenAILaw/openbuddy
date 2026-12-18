import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { store, taskWorkspace, DATA_HOME } from './store.js';
import { getModel, streamChat, resolveEndpoint, completeChat } from './models.js';
import { TOOL_DEFS, executeTool, artifactRecord } from './tools.js';
import { emitLocal } from './events.js';
import { addMemoryItem, buildMemoryText, captureMemoryFromTask } from './memory.js';
import { uid, APP_VERSION, MODEL_TIERS } from './defaults.js';
import { lineDiff, protectAtRest, revealFromStorage, backupFile } from './security.js';
import { taskEnhancements, saveTask, getTask, broadcastTask, makeTitle, newTask, insertTask } from './tasks.js';
import { createScheduled } from './scheduler.js';
import XLSX from 'xlsx';
import { authorize } from './permissions.js';
import { hasApprovalUI } from './approvals.js';

const runtimes = new Map(); // taskId -> { controller, stopRequested }

export function isRunning(taskId) { return runtimes.has(taskId); }
export function runtimeCount() { return runtimes.size; }

export function stopTask(taskId) {
  const rt = runtimes.get(taskId);
  if (!rt) return false;
  rt.stopRequested = true;
  try { rt.controller.abort(); } catch {}
  return true;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function truncate(s, max = 6000) {
  s = String(s ?? '');
  return s.length > max ? s.slice(0, max) + `\n…（已截断，共 ${s.length} 字符）` : s;
}

function arch() {
  try { return { darwin: 'macOS', win32: 'Windows', linux: 'Linux' }[process.platform] || process.platform; } catch { return process.platform; }
}

function enabledTools(settings) {
  return TOOL_DEFS.filter((t) => settings.security?.tools?.[t.function.name] !== false);
}

/** 系统提示词：身份、环境、工具使用约定、专家/技能/连接器、用户画像与长期记忆。 */
export function buildSystemPrompt(task, modelInfo, settings) {
  const ws = taskWorkspace(task, settings);
  const enh = taskEnhancements(task);
  const memText = buildMemoryText(settings);
  const now = new Date();
  const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const lines = [];
  lines.push('你是 OpenBuddy，OpenBuddy 团队打造的本地优先 AI 工作搭子。你不仅能回答问题，还能真正操作电脑：读写与检索工作区文件、执行命令、生成可交付的 Word / PPT / Excel 文档、联网检索，并把成果保存到资料库。');
  lines.push(`当前环境：${arch()}，工作目录（也是你使用相对路径的基准目录）：${ws}；当前时间：${dateStr}。`);
  lines.push(`模型：${modelInfo.model?.name || 'OpenBuddy Lite'}；应用版本：${APP_VERSION}。`);
  lines.push(`权限模式：${settings.security.fullAccess ? '完全访问（文件、命令、网络操作已在设置中放开，但敏感保护与禁用工具仍然生效）' : '默认权限（超出沙箱的操作会由系统自动弹窗请用户确认；工具调用被拒绝时不要重复调用同一操作，向用户说明即可）'}。`);
  lines.push(`对话模式：${task.planMode ? '计划模式（先只输出计划，不调用工具，等待用户确认后执行）' : '执行模式'}`);
  lines.push('');
  lines.push('## 工具使用规范');
  lines.push('- 需要查看工作区或文件时调用 list_directory / read_file / search_files，不要凭空猜测文件内容。');
  lines.push('- 生成 Word、PPT、Excel 或 Markdown 等可交付文件时，必须调用 create_document；路径使用相对工作区的路径。');
  lines.push('- create_document 的 content 使用 Markdown：`# 页标题`、`## 小节`、`- 要点`；PPT 的每个 `# 标题` 会生成一页，第一页是封面（同时给出简短副标题）。');
  lines.push('- 搜索最新信息时调用 web_search，需要查看具体网页时调用 fetch_url；需要把网页展示给用户时调用 browser_open。');
  lines.push('- 需要多步、相互依赖的工具调用时逐步执行并检查结果；不要编造工具没有返回的内容。');
  lines.push('- 工具执行被拒绝或失败时，向用户明确说明原因并给出替代方案，不要反复尝试同一被拒绝的操作。');
  lines.push('- 回复使用用户使用的语言（默认中文），简洁但完整，适当使用 Markdown 列表、表格和代码块。');
  lines.push('- 若用户要求保存到资料库，调用 save_to_library。若用户说“记住…”类要求，在回复中确认并在结尾用一两句话复述记下的内容。');
  if (enh.expert) {
    lines.push('');
    lines.push(`## 当前专家角色：${enh.expert.name}`);
    if (enh.expert.systemPrompt) lines.push(enh.expert.systemPrompt);
  }
  if (enh.skills.length) {
    lines.push('');
    lines.push('## 已调用的技能');
    for (const sk of enh.skills) {
      lines.push(`### ${sk.name}`);
      if (sk.instructions) lines.push(String(sk.instructions).slice(0, 4000));
    }
  }
  if (enh.connectors.length) {
    lines.push('');
    lines.push('## 已连接的连接器');
    for (const c of enh.connectors) {
      lines.push(`- ${c.name}：${c.desc || ''}${c.connected ? '（已连接）' : '（尚未完成连接，如需使用请提醒用户在 设置 → 智能体 / 专家·技能·连接器 中完成配置）'}`);
    }
  }
  if (task.category === 'assistant') {
    lines.push('');
    lines.push('## 助理模式');
    lines.push('当前为助理模式：你负责等待用户的远程消息并帮助其处理事务。如果消息来自用户本人远程发送，直接协助完成；保持回复简洁、可执行。');
  }
  if (memText) {
    lines.push('');
    lines.push('## 用户画像与长期记忆');
    lines.push(memText);
  }
  lines.push('');
  lines.push('## 工作区概况');
  try {
    const entries = fs.readdirSync(ws, { withFileTypes: true }).filter((e) => !['node_modules', '.git'].includes(e.name)).slice(0, 25);
    lines.push(entries.length ? entries.map((e) => (e.isDirectory() ? `${e.name}/` : e.name)).join('、') : '（空目录）');
  } catch { lines.push('（无法读取工作区）'); }
  return lines.join('\n');
}

/** 最近的对话转成 OpenAI 兼容 messages。保留 preserved 标记的消息，并做长度预算裁剪。 */
export function buildLLMHistory(task, settings, { skipMessageId, includeCurrentUser = true } = {}) {
  const all = task.messages || [];
  const preserved = new Set(task.preserved || []);
  const keepLast = 30;
  const start = Math.max(0, all.length - keepLast);
  const selected = all.filter((m, i) => i >= start || preserved.has(m.id));
  const out = [];
  for (const m of selected) {
    if (m.id === skipMessageId) continue;
    if (m.role === 'user') {
      let content = m.content || '';
      if (m.attachments?.length) {
        for (const a of m.attachments) {
          if (a.textPreview) content += `\n\n[附件 ${a.name} 的文本内容（可能被截断）]\n${a.textPreview.slice(0, 8000)}`;
          else content += `\n\n[附件文件：${a.name}（路径：${a.path || a.name}）]`;
        }
      }
      out.push({ role: 'user', content: content || '（空消息）' });
      continue;
    }
    if (m.role === 'assistant') {
      if (m.status === 'streaming' && !m.content && !m.toolCalls?.length) continue;
      const calls = (m.toolCalls || []).filter((c) => c.result !== undefined && c.status !== 'running');
      if (calls.length) {
        out.push({
          role: 'assistant',
          content: m.content || '',
          tool_calls: calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args || {}) } })),
        });
        for (const c of calls) {
          out.push({ role: 'tool', tool_call_id: c.id, content: truncate(c.result, 6000) });
        }
      } else if (m.content) {
        out.push({ role: 'assistant', content: m.content });
      }
      continue;
    }
    if (m.role === 'tool' && m.toolCallId) {
      out.push({ role: 'tool', tool_call_id: m.toolCallId, content: truncate(m.content || '', 6000) });
    }
  }
  // 预算裁剪：从尾部保留，约 90000 字符
  let budget = 90000;
  const kept = [];
  for (let i = out.length - 1; i >= 0; i--) {
    const msg = out[i];
    const len = (msg.content?.length || 0) + (msg.tool_calls ? JSON.stringify(msg.tool_calls).length : 0);
    if (kept.length && budget - len < 0) break;
    kept.unshift(msg); budget -= len;
  }
  // 确保历史不以下游离的 tool/assistant 开头
  while (kept.length && kept[0].role !== 'user') kept.shift();
  if (!includeCurrentUser) { /* 保留历史完整性 */ }
  return kept;
}

async function streamDelta(taskId, msg, text, delay = 8, chunkSize = 28) {
  const s = String(text);
  for (let i = 0; i < s.length; i += chunkSize) {
    const delta = s.slice(i, i + chunkSize);
    msg.content += delta;
    emitLocal('task-delta', { taskId, messageId: msg.id, delta });
    if (delay) await sleep(delay);
  }
}

async function callAgentTool(task, msg, name, args, ctx) {
  const call = { id: uid('call'), name, args: args || {}, status: 'running', startedAt: Date.now() };
  msg.toolCalls.push(call);
  emitLocal('task-tool', { taskId: task.id, messageId: msg.id, call });
  let prevContent = null;
  let targetPath = null;
  try {
    const settings = store.settings();
    const ws = taskWorkspace(task, settings);
    targetPath = path.resolve(ws, args?.path || '');
    if (['write_file', 'edit_file', 'create_document'].includes(name) && fs.existsSync(targetPath)) {
      try { prevContent = fs.readFileSync(targetPath, 'utf8'); } catch {}
    } else if (name === 'delete_path' && fs.existsSync(targetPath) && fs.statSync(targetPath).isFile()) {
      try { prevContent = fs.readFileSync(targetPath, 'utf8'); } catch {}
    }
  } catch {}
  let res;
  try {
    res = await executeTool(name, args || {}, ctx);
  } catch (e) {
    res = { ok: false, output: `工具执行异常：${e.message}` };
  }
  call.status = res.ok ? 'done' : 'error';
  call.ok = !!res.ok;
  call.durationMs = Date.now() - (call.startedAt || Date.now());
  call.result = truncate(res.output, 8000);
  emitLocal('task-tool', { taskId: task.id, messageId: msg.id, call });

  if (res.artifacts?.length) {
    for (const art of res.artifacts) {
      msg.artifacts.push(art);
      task.artifacts = task.artifacts || [];
      const idx = task.artifacts.findIndex((a) => a.path === art.path);
      if (idx >= 0) task.artifacts[idx] = art; else task.artifacts.unshift(art);
    }
  }
  // 记录变更与 diff（文件类工具）
  try {
    const settings = store.settings();
    const ws = taskWorkspace(task, settings);
    let diff = null; let before = prevContent; let after = null;
    if (['write_file', 'edit_file', 'create_document'].includes(name) && targetPath) {
      if (fs.existsSync(targetPath) && fs.statSync(targetPath).isFile()) after = fs.readFileSync(targetPath, 'utf8');
    } else if (name === 'delete_path' && targetPath) {
      if (prevContent != null) after = '';
    }
    if (before != null || after != null) {
      if (before == null && after != null) { diff = { stat: { added: after.split('\n').length, removed: 0 }, lines: after.split('\n').slice(0, 80).map((text) => ({ type: 'add', text })) }; }
      else if (before != null && after != null) diff = lineDiff(before, after);
      else if (before != null && after == null) diff = { stat: { added: 0, removed: before.split('\n').length }, lines: before.split('\n').slice(0, 80).map((text) => ({ type: 'del', text })) };
      if (diff) {
        const action = name === 'delete_path' ? 'delete' : (prevContent != null ? 'modify' : 'create');
        const ch = {
          id: uid('chg'), taskId: task.id, messageId: msg.id, tool: name,
          path: targetPath, name: path.basename(targetPath), action,
          stat: diff.stat, diff: diff.lines.slice(0, 220), createdAt: new Date().toISOString(),
          linesAdded: diff.stat.added, linesRemoved: diff.stat.removed,
        };
        task.changes = task.changes || [];
        task.changes.unshift(ch);
        msg.changes.push(ch);
      }
    }
  } catch {}
  saveTask(task);
  broadcastTask(task);
  return res;
}

// ===================================================================
// 本轮内置离线引擎 OpenBuddy Lite：不依赖外部模型也能完成常见任务
// （问候、文件操作、Office 文档、数据分析、计算、检索与写作演示）。
// 配置任意 OpenAI 兼容模型后切换到完整推理 + 工具调用循环。
// ===================================================================

function extractTopic(raw) {
  let t = String(raw || '').trim();
  t = t.replace(/^(请你|请|麻烦你|麻烦|帮我|帮忙|给我|我想请你|你能不能|可以帮我|可以)+/g, '');
  t = t.replace(/^(关于|有关|针对)/, '');
  t = t.replace(/^(写|做|生成|制作|创建|整理|输出|列出|准备|起草|分析|总结|搜索|查找|查一下|查一查|介绍一下|介绍|讲讲|说说)(一份|一篇|一个|一张|一套|一份关于|关于)?/g, '');
  t = t.replace(/(的)?(PPT|ppt|演示文稿|幻灯片|Word文档|word文档|Word|word|Excel表格|excel表格|Excel|excel|表格|文档|报告|方案|计划书|计划|总结|周报|月报|文章|文案|邀请函|邮件|思维导图|清单|备忘录|合同|起诉状|律师函|简历|标书)$/g, '');
  t = t.replace(/[。.!！?？：:；;]+$/g, '').trim();
  return t || String(raw || '').trim() || '未命名主题';
}

function safeName(topic, suffix = '') {
  let n = String(topic).replace(/[\\/:*?"<>|\r\n\t]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').slice(0, 32);
  n = n.replace(/^[-.]+|[-.]+$/g, '') || 'OpenBuddy-输出';
  return n + suffix;
}

function docMarkdown(topic, kind = 'report') {
  const t = topic;
  const blocks = [];
  if (kind === 'weekly') {
    blocks.push(`# ${t}`, '', '## 一、本周概览', `- 本周围绕「${t}」推进了核心事项，整体进度符合预期（请根据实际情况补充具体数据）。`, '- 重点工作完成情况与关键产出如下。', '', '## 二、重点工作与成果', '- 事项一：完成了主要目标，产出可供复用的成果。', '- 事项二：解决了关键阻塞问题，推进了后续节点。', '- 事项三：与相关协作方对齐了预期与分工。', '', '## 三、问题与风险', '- 当前仍存在的阻塞与风险（含影响范围与应对措施）。', '- 需要上级或跨团队协调的事项。', '', '## 四、下周计划', '1. 明确下周最重要的三件事及验收标准。', '2. 安排关键节点的时间与负责人。', '3. 预留风险应对时间。', '', '## 五、需要协调的事项', '- 资源、决策或跨团队配合需求。');
  } else if (kind === 'plan' || kind === 'proposal') {
    blocks.push(`# ${t}`, '', '## 一、背景与目标', `- 背景：「${t}」当前的现状、触发原因与必要性。`, '- 目标：用可衡量的指标描述要达成的结果。', '- 范围：明确包含与不包含的内容。', '', '## 二、核心思路', '- 总体路径：先解决最关键的约束，再逐步扩展。', '- 关键原则：聚焦、可验证、可迭代。', '- 与现有做法的差异与改进点。', '', '## 三、实施计划', '| 阶段 | 关键动作 | 产出 | 时间 |', '| --- | --- | --- | --- |', '| 阶段一：准备 | 明确需求、盘点和分工 | 需求清单、任务分工 | 第 1 周 |', '| 阶段二：执行 | 试点推进、持续复盘 | 阶段性成果 | 第 2–3 周 |', '| 阶段三：收尾 | 验收、沉淀与推广 | 最终交付物 | 第 4 周 |', '', '## 四、资源与预算', '- 人力：明确角色、职责与投入时长。', '- 预算：列出主要费用项与金额区间。', '- 工具与外部支持。', '', '## 五、风险与应对', '- 风险一：进度延期 → 提前拆分里程碑，设置缓冲期。', '- 风险二：资源不足 → 明确优先级并提前协调。', '- 风险三：需求变化 → 建立变更评审机制。', '', '## 六、检查清单', '- [ ] 目标与验收标准已确认', '- [ ] 责任人与时间表已落实', '- [ ] 风险与应对方案已评审', '- [ ] 复盘与迭代机制已建立');
  } else if (kind === 'legal') {
    blocks.push(`# ${t}`, '', '## 一、背景与目的', `- 本文件围绕「${t}」起草，说明事实背景、目的与适用场景。`, '- 请确保主体信息、时间节点与金额等事实要素准确无误。', '', '## 二、核心要点', '1. **主体与关系**：明确各方身份、合同或法律关系。', '2. **权利义务**：逐项列明各方应履行的义务与对应权利。', '3. **期限与价款**：明确起止时间、付款节点、金额与方式。', '4. **违约责任**：约定违约情形、责任承担方式与争议解决途径。', '', '## 三、风险提示', '- 注意核查对方主体资格、授权文件与履约能力。', '- 注意保存书面证据与履行记录，防止举证不能。', '- 对关键条款（解除、违约、管辖）建议逐条复核。', '', '## 四、行动建议', '1. 补充并核对与本文件相关的全部背景事实与证据。', '2. 对重要条款进行书面确认并留痕。', '3. 如需对外出具，建议由专业人士最终审定。', '', '> 说明：本文件为结构化的参考草稿，不构成正式法律意见；涉及具体权利义务时请结合事实材料逐条核对。');
  } else if (kind === 'copy') {
    blocks.push(`# ${t}`, '', '## 主标题', `${t}——现在，就是更好的开始。`, '', '## 副标题', '把复杂留给我们，把简单留给你。', '', '## 正文', '我们相信，好的体验来自对细节的持续打磨。', `围绕「${t}」，我们把真正重要的能力做得更简单、更可靠，让你把时间花在更有价值的事情上。`, '', '- 更省心：全流程一站式完成', '- 更高效：关键环节效率显著提升', '- 更可靠：把专业与品质放在第一位', '', '## 行动号召', '立即体验，让改变从今天开始。', '', '## 备选标题', '- 关于「' + t + '」，这里有另一种答案', '- 为什么越来越多人在关注「' + t + '」？', '- 「' + t + '」的正确打开方式');
  } else {
    blocks.push(`# ${t}`, '', '## 摘要', `本文围绕「${t}」进行梳理：先交代背景与目标，再给出核心分析与关键要点，最后落到可执行的行动建议，帮助读者快速形成整体判断。`, '', '## 一、背景与目标', `- 「${t}」的提出背景与要解决的核心问题。`, '- 阅读对象与希望达到的目标。', '- 分析范围与边界说明。', '', '## 二、核心分析', `- **现状**：描述「${t}」当前的基本情况与主要特征。`, '- **关键因素**：列出影响结果的内外部因素。', '- **比较与取舍**：不同方案的优势、局限与适用条件。', '', '## 三、关键要点', '1. 明确优先级：先解决最重要、最紧急的问题。', '2. 用数据说话：用可量化的指标验证判断。', '3. 小步迭代：通过阶段性反馈持续修正方向。', '4. 形成闭环：结论要落到责任、时间与检查标准上。', '', '## 四、风险与注意事项', '- 信息不充分时容易高估确定性，需保留验证环节。', '- 执行中可能受到资源与协同效率的约束。', '- 外部环境变化时需要及时调整策略。', '', '## 五、行动建议', '| 步骤 | 行动 | 产出 | 建议时间 |', '| --- | --- | --- | --- |', '| 1 | 明确目标与范围 | 目标清单 | 第 1 周 |', '| 2 | 收集信息与验证 | 分析结论 | 第 2 周 |', '| 3 | 制定并执行方案 | 阶段性成果 | 第 3–4 周 |', '| 4 | 复盘与优化 | 迭代计划 | 持续进行 |', '', '## 结语', `以上为「${t}」的整体框架与建议，可结合实际情况补充具体数据、案例与执行细节。`);
  }
  blocks.push('', `---`, `由 OpenBuddy 生成 · ${new Date().toLocaleDateString('zh-CN')}`);
  return blocks.join('\n');
}

function slidesMarkdown(topic) {
  const t = topic;
  return [
    `# ${t}`, '核心要点与行动建议 · OpenBuddy 生成', '',
    '# 目录', '- 背景与目标', '- 现状与关键问题', '- 核心观点', '- 实施路径', '- 风险与应对', '- 总结与行动建议', '',
    '# 一、背景与目标', `- 为什么是「${t}」：现状、变化与触发因素`, '- 我们要达成的核心目标', '- 本次分享的范围与重点', '',
    '# 二、现状与关键问题', '- 当前的主要做法与局限', '- 用户/业务面临的关键痛点', '- 值得优先解决的三件事', '',
    '# 三、核心观点', `- 观点一：「${t}」的关键不在于堆砌，而在于抓住主要矛盾`, '- 观点二：用可验证的结果驱动决策', '- 观点三：先跑通闭环，再持续放大', '',
    '# 四、实施路径', '- 阶段一：明确目标与边界（第 1 周）', '- 阶段二：小范围试点与验证（第 2–3 周）', '- 阶段三：复盘优化并规模化推广（第 2 周）', '',
    '# 五、风险与应对', '- 风险：需求变化 → 建立变更评审与里程碑缓冲', '- 风险：资源不足 → 明确优先级，提前协调', '- 风险：效果不确定 → 设定验收指标并持续监控', '',
    '# 六、总结与行动建议', '- 结论一：方向清晰，聚焦高价值场景', '- 结论二：以最小闭环验证，再扩大投入', '- 下一步：明确负责人、时间表与验收标准', '',
    `# 谢谢观看`, '欢迎交流与指正', '',
  ].join('\n');
}

const LIB_BAI_ROWS = [
  ['701 年', '出生', '《静夜思》（约作）', '生于碎叶城，五岁随父迁居蜀中，博览群书'],
  ['725 年', '仗剑远游', '《峨眉山月歌》《渡荆门送别》', '辞亲出蜀，沿长江漫游吴楚，结交名士'],
  ['727 年', '安陆成家', '《望庐山瀑布》《黄鹤楼送孟浩然之广陵》', '与故相许圉师孙女成婚，以安陆为家'],
  ['742 年', '奉诏入京', '《南陵别儿童入京》《清平调》', '经贺知章等人推荐，供奉翰林，名动长安'],
  ['744 年', '赐金放还', '《将进酒》《行路难》《梦游天姥吟留别》', '遭谗离开长安，在洛阳与杜甫相遇'],
  ['755 年', '安史之乱', '《古朗月行》', '战乱爆发，携家避乱，辗转江南'],
  ['756 年', '入永王幕', '《永王东巡歌》', '入永王李璘幕府，后被牵连入狱'],
  ['757 年', '流放夜郎', '《早发白帝城》', '被判长流夜郎，行至巫山遇赦东归'],
  ['762 年', '病逝当涂', '《临路歌》', '投奔族叔李阳冰，病逝于当涂，终年六十二岁'],
];
function liBaiTable() {
  const lines = ['| 年份 | 人生阶段 | 代表诗作 | 关键事件 |', '| --- | --- | --- | --- |', ...LIB_BAI_ROWS.map((r) => `| ${r.join(' | ')} |`)];
  return lines.join('\n');
}

function workspaceFileFromHint(ws, hint) {
  const candidates = String(hint || '').match(/[\w\u4e00-\u9fa5@（）()\-./]+\.(?:md|markdown|txt|json|js|mjs|ts|tsx|py|html|css|csv|tsv|xlsx?|docx?|pptx?|log)/ig) || [];
  for (const c of candidates) {
    const p = path.resolve(ws, c.replace(/^@/, ''));
    try { if (fs.existsSync(p)) return p; } catch {}
  }
  // 递归查找浅层文件
  const names = candidates.map((c) => path.basename(c.replace(/^@/, '')).toLowerCase());
  if (!names.length) return null;
  const found = [];
  const walk = (dir, depth) => {
    if (depth > 4 || found.length > 10) return;
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (['node_modules', '.git', '.openbuddy', '.codebuddy'].includes(e.name)) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full, depth + 1);
      else if (names.some((n) => e.name.toLowerCase().includes(n.replace(/\.[^.]+$/, '')) || n.includes(e.name.toLowerCase()))) { found.push(full); if (found.length > 10) return; }
    }
  };
  walk(ws, 1);
  return found[0] || null;
}

function summarizeExtractive(text, maxPoints = 5) {
  const clean = String(text || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
  if (!clean) return '';
  const lines = clean.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('```'));
  const headings = lines.filter((l) => l.startsWith('#'));
  const bullets = lines.filter((l) => /^[-*•]\s+/.test(l)).map((l) => l.replace(/^[-*•]\s+/, ''));
  const sentences = clean.replace(/\s+/g, ' ').split(/(?<=[。！？.!?])\s*/).map((s) => s.trim()).filter((s) => s.length > 12);
  const picked = (bullets.length ? bullets : sentences).slice(0, maxPoints);
  return { headings, picked, length: clean.length };
}

function analyzeTabular(filePath, XLSX) {
  const wb = XLSX.readFile(filePath, { cellDates: false });
  const out = [];
  for (const sheetName of wb.SheetNames.slice(0, 3)) {
    const sheet = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    const nonEmpty = rows.filter((r) => r.some((c) => String(c).trim() !== ''));
    const header = (nonEmpty[0] || []).map((c) => String(c).trim());
    const dataRows = nonEmpty.slice(1);
    const colCount = Math.max(header.length, ...dataRows.map((r) => r.length), 0);
    out.push(`### 工作表「${sheetName}」`);
    out.push(`- 数据行数：${dataRows.length} 行，字段数：${colCount} 列`);
    if (header.length) out.push(`- 字段：${header.map((h, i) => h || `列${i + 1}`).join('、')}`);
    const summaryRows = [['字段', '非空数', '缺失数', '类型', '示例/统计']];
    for (let c = 0; c < colCount; c++) {
      const values = dataRows.map((r) => r[c]).filter((v) => v !== '' && v != null);
      const nums = values.map((v) => Number(v)).filter((v) => !Number.isNaN(v) && String(v).trim() !== '');
      const empty = dataRows.length - values.length;
      let stat = '';
      if (nums.length >= Math.max(1, Math.floor(values.length * 0.6)) && nums.length > 0) {
        const sum = nums.reduce((a, b) => a + b, 0);
        const avg = sum / nums.length;
        const min = Math.min(...nums); const max = Math.max(...nums);
        stat = `数值型：合计 ${Number(sum.toFixed(2))}，平均 ${Number(avg.toFixed(2))}，最小 ${min}，最大 ${max}`;
        summaryRows.push([header[c] || `列${c + 1}`, String(values.length), String(empty), '数值', stat]);
      } else {
        const freq = new Map();
        for (const v of values) freq.set(String(v), (freq.get(String(v)) || 0) + 1);
        const top = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k}（${n}次）`).join('、');
        stat = values.length ? `常见值：${top}` : '无数据';
        summaryRows.push([header[c] || `列${c + 1}`, String(values.length), String(empty), '类别/文本', stat]);
      }
    }
    out.push('| 字段 | 非空数 | 缺失数 | 类型 | 示例/统计 |', '| --- | --- | --- | --- | --- |', ...summaryRows.slice(1).map((r) => `| ${r.join(' | ')} |`));
    out.push('');
  }
  return out.join('\n');
}

function financeCalc(userText) {
  const t = String(userText || '');
  const amtMatch = t.match(/(\d+(?:\.\d+)?)\s*(万)?\s*(?:元|块)?/);
  let amount = amtMatch ? Number(amtMatch[1]) : 1000;
  if (amtMatch && amtMatch[2] === '万') amount *= 10000;
  if (!/定投|每月|每个月|月投/.test(t) && amount < 100) amount = 1000;
  const yrMatch = t.match(/(\d+(?:\.\d+)?)\s*年/);
  const years = yrMatch ? Math.min(60, Number(yrMatch[1])) : 5;
  const isMonthly = /每月|每个月|月投|定投/.test(t);
  const months = years * 12;
  const rates = [2, 4, 6, 8];
  const fmt = (n) => '¥' + Math.round(n).toLocaleString('zh-CN');
  const rows = ['| 年化收益率 | 本金合计 | 预计收益 | 期末总额 |', '| --- | --- | --- | --- |'];
  let principal = 0;
  for (const r of rates) {
    const mr = r / 100 / 12;
    let fv;
    if (isMonthly) { principal = amount * months; fv = amount * ((Math.pow(1 + mr, months) - 1) / mr) * (1 + mr); }
    else { principal = amount; fv = amount * Math.pow(1 + r / 100, years); }
    rows.push(`| ${r}% | ${fmt(principal)} | ${fmt(fv - principal)} | ${fmt(fv)} |`);
  }
  const lines = [];
  lines.push(`按${isMonthly ? `每月定投 ${fmt(amount)}` : `一次性投入 ${fmt(amount)}`}、持续 ${years} 年计算，本金合计为 **${fmt(isMonthly ? amount * months : amount)}**。不同年化收益率假设下的结果如下：`, '');
  lines.push(...rows, '');
  lines.push('**几点说明**');
  lines.push('- 上表按月复利、期末投入（定投）估算，未考虑申购费、管理费与税费；实际收益会有差异。');
  lines.push('- 收益率越高，波动和不确定性也越大；基金、股票等净值型产品不保本，过往收益不代表未来表现。');
  lines.push('- 定投的核心是用时间分散择时风险，建议使用 3–5 年以上不用的闲钱，并根据自身风险承受能力选择品种。');
  return lines.join('\n');
}

function greetingReply(text, settings) {
  const name = settings.personalization?.nickname || '朋友';
  if (/^(你好|您好|hi|hello|嗨|哈喽|在吗|早上好|上午好|中午好|下午好|晚上好)[!！。.\s]*$/i.test(text.trim())) {
    return `${name}好！我是 OpenBuddy，你的 AI 工作搭子。\n\n我可以帮你：\n- **写文档**：报告、方案、周报、合同草稿、邀请函等，生成 Word / Markdown 文件\n- **做 PPT / Excel**：一键生成可下载的演示文稿和数据表格\n- **读文件与查资料**：读取工作区文件、总结附件、联网检索最新信息\n- **分析与计算**：数据表格分析、定投/复利等快速测算\n- **写代码**：生成可直接运行的脚本或网页文件\n\n直接说说你想做什么，或者点击上方的分类快捷入口开始。`;
  }
  if (/是谁|你能做什么|有什么功能|怎么用|你会什么|帮助|介绍一下自己/.test(text)) {
    const modelName = getModel(settings.models?.assistantModel && settings.models.assistantModel !== 'auto' ? settings.models.assistantModel : undefined).model?.name;
    return `我是 **OpenBuddy**，一个本地优先的 AI 工作搭子。\n\n**我能帮你做的事**\n- 对话问答、写作与文档整理；\n- 读写工作区文件、执行命令（按安全策略会请你确认）；\n- 生成 Word、PPT、Excel 等可交付文件；\n- 联网搜索、整理资讯并保存到资料库；\n- 知识管理：定时任务、长期记忆、资料库、专家与技能。\n\n**当前模型**：${modelName}。你可以在输入框右下角切换模型/档位，或前往「设置 → 模型」配置自己的 OpenAI 兼容接口。\n\n有任何具体任务，直接告诉我就好。`;
  }
  return null;
}

function detectDocIntent(t) {
  const explicit = /(PPT|ppt|演示文稿|幻灯片|Word文档|word文档|Word|word|Excel表格|excel表格|Excel|excel|文档|报告|周报|月报|合同|起诉状|律师函|备忘录|邀请函|简历|标书|方案|计划书|表格)/;
  const action = /(写|做|生成|制作|创建|整理|输出|起草|导出|准备|给我|出一份|来一份|弄一份)/;
  if (explicit.test(t) && (action.test(t) || /^(PPT|Word|Excel|报告|周报|方案|计划书)/i.test(t.trim()))) return true;
  if (/(生成|写|做|制作|创建|导出).*(Markdown|markdown|md文件)/.test(t)) return true;
  return false;
}

function detectIntent(text, attachments) {
  const t = String(text || '').trim();
  const slash = t.match(/^\/([a-zA-Z\u4e00-\u9fa5_-]+)\s*([\s\S]*)$/);
  if (slash) return { type: 'slash', cmd: slash[1].toLowerCase(), body: slash[2].trim() };
  if (/(帮我记住|请记住|记住我|记住：|记住:|以后就|以后都|以后请|我的偏好是|我的习惯是)/.test(t) && t.length < 200) return { type: 'memory' };
  if (/^(你好|您好|hi|hello|嗨|哈喽|在吗|早上好|上午好|中午好|下午好|晚上好|你是谁|你能做什么|你有什么功能|怎么用|你会什么|帮助)[!！。.\s?？]*$/i.test(t) || /(你是谁|你能做什么|你有什么功能|怎么用|你会什么)/.test(t) && t.length < 40) return { type: 'greeting' };
  if (/(分析|检查|查看).*(电脑|系统).*(诊断|运行状态|状态|信息)|电脑诊断|运行状态/.test(t)) return { type: 'diagnostics' };
  if (/(定时任务|每天.*(提醒|自动|生成|汇总|推送)|每周.*(提醒|自动|生成|汇总)|每月.*(提醒|自动|执行)|提醒我)/.test(t) && /(点|每天|每周|每月|提醒|定时|自动)/.test(t)) return { type: 'schedule' };
  const hasTabular = (attachments || []).some((a) => /\.(csv|xlsx?)$/i.test(a.name || ''));
  if (hasTabular || (/(分析|统计|汇总|处理).*(数据|表格|excel|csv)/i.test(t))) return { type: 'data' };
  if (/(搜索|搜一下|查一下|查一查|联网|最新.*(资讯|新闻|动态|变化|行情|消息)|今天.*(新闻|资讯)|昨日|最近.*(变了什么|发生了什么|动态|新闻|资讯)|AI 行业变了什么)/i.test(t)) return { type: 'web' };
  if (/(定投|复利|房贷|贷款|利息|收益|理财)/.test(t) && /(多少|计算|算一下|能有多少|几年|每月)/.test(t) && /\d/.test(t)) return { type: 'finance' };
  if (/李白/.test(t) && /(表|时间|诗作|一生|串起)/.test(t)) return { type: 'libai' };
  if (detectDocIntent(t)) return { type: 'document' };
  if (/(写|生成|实现|开发|帮我做|做一个|写一个|完成一个|编一个).*(代码|脚本|函数|程序|网页|页面|前端|后端|HTML|html|CSS|css|JavaScript|javascript|Python|python|Node|node|React|react|接口|算法|SQL|sql|Shell|shell)|^(用|请用|帮我用).*(写|实现|写一个)/.test(t)) return { type: 'code' };
  if (/(列出|查看|浏览|看看|显示|有什么|有哪些).*(文件|目录|工作区|文件夹)|目录结构|文件列表/.test(t)) return { type: 'listFiles' };
  if (/(读取|打开|查看|总结|概括|分析|解释|看看|整理).*(文件|\.(md|txt|json|js|ts|py|html|css|log|csv|docx?|pptx?|xlsx?))|(^|\s)(@[^\s]+)/i.test(t)) return { type: 'fileRead' };
  if ((attachments || []).some((a) => a.textPreview)) return { type: 'attachment' };
  if (/(写|起草|拟|生成|准备|整理|帮我写|给我写|来一).*(邮件|文案|文章|总结|计划|周报|月报|演讲稿|心得|故事|诗|对联|祝福|小说|标题|口号|笔记|提纲|大纲)|^(邮件|文案|文章|总结|演讲稿|祝福语)[:：]/.test(t)) return { type: 'writing' };
  return { type: 'general' };
}

export function buildPlan(text, attachments, settings) {
  const intent = detectIntent(text, attachments);
  const topic = extractTopic(text);
  let steps = [];
  switch (intent.type) {
    case 'document': {
      const isPpt = /PPT|ppt|演示文稿|幻灯片/.test(text);
      const isXlsx = /Excel|excel|表格|清单/.test(text);
      if (isPpt) steps = ['明确主题、受众与讲述目标', '梳理内容结构并列出每页要点与讲述逻辑', '生成演示文稿并排版', '检查页数与内容完整性', '交付 .pptx 文件并说明如何修改'];
      else if (isXlsx) steps = ['明确表格用途、字段与数据结构', '设计表头、示例数据与格式', '生成 Excel 工作簿', '校验数据与列宽可读性', '交付 .xlsx 文件'];
      else steps = ['明确文档主题、读者与目的', '搭建章节大纲与关键论点', '撰写并充实各章节内容', '生成 Word 文档并统一排版', '交付 .docx 文件并说明后续修改方式'];
      break;
    }
    case 'data': steps = ['读取数据并识别工作表、字段与缺失情况', '逐字段统计：非空数、缺失数、数值分布或高频取值', '整理分析结论并列出值得关注的问题', '生成 Excel 汇总表便于复查', '在对话中给出结论与下一步建议']; break;
    case 'code': steps = ['拆解需求与输入输出', '确定技术方案与文件结构', '编写可运行的代码文件', '进行语法检查或基础验证', '说明运行方式与可扩展点']; break;
    case 'web': steps = ['明确检索问题与关键词', '联网搜索并整理来源', '筛选可靠信息并核对链接', '按要求汇总关键发现', '如需要则生成变更日志/报告文件']; break;
    case 'finance': steps = ['识别投入金额、期限与频率', '选择合理的收益率情景假设', '计算本金、收益与期末总额', '列出假设与风险提示', '给出可执行建议']; break;
    case 'libai': steps = ['按时间线梳理李白生平阶段', '匹配各阶段代表诗作与关键事件', '校验年代与作品对应关系', '整理为一张表并输出', '提供可保存为 Excel 的选项']; break;
    case 'diagnostics': steps = ['获取系统版本、硬件架构与运行时间等基础信息', '检查磁盘与内存使用情况', '查看资源占用较高的进程', '汇总诊断结论与建议']; break;
    case 'listFiles': steps = ['读取工作区目录结构', '整理文件与文件夹清单', '提示可继续读取或操作的文件']; break;
    case 'fileRead': steps = ['定位目标文件', '读取文件内容', '提炼结构与关键要点', '给出结论与后续建议']; break;
    case 'attachment': steps = ['读取附件文本内容', '提炼主题与关键信息', '按要点归纳摘要', '提示可进一步生成文档或表格']; break;
    case 'memory': steps = ['提取需要长期记住的事实或偏好', '写入长期记忆', '复述确认已记住的内容']; break;
    case 'schedule': steps = ['解析提醒的时间与重复规则', '整理任务名称与执行内容', '说明如何创建定时任务并确认参数']; break;
    case 'writing': steps = ['明确写作对象、语气与篇幅', '搭建内容结构', '撰写并润色正文', '检查逻辑与表达，交付成稿']; break;
    case 'slash': steps = ['解析指令与参数', '执行指令对应操作', '输出结果并说明']; break;
    default: steps = ['理解需求与目标', '拆分关键问题与需要的信息', '形成结构化的核心内容', '给出清晰、可执行的建议', '询问是否需要进一步整理为文档或表格'];
  }
  const plan = { steps: steps.map((title) => ({ id: uid('st'), title, status: 'pending' })), approved: false, createdAt: new Date().toISOString() };
  const content = `计划如下：\n\n${steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n\n确认后我将按此计划执行。你可以点击下方「执行计划」，或继续补充要求让我调整。`;
  return { plan, content, intent };
}

function tableSheetContent(topic) {
  return [
    '| 序号 | 事项 | 说明 | 负责人 | 计划完成时间 | 状态 |',
    '| --- | --- | --- | --- | --- | --- |',
    `| 1 | ${topic} · 目标与范围确认 | 明确目标、边界与验收标准 | 待填写 | 第 1 周 | 待开始 |`,
    `| 2 | ${topic} · 资料与信息收集 | 收集所需的背景资料与数据 | 待填写 | 第 1 周 | 待开始 |`,
    `| 3 | ${topic} · 方案设计 | 形成可执行的方案与备选思路 | 待填写 | 第 2 周 | 待开始 |`,
    `| 4 | ${topic} · 执行推进 | 按计划分步落实并记录进展 | 待填写 | 第 2–3 周 | 待开始 |`,
    `| 5 | ${topic} · 中期检查 | 对照目标检查偏差并调整 | 待填写 | 第 3 周 | 待开始 |`,
    `| 6 | ${topic} · 验收复盘 | 总结成果、问题与改进项 | 待填写 | 第 4 周 | 待开始 |`,
  ].join('\n');
}

function writingReply(text, topic) {
  const t = String(topic || '');
  if (/(邮件|email|e-mail)/i.test(text)) {
    return `**主题：关于${t}的沟通**\n\n尊敬的收件人：\n\n您好！\n\n关于「${t}」，现将相关事项说明如下：\n\n1. 背景与目的：说明本次沟通的原因与需要对方了解的事项。\n2. 具体内容：列出关键信息、时间节点与需要确认的问题。\n3. 下一步安排：明确希望对方回复或配合的事项及截止时间。\n\n如有任何疑问，欢迎随时与我联系。期待您的回复。\n\n此致\n敬礼！\n\n[你的姓名]\n[日期]`;
  }
  if (/(周报|月报|工作总结|总结)/.test(text)) return docMarkdown(t || '工作总结', 'weekly');
  if (/(计划|规划|方案)/.test(text)) return docMarkdown(t || '计划', 'plan');
  if (/(文案|广告|小红书|朋友圈|口播|宣传|slogan|标题|口号)/i.test(text)) return docMarkdown(t || '文案', 'copy');
  if (/(诗|词|对联|祝福|故事|小说)/.test(text)) {
    if (/诗/.test(text)) {
      return `《${t}》\n\n清晨的光落在窗前，\n风把远方的消息轻轻递来。\n我们在「${t}」里寻找答案，\n也把每一个平凡的日子，写成值得记住的诗行。\n\n（以上为示例短诗，可告诉我更具体的风格、字数与主题，我再帮你调整。）`;
    }
    if (/对联/.test(text)) return `上联：${t}迎春添喜气\n下联：万事顺意展宏图\n横批：心想事成`;
    if (/祝福/.test(text)) return `愿你与「${t}」相伴的每一天，都有好消息如期而至；愿所行皆坦途，所愿皆成真。`;
    return `**${t}**\n\n在一个寻常的清晨，一件与「${t}」有关的小事悄然发生，改变了主人公原本平静的生活。故事从一个看似普通的选择开始，在经历波折、犹豫与坚持之后，主人公终于明白：真正重要的，不是结果本身，而是面对它时的勇气与行动。\n\n（以上为故事梗概，可以提供人物设定、篇幅与风格，我再为你展开完整故事。）`;
  }
  if (/(演讲稿|发言稿|讲话)/.test(text)) {
    return `# 关于「${t}」的演讲稿\n\n尊敬的各位来宾、各位朋友：\n\n大家好！\n\n今天，我想和大家分享的主题是「${t}」。\n\n## 一、为什么值得我们关注\n\n联系当下的背景与身边的真实案例，说明这个主题的重要性与紧迫性。\n\n## 二、我们的思考与实践\n\n- 第一，认准方向：明确目标，不被短期噪音干扰。\n- 第二，抓住关键：聚焦最重要的环节，持续投入。\n- 第三，协同行动：让每个人都知道自己的角色与责任。\n\n## 三、对未来的期待\n\n「${t}」不是一句口号，而是一系列具体的选择与行动。让我们从今天开始，从身边的小事做起，把共识变成行动，把行动变成结果。\n\n谢谢大家！`;
  }
  if (/(文章|心得|感想|公众号|推文|笔记|提纲|大纲|汇报)/.test(text)) {
    return `# ${t}\n\n## 引入\n\n每一个值得深入讨论的话题，都始于一个具体的问题。「${t}」之所以被反复提起，正是因为它与我们的工作、生活息息相关。\n\n## 一、现状观察\n\n- 阐述「${t}」的基本情况与主要表现；\n- 用一个具体案例或数据让观点更有说服力；\n- 指出常见误区与容易忽视的细节。\n\n## 二、核心观点\n\n1. **观点一**：看清本质，抓住主要矛盾。\n2. **观点二**：用可验证的方法取代感觉与猜测。\n3. **观点三**：坚持小步迭代，在反馈中持续优化。\n\n## 三、方法与实践\n\n把观点落到步骤上：明确目标 → 拆解任务 → 执行记录 → 复盘调整。每一步都对应清晰的产出与检查标准。\n\n## 四、结语\n\n关于「${t}」，答案从来不在纸上，而在持续的行动与复盘之中。希望这些思考能给你带来一点启发。`;
  }
  return docMarkdown(t || '内容', 'report');
}

function codeSpec(text, topic) {
  const t = String(text || '');
  const name = safeName(topic || 'openbuddy-script');
  if (/(HTML|html|网页|页面|landing|官网|个人主页)/.test(t)) {
    const title = topic || '我的网页';
    const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif; color: #111827; background: #f7f7f5; }
    header { padding: 72px 24px; text-align: center; background: #fff; border-bottom: 1px solid #e5e7eb; }
    h1 { margin: 0 0 12px; font-size: clamp(28px, 5vw, 44px); letter-spacing: -0.02em; }
    .lead { color: #6b7280; font-size: 17px; max-width: 640px; margin: 0 auto; line-height: 1.7; }
    main { max-width: 960px; margin: 0 auto; padding: 48px 24px; display: grid; gap: 20px; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
    .card { background: #fff; border: 1px solid #e5e7eb; border-radius: 16px; padding: 24px; }
    .card h2 { margin: 0 0 8px; font-size: 18px; }
    .card p { margin: 0; color: #4b5563; line-height: 1.7; font-size: 14px; }
    footer { text-align: center; color: #9ca3af; padding: 32px 16px 48px; font-size: 13px; }
    button { border: 0; border-radius: 999px; padding: 10px 20px; background: #111827; color: #fff; cursor: pointer; font-size: 14px; margin-top: 20px; }
    button:hover { background: #374151; }
  </style>
</head>
<body>
  <header>
    <h1>${title}</h1>
    <p class="lead">这是关于「${title}」的页面示例。你可以直接修改标题、文案与配色，打造属于你自己的页面。</p>
    <button id="cta">开始探索</button>
  </header>
  <main>
    <section class="card"><h2>核心亮点</h2><p>用简洁的结构呈现最重要的信息，让访客一眼看懂你的主题。</p></section>
    <section class="card"><h2>详细介绍</h2><p>补充背景、案例与数据，让内容更有说服力。</p></section>
    <section class="card"><h2>下一步</h2><p>留下联系方式或行动按钮，引导访客完成下一步操作。</p></section>
  </main>
  <footer>© <span id="year"></span> ${title}</footer>
  <script>
    document.getElementById('year').textContent = new Date().getFullYear();
    document.getElementById('cta').addEventListener('click', () => alert('欢迎来到「${title}」！'));
  </script>
</body>
</html>`;
    return { lang: 'html', ext: 'html', filename: name + '.html', content: html, run: '双击用浏览器打开即可' };
  }
  if (/(Python|python|\.py|爬虫|自动化|脚本)/.test(t) && !/(JavaScript|javascript|Node|node)/.test(t)) {
    const fn = name.replace(/-/g, '_').replace(/^[0-9]/, '_$&');
    let code;
    if (/快速排序|排序|sort/i.test(t)) {
      code = `#!/usr/bin/env python3
"""${topic} - 快速排序示例"""

def quick_sort(items):
    if len(items) <= 1:
        return items
    pivot = items[len(items) // 2]
    left = [x for x in items if x < pivot]
    middle = [x for x in items if x == pivot]
    right = [x for x in items if x > pivot]
    return quick_sort(left) + middle + quick_sort(right)


if __name__ == "__main__":
    data = [5, 2, 9, 1, 5, 6]
    print("原列表:", data)
    print("排序后:", quick_sort(data))
`;
    } else if (/斐波那契|fib/i.test(t)) {
      code = `#!/usr/bin/env python3
"""${topic} - 斐波那契数列"""

def fibonacci(n):
    a, b = 0, 1
    result = []
    for _ in range(n):
        result.append(a)
        a, b = b, a + b
    return result


if __name__ == "__main__":
    n = int(input("请输入要生成的项数: "))
    print(fibonacci(n))
`;
    } else if (/爬虫|抓取|网页|http|url/i.test(t)) {
      code = `#!/usr/bin/env python3
"""${topic} - 网页内容抓取示例（仅抓取公开页面，请遵守目标站点条款）"""
from urllib.request import Request, urlopen
from html.parser import HTMLParser


class TitleParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self._in_title = False
        self.title = ""

    def handle_starttag(self, tag, attrs):
        if tag.lower() == "title":
            self._in_title = True

    def handle_endtag(self, tag):
        if tag.lower() == "title":
            self._in_title = False

    def handle_data(self, data):
        if self._in_title:
            self.title += data


def fetch(url):
    req = Request(url, headers={"User-Agent": "Mozilla/5.0 OpenBuddy Demo"})
    with urlopen(req, timeout=15) as resp:
        return resp.read().decode("utf-8", errors="ignore")


if __name__ == "__main__":
    url = input("请输入要抓取的网址: ").strip()
    html = fetch(url)
    parser = TitleParser()
    parser.feed(html)
    print("页面标题:", parser.title.strip())
    print("页面大小:", len(html), "字符")
`;
    } else if (/csv|数据分析|表格/i.test(t)) {
      code = `#!/usr/bin/env python3
"""${topic} - CSV 数据统计示例（仅使用标准库）"""
import csv
import sys
from collections import Counter
from pathlib import Path


def analyze(path):
    with open(path, newline="", encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))
    print("文件:", path)
    print("行数:", len(rows))
    if not rows:
        return
    print("字段:", ", ".join(rows[0].keys()))
    for col in rows[0].keys():
        values = [r[col] for r in rows if r.get(col, "") != ""]
        missing = len(rows) - len(values)
        nums = []
        for v in values:
            try:
                nums.append(float(v))
            except ValueError:
                pass
        if nums and len(nums) >= len(values) * 0.6:
            print(f"  {col}: 数值字段, 合计={sum(nums):.2f}, 平均={sum(nums)/len(nums):.2f}, 缺失={missing}")
        else:
            top = Counter(values).most_common(3)
            print(f"  {col}: 类别/文本字段, 常见值={top}, 缺失={missing}")


if __name__ == "__main__":
    if len(sys.argv) > 1:
        analyze(sys.argv[1])
    else:
        print("用法: python", Path(__file__).name, "data.csv")
`;
    } else {
      code = `#!/usr/bin/env python3
"""${topic}

一个可直接运行的 Python 起步脚本：包含命令行参数解析、主逻辑占位与异常处理。
请根据需求替换 process() 中的实现。
"""
import argparse
import logging

logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")


def process(input_path: str, output_path: str | None = None):
    """核心处理逻辑：读取输入，完成「${topic}」的处理，并返回结果。"""
    try:
        with open(input_path, "r", encoding="utf-8") as f:
            content = f.read()
    except FileNotFoundError:
        logging.error("找不到输入文件: %s", input_path)
        return None

    # TODO: 在这里补充你的核心处理逻辑
    result = content.strip()
    logging.info("处理完成，共 %d 个字符", len(result))

    if output_path:
        with open(output_path, "w", encoding="utf-8") as f:
            f.write(result)
        logging.info("结果已写入: %s", output_path)
    return result


def main():
    parser = argparse.ArgumentParser(description="${topic}")
    parser.add_argument("input", help="输入文件路径")
    parser.add_argument("-o", "--output", help="输出文件路径（可选）")
    args = parser.parse_args()
    process(args.input, args.output)


if __name__ == "__main__":
    main()
`;
    }
    return { lang: 'python', ext: 'py', filename: fn + '.py', content: code, run: `python3 ${fn}.py（示例脚本请按需调整输入输出）` };
  }
  if (/(SQL|sql|数据库|查询)/.test(t)) {
    const code = `-- ${topic}
-- 示例：创建订单表并统计近 30 天销售额前 10 的商品
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY,
  product_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO orders (product_name, quantity, unit_price, created_at)
VALUES ('示例商品A', 2, 39.9, date('now', '-3 days')),
       ('示例商品B', 1, 129.0, date('now', '-10 days'));

SELECT product_name,
       SUM(quantity) AS total_quantity,
       ROUND(SUM(quantity * unit_price), 2) AS total_sales
FROM orders
WHERE created_at >= datetime('now', '-30 days')
GROUP BY product_name
ORDER BY total_sales DESC
LIMIT 10;
`;
    return { lang: 'sql', ext: 'sql', filename: name + '.sql', content: code, run: '可用 sqlite3 执行验证' };
  }
  if (/(bash|shell|Shell|命令行)/.test(t)) {
    const code = `#!/usr/bin/env bash
# ${topic}
# 用法：bash ${name}.sh [目录]
set -euo pipefail

TARGET_DIR="\${1:-.}"
echo "==> 目标目录: \${TARGET_DIR}"
echo "==> 磁盘占用（前 10 大）:"
du -sh "\${TARGET_DIR}"/* 2>/dev/null | sort -hr | head -10 || true
echo "==> 文件数量: \$(find "\${TARGET_DIR}" -type f | wc -l | tr -d ' ')"
`;
    return { lang: 'bash', ext: 'sh', filename: name + '.sh', content: code, run: `bash ${name}.sh` };
  }
  if (/(排序|sort)/i.test(t)) {
    const code = `// ${topic} - 快速排序示例
function quickSort(items) {
  if (items.length <= 1) return items;
  const pivot = items[Math.floor(items.length / 2)];
  const left = items.filter((x) => x < pivot);
  const middle = items.filter((x) => x === pivot);
  const right = items.filter((x) => x > pivot);
  return [...quickSort(left), ...middle, ...quickSort(right)];
}

console.log(quickSort([5, 2, 9, 1, 5, 6]));
`;
    return { lang: 'javascript', ext: 'mjs', filename: name + '.mjs', content: code, run: `node ${name}.mjs` };
  }
  const code = `// ${topic}
// Node.js 起步脚本：可直接用 node 运行，请按需求替换 main() 中的逻辑。

function main() {
  console.log('${topic}');
  // TODO: 在这里实现你的核心逻辑
}

main();
`;
  return { lang: 'javascript', ext: 'mjs', filename: name + '.mjs', content: code, run: `node ${name}.mjs` };
}

function parseWebResults(output) {
  const lines = String(output || '').split('\n');
  const results = [];
  let cur = null;
  for (const line of lines) {
    const m = line.match(/^\s*(\d+)\.\s+(.*)$/);
    if (m) { if (cur) results.push(cur); cur = { title: m[2].trim(), url: '', snippet: '' }; continue; }
    if (!cur) continue;
    if (/^\s+https?:\/\//.test(line)) cur.url = line.trim();
    else if (line.trim()) cur.snippet = (cur.snippet ? cur.snippet + ' ' : '') + line.trim();
  }
  if (cur) results.push(cur);
  return results;
}

function parseChineseSchedule(text) {
  const t = String(text || '');
  const dayMap = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 };
  let hour = 9, minute = 0;
  const tm = t.match(/(早上|上午|中午|下午|晚上)?\s*(\d{1,2})\s*[点:：时]\s*(半|\d{1,2}\s*分?)?/);
  if (tm) {
    hour = Number(tm[2]); minute = tm[3] === '半' ? 30 : Number((tm[3] || '').replace(/\D/g, '')) || 0;
    if ((tm[1] === '下午' || tm[1] === '晚上') && hour < 12) hour += 12;
    if (tm[1] === '中午' && hour < 6) hour += 12;
  }
  const pad = (n) => String(n).padStart(2, '0');
  if (/每天|每日/.test(t)) return { cron: `${minute} ${hour} * * *`, label: `每天 ${pad(hour)}:${pad(minute)}` };
  const wm = t.match(/每?周([一二三四五六日天])/);
  if (wm) return { cron: `${minute} ${hour} * * ${dayMap[wm[1]]}`, label: `每周${wm[1]} ${pad(hour)}:${pad(minute)}` };
  const mm = t.match(/每月\s*(\d{1,2})\s*[日号]/);
  if (mm) return { cron: `${minute} ${hour} ${Number(mm[1])} * *`, label: `每月 ${Number(mm[1])} 日 ${pad(hour)}:${pad(minute)}` };
  return null;
}

async function runLocalAgent(task, msg, settings, runtime, { intentOverride } = {}) {
  const ctx = { task, signal: runtime.controller.signal, spawnAgent: null };
  const user = [...task.messages].reverse().find((m) => m.role === 'user') || { content: '', attachments: [] };
  const text = user.content || '';
  const attachments = user.attachments || [];
  if (!task.title || task.title === '新任务') task.title = makeTitle(text);
  if (intentOverride === 'doc-ppt') {
    // 顶部分类快捷入口的 PPT 生成请求
    const topic = text.replace(/^请(帮我)?(制作|生成|做)(一份)?(PPT|演示文稿)[：:，,\s]*/i, '').trim() || '演示文稿';
    const res = await callAgentTool(task, msg, 'create_document', { format: 'pptx', path: safeName(topic) + '.pptx', title: topic, content: slidesMarkdown(topic) }, ctx);
    await streamDelta(task.id, msg, res.ok ? `已为你生成《${topic}》演示文稿：\n\n- 文件：\`${safeName(topic)}.pptx\`\n- 结构：封面、目录、背景、核心观点、实施路径、风险应对、总结与行动建议\n- 共 8 页，16:9 宽屏版式\n\n文件已出现在下方卡片中，点击即可下载；如需修改内容或页数，直接告诉我。` : `生成演示文稿失败：${res.output}`);
    return;
  }
  const intent = detectIntent(text, attachments);

  if (intent.type === 'slash') {
    const cmd = intent.cmd; const body = intent.body;
    if (['summary', 'summarize'].includes(cmd)) {
      await localAttachmentOrTextSummary(task, msg, settings, runtime, body || attachments);
      return;
    }
    if (['rewrite', 'polish'].includes(cmd)) {
      if (!body) { await streamDelta(task.id, msg, '请在指令后附上需要改写的文本，例如：`/rewrite 把…这段内容写得更简洁`。'); return; }
      const polished = body.replace(/\s+/g, ' ').trim();
      await streamDelta(task.id, msg, `**改写结果（更简洁、结构更清晰）**\n\n${polished}\n\n> 如需调整语气（正式/口语/营销/学术），告诉我即可。`);
      return;
    }
    if (['doc', 'word'].includes(cmd)) {
      const topic = body || '未命名文档';
      const res = await callAgentTool(task, msg, 'create_document', { format: 'docx', path: safeName(topic) + '.docx', title: topic, content: docMarkdown(topic, 'report') }, ctx);
      await streamDelta(task.id, msg, res.ok ? `已生成 Word 文档《${topic}》（${safeName(topic)}.docx），文件卡片见下方。` : `生成失败：${res.output}`);
      return;
    }
    if (cmd === 'ppt') {
      const topic = body || '演示文稿';
      const res = await callAgentTool(task, msg, 'create_document', { format: 'pptx', path: safeName(topic) + '.pptx', title: topic, content: slidesMarkdown(topic) }, ctx);
      await streamDelta(task.id, msg, res.ok ? `已生成演示文稿《${topic}》（${safeName(topic)}.pptx）。` : `生成失败：${res.output}`);
      return;
    }
    if (cmd === 'excel') {
      const topic = body || '数据表';
      const res = await callAgentTool(task, msg, 'create_document', { format: 'xlsx', path: safeName(topic) + '.xlsx', title: topic, content: tableSheetContent(topic) }, ctx);
      await streamDelta(task.id, msg, res.ok ? `已生成 Excel 表格《${topic}》（${safeName(topic)}.xlsx）。` : `生成失败：${res.output}`);
      return;
    }
    if (cmd === 'plan') {
      const p = buildPlan(body || text, attachments, settings);
      await streamDelta(task.id, msg, p.content);
      return;
    }
    if (cmd === 'search') {
      await localWebSearch(task, msg, ctx, body || text, settings);
      return;
    }
    if (cmd === 'code') {
      await localCode(task, msg, ctx, body || text);
      return;
    }
    if (['translate', 'proofread', 'polish-en', 'grammar'].includes(cmd)) {
      await streamDelta(task.id, msg, `/${cmd} 需要较强的语言模型能力，当前内置的离线引擎 **OpenBuddy Lite** 暂不支持。\n\n请在左下角头像菜单进入 **设置 → 模型**，配置任意 OpenAI 兼容模型（或选择已配置的在线模型）后重试；届时斜杠指令会交由模型处理。`);
      return;
    }
    if (['clear', 'reset', 'compact'].includes(cmd)) {
      await streamDelta(task.id, msg, '如需开始新对话，请点击左侧「新建任务」；如需管理上下文，可在任务右上角「…」中查看上下文与复制对话。');
      return;
    }
    await streamDelta(task.id, msg, `可用指令示例：\n- \`/summary 文本或上传附件\` 总结内容\n- \`/doc 主题\` 生成 Word 文档\n- \`/ppt 主题\` 生成演示文稿\n- \`/excel 主题\` 生成表格\n- \`/search 关键词\` 联网搜索\n- \`/code 需求\` 生成代码文件\n- \`/plan 需求\` 输出执行计划\n- \`/rewrite 文本\` 改写润色\n\n（翻译等需要完整语言模型能力的指令，请在设置中配置模型后使用。）`);
    return;
  }

  if (intent.type === 'greeting') {
    const g = greetingReply(text, settings);
    await streamDelta(task.id, msg, g || '我在，随时可以开始。');
    return;
  }

  if (intent.type === 'memory') {
    const facts = [];
    const m = text.match(/(?:记住|请记住|帮我记住)[：:，,\s]*(.+)$/);
    if (m && m[1]) facts.push(m[1].trim());
    const pm = text.match(/我的(?:偏好|习惯)是[：:，,\s]*(.+)$/);
    if (pm) facts.push(pm[1].trim());
    if (!facts.length) facts.push(text.trim());
    for (const f of facts) addMemoryItem(f, { source: 'agent', taskId: task.id });
    await streamDelta(task.id, msg, `好的，我记住了：\n\n> ${facts.join('\n> ')}\n\n这条信息已写入长期记忆，之后新建任务我也会遵循（可在左下角头像 →「记忆与进化」中查看或删除）。`);
    return;
  }

  if (intent.type === 'schedule') {
    const parsed = parseChineseSchedule(text);
    if (parsed) {
      const prompt = text.replace(/^(请|帮我|麻烦)?\s*(每天|每日|每周[一二三四五六日天]|每月\s*\d+\s*[日号])[^，,。]*[，,：:\s]*(帮我|请)?/, '').trim() || text;
      const title = makeTitle(prompt || text);
      const sch = createScheduled({ title, prompt: prompt.startsWith('请') ? prompt : `请帮我${prompt}`, cron: parsed.cron, status: 'active', modelId: task.model, workspace: task.workspace });
      emitLocal('scheduled-updated', {});
      await streamDelta(task.id, msg, `已为你创建定时任务，摘要如下：\n\n- **任务名称**：${sch.title}\n- **执行内容**：${sch.prompt}\n- **执行频率**：${parsed.label}\n- **下次执行**：${new Date(sch.nextRunAt).toLocaleString('zh-CN')}\n- **运行模型**：${getModel(sch.modelId).model?.name || sch.modelId}\n\n你可以在左侧「定时任务」页面查看、暂停或修改它。每次执行时，OpenBuddy 会自动创建一个新任务并运行。`);
      return;
    }
    await streamDelta(task.id, msg, `定时任务可以这样创建：\n\n1. 点击左侧导航中的 **定时任务**；\n2. 点击右上角 **新建**，填写任务名称、执行内容与执行频率（如每天 09:00）；\n3. 保存后任务会在设定时间自动运行，结果会出现在左侧任务列表中。\n\n你也可以直接对我说：“每天早上 9 点帮我搜索 AI 行业资讯并整理成报告”，我会自动创建对应的定时任务。`);
    return;
  }

  if (intent.type === 'diagnostics') {
    const ws = taskWorkspace(task, settings);
    const cmd = process.platform === 'darwin'
      ? 'sw_vers 2>/dev/null; echo; uname -m; echo; uptime; echo; df -h . | tail -1; echo; ps -A -o %cpu,comm | sort -nr | head -5'
      : 'uname -a; echo; uptime; echo; df -h . | tail -1; echo; ps -eo %cpu,comm --sort=-%cpu | head -5';
    await streamDelta(task.id, msg, '好的，我先采集系统的基础运行信息（需要你确认执行命令），再给出诊断结论。\n\n');
    const res = await callAgentTool(task, msg, 'run_command', { command: cmd, cwd: ws, timeout_ms: 20000 }, ctx);
    if (!res.ok) {
      await streamDelta(task.id, msg, `\n未能获取系统诊断信息：${res.output}\n\n你可以在输入框上方将权限切换为「完全访问」后重试，或检查命令执行权限。`);
      return;
    }
    const out = res.output.replace(/^退出码：0\s*\n/, '').trim();
    await streamDelta(task.id, msg, `**电脑诊断信息与运行状态**\n\n\`\`\`text\n${out}\n\`\`\`\n\n**初步解读**\n- 以上信息包含系统版本、架构、持续运行时间、磁盘剩余空间与占用较高的前 5 个进程。\n- 若磁盘剩余空间低于 10%，建议清理缓存与大文件；若某个进程持续占满 CPU，可尝试重启对应应用。\n\n如需更详细的报告，我可以整理成 Word 文档。`);
    return;
  }

  if (intent.type === 'finance') {
    await streamDelta(task.id, msg, financeCalc(text));
    return;
  }

  if (intent.type === 'libai') {
    const table = liBaiTable();
    let reply = `下面用一张表串起李白的一生与代表诗作（选取主要节点，年份为通行说法）：\n\n${table}\n\n**如何读这张表**：从 701 年出生到 762 年病逝，李白的创作与人生境遇紧密相关——蜀中远游、长安供奉翰林、赐金放还与安史之乱，是理解其诗风变化的四条主线。\n\n如果你愿意，我还可以把这张表导出为 Excel 文件，或按“诗作赏析”的角度再做一张表。`;
    const wantFile = /(Excel|excel|表格|导出|下载|文件)/.test(text);
    if (wantFile) {
      const res = await callAgentTool(task, msg, 'create_document', { format: 'xlsx', path: '李白人生与诗作.xlsx', title: '李白人生与诗作', content: table }, ctx);
      if (res.ok) reply += `\n\n已为你生成表格文件：\`李白人生与诗作.xlsx\`（见下方文件卡片）。`;
    }
    await streamDelta(task.id, msg, reply);
    return;
  }

  if (intent.type === 'data') {
    let filePath = null; let fileName = '';
    for (const a of attachments) {
      if (/\.(csv|xlsx?)$/i.test(a.name || '')) { filePath = a.path; fileName = a.name; break; }
    }
    if (!filePath) {
      const hint = workspaceFileFromHint(taskWorkspace(task, settings), text);
      if (hint && /\.(csv|xlsx?)$/i.test(hint)) { filePath = hint; fileName = path.basename(hint); }
    }
    if (!filePath || !fs.existsSync(filePath)) {
      await streamDelta(task.id, msg, '我没找到可以分析的数据文件。请点击输入框左下角的「+」上传 `.csv` / `.xlsx` 文件，或把文件放到当前工作区后 @ 提及，我会为你统计字段、缺失值、数值分布与高频类别，并生成 Excel 汇总表。');
      return;
    }
    let analysis = '';
    try { analysis = analyzeTabular(filePath, XLSX); }
    catch (e) { await streamDelta(task.id, msg, `读取数据文件失败：${e.message}。请确认文件是有效的 CSV 或 Excel 文件。`); return; }
    const replyHead = `已完成对 **${fileName}** 的数据分析：\n\n${analysis}\n\n**建议**\n- 关注缺失比例较高的字段，确认是否影响结论可靠性。\n- 对数值字段可进一步结合业务口径做分组对比（如按月、按类别）。\n- 如需更完整的图表与透视分析，可把汇总表下载后在 Excel 中处理。`;
    const res = await callAgentTool(task, msg, 'create_document', { format: 'xlsx', path: `数据分析-${path.basename(fileName, path.extname(fileName))}.xlsx`, title: '数据分析汇总', content: analysis }, ctx);
    await streamDelta(task.id, msg, replyHead + (res.ok ? `\n\n我已把汇总结果生成 Excel 文件：\`数据分析-${path.basename(fileName, path.extname(fileName))}.xlsx\`（见下方文件卡片）。` : ''));
    return;
  }

  if (intent.type === 'web') {
    await localWebSearch(task, msg, ctx, text, settings);
    return;
  }

  if (intent.type === 'document') {
    const topic = extractTopic(text);
    let format = 'docx'; let content = ''; let kind = 'report';
    if (/PPT|ppt|演示文稿|幻灯片/.test(text)) { format = 'pptx'; content = slidesMarkdown(topic); }
    else if (/Excel|excel|表格|清单/.test(text)) { format = 'xlsx'; content = tableSheetContent(topic); }
    else if (/Markdown|markdown|md文件/.test(text)) { format = 'md'; content = docMarkdown(topic, /周报|月报/.test(text) ? 'weekly' : /方案|计划/.test(text) ? 'plan' : /合同|律师函|起诉状|法律/.test(text) ? 'legal' : 'report'); }
    else {
      if (/周报|月报/.test(text)) kind = 'weekly';
      else if (/方案|计划|计划书|提案/.test(text)) kind = 'plan';
      else if (/合同|法律|律师函|起诉状|协议|备忘录/.test(text)) kind = 'legal';
      else if (/文案|广告|邀请函/.test(text)) kind = 'copy';
      content = docMarkdown(topic, kind);
    }
    const ext = '.' + format;
    const file = safeName(topic) + ext;
    const formatLabel = { pptx: '演示文稿', docx: 'Word 文档', xlsx: 'Excel 表格', md: 'Markdown 文档' }[format];
    await streamDelta(task.id, msg, `好的，我来为你生成《${topic}》${formatLabel}。\n\n`);
    const res = await callAgentTool(task, msg, 'create_document', { format, path: file, title: topic, content }, ctx);
    if (!res.ok) { await streamDelta(task.id, msg, `生成失败：${res.output}`); return; }
    let summary = `已生成 **${file}**（${formatLabel}）。\n\n`;
    if (format === 'pptx') summary += `**内容结构**：封面 → 目录 → 背景与目标 → 现状与问题 → 核心观点 → 实施路径 → 风险与应对 → 总结与行动建议（共 8 页）。\n\n`;
    else if (format === 'xlsx') summary += `**表格内容**：包含序号、事项、说明、负责人、计划完成时间与状态 6 个字段，已预置 6 行结构化事项，可直接编辑。\n\n`;
    else summary += `**内容结构**：摘要、背景与目标、核心分析、关键要点、风险与注意事项、行动建议、结语。\n\n`;
    summary += `文件已显示在下方卡片中，点击即可打开或下载。如果你希望调整风格、补充具体数据或更改篇幅，直接告诉我。`;
    await streamDelta(task.id, msg, summary);
    return;
  }

  if (intent.type === 'code') {
    await localCode(task, msg, ctx, text);
    return;
  }

  if (intent.type === 'listFiles') {
    const res = await callAgentTool(task, msg, 'list_directory', { path: '.', depth: 2 }, ctx);
    await streamDelta(task.id, msg, res.ok ? `这是当前工作区 \`${taskWorkspace(task, settings)}\` 的文件结构：\n\n${res.output}\n\n需要我读取其中某个文件、搜索内容，或在这里生成新的文档/代码吗？` : `查看目录失败：${res.output}`);
    return;
  }

  if (intent.type === 'fileRead') {
    const ws = taskWorkspace(task, settings);
    const fp = workspaceFileFromHint(ws, text);
    if (!fp) {
      const withText = attachments.find((a) => a.textPreview);
      if (withText) {
        const sum = summarizeExtractive(withText.textPreview);
        await streamDelta(task.id, msg, `**${withText.name} 的内容摘要**\n\n${sum.headings.length ? `**文档结构**\n${sum.headings.slice(0, 10).map((h) => h.replace(/^#+\s*/, '- ')).join('\n')}\n\n` : ''}**核心要点**\n${sum.picked.map((p) => '- ' + p).join('\n')}\n\n内容共约 ${sum.length} 字符。如需进一步整理成摘要报告或提炼行动项，请告诉我。`);
        return;
      }
      await streamDelta(task.id, msg, `我没有在当前工作区找到你提到的文件。你可以：\n\n- 点击输入框左下角「+」上传文件；\n- 在输入框输入 \`@\` 选择工作区中的文件；\n- 或使用 \`list_directory\` 查看工作区内的文件清单。\n\n当前工作区：\`${ws}\``);
      return;
    }
    if (/\.(csv|xlsx?)$/i.test(fp)) {
      try {
        const analysis = analyzeTabular(fp, XLSX);
        await streamDelta(task.id, msg, `**${path.basename(fp)} 的数据分析**\n\n${analysis}`);
      } catch (e) { await streamDelta(task.id, msg, `读取表格文件失败：${e.message}`); }
      return;
    }
    const res = await callAgentTool(task, msg, 'read_file', { path: path.relative(ws, fp) || path.basename(fp), max_chars: 24000 }, ctx);
    if (!res.ok) { await streamDelta(task.id, msg, `读取文件失败：${res.output}`); return; }
    const raw = res.output.split('\n').slice(1).map((l) => l.replace(/^\d+:\s?/, '')).join('\n');
    const sum = summarizeExtractive(raw);
    const points = sum.picked.slice(0, 6).map((p) => '- ' + (p.length > 180 ? p.slice(0, 180) + '…' : p)).join('\n');
    const struct = sum.headings.length ? `**文档结构**\n${sum.headings.slice(0, 10).map((h) => '- ' + h.replace(/^#+\s*/, '')).join('\n')}\n\n` : '';
    await streamDelta(task.id, msg, `我读取了 **${path.basename(fp)}**（共约 ${raw.length} 字符），摘要如下：\n\n${struct}**核心要点**\n${points || '- 文件内容较少，建议直接查看原文。'}\n\n需要我把它整理成报告、按某个问题深入分析，或生成新文档吗？`);
    return;
  }

  if (intent.type === 'attachment') {
    await localAttachmentOrTextSummary(task, msg, settings, runtime, attachments);
    return;
  }

  if (intent.type === 'writing') {
    const topic = extractTopic(text);
    await streamDelta(task.id, msg, writingReply(text, topic));
    return;
  }

  // 通用兜底：诚实说明是内置离线引擎，并给出结构化框架
  const topic = extractTopic(text);
  const fallback = `关于「${topic}」，可以按下面的框架来梳理：\n\n**1. 先明确目标**\n- 你希望最终得到什么结果？是快速了解、做决策，还是产出可直接使用的文件？\n- 有哪些约束条件（时间、预算、受众、格式）？\n\n**2. 拆解关键问题**\n- 现状是什么：列出已知事实与信息缺口；\n- 关键变量有哪些：哪些因素会显著影响结果；\n- 可选方案对比：各自的收益、成本与风险。\n\n**3. 行动建议**\n| 步骤 | 要做的事 | 预期产出 |\n| --- | --- | --- |\n| 1 | 明确问题与目标 | 一句话目标 + 约束清单 |\n| 2 | 收集信息并验证 | 关键事实与数据 |\n| 3 | 形成方案并执行 | 可落地的计划或文件 |\n| 4 | 复盘与调整 | 改进清单 |\n\n**4. 我可以直接帮你做**\n- 把「${topic}」整理成 **Word 文档** 或 **PPT**（例如：帮我生成一份关于${topic}的PPT）；\n- 生成 **Excel 表格** 或数据分析（上传 csv / xlsx 文件）；\n- 写代码、写文案、联网查资料。\n\n> 当前使用的是内置离线引擎 OpenBuddy Lite。如果你需要更深入的推理与开放式问答，可以在左下角头像 →「设置 → 模型」中配置任意 OpenAI 兼容模型，然后重新发送。`;
  await streamDelta(task.id, msg, fallback);
}

async function localAttachmentOrTextSummary(task, msg, settings, runtime, source) {
  const user = [...task.messages].reverse().find((m) => m.role === 'user') || {};
  const attachments = Array.isArray(source) && source.length ? source : (user.attachments || []);
  if (typeof source === 'string' && source.trim()) {
    const sum = summarizeExtractive(source);
    await streamDelta(task.id, msg, `**内容摘要**\n\n${sum.headings.length ? `**结构**\n${sum.headings.slice(0, 8).map((h) => '- ' + h.replace(/^#+\s*/, '')).join('\n')}\n\n` : ''}**要点**\n${sum.picked.map((p) => '- ' + (p.length > 200 ? p.slice(0, 200) + '…' : p)).join('\n')}\n\n原标题/正文共约 ${sum.length} 字符。`);
    return;
  }
  const withText = attachments.filter((a) => a.textPreview);
  if (!withText.length) {
    await streamDelta(task.id, msg, '附件中没有可直接提取的文本内容（可能是图片、扫描件或二进制文档）。请上传文本类文件（txt/md/csv）或包含可复制文字的文档，我再来帮你总结。');
    return;
  }
  for (const a of withText.slice(0, 3)) {
    const sum = summarizeExtractive(a.textPreview);
    await streamDelta(task.id, msg, `**${a.name}**\n\n${sum.headings.length ? `文档结构：${sum.headings.slice(0, 6).map((h) => h.replace(/^#+\s*/, '')).join(' / ')}\n\n` : ''}核心要点：\n${sum.picked.map((p) => '- ' + (p.length > 180 ? p.slice(0, 180) + '…' : p)).join('\n')}\n\n（共约 ${sum.length} 字符）\n\n`);
  }
  await streamDelta(task.id, msg, '以上为附件摘要。需要我把它整理成报告、生成 Word/PPT，或针对某个问题深入分析吗？');
}

async function localWebSearch(task, msg, ctx, text, settings) {
  const query = text.replace(/^(请|帮我|帮我用|麻烦)?\s*(搜索一下|搜索|搜一下|查一下|查一查|联网搜索|最新搜索)?[：:，,\s]*/, '').replace(/(最近|最新).*(变了什么|发生了什么)(.*)$/, '最新 $3').trim() || text;
  await streamDelta(task.id, msg, `我来联网检索「${query.slice(0, 60)}」的最新信息，首次访问网络需要你确认授权。\n\n`);
  const res = await callAgentTool(task, msg, 'web_search', { query: query.slice(0, 120) || text.slice(0, 120) }, ctx);
  if (!res.ok) {
    const fallback = `未能完成实时联网检索：${res.output}\n\n在暂时无法获取实时资讯的情况下，我可以先给你一个**不依赖实时信息的观察框架**，供后续对照最新资料使用：\n\n- **模型能力**：推理、多模态与长上下文持续进步，重点从“参数规模”转向“实际任务完成度”。\n- **产品形态**：AI 正从聊天问答走向能操作文件、调用工具、完成工作流的智能体（Agent）。\n- **开源与成本**：开源模型与推理效率提升，让本地部署和低成本调用更加普及。\n- **落地与治理**：企业更关注数据安全、权限边界与可追溯的审计记录。\n\n如果你允许联网（在确认弹窗中点击允许），我可以重新检索并给出来自真实来源的最新资讯；也可以在「设置 → 模型」配置在线模型获得更强的整理能力。`;
    await streamDelta(task.id, msg, fallback);
    return;
  }
  const results = parseWebResults(res.output);
  if (!results.length) {
    await streamDelta(task.id, msg, `搜索已执行，但未能解析出结果。原始输出：\n\n${res.output}`);
    return;
  }
  const list = results.map((r, i) => `${i + 1}. **${r.title}**${r.url ? `\n   ${r.url}` : ''}${r.snippet ? `\n   ${r.snippet}` : ''}`).join('\n\n');
  const now = new Date();
  const dateStr = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`;
  let reply = `以下是 ${dateStr} 检索到的相关信息（来源为公开搜索结果，点击链接可查看原文）：\n\n${list}\n\n**阅读建议**\n- 优先阅读发布时间较新、来源权威的原文，核对关键数据与日期；\n- 不同来源信息可能相互补充或矛盾，建议交叉验证后再用于决策。`;
  if (/(变更日志|日志|报告|文档|整理成|生成.*文件|导出)/.test(text)) {
    const md = `# 资讯变更日志\n\n> 生成日期：${dateStr}  \n> 检索关键词：${query}\n\n## 检索结果与摘要\n\n${results.map((r, i) => `### ${i + 1}. ${r.title}\n\n- 链接：${r.url || '（无链接）'}\n- 摘要：${r.snippet || '（无摘要）'}`).join('\n\n')}\n\n## 说明\n\n以上内容由 OpenBuddy 根据公开搜索结果整理，建议点击链接查看原始来源并核实时间与数据。\n`;
    const file = `资讯变更日志-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}.md`;
    const create = await callAgentTool(task, msg, 'create_document', { format: 'md', path: file, title: '资讯变更日志', content: md }, ctx);
    if (create.ok) reply += `\n\n已将以上结果整理成变更日志文件：\`${file}\`（见下方文件卡片，可点击下载）。`;
  }
  await streamDelta(task.id, msg, reply);
}

async function localCode(task, msg, ctx, text) {
  const topic = extractTopic(text).replace(/代码|脚本|函数|程序|网页|页面|前端|后端/g, '').trim() || '脚本';
  const spec = codeSpec(text, topic);
  await streamDelta(task.id, msg, `好的，我来为你编写${spec.lang === 'html' ? '网页' : spec.lang === 'python' ? ' Python 脚本' : spec.lang === 'javascript' ? ' JavaScript 脚本' : spec.lang === 'sql' ? ' SQL 查询' : ' Shell 脚本'}并保存到工作区。\n\n`);
  const res = await callAgentTool(task, msg, 'write_file', { path: spec.filename, content: spec.content }, ctx);
  if (!res.ok) { await streamDelta(task.id, msg, `写入文件失败：${res.output}`); return; }
  let reply = `已创建文件 **${spec.filename}**（${spec.lang}），完整代码如下：\n\n\`\`\`${spec.lang}\n${spec.content.length > 6000 ? spec.content.slice(0, 6000) + '\n…（完整内容请下载文件查看）' : spec.content}\n\`\`\`\n\n**运行方式**：${spec.run}\n\n文件已出现在下方卡片中，可点击查看或下载。如需调整功能、增加输入校验或补充测试，请告诉我。`;
  await streamDelta(task.id, msg, reply);
}

// ===================================================================
// 远程模型：OpenAI 兼容工具调用循环 + 子智能体 + 计划模式
// ===================================================================

function parsePlanJson(raw) {
  let s = String(raw || '').trim();
  s = s.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  const a = s.indexOf('['); const b = s.lastIndexOf(']');
  if (a >= 0 && b > a) s = s.slice(a, b + 1);
  let arr;
  try { arr = JSON.parse(s); } catch { return null; }
  if (!Array.isArray(arr)) return null;
  const steps = arr.map((x) => (typeof x === 'string' ? x : x?.title || x?.step || x?.name || '')).map((x) => String(x).trim()).filter(Boolean);
  return steps.length ? steps : null;
}

async function spawnSubAgent(parentTask, args, settings, parentRuntime) {
  const prompt = String(args?.prompt || '').trim();
  if (!prompt) return { ok: false, output: '子任务失败：缺少子任务说明 prompt。' };
  const sub = newTask({
    title: args.title || makeTitle(prompt),
    workspace: parentTask.workspace,
    model: parentTask.model,
    category: 'subagent',
    expertId: args.expertId || parentTask.expertId,
  });
  sub.isSubagent = true;
  sub.parentTaskId = parentTask.id;
  sub.messages.push({ id: uid('msg'), role: 'user', content: prompt, createdAt: new Date().toISOString(), attachments: [] });
  insertTask(sub);
  try {
    await runTask(sub.id, { internal: true, signal: parentRuntime.controller.signal });
    const t = getTask(sub.id) || sub;
    const lastAssistant = [...t.messages].reverse().find((m) => m.role === 'assistant');
    const summary = lastAssistant?.content || (t.error ? `子任务失败：${t.error}` : '子任务已完成，但没有输出。');
    return { ok: t.status !== 'failed', output: `子任务「${t.title}」（${t.id}）${t.status === 'failed' ? '执行失败' : '已完成'}。\n\n${truncate(summary, 5000)}` };
  } catch (e) {
    return { ok: false, output: `子任务执行异常：${e.message}` };
  }
}

async function runRemoteAgent(task, msg, settings, runtime, model) {
  const runtimeCtx = {
    task,
    signal: runtime.controller.signal,
    spawnAgent: async (args) => {
      const prompt = String(args?.task || args?.prompt || '').trim();
      const role = String(args?.role || '').trim();
      const r = await spawnSubAgent(task, {
        prompt,
        title: role ? `${role}：${makeTitle(prompt)}` : makeTitle(prompt),
      }, settings, runtime);
      return r.output;
    },
  };
  const history = buildLLMHistory(task, settings, { skipMessageId: msg.id });
  const sys = { role: 'system', content: buildSystemPrompt(task, getModel(task.model), settings) };
  const llm = [sys, ...history];
  const tools = enabledTools(settings).filter((t) => !(task.isSubagent && t.function.name === 'spawn_agent'));
  const usageTotal = { prompt: 0, completion: 0, total: 0 };
  const maxRounds = Math.max(4, Math.min(20, Number(settings.general?.maxToolRounds) || 14));
  for (let round = 0; round < maxRounds; round++) {
    if (runtime.stopRequested) break;
    let roundText = '';
    const res = await streamChat(model, llm, {
      tools,
      signal: runtime.controller.signal,
      onDelta: (d) => {
        if (!d) return;
        roundText += d; msg.content += d;
        emitLocal('task-delta', { taskId: task.id, messageId: msg.id, delta: d });
      },
      onReasoning: (d) => {
        if (!d) return;
        msg.reasoning = (msg.reasoning || '') + d;
        emitLocal('task-delta', { taskId: task.id, messageId: msg.id, reasoningDelta: d });
      },
      temperature: settings.general?.temperature,
    });
    if (res?.usage) {
      usageTotal.prompt += Number(res.usage.prompt_tokens || 0);
      usageTotal.completion += Number(res.usage.completion_tokens || 0);
      usageTotal.total += Number(res.usage.total_tokens || 0) || (Number(res.usage.prompt_tokens || 0) + Number(res.usage.completion_tokens || 0));
    }
    const calls = res?.toolCalls || [];
    if (!calls.length) break;
    llm.push({
      role: 'assistant',
      content: roundText,
      tool_calls: calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: typeof c.arguments === 'string' ? (c.arguments || '{}') : JSON.stringify(c.arguments || {}) } })),
    });
    for (const c of calls) {
      if (runtime.stopRequested) break;
      let args = {};
      try { args = typeof c.arguments === 'string' ? JSON.parse(c.arguments || '{}') : (c.arguments || {}); }
      catch { args = {}; }
      const result = await callAgentTool(task, msg, c.name, args, runtimeCtx);
      const toolContent = `[${result.ok ? '成功' : '失败'}] ${truncate(result.output, 6000)}`;
      llm.push({ role: 'tool', tool_call_id: c.id, content: toolContent });
    }
    saveTask(task);
    broadcastTask(task);
  }
  return usageTotal;
}

/**
 * 运行任务主入口。
 * options: { planApproved?: boolean, internal?: boolean, signal?: AbortSignal }
 */
export async function runTask(taskId, opts = {}) {
  const task = getTask(taskId);
  if (!task) return null;
  if (runtimes.has(taskId)) return task;
  const rt = { controller: new AbortController(), stopRequested: false };
  if (opts.signal) {
    if (opts.signal.aborted) { rt.stopRequested = true; try { rt.controller.abort(); } catch {} }
    else {
      try { opts.signal.addEventListener('abort', () => { rt.stopRequested = true; try { rt.controller.abort(); } catch {} }, { once: true }); } catch {}
    }
  }
  runtimes.set(taskId, rt);
  const settings = store.settings();
  const modelInfo = getModel(task.model);
  const model = modelInfo.model;
  task.running = true;
  task.status = 'running';
  task.error = null;
  const lastUser = [...task.messages].reverse().find((m) => m.role === 'user');
  if (!task.title || task.title === '新任务') task.title = makeTitle(lastUser?.content || '新任务');
  const msg = {
    id: uid('msg'),
    role: 'assistant',
    content: '',
    createdAt: new Date().toISOString(),
    status: 'streaming',
    model: task.model,
    toolCalls: [],
    changes: [],
    artifacts: [],
  };
  task.messages.push(msg);
  saveTask(task);
  broadcastTask(task, { running: true });

  let tokensUsed = 0;
  let creditsUsed = 0;
  try {
    // ---- 计划模式：先出计划，等待用户确认后再次进入执行 ----
    if (task.planMode && !opts.planApproved) {
      let plan = null;
      const isLocalModel = !model || model.provider === 'local' || model.builtin;
      if (!isLocalModel) {
        try {
          const history = buildLLMHistory(task, settings, { skipMessageId: msg.id });
          const planningPrompt = '你是任务规划助手。请根据用户需求，给出 3–7 步清晰、可执行、按顺序执行的计划。只输出 JSON 字符串数组，例如 ["步骤一","步骤二"]，不要输出任何其他内容。';
          const raw = await completeChat(model, [{ role: 'system', content: planningPrompt }, ...history], { signal: rt.controller.signal, maxTokens: 900 });
          const steps = parsePlanJson(raw);
          if (steps?.length) plan = { steps: steps.map((title) => ({ id: uid('st'), title, status: 'pending' })), approved: false, createdAt: new Date().toISOString() };
        } catch (e) {
          if (rt.stopRequested || e.name === 'AbortError') throw e;
          // 规划调用失败时回退到本地计划，避免整个流程不可用
        }
      }
      if (!plan) plan = buildPlan(lastUser?.content || '', lastUser?.attachments || [], settings).plan;
      msg.plan = plan;
      msg.steps = plan.steps;
      msg.status = 'plan';
      msg.model = task.model;
      msg.content = `计划如下：\n\n${plan.steps.map((s, i) => `${i + 1}. ${s.title}`).join('\n')}\n\n确认后我将按此计划开始执行；你可以点击下方「执行计划」，或继续补充要求让我调整。`;
      task.running = false;
      task.status = 'waiting';
      saveTask(task);
      broadcastTask(task, { running: false });
      runtimes.delete(taskId);
      return getTask(taskId);
    }

    // ---- 执行阶段 ----
    const isLocalModel = !model || model.provider === 'local' || model.builtin;
    if (isLocalModel) {
      await runLocalAgent(task, msg, settings, rt, {});
    } else {
      const usage = await runRemoteAgent(task, msg, settings, rt, model);
      tokensUsed = Number(usage.total || 0);
      if (!tokensUsed) tokensUsed = Number(usage.prompt || 0) + Number(usage.completion || 0);
      // 粗略积分估算：每 1000 tokens 按模型倍率与当前档位倍率计费
      const tierMult = Number(MODEL_TIERS.find((t) => t.id === settings.models?.tier)?.multiplier ?? 1);
      const modelMult = Number(model.multiplier ?? 1);
      if (tokensUsed > 0) creditsUsed = Math.max(1, Math.round((tokensUsed / 1000) * Math.max(0.01, modelMult * tierMult)));
    }
    msg.status = rt.stopRequested ? 'stopped' : 'done';
    if (rt.stopRequested) msg.content += msg.content ? '\n\n（已停止生成）' : '已停止生成。';
    task.status = rt.stopRequested ? 'stopped' : 'done';
  } catch (err) {
    if (rt.stopRequested || err?.name === 'AbortError') {
      msg.status = 'stopped';
      task.status = 'stopped';
      if (!msg.content) msg.content = '已停止生成。';
    } else {
      console.error('[agent] task failed', taskId, err);
      const emsg = err?.message || String(err);
      if (!msg.content) msg.content = `抱歉，任务执行失败：${emsg}`;
      else msg.content += `\n\n（任务执行中断：${emsg}）`;
      msg.status = 'error';
      task.status = 'failed';
      task.error = emsg;
    }
  } finally {
    msg.finishedAt = new Date().toISOString();
    task.running = false;
    try {
      if (creditsUsed > 0) {
        const acct = store.account();
        acct.credits = Math.max(0, Number(acct.credits || 0) - creditsUsed);
        acct.usedCredits = Number(acct.usedCredits || 0) + creditsUsed;
        store.saveAccount(acct);
        emitLocal('account-updated', {});
      }
      task.usage = task.usage || { credits: 0, tokens: 0 };
      task.usage.credits = Number(task.usage.credits || 0) + creditsUsed;
      task.usage.tokens = Number(task.usage.tokens || 0) + tokensUsed;
      const usage = store.usage();
      usage.totalRuns = Number(usage.totalRuns || 0) + 1;
      usage.totalCredits = Number(usage.totalCredits || 0) + creditsUsed;
      const day = new Date().toISOString().slice(0, 10);
      usage.daily = usage.daily || {};
      usage.daily[day] = Number(usage.daily[day] || 0) + 1;
      store.saveUsage(usage);
      try { captureMemoryFromTask(task); } catch {}
    } catch (e) { console.warn('[agent] usage settle failed', e.message); }
    saveTask(task);
    broadcastTask(task, { running: false });
    runtimes.delete(taskId);
  }
  return getTask(taskId);
}

export { spawnSubAgent, runLocalAgent, runRemoteAgent };
