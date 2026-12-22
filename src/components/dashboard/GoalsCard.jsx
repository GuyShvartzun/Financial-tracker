import React, { useState, useMemo } from 'react';
import {
  Target,
  Plus,
  Pencil,
  Trash2,
  CheckCircle2,
  Calendar,
  Sparkles,
  TrendingUp,
  X
} from 'lucide-react';
import { fmtCurrency, normalizeCurrencyCode, SUPPORTED_CURRENCIES } from '../../utils/formatters';
import { usePrivacy } from '../../context/PrivacyContext';
import { useToast } from '../../context/ToastContext';

const HEBREW_MONTHS = [
  'ינואר',
  'פברואר',
  'מרץ',
  'אפריל',
  'מאי',
  'יוני',
  'יולי',
  'אוגוסט',
  'ספטמבר',
  'אוקטובר',
  'נובמבר',
  'דצמבר'
];

export const GOAL_SOURCE_OPTIONS = [
  { id: 'netWorth', label: 'הון נקי כולל', shortLabel: 'הון נקי' },
  { id: 'liquid', label: 'נכסים נזילים (קצר + בינוני)', shortLabel: 'נזיל' },
  { id: 'short', label: 'נכסים לטווח קצר (עו״ש/מזומן)', shortLabel: 'טווח קצר' },
  { id: 'nonLiquid', label: 'נכסים לא-נזילים (פנסיה/ארוך)', shortLabel: 'לא-נזיל' },
  { id: 'custom', label: 'סכום שנצבר ידנית', shortLabel: 'ידני' }
];

export const GOAL_ICONS = ['🎯', '🏠', '💎', '🛡️', '✈️', '🚗', '🎓', '🌴'];

export const GOAL_PRESETS = [
  { title: 'הון עצמי לדירה', icon: '🏠', targetAmount: 500000, source: 'liquid' },
  { title: 'המיליון הראשון', icon: '💎', targetAmount: 1000000, source: 'netWorth' },
  { title: 'קרן חירום מלאה', icon: '🛡️', targetAmount: 60000, source: 'short' },
  { title: 'חופשה משפחתית', icon: '✈️', targetAmount: 25000, source: 'short' }
];

/**
 * Computes progress, remaining amount, and estimated completion date for a financial goal
 * based on live portfolio metrics and actual monthly growth rates.
 */
export function computeGoalProgress(goal, metrics = {}, growthRates = {}, nowDate = new Date()) {
  const source = goal?.source || 'netWorth';
  let currentAmount = 0;

  if (source === 'custom') {
    currentAmount = Math.max(0, Number(goal?.customCurrent) || 0);
  } else if (source === 'liquid') {
    currentAmount = Number(metrics.liquid) || 0;
  } else if (source === 'short') {
    currentAmount = Number(metrics.short) || 0;
  } else if (source === 'nonLiquid') {
    currentAmount = Number(metrics.nonLiquid) || 0;
  } else {
    currentAmount = Number(metrics.netWorth) || 0;
  }

  const targetAmount = Math.max(0, Number(goal?.targetAmount) || 0);
  const remainingAmount = Math.max(0, targetAmount - currentAmount);
  const progressPct = targetAmount > 0
    ? Math.min(100, Math.max(0, (currentAmount / targetAmount) * 100))
    : 0;
  const isAchieved = targetAmount > 0 && currentAmount >= targetAmount;

  const monthlyPace = (source === 'liquid' || source === 'short')
    ? Number(growthRates.avgMonthlyLiquidGrowth) || 0
    : Number(growthRates.avgMonthlyTotalGrowth) || 0;

  let estimatedMonths = null;
  let estimatedDateLabel = 'נדרש קצב צמיחה חיובי להערכה';
  let estimatedDurationLabel = '';

  if (isAchieved) {
    estimatedMonths = 0;
    estimatedDateLabel = 'היעד הושג!';
    estimatedDurationLabel = 'הושלם';
  } else if (monthlyPace > 0 && remainingAmount > 0) {
    estimatedMonths = Math.ceil(remainingAmount / monthlyPace);
    if (estimatedMonths > 600) {
      estimatedDateLabel = 'מעל 50 שנה בקצב הנוכחי';
      estimatedDurationLabel = '50+ שנים';
    } else {
      const targetDate = new Date(nowDate.getFullYear(), nowDate.getMonth() + estimatedMonths, 1);
      estimatedDateLabel = `${HEBREW_MONTHS[targetDate.getMonth()]} ${targetDate.getFullYear()}`;
      const years = Math.floor(estimatedMonths / 12);
      const months = estimatedMonths % 12;
      if (years > 0 && months > 0) {
        estimatedDurationLabel = `בעוד ${years} שנים ו-${months} חודשים`;
      } else if (years > 0) {
        estimatedDurationLabel = years === 1 ? 'בעוד שנה' : `בעוד ${years} שנים`;
      } else {
        estimatedDurationLabel = estimatedMonths === 1 ? 'בעוד חודש' : `בעוד ${estimatedMonths} חודשים`;
      }
    }
  }

  return {
    currentAmount,
    targetAmount,
    remainingAmount,
    progressPct,
    isAchieved,
    monthlyPace,
    estimatedMonths,
    estimatedDateLabel,
    estimatedDurationLabel
  };
}

