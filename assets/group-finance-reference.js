import {closedMonth, periodFinancials} from '../CFO/model.js?v=aligned';

const granularities = new Set(['month', 'quarter', 'ytd']);
const commercialFilters = ['country', 'market', 'sector', 'group', 'sku'];

// A reference only: consolidated finance is not commercial IMS/TMS sales.
export function consolidatedRevenueReference(selection) {
  const {month, period, unit, mode} = selection ?? {};
  if (
    !Number.isInteger(month) || month < 1 || month > closedMonth + 1
    || !granularities.has(period) || unit !== 'Usd' || mode !== 'all'
    || commercialFilters.some(key => selection[key])
  ) return null;

  const endMonth = month - 1;
  const startMonth = period === 'month' ? endMonth
    : period === 'quarter' ? Math.floor(endMonth / 3) * 3 : 0;
  const periods = Array.from({length: endMonth - startMonth + 1}, (_, i) => startMonth + i);
  return {
    basis: 'Closed actuals · Consolidated group · USD',
    revenue: periodFinancials({}, periods, 'actual').figures.revenue,
    periods,
  };
}

// CFO's selected view can contain forecast months, but an unqualified Actual YTD must not.
export function closedActualMonthsThrough(endMonth) {
  const through = Number.isInteger(endMonth) ? Math.min(endMonth, closedMonth) : closedMonth;
  return Array.from({length: Math.max(0, through + 1)}, (_, month) => month);
}
