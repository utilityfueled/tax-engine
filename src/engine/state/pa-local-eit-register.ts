/** Spec: state/pa-local-eit-final-return.yaml#register. Verified DCED register rows only.
 * An unknown PSD code is unknown, never a zero rate.
 */
import Decimal from 'decimal.js';

export interface PALocalEITRegisterRow {
  readonly taxYear: 2025 | 2026;
  readonly psdCode: string;
  readonly county: string;
  readonly municipality: string;
  readonly schoolDistrict: string;
  /** Total resident rate (municipal plus school district), as a decimal. */
  readonly residentRate: Decimal;
  /** Municipal nonresident rate, as a decimal. */
  readonly nonresidentRate: Decimal;
  /** Municipal low-income exemption in dollars; 0 when none. */
  readonly municipalLowIncomeExemption: Decimal;
  readonly collector: string | null;
  readonly taxCollectionDistrict: string;
}

export const PA_LOCAL_EIT_REGISTER_AUTHORITY = Object.freeze({
  source: 'https://apps.dced.pa.gov/munstats-public/ReportInformation2.aspx?report=EitWithCollector_Dyn_Excel_Historic&type=O',
  retrieved: '2026-12-02',
  periods: Object.freeze({
    '2025-January': 'be26dbeec35e79faa2862a1193f924f1847a4d93d95ae791e401de01df5eccf9',
    '2025-July': 'db9bcbb0b50b661ab671c47bcc273dc4454f22869af3e47eb8f8978f06ace4e8',
    '2026-January': 'a72a1a57d418df64f25b87d6f0e0055be14657d76023f6adceba57ce2dd339c2',
    // Current official report "Official Rates as of June 15, 2026" (EitWithCollector_Dyn_Excel); no historic July 2026 period yet.
    '2026-June-15': 'b9ca4a95980ccaecff65dd5b5c77d1b473802ed1b18ad8a81a383b844a17d7f1',
  }),
  /** Lancaster City 2025: the collector's own rate table settles the January/July 2025 export conflict. */
  lancasterCollector: 'https://www.lctcb.org/wp-content/uploads/Lancaster-TCD-Tax-Rates_2025-2.pdf',
});

/** Philadelphia is outside Act 32; its wage tax is a separate system. */
export const PHILADELPHIA_PSD_CODE = '510101';

