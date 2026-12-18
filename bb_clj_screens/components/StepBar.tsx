import { slug } from "@/lib/format";

export interface Step { label: string; sub?: string }

/** Pre-checkout steps (screenshots 03-08). The checkout steps (09-16) are a different list. */
export const PRE_CHECKOUT_STEPS: Step[] = [
  { label: "Packages" },
  { label: "Add-ons", sub: "Optional" },
  { label: "Devices", sub: "Optional" },
  { label: "Numbers" },
  { label: "Checkout" },
];

export function StepBar({ steps, current }: { steps: Step[]; current: number }) {
  return (
    <nav className="stepbar" aria-label="Order progress" data-testid="stepbar">
      <ol style={{ ["--steps" as string]: steps.length }}>
        {steps.map((s, i) => {
          const state = i < current ? "done" : i === current ? "current" : "todo";
          return (
            <li key={s.label} className={state} aria-current={i === current ? "step" : undefined}
              data-testid={`stepbar-step-${slug(s.label)}`} data-state={state}>
              <span className="step-label">{s.label}</span>
              {s.sub && <span className="step-sub">{s.sub}</span>}
              {state === "done" && <span className="visually-hidden"> (completed)</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
