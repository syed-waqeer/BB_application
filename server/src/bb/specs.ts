/**
 * Loads the JV OpenAPI specs (server/specs/bb), and:
 *  - compiles request-body validators per operationId (ajv) from the spec's own schemas,
 *  - produces Swagger copies whose paths are rewritten to the Apigee URLs we serve (ROUTES table).
 *
 * Decision (default until Rakesh confirms): PATHS = Apigee URLs from "BB CLJ flow details.txt";
 * PAYLOADS + METHODS = the spec files. Where the doc's method differs, both methods are accepted.
 */
import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import $RefParser from "@apidevtools/json-schema-ref-parser";
import { Ajv, type ValidateFunction } from "ajv";
import addFormats from "ajv-formats";

export const SPEC_DIR = path.join(import.meta.dirname, "..", "..", "specs", "bb");

export interface RouteDef {
  step: string;            // flow step from the BB CLJ flow doc
  spec: string;            // spec file
  specPath: string;        // path as written in the spec
  method: "get" | "post" | "put" | "patch" | "delete";
  operationId: string;
  apigee: string;          // path we serve (Express style)
  alsoMethods?: ("get" | "post" | "put" | "patch")[]; // doc says a different method
  note?: string;
}

const CAT = "/bt-business/v3/vlocity-catalogs/catalogs/:catalogCode";
const CPQ = "/bt-business/v2/cpq-vlocity-carts";
const TMF622 = "/tmf/productordermanagement/v5";

