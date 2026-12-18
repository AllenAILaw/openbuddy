import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useApp } from '../lib/state';
import { BuddyMascot } from './Mascot';
import { Modal } from './ui';
import { makeQr } from '../lib/qr';

export function Login({ onLoggedIn }: { onLoggedIn: () => void }) {
  const { toast } = useApp();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'phone' | 'qr'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [legal, setLegal] = useState<'' | 'privacy' | 'terms' | 'proxy'>('');
  const [qr, setQr] = useState('');
  const [counting, setCounting] = useState(0);

  useEffect(() => {
    if (tab === 'qr') makeQr(`openbuddy://local-login?device=${navigator.platform || 'desktop'}&t=${Date.now()}`).then(setQr);
  }, [tab]);

  useEffect(() => {
    if (!counting) return;
    const t = setInterval(() => setCounting((c) => (c <= 1 ? 0 : c - 1)), 1000);
    return () => clearInterval(t);
  }, [counting]);

  const sendCode = () => {
    if (!/^\d{6,15}$/.test(phone.trim())) {
      toast('请输入正确的手机号', 'error');
      return;
    }
    setCodeSent(true);
    setCode('123456');
    setCounting(60);
    toast('验证码已发送（本地演示环境验证码：123456）', 'success');
  };

  const loginPhone = async () => {
    if (!/^\d{6,15}$/.test(phone.trim())) { toast('请输入正确的手机号', 'error'); return; }
    if (!codeSent) { toast('请先获取验证码', 'error'); return; }
    if (code.trim() !== '123456') { toast('验证码不正确（本地演示验证码：123456）', 'error'); return; }
    setBusy(true);
    try {
      await api('/api/login', { method: 'POST', body: { phone: phone.trim() } });
      setOpen(false);
      toast('登录成功，欢迎使用 OpenBuddy', 'success');
      onLoggedIn();
    } catch (e: any) {
      toast(e.message || '登录失败', 'error');
    } finally { setBusy(false); }
  };

  const loginQr = async () => {
    setBusy(true);
    try {
      await api('/api/login', { method: 'POST', body: { phone: 'qr-scan-login' } });
      setOpen(false);
      toast('扫码登录成功，欢迎使用 OpenBuddy', 'success');
      onLoggedIn();
    } catch (e: any) { toast(e.message || '登录失败', 'error'); } finally { setBusy(false); }
  };

  const legalContent = {
    privacy: { title: '隐私政策', body: 'OpenBuddy 是一款本地优先的开源 AI 工作台。您的对话、任务、资料库、记忆与文件默认全部保存在本机数据目录中，不会自动上传到任何云端。\n\n当您主动配置第三方模型服务或连接外部服务时，相关对话内容会按照您的配置发送给对应的服务商；API Key 仅保存在本机并默认以掩码展示。\n\n您可以随时在「设置 → 数据管理」中导出或清理本地数据。' },
    terms: { title: '服务条款', body: 'OpenBuddy 以开源方式提供，您可以自由使用、修改和分发。\n\n本应用为本地运行版本，AI 生成内容仅供参考，请核实重要信息。连接第三方模型、浏览器或外部服务产生的内容与费用由对应服务商负责。\n\n使用本应用即表示您已理解上述说明。' },
    proxy: { title: '网络代理', body: '在桌面端中，您可以前往「设置 → 通用 → 网络代理」选择连接方式：\n\n- 直接连接（默认）\n- 跟随系统代理\n- 手动配置 HTTP / HTTPS 代理\n\n修改后立即生效。当前登录页展示的是本地服务的网络代理说明。' },
  } as const;

  return (
    <div className="login-page">
      <BuddyMascot size={150} className="login-mascot" />
      <div className="login-title">OpenBuddy，我帮你</div>
      <button className="login-btn" onClick={() => setOpen(true)}>登录</button>
      <div className="login-links">
        <button onClick={() => setLegal('privacy')}>隐私政策</button>
        <span className="sep">|</span>
        <button onClick={() => setLegal('terms')}>服务条款</button>
        <span className="sep">|</span>
        <button onClick={() => setLegal('proxy')}>网络代理</button>
      </div>

      {open && (
        <Modal title="登录 OpenBuddy" size="sm" onClose={() => setOpen(false)}>
          <div className="login-tabs">
            <button className={tab === 'phone' ? 'active' : ''} onClick={() => setTab('phone')}>手机号登录</button>
            <button className={tab === 'qr' ? 'active' : ''} onClick={() => setTab('qr')}>微信扫码登录</button>
          </div>
          {tab === 'phone' ? (
            <div>
              <div className="field">
                <label className="field-label">手机号</label>
                <input className="input" placeholder="请输入手机号" value={phone} maxLength={15} inputMode="numeric" onChange={(e) => setPhone(e.target.value.replace(/[^\d]/g, ''))} />
              </div>
              <div className="field">
                <label className="field-label">验证码</label>
                <div className="code-row">
                  <input className="input" placeholder="6 位验证码" value={code} maxLength={6} inputMode="numeric" onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, ''))} />
                  <button className="btn" disabled={counting > 0} onClick={sendCode} style={{ minWidth: 108 }}>{counting > 0 ? `${counting}s 后重发` : '获取验证码'}</button>
                </div>
                {codeSent && <div className="code-hint">本地演示环境：验证码已填入 123456，直接点击登录即可。</div>}
              </div>
              <button className="btn primary lg block" disabled={busy} onClick={loginPhone}>{busy ? '登录中…' : '登录'}</button>
              <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 12, lineHeight: 1.6 }}>登录即代表同意《服务条款》和《隐私政策》。本应用为本地运行版本，账号与数据保存在本机。</div>
            </div>
          ) : (
            <div className="qr-box">
              {qr ? <img src={qr} alt="扫码登录二维码" /> : <div style={{ width: 180, height: 180 }} />}
              <div>请使用微信扫一扫登录</div>
              <div style={{ fontSize: 11, color: 'var(--faint)', marginTop: 4 }}>本地演示环境扫码后点击下方按钮确认</div>
              <button className="btn primary" style={{ marginTop: 10 }} disabled={busy} onClick={loginQr}>{busy ? '确认中…' : '我已完成扫码，登录'}</button>
            </div>
          )}
        </Modal>
      )}

      {legal && (
        <Modal title={legalContent[legal].title} onClose={() => setLegal('')} footer={<button className="btn primary" onClick={() => setLegal('')}>我知道了</button>}>
          <div className="multiline" style={{ fontSize: 13, color: 'var(--text-2)' }}>{legalContent[legal].body}</div>
        </Modal>
      )}
    </div>
  );
}
