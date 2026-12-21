"use client";
import { activeJourney, config, copy, jp } from "@/lib/journey";
import Link from "next/link";
import { useState } from "react";
import { gbp, slug } from "@/lib/format";
import { computeTotals, isKnownOffer, monthlyAfterRises, withVat } from "@/lib/pricing";
import { useHydrated, useOrder } from "@/lib/store";
import { formatAddress } from "@/lib/address";
import { ChevronLeft, ChevronRight, Close, Alert } from "../icons";
import { StepBar, type Step } from "../StepBar";
import { OrderSummaryTable } from "../OrderSummaryTable";
import { OffersModal } from "../plans/PlanModals";
import { FieldError } from "../form";

export type CheckoutStep = "your-details" | "authorisation" | "delivery" | "payment";

/**
 * Authorisation (credit check) step. Broadband: every business type, because the order can only be submitted
 * after an approved credit check (SDLC-584 R4). Digital Voice: sole traders only (screenshots 09 vs 11).
 */
export const needsCreditCheck = (businessType: string) => activeJourney() === "bb" || businessType === "Sole trader";

/** Checkout step bar (screenshots 09-16). */
export function checkoutSteps(businessType: string): { key: string; step: Step }[] {
  const s = [
    { key: "numbers", step: { label: "Numbers" } },
    { key: "your-details", step: { label: "Your details" } },
    { key: "authorisation", step: { label: "Authorisation" } },
    { key: "delivery", step: { label: "Delivery & setup" } },
    { key: "payment", step: { label: "Payment" } },
  ];
  return needsCreditCheck(businessType) ? s : s.filter((x) => x.key !== "authorisation");
}

function SecureHeader() {
  return (
    <header className="secure-header">
      <span className="secure-label">
        <svg width="16" height="18" viewBox="0 0 16 18" aria-hidden="true"><rect x="1" y="8" width="14" height="10" rx="2" fill="#5514b4" /><path d="M4 8V5a4 4 0 018 0v3" stroke="#5514b4" strokeWidth="2" fill="none" /></svg>
        Secure checkout
      </span>
      <span className="secure-product">{config.shortName}</span>
    </header>
  );
}

function VerifiedBanner() {
  const { checkout } = useOrder();
  if (!checkout.emailVerified) return null;
  return (
    <div className="verified-banner" role="status" data-testid="email-verified-banner">
      <p><strong>{checkout.email} has been verified</strong></p>
      <p className="small">Need to use a different email? <Link href={jp("/your-details")} data-testid="verify-here-link">Verify here</Link></p>
    </div>
  );
}

function OfferBox() {
  const { offerCode, set } = useOrder();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  return (
    <section className="aside-card" aria-labelledby="offer-title" data-testid="apply-offer">
      <div className="aside-head">
        <h2 id="offer-title">Apply Offer</h2>
        <button type="button" className="btn-link" onClick={() => setOpen(true)} data-testid="offers-view-all">View all (3) <ChevronRight /></button>
      </div>
      {offerCode ? (
        <p className="offer-applied" data-testid="offer-applied">
          <strong>{offerCode}</strong> applied
          <button type="button" className="btn-link" onClick={() => set({ offerCode: null })} data-testid="offer-remove">Remove</button>
        </p>
      ) : (
        <form className="offer-form" onSubmit={(e) => {
          e.preventDefault();
          // ASSUMED: only the captured code is valid; error wording not captured
          if (isKnownOffer(code)) { set({ offerCode: code.trim().toUpperCase() }); setError(""); setCode(""); }
          else setError("Sorry, this offer code isn't valid");
        }}>
          <label htmlFor="offer-code">Enter offer code</label>
          <div className="field-row">
            <input id="offer-code" value={code} onChange={(e) => setCode(e.target.value)} aria-invalid={!!error || undefined}
              aria-describedby={error ? "offer-code-error" : undefined} data-testid="field-offer-code" />
            <button type="submit" className="btn btn-primary btn-sm" data-testid="offer-apply">Apply</button>
          </div>
          <FieldError id="offer-code-error" msg={error} />
        </form>
      )}
      <OffersModal open={open} onClose={() => setOpen(false)} />
    </section>
  );
}

interface Props {
  step: CheckoutStep;
  /** id of the <form> the aside Next button submits */
  formId: string;
  nextLabel: string;
  backHref: string;
  busy?: boolean;
  asideExtra?: React.ReactNode;
  children: React.ReactNode;
}

