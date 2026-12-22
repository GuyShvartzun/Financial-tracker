import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PrivacyContext } from '../context/PrivacyContext';
import { getMonthlyNormalizedAmount, BUDGET_FREQUENCIES } from '../hooks/useFinancialStats';
import BudgetTab from '../components/budget/BudgetTab';
import AIAdvisorTab, {
  extractActionItemsFromReport,
  buildFinancialSnapshotContext
} from '../components/ai/AIAdvisorTab';
import FinancialTaskList, { computeNextRecurringDate } from '../components/tasks/FinancialTaskList';
import DataEntryModule from '../components/data/DataEntryModule';
import ComprehensiveMortgageAndLoanCalculator from '../components/calculators/ComprehensiveMortgageAndLoanCalculator';
import DemographicBox, { estimateWealthPercentile } from '../components/dashboard/DemographicBox';
import { CBS_AGE_DATA, CBS_AGE_DATA_ALL_ISRAEL } from '../constants/cbsData';
import { FormattedText } from '../utils/textParser';
import * as geminiModule from '../utils/gemini';

function renderWithPrivacy(ui, isPrivacyMode = false) {
  return render(
    <PrivacyContext.Provider value={{ isPrivacyMode, setIsPrivacyMode: () => {} }}>
      {ui}
    </PrivacyContext.Provider>
  );
}

describe('Stage 4: Budget Frequencies & Planned vs Actual Comparison', () => {
  it('normalizes monthly, bimonthly, quarterly, annual, and legacy budget items accurately', () => {
    expect(BUDGET_FREQUENCIES.map(f => f.id)).toEqual(['monthly', 'bimonthly', 'quarterly', 'annual']);
    expect(getMonthlyNormalizedAmount({ amount: 1200 })).toBe(1200);
    expect(getMonthlyNormalizedAmount({ amount: 1200, frequency: 'monthly' })).toBe(1200);
    expect(getMonthlyNormalizedAmount({ amount: 1200, frequency: 'bimonthly' })).toBe(600);
    expect(getMonthlyNormalizedAmount({ amount: 1200, frequency: 'quarterly' })).toBe(400);
    expect(getMonthlyNormalizedAmount({ amount: 1200, frequency: 'annual' })).toBe(100);
    expect(getMonthlyNormalizedAmount({ amount: -500, frequency: 'annual' })).toBe(0);
  });

  it('renders Planned vs Actual Monthly Savings comparison card when >= 2 months exist', () => {
    const budget = {
      income: [{ id: 'i1', name: 'משכורת', amount: 20000, currency: 'ILS' }],
      fixedExpenses: [{ id: 'f1', name: 'ביטוח רכב', amount: 4800, currency: 'ILS', frequency: 'annual' }],
      variableExpenses: [{ id: 'v1', name: 'מזון', amount: 3000, currency: 'ILS' }],
      savings: [{ id: 's1', name: 'השקעה', amount: 4000, currency: 'ILS' }]
    };
    const budgetTotals = {
      totalIncome: 20000,
      totalFixed: 400,
      totalVar: 3000,
      totalSavings: 4000,
      fixedPct: 2,
      varPct: 15,
      savingsPct: 20
    };
    const roomStats = {
      avgMonthlyLiquidGrowth: 4500,
      avgMonthlyTotalGrowth: 5500
    };

    renderWithPrivacy(
      <BudgetTab
        budget={budget}
        onUpdateBudget={vi.fn()}
        budgetTotals={budgetTotals}
        roomStats={roomStats}
        monthsList={['07/2026', '08/2026']}
        roomCurrency="ILS"
      />
    );

    expect(screen.getByText(/חיסכון מתוכנן בתקציב מול צמיחה בפועל/i)).toBeInTheDocument();
    expect(screen.getByText('חיסכון מתוכנן בתקציב')).toBeInTheDocument();
    expect(screen.getByText('צמיחה חודשית נזילה בפועל')).toBeInTheDocument();
  });
});

