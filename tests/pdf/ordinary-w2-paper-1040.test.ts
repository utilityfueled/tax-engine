/** Spec: spec/federal/ordinary-w2-paper-1040.yaml. */
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { StandardDeductionFactsSchema, TaxpayerSchema, W2Schema } from "@/models/inputs.js";
import { QUALIFIED_FILING_SCENARIOS } from "@/pdf/filing-registry.js";
import { createHash } from "node:crypto";

import { ordinaryGovernmentUnemployment } from "../fixtures/ordinary-government-unemployment.js";
import { ordinaryClassroomSupplies } from "../fixtures/ordinary-classroom-supplies.js";
import { digestOrdinaryW2Form1040Sources, digestOrdinaryUnemploymentSources, digestTwoOrdinaryW2Form1040Sources, digestOrdinaryW2EducatorForm1040Sources } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import { printedRows } from "./printed-page-text.js";

const taxpayerSsn = "123456789";
const federalId = "123456780";
const name = { firstName: "Fictional J", lastName: "Example", ssn: taxpayerSsn };
async function papers(taxYear: 2025 | 2026, federalWithheld = "2000") {
  const w2 = W2Schema.parse({ taxYear, accountHolder: "primary", employer: { name: "Fictional Workshop", ein: "12-3456780" },
    wages: "35000", federalWithheld, medicareWages: "35000", medicareWithheld: "507.50" });
  const taxpayer = TaxpayerSchema.parse({ taxYear, filingStatus: "single", primary: { ...name, dateOfBirth: "1980-01-01" },
    address: { street: "10 Sample St", city: "Harrisburg", state: "PA", zip: "17101" } });
  const standardDeductionFacts = StandardDeductionFactsSchema.parse({ primaryBlind: false, primaryCanBeClaimedAsDependent: false,
    dualStatusAlien: false, nonresidentAlien: false, shortTaxYear: false, primaryDeathDate: null });
  const sources = { taxpayer, standardDeductionFacts, w2 };
  const digest = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");
  const employee = { firstName: name.firstName, lastName: name.lastName, ssn: name.ssn };
  const originalW2 = { sourceTaxYear: taxYear, sourceReference: "original-w2", originalEmployee: employee, record: w2 };
  const workpaper = { taxYear, canonicalInputSha256: digest(JSON.stringify(sources)), originalW2,
    settlementWorkpaperReference: "Confirmed wage and payment inventory", reconciledCurrentYearOriginalsConfirmed: true,
    onlyOrdinaryWagesAndWithholdingConfirmed: true, noQualifyingEicChildConfirmed: true,
    noOtherTaxDeductionsCreditsOrPaymentsConfirmed: true, noSection1062ElectionOrTransferConfirmed: true,
    coveredCredits: { eic: "0", actc: "0", americanOpportunity: "0", adoption: "0" }, fullRefundRequested: true };
  const copy = await PDFDocument.create();
  const copyPage = copy.addPage();
  copyPage.drawText(`Synthetic Form W-2 Copy B, ${taxYear}: Fictional J Example, 35000 wages, ${federalWithheld} withholding`);
  const copyB = await copy.save();
  const paper = { taxYear, firstName: "Fictional", middleInitial: "J", lastName: name.lastName, ssn: taxpayerSsn,
    street: "10 Sample St", city: "Harrisburg", state: "PA", zip: "17101", occupation: "Teacher",
    usMainHomeMoreThanHalfYear: true, ...(taxYear === 2026 ? { workAuthorizedAtFiling: true } : {}), digitalAssetAnswer: false,
    presidentialElectionFund: false, thirdPartyDesignee: false, ipPinAssigned: false, selfPrepared: true,
    originalW2: { ...originalW2, employeeSsn: taxpayerSsn, employerEin: federalId, employerName: w2.employer.name,
      box1Wages: "35000.00", box2FederalWithholding: federalWithheld, copyBConfirmed: true,
      copyBDelivery: "uploaded-original", copyBDocumentId: "original-w2", copyBDocumentSha256: digest(copyB) } };
  const template = await readFile(new URL(`../../forms/blank/${taxYear}/f1040.pdf`, import.meta.url));
  return { sources, workpaper, paper, template, copyB, observedThrough: "2026-12-01" };
}

