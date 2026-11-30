import { ensureHostedAppSchema, getHostedServerDatabase } from "./hosted-server-db";
import Decimal from "decimal.js";
import { bindLockedHostedAiCreditIssuance, lockAndValidateHostedAiCreditIssuance, type HostedAiCreditCheckoutProof } from "./hosted-ai-credit-issuance";
import { hostedAiIncludedCycleKeys } from "./hosted-ai-helper-billing";
import { configuredStripeBillingMode, withHostedAiStorageMode } from "./hosted-ai-storage-mode";

type HostedAiEnvironment = Record<string, string | undefined>;

export interface HostedAiBudgetSnapshot {
  ownerId: string;
  cycleKey: string;
  includedBudgetCents: number;
  includedUsedCents: number;
  includedRemainingCents: number;
  purchasedBudgetCents: number;
  purchasedUsedCents: number;
  purchasedRemainingCents: number;
  totalRemainingCents: number;
}

export interface RecordHostedAiCreditPurchaseInput {
  checkoutSessionId: string;
  ownerId: string;
  stripeCustomerId: string | null;
  amountPaidCents: number;
  creditedBudgetCents: number;
  currency: string;
  createdAt: string;
  eventId: string;
  eventType: "checkout.session.completed" | "checkout.session.async_payment_succeeded";
  checkoutProof?: HostedAiCreditCheckoutProof;
}

function coerceCount(value: unknown) {
  const amount = new Decimal(String(value ?? 0));
  if (!amount.isFinite() || amount.isNegative() || !amount.isInteger() || amount.gt(Number.MAX_SAFE_INTEGER)) throw new Error("Invalid AI budget cents.");
  return amount.toNumber();
}

export async function getHostedAiBudgetSnapshot(
  env: HostedAiEnvironment,
  {
    ownerId,
    cycleKey,
    includedBudgetCents
  }: {
    ownerId: string;
    cycleKey: string;
    includedBudgetCents: number;
  }
): Promise<HostedAiBudgetSnapshot> {
  await ensureHostedAppSchema(env);
  const { pool } = await getHostedServerDatabase(env);
  const { rows: [balance] } = await withHostedAiStorageMode(pool, configuredStripeBillingMode(env), false,
    client => client.query(
      `
        SELECT
          (SELECT COALESCE(SUM(credited_budget_cents), 0) FROM hosted_ai_credit_purchases WHERE owner_id=$1) AS purchased_budget_cents,
          (SELECT COALESCE(SUM(included_charge_cents), 0) FROM hosted_ai_usage_ledger WHERE owner_id=$1 AND cycle_key=ANY($2::text[]))
            + (SELECT COALESCE(SUM(included_charge_cents - included_refund_cents + included_reserved_cents),0) FROM hosted_ai_reservations WHERE owner_id=$1 AND cycle_key=ANY($2::text[])) AS included_used_cents,
          (SELECT COALESCE(SUM(purchased_charge_cents), 0) FROM hosted_ai_usage_ledger WHERE owner_id=$1)
            + (SELECT COALESCE(SUM(purchased_charge_cents - purchased_refund_cents + purchased_reserved_cents),0) FROM hosted_ai_reservations WHERE owner_id=$1) AS purchased_used_cents;
      `,
      [ownerId, hostedAiIncludedCycleKeys(cycleKey)]
    ));

  const purchasedBudgetCents = coerceCount(balance.purchased_budget_cents);
  const includedUsedCents = coerceCount(balance.included_used_cents);
  const purchasedUsedCents = coerceCount(balance.purchased_used_cents);
  const includedRemainingCents = coerceCount(Decimal.max(0, new Decimal(includedBudgetCents).minus(includedUsedCents)).toFixed());
  const purchasedRemainingCents = coerceCount(Decimal.max(0, new Decimal(purchasedBudgetCents).minus(purchasedUsedCents)).toFixed());

  return {
    ownerId,
    cycleKey,
    includedBudgetCents,
    includedUsedCents,
    includedRemainingCents,
    purchasedBudgetCents,
    purchasedUsedCents,
    purchasedRemainingCents,
    totalRemainingCents: coerceCount(new Decimal(includedRemainingCents).plus(purchasedRemainingCents).toFixed())
  };
}

export async function recordHostedAiCreditPurchase(
  env: HostedAiEnvironment,
  input: RecordHostedAiCreditPurchaseInput
) {
  await ensureHostedAppSchema(env);
  const { pool } = await getHostedServerDatabase(env);
  const mode = configuredStripeBillingMode(env);
  if (input.checkoutProof && input.checkoutProof.livemode !== (mode === "live")) throw new Error("Checkout proof has the wrong billing mode.");
  return withHostedAiStorageMode(pool, mode, true, async client => {
    const original = await lockAndValidateHostedAiCreditIssuance(client, input);
    const receipt = await client.query(`
      INSERT INTO hosted_billing_events (event_id, event_type, created_at, event_product, credit_checkout_session_id)
      VALUES ($1, $2, $3::timestamptz, 'ai-credit', $4)
      ON CONFLICT (event_id) DO NOTHING RETURNING event_id
    `, [input.eventId, input.eventType, input.createdAt, input.checkoutSessionId]);
    const terms = [input.checkoutSessionId, input.ownerId, input.stripeCustomerId,
      input.amountPaidCents, input.creditedBudgetCents, input.currency];
    if (receipt.rows.length === 0) {
      // ON CONFLICT has waited for the original transaction. Historical rows
      // lack a Session binding; even with an exact purchase they authorize no write.
      const { rows } = await client.query<{ matches: boolean }>(`
        SELECT purchase.owner_id=$2 AND purchase.stripe_customer_id IS NOT DISTINCT FROM $3::text
          AND purchase.amount_paid_cents=$4 AND purchase.credited_budget_cents=$5 AND purchase.currency=$6
          AND receipt.event_type=$8 AND receipt.created_at=$9::timestamptz
          AND ((receipt.event_product='ai-credit' AND receipt.credit_checkout_session_id=$1)
            OR (receipt.event_product IS NULL AND receipt.credit_checkout_session_id IS NULL)) AS matches
        FROM hosted_billing_events receipt
        JOIN hosted_ai_credit_purchases purchase ON purchase.checkout_session_id=$1
        WHERE receipt.event_id=$7
      `, [...terms, input.eventId, input.eventType, input.createdAt]);
      if (rows[0]?.matches !== true || original?.checkoutSessionId === null) {
        throw new Error("Checkout receipt conflicts with retained purchase or issuance.");
      }
      return false;
    }
    await bindLockedHostedAiCreditIssuance(client, original, input.checkoutSessionId);
    const inserted = await client.query(`
      INSERT INTO hosted_ai_credit_purchases (checkout_session_id, owner_id, stripe_customer_id,
        amount_paid_cents, credited_budget_cents, currency, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7::timestamptz)
      ON CONFLICT (checkout_session_id) DO NOTHING RETURNING checkout_session_id
    `, [...terms, input.createdAt]);
    if (inserted.rows.length === 0) {
      // This separate read sees a concurrently committed row after the unique
      // index conflict has finished waiting.
      const { rows } = await client.query<{ matches: boolean }>(`
        SELECT owner_id = $2 AND stripe_customer_id IS NOT DISTINCT FROM $3::text
          AND amount_paid_cents = $4 AND credited_budget_cents = $5 AND currency = $6 AS matches
        FROM hosted_ai_credit_purchases WHERE checkout_session_id = $1
      `, terms);
      if (rows[0]?.matches !== true) throw new Error("Paid Checkout facts conflict with the retained credit purchase.");
    }
    return inserted.rows.length > 0;
  });
}
