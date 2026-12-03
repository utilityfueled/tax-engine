import { describe, expect, it } from "vitest";
import { officialSampleDocumentFixtures } from "@tax-engine/contracts";
import registry from "../sample-documents/registry.json";

describe("sample tax document registry", () => {
  it("uses official IRS sources for all seeded fixtures", () => {
    for (const entry of registry) {
      expect(entry.sourcePage).toMatch(/^https:\/\/www\.irs\.gov\//);
      expect(entry.downloadUrl).toMatch(/^https:\/\/www\.irs\.gov\//);
    }
  });

  // Spec: spec/federal/workspace-guided-year.yaml#marketplace-sample-year.
  it("pins the 2025 Marketplace sample and aliases to the explicit prior year", () => {
    const id = "irs-1095-a-2025";
    const sample = registry.find((entry) => entry.id === id);
    const fixture = officialSampleDocumentFixtures.find((entry) => entry.id === id);

    expect(sample?.downloadUrl).toBe("https://www.irs.gov/pub/irs-prior/f1095a--2025.pdf");
    expect(fixture?.aliases).toEqual([id, "f1095a--2025"]);
  });

  // Spec: spec/federal/workspace-guided-year.yaml#social-security-publication-sample-year.
  it("pins the Social Security reference to the 2025 Publication 915 archive", () => {
    const id = "irs-ssa-1099-2025";
    const sample = registry.find((entry) => entry.id === id);
    const fixture = officialSampleDocumentFixtures.find((entry) => entry.id === id);

    expect(sample?.downloadUrl).toBe("https://www.irs.gov/pub/irs-prior/p915--2025.pdf");
    expect(fixture?.aliases).toContain("p915--2025");
    expect(fixture?.aliases).not.toContain("p915");
  });

  it("pins the historical government payment form to the March 2024 edition", () => {
    const id = "irs-1099-g-2025";
    const sample = registry.find(entry => entry.id === id);
    expect(sample).toMatchObject({ downloadUrl: "https://www.irs.gov/pub/irs-prior/f1099g--2024.pdf",
      sha256: "fe46acb40d53442cca67fba55f79aa7683ab8d351e109096c3d6000f60e6226f" });
    expect(officialSampleDocumentFixtures.find(entry => entry.id === id)?.aliases).toEqual([id, "f1099g--2024"]);
  });

  it("contains unique ids and supported document kinds", () => {
    const ids = new Set<string>();
    const supportedKinds = new Set([
      "w2",
      "1099-int",
      "1099-g",
      "1099-oid",
      "1099-div",
      "1099-b",
      "1095-a",
      "1098-e",
      "1099-r",
      "ssa-1099",
      "1099-sa",
      "1099-nec",
      "training-scenario"
    ]);

    for (const entry of registry) {
      expect(ids.has(entry.id)).toBe(false);
      ids.add(entry.id);
      expect(supportedKinds.has(entry.kind)).toBe(true);
    }
  });

  it("stays aligned with the shared fixture catalog used by the web upload classifier", () => {
    const fixtureById = new Map(officialSampleDocumentFixtures.map((fixture) => [fixture.id, fixture]));

    expect(fixtureById.size).toBe(registry.length);

    for (const entry of registry) {
      const fixture = fixtureById.get(entry.id);
      const downloadBasename = new URL(entry.downloadUrl).pathname.split("/").pop()?.replace(/\.pdf$/i, "");

      expect(fixture).toBeDefined();
      expect(fixture?.kind).toBe(entry.kind);
      expect(fixture?.title).toBe(entry.title);
      expect(fixture?.taxYearHint).toBe(entry.taxYearHint);
      expect(fixture?.aliases).toContain(entry.id);
      // The IRS current fw2.pdf URL changes years; its basename cannot establish a tax year.
      if (entry.kind === "training-scenario") {
        expect(fixture?.aliases).not.toContain(downloadBasename);
      } else if (entry.id === "irs-w2-2026") {
        expect(downloadBasename).toBe("fw2--2026");
        expect(fixture?.aliases).not.toContain("fw2");
        expect(fixture?.aliases).toContain("fw2--2026");
      } else {
        expect(fixture?.aliases).toContain(downloadBasename);
      }
    }
  });
});
