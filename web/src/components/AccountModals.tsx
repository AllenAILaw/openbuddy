import React, { useEffect, useMemo, useState } from 'react';
import { Gift, Coins, Crown, Check, Loader2, Copy, UserPlus, Sparkles, RefreshCw, Trash2, Pencil, Plus, CheckCircle2, Database, MessageSquare, Palette, ExternalLink } from 'lucide-react';
import { api, fmtTime } from '../lib/api';
import { useApp } from '../lib/state';
import { Modal, Switch, Avatar } from './ui';
import { makeQr } from '../lib/qr';

export function PlanModal({ initialTab = 'plans', onClose }: { initialTab?: 'plans' | 'credits'; onClose: () => void }) {
  const { boot, toast } = useApp();
  const account = boot?.account || {};
  const [tab, setTab] = useState<'plans' | 'credits'>(initialTab);
  const [busy, setBusy] = useState('');
  const plans = [
    { name: '体验版', price: 0, credits: 0, desc: '本地体验，基础功能全部可用', features: ['本地模型对话', '文档 / 表格 / PPT 生成', '本地文件与工作区', '记忆与定时任务'] },
    { name: '专业版', price: 49, credits: 2000, desc: '适合高频个人用户', features: ['包含体验版全部功能', '赠送 2000 积分', '高级模型优先体验', '更长上下文'] },
    { name: '团队版', price: 199, credits: 10000, desc: '适合团队与专业服务者', features: ['包含专业版全部功能', '赠送 10000 积分', '多人分享与协作', '优先支持'] },
  ];
  const packs = [
    { amount: 100, price: 10 }, { amount: 500, price: 50 }, { amount: 1000, price: 100 },
  ];
  const upgrade = async (plan: string) => {
    setBusy(plan);
    try {
      const res = await api('/api/account/upgrade', { method: 'POST', body: { plan } });
      toast(res.simulated ? `已模拟开通${plan}${plan !== '体验版' ? '，积分已到账' : ''}` : `已开通${plan}`, 'success');
      onClose();
    } catch (e: any) { toast(e.message || '操作失败', 'error'); } finally { setBusy(''); }
  };
  const buy = async (amount: number) => {
    setBusy(`p${amount}`);
    try {
      await api('/api/account/credits/buy', { method: 'POST', body: { amount } });
      toast(`已模拟购买 ${amount} 积分`, 'success');
      onClose();
    } catch (e: any) { toast(e.message || '购买失败', 'error'); } finally { setBusy(''); }
  };
  return (
    <Modal title="套餐与积分" size="lg" onClose={onClose}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        <div className="login-tabs" style={{ margin: 0, flex: 1, maxWidth: 280 }}>
          <button className={tab === 'plans' ? 'active' : ''} onClick={() => setTab('plans')}>套餐升级</button>
          <button className={tab === 'credits' ? 'active' : ''} onClick={() => setTab('credits')}>购买积分</button>
        </div>
        <div style={{ marginLeft: 'auto', fontSize: 12.5, color: 'var(--muted)' }}>当前：{account.plan || '体验版'} · 积分 <b style={{ color: 'var(--green)' }}>{account.credits ?? 0}</b></div>
      </div>
      {tab === 'plans' ? (
        <div className="card-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          {plans.map((p) => (
            <div key={p.name} className="model-card" style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Crown size={17} style={{ color: p.name === '团队版' ? 'var(--orange)' : p.name === '专业版' ? 'var(--purple)' : 'var(--muted)' }} />
                <div className="model-card-name" style={{ fontSize: 15 }}>{p.name}</div>
                {account.plan === p.name && <span className="tag green">当前套餐</span>}
              </div>
              <div style={{ fontSize: 24, fontWeight: 700 }}>{p.price ? `¥${p.price}` : '免费'}<span style={{ fontSize: 12, fontWeight: 400, color: 'var(--muted)' }}>{p.price ? ' / 月' : ''}</span></div>
              <div style={{ fontSize: 12, color: 'var(--muted)', minHeight: 34 }}>{p.desc}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, flex: 1 }}>
                {p.features.map((f) => <div key={f} style={{ fontSize: 12, display: 'flex', gap: 5, alignItems: 'flex-start' }}><Check size={13} style={{ color: 'var(--green)', marginTop: 3, flex: 'none' }} />{f}</div>)}
              </div>
              <button className={`btn ${p.name === account.plan ? '' : 'primary'} block`} disabled={p.name === account.plan || busy === p.name} onClick={() => upgrade(p.name)}>
                {busy === p.name ? '处理中…' : p.name === account.plan ? '当前套餐' : p.price ? '升级套餐' : '切换套餐'}
              </button>
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="card-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            {packs.map((p) => (
              <div key={p.amount} className="model-card" style={{ margin: 0, textAlign: 'center', padding: '18px 12px' }}>
                <Coins size={22} style={{ color: 'var(--orange)', marginBottom: 4 }} />
                <div style={{ fontSize: 22, fontWeight: 700 }}>{p.amount} <span style={{ fontSize: 12, fontWeight: 400 }}>积分</span></div>
                <div style={{ fontSize: 13, color: 'var(--muted)', margin: '4px 0 12px' }}>¥{p.price}</div>
                <button className="btn primary block" disabled={busy === `p${p.amount}`} onClick={() => buy(p.amount)}>{busy === `p${p.amount}` ? '处理中…' : '立即购买'}</button>
              </div>
            ))}
          </div>
          <div className="field-hint" style={{ marginTop: 10 }}>当前为本地演示环境，套餐升级与积分购买为本地模拟，不会产生真实扣费。</div>
        </>
      )}
    </Modal>
  );
}

