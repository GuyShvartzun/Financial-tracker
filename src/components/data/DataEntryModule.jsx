import React, { useState, useEffect } from 'react';
import { Wallet, PlusCircle } from 'lucide-react';
import { fmtILS, fmtCurrency, SUPPORTED_CURRENCIES, CURRENCY_LIST, normalizeCurrencyCode } from '../../utils/formatters';
import { getNextMonth, DEFAULT_EXCHANGE_RATES, convertCurrency } from '../../utils/calculations';
import { usePrivacy } from '../../context/PrivacyContext';
import { useToast } from '../../context/ToastContext';

export default function DataEntryModule({
  selectedMonth,
  setSelectedMonth,
  monthsList,
  onAddNewMonth,
  onDeleteMonth,
  activeRoomAccounts,
  accounts,
  users = [],
  activeUserId = '',
  isSingleMember = false,
  handleAccountNameChange,
  handleAccountCurrencyChange,
  handleAccountCategoryChange,
  handleReorderAccount,
  handleMoveAccountToPosition,
  handleBalanceChange,
  handleRemoveAccountFromMonth,
  handleDeleteAccountCompletely,
  handleAddAccount,
  setAccounts,
  syncAccountToCloud,
  handleToggleFlagAccount,
  isPrivacyMode: propPrivacy,
  roomCurrency = 'ILS',
  rates = DEFAULT_EXCHANGE_RATES
}) {
  const { isPrivacyMode: contextPrivacy } = usePrivacy();
  const isPrivacyMode = propPrivacy ?? contextPrivacy;
  const { showToast } = useToast();
  const [newMonthInput, setNewMonthInput] = useState('');
  const [newMonthError, setNewMonthError] = useState('');
  const [flagAllOnNewMonth, setFlagAllOnNewMonth] = useState(true);
  const [showAddMonthModal, setShowAddMonthModal] = useState(false);
  const [showDeleteMonthConfirm, setShowDeleteMonthConfirm] = useState(false);
  const [filterOnlyFlagged, setFilterOnlyFlagged] = useState(false);
  const [accountToDelete, setAccountToDelete] = useState(null);
  const [dragArmedAccId, setDragArmedAccId] = useState(null);

  const safeAccounts = activeRoomAccounts || accounts || [];

  // Close open modals on Escape
  useEffect(() => {
    if (!showAddMonthModal && !showDeleteMonthConfirm && !accountToDelete) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowAddMonthModal(false);
        setShowDeleteMonthConfirm(false);
        setAccountToDelete(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAddMonthModal, showDeleteMonthConfirm, accountToDelete]);

  // Toggle account flag for a specific month (side-effect-free state update)
  const toggleFlag = (accId, month) => {
    if (handleToggleFlagAccount) {
      handleToggleFlagAccount(accId, month);
      return;
    }
    const target = safeAccounts.find(a => a.id === accId);
    if (!target || !setAccounts) return;
    const currentFlagged = target.flaggedMonths || {};
    const updatedFlagged = { ...currentFlagged };
    if (updatedFlagged[month]) {
      delete updatedFlagged[month];
    } else {
      updatedFlagged[month] = true;
    }
    const updatedAcc = { ...target, flaggedMonths: updatedFlagged };
    setAccounts(prev => prev.map(a => (a.id === accId ? updatedAcc : a)));
    if (syncAccountToCloud) syncAccountToCloud(updatedAcc);
  };

  // Resilient currency change handler (side-effect-free state update)
  const onCurrencyChange = (accId, newCurrency) => {
    const normalized = normalizeCurrencyCode(newCurrency);
    if (handleAccountCurrencyChange) {
      handleAccountCurrencyChange(accId, normalized);
      return;
    }
    const target = safeAccounts.find(a => a.id === accId);
    if (!target || !setAccounts) return;
    const updated = { ...target, currency: normalized };
    setAccounts(prev => prev.map(a => (a.id === accId ? updated : a)));
    if (syncAccountToCloud) syncAccountToCloud(updated);
  };

  // Side-effect-free owner change handler
  const onOwnerChange = (accId, newOwnerId) => {
    const target = safeAccounts.find(a => a.id === accId);
    if (!target || !setAccounts) return;
    const updated = { ...target, ownerId: newOwnerId };
    setAccounts(prev => prev.map(a => (a.id === accId ? updated : a)));
    if (syncAccountToCloud) syncAccountToCloud(updated);
  };

  // Multi-user Data Entry selector state
  const isMultiUser = !isSingleMember && users.length > 1;
  const preferredUserUid = (activeUserId && users.some(u => (u.uid || u.id) === activeUserId))
    ? activeUserId
    : (users[0]?.uid || users[0]?.id || '');
  const [selectedUserId, setSelectedUserId] = useState(preferredUserUid);

  useEffect(() => {
    const preferred = (activeUserId && users.some(u => (u.uid || u.id) === activeUserId))
      ? activeUserId
      : (users[0]?.uid || users[0]?.id || '');
    if (preferred && (!selectedUserId || !users.some(u => (u.uid || u.id) === selectedUserId))) {
      setSelectedUserId(preferred);
    }
  }, [activeUserId, users, selectedUserId]);

  const currentSelectedUser = users.find(u => (u.uid || u.id) === selectedUserId) || users[0];
  const currentUserId = currentSelectedUser?.uid || currentSelectedUser?.id || selectedUserId;

  const displayedAccounts = isMultiUser
    ? safeAccounts.filter(a => a.ownerId === currentUserId)
    : safeAccounts;

  // Flagged accounts count & Monthly Close progress for selected month
  const flaggedAccountsInMonth = displayedAccounts.filter(a => Boolean(a.flaggedMonths?.[selectedMonth]));
  const flaggedCount = flaggedAccountsInMonth.length;
  const totalDisplayedCount = displayedAccounts.length;
  const completedCloseCount = Math.max(0, totalDisplayedCount - flaggedCount);
  const closeProgressPct = totalDisplayedCount > 0 ? Math.round((completedCloseCount / totalDisplayedCount) * 100) : 100;

  // Previous month for MoM delta comparison
  const selectedMonthIdx = (monthsList || []).indexOf(selectedMonth);
  const prevMonth = selectedMonthIdx > 0 ? monthsList[selectedMonthIdx - 1] : null;

  // Reset filter if no flagged accounts remain
  useEffect(() => {
    if (filterOnlyFlagged && flaggedCount === 0) {
      setFilterOnlyFlagged(false);
    }
  }, [filterOnlyFlagged, flaggedCount]);

  // Drag & Drop State
  const [draggedAccId, setDraggedAccId] = useState(null);
  const [dragOverGroupId, setDragOverGroupId] = useState(null);
  const [dragOverAccId, setDragOverAccId] = useState(null);

  const latestMonth = monthsList[monthsList.length - 1];

  const submitNewMonth = () => {
    const val = newMonthInput.trim();
    if (!val) return;
    const match = val.match(/^(\d{2})\/(\d{4})$/);
    if (!match) {
      setNewMonthError('נא להזין חודש בתבנית MM/YYYY (לדוגמה: 09/2026)');
      return;
    }
    const mm = Number(match[1]);
    if (mm < 1 || mm > 12) {
      setNewMonthError('מספר החודש חייב להיות בין 01 ל-12');
      return;
    }
    setNewMonthError('');
    onAddNewMonth(val, { flagAll: flagAllOnNewMonth });
    setNewMonthInput('');
    setShowAddMonthModal(false);
  };

  const removeAccountFromMonthWithUndo = (acc) => {
    if (!acc) return;
    const prevSnapshot = {
      ...acc,
      balances: { ...(acc.balances || {}) },
      ...(acc.flaggedMonths ? { flaggedMonths: { ...acc.flaggedMonths } } : {})
    };
    handleRemoveAccountFromMonth(acc.id, selectedMonth);
    showToast(`החשבון "${acc.name}" הוסר מחודש ${selectedMonth}`, 'info', 6000, {
      actionLabel: 'בטל',
      onAction: () => {
        if (typeof setAccounts === 'function') {
          setAccounts(prev => prev.map(a => (a.id === prevSnapshot.id ? prevSnapshot : a)));
        }
        if (typeof syncAccountToCloud === 'function') {
          syncAccountToCloud(prevSnapshot);
        }
      }
    });
  };

  const deleteAccountCompletelyWithUndo = (acc) => {
    if (!acc) return;
    const prevSnapshot = {
      ...acc,
      balances: { ...(acc.balances || {}) },
      ...(acc.flaggedMonths ? { flaggedMonths: { ...acc.flaggedMonths } } : {})
    };
    handleDeleteAccountCompletely(acc.id);
    showToast(`החשבון "${acc.name}" נמחק`, 'info', 6000, {
      actionLabel: 'בטל',
      onAction: () => {
        if (typeof setAccounts === 'function') {
          setAccounts(prev => (prev.some(a => a.id === prevSnapshot.id) ? prev : [...prev, prevSnapshot]));
        }
        if (typeof syncAccountToCloud === 'function') {
          syncAccountToCloud(prevSnapshot);
        }
      }
    });
  };

  const accountGroups = [
    { key: 'short', title: 'נכסים לטווח קצר', shortTitle: 'נכסים לטווח קצר', color: 'border-[#FFE0B2]' },
    { key: 'medium', title: 'נכסים לטווח בינוני', shortTitle: 'נכסים לטווח בינוני', color: 'border-[#BBDEFB]' },
    { key: 'long', title: 'נכסים לטווח ארוך', shortTitle: 'נכסים לטווח ארוך', color: 'border-[#E1BEE7]' },
    { key: 'liability', title: 'התחייבויות', shortTitle: 'התחייבויות', color: 'border-[#FFCDD2]' },
  ];

  // Drag & Drop Handlers
  const handleDragStart = (e, accId) => {
    if (filterOnlyFlagged) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData('text/plain', accId);
    e.dataTransfer.effectAllowed = 'move';
    setDraggedAccId(accId);
  };

  const handleDragEnd = () => {
    setDraggedAccId(null);
    setDragOverGroupId(null);
    setDragOverAccId(null);
    setDragArmedAccId(null);
  };

  const handleGroupDragOver = (e, groupKey) => {
    if (filterOnlyFlagged) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverGroupId !== groupKey) {
      setDragOverGroupId(groupKey);
    }
  };

  const handleGroupDrop = (e, targetGroupKey, targetAccsCount) => {
    if (filterOnlyFlagged) return;
    e.preventDefault();
    const accId = e.dataTransfer.getData('text/plain') || draggedAccId;
    if (!accId) return;

    if (handleMoveAccountToPosition) {
      handleMoveAccountToPosition(accId, targetGroupKey, targetAccsCount, currentUserId);
    } else if (handleAccountCategoryChange) {
      handleAccountCategoryChange(accId, targetGroupKey);
    }

    handleDragEnd();
  };

  const handleAccountDrop = (e, targetGroupKey, targetIndex, targetAccId) => {
    if (filterOnlyFlagged) return;
    e.preventDefault();
    e.stopPropagation();
    const accId = e.dataTransfer.getData('text/plain') || draggedAccId;
    if (!accId || accId === targetAccId) {
      handleDragEnd();
      return;
    }

    if (handleMoveAccountToPosition) {
      handleMoveAccountToPosition(accId, targetGroupKey, targetIndex, currentUserId);
    }

    handleDragEnd();
  };

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="bg-[#FFFFFF] border border-[#E8E2D8] p-4 sm:p-6 rounded-2xl shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E8E2D8] pb-4">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-stone-900">הזנת נתונים חודשית וניהול חשבונות</h2>
            <p className="text-xs text-stone-500 mt-1">
              יש להזין יתרת חשבונות נכון לתאריך החתך בניכוי הכנסות והוצאות של תחילת חודש עוקב אשר נכנסו בתקופה הנוכחית.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {monthsList.length > 1 && (
              <button
                type="button"
                onClick={() => setShowDeleteMonthConfirm(true)}
                className="bg-[#FFEBEE] hover:bg-[#FFCDD2] text-[#C62828] border border-[#EF9A9A] font-bold px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs shadow-xs transition cursor-pointer"
              >
                מחק חודש ({selectedMonth})
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setNewMonthInput(getNextMonth(latestMonth));
                setNewMonthError('');
                setShowAddMonthModal(true);
              }}
              className="bg-[#E8F5E9] hover:bg-[#C8E6C9] text-[#2E7D32] border border-[#A5D6A7] font-bold px-4 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs shadow-xs transition cursor-pointer"
            >
              + פתח חודש חדש במערכת
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-[#FAF7F2] p-3 sm:p-3.5 rounded-xl border border-[#E8E2D8]">
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <span className="text-xs text-stone-700 font-bold whitespace-nowrap">חודש נבחר לעריכה:</span>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              data-privacy-exempt="true"
              className="flex-1 sm:flex-none bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 text-xs font-bold rounded-lg px-3 py-2 outline-none focus:border-[#4A90E2] cursor-pointer"
            >
              {monthsList.map(m => (
                <option key={m} value={m}>
                  {m} {m === latestMonth ? '(חודש אחרון במערכת)' : '(חודש היסטורי)'}
                </option>
              ))}
            </select>
          </div>

          <span className="text-xs text-stone-500 font-bold">
            סה"כ <span className="privacy-blur">{isPrivacyMode ? '••' : monthsList.length}</span> חודשים רשומים במערכת
          </span>
        </div>
      </div>

      {/* User Selector Bar for Multi-Member Rooms */}
      {isMultiUser && (
        <div className="bg-[#FFFFFF] border border-[#E8E2D8] p-4 sm:p-5 rounded-2xl shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E8E2D8] pb-3">
            <div>
              <span className="text-sm font-bold text-stone-900 block">עריכת נתונים לפי משתמש</span>
              <span className="text-xs text-stone-500">
                בחר את המשתמש שעבורו תרצה לערוך ולהזין חשבונות ויתרות בנפרד
              </span>
            </div>
            <div className="text-xs font-bold text-stone-600 bg-[#FAF7F2] px-3 py-1 rounded-xl border border-[#DDD6CA]">
              עורך כעת חשבונות של: <span className="text-[#2E7D32] font-black">{currentSelectedUser?.displayName || currentSelectedUser?.name}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {users.map(u => {
              const uUid = u.uid || u.id;
              const isSelected = currentUserId === uUid;
              const isAuthUser = uUid === activeUserId;
              const userAccountsCount = safeAccounts.filter(a => a.ownerId === uUid).length;

              return (
                <button
                  key={uUid}
                  type="button"
                  onClick={() => setSelectedUserId(uUid)}
                  className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition border cursor-pointer flex items-center gap-2 ${
                    isSelected
                      ? 'bg-[#E8F5E9] text-[#2E7D32] border-[#81C784] shadow-xs ring-2 ring-[#2E7D32]/20'
                      : 'bg-[#FAF7F2] text-stone-700 hover:bg-[#F2ECE1] border-[#DDD6CA]'
                  }`}
                >
                  <span className="text-base leading-none">👤</span>
                  <span>{u.displayName || u.name}</span>
                  {isAuthUser && (
                    <span className="text-[10px] bg-white text-stone-600 border border-stone-300 px-1.5 py-0.5 rounded-md font-normal">
                      אני
                    </span>
                  )}
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                    isSelected 
                      ? 'bg-[#2E7D32] text-white' 
                      : 'bg-[#E8E2D8] dark:bg-[#252A38] text-stone-700 dark:text-stone-300'
                  }`}>
                    <span className="privacy-blur">{isPrivacyMode ? '••' : userAccountsCount}</span> חשבונות
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Flagged Accounts Notification Banner, Monthly Close Progress & Filter */}
      {flaggedCount > 0 && (
        <div className="bg-amber-50/90 border border-amber-300 p-3.5 sm:p-4 rounded-2xl shadow-xs space-y-3 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-xl shrink-0">🚩</span>
              <div>
                <span className="font-black text-amber-950 block text-xs sm:text-sm">
                  ישנם {flaggedCount} חשבונות המסומנים כדורשים עדכון יתרה לחודש {selectedMonth} ({completedCloseCount}/{totalDisplayedCount} הושלמו)
                </span>
                <span className="text-amber-800 text-[11px]">
                  חשבונות אלו סומנו כדורשים אימות יתרה. עדכן יתרה או לחץ "אשר ללא שינוי" להסרת הדגלון.
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setFilterOnlyFlagged(prev => !prev)}
                className={`px-3 py-1.5 rounded-xl font-bold transition text-xs cursor-pointer border ${
                  filterOnlyFlagged
                    ? 'bg-amber-600 text-white border-amber-700 shadow-xs'
                    : 'bg-white hover:bg-amber-100/60 text-amber-900 border-amber-300'
                }`}
              >
                {filterOnlyFlagged ? 'הצג את כל החשבונות' : `סנן רק חשבונות עם דגל (${flaggedCount})`}
              </button>
            </div>
          </div>
          {totalDisplayedCount > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-bold text-amber-900">
                <span>התקדמות סגירת חודש</span>
                <span>{closeProgressPct}%</span>
              </div>
              <div className="w-full h-2 bg-amber-200/70 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#2E7D32] rounded-full transition-all duration-300"
                  style={{ width: `${closeProgressPct}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Account Categories Groups */}
      {accountGroups.map(group => {
        const isLiabilityGroup = group.key === 'liability';
        const allCategoryAccounts = displayedAccounts
          .filter(a => a.category === group.key)
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

        const groupAccounts = filterOnlyFlagged
          ? allCategoryAccounts.filter(a => Boolean(a.flaggedMonths?.[selectedMonth]))
          : allCategoryAccounts;

        const groupTotal = groupAccounts.reduce((s, a) => {
          const converted = convertCurrency(a.balances?.[selectedMonth] || 0, a.currency || 'ILS', roomCurrency, rates);
          return s + (isLiabilityGroup ? Math.abs(converted) : converted);
        }, 0);
        const groupTotalFlagged = allCategoryAccounts.filter(a => Boolean(a.flaggedMonths?.[selectedMonth])).length;
        const isDragOverThisGroup = dragOverGroupId === group.key;

        return (
          <div 
            key={group.key} 
            onDragOver={(e) => handleGroupDragOver(e, group.key)}
            onDragLeave={() => dragOverGroupId === group.key && setDragOverGroupId(null)}
            onDrop={(e) => handleGroupDrop(e, group.key, groupAccounts.length)}
            className={`bg-[#FFFFFF] border-2 ${
              isDragOverThisGroup ? 'border-emerald-500 bg-emerald-50/20' : group.color
            } p-4 sm:p-6 rounded-2xl shadow-xs space-y-4 transition-colors duration-200`}
          >
            {/* Category Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E8E2D8] pb-3">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold text-stone-900">{group.title}</h3>
                <span className="text-[11px] font-bold bg-[#FAF7F2] border border-[#DDD6CA] text-stone-600 px-2 py-0.5 rounded-full">
                  <span className="privacy-blur">{isPrivacyMode ? '••' : groupAccounts.length}</span> חשבונות
                </span>
                {groupTotalFlagged > 0 && (
                  <span className="text-[11px] font-black bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-full flex items-center gap-1 shadow-xs animate-pulse">
                    <span>🚩</span>
                    <span>{groupTotalFlagged} דורש עדכון</span>
                  </span>
                )}
              </div>
              <span className="text-xs text-stone-500">
                סה"כ לקבוצה:{' '}
                <strong className={`${isLiabilityGroup ? 'text-[#C62828]' : 'text-[#2E7D32]'} font-black privacy-blur`}>
                  {isLiabilityGroup && !isPrivacyMode && groupTotal > 0 ? '-' : ''}
                  {fmtCurrency(groupTotal, roomCurrency, isPrivacyMode)}
                </strong>
              </span>
            </div>

            {/* Empty state or Accounts List */}
            {groupAccounts.length === 0 ? (
              <div 
                className="py-8 px-4 text-center bg-[#FAF7F2] dark:bg-stone-900/40 border border-dashed border-[#DDD6CA] dark:border-stone-800 rounded-2xl text-stone-500 dark:text-stone-400 text-xs space-y-3"
              >
                <div className="w-10 h-10 rounded-2xl bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-400 dark:text-stone-500 mx-auto flex items-center justify-center shadow-xs">
                  <Wallet className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-bold text-stone-800 dark:text-stone-200 text-xs sm:text-sm">
                    {filterOnlyFlagged
                      ? `אין חשבונות המסומנים כדורשים עדכון בקטגוריה זו לחודש ${selectedMonth}.`
                      : isMultiUser
                      ? `אין חשבונות עבור ${currentSelectedUser?.displayName || currentSelectedUser?.name} בקטגוריה זו.`
                      : 'אין עדיין חשבונות בקטגוריה זו.'}
                  </p>
                  {!filterOnlyFlagged && (
                    <p className="text-[11px] text-stone-400 dark:text-stone-500 mt-0.5">
                      לחצו על הכפתור למטה להוספת חשבון חדש, או גררו לכאן חשבון מקבוצה אחרת.
                    </p>
                  )}
                </div>
                {!filterOnlyFlagged && (
                  <button
                    type="button"
                    onClick={() => handleAddAccount(group.key, currentUserId)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#E8F5E9] hover:bg-[#C8E6C9] text-[#2E7D32] dark:bg-emerald-950/50 dark:text-emerald-300 border border-[#A5D6A7] dark:border-emerald-800/50 transition cursor-pointer shadow-xs"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    <span>+ הוסף חשבון לקבוצה זו</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {groupAccounts.map((acc, idx) => {
                  const isBeingDragged = draggedAccId === acc.id;
                  const isDragTarget = dragOverAccId === acc.id;
                  const isFlagged = Boolean(acc.flaggedMonths?.[selectedMonth]);

                  return (
                    <div
                      key={acc.id}
                      draggable={!filterOnlyFlagged && dragArmedAccId === acc.id}
                      onDragStart={(e) => handleDragStart(e, acc.id)}
                      onDragEnd={handleDragEnd}
                      onDragOver={(e) => {
                        if (filterOnlyFlagged) return;
                        e.preventDefault();
                        e.stopPropagation();
                        setDragOverAccId(acc.id);
                      }}
                      onDragLeave={() => dragOverAccId === acc.id && setDragOverAccId(null)}
                      onDrop={(e) => handleAccountDrop(e, group.key, idx, acc.id)}
                      className={`rounded-xl border transition duration-150 ${
                        isBeingDragged 
                          ? 'opacity-40 border-dashed border-stone-400 bg-stone-100' 
                          : isDragTarget 
                          ? 'border-emerald-500 bg-emerald-50/50 shadow-md scale-[1.01]'
                          : isFlagged
                          ? 'bg-amber-50/30 hover:bg-amber-50/50 border-amber-300 ring-1 ring-amber-300/60'
                          : 'bg-[#FAF7F2] hover:bg-[#F9F6F0] border-[#E8E2D8]'
                      } p-3.5 space-y-3 sm:space-y-0`}
                    >
                      {/* Desktop Layout (md+) */}
                      <div className="hidden md:flex items-center gap-3">
                        {/* Drag Handle & Reorder arrows */}
                        <div className="flex items-center gap-1">
                          <span 
                            onMouseDown={() => !filterOnlyFlagged && setDragArmedAccId(acc.id)}
                            onMouseUp={() => setDragArmedAccId(null)}
                            className={`text-stone-400 p-1 select-none text-base ${
                              filterOnlyFlagged
                                ? 'opacity-30 cursor-not-allowed'
                                : 'cursor-grab active:cursor-grabbing hover:text-stone-700'
                            }`}
                            title={filterOnlyFlagged ? 'בטל סינון דגלים כדי לשנות סדר' : 'גרור כדי לסדר מחדש או להעביר לקבוצה אחרת'}
                          >
                            ⋮⋮
                          </span>
                          <div className="flex flex-col gap-0.5">
                            <button
                              type="button"
                              onClick={() => handleReorderAccount && handleReorderAccount(acc.id, 'up', currentUserId)}
                              disabled={filterOnlyFlagged || idx === 0}
                              className="w-5 h-4 bg-white hover:bg-stone-100 disabled:opacity-30 disabled:hover:bg-white text-stone-600 rounded border border-[#DDD6CA] text-[9px] flex items-center justify-center transition cursor-pointer disabled:cursor-not-allowed"
                              title="הזז למעלה"
                            >
                              ▲
                            </button>
                            <button
                              type="button"
                              onClick={() => handleReorderAccount && handleReorderAccount(acc.id, 'down', currentUserId)}
                              disabled={filterOnlyFlagged || idx === groupAccounts.length - 1}
                              className="w-5 h-4 bg-white hover:bg-stone-100 disabled:opacity-30 disabled:hover:bg-white text-stone-600 rounded border border-[#DDD6CA] text-[9px] flex items-center justify-center transition cursor-pointer disabled:cursor-not-allowed"
                              title="הזז למטה"
                            >
                              ▼
                            </button>
                          </div>
                        </div>

                        {/* Order badge */}
                        <span className="text-[10px] font-bold text-stone-400 w-5 text-center">
                          #<span className="privacy-blur">{isPrivacyMode ? '•' : idx + 1}</span>
                        </span>

                        {/* Account Name */}
                        <div className="flex-1 min-w-[150px]">
                          <label className="text-[10px] text-stone-500 font-bold block mb-1">שם החשבון</label>
                          <input
                            type="text"
                            value={acc.name}
                            onChange={(e) => handleAccountNameChange(acc.id, e.target.value)}
                            className="w-full bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 text-sm font-bold rounded-lg px-3 py-1.5 outline-none focus:border-[#4A90E2] privacy-blur"
                          />
                        </div>

                        {/* Category Selector */}
                        <div className="w-44">
                          <label className="text-[10px] text-stone-500 font-bold block mb-1">קטגוריה</label>
                          <select
                            value={acc.category}
                            onChange={(e) => handleAccountCategoryChange && handleAccountCategoryChange(acc.id, e.target.value)}
                            className="w-full bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 text-xs rounded-lg px-2 py-2 outline-none cursor-pointer focus:border-[#4A90E2]"
                          >
                            {accountGroups.map(g => (
                              <option key={g.key} value={g.key}>{g.shortTitle}</option>
                            ))}
                          </select>
                        </div>

                        {/* Owner Selector */}
                        <div className="w-36">
                          <label className="text-[10px] text-stone-500 font-bold block mb-1">שיוך שותף</label>
                          <select
                            value={acc.ownerId || ''}
                            onChange={(e) => onOwnerChange(acc.id, e.target.value)}
                            className={`w-full bg-[#FFFFFF] border text-stone-900 text-xs rounded-lg px-2 py-2 outline-none cursor-pointer ${
                              !users.some(m => (m.uid || m.id) === acc.ownerId) 
                                ? 'border-amber-400 bg-amber-50 text-amber-900 font-bold' 
                                : 'border-[#DDD6CA]'
                            }`}
                          >
                            {!users.some(m => (m.uid || m.id) === acc.ownerId) && (
                              <option value={acc.ownerId || ''} disabled>
                                ⚠️ לא משויך (בחר)
                              </option>
                            )}
                            {users.map(m => (
                              <option key={m.uid || m.id} value={m.uid || m.id}>{m.displayName || m.name}</option>
                            ))}
                          </select>
                        </div>

                        {/* Currency Selector */}
                        <div className="w-24">
                          <label className="text-[10px] text-stone-500 font-bold block mb-1">מטבע</label>
                          <select
                            value={normalizeCurrencyCode(acc.currency)}
                            onChange={(e) => onCurrencyChange(acc.id, e.target.value)}
                            className="w-full bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 text-xs font-bold rounded-lg px-2 py-2 outline-none cursor-pointer focus:border-[#4A90E2]"
                          >
                            {CURRENCY_LIST.map((cur) => (
                              <option key={cur.code} value={cur.code}>
                                {cur.symbol} {cur.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Balance in currency with Flag Button */}
                        <div className="w-44">
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[10px] text-stone-500 font-bold block">
                              סכום ב-{SUPPORTED_CURRENCIES[normalizeCurrencyCode(acc.currency)]?.symbol || '₪'} ({selectedMonth})
                            </label>
                            {isFlagged && (
                              <span className="text-[9px] font-black text-amber-800 bg-amber-100/90 border border-amber-300 px-1.5 py-0.5 rounded-md">
                                דורש עדכון
                              </span>
                            )}
                          </div>
                          <div className="relative flex items-center">
                            <input
                              type={isPrivacyMode ? "password" : "number"}
                              step="any"
                              value={isPrivacyMode ? '••••••' : (acc.balances?.[selectedMonth] ?? '')}
                              readOnly={isPrivacyMode}
                              onChange={(e) => !isPrivacyMode && handleBalanceChange(acc.id, selectedMonth, e.target.value)}
                              placeholder={isPrivacyMode ? '••••' : '0'}
                              className={`w-full bg-[#FFFFFF] border font-black text-sm rounded-lg px-3 py-1.5 pl-8 outline-none focus:border-[#4A90E2] privacy-blur transition ${
                                isFlagged
                                  ? 'border-amber-400 bg-amber-50/70 text-amber-900 ring-1 ring-amber-300'
                                  : isLiabilityGroup
                                  ? 'border-[#DDD6CA] text-[#C62828]'
                                  : 'border-[#DDD6CA] text-[#2E7D32]'
                              }`}
                            />
                            <button
                              type="button"
                              onClick={() => toggleFlag(acc.id, selectedMonth)}
                              className="absolute left-1.5 p-1 text-xs transition cursor-pointer hover:scale-110 select-none"
                              title={isFlagged ? `חשבון מסומן כדורש עדכון עבור ${selectedMonth} (לחץ להסרת הדגל)` : `סמן חשבון זה כדורש עדכון עבור ${selectedMonth}`}
                            >
                              {isFlagged ? (
                                <span className="text-sm">🚩</span>
                              ) : (
                                <svg className="w-3.5 h-3.5 text-stone-300 hover:text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 21v-4m0 0V5a2 2 0 012-2h6.5l1 1H21l-3 6 3 6h-8.5l-1-1H5a2 2 0 00-2 2z" />
                                </svg>
                              )}
                            </button>
                          </div>
                          {normalizeCurrencyCode(acc.currency) !== roomCurrency && (
                            <div className="mt-1 text-[10px] text-stone-500 font-medium flex items-center justify-between">
                              <span>שווה ערך ב-{SUPPORTED_CURRENCIES[roomCurrency]?.symbol || '₪'}:</span>
                              <span className="font-bold text-stone-700 privacy-blur">
                                ≈ {fmtCurrency(convertCurrency(acc.balances?.[selectedMonth] || 0, acc.currency || 'ILS', roomCurrency, rates), roomCurrency, isPrivacyMode)}
                              </span>
                            </div>
                          )}
                          {prevMonth && acc.balances?.[prevMonth] !== undefined && (() => {
                            const curVal = parseFloat(acc.balances?.[selectedMonth]) || 0;
                            const prevVal = parseFloat(acc.balances?.[prevMonth]) || 0;
                            const delta = curVal - prevVal;
                            const accCur = normalizeCurrencyCode(acc.currency);
                            return (
                              <div className="mt-1 text-[10px] text-stone-500 flex items-center justify-between gap-1">
                                <span>קודם ({prevMonth}):</span>
                                <span className={`font-bold privacy-blur ${
                                  delta === 0 ? 'text-stone-500' : (isLiabilityGroup ? delta < 0 : delta > 0) ? 'text-[#2E7D32]' : 'text-[#C62828]'
                                }`}>
                                  {isPrivacyMode
                                    ? '••••'
                                    : delta === 0
                                    ? 'ללא שינוי'
                                    : `${delta > 0 ? '+' : ''}${fmtCurrency(delta, accCur)}`}
                                </span>
                              </div>
                            );
                          })()}
                          {isFlagged && (
                            <button
                              type="button"
                              onClick={() => toggleFlag(acc.id, selectedMonth)}
                              className="mt-1.5 w-full py-1 px-2 bg-[#E8F5E9] hover:bg-[#C8E6C9] text-[#2E7D32] border border-[#A5D6A7] rounded-lg text-[10px] font-bold transition cursor-pointer"
                            >
                              ✓ אשר ללא שינוי
                            </button>
                          )}
                        </div>

                        {/* Action buttons */}
                        <div className="flex items-center gap-1.5 mt-4">
                          <button
                            type="button"
                            onClick={() => removeAccountFromMonthWithUndo(acc)}
                            className="px-2.5 py-1.5 bg-[#FFF3E0] hover:bg-[#FFE0B2] text-[#E65100] rounded-lg transition text-xs font-bold border border-[#FFCC80] cursor-pointer whitespace-nowrap"
                            title="הסר יתרה מחודש זה בלבד"
                          >
                            הסר מחודש
                          </button>
                          <button
                            type="button"
                            onClick={() => setAccountToDelete(acc)}
                            className="px-2.5 py-1.5 bg-[#FFEBEE] hover:bg-[#FFCDD2] text-[#C62828] rounded-lg transition text-xs font-bold border border-[#EF9A9A] cursor-pointer whitespace-nowrap"
                            title="מחק חשבון כליל"
                          >
                            מחק כליל
                          </button>
                        </div>
                      </div>

                      {/* Mobile Layout (< md) */}
                      <div className="md:hidden space-y-3">
                        {/* Top Line: Order, Name, and Up/Down controls */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-1 min-w-0">
                            <span className="text-[11px] font-black text-stone-400 bg-white px-2 py-1 rounded-md border border-[#DDD6CA]">
                              #<span className="privacy-blur">{isPrivacyMode ? '•' : idx + 1}</span>
                            </span>
                            <input
                              type="text"
                              value={acc.name}
                              onChange={(e) => handleAccountNameChange(acc.id, e.target.value)}
                              placeholder="שם החשבון"
                              className="flex-1 min-w-0 bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 text-sm font-bold rounded-lg px-2.5 py-1.5 outline-none focus:border-[#4A90E2] privacy-blur"
                            />
                            {isFlagged && (
                              <span className="text-xs shrink-0 select-none" title="מסומן כדורש עדכון לחודש זה">
                                🚩
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleReorderAccount && handleReorderAccount(acc.id, 'up', currentUserId)}
                              disabled={filterOnlyFlagged || idx === 0}
                              className="w-8 h-8 bg-white hover:bg-stone-100 disabled:opacity-30 text-stone-700 font-bold rounded-lg border border-[#DDD6CA] text-xs flex items-center justify-center transition cursor-pointer disabled:cursor-not-allowed"
                              title="הזז למעלה"
                            >
                              ▲
                            </button>
                            <button
                              type="button"
                              onClick={() => handleReorderAccount && handleReorderAccount(acc.id, 'down', currentUserId)}
                              disabled={filterOnlyFlagged || idx === groupAccounts.length - 1}
                              className="w-8 h-8 bg-white hover:bg-stone-100 disabled:opacity-30 text-stone-700 font-bold rounded-lg border border-[#DDD6CA] text-xs flex items-center justify-center transition cursor-pointer disabled:cursor-not-allowed"
                              title="הזז למטה"
                            >
                              ▼
                            </button>
                          </div>
                        </div>

                        {/* Middle Grid: Category, Owner, Currency, Amount */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                          <div>
                            <label className="text-[10px] text-stone-500 font-bold block mb-1">קטגוריה</label>
                            <select
                              value={acc.category}
                              onChange={(e) => handleAccountCategoryChange && handleAccountCategoryChange(acc.id, e.target.value)}
                              className="w-full bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 text-xs rounded-lg p-2 outline-none cursor-pointer focus:border-[#4A90E2]"
                            >
                              {accountGroups.map(g => (
                                <option key={g.key} value={g.key}>{g.shortTitle}</option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="text-[10px] text-stone-500 font-bold block mb-1">שיוך שותף</label>
                            <select
                              value={acc.ownerId || ''}
                              onChange={(e) => onOwnerChange(acc.id, e.target.value)}
                              className={`w-full bg-[#FFFFFF] border text-stone-900 text-xs rounded-lg p-2 outline-none cursor-pointer ${
                                !users.some(m => (m.uid || m.id) === acc.ownerId) 
                                  ? 'border-amber-400 bg-amber-50 text-amber-900 font-bold' 
                                  : 'border-[#DDD6CA]'
                              }`}
                            >
                              {!users.some(m => (m.uid || m.id) === acc.ownerId) && (
                                <option value={acc.ownerId || ''} disabled>
                                  ⚠️ בחר שותף
                                </option>
                              )}
                              {users.map(m => (
                                <option key={m.uid || m.id} value={m.uid || m.id}>{m.displayName || m.name}</option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="text-[10px] text-stone-500 font-bold block mb-1">מטבע</label>
                            <select
                              value={normalizeCurrencyCode(acc.currency)}
                              onChange={(e) => onCurrencyChange(acc.id, e.target.value)}
                              className="w-full bg-[#FFFFFF] border border-[#DDD6CA] text-stone-900 text-xs font-bold rounded-lg p-2 outline-none cursor-pointer focus:border-[#4A90E2]"
                            >
                              {CURRENCY_LIST.map((cur) => (
                                <option key={cur.code} value={cur.code}>
                                  {cur.symbol} {cur.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="col-span-2 sm:col-span-1">
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-[10px] text-stone-500 font-bold block">
                                סכום ב-{SUPPORTED_CURRENCIES[normalizeCurrencyCode(acc.currency)]?.symbol || '₪'} ({selectedMonth})
                              </label>
                              {isFlagged && (
                                <span className="text-[10px] font-black text-amber-800 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded flex items-center gap-1">
                                  <span>🚩</span>
                                  <span>דורש עדכון</span>
                                </span>
                              )}
                            </div>
                            <div className="relative flex items-center">
                              <input
                                type={isPrivacyMode ? "password" : "number"}
                                step="any"
                                value={isPrivacyMode ? '••••••' : (acc.balances?.[selectedMonth] ?? '')}
                                readOnly={isPrivacyMode}
                                onChange={(e) => !isPrivacyMode && handleBalanceChange(acc.id, selectedMonth, e.target.value)}
                                placeholder={isPrivacyMode ? '••••' : '0'}
                                className={`w-full bg-[#FFFFFF] border font-black text-sm rounded-lg p-2 pl-9 outline-none focus:border-[#4A90E2] privacy-blur transition ${
                                  isFlagged
                                    ? 'border-amber-400 bg-amber-50/70 text-amber-900 ring-1 ring-amber-300'
                                    : isLiabilityGroup
                                    ? 'border-[#DDD6CA] text-[#C62828]'
                                    : 'border-[#DDD6CA] text-[#2E7D32]'
                                }`}
                              />
                              <button
                                type="button"
                                onClick={() => toggleFlag(acc.id, selectedMonth)}
                                className="absolute left-2 p-1 text-sm transition cursor-pointer hover:scale-110 select-none"
                                title={isFlagged ? `חשבון מסומן כדורש עדכון עבור ${selectedMonth} (לחץ להסרת הדגל)` : `סמן חשבון זה כדורש עדכון עבור ${selectedMonth}`}
                              >
                                {isFlagged ? (
                                  <span className="text-base">🚩</span>
                                ) : (
                                  <svg className="w-4 h-4 text-stone-300 hover:text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 21v-4m0 0V5a2 2 0 012-2h6.5l1 1H21l-3 6 3 6h-8.5l-1-1H5a2 2 0 00-2 2z" />
                                  </svg>
                                )}
                              </button>
                            </div>
                            {normalizeCurrencyCode(acc.currency) !== roomCurrency && (
                              <div className="mt-1 text-[10px] text-stone-500 font-medium flex items-center justify-between">
                                <span>שווה ערך ב-{SUPPORTED_CURRENCIES[roomCurrency]?.symbol || '₪'}:</span>
                                <span className="font-bold text-stone-700 privacy-blur">
                                  ≈ {fmtCurrency(convertCurrency(acc.balances?.[selectedMonth] || 0, acc.currency || 'ILS', roomCurrency, rates), roomCurrency, isPrivacyMode)}
                                </span>
                              </div>
                            )}
                            {prevMonth && acc.balances?.[prevMonth] !== undefined && (() => {
                              const curVal = parseFloat(acc.balances?.[selectedMonth]) || 0;
                              const prevVal = parseFloat(acc.balances?.[prevMonth]) || 0;
                              const delta = curVal - prevVal;
                              const accCur = normalizeCurrencyCode(acc.currency);
                              return (
                                <div className="mt-1 text-[10px] text-stone-500 flex items-center justify-between gap-1">
                                  <span>חודש קודם ({prevMonth}): <strong className="privacy-blur">{fmtCurrency(prevVal, accCur, isPrivacyMode)}</strong></span>
                                  <span className={`font-bold privacy-blur ${
                                    delta === 0 ? 'text-stone-500' : (isLiabilityGroup ? delta < 0 : delta > 0) ? 'text-[#2E7D32]' : 'text-[#C62828]'
                                  }`}>
                                    {isPrivacyMode
                                      ? '••••'
                                      : delta === 0
                                      ? 'ללא שינוי'
                                      : `${delta > 0 ? '+' : ''}${fmtCurrency(delta, accCur)}`}
                                  </span>
                                </div>
                              );
                            })()}
                            {isFlagged && (
                              <button
                                type="button"
                                onClick={() => toggleFlag(acc.id, selectedMonth)}
                                className="mt-1.5 w-full py-1.5 px-2 bg-[#E8F5E9] hover:bg-[#C8E6C9] text-[#2E7D32] border border-[#A5D6A7] rounded-lg text-xs font-bold transition cursor-pointer"
                              >
                                ✓ אשר ללא שינוי
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Bottom Actions Line */}
                        <div className="flex items-center gap-2 pt-2 border-t border-[#E8E2D8]">
                          <button
                            type="button"
                            onClick={() => removeAccountFromMonthWithUndo(acc)}
                            className="flex-1 py-2 bg-[#FFF3E0] hover:bg-[#FFE0B2] text-[#E65100] rounded-lg transition text-xs font-bold border border-[#FFCC80] cursor-pointer text-center"
                          >
                            הסר מחודש {selectedMonth}
                          </button>
                          <button
                            type="button"
                            onClick={() => setAccountToDelete(acc)}
                            className="flex-1 py-2 bg-[#FFEBEE] hover:bg-[#FFCDD2] text-[#C62828] rounded-lg transition text-xs font-bold border border-[#EF9A9A] cursor-pointer text-center"
                            title="מחק חשבון כליל"
                          >
                            מחק כליל
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Add Account Button */}
            <button
              type="button"
              onClick={() => handleAddAccount(group.key, currentUserId)}
              className="w-full py-2.5 bg-[#FAF7F2] hover:bg-[#F2ECE1] border border-dashed border-[#DDD6CA] text-stone-700 text-xs font-bold rounded-xl transition cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
            >
              <span>+</span>
              <span>
                {isMultiUser
                  ? `הוסף חשבון לקבוצה זו עבור ${currentSelectedUser?.displayName || currentSelectedUser?.name || 'המשתמש'}`
                  : `הוסף חשבון לקבוצה זו (${group.shortTitle})`}
              </span>
            </button>
          </div>
        );
      })}

      {showAddMonthModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="פתיחת חודש חדש במערכת"
          onClick={() => setShowAddMonthModal(false)}
          className="fixed inset-0 z-50 bg-stone-900/40 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FFFFFF] border border-[#E8E2D8] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-lg font-bold text-stone-900">פתיחת חודש חדש במערכת</h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              בחר או הזן את תאריך החודש החדש (תבנית MM/YYYY). היתרות הראשוניות יועתקו אוטומטית מהחודש הקודם (<strong>{latestMonth}</strong>).
            </p>

            {/* Quick Month + Year Picker synced with text input */}
            {(() => {
              const parts = newMonthInput.match(/^(\d{2})\/(\d{4})$/);
              const curMM = parts ? parts[1] : '01';
              const curYYYY = parts ? parts[2] : String(new Date().getFullYear());
              const baseYear = new Date().getFullYear();
              const yearOptions = Array.from({ length: 11 }, (_, i) => String(baseYear - 3 + i));
              return (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-stone-600 font-bold block mb-1">חודש:</label>
                    <select
                      aria-label="בחר חודש"
                      data-privacy-exempt="true"
                      value={curMM}
                      onChange={(e) => {
                        setNewMonthInput(`${e.target.value}/${curYYYY}`);
                        if (newMonthError) setNewMonthError('');
                      }}
                      className="w-full bg-[#FAF7F2] border border-[#DDD6CA] text-stone-900 text-xs font-bold rounded-xl px-3 py-2 outline-none focus:border-[#4A90E2]"
                    >
                      {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map(mm => (
                        <option key={mm} value={mm}>{mm}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-stone-600 font-bold block mb-1">שנה:</label>
                    <select
                      aria-label="בחר שנה"
                      data-privacy-exempt="true"
                      value={yearOptions.includes(curYYYY) ? curYYYY : yearOptions[3]}
                      onChange={(e) => {
                        setNewMonthInput(`${curMM}/${e.target.value}`);
                        if (newMonthError) setNewMonthError('');
                      }}
                      className="w-full bg-[#FAF7F2] border border-[#DDD6CA] text-stone-900 text-xs font-bold rounded-xl px-3 py-2 outline-none focus:border-[#4A90E2]"
                    >
                      {yearOptions.map(yr => (
                        <option key={yr} value={yr}>{yr}</option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })()}

            <div>
              <label className="text-xs text-stone-600 font-bold block mb-1">שם/תאריך החודש החדש:</label>
              <input
                type="text"
                placeholder="MM/YYYY"
                value={newMonthInput}
                onChange={(e) => {
                  setNewMonthInput(e.target.value);
                  if (newMonthError) setNewMonthError('');
                }}
                onKeyDown={(e) => e.key === 'Enter' && submitNewMonth()}
                className="w-full bg-[#FAF7F2] border border-[#DDD6CA] text-stone-900 text-sm rounded-xl px-3 py-2 outline-none focus:border-[#4A90E2]"
              />
              {newMonthError && (
                <p className="text-[11px] font-bold text-[#C62828] mt-1.5">{newMonthError}</p>
              )}
            </div>

            <label className="flex items-start gap-2.5 bg-amber-50/70 border border-amber-200 rounded-xl p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={flagAllOnNewMonth}
                onChange={(e) => setFlagAllOnNewMonth(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#2E7D32] cursor-pointer"
              />
              <span className="text-xs text-amber-950 leading-snug">
                <strong className="block">סמן אוטומטית את כל החשבונות כדורשים עדכון (🚩)</strong>
                <span className="text-[11px] text-amber-800">
                  מומלץ לסגירת חודש מהירה — מאפשר לעבור חשבון-חשבון ולסמן מה עודכן.
                </span>
              </span>
            </label>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={submitNewMonth}
                className="flex-1 py-2.5 bg-[#E8F5E9] hover:bg-[#C8E6C9] text-[#2E7D32] border border-[#A5D6A7] font-bold text-xs rounded-xl transition cursor-pointer"
              >
                אישור ופתיחת חודש
              </button>
              <button
                type="button"
                onClick={() => setShowAddMonthModal(false)}
                className="py-2.5 px-4 bg-[#FAF7F2] hover:bg-[#F2ECE1] text-stone-700 font-bold text-xs rounded-xl transition border border-[#DDD6CA] cursor-pointer"
              >
                ביטול
              </button>
            </div>
          </div>
        </div>
      )}

      {showDeleteMonthConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="מחיקת חודש מוחלטת"
          onClick={() => setShowDeleteMonthConfirm(false)}
          className="fixed inset-0 z-50 bg-stone-900/40 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FFFFFF] border border-[#FFCDD2] rounded-2xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-xl text-center max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-lg font-bold text-[#C62828]">מחיקת חודש מוחלטת</h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              האם אתה בטוח שברצונך למחוק את החודש <strong>{selectedMonth}</strong>? יתרות החודש יוסרו מכל הניתוחים והדשבורדים.
            </p>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  onDeleteMonth(selectedMonth);
                  setShowDeleteMonthConfirm(false);
                }}
                className="flex-1 py-2.5 bg-[#EF5350] hover:bg-[#D32F2F] text-white font-bold text-xs rounded-xl transition cursor-pointer"
              >
                מחק חודש זה
              </button>
              <button
                type="button"
                onClick={() => setShowDeleteMonthConfirm(false)}
                className="py-2.5 px-4 bg-[#FAF7F2] hover:bg-[#F2ECE1] text-stone-700 font-bold text-xs rounded-xl transition border border-[#DDD6CA] cursor-pointer"
              >
                ביטול
              </button>
            </div>
          </div>
        </div>
      )}

      {accountToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="מחיקת חשבון מוחלטת"
          onClick={() => setAccountToDelete(null)}
          className="fixed inset-0 z-50 bg-stone-900/40 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FFFFFF] border border-[#FFCDD2] rounded-2xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-xl text-center max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-lg font-bold text-[#C62828]">מחיקת חשבון מוחלטת</h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              האם אתה בטוח שברצונך למחוק את החשבון <strong>"{accountToDelete.name}"</strong>? יתרות החשבון יוסרו מכל החודשים, הניתוחים והדשבורדים.
            </p>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  deleteAccountCompletelyWithUndo(accountToDelete);
                  setAccountToDelete(null);
                }}
                className="flex-1 py-2.5 bg-[#EF5350] hover:bg-[#D32F2F] text-white font-bold text-xs rounded-xl transition cursor-pointer"
              >
                מחק חשבון זה
              </button>
              <button
                type="button"
                onClick={() => setAccountToDelete(null)}
                className="py-2.5 px-4 bg-[#FAF7F2] hover:bg-[#F2ECE1] text-stone-700 font-bold text-xs rounded-xl transition border border-[#DDD6CA] cursor-pointer"
              >
                ביטול
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
