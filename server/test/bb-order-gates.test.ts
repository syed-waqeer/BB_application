// SDLC-584 order gates on the BB Customer Led Journey API: submit needs an approved credit check and a
// recorded site; one basket gives one order; an order is submitted once.
// Run: DATA_DIR=../bb_clj_screens/data DB_FILE=:memory: npx tsx --test test/*.test.ts
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createApp } from "../src/app.js";

const CAT = "CTLG_SME_Digital_Broadband";
let server: Server;
let base = "";

before(async () => {
  delete process.env.API_KEY;
  server = createApp().listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => new Promise<void>((resolve) => server.close(() => resolve())));

async function call(method: string, path: string, body?: unknown): Promise<{ status: number; json: any }> {
  const res = await fetch(base + path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : undefined };
}
const ok = async (method: string, path: string, body?: unknown) => {
  const r = await call(method, path, body);
  assert.ok(r.status < 300, `${method} ${path} -> ${r.status}: ${JSON.stringify(r.json)}`);
  return r.json;
};

/** Basket, accounts, order, CSA and stored contract: everything submit needs except credit and site. */
async function draftOrder() {
  const offers = await ok("GET", `/bt-business/v3/vlocity-catalogs/catalogs/${CAT}/offers`);
  const basket = await ok("POST", `/bt-business/v3/vlocity-catalogs/catalogs/${CAT}/basket`, { basketAction: "AddWithNoConfig", offer: offers.offers[0].ProductCode });
  const types = await ok("GET", "/bt-business/v65/vlocity-accounts/record-types");
  const rt = (n: string) => types.records.find((t: { Name: string }) => t.Name === n).Id;
  const business = await ok("POST", "/bt-business/v65/vlocity-accounts", { Name: "Testabc", RecordTypeId: rt("Business") });
  const billing = await ok("POST", "/bt-business/v65/vlocity-accounts", {
    Name: "Testabc Billing", AccountNumber: "GP65656", ParentId: business.id, RecordTypeId: rt("Billing"), vlocity_cmt__BillDeliveryMethod__c: "Electronic Statements Online",
    vlocity_cmt__BillFormat__c: "Summary", vlocity_cmt__BillFrequency__c: "Monthly", vlocity_cmt__RootAccountId__c: business.id, vlocity_cmt__Status__c: "Active",
  });
  const order = await ok("POST", "/bt-business/v3/vlocity-carts", { cartContextKey: basket.cartContextKey, catalogCode: CAT, accountId: billing.id });
  await ok("POST", "/external/salesforce/v1/customerServiceAccount", { orderId: order.orderId });
  const doc = await ok("POST", "/external/v1/smartcomms/documents", {
    batchConfigResId: "150800283", transactionDataType: "application/json", transactionRange: "1",
    transactionData: Buffer.from(JSON.stringify({ orderId: order.orderId, documentType: "Contract" })).toString("base64"),
  });
  await ok("POST", "/external/salesforce/v64.0/contentVersion", {
    Title: `Contract ${order.orderNumber}`, PathOnClient: "contract.pdf", ContentLocation: "S", FirstPublishLocationId: order.orderId, VersionData: doc.envelopes[0].masterChannel.data,
  });
  return { orderId: order.orderId as string, orderNumber: order.orderNumber as string, cartContextKey: basket.cartContextKey as string, billingId: billing.id as string, businessId: business.id as string, rt };
}

/** Step 12; familyName "Refer" / "Decline" gives referred / rejected. Waits for the result unless wait is false. */
async function creditCheck(orderId: string, familyName: string, wait = true) {
  const risk = await ok("POST", "/tmf/riskManagement/v5/productOrderRiskAssessment", {
    "@type": "ProductOrderRiskAssessment", productOrder: { id: orderId, "@type": "ProductOrderRef" },
    partyRole: { "@type": "PartyRole", role: "applicant", party: { "@type": "Individual", title: "Mr", givenName: "Test", familyName, birthDate: "1990-01-01", contactMedium: [] } },
    relatedPlace: { "@type": "RelatedPlace", role: "home", place: [{ role: "home", address: { streetNr: "18", streetName: "King Street", postcode: "SP2 0AX", city: "Salisbury", country: "United Kingdom" } }] },
  });
  for (let i = 0; wait && i < 40; i++) {
    const v = await ok("GET", `/tmf/riskManagement/v5/productOrderRiskAssessment/${risk.id}`);
    if (v.state === "done") return v.riskAssessmentResult.status as string;
    await new Promise((r) => setTimeout(r, 200));
  }
  return "pending";
}

async function recordSite(o: Awaited<ReturnType<typeof draftOrder>>) {
  const prem = await ok("POST", "/bt-business/v65/vlocity-accounts/premises", {
    RecordTypeId: o.rt("Address"), vlocity_cmt__StreetAddress__c: "18 King Street", vlocity_cmt__City__c: "Salisbury", vlocity_cmt__Country__c: "United Kingdom", vlocity_cmt__PostalCode__c: "SP2 0AX", vlocity_cmt__Status__c: "Active",
  });
  await ok("POST", "/bt-business/v65/vlocity-accounts", { Name: "Testabc site", vlocity_cmt__PremisesId__c: prem.id, ParentId: o.businessId, RecordTypeId: o.rt("Service"), vlocity_cmt__RootAccountId__c: o.businessId, vlocity_cmt__Status__c: "Active" });
}

const submit = (orderId: string) => {
  const start = new Date(Date.now() + 7 * 864e5).toISOString();
  return call("PATCH", `/tmf/productordermanagement/v5/productOrder/${orderId}`, { "@type": "ProductOrder", requestedCompletionDate: start, requestedStartDate: start });
};

test("approved credit and a recorded site: the order is submitted once, with a numeric order number", async () => {
  const o = await draftOrder();
  assert.match(o.orderNumber, /^\d+$/);
  assert.equal(await creditCheck(o.orderId, "User"), "approved");
  await recordSite(o);
  const first = await submit(o.orderId);
  assert.equal(first.status, 200, JSON.stringify(first.json));
  assert.equal(first.json.state, "acknowledged");
  const second = await submit(o.orderId);
  assert.equal(second.status, 409);
});

test("referred credit: submit does not succeed", async () => {
  const o = await draftOrder();
  assert.equal(await creditCheck(o.orderId, "Refer"), "referred");
  await recordSite(o);
  const r = await submit(o.orderId);
  assert.equal(r.status, 422);
  assert.match(r.json.message, /referred/i);
});

test("rejected credit: submit fails with a clear message", async () => {
  const o = await draftOrder();
  assert.equal(await creditCheck(o.orderId, "Decline"), "rejected");
  await recordSite(o);
  const r = await submit(o.orderId);
  assert.equal(r.status, 422);
  assert.match(r.json.message, /rejected/i);
});

test("credit check still in progress: submit does not succeed", async () => {
  const o = await draftOrder();
  await creditCheck(o.orderId, "User", false);
  await recordSite(o);
  const r = await submit(o.orderId);
  assert.equal(r.status, 422);
  assert.match(r.json.message, /in progress/i);
});

test("no site and premises recorded: submit does not succeed", async () => {
  const o = await draftOrder();
  assert.equal(await creditCheck(o.orderId, "User"), "approved");
  const r = await submit(o.orderId);
  assert.equal(r.status, 422);
  assert.match(JSON.stringify(r.json), /site and premises/);
});

test("the same basket gives the same order", async () => {
  const o = await draftOrder();
  const again = await ok("POST", "/bt-business/v3/vlocity-carts", { cartContextKey: o.cartContextKey, catalogCode: CAT, accountId: o.billingId });
  assert.equal(again.orderId, o.orderId);
  assert.equal(again.orderNumber, o.orderNumber);
});
