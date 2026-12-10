/* Based on the repository’s CCO OpenXML writer. */
// Writes the minimal Open XML parts and stores them in an uncompressed ZIP container.
const encoder=new TextEncoder();
const xmlEscape=value=>String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[c]);
const xml=body=>`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${body}`;
const ns=`http://schemas.openxmlformats.org/spreadsheetml/2006/main`;
const rel=`http://schemas.openxmlformats.org/officeDocument/2006/relationships`;
const packageRel=`http://schemas.openxmlformats.org/package/2006/relationships`;
const crcTable=Uint32Array.from({length:256},(_,i)=>{
  for(let bit=0;bit<8;bit++)i=i&1?0xedb88320^(i>>>1):i>>>1;
  return i;
});
function crc32(bytes){
  let crc=0xffffffff;
  for(const byte of bytes)crc=crcTable[(crc^byte)&255]^(crc>>>8);
  return (crc^0xffffffff)>>>0;
}
function header(length, fields){
  const bytes=new Uint8Array(length), view=new DataView(bytes.buffer);
  for(const [offset,n,size] of fields)size===2?view.setUint16(offset,n,true):view.setUint32(offset,n,true);
  return bytes;
}
function zip(parts){
  const local=[], central=[];
  let offset=0, directorySize=0;
  for(const [path,content] of parts){
    const name=encoder.encode(path), data=encoder.encode(content), crc=crc32(data);
    const record=header(30,[[0,0x04034b50],[4,20,2],[10,0,2],[12,0x21,2],[14,crc],[18,data.length],[22,data.length],[26,name.length,2]]);
    const entry=header(46,[[0,0x02014b50],[4,20,2],[6,20,2],[12,0,2],[14,0x21,2],[16,crc],[20,data.length],[24,data.length],[28,name.length,2],[42,offset]]);
    local.push(record,name,data);
    central.push(entry,name);
    offset+=record.length+name.length+data.length;
    directorySize+=entry.length+name.length;
  }
  const end=header(22,[[0,0x06054b50],[8,parts.length,2],[10,parts.length,2],[12,directorySize],[16,offset]]);
  return new Blob([...local,...central,end],{type:`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`});
}
function columnName(index){
  let name=``;
  for(let n=index+1;n;n=Math.floor((n-1)/26))name=String.fromCharCode(65+(n-1)%26)+name;
  return name;
}
const styles=xml(`<styleSheet xmlns="${ns}">
<fonts count="3"><font><sz val="11"/><name val="Calibri"/><color rgb="FF142835"/></font><font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font><font><b/><sz val="11"/><name val="Calibri"/><color rgb="FF005C61"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF123542"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDFF6F1"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFill="1" applyFont="1"/><xf numFmtId="49" fontId="2" fillId="3" borderId="0" xfId="0" applyFill="1" applyFont="1" applyNumberFormat="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
function cell(value,column,row,style){
  const address=`${columnName(column)}${row}`;
  if(value==null||value==="")return style?`<c r="${address}" s="${style}"/>`: ``;
  if(typeof value==="number"&&Number.isFinite(value))return `<c r="${address}" s="${style}"><v>${value}</v></c>`;
  return `<c r="${address}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
}
function worksheet(name,rows){
  const widths=name==="KPI Input"?[33,22,53,13,18,49]:name==="Settings"?[26,40]:[32,94];
  return xml(`<worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${rows.map((row,i)=>`<row r="${i+1}" ht="${i===0?23:19}" customHeight="1">${row.map((v,j)=>cell(v,j,i+1,i===0?1:name==="KPI Input"&&j>=4?(j===5?3:2):name==="Settings"&&j===1&&[3,4].includes(i)?3:0)).join("")}</row>`).join("")}</sheetData>${name==="KPI Input"?`<autoFilter ref="A1:F${rows.length}"/>`: ""}</worksheet>`);
}
export function makeWorkbook(sheets){
  const sheetLinks=sheets.map(({name},i)=>`<sheet name="${xmlEscape(name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join(``);
  const overrides=sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join(``);
  const relations=sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${rel}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join(``);
  return zip([
    [`[Content_Types].xml`,xml(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${overrides}</Types>`)],
    [`_rels/.rels`,xml(`<Relationships xmlns="${packageRel}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`)],
    [`xl/workbook.xml`,xml(`<workbook xmlns="${ns}" xmlns:r="${rel}"><bookViews><workbookView/></bookViews><sheets>${sheetLinks}</sheets></workbook>`)],
    [`xl/_rels/workbook.xml.rels`,xml(`<Relationships xmlns="${packageRel}">${relations}<Relationship Id="rIdStyles" Type="${rel}/styles" Target="styles.xml"/></Relationships>`)],
    [`xl/styles.xml`,styles],
    ...sheets.map(({name,rows},i)=>[`xl/worksheets/sheet${i+1}.xml`,worksheet(name,rows)]),
  ]);
}

