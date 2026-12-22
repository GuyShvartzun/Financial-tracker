import React, { createContext, useContext, useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { CheckCircle2, AlertCircle, Info, X, RotateCcw } from 'lucide-react';

const ToastContext = createContext({
  showToast: () => {},
  removeToast: () => {}
});

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  const removeToast = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const showToast = useCallback((message, type = 'success', duration = 3500, options = null) => {
    const id = 'toast_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    const actionLabel = options?.actionLabel || null;
    const onAction = typeof options?.onAction === 'function' ? options.onAction : null;
    const newToast = { id, message, type, actionLabel, onAction };

    setToasts(prev => [...prev.slice(-3), newToast]);

    if (duration > 0) {
      const timer = setTimeout(() => {
        timersRef.current.delete(id);
        setToasts(prev => prev.filter(t => t.id !== id));
      }, duration);
      timersRef.current.set(id, timer);
    }
    return id;
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const contextValue = useMemo(() => ({ showToast, removeToast }), [showToast, removeToast]);

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      {/* Toast Notification Container (Floating Bottom-Center / RTL) */}
      <div 
        className="fixed bottom-20 md:bottom-6 right-1/2 translate-x-1/2 z-50 flex flex-col gap-2 pointer-events-none max-w-sm w-full px-4 no-print"
        dir="rtl"
        aria-live="polite"
      >
        {toasts.map(toast => {
          const isSuccess = toast.type === 'success';
          const isError = toast.type === 'error';
          const isInfo = toast.type === 'info';

          return (
            <div
              key={toast.id}
              role={isError ? 'alert' : 'status'}
              className={`pointer-events-auto flex items-center justify-between gap-2.5 p-3.5 rounded-2xl shadow-xl border text-xs sm:text-sm font-bold transition-all duration-300 ${
                isSuccess
                  ? 'bg-white dark:bg-slate-800 text-emerald-900 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700/60 shadow-emerald-500/10'
                  : isError
                  ? 'bg-white dark:bg-slate-800 text-red-900 dark:text-red-300 border-red-300 dark:border-red-700/60 shadow-red-500/10'
                  : 'bg-white dark:bg-slate-800 text-stone-900 dark:text-stone-100 border-stone-300 dark:border-stone-700'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {isSuccess && <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                {isError && <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />}
                {isInfo && <Info className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />}
                <span className="leading-snug break-words">{toast.message}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {toast.actionLabel && toast.onAction && (
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        toast.onAction();
                      } finally {
                        removeToast(toast.id);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-black bg-[#E8F5E9] hover:bg-[#C8E6C9] text-[#2E7D32] border border-[#A5D6A7] transition cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{toast.actionLabel}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => removeToast(toast.id)}
                  className="text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 p-1 rounded-lg transition cursor-pointer shrink-0"
                  title="סגור"
                  aria-label="סגור התראה"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  return context || { showToast: () => {}, removeToast: () => {} };
}
