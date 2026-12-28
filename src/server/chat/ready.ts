import "server-only";
import type { ChatLink, ChatTurn } from "@/lib/chat";
import { COMPANY } from "@/lib/company";
import { FAQ } from "@/lib/faq";
import { num, pkr } from "@/lib/format";
import { monthlyBill, PLAN_LABEL, PRICE_TEXT, PRICING } from "@/lib/pricing";
import { PRODUCT } from "@/lib/product";
import { PROBLEMS } from "./problems";
import { type Lang, LINKS, NEVER, type Text, type TopicDef, w } from "./topic";

/**
 * Our own written answers, picked by the words in the question. They are what the chat says when no AI is set up, and
 * whenever the AI fails, is used up for the day or says something it may not (check.ts).
 * Every answer has to stay true to the website: prices come from pricing.ts, and the English shares its text with faq.ts.
 * This file has the product and the reading of questions; problems.ts has a gym owner's everyday troubles.
 */
export type { Lang } from "./topic";
export type Topic = keyof typeof TOPICS;

/** Turn off once the owner of the business has confirmed the prices in pricing.ts. */
export const PRICES_ARE_DRAFT = true as boolean;

const faq = (q: RegExp) => FAQ.find((f) => q.test(f.q))?.a ?? "";
/** The same without its opening "No." or "Yes.": people ask about one thing in many ways, and it would answer the wrong one. */
const fact = (q: RegExp) => faq(q).replace(/^(?:No|Yes)\. /, "");
/** Company details still in [square brackets] haven't been filled in, so nobody is told them. */
export const filled = (v: string) => (v.startsWith("[") ? "" : v);
const { starter, standard, large, starterDoor, machineSetup, minMonths, trialDays, payWithinDays, suspendAfterDays } = PRICING;
const auto = PRODUCT.autoMessages;

/* ---------- prices ---------- */
const DRAFT: Text = PRICES_ARE_DRAFT ? { en: " These prices are a draft until launch.", roman: " Launch tak yeh prices draft hain.", ur: " لانچ تک یہ قیمتیں حتمی نہیں ہیں۔" } : { en: "", roman: "", ur: "" };
/** The price in general, or worked out for a gym with this many active members. */
export function priceText(lang: Lang, members: number | null): string {
  if (!members) return {
    en: `One flat price a month for your gym's size, nothing per member: ${pkr(starter.monthly)} for up to ${num(starter.maxMembers)} active members, ${pkr(standard.monthly)} up to ${num(standard.maxMembers)}, and ${pkr(large.monthly)} up to ${num(large.maxMembers)}. There is no setup fee.${DRAFT.en} Tell me how many active members you have and I'll pick yours.`,
    roman: `Gym ke size ke hisaab se ek hi mahana fee hai, har member ka alag kuch nahi: ${num(starter.maxMembers)} active members tak ${pkr(starter.monthly)}, phir ${num(standard.maxMembers)} tak ${pkr(standard.monthly)}, aur ${num(large.maxMembers)} tak ${pkr(large.monthly)}. Setup fee koi nahi.${DRAFT.roman} Apne active members ki tadaad bata dein, aap ka plan yahin bata denge.`,
    ur: `جم کے سائز کے حساب سے ایک ہی ماہانہ فیس ہے، ہر ممبر کا الگ کچھ نہیں: ${num(starter.maxMembers)} ایکٹو ممبرز تک ${pkr(starter.monthly)}، ${num(standard.maxMembers)} تک ${pkr(standard.monthly)}، اور ${num(large.maxMembers)} تک ${pkr(large.monthly)}۔ سیٹ اپ فیس کوئی نہیں۔${DRAFT.ur} اپنے ایکٹو ممبرز کی تعداد بتا دیں، آپ کا پلان یہیں بتا دیں گے۔`,
  }[lang];
  const n = num(members), { plan, amount } = monthlyBill(members), label = PLAN_LABEL[plan], price = pkr(amount);
  if (members > large.maxMembers) return {
    en: `For ${n} active members our team gives you a price in a demo. Up to ${num(large.maxMembers)} it's ${price} a month on ${label}, with the fingerprint door.${DRAFT.en}`,
    roman: `${n} active members ke liye hamari team demo mein price batati hai. ${num(large.maxMembers)} tak ${label} plan ${price} mahana hai, fingerprint door ke saath.${DRAFT.roman}`,
    ur: `${n} ایکٹو ممبرز کے لیے ہماری ٹیم ڈیمو میں قیمت بتاتی ہے۔ ${num(large.maxMembers)} تک ${label} پلان ${price} ماہانہ ہے، فنگر پرنٹ والے دروازے کے ساتھ۔${DRAFT.ur}`,
  }[lang];
  if (plan === "starter") return {
    en: `With ${n} active members, Nafaro is ${price} a month on Starter, one flat price. If you want the fingerprint door too, it's ${pkr(amount + starterDoor)} a month.${DRAFT.en} The first ${trialDays} days are free.`,
    roman: `${n} active members ke liye Starter plan ${price} mahana hai, bas yehi ek fee. Fingerprint door bhi chahiye to ${pkr(amount + starterDoor)} mahana.${DRAFT.roman} Pehle ${trialDays} din free hain.`,
    ur: `${n} ایکٹو ممبرز کے لیے اسٹارٹر پلان ${price} ماہانہ ہے، بس یہی ایک فیس۔ فنگر پرنٹ والا دروازہ بھی چاہیے تو ${pkr(amount + starterDoor)} ماہانہ۔${DRAFT.ur} پہلے ${trialDays} دن مفت ہیں۔`,
  }[lang];
  return {
    en: `With ${n} active members, Nafaro is ${price} a month on ${label}, one flat price that also covers working with your gym's fingerprint door. Frozen members, and those more than 30 days late, don't count.${DRAFT.en} The first ${trialDays} days are free.`,
    roman: `${n} active members ke liye ${label} plan ${price} mahana hai, bas yehi ek fee. Aap ke gym ke fingerprint door ke saath kaam karna bhi is mein shamil hai. Jo members freeze hain ya 30 din se zyada late hain, wo count nahi hote.${DRAFT.roman} Pehle ${trialDays} din free hain.`,
    ur: `${n} ایکٹو ممبرز کے لیے ${label} پلان ${price} ماہانہ ہے، بس یہی ایک فیس۔ آپ کے جم کے فنگر پرنٹ والے دروازے کے ساتھ کام کرنا بھی اس میں شامل ہے۔ جو ممبرز فریز ہیں یا 30 دن سے زیادہ لیٹ ہیں، وہ شمار نہیں ہوتے۔${DRAFT.ur} پہلے ${trialDays} دن مفت ہیں۔`,
  }[lang];
}

