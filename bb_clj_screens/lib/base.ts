// Matches basePath in next.config.ts. Files in /public need it prefixed when used in <img>/next/image src.
export const BASE_PATH = "/order";
export const withBase = (p: string) => `${BASE_PATH}${p}`;
