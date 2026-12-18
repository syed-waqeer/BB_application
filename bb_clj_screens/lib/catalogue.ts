import { catalogue, images, config } from "./journey";
import type { Plan, PlanType, MoreDetails, Product } from "./types";

export { catalogue };

/** Plan names in display order, from the active journey. */
export const planTypes = (): PlanType[] => catalogue.plans.map((p) => p.type);

/** The journey only shows the 24-month contract ("24 months contract" in the summary, cart contractTerm "24"). */
export const defaultContractTerm = () => config.contractTerm;

export function getPlan(type: PlanType): Plan {
  const p = catalogue.plans.find((x) => x.type === type);
  if (!p) throw new Error(`Plan ${type} missing from catalogue`);
  return p;
}

export function planMonthlyPrice(type: PlanType, term = defaultContractTerm()): number {
  return getPlan(type).prices.find((x) => x.attributes.contractTerm === term)?.recurringPrice ?? 0;
}

export function additionalNumberPrice(): number {
  return catalogue.additionalNo.prices[0].recurringPrice;
}

/** All products in a catalogue category/sub-category, e.g. ("Applications", "Voice Add On"). */
export function productsIn(category: string, subCategory?: string): Product[] {
  const cat = catalogue.addOns.find((c) => c.categoryName === category);
  if (!cat) return [];
  return cat.subCategories.filter((s) => !subCategory || s.subCategoryName === subCategory).flatMap((s) => s.products);
}

export function findProduct(type: string): Product | undefined {
  for (const c of catalogue.addOns) for (const s of c.subCategories) {
    const p = s.products.find((x) => x.type === type);
    if (p) return p;
  }
}

export const productMonthly = (p: Product) => p.prices[0]?.recurringPrice ?? 0;
export const productOneOff = (p: Product) => p.prices[0]?.oneOffPrice ?? 0;

export function moreDetails(name: string): MoreDetails | undefined {
  return catalogue.moreDetailsModalData[name];
}

/** Local image path (downloaded once by scripts/download_images.py). Prefix with withBase() when rendering. */
export function imageFor(name: string): string | undefined {
  return images[name];
}
