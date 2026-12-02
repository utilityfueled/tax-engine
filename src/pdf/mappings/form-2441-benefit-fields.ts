/** IRS Form 2441 Part III uses these same fields on the final 2025 and draft 2026 pages. */
const p2 = (name: string) => `topmostSubform[0].Page2[0].${name}`;
export const benefitLineNumbers = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31] as const;

export const dependentCareBenefitFields = {
  line12: p2("f2_1[0]"), line13: p2("f2_2[0]"), line14: p2("f2_3[0]"), line15: p2("f2_4[0]"),
  line16: p2("Line16_ReadOrder[0].f2_5[0]"), line17: p2("f2_6[0]"), line18: p2("f2_7[0]"), line19: p2("f2_8[0]"),
  line20: p2("f2_9[0]"), line21: p2("f2_10[0]"), line22: p2("f2_11[0]"), line23: p2("f2_12[0]"),
  line24: p2("f2_13[0]"), line25: p2("f2_14[0]"), line26: p2("f2_15[0]"),
  line27: p2("f2_16[0]"), line28: p2("f2_17[0]"), line29: p2("f2_18[0]"), line30: p2("f2_19[0]"), line31: p2("f2_20[0]"),
  line22No: p2("c2_1[0]"), line22Yes: p2("c2_1[1]"),
} as const;
