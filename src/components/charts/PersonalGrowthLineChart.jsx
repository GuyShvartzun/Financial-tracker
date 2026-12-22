import React, { useMemo, useState } from 'react';
import { getAccountTotalsForMonth, DEFAULT_EXCHANGE_RATES } from '../../utils/calculations';
import { getCachedRatesForMonth } from '../../utils/exchangeRates';
import { fmtCurrency } from '../../utils/formatters';
import { usePrivacy } from '../../context/PrivacyContext';

export default function PersonalGrowthLineChart({
  userId,
  monthsList = [],
  accounts = [],
  isSingleMember = false,
  isPrivacyMode: propPrivacy,
  roomCurrency = 'ILS',
  rates = DEFAULT_EXCHANGE_RATES,
  selectedMonth = ''
}) {
  const { isPrivacyMode: contextPrivacy } = usePrivacy();
  const isPrivacyMode = propPrivacy ?? contextPrivacy;
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const chartData = useMemo(() => {
    const userAccs = (isSingleMember || !userId)
      ? accounts
      : accounts.filter(a => a.ownerId === userId);

    return (monthsList || []).map((m, idx) => {
      const monthRates = m === selectedMonth ? rates : getCachedRatesForMonth(m);
      const totals = getAccountTotalsForMonth(userAccs, m, monthRates, roomCurrency);
      return {
        month: m,
        total: totals.netWorth,
        liquid: totals.liquid,
        idx
      };
    });
  }, [userId, monthsList, accounts, isSingleMember, roomCurrency, rates, selectedMonth]);

  const width = Math.max(600, chartData.length * 64 + 100);
  const height = 230;
  const padLeft = 36;
  const padRight = 76;
  const padTop = 24;
  const padBottom = 34;

  const allValues = chartData.flatMap(d => [d.total, d.liquid]);
  const rawMin = allValues.length > 0 ? Math.min(...allValues) : 0;
  const rawMax = allValues.length > 0 ? Math.max(...allValues) : 0;
  const range = rawMax - rawMin;
  const pad = range === 0 ? (Math.abs(rawMax) === 0 ? 100 : Math.abs(rawMax) * 0.1) : range * 0.1;
  // Preserve negative floor when net worth is negative so lines never clip below X-axis
  const minVal = rawMin < 0 ? Math.floor(rawMin - pad) : Math.max(0, Math.floor(rawMin - pad));
  const maxVal = Math.ceil(rawMax + pad);

  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;

  const getX = (i) => {
    if (chartData.length <= 1) return padLeft + plotWidth / 2;
    return padLeft + (i / (chartData.length - 1)) * plotWidth;
  };
  const getY = (val) => padTop + ((maxVal - val) / (maxVal - minVal || 1)) * plotHeight;

  const pointsTotal = chartData.map((d, i) => ({
    x: getX(i),
    y: getY(d.total),
    val: d.total,
    month: d.month,
    idx: i
  }));

  const pointsLiquid = chartData.map((d, i) => ({
    x: getX(i),
    y: getY(d.liquid),
    val: d.liquid,
    month: d.month,
    idx: i
  }));

  const pathTotal = pointsTotal.reduce((acc, p, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`, '');
  const pathLiquid = pointsLiquid.reduce((acc, p, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`, '');

  const baselineY = height - padBottom;
  const firstX = pointsTotal[0]?.x ?? padLeft;
  const lastX = pointsTotal[pointsTotal.length - 1]?.x ?? (width - padRight);
  const pathTotalArea = pointsTotal.length > 1
    ? `${pathTotal} L ${lastX} ${baselineY} L ${firstX} ${baselineY} Z`
    : '';

  const activePoint = hoveredIdx !== null ? pointsTotal[hoveredIdx] : null;
  const activeLiquidPoint = hoveredIdx !== null ? pointsLiquid[hoveredIdx] : null;

  const prevPoint = (hoveredIdx !== null && hoveredIdx > 0) ? pointsTotal[hoveredIdx - 1] : null;
  const deltaTotal = (activePoint && prevPoint) ? activePoint.val - prevPoint.val : null;

  const fmt = (val) => fmtCurrency(val, roomCurrency, isPrivacyMode);
  const colWidth = chartData.length > 1 ? plotWidth / (chartData.length - 1) : plotWidth;

  return (
    <div className="bg-[#FFFFFF] dark:bg-[#1A1D27] border border-[#E8E2D8] dark:border-stone-800 p-4 sm:p-6 rounded-2xl shadow-xs space-y-4 relative transition-all duration-200">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100">
            {isSingleMember ? 'התפתחות ההון לאורך החודשים' : 'התפתחות אישית לאורך החודשים'}
          </h3>
          <p className="text-xs text-stone-500 dark:text-stone-400">מעקב היסטורי של סך ההון וההון הנזיל על גבי ציר הזמן</p>
        </div>
        <div className="flex items-center gap-4 text-xs font-bold">
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-[#2E7D32] dark:bg-emerald-500"></span>
            <span className="text-stone-700 dark:text-stone-300">סך הון נטו</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-0.5 border-t-2 border-dashed border-[#1976D2] dark:border-blue-400"></span>
            <span className="text-stone-700 dark:text-stone-300">הון נזיל</span>
          </div>
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="py-10 text-center bg-[#FAF7F2] dark:bg-stone-900/40 border border-dashed border-[#DDD6CA] dark:border-stone-800 rounded-xl text-stone-500 dark:text-stone-400 text-xs">
          אין עדיין חודשים להצגה בגרף ההתפתחות.
        </div>
      ) : (
        <div className="relative">
          {/* Tooltip positioned outside scroll wrapper so it stays visible on mobile */}
          {activePoint && (
            <div 
              className="mb-2 sm:mb-0 sm:absolute sm:top-2 sm:left-3 z-20 pointer-events-none bg-white/95 dark:bg-[#1E2230]/95 backdrop-blur-md border border-[#C8E6C9] dark:border-emerald-800/60 p-2.5 sm:p-3 rounded-xl shadow-lg text-xs space-y-1 min-w-[160px] text-right font-sans"
              dir="rtl"
            >
              <div className="font-black text-stone-900 dark:text-stone-100 border-b border-stone-100 dark:border-stone-800 pb-1 flex items-center justify-between gap-2">
                <span>חודש: {activePoint.month}</span>
                {deltaTotal !== null && (
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded privacy-blur ${
                    isPrivacyMode
                      ? 'text-stone-500 bg-stone-100 dark:bg-stone-800'
                      : deltaTotal >= 0 
                      ? 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40' 
                      : 'text-red-700 bg-red-50 dark:bg-red-950/40'
                  }`}>
                    {isPrivacyMode
                      ? fmt(deltaTotal)
                      : (deltaTotal >= 0 ? `+${fmt(deltaTotal)}` : fmt(deltaTotal))}
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-stone-500 dark:text-stone-400">סך הון נטו:</span>
                <strong className="text-[#2E7D32] dark:text-emerald-400 font-black privacy-blur">
                  {fmt(activePoint.val)}
                </strong>
              </div>
              {activeLiquidPoint && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-stone-500 dark:text-stone-400">הון נזיל:</span>
                  <strong className="text-[#1976D2] dark:text-blue-400 font-bold privacy-blur">
                    {fmt(activeLiquidPoint.val)}
                  </strong>
                </div>
              )}
            </div>
          )}

          <div className="w-full overflow-x-auto">
            <div style={{ minWidth: `${Math.max(480, chartData.length * 60)}px` }} className={isPrivacyMode ? 'privacy-chart' : ''}>
              <svg 
                viewBox={`0 0 ${width} ${height}`} 
                role="img"
                aria-label="גרף התפתחות הון לאורך זמן"
                className="w-full h-auto select-none"
                onMouseLeave={() => setHoveredIdx(null)}
              >
                <defs>
                  <linearGradient id="totalAreaGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2E7D32" stopOpacity="0.18" />
                    <stop offset="100%" stopColor="#2E7D32" stopOpacity="0.0" />
                  </linearGradient>
                </defs>

                {/* Grid lines & Y-axis labels inside right margin */}
                {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                  const y = padTop + ratio * plotHeight;
                  const val = Math.round(maxVal - ratio * (maxVal - minVal));
                  return (
                    <g key={idx}>
                      <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#F2ECE1" strokeDasharray="3 3" />
                      <text x={width - padRight + 8} y={y + 3} fill="#A8A29E" fontSize="9.5" textAnchor="start" className="privacy-blur">
                        {fmt(val)}
                      </text>
                    </g>
                  );
                })}

                {pathTotalArea && (
                  <path d={pathTotalArea} fill="url(#totalAreaGradient)" />
                )}

                <g className="privacy-blur">
                  {pointsTotal.length > 1 && (
                    <path d={pathTotal} fill="none" stroke="#2E7D32" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="animate-draw-line" />
                  )}

                  {pointsLiquid.length > 1 && (
                    <path d={pathLiquid} fill="none" stroke="#1976D2" strokeWidth="2.5" strokeDasharray="5 3" strokeLinecap="round" strokeLinejoin="round" />
                  )}

                  {activePoint && (
                    <line
                      x1={activePoint.x}
                      y1={padTop}
                      x2={activePoint.x}
                      y2={height - padBottom}
                      stroke="#94A3B8"
                      strokeWidth="1.5"
                      strokeDasharray="2 2"
                    />
                  )}

                  {/* Wide invisible hit targets per month for easy mouse & touch interaction */}
                  {pointsTotal.map((p, i) => (
                    <rect
                      key={`hit-${i}`}
                      x={p.x - colWidth / 2}
                      y={padTop}
                      width={colWidth}
                      height={plotHeight + padBottom}
                      fill="transparent"
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredIdx(i)}
                      onClick={() => setHoveredIdx(hoveredIdx === i ? null : i)}
                    />
                  ))}

                  {pointsTotal.map((p, i) => {
                    const isHovered = hoveredIdx === i;
                    return (
                      <g key={`total-${i}`} className="pointer-events-none">
                        <circle 
                          cx={p.x} 
                          cy={p.y} 
                          r={isHovered ? "6" : "4"} 
                          fill="#FFFFFF" 
                          stroke="#2E7D32" 
                          strokeWidth={isHovered ? "3.5" : "2.5"} 
                          className="transition-all duration-150"
                        />
                        <title>{isPrivacyMode ? `חודש: ${p.month} | [מוסתר במצב פרטיות]` : `חודש: ${p.month} | סך הון: ${fmtCurrency(p.val, roomCurrency)}`}</title>
                      </g>
                    );
                  })}

                  {pointsLiquid.map((p, i) => {
                    const isHovered = hoveredIdx === i;
                    return (
                      <g key={`liquid-${i}`} className="pointer-events-none">
                        <circle 
                          cx={p.x} 
                          cy={p.y} 
                          r={isHovered ? "5" : "3.5"} 
                          fill="#FFFFFF" 
                          stroke="#1976D2" 
                          strokeWidth={isHovered ? "3" : "2"} 
                          className="transition-all duration-150"
                        />
                        <title>{isPrivacyMode ? `חודש: ${p.month} | [מוסתר במצב פרטיות]` : `חודש: ${p.month} | הון נזיל: ${fmtCurrency(p.val, roomCurrency)}`}</title>
                      </g>
                    );
                  })}
                </g>

                {pointsTotal.map((p, i) => {
                  const isHovered = hoveredIdx === i;
                  return (
                    <text 
                      key={`month-lbl-${i}`} 
                      x={p.x} 
                      y={height - 10} 
                      fill={isHovered ? "#2E7D32" : "#78716C"} 
                      fontSize={isHovered ? "11" : "10"} 
                      fontWeight="bold" 
                      textAnchor="middle"
                      className="cursor-pointer transition-all duration-150"
                      onClick={() => setHoveredIdx(hoveredIdx === i ? null : i)}
                    >
                      {p.month}
                    </text>
                  );
                })}
              </svg>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
