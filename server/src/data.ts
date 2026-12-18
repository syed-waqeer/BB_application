/**
 * Loads journey data (catalogue, reference data, config) from DATA_DIR (default: ../data, the repo's data folder).
 * DV catalogue = captured from BT's test site (docx). BB = ASSUMED from screenshots. See QUESTIONS.txt.
 */
import fs from "node:fs";
import path from "node:path";

export const DATA_DIR = path.resolve(process.env.DATA_DIR ?? path.join(process.cwd(), "..", "data"));
const read = <T = any>(...p: string[]): T => JSON.parse(fs.readFileSync(path.join(DATA_DIR, ...p), "utf-8"));

export type JourneyId = "dv" | "bb";
export const JOURNEY_IDS: JourneyId[] = ["dv", "bb"];

export interface Price { attributes: Record<string, string>; currency?: string; oneOffPrice: number; recurringPrice: number }
export interface Product { productCode: string; type: string; description: string | null; prices: Price[] }
export interface Catalogue {
  plans: { type: string; productCode: string; prices: Price[]; minQuantity: number }[];
  equipmentPrices: Price[];
  additionalNo: { productCode: string; prices: Price[] };
  addOns: { categoryName: string; subCategories: { subCategoryName: string; products: Product[] }[] }[];
  [k: string]: unknown;
}
export interface JourneyConfig {
  id: JourneyId; name: string; shortName: string; contractTerm: string; contractMonths: number; annualPriceIncrement: number;
  testPostcode: string; payload: Record<string, unknown>;
}
export interface Offer { code: string; title: string; text: string; ends: string; discount: number; detail: string }
export interface Reference {
  areaCodes: { list: string[] };
  businessTypes: string[];
  titles: string[];
  internationalBundles: { id: string; label: string; monthly: number }[];
  addOnEligibility: Record<string, string[] | string>;
  maxUsersBySize: Record<string, number>;
  defaultPackageQuantities: Record<string, number>;
  vatRate: number;
  [k: string]: unknown;
}
export interface Journey { id: JourneyId; config: JourneyConfig; catalogue: Catalogue; reference: Reference; offer: Offer }

/** Directory listing options (screenshot 07, DV). Same for BB (ASSUMED). */
export const DIRECTORY_OPTIONS = [
  "Add my number to all directory services",
  "Add my number to 118 directory enquiries voice only service",
  "Do not add my number to any directory",
];

export const journeys: Record<JourneyId, Journey> = Object.fromEntries(
  JOURNEY_IDS.map((id) => [id, {
    id,
    config: read<JourneyConfig>(id, "journey.json"),
    catalogue: read<Catalogue>(id, "catalogue.json"),
    reference: read<Reference>(id, "assumed.json"),
    offer: read<{ offer: Offer }>(id, "screen-copy.json").offer,
  }]),
) as Record<JourneyId, Journey>;

/** Address book: DV captured response (AB10 1AU) + BB addresses transcribed from screenshots (SP2 0AX). */
export const addresses: any[] = [...read("raw", "address.response.json"), ...read("bb", "addresses.json")];

/** Captured GraphQL searchTimeSlotsV2 response (remote expert / engineer slots). */
function withFutureAppointments(raw: any) {
  const list = raw?.data?.searchTimeSlotsV2?.availableTimeSlot;
  if (!Array.isArray(list) || list.length === 0) return raw;
  const earliest = Math.min(...list.map((slot) => new Date(slot.validFor.startDateTime).getTime()));
  if (earliest > Date.now()) return raw;
  const tomorrow = new Date();
  tomorrow.setUTCHours(9, 0, 0, 0);
  if (tomorrow.getTime() <= Date.now()) tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const shift = tomorrow.getTime() - earliest;
  const move = (value: string) => new Date(new Date(value).getTime() + shift).toISOString().replace(/\.\d{3}Z$/, "Z");
  return {
    ...raw,
    data: {
      ...raw.data,
      searchTimeSlotsV2: {
        ...raw.data.searchTimeSlotsV2,
        availableTimeSlot: list.map((slot) => ({
          ...slot,
          validFor: {
            startDateTime: move(slot.validFor.startDateTime),
            endDateTime: move(slot.validFor.endDateTime),
          },
        })),
      },
    },
  };
}

export const appointmentSlots: any = withFutureAppointments(read("raw", "appointments.response.json"));

export const isJourneyId = (x: unknown): x is JourneyId => typeof x === "string" && (JOURNEY_IDS as string[]).includes(x);

export function findProduct(j: Journey, name: string): Product | undefined {
  for (const c of j.catalogue.addOns) for (const s of c.subCategories) {
    const p = s.products.find((x) => x.type === name);
    if (p) return p;
  }
}
export const productsIn = (j: Journey, category: string) =>
  j.catalogue.addOns.find((c) => c.categoryName === category)?.subCategories.flatMap((s) => s.products) ?? [];
