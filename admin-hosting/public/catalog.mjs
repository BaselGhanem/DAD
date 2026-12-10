const d=(id,label,unit,section,notes='')=>Object.freeze({id,label,unit,section,notes});
export const groups={
 cfo:[
  d('group_net_revenue','Consolidated external net revenue','USD','Consolidated Finance','Group total, after intercompany elimination; enter full dollars. Shared with CEO and CCO as a distinct finance reference.'),
  d('group_gross_profit','Consolidated gross profit','USD','Consolidated Finance','Same period, currency, and group scope as net revenue. Gross margin is derived, not separately entered.'),
  d('group_ebitda','Consolidated EBITDA','USD','Consolidated Finance'),
  d('group_operating_cash_flow','Operating cash flow','USD','Cash Flow','Monthly flow. Add for closed multi-month periods.'),
  d('group_available_cash','Available cash at period end','USD','Cash Flow','Month-end balance. Never sum across months.'),
  d('group_receivables','Trade receivables at period end','USD','Working Capital'),d('group_inventory','Inventory at period end','USD','Working Capital'),d('group_payables','Trade payables at period end','USD','Working Capital'),
  d('group_capex','Total capital expenditure','USD','CapEx'),
 ],
 ceo:[
  d('strategic_goal_pct','Strategic goal completion','PCT','General Management'),
  d('operational_efficiency_pct','Operational efficiency','PCT','General Management'),
  d('priority_projects','High-priority projects','COUNT','General Management'),
  d('rd_investment','R&D investment utilization','USD','General Management','Full US dollars, not millions.'),
  d('production_yield_pct','Production yield','PCT','Operations'),d('lead_time_days','Average lead time','DAYS','Operations'),d('inventory_turnover','Inventory turnover','TIMES','Operations'),d('oee_pct','Overall equipment effectiveness','PCT','Operations'),
  d('headcount','Headcount','COUNT','HR'),d('retention_pct','Retention rate','PCT','HR'),d('training_completion_pct','Training completion','PCT','HR'),d('internal_mobility_pct','Internal mobility','PCT','HR'),
  d('batch_pass_pct','Batch pass rate','PCT','Quality Operations'),d('release_days','Average release time','DAYS','Quality Operations'),d('deviation_index','Deviation index','SCORE','Quality Operations'),d('audit_readiness','Audit readiness','SCORE','Quality Operations'),d('recorded_deviations','Recorded deviations','COUNT','Quality Operations'),
  d('clinical_trials','Active clinical trials','COUNT','Scientific'),d('pipeline_progress_pct','Pipeline progress','PCT','Scientific'),d('publication_index','Publication index','SCORE','Scientific'),d('medical_inquiries','Medical inquiries','COUNT','Scientific'),d('research_spend','Research spend','USD','Scientific'),
  d('regulatory_submissions','Regulatory submissions','COUNT','Quality & Compliance'),d('pv_safety_signals','PV safety signals','COUNT','Quality & Compliance'),d('compliance_score_pct','Compliance score','PCT','Quality & Compliance'),d('sop_completion_pct','SOP completion','PCT','Quality & Compliance'),
  d('deal_pipeline','Active deal pipeline','COUNT','Business Development'),d('partnership_roi_pct','Partnership ROI','PCT','Business Development'),d('acquisition_cost','Acquisition cost','USD','Business Development'),d('new_markets','New markets','COUNT','Business Development'),
  d('system_uptime_pct','System uptime','PCT','IT'),d('security_incidents','Security incidents','COUNT','IT'),d('digital_progress_pct','Digital transformation progress','PCT','IT'),d('resolution_hours','Resolution time','HOURS','IT'),d('infrastructure_cost','Infrastructure cost','USD','IT'),
 ],
 cco:[
  ...['IMS','TMS'].flatMap(type=>[
   d(type.toLowerCase()+'_net_usd',type+' commercial net sales','USD',type,type+' actuals use closed market-months only. Not the same measure as consolidated financial revenue.'),
   d(type.toLowerCase()+'_net_units',type+' commercial net units','COUNT',type),
   d(type.toLowerCase()+'_gross_profit',type+' commercial gross profit','USD',type,'Use the identical coverage as the net sales row.'),
   d(type.toLowerCase()+'_discounts',type+' discounts','USD',type),
   d(type.toLowerCase()+'_returns',type+' returns','USD',type),
   d(type.toLowerCase()+'_bonus_units',type+' bonus units','COUNT',type),
  ])
 ]
};
Object.values(groups).forEach(Object.freeze);Object.freeze(groups);
export const audiences=Object.freeze(['ceo','cfo','cco']);
const setDept=(label,audience,section)=>Object.freeze({label,audience,section,
 period:audience==='ceo'?'quarterYtd':'month',scope:audience==='cco'?'COMMERCE':'GROUP'});
