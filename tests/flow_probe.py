"""Run with python3 -B tests/flow_probe.py [--browser firefox|chromium|edge|all].

This controlled A/B/A experiment uses a read-only test field, two loopback hosts
and a disposable Manifest V3 observer. It never loads the user's browser profile
or installs a body listener in the product. Run on a trusted development machine
with Firefox and Node Playwright's Chromium available. See firefox.py for the
temporary Firefox process's automation permissions.
"""
import argparse
import base64
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import secrets
from shutil import copyfile
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import parse_qs, urlsplit

from firefox import browser, wait_for

ROOT = Path(__file__).resolve().parents[1]
FLOW = ROOT / "tests" / "flow"
CASES = {
    "readOnly": "Read only",
    "unrelated": "Read and send unrelated data",
    "query": "Value in query",
    "digest": "SHA-256 in query",
    "post": "Value in POST body",
    "noRead": "Independent copy, no read",
    "independent": "Read and send independent copy",
    "otherEncoding": "Unsupported encoding",
}


def fixture(markers):
    """The observer and independent receiver differ on one encoding by design."""
    labels, truth = {}, {}
    for letter, marker in zip("AB", markers):
        labels[marker] = letter
        labels[hashlib.sha256(marker.encode()).hexdigest()] = "hash-" + letter
        truth[base64.b64encode(marker.encode()).decode()] = "base64-" + letter
    truth.update(labels)
    truth["unrelated"] = "unrelated"
    return labels, truth


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass  # The query string can contain a synthetic address.

    def respond(self, mime, data):
        self.send_response(200 if data else 204)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Access-Control-Allow-Origin", "http://" + self.server.page_host)
        target = "http://" + self.server.receiver_host
        self.send_header("Content-Security-Policy", "default-src 'none'; img-src data:; "
                         f"script-src 'unsafe-inline' {target}; connect-src {target}; form-action 'none'")
        self.end_headers()
        if data:
            self.wfile.write(data)

    def do_GET(self):
        server = self.server
        url = urlsplit(self.path)
        host = self.headers.get("Host")
        if not url.path.startswith(server.route):
            return self.send_error(404)
        resource = url.path[len(server.route):]
        if host == server.page_host and not resource:
            return self.respond("text/html", server.page)
        if host != server.receiver_host:
            return self.send_error(404)
        if resource == "setup":
            return self.respond("application/json", server.setup)
        if resource == "library.js":
            return self.respond("text/javascript", server.library)
        case = resource.removeprefix("event/")
        if resource != "event/" + case or case not in CASES or case == "post":
            return self.send_error(404)
        values = parse_qs(url.query).get("v", [])
        if len(values) != 1:
            return self.send_error(400)
        self.receive(case, values[0])

    def do_POST(self):
        if (self.headers.get("Host") != self.server.receiver_host
                or self.path != self.server.route + "event/post"):
            return self.send_error(404)
        length = self.headers.get("Content-Length", "")
        if not length.isdecimal() or not 0 < int(length) <= 1024:
            return self.send_error(400)
        self.receive("post", self.rfile.read(int(length)).decode("ascii", errors="replace"))

    def receive(self, case, value):
        # Record only categories. The page waits for each response before the
        # next example, so per-case order is the order of the three passes.
        label = self.server.truth.get(value, "unknown")
        self.server.received.setdefault(case, []).append(label)
        self.respond("text/plain", b"")


