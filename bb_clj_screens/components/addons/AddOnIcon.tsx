import { AppIcon } from "../icons";

/**
 * ASSUMED artwork: the add-on icons in screenshot 05 (Webex, gauge, waveform, link) are not in the
 * captured image set, so these are hand-drawn approximations.
 */
export function AddOnIcon({ name }: { name: string }) {
  const stroke = { fill: "none", stroke: "#7a4fd0", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  let glyph: React.ReactNode;
  if (name.startsWith("Webex")) return <span className="addon-icon"><AppIcon size={26} /></span>;
  if (name === "Call Analytics Pro") glyph = <><path {...stroke} d="M5 16a7 7 0 1114 0" /><path {...stroke} d="M12 16l3-4" /></>;
  else if (name === "Call Recording Pro") glyph = <path {...stroke} d="M4 12v0M7 9v6M10 6v12M13 9v6M16 7v10M19 11v2" />;
  else glyph = <><circle {...stroke} cx="7" cy="7" r="2.5" /><circle {...stroke} cx="17" cy="17" r="2.5" /><path {...stroke} d="M9 8.5c4 0 6 2 6.5 6.5" /></>;
  return (
    <span className="addon-icon">
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">{glyph}</svg>
    </span>
  );
}
