import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus, MessageSquarePlus, Bot, Users, Clock, BookOpen, LayoutGrid, PanelLeftClose, PanelLeftOpen, Search, SlidersHorizontal,
  Bell, Monitor, ChevronRight, ChevronDown, Settings, Palette, Brain, MessageCircle, RefreshCw, LogOut, Pin, PinOff, Pencil, Trash2,
  User, Crown, Gift, Sparkles, Check, X, Mail, FileSpreadsheet, Library, Lightbulb, FolderKanban, Plug, Wrench,
  MoreHorizontal, ArrowUpRight, MonitorSmartphone, Palette as PaletteIcon,
} from 'lucide-react';
import { api, fmtTime, dayLabel, navigate } from '../lib/api';
import { useApp, bus } from '../lib/state';
import { Avatar, FileIcon, Avatar as Av, Modal, Switch } from './ui';
import { DynIcon } from '../lib/icons';
import { PlanModal, InviteModal, GasStationModal, MemoryModal, FeedbackModal, AppearanceModal, CustomMenusModal } from './AccountModals';
import { useHashRoute } from '../lib/api';

const PRIMARY_META: Record<string, { icon: any; label: string; route: string }> = {
  'new-task': { icon: MessageSquarePlus, label: '新建任务', route: 'home' },
  assistant: { icon: Bot, label: '助理', route: 'assistant' },
  experts: { icon: Users, label: '专家·技能·连接器', route: 'experts' },
  scheduled: { icon: Clock, label: '定时任务', route: 'scheduled' },
  library: { icon: BookOpen, label: '资料库', route: 'library' },
  discover: { icon: LayoutGrid, label: '发现', route: 'discover' },
};

const DISCOVER_META: Record<string, { icon: any; label: string; route?: string }> = {
  projects: { icon: FolderKanban, label: '项目', route: 'projects' },
  email: { icon: Mail, label: '我的邮箱', route: 'service/email' },
  'tencent-doc': { icon: FileSpreadsheet, label: '腾讯文档', route: 'service/tencent-doc' },
  ima: { icon: BookOpen, label: 'ima', route: 'service/ima' },
  lexiang: { icon: Library, label: '乐享知识库', route: 'service/lexiang' },
  inspiration: { icon: Lightbulb, label: '灵感', route: 'inspiration' },
};

