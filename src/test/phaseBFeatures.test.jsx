import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import MonthlyPrintReport, {
  buildStandaloneReportHtml,
  buildPlainTextSummary
} from '../components/data/MonthlyPrintReport';
import DataExport from '../components/data/DataExport';
import { ToastProvider } from '../context/ToastContext';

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

describe('MonthlyPrintReport & Mobile-Friendly Export Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const baseProps = {
    roomName: 'הבית שלנו',
    selectedMonth: '09/2026',
    roomStats: {
      netWorth: 450000,
      liquid: 180000,
      nonLiquid: 270000,
      liabilities: 0,
      avgMonthlyTotalGrowth: 9000,
      avgMonthlyLiquidGrowth: 4500,
      emergencyMonths: 6.5,
      shortTermAssets: 65000
    },
    budgetTotals: {
      totalIncome: 25000,
      totalFixed: 10000,
      totalVar: 5000,
      totalSavings: 8000,
      fixedPct: 40,
      varPct: 20,
      savingsPct: 32
    },
    accounts: [
      { id: 'a1', name: 'עו״ש לאומי', category: 'short', currency: 'ILS', ownerId: 'u1', balances: { '09/2026': 65000 } }
    ],
    users: [{ uid: 'u1', displayName: 'גיא' }],
    roomCurrency: 'ILS',
    isPrivacyMode: false
  };

  it('opens the formatted Monthly Report modal from DataExport and triggers window.print() from its Print button', () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(
      <ToastProvider>
        <DataExport
          accounts={baseProps.accounts}
          budget={{ incomes: [], fixedExpenses: [], variableExpenses: [], savings: [] }}
          monthsList={['09/2026']}
          users={baseProps.users}
          roomName={baseProps.roomName}
          selectedMonth={baseProps.selectedMonth}
          roomStats={baseProps.roomStats}
          budgetTotals={baseProps.budgetTotals}
        />
      </ToastProvider>
    );

    // Modal is closed initially
    expect(screen.queryByRole('dialog', { name: 'דוח פיננסי חודשי' })).not.toBeInTheDocument();

    // Tap the Monthly Report button in DataExport
    fireEvent.click(screen.getByRole('button', { name: /הפק \/ צפה בדוח חודשי/i }));

    // Report modal opens immediately with all sections
    expect(screen.getByRole('dialog', { name: 'דוח פיננסי חודשי' })).toBeInTheDocument();
    expect(screen.getByText('דוח מצב פיננסי חודשי')).toBeInTheDocument();
    expect(screen.getByText('1. תמונת מצב מאקרו')).toBeInTheDocument();
    expect(screen.getByText('2. סיכום תקציב חודשי')).toBeInTheDocument();
    expect(screen.getByText('3. פירוט חשבונות ויתרות (09/2026)')).toBeInTheDocument();
    expect(screen.getByText('עו״ש לאומי')).toBeInTheDocument();

    // Click Print / PDF inside the modal
    fireEvent.click(screen.getByRole('button', { name: /הדפס \/ PDF/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);

    // Close modal
    fireEvent.click(screen.getByRole('button', { name: 'סגור דוח חודשי' }));
    expect(screen.queryByRole('dialog', { name: 'דוח פיננסי חודשי' })).not.toBeInTheDocument();

    printSpy.mockRestore();
  });

  it('copies plain-text Hebrew summary to clipboard when clicking העתק סיכום', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true
    });

    render(
      <ToastProvider>
        <MonthlyPrintReport isOpen={true} onClose={() => {}} {...baseProps} />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: /העתק סיכום/i }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    expect(writeText.mock.calls[0][0]).toContain('דוח מצב פיננסי חודשי — הבית שלנו (09/2026)');
    expect(writeText.mock.calls[0][0]).toContain('הון נקי כולל');
  });

  it('builds XSS-safe standalone RTL HTML report and plain text summary', () => {
    const html = buildStandaloneReportHtml({
      ...baseProps,
      roomName: '<script>alert(1)</script>משפחה',
      autoPrint: true
    });

    expect(html).toContain('dir="rtl"');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;משפחה');
    expect(html).toContain('עו״ש לאומי');
    expect(html).toContain('window.print()');

    const text = buildPlainTextSummary(baseProps);
    expect(text).toContain('חיסכון והשקעה');
    expect(text).toContain('32.0%');
  });
});
