import type { ComponentProps } from "react";
import { CurrencyField as GroupingCurrencyField } from "./currency-field";

const ungrouped = (value: string) => value.trim().replaceAll(",", "");

/**
 * Spec: state/oh-guided-currency-blur.yaml. CurrencyField regroups digits on blur by calling onChange (60000.25 becomes
 * 60,000.25). Before the Ohio draft is confirmed that regroup is saved as an ordinary edit, exactly as before, so the
 * taxpayer confirms the grouped text (Codex's oh-business-native journey pins it). Once `confirmed`, a change that only
 * adds or removes thousands separators is not an edit and is dropped: tabbing through keeps the confirmation and the
 * bound packet. One component either way, so a confirmation cleared mid-typing does not remount the input.
 */
export function OhioCurrencyField({ value, onChange, confirmed, ...props }: ComponentProps<typeof GroupingCurrencyField> & { confirmed: boolean }) {
  return <GroupingCurrencyField {...props} value={value}
    onChange={next => { if (!confirmed || ungrouped(next) !== ungrouped(value)) onChange(next); }} />;
}
