import { Info, OctagonX, RefreshCw } from 'lucide-react';

interface AlertProps {
  kind: 'error' | 'info';
  title: string;
  body: string;
  /** Optional action, e.g. "Erneut versuchen" (design: error state of every screen). */
  action?: { label: string; onClick: () => void };
}

/** Notice in the page flow (building block "Alert"). */
export function Alert({ kind, title, body, action }: AlertProps) {
  const Icon = kind === 'error' ? OctagonX : Info;
  return (
    <div className={`alert alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <Icon className="icon" aria-hidden="true" />
      <span className="alert-title">{title}</span>
      <span className="alert-body">{body}</span>
      {action ? (
        <span className="alert-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={action.onClick}>
            <RefreshCw className="icon" aria-hidden="true" />
            {action.label}
          </button>
        </span>
      ) : null}
    </div>
  );
}
