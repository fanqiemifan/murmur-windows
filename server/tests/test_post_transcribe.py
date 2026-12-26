import os
import sys
import time

import pytest

import post_transcribe

IS_WINDOWS = os.name == "nt"
HOOK_BASE = "post-transcribe"


@pytest.fixture
def hook(tmp_path):
    """Write a hook script. Windows resolves post-transcribe(.exe|.cmd|.bat|.ps1|.py)."""

    def write(script: str, mode: int = 0o755):
        base = tmp_path / HOOK_BASE
        if IS_WINDOWS:
            path = tmp_path / (HOOK_BASE + ".py")
            path.write_text(script, encoding="utf-8")
        else:
            path = base
            path.write_text(script, encoding="utf-8")
            path.chmod(mode)
        return base

    return write


def run(path, text="原来的文字", **kwargs):
    return post_transcribe.run({"text": text, "raw_text": "raw", "app": "Terminal"}, path, **kwargs)


def py(script: str) -> str:
    return script


def test_missing_or_not_executable_hook_does_nothing(hook, tmp_path):
    assert run(tmp_path / "nothing") == ("原来的文字", None)
    if IS_WINDOWS:
        # Unknown extensions are ignored on Windows (os.access(X_OK) is meaningless there).
        (tmp_path / "post-transcribe.txt").write_text("print('x')", encoding="utf-8")
        assert run(tmp_path / "post-transcribe.txt") == ("原来的文字", None)
    else:
        assert run(hook("#!/bin/sh\necho changed\n", 0o644)) == ("原来的文字", None)


def test_hook_reads_json_and_rewrites_the_text(hook):
    path = hook("import json, sys\nd = json.load(sys.stdin)\nprint(d['text'] + '|' + d['app'])\n")
    text, report = run(path)
    assert text == "原来的文字|Terminal"
    assert (report["changed"], report["route"], report["error"]) == (True, "paste", None)


def test_hook_that_ignores_stdin_still_works_with_a_long_text(hook):
    long_text = "字" * 200_000
    assert run(hook("print('short')\n"), long_text)[0] == "short"


@pytest.mark.parametrize(
    ("stdout", "expected"),
    [
        ("new\nlines\n", ("new\nlines", "paste")),
        ("", ("old", "paste")),
        (" \n", ("old", "paste")),
        ('{"text": "new", "route": "murmur"}', ("new", "murmur")),
        ('{"route": "none"}', ("old", "none")),
        ('{"text": "", "route": "nonsense"}', ("old", "paste")),
        ('{"text": 5}', ("old", "paste")),
        ('{"port": 8765}', ('{"port": 8765}', "paste")),  # dictated JSON is text
        ("42", ("42", "paste")),
    ],
)
def test_output(stdout, expected):
    assert post_transcribe.parse_output(stdout, "old") == expected


def test_failures_keep_the_original(hook):
    for script in (
        "import sys\nprint('half')\nprint('broken', file=sys.stderr)\nsys.exit(3)\n",
        "def broken(:\n",
    ):
        text, report = run(hook(script))
        assert text == "原来的文字"
        assert report["error"] and report["route"] == "paste" and not report["changed"]
    # Output that is not UTF-8 decodes to U+FFFD only: unusable, so the original is kept.
    text, report = run(hook("import sys\nsys.stdout.buffer.write(b'\xff\xfe')\n"))
    assert text == "原来的文字" and not report["changed"] and report["route"] == "paste"


def test_timeout_keeps_the_original(hook):
    path = hook("import time\nprint('partial', flush=True)\ntime.sleep(60)\n")
    started = time.monotonic()
    text, report = run(path, timeout_s=1)
    assert time.monotonic() - started < 6
    assert text == "原来的文字" and "timed out" in report["error"]


@pytest.mark.skipif(not IS_WINDOWS, reason="Windows-specific script resolution")
def test_windows_script_extensions(tmp_path):
    cmd = tmp_path / "post-transcribe.cmd"
    cmd.write_text("@echo off\r\nmore > nul\r\necho from-cmd\r\n", encoding="utf-8")
    text, report = post_transcribe.run({"text": "old", "raw_text": "raw", "app": "X"}, tmp_path / "post-transcribe")
    assert text == "from-cmd" and report["changed"] and report["error"] is None