describe.each([2025, 2026] as const)("complete ordinary paper form %i", taxYear => {
  it("prints the Saver's Credit through Form 1040 line 20 and the confirmed refund with both identified filing attachments", async () => {
    const { prepareOrdinaryW2SaverCreditPaperPacket } = await import("@/pdf/ordinary-w2-paper-1040.js");
    const base = await papers(taxYear);
    const w2 = { ...base.sources.w2, box12CodeD: "1000", socialSecurityWages: "36000", socialSecurityWithheld: "2232",
      medicareWages: "36000", medicareWithheld: "522" };
    const sources = { ...base.sources, w2 };
    const { noOtherTaxDeductionsCreditsOrPaymentsConfirmed: _none, ...originals } = base.workpaper;
    const workpaper = { ...originals, canonicalInputSha256: digestOrdinaryW2Form1040Sources(sources),
      originalW2: { ...originals.originalW2, record: w2 }, noOtherItemsExceptSaverCreditConfirmed: true,
      traditional401k: { plan: "traditional-non-simple-401k", planSourceReference: "Plan annual statement",
        totalElectiveDeferrals: "1000", onlyPlanConfirmed: true, noExcessOrCorrectiveDistributionsConfirmed: true },
      saverCredit: { sourceReference: "Distribution and eligibility records", notFullTimeStudentConfirmed: true,
        noOtherRetirementOrAbleContributionsConfirmed: true, noAgiRestorationsConfirmed: true, noCountableRecentDistributionsConfirmed: true,
        ordinaryUnextendedDueDateConfirmed: true, distributionRecordsFrom: `${taxYear - 2}-01-01`, distributionRecordsThrough: `${taxYear + 1}-04-14` } };
    const employerCopy = await PDFDocument.create();
    employerCopy.addPage().drawText(`Fictional J Example, W-2 Copy B ${taxYear}; SSN ${taxpayerSsn}; Box 1 35000; Box 2 2000; Box 12 D 1000`);
    const copyB = await employerCopy.save();
    const paper = { ...base.paper, originalW2: { ...base.paper.originalW2, copyBDocumentSha256: createHash("sha256").update(copyB).digest("hex") } };
    const final = taxYear === 2025;
    const refundAmount = final ? "25" : "77";
    const refundElection = { taxYear, refundAmount, routingNumber: "021000021", accountNumber: "001234567",
      accountType: "checking" as const, confirmed: true as const };
    const args = { ...base, observedThrough: `${taxYear + 1}-04-15`, sources, workpaper, copyB, paper, refundElection,
      schedule3Template: await readFile(`forms/blank/${taxYear}/f1040s3.pdf`), form8880Template: await readFile(`forms/blank/${taxYear}/f8880.pdf`) };
    const packet = await prepareOrdinaryW2SaverCreditPaperPacket(args);
    expect(packet.copyBDelivery).toBe("uploaded-original");
    expect(packet.authority.annualInstructions).toBe(final ? "final" : "awaiting-final");
    expect(packet.employeeCopyB).toEqual(copyB);
    expect(packet.lines).toMatchObject({ "1a": "35000", "16": final ? "2075" : "2023", "20": "100", "21": "100",
      [final ? "24" : "24c"]: final ? "1975" : "1923", "25a": "2000", "34": refundAmount, "35a": refundAmount });
    const [[front, back], [schedule], [saver], [worksheet]] = await Promise.all([printedRows(packet.form1040, [1, 2]),
      printedRows(packet.schedule3, [1]), printedRows(packet.form8880, [1]), printedRows(packet.creditLimitWorksheet, [1])]);
    function cell(rows: typeof back, x: number, y: number, width = 72, height = 12) {
      return rows.filter(({transform: [,,,, px, py]}) => px >= x && px < x + width && py >= y && py < y + height)
        .map(({str}) => str).join("").replaceAll(/\s/gu, "");
    }
    expect(cell(front, 504, 330)).toBe("35000");
    expect(cell(back, 504, final ? 624 : 612)).toBe(final ? "2075" : "2023");
    expect(cell(back, 504, final ? 576 : 564)).toBe("100"); // Form 1040 line 20
    expect(cell(back, 504, final ? 528 : 492)).toBe(final ? "1975" : "1923");
    expect(cell(back, 410, final ? 504 : 468)).toBe("2000");
    expect(cell(back, 504, final ? 300 : 258)).toBe(refundAmount);
    expect(cell(back, 504, final ? 288 : 246)).toBe(refundAmount);
    expect(cell(back, 180, final ? 276 : 234, 131)).toBe(refundElection.routingNumber);
    expect(cell(back, 180, final ? 265 : 223, 245)).toBe(refundElection.accountNumber);
    expect(cell(back, 504, final ? 228 : 198)).toBe(""); // Form 1040 line 37
    for (const page of [schedule, saver]) {
      expect(cell(page, 36, 684, 409, 14)).toBe("FictionalJExample");
      expect(cell(page, 447, 684, 129, 14)).toBe(taxpayerSsn);
    }
    expect(cell(schedule, 504, 624)).toBe("100");
    expect(cell(schedule, 504, 372)).toBe("100");
    expect(cell(saver, 432, 564, 71)).toBe("1000");
    expect(cell(saver, 504, 216)).toBe("100");
    expect(cell(worksheet, 518, 77)).toBe(final ? "2075" : "2023");
    for (const page of [packet.schedule3, packet.form8880, packet.creditLimitWorksheet]) {
      expect((await PDFDocument.load(page)).getPageCount()).toBe(1);
    }
    await expect(prepareOrdinaryW2SaverCreditPaperPacket({ ...args, refundElection: undefined })).rejects.toThrow(/refund|bank/i);
    await expect(prepareOrdinaryW2SaverCreditPaperPacket({ ...args, refundElection: { ...refundElection, refundAmount: "1" } })).rejects.toThrow(/refund/i);
    await expect(prepareOrdinaryW2SaverCreditPaperPacket({ ...args, copyB: base.copyB })).rejects.toThrow(/digest|original|Copy B/i);
    await expect(prepareOrdinaryW2SaverCreditPaperPacket({ ...args, workpaper: { ...workpaper,
      traditional401k: { ...workpaper.traditional401k, totalElectiveDeferrals: "999" } } })).rejects.toThrow(/deferral/i);
    await expect(prepareOrdinaryW2SaverCreditPaperPacket({ ...args, observedThrough: `${taxYear + 1}-04-13` })).rejects.toThrow(/distributions/i);
  });
  it("prints unemployment and both withholding sources on Form 1040 and Schedule 1", async () => {
    const { prepareOrdinaryUnemploymentPaperPacket } = await import("@/pdf/ordinary-w2-paper-1040.js");
    const base = await papers(taxYear);
    const unemployment = ordinaryGovernmentUnemployment(taxYear);
    const sources = { ...base.sources, unemployment };
    const { onlyOrdinaryWagesAndWithholdingConfirmed, ...proof } = base.workpaper;
    const workpaper = { ...proof, onlyWagesAndGovernmentUnemploymentConfirmed: onlyOrdinaryWagesAndWithholdingConfirmed,
      canonicalInputSha256: digestOrdinaryUnemploymentSources(sources),
      originalGovernment: { sourceReference: "State benefit statement", taxpayerSsn, record: unemployment } };
    const schedule1Template = await readFile(new URL(`../../forms/blank/${taxYear}/f1040s1.pdf`, import.meta.url));
    const result = await prepareOrdinaryUnemploymentPaperPacket({ ...base, sources, workpaper, schedule1Template });
    const [income, payments] = await printedRows(result.form1040, [1, 2]);
    const [benefits] = await printedRows(result.schedule1, [1]);
    const final = taxYear === 2025;
    for (const [page, amount, left, bottom] of [
      [benefits, "2500", 504, 510], [income, "37500", 504, 54], [payments, "2000", 410, final ? 504 : 468],
      [payments, "250", 410, final ? 492 : 456], [payments, "2250", 504, final ? 468 : 432],
      [payments, final ? "125" : "73", 504, final ? 228 : 198],
    ] as const) expect(page.filter(({ str, transform: [, , , , x, y] }) => str === amount &&
      x >= left && x < left + 72 && y >= bottom && y < bottom + 12)).toHaveLength(1);
    expect(result.employeeCopyB).toEqual(base.copyB);
    expect((await PDFDocument.load(result.schedule1)).getPageCount()).toBe(2);
  });

  it("prints combined wage and withholding totals while preserving each employer attachment", async () => {
    const { prepareTwoOrdinaryW2PaperPacket } = await import("@/pdf/ordinary-w2-paper-1040.js");
    const base = await papers(taxYear);
    const first = { ...base.sources.w2, wages: "15000.25", federalWithheld: "899.25", medicareWages: "15000.25",
      medicareWithheld: "217.50", socialSecurityWages: "15000.25", socialSecurityWithheld: "930.02" };
    const second = { ...first, employer: { name: "Second Shop", ein: "20-0011122" }, wages: "20000.25", federalWithheld: "1100.25",
      medicareWages: "20000.25", medicareWithheld: "290", socialSecurityWages: "20000.25", socialSecurityWithheld: "1240.02" };
    const { taxpayer, standardDeductionFacts } = base.sources;
    const sources = { taxpayer, standardDeductionFacts, w2s: [first, second] };
    const { originalW2, onlyOrdinaryWagesAndWithholdingConfirmed, ...common } = base.workpaper;
    const workpaper = { ...common, onlyTwoOrdinaryW2sAndWithholdingConfirmed: onlyOrdinaryWagesAndWithholdingConfirmed,
      canonicalInputSha256: digestTwoOrdinaryW2Form1040Sources(sources),
      originalW2s: sources.w2s.map((record, i) => ({ ...originalW2, sourceReference: `employer-${i}`, record })) };
    const makeAttachment = async (record: typeof first) => {
      const pdf = await PDFDocument.create();
      pdf.addPage().drawText([String(taxYear), "Copy B", taxpayerSsn, record.employer.ein, record.wages, record.federalWithheld].join(" "));
      return pdf.save();
    };
    const copyBs = await Promise.all([makeAttachment(first), makeAttachment(second)]);
    const { originalW2: paperOriginal, ...identity } = base.paper;
    const originalW2s = sources.w2s.map((record, i) => ({
      ...paperOriginal, sourceReference: workpaper.originalW2s[i].sourceReference,
      employerEin: record.employer.ein.replace("-", ""), employerName: record.employer.name,
      box1Wages: record.wages, box2FederalWithholding: record.federalWithheld,
      copyBDocumentId: `copy-${i}`, copyBDocumentSha256: createHash("sha256").update(copyBs[i]).digest("hex"),
    }));
    const args = { ...base, sources, workpaper, paper: { ...identity, originalW2s }, copyBs };
    const packet = await prepareTwoOrdinaryW2PaperPacket(args);
    expect(packet.employeeCopyBs).toEqual(copyBs);
    const [front, back] = await printedRows(packet.form1040, [1, 2]);
    const final = taxYear === 2025;
    for (const [rows, amount, left, bottom] of [
      [front, "35001", 504, 330], [back, "2000", 410, final ? 504 : 468],
      [back, final ? "2075" : "2023", 504, final ? 624 : 612], [back, final ? "75" : "23", 504, final ? 228 : 198],
    ] as const) {
      expect(rows.filter(({ str, transform: [, , , , x, y] }) => str === amount && x >= left && x < left + 72 && y >= bottom && y < bottom + 12)).toHaveLength(1);
    }
    const physical = { ...originalW2s[1], paperStatutoryEmployee: false, copyBDelivery: "separate-paper", copyBDocumentId: undefined, copyBDocumentSha256: undefined };
    expect((await prepareTwoOrdinaryW2PaperPacket({ ...args, paper: { ...identity, originalW2s: [originalW2s[0], physical] },
      copyBs: [copyBs[0], undefined] })).employeeCopyBs).toEqual([copyBs[0], undefined]);
    await expect(prepareTwoOrdinaryW2PaperPacket({ ...args, copyBs: [copyBs[1], copyBs[0]] })).rejects.toThrow("changed");
    await expect(prepareTwoOrdinaryW2PaperPacket({ ...args, paper: { ...identity, originalW2s: [
      originalW2s[0], { ...originalW2s[1], copyBDocumentSha256: originalW2s[0].copyBDocumentSha256 },
    ] } })).rejects.toThrow("distinct");
  });

  it("prints the identified taxpayer and the complete wage-to-balance calculation on both official pages", async () => {
    const { prepareOrdinaryW2PaperPacket } = await import("@/pdf/ordinary-w2-paper-1040.js");
    const inputs = await papers(taxYear);
    const packet = await prepareOrdinaryW2PaperPacket(inputs);
    const result = await PDFDocument.load(packet.form1040);
    expect(result.getPageCount()).toBe(2);
    expect(result.getForm().getFields()).toHaveLength(0);
    const [identity, settlement] = await printedRows(packet.form1040, [1, 2]);
    // PDF user-space points from the printed lines of the two official revisions.
    // Compare positions as well as text: the same amount appears on several lines.
    function expectCell(page: typeof identity, value: string, left: number, bottom: number, width: number) {
      const hits = page.filter(({ str, transform: [, , , , x, y] }) => str.trim() === value
        && x >= left && x < left + width && y >= bottom && y < bottom + 12);
      expect(hits, `printed "${value}" at (${left}, ${bottom})`).toHaveLength(1);
    }
    expectCell(identity, "Fictional J", 36, 684, 215);
    expectCell(identity, "Example", 253, 684, 214);
    const ssnBox = identity.filter(({ transform: [, , , , x, y] }) => x >= 469 && x < 576 && y >= 684 && y < 696);
    expect(ssnBox.map(item => item.str).join("").replaceAll(/\s/gu, "")).toBe(taxpayerSsn);
    expectCell(identity, "10 Sample St", 36, 636, 275);
    for (const bottom of [330, 222, 54, 30]) expectCell(identity, "35000", 504, bottom, 72);
    const finalControl = taxYear === 2025;
    expectCell(settlement, finalControl ? "15750" : "16100", 504, 684, 72);
    expectCell(settlement, finalControl ? "19250" : "18900", 504, finalControl ? 636 : 624, 72);
    const tax = finalControl ? "2075" : "2023";
    expectCell(settlement, tax, 504, finalControl ? 624 : 612, 72);
    expectCell(settlement, tax, 504, finalControl ? 528 : 492, 72);
    expectCell(settlement, "2000", 410, finalControl ? 504 : 468, 66);
    expectCell(settlement, "2000", 504, finalControl ? 468 : 432, 72);
    expectCell(settlement, "2000", 504, finalControl ? 312 : 270, 72);
    expectCell(settlement, finalControl ? "75" : "23", 504, finalControl ? 228 : 198, 72);
    expectCell(settlement, "Teacher", finalControl ? 325 : 310, finalControl ? 126 : 114, 116);
    expect(packet.employeeCopyB).toEqual(inputs.copyB);
    expect(packet.authority.annualInstructions).toBe(taxYear === 2025 ? "final" : "awaiting-final");
    expect(packet.lines["1a"]).toBe("35000");
    expect(packet.lines["25a"]).toBe("2000");
    expect(packet.lines["37"]).toBe(taxYear === 2025 ? "75" : "23");
    expect(Object.keys(QUALIFIED_FILING_SCENARIOS)).toHaveLength(0);
  });

  it("prints the same two official pages for the confirmed separate paper Copy B", async () => {
    const { prepareOrdinaryW2PaperPacket, prepareOrdinaryW2PaperSpecimen } = await import("@/pdf/ordinary-w2-paper-1040.js");
    const inputs = await papers(taxYear);
    const combined = await prepareOrdinaryW2PaperPacket(inputs);
    const { copyB: _copyB, paper, ...sourceInputs } = inputs;
    const { copyBDocumentId: _id, copyBDocumentSha256: _digest, ...original } = paper.originalW2;
    const separate = { ...paper, originalW2: { ...original, paperStatutoryEmployee: false, copyBDelivery: "separate-paper" } };
    const run = (overrides: Partial<Parameters<typeof prepareOrdinaryW2PaperSpecimen>[0]> = {}) =>
      prepareOrdinaryW2PaperSpecimen({ ...sourceInputs, paper: separate, ...overrides });
    for (const paperStatutoryEmployee of [true, undefined]) {
      await expect(run({ paper: { ...separate, originalW2: { ...separate.originalW2, paperStatutoryEmployee } } })).rejects.toThrow();
    }
    const specimen = await run();
    const pdf = await PDFDocument.load(specimen.form1040);
    expect(pdf.getPageCount()).toBe(2);
    expect(pdf.getForm().getFields()).toHaveLength(0);
    async function printedPageDigests(form1040: Uint8Array) {
      const pages = await printedRows(form1040, [1, 2]);
      return pages.map(page => createHash("sha256")
        .update(JSON.stringify(page.map(({ str, transform }) => ({ str, transform })))).digest("hex"));
    }
    expect(await printedPageDigests(specimen.form1040)).toEqual(await printedPageDigests(combined.form1040));
    expect(specimen).toMatchObject({ copyBDelivery: "separate-paper", lines: combined.lines, authority: combined.authority });
    expect(specimen).not.toHaveProperty("employeeCopyB");
    expect(Object.keys(QUALIFIED_FILING_SCENARIOS)).toHaveLength(0);

    await expect(run({ paper })).rejects.toThrow();
    await expect(run({ paper: { ...separate, originalW2: { ...separate.originalW2, copyBConfirmed: false } } })).rejects.toThrow();
    await expect(run({ paper: { ...separate, originalW2: { ...separate.originalW2, copyBDocumentId: "retained-upload" } } })).rejects.toThrow();
    await expect(run({ paper: { ...separate, originalW2: { ...separate.originalW2, box2FederalWithholding: "2000.01" } } })).rejects.toThrow("facts must match");
    await expect(run({ workpaper: { ...inputs.workpaper, originalW2: { ...inputs.workpaper.originalW2, sourceReference: "different Copy B" } } }))
      .rejects.toThrow("facts must match");
    await expect(prepareOrdinaryW2PaperPacket({ ...inputs, paper: separate })).rejects.toThrow();
  });
});


