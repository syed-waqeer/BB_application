// Logic tests for server-side pricing (src/pricing.ts), the source of truth for cart totals.
// Run: DATA_DIR=../bb_clj_screens/data DB_FILE=:memory: npx tsx --test test/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { journeys } from "../src/data.js";
import { deliveryCharge, eligibleUsers, planPrice, priceBasket, setupPrice, totalDevices, totalUsers, type Basket } from "../src/pricing.js";

const dv = journeys.dv;
const bb = journeys.bb;

const basket = (b: Partial<Basket>): Basket => ({
  companySize: "1-10",
  packages: {},
  additionalNumbers: 0,
  internationalBundle: null,
  addOns: {},
  devices: {},
  setupType: "self",
  offerCode: null,
  keepNumbers: "no",
  areaCode: "ABERDEEN (01224)",
  directory: "Do not add my number to any directory",
  ...b,
});

test("plan prices come from the journey's contract term", () => {
  assert.equal(planPrice(dv, "Essential"), 15);
  assert.equal(planPrice(dv, "Enhanced"), 18);
  assert.equal(planPrice(dv, "Extra"), 21);
  assert.equal(planPrice(bb, "Pro"), 36.48);
  assert.equal(planPrice(dv, "NoSuchPlan"), 0);
});

test("user and device counts", () => {
  assert.equal(totalUsers(dv, { Essential: 2, Enhanced: 1, Extra: 0 }), 3);
  assert.equal(totalUsers(dv, { Unknown: 5 }), 0, "plans not in the catalogue don't count");
  assert.equal(totalDevices({ a: 2, b: 3 }), 5);
  assert.equal(totalDevices({}), 0);
});

test("add-on eligibility follows the journey rules", () => {
  // DV: Webex Basic is only for Enhanced users
  assert.equal(eligibleUsers(dv, "Webex Basic", { Essential: 4, Enhanced: 1 }), 1);
  assert.equal(eligibleUsers(dv, "Webex Standard", { Essential: 4, Enhanced: 1, Extra: 2 }), 3);
  // No rule for the add-on: every user is eligible
  assert.equal(eligibleUsers(dv, "Digital Assist Pro", { Essential: 4, Enhanced: 1 }), 5);
});

test("DV delivery charge is tiered by number of devices", () => {
  assert.equal(deliveryCharge(dv, 0), 0);
  assert.equal(deliveryCharge(dv, 1), 10);
  assert.equal(deliveryCharge(dv, 10), 10);
  assert.equal(deliveryCharge(dv, 11), 15);
  assert.equal(deliveryCharge(dv, 100), 15);
  assert.equal(deliveryCharge(dv, 101), 25);
});

test("BB delivery is a flat charge", () => {
  assert.equal(deliveryCharge(bb, 1), 5.95);
  assert.equal(deliveryCharge(bb, 500), 5.95);
});

test("expert setup: base price covers 5 users, then a price per extra user", () => {
  assert.equal(setupPrice(dv, "Remote Expert Set Up", 3), 150);
  assert.equal(setupPrice(dv, "Remote Expert Set Up", 5), 150);
  assert.equal(setupPrice(dv, "Remote Expert Set Up", 7), 170);
  assert.equal(setupPrice(dv, "On-site Expert Setup", 8), 440);
  assert.equal(setupPrice(dv, "Not a setup", 8), 0);
});

test("matches the captured DV cart total (85 + 15 x 24 = 445)", () => {
  const t = priceBasket(dv, basket({ packages: { Essential: 1 }, devices: { "Yealink W73H": 1 } }));
  assert.equal(t.monthly, 15);
  assert.equal(t.oneOff, 85); // £75 handset + £10 delivery
  assert.equal(t.contractTotal, 445);
});

test("DV basket with offer, extras, add-on, devices and setup", () => {
  const t = priceBasket(dv, basket({
    packages: { Essential: 2, Enhanced: 1 },
    offerCode: "attributepromo3", // case-insensitive
    additionalNumbers: 2,
    internationalBundle: "100",
    addOns: { "Webex Basic": 1 },
    devices: { "Yealink T34W": 2 },
    setupType: "Remote Expert Set Up",
  }));
  const line = (k: string) => t.lines.find((l) => l.key === k);
  assert.equal(line("package-essential")?.monthly, 30);
  assert.equal(line("package-enhanced")?.monthly, 18);
  assert.equal(line("offer")?.monthly, -7.2); // 15% off the £48 of packages
  assert.equal(line("additional-numbers")?.monthly, 1.5);
  assert.equal(line("international")?.monthly, 10);
  assert.equal(line("addon-webex-basic")?.monthly, 2.5);
  assert.equal(line("device-yealink-t34w")?.oneOff, 150);
  assert.equal(line("delivery")?.oneOff, 10);
  assert.equal(line("setup-remote-expert-set-up")?.oneOff, 150);
  assert.equal(t.users, 3);
  assert.equal(t.devices, 2);
  assert.equal(t.monthly, 54.8);
  assert.equal(t.oneOff, 310);
  assert.equal(t.contractTotal, 1625.2); // 310 + 54.8 x 24
  // 24-month contract: one rise of £1 per user on 1 April 2027
  assert.deepEqual(t.priceRises, [{ date: "2027-04-01", monthly: 57.8 }]);
});

test("an unknown offer code gives no discount", () => {
  const t = priceBasket(dv, basket({ packages: { Essential: 1 }, offerCode: "NOPE" }));
  assert.equal(t.lines.find((l) => l.key === "offer"), undefined);
  assert.equal(t.monthly, 15);
});

test("self setup and empty quantities add no lines", () => {
  const t = priceBasket(dv, basket({ packages: { Essential: 1, Enhanced: 0 }, devices: { "Yealink T34W": 0 }, setupType: "self" }));
  assert.deepEqual(t.lines.map((l) => l.key), ["package-essential"]);
  assert.equal(t.oneOff, 0);
});

test("BB basket: PRO50 halves the package price, two £4 rises over 36 months", () => {
  const t = priceBasket(bb, basket({
    packages: { Pro: 2 },
    offerCode: "PRO50",
    devices: { "Smart Hub 3": 1 },
    setupType: "Engineer install and setup",
  }));
  assert.equal(t.monthly, 36.48); // 2 x 36.48 - 50%
  assert.equal(t.oneOff, 203.95); // 99 hub + 5.95 delivery + 99 install
  assert.deepEqual(t.priceRises, [
    { date: "2027-04-01", monthly: 44.48 },
    { date: "2028-04-01", monthly: 52.48 },
  ]);
});
