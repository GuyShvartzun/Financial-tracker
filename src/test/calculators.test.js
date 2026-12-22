import { describe, it, expect } from 'vitest';
import {
  calcTrackSimulation,
  calcHouseholdMortgageSummary,
  getTrackLinkageRate,
  getTrackLinkageInfo
} from '../components/calculators/ComprehensiveMortgageAndLoanCalculator';
import { calculateFireSimulation, calculateFireSensitivity } from '../utils/calculators/fireEngine';
import { calculatePensionSimulation } from '../utils/calculators/pensionEngine';
import { getMonthsBetween } from '../utils/calculations';
import { PENSION_TRACKS } from '../constants/pensionTracks';
import { parseBold } from '../utils/textParser';

describe('Mortgage & Loan Calculator Simulation Engine', () => {
  it('handles zero or invalid principal and months cleanly without crashing', () => {
    const resZero = calcTrackSimulation({ amount: 0, months: 0, interest: 5 }, 0);
    expect(resZero.initialMonthly).toBe(0);
    expect(resZero.peakMonthly).toBe(0);
    expect(resZero.totalPaidOverall).toBe(0);
    expect(resZero.yearlySchedule).toEqual([]);

    const resNegative = calcTrackSimulation({ amount: -50000, months: -12, interest: -3 }, 0);
    expect(resNegative.initialMonthly).toBe(0);
    expect(resNegative.totalPaidOverall).toBe(0);
  });

  it('calculates Spitzer standard mortgage accurately', () => {
    const track = {
      amount: 1000000,
      months: 300,
      interest: 4.5,
      trackType: 'unlinked',
      scheduleType: 'spitzer'
    };
    const res = calcTrackSimulation(track, 0);

    expect(res.initialMonthly).toBeCloseTo(5558.32, 0);
    expect(res.peakMonthly).toBeCloseTo(res.initialMonthly, 0);
    expect(res.totalPaidOverall).toBeGreaterThan(1000000);
    expect(res.totalInterestAndLinkage).toBeCloseTo(res.totalPaidOverall - 1000000, 1);
    expect(res.yearlySchedule.length).toBe(25);
    expect(res.yearlySchedule[24].closingBalance).toBeCloseTo(0, 0);
  });

  it('calculates Equal Capital (Keren Shava) schedule where monthly payment declines', () => {
    const track = {
      amount: 600000,
      months: 120,
      interest: 5.0,
      trackType: 'unlinked',
      scheduleType: 'equal_capital'
    };
    const res = calcTrackSimulation(track, 0);

    expect(res.peakMonthly).toBe(res.initialMonthly);
    expect(res.yearlySchedule[0].totalPaid).toBeGreaterThan(res.yearlySchedule[9].totalPaid);
    expect(res.yearlySchedule[9].closingBalance).toBeCloseTo(0, 0);
  });

  it('calculates Partial Grace schedule correctly (interest only during grace period)', () => {
    const track = {
      amount: 500000,
      months: 120,
      graceMonths: 24,
      interest: 6.0,
      trackType: 'unlinked',
      scheduleType: 'grace_partial'
    };
    const res = calcTrackSimulation(track, 0);

    expect(res.initialMonthly).toBeCloseTo(2500, 0);
    expect(res.peakMonthly).toBeGreaterThan(res.initialMonthly);
    expect(res.yearlySchedule.length).toBe(10);
  });

  it('calculates Balloon (Full Grace) schedule with compound interest', () => {
    const track = {
      amount: 200000,
      months: 36,
      interest: 6.0,
      trackType: 'unlinked',
      scheduleType: 'balloon'
    };
    const res = calcTrackSimulation(track, 0);
    // Compounded monthly: 200,000 * (1 + 0.06/12)^36 = 239,336.10
    const expectedCompound = 200000 * Math.pow(1 + 0.06 / 12, 36);
    expect(res.initialMonthly).toBe(0);
    expect(res.peakMonthly).toBeCloseTo(expectedCompound, 0);
    expect(res.totalPaidOverall).toBeCloseTo(expectedCompound, 0);
    expect(res.yearlySchedule.length).toBe(3);
  });

  it('incorporates CPI linkage into linked tracks and classifies linkage inside yearly interestPaid', () => {
    const unlinkedTrack = {
      amount: 500000,
      months: 240,
      interest: 3.0,
      trackType: 'unlinked',
      scheduleType: 'spitzer'
    };
    const linkedTrack = {
      amount: 500000,
      months: 240,
      interest: 3.0,
      trackType: 'cpi_linked',
      scheduleType: 'spitzer'
    };

    const resUnlinked = calcTrackSimulation(unlinkedTrack, 3.0);
    const resLinked = calcTrackSimulation(linkedTrack, 3.0);

    expect(resLinked.totalPaidOverall).toBeGreaterThan(resUnlinked.totalPaidOverall);
    expect(resLinked.peakMonthly).toBeGreaterThan(resLinked.initialMonthly);

    const sumYearlyPrincipal = resLinked.yearlySchedule.reduce((s, y) => s + y.principalPaid, 0);
    const sumYearlyInterestAndLinkage = resLinked.yearlySchedule.reduce((s, y) => s + y.interestPaid, 0);
    expect(sumYearlyPrincipal).toBeCloseTo(500000, 0);
    expect(sumYearlyInterestAndLinkage).toBeCloseTo(resLinked.totalInterestAndLinkage, 0);
  });

  it('computes true month-by-month combined household peakMonthly when tracks peak in different months', () => {
    const tracks = [
      // Peaks in month 1 (declines to low payment by month 240)
      { id: 't1', amount: 400000, months: 240, interest: 5.0, trackType: 'unlinked', scheduleType: 'equal_capital' },
      // Peaks in month 240 (starts low, grows with CPI)
      { id: 't2', amount: 400000, months: 240, interest: 3.0, trackType: 'cpi_linked', scheduleType: 'spitzer' }
    ];
    const summary = calcHouseholdMortgageSummary(tracks, { expectedInflation: 3.0, monthlyIncome: 20000 });
    const naivePeakSum = summary.trackDetails[0].metrics.peakMonthly + summary.trackDetails[1].metrics.peakMonthly;
    expect(summary.totalPeakMonthly).toBeLessThan(naivePeakSum);
    expect(summary.totalPeakMonthly).toBeGreaterThan(summary.totalInitialMonthly);
  });

  it('correctly maps track linkage rates and metadata', () => {
    const safeData = { expectedInflation: 2.8, constructionInflation: 3.5 };

    expect(getTrackLinkageRate({ trackType: 'cpi_linked' }, safeData)).toBe(2.8);
    expect(getTrackLinkageRate({ trackType: 'construction_linked' }, safeData)).toBe(3.5);
    expect(getTrackLinkageRate({ trackType: 'unlinked' }, safeData)).toBe(0);

    const infoCPI = getTrackLinkageInfo({ trackType: 'cpi_linked' }, safeData);
    expect(infoCPI.isLinked).toBe(true);
    expect(infoCPI.rate).toBe(2.8);

    const infoUnlinked = getTrackLinkageInfo({ trackType: 'unlinked' }, safeData);
    expect(infoUnlinked.isLinked).toBe(false);
    expect(infoUnlinked.rate).toBe(0);
  });
});

