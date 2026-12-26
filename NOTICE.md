# Notice

Murmur is a modified version of VoiceInk.
This repository (`murmur-windows`) is a Windows port of Murmur.

- Original work: VoiceInk, Copyright © Prakash Joshi Pax, https://github.com/Beingpax/VoiceInk, commit `5cf884da2467dd440cde9b4239563ffac5351761`
- Murmur (macOS): Copyright © 2026 Joye Huang, https://github.com/joyehuang/murmur
- Windows port modifications: Copyright © 2026 murmur-windows contributors
- Licence of the combined work: GNU General Public License v3.0, see [LICENSE](LICENSE)

## Main changes in Murmur (upstream, December 2026)

- Added murmurs, the local server in `server/`, inline editing, vocabulary learned from edits, and speaker echo cancellation.
- Changed the name, icon and parts of the interface.
- Removed in-app updates, announcements, licensing and trial, iCloud dictionary sync, and links to VoiceInk's website and support.

## Main changes in the Windows port (murmur-windows, December 2026)

The macOS client is written with native Swift/SwiftUI frameworks and its local speech recognition runs on Apple MLX,
so it cannot be built or run on Windows. This port keeps the FastAPI server and its HTTP/SQLite/export/MCP
interfaces and replaces the platform-specific parts:

- **New Electron client (`app/`)**: tray application, global hold/toggle hotkeys (`uiohook-napi`), Win32 foreground
  window and paste via `koffi`, AudioWorklet microphone capture with 16 kHz resampling, floating recording overlay
  with live preview, and views for dictation, history, murmurs, dictionary and settings. The Swift macOS app is not
  included in this repository.
- **Local speech recognition (`server/asr_local.py`)**: faster-whisper (CTranslate2) replaces Cohere Transcribe on
  MLX, with automatic CPU int8 / NVIDIA CUDA float16 selection and fallback, PyAV audio decoding, and zhconv
  Traditional→Simplified Chinese normalization. Optional CUDA 12 runtime wheels are listed in
  `server/requirements-cuda.txt`.
- **Windows compatibility in the server**: optional `resource` module, PyAV/soundfile audio conversion instead of
  macOS `afconvert`, Windows script hooks and `taskkill` process-tree cleanup in `post_transcribe.py`, OpenSSH and
  shell-based local handoff in `murmur_export.py`, Windows virtualenv paths in `murmur_mcp.py`, Windows entry point
  `run_server.py`, `.cmd` launchers, PowerShell setup and Startup-folder service scripts, and API keys saved from
  the app via `GET/POST /v1/settings/keys` (`settings_store.py`).
- **Live dictation**: on key release an already-recognised uncommitted tail is reused and only newer audio is sent
  through the model; Windows defaults commit live pieces sooner.
- **Packaging**: Electron Builder configuration in `app/package.json`; the installer bundles server sources and
  provisions a Python virtual environment on first run.

The upstream README, macOS build files, Swift sources and Swift tests are not carried over. Upstream documentation
remains available at https://github.com/joyehuang/murmur.

## VoiceInk names that remain

- "VoiceInk Refine" is an on-device model published by VoiceInk's author. Murmur downloads it from Hugging Face
  (`beingpax/VoiceInk-Refine-*`) only if you select it, under the terms given there.
- Dictionary files exported from VoiceInk can be imported.

## Dependencies

| Component | Licence |
| --- | --- |
| faster-whisper, CTranslate2 | MIT |
| PyAV | BSD-3-Clause |
| zhconv | MIT |
| FastAPI, Uvicorn, websockets, pydantic | MIT / BSD-3-Clause |
| Electron | MIT |
| uiohook-napi | MIT |
| koffi | MIT |
| ws, requests, numpy, soundfile, pypinyin | MIT / Apache-2.0 / BSD |
| Optional NVIDIA CUDA runtime wheels (`nvidia-cublas-cu12`, `nvidia-cudnn-cu12`) | NVIDIA proprietary licence terms |
| App icon | from upstream Murmur (GPL-3.0) |

Speech and language models are downloaded at run time and have their own licences. The server's Python packages are
listed in `server/requirements.txt`; optional GPU packages in `server/requirements-cuda.txt`.

Provider names and logos are trademarks of their owners. They only identify the services Murmur can connect to.
