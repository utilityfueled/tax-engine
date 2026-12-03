import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PDFDocument, PDFName, PDFNumber, StandardFonts } from "pdf-lib";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { getRulePack } from "@/models/rule-pack-metadata.js";
import { calculateFederalTax } from "@/engine/federal.js";
import { QUALIFIED_FILING_SCENARIOS } from "./filing-registry.js";
import { REVIEW_PDF_NOTICE } from "./export-policy.js";
import { flattenForm } from "./pdf-utils.js";

export interface FilingReturnDownload {
  readonly purpose: "filing";
  readonly taxYear: number;
  readonly scenarioId: string;
  readonly ruleVersion: string;
  readonly formRevisions: readonly { id: string; revision: string; sha256: string }[];
  readonly contents: Uint8Array;
  readonly originalDocuments: readonly { id: string; sha256: string; contents: Uint8Array }[];
}

/** Complete-data filing lane, separate from redacted review PDFs and backups.
 * All gates precede output. The public registry is currently empty; this cannot
 * enable filing until independently reviewed release entries are committed.
 * templatesRoot is a trusted operator/library path, never a request parameter.
 */
export async function buildFilingReturn(
  rawInput: unknown,
  scenarioId: string,
  templatesRoot: string,
  suppliedOriginals: Readonly<Record<string, Uint8Array>> = {},
): Promise<FilingReturnDownload> {
  if (!Object.hasOwn(QUALIFIED_FILING_SCENARIOS, scenarioId)) {
    throw new Error("Filing exports are unavailable for this scenario until independent qualification and release approval are complete.");
  }
  const scenario = QUALIFIED_FILING_SCENARIOS[scenarioId];
  const publisher = scenario.publisher;
  if (!publisher || !/^[A-Za-z]{3}$/.test(publisher.sourceCode) || !publisher.assignmentReference?.trim()) {
    throw new Error("The federal paper publisher requires its assigned IRS source code and assignment record.");
  }
  const input = TaxYearInputSchema.parse(rawInput);
  const year = input.taxpayer.taxYear;
  const rule = getRulePack(year);
  if (scenario.id !== scenarioId || scenario.taxYear !== year || rule.taxYear !== year || rule.ruleVersion !== scenario.ruleVersion
    || !rule.filingQualified || rule.calculationStatus === "incomplete" || rule.reviewStatus === "independent-review-pending"
    || !scenario.independentTaxReview.trim()
    || !scenario.independentSecurityReview.trim() || !scenario.releaseApproval.trim()) {
    throw new Error("Filing qualification does not match the current year, rules or required approvals.");
  }
  // The scenario checks original fact presence before using any parsed defaults.
  scenario.validateCompleteInput({ original: rawInput, parsed: input });
  const result = calculateFederalTax(input);
  if (result.taxYear !== year) throw new Error("Filing calculation and input years must match.");
  if (!result.scheduleB?.partThreeComplete) {
    throw new Error("Filing exports require the applicable Schedule B Part III answers.");
  }
  const requiredOriginals = scenario.selectOriginalDocuments?.(input, result);
  if (!Array.isArray(requiredOriginals)) throw new Error("Filing qualification requires an explicit original document list.");
  const originalIds = new Set(requiredOriginals.map(({ id }) => id));
  if (originalIds.size !== requiredOriginals.length || Reflect.ownKeys(suppliedOriginals).length !== originalIds.size) {
    throw new Error("Provide exactly the required original documents for this return.");
  }
  const originals = requiredOriginals.map(({ id, verify }) => {
    const property = Object.getOwnPropertyDescriptor(suppliedOriginals, id);
    const supplied: unknown = property?.enumerable ? property.value : undefined;
    if (!/^[a-z0-9][a-z0-9-]*$/.test(id) || !(supplied instanceof Uint8Array) || supplied.length === 0) {
      throw new Error("A required original document is missing or invalid.");
    }
    const contents = Uint8Array.from(supplied);
    return { id, contents, sha256: createHash("sha256").update(contents).digest("hex"), verify };
  });
  for (const original of originals) {
    await original.verify(original.contents.slice());
  }
  const ids = scenario.selectForms(input, result);
  if (ids.length === 0 || new Set(ids).size !== ids.length) {
    throw new Error("Filing packet requires a complete, unique attachment list.");
  }
  const selected = ids.map(id => {
    if (!Object.hasOwn(scenario.forms, id)) throw new Error("A required filing form is not qualified.");
    const form = scenario.forms[id];
    if (form.id !== id || form.taxYear !== year || !/^[a-z0-9][a-z0-9._-]*\.pdf$/i.test(form.filename)
      || !/^[a-f0-9]{64}$/.test(form.sha256) || !form.finalRevision.trim()
      || !form.independentMappingReview.trim() || !form.paperAcceptanceBasis?.trim() || !/^https:\/\//.test(form.officialSource)
      || !Number.isFinite(form.sourceCodePosition?.x) || !Number.isFinite(form.sourceCodePosition?.y)
      || !Number.isFinite(form.sourceCodePosition?.footerRight) || !Number.isFinite(form.sourceCodePosition?.footerTop)) {
      throw new Error("A required final form revision or mapping review is invalid.");
    }
    return form;
  });
  // Verify every exact template revision before invoking any renderer.
  const templates: Uint8Array[] = [];
  for (const form of selected) {
    const bytes = await readFile(join(templatesRoot, String(year), form.filename));
    if (createHash("sha256").update(bytes).digest("hex") !== form.sha256) {
      throw new Error("A filing template changed and must be independently requalified.");
    }
    templates.push(bytes);
  }
  const packet = await PDFDocument.create();
  for (const [index, form] of selected.entries()) {
    const doc = await form.render(input, result, templates[index]);
    if (doc.getSubject() === REVIEW_PDF_NOTICE || doc.getPageCount() === 0) {
      throw new Error("A review or empty document cannot be included in a filing export.");
    }
    await flattenForm(doc.getForm(), { requireCurrentAppearances: true });
    const firstPage = doc.getPage(0);
    const crop = firstPage.getCropBox();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const size = 8;
    const { x, y, footerRight, footerTop } = form.sourceCodePosition;
    const userUnit = firstPage.node.lookupMaybe(PDFName.of("UserUnit"), PDFNumber)?.asNumber() ?? 1;
    const ascent = font.heightAtSize(size, { descender: false });
    const descent = font.heightAtSize(size) - ascent;
    // Rev. Proc. 2026-31 §2.5.14 reserves the left and bottom half-inch for printing.
    if (firstPage.getRotation().angle !== 0 || userUnit !== 1 || x <= crop.x + 36 || y - descent <= crop.y + 36
      || footerRight > crop.x + crop.width / 2 || footerTop > crop.y + crop.height / 2
      || x + font.widthOfTextAtSize(publisher.sourceCode, size) > footerRight || y + ascent > footerTop) {
      throw new Error("The reviewed software source code position is outside the lower left of the first page.");
    }
    firstPage.drawText(publisher.sourceCode, { x, y, size, font });
    for (const page of await packet.copyPages(doc, doc.getPageIndices())) packet.addPage(page);
  }
  packet.setTitle(`Tax return ${year}`);
  packet.setSubject(`Filing export: ${scenario.id}; rules ${scenario.ruleVersion}`);
  return {
    purpose: "filing", taxYear: year, scenarioId, ruleVersion: rule.ruleVersion,
    formRevisions: selected.map(form => ({ id: form.id, revision: form.finalRevision, sha256: form.sha256 })),
    contents: await packet.save(),
    originalDocuments: originals.map(({ id, sha256, contents }) => ({ id, sha256, contents })),
  };
}
