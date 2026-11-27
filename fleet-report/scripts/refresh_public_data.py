#!/usr/bin/env python3
"""Refresh the public RSI snapshot shipped with the static app."""
from __future__ import annotations

import argparse
import math
from pathlib import Path
import sys

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if __name__ == "__main__" and not __package__:
    sys.path.insert(0, str(PROJECT_ROOT))

from rsi_data.cache import PUBLIC_SNAPSHOT_PATH, validate_snapshot, write_json
from rsi_data.public_data import fetch_snapshot


def main(argv=None, *, project_root: Path = PROJECT_ROOT) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--timeout", type=float, default=15, help="Seconds per HTTP request (default 15)")
    args = parser.parse_args(argv)
    if not math.isfinite(args.timeout) or args.timeout <= 0:
        parser.error("--timeout must be finite and positive")

    path = project_root / PUBLIC_SNAPSHOT_PATH
    # Build from scratch so a failed source cannot be carried into the release.
    candidate, warnings = fetch_snapshot(args.timeout)
    if warnings:
        for warning in warnings:
            print(f"Error: {warning}", file=sys.stderr)
        print(f"Snapshot unchanged at {path}. Check the source errors and retry.", file=sys.stderr)
        return 2

    invalid = validate_snapshot(candidate)
    if invalid:
        print(f"Error: Incomplete snapshot ({', '.join(sorted(invalid))}). "
              f"Snapshot unchanged at {path}. Check the source data and retry.", file=sys.stderr)
        return 2

    try:
        write_json(path, candidate)
    except OSError as exc:
        print(f"Error: Could not write snapshot at {path}: {exc}", file=sys.stderr)
        return 2
    print(f"Updated {path}. Review the snapshot diff before deploying.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
