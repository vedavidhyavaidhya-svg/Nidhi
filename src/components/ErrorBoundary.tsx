import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let friendly = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed?.error) {
        if (parsed.error.includes('Quota exceeded')) {
          friendly =
            'Daily cloud sync quota has been reached. Quota resets tomorrow, and your data remains safe.';
        } else if (parsed.error.toLowerCase().includes('permission')) {
          friendly = 'You do not have permission for this action. Check your role or ask Admin.';
        } else {
          friendly = parsed.error;
        }
      }
    } catch {
      // Non-JSON error message
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Nidhi ErrorBoundary caught:', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-[100dvh] w-full bg-m3-canvas flex items-center justify-center p-4">
        <div className="w-full max-w-[390px] rounded-[28px] bg-m3-bg border border-m3-outline-variant/55 p-6 shadow-xl text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-m3-error-container text-m3-error flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" strokeWidth={2.2} />
          </div>

          <div className="space-y-1.5">
            <h1 className="font-display text-lg font-bold text-m3-on-surface">
              Something went wrong
            </h1>
            <p className="text-xs text-m3-on-surface-variant leading-relaxed break-words">
              {this.state.message}
            </p>
          </div>

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="w-full h-11 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reload Nidhi</span>
          </button>
        </div>
      </div>
    );
  }
}