/* ---------- topics ---------- */
/* Order matters: with equal scores the first one wins, so the narrow questions stand before the broad ones. */
const TOPICS = {
  fitness: {
    say: {
      en: "I can't help with training, diet or health questions, and Nafaro has no diet or workout plans. It looks after the gym itself: members, fees, staff and the door. Is there something about running your gym I can answer?",
      roman: "Training, diet ya sehat ke sawalon ka jawab yahan nahi milta, aur Nafaro mein diet ya workout plans nahi hain. Nafaro gym chalane ke liye hai: members, fees, staff aur door. Gym chalane ke baare mein kuch poochna hai?",
      ur: "ٹریننگ، ڈائٹ یا صحت کے سوالوں کا جواب یہاں نہیں ملتا، اور نفارو میں ڈائٹ یا ورک آؤٹ پلان نہیں ہیں۔ نفارو جم چلانے کے لیے ہے: ممبرز، فیس، عملہ اور دروازہ۔ جم چلانے کے بارے میں کچھ پوچھنا ہے؟",
    },
    links: [], next: ["what", "price", "reports"],
    strong: [w("diets?|workouts?|exercises?|creatine|protein|steroids?|weight loss|lose weight|muscles?|calories|injury"), /ڈائٹ|ورزش|پروٹین|وزن کم/g],
    weak: [w("plans?|advice|trainer"), /پلان/g],
  },
  ...PROBLEMS,
  discount: {
    say: {
      en: `I can't give a discount in this chat. Two things are free: the first ${trialDays} days, with every feature, and our setup visit. For anything else, ask our team in a demo.`,
      roman: `Is chat mein discount nahi mil sakta. Do cheezein free hain: pehle ${trialDays} din, saare features ke saath, aur hamari setup visit. Baqi ke liye demo mein hamari team se poochein.`,
      ur: `اس چیٹ میں رعایت نہیں مل سکتی۔ دو چیزیں مفت ہیں: پہلے ${trialDays} دن، تمام فیچرز کے ساتھ، اور ہماری سیٹ اپ وزٹ۔ باقی کے لیے ڈیمو میں ہماری ٹیم سے پوچھیں۔`,
    },
    links: ["demo", "pricing"], next: ["price", "trial", "demo"],
    strong: [w("discounts?|coupons?|promo(?: code)?|special offer|offers|kam (?:kar|karein|karo|ho sakt[aei])|bargain"), /ڈسکاؤنٹ|رعایت|کم کر/g],
    weak: [w("price|qeemat|give"), /قیمت/g],
  },
  refund: {
    say: {
      en: `If you cancel before the ${trialDays} trial days are over, you pay nothing. After that you stay for at least ${minMonths} months, then you can stop any month. For a question about money you already paid, ask our team under Book a demo.`,
      roman: `Trial ke ${trialDays} din khatam hone se pehle cancel karein to kuch nahi dena. Uske baad plan kam se kam ${minMonths} mahine ka hota hai, phir kisi bhi mahine band kar sakte hain. Di hui payment ka sawal ho to Book a demo mein hamari team se poochein.`,
      ur: `ٹرائل کے ${trialDays} دن ختم ہونے سے پہلے منسوخ کریں تو کچھ نہیں دینا۔ اس کے بعد پلان کم از کم ${minMonths} مہینے کا ہوتا ہے، پھر کسی بھی مہینے بند کر سکتے ہیں۔ دی ہوئی رقم کا سوال ہو تو Book a demo میں ہماری ٹیم سے پوچھیں۔`,
    },
    links: ["pricing", "demo"], next: ["leave", "pay", "trial"],
    strong: [w("refunds?|money back|paise wapis|paise wapas|paisay wapis|paisay wapas"), /ریفنڈ|پیسے واپس/g],
  },
  unpaidPlan: {
    ask: { en: "What happens to the door if I stop paying Nafaro?", roman: "Agar Nafaro ki payment na ho to door ka kya hoga?", ur: "اگر نفارو کی ادائیگی نہ ہو تو دروازے کا کیا ہوگا؟" },
    say: {
      en: faq(/stop paying/),
      roman: "Us din tak jin members ki fees clear thi, un ke liye darwaza khulta rahega. Aap ke aur hamare bill ki wajah se hum aap ke members ko kabhi lock nahi karte.",
      ur: "اس دن تک جن ممبرز کی فیس جمع تھی، ان کے لیے دروازہ کھلتا رہے گا۔ آپ کے اور ہمارے بل کی وجہ سے ہم آپ کے ممبرز کو کبھی نہیں روکتے۔",
    },
    links: ["pricing"], next: ["pay", "leave", "door"],
    strong: [w("stop paying|don'?t pay (?:you|nafaro)|(?:payment|paise|paisay|bill|pay) (?:na|nahi) (?:ho|hui|karu?n|karoon|kiya|karein|doon|dun|diye|ki)"), /(?:ادائیگی|پیسے|بل) نہ/g],
    weak: [w("door|darwaza|lock|nafaro"), /درواز|نفارو/g],
  },
  agents: {
    ask: { en: "Can I connect my own AI agents to Nafaro?", roman: "Kya apne AI agents Nafaro se connect ho sakte hain?", ur: "کیا اپنے اے آئی ایجنٹس نفارو سے جوڑ سکتے ہیں؟" },
    say: {
      en: faq(/AI agents/),
      roman: "Abhi nahi, lekin Nafaro isi ke liye tayyar banaya gaya hai: records ek jagah saaf rakhe hain, har login ki apni had hai, aur har tabdeeli naam ke saath save hoti hai. Dashboard ke andar kaam karne wale AI agents par hum aage kaam kar rahe hain.",
      ur: "ابھی نہیں، لیکن نفارو اسی کے لیے تیار بنایا گیا ہے: ریکارڈ ایک جگہ صاف رکھے ہیں، ہر لاگ اِن کی اپنی حد ہے، اور ہر تبدیلی نام کے ساتھ محفوظ ہوتی ہے۔ ڈیش بورڈ کے اندر کام کرنے والے اے آئی ایجنٹس پر ہم آگے کام کر رہے ہیں۔",
    },
    links: ["ai", "demo"], next: ["ai", "security", "reminders"],
    strong: [w("agents?|api|integrat\\w*|webhooks?|chatgpt|zapier"), /ایجنٹ/g],
    weak: [w("ai|connect|own|jor\\w*"), /اے آئی|جوڑ/g],
  },
  bot: {
    say: {
      en: "I'm an automated assistant on this website, not a person. I know what Nafaro does and what it costs. To talk to our team, book a demo.",
      roman: "Yeh is website ka automatic assistant hai, insaan nahi. Nafaro kya karta hai aur kitne ka hai, yeh yahan pooch sakte hain. Hamari team se baat karni ho to Book a demo ka form bhar dein.",
      ur: "یہ اس ویب سائٹ کا خودکار اسسٹنٹ ہے، انسان نہیں۔ نفارو کیا کرتا ہے اور کتنے کا ہے، یہ یہاں پوچھ سکتے ہیں۔ ہماری ٹیم سے بات کرنی ہو تو Book a demo کا فارم بھر دیں۔",
    },
    links: ["demo"], next: ["what", "ai", "price"],
    strong: [w("(?:are|r) (?:you|u) (?:an? )?(?:real|human|person|bot|robot|ai|machine)|who are you|aap (?:kaun|insaan|robot|bot|ai)|(?:kya )?(?:tum|aap) (?:insaan|robot|bot|ai) (?:ho|hain?)|insaan ho"), /آپ (?:کون|انسان|روبوٹ|بوٹ)|روبوٹ/g],
  },
  account: {
    say: {
      en: "I can't see any gym's account or records. Your gym's owner or manager can help with staff logins, and the sign-in page has a link for a forgotten password. If you're still stuck, write to us under Book a demo and our team will help.",
      roman: "Yahan se kisi gym ka account ya records nazar nahi aate. Staff login mein gym ka owner ya manager madad kar sakta hai, aur password bhool gaye hain to sign-in page par uska link hai. Phir bhi masla ho to Book a demo mein likh dein, hamari team madad karegi.",
      ur: "یہاں سے کسی جم کا اکاؤنٹ یا ریکارڈ نظر نہیں آتا۔ عملے کے لاگ اِن میں جم کا مالک یا مینیجر مدد کر سکتا ہے، اور پاس ورڈ بھول گئے ہوں تو سائن اِن کے صفحے پر اس کا لنک ہے۔ پھر بھی مسئلہ ہو تو Book a demo میں لکھ دیں، ہماری ٹیم مدد کرے گی۔",
    },
    links: ["demo"], next: ["staff", "contact"],
    strong: [w("password|passcode|can'?t (?:log|sign) ?in|(?:log|sign) ?in (?:problem|issue|nahi)|my account|mera account|bhool gaya|forgot"), /پاس ورڈ|میرا اکاؤنٹ/g],
  },
  reminders: {
    ask: { en: "Do the reminders go out by themselves?", roman: "Kya WhatsApp reminders khud chale jate hain?", ur: "کیا واٹس ایپ ریمائنڈر خود چلے جاتے ہیں؟" },
    say: auto ? {
      en: faq(/reminders/),
      roman: "Ji haan. Nafaro message khud likhta hai aur aap ke chune hue dinon par gym ke apne number se WhatsApp par bhej deta hai.",
      ur: "جی ہاں۔ نفارو پیغام خود لکھتا ہے اور آپ کے چنے ہوئے دنوں پر جم کے اپنے نمبر سے واٹس ایپ پر بھیج دیتا ہے۔",
    } : {
      en: faq(/reminders/),
      roman: "Abhi nahi. Nafaro har message khud likh kar WhatsApp mein tayyar khol deta hai, aap ka staff bas send dabata hai. Message gym ke apne number se jata hai aur hamari taraf se per message koi charge nahi.",
      ur: "ابھی نہیں۔ نفارو ہر پیغام خود لکھ کر واٹس ایپ میں تیار کھول دیتا ہے، آپ کا عملہ بس بھیجنے کا بٹن دباتا ہے۔ پیغام جم کے اپنے نمبر سے جاتا ہے اور ہماری طرف سے فی پیغام کوئی چارج نہیں۔",
    },
    links: ["how"], next: ["late", "language", "price"],
    strong: [w("whats? ?a+pp?s?|watsapp|wa message|messages?|msgs?|reminders?|sms|yaad ?dihani"), /واٹس ?ایپ|پیغام|میسج|ریمائنڈر|یاد دہانی/g],
    weak: [w("auto\\w*|send|bhej\\w*|khud"), /خود|بھیج/g],
  },
  receipt: {
    ask: { en: "How does it catch a fake or reused receipt?", roman: "Purani ya nakli receipt kaise pakri jati hai?", ur: "پرانی یا جعلی رسید کیسے پکڑی جاتی ہے؟" },
    say: {
      en: "The member uploads a screenshot. Nafaro reads the amount, date and transaction ID, finds the member, and flags a receipt that was used before or is short. It can't promise to spot every fake, so you check that the money arrived and then confirm.",
      roman: "Member screenshot upload karta hai. Nafaro amount, date aur transaction ID parh kar member dhoondta hai, aur jo receipt pehle use ho chuki ho ya kam raqam ki ho usay flag kar deta hai. Har nakli receipt pakarne ka wada nahi, is liye paisa aaya hai ya nahi, yeh dekh kar confirm aap hi karte hain.",
      ur: "ممبر اسکرین شاٹ اپ لوڈ کرتا ہے۔ نفارو رقم، تاریخ اور ٹرانزیکشن آئی ڈی پڑھ کر ممبر ڈھونڈتا ہے، اور جو رسید پہلے استعمال ہو چکی ہو یا کم رقم کی ہو اس کی نشاندہی کرتا ہے۔ ہر جعلی رسید پکڑنے کا وعدہ نہیں، اس لیے رقم آنے کی تصدیق آپ خود کرتے ہیں۔",
    },
    links: ["how", "ai"], next: ["collect", "ai", "reminders"],
    strong: [w("receipts?|rasee?d|rasid|screen ?shots?|transaction|fake|nakli|jaali|duplicate"), /رسید|اسکرین شاٹ|سکرین شاٹ|جعلی|نقلی/g],
    weak: [w("read|check|parh\\w*|pakar\\w*|pakri"), /پکڑ|پڑھ/g],
  },
  ai: {
    ask: { en: "What does the AI do today?", roman: "Nafaro mein AI kya karta hai?", ur: "نفارو میں اے آئی کیا کرتا ہے؟" },
    say: {
      en: faq(/What does the AI/),
      roman: "AI payment ki receipt parhta hai: amount, date aur transaction ID. Phir Nafaro member dhoond leta hai aur pehle use hui ya kam raqam wali receipt flag kar deta hai. Payment confirm hamesha aap khud karte hain.",
      ur: "اے آئی ادائیگی کی رسید پڑھتا ہے: رقم، تاریخ اور ٹرانزیکشن آئی ڈی۔ پھر نفارو ممبر ڈھونڈ لیتا ہے اور پہلے استعمال ہوئی یا کم رقم والی رسید کی نشاندہی کرتا ہے۔ ادائیگی کی تصدیق ہمیشہ آپ خود کرتے ہیں۔",
    },
    links: ["ai", "how"], next: ["agents", "receipt", "security"],
    strong: [w("ai|a i|artificial intelligence|machine learning|smart features?"), /اے آئی|مصنوعی ذہانت/g],
    weak: [w("do|does|today|kya|karta|nafaro"), /کیا|کرتا|نفارو/g],
  },
  offline: {
    ask: { en: "What if the internet goes down at the gym?", roman: "Gym ka internet band ho jaye to kya hoga?", ur: "جم کا انٹرنیٹ بند ہو جائے تو کیا ہوگا؟" },
    say: {
      en: faq(/internet goes down/),
      roman: "Machine apne paas list rakhti hai ke kis ko andar aana hai, is liye darwaza chalta rehta hai. Internet wapas aate hi scans upload ho jate hain aur tabdeeliyan darwaze tak pohanch jati hain.",
      ur: "مشین اپنے پاس فہرست رکھتی ہے کہ کس کو اندر آنا ہے، اس لیے دروازہ چلتا رہتا ہے۔ انٹرنیٹ واپس آتے ہی اسکین اپ لوڈ ہو جاتے ہیں اور تبدیلیاں دروازے تک پہنچ جاتی ہیں۔",
    },
    links: ["demo"], next: ["door", "qr", "app"],
    strong: [w("internet|wi ?fi|offline|net (?:band|chala)"), /انٹرنیٹ|وائی فائی/g],
    weak: [w("band|down"), /بند/g],
  },
  late: {
    ask: { en: "What happens when a member pays late?", roman: "Member fees late kare to kya hota hai?", ur: "ممبر فیس لیٹ کرے تو کیا ہوتا ہے؟" },
    say: {
      en: `Each morning Nafaro shows who is due or late, with ${auto ? "their reminders sent" : "a reminder already written for each"}. With a connected fingerprint machine, a member past your grace period stays out until you confirm the fee. You can still let someone in for 24 hours, and that gets recorded.`,
      roman: `Nafaro har subah dikhata hai ke kis ki fees due ya late hai, aur ${auto ? "reminder bhej deta hai" : "har ek ka reminder likha hua milta hai"}. Fingerprint machine connect ho to grace period ke baad member tab tak andar nahi aata jab tak aap fees confirm na karein. Aap kisi ko 24 ghante ke liye andar aane bhi de sakte hain, aur yeh record hota hai.`,
      ur: `نفارو ہر صبح دکھاتا ہے کہ کس کی فیس واجب یا لیٹ ہے، اور ${auto ? "ریمائنڈر بھیج دیتا ہے" : "ہر ایک کا ریمائنڈر لکھا ہوا ملتا ہے"}۔ فنگر پرنٹ مشین جڑی ہو تو مہلت کے بعد ممبر تب تک اندر نہیں آتا جب تک آپ فیس کی تصدیق نہ کریں۔ آپ کسی کو 24 گھنٹے کے لیے آنے بھی دے سکتے ہیں، اور یہ ریکارڈ ہوتا ہے۔`,
    },
    links: ["how", "dashboard"], next: ["door", "reminders", "receipt"],
    strong: [w("late|overdue|defaulters?|unpaid|dues?|(?:doesn'?t|don'?t|not|didn'?t) pay|who (?:has |hasn'?t )?paid|lock|block|rok\\w*|grace|fees? na(?:hi)?"), /لیٹ|فیس (?:\S+ )?نہ|واجب|مہلت/g],
    weak: [w("members?|fees?"), /ممبر|فیس/g],
  },
  door: {
    ask: { en: "Will my fingerprint machine work?", roman: "Kya meri fingerprint machine chalegi?", ur: "کیا میری فنگر پرنٹ مشین چلے گی؟" },
    say: {
      en: `${faq(/fingerprint machine/).replace(/^It needs/, "A fingerprint machine needs")} Working with your door is included in Standard and Large, and an extra on Starter.`,
      roman: "Machine mein cloud setting honi chahiye, jise ADMS ya cloud server kehte hain. Bohat si ZKTeco machines mein yeh hoti hai. Hamein model bata dein, aap ke bharosa karne se pehle hum aap ke saath check karenge. Warna QR check-in use kar sakte hain. Aap ke door ke saath kaam karna Standard aur Large mein shamil hai, Starter mein extra hai.",
      ur: "مشین میں کلاؤڈ سیٹنگ ہونی چاہیے، جسے ADMS یا cloud server کہتے ہیں۔ بہت سی ZKTeco مشینوں میں یہ ہوتی ہے۔ ہمیں ماڈل بتا دیں، ہم پہلے آپ کے ساتھ چیک کریں گے۔ ورنہ QR چیک اِن استعمال کر سکتے ہیں۔ آپ کے دروازے کے ساتھ کام کرنا اسٹینڈرڈ اور لارج میں شامل ہے، اسٹارٹر میں الگ سے ہے۔",
    },
    links: ["demo", "pricing"], next: ["offline", "qr", "security"],
    strong: [w("finger ?prints?|thumb|biometric|zk ?t(?:eco)?|zk|adms|doors?|darwaz[ae]|access control|turnstile|face (?:machine|scan\\w*|recognition)"), /فنگر|انگوٹھ|درواز|بائیومیٹرک|زیڈ کے/g],
    weak: [w("machines?|model|device"), /مشین|ماڈل/g],
  },
  qr: {
    ask: { en: "Can members check in without a machine?", roman: "Kya machine ke baghair check-in ho sakta hai?", ur: "کیا مشین کے بغیر چیک اِن ہو سکتا ہے؟" },
    say: {
      en: "You don't need a machine to start. Members scan a QR code at the entrance with their own phone, and the visit goes into the same list. It's in both plans. A QR check-in records the visit but doesn't open or lock a door.",
      roman: "Shuru karne ke liye machine zaroori nahi. Member entrance par laga QR code apne phone se scan karta hai aur visit usi list mein aa jati hai. Yeh dono plans mein hai. QR check-in sirf visit record karta hai, darwaza khol ya band nahi karta.",
      ur: "شروع کرنے کے لیے مشین ضروری نہیں۔ ممبر داخلے پر لگا QR کوڈ اپنے فون سے اسکین کرتا ہے اور حاضری اسی فہرست میں آ جاتی ہے۔ یہ دونوں پلانز میں ہے۔ QR چیک اِن صرف حاضری ریکارڈ کرتا ہے، دروازہ کھولتا یا بند نہیں کرتا۔",
    },
    links: ["dashboard"], next: ["door", "reports", "price"],
    strong: [w("qr|check ?ins?|attendance|haa?zri|(?:without|no|buy|need|have) (?:to buy )?(?:a |an |the |any )?(?:\\w+ )?machine|machine (?:nahi|zaroori|leni|khareed\\w*|ke baghair)"), /کیو آر|حاضری|چیک ?اِ?ن/g],
    weak: [w("without|baghair|bina|need|buy|machine|nahi"), /بغیر/g],
  },
  collect: {
    ask: { en: "Does Nafaro collect the fees?", roman: "Kya members ki fees Nafaro ke paas jati hai?", ur: "کیا ممبرز کی فیس نفارو کے پاس جاتی ہے؟" },
    say: {
      en: `${fact(/collect the fees/)} We take no commission.`,
      roman: "Members seedha aap ke apne Raast ID, wallet ya bank account mein pay karte hain. Nafaro paise ko haath nahi lagata aur koi commission nahi leta, bas bheji hui receipt parhta hai.",
      ur: "ممبرز براہِ راست آپ کے اپنے راست آئی ڈی، والٹ یا بینک اکاؤنٹ میں ادائیگی کرتے ہیں۔ نفارو رقم کو ہاتھ نہیں لگاتا اور کوئی کمیشن نہیں لیتا، بس بھیجی ہوئی رسید پڑھتا ہے۔",
    },
    links: ["how"], next: ["receipt", "late", "price"],
    strong: [w("collects?|commission|percentage|cut of|jazz ?cash|easy ?paisa|raast|sada ?pay|naya ?pay|(?:pay|payments?) (?:with|by|through|via|online)|card payments?|fees? (?:kahan|nafaro)|fees nafaro|paise kahan"), /کمیشن|جاز ?کیش|ایزی ?پیسہ|راست|فیس نفارو/g],
    weak: [w("fees?|members? pay"), /فیس/g],
  },
  pay: {
    ask: { en: "How do I pay Nafaro?", roman: "Nafaro ko payment kaise karni hai?", ur: "نفارو کو ادائیگی کیسے کرنی ہے؟" },
    say: {
      en: `By bank transfer or Raast. When the trial ends you get an invoice for the coming month, with ${payWithinDays} days to pay. If it's still unpaid ${suspendAfterDays} days after that, you can see and export everything but not add records until it's paid.`,
      roman: `Bank transfer ya Raast se. Trial khatam hone par aglay mahine ka invoice aata hai, aur pay karne ke liye ${payWithinDays} din milte hain. Uske ${suspendAfterDays} din baad bhi pay na ho to aap sab dekh aur export kar sakte hain, lekin naya record payment ke baad hi add hoga.`,
      ur: `بینک ٹرانسفر یا راست سے۔ ٹرائل ختم ہونے پر اگلے مہینے کا انوائس آتا ہے، اور ادائیگی کے لیے ${payWithinDays} دن ملتے ہیں۔ اس کے ${suspendAfterDays} دن بعد بھی ادائیگی نہ ہو تو آپ سب کچھ دیکھ اور ایکسپورٹ کر سکتے ہیں، لیکن نیا ریکارڈ ادائیگی کے بعد ہی شامل ہوگا۔`,
    },
    links: ["pricing"], next: ["unpaidPlan", "leave", "trial"],
    strong: [w("(?:pay|paying) (?:you|nafaro|for nafaro)|nafaro ko (?:pay|payment|paise|paisay)|invoices?|bank transfer"), /نفارو کو (?:ادائیگی|پیسے)|انوائس/g],
    weak: [w("how|kaise"), /کیسے/g],
  },
  leave: {
    ask: { en: "Can I cancel and take my data?", roman: "Kya kabhi bhi cancel kar ke data le ja sakte hain?", ur: "کیا کبھی بھی منسوخ کر کے ڈیٹا لے جا سکتے ہیں؟" },
    say: {
      en: `Nafaro runs for at least ${minMonths} months after the free trial. Then you can cancel any month, and it keeps working until the end of the month you've been invoiced for. You can download members, payments and check-ins in files Excel opens, even after your plan ends. We delete your data when you ask.`,
      roman: `Free trial ke baad Nafaro kam se kam ${minMonths} mahine ke liye hota hai. Phir kisi bhi mahine cancel karein, jis mahine ka invoice ban chuka hai uske end tak sab chalta rahega. Members, payments aur check-ins ki files download kar sakte hain jo Excel mein khulti hain, plan khatam hone ke baad bhi. Aap kahein to hum data delete kar dete hain.`,
      ur: `فری ٹرائل کے بعد نفارو کم از کم ${minMonths} مہینے کے لیے ہوتا ہے۔ پھر کسی بھی مہینے منسوخ کریں، جس مہینے کا انوائس بن چکا ہے اس کے آخر تک سب چلتا رہے گا۔ ممبرز، ادائیگیوں اور حاضری کی فائلیں ڈاؤن لوڈ کر سکتے ہیں جو ایکسل میں کھلتی ہیں، پلان ختم ہونے کے بعد بھی۔ آپ کہیں تو ہم ڈیٹا ڈیلیٹ کر دیتے ہیں۔`,
    },
    links: ["pricing", "security"], next: ["security", "pay", "trial"],
    strong: [w("cancel\\w*|contract|export|leave nafaro|le ja\\w*|chhor\\w* (?:doon|dun|dein)|delete|stop any"), /منسوخ|لے جا|ڈیلیٹ/g],
    weak: [w("data|month"), /ڈیٹا/g],
  },
  security: {
    ask: { en: "Is my members' data safe?", roman: "Kya mere members ka data mehfooz hai?", ur: "کیا میرے ممبرز کا ڈیٹا محفوظ ہے؟" },
    say: {
      en: "Each gym's records are kept apart inside the database itself, and your connection to Nafaro is encrypted. Fingerprints stay on your machine: we never store them. Payments can't be deleted, only reversed by the owner with a reason. We don't sell anyone's data.",
      roman: "Har gym ka record database ke andar hi alag rakha jata hai, aur aap ka Nafaro se connection encrypted hota hai. Fingerprints aap ki machine par hi rehte hain, hum store nahi karte. Payment delete nahi ho sakti, sirf owner wajah likh kar reverse kar sakta hai. Hum kisi ka data nahi bechte.",
      ur: "ہر جم کا ریکارڈ ڈیٹا بیس کے اندر ہی الگ رکھا جاتا ہے، اور آپ کا نفارو سے کنکشن انکرپٹڈ ہوتا ہے۔ انگلیوں کے نشان آپ کی مشین پر ہی رہتے ہیں، ہم محفوظ نہیں کرتے۔ ادائیگی ڈیلیٹ نہیں ہو سکتی، صرف مالک وجہ لکھ کر واپس کر سکتا ہے۔ ہم کسی کا ڈیٹا نہیں بیچتے۔",
    },
    links: ["security"], next: ["leave", "numbers", "agents"],
    strong: [w("security|secure|safe|safety|privacy|private|data|mehfooz|mahfooz|hack\\w*|encrypt\\w*|backups?|leak|stor(?:e|ed|ing)|trust|bharosa"), /بھروسہ|محفوظ|ڈیٹا|سیکیورٹی|پرائیویسی/g],
    weak: [w("chori|members?|finger ?prints?"), /چوری|ممبر/g],
  },
  import: {
    ask: { en: "Can I bring my register or Excel sheet?", roman: "Kya mera register ya Excel sheet import ho sakti hai?", ur: "کیا میرا رجسٹر یا ایکسل شیٹ منتقل ہو سکتی ہے؟" },
    say: {
      en: "Save your Excel or Google sheet as a CSV file and upload it. Nafaro tidies the phone numbers and catches duplicates before anything is saved. If your records are in a paper register, we can bring them across on our free setup visit.",
      roman: "Apni Excel ya Google sheet ko CSV file bana kar upload karein. Nafaro phone numbers theek karta hai aur duplicate members pakar leta hai. Record kaghaz ke register mein hai to free setup visit par hum usay andar daal dete hain.",
      ur: "اپنی ایکسل یا گوگل شیٹ کو CSV فائل بنا کر اپ لوڈ کریں۔ نفارو فون نمبر درست کرتا ہے اور دہرے ممبر پکڑ لیتا ہے۔ ریکارڈ کاغذ کے رجسٹر میں ہے تو مفت سیٹ اپ وزٹ پر ہم اسے منتقل کر دیتے ہیں۔",
    },
    links: ["demo"], next: ["visit", "trial", "staff"],
    strong: [w("import\\w*|registers?|excel|sheets?|csv|spread ?sheets?|purana record|old (?:members?|records?)|add (?:a |my |new )?members?|migrat\\w*"), /رجسٹر|ایکسل|شیٹ|پرانا ریکارڈ/g],
  },
  branches: {
    ask: { en: "I have more than one branch. Does it work?", roman: "Meri ek se zyada branches hain, chalega?", ur: "میری ایک سے زیادہ برانچز ہیں، چلے گا؟" },
    say: {
      en: "Each branch is its own gym in Nafaro, with its own members, staff, prices and bill. One login can be added to several gyms and switch between them. There's no combined report today, and a member of one branch isn't known in the other. Tell us how many gyms you have under Book a demo, and our team will help you set them up.",
      roman: "Nafaro mein har branch apna alag gym hai: apne members, staff, fees aur bill ke saath. Ek hi login ko kai gyms mein shamil kar ke un ke darmiyan switch kar sakte hain. Sab branches ki ek saath report abhi nahi hai, aur ek branch ka member doosri mein nazar nahi aata. Book a demo mein bata dein ke kitne gyms hain, hamari team set up mein madad karegi.",
      ur: "نفارو میں ہر برانچ اپنا الگ جم ہے: اپنے ممبرز، عملے، فیس اور بل کے ساتھ۔ ایک ہی لاگ اِن کو کئی جمز میں شامل کر کے ان کے درمیان بدل سکتے ہیں۔ سب برانچز کی ایک ساتھ رپورٹ ابھی نہیں ہے، اور ایک برانچ کا ممبر دوسری میں نظر نہیں آتا۔ Book a demo میں بتا دیں کہ کتنے جم ہیں، ہماری ٹیم سیٹ اپ میں مدد کرے گی۔",
    },
    links: ["demo"], next: ["price", "staff", "demo"],
    strong: [w("branch(?:es)?|multiple gyms|(?:two|three|2|3|4|5|do|teen) (?:gyms?|locations?)|franchise|locations?"), /برانچ|(?:دو|تین) جم/g],
  },
  language: {
    ask: { en: "Which languages does it work in?", roman: "Nafaro kaunsi zubaan mein hai?", ur: "نفارو کون سی زبان میں ہے؟" },
    say: {
      en: "Messages to members can be in English, Roman Urdu or Urdu, and members read their fee page in any of the three. The dashboard you and your staff use is in English.",
      roman: "Members ke messages English, Roman Urdu ya Urdu mein ho sakte hain, aur member apna fee page bhi in teenon mein parh sakta hai. Aap ka aur staff ka dashboard English mein hai.",
      ur: "ممبرز کے پیغامات انگریزی، رومن اردو یا اردو میں ہو سکتے ہیں، اور ممبر اپنا فیس کا صفحہ بھی ان تینوں میں پڑھ سکتا ہے۔ آپ کا اور عملے کا ڈیش بورڈ انگریزی میں ہے۔",
    },
    links: ["dashboard"], next: ["reminders", "app", "trial"],
    strong: [w("languages?|urdu|roman urdu|zuba?an|punjabi|pashto|sindhi"), /زبان|اردو|پنجابی|پشتو|سندھی/g],
    weak: [w("messages?|whatsapp|reminders?|members?"), /پیغام|واٹس ?ایپ/g],
  },
  staff: {
    ask: { en: "What can my staff see?", roman: "Mera staff kya kya dekh sakta hai?", ur: "میرا عملہ کیا کیا دیکھ سکتا ہے؟" },
    say: {
      en: "Each person gets their own login as owner, manager, receptionist or trainer, and sees only what that job needs. Payments and door changes are recorded with the person's name, and you see how much cash each of them took.",
      roman: "Har bande ka apna login hota hai: owner, manager, receptionist ya trainer, aur usay sirf apne kaam ki cheezein dikhti hain. Payments aur door ki tabdeeliyan naam ke saath record hoti hain, aur aap dekh sakte hain kis ne kitna cash liya.",
      ur: "ہر شخص کا اپنا لاگ اِن ہوتا ہے: مالک، مینیجر، ریسیپشنسٹ یا ٹرینر، اور اسے صرف اپنے کام کی چیزیں دکھتی ہیں۔ ادائیگیاں اور دروازے کی تبدیلیاں نام کے ساتھ ریکارڈ ہوتی ہیں، اور آپ دیکھ سکتے ہیں کس نے کتنا کیش لیا۔",
    },
    links: ["dashboard", "security"], next: ["security", "reports", "price"],
    strong: [w("staff|receptionists?|managers?|trainers?|employees?|roles?|mulazim\\w*"), /عمل[ہے]|اسٹاف|سٹاف|ریسیپشن|ٹرینر|ملازم/g],
  },
  reports: {
    ask: { en: "What do I see as the owner?", roman: "Owner ko kya kya nazar aata hai?", ur: "مالک کو کیا کیا نظر آتا ہے؟" },
    say: {
      en: "What came in, what is still owed and by whom, who has stopped coming, and today's check-ins. Every evening Nafaro writes a summary for you with cash, transfers, check-ins and tomorrow's dues.",
      roman: "Kitni fees aayi, kitni baqi hai aur kis ki, kaun aana band ho gaya, aur aaj ke check-ins. Har shaam Nafaro aap ke liye summary likhta hai: cash, transfers, check-ins aur kal ki due fees.",
      ur: "کتنی فیس آئی، کتنی باقی ہے اور کس کی، کون آنا بند ہو گیا، اور آج کی حاضری۔ ہر شام نفارو آپ کے لیے خلاصہ لکھتا ہے: کیش، ٹرانسفر، حاضری اور کل کی واجب فیس۔",
    },
    links: ["dashboard", "film"], next: ["staff", "late", "price"],
    strong: [w("reports?|summary|dashboard|analytics|income|revenue|hisaa?b|as the owner|owner ko"), /رپورٹ|خلاصہ|ڈیش بورڈ|حساب|مالک کو/g],
    weak: [w("owner|see|nazar"), /مالک|نظر/g],
  },
  freeze: {
    ask: { en: "Can a membership be frozen or extended?", roman: "Kya membership freeze ya extend ho sakti hai?", ur: "کیا ممبرشپ فریز یا بڑھائی جا سکتی ہے؟" },
    say: {
      en: "Staff can ask to freeze or extend a membership, the owner decides, and the due date follows. Frozen members don't count towards your Nafaro plan.",
      roman: "Staff freeze ya extend ki request karta hai, faisla owner karta hai, aur due date khud aage ho jati hai. Freeze members Nafaro ki price mein count nahi hote.",
      ur: "عملہ فریز کرنے یا بڑھانے کی درخواست کرتا ہے، فیصلہ مالک کرتا ہے، اور اگلی تاریخ خود آگے ہو جاتی ہے۔ فریز ممبرز نفارو کی قیمت میں شمار نہیں ہوتے۔",
    },
    links: ["dashboard"], next: ["staff", "late", "price"],
    strong: [w("freez\\w*|frozen|extend\\w*|extension|pause (?:a )?member\\w*|umrah?|hajj|travel\\w*|vacation|sick|b[ie]+maa?r\\w*"), /فریز|بڑھائی|عمرہ|حج|بیمار/g],
  },
  visit: {
    ask: { en: "What happens on a setup visit?", roman: "Setup visit mein kya hota hai?", ur: "سیٹ اپ وزٹ میں کیا ہوتا ہے؟" },
    say: {
      en: `We come to your gym, set up Nafaro, bring your register across and show your staff how to use it. That visit is free on every plan. If you already have a fingerprint machine and door lock installed and want us to connect them to Nafaro, that is ${pkr(machineSetup)} once. We check your machine's model with you first.${DRAFT.en} Ask for it under Book a demo and we'll get back to you by phone or email.`,
      roman: `Hum aap ke gym aate hain, Nafaro set up karte hain, register ka record andar daalte hain aur staff ko chalana sikhate hain. Yeh visit har plan mein free hai. Agar aap ke gym mein fingerprint machine aur door lock pehle se lage hue hain aur unhein Nafaro se connect karwana hai, to ${pkr(machineSetup)} ek dafa hai. Machine ka model hum pehle aap ke saath check karte hain.${DRAFT.roman} Book a demo mein is ka likh dein, hum phone ya email par time tay kar lenge.`,
      ur: `ہم آپ کے جم آتے ہیں، نفارو سیٹ اپ کرتے ہیں، رجسٹر کا ریکارڈ منتقل کرتے ہیں اور عملے کو چلانا سکھاتے ہیں۔ یہ وزٹ ہر پلان میں مفت ہے۔ اگر آپ کے جم میں فنگر پرنٹ مشین اور دروازے کا لاک پہلے سے لگے ہوئے ہیں اور انہیں نفارو سے جوڑنا ہے تو ${pkr(machineSetup)} ایک بار ہے۔ مشین کا ماڈل ہم پہلے آپ کے ساتھ چیک کرتے ہیں۔${DRAFT.ur} Book a demo میں اس کا لکھ دیں، ہم فون یا ای میل پر وقت طے کر لیں گے۔`,
    },
    links: ["demo", "film"], next: ["trial", "import", "door"],
    strong: [w("visits?|set ?up|install karwa\\w*|training|onboard\\w*|come to (?:my|our) gym|gym (?:aa|aayen|aayein|visit)"), /وزٹ|سیٹ ?اپ|ٹریننگ/g],
  },
  contact: {
    say: {
      en: `Fill in the Book a demo form and our team will get back to you by phone or email.${filled(COMPANY.phone) ? ` You can also reach us on ${COMPANY.phone}.` : ""}${filled(COMPANY.email) ? ` Our email is ${COMPANY.email}.` : ""} Please don't type your number in this chat: we don't save what's written here.`,
      roman: `Book a demo ka form bhar dein, hamari team phone ya email par rabta karegi.${filled(COMPANY.phone) ? ` Hamara number ${COMPANY.phone} hai.` : ""}${filled(COMPANY.email) ? ` Email ${COMPANY.email} par bhi likh sakte hain.` : ""} Apna number is chat mein na likhein, yahan likhi baatein hum save nahi karte.`,
      ur: `Book a demo کا فارم بھر دیں، ہماری ٹیم فون یا ای میل پر رابطہ کرے گی۔${filled(COMPANY.phone) ? ` ہمارا نمبر ${COMPANY.phone} ہے۔` : ""}${filled(COMPANY.email) ? ` ای میل ${COMPANY.email} پر بھی لکھ سکتے ہیں۔` : ""} اپنا نمبر اس چیٹ میں نہ لکھیں، یہاں لکھی باتیں ہم محفوظ نہیں کرتے۔`,
    },
    links: ["demo"], next: ["demo", "price", "trial"],
    strong: [w("contact|call me|(?:aap|ap) ka number|apna number|number (?:do|de|dein|dedo|bhej\\w*|dain)|whats ?app number|phone number|your number|email|talk to|speak to|raa?bta|baat karni|human|team|address|office|support|helpline"), /رابطہ|فون نمبر|بات کرنی|آپ کا نمبر|واٹس ?ایپ نمبر|ای میل|دفتر/g],
    weak: [w("numbers?|your"), /نمبر/g],
  },
  app: {
    ask: { en: "Do my members need to install an app?", roman: "Kya members ko app install karni hogi?", ur: "کیا ممبرز کو ایپ انسٹال کرنی ہوگی؟" },
    say: {
      en: `Members don't install anything. ${fact(/install an app/)}`,
      roman: "Members ko kuch install nahi karna. Member ek link khol kar apni fees dekhta hai aur receipt upload karta hai. Login sirf aap aur aap ka staff karta hai, phone ya computer se.",
      ur: "ممبرز کو کچھ انسٹال نہیں کرنا۔ ممبر ایک لنک کھول کر اپنی فیس دیکھتا ہے اور رسید اپ لوڈ کرتا ہے۔ لاگ اِن صرف آپ اور آپ کا عملہ کرتا ہے، فون یا کمپیوٹر سے۔",
    },
    links: ["how"], next: ["language", "receipt", "trial"],
    strong: [w("apps?|install|play ?store|app ?store|android|iphone|ios|download|mobile|laptop|computer"), /ایپ(?!س)|انسٹال|موبائل|کمپیوٹر|لیپ ٹاپ/g],
    weak: [w("members?"), /ممبر/g],
  },
  trial: {
    ask: { en: "Is there a free trial?", roman: "Kya free trial milta hai?", ur: "کیا مفت ٹرائل ملتا ہے؟" },
    say: {
      en: `The first ${trialDays} days are free with every feature, and no card is needed. Our team starts it for you after a demo. If you cancel before it ends you pay nothing.`,
      roman: `Pehle ${trialDays} din free hain, saare features ke saath, aur card ki zaroorat nahi. Demo ke baad hamari team ise shuru kar deti hai. Trial khatam hone se pehle cancel karein to kuch nahi dena.`,
      ur: `پہلے ${trialDays} دن مفت ہیں، تمام فیچرز کے ساتھ، اور کارڈ کی ضرورت نہیں۔ ڈیمو کے بعد ہماری ٹیم اسے شروع کر دیتی ہے۔ ٹرائل ختم ہونے سے پہلے منسوخ کریں تو کچھ نہیں دینا۔`,
    },
    links: ["demo", "pricing"], next: ["price", "demo", "import"],
    strong: [w("trial|free|muft|try|start karna|shuru|credit card"), /ٹرائل|مفت|فری(?!ز)|شروع/g],
  },
  price: {
    ask: { en: "How much does it cost?", roman: "Nafaro kitne ka hai?", ur: "نفارو کی قیمت کیا ہے؟" },
    say: { en: priceText("en", null), roman: priceText("roman", null), ur: priceText("ur", null) },
    links: ["pricing", "demo"], next: ["trial", "pay", "door"],
    strong: [w("pric(?:e|es|ing|ey)|prize|costs?|how much|charges?|rates?|packages?|subscriptions?|[qk]ee?ma?t|kitn[aei] (?:ka|ki|ke|paise|paisay|paisa|kharcha|mahana|per|rupay|rupees)|kharcha|mehnga|expensive|cheap\\w*|sasta|fees? (?:kitni|of nafaro)|starter|standard"), /قیمت|کتن[اےی] (?:کا|کی|کے|پیسے|خرچ|میں)|پیکج|ریٹ|مہنگا|سستا|اسٹارٹر|اسٹینڈرڈ/g],
    weak: [w("kitn[aei]|plans?|month(?:ly)?|mahana|mahin[ae]|paisa|paise|paisay|rs|pkr|rupees"), /کتن|پلان|ماہانہ|روپے/g],
  },
  what: {
    ask: { en: "What does Nafaro do?", roman: "Nafaro kya karta hai?", ur: "نفارو کیا کرتا ہے؟" },
    say: {
      en: "Nafaro runs a gym from one dashboard: members, fees, staff, attendance and the fingerprint door. It writes the fee reminders, AI reads the payment receipts, and you confirm with one tap. It's built for gyms in Pakistan.",
      roman: "Nafaro se poora gym ek dashboard par chalta hai: members, fees, staff, attendance aur fingerprint door. Fees ke reminders khud likhta hai, AI payment ki receipt parhta hai, aur aap ek tap se confirm karte hain. Yeh Pakistan ke gyms ke liye bana hai.",
      ur: "نفارو سے پورا جم ایک ڈیش بورڈ پر چلتا ہے: ممبرز، فیس، عملہ، حاضری اور فنگر پرنٹ والا دروازہ۔ فیس کے ریمائنڈر خود لکھتا ہے، اے آئی ادائیگی کی رسید پڑھتا ہے، اور آپ ایک ٹیپ سے تصدیق کرتے ہیں۔ یہ پاکستان کے جمز کے لیے بنا ہے۔",
    },
    links: ["film", "dashboard"], next: ["price", "ai", "trial"],
    strong: [w("pakistan\w*|what is (?:nafaro|this|it)|what does (?:nafaro|it|this)|how does (?:it|nafaro|this) work|features?|nafaro kya|kya karta|kaam karta|yeh kya hai|kaise (?:kaam|chalta)"), /نفارو کیا|کیا کرتا|کام کرتا|فیچر/g],
    weak: [w("nafaro|software|system"), /نفارو|سافٹ ویئر/g],
  },
  thanks: {
    say: {
      en: "You're welcome. Ask me anything else about Nafaro, or book a demo when you're ready.",
      roman: "Shukriya! Nafaro ke baare mein aur kuch poochna ho to zaroor poochein, ya jab chahein demo book kar lein.",
      ur: "شکریہ! نفارو کے بارے میں اور کچھ پوچھنا ہو تو ضرور پوچھیں، یا جب چاہیں ڈیمو بک کر لیں۔",
    },
    links: ["demo"], next: ["demo", "price"],
    strong: [NEVER], weak: [w("thanks|thank you|thx|shukriya|jazak\\w*|ok|okay|great|theek hai"), /شکریہ|جزاک|ٹھیک ہے/g],
  },
  hello: {
    say: {
      en: "Hello! I can tell you what Nafaro does, what it costs, and whether it suits your gym. What would you like to know?",
      roman: "Assalam o alaikum! Nafaro kya karta hai, kitne ka hai aur aap ke gym ke liye theek hai ya nahi, sab yahan pooch sakte hain. Aap kya jaanna chahte hain?",
      ur: "السلام علیکم! نفارو کیا کرتا ہے، کتنے کا ہے اور آپ کے جم کے لیے مناسب ہے یا نہیں، سب یہاں پوچھ سکتے ہیں۔ آپ کیا جاننا چاہتے ہیں؟",
    },
    links: ["film"], next: ["what", "price", "door"],
    strong: [NEVER], weak: [w("hi|hello|hey|salam|salaam|assalam\\w*|aoa|a o a|slm"), /سلام|ہیلو/g],
  },
} satisfies Record<string, TopicDef>;

