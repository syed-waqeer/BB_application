"use client";
import { Alert } from "./icons";
import { slug } from "@/lib/format";

/**
 * Form primitives: every control has a real <label>, a stable id/test id derived from `name`, and its
 * error message linked with aria-describedby + aria-invalid (Playwright: getByLabel / getByRole).
 */
export type Errors = Record<string, string | undefined>;

export function FieldError({ id, msg }: { id: string; msg?: string }) {
  if (!msg) return null;
  return <p id={id} className="field-error" data-testid={`${id}`}><Alert /> {msg}</p>;
}

interface Base { name: string; label: string; error?: string; hint?: string; optional?: boolean }

export function TextField({ name, label, error, hint, optional, value, onChange, type = "text", autoComplete, disabled, inputMode, className, after }:
  Base & { value: string; onChange: (v: string) => void; type?: string; autoComplete?: string; disabled?: boolean; inputMode?: "numeric" | "tel" | "email"; className?: string; after?: React.ReactNode }) {
  const describedBy = [hint && `${name}-hint`, error && `${name}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div className={`field ${className ?? ""}`}>
      <label htmlFor={name}>{label}{optional && <span className="optional"> (optional)</span>}</label>
      <div className="field-row">
        <input id={name} name={name} type={type} value={value} disabled={disabled} autoComplete={autoComplete} inputMode={inputMode}
          onChange={(e) => onChange(e.target.value)} aria-invalid={!!error || undefined} aria-describedby={describedBy}
          aria-required={!optional || undefined} data-testid={`field-${name}`} className={error ? "invalid" : undefined} />
        {after}
      </div>
      {hint && <p id={`${name}-hint`} className="hint">{hint}</p>}
      <FieldError id={`${name}-error`} msg={error} />
    </div>
  );
}

export function SelectField({ name, label, error, value, onChange, options, placeholder = "Select", className }:
  Base & { value: string; onChange: (v: string) => void; options: string[]; placeholder?: string; className?: string }) {
  return (
    <div className={`field ${className ?? ""}`}>
      <label htmlFor={name}>{label}</label>
      <select id={name} name={name} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error || undefined}
        aria-describedby={error ? `${name}-error` : undefined} aria-required data-testid={`field-${name}`} className={error ? "invalid" : undefined}>
        <option value="">{placeholder}</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
      <FieldError id={`${name}-error`} msg={error} />
    </div>
  );
}

export interface RadioOption { value: string; label: string; detail?: React.ReactNode }

export function RadioGroup({ name, legend, error, value, onChange, options, legendClass, small }:
  { name: string; legend: string; error?: string; value: string; onChange: (v: string) => void; options: RadioOption[]; legendClass?: string; small?: boolean }) {
  return (
    <fieldset className="radio-group" aria-describedby={error ? `${name}-error` : undefined} data-testid={`group-${name}`}>
      <legend className={legendClass}>{legend}</legend>
      {options.map((o) => {
        const id = `${name}-${slug(o.value)}`;
        return (
          <label key={o.value} className={`radio${small ? " radio-sm" : ""}`} htmlFor={id}>
            <input type="radio" id={id} name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)}
              aria-invalid={!!error || undefined} data-testid={`radio-${id}`} />
            <span>{o.label}{o.detail && <span className="radio-detail">{o.detail}</span>}</span>
          </label>
        );
      })}
      <FieldError id={`${name}-error`} msg={error} />
    </fieldset>
  );
}

export function Checkbox({ name, label, checked, onChange, error, className }:
  { name: string; label: React.ReactNode; checked: boolean; onChange: (v: boolean) => void; error?: string; className?: string }) {
  return (
    <div className={className}>
      <label className="checkbox" htmlFor={name}>
        <input type="checkbox" id={name} name={name} checked={checked} onChange={(e) => onChange(e.target.checked)}
          aria-invalid={!!error || undefined} aria-describedby={error ? `${name}-error` : undefined} data-testid={`checkbox-${name}`} />
        <span>{label}</span>
      </label>
      <FieldError id={`${name}-error`} msg={error} />
    </div>
  );
}

/** Focus the first field with an error after a failed submit. */
export function focusFirstError(errors: Errors) {
  const first = Object.keys(errors).find((k) => errors[k]);
  if (!first) return;
  requestAnimationFrame(() => {
    const el = document.getElementById(first) ?? document.querySelector<HTMLElement>(`[name="${first}"]`);
    el?.focus();
    el?.scrollIntoView({ block: "center" });
  });
}
