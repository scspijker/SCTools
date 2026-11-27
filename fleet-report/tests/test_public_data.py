from helpers import *


class PublicDataTests(TestSupport):
    def test_loaner_html(self):
        html = '<table><tr><td>unrelated</td></tr></table><table><tr><th>YOUR SHIP</th><th>OUR LOANER(S)</th></tr><tr><td><p>Arrastra</p></td><td>Mole,&nbsp;<a>Arrow</a></td></tr></table>'
        self.assertEqual(public_data.parse_loaners(html), [{"ship": "Arrastra", "loaners": ["Mole", "Arrow"]}])
        with self.assertRaises(ValueError):
            public_data.parse_loaners("<html>Cloudflare challenge</html>")


    def test_included_html_preserves_entitlements_and_excludes_replacements(self):
        html = '<table><tr><th>Parent Ship</th><th>Included Vessel</th></tr><tr><td>600i Explorer</td><td>G12* (currently Cyclone)</td></tr><tr><td>Javelin*</td><td>MPUV-Cargo</td></tr><tr><td>Carrack</td><td>C8 Pisces, URSA Rover</td></tr></table>'
        self.assertEqual(public_data.parse_included(html), [
            {"ship": "600i Explorer", "vessels": ["G12"]},
            {"ship": "Javelin", "vessels": ["MPUV-Cargo"]},
            {"ship": "Carrack", "vessels": ["C8 Pisces", "URSA Rover"]},
        ])
        with self.assertRaises(ValueError):
            public_data.parse_included("<html>Invalid response</html>")


    def test_successful_refresh_preserves_public_model_details(self):
        data, errors = public_data.fetch_snapshot(1, self.public_response)
        self.assertFalse(errors)
        self.assertIn("type", data["catalog"]["ships"][0])
        self.assertIn("focus", data["catalog"]["ships"][0])
        self.assertEqual(data["included_vessels"]["rows"], [{"ship": "600i Explorer", "vessels": ["G12"]}])

    def test_article_falls_back_to_html(self):
        def getter(url, timeout):
            if url == public_data.ARTICLE_URL:
                raise URLError("unavailable")
            return b"<p>fallback</p>"
        body, updated = public_data.fetch_article(public_data.ARTICLE_URL, public_data.LOANER_URL, 1, getter)
        self.assertEqual((body, updated), ("<p>fallback</p>", "see source page"))
