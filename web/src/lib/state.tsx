import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, navigate } from './api';
import { Modal } from '../components/ui';

export const bus = new EventTarget();

type Toast = { id: number; message: string; kind: 'info' | 'error' | 'success' };
type ConfirmOpts = { title: string; message?: string; confirmText?: string; cancelText?: string; danger?: boolean };
type RightTab = { id: string; type: 'browser' | 'file'; title: string; url?: string; path?: string; name?: string };

type Ctx = {
  boot: any;
  setBoot: React.Dispatch<React.SetStateAction<any>>;
  refreshBootstrap: () => Promise<void>;
  toast: (message: string, kind?: 'info' | 'error' | 'success') => void;
  confirm: (opts: ConfirmOpts) => Promise<boolean>;
  updateSettings: (patch: any) => Promise<any>;
  rightTabs: RightTab[];
  rightActive: string | null;
  rightOpen: boolean;
  setRightOpen: (v: boolean) => void;
  setRightActive: (id: string | null) => void;
  openFilePanel: (file: { path: string; name?: string; kind?: string; query?: string }) => void;
  openBrowserPanel: (url: string, title?: string) => void;
  updateRightTab: (id: string, patch: Partial<RightTab>) => void;
  closeRightTab: (id: string) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (v: boolean) => void;
  openSettings: (tab?: string) => void;
  openTask: (id: string) => void;
  refreshTasks: () => Promise<void>;
};

