"use client";
import * as bbClj from "@/lib/bbClj";
import { activeJourney, jp } from "@/lib/journey";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { withBase } from "@/lib/base";
import { findProduct, imageFor, productsIn } from "@/lib/catalogue";
import { formatAddress } from "@/lib/address";
import { gbp } from "@/lib/format";
import { buildBasket, buildDeliveryInfo } from "@/lib/payload";
import { expertSetupPrice, totalDevices, totalUsers } from "@/lib/pricing";
import { useOrder } from "@/lib/store";
import { AddressFinder } from "../AddressFinder";
import { Checkbox, FieldError, RadioGroup, focusFirstError, type Errors } from "../form";
import { Info } from "../icons";
import { DemoPrefillBar } from "../DemoPrefillBar";
import { CheckoutShell, needsCreditCheck } from "./CheckoutShell";

interface Slot { validFor: { startDateTime: string; endDateTime: string }; attributes: { name: string; value: string }[] }
const slotId = (s: Slot) => s.attributes.find((a) => a.name === "slotId")?.value ?? s.validFor.startDateTime;
const LONDON = { timeZone: "Europe/London" } as const;
const dayLabel = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { ...LONDON, weekday: "long", day: "numeric", month: "long" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { ...LONDON, hour: "numeric", minute: "2-digit", hour12: true }).replace(" ", "");

// The captured GraphQL operation name; the query text itself wasn't captured (ASSUMED body).
const SLOTS_QUERY = "query searchTimeSlotsV2($input: SearchTimeSlotInput) { searchTimeSlotsV2(input: $input) { availableTimeSlot { validFor { startDateTime endDateTime } type attributes { name value } } } }";