def prepare(server, directory, name):
    server.page_host = f"localhost:{server.server_port}"
    server.receiver_host = f"127.0.0.1:{server.server_port}"
    server.route = "/" + secrets.token_hex(16) + "/"
    base = "http://" + server.receiver_host + server.route
    markers = [secrets.token_hex(16) + "@test.invalid" for _ in range(2)]
    labels, server.truth = fixture(markers)
    server.received = {}
    server.setup = json.dumps(list(labels.items())).encode()
    server.page = (FLOW / "page.html").read_text().replace("__LIBRARY__", base + "library.js").encode()
    server.library = (FLOW / "library.js").read_text().replace("__MARKERS__", json.dumps(markers)).encode()

    # A match pattern cannot portably constrain the port. The listener also
    # verifies the exact loopback origin and route before processing any data.
    config = {
        "browser": "Firefox" if name == "firefox" else "Chrome",
        "setup": base + "setup", "events": base + "event/",
        "pattern": "http://127.0.0.1" + server.route + "event/",
    }
    observer = (FLOW / "observer.js").read_text().replace("__CONFIG__", json.dumps(config))
    manifest = {
        "manifest_version": 3, "name": "Loopback data flow test", "version": "1.0",
        "permissions": ["webRequest"],
        "host_permissions": ["http://localhost/*", "http://127.0.0.1/*"],
        "content_security_policy": {
            "extension_pages": f"script-src 'self'; object-src 'none'; connect-src http://{server.receiver_host}"
        },
    }
    modules = ["policy.js", "identify.js", "engine.js", "lab-engine.js"]
    if name == "firefox":
        manifest["browser_specific_settings"] = {"gecko": {
            "id": "local-flow-test@lab.invalid", "data_collection_permissions": {"required": ["none"]}
        }}
        manifest["background"] = {"scripts": [*modules, "observer.js"]}
    else:
        manifest["background"] = {"service_worker": "observer.js"}
        observer = f'importScripts(...{json.dumps(modules)});\n' + observer

    addon = directory / "observer"
    addon.mkdir()
    for script in modules:
        folder = "chrome" if script == "engine.js" and name != "firefox" else "extension"
        copyfile(ROOT / folder / script, addon / script)
    (addon / "manifest.json").write_text(json.dumps(manifest))
    (addon / "observer.js").write_text(observer)
    (addon / "popup.html").write_text('<!doctype html><pre id="report"></pre><script src="read.js"></script>')
    (addon / "read.js").write_text(
        'chrome.runtime.sendMessage("probe", data => '
        'document.querySelector("#report").textContent = JSON.stringify(data ?? null));'
    )
    return addon, "http://" + server.page_host + server.route


def firefox_run(directory, addon, site):
    with browser(directory, addon) as ff:
        def read(url, selector):
            ff.navigate(url)
            return json.loads(wait_for(
                lambda: ff.js("return document.querySelector(arguments[0])?.textContent", selector), selector
            ))

        if read(ff.popup_url, "#report") != "ready":
            raise RuntimeError("Firefox observer failed to start")
        return read(site, "#result"), read(ff.popup_url, "#report")


def chromium_run(directory, addon, site, name):
    try:
        data = subprocess.check_output([
            "node", str(FLOW / "chromium.cjs"), str(directory / "profile"), str(addon), site, name
        ], timeout=60, text=True)
    except subprocess.TimeoutExpired:
        print("Observer failure process timeout", flush=True)
        raise
    except subprocess.CalledProcessError:
        print("Observer failure process exit", flush=True)
        raise
    result = json.loads(data)
    print("Microsoft Edge" if name == "edge" else "Chromium", result["version"])
    return result["passes"], result["report"]


def check_lab(passes, report):
    """Compare each trial in both lab modes against the real observer."""
    categories = {
        "none": (None, None), "A": ("A", "literal"), "B": ("B", "literal"),
        "hash-A": ("A", "SHA-256"), "hash-B": ("B", "SHA-256"),
    }
    assert len(report["lab"]) == 2
    for check_body, cases in zip((False, True), report["lab"]):
        assert cases.keys() == CASES.keys()
        for case, prediction in cases.items():
            rows = report["events"].get(case, [{}] * 3)
            assert len(prediction["trials"]) == 3
            for i, trial in enumerate(prediction["trials"]):
                observed = rows[i].get("query", "none")
                if check_body and case == "post":
                    observed = report["bodies"][i]
                assert trial["method"] == rows[i].get("method"), case
                assert trial["reads"] == passes[i][case]["reads"], case
                assert (trial["match"], trial["encoding"]) == categories[observed], case