import {departments,departmentGroups,headers,settingsHeaders,version,scenarios,limits} from './catalog.mjs';
export function downloadTemplate(role){
 const {scope,label,period}=departments[role];
 const notes=[
  ['DAD EXECUTIVE INPUT','Controlled workbook · '+label],
  ['1 · Settings','Enter a period as text. Do not change the schema, department or scope.'],
  ['Period format',period==='quarterYtd'?'YYYY-Q1 through YYYY-Q4 or YYYY-YTD-MM':'YYYY-MM (monthly input)'],
  ['Scenarios',scenarios.join(', ')],['2 · KPI Input','Enter values and source references in the colored cells only.'],
  ['Number format','Use numbers, not formulas or text. Enter US dollars in full; 39.5 means 39.5 percent.'],
  ['Blanks','Leave unavailable values blank. Zero is a distinct reported value.'],
  ['Source reference','Use a report name or internal reference for every entered value. Do not include credentials.'],
  ['3 · Preview and submit','Review the validation, then submit a protected draft. No public dashboard is updated.'],
  ['Shared finance','Enter consolidated financial values only through Finance. Other departments must not enter duplicates.'],
  ['Cash balances','End-of-period values are snapshots and must never be added across months.'],
  ['Commercial','IMS/TMS sales must not be relabeled as consolidated external net revenue.'],
  ['Scope','This template captures KPI-level data only. It does not replace transaction-grain or SKU/market records.'],
  ...departmentGroups[role].filter(g=>g.notes).map(g=>[g.label,g.notes])
 ];
 return makeWorkbook([
  {name:'Instructions',rows:notes},
  {name:'Settings',rows:[settingsHeaders,['Schema',version],['Department',role],['Period',''],['Scenario','actual'],['Scope',scope]]},
  {name:'KPI Input',rows:[headers,...departmentGroups[role].map(m=>[m.id,m.section,m.label,m.unit,'',''])]},
 ]);
}

