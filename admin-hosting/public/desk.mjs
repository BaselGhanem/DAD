import {firebaseConfig} from './firebase-config.mjs';
import {groups,roles,departments,departmentGroups,audiences,executiveReaders,roleLabel,version,validate} from './catalog.mjs';
import {readLatestRelease} from './release-reader.mjs';
import {downloadTemplate,readWorkbook} from './workbook.mjs';
const $=id=>document.getElementById(id);
const el=(kind,text,cls)=>{const n=document.createElement(kind);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const show=(id,on)=>{$(id).hidden=!on;};
const status=(text,error=false)=>{$('globalStatus').textContent=text;$('globalStatus').dataset.error=String(error);};
const values=new Intl.NumberFormat('en',{maximumFractionDigits:6});
const countFmt=new Intl.NumberFormat('en');
let a,f,auth,db,profile,user,preview,importRevision=0,session=0;
const same=(u,s)=>auth.currentUser?.uid===u?.uid&&session===s;
const fail=(e)=>{
 return e?.code==='permission-denied'?'Access declined. Check account permissions and template role.':
 e?.code?.startsWith('auth/')?'Sign-in did not complete. Use your approved Google account.':
 'The request did not complete. Refresh and check the status before retrying.';
};
function button(text,click){const b=el('button',text,'quiet');b.addEventListener('click',click);return b;}
function resetImport(){
 importRevision++;preview=null;show('preview',false);show('problems',false);
 $('previewRows').replaceChildren();$('problems').replaceChildren();$('importStatus').textContent='';$('workbook').value='';
}
function reset(){
 profile=user=null;resetImport();show('release',false);$('releaseResults').replaceChildren();show('editor',false);show('history',false);show('adminPanel',false);
 $('draftQueue').replaceChildren();$('draftDetail').replaceChildren();$('accounts').replaceChildren();$('accountForm').reset();
}
const isEditor=()=>profile?.role==='admin'||(roles.includes(profile?.role)&&profile?.canUpload===true);
function setEditor(){
 const role=profile.role,isAdmin=role==='admin';
 const option=(value,label)=>{const o=el('option',label);o.value=value;return o;};
 const opts=isAdmin?roles:roles.includes(role)?[role]:[];
 $('workspace').replaceChildren(...opts.map(x=>option(x,roleLabel(x))));
 const reportOpts=isAdmin?audiences:executiveReaders.includes(role)?[role.slice(10)]:[];
 $('releaseRole').replaceChildren(...reportOpts.map(x=>option(x,x.toUpperCase())));
 $('roleBadge').textContent=isAdmin?'Administrator · all departments':roleLabel(role);
 $('accountRole').replaceChildren(...[...roles,...executiveReaders].map(x=>option(x,roleLabel(x))));
 show('release',reportOpts.length>0);show('releaseRoleControl',isAdmin);
 show('editor',isEditor());show('history',isEditor());show('adminPanel',isAdmin);
 $('historyTitle').textContent=isAdmin?'Recent department submissions':'My recent department submissions';
}
async function connect(){
 if(!['apiKey','authDomain','projectId','appId'].every(k=>firebaseConfig[k]?.trim())){
  status('Workspace is not connected yet. No sign-in or upload is available.',true);return;
 }
 try{
  const prefix='https://www.gstatic.com/firebasejs/13.4.0/firebase-';
  const [sdk,aSdk,fSdk]=await Promise.all([import(prefix+'app.js'),import(prefix+'auth.js'),import(prefix+'firestore.js')]);
  a=aSdk;f=fSdk;
  const app=sdk.initializeApp(firebaseConfig);
  auth=a.getAuth(app);db=f.getFirestore(app);
  await a.setPersistence(auth,a.browserSessionPersistence);
  a.onAuthStateChanged(auth, async record=>{
   const s=++session;
   reset();show('signInPanel',!record);show('signOut',!!record);
   $('userEmail').textContent=record?.email||'';
   if(!record){status('Sign in to continue.');return;}
   status('Checking your assigned access…');
   if(!record.emailVerified){status('A verified Google email is required.',true);return;}
   try {
    const doc=await f.getDocFromServer(f.doc(db,'executiveAccounts',record.uid));
    if(!same(record,s))return;
    const account=doc.data();
    if(!account?.active||account.email!==record.email||![...roles,...executiveReaders,'admin'].includes(account.role)){
     status('Access has not been granted for this account. Contact your workspace administrator.',true);return;
    }
    user=record;profile=account;setEditor();
    status(isEditor()?'Secure workspace connected. No report values are visible to anonymous users.':executiveReaders.includes(profile.role)?'Secure executive reader connected. This account cannot submit drafts.':'Signed in successfully. This account is not authorized to submit drafts.');
    if(profile.role==='admin'||executiveReaders.includes(profile.role))void loadRelease();
    if(isEditor())void loadDrafts();
    if(profile.role==='admin')void loadAccounts();
   } catch {if(same(record,s))status('This signed-in account does not have workspace access, or verification is temporarily unavailable. Contact your administrator if this persists.',true);}
  });
 } catch{status('Could not establish a secure workspace session.',true);}
}
$('signIn').addEventListener('click',async()=>{
 try {await a.signInWithPopup(auth,new a.GoogleAuthProvider());}catch(e){status(fail(e),true);}
});
$('signOut').addEventListener('click',async()=>{try{await a.signOut(auth);}catch(e){status(fail(e),true);}});
$('workspace').addEventListener('change',resetImport);
$('download').addEventListener('click',()=>{
 if(!isEditor()) return;
 const role=$('workspace').value,url=URL.createObjectURL(downloadTemplate(role)),link=el('a');
 link.href=url;link.download='DAD-'+role+'-KPI-Template.xlsx';link.click();setTimeout(()=>URL.revokeObjectURL(url),15000);
});
function renderRows(body,rows,role){
 const labels=new Map((departmentGroups[role]??groups[role]??[]).map(x=>[x.id,x.label]));
 body.replaceChildren(...rows.map(({metric,value,source,unit})=>{
  const tr=el('tr');tr.append(el('td',labels.get(metric)||metric),el('td',values.format(value)),el('td',unit),el('td',source));return tr;
 }));
}
$('workbook').addEventListener('change',async event=>{
 const file=event.target.files[0],role=$('workspace').value;resetImport();if(!file||!isEditor())return;
 const request=importRevision,s=session;
 $('importStatus').textContent='Reading workbook locally…';
 try{
  const sheets=await readWorkbook(file);
  if(request!==importRevision||s!==session)return;
  const result=validate(role,sheets.settings,sheets.data);
  if(result.errors.length){
   $('importStatus').textContent='Fix the workbook, then upload it again.';
   $('problems').replaceChildren(...result.errors.map(e=>el('li',e)));show('problems',true);return;
  }
  preview={...result,role,draftId:crypto.randomUUID()};
  const {period,scenario,scope,rows}=result;
  $('importStatus').textContent='Preview ready. No cloud data has been written.';
  $('previewLabel').textContent=[roleLabel(role),period,scenario,scope,countFmt.format(rows.length)+' KPI rows'].join(' · ');
  renderRows($('previewRows'),rows,role);show('preview',true);
 }catch(e){
  if(request!==importRevision||s!==session)return;
  $('importStatus').textContent=e.message;show('preview',false);
 }
});
$('submit').addEventListener('click',async()=>{
 const v=preview,s=session,u=user;
 if(!v||!isEditor()||!same(u,s))return;
 $('submit').disabled=true;$('workbook').disabled=true;$('workspace').disabled=true;
 $('importStatus').textContent='Submitting protected draft…';
 const ref=f.doc(db,'executiveDrafts',v.draftId);
 try {
  const batch=f.writeBatch(db);
  batch.set(ref,{uid:u.uid,role:v.role,period:v.period,scenario:v.scenario,scope:v.scope,schema:version,count:v.rows.length,createdAt:f.serverTimestamp(),status:'submitted'});
  for(const row of v.rows)batch.set(f.doc(ref,'rows',row.metric),row);
  await batch.commit();
  if(!same(u,s))return;
  resetImport();
  $('importStatus').textContent='Private draft saved. No dashboard data has been published.';
  await loadDrafts();
 } catch(e){
  if(!same(u,s))return;
  let found=false;
  try{found=(await f.getDocFromServer(ref)).exists();}catch{}
  if(!same(u,s))return;
  if(found){resetImport();$('importStatus').textContent='Private draft already exists. No dashboard data has been published.';void loadDrafts();}
  else $('importStatus').textContent=fail(e);
 } finally{$('submit').disabled=false;$('workbook').disabled=false;$('workspace').disabled=false;}
});
async function loadDrafts(){
 if(!isEditor())return;
 const s=session,u=user,role=profile.role,isAdmin=role==='admin', queue=$('draftQueue');
 queue.textContent='Loading…';$('draftDetail').replaceChildren();
 try{
  const refs=f.collection(db,'executiveDrafts'), clauses=isAdmin?[f.orderBy('createdAt','desc')]:[f.where('uid','==',u.uid),f.where('role','==',role),f.orderBy('createdAt','desc')];
  const docs=await f.getDocsFromServer(f.query(refs,...clauses,f.limit(25)));
  if(!same(u,s))return;
  queue.className='queue';
  if(docs.empty){queue.textContent='No submissions yet.';return;}
  queue.replaceChildren(...docs.docs.map(d=>{
   const x=d.data();
   const when=x.createdAt?.toDate?.().toLocaleString()||'Date unavailable';
   return button([roleLabel(x.role),x.period,x.scenario,x.status,when].join(' · '),()=>void viewDraft(d.id,x));
  }));
 } catch(e){if(same(u,s))queue.textContent=fail(e);}
}
$('reload').addEventListener('click',()=>void loadDrafts());
async function viewDraft(id,header){
 const s=session,u=user,area=$('draftDetail'),ref=f.doc(db,'executiveDrafts',id);
 area.textContent='Loading draft…';area.className='detail';
 try{
  const result=await f.getDocsFromServer(f.collection(ref,'rows'));
  if(!same(u,s))return;
  const rows=result.docs.map(d=>d.data()),consistent=rows.length===header.count&&rows.length>0;
  const h=el('p',[roleLabel(header.role),header.period,header.scenario,rows.length+' rows',header.status].join(' · '),'pill');
  const body=el('tbody'), table=el('table'),head=el('thead'),r=el('tr'), wrap=el('div',undefined,'overflow');
  r.append(...['Metric','Value','Unit','Source'].map(t=>el('th',t)));head.append(r);table.append(head,body);wrap.append(table);
  area.replaceChildren(h,wrap);renderRows(body,rows,header.role);
  if(!consistent)area.append(el('p','Submission metadata does not match stored rows. Do not use this draft.','status'));
  if(profile.role==='admin'&&header.status==='submitted'){
   const actions=el('div',undefined,'inline-controls');
   const review=button('Mark reviewed (not publish)',()=>void reviewDraft(ref,'reviewed',actions));
   review.disabled=!consistent;
   const back=button('Return draft',()=>void reviewDraft(ref,'returned',actions));
   actions.append(review,back);area.append(actions);
  }
 }catch(e){if(same(u,s))area.textContent=fail(e);}
}
async function reviewDraft(ref,state,actions){
 const u=user,s=session;
 if(profile?.role!=='admin')return;
 const buttons=[...actions.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
 try{
  await f.updateDoc(ref,{status:state,reviewedBy:u.uid,reviewedAt:f.serverTimestamp()});
  if(same(u,s)){status('Review saved. Public dashboards are unchanged.');await loadDrafts();}
 }catch(e){if(same(u,s)){status(fail(e),true);buttons.forEach(b=>b.disabled=false);}}
}
$('accountRole').addEventListener('change',()=>{ const readOnly=executiveReaders.includes($('accountRole').value);$('allowUpload').disabled=readOnly;if(readOnly)$('allowUpload').checked=false; });
async function loadAccounts(){
 const s=session,u=user,area=$('accounts');
 area.textContent='Loading access list…';
 try{
  const result=await f.getDocsFromServer(f.query(f.collection(db,'executiveAccounts'),f.limit(100)));
  if(!same(u,s))return;
  const entries=result.docs.filter(d=>d.data().role!=='admin');
  if(!entries.length){area.textContent='No editor accounts configured.';return;}
  area.replaceChildren(...entries.map(d=>{
   const x=d.data();
   return button(x.email+' · '+roleLabel(x.role)+' · '+(x.active?(x.canUpload?'Can submit':'Read only'):'Inactive'),()=>{
    $('uid').value=d.id;$('email').value=x.email;$('accountRole').value=x.role;$('allowUpload').checked=x.canUpload;$('allowUpload').disabled=executiveReaders.includes(x.role);$('accountActive').checked=x.active;$('uid').focus();
   });
  }));
 }catch(e){if(same(u,s))area.textContent=fail(e);}
}
$('accountForm').addEventListener('submit',async e=>{
 e.preventDefault();if(profile?.role!=='admin')return;
 const u=user,s=session,uid=$('uid').value.trim(),email=$('email').value.trim(),role=$('accountRole').value;
 if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid)||uid===u.uid||![...roles,...executiveReaders].includes(role)){$('accountStatus').textContent='Enter another account’s exact Firebase UID and an allowed role.';return;}
 $('saveAccount').disabled=true;
 try{
  await f.setDoc(f.doc(db,'executiveAccounts',uid),{email,role,active:$('accountActive').checked,canUpload:roles.includes(role)&&$('allowUpload').checked,updatedBy:u.uid,updatedAt:f.serverTimestamp()});
  if(same(u,s)){$('accountStatus').textContent='Access saved. Nothing has been e-mailed.';await loadAccounts();}
 }catch(ex){if(same(u,s))$('accountStatus').textContent=fail(ex);}
 finally{$('saveAccount').disabled=false;}
});

