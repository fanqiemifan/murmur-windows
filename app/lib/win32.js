'use strict';

// Win32 helpers through koffi (no compilation, prebuilt N-API binaries):
//  - read the foreground window (hwnd, title, process, exe)
//  - bring a window back to the foreground and send Ctrl+V
//  - keybd_event-based paste avoids the flakiness of SendKeys/WebDriver.

let koffi = null;
let fn = null;

function load() {
  if (fn) return true;
  try {
    koffi = require('koffi');
    const user32 = koffi.load('user32.dll');
    const kernel32 = koffi.load('kernel32.dll');
    fn = {
      GetForegroundWindow: user32.func('uintptr_t __stdcall GetForegroundWindow()'),
      GetWindowTextW: user32.func('int __stdcall GetWindowTextW(uintptr_t hWnd, _Out_ uint16_t *lpString, int nMaxCount)'),
      GetWindowThreadProcessId: user32.func('uint32_t __stdcall GetWindowThreadProcessId(uintptr_t hWnd, _Out_ uint32_t *lpdwProcessId)'),
      IsWindow: user32.func('int __stdcall IsWindow(uintptr_t hWnd)'),
      IsIconic: user32.func('int __stdcall IsIconic(uintptr_t hWnd)'),
      ShowWindow: user32.func('int __stdcall ShowWindow(uintptr_t hWnd, int nCmdShow)'),
      SetForegroundWindow: user32.func('int __stdcall SetForegroundWindow(uintptr_t hWnd)'),
      BringWindowToTop: user32.func('int __stdcall BringWindowToTop(uintptr_t hWnd)'),
      SwitchToThisWindow: user32.func('void __stdcall SwitchToThisWindow(uintptr_t hWnd, int fAltTab)'),
      AttachThreadInput: user32.func('int __stdcall AttachThreadInput(uint32_t idAttach, uint32_t idAttachTo, int fAttach)'),
      keybd_event: user32.func('void __stdcall keybd_event(uint8_t bVk, uint8_t bScan, uint32_t dwFlags, uintptr_t dwExtraInfo)'),
      OpenProcess: kernel32.func('uintptr_t __stdcall OpenProcess(uint32_t access, int inherit, uint32_t pid)'),
      QueryFullProcessImageNameW: kernel32.func('int __stdcall QueryFullProcessImageNameW(uintptr_t hProcess, uint32_t flags, _Out_ uint16_t *name, _Inout_ uint32_t *size)'),
      CloseHandle: kernel32.func('int __stdcall CloseHandle(uintptr_t h)'),
      GetCurrentThreadId: kernel32.func('uint32_t __stdcall GetCurrentThreadId()'),
    };
    return true;
  } catch (err) {
    console.error('[win32] koffi init failed:', err.message);
    fn = null;
    return false;
  }
}

function available() {
  return load();
}

function readWide(reader, length) {
  const buf = new Uint16Array(length);
  const n = reader(buf);
  if (n <= 0) return '';
  return Buffer.from(buf.buffer, 0, n * 2).toString('utf16le');
}

function getWindowTitle(hwnd) {
  if (!fn || !hwnd) return '';
  try {
    const buf = new Uint16Array(512);
    const n = fn.GetWindowTextW(hwnd, buf, 512);
    if (n <= 0) return '';
    return Buffer.from(buf.buffer, 0, n * 2).toString('utf16le');
  } catch {
    return '';
  }
}

function getWindowPid(hwnd) {
  if (!fn || !hwnd) return 0;
  try {
    const pid = [0];
    fn.GetWindowThreadProcessId(hwnd, pid);
    return Number(pid[0]) || 0;
  } catch {
    return 0;
  }
}

function getProcessExePath(pid) {
  if (!fn || !pid) return '';
  let handle = 0;
  try {
    handle = fn.OpenProcess(0x1000 /* PROCESS_QUERY_LIMITED_INFORMATION */, 0, pid);
    if (!handle) return '';
    const buf = new Uint16Array(1024);
    const size = [1024];
    const ok = fn.QueryFullProcessImageNameW(handle, 0, buf, size);
    if (!ok) return '';
    return Buffer.from(buf.buffer, 0, size[0] * 2).toString('utf16le');
  } catch {
    return '';
  } finally {
    if (handle) {
      try { fn.CloseHandle(handle); } catch { /* ignore */ }
    }
  }
}