it("prints the privately confirmed filing-calendar-year IP PIN in the six primary signature-area boxes", async () => {
  const { prepareOrdinaryW2PaperPacket } = await import("@/pdf/ordinary-w2-paper-1040.js");
  for (const year of [2025, 2026] as const) {
    const input = await papers(year);
    const paper = { ...input.paper, ipPinAssigned: true, ipPinAtPrint: true };
    const privateIpPin = { digits: "037182", filingCalendarYearConfirmed: true };
    const packet = await prepareOrdinaryW2PaperPacket({ ...input, paper, privateIpPin });
    const [back] = await printedRows(packet.form1040, [2]);
    const [blank] = await printedRows(input.template, [2]);
    const y = year === 2025 ? 126 : 114;
    const cell = (rows: typeof back, x: number, low: number, width: number, height = 12) => rows
      .filter(r => r.transform[4] >= x && r.transform[4] < x + width && r.transform[5] >= low && r.transform[5] < low + height)
      .map(r => r.str).join("").trim();
    for (let i = 0; i < 6; i++) expect(cell(back, 504 + 12*i, y, 12)).toBe(privateIpPin.digits[i]);
    const spouseY = year === 2025 ? 96 : 90, designeeY = year === 2025 ? 180.5 : 155.5;
    for (const low of [spouseY, designeeY]) expect(cell(back, 504, low, 72)).toBe(cell(blank, 504, low, 72));
    expect(cell(back, 36, y, 273, 13)).toBe(cell(blank, 36, y, 273, 13)); // handwritten signature / date
    expect(packet.employeeCopyB).toEqual(input.copyB);
    for (const bad of [undefined, { ...privateIpPin, digits: "03718" }, { ...privateIpPin, digits: "12345a" },
      { ...privateIpPin, digits: "1234567" }, { ...privateIpPin, filingCalendarYearConfirmed: false }]) {
      await expect(prepareOrdinaryW2PaperPacket({ ...input, paper, privateIpPin: bad })).rejects.toThrow();
    }
    await expect(prepareOrdinaryW2PaperPacket({ ...input, privateIpPin })).rejects.toThrow();
    await expect(prepareOrdinaryW2PaperPacket({ ...input, paper: { ...paper, ipPinAtPrint: false }, privateIpPin })).rejects.toThrow();
  }
});

