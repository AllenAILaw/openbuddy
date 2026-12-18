// OpenBuddy Electron 预加载脚本：以最小权限向页面暴露桌面能力
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('openbuddy', {
  isDesktop: true,
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },
  chooseFolder: () => ipcRenderer.invoke('dialog:choose-folder'),
  openSettings: (tab = 'general') => ipcRenderer.send('app:open-settings', tab),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  revealPath: (p) => ipcRenderer.invoke('app:reveal-path', p),
  appInfo: () => ipcRenderer.invoke('app:info'),
  onNavigate: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, hash) => {
      if (typeof hash === 'string') callback(hash);
    };
    ipcRenderer.on('navigate', listener);
    return () => ipcRenderer.removeListener('navigate', listener);
  },
});
