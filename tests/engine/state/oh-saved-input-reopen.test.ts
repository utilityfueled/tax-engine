/** Spec: spec/state/oh-saved-input-reopen.yaml. */
import { expect, it } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine.js';
import { TaxYearInputSchema, type TaxYearInput } from '@/models/inputs.js';
import { OhioReturnHeaderSourcesSchema } from '@/models/ohio-return-header-sources.js';
import { moverIntoOhio, ohioMoverWithHeader } from '../../fixtures/oh-mover-official-review.js';

const lines = (input: TaxYearInput) => calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) })
  .it1040.lines.map(line => `${line.line}=${line.value.toFixed()}`);
const reopen = (input: TaxYearInput) => TaxYearInputSchema.parse(JSON.parse(JSON.stringify(input)));

/** Rebind the Ohio packets to the schema-parsed originals, as the guided confirmations do. */
function bindParsed(raw: ReturnType<typeof ohioMoverWithHeader>): TaxYearInput {
  const parsed = TaxYearInputSchema.parse(structuredClone(raw));
  const { ohioResidency, ohioPayments, ohioReturnHeaderSources, ...original } = parsed;
  if (!ohioResidency || !ohioPayments || !ohioReturnHeaderSources) throw new Error('Fictional Ohio packets required');
  ohioResidency.originalFederalSources = structuredClone(original);
  ohioPayments.originalFederalSources = structuredClone(original);
  parsed.ohioReturnHeaderSources = OhioReturnHeaderSourcesSchema.parse({ ...ohioReturnHeaderSources, originalFederalSources: structuredClone(original),
    originalOhioResidencySources: structuredClone(ohioResidency), originalOhioPaymentSources: structuredClone(ohioPayments) });
  return parsed;
}

it('reopens Ohio packets bound to the parsed input through the strict schema', () => {
  const bound = bindParsed(ohioMoverWithHeader(moverIntoOhio));
  const reopened = reopen(bound);
  expect(reopen(reopened)).toEqual(reopened);
  expect(lines(reopened)).toEqual(lines(bound));
  expect(lines(reopened)).toContain('26=54');
});

it('holds a raw pre-schema snapshot after a strict schema reopen', () => {
  const raw = ohioMoverWithHeader(moverIntoOhio);
  expect(lines(raw)).toContain('26=54');
  expect(() => lines(reopen(raw))).toThrow(/current private federal original source snapshot is missing or changed/);
});
