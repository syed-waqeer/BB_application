"use client";
import { useState } from "react";

/**
 * SIMULATOR ONLY (not on the real BT site): one-click "Fill with test data" for quick demos.
 * Each screen passes its own fill action; the user still presses Next.
 */
export function DemoPrefillBar({ onFill }: { onFill: () => void | Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="demo-bar" data-testid="demo-prefill-bar">
      <span className="small">Demo shortcut{error && <span role="alert" style={{ color: "var(--err)" }}> · {error}</span>}</span>
      <button type="button" className="btn btn-secondary btn-sm" disabled={busy} data-testid="prefill-test-data"
        onClick={async () => {
          setBusy(true);
          setError("");
          try { await onFill(); } catch (e) { setError(`Couldn't fill test data: ${(e as Error).message}`); } finally { setBusy(false); }
        }}>
        {busy ? "Filling…" : "Fill with test data"}
      </button>
    </div>
  );
}
