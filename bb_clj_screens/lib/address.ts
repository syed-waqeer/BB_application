/** Shape of GET /order/api/address/ results (captured, BtGeographicAddress). Only the fields we use are typed. */
export interface Address {
  id: string;
  uprn: string;
  streetNr: string;
  streetName: string;
  postcode: string;
  locality: string;
  city: string;
  county: string;
  country: string;
  bestAddressLine1?: string;
  geographicSubAddress?: { buildingName: string; subBuilding: string; subStreet: string; subLocality: string }[];
}

/** "14, Netherkirkgate, Aberdeen, Aberdeenshire, AB10 1AU" (format from screenshots 12-16). */
export const formatAddress = (a: Address | null | undefined) =>
  a ? [a.streetNr, a.streetName, a.locality, a.city, a.county, a.postcode].filter(Boolean).join(", ") : "";

export const normalisePostcode = (p: string) => p.toUpperCase().replace(/\s+/g, "");

/** UK postcode format check (client side, before calling the API). */
export const isUkPostcode = (p: string) => /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i.test(p.trim());

/** Address object as sent in the captured delivery / billing payloads. */
export const payloadAddress = (a: Address) => ({
  addressIdentifier: a.id,
  city: a.city,
  country: a.country,
  locality: a.locality,
  postcode: a.postcode,
  streetName: a.streetName,
  streetNr: a.streetNr,
  uprn: a.uprn,
});
