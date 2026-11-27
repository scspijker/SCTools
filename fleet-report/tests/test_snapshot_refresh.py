from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import call, patch
from urllib.error import URLError

from rsi_data import cache, public_data
from helpers import FIXTURES, TestSupport
from scripts import refresh_public_data


class SnapshotRefreshTests(TestSupport):
    def test_invalid_candidate_keeps_snapshot_unchanged(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            snapshot = root / cache.PUBLIC_SNAPSHOT_PATH
            snapshot.parent.mkdir(parents=True)
            snapshot.write_bytes(b"previous snapshot")
            with patch.object(refresh_public_data, "fetch_snapshot", return_value=({}, [])):
                with redirect_stdout(StringIO()), redirect_stderr(StringIO()):
                    status = refresh_public_data.main([], project_root=root)
            self.assertEqual(status, 2)
            self.assertEqual(snapshot.read_bytes(), b"previous snapshot")

    def test_failed_atomic_replace_keeps_snapshot_and_removes_temporary_file(self):
        with TemporaryDirectory() as tmp:
            snapshot = Path(tmp) / "ship-data.json"
            snapshot.write_bytes(b"previous snapshot")
            with patch.object(Path, "replace", side_effect=OSError("write failed")):
                with self.assertRaisesRegex(OSError, "write failed"):
                    cache.write_json(snapshot, {"catalog": {}})
            self.assertEqual(snapshot.read_bytes(), b"previous snapshot")
            self.assertEqual(list(snapshot.parent.iterdir()), [snapshot])

    def test_success_publishes_all_three_sources_without_exports(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            snapshot = root / cache.PUBLIC_SNAPSHOT_PATH
            snapshot.parent.mkdir(parents=True)
            snapshot.write_bytes(b"previous snapshot")
            with patch.object(public_data, "fetch", side_effect=self.public_response) as request:
                with redirect_stdout(StringIO()):
                    status = refresh_public_data.main(["--timeout", "2"], project_root=root)

            self.assertEqual(status, 0)
            self.assertEqual(request.call_args_list, [
                call(public_data.CATALOG_URL, 2),
                call(public_data.ARTICLE_URL, 2),
                call(public_data.INCLUDED_ARTICLE_URL, 2),
            ])
            published = cache.load_json(snapshot)
            self.assertEqual(set(published), set(cache.PUBLIC_SOURCES))
            self.assertFalse(cache.validate_snapshot(published))

    def test_unavailable_or_invalid_source_leaves_previous_snapshot_intact(self):
        for failure in ("unavailable", "invalid"):
            def response(url, timeout):
                if url == public_data.INCLUDED_ARTICLE_URL and failure == "invalid":
                    return b'{"article": {"body": "<p>No included vessels table</p>"}}'
                if url in (public_data.INCLUDED_ARTICLE_URL, public_data.INCLUDED_URL):
                    raise URLError("source offline")
                return self.public_response(url, timeout)

            with self.subTest(failure=failure), TemporaryDirectory() as tmp:
                root = Path(tmp)
                snapshot = root / cache.PUBLIC_SNAPSHOT_PATH
                snapshot.parent.mkdir(parents=True)
                original = (FIXTURES / "report-cache.json").read_bytes()
                snapshot.write_bytes(original)
                stderr = StringIO()
                with patch.object(public_data, "fetch", side_effect=response):
                    with redirect_stdout(StringIO()), redirect_stderr(stderr):
                        status = refresh_public_data.main([], project_root=root)

                self.assertEqual(status, 2)
                self.assertIn("Included-vessel refresh failed", stderr.getvalue())
                self.assertIn("Snapshot unchanged", stderr.getvalue())
                self.assertEqual(snapshot.read_bytes(), original)
