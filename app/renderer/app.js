'use strict';

/* global window, document, ResizeObserver */

const M = window.murmur;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const TAGS = ['想法', '待办', '疑问', '情绪', '日常'];
const POLISH_MODES = [
  ['auto', '自动（按停顿和重复判断）'],
  ['light', '轻度：只修正错别字与标点'],
  ['medium', '中度：去掉口头禅、理顺句子'],
  ['restructure', '重构：按意思重新组织'],
];
const LANGUAGES = [
  ['auto', '自动检测'],
  ['zh', '中文'],
  ['en', 'English'],
];
const VIEW_META = {
  home: ['听写', '按住快捷键说话，文字自动出现在光标处'],
  history: ['历史', '最近的听写记录、识别原文与耗时'],
  murmurs: ['碎碎念', '随口一说，留给未来的自己或你的 Agent'],
  lexicon: ['词典', '从纠错里学会你的专有名词和常用表达'],
  settings: ['设置', '快捷键、语音识别、润色、导出与本地服务'],
};

const state = {
  view: 'home',
  cfg: null,
  info: null,
  server: null,
  health: null,
  hotkey: null,
  dict: { phase: 'idle', mode: null },
  asks: [],
  home: { history: [], loading: false, error: '' },
  lexStats: null,
  history: { q: '', items: [], loading: false, error: '' },
  murmurs: { items: [], stats: null, q: '', tag: '', loading: false, error: '' },
  lexicon: { entries: [], stats: null, tab: 'active', loading: false, error: '' },
  settings: { keys: null, asr: null, exportCfg: null, loaded: false, loading: false, error: '' },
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

function fmtTs(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts).replace('T', ' ').slice(0, 16);
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (d.toDateString() === now.toDateString()) return `今天 ${hm}`;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `昨天 ${hm}`;
  if (d.getFullYear() === now.getFullYear()) return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hm}`;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hm}`;
}

function toast(message, type = 'info', ms = 3000) {
  const root = $('#toasts');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 220);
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