const all = TOPICS as Record<Topic, TopicDef>;
export const TOPIC_NAMES = Object.keys(TOPICS) as Topic[];
export const question = (t: Topic, lang: Lang) => all[t].ask?.[lang];
export const written = (t: Topic, lang: Lang) => all[t].say[lang];

const NOTHING: Text = {
  en: "I don't have a written answer to that, and I'd rather not guess. Write your question under Book a demo and our team will answer you. I can tell you about prices, the free trial, late fees, cash, WhatsApp reminders, receipts and the fingerprint door.",
  roman: "Is ka likha hua jawab yahan nahi hai, aur andaza lagana theek nahi. Apna sawal Book a demo mein likh dein, hamari team jawab degi. Prices, free trial, late fees, cash, WhatsApp reminders, receipts aur fingerprint door ke baare mein yahan pooch sakte hain.",
  ur: "اس کا لکھا ہوا جواب یہاں نہیں ہے، اور اندازہ لگانا ٹھیک نہیں۔ اپنا سوال Book a demo میں لکھ دیں، ہماری ٹیم جواب دے گی۔ قیمت، مفت ٹرائل، لیٹ فیس، کیش، واٹس ایپ ریمائنڈر، رسیدوں اور فنگر پرنٹ والے دروازے کے بارے میں یہاں پوچھ سکتے ہیں۔",
};

