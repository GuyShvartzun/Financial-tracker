/**
 * Calibrated 2026 Israeli Net Financial Assets Benchmarks by Age Bracket (ILS).
 *
 * Methodology & Sources (updated Dec 2026):
 * The Israeli CBS (הלמ"ס) publishes household income/expenditure and pension annuity surveys
 * (latest Oct–Nov 2026 releases), NOT a direct household net-worth-by-age survey.
 * Figures below represent calibrated 2026 estimates of NET FINANCIAL ASSETS
 * (liquid cash/deposits/investments + non-liquid pension/provident/hishtalmut, excluding real estate),
 * anchored to:
 *  1. Bank of Israel (Q1–Q2 2026): Public financial asset portfolio = ₪7.25T (+15.5% in 2025);
 *     household debt = ₪935B (~₪275B non-housing consumer debt).
 *  2. UBS Global Wealth Report 2026 (June 2026): Israel mean wealth per adult = $312,108,
 *     median = $83,843–$101,739, financial share = 82.1% (#1 globally), wealth Gini = 0.66.
 *  3. CBS (Oct–Nov 2026): Household Expenditure & Income Survey (avg net income ₪22,555/mo,
 *     avg wage ₪14,528/mo) and average pension annuity release (₪6,678/mo).
 *
 * Notice: Because liquid financial wealth in Israel is heavily right-skewed (Gini 0.66) while
 * mandatory pension (since 2008) narrows non-liquid inequality, liquid median/mean (~43–45%)
 * is lower than non-liquid pension median/mean (~56–59%).
 */

export const CBS_BENCHMARK_META = {
  year: '2026',
  boiPortfolioTrillionILS: 7.25,
  boiHouseholdDebtBillionILS: 935,
  ubsMeanAdultUSD: 312108,
  ubsMedianAdultUSD: 83843,
  cbsAvgNetHouseholdIncomeILS: 22555
};

// Default group: Working / Non-Haredi Jewish reference population (~1.25x national mean)
export const CBS_AGE_DATA = {
  couple: {
    '20-29': { label: '20-29', avgTotal: 230000,  medianTotal: 110000,  avgLiquid: 86000,   medianLiquid: 38000,  avgNonLiquid: 144000,  medianNonLiquid: 72000 },
    '30-39': { label: '30-39', avgTotal: 900000,  medianTotal: 465000,  avgLiquid: 325000,  medianLiquid: 142000, avgNonLiquid: 575000,  medianNonLiquid: 323000 },
    '40-49': { label: '40-49', avgTotal: 1820000, medianTotal: 970000,  avgLiquid: 610000,  medianLiquid: 265000, avgNonLiquid: 1210000, medianNonLiquid: 705000 },
    '50-59': { label: '50-59', avgTotal: 2950000, medianTotal: 1600000, avgLiquid: 950000,  medianLiquid: 425000, avgNonLiquid: 2000000, medianNonLiquid: 1175000 },
    '60+':   { label: '60 ומעלה', avgTotal: 4000000, medianTotal: 2140000, avgLiquid: 1330000, medianLiquid: 585000, avgNonLiquid: 2670000, medianNonLiquid: 1555000 },
  },
  single: {
    '20-29': { label: '20-29', avgTotal: 115000,  medianTotal: 55000,   avgLiquid: 43000,   medianLiquid: 19000,  avgNonLiquid: 72000,   medianNonLiquid: 36000 },
    '30-39': { label: '30-39', avgTotal: 455000,  medianTotal: 235000,  avgLiquid: 165000,  medianLiquid: 72000,  avgNonLiquid: 290000,  medianNonLiquid: 163000 },
    '40-49': { label: '40-49', avgTotal: 920000,  medianTotal: 490000,  avgLiquid: 310000,  medianLiquid: 135000, avgNonLiquid: 610000,  medianNonLiquid: 355000 },
    '50-59': { label: '50-59', avgTotal: 1490000, medianTotal: 810000,  avgLiquid: 480000,  medianLiquid: 215000, avgNonLiquid: 1010000, medianNonLiquid: 595000 },
    '60+':   { label: '60 ומעלה', avgTotal: 2020000, medianTotal: 1080000, avgLiquid: 670000,  medianLiquid: 295000, avgNonLiquid: 1350000, medianNonLiquid: 785000 },
  }
};

// All-Israel reference population (all adults/households, anchored to UBS 2026 & BOI Q1 2026)
export const CBS_AGE_DATA_ALL_ISRAEL = {
  couple: {
    '20-29': { label: '20-29', avgTotal: 175000,  medianTotal: 78000,   avgLiquid: 65000,   medianLiquid: 27000,  avgNonLiquid: 110000,  medianNonLiquid: 51000 },
    '30-39': { label: '30-39', avgTotal: 700000,  medianTotal: 335000,  avgLiquid: 250000,  medianLiquid: 100000, avgNonLiquid: 450000,  medianNonLiquid: 235000 },
    '40-49': { label: '40-49', avgTotal: 1420000, medianTotal: 695000,  avgLiquid: 475000,  medianLiquid: 190000, avgNonLiquid: 945000,  medianNonLiquid: 505000 },
    '50-59': { label: '50-59', avgTotal: 2300000, medianTotal: 1150000, avgLiquid: 740000,  medianLiquid: 300000, avgNonLiquid: 1560000, medianNonLiquid: 850000 },
    '60+':   { label: '60 ומעלה', avgTotal: 3120000, medianTotal: 1540000, avgLiquid: 1040000, medianLiquid: 420000, avgNonLiquid: 2080000, medianNonLiquid: 1120000 },
  },
  single: {
    '20-29': { label: '20-29', avgTotal: 88000,   medianTotal: 39000,   avgLiquid: 33000,   medianLiquid: 14000,  avgNonLiquid: 55000,   medianNonLiquid: 25000 },
    '30-39': { label: '30-39', avgTotal: 355000,  medianTotal: 168000,  avgLiquid: 128000,  medianLiquid: 51000,  avgNonLiquid: 227000,  medianNonLiquid: 117000 },
    '40-49': { label: '40-49', avgTotal: 720000,  medianTotal: 350000,  avgLiquid: 240000,  medianLiquid: 95000,  avgNonLiquid: 480000,  medianNonLiquid: 255000 },
    '50-59': { label: '50-59', avgTotal: 1160000, medianTotal: 580000,  avgLiquid: 375000,  medianLiquid: 155000, avgNonLiquid: 785000,  medianNonLiquid: 425000 },
    '60+':   { label: '60 ומעלה', avgTotal: 1580000, medianTotal: 775000,  avgLiquid: 525000,  medianLiquid: 210000, avgNonLiquid: 1055000, medianNonLiquid: 565000 },
  }
};

export const CBS_REFERENCE_GROUPS = {
  working: {
    id: 'working',
    label: 'יהודית לא-חרדית',
    description: 'מכויל לאוכלוסייה העובדת (בניכוי האוכלוסייה החרדית והערבית)',
    data: CBS_AGE_DATA
  },
  all_israel: {
    id: 'all_israel',
    label: 'כלל ישראל',
    description: 'כלל משקי הבית והבוגרים בישראל',
    data: CBS_AGE_DATA_ALL_ISRAEL
  }
};