export function Sidebar() {
  const app = useApp();
  const { boot, sidebarCollapsed, setSidebarCollapsed, toast, confirm, refreshBootstrap, refreshTasks, updateSettings, openTask } = app;
  const { segments } = useHashRoute();
  const [pop, setPop] = useState<'' | 'discover-apps' | 'discover' | 'user' | 'notifications' | 'search' | 'filter' | 'group-new'>('');
  const [search, setSearch] = useState('');
  const [taskFilter, setTaskFilter] = useState<'all' | 'pinned' | 'running'>('all');
  const [taskMenu, setTaskMenu] = useState<string>('');
  const [renameId, setRenameId] = useState(''); const [renameText, setRenameText] = useState('');
  const [modal, setModal] = useState<'' | 'plan' | 'plan-credits' | 'invite' | 'daily' | 'growth' | 'memory' | 'feedback' | 'appearance' | 'menus' | 'newgroup'>('');
  const [slide, setSlide] = useState(0);
  const [newGroupName, setNewGroupName] = useState(''); const [newGroupFolder, setNewGroupFolder] = useState('');
  const [checking, setChecking] = useState(false);

  const account = boot?.account || {};
  const settings = boot?.settings || {};
  const tasks: any[] = boot?.tasks || [];
  const slides: any[] = boot?.slides || [];
  const primary: string[] = settings?.customMenus?.primary || Object.keys(PRIMARY_META);
  const discover: string[] = settings?.customMenus?.discover || Object.keys(DISCOVER_META);
  const apps: any[] = boot?.apps || [];
  const unread = (boot?.notifications || []).filter((n: any) => !n.read).length;

  useEffect(() => {
    if (!slides.length) return;
    const t = setInterval(() => setSlide((s) => (s + 1) % slides.length), 6000);
    return () => clearInterval(t);
  }, [slides.length]);
  useEffect(() => { setPop(''); setTaskMenu(''); }, [segments.join('/')]);

  const displayTasks = useMemo(() => {
    let list = [...tasks].filter((t) => !t.isSubagent);
    if (taskFilter === 'pinned') list = list.filter((t) => t.pinned);
    if (taskFilter === 'running') list = list.filter((t) => t.running);
    if (search.trim()) list = list.filter((t) => (t.title || '').toLowerCase().includes(search.trim().toLowerCase()));
    return list;
  }, [tasks, taskFilter, search]);

  const grouped = useMemo(() => {
    const g: Record<string, any[]> = {};
    for (const t of displayTasks) { const k = dayLabel(t.createdAt); (g[k] ||= []).push(t); }
    return ['今天', '最近 7 天', '最近 30 天', '更早'].filter((k) => g[k]?.length).map((k) => [k, g[k]] as [string, any[]]);
  }, [displayTasks]);

  const newTask = () => {
    window.location.hash = '#/home';
    bus.dispatchEvent(new CustomEvent('new-task'));
  };
  const openRoute = (route: string) => { setPop(''); window.location.hash = `#/${route}`; };

  const togglePin = async (t: any) => {
    try { await api(`/api/tasks/${t.id}`, { method: 'PATCH', body: { pinned: !t.pinned } }); await refreshTasks(); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const removeTask = async (t: any) => {
    const ok = await confirm({ title: '删除任务', message: `确定删除「${t.title}」吗？删除后可在任务列表顶部通过重试恢复对话记录则无法找回。`, confirmText: '删除', danger: true });
    if (!ok) return;
    try { await api(`/api/tasks/${t.id}`, { method: 'DELETE' }); await refreshTasks(); toast('任务已删除', 'success'); if (window.location.hash.includes(t.id)) navigate('home'); }
    catch (e: any) { toast(e.message, 'error'); }
  };
  const saveRename = async (t: any) => {
    if (!renameText.trim()) { setRenameId(''); return; }
    try { await api(`/api/tasks/${t.id}`, { method: 'PATCH', body: { title: renameText.trim() } }); await refreshTasks(); setRenameId(''); }
    catch (e: any) { toast(e.message, 'error'); }
  };

  const markAllRead = async () => { try { await api('/api/notifications/read-all', { method: 'POST', body: {} }); await refreshBootstrap(); } catch {} };
  const readOne = async (n: any) => {
    try { await api(`/api/notifications/${n.id}/read`, { method: 'POST', body: {} }); if (n.taskId) { setPop(''); openTask(n.taskId); } await refreshBootstrap(); } catch {}
  };
  const deleteNotification = async (n: any) => { try { await api(`/api/notifications/${n.id}`, { method: 'DELETE' }); await refreshBootstrap(); } catch {} };

  const checkUpdate = async () => {
    setChecking(true);
    try { const res = await api('/api/update/check'); toast(res.hasUpdate ? `发现新版本 ${res.latest}` : res.message || '当前已是最新版本', 'success'); }
    catch (e: any) { toast(e.message, 'error'); } finally { setChecking(false); }
  };
  const logout = async () => {
    const ok = await confirm({ title: '退出登录', message: '退出后将返回登录页面，本地数据会保留。', confirmText: '退出登录', danger: true });
    if (!ok) return;
    try { await api('/api/logout', { method: 'POST', body: {} }); setPop(''); refreshBootstrap(); } catch (e: any) { toast(e.message, 'error'); }
  };
  const authedApps = apps.map((a) => ({ ...a, id: a.id, name: a.name, icon: a.icon }));
  const discoverList = discover.filter((id) => DISCOVER_META[id] || authedApps.some((a) => a.id === id));
  const createGroup = async () => {
    if (!newGroupName.trim() && !newGroupFolder.trim()) { toast('请输入分组名称或选择文件夹', 'error'); return; }
    try {
      await api('/api/groups', { method: 'POST', body: { name: newGroupName.trim(), folderPath: newGroupFolder.trim() } });
      setNewGroupName(''); setNewGroupFolder(''); setModal(''); await refreshBootstrap(); toast('分组已创建', 'success');
    } catch (e: any) { toast(e.message, 'error'); }
  };

  if (sidebarCollapsed) {
    return (
      <aside className="sidebar sidebar-collapsed">
        <button className="icon-btn" title="展开侧栏" onClick={() => setSidebarCollapsed(false)}><PanelLeftOpen size={18} /></button>
        <button className="icon-btn" title="新建任务" onClick={newTask}><Plus size={18} /></button>
        {primary.filter((p) => p !== 'new-task').map((id) => {
          const m = PRIMARY_META[id]; if (!m) return null;
          const Icon = m.icon;
          return <button key={id} className={`side-rail-btn ${segments[0] === m.route.split('/')[0] ? 'active' : ''}`} title={m.label} onClick={() => openRoute(m.route)}><Icon size={18} /></button>;
        })}
        <div style={{ flex: 1 }} />
        <button className="icon-btn" title="搜索" onClick={() => { setSidebarCollapsed(false); setPop('search'); }}><Search size={18} /></button>
        <button className="icon-btn side-avatar" title={account.name || '用户'} onClick={() => { setSidebarCollapsed(false); setPop('user'); }}>
          {account.avatar ? <img src={account.avatar} alt="" /> : <span>{(account.name || 'A')[0]}</span>}
        </button>
      </aside>
    );
  }

  return (
    <>
      <aside className="sidebar">
        <div className="sidebar-top">
          <div className="window-dots">
            <button className="icon-btn sm" title="收起侧栏" onClick={() => setSidebarCollapsed(true)}><PanelLeftClose size={17} /></button>
            <button className="icon-btn sm" title="搜索任务" onClick={() => setPop(pop === 'search' ? '' : 'search')}><Search size={16} /></button>
            <button className="icon-btn sm" title="筛选任务" onClick={() => setPop(pop === 'filter' ? '' : 'filter')}><SlidersHorizontal size={15} /></button>
          </div>
          <div className="brand-row">
            <div className="brand" onClick={() => openRoute('home')}>
              <span className="brand-name">OpenBuddy</span>
              <span className="brand-version">{boot?.version || '1.0.0'}</span>
            </div>
            <div className="pop-anchor">
              <button className="discover-apps-btn" onClick={() => setPop(pop === 'discover-apps' ? '' : 'discover-apps')}>发现应用 <ChevronDown size={12} /></button>
              {pop === 'discover-apps' && (
                <div className="popover mini-menu" style={{ position: 'absolute', top: 34, left: 0, width: 190, zIndex: 60 }}>
                  <div className="pop-title">发现应用</div>
                  <button className="menu-item" onClick={() => { setPop(''); openRoute('experts?tab=experts'); }}><Users size={15} />专家</button>
                  <button className="menu-item" onClick={() => { setPop(''); openRoute('experts?tab=skills'); }}><Sparkles size={15} />技能</button>
                  <button className="menu-item" onClick={() => { setPop(''); openRoute('experts?tab=connectors'); }}><Plug size={15} />连接器</button>
                  <button className="menu-item" onClick={() => { setPop(''); openRoute('discover'); }}><LayoutGrid size={15} />应用广场</button>
                  <div className="menu-sep" />
                  <button className="menu-item" onClick={() => { setPop(''); setModal('menus'); }}><SlidersHorizontal size={15} />自定义菜单</button>
                </div>
              )}
            </div>
          </div>
        </div>

        {pop === 'search' && (
          <div className="sidebar-search-box">
            <div className="search-box" style={{ padding: '0 10px' }}>
              <Search size={15} />
              <input autoFocus placeholder="搜索任务、专家、技能、资料…" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { setPop(''); setSearch(''); } }} />
              {search && <button className="icon-btn sm" onClick={() => setSearch('')}><X size={13} /></button>}
            </div>
          </div>
        )}
        {pop === 'filter' && (
          <div className="sidebar-search-box">
            <div className="chip-row" style={{ marginBottom: 0 }}>
              {([['all', '全部'], ['pinned', '已置顶'], ['running', '运行中']] as const).map(([k, l]) => (
                <button key={k} className={`filter-chip ${taskFilter === k ? 'active' : ''}`} onClick={() => { setTaskFilter(k); setPop(''); }}>{l}</button>
              ))}
            </div>
          </div>
        )}

        <nav className="side-nav">
          {primary.map((id) => {
            const m = PRIMARY_META[id]; if (!m) return null;
            const Icon = m.icon;
            const active = id === 'new-task' ? segments[0] === 'home' || segments.length === 0 : segments[0] === m.route.split('/')[0] || (id === 'experts' && segments[0] === 'experts');
            if (id === 'discover') {
              const activeD = segments[0] === 'discover' || segments[0] === 'projects' || segments[0] === 'service' || segments[0] === 'inspiration';
              return (
                <div key={id} className="pop-anchor">
                  <button className={`side-item ${activeD ? 'active' : ''}`} onClick={() => setPop(pop === 'discover' ? '' : 'discover')}>
                    <LayoutGrid size={17} /><span>{m.label}</span><span className="side-chevron"><ChevronLeftSmall /></span>
                  </button>
                  {pop === 'discover' && (
                    <div className="side-submenu">
                      {discoverList.map((did) => {
                        const dm = DISCOVER_META[did];
                        const appItem = authedApps.find((a) => a.id === did);
                        const Icon2 = dm?.icon || (() => <DynIcon name={appItem?.icon} size={15} />);
                        return (
                          <button key={did} className="menu-item" onClick={() => { setPop(''); openRoute(dm?.route || 'discover'); }}>
                            <Icon2 size={15} />{dm?.label || appItem?.name}
                            {dm?.label === '项目' && <span className="tag" style={{ marginLeft: 'auto', fontSize: 10 }}>BETA</span>}
                          </button>
                        );
                      })}
                      <div className="menu-sep" />
                      <button className="menu-item" onClick={() => { setPop(''); setModal('menus'); }}><SlidersHorizontal size={15} />自定义菜单</button>
                    </div>
                  )}
                </div>
              );
            }
            return (
              <button key={id} className={`side-item ${active ? 'active' : ''}`} onClick={() => id === 'new-task' ? newTask() : openRoute(m.route)}>
                <Icon size={17} /><span>{m.label}</span>
                {id === 'assistant' && <span className="beta-badge">BETA</span>}
                {id === 'discover' && <span className="red-dot" />}
                {id === 'experts' && <ChevronRight size={15} style={{ marginLeft: 'auto', color: 'var(--muted)' }} />}
              </button>
            );
          })}
        </nav>

        <div className="task-list-area">
          {displayTasks.length === 0 ? (
            <div className="task-empty">
              <div className="te-title">暂无任务</div>
              <div className="te-sub">点击上方按钮开始新任务</div>
            </div>
          ) : (
            <div className="task-list">
              {grouped.map(([label, list]) => (
                <div key={label} className="task-group">
                  <div className="task-group-label">{label}</div>
                  {list.map((t) => (
                    <div key={t.id} className={`task-item ${segments[0] === 'task' && segments[1] === t.id ? 'active' : ''}`} onContextMenu={(e) => { e.preventDefault(); setTaskMenu(t.id); }}>
                      {renameId === t.id ? (
                        <input className="task-rename" autoFocus value={renameText} onChange={(e) => setRenameText(e.target.value)}
                          onBlur={() => saveRename(t)} onKeyDown={(e) => { if (e.key === 'Enter') saveRename(t); if (e.key === 'Escape') setRenameId(''); }} onClick={(e) => e.stopPropagation()} />
                      ) : (
                        <button className="task-main" onClick={() => { setTaskMenu(''); openTask(t.id); }} title={t.title}>
                          {t.pinned ? <Pin size={12} className="task-pin" /> : <span className={`task-status-dot ${t.running ? 'running' : t.status === 'failed' ? 'failed' : ''}`} />}
                          <span className="task-title ellipsis">{t.title || '新任务'}</span>
                          {t.running && <span className="mini-spinner" />}
                          <button className="task-more" title="更多" onClick={(e) => { e.stopPropagation(); setTaskMenu(taskMenu === t.id ? '' : t.id); }}><MoreHorizontal size={15} /></button>
                        </button>
                      )}
                      {taskMenu === t.id && (
                        <div className="popover task-menu-pop" onClick={(e) => e.stopPropagation()}>
                          <button className="menu-item" onClick={() => { togglePin(t); setTaskMenu(''); }}>{t.pinned ? <PinOff size={14} /> : <Pin size={14} />}{t.pinned ? '取消置顶' : '置顶'}</button>
                          <button className="menu-item" onClick={() => { setRenameId(t.id); setRenameText(t.title || ''); setTaskMenu(''); }}><Pencil size={14} />重命名</button>
                          <button className="menu-item" onClick={() => { setTaskMenu(''); openTask(t.id); }}><ArrowUpRight size={14} />打开</button>
                          <div className="menu-sep" />
                          <button className="menu-item danger" onClick={() => { removeTask(t); setTaskMenu(''); }}><Trash2 size={14} />删除</button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>

        {slides.length > 0 && !settings?.ui?.promoDismissed && (
          <div className="promo-card">
            <div className="promo-title">{slides[slide]?.title}</div>
            <div className="promo-desc">{slides[slide]?.desc}</div>
            <div className="promo-foot">
              <div className="promo-dots">
                {slides.map((_, i) => <span key={i} className={`promo-dot ${i === slide ? 'active' : ''}`} onClick={() => setSlide(i)} />)}
              </div>
              <button className="promo-cta" onClick={() => {
                const act = slides[slide]?.action;
                if (act === 'invite') setModal('invite');
                else if (act === 'daily') setModal('daily');
                else if (act === 'buddy-one') openRoute('settings/plan');
                else setModal('invite');
              }}>{slides[slide]?.cta || '查看'}</button>
            </div>
          </div>
        )}

        <div className="sidebar-footer">
          <div className="pop-anchor" style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <button className="user-btn" onClick={() => setPop(pop === 'user' ? '' : 'user')}>
              <Avatar src={account.avatar} name={account.name || 'A'} size="sm" />
              <span className="user-name">{account.name || '用户'}</span>
            </button>
          </div>
          <div className="footer-icons">
            <div className="pop-anchor">
              <button className="icon-btn sm" title="通知" onClick={() => setPop(pop === 'notifications' ? '' : 'notifications')}>
                <Bell size={17} />
                {unread > 0 && <span className="bell-badge">{unread > 99 ? '99+' : unread}</span>}
              </button>
              {pop === 'notifications' && (
                <div className="popover notif-pop">
                  <div className="pop-head"><span>通知</span><button className="link-btn" onClick={markAllRead}>全部已读</button></div>
                  <div className="notif-list">
                    {(boot?.notifications || []).length === 0 && <div className="empty-hint">暂无通知</div>}
                    {(boot?.notifications || []).map((n: any) => (
                      <div key={n.id} className={`notif-item ${n.read ? '' : 'unread'}`}>
                        <div className="notif-main" onClick={() => readOne(n)}>
                          <div className="notif-title">{n.title}</div>
                          <div className="notif-body">{n.body}</div>
                          <div className="notif-time">{fmtTime(n.createdAt)}</div>
                        </div>
                        <button className="icon-btn sm" onClick={() => deleteNotification(n)} title="删除"><X size={13} /></button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <button className="icon-btn sm" title="打开侧边浏览器 / 文件预览面板" onClick={() => bus.dispatchEvent(new CustomEvent('right-panel-show'))}>
              <Monitor size={17} />
            </button>
          </div>
        </div>

        {pop === 'user' && (
          <div className="user-pop-inline">
            <div className="user-pop-head">
              <Avatar src={account.avatar} name={account.name || 'A'} size="lg" />
              <div><div style={{ fontWeight: 650 }}>{account.name || '用户'}</div><div className="muted" style={{ fontSize: 11.5 }}>{account.phone || '本地账号'}</div></div>
            </div>
            <div className="plan-card-mini">
              <div><div className="muted" style={{ fontSize: 11.5 }}>套餐</div><div style={{ fontWeight: 650, fontSize: 13 }}>{account.plan || '体验版'}</div></div>
              <div><div className="muted" style={{ fontSize: 11.5 }}>积分余额</div><div style={{ fontWeight: 650, fontSize: 13 }}>{account.credits ?? 0}</div></div>
              <button className="btn dark sm" onClick={() => { setPop(''); setModal('plan'); }}>升级套餐</button>
              <button className="btn sm" onClick={() => { setPop(''); setModal('plan-credits'); }}>购买积分</button>
            </div>
            <div className="user-pop-list">
              <button className="menu-item" onClick={() => { setPop(''); openRoute('settings/plan'); }}><Gift size={15} /><span>OpenBuddy 加油站</span></button>
              <button className="menu-item" onClick={() => { setPop(''); setModal('invite'); }}><Users size={15} /><span>去邀约</span><span className="menu-hint">最高得 650 积分/人</span><ChevronRight size={13} /></button>
              <button className="menu-item" onClick={() => { setPop(''); setModal('growth'); }}><Sparkles size={15} /><span>成长计划</span><span className="menu-hint">连登抽取 Buddy 周边</span><ChevronRight size={13} /></button>
              <div className="menu-sep" />
              <button className="menu-item" onClick={() => { setPop(''); app.openSettings('general'); }}><Settings size={15} /><span>设置</span><span className="menu-hint">⌘,</span></button>
              <button className="menu-item" onClick={() => { setPop(''); setModal('appearance'); }}><Palette size={15} /><span>外观</span><span className="menu-hint green-dot">外观上新</span><ChevronRight size={13} /></button>
              <button className="menu-item" onClick={() => { setPop(''); setModal('memory'); }}><Brain size={15} /><span>记忆与进化</span></button>
              <button className="menu-item" onClick={() => { setPop(''); setModal('feedback'); }}><MessageCircle size={15} /><span>意见反馈</span></button>
              <button className="menu-item" onClick={checkUpdate} disabled={checking}><RefreshCw size={15} className={checking ? 'spin' : ''} /><span>检查更新</span><span className="menu-hint">V{boot?.version || '1.0.0'}</span></button>
              <div className="menu-sep" />
              <button className="menu-item danger" onClick={logout}><LogOut size={15} /><span>退出登录</span></button>
            </div>
          </div>
        )}
      </aside>

      {pop !== '' && <div className="transparent-overlay" onClick={() => { setPop(''); setTaskMenu(''); }} />}
      {taskMenu && <div className="transparent-overlay" onClick={() => setTaskMenu('')} />}

      {modal === 'plan' && <PlanModal initialTab="plans" onClose={() => setModal('')} />}
      {modal === 'plan-credits' && <PlanModal initialTab="credits" onClose={() => setModal('')} />}
      {modal === 'invite' && <InviteModal onClose={() => setModal('')} />}
      {modal === 'daily' && <GasStationModal initialTab="daily" onClose={() => setModal('')} />}
      {modal === 'growth' && <GasStationModal initialTab="growth" onClose={() => setModal('')} />}
      {modal === 'memory' && <MemoryModal onClose={() => setModal('')} />}
      {modal === 'feedback' && <FeedbackModal onClose={() => setModal('')} />}
      {modal === 'appearance' && <AppearanceModal onClose={() => setModal('')} />}
      {modal === 'menus' && <CustomMenusModal onClose={() => setModal('')} />}
      {modal === 'newgroup' && (
        <Modal title="新建分组" onClose={() => setModal('')} footer={(
          <>
            <button className="btn" onClick={() => setModal('')}>取消</button>
            <button className="btn primary" onClick={createGroup}>创建分组</button>
          </>
        )}>
          <div className="field">
            <label className="field-label">分组名称</label>
            <input className="input" autoFocus placeholder="例如：合同审查项目" value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)} />
          </div>
          <div className="field">
            <label className="field-label">关联本地文件夹（选填）</label>
            <input className="input" placeholder="留空则不关联；填写绝对路径即可自动绑定工作区" value={newGroupFolder} onChange={(e) => setNewGroupFolder(e.target.value)} />
            <div className="field-hint">分组关联文件夹后，新建任务时会自动使用该文件夹作为工作区。</div>
          </div>
        </Modal>
      )}
    </>
  );
}

function ChevronLeftSmall() {
  return <ChevronRight size={15} style={{ color: 'var(--muted)' }} />;
}