it("requires the same confirmed original, taxpayer and annual blank", async () => {
  const { prepareOrdinaryW2PaperPacket } = await import("@/pdf/ordinary-w2-paper-1040.js");
  const inputs = await papers(2025);
  const run = (overrides: Partial<typeof inputs>) => prepareOrdinaryW2PaperPacket({ ...inputs, ...overrides });
  await expect(run({ copyB: new Uint8Array() })).rejects.toThrow("Copy B has changed");
  await expect(run({ template: (await papers(2026)).template })).rejects.toThrow("revision");
  await expect(run({ paper: { ...inputs.paper, ssn: "123456788" } })).rejects.toThrow("facts must match");
  await expect(run({ paper: { ...inputs.paper, originalW2: { ...inputs.paper.originalW2, box1Wages: "35000.01" } } })).rejects.toThrow("facts must match");
  await expect(run({ paper: { ...inputs.paper, ipPinAssigned: true } })).rejects.toThrow();
});

it("prints the teacher's actual Schedule 1 deduction and the resulting Form 1040 balance", async () => {
  const { prepareOrdinaryEducatorPaperPacket } = await import("@/pdf/ordinary-w2-paper-1040.js");
  for (const year of [2025, 2026] as const) {
    const initial = await papers(year, "1900.49");
    const educatorExpenseSource = ordinaryClassroomSupplies(year);
    const sources = { ...initial.sources, educatorExpenseSource };
    const { onlyOrdinaryWagesAndWithholdingConfirmed: _ordinary, ...originals } = initial.workpaper;
    const workpaper = { ...originals, canonicalInputSha256: digestOrdinaryW2EducatorForm1040Sources(sources),
      onlyOrdinaryWagesWithholdingAndEducatorExpenseConfirmed: true,
      originalEducatorExpense: { sourceReference: "Classroom receipts", taxpayerSsn, record: educatorExpenseSource } };
    const schedule1Template = await readFile(new URL(`../../forms/blank/${year}/f1040s1.pdf`, import.meta.url));
    const input = { ...initial, sources, workpaper, schedule1Template };
    const physical = await prepareOrdinaryEducatorPaperPacket(input);
    const [income, settlement] = await printedRows(physical.form1040, [1, 2]);
    const [scheduleHeader, adjustments] = await printedRows(physical.schedule1, [1, 2]);
    const final = year === 2025;
    const value = final ? "300" : "350";
    const cell = (rows: typeof income, x: number, y: number, width: number) => rows
      .filter(({ transform: [, , , , px, py] }) => px >= x && px < x + width && py >= y && py < y + 12)
      .map(item => item.str).join("").replaceAll(/\s/gu, "");
    expect(cell(scheduleHeader, 36, 684, 408)).toBe("FictionalJExample");
    expect(cell(scheduleHeader, 446, 684, 130)).toBe(taxpayerSsn);
    expect(cell(adjustments, 504, 720, 72)).toBe(value);
    expect(cell(adjustments, 504, 240, 72)).toBe(value);
    expect(cell(income, 504, 42, 72)).toBe(value);
    expect(cell(income, 504, 30, 72)).toBe(final ? "34700" : "34650");
    expect(cell(settlement, 504, final ? 636 : 624, 72)).toBe(final ? "18950" : "18550");
    expect(cell(settlement, 504, final ? 624 : 612, 72)).toBe(final ? "2039" : "1981");
    expect(cell(settlement, 504, final ? 228 : 198, 72)).toBe(final ? "139" : "81");
    expect(physical.employeeCopyB).toEqual(initial.copyB);
    await expect(prepareOrdinaryEducatorPaperPacket({ ...input, schedule1Template: initial.template })).rejects.toThrow("Schedule 1 revision");
  }
});