// ---------------------------------------------------------------------------------------------
// modals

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
    function close(value) {
      document.removeEventListener('keydown', onKey, true);
      root.innerHTML = '';
      resolve(value);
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

// ---------------------------------------------------------------------------------------------
// helpers for displaying server state

function serverConnected() {
  return !!(state.server && state.server.state === 'connected');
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
    $('#serverPillSub').textContent = sub.replace(/^https?:\/\//, '');
  }
  const chip = $('#hotkeyChip');
  if (chip) chip.textContent = `快捷键 ${cfg.hotkey || '—'}`;
  const ver = $('#versionLabel');
  if (ver && state.info) ver.textContent = `v${state.info.version}`;
  const quick = $('#quickRecord');
  if (quick) {
    const busy = state.dict && state.dict.phase !== 'idle';
    quick.disabled = busy;
    quick.textContent = busy ? '录音中…' : '开始听写';
  }
}

// ---------------------------------------------------------------------------------------------
// navigation

function renderView() {
  if (state.view === 'home') renderHome();
  else if (state.view === 'history') renderHistory();
  else if (state.view === 'murmurs') renderMurmurs();
  else if (state.view === 'lexicon') renderLexicon();
  else if (state.view === 'settings') renderSettings();
}

function switchView(view) {
  if (!VIEW_META[view]) view = 'home';
  state.view = view;
  $$('#nav button').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  const meta = VIEW_META[view];
  $('#viewTitle').textContent = meta[0];
  $('#viewSubtitle').textContent = meta[1];
  renderView();
  loadViewData(view);
}

function loadViewData(view) {
  if (view === 'home') loadHome();
  else if (view === 'history') loadHistory({ full: true });
  else if (view === 'murmurs') loadMurmurs({ full: true });
  else if (view === 'lexicon') loadLexicon();
  else if (view === 'settings') loadSettingsData();
}

function setView(html) {
  const view = $('#view');
  if (view) view.innerHTML = html;
}

async function refreshHealth() {
  const resp = await apiReq('GET', '/health', { timeoutMs: 2500 });
  if (resp.ok) state.health = resp.data;
  updateChrome();
  if (state.view === 'home') updateHomeHealth();
}

// ---------------------------------------------------------------------------------------------
// HOME

async function loadHome() {
  if (state.view === 'home' && !state.home.history.length) renderHome();
  const [hist, lex, health] = await Promise.all([
    apiReq('GET', '/v1/sessions/recent', { query: { limit: 6 }, timeoutMs: 4000 }),
    apiReq('GET', '/v1/lexicon/adaptive', { query: { limit: 1, events: 0 }, timeoutMs: 4000 }),
    apiReq('GET', '/health', { timeoutMs: 2500 }),
  ]);
  if (hist.ok) {
    state.home.history = (hist.data && hist.data.items) || [];
    state.home.error = '';
  } else {
    state.home.history = [];
    state.home.error = hist.error || '';
  }
  if (lex.ok) state.lexStats = lex.data.stats || null;
  if (health.ok) state.health = health.data;
  if (state.view === 'home') renderHome();
  updateChrome();
}

function askCardHtml(ask) {
  const kindLabel = { permission: '请求权限', question: '提问', stop: '已完成', notification: '通知' }[ask.kind] || ask.kind || '提问';
  const agent = ask.agent || 'Agent';
  return `<article class="card ask-card" data-ask="${esc(ask.id)}">
    <div class="ask-head">
      <span class="ask-kind">${esc(kindLabel)}</span>
      <span class="ask-title">${esc(ask.title || agent)}</span>
      <span class="ask-agent">${esc(agent)}${ask.tool_name ? ` · ${esc(ask.tool_name)}` : ''}</span>
    </div>
    <div class="ask-message">${esc(ask.message || '')}</div>
    <div class="ask-actions">
      ${ask.kind === 'permission'
        ? `<button class="btn tiny primary" data-action="ask-reply" data-id="${esc(ask.id)}" data-decision="allow">允许</button>
           <button class="btn tiny danger" data-action="ask-reply" data-id="${esc(ask.id)}" data-decision="deny">拒绝</button>`
        : ''}
      <button class="btn tiny soft" data-action="ask-voice" data-id="${esc(ask.id)}">语音回答</button>
      <button class="btn tiny ghost" data-action="ask-dismiss" data-id="${esc(ask.id)}">忽略</button>
    </div>
  </article>`;
}

function renderHome() {
  const cfg = state.cfg || {};
  const srv = state.server || {};
  const connected = srv.state === 'connected';
  const d = state.dict || { phase: 'idle' };
  const busy = d.phase !== 'idle';
  const health = state.health;
  const asks = state.asks || [];
  const recent = state.home.history || [];
  const lexStats = state.lexStats || {};
  const recLabel = { starting: '准备中…', recording: '录音中…', processing: '识别中…', finishing: '处理中…' }[d.phase] || '开始听写';
  const hotkeyHint = cfg.hotkeyMode === 'hold'
    ? '按住说话，松开后自动识别并粘贴到当前窗口'
    : '按一下开始说话，再按一下结束并粘贴到当前窗口';

  let banner = '';
  if (srv.state === 'venv_missing') {
    banner = `<div class="banner warn">
      <div class="grow"><strong>本地服务尚未初始化</strong><small>${esc(srv.message || '需要 Python 3.10+：首次使用会在 server 目录创建虚拟环境并安装 faster-whisper 等依赖。')}</small></div>
      <button class="btn primary" data-action="provision-server" data-cuda="0">自动初始化（CPU）</button>
      <button class="btn soft" data-action="provision-server" data-cuda="1" title="额外安装 nvidia-cublas-cu12 与 nvidia-cudnn-cu12（约 1 GB），NVIDIA 显卡下识别快 10 倍以上">带 CUDA 初始化</button>
    </div>`;
  } else if (srv.state === 'provisioning') {
    banner = `<div class="banner"><div class="grow"><strong>正在初始化本地服务…</strong><small>${esc(srv.message || '')}</small></div></div>`;
  } else if (!connected) {
    const messages = {
      starting: ['正在启动本地服务…', '第一次启动或首次加载模型可能需要一点时间。'],
      stopped: ['本地服务未运行', '点击右侧按钮启动，或在「设置 → 本地服务」中开启自动启动。'],
      missing: ['找不到 server 目录', srv.message || '请保留 app/ 与 server/ 同级目录，或在设置里指定 server 目录。'],
      error: ['本地服务异常退出', srv.message || '查看日志了解详情。'],
    };
    const [title, sub] = messages[srv.state] || ['本地服务未连接', srv.message || '正在检查本地服务状态…'];
    banner = `<div class="banner ${srv.state === 'starting' ? '' : 'warn'}">
      <div class="grow"><strong>${esc(title)}</strong><small>${esc(sub)}</small></div>
      <button class="btn" data-action="start-server">${srv.state === 'starting' ? '重新启动' : '启动本地服务'}</button>
    </div>`;
  } else if (health && health.asr && health.asr.backend === 'local' && !health.asr.loaded) {
    banner = `<div class="banner"><div class="grow"><strong>模型正在加载…</strong><small>${esc(asrStatusLine(health))}。首次使用会下载模型文件，请稍候。</small></div></div>`;
  }

  const asksHtml = asks.length
    ? `<div class="section-head"><h2>Agent 在等你 <span class="count">${asks.length}</span></h2></div>${asks.map(askCardHtml).join('')}`
    : '';

  setView(`
    ${banner}
    <section class="card hero">
      <div class="hero-copy">
        <div class="eyebrow">听写快捷键</div>
        <div class="hotkey-big">${esc(cfg.hotkey || '—')}</div>
        <div class="hero-desc">${esc(hotkeyHint)} · <kbd>Esc</kbd> 取消 · 当前 ${esc(asrShortLabel(health))}</div>
        <div class="hero-actions">
          <button class="btn primary lg" type="button" data-action="start-dictation" ${busy ? 'disabled' : ''}>${esc(recLabel)}</button>
          <button class="btn soft lg" type="button" data-action="start-murmur" ${busy ? 'disabled' : ''}>记录碎碎念</button>
        </div>
      </div>
      <button class="mic-orb ${busy ? 'recording' : ''}" type="button" data-action="start-dictation" ${busy ? 'disabled' : ''} aria-label="开始听写">
        <svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/></svg>
        <span>${busy ? esc(recLabel) : '点一下开始'}</span>
      </button>
    </section>

    <section class="grid-3">
      <div class="card mini"><label>
        <span class="mini-label"><strong>LLM 润色</strong><small>去口头禅、修错别字与标点</small></span>
        <input type="checkbox" data-cfg="polishEnabled" ${cfg.polishEnabled ? 'checked' : ''} />
      </label></div>
      <div class="card mini"><label>
        <span class="mini-label"><strong>标点风格</strong><small>casual 句尾不加句号</small></span>
        <select class="select" data-cfg="punctuationStyle">
          <option value="casual" ${cfg.punctuationStyle === 'casual' ? 'selected' : ''}>随性</option>
          <option value="formal" ${cfg.punctuationStyle === 'formal' ? 'selected' : ''}>正式</option>
        </select>
      </label></div>
      <div class="card mini"><label>
        <span class="mini-label"><strong>听写语言</strong><small>自动识别中英混合</small></span>
        <select class="select" data-cfg="language">
          ${LANGUAGES.map(([v, label]) => `<option value="${v}" ${cfg.language === v ? 'selected' : ''}>${esc(label)}</option>`).join('')}
        </select>
      </label></div>
    </section>

    ${asksHtml}

    <section class="stat-grid">
      <div class="card stat"><div class="stat-label">总听写</div><div class="stat-value" id="statTotal">${health ? esc(health.total_utterances ?? '—') : '—'}</div><div class="stat-sub">已保存的听写记录</div></div>
      <div class="card stat"><div class="stat-label">碎碎念</div><div class="stat-value" id="statMurmurs">${health ? esc(health.murmurs_count ?? '—') : '—'}</div><div class="stat-sub">随手一句，留住想法</div></div>
      <div class="card stat"><div class="stat-label">词典</div><div class="stat-value accent" id="statLex">${lexStats && lexStats.active_total != null ? esc(lexStats.active_total) : '—'}</div><div class="stat-sub">已生效的纠错与专词</div></div>
      <div class="card stat"><div class="stat-label">识别引擎</div><div class="stat-value accent" id="statAsr" style="font-size:16px">${esc(asrShortLabel(health))}</div><div class="stat-sub" id="statAsrSub">${health && health.asr ? esc((health.asr.device || 'cpu').toUpperCase() + ' · ' + (health.asr.compute_type || '')) : '等待本地服务'}</div></div>
    </section>

    <div class="section-head">
      <h2>最近听写</h2>
      <button class="link-btn" type="button" data-action="goto" data-view="history">查看全部 →</button>
    </div>
    <div id="homeRecent" class="list">
      ${recent.length ? recent.map((item, idx) => historyItemHtml(item, { compact: true, index: idx })).join('')
        : `<div class="empty card"><div class="empty-title">${connected ? '还没有听写记录' : '连接本地服务后这里会显示最近听写'}</div><div class="empty-text">按住 ${esc(cfg.hotkey || '快捷键')} 说一句话试试。</div></div>`}
    </div>
  `);
  updateHomeHealth();
}

function updateHomeHealth() {
  const h = state.health;
  if (!h) return;
  const set = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  };
  set('statTotal', String(h.total_utterances ?? '—'));
  set('statMurmurs', String(h.murmurs_count ?? '—'));
  set('statAsr', asrShortLabel(h));
  const a = h.asr || {};
  set('statAsrSub', a.backend === 'cloud' ? `${a.cloud_provider || ''} · ${a.cloud_model || ''}` : `${(a.device || 'cpu').toUpperCase()} · ${a.compute_type || ''}${a.loaded ? ' · 已加载' : ' · 加载中'}`);
  const badge = document.getElementById('homeAsrStatus');
  if (badge) badge.textContent = asrStatusLine(h);
}

// ---------------------------------------------------------------------------------------------
// HISTORY

function historyItemHtml(item, opts = {}) {
  const text = item.polished_text || item.raw_verbatim || '';
  const raw = item.raw_verbatim || '';
  const app = item.active_app || '未知应用';
  const meta = [];
  if (item.asr_ms) meta.push(`识别 ${Math.round(item.asr_ms)}ms`);
  if (item.polish_ms) meta.push(`润色 ${Math.round(item.polish_ms)}ms`);
  if (item.audio_ms) meta.push(`${(item.audio_ms / 1000).toFixed(1)}s 音频`);
  return `<article class="card item">
    <div class="item-head">
      <span class="pill app">${esc(app)}</span>
      ${item.capture_mode === 'murmur' ? '<span class="pill murmur">碎碎念</span>' : ''}
      <span class="muted">${esc(fmtTs(item.ts))}</span>
      ${meta.length ? `<span class="muted small">${esc(meta.join(' · '))}</span>` : ''}
    </div>
    <div class="item-text">${esc(text)}</div>
    ${!opts.compact && raw && raw !== text ? `<details class="raw"><summary>识别原文</summary><div>${esc(raw)}</div></details>` : ''}
    <div class="item-actions">
      <button class="btn tiny" type="button" data-action="copy-text" data-text="${esc(text)}">复制</button>
      ${!opts.compact ? `<button class="btn tiny" type="button" data-action="save-murmur-from-history" data-text="${esc(text)}">存为碎碎念</button>
      <button class="btn tiny" type="button" data-action="teach-edit" data-text="${esc(text)}" data-app="${esc(app)}">修正并教会它</button>` : ''}
    </div>
  </article>`;
}

