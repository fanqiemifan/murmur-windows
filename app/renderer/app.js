'use strict';

/* global window, document, ResizeObserver */

const M = window.murmur;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

// ---------------------------------------------------------------------------------------------
// constants (labels mirror the macOS app's zh-Hans Localizable.strings)

const TAGS = ['想法', '待办', '疑问', '情绪', '日常'];
const TAG_META = {
  '想法': { cls: 'tag-idea', color: 'var(--idea)' },
  '待办': { cls: 'tag-todo', color: 'var(--amber-bright)' },
  '疑问': { cls: 'tag-question', color: 'var(--sky)' },
  '情绪': { cls: 'tag-mood', color: 'var(--pink)' },
  '日常': { cls: 'tag-note', color: 'var(--mint)' },
};
const POLISH_MODES = [
  ['auto', '自动（按停顿和重复判断）'],
  ['light', '轻度：只修正错别字与标点'],
  ['medium', '中度：去掉口头禅、理顺句子'],
  ['restructure', '重构：按意思重新组织'],
];
const POLISH_MODE_LABEL = Object.fromEntries(POLISH_MODES);
const LANGUAGES = [
  ['auto', '自动检测'],
  ['zh', '中文'],
  ['en', 'English'],
];
const VIEWS = ['dashboard', 'modes', 'transcribe', 'history', 'murmurs', 'dictionary', 'models', 'audio', 'settings'];
const VIEW_META = {
  dashboard: ['概览', '你的听写旅程'],
  modes: ['模式', '按任务和场景设置听写方式'],
  transcribe: ['转写音频', '把音频或视频文件转成文字'],
  history: ['历史记录', '搜索并回看每一次听写'],
  murmurs: ['碎碎念', '随口一说，留住想法'],
  dictionary: ['词典', '词语替换与词汇'],
  models: ['AI 模型', '语音识别、润色与决策模型'],
  audio: ['音频', '麦克风输入与录音提示音'],
  settings: ['设置', '快捷键、粘贴、导出与本地服务'],
};
const HANDOFF_AGENT = 'Agent';
const MILESTONES = [1000, 5000, 10000, 20000, 50000, 100000, 200000, 500000, 750000,
  1000000, 1200000, 1500000, 2000000, 2500000, 3000000, 4000000, 5000000, 7500000,
  10000000, 15000000];
const MILESTONE_STEP = 5000000;
const BOOKS = [
  ['《小王子》', 17000], ['《变形记》', 21935], ['《动物农场》', 29966], ['《了不起的盖茨比》', 47094],
  ["《哈利·波特与魔法石》", 76944], ['《霍比特人》', 95356], ['《傲慢与偏见》', 122000],
  ['《白鲸》', 208458], ['《魔戒》', 481103], ['《战争与和平》', 587287],
  ['《莎士比亚全集》', 884647], ['整套《哈利·波特》系列', 1084170], ['《追忆似水年华》', 1200000],
  ['《冰与火之歌》系列', 1770000, true], ['《大英百科全书》', 44000000], ['《牛津英语词典》', 59000000, true],
];
const SHELF_ITEMS = [
  ['message', '聊天消息', 30, 'var(--sky)', 'bubble', 'bubble'],
  ['email', '邮件', 150, 'var(--slate-soft)', 'envelope', 'envelope'],
  ['journal', '手账页', 300, 'var(--mint)', 'book', 'book'],
  ['coffee', '咖啡长谈', 1500, 'var(--amber-bright)', 'cup', 'cup'],
  ['story', '短篇小说', 7500, 'var(--ink)', 'bookOpen', 'bookOpen'],
  ['novel', '长篇小说', 80000, 'var(--coral)', 'books', 'books'],
];

const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  xmark: '<path d="M6 6l12 12M18 6 6 18"/>',
  xcircle: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.6" r=".9" fill="currentColor" stroke="none"/>',
  chevronRight: '<path d="m9 5 7 7-7 7"/>',
  chevronLeft: '<path d="m15 5-7 7 7 7"/>',
  chevronUp: '<path d="m5 15 7-7 7 7"/>',
  chevronDown: '<path d="m5 9 7 7 7-7"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.7 2.7L16 9.5"/>',
  copy: '<rect x="8" y="8" width="11" height="12" rx="2.2"/><path d="M16 8V6.2A2.2 2.2 0 0 0 13.8 4H6.2A2.2 2.2 0 0 0 4 6.2v8.6A2.2 2.2 0 0 0 6.2 17H8"/>',
  paperplane: '<path d="M20.5 3.5 3.2 10.2l6.5 2.5 2.5 6.5 8.3-15.7Z"/><path d="M9.7 12.7 20.5 3.5"/>',
  ellipsis: '<circle cx="5" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.7" fill="currentColor" stroke="none"/>',
  trash: '<path d="M4 7h16M9 7V5.2A1.2 1.2 0 0 1 10.2 4h3.6A1.2 1.2 0 0 1 15 5.2V7M6.5 7l.8 11.2A1.8 1.8 0 0 0 9.1 20h5.8a1.8 1.8 0 0 0 1.8-1.8L17.5 7M10 11v5M14 11v5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  plusCircle: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  arrowUpCircle: '<circle cx="12" cy="12" r="9"/><path d="M12 16V8M8.5 11.5 12 8l3.5 3.5"/>',
  arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/>',
  keyboard: '<rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M7 10h.01M10 10h.01M13 10h.01M16 10h.01M7 14h10"/>',
  waveform: '<path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/>',
  flame: '<path d="M12 3c.6 3.4 4.5 5.2 4.5 9.5A4.5 4.5 0 0 1 12 17a4.5 4.5 0 0 1-4.5-4.5c0-1.7.8-2.9 1.8-4 .3 1.3 1.2 2.1 2.1 2.5C11.1 8.9 10.9 5.7 12 3Z"/><path d="M9 20.5h6"/>',
  laptop: '<rect x="4" y="5" width="16" height="10" rx="2"/><path d="M2.5 19h19l-1.5-4H4l-1.5 4Z"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="3"/><path d="M11 18.5h2"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.3-4.3L4 8.5M4 4v4.5h4.5M4 13a8 8 0 0 0 14.3 4.3L20 15.5M20 20v-4.5h-4.5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  warning: '<path d="M12 4 2.8 19.5h18.4L12 4Z"/><path d="M12 10v4.5"/><circle cx="12" cy="17" r=".9" fill="currentColor" stroke="none"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15.5H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 5.5v15M8 7.5h8M8 11h6"/>',
  bookOpen: '<path d="M12 6.5c-1.8-1.4-4.4-2-8-2v13c3.6 0 6.2.6 8 2 1.8-1.4 4.4-2 8-2v-13c-3.6 0-6.2.6-8 2Z"/><path d="M12 6.5v13"/>',
  books: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15.5H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 5.5v15M8 7.5h8M8 11h6"/>',
  bubble: '<path d="M20.5 11.4a8 8 0 0 1-8 8H7.2L3 21.8v-6.9a8 8 0 1 1 17.5-3.5Z"/><path d="M8 10.8h8M8 14.6h5"/>',
  bubbleOnly: '<path d="M20.5 11.4a8 8 0 0 1-8 8H7.2L3 21.8v-6.9a8 8 0 1 1 17.5-3.5Z"/>',
  bubbleFill: '<path d="M20.5 11.4a8 8 0 0 1-8 8H7.2L3 21.8v-6.9a8 8 0 1 1 17.5-3.5Z" fill="currentColor"/>',
  cursor: '<path d="M9 4h6M9 20h6M12 4v16"/>',
  clipboard: '<rect x="5" y="5" width="14" height="16" rx="2.5"/><rect x="9" y="3" width="6" height="4" rx="1.5"/>',
  folder: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/>',
  sparkles: '<path d="m12 3 1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3ZM18.5 14.5l.9 2.3 2.3.9-2.3.9-.9 2.3-.9-2.3-2.3-.9 2.3-.9.9-2.3Z"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/>',
  calendar: '<rect x="4" y="5" width="16" height="15.5" rx="2.5"/><path d="M8 3v4M16 3v4M4 10h16"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.4V12l3 1.8"/>',
  envelope: '<rect x="3" y="5.5" width="18" height="13" rx="2.2"/><path d="m4 7 8 6 8-6"/>',
  cup: '<path d="M5 8h11v5.5a4.5 4.5 0 0 1-4.5 4.5h-2A4.5 4.5 0 0 1 5 13.5z"/><path d="M16 9.5h1.8a2.7 2.7 0 0 1 0 5.4H16"/>',
  cloud: '<path d="M7 18.5a4 4 0 0 1-.4-8A5.5 5.5 0 0 1 17.2 9a3.8 3.8 0 0 1-.7 9.5H7Z"/>',
  play: '<path d="M8 5.5v13l11-6.5-11-6.5Z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  stopCircle: '<circle cx="12" cy="12" r="9"/><rect x="9" y="9" width="6" height="6" rx="1.2" fill="currentColor" stroke="none"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M4.7 4.7l1.6 1.6M17.7 17.7l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.7 19.3l1.6-1.6M17.7 6.3l1.6-1.6"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 2.4 14.6 0 17M12 3.5c-2.4 2.4-2.4 14.6 0 17"/>',
  cpu: '<rect x="6.5" y="6.5" width="11" height="11" rx="2.2"/><path d="M9.5 3v3.5M14.5 3v3.5M9.5 17.5V21M14.5 17.5V21M3 9.5h3.5M3 14.5h3.5M17.5 9.5H21M17.5 14.5H21"/>',
  terminal: '<path d="m5 7 5 5-5 5M12 17h7"/>',
  fileAudio: '<path d="M6 3.5h8l4 4V20a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 20V5A1.5 1.5 0 0 1 6.5 3.5Z"/><path d="M9 13v3M12 11v7M15 13v3"/>',
};

function icon(name, size = 16, cls = '') {
  const body = ICONS[name] || ICONS.info;
  return `<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

const state = {
  view: 'dashboard',
  cfg: null,
  info: null,
  server: null,
  health: null,
  hotkey: null,
  dict: { phase: 'idle', mode: null },
  asks: [],
  dashboard: { items: [], loading: false, error: '' },
  lexStats: null,
  murmurStats: null,
  modes: { editor: null },
  transcribe: { queue: [], processing: false, cancelRequested: false, modeId: '', dragDepth: 0 },
  models: { modelInfo: null, loading: false, search: '', scope: 'all', settingsOpen: false },
  audio: { devices: [], loading: false, loaded: false },
  history: { q: '', items: [], loading: false, error: '', device: null, detailId: null, loaded: false },
  murmurs: { items: [], stats: null, q: '', tag: '', device: null, loading: false, error: '', collapsed: {}, draft: '', loaded: false },
  lexicon: { entries: [], stats: null, tab: 'fix', q: '', showCandidates: false, loading: false, error: '', loaded: false, settingsOpen: false },
  settings: { keys: null, asr: null, exportCfg: null, loaded: false, loading: false, error: '', exportOpen: {} },
  search: { query: '' },
  hotkeyCapture: null,
  pendingScroll: null,
};

// ---------------------------------------------------------------------------------------------
// small utilities

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function debounce(fn, ms) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

function pad2(n) { return String(n).padStart(2, '0'); }
function dateKey(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
function parseTs(ts) {
  if (!ts) return null;
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? null : d;
}
function isSameDay(ts, ref = new Date()) {
  const d = parseTs(ts);
  return !!d && dateKey(d) === dateKey(ref);
}
function fmtTime(ts) {
  const d = parseTs(ts);
  return d ? `${pad2(d.getHours())}:${pad2(d.getMinutes())}` : '';
}
function fmtDateSub(d) {
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const date = parseTs(d) || new Date(d);
  return `${weekdays[date.getDay()]}，${date.getMonth() + 1}月${date.getDate()}日`;
}
function fmtMurmurDayTitle(day) {
  const d = startOfDay(day);
  const today = startOfDay(new Date());
  const diff = Math.round((today - d) / 86400000);
  if (diff === 0) return '今天';
  if (diff === 1) return '昨天';
  if (diff > 1 && diff < 7) return `${diff} 天前`;
  return d.getFullYear() === today.getFullYear() ? '' : String(d.getFullYear());
}
function fmtHistoryDayTitle(day) {
  const d = startOfDay(day);
  const today = startOfDay(new Date());
  const diff = Math.round((today - d) / 86400000);
  if (diff === 0) return '今天';
  if (diff === 1) return '昨天';
  const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  if (d.getFullYear() === today.getFullYear()) {
    return `${weekdays[d.getDay()]}，${d.getMonth() + 1}月${d.getDate()}日`;
  }
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}
function fmtNumber(n) {
  return Number(n || 0).toLocaleString('en-US');
}
function fmtCompactNumber(n) {
  n = Number(n || 0);
  if (n >= 1e8) return `${(n / 1e8).toFixed(n % 1e8 === 0 ? 0 : 1)}亿`;
  if (n >= 1e4) return `${(n / 1e4).toFixed(n % 1e4 === 0 ? 0 : 1)}万`;
  return String(Math.round(n));
}
function fmtSavedTime(seconds) {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} 秒`;
  if (s < 3600) return `${Math.round(s / 60)} 分钟`;
  return `${Math.floor(s / 3600)} 小时 ${Math.round((s % 3600) / 60)} 分钟`;
}
function fmtClock(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
}
function fmtTalkTime(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  if (s < 60) return `${s} 秒`;
  return `${Math.floor(s / 60)} 分 ${s % 60} 秒`;
}
function countWords(text) {
  if (!text) return 0;
  const cjk = (String(text).match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
  const latin = (String(text).match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) || []).length;
  return cjk + latin;
}
function fmtTs(ts) {
  if (!ts) return '';
  const d = parseTs(ts);
  if (!d) return String(ts).replace('T', ' ').slice(0, 16);
  const now = new Date();
  const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  if (isSameDay(d, now)) return `今天 ${hm}`;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (isSameDay(d, y)) return `昨天 ${hm}`;
  if (d.getFullYear() === now.getFullYear()) return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${hm}`;
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${hm}`;
}

function toast(message, type = 'info', ms = 3000) {
  const root = $('#toasts');
  if (!root) return;
  const iconName = type === 'ok' ? 'checkCircle' : type === 'error' ? 'warning' : type === 'warn' ? 'warning' : 'info';
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span class="toast-icon">${icon(iconName, 16)}</span><span>${esc(message)}</span>`;
  root.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 200);
  }, ms);
}

function apiReq(method, path, opts) {
  return M.api.request(method, path, opts || {});
}

async function copyText(text) {
  const ok = await M.app.copyText(text);
  toast(ok ? '已复制到剪贴板' : '复制失败', ok ? 'ok' : 'error');
  return ok;
}

async function updateCfg(patch) {
  const cfg = await M.setConfig(patch);
  state.cfg = cfg;
  updateChrome();
  return cfg;
}

const HOTKEY_LABELS = {
  RightShift: '右 Shift',
  RightCtrl: '右 Ctrl',
  RightAlt: '右 Alt',
  RightMeta: '右 Win',
};

function hotkeyLabel(accel) {
  const raw = String(accel || '').trim();
  if (!raw) return '';
  return HOTKEY_LABELS[raw] || raw;
}

function switchHtml(attrs, checked, cls = '') {
  return `<label class="switch ${cls}"><input type="checkbox" ${attrs} ${checked ? 'checked' : ''} /><span class="track"></span></label>`;
}

function selectHtml(attrs, options, current) {
  return `<select class="select" ${attrs}>${options.map(([v, label]) =>
    `<option value="${esc(v)}" ${String(v) === String(current) ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>`;
}

// ---------------------------------------------------------------------------------------------
// modals / popovers

function openPrompt({ title, desc = '', value = '', placeholder = '', submitLabel = '保存', multiline = true }) {
  return new Promise((resolve) => {
    const root = $('#modalRoot');
    root.innerHTML = `<div class="modal-backdrop"><div class="modal">
      <h3>${esc(title)}</h3>${desc ? `<p class="modal-desc">${esc(desc)}</p>` : ''}
      ${multiline
        ? `<textarea id="modalInput" class="textarea" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`
        : `<input id="modalInput" class="input" value="${esc(value)}" placeholder="${esc(placeholder)}" />`}
      <div class="modal-actions">
        <button class="btn ghost" type="button" data-modal="cancel">取消</button>
        <button class="btn primary" type="button" data-modal="ok">${esc(submitLabel)}</button>
      </div>
    </div></div>`;
    const input = $('#modalInput');
    input.focus();
    try { input.select(); } catch { /* ignore */ }
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close(null);
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !multiline)) {
        e.preventDefault();
        submit();
      }
    };
    function close(valueOut) {
      document.removeEventListener('keydown', onKey, true);
      root.innerHTML = '';
      resolve(valueOut);
    }
    function submit() {
      const v = input.value.trim();
      if (!v) {
        input.focus();
        return;
      }
      close(v);
    }
    root.querySelector('[data-modal="cancel"]').onclick = () => close(null);
    root.querySelector('[data-modal="ok"]').onclick = submit;
    root.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => {
      if (e.target.classList.contains('modal-backdrop')) close(null);
    });
    document.addEventListener('keydown', onKey, true);
  });
}

function openConfirm({ title, message = '', confirmLabel = '确定', danger = false }) {
  return new Promise((resolve) => {
    const root = $('#modalRoot');
    root.innerHTML = `<div class="modal-backdrop"><div class="modal">
      <h3>${esc(title)}</h3>${message ? `<p class="modal-desc">${esc(message)}</p>` : ''}
      <div class="modal-actions">
        <button class="btn ghost" type="button" data-modal="cancel">取消</button>
        <button class="btn ${danger ? 'danger' : 'primary'}" type="button" data-modal="ok">${esc(confirmLabel)}</button>
      </div>
    </div></div>`;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close(false);
      }
    };
    function close(value) {
      document.removeEventListener('keydown', onKey, true);
      root.innerHTML = '';
      resolve(value);
    }
    root.querySelector('[data-modal="cancel"]').onclick = () => close(false);
    root.querySelector('[data-modal="ok"]').onclick = () => close(true);
    root.querySelector('.modal-backdrop').addEventListener('mousedown', (e) => {
      if (e.target.classList.contains('modal-backdrop')) close(false);
    });
    document.addEventListener('keydown', onKey, true);
    root.querySelector('[data-modal="ok"]').focus();
  });
}

function closePopover() {
  const root = $('#popoverRoot');
  if (root) root.innerHTML = '';
}

function showPopover(anchor, html) {
  const root = $('#popoverRoot');
  if (!root) return;
  root.innerHTML = `<div class="popover">${html}</div>`;
  const pop = root.firstElementChild;
  const rect = anchor.getBoundingClientRect();
  const pw = Math.max(120, pop.offsetWidth);
  const ph = pop.offsetHeight;
  let left = rect.right - pw;
  if (left < 8) left = Math.min(rect.left, window.innerWidth - pw - 8);
  if (left + pw > window.innerWidth - 8) left = window.innerWidth - pw - 8;
  let top = rect.bottom + 6;
  if (top + ph > window.innerHeight - 8) top = Math.max(8, rect.top - ph - 6);
  pop.style.left = `${Math.max(8, Math.round(left))}px`;
  pop.style.top = `${Math.round(top)}px`;
  if (rect.top - ph - 6 >= 8 && top === Math.round(rect.top - ph - 6)) {
    pop.classList.add('above');
  }
}

function showInfoPopover(anchor) {
  const msg = anchor.dataset.info || '';
  const root = $('#popoverRoot');
  const existing = root.firstElementChild;
  if (existing && existing._infoText === msg) { closePopover(); return; }
  showPopover(anchor, `<div class="pop-info">${esc(msg)}</div>`);
  const pop = root.firstElementChild;
  if (pop) pop._infoText = msg;
}

function closeDetailSheet() {
  state.history.detailId = null;
  const root = $('#sheetRoot');
  if (root) root.innerHTML = '';
}

function openPanel(html) {
  const root = $('#panelRoot');
  if (root) root.innerHTML = html;
}

function closePanel() {
  const root = $('#panelRoot');
  if (root) root.innerHTML = '';
  state.modes.editor = null;
  state.models.settingsOpen = false;
  closePopover();
}

// ---------------------------------------------------------------------------------------------
// server / chrome helpers

function serverConnected() {
  return !!(state.server && state.server.state === 'connected');
}

function isIphone(item) {
  const v = String((item && (item.source_device || item.device)) || '').toLowerCase();
  return ['iphone', 'ipad', 'ios', 'phone', 'mobile'].some((t) => v.includes(t));
}

function deviceInfo(item) {
  if (isIphone(item)) return { key: 'iphone', label: 'iPhone', cls: 'iphone', icon: 'phone' };
  return { key: 'windows', label: 'Windows', cls: '', icon: 'laptop' };
}

function deviceBadgeHtml(item) {
  const d = deviceInfo(item);
  return `<span class="device-badge ${d.cls}">${icon(d.icon, 11)}${esc(d.label)}</span>`;
}

function asrShortLabel(health) {
  const a = health && health.asr;
  if (!a) return '等待服务';
  if (a.backend === 'cloud') return `云端 · ${a.cloud_provider || ''}`;
  return `faster-whisper ${a.model || ''}`;
}

function asrStatusLine(health) {
  const a = health && health.asr;
  if (!a) return '本地服务未连接';
  if (a.backend === 'cloud') return `云端识别 · ${a.cloud_provider || ''}:${a.cloud_model || ''}`;
  return `faster-whisper ${a.model || ''} · ${(a.device || 'cpu').toUpperCase()} ${a.compute_type || ''} · ${a.loaded ? '已加载' : '加载中'}`;
}

function applyTheme() {
  const theme = (state.cfg && state.cfg.theme) || 'system';
  const root = document.documentElement;
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  else delete root.dataset.theme;
}

function updateChrome() {
  const cfg = state.cfg || {};
  const srv = state.server || {};
  const pill = $('#serverPill');
  if (pill) {
    pill.className = `server-pill state-${srv.state || 'idle'}`;
    const titles = {
      connected: '本地服务已连接',
      starting: '正在启动服务…',
      stopped: '本地服务未启动',
      idle: '检查本地服务…',
      missing: '缺少 server 目录',
      venv_missing: '缺少 Python 环境',
      provisioning: '正在初始化本地服务…',
      error: '本地服务异常',
    };
    $('#serverPillTitle').textContent = titles[srv.state] || '检查本地服务…';
    let sub = srv.baseUrl || cfg.serverUrl || '127.0.0.1:8765';
    if (srv.state === 'connected' && state.health && state.health.asr) {
      const a = state.health.asr;
      sub = a.backend === 'cloud' ? `云端 · ${a.cloud_provider || ''}` : `faster-whisper ${a.model || ''} · ${(a.device || 'cpu').toUpperCase()}`;
    }
    $('#serverPillSub').textContent = String(sub).replace(/^https?:\/\//, '');
  }
  const ver = $('#versionLabel');
  if (ver && state.info) ver.textContent = `v${state.info.version}`;
  const badge = $('#murmurBadge');
  if (badge) badge.classList.add('hidden');
  updateDictButtons();
}

function updateDictButtons() {
  const busy = state.dict && state.dict.phase !== 'idle';
  const label = { starting: '准备中…', recording: '录音中…', processing: '识别中…', finishing: '处理中…' }[state.dict.phase] || '开始听写';
  $$('[data-action="start-dictation"]').forEach((btn) => {
    btn.disabled = !!busy;
    const sp = btn.querySelector('.btn-label');
    if (sp) sp.textContent = label;
  });
  $$('[data-action="start-murmur"]').forEach((btn) => { btn.disabled = !!busy; });
}

function serverBannerHtml() {
  const srv = state.server || {};
  if (srv.state === 'connected') return '';
  let banner = '';
  if (srv.state === 'venv_missing') {
    banner = `<div class="banner warn">
      <div class="banner-icon">${icon('cloud', 18)}</div>
      <div class="grow"><strong>本地服务尚未初始化</strong><small>${esc(srv.message || '需要 Python 3.10+：首次使用会在 server 目录创建虚拟环境并安装 faster-whisper 等依赖。')}</small></div>
      <button class="btn primary" type="button" data-action="provision-server" data-cuda="0">自动初始化（CPU）</button>
      <button class="btn" type="button" data-action="provision-server" data-cuda="1" title="额外安装 CUDA 运行时（约 1 GB）">带 CUDA 初始化</button>
    </div>`;
  } else if (srv.state === 'provisioning') {
    banner = `<div class="banner"><div class="banner-icon">${icon('cloud', 18)}</div><div class="grow"><strong>正在初始化本地服务…</strong><small>${esc(srv.message || '')}</small></div></div>`;
  } else {
    const messages = {
      starting: ['正在启动本地服务…', '第一次启动或首次加载模型可能需要一点时间。'],
      stopped: ['本地服务未运行', '点击右侧按钮启动，或在「设置 → 本地服务」中开启自动启动。'],
      missing: ['找不到 server 目录', srv.message || '请保留 app/ 与 server/ 同级目录，或在设置里指定 server 目录。'],
      error: ['本地服务异常退出', srv.message || '查看日志了解详情。'],
    };
    const [title, sub] = messages[srv.state] || ['本地服务未连接', srv.message || '正在检查本地服务状态…'];
    banner = `<div class="banner ${srv.state === 'starting' ? '' : 'warn'}">
      <div class="banner-icon">${icon('cloud', 18)}</div>
      <div class="grow"><strong>${esc(title)}</strong><small>${esc(sub)}</small></div>
      <button class="btn" type="button" data-action="start-server">${srv.state === 'starting' ? '重新启动' : '启动本地服务'}</button>
    </div>`;
  }
  return banner;
}

// ---------------------------------------------------------------------------------------------
// sidebar search

const SEARCH_INDEX = [
  { view: 'dashboard', title: '概览', sub: '字数、连续天数、里程碑与最近听写', icon: 'calendar' },
  { view: 'modes', title: '模式', sub: '按任务和场景设置转写语言、润色与输出方式', icon: 'sparkles' },
  { view: 'transcribe', title: '转写音频', sub: '把音频或视频文件转成文字并存入历史', icon: 'waveform' },
  { view: 'history', title: '历史记录', sub: '搜索并回看每一次听写', icon: 'clock' },
  { view: 'murmurs', title: '碎碎念', sub: '记下想法、热力图、按标签筛选', icon: 'bubble' },
  { view: 'dictionary', title: '词典', sub: '词语替换与词汇', icon: 'book' },
  { view: 'dictionary', anchor: 'sec-replacements', title: '词语替换', sub: '词典 → 替换', icon: 'arrowRight' },
  { view: 'dictionary', anchor: 'sec-vocabulary', title: '词汇', sub: '词典 → 词汇', icon: 'book' },
  { view: 'models', title: 'AI 模型', sub: '本地与云端语音识别、润色与决策模型', icon: 'cpu' },
  { view: 'audio', title: '音频', sub: '麦克风、优先级顺序、录音提示音与录音行为', icon: 'mic' },
  { view: 'settings', anchor: 'sec-shortcuts', title: '快捷键', sub: '设置 → 快捷键', icon: 'keyboard' },
  { view: 'settings', anchor: 'sec-pasting', title: '听写与隐私', sub: '设置 → 保留剪贴板内容、附带剪贴板文本', icon: 'clipboard' },
  { view: 'settings', anchor: 'sec-export', title: '碎碎念与导出集成', sub: '设置 → Markdown、Webhook、Agent Handoff', icon: 'paperplane' },
  { view: 'settings', anchor: 'sec-local-server', title: '本地服务', sub: '设置 → 服务地址、启动与日志', icon: 'cloud' },
  { view: 'settings', anchor: 'sec-appearance', title: '外观与系统', sub: '设置 → 主题、托盘与开机启动', icon: 'sun' },
  { view: 'settings', anchor: 'sec-about', title: '关于', sub: '设置 → 版本与开源协议', icon: 'info' },
];

function renderSearchResults() {
  const q = state.search.query.trim().toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);
  const results = SEARCH_INDEX.filter((item) => {
    const hay = `${item.title} ${item.sub}`.toLowerCase();
    return tokens.every((t) => hay.includes(t));
  });
  let body = '';
  if (!results.length) {
    body = `<div class="search-empty"><div class="empty-state">
      <div class="empty-icon">${icon('search', 22)}</div>
      <h3>没有匹配的结果</h3><p>试试「快捷键」「润色」「碎碎念」或「服务」。</p>
    </div></div>`;
  } else {
    const groups = new Map();
    for (const r of results) {
      if (!groups.has(r.view)) groups.set(r.view, []);
      groups.get(r.view).push(r);
    }
    for (const [view, items] of groups) {
      body += `<h2>${esc(VIEW_META[view][0])}</h2><div class="grouped-card">${items.map((r) =>
        `<div class="search-result-row" data-action="search-open" data-view="${esc(r.view)}" data-anchor="${esc(r.anchor || '')}">
          <span class="sr-icon">${icon(r.icon, 15)}</span>
          <div class="sr-text"><div class="sr-title">${esc(r.title)}</div><div class="sr-sub">${esc(r.sub)}</div></div>
          <span class="sr-chev">${icon('chevronRight', 12)}</span>
        </div>`).join('')}</div>`;
    }
  }
  setView(`<div class="page" data-page="search"><div class="page-scroll"><div class="search-results">${body}</div></div></div>`, { preserve: false });
}