const EMPTY_FORM = {
  title: '',
  icon: '🎯',
  targetAmount: '',
  source: 'liquid',
  customCurrent: '',
  targetDate: ''
};

export default function GoalsCard({
  goals = [],
  onUpdateGoals,
  metrics = {},
  growthRates = {},
  isPrivacyMode: propPrivacy,
  currency = 'ILS'
}) {
  const { isPrivacyMode: contextPrivacy } = usePrivacy();
  const isPrivacyMode = propPrivacy ?? contextPrivacy;
  const { showToast } = useToast();

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');

  const currencySymbol = SUPPORTED_CURRENCIES[normalizeCurrencyCode(currency)]?.symbol || '₪';

  const enrichedGoals = useMemo(() => {
    return (goals || []).map((g) => ({
      goal: g,
      progress: computeGoalProgress(g, metrics, growthRates)
    }));
  }, [goals, metrics, growthRates]);

  const achievedCount = useMemo(
    () => enrichedGoals.filter((item) => item.progress.isAchieved).length,
    [enrichedGoals]
  );

  const openAddForm = (preset = null) => {
    setEditingId(null);
    setFormError('');
    if (preset) {
      setForm({
        title: preset.title,
        icon: preset.icon || '🎯',
        targetAmount: String(preset.targetAmount || ''),
        source: preset.source || 'liquid',
        customCurrent: '',
        targetDate: ''
      });
    } else {
      setForm(EMPTY_FORM);
    }
    setIsFormOpen(true);
  };

  const openEditForm = (goal) => {
    setEditingId(goal.id);
    setFormError('');
    setForm({
      title: goal.title || '',
      icon: goal.icon || '🎯',
      targetAmount: goal.targetAmount != null ? String(goal.targetAmount) : '',
      source: goal.source || 'netWorth',
      customCurrent: goal.customCurrent != null ? String(goal.customCurrent) : '',
      targetDate: goal.targetDate || ''
    });
    setIsFormOpen(true);
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError('');
  };

  const handleSave = (e) => {
    e.preventDefault();
    const title = form.title.trim();
    const targetAmount = parseFloat(form.targetAmount);
    const customCurrent = form.source === 'custom' ? Math.max(0, parseFloat(form.customCurrent) || 0) : 0;

    if (!title) {
      setFormError('נא להזין שם ליעד.');
      return;
    }
    if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
      setFormError('נא להזין סכום יעד גדול מאפס.');
      return;
    }

    if (typeof onUpdateGoals !== 'function') return;

    if (editingId) {
      const updated = (goals || []).map((g) =>
        g.id === editingId
          ? {
              ...g,
              title,
              icon: form.icon || '🎯',
              targetAmount,
              source: form.source,
              customCurrent,
              targetDate: form.targetDate || ''
            }
          : g
      );
      onUpdateGoals(updated);
      showToast('היעד עודכן בהצלחה', 'success', 2500);
    } else {
      const newGoal = {
        id: `goal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title,
        icon: form.icon || '🎯',
        targetAmount,
        source: form.source,
        customCurrent,
        targetDate: form.targetDate || '',
        createdAt: new Date().toISOString()
      };
      onUpdateGoals([...(goals || []), newGoal]);
      showToast('יעד פיננסי נוסף בהצלחה', 'success', 2500);
    }

    closeForm();
  };

  const handleDelete = (goalId) => {
    if (typeof onUpdateGoals !== 'function') return;
    const previousGoals = [...(goals || [])];
    const target = previousGoals.find((g) => g.id === goalId);
    const nextGoals = previousGoals.filter((g) => g.id !== goalId);
    onUpdateGoals(nextGoals);
    showToast(
      target?.title ? `היעד "${target.title}" נמחק` : 'היעד נמחק',
      'info',
      6000,
      {
        actionLabel: 'בטל',
        onAction: () => onUpdateGoals(previousGoals)
      }
    );
  };

  const getSourceLabel = (sourceId) =>
    GOAL_SOURCE_OPTIONS.find((opt) => opt.id === sourceId)?.shortLabel || 'הון נקי';

  return (
    <section
      aria-label="יעדים פיננסיים ואבני דרך"
      className="bg-[#FFFFFF] border border-[#E8E2D8] p-4 sm:p-6 rounded-2xl shadow-xs space-y-4 max-w-full overflow-hidden min-w-0"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#E8F5E9] border border-[#C8E6C9] text-[#2E7D32] flex items-center justify-center shrink-0">
            <Target className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-black text-stone-900">
                יעדים פיננסיים ואבני דרך
              </h3>
              {enrichedGoals.length > 0 && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#E8F5E9] text-[#2E7D32] border border-[#C8E6C9]">
                  {achievedCount}/{enrichedGoals.length} הושגו
                </span>
              )}
            </div>
            <p className="text-xs text-stone-500">
              מעקב התקדמות חי מול התיק עם חישוב אוטומטי של צפי ההגעה ליעד
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => (isFormOpen && !editingId ? closeForm() : openAddForm())}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#2E7D32] hover:bg-[#1B5E20] text-white shadow-xs transition cursor-pointer shrink-0"
        >
          {isFormOpen && !editingId ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          <span>{isFormOpen && !editingId ? 'סגור טופס' : 'יעד חדש'}</span>
        </button>
      </div>

      {/* Add / Edit Inline Form */}
      {isFormOpen && (
        <form
          onSubmit={handleSave}
          className="bg-[#FAF7F2] border border-[#E8E2D8] rounded-2xl p-4 space-y-3.5 animate-fade-in"
        >
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs sm:text-sm font-black text-stone-900">
              {editingId ? 'עריכת יעד פיננסי' : 'הגדרת יעד פיננסי חדש'}
            </h4>
            <button
              type="button"
              onClick={closeForm}
              className="text-stone-400 hover:text-stone-700 p-1 rounded-lg cursor-pointer"
              aria-label="סגור טופס יעד"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Icon Picker */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-stone-500 ml-1">סמל:</span>
            {GOAL_ICONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, icon: emoji }))}
                aria-pressed={form.icon === emoji}
                className={`w-8 h-8 rounded-lg text-base flex items-center justify-center border transition cursor-pointer ${
                  form.icon === emoji
                    ? 'bg-[#E8F5E9] border-[#2E7D32] shadow-xs scale-105'
                    : 'bg-white border-[#DDD6CA] hover:bg-[#F2ECE1]'
                }`}
              >
                {emoji}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label htmlFor="goal-title-input" className="block text-[11px] font-bold text-stone-600 mb-1">
                שם היעד
              </label>
              <input
                id="goal-title-input"
                type="text"
                value={form.title}
                onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="למשל: הון עצמי לדירה"
                className="w-full min-w-0 bg-white border border-[#DDD6CA] rounded-xl px-3 py-2 text-xs font-bold text-stone-900 outline-none focus:border-[#2E7D32]"
              />
            </div>

            <div className="min-w-0">
              <label htmlFor="goal-target-input" className="block text-[11px] font-bold text-stone-600 mb-1">
                סכום יעד ({currencySymbol})
              </label>
              <input
                id="goal-target-input"
                type="number"
                min="1"
                step="any"
                value={form.targetAmount}
                onChange={(e) => setForm((prev) => ({ ...prev, targetAmount: e.target.value }))}
                placeholder="500000"
                className="w-full min-w-0 bg-white border border-[#DDD6CA] rounded-xl px-3 py-2 text-xs font-bold text-stone-900 outline-none focus:border-[#2E7D32]"
              />
            </div>

            <div className="min-w-0">
              <label htmlFor="goal-source-select" className="block text-[11px] font-bold text-stone-600 mb-1">
                קישור למדד בתיק
              </label>
              <select
                id="goal-source-select"
                value={form.source}
                onChange={(e) => setForm((prev) => ({ ...prev, source: e.target.value }))}
                className="w-full min-w-0 bg-white border border-[#DDD6CA] rounded-xl px-3 py-2 text-xs font-bold text-stone-900 outline-none focus:border-[#2E7D32] cursor-pointer"
              >
                {GOAL_SOURCE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {form.source === 'custom' ? (
              <div className="min-w-0">
                <label htmlFor="goal-custom-current-input" className="block text-[11px] font-bold text-stone-600 mb-1">
                  סכום שנצבר עד כה ({currencySymbol})
                </label>
                <input
                  id="goal-custom-current-input"
                  type="number"
                  min="0"
                  step="any"
                  value={form.customCurrent}
                  onChange={(e) => setForm((prev) => ({ ...prev, customCurrent: e.target.value }))}
                  placeholder="0"
                  className="w-full min-w-0 bg-white border border-[#DDD6CA] rounded-xl px-3 py-2 text-xs font-bold text-stone-900 outline-none focus:border-[#2E7D32]"
                />
              </div>
            ) : (
              <div className="min-w-0">
                <label htmlFor="goal-date-input" className="block text-[11px] font-bold text-stone-600 mb-1">
                  תאריך יעד רצוי (אופציונלי)
                </label>
                <input
                  id="goal-date-input"
                  type="month"
                  value={form.targetDate}
                  onChange={(e) => setForm((prev) => ({ ...prev, targetDate: e.target.value }))}
                  className="w-full min-w-0 bg-white border border-[#DDD6CA] rounded-xl px-3 py-2 text-xs font-bold text-stone-900 outline-none focus:border-[#2E7D32]"
                />
              </div>
            )}
          </div>

          {formError && (
            <p role="alert" className="text-xs font-bold text-[#C62828]">
              {formError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={closeForm}
              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white hover:bg-[#F2ECE1] text-stone-700 border border-[#DDD6CA] transition cursor-pointer"
            >
              ביטול
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-xs font-bold bg-[#2E7D32] hover:bg-[#1B5E20] text-white shadow-xs transition cursor-pointer"
            >
              {editingId ? 'שמור שינויים' : 'שמור יעד'}
            </button>
          </div>
        </form>
      )}

      {/* Empty State with Quick Presets */}
      {enrichedGoals.length === 0 ? (
        <div className="bg-[#FAF7F2] border border-dashed border-[#DDD6CA] rounded-2xl p-4 sm:p-5 text-center space-y-3">
          <div className="flex items-center justify-center gap-1.5 text-stone-700 text-xs sm:text-sm font-bold">
            <Sparkles className="w-4 h-4 text-[#2E7D32]" />
            <span>עדיין לא הוגדרו יעדים פיננסיים</span>
          </div>
          <p className="text-[11px] sm:text-xs text-stone-500 max-w-md mx-auto">
            בחרו תבנית מהירה או הוסיפו יעד מותאם אישית — המערכת תעקוב אחרי ההתקדמות ותחשב את מועד ההגעה המשוער לפי קצב הצמיחה שלכם.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {GOAL_PRESETS.map((preset) => (
              <button
                key={preset.title}
                type="button"
                onClick={() => openAddForm(preset)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-white hover:bg-[#E8F5E9] text-stone-700 hover:text-[#2E7D32] border border-[#DDD6CA] hover:border-[#A5D6A7] shadow-xs transition cursor-pointer"
              >
                <span>{preset.icon}</span>
                <span>{preset.title}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        /* Goals Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {enrichedGoals.map(({ goal, progress }) => {
            const pctRounded = Math.round(progress.progressPct);
            return (
              <div
                key={goal.id}
                className={`rounded-2xl p-4 border transition-all space-y-3 min-w-0 ${
                  progress.isAchieved
                    ? 'bg-[#E8F5E9]/60 border-[#A5D6A7]'
                    : 'bg-[#FAF7F2] border-[#E8E2D8]'
                }`}
              >
                {/* Top row: Icon, title, source pill, actions */}
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-xl shrink-0 select-none" aria-hidden="true">
                      {goal.icon || '🎯'}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h4 className="text-sm font-black text-stone-900 truncate">
                          {goal.title}
                        </h4>
                        {progress.isAchieved && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-black px-1.5 py-0.5 rounded-full bg-[#2E7D32] text-white shrink-0">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>הושג</span>
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-bold text-stone-500">
                        מקושר ל: {getSourceLabel(goal.source)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditForm(goal)}
                      aria-label={`ערוך יעד ${goal.title}`}
                      title="ערוך יעד"
                      className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-white transition cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(goal.id)}
                      aria-label={`מחק יעד ${goal.title}`}
                      title="מחק יעד"
                      className="p-1.5 rounded-lg text-stone-400 hover:text-[#C62828] hover:bg-[#FFEBEE] transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Amounts & Percentage */}
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-black text-stone-900 privacy-blur">
                      {fmtCurrency(progress.currentAmount, currency, isPrivacyMode)}
                    </span>
                    <span className="text-stone-400 mx-1">/</span>
                    <span className="font-bold text-stone-600 privacy-blur">
                      {fmtCurrency(progress.targetAmount, currency, isPrivacyMode)}
                    </span>
                  </div>
                  <span
                    className={`font-black text-xs shrink-0 privacy-blur ${
                      progress.isAchieved ? 'text-[#2E7D32]' : 'text-stone-800'
                    }`}
                  >
                    {isPrivacyMode ? '••%' : `${pctRounded}%`}
                  </span>
                </div>

                {/* Progress Bar */}
                <div
                  role="progressbar"
                  aria-valuenow={pctRounded}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`התקדמות ליעד ${goal.title}`}
                  className="w-full h-2.5 rounded-full bg-[#E8E2D8] overflow-hidden"
                >
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      progress.isAchieved ? 'bg-[#2E7D32]' : 'bg-[#2E7D32]'
                    }`}
                    style={{ width: `${isPrivacyMode ? 0 : progress.progressPct}%` }}
                  />
                </div>

                {/* Footer: Remaining & ETA */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-0.5">
                  {progress.isAchieved ? (
                    <span className="inline-flex items-center gap-1 font-bold text-[#2E7D32]">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{progress.estimatedDateLabel}</span>
                    </span>
                  ) : (
                    <>
                      <span className="text-stone-600 font-medium">
                        נותרו:{' '}
                        <strong className="text-stone-800 privacy-blur">
                          {fmtCurrency(progress.remainingAmount, currency, isPrivacyMode)}
                        </strong>
                      </span>

                      <span className="inline-flex items-center gap-1 text-stone-600 font-bold">
                        {progress.estimatedMonths !== null ? (
                          <>
                            <Calendar className="w-3.5 h-3.5 text-[#2E7D32] shrink-0" />
                            <span>
                              צפי:{' '}
                              <span className="text-[#2E7D32] privacy-blur">
                                {isPrivacyMode ? '••••' : progress.estimatedDateLabel}
                              </span>
                            </span>
                          </>
                        ) : (
                          <>
                            <TrendingUp className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                            <span className="text-stone-500">{progress.estimatedDateLabel}</span>
                          </>
                        )}
                      </span>
                    </>
                  )}
                </div>

                {!progress.isAchieved && progress.estimatedDurationLabel && !isPrivacyMode && (
                  <div className="text-[10px] text-stone-500 flex items-center justify-between border-t border-[#E8E2D8]/80 pt-1.5">
                    <span>{progress.estimatedDurationLabel}</span>
                    <span>
                      קצב חודשי ממוצע: {fmtCurrency(progress.monthlyPace, currency, false)}/חודש
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
