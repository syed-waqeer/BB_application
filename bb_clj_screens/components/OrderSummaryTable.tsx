"use client";
import { gbp } from "@/lib/format";
import { withVat, type Totals } from "@/lib/pricing";

/** Running order summary table: "Your order includes / One-off / Monthly" (screenshots 09-16). */
export function OrderSummaryTable({ totals, vat }: { totals: Totals; vat: boolean }) {
  const money = (n: number | null) => (n == null ? "--" : gbp(withVat(n, vat)));
  const main = totals.lines.filter((l) => !l.group);
  const addOns = totals.lines.filter((l) => l.group === "add-ons");
  const row = (l: Totals["lines"][number]) => (
    <tr key={l.key} data-testid={`summary-line-${l.key}`}>
      <td>{l.label}{l.detail && <span className="detail">{l.detail}</span>}</td>
      <td className="num">{money(l.oneOff)}{l.note ? "*" : ""}</td>
      <td className="num">{money(l.monthly)}</td>
    </tr>
  );
  const note = addOns.find((l) => l.note)?.note;
  return (
    <table className="summary-table" data-testid="summary-table">
      <caption className="visually-hidden">Order summary</caption>
      <thead>
        <tr>
          <th scope="col">Your order includes:</th>
          <th scope="col" className="num">One-off</th>
          <th scope="col" className="num">Monthly</th>
        </tr>
      </thead>
      <tbody>
        {main.map(row)}
        {addOns.length > 0 && <tr className="group-row"><th scope="rowgroup" colSpan={3}>Add-ons</th></tr>}
        {addOns.map(row)}
        {note && <tr className="note-row"><td colSpan={3}>{note}</td></tr>}
      </tbody>
      <tfoot>
        <tr>
          <td>Total ({vat ? "inc VAT" : "ex VAT"})</td>
          <td className="num" data-testid="summary-total-oneoff">{gbp(withVat(totals.oneOff, vat))}</td>
          <td className="num" data-testid="summary-total-monthly">{gbp(withVat(totals.monthly, vat))}</td>
        </tr>
      </tfoot>
    </table>
  );
}
