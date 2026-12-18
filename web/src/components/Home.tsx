import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight, Sparkles, FileText, BarChart3, Code2, Palette, Image as ImageIcon, Landmark, Presentation, Microscope, Languages,
  ClipboardList, Scale, Bot, ChevronRight, X, FolderKanban, Users, Wrench, Plug, Clock, Search,
} from 'lucide-react';
import { api, navigate, useHashRoute } from '../lib/api';
import { useApp, bus } from '../lib/state';
import { Composer, Attachment, ComposerContext } from './Composer';

const CATEGORIES: { id: string; label: string; icon: any; color: string; prompt: string; cat: string }[] = [
  { id: 'doc', label: '创作文档', icon: FileText, color: '#3b6fd8', prompt: '帮我起草一份结构清晰、可直接使用的', cat: '创作' },
  { id: 'data', label: '分析数据', icon: BarChart3, color: '#118c4f', prompt: '帮我分析这份数据并给出结论与可视化建议', cat: '分析' },
  { id: 'code', label: '代码开发', icon: Code2, color: '#6a4fd6', prompt: '帮我开发一个', cat: '编程' },
  { id: 'uiux', label: 'UI/UX', icon: Palette, color: '#d9541e', prompt: '帮我设计一个界面的视觉与交互方案', cat: '设计' },
  { id: 'media', label: '生图生视频', icon: ImageIcon, color: '#c0447a', prompt: '帮我生成一张', cat: '创作' },
  { id: 'finance', label: '金融服务', icon: Landmark, color: '#a07a12', prompt: '帮我做一份财务与投资分析', cat: '分析' },
  { id: 'pptx', label: '制作PPT', icon: Presentation, color: '#c0463c', prompt: '帮我制作一份 PPT，主题是', cat: '创作' },
  { id: 'research', label: '深度研究', icon: Microscope, color: '#0f7d86', prompt: '帮我深度研究一下', cat: '分析' },
  { id: 'translate', label: '翻译', icon: Languages, color: '#3a7d44', prompt: '帮我翻译下面这段内容：', cat: '创作' },
  { id: 'office', label: '效率办公', icon: ClipboardList, color: '#77808f', prompt: '帮我把下面的内容整理成清晰的纪要与待办：', cat: '办公' },
];