describe('Stage 4: AI Advisor (Anonymize, Multi-Turn Chat & 1-Click Action Tasks)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    localStorage.setItem('gemini_api_key', 'test-api-key-123');
  });

  it('automatically displays the step-by-step API key guide when no Gemini key is saved', () => {
    localStorage.clear();
    renderWithPrivacy(
      <AIAdvisorTab
        roomStats={{ netWorth: 100000, liquid: 50000, nonLiquid: 50000, liabilities: 0, emergencyMonths: 5 }}
        budgetTotals={{ totalIncome: 15000, totalFixed: 6000, totalVar: 4000, totalSavings: 5000, fixedPct: 40, varPct: 26.7, savingsPct: 33.3 }}
        accounts={[]}
        selectedMonth="08/2026"
        monthsList={['08/2026']}
        users={[{ uid: 'u1', displayName: 'גיא' }]}
        isSingleMember={true}
        tasks={[]}
        onUpdateTasks={vi.fn()}
      />
    );

    expect(screen.getByText(/איך מוצאים או יוצרים מפתח API/i)).toBeInTheDocument();
    expect(screen.getByText(/Create API key/i)).toBeInTheDocument();
    expect(screen.getByText(/gemini-4-neon/i)).toBeInTheDocument();
    expect(screen.getByText(/אינו צריך להיות מקושר לאפליקציה/i)).toBeInTheDocument();
    expect(screen.queryByText(/AIza/i)).not.toBeInTheDocument();
  });

  it('extracts clean action items from markdown audit reports', () => {
    const md = `
## סיכום מצב
מצב טוב מאוד.

## צעדים אופרטיביים מומלצים
1. **הגדלת קרן חירום** בעוד 10,000₪ תוך 3 חודשים.
2. הורדת דמי ניהול בפנסיה מתחת ל-0.2%.
- בדיקת ביטוחי בריאות כפולים.

## סיכום
בהצלחה!
    `;
    const items = extractActionItemsFromReport(md);
    expect(items).toHaveLength(3);
    expect(items[0]).toContain('הגדלת קרן חירום');
    expect(items[1]).toContain('הורדת דמי ניהול בפנסיה');
    expect(items[2]).toContain('בדיקת ביטוחי בריאות כפולים');
  });

  it('masks member names, account names, and budget items when anonymize=true', () => {
    const params = {
      roomStats: { netWorth: 250000, liquid: 100000, nonLiquid: 150000, liabilities: 0, emergencyMonths: 8 },
      budgetTotals: { totalIncome: 25000, totalFixed: 8000, totalVar: 5000, totalSavings: 7000, fixedPct: 32, varPct: 20, savingsPct: 28 },
      budget: {
        fixedExpenses: [{ id: 'f1', name: 'משכנתה מזרחי סודי', amount: 6000, currency: 'ILS' }],
        variableExpenses: [{ id: 'v1', name: 'מסעדות יוקרה', amount: 2000, currency: 'ILS' }],
        savings: [{ id: 's1', name: 'מדד S&P500', amount: 5000, currency: 'ILS' }]
      },
      accounts: [
        { id: 'a1', name: 'בנק לאומי סניף 999', category: 'short', ownerId: 'u1', balances: { '07/2026': 90000, '08/2026': 100000 } }
      ],
      selectedMonth: '08/2026',
      monthsList: ['07/2026', '08/2026'],
      users: [{ uid: 'u1', displayName: 'גיא שוורצון' }],
      isSingleMember: true,
      roomCurrency: 'ILS'
    };

    const fullCtx = buildFinancialSnapshotContext({ ...params, anonymize: false });
    expect(fullCtx).toContain('גיא שוורצון');
    expect(fullCtx).toContain('בנק לאומי סניף 999');
    expect(fullCtx).toContain('משכנתה מזרחי סודי');
    expect(fullCtx).toContain('מגמת הון בחודשים האחרונים');

    const anonCtx = buildFinancialSnapshotContext({ ...params, anonymize: true });
    expect(anonCtx).not.toContain('גיא שוורצון');
    expect(anonCtx).not.toContain('בנק לאומי סניף 999');
    expect(anonCtx).not.toContain('משכנתה מזרחי סודי');
    expect(anonCtx).toContain('משתמש 1');
    expect(anonCtx).toContain('חשבון נזיל מיידי / טווח קצר #1');
  });

  it('supports 1-click adding extracted AI report actions to tasks and stateful multi-turn chat', async () => {
    const mockCall = vi.spyOn(geminiModule, 'callGeminiAPI')
      .mockResolvedValueOnce('## צעדים אופרטיביים מומלצים\n1. העברת עודף עו"ש לקרן כספית\n2. השוואת דמי ניהול בקרן ההשתלמות')
      .mockResolvedValueOnce('תשובה ראשונה מהיועץ');

    const onUpdateTasks = vi.fn();

    renderWithPrivacy(
      <AIAdvisorTab
        roomStats={{ netWorth: 100000, liquid: 50000, nonLiquid: 50000, liabilities: 0, emergencyMonths: 5 }}
        budgetTotals={{ totalIncome: 15000, totalFixed: 6000, totalVar: 4000, totalSavings: 5000, fixedPct: 40, varPct: 26.7, savingsPct: 33.3 }}
        accounts={[]}
        selectedMonth="08/2026"
        monthsList={['08/2026']}
        users={[{ uid: 'u1', displayName: 'גיא' }]}
        isSingleMember={true}
        tasks={[]}
        onUpdateTasks={onUpdateTasks}
      />
    );

    // Trigger audit report
    fireEvent.click(screen.getByRole('button', { name: /הפק דוח ייעוץ פיננסי מלא/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/העברת עודף עו"ש לקרן כספית/i).length).toBeGreaterThan(0);
    });

    // Click 1-click "הוסף למשימות" button on first action
    const addButtons = screen.getAllByRole('button', { name: /הוסף למשימות/i });
    fireEvent.click(addButtons[0]);
    expect(onUpdateTasks).toHaveBeenCalledTimes(1);
    const addedList = onUpdateTasks.mock.calls[0][0];
    expect(addedList).toHaveLength(1);
    expect(addedList[0].title).toContain('העברת עודף עו"ש לקרן כספית');

    // Send a chat message and verify `contents` array is sent to Gemini
    const input = screen.getByPlaceholderText(/שאל כל שאלה/i);
    fireEvent.change(input, { target: { value: 'מה לגבי קרן החירום?' } });
    fireEvent.click(screen.getByRole('button', { name: /שלח/i }));

    await waitFor(() => {
      expect(screen.getByText('תשובה ראשונה מהיועץ')).toBeInTheDocument();
    });

    const chatCallArgs = mockCall.mock.calls[1];
    expect(Array.isArray(chatCallArgs[0])).toBe(true);
    expect(chatCallArgs[0].some(m => m.role === 'user' && m.parts[0].text === 'מה לגבי קרן החירום?')).toBe(true);
  });
});

