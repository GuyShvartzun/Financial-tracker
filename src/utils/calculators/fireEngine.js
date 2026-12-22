/**
 * Pure FIRE (Financial Independence, Retire Early) calculation engine.
 * Models Israeli real capital-gains tax (taxed on real profit above CPI-adjusted basis,
 * not on principal), exact Fisher real return, and per-month real contribution discounting.
 */

export function parseTaxRate(rawTax) {
  if (rawTax === '' || rawTax === undefined || rawTax === null) return 0.25;
  const parsed = parseFloat(rawTax);
  if (isNaN(parsed)) return 0.25;
  return Math.min(0.99, Math.max(0, parsed / 100));
}

export function computeFisherRealRate(nominalNetRate, inflationRate) {
  return (1 + nominalNetRate) / (1 + inflationRate) - 1;
}

export function calculateFireSimulation(data = {}) {
  const accR = Math.max(0, parseFloat(data.accumulationReturn) || 0);
  const retR = Math.max(0, parseFloat(data.retirementReturn) || 0);
  const mgmt = Math.max(0, parseFloat(data.annualManagementFee) || 0);
  const inf = Math.max(0, parseFloat(data.annualInflation) || 0);
  const initCap = Math.max(0, parseFloat(data.initialCapital) || 0);
  const mDep = Math.max(0, parseFloat(data.monthlyDeposit) || 0);
  const netWithdrawal = Math.max(0, parseFloat(data.desiredNetMonthlyWithdrawal) || 0);
  const cAge = Math.max(1, parseInt(data.currentAge, 10) || 30);
  const depGrowth = Math.max(-99, parseFloat(data.annualDepositGrowth) || 0);
  const lumpAmount = Math.max(0, parseFloat(data.lumpSumAmount) || 0);
  const lumpYears = Math.max(0, parseFloat(data.lumpSumYears) || 0);
  const lumpMonth = Math.round(lumpYears * 12);
  const taxRate = parseTaxRate(data.capitalGainsTax);

  const infRate = inf / 100;
  const nominalAccNetRate = (accR - mgmt) / 100;
  const nominalRetNetRate = (retR - mgmt) / 100;

  // Exact Fisher real return in retirement
  const exactRealPreservationRate = computeFisherRealRate(nominalRetNetRate, infRate);
  const hasNonPositiveRealReturn = exactRealPreservationRate <= 0;
  const realPreservationRate = Math.max(0.0001, exactRealPreservationRate);

  // Under perpetual capital preservation, withdrawals come from real investment returns,
  // so capital gains tax applies to the real return portion (not principal).
  // When withdrawing purely from real profit: net = gross * (1 - taxRate),
  // whereas if withdrawing from a portfolio with cost basis, effective tax scales with gain ratio.
  const monthlyRateNominal = nominalAccNetRate > -1
    ? Math.pow(1 + nominalAccNetRate, 1 / 12) - 1
    : 0;
  const monthlyInfRate = Math.pow(1 + infRate, 1 / 12) - 1;

  // Compute target real capital required to sustain desired net monthly withdrawal in perpetuity
  // In perpetuity, 100% of real annual withdrawal is real investment yield (above inflation-indexed basis),
  // while during drawdown/early years we track real cost basis for accurate proof table tax.
  const desiredAnnualNetReal = netWithdrawal * 12;
  const grossAnnualWithdrawalRealPerpetual = desiredAnnualNetReal / Math.max(0.01, 1 - taxRate);
  const targetRequiredCapitalReal = netWithdrawal > 0
    ? (hasNonPositiveRealReturn ? Infinity : grossAnnualWithdrawalRealPerpetual / realPreservationRate)
    : 0;

  let curNominalCapital = initCap;
  let realCostBasisNominal = initCap; // CPI-indexed cost basis (Israeli real capital gains law)
  let totalContributedNominal = initCap;
  let totalContributedReal = initCap; // Initial capital is already in today's purchasing power
  let currentMonthlyDeposit = mDep;
  let monthsElapsed = 0;
  const maxMonths = 1200; // Cap at 100 years
  let reached = false;

  // Apply lump sum at year 0 if specified
  if (lumpAmount > 0 && lumpMonth === 0) {
    curNominalCapital += lumpAmount;
    realCostBasisNominal += lumpAmount;
    totalContributedNominal += lumpAmount;
    totalContributedReal += lumpAmount;
  }

  while (monthsElapsed < maxMonths) {
    const t = monthsElapsed / 12;
    const infFactor = Math.pow(1 + infRate, t);

    // Effective gain ratio of the portfolio (for Israeli real capital gains tax)
    const realGainRatio = curNominalCapital > 0
      ? Math.max(0, Math.min(1, (curNominalCapital - realCostBasisNominal) / curNominalCapital))
      : 0;
    const effectiveTaxOnWithdrawal = taxRate * realGainRatio;
    const neededGrossAnnualReal = desiredAnnualNetReal / Math.max(0.01, 1 - effectiveTaxOnWithdrawal);
    const dynamicTargetReal = netWithdrawal > 0 && !hasNonPositiveRealReturn
      ? neededGrossAnnualReal / realPreservationRate
      : targetRequiredCapitalReal;

    const targetNominalAtMonth = dynamicTargetReal * infFactor;

    if (!hasNonPositiveRealReturn && curNominalCapital >= targetNominalAtMonth) {
      reached = true;
      break;
    }

    if (monthsElapsed > 0 && monthsElapsed % 12 === 0) {
      currentMonthlyDeposit = Math.max(0, currentMonthlyDeposit * (1 + depGrowth / 100));
    }

    if (lumpAmount > 0 && lumpMonth > 0 && monthsElapsed === lumpMonth) {
      curNominalCapital += lumpAmount;
      realCostBasisNominal += lumpAmount;
      totalContributedNominal += lumpAmount;
      totalContributedReal += lumpAmount / infFactor;
    }

    // Index existing cost basis by monthly inflation (Israeli CPI adjustment)
    realCostBasisNominal = realCostBasisNominal * (1 + monthlyInfRate) + currentMonthlyDeposit;
    curNominalCapital = (curNominalCapital + currentMonthlyDeposit) * (1 + monthlyRateNominal);
    totalContributedNominal += currentMonthlyDeposit;
    totalContributedReal += currentMonthlyDeposit / infFactor;
    monthsElapsed++;
  }

  const yearsElapsed = monthsElapsed / 12;
  const yearsToFIRE = Math.floor(monthsElapsed / 12);
  const remainingMonthsToFIRE = monthsElapsed % 12;
  const estimatedRetireAge = Number((cAge + yearsElapsed).toFixed(1));
  const isUnreachable = !reached && netWithdrawal > 0;

  const cumInfAtRetire = Math.pow(1 + infRate, yearsElapsed);

  const projectedCapitalNominal = curNominalCapital;
  const projectedCapitalReal = projectedCapitalNominal / cumInfAtRetire;

  // Report true target capital (not the 100-year shortfall balance or excess initial capital)
  const effectiveGainRatioAtRetire = projectedCapitalNominal > 0
    ? Math.max(0, Math.min(1, (projectedCapitalNominal - realCostBasisNominal) / projectedCapitalNominal))
    : 1;
  const effectiveTaxAtRetire = taxRate * effectiveGainRatioAtRetire;
  const grossMonthlyWithdrawalReal = netWithdrawal / Math.max(0.01, 1 - effectiveTaxAtRetire);

  const requiredCapitalReal = hasNonPositiveRealReturn
    ? 0
    : (grossMonthlyWithdrawalReal * 12) / realPreservationRate;
  const requiredCapitalNominal = requiredCapitalReal * cumInfAtRetire;

  const profitGeneratedNominal = Math.max(0, projectedCapitalNominal - totalContributedNominal);
  const profitGeneratedReal = Math.max(0, projectedCapitalReal - totalContributedReal);

  // Proof Table: 3 First Years in Retirement (Nominal values, with real-gain-only tax)
  const proofTable = [];
  let currentProofCap = isUnreachable ? requiredCapitalNominal : projectedCapitalNominal;
  let currentProofBasis = isUnreachable ? requiredCapitalNominal * (1 - effectiveGainRatioAtRetire) : realCostBasisNominal;
  let currentNetAnnualNominal = netWithdrawal * 12 * cumInfAtRetire;

  for (let y = 1; y <= 3; y++) {
    const openingNominal = currentProofCap;
    const gainFrac = openingNominal > 0
      ? Math.max(0, Math.min(1, (openingNominal - currentProofBasis) / openingNominal))
      : 0;
    const effTax = taxRate * gainFrac;
    const grossWithdrawalNominal = currentNetAnnualNominal / Math.max(0.01, 1 - effTax);
    const taxPaidNominal = grossWithdrawalNominal * effTax;
    const netHandNominal = grossWithdrawalNominal - taxPaidNominal;
    // Approximate average balance across monthly withdrawals during the year
    const avgBalance = Math.max(0, openingNominal - grossWithdrawalNominal / 2);
    const grossReturnNominal = avgBalance * nominalRetNetRate;
    const closingNominal = openingNominal + grossReturnNominal - grossWithdrawalNominal;

    proofTable.push({
      year: y,
      openingNominal,
      grossReturnNominal,
      grossWithdrawalNominal,
      taxPaidNominal,
      netHandNominal,
      closingNominal
    });

    // Update CPI-adjusted basis proportionally after withdrawal
    const remainingRatio = openingNominal > 0 ? Math.max(0, (openingNominal - grossWithdrawalNominal) / openingNominal) : 0;
    currentProofBasis = currentProofBasis * remainingRatio * (1 + infRate);
    currentNetAnnualNominal *= (1 + infRate);
    currentProofCap = closingNominal;
  }

  return {
    yearsToFIRE,
    remainingMonthsToFIRE,
    estimatedRetireAge,
    isUnreachable,
    hasNonPositiveRealReturn,
    effectiveTaxRatePct: Number((effectiveTaxAtRetire * 100).toFixed(1)),
    requiredCapitalReal,
    requiredCapitalNominal,
    projectedCapitalReal,
    projectedCapitalNominal,
    totalContributedReal,
    totalContributedNominal,
    profitGeneratedReal,
    profitGeneratedNominal,
    proofTable
  };
}

