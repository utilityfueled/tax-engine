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
| 1B: PA resident working in Ohio, Ohio withheld in error (W-2 60,000.25; OH 2,000.60) | 2025 | PA resident; Ohio nonresident refund claim | Engine PA-40 and filled PA-40 review PDF; engine Ohio IT 1040 | PA 1a 60000, 12 1842, 13 0, 22 0, 27 77 (code E), 28 1919. Ohio line 1 60000, SoA 14 60000, Ohio AGI 0, tax 0, withholding 2001, refund 2001 | f852a084, 3d27a6f3, 94262bc2 | Filing gates; Ohio paper refund packet |
| 1B | 2026 | Same | Engine drafts | W-2 75,000; PA tax 2303, PA withheld 2303, due 0. Ohio AGI 0, refund 1000 | f852a084, 3d27a6f3 | Final 2026 PA-40 and Ohio forms; no 2027 REV-1630 rate |
| 1A: PA resident working in Ohio, PA withheld | 2025 | PA resident | Engine PA-40 | tax 1842, withheld 1842, due 0. No Ohio return (booklet p.12) | 3d27a6f3 | Filing gates |
| 1A | 2026 | PA resident; Ohio zero draft | Engine drafts | PA due 0; Ohio tax 0, refund 0 | 3d27a6f3 | Final 2026 forms |
| 2B: Ohio resident working in PA, PA withheld in error (W-2 35,000; OH 600; PA 1,074.50) | 2025 | Ohio resident; PA nonresident refund claim | Engine IT 1040; engine PA-40, filled PA-40 review PDF and private identified PA-40 paper | Ohio tax 522, withholding 600, refund 78, IT RC 0. PA 1a 0, 12 0, 13 1075, 29 1075, 30 1075; SP eligibility income 35000. Paper: N oval, school district 99999, 1a/1c/9/11/12 0, 13/24/29/30 1075, 25/28 0 | 3d27a6f3, e8bb68f0, cdb2ec9d, 1a4eb678, 09bc2052 | Filing gates. The taxpayer adds the filed Ohio return copy and the statement of Ohio residence (PA-40 IN page 11) |
| 2B | 2026 | Same | Engine drafts | W-2 75,000; OH 1700, PA 2303. Ohio tax 1619, refund 81 (new method `oh-2026-pa-withholding-refund-resident-draft-v1`). PA 1a 0, withheld 2303, refund 2303 | ac90edb9, 3d27a6f3, fd9cceff | Final 2026 forms |
| 2A: Ohio resident working in PA, Ohio withheld | 2025, 2026 | Ohio resident; PA nonresident | Engine | Ohio refund 78 (2025), 81 (2026). PA tax 0, no overpayment | 3d27a6f3 | PA-40 not required (no PA income) |
| Mover OH to PA on Jul 1, same employer, Ohio services (W-2 75,000; OH 50,000/1,000; PA 25,000/767.50) | 2026 | Ohio part-year; PA part-year | Engine drafts | Ohio AGI 50000, tax 932, withholding 1000, refund 68. PA 1a 25000, tax 768, withheld 768, due 0; PA history Ohio tax 932 | 3caded36 | Final 2026 forms |
| 20% PA S-corp shareholder-employee living in Ohio (2B facts) | 2025 | PA nonresident | Engine PA-40 | Exclusion 0; 1a 35000, tax 1075, withheld 1075, due 0 | 8bcf990b | Ohio IT RC route (blocked below) |
| Ohio municipal (Columbus 1,500.01) on 1B | 2025 | PA resident | Engine PA-40 | Unchanged: tax 1842, due 1919; local row handed off | 8bcf990b | Ohio side blocked (below) |
| Philadelphia wage tax (1,309) on 2B | 2025, 2026 | PA nonresident | Engine PA-40 and draft | Refund 1075 (2025), 2303 (2026); local row handed off | 8bcf990b | Ohio side blocked (below) |
| PR #14 review: PA resident with two Ohio jobs, only A withholds (A 60,000.25 / OH 2,000.60; B 10,000.00 / OH 0) | 2025 | PA resident; Ohio nonresident refund claim | Engine PA-40 and Ohio IT 1040 | PA 1a 70000, tax 2149, 13 0, G-L 0, REV-1630 90, due 2239. Ohio line 1 70000, SoA 14 70000 (both jobs), Ohio AGI 0, tax 0, withholding 2001 (A only), refund 2001 | f8930eb1 | Filing gates |
| Mirror: Ohio resident with two PA jobs, only A withholds PA tax (2B employer A + B 10,000.00 with no PA tax) | 2025 | PA nonresident | Engine PA-40 | Excluded 45000; 1a 0, tax 0, 13 1075, refund 1075; B refund status not_requested | f8930eb1 | PA paper packet (below) |
| Ohio-to-PA mover on Aug 1, one employer, work moves to PA with the home (Box 1 62,150; Ohio-period 37,290; PA row 24,860 / 763.20) | 2025 | Ohio part-year; PA part-year | Engine IT 1040 (Ohio lane mover path) and PA-40 | Ohio 62150, exemption 2150, tax 1276, IT NRC line 18 24860, ratio 0.4, credit 510, after credits 766, withholding 700, due 66. PA 1a 24860, tax 763, withheld 763, due 0 | 19f73640 | Filing gates |
| Same mover, work stays in Ohio after the move (reciprocal from the move date) | 2025 | PA part-year; Ohio blocked | Engine PA-40 | PA 1a 24860, tax 763; reciprocal wages 24860, expected Ohio refund 615. Ohio hand-derived: line 1 62150, SoA 14 24860, Ohio AGI 37290, exemption 2400, taxable 34890, tax 342 + 0.0275 x 8840 = 585.10 -> 585, no NRC, no exemption credit (over 30000), withholding 1200, refund 615 | 19f73640 | Ohio part-year reciprocal period (blocked below) |
| Reviewer taxpayer 4 (W-2 49,300.80; OH 941.27) | 2025 | Ohio resident | Engine IT 1040 | tax 922, withholding 941, refund 19 (matches reviewer) | 2e64a078 | PA-40 not required |
| Reviewer taxpayer 4 | 2026 | Ohio resident | Engine draft | tax 912, withholding 941, refund 29 (matches reviewer) | 2e64a078 | Final 2026 forms |

