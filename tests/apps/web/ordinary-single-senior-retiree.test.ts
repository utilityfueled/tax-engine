/** Spec: spec/federal/ordinary-single-senior-retiree-paper.yaml */
import assert from "node:assert/strict";
import { expect, it } from "vitest";
import type { WorkspaceDocumentRecord } from "@tax-engine/contracts";
import { calculateOrdinarySeniorRetiree } from "@/engine/forms/ordinary-single-senior-retiree";
import { ordinaryW2Interview } from "../../guided-interview/ordinary-w2-paper";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";

function taxpayer() {
  const state = ordinaryW2Interview(2025);
  const personal = state.sectionData["personal-info"];
  assert.ok(personal);
  Object.assign(personal, { dateOfBirth: "1958-02-05", employmentValidSsnIssuedByDueDate: true });
  const input = buildTaxInputFromGuidedData(state);
  assert.ok(input);
  const { stateResidency, ...taxpayer } = input.taxpayer;
  return { ...taxpayer, stateResidency: stateResidency ?? undefined };
}

function input(pension = "31000", benefits = "18000") {
  return {
    taxpayer: taxpayer(),
    pension: {
      statement: { taxYear: 2025 as const, payer: "Employer Pension", payerTin: "12-3456789", accountReference: "Account 123",
        accountHolder: "primary" as const, distributionCode: "7" as const, iraSepSimple: false as const, taxableAmountNotDetermined: false as const,
        grossDistribution: pension, taxableAmount: pension, federalWithheld: "1500", employeeContributions: "0",
        capitalGainIncluded: "0", netUnrealizedAppreciation: "0", otherSourceAmount: "0", inPlanRothRolloverAmount: "0" },
      evidence: { recipientName: "Jordan A Example", recipientTinLast4: "3333", sourceReference: "Employer annual pension",
        firstPaymentDate: "2025-01-02", lastPaymentDate: "2025-12-01", ownPeriodicEmployerPensionConfirmed: true as const,
        noAfterTaxInvestmentOrRolloverConfirmed: true as const, otherBoxesAndItemsConfirmed: true as const,
        copyBDelivery: "local-copy-b" as const, copyBSha256: "a".repeat(64) },
    },
    retirement: {
      statement: { sourceType: "ssa-1099" as const, sourceTaxYear: "2025" as const, accountReference: "SSA annual retirement",
        beneficiaryRole: "primary" as const, recipient: "Jordan A Example", beneficiaryTaxIdLast4: "3333", benefitsPaid: benefits,
        benefitsRepaid: "0", netBenefits: benefits, federalWithheld: "300", priorYearBenefits: false as const, sourceFactsConfirmed: true as const },
      evidence: { recipientSsn: "111-22-3333", medicarePremiums: "0", retirementOnlyConfirmed: true as const, noOtherItemsConfirmed: true as const },
    },
    schedule1A: { sourceTaxYear: 2025 as const, sourceReference: "Return MAGI worksheet", sourceFactsConfirmed: true as const,
      allSourcesIncluded: true as const, excludedPuertoRicoIncome: "0", form4563Exclusion: "0", employeeTips: [] as [],
      businessTips: [] as [], overtime: [] as [], vehicleLoans: [] as [], seniorOwners: ["primary"] as ["primary"], primarySsnEligible: true as const },
    standardFacts: { primaryBlind: false as const, primaryCanBeClaimedAsDependent: false as const, primaryDeathDate: null,
      nonresidentAlien: false as const, dualStatusAlien: false as const, shortTaxYear: false as const },
    observedThrough: "2026-12-03",
  };
}

it("uses the final 2025 table and reports the ordinary pension, taxable Social Security and refund", () => {
  const { form1040, senior } = calculateOrdinarySeniorRetiree(input());
  expect(form1040.lines).toMatchObject({
    "5b": "31000", "6a": "18000", "6b": "9600", "9": "40600", "11a": "40600", "11b": "40600", "12e": "17750",
    "13b": "6000", "14": "23750", "15": "16850", "16": "1787", "24": "1787", "25b": "1800",
    "25d": "1800", "33": "1800", "34": "13", "35a": "13",
  });
  expect(form1040.lines).not.toHaveProperty("5a");
  expect(form1040.lines).not.toHaveProperty("1z");
  expect(senior.allowed.toFixed()).toBe("6000");
});

it("reports a small balance due after adding withholding before rounding", () => {
  const sources = input();
  const { form1040 } = calculateOrdinarySeniorRetiree({
    ...sources,
    pension: { ...sources.pension, statement: { ...sources.pension.statement, federalWithheld: "1500.49" } },
    retirement: { ...sources.retirement, statement: { ...sources.retirement.statement, federalWithheld: "100.49" } },
  });
  expect(form1040.lines).toMatchObject({ "25b": "1601", "25d": "1601", "33": "1601", "37": "186" });
  expect(form1040.lines["35a"]).toBeUndefined();
});

it("uses the 85% taxable benefit cap and calculates the senior phaseout on taxable benefits", () => {
  const { form1040, senior } = calculateOrdinarySeniorRetiree(input("52100", "30000"));
  expect(form1040.lines).toMatchObject({ "6b": "25500", "11b": "77600", "13b": "5844" });
  expect(senior.reduction.toFixed()).toBe("156");
});

