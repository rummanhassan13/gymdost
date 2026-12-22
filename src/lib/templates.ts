import type { Lang, TemplateKey } from "./types";

export const LANG_LABEL: Record<Lang, string> = { en: "English", roman: "Roman Urdu", ur: "اردو" };
export const TEMPLATE_LABEL: Record<TemplateKey, string> = {
  before: "Fee due soon",
  today: "Fee due today",
  overdue: "Fee overdue",
  confirmed: "Payment received",
  partial: "Part payment received",
};
/** Words a gym can use in a message, and what they become. */
export const TEMPLATE_VARS: Record<TemplateKey, string[]> = {
  before: ["name", "gym", "date", "amount", "raast", "title", "link"],
  today: ["name", "gym", "date", "amount", "raast", "title", "link"],
  overdue: ["name", "gym", "date", "amount", "raast", "title", "grace", "link"],
  confirmed: ["name", "gym", "amount", "until", "receipt"],
  partial: ["name", "gym", "amount", "short", "receipt"],
};

/* Worded as plain fee notices: Meta charges about three times more for messages that read like marketing. */
export const TEMPLATES: Record<TemplateKey, Record<Lang, string>> = {
  before: {
    en: "Assalam o Alaikum {name}, your {gym} fee of PKR {amount} is due on {date}. Raast ID: {raast} ({title}). After paying, upload the receipt screenshot here: {link}",
    roman: "Assalam o Alaikum {name}! {gym} ki fees PKR {amount} {date} ko due hai. Raast ID: {raast} ({title}). Payment ke baad receipt ka screenshot yahan upload kar dein: {link}",
    ur: "السلام علیکم {name}! {gym} کی فیس {amount} روپے {date} کو واجب ہے۔ راست آئی ڈی: {raast} ({title})۔ ادائیگی کے بعد رسید کا اسکرین شاٹ یہاں اپ لوڈ کریں: {link}",
  },
  today: {
    en: "Hi {name}, your {gym} fee of PKR {amount} is due today. Raast ID: {raast} ({title}). After paying, upload the receipt screenshot here: {link}",
    roman: "{name}, aaj aap ki {gym} ki fees PKR {amount} due hai. Raast ID: {raast} ({title}). Payment ke baad screenshot yahan upload kar dein: {link}",
    ur: "{name}، آج آپ کی {gym} کی فیس {amount} روپے واجب ہے۔ راست آئی ڈی: {raast} ({title})۔ ادائیگی کے بعد اسکرین شاٹ یہاں اپ لوڈ کریں: {link}",
  },
  overdue: {
    en: "Hi {name}, your {gym} fee of PKR {amount} was due on {date}. Door access pauses {grace} days after the due date. Raast ID: {raast} ({title}). Upload the receipt screenshot here: {link}",
    roman: "{name}, {gym} ki fees PKR {amount} {date} ko due thi. Due date ke {grace} din baad door access band ho jata hai. Raast ID: {raast} ({title}). Screenshot yahan upload kar dein: {link}",
    ur: "{name}، {gym} کی فیس {amount} روپے {date} کو واجب تھی۔ مقررہ تاریخ کے {grace} دن بعد دروازے کی رسائی بند ہو جاتی ہے۔ راست آئی ڈی: {raast} ({title})۔ اسکرین شاٹ یہاں اپ لوڈ کریں: {link}",
  },
  confirmed: {
    en: "Payment received, {name}. PKR {amount}, receipt {receipt}. Your {gym} membership is paid until {until}. Thank you!",
    roman: "Shukriya {name}! PKR {amount} mil gaye, receipt {receipt}. {gym} membership {until} tak paid hai.",
    ur: "شکریہ {name}! {amount} روپے موصول ہو گئے، رسید {receipt}۔ {gym} ممبرشپ {until} تک ادا شدہ ہے۔",
  },
  partial: {
    en: "Received PKR {amount}, {name}, receipt {receipt}. PKR {short} is still needed to complete this fee at {gym}.",
    roman: "{name}, PKR {amount} mil gaye, receipt {receipt}. {gym} ki fees puri karne ke liye PKR {short} baqi hain.",
    ur: "{name}، {amount} روپے موصول ہو گئے، رسید {receipt}۔ {gym} کی فیس مکمل کرنے کے لیے {short} روپے باقی ہیں۔",
  },
};

export function fill(t: string, vars: Record<string, string | number>) {
  return t.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`)).replace(/ \(\)/g, "");
}
