import { Info, OctagonX } from 'lucide-react';

interface AlertProps {
  kind: 'error' | 'info';
  title: string;
  body: string;
}

/** Notice in the page flow (building block "Alert"). */
export function Alert({ kind, title, body }: AlertProps) {
  const Icon = kind === 'error' ? OctagonX : Info;
  return (
    <div className={`alert alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <Icon className="icon" aria-hidden="true" />
      <span className="alert-title">{title}</span>
      <span className="alert-body">{body}</span>
    </div>
  );
}
