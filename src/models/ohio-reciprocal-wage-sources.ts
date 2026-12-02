/** Spec: state/oh-reciprocal-wage-sources.yaml. Finite actual2025 employee originals. */
import { z } from 'zod';
const ref = z.string().trim().min(1);
const money = z.string().regex(/^\d+(?:\.\d+)?$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const year = z.number().int().min(2025).max(2026);
const holder = z.enum(['primary','spouse']);
const period = { from: date, to: date, documentDate: date };
const employerEntityOriginal = z.object({sourceId: ref,sourceTaxYear: year,employerTin: ref,employerName: ref,entityType: z.enum(['c_corporation','pass_through_20_percent_owner']),...period,notPassThroughOrPEOConfirmed: z.literal(true)}).strict();
const serviceOriginal = z.object({sourceId: ref,sourceTaxYear: year,accountHolder: holder,employerTin: ref,...period,allCompensationOrdinaryOhioEmployeeServicesConfirmed: z.literal(true),totalCompensation: money}).strict();
const payrollRows = z.array(z.object({sourceId: ref,sourceReference: ref,accountHolder: holder,sourceTaxYear: year,employerTin: ref,servicePeriodFrom: date,servicePeriodTo: date,paymentDate: date,serviceState: z.string().regex(/^[A-Z]{2}$/),wages: money,ohioWithheld: money}).strict()).min(1);
export const OhioReciprocalWageSourcesSchema = z.object({
  sourceTaxYear: year, sourceReference: ref, sourceFactsConfirmed: z.literal(true),
  allIncomeOriginalsIncludedConfirmed: z.literal(true), noOtherIncomeOrAdjustmentsConfirmed: z.literal(true), noSpecialCompensationConfirmed: z.literal(true),
  accountHolder: holder, originalTaxpayer: z.object({firstName: ref,lastName: ref,ssn: ref}).strict(),
  w2Index: z.literal(0), originalW2: z.record(z.string(),z.unknown()),
  domicileOriginal: z.object({sourceId: ref,sourceTaxYear: year,accountHolder: holder,name: ref,ssn: ref,...period,domicileState: z.string().regex(/^[A-Z]{2}$/),completeYearDomicileConfirmed: z.literal(true)}).strict(),
  employerEntityOriginal,
  serviceOriginal,
  payrollRows,
}).strict();
export type OhioReciprocalWageSources = z.infer<typeof OhioReciprocalWageSourcesSchema>;
/** 2025 only. Spec: state/pa-oh-reciprocal-pairs.yaml#pair-two-ohio-employers-2025. Each further current W-2, in order
 * from index 1, with its own employer, service and payroll originals; an employer that withheld no Ohio tax is still
 * listed. The 2026 schemas extend the base above and do not admit further employers. */
/** 2025 only. Spec: state/pa-oh-reciprocal-pairs.yaml#employer-entity-2025. Ohio Schedule of Adjustments line 14 (2025
 * IT 1040 booklet p.20) excludes only compensation of a 20%-or-more owner of a pass-through entity: the test is the
 * employee's ownership, not the employer's legal form. A C corporation keeps the original confirmation; any other
 * employer states the employee's ownership and that the W-2 employer is not a PEO. */
const employerEntity2025Original = z.object({sourceId: ref,sourceTaxYear: year,employerTin: ref,employerName: ref,
  entityType: z.enum(['c_corporation','pass_through_entity','government','tax_exempt_organization','pass_through_20_percent_owner']),...period,
  notPassThroughOrPEOConfirmed: z.literal(true).optional(), notPEOConfirmed: z.literal(true).optional(),
  employeeOwnership: z.enum(['not_owner','owner_below_20_percent','owner_20_percent_or_more']).optional()}).strict();
export const Ohio2025ReciprocalWageSourcesSchema = OhioReciprocalWageSourcesSchema.extend({
  employerEntityOriginal: employerEntity2025Original,
  additionalEmployers: z.array(z.object({w2Index: z.number().int().min(1), originalW2: z.record(z.string(),z.unknown()), employerEntityOriginal: employerEntity2025Original, serviceOriginal, payrollRows}).strict()).optional(),
  /** Spec state/oh-pa-reciprocal-outside-w2.yaml: a current W-2 with no Ohio row, for work done entirely outside Ohio. It is
   * not line 14 compensation; it stays in Ohio AGI and the IT NRC credits it (not Ohio-sourced for a nonresident). */
  outsideOhioW2s: z.array(z.object({w2Index: z.number().int().min(1), sourceReference: ref, originalW2: z.record(z.string(),z.unknown()),
    workState: z.string().regex(/^[A-Z]{2}$/), allServicesOutsideOhioConfirmed: z.literal(true)}).strict()).max(6).optional(),
}).strict();
