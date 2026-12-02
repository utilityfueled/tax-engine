# Pennsylvania lane handoff

All taxpayers are fictional. Nothing here enables filing: `exportsEnabled`, readiness, privacy and coverage gates are unchanged, and every 2026 path is a non-filing draft (`final-2026-forms-unqualified`).

Sources: PA-40 IN 2025 (SHA-256 `e8996504a4302a65055e697ba6301a3e41a411a4802645a5fc5f653f7538c172`), PA-40 W-2 RW 09-25 (SHA-256 `9caa71974bbc0bcc7fbd7850942c952c3ffeab7b29476b7e973997f2e1137aa9`), and the 2025 blank PA-40 in `forms/blank/2025/pa-40.pdf`. Rate 3.07%, whole-dollar rounding with 50 cents rounding up.

Verified environment: macOS worktree `tax-engine-claude-lanes/pa`, Node 26.13.1 from `tax-engine-claude-state/.local/toolchain` (round two; round one used Node 25.9.0 and 22.12.0), Vitest, and the pypdf venv in `tax-engine-claude-state/.local/pdf-test-venv` (set `TAX_ENGINE_PDF_TEST_PYTHON`, or the paper tests fail with `No module named 'pypdf'`).

## Taxpayers

| Fictional taxpayer | Year | State and residency | Forms produced | Printed or calculated amounts | Commit | Remaining filing dependency |
|---|---|---|---|---|---|---|
| Avery Pennsylvania, inbound NY-to-PA mover on Jul 15 | 2025 | PA part-year (P), school 22275 | Engine PA-40; private PA-40 paper (2 pages) plus original W-2 | 1a/1c/9/11 24000; 12/13/24 737; 25/28/29 0; P oval; 07/15 to 12/31 | 2710e2ec, c3448982 | Filing gates (exports disabled); human review of paper |
| Same, balance-due variant ($600.50 withheld) | 2025 | PA part-year | Private PA-40 paper | 13/24 601; 26/28 136; payment by myPATH | f6fb1df3 | Same |
| Same | 2026 | PA part-year | Engine draft only | 24000; tax 737; withheld 737 | 2710e2ec | Final 2026 PA-40 and instructions (not published as of 2026-12-02) |
| Outbound PA-to-NC mover on Jun 15 | 2025 | PA part-year (P), school 99999 | Engine PA-40; private PA-40 paper plus W-2 | 31500; 967; P; 01/01 to 06/14; no district name | 2710e2ec, c3448982 | Filing gates |
| Same, refund variant ($1,100.00 withheld) | 2025 | PA part-year | Private PA-40 paper | 13/24 1100; 29 133; 30 100; 31 33 | f6fb1df3 | Same |
| Same | 2026 | PA part-year | Engine draft | 31500; 967 | 2710e2ec | Final 2026 forms |
| NY commuter (Binghamton), actual NY tax $2,510 kept off line 22 | 2025 | PA nonresident (N), 99999 | Engine PA-40; private PA-40 paper plus W-2 | 52000; 1596; N oval; refund variant ($1,668.49) 13 1668, 29 72, 30 72 | 2710e2ec, c3448982, f6fb1df3 | Filing gates |
| Same | 2026 | PA nonresident | Engine draft | 52000; 1596 | 2710e2ec | Final 2026 forms |
| DE commuter (Wilmington), DE tax $1,620; matching DE W-2 row $1,500 | 2025, 2026 | PA nonresident | Engine PA-40 and 2026 draft | 45000; 1382 | 2710e2ec | Private paper not exercised for DE (same code path as NY); final 2026 forms |
| Full-year Harrisburg resident with two PA W-2s and $120 interest | 2025, 2026 | PA resident | Engine PA-40 and 2026 draft | 1a 80000; line 2 120; tax 2460; withheld 2460 | fb1c027d | Private paper admits one W-2 only; final 2026 forms |
| Inbound mover plus a $15,000 pre-move NY W-2 | 2025, 2026 | PA part-year | Engine | 1a 24000; tax 737 | fb1c027d | Final 2026 forms |
| Inbound NY-to-PA mover on one W-2: Box 1 = Box 5 54,000.00, Box 16 24,000.00, NY payroll $30,000 paid Jul 11 | 2025 | PA part-year | Private PA-40 paper plus PA-40 W-2 RW (page 3) | W-2 RW start 54000/54000/54000; 19a and 20 30000 in B and C; finish 54000/24000/24000. PA-40 1a 24000; 12/13 737 | f5afbb21 | Filing gates |
| Resident, outbound mover and DE commuter whose W-2 has a Box 12 code D, E or G deferral (Box 5 = Box 16 = Box 1 + deferral) | 2025, 2026 | PA resident, part-year, nonresident | Engine PA-40 and 2026 draft | Resident 77,000 + 3,000 -> 1a 80000, tax 2460; mover 29,500 + 2,000 -> 31500, 967; DE 42,000 + 3,000 -> 45000, 1382 | f5afbb21, 1a2631b6 | Final 2026 forms; private paper only for a confirmed traditional 401(k) (next two rows) |
| NY commuter, one W-2: Box 1 49,000.00, code D 3,000.00 (traditional 401(k) plan record confirmed), Box 5 = Box 16 52,000.00 | 2025 | PA nonresident (N) | Private PA-40 paper (2 pages, no W-2 RW), saved and reopened | PA-40 1a/9 52000; 12/13/24 1596; 28/29 0. Form 1040 line 1a 49000 from the same interview | 151cc259 | Filing gates |
| Inbound mover, one W-2: Box 1 51,000.00, code D 3,000.00, Box 5 54,000.00, Box 16 24,000.00, NY payroll $30,000 before the move | 2025 | PA part-year (P) | Private PA-40 paper plus W-2 RW (page 3) | W-2 RW start A 51000, C 54000; line 2 3000 (A, B); 19a 30000 (B, C); finish 54000/24000/24000. PA-40 1a 24000; 12/13 737 | 151cc259 | Filing gates |
| DE commuter with two PA worksites ($45,000 + $8,000) | 2025, 2026 | PA nonresident | Engine | 1a 53000; tax 1627; withheld 1627 | fb1c027d | Private paper admits one W-2 only; final 2026 forms |
| Resident code 1 distribution: W-2 $50,000, interest $120, $8,000 distribution, adjusted basis $3,250.40 | 2025 | PA resident | Engine PA-40 | 1a 54750; 9/11 54870; 12 1685; 13/24 1689; 29 4; SP eligibility 54870 | 0fc05682 | Filing gates |
| Code 7 defined-benefit pension, plan age 62, retired at 64, $5,000 excluded | 2025 | PA resident | Engine PA-40 | 1a 60000; 12 1842; 13/24 2500; 29 658 | 0fc05682 | Filing gates |
| NY commuter with a code 1 $10,000 distribution, basis $2,000, $100 PA withheld, no PA work for the plan sponsor | 2025 | PA nonresident | Engine PA-40 | 1a 52000; 12 1596; 13/24 1696; 29 100; $8,000 to SP line 6 | 0fc05682 | Filing gates |
| Inbound mover on Jul 15: March $6,000 distribution excluded, September $4,000 taxable (basis $500) | 2025 | PA part-year | Engine PA-40 | 1a 27500; 12 844; 13/24 844; SP eligibility 32500 | 0fc05682 | Filing gates |
| Married joint family with 2 children (reviewer 5A, B, C plus the first $250 steps) | 2026 | PA resident, J | Engine state-only draft | 5A 33,124.60 -> 1a 33125, 12 1017, SP 50% 509, refund 509; 5B 34,250.50 -> 34251, 1052, 1051 withheld, due 1; 5C 34,250.49 -> 34250, SP 10% 105; 32,250.00 -> SP 90% 891; 32,250.50 -> SP 80% 792. WPTC held | 330e42ff | Final 2026 PA-40, PA-40 SP and the final 2026 federal EIC table (WPTC) |
| Full-year resident with a $75,000 W-2 and a sole proprietorship (reviewer taxpayer 8 receipts, supported cost classes) | 2026 | PA resident | Engine state-only draft | Schedule C line 1a 54366; 38 3734; 39 50632; PA-40 9 125632; 12 3857; withheld 3857 | d572472f | Final 2026 PA-40 and PA-40 C |
| Scranton resident with two PA W-2s: 48,988.50 + 8,431.70; withheld 1,503.40 + 258.40 | 2025 | PA resident | Private PA-40 paper, compensation statement page, both original Copy Bs | 1a 57420 (summed then rounded; per-W-2 rounding would give 57421); 12 1763; 13/24 1762; 26/28 1, no payment needed (IN25 p.24) | 6238e8cf | Filing gates |
| Inbound Jul 15 mover with a PA W-2 (24,000.00) and a pre-move NY W-2 (15,000.00) | 2025 | PA part-year | Private PA-40 paper plus statement listing the NY W-2 with $0.00 included | 1a 24000; 12/13/24 737; 28/29 0 | 6238e8cf | Filing gates |
| NY commuter with two PA employers: 52,000.40 + 7,250.40; withheld 1,596.40 + 222.30 | 2025 | PA nonresident | Private PA-40 paper plus statement | 1a 59251; 12 1819; 13 1819 | 6238e8cf | Filing gates |
| Reading resident: W-2 58,936.00 (withheld 1,809.34) and bank interest 1,234.56 | 2025 | PA resident | Private PA-40 paper, no Schedule A | 2 1235; 9/11 60171; 12 1847; 13/24 1809; 26/28 38 | 5d140e40 | Filing gates |
| Jul 15 NY-to-PA mover: W-2 24,000.00, interest 1,250.60 (830.40 credited Mar 31 before the move, 420.20 Sep 30) | 2025 | PA part-year | Private PA-40 paper plus official Schedule A | Schedule A 1 1251, 8 830, 10 421, 16 421; PA-40 2 421; 9/11 24421; 12 750; 13 737; 26/28 13 | 5d140e40 | Filing gates |

