'use strict';

// Global hotkeys. Prefers uiohook-napi because it sees key-up (hold-to-talk); falls back to
// Electron's globalShortcut (toggle only) when the native hook cannot start.

const { globalShortcut } = require('electron');

let hookLib = null;
try {
  hookLib = require('uiohook-napi');
} catch (err) {
  console.warn('[hotkey] uiohook-napi not available:', err.message);
}

const EVENT_PRESSED = 4;
const EVENT_RELEASED = 5;
const ESCAPE_KEYCODE = 1;

const NAMED_KEYS = {
  Space: 'Space',
  Enter: 'Enter',
  Tab: 'Tab',
  Escape: 'Escape',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
  Comma: 'Comma',
  Period: 'Period',
  Slash: 'Slash',
  Semicolon: 'Semicolon',
  Quote: 'Quote',
  Backquote: 'Backquote',
  Minus: 'Minus',
  Equal: 'Equal',
  BracketLeft: 'BracketLeft',
  BracketRight: 'BracketRight',
  Backslash: 'Backslash',
};

function canonicalKey(raw) {
  if (!raw) return '';
  let s = String(raw).trim();
  const lower = s.toLowerCase();
  if (lower === 'spacebar' || lower === 'space') return 'Space';
  if (lower === 'return') return 'Enter';
  if (lower === 'esc') return 'Escape';
  if (lower === 'del') return 'Delete';
  if (/^[a-z]$/i.test(s)) return s.toUpperCase();
  if (/^[0-9]$/.test(s)) return s;
  if (/^f([1-9]|1[0-9]|2[0-4])$/i.test(s)) return s.toUpperCase();
  for (const [name] of Object.entries(NAMED_KEYS)) {
    if (lower === name.toLowerCase()) return name;
  }
  return s;
}

function keycodeFor(key) {
  const U = hookLib && hookLib.UiohookKey;
  if (!U) return undefined;
  if (/^[A-Z]$/.test(key) || /^[0-9]$/.test(key)) return U[key];
  const named = NAMED_KEYS[key];
  if (named) return U[named];
  return U[key];
}

// Single right-side modifier keys can be used on their own (hold Right Shift to talk).
// The modifier state in uiohook's keydown event includes the pressed modifier itself,
// so the parsed entry keeps that modifier flag set and `eventMatches` matches it.
const MODIFIER_ONLY_KEYS = {
  rightshift: { key: 'RightShift', keycode: 'ShiftRight', mod: 'shift' },
  shiftright: { key: 'RightShift', keycode: 'ShiftRight', mod: 'shift' },
  rightctrl: { key: 'RightCtrl', keycode: 'CtrlRight', mod: 'ctrl' },
  ctrlright: { key: 'RightCtrl', keycode: 'CtrlRight', mod: 'ctrl' },
  rightcontrol: { key: 'RightCtrl', keycode: 'CtrlRight', mod: 'ctrl' },
  controlright: { key: 'RightCtrl', keycode: 'CtrlRight', mod: 'ctrl' },
  rightalt: { key: 'RightAlt', keycode: 'AltRight', mod: 'alt' },
  altright: { key: 'RightAlt', keycode: 'AltRight', mod: 'alt' },
  rightmeta: { key: 'RightMeta', keycode: 'MetaRight', mod: 'meta' },
  metaright: { key: 'RightMeta', keycode: 'MetaRight', mod: 'meta' },
  rightwin: { key: 'RightMeta', keycode: 'MetaRight', mod: 'meta' },
};

function isModifierOnlyAccel(parsed) {
  return !!(parsed && parsed.modifierOnly);
}

function formatAccel(mods, key) {
  const parts = [];
  if (mods.ctrl) parts.push('Ctrl');
  if (mods.alt) parts.push('Alt');
  if (mods.shift) parts.push('Shift');
  if (mods.meta) parts.push('Meta');
  parts.push(key);
  return parts.join('+');
}

function parseAccel(accel) {
  const raw = String(accel || '').trim();
  const modifierOnly = MODIFIER_ONLY_KEYS[raw.toLowerCase().replace(/[\s_-]+/g, '')];
  if (modifierOnly) {
    const keycode = keycodeFor(modifierOnly.keycode);
    if (keycode === undefined) return null;
    const mods = { ctrl: false, alt: false, shift: false, meta: false };
    mods[modifierOnly.mod] = true;
    return { accel: modifierOnly.key, key: modifierOnly.key, keycode, modifierOnly: true, ...mods };
  }
  const parts = raw.split('+').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return null;
  const mods = { ctrl: false, alt: false, shift: false, meta: false };
  let key = '';
  for (const part of parts) {
    const p = part.toLowerCase();
    if (p === 'ctrl' || p === 'control') mods.ctrl = true;
    else if (p === 'alt') mods.alt = true;
    else if (p === 'shift') mods.shift = true;
    else if (p === 'meta' || p === 'win' || p === 'super' || p === 'cmd' || p === 'command') mods.meta = true;
    else key = canonicalKey(part);
  }
  if (!key || key === 'Escape') return null;
  if (!mods.ctrl && !mods.alt && !mods.shift && !mods.meta) return null; // need at least one modifier
  const keycode = keycodeFor(key);
  if (keycode === undefined) return null;
  return { accel: formatAccel(mods, key), key, keycode, ...mods };
}

