import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFDocument, StandardFonts } from "pdf-lib";
import type { OhioIT1040Result } from "@/engine/state/oh-it-1040.js";
import type { calculateOhioOrdinarySeniorRetiree } from "@/engine/state/oh-ordinary-senior-retiree-calculation.js";
import { flattenOhioTemplate, ohio2025BundleHash, ohioIdentified1040Amounts, openOhioPaperTemplate, selectOhioStatus } from "./mappings/2025/oh-ordinary-paper-template.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { appendOhioRetireeMedicalWorksheet, type OhioRetireeMedicalWorksheet } from "./ohio-2025-retiree-medical-worksheet.js";

interface OhioRetireeIdentity {
  firstName: string; middleInitial?: string; lastName: string; ssn: string;
  street: string; apt?: string; city: string; state: string; zip: string; telephone: string;
  districtCode: string; county: string;
}

/** Spec: state/oh-ordinary-senior-retiree-settlement.yaml. */
export async function renderOhioOrdinarySeniorRetireePaper({ template, identity, income, it1040, medicalWorksheet }: {
  template: Uint8Array;
  identity: OhioRetireeIdentity;
  income: ReturnType<typeof calculateOhioOrdinarySeniorRetiree>["lines"];
  it1040: OhioIT1040Result;
  medicalWorksheet?: OhioRetireeMedicalWorksheet;
}) {
  const includeMedicalWorksheet = !income.medicalDeduction.isZero();
  if (includeMedicalWorksheet && !medicalWorksheet) {
    throw new Error("A positive Ohio medical deduction requires its worksheet before this filing copy can be prepared.");
  }
  if (!/^\d{10}$/u.test(identity.telephone)) throw new Error("Enter your ten-digit daytime telephone number.");
  if (bytesToHex(sha256(template)) !== ohio2025BundleHash) throw new Error("Unexpected final 2025 Ohio IT 1040 template revision.");
  const bundle = await openOhioPaperTemplate(Uint8Array.from(template), 13);
  const write = await officialPaperTextWriter(bundle);
  const includeAdjustments = !income.deductions.isZero();
  const includeCredits = !income.nonrefundableCredits.isZero();
  const upper = (value?: string) => value?.trim().toUpperCase() ?? "";
  const values = {
    TP_FN: upper(identity.firstName), TP_MI: upper(identity.middleInitial), TP_LN: upper(identity.lastName),
    TP_SSN: identity.ssn, TP_SSN1: identity.ssn,
    ADDRESS1: upper(identity.street), ADDRESS2: upper(identity.apt), CITY: upper(identity.city), STATE: identity.state, ZIP: identity.zip,
    PHONE_NUM: identity.telephone, SD_NUM: identity.districtCode, COUNTY: upper(identity.county).slice(0, 4), L4_EXEMPT: "1",
    L7a: it1040.line7_taxableNonbusinessIncome.toFixed(0),
    ...ohioIdentified1040Amounts(it1040),
    ...(includeAdjustments ? {
      SchedA_L12: "0", SchedA_L16: income.socialSecurityDeduction.toFixed(0), SchedA_L47: income.deductions.toFixed(0),
    } : {}),
    ...(includeMedicalWorksheet ? { SchedA_L44: income.medicalDeduction.toFixed(0) } : {}),
    ...(includeCredits ? {
      SchedC_L1: income.taxBeforeCredits.toFixed(0), SchedC_L2: income.retirementCredit.toFixed(0),
      SchedC_L4: income.seniorCredit.toFixed(0), SchedC_L9: income.exemptionCredit.toFixed(0),
      SchedC_L10: income.nonrefundableCredits.toFixed(0), SchedC_L11: income.taxAfterCredits.toFixed(0),
      SchedC_L36: "0", SchedC_L37: income.taxAfterCredits.toFixed(0), SchedC_L40: income.nonrefundableCredits.toFixed(0),
    } : {}),
  };
  for (const [name, value] of Object.entries(values)) {
    // The source has reversed bounds, including the primary SSN.
    for (const widget of bundle.getForm().getTextField(name).acroField.getWidgets()) {
      const { x, y, width, height } = widget.getRectangle();
      if (width < 0 || height < 0) widget.setRectangle({
        x: Math.min(x, x + width), y: Math.min(y, y + height), width: Math.abs(width), height: Math.abs(height),
      });
    }
    write(name, value);
  }
  bundle.getForm().updateFieldAppearances(await bundle.embedFont(StandardFonts.Helvetica));
  selectOhioStatus(bundle, "CHK_FILING_STATUS", "1");
  selectOhioStatus(bundle, "CHK_PRIM_RES", "1");
  await flattenOhioTemplate(bundle, true);
  const packet = await PDFDocument.create();
  const pages = [0, 1, ...(includeAdjustments ? [2, 3] : []), ...(includeCredits ? [6, 7] : [])];
  for (const page of await packet.copyPages(bundle, pages)) packet.addPage(page);
  if (includeMedicalWorksheet && medicalWorksheet) {
    await appendOhioRetireeMedicalWorksheet(packet, medicalWorksheet, it1040.line1_federalAgi, income.medicalDeduction);
  }
  packet.setTitle("2025 Ohio IT 1040 and applicable schedules");
  return packet.save();
}
