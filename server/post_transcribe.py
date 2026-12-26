"""Optional user script that sees every dictation before it is pasted.

The script gets one JSON object on stdin and may print new text, or `{"text": ..., "route": ...}`. Whatever goes
wrong (exit code, timeout, bad output), the original text is used.

Windows port: `~/.config/murmur/hooks/post-transcribe` may be a `.exe`, `.cmd`, `.bat`, `.ps1` or `.py` file;
the matching interpreter is used automatically. Timeouts kill the whole process tree with `taskkill /T`.
"""
from __future__ import annotations

import json
import os
import signal
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Iterator

HOOK_PATH = Path.home() / ".config" / "murmur" / "hooks" / "post-transcribe"
TIMEOUT_SEC = 15.0
# paste: as usual. murmur: save as a murmur, do not paste. none: the script took care of it, do not paste.
ROUTES = ("paste", "murmur", "none")
WINDOWS_HOOK_SUFFIXES = (".exe", ".cmd", ".bat", ".ps1", ".py")


def _candidate_paths(path: Path | None = None) -> Iterator[Path]:
    """The hook file(s) to try, in order. On Windows also accepts common script extensions."""
    base = path if path is not None else HOOK_PATH
    yield base
    if os.name == "nt":
        for suffix in WINDOWS_HOOK_SUFFIXES:
            yield base.with_name(base.name + suffix)


def _is_runnable(path: Path) -> bool:
    if not path.is_file():
        return False
    if os.name == "nt":
        # os.access(X_OK) is always true for existing files on Windows, so only trust known extensions.
        return path.suffix.lower() in WINDOWS_HOOK_SUFFIXES
    return os.access(path, os.X_OK)


def resolve_hook(path: Path | None = None) -> Path | None:
    for candidate in _candidate_paths(path):
        if _is_runnable(candidate):
            return candidate
    return None


def is_enabled(path: Path | None = None) -> bool:
    return resolve_hook(path) is not None


def parse_output(stdout: str, original: str) -> tuple[str, str]:
    """(text, route). Output without usable text keeps the original."""
    text, route = stdout, "paste"
    try:
        parsed = json.loads(stdout)
    except ValueError:
        parsed = None
    if isinstance(parsed, dict) and ("text" in parsed or "route" in parsed):
        text = parsed.get("text")
        text = text if isinstance(text, str) else ""
        if parsed.get("route") in ROUTES:
            route = parsed["route"]
    text = text.rstrip("\r\n")
    # Output that is not valid UTF-8 decodes to U+FFFD only; treat that as unusable, like empty output.
    if not text.strip() or not text.replace("\ufffd", "").strip():
        return original, route
    return text, route


def _command_for(path: Path) -> list[str]:
    if os.name != "nt":
        return [str(path)]
    suffix = path.suffix.lower()
    if suffix == ".py":
        return [sys.executable, str(path)]
    if suffix == ".ps1":
        return ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(path)]
    if suffix in (".cmd", ".bat"):
        return [os.environ.get("COMSPEC", "cmd.exe"), "/d", "/c", str(path)]
    return [str(path)]


def _kill_tree(proc: subprocess.Popen[bytes]) -> None:
    """Stop the script and anything it started. POSIX: process group. Windows: taskkill /T."""
    try:
        if os.name == "nt":
            subprocess.run(
                ["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                capture_output=True,
                timeout=5,
            )
        else:
            os.killpg(proc.pid, signal.SIGKILL)
    except (ProcessLookupError, PermissionError, OSError, subprocess.SubprocessError):
        pass
    for pipe in (proc.stdin, proc.stdout, proc.stderr):
        if pipe is not None:
            try:
                pipe.close()
            except OSError:
                pass
    try:
        proc.wait(timeout=2)
    except subprocess.TimeoutExpired:
        try:
            proc.kill()
        except OSError:
            pass


def _spawn(cmd: list[str]) -> subprocess.Popen[bytes]:
    kwargs: dict[str, Any] = {
        "stdin": subprocess.PIPE,
        "stdout": subprocess.PIPE,
        "stderr": subprocess.PIPE,
        "cwd": str(Path.home()),
    }
    if os.name == "nt":
        # Own process group so a timeout can stop child processes too; no console window flash.
        kwargs["creationflags"] = getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0) | getattr(
            subprocess, "CREATE_NO_WINDOW", 0
        )
    else:
        kwargs["start_new_session"] = True
    return subprocess.Popen(cmd, **kwargs)


def run(
    payload: dict[str, Any], path: Path | None = None, timeout_s: float | None = None
) -> tuple[str, dict[str, Any] | None]:
    """(text to use, report). The report is None when there is no script."""
    original = str(payload["text"])
    hook = resolve_hook(path)
    if hook is None:
        return original, None
    timeout_s = TIMEOUT_SEC if timeout_s is None else timeout_s
    started = time.perf_counter()
    text, route, error = original, "paste", None
    try:
        proc = _spawn(_command_for(hook))
        try:
            stdout, stderr = proc.communicate(json.dumps(payload, ensure_ascii=False).encode(), timeout=timeout_s)
        except BaseException:
            _kill_tree(proc)
            raise
        if proc.returncode != 0:
            error = f"exit {proc.returncode}: {stderr.decode('utf-8', 'replace').strip()[-200:]}"
        else:
            text, route = parse_output(stdout.decode("utf-8", "replace"), original)
    except subprocess.TimeoutExpired:
        error = f"timed out after {timeout_s:g} s"
    except (OSError, ValueError) as exc:
        error = str(exc)[:200]
    report: dict[str, Any] = {
        "route": route,
        "changed": text != original,
        "ms": round((time.perf_counter() - started) * 1000, 1),
        "error": error,
    }
    if error:
        print(f"[post-transcribe] kept the original text: {error}", flush=True)
    return text, report
