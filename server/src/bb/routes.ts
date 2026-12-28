/**
 * BB Customer Led Journey simulator: the 15 integration steps from "BB CLJ flow details.txt", served at
 * the Apigee paths, with request/response payloads per the JV OpenAPI specs (server/specs/bb).
 * Stateful: basket -> order (cart) -> accounts/CSA -> risk assessment -> premises/site -> contract -> TMF622 order -> events.
 * ASSUMED behaviour (not in the specs) is marked; see QUESTIONS.txt.
 */
import express, { type NextFunction, type Request, type Response, type Router } from "express";
import { ROUTES, validateRequest } from "./specs.js";
import { store, sfId, hexKey, nextOrderNumber } from "./store.js";
import { CATALOG_CODES, bb, byCode, catalogItems, offerDetails, offerSummary, priceMatrix } from "./catalog.js";
import { textPdf } from "./pdf.js";
import { addresses } from "../data.js";

// ---------- types ----------
interface LineItem {
  id: string; lineItemKey: string; productCode: string; productName: string; quantity: number; lineNumber: string; action: "Add";
  oneTimeCharge: number; recurringCharge: number; parentLineItemKey: string | null; hierarchyPath: string; attributes: Record<string, string>;
}
interface Basket { cartContextKey: string; contextKey: string; bundleContextKey: string; catalogCode: string; rootLineItemKey: string; items: LineItem[] }
interface Adjustment { AdjustmentValue: string; AdjustmentMethod: string; DetailType: string; PricingVariableCode?: string; Field?: string }
interface OrderItem extends LineItem { adjustments: Adjustment[]; effectiveRecurringCharge: number; effectiveOneTimeCharge: number }
interface Order {
  orderId: string; orderNumber: string; accountId: string; catalogCode: string; cartContextKey: string; status: string;
  items: OrderItem[]; customerServiceAccountId: string | null; riskAssessmentId: string | null; premisesId: string | null; siteAccountId: string | null;
  contractIds: string[]; tmf: { state: string; requestedCompletionDate?: string; requestedStartDate?: string; orderDate?: string; completionDate?: string; patch?: unknown } | null;
  createdAt: string;
}
interface Account { id: string; [k: string]: unknown }
interface Risk { id: string; productOrderId: string; familyName: string; birthDate?: string; createdAt: string; [k: string]: unknown }

// ---------- helpers ----------
class SimError extends Error { constructor(public status: number, public body: unknown) { super("sim"); } }
const vlocityError = (status: number, code: string, message: string) => new SimError(status, { errorCode: code, error: message });
const sfError = (status: number, code: string, message: string, fields: string[] = []) => new SimError(status, [{ errorCode: code, message, fields }]);
const r2 = (n: number) => Math.round(n * 100) / 100;
const now = () => new Date().toISOString();

function check(operationId: string, body: unknown) {
  const problems = validateRequest(operationId, body);
  if (problems.length) throw new SimError(400, { errorCode: "INVALID_REQUEST", error: "Request does not match the API specification", details: problems });
}
function catalogOr404(code: string) {
  if (!CATALOG_CODES.includes(code)) throw vlocityError(404, "INVOKE-404", `Catalog ${code} not found. Use ${CATALOG_CODES[0]}`);
  return code;
}
const basketOr404 = (key: string) => store.get<Basket>("basket", key) ?? (() => { throw vlocityError(404, "INVOKE-404", `Basket ${key} not found or expired`); })();
const orderOr404 = (id: string) => store.get<Order>("order", id) ?? (() => { throw vlocityError(404, "INVOKE-404", `Cart/order ${id} not found`); })();

function basketResponse(b: Basket, records: LineItem[] = b.items) {
  const base = `/bt-business/v3/vlocity-catalogs/catalogs/${b.catalogCode}/basket/${b.cartContextKey}`;
  const root = b.items.find((i) => i.lineItemKey === b.rootLineItemKey)!;
  return {
    cartContextKey: b.cartContextKey,
    contextKey: b.contextKey,
    actions: {
      updateBasketAction: { rest: { method: "updateBasketAction", link: `${base}?contextKey=${b.contextKey}`, params: { bundleContextKey: b.bundleContextKey, lineItemKey: b.rootLineItemKey, basketAction: "updateBasket" } }, remote: {}, client: {} },
      addChildBasketAction: { rest: { method: "addChildBasketAction", link: `${base}?contextKey=${b.contextKey}`, params: { parentLineItemKey: b.rootLineItemKey, parentHierarchyPath: root.hierarchyPath, bundleContextKey: b.bundleContextKey, basketAction: "addWithNoConfig" } }, remote: {}, client: {} },
      cartItems: { rest: { method: "GET", link: base, params: {} }, remote: {}, client: {} },
    },
    totalSize: records.length,
    records,
    messages: [],
    errorCode: "INVOKE-200",
    error: "OK",
  };
}

const effective = (it: OrderItem) => {
  let rec = it.recurringCharge * it.quantity, one = it.oneTimeCharge * it.quantity;
  for (const a of it.adjustments) {
    const v = Number(a.AdjustmentValue);
    const onRecurring = !/one|nrc|otc/i.test(`${a.PricingVariableCode ?? ""} ${a.Field ?? ""}`);
    const apply = (x: number) => (/percent/i.test(a.AdjustmentMethod) ? x * (1 + v / 100) : x + v);
    if (onRecurring) rec = apply(rec); else one = apply(one);
  }
  return { rec: r2(Math.max(0, rec)), one: r2(Math.max(0, one)) };
};
const refreshOrder = (o: Order) => { for (const it of o.items) { const e = effective(it); it.effectiveRecurringCharge = e.rec; it.effectiveOneTimeCharge = e.one; } return o; };
const totals = (o: Order) => ({ recurring: r2(o.items.reduce((n, i) => n + i.effectiveRecurringCharge, 0)), oneTime: r2(o.items.reduce((n, i) => n + i.effectiveOneTimeCharge, 0)) });

