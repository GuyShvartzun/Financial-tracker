import React, { useState, useEffect } from 'react';
import { WifiOff, Download, Share, X } from 'lucide-react';

const DISMISS_KEY = 'fin_tracker_pwa_install_dismissed';

function isRunningStandalone() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator?.standalone === true
  );
}

function isIosSafari() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
  return isIos && isSafari;
}

export default function PwaStatusBar() {
  const [isOffline, setIsOffline] = useState(
    () => (typeof navigator !== 'undefined' ? navigator.onLine === false : false)
  );
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showIosHint, setShowIosHint] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      if (!isRunningStandalone()) {
        setDeferredPrompt(e);
      }
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setShowIosHint(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    if (!isRunningStandalone() && isIosSafari()) {
      setShowIosHint(true);
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleDismiss = () => {
    setDismissed(true);
    setDeferredPrompt(null);
    setShowIosHint(false);
    try {
      localStorage.setItem(DISMISS_KEY, 'true');
    } catch {}
  };

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    try {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        setDeferredPrompt(null);
      }
    } catch (err) {
      console.warn('PWA install prompt notice:', err);
    }
  };

  const shouldShowInstall = !dismissed && (Boolean(deferredPrompt) || showIosHint);

  if (!isOffline && !shouldShowInstall) return null;

  return (
    <div className="space-y-2 mb-4 no-print">
      {isOffline && (
        <div
          role="status"
          className="bg-amber-50 border border-amber-300 text-amber-950 px-3.5 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-2.5 shadow-xs"
        >
          <WifiOff className="w-4 h-4 text-amber-700 shrink-0" />
          <span className="leading-snug">
            מצב לא מקוון — ניתן להמשיך לעבוד והשינויים יסונכרנו אוטומטית כשהחיבור יחזור.
          </span>
        </div>
      )}

      {shouldShowInstall && (
        <div className="bg-[#E8F5E9] border border-[#C8E6C9] text-[#1B5E20] px-3.5 py-2.5 rounded-2xl text-xs font-bold flex items-center justify-between gap-2.5 shadow-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            {deferredPrompt ? (
              <Download className="w-4 h-4 text-[#2E7D32] shrink-0" />
            ) : (
              <Share className="w-4 h-4 text-[#2E7D32] shrink-0" />
            )}
            <span className="leading-snug">
              {deferredPrompt
                ? 'התקן את מעקב פיננסי כאפליקציה לגישה מהירה ממסך הבית'
                : 'להתקנה כאפליקציה באייפון: לחץ על כפתור השיתוף ← "הוסף למסך הבית"'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {deferredPrompt && (
              <button
                type="button"
                onClick={handleInstallClick}
                className="bg-[#2E7D32] hover:bg-[#1B5E20] text-white px-3 py-1.5 rounded-xl text-[11px] font-black transition cursor-pointer"
              >
                התקן אפליקציה
              </button>
            )}
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="סגור הצעת התקנה"
              title="סגור"
              className="p-1 text-[#2E7D32]/70 hover:text-[#1B5E20] rounded-lg transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
