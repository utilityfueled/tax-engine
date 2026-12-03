/** Spec: state/oh-sd-100-district-register.yaml#senior-retiree-district-confirmation. */
import { createHash } from "node:crypto";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { afterEach, expect, it, vi } from "vitest";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { parseGuidedFlowState, updateSectionData, validateSection } from "@/lib/guided-interview-flow";
import { confirmGuidedOhioResidencyFacts } from "@/lib/guided-ohio-residency-facts";
import { confirmOhioSeniorRetireeDistrict, readOhioSeniorRetireeDistrict } from "@/lib/guided-ohio-senior-retiree-district";
import {
  confirmOhioSeniorRetireeIncomeTax, readOhioSeniorRetireeIncomeTax,
} from "@/lib/guided-ohio-senior-retiree-income-tax";
import { confirmOhioSeniorRetireeSettlement, readOhioSeniorRetireeSettlement } from "@/lib/guided-ohio-senior-retiree-settlement";
import { TaxYearInputSchema } from "@/models/inputs";
import { guidedOhioCohort } from "../../fixtures/guided-oh-sd-100-district-register";
import { required } from "../../fixtures/guided-oh-school-district-complete";
import { retireeFixture } from "../../fixtures/oh-sd-100-non-wage-income";
import { completeSocialSecuritySource, completeSocialSecurityTreatment } from "../../guided-interview/complete-facts";

const federal = vi.hoisted(() => {
  const proof = {
    confirmation: "fictional-current-federal-proof",
    paper: { ssn: "111220302" },
    sources: { taxpayer: { primary: { dateOfBirth: "1956-01-15" } }, retirement: { evidence: { medicarePremiums: "2220" } } },
    result: { form1040: { lines: { "5b": "31000", "6b": "9600", "11a": "40600" } } },
  };
  return { proof, read: vi.fn().mockReturnValue(proof), originals: vi.fn().mockResolvedValue(proof) };
});
vi.mock("@/lib/guided-single-senior-retiree", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/guided-single-senior-retiree")>(),
  readConfirmedSingleSeniorRetiree: federal.read,
  readConfirmedSingleSeniorRetireeFacts: federal.read,
  readConfirmedSingleSeniorRetireeOriginals: federal.originals,
}));
const workspace = {} as ReturnWorkspaceRecord;
const draft = {
  districtCode: "2301", districtName: "Amanda-Clearcreek LSD", county: "Fairfield",
  lookupDate: "2026-03-01", sourceReference: "Fictional saved 2025 Finder result", domicileAddressConfirmed: true,
};

function returnWithDomicile() {
  const actual = retireeFixture({
    code: "2301", name: "Amanda-Clearcreek LSD", city: "Amanda", zip: "43102",
  }, "31000");
  actual.taxpayer.primary.dateOfBirth = "1956-01-15";
  const pension = required(actual.form1099R?.[0]);
  delete pension.state;
  delete pension.stateWithheld;
  const { state } = guidedOhioCohort(actual);
  state.segmentation.incomeTypes.push("social-security");
  state.sectionData["income-social-security"] = {
    ...completeSocialSecurityTreatment,
    netBenefits: "", federalWithheld: "",
    entries: [{ ...completeSocialSecuritySource, recipient: "Avery School", beneficiaryTaxIdLast4: "0302",
      benefitsPaid: "18000", netBenefits: "18000", federalWithheld: "300" }],
  };
  const data = required(state.sectionData["state-return"]);
  delete data.ohioPayments;
  delete data.ohioSchoolDistrict;
  data.ohioResidency = confirmGuidedOhioResidencyFacts(TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state)), data.ohioResidency);
  return { state, data };
}

afterEach(() => vi.clearAllMocks());

it("retains the verified earned district after reopening without adding an Ohio return or payment source", async () => {
  const { state, data } = returnWithDomicile();
  const confirmed = await confirmOhioSeniorRetireeDistrict(state, workspace, "private-cache", draft);
  expect(federal.originals).toHaveBeenCalledWith(state, workspace, "private-cache");
  const updated = updateSectionData(state, "state-return", { ...data, ohioSeniorRetireeDistrict: confirmed });
  const reopened = required(parseGuidedFlowState(JSON.stringify(updated)));
  expect(readOhioSeniorRetireeDistrict(reopened, workspace)).toEqual({
    districtCode: "2301", districtName: "Amanda-Clearcreek LSD", earnedIncomeBase: "0",
  });
  expect(reopened.sectionData["state-return"]?.ohioPayments).toBeUndefined();
  expect(reopened.sectionData["state-return"]?.ohioSchoolDistrict).toBeUndefined();
  expect(buildTaxInputFromGuidedData(reopened)).toEqual(buildTaxInputFromGuidedData(state));
});

it.each([
  { ...draft, districtCode: "0909", districtName: "Talawanda CSD", county: "Butler" },
  { ...draft, districtCode: "9998" },
  { ...draft, county: "Wayne" },
  { ...draft, lookupDate: "2026-02-30" },
  { ...draft, domicileAddressConfirmed: false },
])("holds the unmatched or unconfirmed Finder source $districtCode $county $lookupDate", async entered => {
  const { state } = returnWithDomicile();
  await expect(confirmOhioSeniorRetireeDistrict(state, workspace, "private-cache", entered)).rejects.toThrow();
  expect(federal.originals).not.toHaveBeenCalled();
});

