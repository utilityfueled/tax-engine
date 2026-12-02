import type { ComponentProps } from "react";
import { CurrencyField as GroupingCurrencyField } from "./currency-field";
import { onlyRegroupsAmount } from "./source-currency-field";

/**
 * Spec: state/oh-guided-currency-blur.yaml. CurrencyField regroups digits on blur by calling onChange (60000.25 becomes
 * 60,000.25). Before the Ohio draft is confirmed that regroup is saved as an ordinary edit, exactly as before, so the
 * taxpayer confirms the grouped text (Codex's oh-business-native journey pins it). Once `confirmed`, a change between
 * two valid groupings of the same amount is not an edit and is dropped: tabbing through keeps the confirmation and the
 * bound packet. A change from or to an invalid text (a pasted "1,0000" corrected to "10000") is always saved. One component either way, so a confirmation cleared mid-typing does not remount the input.
 */
export function OhioCurrencyField({ value, onChange, confirmed, ...props }: ComponentProps<typeof GroupingCurrencyField> & { confirmed: boolean }) {
  return <GroupingCurrencyField {...props} value={value}
    onChange={next => { if (!confirmed || !onlyRegroupsAmount(value, next, props.allowNegative)) onChange(next); }} />;
}
