/**
 * Who runs Nafaro, as shown on the website, invoices, the privacy policy and the terms.
 * Everything in [square brackets] is a gap the owner of the business has to fill in before selling.
 * The company name is the one the demo used and also has to be confirmed.
 */
export const COMPANY = {
  brand: "Nexify Ventures",
  legalName: "Nexify Ventures (Private) Limited",
  address: "[registered address]",
  taxNumber: "[company registration and tax numbers]",
  email: "info@nafaro.app",
  phone: "[contact phone and WhatsApp]",
  privacyContact: "[name or role responsible for privacy]",
  courts: "Lahore",
  /** Where the app, the database and the files are kept. The two places in brackets follow what is chosen in Hostinger and Supabase: check them there. */
  hosting: "Hostinger for the app [country of the server], Supabase for the database [Mumbai, India, if that region was picked] and Cloudflare for receipt pictures and photos",
  /** Turn this on only once the nightly backup job is running and a restore has been tried. Until then the website doesn't mention backups. */
  backupsOn: false as boolean,
  policyDate: "[date these take effect]",
} as const;
