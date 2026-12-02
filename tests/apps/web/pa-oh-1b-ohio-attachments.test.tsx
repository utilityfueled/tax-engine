// Spec: state/pa-oh-reciprocal-pairs.yaml guided-1b-ohio-attachments. Ohio 2025 IT 1040 booklet printed page 5: "When
// claiming withholding, include the proper withholding schedule(s) as well as copies of your wage and income statements."
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { PAReciprocalOhioRefundDetails } from '@/components/guided-interview/pa-reciprocal-ohio-refund-details';
import { emptyGuidedPAReciprocalOhioRefundSources } from '@/lib/guided-pa-reciprocal-ohio-refund';

it('tells the PA resident to include the Schedule of Ohio Withholding and the W-2 copies with the Ohio IT 1040', () => {
  const html = renderToStaticMarkup(<PAReciprocalOhioRefundDetails originalInput={null} data={emptyGuidedPAReciprocalOhioRefundSources()} onChange={() => {}} />);
  expect(html.replace(/\s+/gu, ' ')).toContain('With the Ohio IT 1040 that claims the refund, complete the Schedule of Ohio Withholding and include copies of the W-2s that show the Ohio tax withheld (Ohio 2025 IT 1040 instructions, pages 5 and 17).');
});
