import { useEffect, useState } from 'react';

interface SplashScreenProps {
  onDone: () => void;
}

export function SplashScreen({ onDone }: SplashScreenProps) {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const fadeTimer = setTimeout(() => setFading(true), 820);
    const doneTimer = setTimeout(() => onDone(), 1000);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [onDone]);

  return (
    <div
      aria-label="Loading Mirex"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-between bg-gradient-to-b from-[#075E54] via-[#008069] to-[#005C4B] dark:from-[#0B141A] dark:via-[#0F231E] dark:to-[#0B141A] py-12 transition-opacity duration-200 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div />

      <div className="flex flex-col items-center gap-4">
        <div className="w-22 h-22 rounded-[26px] bg-gradient-to-br from-[#25D366] to-[#00A884] flex items-center justify-center shadow-2xl shadow-black/25 ring-4 ring-white/15">
          <svg
            viewBox="0 0 48 48"
            className="w-12 h-12 text-white"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M24 6C14.059 6 6 13.52 6 22.8c0 3.74 1.31 7.2 3.53 10.01L7.4 40.6l8.18-2.18A18.9 18.9 0 0 0 24 39.6c9.941 0 18-7.52 18-16.8S33.941 6 24 6Z"
              stroke="currentColor"
              strokeWidth="3.2"
              strokeLinejoin="round"
            />
            <path
              d="M15.5 27.5V18.5l4.75 6.25L24 20l3.75 4.75L32.5 18.5v9"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <span className="font-display text-2xl font-bold tracking-tight text-white">
          Mirex
        </span>
      </div>

      <div className="flex flex-col items-center gap-1">
        <span className="text-xs text-[#D9FDD3]/80 tracking-wide">
          encrypted messaging
        </span>
        <span className="font-display text-sm font-bold tracking-wider text-[#25D366]">
          MIREX
        </span>
      </div>
    </div>
  );
}
