import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Sparkles,
  Send,
  ListTodo,
  KeyRound,
  Check,
  Trash2,
  ShieldCheck,
  Copy,
  RotateCcw,
  PlusCircle
} from 'lucide-react';
import {
  callGeminiAPI,
  getGeminiApiKey,
  saveGeminiApiKey,
  hasGeminiApiKey,
  getActiveGeminiModelLabel
} from '../../utils/gemini';
import { FormattedText } from '../../utils/textParser';
import { getAccountTotalsForMonth, DEFAULT_EXCHANGE_RATES, convertCurrency } from '../../utils/calculations';
import { getCachedRatesForMonth } from '../../utils/exchangeRates';
import { getMonthlyNormalizedAmount } from '../../hooks/useFinancialStats';
import { fmtCurrency } from '../../utils/formatters';
import { usePrivacy } from '../../context/PrivacyContext';
import FinancialTaskList from '../tasks/FinancialTaskList';
import { DEFAULT_TASKS } from '../../constants/initialData';

const QUICK_PROMPTS = [
  'איפה אפשר לחסוך בתקציב החודשי?',
  'האם קרן החירום שלי מספיקה?',
  'בדיקת פיזור נכסים ורמת נזילות',
  'איך להגדיל את שיעור החיסכון?'
];

/**
 * Extracts clean bullet/numbered action items from the "צעדים אופרטיביים" section
 * of a Markdown AI report (falls back to last bullet list if heading varies).
 */
export function extractActionItemsFromReport(markdown) {
  if (!markdown || typeof markdown !== 'string') return [];
  const lines = markdown.split('\n');
  let inActionsSection = false;
  const actionItems = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (/^#{1,3}\s+/.test(trimmed)) {
      inActionsSection = /צעדים|אופרטיב|המלצות|פעולות/i.test(trimmed);
      continue;
    }
    if (!inActionsSection) continue;
    const bulletMatch = trimmed.match(/^(?:[*-]|\d+[.)])\s+(.+)$/);
    if (bulletMatch) {
      const cleaned = bulletMatch[1].replace(/\*\*/g, '').trim();
      if (cleaned.length >= 6) {
        actionItems.push(cleaned);
      }
    }
  }
  return actionItems.slice(0, 6);
}

/**
 * Builds a structured Hebrew financial context snapshot for Gemini prompts.
 * When `anonymize` is true, masks member display names and individual account/budget item names.
 */
