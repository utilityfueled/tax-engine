/** Spec: state/oh-sd-100-district-register.yaml. Verified 2025 rows only; unknown is never non-taxing. */
import Decimal from 'decimal.js';
import { lookupOhioSchoolDistrictMetadata } from './oh-school-district-lookup.js';

export type Ohio2025RegisteredDistrict =
  | { readonly code: string; readonly name: string; readonly taxing: true; readonly taxType: 'earned_income' | 'traditional'; readonly rate: Decimal }
  | { readonly code: string; readonly name: string; readonly taxing: false };

export const OHIO_2025_SCHOOL_REGISTER_AUTHORITY = Object.freeze({
  taxYear: 2025,
  taxingTable: 'https://dam.assets.ohio.gov/image/upload/v1764188490/tax.ohio.gov/ohio_individual/2025_Ohio_Taxing_School_District_By_Number.pdf',
  taxingTableRevision: 'Rev. 10/2025',
  taxingTableSha256: '9977e1cb298c50d0cd4477e5c024d57c55b8bdbd03464a1e2a2c2a6b16e8158c',
  booklet: 'https://dam.assets.ohio.gov/image/upload/v1767095693/tax.ohio.gov/forms/ohio_individual/individual/2025/it1040-booklet.pdf',
  bookletSha256: '931b21e7484ba96e561cf2346d8a7d2a8005bd990724b5903c9a90acede5f50e',
  retrieved: '2026-12-02',
});

const rows: readonly Ohio2025RegisteredDistrict[] = Object.freeze([
  { code: '0302', name: 'Hillsdale LSD', taxing: true, taxType: 'earned_income', rate: new Decimal('0.0125') },
  { code: '1704', name: 'Crestline EVSD', taxing: true, taxType: 'earned_income', rate: new Decimal('0.0025') },
  { code: '0909', name: 'Talawanda CSD', taxing: true, taxType: 'traditional', rate: new Decimal('0.0100') },
  { code: '3122', name: 'Wyoming CSD', taxing: true, taxType: 'traditional', rate: new Decimal('0.0125') },
  { code: '8510', name: 'Wooster CSD', taxing: false },
  { code: '2516', name: 'Worthington CSD', taxing: false },
  { code: '2503', name: 'Columbus CSD', taxing: false },
  // Rows added for the independent reviewer cross-check (same 2025 table and booklet list).
  { code: '0502', name: 'Athens CSD', taxing: true, taxType: 'earned_income', rate: new Decimal('0.0100') },
  { code: '2101', name: 'Big Walnut LSD', taxing: true, taxType: 'traditional', rate: new Decimal('0.0075') },
  { code: '2301', name: 'Amanda-Clearcreek LSD', taxing: true, taxType: 'earned_income', rate: new Decimal('0.0200') },
  { code: '2907', name: 'Yellow Springs EVSD', taxing: true, taxType: 'traditional', rate: new Decimal('0.0200') },
  { code: '3101', name: 'Cincinnati PSD', taxing: false },
]);

const normalized = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toUpperCase();

/** Returns the verified 2025 row, or undefined. Undefined never means non-taxing. */
export function lookupOhio2025RegisteredDistrict(code: string): Ohio2025RegisteredDistrict | undefined {
  const row = rows.find(candidate => candidate.code === code);
  if (!row) return undefined;
  if (row.taxing) {
    const older = lookupOhioSchoolDistrictMetadata(2025, row.code);
    if (!older || older.taxType !== row.taxType || !older.rate.eq(row.rate)) {
      throw new Error(`Ohio 2025 school register row ${row.code} disagrees with the existing 2025 rate period table`);
    }
  }
  return row;
}

/** Exact official-name comparison after case and whitespace normalization. */
export function isOhio2025RegisteredDistrictName(row: Ohio2025RegisteredDistrict, name: string): boolean {
  return normalized(row.name) === normalized(name);
}

/** A printed W-2 school locality identifies the row by its code, its official name, or both. */
export function printedLocalityIdentifiesOhio2025District(row: Ohio2025RegisteredDistrict, locality: string): boolean {
  const text = normalized(locality);
  if (/^R\d/.test(text)) return false;
  const codes = text.match(/\b\d{4}\b/g) ?? [];
  // Same rule the finite Hillsdale method already applied: exactly one printed
  // four-digit code equal to the row, or the official name without a code.
  if (codes.length > 0) return codes.length === 1 && codes[0] === row.code;
  const name = normalized(row.name), suffix = name.match(/\s(LSD|CSD|EVSD|PSD)$/)?.[1] ?? '';
  const shortName = name.slice(0, name.length - suffix.length).trim();
  return new RegExp(`^(?:SD\\s+)?${shortName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+(?:${suffix}|LOCAL)$`).test(text);
}
