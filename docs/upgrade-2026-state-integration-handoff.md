# Pennsylvania and Ohio state-return integration handoff

Branch `claude/2026-state-returns` (PR #14), started from `main` at
`bd472100` and kept merged with `main`. This file is the compact handoff for
Codex. Every 2025 row is a historical control on final 2025 forms. Every 2026
row is a provisional, non-filing draft until the final 2026 revision is
pinned. No row enables filing: `exportsEnabled` and `filingEligible` are
unchanged. Opus review is not a qualified human signoff. All data is
fictional.

## December 3 integration

Codex merged the final state branch through `e12971bb5` into `main` in `1cc229804`. All 198 tests from the 14 affected suites passed in the integration checkout. Follow-up `3b3c874b3` applies the same Ohio whole-dollar thresholds to both calculation entry points, including the $130 retirement credit on $8,000.40. The integrated threshold suites passed all 28 tests. [Merge handoff on PR #14](https://github.com/utilityfueled/tax-engine/pull/14#issuecomment-7385795573)

## Where the rows are

One row per fictional taxpayer (year, residency, forms actually produced,
printed amounts, verified environment, commit, remaining filing dependency)
and one "Blocked cases" table with exact dependencies, per lane:

- [Pennsylvania](upgrade-2026-state-handoff/pa.md)
- [Ohio](upgrade-2026-state-handoff/oh.md)
- [PA local earned income tax and Ohio school district](upgrade-2026-state-handoff/local.md)
- [PA/OH reciprocity](upgrade-2026-state-handoff/cross.md)
- [Encrypted recovery, distributions and keyboard runs](upgrade-2026-state-handoff/recovery.md)

## What a taxpayer can now finish

| Taxpayer | Year | Journey that works | Paper actually produced |
| --- | --- | --- | --- |
| PA mover in or out (NY, NC), one or two W-2s in either entry order | 2025 | Upload W-2 PDFs, confirm, calculate, save, reload, download (browser spec, self-host) | Identified PA-40 with P oval and dates, line 1a statement, W-2 RW when Box 16 differs, original W-2s byte-identical |
| NY or NJ-style commuter into PA, 401(k) Box 12 D, employer HSA code W | 2025 | Guided, saved, reopened | Identified nonresident PA-40 |
| PA resident with two W-2s, bank interest, Schedule C | 2025 | Guided, saved, reopened | Identified PA-40, PA Schedule A when required, PA Schedule C with line 4 |
| PA retiree and part-year or nonresident pensions | 2025 | Engine and redacted review | Review PA-40 |
| Ohio mover in or out, NY nonresident | 2025 | Guided, saved, reopened; browser spec for the mover into Columbus on both distributions | Redacted review IT 1040 with IT NRC; identified IT 1040, Schedule of Credits, Schedule of Withholding and IT NRC page 1 |
| Ohio to PA mover whose job stays in Ohio | 2025 | Engine and review | Review IT 1040 with Schedule of Adjustments line 14 |
| Ohio resident with up to seven W-2s, interest, pension and Social Security, Schedule C, married with dependents | 2025 | Guided, saved, reopened | Review pages; identified paper for the one and two W-2 cohorts |
| PA resident with Ohio tax withheld in error | 2025, 2026 draft | Browser journey at 1280 px, 390 px and keyboard-only, both distributions | Ohio review claim; attachment guidance |
| Ohio resident with PA tax withheld in error | 2025, 2026 draft | Same | Identified nonresident PA-40 refund claim with the reciprocal-state residency statement |
| PA local earned income tax: register municipalities, Philadelphia, movers, net profits, married columns, estimated payments | 2025 | Guided section, saved, reopened; browser spec | Review page with continuation pages |
| Ohio school district SD 100: traditional, earned income, non-taxing refund, movers, interest and pension, joint | 2025, 2026 draft | Guided section, saved, reopened; browser specs | Official SD 100 review pages |

Encrypted backup, wipe, wrong-passphrase refusal, restore and reopen is
tested for seven of these cohorts on both storage adapters.

## Verification

The final SHA and the exact counts on that commit are in the last
"Ready for Codex integration" comment on PR #14; this file is part of that
commit, so it does not restate them. Method: Node 26.13.1; `pnpm typecheck`,
`typecheck:web`, `spec:validate:pa`, `spec:validate:oh`,
`spec:inventory:check`, `build:web`, and the complete unit suite.

Main commit `92ac0b27` reworded three 2025 EIC audit strings in
`src/engine/forms/eic-credit-table.ts` and `schedule-eic.ts`
("Published2025 EIC table amount" became "Published 2025 EIC table
amount"). Four Ohio predecessor tests hash the federal audit trail, so 36
digests failed on `origin/main` itself (36 failed, 84 passed at `c52e119b`;
120 of 120 at `92ac0b27~1`). This branch restores the 2025 wording byte for
byte and keeps the new wording for 2026, which main's tests assert; no
digest was edited. If you prefer the new 2025 wording, revert that commit
and re-pin the 36 digests instead.

The complete unit runs used `--testTimeout=30000` because several agents
shared the machine; the lanes separately ran their own files at the default
5-second deadline (none above 3 seconds).

Independent checks:

- Four Opus reviewers derived expected returns by hand from the official
  forms and instructions without reading the code. The lanes compared every
  overlapping taxpayer; no computed line disagrees. Differences of method
  are listed under human review below.
- Four adversarial reviewers produced leads; every lead was reproduced by
  running or dismissed with a citation, and each fix has a regression that
  fails without it.
- Two independent inspectors built the actual returns at `4cc5e07e`,
  rendered pages to images and compared them with the official forms. Every
  money line matched. Their defects are fixed (PA local row overflow, review
  PA-40 Schedule SP lines and address order, 2B residency statement) or held
  by name.

Browser suite: the strict runner (`pnpm test:web`) refuses to start on this
branch because `scripts/browser-request-budgets.json` binds source hashes
and action counts for every file under `src`, `apps/web/src`,
`apps/web/tests` and `tests/fixtures`. That audit belongs to the shared
release rehearsal and was not regenerated here. An unaudited local run of
the whole Playwright suite at `4cc5e07e` (production build, self-host, two
workers, zero retries, one long-lived server) gave 654 passed, 11 failed,
5 skipped, and at `e03ceac5` 658 passed, 16 failed, 5 skipped. Every
failure is accounted for: HTTP 429 from the export rate limit on the single
long-lived server (those spec files pass against a fresh server); the Ohio
reciprocal journey's line 9 expectation described below (4 of 4 after
`8e1d0338`); the Ohio business journey's grouped saved text (4 of 4 after
`19102cb4`, Codex's spec unchanged; all ten Ohio native specs then passed
28 of 28 on fresh servers); and `pa-mover-two-w2-paper.spec.ts`, which
needs a server started with `TAX_ENGINE_PRIVATE_PAPER_REHEARSAL=1` and now
skips with that reason otherwise (4 of 4 with the flag). The whole suite
was then rerun on the final commit in batches, each against a fresh
server started with the rehearsal flag; the counts are in the PR comment.

Hosted distribution: exercised with a development server, in-memory
persistence and the preview actor. Hosted production (Postgres, Upstash,
Stripe) was not run.

## Shared integration changes for Codex

Edits outside the state lanes' own files that need your eyes at merge:

| File | Change |
| --- | --- |
| `scripts/browser-request-budgets.json` | Not changed. Needs rebinding for this branch's sources before the strict browser run. |
| `src/engine/forms/eic-credit-table.ts`, `schedule-eic.ts` | 2025 audit wording restored byte for byte (see Verification). |
| `scripts/browser-cpu-diagnostics/cases.json` | One pinned SHA-256 rebound for `apps/web/tests/oh-reciprocal-native.spec.ts`. |
| `apps/web/tests/oh-reciprocal-native.spec.ts` | IT 1040 line 9 expectation for the zero-tax reciprocal filer changed from 0 to 20 (see human review 1). |
| `apps/web/next.config.ts`, `apps/web/src/lib/private-paper-rehearsal.ts` | PA blanks (`pa-40-w2-rw`, `pa-schedule-a`, `pa-schedule-c`) and `oh-it-nrc` added to the rehearsal list and route tracing; a guard test checks the two lists agree. |
| `apps/web/src/components/guided-interview/source-currency-field.tsx` and `ohio-currency-field.tsx` (new) | Wrappers used by 11 PA panels and 5 Ohio panels plus `oid-source-details.tsx` and `traditional-401k-paper-fields.tsx`: a blur that only regroups thousands no longer clears a confirmation (the Ohio wrapper still saves the regroup before confirmation, which `oh-business-native.spec.ts` pins). `CurrencyField` itself is unchanged. |
| `apps/web/src/lib/uploaded-document-detection.ts` | PA Copy B reader accepts a second state row and a home-state row printed first. |
| `apps/web/src/lib/workspace-filled-return.ts` | A return whose Ohio pages cannot be produced now holds with a message instead of dropping pages. |
| `src/pdf/ordinary-w2-paper-pa40.ts`, `src/pdf/ordinary-w2-paper-oh1040.ts` | Extended for the cohorts above; the new Ohio mover module is separate (`ordinary-w2-paper-oh1040-mover.ts`). |
| `src/pdf/mappings/2025/fill-pa-40.ts` | Review path prints lines 19a to 21 only with a Schedule SP claim, and the apartment on address line 1. Five existing tests updated. |
| `src/engine/state/oh-schedule-credits.ts`, `oh-input-adapter.ts` | Line 40 is the printed sum of lines 10, 36, 38 and 39; federal AGI is rounded once at intake. Ohio digest baselines were regenerated for these, listed per cohort and field in `oh.md`. |
| `tests/engine/forms/form-1099-da-market-discount.test.ts` | One Ohio expectation moved to whole dollars (booklet p.5). |
| Guided registries (`guided-interview-bridge.ts`, `guided-interview-flow.ts`, `guided-preview-compute.ts`, `guided-state-engine-inputs.ts`, `section-state-return.tsx`, `section-review.tsx`) | Additive entries for the PA local section and the reciprocity panels. |

Integration resolved the hosted Copy B picker. It now accepts the numbered document
label and verifies each original in the signed-in user's browser cache. Recovery
tests cover both W-2s for a Pennsylvania mover and the Pennsylvania refund
packet for an Ohio resident. The hosted state-packet browser rehearsal is pending.

## Decisions that need a qualified human

1. Ohio Schedule of Credits line 40 and IT 1040 line 9 print the nominal
   credit total (for example the 20 dollar exemption credit) even when tax
   is zero, following the printed line instructions; line 10 floors at zero
   and no refund changes.
2. PA statutory resident (183 days plus a permanent abode) for a mover: the
   2025 path holds, the 2026 draft treats the mover as part-year. The
   difference in one reviewer case is 1,106 dollars.
3. Ohio SD 100 residency factor is truncated to four places (inferred from
   the 2025 field script, the Department's calculator and the 2024 booklet
   example; not stated in writing).
4. Ohio Schedule of Withholding rounds each Box 17 and then sums
   (7 x 50.40 prints 350; summing first gives 353).
5. PA late-filing 5 dollar minimum with zero tax is applied per
   72 P.S. 7352(a); the reasonable-cause exception is not modeled.
6. Retirement income of a former resident is sourced under 4 U.S.C. 114.
7. PA local: one return per municipality for a move within one collector
   (LTEA 502(b) and Keystone's instruction); the reviewer assumed one
   Berkheimer return. Totals agree.
8. Whether a paper IT NRC must include its blank pages 2 and 3; no source
   found either way.
9. The 2026 Ohio household draft drops all-zero Puerto Rico child-credit
   facts when there are dependents, on the judgement that they do not
   affect AGI.
10. PA-40 ovals use the official appearance streams, which draw a
   Zapf Dingbats glyph the blank does not embed; one renderer showed them
   empty for an inspector and two others showed them filled.

11. PA local Philadelphia credit: limited to the resident-rate tax on the
    wages Philadelphia taxed (CLGS-32-1 line 12 rule 3). Two points are
    inferred where the instructions are silent: Act 32 over-withholding
    beside a Philadelphia credit is refunded, and Philadelphia Box 18 above
    the W-2's Box 16 holds instead of being capped.
12. Ohio amounts are rounded once at intake on every 2025 path, and several
    1099-Rs are summed and then rounded (as the federal line is). With both
    IRA and non-IRA 1099-Rs the Ohio total can differ by one dollar from the
    printed federal lines 4b plus 5b.

A final pre-merge review by three more independent reviewers at `8734ce35`
found two wrong amounts (Ohio retirement income credit tier chosen from a
pension with cents; PA local Philadelphia credit offsetting tax on wages
Philadelphia never taxed), one availability defect (an unfinished local
draft blocked the PA-40 paper) and three low items. All are fixed with
failing-first regressions (`8f8ffb77`, `1dc8370a`, `3dfd114e`).

## Blocked cases

Each lane file has the full table with the issuer or owner. The ones that
matter most:

| Case | Exact dependency |
| --- | --- |
| Any 2026 PA or Ohio paper, PA collector forms, final SD 100 | Final 2026 forms are not published; 2026 stays a non-filing draft. |
| Three or more W-2s, joint returns, Schedule SP and other credits on identified paper | The shared federal paper steps admit one or two employers and single filers. |
| Ohio identified paper with a balance above 500 dollars | IT/SD 2210 is not built. |
| Ohio identified paper for a full-year reciprocity-state resident, pensions, interest, Schedule C | A reciprocal paper path and Schedule W Part C. Part-year reciprocity-state movers now print. |
| PA Treasury interest (Box 3) for movers, nonresidents and 2026; two bank statements | Splitting Box 3 between Schedule A lines 7 and 8 by residency period; the shared federal step admits one statement. |
| Ohio 2026 retiree with wages, any 2026 balance due, guided entry for the 2026 Schedule C and retiree drafts | A combined method; the unpublished 2026 IT/SD 2210; the drafts are engine-only. |
| Ohio mover resident for a minority of the year | School district and county instructions need review. |
| Ohio joint filers with different residence dates | Booklet p.59 sends them to the Department. |
| PA local exemptions, out-of-state credit, Act 172, partnerships, late returns | Each collector's worksheets; penalty schedule not modeled. |
| Hosted private paper from an uploaded W-2 | The hosted shell renaming described above. |
| Filing, payment, e-file | Out of scope; gates unchanged. |
