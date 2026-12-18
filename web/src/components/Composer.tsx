import React, { useEffect, useRef, useState } from 'react';
import {
  Plus, ArrowUp, Square, Mic, ChevronRight, Check, FilePlus2, FolderOpen, Upload, Layers, Users, Wrench, Plug,
  Loader2, X, Folder, FolderPlus, Search, ShieldCheck, Shield, CheckCheck, Zap, Gauge, Sparkles, Settings2, ChevronDown, Paperclip, Lock,
} from 'lucide-react';
import { api, fmtBytes } from '../lib/api';
import { useApp } from '../lib/state';
import { Modal, Popover, useClickOutside, Switch, FileIcon, FileTypeBadge } from './ui';

export type Attachment = { id?: string; name: string; path: string; size?: number; mime?: string; textPreview?: string; uploading?: boolean };

export type ComposerContext = {
  planMode?: boolean;
  model?: string;
  groupId?: string | null;
  expertId?: string | null;
  skillIds?: string[];
  connectorIds?: string[];
  restricted?: boolean;
};

type Props = {
  value: string;
  onChange: (v: string) => void;
  onSend: (text: string, attachments: Attachment[]) => void | Promise<void>;
  running?: boolean;
  onStop?: () => void;
  ctx: ComposerContext;
  onCtxChange: (patch: Partial<ComposerContext>) => void;
  workspace?: string;
  placeholder?: string;
  footer?: boolean;
  autoFocus?: boolean;
  hideModel?: boolean;
};

