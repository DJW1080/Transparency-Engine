"""Run packaged block/undo checks, the guided exercise (--serve) or an unguided pilot (--pilot).

Use a trusted test machine. The Firefox driver enables privileged automation
for a temporary profile only. The automated popups open in fresh tabs.
"""
import argparse
from collections import Counter
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import secrets
import subprocess
from tempfile import TemporaryDirectory
from threading import Event, Lock, Thread
from zipfile import ZipFile

from firefox import ROOT, browser, wait_for, open_panel
from fixture import PIXEL


class Exercise(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        server = self.server
        host = self.headers.get("Host")
        shop = f"localhost:{server.server_port}"
        images = f"127.0.0.1:{server.server_port}"
        if self.path == server.route and host == shop:
            mime, data = "text/html; charset=utf-8", server.page
        elif server.pilot and self.path == server.route + "results" and host == shop:
            with server.lock:
                if any(server.hits["stock", n] != 1 for n in "123"):
                    return self.send_error(409)
                counts = [server.hits["optional", n] for n in "123"]
            mime, data = "application/json", json.dumps(counts).encode()
        else:
            match = re.fullmatch(server.route + r"(optional|stock)/([123])", self.path)
            if not match or host != (images if match[1] == "optional" else shop):
                return self.send_error(404)
            kind, attempt = match.groups()
            with server.lock:
                server.hits[kind, attempt] += 1
                count = server.hits["optional", attempt]
            if kind == "optional":
                mime, data = "image/png", PIXEL
            else:
                mime = "application/json"
                result = {"stock": "In stock"}
                if not server.pilot:
                    result["arrivals"] = count
                data = json.dumps(result).encode()
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; "
                         "script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; "
                         f"img-src data: http://{images}")
        self.end_headers()
        self.wfile.write(data)


@contextmanager
def receiver(pilot=False):
    with ThreadingHTTPServer(("127.0.0.1", 0), Exercise) as server:
        server.pilot = pilot
        server.page = Path(__file__).with_suffix(".html").read_bytes()
        if pilot:
            server.page = server.page.replace(b'data-mode="guided"', b'data-mode="pilot"')
        server.route = "/" + secrets.token_hex(16) + "/"
        server.url = f"http://localhost:{server.server_port}" + server.route
        server.lock, server.hits = Lock(), Counter()
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield server
        finally:
            server.shutdown()
            thread.join()


def firefox_run(directory, bundle, site, example):
    report = []
    with browser(directory, bundle) as ff:
        page = ff.call("WebDriver:GetWindowHandle")["value"]
        def save(popup, second):
            open_panel(ff, "#inspect", "inspector.html", "#saveHistory")
            ff.click("#saveHistory")
            wait_for(lambda: ff.js("return !document.querySelector('#showHistory').disabled && document.querySelectorAll('.openHistory').length") == (2 if second else 1), "live saves")
            if second:
                ff.click("#findRecurring")
                ff.click(".recurringHost")
                ff.click('.destinationMatch button[aria-label$="for localhost"]')
                ff.click(".destinationRows a")
                wait_for(lambda: ff.js("return document.activeElement.matches('tr[data-row]')"), "shop evidence row")
                assert ff.js("""return document.querySelector('#destinationTitle').textContent === '127.0.0.1'
                    && document.querySelector('#destinationDetail h3').textContent.startsWith('localhost ')
                    && document.querySelector('.provider').textContent.includes('No reviewed provider')""")
                ff.click("#closeDestination")
            ff.call("WebDriver:CloseWindow")
            ff.switch(popup)

        if example:
            ff.navigate(example)
            assert ff.js("return request(1)") == [True]
            popup = ff.call("WebDriver:NewWindow", type="tab")["handle"]
            ff.switch(popup)
            ff.navigate(ff.popup_url)
            example_id = ff.js("return browser.tabs.query({}).then(tabs => tabs.find(t => t.url === arguments[0]).id)", example)
            ff.navigate(f"{ff.popup_url}?tabId={example_id}")
            save(popup, False)
            ff.call("WebDriver:CloseWindow")
            ff.switch(page)
        ff.navigate(site)

        def panel(phase, result):
            selector = f'#protectionCheck[data-phase="{phase}"][data-result="{result}"]'
            return wait_for(lambda: ff.js("""
                const summary = document.querySelector(arguments[0]);
                if (!summary?.getClientRects().length) return null;
                return { message: summary.innerText, undo: !!document.querySelector('#undoBlock')?.getClientRects().length,
                         disabled: document.querySelector('#checkRow').disabled };
            """, selector), selector)

        def detail(button):
            ff.click(button)
            data = ff.js("""
                return { text: document.querySelector('#content').innerText,
                         id: Number(document.querySelector('#content .insight-details dd').textContent) };
            """)
            ff.click("#back")
            return data

        for attempt in (1, 2, 3):
            ff.click("#check")
            row = f'tr[data-attempt="{attempt}"]'
            result = wait_for(lambda: ff.js("""
                const row = document.querySelector(arguments[0]);
                return row && Array.from(row.cells, cell => cell.textContent);
            """, row), row)
            ff.switch(ff.call("WebDriver:NewWindow", type="tab")["handle"])
            if attempt == 1:
                ff.navigate(ff.popup_url)
                tab_id = ff.js("return browser.tabs.query({}).then(tabs => tabs.find(t => t.url === arguments[0]).id)", site)
            ff.navigate(f"{ff.popup_url}?tabId={tab_id}")
            item = {"row": result}
            if attempt == 1 and example:
                print("Firefox", ff.version, "extension", ff.js("return browser.runtime.getManifest().version"), flush=True)
                save(ff.call("WebDriver:GetWindowHandle")["value"], True)
                for cancel in (True, False):
                    ff.click("#findOnPage")
                    ff.click('.liveChoices [data-host="127.0.0.1"]')
                    ff.click('[id^="liveRow-"]')
                    ff.click("#guideBlock")
                    assert ff.js("return document.querySelector('#confirmBlockMatch').disabled && !document.querySelector('#testConsent').checked")
                    ff.click("#testConsent")
                    if cancel:
                        ff.click("#cancel")
                        assert not ff.js("return browser.runtime.sendMessage({type:'state',tabId:arguments[0]}).then(s=>s.blocks.length)", tab_id)
                    else:
                        ff.click("#confirmBlockMatch")
            elif attempt == 1:
                ff.click('#activity .event[data-host="127.0.0.1"]')
                ff.click("#blockMatch")
                ff.click("#confirmBlockMatch")
            else:
                item["seen"] = panel("block", "cancelled") if attempt == 2 else panel("undo", "completed")
                item["detail"] = detail("#checkRow")
                if attempt == 2:
                    ff.click("#undoBlock")
                else:
                    item["original"] = detail("#checkOriginal")
                    item["during"] = detail("#checkDuring")
                    ff.click("#finishCheck")
                    wait_for(lambda: ff.js("return document.querySelector('#protectionCheck').hidden"), "dismissal")
            if attempt < 3:
                item["pending"] = panel("block" if attempt == 1 else "undo", "waiting")
            item["state"] = ff.js("return browser.runtime.sendMessage({type:'state', tabId:arguments[0]})", tab_id)
            report.append(item)
            ff.call("WebDriver:CloseWindow")
            ff.switch(page)
    return report


