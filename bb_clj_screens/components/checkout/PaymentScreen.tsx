"use client";
import * as bbClj from "@/lib/bbClj";
import { activeJourney, config, jp } from "@/lib/journey";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { formatAddress } from "@/lib/address";
import { gbp } from "@/lib/format";
import { buildOrderSubmission } from "@/lib/payload";
import { computeTotals } from "@/lib/pricing";
import { useOrder, type OrderResult } from "@/lib/store";
import { AddressFinder } from "../AddressFinder";
import { Checkbox, RadioGroup, TextField, focusFirstError, type Errors } from "../form";
import { Alert, Bell } from "../icons";
import { DemoPrefillBar } from "../DemoPrefillBar";
import { CheckoutShell } from "./CheckoutShell";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };

/** Screen 12: "Payment and pre-contract info" (screenshot 16) -> Confirm order. */
export function PaymentScreen() {
  const router = useRouter();
  const s = useOrder();
  const c = s.checkout;
  const set = s.setCheckout;
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  // Screenshot 16 shows the start date pre-filled with the capture day (today).
  useEffect(() => { if (!c.startDate) set({ startDate: iso(new Date()) }); }, [c.startDate, set]);
  const tooSoon = !!c.startDate && c.startDate < iso(addDays(2));

  const downloadSummary = async () => {
    if (activeJourney() === "bb") {
      // BB CLJ step 6: SmartComms generates the pre-contract summary (PDF)
      try {
        const doc = await bbClj.generateDocument("Pre-contract summary");
        const a = document.createElement("a");
        a.href = `data:application/pdf;base64,${doc.data}`;
        a.download = doc.documentName;
        a.click();
      } catch (err) { setErrors({ form: (err as Error).message }); }
      return;
    }
    // ASSUMED: the real pre-contract summary is a PDF; this simulation generates a plain-text summary.
    const t = computeTotals({ ...s, setupType: c.setupType });
    const text = [
      `${config.name}: pre-contract summary (LOCAL SIMULATION)`,
      `Customer: ${c.title} ${c.firstName} ${c.lastName}, ${c.tradingName}`,
      `Business address: ${formatAddress(c.businessAddress)}`,
      `Contract: ${config.contractMonths} months`, "",
      ...t.lines.map((l) => `${l.label}${l.detail ? ` (${l.detail})` : ""}: one-off ${l.oneOff == null ? "--" : gbp(l.oneOff)}, monthly ${l.monthly == null ? "--" : gbp(l.monthly)}`),
      "", `Total one-off (ex VAT): ${gbp(t.oneOff)}`, `Total monthly (ex VAT): ${gbp(t.monthly)}`,
    ].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.download = "pre-contract-summary.txt";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Errors = {
      signatory: c.signatory ? undefined : "Please select an option",
      billingMode: c.billingMode ? undefined : "Please select a billing address",
      "billing-postcode": c.billingMode === "new" && !c.billingAddress ? "Please enter the billing address" : undefined,
      startDate: !c.startDate ? "Please choose a start date" : c.startDate < iso(new Date()) ? "The start date can't be in the past" : undefined,
      terms: c.terms ? undefined : "Please confirm you've read and agree to the Terms and Conditions",
    };
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) return focusFirstError(errs);
    setBusy(true);
    try {
      if (activeJourney() === "bb") {
        s.set({ result: await bbClj.submitOrder() }); // BB CLJ steps 6, 11, 14
        return router.push(jp("/order-details"));
      }
      const res = await api<{ submitCart: OrderResult }>(`carts/${s.cartId}/submit`, { body: buildOrderSubmission(useOrder.getState()), record: "order_submission" });
      s.set({ result: res.submitCart });
      router.push(jp("/order-details"));
    } catch (err) {
      setErrors({ form: (err as Error).message });
    } finally { setBusy(false); }
  };

  return (
    <CheckoutShell step="payment" formId="payment-form" nextLabel="Confirm order" backHref="/delivery" busy={busy}
      asideExtra={<>
        <p className="small" style={{ margin: "4px 0 18px" }}>When you hit <strong>Confirm my order</strong>, you confirm we&apos;ve provided your pre-contract summary and contract information.</p>
        <aside className="billing-info" aria-labelledby="billing-info-title">
          <Bell size={16} />
          <div><h3 id="billing-info-title">Billing info</h3>
            <p className="small">You can access and change your Direct Debit preferences under the &apos;Pay bills&apos; section of your account.</p></div>
        </aside>
      </>}>
      <form id="payment-form" className="checkout-card" onSubmit={submit} noValidate aria-labelledby="payment-title">
        <h1 id="payment-title" className="checkout-title">Payment and pre-contract info</h1>
        {/* SIMULATOR ONLY: sole signatory, billing = business address, start in 7 days (no early-start warning), T&Cs ticked */}
        <DemoPrefillBar onFill={() => { set({ signatory: "sole", billingMode: "same", startDate: iso(addDays(7)), terms: true }); setErrors({}); }} />
        <hr />
        <h2 className="section-h">Billing details</h2>
        <dl className="billing-contact" data-testid="billing-contact">
          <dt>Billing contact</dt><dd>{c.firstName} {c.lastName}</dd>
          <dt>Contact number</dt><dd>{c.phone}</dd>
        </dl>
        <p className="small">If you need to edit these details, please go back to the previous step.</p>
        <RadioGroup name="signatory" legend="Signatories" legendClass="visually-hidden" value={c.signatory} onChange={(v) => set({ signatory: v as "sole" | "multiple" })} error={errors.signatory} small
          options={[{ value: "sole", label: "I'm the sole signatory" }, { value: "multiple", label: "There are multiple signatories" }]} />

        <RadioGroup name="billingMode" legend="Billing address" legendClass="section-h" value={c.billingMode} onChange={(v) => set({ billingMode: v as "same" | "new" })} error={errors.billingMode} small
          options={[{ value: "same", label: "Same as my business address", detail: formatAddress(c.businessAddress) }, { value: "new", label: "Add a new billing address" }]} />
        {c.billingMode === "new" && <AddressFinder name="billing" label="Billing postcode" value={c.billingAddress} onChange={(a) => set({ billingAddress: a })} error={errors["billing-postcode"]} />}

        <h2 className="section-h">Service details</h2>
        <TextField name="startDate" label="Start date" type="date" value={c.startDate} onChange={(v) => set({ startDate: v })} error={errors.startDate} className="w-half"
          hint="Choose your start date for your packages (subject to relevant credit worthiness checks if applicable). This is the date your billing will start." />
        {tooSoon && (
          <p className="amber-note" role="note" data-testid="start-date-warning"><Alert size={16} /> The date you&apos;ve selected means your {config.name} service and contract will start before your equipment arrives. You can still use your Webex applications, however if you would like to receive your equipment first, please choose a date at least 2 days from now.</p>
        )}

        <h2 className="section-h">Pre-contract summary and T&amp;Cs</h2>
        <p className="small">Please download and read your pre-contract summary containing <a href="#">our Business Terms and Conditions</a> and contract information before you confirm your order. We&apos;ll also send a copy of your pre-contract summary to your business email.</p>
        <button type="button" className="btn btn-secondary btn-block" style={{ margin: "14px 0 24px" }} onClick={downloadSummary} data-testid="download-pre-contract">
          Download your pre-contract summary
        </button>
        <Checkbox name="terms" className="consent-box" checked={c.terms} onChange={(v) => set({ terms: v })} error={errors.terms}
          label="I confirm I have read and agree to the Business Terms and Conditions contained in my pre-contract summary and that my order will be subject to a credit worthiness check and acceptance from our credit team" />
        {errors.form && <p className="error-banner" role="alert" data-testid="payment-error">{errors.form}</p>}
      </form>
    </CheckoutShell>
  );
}
