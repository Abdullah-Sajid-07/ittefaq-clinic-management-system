import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage:
        error instanceof Error ? error.message : 'Unexpected application error',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-surface text-on-surface flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-surface-container-lowest border border-outline-variant rounded-xl p-6 shadow-card flex flex-col gap-4">
            <h1 className="font-headline text-title-lg text-primary">
              Something went wrong
            </h1>
            <p className="font-body text-body-md text-on-surface-variant">
              Your local clinic records remain safely stored on this device. Reload the app to continue.
            </p>
            <p className="font-body text-label-sm text-error break-words bg-error-container/50 p-3 rounded-md">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-12 rounded-full bg-primary text-on-primary font-label text-label-lg cursor-pointer"
            >
              Reload app
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
