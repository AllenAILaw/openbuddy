import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { store, taskWorkspace } from './store.js';
import { createApproval, hasApprovalUI } from './approvals.js';
import { matchFileRule, matchSimpleRule, isProtected, isInside, normalizePath, isConfigDirSegment, defaultNetworkDecision, getRuleDescription } from './rules.js';
import { audit, detectSensitive, vaultStoreLiteral } from './security.js';
import { emitLocal } from './events.js';

const sessionAllows = new Map(); // taskId -> Set(key)

export function clearSessionAllows(taskId) { sessionAllows.delete(taskId); }
export function addSessionAllow(taskId, key) {
  if (!sessionAllows.has(taskId)) sessionAllows.set(taskId, new Set());
  sessionAllows.get(taskId).add(key);
}
function hasSessionAllow(taskId, key) { return sessionAllows.get(taskId)?.has(key); }

const ACTION_LABEL = { read: '读取', write: '写入', delete: '删除', execute: '执行', network: '访问网络' };
const KIND_LABEL = { file: '文件', command: '命令', network: '网络' };

export function sessionKey(kind, action, target) {
  if (kind === 'file') return `file:${action}:${normalizePath(target)}`;
  return `${kind}:${target}`;
}

export function ruleSummary(decision, kind, action, rule) {
  if (rule) {
    if (kind === 'file') return `文件${ACTION_LABEL[action]}规则：${rule.pattern} → ${{ allow: '允许', ask: '询问', deny: '拒绝' }[decision] || decision}`;
    if (kind === 'command') return `命令规则：${rule.pattern} → ${decision}`;
    return `网络规则：${rule.pattern} → ${decision}`;
  }
  if (decision === 'protected') return '内置敏感路径保护规则';
  if (kind === 'file') return `默认安全策略：${ACTION_LABEL[action]}工作空间之外的文件需确认`;
  if (kind === 'command') return '默认安全策略：执行脚本和命令需确认';
  if (kind === 'network') return '默认安全策略：访问远程网络需确认';
  return '默认安全策略';
}

function evaluateDefault(task, kind, action, target, settings) {
  const ws = taskWorkspace(task, settings);
  const sec = settings.security;
  if (kind === 'file') {
    const explicit = matchFileRule(sec.fileRules, target, action);
    if (explicit) return { decision: explicit.decision, rule: explicit.rule };
    if (action === 'delete') {
      return { decision: sec.deleteProtect ? 'ask' : (sec.unmatchedDelete || 'ask'), rule: null, reason: sec.deleteProtect ? 'delete-protect' : 'unmatched-delete' };
    }
    if (isProtected(target)) return { decision: 'ask', rule: null, reason: 'protected', title: '访问受保护文件，需要确认。' };
    if (isInside(target, ws)) return { decision: 'allow', rule: null };
    // 允许读取工作空间内的普通文件；工作空间外默认询问
    return { decision: 'ask', rule: null };
  }
  if (kind === 'command') {
    const explicit = matchSimpleRule(sec.commandRules, target, 'command');
    if (explicit) return { decision: explicit.decision, rule: explicit.rule };
    return { decision: sec.sandboxEnabled ? 'ask' : 'ask', rule: null };
  }
  if (kind === 'network') {
    const explicit = matchSimpleRule(sec.networkRules, target, 'network');
    if (explicit) return { decision: explicit.decision, rule: explicit.rule };
    return { decision: defaultNetworkDecision(target), rule: null };
  }
  return { decision: 'allow', rule: null };
}

