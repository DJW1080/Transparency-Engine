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

# Published 0.16.0 archives from docs/stage-16-validation.md.
REFERENCE_SHA256 = {
    "firefox": "4badf49ee713975dd6cd38b5659c20a2bcadc3671237ad6eca4a9b475f9758e0",
    "chrome": "c8e6b85e4e44c788e05800e88575f9c072f809c20f180892617150d630137636",
    "edge": "837cccd608154e305de8c3310da0c739fbd841fa539f54d8c8d0695c4efbd46d",
}


def verify(path, previous, expected):
    with ZipFile(path) as archive, ZipFile(previous) as prior:
        if sorted(archive.namelist()) != sorted(expected):
            raise ValueError("Inventory changed")
        for name, data in expected.items():
            if archive.read(name) != data:
                raise ValueError(f"Asset does not match source: {name}")
        reference = json.loads(prior.read("manifest.json"))
        if reference.get("version") != "0.16.0":
            raise ValueError("Expected a 0.16.0 reference package")
        reference["version"] = "0.17.0"
        if json.loads(archive.read("manifest.json")) != reference:
            raise ValueError("The manifest changed beyond the version bump")
        if sorted(archive.namelist()) != sorted(prior.namelist() + ["trace-review.js", "trace-review-view.js"]):
            raise ValueError("Unexpected change from the 0.16.0 inventory")
    return sha256(path.read_bytes()).hexdigest()


def check(browser):
    expected = (package.chromium_files(browser) if browser in package.CHROMIUM else
                {name: package.source(package.FIREFOX / name) for name in package.FIREFOX_FILES})
    expected["LICENSE"] = package.source(ROOT / "LICENSE")
    if len(expected) != (48 if browser == "firefox" else 55):
        raise AssertionError("Unexpected package size")
    previous = package.OUTPUT / f"transparency-engine-0.16.0-{browser}.zip"
    if sha256(previous.read_bytes()).hexdigest() != REFERENCE_SHA256[browser]:
        raise ValueError("The 0.16.0 reference package checksum changed")
    path = package.OUTPUT / f"transparency-engine-0.17.0-{browser}.zip"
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