function renderHistory() {
  const h = state.history;
  setView(`
    <div class="toolbar">
      <div class="search">
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="historySearch" class="input" type="search" placeholder="搜索听写记录…" value="${esc(h.q)}" />
      </div>
      <button class="btn" type="button" data-action="refresh-history">刷新</button>
    </div>
    <div id="historyList">${historyListHtml()}</div>
  `);
}

function historyListHtml() {
  const h = state.history;
  if (h.loading && !h.items.length) return '<div class="empty"><div class="empty-title">正在加载…</div></div>';
  if (h.error) return `<div class="banner warn"><div class="grow"><strong>加载失败</strong><small>${esc(h.error)}</small></div></div>`;
  if (!h.items.length) {
    return `<div class="empty card"><div class="empty-title">${h.q ? '没有找到匹配的记录' : '还没有听写记录'}</div><div class="empty-text">${h.q ? '换个关键词试试。' : '完成一次听写后，记录会出现在这里。'}</div></div>`;
  }
  return `<div class="list">${h.items.map((item) => historyItemHtml(item)).join('')}</div>`;
}

async function loadHistory(opts = {}) {
  const full = !!opts.full;
  state.history.loading = true;
  if (!full && state.view === 'history') {
    const c = $('#historyList');
    if (c) c.innerHTML = historyListHtml();
  }
  const q = state.history.q.trim();
  const resp = q
    ? await apiReq('GET', '/v1/sessions/search', { query: { q, limit: 60 } })
    : await apiReq('GET', '/v1/sessions/recent', { query: { limit: 60 } });
  if (resp.ok) {
    state.history.items = (resp.data && resp.data.items) || [];
    state.history.error = '';
  } else {
    state.history.items = [];
    state.history.error = resp.error || '加载失败';
  }
  state.history.loading = false;
  if (state.view !== 'history') return;
  if (full) renderHistory();
  else {
    const c = $('#historyList');
    if (c) c.innerHTML = historyListHtml();
  }
}

// ---------------------------------------------------------------------------------------------
// MURMURS

function murmurText(m) {
  return m.polished_text || m.raw_verbatim || m.text || '';
}

function tagPill(tag) {
  const t = tag || '想法';
  return `<span class="tag-pill tag-${esc(t)}">${esc(t)}</span>`;
}

function murmurCardHtml(m) {
  const text = murmurText(m);
  const tag = m.tag || (Array.isArray(m.tags) && m.tags[0]) || '想法';
  return `<article class="card item" data-murmur="${esc(m.id)}">
    <div class="item-head">
      ${tagPill(tag)}
      <span class="muted">${esc(fmtTs(m.ts))}</span>
      <span class="muted small">${esc(m.active_app || '')}</span>
      ${m.cluster_size > 1 ? `<span class="pill">相关 ${esc(m.cluster_size)} 条</span>` : ''}
    </div>
    <div class="item-text">${esc(text)}</div>
    <div class="item-actions">
      <button class="btn tiny" type="button" data-action="copy-text" data-text="${esc(text)}">复制</button>
      <button class="btn tiny soft" type="button" data-action="handoff-murmur" data-id="${esc(m.id)}">发给 Agent</button>
      <span class="spacer"></span>
      <button class="btn tiny ghost" type="button" data-action="edit-murmur" data-id="${esc(m.id)}" data-text="${esc(text)}">编辑</button>
      <button class="btn tiny danger" type="button" data-action="delete-murmur" data-id="${esc(m.id)}">删除</button>
    </div>
  </article>`;
}

function renderMurmurs() {
  const m = state.murmurs;
  const stats = m.stats || {};
  setView(`
    <div class="toolbar">
      <div class="search">
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="murmurSearch" class="input" type="search" placeholder="搜索碎碎念…" value="${esc(m.q)}" />
      </div>
      <button class="btn primary" type="button" data-action="new-murmur">＋ 新建碎碎念</button>
    </div>
    <div class="tag-bar" id="murmurTags">
      <button class="tag-chip ${!m.tag ? 'active' : ''}" type="button" data-action="filter-tag" data-tag="">全部</button>
      ${TAGS.map((t) => `<button class="tag-chip ${m.tag === t ? 'active' : ''}" type="button" data-action="filter-tag" data-tag="${esc(t)}">${esc(t)}</button>`).join('')}
      <span class="muted small" style="margin-left:auto">共 ${esc(stats.total_count ?? m.items.length)} 条 · 今日 ${esc(stats.today_count ?? 0)} 条</span>
    </div>
    <div id="murmurList">${murmurListHtml()}</div>
  `);
}

function murmurListHtml() {
  const m = state.murmurs;
  if (m.loading && !m.items.length) return '<div class="empty"><div class="empty-title">正在加载…</div></div>';
  if (m.error) return `<div class="banner warn"><div class="grow"><strong>加载失败</strong><small>${esc(m.error)}</small></div></div>`;
  if (!m.items.length) {
    return `<div class="empty card"><div class="empty-title">${m.q || m.tag ? '没有找到匹配的碎碎念' : '还没有碎碎念'}</div><div class="empty-text">${m.q || m.tag ? '换个搜索词或标签看看。' : '按快捷键开始听写，在浮层里点「存为碎碎念」，或按碎碎念快捷键直接记录。'}</div></div>`;
  }
  return `<div class="list">${m.items.map(murmurCardHtml).join('')}</div>`;
}

async function loadMurmurs(opts = {}) {
  const full = !!opts.full;
  state.murmurs.loading = true;
  if (full && state.view === 'murmurs') renderMurmurs();
  const [listResp, statsResp] = await Promise.all([
    apiReq('GET', '/v1/murmurs', {
      query: { limit: 200, q: state.murmurs.q.trim() || undefined, tag: state.murmurs.tag || undefined },
    }),
    apiReq('GET', '/v1/murmurs/stats'),
  ]);
  if (listResp.ok) {
    state.murmurs.items = (listResp.data && listResp.data.items) || [];
    state.murmurs.error = '';
  } else {
    state.murmurs.items = [];
    state.murmurs.error = listResp.error || '加载失败';
  }
  if (statsResp.ok) state.murmurs.stats = statsResp.data || {};
  state.murmurs.loading = false;
  if (state.view !== 'murmurs') return;
  if (full) renderMurmurs();
  else {
    const c = $('#murmurList');
    if (c) c.innerHTML = murmurListHtml();
  }
}

// ---------------------------------------------------------------------------------------------
// LEXICON

function lexEntryHtml(e) {
  const kind = e.kind === 'term' ? '专词' : '纠错';
  const statusLabel = { active: '已生效', candidate: '候选', disabled: '已停用' }[e.status] || e.status;
  const title = e.wrong
    ? `<span class="wrong">${esc(e.wrong)}</span><span class="arrow">→</span><span>${esc(e.right)}</span>`
    : esc(e.right);
  const conf = typeof e.confidence === 'number' ? e.confidence.toFixed(2) : '';
  return `<article class="card lex-entry" data-lex="${esc(e.id)}">
    <div class="lex-main">
      <div class="lex-title">${title}</div>
      <div class="lex-meta">
        <span class="pill kind ${e.kind === 'term' ? 'term' : ''}">${kind}</span>
        <span class="pill status-${esc(e.status)}">${esc(statusLabel)}</span>
        ${conf ? `<span>置信度 ${esc(conf)}</span>` : ''}
        ${e.hits ? `<span>命中 ${esc(e.hits)} 次</span>` : ''}
        ${e.auto_apply ? '<span class="badge-ok">自动替换</span>' : ''}
      </div>
    </div>
    <div class="lex-actions">
      ${e.status === 'disabled'
        ? `<button class="btn tiny soft" type="button" data-action="lex-status" data-id="${esc(e.id)}" data-status="active">启用</button>`
        : `<button class="btn tiny ghost" type="button" data-action="lex-status" data-id="${esc(e.id)}" data-status="disabled">停用</button>`}
      <button class="btn tiny danger" type="button" data-action="lex-delete" data-id="${esc(e.id)}">删除</button>
    </div>
  </article>`;
}

