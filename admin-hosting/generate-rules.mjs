import {writeFile} from 'node:fs/promises';
import {departmentGroups as groups,departments,roles,executiveReaders,version} from './public/catalog.mjs';
const units={};
for(const [role,metrics] of Object.entries(groups)) {
 units[role]={};
 for(const d of metrics)(units[role][d.unit]??=[]).push(d.id);
}
const metricRule=Object.entries(units).flatMap(([role,groups])=>Object.entries(groups).map(([unit,ids])=>`        (role == '${role}' && scale == '${unit}' && key in ${JSON.stringify(ids)})`)).join(' ||\n');
const monthRoles=roles.filter(role=>departments[role].period==='month');
const ceoRoles=roles.filter(role=>departments[role].period==='quarterYtd');
const output=`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function verified() {
      return request.auth != null && request.auth.token.email_verified == true &&
        request.auth.token.email is string && request.auth.token.firebase.sign_in_provider == 'google.com';
    }
    function myAccount() {
      return get(/databases/$(database)/documents/executiveAccounts/$(request.auth.uid)).data;
    }
    function active() {
      return verified() && myAccount().active == true && myAccount().email == request.auth.token.email;
    }
    function admin() { return active() && myAccount().role == 'admin'; }
    function allowedRole(role) {
      return active() && (myAccount().role == 'admin' || (myAccount().role == role && myAccount().canUpload == true));
    }
    function validAccount(d) {
      return d.keys().hasAll(['email','active','role','canUpload','updatedAt','updatedBy']) &&
        d.keys().hasOnly(['email','active','role','canUpload','updatedAt','updatedBy']) &&
        d.active is bool && d.canUpload is bool && d.email is string && d.email.size() <= 254 &&
        d.email.matches('^[^ @]+@[^ @]+\\\\.[^ @]+$') &&
        d.role in ${JSON.stringify([...roles,...executiveReaders])} && (d.role in ${JSON.stringify(roles)} || d.canUpload == false) && d.updatedBy == request.auth.uid && d.updatedAt == request.time;
    }
    match /executiveAccounts/{uid} {
      allow get: if admin() || (verified() && request.auth.uid == uid && resource.data.email == request.auth.token.email);
      allow list: if admin();
      allow create: if admin() && uid != request.auth.uid && validAccount(request.resource.data);
      allow update: if admin() && uid != request.auth.uid && resource.data.role != 'admin' && validAccount(request.resource.data);
      allow delete: if false;
    }
    function validPeriod(d) {
      return d.period is string && ((d.role in ${JSON.stringify(ceoRoles)} && d.period.matches('^20[0-9][0-9]-(Q[1-4]|YTD-(0[1-9]|1[0-2]))$')) ||
        (d.role in ${JSON.stringify(monthRoles)} && d.period.matches('^20[0-9][0-9]-(0[1-9]|1[0-2])$')));
    }
    function validDraft(d) {
      return d.keys().hasAll(['uid','role','scope','period','scenario','schema','count','createdAt','status']) &&
        d.keys().hasOnly(['uid','role','scope','period','scenario','schema','count','createdAt','status']) &&
        d.uid == request.auth.uid && d.role in ${JSON.stringify(roles)} && allowedRole(d.role) &&
        d.scope == (d.role == 'commercial' ? 'COMMERCE' : 'GROUP') &&
        validPeriod(d) && d.scenario in ['actual','budget','prior','forecast','previous_forecast'] &&
        d.schema == '${version}' && d.count is int && d.count >= 1 && d.count <= 50 &&
        d.createdAt == request.time && d.status == 'submitted';
    }
    function validMetric(role, key, scale) {
      return
${metricRule};
    }
    function validRow(d,key,role) {
      return d.keys().hasAll(['metric','unit','value','source']) && d.keys().hasOnly(['metric','unit','value','source']) &&
        d.metric == key && validMetric(role,key,d.unit) && d.value is number &&
        d.value >= -1000000000000 && d.value <= 1000000000000 &&
        (d.unit != 'COUNT' || d.value is int) &&
        (d.unit != 'PCT' || (d.value >= -1000 && d.value <= 1000)) &&
        (d.unit in ['USD','COUNT','PCT'] || d.value >= 0) &&
        d.source is string && d.source.size() <= 200 && d.source.matches('.*[^ ].*');
    }
    function canReadDraft(d) {
      return active() && (myAccount().role == 'admin' ||
        (d.uid == request.auth.uid && d.role == myAccount().role && myAccount().canUpload == true));
    }
    match /executiveDrafts/{id} {
      allow get, list: if canReadDraft(resource.data);
      allow create: if active() && validDraft(request.resource.data);
      allow update: if admin() && resource.data.status == 'submitted' &&
        request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status','reviewedBy','reviewedAt']) &&
        request.resource.data.status in ['reviewed','returned'] &&
        request.resource.data.reviewedBy == request.auth.uid && request.resource.data.reviewedAt == request.time;
      allow delete: if false;
      match /rows/{key} {
        function draftBefore() { return get(/databases/$(database)/documents/executiveDrafts/$(id)).data; }
        function draftAfter() { return getAfter(/databases/$(database)/documents/executiveDrafts/$(id)).data; }
        function acceptsRow(d) {
          return d.uid == request.auth.uid && d.createdAt == request.time && d.status == 'submitted' &&
            allowedRole(d.role) && validRow(request.resource.data,key,d.role);
        }
        allow get, list: if canReadDraft(draftBefore());
        allow create: if active() && acceptsRow(draftAfter());
        allow update, delete: if false;
      }
    }
    function canReadAudience(audience) {
      return active() && (myAccount().role == 'admin' ||
        myAccount().role == ('executive_' + audience) || (audience == 'finance_reference' && myAccount().role in ${JSON.stringify(executiveReaders)}));
    }
    match /executivePublished/{audience} {
      // Privileged server writes only. No anonymous dashboard can read a release.
      allow get: if canReadAudience(audience);
      allow list, write: if false;
      match /releases/{revision} {
        allow get: if canReadAudience(audience);
        allow list, write: if false;
      }
    }
    match /{document=**} { allow read, write: if false; }
  }
}
`;
if(process.argv.includes('--check')){
 const {readFile}=await import('node:fs/promises');
 if(await readFile(new URL('firestore.rules',import.meta.url),'utf8')!==output)throw new Error('Run generate-rules.mjs after editing the metric registry');
}else await writeFile(new URL('firestore.rules',import.meta.url),output);
