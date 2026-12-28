import type { Lang } from "@/lib/types";
import { REJECT_REASONS } from "@/lib/inbox";

export interface Copy {
  hello: (n: string) => string; due: string; nothing: string; late: (d: string) => string; today: string; soon: (d: string) => string; paid: (d: string) => string;
  how: string; how1: (a: string) => string; raast: string; title: string; copy: string; copied: string; noRaast: string; how2: string;
  choose: string; sending: string; got: string; again: string; closed: string; sent: string; help: string;
  status: Record<"received" | "confirmed" | "rejected" | "cancelled", string>; statusBody: Record<"received" | "confirmed" | "rejected" | "cancelled", string>;
  reasons: Record<(typeof REJECT_REASONS)[number], string>; errors: Record<string, string>;
}
export const COPY: Record<Lang, Copy> = {
  en: {
    hello: (n) => `Assalam o Alaikum ${n}`, due: "Fee due", nothing: "Nothing to pay right now", late: (d) => `Was due on ${d}`, today: "Due today", soon: (d) => `Due on ${d}`, paid: (d) => `Next due on ${d}`,
    how: "How to pay", how1: (a) => `Send ${a} to this Raast ID from any bank or wallet app.`, raast: "Raast ID", title: "Account title", copy: "Copy", copied: "Copied", noRaast: "Ask the gym's desk which account to pay into.",
    how2: "Then upload the screenshot of the receipt here.", choose: "Upload the receipt screenshot", sending: "Sending…", got: "We have your screenshot. The gym will check it and confirm.", again: "You already sent this one. The gym is checking it.",
    closed: "The gym can't take screenshots here right now. Please show your receipt at the desk.", sent: "What you sent", help: "Something wrong? Talk to the gym's desk.",
    status: { received: "Received", confirmed: "Confirmed", rejected: "Not accepted", cancelled: "Cancelled" },
    statusBody: { received: "The gym is checking it.", confirmed: "Your payment is recorded. Thank you!", rejected: "", cancelled: "The gym took this payment back out. Please ask at the desk." },
    reasons: Object.fromEntries(REJECT_REASONS.map((r) => [r, `${r}.`])) as Copy["reasons"],
    errors: {
      heic: "This photo type can't be opened here. Take a screenshot of it and upload that.", bad_image: "Please upload a picture: JPG, PNG or WebP.", too_big: "That picture is too large. Take a screenshot of it and upload that.", empty_file: "That file is empty. Choose the screenshot again.",
      too_many_waiting: "The gym is still checking the pictures you sent. Please wait for them.", rate_limited: "Too many tries. Please wait a while and try again.", offline: "No internet. Check your connection and try again.", bad_link: "This link doesn't work any more. Ask the gym for a new one.", other: "It didn't go through. Please try again.",
    },
  },
  roman: {
    hello: (n) => `Assalam o Alaikum ${n}`, due: "Baqi fees", nothing: "Abhi kuch ada nahi karna", late: (d) => `${d} ko due thi`, today: "Aaj due hai", soon: (d) => `${d} ko due hai`, paid: (d) => `Agli fees ${d} ko`,
    how: "Payment ka tareeqa", how1: (a) => `Kisi bhi bank ya wallet app se ${a} is Raast ID par bhejein.`, raast: "Raast ID", title: "Account title", copy: "Copy", copied: "Copy ho gaya", noRaast: "Gym ke desk se poochein ke kis account mein bhejna hai.",
    how2: "Phir receipt ka screenshot yahan upload karein.", choose: "Receipt ka screenshot upload karein", sending: "Bhej rahe hain…", got: "Aap ka screenshot mil gaya. Gym check kar ke confirm karega.", again: "Yeh aap pehle bhej chuke hain. Gym check kar raha hai.",
    closed: "Gym abhi yahan screenshot nahi le sakta. Receipt desk par dikha dein.", sent: "Aap ne jo bheja", help: "Koi masla hai? Gym ke desk se baat karein.",
    status: { received: "Mil gaya", confirmed: "Confirm ho gaya", rejected: "Qubool nahi hua", cancelled: "Cancel ho gaya" },
    statusBody: { received: "Gym check kar raha hai.", confirmed: "Aap ki payment darj ho gayi. Shukriya!", rejected: "", cancelled: "Gym ne yeh payment wapas nikal di hai. Desk par poochein." },
    reasons: {
      "This screenshot was already used": "Yeh screenshot pehle istemal ho chuka hai.", "The amount doesn't match": "Raqam theek nahi hai.", "This wasn't paid to the gym": "Yeh payment gym ko nahi hui.", "The picture can't be read": "Tasveer saaf nahi hai.", "The money hasn't arrived": "Paise abhi gym ko nahi mile.",
    },
    errors: {
      heic: "Yeh photo yahan nahi khulti. Is ka screenshot le kar woh upload karein.", bad_image: "Tasveer upload karein: JPG, PNG ya WebP.", too_big: "Tasveer bohat bari hai. Is ka screenshot le kar woh upload karein.", empty_file: "File khali hai. Screenshot dobara chunein.",
      too_many_waiting: "Gym abhi aap ki pehli tasveerein check kar raha hai. Thora intezar karein.", rate_limited: "Bohat zyada koshishein. Thori der baad dobara karein.", offline: "Internet nahi hai. Connection check kar ke dobara koshish karein.", bad_link: "Yeh link ab kaam nahi karta. Gym se naya link lein.", other: "Nahi bheja ja saka. Dobara koshish karein.",
    },
  },
  ur: {
    hello: (n) => `السلام علیکم ${n}`, due: "واجب فیس", nothing: "ابھی کچھ ادا نہیں کرنا", late: (d) => `${d} کو واجب تھی`, today: "آج واجب ہے", soon: (d) => `${d} کو واجب ہے`, paid: (d) => `اگلی فیس ${d} کو`,
    how: "ادائیگی کا طریقہ", how1: (a) => `کسی بھی بینک یا والٹ ایپ سے ${a} اس راست آئی ڈی پر بھیجیں۔`, raast: "راست آئی ڈی", title: "اکاؤنٹ کا نام", copy: "کاپی کریں", copied: "کاپی ہو گیا", noRaast: "جم کے ڈیسک سے پوچھیں کہ کس اکاؤنٹ میں بھیجنا ہے۔",
    how2: "پھر رسید کا اسکرین شاٹ یہاں اپ لوڈ کریں۔", choose: "رسید کا اسکرین شاٹ اپ لوڈ کریں", sending: "بھیجا جا رہا ہے…", got: "آپ کا اسکرین شاٹ مل گیا۔ جم دیکھ کر تصدیق کرے گا۔", again: "یہ آپ پہلے بھیج چکے ہیں۔ جم اسے دیکھ رہا ہے۔",
    closed: "جم ابھی یہاں اسکرین شاٹ نہیں لے سکتا۔ براہِ کرم رسید ڈیسک پر دکھائیں۔", sent: "آپ نے جو بھیجا", help: "کوئی مسئلہ ہے؟ جم کے ڈیسک سے بات کریں۔",
    status: { received: "مل گیا", confirmed: "تصدیق ہو گئی", rejected: "قبول نہیں ہوا", cancelled: "منسوخ ہو گیا" },
    statusBody: { received: "جم اسے دیکھ رہا ہے۔", confirmed: "آپ کی ادائیگی درج ہو گئی۔ شکریہ!", rejected: "", cancelled: "جم نے یہ ادائیگی واپس نکال دی ہے۔ ڈیسک پر پوچھیں۔" },
    reasons: {
      "This screenshot was already used": "یہ اسکرین شاٹ پہلے استعمال ہو چکا ہے۔", "The amount doesn't match": "رقم درست نہیں ہے۔", "This wasn't paid to the gym": "یہ ادائیگی جم کو نہیں ہوئی۔", "The picture can't be read": "تصویر صاف نہیں ہے۔", "The money hasn't arrived": "رقم ابھی جم کو نہیں ملی۔",
    },
    errors: {
      heic: "یہ تصویر یہاں نہیں کھلتی۔ اس کا اسکرین شاٹ لے کر وہ اپ لوڈ کریں۔", bad_image: "تصویر اپ لوڈ کریں: JPG، PNG یا WebP۔", too_big: "تصویر بہت بڑی ہے۔ اس کا اسکرین شاٹ لے کر وہ اپ لوڈ کریں۔", empty_file: "فائل خالی ہے۔ اسکرین شاٹ دوبارہ منتخب کریں۔",
      too_many_waiting: "جم ابھی آپ کی پہلی تصویریں دیکھ رہا ہے۔ تھوڑا انتظار کریں۔", rate_limited: "بہت زیادہ کوششیں۔ تھوڑی دیر بعد دوبارہ کریں۔", offline: "انٹرنیٹ نہیں ہے۔ کنکشن دیکھ کر دوبارہ کوشش کریں۔", bad_link: "یہ لنک اب کام نہیں کرتا۔ جم سے نیا لنک لیں۔", other: "نہیں بھیجا جا سکا۔ دوبارہ کوشش کریں۔",
    },
  },
};
