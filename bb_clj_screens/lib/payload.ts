/**
 * Builds request bodies in the SAME SHAPE as the captures in data/raw/ (from the docx):
 *  - create_cart          (cart.request.json)
 *  - manage_delivery_info (manage-delivery-info.request.json)
 *  - order submission     (order-submission.request.json)
 * Parts the captured route didn't exercise (add-ons, headsets, extra numbers, expert setup) follow the
 * same pattern and are marked ASSUMED.
 */
import { findProduct, getPlan, planTypes, planMonthlyPrice, additionalNumberPrice, defaultContractTerm, productMonthly, productOneOff } from "./catalogue";
import { config } from "./journey";
import { computeTotals, deliveryCharge, effectiveAddOnQty, expertSetupPrice, totalDevices, totalUsers, annualIncrement, contractMonths } from "./pricing";
import { payloadAddress } from "./address";
import type { OrderState } from "./store";

const cfg = (name: string, value: string | number) => ({ name, value: String(value) });
const parseArea = (s: string) => {
  const m = s.match(/^(.*)\s+\((\d+)\)$/);
  return m ? { name: m[1], ndc: m[2] } : { name: s, ndc: "" };
};

// Product codes/names per journey (data/<journey>/journey.json "payload"). DV = captured; BB = ASSUMED.
const P = () => config.payload;
type CodeKey = "root" | "service" | "numbers" | "additionalNumbers" | "directory" | "devicesBundle" | "devices" | "delivery";
const code = (k: CodeKey) => ({ productCode: P()[k][0], productName: P()[k][1] });

export function buildCreateCart(s: OrderState) {
  const users = totalUsers(s.packages);
  const area = parseArea(s.areaCode);
  const t = computeTotals({ ...s, setupType: s.checkout.setupType });
  const term = defaultContractTerm();
  const voiceChildren: unknown[] = planTypes().filter((p) => s.packages[p] > 0).map((p) => ({
    productCode: getPlan(p).productCode,
    productName: P().packageName,
    quantity: 1,
    productConfiguration: [cfg(P().packageTypeAttr, p), cfg("numberOfUsers", s.packages[p])],
    pricing: { currency: "GBP", oneOffPrice: 0, recurringPrice: planMonthlyPrice(p) * s.packages[p] },
    contractTerm: term,
  }));
  voiceChildren.push({
    ...code("numbers"),
    quantity: 1,
    productConfiguration: [cfg("ndcCode", area.ndc), cfg("geographicalLocationName", area.name), cfg("numbersQuantity", users)],
  });
  if (s.additionalNumbers > 0) {
    const extra = parseArea(s.additionalAreaCode || s.areaCode);
    voiceChildren.push({ // ASSUMED shape
      ...code("additionalNumbers"),
      quantity: s.additionalNumbers,
      productConfiguration: [cfg("ndcCode", extra.ndc), cfg("geographicalLocationName", extra.name), cfg("numbersQuantity", s.additionalNumbers)],
      pricing: { currency: "GBP", oneOffPrice: 0, recurringPrice: additionalNumberPrice() * s.additionalNumbers },
    });
  }
  voiceChildren.push({ ...code("directory"), quantity: 1, productConfiguration: [cfg("directoryEntryType", s.directory)] });
  for (const [name, q] of Object.entries(s.addOns)) {
    const p = findProduct(name);
    const n = effectiveAddOnQty(name, q, s.packages);
    if (p && n > 0) voiceChildren.push({ // ASSUMED shape
      productCode: p.productCode, productName: P().addOnName, quantity: n,
      productConfiguration: [cfg("addOnType", name)],
      pricing: { currency: "GBP", oneOffPrice: 0, recurringPrice: productMonthly(p) * n },
    });
  }

  const cartItems: unknown[] = [{
    ...code("root"),
    quantity: 1,
    productConfiguration: [
      cfg("contractTerm", term), cfg("ATT_RT_ContractTerm_ModSol", term),
      cfg("serviceLevelCategory", "Maintained"), cfg("portIntent", s.keepNumbers === "yes" ? "Yes" : "No"),
      cfg("annualPriceIncrement", annualIncrement()),
    ],
    childItems: [{ ...code("service"), quantity: 1, productConfiguration: [cfg(P().serviceUsersAttr, users)], childItems: voiceChildren }],
  }];

  const deviceCount = totalDevices(s.devices);
  if (deviceCount > 0) {
    const deviceItems: unknown[] = Object.entries(s.devices).map(([name, q]) => {
      const p = findProduct(name)!;
      return {
        productCode: p.productCode,
        productName: (P().deviceNames as Record<string, string>)[p.productCode] ?? "Device",
        quantity: q,
        productConfiguration: [cfg("deviceType", name), cfg("numberOfIpPhones", q), cfg("itemCode", ""), cfg("FV_manufacturerName", name.split(" ")[0])], // itemCode not in catalogue (GAP)
        pricing: { currency: "GBP", oneOffPrice: productOneOff(p) * q, recurringPrice: 0 },
      };
    });
    deviceItems.push({ ...code("delivery"), quantity: 1, productConfiguration: [cfg("numberOfEquipment", deviceCount)], pricing: { oneOffPrice: deliveryCharge(deviceCount), recurringPrice: 0 } });
    cartItems.push({
      ...code("devicesBundle"), quantity: 1, relationshipType: "BUNDLE", productConfiguration: [],
      childItems: [{ ...code("devices"), quantity: 1, childItems: deviceItems }],
    });
  }
  if (s.checkout.setupType && s.checkout.setupType !== "self") {
    const p = findProduct(s.checkout.setupType);
    if (p) cartItems.push({ // ASSUMED shape
      productCode: p.productCode, productName: s.checkout.setupType, quantity: 1, productConfiguration: [cfg("numberOfUsers", users)],
      pricing: { currency: "GBP", oneOffPrice: expertSetupPrice(s.checkout.setupType, users), recurringPrice: 0 },
    });
  }

  return {
    userType: "CREDENTIAL",
    operations: [{
      type: "create_cart",
      data: {
        journeyType: "ACQUISITION",
        cartItems,
        cartPrice: { oneOffPrice: t.oneOff, recurringPrice: t.monthly, totalPrice: Math.round((t.oneOff + t.monthly * contractMonths()) * 100) / 100 },
        // Captured value was "9" for 1-10 employees. ASSUMED: "9" = 1-10, "11" = 11+ (GAP)
        attributes: [{ name: "companySize", value: s.companySize === "11+" ? "11" : "9", type: "CART" }, { name: "featureFlag", value: "Y", type: "CART" }],
      },
    }],
  };
}

