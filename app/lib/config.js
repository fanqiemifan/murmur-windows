'use strict';

const fs = require('fs');
const path = require('path');

// Everything the Electron client needs to remember between launches.
// Server-side settings (API keys, ASR backend, punctuation style, local model) live in the server's settings.json.
const DEFAULTS = {
  serverUrl: 'http://127.0.0.1:8765',
  autoStartServer: true,
  serverDir: '',

  // Hotkeys (Electron accelerator syntax; the global hook maps them to uiohook keycodes).
  // RightShift is a modifier-only hold-to-talk trigger.
  hotkey: 'RightShift',
  murmurHotkey: 'Ctrl+Alt+M',
  hotkeyMode: 'hold', // 'hold' (release to finish) | 'toggle' (press again to finish)

  // Dictation defaults (kept in sync with the active mode for backwards compatibility).
  language: 'auto',
  polishEnabled: true,
  polishMode: 'auto', // auto | light | medium | restructure
  punctuationStyle: 'casual', // casual | formal
  attachClipboard: false,
  restoreClipboard: true,
  murmurTag: '想法',
  dashboardName: '',

  // Modes: local presets (name/icon/transcription/polish/output + optional foreground app triggers).
  modes: [],
  activeModeId: '',

  // Audio input and feedback.
  audioInputMode: 'single', // single | priority
  audioInputDeviceId: '',
  audioPriority: [], // [{ id, name }]
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  startSound: 'none', // none | ding | chime
  stopSound: 'none',
  soundVolume: 60,

  // Shell behaviour.
  minimizeToTray: true,
  autoLaunch: false,
  theme: 'system', // system | light | dark
  windowBounds: null,
  onboarded: false,
};

const ALLOWED_KEYS = new Set(Object.keys(DEFAULTS));
const VALID_LANGUAGES = new Set(['auto', 'zh', 'en']);
const VALID_POLISH_MODES = new Set(['auto', 'light', 'medium', 'restructure']);
const VALID_PUNCTUATION = new Set(['casual', 'formal']);
const VALID_SOUNDS = new Set(['none', 'ding', 'chime']);

function sanitizeMode(raw, index = 0) {
  raw = raw && typeof raw === 'object' ? raw : {};
  const isDefault = !!raw.isDefault;
  const id = String(raw.id || `mode_${Date.now().toString(36)}_${index}`).slice(0, 64);
  return {
    id,
    name: (String(raw.name || '未命名模式').trim() || '未命名模式').slice(0, 60),
    icon: String(raw.icon || '🎤').slice(0, 8) || '🎤',
    isEnabled: isDefault ? true : raw.isEnabled !== false,
    isDefault,
    outputMode: raw.outputMode === 'murmur' ? 'murmur' : 'paste',
    language: VALID_LANGUAGES.has(raw.language) ? raw.language : 'auto',
    polishEnabled: raw.polishEnabled !== false,
    polishMode: VALID_POLISH_MODES.has(raw.polishMode) ? raw.polishMode : 'auto',
    punctuationStyle: VALID_PUNCTUATION.has(raw.punctuationStyle) ? raw.punctuationStyle : 'casual',
    appNames: Array.isArray(raw.appNames)
      ? raw.appNames.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 40)
      : [],
  };
}

function defaultModeFromLegacy(data) {
  return sanitizeMode({
    id: 'default',
    name: '默认模式',
    icon: '🎤',
    isDefault: true,
    isEnabled: true,
    outputMode: 'paste',
    language: data.language,
    polishEnabled: data.polishEnabled,
    polishMode: data.polishMode,
    punctuationStyle: data.punctuationStyle,
    appNames: [],
  });
}

// Guarantees one default mode, at least one enabled mode, a valid active mode, and audio defaults.
function normalizeConfig(data) {
  let modes = Array.isArray(data.modes) ? data.modes.map((m, i) => sanitizeMode(m, i)) : [];
  if (!modes.length) modes = [defaultModeFromLegacy(data)];

  const seen = new Set();
  for (const mode of modes) {
    let id = mode.id;
    let n = 2;
    while (seen.has(id)) { id = `${mode.id}_${n}`; n += 1; }
    mode.id = id;
    seen.add(id);
  }

  if (!modes.some((m) => m.isEnabled)) modes[0].isEnabled = true;
  let def = modes.find((m) => m.isDefault);
  if (!def) {
    def = modes.find((m) => m.isEnabled) || modes[0];
    def.isDefault = true;
  }
  for (const mode of modes) {
    if (mode === def) mode.isEnabled = true;
    else mode.isDefault = false;
  }

  let active = modes.find((m) => m.id === data.activeModeId && m.isEnabled);
  if (!active) active = def;
  data.modes = modes;
  data.activeModeId = active.id;
  // Legacy fields follow the active mode.
  data.language = active.language;
  data.polishEnabled = active.polishEnabled;
  data.polishMode = active.polishMode;
  data.punctuationStyle = active.punctuationStyle;

  data.audioInputMode = data.audioInputMode === 'priority' ? 'priority' : 'single';
  data.audioInputDeviceId = typeof data.audioInputDeviceId === 'string' ? data.audioInputDeviceId : '';
  data.audioPriority = Array.isArray(data.audioPriority)
    ? data.audioPriority
      .filter((d) => d && typeof d === 'object' && d.id)
      .map((d) => ({ id: String(d.id), name: String(d.name || '麦克风') }))
    : [];
  data.echoCancellation = data.echoCancellation !== false;
  data.noiseSuppression = data.noiseSuppression !== false;
  data.autoGainControl = data.autoGainControl !== false;
  data.startSound = VALID_SOUNDS.has(data.startSound) ? data.startSound : 'none';
  data.stopSound = VALID_SOUNDS.has(data.stopSound) ? data.stopSound : 'none';
  const volume = Number(data.soundVolume);
  data.soundVolume = Number.isFinite(volume) ? Math.max(0, Math.min(100, Math.round(volume))) : 60;
  return data;
}

function cloneModes(modes) {
  return (modes || []).map((m) => ({ ...m, appNames: [...(m.appNames || [])] }));
}

class Config {
  constructor(userDataDir) {
    this.file = path.join(userDataDir, 'config.json');
    this.data = { ...DEFAULTS, modes: [], audioPriority: [] };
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
    normalizeConfig(this.data);
  }

  all() {
    return {
      ...this.data,
      modes: cloneModes(this.data.modes),
      audioPriority: this.data.audioPriority.map((d) => ({ ...d })),
    };
  }

  get(key) {
    if (key === 'modes') return cloneModes(this.data.modes);
    if (key === 'audioPriority') return this.data.audioPriority.map((d) => ({ ...d }));
    return this.data[key];
  }

  set(patch) {
    if (patch && typeof patch === 'object') {
      for (const [key, value] of Object.entries(patch)) {
        if (ALLOWED_KEYS.has(key)) this.data[key] = value;
      }
    }
    normalizeConfig(this.data);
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

module.exports = { Config, DEFAULTS, normalizeConfig, sanitizeMode };
