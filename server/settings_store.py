"""Shared reader for the server's settings.json (keys, ASR choice, punctuation style, integrations).

Kept in its own module so gatekeeper.py and asr_cloud.py can read API keys saved from the app UI
without importing server.py (which imports them).
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any


def settings_path() -> Path:
    explicit = os.environ.get("MURMUR_SETTINGS_PATH") or os.environ.get("SETTINGS_PATH")
    if explicit:
        return Path(explicit)
    data_dir = Path(os.environ.get("PERSONAL_INPUT_DIR", str(Path.home() / "personal-input")))
    return data_dir / "settings.json"


def read_settings() -> dict[str, Any]:
    path = settings_path()
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def setting_str(key: str) -> str:
    """A string setting, or "" when missing/not a string."""
    value = read_settings().get(key)
    return value.strip() if isinstance(value, str) else ""
