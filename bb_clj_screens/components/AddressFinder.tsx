"use client";
import * as bbClj from "@/lib/bbClj";
import { activeJourney } from "@/lib/journey";
import { useState } from "react";
import { api } from "@/lib/api";
import { formatAddress, isUkPostcode, type Address } from "@/lib/address";
import { FieldError } from "./form";

interface Props {
  /** Prefix for ids / test ids, e.g. "business" -> business-postcode, business-postcode-search. */
  name: string;
  label: string;
  value: Address | null;
  onChange: (a: Address | null) => void;
  error?: string;
}

/**
 * Postcode -> GET /order/api/address/ -> pick an address (screenshots 11-12).
 * ASSUMED: the result list is a <select> (only one address is captured, so the real picker wasn't seen).
 */
export function AddressFinder({ name, label, value, onChange, error }: Props) {
  const [postcode, setPostcode] = useState("");
  const [results, setResults] = useState<Address[] | null>(null);
  const [lookupError, setLookupError] = useState("");
  const [busy, setBusy] = useState(false);
  const pcId = `${name}-postcode`;

  const search = async () => {
    setLookupError("");
    setResults(null);
    if (!isUkPostcode(postcode)) return setLookupError("Please check the postcode and try again");
    setBusy(true);
    try {
      const list = activeJourney() === "bb"
        ? await bbClj.checkDeals(postcode.trim().toUpperCase()) // BB CLJ step 3
        : await api<Address[]>(`addresses?postcode=${encodeURIComponent(postcode.trim().toUpperCase())}&addressSource=ROBT`);
      if (!list.length) setLookupError("Please check the postcode and try again");
      else if (list.length === 1) onChange(list[0]);
      else setResults(list);
    } catch {
      setLookupError("Please check the postcode and try again");
    } finally {
      setBusy(false);
    }
  };

  if (value)
    return (
      <div className="field" data-testid={`${name}-address`}>
        <p className="label-like">{label.replace(/ postcode$/i, " address")}</p>
        <p data-testid={`${name}-address-text`}>{formatAddress(value)}</p>
        <button type="button" className="btn btn-primary btn-sm" style={{ marginTop: 8 }} onClick={() => { onChange(null); setPostcode(""); }}
          data-testid={`${name}-change-address`}>Change address</button>
      </div>
    );

  const msg = lookupError || error;
  return (
    <div className="field">
      <label htmlFor={pcId}>{label}</label>
      <div className="field-row">
        <input id={pcId} name={pcId} value={postcode} onChange={(e) => setPostcode(e.target.value)} autoComplete="postal-code"
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); search(); } }}
          aria-invalid={!!msg || undefined} aria-describedby={msg ? `${pcId}-error` : undefined} data-testid={`field-${pcId}`}
          className={msg ? "invalid" : undefined} />
        <button type="button" className="btn btn-secondary" onClick={search} disabled={busy} data-testid={`${pcId}-search`}>
          {busy ? "Searching…" : "Search"}
        </button>
      </div>
      <FieldError id={`${pcId}-error`} msg={msg} />
      {results && (
        <div className="field">
          <label htmlFor={`${name}-address-select`}>Select your address</label>
          <select id={`${name}-address-select`} defaultValue="" data-testid={`${name}-address-select`}
            onChange={(e) => onChange(results.find((r) => r.id === e.target.value) ?? null)}>
            <option value="">Select</option>
            {results.map((r) => <option key={r.id} value={r.id}>{formatAddress(r)}</option>)}
          </select>
        </div>
      )}
    </div>
  );
}
