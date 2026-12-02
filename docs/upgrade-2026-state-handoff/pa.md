# Pennsylvania lane handoff

All taxpayers are fictional. Nothing here enables filing: `exportsEnabled`, readiness, privacy and coverage gates are unchanged, and every 2026 path is a non-filing draft (`final-2026-forms-unqualified`).

Sources: PA-40 IN 2025 (SHA-256 `e8996504a4302a65055e697ba6301a3e41a411a4802645a5fc5f653f7538c172`), PA-40 W-2 RW 09-25 (SHA-256 `9caa71974bbc0bcc7fbd7850942c952c3ffeab7b29476b7e973997f2e1137aa9`), PA-40 C (EX) 03-26 (FI) with its instructions (SHA-256 `520555065fec4b85f757fa5cd2f3564c507464954553e376d1922bc7a75b8098`, the only PA Schedule C the Department publishes; undated "20__" year box), and the 2025 blank PA-40 in `forms/blank/2025/pa-40.pdf`. Rate 3.07%, whole-dollar rounding with 50 cents rounding up.

Verified environment: macOS worktree `tax-engine-claude-lanes/pa`, Node 26.13.1 from `tax-engine-claude-state/.local/toolchain` (round two; round one used Node 25.9.0 and 22.12.0), Vitest, and the pypdf venv in `tax-engine-claude-state/.local/pdf-test-venv` (set `TAX_ENGINE_PDF_TEST_PYTHON`, or the paper tests fail with `No module named 'pypdf'`).

## Taxpayers

Environment key:
- "Node": Vitest in Node with no jsdom, the engine result only.
- "Node, paper": the official blank was filled in Node and the packet's line map was asserted.
- "Node, paper, read back": as above, plus the printed PDF text was read back with pdf.js (`tests/pdf/printed-page-text.ts`).
- No row was run in a browser. The only jsdom test on this path is the panel component test `pa-private-w2-paper-copy-balance.test.tsx`.

Every row was rechecked against the merged code at 1569a0fa (main 9dde64c5 merged). "Filing gates" means `exportsEnabled` is off and the paper is a private rehearsal that needs human review. "Final 2026 forms" means the 2026 PA-40 and PA-40 IN, which pa.gov still returns 404 for on 2026-12-02.

