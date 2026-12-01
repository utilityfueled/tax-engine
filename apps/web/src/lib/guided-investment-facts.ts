import { qofDispositionFactErrors, type QofDispositionData } from "./guided-qof-facts";
import { scheduleDSourceFactErrors, type ScheduleDSourceData } from "./guided-schedule-d-sources";
import { buildBrokerageWithholdingSource } from "./guided-brokerage-withholding";
import { calculateBrokerageWithholding } from "@/engine/forms/form-1099-b-withholding.js";
import type { BrokerageEntryData, CapitalGainTransactionData, DividendEntryData, FilingStatus, InterestEntryData, PersonalInfoData, StateReturnData } from "./guided-interview-flow";
import { parseGuidedCurrency } from "./guided-currency";
import { amountError, hasEnteredAmount, isActualDate } from "./guided-required-facts";
import { isStartedOid, oidFactErrors, type OidEntryData } from "./guided-oid-facts";
import { buildGuidedPrivateActivityFacts, type PrivateActivitySourceData } from "./guided-private-activity-facts";
import { calculateForm6251BondSources } from "@/engine/forms/form-6251-bond-sources.js";
import { Form1099IntSchema, Form1099DivSchema } from "@/models/inputs.js";
import { sumSourceMoney } from "@/utils/sum-source-money.js";
import { childElectionFactErrors, type ChildElectionData } from "./guided-child-election-facts";
import { qsbsSourceFactErrors, type QsbsSourceData } from "./guided-qsbs-sources";
import { digitalAssetFactErrors, isStartedDigitalAsset, type DigitalAssetEntryData } from "./guided-digital-asset-facts";
import { buildGuidedDirectReitDividend } from "./guided-direct-reit-dividend";
import { buildGuidedDirectQualifiedDividend } from "./guided-direct-qualified-dividend";

export interface InvestmentSourceData extends PrivateActivitySourceData {
  /** Actual original calendar year; omission stays unknown. */
  sourceTaxYear?: string;
  payerTin?: string;
  accountReference?: string;
  accountHolder?: "primary" | "spouse" | "joint" | "";
  stateTaxReporting?: "none" | "single" | "multiple" | "";
  state?: string;
  stateWithheld?: string;
}
export const interestSourceAmounts = [
  ["interestIncome", "Box 1 interest income"], ["earlyWithdrawalPenalty", "Box 2 early withdrawal penalty"], ["usSavingsBondInterest", "Box 3 Treasury and savings-bond interest"], ["federalWithheld", "Box 4 federal withholding"], ["foreignTaxPaid", "Box 6 foreign tax paid"], ["taxExemptInterest", "Box 8 tax-exempt interest"], ["privateActivityBondInterest", "Box 9 private-activity bond interest"], ["marketDiscount", "Box 10 market discount"], ["bondPremium", "Box 11 bond premium"], ["treasuryBondPremium", "Box 12 Treasury bond premium"], ["taxExemptBondPremium", "Box 13 tax-exempt bond premium"],
] as const;
export const dividendSourceAmounts = [
  ["ordinaryDividends", "Box 1a ordinary dividends"], ["qualifiedDividends", "Box 1b qualified dividends"], ["capitalGainDistributions", "Box 2a capital-gain distributions"], ["section1250Gain", "Box 2b unrecaptured section 1250 gain"], ["section1202Gain", "Box 2c section 1202 gain"], ["collectiblesGain", "Box 2d collectibles gain"], ["section897OrdinaryDividends", "Box 2e section 897 ordinary dividends"], ["section897CapitalGain", "Box 2f section 897 capital gain"], ["nondividendDistributions", "Box 3 nondividend distributions"], ["federalWithheld", "Box 4 federal withholding"], ["section199ADividends", "Box 5 section 199A dividends"], ["foreignTaxPaid", "Box 7 foreign tax paid"], ["exemptInterestDividends", "Box 12 exempt-interest dividends"], ["specifiedPrivateActivityBondInterest", "Box 13 private-activity bond dividends"],
] as const;
export type InvestmentData = { interestEntries: InterestEntryData[]; dividendEntries: DividendEntryData[]; brokerageEntries: BrokerageEntryData[]; oidEntries?: OidEntryData[]; digitalAssetEntries?: DigitalAssetEntryData[]; childElections?: ChildElectionData[]; qofDispositionFacts?: QofDispositionData; scheduleDSources?: ScheduleDSourceData; section1202Sources?: QsbsSourceData };

