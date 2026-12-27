# Murmur for Windows — English overview

Murmur for Windows is a **Windows port** of [murmur](https://github.com/joyehuang/murmur) (macOS, Swift + MLX).
The original client is a native macOS app and its local speech recognition uses Apple MLX, so it cannot run on
Windows. This fork keeps the Python server and its HTTP/SQLite/export/MCP interfaces, rewrites the desktop client
as an **Electron app**, and swaps the local speech engine for **faster-whisper (CTranslate2)** on Windows CPU or
NVIDIA CUDA.

Licensed under **GPL-3.0-or-later**, like upstream. See [NOTICE.md](NOTICE.md) for attribution and changes.

![home](docs/images/home.png)

## Features

- Hold-to-talk global hotkey (right `Shift` by default; configurable) → live overlay → automatic paste into the previous window.
- Murmurs: press `Ctrl+Alt+M` (or click “存为碎碎念” in the overlay) to save a thought to local SQLite, with tags and search.
- LLM clean-up (DeepSeek by default, any OpenAI-compatible endpoint) with casual/formal punctuation styles.
- Self-learning dictionary from manual corrections, plus manual add/disable/delete.
- History with search, raw transcript and timings.
- Agent questions: agents POST to `/v1/agent/ask`; the app shows allow/deny buttons and supports spoken answers.
- Optional export to Markdown folders, Webhook, or local command/SSH handoff; MCP server installer.
- Local faster-whisper recognition on CPU (int8) or NVIDIA CUDA (float16, optional CUDA 12 wheel packages).
- System tray, start with Windows, automatic local-server start and first-run provisioning.

## Quick start (from source)

Requirements: Windows 10/11 x64, Python 3.10+ (3.12 recommended), Node.js 20+, internet for first install/model download.

```powershell
git clone https://github.com/fanqiemifan/murmur-windows.git
cd murmur-windows

powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
# NVIDIA GPU users: add CUDA runtime wheels (~1 GB): setup.ps1 -Cuda

powershell -ExecutionPolicy Bypass -File scripts\dev.ps1
```

The app starts `server\run_server.py` automatically on `http://127.0.0.1:8765`. The first local transcription
downloads the faster-whisper `small` model (~460 MB) to `%USERPROFILE%\.cache\murmur-whisper`. No API keys are
required for local dictation; add `POLISH_API_KEY` in `server\.env` or Settings → API Keys to enable LLM clean-up.

## What changed from upstream

- **New `app/`**: Electron client (tray, global hotkeys via `uiohook-napi`, Win32 paste via `koffi`, AudioWorklet
  capture + resampling, floating recorder overlay, UI for history/murmurs/dictionary/settings, agent ask poller).
- **New `server/asr_local.py`**: faster-whisper runtime with automatic device selection/fallback, PyAV decoding
  (works around faster-whisper 1.2 + PyAV 19 incompatibility), and zhconv Traditional→Simplified normalization.
- **Windows fixes in server**: optional `resource`, PyAV/soundfile instead of macOS `afconvert`, Windows script hooks
  (`.exe/.cmd/.bat/.ps1/.py` + `taskkill /T`), OpenSSH without ControlMaster, shell-based local handoff, `.venv\Scripts`
  paths, optional keys in `settings.json` with `/v1/settings/keys`, live-tail reuse optimization, and Windows launchers
  (`run_server.py`, `murmur-asr.cmd`, `murmur-mcp.cmd`, `install-service.ps1`).
- **Tests**: `cd server; .venv\Scripts\python.exe -m pytest tests -q` → 159 passed, 3 skipped, 1 xfailed on Windows.

## Docs

The full documentation (architecture, configuration, `.env` variables, GPU setup, packaging, privacy, limitations)
is in Chinese in [README.md](README.md).

## License & credits

GPL-3.0-or-later. Upstream murmur © 2026 Joye Huang, based on VoiceInk © Prakash Joshi Pax. Windows port
© 2026 murmur-windows contributors. See [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).
