"use client";
import { assumed, copy } from "@/lib/journey";
import { useState } from "react";
import { gbp, slug } from "@/lib/format";
import { moreDetails, productMonthly } from "@/lib/catalogue";
import type { Product } from "@/lib/types";
import { Modal } from "../Modal";
import { QuantityStepper } from "../QuantityStepper";
import { Info, Tick } from "../icons";

interface Props {
  product: Product | null;
  eligible: number;
  currentQty: number;
  onSave: (qty: number) => void;
  onClose: () => void;
}

/**
 * ASSUMED: the "View options" pop-up (no screenshot). Content comes from the catalogue:
 * product description, price and, for Webex, the moreDetailsModalData feature list.
 */
export function AddOnOptionsModal({ product, eligible, currentQty, onSave, onClose }: Props) {
  const [qty, setQty] = useState(Math.max(1, Math.min(currentQty || 1, eligible)));
  if (!product) return <Modal open={false} onClose={onClose} title="" testId="addon-options-modal">{null}</Modal>;

  const id = slug(product.type);
  const details = moreDetails(product.type)?.moreDetails;
  const eligibleFor = (assumed.addOnEligibility as unknown as Record<string, string[]>)[product.type] ?? [];

  return (
    <Modal open onClose={onClose} title={product.type} testId="addon-options-modal"
      actions={eligible > 0 ? (
        <>
          {currentQty > 0 && (
            <button type="button" className="btn btn-secondary" onClick={() => onSave(0)} data-testid="addon-options-remove">Remove</button>
          )}
          <button type="button" className="btn btn-primary" onClick={() => onSave(qty)} data-testid="addon-options-save">
            {currentQty > 0 ? "Update basket" : "Add to basket"}
          </button>
        </>
      ) : (
        <button type="button" className="btn btn-primary" onClick={onClose} data-testid="addon-options-ok">OK</button>
      )}>
      <p style={{ marginBottom: 12 }}>{details?.featuresSummary.text ?? product.description ?? (copy.addOnsPage.cards as Record<string, { tagline: string }>)[product.type]?.tagline}</p>
      {details?.featuresList.map((l) => (
        <section key={l.featuresListHeading.text}>
          <h3 style={{ fontSize: 15 }}>{l.featuresListHeading.text}</h3>
          <ul className="feature-modal-list">
            {l.featureListItems.map((it) => (
              <li key={it.description.text}><Tick /><span>{it.heading && <strong>{it.heading.text}: </strong>}{it.description.text}</span></li>
            ))}
          </ul>
        </section>
      ))}
      <p style={{ fontWeight: 600 }} data-testid="addon-options-price">{gbp(productMonthly(product))} {copy.addOnsPage.perUserMonth}</p>

      {eligible > 0 ? (
        <div style={{ marginTop: 12 }}>
          <p id={`addon-${id}-qty-hint`} style={{ fontSize: 13, color: "var(--mut)" }}>
            Available for up to {eligible} {eligible === 1 ? "user" : "users"} on {eligibleFor.join(" or ")} packages.
          </p>
          <QuantityStepper value={qty} onChange={setQty} min={1} max={eligible} label={`${product.type} users`} testId={`addon-qty-${id}`} />
        </div>
      ) : (
        <p className="error-banner" style={{ color: "var(--ink)", background: "var(--grey-bg)" }} data-testid="addon-options-unavailable">
          <Info size={16} /> {copy.addOnsPage.notAvailableEssential}. Add {eligibleFor.join(" or ")} users on the Packages step to choose this add-on.
        </p>
      )}
    </Modal>
  );
}
