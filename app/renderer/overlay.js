'use strict';

// Recording overlay: captures the microphone, streams 16 kHz PCM to /v1/live for text while speaking,
// then uploads the exact same PCM as a WAV to /v1/audio/transcriptions and reports the final text to main.
// UI follows the macOS MiniRecorderView capsule: record button, matrix/ASCII wave, murmur toggle,
// mode button and an expanding live-transcript section.

const api = window.murmurOverlay;
const $ = (id) => document.getElementById(id);
const el = {
  stage: $('stage'),
  pill: $('pill'),
  transcript: $('transcript'),
  preview: $('preview'),
  recordBtn: $('recordBtn'),
  statusText: $('statusText'),
  duration: $('duration'),
  wave: $('wave'),
  murmurBtn: $('murmurBtn'),
  modeBtn: $('modeBtn'),
  modePop: $('modePop'),
  srHint: $('srHint'),
};

const TARGET_RATE = 16000;
const CHECK_SVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7"/></svg>';

const S = {
  session: 0,
  phase: 'idle', // idle | starting | recording | processing | done
  mode: 'dictation', // dictation | murmur | ask
  askId: null,
  armed: false,
  target: {},
  cfg: {},
  opts: null,
  sessionId: null,
  stream: null,
  audioCtx: null,
  source: null,
  worklet: null,
  sink: null,
  carry: new Float32Array(0),
  pos: 0,
  chunks: [],
  totalSamples: 0,
  pending: [],
  pendingSamples: 0,
  liveText: '',
  liveClosed: false,
  timerId: null,
  startedAt: 0,
  rms: 0,
  waveLevel: 0,
  waveRaf: null,
  pendingStop: null,
  finishing: false,
  lastSizeKey: '',
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function escHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// --- layout ---------------------------------------------------------------------------------

function targetSize() {
  const expanded = el.stage.dataset.expanded === 'true';
  const popOpen = !el.modePop.classList.contains('hidden');
  const width = (expanded ? 312 : 256) + 32;
  let height = (expanded ? 101 : 44) + 8 + 20;
  if (popOpen) height += el.modePop.offsetHeight + 6;
  return { width, height };
}

function syncSize() {
  const size = targetSize();
  const key = `${size.width}x${size.height}`;
  if (key === S.lastSizeKey) return;
  S.lastSizeKey = key;
  try { api.resize(size); } catch { /* ignore */ }
}

// --- capsule UI helpers ---------------------------------------------------------------------

const STATUS_LABELS = {
  idle: '开始录音',
  starting: '取消录音',
  recording: '停止录音',
  processing: '取消转写',
  done: '录音已结束',
};

function updateRecordButton() {
  const phase = S.phase;
  const label = STATUS_LABELS[phase] || '开始录音';
  el.recordBtn.setAttribute('aria-label', label);
  el.recordBtn.title = label;
}

function updateMurmurButton() {
  const phase = S.phase;
  const armed = S.armed;
  el.murmurBtn.classList.toggle('armed', armed);
  el.murmurBtn.disabled = !(phase === 'starting' || phase === 'recording');
  el.murmurBtn.setAttribute('aria-label', armed ? '已标记为碎碎念' : '存为碎碎念');
  el.murmurBtn.title = armed
    ? '这一条会存进碎碎念，不粘贴（再点一下恢复平常粘贴）'
    : '点按：这一条存进碎碎念，不粘贴';
}

function setStatusText(text) {
  el.statusText.textContent = text || '';
  el.statusText.classList.toggle('show', !!text);
  if (text) el.srHint.textContent = text;
}

function setPreview(text) {
  el.preview.textContent = text || '';
}

function setExpanded(expanded) {
  const next = expanded ? 'true' : 'false';
  if (el.stage.dataset.expanded === next) return;
  el.stage.dataset.expanded = next;
  syncSize();
}

function setCardState(state) {
  el.stage.dataset.state = state;
  const recording = state === 'recording' || state === 'starting';
  if (recording) {
    requestAnimationFrame(resizeWaveCanvas);
    startWaveLoop();
  } else {
    stopWaveLoop();
  }
  if (!(state === 'processing' || state === 'done' || state === 'error')) setStatusText('');
  updateRecordButton();
  updateMurmurButton();
  syncSize();
}

function configureUi() {
  el.stage.dataset.mode = S.mode;
  el.modeBtn.style.display = S.mode === 'ask' ? 'none' : '';
  updateMurmurButton();
  updateRecordButton();
  updateModeButton();
}

function hintForMode() {
  const hold = S.cfg.hotkeyMode === 'hold';
  if (S.mode === 'murmur') return hold ? '松开保存碎碎念 · Esc 取消' : '再按一次保存碎碎念 · Esc 取消';
  if (S.mode === 'ask') return hold ? '松开提交回答 · Esc 取消' : '再按一次提交回答 · Esc 取消';
  return hold ? '松开完成 · Esc 取消' : '再按一次完成 · Esc 取消';
}

function updateModeButton() {
  const label = S.cfg.modeName || '默认模式';
  el.modeBtn.title = `模式：${label}`;
  el.modeBtn.setAttribute('aria-label', `模式：${label}`);
}

function renderModePop() {
  const modes = Array.isArray(S.cfg.modes) ? S.cfg.modes : [];
  const current = S.cfg.modeId || '';
  el.modePop.innerHTML = `<div class="pop-title">选择模式</div>${modes.length ? modes.map((m) =>
    `<button type="button" role="menuitemradio" aria-checked="${m.id === current}" data-mode-id="${escHtml(m.id)}" class="${m.id === current ? 'selected' : ''}">
      <span class="mode-emoji">${escHtml(m.icon || '🎤')}</span><span>${escHtml(m.name || '模式')}</span><span class="check">${CHECK_SVG}</span>
    </button>`).join('') : '<div class="pop-empty">无可用模式</div>'}`;
}

function openModePop() {
  renderModePop();
  el.modePop.classList.remove('hidden');
  el.modeBtn.classList.add('active');
  syncSize();
}

function closeModePop() {
  if (el.modePop.classList.contains('hidden')) return;
  el.modePop.classList.add('hidden');
  el.modeBtn.classList.remove('active');
  syncSize();
}

async function selectMode(id) {
  const modes = Array.isArray(S.cfg.modes) ? S.cfg.modes : [];
  const m = modes.find((x) => String(x.id) === String(id));
  if (!m) return;
  S.cfg.modeId = m.id;
  S.cfg.modeName = m.name;
  S.cfg.language = m.language || 'auto';
  S.cfg.polishEnabled = m.polishEnabled !== false;
  S.cfg.polishMode = m.polishMode || 'auto';
  S.cfg.punctuationStyle = m.punctuationStyle || 'casual';
  S.cfg.outputMode = m.outputMode === 'murmur' ? 'murmur' : 'paste';
  if (S.mode === 'dictation') {
    S.armed = S.cfg.outputMode === 'murmur';
    el.stage.dataset.armed = S.armed ? 'true' : 'false';
  }
  updateModeButton();
  updateMurmurButton();
  closeModePop();
  try { if (api.setConfig) await api.setConfig({ activeModeId: m.id }); } catch { /* ignore */ }
}

// --- matrix / ASCII wave --------------------------------------------------------------------

const RAMP = ' .,:;+=*#%@';

function resizeWaveCanvas() {
  const rect = el.wave.getBoundingClientRect();
  if (rect.width < 2) return;
  const dpr = window.devicePixelRatio || 1;
  el.wave.width = Math.max(2, Math.floor(rect.width * dpr));
  el.wave.height = Math.max(2, Math.floor(rect.height * dpr));
}

function drawWave(ts) {
  const rect = el.wave.getBoundingClientRect();
  if (rect.width < 2) return;
  const dpr = window.devicePixelRatio || 1;
  if (el.wave.width !== Math.floor(rect.width * dpr) || el.wave.height !== Math.floor(rect.height * dpr)) {
    resizeWaveCanvas();
  }
  const ctx = el.wave.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const W = rect.width;
  const H = rect.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const t = ts * 0.001;
  const cols = Math.max(16, Math.floor(W / 5.8));
  const rows = 4;
  const mid = H / 2;
  const energy = Math.min(1, Math.max(0, S.waveLevel));

  if (energy < 0.035) {
    // Quiet ambient: sparse drifting dots, like the resting matrix wave.
    const dots = Math.max(10, Math.floor(W / 9));
    ctx.font = '9px "SF Mono", "Cascadia Code", Consolas, monospace';
    for (let i = 0; i < dots; i += 1) {
      const nx = (i + 0.5) / dots;
      const edge = Math.max(0, Math.min(1, nx / 0.08, (1 - nx) / 0.08));
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.8 + i * 0.7);
      ctx.globalAlpha = (0.10 + 0.14 * pulse) * edge;
      ctx.fillText('·', nx * W, mid + Math.sin(t * 1.2 + i * 0.45) * 0.8);
    }
    ctx.globalAlpha = 1;
    return;
  }

  for (let c = 0; c < cols; c += 1) {
    const nx = cols <= 1 ? 0.5 : c / (cols - 1);
    const edge = Math.max(0, Math.min(1, nx / 0.07, (1 - nx) / 0.07));
    if (edge <= 0) continue;
    const env = Math.exp(-Math.pow((nx - 0.5) / 0.42, 2));
    const ripple = 0.58 + 0.42 * Math.sin(t * 5.2 + nx * 11);
    const amp = energy * env * ripple * edge;
    if (amp < 0.045) continue;
    for (let r = 0; r < rows; r += 1) {
      const dy = (r - (rows - 1) / 2) * 7.1;
      const dist = Math.abs(r - (rows - 1) / 2) / 2;
      const shape = (1 - dist) * 0.68 + 0.32;
      const v = amp * shape * (1 + 0.32 * Math.sin(t * 7.5 + c * 0.9 + r * 1.7));
      if (v < 0.055) continue;
      const idx = Math.max(1, Math.min(RAMP.length - 1, Math.round(v * (RAMP.length - 1) * 1.8)));
      ctx.globalAlpha = Math.min(1, 0.36 + v * 1.15) * edge;
      ctx.font = `${v > 0.5 ? 12 : 11}px "SF Mono", "Cascadia Code", Consolas, monospace`;
      ctx.fillText(RAMP[idx], (c + 0.5) * (W / cols), mid + dy);
    }
  }
  ctx.globalAlpha = 1;
}

