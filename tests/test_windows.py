"""Check actual browser banners separately from installer selection."""
import unittest

from tools.windows import verify_version


class BrowserVersionTests(unittest.TestCase):
    def test_exact_build_in_extension_and_observer(self):
        for suffix in (" extension 0.11.0", ""):
            verify_version("edge", "edge-159", "Microsoft Edge 159.0.4402.55" + suffix + "\n")

    def test_pinned_job_rejects_substitutes_and_mixed_runs(self):
        for banner in ("Microsoft Edge 158.0.4370.61", "Microsoft Edge 159.0.4402.56",
                       "Chromium 159.0.4402.55", "Microsoft Edge 145.0.3800.97",
                       "Microsoft Edge 159.0.4402.55\nMicrosoft Edge 158.0.4370.61", ""):
            with self.subTest(banner=banner), self.assertRaises(ValueError):
                verify_version("edge", "edge-159", banner)

    def test_existing_tracks_keep_their_version_boundaries(self):
        verify_version("edge", "current", "Microsoft Edge 158.0.4370.61")
        verify_version("chrome", "minimum", "Chromium 145.0.7632.117 extension 0.11.0")
        verify_version("firefox", "document-id", "Firefox 153.0")
        for browser, track, banner in (("edge", "current", "Microsoft Edge 144.0"),
                                       ("edge", "current", "Chromium 159.0.8154.107"),
                                       ("chrome", "minimum", "Chromium 146.0"),
                                       ("firefox", "document-id", "Firefox 140.0")):
            with self.subTest(banner=banner), self.assertRaises(ValueError):
                verify_version(browser, track, banner)