export function isStartedInvestment(entry: InvestmentSourceData | CapitalGainTransactionData): boolean {
  return ("directReitDividendFacts" in entry && entry.directReitDividendFacts !== undefined)
    || ("directQualifiedDividendFacts2026" in entry && entry.directQualifiedDividendFacts2026 !== undefined)
    || Object.values(entry).some(value => typeof value === "string" && value.trim() !== "");
}

function sourceIdentityErrors(entry: InvestmentSourceData, prefix: string, filingStatus: FilingStatus | null | undefined, taxYear: number | null | undefined, errors: Record<string, string>) {
  const year = entry.sourceTaxYear?.trim();
  if (!/^\d{4}$/.test(year ?? "") || (taxYear !== 2025 && taxYear !== 2026) || Number(year) !== taxYear) errors[`${prefix}-year`] = "Enter the actual investment form calendar year matching this return.";
  if (!["primary", "spouse"].includes(entry.accountHolder ?? "")) errors[`${prefix}-owner`] = "Identify the actual taxpayer owner. Joint accounts need separately established ownership allocations before this interview can calculate them.";
  if (entry.accountHolder === "spouse" && filingStatus !== "mfj") errors[`${prefix}-owner`] = "A spouse's income belongs on a joint return or their own return.";
  if (entry.stateTaxReporting === "single") {
    if (!/^[A-Z]{2}$/.test(entry.state?.trim().toUpperCase() ?? "")) errors[`${prefix}-state`] = "Enter the actual two-letter source state, not the mailing state.";
    const error = amountError(entry.stateWithheld, "state withholding");
    if (error) errors[`${prefix}-stateWithheld`] = error;
  } else if (entry.stateTaxReporting === "none") {
    if (entry.state?.trim() || (hasEnteredAmount(entry.stateWithheld) && (amountError(entry.stateWithheld, "state withholding") || !parseGuidedCurrency(entry.stateWithheld).isZero()))) errors[`${prefix}-state`] = "Reconcile the saved state amounts with the answer that no state section is reported.";
  } else errors[`${prefix}-state`] = entry.stateTaxReporting === "multiple" ? "Multiple-state source records need separate allocations; this entry cannot combine them." : "Confirm the source form's state reporting.";
}

function rejectUnsupportedAmount(value: string | undefined, key: string, message: string, errors: Record<string, string>) {
  if (hasEnteredAmount(value) && !errors[key] && !parseGuidedCurrency(value).isZero()) errors[key] = message;
}

function investmentStatementIdentity(entry: InvestmentSourceData): string | undefined {
  const formattedTin = entry.payerTin?.trim() ?? "";
  const payerTin = formattedTin.replaceAll("-", "");
  const account = entry.accountReference?.trim() ?? "";
  if (!/^(?:\d{9}|\d{2}-\d{7}|\d{3}-\d{2}-\d{4})$/.test(formattedTin) || payerTin === "000000000" || !account) return;
  // A printed mask or a short numeric reference can identify more than one account.
  const compactAccount = account.replaceAll(/[\s-]/g, "");
  if (!compactAccount || /[*•…]|\.{3}|\b(?:last (?:4|four)|ending in)\b/i.test(account) || /^(?:x{2,}\d*|\d{1,4})$/i.test(compactAccount)) return;
  return JSON.stringify([entry.sourceTaxYear?.trim(), entry.accountHolder, payerTin, account]);
}

export function investmentRowsStarted(data: InvestmentData): boolean {
  return [...data.interestEntries, ...data.dividendEntries, ...data.brokerageEntries].some(isStartedInvestment) || data.brokerageEntries.some(entry => entry.transactions.some(isStartedInvestment))
    || Boolean(data.oidEntries?.some(isStartedOid)) || Boolean(data.digitalAssetEntries?.some(isStartedDigitalAsset));
}

