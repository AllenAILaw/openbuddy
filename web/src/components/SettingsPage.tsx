import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Settings as SettingsIcon, User, Crown, Palette, Keyboard, Sparkles, Brain, Bot, Cpu, Headphones, MonitorSmartphone, ListTree, Bell,
  Download, Database, ShieldCheck, Info, X, Check, Plus, Trash2, RefreshCw, KeyRound, Copy, ExternalLink, Eye, EyeOff, HardDrive,
  FileDown, FileUp, Wrench, Globe, Search, SlidersHorizontal, AlertTriangle, Zap, ChevronRight, LogOut, MessageSquare, Clock,
} from 'lucide-react';
import { api, fmtBytes, fmtTime, navigate } from '../lib/api';
import { useApp } from '../lib/state';
import { Avatar, Checkbox, EmptyState, Field, Modal, Switch, Tag, useClickOutside } from './ui';

const TABS = [
  { group: '设置', items: [
    { id: 'general', label: '通用', icon: SettingsIcon },
    { id: 'profile', label: '个人主页', icon: User },
    { id: 'plan', label: '套餐与积分', icon: Crown },
    { id: 'appearance', label: '外观', icon: Palette },
    { id: 'shortcuts', label: '快捷键', icon: Keyboard },
  ] },
  { group: '功能', items: [
    { id: 'personalization', label: '个性化', icon: Sparkles },
    { id: 'memory', label: '记忆与进化', icon: Brain },
    { id: 'agent', label: '智能体', icon: Bot },
    { id: 'models', label: '模型', icon: Cpu },
    { id: 'assistant', label: '助理', icon: Headphones },
    { id: 'device', label: '设备连接', icon: MonitorSmartphone },
    { id: 'conversation', label: '对话流', icon: ListTree },
    { id: 'notifications', label: '通知', icon: Bell },
  ] },
  { group: '数据与安全', items: [
    { id: 'data', label: '数据导入', icon: Download },
    { id: 'storage', label: '数据管理', icon: Database },
    { id: 'security', label: '安全与隐私', icon: ShieldCheck },
    { id: 'about', label: '关于', icon: Info },
  ] },
];
const ALL_TABS = TABS.flatMap((t) => t.items);

