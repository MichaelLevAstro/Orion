import React from 'react';
import { Button } from './ui/button';
import { AlertTriangle } from 'lucide-react';
import { errorMessage, formatErrorForLogging } from '../utils/conversionUtils';
import { isTransientConnectionError } from '../utils/connectionErrors';
import { reconnectAcpAfterSystemResume } from '../acp/acpConnection';
import { defineMessages, useIntl } from '../i18n';

const i18n = defineMessages({
  heading: {
    id: 'errorBoundary.heading',
    defaultMessage: 'Honk!',
  },
  errorWithVersion: {
    id: 'errorBoundary.errorWithVersion',
    defaultMessage: 'An error occurred in Orion v{version}.',
  },
  errorGeneric: {
    id: 'errorBoundary.errorGeneric',
    defaultMessage: 'An error occurred.',
  },
  reload: {
    id: 'errorBoundary.reload',
    defaultMessage: 'Reload',
  },
  dismiss: {
    id: 'errorBoundary.dismiss',
    defaultMessage: 'Dismiss',
  },
});

// Capture unhandled promise rejections
window.addEventListener('unhandledrejection', (event) => {
  const reasonStr = formatErrorForLogging(event.reason);
  window.electron.logInfo(`[UNHANDLED REJECTION] ${reasonStr}`);
});

// Capture global errors
window.addEventListener('error', (event) => {
  window.electron.logInfo(
    `[GLOBAL ERROR] ${event.message} at ${event.filename}:${event.lineno}:${event.colno}`
  );
});

export function ErrorUI({ error, onDismiss }: { error: string; onDismiss?: () => void }) {
  const intl = useIntl();
  const handleReload = () => {
    window.electron.reloadApp();
  };

  const version = window?.appConfig?.get('ORION_VERSION') as string | undefined;

  return (
    <div className="fixed inset-0 z-[10000] w-full h-full flex flex-col items-center justify-center gap-6 bg-background/70 backdrop-blur-sm">
      <div className="flex flex-col items-center gap-4 max-w-[600px] text-center px-6">
        <div className="w-16 h-16 rounded-full bg-destructive/10 flex items-center justify-center mb-2">
          <AlertTriangle className="w-8 h-8 text-destructive" />
        </div>

        <h1 className="text-2xl font-semibold text-foreground dark:text-white">
          {intl.formatMessage(i18n.heading)}
        </h1>

        <p className="text-base text-text-secondary dark:text-muted-foreground mb-2">
          {version !== undefined
            ? intl.formatMessage(i18n.errorWithVersion, { version })
            : intl.formatMessage(i18n.errorGeneric)}
        </p>

        <pre className="text-destructive text-sm dark:text-white p-4 bg-muted rounded-lg w-full overflow-auto border border-border whitespace-pre-wrap">
          {error}
        </pre>

        <div className="flex gap-3">
          {onDismiss && (
            <Button variant="outline" onClick={onDismiss}>
              {intl.formatMessage(i18n.dismiss)}
            </Button>
          )}
          <Button onClick={handleReload}>{intl.formatMessage(i18n.reload)}</Button>
        </div>
      </div>
    </div>
  );
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null; hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    // Send error to main process
    window.electron.logInfo(`[ERROR] ${error.toString()}\n${errorInfo.componentStack}`);

    if (isTransientConnectionError(errorMessage(error))) {
      reconnectAcpAfterSystemResume();
      setTimeout(() => this.setState({ hasError: false, error: null }), 1000);
    }
  }

  render() {
    if (this.state.hasError) {
      const message = errorMessage(this.state.error || 'Unknown error');
      return isTransientConnectionError(message) ? null : <ErrorUI error={message} />;
    }
    return this.props.children;
  }
}
