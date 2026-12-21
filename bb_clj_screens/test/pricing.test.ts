// Logic tests for the UI's pricing (lib/pricing.ts), run against the bundled journey data.
// Run: npx tsx --test test/*.test.ts
import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { setActiveJourney } from "@/lib/journey";
import { planMonthlyPrice } from "@/lib/catalogue";
import {
  computeTotals, deliveryCharge, effectiveAddOnQty, expertSetupPrice, internationalMonthly,
  isKnownOffer, monthlyAfterRises, priceAfterRises, totalUsers, withVat, type PricedState,
} from "@/lib/pricing";

afterEach(() => setActiveJourney("dv"));

const state = (s: Partial<PricedState>): PricedState => ({ packages: {}, additionalNumbers: 0, internationalBundle: null, ...s });

test("DV plan prices on the 24-month contract", () => {
  setActiveJourney("dv");
  assert.equal(planMonthlyPrice("Essential"), 15);
  assert.equal(planMonthlyPrice("Enhanced"), 18);
  assert.equal(planMonthlyPrice("Extra"), 21);
});

test("add-ons are capped at the number of eligible users", () => {
  setActiveJourney("dv");
  // Webex Basic is only for Enhanced users
  assert.equal(effectiveAddOnQty("Webex Basic", 3, { Essential: 2, Enhanced: 1 }), 1);
  assert.equal(effectiveAddOnQty("Webex Basic", 3, { Essential: 2 }), 0);
  assert.equal(totalUsers({ Essential: 2, Enhanced: 1, Extra: 0 }), 3);
});

test("DV delivery tiers: 1-10 £10, 11-100 £15, 101+ £25", () => {
  setActiveJourney("dv");
  assert.deepEqual([0, 1, 10, 11, 100, 101].map(deliveryCharge), [0, 10, 10, 15, 15, 25]);
});

test("expert setup and international bundle prices", () => {
  setActiveJourney("dv");
  assert.equal(expertSetupPrice("Remote Expert Set Up", 5), 150);
  assert.equal(expertSetupPrice("On-site Expert Setup", 8), 440); // 350 + 3 x 30
  assert.equal(expertSetupPrice("Not a setup", 8), 0);
  assert.equal(internationalMonthly("500"), 40);
  assert.equal(internationalMonthly(null), 0);
  assert.equal(internationalMonthly("999"), 0);
});

test("offer codes are matched case- and space-insensitively per journey", () => {
  setActiveJourney("dv");
  assert.equal(isKnownOffer(" attributepromo3 "), true);
  assert.equal(isKnownOffer("PRO50"), false);
  setActiveJourney("bb");
  assert.equal(isKnownOffer("pro50"), true);
});

test("DV order totals", () => {
  setActiveJourney("dv");
  const t = computeTotals(state({
    packages: { Essential: 2, Enhanced: 1 },
    offerCode: "ATTRIBUTEPROMO3",
    additionalNumbers: 2,
    internationalBundle: "100",
    addOns: { "Webex Basic": 3 }, // only 1 Enhanced user, so charged for 1
    devices: { "Yealink T34W": 2 },
    setupType: "Remote Expert Set Up",
  }));
  const line = (k: string) => t.lines.find((l) => l.key === k);
  assert.equal(line("offer")?.monthly, -7.2);
  assert.equal(line("addon-webex-basic")?.monthly, 2.5);
  assert.equal(line("delivery")?.oneOff, 10);
  assert.equal(t.users, 3);
  assert.equal(t.monthly, 54.8); // 48 - 7.20 + 1.50 + 10 + 2.50
  assert.equal(t.oneOff, 310); // 150 handsets + 10 delivery + 150 setup
  assert.equal(withVat(t.monthly, true), 65.76);
  assert.equal(withVat(t.monthly, false), 54.8);
  assert.ok(Math.abs(monthlyAfterRises(t, 1) - 57.8) < 1e-9, "£1 per user rise");
});

test("UI and server agree on the captured DV basket (85 one-off, 15 a month)", () => {
  setActiveJourney("dv");
  const t = computeTotals(state({ packages: { Essential: 1 }, devices: { "Yealink W73H": 1 }, setupType: "self" }));
  assert.equal(t.monthly, 15);
  assert.equal(t.oneOff, 85);
});

test("BB order totals: PRO50, flat delivery, £4 yearly rise", () => {
  setActiveJourney("bb");
  assert.equal(planMonthlyPrice("Pro"), 36.48);
  assert.equal(deliveryCharge(500), 5.95);
  const t = computeTotals(state({
    packages: { Pro: 2 },
    offerCode: "PRO50",
    devices: { "Smart Hub 3": 1 },
    setupType: "Engineer install and setup",
  }));
  assert.equal(t.monthly, 36.48);
  assert.equal(t.oneOff, 203.95);
  assert.equal(priceAfterRises("Essential", 2), 24.71 + 8);
});
