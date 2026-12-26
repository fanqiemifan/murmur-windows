"""Cross-platform replacement for the upstream ./murmur-asr bash script.

Usage:
  python murmur_asr.py status
  python murmur_asr.py local
  python murmur_asr.py cloud [openrouter|cohere]
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request

URL = f"http://127.0.0.1:{os.environ.get('PORT', '8765')}/v1/settings/asr"


def call(body: dict | None = None) -> dict:
    data = None if body is None else json.dumps(body).encode("utf-8")
    req = urllib.request.Request(URL, data=data, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=10) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main(argv: list[str]) -> int:
    action = argv[1] if len(argv) > 1 else "status"
    try:
        if action == "status":
            print(json.dumps(call(), ensure_ascii=False))
        elif action == "local":
            print(json.dumps(call({"backend": "local"}), ensure_ascii=False))
        elif action == "cloud":
            body: dict = {"backend": "cloud"}
            if len(argv) > 2:
                body["cloud_provider"] = argv[2]
            print(json.dumps(call(body), ensure_ascii=False))
        else:
            print(__doc__.strip())
            return 1
    except urllib.error.HTTPError as exc:
        print(f"HTTP {exc.code}: {exc.read().decode('utf-8', 'replace')[:300]}", file=sys.stderr)
        return 1
    except Exception as exc:
        print(f"Cannot reach the Murmur server at {URL}: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
