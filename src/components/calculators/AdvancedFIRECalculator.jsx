import React, { useState, useEffect, useMemo } from 'react';
import { Flame } from 'lucide-react';
import { fmtCurrency } from '../../utils/formatters';
import { getAccountTotalsForMonth, getLatestExistingMonth, DEFAULT_EXCHANGE_RATES } from '../../utils/calculations';
import { calculateFireSimulation, calculateFireSensitivity } from '../../utils/calculators/fireEngine';
import { DEFAULT_FIRE_DATA } from '../../constants/initialData';
import { usePrivacy } from '../../context/PrivacyContext';

export default function AdvancedFIRECalculator({
  calculatorsData = {},
  onUpdateData,
  accounts = [],
  selectedMonth = '',
  monthsList = [],
  users = [],
  isSingleMember = false,
  activeUserId = '',
  isPrivacyMode: propPrivacy,
  roomCurrency = 'ILS',
  rates = DEFAULT_EXCHANGE_RATES
}) {
  const { isPrivacyMode: contextPrivacy } = usePrivacy();
  const isPrivacyMode = propPrivacy ?? contextPrivacy;
  const effectiveMonth = getLatestExistingMonth(monthsList, accounts, selectedMonth);
  const isSingleUser = isSingleMember || users.length <= 1;
  const singleUserUid = users[0]?.uid || users[0]?.id || 'single';
  const preferredFireUid = (activeUserId && users.some(u => (u.uid || u.id) === activeUserId))
    ? activeUserId
    : (users[0]?.uid || users[0]?.id || 'shared');

  const [activeFireUser, setActiveFireUser] = useState(
    isSingleUser ? singleUserUid : preferredFireUid
  );

  useEffect(() => {
    if (isSingleUser) {
      if (activeFireUser !== singleUserUid && singleUserUid) {
        setActiveFireUser(singleUserUid);
      }
    } else {
      const preferred = (activeUserId && users.some(u => (u.uid || u.id) === activeUserId))
        ? activeUserId
        : (users[0]?.uid || users[0]?.id || 'shared');
      if (!activeFireUser || (activeFireUser !== 'shared' && !users.some(u => (u.uid || u.id) === activeFireUser))) {
        setActiveFireUser(preferred);
      }
    }
  }, [users, activeFireUser, isSingleUser, singleUserUid, activeUserId]);

  const fmt = (val) => fmtCurrency(val, roomCurrency, isPrivacyMode);

  // Support per-user profiles with backward compatibility for legacy flat fire objects
  const rawFire = calculatorsData?.fire || {};
  const userFireData = useMemo(() => {
    if (rawFire[activeFireUser]) {
      return rawFire[activeFireUser];
    }
    if (isSingleUser && rawFire['shared']) {
      return rawFire['shared'];
    }
    if (rawFire.initialCapital !== undefined && !rawFire[activeFireUser]) {
      return rawFire;
    }
    return DEFAULT_FIRE_DATA;
  }, [rawFire, activeFireUser, isSingleUser]);

  // Precompute per-member liquid capital once per render
  const memberLiquidMap = useMemo(() => {
    const map = {};
    const sharedTotal = getAccountTotalsForMonth(accounts, effectiveMonth, rates, roomCurrency).liquid;
    map.shared = sharedTotal;
    (users || []).forEach(m => {
      const mUid = m.uid || m.id;
      const memberAccs = isSingleUser ? accounts : accounts.filter(a => a.ownerId === mUid);
      map[mUid] = getAccountTotalsForMonth(memberAccs, effectiveMonth, rates, roomCurrency).liquid;
    });
    return map;
  }, [accounts, users, effectiveMonth, isSingleUser, rates, roomCurrency]);

  const sharedLiquid = memberLiquidMap.shared || 0;
  const activeUserLiquid = isSingleUser ? sharedLiquid : (memberLiquidMap[activeFireUser] ?? sharedLiquid);

  const handleFireChange = (field, value) => {
    const current = userFireData;
    const updatedUser = { ...current, [field]: value };
    const allFire = (typeof rawFire === 'object' && !('initialCapital' in rawFire))
      ? { ...rawFire, [activeFireUser]: updatedUser }
      : { [activeFireUser]: updatedUser };
    onUpdateData('fire', allFire);
  };

  const handleSwitchUser = (memberId, forceSync = false) => {
    setActiveFireUser(memberId);
    const targetLiquid = memberLiquidMap[memberId] ?? sharedLiquid;
    const memberData = rawFire[memberId] || (rawFire.initialCapital !== undefined && activeFireUser === memberId ? rawFire : (isSingleUser && rawFire['shared'] ? rawFire['shared'] : DEFAULT_FIRE_DATA));

    // Only pre-fill initialCapital if it is empty/unset or if user explicitly requested sync
    if (forceSync || memberData.initialCapital === '' || memberData.initialCapital === undefined) {
      const updatedUser = { ...memberData, initialCapital: Math.round(targetLiquid) || '' };
      const allFire = (typeof rawFire === 'object' && !('initialCapital' in rawFire))
        ? { ...rawFire, [memberId]: updatedUser }
        : { [memberId]: updatedUser };
      onUpdateData('fire', allFire);
    }
  };

  const handleSyncWithLiquid = () => {
    handleFireChange('initialCapital', Math.round(activeUserLiquid) || 0);
  };

  const calcResults = useMemo(() => calculateFireSimulation(userFireData), [userFireData]);
  const sensitivityData = useMemo(() => calculateFireSensitivity(userFireData), [userFireData]);

  return (
    <div className="space-y-6 max-w-full overflow-hidden">
      {/* Header and User Profile Selection */}
      <div className="bg-[#FFFFFF] border border-[#E8E2D8] p-3.5 sm:p-6 rounded-2xl shadow-xs space-y-5 font-sans max-w-full overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E2D8] pb-4 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FFF3E0] text-[#E65100] border border-[#FFE0B2] flex items-center justify-center shrink-0 shadow-xs">
              <Flame className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-lg sm:text-xl font-bold text-stone-900">מחשבון עצמאות כלכלית</h3>
              <p className="text-xs text-stone-500 mt-0.5">
                חישוב היעד ומשך הזמן הנדרש להשגת עצמאות כלכלית ופרישה
              </p>
            </div>
          </div>

          {/* User profile selection buttons with Shared Capital */}
          <div className="flex flex-wrap gap-2 min-w-0">
            {!isSingleUser && (
              <button
                type="button"
                onClick={() => handleSwitchUser('shared', false)}
                className={`py-2 px-3.5 font-bold text-xs rounded-xl border transition shadow-xs cursor-pointer max-w-full break-words ${
                  activeFireUser === 'shared'
                    ? 'bg-[#E8F5E9] text-[#2E7D32] border-[#C8E6C9]'
                    : 'bg-[#FAF7F2] hover:bg-[#F2ECE1] text-stone-700 border-[#DDD6CA]'
                }`}
                title={`מעבר לפרופיל הון משותף (${effectiveMonth})`}
              >
                הון משותף (<span className="privacy-blur">{fmt(sharedLiquid)}</span>)
              </button>
            )}
            {users.map(member => {
              const memberUid = member.uid || member.id;
              const memberLiq = memberLiquidMap[memberUid] || 0;
              const isActive = isSingleUser || activeFireUser === memberUid;
              return (
                <button
                  key={memberUid}
                  type="button"
                  onClick={() => handleSwitchUser(memberUid, isSingleUser)}
                  className={`py-2 px-3.5 font-bold text-xs rounded-xl border transition shadow-xs cursor-pointer max-w-full break-words ${
                    isActive 
                    ? 'bg-[#E8F5E9] text-[#2E7D32] border-[#C8E6C9]' 
                    : 'bg-[#FAF7F2] hover:bg-[#F2ECE1] text-stone-700 border-[#DDD6CA]'
                  }`}
                  title={isSingleUser ? `משיכת יתרת ההון הנזיל העדכנית (${effectiveMonth})` : `מעבר לנתוני ${member.displayName || member.name}`}
                >
                  {isSingleUser 
                    ? <span>משוך נתוני {member.displayName || member.name} (<span className="privacy-blur">{fmt(memberLiq)}</span>)</span>
                    : <span>עבור לנתוני {member.displayName || member.name} (<span className="privacy-blur">{fmt(memberLiq)}</span>)</span>}
                </button>
              );
            })}
          </div>
        </div>

        {/* Input Parameters Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 min-w-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
              <label className="text-xs text-stone-700 font-bold">הון התחלתי קיים (₪):</label>
              <button
                type="button"
                onClick={handleSyncWithLiquid}
                className="text-[11px] text-[#2E7D32] hover:underline font-bold cursor-pointer"
                title="טען הון נזיל עדכני (קצר + בינוני)"
              >
                טען נזיל (<span className="privacy-blur">{fmt(activeUserLiquid)}</span>)
              </button>
            </div>
            <input 
              type={isPrivacyMode ? "password" : "number"} 
              step="any"
              value={userFireData.initialCapital ?? ''} 
              onChange={(e) => handleFireChange('initialCapital', e.target.value)} 
              className="w-full bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold rounded-xl p-2.5 text-xs outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur" 
            />
          </div>

          <div>
            <label className="text-xs text-stone-700 font-bold block mb-1">הפקדה חודשית נוכחית (₪):</label>
            <input 
              type={isPrivacyMode ? "password" : "number"} 
              step="any"
              value={userFireData.monthlyDeposit ?? ''} 
              onChange={(e) => handleFireChange('monthlyDeposit', e.target.value)} 
              className="w-full bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold rounded-xl p-2.5 text-xs outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur" 
            />
          </div>

          <div>
            <label className="text-xs text-stone-700 font-bold block mb-1">משיכה חודשית נטו מבוקשת (₪ היום):</label>
            <input 
              type={isPrivacyMode ? "password" : "number"} 
              step="any"
              value={userFireData.desiredNetMonthlyWithdrawal ?? ''} 
              onChange={(e) => handleFireChange('desiredNetMonthlyWithdrawal', e.target.value)} 
              className="w-full bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold rounded-xl p-2.5 text-xs outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur" 
            />
          </div>

          <div>
            <label className="text-xs text-stone-700 font-bold block mb-1">גידול הפקדות שנתי (%) (אופציונלי):</label>
            <input 
              type={isPrivacyMode ? "password" : "number"} 
              step="any" 
              value={userFireData.annualDepositGrowth ?? ''} 
              onChange={(e) => handleFireChange('annualDepositGrowth', e.target.value)} 
              className="w-full bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold rounded-xl p-2.5 text-xs outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur" 
            />
          </div>

          <div>
            <label className="text-xs text-stone-700 font-bold block mb-1">הפקדה חד פעמית עתידית (₪) (אופציונלי):</label>
            <input 
              type={isPrivacyMode ? "password" : "number"} 
              step="any" 
              value={userFireData.lumpSumAmount ?? ''} 
              onChange={(e) => handleFireChange('lumpSumAmount', e.target.value)} 
              className="w-full bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold rounded-xl p-2.5 text-xs outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur" 
            />
          </div>

          <div>
            <label className="text-xs text-stone-700 font-bold block mb-1">בעוד כמה שנים (הפקדה חד פעמית):</label>
            <input 
              type={isPrivacyMode ? "password" : "number"} 
              step="any" 
              value={userFireData.lumpSumYears ?? ''} 
              onChange={(e) => handleFireChange('lumpSumYears', e.target.value)} 
              className="w-full bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold rounded-xl p-2.5 text-xs outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur" 
            />
          </div>

          <div>
            <label className="text-xs text-stone-700 font-bold block mb-1">גיל נוכחי:</label>
            <input 
              type={isPrivacyMode ? "password" : "number"} 
              step="any" 
              value={userFireData.currentAge ?? ''} 
              onChange={(e) => handleFireChange('currentAge', e.target.value)} 
              className="w-full bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold rounded-xl p-2.5 text-xs outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur" 
            />
          </div>

          <div>
            <label className="text-xs text-stone-700 font-bold block mb-1">מס רווח הון (% על הרווחים):</label>
            <input 
              type={isPrivacyMode ? "password" : "number"} 
              step="any" 
              value={userFireData.capitalGainsTax ?? ''} 
              onChange={(e) => handleFireChange('capitalGainsTax', e.target.value)} 
              className="w-full bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold rounded-xl p-2.5 text-xs outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur" 
            />
          </div>

          <div>
            <label className="text-xs text-stone-700 font-bold block mb-1">תשואה בצבירה (% נומינלי):</label>
            <input 
              type={isPrivacyMode ? "password" : "number"} 
              step="any" 
              value={userFireData.accumulationReturn ?? ''} 
              onChange={(e) => handleFireChange('accumulationReturn', e.target.value)} 
              className="w-full bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold rounded-xl p-2.5 text-xs outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur" 
            />
          </div>

          <div>
            <label className="text-xs text-stone-700 font-bold block mb-1">תשואה בפרישה (% נומינלי):</label>
            <input 
              type={isPrivacyMode ? "password" : "number"} 
              step="any" 
              value={userFireData.retirementReturn ?? ''} 
              onChange={(e) => handleFireChange('retirementReturn', e.target.value)} 
              className="w-full bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold rounded-xl p-2.5 text-xs outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur" 
            />
          </div>

          <div>
            <label className="text-xs text-stone-700 font-bold block mb-1">אינפלציה שנתית צפויה (%):</label>
            <input 
              type={isPrivacyMode ? "password" : "number"} 
              step="any" 
              value={userFireData.annualInflation ?? ''} 
              onChange={(e) => handleFireChange('annualInflation', e.target.value)} 
              className="w-full bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold rounded-xl p-2.5 text-xs outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur" 
            />
          </div>

          <div>
            <label className="text-xs text-stone-700 font-bold block mb-1">דמי ניהול שנתיים מצבירה (%):</label>
            <input 
              type={isPrivacyMode ? "password" : "number"} 
              step="any" 
              value={userFireData.annualManagementFee ?? ''} 
              onChange={(e) => handleFireChange('annualManagementFee', e.target.value)} 
              className="w-full bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold rounded-xl p-2.5 text-xs outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur" 
            />
          </div>
        </div>
      </div>

      {/* Warning banner when real retirement return <= 0 or target unreachable within 100 years */}
      {(calcResults.hasNonPositiveRealReturn || calcResults.isUnreachable) && (
        <div role="alert" className="bg-amber-50 border border-amber-300 text-amber-900 p-4 rounded-2xl text-xs font-bold leading-relaxed">
          {calcResults.hasNonPositiveRealReturn
            ? '⚠️ שים לב: התשואה הריאלית נטו בפרישה (תשואת פרישה פחות דמי ניהול ואינפלציה) אינה חיובית — לא ניתן לשמר קרן ריאלית לנצח בפרמטרים אלו. העלה את תשואת הפרישה או הקטן את האינפלציה/דמי הניהול.'
            : '⚠️ שים לב: בפרמטרים הנוכחיים היעד אינו מושג בתוך 100 שנה. הגדל את ההפקדה החודשית, שפר תשואה או עדכן את המשיכה הרצויה.'}
        </div>
      )}

      {/* Summary Cards with Real (discounted) Values & Nominal in Parentheses - 2 Structured Rows */}
      <div className="space-y-4 min-w-0">
        {/* Row 1: 2 Cards (Equal width on md+, stacked on mobile) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 min-w-0">
          {/* Card 1: Time to FIRE */}
          <div className="bg-[#FFFFFF] border border-[#C8E6C9] p-4 sm:p-5 rounded-2xl shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card min-w-0">
            <span className="text-xs text-stone-500 font-bold block mb-1">זמן להגעה ליעד</span>
            <div className="text-2xl sm:text-3xl font-black text-[#2E7D32] privacy-blur break-words">
              {isPrivacyMode
                ? '•• שנים ו-•• ח׳'
                : calcResults.isUnreachable
                ? 'מעל 100 שנים'
                : `${calcResults.yearsToFIRE} שנים ו-${calcResults.remainingMonthsToFIRE} ח'`}
            </div>
            <span className="text-[11px] text-stone-400 block mt-1">צבירה חודשית מחושבת</span>
          </div>

          {/* Card 2: Estimated Age */}
          <div className="bg-[#FFFFFF] border border-[#BBDEFB] p-4 sm:p-5 rounded-2xl shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card min-w-0">
            <span className="text-xs text-stone-500 font-bold block mb-1">גיל מוערך בפרישה</span>
            <div className="text-2xl sm:text-3xl font-black text-[#1976D2] privacy-blur break-words">
              {isPrivacyMode ? '••' : calcResults.isUnreachable ? '—' : calcResults.estimatedRetireAge}
            </div>
            <span className="text-[11px] text-stone-400 block mt-1">
              מגיל בסיס <span className="privacy-blur">{isPrivacyMode ? '••' : (userFireData.currentAge || 30)}</span>
            </span>
          </div>
        </div>

        {/* Row 2: 3 Cards (Equal width on md+, stacked on mobile) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 min-w-0">
          {/* Card 1: Required Capital (Real + Nominal) */}
          <div className="bg-[#FFFFFF] border border-[#E8E2D8] p-4 sm:p-5 rounded-2xl shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card min-w-0">
            <span className="text-xs text-stone-500 font-bold block mb-1">קרן נדרשת נטו (בערכי היום)</span>
            <div className="text-2xl sm:text-3xl font-black text-stone-900 privacy-blur break-words">
              {fmt(calcResults.requiredCapitalReal)}
            </div>
            <span className="text-[11px] text-stone-500 font-semibold block mt-1 break-words">
              (נומינלי בפרישה: <span className="privacy-blur font-bold">{fmt(calcResults.requiredCapitalNominal)}</span>)
            </span>
          </div>

          {/* Card 2: Total Contributed (Real + Nominal) */}
          <div className="bg-[#FFFFFF] border border-[#FFE0B2] p-4 sm:p-5 rounded-2xl shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card min-w-0">
            <span className="text-xs text-stone-500 font-bold block mb-1">סה"כ יופקד מכיסך לאורך השנים</span>
            <div className="text-2xl sm:text-3xl font-black text-[#E65100] privacy-blur break-words">
              {fmt(calcResults.totalContributedReal)}
            </div>
            <span className="text-[11px] text-stone-500 font-semibold block mt-1 break-words">
              (נומינלי: <span className="privacy-blur font-bold">{fmt(calcResults.totalContributedNominal)}</span>)
            </span>
          </div>

          {/* Card 3: Profit Generated (Real + Nominal) */}
          <div className="bg-[#FFFFFF] border border-[#E1BEE7] p-4 sm:p-5 rounded-2xl shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card min-w-0">
            <span className="text-xs text-stone-500 font-bold block mb-1">סה"כ רווח נקי מריבית דריבית</span>
            <div className="text-2xl sm:text-3xl font-black text-[#7B1FA2] privacy-blur break-words">
              {fmt(calcResults.profitGeneratedReal)}
            </div>
            <span className="text-[11px] text-stone-500 font-semibold block mt-1 break-words">
              (נומינלי: <span className="privacy-blur font-bold">{fmt(calcResults.profitGeneratedNominal)}</span>)
            </span>
          </div>
        </div>
      </div>

      {/* Sensitivity Matrix */}
      <div className="bg-[#FFFFFF] border border-[#E8E2D8] p-3.5 sm:p-6 rounded-2xl shadow-xs space-y-4 max-w-full overflow-hidden">
        <div>
          <h3 className="text-base font-bold text-stone-900">מטריצת רגישות — זמן ליעד (שנים)</h3>
          <span className="text-[11px] text-stone-500 block mt-0.5">תשואת צבירה נומינלית × הפקדה חודשית</span>
        </div>

        <div className="w-full overflow-x-auto">
          {(() => {
            const allVals = sensitivityData.matrix.flatMap(r => r.cells);
            const minV = allVals.length ? Math.min(...allVals) : 0;
            const maxV = allVals.length ? Math.max(...allVals) : 100;
            const span = maxV - minV;

            return (
              <table className="w-full min-w-[420px] text-xs text-center border-collapse">
                <thead>
                  <tr className="border-b border-[#E8E2D8] text-stone-600">
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">תשואה \ הפקדה</th>
                    {sensitivityData.deposits.map((d, idx) => (
                      <th key={idx} className="py-2.5 px-3 privacy-blur whitespace-nowrap">{fmt(d)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E2D8]">
                  {sensitivityData.matrix.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-[#FAF7F2]">
                      <td className="py-2.5 px-3 font-bold text-right text-stone-900 privacy-blur whitespace-nowrap">{isPrivacyMode ? '•••%' : `${row.returnRate.toFixed(1)}%`}</td>
                      {row.cells.map((val, cIdx) => {
                        const ratio = span > 0 ? (val - minV) / span : 0;
                        let bgStyle = 'bg-[#E8F5E9] text-[#2E7D32] border border-[#C8E6C9]';
                        if (ratio > 0.75) {
                          bgStyle = 'bg-[#FFEBEE] text-[#C62828] border border-[#FFCDD2]';
                        } else if (ratio > 0.5) {
                          bgStyle = 'bg-[#FFF3E0] text-[#E65100] border border-[#FFE0B2]';
                        } else if (ratio > 0.25) {
                          bgStyle = 'bg-[#FFFDE7] text-[#F57F17] border border-[#FFF9C4]';
                        }
                        
                        return (
                          <td key={cIdx} className="py-2 px-2">
                            <div className={`py-1.5 px-2 rounded-xl text-xs font-black privacy-blur ${bgStyle}`}>
                              {isPrivacyMode ? '••' : (val >= 100 ? '100+' : val)}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          })()}
        </div>
      </div>

      {/* Proof Table: First 3 Years in Retirement */}
      <div className="bg-[#FFFFFF] border border-[#E8E2D8] p-3.5 sm:p-6 rounded-2xl shadow-xs space-y-4 max-w-full overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E2D8] pb-3">
          <div>
            <h3 className="text-base font-bold text-stone-900">הוכחת שימור הון פרישה בערכים נומינליים</h3>
            <span className="text-[11px] text-stone-500 block mt-0.5">בחינת 3 שנות המשיכה הראשונות בפרישה (מס רווח הון על הרווח הריאלי בלבד)</span>
          </div>
        </div>

        <div className="bg-[#FAF7F2] p-3.5 sm:p-4 rounded-xl border border-[#E8E2D8] text-xs text-stone-700 leading-relaxed space-y-2">
          <p>
            הטבלה מדגימה את שימור הקרן ב-3 השנים הראשונות בפרישה <strong>בערכים נומינליים</strong>, בהתחשב במס רווח הון של <span className="privacy-blur">{isPrivacyMode ? '••%' : `${userFireData.capitalGainsTax !== '' && userFireData.capitalGainsTax !== undefined ? userFireData.capitalGainsTax : 25}%`}</span> על הרווח הריאלי בלבד (שיעור מס אפקטיבי משוער על המשיכה: <strong className="privacy-blur">{isPrivacyMode ? '••%' : `${calcResults.effectiveTaxRatePct}%`}</strong>).
            על מנת להבטיח משיכה נטו בכוח קנייה של <strong className="privacy-blur">{fmt(userFireData.desiredNetMonthlyWithdrawal || 0)} לחודש במונחי היום</strong>, משיכת הברוטו גדלה מדי שנה בשיעור האינפלציה (<span className="privacy-blur">{isPrivacyMode ? '••%' : `${(userFireData.annualInflation || 0)}%`}</span>).
          </p>
          <p>
            התשואה הנומינלית נטו (מחושבת לפי משוואת פישר) מפצה על המשיכה והאינפלציה, כך שכוח הקנייה הריאלי של הקרן ושל המשיכה החודשית נשמרים לאורך זמן.
          </p>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-[560px] text-xs text-right border-collapse">
            <thead>
              <tr className="border-b border-[#E8E2D8] text-stone-500">
                <th className="py-2 px-2 whitespace-nowrap">שנה</th>
                <th className="py-2 px-2 whitespace-nowrap">יתרת פתיחה נומינלית</th>
                <th className="py-2 px-2 whitespace-nowrap">רווח מהשקעה נומינלי</th>
                <th className="py-2 px-2 whitespace-nowrap">משיכה ברוטו (מוצמדת)</th>
                <th className="py-2 px-2 whitespace-nowrap">מס במקור ששולם</th>
                <th className="py-2 px-2 whitespace-nowrap">סה"כ נטו ביד לשנה</th>
                <th className="py-2 px-2 text-left whitespace-nowrap">יתרת סגירה נומינלית</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E2D8]">
              {calcResults.proofTable.map(row => (
                <tr key={row.year} className="hover:bg-[#FAF7F2]">
                  <td className="py-3 px-2 font-bold text-stone-900 whitespace-nowrap">שנה <span className="privacy-blur">{isPrivacyMode ? '•' : row.year}</span> בפרישה</td>
                  <td className="py-3 px-2 text-stone-700 privacy-blur whitespace-nowrap">{fmt(row.openingNominal)}</td>
                  <td className="py-3 px-2 text-[#2E7D32] font-black privacy-blur whitespace-nowrap">{fmt(row.grossReturnNominal)}</td>
                  <td className="py-3 px-2 text-stone-700 privacy-blur whitespace-nowrap">{fmt(row.grossWithdrawalNominal)}</td>
                  <td className="py-3 px-2 text-[#C62828] font-bold privacy-blur whitespace-nowrap">({fmt(row.taxPaidNominal)})</td>
                  <td className="py-3 px-2 text-[#1976D2] font-black privacy-blur whitespace-nowrap">
                    {fmt(row.netHandNominal)}
                  </td>
                  <td className="py-3 px-2 text-stone-900 font-black text-left privacy-blur whitespace-nowrap">{fmt(row.closingNominal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

