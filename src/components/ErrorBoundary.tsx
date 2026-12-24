import { Component, type ErrorInfo, type ReactNode } from 'react';
import { parseFriendlyError } from '../lib/firebase';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: parseFriendlyError(error) };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unhandled application error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#faf8f7] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#e7e0df] rounded-lg p-6">
            <h2 className="text-lg font-semibold text-[#363333]">Something went wrong</h2>
            <p className="mt-2 text-sm text-[#6e6767] leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 px-4 py-2 text-sm font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-md transition-colors"
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
