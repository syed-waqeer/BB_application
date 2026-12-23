"use client";
/**
 * BB Customer Led Journey client: calls the JV integration steps (Apigee paths, spec payloads) in journey order.
 * Used by the broadband (bb) screens only; Digital Voice keeps the /api/v1 simulator endpoints.
 *
 *   Your details -> Next   : 4 create basket, 5 add children/quantities, 2 discounts            (go to checkout, once a business address is chosen)
 *                            7 record types + business/billing accounts, 9 order from basket, 8 CSA, 10.1/10.2 discounts
 *   Authorisation -> Next  : 12 credit check (202 + poll); only an approved result continues
 *   Delivery -> Next       : 13.1 CSA, 13.3 premises, 13.2 site account
 *   Payment                : 6 document (pre-contract summary / contract), 11 store contract, 14 submit (TMF622 PATCH)
 *   Confirmation           : 14 GET order + 15 status events
 */
import { API_URL, ApiError } from "./api";
import { catalogue, findProduct, planTypes } from "./catalogue";
import { effectiveAddOnQty } from "./pricing";
import { useOrder, type OrderState } from "./store";

export const JV_URL = API_URL.replace(/\/api\/v1\/?$/, "");
export const CATALOG = "CTLG_SME_Digital_Broadband";
const API_KEY = process.env.NEXT_PUBLIC_API_KEY;

/** Integration state kept with the order (persisted in the bb store). */
export interface BbClj {
  cartContextKey?: string; basketKey?: string; bundleContextKey?: string; rootLineItemKey?: string; rootHierarchyPath?: string;
  discountPercent?: number; businessAccountId?: string; billingAccountId?: string; orderId?: string; orderNumber?: string;
  csaId?: string; riskId?: string; riskStatus?: string; premisesId?: string; siteAccountId?: string; contractId?: string;
}

