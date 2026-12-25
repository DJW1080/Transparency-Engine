"""End-to-end checks for Firefox on a trusted development machine.

This starts a separate local Firefox process with UI automation enabled, installs
the unpacked extension temporarily and deletes the test profile on exit.
"""

import argparse
import base64
import hashlib
from contextlib import closing, contextmanager
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import tempfile
import threading
import time
import uuid
from zipfile import ZipFile

from fixture import MARKER, serve


ROOT = Path(__file__).resolve().parents[1]
EXTENSION = ROOT / "extension"


def wait_for(fn, description, timeout=10):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        value = fn()
        if value:
            return value
        time.sleep(0.05)
    raise AssertionError(f"Timed out waiting for {description}")


class StaleElementError(RuntimeError):
    """Marionette could not act on a node that has been replaced."""


class Driver:
    """Minimal client for the local Firefox Marionette driver, protocol v3."""

    def __init__(self, conn):
        self.conn = conn
        self.reader = conn.makefile("rb")
        self.seq = 0
        assert self._read()["marionetteProtocol"] == 3
        info = self.call("WebDriver:NewSession", capabilities={"alwaysMatch": {}})
        self.version = info["capabilities"]["browserVersion"]
        print("Firefox", self.version)

    def _read(self):
        size = b""
        while (part := self.reader.read(1)) != b":":
            if not part.isdigit():
                raise RuntimeError("Firefox closed the driver connection")
            size += part
        return json.loads(self.reader.read(int(size)))

    def call(self, method, **params):
        self.seq += 1
        payload = json.dumps([0, self.seq, method, params]).encode()
        self.conn.sendall(str(len(payload)).encode() + b":" + payload)
        kind, seq, error, reply = self._read()
        assert (kind, seq) == (1, self.seq)
        if error:
            exception = StaleElementError if error.get("error") == "stale element reference" else RuntimeError
            detail = f"{error['message']}\n{error.get('stacktrace', '')}"
            # A Marionette stack can include the document key from the URL.
            detail = re.sub(r"moz-extension://[^\s]+/trace\.html#[^\s]+", "Trace", detail)
            raise exception(f"{method}: {detail}")
        return reply

    def js(self, script, *args):
        return self.call("WebDriver:ExecuteScript", script=script, args=args,
                         sandbox=None, newSandbox=False)["value"]

    def navigate(self, url):
        self.call("WebDriver:Navigate", url=url)

    def switch(self, handle):
        self.call("WebDriver:SwitchToWindow", handle=handle)

    def element(self, selector):
        result = self.call("WebDriver:FindElement", using="css selector", value=selector)
        return result["value"]["element-6066-11e4-a52e-4f735466cecf"]

    def click(self, selector):
        wait_for(lambda: self.js("""
            const el = document.querySelector(arguments[0])
            return el && !el.disabled && el.getClientRects().length
        """, selector), selector)
        self.call("WebDriver:ElementClick", id=self.element(selector))

    def screenshot(self, destination, name):
        if not destination:
            return
        destination.mkdir(parents=True, exist_ok=True)
        full = name in ("receipt", "inspector", "trace", "comparison", "receipt-comparison", "aliases", "lab", "evidence",
                        "baseline", "baseline-options", "baseline-varied")
        scope = {"full": True} if full else {"id": self.element("body")}
        if name in ("inspect", "shield", "repeat"):
            size = self.call("WebDriver:GetWindowRect")
            width, height = self.js("return [outerWidth - innerWidth, outerHeight - innerHeight]")
            self.call("WebDriver:SetWindowRect", width=1280+width, height=800+height)
            self.js("window.scrollTo(0,0)")
            scope = {"full":False}
        png = self.call("WebDriver:TakeScreenshot", **scope)["value"]
        if name in ("inspect", "shield", "repeat"):
            self.call("WebDriver:SetWindowRect", width=size["width"], height=size["height"])
        (destination / f"firefox-{name}.png").write_bytes(base64.b64decode(png))


@contextmanager
def browser(directory, addon=EXTENSION):
    addon = addon.resolve()
    if addon.is_file():
        with ZipFile(addon) as bundle:
            manifest = json.loads(bundle.read("manifest.json"))
    else:
        manifest = json.loads((addon / "manifest.json").read_text("utf-8"))
    addon_id = manifest["browser_specific_settings"]["gecko"]["id"]
    extension_uuid = str(uuid.uuid4())
    profile = directory / "profile"
    profile.mkdir()
    prefs = {
        "marionette.port": 0,
        "browser.shell.checkDefaultBrowser": False,
        "browser.startup.page": 0,
        "browser.startup.homepage_override.mstone": "ignore",
        "browser.preonboarding.enabled": False,
        "browser.newtabpage.enabled": False,
        "browser.download.folderList": 2,
        "browser.download.dir": str(directory),
        "browser.download.useDownloadDir": True,
        "browser.helperApps.neverAsk.saveToDisk": "application/json",
        "datareporting.policy.dataSubmissionEnabled": False,
        "extensions.webextensions.uuids": json.dumps({addon_id: extension_uuid}),
    }
    (profile / "user.js").write_text("".join(
        f'user_pref("{key}", {json.dumps(value)});\n' for key, value in prefs.items()
    ), "utf-8")
    with (directory / "firefox.log").open("w") as log:
        # Firefox requires UI automation for its moz-extension pages. Only
        # allow it in this isolated process on a random local port.
        process = subprocess.Popen([
            os.environ.get("FIREFOX", "firefox"), "--headless", "--new-instance",
            "--profile", str(profile), "--marionette", "about:blank",
        ], stdout=log, stderr=subprocess.STDOUT,
            env={**os.environ, "MOZ_REMOTE_ALLOW_SYSTEM_ACCESS": "1"})
        try:
            path = profile / "MarionetteActivePort"
            port = int(wait_for(lambda: path.exists() and path.read_text(), "Firefox startup"))
            with socket.create_connection(("127.0.0.1", port), timeout=30) as conn:
                driver = Driver(conn)
                try:
                    installed = driver.call("Addon:Install", path=str(addon), temporary=True)
                    assert installed["value"] == addon_id
                    driver.popup_url = f"moz-extension://{extension_uuid}/popup.html"
                    yield driver
                    driver.call("Marionette:Quit", flags=["eForceQuit"])
                    process.wait(timeout=10)
                finally:
                    driver.reader.close()
        finally:
            if process.poll() is None:
                process.terminate()
                process.wait(timeout=10)


def check_identification(snapshot):
    assert type(snapshot["identificationVersion"]) is int and snapshot["identificationVersion"] == 1
    assert not re.search(r'fixture-private|/(?:jump|target\.png)|pixel\.png|data:image|https?://|'
                         r'"(?:_request|requestId|url|originUrl|documentUrl|redirectUrl)"\s*:',
                         json.dumps(snapshot), re.I)
    for event in snapshot["events"]:
        if event["kind"] != "request":
            continue
        for key in ("chain", "hop"):
            assert type(event[key]) is int and event[key] >= 1, event
        if event["host"] == "127.0.0.1":
            assert event["initiator"] == "localhost", event
            assert event["initiatorSource"] in ("originUrl", "documentUrl")


def open_panel(ff, button, filename, ready):
    popup = ff.call("WebDriver:GetWindowHandle")["value"]
    known = set(ff.call("WebDriver:GetWindowHandles"))
    ff.click(button)
    new = wait_for(lambda: set(ff.call("WebDriver:GetWindowHandles")) - known, filename)
    ff.switch(new.pop())
    wait_for(lambda: ff.js("return document.querySelector(arguments[0])?.getClientRects().length", ready),
             "visible report in " + filename)
    assert ff.js("return location.origin + location.pathname") == ff.popup_url.replace("popup.html", filename)
    return popup


def check_receipt(ff, directory, screenshots):
    ff.click("#export")
    checkpoint = wait_for(lambda: ff.js("return document.querySelector('#checkpoint')?.textContent"),
                          "signed receipt")
    fingerprint = ff.js("return document.querySelector('#fingerprint').textContent")
    ff.screenshot(screenshots, "export")
    ff.click("#save")
    saved = wait_for(lambda: next((f for f in directory.glob("*.json")
                                   if f.stat().st_size), None), "JSON download")
    text = saved.read_text("utf-8")
    assert MARKER not in text and "/pixel.png" not in text and "data:image" not in text
    receipt = json.loads(text)
    snapshot = receipt["snapshot"]
    check_identification(snapshot)
    requests = [e for e in snapshot["events"] if e["host"] == "127.0.0.1"]
    assert [e["outcome"] for e in requests] == ["cancelled", "completed", "cancelled"]
    assert requests[1].get("sendStage") is True and requests[1].get("responseStage") is True
    assert all("sendStage" not in e and "responseStage" not in e for e in requests[::2])
    assert not re.search(r"_pending|queryHint|testHint|testAddress", text)
    assert snapshot["site"] == "localhost"

    popup = open_panel(ff, "#print", "receipt.html", "main:not([hidden])")
    assert ff.js("return document.querySelector('#checkpoint').textContent") == checkpoint
    assert ff.js("return document.querySelector('#fingerprint').textContent") == fingerprint
    assert ff.js("return document.querySelectorAll('tbody tr').length") == len(snapshot["events"])
    assert ff.js("return document.querySelector('#services').innerText.includes('127.0.0.1')")
    table = ff.js("return document.querySelector('tbody').innerText")
    assert "Canvas read" in table and "one-time exception" in table and table.count("Cancelled") == 2
    assert "Prepared to send" in table and "Response started" in table
    assert MARKER not in table
    if screenshots:
        ff.screenshot(screenshots, "receipt")
        # Use Firefox's own print engine without opening the native dialog.
        printed = ff.call("WebDriver:Print", page={"width": 21.0, "height": 29.7})
        pdf = base64.b64decode(printed["value"])
        assert pdf.startswith(b"%PDF")
        (screenshots / "firefox-print.pdf").write_bytes(pdf)
    ff.call("WebDriver:CloseWindow")
    ff.switch(popup)
    print("Print preview matched the downloaded receipt")
    def check_in_settings(expected):
        ff.click("#back")
        ff.click("#settings")
        ff.call("WebDriver:ElementSendKeys", id=ff.element("#verify"), text=str(saved))
        wait_for(lambda: ff.js("return document.querySelector('#content h2').textContent === arguments[0]",
                               expected), expected)

    # Compare the saved file against the values displayed before download.
    cmd = ["node", str(ROOT / "tools/verify.mjs"), str(saved),
           "--fingerprint", fingerprint, "--checkpoint", checkpoint]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL)
    check_in_settings("Valid receipt signature")
    ff.screenshot(screenshots, "verified")
    popup = open_panel(ff, "#inspectSaved", "inspector.html", "#report #groups .card")
    assert not ff.js("return document.querySelector('#saveHistory')?.getClientRects().length")
    assert ff.js("return document.querySelectorAll('tbody tr').length") == sum(
        e["kind"] == "request" for e in snapshot["events"])
    assert ff.js("return document.querySelector('#companies button').value") == "unknown"
    for choice, key in (("prepared", "sendStage"), ("response", "responseStage")):
        count = ff.js("""
            const filter = document.querySelector('#filter')
            filter.value = arguments[0]
            filter.dispatchEvent(new Event('change'))
            return document.querySelectorAll('tbody tr').length
        """, choice)
        assert count == sum(e.get(key) is True for e in snapshot["events"])
    assert not ff.js("""return browser.storage.session.get(null).then(
        data => Object.keys(data).some(k => k.startsWith("inspect:")))""")
    ff.call("WebDriver:CloseWindow")
    ff.switch(popup)
    requests[0]["action"] = "allow"
    saved.write_text(json.dumps(receipt), "utf-8")
    invalid = subprocess.run(cmd, capture_output=True)
    assert invalid.returncode and b"checkpoint" in invalid.stderr.lower()
    check_in_settings("Verification failed")
    print("Signed download verified in Firefox and Node, modified event rejected, URL details omitted")


