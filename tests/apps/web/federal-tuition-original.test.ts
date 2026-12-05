// @vitest-environment node
// Spec: spec/federal/ordinary-joint-student-aotc.yaml
import { createHash } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { inspectTuitionOriginal2026, verifyTuitionOriginal2026, type TuitionOriginalFacts2026 } from "@/lib/federal-tuition-original";
import { getCachedWorkspaceDocumentFile } from "@/lib/workspace-document-file-cache";
import { create2026TuitionCopyB as statement } from "../../fixtures/tuition-copy-b-2026";

vi.mock("@/lib/workspace-document-file-cache", () => ({ getCachedWorkspaceDocumentFile: vi.fn() }));
afterEach(() => vi.mocked(getCachedWorkspaceDocumentFile).mockReset());

const expected: TuitionOriginalFacts2026 = {
  institutionName: "Example State College", institutionEin: "12-3456789",
  studentName: "Jordan Example", studentTin: "111-22-3333",
  box1: "4200.49", box5: "200.49", box7: false, box8: true,
};

it("binds the actual school and student to the exact visible 2026 tuition boxes", async () => {
  await expect(inspectTuitionOriginal2026(await statement(), expected)).resolves.toBeUndefined();
  await expect(inspectTuitionOriginal2026(await statement({ studentTin: expected.studentTin, box5: "", box7: true }),
    { ...expected, box5: "0", box7: true })).resolves.toBeUndefined();
  const bytes = await statement({ studentTin: expected.studentTin });
  for (const mismatch of [
    { institutionName: "Different State College" }, { institutionEin: "12-3456780" },
    { studentName: "Another Example" }, { studentTin: "221-22-3333" },
    { box1: "4200.48" }, { box5: "200.50" }, { box7: true }, { box8: false },
  ]) await expect(inspectTuitionOriginal2026(bytes, { ...expected, ...mismatch })).rejects.toThrow(/original 2026 Form 1098-T/i);
});

it("matches either exact validated student name while still checking the TIN", async () => {
  const facts = { ...expected, studentName: "Jordan A Example", alternateStudentName: "Jordan Example" };
  await expect(inspectTuitionOriginal2026(await statement(), facts)).resolves.toBeUndefined();
  await expect(inspectTuitionOriginal2026(await statement({ studentName: "Jordan A Example" }), facts)).resolves.toBeUndefined();
  await expect(inspectTuitionOriginal2026(await statement({ studentName: "Jordan B Example" }), facts)).rejects.toThrow(/original 2026 Form 1098-T/i);
  await expect(inspectTuitionOriginal2026(await statement({ studentTin: "xxx-xx-4444" }), facts)).rejects.toThrow(/original 2026 Form 1098-T/i);
});

it("holds conflicting, obscured or unsupported statements", async () => {
  for (const changes of [
    { year: "25" }, { studentTin: "" }, { studentTin: "xxx-xx-4444" }, { country: "CA" },
    { box4: "0.01" }, { box5: "" }, { box6: "1.00" }, { box10: "0.02" },
    { graduate: true }, { corrected: true }, { missingCheckbox: true }, { box8: false, unclearCheckbox: true },
    { obscured: true }, { ambiguous: true }, { extraPage: true },
  ]) await expect(inspectTuitionOriginal2026(await statement(changes), expected)).rejects.toThrow(/original 2026 Form 1098-T/i);
});

it("returns only local custody proof and holds a missing or changed original", async () => {
  const cache = vi.mocked(getCachedWorkspaceDocumentFile);
  const bytes = await statement();
  const documentId = "tuition-original";
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  cache.mockResolvedValue(new File([bytes], "fictional-1098-T.pdf"));
  await expect(verifyTuitionOriginal2026("return-1", documentId, expected)).resolves.toEqual({ documentId, sha256 });
  expect(cache).toHaveBeenCalledWith("return-1", documentId);
  await expect(verifyTuitionOriginal2026("return-1", documentId, expected, sha256)).resolves.toEqual({ documentId, sha256 });
  await expect(verifyTuitionOriginal2026("return-1", documentId, { ...expected, box1: "4205" }, sha256)).rejects.toThrow();
  cache.mockResolvedValue(new File([await statement({ box5: "200" })], "fictional-1098-T.pdf"));
  await expect(verifyTuitionOriginal2026("return-1", documentId, expected, sha256)).rejects.toThrow(/changed/);
  cache.mockResolvedValue(null);
  await expect(verifyTuitionOriginal2026("return-1", documentId, expected)).rejects.toThrow(/restore/i);
});
