import React from 'react';
import WaterfallChartModule from '../charts/WaterfallChartModule';
import BudgetItemEditor from './BudgetItemEditor';
import WorkHoursCostCalculator from './WorkHoursCostCalculator';
import { fmtCurrency, fmtPct } from '../../utils/formatters';
import { DEFAULT_EXCHANGE_RATES } from '../../utils/calculations';
import { usePrivacy } from '../../context/PrivacyContext';

export default function BudgetTab({
  budget,
  budgetTotals,
  roomStats = null,
  monthsList = [],
  users = [],
  isSingleMember = false,
  onUpdateBudget,
  isPrivacyMode: propPrivacy,
  roomCurrency = 'ILS',
  rates = DEFAULT_EXCHANGE_RATES
}) {
  const { isPrivacyMode: contextPrivacy } = usePrivacy();
  const isPrivacyMode = propPrivacy ?? contextPrivacy;

  const safeBudget = {
    incomes: budget?.incomes || [],
    fixedExpenses: budget?.fixedExpenses || [],
    variableExpenses: budget?.variableExpenses || [],
    savings: budget?.savings || []
  };

  const totalIncome = budgetTotals?.totalIncome || 0;
  const totalFixed = budgetTotals?.totalFixed || 0;
  const totalVar = budgetTotals?.totalVar || 0;
  const totalSavings = budgetTotals?.totalSavings || 0;
  const monthlyBalance = totalIncome - totalFixed - totalVar - totalSavings;
  const isBalanced = Math.abs(monthlyBalance) < 1;

  const hasMultiMonthActuals = Boolean(roomStats) && (monthsList?.length || 0) >= 2;
  const actualAvgLiquid = roomStats?.avgMonthlyLiquidGrowth || 0;
  const actualAvgTotal = roomStats?.avgMonthlyTotalGrowth || 0;
  const savingsDelta = actualAvgLiquid - totalSavings;

  const handleMoveCategory = (sourceKey, itemId, targetKey) => {
    if (sourceKey === targetKey) return;
    const sourceList = safeBudget[sourceKey] || [];
    const itemToMove = sourceList.find(i => i.id === itemId);
    if (!itemToMove) return;

    const newSourceList = sourceList.filter(i => i.id !== itemId);
    const newTargetList = [...(safeBudget[targetKey] || []), itemToMove];

    onUpdateBudget({
      ...safeBudget,
      [sourceKey]: newSourceList,
      [targetKey]: newTargetList
    });
  };

  const handleMoveItemToPosition = (sourceKey, itemId, targetKey, targetIndex) => {
    const sourceList = safeBudget[sourceKey] || [];
    const sourceIdx = sourceList.findIndex(i => i.id === itemId);
    if (sourceIdx === -1) return;
    const itemToMove = sourceList[sourceIdx];

    if (sourceKey === targetKey) {
      const filtered = sourceList.filter(i => i.id !== itemId);
      const adjustedTarget = sourceIdx < targetIndex ? targetIndex - 1 : targetIndex;
      const validIndex = Math.max(0, Math.min(adjustedTarget, filtered.length));
      filtered.splice(validIndex, 0, itemToMove);
      onUpdateBudget({
        ...safeBudget,
        [sourceKey]: filtered
      });
    } else {
      const newSourceList = sourceList.filter(i => i.id !== itemId);
      const targetList = [...(safeBudget[targetKey] || [])];
      const validIndex = Math.max(0, Math.min(targetIndex, targetList.length));
      targetList.splice(validIndex, 0, itemToMove);
      onUpdateBudget({
        ...safeBudget,
        [sourceKey]: newSourceList,
        [targetKey]: targetList
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 font-sans">
        <div className="bg-[#FFFFFF] border border-[#C8E6C9] p-4 sm:p-5 rounded-2xl shadow-xs transition-all duration-200 hover:-translate-y-1 hover:shadow-card">
          <div className="text-xs text-stone-500 font-bold mb-1">סה"כ הכנסות חודשיות</div>
          <div className="text-xl sm:text-2xl font-black text-[#2E7D32] privacy-blur">{fmtCurrency(totalIncome, roomCurrency, isPrivacyMode)}</div>
          <div className="text-[11px] text-stone-500 mt-1">
            <span className="privacy-blur">{isPrivacyMode ? '•••%' : (totalIncome > 0 ? '100%' : '0%')}</span> מסך התקציב
          </div>
        </div>

        <div className="bg-[#FFFFFF] border border-[#FFCDD2] p-4 sm:p-5 rounded-2xl shadow-xs transition-all duration-200 hover:-translate-y-1 hover:shadow-card">
          <div className="text-xs text-stone-500 font-bold mb-1">הוצאות קבועות</div>
          <div className="text-xl sm:text-2xl font-black text-[#C62828] privacy-blur">{fmtCurrency(totalFixed, roomCurrency, isPrivacyMode)}</div>
          <div className="text-[11px] text-[#C62828] mt-1"><span className="privacy-blur font-bold">{fmtPct(budgetTotals?.fixedPct || 0, isPrivacyMode)}</span> מההכנסה</div>
        </div>

        <div className="bg-[#FFFFFF] border border-[#FFE0B2] p-4 sm:p-5 rounded-2xl shadow-xs transition-all duration-200 hover:-translate-y-1 hover:shadow-card">
          <div className="text-xs text-stone-500 font-bold mb-1">הוצאות משתנות</div>
          <div className="text-xl sm:text-2xl font-black text-[#E65100] privacy-blur">{fmtCurrency(totalVar, roomCurrency, isPrivacyMode)}</div>
          <div className="text-[11px] text-[#E65100] mt-1"><span className="privacy-blur font-bold">{fmtPct(budgetTotals?.varPct || 0, isPrivacyMode)}</span> מההכנסה</div>
        </div>

        <div className="bg-[#FFFFFF] border border-[#BBDEFB] p-4 sm:p-5 rounded-2xl shadow-xs transition-all duration-200 hover:-translate-y-1 hover:shadow-card">
          <div className="text-xs text-stone-500 font-bold mb-1">חיסכון והשקעה</div>
          <div className="text-xl sm:text-2xl font-black text-[#1976D2] privacy-blur">{fmtCurrency(totalSavings, roomCurrency, isPrivacyMode)}</div>
          <div className="text-[11px] text-[#1976D2] mt-1"><span className="privacy-blur font-bold">{fmtPct(budgetTotals?.savingsPct || 0, isPrivacyMode)}</span> מההכנסה</div>
        </div>
      </div>

      {/* Monthly Budget Balance Status Banner */}
      {totalIncome > 0 && (
        <div
          className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-bold shadow-xs ${
            isPrivacyMode
              ? 'bg-[#FFFFFF] border-[#E8E2D8] text-stone-700'
              : isBalanced
              ? 'bg-[#E8F5E9] border-[#C8E6C9] text-[#2E7D32]'
              : monthlyBalance > 0
              ? 'bg-[#E3F2FD] border-[#BBDEFB] text-[#1565C0]'
              : 'bg-[#FFEBEE] border-[#FFCDD2] text-[#C62828]'
          }`}
        >
          <span>
            {isPrivacyMode
              ? 'יתרה חודשית פנויה בתקציב:'
              : isBalanced
              ? '✓ התקציב החודשי מאוזן לחלוטין (כל שקל מוקצה)'
              : monthlyBalance > 0
              ? 'עודף חודשי פנוי שטרם הוקצה לחיסכון או השקעה:'
              : '⚠️ חריגה תקציבית חודשית (הוצאות וחסכונות עולים על ההכנסה):'}
          </span>
          <span className="text-sm font-black privacy-blur">
            {isPrivacyMode
              ? fmtCurrency(Math.abs(monthlyBalance), roomCurrency, true)
              : `${monthlyBalance > 0 ? '+' : ''}${fmtCurrency(monthlyBalance, roomCurrency, false)}`}
          </span>
        </div>
      )}

      {/* Planned vs Actual Monthly Savings Comparison (when 2+ months exist) */}
      {hasMultiMonthActuals && (
        <div className="bg-[#FFFFFF] border border-[#E8E2D8] rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E2D8] pb-2">
            <h3 className="text-sm font-bold text-stone-900">חיסכון מתוכנן בתקציב מול צמיחה בפועל (ממוצע חודשי)</h3>
            {!isPrivacyMode && (
              <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                savingsDelta >= 0
                  ? 'bg-[#E8F5E9] text-[#2E7D32] border-[#C8E6C9]'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}>
                {savingsDelta >= 0 ? 'עומדים ביעד החיסכון הנזיל' : 'פער מול יעד החיסכון הנזיל'}
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="bg-[#FAF7F2] border border-[#E8E2D8] rounded-xl p-3">
              <div className="text-[11px] text-stone-500 font-semibold">חיסכון מתוכנן בתקציב</div>
              <div className="text-base font-black text-[#1976D2] mt-1 privacy-blur">
                {fmtCurrency(totalSavings, roomCurrency, isPrivacyMode)} / חודש
              </div>
            </div>
            <div className="bg-[#FAF7F2] border border-[#E8E2D8] rounded-xl p-3">
              <div className="text-[11px] text-stone-500 font-semibold">צמיחה חודשית נזילה בפועל</div>
              <div className={`text-base font-black mt-1 privacy-blur ${actualAvgLiquid >= 0 ? 'text-[#2E7D32]' : 'text-[#C62828]'}`}>
                {!isPrivacyMode && actualAvgLiquid > 0 ? '+' : ''}{fmtCurrency(actualAvgLiquid, roomCurrency, isPrivacyMode)} / חודש
              </div>
            </div>
            <div className="bg-[#FAF7F2] border border-[#E8E2D8] rounded-xl p-3">
              <div className="text-[11px] text-stone-500 font-semibold">צמיחת הון כולל בפועל (כולל פנסיה ותשואות)</div>
              <div className={`text-base font-black mt-1 privacy-blur ${actualAvgTotal >= 0 ? 'text-[#2E7D32]' : 'text-[#C62828]'}`}>
                {!isPrivacyMode && actualAvgTotal > 0 ? '+' : ''}{fmtCurrency(actualAvgTotal, roomCurrency, isPrivacyMode)} / חודש
              </div>
            </div>
          </div>
        </div>
      )}

      <WaterfallChartModule budgetTotals={budgetTotals} isPrivacyMode={isPrivacyMode} roomCurrency={roomCurrency} />

      <WorkHoursCostCalculator
        totalIncome={totalIncome}
        usersCount={users?.length || 1}
        isPrivacyMode={isPrivacyMode}
        roomCurrency={roomCurrency}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
        <BudgetItemEditor 
          title="הכנסות חודשיות" 
          categoryKey="incomes"
          items={safeBudget.incomes} 
          color="border-[#C8E6C9]"
          onChange={(items) => onUpdateBudget({ ...safeBudget, incomes: items })}
          onMoveCategory={handleMoveCategory}
          onMoveItemToPosition={handleMoveItemToPosition}
          isPrivacyMode={isPrivacyMode}
          roomCurrency={roomCurrency}
          rates={rates}
        />
        <BudgetItemEditor 
          title="הוצאות קבועות" 
          categoryKey="fixedExpenses"
          items={safeBudget.fixedExpenses} 
          color="border-[#FFCDD2]"
          onChange={(items) => onUpdateBudget({ ...safeBudget, fixedExpenses: items })}
          onMoveCategory={handleMoveCategory}
          onMoveItemToPosition={handleMoveItemToPosition}
          isPrivacyMode={isPrivacyMode}
          roomCurrency={roomCurrency}
          rates={rates}
        />
        <BudgetItemEditor 
          title="הוצאות משתנות" 
          categoryKey="variableExpenses"
          items={safeBudget.variableExpenses} 
          color="border-[#FFE0B2]"
          onChange={(items) => onUpdateBudget({ ...safeBudget, variableExpenses: items })}
          onMoveCategory={handleMoveCategory}
          onMoveItemToPosition={handleMoveItemToPosition}
          isPrivacyMode={isPrivacyMode}
          roomCurrency={roomCurrency}
          rates={rates}
        />
        <BudgetItemEditor 
          title="חסכונות והשקעות" 
          categoryKey="savings"
          items={safeBudget.savings} 
          color="border-[#BBDEFB]"
          onChange={(items) => onUpdateBudget({ ...safeBudget, savings: items })}
          onMoveCategory={handleMoveCategory}
          onMoveItemToPosition={handleMoveItemToPosition}
          isPrivacyMode={isPrivacyMode}
          roomCurrency={roomCurrency}
          rates={rates}
        />
      </div>
    </div>
  );
}
