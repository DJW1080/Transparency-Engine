"""Exercise the packaged live map against a loopback page in disposable profiles."""
import argparse
from contextlib import redirect_stdout
from io import StringIO
import json
from pathlib import Path
import subprocess
import sys
from time import monotonic
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from firefox import ROOT, browser, wait_for
from fixture import serve


def click_images(ff, pair=True):
    # Use the browser's trusted click path, including for the popup-closed save.
    ff.click("#pair" if pair else "#request")
    expected = "2 of 2 images received" if pair else "Attempt 1: image received"
    wait_for(lambda: ff.js("return document.querySelector('#result').textContent") == expected, "image response")


def firefox_check(directory, bundle, site, version, screenshots, toolbar):
    review = Path(__file__).with_name("stage22-review.js").read_text("utf-8")
    keys = {"ArrowDown": "\ue015", "Enter": "\ue007", "Space": "\ue00d", "Escape": "\ue00c", "Tab": "\ue004"}
    with redirect_stdout(StringIO()), browser(directory, bundle) as ff:
        legacy = int(ff.version.split(".")[0]) < 153
        page = ff.call("WebDriver:GetWindowHandle")["value"]
        ff.navigate(site)
        click_images(ff)
        popup = ff.call("WebDriver:NewWindow", type="tab")["handle"]
        ff.switch(popup)
        ff.navigate(ff.popup_url.replace("popup.html", "lab.html") if toolbar else ff.popup_url)
        installed = ff.js("return browser.runtime.getManifest().version")
        assert installed == version
        tab_id = ff.js("return browser.tabs.query({}).then(tabs => tabs.find(t => t.url === arguments[0]).id)", site)
        if toolbar:
            # The button supplies the user gesture required by Firefox.
            ff.js(review + """
                const trigger = document.createElement('button');
                trigger.id = "testToolbar";
                trigger.textContent = "Open toolbar";
                document.body.prepend(trigger);
                trigger.onclick = async () => {
                    try {
                        await browser.tabs.update(arguments[0], {active:true});
                        await expandToolbar();
                    } catch (err) { window.toolbarFailure = err.message; }
                };
            """, tab_id)
            ff.click("#testToolbar")
            def expanded():
                error = ff.js("return window.toolbarFailure")
                if error:
                    raise AssertionError(error)
                return set(ff.call("WebDriver:GetWindowHandles")) - {page, popup}
            popup = wait_for(expanded, "expanded live map", 15).pop()
            ff.switch(popup)
            wait_for(lambda: ff.js("return location.href") == f"{ff.popup_url}?tabId={tab_id}", "map tab binding")
        else:
            ff.navigate(f"{ff.popup_url}?tabId={tab_id}")
        frame = ff.js("return outerWidth - innerWidth")
        ff.js(review + "\nwindow.stage22 = liveMapReview(arguments[0], arguments[1])", tab_id, legacy)
        step_number = 0
        while True:
            step_number += 1
            started = monotonic()
            try:
                step = ff.js("return window.stage22.next()")
            except Exception:
                # Browser exceptions may contain a page URL. Only publish
                # the generator step and wait duration on the runner.
                elapsed = round(1000 * (monotonic() - started))
                print("Live map driver step", step_number, "after", elapsed, "ms", file=sys.stderr)
                raise
            if step["done"]:
                break
            action = step["value"]
            if "width" in action:
                # At 200% even the smallest layout fits Firefox's minimum window width.
                width = action["width"]
                zoom = 2 if width == 320 else 1
                ff.call("WebDriver:SetWindowRect", width=width * zoom + frame, height=1020)
                ff.js("return browser.tabs.setZoom(arguments[0])", zoom)
                wait_for(lambda: ff.js("return innerWidth === arguments[0]", width), f"{width} CSS pixel viewport")
            elif "shot" in action:
                ff.screenshot(screenshots, action["shot"])
            elif "fixture" in action:
                ff.switch(page)
                if action["fixture"] == "click":
                    click_images(ff, pair=False)
                elif action["fixture"] == "quiet":
                    ff.click("h1")
                elif action["fixture"] == "submit":
                    ff.js("""
                        const form = document.body.appendChild(document.createElement("form"));
                        form.onsubmit = event => event.preventDefault();
                        form.requestSubmit();
                    """)
                elif action["fixture"] in ("image", "blocked"):
                    assert ff.js("return request(1)") == [action["fixture"] == "image"]
                elif action["fixture"] == "redirect":
                    assert ff.js("return request(1, 'jump')") == [True]
                elif action["fixture"] == "navigate":
                    ff.navigate(site + "cacheable")
                else:
                    assert action["fixture"] == "close"
                    ff.call("WebDriver:CloseWindow")
                ff.switch(popup)
            else:
                ff.call("WebDriver:ElementSendKeys", id=ff.element(action["selector"]), text=keys[action["key"]])
        # Replace the popup with the Inspector, then load a new test page.
        ff.navigate(ff.popup_url.replace("popup.html", "inspector.html#history"))
        assert ff.js("return SnapshotHistory.list()") == []
        target = ff.call("WebDriver:NewWindow", type="tab")["handle"]
        ff.switch(target)
        ff.navigate(site)
        click_images(ff)
        ff.switch(popup)
        ff.js(review + "\nreturn verifyAutomaticReport(arguments[0])", legacy)
        ff.screenshot(screenshots, "automatic-report")
        ff.js(review + "\nreturn verifyComparisonInputs()")
    print("Firefox", ff.version, "extension", installed, flush=True)


def run(name, screenshots, toolbar):
    manifest = ROOT / ("extension" if name == "firefox" else "chrome") / "manifest.json"
    version = json.loads(manifest.read_text("utf-8"))["version"]
    bundle = ROOT / "output" / f"transparency-engine-{version}-{name}.zip"
    with TemporaryDirectory() as temp, serve() as fixture:
        directory = Path(temp)
        if name == "firefox":
            firefox_check(directory, bundle, fixture.url, version, screenshots, toolbar)
        else:
            with ZipFile(bundle) as archive:
                archive.extractall(directory / "extension")
            command = ["node", str(Path(__file__).with_suffix(".mjs")), name, temp, fixture.url, version,
                       "toolbar" if toolbar else "tab"]
            if screenshots:
                command.append(str(screenshots))
            subprocess.run(command, check=True, timeout=120)
        assert fixture.hits == 10, "Expected eight direct image arrivals and two redirect steps"
    print("Verified Stage 22", name, "live trace map and automatic signed investigation", flush=True)


if __name__ == "__main__":
    targets = ("firefox", "chrome", "edge")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", choices=[*targets, "all"], default="all")
    parser.add_argument("--screenshots", type=Path, metavar="DIR", help="Save browser views of the local test map")
    parser.add_argument("--toolbar", action="store_true", help="Start with the real toolbar and Expand control")
    args = parser.parse_args()
    if not __debug__:
        parser.error("Run without -O to enable assertions.")
    for target in targets if args.browser == "all" else (args.browser,):
        run(target, args.screenshots, args.toolbar)
