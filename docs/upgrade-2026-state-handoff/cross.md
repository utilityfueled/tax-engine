# Cross-state lane handoff (PA/Ohio reciprocity)

All taxpayers are fictional. Nothing here enables filing: `exportsEnabled`, readiness, privacy and coverage gates are unchanged, and every 2026 result is a provisional non-filing draft.

Sources (retrieved 2026-12-02):
- PA DOR Personal Income Tax Guide, Gross Compensation, reciprocal agreements (https://www.pa.gov/agencies/revenue/forms-and-publications/pa-personal-income-tax-guide/gross-compensation, current web page).
- Ohio 2025 IT 1040 booklet (https://dam.assets.ohio.gov/image/upload/v1767095693/tax.ohio.gov/forms/ohio_individual/individual/2025/it1040-booklet.pdf, SHA-256 `931b21e7484ba96e561cf2346d8a7d2a8005bd990724b5903c9a90acede5f50e`): printed page 12 (filing exception), page 20 (Schedule of Adjustments line 14 and the 20% pass-through exception), page 40 (IT RC column A excludes reciprocal-state compensation).
- PA REV-1630 2025 daily rate 0.000192. PA rate 3.07%. Ohio 2025 base $342 and 2026 base $332 plus 2.75% over $26,050.

Verified environment: worktree `tax-engine-claude-lanes/cross`, Node 26.13.1 (`tax-engine-claude-state/.local/toolchain`), Vitest, and the pypdf venv in `tax-engine-claude-state/.local/pdf-test-venv`. Specs: `spec/state/pa-reciprocal-ohio-refund.yaml`, `oh-pa-reciprocal-withholding-refund.yaml`, `pa-oh-reciprocal-pairs.yaml`, `pa-oh-reciprocity-limits.yaml`.

## Taxpayers

| Fictional taxpayer | Year | State and residency | Forms produced | Printed or calculated amounts | Commit | Remaining filing dependency |
|---|---|---|---|---|---|---|
| 1B: PA resident working in Ohio, Ohio withheld in error (W-2 60,000.25; OH 2,000.60) | 2025 | PA resident; Ohio nonresident refund claim | Engine PA-40 and filled PA-40 review PDF; engine Ohio IT 1040 | PA 1a 60000, 12 1842, 13 0, 22 0, 27 77 (code E), 28 1919. Ohio line 1 60000, SoA 14 60000, Ohio AGI 0, tax 0, withholding 2001, refund 2001 | f852a084, 3d27a6f3 | Filing gates; Ohio paper refund packet; guided UI does not collect the Ohio-refund proof |
| 1B | 2026 | Same | Engine drafts | W-2 75,000; PA tax 2303, PA withheld 2303, due 0. Ohio AGI 0, refund 1000 | f852a084, 3d27a6f3 | Final 2026 PA-40 and Ohio forms; no 2027 REV-1630 rate |
| 1A: PA resident working in Ohio, PA withheld | 2025 | PA resident | Engine PA-40 | tax 1842, withheld 1842, due 0. No Ohio return (booklet p.12) | 3d27a6f3 | Filing gates |
| 1A | 2026 | PA resident; Ohio zero draft | Engine drafts | PA due 0; Ohio tax 0, refund 0 | 3d27a6f3 | Final 2026 forms |
| 2B: Ohio resident working in PA, PA withheld in error (W-2 35,000; OH 600; PA 1,074.50) | 2025 | Ohio resident; PA nonresident refund claim | Engine IT 1040; engine PA-40 and filled PA-40 review PDF | Ohio tax 522, withholding 600, refund 78, IT RC 0. PA 1a 0, 12 0, 13 1075, 29 1075, 30 1075; SP eligibility income 35000 | 3d27a6f3, e8bb68f0, cdb2ec9d | PA paper packet with W-2, Ohio return copy and residence statement (PA lane printer rejects reciprocity packets) |
| 2B | 2026 | Same | Engine drafts | W-2 75,000; OH 1700, PA 2303. Ohio tax 1619, refund 81 (new method `oh-2026-pa-withholding-refund-resident-draft-v1`). PA 1a 0, withheld 2303, refund 2303 | ac90edb9, 3d27a6f3 | Final 2026 forms |
| 2A: Ohio resident working in PA, Ohio withheld | 2025, 2026 | Ohio resident; PA nonresident | Engine | Ohio refund 78 (2025), 81 (2026). PA tax 0, no overpayment | 3d27a6f3 | PA-40 not required (no PA income) |
| Mover OH to PA on Jul 1, same employer, Ohio services (W-2 75,000; OH 50,000/1,000; PA 25,000/767.50) | 2026 | Ohio part-year; PA part-year | Engine drafts | Ohio AGI 50000, tax 932, withholding 1000, refund 68. PA 1a 25000, tax 768, withheld 768, due 0; PA history Ohio tax 932 | 3caded36 | Final 2026 forms |
| 20% PA S-corp shareholder-employee living in Ohio (2B facts) | 2025 | PA nonresident | Engine PA-40 | Exclusion 0; 1a 35000, tax 1075, withheld 1075, due 0 | 8bcf990b | Ohio IT RC route (blocked below) |
| Ohio municipal (Columbus 1,500.01) on 1B | 2025 | PA resident | Engine PA-40 | Unchanged: tax 1842, due 1919; local row handed off | 8bcf990b | Ohio side blocked (below) |
| Philadelphia wage tax (1,309) on 2B | 2025, 2026 | PA nonresident | Engine PA-40 and draft | Refund 1075 (2025), 2303 (2026); local row handed off | 8bcf990b | Ohio side blocked (below) |
| Reviewer taxpayer 4 (W-2 49,300.80; OH 941.27) | 2025 | Ohio resident | Engine IT 1040 | tax 922, withholding 941, refund 19 (matches reviewer) | 2e64a078 | PA-40 not required |
| Reviewer taxpayer 4 | 2026 | Ohio resident | Engine draft | tax 912, withholding 941, refund 29 (matches reviewer) | 2e64a078 | Final 2026 forms |

Save and reopen: 1B, 2B (both years) and the 2026 mover are saved on the tax input as JSON, reopened through the strict input schema and recomputed identically (`tests/engine/state/pa-oh-reciprocal-reopen.test.ts`, 9c489976).

## Independent reviewer comparison

Reviewer file: `scratchpad/reviewers/cross/expected.md` (derived from official forms without reading the engine).

| Reviewer taxpayer | Result |
|---|---|
| 4 (Ohio resident, correct Ohio withholding) | Matches line by line on both years: 2025 tax 922, line 14 941, refund 19; 2026 tax 912, refund 29; PA-40 not required (engine PA tax 0). The match required fixing the Ohio IT NRC source check (cents federal AGI compared with a rounded category total). |
| 1, 2, 3, 5 | Not comparable: every W-2 carries 401(k) deferrals (Box 12 D), so PA-40 line 1a is Box 5. Both state paths reject Box 12 D. The method principles agree with ours: 1 (PA taxes all comp, no G-L, Ohio refunds), 3 (PA-40 N, line 1a 0, line 13 refunded, attach W-2, Ohio return, statement), 5 (Ohio deducts PA-period Ohio wages; PA taxes the PA period). REV-1630 method checked on our 1B facts: the reviewer's per-installment rounding gives 77, the same as the engine. |
| 6, 7 | Not comparable: Ohio self-employment and PA rental income are rejected on both returns (Schedule C / Schedule E source methods). |

## Blocked cases

| Case | Year | Exact dependency |
|---|---|---|
| 401(k) or other Box 12 deferrals on a reciprocal W-2 (reviewer taxpayers 1, 2, 3, 5) | 2025, 2026 | PA residency sources reject Box 12 D ("retained nonordinary PA/federal wage adjustment requires its actual source method"); the Ohio 2025 reciprocal packet does not parse (generic "complete actual owner facts are required"). Needs a PA Box 5 compensation method and Ohio reciprocal admission of Box 12 D. |
| Ohio IT RC for PA tax on a 20%-or-more PA S-corp shareholder-employee living in Ohio | 2025, 2026 | Ohio sources carry no ownership fact; `oh-resident-credit.ts` treats all PA compensation as reciprocal-excluded; the 2026 refund method admits C-corporation employers only. |
| Ohio municipal tax on a PA resident's W-2 (Ohio side) | 2025, 2026 | Ohio 2025 reciprocal IT 1040 rejects local rows ("local/school withholding requires separate district reconciliation"); 2026 PA-employee draft rejects local reporting. Needs an Ohio municipal hand-off for reciprocal nonresidents. |
| Philadelphia wage tax on an Ohio resident's W-2 (Ohio side) | 2025, 2026 | Ohio 2025 resident return rejects any local row (generic Ohio local message); 2026 refund method rejects with a Philadelphia routing message. Needs a non-Ohio local hand-off on the Ohio return. |
| Ohio self-employment or rental income of a PA resident | 2025, 2026 | PA Schedule C source method ("NEC/business originals require a complete current Schedule C source method"); Ohio 2025 reciprocal rejects other adjustments. |
| Mover between Ohio and PA | 2025 | Ohio part-year IT 1040 rejects Ohio compensation earned during the PA period (`oh-residency-source.ts`: "actual reciprocal-period Ohio compensation requires its separate exemption allocation sources"). |
| PA paper filing packet for the reciprocal refund claim | 2025 | `src/pdf/ordinary-w2-paper-pa40.ts` rejects `paReciprocitySources`, needs one PA row and line 1a equal to Box 16. The filled PA-40 review prints the right lines; the paper packet with the W-2, Ohio return copy and statement needs the PA lane printer extended. |
| Any 2026 printed form | 2026 | Final 2026 PA-40, Ohio IT 1040, IT NRC, IT RC are unpublished on 2026-12-02. 2026 PA drafts cannot carry an underpayment balance (no 2027 REV-1630 rate). |
| Guided interview collection of the Ohio-refund and PA-refund proofs | 2025, 2026 | The guided UI does not collect `reciprocalOhioRefundSources` or the 2026 Ohio `paRefundClaim`; browser journey not covered. |
