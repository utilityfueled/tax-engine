/** Spec: state/oh-sd-100-district-register.yaml#senior-retiree-district-confirmation. */
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { afterEach, expect, it, vi } from "vitest";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { parseGuidedFlowState, updateSectionData } from "@/lib/guided-interview-flow";
import { confirmGuidedOhioResidencyFacts } from "@/lib/guided-ohio-residency-facts";
import { confirmOhioSeniorRetireeDistrict, readOhioSeniorRetireeDistrict } from "@/lib/guided-ohio-senior-retiree-district";
import { TaxYearInputSchema } from "@/models/inputs";
import { guidedOhioCohort } from "../../fixtures/guided-oh-sd-100-district-register";
import { required } from "../../fixtures/guided-oh-school-district-complete";
import { retireeFixture } from "../../fixtures/oh-sd-100-non-wage-income";
import { completeSocialSecuritySource, completeSocialSecurityTreatment } from "../../guided-interview/complete-facts";

const federal = vi.hoisted(() => ({
  read: vi.fn().mockReturnValue({ confirmation: "fictional-current-federal-proof" }),
  originals: vi.fn().mockResolvedValue({ confirmation: "fictional-current-federal-proof" }),
}));
vi.mock("@/lib/guided-single-senior-retiree", () => ({
  readConfirmedSingleSeniorRetiree: federal.read,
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
