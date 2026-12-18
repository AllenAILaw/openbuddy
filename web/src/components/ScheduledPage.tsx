import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock, Plus, Play, Pause, MoreHorizontal, Pencil, Trash2, ChevronDown, CalendarClock, Bell, Folder, Check, X, Timer, History, Sparkles, Inbox,
} from 'lucide-react';
import { api, fmtTime, navigate } from '../lib/api';
import { useApp, bus } from '../lib/state';
import { EmptyState, Field, Modal, Popover, Switch, Tag, useClickOutside } from './ui';

const PRESETS = [
  { label: '每天 09:00', cron: '0 9 * * *' },
  { label: '每天 12:00', cron: '0 12 * * *' },
  { label: '每天 18:00', cron: '0 18 * * *' },
  { label: '每个工作日 09:00', cron: '0 9 * * 1-5' },
  { label: '每周一 09:00', cron: '0 9 * * 1' },
  { label: '每月 1 日 09:00', cron: '0 9 1 * *' },
  { label: '每 30 分钟', cron: '*/30 * * * *' },
  { label: '自定义 cron', cron: 'custom' },
];
const CATEGORIES = [
  { id: 'all', label: '全部' }, { id: 'news', label: '每日资讯' }, { id: 'work', label: '工作提醒' }, { id: 'study', label: '学习成长' }, { id: 'life', label: '生活服务' },
];
const CAT_LABEL: Record<string, string> = { news: '每日资讯', work: '工作提醒', study: '学习成长', life: '生活服务' };

