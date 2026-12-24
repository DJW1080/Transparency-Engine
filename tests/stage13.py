"""Check destination search in the packaged inspector using a disposable profile."""
import argparse
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from firefox import browser, open_panel, ROOT, wait_for
from fixture import serve

FIXTURE = Path(__file__).with_name("stage13-fixture.js").read_text("utf-8")


def check_files(ff, directory, bundle):
    # Even importing a byte-for-byte copy of a local save must not enable search.
    receipt = ff.js("return SnapshotHistory.read(9)")
    imported = directory / "receipt.json"
    imported.write_text(json.dumps(receipt), "utf-8")
    with ZipFile(bundle) as archive:
        archive.extractall(directory / "extension")
    original = ff.call("WebDriver:GetWindowHandle")["value"]
    ff.switch(ff.call("WebDriver:NewWindow", type="tab")["handle"])
    standalone = (directory / "extension/inspector.html").as_uri()
    for url in (ff.popup_url.replace("popup.html", "inspector.html"), standalone):
        ff.navigate(url)
        ff.call("WebDriver:ElementSendKeys", id=ff.element("#file"), text=str(imported))
        ff.click("#groups .card summary")
        assert ff.js("""return ![...document.querySelectorAll("button")].some(
            button => button.textContent === "Find in saved receipts") &&
            !document.querySelector("#reviewEvidence, .compareSaves, #pairResults") &&
            document.querySelector("#destinationHistory").hidden &&
            document.querySelector("#discover").hidden && !document.body.innerText.includes("other.test")""")
        if url == standalone:
            assert ff.js("return document.querySelector('#showHistory').hidden")
    ff.call("WebDriver:CloseWindow")
    ff.switch(original)


def check_evidence_keyboard(ff):
    def press(selector):
        wait_for(lambda: ff.js("return !!document.querySelector(arguments[0])?.getClientRects().length",
                               selector), selector)
        ff.call("WebDriver:ElementSendKeys", id=ff.element(selector), text="\ue007")

    press("#reviewEvidence")
    press("[data-bucket='failed']")
    press(".evidenceRef")
    wait_for(lambda: ff.js("return document.activeElement.matches('#destinationDetail tr[data-row=\"5\"]')"),
             "original row focus by keyboard")
    press("#destinationDetail button")
    wait_for(lambda: ff.js("return document.activeElement.matches('.evidenceRef')"), "return to original link")
    press("#reviewEvidence")
    wait_for(lambda: ff.js("return document.querySelector('#evidenceReview').hidden"), "close review")

    phase = "open"
    try:
        size = ff.call("WebDriver:GetWindowRect")
        width = ff.js("return outerWidth - innerWidth")
        # Firefox clamps small windows. A 640 px content area at 200% zoom
        # gives us the same 320 CSS pixels as the Chromium restart check.
        zoom = ff.js("return browser.tabs.getZoom()")
        ff.call("WebDriver:SetWindowRect", width=640 + width, height=820)
        ff.js("return browser.tabs.setZoom(2)")
        wait_for(lambda: ff.js("return innerWidth === 320"), "narrow comparison viewport")
        compare = 'button[aria-label="Compare two saves on shop.test"]'
        assert ff.js("""return document.querySelectorAll(arguments[0]).length === 1 &&
            document.querySelector(arguments[0]).getAttribute("aria-expanded") === "false" """, compare)
        press(compare)
        assert ff.js("""const button = document.querySelector(arguments[0]);
            return button.getAttribute("aria-expanded") === "true" &&
              button.getAttribute("aria-controls") === "saveComparison" """, compare)
        phase = "options"
        wait_for(lambda: ff.js("return !!document.querySelector('#saveComparison #saveB')"), "pair selectors")
        assert ff.js("""
            return ["A","B"].every(side => {
              const input = document.querySelector("#saveComparison #save" + side);
              return input?.matches("select:enabled") && input.getClientRects().length &&
                input.labels.length === 1 && input.labels[0].firstChild.textContent === "Save " + side &&
                JSON.stringify([...input.options].map(o => o.value)) === '["","13","12","9"]';
            })
        """)
        phase = "focus"
        wait_for(lambda: ff.js("return document.activeElement.matches('#saveA')"), "first selector focus")
        for side, value in (("A", "9"), ("B", "12")):
            phase = "select" + side
            field = "#save" + side
            ff.call("WebDriver:ElementClick", id=ff.element(f'{field} option[value="{value}"]'))
            assert ff.js("return document.querySelector(arguments[0]).value === arguments[1]", field, value)
        phase = "row"
        press("#compareSelected:enabled")
        press("[data-side='a'] [data-bucket='total']")
        second = "#pairLinks .pairRef:nth-child(2)"
        wait_for(lambda: ff.js("return document.querySelector(arguments[0])?.textContent === 'Receipt 9 · Row 4'",
                               second), "second comparison link")
        assert ff.js("return document.documentElement.scrollWidth <= 320")
        press(second)
        wait_for(lambda: ff.js("return document.activeElement.matches('#destinationDetail tr[data-row=\"4\"]')"),
                 "original comparison row focus")
        phase = "back"
        press("#destinationDetail button")
        wait_for(lambda: ff.js("return document.activeElement === document.querySelector(arguments[0])",
                               second), "return to second comparison link")
        press(compare)
        wait_for(lambda: ff.js("return !document.querySelector('#saveA')"), "close comparison")
        ff.js("return browser.tabs.setZoom(arguments[0])", zoom)
        ff.call("WebDriver:SetWindowRect", width=size["width"], height=size["height"])
    except Exception:
        print("History comparison", phase, "failed", flush=True)
        raise


