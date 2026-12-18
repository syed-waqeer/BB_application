/** SQLite storage via Node's built-in driver (no native install). DB file: DB_FILE (default ./data/orders.db). */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const file = process.env.DB_FILE ?? path.join(process.cwd(), "data", "orders.db");
if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
export const db = new DatabaseSync(file);

db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS carts (
    id TEXT PRIMARY KEY, journey TEXT NOT NULL, status TEXT NOT NULL,
    basket TEXT NOT NULL, totals TEXT NOT NULL, customer TEXT, credit_check TEXT, delivery TEXT,
    payloads TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY, cart_id TEXT NOT NULL, journey TEXT NOT NULL, reference TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL, requested_completion_date TEXT, billing_address TEXT, snapshot TEXT NOT NULL, submitted_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS otps (
    email TEXT PRIMARY KEY, code TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
    verified INTEGER NOT NULL DEFAULT 0, expires_at TEXT NOT NULL
  );
`);

const J = (v: unknown) => (v == null ? null : JSON.stringify(v));
const P = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v ?? null);
const now = () => new Date().toISOString();

export interface CartRow {
  id: string; journey: string; status: "OPEN" | "SUBMITTED"; basket: any; totals: any; customer: any; creditCheck: any;
  delivery: any; payloads: Record<string, unknown>; createdAt: string; updatedAt: string;
}

const toCart = (r: any): CartRow | null => r ? ({
  id: r.id, journey: r.journey, status: r.status, basket: P(r.basket), totals: P(r.totals), customer: P(r.customer),
  creditCheck: P(r.credit_check), delivery: P(r.delivery), payloads: P(r.payloads) ?? {}, createdAt: r.created_at, updatedAt: r.updated_at,
}) : null;

export const carts = {
  create(c: Pick<CartRow, "id" | "journey" | "basket" | "totals" | "payloads">) {
    const t = now();
    db.prepare("INSERT INTO carts (id, journey, status, basket, totals, payloads, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)")
      .run(c.id, c.journey, "OPEN", J(c.basket), J(c.totals), J(c.payloads), t, t);
    return this.get(c.id)!;
  },
  get: (id: string) => toCart(db.prepare("SELECT * FROM carts WHERE id = ?").get(id)),
  update(id: string, patch: Partial<Pick<CartRow, "status" | "customer" | "creditCheck" | "delivery" | "payloads" | "basket" | "totals">>) {
    const cols: Record<string, string> = { status: "status", customer: "customer", creditCheck: "credit_check", delivery: "delivery", payloads: "payloads", basket: "basket", totals: "totals" };
    const sets = Object.keys(patch).map((k) => `${cols[k]} = ?`);
    const vals = Object.entries(patch).map(([k, v]) => (k === "status" ? (v as string) : J(v)));
    db.prepare(`UPDATE carts SET ${[...sets, "updated_at = ?"].join(", ")} WHERE id = ?`).run(...(vals as string[]), now(), id);
    return this.get(id)!;
  },
};

const toOrder = (r: any) => r ? ({
  orderId: r.id, cartId: r.cart_id, journey: r.journey, orderReferenceNumber: r.reference, orderStatus: r.status,
  requestedCompletionDate: r.requested_completion_date, billingAddress: P(r.billing_address), snapshot: P(r.snapshot), submittedAt: r.submitted_at,
}) : null;

export const orders = {
  create(o: { id: string; cartId: string; journey: string; reference: string; requestedCompletionDate: string; billingAddress: unknown; snapshot: unknown }) {
    db.prepare("INSERT INTO orders (id, cart_id, journey, reference, status, requested_completion_date, billing_address, snapshot, submitted_at) VALUES (?,?,?,?,?,?,?,?,?)")
      .run(o.id, o.cartId, o.journey, o.reference, "SUBMITTED", o.requestedCompletionDate, J(o.billingAddress), J(o.snapshot), now());
    return this.get(o.id)!;
  },
  get: (id: string) => toOrder(db.prepare("SELECT * FROM orders WHERE id = ? OR reference = ?").get(id, id)),
  list: (journey?: string) =>
    (journey ? db.prepare("SELECT * FROM orders WHERE journey = ? ORDER BY submitted_at DESC").all(journey) : db.prepare("SELECT * FROM orders ORDER BY submitted_at DESC").all())
      .map(toOrder).map((o) => ({ ...o!, snapshot: undefined })),
};

export const otps = {
  upsert(email: string, code: string, ttlSeconds: number) {
    db.prepare("INSERT INTO otps (email, code, attempts, verified, expires_at) VALUES (?,?,0,0,?) ON CONFLICT(email) DO UPDATE SET code = excluded.code, attempts = 0, verified = 0, expires_at = excluded.expires_at")
      .run(email, code, new Date(Date.now() + ttlSeconds * 1000).toISOString());
  },
  get: (email: string) => db.prepare("SELECT * FROM otps WHERE email = ?").get(email) as { email: string; code: string; attempts: number; verified: number; expires_at: string } | undefined,
  attempt: (email: string) => db.prepare("UPDATE otps SET attempts = attempts + 1 WHERE email = ?").run(email),
  verify: (email: string) => db.prepare("UPDATE otps SET verified = 1 WHERE email = ?").run(email),
};
