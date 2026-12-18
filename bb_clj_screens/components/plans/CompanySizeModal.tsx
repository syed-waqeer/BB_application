"use client";
import { copy } from "@/lib/journey";
import { useState } from "react";
import { Modal } from "../Modal";
import { Alert, Bell } from "../icons";
import { slug } from "@/lib/format";
import type { CompanySize } from "@/lib/types";

interface Props {
  open: boolean;
  initial: CompanySize | null;
  onSave: (s: CompanySize) => void;
  /** Re-opened from "Company size: ✎" it can be dismissed; on first visit it must be answered. */
  dismissible: boolean;
  onClose: () => void;
}

/** Screen 1 and 2: "Let us know your company size". */
export function CompanySizeModal({ open, initial, onSave, dismissible, onClose }: Props) {
  const c = copy.companySizeModal;
  const [value, setValue] = useState<CompanySize | null>(initial);
  const [error, setError] = useState(false);

  const save = () => {
    // ASSUMED: Save looks enabled with nothing selected (screenshot 01); we show an error instead of saving.
    if (!value) return setError(true);
    onSave(value);
  };

  return (
    <Modal open={open} onClose={onClose} title={c.title} testId="company-size-modal" dismissible={dismissible}
      actions={<button type="button" className="btn btn-primary" style={{ padding: "12px 22px", fontSize: 16 }}
        onClick={save} data-testid="company-size-save">{c.save}</button>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} noValidate>
        <fieldset aria-describedby={error ? "company-size-error" : undefined}>
          <legend style={{ fontWeight: 600, fontSize: 15, marginBottom: 8, padding: 0 }}>{c.intro}</legend>
          {c.options.map((o) => (
            <label key={o.value} className="radio" htmlFor={`company-size-${slug(o.value)}`}>
              <input
                type="radio"
                id={`company-size-${slug(o.value)}`}
                name="companySize"
                value={o.value}
                checked={value === o.value}
                onChange={() => { setValue(o.value as CompanySize); setError(false); }}
                data-testid={`company-size-option-${slug(o.value)}`}
                aria-invalid={error || undefined}
              />
              {o.label}
            </label>
          ))}
          {error && (
            <p id="company-size-error" className="field-error" role="alert" data-testid="company-size-error">
              <Alert /> {/* ASSUMED wording */}Please select your company size
            </p>
          )}
        </fieldset>
      </form>
      {c.notice && <aside className="notice" aria-labelledby="cv-notice-title" data-testid="company-size-cloud-voice-notice">
        <Bell />
        <div>
          <h3 id="cv-notice-title">{c.notice.title}</h3>
          <p>{c.notice.body}</p>
          {/* ASSUMED: the chat link does nothing locally */}
          <a href="#" data-testid="company-size-chat-link">{c.notice.link}</a>
        </div>
      </aside>}
    </Modal>
  );
}