function startWaveLoop() {
  if (S.waveRaf) return;
  const tick = (ts) => {
    if (S.phase !== 'recording' && S.phase !== 'starting') {
      S.waveRaf = null;
      return;
    }
    const target = S.phase === 'starting' ? 0 : S.rms;
    S.waveLevel = S.waveLevel * 0.86 + target * 0.14;
    S.rms *= 0.9;
    drawWave(ts);
    S.waveRaf = requestAnimationFrame(tick);
  };
  S.waveRaf = requestAnimationFrame(tick);
}

function stopWaveLoop() {
  if (S.waveRaf) {
    cancelAnimationFrame(S.waveRaf);
    S.waveRaf = null;
  }
}

// --- audio cleanup --------------------------------------------------------------------------

function cleanupAudio() {
  if (S.timerId) { clearInterval(S.timerId); S.timerId = null; }
  if (S.worklet) {
    try { S.worklet.port.onmessage = null; } catch { /* ignore */ }
    try { S.worklet.disconnect(); } catch { /* ignore */ }
  }
  if (S.source) { try { S.source.disconnect(); } catch { /* ignore */ } }
  if (S.sink) { try { S.sink.disconnect(); } catch { /* ignore */ } }
  if (S.stream) {
    try { S.stream.getTracks().forEach((track) => track.stop()); } catch { /* ignore */ }
  }
  if (S.audioCtx) {
    try { S.audioCtx.close(); } catch { /* ignore */ }
  }
  S.worklet = null;
  S.source = null;
  S.sink = null;
  S.stream = null;
  S.audioCtx = null;
}

