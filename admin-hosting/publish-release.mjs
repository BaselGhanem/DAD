/* Privileged operator tool. Never served to the browser. Dry run unless --apply is supplied. */
import {readFile} from 'node:fs/promises';
import {roles,roleLabel} from './public/catalog.mjs';
import {prepareRelease} from './prepare-release.mjs';
const [releaseFile,flag,...extra]=process.argv.slice(2);
if(!releaseFile||extra.length||(flag&&flag!=='--apply'))throw new Error('Usage: node publish-release.mjs release-plan.json [--apply]');
const args=JSON.parse(await readFile(releaseFile,'utf8'));
if(typeof args.projectId!=='string'||! /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(args.projectId))throw new Error('Set an explicit Firebase project ID.');
if(!args.draftIds||Object.keys(args.draftIds).sort().join(',')!==[...roles].sort().join(',')||Object.values(args.draftIds).some(id=>typeof id!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(id))||
 new Set(Object.values(args.draftIds)).size!==roles.length)throw new Error('Provide one distinct, reviewed draft ID for each data-entry department.');
if(process.env.GCLOUD_PROJECT&&process.env.GCLOUD_PROJECT!==args.projectId)throw new Error('Selected gcloud project does not match the release plan.');
const {initializeApp,applicationDefault}=await import('firebase-admin/app');
const {getFirestore,FieldValue}=await import('firebase-admin/firestore');
const db=getFirestore(initializeApp({projectId:args.projectId,credential:applicationDefault()}));
const pointer=db.collection('executivePublished').doc('finance_reference');
await db.runTransaction(async tx=>{
 const drafts={};
 for(const [role,id] of Object.entries(args.draftIds)){
  const doc=db.collection('executiveDrafts').doc(id);
  const snapshot=await tx.get(doc);
  if(!snapshot.exists)throw new Error('Missing '+roleLabel(role)+' draft.');
  const details=await tx.get(doc.collection('rows').limit(51));
  if(details.docs.some(doc=>doc.id!==doc.data().metric))throw new Error('Metric key mismatch in '+roleLabel(role)+' draft.');
  drafts[role]={metadata:snapshot.data(),rows:details.docs.map(d=>d.data())};
 }
 const v=prepareRelease({revision:args.revision,closedThrough:args.closedThrough,drafts});
 const prior=(await tx.get(pointer)).data();
 if(prior?.closedThrough>v.head.closedThrough)throw new Error('Cannot replace a newer release with an earlier reporting close.');
 const targets=Object.entries(v.releases).map(([role,doc])=>[db.collection('executivePublished').doc(role).collection('releases').doc(v.head.revision),doc]);
 for(const [ref] of targets)if((await tx.get(ref)).exists)throw new Error('Revision already exists. No release was overwritten.');
 if(flag==='--apply'){
  for(const [ref,doc] of targets)tx.create(ref,{...doc,publishedAt:FieldValue.serverTimestamp()});
  tx.set(pointer,{...v.head,publishedAt:FieldValue.serverTimestamp()});
 }
 console.log(flag==='--apply'?'Validated transaction for:':'Dry-run valid for:',args.projectId,v.head.revision,v.head.closedThrough);
 console.log('Rows by audience:',Object.fromEntries(Object.entries(v.releases).map(([k,d])=>[k,d.rows.length])));
});
if(flag==='--apply')console.log('Transaction committed.');
