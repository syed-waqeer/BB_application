"use client";
import { copy } from "@/lib/journey";
import { useState } from "react";
import { moreDetails } from "@/lib/catalogue";
import { planTypes } from "@/lib/catalogue";
import type { PlanType } from "@/lib/types";
import { Modal } from "../Modal";
import { Tick } from "../icons";

/** "View all features": content is the captured moreDetailsModalData for the plan. */
export function PlanFeaturesModal({ type, onClose }: { type: PlanType | null; onClose: () => void }) {
  const d = type ? moreDetails(type)?.moreDetails : undefined;
  return (
    <Modal open={!!type} onClose={onClose} title={type ? `${type} package features` : ""} testId="plan-features-modal">
      {d && (
        <>
          <p style={{ marginBottom: 16 }}>{d.featuresSummary.text}</p>
          {d.featuresList.map((list) => (
            <section key={list.featuresListHeading.text}>
              <h3 style={{ fontSize: 16 }}>{list.featuresListHeading.text}</h3>
              <ul className="feature-modal-list">
                {list.featureListItems.map((it) => (
                  <li key={it.description.text}>
                    <Tick />
                    <span>{it.heading && <strong>{it.heading.text}: </strong>}{it.description.text}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </Modal>
  );
}

/** ASSUMED layout: "Compare packages" (no screenshot). Rows built from the captured feature lists. */
export function ComparePackagesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const byPlan = new Map<PlanType, Set<string>>();
  const rows: string[] = [];
  for (const t of planTypes()) {
    const set = new Set<string>();
    moreDetails(t)?.moreDetails.featuresList.forEach((l) =>
      l.featureListItems.forEach((it) => {
        const name = it.heading?.text ?? it.description.text.replace(/\.$/, "");
        set.add(name);
        if (!rows.includes(name)) rows.push(name);
      }),
    );
    byPlan.set(t, set);
  }
  return (
    <Modal open={open} onClose={onClose} title="Compare packages" testId="compare-packages-modal" wide>
      <table className="summary-table compare-table">
        <caption className="visually-hidden">Features included in each package</caption>
        <thead>
          <tr><th scope="col">Feature</th>{planTypes().map((t) => <th key={t} scope="col">{t}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r}>
              <th scope="row" style={{ color: "inherit", fontWeight: 400 }}>{r}</th>
              {planTypes().map((t) => (
                <td key={t}>
                  {byPlan.get(t)?.has(r) ? <><Tick /><span className="visually-hidden">Included</span></> : <span aria-label="Not included">–</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  );
}

/** "View 3 offers". Only one offer (ATTRIBUTEPROMO3, from screenshot 09) is known; ASSUMED layout. */
export function OffersModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const o = copy.offer;
  const [copied, setCopied] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title="Offers" testId="offers-modal">
      <div className="offer-card" data-testid={`offer-card-${o.code.toLowerCase()}`}>
        <h3>{o.title}</h3>
        <p>{o.text}</p>
        <p>{o.ends}</p>
        <button type="button" className="code-chip" data-testid="offer-copy-code"
          onClick={() => { navigator.clipboard?.writeText(o.code).catch(() => {}); setCopied(true); }}>
          {o.code} <span className="visually-hidden">copy code</span>
        </button>
        <p role="status" style={{ marginTop: 6 }}>{copied ? "Code copied. Apply it at checkout." : ""}</p>
      </div>
      <p style={{ marginTop: 12, fontSize: 12, color: "var(--mut)" }}>
        {/* GAP: the other 2 offers were not captured */}Only 1 of 3 offers is available in this simulation.
      </p>
    </Modal>
  );
}
