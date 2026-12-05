import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Fallback for base architectures that still use the older DSA-6613-1 input.
// These artifacts were verified against Debian's signed trixie-security index.
const zlib = {
  ppc64el: { snapshot: "9bb7bc7fd22cb73ca85eb7163277e97a6218d4ae", bytes: 87340, sha256: "b78324aed52229bf4b984553f68bf710b2faa41da43250355d072d2ab2f2d11c" },
  s390x: { snapshot: "a1b69065c75effb594bdd7b972e0241b16e3a70d", bytes: 86816, sha256: "b1ba54fa14d8bd9ecb4ef322ca4bc5abb67a68ce5914712bacd401b122d959e5" },
};
// Debian trixie-security InRelease, 2026-12-01 19:40:01 UTC, SHA-256
// e678ffeaf57ed012f96c44b226d11dbe4c10f94a3b72a3a0604e8e1d9fa3d76e.
// Each archive matched both its signed Packages.xz entry and its snapshot.
const zstd = {
  amd64: { snapshot: "438e6410ee403c5787b8d4f737a4e8bbe607f287", bytes: 304140, sha256: "23a6f8a774d5dceda5f759b4ecdcdd652dfbefbf8271912e6a7ab0ee3250dc75" },
  arm64: { snapshot: "e8dca6e0049c514e0a85ed6bbf6c1f7ef87ec5cd", bytes: 266336, sha256: "ab5ad90f986b315bfa12be50f438aa3453e32da3b29540844d2d847800d2ce08" },
  ppc64el: { snapshot: "ab41e4c5c4d4d7a09fd63d25ff33ef0feff9c4e6", bytes: 318284, sha256: "bff52a18585d4c058931aa38ac15f3fefff5950ce3dac851c0b2363473ea5f8d" },
  s390x: { snapshot: "b158d6949f207058fa75810429c38b3d252100f3", bytes: 324608, sha256: "f30e485432664ede848d91386d9c2402cd549eb9538a795c4456454cb3fcc482" },
};
const passwd = {
  amd64: { snapshot: "e1709d2092267bca31d0b71949ffef734aeacfdf", bytes: 1228272, sha256: "e7f364ab275542ba9cfdf0c6bec9276fbac3ef6fe27d3a65674bd29ba3d32096" },
  arm64: { snapshot: "688be26ab6f18f5210be0ed9a1a621d43cd0b047", bytes: 1206524, sha256: "49acfe766c3dea4f760e330ff9f1142c052ba2198442a35ad7d22ecf65508f6f" },
  ppc64el: { snapshot: "0507e3bc77be1efa84763c104f1a9be5fa886398", bytes: 1233296, sha256: "f94b4555303a36557adde0d5cfd724e98be892d68ff71889f355910ef8467daa" },
  s390x: { snapshot: "442cb87313de49ae8bbbce2650b54a111ae654b6", bytes: 1209420, sha256: "4cbba318ad706378b392b4cf139da61c27f037e4f989d89042b41f52bb65d1e7" },
};
const loginDefs = { snapshot: "0f1ee1102d234e10e51a47312328f83214f66c7b", bytes: 186196, sha256: "5573474d7bdfab60b27abdb6cbd5c5d4bf898e86d17fd8956eed6a4ebf1a4246" };

// DSA-6682-1 archives verified against the signed trixie-security indexes.
const openSslLibraries = {
  amd64: { snapshot: "fa5bd984000b45d427c04253b3c028aed24fb1dd", bytes: 2472404, sha256: "0637cf06d62cb22ef7b285b2e9b43a2ad6c27efcd6cc477e4b17115ded573031" },
  arm64: { snapshot: "4862f730fdc245eacb70aee01d24e0ab3525a176", bytes: 2781672, sha256: "4b4eaf64e5c5eccbbd561f30620f4e37e66b32de0cde5f90c7c44f5c2a42fc56" },
  ppc64el: { snapshot: "85e051c4357c918345cc3f1172ed5f2684f256d7", bytes: 2532144, sha256: "538936b72728b30e2ee112441c231eb4871028727f5addd79f918f5e7f580a9d" },
  s390x: { snapshot: "f2f807b32b4675ac3173bfe94b852507185da32d", bytes: 2056672, sha256: "ab3a974ae2b2b3a23210533a01951e11b5a63d3967365be2aafa2334d30fb20a" },
};

