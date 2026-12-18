export const gbp = (n: number) =>
  `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Device cards show whole pounds without pence, e.g. "£75" (screenshot 06). */
export const gbpShort = (n: number) => (Number.isInteger(n) ? `£${n}` : gbp(n));

/** Stable, readable test-id slug: "Yealink T34W" -> "yealink-t34w", "11+" -> "11plus". */
export const slug = (s: string) =>
  s.toLowerCase().replace(/\+/g, "plus").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
