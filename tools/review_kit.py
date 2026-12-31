"""Assemble the offline review and the three validated builds into a portable ZIP."""
from argparse import ArgumentParser
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

import review

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output"
VERSION = json.loads((ROOT / "extension/manifest.json").read_text("utf-8"))["version"]


def build(check=False):
    subprocess.run([sys.executable, "-B", "tests/candidate.py"], cwd=ROOT, check=True)
    with TemporaryDirectory() as temp:
        demo = review.build(Path(temp) if check else OUT)
        if check and (OUT / demo.name).read_bytes() != demo.read_bytes():
            raise ValueError("Published review page differs from the rebuilt demo")
        files = {"Open review.html": demo.read_bytes(), "Read me.txt": (ROOT / "docs/review-kit.txt").read_bytes()}
    for browser in ("firefox", "chrome", "edge"):
        data = (OUT / f"transparency-engine-{VERSION}-{browser}.zip").read_bytes()
        with ZipFile(BytesIO(data)) as package:
            if package.testzip() or json.loads(package.read("manifest.json"))["version"] != VERSION:
                raise ValueError(browser)
            if browser == "firefox":
                files[f"Firefox/transparency-engine-{VERSION}-firefox.zip"] = data
                continue
            for name in package.namelist():
                if "/" in name or "\\" in name or name in (".", ".."):
                    raise ValueError("Unexpected archive path")
                files[f"{browser.title()}/{name}"] = package.read(name)
    files["SHA256SUMS.txt"] = "".join(f"{sha256(data).hexdigest()}  {name}\n"
        for name, data in sorted(files.items())).encode()
    target = OUT / f"Transparency-Engine-{VERSION}-Review-Kit.zip"
    if not check:
        with ZipFile(target, "w") as bundle:
            for name, data in sorted(files.items()):
                entry = ZipInfo(name)
                entry.external_attr = 0o100644 << 16
                bundle.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(target) as reopened:
        if sorted(reopened.namelist()) != sorted(files) or any(reopened.read(k) != v for k, v in files.items()):
            raise ValueError("Review kit differs from its sources")
    print(target, sha256(target.read_bytes()).hexdigest())


if __name__ == "__main__":
    parser = ArgumentParser()
    parser.add_argument("--check", action="store_true", help="Compare the committed kit and demo without replacing them")
    build(check=parser.parse_args().check)
