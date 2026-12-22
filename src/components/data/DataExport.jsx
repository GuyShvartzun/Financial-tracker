import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import { Printer } from 'lucide-react';
import { sortMonths, DEFAULT_EXCHANGE_RATES } from '../../utils/calculations';
import { normalizeCurrencyCode } from '../../utils/formatters';
import { DEFAULT_CALCULATORS_DATA } from '../../constants/initialData';
import MonthlyPrintReport from './MonthlyPrintReport';

const parseNumericCell = (val, fallback = 0) => {
  if (val === undefined || val === null || val === '') return fallback;
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  const cleaned = String(val).replace(/[₪$€,\s]/g, '').trim();
  if (!cleaned) return fallback;
  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const strValPreserveZero = (val) => {
  if (val === undefined || val === null) return '';
  return String(val);
};

const normalizeMonthHeader = (rawKey) => {
  const key = String(rawKey || '').trim();
  const match = key.match(/^(\d{1,2})\/(\d{4})$/);
  if (match) {
    const mm = parseInt(match[1], 10);
    if (mm >= 1 && mm <= 12) {
      return `${String(mm).padStart(2, '0')}/${match[2]}`;
    }
  }
  // Excel numeric date serial (e.g. 46235 -> 08/2026)
  if (/^\d{5}$/.test(key)) {
    const serial = parseInt(key, 10);
    if (serial > 30000 && serial < 70000) {
      const utcDays = serial - 25569;
      const d = new Date(utcDays * 86400 * 1000);
      if (!isNaN(d.getTime())) {
        return `${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
      }
    }
  }
  return null;
};

export default function DataExport({
  accounts = [],
  budget = { incomes: [], fixedExpenses: [], variableExpenses: [], savings: [] },
  monthsList = [],
  users = [],
  syncAccountToCloud,
  deleteAccountFromCloud,
  syncBudgetToCloud,
  syncMonthsToCloud,
  setAccounts,
  setBudget,
  setMonthsList,
  setSelectedPersonalUserId,
  authUser,
  calculatorsData = DEFAULT_CALCULATORS_DATA,
  setCalculatorsData,
  syncCalculatorsToCloud,
  tasks = [],
  setTasks,
  syncTasksToCloud,
  roomStats = {},
  budgetTotals = {},
  roomCurrency = 'ILS',
  rates = DEFAULT_EXCHANGE_RATES,
  roomName = '',
  currentRoom = null,
  selectedMonth = '',
  setSelectedMonth = null,
  isPrivacyMode = false,
  isDarkMode = false
}) {
  const [statusMsg, setStatusMsg] = useState('');
  const [statusType, setStatusType] = useState('success'); // 'success' | 'error' | 'info'

  // User Mapping Modal State
  const [showMappingModal, setShowMappingModal] = useState(false);
  const [pendingImportData, setPendingImportData] = useState(null);
  const [userMapping, setUserMapping] = useState({});
  const [isProcessingImport, setIsProcessingImport] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [showMonthlyReport, setShowMonthlyReport] = useState(false);

  // Category dictionaries (Hebrew <-> English)
  const catToHeb = { 
    short: 'טווח קצר', 
    medium: 'טווח בינוני', 
    long: 'טווח ארוך', 
    liability: 'התחייבויות' 
  };

  const hebToCat = { 
    'טווח קצר': 'short', 
    'קצר': 'short',
    'טווח בינוני': 'medium', 
    'בינוני': 'medium',
    'טווח ארוך': 'long', 
    'ארוך': 'long',
    'התחייבויות': 'liability',
    'התחייבות': 'liability',
    'short': 'short',
    'medium': 'medium',
    'long': 'long',
    'liability': 'liability'
  };

  const budgetToHeb = { 
    incomes: 'הכנסה', 
    fixedExpenses: 'הוצאה קבועה', 
    variableExpenses: 'הוצאה משתנה', 
    savings: 'חיסכון והשקעה' 
  };

  const hebToBudget = { 
    'הכנסה': 'incomes', 
    'הכנסות': 'incomes',
    'incomes': 'incomes',
    'income': 'incomes',
    'הוצאה קבועה': 'fixedExpenses', 
    'הוצאות קבועות': 'fixedExpenses',
    'fixedExpenses': 'fixedExpenses',
    'fixed': 'fixedExpenses',
    'הוצאה משתנה': 'variableExpenses', 
    'הוצאות משתנות': 'variableExpenses',
    'variableExpenses': 'variableExpenses',
    'variable': 'variableExpenses',
    'חיסכון והשקעה': 'savings', 
    'חיסכון': 'savings',
    'חסכונות': 'savings',
    'השקעה': 'savings',
    'savings': 'savings'
  };

  const priorityToHeb = {
    high: 'גבוהה',
    medium: 'בינונית',
    low: 'נמוכה'
  };

  const hebToPriority = {
    'גבוהה': 'high',
    'גבוה': 'high',
    'high': 'high',
    'בינונית': 'medium',
    'בינוני': 'medium',
    'medium': 'medium',
    'נמוכה': 'low',
    'נמוך': 'low',
    'low': 'low'
  };

  // Helper to extract owner identifier from imported row
  const extractRawOwner = (row) => {
    return String(
      row['שם בעל החשבון'] ||
      row['בעל החשבון'] ||
      row['בעל חשבון'] ||
      row['שיוך למשתמש'] || 
      row['שיוך משתמש'] || 
      row['OwnerID'] || 
      row['ownerId'] || 
      row['owner'] || 
      row['user'] || 
      row['userId'] || 
      'משתמש ראשי'
    ).trim() || 'משתמש ראשי';
  };

  /**
   * Generates and downloads Excel (.xlsx) file.
   * If isTemplate === true:
   *  - Contains ONLY the current active month (e.g. "09/2026").
   *  - Zero data rows (empty header-only sheets) so it is 100% clean and private.
   * If isTemplate === false:
   *  - Comprehensive human-readable backup of all system modules.
   */
  const handleExportXLSX = (isTemplate = false) => {
    try {
      const wb = XLSX.utils.book_new();

      // Determine active month
      const now = new Date();
      const currentCalMonth = `${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
      const activeCurrentMonth = selectedMonth || (monthsList && monthsList.length > 0 ? monthsList[monthsList.length - 1] : currentCalMonth);

      // In template mode: ONLY the single current month!
      // In backup mode: all tracked months.
      const exportMonths = isTemplate ? [activeCurrentMonth] : ((monthsList && monthsList.length > 0) ? monthsList : [activeCurrentMonth]);

      const defaultOwner = users[0] || { uid: 'u1', displayName: 'משתמש ראשי' };
      const defaultOwnerName = defaultOwner.displayName || defaultOwner.name || 'משתמש ראשי';
      const defaultOwnerUid = defaultOwner.uid || defaultOwner.id || 'u1';

      // 1. Sheet 1: "הון וחשבונות" (Accounts & Balances)
      let accountsExport = [];
      const hasRealAccounts = accounts && accounts.length > 0 && !isTemplate;

      if (hasRealAccounts) {
        accountsExport = accounts.map((a, idx) => {
          const ownerMember = users.find(u => (u.uid || u.id) === a.ownerId);
          const ownerName = ownerMember ? (ownerMember.displayName || ownerMember.name) : defaultOwnerName;
          
          const flaggedList = a.flaggedMonths 
            ? Object.entries(a.flaggedMonths).filter(([_, v]) => Boolean(v)).map(([m]) => m).join(', ')
            : '';

          const row = {
            'מזהה חשבון': a.id || `acc_${idx}`,
            'סדר': a.order !== undefined ? a.order : idx,
            'שם החשבון': a.name,
            'סוג החשבון': catToHeb[a.category] || a.category,
            'מטבע': normalizeCurrencyCode(a.currency),
            'שיוך למשתמש': a.ownerId || defaultOwnerUid,
            'שם בעל החשבון': ownerName,
            'חודשים מסומנים בדגל': flaggedList || 'ללא'
          };
          exportMonths.forEach(m => {
            row[m] = a.balances && a.balances[m] !== undefined ? a.balances[m] : 0;
          });
          return row;
        });
      }

      const accountHeaders = isTemplate
        ? ['סדר', 'שם החשבון', 'סוג החשבון', 'מטבע', 'בעל החשבון', 'מסומן בדגל', ...exportMonths]
        : ['מזהה חשבון', 'סדר', 'שם החשבון', 'סוג החשבון', 'מטבע', 'שיוך למשתמש', 'שם בעל החשבון', 'חודשים מסומנים בדגל', ...exportMonths];

      let wsAccounts;
      if (accountsExport.length > 0) {
        wsAccounts = XLSX.utils.json_to_sheet(accountsExport, { header: accountHeaders });
      } else {
        wsAccounts = XLSX.utils.aoa_to_sheet([accountHeaders]);
      }

      wsAccounts['!cols'] = isTemplate
        ? [
            { wch: 8 },  // סדר
            { wch: 30 }, // שם החשבון
            { wch: 18 }, // סוג החשבון
            { wch: 10 }, // מטבע
            { wch: 20 }, // בעל החשבון
            { wch: 16 }, // מסומן בדגל
            ...exportMonths.map(() => ({ wch: 14 })) // חודש נוכחי
          ]
        : [
            { wch: 18 }, // מזהה חשבון
            { wch: 8 },  // סדר
            { wch: 30 }, // שם החשבון
            { wch: 16 }, // סוג החשבון
            { wch: 10 }, // מטבע
            { wch: 22 }, // שיוך למשתמש
            { wch: 20 }, // שם בעל החשבון
            { wch: 22 }, // חודשים מסומנים בדגל
            ...exportMonths.map(() => ({ wch: 14 })) // חודשים
          ];
      XLSX.utils.book_append_sheet(wb, wsAccounts, "הון וחשבונות");

      // 2. Sheet 2: "תקציב חודשי" (Monthly Budget)
      let budgetExport = [];
      const hasRealBudget = budget && (
        (budget.incomes && budget.incomes.length > 0) ||
        (budget.fixedExpenses && budget.fixedExpenses.length > 0) ||
        (budget.variableExpenses && budget.variableExpenses.length > 0) ||
        (budget.savings && budget.savings.length > 0)
      ) && !isTemplate;

      if (hasRealBudget) {
        ['incomes', 'fixedExpenses', 'variableExpenses', 'savings'].forEach(cat => {
          (budget[cat] || []).forEach(item => {
            budgetExport.push({
              'מזהה סעיף': item.id || '',
              'קטגוריה': budgetToHeb[cat] || cat,
              'שם הסעיף': item.name,
              'מטבע': normalizeCurrencyCode(item.currency),
              'סכום': item.amount || 0
            });
          });
        });
      }

      const budgetHeaders = isTemplate 
        ? ['קטגוריה', 'שם הסעיף', 'מטבע', 'סכום']
        : ['מזהה סעיף', 'קטגוריה', 'שם הסעיף', 'מטבע', 'סכום'];

      let wsBudget;
      if (budgetExport.length > 0) {
        wsBudget = XLSX.utils.json_to_sheet(budgetExport, { header: budgetHeaders });
      } else {
        wsBudget = XLSX.utils.aoa_to_sheet([budgetHeaders]);
      }

      wsBudget['!cols'] = isTemplate
        ? [{ wch: 22 }, { wch: 35 }, { wch: 10 }, { wch: 16 }]
        : [{ wch: 18 }, { wch: 18 }, { wch: 35 }, { wch: 10 }, { wch: 16 }];
      XLSX.utils.book_append_sheet(wb, wsBudget, "תקציב חודשי");

      // 3. Sheet 3: "מחשבונים פיננסיים" (Financial Calculators)
      let calcsExport = [];
      const calcsHeaders = [
        'מודול', 
        'שיוך משתמש', 
        'שם שדה / מסלול', 
        'ערך', 
        'ריבית (%)', 
        'תקופה (שנים)', 
        'לוח סילוקין', 
        'הערות'
      ];

      if (!isTemplate) {
        const currentCalcs = calculatorsData || DEFAULT_CALCULATORS_DATA;
        const mortgage = currentCalcs.mortgage || {};
        const fire = currentCalcs.fire || {};
        const pension = currentCalcs.pension || {};

        // Mortgage general parameters
        calcsExport.push({ 'מודול': 'משכנתא והלוואות', 'שיוך משתמש': 'כללי', 'שם שדה / מסלול': 'שווי נכס', 'ערך': strValPreserveZero(mortgage.propertyValue), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'שווי הנכס בשקלים' });
        calcsExport.push({ 'מודול': 'משכנתא והלוואות', 'שיוך משתמש': 'כללי', 'שם שדה / מסלול': 'הכנסה חודשית נטו', 'ערך': strValPreserveZero(mortgage.monthlyIncome), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'הכנסה חודשית משפחתית בשקלים' });
        calcsExport.push({ 'מודול': 'משכנתא והלוואות', 'שיוך משתמש': 'כללי', 'שם שדה / מסלול': 'מדד המחירים לצרכן (אינפלציה צפויה %)', 'ערך': strValPreserveZero(mortgage.expectedInflation), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'אינפלציה שנתית צפויה' });
        calcsExport.push({ 'מודול': 'משכנתא והלוואות', 'שיוך משתמש': 'כללי', 'שם שדה / מסלול': 'מדד תשומות הבנייה (%)', 'ערך': strValPreserveZero(mortgage.constructionInflation), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'מדד בנייה צפוי' });

        // Mortgage tracks (Clean tabular format - no ugly JSON dump!)
        (mortgage.tracks || []).forEach(track => {
          const scheduleMap = {
            spitzer: 'שפיצר',
            equal_capital: 'קרן שווה',
            equal_principal: 'קרן שווה',
            grace_partial: 'גרייס חלקי',
            balloon: 'בלון'
          };
          const scheduleLabel = scheduleMap[track.scheduleType] || 'שפיצר';
          const linkageLabel =
            track.trackType === 'construction_linked'
              ? 'צמוד תשומות בנייה'
              : (track.trackType === 'cpi_linked' || track.trackType === 'variable_5_linked' || track.isLinked)
              ? 'צמוד מדד'
              : 'לא צמוד';
          const monthsVal = Number(track.months) || ((Number(track.years) || 25) * 12);
          const yearsVal = Number((monthsVal / 12).toFixed(2));
          const graceSuffix = track.graceMonths ? ` | גרייס: ${track.graceMonths} חודשים` : '';

          calcsExport.push({
            'מודול': 'מסלול הלוואה / משכנתא',
            'שיוך משתמש': 'כללי',
            'שם שדה / מסלול': track.name || 'מסלול',
            'ערך': track.amount ?? 0,
            'ריבית (%)': track.interest !== undefined && track.interest !== '' ? track.interest : 5.0,
            'תקופה (שנים)': yearsVal,
            'לוח סילוקין': scheduleLabel,
            'הערות': `${linkageLabel} | חודשים: ${monthsVal}${graceSuffix}`
          });
        });

        // FIRE calculator params across all users
        const fireUserKeys = Object.keys(fire);
        const usersToExportFire = fireUserKeys.length > 0 ? fireUserKeys : [defaultOwnerUid];

        usersToExportFire.forEach(uKey => {
          const fData = fire[uKey] || {};
          const uMember = users.find(u => (u.uid || u.id) === uKey);
          const uLabel = uMember ? `${uMember.displayName || uMember.name} (${uKey})` : uKey;

          calcsExport.push({ 'מודול': 'עצמאות כלכלית (FIRE)', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'הון התחלתי (₪)', 'ערך': strValPreserveZero(fData.initialCapital), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'בשקלים' });
          calcsExport.push({ 'מודול': 'עצמאות כלכלית (FIRE)', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'הפקדה חודשית (₪)', 'ערך': strValPreserveZero(fData.monthlyDeposit), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'בשקלים' });
          calcsExport.push({ 'מודול': 'עצמאות כלכלית (FIRE)', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'משיכה חודשית רצויה נטו (₪)', 'ערך': strValPreserveZero(fData.desiredNetMonthlyWithdrawal), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'בשקלים' });
          calcsExport.push({ 'מודול': 'עצמאות כלכלית (FIRE)', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'תשואה שנתית בצבירה (%)', 'ערך': strValPreserveZero(fData.accumulationReturn), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'באחוזים' });
          calcsExport.push({ 'מודול': 'עצמאות כלכלית (FIRE)', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'תשואה שנתית בפרישה (%)', 'ערך': strValPreserveZero(fData.retirementReturn), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'באחוזים' });
          calcsExport.push({ 'מודול': 'עצמאות כלכלית (FIRE)', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'מס רווחי הון (%)', 'ערך': strValPreserveZero(fData.capitalGainsTax), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'באחוזים' });
          calcsExport.push({ 'מודול': 'עצמאות כלכלית (FIRE)', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'אינפלציה שנתית (%)', 'ערך': strValPreserveZero(fData.annualInflation), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'באחוזים' });
          calcsExport.push({ 'מודול': 'עצמאות כלכלית (FIRE)', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'גיל נוכחי', 'ערך': strValPreserveZero(fData.currentAge), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'שנים' });
          calcsExport.push({ 'מודול': 'עצמאות כלכלית (FIRE)', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'דמי ניהול שנתיים מתיק (%)', 'ערך': strValPreserveZero(fData.annualManagementFee), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'באחוזים' });
          calcsExport.push({ 'מודול': 'עצמאות כלכלית (FIRE)', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'גידול שנתי בהפקדות (%)', 'ערך': strValPreserveZero(fData.annualDepositGrowth), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'באחוזים' });
          calcsExport.push({ 'מודול': 'עצמאות כלכלית (FIRE)', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'סכום חד פעמי עתידי (₪)', 'ערך': strValPreserveZero(fData.lumpSumAmount), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'בשקלים' });
          calcsExport.push({ 'מודול': 'עצמאות כלכלית (FIRE)', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'שנים עד לקבלת סכום חד פעמי', 'ערך': strValPreserveZero(fData.lumpSumYears), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'שנים' });
        });

        // Pension simulator params across all users
        const pensionUserKeys = Object.keys(pension);
        const usersToExportPension = pensionUserKeys.length > 0 ? pensionUserKeys : [defaultOwnerUid];

        usersToExportPension.forEach(uKey => {
          const pData = pension[uKey] || {};
          const uMember = users.find(u => (u.uid || u.id) === uKey);
          const uLabel = uMember ? `${uMember.displayName || uMember.name} (${uKey})` : uKey;

          calcsExport.push({ 'מודול': 'סימולטור פנסיוני', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'צבירה נוכחית (₪)', 'ערך': strValPreserveZero(pData.balance), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'בשקלים' });
          calcsExport.push({ 'מודול': 'סימולטור פנסיוני', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'הפקדה חודשית (₪)', 'ערך': strValPreserveZero(pData.monthlyDeposit), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'בשקלים' });
          calcsExport.push({ 'מודול': 'סימולטור פנסיוני', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'גיל נוכחי', 'ערך': strValPreserveZero(pData.currentAge), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'שנים' });
          calcsExport.push({ 'מודול': 'סימולטור פנסיוני', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'גיל פרישה', 'ערך': strValPreserveZero(pData.retireAge ?? pData.retirementAge), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'שנים' });
          calcsExport.push({ 'מודול': 'סימולטור פנסיוני', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'משכורת חודשית (₪)', 'ערך': strValPreserveZero(pData.salary), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'בשקלים' });
          calcsExport.push({ 'מודול': 'סימולטור פנסיוני', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'מסלול השקעה', 'ערך': strValPreserveZero(pData.trackId), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'קוד מסלול' });
          calcsExport.push({ 'מודול': 'סימולטור פנסיוני', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'תשואה שנתית צפויה (%)', 'ערך': strValPreserveZero(pData.customReturnRate), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'באחוזים' });
          calcsExport.push({ 'מודול': 'סימולטור פנסיוני', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'דמי ניהול מהפקדה (%)', 'ערך': strValPreserveZero(pData.managementFeeDeposit), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'באחוזים' });
          calcsExport.push({ 'מודול': 'סימולטור פנסיוני', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'דמי ניהול מצבירה (%)', 'ערך': strValPreserveZero(pData.managementFeeBalance), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'באחוזים' });
          calcsExport.push({ 'מודול': 'סימולטור פנסיוני', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'אינפלציה שנתית (%)', 'ערך': strValPreserveZero(pData.annualInflationRate), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'באחוזים' });
          calcsExport.push({ 'מודול': 'סימולטור פנסיוני', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'גידול שנתי בהפקדות (%)', 'ערך': strValPreserveZero(pData.annualDepositGrowth), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'באחוזים' });
          calcsExport.push({ 'מודול': 'סימולטור פנסיוני', 'שיוך משתמש': uLabel, 'שם שדה / מסלול': 'מקדם קצבה', 'ערך': strValPreserveZero(pData.annuityFactor), 'ריבית (%)': '', 'תקופה (שנים)': '', 'לוח סילוקין': '', 'הערות': 'מקדם המרה לקצבה' });
        });
      }

      let wsCalcs;
      if (calcsExport.length > 0) {
        wsCalcs = XLSX.utils.json_to_sheet(calcsExport, { header: calcsHeaders });
      } else {
        wsCalcs = XLSX.utils.aoa_to_sheet([calcsHeaders]);
      }

      wsCalcs['!cols'] = [
        { wch: 24 }, // מודול
        { wch: 22 }, // שיוך משתמש
        { wch: 35 }, // שם שדה
        { wch: 18 }, // ערך
        { wch: 14 }, // ריבית
        { wch: 15 }, // תקופה
        { wch: 16 }, // לוח סילוקין
        { wch: 35 }  // הערות
      ];
      XLSX.utils.book_append_sheet(wb, wsCalcs, "מחשבונים פיננסיים");

      // 4. Sheet 4: "משימות פיננסיות" (Financial Tasks)
      let tasksExport = [];
      const tasksHeaders = isTemplate
        ? ['כותרת המשימה', 'תיאור המשימה', 'עדיפות', 'סטטוס', 'תאריך יעד', 'שיוך למשתמש']
        : ['מזהה ייחודי', 'כותרת המשימה', 'תיאור המשימה', 'עדיפות', 'סטטוס', 'תאריך יעד', 'שויך אל', 'נוצר בתאריך', 'הושלם בתאריך'];

      if (tasks && tasks.length > 0 && !isTemplate) {
        tasksExport = tasks.map(t => ({
          'מזהה ייחודי': t.id || '',
          'כותרת המשימה': t.title,
          'תיאור המשימה': t.description || '',
          'עדיפות': priorityToHeb[t.priority] || t.priority || 'בינונית',
          'סטטוס': t.completed ? 'הושלם' : 'לביצוע',
          'תאריך יעד': t.targetDate || '',
          'שויך אל': t.assignedTo || '',
          'נוצר בתאריך': t.createdAt || '',
          'הושלם בתאריך': t.completedAt || ''
        }));
      }

      let wsTasks;
      if (tasksExport.length > 0) {
        wsTasks = XLSX.utils.json_to_sheet(tasksExport, { header: tasksHeaders });
      } else {
        wsTasks = XLSX.utils.aoa_to_sheet([tasksHeaders]);
      }

      wsTasks['!cols'] = isTemplate
        ? [
            { wch: 32 }, // כותרת המשימה
            { wch: 45 }, // תיאור המשימה
            { wch: 14 }, // עדיפות
            { wch: 14 }, // סטטוס
            { wch: 16 }, // תאריך יעד
            { wch: 20 }  // שיוך למשתמש
          ]
        : [
            { wch: 18 }, // מזהה ייחודי
            { wch: 32 }, // כותרת המשימה
            { wch: 40 }, // תיאור המשימה
            { wch: 14 }, // עדיפות
            { wch: 14 }, // סטטוס
            { wch: 16 }, // תאריך יעד
            { wch: 18 }, // שויך אל
            { wch: 20 }, // נוצר בתאריך
            { wch: 20 }  // הושלם בתאריך
          ];
      XLSX.utils.book_append_sheet(wb, wsTasks, "משימות פיננסיות");

      // 5. Sheet 5: "מדריך והנחיות" (Guide & Instructions)
      const guideExport = [
        {
          'שם הלשונית': 'הון וחשבונות',
          'מטרת הלשונית': 'ניהול יתרות הנכסים וההתחייבויות בחלוקה לחודשים',
          'ערכים מותרים': 'סוג חשבון: טווח קצר, טווח בינוני, טווח ארוך, התחייבויות. עמודת חודש: MM/YYYY (כגון ' + activeCurrentMonth + ').',
          'הנחיות למילוי': 'הזינו שורה לכל חשבון. סכומים מוזנים כמספרים חיוביים (המערכת מחשבת התחייבויות בהתאם לסוג).'
        },
        {
          'שם הלשונית': 'תקציב חודשי',
          'מטרת הלשונית': 'מעקב שוטף אחר הכנסות, הוצאות קבועות, הוצאות משתנות וחסכונות',
          'ערכים מותרים': 'קטגוריה: הכנסה, הוצאה קבועה, הוצאה משתנה, חיסכון והשקעה.',
          'הנחיות למילוי': 'הזינו שם סעיף וסכום חודשי ממוצע בשקלים.'
        },
        {
          'שם הלשונית': 'מחשבונים פיננסיים',
          'מטרת הלשונית': 'שמירת הנחות עבודה של מחשבוני משכנתא, FIRE ופנסיה',
          'ערכים מותרים': 'אחוזים, סכומים בשקלים, שפיצר / קרן שווה.',
          'הנחיות למילוי': 'בייבוא, המערכת קוראת את הפרמטרים ומשחזרת את המחשבונים במדויק.'
        },
        {
          'שם הלשונית': 'משימות פיננסיות',
          'מטרת הלשונית': 'רשימת פעולות אישיות לביצוע לתכנון כלכלי',
          'ערכים מותרים': 'עדיפות: גבוהה / בינונית / נמוכה. סטטוס: הושלם / לביצוע.',
          'הנחיות למילוי': 'הזינו כותרת משימה, תאריך יעד רצוי ושיוך משתמש.'
        }
      ];

      const wsGuide = XLSX.utils.json_to_sheet(guideExport);
      wsGuide['!cols'] = [
        { wch: 20 },
        { wch: 35 },
        { wch: 45 },
        { wch: 50 }
      ];
      XLSX.utils.book_append_sheet(wb, wsGuide, "מדריך והנחיות");

      // Right-to-Left orientation for Hebrew Excel
      wb.Workbook = {
        Views: [{ RTL: true }]
      };

      const dateStr = new Date().toISOString().slice(0, 10);
      const safeRoomName = (roomName || currentRoom?.name) ? `${(roomName || currentRoom?.name).replace(/[^\w\u0590-\u05FF]/g, '_')}_` : '';
      const fileName = isTemplate 
        ? `Financial_Tracker_Template_${dateStr}.xlsx` 
        : `Financial_Backup_${safeRoomName}${dateStr}.xlsx`;

      XLSX.writeFile(wb, fileName);
      setStatusType('success');
      setStatusMsg(isTemplate ? 'תבנית נקייה למילוי (לחודש הנוכחי בלבד) הורדה בהצלחה!' : 'קובץ הגיבוי המלא ב-Excel יוצא בהצלחה!');
    } catch (err) {
      console.error('Error exporting Excel:', err);
      setStatusType('error');
      setStatusMsg('שגיאה ביצירת קובץ ה-Excel.');
    }
  };

  /**
   * Handles incoming file (from file input or drag-and-drop).
   */
  const processIncomingFile = (file) => {
    if (!file) return;

    setStatusType('info');
    setStatusMsg('קורא ומנתח את הקובץ...');
    const isJson = file.name.endsWith('.json') || file.type === 'application/json';

    const reader = new FileReader();
    if (isJson) {
      reader.onload = (evt) => {
        try {
          const parsed = JSON.parse(evt.target.result);
          processRawImportData({
            rawAccounts: parsed.accounts || [],
            rawBudget: parsed.budget || null,
            explicitMonths: parsed.monthsList || [],
            rawCalculators: parsed.calculators || parsed.calculatorsData || null,
            rawTasks: parsed.tasks || null,
            rawViewState: parsed.viewState || null
          });
        } catch (err) {
          console.error(err);
          setStatusType('error');
          setStatusMsg('שגיאה בפענוח קובץ ה-JSON. ודא שהמבנה תקין.');
        }
      };
      reader.readAsText(file);
    } else {
      // Excel (.xlsx, .xls) or CSV
      reader.onload = (evt) => {
        try {
          const data = evt.target.result;
          const workbook = XLSX.read(data, { type: 'array', codepage: 65001 });

          // Find sheets by name
          const accountsSheetName = workbook.SheetNames.find(n => 
            n === 'הון וחשבונות' || n === 'הון' || n === 'חשבונות' || n.toLowerCase().includes('account')
          );
          const budgetSheetName = workbook.SheetNames.find(n => 
            n === 'תקציב חודשי' || n === 'תקציב' || n.toLowerCase().includes('budget')
          );
          const calcsSheetName = workbook.SheetNames.find(n => 
            n === 'מחשבונים פיננסיים' || n === 'מחשבונים' || n.toLowerCase().includes('calc')
          );
          const tasksSheetName = workbook.SheetNames.find(n => 
            n === 'משימות פיננסיות' || n === 'משימות' || n.toLowerCase().includes('task')
          );

          let accData = [];
          let budData = null;
          let calcsDataRaw = null;
          let tasksDataRaw = null;

          if (accountsSheetName) {
            accData = XLSX.utils.sheet_to_json(workbook.Sheets[accountsSheetName]);
          } else if (!budgetSheetName && !calcsSheetName && !tasksSheetName && workbook.SheetNames.length > 0) {
            accData = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]]);
          }

          if (budgetSheetName) {
            const parsedBud = XLSX.utils.sheet_to_json(workbook.Sheets[budgetSheetName]);
            if (parsedBud.length > 0) {
              budData = parsedBud;
            }
          }

          if (calcsSheetName) {
            const parsedCalcsRows = XLSX.utils.sheet_to_json(workbook.Sheets[calcsSheetName]);
            calcsDataRaw = parseCalculatorsFromExcelRows(parsedCalcsRows);
          }

          if (tasksSheetName) {
            const parsedTaskRows = XLSX.utils.sheet_to_json(workbook.Sheets[tasksSheetName]);
            tasksDataRaw = parseTasksFromExcelRows(parsedTaskRows);
          }

          processRawImportData({
            rawAccounts: accData,
            rawBudget: budData,
            explicitMonths: null,
            rawCalculators: calcsDataRaw,
            rawTasks: tasksDataRaw,
            rawViewState: null
          });
        } catch (err) {
          console.error(err);
          setStatusType('error');
          setStatusMsg('שגיאה בקריאת הקובץ. ודא שהקובץ תקין ובפורמט Excel נתמך.');
        }
      };
      reader.readAsArrayBuffer(file);
    }
  };

  const handleFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      processIncomingFile(file);
    }
    e.target.value = '';
  };

  const handleFileDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      processIncomingFile(file);
    }
  };

  /**
   * Parses calculators sheet from Excel into calculatorsData structure
   */
  const parseCalculatorsFromExcelRows = (rows) => {
    if (!rows || !rows.length) return null;
    const result = {
      mortgage: { propertyValue: '', monthlyIncome: '', expectedInflation: '', constructionInflation: '', tracks: [] },
      fire: {},
      pension: {}
    };

    rows.forEach(row => {
      const mod = String(row['מודול'] || '').trim();
      const userKeyRaw = String(row['שיוך משתמש'] || row['משתמש'] || '').trim();
      const field = String(row['שם שדה / מסלול'] || row['שדה'] || '').trim();
      const val = row['ערך'];
      const notes = String(row['הערות'] || '');

      // Resolve user key
      let uKey = 'default';
      const uidMatch = userKeyRaw.match(/\(([^)]+)\)$/);
      if (uidMatch) {
        uKey = uidMatch[1];
      } else if (userKeyRaw && userKeyRaw !== 'כללי') {
        uKey = userKeyRaw;
      }

      if (mod.includes('משכנתא') || mod.includes('הלווא')) {
        if (mod.includes('מסלול')) {
          // If notes contain JSON, try parsing (backward compatibility)
          let parsedTrack = null;
          try {
            parsedTrack = JSON.parse(notes);
          } catch {
            // Not JSON, parse clean columns
          }

          if (parsedTrack && typeof parsedTrack === 'object') {
            result.mortgage.tracks.push(parsedTrack);
          } else {
            const rawInterest = row['ריבית (%)'];
            const interest = rawInterest !== undefined && rawInterest !== '' ? parseNumericCell(rawInterest, 5.0) : 5.0;
            const years = parseNumericCell(row['תקופה (שנים)'], 25) || 25;
            const monthsMatch = notes.match(/חודשים:\s*(\d+)/);
            const months = monthsMatch ? parseInt(monthsMatch[1], 10) : Math.round(years * 12);
            const graceMatch = notes.match(/גרייס:\s*(\d+)/);
            const graceMonths = graceMatch ? parseInt(graceMatch[1], 10) : 0;

            const scheduleRaw = String(row['לוח סילוקין'] || '').trim();
            const scheduleType = scheduleRaw.includes('קרן שווה')
              ? 'equal_capital'
              : scheduleRaw.includes('גרייס')
              ? 'grace_partial'
              : scheduleRaw.includes('בלון')
              ? 'balloon'
              : 'spitzer';

            const isUnlinkedExplicit = notes.includes('לא צמוד');
            const isConstructionLinked = !isUnlinkedExplicit && notes.includes('תשומות');
            const isCpiLinked = !isUnlinkedExplicit && !isConstructionLinked && (notes.includes('צמוד מדד') || notes.includes('צמוד') || notes === 'true');
            const trackType = isConstructionLinked
              ? 'construction_linked'
              : isCpiLinked
              ? 'cpi_linked'
              : 'unlinked';

            result.mortgage.tracks.push({
              id: 'track_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
              name: field,
              amount: parseNumericCell(val, 0),
              interest,
              years,
              months,
              graceMonths,
              scheduleType,
              trackType,
              isLinked: isCpiLinked || isConstructionLinked
            });
          }
        } else if (field.includes('שווי נכס')) {
          result.mortgage.propertyValue = strValPreserveZero(val);
        } else if (field.includes('הכנסה')) {
          result.mortgage.monthlyIncome = strValPreserveZero(val);
        } else if (field.includes('אינפלציה') || field.includes('צרכן')) {
          result.mortgage.expectedInflation = strValPreserveZero(val);
        } else if (field.includes('מדד תשומות') || field.includes('בנייה')) {
          result.mortgage.constructionInflation = strValPreserveZero(val);
        }
      } else if (mod.includes('עצמאות כלכלית') || mod.includes('FIRE')) {
        if (!result.fire[uKey]) result.fire[uKey] = {};
        const f = result.fire[uKey];

        if (field.includes('הון התחלתי')) f.initialCapital = strValPreserveZero(val);
        else if (field.includes('הפקדה חודשית')) f.monthlyDeposit = strValPreserveZero(val);
        else if (field.includes('משיכה')) f.desiredNetMonthlyWithdrawal = strValPreserveZero(val);
        else if (field.includes('תשואה שנתית בצבירה')) f.accumulationReturn = strValPreserveZero(val);
        else if (field.includes('תשואה שנתית בפרישה')) f.retirementReturn = strValPreserveZero(val);
        else if (field.includes('מס רווחי הון')) f.capitalGainsTax = strValPreserveZero(val);
        else if (field.includes('אינפלציה')) f.annualInflation = strValPreserveZero(val);
        else if (field.includes('גיל')) f.currentAge = strValPreserveZero(val);
        else if (field.includes('דמי ניהול')) f.annualManagementFee = strValPreserveZero(val);
        else if (field.includes('גידול')) f.annualDepositGrowth = strValPreserveZero(val);
        else if (field.includes('שנים עד')) f.lumpSumYears = strValPreserveZero(val);
        else if (field.includes('חד פעמי')) f.lumpSumAmount = strValPreserveZero(val);
      } else if (mod.includes('פנסיוני') || mod.includes('פנסיה')) {
        if (!result.pension[uKey]) result.pension[uKey] = {};
        const p = result.pension[uKey];

        if (field.includes('הגדרות פנסיה מלאות') || field.includes('JSON')) {
          try {
            const fullP = JSON.parse(val || notes);
            Object.assign(p, fullP);
          } catch {
            // ignore
          }
        } else {
          if (field.includes('צבירה נוכחית')) p.balance = strValPreserveZero(val);
          else if (field.includes('הפקדה חודשית')) p.monthlyDeposit = strValPreserveZero(val);
          else if (field.includes('גיל נוכחי')) p.currentAge = strValPreserveZero(val);
          else if (field.includes('גיל פרישה')) { p.retireAge = strValPreserveZero(val); p.retirementAge = strValPreserveZero(val); }
          else if (field.includes('משכורת')) p.salary = strValPreserveZero(val);
          else if (field.includes('מסלול')) p.trackId = strValPreserveZero(val);
          else if (field.includes('תשואה')) p.customReturnRate = strValPreserveZero(val);
          else if (field.includes('דמי ניהול מהפקדה')) p.managementFeeDeposit = strValPreserveZero(val);
          else if (field.includes('דמי ניהול מצבירה')) p.managementFeeBalance = strValPreserveZero(val);
          else if (field.includes('אינפלציה')) p.annualInflationRate = strValPreserveZero(val);
          else if (field.includes('גידול')) p.annualDepositGrowth = strValPreserveZero(val);
          else if (field.includes('מקדם')) p.annuityFactor = strValPreserveZero(val);
        }
      }
    });

    return result;
  };

  /**
   * Parses tasks sheet from Excel into task objects
   */
  const parseTasksFromExcelRows = (rows) => {
    if (!rows || !rows.length) return null;
    return rows.map((r, idx) => {
      const statusRaw = String(r['סטטוס'] || '').trim();
      const isCompleted = statusRaw === 'הושלם' || statusRaw === 'כן' || statusRaw === 'true';
      const priorityRaw = String(r['עדיפות'] || '').trim();
      const priority = hebToPriority[priorityRaw] || 'medium';

      return {
        id: r['מזהה ייחודי'] || r['מזהה'] || ('task_imp_' + Date.now() + '_' + idx),
        title: r['כותרת המשימה'] || r['כותרת'] || 'משימה מיובאת',
        description: r['תיאור המשימה'] || r['תיאור'] || '',
        priority,
        completed: isCompleted,
        targetDate: r['תאריך יעד'] || '',
        assignedTo: r['שויך אל'] || r['שיוך למשתמש'] || r['שיוך'] || '',
        createdAt: r['נוצר בתאריך'] || new Date().toISOString(),
        completedAt: r['הושלם בתאריך'] || (isCompleted ? new Date().toISOString() : undefined)
      };
    });
  };

  /**
   * Step 1: Detect Owners & Prepare Smart Multi-User Mapping Modal
   */
  const processRawImportData = ({ rawAccounts, rawBudget, explicitMonths, rawCalculators, rawTasks, rawViewState }) => {
    let newMonths = explicitMonths || [];
    if (!newMonths.length && rawAccounts.length) {
      const monthSet = new Set();
      rawAccounts.forEach(row => {
        Object.keys(row).forEach(k => {
          const normalized = normalizeMonthHeader(k);
          if (normalized) monthSet.add(normalized);
        });
      });
      newMonths = sortMonths(Array.from(monthSet));
    }

    // Detect distinct owners in the accounts
    const ownerCounts = {};
    rawAccounts.forEach(row => {
      const rawOwner = extractRawOwner(row);
      ownerCounts[rawOwner] = (ownerCounts[rawOwner] || 0) + 1;
    });

    const distinctOwners = Object.keys(ownerCounts);

    // Smart Multi-User Mapping Guess
    const initialMapping = {};
    const usedMemberUids = new Set();

    // Pass A: Exact or pattern match
    distinctOwners.forEach((rawOwner) => {
      const rLower = rawOwner.toLowerCase();
      
      let foundMember = users.find(u => {
        const uUid = (u.uid || u.id || '').toLowerCase();
        const uEmail = (u.email || '').toLowerCase();
        const uName = (u.displayName || u.name || '').toLowerCase();
        if (uUid && uUid === rLower) return true;
        if (uEmail && uEmail === rLower) return true;
        if (uName && (uName === rLower || (uName.length > 2 && rLower.includes(uName)) || (rLower.length > 2 && uName.includes(rLower)))) return true;
        return false;
      });

      if (!foundMember && (
        rLower === 'u1' || rLower === 'user1' || rLower === '1' || 
        rLower.includes('ראשי') || rLower.includes('אדמין') || rLower.includes('admin') || rLower.includes('owner')
      )) {
        foundMember = users[0];
      }

      if (!foundMember && (
        rLower === 'u2' || rLower === 'user2' || rLower === '2' || 
        rLower.includes('משני') || rLower.includes('בן זוג') || rLower.includes('בת זוג') || rLower.includes('partner') || rLower.includes('member')
      )) {
        foundMember = users[1] || users[0];
      }

      if (foundMember) {
        const targetUid = foundMember.uid || foundMember.id;
        initialMapping[rawOwner] = targetUid;
        usedMemberUids.add(targetUid);
      }
    });

    // Pass B: Distribute remaining unmapped owners to available members
    distinctOwners.forEach((rawOwner, idx) => {
      if (!initialMapping[rawOwner]) {
        const unusedMember = users.find(u => !usedMemberUids.has(u.uid || u.id));
        if (unusedMember) {
          const targetUid = unusedMember.uid || unusedMember.id;
          initialMapping[rawOwner] = targetUid;
          usedMemberUids.add(targetUid);
        } else {
          const fallbackUser = users[idx] || users[0];
          initialMapping[rawOwner] = fallbackUser ? (fallbackUser.uid || fallbackUser.id) : '';
        }
      }
    });

    setPendingImportData({
      rawAccounts,
      rawBudget,
      newMonths,
      rawCalculators,
      rawTasks,
      rawViewState,
      ownerCounts,
      distinctOwners
    });
    setUserMapping(initialMapping);

    if (distinctOwners.length > 0) {
      setShowMappingModal(true);
      setStatusMsg('');
    } else {
      executeImport({
        rawAccounts,
        rawBudget,
        newMonths,
        rawCalculators,
        rawTasks,
        rawViewState,
        resolvedUserMapping: {}
      });
    }
  };

  /**
   * Step 2: Confirm Mapping & Sync to Cloud & State
   */
  const handleConfirmImport = async () => {
    if (!pendingImportData) return;
    setIsProcessingImport(true);
    await executeImport({
      ...pendingImportData,
      resolvedUserMapping: userMapping
    });
    setIsProcessingImport(false);
    setShowMappingModal(false);
    setPendingImportData(null);
  };

  /**
   * Core Import Execution Function - Complete and Lossless Round-Trip
   */
  const executeImport = async ({
    rawAccounts,
    rawBudget,
    newMonths,
    rawCalculators,
    rawTasks,
    rawViewState,
    resolvedUserMapping
  }) => {
    try {
      const validUids = new Set(users.map(u => u.uid || u.id));
      const defaultAdminUid = users[0]?.uid || users[0]?.id || (authUser?.uid || 'u1');

      // Helper to resolve any user key/display name to a valid room member UID
      const resolveMemberUid = (rawKey, fallback = defaultAdminUid) => {
        if (!rawKey) return fallback;
        const trimmed = String(rawKey).trim();
        if (resolvedUserMapping[trimmed] && validUids.has(resolvedUserMapping[trimmed])) {
          return resolvedUserMapping[trimmed];
        }
        if (validUids.has(trimmed)) return trimmed;
        const matched = users.find(u => {
          const uName = (u.displayName || u.name || '').trim().toLowerCase();
          return uName && uName === trimmed.toLowerCase();
        });
        return matched ? (matched.uid || matched.id) : fallback;
      };

      // 1. Transform Accounts (preserve exact IDs, orders, balances, flaggedMonths)
      const newAccounts = (rawAccounts || []).map((row, idx) => {
        const rawOwner = extractRawOwner(row);
        let resolvedUid = resolvedUserMapping[rawOwner];

        if (!resolvedUid || !validUids.has(resolvedUid)) {
          resolvedUid = defaultAdminUid;
        }

        // Build normalized month lookup map for this row
        const normalizedRowMonths = {};
        Object.keys(row).forEach(k => {
          const normM = normalizeMonthHeader(k);
          if (normM) normalizedRowMonths[normM] = row[k];
        });

        const balances = {};
        if (newMonths && newMonths.length > 0) {
          newMonths.forEach(m => {
            const rawCell = row[m] !== undefined ? row[m] : normalizedRowMonths[m];
            balances[m] = parseNumericCell(rawCell, 0);
          });
        } else if (row.balances) {
          Object.assign(balances, row.balances);
        }

        const explicitOrder = row['סדר'] !== undefined ? Number(row['סדר']) : (row.order !== undefined ? Number(row.order) : idx);

        // Flagged months restoration
        let flaggedMonths = {};
        if (row.flaggedMonths && typeof row.flaggedMonths === 'object') {
          flaggedMonths = row.flaggedMonths;
        } else if (row['חודשים מסומנים בדגל'] && row['חודשים מסומנים בדגל'] !== 'ללא') {
          const monthsParsed = String(row['חודשים מסומנים בדגל']).split(',').map(s => s.trim());
          monthsParsed.forEach(m => {
            if (m) flaggedMonths[m] = true;
          });
        } else if (row['מסומן בדגל'] === 'כן' || row['מסומן בדגל'] === 'true' || row.isFlagged === true) {
          const targetM = (newMonths && newMonths.length > 0) ? newMonths[newMonths.length - 1] : (selectedMonth || '08/2026');
          flaggedMonths[targetM] = true;
        }

        const originalId = row['מזהה חשבון'] || row.id;
        const rawCategory = String(row['סוג החשבון'] || row.category || '').trim();
        const resolvedCategory = hebToCat[rawCategory] || (['short', 'medium', 'long', 'liability'].includes(rawCategory) ? rawCategory : 'short');

        return {
          id: originalId || ('acc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9)),
          name: String(row['שם החשבון'] || row['Name'] || row.name || 'חשבון מיובא').trim(),
          category: resolvedCategory,
          currency: normalizeCurrencyCode(row['מטבע'] || row['Currency'] || row.currency),
          ownerId: resolvedUid,
          order: isNaN(explicitOrder) ? idx : explicitOrder,
          balances,
          flaggedMonths
        };
      });

      // 2. Transform Budget (preserve item IDs, categories, amounts; never wipe existing budget on empty sheet)
      let formattedBudget = null;
      let budgetItemsCount = 0;
      if (rawBudget) {
        if (Array.isArray(rawBudget) && rawBudget.length > 0) {
          formattedBudget = { incomes: [], fixedExpenses: [], variableExpenses: [], savings: [] };
          rawBudget.forEach(row => {
            const rawCat = String(row['קטגוריה'] || row['סוג החשבון'] || '').trim();
            const bCat = hebToBudget[rawCat] || rawCat;
            if (bCat && formattedBudget[bCat]) {
              formattedBudget[bCat].push({
                id: row['מזהה סעיף'] || row.id || ('item_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9)),
                name: String(row['שם הסעיף'] || row['שם החשבון'] || row['Name'] || row.name || 'סעיף תקציב').trim(),
                currency: normalizeCurrencyCode(row['מטבע'] || row['Currency'] || row.currency || 'ILS'),
                amount: parseNumericCell(row['סכום'] ?? row['סכום (₪)'] ?? row['Amount'] ?? row.amount, 0)
              });
              budgetItemsCount++;
            }
          });
          if (budgetItemsCount === 0) {
            formattedBudget = null;
          }
        } else if (!Array.isArray(rawBudget) && typeof rawBudget === 'object') {
          formattedBudget = { incomes: [], fixedExpenses: [], variableExpenses: [], savings: [] };
          ['incomes', 'fixedExpenses', 'variableExpenses', 'savings'].forEach(cat => {
            if (Array.isArray(rawBudget[cat])) {
              formattedBudget[cat] = rawBudget[cat].map(item => ({
                ...item,
                currency: normalizeCurrencyCode(item.currency || 'ILS'),
                amount: parseNumericCell(item.amount, 0)
              }));
            }
          });
          budgetItemsCount = Object.values(formattedBudget).reduce((acc, curr) => acc + (Array.isArray(curr) ? curr.length : 0), 0);
        }
      }

      // 3. Transform Calculators & remap member UIDs for fire/pension
      let finalCalculators = null;
      if (rawCalculators) {
        const remapPerUserMap = (mapObj) => {
          if (!mapObj || typeof mapObj !== 'object') return {};
          const remapped = {};
          Object.entries(mapObj).forEach(([k, v]) => {
            const mappedUid = resolveMemberUid(k, k);
            remapped[mappedUid] = v;
          });
          return remapped;
        };
        finalCalculators = {
          ...rawCalculators,
          fire: remapPerUserMap(rawCalculators.fire),
          pension: remapPerUserMap(rawCalculators.pension)
        };
      }

      // 4. Transform Tasks & remap assignedTo UIDs
      let finalTasks = rawTasks || null;
      if (finalTasks && Array.isArray(finalTasks)) {
        finalTasks = finalTasks.map((t, idx) => {
          const rawAssignee = String(t.assignedTo || t['שויך אל'] || t['שיוך למשתמש'] || '').trim();
          const mappedAssignee = rawAssignee && rawAssignee !== 'כללי'
            ? resolveMemberUid(rawAssignee, '')
            : '';
          return {
            id: t.id || t['מזהה ייחודי'] || t['מזהה'] || ('task_imp_' + Date.now() + '_' + idx),
            title: t.title || t['כותרת המשימה'] || 'משימה',
            description: t.description || t['תיאור המשימה'] || '',
            priority: t.priority || 'medium',
            completed: Boolean(t.completed),
            completedAt: t.completedAt || (t.completed ? new Date().toISOString() : undefined),
            assignedTo: mappedAssignee,
            targetDate: t.targetDate || t['תאריך יעד'] || '',
            createdAt: t.createdAt || t['נוצר בתאריך'] || new Date().toISOString()
          };
        });
      }

      // 5. Update local React States
      if (setAccounts && newAccounts.length > 0) {
        setAccounts(newAccounts);
      }
      if (newMonths && newMonths.length > 0 && setMonthsList) {
        setMonthsList(newMonths);
      }
      if (formattedBudget && setBudget) {
        setBudget(formattedBudget);
      }
      if (finalCalculators && setCalculatorsData) {
        setCalculatorsData(finalCalculators);
      }
      if (finalTasks && setTasks) {
        setTasks(finalTasks);
      }
      if (setSelectedMonth) {
        if (rawViewState?.selectedMonth) {
          setSelectedMonth(rawViewState.selectedMonth);
        } else if (newMonths && newMonths.length > 0 && (!selectedMonth || !newMonths.includes(selectedMonth))) {
          setSelectedMonth(newMonths[newMonths.length - 1]);
        }
      }
      if (setSelectedPersonalUserId && authUser) {
        setSelectedPersonalUserId(authUser.uid);
      }

      // 6. Safe Cloud Sync: delete ONLY stale account IDs BEFORE writing restored accounts
      const syncOpts = { throwOnError: true };
      if (newAccounts.length > 0 && deleteAccountFromCloud && accounts.length > 0) {
        const incomingIds = new Set(newAccounts.map(a => a.id));
        const staleAccounts = accounts.filter(acc => !incomingIds.has(acc.id));
        if (staleAccounts.length > 0) {
          await Promise.all(staleAccounts.map(acc => deleteAccountFromCloud(acc.id, syncOpts)));
        }
      }

      const syncPromises = [];

      if (newMonths && newMonths.length > 0 && syncMonthsToCloud) {
        syncPromises.push(syncMonthsToCloud(newMonths, syncOpts));
      }

      if (newAccounts.length > 0 && syncAccountToCloud) {
        syncPromises.push(...newAccounts.map(acc => syncAccountToCloud(acc, syncOpts)));
      }

      if (formattedBudget && syncBudgetToCloud) {
        syncPromises.push(syncBudgetToCloud(formattedBudget, syncOpts));
      }

      if (finalCalculators && syncCalculatorsToCloud) {
        syncPromises.push(syncCalculatorsToCloud(finalCalculators, syncOpts));
      }

      if (finalTasks && syncTasksToCloud) {
        syncPromises.push(syncTasksToCloud(finalTasks, syncOpts));
      }

      await Promise.all(syncPromises);

      // 7. Friendly Success Notice
      const parts = [];
      if (newAccounts.length > 0) parts.push(`${newAccounts.length} חשבונות`);
      if (budgetItemsCount > 0) parts.push(`${budgetItemsCount} סעיפי תקציב`);
      if (finalCalculators) parts.push('מחשבונים פיננסיים');
      if (finalTasks && finalTasks.length > 0) parts.push(`${finalTasks.length} משימות`);

      setStatusType('success');
      setStatusMsg(`השחזור הושלם בהצלחה מלאה! כל הנתונים סונכרנו ישירות לענן: ${parts.join(', ')}.`);
    } catch (err) {
      console.error('Error during import execution:', err);
      setStatusType('error');
      setStatusMsg('שגיאה במהלך ייבוא וסנכרון הנתונים.');
    }
  };

  const activeReportMonth =
    selectedMonth || (monthsList && monthsList.length > 0 ? monthsList[monthsList.length - 1] : '');

  const handleOpenMonthlyReport = () => {
    setShowMonthlyReport(true);
  };

  return (
    <>
      <div className="no-print bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E8E2D8] dark:border-stone-800 p-6 rounded-2xl space-y-6 shadow-xs max-w-2xl mx-auto font-sans text-right transition-colors" dir="rtl">
        <div>
          <h2 className="text-xl font-black text-stone-900 dark:text-stone-100">ייצוא, גיבוי וייבוא נתונים</h2>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 leading-relaxed">
            הנתונים שלכם מוצפנים ומסונכרנים בענן בזמן אמת. תוכלו להוריד קובץ גיבוי מלא של המערכת ב-Excel, להפיק דוח חודשי מעוצב ל-PDF או לשיתוף, או לייבא קובץ נתונים לשחזור מלא.
          </p>
        </div>

        {statusMsg && (
          <div className={`p-3.5 rounded-xl text-xs font-bold text-center border transition-all ${
            statusType === 'success' 
              ? 'bg-[#E8F5E9] dark:bg-emerald-950/40 text-[#2E7D32] dark:text-emerald-300 border-[#C8E6C9] dark:border-emerald-800' 
              : statusType === 'error'
                ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                : 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800'
          }`}>
            {statusMsg}
          </div>
        )}

        {/* Executive Monthly PDF / Print Report Section */}
        <div className="bg-[#FAF7F2] dark:bg-[#252525] p-5 sm:p-6 rounded-2xl border border-[#E8E2D8] dark:border-stone-800 space-y-3.5 transition-colors">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-[#E8F5E9] dark:bg-emerald-950/60 text-[#2E7D32] dark:text-emerald-300 border border-[#C8E6C9] dark:border-emerald-800 rounded-xl flex items-center justify-center shrink-0">
              <Printer className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                דוח מנהלים חודשי להדפסה / PDF
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                דוח נקי בעברית הכולל הון נקי, תקציב ופירוט חשבונות לחודש {activeReportMonth || 'הנוכחי'}
              </p>
            </div>
          </div>

          {isPrivacyMode && (
            <div className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              שימו לב: מצב פרטיות פעיל כרגע, ולכן הסכומים בדוח יופיעו מוסתרים. להפקת דוח מלא כבו את מצב הפרטיות.
            </div>
          )}

          <button
            type="button"
            onClick={handleOpenMonthlyReport}
            className="w-full py-3.5 px-4 bg-[#2E7D32] hover:bg-[#1B5E20] text-white font-bold text-xs sm:text-sm rounded-xl shadow-xs transition cursor-pointer flex items-center justify-center gap-2"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>הפק / צפה בדוח חודשי (PDF / שיתוף)</span>
          </button>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 text-center">
            נפתח בתצוגה נקייה עם אפשרויות להדפסה כ-PDF, שמירה/שיתוף בנייד והעתקת סיכום
          </p>
        </div>

        {/* Export Section */}
        <div className="bg-[#FAF7F2] dark:bg-[#252525] p-6 rounded-2xl border border-[#E8E2D8] dark:border-stone-800 space-y-4 transition-colors">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-[#E8F5E9] dark:bg-emerald-950/60 text-[#2E7D32] dark:text-emerald-300 border border-[#C8E6C9] dark:border-emerald-800 rounded-xl flex items-center justify-center text-xl font-black shrink-0">
              📊
            </div>
            <div>
              <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">ייצוא נתונים מלא</h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                הורדת קבצי Excel ברורים ומובנים: גיבוי מלא או תבנית נקייה ללא נתונים
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {/* 1. Full Excel Export */}
            <button
              onClick={() => handleExportXLSX(false)}
              className="p-4 bg-[#E8F5E9] hover:bg-[#C8E6C9] dark:bg-emerald-950/50 dark:hover:bg-emerald-900/60 text-[#2E7D32] dark:text-emerald-300 border border-[#A5D6A7] dark:border-emerald-700 font-bold text-xs rounded-xl shadow-xs transition cursor-pointer flex flex-col items-center justify-center gap-2 text-center"
            >
              <span className="text-2xl">📗</span>
              <span className="text-sm font-black">הורד קובץ Excel (.xlsx)</span>
              <span className="text-[11px] font-normal opacity-85">גיבוי נתונים מלא של כל המערכת</span>
            </button>

            {/* 2. Blank Template (Headers Only - Single Current Month) */}
            <button
              onClick={() => handleExportXLSX(true)}
              className="p-4 bg-[#FFF8E1] hover:bg-[#FFECB3] dark:bg-amber-950/40 dark:hover:bg-amber-900/50 text-[#F57F17] dark:text-amber-300 border border-[#FFE082] dark:border-amber-700/60 font-bold text-xs rounded-xl shadow-xs transition cursor-pointer flex flex-col items-center justify-center gap-2 text-center"
            >
              <span className="text-2xl">📋</span>
              <span className="text-sm font-black">הורד תבנית ריקה (Excel)</span>
              <span className="text-[11px] font-normal opacity-85">כותרות בלבד לחודש הנוכחי ללא נתונים אישיים</span>
            </button>
          </div>
        </div>

        {/* Import Section */}
        <div className="bg-[#FAF7F2] dark:bg-[#252525] p-6 rounded-2xl border border-[#E8E2D8] dark:border-stone-800 space-y-4 transition-colors">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-[#E3F2FD] dark:bg-sky-950/60 text-[#1976D2] dark:text-sky-300 border border-[#BBDEFB] dark:border-sky-800 rounded-xl flex items-center justify-center text-xl font-black shrink-0">
              📥
            </div>
            <div>
              <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">ייבוא נתונים מקובץ Excel</h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                העלו קובץ גיבוי או תבנית שמילאתם. המערכת תשחזר את כל החשבונות, היתרות, התקציב, המחשבונים והמשימות.
              </p>
            </div>
          </div>

          <input 
            type="file" 
            accept=".xlsx, .xls, .csv, .json" 
            onChange={handleFileSelect} 
            className="hidden" 
            id="data-file-upload" 
          />
          <label 
            htmlFor="data-file-upload" 
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!isDraggingFile) setIsDraggingFile(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDraggingFile(false);
            }}
            onDrop={handleFileDrop}
            className={`block w-full py-6 px-4 text-center border-2 border-dashed font-bold text-xs rounded-xl shadow-xs transition cursor-pointer space-y-1.5 ${
              isDraggingFile
                ? 'bg-[#E8F5E9] dark:bg-emerald-950/50 border-[#2E7D32] text-[#2E7D32] scale-[1.01]'
                : 'bg-[#FFFFFF] hover:bg-[#F2ECE1] dark:bg-[#1E1E1E] dark:hover:bg-stone-800 text-stone-700 dark:text-stone-200 border-[#DDD6CA] dark:border-stone-700'
            }`}
          >
            <div className="text-3xl">{isDraggingFile ? '📂' : '📁'}</div>
            <div className="text-stone-900 dark:text-stone-100 font-black text-sm">
              {isDraggingFile ? 'שחרר כאן כדי לטעון את הקובץ' : 'לחצו כאן או גררו קובץ Excel (.xlsx) לייבוא'}
            </div>
            <div className="text-[11px] text-stone-400 dark:text-stone-500 font-normal">תמיכה מלאה בכל קבצי הגיבוי והתבניות (Excel / CSV)</div>
          </label>
        </div>

        {/* User Mapping Modal (Step 2 of Import) */}
        {showMappingModal && pendingImportData && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true">
            <div className="bg-white dark:bg-[#1E1E1E] rounded-3xl shadow-2xl border border-[#E8E2D8] dark:border-stone-800 max-w-lg w-full p-6 space-y-5 text-right font-sans max-h-[90vh] overflow-y-auto" dir="rtl">
              <div className="flex items-center justify-between border-b border-[#E8E2D8] dark:border-stone-800 pb-3">
                <div className="flex items-center gap-2">
                  <span className="text-xl">🔄</span>
                  <div>
                    <h3 className="text-lg font-black text-stone-900 dark:text-stone-100">שלב מיפוי משתמשים לייבוא</h3>
                    <span className="text-xs text-stone-500 dark:text-stone-400">התאמת בעלי חשבונות מהקובץ לחברי החדר הנוכחי</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMappingModal(false)}
                  className="text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 p-1 text-lg font-bold cursor-pointer"
                  aria-label="סגור"
                >
                  ✕
                </button>
              </div>

              {/* Import Preview Summary */}
              {(() => {
                const accCount = pendingImportData.rawAccounts?.length || 0;
                const monthsCount = pendingImportData.newMonths?.length || 0;
                const budgetCount = Array.isArray(pendingImportData.rawBudget)
                  ? pendingImportData.rawBudget.length
                  : pendingImportData.rawBudget && typeof pendingImportData.rawBudget === 'object'
                  ? Object.values(pendingImportData.rawBudget).reduce((s, arr) => s + (Array.isArray(arr) ? arr.length : 0), 0)
                  : 0;
                const tasksCount = Array.isArray(pendingImportData.rawTasks) ? pendingImportData.rawTasks.length : 0;
                const hasCalcs = Boolean(pendingImportData.rawCalculators);

                return (
                  <div className="bg-[#FAF7F2] dark:bg-[#252525] p-3.5 rounded-xl border border-[#E8E2D8] dark:border-stone-800 text-xs text-stone-600 dark:text-stone-300 space-y-2.5">
                    <p className="font-bold text-stone-800 dark:text-stone-200">
                      תצוגה מקדימה של הנתונים שזוהו בקובץ:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <span className="px-2 py-0.5 rounded-full bg-white dark:bg-stone-800 border border-[#DDD6CA] dark:border-stone-700 font-bold text-[11px] text-stone-800 dark:text-stone-200">
                        {accCount} חשבונות
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-white dark:bg-stone-800 border border-[#DDD6CA] dark:border-stone-700 font-bold text-[11px] text-stone-800 dark:text-stone-200">
                        {monthsCount} חודשים
                      </span>
                      {budgetCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-[#E8F5E9] border border-[#C8E6C9] font-bold text-[11px] text-[#2E7D32]">
                          {budgetCount} סעיפי תקציב
                        </span>
                      )}
                      {hasCalcs && (
                        <span className="px-2 py-0.5 rounded-full bg-[#E3F2FD] border border-[#BBDEFB] font-bold text-[11px] text-[#1565C0]">
                          נתוני מחשבונים
                        </span>
                      )}
                      {tasksCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 font-bold text-[11px] text-amber-800">
                          {tasksCount} משימות
                        </span>
                      )}
                    </div>
                    <p>
                      בחר עבור כל בעל חשבון מהקובץ לאיזה חבר מהחדר לשייך את נכסיו:
                    </p>
                  </div>
                );
              })()}

              <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                {pendingImportData.distinctOwners.map((rawOwner) => {
                  const count = pendingImportData.ownerCounts[rawOwner] || 0;
                  return (
                    <div key={rawOwner} className="bg-[#FAF7F2] dark:bg-[#252525] p-3 rounded-xl border border-[#E8E2D8] dark:border-stone-800 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-stone-900 dark:text-stone-100">
                          בעל חשבון בקובץ: <span className="text-[#2E7D32] dark:text-emerald-400 font-black">{rawOwner}</span>
                        </span>
                        <span className="text-[10px] bg-stone-200 dark:bg-stone-700 text-stone-700 dark:text-stone-200 px-2 py-0.5 rounded-full font-bold">
                          {count} חשבונות
                        </span>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] text-stone-500 dark:text-stone-400 font-bold block">
                          שייך לחבר בחדר הנוכחי:
                        </label>
                        <select
                          value={userMapping[rawOwner] || ''}
                          onChange={(e) => setUserMapping({ ...userMapping, [rawOwner]: e.target.value })}
                          className="w-full bg-white dark:bg-stone-800 border border-[#DDD6CA] dark:border-stone-700 text-stone-900 dark:text-stone-100 font-bold text-xs rounded-xl p-2.5 outline-none focus:border-[#4A90E2] cursor-pointer"
                        >
                          {users.map(u => {
                            const uUid = u.uid || u.id;
                            const uName = u.displayName || u.name;
                            return (
                              <option key={uUid} value={uUid}>
                                {uName} ({u.email || uUid})
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center gap-3 pt-3 border-t border-[#E8E2D8] dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => setShowMappingModal(false)}
                  className="flex-1 py-2.5 bg-[#FAF7F2] hover:bg-[#F2ECE1] dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 font-bold text-xs rounded-xl border border-[#DDD6CA] dark:border-stone-700 transition cursor-pointer"
                >
                  ביטול
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={isProcessingImport}
                  className="flex-1 py-2.5 bg-[#2E7D32] hover:bg-[#1B5E20] dark:bg-emerald-700 dark:hover:bg-emerald-800 text-white font-bold text-xs rounded-xl shadow-xs transition cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <span>✓</span>
                  <span>{isProcessingImport ? 'מייבא ומסנכרן...' : 'אשר ייבוא ושיוך נתונים'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Interactive & Printable Executive Monthly Report Modal */}
      <MonthlyPrintReport
        isOpen={showMonthlyReport}
        onClose={() => setShowMonthlyReport(false)}
        roomName={roomName || currentRoom?.name || 'החדר הפיננסי'}
        selectedMonth={activeReportMonth}
        roomStats={roomStats}
        budgetTotals={budgetTotals}
        accounts={accounts}
        users={users}
        roomCurrency={roomCurrency}
        rates={rates}
        isPrivacyMode={isPrivacyMode}
      />
    </>
  );
}