/** Vlocity "field" object, as returned by CPQ cart APIs (passthrough of Salesforce data). */
const fld = (fieldName: string, value: unknown, label = fieldName, dataType = typeof value === "number" ? "CURRENCY" : "STRING") =>
  ({ value, messages: [], label, hidden: false, fieldName, editable: false, dataType, actions: {} });
const cpqItem = (o: Order, it: OrderItem) => ({
  messages: [],
  displaySequence: -1,
  Id: fld("Id", it.id, "Id", "ID"),
  Product2: { ProductCode: it.productCode, Name: it.productName },
  Product2Id: `01t${it.productCode.replace(/[^A-Z0-9]/gi, "").padEnd(15, "0").slice(0, 15)}`,
  OrderId: o.orderId,
  Quantity: fld("Quantity", it.quantity, "Quantity", "DOUBLE"),
  UnitPrice: fld("UnitPrice", it.recurringCharge || it.oneTimeCharge, "Unit Price"),
  vlocity_cmt__LineNumber__c: fld("vlocity_cmt__LineNumber__c", it.lineNumber, "Line Number"),
  vlocity_cmt__RecurringCharge__c: fld("vlocity_cmt__RecurringCharge__c", r2(it.recurringCharge * it.quantity), "Recurring Charge"),
  vlocity_cmt__EffectiveRecurringTotal__c: fld("vlocity_cmt__EffectiveRecurringTotal__c", it.effectiveRecurringCharge, "Recurring Total"),
  vlocity_cmt__OneTimeCharge__c: fld("vlocity_cmt__OneTimeCharge__c", r2(it.oneTimeCharge * it.quantity), "One Time Charge"),
  vlocity_cmt__EffectiveOneTimeTotal__c: fld("vlocity_cmt__EffectiveOneTimeTotal__c", it.effectiveOneTimeCharge, "One Time Total"),
  vlocity_cmt__Action__c: fld("vlocity_cmt__Action__c", "Add", "Action"),
  vlocity_cmt__ParentItemId__c: fld("vlocity_cmt__ParentItemId__c", o.items.find((p) => p.lineItemKey === it.parentLineItemKey)?.id ?? null, "Parent Item"),
  attributeCategories: { totalSize: 1, records: [{ Code__c: "ACAT_Generic_Attributes", productAttributes: { totalSize: Object.keys(it.attributes).length, records: Object.entries(it.attributes).map(([code, v]) => ({ code, userValues: v })) } }] },
  adjustments: it.adjustments,
});

/** Premises shape (spec 3 / 13.3) from our address book (captured/assumed BtGeographicAddress). */
const premisesFromAddress = (a: any) => ({
  Id: `07k${String(a.id).replace(/[^A-Za-z0-9]/g, "").padEnd(15, "0").slice(0, 15)}`,
  RecordTypeId: "0123L0000008nyQQAQ",
  vlocity_cmt__StreetAddress__c: [a.streetNr, a.streetName].filter(Boolean).join(" "),
  vlocity_cmt__City__c: a.city,
  vlocity_cmt__State__c: a.county || a.locality || "",
  vlocity_cmt__Country__c: a.country,
  vlocity_cmt__PostalCode__c: a.postcode,
  BT_ExternalAddressId__c: a.id,
  vlocity_cmt__PremisesNumber__c: String(a.streetNr ?? ""),
  vlocity_cmt__Status__c: "Active",
});

/** TMF622 ProductOrder view of an order. */
function tmfOrder(o: Order) {
  const t = totals(o);
  return {
    id: o.orderId,
    href: `/tmf/productordermanagement/v5/productOrder/${o.orderId}`,
    "@type": "ProductOrder",
    externalId: [{ id: o.orderNumber, externalIdentifierType: "orderNumber" }],
    state: o.tmf?.state ?? "pending",
    orderDate: o.tmf?.orderDate ?? o.createdAt,
    requestedCompletionDate: o.tmf?.requestedCompletionDate,
    requestedStartDate: o.tmf?.requestedStartDate,
    completionDate: o.tmf?.completionDate,
    billingAccount: { id: o.accountId, "@type": "BillingAccountRef" },
    relatedParty: o.customerServiceAccountId ? [{ role: "customerServiceAccount", partyOrPartyRole: { id: o.customerServiceAccountId, "@type": "PartyRef" }, "@type": "RelatedPartyOrPartyRole" }] : [],
    orderTotalPrice: [
      { priceType: "recurring", recurringChargePeriod: "month", price: { taxIncludedAmount: { unit: "GBP", value: r2(t.recurring * 1.2) }, dutyFreeAmount: { unit: "GBP", value: t.recurring } }, "@type": "OrderPrice" },
      { priceType: "nonRecurring", price: { taxIncludedAmount: { unit: "GBP", value: r2(t.oneTime * 1.2) }, dutyFreeAmount: { unit: "GBP", value: t.oneTime } }, "@type": "OrderPrice" },
    ],
    productOrderItem: o.items.map((it) => ({
      id: it.lineNumber, quantity: it.quantity, action: "add", state: o.tmf?.state === "completed" ? "completed" : o.tmf?.state === "inProgress" ? "inProgress" : "acknowledged", "@type": "ProductOrderItem",
      productOffering: { id: it.productCode, name: it.productName, "@type": "ProductOfferingRef" },
      itemPrice: [{ priceType: it.recurringCharge ? "recurring" : "nonRecurring", price: { dutyFreeAmount: { unit: "GBP", value: it.recurringCharge ? it.effectiveRecurringCharge : it.effectiveOneTimeCharge } }, "@type": "OrderPrice" }],
    })),
  };
}

