import {audiences,departments,departmentGroups,roles,roleLabel,version} from './public/catalog.mjs';
import {verifyRelease} from './public/release-reader.mjs';
function parseDate(date){
 if(typeof date!=='string'||!/^20\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(date))throw new Error('Use an ISO close date.');
 const ts=new Date(date+'T00:00:00.000Z');
 if(!Number.isFinite(ts.valueOf())||ts.toISOString().slice(0,10)!==date)throw new Error('Close date does not exist.');
 const d=new Date(ts.valueOf()+86400000);
 if(d.getUTCDate()!==1)throw new Error('Actual reporting release must identify the last day of its closed month.');
 return ts;
}
function rowShape(r,metrics){
 if(!r||Object.keys(r).sort().join(',')!=='metric,source,unit,value'||metrics.get(r.metric)!==r.unit||
 !Number.isFinite(r.value)||Math.abs(r.value)>1e12||(r.unit==='COUNT'&&!Number.isInteger(r.value))||
 (r.unit==='PCT'&&Math.abs(r.value)>1000)||
 !['USD','COUNT','PCT'].includes(r.unit)&&r.value<0||
 typeof r.source!=='string'||!r.source.trim()||r.source.length>200)throw new Error('A draft contains an invalid KPI row.');
 return {metric:r.metric,unit:r.unit,value:r.value,source:r.source};
}
export function prepareRelease({revision,closedThrough,drafts}){
 if(!/^[0-9A-Za-z_-]{1,64}$/.test(revision||''))throw new Error('Choose a short immutable version label.');
 const date=parseDate(closedThrough),month=closedThrough.slice(0,7),year=closedThrough.slice(0,4);
 const quarter=date.getUTCMonth()%3===2?year+'-Q'+(Math.floor(date.getUTCMonth()/3)+1):null;
 const head={revision,closedThrough};
 const releases={}, aggregated=Object.fromEntries(audiences.map(a=>[a,{period:null,rows:[]}]));
 if(!drafts||Object.keys(drafts).length!==roles.length)throw new Error('Provide one reviewed draft per department.');
 for(const role of roles){
  const department=departments[role], draft=drafts[role],d=draft?.metadata;
  if(!d||d.role!==role||d.status!=='reviewed'||typeof d.reviewedBy!=='string'||!d.reviewedAt||
  d.schema!==version||d.scenario!=='actual'||d.scope!==department.scope)throw new Error(roleLabel(role)+' needs a reviewed actuals draft.');
  if(department.period==='quarterYtd'?d.period!==year+'-YTD-'+month.slice(-2)&&d.period!==quarter:d.period!==month)throw new Error(roleLabel(role)+' draft has a different close period.');
  const bucket=aggregated[department.audience];
  if(bucket.period!==null&&bucket.period!==d.period)throw new Error('Reporting periods differ within the '+department.audience.toUpperCase()+' audience. Do not mix quarter and YTD.');
  bucket.period=d.period;
  if(!Array.isArray(draft.rows)||!draft.rows.length||draft.rows.length!==d.count||draft.rows.length>departmentGroups[role].length)throw new Error('Draft row count does not match the '+roleLabel(role)+' template.');
  const metrics=new Map(departmentGroups[role].map(m=>[m.id,m.unit])),seen=new Set(bucket.rows.map(r=>r.metric));
  for(const row of draft.rows){
   const valid=rowShape(row,metrics);
   if(seen.has(valid.metric))throw new Error('A draft contains a duplicate metric.');
   seen.add(valid.metric);bucket.rows.push(valid);
  }
 }
 for(const audience of audiences){
  const {period,rows}=aggregated[audience];
  releases[audience]=verifyRelease({audience,...head,currency:'USD',period,scenario:'actual',scope:audience==='cco'?'COMMERCE':'GROUP',rows},audience,head);
 }
 const group=releases.cfo;
 const rows=group.rows.filter(r=>['group_net_revenue','group_gross_profit'].includes(r.metric)).map(r=>({...r,source:'Consolidated Finance'}));
 if(rows.length!==2)throw new Error('CFO must provide canonical consolidated Net Revenue and Gross Profit.');
 releases.finance_reference=verifyRelease({...group,audience:'finance_reference',rows},'finance_reference',head);
 return {head,releases};
}
