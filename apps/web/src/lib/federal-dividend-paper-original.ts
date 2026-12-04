import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { isGuidedSyntheticDocument } from "./workspace-status-copy";
import { getCachedWorkspaceDocumentFile } from "./workspace-document-file-cache";
import Decimal from "decimal.js";
import {
  readRecipientCopy,
  normalizedCopyName,
  matchesPayer,
  type RecipientCopyCell,
} from "./federal-recipient-copy";
type Dividend = {
  payer: string;
  payerTin: string;
  accountReference: string;
  ordinaryDividends: string;
  qualifiedDividends: string;
  totalCapitalGainDistributions: string;
  federalWithheld: string;
};
type Expected = { taxYear: 2025 | 2026; recipientName: string; recipientNameWithMiddle?: string; recipientSsn: string; dividend: Dividend };
const field = (suffix: string, rect: RecipientCopyCell["rect"], flag = false): RecipientCopyCell => ({
  field: "topmostSubform[0].CopyB[0]." + suffix,
  rect,
  flag,
});
// January 2024 continuous-use Form 1099-DIV, recipient Copy B.
const cells = [
  field("CopyHeader[0].CalendarYear[0].f2_1[0]", [417.6, 686.0, 446.4, 695.999]),
  field("CopyHeader[0].c2_1[0]", [244.8, 758.0, 253.8, 767.0], true),
  field("LeftCol[0].f2_2[0]", [52.4, 659.999, 294.45, 736.0]),
  field("LeftCol[0].f2_3[0]", [50.4, 612.0, 172.8, 649.999]),
  field("LeftCol[0].f2_4[0]", [172.8, 612.0, 295.2, 649.999]),
  field("LeftCol[0].f2_5[0]", [52.4, 576.0, 294.45, 602.0]),
  field("LeftCol[0].f2_6[0]", [52.4, 540.0, 294.45, 566.0]),
  field("LeftCol[0].f2_7[0]", [52.4, 504.0, 294.45, 530.0]),
  field("LeftCol[0].f2_8[0]", [50.4, 432.0, 295.2, 458.0]),
  field("RghtCol[0].f2_9[0]", [305.2, 720.0, 395.0, 731.999]),
  field("RghtCol[0].f2_10[0]", [305.2, 684.0, 395.0, 695.999]),
  field("RghtCol[0].Box2a_ReadOrder[0].f2_11[0]", [305.2, 660.002, 395.0, 672.001]),
  field("RghtCol[0].f2_12[0]", [406.0, 660.002, 495.8, 672.001]),
  field("RghtCol[0].Box2c_ReadOrder[0].f2_13[0]", [305.2, 636.001, 395.0, 648.0]),
  field("RghtCol[0].f2_14[0]", [406.0, 636.001, 495.8, 648.0]),
  field("RghtCol[0].Box2e_ReadOrder[0].f2_15[0]", [305.2, 612.0, 395.0, 623.999]),
  field("RghtCol[0].f2_16[0]", [406.0, 612.0, 495.8, 623.999]),
  field("RghtCol[0].Box3_ReadOrder[0].f2_17[0]", [305.2, 588.002, 395.0, 600.001]),
  field("RghtCol[0].f2_18[0]", [406.0, 588.002, 495.8, 600.001]),
  field("RghtCol[0].Box5_ReadOrder[0].f2_19[0]", [305.2, 564.001, 395.0, 576.0]),
  field("RghtCol[0].f2_20[0]", [406.0, 564.001, 495.8, 576.0]),
  field("RghtCol[0].Box7_ReadOrder[0].f2_21[0]", [305.2, 528.001, 395.0, 540.0]),
  field("RghtCol[0].f2_22[0]", [398.0, 528.001, 496.05, 540.0]),
  field("RghtCol[0].Box9_ReadOrder[0].f2_23[0]", [305.2, 504.0, 395.0, 515.999]),
  field("RghtCol[0].f2_24[0]", [406.0, 504.0, 495.8, 515.999]),
  field("RghtCol[0].TagCorrectingSubform[0].c2_3[0]", [262.199, 472.658, 271.199, 481.658], true),
  field("RghtCol[0].Box12_ReadOrder[0].f2_25[0]", [305.2, 468.0, 395.0, 479.999]),
  field("RghtCol[0].f2_26[0]", [406.0, 468.0, 495.8, 479.999]),
  field("RghtCol[0].Box14_ReadOrder[0].f2_27[0]", [295.2, 443.999, 331.2, 458.0]),
  field("RghtCol[0].Box14_ReadOrder[0].f2_28[0]", [295.2, 432.0, 331.2, 443.999]),
  field("RghtCol[0].Box15_ReadOrder[0].f2_29[0]", [331.2, 443.999, 396.0, 458.0]),
  field("RghtCol[0].Box15_ReadOrder[0].f2_30[0]", [331.2, 432.0, 396.0, 443.999]),
  field("RghtCol[0].f2_31[0]", [406.0, 444.002, 495.8, 456.001]),
  field("RghtCol[0].f2_32[0]", [406.0, 432.0, 495.8, 443.999]),
];
export async function inspectFederalDividendOriginal(file: File, expected: Expected) {
  const values = await readRecipientCopy(file, {
    form: "1099-DIV",
    cells,
    instructions: {
      templateOperations: 318,
      drawingSha256: "c825ac86e48515b6e272a9c34bd8c8d734e45a085920a1237808ed5e26399a31",
    },
    templateOperations: 1355,
    templateTextItems: 102,
    drawingSha256: "ed330f0f7dd038b8b84a8d035d8afbd250f0ad40af632cc29609bb9981691f51",
  });
  const hold = (reason: string): never => {
    throw new Error("Review the original Form 1099-DIV. " + reason);
  };
  const one = (index: number) =>
    values[index].length <= 1 ? (values[index][0] ?? "") : hold("A field contains more than one value.");
  const { dividend } = expected;
  const tin = one(3),
    recipient = one(4).replace(/-/g, ""),
    known = expected.recipientSsn.replace(/-/g, "");
  const printedTin = one(4);
  const fullTin = /^(?:\d{9}|\d{3}-\d{2}-\d{4})$/u;
  const truncatedTin = /^(?:[Xx*]{5}\d{4}|[Xx*]{3}-[Xx*]{2}-\d{4})$/u;
  const printedName = normalizedCopyName(one(5));
  const recipientMatches = printedName === normalizedCopyName(expected.recipientName) ||
    (expected.recipientNameWithMiddle !== undefined &&
     printedName.replace(/\b(\p{L})\.(?=\s)/gu, "$1") === normalizedCopyName(expected.recipientNameWithMiddle));
  if (
    one(0) !== String(expected.taxYear) ||
    !matchesPayer(values[2], dividend.payer) ||
    !/^\d{2}-?\d{7}$/u.test(tin) ||
    !/^\d{2}-?\d{7}$/u.test(dividend.payerTin) ||
    tin.replace("-", "") === "000000000" ||
    tin.replace("-", "") !== dividend.payerTin.replace("-", "") ||
    !fullTin.test(expected.recipientSsn) ||
    known === "000000000" ||
    !(
      (fullTin.test(printedTin) && recipient === known) ||
      (truncatedTin.test(printedTin) && recipient.slice(-4) === known.slice(-4))
    ) ||
    !recipientMatches ||
    (one(8) && one(8) !== dividend.accountReference)
  )
    hold("Match the printed calendar year, payer, recipient and account.");
  const amount = (i: number, target: string) => {
    const raw = one(i) || "0";
    if (
      !/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/u.test(raw) ||
      !new Decimal(raw.replaceAll(",", "")).eq(target)
    )
      hold("The reported amounts differ from the printed dividend boxes.");
  };
  amount(9, dividend.ordinaryDividends);
  amount(10, dividend.qualifiedDividends);
  amount(11, dividend.totalCapitalGainDistributions);
  amount(18, dividend.federalWithheld);
  for (const i of [12, 13, 14, 15, 16, 17, 19, 20, 21, 23, 24, 26, 27, 32, 33]) amount(i, "0");
  for (const i of [22, 28, 29, 30, 31])
    if (one(i)) hold("The statement reports foreign or state information.");
}

export function dividendPaperDocuments(workspace: ReturnWorkspaceRecord, year: number | null | undefined) {
  return workspace.documents.filter(
    (doc) =>
      !isGuidedSyntheticDocument(doc) &&
      !doc.matchedFixtureId &&
      (doc.taxYear ?? null) === (year ?? null) &&
      (doc.kind === "1099-div" || doc.kind === "unknown"),
  );
}

export async function readDividendOriginal(
  cache: string | null,
  id: string,
  expected: Expected,
  confirmedHash?: string,
) {
  const file = cache && (await getCachedWorkspaceDocumentFile(cache, id));
  if (!file) throw new Error("Restore the original Form 1099-DIV in this browser.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const digest = bytesToHex(sha256(bytes));
  if (confirmedHash !== undefined && digest !== confirmedHash)
    throw new Error("The confirmed original Form 1099-DIV has changed.");
  await inspectFederalDividendOriginal(file, expected);
  return { attachment: { documentId: id, sha256: digest }, bytes };
}
