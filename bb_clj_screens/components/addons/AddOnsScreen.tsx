"use client";
import { copy, jp } from "@/lib/journey";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { catalogue, planTypes, productsIn } from "@/lib/catalogue";
import { slug } from "@/lib/format";
import { effectiveAddOnQty, eligibleUsers } from "@/lib/pricing";
import { useOrder } from "@/lib/store";
import type { Product } from "@/lib/types";
import { Header } from "../Header";
import { StepBar, PRE_CHECKOUT_STEPS } from "../StepBar";
import { StickyFooter } from "../StickyFooter";
import { Chat, ChevronLeft, Gift, Info } from "../icons";
import { OffersModal } from "../plans/PlanModals";
import { Faqs } from "../plans/Faqs";
import { AddOnCard } from "./AddOnCard";
import { AddOnOptionsModal } from "./AddOnOptionsModal";

const ALL = "all";

/** Screen 5: "Choose add-ons" (screenshot 05). */
export function AddOnsScreen() {
  const router = useRouter();
  const { packages, addOns, setAddOnQty } = useOrder();
  const [tab, setTab] = useState(ALL);
  const [optionsFor, setOptionsFor] = useState<Product | null>(null);
  const [offersOpen, setOffersOpen] = useState(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const p = copy.addOnsPage;

  const apps = productsIn("Applications");
  // ASSUMED: Webex Basic is only offered when there are Enhanced users (included for Extra; not shown for Essential in screenshot 05).
  const listed = (name: string) => name !== "Webex Basic" || packages.Enhanced > 0;
  const groups = p.groups
    .map((g) => ({ name: g.name, id: slug(g.name), products: g.products.filter(listed).map((n) => apps.find((a) => a.type === n)).filter((x): x is Product => !!x) }))
    .filter((g) => g.products.length > 0);
  const total = groups.reduce((n, g) => n + g.products.length, 0);
  const tabs = [{ id: ALL, label: `${p.allTab} (${total})` }, ...groups.map((g) => ({ id: g.id, label: `${g.name} (${g.products.length})` }))];
  const shown = tab === ALL ? groups : groups.filter((g) => g.id === tab);

  const onTabKey = (e: React.KeyboardEvent, i: number) => {
    const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!dir) return;
    const n = (i + dir + tabs.length) % tabs.length;
    setTab(tabs[n].id);
    tabRefs.current[n]?.focus();
  };

  return (
    <>
      <Header />
      <main id="main">
        <StepBar steps={PRE_CHECKOUT_STEPS} current={1} />
        <div className="container">
          <Link href={jp("/plans")} className="back-link" data-testid="step-back">
            <ChevronLeft /> {p.back}
          </Link>
          <h1 className="page-title tight">{catalogue.addOnsDetails.title}</h1>
          <p className="page-intro">{p.intro}</p>

          <div className="toolbar">
            <div className="pill-tabs" role="tablist" aria-label="Add-on categories">
              {tabs.map((t, i) => (
                <button key={t.id} ref={(el) => { tabRefs.current[i] = el; }} type="button" role="tab"
                  id={`addons-tab-${t.id}`} aria-selected={tab === t.id} aria-controls="addons-panel"
                  tabIndex={tab === t.id ? 0 : -1} onClick={() => setTab(t.id)} onKeyDown={(e) => onTabKey(e, i)}
                  data-testid={`addons-tab-${t.id}`}>
                  {t.label}
                </button>
              ))}
            </div>
            <button type="button" className="btn btn-primary" onClick={() => setOffersOpen(true)} data-testid="addons-view-offers">
              <Gift /> {copy.packagesPage.viewOffers}
            </button>
          </div>

          {!!catalogue.addOnsDetails.webExBasicsForExtra.description.plaintext && planTypes().slice(1).some((t) => packages[t] > 0) && (
            // Copy from catalogue addOnsDetails.webExBasicsForExtra; placement ASSUMED (Essential-only screenshot).
            <p className="info-note" data-testid="addons-webex-note">
              <Info size={18} /> {catalogue.addOnsDetails.webExBasicsForExtra.description.plaintext}
            </p>
          )}
          <div id="addons-panel" role="tabpanel" aria-labelledby={`addons-tab-${tab}`} data-testid="addons-panel">
            {shown.map((g) => (
              <section key={g.id} aria-labelledby={`addons-group-${g.id}`} className="addon-group" data-testid={`addons-group-${g.id}`}>
                <h2 id={`addons-group-${g.id}`}>{g.name}</h2>
                {g.products.map((prod) => (
                  <AddOnCard key={prod.type} product={prod} eligible={eligibleUsers(prod.type, packages)}
                    qty={effectiveAddOnQty(prod.type, addOns[prod.type] ?? 0, packages)} onViewOptions={() => setOptionsFor(prod)} />
                ))}
              </section>
            ))}
          </div>

          <Faqs questions={p.faqQuestions} testIdPrefix="addons-faq" />
        </div>
      </main>

      <StickyFooter nextLabel={p.next} nextTestId="step-next-devices" onNext={() => router.push(jp("/devices"))} />
      <button type="button" className="chat-launcher" aria-label="Chat with us" data-testid="chat-launcher"><Chat /></button>

      <AddOnOptionsModal
        key={optionsFor?.type ?? "none"}
        product={optionsFor}
        eligible={optionsFor ? eligibleUsers(optionsFor.type, packages) : 0}
        currentQty={optionsFor ? effectiveAddOnQty(optionsFor.type, addOns[optionsFor.type] ?? 0, packages) : 0}
        onClose={() => setOptionsFor(null)}
        onSave={(q) => { if (optionsFor) setAddOnQty(optionsFor.type, q); setOptionsFor(null); }}
      />
      <OffersModal open={offersOpen} onClose={() => setOffersOpen(false)} />
    </>
  );
}