it("holds when current authorized originals, year or domicile no longer match", async () => {
  const { state, data } = returnWithDomicile();
  const confirmed = await confirmOhioSeniorRetireeDistrict(state, workspace, "private-cache", draft);
  state.sectionData["state-return"] = { ...data, ohioSeniorRetireeDistrict: confirmed };
  federal.read.mockReturnValueOnce(null);
  expect(readOhioSeniorRetireeDistrict(state, workspace)).toBeNull();
  federal.read.mockReturnValueOnce({ confirmation: "changed-federal-original" });
  expect(readOhioSeniorRetireeDistrict(state, workspace)).toBeNull();
  expect(readOhioSeniorRetireeDistrict({ ...state, taxYear: 2026 }, workspace)).toBeNull();
  required(state.sectionData["personal-info"]).addressLine1 = "Another home";
  expect(readOhioSeniorRetireeDistrict(state, workspace)).toBeNull();
});

it("does not confirm without the cached originals", async () => {
  const { state } = returnWithDomicile();
  federal.originals.mockRejectedValueOnce(new Error("Restore both original retirement statements in this browser."));
  await expect(confirmOhioSeniorRetireeDistrict(state, workspace, null, draft)).rejects.toThrow(/Restore both/);
});

const ohioCreditFacts = {
  pensionOnAccountOfRetirement: true,
  priorLumpSumRetirementCredit: false,
  priorLumpSumDistributionCredit: false,
  otherOhioAdjustmentsOrCredits: false,
  onlyUnreimbursedSsaMedicare: true,
};

/** Spec: state/oh-ordinary-senior-retiree-calculation.yaml. */
it("saves and reopens current Ohio income tax without creating payments or a filing packet", async () => {
  const { state, data } = returnWithDomicile();
  const confirmed = await confirmOhioSeniorRetireeDistrict(state, workspace, "private-cache", draft);
  const withDistrict = updateSectionData(state, "state-return", { ...data, ohioSeniorRetireeDistrict: confirmed });
  const incomeTax = await confirmOhioSeniorRetireeIncomeTax(withDistrict, workspace, "private-cache", ohioCreditFacts);
  const updated = updateSectionData(withDistrict, "state-return", {
    ...data, ohioSeniorRetireeDistrict: { ...confirmed, incomeTax },
  });
  const reopened = required(parseGuidedFlowState(JSON.stringify(updated)));
  const result = await readOhioSeniorRetireeIncomeTax(reopened, workspace, "private-cache");
  expect(result?.lines.taxAfterCredits.toFixed()).toBe("142");
  expect(federal.originals).toHaveBeenCalledWith(reopened, workspace, "private-cache");
  expect(reopened.sectionData["state-return"]?.ohioPayments).toBeUndefined();
  expect(reopened.sectionData["state-return"]?.ohioSchoolDistrict).toBeUndefined();
  expect(reopened.sectionData["state-return"]?.ohioReturnHeaderSources).toBeUndefined();
  expect(buildTaxInputFromGuidedData(reopened)).toEqual(buildTaxInputFromGuidedData(state));

  federal.originals.mockRejectedValueOnce(new Error("Restore both original retirement statements in this browser."));
  expect(await readOhioSeniorRetireeIncomeTax(reopened, workspace, null)).toBeNull();
  const saved = required(reopened.sectionData["state-return"]?.ohioSeniorRetireeDistrict);
  required(saved.incomeTax).priorLumpSumDistributionCredit = true;
  expect(await readOhioSeniorRetireeIncomeTax(reopened, workspace, "private-cache")).toBeNull();
  saved.incomeTax = incomeTax;
  saved.sourceReference = "Changed district evidence";
  expect(await readOhioSeniorRetireeIncomeTax(reopened, workspace, "private-cache")).toBeNull();
});

it("requires current annual answers and readable originals for Ohio income tax", async () => {
  const { state, data } = returnWithDomicile();
  const confirmed = await confirmOhioSeniorRetireeDistrict(state, workspace, "private-cache", draft);
  const withDistrict = updateSectionData(state, "state-return", { ...data, ohioSeniorRetireeDistrict: confirmed });
  await expect(confirmOhioSeniorRetireeIncomeTax(withDistrict, workspace, "private-cache", {
    ...ohioCreditFacts, onlyUnreimbursedSsaMedicare: null,
  })).rejects.toThrow();

  federal.originals.mockRejectedValueOnce(new Error("Restore both original retirement statements in this browser."));
  await expect(confirmOhioSeniorRetireeIncomeTax(withDistrict, workspace, null, ohioCreditFacts)).rejects.toThrow(/Restore both/);
  await expect(confirmOhioSeniorRetireeIncomeTax(state, workspace, "private-cache", ohioCreditFacts)).rejects.toThrow(/school district/);
});