export function SettingsPage({ initialTab = 'general' }: { initialTab?: string }) {
  const { boot, toast, updateSettings, refreshBootstrap, confirm } = useApp();
  const [tab, setTab] = useState(initialTab);
  const [q, setQ] = useState('');
  const settings = boot?.settings || {};
  useEffect(() => { setTab(initialTab); }, [initialTab]);
  const filteredGroups = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (!k) return TABS;
    return TABS.map((g) => ({ ...g, items: g.items.filter((i) => i.label.toLowerCase().includes(k) || i.id.includes(k)) })).filter((g) => g.items.length);
  }, [q]);
  const patch = async (section: string, value: any) => {
    try { await updateSettings({ [section]: value }); } catch (e: any) { toast(e.message || '保存失败', 'error'); }
  };
  const resetSection = async (section: string) => {
    const ok = await confirm({ title: '恢复默认设置', message: '确定将当前分区的设置恢复为默认值吗？', confirmText: '恢复默认' });
    if (!ok) return;
    try { await api('/api/settings/reset', { method: 'POST', body: { section } }); await refreshBootstrap(); toast('已恢复默认设置', 'success'); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const close = () => { if (window.location.hash.startsWith('#/settings')) { if (history.length > 1) history.back(); else navigate('home'); } };

  return (
    <div className="settings-page">
      <div className="settings-sidebar">
        <div className="settings-search"><Search size={14} /><input placeholder="搜索设置项" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="settings-nav">
          {filteredGroups.map((g) => (
            <div key={g.group} className="settings-group">
              <div className="settings-group-title">{g.group}</div>
              {g.items.map((it) => {
                const Icon = it.icon;
                return <button key={it.id} className={`settings-nav-item ${tab === it.id ? 'active' : ''}`} onClick={() => setTab(it.id)}><Icon size={16} />{it.label}</button>;
              })}
            </div>
          ))}
          {filteredGroups.length === 0 && <div className="muted" style={{ padding: 16, fontSize: 12 }}>没有匹配的设置项</div>}
        </div>
      </div>
      <div className="settings-content">
        <div className="settings-topbar">
          <div className="settings-title">{ALL_TABS.find((t) => t.id === tab)?.label || '设置'}</div>
          <button className="icon-btn" title="关闭设置" onClick={close}><X size={18} /></button>
        </div>
        <div className="settings-scroll">
          {tab === 'general' && <GeneralSettings settings={settings} patch={patch} reset={() => resetSection('general')} />}
          {tab === 'profile' && <ProfileSettings />}
          {tab === 'plan' && <PlanSettings />}
          {tab === 'appearance' && <AppearanceSettings settings={settings} patch={patch} />}
          {tab === 'shortcuts' && <ShortcutsSettings settings={settings} patch={patch} reset={() => resetSection('shortcuts')} />}
          {tab === 'personalization' && <PersonalizationSettings settings={settings} patch={patch} reset={() => resetSection('personalization')} />}
          {tab === 'memory' && <MemorySettings />}
          {tab === 'agent' && <AgentSettings settings={settings} patch={patch} reset={() => resetSection('agent')} />}
          {tab === 'models' && <ModelsSettings />}
          {tab === 'assistant' && <AssistantSettings settings={settings} patch={patch} />}
          {tab === 'device' && <DeviceSettings settings={settings} patch={patch} />}
          {tab === 'conversation' && <ConversationSettings settings={settings} patch={patch} reset={() => resetSection('conversation')} />}
          {tab === 'notifications' && <NotificationsSettings settings={settings} patch={patch} />}
          {tab === 'data' && <DataSettings />}
          {tab === 'storage' && <StorageSettings />}
          {tab === 'security' && <SecuritySettings settings={settings} patch={patch} refresh={refreshBootstrap} />}
          {tab === 'about' && <AboutSettings />}
        </div>
      </div>
    </div>
  );
}

function Row({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <div className="setting-row">
      <div className="setting-row-text"><div className="setting-row-title">{title}</div>{desc && <div className="setting-row-desc">{desc}</div>}</div>
      <div className="setting-row-ctrl">{children}</div>
    </div>
  );
}
function Section({ title, children, onReset }: { title: string; children: React.ReactNode; onReset?: () => void }) {
  return (
    <div className="setting-section">
      <div className="setting-section-head"><span>{title}</span>{onReset && <button className="link-btn" onClick={onReset}><RefreshCw size={12} />恢复默认</button>}</div>
      <div className="setting-card">{children}</div>
    </div>
  );
}

function GeneralSettings({ settings, patch, reset }: any) {
  const s = settings.general || {};
  const set = (k: string, v: any) => patch('general', { ...s, [k]: v });
  return (
    <>
      <Section title="常规" onReset={reset}>
        <Row title="语言" desc="界面显示语言，重启应用后完全生效">
          <select className="select" value={s.language || 'zh-CN'} onChange={(e) => set('language', e.target.value)}>
            <option value="zh-CN">简体中文</option><option value="zh-TW">繁體中文</option><option value="en-US">English</option>
          </select>
        </Row>
        <div className="setting-row column">
          <div className="setting-row-text"><div className="setting-row-title">字体大小</div><div className="setting-row-desc">第 5、6 档仅适用于对话区域。</div></div>
          <div className="font-size-slider">
            <span>小</span>
            <input type="range" min={1} max={6} step={1} value={Number(s.fontSize || 3)} onChange={(e) => set('fontSize', Number(e.target.value))} />
            <span>大</span>
            <span className="font-size-val">{['极小', '小', '默认', '稍大', '大', '特大'][Number(s.fontSize || 3) - 1] || '默认'}</span>
          </div>
        </div>
        <Row title="链接打开方式" desc="设置 OpenBuddy 对话中链接的默认打开策略。">
          <select className="select" value={s.linkOpenMode || 'smart'} onChange={(e) => set('linkOpenMode', e.target.value)}>
            <option value="smart">智能打开</option><option value="builtin">应用内浏览器打开</option><option value="external">系统浏览器打开</option>
          </select>
        </Row>
        <Row title="文件打开方式" desc="设置 OpenBuddy 文件浏览器为本地文件的默认打开方式。">
          <select className="select" value={s.fileOpenMode || 'ask'} onChange={(e) => set('fileOpenMode', e.target.value)}>
            <option value="ask">每次询问</option><option value="builtin">应用内预览</option><option value="external">系统应用打开</option>
          </select>
        </Row>
        <Row title="默认工作区" desc="新任务默认使用的工作目录">
          <div style={{ display: 'flex', gap: 6 }}>
            <input className="input" style={{ width: 280 }} value={s.defaultWorkspace || ''} onChange={(e) => set('defaultWorkspace', e.target.value)} placeholder="~/.openbuddy/workspace" />
          </div>
        </Row>
      </Section>
      <Section title="权限" onReset={reset}>
        <Row title="允许锁屏运行" desc="选择锁屏后的运行方式，保障远程控制与后台 Agent 任务持续执行。">
          <select className="select" value={s.allowLockedRun || 'off'} onChange={(e) => set('allowLockedRun', e.target.value)}><option value="off">关闭</option><option value="keep">保持运行</option></select>
        </Row>
        <Row title="运行时防止系统休眠" desc="在 OpenBuddy 运行任务时，让电脑保持唤醒状态。"><Switch checked={!!s.preventSleep} onChange={(v) => set('preventSleep', v)} /></Row>
        <Row title="开机自动启动" desc="开启后 OpenBuddy 会在你登录电脑后自动启动。"><Switch checked={!!s.autoStart} onChange={async (v) => { set('autoStart', v); try { await api('/api/app/autostart', { method: 'POST', body: { enabled: v } }); } catch {} }} /></Row>
        <Row title="自动安装可信技能" desc="遇到任务需要的能力时，自动安装官方可信技能。"><Switch checked={s.autoInstallSkills !== false} onChange={(v) => set('autoInstallSkills', v)} /></Row>
        <Row title="自动更新技能" desc="自动保持已安装技能为最新版本。"><Switch checked={s.autoUpdateSkills !== false} onChange={(v) => set('autoUpdateSkills', v)} /></Row>
        <Row title="自动更新专家团" desc="自动同步官方专家团的最新配置。"><Switch checked={s.autoUpdateSuites !== false} onChange={(v) => set('autoUpdateSuites', v)} /></Row>
        <Row title="专家推荐" desc="在对话中根据任务需要推荐合适的专家。"><Switch checked={s.expertRecommend !== false} onChange={(v) => set('expertRecommend', v)} /></Row>
      </Section>
      <Section title="网络" onReset={reset}>
        <Row title="网络代理" desc="网络异常时可切换连接方式，修改后立即生效">
          <select className="select" value={s.networkProxy || 'direct'} onChange={(e) => set('networkProxy', e.target.value)}><option value="direct">直接连接</option><option value="system">跟随系统</option><option value="custom">自定义代理</option></select>
        </Row>
        {s.networkProxy === 'custom' && <Row title="代理地址" desc="支持 http:// 或 socks5:// 开头"><input className="input" style={{ width: 280 }} value={s.proxyUrl || ''} onChange={(e) => set('proxyUrl', e.target.value)} placeholder="http://127.0.0.1:7890" /></Row>}
      </Section>
    </>
  );
}

function ProfileSettings() {
  const { boot, refreshBootstrap, toast } = useApp();
  const acct = boot?.account || {};
  const [name, setName] = useState(acct.name || '');
  const [signature, setSignature] = useState(acct.signature || '');
  useEffect(() => { setName(acct.name || ''); setSignature(acct.signature || ''); }, [acct.name, acct.signature]);
  const save = async () => {
    try { await api('/api/account', { method: 'PATCH', body: { name, signature } }); await refreshBootstrap(); toast('个人资料已保存', 'success'); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const pickAvatar = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (!f) return;
    const rd = new FileReader(); rd.onload = async () => { try { await api('/api/account', { method: 'PATCH', body: { avatar: String(rd.result) } }); await refreshBootstrap(); } catch (er: any) { toast(er.message, 'error'); } };
    rd.readAsDataURL(f);
  };
  return (
    <>
      <Section title="个人资料">
        <div className="profile-card">
          <label className="profile-avatar-edit" title="更换头像">
            <Avatar src={acct.avatar} name={name || acct.name} size="xl" />
            <input type="file" accept="image/*" hidden onChange={pickAvatar} />
            <span className="profile-avatar-mask">更换</span>
          </label>
          <div style={{ flex: 1 }}>
            <Field label="昵称"><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></Field>
            <Field label="个性签名"><input className="input" value={signature} onChange={(e) => setSignature(e.target.value)} maxLength={200} placeholder="介绍一下自己" /></Field>
            <button className="btn primary" onClick={save}>保存资料</button>
          </div>
        </div>
        <Row title="我的邀请码" desc="邀请好友注册可获得积分奖励">
          <div style={{ display: 'flex', gap: 6 }}><code className="code-chip">{acct.inviteCode || '—'}</code><button className="btn sm" onClick={() => { navigator.clipboard?.writeText(acct.inviteCode || ''); toast('已复制', 'success'); }}><Copy size={12} />复制</button></div>
        </Row>
        <Row title="账号创建时间" desc=""><span className="muted">{fmtTime(acct.createdAt)}</span></Row>
      </Section>
    </>
  );
}

function PlanSettings() {
  const { boot, refreshBootstrap, toast } = useApp();
  const acct = boot?.account || {};
  const [busy, setBusy] = useState('');
  const plans = [
    { name: '体验版', price: 0, credits: 0, features: ['本地模型对话', '文档 / 表格 / PPT 生成', '本地文件与工作区', '记忆与定时任务'] },
    { name: '专业版', price: 49, credits: 2000, features: ['包含体验版全部功能', '赠送 2000 积分', '高级模型优先体验', '更长上下文'] },
    { name: '团队版', price: 199, credits: 10000, features: ['包含专业版全部功能', '赠送 10000 积分', '多人分享与协作', '优先支持'] },
  ];
  const ledger: any[] = acct.ledger || [];
  const upgrade = async (plan: string) => {
    setBusy(plan);
    try { const r = await api('/api/account/upgrade', { method: 'POST', body: { plan } }); toast(r.simulated ? `已模拟开通${plan}，积分已到账` : `已开通${plan}`, 'success'); await refreshBootstrap(); }
    catch (e: any) { toast(e.message, 'error'); } finally { setBusy(''); }
  };
  const buy = async (amount: number) => {
    setBusy('p' + amount);
    try { await api('/api/account/credits/buy', { method: 'POST', body: { amount } }); toast(`已模拟购买 ${amount} 积分`, 'success'); await refreshBootstrap(); }
    catch (e: any) { toast(e.message, 'error'); } finally { setBusy(''); }
  };
  const claim = async () => {
    try { const r = await api('/api/account/credits/claim', { method: 'POST' }); if (r.ok) { toast(`已领取 ${r.reward} 积分`, 'success'); await refreshBootstrap(); } else toast(r.error || '今日已领取', 'error'); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <>
      <div className="plan-summary card">
        <div><div className="muted">当前套餐</div><div className="plan-summary-main">{acct.plan || '体验版'}</div></div>
        <div><div className="muted">积分余额</div><div className="plan-summary-main">{acct.credits ?? 0}</div></div>
        <button className="btn" onClick={claim}><Zap size={14} />免费领 100 积分</button>
      </div>
      <Section title="订阅套餐">
        <div className="plan-grid">
          {plans.map((p) => (
            <div key={p.name} className={`plan-card ${acct.plan === p.name ? 'active' : ''}`}>
              <div className="plan-name">{p.name}{acct.plan === p.name && <Tag color="green">当前</Tag>}</div>
              <div className="plan-price"><b>¥{p.price}</b>/月</div>
              <div className="plan-list">{p.features.map((f) => <div key={f}><Check size={13} />{f}</div>)}</div>
              <button className={`btn ${acct.plan === p.name ? '' : 'primary'}`} disabled={acct.plan === p.name || busy === p.name} onClick={() => upgrade(p.name)}>{busy === p.name ? '处理中…' : acct.plan === p.name ? '当前套餐' : '升级'}</button>
            </div>
          ))}
        </div>
      </Section>
      <Section title="积分充值">
        <div className="pack-row">{[[100, 10], [500, 50], [1000, 100]].map(([amount, price]) => (
          <button key={amount} className="pack-card" disabled={busy === 'p' + amount} onClick={() => buy(amount)}><b>{amount} 积分</b><span>¥{price}</span></button>
        ))}</div>
      </Section>
      <Section title="积分明细">
        {ledger.length === 0 ? <div className="muted" style={{ padding: 8, fontSize: 13 }}>暂无积分流水</div> : <div className="ledger-list">
          {ledger.slice(0, 50).map((l) => <div key={l.id} className="ledger-row"><span>{l.title}</span><span className="muted">{fmtTime(l.at)}</span><b className={l.amount > 0 ? 'green' : ''}>{l.amount > 0 ? '+' : ''}{l.amount}</b></div>)}
        </div>}
      </Section>
    </>
  );
}

function AppearanceSettings({ settings, patch }: any) {
  const s = settings.appearance || {};
  const set = (k: string, v: any) => patch('appearance', { ...s, [k]: v });
  const skins = [
    { id: 'default', name: '经典白', colors: ['#ffffff', '#f5f6f8', '#1f2937'] },
    { id: 'mint', name: '清新薄荷', colors: ['#f4fbf7', '#e3f6ec', '#17835f'] },
    { id: 'warm', name: '暖阳米', colors: ['#fbf7ef', '#f3ead9', '#94621d'] },
  ];
  return (
    <>
      <Section title="主题">
        <Row title="颜色模式" desc="选择界面明暗风格">
          <div className="seg-control">
            {[['light', '浅色'], ['dark', '深色'], ['system', '跟随系统']].map(([v, l]) => <button key={v} className={s.theme === v ? 'active' : ''} onClick={() => set('theme', v)}>{l}</button>)}
          </div>
        </Row>
        <Row title="主题色" desc="用于按钮、链接和选中态">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {['#0a84ff', '#10a37f', '#8b5cf6', '#f97316', '#e11d48', '#0f172a'].map((c) => (
              <button key={c} className="accent-dot" style={{ background: c, outline: s.accent === c ? `2px solid ${c}` : 'none' }} onClick={() => set('accent', c)} />
            ))}
            <input type="color" value={s.accent || '#0a84ff'} onChange={(e) => set('accent', e.target.value)} />
          </div>
        </Row>
      </Section>
      <Section title="界面皮肤">
        <div className="skin-grid">
          {skins.map((sk) => (
            <button key={sk.id} className={`skin-card ${s.skin === sk.id ? 'active' : ''}`} onClick={() => set('skin', sk.id)}>
              <div className="skin-preview" style={{ background: sk.colors[0] }}><div style={{ background: sk.colors[1], width: '38%', height: '100%', borderRadius: 8 }} /><div style={{ flex: 1 }}><div style={{ width: '70%', height: 10, borderRadius: 5, background: sk.colors[2], opacity: 0.7 }} /><div style={{ width: '45%', height: 8, borderRadius: 4, background: sk.colors[2], opacity: 0.3, marginTop: 8 }} /></div></div>
              <div className="skin-name">{sk.name}{s.skin === sk.id && <Check size={13} />}</div>
            </button>
          ))}
        </div>
      </Section>
    </>
  );
}

const SHORTCUTS = [
  ['search', '全局搜索', '⌘ K'], ['new-task', '新建任务', '⌘ N'], ['settings', '打开设置', '⌘ ,'], ['toggle-sidebar', '折叠/展开侧边栏', '⌘ B'],
  ['send', '发送消息', 'Enter'], ['newline', '输入换行', 'Shift Enter'], ['stop', '停止生成', '⌘ .'], ['close', '关闭弹窗 / 面板', 'Esc'],
];
function ShortcutsSettings({ settings, patch, reset }: any) {
  const overrides = settings.shortcuts || {};
  return (
    <Section title="键盘快捷键" onReset={reset}>
      <div className="shortcut-table">
        {SHORTCUTS.map(([id, label, def]) => (
          <div key={id} className="shortcut-row">
            <span>{label}</span>
            <input className="input shortcut-input" value={overrides[id] ?? def} onChange={(e) => patch('shortcuts', { ...overrides, [id]: e.target.value })} />
          </div>
        ))}
      </div>
    </Section>
  );
}

function PersonalizationSettings({ settings, patch, reset }: any) {
  const s = settings.personalization || {};
  const [local, setLocal] = useState(s);
  useEffect(() => setLocal(s), [JSON.stringify(s)]);
  const save = (k: string, v: any) => { setLocal({ ...local, [k]: v }); patch('personalization', { ...local, [k]: v }); };
  return (
    <>
      <Section title="称呼与风格" onReset={reset}>
        <Row title="你的称呼" desc="OpenBuddy 在对话中如何称呼你"><input className="input" style={{ width: 220 }} value={local.nickname || ''} onChange={(e) => setLocal({ ...local, nickname: e.target.value })} onBlur={() => save('nickname', local.nickname)} placeholder="例如：Allen" /></Row>
        <Row title="助手昵称" desc="给 AI 助手起一个名字"><input className="input" style={{ width: 220 }} value={local.buddyName || ''} onChange={(e) => setLocal({ ...local, buddyName: e.target.value })} onBlur={() => save('buddyName', local.buddyName)} placeholder="Buddy" /></Row>
        <Row title="回答风格" desc="影响回复的语气与详略">
          <select className="select" value={local.replyStyle || 'default'} onChange={(e) => save('replyStyle', e.target.value)}>
            <option value="default">默认</option><option value="concise">简洁高效</option><option value="detailed">详尽严谨</option><option value="warm">亲切温和</option><option value="professional">专业正式</option>
          </select>
        </Row>
        <Row title="首页推荐任务" desc="在首页展示推荐的任务灵感"><Switch checked={local.homeRecommendations !== false} onChange={(v) => save('homeRecommendations', v)} /></Row>
        <Row title="追问推荐" desc="在回答后推荐可以继续追问的问题"><Switch checked={local.followupRecommendations !== false} onChange={(v) => save('followupRecommendations', v)} /></Row>
      </Section>
      <Section title="自定义指令">
        <Field label="AI 指令（每次对话都会生效）" hint="例如：回答时先给结论，再展开说明。"><textarea className="textarea" rows={4} value={local.instructions || ''} onChange={(e) => setLocal({ ...local, instructions: e.target.value })} onBlur={() => save('instructions', local.instructions)} placeholder="告诉 OpenBuddy 你希望它如何回答…" /></Field>
        <Field label="人设（角色设定）"><textarea className="textarea" rows={3} value={local.persona || ''} onChange={(e) => setLocal({ ...local, persona: e.target.value })} onBlur={() => save('persona', local.persona)} placeholder="例如：你是一位严谨的律师助理…" /></Field>
        <Field label="长期记忆补充"><textarea className="textarea" rows={3} value={local.longTermMemory || ''} onChange={(e) => setLocal({ ...local, longTermMemory: e.target.value })} onBlur={() => save('longTermMemory', local.longTermMemory)} placeholder="关于你的长期信息，会在每次对话中提供…" /></Field>
      </Section>
    </>
  );
}

function MemorySettings() {
  const { boot, toast, refreshBootstrap } = useApp();
  const mem = boot?.memory || {};
  const items: any[] = mem.items || [];
  const [editing, setEditing] = useState<any>(null);
  const [text, setText] = useState('');
  const [adding, setAdding] = useState('');
  const add = async () => {
    if (!adding.trim()) return;
    try { await api('/api/memory', { method: 'POST', body: { content: adding.trim(), type: 'manual' } }); setAdding(''); await refreshBootstrap(); toast('已记住', 'success'); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const del = async (id: string) => { try { await api(`/api/memory/${id}`, { method: 'DELETE' }); await refreshBootstrap(); } catch (e: any) { toast(e.message, 'error'); } };
  const save = async () => {
    if (!editing?.id || !text.trim()) return;
    try { await api(`/api/memory/${editing.id}`, { method: 'PATCH', body: { content: text.trim() } }); setEditing(null); await refreshBootstrap(); toast('已更新', 'success'); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const cleanup = async () => {
    try { const r = await api('/api/memory/cleanup', { method: 'POST', body: {} }); await refreshBootstrap(); toast(`已清理 ${r.removed ?? 0} 条记忆`, 'success'); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <>
      <Section title="记忆与进化">
        <Row title="自动记忆" desc="在对话中自动记住你的偏好、习惯和重要信息"><Switch checked={mem.autoMemory !== false} onChange={async (v) => { try { await api('/api/memory', { method: 'PATCH', body: { autoMemory: v } }); await refreshBootstrap(); } catch {} }} /></Row>
        <Row title="记忆容量" desc={`${items.length} / ${mem.limit || 100} 条 · 生成水平：已启用`}>
          <button className="btn sm" onClick={cleanup}><RefreshCw size={12} />清理过期</button>
        </Row>
        <div className="memory-add-row">
          <input className="input" placeholder="输入要 OpenBuddy 记住的内容，例如：我更喜欢简洁的回答" value={adding} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} />
          <button className="btn primary" disabled={!adding.trim()} onClick={add}><Plus size={14} />添加记忆</button>
        </div>
      </Section>
      <Section title={`记忆列表（${items.length}）`}>
        {items.length === 0 ? <EmptyState icon={<Brain size={22} />} title="还没有记忆" hint="在对话中告诉 OpenBuddy 你的偏好，或者在上方手动添加一条记忆" /> : (
          <div className="memory-list">
            {items.map((m) => (
              <div key={m.id} className="memory-item">
                <div style={{ flex: 1 }}>{m.content}<div className="muted" style={{ fontSize: 11, marginTop: 4 }}>{m.type === 'auto' ? '自动记忆' : '手动记忆'} · {fmtTime(m.createdAt)}</div></div>
                <button className="icon-btn sm" onClick={() => { setEditing(m); setText(m.content); }}><Wrench size={13} /></button>
                <button className="icon-btn sm" onClick={() => del(m.id)}><Trash2 size={13} /></button>
              </div>
            ))}
          </div>
        )}
      </Section>
      {editing && <Modal title="编辑记忆" onClose={() => setEditing(null)} footer={<><button className="btn" onClick={() => setEditing(null)}>取消</button><button className="btn primary" onClick={save}>保存</button></>}>
        <textarea className="textarea" rows={4} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
      </Modal>}
    </>
  );
}

function AgentSettings({ settings, patch, reset }: any) {
  const s = settings.agent || {};
  const set = (k: string, v: any) => patch('agent', { ...s, [k]: v });
  return (
    <>
      <Section title="智能体能力" onReset={reset}>
        <Row title="多智能体协作" desc="复杂任务自动拆解给多个专家智能体协同完成"><Switch checked={!!s.multiAgentTeam} onChange={(v) => set('multiAgentTeam', v)} /></Row>
        <Row title="省电模式" desc="任务空闲时降低本地模型资源占用"><Switch checked={!!s.economyMode} onChange={(v) => set('economyMode', v)} /></Row>
        <Row title="全应用搜索" desc="允许智能体搜索已连接的本地应用数据"><Switch checked={!!s.allAppSearch} onChange={(v) => set('allAppSearch', v)} /></Row>
      </Section>
      <Section title="电脑操控（Computer Use）">
        <Row title="安装状态" desc={s.computerUseInstalled ? '组件已安装，可操控浏览器与本地应用完成复杂操作' : '尚未安装电脑操控组件'}>
          <div style={{ display: 'flex', gap: 8 }}>
            {s.computerUseInstalled && <Switch checked={!!s.computerUseEnabled} onChange={(v) => set('computerUseEnabled', v)} />}
            <button className="btn sm" onClick={() => set('computerUseInstalled', !s.computerUseInstalled)}>{s.computerUseInstalled ? '卸载组件' : '安装组件'}</button>
          </div>
        </Row>
        <Row title="不操控的应用" desc="每行一个应用名称，智能体将跳过这些应用">
          <textarea className="textarea" rows={3} style={{ width: 300 }} placeholder="例如：微信" value={(s.blockedApps || []).join('\n')} onChange={(e) => set('blockedApps', e.target.value.split('\n').map((x) => x.trim()).filter(Boolean))} />
        </Row>
      </Section>
      <Section title="浏览器使用">
        <Row title="浏览器使用组件" desc={s.browserUseInstalled ? '已安装，智能体可以自动操控浏览器完成任务' : '未安装，智能体无法操控浏览器'}>
          <button className="btn sm" onClick={() => set('browserUseInstalled', !s.browserUseInstalled)}>{s.browserUseInstalled ? '卸载' : '安装'}</button>
        </Row>
        <Row title="浏览器扩展" desc={s.browserExtensionInstalled ? '已安装扩展，可配合正在使用的浏览器' : '未检测到浏览器扩展'}>
          <button className="btn sm" onClick={() => set('browserExtensionInstalled', !s.browserExtensionInstalled)}>{s.browserExtensionInstalled ? '移除扩展' : '安装扩展'}</button>
        </Row>
      </Section>
    </>
  );
}

const MASK = '••••••••';
function ModelsSettings() {
  const { boot, refreshBootstrap, toast, confirm } = useApp();
  const [models, setModels] = useState<any>(boot?.models || {});
  const [showKey, setShowKey] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<any>(null);
  const [newForm, setNewForm] = useState<any>(null);
  const [testing, setTesting] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => { api('/api/models').then((r) => setModels(r.models || r)).catch(() => {}); }, []);
  // 模型密钥永远不回显；空串或掩码表示沿用后端已保存的密钥
  const saveModels = async (next: any) => {
    setSaving(true);
    try { const r = await api('/api/models', { method: 'PATCH', body: next }); setModels(r.models || next); await refreshBootstrap(); toast('模型配置已保存', 'success'); }
    catch (e: any) { toast(e.message || '保存失败', 'error'); } finally { setSaving(false); }
  };
  const list: any[] = models.list || [];
  const presets: any[] = models.presets || [];
  const tier = models.tier || 'balanced';
  const selectModel = (id: string) => saveModels({ ...models, selected: id });
  const addModel = async (form: any) => {
    const preset = presets.find((p) => p.id === form.preset);
    const id = `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const item = { id, name: form.name || preset?.label || '自定义模型', provider: form.preset || 'custom', providerLabel: preset?.label || '自定义', baseUrl: form.baseUrl || preset?.baseUrl || '', apiKey: form.apiKey || '', model: form.model || preset?.model || '', capabilities: { tools: true, vision: !!form.vision, reasoning: !!form.reasoning }, customProtocol: false, tag: form.tag || '', tagType: form.tagType || '', multiplier: Number(form.multiplier || 0), builtin: false, contextOptions: ['auto', 'medium', 'long'], thinkingLevels: ['off'], host: form.host || 'remote' };
    await saveModels({ ...models, list: [...list, item] });
    setNewForm(null);
  };
  const test = async (m: any) => {
    setTesting(m.id);
    try { const r = await api('/api/models/test', { method: 'POST', body: { model: m } }); toast(r.message || '连接成功', 'success'); }
    catch (e: any) { toast(e.message || '连接失败', 'error'); } finally { setTesting(''); }
  };
  const remove = async (id: string) => {
    const ok = await confirm({ title: '删除模型', message: '确定删除这个自定义模型吗？', danger: true, confirmText: '删除' });
    if (!ok) return;
    const next = { ...models, list: list.filter((m) => m.id !== id) };
    if (next.selected === id) next.selected = next.list[0]?.id || '';
    await saveModels(next);
  };
  return (
    <>
      <Section title="模型档位">
        <div className="tier-grid">
          {[{ id: 'fast', name: '快速', desc: '响应更快，适合简单对话', mul: '0.15x' }, { id: 'balanced', name: '均衡', desc: '速度与质量平衡', mul: '0.50x' }, { id: 'ultimate', name: '极致', desc: '最强能力，适合复杂任务', mul: '1.00x' }].map((t) => (
            <button key={t.id} className={`tier-card ${tier === t.id ? 'active' : ''}`} onClick={() => saveModels({ ...models, tier: t.id })}>
              <div className="tier-name">{t.name}<span>{t.mul}</span></div><div className="tier-desc">{t.desc}</div>
            </button>
          ))}
        </div>
      </Section>
      <Section title={`已配置模型（${list.length}）`}>
        <div className="model-list">
          {list.map((m) => (
            <div key={m.id} className={`model-row ${models.selected === m.id ? 'active' : ''}`}>
              <button className="model-radio" onClick={() => selectModel(m.id)}>{models.selected === m.id && <Check size={12} />}</button>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="model-row-name">{m.name}{m.builtin && <Tag color="gray">内置</Tag>}{m.tag && <Tag color={m.tagType === 'free' ? 'green' : 'blue'}>{m.tag}</Tag>}</div>
                <div className="model-row-meta">{m.providerLabel || m.provider} · {m.model || '未设置模型名'}{m.baseUrl ? ` · ${m.baseUrl}` : ''} · 倍率 {m.multiplier}x</div>
              </div>
              <button className="btn sm" disabled={testing === m.id} onClick={() => test(m)}>{testing === m.id ? <><RefreshCw size={12} className="spin" />测试中</> : '测试连接'}</button>
              {!m.builtin && <>
                <button className="icon-btn sm" title="编辑" onClick={() => setEditing({ ...m, apiKey: '' })}><Wrench size={13} /></button>
                <button className="icon-btn sm" title="删除" onClick={() => remove(m.id)}><Trash2 size={13} /></button>
              </>}
            </div>
          ))}
        </div>
        <button className="btn" style={{ marginTop: 10 }} onClick={() => setNewForm({ preset: presets[0]?.id || 'custom', name: '', baseUrl: '', model: '', apiKey: '', vision: false, reasoning: false, multiplier: 0, host: 'remote' })}><Plus size={14} />添加自定义模型</button>
        <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>所有模型请求由本机直接发往你填写的接口地址。API Key 仅保存在本机数据目录，界面上不会回显。</div>
      </Section>
      {(newForm || editing) && <ModelForm form={editing || newForm} setForm={editing ? setEditing : setNewForm} presets={presets} isNew={!editing} onClose={() => { setNewForm(null); setEditing(null); }} onSave={async (form: any) => {
        if (editing) await saveModels({ ...models, list: list.map((m) => m.id === editing.id ? { ...m, ...form, id: m.id, apiKey: form.apiKey || m.apiKey || '' } : m) });
        else await addModel(form);
        setEditing(null); setNewForm(null);
      }} saving={saving} />}
    </>
  );
}

function ModelForm({ form, setForm, presets, isNew, onClose, onSave, saving }: any) {
  const [show, setShow] = useState(false);
  const f = form;
  const set = (k: string, v: any) => setForm({ ...f, [k]: v });
  return (
    <Modal title={isNew ? '添加自定义模型' : '编辑模型'} onClose={onClose} size="md"
      footer={<><button className="btn" onClick={onClose}>取消</button><button className="btn primary" disabled={saving || (!f.name && !f.model)} onClick={() => onSave(f)}>{saving ? '保存中…' : '保存'}</button></>}>
      {isNew && <Field label="服务商预设"><select className="select" value={f.preset} onChange={(e) => { const p = presets.find((x) => x.id === e.target.value); setForm({ ...f, preset: e.target.value, name: p?.label || '', baseUrl: p?.baseUrl || '', model: p?.model || '' }); }}>
        {presets.map((p: any) => <option key={p.id} value={p.id}>{p.label}</option>)}
      </select></Field>}
      <Field label="显示名称"><input className="input" value={f.name || ''} onChange={(e) => set('name', e.target.value)} placeholder="例如：我的 GPT-4o" /></Field>
      <Field label="接口地址（Base URL）"><input className="input" value={f.baseUrl || ''} onChange={(e) => set('baseUrl', e.target.value)} placeholder="https://api.openai.com/v1" /></Field>
      <Field label="模型名称"><input className="input" value={f.model || ''} onChange={(e) => set('model', e.target.value)} placeholder="gpt-4o-mini" /></Field>
      <Field label="API Key" hint={isNew ? '仅保存在本机，不会上传到 OpenBuddy 服务器' : '留空则保持原有密钥不变'}>
        <div style={{ display: 'flex', gap: 6 }}>
          <input className="input" type={show ? 'text' : 'password'} value={f.apiKey || ''} onChange={(e) => set('apiKey', e.target.value)} placeholder="sk-…" autoComplete="off" />
          <button type="button" className="icon-btn" onClick={() => setShow(!show)}>{show ? <EyeOff size={15} /> : <Eye size={15} />}</button>
        </div>
      </Field>
      <div className="form-row">
        <Field label="积分倍率"><input className="input" type="number" step="0.01" value={f.multiplier ?? 0} onChange={(e) => set('multiplier', Number(e.target.value))} /></Field>
        <Field label="能力标签"><input className="input" value={f.tag || ''} onChange={(e) => set('tag', e.target.value)} placeholder="自定义 / 免费" /></Field>
      </div>
      <div style={{ display: 'flex', gap: 20, marginTop: 8 }}>
        <Checkbox label="支持工具调用" checked={f.capabilities?.tools !== false} onChange={(v) => set('capabilities', { ...(f.capabilities || {}), tools: v })} />
        <Checkbox label="支持视觉（图片）" checked={!!f.capabilities?.vision} onChange={(v) => set('capabilities', { ...(f.capabilities || {}), vision: v })} />
        <Checkbox label="支持深度思考" checked={!!f.capabilities?.reasoning} onChange={(v) => set('capabilities', { ...(f.capabilities || {}), reasoning: v })} />
      </div>
    </Modal>
  );
}

function AssistantSettings({ settings, patch }: any) {
  const s = settings.assistant || {};
  const set = (k: string, v: any) => patch('assistant', { ...s, [k]: v });
  return (
    <>
      <Section title="助理">
        <Row title="远程助理" desc="开启后可以通过手机和远程设备控制此电脑上的 OpenBuddy"><Switch checked={!!s.remoteEnabled} onChange={(v) => set('remoteEnabled', v)} /></Row>
        <Row title="自动重置上下文" desc="长时间未对话后自动开启新上下文，避免历史消息影响回答"><Switch checked={s.autoResetContext !== false} onChange={(v) => set('autoResetContext', v)} /></Row>
        <Row title="自动截断上下文" desc="超过指定时长后自动截断较早的上下文">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><input className="input" style={{ width: 80 }} type="number" min={1} max={720} value={s.autoTruncateHours || 24} onChange={(e) => set('autoTruncateHours', Number(e.target.value))} /><span className="muted">小时</span></div>
        </Row>
      </Section>
      <div className="setting-tip"><Info size={14} />远程助理与设备连接依赖本机 OpenBuddy 服务开启，局域网内可通过设备连接访问。</div>
    </>
  );
}

function DeviceSettings({ settings, patch }: any) {
  const { boot } = useApp();
  const s = settings.device || {};
  const devices: any[] = boot?.account?.devices || [];
  return (
    <>
      <Section title="设备连接">
        <Row title="允许移动设备连接" desc="允许同一账号下的手机 / 平板连接这台电脑上的 OpenBuddy"><Switch checked={s.allowMobileConnect !== false} onChange={(v) => patch('device', { ...s, allowMobileConnect: v })} /></Row>
        <Row title="当前设备" desc="正在运行 OpenBuddy 的电脑"><Tag color="green">本机在线</Tag></Row>
      </Section>
      <Section title={`已连接设备（${devices.length}）`}>
        {devices.length === 0 ? <div className="muted" style={{ padding: 8, fontSize: 13 }}>暂无其他已连接设备</div> : devices.map((d, i) => (
          <Row key={i} title={d.name || '未知设备'} desc={`${d.platform || ''} · 最近连接 ${fmtTime(d.lastSeen)}`}><Tag color="green">在线</Tag></Row>
        ))}
      </Section>
    </>
  );
}

function ConversationSettings({ settings, patch, reset }: any) {
  const s = settings.conversation || {};
  const set = (k: string, v: any) => patch('conversation', { ...s, [k]: v });
  return (
    <Section title="对话流" onReset={reset}>
      <Row title="欢迎语" desc="在对话开始时展示 OpenBuddy 的欢迎问候"><Switch checked={s.welcomeGreeting !== false} onChange={(v) => set('welcomeGreeting', v)} /></Row>
      <Row title="显示文件修改过程" desc="展示对文件的读取、编辑和变更详情"><Switch checked={s.showFileEditProcess !== false} onChange={(v) => set('showFileEditProcess', v)} /></Row>
      <Row title="消息排队方式" desc="任务运行中发送新消息时的处理方式">
        <select className="select" value={s.queueMode || 'queue'} onChange={(e) => set('queueMode', e.target.value)}><option value="queue">排队等待（消息队列）</option><option value="immediate">立即发送（抢占执行）</option></select>
      </Row>
      <Row title="工具调用展示" desc="回答中工具调用过程的展示详尽程度">
        <select className="select" value={s.toolDisplay || 'concise'} onChange={(e) => set('toolDisplay', e.target.value)}><option value="concise">简洁</option><option value="detailed">详细</option></select>
      </Row>
    </Section>
  );
}

function NotificationsSettings({ settings, patch }: any) {
  const s = settings.notifications || {};
  const set = (k: string, v: any) => patch('notifications', { ...s, [k]: v });
  return (
    <Section title="通知">
      <Row title="桌面通知" desc="任务完成、定时任务结果或需要确认时发送系统通知">
        <Switch checked={s.desktopNotify !== false} onChange={async (v) => {
          set('desktopNotify', v);
          if (v && 'Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch {} }
        }} />
      </Row>
      <Row title="提示音" desc="收到通知时播放提示音">
        <select className="select" value={s.sound || 'none'} onChange={(e) => set('sound', e.target.value)}><option value="none">无</option><option value="soft">轻音</option><option value="chime">清脆</option></select>
      </Row>
      <Row title="定时任务结果通知" desc="定时任务产出结果时提醒我"><Switch checked={s.scheduleArtifactNotify !== false} onChange={(v) => set('scheduleArtifactNotify', v)} /></Row>
    </Section>
  );
}

function DataSettings() {
  const { toast, refreshBootstrap, confirm } = useApp();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState<any>(null);
  const exportAll = async () => {
    setBusy('export');
    try {
      const r = await api('/api/data/export', { method: 'POST' });
      setResult(r);
      const a = document.createElement('a'); a.href = r.downloadUrl; a.download = r.name; document.body.appendChild(a); a.click(); a.remove();
      toast('已导出全部数据', 'success');
    } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(''); }
  };
  const importFile = async (f: File) => {
    const ok = await confirm({ title: '导入数据', message: `将导入「${f.name}」中的任务、专家、资料等数据（不会覆盖已有内容），确定继续吗？`, confirmText: '导入' });
    if (!ok) return;
    setBusy('import');
    try {
      const fd = new FormData(); fd.append('file', f);
      const r = await api('/api/data/import', { method: 'POST', formData: fd });
      toast(r.message || `导入完成，新增 ${r.importedTasks ?? 0} 个任务`, 'success');
      await refreshBootstrap();
    } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(''); }
  };
  return (
    <>
      <Section title="数据导入">
        <Row title="导出全部数据" desc="将设置、任务、专家、技能、资料库、记忆等打包为 JSON 备份文件">
          <button className="btn primary" disabled={busy === 'export'} onClick={exportAll}><FileDown size={14} />{busy === 'export' ? '正在导出…' : '导出数据备份'}</button>
        </Row>
        <Row title="导入数据备份" desc="从 OpenBuddy 导出的 JSON 备份文件恢复数据，重复项会自动跳过">
          <button className="btn" disabled={busy === 'import'} onClick={() => fileRef.current?.click()}><FileUp size={14} />{busy === 'import' ? '正在导入…' : '选择备份文件'}</button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ''; }} />
        </Row>
        {result && <div className="setting-tip"><Check size={14} />最近一次导出：{result.name}（{fmtBytes(result.size)}）<button className="link-btn" onClick={() => api('/api/files/reveal', { method: 'POST', body: { path: result.path, mode: 'file' } }).catch(() => {})}>在文件夹中显示</button></div>}
      </Section>
      <Section title="说明">
        <div className="muted" style={{ fontSize: 13, lineHeight: 1.8 }}>· 导出不包含模型 API Key，避免密钥随文件外泄。<br />· 导入只会合并新增的数据，不会删除本机现有数据。<br />· 备份文件格式为 OpenBuddy 专用 JSON，请妥善保管。</div>
      </Section>
    </>
  );
}

function StorageSettings() {
  const { toast, refreshBootstrap, confirm } = useApp();
  const [info, setInfo] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const load = async () => {
    setLoading(true);
    try { const r = await api('/api/data/storage'); setInfo(r); } catch (e: any) { toast(e.message, 'error'); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  const cleanup = async (target: string, label: string, desc: string) => {
    const ok = await confirm({ title: `清理${label}`, message: `${desc}，操作不可恢复，确定继续吗？`, danger: true, confirmText: '清理' });
    if (!ok) return;
    try { await api('/api/data/cleanup', { method: 'POST', body: { targets: [target] } }); toast(`已清理${label}`, 'success'); await load(); await refreshBootstrap(); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <>
      <Section title="存储概览">
        <Row title="数据目录" desc={info?.dataHome || '加载中…'}><button className="btn sm" onClick={load}><RefreshCw size={12} className={loading ? 'spin' : ''} />刷新</button></Row>
        <Row title="默认工作区" desc={info?.workspace || '—'}><span className="muted">{fmtBytes(info?.workspaceUsage || 0)}</span></Row>
        <Row title="会话记录" desc={`${info?.tasks?.count ?? 0} 个任务`}><span className="muted">{fmtBytes(info?.tasks?.bytes || 0)}</span></Row>
        <Row title="资料库文件" desc={`${info?.library ?? 0} 个资料`}><span className="muted">{fmtBytes(info?.libraryFiles || 0)}</span></Row>
        <Row title="文件备份" desc={`${info?.backups?.count ?? 0} 份备份`}><span className="muted">{fmtBytes(info?.backups?.bytes || 0)}</span></Row>
        <Row title="回收站" desc="已删除但尚未彻底清理的文件"><span className="muted">{fmtBytes(info?.trash || 0)}</span></Row>
        <Row title="分享记录" desc="已生成的任务分享"><span className="muted">{info?.shares ?? 0} 条</span></Row>
      </Section>
      <Section title="数据清理">
        <Row title="清理文件备份" desc="删除历史文件修改备份和差异内容，释放磁盘空间"><button className="btn sm" onClick={() => cleanup('backups', '文件备份', '将删除全部历史文件备份和变更差异')}>清理</button></Row>
        <Row title="清空回收站" desc="彻底删除回收站中的文件"><button className="btn sm" onClick={() => cleanup('trash', '回收站', '将彻底删除回收站内的全部文件')}>清空</button></Row>
        <Row title="清理分享记录" desc="删除已生成的全部任务分享链接"><button className="btn sm" onClick={() => cleanup('shares', '分享记录', '将删除全部已生成的分享，原有链接将失效')}>清理</button></Row>
        <Row title="清空全部会话" desc="删除所有任务及其消息记录"><button className="btn sm danger" onClick={() => cleanup('tasks', '全部会话', '将删除所有任务及消息记录，且无法恢复')}>清空</button></Row>
        <Row title="清理意见反馈" desc="删除本机保存的反馈记录"><button className="btn sm" onClick={() => cleanup('feedback', '意见反馈', '将删除本机保存的全部反馈记录')}>清理</button></Row>
      </Section>
    </>
  );
}

function SecuritySettings({ settings, patch, refresh }: any) {
  const { toast } = useApp();
  const s = settings.security || {};
  const set = (k: string, v: any) => patch('security', { ...s, [k]: v });
  const tools: [string, string][] = [['read_file', '读取文件'], ['write_file', '写入文件'], ['edit_file', '编辑文件'], ['list_directory', '浏览目录'], ['search_files', '搜索文件'], ['run_command', '运行命令'], ['delete_path', '删除文件'], ['fetch_url', '访问网页'], ['web_search', '联网搜索'], ['create_document', '生成文档'], ['browser_open', '打开浏览器'], ['save_to_library', '保存到资料库'], ['spawn_agent', '派生智能体']];
  return (
    <>
      <Section title="沙箱与权限">
        <Row title="安全沙箱" desc="所有操作在安全沙箱约束内进行，超出范围会请求你的允许"><Switch checked={s.sandboxEnabled !== false} onChange={(v) => set('sandboxEnabled', v)} /></Row>
        <Row title="完全访问" desc="允许智能体直接读写本机文件与执行命令（高风险）"><Switch checked={!!s.fullAccess} onChange={async (v) => {
          if (v) { const ok = await window.confirm?.('完全访问会允许智能体不受限制地读写文件和执行命令，确定开启吗？') ?? true; if (!ok) return; }
          set('fullAccess', v);
        }} /></Row>
        <Row title="删除保护" desc="删除文件前先备份并请求确认"><Switch checked={s.deleteProtect !== false} onChange={(v) => set('deleteProtect', v)} /></Row>
        <Row title="批量删除阈值" desc="单次删除超过此数量时强制确认"><input className="input" style={{ width: 90 }} type="number" value={s.bulkDeleteThreshold ?? 50} onChange={(e) => set('bulkDeleteThreshold', Number(e.target.value))} /></Row>
      </Section>
      <Section title="工具权限">
        {tools.map(([id, label]) => (
          <Row key={id} title={label} desc=""><Switch checked={s.tools?.[id] !== false} onChange={(v) => set('tools', { ...(s.tools || {}), [id]: v })} /></Row>
        ))}
        <Row title="MCP 连接" desc="允许使用内容：MCP 协议连接外部工具"><Switch checked={s.mcpEnabled !== false} onChange={(v) => set('mcpEnabled', v)} /></Row>
      </Section>
      <Section title="AI 安全">
        <Row title="模型安全审查" desc="重要操作前由模型再次评估安全风险"><Switch checked={!!s.aiSecurity?.modelReview} onChange={(v) => set('aiSecurity', { ...(s.aiSecurity || {}), modelReview: v })} /></Row>
        <Row title="提示注入防护" desc="检测并拦截网页、文件中的恶意指令注入"><Switch checked={s.aiSecurity?.injectionGuard !== false} onChange={(v) => set('aiSecurity', { ...(s.aiSecurity || {}), injectionGuard: v })} /></Row>
        <Row title="智能审批" desc="根据风险等级自动处理低风险审批">
          <select className="select" value={s.aiSecurity?.smartApproval || 'off'} onChange={(e) => set('aiSecurity', { ...(s.aiSecurity || {}), smartApproval: e.target.value })}><option value="off">关闭</option><option value="warn">仅提醒</option><option value="auto">自动审批低风险</option></select>
        </Row>
      </Section>
      <Section title="敏感信息保护">
        <Row title="敏感信息检测" desc="在输入、文件读取和命令执行中识别密钥、密码等敏感内容"><Switch checked={s.data?.sensitiveProtect !== false} onChange={(v) => set('data', { ...(s.data || {}), sensitiveProtect: v })} /></Row>
        <div className="rule-list">
          {(s.sensitive?.rules || []).map((r: any) => (
            <div key={r.id} className="rule-row"><div style={{ flex: 1 }}><div>{r.name}<span className="muted" style={{ marginLeft: 8, fontSize: 12 }}>{r.source}</span></div><code className="rule-pattern">{r.pattern}</code></div><Tag color={r.status === 'enabled' ? 'green' : 'gray'}>{r.status === 'enabled' ? '已启用' : '已停用'}</Tag></div>
          ))}
        </div>
        <Row title="白名单前缀" desc="以逗号分隔。匹配这些前缀的变量名不计为敏感信息"><input className="input" style={{ width: 300 }} value={(s.sensitive?.whitelist || []).join(', ')} onChange={(e) => set('sensitive', { ...(s.sensitive || {}), whitelist: e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean) })} /></Row>
      </Section>
      <Section title="审计日志（最近 20 条）">
        {(s.auditLog || []).length === 0 ? <div className="muted" style={{ padding: 8, fontSize: 13 }}>暂无安全审计记录</div> : (
          <div className="ledger-list">{(s.auditLog || []).slice(-20).reverse().map((a: any) => <div key={a.id} className="ledger-row"><span>{a.category} · {a.action}</span><span className="muted">{fmtTime(a.at)}</span><Tag color={a.result === '成功' ? 'green' : 'red'}>{a.result}</Tag></div>)}</div>
        )}
      </Section>
      <div className="setting-tip"><AlertTriangle size={14} />关闭安全沙箱或开启完全访问后，智能体将可以直接修改和删除重要文件，请谨慎操作。</div>
    </>
  );
}

function AboutSettings() {
  const { boot, toast } = useApp();
  const [checking, setChecking] = useState(false);
  const [update, setUpdate] = useState<any>(null);
  const [agreements, setAgreements] = useState<any[] | null>(null);
  const check = async () => {
    setChecking(true);
    try { const r = await api('/api/update/check'); setUpdate(r); toast(r.hasUpdate ? `发现新版本 ${r.version || ''}` : (r.message || '当前已是最新版本'), 'success'); } catch (e: any) { toast(e.message, 'error'); } finally { setChecking(false); }
  };
  const viewAgreements = async () => {
    try { const r = await api('/api/agreements'); setAgreements(r.agreements || []); } catch (e: any) { toast(e.message, 'error'); }
  };
  return (
    <>
      <Section title="关于 OpenBuddy">
        <Row title="OpenBuddy" desc={`版本 ${boot?.version || '1.0.0'} · 本地运行的 AI 工作台`}>
          <button className="btn" disabled={checking} onClick={check}><RefreshCw size={14} className={checking ? 'spin' : ''} />检查更新</button>
        </Row>
        {update && <div className="setting-tip"><Info size={14} />{update.hasUpdate ? `发现新版本 ${update.version || update.latest || ''}` : (update.message || '当前已是最新版本')}</div>}
        <Row title="开源许可" desc="本项目基于 MIT 许可开源"><span className="muted">MIT</span></Row>
        <Row title="用户协议与隐私政策" desc=""><button className="btn sm" onClick={viewAgreements}>查看协议</button></Row>
      </Section>
      {agreements && (
        <Modal title="用户协议与隐私政策" onClose={() => setAgreements(null)} width={680} footer={<button className="btn primary" onClick={() => setAgreements(null)}>我已阅读</button>}>
          <div className="agreement-tabs">
            {agreements.map((a: any) => (
              <div key={a.id} className="agreement-block">
                <div className="agreement-title">{a.title}<span className="muted" style={{ fontWeight: 400, fontSize: 12 }}>更新于 {a.updatedAt}</span></div>
                <pre className="doc-raw">{a.content}</pre>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