// ---------------------------------------------------------------------------------------------
// view switching

function updateNavActive() {
  $$('#nav .nav-item, .nav-secondary .nav-item').forEach((b) => {
    const active = !state.search.query.trim() && b.dataset.view === state.view;
    b.classList.toggle('active', active);
  });
}

function setView(html, { preserve = true } = {}) {
  const root = $('#view');
  if (!root) return;
  const oldScroll = root.querySelector('.page-scroll');
  const oldPage = root.querySelector('.page') ? root.querySelector('.page').dataset.page : '';
  const scrollTop = oldScroll ? oldScroll.scrollTop : 0;
  root.innerHTML = html;
  const newPage = root.querySelector('.page') ? root.querySelector('.page').dataset.page : '';
  if (preserve && oldPage && newPage === oldPage) {
    const el = root.querySelector('.page-scroll');
    if (el) el.scrollTop = scrollTop;
  }
  if (state.pendingScroll) applyPendingScroll();
}

function applyPendingScroll() {
  const anchor = state.pendingScroll;
  if (!anchor) return;
  const el = document.getElementById(anchor);
  if (el) {
    state.pendingScroll = null;
    el.scrollIntoView({ block: 'start', behavior: 'auto' });
  }
}

function renderView(opts = {}) {
  if (state.search.query.trim()) {
    renderSearchResults();
    updateNavActive();
    return;
  }
  if (state.view === 'dashboard') renderDashboard(opts);
  else if (state.view === 'modes') renderModes(opts);
  else if (state.view === 'transcribe') renderTranscribe(opts);
  else if (state.view === 'history') renderHistory(opts);
  else if (state.view === 'murmurs') renderMurmurs(opts);
  else if (state.view === 'dictionary') renderDictionary(opts);
  else if (state.view === 'models') renderModels(opts);
  else if (state.view === 'audio') renderAudio(opts);
  else if (state.view === 'settings') renderSettings(opts);
  updateNavActive();
}

function switchView(view) {
  if (!VIEWS.includes(view)) view = 'dashboard';
  state.view = view;
  state.search.query = '';
  const searchInput = $('#sidebarSearch');
  if (searchInput) { searchInput.value = ''; updateSearchChrome(); }
  closePopover();
  closeDetailSheet();
  closePanel();
  renderView({ preserve: false });
  loadViewData(view);
}

async function loadViewData(view) {
  try {
    if (view === 'dashboard') await loadDashboard();
    else if (view === 'transcribe') { /* queue lives in renderer state */ }
    else if (view === 'history') await loadHistory({ full: true });
    else if (view === 'murmurs') await loadMurmurs({ full: true });
    else if (view === 'dictionary') await loadLexicon();
    else if (view === 'models') await loadModelsData();
    else if (view === 'audio') await loadAudioDevices();
    else if (view === 'settings') await loadSettingsData();
  } catch (err) {
    console.error('load view failed', err);
  }
  applyPendingScroll();
}

async function refreshHealth() {
  const resp = await apiReq('GET', '/health', { timeoutMs: 2500 });
  if (resp.ok) state.health = resp.data;
  updateChrome();
  if (state.view === 'dashboard') renderDashboard({ preserve: true });
  else if (state.view === 'models' && !state.search.query.trim()) renderModels({ preserve: true });
}

function updateSearchChrome() {
  const input = $('#sidebarSearch');
  const clear = $('#searchClear');
  const keyHint = $('#searchKeyHint');
  if (!input) return;
  const hasText = input.value.length > 0;
  if (clear) clear.classList.toggle('hidden', !hasText);
  if (keyHint) keyHint.classList.toggle('hidden', hasText || document.activeElement === input);
}

// ---------------------------------------------------------------------------------------------
// DASHBOARD

async function loadDashboard() {
  state.dashboard.loading = true;
  if (state.view === 'dashboard' && !state.search.query.trim()) renderDashboard({ preserve: true });
  const [hist, lex, health, stats] = await Promise.all([
    apiReq('GET', '/v1/sessions/recent', { query: { limit: 100 }, timeoutMs: 5000 }),
    apiReq('GET', '/v1/lexicon/adaptive', { query: { limit: 1, events: 0 }, timeoutMs: 4000 }),
    apiReq('GET', '/health', { timeoutMs: 2500 }),
    apiReq('GET', '/v1/murmurs/stats', { query: { days: 140 }, timeoutMs: 4000 }),
  ]);
  if (hist.ok) {
    state.dashboard.items = (hist.data && hist.data.items) || [];
    state.dashboard.error = '';
  } else {
    state.dashboard.items = [];
    state.dashboard.error = hist.error || '';
  }
  if (lex.ok) state.lexStats = lex.data.stats || null;
  if (health.ok) state.health = health.data;
  if (stats.ok) state.murmurStats = stats.data || null;
  state.dashboard.loading = false;
  if (state.view === 'dashboard' && !state.search.query.trim()) renderDashboard({ preserve: true });
  updateChrome();
}

function dashboardMetrics() {
  const items = state.dashboard.items || [];
  const health = state.health || {};
  const totalCount = health.total_utterances != null ? Number(health.total_utterances) : items.length;
  const texts = items.map(historyText);
  const fetchedWords = texts.reduce((s, t) => s + countWords(t), 0);
  const fetchedDuration = items.reduce((s, it) => s + (Number(it.audio_ms) || 0) / 1000, 0);
  const scale = items.length && totalCount > items.length ? totalCount / items.length : 1;
  const totalWords = Math.round(fetchedWords * scale);
  const totalDuration = fetchedDuration * scale;

  const today = startOfDay(new Date());
  const todayItems = items.filter((it) => isSameDay(it.ts));
  const todayWords = todayItems.reduce((s, it) => s + countWords(historyText(it)), 0);

  const dayWords = new Map();
  const dayActive = new Map();
  let firstDay = null;
  for (const it of items) {
    const d = parseTs(it.ts);
    if (!d) continue;
    const key = dateKey(d);
    dayWords.set(key, (dayWords.get(key) || 0) + countWords(historyText(it)));
    dayActive.set(key, (dayActive.get(key) || 0) + 1);
    if (!firstDay || d < firstDay) firstDay = d;
  }

  // Streak: consecutive active days ending today (or yesterday when today is empty).
  let streak = 0;
  {
    const cursor = new Date(today);
    if (!dayActive.get(dateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
    while (dayActive.get(dateKey(cursor))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
  }
  let longest = 0;
  {
    const keys = Array.from(dayActive.keys()).sort();
    let run = 0; let prev = null;
    for (const key of keys) {
      const d = new Date(`${key}T00:00:00`);
      if (prev && (d - prev) === 86400000) run += 1; else run = 1;
      if (run > longest) longest = run;
      prev = d;
    }
  }
  let activeLast30 = 0;
  for (let i = 0; i < 30; i += 1) {
    const d = new Date(today); d.setDate(today.getDate() - i);
    if (dayActive.get(dateKey(d))) activeLast30 += 1;
  }

  // Week row (last 7 days, oldest first, today last)
  const week = [];
  const weekdayLabels = ['日', '一', '二', '三', '四', '五', '六'];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(today); d.setDate(today.getDate() - i);
    const active = !!dayActive.get(dateKey(d));
    week.push({ label: weekdayLabels[d.getDay()], isToday: i === 0, active });
  }

  // Typical day over the last 30 active days (today excluded)
  const recent = [];
  for (let i = 1; i <= 30; i += 1) {
    const d = new Date(today); d.setDate(today.getDate() - i);
    const w = dayWords.get(dateKey(d)) || 0;
    if (w > 0) recent.push(w);
  }
  let typical = null;
  if (recent.length >= 3) {
    const sorted = recent.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
    typical = { typical: median, best: sorted[sorted.length - 1] };
  }

  // Hourly activity today (24 values)
  const hourly = new Array(24).fill(0);
  for (const it of todayItems) {
    const d = parseTs(it.ts);
    if (!d) continue;
    hourly[d.getHours()] += countWords(historyText(it));
  }

  // Journey / milestones
  let next = MILESTONES[0];
  let prevMilestone = 0;
  const passed = [];
  for (const m of MILESTONES) {
    if (totalWords >= m) { passed.push(m); prevMilestone = m; } else { next = m; break; }
    next = m;
  }
  if (totalWords >= MILESTONES[MILESTONES.length - 1]) {
    const step = Math.floor(totalWords / MILESTONE_STEP) + 1;
    next = step * MILESTONE_STEP;
  }
  const progress = Math.min(1, Math.max(0, (totalWords - prevMilestone) / Math.max(next - prevMilestone, 1)));
  const toGo = Math.max(next - totalWords, 0);
  const dayCount = firstDay ? Math.max(1, Math.round((today - startOfDay(firstDay)) / 86400000) + 1) : 0;

  let weekWords = 0;
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(today); d.setDate(today.getDate() - i);
    weekWords += dayWords.get(dateKey(d)) || 0;
  }

  return {
    totalCount, totalWords, totalDuration, todayWords, todayCount: todayItems.length,
    streak, longest, activeLast30, week, typical, hourly, next, prevMilestone, progress,
    toGo, dayCount, passed, weekWords, dayWords,
  };
}

function milestoneText(n) {
  if (n >= 1000000) return `${(n / 1000000).toFixed(n % 1000000 === 0 ? 0 : 1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}K`;
  return String(n);
}

function benchmarkText(totalWords) {
  let matched = null;
  for (const [name, count, repeats] of BOOKS) {
    if (totalWords >= count) matched = [name, count, !!repeats];
  }
  const compact = fmtCompactNumber(totalWords);
  if (!matched) return `已听写 ${compact} 字。`;
  const [name, count, repeats] = matched;
  const times = Math.floor(totalWords / count);
  if (repeats && times >= 2) {
    return `已听写 ${compact} 字，相当于${name}${times === 2 ? '两遍' : `${times} 遍`}。`;
  }
  return `已听写 ${compact} 字，相当于${name}。`;
}

function greetingParts() {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return ['☀️', '早上好'];
  if (hour >= 12 && hour < 17) return ['👋', '下午好'];
  if (hour >= 17 && hour < 24) return ['🌙', '晚上好'];
  return ['👋', '你好'];
}

function shelfHtml(totalWords) {
  const unlocked = SHELF_ITEMS.filter(([, , words]) => totalWords >= words).length;
  const chips = SHELF_ITEMS.map(([, title, words, color, iconName]) => {
    const count = Math.floor(totalWords / words);
    const progress = (totalWords % words) / words;
    const isUnlocked = count > 0;
    const r = 14;
    const c = 2 * Math.PI * r;
    const dash = Math.max(progress, 0.002) * c;
    const ring = `<svg class="ring" viewBox="0 0 36 36" aria-hidden="true">
      <circle cx="18" cy="18" r="${r}" fill="none" stroke="var(--groove)" stroke-width="3"/>
      <circle cx="18" cy="18" r="${r}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round"
        stroke-dasharray="${dash.toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 18 18)"/>
      <g transform="translate(11.5 11.5) scale(.54)" color="${isUnlocked ? 'var(--slate)' : 'var(--neutral)'}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[iconName] || ICONS.bubble}</g>
    </svg>`;
    const value = isUnlocked ? `×${fmtCompactNumber(count)}` : `${Math.round(progress * 100)}%`;
    return `<div class="shelf-chip ${isUnlocked ? 'unlocked' : ''}" style="--chip-color:${color}" title="1 ${title} ≈ ${fmtNumber(words)} 字 · 下一个还差 ${Math.min(words - (totalWords % words), words)} 字">
      ${ring}
      <div class="chip-copy"><div class="chip-value ${isUnlocked ? '' : 'dim'}">${esc(value)}</div><div class="chip-title">${esc(title)}</div></div>
    </div>`;
  }).join('');
  return `<div>
    <div class="shelf-head"><span class="shelf-title">相当于写了</span><span class="shelf-count">${unlocked} / ${SHELF_ITEMS.length} 已解锁</span></div>
    <div class="shelf">${chips}</div>
  </div>`;
}

function streakTileHtml(m) {
  const squares = m.week.map((d) => {
    let cls = 'week-square';
    if (d.isToday) cls += d.active ? ' today-on' : ' today-off';
    else if (d.active) cls += ' active';
    return `<div class="week-day"><div class="${cls}"></div><span>${esc(d.label)}</span></div>`;
  }).join('');
  const notes = [];
  if (m.longest > 0) notes.push(`<div class="tile-note" style="--note-color:var(--warn)"><span class="dot"></span>最长连续 ${fmtNumber(m.longest)} 天</div>`);
  if (m.activeLast30 > 0) notes.push(`<div class="tile-note" style="--note-color:var(--slate)"><span class="dot"></span>近 30 天活跃 ${m.activeLast30} 天</div>`);
  return `<div class="tile card">
    <div class="tile-head"><span class="tile-label">连续天数</span><span class="tile-icon" style="color:var(--amber-bright)">${icon('flame', 20)}</span></div>
    <div class="tile-figure"><span class="value">${fmtNumber(m.streak)}</span><span class="unit">天</span></div>
    ${notes.length ? `<div style="margin-top:8px;display:flex;flex-direction:column;gap:3px">${notes.join('')}</div>` : ''}
    <div class="tile-bottom"><div class="week-row">${squares}</div></div>
  </div>`;
}

function todayTileHtml(m) {
  const maxHour = Math.max(1, ...m.hourly);
  const bars = m.hourly.map((v) => `<span style="height:${Math.max(2, Math.round((v / maxHour) * 46))}px"></span>`).join('');
  const notes = [];
  if (m.typical) notes.push(`<div class="tile-note" style="--note-color:var(--slate)"><span class="dot"></span>典型日 ${fmtNumber(m.typical.typical)} 字</div>`);
  if (m.todayCount === 0) notes.push('<div class="tile-sub">今天还没有听写。第一次听写会为今天定下节奏。</div>');
  return `<div class="tile card">
    <div class="tile-head"><span class="tile-label">今天</span><span class="tile-icon" style="color:var(--neutral)">${icon('calendar', 19)}</span></div>
    <div class="tile-figure"><span class="value">${fmtNumber(m.todayWords)}</span><span class="unit">字</span></div>
    ${notes.length ? `<div style="margin-top:6px;display:flex;flex-direction:column;gap:4px">${notes.join('')}</div>` : ''}
    <div class="tile-bottom">${m.todayWords > 0 ? `<div class="hour-bars">${bars}</div>` : ''}</div>
  </div>`;
}

function goalTileHtml(m) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const dash = Math.max(m.progress, 0.002) * c;
  const percent = Math.round(m.progress * 100);
  const pace = !m.typical || m.typical.typical < 1
    ? '每天说上几段，就能抵达。'
    : (() => {
      const days = Math.ceil(m.toGo / m.typical.typical);
      if (days <= 1) return '按最近的节奏，今天或明天就能抵达。';
      if (days > 365) return '按最近的节奏，还需一年以上。继续说。';
      return `按最近的节奏，大约还需 ${fmtNumber(days)} 天。`;
    })();
  const collected = m.passed.length > 0 ? `已收集 ${m.passed.length} 枚里程碑` : `满 ${fmtNumber(m.next)} 字解锁第一枚徽章。`;
  return `<div class="tile card" style="grid-column: span 2">
    <div class="tile-head"><span class="tile-label">下一个里程碑</span>${m.dayCount > 0 ? `<span class="tile-sub">旅程第 ${fmtNumber(m.dayCount)} 天</span>` : ''}</div>
    <div class="goal-row">
      <svg class="goal-ring" viewBox="0 0 100 100" aria-hidden="true">
        <defs><linearGradient id="goalGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="var(--slate-soft)"/><stop offset=".55" stop-color="var(--slate)"/><stop offset="1" stop-color="var(--ink)"/>
        </linearGradient></defs>
        <circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--groove)" stroke-width="11"/>
        <circle cx="50" cy="50" r="${r}" fill="none" stroke="url(#goalGrad)" stroke-width="11" stroke-linecap="round"
          stroke-dasharray="${dash.toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 50 50)"/>
        <text x="50" y="48" text-anchor="middle" font-size="22" font-weight="800" fill="var(--text)" font-family="var(--font-rounded)">${percent}%</text>
        <text x="50" y="63" text-anchor="middle" font-size="9" font-weight="600" fill="var(--text-secondary)">of ${esc(milestoneText(m.next))}</text>
      </svg>
      <div class="goal-copy">
        <div class="goal-figure">${fmtNumber(m.toGo)}<span class="unit">字待解锁</span></div>
        <div class="goal-pace">${esc(pace)}</div>
        <div class="goal-collected">${esc(collected)}</div>
      </div>
    </div>
  </div>`;
}

function askCardHtml(ask) {
  const kindLabel = { permission: '请求权限', question: '提问', stop: '已完成', notification: '通知' }[ask.kind] || ask.kind || '提问';
  const agent = ask.agent || 'Agent';
  return `<div class="reminder-card" data-ask="${esc(ask.id)}">
    <div class="reminder-icon" style="color:var(--amber-bright)">${icon(ask.kind === 'permission' ? 'lock' : 'bubble', 18)}</div>
    <div class="reminder-copy">
      <div class="reminder-title">${esc(kindLabel)} · ${esc(ask.title || agent)}${ask.tool_name ? ` · ${esc(ask.tool_name)}` : ''}</div>
      <div class="reminder-sub">${esc(ask.message || '')}</div>
    </div>
    <div class="ask-actions">
      ${ask.kind === 'permission'
        ? `<button class="btn tiny primary" type="button" data-action="ask-reply" data-id="${esc(ask.id)}" data-decision="allow">允许</button>
           <button class="btn tiny danger" type="button" data-action="ask-reply" data-id="${esc(ask.id)}" data-decision="deny">拒绝</button>`
        : ''}
      <button class="btn tiny" type="button" data-action="ask-voice" data-id="${esc(ask.id)}">语音回答</button>
      <button class="btn tiny ghost" type="button" data-action="ask-dismiss" data-id="${esc(ask.id)}">忽略</button>
    </div>
  </div>`;
}

function renderDashboard(opts = {}) {
  const cfg = state.cfg || {};
  const health = state.health;
  const mm = dashboardMetrics();
  const asks = state.asks || [];
  const recent = (state.dashboard.items || []).slice(0, 6);
  const [emoji, greeting] = greetingParts();
  const userName = (cfg.dashboardName && String(cfg.dashboardName).trim()) || state.info && state.info.userName || '你';
  const connected = serverConnected();
  const lexStats = state.lexStats || (health && health.adaptive_lexicon) || {};
  const murmurCount = health && health.murmurs_count != null ? health.murmurs_count : null;

  let subtitle;
  if (!state.dashboard.loaded && !state.dashboard.items.length && state.dashboard.loading) {
    subtitle = '正在汇总你的 Murmur 动态。';
  } else if (!state.dashboard.items.length && mm.totalCount === 0) {
    subtitle = mm.totalCount === 0 && !state.dashboard.loading ? '你的第一条听写会开启这段旅程。' : '正在汇总你的 Murmur 动态。';
  } else {
    subtitle = `过去 7 天说了 ${fmtNumber(mm.weekWords)} 字 · 连续 ${mm.streak} 天 · 今天 ${fmtNumber(mm.todayWords)} 字`;
  }

  const heroSub = mm.totalWords > 0
    ? `${esc('省下 ' + fmtSavedTime(Math.max(0, mm.totalWords / 40 * 60 - mm.totalDuration)) + ' · ' + benchmarkText(mm.totalWords))}`
    : '完成一次听写，这里就会开始累计字数与节省的时间。';

  const asksHtml = asks.length
    ? `<div style="display:flex;flex-direction:column;gap:10px;margin-bottom:16px">${asks.map(askCardHtml).join('')}</div>`
    : '';

  const statTiles = `
    <div class="tile-grid">
      <div class="tile card short">
        <div class="tile-head"><span class="tile-label">总听写</span><span class="tile-icon" style="color:var(--slate)">${icon('waveform', 19)}</span></div>
        <div class="tile-figure"><span class="value">${mm.totalCount != null ? esc(fmtNumber(mm.totalCount)) : '—'}</span><span class="unit">条</span></div>
        <div class="tile-sub" style="margin-top:4px">已保存的听写记录</div>
      </div>
      <div class="tile card short">
        <div class="tile-head"><span class="tile-label">碎碎念</span><span class="tile-icon" style="color:var(--ink)">${icon('bubble', 19)}</span></div>
        <div class="tile-figure"><span class="value">${murmurCount != null ? esc(fmtNumber(murmurCount)) : '—'}</span><span class="unit">条</span></div>
        <div class="tile-sub" style="margin-top:4px">${state.murmurStats ? `今日 ${fmtNumber(state.murmurStats.today_count || 0)} 条 · 连续 ${fmtNumber(state.murmurStats.streak_days || 0)} 天` : '随手一句，留住想法'}</div>
      </div>
      <div class="tile card short">
        <div class="tile-head"><span class="tile-label">词典</span><span class="tile-icon" style="color:var(--ink)">${icon('book', 19)}</span></div>
        <div class="tile-figure"><span class="value accent">${lexStats.active_total != null ? esc(fmtNumber(lexStats.active_total)) : '—'}</span><span class="unit">条</span></div>
        <div class="tile-sub" style="margin-top:4px">已生效的纠错与专词</div>
      </div>
      <div class="tile card short">
        <div class="tile-head"><span class="tile-label">识别引擎</span><span class="tile-icon" style="color:var(--slate)">${icon('sparkles', 19)}</span></div>
        <div class="tile-figure"><span class="value accent" style="font-size:22px;letter-spacing:-0.4px">${esc(asrShortLabel(health))}</span></div>
        <div class="tile-sub" style="margin-top:4px">${health && health.asr ? esc((health.asr.device || 'cpu').toUpperCase() + ' · ' + (health.asr.compute_type || '')) : '等待本地服务'}</div>
      </div>
    </div>`;

  const recentHtml = recent.length
    ? `<div class="grouped-card history-day-card">${recent.map((it, idx) => historyRowHtml(it, { compact: true, first: idx === 0 })).join('')}</div>`
    : `<div class="card empty-state" style="padding:34px 20px">
        <div class="empty-icon">${icon('waveform', 22)}</div>
        <h3>${connected ? '还没有听写记录' : '连接本地服务后这里会显示最近听写'}</h3>
        <p>按住 ${esc(hotkeyLabel(cfg.hotkey) || '快捷键')} 说一句话试试。</p>
      </div>`;

  setView(`<div class="page" data-page="dashboard">
    <div class="page-scroll">
      <div class="dashboard">
        ${serverBannerHtml()}
        <div class="greeting-row">
          <div>
            <div class="greeting-title"><span class="emoji">${emoji}</span>${esc(greeting)}，<button class="name" type="button" data-action="edit-name" title="点击修改称呼">${esc(userName)}</button>。</div>
            <p class="greeting-sub">${esc(subtitle)}</p>
          </div>
          <div class="greeting-actions">
            <span class="capsule-btn quiet" title="当前听写快捷键">${icon('keyboard', 14)}${esc(hotkeyLabel(cfg.hotkey) || '—')}</span>
            <button class="btn primary capsule-lg" type="button" data-action="start-dictation"><span class="btn-label">开始听写</span></button>
          </div>
        </div>

        ${asksHtml}

        <div class="bento">
          <section class="card hero-card">
            <div>
              ${mm.totalWords > 0
                ? `<div class="hero-label">你已经用 Murmur 说出了</div>
                   <div class="hero-figure"><span class="value">${fmtNumber(mm.totalWords)}</span><span class="unit">字</span></div>
                   <p class="hero-sub">${heroSub}</p>`
                : `<div class="hero-label">开始积累你的语言档案</div>
                   <p class="hero-sub">完成一次听写，这里就会开始累计字数与节省的时间。</p>`}
            </div>
            ${mm.totalWords > 0 ? shelfHtml(mm.totalWords) : ''}
          </section>

          ${mm.totalCount > 0 || state.dashboard.items.length ? `
          <div class="tile-grid">
            ${streakTileHtml(mm)}
            ${todayTileHtml(mm)}
            ${goalTileHtml(mm)}
          </div>` : ''}

          ${statTiles}

          <div class="section-head">
            <h2>最近听写</h2>
            <button class="link-btn" type="button" data-action="goto" data-view="history">查看全部 →</button>
          </div>
          ${recentHtml}
        </div>
      </div>
    </div>
  </div>`, { preserve: opts.preserve !== false });
  state.dashboard.loaded = true;
  updateDictButtons();
}

