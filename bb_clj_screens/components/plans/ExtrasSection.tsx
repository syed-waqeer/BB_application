"use client";
import { assumed, copy } from "@/lib/journey";
import Image from "next/image";
import { useState } from "react";
import { additionalNumberPrice, imageFor } from "@/lib/catalogue";
import { withBase } from "@/lib/base";
import { gbp } from "@/lib/format";
import { useOrder } from "@/lib/store";
import { Info } from "../icons";
import { Modal } from "../Modal";
import { QuantityStepper } from "../QuantityStepper";

/** "Additional numbers" + "Need international calling?" (screenshots 03-04). */
export function ExtrasSection() {
  const { additionalNumbers, setAdditionalNumbers, internationalBundle, setInternationalBundle } = useOrder();
  const [showNumbers, setShowNumbers] = useState(additionalNumbers > 0);
  const [intlOpen, setIntlOpen] = useState(false);
  const [intlChoice, setIntlChoice] = useState<string | null>(internationalBundle);
  const a = copy.extras.additionalNumbers;
  const i = copy.extras.international;
  const lowest = Math.min(...assumed.internationalBundles.map((b) => b.monthly));

  return (
    <section className="extras" aria-label="Extras">
      <article className="extra-card" aria-labelledby="extra-numbers-title" data-testid="extra-additional-numbers">
        <Image className="ex-img" src={withBase(imageFor("Additional Number Icon")!)} alt="" width={60} height={60} />
        <div>
          <h2 id="extra-numbers-title">{a.title}</h2>
          <p>{a.body}</p>
          <div className="extra-links">
            {/* ASSUMED: "Learn more" content not captured */}
            <button type="button" className="btn-link" data-testid="extra-additional-numbers-learn-more"><Info size={16} /> {a.learnMore}</button>
          </div>
        </div>
        <div className="extra-price">
          <strong data-testid="extra-additional-numbers-price">{gbp(additionalNumberPrice())}</strong>
          {a.priceSuffix}
          {showNumbers ? (
            // ASSUMED: after "Buy additional numbers" a quantity stepper appears (no screenshot).
            <QuantityStepper value={additionalNumbers} onChange={setAdditionalNumbers} label="Additional numbers"
              testId="extra-additional-numbers-qty" />
          ) : (
            <button type="button" className="btn btn-secondary btn-sm" data-testid="extra-additional-numbers-buy"
              onClick={() => { setShowNumbers(true); setAdditionalNumbers(1); }}>
              {a.cta}
            </button>
          )}
        </div>
      </article>

      <article className="extra-card" aria-labelledby="extra-intl-title" data-testid="extra-international">
        <Image className="ex-img" src={withBase(imageFor("International Calling Icon")!)} alt="" width={60} height={60} />
        <div>
          <h2 id="extra-intl-title">{i.title}</h2>
          <p>{i.body}</p>
          <div className="extra-links">
            <button type="button" className="btn-link" data-testid="extra-international-learn-more"><Info size={16} /> {i.learnMore}</button>
            <button type="button" className="btn-link" data-testid="extra-international-countries">{i.countries}</button>
          </div>
        </div>
        <div className="extra-price">
          {i.pricePrefix}
          <strong data-testid="extra-international-price">{gbp(lowest)}</strong>
          {i.priceSuffix}
          {internationalBundle && (
            <p data-testid="extra-international-selected" style={{ color: "var(--ok)", fontWeight: 600, marginTop: 4 }}>
              {internationalBundle} minutes added
            </p>
          )}
          <button type="button" className="btn btn-secondary btn-sm" data-testid="extra-international-buy"
            onClick={() => { setIntlChoice(internationalBundle); setIntlOpen(true); }}>
            {internationalBundle ? "Change international minutes" : i.cta}
          </button>
        </div>
      </article>

      {/* ASSUMED: bundle picker and its prices (only "Starts from £10.00" is captured). */}
      <Modal open={intlOpen} onClose={() => setIntlOpen(false)} title="International minutes" testId="international-modal"
        actions={<>
          {internationalBundle && (
            <button type="button" className="btn btn-secondary" data-testid="international-remove"
              onClick={() => { setInternationalBundle(null); setIntlOpen(false); }}>Remove</button>
          )}
          <button type="button" className="btn btn-primary" data-testid="international-save" disabled={!intlChoice}
            onClick={() => { setInternationalBundle(intlChoice); setIntlOpen(false); }}>Add to order</button>
        </>}>
        <fieldset>
          <legend style={{ marginBottom: 8, padding: 0 }}>{i.body}</legend>
          {assumed.internationalBundles.map((b) => (
            <label key={b.id} className="radio" htmlFor={`intl-${b.id}`}>
              <input type="radio" id={`intl-${b.id}`} name="intl" value={b.id} checked={intlChoice === b.id}
                onChange={() => setIntlChoice(b.id)} data-testid={`international-option-${b.id}`} />
              {b.label}: {gbp(b.monthly)} / month (ex VAT)
            </label>
          ))}
        </fieldset>
      </Modal>
    </section>
  );
}