let releaseRead=0;
$('refreshRelease').addEventListener('click',()=>void loadRelease());
$('releaseRole').addEventListener('change',()=>void loadRelease());
async function loadRelease(){
 if(!profile||!(profile.role==='admin'||executiveReaders.includes(profile.role)))return;
 const u=user,s=session,t=++releaseRead,role=$('releaseRole').value;
 const host=$('releaseResults');host.textContent='Checking for a published release…';
 const current=()=>same(u,s)&&t===releaseRead;
 try{
  const entries=await readLatestRelease(f,db,role);
  if(!current())return;
  if(!entries){host.textContent='No release has been published yet.';return;}
  host.replaceChildren();
  for(const [title,data,owner] of [['Shared finance reference',entries.shared,'cfo'],[role.toUpperCase()+' workspace',entries.workspace,role]]){
   const table=el('table'),head=el('thead'),r=el('tr'),body=el('tbody'),wrap=el('div',undefined,'overflow');
   r.append(...['Metric','Value','Unit','Source'].map(k=>el('th',k)));head.append(r);table.append(head,body);wrap.append(table);
   renderRows(body,data.rows,owner);
   host.append(el('h3',title),el('p',[entries.revision,data.period,data.scenario,data.scope,'Closed through '+entries.closedThrough].join(' · '),'muted'),wrap);
  }
 }catch(e){if(current())host.textContent=e?.code==='permission-denied'?fail(e):'Published values are unavailable for this workspace. No draft or different revision was substituted.';}
}
void connect();
