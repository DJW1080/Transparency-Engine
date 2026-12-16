"""End-to-end checks for Firefox on a trusted development machine.

This starts a separate local Firefox process with UI automation enabled, installs
the unpacked extension temporarily and deletes the test profile on exit.
"""

import argparse
import base64
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import tempfile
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
        print("Firefox", info["capabilities"]["browserVersion"])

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
            raise exception(f"{method}: {error['message']}\n{error.get('stacktrace', '')}")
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
        full = name in ("receipt", "inspector", "trace", "comparison", "aliases", "lab", "evidence")
        scope = {"full": True} if full else {"id": self.element("body")}
        png = self.call("WebDriver:TakeScreenshot", **scope)["value"]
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
    assert snapshot["site"] == "localhost"

    popup = open_panel(ff, "#print", "receipt.html", "main:not([hidden])")
    assert ff.js("return document.querySelector('#checkpoint').textContent") == checkpoint
    assert ff.js("return document.querySelector('#fingerprint').textContent") == fingerprint
    assert ff.js("return document.querySelectorAll('tbody tr').length") == len(snapshot["events"])
    assert ff.js("return document.querySelector('#services').innerText.includes('127.0.0.1')")
    table = ff.js("return document.querySelector('tbody').innerText")
    assert "Canvas read" in table and "one-time exception" in table and table.count("Cancelled") == 2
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
    ff.call("WebDriver:CloseWindow")
    ff.switch(trace)

    trace = open_panel(ff, 'nav a[href="aliases.html"]', "aliases.html", "#save")

    def enter(selector, value):
        ff.call("WebDriver:ElementSendKeys", id=ff.element(selector), text=value)

    alias = "test-mask@relay.invalid"
    enter("#site", "shop.test")
    enter("#alias", alias)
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


def check_trace(ff, page, tab_id, command, screenshots):
    ff.navigate(f"{ff.popup_url}?tabId={tab_id}")
    popup = open_panel(ff, "#trace", "trace.html", "#start")
    trace = ff.call("WebDriver:GetWindowHandle")["value"]
    assert ff.js("return !document.querySelector('#email').checked && document.querySelector('#canvas').checked")
    assert ff.js("return !document.querySelector('#query').checked && !document.querySelector('#audio').checked")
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
    ff.js("""
        const filter = document.querySelector('#filter')
        filter.value = 'read'
        filter.dispatchEvent(new Event('change'))
    """)
    assert not ff.js("return !!document.querySelector('#events button.request')")
    ff.click("#finish")
    rows = ff.js("""
        return [...document.querySelectorAll('#comparison tbody tr')].map(row =>
            [...row.cells].map(cell => cell.innerText.trim()))
    """)
    assert len(rows) == 1 and "GET" in rows[0][0] and "localhost" in rows[0][0], rows
    assert rows[0][1:] == ["0", "1"], rows
    assert all(value not in str(rows) for value in (MARKER, email, "/hits", "http://"))
    ff.click("#comparison tbody td button")
    assert ff.js("return document.querySelector('#filter').value") == "all"
    details = ff.js("return document.querySelector('#details').innerText")
    assert "GET" in details and "localhost" in details and "Request contents unknown" in details
    ff.screenshot(screenshots, "comparison")
    assert "No single query value" in details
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
    assert "prepared to send" in details and "query value looked like an email" in details and "2 retained" in details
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
                    "queryHint", "sendStage", "test.invalid", "/delivery", "getChannelData"))
        ff.switch(previous)

    check_trace_tools(ff, screenshots, check_separation)
    ff.click("#clear")
    assert not ff.js("return document.querySelector('#events').childElementCount")
    assert not ff.js("return !!document.querySelector('#comparison tbody tr')")
    assert ff.js("return !!document.querySelector('#mark').getClientRects().length")
    ff.switch(page)
    ff.click("#read")
    ff.switch(trace)
    wait_for(lambda: ff.js("return !!document.querySelector('#events button.read')"), "trace after clearing rows")
    ff.click("#stop")
    wait_for(lambda: ff.js("""
        return document.querySelector('#live').hidden && !document.querySelector('#events').childElementCount
    """), "stopped trace with no retained rows")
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
    assert ff.js("return !!document.querySelector('#comparison tbody tr')")
    ff.switch(page)
    ff.navigate(ff.js("return location.href"))
    ff.switch(trace)
    wait_for(lambda: ff.js("""
        return document.querySelector('#live').hidden && !document.querySelector('#events').childElementCount
    """), "watch erased after reloading the selected document")
    assert not ff.js("return !!document.querySelector('#comparison tbody tr')")
    ff.call("WebDriver:CloseWindow")
    ff.switch(popup)
    print("Opt-in reads, request comparison, clear, stop, navigation and receipt separation passed")


def exercise(ff, server, directory, rounds, screenshots):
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
                     dict(type=name, tabId=tab_id, site="localhost", **values))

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
        result = load_image("#request")
        assert server.hits - before == expected_hits, (before, server.hits, result)
        assert result.endswith("image received" if expected_hits else "image unavailable")
        # Firefox can deliver the terminal webRequest event after the
        # image's DOM event. The extension marks unsettled events unconfirmed.
        def settled():
            last = command()["events"][-1]
            return last if last["outcome"] != "unconfirmed" else None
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
    check_trace(ff, page, tab_id, command, screenshots)
    ff.switch(popup)
    ff.navigate(f"{ff.popup_url}?tabId={tab_id}")
    event_id = attempt(1, "default")
    ff.click(row + f'[data-id="{event_id}"]')
    ff.click("#blockMatch")
    ff.screenshot(screenshots, "block-confirm")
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--addon", type=Path, default=EXTENSION, help="Unpacked extension directory or ZIP")
    parser.add_argument("--rounds", type=int, default=1)
    parser.add_argument("--screenshots", type=Path, help="Directory for PNGs and the A4 test PDF")
    args = parser.parse_args()
    if args.rounds < 1 or not __debug__:
        parser.error("Use at least one round and run Python with assertions enabled")
    with tempfile.TemporaryDirectory(prefix="te-test-") as td, serve() as server:
        directory = Path(td)
        with browser(directory, args.addon) as driver:
            try:
                exercise(driver, server, directory, args.rounds, args.screenshots)
            except Exception:
                print(driver.js("return document.body?.innerText"))
                raise
        errors = [line for line in (directory / "firefox.log").read_text(errors="replace").splitlines()
                  if "JavaScript error:" in line and "moz-extension:" in line]
        assert not errors, errors


if __name__ == "__main__":
    main()
