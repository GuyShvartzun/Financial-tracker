import { useMemo } from 'react';
import {
  getAccountTotalsForMonth,
  sortAccountsByDataEntryOrder,
  convertCurrency,
  getMonthsBetween,
  DEFAULT_EXCHANGE_RATES
} from '../utils/calculations';
import { getCachedRatesForMonth } from '../utils/exchangeRates';

function computeGrowthStats(currentTotals, baseTotals, baseMonth, selectedMonth) {
  const totalGrowthAmount = currentTotals.netWorth - baseTotals.netWorth;
  const liquidGrowthAmount = currentTotals.liquid - baseTotals.liquid;

  // Divide by |baseNetWorth| so improving from negative net worth shows positive growth %
  const growthPct = baseTotals.netWorth !== 0
    ? (totalGrowthAmount / Math.abs(baseTotals.netWorth)) * 100
    : 0;

  const calendarMonths = getMonthsBetween(baseMonth, selectedMonth);
  const monthsElapsed = Math.max(1, calendarMonths);

  const avgMonthlyTotalGrowth = totalGrowthAmount / monthsElapsed;
  const avgMonthlyLiquidGrowth = liquidGrowthAmount / monthsElapsed;

  return {
    totalGrowthAmount,
    liquidGrowthAmount,
    growthPct,
    avgMonthlyTotalGrowth,
    avgMonthlyLiquidGrowth
  };
}

export const BUDGET_FREQUENCIES = [
  { id: 'monthly', label: 'חודשי', divisor: 1 },
  { id: 'bimonthly', label: 'דו-חודשי', divisor: 2 },
  { id: 'quarterly', label: 'רבעוני', divisor: 3 },
  { id: 'annual', label: 'שנתי', divisor: 12 }
];

const FREQUENCY_DIVISORS = {
  monthly: 1,
  bimonthly: 2,
  quarterly: 3,
  annual: 12
};

export function getMonthlyNormalizedAmount(item) {
  const raw = Math.max(0, parseFloat(item?.amount) || 0);
  const divisor = FREQUENCY_DIVISORS[item?.frequency] || 1;
  return raw / divisor;
}

export function useFinancialStats({
  accounts = [],
  monthsList = [],
  selectedMonth = '',
  budget = {},
  selectedPersonalUserId = '',
  authUser = null,
  roomMembers = [],
  isSingleMember = false,
  rates = DEFAULT_EXCHANGE_RATES,
  roomCurrency = 'ILS'
}) {
  // Budget Aggregates (computed first so roomStats reuses monthlyExp without duplication)
  const budgetTotals = useMemo(() => {
    const sumCat = (arr) =>
      (arr || []).reduce(
        (sum, item) => sum + convertCurrency(getMonthlyNormalizedAmount(item), item.currency || 'ILS', roomCurrency, rates),
        0
      );

    const totalIncome = sumCat(budget.incomes);
    const totalFixed = sumCat(budget.fixedExpenses);
    const totalVar = sumCat(budget.variableExpenses);
    const totalSavings = sumCat(budget.savings);

    const fixedPct = totalIncome > 0 ? (totalFixed / totalIncome) * 100 : 0;
    const varPct = totalIncome > 0 ? (totalVar / totalIncome) * 100 : 0;
    const savingsPct = totalIncome > 0 ? (totalSavings / totalIncome) * 100 : 0;

    return { totalIncome, totalFixed, totalVar, totalSavings, fixedPct, varPct, savingsPct };
  }, [budget, roomCurrency, rates]);

  // Macro Statistics for Active Room
  const roomStats = useMemo(() => {
    const baseMonth = monthsList[0] || selectedMonth;
    const baseRates = baseMonth === selectedMonth ? rates : getCachedRatesForMonth(baseMonth);
    const currentTotals = getAccountTotalsForMonth(accounts, selectedMonth, rates, roomCurrency);
    const baseTotals = getAccountTotalsForMonth(accounts, baseMonth, baseRates, roomCurrency);

    const growth = computeGrowthStats(currentTotals, baseTotals, baseMonth, selectedMonth);

    const monthlyExp = budgetTotals.totalFixed + budgetTotals.totalVar;
    const shortTermAssets = currentTotals.short;
    const emergencyMonths = monthlyExp > 0 ? Math.max(0, shortTermAssets) / monthlyExp : 0;

    return {
      netWorth: currentTotals.netWorth,
      liquid: currentTotals.liquid,
      nonLiquid: currentTotals.nonLiquid,
      liabilities: currentTotals.liabilities,
      ...growth,
      emergencyMonths,
      shortTermAssets,
      monthlyExp
    };
  }, [accounts, selectedMonth, monthsList, budgetTotals.totalFixed, budgetTotals.totalVar, rates, roomCurrency]);

  // Personal Statistics for Selected Member
  const personalStats = useMemo(() => {
    const targetUserId = selectedPersonalUserId || authUser?.uid || roomMembers[0]?.uid || roomMembers[0]?.id;
    const rawUserAccs = isSingleMember ? accounts : accounts.filter(a => a.ownerId === targetUserId);
    const userAccs = sortAccountsByDataEntryOrder(rawUserAccs);
    const baseMonth = monthsList[0] || selectedMonth;
    const baseRates = baseMonth === selectedMonth ? rates : getCachedRatesForMonth(baseMonth);
    const currentTotals = getAccountTotalsForMonth(userAccs, selectedMonth, rates, roomCurrency);
    const baseTotals = getAccountTotalsForMonth(userAccs, baseMonth, baseRates, roomCurrency);

    const growth = computeGrowthStats(currentTotals, baseTotals, baseMonth, selectedMonth);

    return {
      short: currentTotals.short,
      medium: currentTotals.medium,
      long: currentTotals.long,
      liability: currentTotals.liabilities,
      liquid: currentTotals.liquid,
      netWorth: currentTotals.netWorth,
      userAccs,
      ...growth
    };
  }, [accounts, selectedPersonalUserId, selectedMonth, monthsList, roomMembers, isSingleMember, authUser?.uid, rates, roomCurrency]);

  return {
    roomStats,
    personalStats,
    budgetTotals
  };
}
