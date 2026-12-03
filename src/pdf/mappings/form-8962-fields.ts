const field = (page: number, number: number, group = '') => `topmostSubform[0].Page${page}[0].${group}f${page}_${number}[0]`;
const check = (page: number, group: number, index: number) => `topmostSubform[0].Page${page}[0].c${page}_${group}[${index}]`;
/** Final2025 template fields independently inspected against page labels/widgets. */
export const FORM_8962_FIELDS = {
  name: field(1, 1), ssn: field(1, 2), line1: field(1, 3), line2a: field(1, 4), line2b: field(1, 5),
  line3: field(1, 6), line4: field(1, 7), line5: field(1, 8), line7: field(1, 9), line8a: field(1, 10), line8b: field(1, 11),
  marriedSeparate: check(1, 1, 0), regions: [check(1, 2, 0), check(1, 2, 1), check(1, 2, 2)],
  line9Yes: check(1, 4, 0), line9No: check(1, 4, 1), line10Yes: check(1, 5, 0), line10No: check(1, 5, 1),
  annual: Array.from({ length: 6 }, (_, index) => field(1, index + 13, 'Part2Table1[0].BodyRow1[0].')),
  monthly: Array.from({ length: 12 }, (_, month) => Array.from({ length: 6 }, (_, column) => field(1, 19 + 6 * month + column, `Part2Table2[0].BodyRow${month + 1}[0].`))),
  line24: field(1, 91), line25: field(1, 92), line26: field(1, 93), line27: field(1, 94), line28: field(1, 95), line29: field(1, 96),
  allocations: Array.from({ length: 4 }, (_, period) => Array.from({ length: 7 }, (_, column) => field(2, 1 + 7 * period + column, column >= 4 ? `Lines${period + 30}e-g[0].` : ''))),
  line34Yes: check(2, 1, 0), line34No: check(2, 1, 1), marriage: Array.from({ length: 8 }, (_, index) => field(2, index + 29)),
} as const;
