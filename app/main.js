'use strict';

const {
  app, BrowserWindow, Tray, Menu, ipcMain, clipboard, screen, nativeImage, shell, Notification, session, dialog, nativeTheme,
} = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const WebSocket = require('ws');

const { Config } = require('./lib/config');
const { ServerManager } = require('./lib/server');
const { ApiClient } = require('./lib/api');
const win32 = require('./lib/win32');
const { HotkeyManager } = require('./lib/hotkey');

const APP_TITLE = 'Murmur';

if (process.env.MURMUR_USER_DATA) {
  try { app.setPath('userData', process.env.MURMUR_USER_DATA); } catch { /* ignore */ }
}

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let config = null;
let serverMgr = null;
let api = null;
let tray = null;
let mainWindow = null;
let overlayWindow = null;
let overlayReady = false;
let pendingOverlayStart = null;
let quitting = false;
let hotkeys = null;
let hotkeyStatus = { usingHook: false, bound: {}, invalid: [] };
let lastExternalWindow = null;
let trayTick = 0;

const dict = {
  phase: 'idle', // idle | starting | recording | processing | finishing
  mode: 'dictation', // dictation | murmur | ask
  askId: null,
  target: null,
  sessionToken: 0,
  activeCombo: null,
  hideTimer: null,
};

const live = {
  ws: null,
  sessionId: null,
  queue: [],
  open: false,
  context: null,
  wsOpenSent: false,
};

const asks = { items: [], revision: 0, loopRunning: false, notified: new Set(), connected: false };

// ---------------------------------------------------------------------------------------------
// logging

function log(...args) {
  const line = `[app ${new Date().toISOString()}] ${args
    .map((a) => (typeof a === 'string' ? a : JSON.stringify(a)))
    .join(' ')}`;
  console.log(line);
  try {
    const dir = path.join(app.getPath('userData'), 'logs');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'app.log'), `${line}\n`);
  } catch { /* ignore */ }
}

function broadcast(channel, payload) {
  for (const w of [mainWindow, overlayWindow]) {
    if (w && !w.isDestroyed()) {
      try { w.webContents.send(channel, payload); } catch { /* ignore */ }
    }
  }
}

function sendOverlay(channel, payload) {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    try { overlayWindow.webContents.send(channel, payload); } catch { /* ignore */ }
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------------------------
// windows

function createMainWindow() {
  const bounds = config.get('windowBounds') || {};
  mainWindow = new BrowserWindow({
    width: bounds.width || 1180,
    height: bounds.height || 800,
    x: bounds.x,
    y: bounds.y,
    minWidth: 1040,
    minHeight: 640,
    show: false,
    title: APP_TITLE,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1a1a1d' : '#f4f4f6',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.once('ready-to-show', () => {
    if (!process.argv.includes('--hidden')) mainWindow.show();
  });
  mainWindow.on('close', (event) => {
    if (quitting) return;
    if (config.get('minimizeToTray')) {
      event.preventDefault();
      saveWindowBounds();
      mainWindow.hide();
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
    if (!quitting) quitApp();
  });
  let resizeTimer = null;
  const saveSoon = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(saveWindowBounds, 500);
  };
  mainWindow.on('resize', saveSoon);
  mainWindow.on('move', saveSoon);
}

function saveWindowBounds() {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMinimized() || !mainWindow.isVisible()) return;
  const b = mainWindow.getBounds();
  config.set({ windowBounds: b });
}