def check_inspector(ff, screenshots):
    popup = open_panel(ff, "#inspect", "inspector.html", "#report #groups .card")
    assert ff.js("return document.querySelector('#site').textContent") == "localhost"
    service, evidence = ff.js("""
        const cards = [...document.querySelectorAll('#groups .card')]
          .filter(el => el.querySelector('summary').innerText.includes('127.0.0.1'))
        if (cards.length !== 1) return [null, []]
        const card = cards[0]
        if (!card.open) card.querySelector('summary').click()
        return [card.querySelector('summary .name').innerText,
                [...card.querySelectorAll('tbody tr')].map(row => row.innerText)]
    """)
    assert service == "Unidentified service", service
    assert len(evidence) == 2, evidence
    for index, status in enumerate(("307", "200")):
        row = evidence[index]
        assert "HTTP " + status in row and "localhost" in row and f"Step {index + 1}" in row, row
    assert MARKER not in ff.js("return document.querySelector('#report').innerText")
    ff.screenshot(screenshots, "inspector")
    ff.screenshot(screenshots, "inspect")
    assert ff.js("return document.querySelector('#saveHistory')?.getClientRects().length"), "No history option"
    ff.click("#saveHistory")
    ff.click("#historyList .openHistory")
    wait_for(lambda: ff.js("return document.querySelector('#origin').textContent.includes('Local history')"),
             "stored snapshot reopened read only")
    assert ff.js("return document.querySelector('#site').textContent") == "localhost"
    if ff.js("return document.querySelector('#historyPanel').hidden"):
        ff.click("#showHistory")
    ff.click("#historyList .removeHistory")
    ff.click("#confirmDelete")
    wait_for(lambda: ff.js("return document.querySelector('#historyCount').innerText.includes('No saved snapshots')"),
             "history deleted")
    ff.call("WebDriver:CloseWindow")
    ff.switch(popup)


def check_trace_tools(ff, screenshots, check_separation):
    """Open the two local tools from the trace dashboard in this temporary profile."""
    trace = open_panel(ff, 'nav a[href="lab.html"]', "lab.html", "#experiment #matched")

    def matches():
        return ff.js("return [...document.querySelector('#matched').cells].slice(1).map(c => c.textContent)")

    assert matches() == ["A", "B", "A"]
    ff.click('[data-case="independent"]')
    assert matches() == ["A", "A", "A"]
    ff.screenshot(screenshots, "lab")
    ff.click('[data-case="post"]')
    assert matches() == ["Unchecked"] * 3
    ff.click("#checkBody")
    wait_for(lambda: matches() == ["A", "B", "A"], "synthetic POST body match")
    ff.click("#baselineMode")
    wait_for(lambda: matches() == ["A", "A", "B", "B", "A"], "five practice passes")
    assert not ff.js("return document.querySelector('#checkBody').checked")
    ff.click('[data-case="variable"]')
    assert matches() == ["A", "Hash A", "B", "B", "A"]
    assert ff.js("return document.querySelector('#finding').dataset.result") == "variable"
    ff.click('[data-case="post"]')
    assert ff.js("return document.querySelector('#finding').dataset.result") == "inconclusive"
    assert ff.js("""return [...document.querySelectorAll('#matched td')]
        .map(cell => cell.getAttribute('aria-label'))""") == ["Body unchecked"] * 5
    ff.call("WebDriver:CloseWindow")
    ff.switch(trace)

    trace = open_panel(ff, 'nav a[href="aliases.html"]', "aliases.html", "#save")

    def enter(selector, value):
        ff.call("WebDriver:ElementSendKeys", id=ff.element(selector), text=value)

    alias = "test-mask@relay.invalid"
    enter("#site", "shop.test")
    enter("#alias", alias)
    assert ff.js("return document.getElementById('site').value === 'shop.test' && "
                 "document.getElementById('alias').value === arguments[0]", alias), "Alias input mismatch"
    ff.click("#save")
    wait_for(lambda: ff.js("return document.querySelector('#records').textContent.includes('shop.test')"),
             "local alias registration")
    assert not ff.js("return document.querySelector('#alias').value")
    ff.navigate(ff.popup_url.replace("popup.html", "aliases.html"))
    wait_for(lambda: ff.js("return document.querySelector('#records').textContent.includes('shop.test')"),
             "saved alias restored after reload")
    enter("#recipient", alias)
    ff.click("#check")
    wait_for(lambda: ff.js("return document.querySelector('#match').textContent.includes('shop.test')"),
             "alias lookup after reload")
    assert not ff.js("return document.querySelector('#recipient').value")
    enter("#sender", "mailer.test")
    ff.click("#addNote")
    wait_for(lambda: ff.js("return document.querySelector('#records').textContent.includes('mailer.test')"),
             "manual sender observation")
    wait_for(lambda: ff.js("return document.querySelector('#chronology').innerText.includes('mailer.test')"),
             "sender chronology")
    sample = ff.js("""return Receipts.create({site:'shop.test',events:[{kind:'request',
                   host:'mailer.test',method:'GET',type:'image',time:new Date().toISOString(),outcome:'completed'}]})""")
    with tempfile.TemporaryDirectory(prefix="te-compare-") as temp:
        source = Path(temp) / "signed.json"
        source.write_text(json.dumps(sample), "utf-8")
        enter("#aliasReceipt", str(source))
        wait_for(lambda: ff.js("return document.querySelector('#receiptReview').textContent.includes('1 exact sender match')"),
                 "signed receipt and manual sender overlap")
    assert alias not in ff.js("return document.body.textContent")
    ff.screenshot(screenshots, "aliases")
    check_separation()
    ff.click("#clear")
    ff.click("#confirm")
    wait_for(lambda: ff.js("return !document.querySelector('#records').childElementCount"), "alias deletion")
    ff.call("WebDriver:CloseWindow")
    ff.switch(trace)
    print("Offline A/B/A tests and alias save, reload, lookup, note and deletion passed")


REVIEW_DRIVER = Path(__file__).with_name("stage17-review.js").read_text("utf8")
DESTINATIONS_DRIVER = Path(__file__).with_name("stage18-review.js").read_text("utf8")
MARKED_DRIVER = Path(__file__).with_name("stage19-review.js").read_text("utf8")
EVICTION_DRIVER = Path(__file__).with_name("eviction.js").read_text("utf8")
ACTIVITY_DRIVER = Path(__file__).with_name("stage20-review.js").read_text("utf8")
REVIEW_SECRETS = set()
REVIEW_PRIVATE = re.compile(r"te-[0-9a-f]{32}|example[.]invalid|trace-example|fixture-private|testHint|"
                            r"queryHint|reviewOptions|traceReview|Test address matched|No exact query match|Review nearby requests|"
                            r"markId|throughId|beforeMs|afterMs|comparisonGuide|reportRows|What to inspect first|Before the mark|After the mark|"
                            r"hashTest|SHA-256 matched|Destinations in this watch|probe=|/hits\b|/review-(?:keep|strip|end|hash)", re.I)


def remember_address(marker):
    assert re.fullmatch(r"te-[0-9a-f]{32}@example[.]invalid", marker) and marker not in REVIEW_SECRETS, "Expected a fresh generated address"
    REVIEW_SECRETS.add(marker)
    REVIEW_SECRETS.add(hashlib.sha256(marker.encode()).hexdigest())
    return marker


def review_leak(text):
    return REVIEW_PRIVATE.search(text) or any(token in text for token in REVIEW_SECRETS)


def private_diagnostic(text):
    # A diagnostic may predate registration of a generated or synthetic pair.
    # Keep the receipt checks specific to avoid matching unrelated signatures.
    return review_leak(text) or re.search(r"[0-9a-f]{64}", text, re.I)


def destinations(ff, task):
    return ff.js(DESTINATIONS_DRIVER + "\nreturn watchDestinations(arguments[0])",
                 dict(task=task, secrets=list(REVIEW_SECRETS), legacyFirefox=int(ff.version.split(".")[0]) < 153))


def review(ff, task):
    legacy = int(ff.version.split(".")[0]) < 153
    return ff.js("return (" + REVIEW_DRIVER + ")(arguments[0], arguments[1])", task, legacy)


def check_review_record(ff, record):
    assert not review_leak(json.dumps(record)), "Private review data in saved record"
    assert ff.js(DESTINATIONS_DRIVER + "\nreturn watchDestinations(arguments[0])",
                 dict(task="record", record=record, secrets=list(REVIEW_SECRETS)))


def check_review_export(ff, popup, directory):
    # Export while both steps are visible. Verify the actual file and both
    # renderers. Fail without including the reviewed text or test addresses.
    ff.switch(popup)
    ff.navigate(ff.js("return location.href"))
    previous = set(directory.glob("*.json"))
    ff.click("#export")
    destinations(ff, "audit")
    ff.click("#save")
    saved = wait_for(lambda: next((f for f in set(directory.glob("*.json")) - previous
                                   if f.stat().st_size), None), "review-time receipt")
    raw = saved.read_text("utf8")
    assert not review_leak(raw)
    check_review_record(ff, json.loads(raw))
    open_panel(ff, "#print", "receipt.html", "main:not([hidden])")
    assert not review_leak(ff.js("return document.querySelector('main').innerText"))
    destinations(ff, "audit")
    ff.call("WebDriver:CloseWindow")
    ff.switch(popup)
    ff.click("#back")
    ff.click("#settings")
    ff.call("WebDriver:ElementSendKeys", id=ff.element("#verify"), text=str(saved))
    open_panel(ff, "#inspectSaved", "inspector.html", "#report #groups .card")
    assert not review_leak(ff.js("return document.querySelector('#report').textContent"))
    destinations(ff, "audit")
    ff.call("WebDriver:CloseWindow")
    ff.switch(popup)
    ff.navigate(ff.js("return location.href"))


