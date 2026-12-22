export const SUPPORTED_CURRENCIES = {
  ILS: { code: 'ILS', symbol: '₪', label: 'שקל (₪)', name: 'שקל ישראלי' },
  USD: { code: 'USD', symbol: '$', label: 'דולר ($)', name: 'דולר אמריקאי' },
  EUR: { code: 'EUR', symbol: '€', label: 'יורו (€)', name: 'אירו' }
};

// Backward-compatibility aliases if old data had numeric indexes
SUPPORTED_CURRENCIES['0'] = SUPPORTED_CURRENCIES.ILS;
SUPPORTED_CURRENCIES['1'] = SUPPORTED_CURRENCIES.USD;
SUPPORTED_CURRENCIES['2'] = SUPPORTED_CURRENCIES.EUR;

export const CURRENCY_LIST = [
  SUPPORTED_CURRENCIES.ILS,
  SUPPORTED_CURRENCIES.USD,
  SUPPORTED_CURRENCIES.EUR
];

export const normalizeCurrencyCode = (cur) => {
  if (cur === '1' || cur === 1) return 'USD';
  if (cur === '2' || cur === 2) return 'EUR';
  if (cur === '0' || cur === 0 || !cur) return 'ILS';
  const upper = String(cur).trim().toUpperCase();
  if (SUPPORTED_CURRENCIES[upper]) return upper;
  return 'ILS';
};

const NUM_FORMATTER = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
const CURRENCY_FORMATTERS = {
  ILS: new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS', maximumFractionDigits: 0 }),
  USD: new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }),
  EUR: new Intl.NumberFormat('en-US', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
};

export const fmtILS = (val, isPrivacy = false) =>
  isPrivacy ? '₪ ••••••' : CURRENCY_FORMATTERS.ILS.format(val || 0);

export const fmtNum = (val, isPrivacy = false) =>
  isPrivacy ? '••••••' : NUM_FORMATTER.format(val || 0);

export const fmtPct = (val, isPrivacy = false) =>
  isPrivacy ? '•••%' : `${(val || 0).toFixed(1)}%`;

export const fmtCurrency = (val, currency = 'ILS', isPrivacy = false) => {
  const normCur = normalizeCurrencyCode(currency);
  if (isPrivacy) {
    const symbol = SUPPORTED_CURRENCIES[normCur]?.symbol || '₪';
    return `${symbol} ••••••`;
  }
  const formatter = CURRENCY_FORMATTERS[normCur] || CURRENCY_FORMATTERS.ILS;
  return formatter.format(val || 0);
};

export const fmtRoomCurrency = (val, roomCurrency = 'ILS', isPrivacy = false) =>
  fmtCurrency(val, roomCurrency, isPrivacy);