// ---------- step 15: notifications ----------
/** SCS receives Vlocity events and forwards them to the marketplace callback (CALLBACK_URL), and stores them. */
async function publishEvent(order: Order, eventType = "ProductOrderStateChangeEvent") {
  const event = {
    eventId: hexKey(), eventTime: now(), eventType, correlationId: order.orderNumber, domain: "productordermanagement", title: `Order ${order.orderNumber} ${order.tmf?.state}`,
    description: `Product order ${order.orderId} is now ${order.tmf?.state}`, priority: "normal", "@type": eventType,
    event: { productOrder: tmfOrder(order) },
  };
  store.put("event", event.eventId, { ...event, orderId: order.orderId });
  const target = process.env.CALLBACK_URL;
  if (target) fetch(target, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(event) }).catch((e) => console.warn(`[bb] callback ${target} failed: ${e.message}`));
  return event;
}
/** ASSUMED fulfilment timeline after submit: acknowledged -> inProgress (+5s) -> completed (+15s). Override with FULFILMENT_MS. */
function scheduleFulfilment(orderId: string) {
  const step = Number(process.env.FULFILMENT_MS ?? 5000);
  const move = (state: string) => {
    const o = store.get<Order>("order", orderId);
    if (!o?.tmf || ["completed", "cancelled", "failed"].includes(o.tmf.state)) return;
    o.tmf.state = state;
    if (state === "completed") o.tmf.completionDate = now();
    o.status = state === "completed" ? "Activated" : "In Progress";
    store.put("order", orderId, o);
    void publishEvent(o);
  };
  setTimeout(() => move("inProgress"), step);
  setTimeout(() => move("completed"), step * 3);
}