def check_history(ff, directory, bundle):
    live = ff.call("WebDriver:GetWindowHandle")["value"]
    ff.js('return window.stage13.seed("Firefox")')
    ff.js("return window.stage13.zero()")
    check_files(ff, directory, bundle)
    saved = ff.call("WebDriver:NewWindow", type="window")["handle"]
    ff.switch(saved)
    ff.navigate(ff.popup_url.replace("popup.html", "inspector.html#history"))
    ff.js(FIXTURE)
    ff.js("return window.stage13.compareSaves()")
    ff.js("return window.stage13.openSource()")
    ff.call("WebDriver:ElementSendKeys", id=ff.element("#groups .card[open] .destinationAction button"), text="\ue007")
    check_evidence_keyboard(ff)
    ff.js("return window.stage13.lifecycle()")
    ff.switch(live)
    ff.js("return window.stage13.remove(false)")
    ff.switch(saved)
    ff.js("return window.stage13.afterDelete()")
    ff.switch(live)
    ff.js("return window.stage13.remove(true)")
    ff.switch(saved)
    ff.js("return window.stage13.afterClear()")
    ff.switch(live)
    ff.js("return window.stage13.saveLive()")
    ff.js("document.querySelector('#closeDestination').click()")
    for spread in (False, True):
        print("Discovery scan, render, review, pair scan and pair render ms", "spread" if spread else "single",
              ff.js('return window.stage13.capacity("Firefox", arguments[0])', spread), flush=True)
    ff.js('return window.stage13.mixed("Firefox")')


def firefox_check(directory, bundle, site, version):
    with browser(directory, bundle) as ff:
        ff.navigate(site)
        assert ff.js("return request(1)") == [True]
        ff.switch(ff.call("WebDriver:NewWindow", type="tab")["handle"])
        ff.navigate(ff.popup_url)
        installed = ff.js("return browser.runtime.getManifest().version")
        print("Firefox", ff.version, "extension", installed, flush=True)
        assert installed == version
        tab_id = ff.js("return browser.tabs.query({}).then(tabs => tabs.find(t => t.url === arguments[0]).id)", site)
        ff.navigate(f"{ff.popup_url}?tabId={tab_id}")
        open_panel(ff, "#inspect", "inspector.html", "#report #groups .card")
        ff.js(FIXTURE)
        ff.js("""
            const search = document.querySelector("#search");
            search.value = "127.0.0.1";
            search.dispatchEvent(new Event("input"));
            const cards = [...document.querySelectorAll("#groups .card")];
            const card = cards.find(c => c.querySelector(".host").textContent === "127.0.0.1");
            card.querySelector("summary").click();
            const find = [...card.querySelectorAll("button")].find(b => b.textContent === "Find in saved receipts");
            if (!find) throw Error("Missing search control");
            if (!/across sites.*anyone watching/i.test(card.innerText)) throw Error("Missing privacy explanation");
            find.click();
        """)
        wait_for(lambda: ff.js("return /no saved/i.test(document.querySelector('#destinationHistory').innerText)"),
                 "empty history explanation")
        assert ff.js("return SnapshotHistory.list().then(rows => rows.length)") == 0
        ff.click("#closeDestination")
        assert ff.js("""return document.activeElement.textContent === "Find in saved receipts" &&
            document.querySelector("#search").value === "127.0.0.1" """)
        check_history(ff, directory, bundle)


def run(name):
    version = json.loads((ROOT / "extension/manifest.json").read_text("utf-8"))["version"]
    bundle = ROOT / "output" / f"transparency-engine-{version}-{name}.zip"
    with TemporaryDirectory() as temp, serve() as fixture:
        directory = Path(temp)
        if name == "firefox":
            firefox_check(directory, bundle, fixture.url, version)
        else:
            with ZipFile(bundle) as archive:
                archive.extractall(directory / "extension")
            subprocess.run(["node", str(Path(__file__).with_suffix(".mjs")), name, temp, fixture.url, version],
                           check=True, timeout=120)
        assert fixture.hits == 1
        print("Verified Stage 13", name, "saved destination search", flush=True)
        print("Verified Stage 15", name, "destination evidence", flush=True)
        print("Verified Stage 16", name, "saved comparison and explanations", flush=True)


if __name__ == "__main__":
    targets = ("firefox", "chrome", "edge")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", choices=[*targets, "all"], default="all")
    args = parser.parse_args()
    if not __debug__:
        parser.error("Run without -O to enable assertions.")
    for target in targets if args.browser == "all" else (args.browser,):
        run(target)
