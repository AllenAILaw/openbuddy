import React, { useEffect, useState } from 'react';
import { Mail, FileSpreadsheet, BookOpen, Library as LibIcon, Plug, ShieldCheck, Check, ChevronLeft, RefreshCw, Unplug, Info, Lightbulb, Sparkles, ArrowLeft } from 'lucide-react';
import { api, fmtTime, navigate } from '../lib/api';
import { useApp } from '../lib/state';
import { Field, Switch, Tag, EmptyState } from './ui';
import { DiscoverPage } from './DiscoverPage';

const SERVICES: Record<string, { name: string; icon: any; desc: string; color: string; blurb: string; fields: { key: string; label: string; placeholder: string; type?: string; hint?: string }[]; connectedText: string }> = {
  email: {
    name: '我的邮箱', icon: Mail, color: '#3b82f6',
    desc: '连接你的邮箱，让 AI 帮你读邮件、整理待办、起草回复。',
    blurb: '填写 IMAP 收件服务器与邮箱地址后，OpenBuddy 可以在对话中读取邮件内容、总结邮件、提取待办事项，并帮你起草回复。',
    fields: [
      { key: 'address', label: '邮箱地址', placeholder: 'name@example.com' },
      { key: 'imapHost', label: 'IMAP 服务器', placeholder: 'imap.example.com' },
      { key: 'imapPort', label: 'IMAP 端口', placeholder: '993' },
      { key: 'note', label: '备注', placeholder: '例如：工作邮箱 / 个人邮箱', type: 'textarea' },
    ],
    connectedText: '邮箱配置已保存，可在对话中询问「帮我看看今天的邮件」。',
  },
  'tencent-doc': {
    name: '腾讯文档', icon: FileSpreadsheet, color: '#22b07d',
    desc: '连接腾讯文档，直接在对话中读取和整理在线表格、文档。',
    blurb: '关联腾讯文档账号后，可以让 AI 帮你整理表格数据、提取文档要点，或将整理结果保存为文档。',
    fields: [
      { key: 'account', label: '腾讯文档账号', placeholder: 'QQ 号或微信号 / 企业账号' },
      { key: 'note', label: '备注', placeholder: '说明要连接的文档空间', type: 'textarea' },
    ],
    connectedText: '腾讯文档已连接，可在对话中直接引用腾讯文档链接。',
  },
  ima: {
    name: 'ima', icon: BookOpen, color: '#e0a12b',
    desc: '连接 ima 知识库，让 AI 基于你的个人知识库回答问题、生成内容。',
    blurb: '关联 ima 知识库后，AI 会优先检索你知识库中的资料，给出有出处的回答。',
    fields: [
      { key: 'spaceId', label: '知识库 ID', placeholder: '例如：ima-space-xxxx' },
      { key: 'note', label: '备注', placeholder: '说明知识库内容范围', type: 'textarea' },
    ],
    connectedText: 'ima 知识库已连接，可在对话中提问知识库内的内容。',
  },
  lexiang: {
    name: '乐享知识库', icon: LibIcon, color: '#7c5cff',
    desc: '连接乐享知识库，在企业知识中检索资料、沉淀经验。',
    blurb: '关联乐享知识库及目录后，AI 可以在企业知识中检索资料、整理成文档。',
    fields: [
      { key: 'account', label: '乐享账号 / 空间', placeholder: '企业标识或账号' },
      { key: 'folder', label: '默认目录', placeholder: '例如：/团队文档/项目' },
      { key: 'note', label: '备注', placeholder: '说明使用范围', type: 'textarea' },
    ],
    connectedText: '乐享知识库已连接，可在对话中检索企业知识。',
  },
};

