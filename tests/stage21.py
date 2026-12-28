"""Check the packaged shield's page summary in a tab with a fresh profile."""
import argparse
from contextlib import redirect_stdout
from io import StringIO
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from firefox import ROOT, browser, wait_for
from fixture import serve


def firefox_check(directory, bundle, site, version):
    review = Path(__file__).with_name("stage21-review.js").read_text("utf-8")
    keys = {"Enter": "\ue007", "Space": "\ue00d", "Escape": "\ue00c", "Tab": "\ue004"}
    # Suppress the driver's launch banner. Report the installed version once.
    with redirect_stdout(StringIO()), browser(directory, bundle) as ff:
        page = ff.call("WebDriver:GetWindowHandle")["value"]
        ff.navigate(site)
        assert ff.js("return request(2)") == [True, True]
        popup = ff.call("WebDriver:NewWindow", type="tab")["handle"]
        ff.switch(popup)
        ff.navigate(ff.popup_url)
        installed = ff.js("return browser.runtime.getManifest().version")
        assert installed == version
        tab_id = ff.js("return browser.tabs.query({}).then(tabs => tabs.find(t => t.url === arguments[0]).id)", site)
        ff.navigate(f"{ff.popup_url}?tabId={tab_id}")

        # Firefox clamps narrow windows. Zoom a 640 px content area to 200%.
        chrome_width = ff.js("return outerWidth - innerWidth")
        ff.call("WebDriver:SetWindowRect", width=640 + chrome_width, height=950)
        ff.js("return browser.tabs.setZoom(2)")
        wait_for(lambda: ff.js("return innerWidth === 320"), "320 CSS pixel viewport")
        ff.js(review + "\nwindow.stage21 = pageSummary(320)")
        while True:
            step = ff.js("return window.stage21.next()")
            if step["done"]:
                break
            action = step["value"]
            if "fixture" in action:
                ff.switch(page)
                if action["fixture"] == "images":
                    count = action["count"]
                    assert ff.js("return request(arguments[0])", count) == [True] * count
                elif action["fixture"] == "close":
                    ff.call("WebDriver:CloseWindow")
                else:
                    assert action["fixture"] == "navigate"
                    ff.navigate(site + "cacheable")
                ff.switch(popup)
            else:
                ff.call("WebDriver:ElementSendKeys", id=ff.element(action["selector"]), text=keys[action["key"]])
    print("Firefox", ff.version, "extension", installed, flush=True)


def run(name, screenshots):
    manifest = ROOT / ("extension" if name == "firefox" else "chrome") / "manifest.json"
    version = json.loads(manifest.read_text("utf-8"))["version"]
    bundle = ROOT / "output" / f"transparency-engine-{version}-{name}.zip"
    with TemporaryDirectory() as temp, serve() as fixture:
        directory = Path(temp)
        if name == "firefox":
            firefox_check(directory, bundle, fixture.url, version)
        else:
            with ZipFile(bundle) as archive:
                archive.extractall(directory / "extension")
            command = ["node", str(Path(__file__).with_suffix(".mjs")), name, temp, fixture.url, version]
            if screenshots:
                command.append(str(screenshots))
            subprocess.run(command, check=True, timeout=90)
        assert fixture.hits == 21, "Expected exactly 21 local image arrivals"
    print("Verified Stage 21", name, "page summary", flush=True)


if __name__ == "__main__":
    targets = ("firefox", "chrome", "edge")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", choices=[*targets, "all"], default="all")
    parser.add_argument("--screenshots", type=Path, metavar="DIR", help="Save 420 × 590 Chromium and Edge views")
    args = parser.parse_args()
    if not __debug__:
        parser.error("Run without -O to enable assertions.")
    for target in targets if args.browser == "all" else (args.browser,):
        run(target, args.screenshots)