## Blocked cases

| Case | Year | Exact dependency |
|---|---|---|
| Any 2026 PA-40 paper or review PDF | 2026 | The final 2026 PA-40 and PA-40 IN are not published (pa.gov returns 404 on 2026-12-02). The code already gates on "final2026 mapping remains unavailable". |
| Mover with 183 or more total PA days and a PA abode | 2025, 2026 | Held for human review: Department one-move guidance versus 72 P.S. 7301(p) statutory-resident test. |
| Private paper for a W-2 with a Box 12 deferral other than one confirmed traditional non-SIMPLE 401(k) (codes E, F, G, H, S, AA, BB, EE; joint returns; more than one W-2; Box 1 at or below the Form 8880 line 9 limit) | 2025 | The PA engine admits these (1a2631b6). Private paper goes through Codex's identified federal step. That step admits code D only for a single filer with one W-2, wages as the only income, a confirmed traditional non-SIMPLE 401(k) plan record within the 402(g) base limit, and a zero Form 8880 rate (federal/ordinary-w2-traditional-401k.yaml, 7f4edebc, ee13d271). Anything else holds there. Each other plan type needs its federal worksheet first. |
| W-2 Box 12 code W (HSA) | 2025, 2026 | Held with "W-2 Box 12 code W health savings account contributions require their PA HSA contribution source method". Needs a PA HSA contribution method. |
| Mover whose W-2 has Box 16 above Box 5 | 2025 | The private packet refuses it; no W-2 RW column covers PA wages above Medicare wages. |
| Private PA-40 with PA Schedule C | 2025 | Held at the identified federal paper step (it admits only wages or one bank statement; test `pa-private-schedule-c-paper.test.ts`, ae648d6f). The PA engine computes it. Needs a federal identified Schedule C and Schedule SE paper step (federal lane), then a PA Schedule C page builder. |
| Private married PA-40 (J) with Schedule SP and dependents | 2025 | Held at the identified federal joint paper step: two children, or one child with wages below 57,554 (EIC), stop there (test `pa-private-married-sp-paper.test.ts`, 406d4edf). The married engine computes it. PA-40 IN 04-25 p.37: own same-surname children need no federal copy for SP alone; adult, adopted, foster or different-surname children, and nonresident or part-year SP filers, need pages 1 and 2 of the federal return. A positive federal EIC (WPTC) also needs the federal return for Department processing. Needs a federal joint paper step with children and EIC (federal lane), then a married PA paper path. |
| Private paper with interest above $1,500, more than one bank statement, Treasury interest (Box 3), dividends, retirement, or two W-2s where one needs the W-2 RW | 2025 | Held. The federal bank-interest step takes one statement of at most $1,500 (larger needs federal Schedule B); Box 3 needs a PA class method; the others have no paper builder yet. |
| Refund donations on Lines 32 to 36, and late returns with tax due or an overpayment, on private paper | 2025 | Not printed; held with explicit messages. They need the donation code mapping and a late-payment penalty and interest method. |
| Nonresident retirement income tied to PA work for the sponsoring employer, or to contributions made while a PA resident, without the periodic-payment confirmation | 2025 | Rejected. The PA PIT Guide (Gross Compensation, "Cost Recovery Method - Non-Residents") taxes the income allocable to PA. The engine has no allocation method. 4 U.S.C. 114 may protect more than the guide concedes, for example lump sums from qualified plans; that needs human review. Part-year split, nonresident exclusion and code 1 and 2 cost recovery are built in 0fc05682. |
| Retirement codes 1 and 2 from an eligible plan after retiring at plan age, IRA, SEP and SIMPLE distributions, and codes other than 1, 2 and 7 | 2025 | Rejected. Each needs its own exclusion or source method. |
| PA retirement in the 2026 draft | 2026 | Rejected ("complete actual2025 source confirmations required"). Needs a qualified 2026 retirement source method and final 2026 forms. |
| 2026 married draft: WPTC; separate (M) returns; part-year or mixed residency; actual care; estimated, extension or prior-year payments | 2026 | WPTC is held (`working-pennsylvanians-tax-credit-held-pending-federal-2026-eic`) because Act 45 s.1603-W.2(c) sets it at 10% of the federal EIC and the final 2026 EIC table does not exist. The other shapes need the federal 2026 calculation (EIC allocation, Form 2441) or a 2026 payment method. |
| 2026 Schedule C draft: part-year or nonresident filers, locations outside PA, losses, inventory, accrual, depreciation and other unsupported cost classes, W-2 Box 1 at or below 70,244, estimated payments | 2026 | Rejected. Zero federal EIC must be proved from wages (IRC s.32(a)(2); Rev. Proc. 2025-32 completed phase-out), and each other shape needs its own method. Reviewer taxpayer 8 (no W-2, four estimates) is held on this rule. |
| Nonresident with home-state W-2 withholding that differs from the actual home-state account | 2025, 2026 | Rejected. A different source method is required, owned by the cross-state lane. |

