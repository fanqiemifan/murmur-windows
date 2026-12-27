'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, cb) {
  const handler = (_event, payload) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

// Deliberately small surface for the recording overlay: it only handles one recording at a time.
contextBridge.exposeInMainWorld('murmurOverlay', {
  onStart: (cb) => subscribe('overlay:start', cb),
  onStop: (cb) => subscribe('overlay:stop', cb),
  onResult: (cb) => subscribe('overlay:result', cb),
  onLive: (cb) => subscribe('overlay:live', cb),

  status: (payload) => ipcRenderer.send('overlay:status', payload),
  done: (payload) => ipcRenderer.send('overlay:done', payload),
  resize: (size) => ipcRenderer.send('overlay:resize', size),
  setConfig: (patch) => ipcRenderer.invoke('config:set', patch),

  liveOpen: (opts) => ipcRenderer.invoke('live:open', opts || {}),
  liveSend: (bytes) => ipcRenderer.send('live:send', bytes),
  liveContext: (ctx) => ipcRenderer.send('live:context', ctx),
  liveClose: () => ipcRenderer.send('live:close'),

  transcribe: (payload) => ipcRenderer.invoke('api:transcribe', payload),
});
