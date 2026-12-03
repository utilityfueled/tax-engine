/** Fictional 2025 full-year resident's bank and employer originals. */
import { confirmGuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { confirmGuidedOhioPaymentFacts } from "@/lib/guided-ohio-payment-facts";
import { confirmGuidedOhioReturnHeaderSources } from "@/lib/guided-ohio-return-header-sources";
import { confirmGuidedW2StateLocalSources } from "@/lib/guided-w2-state-local-facts";
import { TaxYearInputSchema } from "@/models/inputs";
import { completeInterestSource } from "../guided-interview/complete-facts";
import { ordinaryW2PaperFacts } from "../guided-interview/ordinary-w2-paper";
import { required } from "./guided-oh-resident-credit-complete";
import { ohioPrivateW2Guided } from "./oh-private-w2-guided";
import { confirmCurrentOhioWorkspaceOriginals } from "./oh-workspace-actual-originals";

export const ohioBankCopy2 = { firstName: "Jordan", middleInitial: "A", lastName: "Example", ssn: "111-22-3333", employerEin: "90-7000612",
  ohioEmployerID: "071004129", wages: "35000", federalWithheld: "2000", stateWages: "35000", stateWithheld: "600",
  street: "PO Box 761", apartment: "", city: "Columbus", state: "OH", zip: "43216", telephone: "6145550174", confirmed: true };

export function ohioPrivateBankGuided(interest: string, amountDue: string | null, wages = "35000", withholding = "600") {
  const state = ohioPrivateW2Guided(undefined, withholding);
  const oldHeader = required(state.sectionData["state-return"]?.ohioReturnHeaderSources);
  state.sectionData["state-return"] = { stateEstimatedPayments: [], additionalStateWithholding: "" };
  const entry = required(state.sectionData["income-w2"]?.entries[0]);
  const copy2 = required(entry.stateLocalSources);
  Object.assign(entry, { wages, stateWages: wages, socialSecurityWages: wages, medicareWages: wages });
  required(copy2.stateRows[0]).wages = wages;
  entry.stateLocalSources = confirmGuidedW2StateLocalSources(required(buildGuidedW2SourceContext(state)), 0, copy2);
  state.segmentation.incomeTypes.push("investments");
  state.sectionData["income-investments"] = { interestEntries: [{ ...completeInterestSource, interestIncome: interest }], brokerageEntries: [], dividendEntries: [] };
  state.sectionData.review = { scheduleBPartThreeByYear: { 2025: { hasForeignAccounts: false, hasForeignTrust: false } } };
  confirmCurrentOhioWorkspaceOriginals(state);
  const input = TaxYearInputSchema.parse(required(buildTaxInputFromGuidedData(state)));
  const data = state.sectionData["state-return"];
  const payments = required(data.ohioPayments);
  data.ohioPayments = confirmGuidedOhioPaymentFacts(input, { ...payments,
    currentTiming: amountDue === null ? { kind: "expected", asOfDate: "2026-12-03", expectedDate: "2026-12-03" } : payments.currentTiming,
    remainingTaxPayment: amountDue === null ? payments.remainingTaxPayment : { status: "expected_payment", sourceReference: "Original account and April payment plan",
      sourceFactsConfirmed: true, date: "2026-04-15", amountAppliedToTax: amountDue } });
  data.ohioReturnHeaderSources = confirmGuidedOhioReturnHeaderSources(input, oldHeader, data.ohioResidency, data.ohioPayments);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, { ...ordinaryW2PaperFacts(2025), ordinaryReturnConfirmed: null,
    bankInterestReturnConfirmed: true, bankStatementReference: "Fictional bank original", noScheduleBTriggersConfirmed: true });
  return state;
}