const AppContext = createContext<Ctx | null>(null);
export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('context missing');
  return ctx;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [boot, setBoot] = useState<any>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirmState, setConfirmState] = useState<{ opts: ConfirmOpts; resolve: (v: boolean) => void } | null>(null);
  const [rightTabs, setRightTabs] = useState<RightTab[]>([]);
  const [rightActive, setRightActive] = useState<string | null>(null);
  const [rightOpen, setRightOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const bootRef = useRef<any>(null);
  bootRef.current = boot;
  const toastId = useRef(0);

  const toast = useCallback((message: string, kind: 'info' | 'error' | 'success' = 'info') => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 4200 : 2600);
  }, []);

  const refreshBootstrap = useCallback(async () => {
    try {
      const data = await api('/api/bootstrap');
      setBoot(data);
    } catch (e) {
      // 服务不可用等异常：给出最小启动态，避免永远停留在加载页
      setBoot((b: any) => b || { ok: false, session: { loggedIn: false }, settings: {}, tasks: [] });
    }
  }, []);

  useEffect(() => { refreshBootstrap(); }, [refreshBootstrap]);

  const refreshTasks = useCallback(async () => {
    try {
      const data = await api('/api/tasks');
      setBoot((b: any) => b ? { ...b, tasks: data.tasks || [] } : b);
    } catch {}
  }, []);

  const confirm = useCallback((opts: ConfirmOpts) => {
    return new Promise<boolean>((resolve) => {
      setConfirmState({ opts, resolve });
    });
  }, []);

  const updateSettings = useCallback(async (patch: any) => {
    const res = await api('/api/settings', { method: 'PATCH', body: patch });
    setBoot((b: any) => b ? { ...b, settings: res.settings } : b);
    return res.settings;
  }, []);

  const openSettings = useCallback((tab = 'general') => {
    const preload = (window as any).openbuddy;
    if (preload?.openSettings) {
      preload.openSettings(tab);
    } else {
      navigate(`settings/${tab}`);
    }
  }, []);

  const openTask = useCallback((id: string) => navigate(`task/${id}`), []);

  const openFilePanel = useCallback((file: { path: string; name?: string; kind?: string; query?: string }) => {
    const id = `file:${file.path}`;
    setRightTabs((tabs) => {
      if (tabs.some((t) => t.id === id)) return tabs;
      return [...tabs, { id, type: 'file', title: file.name || file.path.split('/').pop() || '文件', path: file.path, name: file.name }];
    });
    setRightActive(id);
    setRightOpen(true);
  }, []);

  const openBrowserPanel = useCallback((url: string, title?: string) => {
    let u = String(url || '').trim();
    if (!u) return;
    if (u !== 'about:blank' && !/^[a-z]+:\/\//i.test(u)) u = `https://${u}`;
    const isBlank = u === 'about:blank';
    const id = isBlank ? `browser:blank:${Date.now()}` : `browser:${u}`;
    setRightTabs((tabs) => {
      if (!isBlank && tabs.some((t) => t.id === id)) return tabs;
      return [...tabs, { id, type: 'browser', title: title || (isBlank ? '新标签页' : u.replace(/^https?:\/\//, '').slice(0, 40)), url: u }];
    });
    setRightActive(id);
    setRightOpen(true);
  }, []);

  const updateRightTab = useCallback((id: string, patch: Partial<RightTab>) => {
    setRightTabs((tabs) => tabs.map((t) => t.id === id ? { ...t, ...patch } : t));
  }, []);

  const closeRightTab = useCallback((id: string) => {
    setRightTabs((tabs) => {
      const idx = tabs.findIndex((t) => t.id === id);
      const next = tabs.filter((t) => t.id !== id);
      setRightActive((cur) => {
        if (cur !== id) return cur;
        if (!next.length) { setRightOpen(false); return null; }
        return next[Math.max(0, idx - 1)]?.id || next[0].id;
      });
      return next;
    });
  }, []);

  // SSE connection (created by App when logged in; provider stays mounted)
  useEffect(() => {
    let es: EventSource | null = null;
    let closed = false;
    const handler = (type: string) => (ev: MessageEvent) => {
      let data: any = {};
      try { data = JSON.parse(ev.data || '{}'); } catch {}
      bus.dispatchEvent(new CustomEvent(type, { detail: data }));
      switch (type) {
        case 'settings-updated':
          if (data.settings) setBoot((b: any) => b ? { ...b, settings: data.settings } : b);
          else api('/api/bootstrap').then(setBoot).catch(() => {});
          break;
        case 'session-updated':
          if (data.loggedIn === false) setBoot((b: any) => b ? { ...b, session: { ...(b.session || {}), loggedIn: false } } : b);
          refreshBootstrap();
          break;
        case 'account-updated':
        case 'notifications-updated':
          refreshBootstrap();
          break;
        case 'models-updated':
          if (data.models) setBoot((b: any) => b ? { ...b, models: data.models } : b);
          break;
        case 'task-upserted':
          refreshTasks();
          break;
        case 'task-updated': {
          const task = data.task;
          if (task) {
            setBoot((b: any) => {
              if (!b) return b;
              const list = b.tasks || [];
              const exists = list.some((t: any) => t.id === task.id);
              const summary = {
                id: task.id, title: task.title, category: task.category, workspace: task.workspace, model: task.model,
                planMode: task.planMode, restricted: task.restricted, trustStatus: task.trustStatus, groupId: task.groupId,
                expertId: task.expertId, skillIds: task.skillIds, connectorIds: task.connectorIds, pinned: task.pinned,
                createdAt: task.createdAt, updatedAt: task.updatedAt, messageCount: (task.messages || []).length,
                artifactCount: (task.artifacts || []).length, changeCount: (task.changes || []).length, running: !!task.running,
                status: task.status, usage: task.usage, isSubagent: !!task.isSubagent, parentTaskId: task.parentTaskId,
                scheduledId: task.scheduledId,
              };
              let tasks = exists ? list.map((t: any) => t.id === task.id ? { ...t, ...summary } : t) : [summary, ...list];
              tasks = [...tasks].sort((a: any, x: any) => (x.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || new Date(x.updatedAt || x.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
              return { ...b, tasks };
            });
          } else refreshTasks();
          break;
        }
        case 'groups-updated':
          setBoot((b: any) => b ? { ...b, groups: data.groups || [] } : b);
          break;
        case 'experts-updated': api('/api/experts').then((r) => setBoot((b: any) => b ? { ...b, experts: r.experts || [] } : b)).catch(() => {}); break;
        case 'skills-updated': api('/api/skills').then((r) => setBoot((b: any) => b ? { ...b, skills: r.skills || [] } : b)).catch(() => {}); break;
        case 'connectors-updated': api('/api/connectors').then((r) => setBoot((b: any) => b ? { ...b, connectors: r.connectors || [] } : b)).catch(() => {}); break;
        case 'library-updated': api('/api/library').then((r) => setBoot((b: any) => b ? { ...b, library: r.items || r.library || [] } : b)).catch(() => {}); break;
        case 'scheduled-updated':
          if (data.scheduled) setBoot((b: any) => b ? { ...b, scheduled: data.scheduled } : b);
          else api('/api/scheduled').then((r) => setBoot((b: any) => b ? { ...b, scheduled: r.scheduled || [] } : b)).catch(() => {});
          break;
        case 'memory-updated':
          if (data.memory) setBoot((b: any) => b ? { ...b, memory: data.memory } : b);
          else api('/api/memory').then((r) => setBoot((b: any) => b ? { ...b, memory: r.memory } : b)).catch(() => {});
          break;
        case 'apps-updated': setBoot((b: any) => b ? { ...b, apps: data.apps || [] } : b); break;
        case 'projects-updated': setBoot((b: any) => b ? { ...b, projects: data.projects || [] } : b); break;
        case 'services-updated':
          setBoot((b: any) => b ? { ...b, settings: { ...b.settings, services: data.services || b.settings.services } } : b);
          break;
        case 'shares-updated': api('/api/bootstrap').then((d) => setBoot((b: any) => b ? { ...b, shares: d.shares || [] } : b)).catch(() => {}); break;
        case 'tasks-cleared': refreshTasks(); break;
        default: break;
      }
    };
    const types = ['session-updated', 'settings-updated', 'account-updated', 'models-updated', 'task-upserted', 'task-updated', 'task-delta', 'task-tool', 'task-stopping', 'groups-updated', 'experts-updated', 'skills-updated', 'connectors-updated', 'library-updated', 'scheduled-updated', 'memory-updated', 'notifications-updated', 'apps-updated', 'projects-updated', 'services-updated', 'shares-updated', 'feedback-updated', 'tasks-cleared', 'approval-request', 'approval-resolved', 'open-browser'];
    const connect = () => {
      if (closed) return;
      es = new EventSource('/api/events');
      types.forEach((t) => es!.addEventListener(t, handler(t) as EventListener));
      es.onerror = () => {
        // EventSource auto-reconnects; if closed by browser, recreate shortly
        if (es && es.readyState === EventSource.CLOSED && !closed) {
          setTimeout(connect, 2500);
        }
      };
    };
    connect();
    return () => { closed = true; es?.close(); };
  }, [refreshBootstrap, refreshTasks]);

  const value = useMemo<Ctx>(() => ({
    boot, setBoot, refreshBootstrap, toast, confirm, updateSettings,
    rightTabs, rightActive, rightOpen, setRightOpen, setRightActive, openFilePanel, openBrowserPanel, updateRightTab, closeRightTab,
    sidebarCollapsed, setSidebarCollapsed, openSettings, openTask, refreshTasks,
  }), [boot, refreshBootstrap, toast, confirm, updateSettings, rightTabs, rightActive, rightOpen, openFilePanel, openBrowserPanel, updateRightTab, closeRightTab, sidebarCollapsed, openSettings, openTask, refreshTasks]);

  return (
    <AppContext.Provider value={value}>
      {children}
      <div className="toast-host">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.message}</div>)}
      </div>
      {confirmState && (
        <Modal
          title={confirmState.opts.title}
          size="sm"
          onClose={() => { confirmState.resolve(false); setConfirmState(null); }}
          footer={(
            <>
              <button className="btn" onClick={() => { confirmState.resolve(false); setConfirmState(null); }}>{confirmState.opts.cancelText || '取消'}</button>
              <button className={`btn ${confirmState.opts.danger ? 'danger' : 'primary'}`} onClick={() => { confirmState.resolve(true); setConfirmState(null); }}>{confirmState.opts.confirmText || '确定'}</button>
            </>
          )}
        >
          {confirmState.opts.message && <div style={{ fontSize: 13.5, color: 'var(--text-2)', lineHeight: 1.7 }}>{confirmState.opts.message}</div>}
        </Modal>
      )}
    </AppContext.Provider>
  );
}