def check_open_review(ff, popup, trace, directory, command, marked=None):
    size = ff.call("WebDriver:GetWindowRect")
    border = ff.js("return outerWidth - innerWidth")
    # Firefox clamps narrow desktop windows. At 200% zoom, a 640 px
    # content area gives the same 320 CSS pixel viewport as Chromium.
    ff.call("WebDriver:SetWindowRect", width=640+border, height=820)
    destinations(ff, "zoom")
    destinations(ff, "narrow")
    if marked:
        marked("narrow")
    destinations(ff, "restore")
    ff.call("WebDriver:SetWindowRect", width=size["width"], height=size["height"])
    assert ff.js("""
        const root = document.querySelector('#traceReview')
        return [...document.styleSheets].flatMap(sheet => [...sheet.cssRules]).some(rule =>
          rule.conditionText === 'print' && [...rule.cssRules].some(r =>
            root.closest(r.selectorText) && r.style.display === 'none' && r.style.getPropertyPriority('display') === 'important'))
    """), "Review visible in print"
    ff.switch(popup)
    check_review_record(ff, command("receipt"))
    if marked:
        open_panel(ff, "#inspect", "inspector.html", "#saveHistory")
        ff.click("#saveHistory")
        wait_for(lambda: ff.js("return !!document.querySelector('#historyList .openHistory')"), "history")
        saved = ff.js("""
            return SnapshotHistory.list().then(async ([{id}]) => {
                const record = await SnapshotHistory.read(id)
                await SnapshotHistory.remove([id])
                return record
            })
        """)
        assert saved.get("snapshot"), "Missing saved record"
        check_review_record(ff, saved)
        destinations(ff, "audit")
        ff.call("WebDriver:CloseWindow")
        ff.switch(popup)
    check_review_export(ff, popup, directory)
    ff.switch(trace)


def check_destinations(ff, page, popup, trace, server, directory, command):
    def fixture(marker, button, expected, output="#redirectResult"):
        ff.switch(page)
        ff.js("document.querySelector('#marker').value = arguments[0]", marker)
        ff.click(button)
        wait_for(lambda: ff.js("return document.querySelector(arguments[0]).textContent === arguments[1]",
                               output, expected), "destination receiver")
        ff.switch(trace)

    assert server.review_hashed == 0
    fixture(remember_address(destinations(ff, "reads")), "#readMarker",
            "Requested the counter without the address.", "#markerResult")
    destinations(ff, "counter")
    destinations(ff, "stop")

    cases = [
        ("keep", "#keepMarker", "Image loaded for Keep. Check the counter in another tab.", 0),
        ("stale", "#hashMarker", "Image loaded for Replace. Check the counter in another tab.", 1),
        ("strip", "#stripMarker", "Image loaded for Remove. Check the counter in another tab.", 1),
        ("off", "#hashMarker", "Image loaded for Replace. Check the counter in another tab.", 2),
        ("replace", "#hashMarker", "Image loaded for Replace. Check the counter in another tab.", 3),
    ]
    for task, button, confirmation, total in cases:
        # Clear after Keep so the stale address goes through Replace for
        # the first time. A repeated image URL can reuse a decoded image.
        if task == "stale":
            remember_address(destinations(ff, "clear"))
        else:
            marker = remember_address(destinations(ff, "literal" if task == "off" else "start"))
        destinations(ff, "audit")
        fixture(marker, button, confirmation)
        assert server.review_hashed == total, "Unexpected hash receiver count"
        assert (server.review_marked, server.review_unmarked) == (2, 1 if task in ("keep", "stale") else 2)
        destinations(ff, task)
        if task != "replace":
            if task != "keep":
                destinations(ff, "stop")
            continue
        check_open_review(ff, popup, trace, directory, command)
        destinations(ff, "audit")
        destinations(ff, "stop")
    destinations(ff, "synthetic")
    assert server.review_hashed == 3


def check_marked_requests(ff, page, popup, trace, server, directory, command):
    def read(path):
        with closing(HTTPConnection("localhost", server.server_port, timeout=5)) as client:
            client.request("GET", path)
            response = client.getresponse()
            assert response.status == 200
            return json.load(response)

    def counts():
        addresses = read("/review-counts")
        return addresses["marked"], addresses["unmarked"], read("/review-hash-counts")["hashed"]

    def delta(before):
        return tuple(new - old for new, old in zip(counts(), before))

    def send(marker, button, action):
        ff.switch(page)
        ff.js("document.querySelector('#marker').value = arguments[0]", marker)
        before = counts()
        ff.click(button)
        wait_for(lambda: ff.js("return document.querySelector('#redirectResult').textContent.startsWith(arguments[0])",
                               f"Image loaded for {action}."), "marked request image")
        arrivals = delta(before)
        ff.switch(trace)
        return arrivals

    start = counts()
    for exercise in ("replace", "multi", "off"):
        def run(task):
            return ff.js(MARKED_DRIVER + "\nreturn markedRequests(arguments[0])",
                         dict(task=task, exercise=exercise, secrets=list(REVIEW_SECRETS),
                              legacyFirefox=int(ff.version.split(".")[0]) < 153))

        marker = remember_address(destinations(ff, "literal" if exercise == "off" else "start"))
        if exercise == "multi":
            run("mark")
        assert send(marker, "#keepMarker", "Keep") == (1, 0, 0)
        if exercise == "multi":
            assert send(marker, "#stripMarker", "Remove") == (0, 1, 0)
        else:
            run("mark")
            assert send(marker, "#hashMarker", "Replace") == (0, 0, 1)
        run("compare")
        run("inspect")
        if exercise == "replace":
            check_open_review(ff, popup, trace, directory, command, run)
        destinations(ff, "audit")
        run("erased")
        destinations(ff, "audit")
    run("synthetic")
    assert delta(start) == (3, 1, 2)
    check_page_activity(ff, page, popup, trace, directory, command, send, counts, delta)


def check_page_activity(ff, page, popup, trace, directory, command, send, counts, delta):
    start = counts()
    for exercise in ("reads", "address", "redirect", "quiet", "off"):
        boundary = 0

        def run(task):
            return ff.js(ACTIVITY_DRIVER + "\nreturn pageActivity(arguments[0])",
                         dict(task=task, exercise=exercise, boundary=boundary, secrets=list(REVIEW_SECRETS),
                              legacyFirefox=int(ff.version.split(".")[0]) < 153))

        run("start")
        if exercise == "reads":
            ff.switch(page)
            ff.click("#read")
            ff.switch(trace)
            boundary = run("mark")
            ff.switch(page)
            ff.click("#readAudio")
        elif exercise == "address":
            marker = remember_address(ff.js("return document.querySelector('#testAddress').value"))
            ff.switch(page)
            ff.js("document.querySelector('#marker').value = arguments[0]", marker)
            ff.click("#readMarker")
            wait_for(lambda: ff.js("return document.querySelector('#markerResult').textContent") ==
                     "Requested the counter without the address.", "counter response")
            ff.switch(trace)
            boundary = run("mark")
            ff.switch(page)
            ff.click("#sendMarker")
            wait_for(lambda: ff.js("return document.querySelector('#markerResult').textContent") ==
                     "Receiver confirmed this test address.", "marker response")
        elif exercise == "redirect":
            marker = remember_address(ff.js("return document.querySelector('#testAddress').value"))
            assert send(marker, "#keepMarker", "Keep") == (1, 0, 0)
            boundary = run("mark")
            assert send(marker, "#stripMarker", "Remove") == (0, 1, 0)
        else:
            boundary = run("mark")
        ff.switch(trace)
        run("compare")
        if exercise not in ("quiet", "off"):
            if exercise == "reads":
                opener = ff.element("#comparisonGuide [data-inspect=reports]")
                ff.call("WebDriver:ElementSendKeys", id=opener, text="\ue007")
                assert ff.js("return document.activeElement === document.querySelector('#reportRows th')")
            run("inspect")
            if exercise == "address":
                check_open_review(ff, popup, trace, directory, command, run)
        destinations(ff, "audit")
        run("erased")
        destinations(ff, "audit")
    assert delta(start) == (1, 1, 0)


def check_live_review(ff, page, popup, trace, server, directory, command):
    def fixture(button, output, expected):
        marker = remember_address(review(ff, "start"))
        ff.switch(page)
        ff.js("document.querySelector('#marker').value = arguments[0]", marker)
        ff.click(button)
        wait_for(lambda: ff.js("return document.querySelector(arguments[0]).textContent === arguments[1]",
                               output, expected), "independent receiver")
        ff.switch(trace)

    fixture("#reviewPair", "#markerResult", "Receiver confirmed this test address.")
    review(ff, "read")
    ff.call("WebDriver:ElementSendKeys", id=ff.element("#details [data-review=nearby]"), text="\ue007")
    review(ff, "pair")
    size = ff.call("WebDriver:GetWindowRect")
    width = ff.js("return outerWidth - innerWidth")
    ff.call("WebDriver:SetWindowRect", width=320+width, height=640)
    review(ff, "layout")
    ff.call("WebDriver:SetWindowRect", width=size["width"], height=size["height"])
    assert ff.js("""
        const live = document.querySelector('#live')
        return [...document.styleSheets].flatMap(sheet => [...sheet.cssRules]).some(rule =>
          rule.conditionText === 'print' && [...rule.cssRules].some(r =>
            live.matches(r.selectorText) && r.style.display === 'none'))
    """)

    def burst(count):
        ff.switch(page)
        ff.js("""
            const field = document.querySelector('#demoEmail')
            for (let i = 0; i < arguments[0]; i++) void field.value
        """, count)
        ff.switch(trace)

    ff.switch(page)
    ff.click("#testEmail")
    ff.switch(trace)
    burst(review(ff, "refresh"))
    review(ff, "discard")
    burst(1000)
    review(ff, "cap")
    review(ff, "erased")

    assert (server.review_marked, server.review_unmarked) == (0, 0)
    fixture("#keepMarker", "#redirectResult", "Image loaded for Keep. Check the counter in another tab.")
    assert (server.review_marked, server.review_unmarked) == (1, 0)
    review(ff, "keep")
    ff.click("#stop")
    review(ff, "erased")
    fixture("#stripMarker", "#redirectResult", "Image loaded for Remove. Check the counter in another tab.")
    assert (server.review_marked, server.review_unmarked) == (1, 1)
    review(ff, "strip")

    check_review_export(ff, popup, directory)
    ff.click("#trace.watching")
    ff.switch(trace)
    review(ff, "erased")
    ff.click("#actionCheck")
    wait_for(lambda: ff.js("return !document.querySelector('#actionBox').hidden"), "one action")
    ff.switch(page)
    ff.click("#testEmail")
    ff.switch(trace)
    review(ff, "action")
    ff.click("#start")
    wait_for(lambda: ff.js("return !document.querySelector('#live').hidden"), "expiry watch")
    ff.switch(page)
    ff.click("#testEmail")
    ff.switch(trace)
    review(ff, "open")
    ff.js("window.beforeExpiry = window.Date.now; window.Date.now = () => window.beforeExpiry() + 301000")
    review(ff, "erased")
    ff.js("window.Date.now = window.beforeExpiry; delete window.beforeExpiry")
    assert "elapsed" in ff.js("return document.querySelector('#message').textContent")
    synthetic = Path(__file__).with_name("stage17-synthetic.js").read_text("utf8")
    assert ff.js("return (" + synthetic + ")(false)")
    check_destinations(ff, page, popup, trace, server, directory, command)
    check_marked_requests(ff, page, popup, trace, server, directory, command)