function closeLiveSafely() {
  S.liveClosed = true;
  S.sessionId = null;
  try { api.liveClose(); } catch { /* ignore */ }
}

// --- live PCM -------------------------------------------------------------------------------

function pushLive(chunk) {
  if (!S.sessionId || S.liveClosed) return;
  S.pending.push(chunk);
  S.pendingSamples += chunk.length;
  if (S.pendingSamples >= 800) flushLive(); // ~50 ms batches
}

function flushLive() {
  if (!S.pending.length) return;
  const total = S.pendingSamples;
  const merged = new Int16Array(total);
  let offset = 0;
  for (const chunk of S.pending) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  S.pending = [];
  S.pendingSamples = 0;
  if (!S.liveClosed && S.sessionId) {
    try { api.liveSend(merged.buffer); } catch { /* ignore */ }
  }
}

function handleFloatBlock(block) {
  if (S.phase !== 'recording' || !S.audioCtx) return;
  const samples = block instanceof Float32Array ? block : new Float32Array(block);

  // Level for the waveform (sampled, cheap).
  let sum = 0;
  let count = 0;
  for (let i = 0; i < samples.length; i += 8) {
    sum += samples[i] * samples[i];
    count += 1;
  }
  const rms = Math.sqrt(sum / Math.max(1, count));
  S.rms = Math.min(1, Math.max(0.03, Math.pow(rms * 6.5, 0.75)));

  // Linear-interpolation resampler with carry: 48k/44.1k -> 16k mono int16.
  const ratio = S.audioCtx.sampleRate / TARGET_RATE;
  const carry = S.carry;
  const merged = new Float32Array(carry.length + samples.length);
  merged.set(carry);
  merged.set(samples, carry.length);
  let pos = S.pos;
  const maxOut = Math.ceil((merged.length - pos) / ratio) + 2;
  const out = new Int16Array(maxOut);
  let n = 0;
  while (pos + 1 < merged.length) {
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const value = merged[idx] * (1 - frac) + merged[idx + 1] * frac;
    let s = Math.round(value * 32767);
    if (s > 32767) s = 32767;
    else if (s < -32768) s = -32768;
    out[n] = s;
    n += 1;
    pos += ratio;
  }
  const consumed = Math.floor(pos);
  S.carry = merged.slice(consumed);
  S.pos = pos - consumed;

  if (n > 0) {
    const chunk = out.slice(0, n);
    S.chunks.push(chunk);
    S.totalSamples += n;
    pushLive(chunk);
  }
}

