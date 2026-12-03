/** Spec: spec/federal/ordinary-w2-paper-1040.yaml. */
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { printedRows } from "../../pdf/printed-page-text";
import { federalPaperAttachments } from "@/lib/federal-paper-attachments";

it("lists only generated attachments in the sequence printed on the 2025 IRS forms", () => {
  const bytes = Uint8Array.of(1);
  const attachments = { form8995: bytes, scheduleSE: bytes, scheduleC: bytes, schedule2: bytes, schedule1: bytes,
    employeeCopyB: bytes, dividendWorksheet: bytes, form1040: bytes };
  const result = federalPaperAttachments(attachments, 2025);
  expect(result.map(item => item.name)).toEqual([
    "schedule-1-2025.pdf", "schedule-2-2025.pdf", "schedule-c-2025.pdf", "schedule-se-2025.pdf", "form-8995-2025.pdf",
  ]);
  expect(result.every(item => item.bytes === bytes)).toBe(true);
  expect(federalPaperAttachments({}, 2025)).toEqual([]);
  const daycare = federalPaperAttachments({ form2441: bytes, schedule3: bytes, schedule8812: bytes, scheduleEic: bytes }, 2025);
  expect(daycare.map(item => item.label)).toEqual(["Download Schedule 3", "Download Form 2441", "Download Schedule EIC", "Download Schedule 8812"]);
  const drafts = federalPaperAttachments({scheduleA: bytes, scheduleD: bytes, form2441: bytes, form8995: bytes, schedule3A: bytes}, 2026);
  expect(drafts.every(item => item.draft)).toBe(true);
  expect(drafts.map(item => item.name)).toEqual(["schedule-3a-draft-2026.pdf", "schedule-a-2026.pdf", "schedule-d-draft-2026.pdf", "form-2441-draft-2026.pdf", "form-8995-2026.pdf"]);
});

it("checks the assembly sequence against each supported official 2025 blank", async () => {
  const blanks = { form8995: "f8995", form8880: "f8880", form8889: "f8889", schedule8812: "f1040s8",
    scheduleEic: "f1040sei", form2441: "f2441", scheduleSE: "f1040sse", scheduleD: "f1040sd",
    scheduleC: "f1040sc", scheduleB: "f1040sb", scheduleA: "f1040sa", schedule3: "f1040s3",
    schedule2: "f1040s2", schedule1A: "f1040s1a", schedule1: "f1040s1" };
  const packets = await Promise.all(Object.entries(blanks).map(async ([key, form]) =>
    [key, await readFile(`forms/blank/2025/${form}.pdf`)] as const));
  const order = [];
  for (const attachment of federalPaperAttachments(Object.fromEntries(packets), 2025)) {
    const [page] = await printedRows(attachment.bytes, [1]);
    const label = page.find(item => item.str.includes("Sequence No."));
    if (!label) throw new Error("Missing IRS sequence label on " + attachment.name);
    const number = page.find(item => /^\d+[A-Z]?$/.test(item.str) && item.transform[4] > label.transform[4]
      && Math.abs(item.transform[5] - label.transform[5]) < 2);
    order.push(number?.str);
  }
  expect(order).toEqual(["01", "1A", "02", "03", "07", "08", "09", "12", "17", "21", "43", "47", "52", "54", "55"]);
});
