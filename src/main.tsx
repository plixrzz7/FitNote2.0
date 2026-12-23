import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#09090b] px-6 text-center text-[#f5f5f7]">
          <h1 className="font-display text-2xl font-semibold text-white">
            Something interrupted the view
          </h1>
          <p className="mt-2 max-w-md text-sm text-[#a1a1aa]">
            Your saved fit profiles stay safe on this device. Reload to return to APTUM.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 rounded-lg bg-white px-5 py-2.5 text-sm font-semibold text-[#09090b] hover:bg-[#e4e4e7]"
          >
            Reload APTUM
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>
);
