"use client";
import { assumed, copy } from "@/lib/journey";
import { gbp, slug } from "@/lib/format";
import { productMonthly } from "@/lib/catalogue";
import type { Product } from "@/lib/types";
import { AddOnIcon } from "./AddOnIcon";

type CardCopy = Record<string, { tagline: string; footnote: string | null }>;

interface Props {
  product: Product;
  /** Users in the order who may take this add-on (0 = greyed out, as in screenshot 05). */
  eligible: number;
  qty: number;
  onViewOptions: () => void;
}

export function AddOnCard({ product, eligible, qty, onViewOptions }: Props) {
  const id = slug(product.type);
  const cards: CardCopy = { ...(assumed.addOnCards as CardCopy), ...(copy.addOnsPage.cards as CardCopy) };
  const card = cards[product.type];
  const p = copy.addOnsPage;
  const unavailable = eligible === 0;

  return (
    <article className={`addon-card${unavailable ? " unavailable" : ""}`} aria-labelledby={`addon-${id}-title`}
      data-testid={`addon-card-${id}`} data-available={!unavailable}>
      <div className="addon-row">
        <AddOnIcon name={product.type} />
        <div className="addon-text">
          <h3 id={`addon-${id}-title`}>{product.type}</h3>
          <p>{card?.tagline ?? product.description}</p>
        </div>
        <div className="addon-meta">
          {unavailable && (
            <span className="badge-grey" data-testid={`addon-unavailable-${id}`}>{p.notAvailableEssential}</span>
          )}
          {qty > 0 && !unavailable && (
            // ASSUMED: "added" state (not captured)
            <span className="badge-ok" data-testid={`addon-added-${id}`}>Added: {qty} {qty === 1 ? "user" : "users"}</span>
          )}
          <span className="addon-price" data-testid={`addon-price-${id}`}>
            <strong>{gbp(productMonthly(product))}</strong> {p.perUserMonth}
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onViewOptions}
            aria-label={`${p.viewOptions} for ${product.type}`} data-testid={`addon-view-options-${id}`}>
            {p.viewOptions}
          </button>
        </div>
      </div>
      {card?.footnote && <p className="addon-footnote">{card.footnote}</p>}
    </article>
  );
}