function createOverlayWindow() {
  overlayWindow = new BrowserWindow({
    width: 336,
    height: 132,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    title: 'Murmur Overlay',
    webPreferences: {
      preload: path.join(__dirname, 'preload-overlay.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  try {
    overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } catch { /* optional */ }
  overlayWindow.loadFile(path.join(__dirname, 'renderer', 'overlay.html'));
  overlayWindow.once('ready-to-show', () => {
    overlayReady = true;
    if (pendingOverlayStart) {
      const pending = pendingOverlayStart;
      pendingOverlayStart = null;
      sendOverlay('overlay:start', pending);
    }
  });
  overlayWindow.webContents.on('did-finish-load', () => {
    overlayReady = true;
    if (pendingOverlayStart) {
      const pending = pendingOverlayStart;
      pendingOverlayStart = null;
      sendOverlay('overlay:start', pending);
    }
  });
  overlayWindow.on('closed', () => {
    overlayWindow = null;
    overlayReady = false;
  });
  overlayWindow.on('close', (event) => {
    if (!quitting) {
      event.preventDefault();
      overlayWindow.hide();
    }
  });
}

function showOverlay() {
  if (!overlayWindow || overlayWindow.isDestroyed()) createOverlayWindow();
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const wa = display.workArea;
  const [width, height] = overlayWindow.getSize();
  const x = Math.round(wa.x + (wa.width - width) / 2);
  const y = Math.round(wa.y + wa.height - height - 2);
  overlayWindow.setBounds({ x, y, width, height });
  overlayWindow.showInactive();
  try { overlayWindow.setAlwaysOnTop(true, 'screen-saver'); } catch { /* ignore */ }
}

function hideOverlay() {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    try { overlayWindow.hide(); } catch { /* ignore */ }
  }
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) createMainWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function quitApp() {
  quitting = true;
  app.quit();
}

// ---------------------------------------------------------------------------------------------
// tray

function trayStatusLabel() {
  const serverOk = serverMgr && serverMgr.status.state === 'connected';
  if (dict.phase === 'starting') return '准备录音…';
  if (dict.phase === 'recording') {
    if (dict.mode === 'murmur') return '正在记录碎碎念…';
    if (dict.mode === 'ask') return '正在回答 Agent…';
    return '正在听写…';
  }
  if (dict.phase === 'processing' || dict.phase === 'finishing') return '正在识别…';
  return serverOk ? '就绪' : '本地服务未连接';
}

const HOTKEY_LABELS = {
  RightShift: '右 Shift',
  RightCtrl: '右 Ctrl',
  RightAlt: '右 Alt',
  RightMeta: '右 Win',
};

function hotkeyLabel(accel) {
  const raw = String(accel || '').trim();
  return HOTKEY_LABELS[raw] || raw;
}

function updateTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  const hk = hotkeyLabel(config.get('hotkey'));
  const mhk = hotkeyLabel(config.get('murmurHotkey'));
  const recording = dict.phase === 'recording' || dict.phase === 'starting';
  const menu = Menu.buildFromTemplate([
    { label: `Murmur · ${trayStatusLabel()}`, enabled: false },
    { type: 'separator' },
    {
      label: recording ? '完成并粘贴' : `开始听写  (${hk})`,
      click: () => {
        if (dict.phase === 'recording' || dict.phase === 'starting') requestOverlayStop('submit');
        else startDictation({ mode: 'dictation', source: 'tray' });
      },
    },
    { label: `记录碎碎念  (${mhk})`, click: () => startDictation({ mode: 'murmur', source: 'tray' }) },
    { type: 'separator' },
    { label: '打开 Murmur', click: () => showMainWindow() },
    { label: '碎碎念', click: () => { showMainWindow(); mainWindow && mainWindow.webContents.send('navigate', 'murmurs'); } },
    { label: '设置…', click: () => { showMainWindow(); mainWindow && mainWindow.webContents.send('navigate', 'settings'); } },
    { type: 'separator' },
    { label: '退出 Murmur', click: () => quitApp() },
  ]);
  tray.setContextMenu(menu);
  tray.setToolTip(`Murmur · ${trayStatusLabel()}`);
}

function tickTray() {
  trayTick += 1;
  if (trayTick % 2 === 0) updateTrayMenu();
}

function createTray() {
  const iconPath = path.join(__dirname, 'assets', 'icon.png');
  let image = nativeImage.createFromPath(iconPath);
  if (!image.isEmpty()) image = image.resize({ width: 16, height: 16 });
  tray = new Tray(image);
  tray.on('double-click', () => showMainWindow());
  tray.on('click', () => showMainWindow());
  updateTrayMenu();
  setInterval(tickTray, 1000).unref?.();
}

// ---------------------------------------------------------------------------------------------
// live websocket bridge (renderer overlay <-> server /v1/live)

function closeLive() {
  const sock = live.ws;
  live.ws = null;
  live.open = false;
  live.sessionId = null;
  live.queue = [];
  live.context = null;
  if (sock) {
    try { sock.removeAllListeners(); sock.close(); } catch { /* ignore */ }
    try { sock.terminate(); } catch { /* ignore */ }
  }
}

function startLive({ language } = {}) {
  closeLive();
  const sessionId = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex');
  const target = dict.target || {};
  live.sessionId = sessionId;
  live.context = {
    murmur: dict.mode === 'murmur',
    focused_app_name: target.appName || '',
    window_title: target.title || '',
  };
  const wsBase = serverMgr.baseUrl().replace(/^http/i, 'ws');
  let sock;
  try {
    sock = new WebSocket(`${wsBase}/v1/live`, { handshakeTimeout: 5000, perMessageDeflate: false });
  } catch (err) {
    log('live ws create failed:', err.message);
    return sessionId;
  }
  live.ws = sock;
  live.open = false;
  live.wsOpenSent = false;
  sock.on('open', () => {
    if (live.ws !== sock) return;
    live.open = true;
    try {
      sock.send(JSON.stringify({ type: 'start', session: sessionId, language: language || 'auto' }));
      if (live.context) sock.send(JSON.stringify({ type: 'context', ...live.context }));
    } catch (err) {
      log('live ws start send failed:', err.message);
    }
    const queued = live.queue;
    live.queue = [];
    for (const chunk of queued) {
      try { sock.send(chunk); } catch { /* ignore */ }
    }
  });
  sock.on('message', (data) => {
    if (live.ws !== sock) return;
    try {
      const msg = JSON.parse(data.toString('utf8'));
      sendOverlay('overlay:live', msg);
    } catch { /* ignore malformed */ }
  });
  sock.on('error', (err) => {
    if (live.ws === sock) log('live ws error:', err.message);
  });
  sock.on('close', () => {
    if (live.ws === sock) {
      live.open = false;
      sendOverlay('overlay:live', { type: 'closed' });
    }
  });
  return sessionId;
}

function liveSend(data) {
  if (!live.ws) return;
  let buf;
  try {
    if (Buffer.isBuffer(data)) buf = data;
    else if (data instanceof ArrayBuffer) buf = Buffer.from(new Uint8Array(data));
    else if (ArrayBuffer.isView(data)) buf = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    else return;
  } catch {
    return;
  }
  if (live.open && live.ws.readyState === WebSocket.OPEN) {
    try { live.ws.send(buf); } catch { /* ignore */ }
  } else {
    live.queue.push(buf);
  }
}

// ---------------------------------------------------------------------------------------------
// dictation state machine

function effectiveHotkeyMode() {
  return hotkeys && hotkeys.usingHook ? config.get('hotkeyMode') || 'hold' : 'toggle';
}

function enabledModes(cfg) {
  return (Array.isArray(cfg.modes) ? cfg.modes : []).filter((m) => m && m.isEnabled !== false);
}

// Foreground-app match first (Apple Modes' app triggers), then the active mode, then the default mode.
function resolveModeForTarget(cfg, target) {
  const enabled = enabledModes(cfg);
  if (!enabled.length) return null;
  const appName = String((target && target.appName) || '').trim().toLowerCase();
  if (appName) {
    for (const m of enabled) {
      const names = Array.isArray(m.appNames) ? m.appNames : [];
      if (names.some((n) => {
        const token = String(n || '').trim().toLowerCase();
        return token && (token === appName || appName.includes(token));
      })) return m;
    }
  }
  return enabled.find((m) => m.id === cfg.activeModeId)
    || enabled.find((m) => m.isDefault)
    || enabled[0];
}

function overlayModeList(cfg) {
  return enabledModes(cfg).map((m) => ({
    id: m.id,
    name: m.name,
    icon: m.icon || '🎤',
    language: m.language || 'auto',
    polishEnabled: m.polishEnabled !== false,
    polishMode: m.polishMode || 'auto',
    punctuationStyle: m.punctuationStyle || 'casual',
    outputMode: m.outputMode === 'murmur' ? 'murmur' : 'paste',
  }));
}

function buildOverlayStart(mode, askId) {
  const cfg = config.all();
  let target = win32.getForegroundInfo();
  if (!target || !target.ok || target.pid === process.pid) {
    target = lastExternalWindow || target || { hwnd: 0, title: '', pid: 0, exePath: '', appName: 'Windows', ok: false };
  }
  let clipboardText = '';
  if (cfg.attachClipboard) {
    try { clipboardText = String(clipboard.readText() || '').slice(0, 4000); } catch { clipboardText = ''; }
  }
  const resolvedMode = resolveModeForTarget(cfg, target) || {};
  return {
    mode,
    askId: askId || null,
    target: { hwnd: target.hwnd || 0, title: target.title || '', appName: target.appName || 'Windows', exePath: target.exePath || '' },
    clipboardText,
    config: {
      modeId: resolvedMode.id || '',
      modeName: resolvedMode.name || '默认模式',
      modes: overlayModeList(cfg),
      language: resolvedMode.language || cfg.language || 'auto',
      polishEnabled: resolvedMode.polishEnabled !== undefined ? resolvedMode.polishEnabled !== false : cfg.polishEnabled !== false,
      polishMode: resolvedMode.polishMode || cfg.polishMode || 'auto',
      punctuationStyle: resolvedMode.punctuationStyle || cfg.punctuationStyle || 'casual',
      outputMode: resolvedMode.outputMode === 'murmur' ? 'murmur' : 'paste',
      attachClipboard: !!cfg.attachClipboard,
      murmurTag: cfg.murmurTag || '想法',
      hotkeyMode: effectiveHotkeyMode(),
      restoreClipboard: cfg.restoreClipboard !== false,
      // Audio input + recording feedback.
      audioInputMode: cfg.audioInputMode === 'priority' ? 'priority' : 'single',
      audioInputDeviceId: cfg.audioInputDeviceId || '',
      audioPriority: cfg.audioPriority || [],
      echoCancellation: cfg.echoCancellation !== false,
      noiseSuppression: cfg.noiseSuppression !== false,
      autoGainControl: cfg.autoGainControl !== false,
      startSound: cfg.startSound || 'none',
      stopSound: cfg.stopSound || 'none',
      soundVolume: cfg.soundVolume == null ? 60 : cfg.soundVolume,
    },
  };
}

function startDictation({ mode = 'dictation', askId = null, source = 'ui' } = {}) {
  if (dict.phase !== 'idle') {
    return { ok: false, error: dict.phase === 'processing' || dict.phase === 'finishing' ? '正在识别中' : '正在录音' };
  }
  if (mode === 'ask' && !askId) return { ok: false, error: '缺少 askId' };
  const opts = buildOverlayStart(mode, askId);
  dict.phase = 'starting';
  dict.mode = mode;
  dict.askId = askId;
  dict.target = opts.target;
  dict.sessionToken += 1;
  clearTimeout(dict.hideTimer);
  log('dictation start', { mode, source, target: opts.target.appName, hwnd: opts.target.hwnd });
  closeLive();
  showOverlay();
  if (overlayReady) sendOverlay('overlay:start', opts);
  else pendingOverlayStart = opts;
  broadcast('dictation:event', { type: 'start', mode, source });
  updateTrayMenu();
  return { ok: true };
}

function requestOverlayStop(action, extra = {}) {
  if (dict.phase !== 'recording' && dict.phase !== 'starting') return false;
  sendOverlay('overlay:stop', { action, ...extra });
  return true;
}

function scheduleHideOverlay(token, delayMs) {
  clearTimeout(dict.hideTimer);
  dict.hideTimer = setTimeout(() => {
    if (dict.sessionToken !== token) return;
    if (dict.phase !== 'idle') return;
    hideOverlay();
  }, Math.max(0, delayMs || 0));
}

async function pasteToTarget(target, text, restoreClipboard) {
  if (!text) return { pasted: false, copied: false };
  // Put the text on the clipboard first so a failed focus restore still leaves something usable.
  let prevText = '';
  try { prevText = clipboard.readText() || ''; } catch { /* ignore */ }
  try { clipboard.writeText(text); } catch (err) {
    return { pasted: false, copied: false, error: `剪贴板不可用：${err.message}` };
  }
  if (!win32.available()) {
    return { pasted: false, copied: true, error: 'Win32 粘贴不可用，已复制到剪贴板' };
  }
  if (target && target.hwnd) {
    const focused = win32.forceForeground(target.hwnd);
    if (!focused) {
      return { pasted: false, copied: true, error: '无法切回目标窗口，已复制到剪贴板，请手动 Ctrl+V' };
    }
    await sleep(70);
  }
  win32.sendCtrlV();
  await sleep(70);
  if (restoreClipboard && prevText && prevText !== text) {
    setTimeout(() => {
      try {
        if (clipboard.readText() === text) clipboard.writeText(prevText);
      } catch { /* ignore */ }
    }, 700);
  }
  return { pasted: true, copied: false };
}

async function finishDictation(result) {
  if (dict.phase === 'idle') return;
  const token = dict.sessionToken;
  const mode = dict.mode;
  const target = dict.target;
  const askId = dict.askId;
  clearTimeout(dict.hideTimer);

  if (result.cancelled) {
    log('dictation cancelled', { mode });
    closeLive();
    dict.phase = 'idle';
    dict.activeCombo = null;
    hideOverlay();
    broadcast('dictation:event', { type: 'cancelled', mode });
    updateTrayMenu();
    return;
  }

  if (!result.ok) {
    log('dictation failed', { mode, error: result.error || result.reason });
    closeLive();
    dict.phase = 'idle';
    dict.activeCombo = null;
    scheduleHideOverlay(token, 3200);
    broadcast('dictation:event', { type: 'error', mode, error: result.error || result.reason || '识别失败' });
    updateTrayMenu();
    return;
  }

  dict.phase = 'finishing';
  const route = result.route || 'paste';
  const text = result.text || '';
  let outcome = { pasted: false, copied: false, route, message: '' };

  if (mode === 'ask' && askId) {
    const resp = await api.request('POST', `/v1/agent/ask/${encodeURIComponent(askId)}/reply`, {
      body: { text },
      timeoutMs: 8000,
    });
    outcome = { pasted: false, copied: false, route: 'ask', ok: resp.ok, message: resp.ok ? '已回复 Agent' : resp.error || '回复失败' };
  } else if (route === 'paste' && text) {
    const paste = await pasteToTarget(target, text, config.get('restoreClipboard') !== false);
    outcome = { ...paste, route, message: paste.pasted ? '已粘贴' : paste.error || '已复制到剪贴板' };
  } else if (route === 'murmur') {
    outcome = { pasted: false, copied: false, route, message: '已存入碎碎念' };
  } else if (route === 'none') {
    outcome = { pasted: false, copied: false, route, message: '已处理' };
  }

  closeLive();
  dict.phase = 'idle';
  dict.activeCombo = null;
  log('dictation done', { mode, route, pasted: outcome.pasted, murmurId: result.data && result.data.murmur_id });
  sendOverlay('overlay:result', { token, ...outcome, text, data: result.data || null });
  broadcast('dictation:event', { type: 'done', mode, route, text, outcome, data: result.data || null });
  broadcast('data:refresh', { reason: 'dictation', route });
  const linger = outcome.pasted || outcome.ok || route === 'murmur' ? 950 : 2400;
  scheduleHideOverlay(token, linger);
  updateTrayMenu();
}

// ---------------------------------------------------------------------------------------------
// hotkeys

function registerHotkeys() {
  const res = hotkeys.bind({ dictation: config.get('hotkey'), murmur: config.get('murmurHotkey') });
  hotkeyStatus = res;
  broadcast('hotkey:status', res);
  log('hotkeys bound', res);
  return res;
}

function onHotkeyDown(id) {
  const mode = id === 'murmur' ? 'murmur' : 'dictation';
  if (dict.phase === 'idle') {
    dict.activeCombo = id;
    startDictation({ mode, source: 'hotkey' });
    return;
  }
  if ((dict.phase === 'recording' || dict.phase === 'starting') && effectiveHotkeyMode() === 'toggle') {
    const activeKind = dict.mode === 'murmur' ? 'murmur' : 'dictation';
    if (id === activeKind) requestOverlayStop('submit');
  }
}

function onHotkeyUp(id) {
  if (effectiveHotkeyMode() !== 'hold') return;
  if (dict.activeCombo !== id) return;
  dict.activeCombo = null;
  if (dict.phase === 'recording' || dict.phase === 'starting') requestOverlayStop('submit');
}

function onHotkeyCancel() {
  if (dict.phase === 'recording' || dict.phase === 'starting') requestOverlayStop('cancel');
}

// ---------------------------------------------------------------------------------------------
// agent asks

function notificationSupported() {
  try { return Notification.isSupported(); } catch { return false; }
}

function startAskPoller() {
  if (asks.loopRunning) return;
  asks.loopRunning = true;
  (async () => {
    let after = asks.revision || 0;
    while (asks.loopRunning) {
      if (!asks.connected) break;
      const resp = await api.request('GET', '/v1/agent/ask', {
        query: { after, wait_sec: 20 },
        timeoutMs: 30000,
      });
      if (!asks.loopRunning || !asks.connected) break;
      if (!resp.ok) {
        await sleep(2500);
        continue;
      }
      const data = resp.data || {};
      const items = Array.isArray(data.items) ? data.items : [];
      const rev = Number(data.revision || 0);
      after = rev;
      asks.revision = rev;
      const changed = JSON.stringify(items) !== JSON.stringify(asks.items);
      if (changed) {
        asks.items = items;
        broadcast('agent:asks', items);
        const ids = new Set(items.map((it) => it.id));
        for (const id of [...asks.notified]) if (!ids.has(id)) asks.notified.delete(id);
        const fresh = items.filter((it) => !asks.notified.has(it.id));
        for (const it of fresh) asks.notified.add(it.id);
        if (fresh.length && notificationSupported()) {
          const first = fresh[0];
          try {
            const note = new Notification({
              title: `${first.agent || 'Agent'} · ${first.kind === 'permission' ? '请求权限' : '有问题'}`,
              body: String(first.message || first.title || '').slice(0, 180),
            });
            note.on('click', () => showMainWindow());
            note.show();
          } catch { /* ignore */ }
        }
      }
    }
  })()
    .catch((err) => log('ask poller error', err.message))
    .finally(() => { asks.loopRunning = false; });
}

function stopAskPoller() {
  asks.loopRunning = false;
}

// ---------------------------------------------------------------------------------------------
// config

async function applyConfigChanges(before, next) {
  if (
    before.hotkey !== next.hotkey ||
    before.murmurHotkey !== next.murmurHotkey ||
    before.hotkeyMode !== next.hotkeyMode
  ) {
    registerHotkeys();
    updateTrayMenu();
  }
  if (before.autoLaunch !== next.autoLaunch) applyAutoLaunch(next.autoLaunch);
  if (
    before.serverUrl !== next.serverUrl ||
    before.autoStartServer !== next.autoStartServer ||
    before.serverDir !== next.serverDir
  ) {
    asks.connected = false;
    stopAskPoller();
    serverMgr.reconfigure().catch((err) => log('reconfigure failed', err.message));
  }
  if (before.punctuationStyle !== next.punctuationStyle && serverMgr.status.state === 'connected') {
    api.request('POST', '/v1/settings/punctuation', { body: { punctuation_style: next.punctuationStyle }, timeoutMs: 5000 });
  }
}

function applyAutoLaunch(enabled) {
  try {
    if (app.isPackaged) {
      app.setLoginItemSettings({ openAtLogin: !!enabled, path: process.execPath, args: ['--hidden'] });
    } else {
      app.setLoginItemSettings({
        openAtLogin: !!enabled,
        path: process.execPath,
        args: [app.getAppPath(), '--hidden'],
      });
    }
  } catch (err) {
    log('auto launch update failed:', err.message);
  }
}

// ---------------------------------------------------------------------------------------------
// IPC

function isOverlaySender(event) {
  return !!(overlayWindow && !overlayWindow.isDestroyed() && event.sender === overlayWindow.webContents);
}

function isMainSender(event) {
  return !!(mainWindow && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents);
}

function registerIpc() {
  ipcMain.handle('config:get', () => config.all());

  ipcMain.handle('config:set', async (_event, patch) => {
    const before = config.all();
    const next = config.set(patch);
    try { await applyConfigChanges(before, next); } catch (err) { log('apply config failed', err.message); }
    broadcast('config:changed', next);
    return next;
  });

  ipcMain.handle('api:request', async (_event, req) => {
    if (!req || typeof req.path !== 'string') return { ok: false, status: 0, error: 'bad request' };
    return api.request(req.method || 'GET', req.path, {
      query: req.query,
      body: req.body,
      timeoutMs: Number(req.timeoutMs) || 30000,
    });
  });

  ipcMain.handle('server:status', () => serverMgr.getStatus());
  ipcMain.handle('server:start', async () => serverMgr.start(true));
  ipcMain.handle('server:restart', async () => serverMgr.restart());
  ipcMain.handle('server:provision', async (_event, opts) => serverMgr.provision({ cuda: !!(opts && opts.cuda) }));

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    userName: (() => { try { return os.userInfo().username || ''; } catch { return ''; } })(),
    electron: process.versions.electron,
    node: process.versions.node,
    platform: process.platform,
    isPackaged: app.isPackaged,
    userData: app.getPath('userData'),
    logsDir: serverMgr.logDir,
    appLog: path.join(app.getPath('userData'), 'logs', 'app.log'),
    serverLog: serverMgr.logFile,
    exePath: app.getPath('exe'),
  }));

  // Audio-file transcription: pick files from the renderer, upload them through the main process
  // (renderer never talks to the server directly). Decoding of any supported format happens server-side.
  const AUDIO_FILE_FILTERS = [
    { name: '音频与视频文件', extensions: ['wav', 'mp3', 'm4a', 'aiff', 'mp4', 'mov', 'aac', 'flac', 'caf', 'amr', 'ogg', 'opus', '3gp'] },
    { name: '所有文件', extensions: ['*'] },
  ];
  ipcMain.handle('transcribe:pick-files', async (event) => {
    if (!isMainSender(event)) return [];
    try {
      const res = await dialog.showOpenDialog(mainWindow, {
        title: '选择要转写的音频或视频文件',
        properties: ['openFile', 'multiSelections'],
        filters: AUDIO_FILE_FILTERS,
      });
      if (res.canceled || !res.filePaths) return [];
      return res.filePaths.map((filePath) => ({ path: filePath, name: path.basename(filePath) }));
    } catch (err) {
      log('transcribe pick failed', err.message);
      return [];
    }
  });
  ipcMain.handle('transcribe:run', async (event, payload) => {
    if (!isMainSender(event)) return { ok: false, status: 0, error: 'forbidden' };
    const filePath = payload && payload.path;
    if (!filePath) return { ok: false, status: 0, error: '缺少文件路径' };
    try {
      const stat = await fs.promises.stat(filePath);
      if (!stat.isFile()) return { ok: false, status: 0, error: '文件不存在' };
      const bytes = await fs.promises.readFile(filePath);
      return await api.transcribe({
        wav: bytes,
        fields: (payload && payload.fields) || {},
        filename: path.basename(filePath),
      });
    } catch (err) {
      return { ok: false, status: 0, data: null, error: err.message || String(err) };
    }
  });

  ipcMain.handle('app:open-external', async (_event, url) => {
    try {
      const u = new URL(String(url));
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '仅支持 http/https 链接';
      await shell.openExternal(u.toString());
      return '';
    } catch (err) {
      return err.message;
    }
  });

  ipcMain.handle('app:open-path', async (_event, target) => {
    try {
      if (!target) return 'empty path';
      const err = await shell.openPath(String(target));
      return err || '';
    } catch (err) {
      return err.message;
    }
  });

  ipcMain.handle('app:copy-text', (_event, text) => {
    try {
      clipboard.writeText(String(text || ''));
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('app:open-logs', async () => {
    try {
      fs.mkdirSync(serverMgr.logDir, { recursive: true });
      const err = await shell.openPath(serverMgr.logDir);
      return err || '';
    } catch (err) {
      return err.message;
    }
  });

  ipcMain.handle('app:open-data', async () => {
    try {
      const dataDir = process.env.PERSONAL_INPUT_DIR || path.join(os.homedir(), 'personal-input');
      fs.mkdirSync(dataDir, { recursive: true });
      const err = await shell.openPath(dataDir);
      return err || '';
    } catch (err) {
      return err.message;
    }
  });

  ipcMain.handle('dictation:start', (_event, payload) => {
    const mode = payload && payload.mode ? payload.mode : 'dictation';
    const askId = payload && payload.askId ? payload.askId : null;
    return startDictation({ mode, askId, source: 'ui' });
  });
  ipcMain.on('dictation:cancel', () => { requestOverlayStop('cancel'); });

  ipcMain.handle('hotkey:status', () => ({ ...hotkeyStatus, mode: effectiveHotkeyMode() }));
  ipcMain.handle('agent:get', () => asks.items);
  ipcMain.handle('agent:reply', async (_event, payload) => {
    if (!payload || !payload.id) return { ok: false, error: 'missing id' };
    const body = {};
    if (payload.decision) body.decision = payload.decision;
    if (payload.text) body.text = payload.text;
    const resp = await api.request('POST', `/v1/agent/ask/${encodeURIComponent(payload.id)}/reply`, { body, timeoutMs: 8000 });
    return resp;
  });
  ipcMain.handle('agent:dismiss', async (_event, id) => {
    if (!id) return { ok: false, error: 'missing id' };
    return api.request('POST', `/v1/agent/ask/${encodeURIComponent(id)}/dismiss`, { timeoutMs: 8000 });
  });

  // overlay-only channels
  ipcMain.on('overlay:status', (event, payload) => {
    if (!isOverlaySender(event)) return;
    const phase = payload && payload.phase;
    if (phase === 'recording' && (dict.phase === 'starting' || dict.phase === 'recording')) {
      dict.phase = 'recording';
    } else if (phase === 'processing' && dict.phase !== 'idle') {
      dict.phase = 'processing';
    } else if (phase === 'error' && dict.phase === 'starting') {
      dict.phase = 'recording';
    }
    broadcast('dictation:event', { type: 'status', ...(payload || {}) });
    updateTrayMenu();
  });

  ipcMain.on('overlay:done', (event, result) => {
    if (!isOverlaySender(event)) return;
    finishDictation(result || {}).catch((err) => log('finishDictation failed', err.message));
  });

  ipcMain.on('overlay:resize', (event, size) => {
    if (!isOverlaySender(event) || !overlayWindow || overlayWindow.isDestroyed()) return;
    const spec = (size && typeof size === 'object') ? size : { height: size };
    const b = overlayWindow.getBounds();
    const w = Math.max(240, Math.min(640, Math.round(Number(spec.width) || b.width)));
    const h = Math.max(40, Math.min(460, Math.round(Number(spec.height) || b.height)));
    const center = { x: b.x + Math.floor(b.width / 2), y: b.y + Math.floor(b.height / 2) };
    const wa = screen.getDisplayNearestPoint(center).workArea;
    overlayWindow.setBounds({
      x: Math.round(wa.x + (wa.width - w) / 2),
      y: Math.round(wa.y + wa.height - h - 2),
      width: w,
      height: h,
    });
  });

  ipcMain.handle('live:open', (event, opts) => {
    if (!isOverlaySender(event)) return { sessionId: null };
    const language = opts && opts.language ? opts.language : config.get('language') || 'auto';
    const sessionId = startLive({ language });
    return { sessionId };
  });

  ipcMain.on('live:send', (event, data) => {
    if (!isOverlaySender(event)) return;
    liveSend(data);
  });

  ipcMain.on('live:context', (event, context) => {
    if (!isOverlaySender(event) || !context) return;
    live.context = { ...(live.context || {}), ...context };
    if (live.ws && live.open && live.ws.readyState === WebSocket.OPEN) {
      try { live.ws.send(JSON.stringify({ type: 'context', ...live.context })); } catch { /* ignore */ }
    }
  });

  ipcMain.on('live:close', (event) => {
    if (!isOverlaySender(event)) return;
    closeLive();
  });

  ipcMain.handle('api:transcribe', async (event, payload) => {
    if (!isOverlaySender(event)) return { ok: false, status: 0, error: 'forbidden' };
    return api.transcribe(payload || {});
  });
}

// ---------------------------------------------------------------------------------------------
// app lifecycle

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

app.on('second-instance', () => {
  showMainWindow();
});

app.whenReady().then(async () => {
  config = new Config(app.getPath('userData'));
  api = new ApiClient(() => serverMgr.baseUrl());
  serverMgr = new ServerManager({ app, config, log });

  // Only our own windows may use the microphone.
  try {
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
      const ours = !!webContents && (webContents === (mainWindow && mainWindow.webContents) || webContents === (overlayWindow && overlayWindow.webContents));
      const allowed = ours && (permission === 'media' || permission === 'audioCapture' || permission === 'microphone');
      callback(allowed);
    });
    session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
      const ours = !!webContents && (webContents === (mainWindow && mainWindow.webContents) || webContents === (overlayWindow && overlayWindow.webContents));
      return ours && (permission === 'media' || permission === 'audioCapture' || permission === 'microphone');
    });
  } catch (err) {
    log('permission handlers failed', err.message);
  }

  createMainWindow();
  createOverlayWindow();
  createTray();

  // Track the last non-Murmur foreground window so recordings started from our own UI
  // can paste back into the app the user was using before opening Murmur.
  setInterval(() => {
    try {
      const info = win32.getForegroundInfo();
      if (info.ok && info.pid !== process.pid) lastExternalWindow = info;
    } catch { /* ignore */ }
  }, 600).unref?.();

  serverMgr.on('status', (status) => {
    broadcast('server:status', status);
    if (status.state === 'connected') {
      asks.connected = true;
      startAskPoller();
    } else {
      asks.connected = false;
    }
    updateTrayMenu();
  });

  registerIpc();

  hotkeys = new HotkeyManager({ onDown: onHotkeyDown, onUp: onHotkeyUp, onCancel: onHotkeyCancel });
  hotkeys.start();
  registerHotkeys();
  if (config.get('autoLaunch')) applyAutoLaunch(true);

  // Ensure the server is reachable (or start it) in the background; the UI hears about status events.
  serverMgr.ensureRunning().catch((err) => log('ensureRunning failed', err.message));

  log('ready', { version: app.getVersion(), packaged: app.isPackaged, userData: app.getPath('userData') });
});

app.on('window-all-closed', () => {
  // Tray app: keep running until the user chooses Quit.
});

app.on('before-quit', (event) => {
  if (quitting && app._murmurShutdownDone) return;
  if (!quitting) quitting = true;
  event.preventDefault();
  if (app._murmurShuttingDown) return;
  app._murmurShuttingDown = true;
  (async () => {
    try { stopAskPoller(); } catch { /* ignore */ }
    try { if (hotkeys) hotkeys.stop(); } catch { /* ignore */ }
    try { closeLive(); } catch { /* ignore */ }
    try { saveWindowBounds(); } catch { /* ignore */ }
    try { if (serverMgr && serverMgr.child) await serverMgr.stop(); } catch { /* ignore */ }
    app._murmurShutdownDone = true;
    app.exit(0);
  })();
});

process.on('uncaughtException', (err) => {
  log('uncaughtException', err && err.stack ? err.stack : String(err));
});
process.on('unhandledRejection', (err) => {
  log('unhandledRejection', err && err.stack ? err.stack : String(err));
});
