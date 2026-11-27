from helpers import *


class HttpTests(TestSupport):
    def test_retry_after_supports_seconds_and_http_dates(self):
        now = datetime(2026, 11, 27, 12, tzinfo=timezone.utc)
        self.assertEqual(http.retry_after_seconds("3", now), 3)
        self.assertEqual(http.retry_after_seconds("0", now), 0)
        self.assertEqual(http.retry_after_seconds(format_datetime(now + timedelta(seconds=20), usegmt=True), now), 20)
        self.assertEqual(http.retry_after_seconds(format_datetime(now - timedelta(seconds=20), usegmt=True), now), 0)
        for value in (None, "invalid", "-3", "1.5"):
            self.assertIsNone(http.retry_after_seconds(value, now))


    def test_http_429_retries_honour_retry_after_then_succeed(self):
        response = MagicMock()
        response.__enter__.return_value.read.return_value = b"public data"
        error = HTTPError(public_data.CATALOG_URL, 429, "Too Many Requests", {"Retry-After": "3"}, None)
        with patch.object(http_module, "urlopen", side_effect=[error, response]) as request, patch.object(http_module, "sleep") as pause, contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(http.fetch(public_data.CATALOG_URL, 5), b"public data")
        self.assertEqual(request.call_count, 2)
        pause.assert_called_once_with(3)


    def test_http_429_retries_back_off_and_stop_after_three_attempts(self):
        errors = [HTTPError(public_data.CATALOG_URL, 429, "Too Many Requests", {}, None) for _ in range(3)]
        with patch.object(http_module, "urlopen", side_effect=errors) as request, patch.object(http_module, "sleep") as pause, contextlib.redirect_stderr(io.StringIO()):
            with self.assertRaises(HTTPError):
                http.fetch(public_data.CATALOG_URL, 5)
        self.assertEqual(request.call_count, 3)
        self.assertEqual(pause.call_args_list, [call(1), call(2)])


    def test_long_retry_after_defers_instead_of_retrying_early_and_other_errors_do_not_retry(self):
        for code, headers in ((429, {"Retry-After": "120"}), (403, {})):
            with self.subTest(code=code):
                error = HTTPError(public_data.CATALOG_URL, code, "HTTP error", headers, None)
                with patch.object(http_module, "urlopen", side_effect=error) as request, patch.object(http_module, "sleep") as pause, contextlib.redirect_stderr(io.StringIO()):
                    with self.assertRaises(HTTPError):
                        http.fetch(public_data.CATALOG_URL, 5)
                self.assertEqual(request.call_count, 1)
                pause.assert_not_called()


    def test_rate_limited_article_does_not_use_html_fallback(self):
        error = HTTPError(public_data.ARTICLE_URL, 429, "Too Many Requests", {}, None)
        self.addCleanup(error.close)
        getter = MagicMock(side_effect=error)
        with self.assertRaises(HTTPError):
            public_data.fetch_article(public_data.ARTICLE_URL, public_data.LOANER_URL, 5, getter)
        getter.assert_called_once_with(public_data.ARTICLE_URL, 5)