def check_trace(ff, page, tab_id, command, screenshots, server, directory):
    ff.navigate(f"{ff.popup_url}?tabId={tab_id}")
    popup = open_panel(ff, "#trace", "trace.html", "#start")
    trace = ff.call("WebDriver:GetWindowHandle")["value"]
    assert ff.js("return !document.querySelector('#email').checked && document.querySelector('#canvas').checked")
    assert ff.js("return !document.querySelector('#query').checked && !document.querySelector('#audio').checked")
    assert ff.js("return !document.querySelector('#test').checked")
    ff.click("#audio")
    ff.click("#query")
    ff.click("#email")
    ff.click("#start")
    wait_for(lambda: ff.js("return document.querySelector('#stop').getClientRects().length"), "active trace")
    ff.switch(page)
    email = ff.js("return document.querySelector('#demoEmail').getAttribute('value')")
    assert email and email.endswith(".invalid")
    ff.click("#read")
    ff.switch(trace)
    wait_for(lambda: ff.js("return !!document.querySelector('#events button.read')"), "baseline canvas read")
    assert ff.js("return !!document.querySelector('#mark')?.getClientRects().length"), "Missing comparison marker"
    ff.click("#mark")
    ff.switch(page)
    ff.click("#testEmail")
    ff.switch(trace)
    wait_for(lambda: ff.js("""
        const has = (kind, text) => [...document.querySelectorAll('#events button.' + kind)]
          .some(button => button.textContent.includes(text))
        return has('read', 'Email field read') && has('read', 'Canvas') &&
               has('call', 'fetch') && has('request', 'localhost')
    """), "separate field, canvas, script call and browser observations")
    ff.click("#events button.request")
    visible = ff.js("return document.querySelector('#live').textContent")
    assert all(value not in visible for value in (MARKER, email, "data:image", "/hits"))
    assert "Request contents unknown" in visible and "Possible script host · localhost" in visible
    ff.screenshot(screenshots, "trace")

    # Compare all browser requests even when the timeline only shows page reads.
    row_id = ff.js("return document.querySelector('#events button.request').dataset.id")
    ff.js("""
        const filter = document.querySelector('#filter')
        filter.value = 'read'
        filter.dispatchEvent(new Event('change'))
    """)
    assert not ff.js("return !!document.querySelector('#events button.request')")
    ff.click("#finish")
    assert ff.js("""
        const rows = document.querySelectorAll('#comparisonRows tr')
        const [heading, before, after] = rows[0].cells
        return rows.length === 1 && heading.innerText.includes('GET') && heading.innerText.includes('localhost') &&
          before.innerText.trim() === '0' && !before.querySelector('button') &&
          after.querySelector('button[data-first][data-period=after]')?.innerText.trim() === '1'
    """)
    comparison = ff.js("return document.querySelector('#comparison').innerText")
    assert all(value not in comparison for value in (MARKER, email, "/hits", "http://"))
    after = ff.element("#comparisonRows [data-period=after]")
    ff.call("WebDriver:ElementSendKeys", id=after, text="\ue007")
    assert ff.js("return [...document.querySelectorAll('#traceReview [data-row]')].map(b => b.dataset.row)") == [row_id]
    ff.call("WebDriver:ElementSendKeys", id=ff.element("#traceReview [data-row]"), text="\ue007")
    details = ff.js("return document.querySelector('#traceReview .reviewDetail').innerText")
    assert "GET" in details and "localhost" in details and "Request contents unknown" in details
    assert "No single query value" in details
    ff.call("WebDriver:ElementSendKeys", id=ff.element("#traceReview [data-review=close]"), text="\ue007")
    assert ff.js("return document.activeElement === document.querySelector('#comparisonRows [data-period=after]')")
    assert ff.js("return document.querySelector('#filter').value") == "read"
    ff.screenshot(screenshots, "comparison")
    ff.js("""
        const filter = document.querySelector('#filter')
        filter.value = 'all'
        filter.dispatchEvent(new Event('change'))
    """)
    ff.switch(page)
    ff.click("#readAudio")
    ff.click("#sendExample")
    wait_for(lambda: ff.js("return document.querySelector('#deliveryResult').textContent.includes('Receiver confirmed')"),
             "positive receiver control")
    ff.switch(trace)
    wait_for(lambda: ff.js("""
        const live = document.querySelector('#events').innerText
        return live.includes('Audio read') && live.includes('Possible email in URL')
    """), "opt-in audio and query signals")
    ff.click("#events .request")
    wait_for(lambda: ff.js("return document.querySelector('#details').innerText.includes('HTTP 200')"), "response")
    details = ff.js("return document.querySelector('#details').innerText")
    assert "Prepared to send" in details and "Response started" in details
    assert "query value looked like an email" in details and "2 retained" in details
    assert all(value not in details for value in (email, "test.invalid", "/delivery"))
    ff.screenshot(screenshots, "evidence")

    def check_separation():
        # Verify while both the trace and a saved alias are present.
        previous = ff.call("WebDriver:GetWindowHandle")["value"]
        ff.switch(popup)
        snapshot = command("receipt")["snapshot"]
        check_identification(snapshot)
        assert all(e["kind"] in ("request", "canvas") for e in snapshot["events"])
        assert all(value not in json.dumps(snapshot) for value in
                   (email, "/hits", "test-mask", "shop.test", "mailer.test", '"script":', '"comparison":',
                    "queryHint", "testHint", "test.invalid", "/delivery", "getChannelData"))
        assert any(e.get("sendStage") and e.get("responseStage") and e["type"] == "xmlhttprequest"
                   for e in snapshot["events"])
        ff.switch(previous)

    check_trace_tools(ff, screenshots, check_separation)
    ff.click("#clear")
    assert not ff.js("return document.querySelector('#events').childElementCount")
    assert not ff.js("return !!document.querySelector('#comparisonRows tr,#reportRows tr')")
    assert ff.js("return !!document.querySelector('#mark').getClientRects().length")
    ff.switch(page)
    ff.click("#read")
    ff.switch(trace)
    wait_for(lambda: ff.js("return !!document.querySelector('#events button.read')"), "trace after clearing rows")
    ff.click("#stop")
    wait_for(lambda: ff.js("""
        return document.querySelector('#live').hidden && !document.querySelector('#events').childElementCount
    """), "stopped trace with no retained rows")
    ff.click("#canvas")
    ff.click("#test")
    ff.click("#start")
    marker = wait_for(lambda: ff.js("return document.querySelector('#testAddress').value"), "test address")
    assert re.fullmatch(r"te-[a-f0-9]{32}@example[.]invalid", marker)
    ff.switch(page)
    ff.js("document.querySelector('#marker').value = arguments[0]", marker)
    ff.click("#readMarker")
    wait_for(lambda: ff.js("return document.querySelector('#markerResult').textContent.includes('counter')"),
             "unrelated request")
    ff.switch(trace)
    wait_for(lambda: ff.js("return document.querySelector('#events').textContent.includes('HTTP 200')"),
             "unrelated counter in trace")
    assert ff.js("return document.querySelector('#showExact').disabled")
    ff.switch(page)
    ff.click("#sendMarker")
    wait_for(lambda: ff.js("return document.querySelector('#markerResult').textContent.includes('Receiver confirmed')"),
             "digest from local receiver")
    ff.switch(trace)
    wait_for(lambda: ff.js("return !document.querySelector('#showExact').disabled"), "observed test address")
    ff.click("#showExact")
    assert ff.js("return document.querySelectorAll('#events .request').length") == 1
    details = ff.js("return document.querySelector('#details').innerText")
    assert "Test address matched" in details and marker not in details
    ff.switch(popup)
    snapshot = json.dumps(command("receipt")["snapshot"])
    saved = ff.js("""return Promise.all([browser.storage.local.get(null), browser.storage.session.get(null)])
                     .then(entries => JSON.stringify(entries))""")
    for data in (snapshot, saved):
        assert not re.search(r"te-[0-9a-f]{32}|example\.invalid|testHint|queryHint|testAddress|/marker", data)
    ff.switch(trace)
    ff.click("#clear")
    assert ff.js("return document.querySelector('#testAddress').value") != marker
    ff.click("#stop")
    assert ff.js("return !document.querySelector('#testAddress').value")
    print("Verified signed browser stages, inspector filters and isolated test-address tracing.")
    check_live_review(ff, page, popup, trace, server, directory, command)
    ff.call("WebDriver:CloseWindow")
    ff.switch(popup)

    # A fresh watch leaves email reads off. The script call is still visible.
    ff.navigate(f"{ff.popup_url}?tabId={tab_id}")
    open_panel(ff, "#trace", "trace.html", "#start")
    trace = ff.call("WebDriver:GetWindowHandle")["value"]
    ff.click("#start")
    wait_for(lambda: ff.js("return document.querySelector('#stop').getClientRects().length"), "canvas-only trace")
    ff.click("#mark")
    ff.switch(page)
    ff.click("#testEmail")
    ff.switch(trace)
    wait_for(lambda: ff.js("return !!document.querySelector('#events .call')"), "fetch under default watch")
    assert not ff.js("return document.querySelector('#events').textContent.includes('Email field read')")
    wait_for(lambda: ff.js("return !!document.querySelector('#events .request')"), "request after marker")
    ff.click("#finish")
    assert ff.js("return !!document.querySelector('#comparisonRows tr')")
    review(ff, "open")
    ff.switch(page)
    ff.navigate(ff.js("return location.href"))
    ff.switch(trace)
    wait_for(lambda: ff.js("""
        return document.querySelector('#live').hidden && !document.querySelector('#events').childElementCount
    """), "watch erased after reloading the selected document")
    review(ff, "erased")
    assert not ff.js("return !!document.querySelector('#comparisonRows tr,#reportRows tr')")
    ff.call("WebDriver:CloseWindow")
    ff.switch(popup)
    print("Opt-in reads, request comparison, clear, stop, navigation and receipt separation passed")


def check_tab_protections(ff, server, page, popup, tab_id, command):
    ff.switch(page)
    ff.navigate(server.url + "?controls")
    before = server.hits
    ff.click("#emptyPost")
    wait_for(lambda: ff.js("return document.querySelector('#postResult').textContent.startsWith('Test finished')"),
             "empty POST to the local test server")
    assert server.hits == before + 1
    ff.switch(popup)
    command("mode", mode="strict")
    ff.switch(page)
    assert ff.js("return request(1)") == [False]
    ff.switch(popup)
    ff.navigate(f"{ff.popup_url}?tabId={tab_id}")
    wait_for(lambda: any(e.get("type") == "image" and e["outcome"] == "cancelled"
                         for e in command()["events"]), "image cancelled")
    harness = Path(__file__).with_name("tab-protections.js").read_text("utf8")
    other = ff.call("WebDriver:NewWindow", type="tab")["handle"]
    try:
        ff.switch(other)
        second = server.url + "?second-tab"
        ff.navigate(second)
        assert ff.js("return request(1)") == [False]
        ff.switch(popup)
        args = {"tabId":tab_id, "firefox":True, "secondUrl":second}
        assert ff.js("return (" + harness + ")(arguments[0])", args)
    finally:
        ff.switch(other)
        ff.call("WebDriver:CloseWindow")
        ff.switch(popup)
    assert server.hits == before + 1
    command("mode", mode="standard")
    print("Verified Stage 16 firefox tab protections", flush=True)


