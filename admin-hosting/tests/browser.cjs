const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:393,height:800}});
 await page.goto('http://localhost:8361/');
 await page.getByText('Workspace is not connected yet.').waitFor();
 assert.equal(await page.locator('#editor').isVisible(),false);
 assert.equal(await page.locator('#adminPanel').isVisible(),false);
 assert.equal(await page.locator('#release').isVisible(),false);
 const result=await page.evaluate(async()=>{
  const {readWorkbook}=await import('/workbook.mjs');
  const {validate,roles}=await import('/catalog.mjs');
  const answers=[];
  for(const role of roles){
   const file=new File([await (await fetch('/'+role+'-filled.xlsx')).arrayBuffer()],role+'.xlsx');
   const parsed=await readWorkbook(file);
   answers.push([role,validate(role,parsed.settings,parsed.data).errors,validate(role,parsed.settings,parsed.data).rows[0].value]);
  }
  try{await readWorkbook(new File([await (await fetch('/finance-formula.xlsx')).arrayBuffer()],'bad.xlsx'));answers.push('formula accepted');}
  catch(e){answers.push(e.message.includes('Formulas are not allowed'));}
  return answers;
 });
 assert.deepEqual(result,[...['general_management','operations','hr','quality_operations','scientific','quality_compliance','business_development','it','finance','commercial'].map(id=>[id,[],12]),true]);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/firebase-config.mjs',r=>r.fulfill({contentType:'application/javascript',body:'export const firebaseConfig={apiKey:"demo",authDomain:"example.firebaseapp.com",projectId:"demo-executive",appId:"demo"};'}));
 await page.route('https://www.gstatic.com/firebasejs/**',r=>{
  const s=r.request().url().split('/').at(-1);
  let body='';
  if(s==='firebase-app.js') body='export const initializeApp = () => ({});';
  if(s==='firebase-auth.js') body='const u={uid:"editor-a",email:"editor@example.test",emailVerified:true};export const getAuth=()=>({currentUser:u});export const browserSessionPersistence={};export const setPersistence=async()=>{};export const onAuthStateChanged=(a,cb)=>cb(u);';
  if(s==='firebase-firestore.js') body=`
   export const getFirestore=()=>({});
   export const doc=(...args)=>args.at(-1).startsWith('group_')?args.at(-1):args.slice(1).join('/');
   export const getDocFromServer=async ref=>({data:()=>ref.includes('executiveAccounts')?{role:'finance',email:'editor@example.test',active:true,canUpload:true}:null});
   export const collection=(...a)=>a; export const query=(...a)=>a;
   export const where=(...a)=>a; export const orderBy=(...a)=>a; export const limit=(...a)=>a;
   export const serverTimestamp=()=>42;
   export const getDocsFromServer=async()=>({empty:true,docs:[]});
   export const writeBatch=()=>({set(...args){(globalThis.__writes??=[]).push(args);},async commit(){globalThis.__committed=true;}});
  `;
  return r.fulfill({contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body});
 });
 await page.reload();
 await page.getByText('Secure workspace connected.').waitFor();
 assert.equal(await page.locator('#adminPanel').isVisible(),false);
 assert.equal(await page.locator('#release').isVisible(),false);
 await page.locator('#workbook').setInputFiles(process.argv[2]);
 await page.getByRole('button',{name:'Submit private draft'}).waitFor();
 assert.equal(await page.evaluate(()=>globalThis.__writes),undefined);
 await page.getByRole('button',{name:'Submit private draft'}).click();
 await page.getByText('Private draft saved.').waitFor();
 assert.equal(await page.evaluate(()=>globalThis.__committed),true);
 assert.equal(await page.evaluate(()=>globalThis.__writes.length),2);
 assert.deepEqual(errors,[]);
 console.log('Browser gating, all ten department Excel round trips, formula rejection, and dry Firebase submission passed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
