# December 2 runtime advisory inventory

Each row of the [package ledger](upgrade-2026-runtime-advisories-20261202.tsv) is one installed package/advisory pair present on **each** of Linux AMD64 and ARM64. All four shipped-image inventories used Grype’s December 2 06:27 UTC database. Every Debian match was reconciled to the release-specific vendor record. All 814 rows still lack documented release-owner acceptance, an expiry and independent disposition. The prior November 7 review deadline expired. [Debian tracker](https://security-tracker.debian.org/tracker/data/json) · [prior disposition record](upgrade-2026-image-advisories-20261113-arm64.json)

| Image examined | Package/advisory matches per platform | Advisory IDs | Critical / High | Debian package matches with fixes |
| --- | ---: | ---: | ---: | ---: |
| Application, ARM64 at 147ba9ef5 and emulated Linux AMD64 at 979a9b254 | 199 | 89 | 0 / 70 | 0 |
| Default PostgreSQL 16.16 Bookworm at immutable index a49f7438 | 615 | 254 | 9 / 147 | 12 |
| Unshipped official November 24 PostgreSQL rebuild at cd0e9518 | 614 | 253 | 9 / 147 | 12 |

The current Node tag points to the same AMD64 and ARM64 children used by the pinned base. The application findings all concern Debian packages. The frozen full and production npm audits at 08b6349e reported zero advisories in 550 and 457 dependency records, respectively. A final release build still needs its own two-platform receipts. [Official Node tag](https://hub.docker.com/v2/repositories/library/node/tags/26.13.1-trixie-slim)

## PostgreSQL fixes available on both platforms

| Installed binary packages | Installed → signed Bookworm security version | Affected matches per architecture |
| --- | --- | --- |
| libpam-modules, libpam-modules-bin, libpam-runtime, libpam0g | 1.5.2-6+deb12u2 → 1.5.2-6+deb12u3 | 4 High, 4 Medium. [PAM](https://security-tracker.debian.org/tracker/source-package/pam) |
| zlib1g | 1:1.2.13.dfsg-1 → 1:1.2.13.dfsg-1+deb12u1 | 1 High, 1 Medium. [zlib](https://security-tracker.debian.org/tracker/CVE-2026-85091) |
| libzstd1, zstd | 1.5.4+dfsg2-5 → 1.5.4+dfsg2-5+deb12u1 | 2 Low. [Zstandard](https://security-tracker.debian.org/tracker/CVE-2026-124851) |

Debian’s December 1 signed security indexes list all seven binaries for both architectures. Qualify the signed packages on a coordinated database build, then run the existing startup, backup/restore and application checks and rescan the actual images. Default Compose, two CI services and current database qualification scripts bind the existing image digest. [Signed Debian archive](https://deb.debian.org/debian-security/dists/bookworm-security/InRelease)

Six Critical package rows concern glibc 2.36-9+deb12u14 (libc6, libc-bin, libc-l10n and locales), libxml2 2.9.14+dfsg-1.3~deb12u6 and libsqlite3-0 3.40.1-2+deb12u2. All three remain open in Debian Bookworm. The other three Critical rows are Go standard-library module matches in gosu, built with Go 1.24.6. They identify GO-2026-4337, GO-2026-6612 and GO-2026-6604. The scanner had module metadata only. Target-platform qualification and accountable review remain open. [glibc](https://security-tracker.debian.org/tracker/CVE-2026-5450) · [libxml2](https://security-tracker.debian.org/tracker/CVE-2026-6653) · [SQLite](https://security-tracker.debian.org/tracker/CVE-2025-7458) · [Go database](https://pkg.go.dev/vuln/)

The newer official PostgreSQL build keeps server version 16.16. It changes libpq5 from 18.7 to 19.0, the two PostgreSQL common packages from 294 to 297 and gosu from 1.19 to 1.20. Its moby/sys/user update from 0.1.0 to 0.4.1 removes one Medium match, GHSA-mjcv-p78q-w5fw. All 614 remaining package/advisory rows equal the corresponding shipped rows. This comparison used digest-verified registry layers and static inventories. Runtime compatibility for the newer image remains unverified. [Official PostgreSQL tag](https://hub.docker.com/v2/repositories/library/postgres/tags/16.16-bookworm)

Local receipts, six scanner/SBOM hash pairs, the signed package records and the Debian tracker snapshot are in `.local/upgrade-evidence/dec02-release-advisory-inventory/`. The ledger SHA-256 is `9f1bf46482341d8d1f50894e818681469a0f9de520880ddb8a4fc55bc59a3dd9`.
