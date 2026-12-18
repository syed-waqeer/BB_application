"use client";
import * as bbClj from "@/lib/bbClj";
import { activeJourney, assumed, config, jp } from "@/lib/journey";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { imageFor } from "@/lib/catalogue";
import { withBase } from "@/lib/base";
import { totalUsers } from "@/lib/pricing";
import { useOrder } from "@/lib/store";
import { Header } from "../Header";
import { StepBar, PRE_CHECKOUT_STEPS } from "../StepBar";
import { StickyFooter } from "../StickyFooter";
import { FieldError, RadioGroup, focusFirstError, type Errors } from "../form";
import { Chat, ChevronLeft, Info, Search } from "../icons";

const areaCodes = () => assumed.areaCodes.list;
const DIRECTORY = [
  "Add my number to all directory services",
  "Add my number to 118 directory enquiries voice only service",
  "Do not add my number to any directory",
];

function AreaCodeInput({ id, label, value, onChange, error, assigned, of }: { id: string; label: string; value: string; onChange: (v: string) => void; error?: string; assigned: number; of: number }) {
  return (
    <div className="field">
      <div className="area-label-row">
        <label htmlFor={id}>{label}</label>
        <span className={`badge-grey${assigned ? " badge-ok" : ""}`} data-testid={`${id}-assigned`}>Assigned {assigned} out of {of}</span>
      </div>
      <div className="search-input">
        <Search size={16} />
        {/* ASSUMED: native searchable input + datalist stands in for the real combobox */}
        <input id={id} name={id} list={`${id}-list`} value={value} placeholder="Select area code" autoComplete="off"
          onChange={(e) => onChange(e.target.value)} aria-invalid={!!error || undefined} aria-describedby={error ? `${id}-error` : undefined}
          data-testid={`field-${id}`} className={error ? "invalid" : undefined} />
        <datalist id={`${id}-list`}>{areaCodes().map((a) => <option key={a} value={a} />)}</datalist>
      </div>
      <FieldError id={`${id}-error`} msg={error} />
    </div>
  );
}

