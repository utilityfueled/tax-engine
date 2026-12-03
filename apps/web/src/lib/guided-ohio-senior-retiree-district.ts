import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { z } from "zod";
import {
  isOhio2025RegisteredDistrictName,
  lookupOhio2025RegisteredDistrict,
  ohio2025DistrictCounties,
} from "@/engine/state/oh-sd-100-district-register";
import { TaxYearInputSchema } from "@/models/inputs";
import { currentLocalCivilDate } from "@/utils/civil-date";
import { buildTaxInputFromGuidedData } from "./guided-interview-bridge";
import type { GuidedFlowState } from "./guided-interview-flow";
import type { OhioSeniorRetireeIncomeTaxDraft } from "./guided-ohio-senior-retiree-income-tax";
import type { OhioSeniorRetireeSettlementDraft } from "./guided-ohio-senior-retiree-settlement";
import { buildGuidedOhioResidencyFacts } from "./guided-ohio-residency-facts";
import { readConfirmedSingleSeniorRetiree, readConfirmedSingleSeniorRetireeFacts, readConfirmedSingleSeniorRetireeOriginals } from "./guided-single-senior-retiree";

export interface OhioSeniorRetireeDistrictDraft {
  districtCode: string;
  districtName: string;
  county: string;
  lookupDate: string;
  sourceReference: string;
  domicileAddressConfirmed: boolean | null;
  confirmation?: string;
  incomeTax?: OhioSeniorRetireeIncomeTaxDraft;
  settlement?: OhioSeniorRetireeSettlementDraft;
}

const finderEvidence = z.object({
  districtCode: z.string().trim().regex(/^\d{4}$/u),
  districtName: z.string().trim().min(1),
  county: z.string().trim().min(1),
  lookupDate: z.iso.date(),
  sourceReference: z.string().trim().min(1),
  domicileAddressConfirmed: z.literal(true),
});

type FederalDistrictProof = Pick<NonNullable<ReturnType<typeof readConfirmedSingleSeniorRetiree>>, "confirmation">;

/** Spec: state/oh-sd-100-district-register.yaml#senior-retiree-district-confirmation. */
function prepareDistrict(state: GuidedFlowState, draft: OhioSeniorRetireeDistrictDraft, federal: FederalDistrictProof | null) {
  if (!federal || state.taxYear !== 2025 || state.segmentation.stateCode !== "OH") {
    throw new Error("Confirm your 2025 federal pension and Social Security originals before confirming an Ohio district.");
  }
  const lookup = finderEvidence.safeParse(draft);
  if (!lookup.success || lookup.data.lookupDate < "2025-01-01" || lookup.data.lookupDate > currentLocalCivilDate()) {
    throw new Error("Enter and explicitly confirm your actual 2025 Finder result and lookup date.");
  }
  const { districtCode, districtName, county } = lookup.data;
  const district = lookupOhio2025RegisteredDistrict(districtCode);
  if (!district?.taxing || district.taxType !== "earned_income" || !isOhio2025RegisteredDistrictName(district, districtName) ||
      !ohio2025DistrictCounties(districtCode)?.includes(county.toUpperCase())) {
    throw new Error("Match the Finder district number, name and county to a verified 2025 earned-income district.");
  }

  const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
  const residency = buildGuidedOhioResidencyFacts(state.sectionData["state-return"]?.ohioResidency, input);
  const owner = residency.owners[0];
  const period = owner?.periods[0];
  if (input.taxpayer.address.state !== "OH" || residency.owners.length !== 1 || owner?.accountHolder !== "primary" ||
      owner.status !== "full_year_resident" || owner.periods.length !== 1 || period?.from !== "2025-01-01" ||
      period.to !== "2025-12-31" || period.domicileState !== "OH" ||
      residency.schoolDistrictStatus !== "actual_district_sources_required" ||
      residency.noBusinessIncomeConfirmed !== true || residency.allFederalSourcesIncludedConfirmed !== true) {
    throw new Error("Confirm your one actual Ohio domicile and its taxing school district for all of 2025.");
  }

  const confirmation = bytesToHex(sha256(new TextEncoder().encode(JSON.stringify([
    federal.confirmation, input.taxpayer.address, residency.sourceReference, period, lookup.data,
  ]))));
  return { confirmation, district: { districtCode, districtName: district.name, earnedIncomeBase: "0" } };
}

export async function confirmOhioSeniorRetireeDistrict(state: GuidedFlowState, workspace: ReturnWorkspaceRecord,
  cacheWorkspaceId: string | null, draft: OhioSeniorRetireeDistrictDraft): Promise<OhioSeniorRetireeDistrictDraft> {
  const prepared = prepareDistrict(state, draft, readConfirmedSingleSeniorRetiree(state, workspace));
  const originals = await readConfirmedSingleSeniorRetireeOriginals(state, workspace, cacheWorkspaceId);
  if (prepared.confirmation !== prepareDistrict(state, draft, originals).confirmation) {
    throw new Error("The current federal retirement originals changed. Confirm the district again.");
  }
  return { ...draft, confirmation: prepared.confirmation };
}

export function readOhioSeniorRetireeDistrict(state: GuidedFlowState, workspace?: ReturnWorkspaceRecord) {
  const draft = state.sectionData["state-return"]?.ohioSeniorRetireeDistrict;
  if (!draft?.confirmation) return null;
  try {
    const federal = workspace ? readConfirmedSingleSeniorRetiree(state, workspace) : readConfirmedSingleSeniorRetireeFacts(state);
    const prepared = prepareDistrict(state, draft, federal);
    return prepared.confirmation === draft.confirmation ? prepared.district : null;
  } catch {
    return null;
  }
}
