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
            raise RuntimeError(f"{method}: {error['message']}\n{error.get('stacktrace', '')}")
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
        scope = {"full": True} if name == "receipt" else {"id": self.element("body")}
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
    requests = [e for e in snapshot["events"] if e["host"] == "127.0.0.1"]
    assert [e["outcome"] for e in requests] == ["cancelled", "completed", "cancelled"]
    assert snapshot["site"] == "localhost"

    popup = ff.call("WebDriver:GetWindowHandle")["value"]
    known = set(ff.call("WebDriver:GetWindowHandles"))
    ff.click("#print")
    new = wait_for(lambda: set(ff.call("WebDriver:GetWindowHandles")) - known,
                   "print preview tab")
    ff.switch(new.pop())
    wait_for(lambda: ff.js("return !!document.querySelector('main:not([hidden])')"),
             "verified print preview")
    assert ff.js("return location.pathname") == "/receipt.html"
    assert ff.js("return document.querySelector('#checkpoint').textContent") == checkpoint
    assert ff.js("return document.querySelector('#fingerprint').textContent") == fingerprint
    assert ff.js("return document.querySelectorAll('tbody tr').length") == len(snapshot["events"])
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
        wait_for(lambda: ff.js("return document.querySelector('h2').textContent === arguments[0]",
                               expected), expected)

    # Compare the saved file against the values displayed before download.
    cmd = ["node", str(ROOT / "tools/verify.mjs"), str(saved),
           "--fingerprint", fingerprint, "--checkpoint", checkpoint]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL)
    check_in_settings("Valid receipt signature")
    ff.screenshot(screenshots, "verified")
    requests[0]["action"] = "allow"
    saved.write_text(json.dumps(receipt), "utf-8")
    invalid = subprocess.run(cmd, capture_output=True)
    assert invalid.returncode and b"checkpoint" in invalid.stderr.lower()
    check_in_settings("Verification failed")
    print("Signed download verified in Firefox and Node, modified event rejected, URL details omitted")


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

    def attempt(expected_hits, reason):
        before = server.hits
        ff.switch(page)
        result = ff.js("""
            const button = document.querySelector('#request')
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
        """)
        ff.switch(popup)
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
    attempt(0, "strict")
    ff.click(row + ".blocked")
    ff.click("#allow")
    wait_for(lambda: command()["rules"], "saved allowance")
    attempt(1, "site")
    ff.click("#rulesTab")
    ff.screenshot(screenshots, "rules")
    ff.click("#remove-0")
    wait_for(lambda: not command()["rules"], "rule removal")
    attempt(0, "strict")
    print("Saved site rule applied and removed")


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
