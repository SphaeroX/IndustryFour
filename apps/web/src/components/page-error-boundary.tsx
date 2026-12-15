import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useI18n } from '../i18n/i18n.tsx';
import { Alert } from './alert.tsx';

/**
 * Catches an error while a page draws (Nachprüfung der Demo-Firma, Befund 1):
 * only the page area shows the error notice, the navigation stays usable. The
 * shell gives it the address as `key`, so another page starts afresh.
 */
export class PageErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Page failed to draw', error, info.componentStack);
  }

  override render(): ReactNode {
    return this.state.failed ? <PageError /> : this.props.children;
  }
}

function PageError() {
  const { t } = useI18n();
  return (
    <Alert
      kind="error"
      title={t('app.pageError.title')}
      body={t('app.pageError.body')}
      action={{ label: t('app.pageError.reload'), onClick: () => window.location.reload() }}
    />
  );
}
