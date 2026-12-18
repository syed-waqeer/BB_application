"use client";
import { useEffect, useState } from "react";
import { setActiveJourney, setJourneyData, type JourneyId } from "@/lib/journey";
import { api, API_URL } from "@/lib/api";
import type { Catalogue } from "@/lib/types";

const loaded = new Set<JourneyId>();

/**
 * Sets the active journey (from the URL segment), loads its catalogue + reference data from the backend
 * API, then renders the journey screens (browser only: journey state is per-tab module state).
 */
export function JourneyProvider({ id, children }: { id: JourneyId; children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  setActiveJourney(id);

  useEffect(() => {
    // "Hard refresh": any journey URL with ?reset clears this journey's saved basket/details and reloads clean.
    if (new URLSearchParams(window.location.search).has("reset")) {
      try { sessionStorage.removeItem(`order-${id}`); } catch {}
      window.location.replace(window.location.pathname);
      return;
    }
    if (loaded.has(id)) return setReady(true);
    Promise.all([api<Catalogue>(`journeys/${id}/catalogue`), api<Parameters<typeof setJourneyData>[1]["reference"]>(`journeys/${id}/reference`)])
      .then(([catalogue, reference]) => {
        setJourneyData(id, { catalogue, reference });
        loaded.add(id);
        setReady(true);
      })
      .catch((e: Error) => setError(e.message));
  }, [id]);

  if (error)
    return (
      <main id="main" className="container" style={{ paddingTop: 40 }}>
        <h1 className="page-title tight">Service unavailable</h1>
        <p className="error-banner" role="alert" data-testid="api-unavailable">{error}</p>
        <p className="small" style={{ marginTop: 12 }}>Start it with <code>cd server &amp;&amp; npm run dev</code> (API: {API_URL}).</p>
      </main>
    );
  if (!ready) return <p role="status" className="visually-hidden">Loading…</p>;
  return <>{children}</>;
}