## W-2 Box 12 codes

Sources:
- PA-40 IN 2025 (rev 04-25), page 12, "Contributions": "The contributions you make to your employer's sponsored retirement plan are PA-taxable compensation, even if your contributions are not taxable for federal purposes or included in the state wages shown on your W-2."
- PA PIT Guide, Gross Compensation chapter (https://www.pa.gov/agencies/revenue/forms-and-publications/pa-personal-income-tax-guide/gross-compensation, read 2026-12-02; the page shows no revision date), "Contributions to a Retirement Plan": "Employee contributions to any retirement plan are always taxable as compensation."
- General Instructions for Forms W-2 and W-3 (2026 edition, irs.gov/instructions/iw2w3), box 1 and box 12 code definitions.

| Code | Federal Box 1 | PA treatment in the engine | Test |
|---|---|---|---|
| D 401(k), E 403(b), F SARSEP, G 457(b), S SIMPLE | Excluded | Added to Box 1 to give PA compensation. Admitted only when Box 5 equals Box 1 plus the deferrals; the payroll ledger and Box 16 must then equal that amount. | `pa-elective-deferrals.test.ts` (D, E and G for resident, mover and commuter, 2025 and 2026) |
| H 501(c)(18)(D) | Included; deducted on the federal return | No adjustment. A code H amount treated as outside Box 1 fails reconciliation. | same file |
| AA, BB designated Roth | Included | No adjustment | same file |
| W HSA | Excluded | Held with its own message | same file |
| DD health coverage cost | Not taxable | The W-2 model has no DD field, so a W-2 showing DD is entered without it. A DD key is refused as an unsupported fact. | same file |
| Any deferral where Box 5 differs from Box 1 plus the deferrals, or Box 16 is below that amount | n/a | Held with the specific Box 5 message, or the payroll-versus-Box 16 message | same file |

A W-2 RW is not needed for a deferral W-2 when Box 5 equals Box 16. PA-40 IN 2025 page 11 item 6 requires it only when Box 5 is greater than Box 16.

## Independent reviewer comparison

The facts come from the independent reviewer's derivation (`scratchpad/reviewers/pa/expected.md`, private, not in Git). They were entered into the product in `tests/engine/state/pa-independent-reviewer-taxpayers.test.ts` (74c1d30e, 37 tests). "Agree" means the product's computed line equals the reviewer's. No computed line disagrees, so no official page had to settle a dispute.

| Taxpayer | Year | Lines compared | Reviewer | Product | Verdict and source |
|---|---|---|---|---|---|
| 1, NY to Erie mover | 2025, 2026 | all | P, school 25260, 1a 37980, 12 1166 | Held: one move with a PA abode and 183 or more PA days | Not admitted (the 183-day hold for human review, kept on purpose) |
| 2, Reading to DE mover | 2025, 2026 | all | P, 99999, 1a 41600, 12 1277 | Held: same message | Not admitted |
| 3, NY commuter | 2025 | 1a/1c/9/11, 12, 13, 24, 26/28, 29 | 56010, 1720, 1690, 1690, 30, 0 | Same | Agree. The product needed NY tax paid $1,980.40 (equal to the NY W-2 withholding). It does not change any PA line. |
| 3 | 2026 | all | as 2025 | Held: reported PA withholding must cover fresh PA tax without an unsourced interest dependency | Not admitted |
| 4, two W-2s | 2025 | 1a-11, 12, 13, 24, 26/28 | 57420, 1763, 1744, 1744, 19 | Same | Agree. Box 16 totals are summed and rounded once; IN25 p.4 says only "show money amounts in whole-dollars". |
| 4 | 2026 | all | as 2025 | Held: same withholding message as 3 | Not admitted |
| 5A, MFJ, 2 children | 2025 | 1a-11, 12, 13, 19a, 19b, 20, 21, 24, 29/30; SP 15; WPTC | 33125, 1017, 1017, Married, 2, 33125, 509, 1526, 509; 50%; federal EIC 6593, WPTC 659 | Same | Agree. WPTC is computed outside the PA-40: Act 45 of 2025 adds no line. |
| 5B | 2025 | 1a-11, 12, 13, 24, 26/28, 21; WPTC | 34251, 1052, 1051, 1051, 1, 0; EIC 6351, WPTC 635 | Same; $1 of WPTC applied to line 26, $634 paid | Agree on lines. Netting follows Act 45 s.1603-W.2(a) and (d). The product asks for an explicit $1 payment, but IN25 p.24 says $1.00 or less need not be paid. That is a workflow difference, not a line difference. |
| 5C | 2025 | 1a-11, 12, 13, 21, 24, 29/30; SP 15; WPTC | 34250, 1051, 1051, 105, 1156, 105; 10%; WPTC 635 | Same | Agree |
| 5A, 5B, 5C | 2026 | PA-40 and SP lines | as 2025 | Same through the state-only married draft (330e42ff) | Agree. WPTC (reviewer 690/666/666 from the draft 2026 federal EIC table) is held, not compared. |
| 6A, interest 1,234.56 | 2025 | 1a, 2, 9/11, 12, 13, 26/28; Schedule A | 58936, 1235, 60171, 1847, 1809, 38; none | Same; no Schedule A | Agree |
| 6B, interest 3,456.78 | 2025 | same | 58936, 3457, 62393, 1915, 1809, 106; none | Same; no Schedule A | Agree. There is no $2,500 Schedule A threshold in 2025. Schedule A is required only when its lines 2-15 have amounts (PA-40 A 2025 p.1; IN25 p.31). |
| 6A, 6B | 2026 | all | - | Held: bank interest requires the ordinary high-wage single method | Not admitted |
| 6C, adds Treasury interest 512.34 (1099-INT Box 3) | 2025, 2026 | PA-40 | as 6B | Held: nonordinary interest boxes require their PA class and basis method | Not admitted |
| 6C, Schedule A calculator only | 2025 | Schedule A 1, 4, 7, 9, 10, 16; attach | 3969, 3969, 512, 512, 3457, 3457; yes | Same | Agree |
| 7A, with the SSA-1099 | 2025, 2026 | all | - | Held: additional retained income originals need their PA class source method | Not admitted. Social Security is not taxable (IN25 p.8), but the product has no SSA-1099 method. |
| 7A-i, SSA-1099 left out | 2025 | all | 0 | 0 | Agree (IN25 p.13, code 7) |
| 7A-ii, SSA-1099 left out | 2025 | 13, 24, 29, 30 | 300 each | Same | Agree |
| 7B, code 1, Box 1 24,000 less basis 14,250 | 2025 | 1a-11, 12, 26/28 | 9750, 299, 299 | Same | Agree (IN25 p.13, Filing Tip 1, cost recovery) |
| 7A, 7B | 2026 | all | - | Held: complete actual2025 source confirmations required | Not admitted |
| 8, Schedule C as stated | 2025 | all | - | Held: business cost class requires its separately sourced deduction method (insurance, legal, dues, telephone) | Not admitted |
| 8 probe, those four classes moved to line 37 | 2025 | 4, 9/11, 12, 15/18/24, 26/28, 29/30 | 48371, 48371, 1485, 1500, 0, 15 | Same | Agree. Line 39 uses rounded-line arithmetic (PA-40 C p.8 lines 38 and 39, IN25 p.4). |
| 8 probe | 2026 | all | - | Held: a 2026 Schedule C requires the ordinary high-wage single method without another special source or payment method | Not admitted (no W-2 to prove zero EIC; four estimates) |
| 8, Schedule C calculator | 2025 | 1a/1c/3/5, 6, 14, 17, 20, 22, 30, 31, 37, 38, 39 | 54366, 1180, 295, 612, 850, 438, 504, 640, 1476, 5995, 48371 | Same | Agree |

Three points stay open, because no source settles them either way:
- WPTC rounding. Act 45 s.1603-W.2(c) says only "equal to 10% of the Federal earned income tax credit"; both sides round to whole dollars.
- Rounding a summed W-2 total once.
- WPTC eligibility with PA earned income at zero. The product requires PA earned income above zero, while Act 45 s.1604-W.2 says only "claimed the Federal earned income tax credit". No reviewer taxpayer tests this.