export function InviteModal({ onClose }: { onClose: () => void }) {
  const { boot, toast } = useApp();
  const account = boot?.account || {};
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState(false);
  const inviteLink = `${window.location.origin}/#/login?invite=${account.inviteCode || ''}`;
  useEffect(() => { makeQr(inviteLink, 240).then(setQr); }, [inviteLink]);
  const copy = async (text: string, label: string) => {
    try { await navigator.clipboard.writeText(text); toast(`${label}已复制`, 'success'); }
    catch { toast('复制失败，请手动选择复制', 'error'); }
  };
  const simulate = async () => {
    setBusy(true);
    try {
      const res = await api('/api/account/invite/simulate', { method: 'POST', body: {} });
      toast(`模拟邀请成功，获得 ${res.reward || 650} 积分`, 'success');
    } catch (e: any) { toast(e.message || '操作失败', 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal title="邀好友赚积分" onClose={onClose}>
      <div style={{ textAlign: 'center', padding: '4px 0 8px' }}>
        <div style={{ fontSize: 28, fontWeight: 700 }}>最高得 3 万积分</div>
        <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>每邀请 1 位好友最高赚 650 积分，分享产物还能再得 30 分</div>
      </div>
      {qr && <div style={{ display: 'flex', justifyContent: 'center', margin: '10px 0' }}><img src={qr} alt="邀请二维码" style={{ width: 180, height: 180, border: '1px solid var(--border)', borderRadius: 12, padding: 6, background: '#fff' }} /></div>}
      <div className="field">
        <label className="field-label">我的邀请码</label>
        <div className="code-row">
          <input className="input mono" readOnly value={account.inviteCode || ''} />
          <button className="btn" onClick={() => copy(account.inviteCode || '', '邀请码')}><Copy size={14} />复制</button>
        </div>
      </div>
      <div className="field">
        <label className="field-label">邀请链接</label>
        <div className="code-row">
          <input className="input" readOnly value={inviteLink} />
          <button className="btn" onClick={() => copy(inviteLink, '邀请链接')}><Copy size={14} />复制</button>
        </div>
      </div>
      <div className="settings-card" style={{ padding: '2px 14px', margin: '10px 0 14px' }}>
        <div className="settings-row" style={{ padding: '10px 0' }}>
          <div className="r-main"><div className="r-title" style={{ fontSize: 13 }}>已邀请好友</div></div>
          <div style={{ fontWeight: 650 }}>{account.invitees || 0} 人</div>
        </div>
        <div className="settings-row" style={{ padding: '10px 0' }}>
          <div className="r-main"><div className="r-title" style={{ fontSize: 13 }}>累计邀请奖励</div></div>
          <div style={{ fontWeight: 650, color: 'var(--green)' }}>{account.totalInviteReward || 0} 积分</div>
        </div>
      </div>
      <button className="btn primary block" disabled={busy} onClick={simulate}><UserPlus size={15} />{busy ? '处理中…' : '模拟一位好友接受邀请（+650 积分）'}</button>
      <div className="field-hint" style={{ marginTop: 8 }}>本地演示环境：邀请流程为本地模拟，用于体验完整积分机制。</div>
    </Modal>
  );
}

export function GasStationModal({ initialTab = 'daily', onClose }: { initialTab?: 'daily' | 'growth'; onClose: () => void }) {
  const { boot, toast } = useApp();
  const account = boot?.account || {};
  const [tab, setTab] = useState<'daily' | 'growth'>(initialTab);
  const [busy, setBusy] = useState('');
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const claimed = account.lastClaimDate === todayStr;
  const checked = account.lastCheckinDate === todayStr;
  const claim = async () => {
    setBusy('claim');
    try { const res = await api('/api/account/credits/claim', { method: 'POST', body: {} }); toast(`领取成功，+${res.reward || 100} 积分`, 'success'); }
    catch (e: any) { toast(e.message || '领取失败', 'error'); } finally { setBusy(''); }
  };
  const checkin = async () => {
    setBusy('checkin');
    try { const res = await api('/api/account/credits/checkin', { method: 'POST', body: {} }); toast(`签到成功，+${res.reward || 5} 积分`, 'success'); }
    catch (e: any) { toast(e.message || '签到失败', 'error'); } finally { setBusy(''); }
  };
  const streak = account.checkinStreak || 0;
  return (
    <Modal title="OpenBuddy 加油站" onClose={onClose}>
      <div className="login-tabs">
        <button className={tab === 'daily' ? 'active' : ''} onClick={() => setTab('daily')}>每日积分</button>
        <button className={tab === 'growth' ? 'active' : ''} onClick={() => setTab('growth')}>成长计划</button>
      </div>
      {tab === 'daily' ? (
        <>
          <div className="model-card" style={{ textAlign: 'center', padding: '20px 16px' }}>
            <Gift size={28} style={{ color: 'var(--green)' }} />
            <div style={{ fontSize: 18, fontWeight: 700, marginTop: 6 }}>每日可领 100 积分</div>
            <div style={{ fontSize: 12.5, color: 'var(--muted)', margin: '4px 0 12px' }}>有效期为领取之日起 1 个月 · 当前积分余额 {account.credits ?? 0}</div>
            <button className={`btn ${claimed ? '' : 'primary'} lg`} disabled={claimed || busy === 'claim'} onClick={claim}>
              {claimed ? <><CheckCircle2 size={16} />今日已领取</> : busy === 'claim' ? '领取中…' : '立即领取 100 积分'}
            </button>
          </div>
          <div className="field-hint">每天 0 点刷新领取资格，积分可用于调用模型、生图生视频等能力。</div>
        </>
      ) : (
        <>
          <div className="model-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <Sparkles size={18} style={{ color: 'var(--orange)' }} />
              <div style={{ fontWeight: 650 }}>连续签到 · 成长计划</div>
              <span className="tag orange" style={{ marginLeft: 'auto' }}>已连续签到 {streak} 天</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6, marginBottom: 12 }}>
              {Array.from({ length: 7 }).map((_, i) => {
                const day = i + 1;
                const done = streak >= day || (day === 1 && checked);
                return (
                  <div key={day} style={{ textAlign: 'center', padding: '8px 2px', borderRadius: 8, background: done ? 'var(--green-soft)' : 'var(--panel-2)', border: '1px solid var(--border)' }}>
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>第 {day} 天</div>
                    <div style={{ marginTop: 4, color: done ? 'var(--green)' : 'var(--faint)' }}>{done ? <CheckCircle2 size={16} style={{ margin: '0 auto' }} /> : <Gift size={16} style={{ margin: '0 auto' }} />}</div>
                    <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 3 }}>+5 积分</div>
                  </div>
                );
              })}
            </div>
            <button className={`btn ${checked ? '' : 'primary'} block`} disabled={checked || busy === 'checkin'} onClick={checkin}>{checked ? '今日已签到' : busy === 'checkin' ? '签到中…' : '立即签到 +5 积分'}</button>
            <div className="field-hint" style={{ marginTop: 8 }}>连续签到可参与抽取 OpenBuddy 周边（本地演示环境为模拟活动）。</div>
          </div>
        </>
      )}
      {(account.ledger || []).length > 0 && (
        <>
          <div className="drawer-section-label">积分明细</div>
          <div className="settings-card" style={{ padding: '0 14px', maxHeight: 210, overflowY: 'auto' }}>
            {(account.ledger || []).slice(0, 20).map((l: any) => (
              <div className="list-row" key={l.id}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 500 }}>{l.title || l.type}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>{fmtTime(l.createdAt)}</div>
                </div>
                <div style={{ fontWeight: 650, color: l.amount >= 0 ? 'var(--green)' : 'var(--red)' }}>{l.amount >= 0 ? '+' : ''}{l.amount}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}

export function MemoryModal({ onClose }: { onClose: () => void }) {
  const { boot, toast, confirm, refreshBootstrap } = useApp();
  const items: any[] = boot?.memory?.items || [];
  const [content, setContent] = useState('');
  const [editing, setEditing] = useState<any>(null);
  const [editText, setEditText] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!content.trim()) { toast('请输入要记住的内容', 'error'); return; }
    setBusy(true);
    try {
      await api('/api/memory', { method: 'POST', body: { content: content.trim(), type: 'manual' } });
      setContent(''); await refreshBootstrap(); toast('已添加到长期记忆', 'success');
    } catch (e: any) { toast(e.message || '添加失败', 'error'); } finally { setBusy(false); }
  };
  const saveEdit = async () => {
    if (!editing) return;
    try {
      await api(`/api/memory/${editing.id}`, { method: 'PATCH', body: { content: editText.trim() } });
      setEditing(null); await refreshBootstrap(); toast('已保存', 'success');
    } catch (e: any) { toast(e.message || '保存失败', 'error'); }
  };
  const remove = async (id: string) => {
    try { await api(`/api/memory/${id}`, { method: 'DELETE' }); await refreshBootstrap(); toast('已删除', 'success'); }
    catch (e: any) { toast(e.message || '删除失败', 'error'); }
  };
  const clearAll = async () => {
    const ok = await confirm({ title: '清空全部记忆', message: '清空后 OpenBuddy 将不再记住这些信息，且无法恢复。', confirmText: '清空', danger: true });
    if (!ok) return;
    try { await api('/api/memory', { method: 'DELETE' }); await refreshBootstrap(); toast('已清空全部记忆', 'success'); }
    catch (e: any) { toast(e.message || '操作失败', 'error'); }
  };
  const cleanup = async () => {
    try { const res = await api('/api/memory/cleanup', { method: 'POST', body: {} }); await refreshBootstrap(); toast(`已清理记忆：移除 ${res.removed ?? res.count ?? 0} 条`, 'success'); }
    catch (e: any) { toast(e.message || '清理失败', 'error'); }
  };
  return (
    <Modal title="记忆与进化" size="lg" onClose={onClose}>
      <div style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 12, lineHeight: 1.65 }}>
        这里保存 OpenBuddy 在对话中记住的长期信息（偏好、事实、约定等），后续任务会自动参考。记忆仅保存在本机。
      </div>
      <div className="field">
        <label className="field-label">添加一条记忆</label>
        <div className="code-row">
          <input className="input" placeholder="例如：我的合同模板都放在 ~/Documents/合同模板 中" value={content} onChange={(e) => setContent(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} />
          <button className="btn primary" disabled={busy || !content.trim()} onClick={add}><Plus size={14} />添加</button>
        </div>
      </div>
      <div className="row gap8" style={{ justifyContent: 'space-between', margin: '14px 0 8px' }}>
        <div className="drawer-section-label" style={{ margin: 0 }}>已有记忆（{items.length}）</div>
        <div className="row gap6">
          <button className="btn sm" onClick={cleanup}><RefreshCw size={12} />清理过期记忆</button>
          <button className="btn sm danger" onClick={clearAll} disabled={!items.length}><Trash2 size={12} />清空</button>
        </div>
      </div>
      {items.length === 0 && <div className="empty-hint">暂无长期记忆。在对话中告诉 OpenBuddy「记住：…」即可自动记录。</div>}
      {items.map((it) => (
        <div key={it.id} className="memory-item">
          {editing?.id === it.id ? (
            <div style={{ flex: 1 }}>
              <textarea className="input" rows={2} value={editText} onChange={(e) => setEditText(e.target.value)} />
              <div className="row gap6" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
                <button className="btn sm" onClick={() => setEditing(null)}>取消</button>
                <button className="btn sm primary" onClick={saveEdit}>保存</button>
              </div>
            </div>
          ) : (
            <>
              <div className="m-content">{it.content}<div style={{ fontSize: 11, color: 'var(--faint)', marginTop: 3 }}>{it.source === 'user' ? '手动添加' : '对话记忆'} · {fmtTime(it.createdAt)}</div></div>
              <button className="icon-btn sm" title="编辑" onClick={() => { setEditing(it); setEditText(it.content); }}><Pencil size={13} /></button>
              <button className="icon-btn sm" title="删除" onClick={() => remove(it.id)}><Trash2 size={13} /></button>
            </>
          )}
        </div>
      ))}
      {boot?.memory?.lastNightlyRun && <div className="field-hint" style={{ marginTop: 10 }}>上次自动整理：{fmtTime(boot.memory.lastNightlyRun)}</div>}
    </Modal>
  );
}