def check_stages_and_cleanup(ff, server, page, popup, tab_id, command):
    ff.switch(page)
    ff.navigate(server.url + "cacheable?stream")
    ff.js("window.streamResult = fetch('/slow?hold=1').then(r => r.text())")
    ff.switch(popup)
    ff.navigate(f"{ff.popup_url}?tabId={tab_id}")

    def stream():
        return next((e for e in command()["events"] if e.get("type") == "xmlhttprequest"), None)

    # Do not finish the response until the *open* details show both stages.
    try:
        entry = wait_for(stream, "streaming request")
        ff.click('.event[data-id="' + str(entry["id"]) + '"]')
        wait_for(lambda: ff.js("return document.querySelector('.insight-stages')?.textContent"
                               " === 'Prepared to send'"), "preparation before headers")
        server.begin.set()
        wait_for(lambda: ff.js("return document.querySelector('.insight-stages')?.textContent"
                               ".includes('Response started')"), "first byte in the open detail", 5)
        current = stream()
        assert current["id"] == entry["id"] and current["sendStage"] and current["responseStage"]
        assert current["outcome"] == "unconfirmed"
        assert ff.js("return document.querySelector('.insight-facts').innerText.includes('Unconfirmed')")
    finally:
        server.begin.set()
        server.finish.set()
    wait_for(lambda: ff.js("return document.querySelector('.insight-facts')?.innerText.includes('Completed')"),
             "stream completion in open detail")
    assert stream()["outcome"] == "completed"
    ff.switch(page)
    assert ff.js("return window.streamResult") == "12"
    ff.switch(popup)
    ff.click("#back")

    # Close only newly created tabs in this isolated profile before the preview
    # can start. A successful preview is already checked by check_receipt.
    ff.js("""
        window.closedPreviews = 0
        window.closePreview = tab => browser.tabs.remove(tab.id).then(() => window.closedPreviews++)
        browser.tabs.onCreated.addListener(window.closePreview)
    """)
    try:
        for count, button in enumerate(("#inspect", "#print"), 1):
            if button == "#print":
                ff.click("#export")
            ff.click(button)
            wait_for(lambda: ff.js("return window.closedPreviews") == count, "early closure of " + button)
    finally:
        ff.js("browser.tabs.onCreated.removeListener(window.closePreview)")
    ff.click("#back")

    def previews_gone():
        return ff.js("""return browser.storage.session.get(null).then(data =>
            !Object.entries(data).some(([key, value]) => /^(inspect|print):/.test(key) || value?.snapshot))""")

    assert previews_gone()

    # Wait for the fixture's initial drawing. Queue one more before confirming
    # Clear, then wait beyond the 180 ms canvas batch and 75 ms session flush.
    wait_for(lambda: any(e["kind"] == "canvas" for e in command()["events"]), "initial batch")
    ff.click("#clear")
    ff.switch(page)
    ff.js("readDrawing()")
    ff.switch(popup)
    ff.js("document.querySelector('#confirmClear').click()")
    wait_for(lambda: ff.js("return !document.querySelector('#home').hidden"), "Clear acknowledgement")
    assert not command()["events"]
    time.sleep(0.5)
    assert not command("receipt")["snapshot"]["events"], "Pre-clear activity returned"
    assert previews_gone()
    ff.switch(page)
    ff.js("readDrawing()")
    ff.switch(popup)
    batch = wait_for(lambda: command()["events"], "post-clear drawing")
    assert len(batch) == 1 and batch[0]["api"] == "toDataURL" and batch[0]["count"] == 1
    print("Streaming detail refreshed before completion. Closed previews and queued drawing cleared.")


class EvictionFailure(AssertionError):
    """Do not inspect the page or reuse a timed-out Marionette connection."""


def eviction_burst(ff, page, trace, count):
    # A per-read socket timeout does not bound a whole Marionette command.
    # On expiry break the connection and fail the disposable run outright.
    expired = False

    def expire():
        nonlocal expired
        expired = True
        ff.conn.shutdown(socket.SHUT_RDWR)

    timer = threading.Timer(20, expire)
    timer.start()
    try:
        ff.switch(page)
        result = ff.js(EVICTION_DRIVER + "\nreturn evictionBurst(arguments[0])", count)
        ff.switch(trace)
    except Exception:
        result = "driver"
    finally:
        timer.cancel()
        timer.join()
    if expired:
        return "timeout"
    return result if result in (None, "fetch", "status", "body", "timeout") else "driver"


def check_repeat_eviction(ff, page, trace, links, verdict):
    print("Testing request eviction")
    reason = "driver"
    try:
        for count, retained, dropped in ((0, 3, 0), (197, 200, 0), (1, 200, 1), (1, 200, 2), (1, 200, 3)):
            if count:
                reason = eviction_burst(ff, page, trace, count)
                if reason:
                    raise EvictionFailure
            reason = "discard"
            wait_for(lambda: ff.js(EVICTION_DRIVER + "\nreturn retainedRows(arguments[0])",
                                   dict(retained=retained, dropped=dropped)), "retained and discarded rows")
            reason = "withdrawal"
            assert ff.js(EVICTION_DRIVER + "\nreturn repeatEvidence(arguments[0])",
                         dict(links=links, verdict=verdict, dropped=dropped))
    except Exception:
        print("Repeat eviction", reason, flush=True)
        raise EvictionFailure("Repeat eviction " + reason) from None


