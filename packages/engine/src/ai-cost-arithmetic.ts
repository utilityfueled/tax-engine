import Decimal from "decimal.js";
import { MAX_AI_COST_FRACTION_DIGITS } from "./ai-pricing";

// Allow room for whole USD digits, summing attempts and multiplying by run
// counts. The per-attempt price is limited to 14 whole USD digits by safe cents.
export const ExactAiCost = Decimal.clone({ precision: MAX_AI_COST_FRACTION_DIGITS + 40 });
