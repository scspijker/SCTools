import contextlib
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from urllib.error import HTTPError, URLError
from unittest.mock import MagicMock, call, patch

from rsi_data import cache as cache_module, http, public_data
from rsi_data import http as http_module

FIXTURES = Path(__file__).parent / "fixtures"
INCLUDED_ARTICLE = {"article": {"body": '<table><tr><th>Parent Ship</th><th>Included Vessel</th></tr><tr><td>600i Explorer</td><td>G12* (currently Cyclone)</td></tr></table>', "updated_at": "2026-10-20"}}

class TestSupport(unittest.TestCase):
    def setUp(self):
        self.data = cache_module.load_json(FIXTURES / "ship-data.json")

    def public_response(self, url, timeout):
        if url == public_data.CATALOG_URL:
            return json.dumps({"data": [{"name": row["name"],
                "production_status": "flight-ready" if row["flight_ready"] else "in-concept",
                "type": row.get("type"), "focus": row.get("focus")}
                for row in self.data["catalog"]["ships"]]}).encode()
        if url == public_data.INCLUDED_ARTICLE_URL:
            return json.dumps(INCLUDED_ARTICLE).encode()
        if url == public_data.ARTICLE_URL:
            html = '<table><tr><th>YOUR SHIP</th><th>OUR LOANER(S)</th></tr>'
            html += ''.join(f"<tr><td>{row['ship']}</td><td>{', '.join(row['loaners'])}</td></tr>"
                            for row in self.data["loaner_matrix"]["rows"])
            return json.dumps({"article": {"body": html + '</table>'}}).encode()
        raise AssertionError(f"Unexpected HTTP request: {url}")

