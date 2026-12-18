import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search, Plus, Star, Users, Wrench, Plug, ChevronRight, ChevronLeft, MoreHorizontal, Play, Pencil, Trash2, Check, X,
  Sparkles, ShieldCheck, Zap, Link2, Globe, Webhook, Settings2, RefreshCw, SlidersHorizontal, BadgeCheck, UserPlus, Layers,
} from 'lucide-react';
import { api, fmtTime, navigate } from '../lib/api';
import { useApp, bus } from '../lib/state';
import { Avatar, EmptyState, Field, Modal, Popover, Spinner, Switch, Tag, useClickOutside } from './ui';
import { DynIcon } from '../lib/icons';

type Tab = 'experts' | 'skills' | 'connectors';
const TABS: { id: Tab; label: string; icon: any }[] = [
  { id: 'experts', label: '专家', icon: Users },
  { id: 'skills', label: '技能', icon: Wrench },
  { id: 'connectors', label: '连接器', icon: Plug },
];
const FEATURED_CATEGORIES: Record<string, { title: string; desc: string; ids: string[] }[]> = {};

export function ExpertsPage({ initialTab = 'experts' }: { initialTab?: string }) {
  const app = useApp();
  const { boot, refreshBootstrap, toast, confirm } = app;
  const [tab, setTab] = useState<Tab>((['experts', 'skills', 'connectors'].includes(initialTab) ? initialTab : 'experts') as Tab);
  const [mainTab, setMainTab] = useState<'experts' | 'teams'>('experts');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('全部');
  const [sort, setSort] = useState<'hot' | 'new' | 'all'>('all');
  const [scope, setScope] = useState<'all' | 'mine'>('all');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [moreOn, setMoreOn] = useState(false);
  const [editingExpert, setEditingExpert] = useState<any>(null);
  const [editingSkill, setEditingSkill] = useState<any>(null);
  const [editingConnector, setEditingConnector] = useState<any>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [favs, setFavs] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('ob_expert_favs') || '[]'); } catch { return []; } });
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const menuRef = useClickOutside<HTMLDivElement>(() => setMenuFor(null));
  const [catLeft, setCatLeft] = useState(false);
  const [catRight, setCatRight] = useState(false);
  const [expertTab, setExpertTab] = useState<Tab>('experts');

  const experts: any[] = boot?.experts || [];
  const skills: any[] = boot?.skills || [];
  const connectors: any[] = boot?.connectors || [];
  const me = boot?.account?.name || '我';
  const persistTab = (t: Tab) => { setTab(t); setExpertTab(t); };

  const categories = useMemo(() => ['全部', ...Array.from(new Set(experts.map((e) => e.category).filter(Boolean)))], [experts]);
  const visibleExperts = useMemo(() => {
    let list = [...experts];
    if (scope === 'mine') list = list.filter((e) => e.creator === me || e.creator === '我' || e.mine);
    if (category !== '全部') list = list.filter((e) => e.category === category);
    if (q.trim()) {
      const k = q.trim().toLowerCase();
      list = list.filter((e) => `${e.name} ${e.desc} ${(e.tags || []).join(' ')}`.toLowerCase().includes(k));
    }
    if (sort === 'hot') list.sort((a, b) => (b.usage || 0) - (a.usage || 0));
    if (sort === 'new') list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    if (mainTab === 'teams') list = list.filter((e) => e.team);
    return list;
  }, [experts, category, q, sort, scope, mainTab, me]);

  const featured = useMemo(() => {
    const cats = Array.from(new Set(experts.map((e) => e.category).filter(Boolean)));
    const pre = ['内容创作', '投资分析', '法律咨询', '小微企业'];
    const ordered = [...pre.filter((c) => cats.includes(c)), ...cats.filter((c) => !pre.includes(c))];
    return ordered.map((c) => ({ title: c, experts: experts.filter((e) => e.category === c).slice(0, 4) }));
  }, [experts]);
  const [featIdx, setFeatIdx] = useState(0);
  const featPage = featured.slice(featIdx, featIdx + 4);
  const maxFeat = Math.max(0, featured.length - 4);

  const startExpert = async (expert: any) => {
    try {
      const task = await api('/api/tasks', { method: 'POST', body: { title: `与${expert.name}对话`, expertId: expert.id, modelId: boot?.models?.selected } });
      bus.dispatchEvent(new CustomEvent('tasks-updated'));
      refreshBootstrap();
      navigate(`task/${task.id}`);
    } catch (e: any) { toast(e.message || '创建任务失败', 'error'); }
  };
  const isFav = (e: any) => favs.includes(e.id) || !!e.favorite;
  const toggleFavorite = (e: any) => {
    const next = favs.includes(e.id) ? favs.filter((x) => x !== e.id) : [...favs, e.id];
    setFavs(next); try { localStorage.setItem('ob_expert_favs', JSON.stringify(next)); } catch {}
  };
  const createExpert = async (data: any) => {
    try {
      await api('/api/experts', { method: 'POST', body: { ...data, creator: me } });
      await refreshBootstrap(); bus.dispatchEvent(new Event('experts-updated'));
      toast('专家已创建', 'success'); setEditingExpert(null);
    } catch (e: any) { toast(e.message, 'error'); }
  };
  const saveExpert = async (id: string, data: any) => {
    try { await api(`/api/experts/${id}`, { method: 'PATCH', body: data }); await refreshBootstrap(); toast('已保存', 'success'); setEditingExpert(null); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const deleteExpert = async (e: any) => {
    const ok = await confirm({ title: '删除专家', message: `确定删除「${e.name}」吗？`, danger: true, confirmText: '删除' });
    if (!ok) return;
    try { await api(`/api/experts/${e.id}`, { method: 'DELETE' }); await refreshBootstrap(); toast('已删除', 'success'); setActiveId(null); }
    catch (err: any) { toast(err.message, 'error'); }
  };
  const startSkill = async (s: any) => {
    try {
      const task = await api('/api/tasks', { method: 'POST', body: { title: `使用技能：${s.name}`, skillIds: [s.id], modelId: boot?.models?.selected } });
      bus.dispatchEvent(new Event('tasks-updated'));
      refreshBootstrap(); navigate(`task/${task.id}`);
    } catch (e: any) { toast(e.message, 'error'); }
  };
  const toggleSkill = async (s: any, installed: boolean) => {
    try { await api(`/api/skills/${s.id}`, { method: 'PATCH', body: { installed } }); await refreshBootstrap(); toast(installed ? '技能已安装' : '技能已卸载', 'success'); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const saveSkill = async (data: any, id?: string) => {
    try {
      const body = { ...data, desc: data.description ?? data.desc ?? '', description: data.description ?? data.desc ?? '' };
      if (id) await api(`/api/skills/${id}`, { method: 'PATCH', body });
      else await api('/api/skills', { method: 'POST', body: { ...body, installed: true } });
      await refreshBootstrap(); toast('技能已保存', 'success'); setEditingSkill(null);
    } catch (e: any) { toast(e.message, 'error'); }
  };
  const deleteSkill = async (s: any) => {
    const ok = await confirm({ title: '删除技能', message: `确定删除技能「${s.name}」吗？`, danger: true, confirmText: '删除' });
    if (!ok) return;
    try { await api(`/api/skills/${s.id}`, { method: 'DELETE' }); await refreshBootstrap(); toast('已删除', 'success'); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const toggleConnector = async (c: any, connected: boolean) => {
    try { await api(`/api/connectors/${c.id}`, { method: 'PATCH', body: { connected } }); await refreshBootstrap(); toast(connected ? '连接器已连接' : '已断开连接', 'success'); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const saveConnector = async (data: any, id?: string) => {
    try {
      if (id) await api(`/api/connectors/${id}`, { method: 'PATCH', body: data });
      else await api('/api/connectors', { method: 'POST', body: data });
      await refreshBootstrap(); toast('连接器已保存', 'success'); setEditingConnector(null);
    } catch (e: any) { toast(e.message, 'error'); }
  };
  const deleteConnector = async (c: any) => {
    const ok = await confirm({ title: '删除连接器', message: `确定删除「${c.name}」吗？`, danger: true, confirmText: '删除' });
    if (!ok) return;
    try { await api(`/api/connectors/${c.id}`, { method: 'DELETE' }); await refreshBootstrap(); toast('已删除', 'success'); }
    catch (e: any) { toast(e.message, 'error'); }
  };

  const activeExpert = experts.find((e) => e.id === activeId) || null;
  const visibleSkills = skills.filter((s) => !q.trim() || `${s.name}${s.desc || ''}${s.description || ''}${(s.tags || []).join('')}`.toLowerCase().includes(q.toLowerCase()));
  const visibleConnectors = connectors.filter((c) => !q.trim() || `${c.name}${c.desc}`.toLowerCase().includes(q.toLowerCase()));
  const installedSkills = visibleSkills.filter((s) => s.installed);
  const otherSkills = visibleSkills.filter((s) => !s.installed);
  const connectedCount = connectors.filter((c) => c.connected).length;

  return (
    <div className="page experts-page">
      <header className="page-header experts-header">
        <div className="expert-mode-tabs">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <button key={t.id} className={`mode-tab ${tab === t.id ? 'active' : ''}`} onClick={() => persistTab(t.id)}>
                <span className="mode-tab-pop">
                  {t.id === 'experts' ? <Icon size={14} /> : t.id === 'skills' ? <Icon size={14} /> : <Link2 size={14} />}
                </span>
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
        <div className="page-header-right">
          <div className={`page-search ${searchOpen ? 'open' : ''}`}>
            <Search size={14} />
            <input placeholder={tab === 'experts' ? '搜索专家' : tab === 'skills' ? '搜索技能' : '搜索连接器'} value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setSearchOpen(true)} />
            {q && <button className="icon-btn xs" onClick={() => setQ('')}><X size={12} /></button>}
          </div>
          {tab === 'experts' && (
            <button className="btn" onClick={() => setEditingExpert({ name: '', desc: '', category: '内容创作', tags: [], systemPrompt: '' })}><Plus size={14} />我的专家</button>
          )}
          {tab === 'skills' && (
            <button className="btn" onClick={() => setEditingSkill({ name: '', description: '', tags: [], instructions: '' })}><Plus size={14} />新建技能</button>
          )}
          {tab === 'connectors' && (
            <button className="btn" onClick={() => setEditingConnector({ name: '', desc: '', category: '效率工具', mode: 'public-url', config: {} })}><Plus size={14} />添加连接器</button>
          )}
        </div>
      </header>

      {tab === 'experts' && (
        <>
          <section className="featured-row">
            <button className="feature-arrow left" disabled={featIdx <= 0} onClick={() => setFeatIdx(Math.max(0, featIdx - 1))}><ChevronLeft size={16} /></button>
            <div className="feature-cards">
              {featPage.map((f) => (
                <div key={f.title} className="feature-card">
                  <div className="feature-card-title">{f.title}</div>
                  <div className="feature-card-body">
                    {f.experts.slice(0, 3).map((e) => (
                      <button key={e.id} className="feature-link" onClick={() => setActiveId(e.id)}>
                        <span className="ellipsis">{e.name}</span><ChevronRight size={12} />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <button className="feature-arrow right" disabled={featIdx >= maxFeat} onClick={() => setFeatIdx(Math.min(maxFeat, featIdx + 1))}><ChevronRight size={16} /></button>
          </section>

          <div className="experts-sub-tabs">
            <div className="sub-tab-group">
              <button className={`sub-tab ${mainTab === 'experts' && scope === 'all' ? 'active' : ''}`} onClick={() => { setMainTab('experts'); setScope('all'); setCategory('全部'); }}>专家</button>
              <button className={`sub-tab ${scope === 'mine' ? 'active' : ''}`} onClick={() => { setMainTab('experts'); setScope('mine'); setCategory('全部'); }}>我的专家</button>
              <button className={`sub-tab ${mainTab === 'teams' ? 'active' : ''}`} onClick={() => { setMainTab('teams'); setScope('all'); setCategory('全部'); }}>专家团</button>
            </div>
            <div className="experts-sort">
              <button className={sort === 'all' ? 'active' : ''} onClick={() => setSort('all')}>综合</button>
              <button className={sort === 'hot' ? 'active' : ''} onClick={() => setSort('hot')}>最热</button>
              <button className={sort === 'new' ? 'active' : ''} onClick={() => setSort('new')}>最新</button>
            </div>
          </div>

          <div className="category-row">
            <button className="cat-arrow" onClick={() => setCatLeft(false)}><ChevronLeft size={14} /></button>
            <div className="category-chips">
              {categories.map((c) => (
                <button key={c} className={`cat-chip ${category === c ? 'active' : ''}`} onClick={() => setCategory(c)}>{c}</button>
              ))}
            </div>
            <button className="cat-arrow" onClick={() => setCatRight(false)}><ChevronRight size={14} /></button>
          </div>

          {visibleExperts.length === 0 ? (
            <EmptyState icon={<Users size={26} />} title={scope === 'mine' ? '还没有自己的专家' : '没有找到匹配的专家'} hint={scope === 'mine' ? '点击右上角「我的专家」创建一个专属专家' : '换个关键词或分类试试'}>
              <button className="btn primary" onClick={() => setEditingExpert({ name: '', desc: '', category: '内容创作', tags: [], systemPrompt: '' })}><Plus size={14} />创建专家</button>
            </EmptyState>
          ) : (
            <div className="expert-grid">
              {visibleExperts.map((e) => (
                <div key={e.id} className="expert-card" onClick={() => setActiveId(e.id)}>
                  <div className="expert-card-top">
                    <div className="expert-avatar" style={{ background: e.color || '#e9e9e6' }}>
                      {e.emoji ? <span>{e.emoji}</span> : <DynIcon name={e.icon} size={20} />}
                    </div>
                    <div className="expert-card-head">
                      <div className="expert-name-row">
                        <span className="expert-name ellipsis">{e.name}</span>
                        {e.team && <Tag color="orange">专家团</Tag>}
                      </div>
                      <div className="expert-desc">{e.desc || '暂无简介'}</div>
                    </div>
                    <button className={`expert-star ${isFav(e) ? 'on' : ''}`} onClick={(ev) => { ev.stopPropagation(); toggleFavorite(e); }} title={isFav(e) ? '取消收藏' : '收藏'}>
                      <Star size={16} fill={isFav(e) ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                  <div className="expert-tags">
                    {(e.tags || []).slice(0, 4).map((t: string) => <span key={t} className="exp-tag">{t}</span>)}
                  </div>
                  <div className="expert-card-foot">
                    <span className="expert-usage"><Zap size={13} />{e.usage || 0}</span>
                    <div className="expert-actions">
                      {scope === 'mine' && (
                        <div className="pop-anchor" ref={menuFor === e.id ? menuRef : undefined}>
                          <button className="icon-btn sm" onClick={(ev) => { ev.stopPropagation(); setMenuFor(menuFor === e.id ? null : e.id); }}><MoreHorizontal size={16} /></button>
                          {menuFor === e.id && (
                            <Popover className="mini-menu" style={{ right: 0, bottom: 32, width: 140 }}>
                              <button className="menu-item" onClick={(ev) => { ev.stopPropagation(); setMenuFor(null); setEditingExpert({ ...e }); }}><Pencil size={13} />编辑</button>
                              <button className="menu-item danger" onClick={(ev) => { ev.stopPropagation(); setMenuFor(null); deleteExpert(e); }}><Trash2 size={13} />删除</button>
                            </Popover>
                          )}
                        </div>
                      )}
                      <button className="btn sm" onClick={(ev) => { ev.stopPropagation(); startExpert(e); }}><Play size={12} />使用</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'skills' && (
        <div className="skills-tab">
          <div className="skill-section-head"><span>已安装（{installedSkills.length}）</span><span className="muted">技能会在对话中按需加载，也可以点击「使用」立即调用</span></div>
          {installedSkills.length === 0 ? (
            <div className="skill-empty-card">还没有安装技能。可以从下方「技能广场」一键安装，或创建自己的技能。</div>
          ) : (
            <div className="skill-grid">
              {installedSkills.map((s) => (
                <div key={s.id} className="skill-card">
                  <div className="skill-card-top">
                    <div className="skill-icon"><DynIcon name={s.icon} size={20} /></div>
                    <div className="skill-card-head">
                      <div className="skill-name">{s.name}</div>
                      <div className="skill-desc">{s.description}</div>
                    </div>
                    <Switch checked={!!s.installed} onChange={(v) => toggleSkill(s, v)} />
                  </div>
                  <div className="expert-tags">{(s.tags || []).map((t: string) => <span key={t} className="exp-tag">{t}</span>)}</div>
                  <div className="skill-card-foot">
                    <span className="tag tag-gray">{s.category || '技能'}</span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {!s.builtin && (
                        <button className="icon-btn sm" onClick={() => setEditingSkill({ ...s })}><Pencil size={14} /></button>
                      )}
                      {!s.builtin && <button className="icon-btn sm" onClick={() => deleteSkill(s)}><Trash2 size={14} /></button>}
                      <button className="btn sm" onClick={() => startSkill(s)}><Play size={12} />使用</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="skill-section-head" style={{ marginTop: 26 }}><span>技能广场（{otherSkills.length}）</span></div>
          {otherSkills.length === 0 ? (
            <div className="skill-empty-card">所有技能都已安装。</div>
          ) : (
            <div className="skill-grid">
              {otherSkills.map((s) => (
                <div key={s.id} className="skill-card">
                  <div className="skill-card-top">
                    <div className="skill-icon"><DynIcon name={s.icon} size={20} /></div>
                    <div className="skill-card-head">
                      <div className="skill-name">{s.name}</div>
                      <div className="skill-desc">{s.description}</div>
                    </div>
                    <button className="btn sm primary" onClick={() => toggleSkill(s, true)}><Plus size={12} />安装</button>
                  </div>
                  <div className="expert-tags">{(s.tags || []).map((t: string) => <span key={t} className="exp-tag">{t}</span>)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'connectors' && (
        <div className="connectors-tab">
          <div className="skill-section-head">
            <span>连接器</span>
            <span className="muted">已连接 {connectedCount} / {connectors.length} · 连接后可在对话中授权调用外部服务</span>
          </div>
          <div className="connector-grid">
            {visibleConnectors.map((c) => {
              const Icon = c.icon === 'globe' ? Globe : c.icon === 'webhook' ? Webhook : Plug;
              return (
                <div key={c.id} className="connector-card">
                  <div className="connector-card-top">
                    <div className="connector-icon"><Icon size={20} /></div>
                    <div className="connector-head">
                      <div className="connector-name-row">
                            <span className="connector-name">{c.name}</span>
                            {c.connected ? <Tag color="green"><ShieldCheck size={11} />已连接</Tag> : <Tag color="gray">未连接</Tag>}
                            {c.mode === 'webhook' && <Tag color="purple">Webhook</Tag>}
                            {c.mode === 'oauth' && <Tag color="blue">OAuth</Tag>}
                          </div>
                          <div className="connector-desc">{c.desc || '暂无描述'}</div>
                        </div>
                        <div className="pop-anchor" ref={menuFor === c.id ? menuRef : undefined}>
                          <button className="icon-btn sm" onClick={() => setMenuFor(menuFor === c.id ? null : c.id)}><MoreHorizontal size={16} /></button>
                          {menuFor === c.id && (
                            <Popover className="mini-menu" style={{ right: 0, top: 30, width: 150 }}>
                              <button className="menu-item" onClick={() => { setMenuFor(null); setEditingConnector({ ...c, config: { ...(c.config || {}) } }); }}><Settings2 size={13} />配置</button>
                              {!c.builtin && <button className="menu-item danger" onClick={() => { setMenuFor(null); deleteConnector(c); }}><Trash2 size={13} />删除</button>}
                            </Popover>
                          )}
                        </div>
                      </div>
                      <div className="connector-card-foot">
                        <span className="tag tag-gray">{c.category || '连接器'}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span className="muted" style={{ fontSize: 12 }}>{c.connected ? '已启用' : '未启用'}</span>
                          <Switch checked={!!c.connected} onChange={(v) => toggleConnector(c, v)} />
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
        </div>
      )}

      {activeExpert && (
        <Modal title={null} onClose={() => setActiveId(null)} size="md">
          <div className="expert-detail">
            <div className="expert-detail-top">
              <div className="expert-avatar lg" style={{ background: activeExpert.color || '#e9e9e6' }}>
                {activeExpert.emoji ? <span>{activeExpert.emoji}</span> : <DynIcon name={activeExpert.icon} size={28} />}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="expert-detail-name">{activeExpert.name}</div>
                <div className="expert-detail-meta">{activeExpert.category || '通用'} · 被使用 {activeExpert.usage || 0} 次{activeExpert.creator ? ` · 创建者 ${activeExpert.creator}` : ''}</div>
              </div>
              <button className={`btn icon-only`} onClick={() => toggleFavorite(activeExpert)} title="收藏">
                <Star size={16} fill={isFav(activeExpert) ? 'currentColor' : 'none'} />
              </button>
            </div>
            <div className="expert-detail-tags">{(activeExpert.tags || []).map((t: string) => <span key={t} className="exp-tag">{t}</span>)}</div>
            <div className="expert-detail-section">
              <div className="detail-label">专家简介</div>
              <div className="detail-text">{activeExpert.desc || '暂无简介'}</div>
            </div>
            <div className="expert-detail-section">
              <div className="detail-label">设定提示词</div>
              <div className="detail-prompt">{activeExpert.systemPrompt || '该专家没有额外提示词设定。'}</div>
            </div>
            <div className="expert-detail-actions">
              {(activeExpert.creator === me || activeExpert.creator === '我' || activeExpert.mine) && (
                <>
                  <button className="btn" onClick={() => { setEditingExpert({ ...activeExpert }); setActiveId(null); }}><Pencil size={14} />编辑</button>
                  <button className="btn danger" onClick={() => deleteExpert(activeExpert)}><Trash2 size={14} />删除</button>
                </>
              )}
              <div style={{ flex: 1 }} />
              <button className="btn primary" onClick={() => { const e = activeExpert; setActiveId(null); startExpert(e); }}><Sparkles size={14} />使用此专家</button>
            </div>
          </div>
        </Modal>
      )}

      {editingExpert && (
        <ExpertEditModal
          expert={editingExpert}
          onClose={() => setEditingExpert(null)}
          onSave={(data) => editingExpert.id ? saveExpert(editingExpert.id, data) : createExpert(data)}
        />
      )}
      {editingSkill && (
        <SkillEditModal skill={editingSkill} onClose={() => setEditingSkill(null)} onSave={(data) => saveSkill(data, editingSkill.id)} />
      )}
      {editingConnector && (
        <ConnectorEditModal connector={editingConnector} onClose={() => setEditingConnector(null)} onSave={(data) => saveConnector(data, editingConnector.id)} />
      )}
    </div>
  );
}

function ExpertEditModal({ expert, onClose, onSave }: { expert: any; onClose: () => void; onSave: (d: any) => void }) {
  const [name, setName] = useState(expert.name || '');
  const [desc, setDesc] = useState(expert.desc || '');
  const [category, setCategory] = useState(expert.category || '内容创作');
  const [tags, setTags] = useState((expert.tags || []).join('，'));
  const [systemPrompt, setSystemPrompt] = useState(expert.systemPrompt || '');
  const [emoji, setEmoji] = useState(expert.emoji || '');
  const emojis = ['🧑‍💼', '📊', '⚖️', '✍️', '💻', '🎨', '🧠', '🔍', '📈', '🤝', '🛠️', '✨'];
  return (
    <Modal title={expert.id ? '编辑专家' : '创建我的专家'} onClose={onClose} size="md"
      footer={<><button className="btn" onClick={onClose}>取消</button><button className="btn primary" disabled={!name.trim()} onClick={() => onSave({ name: name.trim(), desc: desc.trim(), category, tags: tags.split(/[，,]/).map((s) => s.trim()).filter(Boolean), systemPrompt: systemPrompt.trim(), emoji })}>保存</button></>}>
      <Field label="头像"><div className="emoji-picker">{emojis.map((e) => <button key={e} className={`emoji-opt ${emoji === e ? 'active' : ''}`} onClick={() => setEmoji(e)}>{e}</button>)}</div></Field>
      <Field label="名称" required><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：合同审查专家" maxLength={40} /></Field>
      <Field label="简介"><textarea className="textarea" rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="一句话描述这个专家能做什么" /></Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="分类"><select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>{['内容创作', '法律咨询', '投资分析', '技术工程', '产品设计', '营销增长', '教育学习', '销售商务', '数据智能', '通用'].map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="标签（逗号分隔）"><input className="input" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="例如：合同, 劳动法" /></Field>
      </div>
      <Field label="设定提示词" hint="描述专家的角色、能力边界、回答风格和工作步骤"><textarea className="textarea" rows={5} value={systemPrompt} onChange={(e) => setSystemPrompt(e.target.value)} placeholder="你是一位……请按照……输出……" /></Field>
    </Modal>
  );
}

function SkillEditModal({ skill, onClose, onSave }: { skill: any; onClose: () => void; onSave: (d: any) => void }) {
  const [name, setName] = useState(skill.name || '');
  const [description, setDescription] = useState(skill.description || skill.desc || '');
  const [category, setCategory] = useState(skill.category || '通用');
  const [tags, setTags] = useState((skill.tags || []).join('，'));
  const [instructions, setInstructions] = useState(skill.instructions || '');
  return (
    <Modal title={skill.id ? '编辑技能' : '新建技能'} onClose={onClose} size="lg"
      footer={<><button className="btn" onClick={onClose}>取消</button><button className="btn primary" disabled={!name.trim()} onClick={() => onSave({ name: name.trim(), description: description.trim(), category, tags: tags.split(/[，,]/).map((s) => s.trim()).filter(Boolean), instructions })}>保存</button></>}>
      <Field label="技能名称" required><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：合同起草" /></Field>
      <Field label="描述"><input className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="这个技能什么时候被调用、能做什么" /></Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="分类"><select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>{['通用', '文档', '数据分析', '研发', '设计', '法务', '营销'].map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="标签（逗号分隔）"><input className="input" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="例如：合同, 审查" /></Field>
      </div>
      <Field label="技能说明（SKILL.md）" hint="技能被触发时注入给 AI 的操作指南"><textarea className="textarea mono" rows={9} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="# 技能说明&#10;1. 先确认……&#10;2. 然后……" /></Field>
    </Modal>
  );
}

function ConnectorEditModal({ connector, onClose, onSave }: { connector: any; onClose: () => void; onSave: (d: any) => void }) {
  const [name, setName] = useState(connector.name || '');
  const [desc, setDesc] = useState(connector.desc || '');
  const [category, setCategory] = useState(connector.category || '效率工具');
  const [mode, setMode] = useState(connector.mode || 'public-url');
  const [config, setConfig] = useState<Record<string, string>>({ ...(connector.config || {}) });
  const [fields, setFields] = useState<any[]>(connector.fields || []);
  const [autoConnected, setAutoConnected] = useState(!!connector.connected);
  const setField = (k: string, v: string) => setConfig((c) => ({ ...c, [k]: v }));
  const addField = () => setFields((f) => [...f, { key: `field${f.length + 1}`, label: '', type: 'text', placeholder: '' }]);
  const setFieldDef = (i: number, patch: any) => setFields((f) => f.map((x, idx) => idx === i ? { ...x, ...patch } : x));
  const submit = () => {
    const cleanFields = fields.filter((f) => f.key && f.label).map((f) => ({ key: f.key, label: f.label, type: f.type || 'text', placeholder: f.placeholder || '' }));
    onSave({ name: name.trim(), desc: desc.trim(), category, mode, config, fields: cleanFields, connected: autoConnected });
  };
  const hasCustom = fields.length > 0 || !['webhook', 'public-url'].includes(mode) ? fields.length > 0 : false;
  return (
    <Modal title={connector.id ? '配置连接器' : '添加连接器'} onClose={onClose} size="lg"
      footer={<><button className="btn" onClick={onClose}>取消</button><button className="btn primary" disabled={!name.trim()} onClick={submit}>保存</button></>}>
      <div className="connector-edit-grid">
        <Field label="名称" required><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：企业微信机器人" /></Field>
        <Field label="分类"><select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>{['效率工具', '通讯协作', '内容平台', '数据存储', '开发运维', '自定义'].map((c) => <option key={c}>{c}</option>)}</select></Field>
      </div>
      <Field label="描述"><input className="input" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="说明这个连接器能做什么" /></Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="连接方式"><select className="select" value={mode} onChange={(e) => setMode(e.target.value)}><option value="public-url">公开网址（Public URL）</option><option value="webhook">Webhook</option><option value="oauth">OAuth</option></select></Field>
        <Field label="保存后"><label style={{ display: 'flex', alignItems: 'center', gap: 8, height: 36 }}><Switch checked={autoConnected} onChange={setAutoConnected} /><span>{autoConnected ? '标记为已连接' : '保持未连接'}</span></label></Field>
      </div>
      {connector.builtin && (
        <div className="cfg-desc-box">该连接器已提供预置字段，可按下面的字段填写连接信息。</div>
      )}
      {(connector.fields && connector.fields.length > 0 && !hasCustom) && (
        <div className="connector-fields">
          <div className="detail-label">连接配置</div>
          {connector.fields.map((f: any) => (
            <Field key={f.key} label={f.label}>
              {f.type === 'textarea' ? <textarea className="textarea" rows={2} value={config[f.key] || ''} placeholder={f.placeholder} onChange={(e) => setField(f.key, e.target.value)} />
                : <input className="input" type={f.type === 'password' ? 'password' : 'text'} value={config[f.key] || ''} placeholder={f.placeholder} onChange={(e) => setField(f.key, e.target.value)} />}
            </Field>
          ))}
          <div className="connector-advanced-toggle">
            <button className="link-btn" onClick={() => setFields([...connector.fields])}>自定义字段…</button>
          </div>
        </div>
      )}
      {(hasCustom || !connector.fields || !connector.fields.length) && (
        <div className="connector-fields">
          <div className="detail-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>自定义字段<button className="btn sm" onClick={addField}><Plus size={12} />添加字段</button></div>
          {fields.length === 0 && <div className="muted" style={{ fontSize: 12 }}>添加需要用户填写的配置字段（如 API Key、Webhook 地址等）。</div>}
          {fields.map((f, i) => (
            <div key={i} className="connector-field-row">
              <input className="input" placeholder="字段 key" value={f.key} onChange={(e) => setFieldDef(i, { key: e.target.value })} />
              <input className="input" placeholder="显示名称" value={f.label} onChange={(e) => setFieldDef(i, { label: e.target.value })} />
              <select className="select" value={f.type || 'text'} onChange={(e) => setFieldDef(i, { type: e.target.value })}><option value="text">文本</option><option value="password">密钥</option><option value="textarea">长文本</option></select>
              <button className="icon-btn sm" onClick={() => setFields(fields.filter((_, idx) => idx !== i))}><X size={14} /></button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
