import React from 'react';
import { failBootLoader } from '../utils/bootLoader';

interface AppErrorBoundaryProps {
  children: React.ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    failBootLoader();
    console.error('[CelestialOrrery] Uncaught render error:', error, info.componentStack);
  }

  handleRecover = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-screen bg-[#05070d] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl border border-slate-700/70 bg-[#0a0f1c]/98 p-6 shadow-2xl">
            <p className="text-xs font-mono uppercase tracking-[0.2em] text-amber-400 mb-2">
              Simulation Recovery
            </p>
            <h1 className="text-lg font-semibold text-white mb-2">
              The 3D Orrery hit a temporary error
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed mb-4">
              {this.state.errorMessage}
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={this.handleRecover}
                className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-medium text-sm transition-colors cursor-pointer"
              >
                Resume View
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                className="px-4 py-2 rounded-lg border border-slate-600 hover:border-slate-400 text-slate-200 font-medium text-sm transition-colors cursor-pointer"
              >
                Reload Orrery
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