it.each([2025, 2026] as const)("prints the taxpayer blindness box on the %i ordinary form", async taxYear => {
  const { prepareOrdinaryW2PaperPacket } = await import("@/pdf/ordinary-w2-paper-1040.js");
  const base = await papers(taxYear, "1500");
  const sources = { ...base.sources, standardDeductionFacts: { ...base.sources.standardDeductionFacts, primaryBlind: true } };
  const workpaper = { ...base.workpaper, canonicalInputSha256: digestOrdinaryW2Form1040Sources(sources), blindnessEvidence: "total" as const };
  const packet = await prepareOrdinaryW2PaperPacket({ ...base, sources, workpaper });
  const web = createRequire(new URL("../../apps/web/package.json", import.meta.url));
  const entry = pathToFileURL(web.resolve("pdfjs-dist/legacy/build/pdf.mjs")).href;
  const { getDocument } = await import(/* @vite-ignore */ entry);
  async function hasBlindnessMark(bytes: Uint8Array) {
    const task = getDocument({ data: Uint8Array.from(bytes), useWorkerFetch: false });
    try {
      const document = await task.promise;
      const page = await document.getPage(2);
      const viewport = page.getViewport({ scale: 3 });
      const surface = document.canvasFactory.create(viewport.width, viewport.height);
      try {
        await page.render({ canvas: surface.canvas, viewport }).promise;
        const [x, y] = viewport.convertToViewportPoint(taxYear === 2025 ? 313 : 306, 716.5);
        const pixels: Uint8ClampedArray = surface.context.getImageData(Math.ceil(x), Math.ceil(y), 14, 14).data;
        return pixels.some((v, i) => i % 4 === 0 && v < 100 && pixels[i + 1] < 100 && pixels[i + 2] < 100);
      } finally {
        document.canvasFactory.destroy(surface);
      }
    } finally {
      await task.destroy();
    }
  }
  expect(await hasBlindnessMark(base.template)).toBe(false);
  expect(await hasBlindnessMark(packet.form1040)).toBe(true);
  expect(packet.lines).toMatchObject(taxYear === 2025 ? { "12e": "17750", "16": "1835" } : { "12e": "18150", "16": "1777" });
});
