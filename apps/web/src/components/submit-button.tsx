import { LoaderCircle } from 'lucide-react';

interface SubmitButtonProps {
  busy: boolean;
  label: string;
  busyLabel: string;
}

export function SubmitButton({ busy, label, busyLabel }: SubmitButtonProps) {
  return (
    <div className="form-actions">
      <button type="submit" className="btn" aria-busy={busy || undefined}>
        {busy ? <LoaderCircle className="icon spin" aria-hidden="true" /> : null}
        {busy ? busyLabel : label}
      </button>
    </div>
  );
}
