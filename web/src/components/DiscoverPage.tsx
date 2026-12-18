import React, { useMemo, useState } from 'react';
import {
  LayoutGrid, Star, Search, Sparkles, Users, Wrench, Plug, Lightbulb, FolderKanban, Mail, FileSpreadsheet, BookOpen, Library as LibIcon,
  ChevronRight, ExternalLink, Check, Plus, ShieldCheck, Zap, Clock, X, Compass,
} from 'lucide-react';
import { api, navigate, fmtTime } from '../lib/api';
import { useApp } from '../lib/state';
import { EmptyState, Tag, Switch } from './ui';
import { DynIcon } from '../lib/icons';

const META: Record<string, { icon: any; desc: string; color: string }> = {
  projects: { icon: FolderKanban, desc: '把相关对话、文件和成果归到同一个项目里，拥有独立工作目录，互不干扰。', color: '#4f8cff' },
  email: { icon: Mail, desc: '连接你的邮箱，让 AI 帮你读邮件、整理待办、起草回复。', color: '#3b82f6' },
  'tencent-doc': { icon: FileSpreadsheet, desc: '连接腾讯文档，直接在对话中读取和整理在线表格、文档。', color: '#22b07d' },
  ima: { icon: BookOpen, desc: '连接 ima 知识库，让 AI 基于你的个人知识库回答问题、生成内容。', color: '#e0a12b' },
  lexiang: { icon: LibIcon, desc: '连接乐享知识库，在企业知识中检索资料、沉淀经验。', color: '#7c5cff' },
  inspiration: { icon: Lightbulb, desc: '从一个灵感出发，快速变成一份任务、文档或作品。', color: '#e0a12b' },
  'moka-hr': { icon: Users, desc: '招聘管理与候选人跟进，支持将候选人信息、面试安排同步到对话中。', color: '#4f8cff' },
  'tencent-stock': { icon: Zap, desc: '查询股票行情、自选股与市场资讯，辅助投资研究与行情跟踪。', color: '#ff7a45' },
  'xiaoetong': { icon: BookOpen, desc: '访问课程、知识店铺与学员数据，快速整理运营资料。', color: '#22b07d' },
  'fabao-lingjing': { icon: ShieldCheck, desc: '检索法律法规与案例信息，辅助法律检索与合规审查。', color: '#7c5cff' },
};

