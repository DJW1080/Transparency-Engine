"""Check the local hash receiver without exposing addresses or hashes on failure."""
from contextlib import ExitStack, closing, redirect_stderr, redirect_stdout
import hashlib
from http.client import HTTPConnection
from io import StringIO
import json
import secrets
import subprocess
import unittest
from unittest.mock import patch
from urllib.parse import parse_qsl, urlencode, urlsplit

from fixture import PIXEL, serve


class HashFixtureTests(unittest.TestCase):
    def setUp(self):
        stack = ExitStack()
        self.addCleanup(stack.close)
        self.output = StringIO()
        stack.enter_context(redirect_stdout(self.output))
        stack.enter_context(redirect_stderr(self.output))
        self.server = stack.enter_context(serve(verbose=True))
        self.port = self.server.server_port
        self.marker = "te-" + secrets.token_hex(16) + "@example.invalid"
        self.digest = hashlib.sha256(self.marker.encode("utf-8")).hexdigest()
        self.query = "?" + urlencode({"probe": self.marker})
        self.start = "/review-hash" + self.query
        self.end = "/review-hash-end?probe=" + self.digest

    def request(self, target, host="localhost", method="GET", port=None):
        # Even an invalid Host header must only go to this fixture.
        with closing(HTTPConnection("127.0.0.1", self.port, timeout=5)) as client:
            client.request(method, target, headers={"Host": f"{host}:{port or self.port}"})
            response = client.getresponse()
            return response.status, response.headers, response.read()

    def count(self):
        status, headers, body = self.request("/review-hash-counts")
        self.assertEqual(status, 200)
        self.assertTrue(headers.get_content_type() == "application/json")
        self.assertTrue(headers.get("Cache-Control") == "no-store")
        self.assertTrue(json.loads(body) == {"hashed": self.server.review_hashed})
        status, _, body = self.request("/review-counts")
        self.assertEqual(status, 200)
        self.assertTrue(json.loads(body) == {"marked": 0, "unmarked": 0})
        self.assertEqual(self.server.hits, 0)
        self.assertTrue(not self.output.getvalue(), "Unexpected receiver logging")
        return self.server.review_hashed

    def rejected(self, *args, **kwargs):
        status, headers, body = self.request(*args, **kwargs)
        self.assertIn(status, (400, 405))
        self.assertTrue("Location" not in headers)
        self.assertTrue(self.marker.encode() not in body and self.digest.encode() not in body,
                        "Receiver echoed a test value")

    def test_cached_image_load_does_not_claim_receiver_confirmation(self):
        status, _, page = self.request("/")
        self.assertEqual(status, 200)
        # Exercise the real buttons with a successful image callback but
        # no network. A browser can reuse an image on a repeated request.
        script = page.decode().split("<script>", 1)[1].split('document.getElementById("readAudio")', 1)[0]
        exercise = """
            const elements = {}, location = {hostname:"localhost"};
            const document = {getElementById(id) { return elements[id] ??= {}; }};
            const Image = class { set src(url) { this.onload(); } };
            const fetch = () => { throw Error("Unexpected request"); };
        """ + script + """
            for (const [id, choice] of [["keepMarker","Keep"], ["stripMarker","Remove"], ["hashMarker","Replace"]]) {
              elements.marker = {value:"te-" + "a".repeat(32) + "@example.invalid"};
              await elements[id].onclick();
              const text = elements.redirectResult.textContent;
              if (text !== "Image loaded for " + choice + ". Check the counter in another tab.") process.exit(1);
            }
        """
        result = subprocess.run(["node", "--input-type=module"], input=exercise, text=True, capture_output=True)
        self.assertEqual(result.returncode, 0, "Image load must direct the reader to the independent counter")
        self.assertEqual(self.count(), 0)

    def test_redirect_delivers_only_the_expected_hash_once(self):
        first, headers, body = self.request(self.start)
        self.assertEqual(first, 307)
        self.assertTrue(not body)
        self.assertTrue(headers.get("Cache-Control") == "no-store")
        self.assertTrue(headers.get("Referrer-Policy") == "no-referrer")
        target = urlsplit(headers["Location"])
        self.assertTrue(target.scheme == "http" and target.netloc == f"127.0.0.1:{self.port}")
        self.assertTrue(target.path == "/review-hash-end" and not target.fragment)
        self.assertTrue(parse_qsl(target.query, keep_blank_values=True) == [("probe", self.digest)],
                        "Redirect must contain only the expected lowercase hash")
        self.assertEqual(self.count(), 0)
        end = target.path + "?" + target.query
        final, headers, body = self.request(end, target.hostname)
        self.assertTrue(headers.get_content_type() == "image/png" and body == PIXEL)
        self.assertTrue(headers.get("Cache-Control") == "no-store")
        self.assertTrue(headers.get("Referrer-Policy") == "no-referrer")
        replay, _, _ = self.request(end, target.hostname)
        self.assertEqual((first, final, replay, self.count()), (307, 200, 400, 1))

    def test_requires_a_single_valid_probe_on_each_hop(self):
        for query in ("", "?", "?probe", "?probe=", "?probe=person%40example.org",
                      "?probe=te-short%40example.invalid", "?probe=" + self.digest,
                      self.query + "&extra=value", self.query + "&probe=", self.query + "&"):
            self.rejected("/review-hash" + query)
        self.rejected(self.end, "127.0.0.1")
        for query in ("", "?", "?probe=", self.query, "?probe=person%40example.org",
                      "?probe=A" + self.digest[1:], "?other=" + self.digest,
                      "?probe=" + self.digest + "&extra=", "?probe=" + self.digest + "&probe=" + self.digest):
            self.assertEqual(self.request(self.start)[0], 307)
            self.rejected("/review-hash-end" + query, "127.0.0.1")
        self.rejected("/review-hash-counts?")
        self.rejected("/review-hash-counts" + self.query)
        self.assertEqual(self.count(), 0)

    def test_requires_get_and_the_exact_loopback_host_and_port(self):
        for target in (self.start, "/review-hash-counts"):
            self.rejected(target, "127.0.0.1")
            self.rejected(target, port=self.port + 1)
            self.rejected(target, method="POST")
        for options in ({"host": "localhost"}, {"host": "127.0.0.1", "port": self.port + 1},
                        {"host": "127.0.0.1", "method": "POST"}):
            self.assertEqual(self.request(self.start)[0], 307)
            self.rejected(self.end, **options)
        self.assertEqual(self.count(), 0)

    def test_expectation_is_shared_tagged_and_consumed_on_mismatch(self):
        self.assertEqual(self.request(self.start)[0], 307)
        self.rejected("/review-hash-end?probe=" + secrets.token_hex(32), "127.0.0.1")
        self.rejected(self.end, "127.0.0.1")
        replacement = "te-" + secrets.token_hex(16) + "@example.invalid"
        for old, new, stale in ((self.start, "/review-hash?" + urlencode({"probe": replacement}), self.end),
                                (self.start, "/review-keep" + self.query, self.end),
                                (self.start, "/review-strip" + self.query, self.end),
                                ("/review-keep" + self.query, self.start, "/review-end" + self.query),
                                ("/review-strip" + self.query, self.start, "/review-end")):
            self.assertEqual(self.request(old)[0], 307)
            self.assertEqual(self.request(new)[0], 307)
            self.rejected(stale, "127.0.0.1")
        self.assertEqual(self.count(), 0)

    def test_abandoned_hash_expires_at_thirty_seconds(self):
        with patch("fixture.monotonic", return_value=1) as clock:
            self.assertEqual(self.request(self.start)[0], 307)
            clock.return_value += 30
            self.rejected(self.end, "127.0.0.1")
            self.assertEqual(self.request(self.start)[0], 307)
            clock.return_value += 30
            self.server.service_actions()
            self.assertTrue(self.server._expected is None)
            self.rejected(self.end, "127.0.0.1")
        self.assertEqual(self.count(), 0)
