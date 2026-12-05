import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
// spec/federal/node26-runtime-source-contract.yaml; source-only controls.
const read = (name: string) => readFileSync(resolve(process.cwd(), name), "utf8");
const base = "node:26.13.1-trixie-slim@sha256:615a27817f7b9508f0de73eb1cc8fc8894ab122bee56c1a7a568b72cd1032067";
const integrity = "sha512-9ieo6XE0Ov5J39D2PQKCNCAd+oMdXLWIcz4eX42ya/FpiaMhYatcG02zsf28NzFgYGtbieAC323RmoWt+R/FqA==";
const fixedZlib = "1:1.3.dfsg+really1.3.1-1+deb13u1";
const fixedGlibc = "2.41-12+deb13u5";
describe("Node 26 runtime source contract", () => {
  it("declares Node 26 at both deployable package roots without changing retained pins", () => {
    const root = JSON.parse(read("package.json"));
    const web = JSON.parse(read("apps/web/package.json"));
    expect(root.engines.node).toBe(">=26.13.1 <27");
    expect(web.engines.node).toBe(">=26.13.1 <27");
    expect(root.packageManager).toBe("pnpm@10.34.8");
    expect(root.devDependencies.typescript).toBe("5.9.3");
    expect(web.devDependencies.typescript).toBe("5.9.3");
    expect(root.dependencies["decimal.js"]).toBe("10.6.0");
    expect(root.dependencies["pdf-lib"]).toBe("1.17.1");
    expect(root.devDependencies["@types/node"]).toBe("24.19.2");
    expect(web.devDependencies["@types/node"]).toBe("24.19.2");
  });
  it("pins local and inherited CI Node versions consistently", () => {
    expect(read(".node-version").trim()).toBe("26.13.1");
    expect(read(".nvmrc").trim()).toBe("26.13.1");
    expect(read(".github/workflows/ci.yml").match(/node-version-file: \.node-version/g)).toHaveLength(5);
    expect(read(".github/workflows/unit-tests.yml").match(/node-version-file: \.node-version/g)).toHaveLength(1);
    expect(read(".github/workflows/web.yml").match(/node-version-file: \.node-version/g)).toHaveLength(3);
  });
  it("binds both image stages and CI preload to the reviewed multiarch index", () => {
    const docker = read("Dockerfile");
    expect(docker).toContain(`FROM ${base} AS base`);
    expect(docker).toContain(`FROM ${base} AS runner`);
    expect(read(".github/workflows/web.yml")).toContain(`docker pull ${base}`);
  });
  it("verifies the pinned pnpm archive before installing without lifecycle scripts", () => {
    const docker = read("Dockerfile");
    expect(docker).not.toContain("RUN corepack enable");
    expect(docker).toContain("npm pack --ignore-scripts --pack-destination /tmp pnpm@10.34.8");
    expect(docker).toContain(integrity);
    expect(docker).toContain('createHash("sha512")');
    expect(docker).toContain('digest("base64")');
    expect(docker).toContain("npm install --global --ignore-scripts --no-audit --no-fund /tmp/pnpm-10.34.8.tgz");
    expect(docker.indexOf('createHash("sha512")')).toBeLessThan(docker.indexOf("npm install --global"));
  });
  it("requires the platform-specific Debian package versions and pins", () => {
    const docker = read("Dockerfile");
    expect(docker.match(/^FROM node:\S+ AS (?:base|runner)$/gmu)).toEqual([
      `FROM ${base} AS base`, `FROM ${base} AS runner`,
    ]);
    const install = "node /tmp/install-debian-updates.mjs";
    expect(docker.match(/source=scripts\/install-debian-updates\.mjs,target=\/tmp\/install-debian-updates\.mjs,readonly/g)).toHaveLength(2);
    const [buildStage, runnerStage] = docker.split(`FROM ${base} AS runner`);
    expect(buildStage.indexOf(install)).toBeGreaterThan(buildStage.indexOf(`FROM ${base} AS base`));
    expect(buildStage.indexOf(install)).toBeLessThan(buildStage.indexOf("npm pack"));
    expect(runnerStage.indexOf(install)).toBeGreaterThanOrEqual(0);
    expect(runnerStage.indexOf(install)).toBeLessThan(runnerStage.indexOf("dpkg --purge apt libapt-pkg7.0"));

    const helper = read("scripts/install-debian-updates.mjs");
    expect(helper).toContain(fixedZlib);
    expect(helper).toContain('if (!pin) continue;');
    expect(helper).toContain('for (const { name, from } of packages) requireInstalled(name, from)');
    expect(helper).toContain('for (const { name, to } of packages) requireInstalled(name, to)');
    for (const [architecture, snapshot, size, hash] of [
      ["ppc64el", "9bb7bc7fd22cb73ca85eb7163277e97a6218d4ae", 87340, "b78324aed52229bf4b984553f68bf710b2faa41da43250355d072d2ab2f2d11c"],
      ["s390x", "a1b69065c75effb594bdd7b972e0241b16e3a70d", 86816, "b1ba54fa14d8bd9ecb4ef322ca4bc5abb67a68ce5914712bacd401b122d959e5"],
    ] as const) {
      expect(helper).toContain(`${architecture}: { snapshot: "${snapshot}", bytes: ${size}, sha256: "${hash}" }`);
    }
    expect(helper).toContain('https://snapshot.debian.org/file/');
    expect(helper).toContain('redirect: "error"');
    expect(helper).toContain("AbortSignal.timeout(");
    expect(helper).toContain('createHash("sha256")');
    expect(helper).toContain('execFileSync("dpkg", ["--install", ...archives]');

    const smoke = read("scripts/smoke-container.mjs");
    expect(smoke).toContain(`const expectedGlibcVersion = hasUpstreamFixes ? "${fixedGlibc}" : "2.41-12+deb13u4"`);
    expect(smoke).toContain(`const fixedZlibVersion = "${fixedZlib}"`);
    expect(smoke).toContain('["libc-bin", expectedGlibcVersion]');
    expect(smoke).toContain('["libc6", expectedGlibcVersion]');
    expect(smoke).toContain('["zlib1g", hasUpstreamFixes ? fixedZlibVersion : "1:1.3.dfsg+really1.3.1-1+b1"]');
    expect(smoke).toContain('assert.deepEqual(matchingRows.map(row => row.slice(1)), [[version, "installed"]]');
    expect(smoke).toContain('if (!hasUpstreamFixes) upgrades.set("zlib1g", fixedZlibVersion)');
    expect(smoke).toContain("assert.equal(updatedPackages.length, upgrades.size)");
  });
  it("pins the December security packages for every runner architecture", async () => {
    const { reviewedPackages } = await import("../../scripts/install-debian-updates.mjs");
    const expectedByArch = {
      amd64: ["23a6f8a774d5dceda5f759b4ecdcdd652dfbefbf8271912e6a7ab0ee3250dc75", "e7f364ab275542ba9cfdf0c6bec9276fbac3ef6fe27d3a65674bd29ba3d32096"],
      arm64: ["ab5ad90f986b315bfa12be50f438aa3453e32da3b29540844d2d847800d2ce08", "49acfe766c3dea4f760e330ff9f1142c052ba2198442a35ad7d22ecf65508f6f"],
      ppc64el: ["bff52a18585d4c058931aa38ac15f3fefff5950ce3dac851c0b2363473ea5f8d", "f94b4555303a36557adde0d5cfd724e98be892d68ff71889f355910ef8467daa"],
      s390x: ["f30e485432664ede848d91386d9c2402cd549eb9538a795c4456454cb3fcc482", "4cbba318ad706378b392b4cf139da61c27f037e4f989d89042b41f52bb65d1e7"],
    };
    const openSslDigestsByArch = {
      amd64: ["0637cf06d62cb22ef7b285b2e9b43a2ad6c27efcd6cc477e4b17115ded573031", "15c713d20c7a6793d71cd1fc701410d4dd263ca4dd993361387dce1d48bb0bda"],
      arm64: ["4b4eaf64e5c5eccbbd561f30620f4e37e66b32de0cde5f90c7c44f5c2a42fc56", "2ed2256deb20080a662c1e503c2b6000f21b11d9930c59dc93ce9b379fc76e2f"],
      ppc64el: ["538936b72728b30e2ee112441c231eb4871028727f5addd79f918f5e7f580a9d", "1f6cd77d606a42e6caab5efa10cb56904c9efee333adc51db3c248e9763105be"],
      s390x: ["ab3a974ae2b2b3a23210533a01951e11b5a63d3967365be2aafa2334d30fb20a", "f28f987e224d01c6ad11b1e3e6e7eae8387836fccfb732ee327a32e207e0556c"],
    };
    for (const [arch, [zstdDigest, passwdDigest]] of Object.entries(expectedByArch)) {
      const updates = reviewedPackages(arch);
      const [openSslDigest, providerDigest] = openSslDigestsByArch[arch as keyof typeof openSslDigestsByArch];
      const baseOpenSsl = arch === "amd64" || arch === "arm64" ? "3.5.9-1~deb13u1" : "3.5.7-1~deb13u3";
      expect(updates.map(row => [row.name, row.to, row.pin?.sha256])).toEqual([
        ["zlib1g", fixedZlib, { ppc64el: "b78324aed52229bf4b984553f68bf710b2faa41da43250355d072d2ab2f2d11c", s390x: "b1ba54fa14d8bd9ecb4ef322ca4bc5abb67a68ce5914712bacd401b122d959e5" }[arch as "s390x" | "ppc64el"]],
        ["libzstd1", "1.5.7+dfsg-1+deb13u1", zstdDigest],
        ["login.defs", "1:4.17.4-2+deb13u1", "5573474d7bdfab60b27abdb6cbd5c5d4bf898e86d17fd8956eed6a4ebf1a4246"],
        ["passwd", "1:4.17.4-2+deb13u1", passwdDigest],
        ["libssl3t64", "3.5.10-1~deb13u1", openSslDigest],
        ["openssl-provider-legacy", "3.5.10-1~deb13u1", providerDigest],
      ]);
      expect(updates.slice(-2).map(update => update.from)).toEqual([baseOpenSsl, baseOpenSsl]);
    }
    expect(() => reviewedPackages("unknown")).toThrow(/architecture/);
  });
  it("retains source guards for actual runtime identity and Linux dependency proof", () => {
    const smoke = read("scripts/smoke-container.mjs");
    expect(smoke).toContain('assert.equal(processEvidence.node, "v26.13.1")');
    expect(smoke).toContain('assert.equal(processEvidence.undici, "8.12.4")');
    expect(smoke).toContain('"libatomic1"');
    expect(smoke).toContain(`assert.equal(runnerBaseReference, "${base}"`);
    expect(smoke).toContain('const targets = new Set(["apt", "libapt-pkg7.0", "mount"])');
    expect(smoke).toContain("beforePackages.filter");
    expect(smoke).toContain('const expectedPackages = beforePackages.filter(([name]) => !targets.has(name.split(":")[0]))');
    expect(smoke).toContain("assert.deepEqual(afterPackages, expectedPackages");
    expect(smoke).toContain('assert.equal(processEvidence.uid, 1001)');
    expect(smoke).toContain('assert.equal(processEvidence.packageTools, false)');
  });
  it("removes the unused mount executables without weakening package proof", () => {
    const docker = read("Dockerfile");
    const [builder, runner] = docker.split(`FROM ${base} AS runner`);
    expect(builder).not.toMatch(/dpkg --purge/u);
    expect(runner).toContain("dpkg --purge apt libapt-pkg7.0 mount");
    expect(runner).not.toMatch(/dpkg[^\n]*--force/u);

    const smoke = read("scripts/smoke-container.mjs");
    expect(smoke).toContain(`baseline.Id, "--no-act", "--purge", ...targets`);
    expect(smoke).toContain(`mountBinaries: ['mount', 'umount']`);
    expect(smoke).toContain("assert.deepEqual(processEvidence.mountBinaries, []");
    expect(smoke).toContain("assert.deepEqual(afterPackages, expectedPackages");
  });
  it("excludes only infocmp while retaining terminal metadata and tools", () => {
    const [builder, runner] = read("Dockerfile").split(`FROM ${base} AS runner`);
    const exclusion = "path-exclude=/usr/bin/infocmp";
    expect(builder).not.toContain(exclusion);
    expect(builder).not.toContain("rm -f /usr/bin/infocmp");
    expect(runner.match(/path-exclude=[^'\s]+/g)).toEqual([exclusion]);
    expect(runner).toContain("/etc/dpkg/dpkg.cfg.d/99tax-engine-infocmp");
    expect(runner).toContain("rm -f /usr/bin/infocmp");
    expect(runner).toContain("test ! -e /usr/bin/infocmp && test ! -L /usr/bin/infocmp");
    expect(runner.indexOf("rm -f /usr/bin/infocmp")).toBeLessThan(runner.indexOf("USER appuser"));
    expect(runner).not.toMatch(/dpkg[^\n]*(?:purge|remove)[^\n]*(?:ncurses|libtinfo)/u);

    const smoke = read("scripts/smoke-container.mjs");
    expect(smoke).toContain("fs.lstatSync('/usr/bin/infocmp', { throwIfNoEntry: false })");
    expect(smoke).toContain(`"${exclusion}\\n"`);
    expect(smoke).toContain("['ncurses-bin', 'ncurses-base', 'libtinfo6'].every");
    expect(smoke).toContain("execFileSync('/usr/bin/tput', ['-T', 'xterm', 'colors']");
    expect(smoke).toContain("assert.equal(processEvidence.infocmpPresent, false");
    expect(smoke).toContain("assert.equal(processEvidence.terminalPackagesInstalled, true");
    expect(smoke).toContain('assert.equal(processEvidence.xtermColors, "8"');
    expect(smoke).toContain("assert.deepEqual(afterPackages, expectedPackages");
  });
  it("preserves the reviewed dependency lock exactly", () => {
    expect(createHash("sha256").update(read("pnpm-lock.yaml")).digest("hex")).toBe("2e27adc6ff60b1e134aab91ef38536a904ac42140fc2234db65155d02564f415");
  });
  it("updates active operational prerequisites without rewriting historical receipts", () => {
    expect(read("README.md")).toContain("Node.js 26.13.1");
    expect(read("docs/self-hosting.md")).toContain("Node 26.13.1");
    expect(read("docs/hosted-metadata-migration.md")).toContain("Node 26");
    expect(read("docs/upgrade-2026-runtime-package-minimization-work.md")).toContain("fixed Node 24.22.1 base");
  });
});