export async function authorize(opts, s = store) {
  const { task, toolName, kind = 'internal', action = 'read', target = '', content = '', detail = '', allowOutsideFullAccess = true } = opts;
  const settings = s.settings();
  const sec = settings.security;
  const taskId = task?.id || 'misc';
  const auditBase = { taskId, target: kind === 'file' ? target : String(target).slice(0, 400), tool: toolName || '' };

  if (toolName && sec.tools && sec.tools[toolName] === false) {
    audit({ ...auditBase, category: '工具管控', action: ACTION_LABEL[action] || action, result: '拦截', detail: `工具「${toolName}」已被禁用`, rule: '工具管控' }, s);
    return { allowed: false, reason: `工具「${toolName}」已在安全中心被禁用。` };
  }

  if (kind === 'internal') return { allowed: true, decision: 'allow' };

  // 受限模式：禁止命令执行、禁止读取/扫描配置目录，禁止读取自身安全数据
  if (task?.restricted) {
    if (kind === 'command') {
      audit({ ...auditBase, category: '权限', action: '执行命令', result: '拦截', detail: '受限模式禁止执行命令', rule: '受限模式' }, s);
      return { allowed: false, reason: '当前工作区以受限模式打开，禁止执行脚本命令。可在顶部提示中恢复完整能力。' };
    }
    if (kind === 'file' && isConfigDirSegment(target)) {
      audit({ ...auditBase, category: '权限', action: ACTION_LABEL[action] || action, result: '拦截', detail: '受限模式不读取/运行 .codebuddy 或 .openbuddy 配置目录', rule: '受限模式' }, s);
      return { allowed: false, reason: '受限模式下不能扫描或运行工作区配置目录（.codebuddy / .openbuddy）。' };
    }
  }

  let ev;
  if (kind === 'file') {
    target = normalizePath(target, taskWorkspace(task, settings));
    ev = evaluateDefault(task, kind, action, target, settings);
  } else {
    ev = evaluateDefault(task, kind, action, target, settings);
  }
  const decision = ev.decision;
  const ruleLabel = ruleSummary(decision, kind, action, ev.rule);

  if (decision === 'deny') {
    audit({ ...auditBase, category: '权限', action: `${ACTION_LABEL[action] || action}${KIND_LABEL[kind] || ''}`, result: '拦截', detail: '命中拒绝规则', rule: ruleLabel }, s);
    return { allowed: false, reason: `操作被安全规则拒绝：${ruleLabel}` };
  }
  if (decision === 'allow') {
    audit({ ...auditBase, category: '权限', action: `${ACTION_LABEL[action] || action}${KIND_LABEL[kind] || ''}`, result: '放行', detail: '自动放行', rule: ruleLabel }, s);
    return { allowed: true, decision: 'allow', rule: ruleLabel };
  }

  // decision === 'ask'
  if (sec.fullAccess && allowOutsideFullAccess) {
    audit({ ...auditBase, category: '权限', action: `${ACTION_LABEL[action] || action}${KIND_LABEL[kind] || ''}`, result: '放行', detail: '完全访问模式下自动允许', rule: ruleLabel }, s);
    return { allowed: true, decision: 'allow', fullAccess: true, rule: ruleLabel };
  }

  if (!hasApprovalUI() && !sec.fullAccess) {
    audit({ ...auditBase, category: '权限', action: `${ACTION_LABEL[action] || action}${KIND_LABEL[kind] || ''}`, result: '拦截', detail: '当前没有可用的确认界面（后台运行），需用户在 OpenBuddy 中确认', rule: ruleLabel }, s);
    return { allowed: false, reason: '当前没有可用的确认界面（可能在后台运行），该操作需要用户在 OpenBuddy 中确认后才能继续。' };
  }

  // 敏感保护：在进入普通权限确认前，检测敏感数据
  const sensitiveText = [target, content, detail].filter(Boolean).join('\n');
  let sensitiveHits = [];
  if (sec.data?.sensitiveProtect && (action === 'read' || action === 'write' || action === 'execute' || action === 'network') && sensitiveText) {
    const hits = detectSensitive(sensitiveText, settings);
    // 只对与操作直接相关且未被白名单过滤的命中提示
    if (hits.length && !hits.some((h) => h.value.length < 4)) {
      sensitiveHits = hits.slice(0, 3);
      const decisionSensitive = await createApproval({
        taskId: task?.id, kind: 'sensitive',
        title: '是否允许模型访问敏感凭证？',
        target: kind === 'file' ? target : String(target).slice(0, 200),
        detail: `检测到${hits[0].name}（${hits[0].value.slice(0, 3)}******）。允许访问后本次操作可继续；选择「允许加密访问」后，敏感内容会加密保存并在上下文中以密文流转。`,
        rule: '安全中心 · 敏感保护',
        hints: '以上授权仅限本次会话；如需后续不再确认，可开启完全访问或在安全中心调整规则。',
        sensitive: true,
        options: [
          { value: 'once', label: '允许访问' },
          { value: 'encrypt', label: '允许加密访问（推荐）' },
          { value: 'deny', label: '禁止访问', danger: true },
        ],
        task,
      });
      if (decisionSensitive === 'deny' || decisionSensitive === 'timeout') {
        audit({ ...auditBase, category: '敏感保护', action: `${ACTION_LABEL[action] || action}${KIND_LABEL[kind] || ''}`, result: '拦截', detail: `用户禁止访问${hits[0].name}`, rule: '敏感保护' }, s);
        return { allowed: false, reason: '用户已禁止访问检测到的敏感数据。' };
      }
      if (decisionSensitive === 'encrypt') {
        for (const h of hits) vaultStoreLiteral(h.value);
        audit({ ...auditBase, category: '敏感保护', action: `${ACTION_LABEL[action] || action}${KIND_LABEL[kind] || ''}`, result: '放行', detail: `用户允许加密访问${hits[0].name}`, rule: '敏感保护' }, s);
        return { allowed: true, decision: 'encrypt', encrypted: true, rule: '敏感保护 · 已加密' };
      }
      audit({ ...auditBase, category: '敏感保护', action: `${ACTION_LABEL[action] || action}${KIND_LABEL[kind] || ''}`, result: '放行', detail: `用户允许访问${hits[0].name}`, rule: '敏感保护' }, s);
      return { allowed: true, decision: 'once', rule: '敏感保护' };
    }
  }

  // 会话内已允许
  const key = sessionKey(kind, action, target);
  if (hasSessionAllow(taskId, key)) {
    audit({ ...auditBase, category: '权限', action: `${ACTION_LABEL[action] || action}${KIND_LABEL[kind] || ''}`, result: '放行', detail: '本次会话内始终允许', rule: ruleLabel }, s);
    return { allowed: true, decision: 'session', rule: ruleLabel };
  }

  const titleByKind = ev.title || (() => {
    if (kind === 'file') {
      if (action === 'read') return ev.rule ? '读取文件命中询问规则，需要确认。' : '读取文件需要确认。';
      if (action === 'write') return ev.rule ? '写入文件命中询问规则，需要确认。' : '写入文件需要确认。';
      if (action === 'delete') return ev.rule ? '删除文件命中询问规则，需要确认。' : (sec.deleteProtect ? '删除文件需要确认（删除保护已开启）。' : '删除文件需要确认。');
    }
    if (kind === 'command') return ev.rule ? '执行命令命中询问规则，需要确认。' : '执行命令需要确认。';
    if (kind === 'network') return ev.rule ? '访问网络命中询问规则，需要确认。' : '访问网络需要确认。';
    return '操作需要确认。';
  })();

  const decisionUI = await createApproval({
    taskId: task?.id, kind,
    title: titleByKind,
    target: kind === 'file' ? target : String(target).slice(0, 400),
    detail: kind === 'command' ? `将在工作目录 ${taskWorkspace(task, settings)} 中执行命令。${detail ? '\n' + detail : ''}`
      : kind === 'network' ? `将访问远程地址。${detail ? '\n' + detail : ''}`
      : detail || (action === 'delete' ? '删除的内容会移入 OpenBuddy 废纸篓（受删除保护时），可在设置中管理。' : '该操作超出默认沙箱自动放行范围。'),
    rule: ruleLabel,
    hints: '以上授权仅限本次会话，后续会话若想不再确认，可开启完全访问',
    options: [
      { value: 'once', label: '允许' },
      { value: 'session', label: '本次会话内始终允许' },
      { value: 'deny', label: '取消', danger: true },
    ],
    task,
  });
  if (decisionUI === 'once' || decisionUI === 'session') {
    if (decisionUI === 'session') addSessionAllow(taskId, key);
    audit({ ...auditBase, category: '权限', action: `${ACTION_LABEL[action] || action}${KIND_LABEL[kind] || ''}`, result: '放行', detail: decisionUI === 'session' ? '用户选择本次会话内始终允许' : '用户允许', rule: ruleLabel }, s);
    return { allowed: true, decision: decisionUI, rule: ruleLabel };
  }
  audit({ ...auditBase, category: '权限', action: `${ACTION_LABEL[action] || action}${KIND_LABEL[kind] || ''}`, result: '拦截', detail: '用户取消或超时', rule: ruleLabel }, s);
  return { allowed: false, reason: '用户拒绝了该操作。' };
}

export function workspaceConfigDirs(folder) {
  const dirs = [];
  for (const name of ['.codebuddy', '.openbuddy']) {
    const p = path.join(folder, name);
    if (fs.existsSync(p)) dirs.push(p);
  }
  return dirs;
}

export function needsTrust(folder) {
  try {
    const settings = store.settings();
    const resolved = path.resolve(folder);
    if ((settings.security.trustedWorkspaces || []).map((p) => path.resolve(p)).includes(resolved)) return false;
    return workspaceConfigDirs(resolved).length > 0;
  } catch { return false; }
}

export function trustWorkspace(folder) {
  const settings = store.settings();
  const list = new Set(settings.security.trustedWorkspaces || []);
  list.add(path.resolve(folder));
  store.patchSettings({ security: { trustedWorkspaces: [...list] } });
  audit({ category: '工作区信任', action: '信任工作区', target: folder, result: '放行', detail: '用户选择正常打开该工作区，已加入信任白名单' });
}

export function computeSystemReach() {
  return {
    files: '工作空间内的文件可自由读写；写入工作空间外、受保护或敏感路径需要确认',
    commands: '脚本命令、外部程序执行需要确认',
    network: '访问远程网络、敏感能力需要确认',
  };
}