def verify(name, server, report):
    expected = Counter({("optional", n): 1 for n in "13"} | {("stock", n): 1 for n in "123"})
    assert server.hits == expected, server.hits
    assert [item["row"] for item in report] == [
        ["1", "In stock", "Loaded", "1"], ["2", "In stock", "Failed", "0"], ["3", "In stock", "Loaded", "1"]]
    assert server.route.strip("/") not in json.dumps(report), "Test path retained in popup state"
    scope = {"host": "127.0.0.1", "method": "GET", "type": "image", "site": "localhost"}
    for index, item in enumerate(report):
        state = item["state"]
        assert state["mode"] == "standard" and state["grant"] is None and not state.get("ruleCount")
        assert state["blocks"] == ([scope] if index == 0 else []), state["blocks"]
        for key in ("pending", "seen"):
            if key in item:
                summary = item[key]
                assert scope["host"] in summary["message"], summary
                assert summary["undo"] == (index == (1 if key == "seen" else 0)), summary
                assert summary["disabled"] == (key == "pending"), summary
    assert not report[-1]["state"].get("check"), "Dismissal retained the comparison"
    middle = "cancelled" if name == "firefox" else "failed"
    images = [e for e in report[-1]["state"]["events"] if e["host"] == scope["host"] and e["type"] == "image"]
    assert [e["outcome"] for e in images] == ["completed", middle, "completed"], images
    if name == "firefox":
        assert [e["reason"] for e in images] == ["default", "tab", "default"]
    for click, event in [(report[1]["detail"], images[1]), (report[2]["detail"], images[2]),
                         (report[2]["original"], images[0]), (report[2]["during"], images[1])]:
        assert click["id"] == event["id"], "The evidence button opened the wrong activity row"
        assert scope["host"] in click["text"] and event["outcome"] in click["text"].lower(), click
    message = report[1]["seen"]["message"].lower()
    assert middle in message and "completed" in report[2]["seen"]["message"].lower()
    for text in (message, report[1]["detail"]["text"].lower()):
        if name == "firefox":
            assert "delivery is unknown" in text, text
        else:
            assert "cause" in text and "unknown" in text and "reached the server" in text, text
    print(name, "optional image 1/0/1, stock 1/1/1. Checked all three rows, undid without an allowance and dismissed.")


def run(name, example=None):
    path = ROOT / ("extension" if name == "firefox" else "chrome") / "manifest.json"
    version = json.loads(path.read_text("utf-8"))["version"]
    bundle = ROOT / "output" / f"transparency-engine-{version}-{name}.zip"
    print("Checking", bundle.name, flush=True)
    with TemporaryDirectory() as temp, receiver() as server:
        directory = Path(temp)
        if name == "firefox":
            report = firefox_run(directory, bundle, server.url, example)
        else:
            with ZipFile(bundle) as archive:
                archive.extractall(directory / "extension")
            data = subprocess.check_output(["node", str(Path(__file__).with_suffix(".mjs")), name, temp, server.url, *([example] if example else [])],
                                           text=True, encoding="utf-8", timeout=90)
            report = json.loads(data)
        verify(name, server, report)


if __name__ == "__main__":
    browsers = ("firefox", "chrome", "edge")
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--browser", choices=[*browsers, "all"], default="all")
    group.add_argument("--serve", action="store_true", help="Print a local URL for one guided exercise")
    group.add_argument("--pilot", action="store_true", help="Hide guidance and defer results until reveal")
    args = parser.parse_args()
    if args.serve or args.pilot:
        with receiver(pilot=args.pilot) as fixture:
            print(f"Open {fixture.url} once. Restart this server for a fresh exercise. Press Ctrl+C to stop.", flush=True)
            try:
                Event().wait()
            except KeyboardInterrupt:
                pass
    elif not __debug__:
        parser.error("Run without -O so validation checks are active.")
    else:
        for target in browsers if args.browser == "all" else (args.browser,):
            run(target)