export const departments=Object.freeze({
 general_management:setDept('General Management','ceo','General Management'),
 operations:setDept('Operations','ceo','Operations'),
 hr:setDept('Human Resources','ceo','HR'),
 quality_operations:setDept('Quality Operations','ceo','Quality Operations'),
 scientific:setDept('Scientific & Research','ceo','Scientific'),
 quality_compliance:setDept('Quality & Compliance','ceo','Quality & Compliance'),
 business_development:setDept('Business Development','ceo','Business Development'),
 it:setDept('Information Technology','ceo','IT'),
 finance:setDept('Finance','cfo',null),
 commercial:setDept('Commercial','cco',null),
});
export const roles=Object.freeze(Object.keys(departments)); // role identifier for a data-entry department
export const executiveReaders=Object.freeze(audiences.map(a=>'executive_'+a));
export const departmentGroups=Object.freeze(Object.fromEntries(
 Object.entries(departments).map(([id,d])=>[id,Object.freeze(groups[d.audience].filter(m=>!d.section||m.section===d.section))])));
export const roleLabel=role=>departments[role]?.label||(role?.startsWith('executive_')?role.slice(10).toUpperCase()+' reader':role);
export const scenarios=['actual','budget','prior','forecast','previous_forecast'];
export const limits={rows:50,maxZip:3*1024*1024,maxXml:2*1024*1024};
export const headers=['Metric ID','Section','Metric','Unit','Value','Source reference'];
export const settingsHeaders=['Setting','Value'];
export const version='DAD-DEPT-KPI-2';
const periodPatterns={quarterYtd:/^20[0-9]{2}-(?:Q[1-4]|YTD-(?:0[1-9]|1[0-2]))$/,month:/^20[0-9]{2}-(?:0[1-9]|1[0-2])$/};
export function validate(role,config,data) {
 const errors=[],rows=[];
 if(!roles.includes(role)) return {rows,errors:['Unknown reporting workspace.']};
 const configKeys=new Map();
 if(JSON.stringify(config[0])!==JSON.stringify(settingsHeaders))errors.push('Settings sheet headers were changed.');
 for(const row of config.slice(1)){
  if(row.length>2 || configKeys.has(row[0]) || !['Schema','Department','Period','Scenario','Scope'].includes(row[0])) errors.push('Unexpected or repeated row on Settings.');
  else configKeys.set(row[0],row[1]);
 }
 const period=configKeys.get('Period'), scenario=configKeys.get('Scenario'), scope=configKeys.get('Scope');
 if(configKeys.get('Schema')!==version||configKeys.get('Department')!==role||configKeys.size!==5)errors.push('This workbook does not match the assigned template.');
 if(typeof period!=='string'||!periodPatterns[departments[role].period].test(period))errors.push(departments[role].period==='quarterYtd'?'Use YYYY-Q1 to YYYY-Q4 or YYYY-YTD-MM.':'Use a text period in YYYY-MM format.');
 if(!scenarios.includes(scenario))errors.push('Invalid scenario. Use the listed values on Instructions.');
 if(scope!==departments[role].scope)errors.push('Scope is not valid for this workspace.');
 if(JSON.stringify(data[0])!==JSON.stringify(headers))errors.push('KPI Input headers were changed.');
 if(data.length-1>limits.rows)errors.push('Workbook exceeds the input row limit.');
 const definitions=new Map(departmentGroups[role].map(x=>[x.id,x])),seen=new Set();
 for(const [idx, row] of data.slice(1).entries()){
  const [id,section,label,unit,val,source]=row, def=definitions.get(id), line=idx+2;
  if(row.length>6||!def||def.section!==section||def.label!==label||def.unit!==unit){errors.push('Row '+line+': identifier or template metadata changed.');continue;}
  if(seen.has(id)){errors.push('Row '+line+': duplicate KPI.');continue;} seen.add(id);
  if(val===undefined||val===''||val===null){if(source)errors.push('Row '+line+': source supplied without a value.');continue;}
  if(typeof val!=='number'||!Number.isFinite(val)||Math.abs(val)>1e12||((def.unit==='COUNT')&&!Number.isInteger(val))||
    ((def.unit==='PCT')&&(val>1000||val< -1000))|| !['USD','COUNT','PCT'].includes(def.unit)&&val<0){errors.push('Row '+line+': use a valid numeric cell (never formula or text).');continue;}
  if(typeof source!=='string'||!source.trim()||source.trim().length>200){errors.push('Row '+line+': enter a source reference, up to 200 characters.');continue;}
  rows.push({metric:id,unit:def.unit,value:val,source:source.trim()});
 }
 if(!rows.length)errors.push('Enter at least one value.');
 return {rows,errors,period,scenario,scope};
}