describe('Stage 4: Recurring Tasks & Assignee Filter', () => {
  it('computes next DD/MM/YYYY date for monthly, quarterly, and annual recurrences', () => {
    expect(computeNextRecurringDate('15/08/2026', 'monthly')).toBe('15/09/2026');
    expect(computeNextRecurringDate('15/08/2026', 'quarterly')).toBe('15/11/2026');
    expect(computeNextRecurringDate('15/08/2026', 'annual')).toBe('15/08/2027');
    expect(computeNextRecurringDate('15/08/2026', 'none')).toBe('');
  });

  it('spawns the next recurring task occurrence when completing an incomplete recurring task', () => {
    const onUpdateTasks = vi.fn();
    const initialTasks = [
      {
        id: 't_rec_1',
        title: 'סגירת חודש ובדיקת יתרות',
        description: 'לבדוק את כל הבנקים',
        completed: false,
        priority: 'high',
        assignedTo: 'u1',
        targetDate: '01/09/2026',
        recurrence: 'monthly'
      }
    ];

    renderWithPrivacy(
      <FinancialTaskList
        tasks={initialTasks}
        onUpdateTasks={onUpdateTasks}
        users={[
          { uid: 'u1', displayName: 'גיא' },
          { uid: 'u2', displayName: 'דנה' }
        ]}
        selectedMonth="08/2026"
      />
    );

    expect(screen.getByText('חודשית')).toBeInTheDocument();

    // Complete the recurring task
    const toggleBtn = screen.getByTitle('סמן כבוצעה');
    fireEvent.click(toggleBtn);

    expect(onUpdateTasks).toHaveBeenCalledTimes(1);
    const updatedTasks = onUpdateTasks.mock.calls[0][0];
    expect(updatedTasks).toHaveLength(2);
    const nextOccurrence = updatedTasks.find(t => !t.completed);
    const completedOccurrence = updatedTasks.find(t => t.completed);
    expect(completedOccurrence.id).toBe('t_rec_1');
    expect(nextOccurrence.title).toBe('סגירת חודש ובדיקת יתרות');
    expect(nextOccurrence.targetDate).toBe('01/10/2026');
    expect(nextOccurrence.recurrence).toBe('monthly');
  });
});