| Fictional taxpayer | Year | State and residency | Forms produced | Printed or calculated amounts | Environment | Commit | Remaining filing dependency |
|---|---|---|---|---|---|---|---|
| Avery Pennsylvania, inbound NY-to-PA mover on Jul 15 | 2025 | PA part-year (P), school 22275 | PA-40 (2 pages) plus original W-2 | 1a/1c/9/11 24000; 12/13/24 737; 25/28/29 0; P oval; 07/15 to 12/31 | Node, paper, read back | 2710e2ec, c3448982 | Filing gates |
| Same, balance-due variant ($600.50 withheld) | 2025 | PA part-year | PA-40 | 13/24 601; 26/28 136; payment by myPATH | Node, paper, read back | f6fb1df3 | Filing gates |
| Same | 2026 | PA part-year | Engine draft | 24000; tax 737; withheld 737 | Node | 2710e2ec | Final 2026 forms |
| Outbound PA-to-NC mover on Jun 15 | 2025 | PA part-year (P), school 99999 | PA-40 plus W-2 | 31500; 967; P; 01/01 to 06/14; no district name | Node, paper, read back | 2710e2ec, c3448982 | Filing gates |
| Same, refund variant ($1,100.00 withheld) | 2025 | PA part-year | PA-40 | 13/24 1100; 29 133; 30 100; 31 33 | Node, paper, read back | f6fb1df3 | Filing gates |
| Same | 2026 | PA part-year | Engine draft | 31500; 967 | Node | 2710e2ec | Final 2026 forms |
| NY commuter (Binghamton), actual NY tax $2,510 kept off line 22 | 2025 | PA nonresident (N), 99999 | PA-40 plus W-2 | 52000; 1596; N oval; refund variant ($1,668.49) 13 1668, 29 72, 30 72 | Node, paper, read back | 2710e2ec, c3448982, f6fb1df3 | Filing gates |
| Same | 2026 | PA nonresident | Engine draft | 52000; 1596 | Node | 2710e2ec | Final 2026 forms |
| DE commuter (Wilmington), DE tax $1,620; matching DE W-2 row $1,500 | 2025, 2026 | PA nonresident | Engine PA-40 and 2026 draft | 45000; 1382 | Node | 2710e2ec | Paper not run for DE (inferred same path as the NY commuter); final 2026 forms |
| Full-year Harrisburg resident with two PA W-2s and $120 interest | 2025, 2026 | PA resident | Engine PA-40 and 2026 draft | 1a 80000; line 2 120; tax 2460; withheld 2460 | Node | fb1c027d | Paper: main's two-employer step admits wages only (`hasTwoEmployerPaperFacts`), so two W-2s plus interest hold there (inferred from code). Final 2026 forms |
| Inbound Jul 15 mover with a PA W-2 (24,000.00) and a pre-move NY W-2 (15,000.00), no NY withholding | 2025 | PA part-year | PA-40 plus statement listing the NY W-2 at $0.00 included | 1a 24000; 12/13/24 737; 28/29 0 | Node, paper, read back | fb1c027d, 6238e8cf | Filing gates |
| Same NY W-2 with $650.00 NY withheld and a settled NY account (PR #14 defect 2) | 2025, 2026 | PA part-year | PA-40 plus statement, either entry order; 2026 engine draft | 1a 24000; 12/13/24 737; 22 0; no Schedule G-L; NY account recorded outside the PA residency period | Node, paper, read back | 84f609af | Filing gates; final 2026 forms |
| Mirror: PA job to Jun 13 (31,500.00, $967.05 PA) then NC job from Jun 23 (20,000.00, $800.00 NC withheld), settled NC account | 2025, 2026 | PA part-year | Engine PA-40 and 2026 draft, either entry order | 1a 31500; 12/13 967; 22 0; NC account outside the PA period | Node | 84f609af, 6840cf00 | Paper not run for this pair; final 2026 forms |
| Inbound NY-to-PA mover on one W-2: Box 1 = Box 5 54,000.00, Box 16 24,000.00, NY payroll $30,000 paid Jul 11 | 2025 | PA part-year | PA-40 plus PA-40 W-2 RW (page 3) | W-2 RW start 54000/54000/54000; 19a and 20 30000 in B and C; finish 54000/24000/24000. PA-40 1a 24000; 12/13 737 | Node, paper, read back | f5afbb21 | Filing gates |
| Reviewer's mover W-2 with cents: Box 1 = Box 5 54,000.50, NY 30,000.25, Box 16 24,000.25 | 2025 | PA part-year | PA-40 plus W-2 RW | W-2 RW start 54001 x3; 19a 30000; finish 54001/24001/24001; PA-40 1a 24000; 12/13 737 | Node, paper | f3b27434 | Filing gates |
| Resident, outbound mover and DE commuter whose W-2 has a Box 12 code D, E or G deferral (Box 5 = Box 16 = Box 1 + deferral) | 2025, 2026 | PA resident, part-year, nonresident | Engine PA-40 and 2026 draft; State Return packets saved and reopened | Resident 77,000 + 3,000 -> 1a 80000, tax 2460; mover 29,500 + 2,000 -> 31500, 967; DE 42,000 + 3,000 -> 45000, 1382 | Node | f5afbb21, 1a2631b6, c120bfd2 | Final 2026 forms. Paper only for a 401(k) confirmed at main's step (next rows); E and G hold at the federal step |
| NY commuter, one W-2: Box 1 49,000.00, code D 3,000.00 (traditional 401(k) plan record), Box 5 = Box 16 52,000.00 | 2025 | PA nonresident (N) | PA-40 (2 pages, no W-2 RW), saved and reopened | PA-40 1a/9 52000; 12/13/24 1596; 28/29 0. Form 1040 line 1a 49000 from the same interview | Node, paper | 151cc259 | Filing gates |
| Same commuter with a designated Roth 401(k): Box 1 49,000.00 including AA 1,000.00, D 3,000.00, Box 5 = Box 16 52,000.00 | 2025 | PA nonresident | PA-40, saved and reopened | 1a 52000; 12/13 1596. Form 1040 1a 49000 | Node, paper | c120bfd2 | Filing gates |
| Same commuter, W-2 with code DD 9,123.45 | 2025 | PA nonresident | PA-40 | 1a 52000; 12/13 1596 (DD changes nothing) | Node, paper | c120bfd2 | Filing gates |
| Inbound mover, one W-2: Box 1 51,000.00, code D 3,000.00, Box 5 54,000.00, Box 16 24,000.00, NY payroll $30,000 before the move | 2025 | PA part-year (P) | PA-40 plus W-2 RW (page 3) | W-2 RW start A 51000, C 54000; line 2 3000 (A, B); 19a 30000 (B, C); finish 54000/24000/24000. PA-40 1a 24000; 12/13 737 | Node, paper | 151cc259 | Filing gates |
| Resident W-2 with Box 12 H or AA inside Box 1 (80,000.00), or DD 9,123.45 | 2025, 2026 | PA resident | Engine PA-40 and 2026 draft; State Return packets saved and reopened | 1a 80000; 9 80120; 12/13 2460 | Node | 1a2631b6, 4b63f411, c120bfd2 | Final 2026 forms; paper for H holds at the federal step |
| Resident W-2 with an employer HSA contribution, code W 900.35 (Box 1 = Box 5 = Box 16 80,000.00), Form 8889 line 9 900.35 | 2025, 2026 | PA resident | Engine PA-40 and 2026 draft | 1a 80000; 9 80120; 12/13 2460, the same as with no code W (72 P.S. 7303(a.6)) | Node | 1dca3d3a | Final 2026 forms |
| Harrisburg resident, W-2 35,000.00 with code W 900.35, confirmed at main's employer HSA step (Form 8889) | 2025 | PA resident | PA-40 (2 pages); no Schedule O | 1a/1c/9/11 35000; 12/13/24 1075; 28/29 0 | Node, paper | 1dca3d3a | Filing gates |
| DE commuter with two PA worksites ($45,000 + $8,000) | 2025, 2026 | PA nonresident | Engine | 1a 53000; tax 1627; withheld 1627 | Node | fb1c027d | Paper not run for DE (the two-employer path is the NY commuter's below); final 2026 forms |
| Resident code 1 distribution: W-2 $50,000, interest $120, $8,000 distribution, adjusted basis $3,250.40 | 2025 | PA resident | Engine PA-40; State Return packets saved and reopened | 1a 54750; 9/11 54870; 12 1685; 13/24 1689; 29 4; SP eligibility 54870 | Node | 0fc05682, c120bfd2 | Paper: main's retirement step is a pension return with no PA branch (held, inferred from code) |
| Code 7 defined-benefit pension, plan age 62, retired at 64, $5,000 excluded | 2025 | PA resident | Engine PA-40; interview saved and reopened | 1a 60000; 12 1842; 13/24 2500; 29 658 | Node | 0fc05682, e3d882dd | Same |
| NY commuter with a code 1 $10,000 distribution, basis $2,000, $100 PA withheld, no PA work for the plan sponsor | 2025 | PA nonresident | Engine PA-40; packets saved and reopened | 1a 52000; 12 1596; 13/24 1696; 29 100; SP eligibility 60000 | Node | 0fc05682, c120bfd2 | Same |
| Inbound mover on Jul 15: March $6,000 distribution excluded, September $4,000 taxable (basis $500) | 2025 | PA part-year | Engine PA-40; packets saved and reopened | 1a 27500; 12 844; 13/24 844; SP eligibility 32500 | Node | 0fc05682, c120bfd2 | Same |
| Married joint family with 2 children (reviewer 5A, B, C plus the first $250 steps) | 2026 | PA resident, J | Engine state-only draft; 5A packet saved and reopened | 5A 33,124.60 -> 1a 33125, 12 1017, SP 50% 509, refund 509; 5B 34,250.50 -> 34251, 1052, 1051 withheld, due 1; 5C 34,250.49 -> 34250, SP 10% 105; 32,250.00 -> SP 90% 891; 32,250.50 -> SP 80% 792. WPTC held | Node | 330e42ff, c120bfd2 | Final 2026 PA-40, PA-40 SP and the final 2026 federal EIC table (WPTC). No web caller |
| Full-year resident with a $75,000 W-2 and a sole proprietorship (reviewer taxpayer 8 receipts, supported cost classes) | 2026 | PA resident | Engine state-only draft (no paper); packets saved and reopened | Schedule C line 1a 54366; 38 3734; 39 50632; PA-40 9 125632; 12 3857; withheld 3857 | Node | d572472f, c120bfd2 | Final 2026 PA-40 and PA Schedule C. The 2025 paper is the Reading row below |
| Scranton resident with two PA W-2s: 48,988.50 + 8,431.70; withheld 1,503.40 + 258.40 | 2025 | PA resident | PA-40, compensation statement page, both original Copy Bs | 1a 57420 (summed then rounded; per-W-2 rounding would give 57421); 12 1763; 13/24 1762; 26/28 1, no payment needed (IN25 p.24) | Node, paper, read back | 6238e8cf, 581f9f92 | Filing gates |
| NY commuter with two PA employers: 52,000.40 + 7,250.40; withheld 1,596.40 + 222.30 | 2025 | PA nonresident | PA-40 plus statement | 1a 59251; 12 1819; 13 1819 | Node, paper, read back | 6238e8cf | Filing gates |
| Reading resident: W-2 58,936.00 (withheld 1,809.34) and bank interest 1,234.56 | 2025 | PA resident | PA-40, no Schedule A | 2 1235; 9/11 60171; 12 1847; 13/24 1809; 26/28 38 | Node, paper, read back | 5d140e40 | Filing gates |
| Jul 15 NY-to-PA mover: W-2 24,000.00, interest 1,250.60 (830.40 credited Mar 31 before the move, 420.20 Sep 30) | 2025 | PA part-year | PA-40 plus official Schedule A | Schedule A 1 1251, 8 830, 10 421, 16 421; PA-40 2 421; 9/11 24421; 12 750; 13 737; 26/28 13 | Node, paper, read back | 5d140e40 | Filing gates |
| Reading resident: W-2 58,936.00 (withheld 1,809.34) and a cash graphic design business, 1099-NEC 6,250.40, supplies 1,040.45 (main's federal Schedule C step) | 2025 | PA resident | PA-40 plus official PA Schedule C page 1; saved and reopened; 1099-NEC listed for a photocopy | Schedule C 1a/1c/3/5 6250, 28 1040, 38 1040, 39 5210. PA-40 1a 58936; 4 5210; 9/11 64146; 12 1969; 13/24 1809; 26/28 160 | Node, paper, read back | 695176a3 | Filing gates. The blank is traced into the route bundle by main's 9dde64c5, guarded by d7036444 |
| Harrisburg resident, W-2 35,000.00 with a local EIT row (Harrisburg 35,000.00 / 700.00) | 2025 | PA resident | PA-40 | 1a 35000; 12/13 1075. A printed local 701.00 against a confirmed 700.00 holds | Node, paper | 263e1391 | Filing gates |
| FICA-exempt resident, W-2 Boxes 3 to 6 blank, 35,000.00 | 2025 | PA resident | PA-40 | 1a 35000; 12/13 1075 | Node, paper | 263e1391 | Filing gates |
| Reviewer taxpayer 3: NY commuter, one W-2 with a PA row 56,010.40 / 1,690.00 and a NY row 52,840.00 / 1,980.40, code D 3,170.40 | 2025 | PA nonresident | PA-40 | 1a/9 56010; 12 1720; 13/24 1690; 26/28 30 | Node, paper | 263e1391 | Filing gates |
| NY commuter, PA W-2 52,000.40 plus a second NY-only W-2 (no PA services) | 2025 | PA nonresident | PA-40 plus statement listing the NY W-2 at $0.00 | 1a 52000; 12/13 1596 | Node, paper, read back | 263e1391 | Filing gates |
| Outbound PA-to-NC mover whose final $1,500.00 check for PA work is paid after the move | 2025 | PA part-year | Engine PA-40 | 1a 31500; 12/13 967 (PA-40 IN p.42) | Node | 3c4b73cd | Paper not run |
| Full-year resident, W-2 75,000, employer under-withheld 2,284.00 | 2026 | PA resident | Engine draft; packets saved and reopened | 1a 75000; 12 2303; 13 2284; 26 19 (REV-413(I) 2026) | Node | 3c4b73cd, c120bfd2 | Final 2026 forms |
| Reviewer taxpayers 3 and 4 | 2026 | PA nonresident, resident | Engine draft | 3: 56010, 1720, 1690, 30. 4: 57420, 1763, 1744, 19 | Node | 52580735 | Final 2026 forms |

## Blocked cases

Each hold below was run at 1569a0fa unless marked "inferred from code".

| Case | Year | Exact dependency |
|---|---|---|
| Any 2026 PA-40 paper or review PDF | 2026 | The final 2026 PA-40 and PA-40 IN (pa.gov 404 for 2026_pa-40.pdf and 2026_pa-40in.pdf on 2026-12-02). The code gates on "final2026 mapping remains unavailable" (`keeps the 2026 ... unprinted` tests). |
| Mover with 183 or more total PA days and a PA abode | 2025, 2026 | Human review: Department one-move guidance versus the 72 P.S. 7301(p) statutory-resident test. Main's 2026 Florida and Texas route (dbcd8f82, 827f467e) treats the same facts as a full-year resident; see "Documented holds". |
| Private paper for W-2 Box 12 codes E, F, G, H, S, BB, EE, T, P, Q or TP, or codes D/AA without the plan record | 2025 | Main's federal paper step (`specialBoxes` in guided-federal-ordinary-paper-sources.ts) admits D and AA only through `readTraditional401kPlan` (single, one W-2, wages only, no life events, plan type and total deferrals matching D + AA), TT only through its overtime step, and W only through its HSA step. Run: D without the plan record holds. The other codes are inferred from code. The PA engine already admits D, E, F, G, S, H, AA, BB, EE and DD. Dependency: a federal worksheet for each plan type. |
| Code W with a personal HSA deposit, employer contributions above the Form 8889 line 8 limit, HSA distributions, a spouse's HSA or a joint return, or a Form 8889 with no code W | 2025, 2026 | Held (1dca3d3a). A personal deposit is the PA deduction on Schedule O line 6, "Health Savings Account contributions allowed for federal purposes", carried to PA-40 line 10. It needs copies of federal Form 1040 pages 1 and 2 and Schedule 1 (PA-40 O 04-25 instructions p.4, SHA-256 06ff7081...d9f5). Dependency: a PA Schedule O paper filler and PA-40 line 10 on the ordinary return. Before this commit, the 2025 return silently left out a Form 8889 personal deposit with no code W; it now holds. Excess and distributions need their PA method; 223(f)(4) is excluded by 72 P.S. 7303(a.6). |
| Mover whose W-2 has Box 16 above Box 5 | 2025 | Line 1a uses Box 16 and no W-2 RW is needed (PA-40 IN p.10, p.11 item 6); the FICA-exempt resident prints (263e1391). A part-year mover with Box 16 above Box 5 has no separate test (dependency: a test only). |
| Private PA-40 with PA Schedule C outside main's federal cohort | 2025 | Printed for a full-year resident's W-2 plus one profitable cash 541430 business with supplies only (695176a3). Held: Schedule C with no W-2 (federal step, run), and any other expense including 100 percent meals (paper step, run). Part-year or nonresident businesses, losses, two businesses, other business codes, a trade name or an EIN hold in code only, because the federal step never admits them (inferred). Dependency: the federal Schedule C step admitting each shape. |
| Private married PA-40 (J) with Schedule SP and dependents | 2025 | Held at main's federal joint paper step (run at 1569a0fa: both `pa-private-married-sp-paper.test.ts` tests pass, so the two-child 50 percent family and the one-child family below the EIC phase-out still stop there; 406d4edf, 4b63f411). The married engine computes it. PA-40 IN 04-25 p.37: own same-surname children need no federal copy for SP alone; adult, adopted, foster or different-surname children, and nonresident or part-year SP filers, need pages 1 and 2 of the federal return. Dependency: a federal joint paper step with children and EIC, then a married PA paper path. |
| Private paper with more than one bank statement, or Treasury interest (Box 3) | 2025 | Two statements: held at main's bank-interest step (run at 1569a0fa: `holds two bank statements at the identified federal bank-interest step`; `readBankInterestPaperSource` requires exactly one entry). Interest above $1,500 with PA Schedule A prints (42635121). Box 3 needs a PA interest class method (run). |
| Private paper for main's other single-filer federal cohorts: employer pension, homeowner Schedule A, cash gift, Social Security, senior deduction, overtime, childless EIC, Saver's Credit, unemployment, qualified dividends, combined interest and dividends, student loan interest, educator expenses | 2025 | Held with "Confirm the 2025 taxpayer, original W-2 and Pennsylvania return" because `readGuidedFederalOrdinaryPaperSources` returns null for each and the PA packet has no branch for them (inferred from code, not run). PA dependencies: dividends need PA-40 line 3 and Schedule B; student loan interest needs Schedule O line 7; childless EIC needs the WPTC paper treatment; pensions need the PA retirement source packet (engine built, 0fc05682); unemployment and Social Security are not PA income but need their PA class methods on paper. Homeowner, cash gift, senior, overtime and educator change no PA line, but each needs a PA branch and test. Daycare (Form 2441) is head of household only, and the PA panel requires single. |
| Refund donations on Lines 32 to 36, and late returns with tax due or an overpayment, on private paper | 2025 | Held with explicit messages. Dependency: the donation code mapping and a late-payment penalty and interest method. |
| Nonresident retirement income tied to PA work for the sponsoring employer, or to contributions made while a PA resident, without the periodic-payment confirmation | 2025 | Rejected. The PA PIT Guide (Gross Compensation, "Cost Recovery Method - Non-Residents") taxes the income allocable to PA, and the engine has no allocation method. 4 U.S.C. 114 may protect more than the guide concedes (for example lump sums from qualified plans); that needs human review. |
| Retirement codes 1 and 2 from an eligible plan after retiring at plan age, IRA, SEP and SIMPLE distributions, and codes other than 1, 2 and 7 | 2025 | Rejected. Each needs its own exclusion or source method. |
| PA retirement in the 2026 draft | 2026 | Rejected ("complete actual2025 source confirmations required"). Dependency: a qualified 2026 retirement source method and final 2026 forms. |
| 2026 married draft: WPTC; separate (M) returns; part-year or mixed residency; actual care; estimated, extension or prior-year payments | 2026 | WPTC is held (`working-pennsylvanians-tax-credit-held-pending-federal-2026-eic`): Act 45 s.1603-W.2(c) sets it at 10% of the federal EIC, and the final 2026 EIC table does not exist. The other shapes need the federal 2026 calculation (EIC allocation, Form 2441) or a 2026 payment method. |
| 2026 Schedule C draft: part-year or nonresident filers, locations outside PA, losses, inventory, accrual, depreciation and other unsupported cost classes, W-2 Box 1 at or below 70,244, estimated payments | 2026 | Rejected. Zero federal EIC must be proved from wages (IRC s.32(a)(2); Rev. Proc. 2025-32 completed phase-out), and each other shape needs its own method. Reviewer taxpayer 8 (no W-2, four estimates) is held on this rule. |
| 2026 draft balance due other than wage-only under-withholding (zero withholding, interest, dividend, business or payment-receipt balances) | 2026 | Held. Dependency: a 2026 payment-source method for each (3c4b73cd narrowed the hold). |
| Nonresident with home-state W-2 withholding that differs from the actual home-state account | 2025, 2026 | Rejected. A different source method is required, owned by the cross-state lane. |

## W-2 Box 12 codes

Sources:
- PA-40 IN 2025 (rev 04-25), page 12, "Contributions": "The contributions you make to your employer's sponsored retirement plan are PA-taxable compensation, even if your contributions are not taxable for federal purposes or included in the state wages shown on your W-2."
- PA PIT Guide, Gross Compensation chapter (https://www.pa.gov/agencies/revenue/forms-and-publications/pa-personal-income-tax-guide/gross-compensation, read 2026-12-02; the page shows no revision date), "Contributions to a Retirement Plan": "Employee contributions to any retirement plan are always taxable as compensation."
- General Instructions for Forms W-2 and W-3 (2026 edition, irs.gov/instructions/iw2w3), box 1 and box 12 code definitions.
- 72 P.S. 7303(a.6), quoted in PA PIT Bulletin 2006-05 p.1 (SHA-256 05438cb4a71997bb0b739559fdb0ab8db61135eda99db21f4c345a11b8d79fc5): IRC 106(b) and (d), 220 and 223 apply for PA purposes. The PIT Guide, Deductions and Credits, says "Pennsylvania follows federal rules for contributions to ... Health Savings Accounts".

| Code | Federal Box 1 | PA treatment in the engine | Private paper (2025) | Test |
|---|---|---|---|---|
| D 401(k), E 403(b), F SARSEP, G 457(b), S SIMPLE | Excluded | Added to Box 1 to give PA compensation. Admitted only when Box 5 equals Box 1 plus the deferrals; the payroll ledger and Box 16 must then equal that amount. On the W-2 RW, D to G go on lines 2 to 5 and S on line 9a "SIMPLE ELECTIVE DEFERRALS - CODE S IN BOX 12" (f3b27434). | D (with AA) through main's 401(k) step; others held at the federal step | `pa-elective-deferrals.test.ts`; `pa-private-w2-paper-residency.test.ts` (D, D plus AA, S on 9a) |
| H 501(c)(18)(D) | Included ("Be sure to include this amount in box 1 as wages") | No adjustment and never on W-2 RW line 6 (f3b27434). A code H amount treated as outside Box 1 fails reconciliation. | Held at the federal step | same files |
| AA, BB designated Roth | Included | No adjustment | AA with D printed (c120bfd2); BB held | same files |
| W HSA (employer and cafeteria-plan contributions) | Excluded (IRC 106(d)) | Excluded from PA compensation (72 P.S. 7303(a.6)) when the primary's Form 8889 gives line 9 = code W within line 8 and no personal deposit or distribution (1dca3d3a); otherwise held | Printed through main's employer HSA step (1dca3d3a) | `pa-employer-hsa.test.ts`; `pa-private-w2-paper-packet.test.ts` |
| DD health coverage cost | Not taxable | Carried with no effect on PA compensation (72 P.S. 7301(d)(vi), PA PIT Guide Gross Compensation; 4b63f411) | Printed, unchanged by DD (c120bfd2) | `pa-elective-deferrals.test.ts`; `pa-private-w2-paper-residency.test.ts` |
| Any deferral where Box 5 differs from Box 1 plus the deferrals, or Box 16 is below that amount | n/a | Held with the specific Box 5 message, or the payroll-versus-Box 16 message | Held | `pa-elective-deferrals.test.ts` |

A W-2 RW is not needed for a deferral W-2 when Box 5 equals Box 16. PA-40 IN 2025 page 11 item 6 requires it only when Box 5 is greater than Box 16.

## Independent reviewer comparison

The facts come from the independent reviewer's derivation (`scratchpad/reviewers/pa/expected.md`, private, not in Git). They were entered into the product in `tests/engine/state/pa-independent-reviewer-taxpayers.test.ts` (74c1d30e, 37 tests). "Agree" means the product's computed line equals the reviewer's. No computed line disagrees, so no official page had to settle a dispute.

| Taxpayer | Year | Lines compared | Reviewer | Product | Verdict and source |
|---|---|---|---|---|---|
| 1, NY to Erie mover | 2025, 2026 | all | P, school 25260, 1a 37980, 12 1166 | Held: one move with a PA abode and 183 or more PA days | Not admitted (the 183-day hold for human review, kept on purpose) |
| 2, Reading to DE mover | 2025, 2026 | all | P, 99999, 1a 41600, 12 1277 | Held: same message | Not admitted |
| 3, NY commuter | 2025 | 1a/1c/9/11, 12, 13, 24, 26/28, 29 | 56010, 1720, 1690, 1690, 30, 0 | Same | Agree. The product needed NY tax paid $1,980.40 (equal to the NY W-2 withholding). It does not change any PA line. |
| 3 | 2026 | 1a-11, 12, 13, 24, 26/28 | as 2025 | 56010, 1720, 1690, 1690, 30 (52580735) | Agree. Wage-only under-withholding is a plain balance due (REV-413(I) 2026). |
| 4, two W-2s | 2025 | 1a-11, 12, 13, 24, 26/28 | 57420, 1763, 1744, 1744, 19 | Same | Agree. Box 16 totals are summed and rounded once; IN25 p.4 says only "show money amounts in whole-dollars". |
| 4 | 2026 | 1a-11, 12, 13, 24, 26/28 | as 2025 | 57420, 1763, 1744, 1744, 19 (52580735) | Agree |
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


## Round three and the adversarial triage

Round three commits:
- 581f9f92: two-W-2 paper is independent of entry order.
- 84f609af: a part-year mover's pre-move NY withholding (PR #14 defect 2).
- 6840cf00: other entry-order and other-state-withholding classes.
- 42635121: interest above $1,500 through main's Schedule B step; two bank statements hold.
- e3d882dd: saved-interview round trips for the 2026 code D drafts and the retirement exclusion.
- 5cd0b9bd: web build fix. The client paper path imported fs and node:crypto through the Schedule A modules. Pure field and inclusion modules were split out, and `tests/apps/web/pa-paper-client-import-boundary.test.ts` now walks the import graph.
- 4e75570b: the old Schedule C hold test became obsolete when main admitted W-2 plus Schedule C. 695176a3 then built the PA side.

Closing round (after main 9dde64c5, merged at 1569a0fa):
- c120bfd2: the engine-only cohorts round-trip through the saved State Return packets (`tests/apps/web/pa-engine-cohorts-saved-round-trip.test.ts`, 22 tests). They cover retirement by residency (code 1 resident, nonresident, part-year), Box 12 D/E/G/H/AA/DD for 2025 and 2026, and the 2026 Schedule C, wage-only balance due and married joint drafts. The married and Schedule C 2026 drafts have no guided entry for their federal originals, so the PA source packets are what is saved and reopened. The same commit prints PA paper for a designated Roth 401(k) (D plus AA) and a DD W-2.
- d7036444: `tests/apps/web/paper-rehearsal-blank-tracing.test.ts` checks every blank `rehearsalBlankFile` admits against next.config.ts `outputFileTracingIncludes` and the files on disk. It fails on 9dde64c5^ (PA Schedule C admitted, not traced); no other admitted blank was untraced.
- 1dca3d3a: code W employer HSA contributions excluded from PA compensation (72 P.S. 7303(a.6)); PA paper through main's employer HSA step. A personal deposit, which needs Schedule O, holds.
- Rechecked by running at 1569a0fa: married plus Schedule SP and two bank statements still hold at main's federal steps; interest above $1,500 with Schedule A prints.
- 26a836ee: the handoff rewrite above, and test timeouts removed. These files run alone at vitest's default 5 s (load average 49 to 63, slowest test 2,269 ms): `pa-private-w2-paper-residency`, `pa-private-two-w2-paper`, `pa-private-w2-paper-packet`, `pa-private-schedule-c-paper`, `pa-private-bank-interest-paper`, `pa-engine-cohorts-saved-round-trip` and `paper-rehearsal-blank-tracing`.
- 38738140: keyboard defect reported by the cross-state lane. Tabbing through a confirmed PA amount without typing let CurrencyField regroup it (60000.25 became 60,000.25), which cleared `sourceFactsConfirmed`. The fix leaves CurrencyField unchanged. `apps/web/src/components/guided-interview/source-currency-field.tsx` wraps it and drops a change that only adds or removes thousands separators; a real edit still clears the confirmation. The new spec entry is `currency-regroup-keeps-confirmation` (`pa-ordinary-return.yaml`).
  - `tests/apps/web/pa-currency-blur-keeps-confirmation.test.tsx` has one jsdom test per PA panel (14) asserting no write and an unchanged saved draft. Without the fix, 11 fail. The three that already guarded are the return facts, care and 2026 estimate review panels.
  - The OID and 401(k) plan panels are shared with federal; the 401(k) regroup also cleared the federal paper draft confirmation.
  - `pa-local-eit-details` and the PA W-2 paper panel have no reformat-on-blur input.
- ad13023b: merged claude/2026-state-returns (4cc5e07e).
- 95cd3a22: the tracing guard caught that main's Ohio part-year paper admits `forms/blank/2025/oh-it-nrc.pdf` without tracing it, so next.config.ts now traces it. The packaged route's `.nft.json` lists it after `pnpm build:web`.
- Browser, run at 95cd3a22: the cross-state lane's `apps/web/tests/pa-oh-reciprocal-keyboard-focus.spec.ts` is not in this tree; it exists only on claude/lane-cross, with its helpers. It was copied in temporarily with `test.fixme` changed to `test` and run with `--retries=0` against the standalone server (Docker layout) on its own port: 1 passed. Nothing from it was committed.
- 57b07f9d, independent inspector items, merged on claude/2026-state-returns 631ff131:
  - D2: the review PA-40 printed line 20 (35000) and line 19b (0) for the Ohio resident with PA withheld in error, who claims no Schedule SP. PA-40 IN 2025 p.22 says to "Transfer the amounts for Lines 19, 20, and 21 from the PA Schedule SP that you submit with your PA tax return". Lines 19a to 21 now print only when the Schedule SP credit is above zero, the same rule that adds Schedule SP to the packet (spec `pa-40.yaml` review-schedule-sp-lines-only-when-claimed; `tests/pdf/pa40-review-schedule-sp-and-address.test.ts`). The SP claimant prints 15000 / 461 / 2 unchanged.
  - Tests that asserted the old output now check the child count on Schedule SP and a blank 19b: `fill-pa-40` (MFJ, main's), `pa-40-field-lookup-bound` (main's), `pa-ordinary-source-pdf`, `pa-nonchild-household-source-pdf` and `pa-reciprocal-ohio-refund-review` (cross lane). Their spec text was updated to match. Main's married SP cohorts and the PA digest tests pass unchanged.
  - Address: PA-40 IN 2025 p.5 says "Print your apartment number, suite number, room number, rural route, floor, etc. on the first line". The review path now matches the paper path: the apartment goes on line 1 and the street on line 2.
  - D3, not reproduced on macOS 27.2.1. The unflattened review PA-40 (`fillPA40`, then the packet save) shows the selected N and S ovals in CoreGraphics (sips, at 72 and 144 dpi) and in pdfium 5.x (scratch venv). The widgets keep the official `/AP /N` on-state streams, `/AS` equals `/V`, and NeedAppearances is absent. Those streams draw ZapfDingbats "l" from the blank's non-embedded standard-14 `/ZaDb`, so a viewer with no Zapf Dingbats substitute shows an empty oval. That affects the official blank and the paper path's flattened copy alike. Nothing was changed, because `actual-2025-original-on-appearances` requires the official streams byte for byte.
- Timing at 95cd3a22, each file alone at the default 5 s (load average about 11). The coordinator's slow files all pass, slowest test shown:

  | File | Tests | Slowest |
  |---|---|---|
  | `pa-married-workspace-review` | 14 | 1,514 ms |
  | `pa-state-packet` | 7 | 1,932 ms |
  | `pa-married-mixed-residency-paper` | 12 | 2,168 ms |
  | `workspace-cod-empty-nol-foreign` | 10 | 2,214 ms |

The adversarial review was in `scratchpad/adv/pa/findings.md` (private). Each item was run with the reviewer's inputs before any change. Every regression below was checked to fail without its fix (stash and rerun).

| Item | Reproduced | Fixed (SHA) or evidence | Regression test |
|---|---|---|---|
| 1. W-2 RW exact whole-dollar tie refuses a mover W-2 with cents | Yes | f3b27434. The worksheet now reconciles in exact cents, rounds each entry, and finishes by the form's own arithmetic (W-2 RW 09-25). | `pa-private-w2-paper-residency.test.ts`: "reconciles a mover W-2 with %s from exact cents and prints each rounded W-2 RW line", "prints the PA-40 and W-2 RW for the reviewer's mover W-2 with cents" |
| 2. PA W-2 with local Boxes 18-20 cannot print | Yes (Copy B reader returned null) | 263e1391. The reader returns the local rows, which must equal the confirmed rows. Harrisburg 35,000.00 / 700.00 gives 1a 35000, 12/13 1075; a printed 701.00 holds. | `pa-private-w2-paper-packet.test.ts`: "prints the resident PA-40 from a W-2 with %s" (Harrisburg row), "holds a W-2 whose printed local row differs from the confirmed local row" |
| 3. Nonresident commuter W-2 with a PA row and a home-state row refused | Yes | 263e1391. Reviewer taxpayer 3 gives 1a 56010, 12 1720, 13 1690, 26/28 30. | `pa-private-w2-paper-residency.test.ts`: "prints the NY commuter's PA-40 from a W-2 with a PA row and a NY row" |
| 4. Full-year nonresident with a second NY-only W-2 refused | Yes | 263e1391. That W-2 is listed at $0.00 as not PA compensation (PA-40 IN pp.6, 42): 1a 52000, 12/13 1596. | `pa-private-two-w2-paper.test.ts`: "prints a NY commuter's PA-40 with a second NY-only W-2 listed as not PA compensation" |
| 5. 2026 draft refuses every balance due | Yes | 3c4b73cd, narrowed to wage-only returns where every PA W-2 is withheld on and there are no payment rows (REV-413(I) 2026). 52580735 compares whole-dollar compensation, so reviewer taxpayers 3 and 4 now agree for 2026. Zero-withholding, interest, dividend, business and payment-receipt balances still hold. | `pa-adversarial-triage.test.ts`: "PA 2026 draft shows a balance due when all income is wages and the employer under-withheld"; `pa-independent-reviewer-taxpayers.test.ts`: "%s 2026 draft matches the reviewer"; round trip in `pa-engine-cohorts-saved-round-trip.test.ts` |
| 6. Outbound mover's final check for PA work, paid after the move, refused | Yes | 3c4b73cd. Included at 31,500 / 967 (PA-40 IN p.42). A cross-period check that includes outside-PA work still holds. | `pa-adversarial-triage.test.ts`: "PA ordinary includes an outbound mover's final check for PA work paid after the move", "PA ordinary still holds a cross-period final check that includes work outside PA" |
| 7. W-2 with Box 5 blank or below Box 16 refused with a misleading message | Yes (Copy B reader) | 263e1391. Blank Box 5 reads as 0; line 1a uses Box 16; FICA-exempt 35,000 gives 1075. | `pa-private-w2-paper-packet.test.ts`: "prints the resident PA-40 from a W-2 with %s" (FICA-exempt row) |
| 8. W-2 RW deferral lines differ from the engine's set | Yes (latent, direct call) | f3b27434. Code S goes on line 9a with its description. Code H never goes on the W-2 RW: it is included in Box 1 (W-2/W-3 instructions 2026, code H). | `pa-private-w2-paper-residency.test.ts`: "adds a code S deferral on W-2 RW line 9a and never adds a code H amount already inside Box 1" |
| 9. Two W-2s, one with Box 5 above Box 16: saved path shows the wrong message | Yes | 263e1391. The saved path now gives the builder's W-2 RW message. | `pa-private-two-w2-paper.test.ts`: "gives the saved two W-2 commuter the W-2 Reconciliation Worksheet message when one W-2 has Box 5 above Box 16" |
| Documented hold: 183-day one-move mover (2025 held, 2026 full-year on main's route) | Yes (probe, not committed) | Not changed; human review. See below | The 2025 hold message is asserted by the reviewer taxpayer 1 and 2 rows in `pa-independent-reviewer-taxpayers.test.ts` |
| Documented hold: $5 late-filing minimum with zero tax | Yes | No change needed: 72 P.S. 7352(a) sets the $5 floor. The reasonable-cause exception is not modeled; human review | `pa-private-w2-paper-packet.test.ts`: "prints the late filing minimum only with current timing and confirmed separate payment" |

## Documented holds that conflict with the official instructions

**183-day mover hold.**
- Run: the Florida-mover facts give a full-year resident in 2026 (1a 75000, tax 2303). The same facts moved to 2025 (dates, years and source bindings shifted, then rebound) throw "one-move residency with a PA permanent abode and 183 or more confirmed PA days requires a separate residency method". The asymmetry is reproduced.
- Treated as part-year, the fixture's PA-period wages are 39,000 (tax 1,197), so the readings differ by 1,106 of tax.
- Not changed:
  - The 2026 route is main's (dbcd8f82, Nov 21; 827f467e for Texas), not this lane's.
  - It is a non-filing draft (`filingEligible: false`).
  - The lane rule keeps the 183-day question for human review.
- The two sources pull in different directions. PA-40 IN p.6 tells movers to fill in the part-year oval with no day exception. 72 P.S. 7301(p) makes a non-domiciliary with a PA abode and more than 183 days a resident.
- A human should pick one reading for both years. Until then the 2026 full-year treatment is the higher-risk one, because it taxes pre-move Florida or Texas wages.

**Late return with zero tax printing $5.**
- Run: the existing test "prints the late filing minimum only with current timing and confirmed separate payment" prints line 27 = 5 with code L.
- PA-40 IN 2025 p.40 says only "The minimum penalty is $5". The statute is more specific. Tax Reform Code s.352(a) (72 P.S. 7352(a); legis.state.pa.us 1971 Act 2, read 2026-12-02) adds 5 percent a month "but in no case shall the amount added be less than five dollars ($5)". The tax base for that percentage is reduced by credits claimed on the return.
- So with no unpaid tax the percentage is zero, but the $5 floor still applies, unless the failure "is due to reasonable cause and not due to wilful neglect".
- The product's $5 follows the statute. It does not model the reasonable-cause exception, which needs human review.
