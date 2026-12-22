import type { Lang, TemplateKey } from "./types";

export const LANG_LABEL: Record<Lang, string> = {
  en: "English",
  roman: "Roman Urdu",
  ur: "اردو",
};

export const TEMPLATE_LABEL: Record<TemplateKey, string> = {
  before: "Renewal coming up",
  today: "Renewal due today",
  overdue: "Fee overdue",
  confirmed: "Payment received",
};

/** Meta category: reminders are utility templates (paid); the confirmation is sent inside the 24-hour reply window (free). */
export const TEMPLATE_BILLING: Record<TemplateKey, "paid" | "free"> = {
  before: "paid",
  today: "paid",
  overdue: "paid",
  confirmed: "free",
};

export const TEMPLATES: Record<TemplateKey, Record<Lang, string>> = {
  before: {
    en: "Assalam o Alaikum {name}, your {gym} membership renews on {date}. Fee: PKR {amount}. Pay to Raast ID {raast} and reply here with the receipt screenshot. Thank you!",
    roman:
      "Assalam o Alaikum {name}! {gym} ki membership {date} ko renew hogi. Fees: PKR {amount}. Raast ID {raast} par payment karein aur receipt ka screenshot isi chat mein bhej dein. Shukriya!",
    ur: "السلام علیکم {name}! {gym} کی ممبرشپ {date} کو ری نیو ہوگی۔ فیس: {amount} روپے۔ راست آئی ڈی {raast} پر ادائیگی کریں اور رسید کا اسکرین شاٹ اسی چیٹ میں بھیج دیں۔ شکریہ!",
  },
  today: {
    en: "Hi {name}, your {gym} membership is due today. Fee: PKR {amount} to Raast ID {raast}. Send the receipt screenshot here and your access stays active.",
    roman:
      "{name}, aaj aap ki {gym} membership ki fees due hai. PKR {amount} Raast ID {raast} par bhej kar screenshot yahan share kar dein, access chalta rahega.",
    ur: "{name}، آج آپ کی {gym} ممبرشپ کی فیس واجب ہے۔ {amount} روپے راست آئی ڈی {raast} پر بھیج کر اسکرین شاٹ یہاں بھیج دیں، رسائی جاری رہے گی۔",
  },
  overdue: {
    en: "Hi {name}, your {gym} fee of PKR {amount} was due on {date}. Gym access pauses after {grace} days. Pay to Raast ID {raast} and send the screenshot here to keep training.",
    roman:
      "{name}, {gym} ki PKR {amount} fees {date} ko due thi. {grace} din baad gym access band ho jaye ga. Raast ID {raast} par payment kar ke screenshot bhej dein.",
    ur: "{name}، {gym} کی {amount} روپے فیس {date} کو واجب تھی۔ {grace} دن بعد جم تک رسائی بند ہو جائے گی۔ راست آئی ڈی {raast} پر ادائیگی کر کے اسکرین شاٹ بھیج دیں۔",
  },
  confirmed: {
    en: "Payment received, {name}. PKR {amount} confirmed. Your {gym} membership now runs until {until}. See you on the floor!",
    roman: "Shukriya {name}! PKR {amount} mil gaye. {gym} membership ab {until} tak active hai. Milte hain gym mein!",
    ur: "شکریہ {name}! {amount} روپے موصول ہو گئے۔ {gym} ممبرشپ اب {until} تک فعال ہے۔ جم میں ملتے ہیں!",
  },
};

export function fill(t: string, vars: Record<string, string | number>) {
  return t.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
}

/** Meta utility rate for Pakistan from Oct 2026: $0.015; at ~PKR 280/USD ≈ PKR 4.2 per paid template. */
export const PAID_TEMPLATE_PKR = 4.2;
