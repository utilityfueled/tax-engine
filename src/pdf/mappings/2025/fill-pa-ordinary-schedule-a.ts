/** Official PA-40A2025, actual single-primary ordinary review only. */
import {StandardFonts,type PDFDocument} from 'pdf-lib';
import type {TaxYearInput} from '@/models/inputs.js';
import type {TaxReturnResult} from '@/models/outputs.js';
import {assertPAOrdinaryReturnReview,type PreparedPAOrdinaryReturnReview} from '../../pa-ordinary-return-review-context.js';
import {assertPdfExportAllowed,markReviewPdf} from '../../export-policy.js';
import {loadReviewTemplate} from '../../pdf-utils.js';
import {PA_ORDINARY_A_FIELDS} from './pa-ordinary-schedule-a-fields.js';
export {PA_ORDINARY_A_FIELDS};
/** Validate original-bound authority before reading the immutable official template. */
export async function fillPAOrdinaryScheduleA(input:TaxYearInput,result:TaxReturnResult,blankPdfPath:string,token?:PreparedPAOrdinaryReturnReview):Promise<PDFDocument|undefined>{
 assertPdfExportAllowed(input.taxpayer.taxYear,result.taxYear);
 const schedule=assertPAOrdinaryReturnReview(input,result,token).scheduleA;if(!schedule)return;
 const doc=await loadReviewTemplate(blankPdfPath,2025),form=doc.getForm(),font=await doc.embedFont(StandardFonts.Helvetica),fields=PA_ORDINARY_A_FIELDS;
 const put=(name:string,value:string)=>{
  const field=form.getTextField(name),widgets=field.acroField.getWidgets();
  if(!widgets.length)throw Error('Actual PA interest review field has no physical widget');
  const width=Math.min(...widgets.map(widget=>widget.getRectangle().width))-4,height=Math.min(...widgets.map(widget=>widget.getRectangle().height))-2,max=field.getMaxLength();
  const fits=(size:number)=>(max===undefined||value.length<=max)&&font.widthOfTextAtSize(value,size)<=width&&font.heightAtSize(size)<=height;
  if(!fits(7))throw Error('Actual PA interest money cannot fit the physical field at readable size');
  let size=10;while(size>7&&!fits(size))size-=0.25;field.setText(value);field.setFontSize(size);
 };
 put(fields.name,schedule.claimantName);put(fields.ssn,'');form.getCheckBox(fields.owner).check();
 if(schedule.lines.length!==16)throw Error('Actual PA interest paper requires all sixteen original-derived lines');
 fields.lines.forEach((name,index)=>put(name,schedule.lines[index]));
 put('3. Description','');put('8. Description',schedule.lines[7]==='0'?'':'NONRESIDENCY PERIOD INTEREST');
 form.updateFieldAppearances(font);await markReviewPdf(doc);return doc;
}