export function calculateFireSensitivity(data = {}) {
  const accR = parseFloat(data.accumulationReturn) || 7.0;
  const centerR = Math.max(3, Math.round(accR));
  const returnRates = [-2, -1, 0, 1, 2].map(d => Math.max(1, Number((centerR + d).toFixed(1))));

  const rawDep = Math.max(0, parseFloat(data.monthlyDeposit) || 0);
  const baseDep = rawDep > 0 ? rawDep : 3000;
  const step = baseDep >= 4000 ? 1000 : Math.max(250, Math.round(baseDep / 4 / 100) * 100);
  const depositsSet = new Set();
  const deposits = [];
  [-2, -1, 0, 1, 2].forEach(mult => {
    const val = Math.max(0, Math.round(baseDep + mult * step));
    if (!depositsSet.has(val)) {
      depositsSet.add(val);
      deposits.push(val);
    }
  });

  const matrix = returnRates.map(r => {
    const cells = deposits.map(d => {
      const sim = calculateFireSimulation({
        ...data,
        accumulationReturn: r,
        monthlyDeposit: d
      });
      if (sim.isUnreachable) return 100;
      return Number((sim.yearsToFIRE + sim.remainingMonthsToFIRE / 12).toFixed(1));
    });
    return { returnRate: r, cells };
  });

  return { deposits, matrix };
}