// ---------------------------------------------------------------------------------------------
// MODES

const MODE_ICONS = ['🎤', '✨', '💬', '✉️', '📝', '💡', '🌐', '📋', '✅', '🧠', '🎙️', '📊', '🧭', '⚡️', '🔧'];
const POLISH_SHORT = { auto: '自动润色', light: '轻度润色', medium: '中度润色', restructure: '重构润色' };

function getModes() {
  return (state.cfg && Array.isArray(state.cfg.modes)) ? state.cfg.modes : [];
}

function getActiveMode() {
  const modes = getModes();
  return modes.find((m) => m.id === (state.cfg && state.cfg.activeModeId) && m.isEnabled !== false)
    || modes.find((m) => m.isDefault)
    || modes.find((m) => m.isEnabled !== false)
    || modes[0]
    || null;
}

function localModelLabel() {
  const a = (state.health && state.health.asr) || {};
  if (a.backend === 'cloud') return `云端 · ${a.cloud_provider || ''}`.trim();
  return `faster-whisper ${a.model || 'small'}`;
}

function languageLabel(code) {
  const hit = LANGUAGES.find(([v]) => v === code);
  return hit ? hit[1] : '自动检测';
}

function modeSubtitleHtml(mode) {
  const parts = [];
  parts.push(`<span class="part">${icon('waveform', 11)}${esc(localModelLabel())}</span>`);
  if (mode.language && mode.language !== 'auto') {
    parts.push(`<span class="part">${icon('globe', 11)}${esc(languageLabel(mode.language))}</span>`);
  }
  if (mode.polishEnabled !== false) {
    parts.push(`<span class="part">${icon('sparkles', 11)}${esc(POLISH_SHORT[mode.polishMode] || '自动润色')}</span>`);
  }
  if (mode.outputMode === 'murmur') {
    parts.push(`<span class="part">${icon('bubble', 11)}存为碎碎念</span>`);
  }
  return parts.join('');
}

function modeTriggersHtml(mode) {
  const names = Array.isArray(mode.appNames) ? mode.appNames : [];
  if (!names.length) return '<div class="mode-triggers"></div>';
  const shown = names.slice(0, 2).map((n) => `<span class="trigger-chip">${esc(n)}</span>`).join('');
  const extra = names.length > 2 ? `<span class="trigger-chip">+${names.length - 2}</span>` : '';
  return `<div class="mode-triggers" title="${esc(names.join(', '))}">${shown}${extra}</div>`;
}

function modesListHtml() {
  const modes = getModes();
  if (!modes.length) {
    return `<div class="card empty-state" style="padding:40px 20px">
      <div class="empty-icon">${icon('sparkles', 22)}</div>
      <h3>创建第一个模式</h3>
      <p>设置 Murmur 如何转写和整理你的话语，然后在任意应用中开始听写。</p>
      <button class="btn primary" type="button" data-action="mode-new">新建模式</button>
    </div>`;
  }
  return `<div class="grouped-card">${modes.map((m) => {
    const status = m.isDefault
      ? `<span class="mode-default-label">${icon('checkCircle', 13)}默认</span>`
      : switchHtml(`data-mode-enable="${esc(m.id)}"`, m.isEnabled !== false, 'small');
    return `<div class="mode-row ${m.isEnabled === false ? 'disabled' : ''}">
      <div class="mode-main-hit" data-action="mode-edit" data-id="${esc(m.id)}">
        <div class="mode-tile">${esc(m.icon || '🎤')}</div>
        <div class="mode-copy">
          <div class="mode-name">${esc(m.name || '模式')}${m.id === (state.cfg && state.cfg.activeModeId) ? '' : ''}</div>
          <div class="mode-sub">${modeSubtitleHtml(m)}</div>
        </div>
      </div>
      ${modeTriggersHtml(m)}
      <div class="mode-status">${status}</div>
      <button class="ellipsis-btn mode-ellipsis" type="button" data-action="mode-menu" data-id="${esc(m.id)}" aria-label="更多操作" title="更多">${icon('ellipsis', 15)}</button>
    </div>`;
  }).join('')}</div>`;
}

function renderModes(opts = {}) {
  const modes = getModes();
  const info = '模式可帮助你针对不同的写作任务、工作流程和使用场景来设置 Murmur。当前模式会决定转写语言、润色程度、标点风格和输出方式。';
  setView(`<div class="page" data-page="modes">
    <header class="screen-header">
      <h1>模式</h1>
      <button class="info-btn" type="button" data-info="${esc(info)}" aria-label="说明">${icon('info', 14)}</button>
    </header>
    <div class="page-scroll">
      <div class="modes-wrap">
        ${serverBannerHtml()}
        <div class="modes-list-head">
          <span class="title">模式</span>
          <span class="count">${modes.length}</span>
          <span class="spacer"></span>
          <button class="btn" type="button" data-action="mode-new">${icon('plus', 13)}新建模式</button>
        </div>
        <div id="modesList">${modesListHtml()}</div>
        <p class="composer-hint" style="display:flex;align-items:center;gap:6px;margin-top:10px">${icon('keyboard', 12)}<span>录音时可在录音浮层里切换模式；前台应用匹配「触发应用」时会自动使用对应模式。</span></p>
      </div>
    </div>
  </div>`, { preserve: opts.preserve !== false });
  updateDictButtons();
}

