export function getDynamicHistoricalReturn(track, yearsHorizon) {
  if (!track || track.id === 'custom') return null;
  const safeYears = Math.max(1, isNaN(yearsHorizon) ? 1 : yearsHorizon);
  if (safeYears <= 12) return track.base10;
  if (safeYears <= 25) {
    const factor = (safeYears - 12) / (25 - 12);
    return Number((track.base10 + factor * (track.base20 - track.base10)).toFixed(1));
  }
  const factor = Math.min((safeYears - 25) / 15, 1);
  return Number((track.base20 + factor * (track.base30 - track.base20)).toFixed(1));
}

export const CATEGORY_ORDER = {
  short: 0,
  medium: 1,
  long: 2,
  liability: 3
};

export const sortAccountsByDataEntryOrder = (accs) => {
  if (!Array.isArray(accs)) return [];
  return [...accs].sort((a, b) => {
    const catA = CATEGORY_ORDER[a.category] ?? 99;
    const catB = CATEGORY_ORDER[b.category] ?? 99;
    if (catA !== catB) {
      return catA - catB;
    }
    const orderDiff = (a.order ?? 0) - (b.order ?? 0);
    if (orderDiff !== 0) {
      return orderDiff;
    }
    return (a.id || '').localeCompare(b.id || '');
  });
};

export const DEFAULT_EXCHANGE_RATES = { USD: 3.70, EUR: 4.05, ILS: 1 };

export const convertCurrency = (amount, fromCurrency = 'ILS', toCurrency = 'ILS', rates = DEFAULT_EXCHANGE_RATES) => {
  const safeRates = { ...DEFAULT_EXCHANGE_RATES, ...(rates || {}) };
  const normCode = (c) => {
    if (c === '1' || c === 1) return 'USD';
    if (c === '2' || c === 2) return 'EUR';
    if (c === '0' || c === 0 || !c) return 'ILS';
    const upper = String(c).trim().toUpperCase();
    return safeRates[upper] !== undefined ? upper : 'ILS';
  };
  const fromNorm = normCode(fromCurrency);
  const toNorm = normCode(toCurrency);

  const fromRate = safeRates[fromNorm] ?? 1;
  const toRate = safeRates[toNorm] ?? 1;

  const valInILS = (parseFloat(amount) || 0) * fromRate;
  return valInILS / (toRate || 1);
};

export const getAccountTotalsForMonth = (accs, month, rates = DEFAULT_EXCHANGE_RATES, targetCurrency = 'ILS') => {
  let liquid = 0, nonLiquid = 0, liabilities = 0, short = 0, medium = 0, long = 0;
  if (!Array.isArray(accs)) {
    return { liquid, nonLiquid, liabilities, short, medium, long, netWorth: 0 };
  }
  const safeRates = { ...DEFAULT_EXCHANGE_RATES, ...(rates || {}) };

  accs.forEach(acc => {
    const rawBal = parseFloat(acc?.balances?.[month]) || 0;
    const bal = convertCurrency(rawBal, acc?.currency || 'ILS', targetCurrency, safeRates);

    if (acc?.category === 'short') { liquid += bal; short += bal; }
    else if (acc?.category === 'medium') { liquid += bal; medium += bal; }
    else if (acc?.category === 'long') { nonLiquid += bal; long += bal; }
    else if (acc?.category === 'liability') { liabilities += Math.abs(bal); } 
  });
  const netWorth = liquid + nonLiquid - liabilities;
  return { liquid, nonLiquid, liabilities, short, medium, long, netWorth };
};

export const parseMonthYear = (monthStr) => {
  if (!monthStr || typeof monthStr !== 'string') return null;
  const parts = monthStr.trim().split('/');
  if (parts.length !== 2) return null;
  const m = parseInt(parts[0], 10);
  const y = parseInt(parts[1], 10);
  if (isNaN(m) || isNaN(y) || m < 1 || m > 12) return null;
  return { month: m, year: y, totalMonths: y * 12 + (m - 1) };
};

export const getMonthsBetween = (startMonth, endMonth) => {
  const s = parseMonthYear(startMonth);
  const e = parseMonthYear(endMonth);
  if (!s || !e) return 1;
  return Math.max(0, e.totalMonths - s.totalMonths);
};

export const sortMonths = (months) => {
  if (!Array.isArray(months)) return [];
  return [...months].sort((a, b) => {
    const pa = parseMonthYear(a);
    const pb = parseMonthYear(b);
    if (!pa && !pb) return String(a).localeCompare(String(b));
    if (!pa) return 1;
    if (!pb) return -1;
    return pa.totalMonths - pb.totalMonths;
  });
};

export const getNextMonth = (monthStr) => {
  if (!monthStr || typeof monthStr !== 'string') {
    const now = new Date();
    const nextM = now.getMonth() + 2 > 12 ? 1 : now.getMonth() + 2;
    const nextY = now.getMonth() + 2 > 12 ? now.getFullYear() + 1 : now.getFullYear();
    return `${String(nextM).padStart(2, '0')}/${nextY}`;
  }

  const parts = monthStr.split('/');
  if (parts.length !== 2) return monthStr;

  let m = parseInt(parts[0], 10);
  let y = parseInt(parts[1], 10);

  if (isNaN(m) || isNaN(y)) return monthStr;

  if (m >= 12) {
    m = 1;
    y += 1;
  } else {
    m += 1;
  }

  return `${String(m).padStart(2, '0')}/${y}`;
};

export const getLatestExistingMonth = (monthsList = [], accounts = [], fallbackMonth = '') => {
  const allMonths = new Set();
  if (Array.isArray(monthsList)) {
    monthsList.forEach(m => {
      if (m && typeof m === 'string' && m.includes('/')) {
        allMonths.add(m.trim());
      }
    });
  }
  if (Array.isArray(accounts)) {
    accounts.forEach(acc => {
      if (acc && acc.balances && typeof acc.balances === 'object') {
        Object.keys(acc.balances).forEach(m => {
          if (m && typeof m === 'string' && m.includes('/')) {
            allMonths.add(m.trim());
          }
        });
      }
    });
  }
  if (fallbackMonth && typeof fallbackMonth === 'string' && fallbackMonth.includes('/')) {
    allMonths.add(fallbackMonth.trim());
  }

  if (allMonths.size === 0) {
    return fallbackMonth || '08/2026';
  }

  const sorted = sortMonths(Array.from(allMonths));
  return sorted[sorted.length - 1];
};

