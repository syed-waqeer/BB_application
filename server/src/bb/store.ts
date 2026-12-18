/**
 * Generic entity store for the BB Customer Led Journey simulator (baskets, orders, accounts, premises,
 * risk assessments, documents, events). One SQLite table keyed by (type, id); data is JSON.
 */
import crypto from "node:crypto";
import { db } from "../db.js";

db.exec(`
  CREATE TABLE IF NOT EXISTS bb_entities (
    type TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    PRIMARY KEY (type, id)
  );
  CREATE TABLE IF NOT EXISTS bb_counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL);
`);

export type EntityType = "basket" | "order" | "account" | "contactRelation" | "premises" | "risk" | "document" | "contentVersion" | "event";

export const store = {
  put<T>(type: EntityType, id: string, data: T): T {
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO bb_entities (type, id, data, created_at, updated_at) VALUES (?,?,?,?,?)
      ON CONFLICT(type, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`).run(type, id, JSON.stringify(data), now, now);
    return data;
  },
  get<T>(type: EntityType, id: string): T | undefined {
    const r = db.prepare("SELECT data FROM bb_entities WHERE type = ? AND id = ?").get(type, id) as { data: string } | undefined;
    return r ? (JSON.parse(r.data) as T) : undefined;
  },
  list<T>(type: EntityType, where?: (x: T) => boolean): T[] {
    const rows = db.prepare("SELECT data FROM bb_entities WHERE type = ? ORDER BY created_at").all(type) as { data: string }[];
    const all = rows.map((r) => JSON.parse(r.data) as T);
    return where ? all.filter(where) : all;
  },
};

/** Salesforce-style 18-char id with a key prefix, e.g. 801 = Order, 001 = Account, 068 = ContentVersion. */
export function sfId(prefix: string) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.randomBytes(15);
  return prefix + "Vd" + Array.from(bytes.subarray(0, 13), (b) => chars[b % chars.length]).join("");
}
export const hexKey = () => crypto.randomBytes(16).toString("hex"); // 32 hex, like cartContextKey

/** Sequential 8-digit order number, e.g. "00586540" (captured format). */
export function nextOrderNumber() {
  db.prepare("INSERT INTO bb_counters (name, value) VALUES ('orderNumber', 586540) ON CONFLICT(name) DO UPDATE SET value = value + 1").run();
  const { value } = db.prepare("SELECT value FROM bb_counters WHERE name = 'orderNumber'").get() as { value: number };
  return String(value).padStart(8, "0");
}
