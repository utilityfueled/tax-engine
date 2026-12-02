/** Spec: state/pa-reciprocal-ohio-refund.yaml#guided-intake. Guided records for a PA resident whose employer withheld
 * Ohio tax on reciprocal wages. Blank answers stay unknown; only the explicit confirm action binds the current
 * taxpayer and W-2 originals, and it runs the engine calculator so a contradiction is shown before the return. */
import type { TaxYearInput } from '@/models/inputs';
import { PAOrdinaryReturnFactsSchema } from '@/models/pa-ordinary-return-facts';
import { PAReciprocalOhioRefundSourcesSchema, type PAReciprocalOhioRefundSources } from '@/models/pa-reciprocal-ohio-refund';
import { calculatePAReciprocalOhioRefundSources } from '@/engine/state/pa-reciprocal-ohio-refund-sources';

export type GuidedPAReciprocalOhioRefundSources = PAReciprocalOhioRefundSources;
export type GuidedPAReciprocalOhioRefundOriginal = PAReciprocalOhioRefundSources['originals'][number];

export function emptyGuidedPAReciprocalOhioRefundOriginal(): GuidedPAReciprocalOhioRefundOriginal {
  return { originalIndex: null, sourceReference: '', sourceFactsConfirmed: null, ohioWithheld: '', employeeCompensationOnlyConfirmed: null,
    ohioServicesWhilePAResidentConfirmed: null, employerOwnership: '' };
}

export function emptyGuidedPAReciprocalOhioRefundSources(): GuidedPAReciprocalOhioRefundSources {
  return { sourceTaxYear: null, sourceReference: '', sourceFactsConfirmed: null, owner: { firstName: '', lastName: '', ssn: '' }, originals: [],
    ohioRefundClaim: { sourceTaxYear: null, sourceReference: '', form: '', ohioResidency: '', status: '', filedOn: '', noOtherOhioIncomeConfirmed: null,
      reciprocityWagesDeducted: '', refundRequested: '' } };
}

/** Any edit clears the packet confirmation; retained rows are never dropped. */
export function updateGuidedPAReciprocalOhioRefundSources(data: GuidedPAReciprocalOhioRefundSources, patch: Partial<GuidedPAReciprocalOhioRefundSources>): GuidedPAReciprocalOhioRefundSources {
  return { ...data, ...patch, sourceFactsConfirmed: null };
}

/** Explicit confirmation: bind the current primary taxpayer and each proof's current W-2, then run the calculator. */
export function confirmGuidedPAReciprocalOhioRefundSources(input: TaxYearInput, draft: unknown, ordinaryFacts: unknown): PAReciprocalOhioRefundSources {
  const data = PAReciprocalOhioRefundSourcesSchema.parse(draft);
  const t = input.taxpayer.primary;
  const packet: PAReciprocalOhioRefundSources = { ...data, sourceFactsConfirmed: true, owner: { firstName: t.firstName, lastName: t.lastName, ssn: t.ssn },
    originals: data.originals.map(proof => {
      const w2 = proof.originalIndex === null ? undefined : input.w2s[proof.originalIndex];
      if (!w2) throw new Error('Choose the current W-2 for each Ohio refund record.');
      return { ...proof, originalW2: structuredClone(w2) as Record<string, unknown> };
    }) };
  const facts = PAOrdinaryReturnFactsSchema.safeParse(ordinaryFacts ?? input.paOrdinaryReturnFacts);
  if (!facts.success) throw new Error('Confirm the PA return facts first; the Ohio refund records use their as-of date.');
  calculatePAReciprocalOhioRefundSources(input, packet, facts.data.timing.asOfDate);
  return packet;
}

/** Re-run the calculator on saved records against the current originals; throws when they are stale or contradictory. */
export function buildGuidedPAReciprocalOhioRefundSources(input: TaxYearInput, packet: unknown, ordinaryFacts: unknown): PAReciprocalOhioRefundSources {
  const data = PAReciprocalOhioRefundSourcesSchema.parse(packet);
  const facts = PAOrdinaryReturnFactsSchema.parse(ordinaryFacts ?? input.paOrdinaryReturnFacts);
  calculatePAReciprocalOhioRefundSources(input, data, facts.timing.asOfDate);
  return data;
}
