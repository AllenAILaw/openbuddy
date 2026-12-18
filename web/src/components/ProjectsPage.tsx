import React, { useEffect, useMemo, useState } from 'react';
import { FolderKanban, Plus, MoreHorizontal, Pencil, Trash2, FolderOpen, Clock, ChevronRight, FileText, MessageSquare, X } from 'lucide-react';
import { api, fmtTime, navigate } from '../lib/api';
import { useApp, bus } from '../lib/state';
import { EmptyState, Field, Modal, Popover, useClickOutside, Avatar } from './ui';

const COLORS = ['#4f8cff', '#22b07d', '#ff7a45', '#7c5cff', '#e0568c', '#e0a12b', '#3aa6b9', '#6b7280'];

export function ProjectsPage() {
  const { boot, refreshBootstrap, toast, confirm, openFilePanel } = useApp();
  const projects: any[] = boot?.projects || [];
  const tasks: any[] = boot?.tasks || [];
  const [editing, setEditing] = useState<any>(null);
  const [active, setActive] = useState<any>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const ref = useClickOutside<HTMLDivElement>(() => setMenuFor(null));
  const [q, setQ] = useState('');

  useEffect(() => {
    const onUpd = () => refreshBootstrap();
    bus.addEventListener('projects-updated', onUpd);
    return () => bus.removeEventListener('projects-updated', onUpd);
  }, []);

  const visible = useMemo(() => projects.filter((p) => !q.trim() || `${p.name}${p.description}`.toLowerCase().includes(q.toLowerCase())), [projects, q]);
  const save = async (data: any, id?: string) => {
    try {
      if (id) await api(`/api/projects/${id}`, { method: 'PATCH', body: data });
      else await api('/api/projects', { method: 'POST', body: data });
      await refreshBootstrap(); toast(id ? '项目已更新' : '项目已创建', 'success'); setEditing(null);
    } catch (e: any) { toast(e.message, 'error'); }
  };
  const remove = async (p: any) => {
    const ok = await confirm({ title: '删除项目', message: `确定删除项目「${p.name}」吗？项目记录会被移除，本地目录文件不会被删除。`, danger: true, confirmText: '删除' });
    if (!ok) return;
    try { await api(`/api/projects/${p.id}`, { method: 'DELETE' }); await refreshBootstrap(); toast('项目已删除', 'success'); setActive(null); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const projectTasks = (p: any) => tasks.filter((t) => t.workspace === p.workspace);
  const openFolder = async (p: any) => {
    try { await api('/api/files/reveal', { method: 'POST', body: { path: p.workspace, mode: 'folder' } }); }
    catch (e: any) { toast(e.message || '无法打开目录', 'error'); }
  };

  return (
    <div className="page projects-page">
      <header className="page-header">
        <div className="page-title">项目 <span className="beta-badge">BETA</span></div>
        <div className="page-header-right">
          <div className="page-search"><FolderKanban size={14} /><input placeholder="搜索项目" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <button className="btn primary" onClick={() => setEditing({ name: '', description: '', color: COLORS[0] })}><Plus size={14} />新建项目</button>
        </div>
      </header>

      {visible.length === 0 ? (
        <EmptyState icon={<FolderKanban size={26} />} title="还没有项目" hint="项目会把相关的对话、文件和成果归到一起，并分配独立的工作目录">
          <button className="btn primary" onClick={() => setEditing({ name: '', description: '', color: COLORS[0] })}><Plus size={14} />新建项目</button>
        </EmptyState>
      ) : (
        <div className="project-grid">
          {visible.map((p) => {
            const pts = projectTasks(p);
            return (
              <div key={p.id} className="project-card" onClick={() => setActive(p)}>
                <div className="project-card-head">
                  <div className="project-icon" style={{ background: `${p.color}18`, color: p.color }}><FolderKanban size={20} /></div>
                  <div className="project-title-wrap">
                    <div className="project-name ellipsis">{p.name}</div>
                    <div className="project-time">{fmtTime(p.updatedAt || p.createdAt)} 更新</div>
                  </div>
                  <div className="pop-anchor" ref={menuFor === p.id ? ref : undefined}>
                    <button className="icon-btn sm" onClick={(e) => { e.stopPropagation(); setMenuFor(menuFor === p.id ? null : p.id); }}><MoreHorizontal size={16} /></button>
                    {menuFor === p.id && (
                      <Popover className="mini-menu" style={{ right: 0, top: 30, width: 150 }}>
                        <button className="menu-item" onClick={(e) => { e.stopPropagation(); setMenuFor(null); setEditing({ ...p }); }}><Pencil size={13} />编辑</button>
                        <button className="menu-item" onClick={(e) => { e.stopPropagation(); setMenuFor(null); openFolder(p); }}><FolderOpen size={13} />打开目录</button>
                        <div className="menu-sep" />
                        <button className="menu-item danger" onClick={(e) => { e.stopPropagation(); setMenuFor(null); remove(p); }}><Trash2 size={13} />删除</button>
                      </Popover>
                    )}
                  </div>
                </div>
                <div className="project-desc">{p.description || '暂无项目描述'}</div>
                <div className="project-stats">
                  <span><MessageSquare size={13} />{pts.length} 个对话</span>
                  <span className="ellipsis" title={p.workspace}><FolderOpen size={13} />{p.workspace?.split('/').pop() || '工作目录'}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <Modal title={editing.id ? '编辑项目' : '新建项目'} onClose={() => setEditing(null)} size="md"
          footer={<><button className="btn" onClick={() => setEditing(null)}>取消</button><button className="btn primary" disabled={!editing.name?.trim()} onClick={() => save({ name: editing.name.trim(), description: editing.description || '', color: editing.color }, editing.id)}>保存</button></>}>
          <Field label="项目名称" required><input className="input" value={editing.name || ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="例如：劳动仲裁案件材料" maxLength={80} autoFocus /></Field>
          <Field label="项目描述"><textarea className="textarea" rows={3} value={editing.description || ''} onChange={(e) => setEditing({ ...editing, description: e.target.value })} placeholder="这个项目主要是做什么的？" /></Field>
          <Field label="标识颜色"><div className="color-row">{COLORS.map((c) => <button key={c} className={`color-dot ${editing.color === c ? 'active' : ''}`} style={{ background: c }} onClick={() => setEditing({ ...editing, color: c })} />)}</div></Field>
          {!editing.id && <div className="field-hint">创建项目后会自动在本地生成一个独立的项目工作目录。</div>}
        </Modal>
      )}

      {active && (
        <Modal title={active.name} onClose={() => setActive(null)} size="lg">
          <div className="project-detail">
            <div className="project-detail-desc">{active.description || '暂无描述'}</div>
            <div className="project-detail-path">
              <span className="mono ellipsis" title={active.workspace}>{active.workspace}</span>
              <button className="btn sm" onClick={() => openFolder(active)}><FolderOpen size={13} />打开目录</button>
            </div>
            <div className="detail-label">项目对话（{projectTasks(active).length}）</div>
            {projectTasks(active).length === 0 ? (
              <div className="muted" style={{ padding: '18px 0', textAlign: 'center' }}>这个项目下还没有对话。可以在首页选择该项目的工作目录发起任务。</div>
            ) : (
              <div className="project-task-list">
                {projectTasks(active).map((t) => (
                  <button key={t.id} className="project-task" onClick={() => { setActive(null); navigate(`task/${t.id}`); }}>
                    <MessageSquare size={14} />
                    <span className="ellipsis" style={{ flex: 1, textAlign: 'left' }}>{t.title}</span>
                    <span className="muted" style={{ fontSize: 12 }}>{fmtTime(t.updatedAt || t.createdAt)}</span>
                    <ChevronRight size={14} />
                  </button>
                ))}
              </div>
            )}
            <div className="project-detail-actions">
              <button className="btn" onClick={() => { setActive(null); setEditing({ ...active }); }}><Pencil size={14} />编辑项目</button>
              <button className="btn danger" onClick={() => remove(active)}><Trash2 size={14} />删除</button>
              <div style={{ flex: 1 }} />
              <button className="btn primary" onClick={() => { const p = active; setActive(null); navigate(`home?project=${encodeURIComponent(p.id)}`); }}><Plus size={14} />在此项目新建任务</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
