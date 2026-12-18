/**
 * Server-side pricing: the source of truth for cart totals. Same rules as the UI (lib/pricing.ts),
 * written as pure functions over a Journey. ASSUMED rules are marked; see QUESTIONS.txt.
 */
import { findProduct, type Journey } from "./data.js";

export interface Basket {
  companySize: "1-10" | "11+";
  packages: Record<string, number>;
  additionalNumbers: number;
  internationalBundle: string | null;
  addOns: Record<string, number>;
  devices: Record<string, number>;
  setupType: string;
  offerCode: string | null;
  keepNumbers: "yes" | "no";
  areaCode: string;
  additionalAreaCode?: string;
  directory: string;
}

export interface Line { key: string; label: string; detail?: string; group?: "add-ons"; oneOff: number | null; monthly: number | null }
export interface Totals { lines: Line[]; oneOff: number; monthly: number; users: number; devices: number; contractTotal: number; priceRises: { date: string; monthly: number }[] }

const r2 = (n: number) => Math.round(n * 100) / 100;
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const planTypes = (j: Journey) => j.catalogue.plans.map((p) => p.type);
export const planPrice = (j: Journey, type: string) =>
  j.catalogue.plans.find((p) => p.type === type)?.prices.find((x) => x.attributes.contractTerm === j.config.contractTerm)?.recurringPrice ?? 0;
export const totalUsers = (j: Journey, packages: Record<string, number>) => planTypes(j).reduce((n, t) => n + (packages[t] ?? 0), 0);
export const totalDevices = (devices: Record<string, number>) => Object.values(devices).reduce((n, q) => n + q, 0);

/** ASSUMED eligibility: users on these plans may take the add-on. */
export function eligibleUsers(j: Journey, addOn: string, packages: Record<string, number>) {
  const rule = j.reference.addOnEligibility[addOn];
  const plans = Array.isArray(rule) ? rule : planTypes(j);
  return plans.reduce((n, t) => n + (packages[t] ?? 0), 0);
}

/** catalogue.equipmentPrices: delivery charge per location by number of devices. */
export function deliveryCharge(j: Journey, devices: number) {
  if (devices < 1) return 0;
  return j.catalogue.equipmentPrices.find((p) => devices >= +p.attributes.minQuantity && devices <= +p.attributes.maxQuantity)?.oneOffPrice ?? 0;
}

export function setupPrice(j: Journey, name: string, users: number) {
  const p = findProduct(j, name)?.prices[0];
  if (!p) return 0;
  return p.oneOffPrice + Math.max(0, users - Number(p.attributes.defaultUsers ?? 0)) * Number(p.attributes.pricePerUnit ?? 0);
}

export function priceBasket(j: Journey, b: Basket): Totals {
  const lines: Line[] = [];
  let packageMonthly = 0;
  for (const t of planTypes(j)) {
    const q = b.packages[t] ?? 0;
    if (q > 0) {
      const m = r2(q * planPrice(j, t));
      packageMonthly += m;
      lines.push({ key: `package-${key(t)}`, label: `${t} package`, detail: `${q} users`, oneOff: null, monthly: m });
    }
  }
  if (b.offerCode && b.offerCode.toUpperCase() === j.offer.code)
    lines.push({ key: "offer", label: `Offer ${j.offer.code}`, detail: j.offer.detail, oneOff: null, monthly: -r2(packageMonthly * j.offer.discount) });
  if (b.additionalNumbers > 0)
    lines.push({ key: "additional-numbers", label: "Additional numbers", detail: `${b.additionalNumbers} numbers`, oneOff: null, monthly: r2(b.additionalNumbers * j.catalogue.additionalNo.prices[0].recurringPrice) });
  if (b.internationalBundle) {
    const bundle = j.reference.internationalBundles.find((x) => x.id === b.internationalBundle);
    if (bundle) lines.push({ key: "international", label: "International minutes", detail: bundle.label, oneOff: null, monthly: bundle.monthly });
  }
  for (const [name, q] of Object.entries(b.addOns)) {
    const p = findProduct(j, name);
    if (!p || q < 1) continue;
    lines.push({ key: `addon-${key(name)}`, label: name, detail: q > 1 ? `${q} users` : undefined, group: "add-ons", oneOff: r2(p.prices[0].oneOffPrice * q) || null, monthly: r2(p.prices[0].recurringPrice * q) || null });
  }
  for (const [name, q] of Object.entries(b.devices)) {
    const p = findProduct(j, name);
    if (!p || q < 1) continue;
    lines.push({ key: `device-${key(name)}`, label: name, detail: q > 1 ? `Quantity ${q}` : undefined, group: "add-ons", oneOff: r2(p.prices[0].oneOffPrice * q), monthly: null });
  }
  const devices = totalDevices(b.devices);
  if (devices > 0) lines.push({ key: "delivery", label: "Delivery charges", detail: "1 location", group: "add-ons", oneOff: deliveryCharge(j, devices), monthly: null });
  const users = totalUsers(j, b.packages);
  if (b.setupType && b.setupType !== "self")
    lines.push({ key: `setup-${key(b.setupType)}`, label: b.setupType, detail: `${users} users`, group: "add-ons", oneOff: setupPrice(j, b.setupType, users), monthly: null });

  const monthly = r2(lines.reduce((n, l) => n + (l.monthly ?? 0), 0));
  const oneOff = r2(lines.reduce((n, l) => n + (l.oneOff ?? 0), 0));
  const inc = j.config.annualPriceIncrement;
  const years = j.config.contractMonths / 12;
  const priceRises = Array.from({ length: Math.max(0, Math.ceil(years) - 1) }, (_, i) => ({ date: `${2027 + i}-04-01`, monthly: r2(monthly + users * inc * (i + 1)) }));
  // Matches the captured DV cartPrice.totalPrice (85 + 15 x 24 = 445): one-off + monthly x contract months
  return { lines, oneOff, monthly, users, devices, contractTotal: r2(oneOff + monthly * j.config.contractMonths), priceRises };
}