export const ROUTES: RouteDef[] = [
  { step: "1.1", spec: "01-1-get-offers.json", specPath: "/bt-business/v3/vlocity-catalogues/catalogs/{catalogCode}/offers", method: "get", operationId: "getOffers", apigee: `${CAT}/offers`, note: "spec says vlocity-catalogues; doc says vlocity-catalogs (both served)" },
  { step: "1.2", spec: "01-2-price-matrix.json", specPath: "/", method: "post", operationId: "getPriceMatrixData", apigee: "/external/salesforce/v1/priceMatrixData", alsoMethods: ["get"], note: "doc says GET, spec says POST with body" },
  { step: "1.3", spec: "01-3-offer-details.json", specPath: "/bt-business/v3/vlocity-catalogues/catalogs/{catalogCode}/offers/{offerCode}", method: "get", operationId: "getOfferDetails", apigee: `${CAT}/offers/:offerCode` },
  { step: "2", spec: "02-discounts.json", specPath: "/discounts/available", method: "post", operationId: "getAvailableDiscounts", apigee: "/v1/augmented-discounts/cart-discount", alsoMethods: ["get"], note: "doc: GET /v1/augmented-discounts/cart-discount; spec: POST /discounts/available (both served)" },
  { step: "3", spec: "03-check-deals.json", specPath: "/bt-business/v65/vlocity-accounts/premises/{premisesId}", method: "get", operationId: "getAddressDetails", apigee: "/bt-business/v65/vlocity-accounts/premises/:premisesId", note: "doc: GET /common/geographicAddressManagement/v1/geographicAddress (postcode search, also served)" },
  { step: "4", spec: "04-basket-cart.json", specPath: "/v3/catalogs/{catalogCode}/basket", method: "post", operationId: "createBasket", apigee: `${CAT}/basket` },
  { step: "4", spec: "04-basket-cart.json", specPath: "/v3/catalogs/{catalogCode}/basket/{cartContextKey}", method: "get", operationId: "getBasketDetails", apigee: `${CAT}/basket/:cartContextKey` },
  { step: "5", spec: "04-basket-cart.json", specPath: "/v3/catalogs/{catalogCode}/basket/{cartContextKey}", method: "post", operationId: "updateBasket", apigee: `${CAT}/basket/:cartContextKey`, alsoMethods: ["put"], note: "doc says PUT, spec says POST (both served). Same path for update and add child (5) " },
  { step: "6", spec: "06-smartcomms.json", specPath: "/documents", method: "post", operationId: "postDocuments", apigee: "/external/v1/smartcomms/documents" },
  { step: "7", spec: "07-customer-entities.json", specPath: "/services/data/v62.0/query/", method: "get", operationId: "getRecordTypes", apigee: "/bt-business/v65/vlocity-accounts/record-types", note: "ASSUMED Apigee path (doc has none)" },
  { step: "7/13.2", spec: "07-customer-entities.json", specPath: "/services/data/v65.0/sobjects/Account/", method: "post", operationId: "createAccount", apigee: "/bt-business/v65/vlocity-accounts" },
  { step: "7", spec: "07-customer-entities.json", specPath: "/services/data/v65.0/sobjects/AccountContactRelation/", method: "post", operationId: "createAccountContactRelation", apigee: "/bt-business/v65/vlocity-accounts/contact-relations", note: "ASSUMED Apigee path (doc has none)" },
  { step: "8/13.1", spec: "08-csa.yaml", specPath: "/", method: "post", operationId: "getServiceAccountDetails", apigee: "/external/salesforce/v1/customerServiceAccount" },
  { step: "9", spec: "04-basket-cart.json", specPath: "/v3/carts", method: "post", operationId: "createCartFromBasketKey", apigee: "/bt-business/v3/vlocity-carts" },
  { step: "10", spec: "09-10-cpq-cart.yaml", specPath: "/carts/{cartId}", method: "get", operationId: "getCartSummary", apigee: `${CPQ}/:cartId` },
  { step: "10.2", spec: "09-10-cpq-cart.yaml", specPath: "/carts/{cartId}/items", method: "get", operationId: "getCartsItems", apigee: `${CPQ}/:cartId/items` },
  { step: "10.3", spec: "09-10-cpq-cart.yaml", specPath: "/carts/{cartId}/items", method: "put", operationId: "putCartsItems", apigee: `${CPQ}/:cartId/items`, note: "doc: PUT /bt-business/v2/cpq-vlocity-carts/{cartKey} (also served)" },
  { step: "10.1", spec: "09-10-cpq-cart.yaml", specPath: "/carts/{cartId}/items/{itemId}/pricing", method: "post", operationId: "postCartsPricing", apigee: `${CPQ}/:cartId/items/:itemId/pricing`, alsoMethods: ["put"], note: "doc says PUT, spec says POST (both served)" },
  { step: "10", spec: "09-10-cpq-cart.yaml", specPath: "/carts/{cartId}/items/{itemId}", method: "delete", operationId: "deleteCartsItems", apigee: `${CPQ}/:cartId/items/:itemId` },
  { step: "11", spec: "11-content-version.yaml", specPath: "/", method: "post", operationId: "postContentVersion", apigee: "/external/salesforce/v64.0/contentVersion" },
  { step: "12", spec: "12-tmf696-risk.yaml", specPath: "/productOrderRiskAssessment", method: "post", operationId: "createProductOrderRiskAssessment", apigee: "/tmf/riskManagement/v5/productOrderRiskAssessment" },
  { step: "13.3", spec: "13-3-premises.json", specPath: "/bt-business/v65/vlocity-accounts/premises", method: "post", operationId: "createPremisesAddress", apigee: "/bt-business/v65/vlocity-accounts/premises" },
  { step: "14", spec: "14-15-tmf622.yaml", specPath: "/productOrder/{id}", method: "patch", operationId: "patchProductOrder", apigee: `${TMF622}/productOrder/:id`, note: "doc: PATCH .../v5/product/{id} (also served)" },
  { step: "14", spec: "14-15-tmf622.yaml", specPath: "/productOrder/{id}", method: "get", operationId: "retrieveProductOrder", apigee: `${TMF622}/productOrder/:id` },
  { step: "14", spec: "14-15-tmf622.yaml", specPath: "/productOrder", method: "get", operationId: "listProductOrder", apigee: `${TMF622}/productOrder` },
  { step: "15", spec: "14-15-tmf622.yaml", specPath: "/listener/productOrderStateChangeEvent", method: "post", operationId: "productOrderStateChangeEvent", apigee: "/tmf/productordermanagement/v4/productorder/notification", note: "SCS notification endpoint (doc step 15)" },
];

