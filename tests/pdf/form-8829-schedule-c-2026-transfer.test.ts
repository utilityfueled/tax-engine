/** Spec: spec/federal/form-8829-schedule-c-2026-transfer.yaml. */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { assertPdfExportAllowed, PDF_MAPPING_PACKS, REVIEW_PDF_NOTICE } from "@/pdf/export-policy.js";
import { assertReviewTemplateBytes, REVIEW_TEMPLATE_PACKS } from "@/pdf/template-registry.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";

const form8829Blank = new URL("../../forms/blank/2026/f8829.pdf", import.meta.url);
const scheduleCBlank = new URL("../../forms/blank/2026/f1040sc.pdf", import.meta.url);
const loadCandidate = () => import("@/pdf/mappings/2026/form-8829-schedule-c-transfer.js");
const page = "topmostSubform[0].Page1[0].";
const homeFields = {
  line8: page + "Line8_ReadOrder[0].f1_10[0]",
  line24: page + "f1_38[0]",
  line36: page + "f1_50[0]",
  line43: page + "f1_57[0]",
  proprietor: page + "f1_01[0]",
  ssn: page + "f1_02[0]",
};
const scheduleFields = {
  line1: page + "f1_13[0]",
  line7: page + "f1_19[0]",
  line28: page + "f1_46[0]",
  line29: page + "f1_47[0]",
  line30: page + "f1_50[0]",
  line31: page + "f1_51[0]",
  formSquareFeet: page + "Line30_ReadOrder[0].f1_48[0]",
  businessSquareFeet: page + "Line30_ReadOrder[0].f1_49[0]",
  proprietor: page + "f1_1[0]",
  ssn: page + "f1_2[0]",
  ein: page + "BoxD[0].f1_6[0]",
};

const physicalRead = `
import json, sys
from pypdf import PdfReader
from pypdf.generic import ContentStream
r = PdfReader(sys.argv[1], strict=True)
fields = r.get_fields()
widgets = {}
for current in r.pages:
    for widget in current.get("/Annots", []):
        w = widget.get_object()
        if w.get("/Subtype") != "/Widget":
            continue
        parents = [w]
        while "/Parent" in parents[-1]:
            parents.append(parents[-1]["/Parent"])
        name = ".".join(str(item["/T"]) for item in reversed(parents) if "/T" in item)
        if name not in fields or fields[name].get("/FT") != "/Tx":
            continue
        value = next((obj["/V"] for obj in parents if "/V" in obj), "")
        stream = w.get("/AP", {}).get("/N")
        shown = []
        if stream is not None:
            for ops, op in ContentStream(stream.get_object(), r).operations:
                if op == b"Tj" and ops[0]:
                    shown.append(str(ops[0]))
        widgets[name] = [str(fields[name].get("/V", "")), str(value), shown]
print(json.dumps(dict(
    subject=r.metadata.subject, pages=[page.extract_text() for page in r.pages],
    xfa="/XFA" in r.root_object["/AcroForm"], widgets=widgets
)))
`;

function inspect(bytes: Uint8Array) {
  const directory = mkdtempSync(join(tmpdir(), "tax-form-8829-review-"));
  try {
    const path = join(directory, "review.pdf");
    writeFileSync(path, bytes, { mode: 0o600 });
    return JSON.parse(execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3",
      ["-c", physicalRead, path], { encoding: "utf8", timeout: 10_000 })) as {
      subject: string; pages: string[]; xfa: boolean;
      widgets: Record<string, [value: string, widgetValue: string, appearance: string[]]>;
    };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

async function templates() {
  const [form8829, scheduleC] = await Promise.all([readFile(form8829Blank), readFile(scheduleCBlank)]);
  return { form8829, scheduleC };
}

function fixture(receipts = "100") {
  const statement = {
    taxYear: 2026, accountHolder: "primary" as const, payer: "PRIVATE-CLIENT-NAME", payerTin: "90-1110111",
    nonemployeeCompensation: receipts,
  };
  const input = TaxYearInputSchema.parse({
    ...simpleW2Fixture,
    taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: 2026 },
    form1099Nec: [statement],
    scheduleC: {
      accountHolder: "primary", accountingMethod: "cash", businessName: "PRIVATE-BUSINESS-NAME", ein: "90-2220222",
      homeOffice: {
        method: "actual",
        form8829: {
          areaUsedForBusiness: 150, totalAreaOfHome: 1500,
          indirectExpenses: { rent: "3000.00", utilities: "600" },
        },
      },
    },
  });
  const business = input.scheduleC;
  const home = business?.homeOffice;
  const homeExpenses = home?.form8829;
  if (!business || !home || !homeExpenses || !homeExpenses.indirectExpenses) throw new Error("Expected fictional rental originals");
  const sources = {
    original1099Nec: {
      ...statement, sourceReference: "PRIVATE-1099-NEC-ORIGINAL", recipientSsn: input.taxpayer.primary.ssn,
      currentOriginalConfirmed: true, completeBusinessReceiptsConfirmed: true, noSeparateBusinessExpensesConfirmed: true,
    },
    renter: {
      taxYear: 2026,
      completedActualExpenseCaseConfirmed: true,
      rentedOneHomeAllYearConfirmed: true,
      regularExclusiveBusinessUseAllYearUnchangedConfirmed: true,
      noOtherExpensesAdjustmentsOrCarryoversConfirmed: true,
      sameBusinessPercentageForIndirectRentAndUtilitiesConfirmed: true,
      floorArea: { businessSquareFeet: 150, totalSquareFeet: 1500, reference: "PRIVATE-FLOOR-PLAN" },
      scheduleCLine29: {
        taxYear: 2026, amount: receipts, reference: "PRIVATE-SCHEDULE-C-WORKPAPER",
        singleScheduleCBusinessUsingHomeConfirmed: true, allGrossIncomeFromBusinessUseOfHomeConfirmed: true,
        incomeSourceNote: "PRIVATE-RECEIPT-ALLOCATION",
      },
      rent: { taxYear: 2026, amount: "3000", reference: "PRIVATE-LEASE-LEDGER" },
      utilities: { taxYear: 2026, amount: "600.00", reference: "PRIVATE-UTILITY-STATEMENT" },
    },
  };
  return { input, sources, business, home, homeExpenses, indirectExpenses: homeExpenses.indirectExpenses };
}

