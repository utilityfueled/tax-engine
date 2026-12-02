import {RetirementEvidence, RetirementStatement} from "@/engine/forms/ordinary-retirement-benefits";
import {d} from "@/utils/decimal";
import type {GuidedFlowState} from "./guided-interview-flow";
import {isStartedSocialSecurity, socialSecurityEntries} from "./guided-social-security-facts";

export interface GuidedRetirementEvidence {
  recipientSsn?:string;
  medicarePremiums?:string;
  retirementOnlyConfirmed?:boolean | null;
  noOtherItemsConfirmed?:boolean | null;
}

export function hasGuidedRetirementBenefits(state:GuidedFlowState) {
  const types = state.segmentation.incomeTypes;
  return state.segmentation.filingStatus==="single" && types.length===2 &&
    types.includes("w2-wages") && types.includes("social-security") && state.segmentation.lifeEvents.every(e=>e==="additional-deductions");
}

export function readRetirementBenefit(state:GuidedFlowState, draft:GuidedRetirementEvidence | undefined,
  canonical:readonly {recipient?:string;netBenefits?:string;federalWithheld?:string}[] | undefined) {
  const section=state.sectionData["income-social-security"];
  const entries=socialSecurityEntries(section).filter(isStartedSocialSecurity);
  if (!section || entries.length!==1 || canonical?.length!==1 || section.residentTreatmentConfirmed!==true || section.sourceFactsConfirmed!==true ||
      !section.puertoRicoIncomeExclusion?.trim() || !section.americanSamoaIncomeExclusion?.trim() ||
      !d(section.puertoRicoIncomeExclusion).isZero() || !d(section.americanSamoaIncomeExclusion).isZero() ||
      section.lumpSumMethod || section.earlierYears?.length || section.currentYearExclusionsAdjustments?.trim()) {
    throw new Error("Check one current-year U.S. Social Security retirement statement and the benefit worksheet.");
  }
  const entry = entries[0];
  const statement=RetirementStatement.parse({...entry,
    ...Object.fromEntries(["benefitsPaid","benefitsRepaid","netBenefits","federalWithheld","priorYearBenefitsAmount"].flatMap(k => {
      const value=entry[k as keyof typeof entry]; return typeof value==="string" && value.trim() ? [[k,value.replaceAll(",","")]] : [];
    })), priorYearBenefitsAmount:entry.priorYearBenefitsAmount?.trim().replaceAll(",","") || undefined,
  });
  if (statement.recipient!==canonical[0].recipient || !d(statement.netBenefits).eq(canonical[0].netBenefits ?? "") ||
      !d(statement.federalWithheld).eq(canonical[0].federalWithheld ?? "")) throw new Error("Reconcile the original benefit amounts and beneficiary.");
  return {statement,evidence:RetirementEvidence.parse(draft)};
}