def check_repeated_address(ff, server, page, popup, tab_id, command, screenshots, baseline=False):
    cases = json.loads(Path(__file__).with_name("repeat-cases.json").read_text("utf-8"))
    sequence = "AABBA" if baseline else "ABA"
    start = "#baseline" if baseline else "#repeat"
    if baseline:
        cases = {key: cases[key] for key in ["query", "digest", "independent", "post"]}
        cases["variable"] = "Baseline varied"
    # Firefox 153 introduced documentId on messaging and webRequest events.
    # Still verify the rows, pass assignments, and receiver on older builds.
    # There must be no claim of a change or fixed value without that identity.
    legacy = int(ff.version.split(".")[0]) < 153
    ff.switch(page)
    ff.navigate(server.url + ("repeat?passes=5" if baseline else "repeat"))
    ff.click("summary")
    ff.switch(popup)
    ff.navigate(f"{ff.popup_url}?tabId={tab_id}")
    open_panel(ff, "#trace", "trace.html", "#options")
    trace = ff.call("WebDriver:GetWindowHandle")["value"]
    available = ff.js("return !!document.querySelector(arguments[0])?.getClientRects().length", start)
    assert available, f"{sequence} test unavailable in Trace"
    if baseline:
        ff.screenshot(screenshots, "baseline-options")
    ff.click(start)
    secrets = set()

    def sha(value):
        return hashlib.sha256(value.encode("ascii")).hexdigest()

    def clean(value, stored=False):
        data = json.dumps(value)
        if stored:
            assert not re.search(r'classification|"pass":|"category":|followed the changes|Same value each time|Baseline varied|"AABBA"', data)
        assert not re.search(r"te-[0-9a-f]{32}|example[.]invalid|repeatAddress|testHint|queryHint|trialMatch|passNumber|/probe[?]", data)
        assert not any(token in data for token in secrets), "Generated marker or digest leaked"

    def ready(number):
        wait_for(lambda: ff.js("""
            return document.querySelector("#passStatus").textContent.includes(arguments[0]) &&
              !document.querySelector("#startPass").disabled
        """, f"Pass {number} of {len(sequence)}"), f"Pass {number} ready")

    def end_pass():
        # Switching back to Trace and inserting rows can move the control.
        # Wait for its centre to be hittable before the single WebDriver click.
        wait_for(lambda: ff.js("""
            const button = document.getElementById("endPass");
            if (!button || button.disabled || !button.getClientRects().length) return false;
            button.scrollIntoView({block:"center", behavior:"instant"});
            const rect = button.getBoundingClientRect();
            return button.contains(document.elementFromPoint(rect.x + rect.width/2, rect.y + rect.height/2));
        """), "End pass ready for a click")
        ff.click("#endPass")

    for scenario, expected in cases.items():
        print("Testing", sequence, scenario)
        ff.switch(page)
        ff.js("""
            document.querySelector('#resetExample').click()
            const example = document.querySelector('#example')
            example.value = arguments[0]
            example.dispatchEvent(new Event('change'))
        """, "query" if scenario == "variable" else scenario)
        assert ff.js("return !!document.getElementById('fixed').getClientRects().length") == (scenario == "noRead")
        addresses = {}
        actions = 0
        for number, label in enumerate(sequence, 1):
            ff.switch(trace)
            ready(number)
            current = ff.js("return document.querySelector('#repeatAddress').value")
            assert re.fullmatch(r"te-[a-f0-9]{32}@example[.]invalid", current)
            if label not in addresses:
                assert current not in secrets, f"Expected a new test value for {label}"
                addresses[label] = current
            assert addresses[label] == current, f"Unexpected address on pass {number}"
            if number == 1 and scenario == "noRead":
                ff.switch(page)
                ff.js("document.getElementById('fixed').value = arguments[0]", current)
                ff.switch(trace)
            secrets.update((current, sha(current)))
            ff.call("WebDriver:ElementSendKeys", id=ff.element("#startPass"), text="\ue007")
            # Omitting the second unchanged action rules out a stable baseline.
            if scenario == "variable" and number == 2:
                end_pass()
                continue
            actions += 1
            ff.switch(page)
            ff.js("document.getElementById('sample').value = arguments[0]", current)
            ff.click("#perform")
            wait_for(lambda: ff.js("""
                const status = document.getElementById("feedback").dataset
                return status.pass === arguments[0] && status.ok === 'true'
            """, str(actions)), "local example completed")
            if scenario != "readOnly":
                sent = {"noRead": addresses["A"], "independent": addresses["A"],
                        "digest": sha(current), "unrelated": "counter",
                        "otherEncoding": base64.b64encode(current.encode()).decode()}.get(scenario, current)
                assert ff.js("return document.getElementById('feedback').dataset.check") == sha(sent)
            ff.switch(trace)
            if scenario != "readOnly":
                wait_for(lambda: ff.js("""
                    return [...document.querySelectorAll('#events .request')].filter(el =>
                      el.textContent.includes('HTTP 200')).length
                """) == actions, "completed requests")
            end_pass()
        verdicts = wait_for(lambda: ff.js("""
            return [...document.querySelectorAll('#repeatResults h3')].map(el => el.textContent)
        """), "repeat verdict")
        if legacy:
            assert verdicts == ["Inconclusive"], (scenario, verdicts)
            assert ff.js("return document.getElementById('repeatResults').innerText"
                         ".includes('could not identify the document')")
        else:
            assert verdicts == [expected], (scenario, verdicts)
        if scenario == "variable":
            ff.screenshot(screenshots, "baseline-varied")
        if scenario == "query":
            assert not ff.js("return document.querySelector('#repeatAddress').value")
            ff.screenshot(screenshots, "baseline" if baseline else "repeat")
        assert not ff.js("return document.querySelectorAll('#events .read,#events .call').length")
        assert ff.js("return document.querySelectorAll('#events .request').length") == (0 if scenario == "readOnly" else actions)
        if scenario != "readOnly":
            ids = ff.js("return [...document.querySelectorAll('#events .request')].map(el => el.dataset.id).reverse()")
            links = [[f"View row {row}"] for row in ids]
            if scenario == "variable":
                links.insert(1, [])
            assert len(links) == len(sequence)
            assert ff.js("""
                return [...document.querySelectorAll('#repeatResults article ol li')].map(item =>
                    [...item.querySelectorAll('button')].map(el => el.textContent))
            """) == links
            if baseline:
                assert "Company unknown" in ff.js("return document.querySelector('#repeatResults article').innerText")
                assert "standard" in ff.js("return document.querySelector('#repeatResults').innerText").lower()
            selected = 3 if baseline else 2
            link = ff.element(f"#repeatResults li:nth-child({selected}) button")
            ff.call("WebDriver:ElementSendKeys", id=link, text="\ue007")
            wait_for(lambda: ff.js("return document.activeElement.id === 'details'"), "repeat row focus")
            assert f"Pass {selected}" in ff.js("return document.querySelector('#details').innerText")
            clean(ff.js("return document.querySelector('#details').innerText"))
            assert not ff.js("return !!document.querySelector('#details [data-review], #traceReview:not([hidden])')")
        clean(ff.js("return document.querySelector('#repeatResults').innerText"))
        clean(ff.js("return Promise.all([browser.storage.local.get(null), browser.storage.session.get(null)])"), stored=True)
        ff.switch(popup)
        receipt = command("receipt")
        clean(receipt, stored=True)
        assert any(e.get("type") == "xmlhttprequest" for e in receipt["snapshot"]["events"])
        if scenario == "digest":
            open_panel(ff, "#inspect", "inspector.html", "#saveHistory")
            ff.click("#saveHistory")
            wait_for(lambda: ff.js("return !!document.querySelector('#historyList .openHistory')"), "history")
            clean(ff.js("""
                return SnapshotHistory.list().then(async ([{id}]) => {
                  const record = await SnapshotHistory.read(id)
                  await SnapshotHistory.remove([id])
                  return record
                })
            """))
            ff.call("WebDriver:CloseWindow")
            ff.switch(popup)
            ff.click("#export")
            open_panel(ff, "#print", "receipt.html", "main:not([hidden])")
            clean(ff.js("return document.querySelector('main').innerText"))
            ff.call("WebDriver:CloseWindow")
            ff.switch(popup)
            ff.click("#back")
        if scenario == "query" and not baseline:
            ff.switch(trace)
            check_repeat_eviction(ff, page, trace, [item[0] for item in links], verdicts[0])
        ff.switch(trace)
        ff.click("#clear")
        ready(1)
        assert not ff.js("return document.querySelectorAll('#repeatResults h3,#events .request').length")
    # Clear collapses the result list below the fold. Wait for the layout
    # and scroll position before sending a real pointer click to the header.
    assert ff.js("""
        const button = document.getElementById('stop')
        button.scrollIntoView({behavior:'instant', block:'center'})
        return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
            const rect = button.getBoundingClientRect()
            resolve(document.elementFromPoint(rect.x + rect.width/2, rect.y + rect.height/2) === button)
        })))
    """), "Stop was not the pointer target"
    # Observe the trusted event after the button handler runs. Do not retry
    # the click or allow a delay for the live data to disappear.
    ff.js("""
        const stop = document.getElementById('stop')
        stop.addEventListener('click', event => {
            stop.dataset.clickSeen = String(event.isTrusted)
            stop.dataset.cleared = String(document.getElementById('live').hidden &&
                !document.getElementById('repeatAddress').value &&
                !document.getElementById('events').childElementCount &&
                !document.getElementById('repeatResults').textContent)
        }, {once:true})
    """)
    ff.click("#stop")
    assert ff.js("return document.getElementById('stop').dataset.clickSeen === 'true'"), "Stop missed the click"
    assert ff.js("return document.getElementById('stop').dataset.cleared === 'true'"), "Stop did not erase on click"
    assert ff.js("""
        return document.getElementById('live').hidden && !document.getElementById('repeatAddress').value
            && !document.getElementById('events').childElementCount
            && !document.getElementById('repeatResults').textContent
    """), "Trace stopped without erasing the live test"
    ff.click(start)
    ready(1)
    ff.switch(page)
    ff.navigate(server.url)
    ff.switch(trace)
    wait_for(lambda: ff.js("return document.querySelector('#repeatBox').hidden"), "navigation reset")
    assert not ff.js("return document.querySelector('#repeatAddress').value")
    ff.call("WebDriver:CloseWindow")
    ff.switch(popup)
    ff.navigate(f"{ff.popup_url}?tabId={tab_id}")
    if legacy:
        print(f"Document identity unavailable. All {len(cases)} comparisons required Inconclusive.")
    if baseline:
        print("Baseline passed 25 live passes, 24 receiver checks, signed evidence separation and erasure.")
    else:
        print("Repeat a test passed 24 live observations, 21 receiver checks, signed evidence separation and erasure.")


def check_history_comparison(ff, original, screenshots):
    """Compare two profile-signed snapshots with and without an unchanged visit."""
    baseline_id = ff.js("""
        const snapshot = arguments[0]
        snapshot.events[2].status = 404
        return Receipts.create(snapshot).then(record => SnapshotHistory.save(record, 1))
    """, original["snapshot"])
    # Add a second saved copy as another inspector tab would. Its rows are
    # deliberately ordered differently, with no initial canvas observation.
    other_id = ff.js("""
        const snapshot = arguments[0]
        const [, , analytics, image] = snapshot.events
        const time = new Date().toISOString()
        return Receipts.create({...snapshot, events:[
          {...image, host:"b.test", time},
          {...analytics, time},
          {...image, host:"z.test", status:204, time}
        ]}).then(record => SnapshotHistory.save(record, 1))
    """, original["snapshot"])

    def visible(selector):
        return ff.js("return !!document.querySelector(arguments[0])?.getClientRects().length", selector)

    def use_saved(snapshot_id, additional=None):
        ff.click("#compareToggle")
        wait_for(lambda: visible("#comparisonPanel"), "comparison panel")
        options = wait_for(lambda: ff.js("""
            return Array.from(document.getElementById("compareSaved").options, item => item.value).filter(Boolean)
        """), "other saved snapshot")
        expected = [str(snapshot_id)] + ([str(additional)] if additional else [])
        assert options == expected, "Picker should exclude the displayed checkpoint"
        ff.js("""
            const picker = document.querySelector("#compareSaved")
            picker.value = arguments[0]
            picker.dispatchEvent(new Event("change", {bubbles:true}))
        """, str(snapshot_id))
        ff.click("#useComparison")
        wait_for(lambda: visible("#comparisonResult"), "verified history comparison")
        assert not visible("#comparisonError")

    use_saved(other_id, baseline_id)
    assert "partial" in ff.js("return document.querySelector('#comparisonWarnings').innerText").lower()
    group = '#comparisonRows .comparisonGroup[data-kind="{}"]'
    for kind, host in (("onlyA", "a.test"), ("onlyB", "b.test"), ("changed", "z.test")):
        assert host in ff.js("return document.querySelector(arguments[0]).innerText", group.format(kind))
    assert not visible(group.format("same"))
    ff.click("#includeSame")
    assert "analytics.google.com" in ff.js("return document.querySelector(arguments[0]).innerText",
                                           group.format("same"))
    for side, row in (("A", 2), ("B", 3)):
        button = group.format("changed") + f' button[data-side="{side}"]'
        ff.call("WebDriver:ElementSendKeys", id=ff.element(button), text="\ue007")
        wait_for(lambda: visible(f'#comparisonEvidence tr[data-row="{row}"]'), "original " + side + " row")
        assert visible("#comparisonResult")
        assert ff.js("""return Array.from(document.querySelectorAll('#comparisonEvidence tr[data-row]'),
            tr => Number(tr.dataset.row))""") == [row]
        detail = ff.js("return document.querySelector('#comparisonEvidence').innerText")
        assert "Receipt " + side in detail and ("Cancelled" if side == "A" else "HTTP 204") in detail
    ff.screenshot(screenshots, "receipt-comparison")
    ff.click("#repeatBaseline summary")
    ff.js("""
        const menu = document.querySelector("#baselineSaved")
        menu.value = arguments[0]
        menu.dispatchEvent(new Event("change"))
    """, str(baseline_id))
    ff.click("#useBaseline")
    wait_for(lambda: visible(group.format("varied")), "variable baseline")
    assert "analytics.google.com" in ff.js("return document.querySelector(arguments[0]).innerText",
                                         group.format("varied"))
    assert visible(group.format("changed"))
    ff.click(group.format("varied") + ' button[data-side="Repeat"]')
    assert visible('#comparisonEvidence tr[data-row="3"]')
    assert "HTTP 404" in ff.js("return document.querySelector('#comparisonEvidence').innerText")
    ff.screenshot(screenshots, "three-visits")
    ff.click("#removeBaseline")
    wait_for(lambda: visible("#comparisonResult"), "recovered pair")
    assert not visible(group.format("varied"))
    assert ff.js("return document.querySelector('#comparisonSources').childElementCount") == 2
    ff.click("#closeComparison")
    assert not visible("#comparisonPanel")
    assert not ff.js("return !!document.querySelector('#comparisonRows .comparisonGroup, #comparisonEvidence tr[data-row]')")
    assert ff.js("return document.querySelector('#site').innerText") == original["snapshot"]["site"]
    ff.js("return SnapshotHistory.remove(arguments[0])", [other_id, baseline_id])

    # Distinct checkpoints with identical observations are valid inputs.
    repeated_id = ff.js("""return Receipts.create(arguments[0])
        .then(copy => SnapshotHistory.save(copy, 1))""", original["snapshot"])
    use_saved(repeated_id)
    if not ff.js("return document.getElementById('includeSame').checked"):
        ff.click("#includeSame")
    assert ff.js("""return [...document.querySelectorAll('#comparisonRows .comparisonGroup')]
        .map(item => item.dataset.kind)""") == ["same"] * 3
    ff.click("#closeComparison")
    ff.js("return SnapshotHistory.remove([arguments[0]])", repeated_id)
    print("Verified signed history comparison, original row numbers and cleared comparison.")