export function buildFinancialSnapshotContext({
  roomStats = {},
  budgetTotals = {},
  budget = null,
  accounts = [],
  selectedMonth = '',
  monthsList = [],
  users = [],
  isSingleMember = false,
  roomCurrency = 'ILS',
  rates = DEFAULT_EXCHANGE_RATES,
  anonymize = false
}) {
  const fmt = (val) => fmtCurrency(val || 0, roomCurrency);
  const netWorth = roomStats?.netWorth || 0;
  const liquid = roomStats?.liquid || 0;
  const nonLiquid = roomStats?.nonLiquid || 0;
  const liabilities = roomStats?.liabilities || 0;
  const emergencyMonths = roomStats?.emergencyMonths || 0;

  const grossAssets = Math.max(liquid + nonLiquid, 0);
  const liquidPct = grossAssets > 0 ? ((liquid / grossAssets) * 100).toFixed(1) : '0.0';
  const nonLiquidPct = grossAssets > 0 ? ((nonLiquid / grossAssets) * 100).toFixed(1) : '0.0';

  const catLabels = {
    short: 'נזיל מיידי / טווח קצר',
    medium: 'נזיל מושקע / טווח בינוני',
    long: 'לא נזיל / טווח ארוך (פנסיוני)',
    liability: 'התחייבות'
  };

  const personalBreakdownStr = (users || []).map((m, uIdx) => {
    const memberUid = m.uid || m.id;
    const memberLabel = anonymize ? `משתמש ${uIdx + 1}` : (m.displayName || m.name || `משתמש ${uIdx + 1}`);
    const accs = (accounts || []).filter(a => a.ownerId === memberUid);
    const totals = getAccountTotalsForMonth(accs, selectedMonth, rates, roomCurrency);

    const catCounters = {};
    const accDetails = accs.map(acc => {
      const bal = acc.balances?.[selectedMonth] ?? 0;
      const accCur = acc.currency || 'ILS';
      const catKey = acc.category || 'short';
      const catName = catLabels[catKey] || 'נכס';
      catCounters[catKey] = (catCounters[catKey] || 0) + 1;
      const accLabel = anonymize ? `חשבון ${catName} #${catCounters[catKey]}` : acc.name;
      return `    - ${accLabel} [${catName}]: ${fmtCurrency(bal, accCur)}`;
    }).join('\n');

    return `* פרופיל ${memberLabel}:
  סך הון נטו: ${fmt(totals.netWorth)} | נזיל (קצר + בינוני): ${fmt(totals.liquid)} | לא נזיל: ${fmt(totals.nonLiquid)} | התחייבויות: ${fmt(totals.liabilities)}
  פירוט חשבונות ונכסים קיימים:
${accDetails || '    (אין חשבונות מוגדרים)'}`;
  }).join('\n\n');

  // Optional multi-month trend summary (last 6 months)
  const recentMonths = (monthsList || []).slice(-6);
  const trendLines = recentMonths.length >= 2
    ? recentMonths.map(m => {
        const mRates = m === selectedMonth ? rates : getCachedRatesForMonth(m);
        const t = getAccountTotalsForMonth(accounts || [], m, mRates, roomCurrency);
        return `  - ${m}: הון נטו ${fmt(t.netWorth)} (נזיל ${fmt(t.liquid)})`;
      }).join('\n')
    : '';

  // Top budget items (omitted when anonymize is enabled to protect merchant/item names)
  let topBudgetStr = '';
  if (!anonymize && budget) {
    const summarizeTop = (list) =>
      (list || [])
        .map(item => ({
          name: item.name,
          monthlyVal: convertCurrency(getMonthlyNormalizedAmount(item), item.currency || 'ILS', roomCurrency, rates)
        }))
        .filter(i => i.monthlyVal > 0)
        .sort((a, b) => b.monthlyVal - a.monthlyVal)
        .slice(0, 5)
        .map(i => `${i.name} (${fmt(i.monthlyVal)})`)
        .join(', ');

    const fixedTop = summarizeTop(budget.fixedExpenses);
    const varTop = summarizeTop(budget.variableExpenses);
    const savTop = summarizeTop(budget.savings);
    const parts = [];
    if (fixedTop) parts.push(`- סעיפי הוצאות קבועות עיקריים: ${fixedTop}`);
    if (varTop) parts.push(`- סעיפי הוצאות משתנות עיקריים: ${varTop}`);
    if (savTop) parts.push(`- אפיקי חיסכון חודשיים: ${savTop}`);
    if (parts.length) topBudgetStr = '\n' + parts.join('\n');
  }

  const entityLabel = isSingleMember ? 'המשתמש (יחיד)' : `משק הבית (${(users || []).length} שותפים)`;

  return `נתוני התיק והתקציב של ${entityLabel} (חודש עבודה: ${selectedMonth}, מטבע תצוגה: ${roomCurrency}):

מאקרו והון:
- סך הון נטו: ${fmt(netWorth)}
- הון נזיל (טווח קצר + בינוני): ${fmt(liquid)} (${liquidPct}% מסך הנכסים)
- הון פנסיוני / לא נזיל: ${fmt(nonLiquid)} (${nonLiquidPct}% מסך הנכסים)
- סך התחייבויות: ${fmt(liabilities)}
- חודשי כיסוי קרן חירום: ${emergencyMonths.toFixed(1)} חודשים

תזרים ותקציב חודשי:
- הכנסה חודשית נטו: ${fmt(budgetTotals?.totalIncome)}
- הוצאות קבועות: ${fmt(budgetTotals?.totalFixed)} (${(budgetTotals?.fixedPct || 0).toFixed(1)}% מההכנסה)
- הוצאות משתנות: ${fmt(budgetTotals?.totalVar)} (${(budgetTotals?.varPct || 0).toFixed(1)}% מההכנסה)
- שיעור חיסכון והשקעה חודשי: ${fmt(budgetTotals?.totalSavings)} (${(budgetTotals?.savingsPct || 0).toFixed(1)}% מההכנסה)${topBudgetStr}${
    trendLines ? `\n\nמגמת הון בחודשים האחרונים:\n${trendLines}` : ''
  }

פירוט מלא של פרופילים וכל החשבונות:
${personalBreakdownStr || '(אין חשבונות מוגדרים)'}`;
}

