import React from 'react';
import { fmtCurrency, fmtPct, SUPPORTED_CURRENCIES } from '../../utils/formatters';
import { usePrivacy } from '../../context/PrivacyContext';

export default function WaterfallChartModule({ budgetTotals, isPrivacyMode: propPrivacy, roomCurrency = 'ILS' }) {
  const { isPrivacyMode: contextPrivacy } = usePrivacy();
  const isPrivacyMode = propPrivacy ?? contextPrivacy;

  const totalIncome = Math.max(0, Number(budgetTotals?.totalIncome) || 0);
  const totalFixed = Math.max(0, Number(budgetTotals?.totalFixed) || 0);
  const totalVar = Math.max(0, Number(budgetTotals?.totalVar) || 0);
  const totalSavings = Math.max(0, Number(budgetTotals?.totalSavings) || 0);
  const fixedPct = Number(budgetTotals?.fixedPct) || 0;
  const varPct = Number(budgetTotals?.varPct) || 0;
  const savingsPct = Number(budgetTotals?.savingsPct) || 0;

  const afterFixed = totalIncome - totalFixed;
  const afterVar = afterFixed - totalVar;
  const balance = afterVar - totalSavings;
  const isBalanced = Math.abs(balance) < 1;
  const balancePct = totalIncome > 0 ? (Math.abs(balance) / totalIncome) * 100 : 0;

  const totalOutflow = totalFixed + totalVar + totalSavings;
  const maxScale = Math.max(totalIncome, totalOutflow, 1);

  const incomeHeightPct = Math.min((totalIncome / maxScale) * 100, 100);
  const fixedBottomPct = Math.max((Math.max(afterFixed, 0) / maxScale) * 100, 0);
  const fixedHeightPct = Math.min((totalFixed / maxScale) * 100, 100 - fixedBottomPct);
  const varBottomPct = Math.max((Math.max(afterVar, 0) / maxScale) * 100, 0);
  const varHeightPct = Math.min((totalVar / maxScale) * 100, 100 - varBottomPct);
  const savingsBottomPct = Math.max((Math.max(balance, 0) / maxScale) * 100, 0);
  const savingsHeightPct = Math.min((totalSavings / maxScale) * 100, 100 - savingsBottomPct);
  const balanceHeightPct = Math.min((Math.abs(balance) / maxScale) * 100, 100);

  const curSymbol = SUPPORTED_CURRENCIES[roomCurrency]?.symbol || '₪';

  return (
    <div className="bg-[#FFFFFF] border border-[#E8E2D8] p-4 sm:p-6 rounded-2xl shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E2D8] pb-3">
        <h3 className="text-base sm:text-lg font-bold text-stone-900">
          סיכום תזרימי - גרף מפל
        </h3>
      </div>

      {totalIncome <= 0 ? (
        <div className="h-44 bg-[#FAF7F2] rounded-xl p-6 border border-dashed border-[#DDD6CA] flex flex-col items-center justify-center text-center space-y-1.5">
          <p className="text-sm font-bold text-stone-700">אין עדיין הכנסות מוגדרות בתקציב</p>
          <p className="text-xs text-stone-500">הזינו סעיפי הכנסה למטה כדי להציג את גרף המפל התזרימי והתפלגות ההוצאות.</p>
        </div>
      ) : (
        <div className="overflow-x-auto no-scrollbar pb-2">
          <div className="w-full min-w-[360px] h-64 bg-[#FAF7F2] rounded-xl p-3 sm:p-5 border border-[#E8E2D8] flex items-end justify-between gap-2 sm:gap-3 relative overflow-hidden">
            <div className="absolute inset-x-0 top-10 bottom-9 flex flex-col justify-between pointer-events-none opacity-40">
              <div className="border-b border-[#DDD6CA] w-full"></div>
              <div className="border-b border-[#DDD6CA] w-full"></div>
              <div className="border-b border-[#DDD6CA] w-full"></div>
              <div className="border-b border-[#DDD6CA] w-full"></div>
            </div>

            {/* 1. Income */}
            <div className="flex-1 h-full flex flex-col justify-end items-center relative group z-10 min-w-0">
              <div className="text-[10px] sm:text-[11px] font-black text-[#2E7D32] mb-0.5 privacy-blur whitespace-nowrap">
                {fmtCurrency(totalIncome, roomCurrency, isPrivacyMode)}
              </div>
              <div className="text-[9px] text-[#2E7D32] mb-1 font-bold privacy-blur">
                {isPrivacyMode ? '•••%' : '100%'}
              </div>
              <div className="w-full max-w-[42px] sm:max-w-[54px] flex-1 min-h-0 relative">
                <div
                  className="w-full bg-[#A5D6A7] rounded-t-lg absolute bottom-0 transition-all duration-500 shadow-xs privacy-blur"
                  style={{ height: `${incomeHeightPct}%` }}
                ></div>
              </div>
              <span className="text-[10px] sm:text-[11px] font-bold text-stone-700 mt-2 text-center whitespace-nowrap">הכנסות</span>
            </div>

            {/* 2. Fixed Expenses */}
            <div className="flex-1 h-full flex flex-col justify-end items-center relative group z-10 min-w-0">
              <div className="text-[10px] sm:text-[11px] font-black text-[#C62828] mb-0.5 privacy-blur whitespace-nowrap">
                {isPrivacyMode ? fmtCurrency(totalFixed, roomCurrency, true) : `-${fmtCurrency(totalFixed, roomCurrency)}`}
              </div>
              <div className="text-[9px] text-[#C62828] mb-1 font-bold privacy-blur">
                {isPrivacyMode ? '•••%' : `-${fmtPct(fixedPct)}`}
              </div>
              <div className="w-full max-w-[42px] sm:max-w-[54px] flex-1 min-h-0 relative">
                <div
                  className="w-full bg-[#EF9A9A] rounded-lg absolute transition-all duration-500 shadow-xs privacy-blur"
                  style={{
                    bottom: `${fixedBottomPct}%`,
                    height: `${fixedHeightPct}%`
                  }}
                ></div>
              </div>
              <span className="text-[10px] sm:text-[11px] font-bold text-stone-700 mt-2 text-center whitespace-nowrap">הוצאות קבועות</span>
            </div>

            {/* 3. Variable Expenses */}
            <div className="flex-1 h-full flex flex-col justify-end items-center relative group z-10 min-w-0">
              <div className="text-[10px] sm:text-[11px] font-black text-[#E65100] mb-0.5 privacy-blur whitespace-nowrap">
                {isPrivacyMode ? fmtCurrency(totalVar, roomCurrency, true) : `-${fmtCurrency(totalVar, roomCurrency)}`}
              </div>
              <div className="text-[9px] text-[#E65100] mb-1 font-bold privacy-blur">
                {isPrivacyMode ? '•••%' : `-${fmtPct(varPct)}`}
              </div>
              <div className="w-full max-w-[42px] sm:max-w-[54px] flex-1 min-h-0 relative">
                <div
                  className="w-full bg-[#FFCC80] rounded-lg absolute transition-all duration-500 shadow-xs privacy-blur"
                  style={{
                    bottom: `${varBottomPct}%`,
                    height: `${varHeightPct}%`
                  }}
                ></div>
              </div>
              <span className="text-[10px] sm:text-[11px] font-bold text-stone-700 mt-2 text-center whitespace-nowrap">הוצאות משתנות</span>
            </div>

            {/* 4. Savings & Investments */}
            <div className="flex-1 h-full flex flex-col justify-end items-center relative group z-10 min-w-0">
              <div className="text-[10px] sm:text-[11px] font-black text-[#1976D2] mb-0.5 privacy-blur whitespace-nowrap">
                {isPrivacyMode ? fmtCurrency(totalSavings, roomCurrency, true) : `-${fmtCurrency(totalSavings, roomCurrency)}`}
              </div>
              <div className="text-[9px] text-[#1976D2] mb-1 font-bold privacy-blur">
                {isPrivacyMode ? '•••%' : `-${fmtPct(savingsPct)}`}
              </div>
              <div className="w-full max-w-[42px] sm:max-w-[54px] flex-1 min-h-0 relative">
                <div
                  className="w-full bg-[#90CAF9] rounded-lg absolute transition-all duration-500 shadow-xs privacy-blur"
                  style={{
                    bottom: `${savingsBottomPct}%`,
                    height: `${savingsHeightPct}%`
                  }}
                ></div>
              </div>
              <span className="text-[10px] sm:text-[11px] font-bold text-stone-700 mt-2 text-center whitespace-nowrap">חיסכון והשקעה</span>
            </div>

            {/* 5. Surplus / Deficit Bar (shown when budget isn't exactly zero-balanced) */}
            {!isBalanced && (
              <div className="flex-1 h-full flex flex-col justify-end items-center relative group z-10 min-w-0">
                <div className={`text-[10px] sm:text-[11px] font-black mb-0.5 privacy-blur whitespace-nowrap ${balance > 0 ? 'text-emerald-700' : 'text-[#C62828]'}`}>
                  {isPrivacyMode ? fmtCurrency(Math.abs(balance), roomCurrency, true) : `${balance > 0 ? '+' : ''}${fmtCurrency(balance, roomCurrency)}`}
                </div>
                <div className={`text-[9px] mb-1 font-bold privacy-blur ${balance > 0 ? 'text-emerald-700' : 'text-[#C62828]'}`}>
                  {isPrivacyMode ? '•••%' : fmtPct(balancePct)}
                </div>
                <div className="w-full max-w-[42px] sm:max-w-[54px] flex-1 min-h-0 relative">
                  <div
                    className={`w-full rounded-t-lg absolute bottom-0 transition-all duration-500 shadow-xs privacy-blur ${
                      balance > 0 ? 'bg-emerald-400' : 'bg-red-400'
                    }`}
                    style={{ height: `${Math.max(balanceHeightPct, 3)}%` }}
                  ></div>
                </div>
                <span className="text-[10px] sm:text-[11px] font-bold text-stone-700 mt-2 text-center whitespace-nowrap">
                  {balance > 0 ? 'עודף פנוי' : 'גירעון'}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="overflow-x-auto pt-1">
        <table className="w-full text-xs text-right border-collapse">
          <thead>
            <tr className="border-b border-[#E8E2D8] text-stone-500 text-[10px] sm:text-[11px]">
              <th className="py-1.5 px-2">שלב בתזרים</th>
              <th className="py-1.5 px-2">שינוי</th>
              <th className="py-1.5 px-2">אחוז</th>
              <th className="py-1.5 px-2 text-left">יתרה בתקציב</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E8E2D8] text-[11px]">
            <tr className="hover:bg-[#FAF7F2]">
              <td className="py-2 px-2 font-bold text-[#2E7D32]">הכנסות</td>
              <td className="py-2 px-2 font-bold text-[#2E7D32] privacy-blur">{isPrivacyMode ? fmtCurrency(totalIncome, roomCurrency, true) : `+${fmtCurrency(totalIncome, roomCurrency)}`}</td>
              <td className="py-2 px-2 text-stone-600 font-bold privacy-blur">{isPrivacyMode ? '•••%' : (totalIncome > 0 ? '100.0%' : '0.0%')}</td>
              <td className="py-2 px-2 text-left font-bold text-stone-900 privacy-blur">{fmtCurrency(totalIncome, roomCurrency, isPrivacyMode)}</td>
            </tr>
            <tr className="hover:bg-[#FAF7F2]">
              <td className="py-2 px-2 font-bold text-[#C62828]">הוצאות קבועות</td>
              <td className="py-2 px-2 font-bold text-[#C62828] privacy-blur">{isPrivacyMode ? fmtCurrency(totalFixed, roomCurrency, true) : `-${fmtCurrency(totalFixed, roomCurrency)}`}</td>
              <td className="py-2 px-2 text-[#C62828] font-bold privacy-blur">{isPrivacyMode ? '•••%' : `-${fmtPct(fixedPct)}`}</td>
              <td className="py-2 px-2 text-left font-bold text-stone-800 privacy-blur">{fmtCurrency(afterFixed, roomCurrency, isPrivacyMode)}</td>
            </tr>
            <tr className="hover:bg-[#FAF7F2]">
              <td className="py-2 px-2 font-bold text-[#E65100]">הוצאות משתנות</td>
              <td className="py-2 px-2 font-bold text-[#E65100] privacy-blur">{isPrivacyMode ? fmtCurrency(totalVar, roomCurrency, true) : `-${fmtCurrency(totalVar, roomCurrency)}`}</td>
              <td className="py-2 px-2 text-[#E65100] font-bold privacy-blur">{isPrivacyMode ? '•••%' : `-${fmtPct(varPct)}`}</td>
              <td className="py-2 px-2 text-left font-bold text-stone-800 privacy-blur">{fmtCurrency(afterVar, roomCurrency, isPrivacyMode)}</td>
            </tr>
            <tr className="hover:bg-[#FAF7F2]">
              <td className="py-2 px-2 font-bold text-[#1976D2]">חיסכון והשקעה</td>
              <td className="py-2 px-2 font-bold text-[#1976D2] privacy-blur">{isPrivacyMode ? fmtCurrency(totalSavings, roomCurrency, true) : `-${fmtCurrency(totalSavings, roomCurrency)}`}</td>
              <td className="py-2 px-2 text-[#1976D2] font-bold privacy-blur">{isPrivacyMode ? '•••%' : `-${fmtPct(savingsPct)}`}</td>
              <td className="py-2 px-2 text-left font-bold text-stone-800 privacy-blur">{fmtCurrency(balance, roomCurrency, isPrivacyMode)}</td>
            </tr>
            <tr className="bg-[#F9FAFB] border-t-2 border-[#DDD6CA]">
              <td colSpan={3} className="py-3 px-2 font-black text-stone-900">יתרה סופית מהתקציב:</td>
              <td className="py-3 px-2 text-left font-black privacy-blur">
                {isPrivacyMode ? (
                  <span className="text-stone-700">{curSymbol} ••••••</span>
                ) : isBalanced ? (
                  <span className="text-[#2E7D32]">{curSymbol}0 (מאוזן)</span>
                ) : balance > 0 ? (
                  <span className="text-[#1976D2]">+{fmtCurrency(balance, roomCurrency, false)} (עודף)</span>
                ) : (
                  <span className="text-[#C62828]">{fmtCurrency(balance, roomCurrency, false)} (חריגה)</span>
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