describe('Stage 4: Monthly Close Workflow in DataEntryModule', () => {
  it('displays Monthly Close progress bar, MoM delta, 1-click confirm unchanged, and flagAll option on new month', () => {
    const handleToggleFlagAccount = vi.fn();
    const onAddNewMonth = vi.fn();

    const accounts = [
      {
        id: 'a1',
        name: 'עו"ש',
        category: 'short',
        order: 0,
        ownerId: 'u1',
        balances: { '07/2026': 10000, '08/2026': 15000 },
        flaggedMonths: { '08/2026': true }
      },
      {
        id: 'a2',
        name: 'חיסכון',
        category: 'short',
        order: 1,
        ownerId: 'u1',
        balances: { '07/2026': 20000, '08/2026': 20000 }
      }
    ];

    renderWithPrivacy(
      <DataEntryModule
        selectedMonth="08/2026"
        setSelectedMonth={vi.fn()}
        monthsList={['07/2026', '08/2026']}
        onAddNewMonth={onAddNewMonth}
        onDeleteMonth={vi.fn()}
        activeRoomAccounts={accounts}
        users={[{ uid: 'u1', displayName: 'גיא' }]}
        handleAccountNameChange={vi.fn()}
        handleAccountCategoryChange={vi.fn()}
        handleReorderAccount={vi.fn()}
        handleMoveAccountToPosition={vi.fn()}
        handleBalanceChange={vi.fn()}
        handleRemoveAccountFromMonth={vi.fn()}
        handleDeleteAccountCompletely={vi.fn()}
        handleAddAccount={vi.fn()}
        setAccounts={vi.fn()}
        syncAccountToCloud={vi.fn()}
        handleToggleFlagAccount={handleToggleFlagAccount}
      />
    );

    // Progress bar displays 50% (1/2 completed)
    expect(screen.getByText('התקדמות סגירת חודש')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();

    // Previous month MoM delta (+5,000) shown on a1
    expect(screen.getAllByText(/\+.*5,000/).length).toBeGreaterThan(0);

    // 1-click "✓ אשר ללא שינוי" clears the flag
    const confirmBtns = screen.getAllByRole('button', { name: /אשר ללא שינוי/i });
    fireEvent.click(confirmBtns[0]);
    expect(handleToggleFlagAccount).toHaveBeenCalledWith('a1', '08/2026');

    // Open Add Month modal & submit with default flagAll: true
    fireEvent.click(screen.getByRole('button', { name: /\+ פתח חודש חדש במערכת/i }));
    fireEvent.click(screen.getByRole('button', { name: /אישור ופתיחת חודש/i }));
    expect(onAddNewMonth).toHaveBeenCalledWith('09/2026', { flagAll: true });
  });
});

describe('Stage 4: Mortgage Combined Cashflow SVG, Rate Shock & Peak PTI Warning', () => {
  it('renders combined cashflow SVG, positive +1%/+2% interest shock deltas, and peak PTI > 40% warning', () => {
    const mortgageData = {
      propertyValue: '1500000',
      monthlyIncome: '12000',
      expectedInflation: '3',
      constructionInflation: '2',
      tracks: [
        {
          id: 't1',
          name: 'קל"צ',
          amount: '900000',
          months: '240',
          years: '20',
          trackType: 'unlinked',
          interest: '4.5',
          scheduleType: 'spitzer',
          graceMonths: ''
        }
      ]
    };

    const { container } = renderWithPrivacy(
      <ComprehensiveMortgageAndLoanCalculator
        data={mortgageData}
        onUpdate={vi.fn()}
      />
    );

    // Combined cashflow chart renders
    expect(screen.getByText(/תזרים החזר חודשי משולב לאורך חיי ההלוואות/i)).toBeInTheDocument();
    expect(container.querySelector('svg path')).toBeTruthy();

    // Peak PTI > 40% warning banner renders (monthly payment ~5,694 / 12,000 = 47.4%)
    expect(screen.getByText(/אזהרת יחס החזר בשיא/i)).toBeInTheDocument();

    // +1% and +2% shock cards render with strictly positive deltas (not +₪0)
    expect(screen.getByText(/תרחיש \+1% ריבית/i)).toBeInTheDocument();
    expect(screen.getByText(/תרחיש \+2% ריבית/i)).toBeInTheDocument();
    expect(screen.queryByText(/\+0 ₪ \/ חודש/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\+₪0 \/ חודש/)).not.toBeInTheDocument();
  });
});

describe('Stage 4: Text Parser Multi-Currency Privacy & Numbered Lists', () => {
  it('blurs USD/EUR amounts and renders numbered markdown lists cleanly', () => {
    const { container } = render(
      <FormattedText text={'1. חיסכון של $500 לחודש\n2) יעד של €1,200 לשנה'} />
    );

    expect(screen.getByText('1.')).toBeInTheDocument();
    expect(screen.getByText('2.')).toBeInTheDocument();

    const blurred = Array.from(container.querySelectorAll('.privacy-blur')).map(el => el.textContent);
    expect(blurred).toContain('$500');
    expect(blurred).toContain('€1,200');
  });
});

describe('2026 CBS / BOI / UBS Benchmarks & Log-Normal Percentiles', () => {
  it('maintains strict arithmetic consistency (liquid + nonLiquid = total, median < avg) across all brackets', () => {
    for (const dataset of [CBS_AGE_DATA, CBS_AGE_DATA_ALL_ISRAEL]) {
      for (const householdType of ['couple', 'single']) {
        for (const bracket of Object.values(dataset[householdType])) {
          expect(bracket.avgLiquid + bracket.avgNonLiquid).toBe(bracket.avgTotal);
          expect(bracket.medianLiquid + bracket.medianNonLiquid).toBe(bracket.medianTotal);
          expect(bracket.medianTotal).toBeLessThan(bracket.avgTotal);
          expect(bracket.medianLiquid).toBeLessThan(bracket.avgLiquid);
          expect(bracket.medianNonLiquid).toBeLessThan(bracket.avgNonLiquid);
        }
      }
    }
  });

  it('anchors log-normal wealth percentile at exact 50% for median and ~70-75% for mean', () => {
    expect(estimateWealthPercentile(235000, 235000, 455000)).toBe(50);
    const meanPct = estimateWealthPercentile(455000, 235000, 455000);
    expect(meanPct).toBeGreaterThanOrEqual(68);
    expect(meanPct).toBeLessThanOrEqual(76);
    expect(estimateWealthPercentile(0, 235000, 455000)).toBe(1);
    expect(estimateWealthPercentile(50000000, 235000, 455000)).toBe(99);
  });

  it('allows toggling between non-Haredi working reference group and All-Israel reference group', () => {
    renderWithPrivacy(
      <DemographicBox
        netWorth={235000}
        liquid={72000}
        nonLiquid={163000}
        isCouple={false}
        label="השוואה דמוגרפית"
      />
    );

    // Default working group 20-29 single avgTotal = 115,000
    expect(screen.getByText(/115,000/)).toBeInTheDocument();

    // Switch to All-Israel group -> 20-29 single avgTotal = 88,000
    fireEvent.click(screen.getByRole('button', { name: 'כלל ישראל' }));
    expect(screen.getByText(/88,000/)).toBeInTheDocument();
  });
});

