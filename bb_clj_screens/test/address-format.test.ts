// Logic tests for postcode/address helpers (lib/address.ts) and price formatting (lib/format.ts).
// Run: npx tsx --test test/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { formatAddress, isUkPostcode, normalisePostcode, payloadAddress, type Address } from "@/lib/address";
import { gbp, gbpShort, slug } from "@/lib/format";

const addr: Address = {
  id: "A1", uprn: "U1", streetNr: "14", streetName: "Netherkirkgate", postcode: "AB10 1AU",
  locality: "", city: "Aberdeen", county: "Aberdeenshire", country: "United Kingdom",
};

test("UK postcode check", () => {
  for (const ok of ["AB10 1AU", "ab10 1au", "SP2 0AX", "SP20AX", " M1 1AE ", "EC1A 1BB"]) assert.equal(isUkPostcode(ok), true, ok);
  for (const bad of ["", "12345", "AB10", "AB10 1A", "ABC 1AU"]) assert.equal(isUkPostcode(bad), false, bad);
});

test("postcode normalisation", () => {
  assert.equal(normalisePostcode("ab10 1au"), "AB101AU");
  assert.equal(normalisePostcode(" sp2  0ax "), "SP20AX");
});

test("address formatting skips empty parts", () => {
  assert.equal(formatAddress(addr), "14, Netherkirkgate, Aberdeen, Aberdeenshire, AB10 1AU");
  assert.equal(formatAddress(null), "");
  assert.equal(formatAddress(undefined), "");
});

test("address payload uses the captured field names", () => {
  assert.deepEqual(payloadAddress(addr), {
    addressIdentifier: "A1", city: "Aberdeen", country: "United Kingdom", locality: "",
    postcode: "AB10 1AU", streetName: "Netherkirkgate", streetNr: "14", uprn: "U1",
  });
});

test("money formatting", () => {
  assert.equal(gbp(1234.5), "£1,234.50");
  assert.equal(gbp(0), "£0.00");
  assert.equal(gbpShort(75), "£75");
  assert.equal(gbpShort(6.5), "£6.50");
});

test("test-id slugs", () => {
  assert.equal(slug("Yealink T34W"), "yealink-t34w");
  assert.equal(slug("11+"), "11plus");
  assert.equal(slug("  Static IP (5 addresses) "), "static-ip-5-addresses");
});