export function investmentFactErrors(data: InvestmentData | undefined, filingStatus?: FilingStatus | null, taxYear?: number | null, stateData?: StateReturnData, stateCode?: string | null, personal?: PersonalInfoData, qofNotApplicable = false): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!data) return errors;
  Object.assign(errors, qofDispositionFactErrors(data.qofDispositionFacts, taxYear, !qofNotApplicable && investmentRowsStarted(data)));
  Object.assign(errors, oidFactErrors(data.oidEntries, filingStatus, taxYear, stateCode, stateData));
  Object.assign(errors, digitalAssetFactErrors(data.digitalAssetEntries, filingStatus, taxYear, personal, data.brokerageEntries, stateData, stateCode, { interestEntries: data.interestEntries, oidEntries: data.oidEntries, filingStatus, taxYear, stateCode }));
  Object.assign(errors, childElectionFactErrors(data.childElections, taxYear));
  Object.assign(errors, scheduleDSourceFactErrors(data, taxYear, filingStatus, personal));
  Object.assign(errors, qsbsSourceFactErrors(data, taxYear, filingStatus, personal));
  const preferenceSourceIds = new Set<string>();
  const directReitDistributions = new Set<string>();
  const directQualifiedDistributions = new Set<string>();
  for (const [kind, entries] of [["interest", data.interestEntries], ["dividend", data.dividendEntries]] as const) {
    const statementIdentities = new Set<string>();
    entries.forEach((entry, index) => {
      if (!isStartedInvestment(entry)) return;
      const prefix = `${kind}-${index}`;
      if (!entry.payer.trim()) errors[`${prefix}-payer`] = "Enter the actual payer name from the source record.";
      sourceIdentityErrors(entry, prefix, filingStatus, taxYear, errors);
      if (!errors[`${prefix}-year`] && !errors[`${prefix}-owner`]) {
        const identity = investmentStatementIdentity(entry);
        if (identity !== undefined) {
          if (statementIdentities.has(identity)) {
            errors[`${prefix}-accountReference`] = "Two entries identify the same account for this taxpayer and year. Review the statements and keep the current one, or correct the account reference.";
          }
          statementIdentities.add(identity);
        }
      }
      const fields = kind === "interest" ? interestSourceAmounts : dividendSourceAmounts;
      const values = entry as unknown as Record<string, string | undefined>;
      for (const [field, label] of fields) {
        if (taxYear === 2026 && field === "qualifiedDividends" && !hasEnteredAmount(values[field])) continue;
        const error = amountError(values[field], label);
        if (error) errors[`${prefix}-${field}`] = error;
      }
      if (!errors[`${prefix}-foreignTaxPaid`] && parseGuidedCurrency(entry.foreignTaxPaid).gt(0) && !entry.foreignCountry?.trim()) errors[`${prefix}-foreignCountry`] = "Enter the actual foreign country or territory from the source record.";
      const unsupported = kind === "interest" ? ["marketDiscount", "bondPremium", "treasuryBondPremium", "taxExemptBondPremium"] : ["nondividendDistributions", "section897OrdinaryDividends", "section897CapitalGain"];
      for (const field of unsupported) rejectUnsupportedAmount(values[field], `${prefix}-${field}`, "This source amount needs its additional basis, bond or special-distribution worksheet; the guided calculation does not support it yet.", errors);
      const preferenceKey = kind === "interest" ? "privateActivityBondInterest" : "specifiedPrivateActivityBondInterest";
      const exemptKey = kind === "interest" ? "taxExemptInterest" : "exemptInterestDividends";
      if (!errors[`${prefix}-${preferenceKey}`] && !errors[`${prefix}-${exemptKey}`] && !errors[`${prefix}-owner`]) {
        try {
          const privateActivityBondFacts = buildGuidedPrivateActivityFacts(entry, values[preferenceKey], taxYear);
          if (privateActivityBondFacts) {
            const source = { payer: entry.payer, accountHolder: entry.accountHolder, privateActivityBondFacts,
              [preferenceKey]: parseGuidedCurrency(values[preferenceKey]).toFixed(), [exemptKey]: parseGuidedCurrency(values[exemptKey]).toFixed() };
            calculateForm6251BondSources(kind === "interest" ? [Form1099IntSchema.parse({ ...source, interestIncome: "0" })] : [],
              kind === "dividend" ? [Form1099DivSchema.parse({ ...source, ordinaryDividends: "0" })] : [], taxYear ?? 0,
              filingStatus === "mfj" ? "married_filing_jointly" : "single");
            if (preferenceSourceIds.has(privateActivityBondFacts.sourceId)) throw new Error("Duplicate bond preference source record; reconcile the original and corrected statements.");
            preferenceSourceIds.add(privateActivityBondFacts.sourceId);
          }
        } catch (error) { errors[`${prefix}-pab`] = error instanceof Error ? error.message : "Complete the actual bond preference source."; }
      }
      if (kind === "dividend") {
        for (const [part, whole] of [["qualifiedDividends", "ordinaryDividends"], ["section1250Gain", "capitalGainDistributions"], ["collectiblesGain", "capitalGainDistributions"]] as const) if (!errors[`${prefix}-${part}`] && !errors[`${prefix}-${whole}`] && parseGuidedCurrency(values[part]).gt(parseGuidedCurrency(values[whole]))) errors[`${prefix}-${part}`] = "This included distribution cannot exceed its actual source total.";
        const gainFields = ["capitalGainDistributions", "section1250Gain", "section1202Gain", "collectiblesGain"] as const;
        if (gainFields.every(field => !errors[`${prefix}-${field}`])) {
          const includedGains = [
            parseGuidedCurrency(values.section1250Gain),
            parseGuidedCurrency(values.section1202Gain),
            parseGuidedCurrency(values.collectiblesGain),
          ];
          if (includedGains.some(gain => gain.gt(0))
            && sumSourceMoney(...includedGains).gt(parseGuidedCurrency(values.capitalGainDistributions))) {
            errors[`${prefix}-capitalGainDistributions`] = "Boxes 2b, 2c and 2d cannot total more than Box 2a on this statement.";
          }
        }
        if (!errors[`${prefix}-section199ADividends`] && !errors[`${prefix}-ordinaryDividends`]) {
          try { buildGuidedDirectReitDividend(entry as DividendEntryData, taxYear, filingStatus === "mfj", directReitDistributions); }
          catch (error) { errors[`${prefix}-directReitDividendFacts`] = error instanceof Error ? error.message : "Review the original 2026 Box 5 distribution."; }
        }
        if (!errors[`${prefix}-qualifiedDividends`] && !errors[`${prefix}-ordinaryDividends`]) {
          try { buildGuidedDirectQualifiedDividend(entry as DividendEntryData, taxYear, filingStatus === "mfj", !!personal?.spouse, directQualifiedDistributions); }
          catch (error) { errors[`${prefix}-directQualifiedDividendFacts2026`] = error instanceof Error ? error.message : "Review the original 2026 Box 1b dividend records."; }
        }
      }
    });
  }
  data.brokerageEntries.forEach((entry, index) => {
    if (!isStartedInvestment(entry) && !entry.transactions.some(isStartedInvestment)) return;
    const prefix = `brokerage-${index}`;
    if (!entry.broker.trim()) errors[`${prefix}-broker`] = "Enter the actual broker name.";
    sourceIdentityErrors(entry, prefix, filingStatus, taxYear, errors);
    const withholdingError = amountError(entry.federalWithheld, "broker federal withholding");
    if (withholdingError) errors[`${prefix}-federalWithheld`] = withholdingError;
    const started = entry.transactions.filter(isStartedInvestment);
    if (!started.length && !entry.withholdingOnlyOpenShortSale) errors[`${prefix}-transactions`] = "Enter the actual transaction records, or the actual withholding-only open-short-sale source.";
    entry.transactions.forEach((transaction, row) => {
      if (!isStartedInvestment(transaction)) return;
      const tx = `${prefix}-${row}`;
      if (!transaction.description.trim()) errors[`${tx}-description`] = "Enter the actual property description.";
      if ((!isActualDate(transaction.dateAcquired) && !["VARIOUS", "INHERITED"].includes(transaction.dateAcquired)) || (isActualDate(transaction.dateAcquired) && transaction.dateAcquired > transaction.dateSold)) errors[`${tx}-acquired`] = "Enter an actual acquisition date before sale, or the source's VARIOUS or INHERITED designation.";
      if (!isActualDate(transaction.dateSold) || (taxYear != null && !transaction.dateSold.startsWith(`${taxYear}-`))) errors[`${tx}-sold`] = "Enter the actual sale date in the return year.";
      for (const field of ["proceeds", "costBasis", "washSaleDisallowed"] as const) { const error = amountError(transaction[field], field); if (error) errors[`${tx}-${field}`] = error; }
      if (!hasEnteredAmount(transaction.adjustments)) errors[`${tx}-adjustments`] = "Enter the actual other adjustment amount, including zero.";
      else { try { parseGuidedCurrency(transaction.adjustments); } catch { errors[`${tx}-adjustments`] = "Enter a valid adjustment amount."; } }
      rejectUnsupportedAmount(transaction.adjustments, `${tx}-adjustments`, "Other capital-sale adjustments require their actual Form 8949 codes and supporting worksheet; this guided path currently supports wash-sale adjustments only.", errors);
      if (!["short", "long"].includes(transaction.holdingPeriod)) errors[`${tx}-holdingPeriod`] = "Choose the actual source holding period.";
      if (transaction.holdingPeriod === "long" && !["ordinary", "collectible", "qsbs"].includes(transaction.specialGainCharacter ?? "")) errors[`${tx}-character`] = transaction.specialGainCharacter === "other" ? "This asset needs its separate special capital-gain method; keep the actual classification saved." : "Confirm whether this actual long-term asset is ordinary capital property, a collectible or another special asset.";
      for (const field of ["basisReportedToIRS", "digitalAsset", "washSale"] as const) if (typeof transaction[field] !== "boolean") errors[`${tx}-${field}`] = "Confirm this classification from the actual transaction record.";
      if (transaction.sourceClassificationConfirmed !== true) errors[`${tx}-classification`] = "Review and confirm the actual holding period, basis reporting, digital-asset and wash-sale classifications; saved defaults are not evidence.";
      if (transaction.washSale === false && !errors[`${tx}-washSaleDisallowed`] && !parseGuidedCurrency(transaction.washSaleDisallowed).isZero()) errors[`${tx}-washSaleDisallowed`] = "Reconcile the disallowed loss with the answer that this is not a wash sale.";
    });
  });
  try {
    calculateBrokerageWithholding(data.brokerageEntries.filter(entry => isStartedInvestment(entry) || entry.transactions.some(isStartedInvestment)).map(entry => ({
      ...buildBrokerageWithholdingSource(entry), broker: entry.broker,
      accountHolder: entry.accountHolder === "primary" || entry.accountHolder === "spouse" ? entry.accountHolder : undefined,
      stateWithheld: entry.stateTaxReporting === "none" ? "0" : entry.stateWithheld,
      transactions: entry.transactions.filter(isStartedInvestment),
    })), { taxYear: taxYear ?? 0, filingStatus: filingStatus === "mfj" ? "married_filing_jointly" : "single", spousePresent: filingStatus === "mfj" });
  } catch (error) { errors["brokerage-withholding"] = error instanceof Error ? error.message : "Complete the actual brokerage withholding sources."; }
  const sources = [...data.interestEntries.map(entry => ({ ...entry, documentType: "1099-INT", payer: entry.payer })), ...data.dividendEntries.map(entry => ({ ...entry, documentType: "1099-DIV", payer: entry.payer })), ...data.brokerageEntries.map(entry => ({ ...entry, documentType: "1099-B", payer: entry.broker }))];
  for (const [index, extra] of (stateData?.additionalStateWithholdingEntries ?? []).entries()) if (sources.some(source => source.stateTaxReporting === "single" && source.state?.trim().toUpperCase() === extra.state && source.documentType === extra.documentType && source.payer.trim().toLowerCase() === extra.payer.trim().toLowerCase())) errors[`additional-withholding-${index}`] = "This payer and source form already has state withholding in investment income. Reconcile the duplicate entry before calculating.";
  return errors;
}
