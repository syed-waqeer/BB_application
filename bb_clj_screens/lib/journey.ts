/**
 * Journey registry: the same screens serve Digital Voice ("dv") and Business Broadband ("bb").
 * Only the DATA differs (data/<journey>/*.json). Components import `copy`, `assumed`, `catalogue`,
 * `images` and `config` from here; they are live proxies onto the ACTIVE journey, which is set by
 * <JourneyProvider> in app/[journey]/layout.tsx from the URL (/order/dv/... or /order/bb/...).
 *
 * Local single-user simulation: a module-level "active journey" is fine here (one journey per page).
 */
import dvCatalogue from "@/data/dv/catalogue.json";
import dvCopy from "@/data/dv/screen-copy.json";
import dvAssumed from "@/data/dv/assumed.json";
import dvImages from "@/data/dv/images.json";
import dvConfig from "@/data/dv/journey.json";
import bbCatalogue from "@/data/bb/catalogue.json";
import bbCopy from "@/data/bb/screen-copy.json";
import bbAssumed from "@/data/bb/assumed.json";
import bbImages from "@/data/bb/images.json";
import bbConfig from "@/data/bb/journey.json";
import type { Catalogue } from "./types";

export type JourneyId = "dv" | "bb";
export const JOURNEY_IDS: JourneyId[] = ["dv", "bb"];

type Copy = typeof dvCopy;
type Assumed = typeof dvAssumed;
type Config = typeof dvConfig;

interface JourneyData {
  config: Config;
  catalogue: Catalogue;
  copy: Copy;
  assumed: Assumed;
  images: Record<string, string>;
}

const JOURNEYS: Record<JourneyId, JourneyData> = {
  dv: { config: dvConfig, catalogue: dvCatalogue as unknown as Catalogue, copy: dvCopy, assumed: dvAssumed, images: dvImages },
  bb: {
    config: bbConfig as unknown as Config,
    catalogue: bbCatalogue as unknown as Catalogue,
    copy: bbCopy as unknown as Copy,
    assumed: bbAssumed as unknown as Assumed,
    images: bbImages,
  },
};

/**
 * Replace a journey's bundled data with what the backend API returns (GET /journeys/{j}/catalogue and
 * /reference). Called by <JourneyProvider> before the screens render; the bundled JSON is only a typed fallback.
 */
export function setJourneyData(id: JourneyId, api: { catalogue: Catalogue; reference: Record<string, unknown> & { config: Partial<Config>; offers: Copy["offer"][] } }) {
  const j = JOURNEYS[id];
  const { config: cfg, offers, ...reference } = api.reference;
  j.catalogue = api.catalogue;
  j.assumed = { ...j.assumed, ...(reference as Partial<Assumed>) };
  j.config = { ...j.config, ...cfg };
  if (offers?.[0]) j.copy = { ...j.copy, offer: offers[0] };
}

let active: JourneyId = "dv";
export const isJourneyId = (x: string): x is JourneyId => (JOURNEY_IDS as string[]).includes(x);
export const setActiveJourney = (id: JourneyId) => { active = id; };

/**
 * The URL is the source of truth in the browser (/order/dv/... or /order/bb/...). This stays correct even
 * if the dev bundler instantiates this module more than once (seen with Turbopack: a second instance
 * defaulted to "dv"). Falls back to the value set by <JourneyProvider> (e.g. mid-navigation from /order).
 */
export const activeJourney = (): JourneyId => {
  if (typeof window !== "undefined") {
    const m = window.location.pathname.match(/^\/order\/(dv|bb)(\/|$)/);
    if (m) return m[1] as JourneyId;
  }
  return active;
};
export const journeyData = (id: JourneyId = activeJourney()) => JOURNEYS[id];

/** Journey-prefixed app path: jp("/add-ons") -> "/bb/add-ons" (basePath /order is added by Next). */
export const jp = (path: string) => `/${activeJourney()}${path}`;

const live = <T extends object>(pick: (j: JourneyData) => T): T => {
  const cur = () => pick(JOURNEYS[activeJourney()]);
  return new Proxy({} as T, {
    get: (_t, k) => (cur() as Record<string | symbol, unknown>)[k],
    has: (_t, k) => k in cur(),
    ownKeys: () => Reflect.ownKeys(cur()),
    getOwnPropertyDescriptor: (_t, k) => Object.getOwnPropertyDescriptor(cur(), k),
  });
};

export const copy = live((j) => j.copy);
export const assumed = live((j) => j.assumed);
export const catalogue = live((j) => j.catalogue);
export const images = live((j) => j.images);
export const config = live((j) => j.config);
