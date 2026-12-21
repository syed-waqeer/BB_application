// API tests: start the real Express app on a random port and call it over HTTP.
// Run: DATA_DIR=../bb_clj_screens/data DB_FILE=:memory: npx tsx --test test/*.test.ts
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createApp } from "../src/app.js";

let server: Server;
let base = "";

before(async () => {
  delete process.env.API_KEY;
  server = createApp().listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => new Promise<void>((resolve) => server.close(() => resolve())));

const get = (p: string) => fetch(base + p);
const post = (p: string, body: unknown) =>
  fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

const validBasket = {
  companySize: "1-10",
  packages: { Essential: 1 },
  devices: { "Yealink W73H": 1 },
  keepNumbers: "no",
  areaCode: "ABERDEEN (01224)",
  directory: "Do not add my number to any directory",
};

test("GET /health is up", async () => {
  const res = await get("/health");
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: "UP", journeys: ["dv", "bb"] });
});

test("GET /api/v1/journeys lists both journeys", async () => {
  const body = await (await get("/api/v1/journeys")).json();
  assert.deepEqual(body.map((j: { id: string }) => j.id), ["dv", "bb"]);
});

test("unknown journey is a 404", async () => {
  const res = await get("/api/v1/journeys/xx/catalogue");
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error.code, "JOURNEY_NOT_FOUND");
});

test("POST quote prices a valid basket", async (t) => {
  const res = await post("/api/v1/journeys/dv/quote", { basket: validBasket });
  assert.equal(res.status, 200, JSON.stringify(await res.clone().json()));
  const totals = await res.json();
  assert.equal(totals.monthly, 15);
  assert.equal(totals.oneOff, 85);
  assert.equal(totals.contractTotal, 445);
  t.diagnostic(`quote total ${totals.contractTotal}`);
});

test("POST quote rejects a malformed basket with 400", async () => {
  const res = await post("/api/v1/journeys/dv/quote", { basket: { ...validBasket, companySize: "huge" } });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error.code, "VALIDATION_ERROR");
});

test("POST quote rejects business rule problems with 422", async () => {
  const res = await post("/api/v1/journeys/dv/quote", {
    basket: { ...validBasket, packages: { Essential: 0 }, offerCode: "NOPE", addOns: { "Webex Basic": 1 } },
  });
  assert.equal(res.status, 422);
  const body = await res.json();
  assert.equal(body.error.code, "BASKET_INVALID");
  const paths = body.error.details.map((d: { path: string }) => d.path);
  assert.ok(paths.includes("packages"), "no users");
  assert.ok(paths.includes("offerCode"), "bad offer code");
  assert.ok(paths.includes("addOns.Webex Basic"), "Webex Basic needs an Enhanced user");
});

test("GET /addresses validates the postcode and finds addresses", async () => {
  assert.equal((await get("/api/v1/addresses?postcode=12345")).status, 400);
  const res = await get("/api/v1/addresses?postcode=ab10%201au");
  assert.equal(res.status, 200);
  const list = await res.json();
  assert.ok(list.length > 0, "captured AB10 1AU addresses are returned");
  for (const a of list) assert.equal(String(a.postcode).replace(/\s+/g, ""), "AB101AU");
});

test("API key is enforced when API_KEY is set", async () => {
  process.env.API_KEY = "secret";
  try {
    assert.equal((await get("/api/v1/journeys")).status, 401);
    assert.equal((await fetch(base + "/api/v1/journeys", { headers: { "x-api-key": "secret" } })).status, 200);
    assert.equal((await get("/health")).status, 200, "health stays public");
  } finally {
    delete process.env.API_KEY;
  }
});
