import type { GuidedDirectQualifiedDividendFacts } from "@/lib/guided-direct-qualified-dividend";
import type { DividendEntryData } from "@/lib/guided-interview-flow";
import { CurrencyField } from "./currency-field";
import { BooleanFact, TextFact } from "./fact-fields";

const references = [
  ["issuerName", "Corporation name"],
  ["securityIdentifier", "Stock symbol or security identifier"],
  ["lotReference", "Purchase confirmation reference"],
  ["paymentReference", "Dividend payment record reference"],
  ["positionReference", "Sale or position record reference"],
  ["relatedPaymentReference", "Record reviewed for related payments"],
] as const;

const dates = [
  ["acquiredOn", "Purchase trade date"],
  ["exDividendOn", "Ex-dividend date"],
  ["paidOn", "Dividend payment date"],
  ["heldThrough", "Sale trade date or last date observed still held"],
  ["sourceAsOfDate", "Date through which your records are complete"],
] as const;

export function DirectQualifiedDividendDetails({ entry, onChange, onStatementReferenceChange }: {
  entry: DividendEntryData;
  onChange: (facts: GuidedDirectQualifiedDividendFacts | undefined) => void;
  onStatementReferenceChange: (reference: string) => void;
}) {
  const data = entry.directQualifiedDividendFacts2026;
  const facts = data ?? {};
  const update = (patch: Partial<GuidedDirectQualifiedDividendFacts>) => onChange({ ...facts, ...patch });
  return <fieldset>
    <legend>2026 Box 1b dividend qualification</legend>
    <p className="guided-field-hint">Use your statement and trade records to identify the purchased U.S. common-stock lot that accounts for all of Box 1b.</p>
    <div className="guided-form-grid">
      <TextFact label="Original Form 1099-DIV statement reference" value={entry.originalStatementReference ?? ""} onChange={onStatementReferenceChange} />
      <CurrencyField label="Reported Box 1b amount allocated to this lot" value={facts.originalBox1bAmount ?? ""}
        onChange={originalBox1bAmount => update({ originalBox1bAmount })} />
      {references.map(([key, label]) => <TextFact key={key} label={label} value={facts[key] ?? ""} onChange={value => update({ [key]: value })} />)}
      {dates.map(([key, label]) => <TextFact key={key} label={label} type="date" value={facts[key] ?? ""} onChange={value => update({ [key]: value })} />)}
      <BooleanFact label="Had you sold this lot by the last holding date above?" value={facts.positionEnded}
        onChange={positionEnded => update({ positionEnded })} />
      <BooleanFact label="Did you buy this lot of U.S. common stock?" value={facts.singleDomesticCommonStockLotConfirmed}
        onChange={singleDomesticCommonStockLotConfirmed => update({ singleDomesticCommonStockLotConfirmed })} />
      <BooleanFact label="Does this one lot account for the entire reported Box 1b amount?" value={facts.entireBox1bAllocatedConfirmed}
        onChange={entireBox1bAllocatedConfirmed => update({ entireBox1bAllocatedConfirmed })} />
      <BooleanFact label="Can you confirm that no holding days had a reduced risk of loss, such as from hedges or options?" value={facts.noDiminishedRiskConfirmed}
        onChange={noDiminishedRiskConfirmed => update({ noDiminishedRiskConfirmed })} />
      <BooleanFact label="Were you required to make related payments on this dividend, such as on a short position?" value={facts.relatedPaymentObligation}
        onChange={relatedPaymentObligation => update({ relatedPaymentObligation })} />
      <CurrencyField label="Box 1b amount subject to related payments" hint="Enter 0 if your records show no obligation." value={facts.relatedPaymentAmount ?? ""}
        onChange={relatedPaymentAmount => update({ relatedPaymentAmount })} />
      <BooleanFact label="Did you check all of these answers against this statement and your original records?" value={facts.sourceFactsConfirmed}
        onChange={sourceFactsConfirmed => update({
          ...(sourceFactsConfirmed === true ? {
            sourceTaxYear: entry.sourceTaxYear,
            statementReference: entry.originalStatementReference,
            accountReference: entry.accountReference,
            accountHolder: entry.accountHolder === "primary" || entry.accountHolder === "spouse" ? entry.accountHolder : undefined,
          } : {}),
          sourceFactsConfirmed,
        })} />
    </div>
    {data && <button type="button" className="utility-button" onClick={() => onChange(undefined)}>Clear Box 1b qualification answers</button>}
  </fieldset>;
}
