"use client";
import { copy } from "@/lib/journey";
import { ChevronDown, Search, User } from "./icons";
import { slug } from "@/lib/format";

/**
 * Pre-checkout BT header (screenshots 01-08). The links are visual only. ASSUMED: they don't navigate
 * anywhere in this local clone (the real ones leave the order journey).
 */
export function Header() {
  const h = copy.header;
  return (
    <header>
      <div className="utility-bar">
        <nav aria-label="Segments">
          <ul>
            {h.utility.map((label) => (
              <li key={label}>
                <a href="#" data-testid={`header-segment-${slug(label)}`} aria-current={label === "UK business" ? "page" : undefined}>
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <button type="button" className="lang" data-testid="header-language" aria-label={`Language: ${h.language}`}>
          {h.language} <ChevronDown size={12} />
        </button>
      </div>
      <div className="main-nav">
        <nav aria-label="Main">
          <ul>
            {h.nav.map((label, i) => (
              <li key={label} style={{ display: "contents" }}>
                {i === 3 && <span className="sep" aria-hidden="true" />}
                <a href="#" data-testid={`header-nav-${slug(label)}`}>{label}</a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="nav-icons">
          <button type="button" className="icon-btn" aria-label="Search" data-testid="header-search"><Search /></button>
          <button type="button" className="icon-btn" aria-label="My account" data-testid="header-account"><User /></button>
        </div>
      </div>
    </header>
  );
}
