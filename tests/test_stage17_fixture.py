"""Loopback redirect contract. Keep addresses and receiver data out of failures."""
from contextlib import ExitStack, closing, redirect_stderr, redirect_stdout
from http.client import HTTPConnection
from io import StringIO
import json
import secrets
import unittest
from unittest.mock import patch
from urllib.parse import parse_qsl, urlencode, urlsplit

from fixture import PIXEL, serve


def address():
    return "te-" + secrets.token_hex(16) + "@example.invalid"


class ReviewFixtureTests(unittest.TestCase):
    def setUp(self):
        stack = ExitStack()
        self.addCleanup(stack.close)
        self.output = StringIO()
        stack.enter_context(redirect_stdout(self.output))
        stack.enter_context(redirect_stderr(self.output))
        self.server = stack.enter_context(serve(verbose=True))
        self.port = self.server.server_port
        self.marker = address()
        self.query = "?" + urlencode({"probe": self.marker})

    def request(self, target, host="localhost", method="GET"):
        # Never follow a Location automatically or use a supplied hostname to connect.
        with closing(HTTPConnection("127.0.0.1", self.port, timeout=5)) as client:
            client.request(method, target, headers={"Host": f"{host}:{self.port}"})
            response = client.getresponse()
            return response.status, response.headers, response.read()

    def counts(self, marked, unmarked):
        status, headers, body = self.request("/review-counts")
        self.assertEqual(status, 200)
        self.assertTrue(headers.get_content_type() == "application/json")
        self.assertTrue(headers.get("Cache-Control") == "no-store")
        self.assertTrue(json.loads(body) == {"marked": marked, "unmarked": unmarked})
        self.assertEqual((self.server.review_marked, self.server.review_unmarked), (marked, unmarked))
        self.assertEqual(self.server.hits, 0)
        self.assertTrue(not self.output.getvalue(), "Unexpected receiver logging")

    def rejected(self, *args):
        status, headers, _ = self.request(*args)
        self.assertTrue(400 <= status < 500, "Invalid fixture request accepted")
        self.assertTrue("Location" not in headers)

    def test_only_keep_forwards_the_same_address(self):
        for keep in (True, False):
            start = "/review-keep" if keep else "/review-strip"
            status, headers, body = self.request(start + self.query)
            self.assertEqual(status, 307)
            self.assertTrue(not body)
            self.assertTrue(headers.get("Cache-Control") == "no-store")
            self.assertTrue(headers.get("Referrer-Policy") == "no-referrer")
            target = urlsplit(headers["Location"])
            self.assertTrue(target.scheme == "http" and target.netloc == f"127.0.0.1:{self.port}")
            self.assertTrue(target.path == "/review-end" and not target.fragment)
            if keep:
                self.assertTrue(parse_qsl(target.query, keep_blank_values=True) == [("probe", self.marker)])
            else:
                self.assertTrue(not target.query and "?" not in headers["Location"])
            self.counts(int(not keep), 0)
            end = target.path + ("?" + target.query if keep else "")
            status, headers, body = self.request(end, target.hostname)
            self.assertEqual(status, 200)
            self.assertTrue(headers.get_content_type() == "image/png" and body == PIXEL)
            self.assertTrue(headers.get("Cache-Control") == "no-store")
            self.assertTrue(headers.get("Referrer-Policy") == "no-referrer")
            self.rejected(end, target.hostname)  # A replay cannot confirm a second arrival.
        self.counts(1, 1)

    def test_rejects_invalid_redirects_and_receiver_requests(self):
        for start in ("/review-keep", "/review-strip"):
            for query in ("", "?probe=", "?probe=person%40example.org", "?probe=te-short%40example.invalid",
                          self.query + "&probe=", self.query + "&" + self.query[1:],
                          self.query + "&extra=value", self.query + "&extra", self.query + "&"):
                self.rejected(start + query)
            self.rejected(start + self.query, "127.0.0.1")
            self.rejected(start + self.query, "localhost", "POST")
        self.rejected("/review-end", "127.0.0.1")
        self.rejected("/review-end" + self.query, "127.0.0.1")
        self.rejected("/review-counts", "127.0.0.1")
        self.rejected("/review-counts" + self.query)
        self.counts(0, 0)

    def test_receiver_checks_the_pending_redirect_independently(self):
        for start, query in (("/review-keep", "?" + urlencode({"probe": address()})),
                             ("/review-keep", ""), ("/review-strip", self.query),
                             ("/review-keep", self.query + "&other="), ("/review-strip", "?")):
            self.assertEqual(self.request(start + self.query)[0], 307)
            self.rejected("/review-end" + query, "127.0.0.1")
        self.assertEqual(self.request("/review-keep" + self.query)[0], 307)
        self.rejected("/review-end" + self.query, "localhost")
        self.rejected("/review-end" + self.query, "127.0.0.1", "POST")
        self.counts(0, 0)

    def test_abandoned_redirect_expires_and_cannot_confirm_a_later_attempt(self):
        with patch("fixture.monotonic", return_value=1) as clock:
            self.assertEqual(self.request("/review-keep" + self.query)[0], 307)
            clock.return_value += 31
            self.server.service_actions()
            self.assertTrue(self.server._expected is None)
            self.rejected("/review-end" + self.query, "127.0.0.1")
        self.counts(0, 0)
