/**
 * Official PA-40 A 2025 (04-25) field names. Pure data so the client-reachable private paper builder can use them
 * without the review renderer's node:crypto and fs imports.
 */
export const PA_ORDINARY_A_FIELDS={
  "name": "Name (if filing jointly, use name shown first on the PA-40)",
  "ssn": "Enter the Social Security number shown first on the PA-40",
  "owner": "Click on the appropriate oval for taxpayer/spouse/joint to indicate who is reporting the interest income",
  "lines": [
    "1. Enter the amount of interest income reported on your federal retur1. Enter the amount of interest income reported on your federal retur1. Enter the amount of interest income reported on your federal return",
    "2. Enter the amount of tax-exempt interest income reported on Line 2a of your federal return",
    "3. Enter the amount of any other addition adjustments - See the instructions",
    "4. Add the amounts on Lines 1, 2 and 3 and enter the result",
    "5. Enter the amount of interest income from federal Schedule(s) K-1",
    "6. Enter the amount of interest income from direct obligations of the Commonwealth of Pennsylvania",
    "7. Enter the amount of interest income from direct obligations of the U.S. government",
    "8. Enter the amount of any other reduction adjustments - See the instructions",
    "9. Add the amounts on Lines 5, 6, 7 and 8 and enter the result",
    "10. Subtract the amount on Line 9 from the amount on Line 4 and enter the result",
    "11. Enter the amount of any distributions from Life Insurance, Annuity or Endowment Contracts included in federal taxable income",
    "12. Enter the amount of any distributions from Charitable Gift Annuities included in federal taxable income",
    "13. Enter the amount of any distributions from IRC Section 529 Qualified Tuition Programs for non-educational purposes",
    "14. Enter the amount of any distributions from Health/Medical Savings Accounts included in federal taxable income",
    "15. Enter the amount of interest income from PA S corporations and partnership(s), from your PA Schedule(s) RK-1 or federal Schedule(s) K-1",
    "16. Add the amounts on Lines 10 through 15 and enter the result here and include on Line 2 of your PA-40"
  ]
} as const;