const INITIAL_ASSISTANT_MSG = {
  role: 'assistant',
  text: 'שלום! אני היועץ הפיננסי שלכם ב-AI. אני מקושר בזמן אמת לנתוני התיק והתקציב שלכם וזוכר את הקשר השיחה. איך אוכל לעזור היום?'
};

export default function AIAdvisorTab({
  roomStats,
  budgetTotals,
  budget = null,
  accounts,
  selectedMonth,
  monthsList = [],
  users,
  isSingleMember = false,
  isPrivacyMode: propPrivacy,
  roomCurrency = 'ILS',
  rates = DEFAULT_EXCHANGE_RATES,
  tasks,
  onUpdateTasks
}) {
  const { isPrivacyMode: contextPrivacy } = usePrivacy();
  const isPrivacyMode = propPrivacy ?? contextPrivacy;
  const [activeSubTab, setActiveSubTab] = useState('advisor'); // 'advisor' | 'tasks'
  const [internalTasks, setInternalTasks] = useState(DEFAULT_TASKS);
  const currentTasks = tasks ?? internalTasks;
  const handleUpdateTasks = onUpdateTasks || setInternalTasks;
  const pendingTasksCount = (currentTasks || []).filter(t => !t.completed).length;

  const [aiAuditReport, setAiAuditReport] = useState('');
  const [auditError, setAuditError] = useState('');
  const [isGeneratingAudit, setIsGeneratingAudit] = useState(false);
  const [activeModelLabel, setActiveModelLabel] = useState(() => getActiveGeminiModelLabel());
  const [showKeySettings, setShowKeySettings] = useState(() => !hasGeminiApiKey());
  const [apiKeyInput, setApiKeyInput] = useState(() => getGeminiApiKey());
  const [keyConfigured, setKeyConfigured] = useState(() => hasGeminiApiKey());
  const [keySavedNotice, setKeySavedNotice] = useState(false);
  const [anonymizeForAI, setAnonymizeForAI] = useState(false);
  const [addedActionIndices, setAddedActionIndices] = useState({});
  const [copiedChat, setCopiedChat] = useState(false);

  const [chatMessages, setChatMessages] = useState([INITIAL_ASSISTANT_MSG]);
  const [userInput, setUserInput] = useState('');
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const chatContainerRef = useRef(null);

  const extractedActions = useMemo(
    () => extractActionItemsFromReport(aiAuditReport),
    [aiAuditReport]
  );

  // Smoothly scroll only the chat container without causing horizontal shifts on the main page
  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [chatMessages]);

  const handleSaveApiKey = (e) => {
    e.preventDefault();
    saveGeminiApiKey(apiKeyInput);
    const configured = hasGeminiApiKey();
    setKeyConfigured(configured);
    setKeySavedNotice(true);
    setTimeout(() => setKeySavedNotice(false), 2500);
    if (configured) {
      setAuditError('');
    }
  };

  const handleClearApiKey = () => {
    saveGeminiApiKey('');
    setApiKeyInput('');
    setKeyConfigured(hasGeminiApiKey());
  };

  const handleAddRecommendationAsTask = (actionText, idx) => {
    const shortTitle = actionText.length > 75 ? actionText.slice(0, 72).trim() + '...' : actionText;
    const newTask = {
      id: `task_ai_${Date.now()}_${idx}`,
      title: shortTitle,
      description: actionText.length > 75 ? actionText : `נוצר מתוך המלצת יועץ AI (${selectedMonth})`,
      priority: 'high',
      assignedTo: '',
      targetDate: '',
      recurrence: 'none',
      completed: false,
      createdAt: new Date().toISOString()
    };
    handleUpdateTasks([newTask, ...(currentTasks || [])]);
    setAddedActionIndices(prev => ({ ...prev, [idx]: true }));
  };

  const handleCopyChat = async () => {
    try {
      const transcript = chatMessages
        .map(m => `${m.role === 'user' ? 'משתמש' : 'יועץ AI'}: ${m.text}`)
        .join('\n\n');
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(transcript);
        setCopiedChat(true);
        setTimeout(() => setCopiedChat(false), 2000);
      }
    } catch {}
  };

  const handleClearChat = () => {
    setChatMessages([INITIAL_ASSISTANT_MSG]);
  };

  const buildSnapshot = () =>
    buildFinancialSnapshotContext({
      roomStats,
      budgetTotals,
      budget,
      accounts,
      selectedMonth,
      monthsList,
      users,
      isSingleMember,
      roomCurrency,
      rates,
      anonymize: anonymizeForAI
    });

  const generateFullAudit = async () => {
    setIsGeneratingAudit(true);
    setAuditError('');
    setAddedActionIndices({});
    try {
      const snapshot = buildSnapshot();

      const systemInstruction = `אתה מנוע ניתוח פיננסי בכיר (Executive Financial Intelligence). תפקידך להפיק דוח תמציתי, אנליטי ומדויק ברמת Executive Financial Dashboard Summary עבור ${isSingleMember ? 'המשתמש' : 'משק הבית'}.

כללי ניסוח ומקצועיות מחייבים (Strict Rules):
1. ללא פנייה אישית או מבנה מכתב: אסור בתכלית האיסור לפתוח ב"שלום", "לכבוד", "בברכה", "שלום רב", "אני שמח להציג" וכדומה. פתח מיד בכותרת הראשונה של הדוח!
2. ללא פסקאות סיכום מתקתקות: אסור להוסיף פסקאות סיכום, איחולי הצלחה או מילות פרידה בסוף. הסעיף האחרון בדוח חייב להיות שורת הצעדים האופרטיביים בלבד!
3. סגנון ישיר, אנליטי וחד: ללא "טקסט ממלא" או קלישאות. כל משפט מעניק ערך ותובנה כמותית או מבנית.
4. הדגשות: חובה להשתמש ב-**בולד** על מספרים, יחסים, אחוזים ומדדי מפתח קריטיים כדי להבטיח סריקה מהירה ומיידית.
5. הבחנה פיננסית קריטית לגבי "הון נזיל": הון נזיל אינו שווה ערך למזומן בלתי מושקע, עו"ש או "כסף ששוכב סתם" (Cash Drag)! הון נזיל במערכת כולל גם תיקי השקעות ממוסים, קרנות כספיות, קופות גמל להשקעה וכדומה. חל איסור מוחלט להניח שכל ההון הנזיל אינו מושקע!
6. סריקה פרטנית של החשבונות: עליך לסרוק כל חשבון וחשבון מתוך הפירוט, לאבחן מתוך שמות החשבונות והקטגוריות איפה הכסף נמצא בפועל, ולהתייחס לכך ישירות באבחון הקצאת הנכסים ובצעדים האופרטיביים.
7. אורך מאוזן וממוקד: שמור על היקף של כ-400-500 מילים.`;

      const prompt = `${snapshot}

עליך לבנות את הדוח במבנה Markdown קבוע, הכולל כותרות משנה (##) ובולטים (*) בלבד, לפי 4 הסעיפים הבאים:

## סקירת מצב ותובנות מאקרו
סיכום תמציתי של יחס נזילות, קצב צמיחה והלימות קרן החירום. אין לחזור סתמית על המספרים הגולמיים, אלא להסביר בחדות מה הם מעידים על החוסן הפיננסי. הדגש ב-**בולד** כל יחס ומדד מפתח.

## ניתוח תזרים ויעילות חודשית
אבחון מעמיק של יחסי התקציב (הכנסה מול הוצאות קבועות/משתנות מול שיעור חיסכון נקי). הצבע על "צווארי בקבוק", סעיפים כבדים והזדמנויות ברורות להתייעלות והגדלת שיעור החיסכון.

## אופטימיזציית נכסים ופערים
סריקה פרטנית של כל החשבונות והנכסים. אבחן במדויק היכן מושקע ההון הנזיל, ציין פערים בחלוקת ההון בין טווח קצר/בינוני/ארוך, והזדמנויות לאופטימיזציית מיסוי ותשואה.

## צעדים אופרטיביים מומלצים
הצג בדיוק 3-4 צעדים קצרים, ברורים ומעשיים (Action Items) שניתן ליישם מיד. נסח כל צעד כבולט (*) עם הדגשת **בולד** על הפעולה והסכומים/יעדים.

(תזכורת קריטית: התחל ישר בכותרת הראשונה. ללא פתיח, ללא משפטי נימוס, וללא פסקת סיום).`;

      const response = await callGeminiAPI(prompt, systemInstruction);
      setActiveModelLabel(getActiveGeminiModelLabel());
      setAiAuditReport(response);
    } catch (err) {
      console.error("Error generating full audit report:", err);
      setAuditError(err.message || "אירעה שגיאה ביצירת הדוח. אנא נסה שוב.");
      if (!hasGeminiApiKey()) {
        setShowKeySettings(true);
      }
    } finally {
      setIsGeneratingAudit(false);
    }
  };

  const handleSendMessage = async (overrideText = null) => {
    const textToSend = (overrideText !== null ? overrideText : userInput).trim();
    if (isSendingMessage || !textToSend) return;

    const nextUserMsg = { role: 'user', text: textToSend };
    const updatedHistory = [...chatMessages, nextUserMsg];
    setChatMessages(updatedHistory);
    if (overrideText === null) setUserInput('');
    setIsSendingMessage(true);

    try {
      const snapshot = buildSnapshot();
      const systemInstruction = `אתה יועץ פיננסי בכיר בישראל. ענה בעברית בצורה ישירה, אנליטית ומעשית, ללא פתיחים או גינונים מיותרים, עם הדגשות **בולד** על נתונים ומספרים קריטיים.
התבסס על הנתונים הפיננסיים העדכניים להלן:
${snapshot}`;

      // Build multi-turn contents (skip initial static welcome greeting, cap at last 10 turns)
      const conversationTurns = updatedHistory
        .slice(1)
        .slice(-10)
        .map(m => ({
          role: m.role === 'user' ? 'user' : 'model',
          parts: [{ text: m.text }]
        }));

      const aiReply = await callGeminiAPI(conversationTurns, systemInstruction);
      setActiveModelLabel(getActiveGeminiModelLabel());
      setChatMessages(prev => [...prev, { role: 'assistant', text: aiReply }]);
    } catch (err) {
      console.error("Error handling AI chat message:", err);
      setChatMessages(prev => [...prev, { role: 'assistant', text: err.message || "מצטערים, התקבלה שגיאה בתקשורת. אנא נסה שוב." }]);
      if (!hasGeminiApiKey()) {
        setShowKeySettings(true);
      }
    } finally {
      setIsSendingMessage(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub navigation: דוח וצ'אט AI vs משימות */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-[#FFFFFF] p-1.5 sm:p-2 rounded-2xl border border-[#E8E2D8] shadow-xs">
        <button
          type="button"
          onClick={() => setActiveSubTab('advisor')}
          aria-pressed={activeSubTab === 'advisor'}
          className={`py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm transition border cursor-pointer flex items-center justify-center gap-2 ${
            activeSubTab === 'advisor'
              ? 'bg-[#E8F5E9] text-[#2E7D32] border-[#C8E6C9] shadow-xs'
              : 'text-stone-600 border-transparent hover:bg-[#FAF7F2]'
          }`}
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>דוח וצ'אט יועץ AI</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('tasks')}
          aria-pressed={activeSubTab === 'tasks'}
          className={`py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm transition border cursor-pointer flex items-center justify-center gap-2 ${
            activeSubTab === 'tasks'
              ? 'bg-[#E8F5E9] text-[#2E7D32] border-[#C8E6C9] shadow-xs'
              : 'text-stone-600 border-transparent hover:bg-[#FAF7F2]'
          }`}
        >
          <ListTodo className="w-4 h-4 shrink-0" />
          <span>רשימת משימות</span>
          {pendingTasksCount > 0 && (
            <span className="bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold px-1.5 py-0.5 rounded-full">
              {pendingTasksCount}
            </span>
          )}
        </button>
      </div>

      {activeSubTab === 'tasks' ? (
        <FinancialTaskList
          tasks={currentTasks}
          onUpdateTasks={handleUpdateTasks}
          users={users}
          selectedMonth={selectedMonth}
          roomStats={roomStats}
          budgetTotals={budgetTotals}
          accounts={accounts}
          isPrivacyMode={isPrivacyMode}
        />
      ) : (
        <>
          {/* Main AI Advisor Panel */}
          <div className="bg-[#FFFFFF] border border-[#E8E2D8] p-4 sm:p-6 rounded-2xl shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E8E2D8] pb-4">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg sm:text-xl font-bold text-stone-900 flex items-center gap-2">
                  <span>יועץ פיננסי</span>
                  <span className="text-[10px] sm:text-xs font-semibold px-2 sm:px-2.5 py-0.5 rounded-full bg-[#E8F5E9] text-[#2E7D32] border border-[#C8E6C9]">
                    {activeModelLabel}
                  </span>
                </h2>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setAnonymizeForAI(prev => !prev)}
                  aria-pressed={anonymizeForAI}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 cursor-pointer ${
                    anonymizeForAI
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300 shadow-xs'
                      : 'bg-[#FAF7F2] hover:bg-stone-100 text-stone-600 border-[#DDD6CA]'
                  }`}
                  title="מחליף שמות משתמשים וחשבונות בתוויות אנונימיות לפני השליחה ל-Gemini"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{anonymizeForAI ? 'אנונימיות פעילה' : 'מצב אנונימי ל-AI'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowKeySettings(prev => !prev)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 cursor-pointer ${
                    keyConfigured
                      ? 'bg-[#FAF7F2] hover:bg-stone-100 text-stone-700 border-[#DDD6CA]'
                      : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{keyConfigured ? 'מפתח API מוגדר' : 'הגדרת מפתח API'}</span>
                </button>

                <button
                  type="button"
                  onClick={generateFullAudit}
                  disabled={isGeneratingAudit}
                  className="bg-[#E8F5E9] hover:bg-[#C8E6C9] text-[#2E7D32] border border-[#A5D6A7] font-bold px-4 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs shadow-xs transition disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  {isGeneratingAudit ? (
                    <>
                      <div className="w-4 h-4 border-2 border-[#2E7D32] border-t-transparent rounded-full animate-spin"></div>
                      <span>מכין דוח ייעוץ מקיף...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>הפק דוח ייעוץ פיננסי מלא</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {showKeySettings && (
              <form
                onSubmit={handleSaveApiKey}
                className="bg-[#FAF7F2] border border-[#DDD6CA] rounded-2xl p-4 space-y-3.5"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="text-xs sm:text-sm font-bold text-stone-900 flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 text-[#2E7D32]" />
                    <span>הגדרת מפתח Gemini API אישי (נשמר במכשיר בלבד)</span>
                  </div>
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-3 py-1.5 rounded-xl text-[11px] font-bold transition"
                  >
                    <span>פתח את Google AI Studio ↗</span>
                  </a>
                </div>

                {/* Step-by-step Hebrew guide for finding/creating the API key */}
                <div className="bg-white border border-[#E8E2D8] rounded-xl p-3 sm:p-3.5 space-y-2 text-[11px] sm:text-xs text-stone-700 leading-relaxed">
                  <div className="font-bold text-stone-900">איך מוצאים או יוצרים מפתח API? (פחות מדקה):</div>
                  <ol className="list-decimal list-inside space-y-1.5 pr-0.5">
                    <li>
                      היכנס לקישור{' '}
                      <a
                        href="https://aistudio.google.com/apikey"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-bold text-blue-700 underline"
                      >
                        aistudio.google.com/apikey
                      </a>{' '}
                      והתחבר עם חשבון ה-Google שלך <span className="text-stone-500">(המפתח מונפק ב-Google AI Studio, לא באפליקציית הצ׳אט הרגילה של Gemini)</span>.
                    </li>
                    <li>
                      לחץ על <strong>Create API key</strong> (צור מפתח API), ובחר כל פרויקט קיים בחשבון שלך או צור פרויקט חדש בכל שם שתבחר <span className="text-stone-500">(הפרויקט ב-AI Studio משמש רק להנפקת המפתח האישי שלך ואינו צריך להיות מקושר לאפליקציה הזו)</span>.
                    </li>
                    <li>
                      אם כבר יצרת מפתח בעבר, תמצא אותו באותו עמוד תחת <strong>API Keys</strong> (מקובץ לפי פרויקט).
                    </li>
                    <li>
                      לחץ <strong>Copy</strong> להעתקת המפתח, הדבק אותו בשדה למטה ולחץ <strong>שמור מפתח</strong>.
                    </li>
                  </ol>
                  <div className="bg-blue-50/70 border border-blue-200/80 rounded-lg px-2.5 py-2 text-[11px] text-blue-900">
                    <strong>מודל פעיל — Gemini 4 Neon:</strong> המערכת פונה תחילה למודל העדכני <code>gemini-4-neon</code> (זמין ב-Paid Tier או עם קרדיטים של Google AI Pro/Ultra ב-AI Studio). אם המפתח שלך במסלול החינמי, המערכת תעבור אוטומטית למודל החינמי <strong>Gemini Helium / Hydrogen</strong>.
                  </div>
                </div>

                <p className="text-[11px] text-stone-500 leading-relaxed">
                  אבטחה: המפתח נשמר מקומית בדפדפן שלך בלבד (<code>localStorage</code>) ואינו נשמר בקוד או ב-Firebase.
                </p>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    dir="ltr"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="הדבק כאן את מפתח ה-Gemini API"
                    aria-label="מפתח Gemini API"
                    className="flex-1 bg-white border border-[#DDD6CA] rounded-xl px-3 py-2 text-xs text-stone-900 outline-none focus:border-[#4A90E2]"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="bg-[#2E7D32] hover:bg-[#1B5E20] text-white font-bold px-4 py-2 rounded-xl text-xs transition cursor-pointer flex items-center gap-1.5"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>שמור מפתח</span>
                    </button>
                    {keyConfigured && (
                      <button
                        type="button"
                        onClick={handleClearApiKey}
                        className="bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-bold px-3 py-2 rounded-xl text-xs transition cursor-pointer flex items-center gap-1"
                        title="מחק מפתח שמור"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>נקה</span>
                      </button>
                    )}
                  </div>
                </div>
                {keySavedNotice && (
                  <p className="text-xs font-bold text-emerald-700">המפתח נשמר בהצלחה במכשיר.</p>
                )}
              </form>
            )}

            {auditError && (
              <div role="alert" className="bg-red-50 border border-red-200 text-red-800 p-3.5 rounded-2xl text-xs font-bold flex items-center justify-between gap-3">
                <span>{auditError}</span>
                <button
                  type="button"
                  onClick={generateFullAudit}
                  className="bg-white border border-red-300 text-red-700 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-red-100 transition shrink-0 cursor-pointer"
                >
                  נסה שוב
                </button>
              </div>
            )}

            {aiAuditReport && (
              <div className="bg-[#FAF7F2] p-4 sm:p-6 rounded-2xl border border-[#E8E2D8] space-y-4">
                <h3 className="text-sm sm:text-base font-bold text-stone-900 border-b border-[#E8E2D8] pb-2">דוח אבחון וייעוץ פיננסי</h3>
                <FormattedText text={aiAuditReport} />

                {/* 1-Click Action Items -> FinancialTaskList */}
                {extractedActions.length > 0 && (
                  <div className="pt-3 border-t border-[#E8E2D8] space-y-2">
                    <div className="text-xs font-black text-[#2E7D32] flex items-center gap-1.5">
                      <ListTodo className="w-3.5 h-3.5" />
                      <span>הפוך המלצות למשימות לביצוע בקליק אחד:</span>
                    </div>
                    <div className="space-y-1.5">
                      {extractedActions.map((actionText, idx) => {
                        const isAdded = Boolean(addedActionIndices[idx]);
                        return (
                          <div
                            key={idx}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white border border-[#E8E2D8] rounded-xl px-3 py-2 text-xs"
                          >
                            <span className={`text-stone-700 leading-snug ${isPrivacyMode ? 'privacy-blur' : ''}`}>
                              {actionText}
                            </span>
                            <button
                              type="button"
                              disabled={isAdded}
                              onClick={() => handleAddRecommendationAsTask(actionText, idx)}
                              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition shrink-0 flex items-center justify-center gap-1 cursor-pointer ${
                                isAdded
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 cursor-default'
                                  : 'bg-[#E8F5E9] hover:bg-[#C8E6C9] text-[#2E7D32] border-[#A5D6A7]'
                              }`}
                            >
                              {isAdded ? <Check className="w-3 h-3" /> : <PlusCircle className="w-3 h-3" />}
                              <span>{isAdded ? 'נוסף למשימות' : 'הוסף למשימות'}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Interactive Chat */}
          <div className="bg-[#FFFFFF] border border-[#E8E2D8] p-4 sm:p-6 rounded-2xl shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-bold text-stone-900">צ'אט ייעוץ פיננסי</h3>
              <div className="flex items-center gap-1.5">
                {chatMessages.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={handleCopyChat}
                      className="text-[11px] font-bold text-stone-600 hover:text-stone-900 bg-[#FAF7F2] hover:bg-stone-100 border border-[#DDD6CA] px-2.5 py-1 rounded-lg transition cursor-pointer flex items-center gap-1"
                      title="העתק את היסטוריית השיחה"
                    >
                      {copiedChat ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedChat ? 'הועתק' : 'העתק'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleClearChat}
                      className="text-[11px] font-bold text-stone-500 hover:text-[#C62828] bg-[#FAF7F2] hover:bg-[#FFEBEE] border border-[#DDD6CA] px-2.5 py-1 rounded-lg transition cursor-pointer flex items-center gap-1"
                      title="נקה שיחה"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>נקה</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <div
              ref={chatContainerRef}
              className="bg-[#FAF7F2] border border-[#E8E2D8] rounded-2xl p-3 sm:p-4 max-h-96 overflow-y-auto space-y-3 sm:space-y-4"
            >
              {chatMessages.map((msg, i) => (
                <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-2xl p-3 sm:p-4 rounded-2xl text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-[#E8F5E9] text-[#2E7D32] border border-[#C8E6C9] font-bold'
                        : 'bg-[#FFFFFF] text-stone-900 border border-[#E8E2D8] shadow-xs'
                    }`}
                  >
                    {msg.role === 'assistant' ? (
                      <FormattedText text={msg.text} />
                    ) : (
                      <span className={isPrivacyMode ? 'privacy-blur' : ''}>{msg.text}</span>
                    )}
                  </div>
                </div>
              ))}
              {isSendingMessage && (
                <div className="flex justify-start">
                  <div className="bg-[#FFFFFF] p-3 rounded-2xl border border-[#E8E2D8] text-xs text-stone-500 flex items-center gap-2">
                    <div className="w-3 h-3 border-2 border-[#2E7D32] border-t-transparent rounded-full animate-spin"></div>
                    <span>היועץ מעבד תשובה...</span>
                  </div>
                </div>
              )}
            </div>

            {/* Quick-start Hebrew Prompt Chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={isSendingMessage}
                  onClick={() => handleSendMessage(q)}
                  className="text-[11px] font-bold bg-[#FAF7F2] hover:bg-[#E8F5E9] text-stone-700 hover:text-[#2E7D32] border border-[#DDD6CA] hover:border-[#C8E6C9] px-2.5 py-1.5 rounded-xl transition cursor-pointer disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                placeholder="שאל כל שאלה פיננסית..."
                value={userInput}
                onChange={(e) => setUserInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isSendingMessage) {
                    handleSendMessage();
                  }
                }}
                className="flex-1 min-w-0 bg-[#FAF7F2] border border-[#DDD6CA] text-stone-900 text-xs sm:text-sm rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 outline-none focus:border-[#4A90E2]"
              />
              <button
                type="button"
                onClick={() => handleSendMessage()}
                disabled={isSendingMessage || !userInput.trim()}
                className="bg-[#E8F5E9] hover:bg-[#C8E6C9] text-[#2E7D32] border border-[#A5D6A7] font-bold px-4 sm:px-5 py-2.5 sm:py-3 rounded-xl text-xs transition disabled:opacity-50 cursor-pointer shrink-0 flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>שלח</span>
              </button>
            </div>

            {/* Privacy & Legal Disclaimer Footer */}
            <p className="text-[10px] text-stone-400 leading-relaxed pt-1 border-t border-[#E8E2D8]">
              שימו לב: בעת שימוש ביועץ ה-AI סיכום הנתונים נשלח לשרתי Google Gemini לעיבוד התשובה (ניתן להפעיל "מצב אנונימי ל-AI" להסתרת שמות). התובנות מיועדות למעקב והשכלה פיננסית בלבד ואינן מהוות ייעוץ השקעות, מס או ייעוץ פנסיוני מוסמך.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
