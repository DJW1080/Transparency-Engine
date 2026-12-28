"""Exercise the packaged action check in disposable profiles on loopback."""
import argparse
from collections import Counter
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import time
from zipfile import ZipFile

from firefox import browser, open_panel, ROOT, wait_for
from fixture import serve
from stage11 import receiver


def inspect_pattern(ff, host, method, kind, counts, verdict, limited):
    article = ff.js("""
        const articles = [...document.querySelectorAll('#actionResults article')];
        return 1 + articles.findIndex(el => el.querySelector("h3").innerText === arguments[0] &&
            el.innerText.includes(arguments[1]));
    """, host, method + " · " + kind)
    assert article, (host, method, kind)
    pattern = f"#actionResults article:nth-of-type({article})"
    text = ff.js("return document.querySelector(arguments[0]).innerText", pattern)
    assert ("Inconclusive" if limited else verdict) in text, text
    seen = set()
    for index, (period, count) in enumerate(zip(("Quiet 1", "Quiet 2", "Action"), counts), 1):
        cell = f"{pattern} li:nth-child({index})"
        value, label = ff.js("""
            const cell = document.querySelector(arguments[0]);
            return [cell.lastElementChild.textContent, cell.querySelector("button")?.getAttribute("aria-label")];
        """, cell)
        assert value == str(count)
        if not count:
            assert label is None
            continue
        assert all(part in label for part in (host, method, kind, period)), label
        button = cell + " button"
        ff.click(button)
        ids = ff.js("return [...document.querySelectorAll('#actionRows button[data-id]')].map(el => el.dataset.id)")
        assert len(ids) == count
        for row in ids:
            assert row not in seen
            seen.add(row)
            ff.click(f'#actionRows button[data-id="{row}"]')
            assert ff.js("return document.querySelector('#events [aria-pressed=true]').dataset.id") == row
            details = ff.js("return document.querySelector('#details').innerText")
            assert all(part in details for part in (host, method, kind, period, f"Row {row}", "Company unknown")), details
            assert "Nearby page reports" not in details
            if verdict == "Outcome changed" and period == "Action":
                assert "Failed" in details and "may already have left" in details, details
            else:
                assert "HTTP 200" in details, details
        ff.click("#details button")
        assert ff.js("return document.activeElement.matches(arguments[0])", button)
    return seen


def three_periods(ff, tab_id, trace, page, scenario):
    for index in range(3):
        print("Stage 12 control", scenario, "period", index + 1, flush=True)
        started = time.monotonic()
        ff.click("#beginPeriod")
        wait_for(lambda: ff.js("return browser.tabs.get(arguments[0]).then(t => t.active)", tab_id),
                 "watched tab activation")
        wait_for(lambda: ff.js("return document.title.includes('Stay on page')"), "period countdown")
        if scenario == "controls" or (scenario == "shop" and index == 2):
            ff.switch(page)
            time.sleep(.4)
            if scenario == "shop":
                ff.click("#check")
            else:
                ff.js("""
                    return Promise.all([
                      request(arguments[0]),
                      fetch("/probe", {method:"POST", body:"counter"}),
                      fetch(arguments[0] === 2 ? "/lost-reply" : "/hits").catch(() => {})
                    ]).then(() => true);
                """, index)
            time.sleep(11)
            assert ff.js("return document.visibilityState === 'visible'")
        else:
            wait_for(lambda: ff.js("return /Return to Trace|interrupted/.test(document.title)"),
                     "quiet period deadline", timeout=14)
            assert ff.js("return browser.tabs.get(arguments[0]).then(t => t.active)", tab_id)
            ff.switch(page)
        ff.switch(trace)
        status = ff.js("return document.querySelector('#actionStatus').innerText")
        if "check stopped" in status:
            # Never print the free-form text of a page to the Windows log.
            reasons = {
                "future": "A request appeared to start after it was received.",
                "invalid": "The browser did not supply a usable request start time.",
                "late": "A request start arrived after its period ended.",
                "boundary": "A request started on a period boundary.",
                "clock": "The clocks disagreed or ran backwards.",
                "timer": "The timer ran early or more than one second late.",
                "focus": "Trace could not confirm the watched tab stayed active in the original window.",
                "mode": "Protection mode changed or could not be verified.",
                "deadline": "There is too little time left for another full period.",
            }
            for reason, message in reasons.items():
                if message in status:
                    print("Firefox action interruption", reason, flush=True)
        assert "check stopped" not in status, status
        assert time.monotonic() - started >= 10
    assert ff.js("return document.querySelector('#actionResults').hidden")
    ff.click("#actionYes")
    return wait_for(lambda: ff.js("return document.querySelector('#actionResults').innerText.trim()"),
                    "action results")


