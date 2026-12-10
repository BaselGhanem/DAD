import test from 'node:test';
import assert from 'node:assert/strict';
import {consolidatedRevenueReference} from '../assets/group-finance-reference.js';
import {financeSeries, salesSeries} from '../CEO/finance.js';
import {closedMonth, periodFinancials, reportWindows} from '../CFO/model.js?v=aligned';

const selected = {month: closedMonth + 1, period: 'ytd', unit: 'Usd', mode: 'all'};
test('same CFO/CEO whole-group USD figure for the same closed YTD', () => {
  const ref = consolidatedRevenueReference(selected);
  assert.deepEqual(ref.periods, [...reportWindows.YTD.months]);
  const actual = periodFinancials({}, reportWindows.YTD.months, 'actual').figures.revenue;
  assert.equal(ref.revenue, actual);
  assert.equal(financeSeries().revenue[2].at(-1), actual / 1e6);
  assert.equal(salesSeries()[0][2].at(-1), actual / 1e6);
});
test('closed calendar QTD does not include unclosed remainder in CFO Q4 forecast', () => {
  const ref = consolidatedRevenueReference({...selected, period: 'quarter'});
  assert.deepEqual(ref.periods, [closedMonth]);
  assert.equal(ref.revenue, periodFinancials({}, [closedMonth], 'actual').figures.revenue);
  assert.deepEqual(consolidatedRevenueReference({...selected, month: 9, period: 'quarter'}).periods, [6,7,8]);
  assert.deepEqual(consolidatedRevenueReference({...selected, period: 'month'}).periods, [closedMonth]);
});
test('filtered, non-USD, non-all-sales, invalid and unclosed views omit the reference', () => {
  for (const change of [{country:'Jordan'}, {market:'Jordan - Central'}, {sector:'Private'}, {group:'Any'}, {sku:'Any'}, {unit:'Units'}, {mode:'budgeted'}, {month:0}, {month:closedMonth+2}, {period:'year'}]) {
    assert.equal(consolidatedRevenueReference({...selected, ...change}), null);
  }
});

test('CCO entry module renders shared finance reference only for comparable commercial views', async () => {
  const elements = new Map(), listeners = new Map();
  const element = () => ({
    innerHTML: '', textContent: '', value: '', classList: {toggle(){},contains(){return false;}},
    addEventListener(){}, querySelectorAll(){return [];}, setAttribute(){},
  });
  globalThis.document = {documentElement: element(), addEventListener(){},
    getElementById(id){if(!elements.has(id)) elements.set(id, element()); return elements.get(id);}};
  globalThis.location = {hash: '#overview?period=ytd'};
  globalThis.window = {scrollTo(){},addEventListener(event,handler){listeners.set(event,handler);}};
  await import('../CCO/commercial.js');
  const view = elements.get('view');
  assert.match(view.innerHTML, /IMS Net Sales/);
  assert.match(view.innerHTML, /Group Net Revenue · Finance Reference/);
  assert.match(view.innerHTML, /Same source as CEO and CFO/);
  const number = new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(consolidatedRevenueReference(selected).revenue);
  assert.ok(view.innerHTML.includes(number));
  location.hash = '#overview?country=Jordan';
  listeners.get('hashchange')();
  assert.doesNotMatch(view.innerHTML, /Finance Reference/);
  location.hash = '#overview?unit=Units&type=TMS';
  listeners.get('hashchange')();
  assert.match(view.innerHTML, /TMS Net Sales Units/);
  assert.doesNotMatch(view.innerHTML, /Finance Reference/);
});

test('CFO Q4 forecast cannot silently change the closed-actual YTD comparison', async () => {
  const {closedActualMonthsThrough} = await import('../assets/group-finance-reference.js');
  const forecastEnd = reportWindows.Q4.months.at(-1);
  assert.ok(forecastEnd > closedMonth);
  const ytd = closedActualMonthsThrough(forecastEnd);
  assert.deepEqual(ytd, [...reportWindows.YTD.months]);
  assert.deepEqual(closedActualMonthsThrough(0), [0]);
  assert.equal(periodFinancials({}, ytd).figures.revenue / 1e6, financeSeries().revenue[2].at(-1));
  assert.notEqual(periodFinancials({}, ytd).figures.revenue, periodFinancials({}, [...ytd, 10, 11]).figures.revenue);
});