export function Composer({ value, onChange, onSend, running, onStop, ctx, onCtxChange, workspace, placeholder, footer = true, autoFocus, hideModel }: Props) {
  const { boot, toast, updateSettings, confirm } = useApp();
  const settings = boot?.settings || {};
  const models = boot?.models || { list: [], tier: 'balanced' };
  const groups: any[] = boot?.groups || [];
  const experts: any[] = (boot?.experts || []).filter((e: any) => !e.hidden);
  const skills: any[] = (boot?.skills || []).filter((s: any) => !s.hidden);
  const connectors: any[] = (boot?.connectors || []).filter((c: any) => !c.hidden);

  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [sub, setSub] = useState<'' | 'files' | 'mode' | 'experts' | 'skills' | 'connectors'>('');
  const [modelOpen, setModelOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [permOpen, setPermOpen] = useState(false);
  const [groupQuery, setGroupQuery] = useState('');
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupFolder, setNewGroupFolder] = useState('');
  const [newGroupUseFolder, setNewGroupUseFolder] = useState(false);
  const [listening, setListening] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const taRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recRef = useRef<any>(null);

  const plusRef = useClickOutside<HTMLDivElement>(() => { setPlusOpen(false); setSub(''); });
  const modelRef = useClickOutside<HTMLDivElement>(() => setModelOpen(false));
  const groupRef = useClickOutside<HTMLDivElement>(() => setGroupOpen(false));
  const permRef = useClickOutside<HTMLDivElement>(() => setPermOpen(false));

  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(220, ta.scrollHeight)}px`;
  }, [value]);

  useEffect(() => {
    if (autoFocus) setTimeout(() => taRef.current?.focus(), 30);
  }, [autoFocus]);

  const selectedModel = models.list?.find((m: any) => m.id === ctx.model) || models.list?.find((m: any) => m.id === models.selected) || models.list?.[0];
  const activeExpert = experts.find((e: any) => e.id === ctx.expertId);
  const activeSkills = skills.filter((s: any) => (ctx.skillIds || []).includes(s.id));
  const activeConnectors = connectors.filter((c: any) => (ctx.connectorIds || []).includes(c.id));
  const activeGroup = groups.find((g: any) => g.id === ctx.groupId);
  const fullAccess = !!settings.security?.fullAccess;
  const permissionLabel = ctx.restricted ? '受限权限' : fullAccess ? '完全访问' : '默认权限';
  const hasContent = value.trim().length > 0 || attachments.length > 0;

  const uploadFiles = async (files: File[]) => {
    const valid = files.filter((f) => f.size <= 500 * 1024 * 1024);
    if (valid.length !== files.length) toast('单个文件最大支持 500MB，已跳过过大文件', 'error');
    if (!valid.length) return;
    const placeholders: Attachment[] = valid.map((f, i) => ({ name: f.name, path: '', size: f.size, uploading: true }));
    setAttachments((a) => [...a, ...placeholders]);
    setUploading((u) => u + valid.length);
    try {
      const fd = new FormData();
      valid.forEach((f) => fd.append('files', f, f.name));
      const res = await api('/api/uploads', { method: 'POST', formData: fd });
      const uploaded: Attachment[] = (res.files || []).map((f: any) => ({ id: f.id, name: f.name, path: f.path, size: f.size, mime: f.mime, textPreview: f.textPreview }));
      setAttachments((a) => {
        const cleaned = [...a];
        for (const f of uploaded) {
          const idx = cleaned.findIndex((x) => x.uploading && x.name === f.name && x.size === f.size);
          if (idx >= 0) cleaned.splice(idx, 1);
        }
        return [...cleaned, ...uploaded];
      });
    } catch (e: any) {
      setAttachments((a) => a.filter((x) => !(x.uploading && valid.some((f) => f.name === x.name && f.size === x.size))));
      toast(e.message || '上传失败', 'error');
    } finally {
      setUploading((u) => Math.max(0, u - valid.length));
    }
  };

  const onPickFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length) uploadFiles(files);
    e.target.value = '';
    setPlusOpen(false); setSub('');
  };

  const onPaste = (e: React.ClipboardEvent) => {
    const files = Array.from(e.clipboardData?.files || []);
    if (files.length) {
      e.preventDefault();
      uploadFiles(files);
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length) uploadFiles(files);
  };

  const removeAttachment = (a: Attachment) => setAttachments((list) => list.filter((x) => x !== a));

  const send = () => {
    if (running) return;
    if (uploading > 0) { toast('文件仍在上传，请稍候'); return; }
    if (!hasContent) return;
    const ready = attachments.filter((a) => !a.uploading);
    onSend(value.trim(), ready);
    setAttachments([]);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !(e.nativeEvent as any).isComposing) {
      e.preventDefault();
      send();
    }
  };

  const setTier = async (tier: string) => {
    try {
      await api('/api/models', { method: 'PATCH', body: { tier } });
    } catch (e: any) { toast(e.message || '切换失败', 'error'); }
  };

  const selectModel = async (m: any) => {
    try {
      await api('/api/models', { method: 'PATCH', body: { selected: m.id } });
      onCtxChange({ model: m.id });
      setModelOpen(false);
    } catch (e: any) { toast(e.message || '切换失败', 'error'); }
  };

  const toggleSkill = (id: string) => {
    const list = ctx.skillIds || [];
    onCtxChange({ skillIds: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] });
  };
  const toggleConnector = (id: string) => {
    const list = ctx.connectorIds || [];
    onCtxChange({ connectorIds: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] });
  };

  const createGroup = async () => {
    if (!newGroupName.trim()) { toast('请输入分组名称', 'error'); return; }
    try {
      const body: any = { name: newGroupName.trim() };
      if (newGroupUseFolder && newGroupFolder.trim()) body.folderPath = newGroupFolder.trim();
      const res = await api('/api/groups', { method: 'POST', body });
      onCtxChange({ groupId: res.group?.id || null });
      setNewGroupOpen(false); setNewGroupName(''); setNewGroupFolder(''); setNewGroupUseFolder(false);
      setGroupOpen(false);
      toast(res.existing ? '已选择已有分组' : '分组已创建', 'success');
    } catch (e: any) { toast(e.message || '创建失败', 'error'); }
  };

  const chooseLocalFolder = async () => {
    setGroupOpen(false);
    let folder = '';
    const preload = (window as any).openbuddy;
    if (preload?.chooseFolder) {
      folder = await preload.chooseFolder();
    } else {
      folder = window.prompt('请输入本地文件夹的绝对路径（本地浏览器版本）') || '';
    }
    if (!folder) return;
    const name = folder.split(/[\\/]/).filter(Boolean).pop() || '本地文件夹';
    try {
      const res = await api('/api/groups', { method: 'POST', body: { name, folderPath: folder } });
      onCtxChange({ groupId: res.group?.id || null });
      toast(res.existing ? '已选择该文件夹分组' : `已绑定本地文件夹：${name}`, 'success');
    } catch (e: any) { toast(e.message || '选择失败', 'error'); }
  };

  const toggleDictation = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { toast('当前环境不支持语音输入，请检查麦克风权限', 'error'); return; }
    if (listening) {
      try { recRef.current?.stop(); } catch {}
      setListening(false);
      return;
    }
    try {
      const rec = new SR();
      rec.lang = 'zh-CN'; rec.interimResults = false; rec.continuous = false;
      rec.onresult = (ev: any) => {
        const text = Array.from(ev.results || []).map((r: any) => r[0]?.transcript || '').join('');
        if (text) onChange(value ? `${value}${/[\s，。,.!?！？]$/.test(value) ? '' : ' '}${text}` : text);
      };
      rec.onerror = (ev: any) => {
        setListening(false);
        const msg = ev?.error === 'not-allowed' ? '未获得麦克风权限，请在系统设置中允许访问麦克风' : '语音识别不可用，请稍后重试';
        toast(msg, 'error');
      };
      rec.onend = () => setListening(false);
      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      toast('无法启动语音输入', 'error');
    }
  };

  const filteredGroups = groups.filter((g) => !groupQuery.trim() || (g.name || '').toLowerCase().includes(groupQuery.trim().toLowerCase()));
  const tierLabel: Record<string, string> = { fast: '快速', balanced: '均衡', ultimate: '极致' };
  const tierIcon: Record<string, React.ReactNode> = { fast: <Zap size={14} />, balanced: <Gauge size={14} />, ultimate: <Sparkles size={14} /> };

  return (
    <div className="composer-host">
      <div
        className={`composer-shell ${dragOver ? 'drag-over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
      >
        {(activeExpert || activeSkills.length > 0 || activeConnectors.length > 0 || ctx.planMode) && (
          <div className="composer-active-chips">
            {ctx.planMode && (
              <span className="ctx-chip plan"><Layers size={12} />计划模式<button onClick={() => onCtxChange({ planMode: false })} title="关闭计划模式"><X size={11} /></button></span>
            )}
            {activeExpert && (
              <span className="ctx-chip expert" title={activeExpert.desc || ''}>{activeExpert.name}<button onClick={() => onCtxChange({ expertId: null })} title="移除专家"><X size={11} /></button></span>
            )}
            {activeSkills.map((s) => (
              <span className="ctx-chip skill" key={s.id}><Wrench size={11} />{s.name}<button onClick={() => toggleSkill(s.id)} title="移除技能"><X size={11} /></button></span>
            ))}
            {activeConnectors.map((c) => (
              <span className="ctx-chip connector" key={c.id}><Plug size={11} />{c.name}<button onClick={() => toggleConnector(c.id)} title="移除连接器"><X size={11} /></button></span>
            ))}
          </div>
        )}
        {attachments.length > 0 && (
          <div className="attach-row">
            {attachments.map((a, i) => (
              <div className="attach-chip" key={`${a.name}-${i}`}>
                {a.uploading ? <Loader2 size={16} className="spin" /> : <FileTypeBadge name={a.name} size={28} />}
                <div style={{ minWidth: 0 }}>
                  <div className="name">{a.name}</div>
                  <div className="size">{a.uploading ? '上传中…' : fmtBytes(a.size)}</div>
                </div>
                {!a.uploading && <button className="icon-btn sm" onClick={() => removeAttachment(a)} title="移除"><X size={13} /></button>}
              </div>
            ))}
          </div>
        )}
        <div className="composer-input-row">
          <textarea
            ref={taRef}
            rows={1}
            value={value}
            placeholder={placeholder || '今天帮你做些什么？@ 添加上下文，/调用技能与指令'}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            disabled={false}
          />
        </div>
        <div className="composer-toolbar">
          <div style={{ position: 'relative' }} ref={plusRef}>
            <button className={`composer-plus ${plusOpen ? 'active' : ''}`} title="更多" onClick={() => { setPlusOpen((v) => !v); setSub(''); }}>
              {plusOpen ? <X size={17} /> : <Plus size={18} />}
            </button>
            {plusOpen && (
              <>
                <Popover className="quick-menu" style={{ bottom: 'calc(100% + 8px)', left: 0 }}>
                  <button className="menu-item" onClick={() => setSub('files')}><FilePlus2 size={15} />添加文件 <span className="menu-right"><ChevronRight size={13} /></span></button>
                  <button className="menu-item" onClick={() => setSub('mode')}><Layers size={15} />模式 <span className="menu-right"><ChevronRight size={13} /></span></button>
                  <button className="menu-item" onClick={() => setSub('experts')}><Users size={15} />专家 <span className="menu-right"><ChevronRight size={13} /></span></button>
                  <button className="menu-item" onClick={() => setSub('skills')}><Wrench size={15} />技能 <span className="menu-right"><ChevronRight size={13} /></span></button>
                  <button className="menu-item" onClick={() => setSub('connectors')}><Plug size={15} />连接器 <span className="menu-right"><ChevronRight size={13} /></span></button>
                </Popover>
                {sub && (
                  <Popover className="submenu-panel" style={{ left: 216, bottom: 0 }}>
                    {sub === 'files' && (
                      <>
                        <button className="menu-sub" onClick={() => fileInputRef.current?.click()}><Upload size={15} /><div><div className="mi-title">从本地上传</div><div className="mi-desc">支持图片、文档、表格、代码等，单文件不超过 500MB</div></div></button>
                        <button className="menu-sub" onClick={() => { setPickerOpen(true); setPlusOpen(false); setSub(''); }}><FolderOpen size={15} /><div><div className="mi-title">从工作区选择</div><div className="mi-desc">添加工作区或分组中的已有文件</div></div></button>
                      </>
                    )}
                    {sub === 'mode' && (
                      <>
                        <div className="menu-label">对话模式</div>
                        <button className={`menu-sub ${!ctx.planMode ? 'selected' : ''}`} onClick={() => { onCtxChange({ planMode: false }); setPlusOpen(false); setSub(''); }}>
                          <span className="check-box">{!ctx.planMode && <Check size={11} />}</span>
                          <div><div className="mi-title">默认模式</div><div className="mi-desc">直接执行任务并交付结果</div></div>
                        </button>
                        <button className={`menu-sub ${ctx.planMode ? 'selected' : ''}`} onClick={() => { onCtxChange({ planMode: true }); setPlusOpen(false); setSub(''); }}>
                          <span className="check-box">{ctx.planMode && <Check size={11} />}</span>
                          <div><div className="mi-title">计划模式</div><div className="mi-desc">先给出执行计划，确认后再开始执行</div></div>
                        </button>
                      </>
                    )}
                    {sub === 'experts' && (
                      <>
                        <div className="menu-label">选择专家</div>
                        <button className={`menu-sub ${!ctx.expertId ? 'selected' : ''}`} onClick={() => { onCtxChange({ expertId: null }); setPlusOpen(false); setSub(''); }}>
                          <span className="check-box">{!ctx.expertId && <Check size={11} />}</span>
                          <div><div className="mi-title">不使用专家</div><div className="mi-desc">由 OpenBuddy 通用助手完成任务</div></div>
                        </button>
                        {experts.length === 0 && <div className="empty-hint">暂无可用专家</div>}
                        {experts.map((e: any) => (
                          <button key={e.id} className={`menu-sub ${ctx.expertId === e.id ? 'selected' : ''}`} onClick={() => { onCtxChange({ expertId: e.id }); setPlusOpen(false); setSub(''); }}>
                            <span className="check-box">{ctx.expertId === e.id && <Check size={11} />}</span>
                            <div style={{ minWidth: 0 }}><div className="mi-title">{e.name}</div><div className="mi-desc">{e.category || ''}{e.mine ? ' · 我的专家' : ''}</div></div>
                          </button>
                        ))}
                      </>
                    )}
                    {sub === 'skills' && (
                      <>
                        <div className="menu-label">调用技能（可多选）</div>
                        {skills.length === 0 && <div className="empty-hint">暂无可用技能</div>}
                        {skills.map((s: any) => (
                          <button key={s.id} className={`menu-sub ${(ctx.skillIds || []).includes(s.id) ? 'selected' : ''}`} onClick={() => toggleSkill(s.id)}>
                            <span className="check-box">{(ctx.skillIds || []).includes(s.id) && <Check size={11} />}</span>
                            <div style={{ minWidth: 0 }}><div className="mi-title">{s.name}</div><div className="mi-desc">{s.description || s.desc || ''}</div></div>
                          </button>
                        ))}
                      </>
                    )}
                    {sub === 'connectors' && (
                      <>
                        <div className="menu-label">连接器（可多选）</div>
                        {connectors.length === 0 && <div className="empty-hint">暂无可用连接器</div>}
                        {connectors.map((c: any) => (
                          <button key={c.id} className={`menu-sub ${(ctx.connectorIds || []).includes(c.id) ? 'selected' : ''}`} onClick={() => toggleConnector(c.id)}>
                            <span className="check-box">{(ctx.connectorIds || []).includes(c.id) && <Check size={11} />}</span>
                            <div style={{ minWidth: 0 }}><div className="mi-title">{c.name} {c.connected && <span className="tag green" style={{ marginLeft: 4 }}>已连接</span>}</div><div className="mi-desc">{c.desc || ''}</div></div>
                          </button>
                        ))}
                      </>
                    )}
                  </Popover>
                )}
              </>
            )}
            <input ref={fileInputRef} type="file" multiple hidden onChange={onPickFiles} />
          </div>
          <div className="spacer" />
          {!hideModel && selectedModel && (
            <div style={{ position: 'relative' }} ref={modelRef}>
              <button className="model-pill" onClick={() => setModelOpen((v) => !v)} title="切换模型">
                <span className="tier-dot"><Sparkles size={11} /></span>
                <span className="ellipsis" style={{ maxWidth: 130 }}>{selectedModel.name}</span>
                <ChevronDown size={13} style={{ color: 'var(--muted)' }} />
              </button>
              {modelOpen && (
                <Popover className="model-pop" style={{ right: 0, bottom: 'calc(100% + 8px)', width: 300 }}>
                  {(boot?.tiers || []).map((t: any) => (
                    <button key={t.id} className="model-tier-item" onClick={() => setTier(t.id)}>
                      {tierIcon[t.id] || <Zap size={14} />}
                      <div style={{ flex: 1 }}>
                        <div className="m-name">{t.label || tierLabel[t.id] || t.id}</div>
                        {t.desc && <div className="m-desc">{t.desc}</div>}
                      </div>
                      <span className="m-rate" style={{ fontSize: 12, color: 'var(--muted)' }}>{t.multiplier != null ? `${Number(t.multiplier).toFixed(2)}x` : ''}</span>
                      {models.tier === t.id && <Check size={14} />}
                    </button>
                  ))}
                  <div className="model-pop-divider" />
                  <div className="menu-label">选择模型</div>
                  {models.list?.map((m: any) => (
                    <button key={m.id} className={`model-item ${selectedModel.id === m.id ? 'selected' : ''}`} onClick={() => selectModel(m)}>
                      <span className="tier-dot" style={{ width: 20, height: 20, fontSize: 10 }}>{(m.name || 'M').slice(0, 1)}</span>
                      <span className="m-name">{m.name}</span>
                      {m.tag && <span className={`model-tag ${m.tagType || 'sale'}`}>{m.tag}</span>}
                      <span className="m-rate">{m.multiplier != null ? `${Number(m.multiplier).toFixed(2)}x` : ''}</span>
                      {selectedModel.id === m.id && <span className="m-check"><Check size={14} /></span>}
                    </button>
                  ))}
                  <div className="model-pop-divider" />
                  <button className="menu-item" onClick={() => { setModelOpen(false); (window as any).openbuddy?.openSettings ? (window as any).openbuddy.openSettings('models') : (window.location.hash = '#/settings/models'); }}>
                    <Settings2 size={15} />配置自定义模型
                  </button>
                </Popover>
              )}
            </div>
          )}
          <button className={`mic-btn ${listening ? 'recording' : ''}`} title={listening ? '正在聆听，点击停止' : '语音输入'} onClick={toggleDictation}>{listening ? <Square size={13} /> : <Mic size={17} />}</button>
          {running ? (
            <button className="send-btn stop" onClick={onStop} title="停止生成"><Square size={12} fill="currentColor" /></button>
          ) : (
            <button className={`send-btn ${hasContent ? '' : 'disabled'}`} onClick={send} disabled={!hasContent} title="发送 (Enter)"><ArrowUp size={17} strokeWidth={2.4} /></button>
          )}
        </div>
        {footer && (
          <div className="composer-footer">
            <div style={{ position: 'relative' }} ref={groupRef}>
              <button className={`footer-pill ${groupOpen ? 'active' : ''}`} onClick={() => setGroupOpen((v) => !v)} title="选择任务分组">
                <Folder size={14} />{activeGroup ? activeGroup.name : '选择分组'}<ChevronDown size={12} />
              </button>
              {groupOpen && (
                <Popover className="group-pop">
                  <div className="group-search"><Search size={13} style={{ color: 'var(--muted)' }} /><input autoFocus placeholder="搜索分组" value={groupQuery} onChange={(e) => setGroupQuery(e.target.value)} /></div>
                  {filteredGroups.length === 0 && <div className="empty-hint">未找到匹配的分组</div>}
                  {filteredGroups.map((g) => (
                    <button key={g.id} className="menu-item" onClick={() => { onCtxChange({ groupId: ctx.groupId === g.id ? null : g.id }); setGroupOpen(false); }}>
                      <Folder size={14} />{g.name}{ctx.groupId === g.id && <span className="check"><Check size={14} /></span>}
                    </button>
                  ))}
                  <div className="divider" style={{ margin: '5px 4px' }} />
                  <button className="menu-item" onClick={() => { setNewGroupOpen(true); setGroupOpen(false); }}><FolderPlus size={15} />新建分组</button>
                  <button className="menu-item" onClick={chooseLocalFolder}><FolderOpen size={15} />选择本地文件夹</button>
                </Popover>
              )}
            </div>
            <div style={{ position: 'relative' }} ref={permRef}>
              <button className={`footer-pill ${permOpen ? 'active' : ''}`} onClick={() => setPermOpen((v) => !v)} title="权限设置">
                {ctx.restricted ? <Lock size={13} /> : <ShieldCheck size={14} />}{permissionLabel}<ChevronDown size={12} />
              </button>
              {permOpen && (
                <div className="permission-pop">
                  <div className="pp-text">当前为{permissionLabel}，所有操作都会在安全沙箱约束下进行，超出范围会请求你的允许。</div>
                  <div className="switch-row">
                    <span style={{ fontSize: 13, fontWeight: 600 }}>允许完全访问</span>
                    <Switch on={fullAccess} onChange={async (v) => {
                      try { await updateSettings({ security: { fullAccess: v } }); toast(v ? '已开启完全访问' : '已恢复默认权限', 'success'); }
                      catch (e: any) { toast(e.message || '设置失败', 'error'); }
                    }} />
                  </div>
                  {ctx.restricted && <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 8 }}>当前任务处于受限权限，无法访问工作区以外的文件。</div>}
                </div>
              )}
            </div>
            {activeExpert && <span className="footer-pill" style={{ color: 'var(--purple)' }}><Sparkles size={12} />{activeExpert.name}</span>}
            {activeSkills.length > 0 && <span className="footer-pill" style={{ color: 'var(--blue)' }}><Wrench size={12} />{activeSkills.length} 个技能</span>}
            {activeConnectors.length > 0 && <span className="footer-pill" style={{ color: 'var(--green)' }}><Plug size={12} />{activeConnectors.length} 个连接器</span>}
          </div>
        )}
      </div>

      {newGroupOpen && (
        <Modal title="新建分组" onClose={() => setNewGroupOpen(false)} footer={(
          <>
            <button className="btn" onClick={() => setNewGroupOpen(false)}>取消</button>
            <button className="btn primary" onClick={createGroup}>创建</button>
          </>
        )}>
          <div className="field">
            <label className="field-label">分组名称</label>
            <input className="input" autoFocus placeholder="例如：合同审查" value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') createGroup(); }} />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 8 }}>
            <input type="checkbox" checked={newGroupUseFolder} onChange={(e) => setNewGroupUseFolder(e.target.checked)} />使用本地文件夹作为工作区
          </label>
          {newGroupUseFolder && (
            <div className="field">
              <label className="field-label">文件夹绝对路径</label>
              <div className="code-row">
                <input className="input" placeholder="/Users/you/Projects/xxx" value={newGroupFolder} onChange={(e) => setNewGroupFolder(e.target.value)} />
                <button className="btn" onClick={async () => {
                  const p = (window as any).openbuddy?.chooseFolder ? await (window as any).openbuddy.chooseFolder() : window.prompt('请输入文件夹绝对路径') || '';
                  if (p) setNewGroupFolder(p);
                }}>选择…</button>
              </div>
              <div className="field-hint">填写后，该分组中的任务将默认使用这个文件夹作为工作区。</div>
            </div>
          )}
          <div className="field-hint">分组会自动在本地工作区中创建同名文件夹，方便按项目归档任务与文件。</div>
        </Modal>
      )}

      {pickerOpen && (
        <WorkspacePicker
          workspace={activeGroup?.workspace || workspace || boot?.home?.defaultWorkspace}
          onClose={() => setPickerOpen(false)}
          onPick={(f) => {
            setAttachments((a) => [...a, { id: `att_ws_${Date.now()}`, name: f.name, path: f.path, size: f.size }]);
            setPickerOpen(false);
            toast('已添加工作区文件', 'success');
          }}
        />
      )}
    </div>
  );
}