function updateTimer() {
  if (S.phase !== 'recording') return;
  const elapsed = Math.max(0, (performance.now() - S.startedAt) / 1000);
  // Matches the macOS capsule: the elapsed time appears only after 30 seconds.
  if (elapsed >= 30) {
    const m = Math.floor(elapsed / 60);
    const s = Math.floor(elapsed % 60);
    el.duration.textContent = `${m}:${String(s).padStart(2, '0')}`;
    el.duration.classList.add('show');
  } else {
    el.duration.classList.remove('show');
  }
  if (elapsed >= 300) stopAndSubmit(); // hard cap: 5 minutes
}

// --- session lifecycle ----------------------------------------------------------------------

function playCue(kind) {
  const sound = kind === 'start' ? (S.cfg.startSound || 'none') : (S.cfg.stopSound || 'none');
  if (!sound || sound === 'none') return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const volume = Math.max(0, Math.min(100, Number(S.cfg.soundVolume == null ? 60 : S.cfg.soundVolume))) / 100;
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
      const startAt = now + index * 0.085;
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(peak, startAt + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + 0.19);
    });
    setTimeout(() => { try { ctx.close(); } catch { /* ignore */ } }, 650);
  } catch { /* sound is optional */ }
}

async function openMicrophone() {
  const cfg = S.cfg || {};
  const base = {
    channelCount: 1,
    echoCancellation: cfg.echoCancellation !== false,
    noiseSuppression: cfg.noiseSuppression !== false,
    autoGainControl: cfg.autoGainControl !== false,
  };
  const tryOne = (deviceId) => navigator.mediaDevices.getUserMedia({
    audio: deviceId ? { ...base, deviceId: { exact: deviceId } } : base,
    video: false,
  });
  if (cfg.audioInputMode === 'priority' && Array.isArray(cfg.audioPriority) && cfg.audioPriority.length) {
    for (const device of cfg.audioPriority) {
      if (!device || !device.id) continue;
      try { return await tryOne(device.id); } catch { /* try the next microphone */ }
    }
  } else if (cfg.audioInputDeviceId) {
    try { return await tryOne(cfg.audioInputDeviceId); } catch { /* fall back to system default */ }
  }
  return tryOne('');
}

