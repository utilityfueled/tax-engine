/** Browser-safe field names from the registered IRS blanks. The Schedule 3 header and lines 4 and 8 are also identical in 2026. */
// ─── PDF Field Name Helpers ────────────────────────────────────────────────

const p1 = (n: string) => `topmostSubform[0].Page1[0].${n}`;
const tbl = (row: string, n: string) =>
  `topmostSubform[0].Page1[0].Table_Ln1-6[0].${row}.${n}`;

// ─── Field Mapping ─────────────────────────────────────────────────────────
// Verified against 2025 Form 8880 fillable PDF debug labels.

export const FORM_8880_FIELDS = {
  // ── Header ──
  name: p1("f1_1[0]"),
  ssn: p1("f1_2[0]"),

  // ── Lines 1–6: Table with (a) You and (b) Your spouse columns ──
  line1a: tbl("BodyRow1[0]", "f1_3[0]"),   // Traditional/Roth IRA + ABLE contributions (You)
  line1b: tbl("BodyRow1[0]", "f1_4[0]"),   // Traditional/Roth IRA + ABLE contributions (Spouse)
  line2a: tbl("BodyRow2[0]", "f1_5[0]"),   // Elective deferrals to 401(k), 403(b), etc. (You)
  line2b: tbl("BodyRow2[0]", "f1_6[0]"),   // Elective deferrals (Spouse)
  line3a: tbl("BodyRow3[0]", "f1_7[0]"),   // Add lines 1 and 2 (You)
  line3b: tbl("BodyRow3[0]", "f1_8[0]"),   // Add lines 1 and 2 (Spouse)
  line4a: tbl("BodyRow4[0]", "f1_9[0]"),   // Certain distributions received (You)
  line4b: tbl("BodyRow4[0]", "f1_10[0]"),  // Certain distributions received (Spouse)
  line5a: tbl("BodyRow5[0]", "f1_11[0]"),  // Line 3 minus line 4 (You)
  line5b: tbl("BodyRow5[0]", "f1_12[0]"),  // Line 3 minus line 4 (Spouse)
  line6a: tbl("BodyRow6[0]", "f1_13[0]"),  // Smaller of line 5 or $2,000 (You)
  line6b: tbl("BodyRow6[0]", "f1_14[0]"),  // Smaller of line 5 or $2,000 (Spouse)

  // ── Lines 7–12: Computation ──
  line7: p1("f1_15[0]"),   // Add lines 6a and 6b
  line8: p1("f1_16[0]"),   // AGI (Form 1040, line 11)
  line9: p1("f1_17[0]"),   // Applicable decimal amount from rate table
  line10: p1("f1_18[0]"),  // Multiply line 7 by line 9
  line11: p1("f1_19[0]"),  // Tax liability limitation
  line12: p1("f1_20[0]"),  // Credit (smaller of line 10 or line 11)
} as const;

export const FORM_8880_WORKSHEET_FIELDS = {
  worksheet1: "topmostSubform[0].Page2[0].Col2[0].Pg2Worksheet[0].f2_1[0]",
  worksheet2: "topmostSubform[0].Page2[0].Col2[0].Pg2Worksheet[0].f2_2[0]",
  worksheet3: "topmostSubform[0].Page2[0].Col2[0].Pg2Worksheet[0].f2_3[0]",
} as const;

// ─── Field Mapping ─────────────────────────────────────────────────────────
// Verified against 2025 Schedule 3 fillable PDF debug labels.
// Schedule 3 is a single page.

export const SCHEDULE_3_2025_FIELDS = {
  // ── Header ──
  name: p1("f1_01[0]"),
  ssn: p1("f1_02[0]"),

  // ── Part I: Nonrefundable Credits ──
  line1: p1("f1_03[0]"),    // Foreign tax credit
  line2: p1("f1_04[0]"),    // Child/dependent care (Form 2441)
  line3: p1("f1_05[0]"),    // Education credits (Form 8863)
  line4: p1("f1_06[0]"),    // Retirement savings credit (Form 8880)
  line5a: p1("f1_07[0]"),   // Residential clean energy (Form 5695)
  line5b: p1("f1_08[0]"),   // Energy efficient home improvement (Form 5695)

  // ── Line 6 sub-items ──
  line6a: p1("Line6a_ReadOrder[0].f1_09[0]"), // General business credit (Form 3800)
  line6b: p1("f1_10[0]"),   // Prior year minimum tax (Form 8801)
  line6c: p1("f1_11[0]"),   // Adoption credit (Form 8839)
  line6d: p1("f1_12[0]"),   // Elderly or disabled (Schedule R)
  line6e: p1("f1_13[0]"),   // Reserved
  line6f: p1("f1_14[0]"),   // Clean vehicle credit (Form 8936)
  line6g: p1("f1_15[0]"),   // Mortgage interest credit (Form 8396)
  line6h: p1("f1_16[0]"),   // DC first-time homebuyer (Form 8859)
  line6i: p1("f1_17[0]"),   // Qualified electric vehicle (Form 8834)
  line6j: p1("f1_18[0]"),   // Alternative fuel vehicle refueling (Form 8911)
  line6k: p1("f1_19[0]"),   // Tax credit bonds (Form 8912)
  line6l: p1("f1_20[0]"),   // Form 8978 line 14
  line6m: p1("f1_21[0]"),   // Previously owned clean vehicle (Form 8936)
  // Note: f2_22 in Line6z_ReadOrder is the description field
  line6zDesc: p1("Line6z_ReadOrder[0].f2_22[0]"), // Other nonrefundable credits description
  line6z: p1("f1_23[0]"),   // Other nonrefundable credits amount
  line7: p1("f1_24[0]"),    // Total other nonrefundable credits (6a-6z)
  line8: p1("f1_25[0]"),    // Total nonrefundable credits → 1040 Line 20

  // ── Part II: Other Payments and Refundable Credits ──
  line9: p1("f1_26[0]"),    // Net premium tax credit (Form 8962)
  line10: p1("f1_27[0]"),   // Amount paid with extension request
  line11: p1("f1_28[0]"),   // Excess SS/RRTA withholding
  line12: p1("f1_29[0]"),   // Credit for federal tax on fuels (Form 4136)

  // ── Line 13 sub-items ──
  line13a: p1("Line13_ReadOrder[0].f1_30[0]"), // Form 2439
  line13b: p1("f1_31[0]"),  // Section 1341 credit
  line13c: p1("f1_32[0]"),  // Net elective payment (Form 3800)
  line13d: p1("f1_33[0]"),  // Deferred net 965 tax liability
  line13zDesc: p1("Line13z_ReadOrder[0].f1_34[0]"), // Other refundable credits description
  line13z: p1("f1_35[0]"),  // Other refundable credits amount
  line14: p1("f1_36[0]"),   // Total other payments (13a-13z)
  line15: p1("f1_37[0]"),   // Total → 1040 Line 31
} as const;
