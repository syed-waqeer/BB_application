/**
 * REST API for the ordering simulator. Base path /api/v1. Request/response shapes:
 *  - BT-captured (DV docx): address lookup, create_cart, manage_delivery_info, order submission, searchTimeSlotsV2.
 *  - ASSUMED (no capture): catalogue/reference, quote, OTP, customer, credit check, orders. Marked in openapi.yaml.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import swaggerUi from "swagger-ui-express";
import YAML from "yaml";
import { z } from "zod";
import { addresses, appointmentSlots, DIRECTORY_OPTIONS, findProduct, isJourneyId, journeys, JOURNEY_IDS, productsIn, type Journey } from "./data.js";
import { eligibleUsers, priceBasket, totalUsers, type Basket } from "./pricing.js";
import { carts, orders, otps } from "./db.js";
import { bbRouter } from "./bb/routes.js";
import { ROUTES, SPEC_FILES, swaggerSpecFor } from "./bb/specs.js";

// ---------- errors ----------
class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); }
}
const fail = (status: number, code: string, message: string, details?: unknown): never => { throw new ApiError(status, code, message, details); };
const parse = <T>(schema: z.ZodType<T>, body: unknown): T => {
  const r = schema.safeParse(body);
  if (!r.success) fail(400, "VALIDATION_ERROR", "Request body is invalid", r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  return (r as { data: T }).data;
};
const journeyOf = (id: unknown): Journey => (isJourneyId(id) ? journeys[id] : fail(404, "JOURNEY_NOT_FOUND", `Unknown journey "${String(id)}". Use one of: ${JOURNEY_IDS.join(", ")}`));
const cartOr404 = (id: string) => carts.get(id) ?? fail(404, "CART_NOT_FOUND", `Cart ${id} not found`);
const openCart = (id: string) => {
  const c = cartOr404(id);
  if (c.status !== "OPEN") fail(409, "CART_SUBMITTED", `Cart ${id} has already been submitted`);
  return c;
};

// ---------- schemas ----------
const qty = z.number().int().min(0).max(999);
const BasketSchema = z.object({
  companySize: z.enum(["1-10", "11+"]),
  packages: z.record(z.string(), qty),
  additionalNumbers: qty.default(0),
  internationalBundle: z.string().nullable().default(null),
  addOns: z.record(z.string(), qty).default({}),
  devices: z.record(z.string(), qty).default({}),
  setupType: z.string().default(""),
  offerCode: z.string().nullable().default(null),
  keepNumbers: z.enum(["yes", "no"]),
  areaCode: z.string().min(1),
  additionalAreaCode: z.string().optional(),
  directory: z.string().min(1),
});
const AddressSchema = z.object({ id: z.string(), postcode: z.string() }).passthrough();
const CustomerSchema = z.object({
  email: z.string().email(),
  businessType: z.string().min(1),
  tradingName: z.string().trim().min(1),
  businessAddress: AddressSchema,
  title: z.string().min(1),
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  phone: z.string().regex(/^0\d{9,10}$/, "UK phone number expected, e.g. 07999999999"),
  phone2: z.string().regex(/^0\d{9,10}$/).or(z.literal("")).optional(),
  emergencyName: z.string().trim().min(1),
  emergencyAddress: AddressSchema.nullable().optional(),
  marketing: z.array(z.enum(["Email", "Phone", "Post", "SMS"])).default([]),
});
const CreditCheckSchema = z.object({
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "yyyy-mm-dd expected"),
  homeAddress: AddressSchema,
  over3Years: z.boolean(),
  previousAddress: AddressSchema.nullable().optional(),
  consent: z.literal(true, { message: "Consent to the credit check is required" }),
});

/** Business validation of a basket against the journey catalogue (422 with all problems listed). */
function validateBasket(j: Journey, b: Basket) {
  const problems: { path: string; message: string }[] = [];
  const plans = j.catalogue.plans.map((p) => p.type);
  for (const k of Object.keys(b.packages)) if (!plans.includes(k)) problems.push({ path: `packages.${k}`, message: `Unknown package. Valid: ${plans.join(", ")}` });
  const users = totalUsers(j, b.packages);
  const max = j.reference.maxUsersBySize[b.companySize] ?? 999; // ASSUMED limits
  if (users < 1) problems.push({ path: "packages", message: "At least one user is required" });
  if (users > max) problems.push({ path: "packages", message: `Company size ${b.companySize} allows at most ${max} users` });
  const apps = productsIn(j, "Applications").map((p) => p.type);
  for (const [k, q] of Object.entries(b.addOns)) {
    if (!apps.includes(k)) problems.push({ path: `addOns.${k}`, message: "Unknown add-on" });
    else if (q > eligibleUsers(j, k, b.packages)) problems.push({ path: `addOns.${k}`, message: `Only ${eligibleUsers(j, k, b.packages)} eligible users for this add-on` });
  }
  const devices = productsIn(j, "Equipment").map((p) => p.type);
  for (const k of Object.keys(b.devices)) if (!devices.includes(k)) problems.push({ path: `devices.${k}`, message: "Unknown device" });
  const setups = productsIn(j, "ExpertSetup").map((p) => p.type);
  if (b.setupType && b.setupType !== "self" && !setups.includes(b.setupType)) problems.push({ path: "setupType", message: `Valid: self, ${setups.join(", ")}` });
  if (b.internationalBundle && !j.reference.internationalBundles.some((x) => x.id === b.internationalBundle)) problems.push({ path: "internationalBundle", message: "Unknown bundle" });
  if (!j.reference.areaCodes.list.includes(b.areaCode)) problems.push({ path: "areaCode", message: "Unknown area code. See GET /journeys/{journey}/reference" });
  if (b.additionalNumbers > 0 && b.additionalAreaCode && !j.reference.areaCodes.list.includes(b.additionalAreaCode)) problems.push({ path: "additionalAreaCode", message: "Unknown area code" });
  if (!DIRECTORY_OPTIONS.includes(b.directory)) problems.push({ path: "directory", message: `Valid: ${DIRECTORY_OPTIONS.join(" | ")}` });
  if (b.offerCode && b.offerCode.toUpperCase() !== j.offer.code) problems.push({ path: "offerCode", message: "Sorry, this offer code isn't valid" });
  if (problems.length) fail(422, "BASKET_INVALID", "The basket is not valid for this journey", problems);
}

