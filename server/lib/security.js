import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { store } from './store.js';
import { uid } from './defaults.js';

// ---------------- 审计日志 ----------------
export function audit(entry, s = store) {
  try {
    // 第二个参数既可以是 store 模块（默认），也可以是 settings() 返回的设置对象
    const settings = typeof s?.settings === 'function' ? s.settings() : s;
    const log = [...(settings.security?.auditLog || [])];
    log.unshift({
      id: uid('aud'), time: new Date().toISOString(), category: '权限', action: '', target: '',
      result: 'allowed', rule: '', detail: '', ...entry,
    });
    if (log.length > 500) log.length = 500;
    if (typeof s?.patchSettings === 'function') s.patchSettings({ security: { auditLog: log } });
    else store.patchSettings({ security: { auditLog: log } });
  } catch (err) { console.error('[audit]', err); }
}

// ---------------- 敏感内容检测 ----------------
function shannonEntropy(str) {
  const freq = {};
  for (const ch of str) freq[ch] = (freq[ch] || 0) + 1;
  let H = 0;
  for (const n of Object.values(freq)) { const p = n / str.length; H -= p * Math.log2(p); }
  return H;
}

export function detectSensitive(text, settings = store.settings()) {
  const out = [];
  const sec = settings.security?.sensitive;
  if (!sec || settings.security?.data?.sensitiveProtect === false) return out;
  const s = String(text || '');
  if (!s) return out;
  const whitelist = sec.whitelist || [];
  for (const rule of sec.rules || []) {
    if (rule.status !== 'enabled') continue;
    if (rule.mode === 'entropy') {
      if (sec.detection?.entropy === false) continue;
      for (const m of s.matchAll(/[A-Za-z0-9+/=_\-.]{20,}/g)) {
        const tok = m[0];
        if (!/[A-Za-z]/.test(tok) || !/\d/.test(tok)) continue;
        if (shannonEntropy(tok) < 4.3) continue;
        if (whitelist.some((w) => tok.startsWith(w))) continue;
        out.push({ ruleId: rule.id, name: rule.name, value: tok, start: m.index, end: m.index + tok.length });
      }
      continue;
    }
    if (rule.mode === 'keyword' && sec.detection?.keyword === false) continue;
    if (rule.mode === 'regex' && sec.detection?.regex === false) continue;
    let re;
    try { re = new RegExp(rule.pattern, 'g'); } catch { continue; }
    for (const m of s.matchAll(re)) {
      const val = m[0];
      if (!val) continue;
      if (whitelist.some((w) => val.startsWith(w))) continue;
      out.push({ ruleId: rule.id, name: rule.name, value: val, start: m.index, end: m.index + (val.length || 1) });
      if (out.length > 20) break;
    }
  }
  // 去重、去除重叠
  const sorted = out.sort((a, b) => a.start - b.start);
  const filtered = [];
  for (const item of sorted) {
    if (filtered.length && item.start < filtered[filtered.length - 1].end) continue;
    filtered.push(item);
  }
  return filtered;
}

export function maskSensitive(text, settings) {
  const items = detectSensitive(text, settings);
  let out = String(text || '');
  for (const it of [...items].reverse()) {
    const masked = it.value.length <= 8 ? '******' : `${it.value.slice(0, 3)}******${it.value.slice(-2)}`;
    out = out.slice(0, it.start) + masked + out.slice(it.end);
  }
  return out;
}

// ---------------- 敏感数据保险库（AES-256-GCM） ----------------
function vaultKey() {
  const v = store.vault();
  if (v.key) return Buffer.from(v.key, 'hex');
  const key = crypto.randomBytes(32);
  store.saveVault({ ...v, key: key.toString('hex') });
  return key;
}

