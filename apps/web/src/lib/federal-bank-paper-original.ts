import Decimal from "decimal.js";
import { readRecipientCopy, matchesPayer, normalizedCopyName as name, type RecipientCopyCell as Box } from "./federal-recipient-copy";
type ExpectedInterest = {
  taxYear: 2025 | 2026; recipientName: string; recipientSsn: string;
  bank: { payer: string; payerTin?: string; accountReference?: string; interestIncome: string; federalWithheld?: string };
};
type Rect = readonly [number, number, number, number];
const prefix = "topmostSubform[0].CopyB[0].";
const right = "RghtColumn[0].";
const left = "LeftColumn[0].";
function box(path: string, rect: Rect): Box { return { field: prefix + path, rect, flag: path.includes(".c2_") }; }
// The recipient Copy B widgets of the January 2024 continuous-use form.
const cells: Box[] = [
  box("CopyBHeader[0].CalendarYear2_1[0]", [432,687,460.8,695.999]),
  box(left+"f2_1[0]", [52.4,659.999,294.2,736]), box(left+"f2_2[0]", [52.4,612,171.8,649.999]),
  box(left+"f2_3[0]", [173.8,612,294.2,649.999]), box(left+"f2_4[0]", [52.4,576,294.2,602]),
  box(left+"f2_5[0]", [52.4,540,294.2,566]), box(left+"f2_6[0]", [52.4,504,294.2,530]),
  box(left+"f2_7[0]", [52.4,432,294.2,458]), box(right+"f2_8[0]", [296.2,720,395,746]),
  box(right+"Box1[0].f2_9[0]", [302.4,684,395,695.999]), box(right+"Box2[0].f2_10[0]", [302.4,648,495.8,659.999]),
  box(right+"Box3[0].f2_11[0]", [302.4,612,495.8,623.999]), box(right+"Box4[0].f2_12[0]", [302.4,588.002,395,600.001]),
  box(right+"Box5[0].f2_13[0]", [403.2,588.002,495.8,600.001]), box(right+"Box6[0].f2_14[0]", [302.4,564.001,395,576]),
  box(right+"f2_15[0]", [397,563.998,495.8,575.999]), box(right+"Box8[0].f2_16[0]", [302.4,528.001,395,540]),
  box(right+"Box9[0].f2_17[0]", [403.2,528.001,495.8,540]), box(right+"Box10[0].f2_18[0]", [302.4,492.001,395,504]),
  box(right+"Box11[0].f2_19[0]", [403.2,492.001,495.8,504]), box(right+"Box12[0].f2_20[0]", [302.4,468,395,479.999]),
  box(right+"Box13[0].f2_21[0]", [403.2,468,495.8,479.999]), box(right+"Box14[0].f2_22[0]", [296.2,432,395,444]),
  box(right+"Boxes15_16_17[0].f2_23[0]", [397,443.999,423.8,456]), box(right+"Boxes15_16_17[0].f2_24[0]", [397,432,423.8,443.999]),
  box(right+"Boxes15_16_17[0].f2_25[0]", [425.8,443.999,495.8,456]), box(right+"Boxes15_16_17[0].f2_26[0]", [425.8,432,495.8,443.999]),
  box(right+"Boxes15_16_17[0].f2_27[0]", [504,444.002,576,456.001]), box(right+"Boxes15_16_17[0].f2_28[0]", [504,432,576,443.999]),
  box("CopyBHeader[0].c2_1[0]", [244.8,757.5,254.8,767.5]), box(left+"c2_2[0]", [268.399,474,276.399,482]),
];
function hold(reason: string): never { throw new Error("Review the original Form 1099-INT. " + reason); }
function money(value: string) {
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)) hold("A box amount is missing or has unsupported precision.");
  return new Decimal(value.replaceAll(",", ""));
}

function checkFacts(values: string[][], expected: ExpectedInterest) {
  const one = (i: number) => {
    if (values[i].length > 1) hold("A field contains more than one value.");
    return values[i][0] ?? "";
  };
  const bank = expected.bank;
  if (one(0) !== String(expected.taxYear)) hold("The calendar year differs or is missing.");
  if (!matchesPayer(values[1], bank.payer)) hold("The payer name differs or is missing.");
  const tin = one(2);
  if (!/^\d{2}-?\d{7}$/.test(tin) || !bank.payerTin || !/^\d{2}-?\d{7}$/.test(bank.payerTin) ||
      tin.replace("-","") === "000000000" || tin.replace("-","") !== bank.payerTin.replace("-","")) hold("Confirm the complete payer EIN.");
  const ssn = one(3);
  if (!/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/.test(ssn) || !/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/.test(expected.recipientSsn) ||
      ssn.replaceAll("-","") === "000000000" || ssn.replaceAll("-","") !== expected.recipientSsn.replaceAll("-","") || !name(expected.recipientName) || name(one(4)) !== name(expected.recipientName))
    hold("Confirm the recipient name and full SSN on the printed original.");
  if (bank.accountReference?.trim() && one(7) !== bank.accountReference.trim()) hold("The account reference differs or is missing.");
  if (one(8) && !/^\d{9}$/.test(one(8))) hold("The payer routing number cannot be read.");
  const interest = money(one(9));
  if (!interest.gt(0) || !interest.eq(money(bank.interestIncome))) hold("The original box 1 amount differs.");
  const withholding = money(one(12) || "0");
  if (!withholding.eq(money(bank.federalWithheld ?? "0"))) hold("The original Box 4 federal withholding differs.");
  for (let i = 10; i < cells.length; i++) {
    if (i === 12) continue;
    const value = one(i);
    if (!value) continue;
    const monetary = (i <= 21 && i !== 15) || i === 27 || i === 28;
    if (!monetary || !money(value).isZero()) hold("Another box or election requires review.");
  }
}

/** Verify domestic interest and any Box 4 withholding against the recipient's original. */
export async function inspectFederalBankPaperOriginal(file: File, expected: ExpectedInterest): Promise<void> {
  checkFacts(await readRecipientCopy(file, { form:"1099-INT", cells, templateOperations:1142, templateTextItems:89,
    drawingSha256:"f6c94b98ccfbeede02e02d57d8a9790b412225070393118f3231b41b8c30caff" }),expected);
}
