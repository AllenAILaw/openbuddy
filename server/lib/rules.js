import path from 'node:path';
import os from 'node:os';
import { store } from './store.js';

export function normalizePath(p, cwd = process.cwd()) {
  if (!p) return cwd;
  let s = String(p).trim();
  if (s.startsWith('~')) s = path.join(os.homedir(), s.slice(1));
  if (!path.isAbsolute(s)) s = path.resolve(cwd, s);
  try { return path.resolve(s); } catch { return s; }
}

export function isInside(child, parent) {
  if (!child || !parent) return false;
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function globToRegExp(glob, { pathMode = true } = {}) {
  let g = String(glob || '').trim();
  if (g.startsWith('~/')) g = path.join(os.homedir(), g.slice(2));
  let re = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*') {
      if (g[i + 1] === '*') {
        re += '.*';
        i++;
        if (g[i + 1] === '/') i++;
      } else {
        re += pathMode ? '[^/]*' : '.*';
      }
    } else if (c === '?') {
      re += '.';
    } else {
      re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${re}$`, 'i');
}

export function matchRule(pattern, value, mode = 'file') {
  if (!pattern) return false;
  const v = String(value || '');
  const p = String(pattern).trim();
  try {
    if (p.startsWith('/') && p.endsWith('/') && p.length > 2) return new RegExp(p.slice(1, -1), 'i').test(v);
    if (/[*?]/.test(p)) {
      const re = globToRegExp(p, { pathMode: mode === 'file' });
      if (re.test(v)) return true;
      if (mode === 'file') {
        // 目录模式：~/Documents 也匹配其下全部内容
        const norm = normalizePath(p);
        if (isInside(v, norm)) return true;
        return re.test(normalizePath(v));
      }
      return false;
    }
    if (mode === 'file') {
      if (isInside(value, normalizePath(p))) return true;
      return normalizePath(v) === normalizePath(p);
    }
    if (mode === 'command') {
      return v.trim().startsWith(p) || v.includes(p);
    }
    if (mode === 'network') {
      const host = (() => { try { return new URL(v).hostname; } catch { return v; } })();
      return host === p || host.endsWith('.' + p);
    }
    return v.includes(p);
  } catch { return false; }
}

export const PROTECTED_FILE_PATTERNS = [
  '~/.ssh', '~/.ssh/**', '**/.ssh/**',
  '**/.env', '**/.env.*', '**/*.env',
  '**/id_rsa', '**/id_rsa.*', '**/id_ed25519*', '**/id_ecdsa*',
  '**/*.pem', '**/*.key', '**/*.p12', '**/*.pfx', '**/*.keystore',
  '~/Library/Keychains/**', '~/Library/Cookies/**', '~/Library/Application Support/Google/Chrome/**/Cookies',
  '/etc/shadow', '/etc/sudoers', '/etc/ssh/**',
  '~/.aws/credentials', '~/.config/gcloud/**', '~/.kube/config', '~/.docker/config.json',
  '~/.npmrc', '~/.netrc', '~/.git-credentials', '~/.zsh_history', '~/.bash_history',
  '~/.openbuddy/secret.key', '~/.openbuddy/vault.json', '~/.openbuddy/settings.json',
];

export function isProtected(pathValue) {
  return PROTECTED_FILE_PATTERNS.some((p) => matchRule(p, pathValue, 'file'));
}

export function isConfigDirSegment(pathValue) {
  const parts = String(pathValue).split(path.sep);
  return parts.some((p) => p === '.codebuddy' || p === '.openbuddy');
}

export function matchFileRule(rules, target, action) {
  for (const r of rules || []) {
    if (!r || r.enabled === false || !r.pattern) continue;
    if (matchRule(r.pattern, target, 'file')) {
      const dec = r[action];
      if (dec && dec !== 'inherit') return { decision: dec, rule: r };
    }
  }
  return null;
}

export function matchSimpleRule(rules, target, mode) {
  for (const r of rules || []) {
    if (!r || r.enabled === false || !r.pattern) continue;
    if (matchRule(r.pattern, target, mode)) return { decision: r.action || 'ask', rule: r };
  }
  return null;
}

export function getRuleDescription(rule, kind) {
  if (!rule) return '';
  if (kind === 'file') return `路径规则「${rule.pattern}」`;
  if (kind === 'command') return `命令规则「${rule.pattern}」`;
  return `网络规则「${rule.pattern}」`;
}

export function defaultNetworkDecision(url) {
  try {
    const u = new URL(url);
    const h = u.hostname;
    if (['localhost', '127.0.0.1', '::1', '0.0.0.0'].includes(h) || h.endsWith('.local')) return 'allow';
  } catch {}
  return 'ask';
}