export function ScheduledPage() {
  const app = useApp();
  const { boot, refreshBootstrap, toast, confirm } = app;
  const list: any[] = boot?.scheduled || [];
  const [cat, setCat] = useState('all');
  const [editing, setEditing] = useState<any>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [newMenu, setNewMenu] = useState(false);
  const [running, setRunning] = useState<string | null>(null);
  const [logFor, setLogFor] = useState<string | null>(null);
  const ref = useClickOutside<HTMLDivElement>(() => setMenuFor(null));
  const newRef = useClickOutside<HTMLDivElement>(() => setNewMenu(false));

  useEffect(() => {
    const onUpd = () => refreshBootstrap();
    bus.addEventListener('scheduled-updated', onUpd);
    bus.addEventListener('tasks-updated', onUpd);
    return () => { bus.removeEventListener('scheduled-updated', onUpd); bus.removeEventListener('tasks-updated', onUpd); };
  }, []);
  useEffect(() => { const t = setInterval(() => refreshBootstrap(), 60000); return () => clearInterval(t); }, []);

  const filtered = useMemo(() => cat === 'all' ? list : list.filter((s) => (s.category || 'work') === cat), [list, cat]);
  const active = filtered.filter((s) => s.status === 'active');
  const paused = filtered.filter((s) => s.status !== 'active');

  const save = async (data: any, id?: string) => {
    try {
      if (id) await api(`/api/scheduled/${id}`, { method: 'PATCH', body: data });
      else await api('/api/scheduled', { method: 'POST', body: data });
      await refreshBootstrap(); toast(id ? '定时任务已更新' : '定时任务已创建', 'success'); setEditing(null);
    } catch (e: any) { toast(e.message || '保存失败', 'error'); }
  };
  const toggle = async (s: any, status: 'active' | 'paused') => {
    try { await api(`/api/scheduled/${s.id}`, { method: 'PATCH', body: { status } }); await refreshBootstrap(); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const remove = async (s: any) => {
    const ok = await confirm({ title: '删除定时任务', message: `确定删除「${s.title}」吗？删除后将不再自动运行。`, danger: true, confirmText: '删除' });
    if (!ok) return;
    try { await api(`/api/scheduled/${s.id}`, { method: 'DELETE' }); await refreshBootstrap(); toast('已删除', 'success'); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const runNow = async (s: any) => {
    setRunning(s.id);
    try {
      const res = await api(`/api/scheduled/${s.id}/run`, { method: 'POST' });
      await refreshBootstrap();
      toast('已开始运行，可在对话中查看进度', 'success');
      if (res?.task?.id) navigate(`task/${res.task.id}`);
    } catch (e: any) { toast(e.message || '运行失败', 'error'); }
    finally { setRunning(null); }
  };
  const tasks: any[] = boot?.tasks || [];
  const logs = logFor ? tasks.filter((t) => t.scheduledId === logFor) : [];

  const renderCard = (s: any) => (
    <div key={s.id} className="scheduled-card">
      <div className="scheduled-card-left">
        <div className={`scheduled-icon ${s.status === 'active' ? 'on' : ''}`}><Clock size={18} /></div>
        <div className="scheduled-main">
          <div className="scheduled-title-row">
            <span className="scheduled-title">{s.title}</span>
            <Tag color={s.status === 'active' ? 'green' : 'gray'}>{s.status === 'active' ? '运行中' : '已暂停'}</Tag>
            {s.category && <Tag color="blue">{CAT_LABEL[s.category] || s.category}</Tag>}
            {s.recommended && <Tag color="orange">推荐</Tag>}
          </div>
          <div className="scheduled-prompt ellipsis" title={s.prompt}>{s.prompt}</div>
          <div className="scheduled-meta">
            <span><CalendarClock size={12} />{s.scheduleLabel || s.cron}</span>
            {s.nextRunAt && <span>下次运行：{fmtTime(s.nextRunAt)}</span>}
            {s.lastRunAt && <span><History size={12} />上次运行：{fmtTime(s.lastRunAt)}</span>}
            {s.modelId && <span><Sparkles size={12} />{s.modelId === 'openbuddy-local' ? 'OpenBuddy 本地引擎' : s.modelId}</span>}
            {s.notify && <span><Bell size={12} />通知已开</span>}
          </div>
        </div>
      </div>
      <div className="scheduled-actions">
        <Switch checked={s.status === 'active'} onChange={(v) => toggle(s, v ? 'active' : 'paused')} />
        <button className="btn sm primary" disabled={running === s.id} onClick={() => runNow(s)}>{running === s.id ? '运行中…' : '立即运行'}</button>
        <button className="btn sm" onClick={() => setLogFor(s.id)}>运行记录</button>
        <div className="pop-anchor" ref={menuFor === s.id ? ref : undefined}>
          <button className="icon-btn sm" onClick={() => setMenuFor(menuFor === s.id ? null : s.id)}><MoreHorizontal size={16} /></button>
          {menuFor === s.id && (
            <Popover className="mini-menu" style={{ right: 0, top: 32, width: 160 }}>
              <button className="menu-item" onClick={() => { setMenuFor(null); setEditing({ ...s }); }}><Pencil size={13} />编辑</button>
              <button className="menu-item" onClick={() => { setMenuFor(null); toggle(s, s.status === 'active' ? 'paused' : 'active'); }}>{s.status === 'active' ? <><Pause size={13} />暂停</> : <><Play size={13} />启用</>}</button>
              <div className="menu-sep" />
              <button className="menu-item danger" onClick={() => { setMenuFor(null); remove(s); }}><Trash2 size={13} />删除</button>
            </Popover>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="page scheduled-page">
      <header className="page-header">
        <div className="page-title">定时任务</div>
        <div className="page-header-right">
          <div className="pop-anchor" ref={newRef}>
            <button className="btn primary" onClick={() => setNewMenu(!newMenu)}><Plus size={14} />新建<ChevronDown size={13} /></button>
            {newMenu && (
              <Popover className="mini-menu" style={{ right: 0, top: 36, width: 180 }}>
                <button className="menu-item" onClick={() => { setNewMenu(false); setEditing({ title: '', prompt: '', cron: '0 9 * * *', category: 'news', notify: true, workspace: '', modelId: boot?.models?.selected }); }}><CalendarClock size={14} />新建定时任务</button>
              </Popover>
            )}
          </div>
        </div>
      </header>

      <div className="category-row">
        <div className="category-chips">
          {CATEGORIES.map((c) => <button key={c.id} className={`cat-chip ${cat === c.id ? 'active' : ''}`} onClick={() => setCat(c.id)}>{c.label}</button>)}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={<Clock size={26} />} title="暂无定时任务" hint="设置一个每天/每周自动执行的任务，到点后 OpenBuddy 会自动帮你完成并通知你">
          <button className="btn primary" onClick={() => setEditing({ title: '', prompt: '', cron: '0 9 * * *', category: 'news', notify: true, workspace: '', modelId: boot?.models?.selected })}><Plus size={14} />新建定时任务</button>
        </EmptyState>
      ) : (
        <>
          {active.length > 0 && (
            <section className="scheduled-section">
              <div className="scheduled-section-title">运行中（{active.length}）</div>
              <div className="scheduled-list">{active.map(renderCard)}</div>
            </section>
          )}
          {paused.length > 0 && (
            <section className="scheduled-section">
              <div className="scheduled-section-title">已暂停（{paused.length}）</div>
              <div className="scheduled-list">{paused.map(renderCard)}</div>
            </section>
          )}
        </>
      )}

      {editing && (
        <ScheduleModal
          item={editing}
          models={boot?.models}
          workspaces={boot?.projects || []}
          onClose={() => setEditing(null)}
          onSave={(d) => save(d, editing.id)}
        />
      )}

      {logFor && (
        <Modal title="运行记录" onClose={() => setLogFor(null)} size="md">
          {logs.length === 0 ? (
            <div className="sched-logs-empty"><Inbox size={24} /><div>暂无运行记录</div><div className="muted">任务每次自动运行都会在这里留下一条对话记录</div></div>
          ) : (
            <div className="sched-logs">
              {logs.map((t) => (
                <button key={t.id} className="sched-log-item" onClick={() => { setLogFor(null); navigate(`task/${t.id}`); }}>
                  <div className="sched-log-main">
                    <div className="sched-log-title ellipsis">{t.title}</div>
                    <div className="sched-log-sub">{fmtTime(t.createdAt)} · {t.status === 'running' ? '运行中' : t.status === 'failed' ? '运行失败' : '已完成'}</div>
                  </div>
                  <ChevronDown size={14} style={{ transform: 'rotate(-90deg)' }} />
                </button>
              ))}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

export function ScheduleModal({ item, models, workspaces, onClose, onSave }: { item: any; models: any; workspaces: any[]; onClose: () => void; onSave: (d: any) => void }) {
  const [title, setTitle] = useState(item.title || '');
  const [prompt, setPrompt] = useState(item.prompt || '');
  const [cron, setCron] = useState(item.cron || '0 9 * * *');
  const [preset, setPreset] = useState(() => PRESETS.find((p) => p.cron === (item.cron || '0 9 * * *') && p.cron !== 'custom')?.cron || 'custom');
  const [customCron, setCustomCron] = useState(PRESETS.some((p) => p.cron === (item.cron || '0 9 * * *')) && item.cron !== 'custom' ? '' : (item.cron || ''));
  const [category, setCategory] = useState(item.category || 'work');
  const [modelId, setModelId] = useState(item.modelId || models?.selected || 'openbuddy-local');
  const [workspace, setWorkspace] = useState(item.workspace || '');
  const [notify, setNotify] = useState(item.notify !== false);
  const [preview, setPreview] = useState<{ nextRunAt?: string; label?: string; error?: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const effectiveCron = preset === 'custom' ? customCron.trim() : preset;

  useEffect(() => {
    if (!effectiveCron) { setPreview(null); return; }
    const t = setTimeout(async () => {
      setChecking(true);
      try {
        const r = await api('/api/scheduled/next', { method: 'POST', body: { cron: effectiveCron } });
        setPreview({ nextRunAt: r.nextRunAt, label: r.label });
      } catch (e: any) { setPreview({ error: e.message || '无效的 cron 表达式' }); }
      finally { setChecking(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [effectiveCron]);

  const canSave = title.trim() && prompt.trim() && effectiveCron && !preview?.error;
  const modelList = models?.list || [];
  return (
    <Modal title={item.id ? '编辑定时任务' : '新建定时任务'} onClose={onClose} size="lg"
      footer={<>
        <div className="sched-preview-foot">{preview?.nextRunAt ? <><Check size={13} />将在此时间运行：{fmtTime(preview.nextRunAt)}</> : preview?.error ? <span style={{ color: 'var(--red)' }}>{preview.error}</span> : checking ? '正在计算下次运行时间…' : ''}</div>
        <button className="btn" onClick={onClose}>取消</button>
        <button className="btn primary" disabled={!canSave} onClick={() => onSave({ title: title.trim(), prompt: prompt.trim(), cron: effectiveCron, category, modelId, workspace, notify })}>{item.id ? '保存' : '创建'}</button>
      </>}>
      <Field label="任务名称" required><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例如：每日 AI 行业要闻早报" maxLength={60} /></Field>
      <Field label="任务指令" required hint="到达设定时间后，这段内容会作为消息发送给 AI 执行">
        <textarea className="textarea" rows={4} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="例如：帮我整理过去 24 小时 AI 领域最重要的 5 条新闻，每条附上要点和来源链接…" />
      </Field>
      <div className="sched-grid">
        <Field label="运行频率" required>
          <select className="select" value={preset} onChange={(e) => setPreset(e.target.value)}>
            {PRESETS.map((p) => <option key={p.cron} value={p.cron}>{p.label}</option>)}
          </select>
        </Field>
        <Field label="分类">
          <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.filter((c) => c.id !== 'all').map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </Field>
      </div>
      {preset === 'custom' && (
        <Field label="cron 表达式" hint="5 个字段：分 时 日 月 周。例如「0 9 * * 1-5」表示工作日每天 09:00">
          <input className="input mono" value={customCron} onChange={(e) => setCustomCron(e.target.value)} placeholder="分 时 日 月 周，例如 30 8 * * *" />
        </Field>
      )}
      <div className="sched-grid">
        <Field label="使用模型">
          <select className="select" value={modelId} onChange={(e) => setModelId(e.target.value)}>
            {modelList.map((m: any) => <option key={m.id} value={m.id}>{m.name}{m.tag ? `（${m.tag}）` : ''}</option>)}
          </select>
        </Field>
        <Field label="工作区（可选）">
          <select className="select" value={workspace} onChange={(e) => setWorkspace(e.target.value)}>
            <option value="">默认工作区</option>
            {workspaces.map((p: any) => <option key={p.id} value={p.workspace}>{p.name}</option>)}
          </select>
        </Field>
      </div>
      <div className="sched-notify-row">
        <div><div className="field-label" style={{ margin: 0 }}>完成后通知我</div><div className="field-hint">任务运行时会创建对话，并在通知中心提醒你查看结果</div></div>
        <Switch checked={notify} onChange={setNotify} />
      </div>
    </Modal>
  );
}