function micError(err) {
  const name = err && err.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return '无法访问麦克风：请在 Windows「设置 → 隐私和安全性 → 麦克风」中允许桌面应用使用麦克风。';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return '没有找到可用的麦克风设备。';
  if (name === 'NotReadableError' || name === 'AbortError') return '麦克风无法打开，可能正被其他应用占用。';
  return `无法打开麦克风：${(err && err.message) || err}`;
}

async function begin(opts) {
  if (S.phase !== 'idle' && S.phase !== 'done') return;
  cleanupAudio();
  closeModePop();
  S.session += 1;
  const sid = S.session;
  S.phase = 'starting';
  S.mode = opts.mode || 'dictation';
  S.askId = opts.askId || null;
  S.target = opts.target || {};
  S.cfg = opts.config || {};
  S.opts = opts;
  S.sessionId = null;
  S.chunks = [];
  S.totalSamples = 0;
  S.pending = [];
  S.pendingSamples = 0;
  S.carry = new Float32Array(0);
  S.pos = 0;
  S.liveText = '';
  S.liveClosed = false;
  S.timerId = null;
  S.rms = 0;
  S.waveLevel = 0;
  S.startedAt = 0;
  S.pendingStop = null;
  S.finishing = false;
  S.armed = S.mode === 'murmur' || (S.mode === 'dictation' && S.cfg.outputMode === 'murmur');
  el.stage.dataset.armed = S.armed ? 'true' : 'false';
  el.duration.textContent = '';
  el.duration.classList.remove('show');
  setPreview('');
  setStatusText('');
  setExpanded(false);
  configureUi();
  setCardState('starting');
  el.srHint.textContent = '正在打开麦克风…';

  let liveRes = null;
  try {
    liveRes = await api.liveOpen({ language: S.cfg.language || 'auto' });
  } catch { /* live preview is optional */ }
  if (S.session !== sid) return;
  S.sessionId = liveRes && liveRes.sessionId ? liveRes.sessionId : null;

  let stream;
  try {
    stream = await openMicrophone();
  } catch (err) {
    if (S.session !== sid) return;
    failStart(micError(err));
    return;
  }
  if (S.session !== sid) {
    stream.getTracks().forEach((track) => track.stop());
    return;
  }
  S.stream = stream;

  let audioCtx;
  try {
    audioCtx = new AudioContext({ latencyHint: 'interactive' });
    await audioCtx.resume();
    const workletUrl = new URL('./pcm-worklet.js', window.location.href).href;
    await audioCtx.audioWorklet.addModule(workletUrl);
    const source = audioCtx.createMediaStreamSource(stream);
    const worklet = new AudioWorkletNode(audioCtx, 'pcm-capture', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 1,
      channelCountMode: 'explicit',
    });
    const sink = audioCtx.createGain();
    sink.gain.value = 0;
    worklet.port.onmessage = (event) => {
      if (S.session === sid) handleFloatBlock(event.data);
    };
    source.connect(worklet);
    worklet.connect(sink);
    sink.connect(audioCtx.destination);
    S.audioCtx = audioCtx;
    S.source = source;
    S.worklet = worklet;
    S.sink = sink;
  } catch (err) {
    try { if (audioCtx) await audioCtx.close(); } catch { /* ignore */ }
    if (S.session !== sid) return;
    cleanupAudio();
    failStart(`音频初始化失败：${(err && err.message) || err}`);
    return;
  }
  if (S.session !== sid) return;

  S.phase = 'recording';
  S.startedAt = performance.now();
  S.timerId = setInterval(updateTimer, 200);
  setPreview('');
  setExpanded(false);
  setCardState('recording');
  playCue('start');
  el.srHint.textContent = hintForMode();
  try { api.status({ phase: 'recording', mode: S.mode }); } catch { /* ignore */ }

  if (S.pendingStop) {
    const pending = S.pendingStop;
    S.pendingStop = null;
    if (pending.action === 'cancel') cancelLocal();
    else stopAndSubmit();
  }
}

