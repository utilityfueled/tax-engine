/** Independent literal synthetic 2026 sole-proprietor originals; never production defaults. */
import {Form1099NecSchema,ScheduleCInputSchema} from '@/models/inputs.js';
import {businessExpenseCategories,fictionalBusinessSources} from './pa-ordinary-business-sources.js';
import {pa2026OrdinaryDraftFixture,rebindPA2026Draft} from './pa-2026-ordinary-draft.js';

/** Supported 2025 cost classes only. Receipts mirror the reviewer's taxpayer 8 amounts where a 2025 class exists. */
export const pa2026BusinessExpenses={advertising:'1180.00',officeExpense:'438.27',meals:'640.00',otherExpenses:'1476.00'} as const;

/**
 * Full-year PA resident, one $75,000 W-2 and one all-PA design business (cash method, no inventory,
 * no depreciation, no home office). Two client 1099-NECs plus one manual cashbook receipt.
 */
export function pa2026OrdinaryBusinessDraftFixture(options:{withheld?:string;expenses?:Record<string,string>}={}){
 const f=pa2026OrdinaryDraftFixture('resident');
 const expenses:Record<string,string>={...pa2026BusinessExpenses,...options.expenses};
 f.input.form1099Nec=[
  Form1099NecSchema.parse({taxYear:2026,payer:'Fictional Riverside Brewing Client',payerTin:'91-1000801',accountHolder:'primary',nonemployeeCompensation:'28750.00',federalWithheld:'0',stateWithheld:'0',state:'PA',stateIncome:'28750.00'}),
  Form1099NecSchema.parse({taxYear:2026,payer:'Fictional Museum Store Client',payerTin:'91-1000802',accountHolder:'primary',nonemployeeCompensation:'19400.00',federalWithheld:'0',stateWithheld:'0',state:'PA',stateIncome:'19400.00'}),
 ];
 f.input.scheduleC=ScheduleCInputSchema.parse({accountHolder:'primary',principalBusinessActivity:'Independent design services',businessCode:'541430',accountingMethod:'cash',grossReceipts:'54365.50',returnsAndAllowances:'0',costOfGoodsSold:'0',otherIncome:'0',
  expenses:Object.fromEntries(businessExpenseCategories.map(key=>[key,expenses[key]??'0'])),otherExpenseDescription:'Actual current design software subscriptions',allInvestmentAtRisk:true,w2WagesPaid:'0',ubiaQualifiedProperty:'0',isSST:false,qbiMateriallyParticipated:true});
 const business=fictionalBusinessSources(f.input);
 business.allocation.locations=business.allocation.locations.filter(row=>row.state==='PA');
 const receipt=(receiptId:string,originalNECIndex:number|null,amount:string,month:string,invoice:string,customer:string)=>({receiptId,sourceReference:`Fictional original invoice and deposit ${receiptId}`,transactionReference:`Fictional-deposit-${receiptId}`,
  receivedOn:`2026-${month}-28`,serviceFrom:`2026-${month}-01`,serviceThrough:`2026-${month}-28`,locationId:'PA-center',originalNECIndex,amount,invoiceNumber:invoice,invoiceDate:`2026-${month}-28`,customerName:customer,
  cashbookRecordReference:originalNECIndex===null?`Fictional cashbook page for ${receiptId}`:''});
 business.incomeReceipts=[receipt('brewing',0,'28750.00','03','INV-801','Fictional Riverside Brewing Client'),receipt('museum',1,'19400.00','06','INV-802','Fictional Museum Store Client'),receipt('walk-in',null,'6215.50','09','INV-803','Fictional unreported walk-in clients')];
 business.manualCashbook={status:'actual_receipts',sourceReference:'Fictional complete manual cashbook for client payments without a 1099'};
 business.expenseCategories=Object.fromEntries(businessExpenseCategories.map(category=>[category,{status:category in expenses&&expenses[category]!=='0'?'receipts':'known_none',sourceReference:'Fictional complete actual '+category+' expense review'}]));
 business.expenseReceipts=business.expenseReceipts.filter(row=>row.category in expenses&&expenses[row.category]!=='0').map(row=>({...row,amountPaid:expenses[row.category],businessAmount:expenses[row.category]}));
 for(const category of Object.keys(expenses))if(expenses[category]!=='0'&&!business.expenseReceipts.some(row=>row.category===category)){
  const template=business.expenseReceipts[0];
  business.expenseReceipts.push({...template,receiptId:'expense-'+category,transactionReference:'Fictional-cost-'+category,vendorName:'Fictional '+category+' supplier',invoiceNumber:'COST-'+category,category,description:'Actual current commercial business '+category,amountPaid:expenses[category],businessAmount:expenses[category]});
 }
 Object.assign(f.input.paResidencySources,{businesses:[business]});
 f.input.w2s[0].stateTaxWithheld=options.withheld??'3857.00';
 rebindPA2026Draft(f);
 return {...f,business};
}
