'use strict';

// Recording overlay: captures the microphone, streams 16 kHz PCM to /v1/live for text while speaking,
// then uploads the exact same PCM as a WAV to /v1/audio/transcriptions and reports the final text to main.

const api = window.murmurOverlay;
const $ = (id) => document.getElementById(id);
const el = {
  card: $('card'),
  status: $('statusText'),
  hint: $('hint'),
  timer: $('timer'),
  preview: $('preview'),
  liveChip: $('liveChip'),
  wave: $('wave'),
  spinner: $('spinner'),
  cancel: $('cancelBtn'),
  murmur: $('murmurBtn'),
  finish: $('finishBtn'),
};

const TARGET_RATE = 16000;
const WAVE_BARS = 26;
const bars = [];
for (let i = 0; i < WAVE_BARS; i += 1) {
  const bar = document.createElement('span');
  el.wave.appendChild(bar);
  bars.push(bar);
}
const waveLevels = new Float32Array(WAVE_BARS).fill(0.1);

const S = {
  session: 0,
  phase: 'idle', // idle | starting | recording | processing | done
  mode: 'dictation', // dictation | murmur | ask
  askId: null,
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
  waveTimerId: null,
  startedAt: 0,
  rms: 0,
  pendingStop: null,
  finishing: false,
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// --- layout ---------------------------------------------------------------------------------

let resizeRaf = null;
function resizeToContent() {
  if (resizeRaf) return;
  resizeRaf = requestAnimationFrame(() => {
    resizeRaf = null;
    const h = Math.ceil(el.card.getBoundingClientRect().height) + 16;
    try { api.resize(h); } catch { /* ignore */ }
  });
}
try {
  new ResizeObserver(resizeToContent).observe(el.card);
} catch { /* ignore */ }

// --- small UI helpers -----------------------------------------------------------------------

function setStatus(text, hint) {
  el.status.textContent = text;
  if (hint !== undefined) el.hint.textContent = hint;
}

function setPreview(text, { placeholder = false, live = false } = {}) {
  let shown = text || '';
  if (shown.length > 260) shown = `…${shown.slice(-260)}`;
  el.preview.textContent = shown || (placeholder ? '开始说话，文字会实时出现在这里…' : '');
  el.preview.classList.toggle('placeholder', !!placeholder && !shown);
  el.liveChip.classList.toggle('show', !!live && !!shown);
}

function setCardState(state) {
  el.card.dataset.state = state;
  const recording = state === 'recording' || state === 'starting';
  el.spinner.classList.toggle('hidden', state !== 'processing');
  el.wave.style.visibility = recording ? 'visible' : 'hidden';
  el.timer.style.visibility = recording || state === 'processing' ? 'visible' : 'hidden';
}

function setButtonsEnabled(enabled) {
  for (const btn of [el.cancel, el.murmur, el.finish]) btn.disabled = !enabled;
}

function hintForMode() {
  const hold = S.cfg.hotkeyMode === 'hold';
  if (S.mode === 'murmur') return hold ? '松开保存碎碎念 · Esc 取消' : '再按一次保存碎碎念 · Esc 取消';
  if (S.mode === 'ask') return hold ? '松开提交回答 · Esc 取消' : '再按一次提交回答 · Esc 取消';
  return hold ? '松开完成 · Esc 取消' : '再按一次完成 · Esc 取消';
}

function configureUi() {
  el.card.dataset.mode = S.mode;
  el.murmur.classList.remove('hidden');
  el.finish.classList.remove('hidden');
  if (S.mode === 'murmur') {
    el.finish.textContent = '保存碎碎念';
    el.finish.classList.add('primary');
    el.murmur.classList.add('hidden');
  } else if (S.mode === 'ask') {
    el.finish.textContent = '提交回答';
    el.finish.classList.add('primary');
    el.murmur.classList.add('hidden');
  } else {
    el.finish.textContent = '完成';
    el.finish.classList.add('primary');
    el.murmur.classList.remove('hidden');
  }
}

// --- audio cleanup --------------------------------------------------------------------------

function cleanupAudio() {
  if (S.timerId) { clearInterval(S.timerId); S.timerId = null; }
  if (S.waveTimerId) { clearInterval(S.waveTimerId); S.waveTimerId = null; }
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

function updateWave() {
  waveLevels.copyWithin(0, 1);
  waveLevels[WAVE_BARS - 1] = S.rms;
  // gentle decay so bars don't freeze when silent
  S.rms *= 0.72;
  for (let i = 0; i < WAVE_BARS; i += 1) {
    const wobble = 0.72 + 0.28 * Math.sin(Date.now() / 180 + i * 0.9);
    const previous = parseFloat(bars[i].dataset.level || '0.08');
    const smooth = previous * 0.45 + waveLevels[i] * wobble * 0.55;
    bars[i].dataset.level = smooth.toFixed(3);
    bars[i].style.transform = `scaleY(${Math.max(0.08, Math.min(1, smooth)).toFixed(3)})`;
  }
}

function updateTimer() {
  if (S.phase !== 'recording') return;
  const elapsed = Math.max(0, (performance.now() - S.startedAt) / 1000);
  const m = Math.floor(elapsed / 60);
  const s = Math.floor(elapsed % 60);
  el.timer.textContent = `${m}:${String(s).padStart(2, '0')}`;
  if (elapsed >= 300) stopAndSubmit({ asMurmur: false }); // hard cap: 5 minutes
}

// --- session lifecycle ----------------------------------------------------------------------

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
  S.waveTimerId = null;
  S.rms = 0;
  S.startedAt = 0;
  S.pendingStop = null;
  S.finishing = false;

  el.timer.textContent = '0:00';
  configureUi();
  setCardState('starting');
  setStatus('正在打开麦克风…', '');
  setPreview('', { placeholder: true });
  setButtonsEnabled(false);
  resizeToContent();

  let liveRes = null;
  try {
    liveRes = await api.liveOpen({ language: S.cfg.language || 'auto' });
  } catch { /* live preview is optional */ }
  if (S.session !== sid) return;
  S.sessionId = liveRes && liveRes.sessionId ? liveRes.sessionId : null;

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false,
    });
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
  S.timerId = setInterval(updateTimer, 120);
  S.waveTimerId = setInterval(updateWave, 65);
  setCardState('recording');
  setStatus(S.mode === 'murmur' ? '正在记录碎碎念…' : (S.mode === 'ask' ? '正在听你的回答…' : '正在聆听…'), hintForMode());
  setPreview('', { placeholder: true, live: false });
  setButtonsEnabled(true);
  try { api.status({ phase: 'recording', mode: S.mode }); } catch { /* ignore */ }

  if (S.pendingStop) {
    const pending = S.pendingStop;
    S.pendingStop = null;
    if (pending.action === 'cancel') cancelLocal();
    else stopAndSubmit({ asMurmur: S.mode === 'murmur' });
  }
}

