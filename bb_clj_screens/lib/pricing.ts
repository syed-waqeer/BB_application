import { assumed, copy, config } from "./journey";
import { catalogue, planTypes, planMonthlyPrice, additionalNumberPrice, findProduct, productMonthly, productOneOff } from "./catalogue";
import type { PlanType } from "./types";

export const vatRate = () => assumed.vatRate; // ASSUMED: standard UK VAT 20%

/** DV: captured cart annualPriceIncrement "1"; BB: "+£4 a month each 1 April" (screenshots). Per user, each 1 April. */
export const annualIncrement = () => config.annualPriceIncrement;
export const contractMonths = () => config.contractMonths;

export interface PricedState {
  packages: Record<PlanType, number>;
  additionalNumbers: number;
  internationalBundle: string | null;
  addOns?: Record<string, number>;
  devices?: Record<string, number>;
  setupType?: string;
  offerCode?: string | null;
}

export const totalUsers = (q: Record<PlanType, number>) => planTypes().reduce((n, t) => n + (q[t] ?? 0), 0);
export const totalDevices = (d: Record<string, number> = {}) => Object.values(d).reduce((n, q) => n + q, 0);

const eligibility = () => assumed.addOnEligibility as unknown as Record<string, PlanType[]>;

/** ASSUMED: how many users in the order may take this add-on (see assumed.json addOnEligibility). */
export function eligibleUsers(addOn: string, packages: Record<PlanType, number>): number {
  return (eligibility()[addOn] ?? planTypes()).reduce((n, t) => n + (packages[t] ?? 0), 0);
}

export const effectiveAddOnQty = (addOn: string, qty: number, packages: Record<PlanType, number>) =>
  Math.min(qty, eligibleUsers(addOn, packages));

export function internationalMonthly(id: string | null): number {
  if (!id) return 0;
  return assumed.internationalBundles.find((b) => b.id === id)?.monthly ?? 0; // ASSUMED prices
}

/** catalogue.equipmentPrices: delivery per location, tiered by number of devices (1-10 £10, 11-100 £15, 101+ £25). */
export function deliveryCharge(devices: number): number {
  if (devices < 1) return 0;
  const tier = catalogue.equipmentPrices.find((p) => devices >= +p.attributes.minQuantity && devices <= +p.attributes.maxQuantity);
  return tier?.oneOffPrice ?? 0;
}

/** Expert setup: base price covers `defaultUsers`, then `pricePerUnit` per extra user (catalogue ExpertSetup). */
export function expertSetupPrice(name: string, users: number): number {
  const p = findProduct(name)?.prices[0];
  if (!p) return 0;
  const extra = Math.max(0, users - Number(p.attributes.defaultUsers ?? 0));
  return p.oneOffPrice + extra * Number(p.attributes.pricePerUnit ?? 0);
}

/** ASSUMED: the journey offer (DV ATTRIBUTEPROMO3 15%, BB PRO50 50%) applies to monthly package charges. */
export const offerDiscount = () => copy.offer.discount;
export const isKnownOffer = (code: string) => code.trim().toUpperCase() === copy.offer.code;

export interface SummaryLine {
  key: string;
  label: string;
  detail?: string;
  group?: "add-ons";
  note?: string;
  oneOff: number | null;
  monthly: number | null;
}

export interface Totals { monthly: number; oneOff: number; lines: SummaryLine[]; users: number }

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function computeTotals(s: PricedState): Totals {
  const lines: SummaryLine[] = [];
  let packageMonthly = 0;
  for (const t of planTypes()) {
    const q = s.packages[t];
    if (q > 0) {
      const m = q * planMonthlyPrice(t);
      packageMonthly += m;
      lines.push({ key: `package-${t.toLowerCase()}`, label: `${t} package`, detail: `${q} users`, oneOff: null, monthly: m });
    }
  }
  if (s.offerCode && isKnownOffer(s.offerCode))
    lines.push({ key: "offer", label: `Offer ${copy.offer.code}`, detail: copy.offer.detail, oneOff: null, monthly: -Math.round(packageMonthly * offerDiscount() * 100) / 100 });
  if (s.additionalNumbers > 0)
    lines.push({ key: "additional-numbers", label: "Additional numbers", detail: `${s.additionalNumbers} numbers`, oneOff: null, monthly: s.additionalNumbers * additionalNumberPrice() });
  if (s.internationalBundle)
    lines.push({ key: "international", label: "International minutes", detail: `${s.internationalBundle} minutes`, oneOff: null, monthly: internationalMonthly(s.internationalBundle) });
  for (const [name, rawQty] of Object.entries(s.addOns ?? {})) {
    const p = findProduct(name);
    const q = effectiveAddOnQty(name, rawQty, s.packages);
    if (!p || q < 1) continue;
    lines.push({ key: `addon-${key(name)}`, label: name, detail: q > 1 ? `${q} users` : undefined, group: "add-ons", oneOff: productOneOff(p) * q || null, monthly: productMonthly(p) * q || null });
  }
  for (const [name, q] of Object.entries(s.devices ?? {})) {
    const p = findProduct(name);
    if (!p || q < 1) continue;
    lines.push({ key: `device-${key(name)}`, label: name, detail: q > 1 ? `Quantity ${q}` : undefined, group: "add-ons", oneOff: productOneOff(p) * q, monthly: null });
  }
  const devices = totalDevices(s.devices);
  if (devices > 0)
    lines.push({ key: "delivery", label: "Delivery charges", detail: "1 location", note: "*Subject to number of locations and devices per site", group: "add-ons", oneOff: deliveryCharge(devices), monthly: null });
  const users = totalUsers(s.packages);
  if (s.setupType && s.setupType !== "self")
    lines.push({ key: `setup-${key(s.setupType)}`, label: s.setupType, detail: `${users} users`, group: "add-ons", oneOff: expertSetupPrice(s.setupType, users), monthly: null });

  const monthly = Math.round(lines.reduce((n, l) => n + (l.monthly ?? 0), 0) * 100) / 100;
  const oneOff = Math.round(lines.reduce((n, l) => n + (l.oneOff ?? 0), 0) * 100) / 100;
  return { monthly, oneOff, lines, users };
}

export const withVat = (n: number, on: boolean) => (on ? Math.round(n * (1 + vatRate()) * 100) / 100 : n);

/** Per-user price after N annual rises: Essential £15 -> £16 (1 Apr 2027) -> £17 (1 Apr 2028), as in screenshot 03. */
export const priceAfterRises = (type: PlanType, years: number) => planMonthlyPrice(type) + years * annualIncrement();

/** Whole-order monthly total after N annual rises (screenshot 09: £15 -> £16.00 on 1 April 2027). */
export const monthlyAfterRises = (t: Totals, years: number) => t.monthly + t.users * annualIncrement() * years;
