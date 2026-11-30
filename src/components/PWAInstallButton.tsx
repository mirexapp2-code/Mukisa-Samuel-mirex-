import { useState } from 'react';
import { Check, Copy, Download, Share, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#D8FDD2] dark:bg-[#005C4B] text-[#075E54] dark:text-[#D9FDD3] text-xs font-semibold">
        <Check className="w-3.5 h-3.5" />
        Installed
      </span>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center gap-1.5 rounded-xl bg-[#25D366] hover:bg-[#1DAA61] text-[#053322] font-bold shadow-xs transition-colors cursor-pointer ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        Install Mirex App
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`inline-flex items-center gap-1.5 rounded-xl bg-[#EEF8F2] dark:bg-[#1B2D28] hover:bg-[#D8FDD2] text-[#075E54] dark:text-[#D9FDD3] font-semibold transition-colors cursor-pointer ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        {isIOS ? 'Install on iOS' : 'Install on Phone'}
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#202C33] p-5 shadow-2xl space-y-3 border border-black/10 dark:border-white/10">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-[#111B21] dark:text-[#E9EDEF]">
                {isIOS ? 'Install Mirex on iPhone / iPad' : 'Install Mirex on Only Your Phone'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="p-1 rounded-full text-[#667781] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <p className="text-xs text-[#54656F] dark:text-[#AEBAC1] leading-relaxed">
                1. Open your published Mirex link in Safari on your iPhone.
                <br />
                2. Tap the <Share className="inline w-3.5 h-3.5 mx-0.5" />{' '}
                <strong>Share</strong> button, then tap{' '}
                <strong>Add to Home Screen</strong>.
              </p>
            ) : (
              <p className="text-xs text-[#54656F] dark:text-[#AEBAC1] leading-relaxed">
                1. Open your published Mirex link directly in Chrome or Phoenix Browser on your phone.
                <br />
                2. Tap the browser <strong>3-dots menu</strong> -&gt;{' '}
                <strong>Install app</strong> / <strong>Add to Home screen</strong> so Mirex installs as a standalone private app on your phone only.
              </p>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(window.location.origin);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="flex-1 h-10 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] text-[#111B21] dark:text-[#E9EDEF] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#25D366]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied Link' : 'Copy Link'}
              </button>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex-1 h-10 rounded-xl bg-[#008069] text-white text-xs font-semibold cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-24 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white shadow-lg"
    >
      <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
      Offline Mode — Cached Mirex data active
    </div>
  );
}