const reference = (j: Journey) => ({
  journey: j.id, config: { name: j.config.name, shortName: j.config.shortName, contractTerm: j.config.contractTerm, contractMonths: j.config.contractMonths, annualPriceIncrement: j.config.annualPriceIncrement },
  ...j.reference, directoryOptions: DIRECTORY_OPTIONS, offers: [j.offer],
});
const ageOn = (dob: string, at = new Date()) => {
  const d = new Date(dob);
  return at.getFullYear() - d.getFullYear() - (at < new Date(at.getFullYear(), d.getMonth(), d.getDate()) ? 1 : 0);
};

// ---------- app ----------
export function createApp() {
  const app = express();
  app.use(cors());
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
  });
  app.use(express.json({ limit: "1mb" }));

  const spec = YAML.parse(fs.readFileSync(path.join(import.meta.dirname, "openapi.yaml"), "utf-8"));
  app.get("/health", (_req, res) => res.json({ status: "UP", journeys: JOURNEY_IDS }));
  app.get("/openapi.json", (_req, res) => res.json(spec));

  // JV specs (BB Customer Led Journey), served with paths rewritten to the Apigee URLs we implement
  const base = (req: Request) => `${req.protocol}://${req.get("host")}`;
  app.get("/specs/bb/:file.json", (req, res) => {
    const file = SPEC_FILES.find((f) => f.replace(/\.(json|yaml)$/, "") === req.params.file);
    if (!file) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Unknown spec" } });
    res.json(swaggerSpecFor(file, base(req)));
  });
  app.use("/docs", swaggerUi.serve, swaggerUi.setup(null, {
    explorer: true,
    customSiteTitle: "Ordering simulator API",
    swaggerOptions: {
      urls: [
        { url: "/openapi.json", name: "Simulator API: catalogue, OTP, carts (dv + bb UI)" },
        ...ROUTES.filter((r, i, all) => all.findIndex((x) => x.spec === r.spec) === i).map((r) => ({
          url: `/specs/bb/${r.spec.replace(/\.(json|yaml)$/, "")}.json`, name: `BB CLJ step ${r.step}: ${r.spec}`,
        })),
      ],
    },
  }));

  // Optional API key (set API_KEY when hosted). Health, docs and specs stay public.
  const requireKey = (req: Request, _res: Response, next: NextFunction) => {
    const key = process.env.API_KEY;
    if (key && req.header("x-api-key") !== key) return next(new ApiError(401, "UNAUTHORISED", "Missing or invalid x-api-key header"));
    next();
  };
  app.use("/api", requireKey);
  // BB Customer Led Journey: 15 steps at the Apigee paths (see src/bb/specs.ts ROUTES)
  app.use(["/bt-business", "/external", "/v1/augmented-discounts", "/discounts", "/common", "/tmf", "/bt"], requireKey);
  app.use(bbRouter());

  const r = express.Router();

  r.get("/journeys", (_req, res) => res.json(JOURNEY_IDS.map((id) => ({ id, name: journeys[id].config.name, testPostcode: journeys[id].config.testPostcode }))));
  r.get("/journeys/:journey/catalogue", (req, res) => res.json(journeyOf(req.params.journey).catalogue));
  r.get("/journeys/:journey/reference", (req, res) => res.json(reference(journeyOf(req.params.journey))));
  r.post("/journeys/:journey/quote", (req, res) => {
    const j = journeyOf(req.params.journey);
    const basket = parse(BasketSchema, req.body?.basket) as Basket;
    validateBasket(j, basket);
    res.json(priceBasket(j, basket));
  });

  // Captured: GET /order/api/address/?postcode=AB10%201AU&addressSource=ROBT -> array of BtGeographicAddress
  r.get("/addresses", (req, res) => {
    const pc = String(req.query.postcode ?? "").trim();
    if (!/^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i.test(pc)) fail(400, "INVALID_POSTCODE", "Please check the postcode and try again");
    const norm = pc.toUpperCase().replace(/\s+/g, "");
    res.json(addresses.filter((a) => String(a.postcode).replace(/\s+/g, "") === norm));
  });

  // ASSUMED: OTP. Test code is 9999 (as in screenshot 10); expires in 10 min; 5 attempts max.
  r.post("/otp/send", (req, res) => {
    const { email } = parse(z.object({ email: z.string().email("Please enter a valid business email address") }), req.body);
    otps.upsert(email.toLowerCase(), process.env.OTP_CODE ?? "9999", 600);
    res.json({ status: "SENT", expiresInSeconds: 600, codeLength: 4 });
  });
  r.post("/otp/verify", (req, res) => {
    const { email, code } = parse(z.object({ email: z.string().email(), code: z.string().regex(/^\d{4}$/, "4 digits expected") }), req.body);
    const row = otps.get(email.toLowerCase()) ?? fail(404, "OTP_NOT_FOUND", "No passcode was sent to this email. Send one first.");
    if (new Date(row.expires_at) < new Date()) fail(410, "OTP_EXPIRED", "The passcode has expired. Please request a new one.");
    if (row.attempts >= 5) fail(429, "OTP_LOCKED", "Too many attempts. Please request a new passcode.");
    if (row.code !== code) { otps.attempt(row.email); fail(400, "OTP_INCORRECT", "The passcode you entered is incorrect. Please try again."); }
    otps.verify(row.email);
    res.json({ verified: true, webexAccount: "UNKNOWN" });
  });

  // Captured: GraphQL searchTimeSlotsV2 (remote expert / engineer slots)
  r.post("/graphql", (req, res) => {
    const { query } = parse(z.object({ query: z.string(), variables: z.unknown().optional(), operationName: z.string().optional() }), req.body);
    if (!query.includes("searchTimeSlotsV2")) fail(400, "UNSUPPORTED_QUERY", "Only searchTimeSlotsV2 is available");
    res.json(appointmentSlots);
  });

  // Carts. Body = BT create_cart payload (captured shape) + "journey" + "basket" (ASSUMED extension used for pricing)
  r.post("/carts", (req, res) => {
    const body = parse(z.object({ journey: z.string(), basket: z.unknown(), userType: z.string().optional(), operations: z.array(z.unknown()).optional() }), req.body);
    const j = journeyOf(body.journey);
    const basket = parse(BasketSchema, body.basket) as Basket;
    validateBasket(j, basket);
    const totals = priceBasket(j, basket);
    const id = crypto.randomBytes(12).toString("hex"); // 24 hex chars, like the captured cart id
    const cart = carts.create({ id, journey: j.id, basket, totals, payloads: { create_cart: { userType: body.userType, operations: body.operations } } });
    res.status(201).json({ createCart: { id }, cart });
  });
  r.get("/carts/:id", (req, res) => res.json(cartOr404(req.params.id)));
  r.put("/carts/:id/basket", (req, res) => {
    const c = openCart(req.params.id);
    const j = journeyOf(c.journey);
    const basket = parse(BasketSchema, req.body?.basket) as Basket;
    validateBasket(j, basket);
    res.json(carts.update(c.id, { basket, totals: priceBasket(j, basket) }));
  });
  r.put("/carts/:id/customer", (req, res) => {
    const c = openCart(req.params.id);
    const customer = parse(CustomerSchema, req.body);
    if (!otps.get(customer.email.toLowerCase())?.verified) fail(403, "EMAIL_NOT_VERIFIED", "Verify the business email with a one-time passcode first");
    res.json(carts.update(c.id, { customer }));
  });
  // ASSUMED credit check: under 18 -> 422; last name "Decline" -> DECLINED; "Refer" -> REFERRED; else PASSED.
  r.post("/carts/:id/credit-check", (req, res) => {
    const c = openCart(req.params.id);
    if (!c.customer) fail(409, "CUSTOMER_MISSING", "Add customer details before the credit check");
    const input = parse(CreditCheckSchema, req.body);
    const age = ageOn(input.dob);
    if (isNaN(age) || age > 120) fail(422, "INVALID_DOB", "Please enter a valid date of birth");
    if (age < 18) fail(422, "UNDER_18", "You must be 18 or over to place this order");
    const ln = String(c.customer.lastName).toLowerCase();
    const result = ln === "decline" ? "DECLINED" : ln === "refer" ? "REFERRED" : "PASSED";
    const creditCheck = { result, checkedAt: new Date().toISOString(), reference: `CC${crypto.randomBytes(4).toString("hex").toUpperCase()}` };
    carts.update(c.id, { creditCheck });
    res.json(creditCheck);
  });
  // Captured: manage_delivery_info payload -> { status: "SUCCESS", results: [...] }
  r.post("/carts/:id/delivery", (req, res) => {
    const c = openCart(req.params.id);
    const body = parse(z.object({ operations: z.array(z.object({ type: z.literal("manage_delivery_info"), data: z.object({ deliveryInfos: z.array(z.object({ clientRef: z.string(), address: z.object({ postcode: z.string() }).passthrough(), contact: z.object({ firstName: z.string().min(1), lastName: z.string().min(1) }).passthrough() }).passthrough()).min(1), isMultiLocationDelivery: z.boolean() }) })).min(1) }).passthrough(), req.body);
    const infos = body.operations[0].data.deliveryInfos;
    carts.update(c.id, { delivery: body.operations[0].data, payloads: { ...c.payloads, manage_delivery_info: req.body } });
    res.json({ status: "SUCCESS", results: infos.map((d) => ({ clientRef: d.clientRef, action: "CREATED", error: null })) });
  });
  // Captured: order submission (cart_attributes, submit_cart, payment_details) -> { submitCart: { orderId, orderStatus, orderReferenceNumber } }
  r.post("/carts/:id/submit", (req, res) => {
    const c = openCart(req.params.id);
    const body = parse(z.object({ operations: z.array(z.object({ type: z.string(), data: z.unknown() })).min(1) }).passthrough(), req.body);
    const op = (t: string) => body.operations.find((o) => o.type === t)?.data as any;
    if (!op("submit_cart")) fail(400, "VALIDATION_ERROR", "operations must include submit_cart");
    const completion = (op("cart_attributes") as { name: string; value: string }[] | undefined)?.find((a) => a.name === "requestedCompletionDate")?.value;
    if (!completion || isNaN(Date.parse(completion))) fail(400, "VALIDATION_ERROR", "cart_attributes.requestedCompletionDate is required (ISO date-time)");
    if (completion!.slice(0, 10) < new Date().toISOString().slice(0, 10)) fail(422, "START_DATE_IN_PAST", "The start date can't be in the past");
    const billing = op("payment_details")?.billingAddress;
    if (!billing?.postcode) fail(400, "VALIDATION_ERROR", "payment_details.billingAddress is required");
    const problems = [!c.customer && "customer details", !c.creditCheck && c.customer?.businessType === "Sole trader" && "credit check", c.totals.devices > 0 && !c.delivery && "delivery details"].filter(Boolean);
    if (problems.length) fail(409, "CART_INCOMPLETE", `Cart is missing: ${problems.join(", ")}`);
    if (c.creditCheck?.result === "DECLINED") fail(422, "CREDIT_CHECK_DECLINED", "We can't accept this order following the credit check");
    const reference = `MPO${crypto.randomBytes(7).toString("hex").toUpperCase().slice(0, 13)}`; // captured format e.g. MPO7543A0E727624
    const updated = carts.update(c.id, { status: "SUBMITTED", payloads: { ...c.payloads, order_submission: req.body } });
    orders.create({ id: c.id, cartId: c.id, journey: c.journey, reference, requestedCompletionDate: completion!, billingAddress: billing, snapshot: updated });
    res.json({ submitCart: { orderId: c.id, orderStatus: "SUBMITTED", orderReferenceNumber: reference } });
  });

  r.get("/orders", (req, res) => res.json(orders.list(typeof req.query.journey === "string" ? req.query.journey : undefined)));
  r.get("/orders/:id", (req, res) => res.json(orders.get(req.params.id) ?? fail(404, "ORDER_NOT_FOUND", `Order ${req.params.id} not found`)));

  app.use("/api/v1", r);
  app.use((_req, _res, next) => next(new ApiError(404, "NOT_FOUND", "Route not found")));
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ApiError) return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    if (err instanceof SyntaxError) return res.status(400).json({ error: { code: "INVALID_JSON", message: "Request body must be valid JSON" } });
    console.error(err);
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Something went wrong" } });
  });
  return app;
}