export function Home() {
  const app = useApp();
  const { boot, toast, openTask, refreshTasks, updateSettings } = app;
  const { segments } = useHashRoute();
  const [value, setValue] = useState('');
  const [sending, setSending] = useState(false);
  const [cat, setCat] = useState<string>('');
  const [activeCat, setActiveCat] = useState<string>('');
  const [ctx, setCtx] = useState<ComposerContext>({ model: '', planMode: false, restricted: false, groupId: null, expertId: null, skillIds: [], connectorIds: [] });
  const [fromQuery, setFromQuery] = useState<any>({});
  const composerFocus = useRef<number>(0);
  const [focusTick, setFocusTick] = useState(0);
  const settings = boot?.settings || {};
  const account = boot?.account || {};
  const models = boot?.models || { list: [], tier: 'balanced' };
  const tier = models.tier || 'balanced';
  const tierInfo = (boot?.tiers || []).find((t: any) => t.id === tier);
  const personalization = settings.personalization || {};
  const greeting = personalization.homeGreeting || personalization.nickname ? `OpenBuddy，我帮你${personalization.nickname ? '，' + personalization.nickname : ''}` : 'OpenBuddy，我帮你';
  const buddyName = personalization.buddyName || 'OpenBuddy';

  const parseQuery = useCallback(() => {
    const h = window.location.hash.replace(/^#/, '');
    const q = h.split('?')[1] || '';
    const p = new URLSearchParams(q);
    const next: any = {};
    if (p.get('expert')) next.expertId = p.get('expert');
    if (p.get('skill')) next.skillIds = p.get('skill')!.split(',').filter(Boolean);
    if (p.get('connector')) next.connectorIds = p.get('connector')!.split(',').filter(Boolean);
    if (p.get('prompt')) next.prompt = p.get('prompt');
    if (p.get('category')) next.category = p.get('category');
    setFromQuery(next);
    if (p.get('prompt')) setValue(p.get('prompt')!);
    if (p.get('expert')) setCtx((c) => ({ ...c, expertId: p.get('expert') }));
    if (p.get('skill')) setCtx((c) => ({ ...c, skillIds: p.get('skill')!.split(',').filter(Boolean) }));
    if (p.get('connector')) setCtx((c) => ({ ...c, connectorIds: p.get('connector')!.split(',').filter(Boolean) }));
    if (p.get('category')) { setActiveCat(p.get('category')!); setCat(p.get('category')!); }
    setFocusTick((x) => x + 1);
  }, []);

  useEffect(() => {
    parseQuery();
    const onNew = () => {
      setValue(''); setSending(false); setActiveCat(''); setCat('');
      setCtx({ model: '', planMode: false, restricted: false, groupId: null, expertId: null, skillIds: [], connectorIds: [] });
      setFromQuery({});
      document.querySelector('.home-main')?.scrollTo({ top: 0 });
      setFocusTick((x) => x + 1);
      if (window.location.hash !== '#/home') window.location.hash = '#/home';
    };
    const onHash = () => parseQuery();
    bus.addEventListener('new-task', onNew);
    window.addEventListener('hashchange', onHash);
    return () => { bus.removeEventListener('new-task', onNew); window.removeEventListener('hashchange', onHash); };
  }, [parseQuery]);

  const effectiveModel = ctx.model || models.selected || '';
  const selectedModelObj = (models.list || []).find((m: any) => m.id === effectiveModel);
  const expert = (boot?.experts || []).find((e: any) => e.id === ctx.expertId);
  const selectedSkills = (boot?.skills || []).filter((s: any) => (ctx.skillIds || []).includes(s.id));
  const selectedConnectors = (boot?.connectors || []).filter((c: any) => (ctx.connectorIds || []).includes(c.id));

  const suggestions = useMemo(() => {
    const ins: any[] = boot?.inspirations || [];
    return ins.slice(0, 4);
  }, [boot?.inspirations]);

  const send = async (text?: string, attachments: Attachment[] = []) => {
    const content = (text ?? value).trim();
    if (!content && !attachments.length) { toast('请输入你想完成的任务', 'error'); return; }
    if (sending) return;
    setSending(true);
    try {
      const titleBase = content.replace(/\s+/g, ' ').slice(0, 44) || attachments[0]?.name || '新任务';
      const catName = CATEGORIES.find((c) => c.id === (activeCat || cat))?.cat || '通用';
      const created = await api('/api/tasks', {
        method: 'POST',
        body: {
          title: titleBase.length >= 44 ? titleBase + '…' : titleBase,
          category: catName,
          model: effectiveModel || undefined,
          planMode: !!ctx.planMode,
          restricted: !!ctx.restricted,
          groupId: ctx.groupId || null,
          expertId: ctx.expertId || null,
          skillIds: ctx.skillIds || [],
          connectorIds: ctx.connectorIds || [],
        },
      });
      const task = created.task || created;
      await api(`/api/tasks/${task.id}/messages`, { method: 'POST', body: { content, attachments: attachments.map((a) => ({ id: a.id, name: a.name, path: a.path, size: a.size, mime: a.mime, textPreview: a.textPreview })) } });
      try { await refreshTasks(); } catch {}
      setValue(''); setSending(false);
      openTask(task.id);
      bus.dispatchEvent(new CustomEvent('task-created', { detail: { task } }));
    } catch (e: any) {
      setSending(false);
      toast(e.message || '发送失败', 'error');
    }
  };

  const useSuggestion = (s: any) => {
    if (s.category) { setCat(s.category); setActiveCat(s.category); }
    navigate(`home?prompt=${encodeURIComponent(s.prompt || s.title || s.name || '')}${s.category ? `&category=${encodeURIComponent(s.category)}` : ''}`);
  };

  const pickCategory = (c: typeof CATEGORIES[number]) => {
    setActiveCat(c.id === activeCat ? '' : c.id);
    setCat(c.id === activeCat ? '' : c.id);
    if (c.id !== activeCat) {
      if (!value.trim()) setValue(c.prompt + ' ');
      if (!ctx.model) setCtx((x) => ({ ...x, model: models.selected || '' }));
      setFocusTick((x) => x + 1);
    }
  };

  const clearContext = () => {
    setCtx((c) => ({ ...c, expertId: null, skillIds: [], connectorIds: [] }));
    setActiveCat('');
  };

  const workspace = boot?.home?.defaultWorkspace || settings.general?.defaultWorkspace || '';

  return (
    <div className="home-main">
      <div className="home-inner">
        <div className="home-mascot" title={buddyName}>
          <span className="mascot-ears"><i /><i /></span>
          <span className="mascot-face"><span className="mascot-eyes"><b /><b /></span></span>
        </div>
        <h1 className="home-title">{greeting}</h1>

        <div className="cat-row">
          {CATEGORIES.map((c) => {
            const Icon = c.icon;
            return (
              <button key={c.id} className={`cat-chip ${activeCat === c.id ? 'active' : ''}`} onClick={() => pickCategory(c)}>
                <Icon size={14} style={{ color: activeCat === c.id ? 'var(--text)' : c.color }} />{c.label}
              </button>
            );
          })}
        </div>

        {(expert || selectedSkills.length > 0 || selectedConnectors.length > 0) && (
          <div className="home-context-bar">
            {expert && <span className="ctx-chip"><Users size={13} />专家：{expert.name}<button onClick={() => setCtx((c) => ({ ...c, expertId: null }))}><X size={12} /></button></span>}
            {selectedSkills.map((s: any) => <span key={s.id} className="ctx-chip"><Wrench size={13} />技能：{s.name}<button onClick={() => setCtx((c) => ({ ...c, skillIds: (c.skillIds || []).filter((id) => id !== s.id) }))}><X size={12} /></button></span>)}
            {selectedConnectors.map((c: any) => <span key={c.id} className="ctx-chip"><Plug size={13} />连接器：{c.name}<button onClick={() => setCtx((c2) => ({ ...c2, connectorIds: (c2.connectorIds || []).filter((id) => id !== c.id) }))}><X size={12} /></button></span>)}
            {expert?.systemPrompt && <div className="ctx-expert-desc">{expert.description || expert.desc}</div>}
          </div>
        )}

        <div className="home-composer-wrap">
          <Composer
            value={value}
            onChange={setValue}
            onSend={(t, atts) => send(t, atts)}
            running={sending}
            ctx={{ ...ctx, model: effectiveModel }}
            onCtxChange={(patch) => setCtx((c) => ({ ...c, ...patch }))}
            workspace={workspace}
            placeholder="今天帮你做些什么？@ 添加上下文，/调用技能与指令"
            autoFocus
          />
          <div className="composer-hint-row">
            <span>{selectedModelObj ? `${selectedModelObj.name}${tierInfo ? ` · ${tierInfo.name} ${tierInfo.multiplier}x` : ''}` : ''}</span>
            {account.credits !== undefined && <span>积分余额 <b style={{ color: 'var(--green)' }}>{account.credits}</b></span>}
            <span className="home-hint-flex" />
            {ctx.model && ctx.model !== models.selected && <button className="link-btn" onClick={() => setCtx((c) => ({ ...c, model: '' }))}>恢复默认模型</button>}
          </div>
        </div>

        {suggestions.length > 0 && !value && !expert && (
          <div className="home-suggestions">
            {suggestions.map((s: any, i) => (
              <button key={s.id || i} className="suggestion-pill" onClick={() => useSuggestion(s)}>
                <span className="suggestion-text">{s.title}</span>
                <ArrowUpRight size={15} />
              </button>
            ))}
          </div>
        )}

        {settings.ui?.homeFooter !== false && (
          <div className="home-footer-note">内容由 AI 生成，请核实重要信息</div>
        )}
      </div>
    </div>
  );
}
