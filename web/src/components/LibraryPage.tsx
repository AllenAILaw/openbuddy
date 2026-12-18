import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen, Plus, Search, Upload, FileText, MoreHorizontal, Pencil, Trash2, Share2, MessageSquare, Users, X, Check, Copy,
  Download, ExternalLink, FolderOpen, Globe, Lock, Clock, Send, FileType2, ArrowLeft, RefreshCw, Link2, Eye,
} from 'lucide-react';
import { api, fmtBytes, fmtTime, navigate } from '../lib/api';
import { useApp, bus } from '../lib/state';
import { EmptyState, Field, FileTypeBadge, Modal, Popover, Tag, useClickOutside } from './ui';
import { Markdown } from './Markdown';

export function LibraryPage() {
  const app = useApp();
  const { boot, refreshBootstrap, toast, confirm, openFilePanel } = app;
  const items: any[] = boot?.library || [];
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'all' | 'note' | 'file' | 'mine' | 'shared'>('all');
  const [editing, setEditing] = useState<any>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [newMenu, setNewMenu] = useState(false);
  const newRef = useClickOutside<HTMLDivElement>(() => setNewMenu(false));
  const menuRef = useClickOutside<HTMLDivElement>(() => setMenuFor(null));
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onUpd = () => refreshBootstrap();
    bus.addEventListener('library-updated', onUpd);
    return () => bus.removeEventListener('library-updated', onUpd);
  }, []);

  const visible = useMemo(() => {
    let list = [...items];
    if (kind === 'note') list = list.filter((i) => i.type === 'note');
    else if (kind === 'file') list = list.filter((i) => i.type !== 'note');
    else if (kind === 'shared') list = list.filter((i) => i.published || i.shareToken);
    else if (kind === 'mine') list = list.filter((i) => i.source !== 'task');
    if (q.trim()) {
      const k = q.trim().toLowerCase();
      list = list.filter((i) => `${i.title}${i.content || ''}${i.fileName || ''}${(i.tags || []).join(' ')}`.toLowerCase().includes(k));
    }
    return list;
  }, [items, kind, q]);
  const active = items.find((i) => i.id === activeId) || null;

  const createNote = async (data: any) => {
    try {
      if (editing?.id) await api(`/api/library/${editing.id}`, { method: 'PATCH', body: data });
      else await api('/api/library', { method: 'POST', body: data });
      await refreshBootstrap(); toast(editing?.id ? '已保存' : '笔记已创建', 'success'); setEditing(null);
    } catch (e: any) { toast(e.message, 'error'); }
  };
  const uploadFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    setUploading(true);
    try {
      for (const f of list) {
        const fd = new FormData();
        fd.append('file', f);
        fd.append('title', f.name);
        await api('/api/library/upload', { method: 'POST', formData: fd });
      }
      await refreshBootstrap(); toast(`已上传 ${list.length} 个文件`, 'success');
    } catch (e: any) { toast(e.message || '上传失败', 'error'); }
    finally { setUploading(false); setNewMenu(false); }
  };
  const remove = async (it: any) => {
    const ok = await confirm({ title: '删除资料', message: `确定删除「${it.title}」吗？删除后无法恢复。`, danger: true, confirmText: '删除' });
    if (!ok) return;
    try { await api(`/api/library/${it.id}`, { method: 'DELETE' }); await refreshBootstrap(); setActiveId(null); toast('已删除', 'success'); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const share = async (it: any) => {
    try {
      const res = await api(`/api/library/${it.id}/share`, { method: 'POST' });
      await refreshBootstrap();
      const url = res.url || `${location.origin}/#/share-library/${res.item?.shareToken}`;
      try { await navigator.clipboard.writeText(url); toast('分享链接已生成并复制到剪贴板', 'success'); }
      catch { toast('分享链接已生成', 'success'); }
    } catch (e: any) { toast(e.message, 'error'); }
  };
  const openItem = (it: any) => {
    if (it.type === 'file' && it.filePath) openFilePanel({ path: it.filePath, name: it.fileName || it.title });
    else setActiveId(it.id);
  };

  return (
    <div className="page library-page">
      <header className="page-header">
        <div className="page-title">资料库</div>
        <div className="page-header-right">
          <div className="page-search"><Search size={14} /><input placeholder="搜索资料库" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div className="pop-anchor" ref={newRef}>
            <button className="btn primary" onClick={() => setNewMenu(!newMenu)}><Plus size={14} />新建</button>
            {newMenu && (
              <Popover className="mini-menu" style={{ right: 0, top: 36, width: 200 }}>
                <button className="menu-item" onClick={() => { setNewMenu(false); setEditing({ title: '', content: '', tags: '' }); }}><FileText size={14} />新建笔记</button>
                <button className="menu-item" onClick={() => { setNewMenu(false); fileRef.current?.click(); }}><Upload size={14} />上传文件</button>
              </Popover>
            )}
          </div>
          <input ref={fileRef} type="file" multiple hidden onChange={(e) => { if (e.target.files) uploadFiles(e.target.files); e.target.value = ''; }} />
        </div>
      </header>

      <div className="category-row">
        <div className="category-chips">
          {[
            { id: 'all', label: '全部' }, { id: 'note', label: '笔记' }, { id: 'file', label: '文件' }, { id: 'mine', label: '我创建的' }, { id: 'shared', label: '已发布/分享' },
          ].map((f) => (
            <button key={f.id} className={`cat-chip ${kind === f.id ? 'active' : ''}`} onClick={() => setKind(f.id as any)}>{f.label}
              {f.id !== 'all' && <span className="chip-count">{f.id === 'note' ? items.filter((i) => i.type === 'note').length : f.id === 'file' ? items.filter((i) => i.type !== 'note').length : f.id === 'shared' ? items.filter((i) => i.published).length : items.length}</span>}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState icon={<BookOpen size={26} />} title={q ? '没有找到匹配的资料' : '资料库还是空的'} hint="把对话中产生的文档保存到资料库，或者新建笔记、上传本地文件，方便以后随时查看和引用">
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
            <button className="btn primary" onClick={() => setEditing({ title: '', content: '', tags: '' })}><Plus size={14} />新建笔记</button>
            <button className="btn" disabled={uploading} onClick={() => fileRef.current?.click()}><Upload size={14} />上传文件</button>
          </div>
        </EmptyState>
      ) : (
        <div className="library-grid">
          {visible.map((it) => (
            <div key={it.id} className="library-card" onClick={() => openItem(it)}>
              <div className="library-card-top">
                {it.type === 'note' ? <div className="lib-note-icon"><FileText size={18} /></div> : <FileTypeBadge name={it.fileName || it.title} size={36} />}
                <div className="library-card-title-wrap">
                  <div className="library-title ellipsis">{it.title}</div>
                  <div className="library-meta">
                    <span>{it.type === 'note' ? '笔记' : `${(it.fileName || '').split('.').pop()?.toUpperCase() || '文件'} · ${fmtBytes(it.size || 0)}`}</span>
                    <span><Clock size={11} />{fmtTime(it.updatedAt || it.createdAt)}</span>
                  </div>
                </div>
                <div className="pop-anchor" ref={menuFor === it.id ? menuRef : undefined}>
                  <button className="icon-btn sm" onClick={(e) => { e.stopPropagation(); setMenuFor(menuFor === it.id ? null : it.id); }}><MoreHorizontal size={16} /></button>
                  {menuFor === it.id && (
                    <Popover className="mini-menu" style={{ right: 0, top: 30, width: 160 }}>
                      {it.type === 'note'
                        ? <button className="menu-item" onClick={(e) => { e.stopPropagation(); setMenuFor(null); setEditing({ ...it, tags: (it.tags || []).join('，') }); }}><Pencil size={13} />编辑</button>
                        : <button className="menu-item" onClick={(e) => { e.stopPropagation(); setMenuFor(null); openFilePanel({ path: it.filePath, name: it.fileName || it.title }); }}><FolderOpen size={13} />预览文件</button>}
                      <button className="menu-item" onClick={(e) => { e.stopPropagation(); setMenuFor(null); share(it); }}><Share2 size={13} />发布并复制链接</button>
                      <div className="menu-sep" />
                      <button className="menu-item danger" onClick={(e) => { e.stopPropagation(); setMenuFor(null); remove(it); }}><Trash2 size={13} />删除</button>
                    </Popover>
                  )}
                </div>
              </div>
              <div className="library-preview-text">{it.content ? it.content.slice(0, 140) : '暂无预览内容'}</div>
              <div className="library-card-foot">
                <div className="library-tags">{(it.tags || []).slice(0, 3).map((t: string) => <span key={t} className="exp-tag">{t}</span>)}</div>
                <div className="library-badges">
                  {it.published && <Tag color="green"><Globe size={11} />已发布</Tag>}
                  {it.source === 'task' && <Tag color="blue">来自任务</Tag>}
                  {it.comments?.length > 0 && <span className="lib-cmt-count"><MessageSquare size={12} />{it.comments.length}</span>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <Modal title={editing.id ? '编辑笔记' : '新建笔记'} onClose={() => setEditing(null)} size="lg"
          footer={<><button className="btn" onClick={() => setEditing(null)}>取消</button><button className="btn primary" disabled={!editing.title?.trim()} onClick={() => createNote({ title: editing.title.trim(), content: editing.content || '', tags: String(editing.tags || '').split(/[，,]/).map((s) => s.trim()).filter(Boolean) })}>保存</button></>}>
          <Field label="标题" required><input className="input" value={editing.title || ''} onChange={(e) => setEditing({ ...editing, title: e.target.value })} placeholder="笔记标题" autoFocus /></Field>
          <Field label="标签（逗号分隔）"><input className="input" value={editing.tags || ''} onChange={(e) => setEditing({ ...editing, tags: e.target.value })} placeholder="例如：合同, 模板" /></Field>
          <Field label="正文（支持 Markdown）"><textarea className="textarea mono" rows={14} value={editing.content || ''} onChange={(e) => setEditing({ ...editing, content: e.target.value })} placeholder="# 标题&#10;&#10;在这里记录内容…" /></Field>
        </Modal>
      )}

      {active && (
        <LibraryDetail item={active} onClose={() => setActiveId(null)} onEdit={() => { setEditing({ ...active, tags: (active.tags || []).join('，') }); setActiveId(null); }} onDelete={() => remove(active)} onShare={() => share(active)} onRefresh={refreshBootstrap} onOpenFile={() => openFilePanel({ path: active.filePath, name: active.fileName || active.title })} />
      )}
    </div>
  );
}

function LibraryDetail({ item, onClose, onEdit, onDelete, onShare, onRefresh, onOpenFile }: { item: any; onClose: () => void; onEdit: () => void; onDelete: () => void; onShare: () => void; onRefresh: () => Promise<any> | void; onOpenFile: () => void }) {
  const { boot, toast } = useApp();
  const [comment, setComment] = useState('');
  const [collab, setCollab] = useState('');
  const [collabRole, setCollabRole] = useState('可查看');
  const [sending, setSending] = useState(false);
  const comments: any[] = item.comments || [];
  const collaborators: any[] = item.collaborators || [];
  const shareUrl = item.shareToken ? `${location.origin}/#/share-library/${item.shareToken}` : '';
  const addComment = async () => {
    if (!comment.trim()) return;
    setSending(true);
    try { await api(`/api/library/${item.id}/comments`, { method: 'POST', body: { content: comment.trim(), author: boot?.account?.name || '我' } }); setComment(''); await onRefresh(); }
    catch (e: any) { toast(e.message, 'error'); }
    finally { setSending(false); }
  };
  const addCollab = async () => {
    if (!collab.trim()) return;
    try { await api(`/api/library/${item.id}/collaborators`, { method: 'POST', body: { name: collab.trim(), role: collabRole } }); setCollab(''); await onRefresh(); toast('已添加协作者', 'success'); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const copyLink = async () => { try { await navigator.clipboard.writeText(shareUrl); toast('链接已复制', 'success'); } catch {} };
  return (
    <Modal title={null} onClose={onClose} size="xl">
      <div className="library-detail">
        <div className="lib-detail-head">
          <div className="lib-detail-file">
            {item.type === 'note' ? <div className="lib-note-icon lg"><FileText size={22} /></div> : <FileTypeBadge name={item.fileName || item.title} size={42} />}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="lib-detail-title">{item.title}</div>
              <div className="lib-detail-meta">{item.type === 'note' ? '笔记' : `文件 · ${fmtBytes(item.size || 0)}`} · 更新于 {fmtTime(item.updatedAt || item.createdAt)}{item.source === 'task' ? ' · 来自任务' : ''}</div>
            </div>
            <div className="lib-detail-actions">
              {item.type === 'note' && <button className="btn sm" onClick={onEdit}><Pencil size={13} />编辑</button>}
              {item.type === 'file' && <button className="btn sm" onClick={onOpenFile}><Eye size={13} />打开文件</button>}
              <button className="btn sm" onClick={onShare}><Share2 size={13} />{item.published ? '重新复制链接' : '发布分享'}</button>
              <button className="icon-btn sm" title="删除" onClick={onDelete}><Trash2 size={15} /></button>
            </div>
          </div>
          {(item.tags || []).length > 0 && <div className="expert-tags" style={{ marginTop: 10 }}>{item.tags.map((t: string) => <span key={t} className="exp-tag">{t}</span>)}</div>}
          {item.published && shareUrl && (
            <div className="lib-share-box">
              <Link2 size={14} /><span className="ellipsis">{shareUrl}</span>
              <button className="btn sm" onClick={copyLink}><Copy size={12} />复制</button>
              <a className="icon-btn sm" href={`/#/share-library/${item.shareToken}`} target="_blank" rel="noreferrer"><ExternalLink size={14} /></a>
            </div>
          )}
        </div>
        <div className="lib-detail-body">
          <div className="lib-detail-content">
            {item.type === 'note' ? <Markdown text={item.content || ''} /> : (
              item.content ? <div className="doc-raw">{item.content}</div> : <div className="muted">此文件暂无可展示的文本内容，请点击「打开文件」预览。</div>
            )}
          </div>
          <div className="lib-detail-side">
            <div className="lib-side-section">
              <div className="lib-side-title"><Users size={14} />协作者（{collaborators.length}）</div>
              {collaborators.length === 0 && <div className="muted" style={{ fontSize: 12 }}>还没有协作者</div>}
              {collaborators.map((c) => <div key={c.name} className="lib-collab"><span className="lib-collab-avatar">{c.name[0]}</span><span style={{ flex: 1 }}>{c.name}</span><span className="tag tag-gray">{c.role}</span></div>)}
              <div className="lib-collab-add">
                <input className="input" placeholder="协作者名称" value={collab} onChange={(e) => setCollab(e.target.value)} />
                <select className="select" value={collabRole} onChange={(e) => setCollabRole(e.target.value)}><option>可查看</option><option>可编辑</option></select>
                <button className="btn sm" disabled={!collab.trim()} onClick={addCollab}><Plus size={12} />添加</button>
              </div>
            </div>
            <div className="lib-side-section">
              <div className="lib-side-title"><MessageSquare size={14} />评论（{comments.length}）</div>
              {comments.length === 0 && <div className="muted" style={{ fontSize: 12 }}>还没有评论，来说点什么吧</div>}
              <div className="lib-comments">
                {comments.map((c) => (
                  <div key={c.id} className="lib-comment">
                    <span className="lib-collab-avatar">{c.author?.[0] || '我'}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="lib-comment-head"><span>{c.author}</span><span className="muted">{fmtTime(c.createdAt)}</span></div>
                      <div className="lib-comment-body">{c.content}</div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="lib-comment-add">
                <textarea className="textarea" rows={2} placeholder="写下评论…" value={comment} onChange={(e) => setComment(e.target.value)} />
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button className="btn sm primary" disabled={!comment.trim() || sending} onClick={addComment}><Send size={12} />发送</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function SharedLibraryPage({ token }: { token: string }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [comment, setComment] = useState('');
  const [name, setName] = useState('');
  const [toast, setToast] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    api(`/api/library/shared/${encodeURIComponent(token)}`).then((r) => setData(r.item || r)).catch((e) => setError(e.message || '分享不存在或已失效')).finally(() => setLoading(false));
  }, [token]);
  const reload = async () => { try { const r = await api(`/api/library/shared/${token}`); setData(r.item || r); } catch {} };
  const send = async () => {
    if (!comment.trim()) return;
    try { await fetch(`/api/library/shared/${token}/comments`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ author: name.trim() || '访客', content: comment.trim() }) }); setComment(''); await reload(); }
    catch { setToast('评论失败'); setTimeout(() => setToast(''), 2000); }
  };
  if (loading) return <div className="share-page"><div className="share-loading">正在加载分享内容…</div></div>;
  if (error) return <div className="share-page"><EmptyState icon={<Lock size={26} />} title="无法访问该分享" hint={error}><button className="btn primary" onClick={() => navigate('home')}>返回首页</button></EmptyState></div>;
  const item = data;
  const url = `${location.origin}/#/share-library/${token}`;
  return (
    <div className="share-page">
      <header className="share-header">
        <div className="share-brand"><BookOpen size={18} /><span>OpenBuddy 资料分享</span></div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn sm" onClick={async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch {} }}>{copied ? <><Check size={13} />已复制</> : <><Copy size={13} />复制链接</>}</button>
          <button className="btn sm primary" onClick={() => navigate('home')}>打开 OpenBuddy</button>
        </div>
      </header>
      <main className="share-main">
        <div className="share-card">
          <div className="share-title">{item.title}</div>
          <div className="share-meta">发布于 {fmtTime(item.updatedAt || item.createdAt)} · 由 {item.author || 'OpenBuddy 用户'} 分享</div>
          {(item.tags || []).length > 0 && <div className="expert-tags" style={{ marginBottom: 12 }}>{item.tags.map((t: string) => <span key={t} className="exp-tag">{t}</span>)}</div>}
          <div className="share-content">
            {item.type === 'note' ? <Markdown text={item.content || ''} /> : (item.content ? <div className="doc-raw">{item.content}</div> : <div className="muted">该文件暂不支持在线预览。</div>)}
          </div>
        </div>
        <div className="share-card share-comments">
          <div className="share-comments-title"><MessageSquare size={16} />评论（{item.comments?.length || 0}）</div>
          {(item.comments || []).map((c: any) => (
            <div key={c.id} className="lib-comment">
              <span className="lib-collab-avatar">{c.author?.[0] || '访'}</span>
              <div style={{ flex: 1 }}><div className="lib-comment-head"><span>{c.author}</span><span className="muted">{fmtTime(c.createdAt)}</span></div><div className="lib-comment-body">{c.content}</div></div>
            </div>
          ))}
          <div className="share-comment-form">
            <input className="input" placeholder="你的名字（选填）" value={name} onChange={(e) => setName(e.target.value)} style={{ maxWidth: 200 }} />
            <textarea className="textarea" rows={3} placeholder="写下你的评论…" value={comment} onChange={(e) => setComment(e.target.value)} />
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button className="btn primary" disabled={!comment.trim()} onClick={send}><Send size={13} />发表评论</button></div>
          </div>
        </div>
      </main>
      {toast && <div className="share-toast">{toast}</div>}
    </div>
  );
}
