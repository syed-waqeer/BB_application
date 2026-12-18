"use client";
import { copy, jp } from "@/lib/journey";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { catalogue, imageFor, moreDetails, productOneOff, productsIn } from "@/lib/catalogue";
import { withBase } from "@/lib/base";
import { gbpShort, slug } from "@/lib/format";
import { useOrder } from "@/lib/store";
import type { Product } from "@/lib/types";
import { Header } from "../Header";
import { StepBar, PRE_CHECKOUT_STEPS } from "../StepBar";
import { StickyFooter } from "../StickyFooter";
import { Modal } from "../Modal";
import { QuantityStepper } from "../QuantityStepper";
import { Chat, ChevronLeft, Gift, Info, Tick } from "../icons";
import { OffersModal } from "../plans/PlanModals";


/** Screen 6: "Choose devices" (screenshot 06). */
export function DevicesScreen() {
  const router = useRouter();
  // Tabs = catalogue Equipment sub-categories (DV: Phones/Headsets/Peripherals, as in screenshot 06)
  const TABS = copy.devicesPage.tabs; // tab order from the screenshots (DV 06: Phones, Headsets, Peripherals)
  const { devices, setDeviceQty } = useOrder();
  const [tab, setTab] = useState(TABS[0]);
  const [details, setDetails] = useState<Product | null>(null);
  const [offersOpen, setOffersOpen] = useState(false);
  const [chargesOpen, setChargesOpen] = useState(false);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const products = productsIn("Equipment", tab);
  const hasPhone = productsIn("Equipment", "Phones").some((p) => devices[p.type]) && !!catalogue.addOnsDetails.phone.description.plaintext;

  const onKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    const n = (i + d + TABS.length) % TABS.length;
    setTab(TABS[n]);
    refs.current[n]?.focus();
  };

  return (
    <>
      <Header />
      <main id="main">
        <StepBar steps={PRE_CHECKOUT_STEPS} current={2} />
        <div className="container">
          <Link href={jp("/add-ons")} className="back-link" data-testid="step-back"><ChevronLeft /> Back</Link>
          <div className="toolbar" style={{ marginBottom: 12 }}>
            <div>
              <h1 className="page-title tight">{copy.devicesPage.title}</h1>
              <p className="page-intro" style={{ marginBottom: 0 }}>{copy.devicesPage.intro}</p>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => setOffersOpen(true)} data-testid="devices-view-offers"><Gift /> View 3 offers</button>
          </div>

          <aside className="notice" style={{ marginTop: 8 }} aria-labelledby="multi-title" data-testid="devices-multi-address-notice">
            <Info size={16} />
            <div>
              <h2 id="multi-title" style={{ fontSize: 15, fontWeight: 600, marginBottom: 2 }}>Do you want to deliver devices to multiple addresses?</h2>
              <p style={{ fontSize: 12, marginBottom: 4 }}>You can send devices to more than one address. Extra charges will apply.</p>
              <button type="button" className="btn-link" style={{ fontSize: 12 }} onClick={() => setChargesOpen(true)} data-testid="devices-view-charges">View charges</button>
            </div>
          </aside>

          <div className="line-tabs" role="tablist" aria-label="Device types">
            {TABS.map((t, i) => (
              <button key={t} ref={(el) => { refs.current[i] = el; }} type="button" role="tab" id={`devices-tab-${slug(t)}`}
                aria-selected={tab === t} aria-controls="devices-panel" tabIndex={tab === t ? 0 : -1}
                onClick={() => setTab(t)} onKeyDown={(e) => onKey(e, i)} data-testid={`devices-tab-${slug(t)}`}>
                {t} ({productsIn("Equipment", t).length})
              </button>
            ))}
          </div>

          {hasPhone && (
            // Copy from catalogue addOnsDetails.phone; placement ASSUMED
            <p className="info-note" data-testid="devices-psu-note"><Info size={18} /> {catalogue.addOnsDetails.phone.description.plaintext}</p>
          )}

          <div id="devices-panel" role="tabpanel" aria-labelledby={`devices-tab-${slug(tab)}`} className="device-grid">
            {products.map((p, i) => {
              const id = slug(p.type);
              const qty = devices[p.type] ?? 0;
              const img = imageFor(p.type);
              return (
                <article key={p.type} className={`device-card${qty ? " selected" : ""}`} aria-labelledby={`device-${id}-title`} data-testid={`device-card-${id}`}>
                  <div className="device-img">
                    {img ? <Image src={withBase(img)} alt={p.type} width={120} height={96} sizes="120px" loading={i < 3 ? "eager" : "lazy"}
                        style={{ objectFit: "contain", width: "auto", height: "auto", maxWidth: "100%", maxHeight: "100%" }} />
                      : <span className="hint">Image not available</span>}
                  </div>
                  <h2 id={`device-${id}-title`} className="device-name">{p.type}</h2>
                  <p className="device-desc">{p.description}</p>
                  <button type="button" className="see-more" onClick={() => setDetails(p)} aria-label={`See more details about ${p.type}`} data-testid={`device-details-${id}`}>
                    See more details
                  </button>
                  <div className="device-foot">
                    {qty ? (
                      // ASSUMED: after "Add" the button becomes a quantity stepper
                      <QuantityStepper value={qty} onChange={(n) => setDeviceQty(p.type, n)} label={`${p.type} quantity`} testId={`device-qty-${id}`} />
                    ) : (
                      <button type="button" className="btn btn-secondary device-add" onClick={() => setDeviceQty(p.type, 1)}
                        aria-label={`Add ${p.type}`} data-testid={`device-add-${id}`}>Add</button>
                    )}
                    <p className="device-price" data-testid={`device-price-${id}`}><strong>{gbpShort(productOneOff(p))}</strong><span>per item</span></p>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </main>

      <StickyFooter nextLabel="Next: Numbers" nextTestId="step-next-numbers" onNext={() => router.push(jp("/numbers"))} />
      <button type="button" className="chat-launcher" aria-label="Chat with us" data-testid="chat-launcher"><Chat /></button>

      <Modal open={!!details} onClose={() => setDetails(null)} title={details?.type ?? ""} testId="device-details-modal">
        {details && (() => {
          const d = moreDetails(details.type)?.moreDetails ?? moreDetails(`${details.type} `)?.moreDetails;
          return (
            <>
              <p style={{ marginBottom: 12 }}>{d?.featuresSummary.text ?? details.description}</p>
              {d?.featuresList.map((l) => (
                <section key={l.featuresListHeading.text}>
                  <h3 style={{ fontSize: 15 }}>{l.featuresListHeading.text}</h3>
                  <ul className="feature-modal-list">
                    {l.featureListItems.map((it) => <li key={it.description.text}><Tick /><span>{it.heading && <strong>{it.heading.text}: </strong>}{it.description.text}</span></li>)}
                  </ul>
                </section>
              ))}
            </>
          );
        })()}
      </Modal>
      {/* Charges from catalogue.equipmentPrices; pop-up layout ASSUMED */}
      <Modal open={chargesOpen} onClose={() => setChargesOpen(false)} title="Delivery charges" testId="delivery-charges-modal">
        <table className="summary-table">
          <caption className="visually-hidden">Delivery charges per location</caption>
          <thead><tr><th scope="col">Devices per location</th><th scope="col" className="num">Charge per location</th></tr></thead>
          <tbody>
            {[...catalogue.equipmentPrices].sort((a, b) => +a.attributes.minQuantity - +b.attributes.minQuantity).map((p) => (
              <tr key={p.attributes.minQuantity}>
                <td>{+p.attributes.maxQuantity > 9999 ? `${p.attributes.minQuantity}+` : `${p.attributes.minQuantity} to ${p.attributes.maxQuantity}`}</td>
                <td className="num">£{p.oneOffPrice.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Modal>
      <OffersModal open={offersOpen} onClose={() => setOffersOpen(false)} />
    </>
  );
}
