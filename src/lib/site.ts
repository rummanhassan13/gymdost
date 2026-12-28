/**
 * The address of the website, no slash at the end. The public pages are made at build time, so APP_URL has to be set when the
 * site is built if it is anything else than nafaro.app. Server side only: the browser never sees APP_URL.
 */
export const SITE_URL = (process.env.APP_URL || "https://nafaro.app").replace(/\/+$/, "");
export const absolute = (path: string) => (path === "/" ? SITE_URL : SITE_URL + path);
/** The address the public launch happens on. Any other address is a trial: search engines are asked to stay out (next.config.ts). */
export const LAUNCH_HOSTS = ["nafaro.app", "www.nafaro.app"];
export const isLaunchAddress = (url: string) => { try { return LAUNCH_HOSTS.includes(new URL(url).hostname); } catch { return false; } };
