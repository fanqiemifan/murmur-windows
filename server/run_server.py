"""Windows entry point for the Murmur local server.

Loads `server/.env` (simple KEY=VALUE lines), then starts uvicorn on 127.0.0.1:8765.
Used by the Electron app, the Start Menu / Startup shortcut and manual `python run_server.py`.

When started via pythonw.exe (no console) output is appended to
`%PERSONAL_INPUT_DIR%/logs/server.log` (default `~/personal-input/logs/server.log`).
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent


def _load_dotenv(path: Path) -> None:
    if not path.is_file():
        return
    try:
        text = path.read_text(encoding="utf-8-sig")
    except OSError:
        return
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ('"', "'"):
            value = value[1:-1]
        if key:
            os.environ.setdefault(key, value)


def _setup_streams() -> None:
    """UTF-8 console output; when there is no console (pythonw), log to a file instead."""
    for stream in (sys.stdout, sys.stderr):
        if stream is not None and hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8", errors="replace")
            except Exception:
                pass

    log_path_env = os.environ.get("MURMUR_LOG_FILE", "").strip()
    no_console = sys.stdout is None or sys.stderr is None
    if not no_console and not log_path_env:
        return
    data_dir = Path(os.environ.get("PERSONAL_INPUT_DIR", str(Path.home() / "personal-input")))
    log_path = Path(log_path_env) if log_path_env else data_dir / "logs" / "server.log"
    log_path.parent.mkdir(parents=True, exist_ok=True)
    log = open(log_path, "a", encoding="utf-8", buffering=1)
    if no_console:
        sys.stdout = log
        sys.stderr = log
    else:
        # Console present but an explicit log file was requested: tee would need a wrapper; simply log.
        sys.stdout = log
        sys.stderr = log


def main() -> int:
    os.chdir(HERE)
    if str(HERE) not in sys.path:
        sys.path.insert(0, str(HERE))
    _load_dotenv(HERE / ".env")
    _setup_streams()

    if os.name == "nt":
        # Windows CPU (CTranslate2) is slower than MLX on a Mac, so commit live pieces sooner and
        # stop re-recognising up to 12 s of audio at key release. Overridable from the environment.
        os.environ.setdefault("LIVE_COMMIT_MIN_SEC", "4")
        os.environ.setdefault("LIVE_COMMIT_PAUSE_SEC", "0.3")
        os.environ.setdefault("LIVE_COMMIT_FORCE_SEC", "10")

    try:
        import uvicorn
    except ImportError:
        print("Missing dependencies. Run: .venv\\Scripts\\python.exe -m pip install -r requirements.txt")
        return 1

    host = os.environ.get("MURMUR_HOST", "127.0.0.1")
    port = int(os.environ.get("PORT") or os.environ.get("MURMUR_PORT") or "8765")
    log_level = os.environ.get("MURMUR_LOG_LEVEL", "info")
    print(f"[run_server] starting Murmur server on http://{host}:{port} (cwd={HERE})", flush=True)
    uvicorn.run("server:app", host=host, port=port, log_level=log_level)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
