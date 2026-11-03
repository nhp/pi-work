#!/usr/bin/env python3
"""Summarize personal router decisions from ~/.pi/agent/personal-router-log.jsonl.

Examples:
  python scripts/personal-routing-eval.py --tail 100
  python scripts/personal-routing-eval.py --since 2026-11-03T00:00:00Z
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from datetime import datetime
from pathlib import Path
from typing import Any

LOG_PATH = Path.home() / ".pi" / "agent" / "personal-router-log.jsonl"


def parse_ts(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        if value.endswith("Z"):
            value = value[:-1] + "+00:00"
        return datetime.fromisoformat(value)
    except ValueError:
        return None


def load_events(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    events: list[dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            try:
                events.append(json.loads(line))
            except json.JSONDecodeError:
                continue
    return events


def main() -> None:
    parser = argparse.ArgumentParser(description="Summarize personal router decisions")
    parser.add_argument("--tail", type=int, default=0, help="Show last N events (0 = all)")
    parser.add_argument(
        "--since",
        type=str,
        default=None,
        help="Only include events since ISO timestamp, e.g. 2026-11-03T00:00:00Z",
    )
    args = parser.parse_args()

    events = load_events(LOG_PATH)
    if not events:
        print(f"No log data found at {LOG_PATH}")
        return

    if args.since:
        since = parse_ts(args.since)
        if since is None:
            raise SystemExit(f"Invalid --since timestamp: {args.since!r}")
        events = [e for e in events if (ts := parse_ts(e.get("ts"))) is not None and ts >= since]

    if args.tail > 0:
        events = events[-args.tail :]

    if not events:
        print(f"No events found after {args.since or 'start'}")
        return

    reasons = Counter(e.get("reason", "unknown") for e in events)
    selected = Counter(e.get("selected", "unknown") for e in events)
    thinking = Counter(e.get("thinking", "unknown") for e in events)
    requested = Counter(e.get("requested", "unknown") for e in events)

    print(f"personal router log: {len(events)} events")
    print(f"log path: {LOG_PATH}")
    print()
    print("reasons:")
    for key, count in reasons.most_common():
        print(f"  {key}: {count}")
    print()
    print("selected models:")
    for key, count in selected.most_common():
        print(f"  {key}: {count}")
    print()
    print("thinking levels used:")
    for key, count in thinking.most_common():
        print(f"  {key}: {count}")
    print()
    print("requested thinking:")
    for key, count in requested.most_common():
        print(f"  {key}: {count}")
    print()
    print("recent entries:")
    for e in events[-10:]:
        print(json.dumps(e, separators=(",", ":"), ensure_ascii=False))


if __name__ == "__main__":
    main()