export function CheckoutShell({ step, formId, nextLabel, backHref, busy, asideExtra, children }: Props) {
  const s = useOrder();
  const hydrated = useHydrated();
  const [cvClosed, setCvClosed] = useState(false);
  const steps = checkoutSteps(s.checkout.businessType);
  const current = steps.findIndex((x) => x.key === step);
  const totals = computeTotals({ ...s, setupType: s.checkout.setupType });
  const vat = s.vatIncluded;

  return (
    <>
      <SecureHeader />
      <main id="main">
        <StepBar steps={steps.map((x) => x.step)} current={current} />
        <div className="checkout-grid">
          <div className="checkout-main">
            {hydrated ? children : <p role="status">Loading…</p>}
          </div>
          <aside className="checkout-aside" aria-label="Order summary">
            <OfferBox />
            <section aria-labelledby="summary-title" data-testid="order-summary">
              <div className="aside-head">
                <h2 id="summary-title">Order summary</h2>
                <button type="button" role="switch" aria-checked={vat} className="switch" onClick={() => s.setVatIncluded(!vat)} data-testid="summary-vat-toggle">
                  <span className="track" aria-hidden="true" />VAT inc
                </button>
              </div>
              {hydrated && <OrderSummaryTable totals={totals} vat={vat} />}
              <div className="rises-box">
                <p><strong>Monthly payment increasing to:</strong></p>
                <p className="small">Payment will be taken on the same day each month.</p>
                {copy.priceRiseDates.map((d, i) => (
                  <details key={d} data-testid={`summary-rise-${i + 1}`}>
                    <summary>{gbp(withVat(monthlyAfterRises(totals, i + 1), vat))} on {d}</summary>
                    {/* ASSUMED explanation */}
                    <p className="small">Your package prices rise by £{config.annualPriceIncrement} per user each year on 1 April ({totals.users} {totals.users === 1 ? "user" : "users"}).</p>
                  </details>
                ))}
                <details className="small-details" data-testid="summary-price-rises-explained">
                  <summary>Price rises explained</summary>
                  <p className="small">Each year on 1 April your monthly package prices go up by a fixed £{config.annualPriceIncrement} per user (ex VAT).</p>
                </details>
              </div>
              <p className="contract"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="#5514b4" strokeWidth="1.8"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg> {config.contractMonths} months contract</p>
            </section>
            <button type="submit" form={formId} className="btn btn-primary btn-block" disabled={busy} data-testid={`step-next-${slug(nextLabel.replace(/^Next:\s*/, ""))}`}>
              {busy ? "Please wait…" : nextLabel} <ChevronRight />
            </button>
            <Link href={jp(backHref)} className="go-back" data-testid="step-back"><ChevronLeft /> Go back</Link>
            {asideExtra}
            {!cvClosed && step !== "payment" && copy.companySizeModal.notice && (
              <aside className="cv-note" aria-labelledby="cv-aside-title" data-testid="cloud-voice-notice">
                <Alert size={16} />
                <div>
                  <h3 id="cv-aside-title">{copy.companySizeModal.notice.title}</h3>
                  <p>{copy.companySizeModal.notice.body}</p>
                  <a href="#">{copy.companySizeModal.notice.link}</a>
                </div>
                <button type="button" className="icon-btn" aria-label="Dismiss notice" onClick={() => setCvClosed(true)} data-testid="cloud-voice-notice-close"><Close size={14} /></button>
              </aside>
            )}
          </aside>
        </div>
      </main>
    </>
  );
}

export { VerifiedBanner, formatAddress };

/** "Unable to check for an existing account with Webex" card (screenshots 09, 10, 13). */
export function WebexCard() {
  const { checkout } = useOrder();
  const verified = checkout.emailVerified;
  return (
    <section className="webex-card" aria-labelledby="webex-title" data-testid="webex-card">
      <div className="webex-row">
        <span className="webex-logo" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24"><circle cx="9" cy="12" r="6" fill="#00bceb" opacity="0.85" /><circle cx="15" cy="12" r="6" fill="#6a4cff" opacity="0.75" /></svg></span>
        <div>
          <h2 id="webex-title">{verified ? "Unable to check for an existing account with Webex" : "We'll check if you already have an account with Webex"}</h2>
          <p className="small">{verified
            ? "We couldn't complete the Webex check at this time. You can submit your order and we'll email you if you need to delete your existing Webex account to get started with Digital Voice for Business."
            : "If no Webex account is associated, we'll set you up automatically after you've submitted your order."}</p>
        </div>
      </div>
      <details className="small-details">
        <summary>Why do we need to check this?</summary>
        <p className="small">{/* ASSUMED */}A Webex account can only be linked to one service. We check your business email so your Digital Voice users can be set up in Webex.</p>
      </details>
    </section>
  );
}
