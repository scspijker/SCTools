from __future__ import annotations
import json
from datetime import datetime
from pathlib import Path
import tempfile

PUBLIC_SNAPSHOT_PATH = Path("web/data/ship-data.json")

PUBLIC_SOURCES = ("catalog", "loaner_matrix", "included_vessels")

def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8-sig"))

def write_json(path: Path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = None
    try:
        with tempfile.NamedTemporaryFile("w", dir=path.parent, encoding="utf-8", delete=False) as f:
            temp = Path(f.name)
            json.dump(data, f, indent=2, ensure_ascii=False)
            f.write("\n")
        temp.replace(path)
    finally:
        if temp is not None:
            temp.unlink(missing_ok=True)


def validate_snapshot(data: dict) -> set[str]:
    """Return sources that are missing or incomplete in a candidate snapshot."""
    invalid = set()
    for source in PUBLIC_SOURCES:
        section = data.get(source)
        if not isinstance(section, dict):
            invalid.add(source)
            continue
        entries = section.get("ships" if source == "catalog" else "rows")
        if (not isinstance(entries, list) or not entries or section.get("seed") or section.get("partial")
                or (source == "catalog" and not all(isinstance(row, dict) and "type" in row and "focus" in row for row in entries))):
            invalid.add(source)
            continue
        try:
            datetime.fromisoformat(section["checked_at"].replace("Z", "+00:00"))
        except (KeyError, AttributeError, TypeError, ValueError):
            invalid.add(source)
    return invalid