def check_page_summary(ff, directory, screenshots):
    """Signed local fixture with a canvas batch before the first request and reversed host order."""
    record = ff.js("""
        const time = new Date().toISOString();
        const image = {kind:"request", time, method:"GET", type:"image", mode:"standard", outcome:"completed"};
        return Receipts.create({site:"summary.test", browser:"Firefox", version:browser.runtime.getManifest().version,
          identificationVersion:1, partial:true, mode:"standard", events:[
            {kind:"canvas", time, host:"summary.test", api:"toBlob", count:5},
            {...image, id:99, host:"z.test", outcome:"cancelled", reason:"tab", action:"block"},
            {...image, host:"analytics.google.com", endpoint:"ga4-collect"},
            {...image, host:"a.test"}
          ]});
    """)
    popup = ff.call("WebDriver:GetWindowHandle")["value"]

    def preview(view, selector):
        known = set(ff.call("WebDriver:GetWindowHandles"))
        assert ff.js("return RequestInspector.open(arguments[0], true, arguments[1])", record, view)
        new = wait_for(lambda: set(ff.call("WebDriver:GetWindowHandles")) - known, view)
        ff.switch(new.pop())
        wait_for(lambda: ff.js("return document.querySelector(arguments[0])?.getClientRects().length", selector), view)
        return ff.call("WebDriver:GetWindowHandle")["value"]

    def labels():
        return ff.js("""return [...document.querySelectorAll('#findings li')].map(el =>
            el.textContent.replace('View row', 'Row'))""")

    def count(selector="tbody tr"):
        return ff.js("return document.querySelectorAll(arguments[0]).length", selector)

    def enter(selector):
        ff.call("WebDriver:ElementSendKeys", id=ff.element(selector), text="\ue007")

    inspect = preview("inspector", "#report")
    expected = labels()
    assert len(expected) == 3, expected
    assert "tab block" in expected[0] and "Row 2" in expected[0]
    assert "Row 3" in expected[1] and "Rows 2 and 4" in expected[2]
    assert not re.search(r"test address|SHA-256|pass [AB]", " ".join(expected), re.I)
    story = ff.js("return document.querySelector('#story').innerText")
    ff.switch(popup)
    preview("receipt", "main:not([hidden])")
    assert labels() == expected and ff.js("return document.querySelector('#story').innerText") == story
    line = ff.js("return document.querySelectorAll('tbody tr')[1].innerText")
    assert "Row 2" in line and "z.test" in line
    ff.call("WebDriver:CloseWindow")
    ff.switch(inspect)

    ff.js("return browser.tabs.getCurrent().then(tab => browser.tabs.setZoom(tab.id, 2))")
    jump = "#findings li:first-child button"
    assert ff.js("return document.querySelector(arguments[0]).textContent", jump) == "View row 2"
    ff.click('#companies button[value="Google"]')
    ff.call("WebDriver:ElementSendKeys", id=ff.element("#search"), text="analytics.google.com")
    ff.js("""const filter = document.querySelector('#filter')
        filter.value = 'matches'
        filter.dispatchEvent(new Event('change'))""")
    ff.click("#outcomes .completed")
    assert count() == 1
    enter(jump)
    assert count() == 1 and ff.js("""return document.activeElement.matches('details[open] tbody tr[tabindex="-1"]')
        && document.activeElement.innerText.startsWith('#2 ')""")
    assert ff.js("return document.documentElement.scrollWidth <= innerWidth")
    ff.screenshot(screenshots, "summary-row")
    enter("#reset")
    assert count() == 3
    enter("#findings li:last-child button")
    assert count("details[open] tbody tr") == 2
    assert ff.js("return document.activeElement.innerText.startsWith('#2 ')")
    ff.call("WebDriver:ElementSendKeys", id=ff.element("#search"), text="analytics.google.com")
    assert count() == 1 and ff.js("return document.querySelector('tbody tr').textContent.startsWith('#3 ')")
    ff.js("return browser.tabs.getCurrent().then(tab => browser.tabs.setZoom(tab.id, 1))")

    ff.click("#saveHistory")
    try:
        wait_for(lambda: ff.js("return !document.querySelector('#showHistory').disabled"), "history save completion")
        ff.click("#historyList .openHistory")
    except Exception:
        # Report only fixed states. A failed click and a failed write need different fixes.
        try:
            phase = ff.js("""
                if (document.querySelector('#showHistory').disabled) return 'busy';
                if (document.querySelector('#historyList .openHistory')) return 'ready';
                const status = document.querySelector('#historyStatus').textContent;
                if (/could not|unavailable/i.test(status)) return 'error';
                return SnapshotHistory.list().then(rows => rows.length ? 'stored' : 'empty');
            """)
        except Exception:
            phase = "unknown"
        print("History save", phase, flush=True)
        raise
    wait_for(lambda: ff.js("return document.querySelector('#origin').textContent.includes('Local history')"),
             "saved summary")
    assert labels() == expected and count() == 3
    check_history_comparison(ff, record, screenshots)
    assert labels() == expected and count() == 3
    enter(jump)
    path = directory / "summary.json"

    def upload():
        path.write_text(json.dumps(record), "utf-8")
        ff.call("WebDriver:ElementSendKeys", id=ff.element("#file"), text=str(path))

    upload()
    wait_for(lambda: ff.js("return document.querySelector('#origin').textContent.startsWith('Signature')"),
             "imported summary")
    assert labels() == expected and count() == 3
    enter(jump)
    record["snapshot"]["events"][1]["host"] = "edited.test"
    upload()
    wait_for(lambda: ff.js("return !document.querySelector('#notice').hidden"), "rejected summary")
    assert ff.js("return document.querySelector('#report').hidden && !document.querySelector('#story').textContent")
    assert not count("#groups tr, #findings li")
    if ff.js("return document.getElementById('historyPanel').hidden"):
        ff.click("#showHistory")
    ff.click("#historyList .removeHistory")
    ff.click("#confirmDelete")
    wait_for(lambda: ff.js("return document.querySelector('#historyCount').innerText.includes('No saved snapshots')"),
             "summary history deleted")
    ff.call("WebDriver:CloseWindow")
    ff.switch(popup)
    print("Verified summary row focus, filters, print, history, import and rejection of edited JSON.")


def check_navigation(ff, server, page, popup, command):
    # The usual popup tab automatically polls state on changes and could fix
    # stale site attribution before the next request. Detach it from this tab.
    ff.navigate(ff.popup_url)
    other = server.url.replace("localhost", "127.0.0.1")
    ff.switch(page)
    ff.navigate(server.url + "cacheable?first")
    listen = "window.addEventListener('pageshow', e => { if (e.persisted) window.restored = true })"
    ff.js(listen)

    def probe(visit, host, blocked, prior=0):
        # Observe the receiver before consulting the popup or requesting state.
        hits = server.hits
        loaded = ff.js("return imageRequest('127.0.0.1', 'pixel.png?visit=' + arguments[0])", visit)
        assert loaded == (not blocked) and server.hits - hits == int(not blocked), visit
        ff.switch(popup)

        def settled():
            state = command()
            rows = [e for e in state["events"] if e["id"] > prior and e.get("type") == "image"
                    and e["host"] == "127.0.0.1" and (blocked or e.get("status") == 200)
                    and e.get("initiator") == host and e.get("thirdParty") == (host == "localhost")]
            if rows and rows[-1]["outcome"] != "unconfirmed":
                return state, rows[-1]

        state, row = wait_for(settled, visit + " attribution")
        assert state["site"] == host and row["reason"] == ("tab" if blocked else "default"), visit
        assert row["outcome"] == ("cancelled" if blocked else "completed")
        snap = command("receipt", site=host, pageId=state["pageId"])["snapshot"]
        assert snap["site"] == host
        signed = next(e for e in snap["events"] if e["id"] == row["id"])
        assert signed["initiator"] == host and signed["outcome"] == row["outcome"]
        return state, row

    original, row = probe("before", "localhost", False)
    command("blockMatch", pageId=original["pageId"], eventId=row["id"])
    ff.switch(page)
    blocked, row = probe("blocked", "localhost", True, row["id"])
    ff.switch(page)
    ff.js("location.href = arguments[0]", other + "nothing")
    assert server.nothing.wait(5), "HTTP 204 navigation did not reach receiver"
    assert ff.js("return location.hostname") == "localhost"
    kept, _ = probe("after204", "localhost", True, row["id"])
    assert kept["pageId"] == blocked["pageId"] == original["pageId"], "204 discarded the active page"
    ff.switch(page)
    ff.navigate(other + "cacheable?second")
    ff.js(listen)
    second, _ = probe("second", "127.0.0.1", False)
    seen = {original["pageId"], second["pageId"]}
    for move, host in (("Back", "localhost"), ("Forward", "127.0.0.1")):
        ff.switch(page)
        ff.call("WebDriver:" + move)
        wait_for(lambda: ff.js("return location.hostname === arguments[0] && window.restored", host),
                 move + " from the back-forward cache")
        restored, _ = probe(move, host, host == "localhost")
        assert restored["pageId"] not in seen and restored["partial"]
        seen.add(restored["pageId"])
        assert all(e.get("initiator", host) == host for e in restored["events"])
    print("Tab block and signed attribution verified after HTTP 204 and cached Back and Forward.")


