import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFDocument } from "pdf-lib";
import type { Form8889Result } from "@/engine/forms/form-8889.js";
import { roundDollar } from "@/utils/decimal.js";
import { FORM_8889_PAPER_FIELDS as fields } from "./mappings/form-8889-fields.js";
import { flattenForm } from "./flatten-form.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { removeTrustedTemplateLegacyFormData } from "./trusted-review-template-cleanup.js";

const templates = {
  2025: "15ed4587f75bec57b0b343dfd001b4016f09698af970afee633ca1a364d5f49f",
  2026: "e206d84f0ce3b2a4add7a97e5de8f873b11bd0a16e34e7cd98f9c4dcc87a178d",
};
export async function renderEmployerHsaForm(year:2025|2026, blank:Uint8Array, name:string, ssn:string, result:Form8889Result) {
  const bytes=Uint8Array.from(blank);
  if (bytesToHex(sha256(bytes))!==templates[year]) throw new Error("The Form 8889 blank does not match this tax year.");
  const doc=await PDFDocument.load(bytes);
  removeTrustedTemplateLegacyFormData(doc);
  const write=await officialPaperTextWriter(doc);
  write(fields.name,name);
  write(fields.ssn,ssn.replaceAll("-",""));
  doc.getForm().getCheckBox(fields.selfOnly).check();
  for (const line of ["line2","line3","line4","line5","line6","line7","line8","line9","line10","line11","line12","line13"] as const) {
    write(fields[line],roundDollar(result[line]).toFixed(0));
  }
  await flattenForm(doc.getForm(),{requireCurrentAppearances:true});
  return doc.save();
}
