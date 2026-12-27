'use strict';

// Finds, starts and supervises the Python server (server/run_server.py).
// Prefers a server that is already listening on the configured URL (started by the user,
// a startup shortcut or a previous run); otherwise spawns one when autoStartServer is on.

const { spawn, execFile, execFileSync } = require('child_process');
const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function tail(text, max = 1200) {
  const s = String(text || '').trim();
  return s.length > max ? s.slice(-max) : s;
}

class ServerManager extends EventEmitter {
  constructor({ app, config, log }) {
    super();
    this.app = app;
    this.config = config;
    this.log = log || (() => {});
    this.child = null;
    this.ownProcess = false;
    this.starting = false;
    this.stopping = false;
    this.provisioning = false;
    this.status = { state: 'idle', message: '', health: null, output: '' };
    this.logDir = path.join(app.getPath('userData'), 'logs');
    this.logFile = path.join(this.logDir, 'server.log');
  }

  baseUrl() {
    return String(this.config.get('serverUrl') || 'http://127.0.0.1:8765').replace(/\/+$/, '');
  }

  port() {
    try {
      const u = new URL(this.baseUrl());
      return u.port || (u.protocol === 'https:' ? '443' : '80');
    } catch {
      return '8765';
    }
  }

  candidateDirs() {
    const list = [];
    if (this.config.get('serverDir')) list.push(this.config.get('serverDir'));
    if (process.env.MURMUR_SERVER_DIR) list.push(process.env.MURMUR_SERVER_DIR);
    // dev checkout: <repo>/app/lib/server.js -> <repo>/server
    list.push(path.join(__dirname, '..', '..', 'server'));
    // packaged app: resources/server (extraResources)
    if (process.resourcesPath) list.push(path.join(process.resourcesPath, 'server'));
    // a copy created on first run in userData
    list.push(path.join(this.app.getPath('userData'), 'server'));
    return [...new Set(list.filter(Boolean))];
  }

  resolvePaths() {
    let dir = null;
    for (const cand of this.candidateDirs()) {
      try {
        if (fs.existsSync(path.join(cand, 'run_server.py')) && fs.existsSync(path.join(cand, 'server.py'))) {
          dir = cand;
          break;
        }
      } catch { /* ignore */ }
    }
    const firstCandidate = this.candidateDirs()[0] || '';
    let python = null;
    if (dir) {
      const win = path.join(dir, '.venv', 'Scripts', 'python.exe');
      const posix = path.join(dir, '.venv', 'bin', 'python');
      if (fs.existsSync(win)) python = win;
      else if (fs.existsSync(posix)) python = posix;
    }
    return { dir, python, pythonMissing: dir ? path.join(dir, '.venv', 'Scripts', 'python.exe') : '', searched: this.candidateDirs(), firstCandidate };
  }

  getStatus() {
    const paths = this.resolvePaths();
    return {
      ...this.status,
      baseUrl: this.baseUrl(),
      serverDir: paths.dir || paths.firstCandidate,
      pythonPath: paths.python,
      serverMissing: !paths.dir,
      venvMissing: !!paths.dir && !paths.python,
      logFile: this.logFile,
      autoStartServer: !!this.config.get('autoStartServer'),
    };
  }

  setStatus(state, extra = {}) {
    this.status = { ...this.status, ...extra, state };
    this.emit('status', this.getStatus());
  }