function failStart(message) {
  cleanupAudio();
  closeLiveSafely();
  S.phase = 'done';
  S.finishing = true;
  setCardState('error');
  setStatus('无法开始录音', '');
  setPreview(message);
  setButtonsEnabled(false);
  try { api.status({ phase: 'error', error: message }); } catch { /* ignore */ }
  try { api.done({ ok: false, cancelled: false, error: message, reason: 'microphone' }); } catch { /* ignore */ }
}

function cancelLocal() {
  if (S.phase === 'idle' || S.phase === 'done') return;
  S.session += 1; // invalidate pending async work
  cleanupAudio();
  closeLiveSafely();
  S.phase = 'idle';
  S.finishing = true;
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

async function stopAndSubmit({ asMurmur = false } = {}) {
  if (S.finishing) return;
  if (S.phase === 'starting') {
    S.pendingStop = { action: 'submit' };
    return;
  }
  if (S.phase !== 'recording') return;

  S.finishing = true;
  S.phase = 'processing';
  const sid = S.session;
  cleanupAudio();
  flushLive();
  setCardState('processing');
  setStatus('正在识别…', '');
  setButtonsEnabled(false);
  const effectiveMurmur = asMurmur || S.mode === 'murmur';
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
  setPreview(data.text, { placeholder: false });
  if (route === 'paste') {
    setStatus('正在粘贴…', target.appName ? `目标：${target.appName}` : '');
    setCardState('processing');
  } else if (route === 'murmur') {
    setStatus('已存入碎碎念', '可在「碎碎念」里查看');
    setCardState('done');
  } else if (route === 'answer') {
    setStatus('正在提交回答…', '');
    setCardState('processing');
  } else {
    setStatus('已交给脚本处理', '');
    setCardState('done');
  }
  try { api.done({ ok: true, route, text: data.text || '', murmur: effectiveMurmur, data }); } catch { /* ignore */ }
}

function failDone(message, reason) {
  S.phase = 'done';
  S.finishing = true;
  setCardState('error');
  setStatus('识别失败', '');
  setPreview(message);
  setButtonsEnabled(false);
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
  if (S.phase === 'recording') stopAndSubmit({ asMurmur: S.mode === 'murmur' });
});

api.onLive((msg) => {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'text') {
    S.liveText = String(msg.text || '');
    if (S.phase === 'recording') {
      setPreview(S.liveText, { placeholder: !S.liveText, live: !!S.liveText });
    }
  } else if (msg.type === 'closed') {
    S.liveClosed = true;
  }
});

api.onResult((res) => {
  if (!res) return;
  const route = res.route || 'paste';
  const message = res.message || '';
  if (res.text) setPreview(res.text, { placeholder: false });
  if (route === 'paste') {
    if (res.pasted) {
      setStatus('已粘贴 ✓', message || '已送进目标窗口');
      setCardState('done');
    } else {
      setStatus('已复制到剪贴板', message || '请手动按 Ctrl+V 粘贴');
      setCardState('error');
    }
  } else if (route === 'murmur') {
    setStatus('已存入碎碎念 ✓', message || '可在「碎碎念」里查看');
    setCardState('done');
  } else if (route === 'ask') {
    setStatus(res.ok ? '已回复 Agent ✓' : '回复失败', message || '');
    setCardState(res.ok ? 'done' : 'error');
  } else {
    setStatus(message || '已完成 ✓', '');
    setCardState('done');
  }
});

el.cancel.addEventListener('click', () => cancelLocal());
el.murmur.addEventListener('click', () => stopAndSubmit({ asMurmur: true }));
el.finish.addEventListener('click', () => stopAndSubmit({ asMurmur: S.mode === 'murmur' }));

setCardState('idle');
resizeToContent();
