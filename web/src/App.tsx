import React, { useEffect, useMemo, useState } from 'react';
import { AppProvider, useApp } from './lib/state';
import { navigate } from './lib/api';
import { Login } from './components/Login';
import { Sidebar } from './components/Sidebar';
import { Home } from './components/Home';
import { TaskView } from './components/TaskView';
import { RightPanel } from './components/RightPanel';
import { ExpertsPage } from './components/ExpertsPage';
import { ScheduledPage } from './components/ScheduledPage';
import { LibraryPage } from './components/LibraryPage';
import { DiscoverPage, NotFoundPage } from './components/DiscoverPage';
import { ProjectsPage } from './components/ProjectsPage';
import { ServicesPage, InspirationPage, DiscoverAppPage } from './components/ServicesPage';
import { SettingsPage } from './components/SettingsPage';
import { AssistantPage } from './components/AssistantPage';
import { SharePage } from './components/SharePages';
import { SharedLibraryPage } from './components/LibraryPage';
import { InviteLanding } from './components/AccountModals';

function parseHash() {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [pathPart, queryPart] = raw.split('?');
  const segments = (pathPart || '').split('/').filter(Boolean);
  const query: Record<string, string> = {};
  if (queryPart) new URLSearchParams(queryPart).forEach((v, k) => { query[k] = v; });
  return { segments, query, raw };
}

function Splash() {
  return (
    <div className="app-loading">
      <div className="app-loading-logo">OpenBuddy</div>
      <div className="app-loading-bar"><span /></div>
    </div>
  );
}

function Root() {
  const { boot, sidebarCollapsed, rightOpen, rightTabs, rightActive } = useApp();
  const [route, setRoute] = useState(parseHash());
  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  // 应用外观设置
  useEffect(() => {
    const s = boot?.settings?.appearance || {};
    const g = boot?.settings?.general || {};
    const theme = s.theme === 'system' ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : (s.theme || 'light');
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.skin = s.skin || 'default';
    document.documentElement.dataset.fontSize = String(g.fontSize || 3);
    if (s.accent && s.accent !== '#0a84ff') document.documentElement.style.setProperty('--brand', s.accent);
    else document.documentElement.style.removeProperty('--brand');
  }, [boot?.settings?.appearance, boot?.settings?.general?.fontSize]);
  useEffect(() => {
    if (!boot?.session?.loggedIn) return;
    const mode = boot?.settings?.conversation?.toolDisplay;
    document.documentElement.dataset.toolDisplay = mode || 'concise';
  }, [boot?.session?.loggedIn, boot?.settings?.conversation?.toolDisplay]);

  const { segments, query } = route;
  const seg0 = segments[0] || '';

  // 公开分享页（无需登录）
  if (seg0 === 'share' && segments[1]) return <SharePage id={segments[1]} />;
  if (seg0 === 'share-library' && segments[1]) return <SharedLibraryPage token={segments[1]} />;
  if (seg0 === 'invite' && segments[1]) return <InviteLanding code={segments[1]} />;

  if (!boot) return <Splash />;
  if (!boot?.session?.loggedIn) {
    return <Login onLoggedIn={() => { if (!window.location.hash || window.location.hash === '#/') navigate('home', true); }} />;
  }

  if (seg0 === 'settings') {
    const tab = segments[1] || query.tab || 'general';
    return <SettingsPage initialTab={tab} />;
  }

  let page: React.ReactNode = null;
  switch (seg0) {
    case '':
    case 'home': page = <Home />; break;
    case 'task': page = <TaskView taskId={segments[1] || ''} />; break;
    case 'experts': page = <ExpertsPage initialTab={query.tab || 'experts'} />; break;
    case 'scheduled': page = <ScheduledPage />; break;
    case 'library': page = <LibraryPage />; break;
    case 'discover': page = <DiscoverPage />; break;
    case 'projects': page = <ProjectsPage />; break;
    case 'service': page = <ServicesPage id={segments[1] || ''} />; break;
    case 'inspiration': page = <InspirationPage />; break;
    case 'discover-app': page = <DiscoverAppPage id={segments[1] || ''} />; break;
    case 'assistant': page = <AssistantPage />; break;
    default: page = <NotFoundPage />;
  }
  const hideSidebar = false;
  return (
    <div className="app-shell">
      {!hideSidebar && <Sidebar />}
      <div className="app-main-outer">
        <div className="app-main">{page}</div>
        {rightOpen && rightTabs.length > 0 && <RightPanel />}
      </div>
    </div>
  );
}

export default function App() {
  return <AppProvider><Root /></AppProvider>;
}
