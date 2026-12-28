import type { Metadata } from "next";

/**
 * What makes a page part of the phone app: the dashboard, the sign-in pages and /get-app. Never the website or the pages
 * members open (/p, /c): they must not be offered the staff's app. docs/PHONE-APP.md says why each piece is here.
 */
export const MANIFEST = "/nafaro.webmanifest";
export const IRON = "#18252b";

/** Screens of iPhones since the X and the SE, upright: width and height in points, and pixels to a point. The iPhone Duo is left out until its sizes are confirmed. */
const IPHONES = [[375, 667, 2], [375, 812, 3], [390, 844, 3], [393, 852, 3], [402, 874, 3], [414, 896, 2], [414, 896, 3], [420, 912, 3], [428, 926, 3], [430, 932, 3], [440, 956, 3]];
const IPADS = [[744, 1133, 2], [810, 1080, 2], [820, 1180, 2], [834, 1194, 2], [834, 1210, 2], [1024, 1366, 2], [1032, 1376, 2]];
const media = ([w, h, r]: number[], way: string) => `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: ${way})`;

/** The plain charcoal picture an iPhone shows while the app starts. Without one that fits exactly, it shows white. */
export const SPLASH = [
  ...IPHONES.map((s) => ({ file: `${s[0] * s[2]}x${s[1] * s[2]}.png`, media: media(s, "portrait") })),
  ...IPADS.flatMap((s) => [{ file: `${s[0] * 2}x${s[1] * 2}.png`, media: media(s, "portrait") }, { file: `${s[1] * 2}x${s[0] * 2}.png`, media: media(s, "landscape") }]),
];

export const PHONE_APP: Metadata = {
  manifest: MANIFEST,
  // black-translucent: the app draws under the phone's clock. It is read once, when the app is added.
  appleWebApp: { capable: true, title: "Nafaro", statusBarStyle: "black-translucent", startupImage: SPLASH.map((s) => ({ url: `/splash/${s.file}`, media: s.media })) },
  // Next writes only the newer name of this tag; iPhones want the old one before they use the startup pictures.
  other: { "apple-mobile-web-app-capable": "yes" },
};
