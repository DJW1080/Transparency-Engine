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

CANDIDATE = "2.0.0"
REFERENCE = "1.0.0"
BACKGROUND = ("investigation.js", "automatic.js")
ADDITIONS = (*BACKGROUND, "action-view.js", "action-view.css")
# Validated 1.0.0 archives from docs/stage-27.md.
REFERENCE_SHA256 = {
    "firefox": "dc65e9481dc1bdfdb7a593ec89637f2a461d3d5cc302830eb7ce57c8e9497b31",
    "chrome": "8a9fd1ac592557d44243407a291a07c6d30d61f180a6b786d93399d7c2891712",
    "edge": "cda8f6a720a2ee98f36337da896d8ad9c8d8f01e92b6bc906cc88e751b09c729",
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
        # Firefox loads the existing history module and the two new modules
        # before background.js. Chromium keeps its existing worker entry point.
        if "scripts" in reference["background"]:
            reference["background"]["scripts"][-1:-1] = ["history.js", *BACKGROUND]
        if json.loads(archive.read("manifest.json")) != reference:
            raise ValueError("Unexpected manifest change beyond the version and Firefox background scripts")
        if sorted(archive.namelist()) != sorted([*prior.namelist(), *ADDITIONS]):
            raise ValueError(f"Unexpected change from the {REFERENCE} inventory")
    return sha256(path.read_bytes()).hexdigest()


def check(browser):
    expected = (package.chromium_files(browser) if browser in package.CHROMIUM else
                {name: package.source(package.FIREFOX / name) for name in package.FIREFOX_FILES})
    expected["LICENSE"] = package.source(ROOT / "LICENSE")
    if len(expected) != (55 if browser == "firefox" else 62):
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
