"""Stage a local build context from immutable, SHA-256-verified Debian package files."""
import argparse
import csv
import hashlib
from pathlib import Path
from shutil import copyfile
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("context", type=Path)
parser.add_argument("--arch", choices=["amd64", "arm64"], required=True)
parser.add_argument("--cache", type=Path, help="Read previously fetched <architecture>/<name>.deb files offline")
args = parser.parse_args()
source = Path(__file__).resolve().parent
args.context.mkdir(parents=True, exist_ok=True)
packages = args.context / "packages" / args.arch
packages.mkdir(parents=True, exist_ok=True)
for filename in ("Dockerfile", "install.sh", "packages.tsv"):
    copyfile(source / filename, args.context / filename)
with (source / "packages.tsv").open() as manifest:
    for arch, name, original, fixed, package_arch, digest, snapshot in csv.reader(manifest, delimiter="\t"):
        if arch != args.arch:
            continue
        filename = name + ".deb"
        with ((args.cache / arch / filename).open("rb") if args.cache else
              urlopen("https://snapshot.debian.org/file/" + snapshot, timeout=30)) as package:
            data = package.read(2 * 1024 * 1024 + 1)
        if len(data) > 2 * 1024 * 1024 or hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(f"Invalid checksum or size for {arch}/{filename}")
        with NamedTemporaryFile(dir=packages, delete=False) as output:
            output.write(data)
        Path(output.name).replace(packages / filename)
