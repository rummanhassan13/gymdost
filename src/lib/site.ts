/**
 * The address of the website, no slash at the end. The public pages are made at build time, so APP_URL has to be set when the
 * site is built if it is anything else than nafaro.tech. Server side only: the browser never sees APP_URL.
 */
export const SITE_URL = (process.env.APP_URL || "https://nafaro.tech").replace(/\/+$/, "");
export const absolute = (path: string) => (path === "/" ? SITE_URL : SITE_URL + path);