function newModeDraft() {
  const active = getActiveMode();
  return {
    id: `mode_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    icon: '✨',
    isEnabled: true,
    isDefault: false,
    outputMode: active ? (active.outputMode === 'murmur' ? 'murmur' : 'paste') : 'paste',
    language: active ? active.language || 'auto' : 'auto',
    polishEnabled: active ? active.polishEnabled !== false : true,
    polishMode: active ? active.polishMode || 'auto' : 'auto',
    punctuationStyle: active ? active.punctuationStyle || 'casual' : 'casual',
    appNames: [],
  };
}

function openModeEditor(id) {
  const existing = id ? getModes().find((m) => m.id === id) : null;
  const draft = existing
    ? { ...existing, appNames: [...(existing.appNames || [])] }
    : newModeDraft();
  state.modes.editor = { id: existing ? existing.id : null, draft };
  renderModePanel();
}

function renderModePanel() {
  const editor = state.modes.editor;
  if (!editor) { closePanel(); return; }
  const d = editor.draft;
  const editing = !!editor.id;
  const original = editing ? getModes().find((m) => m.id === editor.id) : null;
  const canDelete = editing && original && !original.isDefault;
  const localModelText = localModelLabel();
  openPanel(`<aside class="side-panel" role="dialog" aria-label="编辑模式">
    <div class="side-panel-head">
      <button class="mode-icon-btn" type="button" data-action="mode-icon-pick" title="选择图标">${esc(d.icon || '🎤')}</button>
      <input id="modeNameInput" class="mode-name-input" type="text" value="${esc(d.name || '')}" placeholder="模式名称" autocomplete="off" maxlength="60" />
      <button class="icon-btn" type="button" data-action="mode-editor-close" aria-label="关闭" title="关闭">${icon('xmark', 14)}</button>
    </div>
    <div class="side-panel-body">
      <section class="panel-section">
        <div class="ps-title">触发条件</div>
        <div class="grouped-card">
          ${srowHtml({
            title: '触发应用',
            sub: '当前台应用名称匹配时自动使用这个模式。多个用逗号分隔，例如：ZCode, Notepad',
            control: `<input id="modeAppsInput" class="input" type="text" value="${esc((d.appNames || []).join(', '))}" placeholder="留空则不自动触发" autocomplete="off" />`,
            cls: 'column',
          })}
        </div>
      </section>
      <section class="panel-section">
        <div class="ps-title">转写</div>
        <div class="grouped-card">
          ${srowHtml({ title: '模型', sub: '在「AI 模型」页切换本地识别模型', control: `<span class="muted" style="font-size:12px;white-space:nowrap">${esc(localModelText)}</span>` })}
          ${srowHtml({ title: '语言', sub: '自动检测适合中英混合；也可以固定为中文或英文', control: selectHtml('data-mode-field="language"', LANGUAGES, d.language || 'auto') })}
        </div>
      </section>
      <section class="panel-section">
        <div class="ps-title">AI 润色</div>
        <div class="grouped-card">
          ${srowHtml({ title: '启用 AI 润色', sub: '清理口头禅、同音错字和标点', control: switchHtml('data-mode-field="polishEnabled"', d.polishEnabled !== false) })}
          ${srowHtml({ title: '润色程度', sub: 'auto 会根据停顿、重复和自纠正自动判断', control: selectHtml('data-mode-field="polishMode"', POLISH_MODES, d.polishMode || 'auto') })}
          ${srowHtml({ title: '标点风格', sub: '随性：句尾不加句号；正式：保留完整标点', control: selectHtml('data-mode-field="punctuationStyle"', [['casual', '随性 casual'], ['formal', '正式 formal']], d.punctuationStyle || 'casual') })}
        </div>
      </section>
      <section class="panel-section">
        <div class="ps-title">输出</div>
        <div class="grouped-card">
          ${srowHtml({ title: '输出方式', sub: '存为碎碎念时不会粘贴，直接收进碎碎念', control: selectHtml('data-mode-field="outputMode"', [['paste', '粘贴到光标处'], ['murmur', '存为碎碎念']], d.outputMode || 'paste') })}
        </div>
      </section>
      <section class="panel-section">
        <div class="ps-title">状态</div>
        <div class="grouped-card">
          ${srowHtml({ title: '设为默认模式', sub: '没有其他模式匹配时使用', control: switchHtml('data-mode-default=""', !!d.isDefault) })}
        </div>
      </section>
    </div>
    <div class="side-panel-foot">
      ${canDelete ? `<button class="btn danger" type="button" data-action="mode-editor-delete">删除</button>` : ''}
      <span class="spacer"></span>
      <button class="btn ghost" type="button" data-action="mode-editor-close">取消</button>
      <button class="btn primary" type="button" data-action="mode-editor-save">保存</button>
    </div>
  </aside>`);
}

async function saveModeEditor() {
  const editor = state.modes.editor;
  if (!editor) return;
  const d = editor.draft;
  const name = String(d.name || '').trim();
  if (!name) { toast('请填写模式名称', 'error'); const ni = $('#modeNameInput'); if (ni) ni.focus(); return; }
  const modes = getModes().map((m) => ({ ...m, appNames: [...(m.appNames || [])] }));
  if (modes.some((m) => m.id !== editor.id && m.name.toLowerCase() === name.toLowerCase())) {
    toast('已存在同名模式，请换一个名称', 'error');
    return;
  }
  const clean = {
    id: editor.id || d.id,
    name,
    icon: d.icon || '🎤',
    isEnabled: d.isDefault ? true : d.isEnabled !== false,
    isDefault: !!d.isDefault,
    outputMode: d.outputMode === 'murmur' ? 'murmur' : 'paste',
    language: d.language || 'auto',
    polishEnabled: d.polishEnabled !== false,
    polishMode: d.polishMode || 'auto',
    punctuationStyle: d.punctuationStyle || 'casual',
    appNames: Array.isArray(d.appNames) ? d.appNames.map((s) => String(s).trim()).filter(Boolean) : [],
  };
  if (clean.isDefault) for (const m of modes) m.isDefault = m.id === clean.id;
  const idx = modes.findIndex((m) => m.id === clean.id);
  if (idx >= 0) modes[idx] = clean; else modes.push(clean);
  const activeId = state.cfg && state.cfg.activeModeId;
  state.modes.editor = null;
  await updateCfg({ modes, activeModeId: activeId || clean.id });
  closePanel();
  if (state.view === 'modes') renderModes();
  toast(idx >= 0 ? '模式已更新' : `已新建模式「${name}」`, 'ok');
}

async function deleteModeById(id) {
  const modes = getModes();
  const target = modes.find((m) => m.id === id);
  if (!target) return;
  if (target.isDefault) { toast('默认模式无法删除，请先把其他模式设为默认', 'warn', 4000); return; }
  const ok = await openConfirm({ title: `要删除「${target.name}」吗？`, message: '删除后无法撤销。', confirmLabel: '删除', danger: true });
  if (!ok) return;
  const remaining = modes.filter((m) => m.id !== id).map((m) => ({ ...m, appNames: [...(m.appNames || [])] }));
  const activeId = state.cfg && state.cfg.activeModeId;
  await updateCfg({ modes: remaining, activeModeId: activeId === id ? '' : activeId });
  closePanel();
  if (state.view === 'modes') renderModes();
  toast('已删除模式', 'ok');
}

// ---------------------------------------------------------------------------------------------
// TRANSCRIBE AUDIO

function transcribeSelectedMode() {
  const active = getActiveMode();
  if (active && active.isEnabled !== false) return active;
  return getModes().find((m) => m.isEnabled !== false) || null;
}

function transcribeRowHtml(item) {
  const dur = Number(item.duration) || 0;
  const showDetail = item.status === 'completed' && item.expanded;
  const preview = item.status === 'completed' && !item.expanded ? item.text : '';
  let inner = '';
  if (item.status === 'pending') {
    inner = `<div class="queue-row-main">
      <span class="q-icon">${icon('clock', 15)}</span>
      <div class="q-name" title="${esc(item.path || item.name)}">${esc(item.name)}</div>
      <span class="q-preview"></span>
      <div class="q-right"><span class="q-status-text">等待中</span>
        <button class="icon-btn" type="button" style="width:24px;height:24px;background:transparent" data-action="transcribe-remove" data-id="${esc(item.id)}" title="移除" aria-label="移除">${icon('xcircle', 15)}</button>
      </div>
    </div>`;
  } else if (item.status === 'processing') {
    inner = `<div class="queue-row-main">
      <span class="q-icon"><span class="spin" aria-hidden="true"></span></span>
      <div class="q-name">${esc(item.name)}</div>
      <span class="q-preview"></span>
      <div class="q-right"><span class="q-status-text">${esc(item.phase || '正在转写…')}</span></div>
    </div>`;
  } else if (item.status === 'completed') {
    inner = `<div class="queue-row-main" data-action="transcribe-toggle" data-id="${esc(item.id)}" style="cursor:pointer">
      <span class="q-icon">${icon('checkCircle', 15)}</span>
      <div class="q-name" title="${esc(item.path || item.name)}">${esc(item.name)}</div>
      <span class="q-preview">${esc(preview || '')}</span>
      <div class="q-right">
        <button class="history-copy-btn" type="button" data-action="transcribe-copy" data-id="${esc(item.id)}" title="复制" aria-label="复制">${icon('copy', 13)}</button>
        ${dur > 0 ? `<span class="q-duration">${fmtClock(dur)}</span>` : ''}
        <span class="q-chev">${icon('chevronRight', 10)}</span>
      </div>
    </div>`;
  } else {
    inner = `<div class="queue-row-main">
      <span class="q-icon">${icon('warning', 15)}</span>
      <div class="q-name" style="max-width:45%">${esc(item.name)}</div>
      <span class="q-error">${esc(item.error || '转写失败')}</span>
      <div class="q-right"><button class="btn tiny" type="button" data-action="transcribe-retry" data-id="${esc(item.id)}">${icon('refresh', 13)}重试</button></div>
    </div>`;
  }
  let detail = '';
  if (showDetail) {
    const polishMissing = item.polish_error === 'no_api_key_or_empty';
    const polishText = polishMissing ? '未配置润色 API Key，本次保留识别原文' : item.polish_error;
    detail = `<div class="q-detail">
      <div class="q-result">${esc(item.text || '')}</div>
      ${polishText ? `<div class="${polishMissing ? 'q-note' : 'q-error'}">${polishMissing ? '' : `${icon('warning', 11)} `}${esc(polishText)}</div>` : ''}
      ${item.raw && item.raw !== item.text ? `<div class="q-actions">
        <button class="capsule-btn" type="button" data-action="transcribe-toggle-original" data-id="${esc(item.id)}">${icon('cursor', 13)}${item.showOriginal ? '隐藏原话' : '你说的内容'}</button>
        <button class="capsule-btn" type="button" data-action="transcribe-copy-original" data-id="${esc(item.id)}">${icon('copy', 13)}复制原话</button>
      </div>` : ''}
      ${item.showOriginal && item.raw ? `<div class="q-original"><div class="label">原文</div><div class="text">${esc(item.raw)}</div></div>` : ''}
      <div class="q-meta">
        ${item.model ? `<span>${icon('cpu', 11)}${esc(item.model)}</span>` : ''}
        ${item.polish_mode ? `<span>${icon('sparkles', 11)}${esc(POLISH_SHORT[item.polish_mode] || item.polish_mode)}</span>` : ''}
        ${item.asr_ms ? `<span>${icon('clock', 11)}${Math.round(item.asr_ms)} ms</span>` : ''}
      </div>
    </div>`;
  }
  return `<div class="queue-row ${esc(item.status)} ${item.expanded ? 'expanded' : ''}">${inner}${detail}</div>`;
}

function transcribeQueueHtml() {
  const q = state.transcribe.queue;
  return q.map(transcribeRowHtml).join('');
}

function renderTranscribe(opts = {}) {
  const queue = state.transcribe.queue;
  const modes = getModes().filter((m) => m.isEnabled !== false);
  const selected = transcribeSelectedMode();
  const pending = queue.filter((it) => it.status === 'pending').length;
  const completed = queue.filter((it) => it.status === 'completed').length;
  const failed = queue.filter((it) => it.status === 'failed').length;
  const processing = !!state.transcribe.processing;
  let actions = '';
  if (queue.length) {
    const modeLabelText = selected ? `${selected.icon || '🎤'} ${selected.name}` : '无可用模式';
    actions += `<button class="btn" type="button" data-action="transcribe-mode-picker" ${processing ? 'disabled' : ''} title="用于这些文件的模式">${esc(modeLabelText)} ${icon('chevronDown', 11)}</button>`;
    if (processing) {
      actions += `<button class="btn danger" type="button" data-action="transcribe-cancel">${icon('stopCircle', 13)}取消</button>`;
    } else if (pending > 0) {
      actions += `<button class="btn primary" type="button" data-action="transcribe-start" ${selected ? '' : 'disabled'}>${icon('play', 13)}开始</button>`;
    }
  }

  const body = queue.length
    ? `<div class="page-scroll">
        <div class="transcribe-queue">
          ${serverBannerHtml()}
          <div class="queue-head">
            <span class="title">文件</span>
            <span class="count">${queue.length}</span>
            ${completed > 0 ? `<span class="done">· ${completed} 个完成</span>` : ''}
            ${failed > 0 ? `<span class="failed-count">· ${failed} 个失败</span>` : ''}
            <span class="spacer"></span>
            <button class="btn tiny" type="button" data-action="transcribe-add">${icon('plus', 13)}添加文件</button>
            <button class="btn tiny ghost" type="button" data-action="transcribe-clear" ${processing ? 'disabled' : ''}>${icon('trash', 13)}清除</button>
          </div>
          <div class="grouped-card" id="transcribeList">${transcribeQueueHtml()}</div>
          <p class="composer-hint" style="margin-top:8px">将文件拖放到窗口任意位置可继续添加。</p>
        </div>
      </div>`
    : `<div class="transcribe-empty">
        ${serverBannerHtml()}
        <div class="drop-zone" id="dropZone">
          <span class="dz-icon">${icon('fileAudio', 30)}</span>
          <h3>将音频或视频文件拖放到此处</h3>
          <span class="or">或</span>
          <button class="btn" type="button" data-action="transcribe-add">选取文件</button>
        </div>
        <div class="drop-formats">支持 WAV、MP3、M4A、AIFF、MP4、MOV、AAC、FLAC、CAF、AMR、OGG、OPUS、3GP</div>
      </div>`;

  setView(`<div class="page" data-page="transcribe">
    <header class="screen-header">
      <h1>转写音频</h1>
      <div class="header-actions">${actions}</div>
    </header>
    ${body}
    <div id="dropOverlay" class="drop-overlay hidden">松开以添加文件</div>
  </div>`, { preserve: opts.preserve !== false });
  updateDictButtons();
}

function transcribeNextId() {
  return `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function addTranscribePaths(entries) {
  const existing = new Set(state.transcribe.queue.filter((it) => it.status !== 'failed').map((it) => it.path));
  let added = 0;
  for (const entry of entries || []) {
    const path = typeof entry === 'string' ? entry : (entry && entry.path);
    if (!path) continue;
    if (existing.has(path)) continue;
    existing.add(path);
    const name = (entry && entry.name) || String(path).split(/[\\/]/).pop() || '音频文件';
    state.transcribe.queue.push({
      id: transcribeNextId(), name, path, status: 'pending', phase: '',
      text: '', raw: '', duration: 0, asr_ms: 0, polish_ms: 0, polish_mode: '',
      polish_error: '', model: '', error: '', expanded: false, showOriginal: false,
    });
    added += 1;
  }
  if (added && state.view === 'transcribe') renderTranscribe({ preserve: true });
  return added;
}

async function pickTranscribeFiles() {
  if (!M.transcribe || !M.transcribe.pickFiles) { toast('当前版本不支持选择文件', 'error'); return; }
  try {
    const files = await M.transcribe.pickFiles();
    if (!files || !files.length) return;
    addTranscribePaths(files);
  } catch (err) {
    toast((err && err.message) || '无法选择文件', 'error');
  }
}

async function startTranscribeQueue() {
  if (state.transcribe.processing) return;
  const mode = transcribeSelectedMode();
  if (!mode) { toast('请选择一个已启用的模式', 'error'); return; }
  if (!state.transcribe.queue.some((it) => it.status === 'pending')) { toast('没有等待转写的文件', 'info', 2000); return; }
  state.transcribe.processing = true;
  state.transcribe.cancelRequested = false;
  if (state.view === 'transcribe') renderTranscribe({ preserve: true });

  const fields = {
    language: mode.language || 'auto',
    polish: mode.polishEnabled !== false ? 'true' : 'false',
    polish_mode: mode.polishEnabled !== false ? (mode.polishMode || 'auto') : undefined,
    punctuation_style: mode.punctuationStyle || 'casual',
    active_app: '音频转写',
    capture_mode: 'dictation',
    mode: 'dictation',
    sync_murmur: 'false',
    store: 'true',
    device: 'windows',
  };

  for (const item of state.transcribe.queue) {
    if (state.transcribe.cancelRequested) break;
    if (!state.transcribe.queue.includes(item)) continue;
    if (item.status !== 'pending') continue;
    item.status = 'processing';
    item.phase = mode.polishEnabled !== false ? '正在转写…' : '正在转写…';
    item.error = '';
    if (state.view === 'transcribe') renderTranscribe({ preserve: true });
    let resp;
    try {
      resp = await M.transcribe.run({ path: item.path, fields });
    } catch (err) {
      resp = { ok: false, error: (err && err.message) || String(err) };
    }
    if (resp && resp.ok && resp.data && resp.data.text && !resp.data.skipped) {
      const d = resp.data;
      item.status = 'completed';
      item.phase = '';
      item.text = d.text || '';
      item.raw = d.raw_verbatim || '';
      item.duration = Number(d.duration) || 0;
      item.asr_ms = Number(d.asr_ms) || 0;
      item.polish_ms = Number(d.polish_ms) || 0;
      item.model = d.model || '';
      item.polish_mode = d.polish_mode || '';
      item.polish_error = d.polish_error || '';
      item.error = '';
      item.expanded = true;
      state.transcribe.expandedId = item.id;
    } else {
      const d = (resp && resp.data) || {};
      item.status = 'failed';
      item.phase = '';
      item.expanded = false;
      item.error = (resp && resp.error) || (d.skipped ? '没有识别到语音，请换一个文件试试。' : '转写失败');
    }
    if (state.view === 'transcribe') renderTranscribe({ preserve: true });
    await new Promise((resolve) => setTimeout(resolve, 30));
  }

  state.transcribe.processing = false;
  const wasCancelled = state.transcribe.cancelRequested;
  state.transcribe.cancelRequested = false;
  if (state.view === 'transcribe') renderTranscribe({ preserve: true });
  refreshHealth();
  if (wasCancelled) toast('已取消剩余的排队文件', 'info', 2500);
}

function transcribeItem(id) {
  return state.transcribe.queue.find((it) => String(it.id) === String(id)) || null;
}

function updateTranscribeDropOverlay(show) {
  const overlay = $('#dropOverlay');
  if (overlay) overlay.classList.toggle('hidden', !show);
  const zone = $('#dropZone');
  if (zone) zone.classList.toggle('dragover', show);
}

// ---------------------------------------------------------------------------------------------
// HISTORY

function historyText(item) {
  return (item && (item.polished_text || item.user_edited_text || item.raw_verbatim)) || '';
}
function historyRaw(item) {
  return (item && (item.raw_verbatim || '')) || '';
}

function visibleHistoryItems() {
  let items = state.history.items || [];
  const dev = state.history.device;
  if (dev === 'iphone') items = items.filter(isIphone);
  else if (dev === 'windows') items = items.filter((it) => !isIphone(it));
  return items;
}

function historyRowHtml(item, opts = {}) {
  const finalText = historyText(item);
  const raw = historyRaw(item);
  const hasEnhanced = raw && finalText && raw !== finalText;
  const title = raw || finalText || '（空）';
  const preview = hasEnhanced ? finalText : '';
  const device = deviceBadgeHtml(item);
  const durSec = (Number(item.audio_ms) || 0) / 1000;
  const app = item.active_app || '';
  return `<div class="history-row" data-action="open-history" data-id="${esc(item.id)}" role="button" tabindex="0">
    <div class="history-icon">${icon('waveform', 16)}</div>
    <div class="history-copy">
      <div class="history-title">${esc(title.replace(/\s+/g, ' ').slice(0, 300))}</div>
      ${preview ? `<div class="history-preview">${esc(preview.replace(/\s+/g, ' ').slice(0, 300))}</div>` : ''}
    </div>
    <button class="history-copy-btn" type="button" data-action="copy-history" data-id="${esc(item.id)}" title="复制转写内容" aria-label="复制转写内容">${icon('copy', 13)}</button>
    <div class="history-side">
      <div class="history-time">${esc(fmtTime(item.ts))}</div>
      <div class="history-meta">${device}${durSec > 0 ? `<span class="history-duration">${fmtClock(durSec)}</span>` : ''}</div>
    </div>
  </div>`;
}

function historyListHtml() {
  const h = state.history;
  if (h.loading && !h.items.length) {
    return `<div class="empty-state"><div class="empty-icon">${icon('clock', 22)}</div><h3>正在加载…</h3></div>`;
  }
  if (h.error) {
    return `<div class="banner warn"><div class="banner-icon">${icon('warning', 18)}</div><div class="grow"><strong>加载失败</strong><small>${esc(h.error)}</small></div><button class="btn" type="button" data-action="refresh-history">重试</button></div>`;
  }
  const items = visibleHistoryItems();
  if (!items.length) {
    const filtered = !!(h.q.trim() || h.device);
    return `<div class="empty-state">
      <div class="empty-icon">${icon(h.q.trim() ? 'search' : 'bubble', 22)}</div>
      <h3>${h.q.trim() ? '没有匹配的转写记录' : filtered ? '这个设备上没有听写记录' : '你的听写历史会汇集在这里'}</h3>
      <p>${h.q.trim() ? '换个关键词试试。' : filtered ? '换一个设备筛选，或选择「全部设备」。' : '完成一次听写后，记录会出现在这里。'}</p>
    </div>`;
  }
  // Group by day (items already sorted newest first)
  const groups = [];
  let currentKey = null; let currentGroup = null;
  for (const it of items) {
    const d = parseTs(it.ts);
    if (!d) continue;
    const key = dateKey(d);
    if (key !== currentKey) {
      currentKey = key;
      currentGroup = { day: startOfDay(d), items: [] };
      groups.push(currentGroup);
    }
    currentGroup.items.push(it);
  }
  return groups.map((g) => {
    const totalDur = g.items.reduce((s, it) => s + (Number(it.audio_ms) || 0) / 1000, 0);
    const summary = `${g.items.length} 条记录${totalDur >= 1 ? ` · ${fmtTalkTime(totalDur)}` : ''}`;
    return `<div class="history-day-head"><span class="day-title">${esc(fmtHistoryDayTitle(g.day))}</span><span class="spacer"></span><span class="day-summary">${esc(summary)}</span></div>
      <div class="grouped-card history-day-card">${g.items.map((it, idx) => historyRowHtml(it, { first: idx === 0 })).join('')}</div>`;
  }).join('') + (items.length >= 100 ? `<div class="load-more"><span class="hint">已显示最近 ${items.length} 条</span></div>` : '');
}

function renderHistory(opts = {}) {
  const h = state.history;
  const dev = h.device;
  const iphoneCount = (h.items || []).filter(isIphone).length;
  // Keep counts out of the filter; server-side search does not know the device split until loaded.
  const seg = `<div class="segmented" role="tablist" aria-label="设备筛选">
      <button type="button" class="${!dev ? 'active' : ''}" data-action="history-device" data-device="">全部设备</button>
      <button type="button" class="${dev === 'windows' ? 'active' : ''}" data-action="history-device" data-device="windows">${icon('laptop', 11)}电脑</button>
      <button type="button" class="${dev === 'iphone' ? 'active' : ''}" data-action="history-device" data-device="iphone">${icon('phone', 11)}iPhone${iphoneCount ? ` ${iphoneCount}` : ''}</button>
    </div>`;
  setView(`<div class="page" data-page="history">
    <header class="history-header">
      <div class="history-search">
        <input id="historySearch" type="text" placeholder="搜索转写记录…" value="${esc(h.q)}" autocomplete="off" spellcheck="false" />
        ${h.loading ? '<span class="sr-only">正在搜索…</span>' : ''}
      </div>
      <div class="header-actions">
        ${seg}
        <button class="icon-btn" type="button" data-action="refresh-history" title="刷新" aria-label="刷新">${icon('refresh', 14)}</button>
      </div>
    </header>
    <div class="history-scroll" id="historyScroll"><div class="history-inner">
      ${serverBannerHtml()}
      <div id="historyList">${historyListHtml()}</div>
    </div></div>
  </div>`, { preserve: opts.preserve !== false });
  updateDictButtons();
}

function updateHistoryList() {
  const el = $('#historyList');
  if (el) el.innerHTML = historyListHtml();
}

async function loadHistory(opts = {}) {
  const full = !!opts.full;
  state.history.loading = true;
  if (!full && state.view === 'history') updateHistoryList();
  const q = state.history.q.trim();
  const resp = q
    ? await apiReq('GET', '/v1/sessions/search', { query: { q, limit: 100 } })
    : await apiReq('GET', '/v1/sessions/recent', { query: { limit: 100 } });
  if (resp.ok) {
    state.history.items = (resp.data && resp.data.items) || [];
    state.history.error = '';
  } else {
    state.history.items = [];
    state.history.error = resp.error || '加载失败';
  }
  state.history.loading = false;
  state.history.loaded = true;
  if (state.view !== 'history' || state.search.query.trim()) return;
  if (full) renderHistory();
  else updateHistoryList();
}

function detailItem(id) {
  const all = [...(state.history.items || []), ...(state.dashboard.items || [])];
  return all.find((it) => it.id === id) || null;
}

function renderHistoryDetail() {
  const root = $('#sheetRoot');
  if (!root) return;
  const item = detailItem(state.history.detailId);
  if (!item) { root.innerHTML = ''; state.history.detailId = null; return; }
  const list = visibleHistoryItems();
  const idx = list.findIndex((it) => it.id === item.id);
  const prev = idx > 0 ? list[idx - 1] : null; // newer
  const next = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null; // older
  const raw = historyRaw(item);
  const finalText = historyText(item);
  const hasEnhance = raw && finalText && raw !== finalText;
  const device = deviceInfo(item);
  const durSec = (Number(item.audio_ms) || 0) / 1000;
  const asrMs = Number(item.asr_ms) || 0;
  const polishMs = Number(item.polish_ms) || 0;
  const app = item.active_app || '未知应用';
  const subtitle = `${fmtHistoryDayTitle(parseTs(item.ts))} · ${fmtTime(item.ts)}`;
  const metaRows = [
    ['应用', app],
    ['来源', device.label],
    ['音频时长', durSec > 0 ? fmtClock(durSec) : '—'],
    ['识别耗时', asrMs > 0 ? `${Math.round(asrMs)} ms` : '—'],
    ['润色耗时', polishMs > 0 ? `${Math.round(polishMs)} ms` : '—'],
  ].map(([k, v]) => `<div class="meta-row"><span class="meta-key">${esc(k)}</span><span>${esc(v)}</span></div>`).join('');

  root.innerHTML = `<div class="modal-backdrop" data-detail-backdrop><div class="detail-sheet">
    <div class="detail-head">
      <div class="history-icon">${icon('waveform', 16)}</div>
      <div class="detail-copy">
        <div class="detail-title">${esc(app)}</div>
        <div class="detail-sub">${esc(subtitle)}</div>
      </div>
      <button class="icon-btn" type="button" data-action="detail-prev" title="上一条（更新）" aria-label="上一条" ${prev ? '' : 'disabled'}>${icon('chevronLeft', 14)}</button>
      <button class="icon-btn" type="button" data-action="detail-next" title="下一条（更早）" aria-label="下一条" ${next ? '' : 'disabled'}>${icon('chevronRight', 14)}</button>
      <button class="icon-btn" type="button" data-action="detail-close" title="关闭" aria-label="关闭">${icon('xmark', 14)}</button>
    </div>
    <div class="hairline"></div>
    <div class="detail-body">
      <div class="journal-step" style="--step-color:var(--ink)">
        <div class="step-rail"><div class="step-dot">${icon('mic', 11)}</div><div class="step-line"></div></div>
        <div>
          <div class="step-head"><span class="step-title">录制</span><span class="step-detail">${durSec > 0 ? fmtClock(durSec) : ''}</span></div>
          <div class="step-meta">${metaRows}</div>
        </div>
      </div>
      ${hasEnhance ? `<div class="journal-step" style="--step-color:var(--sky)">
        <div class="step-rail"><div class="step-dot">${icon('waveform', 11)}</div><div class="step-line"></div></div>
        <div>
          <div class="step-head"><span class="step-title">识别原文</span></div>
          <div class="step-text secondary">${esc(raw)}</div>
          <div class="step-actions"><button class="capsule-btn" type="button" data-action="copy-raw" data-id="${esc(item.id)}">${icon('copy', 13)}复制原话</button></div>
        </div>
      </div>` : ''}
      <div class="journal-step" style="--step-color:var(--ink)">
        <div class="step-rail"><div class="step-dot">${icon(hasEnhance ? 'sparkles' : 'check', 11)}</div><div class="step-line"></div></div>
        <div>
          <div class="step-head"><span class="step-title">${hasEnhance ? '已润色' : '转写'}</span></div>
          <div class="step-text">${esc(finalText)}</div>
          <div class="step-actions">
            <button class="capsule-btn" type="button" data-action="copy-history" data-id="${esc(item.id)}">${icon('copy', 13)}复制</button>
            <button class="capsule-btn" type="button" data-action="teach-edit" data-text="${esc(finalText)}" data-app="${esc(app)}">修正并教会它</button>
            <button class="capsule-btn" type="button" data-action="save-murmur-from-history" data-text="${esc(finalText)}">存为碎碎念</button>
          </div>
        </div>
      </div>
    </div>
    <div class="hairline"></div>
    <div class="detail-footer">
      <span class="word-count">${fmtNumber(countWords(finalText))} 字</span>
      <span class="spacer"></span>
      <button class="btn" type="button" data-action="copy-history" data-id="${esc(item.id)}">${icon('copy', 14)}复制</button>
    </div>
  </div></div>`;
}

function openHistoryDetail(id) {
  state.history.detailId = id;
  renderHistoryDetail();
}

// ---------------------------------------------------------------------------------------------
// MURMURS

function murmurText(m) {
  return (m && (m.polished_text || m.raw_verbatim || m.text)) || '';
}
function murmurTag(m) {
  return (m && (m.tag || (Array.isArray(m.tags) && m.tags[0]))) || '日常';
}
function tagPill(tag) {
  const meta = TAG_META[tag] || { cls: 'tag-note', color: 'var(--mint)' };
  return `<span class="tag-pill ${meta.cls}"><span class="dot"></span>${esc(tag)}</span>`;
}
function murmurDurationLabel(m) {
  const ms = Number(m.audio_ms || m.duration_ms || 0);
  if (!ms || ms <= 0) return '';
  return fmtClock(ms / 1000);
}

function murmurRowHtml(m) {
  const text = murmurText(m);
  const tag = murmurTag(m);
  const quoted = [];
  if (m.selection) quoted.push(`<div class="context-quote">${icon('cursor', 11)}<span>${esc(m.selection)}</span></div>`);
  if (m.clipboard) quoted.push(`<div class="context-quote">${icon('clipboard', 11)}<span>${esc(m.clipboard)}</span></div>`);
  const dur = murmurDurationLabel(m);
  const isVoice = m.source === 'voice';
  const sent = m.pa_status && m.pa_status !== 'pending';
  const meta = [
    tagPill(tag),
    deviceBadgeHtml(m),
    `<span class="meta-icon" title="${isVoice ? '语音' : '文字'}">${icon(isVoice ? 'mic' : 'keyboard', 11)}</span>`,
    dur ? `<span class="meta-dur">${esc(dur)}</span>` : '',
    m.active_app ? `<span>· ${esc(m.active_app)}</span>` : '',
  ].filter(Boolean).join('');

  return `<article class="murmur-row" data-murmur-id="${esc(m.id)}">
    <div class="murmur-time">${esc(fmtTime(m.ts))}</div>
    <div class="murmur-main">
      <div class="murmur-text">${esc(text)}</div>
      ${quoted.join('')}
      <div class="murmur-meta">${meta}</div>
    </div>
    <div class="murmur-actions">
      <button class="capsule-btn" type="button" data-action="copy-murmur" data-id="${esc(m.id)}">${icon('copy', 13)}<span class="label">复制</span></button>
      ${sent
        ? `<span class="sent-label">${icon('check', 13)}已发送</span>`
        : `<button class="capsule-btn" type="button" data-action="handoff-murmur" data-id="${esc(m.id)}">${icon('paperplane', 13)}发给 ${HANDOFF_AGENT}</button>`}
      <button class="ellipsis-btn" type="button" data-action="murmur-menu" data-id="${esc(m.id)}" aria-label="更多操作" title="更多">${icon('ellipsis', 15)}</button>
    </div>
  </article>`;
}

function filteredMurmurItems() {
  return state.murmurs.items || [];
}

function murmurTimelineHtml() {
  const m = state.murmurs;
  if (m.loading && !m.items.length) {
    return `<div class="empty-state"><div class="empty-icon">${icon('bubble', 22)}</div><h3>正在加载…</h3></div>`;
  }
  if (m.error) {
    return `<div class="banner warn"><div class="banner-icon">${icon('warning', 18)}</div><div class="grow"><strong>加载失败</strong><small>${esc(m.error)}</small></div><button class="btn" type="button" data-action="refresh-murmurs">重试</button></div>`;
  }
  const items = filteredMurmurItems();
  const q = m.q.trim();
  const hasFilter = !!(q || m.tag || m.device);
  if (!items.length) {
    return `<div class="empty-state">
      <div class="empty-icon">${icon(m.items.length === 0 && !hasFilter ? 'bubble' : 'search', 22)}</div>
      <h3>${hasFilter ? '没有匹配的碎碎念' : '还没有碎碎念'}</h3>
      <p>${hasFilter ? '换个关键词，或清除标签筛选。' : '在上面写一句，或听写时点录音浮层上的 💬。它会存进碎碎念，不会粘贴。'}</p>
      ${hasFilter ? '<button class="btn" type="button" data-action="show-all-murmurs">显示全部碎碎念</button>' : ''}
    </div>`;
  }
  // group by local day, newest first
  const groups = [];
  const map = new Map();
  for (const item of items) {
    const d = parseTs(item.ts);
    if (!d) continue;
    const key = dateKey(d);
    if (!map.has(key)) {
      const g = { key, day: startOfDay(d), items: [] };
      map.set(key, g);
      groups.push(g);
    }
    map.get(key).items.push(item);
  }
  return groups.map((g) => {
    const isCollapsed = !q && !!m.collapsed[g.key];
    const dots = g.items.slice(0, 12).map((it) => {
      const meta = TAG_META[murmurTag(it)] || { color: 'var(--mint)' };
      return `<span style="background:${meta.color}"></span>`;
    }).join('');
    return `<section class="murmur-day">
      <button class="murmur-day-head ${isCollapsed ? 'collapsed' : ''}" type="button" data-action="toggle-murmur-day" data-day="${esc(g.key)}">
        <span class="chev">${icon('chevronRight', 10)}</span>
        <span class="day-title">${esc(fmtMurmurDayTitle(g.day))}</span>
        <span class="day-sub">${esc(fmtDateSub(g.day))}</span>
        <span class="day-count">· ${g.items.length}</span>
        ${isCollapsed ? `<span class="mini-dots">${dots}</span>` : ''}
      </button>
      ${isCollapsed ? '' : `<div class="grouped-card">${g.items.map(murmurRowHtml).join('')}</div>`}
    </section>`;
  }).join('');
}

function heatmapHtml(stats) {
  const days = stats && Array.isArray(stats.heatmap) ? stats.heatmap : [];
  const map = new Map(days.map((d) => [d.date, d.count]));
  const maxCount = Math.max(1, ...days.map((d) => Number(d.count) || 0));
  const today = startOfDay(new Date());
  // Columns are weeks, oldest first; rows are weekdays starting Monday (zh calendar).
  const offset = (today.getDay() + 6) % 7; // 0 = Monday
  const lastColumnStart = new Date(today); lastColumnStart.setDate(today.getDate() - offset);
  const cols = [];
  for (let c = 0; c < 20; c += 1) {
    const cells = [];
    for (let r = 0; r < 7; r += 1) {
      const d = new Date(lastColumnStart);
      d.setDate(lastColumnStart.getDate() - 7 * (19 - c) + r);
      if (d > today) { cells.push('<div class="heatmap-cell" style="background:transparent"></div>'); continue; }
      const count = map.get(dateKey(d)) || 0;
      if (!count) { cells.push('<div class="heatmap-cell"></div>'); continue; }
      const level = Math.min(1, count / maxCount);
      const alpha = (0.25 + 0.75 * level).toFixed(2);
      cells.push(`<div class="heatmap-cell" style="background:var(--accent);opacity:${alpha}" title="${esc(fmtDateSub(d))}：${count} 条"></div>`);
    }
    cols.push(`<div class="heatmap-col">${cells.join('')}</div>`);
  }
  return cols.join('');
}

function murmurStatsSummaryItems() {
  const s = state.murmurs.stats || state.murmurStats || {};
  return {
    today: Number(s.today_count || 0),
    week: Number(s.last_7d_count != null ? s.last_7d_count : s.week_count || 0),
    total: Number(s.total_count || 0),
    streak: Number(s.streak_days || 0),
    tags: s.tags || {},
  };
}

function murmurTodayVoiceSeconds() {
  const todayItems = (state.murmurs.items || []).filter((it) => isSameDay(it.ts));
  return todayItems.reduce((sum, it) => sum + (Number(it.audio_ms) || 0) / 1000, 0);
}

function renderMurmurs(opts = {}) {
  const m = state.murmurs;
  const cfg = state.cfg || {};
  const stats = m.stats || state.murmurStats || {};
  const summary = murmurStatsSummaryItems();
  const tagCounts = summary.tags || {};
  const connected = serverConnected();
  const q = m.q.trim();
  const kindChips = [`<button class="pill ${!m.tag ? 'active' : ''}" type="button" data-action="filter-tag" data-tag="">全部 <span class="count">${summary.total}</span></button>`]
    .concat(TAGS.map((t) => {
      const meta = TAG_META[t];
      return `<button class="pill ${m.tag === t ? 'active' : ''}" type="button" data-action="filter-tag" data-tag="${esc(t)}"><span class="dot" style="background:${m.tag === t ? 'currentColor' : meta.color}"></span>${esc(t)} <span class="count">${Number(tagCounts[t] || 0)}</span></button>`;
    })).join('');
  const legend = TAGS.map((t) => `<span class="legend-item"><span class="dot" style="--legend-color:${TAG_META[t].color}"></span>${esc(t)} ${Number(tagCounts[t] || 0)}</span>`).join('');

  const header = `
    <header class="screen-header">
      <h1>碎碎念</h1>
      <div class="header-actions">
        <span class="status-line" title="保存在本机 SQLite">
          <span class="status-dot" style="background:${connected ? 'var(--ok)' : 'var(--warn)'}"></span>
          <span class="muted small">${connected ? '已存本机 · 已同步' : '已存本机'}</span>
        </span>
        <button class="icon-btn" type="button" data-action="refresh-murmurs" title="刷新" aria-label="刷新">${icon('refresh', 14)}</button>
      </div>
    </header>
    <p class="screen-subtitle">说一句，收一句。共 ${fmtNumber(summary.total)} 条 · 今日 ${fmtNumber(summary.today)} · 最近 7 天 ${fmtNumber(summary.week)}</p>`;

  const todayLine = [
    `<div class="tc-line"><span style="color:var(--amber-bright)">${icon('flame', 12)}</span>连续 ${fmtNumber(summary.streak)} 天</div>`,
    `<div class="tc-line"><span style="color:var(--slate)">${icon('waveform', 12)}</span>说了 ${fmtTalkTime(murmurTodayVoiceSeconds())}</div>`,
    `<div class="tc-line"><span style="color:var(--neutral)">${icon('bubble', 12)}</span>共 ${fmtNumber(summary.total)} 条</div>`,
  ].join('');

  setView(`<div class="page" data-page="murmurs">
    ${header}
    <div class="page-scroll">
      <div class="murmur-wrap">
        ${serverBannerHtml()}
        <div class="composer-block">
          <div class="composer-card">
            <span class="composer-icon">${icon('bubble', 16)}</span>
            <textarea id="murmurDraft" rows="1" placeholder="想到什么就写一句，回车收下…">${esc(m.draft || '')}</textarea>
            <button class="composer-send ${m.draft.trim() ? '' : 'hidden'}" id="murmurSend" type="button" data-action="murmur-submit" title="收下（回车）" aria-label="保存碎碎念">${icon('arrowUpCircle', 22)}</button>
            <button class="say-btn" type="button" data-action="start-murmur">${icon('mic', 14)}说一句</button>
          </div>
          <p class="composer-hint">听写时点录音浮层上的 💬，这一次会存进碎碎念，不会粘贴。${esc(hotkeyLabel(cfg.hotkey) || '快捷键')} 听写照常可用。</p>
        </div>

        <div class="overview">
          <div class="card today-card">
            <div class="tc-label">今天</div>
            <div class="tc-count"><strong>${fmtNumber(summary.today)}</strong><span>条</span></div>
            <div class="tc-lines">${todayLine}</div>
          </div>
          <div class="card heatmap-card">
            <div class="heatmap-head">
              <span class="heatmap-title">最近 20 周</span>
              <div class="heatmap-legend">${legend}</div>
            </div>
            <div class="heatmap">${heatmapHtml(stats)}</div>
          </div>
        </div>

        <div class="murmur-filter-bar">
          <div class="filter-top">
            <div class="search-field">
              <span class="search-icon">${icon('search', 14)}</span>
              <input id="murmurSearch" type="text" placeholder="搜索碎碎念" value="${esc(m.q)}" autocomplete="off" spellcheck="false" />
              <button class="clear-btn ${m.q ? '' : 'hidden'}" type="button" data-action="clear-murmur-search" aria-label="清除搜索">${icon('xcircle', 14)}</button>
            </div>
            <div class="segmented" aria-label="来源设备">
              <button type="button" class="${!m.device ? 'active' : ''}" data-action="murmur-device" data-device="">全部设备</button>
              <button type="button" class="${m.device === 'mac' ? 'active' : ''}" data-action="murmur-device" data-device="mac">${icon('laptop', 11)}电脑</button>
              <button type="button" class="${m.device === 'iphone' ? 'active' : ''}" data-action="murmur-device" data-device="iphone">${icon('phone', 11)}iPhone</button>
            </div>
          </div>
          <div class="kind-chips">${kindChips}</div>
          <div id="murmurResultCount" class="result-count ${q || m.tag || m.device ? '' : 'hidden'}">${(q || m.tag || m.device) ? `${state.murmurs.items.length} / ${summary.total} 条碎碎念` : ''}</div>
        </div>

        <div id="murmurTimeline">${murmurTimelineHtml()}</div>
      </div>
    </div>
  </div>`, { preserve: opts.preserve !== false });
  updateDictButtons();
  autoGrowDraft();
}

function autoGrowDraft() {
  const ta = $('#murmurDraft');
  if (!ta) return;
  ta.style.height = 'auto';
  ta.style.height = `${Math.min(92, Math.max(20, ta.scrollHeight))}px`;
}

async function loadMurmurs(opts = {}) {
  const full = !!opts.full;
  state.murmurs.loading = true;
  if (full && state.view === 'murmurs' && !state.search.query.trim()) renderMurmurs();
  const m = state.murmurs;
  const query = { limit: 200 };
  if (m.q.trim()) query.q = m.q.trim();
  if (m.tag) query.tag = m.tag;
  if (m.device === 'iphone') query.source_device = 'iphone';
  else if (m.device === 'mac') query.source_device = 'mac';
  const [listResp, statsResp] = await Promise.all([
    apiReq('GET', '/v1/murmurs', { query }),
    apiReq('GET', '/v1/murmurs/stats', { query: { days: 140 } }),
  ]);
  if (listResp.ok) {
    let items = (listResp.data && listResp.data.items) || [];
    if (m.device === 'mac') items = items.filter((it) => !isIphone(it));
    state.murmurs.items = items;
    state.murmurs.error = '';
  } else {
    state.murmurs.items = [];
    state.murmurs.error = listResp.error || '加载失败';
  }
  if (statsResp.ok) {
    state.murmurs.stats = statsResp.data || {};
    state.murmurStats = state.murmurs.stats;
  }
  state.murmurs.loading = false;
  state.murmurs.loaded = true;
  if (state.view !== 'murmurs' || state.search.query.trim()) return;
  if (full) renderMurmurs();
  else {
    const tl = $('#murmurTimeline');
    if (tl) tl.innerHTML = murmurTimelineHtml();
    const rc = $('#murmurResultCount');
    if (rc) {
      const show = !!(state.murmurs.q.trim() || state.murmurs.tag || state.murmurs.device);
      rc.classList.toggle('hidden', !show);
      rc.textContent = show ? `${state.murmurs.items.length} / ${fmtNumber((state.murmurs.stats || {}).total_count || 0)} 条碎碎念` : '';
    }
  }
}

function submitMurmurDraft() {
  const ta = $('#murmurDraft');
  const text = ((ta && ta.value) || state.murmurs.draft || '').trim();
  if (!text) return;
  state.murmurs.draft = '';
  if (ta) { ta.value = ''; autoGrowDraft(); }
  const send = $('#murmurSend');
  if (send) send.classList.add('hidden');
  const tag = (state.cfg && state.cfg.murmurTag) || '想法';
  apiReq('POST', '/v1/murmurs', { body: { text, tag, active_app: 'Murmur' } }).then(async (resp) => {
    if (resp.ok) {
      toast('已收下', 'ok');
      await loadMurmurs({ full: true });
      refreshHealth();
    } else toast(resp.error || '保存失败', 'error');
  }).catch((err) => toast((err && err.message) || '保存失败', 'error'));
}

// ---------------------------------------------------------------------------------------------
// DICTIONARY (adaptive lexicon)

function lexEntrySources(e) {
  if (!e || !e.sources) return {};
  if (typeof e.sources === 'object') return e.sources;
  try {
    const parsed = JSON.parse(e.sources);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}
function isManualLexEntry(e) {
  const s = lexEntrySources(e);
  return Number(s.manual || 0) > 0;
}

function dictRowHtml(e, tab) {
  const isFix = tab === 'fix';
  const active = e.status === 'active';
  const conf = typeof e.confidence === 'number' ? `${Math.round(e.confidence * 100)}%` : '';
  const dim = active ? '' : 'dim';
  const manual = isManualLexEntry(e);
  const left = isFix
    ? `<div class="fix-side ${dim}" title="${esc(e.wrong)}">${esc(e.wrong)}</div><span class="arrow-cell">${icon('arrowRight', 11)}</span>`
    : '';
  return `<div class="dict-row" data-lex-id="${esc(e.id)}">
    ${left}
    <div class="right-side ${dim}" title="${esc(e.right)}">${esc(e.right)}</div>
    ${isFix && active ? `<button class="usage-btn" type="button" data-action="lex-auto" data-id="${esc(e.id)}" data-auto="${e.auto_apply ? '0' : '1'}" title="总是替换 / 看语境">${e.auto_apply ? '总是替换' : '看语境'}${icon('chevronDown', 9)}</button>` : (isFix ? `<span class="usage-btn"></span>` : '')}
    <span class="confidence" title="置信度">${esc(conf)}</span>
    ${manual ? `<span class="badge-accent" style="font-size:10px">手动</span>` : ''}
    ${switchHtml(`data-lex-toggle="${esc(e.id)}"`, active, 'small')}
    <button class="icon-action" type="button" data-action="lex-delete" data-id="${esc(e.id)}" title="删除。以后不会再学习这条。" aria-label="删除">${icon('trash', 14)}</button>
  </div>`;
}

function dictContentHtml() {
  const lx = state.lexicon;
  const tab = lx.tab;
  const q = lx.q.trim().toLowerCase();
  const all = (lx.entries || []).filter((e) => e.kind === tab);
  const entries = q ? all.filter((e) => `${e.wrong || ''} ${e.right || ''}`.toLowerCase().includes(q)) : all;
  const manual = entries.filter(isManualLexEntry);
  const learned = entries.filter((e) => !isManualLexEntry(e));
  const listed = learned.filter((e) => e.status !== 'candidate');
  const candidates = learned.filter((e) => e.status === 'candidate');
  const expandCandidates = lx.showCandidates || !!q;
  const isFix = tab === 'fix';

  const manualComposer = isFix
    ? `<div class="dict-composer">
        <span class="plus-icon">${icon('plusCircle', 18)}</span>
        <input id="lexWrong" type="text" placeholder="原文（多个用逗号分隔）" autocomplete="off" />
        <span class="arrow">${icon('arrowRight', 11)}</span>
        <input id="lexRight" type="text" placeholder="替换文本" autocomplete="off" />
        <button class="btn primary" type="button" data-action="lex-add" data-kind="fix" disabled>添加</button>
      </div>`
    : `<div class="dict-composer">
        <span class="plus-icon">${icon('plusCircle', 18)}</span>
        <input id="lexRight" type="text" placeholder="添加词语到词汇" autocomplete="off" />
        <button class="btn primary" type="button" data-action="lex-add" data-kind="term" disabled>添加</button>
      </div>`;

  const emptyManual = isFix
    ? `<div class="empty-state">
        <div class="empty-icon">${icon('arrowRight', 20)}</div>
        <h3>还没有替换</h3>
        <p>修正经常听错的词语，或将简短短语扩展为更长的文本。</p>
        <div class="examples"><span class="example-chip" style="text-decoration:line-through">mur mer</span>${icon('arrowRight', 11)}<span style="font-size:12.5px;font-weight:600;color:var(--text-secondary)">Murmur</span></div>
      </div>`
    : `<div class="empty-state">
        <div class="empty-icon">${icon('book', 20)}</div>
        <h3>还没有词汇</h3>
        <p>添加人名、品牌和专业术语，让它们每次都能正确拼写。</p>
        <div class="examples"><span class="example-chip">Murmur</span><span class="example-chip">SwiftData</span><span class="example-chip">Kubernetes</span></div>
      </div>`;

  const manualCard = manual.length
    ? `<div>${manual.map((e) => dictRowHtml(e, tab)).join('')}</div>`
    : (q ? '<div class="dict-note-row">没有匹配的手动词典条目。</div>' : emptyManual);

  let learnedBody = '';
  if (lx.loading && !lx.entries.length) {
    learnedBody = `<div class="dict-note-row">正在读取自学习词典…</div>`;
  } else if (!learned.length) {
    learnedBody = `<div class="dict-note-row">${q ? '没有匹配的自学习条目。' : '还没有学到内容。粘贴后修正一个词，它就会出现在这里。'}</div>`;
  } else if (!listed.length && !candidates.length) {
    learnedBody = `<div class="dict-note-row">没有匹配的词典条目。</div>`;
  } else {
    const rows = listed.map((e) => dictRowHtml(e, tab)).join('');
    const cand = candidates.length
      ? `<button class="dict-candidate-toggle" type="button" data-action="lex-toggle-candidates">
          <span style="display:grid;transform:rotate(${expandCandidates ? 90 : 0}deg);transition:transform .18s">${icon('chevronRight', 11)}</span>
          <span>${candidates.length} 个候选，尚未使用</span>
          <span class="spacer"></span>
        </button>
        ${expandCandidates ? `<div class="dict-divider"></div>${candidates.map((e) => dictRowHtml(e, tab)).join('')}` : ''}`
      : '';
    learnedBody = `${rows}${listed.length && candidates.length ? '<div class="dict-divider"></div>' : ''}${cand}`;
    if (!listed.length && candidates.length) learnedBody = cand;
  }

  const infoManual = isFix ? '这里的替换由你维护，听写结果粘贴后会按这些规则改写。' : '这里的词汇由你维护，帮助识别模型和润色保留人名、术语与专有拼写。';
  const infoLearned = '本地服务会从你粘贴后所做的修正中自动学习。总是替换：每次见到都改；看语境：让润色模型判断。';
  const anchorId = isFix ? 'sec-replacements' : 'sec-vocabulary';
  return `<div id="${anchorId}">
    <section class="dict-section">
      <div class="dict-list-head">
        <span class="list-title">手动词典</span>
        <span class="list-count">${manual.length}</span>
        <button class="info-btn" type="button" data-info="${esc(infoManual)}" aria-label="说明">${icon('info', 13)}</button>
        <span class="source-label">由你维护</span>
        <span class="spacer"></span>
      </div>
      <div class="grouped-card">
        ${manualComposer}
        <div class="dict-divider"></div>
        ${manualCard}
      </div>
    </section>
    <section class="dict-section">
      <div class="dict-list-head">
        <span class="list-title">自学习词典</span>
        <span class="list-count">${listed.length}</span>
        <button class="info-btn" type="button" data-info="${esc(infoLearned)}" aria-label="说明">${icon('info', 13)}</button>
        <span class="source-label">本地服务自动学习</span>
        <span class="spacer"></span>
      </div>
      <div class="grouped-card">
        ${learnedBody}
      </div>
    </section>
  </div>`;
}

function renderDictionary(opts = {}) {
  const lx = state.lexicon;
  const entries = lx.entries || [];
  const fixCount = entries.filter((e) => e.kind === 'fix').length;
  const termCount = entries.filter((e) => e.kind === 'term').length;
  const infoMessage = '词语替换在转写之后运行；词汇帮助受支持的识别模型和 AI 润色识别姓名、术语与特殊拼写。';
  setView(`<div class="page" data-page="dictionary">
    <header class="screen-header">
      <h1>词典</h1>
      <button class="info-btn" type="button" data-info="${esc(infoMessage)}" aria-label="说明">${icon('info', 14)}</button>
      <div class="header-actions">
        <button class="icon-btn" type="button" data-action="dict-settings" title="词典设置" aria-label="词典设置">${icon('gear', 14)}</button>
      </div>
    </header>
    <div class="scope-bar">
      <div class="scope-pills">
        <button class="pill ${lx.tab === 'fix' ? 'active' : ''}" type="button" data-action="lex-tab" data-tab="fix">替换 <span class="count">${fixCount}</span></button>
        <button class="pill ${lx.tab === 'term' ? 'active' : ''}" type="button" data-action="lex-tab" data-tab="term">词汇 <span class="count">${termCount}</span></button>
      </div>
      <div class="search-field">
        <span class="search-icon">${icon('search', 13)}</span>
        <input id="dictSearch" type="text" placeholder="搜索词典" value="${esc(lx.q)}" autocomplete="off" spellcheck="false" />
        <button class="clear-btn ${lx.q ? '' : 'hidden'}" type="button" data-action="clear-dict-search" aria-label="清除搜索">${icon('xcircle', 13)}</button>
      </div>
    </div>
    <div class="page-scroll">
      <div class="page-inner narrow">
        <div id="dictContent">${dictContentHtml()}</div>
        <p class="hint" style="margin:0 4px">${lx.stats && lx.stats.last_mined_at ? `上次挖掘：${esc(fmtTs(lx.stats.last_mined_at))} · ` : ''}已生效 ${fmtNumber((lx.stats && lx.stats.active_total) || 0)} 条 · 自动替换 ${fmtNumber((lx.stats && lx.stats.auto_apply) || 0)} 条</p>
      </div>
    </div>
  </div>`, { preserve: opts.preserve !== false });
}

function updateDictionaryContent() {
  const el = $('#dictContent');
  if (el) el.innerHTML = dictContentHtml();
  const lx = state.lexicon;
  const entries = lx.entries || [];
  const btns = $$('.scope-bar .pill');
  if (btns.length === 2) {
    btns[0].innerHTML = `替换 <span class="count">${entries.filter((e) => e.kind === 'fix').length}</span>`;
    btns[1].innerHTML = `词汇 <span class="count">${entries.filter((e) => e.kind === 'term').length}</span>`;
    btns[0].classList.toggle('active', lx.tab === 'fix');
    btns[1].classList.toggle('active', lx.tab === 'term');
  }
}

function openDictionarySettings() {
  const lx = state.lexicon;
  const stats = lx.stats || {};
  const root = $('#sheetRoot');
  if (!root) return;
  root.innerHTML = `<div class="modal-backdrop" data-dict-settings-backdrop><div class="modal" style="width:min(480px,100%)">
    <h3>词典设置</h3>
    <p class="modal-desc">Murmur 会从你对听写文本所做的更正中学习。</p>
    <div class="grouped-card" style="margin-bottom:10px">
      <div class="srow"><div class="srow-main"><div class="srow-title">词典自动学习</div><div class="srow-sub">本地服务会从修正中学习词语替换和词汇。</div></div><div class="srow-control"><span class="badge-ok">已开启</span></div></div>
      <div class="srow"><div class="srow-main"><div class="srow-title">已生效</div></div><div class="srow-control"><span class="muted">${fmtNumber(stats.active_total || 0)} 条</span></div></div>
      <div class="srow"><div class="srow-main"><div class="srow-title">自动替换</div></div><div class="srow-control"><span class="muted">${fmtNumber(stats.auto_apply || 0)} 条</span></div></div>
      <div class="srow"><div class="srow-main"><div class="srow-title">上次挖掘</div></div><div class="srow-control"><span class="muted">${stats.last_mined_at ? esc(fmtTs(stats.last_mined_at)) : '还没有'}</span></div></div>
    </div>
    <div class="modal-actions">
      <button class="btn" type="button" data-action="dict-mine">立即挖掘</button>
      <button class="btn primary" type="button" data-action="dict-settings-close">完成</button>
    </div>
  </div></div>`;
}

async function loadLexicon() {
  state.lexicon.loading = true;
  if (state.view === 'dictionary' && !state.search.query.trim()) renderDictionary();
  const resp = await apiReq('GET', '/v1/lexicon/adaptive', { query: { limit: 500, events: 10 } });
  if (resp.ok) {
    state.lexicon.entries = ((resp.data && resp.data.entries) || []).filter((e) => e.status !== 'deleted');
    state.lexicon.stats = (resp.data && resp.data.stats) || {};
    state.lexicon.error = '';
    state.lexStats = state.lexicon.stats;
  } else {
    state.lexicon.error = resp.error || '加载失败';
  }
  state.lexicon.loading = false;
  state.lexicon.loaded = true;
  if (state.view === 'dictionary' && !state.search.query.trim()) renderDictionary();
}

// ---------------------------------------------------------------------------------------------
// AI MODELS

const CLOUD_ASR_PROVIDERS = [
  { id: 'openrouter', name: 'OpenRouter', model: 'Cohere Transcribe 2', desc: 'OpenRouter 托管', keyField: 'openrouter_api_key', keyTitle: 'OpenRouter API Key' },
  { id: 'cohere', name: 'Cohere', model: 'Cohere Transcribe 2', desc: 'Cohere 官方 API', keyField: 'cohere_api_key', keyTitle: 'Cohere API Key' },
];

function modelSearchMatches(q, ...parts) {
  if (!q) return true;
  const hay = parts.join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((t) => hay.includes(t));
}

async function loadModelsData() {
  state.models.loading = true;
  if (state.view === 'models' && !state.search.query.trim()) renderModels();
  const [modelResp, asrResp, keysResp, healthResp] = await Promise.all([
    apiReq('GET', '/v1/settings/model', { timeoutMs: 4000 }),
    apiReq('GET', '/v1/settings/asr', { timeoutMs: 4000 }),
    apiReq('GET', '/v1/settings/keys', { timeoutMs: 4000 }),
    apiReq('GET', '/health', { timeoutMs: 2500 }),
  ]);
  if (modelResp.ok) state.models.modelInfo = modelResp.data;
  if (asrResp.ok) state.settings.asr = asrResp.data;
  if (keysResp.ok) state.settings.keys = keysResp.data;
  if (healthResp.ok) state.health = healthResp.data;
  state.models.loading = false;
  if (state.view === 'models' && !state.search.query.trim()) renderModels();
}

function modelChoices() {
  const info = state.models.modelInfo;
  if (info && Array.isArray(info.choices) && info.choices.length) return info.choices;
  const asrH = (state.health && state.health.asr) || {};
  const name = (info && info.model) || asrH.model || 'small';
  return [
    { name, label: `${name} · 当前`, current: true },
  ];
}

function modelsContentHtml() {
  const keys = state.settings.keys || {};
  const asr = state.settings.asr || {};
  const health = state.health || {};
  const asrH = health.asr || {};
  const backend = asr.backend || asrH.backend || 'local';
  const cloudProvider = asr.cloud_provider || 'openrouter';
  const q = state.search.query.trim();
  const scope = state.models.scope || 'all';
  const choices = modelChoices();
  const localModelName = (state.models.modelInfo && state.models.modelInfo.model) || asrH.model || '';
  const showLocal = scope === 'all' || scope === 'local';
  const showCloud = scope === 'all' || scope === 'cloud';
  const sections = [];

  if (showLocal) {
    const rows = choices
      .filter((c) => modelSearchMatches(q, 'faster-whisper', c.name, c.label, '本地'))
      .map((c) => {
        const isCurrent = backend === 'local' && c.name === localModelName;
        const extra = [];
        extra.push('本地 · faster-whisper · CTranslate2');
        if (isCurrent) {
          extra.push(`${(asrH.device || 'cpu').toUpperCase()} ${asrH.compute_type || ''}`.trim());
          if (asrH.loaded) extra.push('已加载');
        }
        return `<div class="model-row">
          <div class="model-tile">${icon('waveform', 17)}</div>
          <div class="model-copy">
            <div class="model-name">faster-whisper ${esc(c.name)}</div>
            <div class="model-sub">${esc(extra.join(' · '))}</div>
          </div>
          <div class="model-actions">
            ${isCurrent
              ? `<span class="model-badge current">${icon('check', 11)}当前</span>`
              : `<button class="btn tiny" type="button" data-action="model-use-local" data-model="${esc(c.name)}">使用</button>`}
          </div>
        </div>`;
      }).join('');
    if (rows) sections.push(`<section class="model-section">
      <div class="modes-list-head"><span class="title">本地模型</span><span class="count">${choices.length}</span></div>
      <div class="grouped-card">${rows}</div>
    </section>`);
  }

  if (showCloud) {
    const providerRows = CLOUD_ASR_PROVIDERS.map((p) => {
      const configured = !!keys[`${p.keyField}_configured`];
      const isCurrent = backend === 'cloud' && cloudProvider === p.id;
      const sub = `${p.model} · ${p.desc}${configured ? '' : ' · 未配置 Key'}`;
      if (!modelSearchMatches(q, p.name, p.desc, p.model, '云端', '语音识别', 'cohere', 'openrouter')) return '';
      return `<div class="model-row">
        <div class="model-tile">${icon('cloud', 17)}</div>
        <div class="model-copy">
          <div class="model-name">${esc(p.name)}</div>
          <div class="model-sub">${esc(sub)}</div>
        </div>
        <div class="model-actions">
          ${configured ? '<span class="model-badge key-ok">已配置</span>' : '<span class="model-badge key-off">未配置</span>'}
          ${isCurrent
            ? `<span class="model-badge current">${icon('check', 11)}当前</span>`
            : `<button class="btn tiny" type="button" data-action="model-use-cloud" data-provider="${esc(p.id)}" ${configured ? '' : 'disabled'}>设为当前</button>`}
        </div>
      </div>`;
    }).join('');
    const openrouterKey = modelSearchMatches(q, 'openrouter', 'api key', 'cohere transcribe', '云端')
      ? keyBoxHtml({ field: 'openrouter_api_key', title: 'OpenRouter API Key', desc: '云端识别（OpenRouter）', configured: keys.openrouter_api_key_configured, inputId: 'keyOpenrouter' })
      : '';
    const cohereKey = modelSearchMatches(q, 'cohere', 'api key', 'cohere transcribe', '云端')
      ? keyBoxHtml({ field: 'cohere_api_key', title: 'Cohere API Key', desc: '云端识别（Cohere 官方）', configured: keys.cohere_api_key_configured, inputId: 'keyCohere' })
      : '';
    const keyHtml = (openrouterKey || cohereKey) ? `<div class="model-key-grid">${openrouterKey}${cohereKey}</div>` : '';
    if (providerRows || keyHtml) {
      sections.push(`<section class="model-section">
        <div class="modes-list-head"><span class="title">云端语音识别</span><span class="count">${CLOUD_ASR_PROVIDERS.length}</span></div>
        <div class="grouped-card">${providerRows}${keyHtml}</div>
      </section>`);
    }

    const polishName = health.polish_model || keys.polish_model || 'deepseek-flash';
    const polishUrl = keys.polish_api_url || 'https://api.deepseek.com/v1/chat/completions';
    const polishRow = modelSearchMatches(q, '润色', 'polish', polishName, 'deepseek', 'openai', '云端')
      ? `<div class="model-row">
          <div class="model-tile">${icon('sparkles', 17)}</div>
          <div class="model-copy">
            <div class="model-name">润色模型 · ${esc(polishName)}</div>
            <div class="model-sub">OpenAI 兼容接口 · ${esc(polishUrl)}</div>
          </div>
          <div class="model-actions">
            ${keys.polish_api_key_configured ? '<span class="model-badge key-ok">已配置</span>' : '<span class="model-badge key-off">未配置 Key</span>'}
          </div>
        </div>`
      : '';
    const geminiRow = modelSearchMatches(q, '决策模型', 'gemini', '碎碎念', 'cloud')
      ? `<div class="model-row">
          <div class="model-tile">${icon('sparkles', 17)}</div>
          <div class="model-copy">
            <div class="model-name">决策模型 · Gemini（可选）</div>
            <div class="model-sub">帮助判断哪些话值得留作碎碎念</div>
          </div>
          <div class="model-actions">
            ${keys.gemini_api_key_configured ? '<span class="model-badge key-ok">已配置</span>' : '<span class="model-badge key-off">未配置</span>'}
          </div>
        </div>`
      : '';
    const polishKey = modelSearchMatches(q, '润色', 'polish', 'api key', 'deepseek')
      ? keyBoxHtml({ field: 'polish_api_key', title: '润色 API Key', desc: `默认模型 ${keys.polish_model || 'deepseek-flash'} · 任意 OpenAI 兼容接口`, configured: keys.polish_api_key_configured, inputId: 'keyPolish' })
      : '';
    const geminiKey = modelSearchMatches(q, '决策', 'gemini', 'api key')
      ? keyBoxHtml({ field: 'gemini_api_key', title: '决策模型 Key（Gemini，可选）', desc: '帮助判断哪些话值得留作碎碎念', configured: keys.gemini_api_key_configured, inputId: 'keyGemini' })
      : '';
    const polishKeyHtml = (polishKey || geminiKey) ? `<div class="model-key-grid">${polishKey}${geminiKey}</div>` : '';
    if (polishRow || geminiRow || polishKeyHtml) {
      sections.push(`<section class="model-section">
        <div class="modes-list-head"><span class="title">润色与决策模型</span><span class="count">${2 - (polishRow ? 0 : 1) - (geminiRow ? 0 : 1)}</span></div>
        <div class="grouped-card">${polishRow}${geminiRow}${polishKeyHtml}</div>
      </section>`);
    }
  }

  if (!sections.length) {
    return `<div class="card model-empty"><div class="empty-icon" style="display:inline-grid;color:var(--neutral)">${icon('search', 22)}</div><div style="font-size:14px;font-weight:600;color:var(--text);margin:6px 0 2px">没有匹配项</div><div>请尝试其他搜索或切换分类。</div></div>`;
  }
  return sections.join('');
}

function renderModels(opts = {}) {
  const scope = state.models.scope || 'all';
  const keys = state.settings.keys || {};
  const choices = modelChoices();
  const counts = {
    all: choices.length + CLOUD_ASR_PROVIDERS.length + 2,
    local: choices.length,
    cloud: CLOUD_ASR_PROVIDERS.length + 2,
  };
  const info = '不确定用哪个模型？本地 faster-whisper 不需要 Key，适合离线使用；云端 Cohere Transcribe 2 和润色模型需要填写对应的 API Key。';
  const scopes = [['all', '全部'], ['local', '本地'], ['cloud', '云端']];
  setView(`<div class="page" data-page="models">
    <header class="screen-header">
      <h1>AI 模型</h1>
      <button class="info-btn" type="button" data-info="${esc(info)}" aria-label="说明">${icon('info', 14)}</button>
      <div class="header-actions">
        <button class="icon-btn ${state.models.settingsOpen ? 'active' : ''}" type="button" data-action="models-settings" title="模型设置" aria-label="模型设置">${icon('gear', 14)}</button>
      </div>
    </header>
    <div class="scope-bar">
      <div class="scope-pills">
        ${scopes.map(([id, label]) => `<button class="pill ${scope === id ? 'active' : ''}" type="button" data-action="models-scope" data-scope="${id}">${label} <span class="count">${counts[id]}</span></button>`).join('')}
      </div>
      <div class="search-field">
        <span class="search-icon">${icon('search', 13)}</span>
        <input id="modelsSearch" type="text" placeholder="搜索模型" value="${esc(state.models.search)}" autocomplete="off" spellcheck="false" />
        <button class="clear-btn ${state.models.search ? '' : 'hidden'}" type="button" data-action="clear-models-search" aria-label="清除搜索">${icon('xcircle', 13)}</button>
      </div>
    </div>
    <div class="page-scroll">
      <div class="models-wrap">
        ${serverBannerHtml()}
        <div id="modelsContent">${modelsContentHtml()}</div>
      </div>
    </div>
  </div>`, { preserve: opts.preserve !== false });
  updateDictButtons();
}

function openModelSettingsPanel() {
  state.models.settingsOpen = true;
  const keys = state.settings.keys || {};
  const asr = state.settings.asr || {};
  const health = state.health || {};
  const asrH = health.asr || {};
  const backend = asr.backend || asrH.backend || 'local';
  const cloudProvider = asr.cloud_provider || 'openrouter';
  const info = state.models.modelInfo || {};
  openPanel(`<aside class="side-panel" role="dialog" aria-label="模型设置">
    <div class="side-panel-head">
      <h2>模型设置</h2>
      <button class="icon-btn" type="button" data-action="panel-close" aria-label="关闭" title="关闭">${icon('xmark', 14)}</button>
    </div>
    <div class="side-panel-body">
      <section class="panel-section">
        <div class="ps-title">当前状态</div>
        <div class="grouped-card">
          ${srowHtml({ title: '语音识别后端', control: `<span class="muted" style="font-size:12px">${esc(backend === 'cloud' ? `云端 · ${cloudProvider}` : '本地 faster-whisper')}</span>` })}
          ${srowHtml({ title: '本地模型', control: `<span class="muted" style="font-size:12px">${esc(info.model || asrH.model || 'small')}${asrH.loaded ? ' · 已加载' : ''}</span>` })}
          ${srowHtml({ title: '润色模型', control: `<span class="muted" style="font-size:12px">${esc(health.polish_model || keys.polish_model || 'deepseek-flash')}</span>` })}
          ${srowHtml({ title: '润色接口', sub: esc(keys.polish_api_url || 'https://api.deepseek.com/v1/chat/completions'), control: '' })}
        </div>
      </section>
      <section class="panel-section">
        <div class="ps-title">关于模型与 Key</div>
        <div class="grouped-card">
          <div class="srow"><div class="srow-main"><div class="srow-sub" style="margin-top:0">本地 faster-whisper 模型通过 CTranslate2 运行；首次切换模型会从 Hugging Face 下载到本地缓存。云端识别与润色的 API Key 保存在本地服务的 settings.json，环境变量仍然优先。</div></div></div>
        </div>
      </section>
    </div>
    <div class="side-panel-foot">
      <button class="btn" type="button" data-action="models-refresh">${icon('refresh', 13)}刷新状态</button>
      <span class="spacer"></span>
      <button class="btn primary" type="button" data-action="panel-close">完成</button>
    </div>
  </aside>`);
}

// ---------------------------------------------------------------------------------------------
// AUDIO

async function loadAudioDevices() {
  state.audio.loading = true;
  if (state.view === 'audio' && !state.search.query.trim()) renderAudio();
  let devices = [];
  try {
    if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
      const all = await navigator.mediaDevices.enumerateDevices();
      devices = all
        .filter((d) => d.kind === 'audioinput')
        .map((d, i) => ({
          id: d.deviceId || `mic-${i}`,
          name: d.label || `麦克风 ${i + 1}`,
        }));
    }
  } catch { devices = []; }
  state.audio.devices = devices;
  state.audio.loading = false;
  state.audio.loaded = true;
  if (state.view === 'audio' && !state.search.query.trim()) renderAudio();
}

function playTonePattern(sound, kind, volumePercent) {
  if (!sound || sound === 'none') return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const volume = Math.max(0, Math.min(100, Number(volumePercent == null ? 60 : volumePercent))) / 100;
    const peak = Math.max(0.0002, volume * 0.22);
    const notes = sound === 'chime'
      ? (kind === 'start' ? [660, 880] : [880, 660])
      : [kind === 'start' ? 740 : 520];
    const now = ctx.currentTime;
    notes.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t0 = now + index * 0.085;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.19);
    });
    setTimeout(() => { try { ctx.close(); } catch { /* ignore */ } }, 650);
  } catch { /* ignore */ }
}