function renderLexicon() {
  const lx = state.lexicon;
  const entries = lx.entries || [];
  const counts = { active: 0, candidate: 0, disabled: 0 };
  for (const e of entries) if (counts[e.status] != null) counts[e.status] += 1;
  const filtered = entries.filter((e) => e.status === lx.tab);
  const stats = lx.stats || {};
  setView(`
    <div class="lexicon-add">
      <input id="lexWrong" class="input" type="text" placeholder="听错的写法（可选，如 扣扣）" />
      <span class="arrow">→</span>
      <input id="lexRight" class="input" type="text" placeholder="正确写法（如 Cohere）" />
      <button class="btn primary" type="button" data-action="lex-add">添加</button>
    </div>
    <div class="segmented">
      <button class="${lx.tab === 'active' ? 'active' : ''}" type="button" data-action="lex-tab" data-tab="active">已生效 <span class="seg-count">${counts.active}</span></button>
      <button class="${lx.tab === 'candidate' ? 'active' : ''}" type="button" data-action="lex-tab" data-tab="candidate">候选 <span class="seg-count">${counts.candidate}</span></button>
      <button class="${lx.tab === 'disabled' ? 'active' : ''}" type="button" data-action="lex-tab" data-tab="disabled">已停用 <span class="seg-count">${counts.disabled}</span></button>
    </div>
    <p class="hint" style="margin:-4px 2px 12px;color:var(--muted)">在「历史」里修正被听错的文字，词典会自动学习。纠正的是同音/近音错字时，下次听写会自动替换；只填右侧则作为专有名词提示给润色模型。${stats.last_mined_at ? ` 上次挖掘：${esc(fmtTs(stats.last_mined_at))}` : ''}</p>
    <div id="lexList">
      ${lx.loading && !entries.length ? '<div class="empty"><div class="empty-title">正在加载…</div></div>' : ''}
      ${lx.error ? `<div class="banner warn"><div class="grow"><strong>加载失败</strong><small>${esc(lx.error)}</small></div></div>` : ''}
      ${!lx.loading && !lx.error && !filtered.length ? `<div class="empty card"><div class="empty-title">${lx.tab === 'active' ? '词典还是空的' : '这里暂时没有条目'}</div><div class="empty-text">${lx.tab === 'active' ? '在上面添加一个专有名词或常见错词，或在听写后修正结果。' : ''}</div></div>` : ''}
      ${filtered.length ? `<div class="list">${filtered.map(lexEntryHtml).join('')}</div>` : ''}
    </div>
  `);
}

async function loadLexicon() {
  state.lexicon.loading = true;
  if (state.view === 'lexicon') renderLexicon();
  const resp = await apiReq('GET', '/v1/lexicon/adaptive', { query: { limit: 500, events: 10 } });
  if (resp.ok) {
    state.lexicon.entries = (resp.data.entries || []).filter((e) => e.status !== 'deleted');
    state.lexicon.stats = resp.data.stats || {};
    state.lexicon.error = '';
    state.lexStats = resp.data.stats || state.lexStats;
  } else {
    state.lexicon.error = resp.error || '加载失败';
  }
  state.lexicon.loading = false;
  if (state.view === 'lexicon') renderLexicon();
}

// ---------------------------------------------------------------------------------------------
// SETTINGS

function keyBox(title, field, inputId, configured, desc) {
  return `<div class="key-box" data-keybox="${esc(field)}">
    <div class="key-head">
      <strong>${esc(title)}</strong>
      ${configured ? '<span class="badge-ok">已配置</span>' : '<span class="badge-muted">未配置</span>'}
    </div>
    <input id="${esc(inputId)}" class="input key-input" type="password" autocomplete="off" placeholder="${configured ? '输入新 Key 以替换（留空不改）' : '粘贴 API Key'}" />
    <div class="key-save">
      <small class="muted">${esc(desc || '')}</small>
      <span style="display:flex;gap:6px;flex:none">
        <button class="btn tiny" type="button" data-action="save-key" data-field="${esc(field)}" data-input="${esc(inputId)}">保存</button>
        <button class="btn tiny ghost" type="button" data-action="clear-key" data-field="${esc(field)}">清除</button>
      </span>
    </div>
  </div>`;
}

