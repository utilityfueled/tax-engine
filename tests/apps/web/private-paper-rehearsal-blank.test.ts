import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { GET } from "../../../apps/web/src/app/api/workspace/paper-rehearsal-blank/route";
import { privatePaperRehearsalEnabled } from "../../../apps/web/src/lib/private-paper-rehearsal-access";

vi.mock("../../../apps/web/src/lib/private-paper-rehearsal-access", () => ({ privatePaperRehearsalEnabled: vi.fn() }));

const request = (query: string) => new Request("http://localhost/api/workspace/paper-rehearsal-blank?" + query);

describe("private paper blank delivery", () => {
  it("returns the exact final blank and keeps the response private", async () => {
    vi.mocked(privatePaperRehearsalEnabled).mockResolvedValue(true);
    const response = await GET(request("year=2025&form=f1040"));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(createHash("sha256").update(new Uint8Array(await response.arrayBuffer())).digest("hex"))
      .toBe("3d31c226df0d189ced80e039d01cf0f8820c1019681a0f0ca6264de277b7e982");
  });

  it.each([
    [2025, "f2441", "6c3c2d19163fa4c4de829abf9a89b43f08b4f4f3cb169740fc7da43e914269ce"],
    [2026, "f2441-draft", "67eca7567ce5ff06e72d40a07db487f406da33139e664c0c0d9c67a4e31e9385"],
    [2025, "f1040v", "2426bb330ac54b765b32fbc3eceb878544aa333a3a823e1170aa8261a40fd251"],
    [2026, "f1040v", "7533914c5674c1486e4c60dba1e852d65669aece7b840c3644761bac64e64335"],
    [2025, "f1040s3", "008cfd3fe3ebd0860452069b90fd0a3d53dda6dd8a5d870278370aa899a63f82"],
    [2025, "f8880", "ba2b28770bc82d318ab0b884e56a572771030ce1a3ec80d85bafd2eea3a2778e"],
    [2026, "f1040s3", "86c6d0c15c80a287c61cbc01fa9c15690aaa4bec6f4d5a918eef2c3b1703f92c"],
    [2026, "f8880", "a85be44f0743eb3c4df9cb7523b452553275fc6725e6cf9ad28b63c7354a4802"],
  ])("delivers the private annual %s %s blank", async (year, form, digest) => {
    const query = `year=${year}&form=${form}`;
    vi.mocked(privatePaperRehearsalEnabled).mockResolvedValue(false);
    expect((await GET(request(query))).status).toBe(404);
    vi.mocked(privatePaperRehearsalEnabled).mockResolvedValue(true);
    const response = await GET(request(query));
    expect(response.status).toBe(200);
    expect(createHash("sha256").update(new Uint8Array(await response.arrayBuffer())).digest("hex")).toBe(digest);
  });

  it("delivers the final Ohio bundle only in the private 2025 rehearsal", async () => {
    const query = "year=2025&form=oh-it1040-bundle";
    vi.mocked(privatePaperRehearsalEnabled).mockResolvedValue(false);
    expect((await GET(request(query))).status).toBe(404);
    vi.mocked(privatePaperRehearsalEnabled).mockResolvedValue(true);
    expect((await GET(request("year=2026&form=oh-it1040-bundle"))).status).toBe(404);
    const response = await GET(request(query));
    expect(response.status).toBe(200);
    expect(createHash("sha256").update(new Uint8Array(await response.arrayBuffer())).digest("hex"))
      .toBe("4e6432e23df3bf181a8e9d7ee5d5bb7e2e96a6a21dd65fa39c625fb8a7e2f57c");
  });

  it("delivers the final Ohio medical worksheet only in the private 2025 rehearsal", async () => {
    const query = "year=2025&form=oh-unreimbursed-medical-worksheet";
    vi.mocked(privatePaperRehearsalEnabled).mockResolvedValue(false);
    expect((await GET(request(query))).status).toBe(404);
    vi.mocked(privatePaperRehearsalEnabled).mockResolvedValue(true);
    expect((await GET(request(query.replace("2025", "2026")))).status).toBe(404);
    const response = await GET(request(query));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(createHash("sha256").update(new Uint8Array(await response.arrayBuffer())).digest("hex"))
      .toBe("f4eae063eb7bee6ce3d6d145d03570f96a14da939c83cb1f7bbe38844a1e5095");
  });

  it("holds the route outside the private rehearsal and rejects unavailable forms", async () => {
    vi.mocked(privatePaperRehearsalEnabled).mockResolvedValue(false);
    expect((await GET(request("year=2026&form=f1040"))).status).toBe(404);
    vi.mocked(privatePaperRehearsalEnabled).mockResolvedValue(true);
    expect((await GET(request("year=2026&form=pa-40"))).status).toBe(404);
  });
});
