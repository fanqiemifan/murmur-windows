# Murmur server (Windows port)

A FastAPI server for one person. It transcribes locally with **faster-whisper (CTranslate2)** on Windows CPU or
NVIDIA CUDA (or in the cloud with Cohere Transcribe), cleans text with an LLM, learns from your corrections,
stores murmurs, and exposes HTTP/WebSocket/MCP interfaces for the Electron client.

Run it from the repository root with `scripts\setup.ps1` (or manually below), then either launch the Electron app
(it starts and manages the server) or `python run_server.py`.

## Setup

```powershell
cd server
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
# Optional NVIDIA GPU runtime (~1 GB): faster-whisper picks CUDA automatically when cuBLAS loads
.venv\Scripts\python.exe -m pip install -r requirements-cuda.txt
copy .env.example .env
.venv\Scripts\python.exe run_server.py     # http://127.0.0.1:8765
```

Open http://127.0.0.1:8765 for the status page. `run_server.py` loads `server\.env`, sets UTF-8 output and (when run
without a console via `pythonw.exe`) writes to `%PERSONAL_INPUT_DIR%\logs\server.log`.

## Settings (environment variables)

All settings are optional; see [.env.example](.env.example) for the annotated list.

| Variable | Use |
| --- | --- |
| `WHISPER_MODEL` | Local model: `small` (default), `medium`, `large-v3`, `large-v3-turbo`, or a local model dir |
| `WHISPER_DEVICE` | `auto` (default), `cpu`, `cuda` |
| `WHISPER_COMPUTE_TYPE` | `auto` (default: CUDA float16 / CPU int8), `int8`, `int8_float16`, `float16`, `float32` |
| `WHISPER_MODEL_DIR` | Model cache dir (default `~/.cache/murmur-whisper`) |
| `WHISPER_BEAM_SIZE`, `WHISPER_VAD_FILTER`, `WHISPER_CPU_THREADS` | Optional decoding tuning |
| `ASR_BACKEND` | `local` (default) or `cloud` |
| `OPENROUTER_API_KEY` / `COHERE_API_KEY`, `ASR_CLOUD_PROVIDER` | Cloud recognition (Cohere Transcribe 2) |
| `POLISH_API_KEY`, `POLISH_API_URL`, `POLISH_MODEL` | LLM clean-up (DeepSeek default, any OpenAI-compatible endpoint) |
| `GEMINI_API_KEY` | Optional classifier that picks clean-up level and keeps thoughts as murmurs |
| `PUNCTUATION_STYLE` | `casual` (default) or `formal` |
| `SPECULATIVE_POLISH`, `IDLE_UNLOAD_SEC`, `ASR_PREWARM_ON_START` | Optional performance/lifecycle tuning |
| `PERSONAL_INPUT_DIR` | Data dir (default `~/personal-input`): SQLite, sessions JSONL, settings.json, logs |
| `MURMURS_MARKDOWN_DIR`, `MURMURS_WEBHOOK_URL`, `HANDOFF_*` | Murmur export / agent handoff (app settings win) |

API keys can also be saved from the Electron app (Settings → API Keys). They go into
`%PERSONAL_INPUT_DIR%\settings.json` as `polish_api_key`, `gemini_api_key`, `openrouter_api_key`,
`cohere_api_key`; **environment variables and key files still take precedence**.
Endpoints: `GET /v1/settings/keys`, `POST /v1/settings/keys` (same names; `""` clears the stored value).

## Recognition notes (Windows port)

- Local recognition runs on one worker thread. `faster-whisper` decodes files through our own PyAV wrapper
  (`asr_local.decode_audio_16k_mono`), converts Traditional Chinese output to Simplified with `zhconv`, and falls
  back to CPU int8 if a CUDA runtime call fails.
- Live streaming: the app sends 16 kHz PCM to `WS /v1/live`; the server recognises at pauses and sends back text.
  On Windows (`run_server.py`) the live piece commit thresholds default to `LIVE_COMMIT_MIN_SEC=4`,
  `LIVE_COMMIT_PAUSE_SEC=0.3`, `LIVE_COMMIT_FORCE_SEC=10` (override in `.env`). At key release, an existing
  recognised tail is reused and only the remaining audio is submitted.
- A cloud failure only falls back to local recognition when a local model has already been downloaded
  (`WHISPER_MODEL_DIR` cache); otherwise the request returns 503 with the provider error.
- `GET /health` reports `asr`: engine, model, device, compute_type, loaded, last_load_ms, process_max_rss_mb (ctypes on
  Windows), plus `open_files` (process handle count via `GetProcessHandleCount`).

## Murmurs export and Agent handoff

The same three exits as upstream, configured in the app or `.env`:

