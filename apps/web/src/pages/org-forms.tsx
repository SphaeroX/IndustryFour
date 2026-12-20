import { useState, type FormEvent, type ReactNode } from 'react';
import type { FieldErrors } from '@industryfour/core';
import type { ApiResult } from '../api/client.ts';
import { Alert } from '../components/alert.tsx';
import { useFirstErrorFocus } from '../components/fields.tsx';
import { useI18n } from '../i18n/i18n.tsx';

/** Forms of the side panels of the org chart (shared by positions and roles, Task_33). */

export type SaveError = 'forbidden' | 'unexpected' | null;

/** Outcome of a save: field errors stay in the form, other failures show a notice. */
export function saveOutcome<T>(result: ApiResult<T>): {
  errors: FieldErrors<string>;
  failure: SaveError;
} {
  if (result.ok) return { errors: {}, failure: null };
  if (result.status === 422 && result.error.fields)
    return { errors: result.error.fields, failure: null };
  return { errors: {}, failure: result.status === 403 ? 'forbidden' : 'unexpected' };
}

export function SaveFailure({ failure }: { failure: SaveError }) {
  const { t } = useI18n();
  if (!failure) return null;
  return (
    <Alert
      kind="error"
      title={t('org.saveError.title')}
      body={t(failure === 'forbidden' ? 'org.saveError.forbidden' : 'org.saveError.body')}
    />
  );
}

export interface FormPanelProps {
  title: string;
  /** Errors of the last submit: the form jumps to the first faulty field (B4). */
  errors?: object | false;
  submitLabel: string;
  submitIcon?: ReactNode;
  danger?: boolean;
  busy: boolean;
  failure: SaveError;
  onSubmit: () => void;
  onCancel: () => void;
  children: ReactNode;
}

/** Side panel with a form (design "organigramm#anlegen"). */
export function FormPanel(props: FormPanelProps) {
  const { t } = useI18n();
  const formRef = useFirstErrorFocus(props.errors);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!props.busy) props.onSubmit();
  }
  return (
    <aside className="card detail" aria-labelledby="org-h-form">
      <h2 className="card-title" id="org-h-form">
        {props.title}
      </h2>
      <form className="stack" noValidate onSubmit={submit} ref={formRef}>
        <SaveFailure failure={props.failure} />
        {props.children}
        <div className="detail-actions">
          <button
            type="submit"
            className={props.danger ? 'btn btn-danger' : 'btn'}
            aria-busy={props.busy || undefined}
          >
            {props.submitIcon}
            {props.submitLabel}
          </button>
          <button type="button" className="btn btn-secondary" onClick={props.onCancel}>
            {t('org.form.cancel')}
          </button>
        </div>
      </form>
    </aside>
  );
}

export function useSave() {
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors<string>>({});
  const [failure, setFailure] = useState<SaveError>(null);
  async function run<T>(call: () => Promise<ApiResult<T>>): Promise<T | undefined> {
    setBusy(true);
    setFailure(null);
    const result = await call();
    setBusy(false);
    const outcome = saveOutcome(result);
    setErrors(outcome.errors);
    setFailure(outcome.failure);
    return result.ok ? result.data : undefined;
  }
  return { busy, errors, failure, run };
}
