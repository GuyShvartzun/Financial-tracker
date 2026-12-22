import React, { useState } from 'react';
import { fmtCurrency, CURRENCY_LIST, normalizeCurrencyCode, SUPPORTED_CURRENCIES } from '../../utils/formatters';
import { convertCurrency, DEFAULT_EXCHANGE_RATES } from '../../utils/calculations';
import { BUDGET_FREQUENCIES, getMonthlyNormalizedAmount } from '../../hooks/useFinancialStats';
import { usePrivacy } from '../../context/PrivacyContext';
import { useToast } from '../../context/ToastContext';

const BUDGET_CATEGORIES = [
  { key: 'incomes', label: 'הכנסה' },
  { key: 'fixedExpenses', label: 'הוצאה קבועה' },
  { key: 'variableExpenses', label: 'הוצאה משתנה' },
  { key: 'savings', label: 'חיסכון' }
];

const CATEGORY_TOTAL_COLORS = {
  incomes: 'text-[#2E7D32]',
  fixedExpenses: 'text-[#C62828]',
  variableExpenses: 'text-[#E65100]',
  savings: 'text-[#1976D2]'
};

export default function BudgetItemEditor({
  title,
  categoryKey,
  items = [],
  color,
  onChange,
  onMoveCategory,
  onMoveItemToPosition,
  isPrivacyMode: propPrivacy,
  roomCurrency = 'ILS',
  rates = DEFAULT_EXCHANGE_RATES
}) {
  const { isPrivacyMode: contextPrivacy } = usePrivacy();
  const isPrivacyMode = propPrivacy ?? contextPrivacy;
  const { showToast } = useToast();
  const [draggedItemId, setDraggedItemId] = useState(null);
  const [dragOverItemId, setDragOverItemId] = useState(null);
  const [isDragOverCard, setIsDragOverCard] = useState(false);
  const [dragArmedId, setDragArmedId] = useState(null);

  const normalizedRoomCurrency = normalizeCurrencyCode(roomCurrency);

  const handleAmount = (id, val) => {
    if (val === '') {
      onChange(items.map(i => i.id === id ? { ...i, amount: '' } : i));
      return;
    }
    const parsed = parseFloat(val);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    onChange(items.map(i => i.id === id ? { ...i, amount: val } : i));
  };

  const handleName = (id, name) => {
    onChange(items.map(i => i.id === id ? { ...i, name } : i));
  };

  const handleCurrency = (id, newCurrency) => {
    onChange(items.map(i => i.id === id ? { ...i, currency: normalizeCurrencyCode(newCurrency) } : i));
  };

  const handleFrequency = (id, frequency) => {
    onChange(items.map(i => i.id === id ? { ...i, frequency } : i));
  };

  const handleAdd = () => {
    const newId = `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    onChange([...items, { id: newId, name: 'סעיף חדש', amount: 0, currency: normalizedRoomCurrency, frequency: 'monthly' }]);
  };

  const handleDelete = (id) => {
    const previousItems = [...items];
    const deleted = previousItems.find(i => i.id === id);
    onChange(previousItems.filter(i => i.id !== id));
    if (deleted) {
      showToast(`הסעיף "${deleted.name || 'ללא שם'}" נמחק`, 'info', 5500, {
        actionLabel: 'בטל',
        onAction: () => onChange(previousItems)
      });
    }
  };

  const handleReorder = (index, direction) => {
    const newIndex = direction === 'up' ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= items.length) return;
    const updated = [...items];
    const temp = updated[index];
    updated[index] = updated[newIndex];
    updated[newIndex] = temp;
    onChange(updated);
  };

  // Drag & Drop Handlers
  const handleDragStart = (e, id) => {
    e.dataTransfer.setData('text/plain', JSON.stringify({ itemId: id, sourceCategory: categoryKey }));
    e.dataTransfer.effectAllowed = 'move';
    setDraggedItemId(id);
  };

  const handleDragEnd = () => {
    setDraggedItemId(null);
    setDragOverItemId(null);
    setIsDragOverCard(false);
    setDragArmedId(null);
  };

  const handleCardDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!isDragOverCard) setIsDragOverCard(true);
  };

  const handleCardDrop = (e) => {
    e.preventDefault();
    setIsDragOverCard(false);
    setDragOverItemId(null);
    try {
      const rawData = e.dataTransfer.getData('text/plain');
      if (!rawData) return;
      const data = JSON.parse(rawData);
      if (data?.itemId && onMoveItemToPosition) {
        onMoveItemToPosition(data.sourceCategory, data.itemId, categoryKey, items.length);
      }
    } catch (err) {
      console.error('Error handling budget drop on card:', err);
    }
  };

  const handleItemDrop = (e, targetIndex) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOverCard(false);
    setDragOverItemId(null);
    try {
      const rawData = e.dataTransfer.getData('text/plain');
      if (!rawData) return;
      const data = JSON.parse(rawData);
      if (data?.itemId && onMoveItemToPosition) {
        onMoveItemToPosition(data.sourceCategory, data.itemId, categoryKey, targetIndex);
      }
    } catch (err) {
      console.error('Error handling budget item drop:', err);
    }
  };

  const categoryTotal = items.reduce((s, i) => {
    const monthlyAmt = getMonthlyNormalizedAmount(i);
    return s + convertCurrency(monthlyAmt, i.currency || 'ILS', normalizedRoomCurrency, rates);
  }, 0);

  const totalColorClass = CATEGORY_TOTAL_COLORS[categoryKey] || 'text-[#2E7D32]';

  return (
    <div
      onDragOver={handleCardDragOver}
      onDragLeave={() => setIsDragOverCard(false)}
      onDrop={handleCardDrop}
      className={`bg-[#FFFFFF] border ${color} ${
        isDragOverCard ? 'ring-2 ring-[#4A90E2] bg-blue-50/20' : ''
      } p-4 sm:p-5 rounded-2xl shadow-xs space-y-3 flex flex-col justify-between`}
    >
      <div className="space-y-3">
        <div className="flex justify-between items-center border-b border-[#E8E2D8] pb-2">
          <h4 className="text-sm font-bold text-stone-900">{title}</h4>
          <span className={`text-xs font-bold ${totalColorClass}`}>
            סה"כ חודשי: <span className="privacy-blur">{fmtCurrency(categoryTotal, normalizedRoomCurrency, isPrivacyMode)}</span>
          </span>
        </div>

        <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
          {items.length === 0 && (
            <div className="text-center py-6 text-stone-400 text-xs font-semibold">
              אין סעיפים בקטגוריה זו. לחץ על "הוסף סעיף" או גרור לכאן סעיף מקטגוריה אחרת.
            </div>
          )}

          {items.map((item, index) => {
            const isDragging = draggedItemId === item.id;
            const isDragOver = dragOverItemId === item.id;
            const itemCurrency = normalizeCurrencyCode(item.currency);
            const itemFrequency = item.frequency || 'monthly';
            const isDifferentCurrency = itemCurrency !== normalizedRoomCurrency;
            const isNonMonthly = itemFrequency !== 'monthly';
            const monthlyEquivalentInRoomCur = convertCurrency(
              getMonthlyNormalizedAmount(item),
              item.currency || 'ILS',
              normalizedRoomCurrency,
              rates
            );

            return (
              <div
                key={item.id}
                draggable={dragArmedId === item.id}
                onDragStart={(e) => handleDragStart(e, item.id)}
                onDragEnd={handleDragEnd}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDragOverItemId(item.id);
                }}
                onDragLeave={() => setDragOverItemId(null)}
                onDrop={(e) => handleItemDrop(e, index)}
                className={`flex flex-col gap-2 p-2.5 sm:p-2 rounded-xl border transition ${
                  isDragging ? 'opacity-40 border-dashed border-stone-400' :
                  isDragOver ? 'border-[#4A90E2] bg-blue-50/40' :
                  'bg-[#FAF7F2] border-[#E8E2D8] hover:border-[#DDD6CA]'
                }`}
              >
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                  {/* Drag grip + Reorder buttons */}
                  <div className="flex items-center gap-1 shrink-0 order-3 sm:order-1">
                    <span
                      onMouseDown={() => setDragArmedId(item.id)}
                      onMouseUp={() => setDragArmedId(null)}
                      className="cursor-grab active:cursor-grabbing text-stone-400 hover:text-stone-700 select-none text-sm px-0.5 py-1"
                      title="גרור לשינוי מיקום או קטגוריה"
                    >
                      ⋮⋮
                    </span>
                    <div className="flex sm:flex-col gap-1 sm:gap-0.5">
                      <button
                        type="button"
                        onClick={() => handleReorder(index, 'up')}
                        disabled={index === 0}
                        className="w-7 h-7 sm:w-5 sm:h-4 bg-white border border-[#DDD6CA] hover:bg-stone-100 disabled:opacity-20 disabled:cursor-not-allowed rounded-lg sm:rounded flex items-center justify-center text-[10px] sm:text-[8px] font-bold text-stone-700 cursor-pointer"
                        title="הזז למעלה"
                        aria-label="הזז למעלה"
                      >
                        ▲
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReorder(index, 'down')}
                        disabled={index === items.length - 1}
                        className="w-7 h-7 sm:w-5 sm:h-4 bg-white border border-[#DDD6CA] hover:bg-stone-100 disabled:opacity-20 disabled:cursor-not-allowed rounded-lg sm:rounded flex items-center justify-center text-[10px] sm:text-[8px] font-bold text-stone-700 cursor-pointer"
                        title="הזז למטה"
                        aria-label="הזז למטה"
                      >
                        ▼
                      </button>
                    </div>
                  </div>

                  {/* Name input (takes full Row 1 alongside delete on mobile) */}
                  <input
                    type="text"
                    value={item.name}
                    onChange={(e) => handleName(item.id, e.target.value)}
                    placeholder="שם הסעיף"
                    className="order-1 sm:order-2 flex-1 min-w-[calc(100%-3rem)] sm:min-w-[85px] bg-white border border-[#DDD6CA] text-xs font-semibold rounded-lg px-2.5 py-2 sm:py-1.5 text-stone-900 outline-none focus:border-[#4A90E2] privacy-blur"
                  />

                  {/* Delete button */}
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="order-2 sm:order-7 w-8 h-8 sm:w-7 sm:h-7 text-xs text-[#C62828] font-bold hover:bg-[#FFEBEE] rounded-lg border border-transparent hover:border-[#FFCDD2] flex items-center justify-center cursor-pointer transition shrink-0"
                    title="מחק סעיף"
                    aria-label="מחק סעיף"
                  >
                    ✕
                  </button>

                  {/* Category Dropdown Selector */}
                  <select
                    value={categoryKey}
                    onChange={(e) => onMoveCategory && onMoveCategory(categoryKey, item.id, e.target.value)}
                    className="order-4 sm:order-3 flex-1 sm:flex-initial bg-white border border-[#DDD6CA] text-[11px] sm:text-xs font-bold text-stone-600 rounded-lg px-1.5 py-2 sm:py-1.5 outline-none focus:border-[#4A90E2] cursor-pointer privacy-blur"
                    title="העבר לקטגוריה אחרת"
                  >
                    {BUDGET_CATEGORIES.map(cat => (
                      <option key={cat.key} value={cat.key}>
                        {cat.label}
                      </option>
                    ))}
                  </select>

                  {/* Frequency Dropdown Selector */}
                  <select
                    value={itemFrequency}
                    onChange={(e) => handleFrequency(item.id, e.target.value)}
                    className="order-5 sm:order-4 bg-white border border-[#DDD6CA] text-[10px] sm:text-[11px] font-bold text-stone-600 rounded-lg px-1 py-2 sm:py-1.5 outline-none focus:border-[#4A90E2] cursor-pointer shrink-0"
                    title="תדירות תשלום (מנורמל אוטומטית לחודשי)"
                    aria-label="תדירות סעיף"
                  >
                    {BUDGET_FREQUENCIES.map(freq => (
                      <option key={freq.id} value={freq.id}>
                        {freq.label}
                      </option>
                    ))}
                  </select>

                  {/* Currency Dropdown Selector */}
                  <select
                    value={itemCurrency}
                    onChange={(e) => handleCurrency(item.id, e.target.value)}
                    className="order-6 sm:order-5 bg-white border border-[#DDD6CA] text-[11px] sm:text-xs font-bold text-stone-700 rounded-lg px-1 py-2 sm:py-1.5 outline-none focus:border-[#4A90E2] cursor-pointer shrink-0"
                    title="בחר מטבע"
                  >
                    {CURRENCY_LIST.map(cur => (
                      <option key={cur.code} value={cur.code}>
                        {cur.symbol}
                      </option>
                    ))}
                  </select>

                  {/* Amount input */}
                  <input
                    type={isPrivacyMode ? "password" : "number"}
                    min="0"
                    step="any"
                    value={isPrivacyMode ? '••••••' : (item.amount ?? '')}
                    readOnly={isPrivacyMode}
                    onChange={(e) => !isPrivacyMode && handleAmount(item.id, e.target.value)}
                    placeholder={isPrivacyMode ? '••••' : '0'}
                    className={`order-7 sm:order-6 w-20 bg-white border border-[#DDD6CA] text-xs font-bold ${totalColorClass} rounded-lg px-2 py-2 sm:py-1.5 outline-none focus:border-[#4A90E2] privacy-blur text-left`}
                  />
                </div>

                {/* Normalized monthly / currency conversion hint row */}
                {(isDifferentCurrency || isNonMonthly) && (
                  <div className="flex items-center justify-end px-2 text-[10px] text-stone-500 font-medium gap-1">
                    <span>
                      {isNonMonthly ? 'שווה ערך חודשי' : `שווה ערך ב-${SUPPORTED_CURRENCIES[normalizedRoomCurrency]?.symbol || '₪'}`}:
                    </span>
                    <span className="font-bold text-stone-700 privacy-blur">
                      ≈ {fmtCurrency(monthlyEquivalentInRoomCur, normalizedRoomCurrency, isPrivacyMode)} / חודש
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        onClick={handleAdd}
        className="w-full mt-3 py-2.5 sm:py-2 bg-[#FAF7F2] hover:bg-[#F2ECE1] text-xs text-stone-700 font-bold rounded-lg border border-dashed border-[#DDD6CA] transition cursor-pointer flex items-center justify-center gap-1"
      >
        <span>+</span>
        <span>הוסף סעיף</span>
      </button>
    </div>
  );
}