| Variable | Use |
| --- | --- |
| `MURMURS_MARKDOWN_DIR`, `MURMURS_MARKDOWN_FILE_MODE` | Folder and `daily` (default) or `single` |
| `MURMURS_WEBHOOK_URL`, `MURMURS_WEBHOOK_TOKEN` | Webhook URL and optional bearer token |
| `HANDOFF_SSH_HOST`, `HANDOFF_COMMAND`, `HANDOFF_SSH_KEY` | SSH host, remote command, private key (OpenSSH on Windows; no ControlMaster) |
| `HANDOFF_LOCAL_COMMAND` | Local command run through the shell (`cmd.exe /c ...`), JSON on stdin, exit code 0 = success |

`POST /v1/murmurs/{id}/handoff` dispatches a murmur. Test channels from the app with
`POST /v1/murmurs/export/test` (`channel`: `markdown`, `webhook`, `handoff`).

## Agents that ask you

| Request | Who | Does |
| --- | --- | --- |
| `POST /v1/agent/ask` | Agent | Ask. `message` required; `kind` (`question`, `stop`, `permission`, `notification`), `agent`, `title`, `session_id`, `cwd`, `tool_name`, `timeout_sec`, `wait_sec` optional |
| `GET /v1/agent/ask?after=REVISION&wait_sec=20` | App | Open questions + `revision` |
| `POST /v1/agent/ask/{id}/reply` | App | `{"text": "..."}` or `{"decision": "allow" | "deny"}` |
| `POST /v1/agent/ask/{id}/dismiss` | Both | Close without answer |

Requests with an `Origin` header are rejected (403), and the Electron client calls through its main process.
`integrations/` has ready-made Claude Code and Pi hooks.

## MCP

```powershell
.\murmur-mcp.cmd install --dry-run
.\murmur-mcp.cmd install              # Claude Code, Codex, Cursor, Pi (if installed)
.\murmur-mcp.cmd install --client claude
```

Tools: `search_murmurs`, `list_recent_dictations`, `get_murmur`, `learn_lexicon`. The launcher uses
`.venv\Scripts\python.exe` on Windows.

## Your own script before pasting

Place an executable hook at `%USERPROFILE%\.config\murmur\hooks\post-transcribe` or with a Windows suffix
(`post-transcribe.exe`, `.cmd`, `.bat`, `.ps1`, `.py`). The server picks the matching interpreter. It receives one
JSON object on stdin:

```json
{
  "text": "cleaned-up text", "raw_text": "recognised speech", "mode": "dictation", "polish_mode": "light",
  "app": "Notepad", "app_bundle": null, "window_title": null,
  "selection": null, "clipboard": null, "language": "auto", "store": true
}
```

Print the new text, or JSON with `text` and/or `route`: `paste` (default), `murmur` (save as a murmur, do not
paste), `none` (the script handled it). Failures, timeouts (15 s) and non-UTF-8 garbage keep the original text;
timeouts kill the whole process tree with `taskkill /PID <pid> /T /F`.

## Run at login / headless

```powershell
powershell -ExecutionPolicy Bypass -File .\install-service.ps1
powershell -ExecutionPolicy Bypass -File .\install-service.ps1 -Remove
```

This creates a shortcut in the current user's Startup folder that launches `run_server.py` with `pythonw.exe`
(no console). Logs: `%PERSONAL_INPUT_DIR%\logs\server.log`. You can also bind a port with `PORT` (default 8765).

## Files

| File | Job |
| --- | --- |
| `server.py` | FastAPI app, HTTP API, recognition manager, clean-up, web page |
| `asr_local.py` | faster-whisper (CTranslate2) runtime, PyAV decode, zhconv, device fallback |
| `asr_cloud.py` | Cloud recognition through OpenRouter or Cohere |
| `live_asr.py` | Pause detection, text while you speak, tail reuse |
| `polish_router.py` | Clean-up requests and retries |
| `adaptive_lexicon.py` | Learns misheard words and recalls relevant ones |
| `gatekeeper.py`, `murmurs_store.py` | Murmurs, tags, keep/skip classification |
| `murmur_export.py` | Markdown, webhook, local command / SSH handoff |
| `murmur_mcp.py` | MCP server and installer |
| `agent_ask.py` | Questions from agents, answered by voice or button |
| `post_transcribe.py` | Hook script between clean-up and pasting |
| `peer_sync.py` | Sync with a second server (no UI in the Windows client) |
| `settings_store.py` | Shared reader for `settings.json` keys |
| `run_server.py`, `murmur-asr.cmd`, `murmur-mcp.cmd`, `install-service.ps1` | Windows launchers |

## Tests

```powershell
.venv\Scripts\python.exe -m pip install pytest
.venv\Scripts\python.exe -m pytest tests -q
```

On Windows the upstream suite is adapted (Windows env for subprocesses, timezone-independent export headings,
`.py` hooks, skipped POSIX-only cases). See the main [README](../README.md#windows-适配说明).
