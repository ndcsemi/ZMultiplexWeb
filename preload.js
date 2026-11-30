const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  clearPartition: (p) => ipcRenderer.invoke('clear-partition', p),
  cleanupPartitions: (ids) => ipcRenderer.invoke('cleanup-partitions', ids),
  relaunch: () => ipcRenderer.invoke('relaunch'),
  applyProxy: (id) => ipcRenderer.invoke('apply-proxy', id),
  getProxy: (id) => ipcRenderer.invoke('get-proxy', id),
  saveProxy: (id, cfg) => ipcRenderer.invoke('save-proxy', id, cfg),
  testProxy: (cfg, id) => ipcRenderer.invoke('test-proxy', cfg, id),
  toggleFullscreen: () => ipcRenderer.invoke('toggle-fullscreen'),
  togglePin: () => ipcRenderer.invoke('toggle-pin'),
  setUnread: (n) => ipcRenderer.send('unread', n),
  onSwitch: (cb) => ipcRenderer.on('switch-account', (_e, n) => cb(n))
});
