"""Ensure each public candidate matches its source and the previous permission envelope."""
from hashlib import sha256
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import package

CANDIDATE = "0.21.0"
REFERENCE = "0.20.0"
# Published 0.20.0 archives from docs/stage-20-validation.md.
REFERENCE_SHA256 = {
    "firefox": "d9c0bd18b117bd609d9d86c1aa85a7e1b082dd4b4b9d488e656e5ef12bc91331",
    "chrome": "49707e73493f9f9261616176086d93eabac11b122fb4f42575f4c964cb9d5e2f",
    "edge": "69cd7142ad81ebfea063afb08522a2bb0dde4cb884b678683a81e5303118c16e",
}


def verify(path, previous, expected):
    with ZipFile(path) as archive, ZipFile(previous) as prior:
        if sorted(archive.namelist()) != sorted(expected):
            raise ValueError("Inventory changed")
        for name, data in expected.items():
            if archive.read(name) != data:
                raise ValueError(f"Asset does not match source: {name}")
        reference = json.loads(prior.read("manifest.json"))
        if reference.get("version") != REFERENCE:
            raise ValueError(f"Expected a {REFERENCE} reference package")
        reference["version"] = CANDIDATE
        if json.loads(archive.read("manifest.json")) != reference:
            raise ValueError("The manifest changed beyond the version bump")
        if sorted(archive.namelist()) != sorted(prior.namelist()):
            raise ValueError(f"Unexpected change from the {REFERENCE} inventory")
    return sha256(path.read_bytes()).hexdigest()


def check(browser):
    expected = (package.chromium_files(browser) if browser in package.CHROMIUM else
                {name: package.source(package.FIREFOX / name) for name in package.FIREFOX_FILES})
    expected["LICENSE"] = package.source(ROOT / "LICENSE")
    if len(expected) != (48 if browser == "firefox" else 55):
        raise AssertionError("Unexpected package size")
    previous = package.OUTPUT / f"transparency-engine-{REFERENCE}-{browser}.zip"
    if sha256(previous.read_bytes()).hexdigest() != REFERENCE_SHA256[browser]:
        raise ValueError(f"The {REFERENCE} reference package checksum changed")
    path = package.OUTPUT / f"transparency-engine-{CANDIDATE}-{browser}.zip"
    try:
        verify(previous, previous, expected)
    except ValueError:
        pass
    else:
        raise AssertionError("Accepted the previous release")
    with TemporaryDirectory() as tmp:
        candidate = Path(tmp) / path.name
        for failure in ("missing", "incomplete", "altered", "extra"):
            if failure != "missing":
                with ZipFile(candidate, "w") as sample:
                    for name, data in expected.items():
                        if failure == "incomplete" and name == "trace-review.js":
                            continue
                        sample.writestr(name, b"changed" if failure == "altered" and name == "trace.js" else data)
                    if failure == "extra":
                        sample.writestr("observer.js", b"unexpected")
            try:
                verify(candidate, previous, expected)
            except (FileNotFoundError, ValueError):
                continue
            raise AssertionError(f"Accepted a {failure} candidate")
    digest = verify(path, previous, expected)
    print(browser, len(expected), "files. Inventory, assets, privileges and rejection checks passed.", digest)
    return digest


if __name__ == "__main__":
    for target in ("firefox", "chrome", "edge"):
        check(target)
