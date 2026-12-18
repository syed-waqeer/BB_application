"use client";
import { copy } from "@/lib/journey";
import { useState } from "react";
import { gbp } from "@/lib/format";
import { useOrder } from "@/lib/store";
import { computeTotals, withVat } from "@/lib/pricing";
import { ChevronRight } from "./icons";
import { Modal } from "./Modal";
import { OrderSummaryTable } from "./OrderSummaryTable";

interface Props {
  nextLabel: string;
  /** Test id for the next button, e.g. "step-next-addons". */
  nextTestId: string;
  onNext: () => void;
}

/** Pre-checkout bottom bar (screenshots 03-08): totals, VAT toggle, order summary, next step. */
export function StickyFooter({ nextLabel, nextTestId, onNext }: Props) {
  const { packages, additionalNumbers, internationalBundle, addOns, devices, vatIncluded, setVatIncluded } = useOrder();
  const totals = computeTotals({ packages, additionalNumbers, internationalBundle, addOns, devices });
  const [summaryOpen, setSummaryOpen] = useState(false);
  const f = copy.footer;

  return (
    <>
      <section className="sticky-footer" aria-label="Order total" data-testid="sticky-footer">
        <div className="sf-inner">
        {totals.oneOff > 0 && (
          <div className="sf-total">
            {f.oneOff}
            <strong data-testid="footer-total-oneoff">{gbp(withVat(totals.oneOff, vatIncluded))}</strong>
          </div>
        )}
        <div className="sf-total">
          {f.monthly}
          <strong data-testid="footer-total-monthly">{gbp(withVat(totals.monthly, vatIncluded))}</strong>
        </div>
        <button type="button" role="switch" aria-checked={vatIncluded} className="switch"
          onClick={() => setVatIncluded(!vatIncluded)} data-testid="footer-vat-toggle">
          <span className="track" aria-hidden="true" />
          {f.vat}
        </button>
        <div className="sf-right">
          <button type="button" className="btn-link" onClick={() => setSummaryOpen(true)} data-testid="footer-view-summary">
            {f.viewSummary}
          </button>
          <button type="button" className="btn btn-primary" onClick={onNext} data-testid={nextTestId}>
            {nextLabel} <ChevronRight />
          </button>
        </div>
        </div>
      </section>

      {/* ASSUMED: "View order summary" content before checkout (no screenshot); reuses the checkout summary table. */}
      <Modal open={summaryOpen} onClose={() => setSummaryOpen(false)} title="Order summary" testId="order-summary-modal">
        <OrderSummaryTable totals={totals} vat={vatIncluded} />
      </Modal>
    </>
  );
}