describe('FIRE Calculator Engine', () => {
  it('honors 0% capital gains tax instead of falling back to 25%', () => {
    const taxFree = calculateFireSimulation({
      initialCapital: 100000,
      monthlyDeposit: 5000,
      desiredNetMonthlyWithdrawal: 10000,
      accumulationReturn: 8,
      retirementReturn: 6,
      annualInflation: 2,
      annualManagementFee: 0.2,
      capitalGainsTax: 0,
      currentAge: 30
    });
    const taxed = calculateFireSimulation({
      initialCapital: 100000,
      monthlyDeposit: 5000,
      desiredNetMonthlyWithdrawal: 10000,
      accumulationReturn: 8,
      retirementReturn: 6,
      annualInflation: 2,
      annualManagementFee: 0.2,
      capitalGainsTax: 25,
      currentAge: 30
    });

    expect(taxFree.effectiveTaxRatePct).toBe(0);
    expect(taxFree.requiredCapitalReal).toBeLessThan(taxed.requiredCapitalReal);
    expect(taxFree.proofTable[0].taxPaidNominal).toBe(0);
  });

  it('preserves initial capital in today purchasing power inside totalContributedReal', () => {
    const res = calculateFireSimulation({
      initialCapital: 500000,
      monthlyDeposit: 2000,
      desiredNetMonthlyWithdrawal: 10000,
      accumulationReturn: 8,
      retirementReturn: 6,
      annualInflation: 3,
      annualManagementFee: 0.2,
      capitalGainsTax: 25,
      currentAge: 30
    });
    expect(res.totalContributedReal).toBeGreaterThanOrEqual(500000);
  });

  it('flags non-positive real retirement return cleanly without crashing', () => {
    const res = calculateFireSimulation({
      initialCapital: 100000,
      monthlyDeposit: 2000,
      desiredNetMonthlyWithdrawal: 10000,
      accumulationReturn: 7,
      retirementReturn: 2,
      annualInflation: 3,
      annualManagementFee: 0.5,
      capitalGainsTax: 25
    });
    expect(res.hasNonPositiveRealReturn).toBe(true);
    expect(res.isUnreachable).toBe(true);
  });

  it('produces unique non-duplicate deposit columns in sensitivity matrix', () => {
    const sens = calculateFireSensitivity({
      initialCapital: 50000,
      monthlyDeposit: 1200,
      desiredNetMonthlyWithdrawal: 8000,
      accumulationReturn: 7,
      retirementReturn: 6,
      annualInflation: 2,
      capitalGainsTax: 25
    });
    expect(new Set(sens.deposits).size).toBe(sens.deposits.length);
  });
});

