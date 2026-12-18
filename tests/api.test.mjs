// OpenBuddy 接口测试：在临时数据目录中启动真实服务并跑通核心链路
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'openbuddy-test-'));
process.env.OPENBUDDY_HOME = tmpHome;

let baseUrl = '';
let server = null;
let scheduler = null;

async function call(method, p, body, isForm = false) {
  const init = { method, headers: {} };
  if (body !== undefined) {
    if (isForm) init.body = body;
    else { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body); }
  }
  const res = await fetch(baseUrl + p, init);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

before(async () => {
  const mod = await import('../server/index.js');
  const handle = await mod.startServer({ port: 0, host: '127.0.0.1' });
  server = handle.server;
  baseUrl = handle.url;
  scheduler = await import('../server/lib/scheduler.js');
});

after(async () => {
  try { scheduler?.stopScheduler?.(); } catch {}
  await new Promise((resolve) => server ? server.close(resolve) : resolve());
  try { fs.rmSync(tmpHome, { recursive: true, force: true }); } catch {}
});

test('健康检查与登录引导接口无需登录', async () => {
  const health = await call('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  assert.equal(health.data.name, 'OpenBuddy');

  const boot = await call('GET', '/api/bootstrap');
  assert.equal(boot.status, 200);
  assert.equal(boot.data.ok, true);
  assert.equal(boot.data.session.loggedIn, false);
  assert.ok(boot.data.experts.length > 5);
  assert.ok(boot.data.skills.length > 5);

  const tasks = await call('GET', '/api/tasks');
  assert.equal(tasks.status, 401);
  assert.equal(tasks.data.code, 'UNAUTHENTICATED');
});

test('本地登录与会话', async () => {
  const login = await call('POST', '/api/login', { phone: '13800000000' });
  assert.equal(login.status, 200);
  assert.equal(login.data.ok, true);
  const boot = await call('GET', '/api/bootstrap');
  assert.equal(boot.data.session.loggedIn, true);
});

test('设置读写与账户积分', async () => {
  const patch = await call('PATCH', '/api/settings', { appearance: { theme: 'dark' } });
  assert.equal(patch.status, 200);
  assert.equal((await call('GET', '/api/bootstrap')).data.settings.appearance.theme, 'dark');
  const claim = await call('POST', '/api/account/credits/claim', {});
  assert.equal(claim.status, 200);
  assert.equal(claim.data.ok, true);
});

test('任务创建、消息与本地助手回复', async () => {
  const created = await call('POST', '/api/tasks', { title: '测试任务', category: '通用' });
  assert.equal(created.status, 200);
  const id = created.data.task.id;
  assert.ok(id);

  const sent = await call('POST', `/api/tasks/${id}/messages`, { content: '你好，请介绍你自己' });
  assert.equal(sent.status, 200);
  assert.equal(sent.data.ok, true);

  let detail = null;
  for (let i = 0; i < 80; i++) {
    await new Promise((r) => setTimeout(r, 150));
    detail = await call('GET', `/api/tasks/${id}`);
    const msgs = detail.data.task.messages || [];
    if (!detail.data.running && msgs.some((m) => m.role === 'assistant')) break;
  }
  assert.notEqual(detail.data.task.status, 'failed', '任务不应失败：' + (detail.data.task.error || ''));
  assert.equal(detail.data.task.error, null);
  const msgs = detail.data.task.messages || [];
  assert.ok(msgs.some((m) => m.role === 'user'));
  const reply = msgs.find((m) => m.role === 'assistant');
  assert.ok(reply, '应生成助手回复');
  assert.ok(reply.content.length > 5);

  const patched = await call('PATCH', `/api/tasks/${id}`, { title: '改名后的任务', pinned: true });
  assert.equal(patched.data.task.title, '改名后的任务');
  assert.equal(patched.data.task.pinned, true);

  const shared = await call('POST', `/api/tasks/${id}/share`, {});
  assert.equal(shared.status, 200);
  assert.ok(shared.data.share?.id || shared.data.id);

  const del = await call('DELETE', `/api/tasks/${id}`);
  assert.equal(del.status, 200);
  assert.equal((await call('GET', `/api/tasks/${id}`)).status, 404);
});

test('multipart 上传（含中文文件名）与资料库', async () => {
  const form = new FormData();
  form.append('file', new Blob(['# OpenBuddy 测试文档\n\n你好世界'], { type: 'text/markdown' }), '测试文档.md');
  form.append('note', '上传测试');
  const up = await call('POST', '/api/uploads', form, true);
  assert.equal(up.status, 200, JSON.stringify(up.data));
  assert.equal(up.data.files.length, 1);
  assert.equal(up.data.files[0].name, '测试文档.md');
  assert.ok(up.data.files[0].size > 0);

  const note = await call('POST', '/api/library', { title: '测试笔记', type: 'note', content: '资料库正文' });
  assert.equal(note.status, 200);
  const list = await call('GET', '/api/library');
  assert.equal(list.status, 200);
  assert.ok((list.data.items || []).some((x) => x.title === '测试笔记'));

  const form2 = new FormData();
  form2.append('file', new Blob(['csv,data\n1,2'], { type: 'text/csv' }), 'data.csv');
  const up2 = await call('POST', '/api/library/upload', form2, true);
  assert.equal(up2.status, 200, JSON.stringify(up2.data));
  assert.equal(up2.data.item.title, 'data.csv');
});

test('定时任务、记忆与专家数据', async () => {
  const sched = await call('POST', '/api/scheduled', {
    title: '每日测试', prompt: '每日测试内容', cron: '0 9 * * *',
  });
  assert.equal(sched.status, 200, JSON.stringify(sched.data));
  const sch = sched.data.item || sched.data.scheduled || sched.data.task;
  assert.ok(sch?.id);
  const list = await call('GET', '/api/scheduled');
  assert.ok(list.data.scheduled.some((s) => s.id === sch.id));

  const mem = await call('POST', '/api/memory', { content: '用户偏好简洁的回答', category: 'preference' });
  assert.equal(mem.status, 200, JSON.stringify(mem.data));
  assert.ok((await call('GET', '/api/memory')).data.memory.items.length >= 1);

  const experts = await call('GET', '/api/experts');
  assert.equal(experts.status, 200);
  assert.ok(experts.data.experts.length > 5);
});

test('数据导出与静态页面回落', async () => {
  const exp = await call('GET', '/api/data/export');
  assert.equal(exp.status, 200);
  const html = await fetch(baseUrl + '/some/spa/route');
  assert.equal(html.status, 200);
  assert.match(await html.text(), /<div id="root">/);
});
