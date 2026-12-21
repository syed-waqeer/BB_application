"use client";
import * as bbClj from "@/lib/bbClj";
import { activeJourney, jp } from "@/lib/journey";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatAddress } from "@/lib/address";
import { useOrder } from "@/lib/store";
import { api } from "@/lib/api";
import { AddressFinder } from "../AddressFinder";
import { Checkbox, RadioGroup, TextField, focusFirstError, type Errors } from "../form";
import { DemoPrefillBar } from "../DemoPrefillBar";
import { CheckoutShell, VerifiedBanner, WebexCard } from "./CheckoutShell";

function age(dob: string) {
  const d = new Date(dob);
  if (isNaN(+d)) return -1;
  const now = new Date();
  return now.getFullYear() - d.getFullYear() - (now < new Date(now.getFullYear(), d.getMonth(), d.getDate()) ? 1 : 0);
}

/** Screen 10: "Authorisation" (credit check), screenshots 13-14. See needsCreditCheck for who gets it. */
export function AuthorisationScreen() {
  const router = useRouter();
  const { checkout: c, setCheckout: set } = useOrder();
  const [errors, setErrors] = useState<Errors>({});

  const [busy, setBusy] = useState(false);
  const s = useOrder();
  const role = c.businessType === "Sole trader" ? "owner" : "owner or director";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const a = age(c.dob);
    const errs: Errors = {
      // ASSUMED rules and wording (error states not captured)
      dob: !c.dob ? "Please enter your date of birth" : a < 18 ? "You must be 18 or over to place this order" : a > 120 ? "Please enter a valid date of birth" : undefined,
      homeMode: c.homeMode ? undefined : "Please select your home address",
      "home-postcode": c.homeMode === "new" && !c.homeAddress ? "Please enter your home address" : undefined,
      over3Years: c.over3Years ? undefined : "Please select an option",
      "previous-postcode": c.over3Years === "no" && !c.previousAddress ? "Please enter your previous address" : undefined,
      creditConsent: c.creditConsent ? undefined : "Please confirm your details are correct",
    };
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) return focusFirstError(errs);
    // ASSUMED API: POST /carts/{id}/credit-check -> PASSED | REFERRED | DECLINED (test: last name "Decline" / "Refer")
    setBusy(true);
    try {
      if (activeJourney() === "bb") {
        const status = await bbClj.creditCheck(); // BB CLJ step 12 (TMF696, 202 + poll)
        if (status === "rejected") return setErrors({ form: "Sorry, we can't continue with this order following the credit check. Your order has not been placed." });
        if (status === "referred") return setErrors({ form: "Your credit check has been referred for a manual review, so we can't submit this order yet. Your order has not been placed." });
        if (status !== "approved") return setErrors({ form: "We couldn't complete your credit check. Please try again." });
        return router.push(jp("/delivery"));
      }
      const home = c.homeMode === "new" ? c.homeAddress : c.businessAddress;
      const r = await api<{ result: string }>(`carts/${s.cartId}/credit-check`, {
        body: { dob: c.dob, homeAddress: home, over3Years: c.over3Years === "yes", previousAddress: c.previousAddress, consent: c.creditConsent },
        record: "credit_check",
      });
      if (r.result === "DECLINED") return setErrors({ form: "Sorry, we can't continue with this order following the credit check." });
      router.push(jp("/delivery"));
    } catch (err) {
      setErrors({ form: (err as Error).message });
    } finally { setBusy(false); }
  };

  return (
    <CheckoutShell step="authorisation" formId="auth-form" nextLabel="Next: Delivery & setup" backHref="/your-details" busy={busy}>
      <form id="auth-form" className="checkout-card" onSubmit={submit} noValidate aria-labelledby="auth-title">
        <h1 id="auth-title" className="checkout-title">Authorisation</h1>
        {/* SIMULATOR ONLY: test DOB, home = business address, 3+ years, consent */}
        <DemoPrefillBar onFill={() => { set({ dob: "1990-01-01", homeMode: "same", over3Years: "yes", creditConsent: true }); setErrors({}); }} />
        <VerifiedBanner />
        <hr />
        <h2 className="section-h">Credit check</h2>
        <p className="owner-note" data-testid="credit-check-note">As the {role} of your business, ensure your details are correct as we&apos;ll use these to run a personal credit check to verify and protect your business against fraud. This may show up on your credit file and could impact your credit score. For more information on how we use your data, check our <a href="#">privacy policy</a>.</p>
        <TextField name="dob" label="Date of birth" type="date" value={c.dob} onChange={(v) => set({ dob: v })} error={errors.dob} autoComplete="bday" className="w-half" />
        <RadioGroup name="homeMode" legend="Home address" legendClass="section-h-sm" value={c.homeMode} onChange={(v) => set({ homeMode: v as "same" | "new" })} error={errors.homeMode} small
          options={[{ value: "same", label: "I live at my business address", detail: formatAddress(c.businessAddress) }, { value: "new", label: "Add a new home address" }]} />
        {c.homeMode === "new" && <AddressFinder name="home" label="Home postcode" value={c.homeAddress} onChange={(a) => set({ homeAddress: a })} error={errors["home-postcode"]} />}
        <RadioGroup name="over3Years" legend="Have you lived at this address more than 3 years?" value={c.over3Years} onChange={(v) => set({ over3Years: v as "yes" | "no" })} error={errors.over3Years} small
          options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }]} />
        {/* ASSUMED: previous address needed when under 3 years */}
        {c.over3Years === "no" && <AddressFinder name="previous" label="Previous address postcode" value={c.previousAddress} onChange={(a) => set({ previousAddress: a })} error={errors["previous-postcode"]} />}
        <Checkbox name="creditConsent" className="consent-box" checked={c.creditConsent} onChange={(v) => set({ creditConsent: v })} error={errors.creditConsent}
          label={`As the ${role} I confirm my date of birth and address details are correct. I acknowledge that my details will be used for a credit check by an external agency.`} />
        {errors.form && <p className="error-banner" role="alert" data-testid="credit-check-error">{errors.form}</p>}
      </form>
      <WebexCard />
    </CheckoutShell>
  );
}
