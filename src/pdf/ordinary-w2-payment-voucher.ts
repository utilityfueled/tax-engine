/** Spec: spec/federal/form-1040-v.yaml. */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFDocument } from "pdf-lib";
import { confirmedVoucherPaymentAmount } from "@/engine/forms/form-1040-v.js";
import { FORM_1040_V_2026_CANDIDATE } from "./mappings/2026/form-1040-v-candidate.js";
import { flattenForm } from "./flatten-form.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { removeTrustedTemplateLegacyFormData } from "./trusted-review-template-cleanup.js";

export interface SingleWageVoucherIdentity {
  taxYear: 2025 | 2026;
  ssn: string;
  firstName: string;
  middleInitial?: string;
  lastName: string;
  street: string;
  apt?: string;
  city: string;
  state: string;
  zip: string;
}
export interface PaperInstrument {
  method: "check" | "money-order";
  amount: string;
}

export type WageVoucherIdentity = SingleWageVoucherIdentity & {
  spouse?: Pick<SingleWageVoucherIdentity, "firstName" | "middleInitial" | "lastName" | "ssn">;
};

/** Use the identity, filer order and line 37 from the prepared paper Form 1040. */
export async function renderWagePaymentVoucher(template: Uint8Array, identity: WageVoucherIdentity,
  amountOwed: string, instrument: PaperInstrument) {
  const year = identity.taxYear;
  const amount = confirmedVoucherPaymentAmount({ taxYear: year, returnForm: "1040", returnAmountOwed: amountOwed,
    annualReturnConfirmed: true, payment: { ...instrument, singleInstrumentConfirmed: true } }, year);
  const expected = year === 2025 ? "2426bb330ac54b765b32fbc3eceb878544aa333a3a823e1170aa8261a40fd251" : FORM_1040_V_2026_CANDIDATE.sha256;
  if (bytesToHex(sha256(template)) !== expected) throw new Error("Use the original annual Form 1040-V revision.");
  const doc = await PDFDocument.load(template);
  removeTrustedTemplateLegacyFormData(doc);
  const write = await officialPaperTextWriter(doc);
  // Both pinned annual IRS templates use these fully qualified field names.
  const fields = FORM_1040_V_2026_CANDIDATE.fields;
  write(fields.primaryTaxpayerId, identity.ssn);
  write(fields.checkOrMoneyOrderAmount, amount);
  write(fields.primaryFirstNameAndMiddleInitial, [identity.firstName, identity.middleInitial].filter(Boolean).join(" "));
  write(fields.primaryLastName, identity.lastName);
  if (identity.spouse) {
    write(fields.spouseTaxpayerId, identity.spouse.ssn);
    write(fields.spouseFirstNameAndMiddleInitial, [identity.spouse.firstName, identity.spouse.middleInitial].filter(Boolean).join(" "));
    write(fields.spouseLastName, identity.spouse.lastName);
  }
  write(fields.streetAddress, identity.street);
  if (identity.apt) write(fields.apartment, identity.apt);
  write(fields.city, identity.city);
  write(fields.state, identity.state);
  write(fields.zipCode, identity.zip);
  await flattenForm(doc.getForm(), { requireCurrentAppearances: true });
  return doc.save();
}

export { renderWagePaymentVoucher as renderSingleWagePaymentVoucher };