  async checkHealth(timeoutMs = 1500) {
    try {
      const resp = await fetch(`${this.baseUrl()}/health`, { signal: AbortSignal.timeout(timeoutMs) });
      if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}` };
      const data = await resp.json();
      if (!data || data.ok !== true) return { ok: false, error: 'bad health payload', data };
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: friendlyNetError(err) };
    }
  }

  _appendLog(chunk) {
    const text = chunk.toString('utf8');
    this.status.output = tail((this.status.output || '') + text, 4000);
    try {
      fs.mkdirSync(this.logDir, { recursive: true });
      fs.appendFileSync(this.logFile, `[${new Date().toISOString()}] ${text}`);
    } catch { /* ignore log write errors */ }
  }

  async ensureRunning() {
    if (this.starting || this.stopping) return this.getStatus();
    const h = await this.checkHealth();
    if (h.ok) {
      this.ownProcess = this.ownProcess && !!this.child;
      this.setStatus('connected', { health: h.data, message: '' });
      return this.getStatus();
    }
    if (this.config.get('autoStartServer')) {
      await this.start();
    } else {
      this.setStatus('stopped', { message: '本地服务未运行（自动启动已关闭）' });
    }
    return this.getStatus();
  }

  async start(force = false) {
    if (this.starting || this.provisioning) return this.getStatus();
    const h = await this.checkHealth();
    if (h.ok && !force) {
      this.setStatus('connected', { health: h.data, message: '' });
      return this.getStatus();
    }
    // A launcher (dev.ps1 / start-server.cmd) may have spawned the server moments ago and it is
    // still binding. Give it a short grace period before spawning a duplicate that would fail
    // with "port already in use".
    if (!force && !this.child) {
      await sleep(600);
      const h2 = await this.checkHealth();
      if (h2.ok) {
        this.setStatus('connected', { health: h2.data, message: '' });
        return this.getStatus();
      }
    }
    const paths = this.resolvePaths();
    if (!paths.dir) {
      this.setStatus('missing', {
        message: '找不到 server 目录。请从完整仓库运行（保留 app/ 与 server/ 同级），或在设置里填写 server 目录。',
      });
      return this.getStatus();
    }
    if (!paths.python) {
      this.setStatus('venv_missing', {
        message: `未找到 Python 环境：${paths.pythonMissing}。请先运行 scripts\\setup.ps1（或手动创建 server\\.venv 并安装 requirements.txt）。`,
      });
      return this.getStatus();
    }
    if (this.child && !this.child.killed && this.child.exitCode === null) {
      return this.getStatus();
    }

    this.starting = true;
    this.stopping = false;
    this.status.output = '';
    this.setStatus('starting', { message: '正在启动本地服务…' });
    const env = {
      ...process.env,
      PYTHONUTF8: '1',
      PYTHONIOENCODING: 'utf-8',
      HF_HUB_DISABLE_SYMLINKS_WARNING: '1',
      PORT: this.port(),
    };
    let child;
    try {
      child = spawn(paths.python, ['run_server.py'], {
        cwd: paths.dir,
        env,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      this.starting = false;
      this.setStatus('error', { message: `启动失败：${err.message}` });
      return this.getStatus();
    }
    this.child = child;
    this.ownProcess = true;
    this.log(`server spawned pid=${child.pid} cwd=${paths.dir}`);
    child.stdout.on('data', (chunk) => this._appendLog(chunk));
    child.stderr.on('data', (chunk) => this._appendLog(chunk));
    child.on('error', (err) => {
      this._appendLog(`spawn error: ${err.message}\n`);
    });
    child.on('exit', (code, signal) => {
      this._appendLog(`\n[server exited code=${code} signal=${signal}]\n`);
      this.log(`server exited code=${code} signal=${signal}`);
      const wasOwn = this.ownProcess;
      this.child = null;
      this.ownProcess = false;
      this.starting = false;
      if (wasOwn && !this.stopping) {
        this.setStatus('error', {
          message: `本地服务已退出（exit ${code}）。查看日志：${this.logFile}`,
          exitCode: code,
        });
        // One automatic retry if it crashed while we expected it to run.
        if (!this._retried) {
          this._retried = true;
          setTimeout(() => { this.ensureRunning(); }, 1500);
        }
      }
    });

    // Wait for /health; model loading happens in the background after that.
    const deadline = Date.now() + 60000;
    let health = null;
    while (Date.now() < deadline) {
      if (!this.child) break;
      await sleep(400);
      const check = await this.checkHealth(900);
      if (check.ok) {
        health = check.data;
        break;
      }
    }
    this.starting = false;
    if (health) {
      this._retried = false;
      this.setStatus('connected', { health, message: '' });
    } else if (this.child) {
      this.setStatus('starting', {
        message: '服务进程已启动，但健康检查尚未通过…',
        health: null,
      });
      // keep polling in the background
      this._pollUntilHealthy();
    } else {
      this.setStatus('error', { message: `本地服务启动失败。查看日志：${this.logFile}` });
    }
    return this.getStatus();
  }

  async _pollUntilHealthy() {
    for (let i = 0; i < 45; i += 1) {
      await sleep(1000);
      if (!this.child) return;
      const h = await this.checkHealth(1000);
      if (h.ok) {
        this.setStatus('connected', { health: h.data, message: '' });
        return;
      }
    }
  }

  async stop() {
    if (!this.child) return;
    this.stopping = true;
    const child = this.child;
    this.log(`stopping server pid=${child.pid}`);
    await new Promise((resolve) => {
      try {
        execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => resolve());
      } catch {
        try { child.kill(); } catch { /* ignore */ }
        resolve();
      }
    });
    this.child = null;
    this.ownProcess = false;
    this.stopping = false;
    this.starting = false;
    this.setStatus('stopped', { message: '本地服务已停止', health: null });
  }

  async restart() {
    if (this.child) await this.stop();
    await sleep(300);
    this._retried = true; // no auto-retry during a manual restart
    const status = await this.start(true);
    this._retried = false;
    return status;
  }

  // Called when serverUrl / autoStartServer / serverDir changes.
  async reconfigure() {
    if (this.child) await this.stop();
    return this.ensureRunning();
  }

  // --- first-run provisioning (packaged app with no .venv yet) --------------------------------

  findSystemPython() {
    const probes = [
      ['py', ['-3', '-c', 'import sys; print(sys.executable); print(sys.version_info[0], sys.version_info[1])']],
      ['python', ['-c', 'import sys; print(sys.executable); print(sys.version_info[0], sys.version_info[1])']],
      ['python3', ['-c', 'import sys; print(sys.executable); print(sys.version_info[0], sys.version_info[1])']],
    ];
    for (const [cmd, args] of probes) {
      try {
        const out = execFileSync(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: 8000 }).trim();
        const lines = out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        if (lines.length < 2) continue;
        const [major, minor] = lines[1].split(/\s+/).map(Number);
        if (major > 3 || (major === 3 && minor >= 10)) return lines[0];
      } catch { /* try next */ }
    }
    return null;
  }

  _runCapture(cmd, args, cwd, timeoutMs = 120000) {
    return new Promise((resolve) => {
      let out = '';
      let child;
      try {
        child = spawn(cmd, args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      } catch (err) {
        resolve({ ok: false, code: -1, output: err.message });
        return;
      }
      let lastEmit = 0;
      const append = (d) => {
        const text = d.toString('utf8');
        out = tail(out + text, 4000);
        this._appendLog(text);
        if (Date.now() - lastEmit > 600) {
          lastEmit = Date.now();
          this.setStatus('provisioning', { message: this._provisionMessage || '正在初始化本地服务…' });
        }
      };
      child.stdout.on('data', append);
      child.stderr.on('data', append);
      const timer = setTimeout(() => {
        try { execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {}); } catch { /* ignore */ }
      }, timeoutMs);
      child.on('error', (err) => {
        clearTimeout(timer);
        resolve({ ok: false, code: -1, output: `${out}\n${err.message}` });
      });
      child.on('exit', (code) => {
        clearTimeout(timer);
        resolve({ ok: code === 0, code, output: out });
      });
    });
  }

  _sourceServerDir() {
    const paths = this.resolvePaths();
    if (paths.dir) return paths.dir;
    const resourcesServer = process.resourcesPath ? path.join(process.resourcesPath, 'server') : '';
    if (resourcesServer && fs.existsSync(path.join(resourcesServer, 'run_server.py'))) return resourcesServer;
    return null;
  }

  _writableServerDir() {
    const source = this._sourceServerDir();
    if (!source) return null;
    const inResources = process.resourcesPath && path.resolve(source).startsWith(path.resolve(process.resourcesPath) + path.sep);
    if (inResources) {
      const dest = path.join(this.app.getPath('userData'), 'server');
      if (!fs.existsSync(path.join(dest, 'run_server.py'))) {
        this.log(`copying bundled server to ${dest}`);
        fs.mkdirSync(dest, { recursive: true });
        fs.cpSync(source, dest, {
          recursive: true,
          filter: (src) => !/[\\/](\.venv|__pycache__|\.pytest_cache|tests|node_modules)([\\/]|$)/.test(src) && !src.endsWith('.env'),
        });
      }
      return dest;
    }
    return source;
  }

  async provision({ cuda = false } = {}) {
    if (this.provisioning) return this.getStatus();
    this.provisioning = true;
    try {
      const dir = this._writableServerDir();
      if (!dir) {
        this.setStatus('missing', { message: '找不到 server 源码，无法初始化本地服务。' });
        return this.getStatus();
      }
      const python = this.findSystemPython();
      if (!python) {
        this.setStatus('venv_missing', {
          message: '未找到 Python 3.10+。请先安装 Python 3.12（安装时勾选 “Add python.exe to PATH”），然后重试。',
        });
        return this.getStatus();
      }
      const venvPython = path.join(dir, '.venv', 'Scripts', 'python.exe');
      this._provisionMessage = '正在创建 Python 虚拟环境…';
      this.setStatus('provisioning', { message: this._provisionMessage });
      if (!fs.existsSync(venvPython)) {
        let r = await this._runCapture(python, ['-m', 'venv', '.venv'], dir, 120000);
        if (!r.ok) {
          this.setStatus('venv_missing', { message: `创建虚拟环境失败：${tail(r.output, 300)}` });
          return this.getStatus();
        }
      }
      const reqs = ['-r', 'requirements.txt'];
      if (cuda && fs.existsSync(path.join(dir, 'requirements-cuda.txt'))) reqs.push('-r', 'requirements-cuda.txt');
      this._provisionMessage = cuda
        ? '正在安装依赖与 CUDA 运行时（约 1 GB，首次可能需要几分钟）…'
        : '正在安装 Python 依赖（首次需要下载约 200 MB）…';
      this.setStatus('provisioning', { message: this._provisionMessage });
      const pip = await this._runCapture(venvPython, ['-m', 'pip', 'install', '--disable-pip-version-check', ...reqs], dir, 900000);
      if (!pip.ok) {
        this.setStatus('venv_missing', { message: `依赖安装失败：${tail(pip.output, 400)}` });
        return this.getStatus();
      }
      this.config.set({ serverDir: dir });
      this.provisioning = false;
      return this.start(true);
    } catch (err) {
      this.setStatus('venv_missing', { message: `初始化失败：${err.message}` });
      return this.getStatus();
    } finally {
      this.provisioning = false;
    }
  }
}

function friendlyNetError(err) {
  if (!err) return 'unknown error';
  const name = err.name || '';
  if (name === 'TimeoutError' || name === 'AbortError') return '连接超时';
  const msg = err.cause && err.cause.code ? `${err.message} (${err.cause.code})` : err.message || String(err);
  return msg;
}

module.exports = { ServerManager, friendlyNetError };
