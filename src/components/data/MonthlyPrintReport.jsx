import React, { useMemo } from 'react';
import { fmtCurrency, normalizeCurrencyCode } from '../../utils/formatters';
import {
  sortAccountsByDataEntryOrder,
  convertCurrency,
  DEFAULT_EXCHANGE_RATES
} from '../../utils/calculations';
import { computeGoalProgress } from '../dashboard/GoalsCard';

const CATEGORY_LABELS = {
  short: 'טווח קצר',
  medium: 'טווח בינוני',
  long: 'טווח ארוך',
  liability: 'התחייבות'
};

export default function MonthlyPrintReport({
  roomName = 'החדר הפיננסי',
  selectedMonth = '',
  roomStats = {},
  budgetTotals = {},
  accounts = [],
  users = [],
  goals = [],
  roomCurrency = 'ILS',
  rates = DEFAULT_EXCHANGE_RATES,
  isPrivacyMode = false
}) {
  const sortedAccounts = useMemo(
    () => sortAccountsByDataEntryOrder(accounts || []),
    [accounts]
  );

  const generatedDate = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('he-IL', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
      }).format(new Date());
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  }, []);

  const goalMetrics = useMemo(
    () => ({
      netWorth: roomStats?.netWorth || 0,
      liquid: roomStats?.liquid || 0,
      short: roomStats?.shortTermAssets || 0,
      nonLiquid: roomStats?.nonLiquid || 0
    }),
    [roomStats]
  );

  const goalGrowth = useMemo(
    () => ({
      avgMonthlyTotalGrowth: roomStats?.avgMonthlyTotalGrowth || 0,
      avgMonthlyLiquidGrowth: roomStats?.avgMonthlyLiquidGrowth || 0
    }),
    [roomStats]
  );

  const totalIncome = budgetTotals?.totalIncome || 0;
  const totalFixed = budgetTotals?.totalFixed || 0;
  const totalVar = budgetTotals?.totalVar || 0;
  const totalSavings = budgetTotals?.totalSavings || 0;
  const totalExpenses = totalFixed + totalVar;
  const freeCashflow = totalIncome - totalExpenses - totalSavings;
  const savingsPct = budgetTotals?.savingsPct || 0;
  const showOwnerColumn = (users || []).length > 1;

  const getOwnerName = (ownerId) => {
    const member = (users || []).find((u) => (u.uid || u.id) === ownerId);
    return member?.displayName || member?.name || '—';
  };

  return (
    <article
      aria-label="דוח פיננסי חודשי להדפסה"
      dir="rtl"
      className="print-only print-report-root text-right font-sans"
    >
      {/* Report Header */}
      <header className="print-section flex items-center justify-between border-b-2 border-[#2E7D32] pb-3 mb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#E8F5E9] border border-[#C8E6C9] text-[#2E7D32] font-black text-xl flex items-center justify-center">
            ₪
          </div>
          <div>
            <h1 className="text-xl font-black text-[#1C1917]">דוח מצב פיננסי חודשי</h1>
            <p className="text-xs text-[#57534E]">
              {roomName || 'החדר הפיננסי'} • חודש דיווח: <strong>{selectedMonth || 'נוכחי'}</strong>
            </p>
          </div>
        </div>
        <div className="text-left text-xs text-[#57534E]">
          <div>תאריך הפקה: <strong>{generatedDate}</strong></div>
          <div>מטבע תצוגה: <strong>{roomCurrency}</strong></div>
        </div>
      </header>

      {isPrivacyMode && (
        <div className="print-section mb-4 p-2.5 rounded-lg border border-[#F59E0B] bg-[#FFFBEB] text-xs font-bold text-[#92400E]">
          מצב פרטיות פעיל — הסכומים בדוח זה מוסתרים. להפקת דוח עם סכומים מלאים יש לכבות את מצב הפרטיות לפני ההדפסה.
        </div>
      )}

      {/* Section 1: Macro KPIs */}
      <section className="print-section mb-5">
        <h2 className="text-sm font-black text-[#1C1917] mb-2.5 border-r-4 border-[#2E7D32] pr-2">
          1. תמונת מצב מאקרו
        </h2>
        <div className="grid grid-cols-4 gap-2.5 mb-2.5">
          <div className="p-3 rounded-xl border border-[#D6D3D1] bg-[#FAFAF9]">
            <div className="text-[11px] font-bold text-[#57534E]">הון נקי כולל</div>
            <div className="text-base font-black text-[#2E7D32] mt-0.5">
              {fmtCurrency(roomStats?.netWorth || 0, roomCurrency, isPrivacyMode)}
            </div>
          </div>
          <div className="p-3 rounded-xl border border-[#D6D3D1] bg-[#FAFAF9]">
            <div className="text-[11px] font-bold text-[#57534E]">נכסים נזילים</div>
            <div className="text-base font-black text-[#1565C0] mt-0.5">
              {fmtCurrency(roomStats?.liquid || 0, roomCurrency, isPrivacyMode)}
            </div>
          </div>
          <div className="p-3 rounded-xl border border-[#D6D3D1] bg-[#FAFAF9]">
            <div className="text-[11px] font-bold text-[#57534E]">נכסים לא-נזילים</div>
            <div className="text-base font-black text-[#6A1B9A] mt-0.5">
              {fmtCurrency(roomStats?.nonLiquid || 0, roomCurrency, isPrivacyMode)}
            </div>
          </div>
          <div className="p-3 rounded-xl border border-[#D6D3D1] bg-[#FAFAF9]">
            <div className="text-[11px] font-bold text-[#57534E]">התחייבויות</div>
            <div className="text-base font-black text-[#C62828] mt-0.5">
              {fmtCurrency(roomStats?.liabilities || 0, roomCurrency, isPrivacyMode)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 text-xs">
          <div className="p-2.5 rounded-lg border border-[#E7E5E4] flex items-center justify-between">
            <span className="text-[#57534E]">צמיחה חודשית ממוצעת:</span>
            <strong className="text-[#1C1917]">
              {fmtCurrency(roomStats?.avgMonthlyTotalGrowth || 0, roomCurrency, isPrivacyMode)}
            </strong>
          </div>
          <div className="p-2.5 rounded-lg border border-[#E7E5E4] flex items-center justify-between">
            <span className="text-[#57534E]">קרן חירום:</span>
            <strong className="text-[#1C1917]">
              {isPrivacyMode ? '••' : `${(roomStats?.emergencyMonths || 0).toFixed(1)} חודשים`}
            </strong>
          </div>
          <div className="p-2.5 rounded-lg border border-[#E7E5E4] flex items-center justify-between">
            <span className="text-[#57534E]">שיעור חיסכון חודשי:</span>
            <strong className="text-[#2E7D32]">
              {isPrivacyMode ? '••%' : `${savingsPct.toFixed(1)}%`}
            </strong>
          </div>
        </div>
      </section>

      {/* Section 2: Monthly Budget Summary */}
      <section className="print-section mb-5">
        <h2 className="text-sm font-black text-[#1C1917] mb-2.5 border-r-4 border-[#2E7D32] pr-2">
          2. סיכום תקציב חודשי
        </h2>
        <table className="w-full text-xs border-collapse border border-[#D6D3D1]">
          <thead>
            <tr className="bg-[#F5F5F4] text-[#44403C]">
              <th className="p-2 text-right border border-[#D6D3D1]">סעיף</th>
              <th className="p-2 text-left border border-[#D6D3D1]">סכום חודשי</th>
              <th className="p-2 text-left border border-[#D6D3D1]">אחוז מהכנסה</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="p-2 font-bold border border-[#D6D3D1]">הכנסות נטו</td>
              <td className="p-2 text-left font-black text-[#2E7D32] border border-[#D6D3D1]">
                {fmtCurrency(totalIncome, roomCurrency, isPrivacyMode)}
              </td>
              <td className="p-2 text-left border border-[#D6D3D1]">100%</td>
            </tr>
            <tr>
              <td className="p-2 border border-[#D6D3D1]">הוצאות קבועות</td>
              <td className="p-2 text-left font-bold border border-[#D6D3D1]">
                {fmtCurrency(totalFixed, roomCurrency, isPrivacyMode)}
              </td>
              <td className="p-2 text-left border border-[#D6D3D1]">
                {isPrivacyMode ? '••%' : `${(budgetTotals?.fixedPct || 0).toFixed(1)}%`}
              </td>
            </tr>
            <tr>
              <td className="p-2 border border-[#D6D3D1]">הוצאות משתנות</td>
              <td className="p-2 text-left font-bold border border-[#D6D3D1]">
                {fmtCurrency(totalVar, roomCurrency, isPrivacyMode)}
              </td>
              <td className="p-2 text-left border border-[#D6D3D1]">
                {isPrivacyMode ? '••%' : `${(budgetTotals?.varPct || 0).toFixed(1)}%`}
              </td>
            </tr>
            <tr>
              <td className="p-2 font-bold border border-[#D6D3D1]">חיסכון והשקעה מתוכננים</td>
              <td className="p-2 text-left font-bold text-[#1565C0] border border-[#D6D3D1]">
                {fmtCurrency(totalSavings, roomCurrency, isPrivacyMode)}
              </td>
              <td className="p-2 text-left border border-[#D6D3D1]">
                {isPrivacyMode ? '••%' : `${savingsPct.toFixed(1)}%`}
              </td>
            </tr>
            <tr className="bg-[#FAFAF9]">
              <td className="p-2 font-black border border-[#D6D3D1]">יתרה חודשית פנויה</td>
              <td className={`p-2 text-left font-black border border-[#D6D3D1] ${freeCashflow >= 0 ? 'text-[#2E7D32]' : 'text-[#C62828]'}`}>
                {fmtCurrency(freeCashflow, roomCurrency, isPrivacyMode)}
              </td>
              <td className="p-2 text-left border border-[#D6D3D1]">
                {isPrivacyMode || totalIncome <= 0 ? '—' : `${((freeCashflow / totalIncome) * 100).toFixed(1)}%`}
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      {/* Section 3: Financial Goals */}
      {goals && goals.length > 0 && (
        <section className="print-section mb-5">
          <h2 className="text-sm font-black text-[#1C1917] mb-2.5 border-r-4 border-[#2E7D32] pr-2">
            3. מעקב יעדים פיננסיים
          </h2>
          <table className="w-full text-xs border-collapse border border-[#D6D3D1]">
            <thead>
              <tr className="bg-[#F5F5F4] text-[#44403C]">
                <th className="p-2 text-right border border-[#D6D3D1]">יעד</th>
                <th className="p-2 text-left border border-[#D6D3D1]">נוכחי</th>
                <th className="p-2 text-left border border-[#D6D3D1]">סכום יעד</th>
                <th className="p-2 text-center border border-[#D6D3D1]">התקדמות</th>
                <th className="p-2 text-right border border-[#D6D3D1]">צפי הגעה</th>
              </tr>
            </thead>
            <tbody>
              {goals.map((g) => {
                const p = computeGoalProgress(g, goalMetrics, goalGrowth);
                return (
                  <tr key={g.id}>
                    <td className="p-2 font-bold border border-[#D6D3D1]">
                      {g.icon || '🎯'} {g.title}
                    </td>
                    <td className="p-2 text-left border border-[#D6D3D1]">
                      {fmtCurrency(p.currentAmount, roomCurrency, isPrivacyMode)}
                    </td>
                    <td className="p-2 text-left font-bold border border-[#D6D3D1]">
                      {fmtCurrency(p.targetAmount, roomCurrency, isPrivacyMode)}
                    </td>
                    <td className="p-2 text-center font-black text-[#2E7D32] border border-[#D6D3D1]">
                      {isPrivacyMode ? '••%' : `${Math.round(p.progressPct)}%`}
                    </td>
                    <td className="p-2 border border-[#D6D3D1]">
                      {isPrivacyMode ? '••••' : p.estimatedDateLabel}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {/* Section 4: Accounts Breakdown */}
      <section className="print-section mb-4">
        <h2 className="text-sm font-black text-[#1C1917] mb-2.5 border-r-4 border-[#2E7D32] pr-2">
          {goals && goals.length > 0 ? '4.' : '3.'} פירוט חשבונות ויתרות ({selectedMonth || 'נוכחי'})
        </h2>
        {sortedAccounts.length === 0 ? (
          <p className="text-xs text-[#57534E]">אין חשבונות רשומים בחדר זה.</p>
        ) : (
          <table className="w-full text-xs border-collapse border border-[#D6D3D1]">
            <thead>
              <tr className="bg-[#F5F5F4] text-[#44403C]">
                <th className="p-2 text-right border border-[#D6D3D1]">שם החשבון</th>
                {showOwnerColumn && (
                  <th className="p-2 text-right border border-[#D6D3D1]">בעלים</th>
                )}
                <th className="p-2 text-right border border-[#D6D3D1]">קטגוריה</th>
                <th className="p-2 text-left border border-[#D6D3D1]">יתרה</th>
              </tr>
            </thead>
            <tbody>
              {sortedAccounts.map((acc) => {
                const rawVal = acc.balances?.[selectedMonth] ?? 0;
                const accCurr = normalizeCurrencyCode(acc.currency);
                const convertedVal = convertCurrency(rawVal, accCurr, roomCurrency, rates);
                const isLiability = acc.category === 'liability';
                return (
                  <tr key={acc.id}>
                    <td className="p-2 font-bold border border-[#D6D3D1]">{acc.name}</td>
                    {showOwnerColumn && (
                      <td className="p-2 border border-[#D6D3D1]">{getOwnerName(acc.ownerId)}</td>
                    )}
                    <td className="p-2 border border-[#D6D3D1]">
                      {CATEGORY_LABELS[acc.category] || acc.category}
                    </td>
                    <td className={`p-2 text-left font-bold border border-[#D6D3D1] ${isLiability ? 'text-[#C62828]' : 'text-[#2E7D32]'}`}>
                      {accCurr !== roomCurrency ? (
                        <span>
                          {fmtCurrency(rawVal, accCurr, isPrivacyMode)} (≈ {fmtCurrency(convertedVal, roomCurrency, isPrivacyMode)})
                        </span>
                      ) : (
                        fmtCurrency(rawVal, roomCurrency, isPrivacyMode)
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <footer className="mt-6 pt-2.5 border-t border-[#D6D3D1] text-[10px] text-[#78716C] flex items-center justify-between">
        <span>הופק באמצעות מעקב פיננסי • דוח אישי לשימוש פרטי</span>
        <span>{roomName} • {selectedMonth}</span>
      </footer>
    </article>
  );
}
