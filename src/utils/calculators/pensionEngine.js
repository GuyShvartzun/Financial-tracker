/**
 * Pure Israeli Pension simulation engine.
 * Fixes real contribution discounting (initial balance stays in today's purchasing power,
 * each monthly deposit is discounted by its own month's cumulative inflation),
 * handles remainingYears === 0, clamps annuityFactor >= 1, and tracks fee drag.
 */

export function calculatePensionSimulation(pensionData = {}, nominalReturnRate = 0) {
  const initBalance = Math.max(0, parseFloat(pensionData.balance) || 0);
  const initMonthlyDeposit = Math.max(0, parseFloat(pensionData.monthlyDeposit) || 0);
  const currentAge = parseInt(pensionData.currentAge, 10) || 30;
  const retireAge = parseInt(pensionData.retireAge, 10) || 67;
  const remainingYears = Math.max(0, retireAge - currentAge);

  const mgmtFeeBalance = Math.max(0, Math.min(20, parseFloat(pensionData.managementFeeBalance) || 0));
  const mgmtFeeDeposit = Math.max(0, Math.min(50, parseFloat(pensionData.managementFeeDeposit) || 0));
  const annualInflation = Math.max(0, parseFloat(pensionData.annualInflationRate) || 0);
  const annualDepositGrowth = Math.max(-99, parseFloat(pensionData.annualDepositGrowth) || 0);
  const rawAnnuity = parseFloat(pensionData.annuityFactor);
  const annuityFactor = !isNaN(rawAnnuity) && rawAnnuity > 0 ? Math.max(1, rawAnnuity) : 200;

  const nominalNetReturnRate = (nominalReturnRate - mgmtFeeBalance) / 100;
  const nominalGrossReturnRate = nominalReturnRate / 100;
  const monthlyNetRate = nominalNetReturnRate > -1
    ? Math.pow(1 + nominalNetReturnRate, 1 / 12) - 1
    : 0;
  const monthlyGrossRate = nominalGrossReturnRate > -1
    ? Math.pow(1 + nominalGrossReturnRate, 1 / 12) - 1
    : 0;

  const infRate = annualInflation / 100;

  let currentNominalBalance = initBalance;
  let zeroFeeNominalBalance = initBalance;
  let monthlyDeposit = initMonthlyDeposit;
  let totalNominalDeposited = initBalance;
  let totalRealDeposited = initBalance; // Existing balance is already in today's purchasing power
  let totalDepositFeesNominal = 0;

  for (let y = 0; y < remainingYears; y++) {
    if (y > 0) {
      monthlyDeposit = Math.max(0, monthlyDeposit * (1 + annualDepositGrowth / 100));
    }
    for (let m = 0; m < 12; m++) {
      const monthIdx = y * 12 + m;
      const monthInfFactor = Math.pow(1 + infRate, monthIdx / 12);
      const depositFee = monthlyDeposit * (mgmtFeeDeposit / 100);
      const netMonthlyDeposit = monthlyDeposit - depositFee;

      totalDepositFeesNominal += depositFee;
      totalNominalDeposited += monthlyDeposit;
      totalRealDeposited += monthlyDeposit / monthInfFactor;

      currentNominalBalance = (currentNominalBalance + netMonthlyDeposit) * (1 + monthlyNetRate);
      zeroFeeNominalBalance = (zeroFeeNominalBalance + monthlyDeposit) * (1 + monthlyGrossRate);
    }
  }

  const inflationFactor = Math.pow(1 + infRate, remainingYears);
  const finalRealBalance = currentNominalBalance / inflationFactor;
  const totalFeeDragNominal = Math.max(0, zeroFeeNominalBalance - currentNominalBalance);
  const totalFeeDragReal = totalFeeDragNominal / inflationFactor;

  const nominalMonthlyAnnuity = currentNominalBalance / annuityFactor;
  const realMonthlyAnnuity = finalRealBalance / annuityFactor;

  return {
    finalNominalBalance: currentNominalBalance,
    finalRealBalance,
    totalNominalDeposited,
    totalRealDeposited,
    totalDepositFeesNominal,
    totalFeeDragNominal,
    totalFeeDragReal,
    nominalMonthlyAnnuity,
    realMonthlyAnnuity,
    annuityFactor,
    years: remainingYears
  };
}
