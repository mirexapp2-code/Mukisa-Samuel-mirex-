import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'Something interrupted Mirex. Please reload to continue.';
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) {
          friendly = `Database sync issue (${parsed.operationType || 'read'}): ${parsed.error}`;
        }
      } catch {
        if (this.state.message) friendly = this.state.message;
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-[#EFEAE2] dark:bg-[#0B141A] p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#202C33] rounded-2xl p-6 shadow-sm border border-black/5 dark:border-white/10 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-semibold text-[#111B21] dark:text-[#E9EDEF]">
              Connection Interrupted
            </h2>
            <p className="text-sm text-[#54656F] dark:text-[#8696A0] break-words">
              {friendly}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#00A884] text-white font-medium text-sm hover:bg-[#008F6F] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Mirex
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
