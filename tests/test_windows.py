"""Check actual browser banners separately from installer selection."""
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch

from tools.windows import ARCHIVES, EDGE_159, prepare, report, verify_stage12, verify_stage13, verify_stage14, verify_version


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
        for suffix in (" extension 0.14.0", ""):
            verify_version("edge", "edge-159", "Microsoft Edge 159.0.4402.55" + suffix + "\n")

    def test_observer_banners_do_not_excuse_a_wrong_extension(self):
        for suffix in ("0.13.0", "0.14.0-dev", "", "0.14.0 extra"):
            with self.subTest(suffix=suffix), self.assertRaises(ValueError):
                verify_version("firefox", "minimum", "Firefox 140.0\nFirefox 140.0 extension " + suffix)

    def test_stage12_requires_the_candidate_on_every_banner(self):
        browser = "Microsoft Edge " + EDGE_159
        candidate = browser + " extension 0.14.0"
        previous = browser + " extension 0.13.0"
        for banner in (previous, candidate + "\n" + previous, browser, candidate + "\n" + browser):
            with self.subTest(banner=banner), self.assertRaises(ValueError):
                verify_stage12("edge", "edge-159", banner + "\nVerified Stage 12 edge full comparison\n")

    def test_stage12_checks_identity_and_one_matching_result(self):
        for browser, track, banner, expected in (
                ("firefox", "minimum", "Firefox 140.0\nFirefox 140.0", "limited"),
                ("firefox", "document-id", "Firefox 153.0\nFirefox 153.0", "full"),
                ("firefox", "current", "Firefox 162.0", "full"),
                ("chrome", "minimum", "Chromium 145.0.7632.117", "full"),
                ("edge", "edge-159", "Microsoft Edge " + EDGE_159, "full")):
            header = banner + " extension 0.14.0\n"
            result = f"Verified Stage 12 {browser} {expected} comparison\n"
            wrong = result.replace(expected, "limited" if expected == "full" else "full")
            verify_stage12(browser, track, header + result)
            for log in (header, header + wrong, header + result + wrong, header + result.replace(browser, "other"),
                        banner + "\n" + result, header.replace("0.14.0", "0.13.0") + result):
                with self.subTest(log=log), self.assertRaises(ValueError):
                    verify_stage12(browser, track, log)

    def test_stage13_requires_one_installed_candidate_and_one_matching_result(self):
        for browser, track, banner in (("firefox", "minimum", "Firefox 140.0"),
                                       ("firefox", "document-id", "Firefox 153.0"),
                                       ("chrome", "current", "Chromium 151.0"),
                                       ("edge", "minimum", "Microsoft Edge 145.0.3800.97"),
                                       ("edge", "edge-159", "Microsoft Edge " + EDGE_159)):
            launcher = banner + "\n" if browser == "firefox" else ""
            installed = banner + " extension 0.14.0\n"
            header = launcher + installed
            previous = installed.replace("0.14.0", "0.13.0")
            result = f"Verified Stage 13 {browser} saved destination search\n"
            wrong = result.replace(browser, "other")
            verify_stage13(browser, track, header + result)
            for log in (header, header + wrong, header + result + result, header + result + wrong,
                        header + f"Verified Stage 12 {browser} full comparison\n",
                        result, banner + "\n" + result, launcher + previous + result,
                        header + previous + result, header + installed + result, header + banner + "\n" + result):
                with self.subTest(log=log), self.assertRaises(ValueError):
                    verify_stage13(browser, track, log)

    def test_guided_check_requires_its_own_browser_and_installed_candidate(self):
        header = "Chromium 151.0 extension 0.14.0\n"
        result = "Verified Stage 14 chrome destination investigation and guided undo\n"
        verify_stage14("chrome", "current", header + result)
        for log in (header, result, header + result*2, header + result.replace("chrome", "edge"),
                    header.replace("0.14.0", "0.13.0") + result, header + result.replace("14", "13")):
            with self.subTest(log=log), self.assertRaises(ValueError):
                verify_stage14("chrome", "current", log)

    @patch("builtins.print")
    def test_diagnostics_are_exact_public_categories(self, output):
        labels = ("Stage 12 future lead controls period 2 1ms",
                  "Stage 12 future lead injected over20ms",
                  "Stage 12 future lead shop period 3 2-5ms",
                  "Stage 12 future lead empty period 1 6-20ms",
                  "Observer fixture inline pass 0 setup",
                  "Observer fixture fetch pass 2 query",
                  "Observer fixture status pass 3 otherEncoding",
                  "Observer fixture operation pass 1 digest",
                  "Observer fixture incomplete pass 0 setup",
                  "Observer fixture report pass 0 setup",
                  "Observer fixture invalid pass 0 setup")
        for line in labels:
            report(line)
            output.assert_called_once_with(line, flush=True)
            output.reset_mock()
            for private in (" 1797201234567", " me@example.test", " https://example.test", "\nError: private"):
                report(line + private)
                output.assert_not_called()
        for line in ("Stage 12 future lead shop period 3 12345678ms",
                     "Observer fixture error pass 1 post", "Observer fixture fetch pass 4 post",
                     "Observer fixture status pass 1 secret", "Observer fixture invalid pass 1 query"):
            report(line)
        output.assert_not_called()

    @patch("builtins.print")
    def test_public_report_only_forwards_known_milestones(self, output):
        for line in ("Observer failure page timeout private", "History save private",
                     "Verified Stage 14 chrome destination investigation and guided undo private",
                     "Verified Stage 13 private saved destination search",
                     "Verified Stage 13 edge saved destination search with private data",
                     "Verified Stage 12 edge full comparison with private data", "Testing example.com",
                     "Testing Stage 12 real timing warning private", "Verified a secret"):
            report(line)
        output.assert_not_called()
        for line in ("Observer failure page timeout", "History save stored",
                     "Verified worker termination followed by immediate restart.",
                     "Verified Stage 14 chrome destination investigation and guided undo",
                     "Verified Stage 13 edge saved destination search", "Testing AABBA query",
                     "Testing Stage 12 real timing warning future", "Testing injected timing warning.",
                     "Testing real timing warning."):
            output.reset_mock()
            report(line)
            output.assert_called_once_with(line, flush=True)

    def test_pinned_job_rejects_substitutes_and_mixed_runs(self):
        for banner in ("Microsoft Edge 158.0.4370.61", "Microsoft Edge 159.0.4402.56",
                       "Chromium 159.0.4402.55", "Microsoft Edge 145.0.3800.97",
                       "Microsoft Edge 159.0.4402.55\nMicrosoft Edge 158.0.4370.61", ""):
            with self.subTest(banner=banner), self.assertRaises(ValueError):
                verify_version("edge", "edge-159", banner)

    def test_existing_tracks_keep_their_version_boundaries(self):
        verify_version("edge", "current", "Microsoft Edge 158.0.4370.61")
        verify_version("chrome", "minimum", "Chromium 145.0.7632.117 extension 0.14.0")
        verify_version("firefox", "document-id", "Firefox 153.0")
        for browser, track, banner in (("edge", "current", "Microsoft Edge 144.0"),
                                       ("edge", "current", "Chromium 159.0.8154.107"),
                                       ("chrome", "minimum", "Chromium 146.0"),
                                       ("firefox", "document-id", "Firefox 140.0")):
            with self.subTest(banner=banner), self.assertRaises(ValueError):
                verify_version(browser, track, banner)