def fixture_failure(passes, report):
    """Classify incomplete runs without copying arbitrary page data into CI."""
    if isinstance(passes, dict):
        if passes == {"failure": "inline", "pass": 0, "example": "setup"} and type(passes["pass"]) is int:
            return "inline pass 0 setup"
        if passes.keys() == {"failure", "pass", "example"}:
            reason, trial, case = passes["failure"], passes["pass"], passes["example"]
            if (reason in ("fetch", "status", "operation") and type(trial) is int and 1 <= trial <= 3
                    and isinstance(case, str) and case in CASES):
                return f"{reason} pass {trial} {case}"
        return "invalid pass 0 setup"
    if (not isinstance(passes, list) or len(passes) != 3 or
            any(not isinstance(group, dict) or group.keys() != CASES.keys() for group in passes)):
        return "incomplete pass 0 setup"
    if not isinstance(report, dict) or not {"events", "bodies", "lab"} <= report.keys():
        return "report pass 0 setup"
    return None


def verify(name, passes, report, received):
    failure = fixture_failure(passes, report)
    if failure:
        print("Observer fixture", failure, flush=True)
        raise AssertionError("The fixture or observer did not finish")
    assert set(received) == set(report["events"]) == CASES.keys() - {"readOnly"}
    for group in passes:
        for case, sample in group.items():
            read = case != "noRead"
            assert sample == {"reads": int(read), "scriptFrame": read}, case

    direct = ["A", "B", "A"]
    assert received["query"] == received["post"] == report["bodies"] == direct
    assert received["digest"] == ["hash-" + item for item in direct]
    assert received["otherEncoding"] == ["base64-" + item for item in direct]
    assert received["unrelated"] == ["unrelated"] * 3
    assert received["noRead"] == received["independent"] == ["A"] * 3

    source = "originUrl" if name == "firefox" else "initiator"
    for case, rows in report["events"].items():
        assert len(rows) == 3, case
        for row in rows:
            assert row["pageInitiator"] and row["source"] == source and not row["defaultBody"], case
            assert row["keys"] == ["_pending", "chain", "hop", "initiator", "initiatorSource"], case
            assert row["pendingKeys"] == ["frameId", "start"], case
            browser_keys = ["action", "reason", "thirdParty"] if name == "firefox" else ["source"]
            assert row["snapshotKeys"] == sorted(browser_keys + [
                "id", "time", "startedAt", "kind", "host", "type", "method", "chain", "hop", "mode",
                "initiator", "initiatorSource", "outcome"
            ]), case
            assert row["startMatches"] is True, case
            assert row["redacted"], case
        no_query_match = case in {"post", "otherEncoding", "unrelated"}
        expected = ["none"] * 3 if no_query_match else received[case]
        assert [row["query"] for row in rows] == expected, case

    check_lab(passes, report)
    print(f'{"Test":<33} {"Read":<6} {"Observer":<25} Receiver')
    for case, description in CASES.items():
        read = "yes" if passes[0][case]["reads"] else "no"
        matches = [row["query"] for row in report["events"].get(case, [])]
        if case == "post":
            matches = report["bodies"]
        observed = " / ".join(matches) if matches else "no request"
        arrived = " / ".join(received[case]) if case in received else "no request"
        print(f"{description:<33} {read:<6} {observed:<25} {arrived}")
    print("Passed 24 cases and 21 receiver checks. Both Flow Lab settings matched the observations.")
    print("Only the extra test listener saw the POST body.")


def run(name):
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server, TemporaryDirectory() as temp:
        directory = Path(temp)
        addon, site = prepare(server, directory, name)
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            if name == "firefox":
                passes, report = firefox_run(directory, addon, site)
            else:
                passes, report = chromium_run(directory, addon, site, name)
        finally:
            server.shutdown()
            thread.join()
        payload = json.dumps([passes, report, server.received])
        assert not any(key in payload for key in server.truth if key != "unrelated")
        verify(name, passes, report, server.received)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Test A/B/A data flows on loopback only")
    browsers = ("firefox", "chromium", "edge")
    parser.add_argument("--browser", choices=[*browsers, "both", "all"], default="both",
                        help="The default 'both' runs Firefox and Chromium. 'all' adds Microsoft Edge.")
    args = parser.parse_args()
    if not __debug__:
        parser.error("Run without -O so validation checks are active.")
    print("Synthetic field A / B / A. Separate copy always A. A missing match is inconclusive.")
    for choice in {"both": browsers[:2], "all": browsers}.get(args.browser, [args.browser]):
        run(choice)
