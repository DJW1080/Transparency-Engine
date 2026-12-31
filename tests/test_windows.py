"""Check actual browser banners separately from installer selection."""
from contextlib import nullcontext, redirect_stdout
from io import StringIO
from pathlib import Path
import subprocess
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from tools.windows import (ARCHIVES, EDGE_159, check_observer, prepare, report, run, verify_digest_recovery,
                           verify_repeats, verify_stage12, verify_stage13, verify_stage14, verify_version)

CANDIDATE = "2.0.1"
PREVIOUS = "2.0.0"
FRESH_PROFILE = "Verified Stage 12 fresh browser profile before controls."
QUIET_RESTART = "Verified Stage 12 quiet restart after injected 1ms lead."


class ObserverReplayTests(unittest.TestCase):
    result = "Passed 24 cases and 21 receiver checks. Both Flow Lab settings matched the observations.\n"
    pinned = "Chromium 159.0.8154.112\n"
    current = "Chromium 159.0.8154.113\n"

    @patch("tools.windows.fetch")
    @patch("tools.windows.subprocess.run")
    def test_replay_uses_the_checked_windows_archive(self, _extract, fetch):
        self.assertEqual(prepare("chrome", "chrome-159", Path("work")),
                         ("CHROMIUM", Path("work/chrome-win64/chrome.exe")))
        fetch.assert_called_once_with(
            "https://storage.googleapis.com/chrome-for-testing-public/159.0.8154.112/win64/chrome-win64.zip",
            Path("work/chrome.zip"), "15213afbf51b58d415731ad42d53fac7e2151b534c4325c2b14c5899e9ca9f31")

    @patch("tools.windows.prepare", return_value=("CHROMIUM", Path(sys.executable)))
    @patch("tools.windows.subprocess.Popen")
    def test_changed_current_build_replays_only_observer_and_counts_once(self, launch, prepare_browser):
        launch.side_effect = [
            nullcontext(SimpleNamespace(stdout=[banner, "private details\n", self.result], returncode=0))
            for banner in (self.current, self.pinned)
        ]
        output = StringIO()
        with redirect_stdout(output):
            check_observer("chrome", "current")
        self.assertEqual(launch.call_count, 2)
        first, replay = launch.call_args_list
        self.assertEqual(first.args[0], (sys.executable, "-uB", "tests/flow_probe.py", "--browser", "chromium"))
        self.assertEqual(first.args, replay.args)
        self.assertEqual(prepare_browser.call_args.args[:2], ("chrome", "chrome-159"))
        self.assertEqual(replay.kwargs["env"]["CHROMIUM"], str(Path(sys.executable).resolve()))
        self.assertEqual(output.getvalue().count(self.result), 1)
        self.assertIn("excluded from matrix totals", output.getvalue())
        self.assertNotIn("private", output.getvalue())

    @patch("tools.windows.prepare")
    @patch("tools.windows.run")
    def test_no_replay_on_same_build_other_tracks_or_failed_current(self, run, prepare_browser):
        for browser, track, banner in (("chrome", "current", self.pinned), ("chrome", "minimum", "Chromium 145.0\n"),
                                       ("edge", "current", "Microsoft Edge 159.0.4402.55\n"),
                                       ("firefox", "current", "Firefox 153.0\n")):
            with self.subTest(browser=browser, track=track), redirect_stdout(StringIO()):
                run.return_value = banner + self.result
                check_observer(browser, track)
        run.side_effect = RuntimeError("Failed current observer")
        with self.assertRaises(RuntimeError):
            check_observer("chrome", "current")
        self.assertEqual(run.call_count, 5)
        prepare_browser.assert_not_called()

    @patch("tools.windows.prepare", return_value=("CHROMIUM", Path(sys.executable)))
    @patch("tools.windows.run")
    def test_replay_rejects_other_builds_and_incomplete_or_duplicate_counts(self, run, _prepare):
        for replay in (self.current + self.result, "Microsoft Edge 159.0.8154.112\n" + self.result,
                       self.pinned + self.current + self.result, self.pinned + self.result * 2,
                       self.pinned + self.result.replace("21 receiver", "20 receiver"), self.pinned):
            with self.subTest(replay=replay), redirect_stdout(StringIO()), self.assertRaises(ValueError):
                run.side_effect = [self.current + self.result, replay]
                check_observer("chrome", "current")

    @patch("tools.windows.prepare")
    @patch("tools.windows.run")
    def test_replay_cannot_rescue_a_malformed_current_run(self, run, prepare_browser):
        for current in (self.current + self.result * 2, self.current * 2 + self.result,
                        self.current + self.result.strip() + " private"):
            with self.subTest(current=current), redirect_stdout(StringIO()), self.assertRaises(ValueError):
                run.side_effect = [current, self.pinned + self.result]
                check_observer("chrome", "current")
        prepare_browser.assert_not_called()