export function FeedbackModal({ onClose }: { onClose: () => void }) {
  const { toast, refreshBootstrap, boot } = useApp();
  const [type, setType] = useState('功能建议');
  const [content, setContent] = useState('');
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const history: any[] = (boot?.feedback || []).slice(0, 5);
  const submit = async () => {
    if (!content.trim()) { toast('请填写反馈内容', 'error'); return; }
    setBusy(true);
    try {
      await api('/api/feedback', { method: 'POST', body: { type, content: content.trim(), contact: contact.trim() } });
      setContent(''); setContact('');
      await refreshBootstrap();
      toast('反馈已提交，感谢你的建议', 'success');
      onClose();
    } catch (e: any) { toast(e.message || '提交失败', 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal title="意见反馈" onClose={onClose} footer={(
      <>
        <button className="btn" onClick={onClose}>取消</button>
        <button className="btn primary" disabled={busy || !content.trim()} onClick={submit}>{busy ? '提交中…' : '提交反馈'}</button>
      </>
    )}>
      <div className="field">
        <label className="field-label">反馈类型</label>
        <div className="chip-row" style={{ marginBottom: 0 }}>
          {['功能建议', '问题反馈', '体验优化', '其他'].map((t) => <button key={t} className={`filter-chip ${type === t ? 'active' : ''}`} onClick={() => setType(t)}>{t}</button>)}
        </div>
      </div>
      <div className="field">
        <label className="field-label">反馈内容</label>
        <textarea className="input" rows={4} placeholder="请描述你遇到的问题或建议…" value={content} onChange={(e) => setContent(e.target.value)} />
      </div>
      <div className="field">
        <label className="field-label">联系方式（选填）</label>
        <input className="input" placeholder="邮箱或手机号，方便我们回复你" value={contact} onChange={(e) => setContact(e.target.value)} />
      </div>
      {history.length > 0 && (
        <>
          <div className="drawer-section-label">最近提交</div>
          {history.map((f) => (
            <div key={f.id} className="list-row">
              <span className="tag">{f.type || '反馈'}</span>
              <span className="ellipsis" style={{ flex: 1 }}>{f.content}</span>
              <span style={{ fontSize: 11, color: 'var(--muted)' }}>{fmtTime(f.createdAt)}</span>
            </div>
          ))}
        </>
      )}
    </Modal>
  );
}

export function AppearanceModal({ onClose }: { onClose: () => void }) {
  const { boot, updateSettings, toast, openSettings } = useApp();
  const appearance = boot?.settings?.appearance || { theme: 'light', skin: 'default', accent: '#0a84ff' };
  const setTheme = async (theme: string) => {
    try {
      await updateSettings({ appearance: { theme } });
      toast('外观已更新', 'success');
    } catch (e: any) { toast(e.message || '设置失败', 'error'); }
  };
  const themes = [
    { id: 'light', name: '经典浅色', bg: '#ffffff', side: '#f7f7f5', accent: '#111213' },
    { id: 'dark', name: '深色模式', bg: '#17181a', side: '#131416', accent: '#58f0c1' },
    { id: 'system', name: '跟随系统', bg: 'linear-gradient(135deg,#ffffff 50%,#17181a 50%)', side: '#e6e6e3', accent: '#8b8f94' },
  ];
  return (
    <Modal title="外观" onClose={onClose} footer={<button className="btn" onClick={() => { onClose(); openSettings('appearance'); }}>更多外观设置</button>}>
      <div style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 10 }}>选择 OpenBuddy 的主题外观，修改后立即生效。</div>
      <div className="theme-swatches">
        {themes.map((t) => (
          <button key={t.id} className={`theme-swatch ${appearance.theme === t.id ? 'active' : ''}`} onClick={() => setTheme(t.id)}>
            <div className="theme-preview" style={{ background: t.bg }}>
              <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 30, background: t.side }} />
              <div style={{ position: 'absolute', left: 38, top: 10, width: 26, height: 4, borderRadius: 2, background: t.accent }} />
              <div style={{ position: 'absolute', left: 38, top: 20, width: 46, height: 3, borderRadius: 2, background: t.accent, opacity: 0.4 }} />
            </div>
            <div style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>{appearance.theme === t.id && <Check size={13} />}{t.name}</div>
          </button>
        ))}
      </div>
    </Modal>
  );
}