// ---------- loading ----------
const raw: Record<string, any> = {};
const deref: Record<string, any> = {};
export function loadSpec(file: string) {
  if (!raw[file]) {
    // strip BOM / zero-width chars (09-10 has a zero-width space before "openapi")
    const text = fs.readFileSync(path.join(SPEC_DIR, file), "utf-8").replace(/^[﻿​]+/, "").replace(/\n[​]+/g, "\n");
    raw[file] = text.trimStart().startsWith("{") ? JSON.parse(text) : YAML.parse(text);
  }
  return raw[file];
}
async function derefSpec(file: string) {
  if (!deref[file]) deref[file] = await $RefParser.dereference(structuredClone(loadSpec(file)), { dereference: { circular: "ignore" } });
  return deref[file];
}

// ---------- request validation ----------
const ajv = new Ajv({ strict: false, allErrors: true, coerceTypes: false });
addFormats(ajv);
ajv.addKeyword({ keyword: "example" });
const validators = new Map<string, ValidateFunction | null>();

/** Compile request-body validators for every routed operation that has a schema (TMF622 skipped: huge, merge-patch). */
export async function compileValidators() {
  for (const r of ROUTES) {
    if (validators.has(r.operationId) || r.spec.startsWith("14-15")) continue;
    try {
      const doc = await derefSpec(r.spec);
      const op = doc.paths?.[r.specPath]?.[r.method];
      const content = op?.requestBody?.content && (Object.values(op.requestBody.content)[0] as { schema?: object });
      validators.set(r.operationId, content?.schema ? ajv.compile(content.schema) : null);
    } catch (e) {
      console.warn(`[specs] could not compile validator for ${r.operationId}: ${(e as Error).message}`);
      validators.set(r.operationId, null);
    }
  }
}

/** Returns a list of problems (empty = valid or no schema). */
export function validateRequest(operationId: string, body: unknown): { path: string; message: string }[] {
  const v = validators.get(operationId);
  if (!v || v(body)) return [];
  return (v.errors ?? []).map((e) => ({ path: e.instancePath || "/", message: `${e.message}${e.params && "allowedValues" in e.params ? ` (${(e.params as { allowedValues: unknown[] }).allowedValues.join(", ")})` : ""}` }));
}

// ---------- Swagger copies with Apigee paths ----------
const toOpenApiPath = (p: string) => p.replace(/:([A-Za-z]+)/g, "{$1}");

export function swaggerSpecFor(file: string, serverUrl: string) {
  const doc = structuredClone(loadSpec(file));
  const routes = ROUTES.filter((r) => r.spec === file);
  const paths: Record<string, any> = {};
  for (const r of routes) {
    const op = doc.paths?.[r.specPath]?.[r.method];
    if (!op) continue;
    const target = toOpenApiPath(r.apigee);
    paths[target] ??= {};
    paths[target][r.method] = { ...op, summary: `[Step ${r.step}] ${op.summary ?? r.operationId}`, description: [op.description, r.note && `**Simulator note:** ${r.note}`].filter(Boolean).join("\n\n") };
    for (const m of r.alsoMethods ?? []) if (!doc.paths[r.specPath]?.[m]) paths[target][m] = { ...paths[target][r.method], operationId: `${r.operationId}_${m}`, summary: `[Step ${r.step}] ${op.summary ?? r.operationId} (${m.toUpperCase()} alias per flow doc)` };
  }
  doc.paths = paths;
  doc.servers = [{ url: serverUrl, description: "Local simulator (Apigee paths)" }];
  // Simulator does not enforce the specs' OAuth/Bearer security
  return doc;
}

export const SPEC_FILES = [...new Set(ROUTES.map((r) => r.spec))];
