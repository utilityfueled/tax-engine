/** Each actual M return has its own account; do not total these as available cash. */
import type {SeparateStatePreviewMetrics} from '@/lib/guided-interview-bridge';
import {formatGuidedCurrency} from '@/lib/guided-currency';
import {PAMinimumRefundNotice} from './pa-minimum-refund-notice';

export function PASeparateReturnPreview({metrics}: {metrics: SeparateStatePreviewMetrics}) {
  return <section aria-label="Pennsylvania separate returns">
    <h3>Two Pennsylvania returns</h3>
    <p>Each return keeps its own tax and refund. Federal amounts are shown separately. Supported PA40 and Schedule SP review pages require current source validation. Filing and separate local returns remain unqualified.</p>
    {metrics.returns.map(row => {
      const owner = row.accountHolder === 'primary' ? 'Primary' : 'Spouse';
      return <article className="guided-card" key={row.accountHolder} aria-label={`${owner} PA return`}>
        <h4>{row.displayName ?? owner} — separate PA return</h4>
        <dl>
          <dt>Tax before credits</dt><dd>{formatGuidedCurrency(row.stateTax)}</dd>
          <dt>Payments</dt><dd>{formatGuidedCurrency(row.stateWithholding)}</dd>
          {row.paNonpayableRefund === undefined && <><dt>Requested refund</dt><dd>{formatGuidedCurrency(row.stateRefund)}</dd></>}
          <dt>Amount due</dt><dd>{formatGuidedCurrency(row.stateAmountOwed)}</dd>
        </dl>
        <PAMinimumRefundNotice requestedRefund={row.paNonpayableRefund} />
      </article>;
    })}
  </section>;
}