function failStart(message) {
  cleanupAudio();
  stopWaveLoop();
  closeLiveSafely();
  S.phase = 'done';
  S.finishing = true;
  setStatusText('');
  setPreview(message);
  setExpanded(true);
  setCardState('error');
  el.srHint.textContent = message;
  try { api.status({ phase: 'error', error: message }); } catch { /* ignore */ }
  try { api.done({ ok: false, cancelled: false, error: message, reason: 'microphone' }); } catch { /* ignore */ }
}

function cancelLocal() {
  if (S.phase === 'idle' || S.phase === 'done') return;
  S.session += 1; // invalidate pending async work
  cleanupAudio();
  stopWaveLoop();
  closeLiveSafely();
  closeModePop();
  S.phase = 'idle';
  S.finishing = true;
  setExpanded(false);
  setPreview('');
  try { api.done({ cancelled: true }); } catch { /* ignore */ }
}

function buildWav() {
  const dataSize = S.totalSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i += 1) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, TARGET_RATE, true);
  view.setUint32(28, TARGET_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  const out = new Uint8Array(buffer, 44);
  let offset = 0;
  for (const chunk of S.chunks) {
    out.set(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength), offset);
    offset += chunk.byteLength;
  }
  return buffer;
}

async function stopAndSubmit() {
  if (S.finishing) return;
  if (S.phase === 'starting') {
    S.pendingStop = { action: 'submit' };
    return;
  }
  if (S.phase !== 'recording') return;

  S.finishing = true;
  S.phase = 'processing';
  const sid = S.session;
  playCue('stop');
  cleanupAudio();
  stopWaveLoop();
  closeModePop();
  flushLive();
  const effectiveMurmur = S.mode !== 'ask' && S.armed;
  setExpanded(false);
  setPreview('');
  setStatusText('正在转写…');
  setCardState('processing');
  try { api.status({ phase: 'processing', mode: S.mode, murmur: effectiveMurmur }); } catch { /* ignore */ }

  if (S.totalSamples < 1600) {
    await sleep(60);
    closeLiveSafely();
    failDone('录音太短，没听清，请再试一次。', 'too_short');
    return;
  }

  // Give the server's WebSocket handler a moment to consume the last PCM batch before the
  // HTTP upload arrives; if the pieces don't line up, the server re-recognises the whole file anyway.
  await sleep(110);
  if (S.session !== sid) return;

  const wav = buildWav();
  const cfg = S.cfg || {};
  const target = S.target || {};
  const fields = {
    language: cfg.language || 'auto',
    polish: cfg.polishEnabled !== false ? 'true' : 'false',
    polish_mode: cfg.polishEnabled !== false ? (cfg.polishMode || 'auto') : undefined,
    punctuation_style: cfg.punctuationStyle || 'casual',
    focused_app_name: target.appName || '',
    active_app: target.appName || undefined,
    window_title: target.title || undefined,
    mode: effectiveMurmur ? 'murmur' : 'dictation',
    capture_mode: effectiveMurmur ? 'murmur' : 'dictation',
    tag: effectiveMurmur ? (cfg.murmurTag || '想法') : undefined,
    sync_murmur: effectiveMurmur ? 'true' : (S.mode === 'ask' ? 'false' : 'true'),
    wait_murmur_gate: effectiveMurmur ? 'true' : 'false',
    clipboard: cfg.attachClipboard ? (S.opts.clipboardText || undefined) : undefined,
    store: 'true',
    device: 'windows',
  };

  let result;
  try {
    result = await api.transcribe({ wav, fields, liveSession: S.sessionId || undefined });
  } catch (err) {
    result = { ok: false, error: (err && err.message) || String(err) };
  }
  closeLiveSafely();
  if (S.session !== sid) return;

  if (!result || !result.ok) {
    failDone((result && result.error) || '识别失败，请检查本地服务是否在运行。', 'request');
    return;
  }
  const data = result.data || {};
  if (data.skipped || !data.text) {
    failDone('没有识别到语音，请再试一次。', data.reason || 'empty');
    return;
  }

  const hook = data.hook || null;
  let route = 'paste';
  if (S.mode === 'ask') route = 'answer';
  else if (effectiveMurmur) route = 'murmur';
  else if (hook && hook.route === 'murmur') route = 'murmur';
  else if (hook && hook.route === 'none') route = 'none';

  S.phase = 'done';
  if (route === 'paste') {
    setStatusText('正在粘贴…');
    setCardState('processing');
  } else if (route === 'murmur') {
    setStatusText('已存入碎碎念');
    setCardState('done');
  } else if (route === 'answer') {
    setStatusText('正在提交回答…');
    setCardState('processing');
  } else {
    setStatusText('已交给脚本处理');
    setCardState('done');
  }
  el.srHint.textContent = route === 'murmur' ? '已存入碎碎念' : (route === 'answer' ? '正在提交回答' : '识别完成');
  try { api.done({ ok: true, route, text: data.text || '', murmur: effectiveMurmur, data }); } catch { /* ignore */ }
}

