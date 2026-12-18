// OpenBuddy Electron 主进程：内置本地服务、加载 Web 界面、桥接系统能力
const { app, BrowserWindow, dialog, ipcMain, shell, Menu, nativeTheme } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const WEB_DIST = path.join(ROOT, 'web', 'dist');
let mainWindow = null;
let serverHandle = null;
let schedulerModule = null;

app.setName('OpenBuddy');

function createWindow(url) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'OpenBuddy',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#191919' : '#ffffff',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: process.platform === 'darwin' ? { x: 14, y: 14 } : undefined,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => { mainWindow = null; });

  // 新窗口 / target=_blank 链接：外部地址用系统浏览器打开，站内地址留在应用内
  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    try {
      const u = new URL(target);
      if (u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'mailto:') {
        if (target.startsWith(url)) return { action: 'allow', overrideBrowserWindowOptions: { width: 1200, height: 800 } };
        shell.openExternal(target).catch(() => {});
        return { action: 'deny' };
      }
    } catch {}
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, target) => {
    if (!target.startsWith(url) && !target.startsWith('file:')) {
      event.preventDefault();
      if (/^https?:\/\//i.test(target)) shell.openExternal(target).catch(() => {});
    }
  });

  mainWindow.loadURL(url).catch((err) => {
    dialog.showErrorBox('OpenBuddy 启动失败', `界面加载失败：${err?.message || err}`);
  });
}

function applyMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{
      label: 'OpenBuddy',
      submenu: [
        { label: '关于 OpenBuddy', click: () => mainWindow?.webContents.executeJavaScript("location.hash='#/settings/about'") },
        { type: 'separator' },
        { role: 'hide', label: '隐藏 OpenBuddy' },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '全部显示' },
        { type: 'separator' },
        { role: 'quit', label: '退出 OpenBuddy' },
      ],
    }] : []),
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' }, { role: 'redo', label: '重做' }, { type: 'separator' },
        { role: 'cut', label: '剪切' }, { role: 'copy', label: '复制' }, { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '视图',
      submenu: [
        { label: '设置', accelerator: 'CmdOrCtrl+,', click: () => mainWindow?.webContents.executeJavaScript("location.hash='#/settings/general'") },
        { type: 'separator' },
        { role: 'reload', label: '重新加载' }, { role: 'forceReload', label: '强制重新加载' },
        { role: 'toggleDevTools', label: '开发者工具' },
        { type: 'separator' },
        { role: 'resetZoom', label: '实际大小' }, { role: 'zoomIn', label: '放大' }, { role: 'zoomOut', label: '缩小' },
        { type: 'separator' }, { role: 'togglefullscreen', label: '切换全屏' },
      ],
    },
    {
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化' }, { role: 'zoom', label: '缩放' },
        ...(isMac ? [{ type: 'separator' }, { role: 'front', label: '前置全部窗口' }] : [{ role: 'close', label: '关闭' }]),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function boot() {
  // 以 0 端口启动，系统自动分配空闲端口，避免与本机其他服务冲突
  const { startServer } = await import(pathToFileURL(path.join(ROOT, 'server', 'index.js')).href);
  serverHandle = await startServer({ port: 0, host: '127.0.0.1' });
  try {
    schedulerModule = await import(pathToFileURL(path.join(ROOT, 'server', 'lib', 'scheduler.js')).href);
    schedulerModule.startScheduler();
  } catch (e) {
    console.warn('[OpenBuddy] 定时任务调度启动失败：', e?.message || e);
  }
  return serverHandle.url;
}

// 单实例锁
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    if (!fs.existsSync(path.join(WEB_DIST, 'index.html'))) {
      dialog.showErrorBox(
        'OpenBuddy 尚未构建界面',
        '找不到 web/dist/index.html。\n\n请先在项目目录执行：\n  npm install\n  npm run build:web\n然后再启动应用。'
      );
      app.quit();
      return;
    }
    try {
      const url = await boot();
      applyMenu();
      createWindow(url);
    } catch (e) {
      dialog.showErrorBox('OpenBuddy 启动失败', String(e?.stack || e));
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && serverHandle) createWindow(serverHandle.url);
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    try { schedulerModule?.stopScheduler?.(); } catch {}
    try { serverHandle?.server?.close?.(); } catch {}
  });
}

ipcMain.handle('dialog:choose-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '选择文件夹',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths?.length) return null;
  return result.filePaths[0];
});

ipcMain.handle('app:info', () => ({
  name: 'OpenBuddy',
  version: app.getVersion(),
  platform: process.platform,
  arch: process.arch,
  electron: process.versions.electron,
  chrome: process.versions.chrome,
  node: process.versions.node,
  dataHome: path.join(require('node:os').homedir(), '.openbuddy'),
}));

ipcMain.handle('app:open-external', async (_event, url) => {
  if (typeof url !== 'string' || !/^(https?:|mailto:)/i.test(url)) return false;
  await shell.openExternal(url);
  return true;
});

ipcMain.handle('app:reveal-path', async (_event, p) => {
  if (typeof p !== 'string' || !p) return false;
  if (fs.existsSync(p)) {
    shell.showItemInFolder(p);
    return true;
  }
  return false;
});

ipcMain.on('app:open-settings', (_event, tab) => {
  if (!mainWindow) return;
  const safeTab = typeof tab === 'string' && /^[a-z-]+$/.test(tab) ? tab : 'general';
  mainWindow.webContents.executeJavaScript(`location.hash='#/settings/${safeTab}'`).catch(() => {});
});