def exercise(ff, server, directory, rounds, screenshots, repeat=False, baseline=False, review_only=False):
    page = ff.call("WebDriver:GetWindowHandle")["value"]
    ff.navigate(server.url)
    assert ff.js("return document.title") == "Transparency Engine test page"
    popup = ff.call("WebDriver:NewWindow", type="tab")["handle"]
    ff.switch(popup)
    ff.navigate(ff.popup_url)
    tab_id = ff.js("""
        return browser.tabs.query({}).then(tabs => tabs.find(t => t.url === arguments[0]).id)
    """, server.url)
    ff.navigate(f"{ff.popup_url}?tabId={tab_id}")
    assert ff.js("return document.title") == "Transparency Engine"

    def command(name="state", **values):
        return ff.js("return browser.runtime.sendMessage(arguments[0])",
                     dict(type=name, tabId=tab_id, site="localhost") | values)

    print("Firefox", ff.version, "extension", ff.js("return browser.runtime.getManifest().version"), flush=True)
    if review_only:
        open_panel(ff, "#trace", "trace.html", "#start")
        trace = ff.call("WebDriver:GetWindowHandle")["value"]
        check_live_review(ff, page, popup, trace, server, directory, command)
        return
    if repeat or baseline:
        if repeat:
            check_repeated_address(ff, server, page, popup, tab_id, command, screenshots)
        if baseline:
            check_repeated_address(ff, server, page, popup, tab_id, command, screenshots, baseline=True)
        return

    def load_image(selector):
        ff.switch(page)
        result = ff.js("""
            const button = document.querySelector(arguments[0])
            button.click()
            return new Promise(resolve => {
              const watch = new MutationObserver(() => {
                if (!button.disabled) {
                  watch.disconnect()
                  resolve(document.querySelector('#result').textContent)
                }
              })
              watch.observe(button, { attributes: true })
            })
        """, selector)
        ff.switch(popup)
        return result

    def attempt(expected_hits, reason):
        before = server.hits
        prior = max((e["id"] for e in command()["events"]), default=0)
        result = load_image("#request")
        assert server.hits - before == expected_hits, (before, server.hits, result)
        assert result.endswith("image received" if expected_hits else "image unavailable")
        # Firefox can deliver the terminal webRequest event after the
        # image's DOM event. The extension marks unsettled events unconfirmed.
        def settled():
            # A delayed canvas batch can follow the image in the same snapshot.
            return next((e for e in command()["events"] if e["id"] > prior and
                         e.get("type") == "image" and e["host"] == "127.0.0.1" and
                         e.get("outcome") in ("completed", "cancelled", "failed", "cached")), None)
        latest = wait_for(settled, "terminal browser outcome", 2)
        assert latest["reason"] == reason and latest["host"] == "127.0.0.1", latest
        assert latest["thirdParty"] and latest["type"] == "image"
        assert latest["outcome"] == ("completed" if expected_hits else "cancelled"), latest
        return latest["id"]

    wait_for(lambda: any(e.get("api") == "toDataURL" for e in command()["events"]),
             "isolated canvas observation")
    state = command()
    assert state["access"] and state["instrumented"] and state["mode"] == "standard"
    assert server.hits == 0
    wait_for(lambda: ff.js("return document.querySelector('#site').textContent === 'localhost'"),
             "site title")
    ff.js("""
        const mode = document.querySelector('#mode')
        mode.value = 'strict'
        mode.dispatchEvent(new Event('change', {bubbles: true}))
    """)
    assert command()["mode"] == "standard"
    ff.click("#confirmMode")
    wait_for(lambda: command()["mode"] == "strict", "Strict mode")
    attempt(0, "strict")
    row = '#activity .event[data-host="127.0.0.1"]'
    ff.click(row + ".blocked")
    assert ff.js("return document.querySelector('#content .insight-possible').innerText.length > 0")
    ff.screenshot(screenshots, "detail")
    ff.click("#once")
    wait_for(lambda: command()["grant"], "one-time permission")
    attempt(1, "once")
    assert command()["grant"] is None
    attempt(0, "strict")
    wait_for(lambda: ff.js("return document.querySelectorAll(arguments[0]).length === 2", row + ".blocked"),
             "three recorded requests")
    assert ff.js("return document.querySelector('#activity').innerText.includes('Canvas')")
    ff.screenshot(screenshots, "activity")
    check_receipt(ff, directory, screenshots)
    check_page_summary(ff, directory, screenshots)
    ff.navigate(f"{ff.popup_url}?tabId={tab_id}")
    ff.click("#clear")
    ff.click("#confirmClear")
    wait_for(lambda: not command()["events"], "cleared timeline")
    print("Popup passed canvas, strict mode, one-time permission, export and clear")

    for _ in range(rounds - 1):
        event_id = attempt(0, "strict")
        command("once", eventId=event_id)
        attempt(1, "once")
        attempt(0, "strict")
    assert server.hits == rounds
    print(f"Checked 0, 1, 0 image requests at the local server over {rounds} round(s)")

    # A site exception overrides Strict. Removing it restores Strict for
    # future requests. The previous one-time grant must remain consumed.
    # A live refresh must preserve the selected row while a new event arrives.
    first_id = attempt(0, "strict")
    selected = row + f'.blocked[data-id="{first_id}"]'
    wait_for(lambda: ff.js("return !!document.querySelector(arguments[0])", selected), "settled first row")
    selection = ff.element(selected)
    next_id = attempt(0, "strict")
    wait_for(lambda: ff.js("return !!document.querySelector(arguments[0])",
                           row + f'.blocked[data-id="{next_id}"]'), "next blocked row")
    assert ff.element(selected) == selection, "A timeline update discarded the selected request"
    ff.call("WebDriver:ElementClick", id=selection)
    ff.click("#allow")
    wait_for(lambda: command()["rules"], "saved allowance")
    attempt(1, "site")
    ff.click("#rulesTab")
    ff.screenshot(screenshots, "rules")
    try:
        ff.click("#remove-0")
    except StaleElementError:
        # The last image outcome can refresh the rules list between lookup
        # and click. Only retry a stale reference to this one saved rule.
        ff.click("#remove-0")
    wait_for(lambda: not command()["rules"], "rule removal")
    attempt(0, "strict")
    print("Saved site rule applied and removed")

    # A fresh document exposes the cached redirect even if Firefox would
    # reuse a decoded image without any new webRequest events on the same page.
    command("mode", mode="standard")
    ff.navigate(f"{ff.popup_url}?tabId={tab_id}")
    for cached in (False, True):
        previous = command()["pageId"]
        ff.switch(page)
        ff.navigate(server.url + "?" + MARKER + "=" + str(int(cached)))
        ff.switch(popup)
        wait_for(lambda: command()["pageId"] != previous, "new fixture timeline")
        before = server.hits
        assert load_image("#redirect").endswith("image received")
        assert server.hits - before == (0 if cached else 2)
        outcome = "cached" if cached else "completed"
        wait_for(lambda: any(e.get("type") == "image" and e["outcome"] == outcome
                             for e in command()["events"]), "redirect target " + outcome)
        receipt = command("receipt")
        path = directory / "redirect.json"
        path.write_text(json.dumps(receipt), "utf-8")
        subprocess.run(["node", str(ROOT / "tools/verify.mjs"), str(path)],
                       check=True, stdout=subprocess.DEVNULL)
        snap = receipt["snapshot"]
        check_identification(snap)
        first, last = [e for e in snap["events"] if e.get("type") == "image"]
        main = next(e for e in snap["events"] if e.get("type") == "main_frame")
        assert first["chain"] == last["chain"] != main["chain"]
        assert [first["hop"], last["hop"]] == [1, 2]
        assert (first["outcome"], first["status"]) == ("redirected", 307)
        assert (last["outcome"], last["status"]) == (outcome, 200)
        assert first["fromCache"] is cached and last["fromCache"] is cached
        if not cached:
            check_inspector(ff, screenshots)
        else:
            ff.click("#export")
            open_panel(ff, "#print", "receipt.html", "#chains")
            assert "127.0.0.1" in ff.js("return document.querySelector('#chains').innerText")
            table = ff.js("return document.querySelector('tbody').innerText")
            assert "307" in table and "cached" in table.lower() and MARKER not in table
            ff.call("WebDriver:CloseWindow")
            ff.switch(popup)
    print("Inspector and signed 307 → 200 chains verified with two cold and zero warm server hits")
    check_trace(ff, page, tab_id, command, screenshots, server, directory)
    ff.switch(popup)
    ff.navigate(f"{ff.popup_url}?tabId={tab_id}")
    event_id = attempt(1, "default")
    ff.click(row + f'[data-id="{event_id}"]')
    ff.click("#blockMatch")
    ff.screenshot(screenshots, "block-confirm")
    ff.screenshot(screenshots, "shield")
    ff.click("#confirmBlockMatch")
    wait_for(lambda: command()["blocks"], "tab block")
    attempt(0, "tab")
    ff.click("#export")
    open_panel(ff, "#print", "receipt.html", "main:not([hidden])")
    assert "Block · tab block" in ff.js("return document.querySelector('tbody').innerText")
    ff.call("WebDriver:CloseWindow")
    ff.switch(popup)
    ff.click("#back")
    ff.click("#tabBlocks")
    ff.click("#removeBlock-0")
    wait_for(lambda: not command()["blocks"], "remove tab block")
    attempt(1, "default")
    print("Verified opt-in URL and audio signals, history, alias review and tab block at the receiver.")
    check_tab_protections(ff, server, page, popup, tab_id, command)
    check_stages_and_cleanup(ff, server, page, popup, tab_id, command)
    check_repeated_address(ff, server, page, popup, tab_id, command, screenshots)
    check_repeated_address(ff, server, page, popup, tab_id, command, screenshots, baseline=True)
    check_navigation(ff, server, page, popup, command)
    ff.switch(popup)
    ff.navigate(f"{ff.popup_url}?tabId={tab_id}")
    open_panel(ff, "#trace", "trace.html", "#start")
    trace = ff.call("WebDriver:GetWindowHandle")["value"]
    ff.click("#start")
    wait_for(lambda: ff.js("return !document.querySelector('#live').hidden"), "tab closure watch")
    ff.switch(page)
    ff.click("#read")
    ff.switch(trace)
    ff.click("#events .read")
    ff.click("#details [data-review=nearby]")
    assert ff.js("return !document.querySelector('#traceReview').hidden")
    ff.switch(page)
    ff.call("WebDriver:CloseWindow")
    ff.switch(trace)
    review(ff, "erased")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--addon", type=Path, default=EXTENSION, help="Unpacked extension directory or ZIP")
    parser.add_argument("--review", action="store_true", help="Only the Stage 17–20 live reviews")
    parser.add_argument("--repeat", action="store_true", help="Only the three-pass test cases")
    parser.add_argument("--baseline", action="store_true", help="Only the five-pass baseline cases")
    parser.add_argument("--rounds", type=int, default=1)
    parser.add_argument("--screenshots", type=Path, help="Directory for PNGs and the A4 test PDF")
    args = parser.parse_args()
    if args.review and (args.repeat or args.baseline or args.rounds != 1):
        parser.error("Run --review separately from the comparison and protection exercises.")
    if args.rounds < 1 or not __debug__:
        parser.error("Use at least one round and run Python with assertions enabled")
    with tempfile.TemporaryDirectory(prefix="te-test-") as td, serve() as server:
        directory = Path(td)
        with browser(directory, args.addon) as driver:
            try:
                exercise(driver, server, directory, args.rounds, args.screenshots, args.repeat, args.baseline, args.review)
            except EvictionFailure:
                raise
            except Exception as error:
                if private_diagnostic(str(error)):
                    raise AssertionError("Private watch data in driver diagnostics") from None
                if not os.environ.get("CI"):
                    body = driver.js("return document.querySelector('#live') ? '' : document.body?.innerText")
                    if body and not private_diagnostic(body):
                        print(body)
                raise
        log = (directory / "firefox.log").read_text(errors="replace")
        assert not private_diagnostic(log), "Private review data in Firefox log"
        errors = [line for line in log.splitlines()
                  if "JavaScript error:" in line and "moz-extension:" in line]
        assert not errors, errors
        if args.review:
            print("Focused live review passed.", flush=True)
        elif not args.repeat and not args.baseline:
            print("Verified Stage 17 firefox live trace review", flush=True)
            print("Verified Stage 18 firefox watch destinations", flush=True)
            print("Verified Stage 19 firefox marked requests", flush=True)
            print("Verified Stage 20 firefox page activity", flush=True)


if __name__ == "__main__":
    main()
