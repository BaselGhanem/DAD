import {groups,audiences,scenarios} from './catalog.mjs';
const revisionPattern=/^[a-zA-Z0-9_-]{1,64}$/;
const isoDate=/^20[0-9]{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])$/;
const references=new Set(['group_net_revenue','group_gross_profit']);
export function verifyRelease(data,audience,head){
 const owners=audience==='finance_reference'?'cfo':audience;
 const metrics=new Map(groups[owners].filter(m=>audience!=='finance_reference'||references.has(m.id)).map(m=>[m.id,m.unit]));
 if(!data||data.revision!==head.revision||data.closedThrough!==head.closedThrough||data.audience!==audience||
  data.currency!=='USD'||typeof data.period!=='string'||!/^20[0-9]{2}-(?:Q[1-4]|YTD-(?:0[1-9]|1[0-2])|0[1-9]|1[0-2])$/.test(data.period)||
  !scenarios.includes(data.scenario)||data.scope!==(audience==='cco'?'COMMERCE':'GROUP')||
  !Array.isArray(data.rows)||!data.rows.length||data.rows.length>metrics.size)throw new Error('Release metadata not valid.');
 const seen=new Set();
 for(const r of data.rows){
  if(!r||seen.has(r.metric)||r.unit!==metrics.get(r.metric)||!metrics.has(r.metric)||!Number.isFinite(r.value)||
   typeof r.source!=='string'||!r.source.trim()||r.source.length>200)throw new Error('Release row not valid.');
  seen.add(r.metric);
 }
 return data;
}
export async function readLatestRelease(f,db,role){
 if(!audiences.includes(role)) throw new Error('Unknown audience.');
 const head=(await f.getDocFromServer(f.doc(db,'executivePublished','finance_reference'))).data();
 if(!head)return null;
 if(!revisionPattern.test(head.revision||'')||!isoDate.test(head.closedThrough||''))throw new Error('Release pointer not valid.');
 const [shared,workspace]=await Promise.all(['finance_reference',role].map(a=>f.getDocFromServer(f.doc(db,'executivePublished',a,'releases',head.revision))));
 return {revision:head.revision,closedThrough:head.closedThrough,shared:verifyRelease(shared.data(),'finance_reference',head),workspace:verifyRelease(workspace.data(),role,head)};
}
