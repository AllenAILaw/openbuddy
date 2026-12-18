#!/usr/bin/env node
// 开发模式：同时启动 API 服务（3210）与 Vite 前端开发服务器（5173）
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bin = (name) => path.join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? `${name}.cmd` : name);
const children = [];

function run(label, command, args, env = {}) {
  const child = spawn(command, args, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env } });
  children.push(child);
  child.on('exit', (code, signal) => {
    if (signal) return;
    console.log(`[dev] ${label} 已退出（code=${code}）`);
    if (code && code !== 0) shutdown(code);
  });
  return child;
}

function shutdown(code = 0) {
  for (const c of children) {
    try { c.kill('SIGTERM'); } catch {}
  }
  setTimeout(() => process.exit(code), 300);
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

if (!fs.existsSync(bin('vite'))) {
  console.error('[dev] 未找到依赖，请先执行 npm install');
  process.exit(1);
}

run('api', process.execPath, ['server/index.js'], { PORT: process.env.PORT || '3210' });
run('web', bin('vite'), ['--host', '127.0.0.1', '--port', '5173']);

console.log('[dev] API: http://127.0.0.1:3210  Web: http://127.0.0.1:5173');
