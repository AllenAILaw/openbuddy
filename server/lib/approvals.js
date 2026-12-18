import { uid } from './defaults.js';
import { emitLocal, clientCount } from './events.js';

const pending = new Map();

export function createApproval(req) {
  const id = uid('apr');
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      emitLocal('approval-resolved', { id, decision: 'timeout' });
      resolve('deny');
    }, req.timeoutMs || 5 * 60 * 1000);
    pending.set(id, { ...req, id, resolve: (decision) => {
      clearTimeout(timer);
      pending.delete(id);
      emitLocal('approval-resolved', { id, decision });
      resolve(decision);
    }, createdAt: new Date().toISOString() });
    emitLocal('approval-request', publicApproval(pending.get(id)));
  });
}

export function publicApproval(a) {
  return {
    id: a.id, taskId: a.taskId, kind: a.kind, title: a.title, target: a.target,
    detail: a.detail, rule: a.rule || null, hints: a.hints || null,
    sensitive: !!a.sensitive, options: a.options || null, createdAt: a.createdAt,
    workspace: a.workspace || '', restricted: !!a.restricted,
  };
}

export function resolveApproval(id, decision) {
  const p = pending.get(id);
  if (!p) return false;
  p.resolve(decision);
  return true;
}

export function listApprovals() {
  return [...pending.values()].map(publicApproval);
}

export function cancelApprovalsForTask(taskId) {
  for (const p of [...pending.values()]) {
    if (p.taskId === taskId) p.resolve('deny');
  }
}

export function hasApprovalUI() { return clientCount() > 0; }
export { pending as pendingApprovals };
