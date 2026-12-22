import React, { useMemo } from 'react';
import { Printer, Share2, Copy, X, Download } from 'lucide-react';
import { fmtCurrency, normalizeCurrencyCode } from '../../utils/formatters';
import {
  sortAccountsByDataEntryOrder,
  convertCurrency,
  DEFAULT_EXCHANGE_RATES
} from '../../utils/calculations';
import { useToast } from '../../context/ToastContext';

const CATEGORY_LABELS = {
  short: 'טווח קצר',
  medium: 'טווח בינוני',
  long: 'טווח ארוך',
  liability: 'התחייבות'
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getFormattedDate() {
  try {
    return new Intl.DateTimeFormat('he-IL', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function isStandalonePwaMode() {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      window.navigator?.standalone === true
    );
  } catch {
    return false;
  }
}

/**
 * Builds a clean Hebrew plain-text summary suitable for clipboard / WhatsApp sharing.
 */
export function buildPlainTextSummary({
  roomName = 'החדר הפיננסי',
  selectedMonth = '',
  roomStats = {},
  budgetTotals = {},
  roomCurrency = 'ILS',
  isPrivacyMode = false
}) {
  const totalIncome = budgetTotals?.totalIncome || 0;
  const totalFixed = budgetTotals?.totalFixed || 0;
  const totalVar = budgetTotals?.totalVar || 0;
  const totalSavings = budgetTotals?.totalSavings || 0;
  const freeCashflow = totalIncome - totalFixed - totalVar - totalSavings;
  const savingsPct = budgetTotals?.savingsPct || 0;

  return [
    `📊 דוח מצב פיננסי חודשי — ${roomName} (${selectedMonth || 'נוכחי'})`,
    '',
    '💰 תמונת מצב מאקרו:',
    `• הון נקי כולל: ${fmtCurrency(roomStats?.netWorth || 0, roomCurrency, isPrivacyMode)}`,
    `• נכסים נזילים: ${fmtCurrency(roomStats?.liquid || 0, roomCurrency, isPrivacyMode)}`,
    `• נכסים לא-נזילים: ${fmtCurrency(roomStats?.nonLiquid || 0, roomCurrency, isPrivacyMode)}`,
    `• התחייבויות: ${fmtCurrency(roomStats?.liabilities || 0, roomCurrency, isPrivacyMode)}`,
    `• קרן חירום: ${isPrivacyMode ? '••' : `${(roomStats?.emergencyMonths || 0).toFixed(1)} חודשים`}`,
    '',
    '🧾 סיכום תקציב חודשי:',
    `• הכנסות נטו: ${fmtCurrency(totalIncome, roomCurrency, isPrivacyMode)}`,
    `• הוצאות קבועות: ${fmtCurrency(totalFixed, roomCurrency, isPrivacyMode)}`,
    `• הוצאות משתנות: ${fmtCurrency(totalVar, roomCurrency, isPrivacyMode)}`,
    `• חיסכון והשקעה: ${fmtCurrency(totalSavings, roomCurrency, isPrivacyMode)} (${isPrivacyMode ? '••%' : `${savingsPct.toFixed(1)}%`})`,
    `• יתרה פנויה: ${fmtCurrency(freeCashflow, roomCurrency, isPrivacyMode)}`
  ].join('\n');
}

/**
 * Generates a self-contained, print/PDF-ready RTL Hebrew HTML document.
 * Safe to open in Safari/Chrome, share via iOS/Android Share Sheet, or save locally.
 */
export function buildStandaloneReportHtml({
  roomName = 'החדר הפיננסי',
  selectedMonth = '',
  roomStats = {},
  budgetTotals = {},
  accounts = [],
  users = [],
  roomCurrency = 'ILS',
  rates = DEFAULT_EXCHANGE_RATES,
  isPrivacyMode = false,
  autoPrint = false
}) {
  const sortedAccounts = sortAccountsByDataEntryOrder(accounts || []);
  const generatedDate = getFormattedDate();
  const totalIncome = budgetTotals?.totalIncome || 0;
  const totalFixed = budgetTotals?.totalFixed || 0;
  const totalVar = budgetTotals?.totalVar || 0;
  const totalSavings = budgetTotals?.totalSavings || 0;
  const freeCashflow = totalIncome - totalFixed - totalVar - totalSavings;
  const savingsPct = budgetTotals?.savingsPct || 0;
  const showOwnerColumn = (users || []).length > 1;

  const getOwnerName = (ownerId) => {
    const member = (users || []).find((u) => (u.uid || u.id) === ownerId);
    return member?.displayName || member?.name || '—';
  };

  const accountRows = sortedAccounts.length === 0
    ? '<p style="font-size:12px;color:#57534E;">אין חשבונות רשומים בחדר זה.</p>'
    : `
      <table>
        <thead>
          <tr>
            <th>שם החשבון</th>
            ${showOwnerColumn ? '<th>בעלים</th>' : ''}
            <th>קטגוריה</th>
            <th class="num">יתרה</th>
          </tr>
        </thead>
        <tbody>
          ${sortedAccounts.map((acc) => {
            const rawVal = acc.balances?.[selectedMonth] ?? 0;
            const accCurr = normalizeCurrencyCode(acc.currency);
            const convertedVal = convertCurrency(rawVal, accCurr, roomCurrency, rates);
            const isLiability = acc.category === 'liability';
            const valStr = accCurr !== roomCurrency
              ? `${fmtCurrency(rawVal, accCurr, isPrivacyMode)} (≈ ${fmtCurrency(convertedVal, roomCurrency, isPrivacyMode)})`
              : fmtCurrency(rawVal, roomCurrency, isPrivacyMode);
            return `
              <tr>
                <td><strong>${escapeHtml(acc.name)}</strong></td>
                ${showOwnerColumn ? `<td>${escapeHtml(getOwnerName(acc.ownerId))}</td>` : ''}
                <td>${escapeHtml(CATEGORY_LABELS[acc.category] || acc.category)}</td>
                <td class="num" style="font-weight:700;color:${isLiability ? '#C62828' : '#2E7D32'};">${escapeHtml(valStr)}</td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>`;

  return `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>דוח פיננסי חודשי - ${escapeHtml(roomName)} (${escapeHtml(selectedMonth || 'נוכחי')})</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Heebo', 'Segoe UI', Roboto, Arial, sans-serif; margin: 0; padding: 16px; background: #FAF7F2; color: #1C1917; direction: rtl; }
    .toolbar { max-width: 820px; margin: 0 auto 12px; display: flex; justify-content: flex-end; gap: 8px; }
    .print-btn { background: #2E7D32; color: #fff; border: 0; border-radius: 10px; padding: 10px 18px; font-weight: 700; font-size: 13px; cursor: pointer; }
    .page { max-width: 820px; margin: 0 auto; background: #fff; border: 1px solid #E8E2D8; border-radius: 16px; padding: 24px; }
    .header { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; border-bottom: 2px solid #2E7D32; padding-bottom: 12px; margin-bottom: 20px; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .logo { width: 40px; height: 40px; border-radius: 10px; background: #E8F5E9; border: 1px solid #C8E6C9; color: #2E7D32; font-weight: 900; font-size: 20px; display: flex; align-items: center; justify-content: center; }
    h1 { margin: 0; font-size: 20px; }
    h2 { font-size: 14px; margin: 20px 0 10px; border-right: 4px solid #2E7D32; padding-right: 8px; }
    .meta { font-size: 12px; color: #57534E; }
    .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-bottom: 10px; }
    .kpi { border: 1px solid #D6D3D1; background: #FAFAF9; border-radius: 10px; padding: 12px; }
    .kpi-label { font-size: 11px; color: #57534E; font-weight: 700; }
    .kpi-val { font-size: 16px; font-weight: 900; margin-top: 4px; }
    .sub-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 8px; font-size: 12px; }
    .sub-item { border: 1px solid #E7E5E4; border-radius: 8px; padding: 8px 10px; display: flex; justify-content: space-between; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #D6D3D1; padding: 8px; text-align: right; }
    th { background: #F5F5F4; color: #44403C; }
    .num { text-align: left; }
    .footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid #D6D3D1; font-size: 11px; color: #78716C; display: flex; justify-content: space-between; }
    @media print {
      @page { size: A4 portrait; margin: 12mm; }
      body { background: #fff; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .toolbar { display: none !important; }
      .page { border: 0; padding: 0; max-width: 100%; }
      tr, .kpi, .header { break-inside: avoid; page-break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="print-btn" onclick="window.print()">🖨️ הדפס / שמור כ-PDF</button>
  </div>
  <div class="page">
    <div class="header">
      <div class="brand">
        <div class="logo">₪</div>
        <div>
          <h1>דוח מצב פיננסי חודשי</h1>
          <div class="meta">${escapeHtml(roomName)} • חודש דיווח: <strong>${escapeHtml(selectedMonth || 'נוכחי')}</strong></div>
        </div>
      </div>
      <div class="meta" style="text-align:left;">
        <div>תאריך הפקה: <strong>${escapeHtml(generatedDate)}</strong></div>
        <div>מטבע תצוגה: <strong>${escapeHtml(roomCurrency)}</strong></div>
      </div>
    </div>

    ${isPrivacyMode ? '<div style="margin-bottom:14px;padding:10px;border-radius:8px;border:1px solid #F59E0B;background:#FFFBEB;font-size:12px;font-weight:700;color:#92400E;">מצב פרטיות פעיל — הסכומים בדוח זה מוסתרים.</div>' : ''}

    <h2>1. תמונת מצב מאקרו</h2>
    <div class="kpi-grid">
      <div class="kpi"><div class="kpi-label">הון נקי כולל</div><div class="kpi-val" style="color:#2E7D32;">${escapeHtml(fmtCurrency(roomStats?.netWorth || 0, roomCurrency, isPrivacyMode))}</div></div>
      <div class="kpi"><div class="kpi-label">נכסים נזילים</div><div class="kpi-val" style="color:#1565C0;">${escapeHtml(fmtCurrency(roomStats?.liquid || 0, roomCurrency, isPrivacyMode))}</div></div>
      <div class="kpi"><div class="kpi-label">נכסים לא-נזילים</div><div class="kpi-val" style="color:#6A1B9A;">${escapeHtml(fmtCurrency(roomStats?.nonLiquid || 0, roomCurrency, isPrivacyMode))}</div></div>
      <div class="kpi"><div class="kpi-label">התחייבויות</div><div class="kpi-val" style="color:#C62828;">${escapeHtml(fmtCurrency(roomStats?.liabilities || 0, roomCurrency, isPrivacyMode))}</div></div>
    </div>
    <div class="sub-grid">
      <div class="sub-item"><span>צמיחה חודשית ממוצעת:</span><strong>${escapeHtml(fmtCurrency(roomStats?.avgMonthlyTotalGrowth || 0, roomCurrency, isPrivacyMode))}</strong></div>
      <div class="sub-item"><span>קרן חירום:</span><strong>${escapeHtml(isPrivacyMode ? '••' : `${(roomStats?.emergencyMonths || 0).toFixed(1)} חודשים`)}</strong></div>
      <div class="sub-item"><span>שיעור חיסכון חודשי:</span><strong style="color:#2E7D32;">${escapeHtml(isPrivacyMode ? '••%' : `${savingsPct.toFixed(1)}%`)}</strong></div>
    </div>

    <h2>2. סיכום תקציב חודשי</h2>
    <table>
      <thead>
        <tr>
          <th>סעיף</th>
          <th class="num">סכום חודשי</th>
          <th class="num">אחוז מהכנסה</th>
        </tr>
      </thead>
      <tbody>
        <tr><td><strong>הכנסות נטו</strong></td><td class="num" style="font-weight:900;color:#2E7D32;">${escapeHtml(fmtCurrency(totalIncome, roomCurrency, isPrivacyMode))}</td><td class="num">100%</td></tr>
        <tr><td>הוצאות קבועות</td><td class="num"><strong>${escapeHtml(fmtCurrency(totalFixed, roomCurrency, isPrivacyMode))}</strong></td><td class="num">${escapeHtml(isPrivacyMode ? '••%' : `${(budgetTotals?.fixedPct || 0).toFixed(1)}%`)}</td></tr>
        <tr><td>הוצאות משתנות</td><td class="num"><strong>${escapeHtml(fmtCurrency(totalVar, roomCurrency, isPrivacyMode))}</strong></td><td class="num">${escapeHtml(isPrivacyMode ? '••%' : `${(budgetTotals?.varPct || 0).toFixed(1)}%`)}</td></tr>
        <tr><td><strong>חיסכון והשקעה מתוכננים</strong></td><td class="num" style="font-weight:700;color:#1565C0;">${escapeHtml(fmtCurrency(totalSavings, roomCurrency, isPrivacyMode))}</td><td class="num">${escapeHtml(isPrivacyMode ? '••%' : `${savingsPct.toFixed(1)}%`)}</td></tr>
        <tr style="background:#FAFAF9;"><td><strong>יתרה חודשית פנויה</strong></td><td class="num" style="font-weight:900;color:${freeCashflow >= 0 ? '#2E7D32' : '#C62828'};">${escapeHtml(fmtCurrency(freeCashflow, roomCurrency, isPrivacyMode))}</td><td class="num">${escapeHtml(isPrivacyMode || totalIncome <= 0 ? '—' : `${((freeCashflow / totalIncome) * 100).toFixed(1)}%`)}</td></tr>
      </tbody>
    </table>

    <h2>3. פירוט חשבונות ויתרות (${escapeHtml(selectedMonth || 'נוכחי')})</h2>
    ${accountRows}

    <div class="footer">
      <span>הופק באמצעות מעקב פיננסי • דוח אישי לשימוש פרטי</span>
      <span>${escapeHtml(roomName)} • ${escapeHtml(selectedMonth || 'נוכחי')}</span>
    </div>
  </div>
  ${autoPrint ? '<script>window.addEventListener("load", function(){ setTimeout(function(){ window.print(); }, 250); });</script>' : ''}
</body>
</html>`;
}

export default function MonthlyPrintReport({
  isOpen = false,
  onClose,
  roomName = 'החדר הפיננסי',
  selectedMonth = '',
  roomStats = {},
  budgetTotals = {},
  accounts = [],
  users = [],
  roomCurrency = 'ILS',
  rates = DEFAULT_EXCHANGE_RATES,
  isPrivacyMode = false
}) {
  const { showToast } = useToast();

  const sortedAccounts = useMemo(
    () => sortAccountsByDataEntryOrder(accounts || []),
    [accounts]
  );

  const generatedDate = useMemo(() => getFormattedDate(), []);

  if (!isOpen) return null;

  const totalIncome = budgetTotals?.totalIncome || 0;
  const totalFixed = budgetTotals?.totalFixed || 0;
  const totalVar = budgetTotals?.totalVar || 0;
  const totalSavings = budgetTotals?.totalSavings || 0;
  const totalExpenses = totalFixed + totalVar;
  const freeCashflow = totalIncome - totalExpenses - totalSavings;
  const savingsPct = budgetTotals?.savingsPct || 0;
  const showOwnerColumn = (users || []).length > 1;
  const standalonePwa = isStandalonePwaMode();

  const getOwnerName = (ownerId) => {
    const member = (users || []).find((u) => (u.uid || u.id) === ownerId);
    return member?.displayName || member?.name || '—';
  };

  const reportPayload = {
    roomName,
    selectedMonth,
    roomStats,
    budgetTotals,
    accounts,
    users,
    roomCurrency,
    rates,
    isPrivacyMode
  };

  const downloadHtmlFile = (html) => {
    const safeMonth = (selectedMonth || 'report').replace(/[^0-9A-Za-z_-]/g, '-');
    const fileName = `Financial_Report_${safeMonth}.html`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return fileName;
  };

  const handlePrintPdf = () => {
    // In installed mobile PWAs (especially iOS Safari standalone), window.print() is often a no-op.
    // Opening a dedicated browser window with standalone HTML escapes standalone mode so Print/PDF works.
    if (standalonePwa) {
      try {
        const printWin = window.open('', '_blank');
        if (printWin && printWin.document) {
          printWin.document.open();
          printWin.document.write(buildStandaloneReportHtml({ ...reportPayload, autoPrint: true }));
          printWin.document.close();
          return;
        }
      } catch {
        // Fall through to share/download fallback
      }
      handleShareOrDownload();
      return;
    }

    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    } else {
      handleShareOrDownload();
    }
  };

  const handleShareOrDownload = async () => {
    const html = buildStandaloneReportHtml({ ...reportPayload, autoPrint: false });
    const safeMonth = (selectedMonth || 'report').replace(/[^0-9A-Za-z_-]/g, '-');
    const fileName = `Financial_Report_${safeMonth}.html`;

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const file = new File([html], fileName, { type: 'text/html' });
        if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `דוח פיננסי חודשי — ${selectedMonth || 'נוכחי'}`,
            files: [file]
          });
          return;
        }
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }

    downloadHtmlFile(html);
    showToast('קובץ הדוח הורד בהצלחה — ניתן לפתוח בדפדפן ולשמור כ-PDF', 'success', 4500);
  };

  const handleCopySummary = async () => {
    const text = buildPlainTextSummary(reportPayload);
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast('סיכום הדוח הועתק ללוח!', 'success', 2500);
    } catch {
      showToast('לא ניתן היה להעתיק אוטומטית', 'error', 3000);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="דוח פיננסי חודשי"
      dir="rtl"
      className="fixed inset-0 z-50 bg-stone-900/70 backdrop-blur-xs overflow-y-auto print-modal-backdrop"
    >
      {/* Sticky Mobile-Friendly Action Bar (hidden when printing) */}
      <div className="no-print sticky top-0 z-10 bg-white dark:bg-[#1A1D27] border-b border-[#E8E2D8] dark:border-stone-800 px-3 sm:px-6 py-3 shadow-sm">
        <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm font-black text-stone-900 dark:text-stone-100 truncate">
              דוח חודשי ({selectedMonth || 'נוכחי'})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[#2E7D32] hover:bg-[#1B5E20] text-white shadow-xs transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>הדפס / PDF</span>
            </button>

            <button
              type="button"
              onClick={handleShareOrDownload}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[#E8F5E9] hover:bg-[#C8E6C9] text-[#2E7D32] border border-[#A5D6A7] transition cursor-pointer"
            >
              {standalonePwa ? <Share2 className="w-3.5 h-3.5 shrink-0" /> : <Download className="w-3.5 h-3.5 shrink-0" />}
              <span>{standalonePwa ? 'שתף / שמור' : 'שמור קובץ דוח'}</span>
            </button>

            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[#FAF7F2] hover:bg-[#F2ECE1] text-stone-700 border border-[#DDD6CA] transition cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span>העתק סיכום</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="סגור דוח חודשי"
              className="p-2 rounded-xl text-stone-500 hover:text-stone-900 hover:bg-[#FAF7F2] border border-transparent hover:border-[#DDD6CA] transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Printable White-Paper Executive Report Sheet */}
      <div className="p-3 sm:p-6 print:p-0">
        <article
          aria-label="תוכן דוח פיננסי חודשי"
          className="print-report-root max-w-3xl mx-auto bg-white text-[#1C1917] border border-[#E8E2D8] rounded-2xl shadow-xl p-4 sm:p-8 text-right font-sans"
        >
          {/* Report Header */}
          <header className="print-section flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#2E7D32] pb-3 mb-5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#E8F5E9] border border-[#C8E6C9] text-[#2E7D32] font-black text-xl flex items-center justify-center shrink-0">
                ₪
              </div>
              <div className="min-w-0">
                <h1 className="text-lg sm:text-xl font-black text-[#1C1917]">דוח מצב פיננסי חודשי</h1>
                <p className="text-xs text-[#57534E]">
                  {roomName || 'החדר הפיננסי'} • חודש דיווח: <strong>{selectedMonth || 'נוכחי'}</strong>
                </p>
              </div>
            </div>
            <div className="text-right sm:text-left text-xs text-[#57534E]">
              <div>תאריך הפקה: <strong>{generatedDate}</strong></div>
              <div>מטבע תצוגה: <strong>{roomCurrency}</strong></div>
            </div>
          </header>

          {isPrivacyMode && (
            <div className="print-section mb-4 p-2.5 rounded-lg border border-[#F59E0B] bg-[#FFFBEB] text-xs font-bold text-[#92400E]">
              מצב פרטיות פעיל — הסכומים בדוח זה מוסתרים. להפקת דוח עם סכומים מלאים יש לכבות את מצב הפרטיות.
            </div>
          )}

          {/* Section 1: Macro KPIs */}
          <section className="print-section mb-5">
            <h2 className="text-sm font-black text-[#1C1917] mb-2.5 border-r-4 border-[#2E7D32] pr-2">
              1. תמונת מצב מאקרו
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-2.5">
              <div className="p-3 rounded-xl border border-[#D6D3D1] bg-[#FAFAF9]">
                <div className="text-[11px] font-bold text-[#57534E]">הון נקי כולל</div>
                <div className="text-sm sm:text-base font-black text-[#2E7D32] mt-0.5">
                  {fmtCurrency(roomStats?.netWorth || 0, roomCurrency, isPrivacyMode)}
                </div>
              </div>
              <div className="p-3 rounded-xl border border-[#D6D3D1] bg-[#FAFAF9]">
                <div className="text-[11px] font-bold text-[#57534E]">נכסים נזילים</div>
                <div className="text-sm sm:text-base font-black text-[#1565C0] mt-0.5">
                  {fmtCurrency(roomStats?.liquid || 0, roomCurrency, isPrivacyMode)}
                </div>
              </div>
              <div className="p-3 rounded-xl border border-[#D6D3D1] bg-[#FAFAF9]">
                <div className="text-[11px] font-bold text-[#57534E]">נכסים לא-נזילים</div>
                <div className="text-sm sm:text-base font-black text-[#6A1B9A] mt-0.5">
                  {fmtCurrency(roomStats?.nonLiquid || 0, roomCurrency, isPrivacyMode)}
                </div>
              </div>
              <div className="p-3 rounded-xl border border-[#D6D3D1] bg-[#FAFAF9]">
                <div className="text-[11px] font-bold text-[#57534E]">התחייבויות</div>
                <div className="text-sm sm:text-base font-black text-[#C62828] mt-0.5">
                  {fmtCurrency(roomStats?.liabilities || 0, roomCurrency, isPrivacyMode)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="p-2.5 rounded-lg border border-[#E7E5E4] flex items-center justify-between gap-2">
                <span className="text-[#57534E]">צמיחה חודשית ממוצעת:</span>
                <strong className="text-[#1C1917]">
                  {fmtCurrency(roomStats?.avgMonthlyTotalGrowth || 0, roomCurrency, isPrivacyMode)}
                </strong>
              </div>
              <div className="p-2.5 rounded-lg border border-[#E7E5E4] flex items-center justify-between gap-2">
                <span className="text-[#57534E]">קרן חירום:</span>
                <strong className="text-[#1C1917]">
                  {isPrivacyMode ? '••' : `${(roomStats?.emergencyMonths || 0).toFixed(1)} חודשים`}
                </strong>
              </div>
              <div className="p-2.5 rounded-lg border border-[#E7E5E4] flex items-center justify-between gap-2">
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
            <div className="overflow-x-auto">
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
            </div>
          </section>

          {/* Section 3: Accounts Breakdown */}
          <section className="print-section mb-4">
            <h2 className="text-sm font-black text-[#1C1917] mb-2.5 border-r-4 border-[#2E7D32] pr-2">
              3. פירוט חשבונות ויתרות ({selectedMonth || 'נוכחי'})
            </h2>
            {sortedAccounts.length === 0 ? (
              <p className="text-xs text-[#57534E]">אין חשבונות רשומים בחדר זה.</p>
            ) : (
              <div className="overflow-x-auto">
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
              </div>
            )}
          </section>

          <footer className="mt-6 pt-2.5 border-t border-[#D6D3D1] text-[10px] text-[#78716C] flex flex-wrap items-center justify-between gap-2">
            <span>הופק באמצעות מעקב פיננסי • דוח אישי לשימוש פרטי</span>
            <span>{roomName} • {selectedMonth || 'נוכחי'}</span>
          </footer>
        </article>
      </div>
    </div>
  );
}