function exportSectionHtml(connected) {
  const st = state.settings;
  const exp = st.exportCfg || {};
  if (!connected) {
    return `<section class="card settings-card"><h3>碎碎念导出</h3><p class="settings-desc">连接本地服务后可配置 Markdown、Webhook 与 Agent Handoff。</p></section>`;
  }
  if (!exp.ok) {
    return `<section class="card settings-card"><h3>碎碎念导出</h3><p class="settings-desc">正在读取配置…</p></section>`;
  }
  const md = exp.markdown || {};
  const wh = exp.webhook || {};
  const ho = exp.handoff || {};
  return `<section class="card settings-card" id="exportSection">
    <h3>碎碎念导出</h3>
    <p class="settings-desc">碎碎念默认保存在本地 SQLite。以下通道均为可选，开启后新碎碎念或手动「发给 Agent」时会使用。</p>

    <div class="setting-block">
      <div class="setting-title">Markdown 文件夹</div>
      <div class="setting-row">
        <div class="row-copy"><strong>写入到 Markdown 文件</strong><small>适合 Obsidian 或任意笔记目录，每天一个文件或合并成一个文件</small></div>
        <div class="row-control"><label class="checkbox-row"><input id="setMdEnabled" type="checkbox" ${md.enabled ? 'checked' : ''} /> 启用</label></div>
      </div>
      <div class="setting-row">
        <div class="row-copy"><strong>目录</strong></div>
        <div class="row-control wide"><input id="setMdDir" class="input" type="text" placeholder="C:\\Users\\you\\Documents\\Obsidian\\Inbox" value="${esc(md.directory || '')}" /></div>
      </div>
      <div class="setting-row">
        <div class="row-copy"><strong>文件模式</strong></div>
        <div class="row-control"><select id="setMdMode" class="select">
          <option value="daily" ${md.file_mode !== 'single' ? 'selected' : ''}>每天一个文件（YYYY-MM-DD.md）</option>
          <option value="single" ${md.file_mode === 'single' ? 'selected' : ''}>全部写入一个 murmurs.md</option>
        </select></div>
      </div>
      <div class="setting-row"><div class="row-copy"><small>测试会在目录里写一条测试碎碎念。</small></div><div class="row-control"><button class="btn tiny" type="button" data-action="test-export" data-channel="markdown">测试 Markdown</button></div></div>
    </div>

    <div class="setting-block">
      <div class="setting-title">Webhook</div>
      <div class="setting-row">
        <div class="row-copy"><strong>推送到 HTTP 接口</strong><small>POST JSON，适合 n8n / Zapier / 自建服务</small></div>
        <div class="row-control"><label class="checkbox-row"><input id="setWhEnabled" type="checkbox" ${wh.enabled ? 'checked' : ''} /> 启用</label></div>
      </div>
      <div class="setting-row">
        <div class="row-copy"><strong>Webhook URL</strong></div>
        <div class="row-control wide"><input id="setWhUrl" class="input" type="url" placeholder="https://example.com/webhooks/murmur" value="${esc(wh.url || '')}" /></div>
      </div>
      <div class="setting-row">
        <div class="row-copy"><strong>Bearer Token</strong><small>${wh.has_bearer_token ? `已保存：${esc(wh.bearer_token_preview || '已配置')}（留空保持不变）` : '可选'}</small></div>
        <div class="row-control wide"><input id="setWhToken" class="input" type="password" autocomplete="off" placeholder="${wh.has_bearer_token ? '输入新 Token 以替换' : '可选'}" /></div>
      </div>
      <div class="setting-row"><div class="row-copy"><small>发送一条 dry-run 事件测试连通性。</small></div><div class="row-control"><button class="btn tiny" type="button" data-action="test-export" data-channel="webhook">测试 Webhook</button></div></div>
    </div>

    <div class="setting-block">
      <div class="setting-title">Handoff：交给你的 Agent</div>
      <div class="setting-row">
        <div class="row-copy"><strong>传输方式</strong><small>在「碎碎念」里点「发给 Agent」时执行；也可作为 Webhook 未配置时的兜底</small></div>
        <div class="row-control"><select id="setHoTransport" class="select">
          <option value="local_cli" ${ho.transport !== 'ssh' ? 'selected' : ''}>本机命令（stdin 收到 JSON）</option>
          <option value="ssh" ${ho.transport === 'ssh' ? 'selected' : ''}>SSH 远程命令</option>
        </select></div>
      </div>
      <div class="setting-row">
        <div class="row-copy"><strong>本机命令</strong><small>通过 cmd.exe /c 执行，JSON 从 stdin 传入；退出码 0 视为成功。例：python C:\\Users\\you\\bin\\murmur-ingest.py</small></div>
        <div class="row-control wide"><input id="setHoLocalCmd" class="input" type="text" placeholder="python C:\\Users\\you\\bin\\murmur-ingest.py" value="${esc(ho.local_command || '')}" /></div>
      </div>
      <div class="setting-row">
        <div class="row-copy"><strong>SSH 主机</strong><small>使用 Windows 自带 OpenSSH；需免密密钥登录</small></div>
        <div class="row-control wide"><input id="setHoHost" class="input" type="text" placeholder="user@host" value="${esc(ho.ssh_host || '')}" /></div>
      </div>
      <div class="setting-row">
        <div class="row-copy"><strong>SSH 私钥路径</strong><small>可选，默认 ~/.ssh/id_ed25519</small></div>
        <div class="row-control wide"><input id="setHoKey" class="input" type="text" placeholder="C:\\Users\\you\\.ssh\\id_ed25519" value="${esc(ho.ssh_key || '')}" /></div>
      </div>
      <div class="setting-row">
        <div class="row-copy"><strong>SSH 远程命令</strong><small>在远端执行的命令，JSON 通过 stdin 传入，最后一行输出 {"ok": true}</small></div>
        <div class="row-control wide"><input id="setHoCmd" class="input" type="text" placeholder="python3 ~/bin/murmur-ingest.py" value="${esc(ho.ssh_command || '')}" /></div>
      </div>
      <div class="setting-row"><div class="row-copy"><small>${ho.effective && ho.effective.transport !== 'none' ? `当前生效：${esc(ho.effective.transport)}` : '当前未配置生效的 Handoff 通道'}</small></div><div class="row-control"><button class="btn tiny" type="button" data-action="test-export" data-channel="handoff">测试 Handoff</button></div></div>
    </div>

    <div class="setting-row" style="border-top:none;padding-top:4px">
      <div class="row-copy"><small>本地 SQLite 始终保存所有碎碎念，不依赖以上任何通道。</small></div>
      <div class="row-control"><button class="btn primary" type="button" data-action="save-export">保存导出设置</button></div>
    </div>
  </section>`;
}

