"use client";
import { useEffect, useId, useRef } from "react";
import { Close } from "./icons";

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  testId: string;
  /** false = no close button and Escape is ignored (the company-size modal must be answered). */
  dismissible?: boolean;
  wide?: boolean;
  children: React.ReactNode;
  actions?: React.ReactNode;
}

/**
 * Native <dialog> + showModal(): real focus trap, inert background, role "dialog" and an accessible
 * name for Playwright's getByRole('dialog', { name }).
 */
export function Modal({ open, onClose, title, testId, dismissible = true, wide, children, actions }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`modal${wide ? " wide" : ""}`}
      aria-labelledby={titleId}
      data-testid={testId}
      onCancel={(e) => {
        e.preventDefault();
        if (dismissible) onClose();
      }}
    >
      {open && (
        <div className="modal-inner">
          <div className="modal-head">
            <h2 id={titleId} className="modal-title">{title}</h2>
            {dismissible && (
              <button type="button" className="modal-close" onClick={onClose} aria-label="Close" data-testid={`${testId}-close`}>
                <Close />
              </button>
            )}
          </div>
          {children}
          {actions && <div className="modal-actions">{actions}</div>}
        </div>
      )}
    </dialog>
  );
}
