import type { ComponentProps } from "react";
import { CurrencyField as GroupingCurrencyField, isValidCurrencyValue } from "./currency-field";

const ungrouped = (value: string) => value.trim().replaceAll(",", "");

/**
 * True only when both texts are valid amounts that differ by thousands separators alone (60000.25 and 60,000.25). A change
 * from or to an invalid text is a real edit: a pasted "1,0000" must be correctable by typing "10000".
 */
export function onlyRegroupsAmount(previous: string, next: string, allowNegative = false) {
  return ungrouped(previous) === ungrouped(next)
    && isValidCurrencyValue(previous, allowNegative) && isValidCurrencyValue(next, allowNegative);
}

/**
 * CurrencyField for a confirmed source amount. CurrencyField regroups digits on blur by calling onChange (60000.25
 * becomes 60,000.25). That is not an edit, so a change between two valid groupings of the same amount is dropped:
 * the saved original stays as entered and its confirmation is not cleared (keyboard users tab through confirmed amounts).
 */
export function CurrencyField({ value, onChange, ...props }: ComponentProps<typeof GroupingCurrencyField>) {
  return <GroupingCurrencyField {...props} value={value}
    onChange={next => { if (!onlyRegroupsAmount(value, next, props.allowNegative)) onChange(next); }} />;
}
