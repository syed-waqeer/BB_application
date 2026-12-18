/**
 * Maps our BB catalogue (data/bb/catalogue.json, ASSUMED from screenshots) into Vlocity catalogue shapes
 * (steps 1.1, 1.2, 1.3). Plans = orderable offers; add-ons, devices and installs = child products.
 */
import { journeys, productsIn, findProduct, type Product } from "../data.js";
import { hexKey } from "./store.js";

export const CATALOG_CODES = ["CTLG_SME_Digital_Broadband", "CTLG_SME_Digital_BroadbandOnly"]; // 2nd = spec example
export const bb = () => journeys.bb;

export interface CatalogItem { code: string; name: string; kind: "plan" | "addOn" | "device" | "setup"; oneOff: number; recurring: number; description: string | null }

export function catalogItems(): CatalogItem[] {
  const j = bb();
  const plans: CatalogItem[] = j.catalogue.plans.map((p) => {
    const price = p.prices.find((x) => x.attributes.contractTerm === j.config.contractTerm) ?? p.prices[0];
    return { code: p.productCode, name: p.type, kind: "plan", oneOff: price.oneOffPrice, recurring: price.recurringPrice, description: (p as { description?: string }).description ?? null };
  });
  const map = (list: Product[], kind: CatalogItem["kind"]) =>
    list.map((p) => ({ code: p.productCode, name: p.type, kind, oneOff: p.prices[0]?.oneOffPrice ?? 0, recurring: p.prices[0]?.recurringPrice ?? 0, description: p.description }));
  return [...plans, ...map(productsIn(j, "Applications"), "addOn"), ...map(productsIn(j, "Equipment"), "device"), ...map(productsIn(j, "ExpertSetup"), "setup")];
}
export const byCode = (code: string) => catalogItems().find((c) => c.code === code);

const priceResult = (c: CatalogItem) => [
  ...(c.recurring ? [{ Amount__c: c.recurring, ChargeType__c: "Recurring", RecurringFrequency__c: "Monthly", DisplayText__c: `£${c.recurring.toFixed(2)}` }] : []),
  ...(c.oneOff || !c.recurring ? [{ Amount__c: c.oneOff, ChargeType__c: "One-time", RecurringFrequency__c: "", DisplayText__c: `£${c.oneOff.toFixed(2)}` }] : []),
];

export function offerSummary(catalogCode: string, c: CatalogItem) {
  const base = `/bt-business/v3/vlocity-catalogs/catalogs/${catalogCode}`;
  return {
    Name: c.name,
    ProductCode: c.code,
    offerType: "Product",
    IsActive: true,
    vlocity_cmt__IsOrderable__c: true,
    addtocart: { rest: { method: "POST", link: `${base}/basket`, params: { basketAction: "AddWithNoConfig", offer: c.code } } },
    offerDetailsAction: { rest: { method: "GET", link: `${base}/offers/${c.code}` } },
    priceResult: priceResult(c),
    AttributeCategory: {},
  };
}

export function offerDetails(catalogCode: string, c: CatalogItem) {
  const j = bb();
  const children = catalogItems().filter((x) => x.kind !== "plan");
  const features = (j.catalogue as { moreDetailsModalData?: Record<string, { moreDetails?: { featuresList?: { featureListItems: { description: { text: string } }[] }[] } }> }).moreDetailsModalData?.[c.name];
  return {
    contextKey: hexKey(),
    result: {
      offerDetails: {
        offer: {
          ...offerSummary(catalogCode, c),
          Product2Id: `01t${c.code.replace(/[^A-Z0-9]/gi, "").padEnd(15, "0").slice(0, 15)}`,
          PricebookEntryId: `01u${c.code.replace(/[^A-Z0-9]/gi, "").padEnd(15, "0").slice(0, 15)}`,
          Quantity: 1,
          AttributeCategory: {
            records: [{ Code__c: "ACAT_Generic_Attributes", Name: "Generic Information", productAttributes: { records: [
              { code: "ATT_RT_ContractTerm_ModSol", label: "Minimum Term", userValues: j.config.contractTerm, values: [{ value: j.config.contractTerm, label: `${j.config.contractTerm} months` }] },
            ] } }],
          },
          // ASSUMED: features from the plan's moreDetailsModalData; child products = add-ons, devices, installs
          features: features?.moreDetails?.featuresList?.flatMap((l) => l.featureListItems.map((i) => i.description.text)) ?? [],
          childProducts: children.map((ch) => ({ ...offerSummary(catalogCode, ch), productType: ch.kind, minQuantity: 0, maxQuantity: ch.kind === "setup" ? 1 : 99 })),
          productGroups: [
            { Name: "Add-ons", childProducts: children.filter((x) => x.kind === "addOn").map((x) => x.code) },
            { Name: "Devices", childProducts: children.filter((x) => x.kind === "device").map((x) => x.code) },
            { Name: "Installation", childProducts: children.filter((x) => x.kind === "setup").map((x) => x.code) },
          ],
        },
      },
    },
    errorCode: "INVOKE-200",
    error: "OK",
  };
}

/** 1.2: attribute-based price matrix (charName/charValue -> NRC/MRC), e.g. contract term per plan, install duration. */
export function priceMatrix() {
  const j = bb();
  const rows = [];
  for (const p of j.catalogue.plans)
    for (const pr of p.prices) rows.push({ NRC: pr.oneOffPrice, MRC: pr.recurringPrice, prodCode: p.productCode, charValue: pr.attributes.contractTerm ?? "", charName: "ContractTerm", ProductName: `${p.type} broadband` });
  for (const s of productsIn(j, "ExpertSetup")) {
    const pr = s.prices[0];
    rows.push({ NRC: pr.oneOffPrice, MRC: pr.recurringPrice, prodCode: s.productCode, charValue: `${pr.attributes.defaultUsers ?? "0"};${pr.attributes.pricePerUnit ?? "0"}`, charName: "DefaultUsers;PricePerAdditionalUser", ProductName: s.type });
  }
  for (const d of j.catalogue.equipmentPrices)
    rows.push({ NRC: d.oneOffPrice, MRC: d.recurringPrice, prodCode: "BB-DEL", charValue: `${d.attributes.minQuantity}-${d.attributes.maxQuantity}`, charName: "DevicesPerLocation", ProductName: "Equipment Delivery" });
  return { IPResult: { PricingMatrix: rows }, error: "OK" };
}

export { findProduct };