Save and reopen: 1B, 2B (both years) and the 2026 mover are saved on the tax input as JSON, reopened through the strict input schema and recomputed identically (`tests/engine/state/pa-oh-reciprocal-reopen.test.ts`, 9c489976; Ohio schema-shaped snapshot c1f3be50).

Guided intake (round two):
- PA resident, Ohio refund records: PA completion panel, other-state section (`pa-reciprocal-ohio-refund-details.tsx`, `guided-pa-reciprocal-ohio-refund.ts`). Confirm runs the engine calculator; saved through guided-flow storage, reopened and recomputed: PA tax 1842, due 1919, Ohio line 14 60000, refund 2001 (94262bc2).
- Ohio resident, PA refund records (2026): Ohio employment panel (`ohio-2026-ordinary-employment-details.tsx`). Saved, reopened through the shell and calculated: Ohio AGI 75000, exemption 2150, tax 1619, withholding 1700, refund 81; an edit to the refund requested clears confirmation and reconfirming rejects with the whole-dollar message (fd9cceff). This was the uncommitted round-two work on the Ohio employment files.
- Ohio resident, PA refund records (2025): the 2025 Ohio IT 1040 needs no proof (the ordinary resident path takes the W-2 with its PA row: tax 522, refund 78). The proof is the PA-40 reciprocity packet, entered in the PA lane's panel (`pa-reciprocity-details.tsx`), confirmed, saved through guided-flow storage, reopened and calculated: PA-40 1a 0, tax 0, 13 1075, refund 1075 (1a4eb678).