export function vaultEncrypt(plain) {
  const key = vaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}.${tag.toString('base64')}.${enc.toString('base64')}`;
}

export function vaultDecrypt(payload) {
  try {
    const key = vaultKey();
    const [ivB, tagB, dataB] = String(payload).split('.');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(dataB, 'base64')), decipher.final()]).toString('utf8');
  } catch { return ''; }
}

export function vaultStoreLiteral(literal) {
  const v = store.vault();
  const entries = v.entries || {};
  const exists = Object.values(entries).some((e) => e.plain === literal);
  if (exists) return;
  entries[uid('enc')] = { plain: literal, cipher: vaultEncrypt(literal), createdAt: new Date().toISOString() };
  store.saveVault({ ...v, entries });
}

/** 将已批准加密保护的敏感明文加密后存入保险库，返回带密文标记的文本。 */
export function protectAtRest(text) {
  let s = String(text ?? '');
  const v = store.vault();
  const entries = v.entries || {};
  const plains = [...new Set(Object.values(entries).map((e) => e.plain).filter((p) => p && p.length >= 4))]
    .sort((a, b) => b.length - a.length);
  for (const plain of plains) {
    if (!s.includes(plain)) continue;
    const entry = Object.entries(entries).find(([, e]) => e.plain === plain);
    if (!entry) continue;
    s = s.split(plain).join(`⟦enc:${entry[0]}⟧`);
  }
  return s;
}

export function revealFromStorage(text) {
  let s = String(text ?? '');
  return s.replace(/⟦enc:([a-z0-9_]+)⟧/g, (m, id) => {
    const entry = store.vault().entries?.[id];
    if (!entry) return m;
    return vaultDecrypt(entry.cipher) || entry.plain || m;
  });
}

export function encryptVaultEntry(id) {
  const v = store.vault();
  const entry = v.entries?.[id];
  if (!entry) return null;
  entry.plain = entry.plain ? entry.plain : '';
  store.saveVault(v);
  return `⟦enc:${id}⟧`;
}

export function encryptSensitiveText(text, literal) {
  vaultStoreLiteral(literal);
  return protectAtRest(text);
}

// ---------------- 文件备份 ----------------
export function backupFile(taskId, filePath) {
  const settings = store.settings();
  const sec = settings.security;
  if (!sec.autoBackup) return null;
  if (!fs.existsSync(filePath)) return null; // 新建文件不备份
  const st = fs.statSync(filePath);
  if (!st.isFile()) return null;
  const maxFile = (sec.backupFileMaxMB || 100) * 1024 * 1024;
  if (st.size > maxFile) return null;
  const dir = path.join(store.paths.backups, taskId || 'misc');
  fs.mkdirSync(dir, { recursive: true });
  const safeName = path.basename(filePath);
  const backupName = `${Date.now()}-${safeName}`;
  const backupPath = path.join(dir, backupName);
  try { fs.copyFileSync(filePath, backupPath); } catch (err) { console.error('[backup]', err); return null; }
  const rec = {
    id: uid('bak'), taskId: taskId || null, originalPath: path.resolve(filePath), backupPath,
    name: safeName, size: st.size, createdAt: new Date().toISOString(),
  };
  const list = store.backups();
  list.unshift(rec);
  // 控制共享备份空间上限，优先清理最早的备份
  const totalLimit = (sec.backupTotalMB || 3000) * 1024 * 1024;
  let total = list.reduce((a, b) => a + (b.size || 0), 0);
  while (total > totalLimit && list.length > 1) {
    const old = list.pop();
    try { fs.rmSync(old.backupPath, { force: true }); } catch {}
    total -= old.size || 0;
  }
  store.saveBackups(list);
  return rec;
}

export function restoreBackup(id) {
  const list = store.backups();
  const rec = list.find((b) => b.id === id);
  if (!rec) throw new Error('备份记录不存在');
  if (!fs.existsSync(rec.backupPath)) throw new Error('备份文件已被清理');
  fs.mkdirSync(path.dirname(rec.originalPath), { recursive: true });
  backupFile(rec.taskId, rec.originalPath);
  fs.copyFileSync(rec.backupPath, rec.originalPath);
  return rec;
}

export function backupsForTask(taskId) {
  return store.backups().filter((b) => !taskId || b.taskId === taskId);
}

// ---------------- 简单行级 diff ----------------
export function lineDiff(before, after) {
  const a = String(before ?? '').split('\n');
  const b = String(after ?? '').split('\n');
  const n = a.length, m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const ops = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { ops.push({ type: 'same', text: a[i] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ type: 'del', text: a[i] }); i++; }
    else { ops.push({ type: 'add', text: b[j] }); j++; }
  }
  while (i < n) ops.push({ type: 'del', text: a[i++] });
  while (j < m) ops.push({ type: 'add', text: b[j++] });
  // 合并为 hunk，省略过长的相同片段
  const lines = [];
  let stat = { added: 0, removed: 0 };
  for (const op of ops) {
    if (op.type === 'same') lines.push({ type: 'context', text: op.text });
    else { lines.push({ type: op.type, text: op.text }); if (op.type === 'add') stat.added++; else stat.removed++; }
  }
  // 只保留变更附近 3 行上下文
  const keep = new Array(lines.length).fill(false);
  lines.forEach((l, idx) => { if (l.type !== 'context') for (let k = Math.max(0, idx - 3); k <= Math.min(lines.length - 1, idx + 3); k++) keep[k] = true; });
  const out = [];
  let skipped = 0;
  lines.forEach((l, idx) => {
    if (keep[idx]) {
      if (skipped) { out.push({ type: 'meta', text: `… 省略 ${skipped} 行未变更内容` }); skipped = 0; }
      out.push(l);
    } else skipped++;
  });
  if (!out.length) out.push({ type: 'meta', text: '文件内容无变化' });
  return { stat, lines: out };
}

// ---------------- 删除保护：移入废纸篓 ----------------
export function moveToTrash(targetPath) {
  const trashDir = path.join(store.paths.trash, new Date().toISOString().replace(/[:.]/g, '-'));
  fs.mkdirSync(trashDir, { recursive: true });
  const dest = path.join(trashDir, path.basename(targetPath));
  fs.renameSync(targetPath, dest);
  return dest;
}