/* ---------- reading the question ---------- */
/** Digits of any script as 0-9, so "۳۰۰" and "300" are one number. */
export const plainDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/٬/g, ",").replace(/٫/g, ".");
const tidy = (s: string) => plainDigits(s.normalize("NFKC")).toLowerCase().replace(/[’‘`]/g, "'").replace(/[-_/]/g, " ").replace(/[ًٌٍَُِّْ]/g, "").replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/\s+/g, " ");

const ROMAN = w("kya|kia|hai|hain|kitn[aei]|kaise|kese|nahi|nahin|mera|meri|mere|mujhe|aap|ap|hum|chahiye|chahye|karta|karti|karna|karein|sakta|sakte|sakti|hoga|hogi|hota|hoti|ka|ki|ke|ko|mein|agar|aur|kab|kahan|kaun|kaunsi|batao|batayein|bataen|qeemat|keemat|salam|shukriya|bhai|yeh|ye|wala|wali|raha|rahi|ho|bhi|doge|liye|se|bata\\w*|karo|muft|kuch|sab|(?:chal|aay|aa|par|mil|kar|jay|ja|d|h|lag)eg[ai]|kaam|baad|wapas|wapis|aaye|aate|mahin[ae]|apn[aei]|aadh[ia]|poor[ia]|chh?or\\w*|jaye|jayein|sirf|abhi|dete|deti|diye|mangwa\\w*|(?:chal|kar|mil|aay|jay)eng[ei]");
export function langOf(turns: ChatTurn[]): Lang {
  for (const t of turns.filter((x) => x.role === "visitor").reverse()) {
    if (/[\u0600-\u06ff]/.test(t.text)) return "ur";
    if (tidy(t.text).match(ROMAN)) return "roman";
    if (/[a-z]{3}/i.test(t.text)) return "en"; // a bare "300" says nothing about the language: look further back
  }
  return "en";
}

const COUNT = /(\d[\d,]{0,6})\s*(?:\+\s*)?(?:(?:active|regular|total|paid|ایکٹو)\s*)?(?:members?|membr?s|membar\w*|log(?![a-z])|bande|people|clients?|customers?|ممبر|لوگ|افراد|بندے)/;
const COUNT_AFTER = /(?:members?|ممبرز?)\s*(?:are|is|hain|hai|=|:|count|ki tadaad|ہیں)\s*(\d[\d,]{0,6})(?!\s*(?:days?|din|rs|rupe|pkr|k|hazaa?r))/;
const asCount = (s?: string) => { const n = Number(s?.replace(/,/g, "")); return Number.isInteger(n) && n >= 1 && n <= 50_000 ? n : null; };
/** How many active members this visitor says the gym has, if this message says so. */
export function membersIn(text: string, before?: ChatTurn): number | null {
  const s = tidy(text);
  const said = asCount((s.match(COUNT) ?? s.match(COUNT_AFTER))?.[1]);
  if (said) return said;
  // "300" alone, as the answer to our own question
  return before?.role === "nafaro" && /member|ممبر/i.test(before.text) ? asCount(s.match(/^\D{0,20}?(\d[\d,]{0,6})\D{0,20}$/)?.[1]) : null;
}
/** Somebody's phone number. The chat has no use for it. */
export const hasPhone = (text: string) => /(?:\+?92|0)[\s-]?3\d{2}[\s-]?\d{3}[\s-]?\d{4}/.test(plainDigits(text));

const kinds = (s: string, re?: RegExp) => new Set(re ? s.match(re) : null).size;
/** What the question is about, or null when none of our words are in it. */
export function topicOf(text: string, members: number | null = null): Topic | null {
  const s = tidy(text);
  let best: Topic | null = null, top = 0;
  for (const t of TOPIC_NAMES) {
    const d = all[t];
    const strong = kinds(s, d.strong[0]) + kinds(s, d.strong[1]), n = (strong && strong + 2) + kinds(s, d.weak?.[0]) + kinds(s, d.weak?.[1]);
    if (!strong && t in PROBLEMS) continue; // everyday words such as "members" and "fees" don't show which trouble it is
    // One weak word is enough only for a greeting or thanks, for "what is Nafaro", and for a price
    if (n > top && (n > 1 || ["thanks", "hello", "price", "what"].includes(t))) { best = t; top = n; }
  }
  return best === null && members ? "price" : best;
}

export interface Reading { lang: Lang; topic: Topic | null; members: number | null; phone: boolean }
export function read(turns: ChatTurn[]): Reading {
  const last = turns[turns.length - 1].text, before = turns[turns.length - 2];
  const members = membersIn(last, before);
  return { lang: langOf(turns), topic: topicOf(last, members), members, phone: hasPhone(last) };
}

/** Where our answers point: always chosen here, never by the AI. */
export function around(r: Reading, turns: ChatTurn[]): { links: ChatLink[]; next: string[] } {
  const d = r.topic ? all[r.topic] : null;
  const asked = new Set(turns.map((t) => t.text.trim()));
  const next = [...new Set([...(d?.next ?? []), "price", "trial", "door"])].filter((t) => t !== r.topic).map((t) => question(t as Topic, r.lang)).filter((q): q is string => !!q && !asked.has(q));
  const links = (r.phone || !d ? ["demo" as const] : d.links).map((l) => LINKS[l]);
  return { links, next: next.slice(0, 3) };
}

/** The written answer to the visitor's last message. `about: "price"` when the AI got a price wrong: a question about nothing we know was then about money too. */
export function readyText(r: Reading, about?: "price"): string {
  if (about && (!r.topic || r.members)) return priceText(r.lang, r.members);
  if (r.phone) return written("contact", r.lang);
  if (!r.topic) return NOTHING[r.lang];
  return r.topic === "price" ? priceText(r.lang, r.members) : written(r.topic, r.lang);
}