export function buildDeliveryInfo(s: OrderState) {
  const c = s.checkout;
  const same = c.deliveryMode !== "new";
  const addr = same ? c.businessAddress : c.deliveryAddress;
  return {
    cartId: s.cartId,
    operations: [{
      type: "manage_delivery_info",
      data: {
        deliveryInfos: [{
          action: "SAVE",
          clientRef: "single",
          address: {
            ...(addr ? payloadAddress(addr) : {}),
            geographicSubAddress: { buildingName: "", subBuilding: "", subStreet: "", subLocality: "", ...(addr?.geographicSubAddress?.[0] ?? {}) },
            type: "DELIVERY",
            attributes: [{ name: "isAddressSameAsBusiness", value: same ? "Y" : "N" }],
          },
          contact: {
            title: c.title.replace(/\.$/, "").toUpperCase(),
            firstName: c.firstName, lastName: c.lastName, phone: c.phone, email: c.email,
            type: "DELIVERY", attributes: [{ name: "isContactSameAsBusiness", value: "Y" }],
          },
          accessNotes: "",
        }],
        isMultiLocationDelivery: c.multiDelivery,
      },
    }],
    userType: "CREDENTIAL",
  };
}

export function buildOrderSubmission(s: OrderState) {
  const c = s.checkout;
  const billing = c.billingMode === "new" ? c.billingAddress : c.businessAddress;
  return {
    cartId: s.cartId,
    operations: [
      // Captured: "2026-11-23T06:30:00Z" for the chosen start date
      { type: "cart_attributes", data: [{ name: "requestedCompletionDate", value: `${c.startDate}T06:30:00Z`, type: "CART" }] },
      { type: "submit_cart", data: { cartId: s.cartId } },
      { type: "payment_details", data: { billingAddress: billing ? payloadAddress(billing) : null } },
    ],
  };
}

/** ASSUMED API shape: the basket the backend validates and prices (POST /carts, PUT /carts/{id}/basket). */
export function buildBasket(s: OrderState) {
  return {
    companySize: s.companySize ?? "1-10",
    packages: s.packages,
    additionalNumbers: s.additionalNumbers,
    internationalBundle: s.internationalBundle,
    addOns: Object.fromEntries(Object.entries(s.addOns).map(([k, q]) => [k, effectiveAddOnQty(k, q, s.packages)]).filter(([, q]) => (q as number) > 0)),
    devices: s.devices,
    setupType: s.checkout.setupType,
    offerCode: s.offerCode,
    keepNumbers: s.keepNumbers || "no",
    areaCode: s.areaCode,
    additionalAreaCode: s.additionalAreaCode || undefined,
    directory: s.directory,
  };
}

/** ASSUMED API shape: PUT /carts/{id}/customer. */
export function buildCustomer(s: OrderState) {
  const c = s.checkout;
  return {
    email: c.email, businessType: c.businessType, tradingName: c.tradingName, businessAddress: c.businessAddress,
    title: c.title, firstName: c.firstName, lastName: c.lastName, phone: c.phone.replace(/\s/g, ""), phone2: c.phone2.replace(/\s/g, ""),
    emergencyName: c.emergencyName, emergencyAddress: c.emergencyMode === "new" ? c.emergencyAddress : c.businessAddress, marketing: c.marketing,
  };
}