export function DiscoverPage() {
  const app = useApp();
  const { boot, refreshBootstrap, toast, confirm } = app;
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'all' | 'apps' | 'experts' | 'skills' | 'connectors' | 'inspirations'>('all');
  const [detail, setDetail] = useState<any>(null);
  const discoverItems: any[] = boot?.discoverItems || [];
  const apps: any[] = boot?.apps || [];
  const stars = boot?.settings?.discovered?.stars || {};
  const hidden: string[] = boot?.settings?.discovered?.hidden || [];
  const customMenus = boot?.settings?.customMenus || {};
  const discoverMenus: string[] = customMenus.discover || discoverItems.map((d) => d.id);
  const experts: any[] = boot?.experts || [];
  const skills: any[] = boot?.skills || [];
  const connectors: any[] = boot?.connectors || [];
  const inspirations: any[] = boot?.inspirations || [];
  const pendingApps = apps;

  const isStar = (type: string, id: string) => (stars[type] || []).includes(id);
  const star = async (type: string, id: string) => {
    try { await api('/api/discover/star', { method: 'POST', body: { type, id } }); await refreshBootstrap(); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const authorizeApp = async (id: string) => {
    try { await api('/api/apps/authorize', { method: 'POST', body: { id } }); await refreshBootstrap(); toast('应用已授权，已添加到左侧菜单', 'success'); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const revokeApp = async (id: string) => {
    const ok = await confirm({ title: '取消授权', message: '取消授权后，该应用会从左侧菜单移除。', danger: true, confirmText: '取消授权' });
    if (!ok) return;
    try { await api(`/api/apps/${id}/revoke`, { method: 'POST' }); await refreshBootstrap(); toast('已取消授权', 'success'); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const openApp = (id: string) => {
    if (id === 'projects') navigate('projects');
    else if (['email', 'tencent-doc', 'ima', 'lexiang'].includes(id)) navigate(`service/${id}`);
    else if (id === 'inspiration') navigate('inspiration');
    else navigate(`discover/app/${id}`);
  };
  const toggleMenu = async (id: string, on: boolean) => {
    const next = on ? [...discoverMenus, id] : discoverMenus.filter((x) => x !== id);
    try { await api('/api/custom-menus', { method: 'PATCH', body: { discover: next } }); await refreshBootstrap(); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const openInspiration = async (ins: any) => {
    try {
      const task = await api('/api/tasks', { method: 'POST', body: { title: ins.title, modelId: boot?.models?.selected } });
      await api(`/api/tasks/${task.id}/messages`, { method: 'POST', body: { content: ins.prompt, attachments: [] } });
      navigate(`task/${task.id}`);
    } catch (e: any) { toast(e.message, 'error'); }
  };

  const kw = q.trim().toLowerCase();
  const match = (s: string) => !kw || s.toLowerCase().includes(kw);

  const sections = [
    { id: 'apps', label: '推荐应用', count: discoverItems.length + pendingApps.length },
    { id: 'experts', label: '专家', count: experts.length },
    { id: 'skills', label: '技能', count: skills.length },
    { id: 'connectors', label: '连接器', count: connectors.length },
    { id: 'inspirations', label: '灵感', count: inspirations.length },
  ] as const;

  const shownApps = discoverItems.filter((d) => match(`${d.name}${META[d.id]?.desc || ''}`) && !hidden.includes(d.id));
  const shownExperts = experts.filter((e) => match(`${e.name}${e.desc}${(e.tags || []).join('')}`)).slice(0, 12);
  const shownSkills = skills.filter((s) => match(`${s.name}${s.desc || ''}`)).slice(0, 12);
  const shownConnectors = connectors.filter((c) => match(`${c.name}${c.desc}`));
  const shownInspirations = inspirations.filter((i) => match(`${i.title}${i.category}${i.prompt}`));

  const renderAppCard = (d: any) => {
    const m = META[d.id] || { icon: LayoutGrid, desc: '', color: '#6b7280' };
    const Icon = m.icon;
    const app = pendingApps.find((a) => a.id === d.id);
    const inMenu = discoverMenus.includes(d.id);
    return (
      <div key={d.id} className="discover-ad-card">
        <div className="discover-ad-top">
          <div className="discover-ad-icon" style={{ background: `${m.color}18`, color: m.color }}><Icon size={20} /></div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="discover-ad-name">{d.name}{d.beta && <span className="beta-badge">BETA</span>}{app && <Tag color="green"><Check size={11} />已授权</Tag>}</div>
            <div className="discover-ad-desc">{m.desc}</div>
          </div>
        </div>
        <div className="discover-ad-foot">
          <label className="discover-menu-toggle" title="是否显示在左侧菜单的发现分组中">
            <Switch checked={inMenu} onChange={(v) => toggleMenu(d.id, v)} /><span>显示在侧边栏</span>
          </label>
          <div style={{ display: 'flex', gap: 6 }}>
            {app ? (
              <>
                <button className="btn sm" onClick={() => revokeApp(d.id)}>取消授权</button>
                <button className="btn sm primary" onClick={() => openApp(d.id)}>打开<ChevronRight size={12} /></button>
              </>
            ) : app !== undefined || ['projects', 'inspiration'].includes(d.id) ? (
              <button className="btn sm primary" onClick={() => openApp(d.id)}>使用<ChevronRight size={12} /></button>
            ) : (
              <button className="btn sm primary" onClick={() => authorizeApp(d.id)}><Plus size={12} />连接应用</button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="page discover-page">
      <header className="page-header">
        <div className="page-title">发现</div>
        <div className="page-header-right">
          <div className="page-search"><Search size={14} /><input placeholder="搜索应用、专家、技能、灵感…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        </div>
      </header>
      <div className="discover-tabs">
        <button className={`cat-chip ${tab === 'all' ? 'active' : ''}`} onClick={() => setTab('all')}>全部</button>
        {sections.map((s) => <button key={s.id} className={`cat-chip ${tab === s.id ? 'active' : ''}`} onClick={() => setTab(s.id as any)}>{s.label}<span className="chip-count">{s.count}</span></button>)}
      </div>

      {(tab === 'all' || tab === 'apps') && (
        <section className="discover-section">
          <div className="discover-section-head"><h3>应用与能力</h3><span className="muted">连接更多应用，让 OpenBuddy 帮你完成跨应用的工作</span></div>
          {shownApps.length === 0 ? <EmptyState icon={<LayoutGrid size={24} />} title="没有匹配的应用" /> : (
            <div className="discover-app-grid">{shownApps.map(renderAppCard)}</div>
          )}
        </section>
      )}

      {(tab === 'all' || tab === 'experts') && shownExperts.length > 0 && (
        <section className="discover-section">
          <div className="discover-section-head"><h3>精选专家</h3><button className="link-btn" onClick={() => navigate('experts')}>全部专家<ChevronRight size={13} /></button></div>
          <div className="discover-scroll-row">
            {shownExperts.map((e) => (
              <div key={e.id} className="discover-mini-card" onClick={() => setDetail({ type: 'expert', item: e })}>
                <div className="discover-mini-head">
                  <div className="expert-avatar" style={{ background: e.color || '#e9e9e6' }}><DynIcon name={e.icon} size={18} /></div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="discover-mini-name ellipsis">{e.name}</div>
                    <div className="discover-mini-meta">{e.category}</div>
                  </div>
                  <button className={`icon-btn sm ${isStar('expert', e.id) ? 'starred' : ''}`} onClick={(ev) => { ev.stopPropagation(); star('expert', e.id); }}><Star size={15} fill={isStar('expert', e.id) ? 'currentColor' : 'none'} /></button>
                </div>
                <div className="discover-mini-desc">{e.desc}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {(tab === 'all' || tab === 'skills') && shownSkills.length > 0 && (
        <section className="discover-section">
          <div className="discover-section-head"><h3>技能</h3><button className="link-btn" onClick={() => navigate('experts?tab=skills')}>全部技能<ChevronRight size={13} /></button></div>
          <div className="discover-scroll-row">
            {shownSkills.map((s) => (
              <div key={s.id} className="discover-mini-card">
                <div className="discover-mini-head">
                  <div className="skill-icon"><DynIcon name={s.icon} size={18} /></div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="discover-mini-name ellipsis">{s.name}</div>
                    <div className="discover-mini-meta">{s.category}{s.installed ? ' · 已安装' : ''}</div>
                  </div>
                  <button className={`icon-btn sm ${isStar('skill', s.id) ? 'starred' : ''}`} onClick={() => star('skill', s.id)}><Star size={15} fill={isStar('skill', s.id) ? 'currentColor' : 'none'} /></button>
                </div>
                <div className="discover-mini-desc">{s.desc || s.description}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {(tab === 'all' || tab === 'connectors') && shownConnectors.length > 0 && (
        <section className="discover-section">
          <div className="discover-section-head"><h3>连接器</h3><button className="link-btn" onClick={() => navigate('experts?tab=connectors')}>全部连接器<ChevronRight size={13} /></button></div>
          <div className="discover-scroll-row">
            {shownConnectors.map((c) => (
              <div key={c.id} className="discover-mini-card">
                <div className="discover-mini-head">
                  <div className="connector-icon sm"><Plug size={17} /></div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="discover-mini-name ellipsis">{c.name}</div>
                    <div className="discover-mini-meta">{c.connected ? '已连接' : '未连接'} · {c.category}</div>
                  </div>
                  <button className={`icon-btn sm ${isStar('connector', c.id) ? 'starred' : ''}`} onClick={() => star('connector', c.id)}><Star size={15} fill={isStar('connector', c.id) ? 'currentColor' : 'none'} /></button>
                </div>
                <div className="discover-mini-desc">{c.desc}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {(tab === 'all' || tab === 'inspirations') && (
        <section className="discover-section">
          <div className="discover-section-head"><h3>灵感广场</h3><span className="muted">点击一条灵感，立即变成你的任务</span></div>
          {shownInspirations.length === 0 ? <EmptyState icon={<Lightbulb size={24} />} title="没有匹配的灵感" /> : (
            <div className="inspiration-grid">
              {shownInspirations.map((i) => (
                <div key={i.id} className="inspiration-card" onClick={() => openInspiration(i)}>
                  <div className="inspiration-top">
                    <span className="tag tag-orange">{i.category}</span>
                    <button className={`icon-btn sm ${isStar('inspiration', i.id) ? 'starred' : ''}`} onClick={(e) => { e.stopPropagation(); star('inspiration', i.id); }}><Star size={15} fill={isStar('inspiration', i.id) ? 'currentColor' : 'none'} /></button>
                  </div>
                  <div className="inspiration-title">{i.title}</div>
                  <div className="inspiration-prompt">{i.prompt}</div>
                  <div className="inspiration-foot"><span>立即使用</span><Sparkles size={13} /></div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {detail && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setDetail(null); }}>
          <div className="modal-card" style={{ width: 560, maxWidth: 'calc(100vw - 32px)' }}>
            <div className="modal-head"><div className="modal-title">{detail.item.name}</div><button className="icon-btn sm" onClick={() => setDetail(null)}><X size={16} /></button></div>
            <div className="modal-body">
              <div className="detail-text" style={{ marginBottom: 14 }}>{detail.item.desc}</div>
              {(detail.item.tags || []).length > 0 && <div className="expert-tags" style={{ marginBottom: 14 }}>{detail.item.tags.map((t: string) => <span key={t} className="exp-tag">{t}</span>)}</div>}
              <div className="detail-prompt">{detail.item.systemPrompt || detail.item.instructions || '暂无详情'}</div>
            </div>
            <div className="modal-foot">
              <button className="btn" onClick={() => setDetail(null)}>关闭</button>
              <button className="btn primary" onClick={() => { setDetail(null); navigate('experts'); }}>前往专家广场<ChevronRight size={13} /></button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function NotFoundPage() {
  return (
    <div className="page not-found-page">
      <EmptyState icon={<Compass size={28} />} title="页面不存在" hint="你访问的页面可能已被移动或删除" >
        <button className="btn primary" onClick={() => navigate('home')}>返回首页</button>
      </EmptyState>
    </div>
  );
}
