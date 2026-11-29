/** Payment timing for actual unreimbursed expenses under IRC §23(a)(2) and (e). */
export function isForm8839ExpenseClaimYear(
  paymentYear: number,
  taxYear: number,
  finalYear: number | null,
  isForeignAdoption: boolean,
): boolean {
  if (finalYear === null) return !isForeignAdoption && paymentYear === taxYear - 1;
  if (finalYear !== taxYear) return paymentYear === taxYear;
  return isForeignAdoption || paymentYear >= taxYear - 1;
}

/** An annual payment total cannot establish payment before the 18th birthday. */
export function form8839ExpenseAgeError(
  paymentYear: number,
  birthYear: number | undefined,
  latestBirthYear: number,
  incapableOfSelfCareWhenPaid: boolean | undefined,
): string | undefined {
  if (birthYear !== undefined && (!Number.isInteger(birthYear) || birthYear < 1900 || birthYear > latestBirthYear)) {
    return `Reconcile the child's birth year with the return and adoption finality before claiming the ${paymentYear} expenses.`;
  }
  if (incapableOfSelfCareWhenPaid === true) return undefined;
  if (birthYear === undefined) {
    return `Enter the child's actual birth year or confirm incapacity for self-care when all claimed ${paymentYear} expenses were paid.`;
  }
  const ageReached = paymentYear - birthYear;
  if (ageReached < 18) return undefined;
  if (ageReached === 18) {
    return `Review payment dates for ${paymentYear}, the year the child turned 18. The annual total cannot show which expenses were paid before the birthday.`;
  }
  return `The child was already 18 throughout ${paymentYear}. Confirm physical or mental incapacity for self-care when all expenses in that row were paid.`;
}