const openSslProviders = {
  amd64: { snapshot: "d96d967966ba0cffff5ddb36182e8c4c8ccbc140", bytes: 325656, sha256: "15c713d20c7a6793d71cd1fc701410d4dd263ca4dd993361387dce1d48bb0bda" },
  arm64: { snapshot: "67592dbe87ab2423073de427332eafdc90b49cb3", bytes: 323256, sha256: "2ed2256deb20080a662c1e503c2b6000f21b11d9930c59dc93ce9b379fc76e2f" },
  ppc64el: { snapshot: "47bdb5b27c4ae621778ad283cbca21707d7599b9", bytes: 326148, sha256: "1f6cd77d606a42e6caab5efa10cb56904c9efee333adc51db3c248e9763105be" },
  s390x: { snapshot: "82b2a23709fe1c30c42f754c4c1955a22cbff37f", bytes: 323404, sha256: "f28f987e224d01c6ad11b1e3e6e7eae8387836fccfb732ee327a32e207e0556c" },
};

export function reviewedPackages(architecture) {
  if (!Object.hasOwn(zstd, architecture)) throw new Error("Unsupported Debian package architecture.");
  const fixedZlib = "1:1.3.dfsg+really1.3.1-1+deb13u1";
  const fixedShadow = "1:4.17.4-2+deb13u1";
  const baseOpenSsl = architecture === "amd64" || architecture === "arm64" ? "3.5.9-1~deb13u1" : "3.5.7-1~deb13u3";
  const fixedOpenSsl = "3.5.10-1~deb13u1";
  return [
    { name: "zlib1g", from: Object.hasOwn(zlib, architecture) ? "1:1.3.dfsg+really1.3.1-1+b1" : fixedZlib, to: fixedZlib, pin: zlib[architecture] },
    { name: "libzstd1", from: "1.5.7+dfsg-1", to: "1.5.7+dfsg-1+deb13u1", pin: zstd[architecture] },
    { name: "login.defs", from: "1:4.17.4-2", to: fixedShadow, pin: loginDefs },
    { name: "passwd", from: "1:4.17.4-2", to: fixedShadow, pin: passwd[architecture] },
    { name: "libssl3t64", from: baseOpenSsl, to: fixedOpenSsl, pin: openSslLibraries[architecture] },
    { name: "openssl-provider-legacy", from: baseOpenSsl, to: fixedOpenSsl, pin: openSslProviders[architecture] },
  ];
}

function requireInstalled(name, version) {
  const installed = execFileSync("dpkg-query", ["-W", "-f=${Version}\t${Status}", name], { encoding: "utf8" });
  if (installed !== `${version}\tinstall ok installed`) throw new Error(`Unexpected ${name} version or status.`);
}

async function download(pin) {
  const response = await fetch(`https://snapshot.debian.org/file/${pin.snapshot}`, {
    redirect: "error",
    signal: globalThis.AbortSignal.timeout(30_000),
  });
  if (!response.ok || !response.body) throw new Error("Debian package download failed.");
  const contents = Buffer.alloc(pin.bytes);
  let received = 0;
  for await (const chunk of response.body) {
    if (received + chunk.byteLength > pin.bytes) throw new Error("Debian package exceeded its expected size.");
    contents.set(chunk, received);
    received += chunk.byteLength;
  }
  if (received !== pin.bytes || createHash("sha256").update(contents).digest("hex") !== pin.sha256) {
    throw new Error("Debian package integrity mismatch.");
  }
  return contents;
}

if (import.meta.main) {
  const architecture = execFileSync("dpkg", ["--print-architecture"], { encoding: "utf8" }).trim();
  const packages = reviewedPackages(architecture);
  for (const { name, from } of packages) requireInstalled(name, from);
  const directory = mkdtempSync("/tmp/debian-updates-");
  try {
    const archives = [];
    for (const { name, pin } of packages) {
      if (!pin) continue;
      const archive = join(directory, name + ".deb");
      writeFileSync(archive, await download(pin), { flag: "wx", mode: 0o600 });
      archives.push(archive);
    }
    execFileSync("dpkg", ["--install", ...archives], { stdio: "inherit" });
    for (const { name, to } of packages) requireInstalled(name, to);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
