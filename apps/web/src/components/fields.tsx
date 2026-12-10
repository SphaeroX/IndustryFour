import { ChevronDown, OctagonX } from 'lucide-react';
import {
  useEffect,
  useRef,
  type InputHTMLAttributes,
  type ReactNode,
  type RefObject,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

interface FieldFrameProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}

function FieldFrame({ id, label, hint, error, children }: FieldFrameProps) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {children}
      {error ? (
        <span className="field-error" id={`${id}-e`}>
          <OctagonX className="icon icon-sm" aria-hidden="true" />
          {error}
        </span>
      ) : hint ? (
        <span className="field-hint" id={`${id}-h`}>
          {hint}
        </span>
      ) : null}
    </div>
  );
}

function describedBy(id: string, hint?: string, error?: string): string | undefined {
  return error ? `${id}-e` : hint ? `${id}-h` : undefined;
}

function controlClass(base: string, disabled?: boolean, error?: string): string {
  return [base, error ? 'is-invalid' : '', disabled ? 'is-disabled' : ''].filter(Boolean).join(' ');
}

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  /** Fixed text after the input, e.g. the mail domain. */
  suffix?: string;
}

/** Building block "TextField": label, input, hint or error. */
export function TextField({ id, label, hint, error, suffix, disabled, ...input }: TextFieldProps) {
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <span className={controlClass('control', disabled, error)}>
        <input
          id={id}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, hint, error)}
          {...input}
        />
        {suffix ? <span className="muted">{suffix}</span> : null}
      </span>
    </FieldFrame>
  );
}

interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}

/** Building block "Select" on top of the native select. */
export function SelectField({
  id,
  label,
  hint,
  error,
  disabled,
  children,
  ...select
}: SelectFieldProps) {
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <span className={controlClass('control control-select', disabled, error)}>
        <select
          id={id}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, hint, error)}
          {...select}
        >
          {children}
        </select>
        <ChevronDown className="icon icon-sm" aria-hidden="true" />
      </span>
    </FieldFrame>
  );
}

interface TextAreaFieldProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
  id: string;
  label: string;
  hint?: string;
  error?: string;
}

/** Building block "TextField", multiline (reason, documentation). */
export function TextAreaField({ id, label, hint, error, disabled, ...area }: TextAreaFieldProps) {
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <span className={controlClass('control control-multiline', disabled, error)}>
        <textarea
          id={id}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, hint, error)}
          {...area}
        />
      </span>
    </FieldFrame>
  );
}

/**
 * After a submit with errors, brings the first faulty field of the form into view
 * and puts the focus there (Nacharbeiten zum Agentenkern, B4: in a long side
 * panel the message stood far above the button, out of sight). Pass the errors of
 * the last submit; a new object means a new attempt. Fields mark themselves with
 * `aria-invalid`; other errors (a group of checkboxes) with `.field-error`.
 */
export function useFirstErrorFocus<T extends HTMLElement = HTMLFormElement>(
  errors: object | null | undefined | false,
): RefObject<T | null> {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    if (!errors || Object.keys(errors).length === 0) return;
    const root = ref.current;
    const first = root?.querySelector<HTMLElement>('[aria-invalid="true"], .field-error');
    if (!first) return;
    first.scrollIntoView({ block: 'center' });
    const control = first.matches('input, select, textarea')
      ? first
      : first.closest('fieldset, .field')?.querySelector<HTMLElement>('input, select, textarea');
    control?.focus({ preventScroll: true });
  }, [errors]);
  return ref;
}