class RepeatTimingTests(unittest.TestCase):
    quick = "Verified fresh ABA browser profile.\n"
    controlled = "Verified fresh AABBA browser profile.\n"
    repeat = "Repeat a test passed 24 live observations, 21 receiver checks, signed evidence separation and erasure.\n"
    baseline = "Baseline passed 25 live passes, 24 receiver checks, signed evidence separation and erasure.\n"
    injected = "Verified injected timing gap was inconclusive.\n"
    restart = "Verified repeat restart with fresh addresses.\n"
    completed = "Verified digest timing gap and five fresh SHA-256 passes.\n"

    def test_chromium_requires_each_fresh_profile_before_its_sequence(self):
        quick = self.quick + "Testing ABA query\n" + self.repeat
        controlled = self.controlled + "Testing AABBA digest\n" + self.baseline
        log = quick + controlled
        verify_repeats("firefox", self.repeat + self.baseline)
        for browser in ("chrome", "edge"):
            verify_repeats(browser, log)
            warning = "Verified real timing gap was inconclusive.\n" + self.restart + "Testing ABA query\n"
            verify_repeats(browser, log.replace(self.repeat, warning + self.repeat))
            for marker in (self.quick, self.repeat, self.controlled, self.baseline):
                for replacement in ("", marker * 2, "private " + marker, marker.strip() + " private\n"):
                    with self.subTest(browser=browser, marker=marker, replacement=replacement), self.assertRaises(ValueError):
                        verify_repeats(browser, log.replace(marker, replacement))
            for bad in (controlled + quick, self.quick + self.controlled + self.repeat + self.baseline,
                        "Testing ABA query\n" + log, quick + "Testing AABBA query\n" + controlled,
                        log.replace("Testing AABBA digest", "Testing ABA digest"), log + "Testing AABBA query\n"):
                with self.subTest(browser=browser, bad=bad), self.assertRaises(ValueError):
                    verify_repeats(browser, bad)

    def test_isolated_digest_requires_exactly_one_restart_between_injection_and_success(self):
        log = self.injected + self.restart + "Testing AABBA digest\n" + self.completed
        verify_digest_recovery(log)
        for marker in (self.injected, self.restart, self.completed):
            for replacement in ("", marker * 2, "private " + marker, marker.strip() + " private\n"):
                with self.subTest(marker=marker, replacement=replacement), self.assertRaises(ValueError):
                    verify_digest_recovery(log.replace(marker, replacement))
        for bad in (self.restart + self.injected + self.completed, self.injected + self.completed + self.restart,
                    log.replace("injected timing", "real timing")):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                verify_digest_recovery(bad)

    def test_repeat_clock_and_recovery_diagnostics_only_forward_fixed_public_labels(self):
        safe = [self.quick.strip(), self.controlled.strip(), self.restart.strip()]
        safe += [f"Repeat clock {seq} {n} lead {lead} wall {wall} monotonic {relation}"
                 for seq in ("ABA", "AABBA") for n in range(1, len(seq) + 1)
                 for lead in ("1ms", "2-5ms", "6-20ms", "over20ms") for wall in ("original", "replaced")
                 for relation in ("before-receipt", "at-receipt", "between", "at-start", "after-start", "unavailable")]
        example = "Repeat clock ABA 1 lead 1ms wall original monotonic at-start"
        readiness = "Testing timestamp readiness over 10 loopback requests with 0 future or invalid starts"
        safe.extend([readiness, readiness.replace("10 loopback", "60 loopback")])
        with redirect_stdout(StringIO()) as output:
            for line in safe:
                report(line)
                report("private " + line)
                report(line + " me@example.test")
                report(line + "\nprivate")
            for bad in ("ABA 0", "ABA 01", "ABA 4", "AABBA 6", "ABB 1", "example.test 1"):
                report(example.replace("ABA 1", bad))
            for field in ("1ms", "original", "at-start"):
                report(example.replace(field, "1797201234567"))
            report(example.replace("1ms", "2ms"))
            report(readiness.replace("10 loopback", "61 loopback"))
            report(readiness.replace("0 future", "123 future"))
            report("Verified fresh private browser profile.")
            report("Verified repeat restart with private addresses.")
        self.assertEqual(output.getvalue().splitlines(), safe)


