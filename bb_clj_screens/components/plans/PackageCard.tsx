"use client";
import { copy } from "@/lib/journey";
import { gbp, slug } from "@/lib/format";
import { planMonthlyPrice } from "@/lib/catalogue";
import { priceAfterRises } from "@/lib/pricing";
import type { PlanType } from "@/lib/types";
import { QuantityStepper } from "../QuantityStepper";
import { AppIcon, Features, Info, Tick } from "../icons";

interface Props {
  type: PlanType;
  qty: number;
  max: number;
  onQty: (n: number) => void;
  onViewFeatures: () => void;
}

export function PackageCard({ type, qty, max, onQty, onViewFeatures }: Props) {
  type Card = { tag: string; summary: string; lead: string | null; bullets: string[]; showsAdditionalNumbersNote: boolean; apps: string[] };
  const card = (copy.packageCards as unknown as Record<string, Card>)[type];
  const p = copy.packagesPage;
  const id = slug(type);
  const headingId = `package-${id}-title`;

  return (
    <article className="package-card" aria-labelledby={headingId} data-testid={`package-card-${id}`}>
      <div className="package-head">
        <h2 id={headingId} className="package-name">{type}</h2>
        <span className="package-tag">{card.tag}</span>
      </div>
      <p className="package-summary">{card.summary}</p>

      <div className="package-features">
        <ul className="feature-list">
          {card.lead && (
            <li><Tick /><span><strong className="lead">{card.lead}</strong> plus:</span></li>
          )}
          {card.bullets.map((b) => (
            <li key={b}><Tick /><span>{b}</span></li>
          ))}
        </ul>
        {card.showsAdditionalNumbersNote && (
          <div className="extra-note">
            {p.additionalNumbersNote}
            {/* ASSUMED: tooltip text (not captured) */}
            <button type="button" className="icon-btn" aria-label={`More about additional numbers for ${type}`}
              title="Features such as hunt groups and auto attendant need an additional number each."
              data-testid={`package-additional-numbers-info-${id}`}>
              <Info />
            </button>
          </div>
        )}
      </div>

      <div className="apps-box">
        <h3>{p.includedApps}</h3>
        <ul aria-label={`Apps included with ${type}`}>
          {card.apps.map((a) => (
            <li key={a} className="app-chip" data-testid={`package-app-${id}-${slug(a)}`}>
              <AppIcon /> {a}
              <button type="button" className="icon-btn" aria-label={`About ${a}`} title={a}
                data-testid={`package-app-info-${id}-${slug(a)}`}>
                <Info size={12} />
              </button>
            </li>
          ))}
        </ul>
      </div>

      <button type="button" className="btn-link view-features" onClick={onViewFeatures}
        aria-label={`View all features of ${type}`} data-testid={`package-view-features-${id}`}>
        <Features /> {p.viewAllFeatures}
      </button>

      <div className="price-block">
        <p className="price" data-testid={`package-price-${id}`}>{gbp(planMonthlyPrice(type))}</p>
        <p className="price-sub">{p.perUserMonth}</p>
        <QuantityStepper value={qty} onChange={onQty} max={max} label={`${type} users`} testId={`package-qty-${id}`} />
        <dl className="rises" data-testid={`package-rises-${id}`}>
          <dt>Monthly bill<br />increases to:</dt>
          {copy.priceRiseDates.map((d, i) => (
            <dd key={d}><strong>{gbp(priceAfterRises(type, i + 1))}</strong> / user on {d}</dd>
          ))}
        </dl>
      </div>
    </article>
  );
}
