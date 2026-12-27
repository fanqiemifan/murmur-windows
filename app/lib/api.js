'use strict';

// Main-process HTTP client for the local Murmur server. Renderers never fetch the server
// directly: every request goes through IPC, so there are no CORS/Origin checks to fight
// and the server keeps its "no web pages may call me" protections.

function friendlyError(err, status) {
  if (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') return '请求超时';
    const code = err.cause && err.cause.code;
    if (code === 'ECONNREFUSED' || code === 'ECONNRESET') return '无法连接本地服务（请确认服务已启动）';
    return err.message || String(err);
  }
  if (status) return `HTTP ${status}`;
  return '未知错误';
}

function detailMessage(data, status) {
  if (data && typeof data === 'object' && data.detail !== undefined) {
    const d = data.detail;
    if (typeof d === 'string') return d;
    if (d && typeof d === 'object') return d.message || JSON.stringify(d);
  }
  if (typeof data === 'string' && data.trim()) return data.trim().slice(0, 300);
  return `HTTP ${status}`;
}

class ApiClient {
  constructor(getBaseUrl) {
    this.getBaseUrl = getBaseUrl;
  }

  _url(pathname, query) {
    const base = String(this.getBaseUrl() || 'http://127.0.0.1:8765').replace(/\/+$/, '');
    const p = pathname.startsWith('/') ? pathname : `/${pathname}`;
    const u = new URL(base + p);
    if (query && typeof query === 'object') {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, String(v));
      }
    }
    return u.toString();
  }

  async request(method, pathname, { query, body, timeoutMs = 30000 } = {}) {
    try {
      const init = { method: method || 'GET', headers: {}, signal: AbortSignal.timeout(timeoutMs) };
      if (body !== undefined) {
        init.headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(body);
      }
      const resp = await fetch(this._url(pathname, query), init);
      const text = await resp.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = text; }
      if (!resp.ok) {
        return { ok: false, status: resp.status, data, error: detailMessage(data, resp.status) };
      }
      return { ok: true, status: resp.status, data };
    } catch (err) {
      return { ok: false, status: 0, data: null, error: friendlyError(err) };
    }
  }

  async health(timeoutMs = 1500) {
    return this.request('GET', '/health', { timeoutMs });
  }

  // Multipart upload of a 16 kHz mono PCM WAV produced in the overlay, or any audio file
  // (the server decodes arbitrary formats with PyAV based on the uploaded filename suffix).
  // payload: { wav: ArrayBuffer|Uint8Array, fields: {name: value}, liveSession?: string, filename?: string }
  async transcribe({ wav, fields, liveSession, filename }) {
    try {
      const bytes = wav instanceof Uint8Array ? wav : new Uint8Array(wav);
      const fd = new FormData();
      fd.append('file', new Blob([bytes]), filename || 'audio.wav');
      for (const [k, v] of Object.entries(fields || {})) {
        if (v === undefined || v === null || v === '' || v === false) continue;
        fd.append(k, v === true ? 'true' : String(v));
      }
      if (liveSession) fd.append('live_session', liveSession);
      const resp = await fetch(this._url('/v1/audio/transcriptions'), {
        method: 'POST',
        body: fd,
        signal: AbortSignal.timeout(240000),
      });
      const text = await resp.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = text; }
      if (!resp.ok) {
        return { ok: false, status: resp.status, data, error: detailMessage(data, resp.status) };
      }
      return { ok: true, status: resp.status, data };
    } catch (err) {
      return { ok: false, status: 0, data: null, error: friendlyError(err) };
    }
  }
}

module.exports = { ApiClient, friendlyError, detailMessage };