class BrowserVersionTests(unittest.TestCase):
    tracks = (
        ("firefox", "minimum", "Firefox 140.0"),
        ("firefox", "document-id", "Firefox 153.0"),
        ("firefox", "current", "Firefox 162.0"),
        ("chrome", "minimum", "Chromium 145.0.7632.117"),
        ("chrome", "current", "Chromium 159.0.8154.112"),
        ("edge", "minimum", "Microsoft Edge 145.0.3800.97"),
        ("edge", "current", "Microsoft Edge 159.0.4402.55"),
        ("edge", "edge-159", "Microsoft Edge 159.0.4402.55"),
    )

    def test_stage18_requires_one_exact_result_on_the_installed_candidate(self):
        from tools import windows
        self.assertTrue(hasattr(windows, "verify_stage18"))
        for browser, track, name in self.tracks:
            launcher = name + "\n" if browser == "firefox" else ""
            installed = f"{name} extension {CANDIDATE}\n"
            header = launcher + installed
            controls = f"Verified Stage 16 {browser} tab protections\n"
            review = f"Verified Stage 17 {browser} live trace review\n"
            live = header + controls + review
            result = f"Verified Stage 18 {browser} watch destinations\n"
            wrong = result.replace(browser, "chrome" if browser == "edge" else "edge")
            windows.verify_stage18(browser, track, live + result)
            for log in (live, result, launcher + result, header + result, header + controls + result,
                        header + review + result, header + controls + result + review,
                        header + review + controls + result, live + controls + result, live + review + result,
                        live + result * 2, live + wrong,
                        live + result + wrong, live + result + "Verified Stage 18\n",
                        live + result.replace("watch ", ""), live + result.strip() + " private",
                        live + "private " + result, live + installed + result,
                        live.replace(CANDIDATE, PREVIOUS) + result,
                        live.replace(CANDIDATE, CANDIDATE + "-dev") + result,
                        live.replace(name, "Chromium 159.0" if browser != "chrome" else "Firefox 162.0") + result):
                with self.subTest(browser=browser, track=track, log=log), self.assertRaises(ValueError):
                    windows.verify_stage18(browser, track, log)
            if track == "edge-159":
                with self.assertRaises(ValueError):
                    windows.verify_stage18(browser, track, live.replace("4402.55", "4402.56") + result)

    def test_stage18_only_forwards_exact_public_watch_lines(self):
        safe = [f"Verified Stage 18 {browser} watch destinations" for browser in ("firefox", "chrome", "edge")]
        with redirect_stdout(StringIO()) as output:
            for line in safe:
                report(line)
                report(line + " private.test")
                report(line + "\nprivate")
                report("private " + line)
            report("Verified Stage 18 private watch destinations")
        self.assertEqual(output.getvalue().splitlines(), safe)

    def test_stage19_requires_one_ordered_full_run(self):
        from tools import windows
        self.assertTrue(hasattr(windows, "verify_stage19"))
        for browser, track, name in self.tracks:
            installed = f"{name} extension {CANDIDATE}\n"
            header = (name + "\n" if browser == "firefox" else "") + installed
            saved = header + f"Verified Stage 16 {browser} saved comparison and explanations\n"
            controls = f"Verified Stage 16 {browser} tab protections\n"
            nearby = f"Verified Stage 17 {browser} live trace review\n"
            destinations = f"Verified Stage 18 {browser} watch destinations\n"
            marked = f"Verified Stage 19 {browser} marked requests\n"
            focused = "Focused live review passed.\n"
            results = controls + nearby + destinations + marked
            live = header + results
            windows.verify_stage19(browser, track, live)
            with self.assertRaises(ValueError):
                windows.verify_live(browser, track, saved, live)
            other = "edge" if browser != "edge" else "chrome"
            for run in (results, header + focused, header + focused + marked, live + focused,
                        live.replace(CANDIDATE, PREVIOUS), live.replace(CANDIDATE, CANDIDATE + "-dev"),
                        live.replace(name, "Firefox 162.0" if browser == "chrome" else "Chromium 159.0"),
                        live.replace(marked, marked.replace(browser, other)),
                        live.replace(marked, "private " + marked), live.strip() + " private",
                        live + "Verified Stage 19\n", live + marked.strip() + " private",
                        header + nearby + controls + destinations + marked,
                        header + controls + destinations + nearby + marked,
                        header + controls + nearby + marked + destinations,
                        header + controls + nearby + destinations + installed + marked,
                        controls + header + nearby + destinations + marked):
                with self.subTest(browser=browser, track=track, run=run), self.assertRaises(ValueError):
                    windows.verify_stage19(browser, track, run)

    def test_stage20_requires_one_ordered_full_run(self):
        from tools import windows
        for browser, track, name in self.tracks:
            header = (name + "\n" if browser == "firefox" else "") + f"{name} extension {CANDIDATE}\n"
            saved = header + f"Verified Stage 16 {browser} saved comparison and explanations\n"
            milestones = [f"Verified Stage {stage} {browser} {feature}\n" for stage, feature in enumerate(
                ("tab protections", "live trace review", "watch destinations", "marked requests", "page activity"), 16)]
            live = header + "".join(milestones)
            windows.verify_stage20(browser, track, live)
            windows.verify_live(browser, track, saved, live)
            for altered in (saved.removeprefix(header) + header, saved + "private " + milestones[0],
                            f"Verified Stage 13 {browser} saved destination search\n" + saved):
                with self.subTest(altered=altered), self.assertRaises(ValueError):
                    windows.verify_live(browser, track, altered, live)
            last = milestones[-1]
            for bad in (live.replace(CANDIDATE, PREVIOUS), live.replace(last, last.replace(browser, "other")),
                        live.replace(last, header + last), live.strip() + " private", live + "Verified Stage 20",
                        live + "Focused live review passed.", header + last, live.replace(last, "private " + last),
                        last + live.replace(last, ""), live.replace(milestones[0], "").replace(last, last + milestones[0])):
                with self.subTest(browser=browser, track=track, bad=bad), self.assertRaises(ValueError):
                    windows.verify_stage20(browser, track, bad)
            for milestone in milestones:
                missing = live.replace(milestone, "")
                for search, run in ((saved, missing), (saved, live + milestone), (saved + milestone, missing),
                                    (saved + milestone, live), (saved.replace(name, name + "1"), live),
                                    (saved.replace(CANDIDATE, PREVIOUS), live)):
                    with self.subTest(search=search, run=run), self.assertRaises(ValueError):
                        windows.verify_live(browser, track, search, run)

    def test_stage20_and_repeat_only_forward_exact_public_lines(self):
        safe = [f"Verified Stage 20 {browser} page activity" for browser in ("firefox", "chrome", "edge")]
        safe += [f"Repeat eviction {reason}" for reason in
                 ("fetch", "status", "body", "timeout", "driver", "discard", "withdrawal")]
        with redirect_stdout(StringIO()) as output:
            for line in safe:
                report(line)
                report(line + " private.test")
                report(line + "\nprivate")
                report("private " + line)
            report("Repeat eviction unknown")
            report("Verified Stage 20 private page activity")
        self.assertEqual(output.getvalue().splitlines(), safe)

    def test_stage21_requires_a_separate_run_on_the_same_installed_build(self):
        from tools import windows
        for browser, track, name in self.tracks:
            installed = f"{name} extension {CANDIDATE}\n"
            saved = (name + "\n" if browser == "firefox" else "") + installed
            saved += f"Verified Stage 13 {browser} saved destination search\n"
            result = f"Verified Stage 21 {browser} page summary\n"
            summary = installed + result
            windows.verify_stage21(browser, track, summary, saved)
            other = "edge" if browser != "edge" else "chrome"
            for bad in (installed, result, result + installed, name + "\n" + summary,
                        name + "\n" + result, summary + installed, summary + result,
                        installed + result.replace(browser, other), installed + "private " + result,
                        summary.strip() + " private", summary + "Verified Stage 21\n",
                        summary + "Focused live review passed.", summary + f"Verified Stage 20 {browser} page activity",
                        summary.replace(CANDIDATE, PREVIOUS), summary.replace(CANDIDATE, CANDIDATE + "-dev"),
                        summary.replace(name, name + "1"), saved + result):
                with self.subTest(browser=browser, track=track, bad=bad), self.assertRaises(ValueError):
                    windows.verify_stage21(browser, track, bad, saved)
            for bad in (saved.replace(CANDIDATE, PREVIOUS), saved.replace(name, name + "1")):
                with self.subTest(browser=browser, track=track, bad=bad), self.assertRaises(ValueError):
                    windows.verify_stage21(browser, track, summary, bad)

    def test_stage22_requires_a_separate_map_run_on_the_same_installed_build(self):
        from tools import windows
        for browser, track, name in self.tracks:
            installed = f"{name} extension {CANDIDATE}\n"
            saved = (name + "\n" if browser == "firefox" else "") + installed
            saved += f"Verified Stage 13 {browser} saved destination search\n"
            result = f"Verified Stage 22 {browser} live trace map and automatic signed investigation\n"
            summary = f"Verified Stage 21 {browser} page summary\n"
            trace_map = installed + result
            windows.verify_stage22(browser, track, trace_map, saved)
            for bad in (installed, result, result + installed, trace_map + result, installed + summary,
                        trace_map + summary, installed + summary + result, trace_map + installed,
                        trace_map.replace(browser, "other"), trace_map.replace(CANDIDATE, PREVIOUS),
                        trace_map.replace(name, name + "1"), trace_map.strip() + " private"):
                with self.subTest(browser=browser, track=track, bad=bad), self.assertRaises(ValueError):
                    windows.verify_stage22(browser, track, bad, saved)
            with self.assertRaises(ValueError):
                windows.verify_stage22(browser, track, trace_map, saved.replace(name, name + "1"))
            with self.assertRaises(ValueError):
                windows.verify_stage21(browser, track, trace_map, saved)

    def test_popup_results_cannot_be_spliced_into_saved_or_full_reviews(self):
        from tools import windows
        header = f"Chromium 159.0.8154.112 extension {CANDIDATE}\n"
        saved = header + "Verified Stage 16 chrome saved comparison and explanations\n"
        live = header + ("Verified Stage 16 chrome tab protections\n"
                         "Verified Stage 17 chrome live trace review\n"
                         "Verified Stage 18 chrome watch destinations\n"
                         "Verified Stage 19 chrome marked requests\n"
                         "Verified Stage 20 chrome page activity\n")
        for result in ("Verified Stage 21 chrome page summary\n", "Verified Stage 22 chrome live trace map and automatic signed investigation\n"):
            for search, full in ((saved + result, live), (saved, live + result)):
                with self.subTest(search=search, full=full), self.assertRaises(ValueError):
                    windows.verify_live("chrome", "current", search, full)

    def test_popup_checks_only_forward_exact_public_result_lines(self):
        safe = [f"Verified Stage {stage} {browser} {result}"
                for stage, result in ((21, "page summary"), (22, "live trace map and automatic signed investigation"))
                for browser in ("firefox", "chrome", "edge")]
        with redirect_stdout(StringIO()) as output:
            for line in safe:
                report(line)
                report(line + " private.test")
                report(line + "\nprivate")
                report("private " + line)
            report("Verified Stage 21 private page summary")
            report("Verified Stage 22 private live trace map and automatic signed investigation")
        self.assertEqual(output.getvalue().splitlines(), safe)

    def test_quiet_restart_forwards_only_the_exact_public_result(self):
        with redirect_stdout(StringIO()) as output:
            for line in (QUIET_RESTART, QUIET_RESTART + " private", "private " + QUIET_RESTART,
                         QUIET_RESTART + "\nprivate", QUIET_RESTART.replace("1ms", "2ms")):
                report(line)
        self.assertEqual(output.getvalue().splitlines(), [QUIET_RESTART])

    def test_fresh_profile_forwards_no_paths_or_other_free_text(self):
        with redirect_stdout(StringIO()) as output:
            for line in (FRESH_PROFILE, FRESH_PROFILE + " private", "private " + FRESH_PROFILE,
                         FRESH_PROFILE + "\nprivate", FRESH_PROFILE.replace("browser profile", "tab")):
                report(line)
        self.assertEqual(output.getvalue().splitlines(), [FRESH_PROFILE])

    def test_chromium_requires_withdrawal_fresh_profile_quiet_restart_and_clean_action(self):
        for browser, track, name in self.tracks:
            if browser == "firefox":
                continue
            header = f"{name} extension {CANDIDATE}\n"
            result = f"Verified Stage 12 {browser} full comparison\n"
            lead = "Stage 12 future lead injected over20ms\n"
            clocks = "Stage 12 clocks injected wall replaced monotonic between\n"
            withdrawn = "Verified Stage 12 injected future start withdrew both findings.\n"
            profile = FRESH_PROFILE + "\n"
            restart = QUIET_RESTART + "\n"
            clean = "Verified Stage 12 fresh clean comparison after injection.\n"
            log = header + lead + clocks + withdrawn + profile + restart + clean + result
            with self.subTest(browser=browser, track=track, missing=profile), self.assertRaises(ValueError):
                verify_stage12(browser, track, log.replace(profile, ""), header)
            for bucket in ("1ms","2-5ms","6-20ms","over20ms"):
                verify_stage12(browser, track, log.replace("over20ms", bucket), header)
            for relation in ("before-receipt", "at-receipt", "between", "at-start", "after-start", "unavailable"):
                verify_stage12(browser, track, log.replace("between", relation), header)
            for bad in (log.replace(lead, ""), log.replace("over20ms", "7ms"), log.replace(lead, lead*2),
                        log.replace(clocks, ""), log.replace(clocks, clocks*2), log.replace("replaced", "original"),
                        log.replace("between", "1ms"), log.replace(lead + clocks, clocks + lead),
                        log.replace(lead, lead + "Stage 12 control shop period 1\n"),
                        log.replace(clocks + withdrawn, withdrawn + clocks), log + "Stage 12 clocks",
                        log + "Stage 12 clocks shop period 1 wall original monotonic at-start",
                        log.replace(clean, clean*2), log.replace(withdrawn, ""), log.replace(clean, ""),
                        log.replace(restart, ""), log.replace(restart, restart * 2),
                        log.replace(restart, restart.replace("1ms", "2ms")),
                        log.replace(restart, QUIET_RESTART + " private\n"),
                        log.replace(profile, profile * 2), log.replace(profile, FRESH_PROFILE + " private\n"),
                        log.replace(profile, profile.replace("browser profile", "tab")),
                        log.replace(profile, profile + header),
                        log.replace(withdrawn + profile, profile + withdrawn),
                        log.replace(profile + restart, restart + profile),
                        log.replace(withdrawn + profile + restart, restart + profile + withdrawn),
                        log.replace(restart + clean, clean + restart),
                        log.replace(restart, "Stage 12 future lead controls period 2 1ms\n" + restart),
                        log + "Testing Stage 12 real timing warning future",
                        log + "Stage 12 future lead controls period 3 1ms", log.replace(clean, clean.strip() + " private\n"),
                        log + result.strip() + " private", log.replace(header, "").replace(result, header + result)):
                with self.subTest(browser=browser, track=track, bad=bad), self.assertRaises(ValueError):
                    verify_stage12(browser, track, bad, header)
            with self.assertRaises(ValueError):
                verify_stage12(browser, track, log, header.replace(name, name + "1"))

    def test_stage19_only_forwards_exact_public_marked_lines(self):
        safe = [f"Verified Stage 19 {browser} marked requests" for browser in ("firefox", "chrome", "edge")]
        with redirect_stdout(StringIO()) as output:
            for line in safe:
                report(line)
                report(line + " private.test")
                report(line + "\nprivate")
                report("private " + line)
            report("Focused live review passed.")
            report("Verified Stage 19 private marked requests")
        self.assertEqual(output.getvalue().splitlines(), safe)

    def test_stage17_requires_one_exact_live_review_on_the_installed_candidate(self):
        from tools import windows
        self.assertTrue(hasattr(windows, "verify_stage17"))
        for browser, track, name in self.tracks:
            launcher = name + "\n" if browser == "firefox" else ""
            installed = f"{name} extension {CANDIDATE}\n"
            header = launcher + installed
            live = header + f"Verified Stage 16 {browser} tab protections\n"
            result = f"Verified Stage 17 {browser} live trace review\n"
            wrong = result.replace(browser, "chrome" if browser == "edge" else "edge")
            windows.verify_stage17(browser, track, live + result)
            for log in (live, result, launcher + result, live + result * 2, live + wrong,
                        live + result + wrong, live + result + "Verified Stage 17\n",
                        live + result.replace("trace ", ""), live + result.strip() + " private",
                        live + installed + result, live.replace(CANDIDATE, PREVIOUS) + result,
                        live.replace(CANDIDATE, CANDIDATE + "-dev") + result):
                with self.subTest(browser=browser, track=track, log=log), self.assertRaises(ValueError):
                    windows.verify_stage17(browser, track, log)
            if track == "edge-159":
                with self.assertRaises(ValueError):
                    windows.verify_stage17(browser, track, live.replace("4402.55", "4402.56") + result)

    def test_stage17_only_forwards_exact_public_review_lines(self):
        safe = [f"Verified Stage 17 {browser} live trace review" for browser in ("firefox", "chrome", "edge")]
        with redirect_stdout(StringIO()) as output:
            for line in safe:
                report(line)
                report(line + " private.test")
                report(line + "\nprivate")
                report("private " + line)
            report("Verified Stage 17 private live trace review")
        self.assertEqual(output.getvalue().splitlines(), safe)

    def test_stage16_requires_each_feature_on_the_same_installed_build(self):
        from tools import windows
        self.assertTrue(hasattr(windows, "verify_stage16"))
        for browser, track, name in (("firefox", "minimum", "Firefox 140.0"),
                                     ("chrome", "current", "Chromium 159.0.8154.112"),
                                     ("edge", "edge-159", "Microsoft Edge 159.0.4402.55")):
            header = f"{name} extension {CANDIDATE}\n"
            saved = f"Verified Stage 16 {browser} saved comparison and explanations\n"
            live = f"Verified Stage 16 {browser} tab protections\n"
            saved_log = header + saved
            live_log = (name + "\n" if browser == "firefox" else "") + header + live
            windows.verify_stage16(browser, track, saved_log, live_log)
            for a, b in ((header, live_log), (saved_log, header), (live_log, saved_log),
                         (saved_log + saved, live_log), (saved_log, live_log + live),
                         (saved_log + live, live_log), (saved_log, live_log + saved),
                         (saved, live_log), (saved_log, live), (saved_log.replace(CANDIDATE, PREVIOUS), live_log),
                         (saved_log, live_log.replace(CANDIDATE, PREVIOUS)),
                         (saved_log.replace(browser,"wrong"), live_log), (saved_log, live_log.replace(browser,"wrong")),
                         (saved_log, live_log.replace(name, name+"1")),
                         (saved_log, live_log.replace("protections", "protections private"))):
                with self.subTest(browser=browser, a=a, b=b), self.assertRaises(ValueError):
                    windows.verify_stage16(browser, track, a, b)

    def test_stage16_keeps_free_text_out_of_public_output(self):
        safe = ["Verified Stage 16 edge saved comparison and explanations", "Verified Stage 16 firefox tab protections"]
        with redirect_stdout(StringIO()) as output:
            for line in safe:
                report(line)
                report(line + " private.test")
                report(line.replace("16 ", "16 private "))
        self.assertEqual(output.getvalue().splitlines(), safe)

    def test_evidence_needs_its_own_result_and_exact_installed_version(self):
        from tools import windows
        self.assertTrue(hasattr(windows, "verify_stage15"))
        for browser, track, name in (("firefox", "minimum", "Firefox 140.0"),
                                     ("chrome", "current", "Chromium 159.0.8154.112"),
                                     ("edge", "edge-159", "Microsoft Edge 159.0.4402.55")):
            header = f"{name} extension {CANDIDATE}\n"
            result = f"Verified Stage 15 {browser} destination evidence\n"
            previous = f"Verified Stage 13 {browser} saved destination search\n"
            windows.verify_stage15(browser, track, header + previous + result)
            for log in (result, header, header + previous, header + result*2,
                        header + result.replace(browser, "chrome" if browser == "edge" else "edge"),
                        header.replace(CANDIDATE, PREVIOUS) + result,
                        header + result + "Verified Stage 15 unknown\n"):
                with self.subTest(log=log), self.assertRaises(ValueError):
                    windows.verify_stage15(browser, track, log)
        with self.assertRaises(ValueError):
            windows.verify_stage15("edge", "edge-159", header.replace("4402.55", "4402.56") + result)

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
        for suffix in (f" extension {CANDIDATE}", ""):
            verify_version("edge", "edge-159", "Microsoft Edge 159.0.4402.55" + suffix + "\n")

    def test_observer_banners_do_not_excuse_a_wrong_extension(self):
        for suffix in (PREVIOUS, CANDIDATE + "-dev", "", CANDIDATE + " extra"):
            with self.subTest(suffix=suffix), self.assertRaises(ValueError):
                verify_version("firefox", "minimum", "Firefox 140.0\nFirefox 140.0 extension " + suffix)

    def test_stage12_requires_the_candidate_on_every_banner(self):
        browser = "Microsoft Edge " + EDGE_159
        candidate = f"{browser} extension {CANDIDATE}"
        previous = f"{browser} extension {PREVIOUS}"
        evidence = ("\nStage 12 future lead injected over20ms\n"
                    "Stage 12 clocks injected wall replaced monotonic after-start\n"
                    "Verified Stage 12 injected future start withdrew both findings.\n"
                    f"{FRESH_PROFILE}\n"
                    f"{QUIET_RESTART}\n"
                    "Verified Stage 12 fresh clean comparison after injection.\n"
                    "Verified Stage 12 edge full comparison\n")
        verify_stage12("edge", "edge-159", candidate + evidence)
        for banner in (previous, candidate + "\n" + previous, browser, candidate + "\n" + browser,
                       candidate + "\n" + candidate):
            with self.subTest(banner=banner), self.assertRaises(ValueError):
                verify_stage12("edge", "edge-159", banner + evidence)

    def test_stage12_checks_identity_and_one_matching_result(self):
        for browser, track, banner, expected in (
                ("firefox", "minimum", "Firefox 140.0\nFirefox 140.0", "limited"),
                ("firefox", "document-id", "Firefox 153.0\nFirefox 153.0", "full"),
                ("firefox", "current", "Firefox 162.0", "full"),
                ("chrome", "minimum", "Chromium 145.0.7632.117", "full"),
                ("edge", "edge-159", "Microsoft Edge " + EDGE_159, "full")):
            header = f"{banner} extension {CANDIDATE}\n"
            result = f"Verified Stage 12 {browser} {expected} comparison\n"
            if browser != "firefox":
                header += ("Stage 12 future lead injected 1ms\n"
                           "Stage 12 clocks injected wall replaced monotonic unavailable\n"
                           "Verified Stage 12 injected future start withdrew both findings.\n"
                           f"{FRESH_PROFILE}\n"
                           f"{QUIET_RESTART}\n"
                           "Verified Stage 12 fresh clean comparison after injection.\n")
            wrong = result.replace(expected, "limited" if expected == "full" else "full")
            verify_stage12(browser, track, header + result)
            for log in (header, header + wrong, header + result + wrong, header + result.replace(browser, "other"),
                        header + QUIET_RESTART + "\n" + result,
                        header + FRESH_PROFILE + "\n" + result,
                        header + result + "Stage 12 clocks controls period 3 wall original monotonic at-start",
                        banner + "\n" + result, header.replace(CANDIDATE, PREVIOUS) + result):
                with self.subTest(log=log), self.assertRaises(ValueError):
                    verify_stage12(browser, track, log)

    def test_stage13_requires_one_installed_candidate_and_one_matching_result(self):
        for browser, track, banner in (("firefox", "minimum", "Firefox 140.0"),
                                       ("firefox", "document-id", "Firefox 153.0"),
                                       ("chrome", "current", "Chromium 151.0"),
                                       ("edge", "minimum", "Microsoft Edge 145.0.3800.97"),
                                       ("edge", "edge-159", "Microsoft Edge " + EDGE_159)):
            launcher = banner + "\n" if browser == "firefox" else ""
            installed = f"{banner} extension {CANDIDATE}\n"
            header = launcher + installed
            previous = installed.replace(CANDIDATE, PREVIOUS)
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
        header = f"Chromium 151.0 extension {CANDIDATE}\n"
        result = "Verified Stage 14 chrome destination investigation and guided undo\n"
        verify_stage14("chrome", "current", header + result)
        for log in (header, result, header + result*2, header + result.replace("chrome", "edge"),
                    header.replace(CANDIDATE, PREVIOUS) + result, header + result.replace("14", "13")):
            with self.subTest(log=log), self.assertRaises(ValueError):
                verify_stage14("chrome", "current", log)

    def test_eviction_reports_only_fixed_reasons(self):
        safe = [f"Stage 12 eviction {reason}" for reason in
                ("fetch", "status", "body", "timeout", "driver", "discard", "withdrawal")]
        with redirect_stdout(StringIO()) as output:
            for line in safe:
                report(line)
                report(line + " private.test")
                report(line + "\nprivate")
                report("private " + line)
            report("Stage 12 eviction unknown")
            report("Stage 12 eviction 500")
        self.assertEqual(output.getvalue().splitlines(), safe)

    @patch("builtins.print")
    def test_diagnostics_are_exact_public_categories(self, output):
        labels = ("Stage 12 future lead controls period 2 1ms",
                  "Firefox action interruption timer",
                  "Page summary driver step 12",
                  "Stage 12 future lead injected over20ms",
                  "Stage 12 future lead shop period 3 2-5ms",
                  "Stage 12 future lead empty period 1 6-20ms",
                  "Stage 12 clocks controls period 2 wall original monotonic before-receipt",
                  "Stage 12 clocks shop period 1 wall original monotonic at-receipt",
                  "Stage 12 clocks empty period 3 wall original monotonic between",
                  "Stage 12 clocks declined period 2 wall original monotonic at-start",
                  "Stage 12 clocks injected wall replaced monotonic after-start",
                  "Stage 12 clocks injected wall replaced monotonic unavailable",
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
                     "Stage 12 clocks shop period 4 wall original monotonic at-start",
                     "Stage 12 clocks private period 2 wall original monotonic between",
                     "Stage 12 clocks injected wall 12345678 monotonic between",
                     "Stage 12 clocks injected wall replaced monotonic 12345678",
                     "Observer fixture error pass 1 post", "Observer fixture fetch pass 4 post",
                     "Observer fixture status pass 1 secret", "Observer fixture invalid pass 1 query"):
            report(line)
        output.assert_not_called()

    @patch("builtins.print")
    def test_history_and_repeat_diagnostics_are_bounded(self, output):
        labels = [f"History comparison {phase} failed" for phase in
                  ("open", "focus", "options", "selectA", "selectB", "row", "back")]
        labels.extend(f"Repeat gap {sequence} {number} {reason}"
                      for sequence in ("ABA", "AABBA") for number in range(1, len(sequence) + 1)
                      for reason in ("invalid", "future", "boundary", "late", "clock"))
        for line in labels:
            report(line)
            output.assert_called_once_with(line, flush=True)
            output.reset_mock()
            for suffix in (" 1ms", " 9", " me@example.test", " https://example.test", "\nprivate"):
                report(line + suffix)
        for line in ("History comparison select failed", "History comparison selectA 9 failed",
                     "History comparison shop.test failed", "History comparison row 4 failed",
                     "Repeat gap ABA 0 late", "Repeat gap ABA 4 boundary", "Repeat gap AABBA 6 future",
                     "Repeat gap ABA 01 clock", "Repeat gap ABB 1 late", "Repeat gap ABA 1 timer",
                     "Repeat gap ABA 1 1501", "Repeat gap AABBA 2 https://example.test"):
            report(line)
        output.assert_not_called()

    @patch("builtins.print")
    def test_fixture_counts_and_steps_exclude_private_driver_text(self, output):
        for line in ("Page summary images 17 of 18 after 203 ms", "Page summary images unknown of 2 after 99 ms",
                     "Live map driver step 4 after 8002 ms"):
            report(line)
            output.assert_called_once_with(line, flush=True)
            output.reset_mock()
            for other in (line + " private", line + "\nhttps://example.invalid", line.replace("after", "after -")):
                report(other)
            output.assert_not_called()

    @patch("builtins.print")
    def test_public_report_only_forwards_known_milestones(self, output):
        for line in ("Observer failure page timeout private", "History save private",
                     "Verified Stage 15 edge destination evidence private",
                     "Verified Stage 14 chrome destination investigation and guided undo private",
                     "Verified Stage 13 private saved destination search",
                     "Verified Stage 13 edge saved destination search with private data",
                     "Verified Stage 12 edge full comparison with private data", "Testing example.com",
                     "Testing Stage 12 real timing warning private", "Verified a secret"):
            report(line)
        output.assert_not_called()
        for line in ("Observer failure page timeout", "History save stored",
                     "Verified Stage 15 firefox destination evidence",
                     "Verified worker termination followed by immediate restart.",
                     "Verified Stage 14 chrome destination investigation and guided undo",
                     "Verified Stage 13 edge saved destination search", "Testing AABBA query",
                     "Testing Stage 12 real timing warning future", "Testing injected timing warning.",
                     "Testing real timing warning."):
            output.reset_mock()
            report(line)
            output.assert_called_once_with(line, flush=True)

    @patch("tools.windows.subprocess.Popen")
    def test_failed_popup_reports_only_driver_line_numbers(self, launch):
        launch.return_value = nullcontext(SimpleNamespace(
            stdout=['  File "private/path/stage21.py", line 62, in run\n',
                    "    at private (private/path/stage21.mjs:45:7)\n",
                    '  File "private/path/stage22.py", line 72, in run\n',
                    "    at private (private/path/stage22.mjs:55:7)\n",
                    "AssertionError: private\n"], returncode=1))
        with redirect_stdout(StringIO()) as output, self.assertRaises(RuntimeError):
            run("python", "-uB", "tests/stage21.py", "--browser", "chrome")
        self.assertEqual(output.getvalue().splitlines(), [
            "Running python -uB tests/stage21.py --browser",
            'Failure location stage21.py", line 62',
            "Failure location stage21.mjs:45",
            'Failure location stage22.py", line 72',
            "Failure location stage22.mjs:55",
        ])

    @patch("tools.windows.subprocess.Popen")
    def test_diagnostics_do_not_hide_driver_failures_or_expose_details(self, launch):
        for script, label in (("tests/stage13.mjs", "History comparison selectA failed"),
                              ("tests/stage12.mjs", "Stage 12 eviction driver"),
                              ("tests/chrome.mjs", "Repeat gap ABA 2 future")):
            launch.return_value = nullcontext(SimpleNamespace(
                stdout=[label + "\n", "private details\n", label + " 1501\n"], returncode=7))
            output = StringIO()
            with redirect_stdout(output), self.assertRaisesRegex(RuntimeError, "exit 7"):
                run("node", script)
            self.assertEqual(output.getvalue().splitlines(), ["Running node " + script, label])

    def test_pinned_job_rejects_substitutes_and_mixed_runs(self):
        for banner in ("Microsoft Edge 158.0.4370.61", "Microsoft Edge 159.0.4402.56",
                       "Chromium 159.0.4402.55", "Microsoft Edge 145.0.3800.97",
                       "Microsoft Edge 159.0.4402.55\nMicrosoft Edge 158.0.4370.61", ""):
            with self.subTest(banner=banner), self.assertRaises(ValueError):
                verify_version("edge", "edge-159", banner)

    def test_existing_tracks_keep_their_version_boundaries(self):
        verify_version("edge", "current", "Microsoft Edge 158.0.4370.61")
        verify_version("chrome", "minimum", f"Chromium 145.0.7632.117 extension {CANDIDATE}")
        verify_version("firefox", "document-id", "Firefox 153.0")
        for browser, track, banner in (("edge", "current", "Microsoft Edge 144.0"),
                                       ("edge", "current", "Chromium 159.0.8154.107"),
                                       ("chrome", "minimum", "Chromium 146.0"),
                                       ("firefox", "document-id", "Firefox 140.0")):
            with self.subTest(banner=banner), self.assertRaises(ValueError):
                verify_version(browser, track, banner)
