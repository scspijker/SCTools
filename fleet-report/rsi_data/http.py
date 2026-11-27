from __future__ import annotations
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import re
import sys
from time import sleep
from urllib.error import HTTPError
from urllib.request import Request, urlopen

HTTP_MAX_ATTEMPTS = 3

HTTP_BACKOFF_SECONDS = 1

HTTP_MAX_BACKOFF_SECONDS = 60

def retry_after_seconds(value: str | None, now: datetime | None = None) -> float | None:
    if not isinstance(value, str):
        return None
    value = value.strip()
    if re.fullmatch(r"[0-9]+", value):
        return float(value)
    try:
        retry_at = parsedate_to_datetime(value)
        if retry_at.tzinfo is None:
            retry_at = retry_at.replace(tzinfo=timezone.utc)
        return max(0.0, (retry_at - (now or datetime.now(timezone.utc))).total_seconds())
    except (ValueError, TypeError, OverflowError):
        return None

def fetch(url: str, timeout: float) -> bytes:
    request = Request(url, headers={"User-Agent": "CCUGameScripts/1.0", "Accept": "application/json,text/html"})
    for attempt in range(HTTP_MAX_ATTEMPTS):
        try:
            with urlopen(request, timeout=timeout) as response:
                return response.read()
        except HTTPError as exc:
            exc.close()
            if exc.code != 429 or attempt == HTTP_MAX_ATTEMPTS - 1:
                raise
            delay = retry_after_seconds(exc.headers.get("Retry-After") if exc.headers else None)
            if delay is None:
                delay = HTTP_BACKOFF_SECONDS * 2 ** attempt
            if delay > HTTP_MAX_BACKOFF_SECONDS:
                print(f"Warning: HTTP 429 for {url}; Retry-After is {delay:.0f}s, longer than the {HTTP_MAX_BACKOFF_SECONDS}s retry limit. Deferring this source.", file=sys.stderr, flush=True)
                raise
            print(f"Warning: HTTP 429 for {url}; retrying in {delay:g}s (attempt {attempt + 2}/{HTTP_MAX_ATTEMPTS}).", file=sys.stderr, flush=True)
            sleep(delay)
