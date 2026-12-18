import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { defaultSettings, defaultAccount, defaultModels, builtinExperts, builtinSkills, builtinConnectors, defaultDiscoverItems, uid, DEFAULT_WORKSPACE } from './defaults.js';

export const DATA_HOME = process.env.OPENBUDDY_HOME || path.join(os.homedir(), '.openbuddy');

function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); }

export function storagePaths(home = DATA_HOME) {
  return {
    home,
    files: path.join(home, 'files'),
    backups: path.join(home, 'backups'),
    trash: path.join(home, 'trash'),
    uploads: path.join(home, 'uploads'),
    skills: path.join(home, 'skills'),
    tasks: path.join(home, 'tasks'),
  };
}

export class Store {
  constructor(home = DATA_HOME) {
    this.home = home;
    this.paths = storagePaths(home);
    ensureDir(home);
    for (const d of ['files', 'backups', 'trash', 'uploads', 'skills', 'tasks']) ensureDir(path.join(home, d));
    this.cache = new Map();
    this.seeded = false;
    this.init();
  }

  file(name) { return path.join(this.home, `${name}.json`); }

  read(name, fallback = null) {
    if (this.cache.has(name)) return this.cache.get(name);
    const f = this.file(name);
    if (!fs.existsSync(f)) return fallback;
    try {
      const data = JSON.parse(fs.readFileSync(f, 'utf8'));
      this.cache.set(name, data);
      return data;
    } catch (err) {
      // 损坏文件保留备份，避免静默覆盖用户数据
      try { fs.copyFileSync(f, `${f}.corrupt-${Date.now()}`); } catch {}
      return fallback;
    }
  }