Round three:
- Browser journeys (833845b6): `apps/web/tests/pa-oh-reciprocal-1b-refund.spec.ts` and `pa-oh-reciprocal-2b-refund.spec.ts`, each at 1280px and 390px (the config has one Chromium project and no mobile or keyboard project). They seed current originals only, enter the refund records through the ordinary UI, confirm, check the PA summary and the Review card, reload and reopen. 1B shows tax $1,842 and $1,919 due; 2B shows $1,075. The 2B journey needs the return facts and completion records reconfirmed after the reciprocity packets, which the UI reopens.
- Bug found by the 2B journey and fixed (9007e978): the PA reciprocity currency field displays 1074.50 as 1,074.50 after blur and confirmation refused it, so no PA withholding of $1,000 or more could be confirmed through the UI. The guided confirm now ungroups it as the residency panel does.
- 2B private PA-40 paper (09bc2052): PA-40 IN 2025 page 11 (SHA-256 `e8996504…f7538c172`), quoted in `spec/state/pa-oh-reciprocal-pairs.yaml#paper-2b-2025`. The packet prints the W-2 photocopy; the filed Ohio return copy (without supporting forms and schedules) and the statement of Ohio residence are listed for the taxpayer to add, in the packet result and on the PA paper panel. The Copy B reader reads the home-state row only for that state's confirmed claim, in either printed order.
- Part-year precedence (e024ce6e): when the PA lane's outside-period account and the Ohio prior-home method both apply, the outside-period account wins for an Ohio-only W-2 earned and paid before the move (PA 1a 24000, tax 737, OH account 650/600); one W-2 printing both OH and PA rows keeps the prior-home method (1a 24860, tax 763). F5 PA side run: `pa-reciprocity.ts` rejects a pre-move paycheck paid three days after the move ("cross-period/deferred payroll requires its actual source method"), as does the 2026 mover draft.

Local and Philadelphia tax on the Ohio return (14e0cd52): for the two PA/Ohio pairs, a positive local row now rejects with a routing message instead of the generic Ohio local message. Philadelphia Wage Tax on an Ohio resident routes to the City of Philadelphia refund petition; a PA resident's Ohio municipal tax routes to the municipality's administrator (city, RITA or CCA). Sources: R.C. 5747.05(A)(3), R.C. 718.01(U)(1)(c), R.C. 718.19(A), IT 1040 booklet p.40 and p.47, PA G-L instructions p.3, Philadelphia Wage Tax page.

Ohio line 1 rounding: recorded in 79dbed9c as a disagreement (cents kept, 40,000.40 took exemption 2,150). Settled by the Ohio lane's round two (abaf2034): line 1 is rounded once, so 40,000.40 gives line 1 40,000, exemption 2,400, tax 660, refund 40 (test updated in the merge).

## Independent reviewer comparison

Reviewer file: `scratchpad/reviewers/cross/expected.md` (derived from official forms without reading the engine).