async function jv<T>(step: string, method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(JV_URL + path, {
      method,
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(API_KEY ? { "x-api-key": API_KEY } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(`Can't reach the integration API at ${JV_URL}. Is the backend running?`, 0, "API_UNREACHABLE");
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : undefined;
  // record request for the confirmation page ("Requests sent")
  const s = useOrder.getState();
  s.set({ sent: { ...s.sent, [`step ${step}: ${method} ${path.split("?")[0]}`]: body ?? null } });
  if (!res.ok) {
    const msg = data?.error && typeof data.error === "string" ? data.error : Array.isArray(data) ? data[0]?.message : data?.message ?? data?.error?.message;
    throw new ApiError(`Step ${step} failed: ${msg ?? res.status}`, res.status, data?.errorCode, data);
  }
  return data as T;
}

const get = () => useOrder.getState();
const clj = (): BbClj => get().integration as unknown as BbClj;
const save = (patch: Partial<BbClj>) => get().set({ integration: { ...get().integration, ...patch } });
const code = (name: string) => findProduct(name)?.productCode;
const planCodes = (): Record<string, string> => Object.fromEntries(catalogue.plans.map((p) => [p.type, p.productCode]));
const planCode = (_s: OrderState, t: string) => planCodes()[t];
/** What the Vlocity basket was built from; a different value means the UI basket changed since. */
const basketKey = (s: OrderState) => JSON.stringify([s.packages, s.addOns, s.devices]);

/** Go to checkout: build the Vlocity basket from the UI basket (steps 4, 5) and fetch available discounts (2). */
export async function goToCheckout() {
  const s = get();
  const plans = planTypes().filter((t) => (s.packages[t] ?? 0) > 0);
  if (!plans.length) throw new ApiError("Add at least one user to a package", 400);
  const base = `/bt-business/v3/vlocity-catalogs/catalogs/${CATALOG}/basket`;
  type BasketRes = { cartContextKey: string; records: { id: string; lineItemKey: string; productCode: string; productName: string; quantity: number; recurringCharge: number }[]; actions: { addChildBasketAction: { rest: { params: { bundleContextKey: string; parentLineItemKey: string; parentHierarchyPath: string } } } } };
  const b = await jv<BasketRes>("4", "POST", base, { basketAction: "AddWithNoConfig", offer: planCode(s, plans[0]) });
  const p = b.actions.addChildBasketAction.rest.params;
  const key = b.cartContextKey;
  const update = (lineItemKey: string, q: number) =>
    q > 1 && jv("4", "PUT", `${base}/${key}`, { basketAction: "updateBasket", bundleContextKey: p.bundleContextKey, lineItemKey, Quantity: String(q) });
  await update(p.parentLineItemKey, s.packages[plans[0]]);
  const add = async (offer: string | undefined, q: number) => {
    if (!offer || q < 1) return;
    const r = await jv<{ records: { lineItemKey: string }[] }>("5", "PUT", `${base}/${key}`, {
      bundleContextKey: p.bundleContextKey, basketAction: "addWithNoConfig", offer, parentHierarchyPath: p.parentHierarchyPath, parentLineItemKey: p.parentLineItemKey,
    });
    await update(r.records[0].lineItemKey, q);
  };
  for (const t of plans.slice(1)) await add(planCode(s, t), s.packages[t]); // ASSUMED: extra plans as lines under the first offer
  for (const [name, q] of Object.entries(s.addOns)) await add(code(name), effectiveAddOnQty(name, q, s.packages));
  for (const [name, q] of Object.entries(s.devices)) await add(code(name), q);
  const basket = await jv<BasketRes>("4", "GET", `${base}/${key}`);
  const d = await jv<{ actions: { recurringDiscounts: { discount: { amount: { value: number }[] }[] }[] } }>("2", "POST", "/v1/augmented-discounts/cart-discount", {
    cart: { cartId: key, items: basket.records.map((r) => ({ productName: r.productName, productCode: r.productCode, itemId: r.id, quantity: r.quantity, action: "Add", productPrice: [{ unit: "GBP", value: r.recurringCharge, productChargeType: "Recurring" }] })) },
    journeyType: "ACQUISITION", installationPostCode: s.checkout.businessAddress?.postcode ?? "", channel: "Online",
  });
  save({ cartContextKey: key, basketKey: basketKey(s), bundleContextKey: p.bundleContextKey, rootLineItemKey: p.parentLineItemKey, rootHierarchyPath: p.parentHierarchyPath, discountPercent: d.actions.recurringDiscounts[0]?.discount[0]?.amount[0]?.value });
}

/**
 * Your details: basket (4, 5, 2) if none yet or the UI basket changed, customer accounts (7), order from basket (9),
 * CSA (8), discount adjustments (10.1) and items (10.2). The same basket always yields the same order.
 */
export async function createOrder() {
  const s = get(), c = s.checkout, st = clj();
  if (!c.businessAddress) throw new ApiError("Please enter your business postcode and select an address", 400);
  if (!st.cartContextKey || st.basketKey !== basketKey(s)) await goToCheckout();
  const types = await jv<{ records: { Id: string; Name: string }[] }>("7", "GET", "/bt-business/v65/vlocity-accounts/record-types");
  const rt = (n: string) => types.records.find((t) => t.Name === n)!.Id;
  const business = await jv<{ id: string }>("7", "POST", "/bt-business/v65/vlocity-accounts", { Name: c.tradingName, RecordTypeId: rt("Business") });
  const billing = await jv<{ id: string }>("7", "POST", "/bt-business/v65/vlocity-accounts", {
    Name: `${c.tradingName} Billing`, AccountNumber: `BB${Date.now().toString().slice(-8)}`, ParentId: business.id, RecordTypeId: rt("Billing"),
    vlocity_cmt__BillDeliveryMethod__c: "Electronic Statements Online", vlocity_cmt__BillFormat__c: "Summary", vlocity_cmt__BillFrequency__c: "Monthly",
    vlocity_cmt__RootAccountId__c: business.id, vlocity_cmt__Status__c: "Active",
  });
  const order = await jv<{ orderId: string; orderNumber: string }>("9", "POST", "/bt-business/v3/vlocity-carts", { cartContextKey: clj().cartContextKey, catalogCode: CATALOG, accountId: billing.id });
  const [csa] = await jv<{ customerServiceAccountId: string }[]>("8", "POST", "/external/salesforce/v1/customerServiceAccount", { orderId: order.orderId });
  // 10.1: apply the offer as a pricing adjustment on each plan line when the customer entered the offer code
  if (s.offerCode && clj().discountPercent) {
    type Items = { records: { Id: { value: string }; Product2: { ProductCode: string }; adjustments?: { DetailType: string }[] }[] };
    const items = await jv<Items>("10.2", "GET", `/bt-business/v2/cpq-vlocity-carts/${order.orderId}/items`);
    const plans = new Set(Object.values(planCodes()));
    const discounted = (r: Items["records"][number]) => !!r.adjustments?.some((a) => a.DetailType === "DISCOUNT");
    for (const it of items.records.filter((r) => plans.has(r.Product2.ProductCode) && !discounted(r)))
      await jv("10.1", "PUT", `/bt-business/v2/cpq-vlocity-carts/${order.orderId}/items/${it.Id.value}/pricing`, {
        adjustments: [{ AdjustmentValue: String(-clj().discountPercent!), AdjustmentMethod: "Percent", DetailType: "DISCOUNT", PricingVariableCode: "REC_MNTH_STD_PRC", Field: "vlocity_cmt__RecurringCharge__c" }],
      });
  }
  await jv("10.2", "GET", `/bt-business/v2/cpq-vlocity-carts/${order.orderId}/items`);
  // The same basket returns the same order, which stays with the accounts it was created for
  if (order.orderId === st.orderId) save({ csaId: csa.customerServiceAccountId });
  else save({
    businessAccountId: business.id, billingAccountId: billing.id, orderId: order.orderId, orderNumber: order.orderNumber, csaId: csa.customerServiceAccountId,
    riskId: undefined, riskStatus: undefined, premisesId: undefined, siteAccountId: undefined, contractId: undefined,
  });
  get().set({ cartId: order.orderId });
}

/** Authorisation: TMF696 credit check, 202 then poll until done. Returns approved | referred | rejected. */
export async function creditCheck(): Promise<string> {
  const c = get().checkout, st = clj();
  const home = c.homeMode === "new" ? c.homeAddress : c.businessAddress;
  const r = await jv<{ id: string }>("12", "POST", "/tmf/riskManagement/v5/productOrderRiskAssessment", {
    "@type": "ProductOrderRiskAssessment",
    productOrder: { id: st.orderId, "@type": "ProductOrderRef" },
    partyRole: { "@type": "PartyRole", role: "applicant", party: { "@type": "Individual", title: c.title.replace(/\.$/, ""), givenName: c.firstName, familyName: c.lastName, birthDate: c.dob, contactMedium: [{ mediumType: "email", characteristic: { emailAddress: c.email } }] } },
    relatedPlace: { "@type": "RelatedPlace", role: "home", place: [{ role: "home", address: { streetNr: home?.streetNr ?? "", streetName: home?.streetName ?? "", postcode: home?.postcode ?? "", locality: home?.locality ?? "", city: home?.city ?? "", stateOrProvince: home?.county ?? "", country: home?.country ?? "United Kingdom" } }] },
  });
  for (let i = 0; i < 20; i++) {
    await new Promise((res) => setTimeout(res, 600));
    const v = await jv<{ state: string; riskAssessmentResult?: { status: string } }>("12", "GET", `/tmf/riskManagement/v5/productOrderRiskAssessment/${r.id}`);
    if (v.state === "done") { save({ riskId: r.id, riskStatus: v.riskAssessmentResult?.status }); return v.riskAssessmentResult?.status ?? "approved"; }
  }
  throw new ApiError("Step 12 failed: the credit check is taking too long. Please try again.", 504);
}

/** Delivery & setup: CSA (13.1), premises for the site/delivery address (13.3), site (service) account (13.2). */
export async function createSite() {
  const s = get(), c = s.checkout, st = clj();
  await jv("13.1", "POST", "/external/salesforce/v1/customerServiceAccount", { orderId: st.orderId });
  const a = c.deliveryMode === "new" && c.deliveryAddress ? c.deliveryAddress : c.businessAddress!;
  const prem = await jv<{ id: string }>("13.3", "POST", "/bt-business/v65/vlocity-accounts/premises", {
    RecordTypeId: "0123L0000008nyQQAQ", vlocity_cmt__StreetAddress__c: [a.streetNr, a.streetName].filter(Boolean).join(" "), vlocity_cmt__City__c: a.city,
    vlocity_cmt__State__c: a.county || a.locality, vlocity_cmt__Country__c: a.country, vlocity_cmt__PostalCode__c: a.postcode, BT_ExternalAddressId__c: a.id, vlocity_cmt__Status__c: "Active",
  });
  const site = await jv<{ id: string }>("13.2", "POST", "/bt-business/v65/vlocity-accounts", {
    Name: `${c.tradingName} - ${a.postcode}`, vlocity_cmt__PremisesId__c: prem.id, ParentId: st.businessAccountId, RecordTypeId: "0123L0000008nyPQAQ",
    vlocity_cmt__RootAccountId__c: st.businessAccountId, vlocity_cmt__Status__c: "Active",
  });
  save({ premisesId: prem.id, siteAccountId: site.id });
}

/** Step 6: SmartComms document as base64 PDF. */
export async function generateDocument(documentType: "Pre-contract summary" | "Contract") {
  const c = get().checkout, st = clj();
  const r = await jv<{ envelopes: { masterChannel: { data: string; documentName: string } }[] }>("6", "POST", "/external/v1/smartcomms/documents", {
    batchConfigResId: "150800283", transactionDataType: "application/json", transactionRange: "1",
    transactionData: btoa(JSON.stringify({ orderId: st.orderId, documentType, customer: `${c.title} ${c.firstName} ${c.lastName}, ${c.tradingName}` })),
  });
  return r.envelopes[0].masterChannel;
}

const CREDIT_STOP: Record<string, string> = {
  referred: "Your credit check was referred for a manual review, so this order can't be submitted yet. Your order has not been placed.",
  rejected: "Sorry, we can't continue with this order following the credit check. Your order has not been placed.",
};

/**
 * Payment -> Confirm: contract document (6), store it (11), submit order (14). Returns the UI's order result.
 * Submits once: an order already submitted returns its existing result instead of a second submission.
 */
export async function submitOrder() {
  const c = get().checkout, st = clj();
  if (st.riskStatus !== "approved")
    throw new ApiError(CREDIT_STOP[st.riskStatus ?? ""] ?? "Please complete the credit check on the Authorisation step before submitting your order.", 422);
  if (!st.siteAccountId) throw new ApiError("Please complete Delivery & setup before submitting your order.", 422);
  if (st.contractId) return submittedOrder(st);
  const doc = await generateDocument("Contract");
  const cv = await jv<{ id: string }>("11", "POST", "/external/salesforce/v64.0/contentVersion", {
    Title: `Contract ${st.orderNumber}`, PathOnClient: doc.documentName, ContentLocation: "S", FirstPublishLocationId: st.orderId, VersionData: doc.data,
  });
  const when = `${c.startDate}T06:30:00Z`;
  let o: { id: string; state: string };
  try {
    o = await jv<{ id: string; state: string }>("14", "PATCH", `/tmf/productordermanagement/v5/productOrder/${st.orderId}`, {
      "@type": "ProductOrder", requestedCompletionDate: when, requestedStartDate: when,
      billingAccount: { id: st.billingAccountId, "@type": "BillingAccountRef" },
      note: [{ text: c.signatory === "multiple" ? "Multiple signatories" : "Sole signatory", "@type": "Note" }],
    });
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    if (err.status === 409) { save({ contractId: cv.id }); return submittedOrder(st); }
    const reason = (err.details as { message?: string } | undefined)?.message;
    if (err.status === 422) throw new ApiError(`We couldn't submit your order${reason ? `: ${reason}` : ""}. Your order has not been placed.`, 422, err.code, err.details);
    throw err;
  }
  save({ contractId: cv.id });
  return { orderId: o.id, orderStatus: o.state.toUpperCase(), orderReferenceNumber: st.orderNumber ?? o.id };
}

async function submittedOrder(st: BbClj) {
  const o = await jv<{ id: string; state: string }>("14", "GET", `/tmf/productordermanagement/v5/productOrder/${st.orderId}`);
  return { orderId: o.id, orderStatus: o.state.toUpperCase(), orderReferenceNumber: st.orderNumber ?? o.id };
}

/** Confirmation page: TMF622 order state (14 GET) and step 15 status events. */
export async function orderStatus(orderId: string) {
  const [order, events] = await Promise.all([
    jv<{ state: string }>("14", "GET", `/tmf/productordermanagement/v5/productOrder/${orderId}`),
    jv<{ eventType: string; eventTime: string; event: { productOrder: { state: string } } }[]>("15", "GET", `/bt/marketplace/status-callback-service/v1/status/tmf622/${orderId}`),
  ]);
  return { state: order.state, events };
}

/** Step 3: postcode search (check deals). Returns our Address shape (premises carries it in `address`). */
export async function checkDeals(postcode: string) {
  const list = await jv<{ address: import("./address").Address }[]>("3", "GET", `/common/geographicAddressManagement/v1/geographicAddress?postcode=${encodeURIComponent(postcode)}`);
  return list.map((p) => p.address);
}
