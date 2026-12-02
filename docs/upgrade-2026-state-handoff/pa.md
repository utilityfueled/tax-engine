# Pennsylvania lane handoff

All taxpayers are fictional. Nothing here enables filing: `exportsEnabled`, readiness, privacy and coverage gates are unchanged, and every 2026 path is a non-filing draft (`final-2026-forms-unqualified`).

Sources: PA-40 IN 2025 (SHA-256 `e8996504a4302a65055e697ba6301a3e41a411a4802645a5fc5f653f7538c172`), PA-40 W-2 RW 09-25 (SHA-256 `9caa71974bbc0bcc7fbd7850942c952c3ffeab7b29476b7e973997f2e1137aa9`), and the 2025 blank PA-40 in `forms/blank/2025/pa-40.pdf`. Rate 3.07%, whole-dollar rounding with 50 cents rounding up.

Verified environment: macOS worktree `tax-engine-claude-lanes/pa`, Node 25.9.0 (Homebrew) for jsdom component tests and Node 22.12.0 for the others, Vitest, and the pypdf venv in `tax-engine-claude-state/.local/pdf-test-venv`.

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
| Inbound mover plus a $15,000 pre-move NY W-2 | 2025, 2026 | PA part-year | Engine | 1a 24000; tax 737 | fb1c027d | Paper needs PA-40 W-2 RW when Box 5 > Box 16; final 2026 forms |
| DE commuter with two PA worksites ($45,000 + $8,000) | 2025, 2026 | PA nonresident | Engine | 1a 53000; tax 1627; withheld 1627 | fb1c027d | Private paper admits one W-2 only; final 2026 forms |

## Blocked cases

| Case | Year | Exact dependency |
|---|---|---|
| Any 2026 PA-40 paper or review PDF | 2026 | The final 2026 PA-40 and PA-40 IN are not published (pa.gov returns 404 on 2026-12-02). The code already gates on "final2026 mapping remains unavailable". |
| Mover with 183 or more total PA days and a PA abode | 2025, 2026 | Held for human review: Department one-move guidance versus 72 P.S. 7301(p) statutory-resident test. |
| Mover whose single W-2 has Box 1 or Box 5 above PA Box 16 (pre-move outside-PA wages) | 2025 | The engine and review PDF work. The private paper packet needs a PA-40 W-2 RW (09-25) builder; it holds with a specific message until then. |
| Private paper packet with two W-2s, interest, dividends, Schedule C, retirement, MFJ or Schedule SP | 2025 | `preparePennsylvaniaW2PaperPacket` admits exactly one confirmed W-2 and no schedules. These shapes are covered by the engine and the watermarked review PDF path (existing tests). Extending the identified packet needs Schedules A, B, C, SP and W-2 RW page builders plus the federal-pages attachment rule for SP. |
| Refund donations on Lines 32 to 36, and late returns with tax due or an overpayment, on private paper | 2025 | Not printed; held with explicit messages. They need the donation code mapping and a late-payment penalty and interest method. |
| PA retirement exclusion for part-year or nonresident returns | 2025 | Only the full-year unmarried resident code 7 eligible-plan method exists. It needs a domicile-period split method (part-year) and a nonresident source rule. |
| PA retirement, Schedule C and MFJ in the 2026 draft | 2026 | The 2026 draft admits only W-2 wages, one 1099-INT, one 1099-DIV, unemployment and the proven care method for single or HoH filers. Each needs a qualified 2026 source method plus final 2026 forms. |
| Nonresident with home-state W-2 withholding that differs from the actual home-state account | 2025, 2026 | Rejected. A different source method is required, owned by the cross-state lane. |
