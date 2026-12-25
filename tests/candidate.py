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

CANDIDATE = "0.20.0"
REFERENCE = "0.19.0"
# Published 0.19.0 archives from docs/stage-19-validation.md.
REFERENCE_SHA256 = {
    "firefox": "f630771be6886c532efc262be934e9cc12a750d1e0fca9199c89de1fad3dee5f",
    "chrome": "7258cfc315c63360292ffc2a13b33491d8d3bc14cc1d9e9009347c8b6470f671",
    "edge": "6bcecc43b5318173cdc7c917b0e86a1c2351cffaf87341053fb3ab3dc9b28ecc",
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
