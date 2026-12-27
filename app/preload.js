'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

function subscribe(channel, cb) {
  const handler = (_event, payload) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('murmur', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (patch) => ipcRenderer.invoke('config:set', patch),
  onConfig: (cb) => subscribe('config:changed', cb),

  api: {
    request: (method, path, opts) => ipcRenderer.invoke('api:request', { method, path, ...(opts || {}) }),
  },

  server: {
    status: () => ipcRenderer.invoke('server:status'),
    start: (force) => ipcRenderer.invoke('server:start', !!force),
    restart: () => ipcRenderer.invoke('server:restart'),
    provision: (opts) => ipcRenderer.invoke('server:provision', opts || {}),
    onStatus: (cb) => subscribe('server:status', cb),
    openLogs: () => ipcRenderer.invoke('app:open-logs'),
  },

  dictation: {
    start: (mode, askId) => ipcRenderer.invoke('dictation:start', { mode: mode || 'dictation', askId: askId || null }),
    cancel: () => ipcRenderer.send('dictation:cancel'),
    onEvent: (cb) => subscribe('dictation:event', cb),
    hotkeyStatus: () => ipcRenderer.invoke('hotkey:status'),
    onHotkeyStatus: (cb) => subscribe('hotkey:status', cb),
  },

  agent: {
    onAsks: (cb) => subscribe('agent:asks', cb),
    getAsks: () => ipcRenderer.invoke('agent:get'),
    reply: (id, payload) => ipcRenderer.invoke('agent:reply', { id, ...(payload || {}) }),
    dismiss: (id) => ipcRenderer.invoke('agent:dismiss', id),
  },

  app: {
    info: () => ipcRenderer.invoke('app:info'),
    openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
    openPath: (p) => ipcRenderer.invoke('app:open-path', p),
    openData: () => ipcRenderer.invoke('app:open-data'),
    copyText: (text) => ipcRenderer.invoke('app:copy-text', String(text || '')),
    navigate: (cb) => subscribe('navigate', cb),
  },

  transcribe: {
    pickFiles: () => ipcRenderer.invoke('transcribe:pick-files'),
    run: (payload) => ipcRenderer.invoke('transcribe:run', payload || {}),
    pathForFile: (file) => {
      try { return webUtils.getPathForFile(file) || ''; } catch { return (file && file.path) || ''; }
    },
  },

  onRefresh: (cb) => subscribe('data:refresh', cb),
});
