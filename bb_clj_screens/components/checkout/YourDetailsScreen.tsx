"use client";
import * as bbClj from "@/lib/bbClj";
import { activeJourney, assumed, config, jp } from "@/lib/journey";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { api } from "@/lib/api";
import { buildBasket, buildCreateCart, buildCustomer } from "@/lib/payload";
import { formatAddress, type Address } from "@/lib/address";
import { useOrder } from "@/lib/store";
import { AddressFinder } from "../AddressFinder";
import { Checkbox, FieldError, RadioGroup, SelectField, TextField, focusFirstError, type Errors } from "../form";
import { Tick, Info } from "../icons";
import { DemoPrefillBar } from "../DemoPrefillBar";
import { CheckoutShell, WebexCard } from "./CheckoutShell";

const MARKETING = ["Email", "Phone", "Post", "SMS"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^0\d{9,10}$/; // ASSUMED UK format rule

/** Screen 9: email + OTP (screenshots 09-10), then business/personal details (11-12). */
export function YourDetailsScreen() {
  const router = useRouter();
  const s = useOrder();
  const c = s.checkout;
  const set = s.setCheckout;
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState(["", "", "", ""]);
  const [otpError, setOtpError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const digits = useRef<(HTMLInputElement | null)[]>([]);

  /**
   * SIMULATOR ONLY (quick demos): verifies a test email through the API (OTP 9999), looks up the journey's
   * test postcode, and fills every Your details field. The user still clicks Next.
   */
  const [prefilling, setPrefilling] = useState(false);
  const prefill = async () => {
    setPrefilling(true);
    setErrors({});
    setEmailError("");
    try {
      const email = activeJourney() === "bb" ? "bbtesting@abcd.com" : "varatesting1562@abcd.com";
      await api("otp/send", { body: { email } });
      await api("otp/verify", { body: { email, code: process.env.NEXT_PUBLIC_TEST_OTP ?? "9999" } });
      const [address] = await api<Address[]>(`addresses?postcode=${encodeURIComponent(config.testPostcode)}&addressSource=ROBT`);
      set({
        email, emailVerified: true, businessType: "Sole trader", tradingName: "Testabc", businessAddress: address ?? null,
        title: "Mr.", firstName: "Test", lastName: "User", phone: "07999999999", phone2: "",
        emergencyName: "Testabc", emergencyMode: "same", emergencyAddress: null, marketing: [],
      });
      setOtpSent(false);
    } catch (e) {
      setEmailError(`Couldn't fill test data: ${(e as Error).message}`);
    } finally { setPrefilling(false); }
  };

  const sendOtp = async () => {
    setEmailError("");
    if (!EMAIL_RE.test(c.email)) return setEmailError("Please enter a valid business email address");
    try {
      await api("otp/send", { body: { email: c.email } });
      setOtpSent(true);
      setOtp(["", "", "", ""]);
      requestAnimationFrame(() => digits.current[0]?.focus());
    } catch (e) { setEmailError((e as Error).message); }
  };

  const onDigit = async (i: number, v: string) => {
    const d = v.replace(/\D/g, "").slice(-1);
    const next = [...otp];
    next[i] = d;
    setOtp(next);
    setOtpError("");
    if (d && i < 3) digits.current[i + 1]?.focus();
    if (next.every(Boolean)) {
      try {
        await api("otp/verify", { body: { email: c.email, code: next.join("") } });
        set({ emailVerified: true });
      } catch (e) { setOtpError((e as Error).message); }
    }
  };

  const validate = (): Errors => ({
    businessType: c.businessType ? undefined : "Please select your business type",
    tradingName: c.tradingName.trim() ? undefined : "Please enter your trading name",
    "business-postcode": c.businessAddress ? undefined : "Please enter your business postcode and select an address",
    title: c.title ? undefined : "Please select your title", // wording from screenshot 11
    firstName: c.firstName.trim() ? undefined : "Please enter your first name",
    lastName: c.lastName.trim() ? undefined : "Please enter your last name",
    phone: PHONE_RE.test(c.phone.replace(/\s/g, "")) ? undefined : "Please enter a valid phone number",
    phone2: !c.phone2 || PHONE_RE.test(c.phone2.replace(/\s/g, "")) ? undefined : "Please enter a valid phone number",
    emergencyName: c.emergencyName.trim() ? undefined : "Please enter the business name displayed at this location",
    "emergency-postcode": c.emergencyMode === "new" && !c.emergencyAddress ? "Please enter the emergency address" : undefined,
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!c.emailVerified) { setEmailError(emailError || "Please verify your business email to continue"); return document.getElementById("email")?.focus(); }
    const errs = validate();
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) return focusFirstError(errs);
    setBusy(true);
    try {
      // Captured: clicking "Next: Authorisation" sends create_cart to POST /order/api/cart/
      // Captured: create_cart on leaving Your details. The API also takes "journey" + "basket" (server-side pricing).
      const st = useOrder.getState();
      if (activeJourney() === "bb") {
        await bbClj.createOrder(); // BB CLJ steps 7, 9, 8, 10
        return router.push(jp(c.businessType === "Sole trader" ? "/authorisation" : "/delivery"));
      }
      const res = await api<{ createCart: { id: string } }>("carts", { body: { journey: activeJourney(), basket: buildBasket(st), ...buildCreateCart(st) }, record: "create_cart" });
      s.set({ cartId: res.createCart.id });
      await api(`carts/${res.createCart.id}/customer`, { method: "PUT", body: buildCustomer(st), record: "customer" });
      router.push(jp(c.businessType === "Sole trader" ? "/authorisation" : "/delivery"));
    } catch (err) {
      setErrors({ form: (err as Error).message });
    } finally { setBusy(false); }
  };

  // Screenshot 09 (no business type yet): "Next: Delivery & setup"; 11 (Sole trader): "Next: Authorisation"
  const nextLabel = c.businessType === "Sole trader" ? "Next: Authorisation" : "Next: Delivery & setup";

  return (
    <CheckoutShell step="your-details" formId="details-form" nextLabel={nextLabel} backHref="/numbers" busy={busy}>
      <form id="details-form" className="checkout-card" onSubmit={submit} noValidate aria-labelledby="details-title">
        <h1 id="details-title" className="checkout-title">Your details</h1>
        {/* SIMULATOR ONLY: not on the real site */}
        <DemoPrefillBar onFill={prefill} />
        {c.emailVerified && (
          <div className="verified-banner" role="status" data-testid="email-verified-banner">
            <p><Tick /> <strong>{c.email} has been verified</strong></p>
            <p className="small">Need to use a different email?{" "}
              <button type="button" className="link-btn" onClick={() => { set({ emailVerified: false }); setOtpSent(false); }} data-testid="verify-here-link">Verify here</button>
            </p>
          </div>
        )}
        <p className="lead-text">Please provide your details below so we can create your <strong>new account</strong>.</p>
        <hr />

        <h2 className="section-h">Verify your business email</h2>
        <p className="small" style={{ marginBottom: 12 }}>Send a one-time passcode to verify your business email below.</p>
        <TextField name="email" label="Enter your business email" type="email" autoComplete="email" value={c.email} disabled={c.emailVerified}
          onChange={(v) => { set({ email: v }); setOtpSent(false); }} error={emailError}
          after={!c.emailVerified && <button type="button" className="btn btn-secondary" onClick={sendOtp} data-testid="verify-email">Verify email</button>} />
        {c.emailVerified && <p className="ok-text" data-testid="email-verified-status"><Tick /> Verified</p>}
        <details className="small-details">
          <summary>Why should I verify my business email?</summary>
          <p className="small">{/* ASSUMED */}We use your business email to create your account and send your order updates and pre-contract summary.</p>
        </details>

        {otpSent && !c.emailVerified && (
          <fieldset className="otp-box" aria-describedby={otpError ? "otp-error otp-test-hint" : "otp-test-hint"} data-testid="otp-box">
            <legend>Please enter the one-time passcode (OTP) sent to <strong>{c.email}</strong></legend>
            <div className="otp-inputs">
              {otp.map((d, i) => (
                <input key={i} ref={(el) => { digits.current[i] = el; }} value={d} inputMode="numeric" maxLength={1} autoComplete="one-time-code"
                  aria-label={`Passcode digit ${i + 1} of 4`} data-testid={`otp-digit-${i + 1}`} aria-invalid={!!otpError || undefined}
                  onChange={(e) => onDigit(i, e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Backspace" && !d && i > 0) digits.current[i - 1]?.focus(); }} />
              ))}
            </div>
            <FieldError id="otp-error" msg={otpError} />
            {/* SIMULATOR ONLY (not on the real site): the API accepts 9999 unless started with OTP_CODE */}
            <p id="otp-test-hint" className="hint" data-testid="otp-test-hint">
              Test passcode: <strong>{process.env.NEXT_PUBLIC_TEST_OTP ?? "9999"}</strong>
            </p>
            {/* ASSUMED: resend link */}
            <button type="button" className="link-btn small" onClick={sendOtp} data-testid="otp-resend">Resend passcode</button>
          </fieldset>
        )}
        {c.emailVerified && otpSent && <p className="ok-text" role="status">Thank you - verification successful!</p>}

        {!c.emailVerified && <p className="small" style={{ marginTop: 16 }}>Already have an account? <a href="#" data-testid="login-link">Log in</a></p>}

        {c.emailVerified && (
          <>
            <h2 className="section-h">Business details</h2>
            <SelectField name="businessType" label="Business type" value={c.businessType} onChange={(v) => set({ businessType: v })}
              options={assumed.businessTypes} error={errors.businessType} className="w-half" />
            <details className="inline-details"><summary>What is my business type?</summary>
              <p className="small">{/* ASSUMED */}Choose Sole trader if you own and run the business yourself, or Limited company if it's registered at Companies House.</p></details>
            <TextField name="tradingName" label="Trading name" value={c.tradingName} onChange={(v) => set({ tradingName: v })} error={errors.tradingName} autoComplete="organization" />
            {c.businessType === "Sole trader" && (
              <p className="owner-note" data-testid="owner-note"><Info size={16} /> You must be the owner of your business. Please don&apos;t complete this order on the owner&apos;s behalf.</p>
            )}
            <AddressFinder name="business" label="Business postcode" value={c.businessAddress} onChange={(a) => set({ businessAddress: a })} error={errors["business-postcode"]} />

            <h2 className="section-h">Personal details</h2>
            <SelectField name="title" label="Title" value={c.title} onChange={(v) => set({ title: v })} options={assumed.titles} error={errors.title} className="w-half" />
            <div className="two-col">
              <TextField name="firstName" label="First name" value={c.firstName} onChange={(v) => set({ firstName: v })} error={errors.firstName} autoComplete="given-name" />
              <TextField name="lastName" label="Last name" value={c.lastName} onChange={(v) => set({ lastName: v })} error={errors.lastName} autoComplete="family-name" />
              <TextField name="phone" label="Phone number" type="tel" inputMode="tel" value={c.phone} onChange={(v) => set({ phone: v })} error={errors.phone} autoComplete="tel" />
              <TextField name="phone2" label="Second Contact number" optional type="tel" inputMode="tel" value={c.phone2} onChange={(v) => set({ phone2: v })} error={errors.phone2} />
            </div>

            <h2 className="section-h">Details for emergency services</h2>
            <details className="small-details"><summary>Why do we need emergency services details?</summary>
              <p className="small">{/* ASSUMED */}If someone calls 999 from your number, emergency services use this name and address to find you.</p></details>
            <TextField name="emergencyName" label="Business name (as displayed at this location)" value={c.emergencyName} onChange={(v) => set({ emergencyName: v })}
              error={errors.emergencyName} hint="Provide the business name written on external signage at the building. Use the business's trading name if there is no external signage." />
            <RadioGroup name="emergencyMode" legend="Emergency address" legendClass="section-h-sm" value={c.emergencyMode} onChange={(v) => set({ emergencyMode: v as "same" | "new" })} small
              options={[{ value: "same", label: "Same as my business address", detail: formatAddress(c.businessAddress) }, { value: "new", label: "Add a new emergency address" }]} />
            {c.emergencyMode === "new" && (
              <AddressFinder name="emergency" label="Emergency address postcode" value={c.emergencyAddress} onChange={(a) => set({ emergencyAddress: a })} error={errors["emergency-postcode"]} />
            )}

            <fieldset className="marketing" data-testid="group-marketing">
              <legend className="section-h">Marketing preferences</legend>
              <p className="small">We&apos;d like to keep in touch with the latest news and services that may be of interest. If you would like to receive these communications, please choose your preferred contact method. You can opt-out at any time via My Account.</p>
              <div className="check-row">
                {MARKETING.map((m) => (
                  <Checkbox key={m} name={`marketing-${m.toLowerCase()}`} label={m} checked={c.marketing.includes(m)}
                    onChange={(on) => set({ marketing: on ? [...c.marketing, m] : c.marketing.filter((x) => x !== m) })} />
                ))}
                <Checkbox name="marketing-all" label="Select all" checked={c.marketing.length === MARKETING.length}
                  onChange={(on) => set({ marketing: on ? [...MARKETING] : [] })} />
              </div>
              <p className="small" style={{ marginTop: 16 }}>For further information on how we handle your personal data, please view our <a href="#">privacy policy</a>.</p>
            </fieldset>
            {errors.form && <p className="error-banner" role="alert" data-testid="details-error">{errors.form}</p>}
          </>
        )}
      </form>
      <WebexCard />
    </CheckoutShell>
  );
}
