/** Private, complete-data paper packet. Spec: spec/federal/ordinary-w2-paper-1040.yaml. */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { z } from "zod";
import { calculateOrdinaryW2Form1040 } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import { TaxpayerSchema, W2Schema } from "@/models/inputs.js";
import { d } from "@/utils/decimal.js";
import { flattenForm } from "./flatten-form.js";
import { removeTrustedTemplateLegacyFormData } from "./trusted-review-template-cleanup.js";

const blanks = {
  2025: "3d31c226df0d189ced80e039d01cf0f8820c1019681a0f0ca6264de277b7e982",
  2026: "b9c7d6f6027374fdd5dc4688bd9c8b1098084fabe719910aa2607c8e897ee2ef",
};
const year = z.union([z.literal(2025), z.literal(2026)]);
const text = z.string().trim().min(1);
const money = z.string().regex(/^\d+(?:\.\d{1,2})?$/u);
const paperFacts = z.object({
  taxYear: year, firstName: text, middleInitial: z.string().trim().max(1).optional(),
  lastName: text, ssn: z.string().regex(/^\d{9}$/u), street: text, apt: z.string().trim().optional(),
  city: text, state: z.string().regex(/^[A-Z]{2}$/u), zip: z.string().regex(/^\d{5}(?:-\d{4})?$/u),
  occupation: text, usMainHomeMoreThanHalfYear: z.boolean(), workAuthorizedAtFiling: z.boolean().optional(),
  digitalAssetAnswer: z.literal(false), presidentialElectionFund: z.boolean(), thirdPartyDesignee: z.literal(false),
  ipPinAssigned: z.literal(false), selfPrepared: z.literal(true),
});
const originalW2Facts = z.object({
  sourceTaxYear: year, sourceReference: text, employeeSsn: z.string().regex(/^\d{9}$/u),
  employerEin: z.string().regex(/^\d{9}$/u), employerName: text, box1Wages: money,
  box2FederalWithholding: money, copyBConfirmed: z.literal(true),
});
const uploadedCopyB = paperFacts.extend({
  originalW2: originalW2Facts.extend({
    copyBDelivery: z.literal("uploaded-original"),
    copyBDocumentId: text, copyBDocumentSha256: z.string().regex(/^[a-f0-9]{64}$/u),
  }),
});
const separateCopyB = paperFacts.extend({
  originalW2: originalW2Facts.extend({
    copyBDelivery: z.literal("separate-paper"),
    copyBDocumentId: z.never().optional(), copyBDocumentSha256: z.never().optional(),
  }),
});
const sourceIdentity = z.object({ taxpayer: TaxpayerSchema, w2: W2Schema });
const workpaperIdentity = z.object({ originalW2: z.object({ sourceReference: text }) });
const normalized = (value: string) => value.normalize("NFKC").trim().replace(/\s+/gu, " ").toUpperCase();
const pg = (number: 1 | 2, field: string) => `topmostSubform[0].Page${number}[0].${field}`;
const annualCells = {
  2025: {
    "11b": "f2_01", "12e": "f2_02", "14": "f2_05", "15": "f2_06", "16": "f2_08", "18": "f2_10",
    "21": "f2_13", "22": "f2_14", "24": "f2_16", "25a": "f2_17", "25d": "f2_20",
    "32": "f2_28", "33": "f2_29", "37": "f2_35",
  },
  2026: {
    "11b": "f2_01", "12e": "f2_02", "14": "f2_06", "15": "f2_07", "16": "f2_09", "18": "f2_11",
    "21": "f2_14", "22": "f2_15", "24a": "f2_17", "24c": "f2_19", "25a": "Line25_ReadOrder[0].f2_20",
    "25d": "f2_23", "32a": "Line31-32_ReadOrder[0].f2_31", "32c": "f2_33", "33": "f2_34", "37": "f2_40",
  },
} as const;
const wageCells = { "1a": "f1_47", "1z": "f1_57", "9": "f1_73", "10": "f1_74", "11a": "f1_75" } as const;

export interface OrdinaryW2PaperFormInput {
  readonly sources: unknown;
  readonly workpaper: unknown;
  readonly paper: unknown;
  readonly template: Uint8Array;
  readonly observedThrough: string;
}

export interface OrdinaryW2PaperPacketInput extends OrdinaryW2PaperFormInput {
  readonly copyB: Uint8Array;
}

