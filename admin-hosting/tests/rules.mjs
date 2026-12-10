/* Run this only against the local Firestore emulator using a demo-* project. */
import {readFile} from 'node:fs/promises';
import {assertFails,assertSucceeds,initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,serverTimestamp,writeBatch,updateDoc} from 'firebase/firestore';
const projectId='demo-dad-executive';
const env=await initializeTestEnvironment({projectId,firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}});
try{
 await env.clearFirestore();
 const profile=(email,role,canUpload=true)=>({email,role,canUpload,active:true});
 await env.withSecurityRulesDisabled(async c=>{
  for(const [uid,email,role,canUpload] of [['admin','admin@example.test','admin',true],['finance','finance@example.test','finance',true],['ceo','ceo@example.test','operations',true],['viewer','viewer@example.test','executive_cco',false]])await setDoc(doc(c.firestore(),'executiveAccounts',uid),profile(email,role,canUpload));
  await setDoc(doc(c.firestore(),'executivePublished','finance_reference'),{revision:'r1'});
  await setDoc(doc(c.firestore(),'executivePublished','cfo','releases','r1'),{revision:'r1'});
 });
 const auth=(uid,verified=true,email=uid+'@example.test')=>env.authenticatedContext(uid,{email,email_verified:verified,firebase:{sign_in_provider:'google.com'}}).firestore();
 const f=auth('finance'),ceo=auth('ceo'),admin=auth('admin'),viewer=auth('viewer');
 const d=(db,id)=>doc(db,'executiveDrafts',id);
 const row={metric:'group_net_revenue',unit:'USD',value:0,source:'fixture'};
 const draft=(uid,role='finance',extra={})=>({uid,role,scope:role==='commercial'?'COMMERCE':'GROUP',period:role==='operations'?'2026-Q3':'2026-10',scenario:'actual',schema:'DAD-DEPT-KPI-2',count:1,createdAt:serverTimestamp(),status:'submitted',...extra});
 function send(db,id,metadata,detail=row){
  const ref=d(db,id),batch=writeBatch(db);
  batch.set(ref,metadata);batch.set(doc(ref,'rows',detail.metric),detail);return batch.commit();
 }
 await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(),'executivePublished','finance_reference')));
 await assertFails(send(auth('finance',false),'notVerified',draft('finance')));
 await assertFails(send(auth('stranger'),'unlisted',draft('stranger')));
 await assertSucceeds(send(f,'ok',draft('finance')));
 const wide=writeBatch(f), wideDoc=d(f,'wide');
 wide.set(wideDoc,draft('finance','finance',{count:9}));
 for(const metric of ['group_net_revenue','group_gross_profit','group_ebitda','group_operating_cash_flow','group_available_cash','group_receivables','group_inventory','group_payables','group_capex'])wide.set(doc(wideDoc,'rows',metric),{...row,metric});
 await assertSucceeds(wide.commit());
 await assertFails(send(ceo,'wrongOwner',draft('ceo','operations')));
 await assertFails(send(f,'wrongUnit',draft('finance'),{...row,unit:'COUNT'}));
 await assertFails(send(viewer,'noUpload',draft('viewer','commercial'),{metric:'ims_net_usd',unit:'USD',value:10,source:'fixture'}));
 await assertFails(getDoc(d(ceo,'ok')));
 await assertFails(setDoc(doc(d(f,'ok'),'rows','group_gross_profit'),{...row,metric:'group_gross_profit'}));
 await assertFails(updateDoc(d(f,'ok'),{status:'reviewed',reviewedBy:'finance',reviewedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(d(admin,'ok'),{status:'reviewed',reviewedBy:'admin',reviewedAt:serverTimestamp()}));
 await assertFails(setDoc(doc(f,'executiveAccounts','finance'),{role:'admin'}));
 await assertFails(setDoc(doc(admin,'executiveAccounts','extra-admin'),{...profile('extra@example.test','admin'),updatedBy:'admin',updatedAt:serverTimestamp()}));
 await assertSucceeds(setDoc(doc(admin,'executiveAccounts','extra-finance'),{...profile('extra-finance@example.test','finance'),updatedBy:'admin',updatedAt:serverTimestamp()}));
 await assertFails(getDoc(doc(f,'executivePublished','finance_reference')));
 await assertSucceeds(getDoc(doc(viewer,'executivePublished','finance_reference')));
 await assertFails(getDoc(doc(viewer,'executivePublished','cfo','releases','r1')));
 await assertFails(setDoc(doc(admin,'executivePublished','finance_reference'),{revision:'r2'}));
 await assertSucceeds(updateDoc(doc(admin,'executiveAccounts','finance'),{active:false,updatedBy:'admin',updatedAt:serverTimestamp()}));
 await assertFails(getDoc(d(f,'ok')));
 console.log('Firestore emulator permission cases passed.');
}finally{await env.cleanup();}