def firefox_check(directory, bundle, site, fixture):
    with browser(directory, bundle) as ff:
        page = ff.call("WebDriver:GetWindowHandle")["value"]
        ff.navigate(site)
        ff.switch(ff.call("WebDriver:NewWindow", type="tab")["handle"])
        ff.navigate(ff.popup_url)
        version = ff.js("return browser.runtime.getManifest().version")
        print("Firefox", ff.version, "extension", version)
        tab_id = ff.js("return browser.tabs.query({}).then(tabs => tabs.find(t => t.url === arguments[0]).id)", site)
        ff.navigate(f"{ff.popup_url}?tabId={tab_id}")
        popup = open_panel(ff, "#trace", "trace.html", "#start")
        trace = ff.call("WebDriver:GetWindowHandle")["value"]
        ff.click("#canvas")
        assert ff.js("return document.querySelector('#start').disabled")
        ff.click("#actionCheck")
        text = three_periods(ff, tab_id, trace, page, "shop")
        limited = int(ff.version.split(".")[0]) == 140
        if limited:
            assert "Inconclusive" in text and "Only in action period" not in text, text
        else:
            assert text.count("Only in action period") == 2, text
        assert ff.js("return document.querySelectorAll('#actionResults article').length") == 2, text
        for host, kind in (("127.0.0.1", "image"), ("localhost", "fetch or XHR")):
            inspect_pattern(ff, host, "GET", kind, [0, 0, 1], "Only in action period", limited)
        ff.click("#clear")
        assert ff.js("return !document.querySelector('#actionResults').textContent.trim()")
        text = three_periods(ff, tab_id, trace, page, "empty")
        assert ("Inconclusive" if limited else "No browser requests observed in these periods.") in text, text
        ff.click("#stop")
        assert ff.js("return document.querySelector('#live').hidden")
        ff.call("WebDriver:CloseWindow")
        ff.switch(page)
        ff.navigate(fixture)
        ff.switch(popup)
        ff.navigate(f"{ff.popup_url}?tabId={tab_id}")
        open_panel(ff, "#trace", "trace.html", "#actionCheck")
        trace = ff.call("WebDriver:GetWindowHandle")["value"]
        ff.click("#actionCheck")
        text = three_periods(ff, tab_id, trace, page, "controls")
        assert ff.js("return document.querySelectorAll('#actionResults article').length") == 3, text
        inspect_pattern(ff, "127.0.0.1", "GET", "image", [0, 1, 2], "Already varied", limited)
        inspect_pattern(ff, "localhost", "GET", "fetch or XHR", [1, 1, 1], "Outcome changed", limited)
        inspect_pattern(ff, "localhost", "POST", "fetch or XHR", [1, 1, 1], "Same counts and outcomes", limited)
        ff.switch(page)
        ff.call("WebDriver:CloseWindow")
        ff.switch(trace)
        wait_for(lambda: ff.js("return document.querySelector('#live').hidden"), "close erased action")
        assert ff.js("return !document.querySelector('#actionResults').textContent.trim()")
        return limited


def run(name):
    version = json.loads((ROOT / "extension/manifest.json").read_text("utf-8"))["version"]
    bundle = ROOT / "output" / f"transparency-engine-{version}-{name}.zip"
    with TemporaryDirectory() as temp, receiver() as shop, serve() as fixture:
        directory = Path(temp)
        if name == "firefox":
            limited = firefox_check(directory, bundle, shop.url, fixture.url)
        else:
            limited = False
            with ZipFile(bundle) as archive:
                archive.extractall(directory / "extension")
            subprocess.run(["node", str(Path(__file__).with_suffix(".mjs")), name, temp, shop.url, fixture.url],
                           check=True, timeout=260)
        assert shop.hits == Counter({("optional", "1"):1, ("stock", "1"):1}), shop.hits
        assert fixture.hits == 3 and fixture.lost_replies >= 1, (fixture.hits, fixture.lost_replies)
        print("Verified Stage 12", name, "limited" if limited else "full", "comparison")


if __name__ == "__main__":
    targets = ("firefox", "chrome", "edge")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", choices=[*targets, "all"], default="all")
    args = parser.parse_args()
    if not __debug__:
        parser.error("Run without -O to enable assertions.")
    for target in targets if args.browser == "all" else (args.browser,):
        run(target)