| Reviewer taxpayer | Result |
|---|---|
| 4 (Ohio resident, correct Ohio withholding) | Matches line by line on both years: 2025 tax 922, line 14 941, refund 19; 2026 tax 912, refund 29; PA-40 not required (engine PA tax 0). The match required fixing the Ohio IT NRC source check (cents federal AGI compared with a rounded category total). |
| 1 (PA resident, Ohio withheld, Box 12 D 3,600, 1099-INT 211.84) | 2025 PA-40 agrees line by line: 1a 72012, 2 212, 9 72224, 12 2217, 13 0, G-L 0, REV-1630 93, due 2310; the bound Ohio claim deducts Box 1 68412 and refunds 1312. Ohio IT 1040 on the reciprocal method from the reviewer's exact OH-row-only W-2 (wages only): line 14 68412, tax 0, refund 1312 as the reviewer (c4cd16c7). The reviewer's line 1 68624 and line 3 212 include the interest, which the reciprocal method still refuses (F6). Not checked against the reviewer: its LLC employer (admitted since c4cd16c7 with a non-owner employee) and its Youngstown city rows (Ohio local rows still route out, 14e0cd52). 2026 Ohio: tax 0, refund 1312; since the Ohio lane's 32a02638 a PA row at Box 1 + D is also admitted (F7). (7e7667fd, c4cd16c7) |
| 2 (PA resident, PA withheld, Box 12 D 4,500, 1099-INT 95.10) | 2025 PA-40 agrees: 1a 86406, 2 95, 9 86501, 12 2656, 13 2653, due 3, no interest. No Ohio return. |
| 3 (Ohio resident, PA withheld in error, Box 12 D 2,400) | 2025 Ohio IT 1040 agrees (tax 1161, IT/SD 2210 interest 52, due 1213). 2025 PA-40 agrees: nonresident, 1a 0, 2 0, tax 0, 13 1849, refund 1849; excluded 60240.92. 2026 Ohio held for its balance-due payment method. |
| 5 (Ohio to PA on 7/12, Ohio withheld all year, Box 12 D 3,000) | 2025 PA-40 agrees through line 12: part-year, 1a 38145, 2 226, 9 38371, 12 1178. REV-1630 disagrees: reviewer 31 (two installments), product 48 (four). Settled for the product by the 2025 REV-1630 instructions (SHA-256 `49438a97fc8026ff763bd9d234d2493f0a988b9f9be4ca34391c9187ee710112`): "Divide Line 4 by 4 and enter the amount in each of the four Columns"; fewer periods only under the special exception, which needs a PA-40 ES (I) and full payment in the first required period. Hand-derived: 265 per installment, 13+5+10+5+5+5+5 = 48, due 1226. Ohio claim bound by the PA proof: line 14 36675, refund 1072, Ohio tax kept 616 (reviewer lines 10 and 26). 2025 Ohio IT 1040 blocked (reciprocal period). 2026 Ohio: Ohio AGI 38205, exemption 2400, tax 600 with or without Box 12 D. |
| 6, 7 | Not comparable: Ohio self-employment and PA rental income are rejected on both returns (Schedule C / Schedule E source methods). |

## Blocked cases

