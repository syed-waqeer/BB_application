"use client";
import { Minus, Plus } from "./icons";

interface Props {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  /** Accessible name, e.g. "Essential users". */
  label: string;
  /** Test-id prefix, e.g. "package-qty-essential" -> -decrease / -input / -increase. */
  testId: string;
}

export function QuantityStepper({ value, onChange, min = 0, max = 999, label, testId }: Props) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  return (
    // Group name differs from the input's so getByLabel(label, { exact: true }) resolves to the input only.
    <div className="stepper" role="group" aria-label={`${label} quantity`} data-testid={testId}>
      <button type="button" onClick={() => onChange(clamp(value - 1))} disabled={value <= min}
        aria-label={`Decrease ${label}`} data-testid={`${testId}-decrease`}>
        <Minus />
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label={label}
        data-testid={`${testId}-input`}
        value={value}
        onChange={(e) => {
          const n = parseInt(e.target.value.replace(/\D/g, "") || "0", 10);
          onChange(clamp(n));
        }}
      />
      <button type="button" onClick={() => onChange(clamp(value + 1))} disabled={value >= max}
        aria-label={`Increase ${label}`} data-testid={`${testId}-increase`}>
        <Plus />
      </button>
    </div>
  );
}
