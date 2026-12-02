import { HomeownerEvidence, HomeownerRecords } from "@/engine/forms/ordinary-w2-homeowner";
import type { buildTaxInputFromGuidedData } from "./guided-interview-bridge";
import type { GuidedFlowState } from "./guided-interview-flow";
import { parseGuidedCurrency } from "./guided-currency";

export interface GuidedHomeownerEvidence {
  borrowerName?: string; borrowerTinLast4?: string; propertyAddress?: string; propertyTaxRecordReference?: string;
  taxingAuthority?: string; paidDate?: string; paidAmount?: string;
  soleOwnerAndAssessmentConfirmed?: boolean | null; paidFromOwnFundsConfirmed?: boolean | null;
  allPayrollWithholdingReconciled?: boolean | null; eligiblePropertyTaxConfirmed?: boolean | null; onlyHomeownerItemsConfirmed?: boolean | null;
}
export function hasGuidedHomeowner(state: GuidedFlowState) {
  const details = state.sectionData.deductions;
  return details?.method === "itemized" && Boolean(details.mortgageEntries?.length);
}
export function readGuidedHomeowner(state: GuidedFlowState, proof: GuidedHomeownerEvidence | undefined,
  input: ReturnType<typeof buildTaxInputFromGuidedData>) {
  const details = state.sectionData.deductions;
  const statement = details?.mortgageEntries?.[0];
  if (state.segmentation.filingStatus !== "single" || state.segmentation.incomeTypes.length !== 1 ||
      state.segmentation.incomeTypes[0] !== "w2-wages" || state.segmentation.lifeEvents.some(event => event !== "bought-home") ||
      details?.method !== "itemized" || details.mortgageEntries?.length !== 1 || !statement?.sourceFactsConfirmed ||
      statement.mortgageAcquisitionDate !== null || !statement.propertyTaxPaid?.trim() || input?.form1098?.length !== 1 ||
      !input.mortgageInterestWorksheet || !details.mortgageWorksheet?.sourceFactsConfirmed ||
      input.w2s.some(w2 => w2.stateLocalSources !== undefined) || details.unreportedMortgage ||
      Object.entries(input.scheduleA ?? {}).some(([key, value]) => key !== "realEstateTaxes" &&
        (typeof value !== "string" || !/^0+(?:\.0+)?$/u.test(value)))) {
    throw new Error("Check the original W-2 state taxes, one Form 1098 and the completed annual loan worksheet.");
  }
  if (!proof?.soleOwnerAndAssessmentConfirmed || !proof.paidFromOwnFundsConfirmed || !proof.allPayrollWithholdingReconciled) {
    throw new Error("Confirm sole ownership and assessment, payment with your own funds, and all W-2 payroll withholding before preparing Schedule A.");
  }
  const directPropertyTax = parseGuidedCurrency(details.realEstateTaxes).toFixed();
  return { records: HomeownerRecords.parse({ statement:input.form1098[0], worksheet:input.mortgageInterestWorksheet, directPropertyTax }),
    evidence: HomeownerEvidence.parse(proof) };
}