/** Screen 11: "Delivery and setup" (screenshot 15) + expert setup appointment (data captured, UI ASSUMED). */
export function DeliveryScreen() {
  const router = useRouter();
  const s = useOrder();
  const c = s.checkout;
  const set = s.setCheckout;
  const [errors, setErrors] = useState<Errors>({});
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [busy, setBusy] = useState(false);
  const hasDevices = totalDevices(s.devices) > 0;
  const users = totalUsers(s.packages);
  const expert = c.setupType && c.setupType !== "self";

  useEffect(() => {
    if (!expert || slots) return;
    api<{ data: { searchTimeSlotsV2: { availableTimeSlot: Slot[] } } }>("graphql", {
      body: { operationName: "searchTimeSlotsV2", query: SLOTS_QUERY, variables: { input: { type: "DVBRES" } } },
    }).then((r) => setSlots(r.data.searchTimeSlotsV2.availableTimeSlot)).catch(() => setSlots([]));
  }, [expert, slots]);

  const now = Date.now();
  const byDay = (slots ?? []).reduce<Record<string, Slot[]>>((m, sl) => {
    const d = dayLabel(sl.validFor.startDateTime);
    (m[d] ??= []).push(sl);
    return m;
  }, {});

  /** SIMULATOR ONLY: delivery to the business address, first expert/engineer setup, first future slot. */
  const prefill = async () => {
    const setup = productsIn("ExpertSetup").find((p) => p.prices[0]?.attributes.defaultUsers)?.type ?? "self";
    let slot = "";
    if (setup !== "self") {
      const r = await api<{ data: { searchTimeSlotsV2: { availableTimeSlot: Slot[] } } }>("graphql", {
        body: { operationName: "searchTimeSlotsV2", query: SLOTS_QUERY, variables: { input: { type: "DVBRES" } } },
      });
      const list = r.data.searchTimeSlotsV2.availableTimeSlot;
      setSlots(list);
      const next = list.find((sl) => new Date(sl.validFor.startDateTime).getTime() > Date.now());
      slot = next ? slotId(next) : "";
    }
    set({ multiDelivery: false, deliveryMode: hasDevices ? "same" : c.deliveryMode, setupType: setup, appointmentSlot: slot });
    setErrors({});
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Errors = {
      deliveryMode: hasDevices && !c.deliveryMode ? "Please select a delivery address" : undefined,
      "delivery-postcode": hasDevices && c.deliveryMode === "new" && !c.deliveryAddress ? "Please enter the delivery address" : undefined,
      setupType: c.setupType ? undefined : "Please choose how you'd like to set up your service",
      appointmentSlot: expert && !c.appointmentSlot ? "Please choose an appointment" : undefined,
    };
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) return focusFirstError(errs);
    setBusy(true);
    try {
      if (activeJourney() === "bb") {
        await bbClj.createSite(); // BB CLJ steps 13.1, 13.3, 13.2
        return router.push(jp("/payment"));
      }
      if (hasDevices) await api(`carts/${s.cartId}/delivery`, { body: buildDeliveryInfo(useOrder.getState()), record: "manage_delivery_info" });
      // ASSUMED: persist the setup choice on the cart (re-priced by the server)
      await api(`carts/${s.cartId}/basket`, { method: "PUT", body: { basket: buildBasket(useOrder.getState()) }, record: "basket_update" });
      router.push(jp("/payment"));
    } catch (err) {
      setErrors({ form: (err as Error).message });
    } finally { setBusy(false); }
  };

  // Setup products = catalogue ExpertSetup items priced per user (DV: Remote / On-site expert; BB: installs)
  const setupProducts = productsIn("ExpertSetup").filter((p) => p.prices[0]?.attributes.defaultUsers);
  const setupOption = (name: string) => {
    const p = findProduct(name);
    const icon = imageFor(name);
    return {
      value: name,
      label: `${name} - ${gbp(expertSetupPrice(name, users))}`,
      detail: <span className="setup-detail">{icon && <Image src={withBase(icon)} alt="" width={28} height={28} />} {p?.description}</span>,
    };
  };

  return (
    <CheckoutShell step="delivery" formId="delivery-form" nextLabel="Next: Payment" busy={busy}
      backHref={needsCreditCheck(c.businessType) ? "/authorisation" : "/your-details"}>
      <form id="delivery-form" className="checkout-card" onSubmit={submit} noValidate aria-labelledby="delivery-title">
        <h1 id="delivery-title" className="checkout-title">Delivery and setup</h1>
        <DemoPrefillBar onFill={prefill} />
        <p className="lead-text">Organise your equipment delivery and choose your setup date. We&apos;ll aim to deliver your equipment in two working days.</p>
        <hr />
        <h2 className="section-h">Delivery</h2>
        {hasDevices ? (
          <>
            <p className="small" style={{ marginBottom: 14 }}>Delivery in 2-3 working days for orders placed Monday to Friday before 2:30PM GMT.</p>
            <div className="multi-box">
              <Checkbox name="multiDelivery" label="I need delivery to multiple addresses" checked={c.multiDelivery} onChange={(v) => set({ multiDelivery: v })} />
              <span className="small" style={{ color: "var(--p)", display: "inline-flex", gap: 6 }}><Info size={16} /> Additional charges will apply</span>
            </div>
            {c.multiDelivery && <p className="hint" data-testid="multi-delivery-note">{/* ASSUMED */}Multiple delivery addresses aren&apos;t available in this simulation. We&apos;ll deliver everything to the address below.</p>}
            <RadioGroup name="deliveryMode" legend="Delivery address" legendClass="visually-hidden" value={c.deliveryMode} onChange={(v) => set({ deliveryMode: v as "same" | "new" })} error={errors.deliveryMode} small
              options={[
                { value: "same", label: "Same as my business address", detail: <>{formatAddress(c.businessAddress)}<br />Site contact: {c.firstName} {c.lastName}</> },
                { value: "new", label: "Add a new delivery address" },
              ]} />
            {c.deliveryMode === "same" && (
              <Link href={jp("/your-details")} className="btn-link small" data-testid="change-site-contact">Change site contact</Link>
            )}
            {c.deliveryMode === "new" && <AddressFinder name="delivery" label="Delivery postcode" value={c.deliveryAddress} onChange={(a) => set({ deliveryAddress: a })} error={errors["delivery-postcode"]} />}
          </>
        ) : (
          <p className="small" data-testid="no-delivery-note">{/* ASSUMED */}You haven&apos;t added any devices, so there&apos;s nothing to deliver.</p>
        )}
        <hr />

        {/* ASSUMED section: setup choice. Products and prices from catalogue ExpertSetup; the appointment slots are the captured searchTimeSlotsV2 response. */}
        <h2 className="section-h">Setup</h2>
        <RadioGroup name="setupType" legend="How would you like to set up your service?" value={c.setupType} error={errors.setupType} small
          onChange={(v) => set({ setupType: v, appointmentSlot: "" })}
          options={[
            { value: "self", label: "I'll set it up myself - free", detail: "Follow our step-by-step guides in your Business Portal." },
            ...setupProducts.map((p) => setupOption(p.type)),
          ]} />

        {expert && (
          <fieldset className="slots" aria-describedby={errors.appointmentSlot ? "appointmentSlot-error" : undefined} data-testid="appointment-slots">
            <legend className="section-h-sm">Choose your setup appointment</legend>
            {!slots && <p role="status">Loading available appointments…</p>}
            {slots && slots.length === 0 && <p role="alert">Sorry, no appointments are available. Please try again later.</p>}
            {Object.entries(byDay).map(([day, list]) => (
              <div key={day} className="slot-day">
                <p className="slot-day-label">{day}</p>
                <div className="slot-row">
                  {list.map((sl) => {
                    const id = slotId(sl);
                    const past = new Date(sl.validFor.startDateTime).getTime() < now;
                    return (
                      <label key={id} className={`slot${c.appointmentSlot === id ? " on" : ""}${past ? " past" : ""}`} htmlFor={`slot-${id}`}>
                        <input type="radio" id={`slot-${id}`} name="appointmentSlot" value={id} disabled={past} checked={c.appointmentSlot === id}
                          onChange={() => set({ appointmentSlot: id })} data-testid={`slot-${id}`} />
                        {time(sl.validFor.startDateTime)} to {time(sl.validFor.endDateTime)}
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
            <FieldError id="appointmentSlot-error" msg={errors.appointmentSlot} />
          </fieldset>
        )}
        {errors.form && <p className="error-banner" role="alert">{errors.form}</p>}
      </form>
    </CheckoutShell>
  );
}
