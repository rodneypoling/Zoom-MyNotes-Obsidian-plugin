"""URL classification for the sync auth check. No browser required.

    python backend/tests/test_auth_url.py
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import config  # noqa: E402


def main() -> int:
    cases = [
        ("https://docs.zoom.us/recent", "app"),
        ("https://docs.zoom.us/notes?from=client", "app"),
        ("https://docs.zoom.us/notes/abc123", "app"),
        ("https://docs.zoom.us/doc/xyz", "app"),
        ("https://zoom.us/signin?branding=false", "signin"),
        ("https://docs.zoom.us/oauth/authorize", "signin"),
        ("https://example.com/recent", "other"),
        ("https://docs.zoom.us/", "other"),
        ("", "other"),
    ]
    failed = 0
    for url, want in cases:
        got = config.classify_auth_url(url)
        if got != want:
            print(f"FAIL {url!r}: got {got!r}, want {want!r}")
            failed += 1
        else:
            print(f"  ok {want:7} {url or '(empty)'}")
    if failed:
        print(f"FAIL {failed}")
        return 1
    print("PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
