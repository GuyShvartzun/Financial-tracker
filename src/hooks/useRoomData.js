import { useState, useEffect, useRef, useCallback } from 'react';
import {
  doc,
  setDoc,
  collection,
  onSnapshot,
  deleteDoc,
  writeBatch
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { 
  DEFAULT_MONTHS, 
  INITIAL_ACCOUNTS, 
  DEFAULT_BUDGET, 
  DEFAULT_CALCULATORS_DATA,
  DEFAULT_TASKS,
  DEFAULT_GOALS
} from '../constants/initialData';
import { sortMonths, sortAccountsByDataEntryOrder } from '../utils/calculations';
import { normalizeCurrencyCode } from '../utils/formatters';
import { 
  getRoomCryptoKey, 
  encryptAccountForCloud, 
  decryptAccountFromCloud, 
  encryptSettingsForCloud, 
  decryptSettingsFromCloud 
} from '../utils/crypto';

const MONTH_FORMAT_REGEX = /^(0[1-9]|1[0-2])\/\d{4}$/;
const DEBOUNCE_MS = 450;

export function useRoomData(currentRoom, authUser, selectedMonth, setSelectedMonth, options = {}) {
  const { onSyncError, roomCurrency = 'ILS' } = options;

  const [accounts, setAccounts] = useState(INITIAL_ACCOUNTS);
  const [budget, setBudget] = useState(DEFAULT_BUDGET);
  const [monthsList, setMonthsList] = useState(DEFAULT_MONTHS);
  const [calculatorsData, setCalculatorsData] = useState(DEFAULT_CALCULATORS_DATA);
  const [tasks, setTasks] = useState(() => {
    try {
      const saved = localStorage.getItem('fin_tracker_tasks_local');
      return saved ? JSON.parse(saved) : DEFAULT_TASKS;
    } catch {
      return DEFAULT_TASKS;
    }
  });
  const [goals, setGoals] = useState(() => {
    try {
      const saved = localStorage.getItem('fin_tracker_goals_local');
      return saved ? JSON.parse(saved) : DEFAULT_GOALS;
    } catch {
      return DEFAULT_GOALS;
    }
  });
  const [isCloudSynced, setIsCloudSynced] = useState(false);

  // Refs for stale-closure-free access & keeping mutations pure outside setState updaters
  const selectedMonthRef = useRef(selectedMonth);
  selectedMonthRef.current = selectedMonth;

  const accountsRef = useRef(accounts);
  accountsRef.current = accounts;

  const monthsListRef = useRef(monthsList);
  monthsListRef.current = monthsList;

  const calculatorsRef = useRef(calculatorsData);
  calculatorsRef.current = calculatorsData;

  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;

  const goalsRef = useRef(goals);
  goalsRef.current = goals;

  const onSyncErrorRef = useRef(onSyncError);
  onSyncErrorRef.current = onSyncError;

  const roomCurrencyRef = useRef(roomCurrency);
  roomCurrencyRef.current = roomCurrency;

  // Track room initialization to ensure default month is ALWAYS the latest month available
  const initializedRoomIdRef = useRef(null);
  const prevLatestMonthRef = useRef(null);

  // Room Cryptographic Key Management (AES-GCM 256-bit with PBKDF2)
  const roomCryptoKeyRef = useRef(null);
  const [roomCryptoKey, setRoomCryptoKey] = useState(null);

  // Pending debounced sync timers & flush functions keyed by entity (e.g. accId, 'budget', 'calculators')
  const pendingTimersRef = useRef(new Map());

  const scheduleDebouncedSync = useCallback((debounceKey, fn) => {
    const existing = pendingTimersRef.current.get(debounceKey);
    if (existing) {
      clearTimeout(existing.timer);
    }
    const timer = setTimeout(() => {
      pendingTimersRef.current.delete(debounceKey);
      fn();
    }, DEBOUNCE_MS);
    pendingTimersRef.current.set(debounceKey, { timer, fn });
  }, []);

  const flushPendingSyncs = useCallback(() => {
    const entries = Array.from(pendingTimersRef.current.values());
    pendingTimersRef.current.clear();
    entries.forEach(({ timer, fn }) => {
      clearTimeout(timer);
      fn();
    });
  }, []);

  useEffect(() => {
    let isMounted = true;
    if (!currentRoom?.id) {
      roomCryptoKeyRef.current = null;
      setRoomCryptoKey(null);
      return;
    }

    getRoomCryptoKey(currentRoom.id).then((key) => {
      if (isMounted) {
        roomCryptoKeyRef.current = key;
        setRoomCryptoKey(key);
      }
    }).catch((err) => {
      console.error("Could not derive room crypto key:", err);
    });

    return () => { isMounted = false; };
  }, [currentRoom?.id]);

  // Sync active room data (accounts, budget, months, calculators, tasks) with transparent client-side decryption
  useEffect(() => {
    if (!currentRoom || !authUser || !db) {
      flushPendingSyncs();
      setAccounts(INITIAL_ACCOUNTS);
      setBudget(DEFAULT_BUDGET);
      setMonthsList(DEFAULT_MONTHS);
      setCalculatorsData(DEFAULT_CALCULATORS_DATA);
      setTasks(DEFAULT_TASKS);
      setGoals(DEFAULT_GOALS);
      setIsCloudSynced(false);
      initializedRoomIdRef.current = null;
      prevLatestMonthRef.current = null;
      return;
    }

    let isActive = true;
    const roomId = currentRoom.id;
    const seq = { accounts: 0, budget: 0, months: 0, calcs: 0, tasks: 0, goals: 0 };

    // Accounts
    const accountsColRef = collection(db, 'rooms', roomId, 'accounts');
    const unsubAccounts = onSnapshot(accountsColRef, async (snapshot) => {
      const mySeq = ++seq.accounts;
      try {
        if (!snapshot.empty) {
          const key = roomCryptoKeyRef.current || (await getRoomCryptoKey(roomId));
          const cloudAccs = await Promise.all(
            snapshot.docs.map(async d => {
              const acc = await decryptAccountFromCloud({ id: d.id, ...d.data() }, key);
              return { ...acc, currency: normalizeCurrencyCode(acc.currency) };
            })
          );
          if (!isActive || mySeq !== seq.accounts) return;
          const sortedAccs = sortAccountsByDataEntryOrder(cloudAccs);
          accountsRef.current = sortedAccs;
          setAccounts(sortedAccs);
          setIsCloudSynced(true);
        } else {
          if (!isActive || mySeq !== seq.accounts) return;
          accountsRef.current = [];
          setAccounts([]);
          setIsCloudSynced(true);
        }
      } catch (err) {
        console.warn("Firestore accounts decrypt notice:", err);
      }
    }, (err) => console.warn("Firestore accounts sync notice:", err));

    // Budget
    const budgetDocRef = doc(db, 'rooms', roomId, 'settings', 'budget');
    const unsubBudget = onSnapshot(budgetDocRef, async (docSnap) => {
      const mySeq = ++seq.budget;
      try {
        if (docSnap.exists()) {
          const key = roomCryptoKeyRef.current || (await getRoomCryptoKey(roomId));
          const decrypted = await decryptSettingsFromCloud(docSnap.data(), key);
          if (!isActive || mySeq !== seq.budget) return;
          setBudget(decrypted || DEFAULT_BUDGET);
        } else {
          if (!isActive || mySeq !== seq.budget) return;
          setBudget(DEFAULT_BUDGET);
        }
      } catch (err) {
        console.warn("Firestore budget decrypt notice:", err);
      }
    }, (err) => console.warn("Firestore budget sync notice:", err));

    // Months
    const monthsDocRef = doc(db, 'rooms', roomId, 'settings', 'months');
    const unsubMonths = onSnapshot(monthsDocRef, async (docSnap) => {
      const mySeq = ++seq.months;
      try {
        if (docSnap.exists()) {
          const key = roomCryptoKeyRef.current || (await getRoomCryptoKey(roomId));
          const decrypted = await decryptSettingsFromCloud(docSnap.data(), key);
          if (!isActive || mySeq !== seq.months) return;
          if (decrypted && decrypted.monthsList && decrypted.monthsList.length > 0) {
            const sorted = sortMonths(decrypted.monthsList);
            monthsListRef.current = sorted;
            setMonthsList(sorted);
            const latestMonth = sorted[sorted.length - 1];

            try {
              localStorage.setItem(`fin_tracker_latest_month_${roomId}`, latestMonth);
              localStorage.setItem('fin_tracker_global_latest_month', latestMonth);
            } catch {}

            // When entering a room or loading room data for the first time,
            // the default displayed month must ALWAYS be the latest available month.
            if (initializedRoomIdRef.current !== roomId) {
              initializedRoomIdRef.current = roomId;
              prevLatestMonthRef.current = latestMonth;
              if (setSelectedMonth) {
                setSelectedMonth(latestMonth);
              }
            } else if (
              prevLatestMonthRef.current &&
              latestMonth !== prevLatestMonthRef.current &&
              selectedMonthRef.current === prevLatestMonthRef.current
            ) {
              // New latest month added while user was viewing the previous latest month
              prevLatestMonthRef.current = latestMonth;
              if (setSelectedMonth) {
                setSelectedMonth(latestMonth);
              }
            } else if (selectedMonthRef.current && !sorted.includes(selectedMonthRef.current)) {
              // Fallback if the active month was deleted
              prevLatestMonthRef.current = latestMonth;
              if (setSelectedMonth) {
                setSelectedMonth(latestMonth);
              }
            }
          }
        } else {
          if (!isActive || mySeq !== seq.months) return;
          monthsListRef.current = DEFAULT_MONTHS;
          setMonthsList(DEFAULT_MONTHS);
          const fallbackMonth = DEFAULT_MONTHS[DEFAULT_MONTHS.length - 1];
          try {
            localStorage.setItem(`fin_tracker_latest_month_${roomId}`, fallbackMonth);
            localStorage.setItem('fin_tracker_global_latest_month', fallbackMonth);
          } catch {}

          if (initializedRoomIdRef.current !== roomId) {
            initializedRoomIdRef.current = roomId;
            prevLatestMonthRef.current = fallbackMonth;
            if (setSelectedMonth) setSelectedMonth(fallbackMonth);
          } else if (selectedMonthRef.current && !DEFAULT_MONTHS.includes(selectedMonthRef.current)) {
            prevLatestMonthRef.current = fallbackMonth;
            if (setSelectedMonth) setSelectedMonth(fallbackMonth);
          }
        }
      } catch (err) {
        console.warn("Firestore months decrypt notice:", err);
      }
    }, (err) => console.warn("Firestore months sync notice:", err));

    // Calculators
    const calcsDocRef = doc(db, 'rooms', roomId, 'settings', 'calculators');
    const unsubCalcs = onSnapshot(calcsDocRef, async (docSnap) => {
      const mySeq = ++seq.calcs;
      try {
        if (docSnap.exists()) {
          const key = roomCryptoKeyRef.current || (await getRoomCryptoKey(roomId));
          const decrypted = await decryptSettingsFromCloud(docSnap.data(), key);
          if (!isActive || mySeq !== seq.calcs) return;
          if (decrypted && decrypted.data) {
            calculatorsRef.current = decrypted.data;
            setCalculatorsData(decrypted.data);
          }
        } else {
          if (!isActive || mySeq !== seq.calcs) return;
          calculatorsRef.current = DEFAULT_CALCULATORS_DATA;
          setCalculatorsData(DEFAULT_CALCULATORS_DATA);
        }
      } catch (err) {
        console.warn("Firestore calcs decrypt notice:", err);
      }
    }, (err) => console.warn("Firestore calcs sync notice:", err));

    // Tasks
    const tasksDocRef = doc(db, 'rooms', roomId, 'settings', 'tasks');
    const unsubTasks = onSnapshot(tasksDocRef, async (docSnap) => {
      const mySeq = ++seq.tasks;
      try {
        if (docSnap.exists()) {
          const key = roomCryptoKeyRef.current || (await getRoomCryptoKey(roomId));
          const decrypted = await decryptSettingsFromCloud(docSnap.data(), key);
          if (!isActive || mySeq !== seq.tasks) return;
          if (decrypted && Array.isArray(decrypted.tasks)) {
            tasksRef.current = decrypted.tasks;
            setTasks(decrypted.tasks);
          }
        } else {
          if (!isActive || mySeq !== seq.tasks) return;
          try {
            const roomSaved = localStorage.getItem(`fin_tracker_tasks_${roomId}`);
            const restored = roomSaved ? JSON.parse(roomSaved) : DEFAULT_TASKS;
            tasksRef.current = restored;
            setTasks(restored);
          } catch {
            tasksRef.current = DEFAULT_TASKS;
            setTasks(DEFAULT_TASKS);
          }
        }
      } catch (err) {
        console.warn("Firestore tasks decrypt notice:", err);
      }
    }, (err) => console.warn("Firestore tasks sync notice:", err));

    // Goals
    const goalsDocRef = doc(db, 'rooms', roomId, 'settings', 'goals');
    const unsubGoals = onSnapshot(goalsDocRef, async (docSnap) => {
      const mySeq = ++seq.goals;
      try {
        if (docSnap.exists()) {
          const key = roomCryptoKeyRef.current || (await getRoomCryptoKey(roomId));
          const decrypted = await decryptSettingsFromCloud(docSnap.data(), key);
          if (!isActive || mySeq !== seq.goals) return;
          if (decrypted && Array.isArray(decrypted.goals)) {
            goalsRef.current = decrypted.goals;
            setGoals(decrypted.goals);
          }
        } else {
          if (!isActive || mySeq !== seq.goals) return;
          try {
            const roomSaved = localStorage.getItem(`fin_tracker_goals_${roomId}`);
            const restored = roomSaved ? JSON.parse(roomSaved) : DEFAULT_GOALS;
            goalsRef.current = restored;
            setGoals(restored);
          } catch {
            goalsRef.current = DEFAULT_GOALS;
            setGoals(DEFAULT_GOALS);
          }
        }
      } catch (err) {
        console.warn("Firestore goals decrypt notice:", err);
      }
    }, (err) => console.warn("Firestore goals sync notice:", err));

    return () => {
      isActive = false;
      flushPendingSyncs();
      unsubAccounts();
      unsubBudget();
      unsubMonths();
      unsubCalcs();
      unsubTasks();
      unsubGoals();
    };
  }, [currentRoom?.id, authUser, flushPendingSyncs]);

  const reportSyncError = useCallback((label, err) => {
    console.error(`Error syncing ${label} to cloud:`, err);
    if (onSyncErrorRef.current) {
      onSyncErrorRef.current(`שגיאה בשמירת ${label} בענן. נא לבדוק את החיבור לאינטרנט.`);
    }
  }, []);

  // Cloud mutation functions
  const syncAccountToCloud = useCallback(async (account, opts = {}) => {
    if (db && authUser && currentRoom) {
      try { 
        const key = roomCryptoKeyRef.current || (await getRoomCryptoKey(currentRoom.id));
        const cloudDoc = await encryptAccountForCloud(account, key);
        await setDoc(doc(db, 'rooms', currentRoom.id, 'accounts', account.id), cloudDoc); 
      } catch (e) {
        reportSyncError('חשבון', e);
        if (opts.throwOnError) throw e;
      }
    }
  }, [authUser, currentRoom, reportSyncError]);

  const syncMultipleAccountsToCloud = useCallback(async (accountsToSync) => {
    if (!db || !authUser || !currentRoom || !accountsToSync?.length) return;
    try {
      const key = roomCryptoKeyRef.current || (await getRoomCryptoKey(currentRoom.id));
      const encryptedPairs = await Promise.all(
        accountsToSync.map(async (account) => ({
          id: account.id,
          cloudDoc: await encryptAccountForCloud(account, key)
        }))
      );

      if (typeof writeBatch === 'function') {
        const batch = writeBatch(db);
        encryptedPairs.forEach(({ id, cloudDoc }) => {
          batch.set(doc(db, 'rooms', currentRoom.id, 'accounts', id), cloudDoc);
        });
        await batch.commit();
      } else {
        await Promise.all(
          encryptedPairs.map(({ id, cloudDoc }) =>
            setDoc(doc(db, 'rooms', currentRoom.id, 'accounts', id), cloudDoc)
          )
        );
      }
    } catch (e) {
      reportSyncError('חשבונות', e);
    }
  }, [authUser, currentRoom, reportSyncError]);

  const deleteAccountFromCloud = useCallback(async (accId, opts = {}) => {
    if (db && authUser && currentRoom) {
      try { 
        await deleteDoc(doc(db, 'rooms', currentRoom.id, 'accounts', accId)); 
      } catch (e) {
        reportSyncError('מחיקת חשבון', e);
        if (opts.throwOnError) throw e;
      }
    }
  }, [authUser, currentRoom, reportSyncError]);

  const syncBudgetToCloud = useCallback(async (newBudget, opts = {}) => {
    if (db && authUser && currentRoom) {
      try { 
        const key = roomCryptoKeyRef.current || (await getRoomCryptoKey(currentRoom.id));
        const cloudDoc = await encryptSettingsForCloud(newBudget, key);
        await setDoc(doc(db, 'rooms', currentRoom.id, 'settings', 'budget'), cloudDoc); 
      } catch (e) {
        reportSyncError('תקציב', e);
        if (opts.throwOnError) throw e;
      }
    }
  }, [authUser, currentRoom, reportSyncError]);

  const syncBudgetToCloudDebounced = useCallback((newBudget) => {
    scheduleDebouncedSync('budget', () => {
      syncBudgetToCloud(newBudget);
    });
  }, [scheduleDebouncedSync, syncBudgetToCloud]);

  const syncMonthsToCloud = useCallback(async (newMonthsList, opts = {}) => {
    if (db && authUser && currentRoom) {
      try { 
        const key = roomCryptoKeyRef.current || (await getRoomCryptoKey(currentRoom.id));
        const cloudDoc = await encryptSettingsForCloud({ monthsList: newMonthsList }, key);
        await setDoc(doc(db, 'rooms', currentRoom.id, 'settings', 'months'), cloudDoc); 
      } catch (e) {
        reportSyncError('חודשים', e);
        if (opts.throwOnError) throw e;
      }
    }
  }, [authUser, currentRoom, reportSyncError]);

  const syncCalculatorsToCloud = useCallback(async (newData, opts = {}) => {
    if (db && authUser && currentRoom) {
      try { 
        const key = roomCryptoKeyRef.current || (await getRoomCryptoKey(currentRoom.id));
        const cloudDoc = await encryptSettingsForCloud({ data: newData }, key);
        await setDoc(doc(db, 'rooms', currentRoom.id, 'settings', 'calculators'), cloudDoc); 
      } catch (e) {
        reportSyncError('מחשבונים', e);
        if (opts.throwOnError) throw e;
      }
    }
  }, [authUser, currentRoom, reportSyncError]);

  const syncTasksToCloud = useCallback(async (newTasks, opts = {}) => {
    if (db && authUser && currentRoom) {
      try { 
        const key = roomCryptoKeyRef.current || (await getRoomCryptoKey(currentRoom.id));
        const cloudDoc = await encryptSettingsForCloud({ tasks: newTasks }, key);
        await setDoc(doc(db, 'rooms', currentRoom.id, 'settings', 'tasks'), cloudDoc); 
      } catch (e) {
        reportSyncError('משימות', e);
        if (opts.throwOnError) throw e;
      }
    }
  }, [authUser, currentRoom, reportSyncError]);

  const handleUpdateTasks = useCallback((newTasksOrUpdater) => {
    const prev = tasksRef.current;
    const updated = typeof newTasksOrUpdater === 'function' ? newTasksOrUpdater(prev) : newTasksOrUpdater;
    tasksRef.current = updated;
    setTasks(updated);
    try {
      const key = currentRoom?.id ? `fin_tracker_tasks_${currentRoom.id}` : 'fin_tracker_tasks_local';
      localStorage.setItem(key, JSON.stringify(updated));
    } catch (e) {
      console.warn("Could not persist tasks to localStorage:", e);
    }
    syncTasksToCloud(updated);
  }, [currentRoom?.id, syncTasksToCloud]);

  const syncGoalsToCloud = useCallback(async (newGoals, opts = {}) => {
    if (db && authUser && currentRoom) {
      try {
        const key = roomCryptoKeyRef.current || (await getRoomCryptoKey(currentRoom.id));
        const cloudDoc = await encryptSettingsForCloud({ goals: newGoals }, key);
        await setDoc(doc(db, 'rooms', currentRoom.id, 'settings', 'goals'), cloudDoc);
      } catch (e) {
        reportSyncError('יעדים', e);
        if (opts.throwOnError) throw e;
      }
    }
  }, [authUser, currentRoom, reportSyncError]);

  const handleUpdateGoals = useCallback((newGoalsOrUpdater) => {
    const prev = goalsRef.current;
    const updated = typeof newGoalsOrUpdater === 'function' ? newGoalsOrUpdater(prev) : newGoalsOrUpdater;
    goalsRef.current = updated;
    setGoals(updated);
    try {
      const key = currentRoom?.id ? `fin_tracker_goals_${currentRoom.id}` : 'fin_tracker_goals_local';
      localStorage.setItem(key, JSON.stringify(updated));
    } catch (e) {
      console.warn("Could not persist goals to localStorage:", e);
    }
    syncGoalsToCloud(updated);
  }, [currentRoom?.id, syncGoalsToCloud]);

  // Account modification helpers (side effects strictly outside React state updaters)
  const handleBalanceChange = useCallback((accId, month, value) => {
    let updatedAcc = null;
    const nextAccounts = accountsRef.current.map(a => {
      if (a.id === accId) {
        updatedAcc = { ...a, balances: { ...a.balances, [month]: value } };
        return updatedAcc;
      }
      return a;
    });
    accountsRef.current = nextAccounts;
    setAccounts(nextAccounts);
    if (updatedAcc) {
      const toSync = updatedAcc;
      scheduleDebouncedSync(`acc_${accId}`, () => syncAccountToCloud(toSync));
    }
  }, [scheduleDebouncedSync, syncAccountToCloud]);

  const handleAccountNameChange = useCallback((accId, name) => {
    let updatedAcc = null;
    const nextAccounts = accountsRef.current.map(a => {
      if (a.id === accId) {
        updatedAcc = { ...a, name };
        return updatedAcc;
      }
      return a;
    });
    accountsRef.current = nextAccounts;
    setAccounts(nextAccounts);
    if (updatedAcc) {
      const toSync = updatedAcc;
      scheduleDebouncedSync(`acc_${accId}`, () => syncAccountToCloud(toSync));
    }
  }, [scheduleDebouncedSync, syncAccountToCloud]);

  const handleAccountCurrencyChange = useCallback((accId, newCurrency) => {
    const normalized = normalizeCurrencyCode(newCurrency);
    let updatedAcc = null;
    const nextAccounts = accountsRef.current.map(a => {
      if (a.id === accId) {
        updatedAcc = { ...a, currency: normalized };
        return updatedAcc;
      }
      return a;
    });
    accountsRef.current = nextAccounts;
    setAccounts(nextAccounts);
    if (updatedAcc) {
      syncAccountToCloud(updatedAcc);
    }
  }, [syncAccountToCloud]);

  const handleAccountCategoryChange = useCallback((accId, newCategory) => {
    const prev = accountsRef.current;
    const targetAcc = prev.find(a => a.id === accId);
    if (!targetAcc || targetAcc.category === newCategory) return;

    const newCategoryAccs = prev.filter(a => a.category === newCategory);
    const maxOrder = newCategoryAccs.reduce((max, a) => Math.max(max, a.order ?? 0), -1);

    const updated = { ...targetAcc, category: newCategory, order: maxOrder + 1 };
    const nextAccounts = sortAccountsByDataEntryOrder(prev.map(a => a.id === accId ? updated : a));
    accountsRef.current = nextAccounts;
    setAccounts(nextAccounts);
    syncAccountToCloud(updated);
  }, [syncAccountToCloud]);

  const handleReorderAccount = useCallback((accId, direction, targetOwnerId) => {
    const prev = accountsRef.current;
    const targetAcc = prev.find(a => a.id === accId);
    if (!targetAcc) return;

    const owner = targetOwnerId || targetAcc.ownerId;
    const catAccs = prev
      .filter(a => a.category === targetAcc.category && (!owner || a.ownerId === owner))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    const idx = catAccs.findIndex(a => a.id === accId);
    if (idx === -1) return;
    if (direction === 'up' && idx === 0) return;
    if (direction === 'down' && idx === catAccs.length - 1) return;

    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    const otherAcc = catAccs[swapIdx];

    const newCatAccs = [...catAccs];
    newCatAccs[idx] = otherAcc;
    newCatAccs[swapIdx] = targetAcc;

    const updatedList = newCatAccs.map((a, i) => ({ ...a, order: i }));
    const updatedMap = new Map(updatedList.map(a => [a.id, a]));

    const nextAccounts = sortAccountsByDataEntryOrder(prev.map(a => updatedMap.get(a.id) || a));
    accountsRef.current = nextAccounts;
    setAccounts(nextAccounts);
    syncMultipleAccountsToCloud(updatedList);
  }, [syncMultipleAccountsToCloud]);

  const handleMoveAccountToPosition = useCallback((accId, targetCategory, targetIndex, targetOwnerId) => {
    const prev = accountsRef.current;
    const targetAcc = prev.find(a => a.id === accId);
    if (!targetAcc) return;

    const owner = targetOwnerId || targetAcc.ownerId;
    const isSameCategory = targetAcc.category === targetCategory;
    const targetCatAccs = prev
      .filter(a => a.category === targetCategory && (!owner || a.ownerId === owner) && a.id !== accId)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    const validIndex = Math.max(0, Math.min(targetIndex, targetCatAccs.length));
    targetCatAccs.splice(validIndex, 0, { ...targetAcc, category: targetCategory });

    const updatedCategoryAccs = targetCatAccs.map((a, idx) => ({ ...a, order: idx }));

    let updatedPrevCatAccs = [];
    if (!isSameCategory) {
      const prevCatAccs = prev
        .filter(a => a.category === targetAcc.category && (!owner || a.ownerId === owner) && a.id !== accId)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      updatedPrevCatAccs = prevCatAccs.map((a, idx) => ({ ...a, order: idx }));
    }

    const toSync = [...updatedCategoryAccs, ...updatedPrevCatAccs];
    const updatedMap = new Map(toSync.map(a => [a.id, a]));

    const nextAccounts = sortAccountsByDataEntryOrder(prev.map(a => updatedMap.get(a.id) || a));
    accountsRef.current = nextAccounts;
    setAccounts(nextAccounts);
    syncMultipleAccountsToCloud(toSync);
  }, [syncMultipleAccountsToCloud]);

  const handleAddAccount = useCallback((category, targetOwnerId, activeMonth, defaultOwner) => {
    const owner = targetOwnerId || defaultOwner || 'default_user';
    const prev = accountsRef.current;
    const catAccounts = prev.filter(a => a.category === category && (!owner || a.ownerId === owner));
    const maxOrder = catAccounts.reduce((max, a) => Math.max(max, a.order ?? 0), -1);

    const newAcc = {
      id: `acc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ownerId: owner,
      category,
      name: 'חשבון חדש',
      currency: normalizeCurrencyCode(roomCurrencyRef.current || 'ILS'),
      balances: { [activeMonth]: 0 },
      order: maxOrder + 1
    };

    const nextAccounts = sortAccountsByDataEntryOrder([...prev, newAcc]);
    accountsRef.current = nextAccounts;
    setAccounts(nextAccounts);
    syncAccountToCloud(newAcc);
  }, [syncAccountToCloud]);

  const handleRemoveAccountFromMonth = useCallback((accId, month) => {
    let updatedAcc = null;
    const nextAccounts = accountsRef.current.map(a => {
      if (a.id === accId) {
        const updatedBalances = { ...a.balances };
        delete updatedBalances[month];
        const updatedFlagged = { ...(a.flaggedMonths || {}) };
        delete updatedFlagged[month];
        updatedAcc = { ...a, balances: updatedBalances, flaggedMonths: updatedFlagged };
        return updatedAcc;
      }
      return a;
    });
    accountsRef.current = nextAccounts;
    setAccounts(nextAccounts);
    if (updatedAcc) {
      syncAccountToCloud(updatedAcc);
    }
  }, [syncAccountToCloud]);

  const handleDeleteAccountCompletely = useCallback((accId) => {
    const existingTimer = pendingTimersRef.current.get(`acc_${accId}`);
    if (existingTimer) {
      clearTimeout(existingTimer.timer);
      pendingTimersRef.current.delete(`acc_${accId}`);
    }
    const nextAccounts = accountsRef.current.filter(a => a.id !== accId);
    accountsRef.current = nextAccounts;
    setAccounts(nextAccounts);
    deleteAccountFromCloud(accId);
  }, [deleteAccountFromCloud]);

  const handleDeleteMonth = useCallback((monthToDelete) => {
    const curMonths = monthsListRef.current;
    if (curMonths.length <= 1) return;
    const newMonths = curMonths.filter(m => m !== monthToDelete);
    const sorted = sortMonths(newMonths);
    const newestMonth = sorted[sorted.length - 1];
    monthsListRef.current = sorted;
    setMonthsList(sorted);
    syncMonthsToCloud(sorted);

    prevLatestMonthRef.current = newestMonth;
    if (currentRoom?.id) {
      try {
        localStorage.setItem(`fin_tracker_latest_month_${currentRoom.id}`, newestMonth);
        localStorage.setItem('fin_tracker_global_latest_month', newestMonth);
      } catch (e) {
        console.warn("Could not persist latest month to localStorage:", e);
      }
    }

    if (selectedMonthRef.current === monthToDelete && setSelectedMonth) {
      setSelectedMonth(newestMonth);
    }

    const updatedAccounts = accountsRef.current.map(a => {
      const updatedBalances = { ...a.balances };
      delete updatedBalances[monthToDelete];
      const updatedFlagged = { ...(a.flaggedMonths || {}) };
      delete updatedFlagged[monthToDelete];
      return { ...a, balances: updatedBalances, flaggedMonths: updatedFlagged };
    });
    accountsRef.current = updatedAccounts;
    setAccounts(updatedAccounts);
    syncMultipleAccountsToCloud(updatedAccounts);
  }, [setSelectedMonth, syncMonthsToCloud, syncMultipleAccountsToCloud, currentRoom?.id]);

  const handleToggleFlagAccount = useCallback((accId, month) => {
    let updatedAcc = null;
    const nextAccounts = accountsRef.current.map(a => {
      if (a.id === accId) {
        const currentFlagged = a.flaggedMonths || {};
        const isFlagged = Boolean(currentFlagged[month]);
        const updatedFlagged = { ...currentFlagged };
        if (isFlagged) {
          delete updatedFlagged[month];
        } else {
          updatedFlagged[month] = true;
        }
        updatedAcc = { ...a, flaggedMonths: updatedFlagged };
        return updatedAcc;
      }
      return a;
    });
    accountsRef.current = nextAccounts;
    setAccounts(nextAccounts);
    if (updatedAcc) {
      syncAccountToCloud(updatedAcc);
    }
  }, [syncAccountToCloud]);

  const handleAddNewMonth = useCallback((newMonthName, optionsArg = {}) => {
    const trimmed = String(newMonthName || '').trim();
    if (!MONTH_FORMAT_REGEX.test(trimmed)) return false;

    const curMonths = monthsListRef.current;
    if (curMonths.includes(trimmed)) return false;

    const newMonths = sortMonths([...curMonths, trimmed]);
    const newestMonth = newMonths[newMonths.length - 1];
    const insertedIdx = newMonths.indexOf(trimmed);
    const sourceMonth = insertedIdx > 0 ? newMonths[insertedIdx - 1] : null;
    const flagAllAccounts = Boolean(optionsArg.flagAll);

    monthsListRef.current = newMonths;
    setMonthsList(newMonths);
    if (setSelectedMonth) {
      setSelectedMonth(trimmed);
    }
    prevLatestMonthRef.current = newestMonth;
    if (currentRoom?.id) {
      try {
        localStorage.setItem(`fin_tracker_latest_month_${currentRoom.id}`, newestMonth);
        localStorage.setItem('fin_tracker_global_latest_month', newestMonth);
      } catch (e) {
        console.warn("Could not persist latest month to localStorage:", e);
      }
    }
    syncMonthsToCloud(newMonths);

    const updatedAccounts = accountsRef.current.map(a => {
      const updatedFlagged = flagAllAccounts
        ? { ...(a.flaggedMonths || {}), [trimmed]: true }
        : a.flaggedMonths;
      return {
        ...a,
        ...(updatedFlagged ? { flaggedMonths: updatedFlagged } : {}),
        balances: {
          ...a.balances,
          [trimmed]: sourceMonth ? (a.balances?.[sourceMonth] ?? 0) : 0
        }
      };
    });
    accountsRef.current = updatedAccounts;
    setAccounts(updatedAccounts);
    syncMultipleAccountsToCloud(updatedAccounts);
    return true;
  }, [setSelectedMonth, syncMonthsToCloud, syncMultipleAccountsToCloud, currentRoom?.id]);

  const updateCalculatorData = useCallback((module, newData) => {
    const updated = { ...calculatorsRef.current, [module]: newData };
    calculatorsRef.current = updated;
    setCalculatorsData(updated);
    scheduleDebouncedSync('calculators', () => syncCalculatorsToCloud(updated));
  }, [scheduleDebouncedSync, syncCalculatorsToCloud]);

  return {
    accounts,
    setAccounts,
    budget,
    setBudget,
    monthsList,
    setMonthsList,
    calculatorsData,
    setCalculatorsData,
    tasks,
    setTasks,
    goals,
    setGoals,
    isCloudSynced,
    roomCryptoKey,
    // Mutations
    syncAccountToCloud,
    syncMultipleAccountsToCloud,
    deleteAccountFromCloud,
    syncBudgetToCloud,
    syncBudgetToCloudDebounced,
    syncMonthsToCloud,
    syncCalculatorsToCloud,
    syncTasksToCloud,
    handleUpdateTasks,
    syncGoalsToCloud,
    handleUpdateGoals,
    // Account actions
    handleBalanceChange,
    handleAccountNameChange,
    handleAccountCurrencyChange,
    handleAccountCategoryChange,
    handleReorderAccount,
    handleMoveAccountToPosition,
    handleAddAccount,
    handleRemoveAccountFromMonth,
    handleDeleteAccountCompletely,
    handleDeleteMonth,
    handleToggleFlagAccount,
    handleAddNewMonth,
    updateCalculatorData
  };
}
