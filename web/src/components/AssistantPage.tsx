import React, { useEffect, useState } from 'react';
import { Headphones, Smartphone, Monitor, Wifi, WifiOff, Copy, Check, RefreshCw, ShieldCheck, Info, Clock, ChevronRight, MessageSquare } from 'lucide-react';
import { api, navigate } from '../lib/api';
import { useApp } from '../lib/state';
import { makeQr } from '../lib/qr';
import { Tag, EmptyState } from './ui';

export function AssistantPage() {
  const { boot, updateSettings, toast, openTask } = useApp();
  const s = boot?.settings?.assistant || {};
  const enabled = !!s.remoteEnabled;
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}/#/home`;
  const tasks: any[] = (boot?.tasks || []).filter((t: any) => !t.isSubagent).slice(0, 8);
  useEffect(() => { makeQr(link, 300).then(setQr); }, [link]);
  const toggle = async (v: boolean) => {
    try { await updateSettings({ assistant: { ...s, remoteEnabled: v } }); toast(v ? '远程助理已开启' : '远程助理已关闭', 'success'); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch {} };
  return (
    <div className="page assistant-page">
      <div className="page-header">
        <div className="page-title">助理 <span className="beta-pill">BETA</span></div>
        <div className="page-sub">用手机远程控制这台电脑上的 OpenBuddy</div>
        <div className="page-header-right">
          <div className={`assistant-status ${enabled ? 'on' : ''}`}><span className="status-dot" />{enabled ? '在线' : '未开启'}</div>
        </div>
      </div>
      <div className="assistant-grid">
        <div className="card assistant-connect-card">
          <div className="assistant-connect-head">
            <div className="assistant-icon"><Headphones size={22} /></div>
            <div style={{ flex: 1 }}>
              <div className="assistant-connect-title">远程助理</div>
              <div className="assistant-connect-desc">{enabled ? '手机与远程设备可以连接并操控这台电脑上的 OpenBuddy' : '开启后，可在手机或平板浏览器中远程继续此电脑上的任务'}</div>
            </div>
            <button className={`switch ${enabled ? 'on' : ''}`} onClick={() => toggle(!enabled)}><span className="switch-knob" /></button>
          </div>
          {enabled ? (
            <div className="assistant-qr-area">
              <div className="assistant-qr-box">
                {qr ? <img src={qr} alt="远程连接二维码" /> : <RefreshCw className="spin" size={22} />}
              </div>
              <div className="assistant-qr-text">
                <div className="assistant-qr-title">扫码在手机上打开</div>
                <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.7 }}>1. 使用手机浏览器或微信扫一扫<br />2. 使用同一账号登录（当前：{boot?.account?.name || 'Allen'}）<br />3. 即可在手机上查看并继续任务</div>
                <div className="assistant-link-row"><code className="code-chip ellipsis">{link}</code><button className="btn sm" onClick={copy}>{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? '已复制' : '复制链接'}</button></div>
              </div>
            </div>
          ) : (
            <div className="assistant-off-hint"><WifiOff size={15} />远程助理已关闭，开启后即可生成连接二维码</div>
          )}
        </div>
        <div className="card assistant-info-card">
          <div className="assistant-info-title"><ShieldCheck size={16} />安全说明</div>
          <ul className="assistant-info-list">
            <li>远程连接使用同一账号鉴权，连接请求需经你确认。</li>
            <li>所有任务与文件仍然保存在这台电脑上，不会上传云端。</li>
            <li>关闭远程助理后，连接入口立即失效。</li>
          </ul>
          <div className="assistant-device-row"><Monitor size={15} /><div style={{ flex: 1 }}><div>当前电脑</div><div className="muted" style={{ fontSize: 12 }}>本机在线 · 服务地址 {location.host}</div></div><Tag color="green">在线</Tag></div>
          <button className="btn sm" onClick={() => navigate('settings/assistant')}>更多助理设置 <ChevronRight size={13} /></button>
        </div>
      </div>
      <div className="section-head" style={{ marginTop: 24 }}><span>最近任务</span><button className="link-btn" onClick={() => navigate('home')}>查看全部</button></div>
      <div className="card assistant-recent">
        {tasks.length === 0 ? <EmptyState icon={<MessageSquare size={22} />} title="暂无任务" hint="在电脑上创建任务后，可以在手机助理中随时查看进度" /> : tasks.map((t: any) => (
          <button key={t.id} className="assistant-task-row" onClick={() => openTask(t.id)}>
            <div className="assistant-task-icon"><MessageSquare size={15} /></div>
            <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}><div className="ellipsis" style={{ fontWeight: 550 }}>{t.title || '新任务'}</div><div className="muted ellipsis" style={{ fontSize: 12 }}>{t.lastMessagePreview || '暂无消息'}</div></div>
            {t.running && <Tag color="green">运行中</Tag>}
            <ChevronRight size={15} className="muted" />
          </button>
        ))}
      </div>
    </div>
  );
}