function renderSettings() {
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
  const backend = asrS.backend || (asrH.backend || 'local');
  const cloudProvider = asrS.cloud_provider || 'openrouter';

  setView(`
    <div class="settings-stack">
      ${!connected ? `<div class="banner ${srv.state === 'starting' || srv.state === 'provisioning' ? '' : 'warn'}">
        <div class="grow"><strong>${srv.state === 'provisioning' ? '正在初始化本地服务…' : '本地服务尚未连接'}</strong><small>${esc(srv.message || '语音识别、词典与导出设置需要本地服务。快捷键与系统设置仍可使用。')}</small></div>
        ${srv.state === 'venv_missing'
          ? `<button class="btn primary" type="button" data-action="provision-server" data-cuda="0">自动初始化（CPU）</button>
             <button class="btn soft" type="button" data-action="provision-server" data-cuda="1">带 CUDA 初始化</button>`
          : (srv.state === 'provisioning' ? '' : '<button class="btn" type="button" data-action="start-server">启动本地服务</button>')}
      </div>` : ''}

      <section class="card settings-card">
        <h3>快捷键</h3>
        <p class="settings-desc">全局生效，在其他应用里也能触发。点击输入框后按下新的组合键（至少包含 Ctrl / Alt / Shift / Win 之一）；按 Esc 放弃修改。</p>
        <div class="form-grid">
          <div class="field"><label for="setHotkey">听写快捷键</label><input id="setHotkey" class="input hotkey-input" readonly value="${esc(cfg.hotkey || '')}" placeholder="点击后按下组合键" /></div>
          <div class="field"><label for="setMurmurHotkey">碎碎念快捷键</label><input id="setMurmurHotkey" class="input hotkey-input" readonly value="${esc(cfg.murmurHotkey || '')}" placeholder="点击后按下组合键" /></div>
        </div>
        <div class="form-grid" style="margin-top:12px">
          <div class="field"><label>触发方式</label>
            <select class="select" data-cfg="hotkeyMode" ${usingHook ? '' : 'disabled'}>
              <option value="hold" ${cfg.hotkeyMode === 'hold' ? 'selected' : ''}>按住说话，松开完成（推荐）</option>
              <option value="toggle" ${cfg.hotkeyMode === 'toggle' ? 'selected' : ''}>按一下开始，再按一下完成</option>
            </select>
            <span class="hint">${usingHook ? '录音中按 Esc 可随时取消。' : '全局键盘钩子未启用，已退回「按一下开始/结束」。'}</span>
          </div>
        </div>
        ${invalid.length ? `<div class="banner warn" style="margin:12px 0 0"><div class="grow">以下快捷键未生效（可能被其他程序占用或格式不支持）：${esc(invalid.join(', '))}</div></div>` : ''}
      </section>

      <section class="card settings-card">
        <h3>语音识别</h3>
        <p class="settings-desc">本地使用 faster-whisper（CTranslate2），支持 Windows CPU 与 NVIDIA CUDA；也可以改用云端 Cohere Transcribe 2。</p>
        <div class="setting-row">
          <div class="row-copy"><strong>识别方式</strong><small>${esc(asrStatusLine(health))}</small></div>
          <div class="row-control">
            <select id="setAsrBackend" class="select" ${connected ? '' : 'disabled'}>
              <option value="local" ${backend === 'local' ? 'selected' : ''}>本地 faster-whisper</option>
              <option value="cloud" ${backend === 'cloud' ? 'selected' : ''}>云端 API（Cohere Transcribe 2）</option>
            </select>
          </div>
        </div>
        <div class="setting-row">
          <div class="row-copy"><strong>云端服务商</strong><small>仅在云端识别时使用</small></div>
          <div class="row-control">
            <select id="setCloudProvider" class="select" ${connected ? '' : 'disabled'}>
              <option value="openrouter" ${cloudProvider === 'openrouter' ? 'selected' : ''}>OpenRouter</option>
              <option value="cohere" ${cloudProvider === 'cohere' ? 'selected' : ''}>Cohere</option>
            </select>
          </div>
        </div>
        <div class="setting-block">
          <div class="setting-title">本地模型状态 ${asrH.loaded ? '<span class="badge-ok">已加载</span>' : '<span class="badge-muted">未加载</span>'}</div>
          <dl class="info-grid">
            <dt>模型</dt><dd><span class="inline-code">${esc(asrH.model || 'small')}</span> · faster-whisper</dd>
            <dt>设备 / 精度</dt><dd>${esc((asrH.device || 'cpu').toUpperCase())} · ${esc(asrH.compute_type || 'int8')}</dd>
            <dt>推理后端</dt><dd>${asrH.device === 'cuda' ? 'NVIDIA CUDA GPU' : 'CPU（自动；检测不到 cuBLAS 时使用 CPU int8）'}</dd>
            <dt>进程内存</dt><dd>${asrH.process_max_rss_mb ? `${Math.round(asrH.process_max_rss_mb)} MB` : '—'}${asrH.last_load_ms ? ` · 加载 ${Math.round(asrH.last_load_ms)} ms` : ''}</dd>
          </dl>
          <p class="hint" style="margin:9px 0 0">更换模型（如 <span class="inline-code">medium</span>、<span class="inline-code">large-v3-turbo</span>）：编辑 <span class="inline-code">server\\.env</span> 的 <span class="inline-code">WHISPER_MODEL</span> 后重启服务。GPU 加速请安装可选依赖 <span class="inline-code">nvidia-cublas-cu12</span> 与 <span class="inline-code">nvidia-cudnn-cu12</span>。</p>
        </div>
        <div class="key-grid" style="margin-top:12px">
          ${keyBox('OpenRouter API Key', 'openrouter_api_key', 'keyOpenrouter', keys.openrouter_api_key_configured, '云端识别（OpenRouter）')}
          ${keyBox('Cohere API Key', 'cohere_api_key', 'keyCohere', keys.cohere_api_key_configured, '云端识别（Cohere 官方）')}
        </div>
        ${!connected ? '<p class="hint" style="margin-top:10px">连接本地服务后可修改识别方式与云端 Key；也可以在 server\\.env 中设置。</p>' : ''}
      </section>

      <section class="card settings-card">
        <h3>文本润色</h3>
        <p class="settings-desc">用任意 OpenAI 兼容的对话接口清理口头禅、同音错字和标点。默认 DeepSeek；没有 Key 时仍可听写，只是直接输出识别原文。</p>
        <div class="setting-row">
          <div class="row-copy"><strong>启用 LLM 润色</strong><small>关闭后不做云端/本地 LLM 润色</small></div>
          <div class="row-control"><label class="checkbox-row"><input type="checkbox" data-cfg="polishEnabled" ${cfg.polishEnabled ? 'checked' : ''} /> 启用</label></div>
        </div>
        <div class="setting-row">
          <div class="row-copy"><strong>润色程度</strong><small>auto 会根据停顿、重复和自纠正自动判断</small></div>
          <div class="row-control"><select class="select" data-cfg="polishMode">
            ${POLISH_MODES.map(([v, label]) => `<option value="${v}" ${cfg.polishMode === v ? 'selected' : ''}>${esc(label)}</option>`).join('')}
          </select></div>
        </div>
        <div class="setting-row">
          <div class="row-copy"><strong>标点风格</strong><small>随性：句尾不加句号；正式：保留完整标点</small></div>
          <div class="row-control"><select class="select" data-cfg="punctuationStyle">
            <option value="casual" ${cfg.punctuationStyle === 'casual' ? 'selected' : ''}>随性 casual</option>
            <option value="formal" ${cfg.punctuationStyle === 'formal' ? 'selected' : ''}>正式 formal</option>
          </select></div>
        </div>
        <div class="key-grid" style="margin-top:12px">
          ${keyBox('润色 API Key', 'polish_api_key', 'keyPolish', keys.polish_api_key_configured, `默认模型 ${keys.polish_model || 'deepseek-flash'}`)}
          ${keyBox('决策模型 Key（Gemini，可选）', 'gemini_api_key', 'keyGemini', keys.gemini_api_key_configured, '帮助判断哪些话值得留作碎碎念')}
        </div>
        <p class="hint" style="margin:10px 0 0">自定义接口地址或模型：在 <span class="inline-code">server\\.env</span> 设置 <span class="inline-code">POLISH_API_URL</span> / <span class="inline-code">POLISH_MODEL</span>。当前地址：<span class="inline-code">${esc(keys.polish_api_url || 'https://api.deepseek.com/v1/chat/completions')}</span></p>
      </section>

      <section class="card settings-card">
        <h3>听写与隐私</h3>
        <p class="settings-desc">所有录音与文本默认只保存在本机；只有启用云端识别或润色时才会发送到对应服务。</p>
        <div class="setting-row">
          <div class="row-copy"><strong>听写语言</strong><small>自动检测适合中英混合；也可以固定为中文或英文</small></div>
          <div class="row-control"><select class="select" data-cfg="language">
            ${LANGUAGES.map(([v, label]) => `<option value="${v}" ${cfg.language === v ? 'selected' : ''}>${esc(label)}</option>`).join('')}
          </select></div>
        </div>
        <div class="setting-row">
          <div class="row-copy"><strong>附带剪贴板文本</strong><small>录音开始时读取一次剪贴板文字，作为专有名词/代码符号的上下文；默认关闭</small></div>
          <div class="row-control"><label class="checkbox-row"><input type="checkbox" data-cfg="attachClipboard" ${cfg.attachClipboard ? 'checked' : ''} /> 启用</label></div>
        </div>
        <div class="setting-row">
          <div class="row-copy"><strong>粘贴后恢复剪贴板</strong><small>粘贴完成后把剪贴板恢复成之前的内容（仅当之前有文字）</small></div>
          <div class="row-control"><label class="checkbox-row"><input type="checkbox" data-cfg="restoreClipboard" ${cfg.restoreClipboard !== false ? 'checked' : ''} /> 启用</label></div>
        </div>
        <div class="setting-row">
          <div class="row-copy"><strong>碎碎念默认标签</strong><small>从浮层保存碎碎念或手动新建时使用</small></div>
          <div class="row-control"><select class="select" data-cfg="murmurTag">
            ${TAGS.map((t) => `<option value="${esc(t)}" ${cfg.murmurTag === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
          </select></div>
        </div>
      </section>

      ${exportSectionHtml(connected)}

      <section class="card settings-card">
        <h3>本地服务</h3>
        <p class="settings-desc">Electron 客户端通过 HTTP / WebSocket 连接 Python 服务（识别、润色、词典、碎碎念）。默认只监听 127.0.0.1:8765。</p>
        <div class="form-grid">
          <div class="field"><label for="setServerUrl">服务地址</label><input id="setServerUrl" class="input" type="text" value="${esc(srv.baseUrl || cfg.serverUrl || 'http://127.0.0.1:8765')}" placeholder="http://127.0.0.1:8765" /></div>
          <div class="field"><label for="setServerDir">server 目录（可选）</label><input id="setServerDir" class="input" type="text" value="${esc(cfg.serverDir || srv.serverDir || '')}" placeholder="留空自动查找" /></div>
        </div>
        <div class="setting-row" style="margin-top:8px">
          <div class="row-copy"><strong>自动启动本地服务</strong><small>客户端启动时若服务未运行，自动拉起 server\\run_server.py</small></div>
          <div class="row-control"><label class="checkbox-row"><input type="checkbox" data-cfg="autoStartServer" ${cfg.autoStartServer ? 'checked' : ''} /> 启用</label></div>
        </div>
        <dl class="info-grid" style="margin-top:10px">
          <dt>当前状态</dt><dd>${esc(srv.state || 'idle')}${srv.message ? ` · ${esc(srv.message)}` : ''}</dd>
          <dt>server 目录</dt><dd>${esc(srv.serverDir || '未找到')}</dd>
          <dt>Python</dt><dd>${esc(srv.pythonPath || '未找到 server\\.venv')}</dd>
          <dt>服务日志</dt><dd>${esc(srv.logFile || '')}</dd>
        </dl>
        <div class="setting-row" style="margin-top:10px;border-top:none;padding-top:4px">
          <div class="row-copy"><small>缺少虚拟环境时：在项目根目录运行 <span class="inline-code">powershell -ExecutionPolicy Bypass -File scripts\\setup.ps1</span></small></div>
          <div class="row-control">
            <button class="btn" type="button" data-action="save-server">保存</button>
            <button class="btn" type="button" data-action="restart-server">重启服务</button>
          </div>
        </div>
        <div class="item-actions" style="margin-top:10px">
          <button class="btn tiny" type="button" data-action="open-logs">打开日志目录</button>
          <button class="btn tiny" type="button" data-action="open-data">打开数据目录</button>
        </div>
      </section>

      <section class="card settings-card">
        <h3>外观与系统</h3>
        <div class="setting-row">
          <div class="row-copy"><strong>主题</strong><small>跟随系统或手动选择</small></div>
          <div class="row-control"><select class="select" data-cfg="theme">
            <option value="system" ${cfg.theme === 'system' ? 'selected' : ''}>跟随系统</option>
            <option value="dark" ${cfg.theme === 'dark' ? 'selected' : ''}>深色</option>
            <option value="light" ${cfg.theme === 'light' ? 'selected' : ''}>浅色</option>
          </select></div>
        </div>
        <div class="setting-row">
          <div class="row-copy"><strong>关闭主窗口时最小化到托盘</strong><small>关闭后仍可用快捷键听写；在托盘菜单里退出</small></div>
          <div class="row-control"><label class="checkbox-row"><input type="checkbox" data-cfg="minimizeToTray" ${cfg.minimizeToTray !== false ? 'checked' : ''} /> 启用</label></div>
        </div>
        <div class="setting-row">
          <div class="row-copy"><strong>登录 Windows 后自动启动</strong><small>以 --hidden 参数在后台启动到托盘</small></div>
          <div class="row-control"><label class="checkbox-row"><input type="checkbox" data-cfg="autoLaunch" ${cfg.autoLaunch ? 'checked' : ''} /> 启用</label></div>
        </div>
        <div class="setting-block">
          <div class="setting-title">关于</div>
          <dl class="info-grid">
            <dt>版本</dt><dd>Murmur for Windows v${esc(info.version || '0.1.0')} · Electron ${esc(info.electron || '')} / Node ${esc(info.node || '')}</dd>
            <dt>数据目录</dt><dd>${esc(info.userData || '')}</dd>
            <dt>日志目录</dt><dd>${esc(info.logsDir || '')}</dd>
            <dt>开源协议</dt><dd>GPL-3.0-or-later · 基于 Joye Huang 的 murmur（macOS），Windows 移植版</dd>
          </dl>
          <div class="item-actions">
            <button class="btn tiny" type="button" data-action="open-upstream">打开上游仓库</button>
            <button class="btn tiny ghost" type="button" data-action="open-logs">打开日志</button>
          </div>
        </div>
      </section>
    </div>
  `);
  wireSettings();
}

function wireSettings() {
  const bindHotkeyInput = (selector, cfgKey) => {
    const input = $(selector);
    if (!input) return;
    input.addEventListener('keydown', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        input.blur();
        return;
      }
      if (['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) return;
      const mods = [];
      if (event.ctrlKey) mods.push('Ctrl');
      if (event.altKey) mods.push('Alt');
      if (event.shiftKey) mods.push('Shift');
      if (event.metaKey) mods.push('Meta');
      const key = accelKeyFromEvent(event);
      if (!key) {
        toast('不支持这个按键，请换一个组合', 'error');
        return;
      }
      if (!mods.length) {
        toast('请至少同时按住 Ctrl / Alt / Shift / Win 之一', 'error');
        return;
      }
      const accel = [...mods, key].join('+');
      const cfg = await updateCfg({ [cfgKey]: accel });
      const status = await M.dictation.hotkeyStatus();
      state.hotkey = { ...(state.hotkey || {}), ...(status || {}) };
      if (state.view === 'settings') renderSettings();
      const invalid = (state.hotkey && state.hotkey.invalid) || [];
      if (invalid.length) toast('快捷键未生效，可能被其他程序占用，请换一个组合', 'error', 4000);
      else toast(`快捷键已更新：${cfg[cfgKey]}`, 'ok');
    });
  };
  bindHotkeyInput('#setHotkey', 'hotkey');
  bindHotkeyInput('#setMurmurHotkey', 'murmurHotkey');

  const asrBackend = $('#setAsrBackend');
  const asrProvider = $('#setCloudProvider');
  const applyAsr = async () => {
    const body = { backend: asrBackend.value, cloud_provider: asrProvider.value };
    const resp = await apiReq('POST', '/v1/settings/asr', { body });
    if (!resp.ok) {
      toast(resp.error || '识别设置更新失败', 'error', 4200);
    } else {
      state.settings.asr = resp.data;
      toast(body.backend === 'cloud' ? `已切换到云端识别（${body.cloud_provider}）` : '已切换到本地 faster-whisper', 'ok');
      refreshHealth();
    }
    renderSettings();
  };
  if (asrBackend) asrBackend.addEventListener('change', applyAsr);
  if (asrProvider) asrProvider.addEventListener('change', applyAsr);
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

async function loadSettingsData() {
  state.settings.loading = true;
  if (state.view === 'settings') renderSettings();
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
  if (state.view === 'settings') renderSettings();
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
  const mdEnabled = $('#setMdEnabled');
  const body = {
    markdown: {
      enabled: !!(mdEnabled && mdEnabled.checked),
      directory: ($('#setMdDir')?.value || '').trim(),
      file_mode: $('#setMdMode')?.value || 'daily',
    },
    webhook: {
      enabled: !!($('#setWhEnabled')?.checked),
      url: ($('#setWhUrl')?.value || '').trim(),
      auto_send: true,
    },
    handoff: {
      transport: $('#setHoTransport')?.value || 'local_cli',
      local_command: ($('#setHoLocalCmd')?.value || '').trim(),
      ssh_host: ($('#setHoHost')?.value || '').trim(),
      ssh_key: ($('#setHoKey')?.value || '').trim(),
      ssh_command: ($('#setHoCmd')?.value || '').trim(),
    },
  };
  const token = ($('#setWhToken')?.value || '').trim();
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

// ---------------------------------------------------------------------------------------------
// event handlers (delegated)

async function onViewClick(event) {
  const btn = event.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  try {
    if (action === 'start-dictation') {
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
      switchView(btn.dataset.view || 'home');
    } else if (action === 'copy-text') {
      await copyText(btn.dataset.text || '');
    } else if (action === 'save-murmur-from-history') {
      const resp = await apiReq('POST', '/v1/murmurs', {
        body: { text: btn.dataset.text || '', tag: (state.cfg && state.cfg.murmurTag) || '想法', active_app: 'Murmur' },
      });
      if (resp.ok) {
        toast('已存为碎碎念', 'ok');
        refreshHealth();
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
      } else {
        toast(resp.error || '反馈失败', 'error');
      }
    } else if (action === 'refresh-history') {
      await loadHistory({ full: true });
    } else if (action === 'new-murmur') {
      const text = await openPrompt({ title: '新建碎碎念', placeholder: '写点什么…', submitLabel: '保存' });
      if (!text) return;
      const tag = (state.cfg && state.cfg.murmurTag) || '想法';
      const resp = await apiReq('POST', '/v1/murmurs', { body: { text, tag, active_app: 'Murmur' } });
      if (resp.ok) {
        toast(`已保存到「${tag}」`, 'ok');
        await loadMurmurs({ full: true });
        refreshHealth();
      } else toast(resp.error || '保存失败', 'error');
    } else if (action === 'edit-murmur') {
      const id = btn.dataset.id;
      const edited = await openPrompt({ title: '编辑碎碎念', value: btn.dataset.text || '', submitLabel: '保存' });
      if (!edited) return;
      const resp = await apiReq('PATCH', `/v1/murmurs/${encodeURIComponent(id)}`, { body: { text: edited } });
      if (resp.ok) {
        toast('已更新', 'ok');
        await loadMurmurs();
      } else toast(resp.error || '更新失败', 'error');
    } else if (action === 'delete-murmur') {
      const id = btn.dataset.id;
      const ok = await openConfirm({ title: '删除这条碎碎念？', message: '删除后不会出现在列表和导出中。', confirmLabel: '删除', danger: true });
      if (!ok) return;
      const resp = await apiReq('DELETE', `/v1/murmurs/${encodeURIComponent(id)}`);
      if (resp.ok) {
        toast('已删除', 'ok');
        await loadMurmurs();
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
        else toast('已发送给 Agent', 'ok');
      } else {
        toast(resp.error || '发送失败（检查设置里的 Webhook / Handoff 配置）', 'error', 5000);
      }
    } else if (action === 'filter-tag') {
      state.murmurs.tag = btn.dataset.tag || '';
      await loadMurmurs({ full: true });
    } else if (action === 'lex-tab') {
      state.lexicon.tab = btn.dataset.tab || 'active';
      renderLexicon();
    } else if (action === 'lex-add') {
      const wrong = ($('#lexWrong')?.value || '').trim();
      const right = ($('#lexRight')?.value || '').trim();
      if (!right) {
        toast('请填写正确写法', 'error');
        $('#lexRight')?.focus();
        return;
      }
      const resp = await apiReq('POST', '/v1/lexicon/adaptive/add', { body: wrong ? { wrong, right } : { right } });
      if (resp.ok) {
        toast('已添加到词典', 'ok');
        await loadLexicon();
        refreshHealth();
      } else toast(resp.error || '添加失败', 'error');
    } else if (action === 'lex-status') {
      const id = btn.dataset.id;
      const status = btn.dataset.status;
      const resp = await apiReq('POST', `/v1/lexicon/adaptive/${encodeURIComponent(id)}/status`, { body: { status } });
      if (resp.ok) {
        toast(status === 'active' ? '已启用' : '已停用', 'ok');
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

async function onViewChange(event) {
  const t = event.target;
  if (!t || !t.dataset || !t.dataset.cfg) return;
  const key = t.dataset.cfg;
  const value = t.type === 'checkbox' ? t.checked : t.value;
  try {
    await updateCfg({ [key]: value });
    if (key === 'theme') applyTheme();
    if (state.view === 'settings') renderSettings();
  } catch (err) {
    toast((err && err.message) || '保存设置失败', 'error');
  }
}

const debouncedHistorySearch = debounce(() => { if (state.view === 'history') loadHistory({ full: false }); }, 320);
const debouncedMurmurSearch = debounce(() => { if (state.view === 'murmurs') loadMurmurs({ full: false }); }, 320);

function onViewInput(event) {
  const t = event.target;
  if (!t) return;
  if (t.id === 'historySearch') {
    state.history.q = t.value;
    debouncedHistorySearch();
  } else if (t.id === 'murmurSearch') {
    state.murmurs.q = t.value;
    debouncedMurmurSearch();
  }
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
    if (state.view === 'home') loadHome();
    else if (state.view === 'history') loadHistory();
    else if (state.view === 'murmurs') loadMurmurs();
    else if (state.view === 'lexicon') loadLexicon();
  } else if (evt.type === 'error') {
    state.dict = { phase: 'idle', mode: null };
    toast(evt.error || '识别失败', 'error', 4800);
  } else if (evt.type === 'cancelled') {
    state.dict = { phase: 'idle', mode: null };
  }
  updateChrome();
  if (state.view === 'home') {
    const busy = state.dict.phase !== 'idle';
    const label = { starting: '准备中…', recording: '录音中…', processing: '识别中…', finishing: '处理中…' }[state.dict.phase] || '开始听写';
    const primary = $('[data-action="start-dictation"]');
    if (primary) {
      primary.disabled = busy;
      if (primary.classList.contains('btn')) primary.textContent = label;
    }
    const orb = $('.mic-orb');
    if (orb) {
      orb.classList.toggle('recording', busy);
      orb.disabled = busy;
      const span = orb.querySelector('span');
      if (span) span.textContent = busy ? label : '点一下开始';
    }
    const murmurBtn = $('[data-action="start-murmur"]');
    if (murmurBtn) murmurBtn.disabled = busy;
  }
}

// ---------------------------------------------------------------------------------------------
// init

function bindGlobalEvents() {
  $$('#nav button').forEach((btn) => btn.addEventListener('click', () => switchView(btn.dataset.view)));
  $('#serverPill').addEventListener('click', () => switchView('settings'));
  $('#quickRecord').addEventListener('click', async () => {
    const res = await M.dictation.start('dictation');
    if (!res.ok) toast(res.error || '无法开始听写', 'error');
  });
  const view = $('#view');
  view.addEventListener('click', onViewClick);
  view.addEventListener('change', onViewChange);
  view.addEventListener('input', onViewInput);
}

async function init() {
  state.cfg = await M.getConfig();
  state.info = await M.app.info();
  state.server = await M.server.status();
  try { state.hotkey = await M.dictation.hotkeyStatus(); } catch { state.hotkey = null; }
  bindGlobalEvents();
  applyTheme();

  M.onConfig((cfg) => {
    state.cfg = cfg;
    applyTheme();
    updateChrome();
    if (state.view === 'settings') renderSettings();
    else if (state.view === 'home') renderHome();
  });

  M.server.onStatus((status) => {
    const was = state.server && state.server.state;
    state.server = status;
    if (status.state === 'connected') {
      if (was !== 'connected') {
        refreshHealth();
        if (state.view === 'settings') loadSettingsData();
        if (state.view === 'home') loadHome();
      }
    } else if (status.state === 'error' || status.state === 'venv_missing' || status.state === 'missing') {
      state.health = null;
    }
    updateChrome();
    if (state.view === 'home') renderHome();
    if (state.view === 'settings') renderSettings();
  });

  M.dictation.onEvent(handleDictEvent);
  if (M.dictation.onHotkeyStatus) {
    M.dictation.onHotkeyStatus((s) => {
      state.hotkey = { ...(state.hotkey || {}), ...(s || {}) };
      if (state.view === 'settings') renderSettings();
    });
  }

  M.onRefresh(() => {
    if (state.view === 'home') loadHome();
    else if (state.view === 'history') loadHistory();
    else if (state.view === 'murmurs') loadMurmurs();
    else if (state.view === 'lexicon') loadLexicon();
  });

  M.agent.onAsks((items) => {
    state.asks = items || [];
    if (state.view === 'home') renderHome();
  });

  M.app.navigate((view) => switchView(view));

  switchView('home');
  updateChrome();
  try { state.asks = (await M.agent.getAsks()) || []; } catch { state.asks = []; }
  if (state.view === 'home') renderHome();

  // health polling keeps model-load state and counters fresh
  setInterval(() => {
    if (serverConnected()) refreshHealth();
  }, 5000);
}

init().catch((err) => {
  console.error(err);
  const view = $('#view');
  if (view) {
    view.innerHTML = `<div class="banner error"><div class="grow"><strong>界面初始化失败</strong><small>${esc((err && err.message) || String(err))}</small></div></div>`;
  }
});