describe('Pension Calculator Engine', () => {
  it('handles zero remaining years when currentAge >= retireAge', () => {
    const res = calculatePensionSimulation({
      balance: 600000,
      monthlyDeposit: 2000,
      currentAge: 67,
      retireAge: 67,
      annuityFactor: 200,
      annualInflationRate: 2.5
    }, 7.0);
    expect(res.years).toBe(0);
    expect(res.finalRealBalance).toBe(600000);
    expect(res.realMonthlyAnnuity).toBe(3000);
  });

  it('keeps initial balance in today purchasing power and computes positive fee drag', () => {
    const res = calculatePensionSimulation({
      balance: 300000,
      monthlyDeposit: 2500,
      currentAge: 35,
      retireAge: 67,
      managementFeeDeposit: 1.5,
      managementFeeBalance: 0.5,
      annualInflationRate: 2.5,
      annuityFactor: 200
    }, 8.0);
    expect(res.totalRealDeposited).toBeGreaterThan(300000);
    expect(res.totalFeeDragReal).toBeGreaterThan(0);
    expect(res.finalRealBalance).toBeGreaterThan(res.totalRealDeposited);
  });
});

describe('Calendar Month Utilities', () => {
  it('computes exact calendar months between MM/YYYY strings including gaps', () => {
    expect(getMonthsBetween('01/2025', '01/2026')).toBe(12);
    expect(getMonthsBetween('08/2026', '08/2026')).toBe(0);
    expect(getMonthsBetween('11/2025', '02/2026')).toBe(3);
  });
});

describe('Pension Constants and Configurations', () => {
  it('verifies all pension tracks are defined with realistic base returns', () => {
    expect(PENSION_TRACKS.length).toBeGreaterThanOrEqual(7);
    PENSION_TRACKS.forEach(track => {
      expect(track.id).toBeDefined();
      expect(track.name).toBeDefined();
      expect(track.base10).toBeGreaterThan(0);
      expect(track.base20).toBeGreaterThan(0);
      expect(track.base30).toBeGreaterThan(0);
    });
  });
});

describe('Text Parser Utility (Markdown / Bold)', () => {
  it('parses markdown bold indicators (**text**) into strong elements', () => {
    const parsed = parseBold('סך ההון הוא **1,200,000 ₪** בלבד.');
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed.length).toBe(3);
    expect(parsed[1].type).toBe('strong');
    expect(parsed[1].props.children).toBe('1,200,000 ₪');
  });

  it('handles strings without bold markers without error', () => {
    const parsed = parseBold('טקסט פשוט ללא בולד');
    expect(parsed).toEqual(['טקסט פשוט ללא בולד']);
  });
});
