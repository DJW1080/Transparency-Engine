"""Check actual browser banners separately from installer selection."""
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch

from tools.windows import ARCHIVES, EDGE_159, prepare, verify_version


class BrowserVersionTests(unittest.TestCase):
    @patch.dict("os.environ", {"ProgramFiles(x86)": "runner"})
    @patch("tools.windows.fetch")
    @patch("tools.windows.subprocess.run")
    def test_reuse_only_the_exact_edge_build(self, run, fetch):
        run.return_value = subprocess.CompletedProcess([], 0, EDGE_159 + "\r\n")
        self.assertEqual(prepare("edge", "edge-159", Path("work")),
                         ("MSEDGE", Path("runner/Microsoft/Edge/Application/msedge.exe")))
        fetch.assert_not_called()
        self.assertEqual(run.call_count, 1)
        self.assertEqual(run.call_args.args[0][0], "powershell.exe")

    @patch.dict("os.environ", {"ProgramFiles(x86)": "runner"})
    @patch("tools.windows.fetch")
    @patch("tools.windows.subprocess.run")
    def test_other_versions_and_failed_lookups_use_the_checked_installer(self, run, fetch):
        for track, status, version in (("edge-159", 0, "159.0.4402.56"), ("edge-159", 1, EDGE_159),
                                       ("minimum", 0, EDGE_159)):
            with self.subTest(track=track, version=version):
                fetch.reset_mock()
                run.side_effect = ([subprocess.CompletedProcess([], status, version)] if track == "edge-159" else []) + [
                    subprocess.CompletedProcess([], 0)]
                prepare("edge", track, Path("work"))
                url, digest = ARCHIVES["edge" if track == "minimum" else "edge-159"]
                fetch.assert_called_once_with(url, Path("work/edge.msi"), digest)
                self.assertEqual(run.call_args.args[0][0], "msiexec.exe")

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
