"use client";
import { useOrder } from "./store";

/** Backend API (server/). Set NEXT_PUBLIC_API_URL / NEXT_PUBLIC_API_KEY in .env.local when it's hosted. */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";
const API_KEY = process.env.NEXT_PUBLIC_API_KEY;

export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string, public details?: unknown) { super(message); }
}

/**
 * fetch() wrapper for the backend. Request bodies are recorded (by `record` name) so the confirmation
 * screen can show what was sent. Errors use the API's { error: { code, message, details } } shape.
 */
export async function api<T>(path: string, init?: { method?: "GET" | "POST" | "PUT"; body?: unknown; record?: string }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/${path}`, {
      method: init?.method ?? (init?.body ? "POST" : "GET"),
      headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), ...(API_KEY ? { "x-api-key": API_KEY } : {}) },
      body: init?.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(`Can't reach the ordering API at ${API_URL}. Is the backend running?`, 0, "API_UNREACHABLE");
  }
  if (init?.record) useOrder.getState().set({ sent: { ...useOrder.getState().sent, [init.record]: init.body } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data?.error?.message ?? `Request failed (${res.status})`, res.status, data?.error?.code, data?.error?.details);
  return data as T;
}
