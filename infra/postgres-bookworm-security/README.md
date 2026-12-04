# PostgreSQL 16.16 Bookworm security update candidate

This optional image adds seven Debian Bookworm security packages to the PostgreSQL image pinned in Compose. The server remains PostgreSQL 16.16. Use an empty local directory for the build context.

```sh
context=$(mktemp -d)
python3 infra/postgres-bookworm-security/prepare.py "$context" --arch arm64
podman build --platform linux/arm64 --network none --tag localhost/postgres-bookworm-security:arm64 "$context"
```

Use `amd64` and `linux/amd64` for the x86-64 image. The preparer reads immutable Debian Snapshot files and checks every SHA-256 against [packages.tsv](packages.tsv). With `--cache DIR` it reads the same files from `DIR/ARCH/PACKAGE.deb`. The installer checks each installed starting version, package identity, architecture and SHA-256, then runs the local apt transaction. It verifies all seven resulting versions, checks that every other installed package retains its version and status, and runs `dpkg --audit`.

The fixed packages are libpam0g, libpam-modules, libpam-modules-bin and libpam-runtime `1.5.2-6+deb12u3`, zlib1g `1:1.2.13.dfsg-1+deb12u1`, and libzstd1 and zstd `1.5.4+dfsg2-5+deb12u1`. The pinned PostgreSQL base is the official manifest list `sha256:a49f7438ba03589f9b1ca062f2da82e899b48ea1dc50d2449fa09a70be83ebca`. [Debian PAM](https://security-tracker.debian.org/tracker/source-package/pam) · [Debian zlib](https://security-tracker.debian.org/tracker/CVE-2026-85091) · [Debian Zstandard](https://security-tracker.debian.org/tracker/CVE-2026-124851)

The binary hashes were verified against the December 1, 2026 Bookworm security InRelease signed by the Debian Bookworm security archive key (`05AB90340C0C5E797F44A8C8254CF3B5AEC0A8F0`). InRelease SHA-256 was `d62058b9d23619fe7fa16d0129b854d04df114f5104a19258f90eb5699acbc92`. Its SHA-256 entries for the compressed AMD64 and ARM64 package lists were `ebfb6b40a67249e8276d86467711a73a3ca5c3e9dca6049abb84568fd71fa828` and `119d387cb200c2937dcfbadd7a890b366f3fc8a1ca48169235fcb33b63d10382`. Each Snapshot object matched the archive package bytes. [Debian security archive](https://deb.debian.org/debian-security/dists/bookworm-security/InRelease) · [Advisory inventory](../../docs/upgrade-2026-runtime-advisories-20261202.md)

## December 2 verification

The native ARM64 and emulated Linux AMD64 candidates each started PostgreSQL 16.16 and passed the repository's 11-table migration and recovery check with two synthetic workspaces. The test encrypted two custom-format pg_dump archives with AES-256-GCM and authenticated three restores into freshly recreated schemas. It checked tenant rows, legacy schema upgrades, exact decimal values, revision renewal and idempotency. The isolated database service published no ports. Both candidate root filesystems inherited every pinned base layer and added one update layer. [Image and recovery receipts](qualification.json)

Each candidate's actual archive scan dropped from 615 to 603 package/advisory pairs, removing five High, five Medium and two Low findings, with zero new findings. Nine Critical and 142 High matches remain per architecture.

The native AMD64 rehearsal ran the stock image, signed package candidate and stock rollback against the same disposable PostgreSQL 16.16 data volume. It verified writes during the candidate and rollback stages, preserved roles and collations, and completed three normal stops and cleanup. The release still needs final-image scans and migration and recovery checks on both architectures, along with accountable dispositions for outstanding findings. The default Compose and CI images retain the existing pin. [Native same-volume rollback report](https://github.com/utilityfueled/tax-engine/actions/runs/47252177005/job/144770423877)
