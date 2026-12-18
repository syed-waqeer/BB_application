"use client";
import { useEffect, useState } from "react";
import * as bbClj from "@/lib/bbClj";

const STATES = ["acknowledged", "inProgress", "completed"];
const LABEL: Record<string, string> = { acknowledged: "Order received", inProgress: "Being set up", completed: "Completed" };

/** BB CLJ steps 14 + 15: live TMF622 order state and the status-change events sent to the marketplace. */
export function BbOrderTracker({ orderId }: { orderId: string }) {
  const [state, setState] = useState("acknowledged");
  const [events, setEvents] = useState<Awaited<ReturnType<typeof bbClj.orderStatus>>["events"]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const r = await bbClj.orderStatus(orderId);
        if (stop) return;
        setState(r.state);
        setEvents(r.events);
        if (r.state !== "completed") setTimeout(tick, 2000);
      } catch (e) { if (!stop) setError((e as Error).message); }
    };
    void tick();
    return () => { stop = true; };
  }, [orderId]);

  const at = STATES.indexOf(state);
  return (
    <section className="checkout-card" aria-labelledby="tracker-title" data-testid="order-tracker">
      <h2 id="tracker-title" className="section-h" style={{ marginTop: 0 }}>Order progress</h2>
      <ol className="tracker" aria-label="Order progress">
        {STATES.map((s, i) => (
          <li key={s} className={i < at ? "done" : i === at ? "current" : ""} aria-current={i === at ? "step" : undefined} data-testid={`tracker-${s}`}>
            {LABEL[s]}
          </li>
        ))}
      </ol>
      <p className="small" role="status" data-testid="order-tmf-state">Current state: <strong>{state}</strong></p>
      {error && <p className="error-banner" role="alert">{error}</p>}
      <details style={{ marginTop: 10 }} data-testid="order-events">
        <summary className="small">Status notifications received ({events.length})</summary>
        <ul className="small">
          {events.map((e) => <li key={e.eventTime + e.eventType}>{new Date(e.eventTime).toLocaleTimeString("en-GB")}: {e.eventType} → {e.event.productOrder.state}</li>)}
        </ul>
      </details>
    </section>
  );
}