  write(name, data) {
    ensureDir(this.home);
    const f = this.file(name);
    const tmp = `${f}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, f);
    this.cache.set(name, data);
    return data;
  }

  update(name, fallback, updater) {
    const cur = this.read(name, fallback);
    const next = updater(cur);
    return this.write(name, next === undefined ? cur : next);
  }

  init() {
    const needSeed = !fs.existsSync(this.file('settings'));
    if (!fs.existsSync(this.file('settings'))) this.write('settings', defaultSettings());
    if (!fs.existsSync(this.file('account'))) this.write('account', defaultAccount());
    if (!fs.existsSync(this.file('session'))) this.write('session', { loggedIn: false, lastLoginAt: null });
    if (!fs.existsSync(this.file('models'))) this.write('models', defaultModels());
    if (!fs.existsSync(this.file('tasks'))) this.write('tasks', []);
    if (!fs.existsSync(this.file('groups'))) this.write('groups', []);
    if (!fs.existsSync(this.file('experts'))) this.write('experts', builtinExperts());
    if (!fs.existsSync(this.file('skills'))) this.write('skills', builtinSkills());
    if (!fs.existsSync(this.file('connectors'))) this.write('connectors', builtinConnectors());
    if (!fs.existsSync(this.file('projects'))) this.write('projects', []);
    if (!fs.existsSync(this.file('shares'))) this.write('shares', []);
    if (!fs.existsSync(this.file('library'))) this.write('library', []);
    if (!fs.existsSync(this.file('feedback'))) this.write('feedback', []);
    if (!fs.existsSync(this.file('backups'))) this.write('backups', []);
    if (!fs.existsSync(this.file('apps'))) this.write('apps', [
      { id: 'app-moka', name: 'Moka HR 智能体', desc: '读取招聘流程信息并协同处理候选人沟通任务', authorizedAt: new Date(Date.now() - 86400000 * 6).toISOString(), icon: 'briefcase' },
      { id: 'app-stock', name: '腾讯自选股', desc: '读取自选股列表与行情摘要', authorizedAt: new Date(Date.now() - 86400000 * 12).toISOString(), icon: 'trending-up' },
      { id: 'app-xiaoe', name: '小鹅通', desc: '获取课程与学员信息，辅助生成运营内容', authorizedAt: new Date(Date.now() - 86400000 * 20).toISOString(), icon: 'graduation-cap' },
      { id: 'app-fabao', name: '法宝灵境', desc: '法律法规与案例检索增强', authorizedAt: new Date(Date.now() - 86400000 * 28).toISOString(), icon: 'scale' },
    ]);
    if (!fs.existsSync(this.file('notifications'))) this.write('notifications', [
      { id: uid('ntf'), title: '欢迎使用 OpenBuddy', body: '本地优先的开源 AI 工作台已就绪。点击左下角头像可进入设置，配置你自己的模型。', createdAt: new Date().toISOString(), read: false, type: 'system' },
      { id: uid('ntf'), title: '每日积分可领取', body: 'Buddy 加油站每日可领取 100 积分，记得去左下角头像菜单领取。', createdAt: new Date().toISOString(), read: false, type: 'promo' },
    ]);
    if (!fs.existsSync(this.file('memory'))) this.write('memory', { items: [], lastNightlyRun: null });
    if (!fs.existsSync(this.file('scheduled'))) {
      const now = new Date();
      const scheduled = [{
        id: uid('sch'),
        title: '生成昨日 AI 重点资讯总结',
        prompt: '请帮我汇总昨日 AI 领域重点资讯，输出一份简洁的摘要报告。',
        cron: '0 9 * * *',
        scheduleLabel: '每天 09:00',
        status: 'paused',
        recommended: true,
        createdAt: now.toISOString(),
        lastRunAt: null,
        nextRunAt: null,
        modelId: 'openbuddy-local',
        workspace: '',
        notify: true,
      }];
      this.write('scheduled', scheduled);
    }
    if (!fs.existsSync(this.file('vault'))) this.write('vault', { key: null, entries: {} });
    if (!fs.existsSync(this.file('drafts'))) this.write('drafts', {});
    if (!fs.existsSync(this.file('usage'))) this.write('usage', { totalRuns: 0, totalCredits: 0, daily: {} });
    this.seeded = needSeed;
  }

  // ---- convenience accessors ----
  settings() { return this.read('settings', defaultSettings()); }
  saveSettings(s) { return this.write('settings', s); }
  patchSettings(patch) {
    const s = this.settings();
    const deep = (a, b) => {
      for (const [k, v] of Object.entries(b || {})) {
        if (v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) deep(a[k], v);
        else a[k] = v;
      }
    };
    deep(s, patch);
    return this.saveSettings(s);
  }
  account() { return this.read('account', defaultAccount()); }
  saveAccount(a) { return this.write('account', a); }
  session() { return this.read('session', { loggedIn: false }); }
  saveSession(s) { return this.write('session', s); }
  models() { return this.read('models', defaultModels()); }
  saveModels(m) { return this.write('models', m); }
  tasks() { return this.read('tasks', []); }
  saveTasks(t) { return this.write('tasks', t); }
  groups() { return this.read('groups', []); }
  saveGroups(g) { return this.write('groups', g); }
  experts() { return this.read('experts', builtinExperts()); }
  saveExperts(e) { return this.write('experts', e); }
  skills() { return this.read('skills', builtinSkills()); }
  saveSkills(s) { return this.write('skills', s); }
  connectors() { return this.read('connectors', builtinConnectors()); }
  saveConnectors(c) { return this.write('connectors', c); }
  memory() { return this.read('memory', { items: [], lastNightlyRun: null }); }
  saveMemory(m) { return this.write('memory', m); }
  scheduled() { return this.read('scheduled', []); }
  saveScheduled(s) { return this.write('scheduled', s); }
  library() { return this.read('library', []); }
  saveLibrary(l) { return this.write('library', l); }
  projects() { return this.read('projects', []); }
  saveProjects(p) { return this.write('projects', p); }
  shares() { return this.read('shares', []); }
  saveShares(s) { return this.write('shares', s); }
  notifications() { return this.read('notifications', []); }
  saveNotifications(n) { return this.write('notifications', n); }
  apps() { return this.read('apps', []); }
  saveApps(a) { return this.write('apps', a); }
  feedback() { return this.read('feedback', []); }
  saveFeedback(f) { return this.write('feedback', f); }
  backups() { return this.read('backups', []); }
  saveBackups(b) { return this.write('backups', b); }
  vault() { return this.read('vault', { key: null, entries: {} }); }
  saveVault(v) { return this.write('vault', v); }
  usage() { return this.read('usage', { totalRuns: 0, totalCredits: 0, daily: {} }); }
  saveUsage(u) { return this.write('usage', u); }
}

export const store = new Store();

export function taskWorkspace(task, s = store.settings()) {
  const p = task?.workspace || s.general?.defaultWorkspace || DEFAULT_WORKSPACE;
  try { fs.mkdirSync(p, { recursive: true }); } catch {}
  return p;
}
