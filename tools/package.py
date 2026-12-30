"""Build deterministic extension ZIPs. Chrome and Edge share a Node-generated rule list."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory, mkdtemp
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
FIREFOX = ROOT / "extension"
CHROME = ROOT / "chrome"
OUTPUT = ROOT / "output"
CHROMIUM = {"chrome": "Chrome", "edge": "Microsoft Edge"}


def source(path):
    if path.is_symlink() or path.name.startswith(".") or not path.is_file():
        raise SystemExit(f"Missing or unexpected file: {path}")
    return path.read_bytes()


# Every packaged asset is named explicitly. Test data and scratch files must
# never enter an archive simply because they have a recognised extension.
SHARED = ("policy.js", "canvas.js", "receipts.js", "shield.svg", "identify.js", "evidence.js", "previews.js", "navigation.js", "signals.js",
              "investigation.js", "automatic.js", "action-view.js", "action-view.css",
              "inspector.html", "inspector.css", "inspector.js", "history.js", "compare.js", "comparison-view.js",
              "destination-history.js", "destination-history-view.js",
              "receipt-insights.js",
              "popup-insights.js", "popup-insights.css", "map-model.js", "live-map.js", "live-map.css",
              "trace.html", "trace.css", "trace.js", "trace-bridge.js", "trace-page.js", "trace-log.js",
              "trace-review.js", "trace-review-view.js", "repeat-test.js", "action-check.js",
              "aliases.html", "aliases.css", "aliases.js", "alias-store.js",
              "lab.html", "lab.css", "lab.js", "lab-engine.js")
FIREFOX_FILES = SHARED + ("manifest.json", "background.js", "engine.js",
                          "popup.html", "popup.js", "popup.css", "receipt.html", "receipt.css", "receipt-view.js")


def chromium_files(browser):
    files = {name: source(FIREFOX / name) for name in SHARED}
    files["receipts.js"] = files["receipts.js"].replace(
        b"Check Firefox storage access.", b"Check browser storage access."
    )
    for name in ("manifest.json", "background.js", "engine.js", "rules.js",
                 "popup.html", "popup.js", "popup.css", "receipt-view.js",
                 "shield-16.png", "shield-32.png", "shield-48.png", "shield-128.png"):
        files[name] = source(CHROME / name)
    for name in ("receipt.html", "receipt.css"):
        files[name] = source((CHROME if (CHROME / name).exists() else FIREFOX) / name)

    # Use the package target for signed and printed receipts. Keep the two
    # builds on one manifest, permission set, worker and set of policy files.
    label = CHROMIUM[browser]
    target = {"browser": label, "policyVersion": f"{browser}-1"}
    files["target.js"] = f"globalThis.BuildTarget = Object.freeze({json.dumps(target)});\n".encode()
    manifest = json.loads(files["manifest.json"])
    manifest["description"] = manifest["description"].replace("Chrome", label)
    files["manifest.json"] = (json.dumps(manifest, indent=2) + "\n").encode()

    rules = subprocess.check_output(["node", str(ROOT / "tools" / "chrome-rules.mjs")])
    if not json.loads(rules):
        raise SystemExit("The Standard rule list is empty")
    files["standard.json"] = rules
    return files


def stage_unpacked(browser, files, work):
    """Replace the unpacked build without merging in unrelated files."""
    new = work / browser
    new.mkdir()
    for name, data in files.items():
        (new / name).write_bytes(data)
    target = OUTPUT / browser
    if target.is_symlink() or (target.exists() and not target.is_dir()):
        raise SystemExit(f"Expected a local build directory: {target}")
    if target.exists():
        previous = work / "previous"
        if any(p.name not in files or p.is_symlink() or not p.is_file() for p in target.iterdir()):
            previous = Path(mkdtemp(dir=OUTPUT, prefix=f".previous-{browser}-")) / browser
            print(f"Preserving the previous build with extra files at {previous}")
        target.rename(previous)
        try:
            new.rename(target)
        except OSError:
            previous.rename(target)
            raise
    else:
        new.rename(target)
    print("Load unpacked:", target)


def package(browser="firefox"):
    if browser in CHROMIUM:
        files = chromium_files(browser)
    else:
        files = {name: source(FIREFOX / name) for name in FIREFOX_FILES}
    files["LICENSE"] = source(ROOT / "LICENSE")
    manifest = json.loads(files["manifest.json"])
    required = {manifest["action"]["default_popup"], *manifest["icons"].values()}
    if browser in CHROMIUM:
        required.add("target.js")
        required.add(manifest["background"]["service_worker"])
        required.update(manifest["action"]["default_icon"].values())
        required.update(r["path"] for r in manifest["declarative_net_request"]["rule_resources"])
    else:
        required.add(manifest["action"]["default_icon"])
        required.update(manifest["background"]["scripts"])
    for script in manifest["content_scripts"]:
        required.update(script["js"])
    missing = required - files.keys()
    if missing:
        raise SystemExit(f"Missing files: {missing}")

    target = OUTPUT / f"transparency-engine-{manifest['version']}-{browser}.zip"
    OUTPUT.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=OUTPUT) as directory:
        work = Path(directory)
        bundle = work / target.name
        with ZipFile(bundle, "w") as archive:
            for name, data in sorted(files.items()):
                info = ZipInfo(name)
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                archive.writestr(info, data, compress_type=ZIP_DEFLATED)
        with ZipFile(bundle) as archive:
            if archive.testzip() or any(archive.read(name) != data for name, data in files.items()):
                raise SystemExit("Package verification failed")
        if browser in CHROMIUM:
            stage_unpacked(browser, files, work)
        bundle.replace(target)
    print(target)
    print("SHA-256", hashlib.sha256(target.read_bytes()).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    targets = parser.add_mutually_exclusive_group()
    for name, label in CHROMIUM.items():
        targets.add_argument("--" + name, dest="browser", action="store_const", const=name,
                             help=f"Build {label} instead of Firefox")
    parser.set_defaults(browser="firefox")
    package(parser.parse_args().browser)