// ---------- router ----------
export function bbRouter(): Router {
  const r = express.Router();
  const h = (fn: (req: Request, res: Response) => unknown) => (req: Request, res: Response, next: NextFunction) => {
    try { const out = fn(req, res); if (out instanceof Promise) out.catch(next); } catch (e) { next(e); }
  };

  // 1.1 offers (doc path + spec spelling)
  const getOffers = h((req, res) => {
    const code = catalogOr404(String(req.params.catalogCode));
    const pagesize = Math.min(Number(req.query.pagesize ?? 50), 200), offset = Number(req.query.offset ?? 0);
    const plans = catalogItems().filter((c) => c.kind === "plan");
    const page = plans.slice(offset, offset + pagesize);
    res.json({
      contextKey: String(req.query.contextKey ?? hexKey()),
      offers: page.map((c) => offerSummary(code, c)),
      // spec: object, not nullable -> omitted on the last page
      ...(offset + pagesize < plans.length ? { nextOffersAction: { rest: { method: "GET", link: `/bt-business/v3/vlocity-catalogs/catalogs/${code}/offers?offset=${offset + pagesize}&pagesize=${pagesize}` } } } : {}),
      errorCode: "INVOKE-200", error: "OK",
    });
  });
  r.get("/bt-business/v3/vlocity-catalogs/catalogs/:catalogCode/offers", getOffers);
  r.get("/bt-business/v3/vlocity-catalogues/catalogs/:catalogCode/offers", getOffers);

  // 1.3 offer details
  const getOfferDetails = h((req, res) => {
    const code = catalogOr404(String(req.params.catalogCode));
    const c = byCode(String(req.params.offerCode));
    if (!c) throw vlocityError(404, "INVOKE-404", `Offer ${req.params.offerCode} not found in ${code}`);
    res.json(offerDetails(code, c));
  });
  r.get("/bt-business/v3/vlocity-catalogs/catalogs/:catalogCode/offers/:offerCode", getOfferDetails);
  r.get("/bt-business/v3/vlocity-catalogues/catalogs/:catalogCode/offers/:offerCode", getOfferDetails);

  // 1.2 price matrix (spec: POST with IntegrationProcedure body; doc: GET)
  r.post("/external/salesforce/v1/priceMatrixData", h((req, res) => { check("getPriceMatrixData", req.body); res.json(priceMatrix()); }));
  r.get("/external/salesforce/v1/priceMatrixData", h((_req, res) => res.json(priceMatrix())));

  // 2 discounts (ASSUMED rule: the journey offer, e.g. PRO50, is available on every broadband plan line)
  const discounts = h((req, res) => {
    if (req.method === "POST") check("getAvailableDiscounts", req.body);
    const items: any[] = req.body?.cart?.items ?? [];
    const offer = bb().offer;
    const recurringDiscounts: unknown[] = [], noDiscount: unknown[] = [];
    for (const it of items) {
      const c = byCode(it.productCode);
      const price = it.productPrice?.find?.((p: any) => p.productChargeType === "Recurring") ?? { unit: "GBP", value: c?.recurring ?? 0, productChargeType: "Recurring" };
      if (c?.kind === "plan")
        recurringDiscounts.push({
          lineItemId: it.itemId, productCode: it.productCode, productName: it.productName ?? c.name, productPrice: price,
          discount: [{
            discountName: offer.code, discountDisplayName: offer.title, discountId: `DSC-${offer.code}`, discountProductCode: `D-${offer.code}`, discountType: "Percentage",
            amount: [{ displayName: `${offer.discount * 100}% off`, displayIndex: 1, value: offer.discount * 100, cartValue: r2(price.value * offer.discount), selected: false, unit: "Percent" }],
            discountDuration: { unit: "Month", length: 12, displayName: "12 months" },
          }],
        });
      else noDiscount.push({ lineItemId: it.itemId, productCode: it.productCode, productName: it.productName ?? c?.name, productPrice: it.productPrice ?? [] });
    }
    res.json({ actions: { recurringDiscounts, oneTimeDiscounts: [], noDiscount } });
  });
  r.post("/v1/augmented-discounts/cart-discount", discounts);
  r.get("/v1/augmented-discounts/cart-discount", discounts);
  r.post("/discounts/available", discounts);

  // 3 check deals: postcode search (doc path, ASSUMED shape = premises list) and premises by id (spec)
  r.get("/common/geographicAddressManagement/v1/geographicAddress", h((req, res) => {
    const pc = String(req.query.postcode ?? req.query.postCode ?? "").toUpperCase().replace(/\s+/g, "");
    if (!/^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(pc)) throw vlocityError(400, "INVALID_POSTCODE", "Please check the postcode and try again");
    res.json(addresses.filter((a) => String(a.postcode).replace(/\s+/g, "") === pc).map((a) => ({ ...premisesFromAddress(a), address: a })));
  }));
  r.get("/bt-business/v65/vlocity-accounts/premises/:premisesId", h((req, res) => {
    const id = String(req.params.premisesId);
    const created = store.get<Record<string, unknown>>("premises", id);
    const known = created ?? addresses.map(premisesFromAddress).find((p) => p.Id === id || p.BT_ExternalAddressId__c === id);
    if (!known) throw vlocityError(404, "INVOKE-404", `Premises ${id} not found`);
    res.json(known);
  }));

  // 4 create basket
    if (!req.body.address) throw new SimError(400, { errorCode: "INVALID_ADDRESS", error: "No usable address available" });
    const catalogCode = catalogOr404(String(req.params.catalogCode));
    check("createBasket", req.body);
    const c = byCode(req.body.offer);
    if (!c || c.kind !== "plan") throw vlocityError(404, "INVOKE-404", `Offer ${req.body.offer} is not an orderable offer in ${catalogCode}`);
    const key = hexKey(), root = hexKey();
    const item: LineItem = {
      id: sfId("802"), lineItemKey: root, productCode: c.code, productName: c.name, quantity: 1, lineNumber: "0001", action: "Add",
      oneTimeCharge: c.oneOff, recurringCharge: c.recurring, parentLineItemKey: null, hierarchyPath: `01t${c.code}`, attributes: { ATT_RT_ContractTerm_ModSol: bb().config.contractTerm },
    };
    if (!req.body.address) throw new SimError(400, { errorCode: "INVALID_ADDRESS", error: "No usable address available" });
    const catalogCode = catalogOr404(String(req.params.catalogCode));
    check("createBasket", req.body);
    const c = byCode(req.body.offer);
    if (!c || c.kind !== "plan") throw vlocityError(404, "INVOKE-404", `Offer ${req.body.offer} is not an orderable offer in ${catalogCode}`);
    const key = hexKey(), root = hexKey();
    const item: LineItem = {
      id: sfId("802"), lineItemKey: root, productCode: c.code, productName: c.name, quantity: 1, lineNumber: "0001", action: "Add",
      oneTimeCharge: c.oneOff, recurringCharge: c.recurring, parentLineItemKey: null, hierarchyPath: `01t${c.code}`, attributes: { ATT_RT_ContractTerm_ModSol: bb().config.contractTerm },
    };
    if (!req.body.address) throw new SimError(400, { errorCode: "INVALID_ADDRESS", error: "No usable address available" });
    const catalogCode = catalogOr404(String(req.params.catalogCode));
    check("createBasket", req.body);
    const c = byCode(req.body.offer);
    if (!c || c.kind !== "plan") throw vlocityError(404, "INVOKE-404", `Offer ${req.body.offer} is not an orderable offer in ${catalogCode}`);
    const key = hexKey(), root = hexKey();
    const item: LineItem = {
      id: sfId("802"), lineItemKey: root, productCode: c.code, productName: c.name, quantity: 1, lineNumber: "0001", action: "Add",
      oneTimeCharge: c.oneOff, recurringCharge: c.recurring, parentLineItemKey: null, hierarchyPath: `01t${c.code}`, attributes: { ATT_RT_ContractTerm_ModSol: bb().config.contractTerm },
    };
    if (!req.body.address) throw new SimError(400, { errorCode: "INVALID_ADDRESS", error: "No usable address available" });
    const catalogCode = catalogOr404(String(req.params.catalogCode));
    check("createBasket", req.body);
    const c = byCode(req.body.offer);
    if (!c || c.kind !== "plan") throw vlocityError(404, "INVOKE-404", `Offer ${req.body.offer} is not an orderable offer in ${catalogCode}`);
    const key = hexKey(), root = hexKey();
    const item: LineItem = {
      id: sfId("802"), lineItemKey: root, productCode: c.code, productName: c.name, quantity: 1, lineNumber: "0001", action: "Add",
      oneTimeCharge: c.oneOff, recurringCharge: c.recurring, parentLineItemKey: null, hierarchyPath: `01t${c.code}`, attributes: { ATT_RT_ContractTerm_ModSol: bb().config.contractTerm },
    };
    if (!req.body.address) throw new SimError(400, { errorCode: "INVALID_ADDRESS", error: "No usable address available" });
    const catalogCode = catalogOr404(String(req.params.catalogCode));
    check("createBasket", req.body);
    const c = byCode(req.body.offer);
    if (!c || c.kind !== "plan") throw vlocityError(404, "INVOKE-404", `Offer ${req.body.offer} is not an orderable offer in ${catalogCode}`);
    const key = hexKey(), root = hexKey();
    const item: LineItem = {
      id: sfId("802"), lineItemKey: root, productCode: c.code, productName: c.name, quantity: 1, lineNumber: "0001", action: "Add",
      oneTimeCharge: c.oneOff, recurringCharge: c.recurring, parentLineItemKey: null, hierarchyPath: `01t${c.code}`, attributes: { ATT_RT_ContractTerm_ModSol: bb().config.contractTerm },
    };
    if (!req.body.address) throw new SimError(400, { errorCode: "INVALID_ADDRESS", error: "No usable address available" });
    const catalogCode = catalogOr404(String(req.params.catalogCode));
    check("createBasket", req.body);
    const c = byCode(req.body.offer);
    if (!c || c.kind !== "plan") throw vlocityError(404, "INVOKE-404", `Offer ${req.body.offer} is not an orderable offer in ${catalogCode}`);
    const key = hexKey(), root = hexKey();
    if (!req.body.address) throw new SimError(400, { errorCode: "INVALID_ADDRESS", error: "No usable address available" });
    const catalogCode = catalogOr404(String(req.params.catalogCode));
    check("createBasket", req.body);
  r.post("/bt-business/v3/vlocity-catalogs/catalogs/:catalogCode/basket", h((req, res) => {
    const catalogCode = catalogOr404(String(req.params.catalogCode));
    check("createBasket", req.body);
    const c = byCode(req.body.offer);
    if (!c || c.kind !== "plan") throw vlocityError(404, "INVOKE-404", `Offer ${req.body.offer} is not an orderable offer in ${catalogCode}`);
    const key = hexKey(), root = hexKey();
    const item: LineItem = {
      id: sfId("802"), lineItemKey: root, productCode: c.code, productName: c.name, quantity: 1, lineNumber: "0001", action: "Add",
      oneTimeCharge: c.oneOff, recurringCharge: c.recurring, parentLineItemKey: null, hierarchyPath: `01t${c.code}`, attributes: { ATT_RT_ContractTerm_ModSol: bb().config.contractTerm },
    };
    const b: Basket = { cartContextKey: key, contextKey: hexKey(), bundleContextKey: root, catalogCode, rootLineItemKey: root, items: [item] };
    store.put("basket", key, b);
    res.json(basketResponse(b));
  }));
  r.get("/bt-business/v3/vlocity-catalogs/catalogs/:catalogCode/basket/:cartContextKey", h((req, res) => {
    catalogOr404(String(req.params.catalogCode));
    res.json(basketResponse(basketOr404(String(req.params.cartContextKey))));
  }));

  // 4/5 update basket or add child product (spec POST; doc PUT)
  const updateBasket = h((req, res) => {
    catalogOr404(String(req.params.catalogCode));
    const b = basketOr404(String(req.params.cartContextKey));
    check("updateBasket", req.body);
    const body = req.body;
    if (/^addwithnoconfig$/i.test(body.basketAction)) {
      const parent = b.items.find((i) => i.lineItemKey === body.parentLineItemKey);
      if (!parent) throw vlocityError(404, "INVOKE-404", `Parent line item ${body.parentLineItemKey} not found`);
      const c = byCode(body.offer);
      if (!c) throw vlocityError(404, "INVOKE-404", `Product ${body.offer} not found`);
      const siblings = b.items.filter((i) => i.parentLineItemKey === parent.lineItemKey);
      const item: LineItem = {
        id: sfId("802"), lineItemKey: hexKey(), productCode: c.code, productName: c.name, quantity: 1, lineNumber: `${parent.lineNumber}.${String(siblings.length + 1).padStart(4, "0")}`,
        action: "Add", oneTimeCharge: c.oneOff, recurringCharge: c.recurring, parentLineItemKey: parent.lineItemKey, hierarchyPath: `${parent.hierarchyPath}<01t${c.code}`, attributes: {},
      };
      b.items.push(item);
      store.put("basket", b.cartContextKey, b);
      // Spec 5 response: cartContextKey + the added record(s)
      return res.json({ cartContextKey: b.cartContextKey, totalSize: 1, records: [item], messages: [], errorCode: "INVOKE-200", error: "OK" });
    }
    // updateBasket: quantity and attributes of a line item
    const it = b.items.find((i) => i.lineItemKey === body.lineItemKey);
    if (!it) throw vlocityError(404, "INVOKE-404", `Line item ${body.lineItemKey} not found`);
    if (body.Quantity !== undefined) {
      const q = Number(body.Quantity);
      if (!Number.isInteger(q) || q < 1 || q > 999) throw vlocityError(400, "INVALID_QUANTITY", "Quantity must be a whole number from 1 to 999");
      it.quantity = q;
    }
    for (const cat of body.attributeCategories?.records ?? [])
      for (const a of cat.productAttributes?.records ?? []) if (a.code) it.attributes[a.code] = String(a.userValues ?? a.value ?? "");
    store.put("basket", b.cartContextKey, b);
    res.json(basketResponse(b));
  });
  r.post("/bt-business/v3/vlocity-catalogs/catalogs/:catalogCode/basket/:cartContextKey", updateBasket);
  r.put("/bt-business/v3/vlocity-catalogs/catalogs/:catalogCode/basket/:cartContextKey", updateBasket);

  // 6 SmartComms: generate a document (pre-contract summary / contract) as a PDF in the envelope
  r.post("/external/v1/smartcomms/documents", h((req, res) => {
    check("postDocuments", req.body);
    let data: any = {};
    try { data = JSON.parse(Buffer.from(String(req.body.transactionData ?? ""), "base64").toString("utf-8") || "{}"); } catch { /* xml or opaque: still generate */ }
    const o = data.orderId ? store.get<Order>("order", data.orderId) : undefined;
    const lines = [
      `Business Broadband - ${data.documentType ?? "Pre-contract summary"} (LOCAL SIMULATION)`,
      `Generated: ${now()}`,
      ...(data.customer ? [`Customer: ${data.customer}`] : []),
      ...(o ? [`Order: ${o.orderNumber} (${o.orderId})`, `Contract: ${bb().config.contractMonths} months`, "", ...o.items.map((i) => `${i.productName} x${i.quantity}: monthly £${i.effectiveRecurringCharge.toFixed(2)}, one-off £${i.effectiveOneTimeCharge.toFixed(2)}`), "", `Total monthly (ex VAT): £${totals(o).recurring.toFixed(2)}`, `Total one-off (ex VAT): £${totals(o).oneTime.toFixed(2)}`] : (data.lines ?? [])),
      "", "Prices rise each year on 1 April by £4 a month (ex VAT).",
    ];
    const pdf = textPdf(String(data.documentType ?? "Pre-contract summary"), lines);
    const docId = hexKey();
    store.put("document", docId, { id: docId, orderId: o?.orderId ?? null, createdAt: now() });
    res.json({
      envelopes: [{ masterChannel: { channelId: 1, channelType: 1, channelName: "PDF", documentName: `${data.documentType ?? "Pre-contract summary"}.pdf`, mimeType: "application/pdf", data: pdf.toString("base64"), properties: [{ name: "documentId", value: docId }] }, slaveChannels: [] }],
      previewKey: null, dataModelValuesLocation: null, numberTransactions: 1, jobMessages: [], exceptions: [],
    });
  }));

  // 7 / 13.2 record types and accounts (Business, Billing, Service/site)
  const RECORD_TYPES = [
    { Id: "0123L0000008nyOQAQ", Name: "Billing", SobjectType: "Account" },
    { Id: "0123L0000008nyPQAQ", Name: "Service", SobjectType: "Account" },
    { Id: "0123L0000008nyQQAQ", Name: "Address", SobjectType: "vlocity_cmt__Premises__c" },
    { Id: "0123L0000008nyRQAQ", Name: "Business", SobjectType: "Account" }, // ASSUMED: customer (root) account
  ];
  r.get("/bt-business/v65/vlocity-accounts/record-types", h((_req, res) => res.json({
    totalSize: RECORD_TYPES.length, done: true,
    records: RECORD_TYPES.map((t) => ({ attributes: { type: "RecordType", url: `/services/data/v62.0/sobjects/RecordType/${t.Id}` }, ...t })),
  })));
  r.post("/bt-business/v65/vlocity-accounts", h((req, res) => {
    const body = req.body ?? {};
    const isBusiness = body.RecordTypeId === "0123L0000008nyRQAQ";
    // Business (root) accounts have no parent yet: ASSUMED; Billing/Service accounts validated against the spec
    if (!isBusiness) check("createAccount", body);
    else if (!body.Name) throw sfError(400, "REQUIRED_FIELD_MISSING", "Required fields are missing: [Name]", ["Name"]);
    if (!RECORD_TYPES.some((t) => t.Id === body.RecordTypeId)) throw sfError(400, "INVALID_CROSS_REFERENCE_KEY", "Record Type ID: this ID value isn't valid for the user", ["RecordTypeId"]);
    if (!isBusiness && !store.get<Account>("account", body.ParentId)) throw sfError(400, "INVALID_CROSS_REFERENCE_KEY", `Parent account ${body.ParentId} not found`, ["ParentId"]);
    if (body.vlocity_cmt__PremisesId__c && !store.get("premises", body.vlocity_cmt__PremisesId__c)) throw sfError(400, "INVALID_CROSS_REFERENCE_KEY", "Premises not found", ["vlocity_cmt__PremisesId__c"]);
    const id = sfId("001");
    store.put<Account>("account", id, { id, ...body, ParentId: body.ParentId || null, RootAccountId: body.vlocity_cmt__RootAccountId__c || id, createdAt: now() });
    res.status(201).json({ id, success: true, errors: [] });
  }));
  r.post("/bt-business/v65/vlocity-accounts/contact-relations", h((req, res) => {
    check("createAccountContactRelation", req.body);
    if (!store.get("account", req.body.AccountId)) throw sfError(400, "INVALID_CROSS_REFERENCE_KEY", "Account not found", ["AccountId"]);
    const id = sfId("07k");
    store.put("contactRelation", id, { id, ...req.body });
    res.status(201).json({ id, success: true, errors: [] });
  }));

  // 8 / 13.1 Customer Service Account by order (ASSUMED: a Service account under the order's business account)
  r.post("/external/salesforce/v1/customerServiceAccount", h((req, res) => {
    check("getServiceAccountDetails", req.body);
    const o = orderOr404(String(req.body.orderId));
    if (!o.customerServiceAccountId) {
      const billing = store.get<Account>("account", o.accountId);
      const id = sfId("001");
      store.put<Account>("account", id, { id, Name: `CSA ${o.orderNumber}`, RecordTypeId: "0123L0000008nyPQAQ", ParentId: (billing?.ParentId as string) ?? o.accountId, createdAt: now() });
      o.customerServiceAccountId = id;
      store.put("order", o.orderId, o);
    }
    res.json([{ customerServiceAccountId: o.customerServiceAccountId }]);
  }));

  // 9 create order (cart) from basket
  r.post("/bt-business/v3/vlocity-carts", h((req, res) => {
    check("createCartFromBasketKey", req.body);
    const b = basketOr404(req.body.cartContextKey);
    catalogOr404(req.body.catalogCode);
    if (!store.get<Account>("account", req.body.accountId)) throw vlocityError(404, "INVOKE-404", `Account ${req.body.accountId} not found`);
    const orderId = sfId("801");
    const o: Order = refreshOrder({
      orderId, orderNumber: nextOrderNumber(), accountId: req.body.accountId, catalogCode: b.catalogCode, cartContextKey: b.cartContextKey, status: "Draft",
      items: b.items.map((i) => ({ ...i, adjustments: [], effectiveRecurringCharge: 0, effectiveOneTimeCharge: 0 })),
      customerServiceAccountId: null, riskAssessmentId: null, premisesId: null, siteAccountId: null, contractIds: [], tmf: null, createdAt: now(),
    });
    store.put("order", orderId, o);
    res.json({
      actions: { cartItems: { rest: { params: {}, method: "GET", link: `/bt-business/v2/cpq-vlocity-carts/${orderId}/items` }, remote: { params: {} }, client: { records: [], params: {} } } },
      orderNumber: o.orderNumber, orderId, errorCode: "INVOKE-200", error: "OK",
    });
  }));

  // 10 CPQ cart: summary, items, update items, pricing adjustments, delete item
  const CPQ = "/bt-business/v2/cpq-vlocity-carts";
  r.get(`${CPQ}/:cartId`, h((req, res) => {
    const o = orderOr404(String(req.params.cartId)); const t = totals(o);
    res.json({ totalSize: 1, messages: [{ severity: "INFO", messageId: "", code: 0, message: "Successfully completed" }], records: [{
      messages: [], Id: fld("Id", o.orderId, "Id", "ID"), OrderNumber: fld("OrderNumber", o.orderNumber, "Order Number"), AccountId: fld("AccountId", o.accountId, "Account ID", "REFERENCE"),
      Status: fld("Status", o.status, "Status"), vlocity_cmt__EffectiveRecurringTotal__c: fld("vlocity_cmt__EffectiveRecurringTotal__c", t.recurring, "Recurring Total"),
      vlocity_cmt__EffectiveOneTimeTotal__c: fld("vlocity_cmt__EffectiveOneTimeTotal__c", t.oneTime, "One Time Total"), EffectiveDate: fld("EffectiveDate", o.createdAt.slice(0, 10), "Effective Date", "DATE"),
    }] });
  }));
  r.get(`${CPQ}/:cartId/items`, h((req, res) => {
    const o = orderOr404(String(req.params.cartId));
    res.json({ totalSize: o.items.length, messages: [], records: o.items.map((i) => cpqItem(o, i)) });
  }));
  const putItems = h((req, res) => {
    const o = orderOr404(String(req.params.cartId ?? req.params.cartKey));
    check("putCartsItems", req.body);
    const records: any[] = req.body?.items?.records ?? [];
    for (const rec of records) {
      const id = rec.Id?.value ?? rec.Id;
      const it = o.items.find((i) => i.id === id);
      if (!it) throw vlocityError(404, "INVOKE-404", `Cart item ${id} not found`);
      const q = rec.Quantity?.value ?? rec.Quantity;
      if (q !== undefined) it.quantity = Number(q);
      for (const cat of rec.attributeCategories?.records ?? []) for (const a of cat.productAttributes?.records ?? []) if (a.code) it.attributes[a.code] = String(a.userValues ?? "");
    }
    refreshOrder(o); store.put("order", o.orderId, o);
    res.json({ totalSize: String(o.items.length), messages: [{ severity: "INFO", messageId: "", code: 161, message: "Successfully updated." }], actions: {}, records: o.items.map((i) => cpqItem(o, i)) });
  });
  r.put(`${CPQ}/:cartId/items`, putItems);
  r.put(`${CPQ}/:cartKey`, putItems); // doc 10.3 path
  const pricing = h((req, res) => {
    const o = orderOr404(String(req.params.cartId));
    check("postCartsPricing", req.body);
    const it = o.items.find((i) => i.id === req.params.itemId || i.lineItemKey === req.params.itemId);
    if (!it) throw vlocityError(404, "INVOKE-404", `Cart item ${req.params.itemId} not found`);
    for (const a of req.body.adjustments ?? []) {
      if (isNaN(Number(a.AdjustmentValue))) throw vlocityError(400, "INVALID_ADJUSTMENT", "AdjustmentValue must be numeric, e.g. \"-50\"");
      it.adjustments.push(a);
    }
    refreshOrder(o); store.put("order", o.orderId, o);
    res.json({ totalSize: 1, messages: [{ severity: "INFO", messageId: "", code: 0, message: "Adjustment applied." }], records: [cpqItem(o, it)] });
  });
  r.post(`${CPQ}/:cartId/items/:itemId/pricing`, pricing);
  r.put(`${CPQ}/:cartId/items/:itemId/pricing`, pricing);
  r.delete(`${CPQ}/:cartId/items/:itemId`, h((req, res) => {
    const o = orderOr404(String(req.params.cartId));
    const it = o.items.find((i) => i.id === req.params.itemId);
    if (!it) throw vlocityError(404, "INVOKE-404", `Cart item ${req.params.itemId} not found`);
    if (!it.parentLineItemKey) throw vlocityError(400, "CANNOT_DELETE_ROOT", "The root offer can't be deleted");
    o.items = o.items.filter((i) => i.id !== it.id && i.parentLineItemKey !== it.lineItemKey);
    refreshOrder(o); store.put("order", o.orderId, o);
    res.json({ totalSize: 0, messages: [{ code: "152", severity: "INFO", message: "Successfully deleted." }] });
  }));

  // 11 contract storage (ContentVersion)
  r.post("/external/salesforce/v64.0/contentVersion", h((req, res) => {
    check("postContentVersion", req.body);
    if (!req.body.VersionData) throw sfError(400, "REQUIRED_FIELD_MISSING", "Required fields are missing: [VersionData]", ["VersionData"]);
    const id = sfId("068");
    store.put("contentVersion", id, { id, Title: req.body.Title, PathOnClient: req.body.PathOnClient, FirstPublishLocationId: req.body.FirstPublishLocationId, size: String(req.body.VersionData).length, createdAt: now() });
    const o = req.body.FirstPublishLocationId && store.get<Order>("order", req.body.FirstPublishLocationId);
    if (o) { o.contractIds.push(id); store.put("order", o.orderId, o); }
    res.json({ id, success: true, errors: [] });
  }));

  // 12 credit check (TMF696): 202 Accepted, then poll GET /{id}. ASSUMED outcome: familyName "Decline" -> rejected, "Refer" -> held
  r.post("/tmf/riskManagement/v5/productOrderRiskAssessment", h((req, res) => {
    check("createProductOrderRiskAssessment", req.body);
    const orderId = req.body?.productOrder?.id;
    const o = orderId ? store.get<Order>("order", orderId) : undefined;
    if (!o) throw new SimError(404, { code: "404", reason: "Not found", message: `productOrder ${orderId ?? "(missing)"} not found` });
    const party = req.body?.partyRole?.party ?? {};
    if (party.birthDate) {
      const age = (Date.now() - Date.parse(party.birthDate)) / (365.25 * 864e5);
      if (!(age >= 18)) throw new SimError(422, { code: "422", reason: "Unprocessable", message: "Applicant must be 18 or over" });
    }
    const id = sfId("a1R");
    const risk: Risk = { id, productOrderId: o.orderId, familyName: String(party.familyName ?? ""), birthDate: party.birthDate, createdAt: now(), request: req.body };
    store.put("risk", id, risk);
    o.riskAssessmentId = id; store.put("order", o.orderId, o);
    res.status(202).location(`/tmf/riskManagement/v5/productOrderRiskAssessment/${id}`).json(riskView(risk));
  }));
  r.get("/tmf/riskManagement/v5/productOrderRiskAssessment/:id", h((req, res) => {
    const risk = store.get<Risk>("risk", String(req.params.id));
    if (!risk) throw new SimError(404, { code: "404", reason: "Not found", message: "Risk assessment not found" });
    res.json(riskView(risk));
  }));

  // 13.3 premises (address)
  r.post("/bt-business/v65/vlocity-accounts/premises", h((req, res) => {
    check("createPremisesAddress", req.body);
    const id = sfId("a0P");
    store.put("premises", id, { Id: id, ...req.body });
    res.status(201).json({ id, success: true, errors: [] });
  }));

  // 14 submit order / start fulfilment (TMF622 PATCH); also GET and list
  const patchOrder = h((req, res) => {
    const o = orderOr404(String(req.params.id));
    const body = req.body ?? {};
    if (o.tmf && o.tmf.state !== "pending") throw new SimError(409, { code: "409", reason: "Conflict", message: `Order ${o.orderId} is already ${o.tmf.state}` });
    const problems = [!o.customerServiceAccountId && "customer service account (step 8)", !o.riskAssessmentId && "credit check (step 12)", !o.contractIds.length && "contract (step 11)"].filter(Boolean);
    if (problems.length) throw new SimError(422, { code: "422", reason: "Unprocessable", message: `Order is missing: ${problems.join(", ")}` });
    const risk = store.get<Risk>("risk", o.riskAssessmentId!);
    if (risk && riskView(risk).state === "done" && riskView(risk).riskAssessmentResult?.status === "rejected")
      throw new SimError(422, { code: "422", reason: "Unprocessable", message: "Credit check rejected: the order can't be submitted" });
    const when = body.requestedCompletionDate ?? body.requestedStartDate;
    if (when && Date.parse(when) < Date.now() - 864e5) throw new SimError(400, { code: "400", reason: "Bad request", message: "requestedCompletionDate can't be in the past" });
    o.tmf = { state: "acknowledged", requestedCompletionDate: body.requestedCompletionDate, requestedStartDate: body.requestedStartDate, orderDate: now(), patch: body };
    o.status = "Submitted";
    store.put("order", o.orderId, o);
    void publishEvent(o, "ProductOrderCreateEvent");
    scheduleFulfilment(o.orderId);
    res.json(tmfOrder(o));
  });
  r.patch("/tmf/productordermanagement/v5/productOrder/:id", patchOrder);
  r.patch("/tmf/productordermanagement/v5/product/:id", patchOrder); // doc path
  r.get("/tmf/productordermanagement/v5/productOrder/:id", h((req, res) => res.json(tmfOrder(orderOr404(String(req.params.id))))));
  r.get("/tmf/productordermanagement/v5/productOrder", h((req, res) => {
    const state = req.query.state ? String(req.query.state) : undefined;
    const list = store.list<Order>("order", (o) => !!o.tmf && (!state || o.tmf.state === state)).map(tmfOrder);
    const offset = Number(req.query.offset ?? 0), limit = Number(req.query.limit ?? 50);
    res.set("X-Total-Count", String(list.length)).set("X-Result-Count", String(list.slice(offset, offset + limit).length)).json(list.slice(offset, offset + limit));
  }));

  // 15 notifications: SCS endpoint (Vlocity -> SCS) and the marketplace status callback (SCS -> marketplace)
  r.post("/tmf/productordermanagement/v4/productorder/notification", h((req, res) => {
    const id = req.body?.event?.productOrder?.id;
    const o = id ? store.get<Order>("order", id) : undefined;
    if (!o) throw new SimError(400, { code: "400", reason: "Bad request", message: "event.productOrder.id must reference an existing order" });
    if (req.body?.event?.productOrder?.state && o.tmf) { o.tmf.state = req.body.event.productOrder.state; store.put("order", o.orderId, o); }
    void publishEvent(o, req.body?.eventType ?? "ProductOrderStateChangeEvent");
    res.status(204).end();
  }));
  // ASSUMED: marketplace status-callback receiver (default CALLBACK_URL target) + read-back for the UI/tests
  r.post("/bt/marketplace/status-callback-service/v1/status/tmf622", h((req, res) => { store.put("event", hexKey(), { ...req.body, orderId: req.body?.event?.productOrder?.id, receivedBy: "marketplace" }); res.status(204).end(); }));
  r.get("/bt/marketplace/status-callback-service/v1/status/tmf622/:orderId", h((req, res) => {
    const events = store.list<{ orderId: string; receivedBy?: string; eventTime: string }>("event", (e) => e.orderId === req.params.orderId && !e.receivedBy);
    res.json(events.sort((a, b) => a.eventTime.localeCompare(b.eventTime)));
  }));

  // Simulator index: every step, its path and spec (handy for testers)
  r.get("/bb-clj", (_req, res) => res.json({ journey: "BB Customer Led Journey", catalogCode: CATALOG_CODES[0], steps: ROUTES.map(({ step, method, apigee, operationId, spec, note }) => ({ step, method: method.toUpperCase(), path: apigee, operationId, spec, note })) }));

  // errors: Vlocity/Salesforce/TMF styles as thrown
  r.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SimError) return res.status(err.status).json(err.body);
    next(err);
  });
  return r;
}

/** Risk assessment view: acknowledged for ~2s, then done with a result (ASSUMED rules). */
function riskView(risk: Risk) {
  const elapsed = Date.now() - Date.parse(risk.createdAt);
  const done = elapsed > Number(process.env.RISK_MS ?? 2000);
  const name = risk.familyName.toLowerCase();
  const status = name === "decline" ? "rejected" : name === "refer" ? "referred" : "approved";
  return {
    id: risk.id,
    href: `/tmf/riskManagement/v5/productOrderRiskAssessment/${risk.id}`,
    "@type": "ProductOrderRiskAssessment",
    state: done ? "done" : "acknowledged",
    productOrder: { id: risk.productOrderId, "@type": "ProductOrderRef" },
    ...(done ? { riskAssessmentResult: { "@type": "RiskAssessmentResult", status, overallScore: status === "approved" ? 82 : status === "referred" ? 55 : 21, characteristic: [{ name: "creditCheckOutcome", value: status.toUpperCase() }] } } : {}),
  };
}
