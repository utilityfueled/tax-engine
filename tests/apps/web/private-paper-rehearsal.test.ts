import { describe, expect, it, vi } from "vitest";
import { canAccessPrivatePaperRehearsal, rehearsalBlankFile } from "../../../apps/web/src/lib/private-paper-rehearsal";

describe("private paper rehearsal", () => {
  it("enables only the designated private distribution and actor", async () => {
    const local = { TAX_ENGINE_PRIVATE_PAPER_REHEARSAL: "1" };
    const request = new Headers({ host: "127.0.0.1:3000" });
    const actor = vi.fn(async () => ({ id: "synthetic-account" }));
    expect(await canAccessPrivatePaperRehearsal({}, request, actor)).toBe(false);
    expect(await canAccessPrivatePaperRehearsal(local, request, actor)).toBe(true);
    expect(await canAccessPrivatePaperRehearsal(local, new Headers({ host: "public.example" }), actor)).toBe(false);
    expect(await canAccessPrivatePaperRehearsal({ ...local, VERCEL_ENV: "production" }, request, actor)).toBe(false);
    const hosted = { ...local, VERCEL_ENV: "preview", TAX_ENGINE_DEPLOYMENT_MODE: "hosted",
      TAX_ENGINE_PRIVATE_PAPER_ACTOR_ID: "synthetic-account" };
    expect(await canAccessPrivatePaperRehearsal({ ...hosted, VERCEL_ENV: "production" }, request, actor)).toBe(false);
    expect(actor).not.toHaveBeenCalled();
    expect(await canAccessPrivatePaperRehearsal(hosted, request, actor)).toBe(true);
    expect(await canAccessPrivatePaperRehearsal(hosted, request, async () => ({ id: "other" }))).toBe(false);
    expect(await canAccessPrivatePaperRehearsal(hosted, request, async () => null)).toBe(false);
    expect(await canAccessPrivatePaperRehearsal(hosted, request, async () => { throw new Error(); })).toBe(false);
  });

  it("serves only the identified annual blanks", () => {
    expect(rehearsalBlankFile("2025", "f1040")).toEqual(["2025", "f1040.pdf"]);
    for (const year of ["2025", "2026"]) expect(rehearsalBlankFile(year, "f1040v")).toEqual([year, "f1040v.pdf"]);
    expect(rehearsalBlankFile("2024", "f1040v")).toBeNull();
    expect(rehearsalBlankFile("2026", "f1040s1")).toEqual(["2026", "f1040s1.pdf"]);
    expect(rehearsalBlankFile("2025", "pa-40")).toEqual(["2025", "pa-40.pdf"]);
    expect(rehearsalBlankFile("2026", "pa-40")).toBeNull();
    expect(rehearsalBlankFile("2024", "f1040")).toBeNull();
    expect(rehearsalBlankFile("2025", "../other")).toBeNull();
  });
});