function previewSound(kind) {
  const cfg = state.cfg || {};
  const sound = kind === 'start' ? (cfg.startSound || 'none') : (cfg.stopSound || 'none');
  if (!sound || sound === 'none') return;
  playTonePattern(sound, kind, cfg.soundVolume);
}

function renderAudio(opts = {}) {
  const cfg = state.cfg || {};
  const devices = state.audio.devices || [];
  const loading = !!state.audio.loading;
  const inputMode = cfg.audioInputMode === 'priority' ? 'priority' : 'single';
  const selectedId = cfg.audioInputDeviceId || '';
  const priority = Array.isArray(cfg.audioPriority) ? cfg.audioPriority : [];
  const refreshBtn = `<button class="icon-btn" type="button" data-action="audio-refresh" title="刷新麦克风" aria-label="刷新麦克风">${icon('refresh', 13)}</button>`;

  const modeRow = srowHtml({
    title: '麦克风模式',
    sub: '选择一个固定麦克风，或按优先顺序自动挑选可用的麦克风',
    control: selectHtml('data-cfg="audioInputMode"', [['single', '所选麦克风'], ['priority', '优先级顺序']], inputMode),
  });
  const micRow = inputMode === 'single'
    ? srowHtml({
      title: '麦克风',
      sub: loading ? '正在检测麦克风…' : (devices.length ? '录音时使用这个麦克风' : '没有检测到麦克风；点击右上角刷新，或先在系统里允许 Murmur 使用麦克风。'),
      control: selectHtml(`data-audio-device="1" ${devices.length && !loading ? '' : 'disabled'}`, [['', '系统默认'], ...devices.map((d) => [d.id, d.name])], selectedId),
    })
    : '';
  const inputSection = settingsSection('audio-input', '音频输入', modeRow + micRow, {
    accessory: refreshBtn,
    footer: '更改会在下一次录音时生效。',
  });

  let prioritySection = '';
  if (inputMode === 'priority') {
    const firstAvailableId = (priority.find((p) => devices.some((d) => d.id === p.id)) || {}).id;
    const rows = priority.map((p, idx) => {
      const available = devices.some((d) => d.id === p.id);
      const active = available && p.id === firstAvailableId;
      return `<div class="priority-row">
        <span class="prio-num">${idx + 1}</span>
        <div class="prio-copy">${esc(p.name)}${available ? '' : '<span class="unavailable">不可用</span>'}</div>
        ${active ? `<span class="active-label">${icon('checkCircle', 11)}使用中</span>` : ''}
        <div class="prio-actions">
          <button class="icon-btn" type="button" data-action="audio-prio-up" data-id="${esc(p.id)}" ${idx === 0 ? 'disabled' : ''} title="上移" aria-label="上移">${icon('chevronUp', 11)}</button>
          <button class="icon-btn" type="button" data-action="audio-prio-down" data-id="${esc(p.id)}" ${idx === priority.length - 1 ? 'disabled' : ''} title="下移" aria-label="下移">${icon('chevronDown', 11)}</button>
          <button class="icon-btn" type="button" data-action="audio-prio-remove" data-id="${esc(p.id)}" title="移除" aria-label="移除">${icon('xcircle', 11)}</button>
        </div>
      </div>`;
    }).join('');
    const available = devices.filter((d) => !priority.some((p) => p.id === d.id));
    const addRows = available.map((d) => `<div class="priority-row add-row" data-action="audio-prio-add" data-id="${esc(d.id)}" data-name="${esc(d.name)}">
      <span class="prio-num" style="display:grid;color:var(--slate)">${icon('plusCircle', 14)}</span>
      <div class="prio-copy">${esc(d.name)}</div>
      <span class="add-label">添加</span>
    </div>`).join('');
    const body = (rows || '<div class="priority-empty">按 Murmur 应尝试的顺序添加麦克风。</div>') + addRows;
    prioritySection = settingsSection('audio-priority', '优先级顺序', body, {
      footer: '录音时会按顺序尝试这些麦克风，第一个可用者生效；都不可用时回退到系统默认麦克风。',
    });
  }

  const soundOptions = [['none', '无'], ['ding', '轻提示音'], ['chime', '双音提示']];
  const soundRow = (kind, title) => {
    const value = cfg[`${kind}Sound`] || 'none';
    return srowHtml({
      title,
      control: `<div class="sound-controls">${selectHtml(`data-cfg="${kind}Sound"`, soundOptions, value)}
        <button class="icon-btn" type="button" data-action="audio-test-sound" data-kind="${kind}" title="试听" aria-label="试听" ${value === 'none' ? 'disabled' : ''}>${icon('play', 13)}</button></div>`,
    });
  };
  const volume = Number(cfg.soundVolume == null ? 60 : cfg.soundVolume);
  const soundBody = soundRow('start', '开始提示音') + soundRow('stop', '停止提示音') + srowHtml({
    title: '提示音音量',
    sub: '试听与录音开始 / 停止时的提示音音量',
    control: `<div class="sound-controls"><input id="soundVolumeRange" class="volume-range" type="range" min="0" max="100" step="5" value="${volume}" data-cfg-range="soundVolume" /><span id="soundVolLabel" class="muted small" style="width:36px;text-align:right">${volume}%</span></div>`,
  });
  const soundsSection = settingsSection('audio-sounds', '录音提示音', soundBody);

  const behaviorBody = [
    srowHtml({ title: '回声消除', sub: '减少扬声器外放时的回声（浏览器音频管线）', control: switchHtml('data-cfg="echoCancellation"', cfg.echoCancellation !== false) }),
    srowHtml({ title: '噪声抑制', sub: '抑制持续的背景噪声', control: switchHtml('data-cfg="noiseSuppression"', cfg.noiseSuppression !== false) }),
    srowHtml({ title: '自动增益', sub: '自动提升较小的说话音量', control: switchHtml('data-cfg="autoGainControl"', cfg.autoGainControl !== false) }),
  ].join('');
  const behaviorSection = settingsSection('audio-behavior', '录音行为', behaviorBody, {
    footer: '这些选项会传给录音时的麦克风采集；部分驱动可能不支持其中某些处理。',
  });

  setView(`<div class="page" data-page="audio">
    <header class="screen-header"><h1>音频</h1></header>
    <div class="page-scroll">
      <div class="page-inner">
        ${serverBannerHtml()}
        <div class="settings-stack">
          ${inputSection}
          ${prioritySection}
          ${soundsSection}
          ${behaviorSection}
        </div>
      </div>
    </div>
  </div>`, { preserve: opts.preserve !== false });
  updateDictButtons();
}