function failDone(message, reason) {
  S.phase = 'done';
  S.finishing = true;
  setStatusText('');
  setPreview(message);
  setExpanded(true);
  setCardState('error');
  el.srHint.textContent = message;
  try { api.done({ ok: false, cancelled: false, error: message, reason: reason || 'error' }); } catch { /* ignore */ }
}

// --- events from main -----------------------------------------------------------------------

api.onStart((opts) => {
  begin(opts || {}).catch((err) => {
    failStart(`录音启动失败：${(err && err.message) || err}`);
  });
});

api.onStop((payload) => {
  const action = payload && payload.action;
  if (action === 'cancel') {
    cancelLocal();
    return;
  }
  if (S.phase === 'starting') {
    S.pendingStop = { action: 'submit' };
    return;
  }
  if (S.phase === 'recording') stopAndSubmit();
});

api.onLive((msg) => {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'text') {
    S.liveText = String(msg.text || '');
    if (S.phase === 'recording') {
      if (S.liveText) {
        setPreview(S.liveText);
        setExpanded(true);
      } else {
        setPreview('');
        setExpanded(false);
      }
    }
  } else if (msg.type === 'closed') {
    S.liveClosed = true;
  }
});

api.onResult((res) => {
  if (!res) return;
  const route = res.route || 'paste';
  const message = res.message || '';
  if (route === 'paste') {
    if (res.pasted) {
      setStatusText('已粘贴 ✓');
      setCardState('done');
    } else {
      setStatusText('已复制到剪贴板');
      if (message) { setPreview(message); setExpanded(true); }
      setCardState('error');
    }
  } else if (route === 'murmur') {
    setStatusText('已存入碎碎念 ✓');
    setCardState('done');
  } else if (route === 'ask') {
    setStatusText(res.ok ? '已回复 Agent ✓' : '回复失败');
    if (!res.ok && message) { setPreview(message); setExpanded(true); }
    setCardState(res.ok ? 'done' : 'error');
  } else {
    setStatusText(message || '已完成 ✓');
    setCardState('done');
  }
});

// --- controls -------------------------------------------------------------------------------

el.recordBtn.addEventListener('click', () => {
  if (S.phase === 'recording') stopAndSubmit();
  else if (S.phase === 'starting' || S.phase === 'processing') cancelLocal();
});

el.murmurBtn.addEventListener('click', (event) => {
  event.stopPropagation();
  if (S.phase !== 'recording' && S.phase !== 'starting') return;
  S.armed = !S.armed;
  el.stage.dataset.armed = S.armed ? 'true' : 'false';
  updateMurmurButton();
});

el.modeBtn.addEventListener('click', (event) => {
  event.stopPropagation();
  if (S.phase !== 'recording' && S.phase !== 'starting') return;
  if (el.modePop.classList.contains('hidden')) openModePop(); else closeModePop();
});

el.modePop.addEventListener('click', (event) => {
  event.stopPropagation();
  const btn = event.target.closest('[data-mode-id]');
  if (!btn) return;
  selectMode(btn.dataset.modeId);
});

document.addEventListener('click', () => closeModePop());
window.addEventListener('resize', () => { resizeWaveCanvas(); syncSize(); });
try {
  new ResizeObserver(() => { resizeWaveCanvas(); }).observe($('statusArea'));
} catch { /* ignore */ }

renderModePop();
setCardState('idle');
syncSize();
