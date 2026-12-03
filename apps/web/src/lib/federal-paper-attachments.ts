/** In the order printed under "Attachment Sequence No." on the 2025 federal blanks. */
const attachmentOrder = [
  ["schedule1", "Schedule 1", "schedule-1"],
  ["schedule1A", "Schedule 1-A", "schedule-1a"],
  ["schedule2", "Schedule 2", "schedule-2"],
  ["schedule3", "Schedule 3", "schedule-3"],
  ["schedule3A", "Schedule 3-A", "schedule-3a"],
  ["scheduleA", "Schedule A", "schedule-a"],
  ["scheduleB", "Schedule B", "schedule-b"],
  ["scheduleC", "Schedule C", "schedule-c"],
  ["scheduleD", "Schedule D", "schedule-d"],
  ["scheduleSE", "Schedule SE", "schedule-se"],
  ["form2441", "Form 2441", "form-2441"],
  ["scheduleEic", "Schedule EIC", "schedule-eic"],
  ["schedule8812", "Schedule 8812", "schedule-8812"],
  ["form8863", "Form 8863", "form-8863"],
  ["form8889", "Form 8889", "form-8889"],
  ["form8880", "Form 8880", "form-8880"],
  ["form8962", "Form 8962", "form-8962"],
  ["form8995", "Form 8995", "form-8995"],
] as const;

type FormKey = (typeof attachmentOrder)[number][0];

// Retain the existing annual download names and labels for the provisional forms.
const draft2026: Partial<Record<FormKey, { label: string; filename: string }>> = {
  schedule3A: { label: "draft Schedule 3-A", filename: "schedule-3a-draft" },
  scheduleA: { label: "Schedule A", filename: "schedule-a" },
  scheduleD: { label: "draft Schedule D", filename: "schedule-d-draft" },
  form2441: { label: "draft Form 2441", filename: "form-2441-draft" },
  form8995: { label: "draft Form 8995", filename: "form-8995" },
};

export function federalPaperAttachments(packet: Partial<Record<FormKey, Uint8Array>>, year: 2025 | 2026) {
  return attachmentOrder.flatMap(([key, form, filename]) => {
    const bytes = packet[key];
    if (!bytes || (key === "form8962" && year !== 2025) || (key === "schedule3A" && year === 2025)) return [];
    const draft = year === 2026 ? draft2026[key] : undefined;
    return [{ bytes, draft: Boolean(draft), name: `${draft?.filename ?? filename}-${year}.pdf`,
      label: "Download " + (draft?.label ?? form) }];
  });
}
