import type { ComponentProps } from "react";
import { CurrencyField as GroupingCurrencyField } from "./currency-field";

const ungrouped = (value: string) => value.trim().replaceAll(",", "");

/**
 * CurrencyField for a confirmed source amount. CurrencyField regroups digits on blur by calling onChange (60000.25
 * becomes 60,000.25). That is not an edit, so a change that only adds or removes thousands separators is dropped:
 * the saved original stays as entered and its confirmation is not cleared (keyboard users tab through confirmed amounts).
 * `confirmed` defaults to true. A panel whose draft is not yet confirmed passes false, and then the regroup is saved
 * as an ordinary edit, exactly as CurrencyField does (the grouped text is what the taxpayer then confirms).
 */
export function CurrencyField({ value, onChange, confirmed = true, ...props }: ComponentProps<typeof GroupingCurrencyField> & { confirmed?: boolean }) {
  return <GroupingCurrencyField {...props} value={value}
    onChange={next => { if (!confirmed || ungrouped(next) !== ungrouped(value)) onChange(next); }} />;
}
