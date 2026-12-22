import React, { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import GoalsCard, { computeGoalProgress } from '../components/dashboard/GoalsCard';
import MonthlyPrintReport from '../components/data/MonthlyPrintReport';
import DataExport from '../components/data/DataExport';
import { ToastProvider } from '../context/ToastContext';
import { PrivacyContext } from '../context/PrivacyContext';

vi.mock('xlsx', () => ({
  utils: {
    book_new: vi.fn(() => ({})),
    json_to_sheet: vi.fn(() => ({})),
    aoa_to_sheet: vi.fn(() => ({})),
    book_append_sheet: vi.fn()
  },
  writeFile: vi.fn(),
  read: vi.fn()
}));

describe('Phase B: computeGoalProgress pure calculation', () => {
  const fixedNow = new Date(2026, 0, 15); // Jan 2026

  it('calculates progress percentage, remaining amount, and Hebrew ETA date from positive growth', () => {
    const goal = {
      id: 'g1',
      title: 'הון עצמי לדירה',
      targetAmount: 400000,
      source: 'liquid'
    };
    const metrics = { netWorth: 600000, liquid: 280000, short: 50000, nonLiquid: 320000 };
    const growth = { avgMonthlyTotalGrowth: 15000, avgMonthlyLiquidGrowth: 10000 };

    const res = computeGoalProgress(goal, metrics, growth, fixedNow);

    expect(res.currentAmount).toBe(280000);
    expect(res.remainingAmount).toBe(120000);
    expect(res.progressPct).toBeCloseTo(70, 5);
    expect(res.isAchieved).toBe(false);
    expect(res.estimatedMonths).toBe(12);
    expect(res.estimatedDateLabel).toBe('ינואר 2027');
    expect(res.estimatedDurationLabel).toBe('בעוד שנה');
  });

  it('marks goal as achieved when current amount meets or exceeds target', () => {
    const goal = { id: 'g2', title: 'קרן חירום', targetAmount: 50000, source: 'short' };
    const metrics = { netWorth: 200000, liquid: 100000, short: 65000, nonLiquid: 100000 };
    const growth = { avgMonthlyTotalGrowth: 5000, avgMonthlyLiquidGrowth: 3000 };

    const res = computeGoalProgress(goal, metrics, growth, fixedNow);

    expect(res.isAchieved).toBe(true);
    expect(res.progressPct).toBe(100);
    expect(res.remainingAmount).toBe(0);
    expect(res.estimatedMonths).toBe(0);
    expect(res.estimatedDateLabel).toBe('היעד הושג!');
  });

  it('returns fallback ETA message when monthly growth rate is non-positive', () => {
    const goal = { id: 'g3', title: 'המיליון הראשון', targetAmount: 1000000, source: 'netWorth' };
    const metrics = { netWorth: 200000, liquid: 100000, short: 20000, nonLiquid: 100000 };
    const growth = { avgMonthlyTotalGrowth: 0, avgMonthlyLiquidGrowth: -500 };

    const res = computeGoalProgress(goal, metrics, growth, fixedNow);

    expect(res.isAchieved).toBe(false);
    expect(res.estimatedMonths).toBeNull();
    expect(res.estimatedDateLabel).toContain('נדרש קצב צמיחה חיובי');
  });

  it('supports custom manual current amount source', () => {
    const goal = { id: 'g4', title: 'טיול ליפן', targetAmount: 40000, source: 'custom', customCurrent: 10000 };
    const res = computeGoalProgress(goal, {}, { avgMonthlyTotalGrowth: 5000 }, fixedNow);

    expect(res.currentAmount).toBe(10000);
    expect(res.remainingAmount).toBe(30000);
    expect(res.progressPct).toBeCloseTo(25, 5);
    expect(res.estimatedMonths).toBe(6);
    expect(res.estimatedDateLabel).toBe('יולי 2026');
  });
});

describe('Phase B: GoalsCard interactive CRUD & Undo', () => {
  function GoalsHarness({ initialGoals = [], isPrivacyMode = false }) {
    const [goals, setGoals] = useState(initialGoals);
    return (
      <PrivacyContext.Provider value={{ isPrivacyMode, setIsPrivacyMode: () => {} }}>
        <ToastProvider>
          <GoalsCard
            goals={goals}
            onUpdateGoals={setGoals}
            metrics={{ netWorth: 500000, liquid: 200000, short: 50000, nonLiquid: 300000 }}
            growthRates={{ avgMonthlyTotalGrowth: 10000, avgMonthlyLiquidGrowth: 5000 }}
            isPrivacyMode={isPrivacyMode}
            currency="ILS"
          />
        </ToastProvider>
      </PrivacyContext.Provider>
    );
  }

  it('renders empty state presets and lets the user create a goal from a preset', () => {
    render(<GoalsHarness />);

    expect(screen.getByText('עדיין לא הוגדרו יעדים פיננסיים')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /המיליון הראשון/i }));

    expect(screen.getByLabelText('שם היעד')).toHaveValue('המיליון הראשון');
    fireEvent.click(screen.getByRole('button', { name: 'שמור יעד' }));

    expect(screen.getByText('המיליון הראשון')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: /התקדמות ליעד המיליון הראשון/i })).toHaveAttribute('aria-valuenow', '50');
  });

  it('supports editing a goal and restoring a deleted goal via Undo toast', () => {
    render(
      <GoalsHarness
        initialGoals={[
          { id: 'g1', title: 'חופשה באיטליה', icon: '✈️', targetAmount: 25000, source: 'short' }
        ]}
      />
    );

    expect(screen.getByText('חופשה באיטליה')).toBeInTheDocument();
    expect(screen.getByText('1/1 הושגו')).toBeInTheDocument();

    // Edit goal title
    fireEvent.click(screen.getByRole('button', { name: 'ערוך יעד חופשה באיטליה' }));
    fireEvent.change(screen.getByLabelText('שם היעד'), { target: { value: 'חופשה ביפן' } });
    fireEvent.click(screen.getByRole('button', { name: 'שמור שינויים' }));
    expect(screen.getByText('חופשה ביפן')).toBeInTheDocument();

    // Delete goal and click Undo
    fireEvent.click(screen.getByRole('button', { name: 'מחק יעד חופשה ביפן' }));
    expect(screen.queryByRole('heading', { name: 'חופשה ביפן' })).not.toBeInTheDocument();

    const undoBtn = screen.getByRole('button', { name: 'בטל' });
    fireEvent.click(undoBtn);

    expect(screen.getByRole('heading', { name: 'חופשה ביפן' })).toBeInTheDocument();
  });

  it('masks percentages and amounts when Privacy Mode is enabled', () => {
    render(
      <GoalsHarness
        isPrivacyMode={true}
        initialGoals={[
          { id: 'g1', title: 'הון עצמי', icon: '🏠', targetAmount: 400000, source: 'liquid' }
        ]}
      />
    );

    expect(screen.getByText('••%')).toBeInTheDocument();
    expect(screen.queryByText('50%')).not.toBeInTheDocument();
  });
});