// App names the clean-up/router prompt recognises, plus friendlier labels for the UI.
const APP_ALIASES = [
  [/^code$/i, 'Visual Studio Code'],
  [/^cursor$/i, 'Cursor'],
  [/^windsurf$/i, 'Windsurf'],
  [/^windowsterminal$/i, 'Windows Terminal'],
  [/^(powershell|pwsh)$/i, 'Windows PowerShell'],
  [/^cmd$/i, 'Command Prompt'],
  [/^notepad(\+\+)?$/i, 'Notepad'],
  [/^obsidian$/i, 'Obsidian'],
  [/^(word|winword)$/i, 'Microsoft Word'],
  [/^(excel)$/i, 'Microsoft Excel'],
  [/^(powerpnt)$/i, 'Microsoft PowerPoint'],
  [/^(wechat|weixin)$/i, 'WeChat'],
  [/^(qq)$/i, 'QQ'],
  [/^(chrome)$/i, 'Google Chrome'],
  [/^(msedge)$/i, 'Microsoft Edge'],
  [/^(firefox)$/i, 'Firefox'],
  [/^(brave)$/i, 'Brave'],
  [/^(zcode)$/i, 'ZCode'],
  [/^(claude)$/i, 'Claude'],
  [/^(chatgpt)$/i, 'ChatGPT'],
];

function friendlyAppName(exePath, title) {
  let base = '';
  if (exePath) {
    base = exePath.split(/[\\/]/).pop() || '';
    base = base.replace(/\.exe$/i, '');
  }
  if (!base && title) {
    const idx = title.lastIndexOf(' - ');
    if (idx >= 0) base = title.slice(idx + 3).trim();
  }
  for (const [pattern, label] of APP_ALIASES) {
    if (pattern.test(base)) return label;
  }
  return base || 'Windows';
}

function getForegroundInfo() {
  if (!load()) {
    return { hwnd: 0, title: '', pid: 0, exePath: '', appName: 'Windows', ok: false };
  }
  try {
    const hwnd = Number(fn.GetForegroundWindow()) || 0;
    if (!hwnd || !fn.IsWindow(hwnd)) {
      return { hwnd: 0, title: '', pid: 0, exePath: '', appName: 'Windows', ok: false };
    }
    const title = getWindowTitle(hwnd);
    const pid = getWindowPid(hwnd);
    const exePath = getProcessExePath(pid);
    return { hwnd, title, pid, exePath, appName: friendlyAppName(exePath, title), ok: true };
  } catch (err) {
    return { hwnd: 0, title: '', pid: 0, exePath: '', appName: 'Windows', ok: false, error: err.message };
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function tapVirtualKey(vk) {
  fn.keybd_event(vk, 0, 0, 0);
  fn.keybd_event(vk, 0, 2 /* KEYEVENTF_KEYUP */, 0);
}

function forceForeground(hwnd) {
  if (!fn || !hwnd || !fn.IsWindow(hwnd)) return false;
  if (Number(fn.GetForegroundWindow()) === hwnd) return true;
  try {
    if (fn.IsIconic(hwnd)) {
      try { fn.ShowWindow(hwnd, 9 /* SW_RESTORE */); } catch { /* ignore */ }
      return true;
    }
    // A tap of Alt unlocks SetForegroundWindow for the foreground process on modern Windows.
    try { tapVirtualKey(0x12); } catch { /* ignore */ }
    const fg = Number(fn.GetForegroundWindow()) || 0;
    const curThread = Number(fn.GetCurrentThreadId()) || 0;
    const targetThread = Number(fn.GetWindowThreadProcessId(hwnd, [0])) || 0;
    const fgThread = fg ? Number(fn.GetWindowThreadProcessId(fg, [0])) || 0 : 0;
    let attachedFg = false;
    let attachedTarget = false;
    try {
      if (fgThread && curThread && fgThread !== curThread) {
        attachedFg = !!fn.AttachThreadInput(fgThread, curThread, 1);
      }
      if (targetThread && curThread && targetThread !== curThread) {
        attachedTarget = !!fn.AttachThreadInput(targetThread, curThread, 1);
      }
      try { fn.BringWindowToTop(hwnd); } catch { /* ignore */ }
      fn.SetForegroundWindow(hwnd);
    } finally {
      if (attachedFg) {
        try { fn.AttachThreadInput(fgThread, curThread, 0); } catch { /* ignore */ }
      }
      if (attachedTarget) {
        try { fn.AttachThreadInput(targetThread, curThread, 0); } catch { /* ignore */ }
      }
    }
    if (Number(fn.GetForegroundWindow()) === hwnd) return true;
    try { fn.SwitchToThisWindow(hwnd, 1); } catch { /* ignore */ }
    return Number(fn.GetForegroundWindow()) === hwnd;
  } catch {
    return false;
  }
}

function sendCtrlV() {
  if (!fn) return false;
  try {
    fn.keybd_event(0x11 /* VK_CONTROL */, 0, 0, 0);
    fn.keybd_event(0x56 /* V */, 0, 0, 0);
    fn.keybd_event(0x56, 0, 2, 0);
    fn.keybd_event(0x11, 0, 2, 0);
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  available,
  getForegroundInfo,
  forceForeground,
  sendCtrlV,
  friendlyAppName,
  sleep,
};