export function ServicesPage({ id }: { id: string }) {
  const { boot, refreshBootstrap, toast, confirm } = useApp();
  const def = SERVICES[id];
  const svc = boot?.settings?.services?.[id] || {};
  const [form, setForm] = useState<any>({});
  const [secure, setSecure] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm({ ...svc });
    setSecure(svc.secure !== false);
  }, [boot?.settings?.services?.[id]]);

  if (!def) {
    return (
      <div className="page">
        <EmptyState icon={<Plug size={26} />} title="服务不存在" hint="这个服务可能尚未配置或已被移除">
          <button className="btn primary" onClick={() => navigate('discover')}>返回发现</button>
        </EmptyState>
      </div>
    );
  }
  const Icon = def.icon;
  const connected = !!svc.connected;

  const save = async (connect: boolean) => {
    if (connect && id === 'email' && (!form.address?.trim() || !form.imapHost?.trim())) {
      toast('请填写邮箱地址和 IMAP 服务器', 'error'); return;
    }
    if (connect && id !== 'email' && !form.account?.trim() && !form.spaceId?.trim()) {
      toast('请填写账号/空间信息', 'error'); return;
    }
    setSaving(true);
    try {
      const body: any = { connected: connect, ...form };
      if (id === 'email') { body.imapPort = Number(form.imapPort || 993); body.secure = secure; }
      const res = await api(`/api/services/${id}`, { method: 'PUT', body });
      await refreshBootstrap();
      toast(res.message || (connect ? '已保存并连接' : '已断开连接'), 'success');
    } catch (e: any) { toast(e.message || '保存失败', 'error'); }
    finally { setSaving(false); }
  };
  const disconnect = async () => {
    const ok = await confirm({ title: `断开${def.name}`, message: '断开后将无法在对话中调用该服务，配置会保留以便再次连接。', danger: true, confirmText: '断开连接' });
    if (!ok) return;
    await save(false);
  };
  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));

  return (
    <div className="page service-page">
      <header className="page-header">
        <div className="page-header-left">
          <button className="icon-btn" onClick={() => navigate('discover')}><ArrowLeft size={18} /></button>
          <div className="page-title">{def.name}</div>
          {connected ? <Tag color="green"><ShieldCheck size={11} />已连接</Tag> : <Tag color="gray">未连接</Tag>}
        </div>
      </header>
      <div className="service-layout">
        <div className="service-intro-card">
          <div className="service-intro-icon" style={{ background: `${def.color}18`, color: def.color }}><Icon size={28} /></div>
          <div>
            <div className="service-intro-title">{def.name}</div>
            <div className="service-intro-desc">{def.blurb}</div>
          </div>
        </div>
        <div className="service-form-card">
          <div className="service-form-title">{connected ? '连接配置' : '连接设置'}</div>
          {connected && (
            <div className="service-status-box">
              <Check size={16} />
              <div>
                <div className="service-status-title">{def.connectedText}</div>
                <div className="service-status-sub">最近更新：{fmtTime(svc.updatedAt)} · 本机离线模式仅保存配置，不会上传密码到云端</div>
              </div>
            </div>
          )}
          {def.fields.map((f) => (
            <Field key={f.key} label={f.label}>
              {f.type === 'textarea'
                ? <textarea className="textarea" rows={2} value={form[f.key] || ''} onChange={(e) => set(f.key, e.target.value)} placeholder={f.placeholder} />
                : <input className="input" value={form[f.key] || ''} onChange={(e) => set(f.key, e.target.value)} placeholder={f.placeholder} type={f.key === 'imapPort' ? 'number' : 'text'} />}
            </Field>
          ))}
          {id === 'email' && (
            <div className="service-secure-row">
              <div><div className="field-label" style={{ margin: 0 }}>使用 SSL/TLS 加密连接</div><div className="field-hint">推荐开启，通常对应端口 993</div></div>
              <Switch checked={secure} onChange={setSecure} />
            </div>
          )}
          <div className="service-form-actions">
            {connected && <button className="btn" onClick={disconnect}><Unplug size={14} />断开连接</button>}
            <div style={{ flex: 1 }} />
            <button className="btn primary" disabled={saving} onClick={() => save(true)}>{saving ? '保存中…' : connected ? '保存配置' : '保存并连接'}</button>
          </div>
        </div>
        <div className="service-note">
          <Info size={15} />
          <div>
            <div className="service-note-title">关于离线复刻版</div>
            <div className="service-note-text">原版 WorkBuddy 的服务连接依赖云端授权与第三方平台。本复刻版会在本地保存你的连接配置，并在对话上下文中告知 AI 已连接的服务；真正的邮件收发 / 腾讯文档读写需要你在此配置基础上自行接入对应平台的开放接口。</div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function InspirationPage() {
  const { boot, toast, openTask, refreshTasks } = useApp();
  const [q, setQ] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const items: any[] = boot?.inspirations || [];
  const filtered = items.filter((i) => !q.trim() || `${i.title}${i.category}${i.prompt}`.toLowerCase().includes(q.trim().toLowerCase()));
  const start = async (ins: any) => {
    if (busyId) return;
    setBusyId(ins.id);
    try {
      const created = await api('/api/tasks', {
        method: 'POST',
        body: { title: String(ins.title || '灵感任务').slice(0, 44), category: ins.category || '通用' },
      });
      const task = created.task || created;
      await api(`/api/tasks/${task.id}/messages`, { method: 'POST', body: { content: ins.prompt || ins.title } });
      try { await refreshTasks(); } catch {}
      toast('已从灵感创建任务', 'success');
      openTask(task.id);
    } catch (e: any) {
      toast(e.message || '创建任务失败', 'error');
    } finally { setBusyId(null); }
  };
  return (
    <div className="page inspiration-page">
      <div className="page-head">
        <div>
          <div className="page-title"><Lightbulb size={22} style={{ color: '#e0a12b' }} /> 灵感</div>
          <div className="page-desc">从一个灵感出发，快速变成一份任务、文档或作品。</div>
        </div>
      </div>
      <div className="inspiration-hero">
        <div>
          <h2><Sparkles size={18} /> 灵感广场</h2>
          <p>点击任意一条灵感，OpenBuddy 会立刻把它变成一项可执行的任务。</p>
        </div>
        <div className="page-search" style={{ width: 260 }}>
          <input placeholder="搜索灵感…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {filtered.length === 0 ? (
        <EmptyState icon={<Lightbulb size={26} />} title="没有匹配的灵感" hint="换一个关键词试试" />
      ) : (
        <div className="inspiration-grid">
          {filtered.map((ins: any) => (
            <button key={ins.id} className="inspiration-card" disabled={busyId === ins.id} onClick={() => start(ins)}>
              <div className="inspiration-card-top">
                <span className="inspiration-cat">{ins.category || '灵感'}</span>
                <span className="inspiration-go">{busyId === ins.id ? '创建中…' : '做同款 →'}</span>
              </div>
              <div className="inspiration-title">{ins.title}</div>
              <div className="inspiration-prompt">{ins.prompt}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function DiscoverAppPage({ id }: { id: string }) {
  const { boot, refreshBootstrap, toast } = useApp();
  const apps: any[] = boot?.apps || [];
  const disc: any[] = boot?.discoverItems || [];
  const info = disc.find((d) => d.id === id);
  const app = apps.find((a) => a.id === id);
  const [connected, setConnected] = useState(!!app);
  useEffect(() => setConnected(!!app), [app?.id]);
  if (!info && !app) {
    return <div className="page"><EmptyState icon={<Plug size={26} />} title="应用不存在"><button className="btn primary" onClick={() => navigate('discover')}>返回发现</button></EmptyState></div>;
  }
  const title = info?.name || app?.name || id;
  const desc = app?.description || '通过授权后，OpenBuddy 可以在对话中调用该应用的能力。';
  const authorize = async () => {
    try { await api('/api/apps/authorize', { method: 'POST', body: { id } }); await refreshBootstrap(); toast('授权成功，已添加到左侧菜单', 'success'); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const revoke = async () => {
    try { await api(`/api/apps/${id}/revoke`, { method: 'POST' }); await refreshBootstrap(); toast('已取消授权', 'success'); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <div className="page service-page">
      <header className="page-header">
        <div className="page-header-left"><button className="icon-btn" onClick={() => navigate('discover')}><ArrowLeft size={18} /></button><div className="page-title">{title}</div></div>
      </header>
      <div className="service-layout">
        <div className="service-intro-card">
          <div className="service-intro-icon" style={{ background: '#4f8cff18', color: '#4f8cff' }}><Sparkles size={28} /></div>
          <div><div className="service-intro-title">{title}</div><div className="service-intro-desc">{desc}</div></div>
        </div>
        <div className="service-form-card">
          <div className="service-form-title">应用授权</div>
          <div className="service-status-box" style={!connected ? { background: 'var(--panel-2)', color: 'var(--text-2)' } : undefined}>
            {connected ? <Check size={16} /> : <Info size={16} />}
            <div>
              <div className="service-status-title">{connected ? '已授权连接' : '尚未授权'}</div>
              <div className="service-status-sub">{connected ? `授权时间：${fmtTime(app?.authorizedAt)} · 已显示在左侧「发现」菜单` : '授权后该应用会出现在左侧菜单，可在对话中引用其能力。'}</div>
            </div>
          </div>
          <div className="service-form-actions">
            {connected ? <button className="btn" onClick={revoke}>取消授权</button> : <button className="btn primary" onClick={authorize}>授权并连接</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
