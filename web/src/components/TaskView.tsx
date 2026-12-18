import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, Share2, MoreHorizontal, Layers, ShieldCheck, Lock, ChevronDown, Check, X, Copy, RotateCcw, Pencil, Trash2, Download,
  FolderOpen, Sparkles, Loader2, Brain, Wrench, FileText, Play, Minimize2, ExternalLink, CheckCircle2, AlertCircle, Clock, Pin, PinOff,
  RefreshCw, Square, Undo2, ChevronRight, ListChecks, Info, StopCircle, Eye, Code2, Search, Globe, Terminal, FolderTree, Save, PencilLine,
  MessageSquare, Plus, ZoomIn, PanelRight, CircleAlert, Circle, Wallet, ChevronLeft, ArrowDown, User as UserIcon,
} from 'lucide-react';
import { api, fmtTime, fmtBytes, navigate } from '../lib/api';
import { useApp, bus } from '../lib/state';
import { Composer, Attachment, ComposerContext } from './Composer';
import { MarkdownWithCode } from './Markdown';
import { Avatar, FileIcon, Modal, Popover, Switch, useClickOutside, FileTypeBadge } from './ui';

const TOOL_LABEL: Record<string, string> = {
  read_file: '读取文件', list_directory: '浏览目录', search_files: '搜索文件', write_file: '写入文件', edit_file: '编辑文件',
  delete_path: '删除文件', run_command: '执行命令', create_document: '生成文档', fetch_url: '抓取网页', web_search: '联网搜索',
  browser_open: '打开浏览器', save_to_library: '保存到资料库', spawn_agent: '委派子智能体', create_schedule: '创建定时任务',
  use_connector: '调用连接器', analyze_data: '分析数据', make_plan: '制定计划',
};
const TOOL_ICON: Record<string, any> = {
  read_file: FileText, list_directory: FolderTree, search_files: Search, write_file: FileText, edit_file: PencilLine, delete_path: Trash2,
  run_command: Terminal, create_document: FileText, fetch_url: Globe, web_search: Search, browser_open: Globe, save_to_library: Save,
  spawn_agent: Sparkles, create_schedule: Clock, use_connector: Wrench,
};

function planSteps(plan: any): { id: string; title: string; status: string }[] {
  const arr = plan?.steps || [];
  return arr.map((s: any, i: number) => typeof s === 'string' ? { id: String(i), title: s, status: 'pending' } : { id: s.id || String(i), title: s.title || s.step || s.name || '', status: s.status || 'pending' });
}

