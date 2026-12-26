'use strict';

const fs = require('fs');
const path = require('path');

// Everything the Electron client needs to remember between launches.
// Server-side settings (API keys, ASR backend, punctuation style) live in the server's settings.json.
const DEFAULTS = {
  serverUrl: 'http://127.0.0.1:8765',
  autoStartServer: true,
  serverDir: '',

  // Hotkeys (Electron accelerator syntax; the global hook maps them to uiohook keycodes).
  hotkey: 'Ctrl+Alt+Space',
  murmurHotkey: 'Ctrl+Alt+M',
  hotkeyMode: 'hold', // 'hold' (release to finish) | 'toggle' (press again to finish)

  // Dictation behaviour.
  language: 'auto',
  polishEnabled: true,
  polishMode: 'auto', // auto | light | medium | restructure
  punctuationStyle: 'casual', // casual | formal
  attachClipboard: false,
  restoreClipboard: true,
  murmurTag: '想法',

  // Shell behaviour.
  minimizeToTray: true,
  autoLaunch: false,
  theme: 'system', // system | light | dark
  windowBounds: null,
  onboarded: false,
};

const ALLOWED_KEYS = new Set(Object.keys(DEFAULTS));

class Config {
  constructor(userDataDir) {
    this.file = path.join(userDataDir, 'config.json');
    this.data = { ...DEFAULTS };
    this.load();
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (raw && typeof raw === 'object') {
        for (const key of ALLOWED_KEYS) {
          if (raw[key] !== undefined) this.data[key] = raw[key];
        }
      }
    } catch {
      // first launch or unreadable file: keep defaults
    }
  }

  all() {
    return { ...this.data };
  }

  get(key) {
    return this.data[key];
  }

  set(patch) {
    if (patch && typeof patch === 'object') {
      for (const [key, value] of Object.entries(patch)) {
        if (ALLOWED_KEYS.has(key)) this.data[key] = value;
      }
    }
    this.save();
    return this.all();
  }

  save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, `${JSON.stringify(this.data, null, 2)}\n`, 'utf8');
      fs.renameSync(tmp, this.file);
    } catch (err) {
      console.error('[config] save failed:', err.message);
    }
  }
}

module.exports = { Config, DEFAULTS };