it("reopens annual account facts and holds original, account and same-day changes", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 12));
  try {
    const { state, data } = returnWithDomicile();
    const confirmed = await confirmOhioSeniorRetireeDistrict(state, workspace, "private-cache", draft);
    const withDistrict = updateSectionData(state, "state-return", { ...data, ohioSeniorRetireeDistrict: confirmed });
    const incomeTax = await confirmOhioSeniorRetireeIncomeTax(withDistrict, workspace, "private-cache", ohioCreditFacts);
    const withTax = updateSectionData(withDistrict, "state-return", { ...data, ohioSeniorRetireeDistrict: { ...confirmed, incomeTax } });
    const account = {
      sourceReference: "Fictional account activity and notices", observationDate: "2026-12-03", taxYear: "2025",
      accountOwnerLast4: "0302", estimatedPayments: "0", extensionPayments: "0", appliedPriorOverpayment: "0",
      originalReturnAndNoOtherActivityConfirmed: true, payElectronicallyWithReturn: true,
    };
    await expect(confirmOhioSeniorRetireeSettlement(withTax, workspace, "private-cache", { ...account, accountOwnerLast4: "9931" }))
      .rejects.toThrow(/last four/);
    expect(validateSection(withTax, "state-return").status).toBe("partial");
    const settlement = await confirmOhioSeniorRetireeSettlement(withTax, workspace, "private-cache", account);
    const updated = updateSectionData(withTax, "state-return", { ...data, ohioSeniorRetireeDistrict: { ...confirmed, incomeTax, settlement } });
    const reopened = required(parseGuidedFlowState(JSON.stringify(updated)));
    const current = await readOhioSeniorRetireeSettlement(reopened, workspace, "private-cache");
    expect(current.result.line22_totalAmountDue.toFixed()).toBe("148");
    expect(validateSection(reopened, "state-return").status).toBe("complete");
    expect(reopened.sectionData["state-return"]?.ohioPayments).toBeUndefined();
    expect(buildTaxInputFromGuidedData(reopened)).toEqual(buildTaxInputFromGuidedData(state));

    const conflicting = structuredClone(reopened);
    required(conflicting.sectionData["state-return"]).additionalStateWithholding = "10";
    await expect(readOhioSeniorRetireeSettlement(conflicting, workspace, "private-cache")).rejects.toThrow(/other Ohio/);
    federal.originals.mockRejectedValueOnce(new Error("Restore both retirement originals."));
    await expect(readOhioSeniorRetireeSettlement(reopened, workspace, null)).rejects.toThrow(/Restore both/);
    const change = required(reopened.sectionData["state-return"]?.ohioSeniorRetireeDistrict?.settlement);
    change.sourceReference = "Edited account record";
    await expect(readOhioSeniorRetireeSettlement(reopened, workspace, "private-cache")).rejects.toThrow(/Reconfirm/);
    change.sourceReference = settlement.sourceReference;
    vi.setSystemTime(new Date(2026, 11, 4, 12));
    await expect(readOhioSeniorRetireeSettlement(reopened, workspace, "private-cache")).rejects.toThrow(/filing day/);
  } finally {
    vi.useRealTimers();
  }
});

/** Spec: state/oh-ordinary-senior-retiree-settlement.yaml#medical-worksheet-L44. */
it("requires the current premium confirmation for a positive line 44 after reopening", async () => {
  const proof = structuredClone(federal.proof);
  proof.sources.retirement.evidence.medicarePremiums = "4000";
  federal.read.mockReturnValue(proof);
  federal.originals.mockResolvedValue(proof);
  try {
    const { state, data } = returnWithDomicile();
    const confirmed = await confirmOhioSeniorRetireeDistrict(state, workspace, "private-cache", draft);
    const withDistrict = updateSectionData(state, "state-return", { ...data, ohioSeniorRetireeDistrict: confirmed });
    const incomeTax = await confirmOhioSeniorRetireeIncomeTax(withDistrict, workspace, "private-cache", ohioCreditFacts);
    const legacyConfirmation = createHash("sha256").update(JSON.stringify([
      "2025-ohio-senior-retiree-income-tax-v1", confirmed.confirmation, proof.confirmation,
      { taxYear: 2025, dateOfBirth: "1956-01-15", federalPension: "31000", federalTaxableSocialSecurity: "9600",
        federalAgi: "40600", medicarePremiums: "4000", ...ohioCreditFacts },
    ])).digest("hex");
    const reopen = (confirmation: string | undefined) => required(parseGuidedFlowState(JSON.stringify(
      updateSectionData(withDistrict, "state-return", { ...data,
        ohioSeniorRetireeDistrict: { ...confirmed, incomeTax: { ...incomeTax, confirmation } },
      }),
    )));
    expect(await readOhioSeniorRetireeIncomeTax(reopen(legacyConfirmation), workspace, "private-cache")).toBeNull();
    const updated = await readOhioSeniorRetireeIncomeTax(reopen(incomeTax.confirmation), workspace, "private-cache");
    expect(updated?.lines.medicalDeduction.toFixed()).toBe("955");
  } finally {
    federal.read.mockReturnValue(federal.proof);
    federal.originals.mockResolvedValue(federal.proof);
  }
});