it("reopens both final transfers and verifies the limited and unrestricted deductions", async () => {
  const { fillForm8829ScheduleCRenter2026Candidate } = await loadCandidate();
  const pinned = await templates();
  // 150 / 1,500 × ($3,000 + $600) = $360. A $100 line 29 limits the first case by $260.
  for (const { receipts, allowed, net, carryover } of [
    { receipts: "100", allowed: "100", net: "0", carryover: "260" },
    { receipts: "1000", allowed: "360", net: "640", carryover: "0" },
  ]) {
    const { input, sources, business, homeExpenses, indirectExpenses } = fixture(receipts);
    if (receipts === "1000") {
      business.grossReceipts = `${receipts}.00`;
      homeExpenses.grossIncomeLimit = `${receipts}.00`;
    }
    indirectExpenses.repairsAndMaintenance = "0.00";
    const result = await fillForm8829ScheduleCRenter2026Candidate(input, sources, pinned);
    expect(result.transfers.scheduleCLine29.toFixed()).toBe(receipts);
    expect(result.transfers.scheduleCLine30.toFixed()).toBe(allowed);
    expect(result.transfers.scheduleCLine31.toFixed()).toBe(net);
    const [homePdf, schedulePdf] = await Promise.all([result.form8829.save(), result.scheduleC.save()]);
    const form = inspect(homePdf);
    const schedule = inspect(schedulePdf);
    expect(form.pages).toHaveLength(1);
    expect(schedule.pages).toHaveLength(2);
    for (const saved of [form, schedule]) {
      expect(saved.subject).toBe(REVIEW_PDF_NOTICE);
      expect(saved.xfa).toBe(false);
      expect(saved.pages.every(text => text.includes(REVIEW_PDF_NOTICE))).toBe(true);
      const readback = JSON.stringify(saved);
      for (const privateValue of ["PRIVATE-", "90-1110111", "90-2220222", input.taxpayer.primary.ssn]) {
        expect(readback).not.toContain(privateValue);
      }
    }
    for (const [record, fields, expected] of [
      [form.widgets, homeFields, { line8: receipts, line36: allowed, line43: carryover, proprietor: "", ssn: "" }],
      [schedule.widgets, scheduleFields, { line1: receipts, line7: receipts, line28: "0", line29: receipts, line30: allowed,
        line31: net, formSquareFeet: "", businessSquareFeet: "", proprietor: "", ssn: "", ein: "" }],
    ] as const) {
      for (const [key, value] of Object.entries(expected)) {
        expect(record[(fields as Record<string, string>)[key]], key).toEqual([value, value, value ? [value] : []]);
      }
    }
  }
});

