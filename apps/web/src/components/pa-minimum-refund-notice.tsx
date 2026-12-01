import {formatGuidedCurrency} from '@/lib/guided-currency';

export function PAMinimumRefundNotice({requestedRefund}: {requestedRefund: string | undefined}) {
  if (requestedRefund === undefined) return null;

  return <p>
    You requested a {formatGuidedCurrency(requestedRefund)} Pennsylvania cash refund on PA-40 line 30.{' '}
    Pennsylvania will not issue a cash refund on this $1 overpayment.{' '}
    The estimated payable Pennsylvania refund is $0.
  </p>;
}
