# Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.
#!/usr/bin/env python3
"""Build local Motion Magnifier downloads. Does not upload or publish anything."""
import argparse, hashlib, json, shutil, subprocess, tarfile, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output", default=str(ROOT.parent / "motion-magnifier-release"))
    a = p.parse_args()
    out = Path(a.output).resolve()
    out.mkdir(parents=True, exist_ok=True)
    if subprocess.check_output(["git", "status", "--porcelain", "--untracked-files=no"], cwd=ROOT, text=True).strip():
        p.error("commit tracked changes before building a release")
    version = json.loads((ROOT / "app" / "package.json").read_text())["version"]
    name = "motion-magnifier-" + version
    npm = shutil.which("npm")
    if not npm:
        p.error("npm is required to build the release")
    subprocess.run([npm, "test"], cwd=ROOT / "app", check=True)
    subprocess.run([npm, "run", "build"], cwd=ROOT / "app", check=True)
    tracked = [f for f in subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).decode().split(chr(0)) if f]

    source_zip = out / (name + "-source.zip")
    with zipfile.ZipFile(source_zip, "w", zipfile.ZIP_DEFLATED) as z:
        for f in tracked:
            z.write(ROOT / f, name + "/" + f)
    source_tar = out / (name + "-source.tar.gz")
    with tarfile.open(source_tar, "w:gz") as t:
        for f in tracked:
            t.add(ROOT / f, arcname=name + "/" + f, recursive=False)

    built = ROOT / "app" / "dist" / "index.html"
    html = out / ("Motion-Magnifier-" + version + ".html")
    shutil.copyfile(built, html)
    browser = out / (name + "-browser.zip")
    with zipfile.ZipFile(browser, "w", zipfile.ZIP_DEFLATED) as z:
        prefix = name + "-browser/"
        z.write(built, prefix + "index.html")
        for f in ("LICENSE", "NOTICE", "COPYRIGHT"):
            z.write(ROOT / f, prefix + f)
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        z.writestr(prefix + "README.md", readme)

    artifacts = sorted([source_zip, source_tar, html, browser])
    (out / "SHA256SUMS").write_text("".join(
        hashlib.sha256(f.read_bytes()).hexdigest() + "  " + f.name + chr(10) for f in artifacts
    ), encoding="ascii")
    print("Built " + str(len(artifacts)) + " artifacts in " + str(out))

if __name__ == "__main__":
    main()
