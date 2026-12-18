"use client";
import { activeJourney, config, jp } from "@/lib/journey";
import { BbOrderTracker } from "@/components/BbOrderTracker";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatAddress } from "@/lib/address";
import { computeTotals } from "@/lib/pricing";
import { useHydrated, useOrder } from "@/lib/store";
import { OrderSummaryTable } from "@/components/OrderSummaryTable";
import { Tick } from "@/components/icons";

/**
 * ASSUMED screen: order confirmation (route ./order-details/ is in the captured stepper data, but no
 * screenshot). Shows the captured-shape response and every request body sent to /order/api/*.
 */
export default function OrderDetailsPage() {
  const router = useRouter();
  const hydrated = useHydrated();
  const s = useOrder();
  if (!hydrated) return <main id="main"><p role="status">Loading…</p></main>;
  const c = s.checkout;
  const totals = computeTotals({ ...s, setupType: c.setupType });

  return (
    <>
      <header className="secure-header"><span className="secure-product">{config.shortName}</span></header>
      <main id="main" className="container confirm">
        {s.result ? (
          <>
            <div className="confirm-hero" role="status" data-testid="order-confirmation">
              <span className="confirm-tick"><Tick size={28} /></span>
              <h1 className="page-title tight">Thank you, your order has been placed</h1>
              <p>Your order reference is <strong data-testid="order-reference">{s.result.orderReferenceNumber}</strong></p>
              <p className="small">Order status: <span data-testid="order-status">{s.result.orderStatus}</span> · Order ID: <span data-testid="order-id">{s.result.orderId}</span></p>
              <p className="small">We&apos;ve sent a confirmation and your pre-contract summary to <strong>{c.email}</strong>.</p>
            </div>
            {activeJourney() === "bb" && <BbOrderTracker orderId={s.result.orderId} />}
            <section className="checkout-card" aria-labelledby="ord-sum">
              <h2 id="ord-sum" className="section-h">Order summary</h2>
              <OrderSummaryTable totals={totals} vat={s.vatIncluded} />
              <dl className="confirm-dl">
                <dt>Business</dt><dd>{c.tradingName} ({c.businessType})</dd>
                <dt>Business address</dt><dd>{formatAddress(c.businessAddress)}</dd>
                <dt>New numbers</dt><dd>{s.areaCode}</dd>
                <dt>Directory listing</dt><dd>{s.directory}</dd>
                <dt>Start date</dt><dd>{c.startDate}</dd>
              </dl>
            </section>
            <section className="checkout-card" aria-labelledby="payloads">
              <h2 id="payloads" className="section-h">Requests sent (same shape as the captured payloads)</h2>
              {Object.entries(s.sent).map(([k, v]) => (
                <details key={k} data-testid={`payload-${k}`}>
                  <summary>{k}</summary>
                  <pre className="payload">{JSON.stringify(v, null, 2)}</pre>
                </details>
              ))}
            </section>
            <button type="button" className="btn btn-primary" onClick={() => { s.reset(); router.push(jp("/plans")); }} data-testid="start-new-order">Start a new order</button>
          </>
        ) : (
          <div className="checkout-card">
            <h1 className="page-title tight">No order found</h1>
            <p>There&apos;s no submitted order in this session.</p>
            <Link href={jp("/plans")} className="btn btn-primary" style={{ marginTop: 16 }}>Start an order</Link>
          </div>
        )}
      </main>
    </>
  );
}