| Case | Year | Exact dependency |
|---|---|---|
| Ohio 2025 reciprocal IT 1040 with other income (reviewer taxpayer 1's 1099-INT) | 2025 | `oh-reciprocal-wage-source.ts` rejects other income ("retained other income originals need their separate source composition"). Needs the Ohio lane's bank-interest method composed with the reciprocal method and the IT NRC interest category. |
| Ohio 2025 reciprocal IT 1040 with a part-year job, or with a second W-2 for work outside Ohio | 2025 | Each employer original must cover the full year. A W-2 without an OH row rejects ("a W2 with no Ohio row ... needs the nonresident Ohio income allocation method"); it needs the IT NRC allocation for non-Ohio wages. |
| Ohio IT RC for PA tax on a 20%-or-more PA S-corp shareholder-employee living in Ohio | 2025, 2026 | Ohio sources carry no ownership fact; `oh-resident-credit.ts` treats all PA compensation as reciprocal-excluded; the 2026 refund method admits C-corporation employers only. |
| Ohio municipal tax on a PA resident's W-2 (Ohio side) | 2025, 2026 | The Ohio return rejects the local row with a routing message to the municipality's administrator (city, RITA or CCA) since 14e0cd52; it is not Ohio income tax and not a PA G-L credit. Refund of the municipal tax itself is outside this product. |
| Philadelphia wage tax on an Ohio resident's W-2 (Ohio side) | 2025, 2026 | Both years reject the local row with a Philadelphia routing message since 14e0cd52 (a city tax, not covered by the reciprocal agreement and not an IT RC credit; refund by petition to the City of Philadelphia). Refund of the wage tax itself is outside this product. |
| Ohio self-employment or rental income of a PA resident | 2025, 2026 | PA Schedule C source method ("NEC/business originals require a complete current Schedule C source method"); Ohio 2025 reciprocal rejects other adjustments. |
| Mover between Ohio and PA whose Ohio job continues after the move (reviewer taxpayer 5; mover "stays in Ohio") | 2025 | Ohio part-year IT 1040 rejects Ohio compensation earned during the PA period (`oh-residency-source.ts`: "actual reciprocal-period Ohio compensation requires its separate exemption allocation sources"). Ohio lane. The PA side calculates. |
| 2026 Ohio-to-PA mover whose job moves to a PA worksite | 2026 | `pa-2026-ordinary-dependencies.ts` admits only the reciprocal Ohio refund or the nonresident home-state history, not the 2025 part-year prior-home method (19f73640). |
| 2026 Ohio resident with PA withheld in error and an Ohio balance over 500 | 2026 | Balances up to 500 paid on time now work (c4cd16c7). Over 500: `oh-2026-payment-source.ts:78-80` ("actual raw withholding shortfall exceeds statutory500 threshold"); needs the Ohio lane's 2026 IT/SD 2210 installment method. Reviewer taxpayer 3's 2026 year is this case. |
| Mover whose Ohio-period paycheck is paid after the move date | 2025, 2026 | Ohio lane: `oh-2026-reciprocal-source.ts:174` and `oh-2026-ordinary-source.ts:514` reject payroll that crosses domicile periods; the PA side rejects it too, now run (e024ce6e): `pa-reciprocity.ts` for 2025 and the 2026 mover draft. Needs a timing method on both sides. |
| Bank interest on the 2026 Ohio-resident PA refund draft | 2026 | The PA-refund method (mine) refuses overlap with the bank-interest method (`oh-2026-ordinary-source.ts:388`); composing them needs a combined method ID and schema in the Ohio lane's dispatcher. |
| Any 2026 printed form | 2026 | Final 2026 PA-40, Ohio IT 1040, IT NRC, IT RC are unpublished on 2026-12-02. 2026 PA drafts cannot carry an underpayment balance (no 2027 REV-1630 rate). |
| Browser journey for the 2026 refund intakes | 2026 | The 2025 1B and 2B journeys run in Playwright (833845b6); the 2026 Ohio employment panel (fd9cceff) is covered by jsdom only. |
| 2B paper beyond one W-2 | 2025 | The paper prints a full-year nonresident's single W-2 fully excluded for one reciprocal state with complete refund support; two W-2s, part-year residents, partial exclusions and pending support reject with one message (09bc2052). |

## Adversarial review triage (findings.md, read before round two; every lead run on 2026-12-02)

| Lead | Reproduced | Fix or evidence |
|---|---|---|
| F3 non-C-corporation employers refused | Yes, 2025 and 2026 | 2025 fixed in c4cd16c7: LLC/S-corp, government and tax-exempt employers admitted with the employee's ownership and a PEO confirmation; a 20%-or-more pass-through owner rejects with the line 14 reason. 2026 fixed by the Ohio lane in 32a02638 (any employer form; a 20% pass-through owner held); my characterization test now asserts the admitted behavior. |
| F1 2026 Ohio resident, PA withheld, Ohio balance due | Yes | Balance up to 500 fixed in c4cd16c7 (my method's exclusion at `oh-2026-ordinary-source.ts:560` removed): OH 1200 gives tax 1619, due 419; the PA-40 still refunds 2303. Over 500 held on the Ohio lane's IT/SD 2210 method (`oh-2026-payment-source.ts:78-80`). |
| F2 2025 Ohio claim needs a PA row | Yes | Fixed in c4cd16c7: an OH row alone is enough; both returns compute (Ohio refund 2001, PA due 1919). |
| F4 second W-2 refused with a residency message | Yes | Message fixed in c4cd16c7 ("a W2 with no Ohio row ..."). Admitting it needs the IT NRC allocation (held). 2026 message (`oh-2026-reciprocal-source.ts:61`) is the Ohio lane's. |
| F5 last pre-move paycheck paid after the move | Yes (Ohio 2026, run; PA 2025 and 2026, run in e024ce6e) | Held: both lanes need a timing method; rejections tested on both sides. |
| F6 1099-INT refused | Yes, 2025 and 2026 | Held: needs method composition (Ohio lane dispatcher); rejections tested. |
| F7 handoff claims | Partly | The Box 12 D "not comparable" text was already replaced in c1cfb00c; the 2025 PA row must be Box 1 + deferrals (c4cd16c7); the T1 entry lists what was and was not compared. 2026: a PA row at Box 1 + deferrals is now admitted by the Ohio lane (32a02638): Box 1 75000, D 3000, PA row 78000 gives Ohio AGI 0, refund 1000. |
| F8 exemption credit 20 printed while the engine has 0 | Yes, a disagreement | The printed page follows the form. The 2025 Schedule of Credits (IT 1040 bundle SHA-256 `4e6432e2…7e2f57c`) line 40 reads "add lines 10, 36, 38, and 39; enter here and on Ohio IT 1040, line 9", with no cap; IT 1040 line 10 is "line 8c minus line 9; if negative, enter zero". The engine caps line 40 at the tax (`oh-schedule-credits.ts:1025`, Ohio lane). Refund unaffected (2001 either way). Fixture unchanged. |

Tests: `tests/engine/state/pa-oh-adversarial-triage.test.ts` (11).

## Round-two edits outside this lane's own files

| File | Lane | Edit | Commit |
|---|---|---|---|
| `src/engine/state/oh-input-adapter.ts` | Ohio | `throwPennsylvaniaOhioLocalRouting` before the generic local message | 14e0cd52 |
| `src/engine/state/pa-ordinary-return.ts` | PA | `partYearHome` method for a 2025 OH-to-PA mover whose Ohio row covers only Ohio-period pay; `partYearHomePayments` | 19f73640 |
| `src/engine/state/oh-reciprocal-wage-source.ts` | Ohio | Further employers (`additionalEmployers`), each checked as the first; Box 12 D, E, G, S, AA, BB admitted as known amounts; non-C-corporation employers, OH-row-only W-2s, PA row on the Box 1 + deferrals basis, specific message for a non-Ohio W-2 | f8930eb1, 7e7667fd, c4cd16c7 |
| `src/models/ohio-reciprocal-wage-sources.ts`, `src/models/ohio-residency.ts` | Ohio | `Ohio2025ReciprocalWageSourcesSchema` (base plus `additionalEmployers`, and a 2025-only employer entity with optional `notPEOConfirmed` and `employeeOwnership`); residency facts use it; 2026 schemas keep the base | f8930eb1, c4cd16c7 |
| `src/engine/state/pa-reciprocity.ts` | PA | Elective deferrals D, E, F, G, S admitted when Box 5 = Box 1 + deferrals; payroll reconciles to that basis | 7e7667fd |
| `apps/web/src/components/guided-interview/pa-ordinary-return-completion-details.tsx` | PA | Mounts the Ohio refund records component | 94262bc2 |
| `apps/web/src/lib/guided-ohio-2026-ordinary-employment.ts`, `ohio-2026-ordinary-employment-details.tsx` | Ohio | PA refund records on the 2026 employment panel | fd9cceff |
| `spec/state/oh-reciprocal-wage-sources.yaml`, `oh-w2-box12-retirement-codes.yaml` | Ohio | Notes and a `reciprocal-2025` line (testRef renamed in c4cd16c7) | f8930eb1, 7e7667fd, c4cd16c7 |
| `src/engine/state/oh-2026-ordinary-source.ts` | Ohio | Line 560: the PA-refund method (mine, ac90edb9) may use the timely balance of at most 500 | c4cd16c7 |

## Round-three edits outside this lane's own files

| File | Lane | Edit | Commit |
|---|---|---|---|
| `src/engine/state/pa-ordinary-return.ts` | PA | `priorHome = partYearHome && !partYearOutside`: the outside-period account takes precedence | e024ce6e |
| `src/pdf/ordinary-w2-paper-pa40.ts` | PA | Additive: imports `calculatePAReciprocalCompensation`; optional `pennsylvaniaPrintedRow`/`reciprocalRow` on the inspected original; `reciprocalRefundClaim` (rejects anything but a full-year nonresident's single W-2 fully excluded with complete support); the gate no longer rejects `paReciprocitySources` outright; a second state row is admitted only for that claim and must match its printed row; line 1a expected 0 with excluded wages = PA wages and support withholding = printed PA withholding; `reciprocalRefund` attachment list in the result | 09bc2052 |
| `apps/web/src/lib/saved-pennsylvania-w2-paper-packet.ts` | PA | Passes the segment's reciprocal state to the Copy B inspection | 09bc2052 |
| `apps/web/src/lib/uploaded-document-detection.ts` | Shared | Copy B reader: an opt-in second-row read (PA plus one reciprocal state, Boxes 18-20 empty); `inspectPennsylvaniaW2PaperOriginal` returns null for a two-row W-2 unless `reciprocalState` names that row's state, so existing callers are unchanged | 09bc2052 |
| `apps/web/src/components/pennsylvania-w2-paper-copy.tsx` | PA | Lists the attachments the taxpayer adds | 09bc2052 |
| `apps/web/src/lib/guided-pa-reciprocity-facts.ts` | PA | Ungroups `actualPAWithheld` on confirm | 9007e978 |

## Round four

Recovery, distributions and browser cohorts are recorded in [recovery.md](recovery.md). Two packet changes came out of it:
- 2B: the private PA-40 packet now prints the statement that the taxpayer is a resident of the reciprocal state (PA-40 IN 2025 page 11) after the PA-40 pages; the copy of the filed Ohio return stays the taxpayer's (`paper-2b-residency-statement`, 7d33b711).
- 1B: the Ohio refund records panel now says what Ohio needs with the IT 1040 that claims the refund: the Schedule of Ohio Withholding and copies of the W-2s (Ohio 2025 booklet printed pages 5 and 17). The product does not prepare that Ohio return (`guided-1b-ohio-attachments`, 7d33b711).

## Round-four edits outside this lane's own files

| File | Lane | Edit | Commit |
|---|---|---|---|
| `apps/web/src/lib/guided-pa-reciprocity-facts.ts` | PA | Ungroups each reciprocity segment's actual payroll on confirm, as the residency confirmation does | bf020c41 |
| `src/pdf/ordinary-w2-paper-pa40.ts` | PA | Adds the reciprocal residency statement page for the 2B claim; the attachment is listed as provided | 7d33b711 |
| `apps/web/src/components/pennsylvania-w2-paper-copy.tsx` | PA | Says that the PA-40 file includes the residency statement | 7d33b711 |
| `apps/web/src/components/guided-interview/pa-reciprocal-ohio-refund-details.tsx` | PA | One hint sentence on the Ohio IT 1040 attachments | 7d33b711 |
| `tests/fixtures/state-cohort-recovery.ts` | Shared (mine) | The PA mover interview moved to `tests/fixtures/pa-mover-two-w2.ts` | e02d5fd6 |

Known inherited failure (round three): `tests/apps/web/pa-private-schedule-c-paper.test.ts` "holds the wage and Schedule C Pennsylvania paper return at the identified federal paper step" fails on the merged tree at `expect(canCollectGuidedFederalOrdinaryPaperSources(state)).toBe(false)`. My branch differs from `claude/2026-state-returns` (1c20e668) only in lane files; the federal paper source check changed there (787dbd5e, 979a9b25). Inferred inherited from the diff, not run on the base.

Known inherited failure: `tests/engine/state/pa-elective-deferrals.test.ts` "PA ordinary carries no code DD amount" fails on `claude/2026-state-returns` itself (main added `box12CodeDD` to the W-2 schema). Not changed here.
