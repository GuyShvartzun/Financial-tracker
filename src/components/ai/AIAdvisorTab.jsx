import React, { useState, useRef, useEffect } from 'react';
import { Sparkles, Send, ListTodo, KeyRound, Check, Trash2 } from 'lucide-react';
import {
  callGeminiAPI,
  getGeminiApiKey,
  saveGeminiApiKey,
  hasGeminiApiKey,
  getActiveGeminiModelLabel
} from '../../utils/gemini';
import { FormattedText } from '../../utils/textParser';
import { getAccountTotalsForMonth, DEFAULT_EXCHANGE_RATES } from '../../utils/calculations';
import { fmtCurrency } from '../../utils/formatters';
import { usePrivacy } from '../../context/PrivacyContext';
import FinancialTaskList from '../tasks/FinancialTaskList';
import { DEFAULT_TASKS } from '../../constants/initialData';

export default function AIAdvisorTab({ 
  roomStats, 
  budgetTotals, 
  accounts, 
  selectedMonth, 
  users, 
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
  const [showKeySettings, setShowKeySettings] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState(() => getGeminiApiKey());
  const [keyConfigured, setKeyConfigured] = useState(() => hasGeminiApiKey());
  const [keySavedNotice, setKeySavedNotice] = useState(false);

  const [chatMessages, setChatMessages] = useState([
    { role: 'assistant', text: 'שלום! אני היועץ הפיננסי שלכם ב-AI. אני מקושר בזמן אמת לנתוני התיק והתקציב שלכם. איך אוכל לעזור היום?' }
  ]);
  const [userInput, setUserInput] = useState('');
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const chatContainerRef = useRef(null);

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

  const fmt = (val) => fmtCurrency(val, roomCurrency);

  const generateFullAudit = async () => {
    setIsGeneratingAudit(true);
    setAuditError('');
    try {
      const personalBreakdownStr = (users || []).map(m => {
        const memberUid = m.uid || m.id;
        const accs = (accounts || []).filter(a => a.ownerId === memberUid);
        const totals = getAccountTotalsForMonth(accs, selectedMonth, rates, roomCurrency);

        const accDetails = accs.map(acc => {
          const bal = acc.balances?.[selectedMonth] ?? 0;
          const accCur = acc.currency || 'ILS';
          const catName = acc.category === 'short' ? 'נזיל מיידי / טווח קצר'
            : acc.category === 'medium' ? 'נזיל מושקע / טווח בינוני'
            : acc.category === 'long' ? 'לא נזיל / טווח ארוך (פנסיוני)'
            : 'התחייבות';
          return `    - ${acc.name} [${catName}]: ${fmtCurrency(bal, accCur)}`;
        }).join('\n');

        return `* פרופיל ${m.displayName || m.name}:
  סך הון נטו: ${fmt(totals.netWorth)} | נזיל (קצר + בינוני): ${fmt(totals.liquid)} | לא נזיל: ${fmt(totals.nonLiquid)} | התחייבויות: ${fmt(totals.liabilities)}
  פירוט חשבונות ונכסים קיימים:
${accDetails || '    (אין חשבונות מוגדרים)'}`;
      }).join('\n\n');

      const systemInstruction = `אתה מנוע ניתוח פיננסי בכיר (Executive Financial Intelligence). תפקידך להפיק דוח תמציתי, אנליטי ומדויק ברמת Executive Financial Dashboard Summary עבור משק הבית.

כללי ניסוח ומקצועיות מחייבים (Strict Rules):
1. ללא פנייה אישית או מבנה מכתב: אסור בתכלית האיסור לפתוח ב"שלום", "לכבוד", "בברכה", "שלום רב", "אני שמח להציג" וכדומה. פתח מיד בכותרת הראשונה של הדוח!
2. ללא פסקאות סיכום מתקתקות: אסור להוסיף פסקאות סיכום, איחולי הצלחה או מילות פרידה בסוף. הסעיף האחרון בדוח חייב להיות שורת הצעדים האופרטיביים בלבד!
3. סגנון ישיר, אנליטי וחד: ללא "טקסט ממלא" או קלישאות. כל משפט מעניק ערך ותובנה כמותית או מבנית.
4. הדגשות: חובה להשתמש ב-**בולד** על מספרים, יחסים, אחוזים ומדדי מפתח קריטיים כדי להבטיח סריקה מהירה ומיידית.
5. הבחנה פיננסית קריטית לגבי "הון נזיל": הון נזיל אינו שווה ערך למזומן בלתי מושקע, עו"ש או "כסף ששוכב סתם" (Cash Drag)! הון נזיל במערכת כולל גם תיקי השקעות ממוסים, קרנות כספיות, קופות גמל להשקעה וכדומה. חל איסור מוחלט להניח שכל ההון הנזיל אינו מושקע!
6. סריקה פרטנית של החשבונות: עליך לסרוק כל חשבון וחשבון של כל משתמש מתוך הפירוט, לאבחן מתוך שמות החשבונות והקטגוריות איפה הכסף נמצא בפועל (כמה יושב כנזילות מידית/עו"ש/פקדונות, וכמה מושקע בשוק ההון/מכשירים נזילים מניבים), ולהתייחס לכך ישירות באבחון הקצאת הנכסים ובצעדים האופרטיביים.
7. אורך מאוזן וממוקד: שמור על היקף של כ-400-500 מילים.`;

      const prompt = `
נתוני התיק והתקציב של משק הבית (חודש עבודה: ${selectedMonth}, מטבע תצוגה: ${roomCurrency}):

מאקרו והון משותף:
- סך הון נטו: ${fmt(roomStats.netWorth)}
- הון נזיל (טווח קצר + בינוני): ${fmt(roomStats.liquid)} (${roomStats.netWorth > 0 ? ((roomStats.liquid / roomStats.netWorth) * 100).toFixed(1) : 0}% מההון)
- הון פנסיוני / לא נזיל: ${fmt(roomStats.nonLiquid)} (${roomStats.netWorth > 0 ? ((roomStats.nonLiquid / roomStats.netWorth) * 100).toFixed(1) : 0}% מההון)
- סך התחייבויות: ${fmt(roomStats.liabilities)}
- חודשי כיסוי קרן חירום: ${roomStats.emergencyMonths.toFixed(1)} חודשים

תזרים ותקציב חודשי:
- הכנסה חודשית נטו: ${fmt(budgetTotals.totalIncome)}
- הוצאות קבועות: ${fmt(budgetTotals.totalFixed)} (${budgetTotals.fixedPct.toFixed(1)}% מההכנסה)
- הוצאות משתנות: ${fmt(budgetTotals.totalVar)} (${budgetTotals.varPct.toFixed(1)}% מההכנסה)
- שיעור חיסכון והשקעה חודשי: ${fmt(budgetTotals.totalSavings)} (${budgetTotals.savingsPct.toFixed(1)}% מההכנסה)

פירוט מלא של פרופילים וכל החשבונות:
${personalBreakdownStr}

עליך לבנות את הדוח במבנה Markdown קבוע, הכולל כותרות משנה (##) ובולטים (*) בלבד, לפי 4 הסעיפים הבאים:

## סקירת מצב ותובנות מאקרו
סיכום תמציתי של יחס נזילות, קצב צמיחה והלימות קרן החירום. אין לחזור סתמית על המספרים הגולמיים, אלא להסביר בחדות מה הם מעידים על החוסן הפיננסי של הבית. הדגש ב-**בולד** כל יחס ומדד מפתח.

## ניתוח תזרים ויעילות חודשית
אבחון מעמיק של יחסי התקציב (הכנסה מול הוצאות קבועות/משתנות מול שיעור חיסכון נקי). הצבע על "צווארי בקבוק", סעיפים כבדים והזדמנויות ברורות להתייעלות והגדלת שיעור החיסכון.

## אופטימיזציית נכסים ופערים
סריקה פרטנית של כל חשבונות ונכסי הפרופילים. אבחן במדויק היכן מושקע ההון הנזיל (הפרדה ברורה בין עו"ש/פקדונות שקליים לבין תיקי השקעות, קרנות כספיות וקופות גמל להשקעה). ציין פערים בחלוקת ההון, פיזור בין טווח קצר/בינוני/ארוך, והזדמנויות לאופטימיזציית מיסוי ותשואה.

## צעדים אופרטיביים מומלצים
הצג בדיוק 3-4 צעדים קצרים, ברורים ומעשיים (Action Items) שניתן ליישם מיד, המבוססים על סריקת החשבונות הפרטנית (למשל: ניתוב כספי עו"ש עודפים לאפיקים מניבים, ניצול הטבות מס, או התאמת מסלולים). נסח כל צעד כבולט (*) עם הדגשת **בולד** על הפעולה והסכומים/יעדים.

(תזכורת קריטית: התחל ישר בכותרת הראשונה. ללא פתיח, ללא משפטי נימוס, וללא פסקת סיום).
`;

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

  const handleSendMessage = async () => {
    const textToSend = userInput;
    if (isSendingMessage || !textToSend.trim()) return;

    setChatMessages(prev => [...prev, { role: 'user', text: textToSend }]);
    setUserInput('');
    setIsSendingMessage(true);

    try {
      const prompt = `
נתונים משותפים של התיק (מטבע: ${roomCurrency}):
- הון משותף: ${fmt(roomStats.netWorth)}
- נזיל משותף: ${fmt(roomStats.liquid)}
- תקציב הכנסה: ${fmt(budgetTotals.totalIncome)} | תקציב הוצאות: ${fmt(budgetTotals.totalFixed + budgetTotals.totalVar)}

שאלה של המשתמש: "${textToSend}"

ענה בעברית בצורה ממוקדת, מקצועית וישימה.
      `;

      const aiReply = await callGeminiAPI(prompt, "אתה יועץ פיננסי בכיר בישראל. ענה בעברית בצורה ישירה, אנליטית ומעשית, ללא פתיחים או גינונים מיותרים, עם הדגשות בולד על נתונים ומספרים קריטיים.");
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
                className="bg-[#FAF7F2] border border-[#DDD6CA] rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-stone-800">הגדרת מפתח Gemini API אישי (נשמר בדפדפן בלבד)</div>
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-bold text-blue-700 hover:underline"
                  >
                    קבל מפתח חינמי ב-Google AI Studio ↗
                  </a>
                </div>
                <p className="text-[11px] text-stone-500 leading-relaxed">
                  המפתח נשמר מקומית ב-<code>localStorage</code> במכשיר שלך בלבד ולא נשמר בקוד או בענן.
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    dir="ltr"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="AIza..."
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
              <div className="bg-[#FAF7F2] p-4 sm:p-6 rounded-2xl border border-[#E8E2D8] space-y-3">
                <h3 className="text-sm sm:text-base font-bold text-stone-900 border-b border-[#E8E2D8] pb-2">דוח אבחון וייעוץ פיננסי</h3>
                <FormattedText text={aiAuditReport} />
              </div>
            )}
          </div>

          {/* Interactive Chat */}
          <div className="bg-[#FFFFFF] border border-[#E8E2D8] p-4 sm:p-6 rounded-2xl shadow-xs space-y-4">
            <h3 className="text-sm sm:text-base font-bold text-stone-900">צ'אט ייעוץ פיננסי</h3>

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
          </div>
        </>
      )}
    </div>
  );
}
