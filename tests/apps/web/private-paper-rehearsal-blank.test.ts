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

  it("holds the route outside the private rehearsal and rejects unavailable forms", async () => {
    vi.mocked(privatePaperRehearsalEnabled).mockResolvedValue(false);
    expect((await GET(request("year=2026&form=f1040"))).status).toBe(404);
    vi.mocked(privatePaperRehearsalEnabled).mockResolvedValue(true);
    expect((await GET(request("year=2026&form=pa-40"))).status).toBe(404);
  });
});
