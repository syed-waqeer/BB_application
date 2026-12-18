"use client";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { useEffect, useState } from "react";
import { activeJourney, journeyData, type JourneyId } from "./journey";
import type { CompanySize, PlanType } from "./types";
import type { Address } from "./address";

/** Everything captured on the checkout screens (Your details -> Payment). */
export interface CheckoutForm {
  email: string;
  emailVerified: boolean;
  businessType: string;
  tradingName: string;
  businessAddress: Address | null;
  title: string;
  firstName: string;
  lastName: string;
  phone: string;
  phone2: string;
  emergencyName: string;
  emergencyMode: "same" | "new" | "";
  emergencyAddress: Address | null;
  marketing: string[];
  dob: string;
  homeMode: "same" | "new" | "";
  homeAddress: Address | null;
  over3Years: "yes" | "no" | "";
  previousAddress: Address | null;
  creditConsent: boolean;
  multiDelivery: boolean;
  deliveryMode: "same" | "new" | "";
  deliveryAddress: Address | null;
  setupType: string; // "" | "self" | expert setup product name
  appointmentSlot: string; // slotId
  signatory: "sole" | "multiple" | "";
  billingMode: "same" | "new" | "";
  billingAddress: Address | null;
  startDate: string; // yyyy-mm-dd
  terms: boolean;
}

export interface OrderResult {
  orderId: string;
  orderStatus: string;
  orderReferenceNumber: string;
}

export interface OrderState {
  companySize: CompanySize | null;
  packages: Record<PlanType, number>;
  additionalNumbers: number;
  internationalBundle: string | null;
  vatIncluded: boolean;
  addOns: Record<string, number>;
  devices: Record<string, number>;
  keepNumbers: "yes" | "no" | "";
  areaCode: string; // "LLANDRINDOD WELLS (01597)"
  additionalAreaCode: string;
  directory: string;
  checkout: CheckoutForm;
  offerCode: string | null;
  cartId: string | null;
  /** Requests sent to the local /order/api/* routes, shown on the confirmation screen. */
  sent: Record<string, unknown>;
  /** Integration ids for the BB Customer Led Journey (basket key, order id, accounts, ...). See lib/bbClj.ts */
  integration: Record<string, unknown>;
  result: OrderResult | null;

  set: (patch: Partial<Omit<OrderState, "set" | "setCheckout" | "setPackageQty" | "setAddOnQty" | "setDeviceQty" | "reset">>) => void;
  setCheckout: (patch: Partial<CheckoutForm>) => void;
  setPackageQty: (t: PlanType, q: number) => void;
  setAddOnQty: (name: string, q: number) => void;
  setDeviceQty: (name: string, q: number) => void;
  reset: () => void;
  // Convenience setters kept for existing components
  setCompanySize: (s: CompanySize) => void;
  setAdditionalNumbers: (n: number) => void;
  setInternationalBundle: (id: string | null) => void;
  setVatIncluded: (v: boolean) => void;
}

const emptyCheckout = (): CheckoutForm => ({
  email: "", emailVerified: false, businessType: "", tradingName: "", businessAddress: null,
  title: "", firstName: "", lastName: "", phone: "", phone2: "",
  emergencyName: "", emergencyMode: "same", emergencyAddress: null, marketing: [],
  dob: "", homeMode: "", homeAddress: null, over3Years: "", previousAddress: null, creditConsent: false,
  multiDelivery: false, deliveryMode: "", deliveryAddress: null, setupType: "", appointmentSlot: "",
  signatory: "", billingMode: "", billingAddress: null, startDate: "", terms: false,
});

const initial = (j: JourneyId) => ({
  companySize: null as CompanySize | null,
  // ASSUMED: screenshot 03 shows Essential = 1 straight after the company-size modal.
  packages: { ...(journeyData(j).assumed.defaultPackageQuantities as Record<PlanType, number>) },
  additionalNumbers: 0,
  internationalBundle: null as string | null,
  vatIncluded: false,
  addOns: {} as Record<string, number>,
  devices: {} as Record<string, number>,
  keepNumbers: "" as const,
  areaCode: "",
  additionalAreaCode: "",
  directory: "",
  checkout: emptyCheckout(),
  offerCode: null as string | null,
  cartId: null as string | null,
  sent: {} as Record<string, unknown>,
  integration: {} as Record<string, unknown>,
  result: null as OrderResult | null,
});

const setQty = (map: Record<string, number>, name: string, q: number) => {
  const next = { ...map };
  if (q > 0) next[name] = q;
  else delete next[name];
  return next;
};

/** One persisted store PER journey (sessionStorage keys "order-dv" / "order-bb"), so baskets never mix. */
const makeStore = (j: JourneyId) => create<OrderState>()(
  persist(
    (set) => ({
      ...initial(j),
      set: (patch) => set(patch),
      setCheckout: (patch) => set((s) => ({ checkout: { ...s.checkout, ...patch } })),
      setPackageQty: (t, q) => set((s) => ({ packages: { ...s.packages, [t]: Math.max(0, q) } })),
      setAddOnQty: (name, q) => set((s) => ({ addOns: setQty(s.addOns, name, q) })),
      setDeviceQty: (name, q) => set((s) => ({ devices: setQty(s.devices, name, q) })),
      reset: () => set(initial(j)),
      setCompanySize: (companySize) => set({ companySize }),
      setAdditionalNumbers: (n) => set({ additionalNumbers: Math.max(0, n) }),
      setInternationalBundle: (internationalBundle) => set({ internationalBundle }),
      setVatIncluded: (vatIncluded) => set({ vatIncluded }),
    }),
    { name: `order-${j}`, version: 3, storage: createJSONStorage(() => sessionStorage) },
  ),
);

const stores = { dv: makeStore("dv"), bb: makeStore("bb") };
const current = () => stores[activeJourney()];

/** Hook + static API for the ACTIVE journey's store (same call sites as a normal zustand store). */
export const useOrder = Object.assign(
  () => current()(),
  {
    getState: () => current().getState(),
    persist: {
      hasHydrated: () => current().persist.hasHydrated(),
      onFinishHydration: (fn: (s: OrderState) => void) => current().persist.onFinishHydration(fn),
    },
  },
);

/** True once persisted state has loaded on the client (avoids hydration mismatches and modal flashes). */
export function useHydrated() {
  const [h, setH] = useState(false);
  useEffect(() => {
    if (useOrder.persist.hasHydrated()) setH(true);
    return useOrder.persist.onFinishHydration(() => setH(true));
  }, []);
  return h;
}