function checkPaperForm(input: OrdinaryW2PaperFormInput, paper: z.infer<typeof uploadedCopyB> | z.infer<typeof separateCopyB>) {
  const { taxpayer, w2 } = sourceIdentity.parse(input.sources);
  const workpaper = workpaperIdentity.parse(input.workpaper);
  const name = [paper.firstName, paper.middleInitial].filter(Boolean).join(" ");
  const address = taxpayer.address;
  const original = paper.originalW2;
  if (paper.taxYear !== taxpayer.taxYear || original.sourceTaxYear !== paper.taxYear
      || (paper.taxYear === 2026 && paper.workAuthorizedAtFiling !== true)
      || normalized(name) !== normalized(taxpayer.primary.firstName) || normalized(paper.lastName) !== normalized(taxpayer.primary.lastName)
      || paper.ssn !== taxpayer.primary.ssn.replaceAll("-", "") || original.employeeSsn !== paper.ssn
      || original.employerEin !== w2.employer.ein.replaceAll("-", "") || normalized(original.employerName) !== normalized(w2.employer.name)
      || !d(original.box1Wages).eq(w2.wages) || !d(original.box2FederalWithholding).eq(w2.federalWithheld)
      || original.sourceReference !== workpaper.originalW2.sourceReference
      || (["street", "apt", "city", "state", "zip"] as const).some(k => normalized(paper[k] ?? "") !== normalized(address[k] ?? ""))) {
    throw new Error("Paper return facts must match the taxpayer, dated W-2 original and confirmed workpaper.");
  }
  const template = Uint8Array.from(input.template);
  if (bytesToHex(sha256(template)) !== blanks[paper.taxYear]) throw new Error("Unexpected Form 1040 revision.");
  const result = calculateOrdinaryW2Form1040(input.sources, input.workpaper, input.observedThrough);
  if (result.lines["34"] !== undefined || d(result.lines["37"] ?? "0").gte(1000)) {
    throw new Error("This paper return requires separate refund or estimated-payment instructions.");
  }
  return { paper, name, template, result };
}

async function renderPaperForm({ paper, name, template, result }: ReturnType<typeof checkPaperForm>) {
  const doc = await PDFDocument.load(template);
  removeTrustedTemplateLegacyFormData(doc);
  const form = doc.getForm();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  function write(name: string, value: string) {
    const field = form.getTextField(name);
    const widget = field.acroField.getWidgets()[0];
    if (!widget) throw new Error("Missing official Form 1040 field.");
    const maxLength = field.getMaxLength();
    const { width } = widget.getRectangle();
    if ((maxLength !== undefined && value.length > maxLength) || font.widthOfTextAtSize(value, 7) > width - 3) {
      throw new Error("The complete value will not fit on this Form 1040.");
    }
    field.setText(value);
    field.setFontSize(font.widthOfTextAtSize(value, 9) <= width - 3 ? 9 : 7);
  }
  for (const [id, value] of Object.entries({
    f1_14: name, f1_15: paper.lastName, f1_16: paper.ssn, "Address_ReadOrder[0].f1_20": paper.street,
    "Address_ReadOrder[0].f1_21": paper.apt, "Address_ReadOrder[0].f1_22": paper.city,
    "Address_ReadOrder[0].f1_23": paper.state, "Address_ReadOrder[0].f1_24": paper.zip,
  })) if (value) write(pg(1, id + "[0]"), value);
  write(pg(2, paper.taxYear === 2026 ? "f2_45[0]" : "f2_40[0]"), paper.occupation);
  form.getCheckBox(pg(1, paper.taxYear === 2026 ? "c1_8[0]" : "Checkbox_ReadOrder[0].c1_8[0]")).check();
  form.getCheckBox(pg(1, "c1_10[1]")).check(); // Digital assets: No.
  if (paper.taxYear === 2026) form.getCheckBox(pg(1, "c1_11[0]")).check(); // Taxpayer work authorization: Yes.
  if (paper.usMainHomeMoreThanHalfYear) form.getCheckBox(pg(1, "c1_5[0]")).check();
  if (paper.presidentialElectionFund) form.getCheckBox(pg(1, "c1_6[0]")).check();
  form.getCheckBox(pg(2, paper.taxYear === 2026 ? "c2_16[1]" : "c2_17[1]")).check();
  for (const [page, cells] of [[1, wageCells], [2, annualCells[paper.taxYear]]] as const) {
    for (const [line, field] of Object.entries(cells)) {
      const amount = result.lines[line as keyof typeof result.lines];
      if (amount !== undefined) write(pg(page, field + "[0]"), amount);
    }
  }
  await flattenForm(form, { requireCurrentAppearances: true });
  return { form1040: await doc.save(), lines: result.lines, authority: result.authority };
}

/** Prepare the private specimen for a taxpayer who will attach their own physical Copy B. */
export async function prepareOrdinaryW2PaperSpecimen(input: OrdinaryW2PaperFormInput) {
  const paper = separateCopyB.parse(input.paper);
  const checked = checkPaperForm(input, paper);
  return { ...await renderPaperForm(checked), copyBDelivery: paper.originalW2.copyBDelivery };
}

/** Prepare the private Form 1040 and the verified, unchanged employee Copy B. */
export async function prepareOrdinaryW2PaperPacket(input: OrdinaryW2PaperPacketInput) {
  const paper = uploadedCopyB.parse(input.paper);
  const checked = checkPaperForm(input, paper);
  const employeeCopyB = Uint8Array.from(input.copyB);
  if (bytesToHex(sha256(employeeCopyB)) !== paper.originalW2.copyBDocumentSha256) throw new Error("The confirmed W-2 Copy B has changed.");
  const originalDocument = await PDFDocument.load(employeeCopyB);
  if (originalDocument.getPageCount() !== 1) throw new Error("Choose the single employee Copy B page confirmed for this workpaper.");
  return { ...await renderPaperForm(checked), employeeCopyB };
}
