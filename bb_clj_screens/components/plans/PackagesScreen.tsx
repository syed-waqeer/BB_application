"use client";
import { activeJourney, assumed, copy, jp } from "@/lib/journey";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useHydrated, useOrder } from "@/lib/store";
import { totalUsers } from "@/lib/pricing";
import { planTypes } from "@/lib/catalogue";
import type { PlanType } from "@/lib/types";
import { Header } from "../Header";
import { StepBar, PRE_CHECKOUT_STEPS } from "../StepBar";
import { StickyFooter } from "../StickyFooter";
import { Alert, Chat, Compare, Gift, Pencil } from "../icons";
import { CompanySizeModal } from "./CompanySizeModal";
import { PackageCard } from "./PackageCard";
import { ComparePackagesModal, OffersModal, PlanFeaturesModal } from "./PlanModals";
import { ExtrasSection } from "./ExtrasSection";
import { Faqs } from "./Faqs";

/** Screens 1-4: company-size modal over the Packages page. */
export function PackagesScreen() {
  const router = useRouter();
  const hydrated = useHydrated();
  const { companySize, setCompanySize, packages, setPackageQty } = useOrder();
  const [editingSize, setEditingSize] = useState(false);
  const [featuresFor, setFeaturesFor] = useState<PlanType | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [offersOpen, setOffersOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const p = copy.packagesPage;

  const users = totalUsers(packages);
  // ASSUMED: "1-10 employees" caps total users at 10 (not stated in the source).
  const maxUsers = companySize ? (assumed.maxUsersBySize as Record<string, number>)[companySize] : 10;
  const sizeLabel = copy.companySizeModal.options.find((o) => o.value === companySize)?.label;

  const next = () => {
    // ASSUMED: at least one user must be selected (error copy not captured).
    if (users < 1) return setError("Please add at least one user to a package.");
    router.push(jp("/add-ons"));
  };

  return (
    <>
      <Header />
      <main id="main">
        <StepBar steps={PRE_CHECKOUT_STEPS} current={0} />
        <div className="container">
          <h1 className="page-title">{p.title}</h1>
          <p className="page-intro">{p.intro}</p>
          {/* SDLC-584 R1: the available discount is shown with the catalogue, before checkout */}
          {activeJourney() === "bb" && (
            <div className="offer-card offer-banner" data-testid="packages-offer">
              <h3><Gift size={16} /> Available discount: {copy.offer.title}</h3>
              <p>{copy.offer.text}. Enter code <strong>{copy.offer.code}</strong> at checkout to apply it.</p>
            </div>
          )}

          <div className="toolbar">
            <button type="button" className="chip-btn" onClick={() => setEditingSize(true)}
              aria-label={`Company size: ${sizeLabel ?? "not set"}. Change company size`} data-testid="company-size-edit">
              <strong>{p.companySizeLabel}</strong>
              <span data-testid="company-size-value">{sizeLabel ?? ""}</span>
              <Pencil />
            </button>
            <div className="toolbar-right">
              <button type="button" className="btn btn-primary" onClick={() => setOffersOpen(true)} data-testid="packages-view-offers">
                <Gift /> {p.viewOffers}
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setCompareOpen(true)} data-testid="packages-compare">
                <Compare /> {p.comparePackages}
              </button>
            </div>
          </div>

          <div className="package-grid">
            {planTypes().map((t) => (
              <PackageCard key={t} type={t} qty={packages[t]}
                max={packages[t] + Math.max(0, maxUsers - users)}
                onQty={(n) => { setPackageQty(t, n); setError(null); }}
                onViewFeatures={() => setFeaturesFor(t)} />
            ))}
          </div>
          <p className="visually-hidden" aria-live="polite" data-testid="packages-total-users">
            {users} {users === 1 ? "user" : "users"} selected
          </p>
          {error && (
            <p className="error-banner" role="alert" data-testid="packages-error"><Alert size={16} /> {error}</p>
          )}

          <ExtrasSection />
          <Faqs />
        </div>
      </main>

      <StickyFooter nextLabel="Next: Add-ons" nextTestId="step-next-addons" onNext={next} />
      {/* ASSUMED: chat launcher is visual only */}
      <button type="button" className="chat-launcher" aria-label="Chat with us" data-testid="chat-launcher"><Chat /></button>

      {hydrated && (
        <CompanySizeModal
          key={editingSize ? "edit" : "first"}
          open={!companySize || editingSize}
          initial={companySize}
          dismissible={!!companySize}
          onClose={() => setEditingSize(false)}
          onSave={(s) => { setCompanySize(s); setEditingSize(false); }}
        />
      )}
      <PlanFeaturesModal type={featuresFor} onClose={() => setFeaturesFor(null)} />
      <ComparePackagesModal open={compareOpen} onClose={() => setCompareOpen(false)} />
      <OffersModal open={offersOpen} onClose={() => setOffersOpen(false)} />
    </>
  );
}
