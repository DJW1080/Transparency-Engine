"""Failure paths of the synthetic loopback observer."""
from contextlib import redirect_stdout
from io import StringIO
import unittest

from flow_probe import CASES, verify


class ObserverTests(unittest.TestCase):
    def rejected(self, passes, report, expected):
        output = StringIO()
        with redirect_stdout(output), self.assertRaises(AssertionError):
            verify("chromium", passes, report, {})
        self.assertEqual(output.getvalue(), "Observer fixture " + expected + "\n")

    def test_fixture_failures_take_priority_over_a_missing_report(self):
        for failure, trial, case in [("inline", 0, "setup"), ("fetch", 2, "query"),
                                     ("status", 3, "post"), ("operation", 1, "digest")]:
            with self.subTest(failure=failure):
                self.rejected({"failure": failure, "pass": trial, "example": case},
                              None, f"{failure} pass {trial} {case}")

    def test_incomplete_passes_and_lost_worker_are_different_failures(self):
        group = {name: {"reads": int(name != "noRead"), "scriptFrame": name != "noRead"}
                 for name in CASES}
        self.rejected([group, group], None, "incomplete pass 0 setup")
        self.rejected([group, group, {}], None, "incomplete pass 0 setup")
        for report in (None, "ready", {}):
            with self.subTest(report=report):
                self.rejected([group] * 3, report, "report pass 0 setup")

    def test_untrusted_failure_fields_cannot_reach_the_log(self):
        valid = {"failure": "fetch", "pass": 2, "example": "query"}
        for override in ({"pass": True}, {"pass": 1.0}, {"pass": 0}, {"pass": 4},
                         {"pass": "2"}, {"example": "query\nsecret"}, {"example": []},
                         {"example": "setup"}, {"url": "https://example.invalid"},
                         {"failure": "inline"}, {"failure": "address@test.invalid"}):
            with self.subTest(override=override):
                self.rejected(valid | override, None, "invalid pass 0 setup")