function eventMatches(e, entry) {
  return (
    e.keycode === entry.keycode &&
    !!e.ctrlKey === entry.ctrl &&
    !!e.altKey === entry.alt &&
    !!e.shiftKey === entry.shift &&
    !!e.metaKey === entry.meta
  );
}

class HotkeyManager {
  constructor({ onDown, onUp, onCancel }) {
    this.onDown = onDown || (() => {});
    this.onUp = onUp || (() => {});
    this.onCancel = onCancel || (() => {});
    this.usingHook = false;
    this.started = false;
    this.combos = {};
    this.activeId = null;
    this.held = new Set();
    this.fallbackAccels = [];
    this.bound = this._boundHandler.bind(this);
  }

  start() {
    if (this.started) return this.usingHook;
    this.started = true;
    if (!hookLib) return false;
    try {
      hookLib.uIOhook.on('keydown', this.bound);
      hookLib.uIOhook.on('keyup', this.bound);
      hookLib.uIOhook.start();
      this.usingHook = true;
    } catch (err) {
      console.warn('[hotkey] failed to start uiohook:', err.message);
      this.usingHook = false;
    }
    return this.usingHook;
  }

  stop() {
    if (this.started && this.usingHook) {
      try {
        hookLib.uIOhook.off('keydown', this.bound);
        hookLib.uIOhook.off('keyup', this.bound);
        hookLib.uIOhook.stop();
      } catch { /* ignore */ }
    }
    this.unbind();
    this.started = false;
  }

  unbind() {
    for (const accel of this.fallbackAccels) {
      try { globalShortcut.unregister(accel); } catch { /* ignore */ }
    }
    this.fallbackAccels = [];
    this.combos = {};
    this.activeId = null;
    this.held.clear();
  }

  // combos: { dictation: 'Ctrl+Alt+Space', murmur: 'Ctrl+Alt+M' }
  // Returns { usingHook, bound: {dictation: canonicalAccel}, invalid: [ids] }.
  bind(combos) {
    this.unbind();
    const bound = {};
    const invalid = [];
    for (const [id, accel] of Object.entries(combos || {})) {
      if (!accel) continue;
      const parsed = parseAccel(accel);
      if (!parsed) {
        invalid.push(id);
        continue;
      }
      if (this.usingHook) {
        this.combos[id] = { id, ...parsed };
        bound[id] = parsed.accel;
      } else if (isModifierOnlyAccel(parsed)) {
        // Electron's globalShortcut cannot register a bare modifier; the global hook is needed.
        invalid.push(id);
      } else {
        try {
          const ok = globalShortcut.register(parsed.accel, () => this.onDown(id));
          if (!ok) {
            invalid.push(id);
            continue;
          }
          this.fallbackAccels.push(parsed.accel);
          this.combos[id] = { id, ...parsed };
          bound[id] = parsed.accel;
        } catch {
          invalid.push(id);
        }
      }
    }
    return { usingHook: this.usingHook, bound, invalid };
  }

  _boundHandler(event) {
    if (!event) return;
    const type = Number(event.type);
    if (type === EVENT_PRESSED) {
      const keycode = Number(event.keycode);
      if (this.held.has(keycode)) return; // auto-repeat while held
      this.held.add(keycode);
      if (keycode === ESCAPE_KEYCODE && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
        this.onCancel();
        return;
      }
      if (this.activeId) return;
      for (const entry of Object.values(this.combos)) {
        if (eventMatches(event, entry)) {
          this.activeId = entry.id;
          this.onDown(entry.id);
          break;
        }
      }
    } else if (type === EVENT_RELEASED) {
      const keycode = Number(event.keycode);
      this.held.delete(keycode);
      if (!this.activeId) return;
      const entry = this.combos[this.activeId];
      if (entry && keycode === entry.keycode) {
        const id = this.activeId;
        this.activeId = null;
        this.onUp(id);
      }
    }
  }
}

module.exports = { HotkeyManager, parseAccel, canonicalKey, formatAccel, isModifierOnlyAccel };
