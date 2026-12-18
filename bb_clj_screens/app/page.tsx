import Link from "next/link";
import dv from "@/data/dv/journey.json";
import bb from "@/data/bb/journey.json";

/** Start page (local only): pick a journey. Both use the same screens with journey-specific data. */
export default function Home() {
  const journeys = [
    { cfg: bb, blurb: "Broadband + Digital Line plans: Essential, Enhanced and Pro. Data mostly ASSUMED from the BB screenshots." },
    { cfg: dv, blurb: "Digital Voice packages: Essential, Enhanced and Extra. Data from the captured catalogue." },
  ];
  return (
    <main id="main" className="container" style={{ paddingTop: 40 }}>
      <h1 className="page-title tight">Choose a journey</h1>
      <p className="page-intro">Local simulation for demos and test practice. Each journey keeps its own basket.</p>
      <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 16, maxWidth: 640 }}>
        {journeys.map(({ cfg, blurb }) => (
          <li key={cfg.id} className="checkout-card">
            <h2 className="section-h" style={{ marginTop: 0 }}>{cfg.name}</h2>
            <p className="small" style={{ marginBottom: 12 }}>{blurb}</p>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <Link href={`/${cfg.id}/plans`} className="btn btn-primary" data-testid={`journey-start-${cfg.id}`}>Continue {cfg.shortName} order</Link>
              {/* Full page load with ?reset clears the saved basket and details for this journey */}
              <a href={`/order/${cfg.id}/plans?reset`} className="btn btn-secondary" data-testid={`journey-reset-${cfg.id}`}>Start fresh</a>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
