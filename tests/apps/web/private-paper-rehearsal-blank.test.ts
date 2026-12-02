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

  it("holds the route outside the private rehearsal and rejects unavailable forms", async () => {
    vi.mocked(privatePaperRehearsalEnabled).mockResolvedValue(false);
    expect((await GET(request("year=2026&form=f1040"))).status).toBe(404);
    vi.mocked(privatePaperRehearsalEnabled).mockResolvedValue(true);
    expect((await GET(request("year=2026&form=pa-40"))).status).toBe(404);
  });
});