const PRIMARY_ITEMS = [
  { id: 'new-task', label: '新建任务' }, { id: 'assistant', label: '助理' }, { id: 'experts', label: '专家·技能·连接器' },
  { id: 'scheduled', label: '定时任务' }, { id: 'library', label: '资料库' }, { id: 'discover', label: '发现' },
];
const DISCOVER_ITEMS = [
  { id: 'projects', label: '项目' }, { id: 'email', label: '我的邮箱' }, { id: 'tencent-doc', label: '腾讯文档' },
  { id: 'ima', label: 'ima' }, { id: 'lexiang', label: '乐享知识库' }, { id: 'inspiration', label: '灵感' },
];

export function CustomMenusModal({ onClose }: { onClose: () => void }) {
  const { boot, toast, refreshBootstrap } = useApp();
  const cm = boot?.settings?.customMenus || { primary: PRIMARY_ITEMS.map((i) => i.id), discover: DISCOVER_ITEMS.map((i) => i.id) };
  const [primary, setPrimary] = useState<string[]>(cm.primary || []);
  const [discover, setDiscover] = useState<string[]>(cm.discover || []);
  const [busy, setBusy] = useState(false);
  const toggle = (list: string[], setList: (v: string[]) => void, id: string) => {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };
  const save = async () => {
    setBusy(true);
    try {
      await api('/api/custom-menus', { method: 'PATCH', body: { primary, discover } });
      await refreshBootstrap();
      toast('自定义菜单已保存', 'success');
      onClose();
    } catch (e: any) { toast(e.message || '保存失败', 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal title="自定义菜单" onClose={onClose} footer={(
      <>
        <button className="btn" onClick={onClose}>取消</button>
        <button className="btn primary" disabled={busy} onClick={save}>{busy ? '保存中…' : '保存'}</button>
      </>
    )}>
      <div className="drawer-section-label" style={{ marginTop: 0 }}>侧栏菜单</div>
      <div className="settings-card" style={{ padding: '2px 14px', marginBottom: 14 }}>
        {PRIMARY_ITEMS.map((it) => (
          <div className="settings-row" key={it.id} style={{ padding: '10px 0' }}>
            <div className="r-main"><div className="r-title" style={{ fontSize: 13.5 }}>{it.label}</div></div>
            <Switch on={primary.includes(it.id)} disabled={it.id === 'new-task'} onChange={() => toggle(primary, setPrimary, it.id)} />
          </div>
        ))}
      </div>
      <div className="drawer-section-label">发现应用</div>
      <div className="settings-card" style={{ padding: '2px 14px' }}>
        {DISCOVER_ITEMS.map((it) => (
          <div className="settings-row" key={it.id} style={{ padding: '10px 0' }}>
            <div className="r-main"><div className="r-title" style={{ fontSize: 13.5 }}>{it.label}</div></div>
            <Switch on={discover.includes(it.id)} onChange={() => toggle(discover, setDiscover, it.id)} />
          </div>
        ))}
      </div>
    </Modal>
  );
}

export function InviteLanding({ code }: { code: string }) {
  const { toast } = useApp();
  return (
    <div className="login-page">
      <Gift size={42} style={{ color: 'var(--green)' }} />
      <div className="login-title" style={{ fontSize: 24, marginTop: 14 }}>你收到了好友的 OpenBuddy 邀请</div>
      <div style={{ color: 'var(--text-2)', fontSize: 13.5, marginBottom: 20 }}>邀请码：<span className="mono">{code}</span> · 注册即可领取体验积分</div>
      <button className="login-btn" onClick={() => { window.location.hash = '#/'; toast('已打开登录页', 'success'); }}>前往登录</button>
    </div>
  );
}