/** Screen 7: "Number configuration" (screenshots 07-08). */
export function NumbersScreen() {
  const router = useRouter();
  const s = useOrder();
  const [errors, setErrors] = useState<Errors>({});
  const users = totalUsers(s.packages);
  const img = (n: string) => withBase(imageFor(n)!);

  const [busy, setBusy] = useState(false);
  const next = async () => {
    const e: Errors = {
      keepNumbers: s.keepNumbers ? undefined : "Please select an option",
      areaCode: areaCodes().includes(s.areaCode) ? undefined : "Please select an area code from the list",
      additionalAreaCode: s.additionalNumbers > 0 && !areaCodes().includes(s.additionalAreaCode) ? "Please select an area code from the list" : undefined,
      directory: s.directory ? undefined : "Please select a directory listing preference",
    };
    setErrors(e);
    if (Object.values(e).some(Boolean)) return focusFirstError(e);
    if (activeJourney() === "bb") {
      // BB CLJ: go to checkout = create basket (4), add children (5), fetch discounts (2)
      setBusy(true);
      try { await bbClj.goToCheckout(); } catch (err) { setBusy(false); return setErrors({ form: (err as Error).message }); }
      setBusy(false);
    }
    router.push(jp("/your-details"));
  };

  return (
    <>
      <Header />
      <main id="main">
        <StepBar steps={PRE_CHECKOUT_STEPS} current={3} />
        <div className="container">
          <Link href={jp("/devices")} className="back-link" data-testid="step-back"><ChevronLeft /> Back</Link>
          <h1 className="page-title tight">Number configuration</h1>
          <p className="page-intro">Opt to keep existing numbers, assign area codes for new numbers and pick your directory listing.</p>

          <form className="numbers-col" onSubmit={(e) => { e.preventDefault(); next(); }} noValidate>
            <section className="num-card" aria-labelledby="keep-title" data-testid="numbers-keep-card">
              <Image src={img("Number Porting Icon")} alt="" width={44} height={44} className="num-icon" />
              <div>
                <h2 id="keep-title">Do you want to keep your existing numbers?</h2>
                <p>Bring over some or all of your existing phone numbers from your current service without interruption to your business.</p>
                <details className="inline-details" data-testid="numbers-how-to-port">
                  <summary>How to bring over existing numbers</summary>
                  {/* ASSUMED copy */}
                  <p>After your service begins, you can port or transfer your existing numbers from your current provider through your Business Portal.</p>
                </details>
                <RadioGroup name="keepNumbers" legend="Do you want to keep your existing numbers?" legendClass="visually-hidden" error={errors.keepNumbers}
                  value={s.keepNumbers} onChange={(v) => s.set({ keepNumbers: v as "yes" | "no" })} small
                  options={[{ value: "yes", label: "Yes", detail: "You can port or transfer existing numbers after your service begins." }, { value: "no", label: "No" }]} />
              </div>
            </section>

            <section className="num-card" aria-labelledby="area-title" data-testid="numbers-area-card">
              <Image src={img("Area code Icon")} alt="" width={44} height={44} className="num-icon" />
              <div>
                <h2 id="area-title">Choose area codes for your new numbers</h2>
                <p>Area codes are the digits at the start of your number that identify the location. Each user receives a new number within their package that you can assign an area code to.</p>
                <details className="inline-details" data-testid="numbers-how-area-codes">
                  <summary>How do area codes work?</summary>
                  <p>{/* ASSUMED copy */}Choose the area you want your new numbers to appear to be from. Callers will see this area code.</p>
                </details>
                <dl className="basket-box" data-testid="numbers-basket">
                  <dt>In your basket:</dt>
                  <div><dt>Packages</dt><dd>{users} {users === 1 ? "number" : "numbers"}</dd></div>
                  <div><dt>Additional numbers</dt><dd>{s.additionalNumbers || "None"}</dd></div>
                </dl>
                <h3 className="sub-h">Package number</h3>
                <AreaCodeInput id="areaCode" label={users > 1 ? "Select the area code for your numbers" : "Select the area code for your number"} value={s.areaCode}
                  onChange={(v) => s.set({ areaCode: v })} error={errors.areaCode} assigned={areaCodes().includes(s.areaCode) ? users : 0} of={users} />
                {s.additionalNumbers > 0 && (
                  <>
                    <h3 className="sub-h">Additional numbers</h3>
                    <AreaCodeInput id="additionalAreaCode" label="Select the area code for your additional numbers" value={s.additionalAreaCode}
                      onChange={(v) => s.set({ additionalAreaCode: v })} error={errors.additionalAreaCode}
                      assigned={areaCodes().includes(s.additionalAreaCode) ? s.additionalNumbers : 0} of={s.additionalNumbers} />
                  </>
                )}
                <p className="hint" style={{ display: "flex", gap: 6 }}><Info size={16} /> You&apos;ll be able to assign users to specific numbers and packages later in your Business Portal.</p>
              </div>
            </section>

            <section className="num-card" aria-labelledby="dir-title" data-testid="numbers-directory-card">
              <Image src={img("Directory Listing Icon")} alt="" width={44} height={44} className="num-icon" />
              <div>
                <h2 id="dir-title">Directory listing preferences</h2>
                <p>Choose whether to list your {config.name} number in the Directory.</p>
                <details className="inline-details" data-testid="numbers-directory-options">
                  <summary>What are the directory listing options?</summary>
                  <p>{/* ASSUMED copy */}All directory services includes printed and online directories and 118 enquiries. The 118 option lists you for voice enquiries only.</p>
                </details>
                <RadioGroup name="directory" legend="Directory listing preferences" legendClass="visually-hidden" error={errors.directory}
                  value={s.directory} onChange={(v) => s.set({ directory: v })} small
                  options={DIRECTORY.map((d) => ({ value: d, label: d }))} />
              </div>
            </section>
            {errors.form && <p className="error-banner" role="alert" data-testid="numbers-error">{errors.form}</p>}
          </form>
        </div>
      </main>
      <StickyFooter nextLabel="Next: Your details" nextTestId="step-next-your-details" onNext={() => { if (!busy) void next(); }} />
      <button type="button" className="chat-launcher" aria-label="Chat with us" data-testid="chat-launcher"><Chat /></button>
    </>
  );
}