// ---------------------------------------------------------------------------------------------
// SETTINGS

function keyBoxHtml({ field, title, desc, configured, inputId }) {
  return `<div class="sub-card">
    <div class="sub-card-head"><strong>${esc(title)}</strong>${configured ? '<span class="badge-ok">已配置</span>' : '<span class="badge-muted">未配置</span>'}</div>
    <div class="key-input-row">
      <input id="${esc(inputId)}" class="input" type="password" autocomplete="off" placeholder="${configured ? '输入新 Key 以替换（留空不改）' : '粘贴 API Key'}" />
      <button class="btn tiny" type="button" data-action="save-key" data-field="${esc(field)}" data-input="${esc(inputId)}">保存</button>
      <button class="btn tiny ghost" type="button" data-action="clear-key" data-field="${esc(field)}">清除</button>
    </div>
    <p class="key-hint">${esc(desc || '')}</p>
  </div>`;
}

function settingsSection(id, title, bodyHtml, opts = {}) {
  return `<section class="settings-section" id="sec-${esc(id)}">
    <div class="section-header">
      <span class="section-title">${esc(title)}</span>
      ${opts.info ? `<button class="info-btn" type="button" data-info="${esc(opts.info)}" aria-label="说明">${icon('info', 13)}</button>` : ''}
      <span class="spacer"></span>
      ${opts.accessory || ''}
    </div>
    <div class="grouped-card settings-card">${bodyHtml}</div>
    ${opts.footer ? `<p class="section-footer">${esc(opts.footer)}</p>` : ''}
  </section>`;
}

function srowHtml({ title, sub = '', control = '', attrs = '', cls = '' }) {
  return `<div class="srow ${cls}" ${attrs}>
    <div class="srow-main"><div class="srow-title">${title}</div>${sub ? `<div class="srow-sub">${sub}</div>` : ''}</div>
    <div class="srow-control">${control}</div>
  </div>`;
}

function exportRowHtml(key, title, info, enabledField, enableAttr, contentHtml, opts = {}) {
  const open = !!state.settings.exportOpen[key];
  const enabledAttr = opts.noToggle ? '' : `data-export-enable="${esc(key)}"`;
  return `<div class="srow expand-row ${open ? 'open' : ''}" data-expand-row="${esc(key)}">
    <div class="expand-head">
      <div class="expand-toggle">
        ${opts.noToggle ? '' : switchHtml(`${enabledAttr} data-export-field="${esc(enableAttr)}"`, !!enabledField)}
        <div class="expand-copy">${title}${info ? `<button class="info-btn" type="button" data-info="${esc(info)}" aria-label="说明">${icon('info', 13)}</button>` : ''}</div>
      </div>
      <span class="chev">${icon('chevronRight', 12)}</span>
    </div>
    <div class="expand-body">${contentHtml}</div>
  </div>`;
}

function exportSectionHtml(connected) {
  const st = state.settings;
  const exp = st.exportCfg || {};
  if (!connected) {
    return settingsSection('export', '碎碎念与导出集成',
      `<div class="srow"><div class="srow-main"><div class="srow-sub">连接本地服务后可配置 Markdown、Webhook 与 Agent Handoff。</div></div></div>`,
      { footer: '碎碎念始终保存在本机；以下通道均为可选。' });
  }
  if (!exp.ok) {
    return settingsSection('export', '碎碎念与导出集成',
      `<div class="srow"><div class="srow-main"><div class="srow-sub">正在读取导出配置…</div></div></div>`);
  }
  const md = exp.markdown || {};
  const wh = exp.webhook || {};
  const ho = exp.handoff || {};

  const mdBody = `
    <div class="eb-row"><label>目录</label><input id="setMdDir" class="input" type="text" placeholder="C:\\Users\\you\\Documents\\Obsidian\\Inbox" value="${esc(md.directory || '')}" /></div>
    <div class="eb-row"><label>文件组织方式</label>
      <select id="setMdMode" class="select">
        <option value="daily" ${md.file_mode !== 'single' ? 'selected' : ''}>每天一个文件（YYYY-MM-DD.md）</option>
        <option value="single" ${md.file_mode === 'single' ? 'selected' : ''}>全部写入一个 murmurs.md</option>
      </select>
    </div>
    <div class="eb-actions">
      <button class="btn tiny" type="button" data-action="test-export" data-channel="markdown">验证目录</button>
      <span class="hint">测试会在目录里写一条测试碎碎念。</span>
    </div>`;
  const whBody = `
    <div class="eb-row"><label>Webhook URL</label><input id="setWhUrl" class="input" type="url" placeholder="https://example.com/webhooks/murmur" value="${esc(wh.url || '')}" /></div>
    <div class="eb-row"><label>Bearer Token</label><input id="setWhToken" class="input" type="password" autocomplete="off" placeholder="${wh.has_bearer_token ? '输入新 Token 以替换（留空不改）' : '可选'}" /></div>
    ${wh.has_bearer_token ? `<div class="hint" style="padding-left:120px">已保存：${esc(wh.bearer_token_preview || '已配置')}（留空保持不变）</div>` : ''}
    <div class="eb-actions">
      <button class="btn tiny" type="button" data-action="test-export" data-channel="webhook">发送测试</button>
      <span class="hint">POST JSON，适合 n8n / Zapier / 自建服务。</span>
    </div>`;
  const hoBody = `
    <div class="eb-row"><label>传输方式</label>
      <select id="setHoTransport" class="select">
        <option value="local_cli" ${ho.transport !== 'ssh' ? 'selected' : ''}>本机命令（stdin 收到 JSON）</option>
        <option value="ssh" ${ho.transport === 'ssh' ? 'selected' : ''}>SSH 远程命令</option>
      </select>
    </div>
    <div class="eb-row"><label>本机命令</label><input id="setHoLocalCmd" class="input" type="text" placeholder="python C:\\Users\\you\\bin\\murmur-ingest.py" value="${esc(ho.local_command || '')}" /></div>
    <div class="eb-row"><label>SSH 主机</label><input id="setHoHost" class="input" type="text" placeholder="user@host" value="${esc(ho.ssh_host || '')}" /></div>
    <div class="eb-row"><label>SSH 私钥路径</label><input id="setHoKey" class="input" type="text" placeholder="C:\\Users\\you\\.ssh\\id_ed25519" value="${esc(ho.ssh_key || '')}" /></div>
    <div class="eb-row"><label>SSH 远程命令</label><input id="setHoCmd" class="input" type="text" placeholder="python3 ~/bin/murmur-ingest.py" value="${esc(ho.ssh_command || '')}" /></div>
    <div class="hint">本机命令通过 cmd.exe /c 执行，JSON 从 stdin 传入；SSH 使用 Windows 自带 OpenSSH，需免密密钥登录；最后一行输出 {"ok": true} 视为成功。</div>
    <div class="eb-actions">
      <button class="btn tiny" type="button" data-action="test-export" data-channel="handoff">发送测试</button>
      <span class="hint">${ho.effective && ho.effective.transport !== 'none' ? `当前生效：${esc(ho.effective.transport)}` : '当前未配置生效的 Handoff 通道'}</span>
    </div>`;

  const body = `
    <div class="srow">
      <div class="srow-main"><div class="srow-title">本地随想本 <span class="badge-accent" style="margin-left:4px">默认</span></div></div>
      <div class="srow-control"><span class="status-line"><span class="status-dot" style="background:var(--ok)"></span>本地保存，离线可搜</span></div>
    </div>
    ${exportRowHtml('markdown', '本地 Markdown 文件夹', '自动把新碎碎念写入或追加到本地文件夹（如 Obsidian Vault Inbox）。', md.enabled, 'markdown', mdBody)}
    ${exportRowHtml('webhook', 'Webhook（HTTP POST）', '保存新碎碎念时，自动向你的端点或 Agent POST 结构化 JSON（id、text、created_at、device）。', wh.enabled, 'webhook', whBody)}
    ${exportRowHtml('advanced', '高级：SSH / 本地命令', '', false, '', hoBody, { noToggle: true })}
    <div class="srow">
      <div class="srow-main"><div class="srow-sub">本地 SQLite 始终保存所有碎碎念，不依赖以上任何通道。</div></div>
      <div class="srow-control"><button class="btn primary" type="button" data-action="save-export">保存导出设置</button></div>
    </div>`;

  return settingsSection('export', '碎碎念与导出集成', body, {
    footer: '碎碎念始终保存在你的本地随想本里，离线可搜。随时可开启 Markdown 导出或 Webhook 接入 Obsidian 或你的 Agent。',
  });
}