it("holds a false half-dollar tie and reopens exact neighboring deductions and net profit", async () => {
  const { fillForm8829ScheduleCRenter2026Candidate } = await loadCandidate();
  const { fillForm8829RenterReviewCandidate } = await import("@/pdf/mappings/2026/form-8829-candidate.js");
  const pinned = await templates();
  for (const { rent, deduction, profit, businessArea, totalArea } of [
    // At this area ratio, these three consecutive rents allocate $166,666,666,999 plus
    // .333333332, .499999999 and .666666666 respectively.
    { rent: "999999999996", deduction: "166666666999", profit: "833333333000", businessArea: 166_666_667, totalArea: 1_000_000_000 },
    { rent: "999999999997", businessArea: 166_666_667, totalArea: 1_000_000_000 },
    { rent: "999999999998", deduction: "166666667000", profit: "833333332999", businessArea: 166_666_667, totalArea: 1_000_000_000 },
    // A real half dollar is allowed and rounds up.
    { rent: "35", deduction: "4", profit: "999999999995", businessArea: 1, totalArea: 10 },
  ]) {
    const { input, sources, homeExpenses, indirectExpenses } = fixture("999999999999");
    Object.assign(homeExpenses, { areaUsedForBusiness: businessArea, totalAreaOfHome: totalArea });
    Object.assign(sources.renter.floorArea, { businessSquareFeet: businessArea, totalSquareFeet: totalArea });
    sources.renter.rent.amount = indirectExpenses.rent = rent;
    sources.renter.utilities.amount = indirectExpenses.utilities = "0";

    const candidate = fillForm8829ScheduleCRenter2026Candidate(input, sources, pinned);
    if (deduction === undefined) {
      const mismatch = /Form 8829 renter line 24.*exact whole-dollar rounding/iu;
      await expect.soft(candidate.then(() => true)).rejects.toThrow(mismatch);
      await expect.soft(fillForm8829RenterReviewCandidate(sources.renter, pinned.form8829).then(() => true)).rejects.toThrow(mismatch);
      continue;
    }

    const result = await candidate;
    const home = inspect(await result.form8829.save());
    const schedule = inspect(await result.scheduleC.save());
    expect(home.widgets[homeFields.line24]).toEqual([deduction, deduction, [deduction]]);
    expect(home.widgets[homeFields.line36]).toEqual([deduction, deduction, [deduction]]);
    expect(schedule.widgets[scheduleFields.line30]).toEqual([deduction, deduction, [deduction]]);
    expect(schedule.widgets[scheduleFields.line31]).toEqual([profit, profit, [profit]]);
  }
});

it("holds incomplete, stale or unsupported business and rental originals", async () => {
  const { fillForm8829ScheduleCRenter2026Candidate } = await loadCandidate();
  const pinned = await templates();
  const changes: Array<(data: ReturnType<typeof fixture>) => void> = [
    ({ sources }) => { sources.original1099Nec.currentOriginalConfirmed = false; },
    ({ sources }) => { sources.original1099Nec.payerTin = "90-1110112"; },
    ({ sources }) => { sources.original1099Nec.recipientSsn = "900-70-3118"; },
    ({ sources }) => { sources.original1099Nec.nonemployeeCompensation = "101"; },
    ({ sources }) => { sources.original1099Nec.completeBusinessReceiptsConfirmed = false; },
    ({ sources }) => { sources.original1099Nec.noSeparateBusinessExpensesConfirmed = false; },
    ({ sources }) => { sources.renter.scheduleCLine29.amount = "400"; },
    ({ sources }) => { sources.renter.rent.amount = "2999"; },
    ({ sources }) => { sources.renter.floorArea.businessSquareFeet = 200; },
    ({ sources }) => { sources.renter.utilities.taxYear = 2025; },
    ({ input }) => { input.form1099Nec[0].taxYear = 2025; },
    ({ input }) => { input.form1099Nec.push({ ...input.form1099Nec[0] }); },
    ({ input }) => { input.form1099Nec[0].accountHolder = "spouse"; },
    ({ home }) => { home.method = "simplified"; },
    ({ home }) => { home.actualAmount = "1"; },
    ({ homeExpenses }) => { homeExpenses.grossIncomeLimit = "400"; },
    ({ homeExpenses }) => { homeExpenses.priorYearOperatingExpensesCarryover = "1"; },
    ({ business }) => { business.grossReceipts = "300"; },
    ({ business }) => { business.otherIncome = "1"; },
  ];
  for (const change of changes) {
    const data = fixture();
    change(data);
    await expect(fillForm8829ScheduleCRenter2026Candidate(data.input, data.sources, pinned).then(() => true)).rejects.toThrow(/Form 8829|Schedule C/i);
  }
});

it("holds unpinned blanks and keeps the numeric pair out of export registration", async () => {
  const { fillForm8829ScheduleCRenter2026Candidate } = await loadCandidate();
  const pinned = await templates();
  const { input, sources } = fixture();
  const changed = Buffer.from(pinned.form8829);
  changed[changed.length - 1] ^= 1;
  await expect(fillForm8829ScheduleCRenter2026Candidate(input, sources, { ...pinned, form8829: changed })).rejects.toThrow(/revision/i);
  await expect(fillForm8829ScheduleCRenter2026Candidate(input, sources, { ...pinned, scheduleC: pinned.form8829 })).rejects.toThrow(/revision/i);
  expect(Object.hasOwn(REVIEW_TEMPLATE_PACKS, 2026)).toBe(false);
  expect(PDF_MAPPING_PACKS[2026]).toMatchObject({ reviewAvailable: false, filingQualified: false });
  expect(() => assertReviewTemplateBytes("f8829.pdf", pinned.form8829, 2026)).toThrow(/No qualified review/iu);
  expect(() => assertReviewTemplateBytes("f1040sc.pdf", pinned.scheduleC, 2026)).toThrow(/No qualified review/iu);
  expect(() => assertPdfExportAllowed(2026, 2026, "review")).toThrow(/No qualified review/iu);
  expect(() => assertPdfExportAllowed(2026, 2026, "filing")).toThrow(/unavailable/iu);
});