function WorkspacePicker({ workspace, onClose, onPick }: { workspace?: string; onClose: () => void; onPick: (f: { name: string; path: string; size: number }) => void }) {
  const { boot, toast } = useApp();
  const [cwd, setCwd] = useState(workspace || '');
  const [data, setData] = useState<any>({ items: [], roots: [], parent: null, path: cwd });
  const [loading, setLoading] = useState(false);
  const load = async (p?: string) => {
    setLoading(true);
    try {
      const res = await api(`/api/fs/list?path=${encodeURIComponent(p || '')}`);
      setData(res);
      setCwd(res.path);
    } catch (e: any) { toast(e.message || '读取目录失败', 'error'); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(workspace || ''); }, []);
  return (
    <Modal title="从工作区选择文件" size="lg" onClose={onClose}>
      <div className="row gap8" style={{ marginBottom: 10 }}>
        <button className="btn sm" disabled={!data.parent} onClick={() => load(data.parent)}>上一级</button>
        <div className="ellipsis mono" style={{ flex: 1, fontSize: 12, color: 'var(--muted)' }} title={cwd}>{cwd}</div>
        <select className="select" style={{ height: 28, fontSize: 12 }} value="" onChange={(e) => { if (e.target.value) load(e.target.value); }}>
          <option value="">切换位置…</option>
          {(data.roots || []).map((r: any) => <option key={r.path} value={r.path}>{r.name || r.path}</option>)}
        </select>
      </div>
      <div style={{ border: '1px solid var(--border)', borderRadius: 10, maxHeight: 380, overflowY: 'auto', padding: 4 }}>
        {loading && <div className="empty-hint"><Loader2 size={16} className="spin" /></div>}
        {!loading && (data.items || []).length === 0 && <div className="empty-hint">此文件夹为空</div>}
        {(data.items || []).map((it: any) => (
          <div key={it.path} className="menu-item" onClick={() => it.isDir ? load(it.path) : onPick(it)} style={{ cursor: 'pointer' }}>
            {it.isDir ? <Folder size={16} style={{ color: 'var(--orange)' }} /> : <FileIcon name={it.name} />}
            <span className="ellipsis" style={{ flex: 1 }}>{it.name}</span>
            <span style={{ fontSize: 11, color: 'var(--muted)' }}>{it.isDir ? '' : fmtBytes(it.size)}</span>
          </div>
        ))}
      </div>
    </Modal>
  );
}