describe('Phase B: MonthlyPrintReport & DataExport print trigger', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders KPIs, budget summary, goals progress, and accounts in MonthlyPrintReport', () => {
    render(
      <MonthlyPrintReport
        roomName="הבית שלנו"
        selectedMonth="09/2026"
        roomStats={{
          netWorth: 450000,
          liquid: 180000,
          nonLiquid: 270000,
          liabilities: 0,
          avgMonthlyTotalGrowth: 9000,
          avgMonthlyLiquidGrowth: 4500,
          emergencyMonths: 6.5,
          shortTermAssets: 65000
        }}
        budgetTotals={{
          totalIncome: 25000,
          totalFixed: 10000,
          totalVar: 5000,
          totalSavings: 8000,
          fixedPct: 40,
          varPct: 20,
          savingsPct: 32
        }}
        accounts={[
          { id: 'a1', name: 'עו״ש לאומי', category: 'short', currency: 'ILS', ownerId: 'u1', balances: { '09/2026': 65000 } }
        ]}
        users={[{ uid: 'u1', displayName: 'גיא' }]}
        goals={[
          { id: 'g1', title: 'דירה ראשונה', icon: '🏠', targetAmount: 360000, source: 'liquid' }
        ]}
        roomCurrency="ILS"
        isPrivacyMode={false}
      />
    );

    expect(screen.getByText('דוח מצב פיננסי חודשי')).toBeInTheDocument();
    expect(screen.getAllByText(/הבית שלנו/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('1. תמונת מצב מאקרו')).toBeInTheDocument();
    expect(screen.getByText('2. סיכום תקציב חודשי')).toBeInTheDocument();
    expect(screen.getByText('3. מעקב יעדים פיננסיים')).toBeInTheDocument();
    expect(screen.getByText(/דירה ראשונה/)).toBeInTheDocument();
    expect(screen.getByText('עו״ש לאומי')).toBeInTheDocument();
  });

  it('triggers window.print() when clicking the PDF print button in DataExport', () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(
      <DataExport
        accounts={[]}
        budget={{ incomes: [], fixedExpenses: [], variableExpenses: [], savings: [] }}
        monthsList={['09/2026']}
        users={[{ uid: 'u1', displayName: 'גיא' }]}
        roomName="חדר בדיקה"
        selectedMonth="09/2026"
        roomStats={{ netWorth: 100000, liquid: 50000, nonLiquid: 50000, liabilities: 0 }}
        budgetTotals={{ totalIncome: 20000, totalFixed: 8000, totalVar: 4000, totalSavings: 5000, savingsPct: 25 }}
      />
    );

    const printBtn = screen.getByRole('button', { name: /הדפס \/ שמור דוח חודשי כ-PDF/i });
    fireEvent.click(printBtn);

    expect(printSpy).toHaveBeenCalledTimes(1);
    printSpy.mockRestore();
  });
});