type Raw = [string, string, string, string, string, string, string, string | null, string];
// [PSD, county, municipality, school district, total resident %, municipal nonresident %, municipal LIE, collector, TCD]
const both: Raw[] = [
  ['460301', 'MONTGOMERY', 'CHELTENHAM TWP', 'CHELTENHAM TWP S D', '1.5', '1', '2000', 'Berkheimer Tax Administrator', 'MONTGOMERY TAX COLLECTION DISTRICT'],
  ['460101', 'MONTGOMERY', 'ABINGTON TWP', 'ABINGTON S D', '1', '1', '0', 'Berkheimer Tax Administrator', 'MONTGOMERY TAX COLLECTION DISTRICT'],
  ['220401', 'DAUPHIN', 'HARRISBURG CITY', 'HARRISBURG CITY S D', '2', '1', '0', 'Keystone Collections Group', 'DAUPHIN TAX COLLECTION DISTRICT'],
  ['220102', 'DAUPHIN', 'LOWER PAXTON TWP', 'CENTRAL DAUPHIN S D', '2', '1', '0', 'Keystone Collections Group', 'DAUPHIN TAX COLLECTION DISTRICT'],
  ['140407', 'CENTRE', 'STATE COLLEGE BORO', 'STATE COLLEGE AREA S D', '2.25', '1', '0', 'Centre Tax Agency', 'CENTRE TAX COLLECTION DISTRICT'],
  // Rows added for the independent reviewer cross-check; identical in all three exports.
  ['461002', 'MONTGOMERY', 'NORRISTOWN BORO', 'NORRISTOWN AREA S D', '2.1', '1', '0', 'Berkheimer Tax Administrator', 'MONTGOMERY TAX COLLECTION DISTRICT'],
  ['461801', 'MONTGOMERY', 'UPPER DUBLIN TWP', 'UPPER DUBLIN S D', '1', '1', '0', 'Berkheimer Tax Administrator', 'MONTGOMERY TAX COLLECTION DISTRICT'],
  ['462001', 'MONTGOMERY', 'UPPER MORELAND TWP', 'UPPER MORELAND TWP S D', '1', '1', '4000', 'Berkheimer Tax Administrator', 'MONTGOMERY TAX COLLECTION DISTRICT'],
  ['460403', 'MONTGOMERY', 'WHITEMARSH TWP', 'COLONIAL S D', '1.25', '1', '0', 'Berkheimer Tax Administrator', 'MONTGOMERY TAX COLLECTION DISTRICT'],
  ['390101', 'LEHIGH', 'ALLENTOWN CITY', 'ALLENTOWN CITY S D', '1.975', '1.28', '0', 'Berkheimer Tax Administrator', 'LEHIGH TAX COLLECTION DISTRICT'],
  // July 2025, January 2026 and June 2026 exports and LCTCB's 2025 table: 1.1 municipal + 0.5 school from 01/01/2025.
  ['361001', 'LANCASTER', 'LANCASTER CITY', 'LANCASTER S D', '1.6', '1', '0', 'Lancaster County Tax Collection Bureau', 'LANCASTER TAX COLLECTION DISTRICT'],
];
const byYear: Record<2025 | 2026, Raw[]> = {
  2025: [...both,
    // The January 2025 exports name no collector for Lower or Upper Merion; the July 2025 exports name Berkheimer.
    ['460701', 'MONTGOMERY', 'LOWER MERION TWP', 'LOWER MERION S D', '0', '0', '0', 'Berkheimer Tax Administrator', 'MONTGOMERY TAX COLLECTION DISTRICT'],
    ['461902', 'MONTGOMERY', 'UPPER MERION TWP', 'UPPER MERION AREA S D', '0', '0', '0', 'Berkheimer Tax Administrator', 'MONTGOMERY TAX COLLECTION DISTRICT'],
    ['231303', 'DELAWARE', 'UPPER DARBY TWP', 'UPPER DARBY S D', '0', '0', '0', 'Keystone Collections Group', 'DELAWARE TAX COLLECTION DISTRICT']],
  // The January 2026 export names no collector for Lower or Upper Merion; the June 15, 2026 report names Berkheimer.
  2026: [...both,
    ['460701', 'MONTGOMERY', 'LOWER MERION TWP', 'LOWER MERION S D', '0', '0', '0', 'Berkheimer Tax Administrator', 'MONTGOMERY TAX COLLECTION DISTRICT'],
    ['461902', 'MONTGOMERY', 'UPPER MERION TWP', 'UPPER MERION AREA S D', '0', '0', '0', 'Berkheimer Tax Administrator', 'MONTGOMERY TAX COLLECTION DISTRICT'],
    ['231303', 'DELAWARE', 'UPPER DARBY TWP', 'UPPER DARBY S D', '1', '1', '12000', 'Keystone Collections Group', 'DELAWARE TAX COLLECTION DISTRICT']],
};

const percent = (value: string) => new Decimal(value).div(100);

export function lookupPALocalEITRegister(taxYear: number, psdCode: string): PALocalEITRegisterRow | undefined {
  if (taxYear !== 2025 && taxYear !== 2026) return undefined;
  const raw = byYear[taxYear].find(row => row[0] === psdCode);
  if (!raw) return undefined;
  const [code, county, municipality, schoolDistrict, resident, nonresident, lie, collector, tcd] = raw;
  return Object.freeze({ taxYear, psdCode: code, county, municipality, schoolDistrict, residentRate: percent(resident),
    nonresidentRate: percent(nonresident), municipalLowIncomeExemption: new Decimal(lie), collector, taxCollectionDistrict: tcd });
}

/** Every qualified register row for the year, for choosing a residence or work location from the register only. */
export function listPALocalEITRegister(taxYear: number): PALocalEITRegisterRow[] {
  if (taxYear !== 2025 && taxYear !== 2026) return [];
  return byYear[taxYear].map(row => lookupPALocalEITRegister(taxYear, row[0])).filter((row): row is PALocalEITRegisterRow => row !== undefined);
}

/**
 * Who to contact for a PSD code outside the qualified register. The first two PSD digits are the county; the
 * register rows of that county name its collector and tax collection district. Otherwise DCED's register names it.
 */
export function paLocalEITCollectorToContact(taxYear: number, psdCode: string): string {
  if (psdCode === PHILADELPHIA_PSD_CODE) return 'the Philadelphia Department of Revenue (Philadelphia is outside Act 32)';
  const county = /^\d{6}$/u.test(psdCode) ? listPALocalEITRegister(taxYear).filter(row => row.psdCode.slice(0, 2) === psdCode.slice(0, 2)) : [];
  const named = [...new Set(county.map(row => row.collector && `${row.collector} (${row.taxCollectionDistrict})`).filter((name): name is string => Boolean(name)))];
  return named.length
    ? named.join(' or ')
    : 'the tax collector named for this PSD code in the DCED Official EIT Register (https://apps.dced.pa.gov/munstats-public/FindLocalTax.aspx)';
}
