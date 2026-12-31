"""GitHub-hosted Windows runner only. One disposable VM per browser and track."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
# Pinned installers. Check the version actually launched as well.
EDGE_159 = "159.0.4402.55"
CHROME_159 = "159.0.8154.112"
ARCHIVES = {
    "firefox": (
        "https://archive.mozilla.org/pub/firefox/releases/140.0/win64/en-US/Firefox%20Setup%20140.0.exe",
        "2e112a61761ccfbd9d10cd9245a6a04a2ea14df4ca5de8a6b632e5b10a2293ff"),
    "firefox153": (
        "https://archive.mozilla.org/pub/firefox/releases/153.0/win64/en-US/Firefox%20Setup%20153.0.exe",
        "b409ff5af3419214f11f928e67b1f44c1ad0f8a46f7db7e697caedefa02a6d2a"),
    "chrome": (
        "https://storage.googleapis.com/chrome-for-testing-public/145.0.7632.117/win64/chrome-win64.zip",
        "8a5dbab0f694f89285a48f8d93baa6445d11681b8d41aaa4cac1b6d7743198a0"),
    "chrome-159": (
        f"https://storage.googleapis.com/chrome-for-testing-public/{CHROME_159}/win64/chrome-win64.zip",
        "15213afbf51b58d415731ad42d53fac7e2151b534c4325c2b14c5899e9ca9f31"),
    "edge": (
        "https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/cabe9a30-78f3-4857-96ca-067e3d62274e/MicrosoftEdgeEnterpriseX64.msi",
        "8d91c95bac815182a4a1a6946c70fea7d8e5fa5ca771dde5103ef43b1cfeb5f5"),
    "edge-159": (
        "https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/9f23c1fb-a743-4cb6-b882-100a949c53ab/MicrosoftEdgeEnterpriseX64.msi",
        "9c8bfc0a2b32eb8843732d334fae4de72fb6801b5e0f8d45461d4a6244a2ab9c")
}
CANDIDATE = "2.0.1"
MINIMUM = {"firefox": 140, "chrome": 145, "edge": 145}
TRACE_REVIEW = {browser: f"Verified Stage 17 {browser} live trace review" for browser in MINIMUM}
WATCH_DESTINATIONS = {browser: f"Verified Stage 18 {browser} watch destinations" for browser in MINIMUM}
MARKED_REQUESTS = {browser: f"Verified Stage 19 {browser} marked requests" for browser in MINIMUM}
PAGE_ACTIVITY = {browser: f"Verified Stage 20 {browser} page activity" for browser in MINIMUM}
PAGE_SUMMARY = {browser: f"Verified Stage 21 {browser} page summary" for browser in MINIMUM}
LIVE_MAP = {browser: f"Verified Stage 22 {browser} live trace map and automatic signed investigation" for browser in MINIMUM}


def fetch(url, dest, digest):
    with urlopen(url, timeout=120) as response, dest.open("wb") as out:
        shutil.copyfileobj(response, out)
    with dest.open("rb") as downloaded:
        actual = hashlib.file_digest(downloaded, "sha256").hexdigest()
    if digest and digest != actual:
        raise ValueError("Browser installer checksum mismatch")
    print("Browser archive SHA-256", actual)


def installed_edge_matches(path):
    # The runner may already have the pinned build. Do not reinstall it.
    # Check the launched browser independently in every exercise as well.
    result = subprocess.run([
        "powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
        "(Get-Item -LiteralPath $env:EDGE_TEST_PATH -ErrorAction Stop).VersionInfo.ProductVersion"
    ], env={**os.environ, "EDGE_TEST_PATH": str(path)}, capture_output=True, text=True, timeout=30)
    return result.returncode == 0 and result.stdout.strip() == EDGE_159


def prepare(browser, track, folder):
    pinned = track != "current"
    if browser == "edge":
        path = Path(os.environ["ProgramFiles(x86)"]) / "Microsoft/Edge/Application/msedge.exe"
        if track == "edge-159" and installed_edge_matches(path):
            print("Using the runner's exact Microsoft Edge build", EDGE_159)
        elif pinned:
            # This job's disposable VM is destroyed after the run. Never do this on a workstation.
            msi = folder / "edge.msi"
            url, digest = ARCHIVES["edge-159" if track == "edge-159" else browser]
            fetch(url, msi, digest)
            result = subprocess.run(["msiexec.exe", "/i", str(msi), "/qn", "/norestart", "ALLOWDOWNGRADE=1"])
            if result.returncode not in (0, 3010):
                result.check_returncode()
        return "MSEDGE", path
    if browser == "firefox" and not pinned:
        return "FIREFOX", Path(os.environ["ProgramFiles"]) / "Mozilla Firefox/firefox.exe"
    if pinned:
        archive_key = {"document-id": "firefox153", "chrome-159": "chrome-159"}.get(track, browser)
        url, digest = ARCHIVES[archive_key]
    else:
        endpoint = "https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions.json"
        with urlopen(endpoint, timeout=30) as response:
            version = json.load(response)["channels"]["Stable"]["version"]
        if not re.fullmatch(r"[0-9]+(?:[.][0-9]+){3}", version):
            raise ValueError("Invalid Chrome for Testing version")
        url = f"https://storage.googleapis.com/chrome-for-testing-public/{version}/win64/chrome-win64.zip"
        digest = None
    archive = folder / ("firefox.exe" if browser == "firefox" else "chrome.zip")
    fetch(url, archive, digest)
    subprocess.run(["7z", "x", "-y", str(archive), "-o" + str(folder)], check=True, stdout=subprocess.DEVNULL)
    if browser == "firefox":
        return "FIREFOX", folder / "core/firefox.exe"
    return "CHROMIUM", folder / "chrome-win64/chrome.exe"


BROWSER = r"(Firefox|Microsoft Edge|Chromium)"
BANNER = re.compile(BROWSER + r" ([0-9]+(?:\.[0-9]+)+)(?: extension ([0-9.]+))?")
OBSERVER_RESULT = "Passed 24 cases and 21 receiver checks. Both Flow Lab settings matched the observations."
CHROMIUM_TIMING = (
    "Verified Stage 12 injected future start withdrew both findings.",
    "Verified Stage 12 fresh browser profile before controls.",
    "Verified Stage 12 quiet restart after injected 1ms lead.",
    "Verified Stage 12 fresh clean comparison after injection."
)
REPEAT_RESULT = "Repeat a test passed 24 live observations, 21 receiver checks, signed evidence separation and erasure."
BASELINE_RESULT = "Baseline passed 25 live passes, 24 receiver checks, signed evidence separation and erasure."
CHROMIUM_REPEATS = (
    "Verified fresh ABA browser profile.", REPEAT_RESULT,
    "Verified fresh AABBA browser profile.", BASELINE_RESULT,
)
DIGEST_RECOVERY = (
    "Verified injected timing gap was inconclusive.",
    "Verified repeat restart with fresh addresses.",
    "Verified digest timing gap and five fresh SHA-256 passes.",
)
REPEAT_PASS = r"(?:ABA [123]|AABBA [1-5])"
LEAD_RANGE = r"(?:1ms|2-5ms|6-20ms|over20ms)"
MONOTONIC_RELATION = r"(?:before-receipt|at-receipt|between|at-start|after-start|unavailable)"
MILESTONES = {
    "Testing fixture and browser launch", "Testing extension worker shutdown", "Testing receipt download completion",
    "Verified worker termination followed by immediate restart.",
    "Testing signed receipt", "Testing streaming and cleanup", "Testing Flow Lab", "Testing trace controls",
    "Testing audio and email examples", "Testing address selection", "Testing request eviction",
    "Testing nested frame and revisit", "Testing browser shutdown", "Testing relaunch with the same profile",
    "Testing popup after restart", "Testing Strict mode and session rules after restart", "Testing profile cleanup",
    "Testing real timing warning before digest injection.", "Testing injected timing warning.",
    "Testing real timing warning.", "Verified real timing gap was inconclusive.",
    *DIGEST_RECOVERY,
    *CHROMIUM_REPEATS,
    *CHROMIUM_TIMING,
    *TRACE_REVIEW.values(),
    *WATCH_DESTINATIONS.values(),
    *MARKED_REQUESTS.values(),
    *PAGE_ACTIVITY.values(),
    *PAGE_SUMMARY.values(),
    *LIVE_MAP.values(),
    "Strict persisted after a browser restart.",
    "Cached Back and Forward produced fresh, partial timelines with correct signed attribution.",
    "Tab block and signed attribution verified after HTTP 204 and cached Back and Forward."
}


def report(line):
    # Never copy free-form text from a page, assertion, network log or profile into public CI.
    if (line in MILESTONES or BANNER.fullmatch(line) or
            re.fullmatch(r"Verified Stage 16 (?:chrome|edge|firefox) (?:saved comparison and explanations|tab protections)", line) or
            re.fullmatch(r"Verified Stage 15 (?:chrome|edge|firefox) destination evidence", line) or
            re.fullmatch(r"Verified Stage 14 (?:chrome|edge|firefox) destination investigation and guided undo", line) or
            re.fullmatch(r"Page summary driver step [0-9]{1,2}", line) or
            re.fullmatch(r"Page summary images (?:unknown|[0-9]|1[0-8]) of (?:1|2|18) after [0-9]{1,6} ms", line) or
            re.fullmatch(r"Live map driver step [1-9][0-9]{0,2} after [0-9]{1,6} ms", line) or
            re.fullmatch(r"History save (?:stored|busy|empty|error|ready|unknown)", line) or
            re.fullmatch(r"History comparison (?:open|focus|options|selectA|selectB|row|back) failed", line) or
            re.fullmatch(rf"Repeat gap {REPEAT_PASS} (?:invalid|future|boundary|late|clock)", line) or
            re.fullmatch(rf"Repeat clock {REPEAT_PASS} lead {LEAD_RANGE} "
                         rf"wall (?:original|replaced) monotonic {MONOTONIC_RELATION}", line) or
            re.fullmatch(r"Observer failure (?:launch|worker|ready|page|report|process) (?:timeout|driver|parse|exit)", line) or
            re.fullmatch(r"Observer fixture (?:(?:inline|incomplete|report|invalid) pass 0 setup|"
                         r"(?:fetch|status|operation) pass [123] (?:readOnly|unrelated|query|digest|post|noRead|independent|otherEncoding))", line) or
            re.fullmatch(rf"Stage 12 future lead (?:(?:shop|empty|declined|controls) period [123]|injected) {LEAD_RANGE}", line) or
            re.fullmatch(r"Stage 12 clocks (?:(?:shop|empty|declined|controls) period [123]|injected) "
                         r"wall (?:original|replaced) monotonic " + MONOTONIC_RELATION, line) or
            re.fullmatch(r"Stage 12 control (?:shop|empty|declined|controls) period [123]", line) or
            re.fullmatch(r"Firefox action interruption (?:future|invalid|late|boundary|clock|timer|focus|mode|deadline)", line) or
            re.fullmatch(r"(?:Stage 12|Repeat) eviction (?:fetch|status|body|timeout|driver|discard|withdrawal)", line) or
            re.fullmatch(r"Verified Stage 13 (?:chrome|edge|firefox) saved destination search", line) or
            re.fullmatch(r"Verified Stage 12 (?:chrome|edge|firefox) (?:limited|full) comparison", line) or
            re.fullmatch(r"Testing Stage 12 real timing warning (?:future|invalid|late|boundary|clock|timer)", line) or
            re.fullmatch(r"Testing timestamp readiness over (?:[1-5][0-9]|60) loopback requests with "
                         r"(?:[0-9]|[1-5][0-9]|60) future or invalid starts", line) or
            re.fullmatch(r"Testing (?:ABA|AABBA) (?:query|digest|noRead|independent|readOnly|unrelated|post|otherEncoding|variable)", line) or
            re.fullmatch(r"Verified 0 / 2 / 0 at the server across (?:100|1) cycle\(s\)\.", line) or
            re.fullmatch(r"Checked 0, 1, 0 image requests at the local server over (?:100|1) round\(s\)", line) or
            re.fullmatch(r"ℹ (?:tests|pass) [0-9]+", line)):
        print(line, flush=True)


def run(*args, env=None):
    print("Running", *args[:4], flush=True)
    # Keep the original output for assertions, but show safe milestones even if the driver stalls.
    lines = []
    with subprocess.Popen(args, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          encoding="utf-8", errors="replace") as result:
        for line in result.stdout:
            lines.append(line)
            report(line.rstrip("\r\n"))
    output = "".join(lines)
    if result.returncode:
        for location in re.findall(r"(?:firefox\.py|chrome\.mjs|flow_probe\.py|stage(?:1[1-4]|2[12])\.(?:py|mjs))"
                                   r"(?:\x22, line |:)[0-9]+", output):
            print("Failure location", location)
        raise RuntimeError(f"Test command failed with exit {result.returncode}. Reproduce locally for private diagnostics.")
    return output


def verify_version(browser, track, log):
    name = {"edge": "Microsoft Edge", "chrome": "Chromium", "firefox": "Firefox"}[browser]
    required = 153 if track == "document-id" else MINIMUM[browser]
    versions = []
    for line in log.splitlines():
        if re.match(BROWSER + r" [0-9]", line):
            banner = BANNER.fullmatch(line)
            if not banner or banner[3] not in (None, CANDIDATE):
                raise ValueError("Malformed browser banner or incorrect extension version")
            versions.append(banner.groups(default=""))
    if not versions or len({v[:2] for v in versions}) != 1 or versions[0][0] != name:
        raise ValueError("Missing, mixed or incorrect browser identity")
    version = versions[0][1]
    major = int(version.split(".")[0])
    if track == "edge-159":
        if browser != "edge" or version != EDGE_159:
            raise ValueError(f"Expected Microsoft Edge {EDGE_159}")
    elif track == "chrome-159":
        if browser != "chrome" or version != CHROME_159:
            raise ValueError(f"Expected Chrome for Testing {CHROME_159}")
    elif major < required or (track != "current" and major != required):
        raise ValueError("Browser version did not meet the requested track")
    return [extension for _, _, extension in versions]


def verify_candidate(browser, track, log):
    """Return the exact installed banner for comparison across separate exercises."""
    extensions = verify_version(browser, track, log)
    # Some Firefox drivers also identify the launched browser before opening the popup.
    if browser == "firefox" and not extensions[0]:
        extensions = extensions[1:]
    if extensions != [CANDIDATE]:
        raise ValueError("Expected one installed candidate extension banner")
    installed = None
    for line in log.splitlines():
        banner = BANNER.fullmatch(line)
        if banner and banner[3]:
            installed = line
        if not installed and "Verified Stage " in line:
            raise ValueError("Verification appeared before the installed candidate banner")
    return installed


def verify_live(browser, track, search, live):
    verify_stage16(browser, track, search, live)
    if re.search(r"Verified Stage (?:1[7-9]|2[0-2])|Focused live review", search):
        raise ValueError("Live review results appeared in the saved comparison run")
    verify_stage20(browser, track, live)


def verify_stage21(browser, track, summary, saved):
    verify_popup(browser, track, summary, saved, PAGE_SUMMARY[browser])


def verify_stage22(browser, track, trace_map, saved):
    verify_popup(browser, track, trace_map, saved, LIVE_MAP[browser])


def verify_popup(browser, track, log, saved, expected):
    installed = verify_candidate(browser, track, saved)
    verify_candidate(browser, track, log)
    events = [line for line in log.splitlines()
              if BANNER.fullmatch(line) or "Verified Stage" in line or "Focused live review" in line]
    if events != [installed, expected]:
        raise ValueError("Expected a separate popup run on the saved comparison browser build")


def verify_stage20(browser, track, live):
    verify_ordered_reviews(browser, track, live, [PAGE_ACTIVITY[browser]])


def verify_stage19(browser, track, live):
    verify_ordered_reviews(browser, track, live, [])


def verify_ordered_reviews(browser, track, live, extra):
    verify_candidate(browser, track, live)
    milestones = []
    for line in live.splitlines():
        if milestones and BANNER.fullmatch(line):
            raise ValueError("Browser banner after live checks began")
        if re.search(r"Verified Stage (?:1[6-9]|2[0-2])|Focused live review", line):
            milestones.append(line)
    if milestones != [f"Verified Stage 16 {browser} tab protections", TRACE_REVIEW[browser],
                      WATCH_DESTINATIONS[browser], MARKED_REQUESTS[browser], *extra]:
        raise ValueError("Expected one complete live review run in order")


def verify_stage18(browser, track, live):
    verify_stage17(browser, track, live)
    milestones = [line for line in live.splitlines() if any(
        f"Verified Stage {stage}" in line for stage in (16, 17, 18))]
    if milestones != [f"Verified Stage 16 {browser} tab protections",
                      TRACE_REVIEW[browser], WATCH_DESTINATIONS[browser]]:
        raise ValueError("Expected one complete Stage 16, 17 and 18 live run in order")


def verify_stage17(browser, track, live):
    verify_candidate(browser, track, live)
    results = [line for line in live.splitlines() if "Verified Stage 17" in line]
    if results != [TRACE_REVIEW[browser]]:
        raise ValueError("Missing, mixed or incorrect Stage 17 live trace review result")


def verify_stage16(browser, track, search, live):
    # Neither a successful saved review nor a different installation can
    # substitute for exercising the controls on the very same browser build.
    installations = set()
    for log, feature in ((search, "saved comparison and explanations"), (live, "tab protections")):
        installations.add(verify_candidate(browser, track, log))
        results = [line for line in log.splitlines() if "Verified Stage 16" in line]
        if results != [f"Verified Stage 16 {browser} {feature}"]:
            raise ValueError("Missing, mixed or incorrect Stage 16 result for " + feature)
    if len(installations) != 1:
        raise ValueError("Browser changed between the saved review and the live controls")


def verify_stage15(browser, track, log):
    verify_candidate(browser, track, log)
    results = [line for line in log.splitlines() if line.startswith("Verified Stage 15 ")]
    if results != [f"Verified Stage 15 {browser} destination evidence"]:
        raise ValueError("Missing, mixed or incorrect Stage 15 destination evidence result")


def verify_stage14(browser, track, log):
    verify_candidate(browser, track, log)
    results = [line for line in log.splitlines() if line.startswith("Verified Stage 14 ")]
    if results != [f"Verified Stage 14 {browser} destination investigation and guided undo"]:
        raise ValueError("Missing, mixed or incorrect Stage 14 investigation result")


def verify_stage13(browser, track, log):
    verify_candidate(browser, track, log)
    results = [line for line in log.splitlines() if line.startswith("Verified Stage 13 ")]
    if results != [f"Verified Stage 13 {browser} saved destination search"]:
        raise ValueError("Missing, mixed or incorrect Stage 13 saved destination result")


def verify_stage12(browser, track, log, saved=None):
    installed = verify_candidate(browser, track, log)
    if saved is not None and verify_candidate(browser, track, saved) != installed:
        raise ValueError("Browser changed between saved and action comparisons")
    expected = "limited" if browser == "firefox" and track == "minimum" else "full"
    lines = log.splitlines()
    events = []
    for line in lines:
        if events and BANNER.fullmatch(line):
            raise ValueError("Browser banner after action checks began")
        if re.search(r"Verified Stage 12|Stage 12 (?:future lead|clocks|real timing warning|eviction)", line):
            events.append(line)
    if browser != "firefox":
        if not events or not re.fullmatch(rf"Stage 12 future lead injected {LEAD_RANGE}", events[0]):
            raise ValueError("Missing injected future start measurement")
        lead = lines.index(events[0])
        if len(events) < 2 or lines[lead + 1] != events[1] or not re.fullmatch(
                r"Stage 12 clocks injected wall replaced monotonic " + MONOTONIC_RELATION, events[1]):
            raise ValueError("Missing injected clock diagnostic")
        end = 2 + len(CHROMIUM_TIMING)
        if tuple(events[2:end]) != CHROMIUM_TIMING:
            raise ValueError("Missing or misordered timing withdrawal, fresh profile, quiet restart or fresh comparison")
        events = events[end:]
    if events != [f"Verified Stage 12 {browser} {expected} comparison"]:
        raise ValueError("Missing, mixed or incorrect Stage 12 comparison result")


def verify_repeats(browser, log):
    # Only the full Chromium run opens a separate profile per sequence.
    expected = (REPEAT_RESULT, BASELINE_RESULT) if browser == "firefox" else CHROMIUM_REPEATS
    events = []
    for line in log.splitlines():
        if re.search(r"Verified fresh |Repeat a test passed|Baseline passed", line):
            events.append(line)
        if browser != "firefox" and line.startswith(("Testing ABA ", "Testing AABBA ")):
            required = 1 if line.startswith("Testing ABA ") else 3
            if len(events) != required or events[-1] != expected[required - 1]:
                raise ValueError("Address trial outside its fresh browser profile")
    if tuple(events) != expected:
        raise ValueError("Missing, duplicate or misordered repeat profiles or results")


def verify_digest_recovery(log):
    events = tuple(line for line in log.splitlines() if re.search(
        r"Verified (?:injected timing gap|repeat restart|digest timing gap)", line))
    if events != DIGEST_RECOVERY:
        raise ValueError("Expected one inconclusive injection, fresh address restart and completed digest test")


def verify_observer(browser, track, log):
    if verify_version(browser, track, log) != [""]:
        raise ValueError("Expected one independent observer browser banner")
    if [line for line in log.splitlines() if line.startswith("Passed ")] != [OBSERVER_RESULT]:
        raise ValueError("Missing or incorrect independent receiver results")


def check_observer(browser, track):
    command = (sys.executable, "-uB", "tests/flow_probe.py", "--browser", "chromium" if browser == "chrome" else browser)
    observer = run(*command)
    verify_observer(browser, track, observer)
    # Only the successful matrix observation contributes to the reported totals.
    print(OBSERVER_RESULT, flush=True)
    if browser != "chrome" or track != "current" or f"Chromium {CHROME_159}" in observer.splitlines():
        return
    print("Separate Chrome for Testing observer replay", CHROME_159, flush=True)
    with TemporaryDirectory() as td:
        key, path = prepare("chrome", "chrome-159", Path(td))
        replay = run(*command, env={**os.environ, key: str(path.resolve(strict=True))})
        verify_observer("chrome", "chrome-159", replay)
    print("Chrome observer replay passed, excluded from matrix totals.", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("browser", choices=MINIMUM)
    parser.add_argument("track", choices=("current", "minimum", "document-id", "edge-159"))
    args = parser.parse_args()
    if not (sys.platform == "win32" and os.getenv("GITHUB_ACTIONS") == "true" and
            os.getenv("RUNNER_ENVIRONMENT") == "github-hosted" and
            os.getenv("GITHUB_REF") == "refs/heads/codex/v2.0.1"):
        parser.error("Only run on the disposable GitHub-hosted 2.0.1 Windows jobs")
    os.chdir(ROOT)
    print(platform.platform(), platform.version(), args.browser, args.track)
    os.environ["PYTHON"] = sys.executable
    browser = args.browser
    if args.track == "document-id" and browser != "firefox":
        parser.error("The document-id boundary applies to Firefox")
    if args.track == "edge-159" and browser != "edge":
        parser.error("The Edge 159 regression job requires Edge")
    if browser == "firefox" and args.track == "current":
        run("node", "--test", *map(str, sorted(Path("tests").glob("*.test.mjs"))))
    # Test the candidate bytes checked into this branch. Compare both local rebuilds.
    subprocess.run([sys.executable, "-B", "tests/candidate.py"], check=True)
    version = json.loads((ROOT / "extension/manifest.json").read_text("utf-8"))["version"]
    candidate = ROOT / f"output/transparency-engine-{version}-{browser}.zip"
    published = candidate.read_bytes()
    for _ in range(2):
        subprocess.run([sys.executable, "-B", "tools/package.py", *([] if browser == "firefox" else ["--" + browser])],
                       check=True)
        if candidate.read_bytes() != published:
            raise ValueError("Rebuild differed from the tested branch ZIP")
    with TemporaryDirectory() as td:
        key, path = prepare(browser, args.track, Path(td))
        os.environ[key] = str(path.resolve(strict=True))
        rounds = "100" if args.track in ("current", "edge-159") else "1"
        if browser == "firefox":
            driver = [sys.executable, "-uB", "tests/firefox.py", "--addon", str(candidate)]
        else:
            driver = ["node", "tests/chrome.mjs", *(["--edge"] if browser == "edge" else [])]
        guided = run(sys.executable, "-uB", "tests/stage14.py", "--browser", browser)
        verify_stage14(browser, args.track, guided)
        search = run(sys.executable, "-uB", "tests/stage13.py", "--browser", browser)
        verify_stage13(browser, args.track, search)
        verify_stage15(browser, args.track, search)
        summary = run(sys.executable, "-uB", "tests/stage21.py", "--browser", browser)
        verify_stage21(browser, args.track, summary, search)
        trace_map = run(sys.executable, "-uB", "tests/stage22.py", "--browser", browser)
        verify_stage22(browser, args.track, trace_map, search)
        action = run(sys.executable, "-uB", "tests/stage12.py", "--browser", browser)
        verify_stage12(browser, args.track, action, search)
        check = run(sys.executable, "-uB", "tests/stage11.py", "--browser", browser)
        verify_version(browser, args.track, check)
        if f"{browser} optional image 1/0/1, stock 1/1/1." not in check:
            raise ValueError("Missing Stage 11 block and undo results")
        print("Verified Stage 11 block and undo. Optional image 1/0/1, stock 1/1/1.")
        log = run(*driver, "--rounds", rounds)
        verify_live(browser, args.track, search, log)
        cycles = (f"Checked 0, 1, 0 image requests at the local server over {rounds} round(s)" if browser == "firefox"
                  else f"Verified 0 / 2 / 0 at the server across {rounds} cycle(s).")
        if cycles not in log.splitlines():
            raise ValueError("Missing requested protection cycles")
        verify_repeats(browser, log)
        if browser == "edge" and "Testing AABBA query" not in log.splitlines():
            raise ValueError("Missing Edge five-pass query exercise")
        legacy = browser == "firefox" and args.track == "minimum"
        limited = re.findall(r"Document identity unavailable[.] All ([0-9]+) comparisons required Inconclusive[.]", log)
        if limited != (["8", "5"] if legacy else []):
            raise ValueError("Expected Firefox 140 alone to report limited comparisons")
        if legacy:
            print("Compatibility only. Document identity unavailable. All 8 quick and 5 controlled verdicts were inconclusive.")
        else:
            print("Verified changing, hashed, fixed and unsupported cases with document identity.")
        if browser != "firefox":
            if "Strict persisted after a browser restart." not in log:
                raise ValueError("Missing restart and Strict mode checks")
            verify_version(browser, args.track, run(*driver, "--restore"))
        if args.track == "edge-159":
            recovery = run(*driver, "--digest-recovery")
            verify_version(browser, args.track, recovery)
            verify_digest_recovery(recovery)
        check_observer(browser, args.track)
        print("Automated checks passed", browser, args.track, rounds, "cycle(s)")


if __name__ == "__main__":
    main()
