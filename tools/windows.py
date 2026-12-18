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
    "edge": (
        "https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/cabe9a30-78f3-4857-96ca-067e3d62274e/MicrosoftEdgeEnterpriseX64.msi",
        "8d91c95bac815182a4a1a6946c70fea7d8e5fa5ca771dde5103ef43b1cfeb5f5"),
    "edge-159": (
        "https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/9f23c1fb-a743-4cb6-b882-100a949c53ab/MicrosoftEdgeEnterpriseX64.msi",
        "9c8bfc0a2b32eb8843732d334fae4de72fb6801b5e0f8d45461d4a6244a2ab9c")
}
MINIMUM = {"firefox": 140, "chrome": 145, "edge": 145}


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
        url, digest = ARCHIVES["firefox153" if track == "document-id" else browser]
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


def report(line):
    # Avoid copying arbitrary page text, assertion values, network logs or profile data into public CI.
    if re.fullmatch(r"(?:Firefox|Microsoft Edge|Chromium) [0-9.]+(?: extension [0-9.]+)?", line):
        print(line, flush=True)
    elif line.startswith(("Testing ", "Verified ", "Checked ", "Passed 24 ", "Repeat a test passed ", "Baseline passed ",
                          "Cached Back ", "Strict persisted ", "Tab block and signed ", "ℹ tests ", "ℹ pass ")):
        if re.fullmatch(r"[\w .,()/→+\-]+", line):
            print(line, flush=True)


def run(*args):
    print("Running", *args[:4], flush=True)
    # Keep the original output for assertions, but show safe milestones even if the driver stalls.
    lines = []
    with subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          encoding="utf-8", errors="replace") as result:
        for line in result.stdout:
            lines.append(line)
            report(line.rstrip("\r\n"))
    output = "".join(lines)
    if result.returncode:
        for location in re.findall(r"(?:firefox\.py|chrome\.mjs|flow_probe\.py|stage11\.(?:py|mjs))(?:\x22, line |:)[0-9]+", output):
            print("Failure location", location)
        raise RuntimeError(f"Test command failed with exit {result.returncode}. Reproduce locally for private diagnostics.")
    return output


def verify_version(browser, track, log):
    name = {"edge": "Microsoft Edge", "chrome": "Chromium", "firefox": "Firefox"}[browser]
    required = 153 if track == "document-id" else MINIMUM[browser]
    versions = re.findall(r"^(Firefox|Microsoft Edge|Chromium) (\d+(?:\.\d+)+)(?: extension [0-9.]+)?$",
                          log, re.MULTILINE)
    if not versions or len(set(versions)) != 1 or versions[0][0] != name:
        raise ValueError("Missing, mixed or incorrect browser identity")
    version = versions[0][1]
    major = int(version.split(".")[0])
    if track == "edge-159":
        if browser != "edge" or version != EDGE_159:
            raise ValueError(f"Expected Microsoft Edge {EDGE_159}")
    elif major < required or (track != "current" and major != required):
        raise ValueError("Browser version did not meet the requested track")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("browser", choices=MINIMUM)
    parser.add_argument("track", choices=("current", "minimum", "document-id", "edge-159"))
    args = parser.parse_args()
    if not (sys.platform == "win32" and os.getenv("GITHUB_ACTIONS") == "true" and
            os.getenv("RUNNER_ENVIRONMENT") == "github-hosted" and
            os.getenv("GITHUB_REF") == "refs/heads/codex/stage-11"):
        parser.error("Only run on the disposable GitHub-hosted Stage 11 Windows jobs")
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
        check = run(sys.executable, "-uB", "tests/stage11.py", "--browser", browser)
        verify_version(browser, args.track, check)
        if f"{browser} optional image 1/0/1, stock 1/1/1." not in check:
            raise ValueError("Missing Stage 11 block and undo results")
        print("Verified Stage 11 block and undo. Optional image 1/0/1, stock 1/1/1.")
        log = run(*driver, "--rounds", rounds)
        verify_version(browser, args.track, log)
        if "Repeat a test passed 24 live observations, 21 receiver checks" not in log:
            raise ValueError("Missing repeat results")
        if "Baseline passed 25 live passes, 24 receiver checks" not in log:
            raise ValueError("Missing controlled test results")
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
            if "Verified digest timing gap and five fresh SHA-256 passes." not in recovery:
                raise ValueError("Missing digest timing regression results")
        observer = run(sys.executable, "-uB", "tests/flow_probe.py", "--browser", "chromium" if browser == "chrome" else browser)
        verify_version(browser, args.track, observer)
        if "Passed 24 cases and 21 receiver checks" not in observer:
            raise ValueError("Missing independent receiver results")
        print("Automated checks passed", browser, args.track, rounds, "cycle(s)")


if __name__ == "__main__":
    main()