function renderSettings(opts = {}) {
  const cfg = state.cfg || {};
  const srv = state.server || {};
  const st = state.settings || {};
  const keys = st.keys || {};
  const asrS = st.asr || {};
  const health = state.health || {};
  const asrH = health.asr || {};
  const connected = serverConnected();
  const usingHook = state.hotkey ? !!state.hotkey.usingHook : true;
  const invalid = (state.hotkey && state.hotkey.invalid) || [];
  const info = state.info || {};
  const backend = asrS.backend || asrH.backend || 'local';
  const cloudProvider = asrS.cloud_provider || 'openrouter';
  const srvState = srv.state || 'idle';

  // 1. Shortcuts
  const hotkeyRow = srowHtml({
    title: '主快捷键',
    sub: '全局生效，在其他应用里也能触发。点按后按下新的组合键（至少包含 Ctrl / Alt / Shift / Win 之一），或单独按右侧 Shift / Ctrl / Alt / Win；按 Esc 放弃。',
    control: `${selectHtml('data-cfg="hotkeyMode" class="select narrow" ' + (usingHook ? '' : 'disabled'), [['hold', '按住说话'], ['toggle', '按一下切换']], cfg.hotkeyMode || 'hold')}
      <button class="key-recorder" type="button" data-hotkey-field="hotkey">${esc(hotkeyLabel(cfg.hotkey) || '点击录制')}</button>`,
  });
  const murmurHotkeyRow = srowHtml({
    title: '辅助快捷键',
    sub: '直接记录一条碎碎念，不粘贴到当前窗口。',
    control: `<button class="key-recorder" type="button" data-hotkey-field="murmurHotkey">${esc(hotkeyLabel(cfg.murmurHotkey) || '点击录制')}</button>`,
  });
  const invalidRow = invalid.length
    ? `<div class="srow"><div class="srow-main"><div class="srow-sub" style="color:var(--danger)">以下快捷键未生效（可能被其他程序占用或格式不支持）：${esc(invalid.join('、'))}</div></div></div>`
    : '';
  const shortcutsSection = settingsSection('shortcuts', '快捷键', hotkeyRow + murmurHotkeyRow + invalidRow, {
    info: '支持键盘组合键，也支持单独使用右侧 Shift / Ctrl / Alt / Win 等修饰键作为热键。按住模式：按下说话、松开完成；切换模式：按一下开始、再按一下结束。',
    footer: usingHook ? '按住说话，松开完成；也可以改为按一下开始、再按一下结束。录音时按 Esc 可随时取消。' : '全局键盘钩子未启用，已退回「按一下开始 / 结束」。',
  });

  // 4. Pasting
  const pasteBody = [
    srowHtml({ title: '保留剪贴板内容', sub: '粘贴完成后把剪贴板恢复成之前的内容（仅当之前有文字）。', control: switchHtml('data-cfg="restoreClipboard"', cfg.restoreClipboard !== false) }),
    srowHtml({ title: '附带剪贴板文本', sub: '录音开始时读取一次剪贴板文字，作为专有名词 / 代码符号的上下文；默认关闭。', control: switchHtml('data-cfg="attachClipboard"', !!cfg.attachClipboard) }),
    srowHtml({ title: '碎碎念默认标签', sub: '从浮层保存碎碎念或手动新建时使用。', control: selectHtml('data-cfg="murmurTag"', TAGS.map((t) => [t, t]), cfg.murmurTag || '想法') }),
  ].join('');
  const pasteSection = settingsSection('pasting', '听写与隐私', pasteBody, {
    footer: '所有录音与文本默认只保存在本机；只有启用云端识别或润色时才会发送到对应服务。',
  });

  // 5. Export
  const exportSection = exportSectionHtml(connected);

  // 6. Local server
  const serverStatusText = { connected: '在线', starting: '启动中…', provisioning: '初始化中…', venv_missing: '缺少 Python 环境', missing: '缺少 server 目录', error: '异常', stopped: '未启动', idle: '检查中…' }[srvState] || srvState;
  const serverDot = connected ? 'var(--ok)' : ['starting', 'provisioning'].includes(srvState) ? 'var(--warn)' : srvState === 'idle' ? 'var(--neutral)' : 'var(--warn)';
  const serverAction = connected
    ? `<button class="btn tiny" type="button" data-action="restart-server">重启服务</button>`
    : `<button class="btn tiny" type="button" data-action="start-server">${srvState === 'starting' ? '重新启动' : '启动服务'}</button>`;
  const localServerBody = `
    ${srowHtml({
      title: '状态',
      control: `<span class="status-line"><span class="status-dot" style="background:${serverDot}"></span>${esc(serverStatusText)}<span class="addr">(${esc(String(srv.baseUrl || cfg.serverUrl || 'http://127.0.0.1:8765').replace(/^https?:\/\//, ''))})</span></span>${serverAction}`,
    })}
    ${srowHtml({ title: '自动启动本地服务', sub: '客户端启动时若服务未运行，自动拉起 server\\run_server.py。', control: switchHtml('data-cfg="autoStartServer"', cfg.autoStartServer !== false) })}
    ${srowHtml({ title: '服务地址', control: `<input id="setServerUrl" class="input" type="text" value="${esc(srv.baseUrl || cfg.serverUrl || 'http://127.0.0.1:8765')}" placeholder="http://127.0.0.1:8765" /><button class="btn tiny" type="button" data-action="save-server">保存</button>` })}
    ${srowHtml({ title: 'server 目录（可选）', control: `<input id="setServerDir" class="input" type="text" value="${esc(cfg.serverDir || srv.serverDir || '')}" placeholder="留空自动查找" />` })}
    <dl class="info-grid">
      <dt>当前状态</dt><dd>${esc(srv.state || 'idle')}${srv.message ? ` · ${esc(srv.message)}` : ''}</dd>
      <dt>server 目录</dt><dd>${esc(srv.serverDir || '未找到')}</dd>
      <dt>Python</dt><dd>${esc(srv.pythonPath || '未找到 server\\.venv')}</dd>
      <dt>服务日志</dt><dd>${esc(srv.logFile || '')}</dd>
    </dl>
    <div class="srow">
      <div class="srow-main"><div class="srow-sub">Electron 客户端通过 HTTP / WebSocket 连接 Python 服务（识别、润色、词典、碎碎念）。默认只监听 127.0.0.1:8765。缺少虚拟环境时请在项目根目录运行 <span class="inline-code">powershell -ExecutionPolicy Bypass -File scripts\\setup.ps1</span></div></div>
      <div class="srow-control">
        <button class="btn tiny" type="button" data-action="open-logs">打开日志目录</button>
        <button class="btn tiny" type="button" data-action="open-data">打开数据目录</button>
      </div>
    </div>`;
  const localServerSection = settingsSection('local-server', '本地服务', localServerBody);

  // 7. Interface & General
  const appearanceBody = [
    srowHtml({ title: '外观', sub: '跟随系统或手动选择浅色 / 深色。', control: selectHtml('data-cfg="theme"', [['system', '跟随系统'], ['light', '浅色'], ['dark', '深色']], cfg.theme || 'system') }),
    srowHtml({ title: '关闭主窗口时最小化到托盘', sub: '关闭后仍可用快捷键听写；在托盘菜单里退出。', control: switchHtml('data-cfg="minimizeToTray"', cfg.minimizeToTray !== false) }),
    srowHtml({ title: '登录 Windows 后自动启动', sub: '以 --hidden 参数在后台启动到托盘。', control: switchHtml('data-cfg="autoLaunch"', !!cfg.autoLaunch) }),
  ].join('');
  const appearanceSection = settingsSection('appearance', '界面与通用', appearanceBody);

  // 8. About
  const aboutBody = `
    <dl class="info-grid" style="padding-top:10px">
      <dt>版本</dt><dd>Murmur for Windows v${esc(info.version || '0.1.0')} · Electron ${esc(info.electron || '')} / Node ${esc(info.node || '')}</dd>
      <dt>数据目录</dt><dd>${esc(info.userData || '')}</dd>
      <dt>日志目录</dt><dd>${esc(info.logsDir || '')}</dd>
      <dt>开源协议</dt><dd>GPL-3.0-or-later · 基于 Joye Huang 的 murmur（macOS），Windows 移植版</dd>
    </dl>
    <div class="srow">
      <div class="srow-main"></div>
      <div class="srow-control">
        <button class="btn tiny" type="button" data-action="open-upstream">打开上游仓库</button>
        <button class="btn tiny ghost" type="button" data-action="open-logs">打开日志</button>
      </div>
    </div>`;
  const aboutSection = settingsSection('about', '关于', aboutBody);

  setView(`<div class="page" data-page="settings">
    <header class="screen-header"><h1>设置</h1></header>
    <div class="page-scroll">
      <div class="page-inner">
        ${serverBannerHtml()}
        <div class="settings-stack">
          ${shortcutsSection}
          ${pasteSection}
          ${exportSection}
          ${localServerSection}
          ${appearanceSection}
          ${aboutSection}
        </div>
      </div>
    </div>
  </div>`, { preserve: opts.preserve !== false });
  updateDictButtons();
}

async function loadSettingsData() {
  state.settings.loading = true;
  if (state.view === 'settings' && !state.search.query.trim()) renderSettings();
  const [keys, asr, health, exp] = await Promise.all([
    apiReq('GET', '/v1/settings/keys', { timeoutMs: 4000 }),
    apiReq('GET', '/v1/settings/asr', { timeoutMs: 4000 }),
    apiReq('GET', '/health', { timeoutMs: 2500 }),
    apiReq('GET', '/v1/murmurs/export/config', { timeoutMs: 4000 }),
  ]);
  state.settings.keys = keys.ok ? keys.data : null;
  state.settings.asr = asr.ok ? asr.data : null;
  state.settings.exportCfg = exp.ok ? exp.data : null;
  if (health.ok) state.health = health.data;
  state.settings.loaded = true;
  state.settings.loading = false;
  state.settings.error = !keys.ok && !asr.ok ? (keys.error || '无法连接本地服务') : '';
  if (state.view === 'settings' && !state.search.query.trim()) renderSettings();
  updateChrome();
}

async function saveKeyField(field, inputId, clear) {
  const input = inputId ? $(`#${inputId}`) : null;
  const value = clear ? '' : (input ? input.value.trim() : '');
  if (!clear && !value) {
    toast('请先输入 API Key', 'error');
    if (input) input.focus();
    return;
  }
  const resp = await apiReq('POST', '/v1/settings/keys', { body: { [field]: value } });
  if (!resp.ok) {
    toast(resp.error || '保存失败', 'error', 4200);
    return;
  }
  state.settings.keys = resp.data;
  toast(clear ? '已清除本地设置中的 Key' : 'API Key 已保存', 'ok');
  if (state.view === 'settings') renderSettings();
  else if (state.view === 'models') renderModels();
}

async function saveServerSettings() {
  const urlInput = $('#setServerUrl');
  const dirInput = $('#setServerDir');
  const url = (urlInput ? urlInput.value : '').trim().replace(/\/+$/, '');
  const dir = (dirInput ? dirInput.value : '').trim();
  if (!/^https?:\/\/[^\s]+$/i.test(url)) {
    toast('服务地址需以 http:// 或 https:// 开头', 'error');
    return;
  }
  await updateCfg({ serverUrl: url, serverDir: dir });
  state.server = await M.server.status();
  updateChrome();
  toast('本地服务设置已保存', 'ok');
  if (state.view === 'settings') renderSettings();
}

async function saveExportSettings() {
  const mdEnabled = $('#setMdEnabled') || $('[data-export-field="markdown"]');
  const whEnabled = $('[data-export-field="webhook"]');
  const body = {
    markdown: {
      enabled: !!(mdEnabled && mdEnabled.checked),
      directory: ($('#setMdDir') && $('#setMdDir').value || '').trim(),
      file_mode: ($('#setMdMode') && $('#setMdMode').value) || 'daily',
    },
    webhook: {
      enabled: !!(whEnabled && whEnabled.checked),
      url: ($('#setWhUrl') && $('#setWhUrl').value || '').trim(),
      auto_send: true,
    },
    handoff: {
      transport: ($('#setHoTransport') && $('#setHoTransport').value) || 'local_cli',
      local_command: ($('#setHoLocalCmd') && $('#setHoLocalCmd').value || '').trim(),
      ssh_host: ($('#setHoHost') && $('#setHoHost').value || '').trim(),
      ssh_key: ($('#setHoKey') && $('#setHoKey').value || '').trim(),
      ssh_command: ($('#setHoCmd') && $('#setHoCmd').value || '').trim(),
    },
  };
  const token = ($('#setWhToken') && $('#setWhToken').value || '').trim();
  if (token) body.webhook.bearer_token = token;
  const resp = await apiReq('POST', '/v1/murmurs/export/config', { body });
  if (!resp.ok) {
    toast(resp.error || '保存导出设置失败', 'error', 4500);
    return;
  }
  state.settings.exportCfg = resp.data;
  toast('导出设置已保存', 'ok');
  if (state.view === 'settings') renderSettings();
}

async function testExportChannel(channel) {
  const resp = await apiReq('POST', '/v1/murmurs/export/test', { body: { channel }, timeoutMs: 30000 });
  if (!resp.ok) {
    toast(resp.error || '测试失败', 'error', 4500);
    return;
  }
  const d = resp.data || {};
  if (d.ok === false || d.error) toast(d.error || d.message || '测试失败', 'error', 4500);
  else toast(d.message || '测试成功', 'ok', 3500);
}

function accelKeyFromEvent(event) {
  const code = event.code || '';
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code;
  const map = {
    Space: 'Space', Enter: 'Enter', NumpadEnter: 'Enter', Tab: 'Tab',
    Comma: 'Comma', Period: 'Period', Slash: 'Slash', Semicolon: 'Semicolon', Quote: 'Quote',
    Backquote: 'Backquote', Minus: 'Minus', Equal: 'Equal', BracketLeft: 'BracketLeft',
    BracketRight: 'BracketRight', Backslash: 'Backslash',
    ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight',
    Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Insert: 'Insert',
    Delete: 'Delete', Backspace: 'Backspace',
    Numpad0: 'Numpad0', Numpad1: 'Numpad1', Numpad2: 'Numpad2', Numpad3: 'Numpad3', Numpad4: 'Numpad4',
    Numpad5: 'Numpad5', Numpad6: 'Numpad6', Numpad7: 'Numpad7', Numpad8: 'Numpad8', Numpad9: 'Numpad9',
  };
  return map[code] || null;
}

function cancelHotkeyCapture() {
  if (!state.hotkeyCapture) return;
  const el = state.hotkeyCapture.el;
  if (el) {
    el.classList.remove('capturing');
    el.textContent = hotkeyLabel(state.cfg && state.cfg[state.hotkeyCapture.field]) || '点击录制';
  }
  state.hotkeyCapture = null;
}

const MODIFIER_CAPTURE_CODES = {
  ShiftRight: 'RightShift',
  ControlRight: 'RightCtrl',
  AltRight: 'RightAlt',
  MetaRight: 'RightMeta',
  OSRight: 'RightMeta',
};

async function commitHotkeyCapture(field, accel) {
  state.hotkeyCapture = null;
  try {
    const cfg = await updateCfg({ [field]: accel });
    const status = await M.dictation.hotkeyStatus();
    state.hotkey = { ...(state.hotkey || {}), ...(status || {}) };
    if (state.view === 'settings') renderSettings();
    const bad = (state.hotkey && state.hotkey.invalid) || [];
    if (bad.length) toast('快捷键未生效，可能被其他程序占用，请换一个组合', 'error', 4000);
    else toast(`快捷键已更新：${hotkeyLabel(cfg[field])}`, 'ok');
  } catch (err) {
    toast((err && err.message) || '保存快捷键失败', 'error');
    if (state.view === 'settings') renderSettings();
  }
}

async function handleHotkeyCaptureKey(event) {
  const cap = state.hotkeyCapture;
  if (!cap) return false;
  event.preventDefault();
  event.stopPropagation();
  if (event.key === 'Escape') {
    cancelHotkeyCapture();
    return true;
  }
  const loneModifier = MODIFIER_CAPTURE_CODES[event.code];
  if (loneModifier) {
    // Right-side modifiers can be used alone. Wait for keyup: if no other key is pressed
    // in between, capture it as a modifier-only hotkey (e.g. hold Right Shift to talk).
    cap.pendingModifier = loneModifier;
    return true;
  }
  cap.pendingModifier = null;
  if (['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) return true;
  const mods = [];
  if (event.ctrlKey) mods.push('Ctrl');
  if (event.altKey) mods.push('Alt');
  if (event.shiftKey) mods.push('Shift');
  if (event.metaKey) mods.push('Meta');
  const key = accelKeyFromEvent(event);
  if (!key) { toast('不支持这个按键，请换一个组合', 'error'); return true; }
  if (!mods.length) { toast('请至少同时按住 Ctrl / Alt / Shift / Win 之一', 'error'); return true; }
  const accel = [...mods, key].join('+');
  await commitHotkeyCapture(cap.field, accel);
  return true;
}

function handleHotkeyCaptureKeyUp(event) {
  const cap = state.hotkeyCapture;
  if (!cap || !cap.pendingModifier) return false;
  if (MODIFIER_CAPTURE_CODES[event.code] !== cap.pendingModifier) return false;
  const accel = cap.pendingModifier;
  cap.pendingModifier = null;
  event.preventDefault();
  event.stopPropagation();
  commitHotkeyCapture(cap.field, accel);
  return true;
}

function beginHotkeyCapture(el) {
  const field = el.dataset.hotkeyField;
  if (!field) return;
  if (state.hotkeyCapture) cancelHotkeyCapture();
  state.hotkeyCapture = { field, el, pendingModifier: null };
  el.classList.add('capturing');
  el.textContent = '按下快捷键…';
  el.focus && el.focus();
}

async function applyAsrSettings() {
  const asrBackend = $('#setAsrBackend');
  const asrProvider = $('#setCloudProvider');
  if (!asrBackend || !asrProvider) return;
  const body = { backend: asrBackend.value, cloud_provider: asrProvider.value };
  const resp = await apiReq('POST', '/v1/settings/asr', { body });
  if (!resp.ok) {
    toast(resp.error || '识别设置更新失败', 'error', 4200);
  } else {
    state.settings.asr = resp.data;
    toast(body.backend === 'cloud' ? `已切换到云端识别（${body.cloud_provider}）` : '已切换到本地 faster-whisper', 'ok');
    refreshHealth();
  }
  if (state.view === 'settings') renderSettings();
}

// ---------------------------------------------------------------------------------------------
// actions

function findMurmur(id) {
  return (state.murmurs.items || []).find((m) => String(m.id) === String(id)) || null;
}

function flashCopyButton(btn, ok) {
  if (!btn || !ok) return;
  const isCapsule = btn.classList.contains('capsule-btn');
  if (isCapsule) {
    const label = btn.querySelector('.label');
    if (label) label.textContent = '已复制';
    btn.classList.add('confirmed');
    setTimeout(() => {
      const l2 = btn.querySelector('.label');
      if (l2) l2.textContent = '复制';
      btn.classList.remove('confirmed');
    }, 1500);
  } else {
    const row = btn.closest('.history-row');
    if (row) {
      row.classList.add('did-copy');
      btn.innerHTML = icon('check', 13);
      setTimeout(() => {
        row.classList.remove('did-copy');
        btn.innerHTML = icon('copy', 13);
      }, 1500);
    }
  }
}

async function handleAction(btn, event) {
  const action = btn.dataset.action;
  if (!action) return;
  if (event) event.preventDefault();
  try {
    // --- modes ---
    if (action === 'mode-new') {
      openModeEditor(null);
    } else if (action === 'mode-edit') {
      openModeEditor(btn.dataset.id);
    } else if (action === 'mode-editor-close') {
      closePanel();
    } else if (action === 'mode-editor-save') {
      await saveModeEditor();
    } else if (action === 'mode-editor-delete') {
      const ed = state.modes.editor;
      if (ed && ed.id) await deleteModeById(ed.id);
    } else if (action === 'mode-menu') {
      const m = getModes().find((x) => x.id === btn.dataset.id);
      if (!m) return;
      showPopover(btn, `
        <button class="pop-item" type="button" data-action="mode-edit" data-id="${esc(m.id)}">编辑</button>
        <button class="pop-item" type="button" data-action="mode-duplicate" data-id="${esc(m.id)}">复制</button>
        ${m.isDefault ? '' : `<button class="pop-item" type="button" data-action="mode-set-default" data-id="${esc(m.id)}">设为默认</button>`}
        <div class="pop-sep"></div>
        <button class="pop-item destructive" type="button" data-action="mode-delete" data-id="${esc(m.id)}" ${m.isDefault ? 'disabled' : ''}>删除</button>
      `);
      const pop = $('#popoverRoot').firstElementChild;
      if (pop) pop.dataset.menuFor = `mode:${m.id}`;
      return;
    } else if (action === 'mode-duplicate') {
      const src = getModes().find((x) => x.id === btn.dataset.id);
      if (!src) return;
      const modes = getModes().map((m) => ({ ...m, appNames: [...(m.appNames || [])] }));
      let name = `复制 ${src.name}`;
      let n = 2;
      while (modes.some((m) => m.name.toLowerCase() === name.toLowerCase())) { name = `复制 ${src.name} ${n}`; n += 1; }
      modes.push({
        ...src, id: `mode_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        name, isDefault: false, isEnabled: true, appNames: [...(src.appNames || [])],
      });
      closePopover();
      await updateCfg({ modes });
      if (state.view === 'modes') renderModes();
      toast('已复制模式', 'ok');
    } else if (action === 'mode-set-default') {
      const id = btn.dataset.id;
      const modes = getModes().map((m) => ({ ...m, appNames: [...(m.appNames || [])], isDefault: m.id === id, isEnabled: m.id === id ? true : m.isEnabled !== false }));
      closePopover();
      await updateCfg({ modes });
      if (state.view === 'modes') renderModes();
      toast('已设为默认模式', 'ok');
    } else if (action === 'mode-delete') {
      closePopover();
      await deleteModeById(btn.dataset.id);
    } else if (action === 'mode-icon-pick') {
      const editor = state.modes.editor;
      if (!editor) return;
      const grid = MODE_ICONS.map((emo) => `<button class="mode-icon-option ${editor.draft.icon === emo ? 'selected' : ''}" type="button" data-action="mode-icon-set" data-icon="${esc(emo)}">${esc(emo)}</button>`).join('');
      showPopover(btn, `<div class="mode-icon-grid">${grid}</div>`);
      return;
    } else if (action === 'mode-icon-set') {
      if (state.modes.editor) {
        state.modes.editor.draft.icon = btn.dataset.icon || '🎤';
        const iconBtn = $('[data-action="mode-icon-pick"]');
        if (iconBtn) iconBtn.textContent = state.modes.editor.draft.icon;
      }
      closePopover();
    // --- transcribe audio ---
    } else if (action === 'transcribe-add') {
      await pickTranscribeFiles();
    } else if (action === 'transcribe-start') {
      await startTranscribeQueue();
    } else if (action === 'transcribe-cancel') {
      state.transcribe.cancelRequested = true;
      toast('正在取消：当前文件完成后会停止', 'info', 2200);
      if (state.view === 'transcribe') renderTranscribe({ preserve: true });
    } else if (action === 'transcribe-clear') {
      if (state.transcribe.processing) { toast('正在转写中，请先取消', 'info'); return; }
      state.transcribe.queue = [];
      if (state.view === 'transcribe') renderTranscribe();
    } else if (action === 'transcribe-toggle') {
      const item = transcribeItem(btn.dataset.id);
      if (!item) return;
      item.expanded = !item.expanded;
      state.transcribe.expandedId = item.expanded ? item.id : null;
      if (state.view === 'transcribe') renderTranscribe({ preserve: true });
    } else if (action === 'transcribe-remove') {
      const item = transcribeItem(btn.dataset.id);
      if (!item) return;
      if (item.status === 'processing') { toast('正在转写这个文件，请先取消', 'info'); return; }
      state.transcribe.queue = state.transcribe.queue.filter((it) => it.id !== item.id);
      if (state.view === 'transcribe') renderTranscribe({ preserve: true });
    } else if (action === 'transcribe-retry') {
      const item = transcribeItem(btn.dataset.id);
      if (!item) return;
      item.status = 'pending'; item.error = ''; item.expanded = false;
      if (!state.transcribe.processing) await startTranscribeQueue();
      else if (state.view === 'transcribe') renderTranscribe({ preserve: true });
    } else if (action === 'transcribe-copy') {
      const item = transcribeItem(btn.dataset.id);
      if (item && item.text) await copyText(item.text);
    } else if (action === 'transcribe-copy-original') {
      const item = transcribeItem(btn.dataset.id);
      if (item && item.raw) await copyText(item.raw);
    } else if (action === 'transcribe-toggle-original') {
      const item = transcribeItem(btn.dataset.id);
      if (!item) return;
      item.showOriginal = !item.showOriginal;
      if (state.view === 'transcribe') renderTranscribe({ preserve: true });
    } else if (action === 'transcribe-mode-picker') {
      const modes = getModes().filter((m) => m.isEnabled !== false);
      const current = transcribeSelectedMode();
      showPopover(btn, `<div class="pop-info" style="font-weight:600;color:var(--text)">选择模式</div>${modes.length ? modes.map((m) =>
        `<button class="pop-item" type="button" data-action="transcribe-set-mode" data-id="${esc(m.id)}"><span style="width:18px;display:inline-grid;place-items:center">${esc(m.icon || '🎤')}</span><span>${esc(m.name)}</span>${current && current.id === m.id ? `<span class="check">${icon('check', 13)}</span>` : ''}</button>`).join('') : '<div class="pop-info">无可用模式</div>'}`);
      const pop = $('#popoverRoot').firstElementChild;
      if (pop) pop.dataset.menuFor = 'transcribe-mode';
      return;
    } else if (action === 'transcribe-set-mode') {
      closePopover();
      state.transcribe.modeId = '';
      await updateCfg({ activeModeId: btn.dataset.id || '' });
      if (state.view === 'transcribe') renderTranscribe({ preserve: true });
    // --- AI models ---
    } else if (action === 'models-scope') {
      state.models.scope = btn.dataset.scope || 'all';
      renderModels();
    } else if (action === 'clear-models-search') {
      state.models.search = '';
      renderModels();
    } else if (action === 'models-settings') {
      if (state.models.settingsOpen) { closePanel(); renderModels(); }
      else openModelSettingsPanel();
    } else if (action === 'panel-close') {
      closePanel();
      if (state.view === 'models' && !state.search.query.trim()) renderModels({ preserve: true });
    } else if (action === 'models-refresh') {
      await loadModelsData();
      await refreshHealth();
      if (state.models.settingsOpen) openModelSettingsPanel();
      toast('模型状态已刷新', 'ok', 1600);
    } else if (action === 'model-use-local') {
      const model = btn.dataset.model || '';
      if (!model) return;
      const info = state.models.modelInfo || {};
      const currentModel = info.model || ((state.health && state.health.asr) || {}).model || '';
      const backend = (state.settings.asr && state.settings.asr.backend) || 'local';
      if (model !== currentModel) {
        const ok = await openConfirm({
          title: `切换到 faster-whisper ${model}？`,
          message: '首次使用会从 Hugging Face 下载模型文件到本地缓存（模型越大占用空间和内存越多）。切换后下次听写和转写会使用这个模型。',
          confirmLabel: '切换',
        });
        if (!ok) return;
        const resp = await apiReq('POST', '/v1/settings/model', { body: { model }, timeoutMs: 20000 });
        if (!resp.ok) { toast(resp.error || '切换模型失败', 'error', 4500); return; }
        state.models.modelInfo = resp.data;
      }
      if (backend !== 'local') {
        const asrResp = await apiReq('POST', '/v1/settings/asr', {
          body: { backend: 'local', cloud_provider: (state.settings.asr && state.settings.asr.cloud_provider) || 'openrouter' },
        });
        if (!asrResp.ok) { toast(asrResp.error || '切换识别方式失败', 'error', 4200); return; }
        state.settings.asr = asrResp.data;
      }
      await loadModelsData();
      refreshHealth();
      toast(`已切换到 faster-whisper ${model}`, 'ok');
    } else if (action === 'model-use-cloud') {
      const provider = btn.dataset.provider || 'openrouter';
      const cfg = CLOUD_ASR_PROVIDERS.find((p) => p.id === provider);
      const resp = await apiReq('POST', '/v1/settings/asr', {
        body: { backend: 'cloud', cloud_provider: provider },
      });
      if (!resp.ok) { toast(resp.error || '切换云端识别失败', 'error', 4200); return; }
      state.settings.asr = resp.data;
      await loadModelsData();
      refreshHealth();
      toast(`已切换到云端识别（${cfg ? cfg.name : provider}）`, 'ok');
    // --- audio ---
    } else if (action === 'audio-refresh') {
      await loadAudioDevices();
      toast('已刷新麦克风列表', 'ok', 1600);
    } else if (action === 'audio-test-sound') {
      previewSound(btn.dataset.kind === 'stop' ? 'stop' : 'start');
    } else if (action === 'audio-prio-add') {
      const id = btn.dataset.id || '';
      const name = btn.dataset.name || '麦克风';
      if (!id) return;
      const list = (state.cfg && Array.isArray(state.cfg.audioPriority) ? state.cfg.audioPriority : []).map((d) => ({ ...d }));
      if (!list.some((d) => d.id === id)) list.push({ id, name });
      await updateCfg({ audioPriority: list, audioInputMode: 'priority' });
      if (state.view === 'audio') renderAudio({ preserve: true });
    } else if (action === 'audio-prio-remove') {
      const id = btn.dataset.id;
      const list = (state.cfg && Array.isArray(state.cfg.audioPriority) ? state.cfg.audioPriority : []).filter((d) => d.id !== id).map((d) => ({ ...d }));
      await updateCfg({ audioPriority: list });
      if (state.view === 'audio') renderAudio({ preserve: true });
    } else if (action === 'audio-prio-up' || action === 'audio-prio-down') {
      const id = btn.dataset.id;
      const list = (state.cfg && Array.isArray(state.cfg.audioPriority) ? state.cfg.audioPriority : []).map((d) => ({ ...d }));
      const index = list.findIndex((d) => d.id === id);
      const target = action === 'audio-prio-up' ? index - 1 : index + 1;
      if (index < 0 || target < 0 || target >= list.length) return;
      [list[index], list[target]] = [list[target], list[index]];
      await updateCfg({ audioPriority: list });
      if (state.view === 'audio') renderAudio({ preserve: true });
    } else if (action === 'start-dictation') {
      const res = await M.dictation.start('dictation');
      if (!res.ok) toast(res.error || '无法开始听写', 'error');
    } else if (action === 'start-murmur') {
      const res = await M.dictation.start('murmur');
      if (!res.ok) toast(res.error || '无法开始录音', 'error');
    } else if (action === 'start-server') {
      toast('正在启动本地服务…', 'info', 2000);
      const st = await M.server.start(true);
      if (st && st.state === 'connected') toast('本地服务已连接', 'ok');
      else if (st && st.message) toast(st.message, 'error', 5000);
    } else if (action === 'provision-server') {
      const cuda = btn.dataset.cuda === '1';
      toast(cuda ? '正在初始化本地服务（含 CUDA 运行时）…' : '正在初始化本地服务…', 'info', 3000);
      const st = await M.server.provision({ cuda });
      if (st && st.state === 'connected') toast('本地服务已就绪', 'ok');
      else if (st && st.message) toast(st.message, 'error', 6000);
    } else if (action === 'restart-server') {
      toast('正在重启本地服务…', 'info', 2000);
      await M.server.restart();
    } else if (action === 'goto') {
      switchView(btn.dataset.view || 'dashboard');
    } else if (action === 'search-open') {
      const view = btn.dataset.view || 'dashboard';
      const anchor = btn.dataset.anchor || '';
      closePopover();
      closeDetailSheet();
      state.search.query = '';
      const si = $('#sidebarSearch');
      if (si) { si.value = ''; updateSearchChrome(); }
      state.view = view;
      if (view === 'dictionary') {
        if (anchor === 'sec-replacements') state.lexicon.tab = 'fix';
        if (anchor === 'sec-vocabulary') state.lexicon.tab = 'term';
      }
      state.pendingScroll = anchor || null;
      renderView({ preserve: false });
      updateNavActive();
      await loadViewData(view);
    } else if (action === 'edit-name') {
      const cur = (state.cfg && state.cfg.dashboardName) || (state.info && state.info.userName) || '';
      const name = await openPrompt({ title: '修改称呼', desc: '显示在概览问候语里的名字。', value: cur, placeholder: '你的名字', submitLabel: '保存', multiline: false });
      if (name == null) return;
      await updateCfg({ dashboardName: name });
      if (state.view === 'dashboard') renderDashboard({ preserve: true });
    } else if (action === 'copy-text') {
      await copyText(btn.dataset.text || '');
    } else if (action === 'copy-history') {
      const item = detailItem(btn.dataset.id);
      const text = item ? historyText(item) : '';
      if (!text) return;
      const ok = await M.app.copyText(text);
      flashCopyButton(btn, ok);
      toast(ok ? '已复制到剪贴板' : '复制失败', ok ? 'ok' : 'error');
    } else if (action === 'copy-raw') {
      const item = detailItem(btn.dataset.id);
      const text = item ? historyRaw(item) : '';
      if (!text) return;
      const ok = await M.app.copyText(text);
      flashCopyButton(btn, ok);
      toast(ok ? '已复制原话' : '复制失败', ok ? 'ok' : 'error');
    } else if (action === 'copy-murmur') {
      const m = findMurmur(btn.dataset.id);
      if (!m) return;
      const ok = await M.app.copyText(murmurText(m));
      flashCopyButton(btn, ok);
      toast(ok ? '已复制到剪贴板' : '复制失败', ok ? 'ok' : 'error');
    } else if (action === 'open-history') {
      openHistoryDetail(btn.dataset.id);
    } else if (action === 'detail-close') {
      closeDetailSheet();
    } else if (action === 'detail-prev' || action === 'detail-next') {
      const list = visibleHistoryItems();
      const idx = list.findIndex((it) => it.id === state.history.detailId);
      if (idx < 0) return;
      const target = action === 'detail-prev' ? list[idx - 1] : list[idx + 1];
      if (target) openHistoryDetail(target.id);
    } else if (action === 'history-device') {
      const dev = btn.dataset.device || null;
      state.history.device = state.history.device === dev ? null : dev;
      renderHistory();
    } else if (action === 'refresh-history') {
      await loadHistory({ full: true });
    } else if (action === 'save-murmur-from-history') {
      const text = btn.dataset.text || '';
      const resp = await apiReq('POST', '/v1/murmurs', {
        body: { text, tag: (state.cfg && state.cfg.murmurTag) || '想法', active_app: 'Murmur' },
      });
      if (resp.ok) {
        toast('已存为碎碎念', 'ok');
        refreshHealth();
        if (state.view === 'murmurs') loadMurmurs({ full: true });
        else if (state.view === 'dashboard') renderDashboard({ preserve: true });
      } else toast(resp.error || '保存失败', 'error');
    } else if (action === 'teach-edit') {
      const original = btn.dataset.text || '';
      const edited = await openPrompt({
        title: '修正文本并教它学习',
        desc: '把文字改成正确版本。词典会对比原文和修改内容来学习错词；修改后的文字会复制到剪贴板。',
        value: original,
        submitLabel: '学习并复制',
      });
      if (!edited || edited === original) return;
      const resp = await apiReq('POST', '/v1/lexicon/observe-edit', {
        body: { original, edited, app: btn.dataset.app || null, sync: true },
      });
      if (resp.ok) {
        const pairs = resp.data && resp.data.pairs;
        toast('已把修正反馈给词典' + (Array.isArray(pairs) && pairs.length ? `（${pairs.length} 组）` : ''), 'ok');
        await M.app.copyText(edited);
        refreshHealth();
      } else {
        toast(resp.error || '反馈失败', 'error');
      }
    } else if (action === 'refresh-murmurs') {
      await loadMurmurs({ full: true });
    } else if (action === 'murmur-submit') {
      submitMurmurDraft();
    } else if (action === 'clear-murmur-search') {
      state.murmurs.q = '';
      await loadMurmurs({ full: true });
    } else if (action === 'filter-tag') {
      const tag = btn.dataset.tag || '';
      state.murmurs.tag = state.murmurs.tag === tag ? '' : tag;
      if (tag === '') state.murmurs.tag = '';
      await loadMurmurs({ full: true });
    } else if (action === 'murmur-device') {
      const dev = btn.dataset.device || null;
      state.murmurs.device = state.murmurs.device === dev ? null : dev;
      await loadMurmurs({ full: true });
    } else if (action === 'show-all-murmurs') {
      state.murmurs.q = '';
      state.murmurs.tag = '';
      state.murmurs.device = null;
      await loadMurmurs({ full: true });
    } else if (action === 'toggle-murmur-day') {
      const day = btn.dataset.day || '';
      state.murmurs.collapsed[day] = !state.murmurs.collapsed[day];
      const tl = $('#murmurTimeline');
      if (tl) tl.innerHTML = murmurTimelineHtml();
    } else if (action === 'murmur-menu') {
      const m = findMurmur(btn.dataset.id);
      if (!m) return;
      const raw = historyRaw(m);
      showPopover(btn, `
        <button class="pop-item" type="button" data-action="edit-murmur" data-id="${esc(m.id)}">编辑…</button>
        ${raw ? `<button class="pop-item" type="button" data-action="copy-original" data-id="${esc(m.id)}">复制原话</button>` : ''}
        <div class="pop-sep"></div>
        <button class="pop-item destructive" type="button" data-action="delete-murmur" data-id="${esc(m.id)}">删除</button>
      `);
      const pop = $('#popoverRoot').firstElementChild;
      if (pop) pop.dataset.menuFor = m.id;
      return;
    } else if (action === 'copy-original') {
      closePopover();
      const m = findMurmur(btn.dataset.id);
      if (m && m.raw_verbatim) await copyText(m.raw_verbatim);
    } else if (action === 'edit-murmur') {
      closePopover();
      const m = findMurmur(btn.dataset.id);
      if (!m) return;
      const edited = await openPrompt({ title: '编辑碎碎念', value: murmurText(m), submitLabel: '保存' });
      if (!edited) return;
      const resp = await apiReq('PATCH', `/v1/murmurs/${encodeURIComponent(m.id)}`, { body: { text: edited } });
      if (resp.ok) {
        toast('已更新', 'ok');
        await loadMurmurs({ full: true });
      } else toast(resp.error || '更新失败', 'error');
    } else if (action === 'delete-murmur') {
      closePopover();
      const id = btn.dataset.id;
      const ok = await openConfirm({ title: '删除这条碎碎念？', message: '删除后不会出现在列表和导出中。', confirmLabel: '删除', danger: true });
      if (!ok) return;
      const resp = await apiReq('DELETE', `/v1/murmurs/${encodeURIComponent(id)}`);
      if (resp.ok) {
        toast('已删除', 'ok');
        await loadMurmurs({ full: true });
        refreshHealth();
      } else toast(resp.error || '删除失败', 'error');
    } else if (action === 'handoff-murmur') {
      const id = btn.dataset.id;
      btn.disabled = true;
      const resp = await apiReq('POST', `/v1/murmurs/${encodeURIComponent(id)}/handoff`, {
        body: { target: 'agent', client: 'Murmur Windows', wait_budget_s: 4 },
        timeoutMs: 20000,
      });
      btn.disabled = false;
      if (resp.ok) {
        const d = resp.data || {};
        if (d.ok === false) toast(d.error || '发送失败', 'error', 4500);
        else {
          toast('已发送给 Agent', 'ok');
          await loadMurmurs({ full: true });
        }
      } else {
        toast(resp.error || '发送失败（检查设置里的 Webhook / Handoff 配置）', 'error', 5000);
      }
    } else if (action === 'ask-reply') {
      const id = btn.dataset.id;
      const decision = btn.dataset.decision;
      btn.disabled = true;
      const resp = await M.agent.reply(id, { decision });
      btn.disabled = false;
      if (resp.ok) toast(decision === 'allow' ? '已允许 Agent 继续' : '已拒绝 Agent', 'ok');
      else toast(resp.error || '回复失败', 'error');
    } else if (action === 'ask-voice') {
      const res = await M.dictation.start('ask', btn.dataset.id);
      if (!res.ok) toast(res.error || '无法开始录音', 'error');
    } else if (action === 'ask-dismiss') {
      const resp = await M.agent.dismiss(btn.dataset.id);
      if (!resp.ok) toast(resp.error || '操作失败', 'error');
    } else if (action === 'lex-tab') {
      state.lexicon.tab = btn.dataset.tab === 'term' ? 'term' : 'fix';
      state.lexicon.showCandidates = false;
      const c = $('#dictContent');
      if (c) c.innerHTML = dictContentHtml();
      const tabs = $$('.scope-bar .pill');
      tabs.forEach((b) => b.classList.toggle('active', b.dataset.tab === state.lexicon.tab));
    } else if (action === 'lex-toggle-candidates') {
      state.lexicon.showCandidates = !state.lexicon.showCandidates;
      const c = $('#dictContent');
      if (c) c.innerHTML = dictContentHtml();
    } else if (action === 'lex-add') {
      const kind = btn.dataset.kind === 'term' ? 'term' : 'fix';
      const wrong = (($('#lexWrong') || {}).value || '').trim();
      const right = (($('#lexRight') || {}).value || '').trim();
      if (!right || (kind === 'fix' && !wrong)) {
        toast(kind === 'fix' ? '请填写原文和替换文本' : '请填写正确写法', 'error');
        (kind === 'fix' && !wrong ? $('#lexWrong') : $('#lexRight'))?.focus();
        return;
      }
      const resp = await apiReq('POST', '/v1/lexicon/adaptive/add', { body: kind === 'fix' ? { wrong, right } : { right } });
      if (resp.ok) {
        const added = resp.data && resp.data.entry;
        if (resp.data && resp.data.ok === false) toast('这条没有添加成功，请换一个写法试试', 'warn');
        else toast('已添加到词典', 'ok');
        await loadLexicon();
        refreshHealth();
      } else toast(resp.error || '添加失败', 'error');
    } else if (action === 'lex-auto') {
      const id = btn.dataset.id;
      const autoApply = btn.dataset.auto === '1';
      const resp = await apiReq('POST', `/v1/lexicon/adaptive/${encodeURIComponent(id)}/status`, { body: { auto_apply: autoApply } });
      if (resp.ok) {
        toast(autoApply ? '已设为总是替换' : '已设为看语境', 'ok');
        await loadLexicon();
      } else toast(resp.error || '操作失败', 'error');
    } else if (action === 'lex-delete') {
      const id = btn.dataset.id;
      const ok = await openConfirm({ title: '从词典删除这条词条？', message: '删除后不会再自动纠正这个词。', confirmLabel: '删除', danger: true });
      if (!ok) return;
      const resp = await apiReq('DELETE', `/v1/lexicon/adaptive/${encodeURIComponent(id)}`);
      if (resp.ok) {
        toast('已删除', 'ok');
        await loadLexicon();
      } else toast(resp.error || '删除失败', 'error');
    } else if (action === 'clear-dict-search') {
      state.lexicon.q = '';
      renderDictionary();
    } else if (action === 'dict-settings') {
      openDictionarySettings();
    } else if (action === 'dict-settings-close') {
      const root = $('#sheetRoot'); if (root) root.innerHTML = '';
    } else if (action === 'dict-mine') {
      const resp = await apiReq('POST', '/v1/lexicon/adaptive/mine', { timeoutMs: 120000 });
      if (resp.ok) {
        const mined = resp.data && resp.data.mined;
        toast(mined != null ? `挖掘完成：新增 / 更新 ${mined} 条` : '挖掘完成', 'ok');
        await loadLexicon();
        openDictionarySettings();
      } else toast(resp.error || '挖掘失败', 'error', 4500);
    } else if (action === 'save-key') {
      await saveKeyField(btn.dataset.field, btn.dataset.input, false);
    } else if (action === 'clear-key') {
      await saveKeyField(btn.dataset.field, null, true);
    } else if (action === 'save-server') {
      await saveServerSettings();
    } else if (action === 'save-export') {
      await saveExportSettings();
    } else if (action === 'test-export') {
      await testExportChannel(btn.dataset.channel);
    } else if (action === 'open-logs') {
      const err = await M.server.openLogs();
      if (err) toast(err, 'error');
    } else if (action === 'open-data') {
      const err = await M.app.openData();
      if (err) toast(err, 'error');
    } else if (action === 'open-upstream') {
      await M.app.openExternal('https://github.com/joyehuang/murmur');
    }
  } catch (err) {
    toast((err && err.message) || String(err), 'error', 4500);
  }
}

// ---------------------------------------------------------------------------------------------
// event wiring

const debouncedHistorySearch = debounce(() => { if (state.view === 'history' && !state.search.query.trim()) loadHistory({ full: false }); }, 240);
const debouncedMurmurSearch = debounce(() => { if (state.view === 'murmurs' && !state.search.query.trim()) loadMurmurs({ full: false }); }, 240);

function togglePopoverFromAction(btn) {
  const existingMenu = $('#popoverRoot').firstElementChild;
  if (existingMenu && existingMenu.dataset && existingMenu.dataset.menuFor === btn.dataset.id) closePopover();
}

function bindGlobalEvents() {
  // nav
  $$('#nav .nav-item, .nav-secondary .nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });
  const pill = $('#serverPill');
  if (pill) pill.addEventListener('click', () => {
    switchView('settings');
    state.pendingScroll = 'sec-local-server';
    applyPendingScroll();
  });

  // sidebar search
  const search = $('#sidebarSearch');
  const clear = $('#searchClear');
  if (search) {
    search.addEventListener('focus', updateSearchChrome);
    search.addEventListener('blur', () => setTimeout(updateSearchChrome, 80));
    search.addEventListener('input', () => {
      state.search.query = search.value;
      updateSearchChrome();
      if (state.search.query.trim()) renderSearchResults(); else renderView({ preserve: true });
      updateNavActive();
    });
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        search.value = '';
        state.search.query = '';
        updateSearchChrome();
        renderView({ preserve: true });
        search.blur();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const first = $('.search-result-row');
        if (first) first.click();
      }
    });
  }
  if (clear) clear.addEventListener('click', () => {
    if (!search) return;
    search.value = '';
    state.search.query = '';
    updateSearchChrome();
    renderView({ preserve: true });
    updateNavActive();
    search.focus();
  });

  // clicking a history row / copy etc.
  document.addEventListener('click', (e) => {
    if (e.target.matches && e.target.matches('[data-detail-backdrop]')) { closeDetailSheet(); return; }
    if (e.target.matches && e.target.matches('[data-dict-settings-backdrop]')) { $('#sheetRoot').innerHTML = ''; return; }
    if (e.target.matches && e.target.matches('[data-panel-close]')) {
      closePanel();
      if (state.view === 'models' && !state.search.query.trim()) renderModels({ preserve: true });
      return;
    }
    const infoBtn = e.target.closest('[data-info]');
    if (infoBtn) {
      e.preventDefault();
      e.stopPropagation();
      showInfoPopover(infoBtn);
      return;
    }
    const actionEl = e.target.closest('[data-action]');
    if (actionEl) {
      const menuActions = ['murmur-menu', 'mode-menu', 'transcribe-mode-picker'];
      if (menuActions.includes(actionEl.dataset.action)) {
        const wantKey = actionEl.dataset.action === 'murmur-menu'
          ? actionEl.dataset.id
          : (actionEl.dataset.action === 'mode-menu' ? `mode:${actionEl.dataset.id}` : 'transcribe-mode');
        const existing = $('#popoverRoot').firstElementChild;
        if (existing && existing.dataset.menuFor === wantKey) { closePopover(); return; }
      }
      if (!actionEl.closest('.popover')) closePopover();
      handleAction(actionEl, e);
    } else if (!e.target.closest('.popover')) {
      closePopover();
    }
    // expand rows: click header areas (not switches / info buttons) toggles open
    const expandHead = e.target.closest('.expand-row .expand-head');
    if (expandHead && !e.target.closest('.info-btn') && !e.target.closest('.switch')) {
      const row = expandHead.closest('.expand-row');
      if (row) {
        const key = row.dataset.expandRow;
        const sw = row.querySelector('[data-export-enable]');
        if (sw && !sw.checked && row.querySelector('.switch')) {
          // allow opening even if disabled? Mac keeps closed; keep closed.
          return;
        }
        row.classList.toggle('open');
        if (key) state.settings.exportOpen[key] = row.classList.contains('open');
      }
    }
    const hotkeyBtn = e.target.closest('[data-hotkey-field]');
    if (hotkeyBtn) beginHotkeyCapture(hotkeyBtn);
  });

  document.addEventListener('keyup', (e) => {
    if (state.hotkeyCapture) handleHotkeyCaptureKeyUp(e);
  }, true);

  document.addEventListener('keydown', (e) => {
    if (state.hotkeyCapture) { handleHotkeyCaptureKey(e); return; }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'f' || e.key === 'F')) {
      const si = $('#sidebarSearch');
      if (si) { e.preventDefault(); si.focus(); si.select(); }
      return;
    }
    if (e.key === 'Escape') {
      if ($('#modalRoot') && $('#modalRoot').firstElementChild) return; // modal handles itself
      const pop = $('#popoverRoot').firstElementChild;
      if (pop) { closePopover(); return; }
      if ($('#panelRoot') && $('#panelRoot').firstElementChild) {
        closePanel();
        if (state.view === 'models' && !state.search.query.trim()) renderModels({ preserve: true });
        return;
      }
      if ($('#sheetRoot') && $('#sheetRoot').firstElementChild) { closeDetailSheet(); return; }
    }
    const t = e.target;
    if (t && t.id === 'murmurDraft' && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitMurmurDraft();
    }
  }, true);

  document.addEventListener('change', async (e) => {
    const t = e.target;
    if (!t || !t.dataset) return;
    if (t.dataset.modeField) {
      if (state.modes.editor) {
        const field = t.dataset.modeField;
        state.modes.editor.draft[field] = t.type === 'checkbox' ? t.checked : t.value;
      }
      return;
    }
    if (t.dataset.modeDefault !== undefined) {
      const ed = state.modes.editor;
      if (ed) {
        if (t.checked) {
          ed.draft.isDefault = true;
        } else if (!getModes().some((m) => m.isDefault && m.id !== ed.id)) {
          t.checked = true;
          toast('至少需要一个默认模式', 'warn', 2400);
        } else {
          ed.draft.isDefault = false;
        }
      }
      return;
    }
    if (t.dataset.modeEnable) {
      const id = t.dataset.modeEnable;
      const modes = getModes().map((m) => ({
        ...m, appNames: [...(m.appNames || [])],
        isEnabled: m.id === id ? t.checked : (m.isEnabled !== false),
      }));
      try {
        await updateCfg({ modes });
        if (state.view === 'modes') renderModes();
      } catch (err) { toast((err && err.message) || '保存模式失败', 'error'); }
      return;
    }
    if (t.dataset.audioDevice !== undefined) {
      try { await updateCfg({ audioInputDeviceId: t.value || '' }); }
      catch (err) { toast((err && err.message) || '保存麦克风失败', 'error'); }
      return;
    }
    if (t.dataset.cfgRange) {
      try { await updateCfg({ [t.dataset.cfgRange]: Number(t.value) }); }
      catch (err) { toast((err && err.message) || '保存设置失败', 'error'); }
      return;
    }
    if (t.dataset.cfg) {
      const key = t.dataset.cfg;
      const value = t.type === 'checkbox' ? t.checked : t.value;
      try {
        await updateCfg({ [key]: value });
        if (key === 'theme') applyTheme();
        if (state.view === 'settings') renderSettings();
      } catch (err) {
        toast((err && err.message) || '保存设置失败', 'error');
      }
      return;
    }
    if (t.dataset.lexToggle) {
      const id = t.dataset.lexToggle;
      const status = t.checked ? 'active' : 'disabled';
      try {
        const resp = await apiReq('POST', `/v1/lexicon/adaptive/${encodeURIComponent(id)}/status`, { body: { status } });
        if (resp.ok) {
          toast(status === 'active' ? '已启用' : '已停用', 'ok');
          await loadLexicon();
        } else {
          toast(resp.error || '操作失败', 'error');
          await loadLexicon();
        }
      } catch (err) { toast((err && err.message) || '操作失败', 'error'); }
      return;
    }
    if (t.dataset.exportEnable) {
      const row = t.closest('.expand-row');
      if (row) {
        if (t.checked) row.classList.add('open'); else row.classList.remove('open');
        state.settings.exportOpen[t.dataset.exportEnable] = t.checked;
      }
      return;
    }
    if (t.id === 'setAsrBackend' || t.id === 'setCloudProvider') {
      await applyAsrSettings();
    }
  });

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!t) return;
    if (t.id === 'sidebarSearch') return; // handled by its own listener
    if (t.id === 'historySearch') {
      state.history.q = t.value;
      debouncedHistorySearch();
    } else if (t.id === 'murmurSearch') {
      state.murmurs.q = t.value;
      const clearBtn = t.parentElement && t.parentElement.querySelector('.clear-btn');
      if (clearBtn) clearBtn.classList.toggle('hidden', !t.value);
      debouncedMurmurSearch();
    } else if (t.id === 'murmurDraft') {
      state.murmurs.draft = t.value;
      autoGrowDraft();
      const send = $('#murmurSend');
      if (send) send.classList.toggle('hidden', !t.value.trim());
    } else if (t.id === 'dictSearch') {
      state.lexicon.q = t.value;
      updateDictionaryContent();
      const clearBtn = t.parentElement && t.parentElement.querySelector('.clear-btn');
      if (clearBtn) clearBtn.classList.toggle('hidden', !t.value);
    } else if (t.id === 'lexWrong' || t.id === 'lexRight') {
      const content = $('#dictContent');
      const add = content && content.querySelector('[data-action="lex-add"]');
      if (add) {
        const kind = add.dataset.kind || 'fix';
        const wrong = (($('#lexWrong') || {}).value || '').trim();
        const right = (($('#lexRight') || {}).value || '').trim();
        add.disabled = kind === 'fix' ? (!wrong || !right) : !right;
        const plus = content.querySelector('.plus-icon');
        if (plus) plus.classList.toggle('can-add', !add.disabled);
      }
    } else if (t.id === 'modeNameInput') {
      if (state.modes.editor) state.modes.editor.draft.name = t.value;
    } else if (t.id === 'modeAppsInput') {
      if (state.modes.editor) {
        state.modes.editor.draft.appNames = t.value.split(/[,，\n]/).map((x) => x.trim()).filter(Boolean);
      }
    } else if (t.id === 'modelsSearch') {
      state.models.search = t.value;
      const content = $('#modelsContent');
      if (content) content.innerHTML = modelsContentHtml();
      const clearBtn = t.parentElement && t.parentElement.querySelector('.clear-btn');
      if (clearBtn) clearBtn.classList.toggle('hidden', !t.value);
    } else if (t.id === 'soundVolumeRange') {
      const label = $('#soundVolLabel');
      if (label) label.textContent = `${t.value}%`;
    }
  });

  // Drag & drop audio files onto the Transcribe Audio page.
  document.addEventListener('dragenter', (e) => {
    if (state.view !== 'transcribe' || state.search.query.trim()) return;
    if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
    e.preventDefault();
    state.transcribe.dragDepth += 1;
    updateTranscribeDropOverlay(true);
  });
  document.addEventListener('dragover', (e) => {
    if (state.view !== 'transcribe' || state.search.query.trim()) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  });
  document.addEventListener('dragleave', (e) => {
    if (state.view !== 'transcribe' || state.search.query.trim()) return;
    state.transcribe.dragDepth = Math.max(0, state.transcribe.dragDepth - 1);
    if (state.transcribe.dragDepth === 0) updateTranscribeDropOverlay(false);
  });
  document.addEventListener('drop', (e) => {
    if (state.view !== 'transcribe' || state.search.query.trim()) return;
    e.preventDefault();
    state.transcribe.dragDepth = 0;
    updateTranscribeDropOverlay(false);
    const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
    const entries = [];
    for (const file of files) {
      let p = '';
      try {
        p = M.transcribe && M.transcribe.pathForFile ? M.transcribe.pathForFile(file) : (file.path || '');
      } catch { p = file.path || ''; }
      if (p) entries.push({ path: p, name: file.name || String(p).split(/[\\/]/).pop() });
    }
    if (entries.length) {
      const added = addTranscribePaths(entries);
      if (added) toast(`已添加 ${added} 个文件`, 'ok', 1600);
    } else if (files.length) {
      toast('无法读取拖入的文件路径，请使用「选取文件」', 'error', 3200);
    }
  });
}

// ---------------------------------------------------------------------------------------------
// dictation events from main

function handleDictEvent(evt) {
  if (!evt) return;
  if (evt.type === 'start') {
    state.dict = { phase: 'starting', mode: evt.mode };
  } else if (evt.type === 'status') {
    if (evt.phase === 'recording') state.dict = { phase: 'recording', mode: evt.mode || state.dict.mode };
    else if (evt.phase === 'processing') state.dict = { phase: 'processing', mode: evt.mode || state.dict.mode };
    else if (evt.phase === 'error') state.dict = { phase: 'idle', mode: null };
  } else if (evt.type === 'done') {
    state.dict = { phase: 'idle', mode: null };
    const o = evt.outcome || {};
    if (evt.mode === 'ask') {
      if (o.ok) toast('已回复 Agent', 'ok');
      else toast(o.message || '回复失败', 'error', 4500);
    } else if (evt.route === 'murmur') {
      toast('已存入碎碎念', 'ok');
    } else if (evt.route === 'paste') {
      if (o.pasted) toast('已粘贴到目标窗口', 'ok', 1600);
      else if (o.message) toast(o.message, 'error', 4500);
    }
  } else if (evt.type === 'error') {
    state.dict = { phase: 'idle', mode: null };
    toast(evt.error || '识别失败', 'error', 4800);
  } else if (evt.type === 'cancelled') {
    state.dict = { phase: 'idle', mode: null };
  }
  updateChrome();
}

// ---------------------------------------------------------------------------------------------
// init

async function init() {
  state.cfg = await M.getConfig();
  try { state.info = await M.app.info(); } catch { state.info = null; }
  state.server = await M.server.status();
  try { state.hotkey = await M.dictation.hotkeyStatus(); } catch { state.hotkey = null; }
  bindGlobalEvents();
  applyTheme();

  M.onConfig((cfg) => {
    state.cfg = cfg;
    applyTheme();
    updateChrome();
    if (state.search.query.trim()) return;
    if (state.view === 'settings') renderSettings();
    else if (state.view === 'dashboard') renderDashboard({ preserve: true });
    else if (state.view === 'modes' && !state.modes.editor) renderModes({ preserve: true });
    else if (state.view === 'audio') renderAudio({ preserve: true });
    else if (state.view === 'transcribe' && !state.transcribe.processing) renderTranscribe({ preserve: true });
  });

  M.server.onStatus((status) => {
    const was = state.server && state.server.state;
    state.server = status;
    if (status.state === 'connected') {
      if (was !== 'connected') {
        refreshHealth();
        if (state.view === 'settings' && !state.search.query.trim()) loadSettingsData();
        if (state.view === 'dashboard' && !state.search.query.trim()) loadDashboard();
        if (state.view === 'models' && !state.search.query.trim()) loadModelsData();
      }
    } else if (status.state === 'error' || status.state === 'venv_missing' || status.state === 'missing') {
      state.health = null;
    }
    updateChrome();
    if (state.search.query.trim()) return;
    if (state.view === 'dashboard') renderDashboard({ preserve: true });
    if (state.view === 'settings') renderSettings();
    if (state.view === 'murmurs') renderMurmurs();
    if (state.view === 'models') renderModels({ preserve: true });
    if (state.view === 'modes') renderModes({ preserve: true });
  });

  M.dictation.onEvent(handleDictEvent);
  if (M.dictation.onHotkeyStatus) {
    M.dictation.onHotkeyStatus((s) => {
      state.hotkey = { ...(state.hotkey || {}), ...(s || {}) };
      if (state.view === 'settings' && !state.search.query.trim()) renderSettings();
    });
  }

  M.onRefresh(() => {
    if (state.search.query.trim()) return;
    if (state.view === 'dashboard') loadDashboard();
    else if (state.view === 'history') loadHistory();
    else if (state.view === 'murmurs') loadMurmurs({ full: true });
    else if (state.view === 'dictionary') loadLexicon();
    else if (state.view === 'models') loadModelsData();
  });

  M.agent.onAsks((items) => {
    state.asks = items || [];
    if (state.view === 'dashboard' && !state.search.query.trim()) renderDashboard({ preserve: true });
  });

  M.app.navigate((view) => switchView(view));

  try {
    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', () => {
        if (state.view === 'audio') loadAudioDevices();
      });
    }
  } catch { /* optional */ }

  switchView('dashboard');
  updateChrome();
  try { state.asks = (await M.agent.getAsks()) || []; } catch { state.asks = []; }
  if (state.view === 'dashboard' && !state.search.query.trim()) renderDashboard({ preserve: true });

  setInterval(() => {
    if (serverConnected() && state.view === 'dashboard' && !state.search.query.trim()) refreshHealth();
  }, 8000);
}

init().catch((err) => {
  console.error(err);
  const view = $('#view');
  if (view) {
    view.innerHTML = `<div class="page"><div class="page-scroll"><div class="page-inner">
      <div class="banner error"><div class="banner-icon">${icon('warning', 18)}</div><div class="grow"><strong>界面初始化失败</strong><small>${esc((err && err.message) || String(err))}</small></div></div>
    </div></div></div>`;
  }
});
