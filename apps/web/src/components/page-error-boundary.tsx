import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useI18n } from '../i18n/i18n.tsx';
import { Alert } from './alert.tsx';

/**
 * Catches an error while a page draws (Nachprüfung der Demo-Firma, Befund 1):
 * only the page area shows the error notice, the navigation stays usable. A new
 * address (`resetKey`) draws the page again; the content is not remounted on
 * every change of address, so pages keep their state and focus.
 */
export class PageErrorBoundary extends Component<
  { resetKey: string; children: ReactNode },
  { failedAt: string | null }
> {
  override state: { failedAt: string | null } = { failedAt: null };

  static getDerivedStateFromError(): { failedAt: string } {
    // Replaced with the address in componentDidCatch.
    return { failedAt: '' };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Page failed to draw', error, info.componentStack);
    this.setState({ failedAt: this.props.resetKey });
  }

  override render(): ReactNode {
    const { failedAt } = this.state;
    const failed = failedAt === '' || failedAt === this.props.resetKey;
    return failedAt !== null && failed ? <PageError /> : this.props.children;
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
