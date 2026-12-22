import React, { useState, useEffect, useMemo } from 'react';
import { Landmark } from 'lucide-react';
import { PENSION_TRACKS } from '../../constants/pensionTracks';
import { getDynamicHistoricalReturn, getAccountTotalsForMonth, getLatestExistingMonth, DEFAULT_EXCHANGE_RATES } from '../../utils/calculations';
import { calculatePensionSimulation } from '../../utils/calculators/pensionEngine';
import { fmtCurrency } from '../../utils/formatters';
import { usePrivacy } from '../../context/PrivacyContext';

const DEFAULT_PENSION = {
  balance: '',
  monthlyDeposit: '',
  currentAge: '',
  retireAge: '',
  trackId: 'sp500', 
  customReturnRate: '',
  managementFeeDeposit: '',
  managementFeeBalance: '', 
  annualInflationRate: '',
  annualDepositGrowth: '',
  annuityFactor: ''
};

export default function PensionCalculator({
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
  const preferredUid = (activeUserId && users.some(u => (u.uid || u.id) === activeUserId))
    ? activeUserId
    : (users[0]?.uid || users[0]?.id || 'single');

  const [activePensionUser, setActivePensionUser] = useState(isSingleUser ? singleUserUid : preferredUid);

  useEffect(() => {
    if (isSingleUser && singleUserUid && activePensionUser !== singleUserUid) {
      setActivePensionUser(singleUserUid);
    } else if (!isSingleUser) {
      const target = (activeUserId && users.some(u => (u.uid || u.id) === activeUserId))
        ? activeUserId
        : (users[0]?.uid || users[0]?.id || 'single');
      if (target && (!activePensionUser || !users.some(u => (u.uid || u.id) === activePensionUser))) {
        setActivePensionUser(target);
      }
    }
  }, [users, activePensionUser, isSingleUser, singleUserUid, activeUserId]);

  const fmt = (val) => fmtCurrency(val, roomCurrency, isPrivacyMode);
  const pensionMap = calculatorsData?.pension || {};
  const pensionData = pensionMap[activePensionUser] || DEFAULT_PENSION;

  const memberLongMap = useMemo(() => {
    const map = {};
    (users || []).forEach(member => {
      const memberUid = member.uid || member.id;
      const memberAccs = isSingleUser ? accounts : accounts.filter(a => a.ownerId === memberUid);
      map[memberUid] = getAccountTotalsForMonth(memberAccs, effectiveMonth, rates, roomCurrency).long;
    });
    return map;
  }, [accounts, users, effectiveMonth, isSingleUser, rates, roomCurrency]);

  const activeUserLong = memberLongMap[activePensionUser] ?? getAccountTotalsForMonth(accounts, effectiveMonth, rates, roomCurrency).long;

  const handlePensionChange = (field, value) => {
    const currentData = pensionMap[activePensionUser] || DEFAULT_PENSION;
    onUpdateData('pension', {
      ...pensionMap,
      [activePensionUser]: { ...currentData, [field]: value }
    });
  };

  const remainingYears = Math.max(0, (parseInt(pensionData.retireAge, 10) || 67) - (parseInt(pensionData.currentAge, 10) || 30));
  const selectedTrack = PENSION_TRACKS.find(t => t.id === pensionData.trackId) || PENSION_TRACKS[0];
  const dynamicReturn = getDynamicHistoricalReturn(selectedTrack, Math.max(1, remainingYears));
  const nominalReturnRate = pensionData.trackId === 'custom' 
    ? (parseFloat(pensionData.customReturnRate) || 0) 
    : (dynamicReturn ?? selectedTrack.base10);

  const pensionSimulationResult = useMemo(
    () => calculatePensionSimulation(pensionData, nominalReturnRate),
    [pensionData, nominalReturnRate]
  );

  return (
    <div className="bg-[#FFFFFF] border border-[#E8E2D8] p-3.5 sm:p-6 rounded-2xl space-y-6 shadow-xs font-sans max-w-full overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E2D8] pb-4 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#F3E5F5] text-[#7B1FA2] border border-[#E1BEE7] flex items-center justify-center shrink-0 shadow-xs">
            <Landmark className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-lg sm:text-xl font-bold text-stone-900">סימולטור פנסיוני</h3>
            <p className="text-xs text-stone-500 mt-0.5">חיזוי צבירה וקצבה פנסיונית לפי מסלולי השקעה</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 min-w-0">
          {users.map(member => {
            const memberUid = member.uid || member.id;
            const longBalance = memberLongMap[memberUid] || 0;
            const isActive = isSingleUser || activePensionUser === memberUid;
            return (
              <button
                key={memberUid}
                type="button"
                onClick={() => {
                  setActivePensionUser(memberUid);
                  const currentData = pensionMap[memberUid] || (isSingleUser && Object.values(pensionMap)[0]) || DEFAULT_PENSION;
                  // Non-destructive switch: only pre-fill balance when empty (or explicit single-user pull)
                  if (isSingleUser || currentData.balance === '' || currentData.balance === undefined) {
                    onUpdateData('pension', {
                      ...pensionMap,
                      [memberUid]: { ...currentData, balance: Math.round(longBalance) || '' }
                    });
                  }
                }}
                className={`py-2 px-3.5 font-bold text-xs rounded-xl border transition shadow-xs cursor-pointer max-w-full break-words text-right ${
                  isActive 
                    ? 'bg-[#E8F5E9] text-[#2E7D32] border-[#C8E6C9]' 
                    : 'bg-[#FAF7F2] hover:bg-[#F2ECE1] text-stone-700 border-[#DDD6CA]'
                }`}
                title={isSingleUser ? `משיכת צבירה פנסיונית עדכנית (${effectiveMonth})` : `מעבר לנתוני ${member.displayName || member.name}`}
              >
                {isSingleUser ? (
                  <span>משוך נתוני {member.displayName || member.name} (<span className="privacy-blur">{fmt(longBalance)}</span>)</span>
                ) : (
                  <span>עבור לנתוני {member.displayName || member.name} (<span className="privacy-blur">{fmt(longBalance)}</span>)</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 min-w-0">
        <div className="lg:col-span-2 space-y-5 min-w-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                <label className="text-xs text-stone-700 font-bold">צבירה פנסיונית קיימת:</label>
                <button
                  type="button"
                  onClick={() => handlePensionChange('balance', Math.round(activeUserLong) || 0)}
                  className="text-[10px] font-bold text-[#7B1FA2] hover:underline cursor-pointer"
                  title={`סנכרן מיתרת טווח ארוך (${effectiveMonth})`}
                >
                  משוך מהתיק (<span className="privacy-blur">{fmt(activeUserLong)}</span>)
                </button>
              </div>
              <input
                type={isPrivacyMode ? "password" : "number"}
                step="any"
                value={pensionData.balance ?? ''}
                onChange={(e) => handlePensionChange('balance', e.target.value)}
                className="w-full min-w-0 bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold rounded-xl p-2.5 text-xs outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur"
              />
            </div>

            <div className="min-w-0">
              <label className="text-xs text-stone-700 font-bold block mb-1">הפקדה חודשית נוכחית (₪):</label>
              <input
                type={isPrivacyMode ? "password" : "number"}
                step="any"
                value={pensionData.monthlyDeposit ?? ''}
                onChange={(e) => handlePensionChange('monthlyDeposit', e.target.value)}
                className="w-full min-w-0 bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold rounded-xl p-2.5 text-xs outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur"
              />
            </div>

            <div className="min-w-0">
              <label className="text-xs text-stone-700 font-bold block mb-1">גיל נוכחי:</label>
              <input
                type={isPrivacyMode ? "password" : "number"}
                step="any"
                value={pensionData.currentAge ?? ''}
                onChange={(e) => handlePensionChange('currentAge', e.target.value)}
                className="w-full min-w-0 bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold rounded-xl p-2.5 text-xs outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur"
              />
            </div>

            <div className="min-w-0">
              <label className="text-xs text-stone-700 font-bold block mb-1">גיל פרישה מתוכנן:</label>
              <input
                type={isPrivacyMode ? "password" : "number"}
                step="any"
                value={pensionData.retireAge ?? ''}
                onChange={(e) => handlePensionChange('retireAge', e.target.value)}
                className="w-full min-w-0 bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold rounded-xl p-2.5 text-xs outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur"
              />
            </div>
          </div>

          <div className="bg-[#FAF7F2] p-3.5 sm:p-5 rounded-2xl border border-[#E8E2D8] space-y-3 min-w-0">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <label className="text-xs font-bold text-stone-800 block">בחר מסלול השקעה רשמי:</label>
              <span className="text-[11px] text-[#7B1FA2] font-bold bg-[#F3E5F5] px-2 py-0.5 rounded border border-[#E1BEE7] shrink-0">
                אופק זמן מחושב: <span className="privacy-blur">{isPrivacyMode ? '••' : remainingYears}</span> שנים
              </span>
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
              {PENSION_TRACKS.map(track => {
                const dynamicTrackReturn = getDynamicHistoricalReturn(track, remainingYears);
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => handlePensionChange('trackId', track.id)}
                    className={`p-3 rounded-xl border text-right transition flex flex-col justify-between cursor-pointer min-w-0 ${
                      pensionData.trackId === track.id ? 'bg-[#F3E5F5] border-[#BA68C8] shadow-xs' : 'bg-[#FFFFFF] border-[#E8E2D8] hover:bg-[#F2ECE1]'
                    }`}
                  >
                    <div className="flex flex-wrap justify-between items-center gap-1.5 w-full">
                      <span className="text-xs font-bold text-stone-900">{track.name}</span>
                      {track.id !== 'custom' && (
                        <span className="text-[11px] font-black text-[#7B1FA2] bg-[#FFFFFF] px-2 py-0.5 rounded border border-[#E1BEE7] privacy-blur shrink-0">
                          ~{isPrivacyMode ? '•••%' : `${dynamicTrackReturn}%`} שנתי
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-stone-500 mt-1 leading-tight">{track.desc}</p>
                  </button>
                );
              })}
            </div>

            {pensionData.trackId === 'custom' && (
              <div className="pt-2">
                <label className="text-xs text-stone-700 font-bold block mb-1">תשואה שנתית מותאמת אישית (%):</label>
                <input
                  type={isPrivacyMode ? "password" : "number"}
                  step="any"
                  value={pensionData.customReturnRate ?? ''}
                  onChange={(e) => handlePensionChange('customReturnRate', e.target.value)}
                  className="w-36 max-w-full bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold text-xs rounded-xl p-2.5 outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur"
                />
              </div>
            )}
          </div>

          <div className="bg-[#FAF7F2] p-3.5 sm:p-5 rounded-2xl border border-[#E8E2D8] space-y-3 min-w-0">
            <span className="text-xs font-bold text-stone-800 block">דמי ניהול, אינפלציה ומקדמי קצבה:</span>
            
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs min-w-0">
              <div className="min-w-0">
                <label className="text-xs text-stone-700 font-bold block mb-1">דמי ניהול מהפקדה (%):</label>
                <input
                  type={isPrivacyMode ? "password" : "number"}
                  step="any"
                  value={pensionData.managementFeeDeposit ?? ''}
                  onChange={(e) => handlePensionChange('managementFeeDeposit', e.target.value)}
                  className="w-full min-w-0 bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold text-xs rounded-xl p-2.5 outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur"
                />
              </div>

              <div className="min-w-0">
                <label className="text-xs text-stone-700 font-bold block mb-1">דמי ניהול מצבירה (%):</label>
                <input
                  type={isPrivacyMode ? "password" : "number"}
                  step="any"
                  value={pensionData.managementFeeBalance ?? ''}
                  onChange={(e) => handlePensionChange('managementFeeBalance', e.target.value)}
                  className="w-full min-w-0 bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold text-xs rounded-xl p-2.5 outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur"
                />
              </div>

              <div className="min-w-0">
                <label className="text-xs text-stone-700 font-bold block mb-1">אינפלציה שנתית (%):</label>
                <input
                  type={isPrivacyMode ? "password" : "number"}
                  step="any"
                  value={pensionData.annualInflationRate ?? ''}
                  onChange={(e) => handlePensionChange('annualInflationRate', e.target.value)}
                  className="w-full min-w-0 bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold text-xs rounded-xl p-2.5 outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur"
                />
              </div>

              <div className="min-w-0">
                <label className="text-xs text-stone-700 font-bold block mb-1">מקדם קצבה (200):</label>
                <input
                  type={isPrivacyMode ? "password" : "number"}
                  step="any"
                  value={pensionData.annuityFactor ?? ''}
                  onChange={(e) => handlePensionChange('annuityFactor', e.target.value)}
                  className="w-full min-w-0 bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold text-xs rounded-xl p-2.5 outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur"
                />
              </div>
            </div>

            <div className="pt-1">
              <label className="text-xs text-stone-700 font-bold block mb-1">גידול שנתי ממוצע בהפקדות (קידום שכר %):</label>
              <input
                type={isPrivacyMode ? "password" : "number"}
                step="any"
                value={pensionData.annualDepositGrowth ?? ''}
                onChange={(e) => handlePensionChange('annualDepositGrowth', e.target.value)}
                className="w-36 max-w-full bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 font-bold text-xs rounded-xl p-2.5 outline-none focus:border-[#2E7D32] focus:ring-1 focus:ring-[#2E7D32] transition privacy-blur"
              />
            </div>
          </div>
        </div>

        <div className="bg-[#FAF7F2] p-4 sm:p-6 rounded-2xl border border-[#E8E2D8] flex flex-col justify-between space-y-6 shadow-xs min-w-0">
          <div className="space-y-4 min-w-0">
            <div className="p-4 bg-[#FFFFFF] rounded-2xl border border-[#E1BEE7] space-y-1 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card min-w-0">
              <span className="text-xs text-stone-500 font-bold block">
                צבירה משוערת בגיל פרישה (<span className="privacy-blur">{isPrivacyMode ? '••' : (pensionData.retireAge || 67)}</span>) בכוח קנייה של היום:
              </span>
              <div className="text-2xl sm:text-3xl font-black text-[#7B1FA2] mt-1 tracking-tight privacy-blur break-words">
                {fmt(pensionSimulationResult.finalRealBalance)}
              </div>
              <div className="text-xs font-bold text-stone-500 mt-0.5 break-words">
                (סכום נומינלי: <span className="privacy-blur font-bold">{fmt(pensionSimulationResult.finalNominalBalance)}</span>)
              </div>
            </div>

            <div className="p-4 bg-[#FFFFFF] rounded-2xl border border-[#C8E6C9] space-y-1 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card min-w-0">
              <span className="text-xs text-stone-500 font-bold block">קצבה חודשית צפויה בפרישה (ברוטו, בכוח קנייה של היום):</span>
              <div className="text-2xl font-black text-[#2E7D32] privacy-blur break-words">
                {fmt(pensionSimulationResult.realMonthlyAnnuity)}
              </div>
              <div className="text-xs font-bold text-stone-500 mt-0.5 break-words">
                (קצבה נומינלית ברוטו: <span className="privacy-blur font-bold">{fmt(pensionSimulationResult.nominalMonthlyAnnuity)}</span>)
              </div>
              <div className="text-[10px] text-stone-400 mt-1 font-bold">
                לפי מקדם קצבה של <span className="privacy-blur">{isPrivacyMode ? '•••' : pensionSimulationResult.annuityFactor}</span> (לפני מס הכנסה / קיבוע זכויות)
              </div>
            </div>

            <div className="space-y-2 text-xs border-t border-[#E8E2D8] pt-3">
              <div className="flex flex-wrap justify-between gap-1 text-stone-700">
                <span>תקופת חיסכון נותרת:</span>
                <strong className="text-stone-900 privacy-blur">{isPrivacyMode ? '••' : pensionSimulationResult.years} שנים</strong>
              </div>
              <div className="flex flex-wrap justify-between gap-1 text-stone-700">
                <span>תשואה משוערת למסלול (<span className="privacy-blur">{isPrivacyMode ? '••' : remainingYears}</span> שנים):</span>
                <strong className="text-[#7B1FA2] privacy-blur">{isPrivacyMode ? '•••%' : `${nominalReturnRate.toFixed(1)}%`}</strong>
              </div>
              <div className="flex flex-wrap justify-between gap-1 text-stone-700">
                <span>סה"כ הפקדות מצטברות:</span>
                <div className="text-left">
                  <strong className="text-stone-900 privacy-blur">{fmt(pensionSimulationResult.totalRealDeposited)}</strong>
                  <span className="text-[10px] text-stone-500 block">(נומינלי: <span className="privacy-blur">{fmt(pensionSimulationResult.totalNominalDeposited)}</span>)</span>
                </div>
              </div>
              {pensionSimulationResult.totalFeeDragReal > 0 && (
                <div className="flex flex-wrap justify-between gap-1 text-stone-700">
                  <span>עלות מצטברת של דמי ניהול (בערכי היום):</span>
                  <strong className="text-[#C62828] privacy-blur">-{fmt(pensionSimulationResult.totalFeeDragReal)}</strong>
                </div>
              )}
            </div>
          </div>

          <div className="bg-[#FFFFFF] p-3 rounded-xl border border-[#E8E2D8] text-[11px] text-stone-500">
            <strong>הערת ייחוס:</strong> התשואות המשוערות מבוססות על הנחות ממוצעים היסטוריים לפי אופק ההשקעה (<span className="privacy-blur">{isPrivacyMode ? '••' : remainingYears}</span> שנים) ואינן מהוות התחייבות לתשואה עתידית או ייעוץ פנסיוני אישי.
          </div>
        </div>
      </div>
    </div>
  );
}
