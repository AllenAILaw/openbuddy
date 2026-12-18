import React, { useEffect, useState } from 'react';
import { Share2, Copy, Check, MessageSquare, FileText, GitBranch, Clock, ArrowLeft, Home, CheckCircle2 } from 'lucide-react';
import { api, fmtTime, navigate } from '../lib/api';
import { Markdown } from './Markdown';
import { EmptyState, Avatar, Tag } from './ui';

export function SharePage({ id }: { id: string }) {
  const [share, setShare] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    setLoading(true); setError('');
    api(`/api/shares/${encodeURIComponent(id)}`).then((r) => setShare(r.share)).catch((e) => setError(e.message || '分享不存在或已取消')).finally(() => setLoading(false));
  }, [id]);
  const copy = async () => { try { await navigator.clipboard.writeText(location.href); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch {} };
  if (loading) return <div className="share-page"><div className="share-loading">正在加载分享内容…</div></div>;
  if (error || !share) return <div className="share-page"><EmptyState icon={<Share2 size={26} />} title="无法访问该分享" hint={error || '分享不存在或已取消'}><button className="btn primary" onClick={() => navigate('home')}>返回首页</button></EmptyState></div>;
  const msgs = (share.messages || []).filter((m: any) => m.content);
  return (
    <div className="share-page">
      <header className="share-header">
        <div className="share-brand"><Share2 size={18} /><span>OpenBuddy 对话分享</span></div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn sm" onClick={copy}>{copied ? <><Check size={13} />已复制</> : <><Copy size={13} />复制链接</>}</button>
          <button className="btn sm primary" onClick={() => navigate('home')}><Home size={13} />打开 OpenBuddy</button>
        </div>
      </header>
      <main className="share-main">
        <div className="share-card">
          <div className="share-title">{share.title}</div>
          <div className="share-meta"><Clock size={13} /> 分享于 {fmtTime(share.createdAt)} · 由 {share.author || 'OpenBuddy 用户'} 分享</div>
        </div>
        <div className="share-card share-messages">
          {msgs.length === 0 && <div className="muted">此分享不包含对话内容</div>}
          {msgs.map((m: any, i: number) => (
            <div key={m.id || i} className={`share-msg ${m.role}`}>
              <div className="share-msg-head">
                {m.role === 'user' ? <Avatar name={share.author || '我'} size="xs" /> : <div className="share-ai-avatar">A</div>}
                <span>{m.role === 'user' ? (share.author || '用户') : 'OpenBuddy'}</span>
                <span className="muted">{fmtTime(m.createdAt)}</span>
              </div>
              {m.reasoning && <details className="reasoning-box"><summary>思考过程</summary><div className="reasoning-content">{m.reasoning}</div></details>}
              <div className="share-msg-body">{m.role === 'user' ? <div className="user-text">{m.content}</div> : <Markdown text={m.content} />}</div>
              {m.attachmentNames?.length > 0 && <div className="share-attachments">{m.attachmentNames.map((n: string, j: number) => <span key={j} className="attach-chip"><FileText size={12} />{n}</span>)}</div>}
            </div>
          ))}
        </div>
        {(share.artifacts || []).length > 0 && (
          <div className="share-card">
            <div className="share-section-title"><FileText size={16} />产出文件（{share.artifacts.length}）</div>
            <div className="share-artifacts">{share.artifacts.map((a: any, i: number) => <div key={i} className="share-artifact"><FileText size={15} /><span style={{ flex: 1 }}>{a.name}</span><Tag color="gray">{a.kind || '文件'}</Tag></div>)}</div>
          </div>
        )}
        {(share.changes || []).length > 0 && (
          <div className="share-card">
            <div className="share-section-title"><GitBranch size={16} />文件变更（{share.changes.length}）</div>
            <div className="share-changes">{share.changes.map((c: any, i: number) => <div key={i} className="share-change"><span className={`change-act ${c.action}`}>{c.action === 'create' ? '新增' : c.action === 'delete' ? '删除' : '修改'}</span><code style={{ flex: 1 }}>{c.path}</code>{c.diffStat && <span className="change-stat"><b className="green">+{c.diffStat.additions}</b><b className="red">-{c.diffStat.deletions}</b></span>}</div>)}</div>
          </div>
        )}
        <div className="share-foot">内容由 OpenBuddy 用户创建并分享，仅供参考。 · <a href="/#/home" onClick={(e) => { e.preventDefault(); navigate('home'); }}>打开 OpenBuddy 开始你的任务</a></div>
      </main>
    </div>
  );
}