it("uses the whole dollars reported for pension and benefits on the retained worksheet", () => {
  const { form1040 } = calculateOrdinarySeniorRetiree(input("40000.49", "24116.49"));
  expect(form1040.lines).toMatchObject({ "5b": "40000", "6a": "24116", "6b": "19849", "15": "36099", "16": "4091" });
});

it("holds the existing retirement copy after a second source document is added", async () => {
  const { workspaceMatchesSeniorRetireeOriginal } = await import("@/lib/guided-single-senior-retiree");
  const ssa: WorkspaceDocumentRecord = {
    id: "ssa-original", name: "SSA-1099.pdf", size: 100, uploadedAt: "2026-01-31T00:00:00Z", taxYear: 2025,
    kind: "ssa-1099", coverage: "supported", label: "SSA-1099", notes: "", matchedFixtureId: null, seededFactIds: [],
  };
  const workspace = { returnSummary: { targetTaxYear: 2025 }, documents: [ssa] };
  expect(workspaceMatchesSeniorRetireeOriginal(workspace, ssa.id)).toBe(true);
  const added = { ...ssa, id: "another-statement", kind: "w2" as const, name: "W-2.pdf" };
  expect(workspaceMatchesSeniorRetireeOriginal({ ...workspace, documents: [...workspace.documents, added] }, ssa.id)).toBe(false);
  expect(workspaceMatchesSeniorRetireeOriginal({ ...workspace, documents: [added] }, ssa.id)).toBe(false);
});

it("asks the taxpayer to attach the pension original before validating its remaining facts", async () => {
  const { confirmSingleSeniorRetiree } = await import("@/lib/guided-single-senior-retiree");
  const state = ordinaryW2Interview(2025);
  state.segmentation.incomeTypes = ["retirement", "social-security"];
  state.segmentation.lifeEvents = ["additional-deductions"];
  const workspace = { returnSummary: { targetTaxYear: 2025 }, documents: [] };
  await expect(confirmSingleSeniorRetiree(state, { pension: {} }, workspace, "retiree-cache"))
    .rejects.toThrow("Attach your original Form 1099-R Copy B PDF again before confirming both statements.");
});

it("holds unsupported years, unknown withholding, and a missing original statement identity", () => {
  const known = input();
  expect(() => calculateOrdinarySeniorRetiree({ ...known, taxpayer: { ...known.taxpayer, taxYear: 2026 } })).toThrow();
  expect(() => calculateOrdinarySeniorRetiree({ ...known, pension: { ...known.pension, evidence: { ...known.pension.evidence, copyBSha256: undefined } } })).toThrow();
  expect(() => calculateOrdinarySeniorRetiree({ ...known, retirement: { ...known.retirement,
    statement: { ...known.retirement.statement, federalWithheld: "" } } })).toThrow();
});

it("prints the tax and withholding on official Form 1040 and the enhanced deduction on Schedule 1-A", async () => {
  const { readFile } = await import("node:fs/promises");
  const { prepareSingleSeniorRetireePaperForms } = await import("@/pdf/ordinary-w2-paper-1040");
  const { printed1040Amount, printedRows } = await import("../../pdf/printed-page-text");
  const sources = input();
  const { address } = sources.taxpayer;
  const packet = await prepareSingleSeniorRetireePaperForms({
    sources, template: await readFile("forms/blank/2025/f1040.pdf"), schedule1ATemplate: await readFile("forms/blank/2025/f1040s1a.pdf"),
    paper: { ...address, taxYear: 2025, firstName: "Jordan", middleInitial: "A", lastName: "Example", ssn: "111223333", occupation: "Retired",
      usMainHomeMoreThanHalfYear: true, digitalAssetAnswer: false, presidentialElectionFund: false, thirdPartyDesignee: false,
      ipPinAssigned: false, selfPrepared: true },
    refundWithoutBank: { taxYear: 2025, refundAmount: "13", confirmed: true },
  });
  const [front, back] = await printedRows(packet.form1040, [1, 2]);
  for (const [line, amount] of [["5b", "31000"], ["6b", "9600"], ["9", "40600"]]) expect(printed1040Amount(front, line)).toBe(amount);
  for (const [line, amount] of [["12e", "17750"], ["13b", "6000"], ["16", "1787"], ["25d", "1800"], ["35a", "13"]]) {
    expect(printed1040Amount(back, line)).toBe(amount);
  }
  const withholdingLabel = back.find(item => item.str.trim() === "25b");
  assert.ok(withholdingLabel);
  expect(back.find(item => item.transform[4] > 407 && item.transform[4] < 480 &&
    Math.abs(item.transform[5] - withholdingLabel.transform[5]) < 3)?.str.trim()).toBe("1800");
  expect(printed1040Amount(front, "1z")).toBe("");
  const pensionGrossLabel = front.find(item => item.str.trim() === "5a" && item.transform[4] >= 230 && item.transform[4] < 244);
  assert.ok(pensionGrossLabel);
  expect(front.filter(item => item.transform[4] >= 252 && item.transform[4] < 321 &&
    Math.abs(item.transform[5] - pensionGrossLabel.transform[5]) < 3).map(item => item.str.trim()).join("")).toBe("");
  const [schedule] = await printedRows(packet.schedule1A, [2]);
  expect(schedule.filter(item => item.str.trim() === "6000")).toHaveLength(4);
  const [worksheet] = await printedRows(packet.benefitsWorksheet, [1]);
  expect(worksheet.some(item => item.str.includes("Keep for your records"))).toBe(true);
});
