import React, { useState } from 'react';
import { CBS_REFERENCE_GROUPS, CBS_BENCHMARK_META } from '../../constants/cbsData';
import { fmtCurrency } from '../../utils/formatters';
import { convertCurrency, DEFAULT_EXCHANGE_RATES } from '../../utils/calculations';
import { usePrivacy } from '../../context/PrivacyContext';

/**
 * Standard normal CDF approximation (Abramowitz & Stegun 7.1.26, max error < 1.5e-7).
 */
function normalCdf(z) {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const erf = 1 - (((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t) * Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

/**
 * Estimates percentile using a log-normal wealth distribution anchored to (median, mean):
 *  - median -> exact 50th percentile
 *  - mean -> ~70th–74th percentile depending on skewness (sigma = sqrt(2 * ln(mean / median)))
 */
export function estimateWealthPercentile(userVal, medianVal, avgVal) {
  const val = Number(userVal) || 0;
  const med = Number(medianVal) || Number(avgVal) || 0;
  const avg = Number(avgVal) || med;
  if (!med || med <= 0) return 50;
  if (val <= 0) return 1;

  const ratio = avg > med ? avg / med : 1.5;
  const sigma = Math.max(0.35, Math.sqrt(2 * Math.log(ratio)));
  const z = Math.log(val / med) / sigma;
  const pct = Math.round(normalCdf(z) * 100);
  return Math.min(99, Math.max(1, pct));
}

export default function DemographicBox({
  netWorth,
  liquid,
  nonLiquid,
  isCouple,
  label,
  isPrivacyMode: propPrivacy,
  roomCurrency = 'ILS',
  rates = DEFAULT_EXCHANGE_RATES
}) {
  const { isPrivacyMode: contextPrivacy } = usePrivacy();
  const isPrivacyMode = propPrivacy ?? contextPrivacy;
  const [selectedAgeBracket, setSelectedAgeBracket] = useState('20-29');
  const [referenceGroup, setReferenceGroup] = useState('working'); // 'working' | 'all_israel'

  const groupDef = CBS_REFERENCE_GROUPS[referenceGroup] || CBS_REFERENCE_GROUPS.working;
  const dataset = isCouple ? groupDef.data.couple : groupDef.data.single;
  const rawData = dataset[selectedAgeBracket] || dataset['20-29'];

  // Convert ILS-denominated benchmarks into the room's active display currency
  const toRoomCur = (ilsVal) => convertCurrency(ilsVal, 'ILS', roomCurrency, rates);
  const data = {
    avgTotal: toRoomCur(rawData.avgTotal),
    medianTotal: toRoomCur(rawData.medianTotal),
    avgLiquid: toRoomCur(rawData.avgLiquid),
    medianLiquid: toRoomCur(rawData.medianLiquid),
    avgNonLiquid: toRoomCur(rawData.avgNonLiquid),
    medianNonLiquid: toRoomCur(rawData.medianNonLiquid)
  };

  const pTotal = estimateWealthPercentile(netWorth, data.medianTotal, data.avgTotal);
  const pLiquid = estimateWealthPercentile(liquid, data.medianLiquid, data.avgLiquid);
  const pNonLiquid = estimateWealthPercentile(nonLiquid, data.medianNonLiquid, data.avgNonLiquid);

  const fmt = (v) => fmtCurrency(v, roomCurrency, isPrivacyMode);
  const displayYear = isPrivacyMode ? '••••' : CBS_BENCHMARK_META.year;

  return (
    <div className="bg-[#FFFFFF] border border-[#E8E2D8] p-5 sm:p-6 rounded-2xl shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E2D8] pb-3">
        <div>
          <h3 className="text-base font-bold text-stone-900">{label}</h3>
          <span className="text-[11px] text-stone-500 block mt-0.5">
            אומדן מכויל להון פיננסי נטו (ללא נדל״ן) — ממוצע, חציון ואחוזון לוג-נורמלי
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Reference Population Toggle */}
          <div className="inline-flex bg-[#FAF7F2] border border-[#DDD6CA] rounded-xl p-0.5 text-[11px] font-bold">
            {Object.values(CBS_REFERENCE_GROUPS).map((g) => (
              <button
                key={g.id}
                type="button"
                disabled={isPrivacyMode}
                onClick={() => setReferenceGroup(g.id)}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  referenceGroup === g.id
                    ? 'bg-[#FFFFFF] text-[#2E7D32] shadow-xs border border-[#C8E6C9]'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor={`age-bracket-${isCouple ? 'couple' : 'single'}`} className="text-xs text-stone-600 font-bold">
              קבוצת גיל:
            </label>
            <select
              id={`age-bracket-${isCouple ? 'couple' : 'single'}`}
              value={selectedAgeBracket}
              disabled={isPrivacyMode}
              onChange={(e) => setSelectedAgeBracket(e.target.value)}
              className="bg-[#FAF7F2] border border-[#DDD6CA] text-stone-900 font-bold text-xs rounded-xl px-3 py-1.5 outline-none focus:border-[#4A90E2] cursor-pointer privacy-blur"
            >
              <option value="20-29">גילאי 20-29</option>
              <option value="30-39">גילאי 30-39</option>
              <option value="40-49">גילאי 40-49</option>
              <option value="50-59">גילאי 50-59</option>
              <option value="60+">גילאי 60 ומעלה</option>
            </select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs privacy-blur">
        <div className="bg-[#FAF7F2] p-4 rounded-xl border border-[#C8E6C9] space-y-2">
          <div className="flex justify-between items-center border-b border-[#E8E2D8] pb-2">
            <span className="font-bold text-stone-900">סך הון כולל נטו</span>
            <span className="text-[10px] bg-[#E8F5E9] text-[#2E7D32] border border-[#C8E6C9] px-2 py-0.5 rounded-md font-bold">
              {isPrivacyMode ? 'אחוזון ••%' : `אחוזון ${pTotal}%`}
            </span>
          </div>
          <div className="text-lg font-black text-[#2E7D32]">{fmt(netWorth)}</div>
          <div className="space-y-1 text-[11px] text-stone-600 pt-1">
            <div className="flex justify-between">
              <span>ממוצע ייחוס:</span>
              <strong className="text-stone-900">{fmt(data.avgTotal)}</strong>
            </div>
            <div className="flex justify-between">
              <span>חציון ייחוס:</span>
              <strong className="text-stone-700">{fmt(data.medianTotal)}</strong>
            </div>
          </div>
        </div>

        <div className="bg-[#FAF7F2] p-4 rounded-xl border border-[#BBDEFB] space-y-2">
          <div className="flex justify-between items-center border-b border-[#E8E2D8] pb-2">
            <span className="font-bold text-stone-900">סך הון נזיל</span>
            <span className="text-[10px] bg-[#E3F2FD] text-[#1976D2] border border-[#BBDEFB] px-2 py-0.5 rounded-md font-bold">
              {isPrivacyMode ? 'אחוזון ••%' : `אחוזון ${pLiquid}%`}
            </span>
          </div>
          <div className="text-lg font-black text-[#1976D2]">{fmt(liquid)}</div>
          <div className="space-y-1 text-[11px] text-stone-600 pt-1">
            <div className="flex justify-between">
              <span>ממוצע ייחוס:</span>
              <strong className="text-stone-900">{fmt(data.avgLiquid)}</strong>
            </div>
            <div className="flex justify-between">
              <span>חציון ייחוס:</span>
              <strong className="text-stone-700">{fmt(data.medianLiquid)}</strong>
            </div>
          </div>
        </div>

        <div className="bg-[#FAF7F2] p-4 rounded-xl border border-[#E1BEE7] space-y-2">
          <div className="flex justify-between items-center border-b border-[#E8E2D8] pb-2">
            <span className="font-bold text-stone-900">סך הון לא נזיל</span>
            <span className="text-[10px] bg-[#F3E5F5] text-[#7B1FA2] border border-[#E1BEE7] px-2 py-0.5 rounded-md font-bold">
              {isPrivacyMode ? 'אחוזון ••%' : `אחוזון ${pNonLiquid}%`}
            </span>
          </div>
          <div className="text-lg font-black text-[#7B1FA2]">{fmt(nonLiquid)}</div>
          <div className="space-y-1 text-[11px] text-stone-600 pt-1">
            <div className="flex justify-between">
              <span>ממוצע ייחוס:</span>
              <strong className="text-stone-900">{fmt(data.avgNonLiquid)}</strong>
            </div>
            <div className="flex justify-between">
              <span>חציון ייחוס:</span>
              <strong className="text-stone-700">{fmt(data.medianNonLiquid)}</strong>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-[#FAF7F2] p-3 rounded-xl border border-[#E8E2D8] text-[11px] text-stone-500 leading-relaxed">
        <strong>מקור ומתודולוגיה ({displayYear}):</strong> הלמ״ס אינה מפרסמת סקר ישיר של שווי נטו לפי גיל; הנתונים הם <strong>אומדן מכויל להון פיננסי נטו</strong> (נזיל + פנסיוני, ללא שווי דירת מגורים) המבוסס על נתוני <em>תיק הנכסים הפיננסיים של הציבור בבנק ישראל</em> ({isPrivacyMode ? '•••' : CBS_BENCHMARK_META.boiPortfolioTrillionILS} טריליון ₪), <em>סקר הוצאות והכנסות משק הבית ונתוני פנסיה של הלמ״ס</em>, ו<em>דוח העושר העולמי של UBS ({displayYear})</em>. קבוצת ייחוס פעילה: <strong>{groupDef.description}</strong>.
      </div>
    </div>
  );
}
