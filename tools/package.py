"""Build a deterministic, unsigned Firefox test ZIP using only the standard library."""
import hashlib
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "extension"


def package():
    manifest = json.loads((SOURCE / "manifest.json").read_text("utf-8"))
    files = sorted(p for p in SOURCE.iterdir() if p.suffix in {".html", ".js", ".css", ".svg", ".json"})
    required = {"manifest.json", manifest["action"]["default_popup"], manifest["action"]["default_icon"]}
    required.update(manifest["background"]["scripts"])
    for script in manifest["content_scripts"]:
        required.update(script["js"])
    missing = required - {p.name for p in files}
    if missing:
        raise SystemExit(f"Missing files: {missing}")
    target = ROOT / "output" / f"transparency-engine-{manifest['version']}-firefox.zip"
    target.parent.mkdir(exist_ok=True)
    with ZipFile(target, "w") as archive:
        for path in files:
            if path.is_symlink() or path.name.startswith("."):
                raise SystemExit(f"Unexpected file: {path.name}")
            info = ZipInfo(path.name)
            info.external_attr = 0o100644 << 16
            archive.writestr(info, path.read_bytes(), compress_type=ZIP_DEFLATED)
    with ZipFile(target) as archive:
        if archive.testzip() or any(archive.read(p.name) != p.read_bytes() for p in files):
            raise SystemExit("Package verification failed")
    print(target)
    print("SHA-256", hashlib.sha256(target.read_bytes()).hexdigest())


if __name__ == "__main__":
    package()