const decoder=new TextDecoder('utf-8',{fatal:true});
function bad(){throw new Error('Invalid or unsupported .xlsx workbook. Save a fresh copy of the template as Excel Workbook (.xlsx).')}
async function archive(bytes){
 if(bytes.byteLength>limits.maxZip||bytes.byteLength<22)bad();
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const u=(i)=>v.getUint32(i,true), w=(i)=>v.getUint16(i,true);
 let end=bytes.length-22;
 for(;end>=Math.max(0,bytes.length-65557);end--)if(u(end)===0x06054b50&&end+22+w(end+20)===bytes.length)break;
 if(end<0||end+22+w(end+20)!==bytes.length||u(end)!==0x06054b50||w(end+4)||w(end+6))bad();
 const count=w(end+10), size=u(end+12), start=u(end+16);
 if(!count||count>100||w(end+8)!==count||start+size!==end)bad();
 const entries=new Map();
 let p=start;
 for(let i=0;i<count;i++){
  if(p+46>end||u(p)!==0x02014b50)bad();
  const len=w(p+28), next=p+46+len+w(p+30)+w(p+32);
  if(next>end||w(p+34)!==0)bad();
  const name=decoder.decode(bytes.slice(p+46,p+46+len));
  const item={method:w(p+10),flags:w(p+8),crc:u(p+16),compressed:u(p+20),size:u(p+24),start:u(p+42)};
  if(entries.has(name)||name.includes('\\')||name.split('/').includes('..'))bad();
  entries.set(name,item);p=next;
 }
 if(p!==end)bad();
 for(const n of entries.keys()) if(/^xl\/(?:externalLinks\/|vbaProject|embeddings\/)/i.test(n))throw new Error('External links, macros, and embedded objects are not accepted.');
 return async (name, optional=false)=>{
  const e=entries.get(name);
  if(!e){if(optional)return null;bad();}
  if(e.flags&1||e.start+30>start||u(e.start)!==0x04034b50||e.size>limits.maxXml||e.method!==w(e.start+8))bad();
  const pos=e.start+30+w(e.start+26)+w(e.start+28);
  if(pos+e.compressed>start)bad();
  const buffer=bytes.slice(pos,pos+e.compressed); let raw;
  if(e.method===0)raw=buffer;
  else if(e.method===8&&typeof DecompressionStream==='function'){
    const stream=new Blob([buffer]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const read=stream.getReader(); const parts=[];let total=0;
    for(;;){const {done,value}=await read.read();if(done)break;total+=value.length;if(total>e.size||total>limits.maxXml){await read.cancel();bad();}parts.push(value);}
    raw=new Uint8Array(total);let at=0;for(const part of parts){raw.set(part,at);at+=part.length;}
  } else bad();
  if(raw.length!==e.size||crc32(raw)!==e.crc)bad();
  const str=decoder.decode(raw);
  if(/<!doctype|<!entity/i.test(str))bad();
  const doc=new DOMParser().parseFromString(str,'application/xml');
  if(doc.getElementsByTagName('parsererror').length)bad();
  return doc;
 };
}
function elements(doc,tag){return [...doc.getElementsByTagNameNS('*',tag)];}
function textRuns(doc){return elements(doc,'t').map(t=>t.textContent).join('');}
export async function readWorkbook(file){
 if(!/\.xlsx$/i.test(file.name)||file.size>limits.maxZip)throw new Error('Choose an Excel .xlsx workbook under 3 MB.');
 const read=await archive(new Uint8Array(await file.arrayBuffer()));
 const book=await read('xl/workbook.xml'),rels=await read('xl/_rels/workbook.xml.rels');
 const sharedDoc=await read('xl/sharedStrings.xml', true);
 const shared=sharedDoc?elements(sharedDoc,'si').map(textRuns):[];
 const relationships=new Map(elements(rels,'Relationship').filter(o=>o.getAttribute('Type')===rel+'/worksheet'&&!o.hasAttribute('TargetMode')).map(o=>[o.getAttribute('Id'),o.getAttribute('Target')]));
 const sheets=new Map();
 for(const sheet of elements(book,'sheet')){
  const name=sheet.getAttribute('name');
  if(!['Settings','KPI Input'].includes(name))continue;
  if(sheets.has(name))bad();
  const target=relationships.get(sheet.getAttributeNS(rel,'id'));
  if(typeof target!=='string'||! /^(?:\/?xl\/)?worksheets\/sheet[0-9]+\.xml$/.test(target))bad();
  const doc=await read(target.startsWith('/')?target.slice(1):target.startsWith('xl/')?target:'xl/'+target);
  if(elements(doc,'f').length)throw new Error('Formulas are not allowed. Paste values only.');
  const rows=[]; let lastRow=0;
  for(const row of elements(doc,'row')){
   const index=Number(row.getAttribute('r'));
   if(!Number.isInteger(index)||index<=lastRow||index>limits.rows+1)bad();
   lastRow=index;
   const vals=[];const used=new Set();
   for(const c of elements(row,'c')){
    const address=/^([A-F])([0-9]+)$/.exec(c.getAttribute('r'));
    if(!address||Number(address[2])!==index||used.has(address[1]))bad();
    used.add(address[1]);const ix=address[1].charCodeAt(0)-65;
    const t=c.getAttribute('t'),v=elements(c,'v')[0]?.textContent;
    if(t==='inlineStr') vals[ix]=textRuns(c);
    else if(t==='s'){if(!/^[0-9]+$/.test(v||'')||Number(v)>=shared.length)bad();vals[ix]=shared[Number(v)];}
    else if(t==='str')vals[ix]=v||'';
    else if(!t||t==='n'){if(v!==undefined&&v!==''){if(!/^-?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(v))bad();vals[ix]=Number(v);}}
    else bad();
   }
   if(vals.some(x=>x!==undefined&&x!=='')){if(index!==rows.length+1)bad();rows.push(vals);}
  }
  sheets.set(name, rows);
 }
 if(!sheets.has('Settings')||!sheets.has('KPI Input'))bad();
 return {settings:sheets.get('Settings'),data:sheets.get('KPI Input')};
}
