/**
 * Who runs Nafaro, as shown on the website, invoices, the privacy policy and the terms.
 * A detail that is left empty ("") isn't mentioned anywhere. Never put a guess or a note here: these words go straight to the public.
 */
export const COMPANY = {
  brand: "Rumman Hassan",
  /** Follows the name in "… by Rumman Hassan, …" */
  role: "AI-enabled product developer",
  site: "https://rummanhassan.dev",
  /** Who invoices and policies name. A company's registered name goes here once there is one. */
  legalName: "Rumman Hassan",
  address: "",
  taxNumber: "",
  email: "info@nafaro.app",
  phone: "",
  /** Where the app, the database and the files are kept. */
  hosting: "Hostinger for the app, Supabase for the database, which is in Mumbai, India, and Cloudflare for files such as receipt pictures",
  /** Turn this on only once the nightly backup job is running and a restore has been tried. Until then the website doesn't mention backups. */
  backupsOn: false as boolean,
  policyDate: "30 December 2026",
} as const satisfies Record<string, string | boolean>;

/** The parts that are filled in, for a line such as "Name, address". */
export const said = (...parts: string[]) => parts.filter(Boolean).join(", ");
/** The last line of the privacy policy and the terms. */
export const CONTACT = `Contact: ${said(COMPANY.legalName, COMPANY.address)}. Email ${said(COMPANY.email, COMPANY.phone && `phone ${COMPANY.phone}`)}.`;