export function TaskView({ taskId }: { taskId: string }) {
  const app = useApp();
  const { boot, toast, openFilePanel, openBrowserPanel, refreshTasks, updateSettings, confirm, refreshBootstrap } = app;
  const settings = boot?.settings || {};
  const account = boot?.account || {};
  const personalization = settings.personalization || {};
  const [task, setTask] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [ctx, setCtx] = useState<ComposerContext>({ planMode: false, restricted: false, model: '', groupId: null, expertId: null, skillIds: [], connectorIds: [] });
  const [moreOpen, setMoreOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareData, setShareData] = useState<any>(null);
  const [renameOpen, setRenameOpen] = useState(false); const [renameValue, setRenameValue] = useState('');
  const [editId, setEditId] = useState(''); const [editText, setEditText] = useState('');
  const [openReason, setOpenReason] = useState<Record<string, boolean>>({});
  const [openCalls, setOpenCalls] = useState<Record<string, boolean>>({});
  const [openDiffs, setOpenDiffs] = useState<Record<string, boolean>>({});
  const [openChanges, setOpenChanges] = useState<boolean>(true);
  const [openArtifacts, setOpenArtifacts] = useState<boolean>(true);
  const [showScroll, setShowScroll] = useState(false);
  const [pendingApprovals, setPendingApprovals] = useState<any[]>([]);
  const [approvalBusy, setApprovalBusy] = useState('');
  const [lightbox, setLightbox] = useState<any>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickBottom = useRef(true);
  const taskRef = useRef<any>(null);
  const moreRef = useClickOutside<HTMLDivElement>(() => setMoreOpen(false));
  const loadingRef = useRef(false);

  taskRef.current = task;

  const applyTask = useCallback((t: any) => {
    if (!t || t.id !== taskId) return;
    setTask(t);
    if (!loadingRef.current) {
      setCtx({
        planMode: !!t.planMode, restricted: !!t.restricted, model: t.model || '',
        groupId: t.groupId || null, expertId: t.expertId || null, skillIds: t.skillIds || [], connectorIds: t.connectorIds || [],
      });
      loadingRef.current = true;
    }
  }, [taskId]);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api(`/api/tasks/${taskId}`);
      setError('');
      applyTask(res.task);
      setSending(false);
      if (!silent) setStopping(false);
      if (res.task?.running) setSending(true);
    } catch (e: any) {
      if (!silent) setError(e.message || '加载任务失败');
    } finally { if (!silent) setLoading(false); }
  }, [taskId, applyTask]);

  useEffect(() => {
    loadingRef.current = false;
    setTask(null); setLoading(true); setSending(false); setStopping(false); setInput(''); setEditId(''); setMoreOpen(false);
    load();
  }, [taskId, load]);

  // Approvals on task
  const loadApprovals = useCallback(async () => {
    try { const r = await api('/api/approvals'); setPendingApprovals((r.approvals || []).filter((a: any) => a.taskId === taskId)); } catch {}
  }, [taskId]);
  useEffect(() => { loadApprovals(); }, [taskId, loadApprovals]);

  // SSE events
  useEffect(() => {
    const onTask = (ev: any) => {
      const d = ev.detail || {};
      if (!d.task || d.task.id !== taskId) return;
      setTask(d.task);
      if (d.task.status === 'stopped' || d.task.status === 'failed') setStopping(false);
      if (!d.task.running && d.task.status !== 'pending') { setSending(false); setStopping(false); }
      if (d.task.running || d.task.status === 'pending') setSending(true);
    };
    const onDelta = (ev: any) => {
      const d = ev.detail || {};
      if (d.taskId !== taskId) return;
      setTask((t: any) => {
        if (!t) return t;
        let found = false;
        const msgs = (t.messages || []).map((m: any) => {
          if (m.id !== d.messageId) return m;
          found = true;
          return { ...m, content: (m.content || '') + (d.delta || ''), reasoning: d.reasoningDelta ? (m.reasoning || '') + d.reasoningDelta : m.reasoning, status: m.status === 'plan' ? 'plan' : 'streaming' };
        });
        if (!found) return t;
        return { ...t, messages: msgs };
      });
    };
    const onTool = (ev: any) => {
      const d = ev.detail || {};
      if (d.taskId !== taskId) return;
      setTask((t: any) => {
        if (!t) return t;
        let found = false;
        const msgs = (t.messages || []).map((m: any) => {
          if (m.id !== d.messageId) return m;
          found = true;
          const calls = [...(m.toolCalls || [])];
          const idx = calls.findIndex((c: any) => c.id === d.call?.id);
          if (idx >= 0) calls[idx] = { ...calls[idx], ...d.call }; else calls.push(d.call);
          return { ...m, toolCalls: calls };
        });
        if (!found) { setTimeout(() => load(true), 250); return t; }
        return { ...t, messages: msgs };
      });
    };
    const onStopping = (ev: any) => { if (ev.detail?.taskId === taskId) setStopping(true); };
    const onApproval = (ev: any) => {
      const a = ev.detail;
      if (a?.taskId === taskId) setPendingApprovals((list) => [...list.filter((x) => x.id !== a.id), a]);
    };
    const onApprovalResolved = (ev: any) => { setPendingApprovals((list) => list.filter((x) => x.id !== ev.detail?.id)); };
    const onNew = (ev: any) => { if (ev.detail?.task?.id === taskId) load(true); };
    const onUp = () => {
      const t = taskRef.current;
      if (!t) return;
      setCtx((c) => ({ ...c, restricted: !!t.restricted, planMode: !!t.planMode, model: t.model || c.model }));
    };
    const handlers: [string, any][] = [
      ['task-updated', onTask], ['task-delta', onDelta], ['task-tool', onTool], ['task-stopping', onStopping],
      ['approval-request', onApproval], ['approval-resolved', onApprovalResolved], ['task-created', onNew], ['settings-updated', onUp],
    ];
    handlers.forEach(([k, fn]) => bus.addEventListener(k, fn));
    return () => handlers.forEach(([k, fn]) => bus.removeEventListener(k, fn));
  }, [taskId, load]);

  // Poll fallback when running
  useEffect(() => {
    if (!task) return;
    const active = task.running || task.status === 'pending' || pendingApprovals.length > 0;
    if (!active) return;
    const t = setInterval(() => load(true), 3500);
    return () => clearInterval(t);
  }, [task?.running, task?.status, task?.updatedAt, pendingApprovals.length, load]);

  const messages: any[] = task?.messages || [];
  const lastMsgId = messages[messages.length - 1]?.id;
  const lastLen = messages[messages.length - 1]?.content?.length || 0;

  useEffect(() => {
    if (stickBottom.current && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length, lastLen, lastMsgId, task?.status]);

  const onScroll = () => {
    const el = scrollRef.current; if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    stickBottom.current = near;
    setShowScroll(!near && messages.length > 0);
  };
  const scrollBottom = () => { if (scrollRef.current) { scrollRef.current.scrollTop = scrollRef.current.scrollHeight; stickBottom.current = true; setShowScroll(false); } };

  const running = !!task?.running || task?.status === 'pending' || sending;
  const expert = (boot?.experts || []).find((e: any) => e.id === task?.expertId);
  const assistantName = expert?.name || personalization.buddyName || 'OpenBuddy';
  const assistantSub = expert ? (expert.category || '专家') : 'AI 助手';

  const send = async (text: string, attachments: Attachment[]) => {
    if (!text.trim() && !attachments.length) return;
    if (running) { toast('任务正在运行中，请先停止或等待完成', 'error'); return; }
    setSending(true);
    setInput('');
    stickBottom.current = true;
    try {
      const res = await api(`/api/tasks/${taskId}/messages`, {
        method: 'POST',
        body: { content: text, attachments: attachments.map((a) => ({ id: a.id, name: a.name, path: a.path, size: a.size, mime: a.mime, textPreview: a.textPreview })) },
      });
      if (res.task) setTask(res.task);
      await refreshTasks();
    } catch (e: any) {
      setSending(false); setInput(text);
      toast(e.message || '发送失败', 'error');
      load(true);
    }
  };

  const stop = async () => {
    if (stopping) return;
    setStopping(true);
    try { await api(`/api/tasks/${taskId}/stop`, { method: 'POST', body: {} }); toast('正在停止任务…', 'info'); }
    catch (e: any) { setStopping(false); toast(e.message || '停止失败', 'error'); }
  };

  const patchTask = async (patch: any, silent = false) => {
    setTask((t: any) => t ? { ...t, ...patch } : t);
    try {
      const res = await api(`/api/tasks/${taskId}`, { method: 'PATCH', body: patch });
      if (res.task) setTask(res.task);
      await refreshTasks();
      if (!silent) toast('已更新任务设置', 'success');
    } catch (e: any) {
      toast(e.message || '更新失败', 'error');
      load(true);
    }
  };

  const onCtxChange = (patch: Partial<ComposerContext>) => {
    setCtx((c) => ({ ...c, ...patch }));
    const p: any = {};
    for (const k of ['planMode', 'restricted', 'model', 'groupId', 'expertId', 'skillIds', 'connectorIds'] as const) {
      if (k in patch) p[k] = patch[k];
    }
    if (Object.keys(p).length) patchTask(p, true);
  };

  const retry = async () => {
    try { const res = await api(`/api/tasks/${taskId}/retry`, { method: 'POST', body: {} }); if (res.task) setTask(res.task); setSending(true); await refreshTasks(); }
    catch (e: any) { toast(e.message || '重试失败', 'error'); }
  };

  const compact = async () => {
    const ok = await confirm({ title: '压缩上下文', message: '将保留最近 6 条消息，更早的对话会被压缩为一段摘要。压缩后模型仍了解此前内容，但原始逐条消息将不再显示在对话中。', confirmText: '压缩' });
    if (!ok) return;
    try {
      const res = await api(`/api/tasks/${taskId}/compact`, { method: 'POST', body: {} });
      if (res.task) setTask(res.task);
      toast(res.compacted ? `已压缩上下文${res.removed ? `（移除 ${res.removed} 条早期消息）` : ''}` : (res.message || '无需压缩'), 'success');
    } catch (e: any) { toast(e.message || '压缩失败', 'error'); }
  };

  const share = async () => {
    try {
      const res = await api(`/api/tasks/${taskId}/share`, { method: 'POST', body: {} });
      setShareData(res); setShareOpen(true); setMoreOpen(false);
    } catch (e: any) { toast(e.message || '分享失败', 'error'); }
  };

  const exportMd = () => {
    const lines: string[] = [`# ${task.title || '对话记录'}`, ''];
    for (const m of messages) {
      if (m.role === 'user') lines.push(`## 用户`, '', m.content || '', '');
      else if (m.role === 'assistant') {
        lines.push(`## ${assistantName}`, '');
        if (m.content) lines.push(m.content, '');
        for (const c of m.toolCalls || []) lines.push(`> 工具 ${c.name}：${c.status === 'done' ? '已完成' : c.status === 'error' ? '失败' : '进行中'}`);
        lines.push('');
      }
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(task.title || '对话记录').replace(/[\\/:*?"<>|]/g, '-')}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    setMoreOpen(false);
  };

  const removeTask = async () => {
    setMoreOpen(false);
    const ok = await confirm({ title: '删除任务', message: `确定删除「${task.title || '新任务'}」吗？删除后无法找回。`, confirmText: '删除', danger: true });
    if (!ok) return;
    try { await api(`/api/tasks/${taskId}`, { method: 'DELETE' }); await refreshTasks(); toast('任务已删除', 'success'); navigate('home'); }
    catch (e: any) { toast(e.message, 'error'); }
  };

  const saveRename = async () => {
    const t = renameValue.trim();
    if (!t) { setRenameOpen(false); return; }
    setRenameOpen(false);
    await patchTask({ title: t }, true);
  };

  const saveEdit = async (msgId: string) => {
    const text = editText;
    if (!text.trim()) { toast('消息内容不能为空', 'error'); return; }
    setEditId('');
    try {
      const res = await api(`/api/tasks/${taskId}/edit-message`, { method: 'POST', body: { messageId: msgId, content: text } });
      if (res.task) setTask(res.task);
      setSending(true);
      toast('已重新发送编辑后的消息', 'success');
    } catch (e: any) { toast(e.message || '编辑失败', 'error'); }
  };

  const resolvePlan = async (msgId: string, approved: boolean) => {
    try {
      const res = await api(`/api/tasks/${taskId}/plan`, { method: 'POST', body: { messageId: msgId, approved } });
      if (res.task) setTask(res.task);
      if (approved) setSending(true);
    } catch (e: any) { toast(e.message || '操作失败', 'error'); }
  };

  const undoChange = async (ch: any) => {
    const ok = await confirm({ title: '撤销文件变更', message: `将把「${ch.name}」恢复到本次修改前的状态。`, confirmText: '撤销变更' });
    if (!ok) return;
    try {
      const res = await api(`/api/tasks/${taskId}/changes/${ch.id}/undo`, { method: 'POST', body: {} });
      if (res.task) setTask(res.task);
      toast('已撤销文件变更', 'success');
    } catch (e: any) { toast(e.message || '撤销失败', 'error'); }
  };

  const solveApproval = async (a: any, decision: string) => {
    setApprovalBusy(a.id);
    try {
      await api(`/api/approvals/${a.id}/resolve`, { method: 'POST', body: { decision } });
      setPendingApprovals((list) => list.filter((x) => x.id !== a.id));
    } catch (e: any) { toast(e.message || '提交失败', 'error'); }
    finally { setApprovalBusy(''); }
  };

  const saveArtifact = async (a: any) => {
    try { await api(`/api/tasks/${taskId}/artifacts/${a.id}/save`, { method: 'POST', body: {} }); toast('已保存到资料库', 'success'); await refreshBootstrap(); }
    catch (e: any) { toast(e.message || '保存失败', 'error'); }
  };

  const copyText = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast('已复制', 'success'); }
    catch { toast('复制失败，请手动选择文本复制', 'error'); }
  };

  if (loading) {
    return <div className="task-view"><div className="task-loading"><Loader2 className="spin" size={22} /> 加载任务…</div></div>;
  }
  if (error || !task) {
    return (
      <div className="task-view">
        <div className="task-loading">
          <AlertCircle size={22} />
          <div>{error || '任务不存在或已被删除'}</div>
          <button className="btn primary" onClick={() => load()}>重试</button>
          <button className="btn" onClick={() => navigate('home')}>返回首页</button>
        </div>
      </div>
    );
  }

  const activeTask = task;
  const count = messages.length;
  const lastAssistantIndex = (() => { for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === 'assistant') return i; return -1; })();
  const workspace = activeTask.workspace || '';

  return (
    <div className="task-view">
      <header className="task-header">
        <div className="task-head-left">
          <button className="icon-btn sm task-back" title="返回首页" onClick={() => navigate('home')}><ArrowLeft size={17} /></button>
          <div className="task-title-wrap">
            {renameOpen ? (
              <input className="task-title-input" autoFocus value={renameValue} onChange={(e) => setRenameValue(e.target.value)}
                onBlur={saveRename} onKeyDown={(e) => { if (e.key === 'Enter') saveRename(); if (e.key === 'Escape') setRenameOpen(false); }} />
            ) : (
              <button className="task-title-btn" title="点击重命名" onClick={() => { setRenameValue(activeTask.title || '新任务'); setRenameOpen(true); }}>
                <span className="task-title-text">{activeTask.title || '新任务'}</span>
                <Pencil size={13} />
              </button>
            )}
            <div className="task-meta-row">
              {activeTask.category && <span className="meta-pill">{activeTask.category}</span>}
              {activeTask.groupId && (() => { const g = (boot?.groups || []).find((x: any) => x.id === activeTask.groupId); return g ? <span className="meta-pill"><FolderOpen size={12} />{g.name}</span> : null; })()}
              {workspace && <span className="meta-pill meta-path" title={workspace}><FolderOpen size={12} />{workspace.split('/').pop() || workspace}</span>}
              {expert && <span className="meta-pill"><Sparkles size={12} />{expert.name}</span>}
              {activeTask.planMode && <span className="meta-pill plan"><Layers size={12} />计划模式</span>}
              {activeTask.restricted && <span className="meta-pill warn"><Lock size={12} />受限权限</span>}
              {activeTask.trustStatus === 'trusted' && <span className="meta-pill green"><ShieldCheck size={12} />已信任工作区</span>}
              {!activeTask.trustStatus || activeTask.trustStatus !== 'trusted' ? (
                <button className="meta-link" onClick={async () => {
                  const ok = await confirm({ title: '信任当前工作区', message: `信任后，该工作区 ${workspace} 内的文件读写将自动放行（敏感保护与危险命令确认仍然生效）。`, confirmText: '信任工作区' });
                  if (ok) patchTask({ trustStatus: 'trusted' }, true);
                }}>信任工作区</button>
              ) : null}
            </div>
          </div>
        </div>
        <div className="task-head-right">
          <button className={`head-pill ${activeTask.planMode ? 'active' : ''}`} title="切换计划模式" onClick={() => onCtxChange({ planMode: !activeTask.planMode })}><Layers size={14} />计划模式</button>
          <button className={`head-pill ${activeTask.restricted ? 'active-warn' : ''}`} title="切换受限权限" onClick={() => onCtxChange({ restricted: !activeTask.restricted })}>{activeTask.restricted ? <Lock size={14} /> : <ShieldCheck size={14} />}{activeTask.restricted ? '受限权限' : '默认权限'}</button>
          <button className="head-pill" title="压缩上下文" onClick={compact}><Minimize2 size={14} />压缩</button>
          <button className="head-pill" title="分享对话" onClick={share}><Share2 size={14} />分享</button>
          <div className="pop-anchor" ref={moreRef}>
            <button className="icon-btn" title="更多" onClick={() => setMoreOpen(!moreOpen)}><MoreHorizontal size={18} /></button>
            {moreOpen && (
              <Popover className="task-more-pop" style={{ right: 0, top: 38, width: 190 }}>
                <button className="menu-item" onClick={() => { setRenameValue(activeTask.title || '新任务'); setRenameOpen(true); setMoreOpen(false); }}><Pencil size={14} />重命名</button>
                <button className="menu-item" onClick={() => { patchTask({ pinned: !activeTask.pinned }, true); setMoreOpen(false); }}>{activeTask.pinned ? <PinOff size={14} /> : <Pin size={14} />}{activeTask.pinned ? '取消置顶' : '置顶'}</button>
                <button className="menu-item" onClick={() => { setMoreOpen(false); compact(); }}><Minimize2 size={14} />压缩上下文</button>
                <button className="menu-item" onClick={exportMd}><Download size={14} />导出为 Markdown</button>
                {running && <button className="menu-item" onClick={() => { setMoreOpen(false); retry(); }}><RotateCcw size={14} />重新运行</button>}
                <div className="menu-sep" />
                <button className="menu-item danger" onClick={removeTask}><Trash2 size={14} />删除任务</button>
              </Popover>
            )}
          </div>
        </div>
      </header>

      <div className="task-scroll" ref={scrollRef} onScroll={onScroll}>
        <div className="task-messages">
          {messages.length === 0 && (
            <div className="task-empty-chat">
              <div className="empty-chat-icon"><Sparkles size={22} /></div>
              <div className="empty-chat-title">开始和 {assistantName} 对话</div>
              <div className="empty-chat-hint">描述你的任务，或者把它拆成几个小步骤。你可以直接让我读写工作区文件、生成办公文档或联网搜索。</div>
            </div>
          )}
          {messages.map((m, i) => {
            if (m.role === 'user') {
              return (
                <div key={m.id || i} className="msg-row user-row">
                  <div className="msg-user-wrap">
                    <div className="msg-user-head">
                      <span className="msg-user-time">{fmtTime(m.createdAt)}{m.editedAt ? ' · 已编辑' : ''}</span>
                      <div className="msg-actions">
                        <button className="icon-btn xs" title="复制" onClick={() => copyText(m.content || '')}><Copy size={13} /></button>
                        {!running && (
                          <button className="icon-btn xs" title="编辑并重新发送" onClick={() => { setEditId(m.id); setEditText(m.content || ''); }}><Pencil size={13} /></button>
                        )}
                      </div>
                    </div>
                    {editId === m.id ? (
                      <div className="msg-edit-box">
                        <textarea autoFocus className="msg-edit-ta" value={editText} onChange={(e) => setEditText(e.target.value)} rows={Math.min(10, Math.max(2, editText.split('\n').length))} />
                        <div className="msg-edit-actions">
                          <button className="btn sm" onClick={() => setEditId('')}>取消</button>
                          <button className="btn primary sm" disabled={!editText.trim()} onClick={() => saveEdit(m.id)}>保存并重新发送</button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="msg-user-bubble"><MarkdownWithCode text={m.content || ''} onOpenFile={(p) => openFilePanel({ path: p, name: p.split('/').pop() })} /></div>
                        {(m.attachments || []).length > 0 && (
                          <div className="msg-attachments">
                            {m.attachments.map((a: any) => (
                              <button key={a.id || a.path} className="attach-chip" title={a.path} onClick={() => a.path && openFilePanel({ path: a.path, name: a.name })}>
                                <FileTypeBadge name={a.name} size={24} />
                                <span className="attach-chip-name ellipsis">{a.name}</span>
                                {a.size ? <span className="attach-chip-size">{fmtBytes(a.size)}</span> : null}
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            }
            if (m.role === 'assistant') {
              const isLast = i === lastAssistantIndex;
              const streaming = m.status === 'streaming' && running;
              const hadError = m.status === 'error';
              const stopped = m.status === 'stopped';
              const hasText = !!(m.content && m.content.trim());
              const waitingPlan = m.plan && m.plan.status !== 'approved' && m.plan.status !== 'rejected';
              return (
                <div key={m.id || i} className="msg-row assistant-row">
                  <div className="msg-avatar-col">
                    {expert?.color ? <Avatar name={expert.name} src={undefined} size="sm" /> : <span className="assistant-avatar"><Sparkles size={15} /></span>}
                  </div>
                  <div className="msg-assistant-main">
                    <div className="msg-assistant-head">
                      <span className="assistant-name">{assistantName}</span>
                      <span className="assistant-role">{assistantSub}</span>
                      {m.model && <span className="assistant-role">{m.model}</span>}
                      <span className="assistant-time">{fmtTime(m.createdAt)}</span>
                    </div>

                    {(m.reasoning || '').trim() && (
                      <div className="reasoning-box">
                        <button className="reasoning-toggle" onClick={() => setOpenReason((s) => ({ ...s, [m.id]: !s[m.id] }))}>
                          <Brain size={14} />思考过程{streaming && !hasText ? <span className="mini-spinner" /> : <ChevronDown size={13} className={openReason[m.id] ? 'rot' : ''} />}
                        </button>
                        {openReason[m.id] && <pre className="reasoning-text">{m.reasoning}</pre>}
                      </div>
                    )}

                    {m.plan && (
                      <div className={`plan-card ${m.plan.status === 'approved' ? 'approved' : m.plan.status === 'rejected' ? 'rejected' : ''}`}>
                        <div className="plan-head"><ListChecks size={16} /><span>执行计划</span>
                          <span className="plan-status">{m.plan.status === 'approved' ? '已确认' : m.plan.status === 'rejected' ? '已取消' : '待确认'}</span>
                        </div>
                        <div className="plan-steps">
                          {planSteps(m.plan).map((s, k) => (
                            <div key={s.id || k} className={`plan-step ${s.status}`}>
                              <span className="plan-step-idx">{k + 1}</span>
                              <span>{s.title}</span>
                              {s.status === 'done' && <Check size={14} style={{ color: 'var(--green)', marginLeft: 'auto' }} />}
                              {s.status === 'running' && <Loader2 size={14} className="spin" style={{ marginLeft: 'auto' }} />}
                            </div>
                          ))}
                        </div>
                        {m.plan.status !== 'approved' && m.plan.status !== 'rejected' && !running && (
                          <div className="plan-actions">
                            <button className="btn primary" onClick={() => resolvePlan(m.id, true)}><Play size={14} />执行计划</button>
                            <button className="btn" onClick={() => resolvePlan(m.id, false)}>先调整一下</button>
                          </div>
                        )}
                      </div>
                    )}

                    {(m.toolCalls || []).length > 0 && (
                      <div className="tool-calls">
                        {m.toolCalls.map((c: any) => {
                          const Icon = TOOL_ICON[c.name] || Wrench;
                          const open = !!openCalls[c.id];
                          return (
                            <div key={c.id} className={`tool-call ${c.status}`}>
                              <button className="tool-call-head" onClick={() => setOpenCalls((s) => ({ ...s, [c.id]: !s[c.id] }))}>
                                <span className="tool-ico"><Icon size={14} /></span>
                                <span className="tool-name">{TOOL_LABEL[c.name] || c.name}</span>
                                {c.args?.path && <span className="tool-target ellipsis">{String(c.args.path)}</span>}
                                {c.args?.command && <span className="tool-target ellipsis">{String(c.args.command)}</span>}
                                {c.args?.query && <span className="tool-target ellipsis">{String(c.args.query)}</span>}
                                {c.args?.url && <span className="tool-target ellipsis">{String(c.args.url)}</span>}
                                <span className="tool-status">
                                  {c.status === 'running' ? <><Loader2 size={13} className="spin" />运行中</> : c.status === 'error' ? <><AlertCircle size={13} />失败</> : <><CheckCircle2 size={13} />完成{c.durationMs ? ` · ${(c.durationMs / 1000).toFixed(1)}s` : ''}</>}
                                </span>
                                <ChevronDown size={14} className={open ? 'rot' : ''} />
                              </button>
                              {open && (
                                <div className="tool-call-body">
                                  {c.args && Object.keys(c.args).length > 0 && (
                                    <div className="tool-kv"><div className="tool-kv-label">调用参数</div><pre>{JSON.stringify(c.args, null, 2).slice(0, 5000)}</pre></div>
                                  )}
                                  {c.result !== undefined && (
                                    <div className="tool-kv"><div className="tool-kv-label">返回结果</div><pre>{String(c.result).slice(0, 6000)}</pre></div>
                                  )}
                                  {c.name === 'create_document' && c.status === 'done' && (m.artifacts || []).length > 0 && (
                                    <button className="btn sm" onClick={() => openArtifacts ? null : setOpenArtifacts(true)}>结果见下方产物</button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {hasText && (
                      <div className="msg-assistant-text">
                        <MarkdownWithCode text={m.content} onOpenFile={(p) => openFilePanel({ path: p, name: p.split('/').pop() })} />
                        {streaming && <span className="stream-caret" />}
                      </div>
                    )}
                    {!hasText && streaming && (
                      <div className="assistant-thinking"><span className="typing-dots"><i /><i /><i /></span>{m.status === 'plan' ? '正在整理计划…' : '正在思考并调用工具…'}</div>
                    )}
                    {!hasText && !streaming && hadError && (
                      <div className="msg-error-box"><AlertCircle size={15} /><span>{m.error || '生成失败，请重试'}</span></div>
                    )}
                    {stopped && <div className="msg-stopped-note"><StopCircle size={13} />已停止生成</div>}

                    {(m.artifacts || []).length > 0 && (
                      <div className="artifact-list">
                        {m.artifacts.map((a: any) => (
                          <div key={a.id || a.path} className="artifact-card">
                            <FileTypeBadge name={a.name || a.path} size={34} />
                            <div className="artifact-info" onClick={() => a.path && openFilePanel({ path: a.path, name: a.name, kind: a.kind })}>
                              <div className="artifact-name ellipsis">{a.name || a.path?.split('/').pop()}</div>
                              <div className="artifact-meta">{a.change === 'created' ? '新创建' : a.change === 'modified' ? '已修改' : '文件'} · {fmtBytes(a.size)}</div>
                            </div>
                            <button className="btn sm" onClick={() => a.path && openFilePanel({ path: a.path, name: a.name, kind: a.kind })}><Eye size={13} />预览</button>
                            <button className="icon-btn sm" title="保存到资料库" onClick={() => saveArtifact(a)}><Save size={15} /></button>
                            {a.path && <a className="icon-btn sm" title="下载" href={`/api/files/download?path=${encodeURIComponent(a.path)}&name=${encodeURIComponent(a.name || '')}`}><Download size={15} /></a>}
                          </div>
                        ))}
                      </div>
                    )}

                    {(m.changes || []).length > 0 && (
                      <div className="change-list">
                        {m.changes.map((ch: any) => (
                          <div key={ch.id} className="change-card">
                            <div className="change-head" onClick={() => setOpenDiffs((s) => ({ ...s, [ch.id]: !s[ch.id] }))}>
                              <PencilLine size={14} />
                              <span className="change-name ellipsis">{ch.name}</span>
                              <span className={`change-tag ${ch.action}`}>{ch.action === 'create' ? '新建' : ch.action === 'delete' ? '删除' : '修改'}</span>
                              <span className="change-stat add">+{ch.linesAdded || 0}</span>
                              <span className="change-stat del">-{ch.linesRemoved || 0}</span>
                              <ChevronDown size={14} className={openDiffs[ch.id] ? 'rot' : ''} />
                            </div>
                            {openDiffs[ch.id] && (
                              <div className="diff-view">
                                {(ch.diff || []).slice(0, 80).map((d: any, k: number) => (
                                  <div key={k} className={`diff-line ${d.type}`}><span className="diff-mark">{d.type === 'add' ? '+' : d.type === 'del' ? '-' : ' '}</span><span>{d.text}</span></div>
                                ))}
                              </div>
                            )}
                            <div className="change-foot">
                              <button className="link-btn" onClick={() => openFilePanel({ path: ch.path, name: ch.name })}><Eye size={12} />查看文件</button>
                              {!ch.undoneAt && <button className="link-btn" onClick={() => undoChange(ch)}><Undo2 size={12} />撤销变更</button>}
                              {ch.undoneAt && <span className="muted" style={{ fontSize: 11.5 }}>已撤销</span>}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {!streaming && (hasText || (m.toolCalls || []).length > 0) && (
                      <div className="msg-assistant-actions">
                        {hasText && <button className="icon-btn sm" title="复制" onClick={() => copyText(m.content || '')}><Copy size={14} /></button>}
                        {isLast && !running && <button className="icon-btn sm" title="重新生成" onClick={retry}><RotateCcw size={14} /></button>}
                        {hasText && <button className="icon-btn sm" title="分享" onClick={share}><Share2 size={14} /></button>}
                        {m.usage?.credits ? <span className="msg-usage">消耗 {m.usage.credits} 积分</span> : null}
                      </div>
                    )}
                  </div>
                </div>
              );
            }
            // tool/system rows (rare)
            return (
              <div key={m.id || i} className="msg-row system-row">
                <pre className="system-pre">{String(m.content || '').slice(0, 1500)}</pre>
              </div>
            );
          })}

          {task.contextSummary && (
            <div className="context-summary-card">
              <div className="context-summary-head"><Info size={14} />更早的上下文已压缩{task.compactedAt ? ` · ${fmtTime(task.compactedAt)}` : ''}</div>
              <div className="context-summary-text">{task.contextSummary}</div>
            </div>
          )}
          {task.error && (
            <div className="task-error-bar"><AlertCircle size={15} /><span>{task.error}</span><button className="btn sm" onClick={retry}><RotateCcw size={13} />重试</button></div>
          )}
        </div>
      </div>

      {showScroll && <button className="scroll-bottom-btn" onClick={scrollBottom}><ArrowDown size={16} />回到底部</button>}

      <div className="task-composer-area">
        <div className="task-composer-inner">
          <Composer
            value={input}
            onChange={setInput}
            onSend={(t, atts) => send(t, atts)}
            running={running}
            onStop={stop}
            ctx={{ ...ctx, model: ctx.model || activeTask.model || '' }}
            onCtxChange={onCtxChange}
            workspace={workspace}
            placeholder={running ? '正在处理中，可点击右侧按钮停止…' : `回复 ${assistantName}，或输入 @ 添加上下文 /调用技能与指令`}
            autoFocus
          />
          <div className="task-bottom-row">
            <span>{activeTask.model || '跟随默认模型'} · {activeTask.restricted ? '受限权限' : settings.security?.fullAccess ? '完全访问' : '默认权限'}</span>
            {activeTask.usage?.credits ? <span>本任务已消耗 {activeTask.usage.credits} 积分</span> : <span />}
            <span className="task-bottom-flex" />
            <span>内容由 AI 生成，请核实重要信息</span>
          </div>
        </div>
      </div>

      {/* Pending approval dialogs */}
      {pendingApprovals.map((a) => (
        <Modal key={a.id} title={a.title || '需要你的确认'} onClose={() => {}} width={560}>
          <div className="approval-body">
            {a.sensitive && <div className="approval-sensitive"><ShieldCheck size={15} />敏感保护已触发</div>}
            <div className="approval-target-label">操作目标</div>
            <div className="approval-target">{a.target}</div>
            {a.detail && <div className="approval-detail">{a.detail}</div>}
            {a.rule && <div className="approval-rule">命中规则：{a.rule}</div>}
            {a.workspace && <div className="approval-rule">工作目录：{a.workspace}</div>}
            <div className="approval-options">
              {(a.options || [{ value: 'once', label: '允许' }, { value: 'deny', label: '取消', danger: true }]).map((o: any) => (
                <button key={o.value} disabled={approvalBusy === a.id}
                  className={`btn ${o.danger ? 'danger' : o.value === 'encrypt' || o.value === 'once' ? 'primary' : ''}`}
                  onClick={() => solveApproval(a, o.value)}>
                  {approvalBusy === a.id ? <Loader2 size={14} className="spin" /> : null}{o.label}
                </button>
              ))}
            </div>
            {a.hints && <div className="approval-hints">{a.hints}</div>}
          </div>
        </Modal>
      ))}

      {shareOpen && (
        <Modal title="分享对话" onClose={() => setShareOpen(false)} footer={(
          <>
            <button className="btn" onClick={() => setShareOpen(false)}>关闭</button>
            <button className="btn primary" onClick={() => { setShareOpen(false); window.open((shareData?.url || '').replace(/^#/, ''), '_blank'); }}>打开分享页</button>
          </>
        )}>
          <div className="share-box">
            <div className="share-icon"><Share2 size={22} /></div>
            <div className="share-title">分享链接已生成</div>
            <div className="share-sub">任何拿到链接的人都可以查看这次对话的主要内容（不包含工作区绝对路径与工具原始日志）。</div>
            <div className="share-link-row">
              <input className="input" readOnly value={shareData?.url || shareData?.link || ''} />
              <button className="btn" onClick={() => copyText(shareData?.url || shareData?.link || '')}><Copy size={14} />复制</button>
            </div>
            {shareData?.share?.expiresAt && <div className="field-hint">链接有效期至 {fmtTime(shareData.share.expiresAt)}</div>}
          </div>
        </Modal>
      )}
    </div>
  );
}
