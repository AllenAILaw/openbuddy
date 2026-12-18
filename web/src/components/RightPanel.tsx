import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Globe, X, Plus, Maximize2, Minimize2, ArrowLeft, ArrowRight, RotateCw, ExternalLink, MoreHorizontal, FileText, Loader2,
  FolderOpen, Download, RefreshCw, Copy, Check, Search, Image as ImageIcon, FileSpreadsheet, Play, AlertCircle, ChevronDown,
  PanelRightClose, Info, Code2, Columns3, Sparkles, PencilLine, ShieldCheck, CircleSlash,
} from 'lucide-react';
import { api, fmtBytes, fmtTime, fileKind } from '../lib/api';
import { useApp, bus } from '../lib/state';
import { Markdown, MarkdownWithCode } from './Markdown';
import { FileTypeBadge, FileIcon, Popover, useClickOutside } from './ui';
import { DynIcon } from '../lib/icons';

const isUrlLike = (s: string) => /^(https?:\/\/|file:\/\/|about:)/i.test(s) || /^localhost(:\d+)?(\/.*)?$/i.test(s) || /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(s);

export function RightPanel() {
  const app = useApp();
  const { boot, toast, rightTabs, rightActive, rightOpen, setRightOpen, setRightActive, updateRightTab, closeRightTab, openBrowserPanel, openFilePanel } = app;
  const active = rightTabs.find((t) => t.id === rightActive) || rightTabs[0] || null;
  const [expanded, setExpanded] = useState(false);
  const [tabMenu, setTabMenu] = useState('');
  const [browserMenu, setBrowserMenu] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [preview, setPreview] = useState<any>(null);
  const [prevLoading, setPrevLoading] = useState(false);
  const [prevError, setPrevError] = useState('');
  const [sheetIdx, setSheetIdx] = useState(0);
  const [addr, setAddr] = useState('');
  const [addrFocus, setAddrFocus] = useState(false);
  const [showAllRows, setShowAllRows] = useState(false);
  const historyRef = useRef<Record<string, { stack: string[]; index: number }>>({});
  const menuRef = useClickOutside<HTMLDivElement>(() => setBrowserMenu(false));
  const canvasRef = useRef<HTMLDivElement>(null);

  // right-panel-show event: open a blank tab if none
  useEffect(() => {
    const onShow = () => {
      if (active) setRightOpen(true);
      else openBrowserPanel('about:blank');
    };
    bus.addEventListener('right-panel-show', onShow);
    return () => bus.removeEventListener('right-panel-show', onShow);
  }, [active, setRightOpen, openBrowserPanel]);

  // sync address bar
  useEffect(() => {
    if (active?.type === 'browser') setAddr(active.url === 'about:blank' ? '' : (active.url || ''));
    else setAddr('');
  }, [active?.id, active?.url, active?.type]);

  // fetch file preview
  const loadPreview = useCallback(async (filePath: string) => {
    if (!filePath) return;
    setPrevLoading(true); setPrevError(''); setPreview(null); setSheetIdx(0); setShowAllRows(false);
    try {
      const res = await api(`/api/files/preview?path=${encodeURIComponent(filePath)}`);
      setPreview(res);
    } catch (e: any) { setPrevError(e.message || '预览失败'); }
    finally { setPrevLoading(false); }
  }, []);
  useEffect(() => {
    if (active?.type === 'file' && active.path) loadPreview(active.path);
    else { setPreview(null); setPrevError(''); setPrevLoading(false); }
  }, [active?.id, active?.type, active?.path, reloadTick, loadPreview]);

  // listen for file-updated? optional refresh when task changes and file tab open
  useEffect(() => {
    const onUpd = () => { if (active?.type === 'file' && active.path) loadPreview(active.path); };
    bus.addEventListener('task-updated', onUpd);
    return () => bus.removeEventListener('task-updated', onUpd);
  }, [active?.type, active?.path, loadPreview]);

  // browser history helpers
  const ensureHist = (tabId: string, url: string) => {
    if (!historyRef.current[tabId]) historyRef.current[tabId] = { stack: [url], index: 0 };
    const h = historyRef.current[tabId];
    if (!h.stack.length) { h.stack = [url]; h.index = 0; }
    return h;
  };
  const browserNavigate = (url: string, { push = true, title }: { push?: boolean; title?: string } = {}) => {
    if (!active) return;
    let u = url.trim();
    if (!u) return;
    if (u !== 'about:blank' && !isUrlLike(u)) u = `https://www.bing.com/search?q=${encodeURIComponent(u)}`;
    else if (isUrlLike(u) && !/^[a-z]+:/i.test(u) && !u.startsWith('localhost')) u = `https://${u}`;
    else if (u.startsWith('localhost')) u = `http://${u}`;
    const h = ensureHist(active.id, active.url || 'about:blank');
    if (push) {
      const cut = h.stack.slice(0, h.index + 1);
      if (cut[cut.length - 1] !== u) {
        h.stack = [...cut, u];
        h.index = h.stack.length - 1;
      }
    } else if (h.stack[h.index] !== u) {
      h.stack[h.index] = u;
    }
    let cleanTitle = title;
    if (!cleanTitle) {
      try { cleanTitle = u === 'about:blank' ? '新标签页' : new URL(u).hostname.replace(/^www\./, '') + new URL(u).pathname.slice(0, 24); }
      catch { cleanTitle = u.slice(0, 40); }
    }
    updateRightTab(active.id, { url: u, title: cleanTitle });
  };
  const canBack = active ? (() => { const h = historyRef.current[active.id]; return !!h && h.index > 0; })() : false;
  const canForward = active ? (() => { const h = historyRef.current[active.id]; return !!h && h.index < h.stack.length - 1; })() : false;
  const goBack = () => {
    if (!active) return;
    const h = historyRef.current[active.id]; if (!h || h.index <= 0) return;
    h.index -= 1; const u = h.stack[h.index];
    updateRightTab(active.id, { url: u, title: u === 'about:blank' ? '新标签页' : u.replace(/^https?:\/\//, '').slice(0, 40) });
  };
  const goForward = () => {
    if (!active) return;
    const h = historyRef.current[active.id]; if (!h || h.index >= h.stack.length - 1) return;
    h.index += 1; const u = h.stack[h.index];
    updateRightTab(active.id, { url: u, title: u === 'about:blank' ? '新标签页' : u.replace(/^https?:\/\//, '').slice(0, 40) });
  };
  const openExternal = async (url: string) => {
    try { await api('/api/open-external', { method: 'POST', body: { url } }); }
    catch (e: any) { toast(e.message || '打开失败', 'error'); }
  };
  const revealFile = async (p: string, mode: 'open' | 'folder') => {
    try { await api('/api/files/reveal', { method: 'POST', body: { path: p, mode } }); }
    catch (e: any) { toast(e.message || '打开失败', 'error'); }
  };

  // close whole panel but keep tabs
  if (!rightOpen) return null;
  // if open but no tabs, render blank start
  const widthClass = expanded ? 'right-panel expanded' : 'right-panel';

  const submitAddr = () => {
    if (!active) return;
    if (active.type !== 'browser') {
      // address in file tab? ignore
      return;
    }
    browserNavigate(addr || 'about:blank');
    setAddrFocus(false);
  };

  const copyLink = async () => {
    if (!active) return;
    try { await navigator.clipboard.writeText(active.url || active.path || ''); toast('已复制', 'success'); } catch {}
    setBrowserMenu(false);
  };

  const renderBrowser = () => {
    if (!active) return null;
    const url = active.url || 'about:blank';
    if (url === 'about:blank') {
      return (
        <div className="browser-home">
          <div className="browser-home-art">
            <span className="bh-box"><ImageIcon size={34} /></span>
            <span className="bh-spark">✦</span>
          </div>
          <div className="browser-home-title">OpenBuddy 浏览器</div>
          <div className="browser-home-hint">在上方输入网址，或打开对话中的链接</div>
          <div className="browser-quick-links">
            {[
              { label: '百度', url: 'https://www.baidu.com' },
              { label: '腾讯文档', url: 'https://docs.qq.com' },
              { label: 'GitHub', url: 'https://github.com' },
              { label: '维基百科', url: 'https://zh.wikipedia.org' },
            ].map((l) => (
              <button key={l.url} className="quick-link" onClick={() => browserNavigate(l.url)}>
                <span className="quick-link-icon">{l.label[0]}</span>{l.label}
              </button>
            ))}
          </div>
          <div className="browser-home-note">部分网站禁止被嵌入显示；若页面空白，请点击右上角「在系统浏览器打开」。</div>
        </div>
      );
    }
    return (
      <div className="browser-frame-wrap">
        <iframe
          key={`${active.id}:${url}:${reloadTick}`}
          className="browser-iframe"
          src={url}
          title={active.title || '浏览器'}
          allow="clipboard-read; clipboard-write; fullscreen; autoplay"
        />
        <div className="browser-frame-bar">
          <span className="ellipsis">{url}</span>
          <button className="link-btn" onClick={() => openExternal(url)}><ExternalLink size={12} />页面空白？在系统浏览器打开</button>
        </div>
      </div>
    );
  };

  const renderPreview = () => {
    if (prevLoading) return <div className="file-preview-loading"><Loader2 className="spin" size={20} />正在读取文件…</div>;
    if (prevError) {
      return (
        <div className="file-preview-loading">
          <AlertCircle size={22} />
          <div>{prevError}</div>
          <button className="btn" onClick={() => active?.path && loadPreview(active.path)}>重试</button>
        </div>
      );
    }
    if (!preview) return null;
    const kind = preview.kind;
    if (kind === 'image') {
      return <div className="file-preview-image"><img src={preview.rawUrl} alt={preview.name} /></div>;
    }
    if (kind === 'pdf') {
      return <iframe className="file-preview-frame" src={preview.rawUrl} title={preview.name} />;
    }
    if (kind === 'html') {
      return <iframe className="file-preview-frame html-preview" sandbox="allow-scripts allow-forms allow-popups" src={preview.rawUrl} title={preview.name} />;
    }
    if (kind === 'media') {
      const k = fileKind(preview.name);
      return (
        <div className="file-preview-media">
          {k === 'video' ? <video controls src={preview.rawUrl} style={{ maxWidth: '100%', maxHeight: '100%' }} /> : <audio controls src={preview.rawUrl} style={{ width: '80%' }} />}
        </div>
      );
    }
    if (kind === 'spreadsheet') {
      const sheets = preview.sheets || [];
      const sh = sheets[Math.min(sheetIdx, Math.max(0, sheets.length - 1))];
      const rows = sh?.rows || [];
      const maxRows = showAllRows ? rows.length : Math.min(rows.length, 80);
      return (
        <div className="file-preview-sheet">
          {sheets.length > 1 && (
            <div className="sheet-tabs">
              {sheets.map((s: any, i: number) => <button key={s.name} className={i === sheetIdx ? 'active' : ''} onClick={() => { setSheetIdx(i); setShowAllRows(false); }}>{s.name}</button>)}
            </div>
          )}
          <div className="sheet-meta">{sh?.name} · 共 {sh?.totalRows ?? rows.length} 行{sheets.length > 1 ? ` · ${sheets.length} 个工作表` : ''}</div>
          <div className="sheet-scroll">
            <table className="sheet-table">
              <tbody>
                {rows.slice(0, maxRows).map((r: any[], ri: number) => (
                  <tr key={ri}>
                    <td className="sheet-rn">{ri + 1}</td>
                    {(r.length ? r : ['']).map((c: any, ci: number) => <td key={ci}>{String(c ?? '')}</td>)}
                  </tr>
                ))}
                {rows.length === 0 && <tr><td className="sheet-empty">空工作表</td></tr>}
              </tbody>
            </table>
          </div>
          {rows.length > 80 && !showAllRows && <button className="btn sm sheet-more" onClick={() => setShowAllRows(true)}>显示全部 {rows.length} 行（预览最多 300 行）</button>}
        </div>
      );
    }
    if (kind === 'slides' || kind === 'document') {
      const content = preview.content || '';
      return (
        <div className="file-preview-doc-scroll">
          <div className="file-preview-doc">
            {kind === 'slides' ? <MarkdownWithCode text={content} /> : <div className="doc-raw">{content}</div>}
          </div>
        </div>
      );
    }
    if (kind === 'text') {
      const content = preview.content || '';
      if (preview.language === 'markdown') {
        return <div className="file-preview-doc-scroll"><div className="file-preview-doc"><MarkdownWithCode text={content} /></div></div>;
      }
      if (preview.language === 'csv' || preview.language === 'tsv') {
        const sep = preview.language === 'tsv' ? '\t' : ',';
        const rows = content.split(/\r?\n/).filter((x: string) => x.length > 0).slice(0, 200).map((line: string) => line.split(sep));
        return (
          <div className="file-preview-sheet">
            <div className="sheet-scroll">
              <table className="sheet-table">
                <tbody>
                  {rows.map((r: string[], ri: number) => (
                    <tr key={ri}>{r.map((c, ci) => <td key={ci} className={ri === 0 ? 'csv-head' : ''}>{c}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      }
      const lines = content.split('\n');
      return (
        <div className="file-preview-code">
          <div className="code-lang-bar"><span>{preview.language || 'text'}</span><span>{lines.length} 行 · {fmtBytes(preview.size)}</span></div>
          <div className="code-scroll">
            {lines.map((ln: string, i: number) => (
              <div key={i} className="code-line"><span className="code-ln">{i + 1}</span><span className="code-text">{ln || ' '}</span></div>
            ))}
          </div>
        </div>
      );
    }
    return (
      <div className="file-preview-binary">
        <FileTypeBadge name={preview.name} size={64} />
        <div className="fp-binary-name">{preview.name}</div>
        <div className="fp-binary-meta">{fmtBytes(preview.size)} · 暂不支持在线预览此类型文件</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <a className="btn primary" href={preview.rawUrl} download={preview.name}><Download size={14} />下载文件</a>
          <button className="btn" onClick={() => revealFile(preview.path, 'open')}><ExternalLink size={14} />用本地应用打开</button>
        </div>
      </div>
    );
  };

  return (
    <aside className={widthClass}>
      <div className="rp-tabs">
        <div className="rp-tabs-scroll">
          {rightTabs.map((t) => (
            <div key={t.id} className={`rp-tab ${t.id === active?.id ? 'active' : ''}`} onClick={() => setRightActive(t.id)} onDoubleClick={() => t.type === 'browser' && setAddrFocus(true)}>
              {t.type === 'browser' ? <Globe size={14} /> : <FileIcon name={t.name || t.title} size={14} />}
              <span className="rp-tab-title ellipsis">{t.title || (t.type === 'browser' ? '新标签页' : '文件')}</span>
              <button className="rp-tab-close" title="关闭标签页" onClick={(e) => { e.stopPropagation(); closeRightTab(t.id); }}><X size={13} /></button>
            </div>
          ))}
        </div>
        <button className="icon-btn sm" title="新建浏览器标签页" onClick={() => openBrowserPanel('about:blank')}><Plus size={16} /></button>
        <button className="icon-btn sm" title={expanded ? '还原宽度' : '展开面板'} onClick={() => setExpanded(!expanded)}>{expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button>
        <button className="icon-btn sm" title="收起右侧面板" onClick={() => setRightOpen(false)}><PanelRightClose size={15} /></button>
      </div>

      {!active ? (
        <div className="rp-empty">
          <div className="rp-empty-icon"><Globe size={30} /></div>
          <div className="rp-empty-title">右侧工作区</div>
          <div className="rp-empty-hint">输入网址，或打开对话中的链接；也可以在右侧预览对话生成的文件。</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn primary" onClick={() => openBrowserPanel('about:blank')}><Plus size={14} />新建标签页</button>
            <button className="btn" onClick={() => { setRightOpen(false); }}>收起面板</button>
          </div>
        </div>
      ) : active.type === 'browser' ? (
        <>
          <div className="rp-browser-bar">
            <button className="icon-btn sm" title="后退" disabled={!canBack} onClick={goBack}><ArrowLeft size={16} /></button>
            <button className="icon-btn sm" title="前进" disabled={!canForward} onClick={goForward}><ArrowRight size={15} /></button>
            <button className="icon-btn sm" title="刷新" onClick={() => { setReloadTick((t) => t + 1); }}><RotateCw size={14} /></button>
            <div className={`rp-addr-wrap ${addrFocus ? 'focused' : ''}`}>
              {addrFocus ? <Search size={14} /> : (active.url === 'about:blank' ? <Search size={14} /> : <Globe size={14} />)}
              <input
                className="rp-addr" placeholder="搜索或输入网址" value={addr}
                onChange={(e) => setAddr(e.target.value)}
                onFocus={(e) => { setAddrFocus(true); e.currentTarget.select(); }}
                onBlur={() => { setTimeout(() => setAddrFocus(false), 120); }}
                onKeyDown={(e) => { if (e.key === 'Enter') { submitAddr(); (e.target as HTMLInputElement).blur(); } if (e.key === 'Escape') { setAddr(active.url === 'about:blank' ? '' : active.url || ''); (e.target as HTMLInputElement).blur(); } }}
              />
              {addr && <button className="icon-btn xs" title="清空" onClick={() => setAddr('')}><X size={12} /></button>}
            </div>
            <button className="icon-btn sm" title="在系统浏览器打开" disabled={active.url === 'about:blank'} onClick={() => active.url && openExternal(active.url)}><ExternalLink size={15} /></button>
            <div className="pop-anchor" ref={menuRef}>
              <button className="icon-btn sm" title="更多" onClick={() => setBrowserMenu(!browserMenu)}><MoreHorizontal size={17} /></button>
              {browserMenu && (
                <Popover className="mini-menu" style={{ right: 0, top: 30, width: 200 }}>
                  <button className="menu-item" onClick={() => { setBrowserMenu(false); setReloadTick((t) => t + 1); }}><RefreshCw size={14} />刷新页面</button>
                  <button className="menu-item" onClick={copyLink}><Copy size={14} />复制链接</button>
                  <button className="menu-item" disabled={active.url === 'about:blank'} onClick={() => { setBrowserMenu(false); active.url && openExternal(active.url); }}><ExternalLink size={14} />在系统浏览器打开</button>
                  <div className="menu-sep" />
                  <button className="menu-item danger" onClick={() => { setBrowserMenu(false); closeRightTab(active.id); }}><X size={14} />关闭当前标签页</button>
                </Popover>
              )}
            </div>
          </div>
          <div className="rp-browser-body">{renderBrowser()}</div>
        </>
      ) : (
        <>
          <div className="rp-file-toolbar">
            <FileTypeBadge name={active.name || active.title} size={28} />
            <div className="rp-file-info">
              <div className="rp-file-name ellipsis" title={active.path}>{preview?.name || active.name || active.title}</div>
              <div className="rp-file-meta">
                {preview ? <>{fmtBytes(preview.size)} · {fmtTime(preview.mtime)}{preview.path ? ` · ${preview.path}` : ''}</> : active.path}
              </div>
            </div>
            <div className="rp-file-actions">
              <button className="btn sm" title="用本地应用打开" onClick={() => active.path && revealFile(active.path, 'open')}><ExternalLink size={13} />打开</button>
              <button className="icon-btn sm" title="在文件夹中显示" onClick={() => active.path && revealFile(active.path, 'folder')}><FolderOpen size={15} /></button>
              <button className="icon-btn sm" title="刷新" onClick={() => { setReloadTick((t) => t + 1); }}><RefreshCw size={14} /></button>
              {active.path && <a className="icon-btn sm" title="下载" href={`/api/files/download?path=${encodeURIComponent(active.path)}&name=${encodeURIComponent(active.name || '')}`}><Download size={15} /></a>}
            </div>
          </div>
          <div className="rp-file-body">{renderPreview()}</div>
        </>
      )}
    </aside>
  );
}
