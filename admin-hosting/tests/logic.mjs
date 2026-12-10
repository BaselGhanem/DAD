import assert from 'node:assert/strict';
import {validate,groups,headers,version} from '../public/catalog.mjs';
import {verifyRelease} from '../public/release-reader.mjs';
const hdr=(role,period,scenario='actual')=>[['Setting','Value'],['Schema',version],['Workspace',role.toUpperCase()],['Period',period],['Scenario',scenario],['Scope',role==='cco'?'COMMERCE':'GROUP']];
const datum=(m,val,source='Test source')=>[m.id,m.section,m.label,m.unit,val,source];
for(const role of ['ceo','cfo','cco']){
 const data=[headers,datum(groups[role][0],0)];
 const settings=hdr(role,role==='ceo'?'2026-Q3':'2026-10');
 assert.equal(validate(role,settings,data).errors.length,0);
 assert.ok(validate(role,settings,[...data,data[1]]).errors.some(e=>e.includes('duplicate')));
 assert.ok(validate(role,settings,[headers,datum(groups[role][0],'12')]).errors.length);
 assert.ok(validate(role,settings,[headers,datum(groups[role][0],12,'')]).errors.length);
}
assert.ok(validate('cco',hdr('cco','2026-10'),[headers,datum(groups.cfo[0],1)]).errors.length);
assert.ok(validate('ceo',hdr('ceo','2026-12'),[headers,datum(groups.ceo[0],1)]).errors.length);
const head={revision:'r1',closedThrough:'2026-10-31'};
const release={audience:'finance_reference',...head,currency:'USD',period:'2026-10',scenario:'actual',scope:'GROUP',rows:[{metric:groups.cfo[0].id,unit:'USD',value:0,source:'fixture'}]};
assert.equal(verifyRelease(release,'finance_reference',head),release);
assert.throws(()=>verifyRelease({...release,revision:'r2'},'finance_reference',head));
assert.throws(()=>verifyRelease({...release,rows:[{...release.rows[0],metric:'group_available_cash'}]},'finance_reference',head));
console.log('Metric validation and release consistency checks passed.');
const {prepareRelease}=await import('../prepare-release.mjs');
const mkDraft=(role,period,metrics)=>{
 const rows=metrics.map(m=>({metric:m.id,unit:m.unit,value:13,source:'Restricted original source'}));
 return {metadata:{role,status:'reviewed',reviewedBy:'reviewer',reviewedAt:true,schema:version,scenario:'actual',scope:role==='cco'?'COMMERCE':'GROUP',period,count:rows.length},rows};
};
const drafts={ceo:mkDraft('ceo','2026-YTD-10',groups.ceo.slice(0,2)),cfo:mkDraft('cfo','2026-10',groups.cfo.slice(0,3)),cco:mkDraft('cco','2026-10',groups.cco.slice(0,2))};
const args={revision:'close-2026-10-r1',closedThrough:'2026-10-31',drafts};
const plan=prepareRelease(args);
assert.equal(plan.releases.finance_reference.rows.length,2);
assert.equal(plan.releases.finance_reference.rows[0].value,plan.releases.cfo.rows[0].value);
assert.equal(plan.releases.finance_reference.rows[0].source,'Consolidated Finance');
assert.equal(plan.releases.cco.rows[0].metric,'ims_net_usd');
assert.throws(()=>prepareRelease({...args,closedThrough:'2026-10-30'}));
assert.throws(()=>prepareRelease({...args,drafts:{...drafts,cco:mkDraft('cco','2026-09',groups.cco.slice(0,2))}}));
assert.throws(()=>prepareRelease({...args,drafts:{...drafts,cfo:mkDraft('cfo','2026-10',groups.cfo.slice(0,1))}}));
console.log('Privileged publication preparation checks passed.');
