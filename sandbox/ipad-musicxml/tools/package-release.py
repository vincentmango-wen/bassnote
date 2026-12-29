"""Pack reviewed, static-only dist bytes. No network, uploads, or overwrite."""
import hashlib
import json
from pathlib import Path
import stat
import sys
from zipfile import ZIP_STORED, ZipFile, ZipInfo

ALLOWLIST = {
    "app.js": "text/javascript",
    "assets/alphaTab-LICENSE.txt": "text/plain",
    "assets/alphaTab.min.js": "text/javascript",
    "assets/font/Bravura-OFL.txt": "text/plain",
    "assets/font/Bravura.otf": "font/otf",
    "assets/font/Bravura.woff": "font/woff",
    "assets/font/Bravura.woff2": "font/woff2",
    "assets/night-road-01-four.musicxml": "application/xml",
    "assets/night-road-01.musicxml": "application/xml",
    "i18n.js": "text/javascript",
    "index.html": "text/html",
    "musicxml.js": "text/javascript",
    "shell.js": "text/javascript",
    "storage.js": "text/javascript",
    "style.css": "text/css",
    "sw.js": "text/javascript",
    "sync.js": "text/javascript",
}
P2_PATHS = {
    "auth/callback.html": "text/html",
    "cloud-api.js": "text/javascript", "cloud-auth.js": "text/javascript",
    "cloud-config.js": "text/javascript", "cloud-library.js": "text/javascript",
    "cloud-store.js": "text/javascript", "library.css": "text/css",
    "library.html": "text/html",
}
P2_ALLOWLIST = {**ALLOWLIST, **P2_PATHS}
ALLOWED_DIRS = {"assets", "assets/font", "auth"}
def sha(data):
    return hashlib.sha256(data).hexdigest()


def package(dist, out):
    if dist.is_symlink() or not dist.is_dir():
        raise ValueError("Expected regular dist directory")
    if out.exists() or out.is_symlink():
        raise ValueError("Output already exists")
    files = {}
    for path in dist.rglob("*"):
        rel = path.relative_to(dist).as_posix()
        if path.is_symlink():
            raise ValueError(f"Symlink forbidden: {rel}")
        if path.is_dir() and rel in ALLOWED_DIRS:
            continue
        if rel not in P2_ALLOWLIST or not stat.S_ISREG(path.stat().st_mode):
            raise ValueError(f"Unapproved path: {rel}")
        files[rel] = path.read_bytes()
    if set(files) == set(ALLOWLIST):
        allowlist = ALLOWLIST
        if (dist / "auth").exists():
            raise ValueError("Unexpected auth directory")
    elif set(files) == set(P2_ALLOWLIST):
        allowlist = P2_ALLOWLIST
        if files["cloud-config.js"] != b"export const cloudConfig=null;\n":
            raise ValueError("Only the P2-1 disabled public config is approved for offline packaging")
    else:
        raise ValueError("Incomplete allowlisted dist")
    # Build-generated SW manifest uses sorted entries, excludes only itself,
    # sw.js and license texts from ASSETS, and versions all pre-shell files.
    hashes = {p: sha(files[p]) for p in sorted(files) if p != "shell.js"}
    version = sha(json.dumps(hashes, separators=(",", ":")).encode())[:24]
    shell_assets = {p: h for p, h in hashes.items() if p != "sw.js" and p != "auth/callback.html" and not p.endswith(".txt")}
    shell = files["shell.js"].decode("utf-8")
    expected = f'export const VERSION="{version}";\nexport const ASSETS={json.dumps(shell_assets, separators=(",", ":"))};\n'
    if shell != expected:
        raise ValueError("Build shell manifest does not match candidate bytes")
    # A fixed timestamp, mode, order and no compressor-dependent representation.
    # The only archive entries are the actual allowlisted deployment paths.
    out.mkdir(parents=False, exist_ok=False)
    zi_path = out / "bassnote-dist.zip"
    with ZipFile(zi_path, "x", compression=ZIP_STORED) as archive:
        for p in sorted(files):
            entry = ZipInfo(p, date_time=(1980, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = (stat.S_IFREG | 0o644) << 16
            archive.writestr(entry, files[p])
    with ZipFile(zi_path) as archive:
        if archive.namelist() != sorted(files) or archive.testzip() is not None:
            raise ValueError("ZIP verification failed")
        for p in sorted(files):
            if archive.read(p) != files[p]:
                raise ValueError("ZIP byte mismatch")
    manifest = {
        "version": version,
        "zipSha256": sha(zi_path.read_bytes()),
        "files": [{"path": p, "bytes": len(files[p]), "sha256": sha(files[p]), "mime": allowlist[p]}
                  for p in sorted(files)],
    }
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2)+"\n", encoding="utf-8")
    print(manifest["zipSha256"])


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("Usage: python3 tools/package-release.py DIST NEW_OUTPUT_DIR")
    try:
        package(Path(sys.argv[1]), Path(sys.argv[2]))
    except (OSError, ValueError) as exc:
        sys.exit(str(exc))
