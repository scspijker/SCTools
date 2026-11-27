from __future__ import annotations
from copy import deepcopy
from datetime import datetime, timezone
from html.parser import HTMLParser
import json
import re
from urllib.error import HTTPError, URLError
from .names import MANUFACTURERS, key
from .http import fetch

CATALOG_URL = "https://robertsspaceindustries.com/ship-matrix/index"

LOANER_URL = "https://support.robertsspaceindustries.com/hc/en-us/articles/360003093114-Loaner-Ship-Matrix"

ARTICLE_URL = "https://support.robertsspaceindustries.com/api/v2/help_center/en-us/articles/360003093114.json"

INCLUDED_URL = "https://support.robertsspaceindustries.com/hc/en-us/articles/4408770370455-Included-Vessels-Snub-Fighters-and-Rovers"

INCLUDED_ARTICLE_URL = "https://support.robertsspaceindustries.com/api/v2/help_center/en-us/articles/4408770370455.json"

class Tables(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tables, self.rows, self.row, self.cell = [], None, None, None

    def handle_starttag(self, tag, attrs):
        if tag == "table":
            self.rows = []
        elif tag == "tr" and self.rows is not None:
            self.row = []
        elif tag in ("td", "th") and self.row is not None:
            self.cell = []
        elif tag in ("br", "p", "div") and self.cell is not None:
            self.cell.append(" ")

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self.cell is not None:
            self.row.append(" ".join("".join(self.cell).split()))
            self.cell = None
        elif tag == "tr" and self.row is not None:
            self.rows.append(self.row)
            self.row = None
        elif tag == "table" and self.rows is not None:
            self.tables.append(self.rows)
            self.rows = None

def parse_loaners(html: str) -> list[dict]:
    parser = Tables()
    parser.feed(html)
    for table in parser.tables:
        start = next((i for i, row in enumerate(table)
                      if len(row) == 2 and key(row[0]) == "yourship"
                      and key(row[1]) == "ourloaners"), None)
        if start is None:
            continue
        rows = []
        for row in table[start + 1:]:
            if len(row) != 2 or not row[0] or not row[1]:
                raise ValueError("Unexpected loaner table row; keeping the previous data")
            loaners = [s.strip() for s in row[1].split(",") if s.strip()]
            if not loaners:
                raise ValueError("Empty loaner list; keeping the previous data")
            rows.append({"ship": row[0], "loaners": loaners})
        if rows:
            return rows
    raise ValueError("RSI loaner table not found; the page format may have changed")

def parse_included(html: str) -> list[dict]:
    parser = Tables()
    parser.feed(html)

    def clean(name: str) -> str:
        # Footnotes and temporary replacements describe the entitlement, not
        # the included model: G12* (currently Cyclone) is a G12 entitlement.
        return re.sub(r"\s*\([^)]*\)", "", name).replace("*", "").strip()

    for table in parser.tables:
        start = next((i for i, row in enumerate(table)
                      if len(row) == 2 and key(row[0]) == "parentship"
                      and key(row[1]) in {"includedvessel", "includedvessels"}), None)
        if start is None:
            continue
        rows = []
        for row in table[start + 1:]:
            if len(row) != 2:
                raise ValueError("Unexpected included-vessel table row; keeping previous data")
            parent = clean(row[0])
            vessels = [clean(name) for name in row[1].split(",")]
            if not parent or not vessels or not all(vessels):
                raise ValueError("Empty included-vessel table entry; keeping previous data")
            rows.append({"ship": parent, "vessels": vessels})
        if rows:
            return rows
    raise ValueError("RSI included-vessel table not found; the page format may have changed")

def parse_catalog(payload) -> list[dict]:
    rows = payload.get("data") if isinstance(payload, dict) else payload
    if not isinstance(rows, list) or not rows:
        raise ValueError("Expected a nonempty RSI ship-matrix data array")
    result = []
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get("name"), str) or not row["name"].strip():
            raise ValueError("Invalid ship-matrix entry")
        status = row.get("production_status")
        if not isinstance(status, str):
            raise ValueError("Ship-matrix entry lacks production_status")
        normalized = key(status)
        readiness = (True if normalized == "flightready" else False if normalized in {
            "inconcept", "concept", "inproduction", "underconstruction", "hangarready",
            "longtermproduction", "activeproduction", "indesign", "indevelopment",
        } else None)
        manufacturer = row.get("manufacturer") or {}
        if isinstance(manufacturer, dict):
            manufacturer = manufacturer.get("name", "")
        maker = MANUFACTURERS.get(str(manufacturer), str(manufacturer))
        name = row["name"].strip()
        display = f"{maker} {name}" if maker and not name.casefold().startswith(maker.casefold() + " ") else name
        result.append({"name": name, "display": display, "flight_ready": readiness,
                       "production_status": status, "type": deepcopy(row.get("type")),
                       "focus": deepcopy(row.get("focus"))})
    if not any(row["flight_ready"] is True for row in result):
        raise ValueError("Ship matrix contains no recognised flight-ready entries")
    return result

def fetch_article(json_url: str, page_url: str, timeout: float, getter) -> tuple[str, str]:
    try:
        article = json.loads(getter(json_url, timeout))["article"]
        body = article["body"]
        if not isinstance(body, str):
            raise ValueError("Article body must be HTML text")
        return body, article.get("updated_at", "unknown")
    except (OSError, ValueError, KeyError, TypeError, URLError) as exc:
        # A fallback URL must not circumvent an outstanding rate limit.
        if isinstance(exc, HTTPError) and exc.code == 429:
            raise
        return getter(page_url, timeout).decode("utf-8"), "see source page"

def fetch_snapshot(timeout: float, getter=None) -> tuple[dict, list[str]]:
    """Fetch every public source into a new candidate snapshot."""
    if getter is None:
        getter = fetch
    result, errors = {}, []
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    try:
        ships = parse_catalog(json.loads(getter(CATALOG_URL, timeout)))
        result["catalog"] = {"source": CATALOG_URL, "checked_at": now, "seed": False, "ships": ships}
    except (OSError, ValueError, URLError) as exc:
        errors.append(f"Ship-status refresh failed: {exc}")
    for cache_key, label, json_url, page_url, parse in (
        ("loaner_matrix", "Loaner", ARTICLE_URL, LOANER_URL, parse_loaners),
        ("included_vessels", "Included-vessel", INCLUDED_ARTICLE_URL, INCLUDED_URL, parse_included),
    ):
        try:
            body, updated = fetch_article(json_url, page_url, timeout, getter)
            result[cache_key] = {"source": page_url, "checked_at": now,
                                 "updated_at": updated, "partial": False, "rows": parse(body)}
        except (OSError, ValueError, URLError) as exc:
            errors.append(f"{label} refresh failed: {exc}")
    return result, errors
