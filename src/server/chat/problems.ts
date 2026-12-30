import "server-only";
import { COMPANY } from "@/lib/company";
import { PRICING } from "@/lib/pricing";
import { PRODUCT } from "@/lib/product";
import { type TopicDef, w } from "./topic";

/**
 * Written answers to what troubles gym owners and what they ask before they buy. Each says what Nafaro does about it and,
 * just as plainly, what it doesn't. The AI's longer notes on the same things are in knowledge.ts: keep the two in step.
 */
const { trialDays, starter } = PRICING;
const auto = PRODUCT.autoMessages;

/* Narrow questions first: with equal scores the first one wins (ready.ts puts these before most of its own). */
export const PROBLEMS = {
  asking: {
    ask: { en: "I feel awkward asking members for fees. Can Nafaro help?", roman: "Fees maangte hue sharam aati hai, Nafaro kya kar sakta hai?", ur: "فیس مانگتے ہوئے شرم آتی ہے، نفارو کیا کر سکتا ہے؟" },
    say: {
      en: `Let the message do the asking. Nafaro writes a polite reminder with the amount, the date and your Raast ID, and everybody who is due gets the same one, so nobody is singled out. ${auto ? "It goes out by itself" : "Your staff press send"} from the gym's own WhatsApp, and you can change the wording.`,
      roman: `Yeh kaam message par chhor dein. Nafaro naram lehje mein reminder likhta hai: kitni fees, kab tak, aur aap ki Raast ID. Sab ko ek jaisa message jata hai, is liye kisi ek ko alag se tokna nahi parta. ${auto ? "Message gym ke apne WhatsApp se khud chala jata hai" : "Staff gym ke apne WhatsApp se bas send dabata hai"}, aur alfaaz aap khud badal sakte hain.`,
      ur: `یہ کام میسج پر چھوڑ دیں۔ نفارو نرم لہجے میں یاد دہانی لکھتا ہے: کتنی فیس، کب تک، اور آپ کی راست آئی ڈی۔ سب کو ایک جیسا میسج جاتا ہے، اس لیے کسی ایک کو الگ سے ٹوکنا نہیں پڑتا۔ ${auto ? "میسج جم کے اپنے واٹس ایپ سے خود چلا جاتا ہے" : "عملہ جم کے اپنے واٹس ایپ سے بس بھیجنے کا بٹن دباتا ہے"}، اور الفاظ آپ خود بدل سکتے ہیں۔`,
    },
    links: ["how"], next: ["late", "reminders", "language"],
    strong: [w("awkward|embarrass\\w*|shy|sharam\\w*|jhijh?ak|ask(?:ing)? (?:\\w+ )?for (?:the )?(?:fees?|money)|(?:fees?|paise|paisay) maang?n?\\w*|bura (?:lag|maan)\\w*"), /شرم|جھجک|مانگ/g],
    weak: [w("fees?|members?"), /فیس/g],
  },
  saysPaid: {
    ask: { en: "A member says they already paid. How do I check?", roman: "Member kehta hai fees de di hai, check kaise karein?", ur: "ممبر کہتا ہے فیس دے دی ہے، چیک کیسے کریں؟" },
    say: {
      en: "Search their name, the receipt number or the transaction ID. Every payment shows its date, how it was paid and who took it. If nothing is there, ask for the receipt or the screenshot: a transfer that was already used for someone else shows up straight away.",
      roman: "Member ka naam, receipt number ya transaction ID search karein. Har payment ke saath tareekh, tareeqa aur lene wale ka naam likha hota hai. Kuch na mile to receipt ya screenshot mangwa lein: jo transfer pehle kisi aur ke liye use ho chuki ho, woh foran nazar aa jati hai.",
      ur: "ممبر کا نام، رسید نمبر یا ٹرانزیکشن آئی ڈی سرچ کریں۔ ہر ادائیگی کے ساتھ تاریخ، طریقہ اور لینے والے کا نام لکھا ہوتا ہے۔ کچھ نہ ملے تو رسید یا اسکرین شاٹ منگوا لیں: جو ٹرانسفر پہلے کسی اور کے لیے استعمال ہو چکی ہو، وہ فوراً نظر آ جاتی ہے۔",
    },
    links: ["dashboard"], next: ["receipt", "cash", "register"],
    strong: [w("(?:says?|claims?) (?:he |she |they |that |he's |they've )*(?:has |have )?(?:already )?paid|already paid|kehta hai|kehti hai|kehte hain|de (?:di|diye|chuk[aie])|proof|jhagr[ae]|disputes?"), /کہت[اےی] ہ|دے (?:دی|چکا)|ثبوت|جھگڑ/g],
    weak: [w("check|fees?"), /چیک|فیس/g],
  },
  cashOnly: {
    ask: { en: "My members pay in cash. Does it still work?", roman: "Mere members sirf cash dete hain, chalega?", ur: "میرے ممبرز صرف کیش دیتے ہیں، چلے گا؟" },
    say: {
      en: "Yes. Record the cash, the payment gets a receipt number, and the due date moves by itself. You still see who is late, and how much cash each staff member took. Raast and receipt checking are there for the day somebody wants to pay online.",
      roman: "Ji haan. Cash record karein, receipt number ban jata hai aur agli tareekh khud aage ho jati hai. Kaun late hai aur kis staff ne kitna cash liya, yeh bhi nazar aata hai. Raast aur receipt ka check us din kaam aayega jab koi online pay karna chahe.",
      ur: "جی ہاں۔ کیش درج کریں، رسید نمبر بن جاتا ہے اور اگلی تاریخ خود آگے ہو جاتی ہے۔ کون لیٹ ہے اور کس نے کتنا کیش لیا، یہ بھی نظر آتا ہے۔ راست اور رسید کی جانچ اُس دن کام آئے گی جب کوئی آن لائن ادائیگی کرنا چاہے۔",
    },
    links: ["dashboard"], next: ["cash", "collect", "late"],
    strong: [w("pays? (?:\\w+ )?(?:in |by |only )?cash|only cash|cash only|sirf cash|cash (?:hi |mein |mein hi )?(?:dete|deti|deta)"), /صرف کیش|کیش (?:ہی |میں )?دیت/g],
    weak: [w("cash|members?"), /کیش|ممبر/g],
  },
  cash: {
    ask: { en: "What if the cash at the desk doesn't add up?", roman: "Cash ka hisaab poora na ho to?", ur: "کیش کا حساب پورا نہ ہو تو؟" },
    say: {
      en: "Every cash payment gets a receipt number and the name of the person who took it, and nobody can delete it. At closing you see how much each person took that day and match it with the drawer. If somebody takes cash and writes nothing, Nafaro can't see that directly, but the member still shows as unpaid, so it comes out. Tell members to always ask for a receipt.",
      roman: "Har cash payment par receipt number aur lene wale ka naam aata hai, aur koi usay delete nahi kar sakta. Closing par dekh lein ke aaj kis ne kitna cash liya, aur drawer se mila lein. Koi cash le kar likhe hi na, to Nafaro yeh seedha nahi dekh sakta, lekin member unpaid nazar aata rahega aur baat khul jayegi. Members se kahein receipt zaroor lein.",
      ur: "ہر کیش ادائیگی پر رسید نمبر اور لینے والے کا نام آتا ہے، اور کوئی اسے ڈیلیٹ نہیں کر سکتا۔ دن ختم ہونے پر دیکھ لیں کہ آج کس نے کتنا کیش لیا، اور دراز سے ملا لیں۔ کوئی کیش لے کر لکھے ہی نہ، تو نفارو یہ براہِ راست نہیں دیکھ سکتا، لیکن ممبر کی فیس باقی نظر آتی رہے گی اور بات کھل جائے گی۔ ممبرز سے کہیں رسید ضرور لیں۔",
    },
    links: ["dashboard"], next: ["staff", "friends", "reports"],
    strong: [w("cash|chori|theft|steal\\w*|stole|drawer|gh?ayab|hera ?pheri|cheat\\w*|fraud|paise kha\\w*"), /کیش|چوری|غائب|ہیرا پھیری|دراز/g],
    weak: [w("hisaa?b|staff|closing|add up"), /حساب|عمل[ہے]/g],
  },
  friends: {
    ask: { en: "What if staff let their friends in for free?", roman: "Staff apne doston ko free mein andar aane de to?", ur: "عملہ اپنے دوستوں کو مفت میں اندر آنے دے تو؟" },
    say: {
      en: "Only you or your manager can open the door for someone for 24 hours, give a special price or put someone on a free plan, and it's saved with a name. The receptionist can only ask. Nafaro can't see a person who walks in without checking in, so somebody at the desk still has to watch for that.",
      roman: "Kisi ko 24 ghante ke liye andar aane dena, special price ya free plan, yeh sirf aap ya manager kar sakte hain, aur naam ke saath save hota hai. Receptionist sirf request bhej sakta hai. Jo banda check-in kiye baghair andar chala jaye, Nafaro usay nahi dekh sakta, is ka khayal desk ko hi rakhna hoga.",
      ur: "کسی کو 24 گھنٹے کے لیے اندر آنے دینا، خاص قیمت یا مفت پلان، یہ صرف آپ یا مینیجر کر سکتے ہیں، اور نام کے ساتھ محفوظ ہوتا ہے۔ ریسیپشنسٹ صرف درخواست بھیج سکتا ہے۔ جو شخص چیک اِن کیے بغیر اندر چلا جائے، نفارو اسے نہیں دیکھ سکتا، اس کا خیال ڈیسک کو ہی رکھنا ہوگا۔",
    },
    links: ["dashboard"], next: ["cash", "staff", "sharing"],
    strong: [w("friends?|dost(?:on?)?|relatives?|rishte ?dar\\w*|let(?:ting)? (?:\\w+ )?in (?:for )?free|(?:free|muft) (?:mein )?(?:andar|entry)|sifarish\\w*"), /دوست|رشتہ دار|رشتے دار|سفارش/g],
    weak: [w("staff|free|muft|andar"), /عمل[ہے]|مفت|اندر/g],
  },
  sharing: {
    ask: { en: "Can two people use one membership?", roman: "Do log ek hi membership use karein to?", ur: "دو لوگ ایک ہی ممبرشپ استعمال کریں تو؟" },
    say: {
      en: "On a fingerprint machine the member's own finger has to be there, so a card or number can't just be handed on. With the QR code it's easier to cheat: somebody could use a member's phone. The screen shows the member's name and a running clock, so ask your desk to look at it.",
      roman: "Fingerprint machine par member ki apni ungli chahiye, is liye card ya number kisi aur ko dene se kaam nahi chalta. QR code mein dhoka asaan hai: koi member ka phone le kar aa sakta hai. Screen par member ka naam aur chalti hui ghari hoti hai, is liye desk se kahein ke woh screen dekh le.",
      ur: "فنگر پرنٹ مشین پر ممبر کی اپنی انگلی چاہیے، اس لیے کارڈ یا نمبر کسی اور کو دینے سے کام نہیں چلتا۔ QR کوڈ میں دھوکا آسان ہے: کوئی ممبر کا فون لے کر آ سکتا ہے۔ اسکرین پر ممبر کا نام اور چلتی ہوئی گھڑی ہوتی ہے، اس لیے ڈیسک سے کہیں کہ وہ اسکرین دیکھ لے۔",
    },
    links: ["dashboard"], next: ["door", "qr", "friends"],
    strong: [w("shar(?:e|es|ed|ing) (?:\\w+ )?(?:cards?|memberships?|member number|qr)|(?:same|one|ek|ek hi) (?:card|membership)|(?:two|do) (?:people|log|bande)|(?:doosr|dusr|kisi aur)\\w* (?:ka|ke|ki) (?:card|number|membership)"), /ایک ہی (?:کارڈ|ممبرشپ)|دو لوگ|کسی اور کا/g],
  },
  leaver: {
    ask: { en: "What if my receptionist leaves?", roman: "Receptionist kaam chhor de to?", ur: "ریسیپشنسٹ کام چھوڑ دے تو؟" },
    say: {
      en: "Switch off their login in Settings and they can't get in any more. What they recorded stays, with their name on it. Then send the new person an invitation link of their own. That's also why staff shouldn't share one login.",
      roman: "Settings mein un ka login band kar dein, phir woh andar nahi ja sakte. Unhon ne jo record kiya woh un ke naam ke saath rehta hai. Naye bande ko us ka apna invitation link bhej dein. Isi liye sab staff ko ek hi login nahi dena chahiye.",
      ur: "سیٹنگز میں ان کا لاگ اِن بند کر دیں، پھر وہ اندر نہیں جا سکتے۔ انہوں نے جو درج کیا وہ ان کے نام کے ساتھ رہتا ہے۔ نئے شخص کو اس کا اپنا دعوتی لنک بھیج دیں۔ اسی لیے پورے عملے کو ایک ہی لاگ اِن نہیں دینا چاہیے۔",
    },
    links: ["dashboard"], next: ["staff", "cash", "easy"],
    strong: [w("(?:receptionist|staff|manager|employee|trainer|worker)s? (?:leaves?|left|quits?|resigns?|resigned|chhor\\w*|chala|bhaag)|(?:kaam|naukri|job) chhor\\w*|new receptionist|naya (?:staff|receptionist)"), /(?:کام|نوکری) چھوڑ|(?:ریسیپشنسٹ|ملازم) چلا/g],
    weak: [w("receptionist|staff"), /ریسیپشن|عمل[ہے]/g],
  },
  quiet: {
    ask: { en: "How do I notice members who stop coming?", roman: "Jo members aana chhor dein un ka pata kaise chalega?", ur: "جو ممبرز آنا چھوڑ دیں ان کا پتہ کیسے چلے گا؟" },
    say: {
      en: "Nafaro has a list called Coming less: members who pay but came 3 times or less in the last 30 days. Call them before they leave. It needs check-ins by machine, QR code or at the desk, so it gets useful after the first month. There's no ready message for them today: you call or write yourself.",
      roman: "Nafaro mein Coming less naam ki list hai: woh members jo fees dete hain lekin pichle 30 din mein 3 dafa ya us se kam aaye. Un ke chhorne se pehle call kar lein. Is ke liye machine, QR ya desk par check-in zaroori hai, is liye pehle mahine ke baad kaam aati hai. In ke liye tayyar message abhi nahi hai, call ya message khud karna hoga.",
      ur: "نفارو میں Coming less نام کی فہرست ہے: وہ ممبرز جو فیس دیتے ہیں لیکن پچھلے 30 دن میں 3 بار یا اس سے کم آئے۔ ان کے چھوڑنے سے پہلے کال کر لیں۔ اس کے لیے مشین، QR یا ڈیسک پر چیک اِن ضروری ہے، اس لیے پہلے مہینے کے بعد کام آتی ہے۔ ان کے لیے تیار میسج ابھی نہیں ہے، کال یا میسج خود کرنا ہوگا۔",
    },
    links: ["dashboard"], next: ["qr", "reports", "late"],
    strong: [w("stop(?:s|ped)? coming|not coming|nahi (?:aate|aati|aa rah[aei])|aana (?:chhor|band)\\w*|(?:gym )?chhor (?:jate|gaye|kar)|inactive|retention|drop(?:ping)? (?:off|out)|bh?aag\\w*|los(?:e|ing) members"), /آنا (?:چھوڑ|بند)|نہیں آ (?:رہ|تے)|چھوڑ (?:جاتے|گئے)|بھاگ/g],
    weak: [w("members?"), /ممبر/g],
  },
  comeback: {
    ask: { en: "What if a member comes back after two months?", roman: "Member do mahine baad wapas aaye to?", ur: "ممبر دو مہینے بعد واپس آئے تو؟" },
    say: {
      en: "After more than 30 days late the membership has lapsed. When they pay again it starts fresh from that day, and the missed months aren't added up. Their old payments and visits are still there. Somebody who is only a few days late keeps their old fee day.",
      roman: "30 din se zyada late hone par membership lapse ho jati hai. Jab woh dobara fees dete hain to usi din se nayi shuru hoti hai, beech ke mahine nahi jurte. Purani payments aur visits ka record wahin rehta hai. Jo sirf kuch din late ho, us ki purani tareekh hi chalti hai.",
      ur: "30 دن سے زیادہ لیٹ ہونے پر ممبرشپ ختم مانی جاتی ہے۔ جب وہ دوبارہ فیس دیتے ہیں تو اسی دن سے نئی شروع ہوتی ہے، بیچ کے مہینے نہیں جڑتے۔ پرانی ادائیگیوں اور حاضری کا ریکارڈ وہیں رہتا ہے۔ جو صرف کچھ دن لیٹ ہو، اس کی پرانی تاریخ ہی چلتی ہے۔",
    },
    links: ["dashboard"], next: ["late", "quiet", "freeze"],
    strong: [w("com(?:es?|ing) back|c[ao]me back|rejoin\w*|(?:wapas|wapis|dobara) (?:aa\w*|join\w*)|(?:mahin[ae]|months?|din) (?:baad|bad|later)|lapsed?"), /واپس آ|دوبارہ آ|مہین[ےوہ]\S* بعد/g],
    weak: [w("members?|purani"), /ممبر/g],
  },
  fine: {
    ask: { en: "Can it add a fine for late payment?", roman: "Late fees par jurmana lag sakta hai?", ur: "لیٹ فیس پر جرمانہ لگ سکتا ہے؟" },
    say: {
      en: "Not by itself today. Nafaro shows who is late and by how many days, and with a connected fingerprint machine a late member is stopped after your grace period. If you want to charge extra once, you or your manager can set a special price for that fee and take it off afterwards.",
      roman: "Abhi khud se nahi. Nafaro dikhata hai kaun kitne din late hai, aur fingerprint machine connect ho to grace period ke baad late member ruk jata hai. Ek dafa zyada lena ho to aap ya manager us fees ke liye special price rakh kar baad mein hata sakte hain.",
      ur: "ابھی خود سے نہیں۔ نفارو دکھاتا ہے کون کتنے دن لیٹ ہے، اور فنگر پرنٹ مشین جڑی ہو تو مہلت کے بعد لیٹ ممبر رک جاتا ہے۔ ایک بار زیادہ لینا ہو تو آپ یا مینیجر اس فیس کے لیے خاص قیمت رکھ کر بعد میں ہٹا سکتے ہیں۔",
    },
    links: ["how"], next: ["late", "comeback", "partPay"],
    strong: [w("late (?:fees? )?fine|fine (?:for|lag\w*|add|system)|penalt\w*|jurma?na\w*|surcharge"), /جرمان/g],
    weak: [w("late|fees?"), /لیٹ|فیس/g],
  },
  grow: {
    ask: { en: "Can Nafaro bring me more members?", roman: "Kya Nafaro se naye members milenge?", ur: "کیا نفارو سے نئے ممبرز ملیں گے؟" },
    say: {
      en: "No, Nafaro doesn't do marketing. What it helps with is keeping the members you have: you see who comes less often, whose fee is running late and who has left. A call at the right moment is often easier than finding somebody new.",
      roman: "Nahi, Nafaro marketing nahi karta. Yeh un members ko sambhalne mein madad karta hai jo aap ke paas hain: kaun kam aa raha hai, kis ki fees late hai, aur kaun chhor gaya. Sahi waqt par ek call aksar naya member dhoondne se asaan hoti hai.",
      ur: "نہیں، نفارو مارکیٹنگ نہیں کرتا۔ یہ ان ممبرز کو سنبھالنے میں مدد کرتا ہے جو آپ کے پاس ہیں: کون کم آ رہا ہے، کس کی فیس لیٹ ہے، اور کون چھوڑ گیا۔ صحیح وقت پر ایک کال اکثر نیا ممبر ڈھونڈنے سے آسان ہوتی ہے۔",
    },
    links: ["dashboard"], next: ["quiet", "comeback", "price"],
    strong: [w("(?:more|new|get|bring|naye|nay[ae]|zyada) (?:\w+ )?(?:members?|clients?|customers?)|marketing|advertis\w*|(?:grow|increase) (?:my |the )?(?:gym|business|members?)|members? (?:barh|badh|kaise la)\w*"), /نئے ممبر|مارکیٹنگ|ممبرز? (?:بڑھ|کیسے لا)/g],
    weak: [w("nafaro"), /نفارو/g],
  },
  breaks: {
    ask: { en: "What about Ramzan, or when the gym is closed?", roman: "Ramzan mein ya gym band ho to fees ka kya hoga?", ur: "رمضان میں یا جم بند ہو تو فیس کا کیا ہوگا؟" },
    say: {
      en: "Freeze a member for the days they don't come, and their due date moves by the same number of days. If the gym itself was closed, extend them instead. Today that's done member by member: there's no button for everybody at once. You can also raise the grace days for that time.",
      roman: "Jitne din member nahi aata utne din freeze kar dein, fees ki tareekh utne hi din aage ho jati hai. Gym khud band tha to membership extend kar dein. Abhi yeh har member ka alag alag karna hota hai, sab ke liye ek button nahi hai. Un dinon ke liye grace days bhi barha sakte hain.",
      ur: "جتنے دن ممبر نہیں آتا اتنے دن فریز کر دیں، فیس کی تاریخ اتنے ہی دن آگے ہو جاتی ہے۔ جم خود بند تھا تو ممبرشپ بڑھا دیں۔ ابھی یہ ہر ممبر کا الگ الگ کرنا ہوتا ہے، سب کے لیے ایک بٹن نہیں ہے۔ ان دنوں کے لیے مہلت کے دن بھی بڑھا سکتے ہیں۔",
    },
    links: ["dashboard"], next: ["freeze", "late", "raise"],
    strong: [w("rama?[zd]h?aa?n|roz[ae]|eid|holidays?|chh?utt?i\\w*|gym (?:is |was )?(?:band|closed)"), /رمضان|عید|چھٹی|جم بند/g],
    weak: [w("band|closed|fees?"), /بند|فیس/g],
  },
  raise: {
    ask: { en: "What happens when I raise my fees?", roman: "Gym ki fees barhani ho to kya karna hoga?", ur: "جم کی فیس بڑھانی ہو تو کیا کرنا ہوگا؟" },
    say: {
      en: "Change the plan's price once, and each member pays the new fee from their next due date. Payments already made don't change. Members with a special price keep it until you or your manager change it. Nafaro has no announcement message for this today, so tell your members yourself.",
      roman: "Plan ki fees ek dafa badal dein, har member apni agli due date se nayi fees dega. Jo payments ho chuki hain woh waisi hi rehti hain. Jin ki special fees hai, woh aap ya manager ke badalne tak wahi rahegi. Is ka elaan Nafaro abhi nahi bhejta, members ko khud batana hoga.",
      ur: "پلان کی فیس ایک بار بدل دیں، ہر ممبر اپنی اگلی تاریخ سے نئی فیس دے گا۔ جو ادائیگیاں ہو چکی ہیں وہ ویسی ہی رہتی ہیں۔ جن کی خاص فیس ہے، وہ آپ یا مینیجر کے بدلنے تک وہی رہے گی۔ اس کا اعلان نفارو ابھی نہیں بھیجتا، ممبرز کو خود بتانا ہوگا۔",
    },
    links: ["dashboard"], next: ["plans", "late", "broadcast"],
    strong: [w("(?:rais(?:e|ing)|increas(?:e|ing)|chang(?:e|ing)|updat(?:e|ing)) (?:the |my |our )?(?:gym )?(?:fees?|prices?)|(?:fees?|price|rate)s? (?:barha|badha|bada|zyada kar|badal)\\w*"), /فیس (?:بڑھا|زیادہ|بدل)/g],
    weak: [w("fees?"), /فیس/g],
  },
  family: {
    ask: { en: "How do fees work for couples and families?", roman: "Couple ya family ki fees kaise chalegi?", ur: "میاں بیوی یا فیملی کی فیس کیسے چلے گی؟" },
    say: {
      en: "Each person is their own member, and they can share one mobile number. There's no family account today, so give each of them a special price or make a couple plan. If they pay by transfer, ask for one transfer per person: a transaction ID can pay for one member only.",
      roman: "Har banda apna alag member hota hai, mobile number ek hi ho sakta hai. Family account abhi nahi hai, is liye har ek ki special fees rakh dein ya couple plan bana lein. Transfer karein to har bande ki alag transfer mangwayein, kyunke ek transaction ID se ek hi member ki fees lagti hai.",
      ur: "ہر شخص اپنا الگ ممبر ہوتا ہے، موبائل نمبر ایک ہی ہو سکتا ہے۔ فیملی اکاؤنٹ ابھی نہیں ہے، اس لیے ہر ایک کی خاص فیس رکھ دیں یا کپل پلان بنا لیں۔ ٹرانسفر کریں تو ہر شخص کی الگ ٹرانسفر منگوائیں، کیونکہ ایک ٹرانزیکشن آئی ڈی سے ایک ہی ممبر کی فیس لگتی ہے۔",
    },
    links: ["how"], next: ["plans", "partPay", "receipt"],
    strong: [w("famil(?:y|ies)|couples?|husband|wife|mian biwi|miyan biwi|biwi|siblings?|brothers?|sisters?|beh[ae]n"), /فیملی|بیوی|خاندان|بہن بھائی/g],
    weak: [w("fees?"), /فیس/g],
  },
  admission: {
    ask: { en: "Can I charge an admission fee?", roman: "Admission fee kaise li jaye?", ur: "داخلہ فیس کیسے لی جائے؟" },
    say: {
      en: "There's no separate field for an admission fee today. What works: you or your manager set a special price for the member's first fee, with the admission included, and take it off once they've paid. The next fee is then the normal one.",
      roman: "Admission fee ka alag khana abhi nahi hai. Tareeqa yeh hai: aap ya manager pehli fees ke liye special price rakh dein jis mein admission shamil ho, aur payment ke baad usay hata dein. Agli dafa normal fees aayegi.",
      ur: "داخلہ فیس کا الگ خانہ ابھی نہیں ہے۔ طریقہ یہ ہے: آپ یا مینیجر پہلی فیس کے لیے خاص قیمت رکھ دیں جس میں داخلہ شامل ہو، اور ادائیگی کے بعد اسے ہٹا دیں۔ اگلی بار عام فیس آئے گی۔",
    },
    links: ["demo"], next: ["plans", "partPay", "price"],
    strong: [w("admissions?|registration fees?|joining fees?|dakhi?la"), /داخلہ|رجسٹریشن فیس|ایڈمیشن/g],
    weak: [w("fees?"), /فیس/g],
  },
  partPay: {
    ask: { en: "What if a member pays only part of the fee?", roman: "Member aadhi fees de to?", ur: "ممبر آدھی فیس دے تو؟" },
    say: {
      en: "Record what they gave. Nafaro keeps it as a part payment, shows what's left, and moves the due date only when the rest is in. If you want to let the rest go, you or your manager can accept it as the full fee, with a reason. Money paid ahead is kept for the next months.",
      roman: "Jitni di hai utni record kar lein. Nafaro usay part payment rakhta hai, baqi raqam dikhata hai, aur due date tab aage hoti hai jab baqi aa jaye. Baqi chhorni ho to aap ya manager wajah likh kar usay poori fees maan sakte hain. Advance di hui raqam agle mahinon mein lag jati hai.",
      ur: "جتنی دی ہے اتنی درج کر لیں۔ نفارو اسے جزوی ادائیگی رکھتا ہے، باقی رقم دکھاتا ہے، اور تاریخ تب آگے ہوتی ہے جب باقی آ جائے۔ باقی چھوڑنی ہو تو آپ یا مینیجر وجہ لکھ کر اسے پوری فیس مان سکتے ہیں۔ ایڈوانس دی ہوئی رقم اگلے مہینوں میں لگ جاتی ہے۔",
    },
    links: ["how"], next: ["late", "family", "receipt"],
    strong: [w("part(?:ial)? pay\\w*|(?:pays?|paid|paying) (?:me )?(?:only )?(?:a )?(?:part|half|less|some)|aadh[iae]|thor[iae] (?:thor[iae] )?(?:fees?|paise|paisay|kar)|qist\\w*|instal+ments?|udhaa?r|baqi (?:fees?|paise|paisay)|in advance|advance (?:fees?|payment)"), /آدھ[یے]|قسط|ادھار|باقی فیس|ایڈوانس/g],
    weak: [w("fees?|members?"), /فیس|ممبر/g],
  },
  trainerFee: {
    ask: { en: "Can it handle personal trainers' fees?", roman: "Personal trainer ki fees kaise chalegi?", ur: "پرسنل ٹرینر کی فیس کیسے چلے گی؟" },
    say: {
      en: "You can assign members to a trainer, who then sees their own clients' visits, without phone numbers or fees. For the money, make a plan that includes personal training. A second fee beside the gym fee, trainer commission and salaries aren't there today.",
      roman: "Members ko trainer ke saath jor sakte hain, phir trainer ko sirf apne clients ki visits dikhti hain, phone number ya fees nahi. Fees ke liye aisa plan bana lein jis mein personal training shamil ho. Gym fees ke saath alag doosri fees, trainer ka commission aur salary abhi nahi hai.",
      ur: "ممبرز کو ٹرینر کے ساتھ جوڑ سکتے ہیں، پھر ٹرینر کو صرف اپنے کلائنٹس کی حاضری دکھتی ہے، فون نمبر یا فیس نہیں۔ فیس کے لیے ایسا پلان بنا لیں جس میں پرسنل ٹریننگ شامل ہو۔ جم فیس کے ساتھ الگ دوسری فیس، ٹرینر کا کمیشن اور تنخواہ ابھی نہیں ہے۔",
    },
    links: ["demo"], next: ["plans", "staff", "missing"],
    strong: [w("personal train\\w*|pt|trainers?'?s? (?:ki |ka |ko )?(?:fees?|commission|salar(?:y|ies)|share|hissa)|coach(?:es)?"), /پرسنل ٹرین|ٹرینر ک[یا] (?:فیس|کمیشن|تنخواہ)|کوچ/g],
    weak: [w("trainers?|fees?|commission"), /ٹرینر|فیس/g],
  },
  plans: {
    ask: { en: "Can I have different plans and special prices?", roman: "Kya alag alag packages aur special fees rakh sakte hain?", ur: "کیا الگ الگ پیکج اور خاص فیس رکھ سکتے ہیں؟" },
    say: {
      en: "Yes. Make as many plans as you like, for example gym only, gym with cardio or 3 months, each with its own fee and length. You or your manager can also set a special price for one member. A member is on one plan at a time, and the shortest plan is a month: day passes aren't there today.",
      roman: "Ji haan. Jitne chahein plans bana lein, jaise sirf gym, gym aur cardio, ya 3 mahine ka plan, har ek ki apni fees. Kisi ek member ki special fees aap ya manager rakh sakte hain. Ek waqt mein member ek hi plan par hota hai, aur sab se chhota plan ek mahine ka hai: day pass abhi nahi hai.",
      ur: "جی ہاں۔ جتنے چاہیں پلان بنا لیں، جیسے صرف جم، جم اور کارڈیو، یا 3 مہینے کا پلان، ہر ایک کی اپنی فیس۔ کسی ایک ممبر کی خاص فیس آپ یا مینیجر رکھ سکتے ہیں۔ ایک وقت میں ممبر ایک ہی پلان پر ہوتا ہے، اور سب سے چھوٹا پلان ایک مہینے کا ہے: ایک دن کا پاس ابھی نہیں ہے۔",
    },
    links: ["dashboard"], next: ["raise", "admission", "family"],
    strong: [w("(?:\\d+|teen|chh?e|six|three) ?(?:months?|mahin\\w*) (?:ka |wala )?(?:plans?|packages?)|yearly|annual|saalana|(?:several|many|different|alag alag|alag|multiple) (?:plans?|packages?)|special (?:prices?|fees?)|(?:day|daily) (?:pass\\w*|fees?)|walk ?ins?|students?|quarterly|cardio|rozana"), /الگ الگ|خاص فیس|اسٹوڈنٹ|کارڈیو|روزانہ/g],
    weak: [w("students?|give|members?|packages?"), /پیکج|ممبر/g],
  },
  ladies: {
    ask: { en: "We have ladies' timing. Does that work?", roman: "Ladies timing ke liye kya hai?", ur: "لیڈیز ٹائمنگ کے لیے کیا ہے؟" },
    say: {
      en: "You can make a separate plan for ladies and note it on each member. But Nafaro can't limit the door by hour and has no time slots, so your staff still look after the timing. Trainers never see members' phone numbers.",
      roman: "Ladies ka alag plan bana sakte hain, aur har member par likha ho sakta hai. Lekin Nafaro door ko waqt ke hisaab se band nahi kar sakta aur time slots nahi hain, is liye timing ka khayal staff ko hi rakhna hoga. Trainers ko members ke phone number nahi dikhte.",
      ur: "خواتین کا الگ پلان بنا سکتے ہیں، اور ہر ممبر پر لکھا جا سکتا ہے۔ لیکن نفارو دروازے کو وقت کے حساب سے بند نہیں کر سکتا اور ٹائم سلاٹ نہیں ہیں، اس لیے ٹائمنگ کا خیال عملے کو ہی رکھنا ہوگا۔ ٹرینرز کو ممبرز کے فون نمبر نہیں دکھتے۔",
    },
    links: ["demo"], next: ["numbers", "plans", "door"],
    strong: [w("lad(?:y|ies)'?|wom[ae]n'?s?|females?|girls?|khawateen|aurat\\w*|timings?|time slots?|batch(?:es)?"), /خواتین|لیڈیز|لڑکی|ٹائمنگ|اوقات/g],
  },
  power: {
    ask: { en: "What about load-shedding?", roman: "Load-shedding mein kya hoga?", ur: "لوڈشیڈنگ میں کیا ہوگا؟" },
    say: {
      en: "Your records aren't on the gym's computer, so a power cut doesn't lose them. Open Nafaro on a phone with mobile data and carry on. The fingerprint machine and the router need electricity, so put them on a UPS. With no internet at all, write payments down and enter them when it's back.",
      roman: "Aap ka record gym ke computer mein nahi hota, is liye bijli jane se kuch gum nahi hota. Mobile data par phone se Nafaro khol kar kaam jaari rakhein. Fingerprint machine aur router ko bijli chahiye, inhein UPS par laga dein. Internet bilkul na ho to payment likh lein aur baad mein enter kar dein.",
      ur: "آپ کا ریکارڈ جم کے کمپیوٹر میں نہیں ہوتا، اس لیے بجلی جانے سے کچھ گم نہیں ہوتا۔ موبائل ڈیٹا پر فون سے نفارو کھول کر کام جاری رکھیں۔ فنگر پرنٹ مشین اور راؤٹر کو بجلی چاہیے، انہیں یو پی ایس پر لگا دیں۔ انٹرنیٹ بالکل نہ ہو تو ادائیگی لکھ لیں اور بعد میں درج کر دیں۔",
    },
    links: ["demo"], next: ["offline", "register", "door"],
    strong: [w("load ?shed\\w*|electricity|power (?:cuts?|failure|goes|outage)|bijli|light (?:chal[iae]|jati|jaye|na|nahi|gayi)|ups|generator"), /لوڈ ?شیڈنگ|بجلی|یو پی ایس|جنریٹر/g],
  },
  register: {
    ask: { en: "What if the register gets lost or nobody can read it?", roman: "Register gum ho jaye ya likhai samajh na aaye to?", ur: "رجسٹر گم ہو جائے یا لکھائی سمجھ نہ آئے تو؟" },
    say: {
      en: "With Nafaro the record isn't in one book. It's kept online, every payment has a date, a receipt number and the name of the person who took it, and you find a member by typing their name. You can download your own copy too. What is unclear in the old register has to be sorted out once, when you bring it across.",
      roman: "Nafaro mein record ek kitab mein band nahi hota, online rehta hai. Har payment ki tareekh, receipt number aur lene wale ka naam hota hai, aur naam likhte hi member mil jata hai. Apni copy bhi download kar sakte hain. Purane register mein jo saaf nahi, woh laate waqt ek dafa theek karna hoga.",
      ur: "نفارو میں ریکارڈ ایک کتاب میں بند نہیں ہوتا، آن لائن رہتا ہے۔ ہر ادائیگی کی تاریخ، رسید نمبر اور لینے والے کا نام ہوتا ہے، اور نام لکھتے ہی ممبر مل جاتا ہے۔ اپنی کاپی بھی ڈاؤن لوڈ کر سکتے ہیں۔ پرانے رجسٹر میں جو صاف نہیں، وہ لاتے وقت ایک بار درست کرنا ہوگا۔",
    },
    links: ["dashboard"], next: ["import", "security", "excel"],
    strong: [w("(?:gets? |got |is |was )?(?:lost|torn|stolen|unclear)|gum (?:ho|gaya|jaye)\\w*|kho (?:gaya|jaye|jata)|phat (?:gaya|jaye)|samajh na(?:hi)?|handwriting|likhai|can(?:'?t| ?not)? read"), /گم ہو|کھو (?:گیا|جائے)|پھٹ|سمجھ ن|لکھائی/g],
    weak: [w("registers?|record"), /رجسٹر|ریکارڈ/g],
  },
  excel: {
    ask: { en: "Why not just use WhatsApp and Excel?", roman: "WhatsApp aur Excel se kaam chal raha hai, Nafaro kyun lein?", ur: "واٹس ایپ اور ایکسل سے کام چل رہا ہے، نفارو کیوں لیں؟" },
    say: {
      en: `If that works for you, you may not need more. What it doesn't do is move each due date by itself, notice a receipt that was used before, show who took which cash, or stop a late member at the door. Nafaro does. Use it free for ${trialDays} days next to your sheet and compare.`,
      roman: `Us se kaam theek chal raha hai to shayad zaroorat na ho. Lekin Excel agli tareekh khud aage nahi karta, purani receipt nahi pakarta, yeh nahi batata ke cash kis ne liya, aur late member ko door par nahi rokta. Nafaro yeh karta hai. ${trialDays} din free chala kar apni sheet se compare kar lein.`,
      ur: `اس سے کام ٹھیک چل رہا ہے تو شاید ضرورت نہ ہو۔ لیکن ایکسل اگلی تاریخ خود آگے نہیں کرتا، پرانی رسید نہیں پکڑتا، یہ نہیں بتاتا کہ کیش کس نے لیا، اور لیٹ ممبر کو دروازے پر نہیں روکتا۔ نفارو یہ کرتا ہے۔ ${trialDays} دن مفت چلا کر اپنی شیٹ سے موازنہ کر لیں۔`,
    },
    links: ["how", "demo"], next: ["small", "import", "cash"],
    strong: [w("why (?:not|should|do i|would)|(?:nafaro|software|system|app) kyun|kyun (?:loon|lun|lein|chahiye)|kya zaroorat|kaam chal raha|(?:excel|whatsapp|register) (?:is enough|kaafi|kafi)"), /کیوں|کیا ضرورت|کام چل رہا|کافی ہے/g],
    weak: [w("excel|whats ?app|register|just"), /ایکسل|واٹس ?ایپ|رجسٹر/g],
  },
  small: {
    ask: { en: "Is it worth it for a small gym?", roman: "Chhote gym ke liye faida hai?", ur: "چھوٹے جم کے لیے فائدہ ہے؟" },
    say: {
      en: `Honestly, if you know every member and they all pay on time, a register may be enough. It starts to help when fees get forgotten, when staff take cash, or when you aren't there every day. Starter is made for gyms with up to ${starter.maxMembers} active members. Try the ${trialDays} free days with your own list and see.`,
      roman: `Sach yeh hai ke agar aap har member ko jaante hain aur sab waqt par fees dete hain, to register bhi kaafi ho sakta hai. Faida tab hai jab fees bhool jaye, cash staff leta ho, ya aap roz gym par na hon. Starter plan ${starter.maxMembers} active members tak ke gyms ke liye hai. ${trialDays} din free apni list ke saath chala kar dekh lein.`,
      ur: `سچ یہ ہے کہ اگر آپ ہر ممبر کو جانتے ہیں اور سب وقت پر فیس دیتے ہیں، تو رجسٹر بھی کافی ہو سکتا ہے۔ فائدہ تب ہے جب فیس بھول جائے، کیش عملہ لیتا ہو، یا آپ روز جم پر نہ ہوں۔ اسٹارٹر پلان ${starter.maxMembers} ایکٹو ممبرز تک کے جمز کے لیے ہے۔ ${trialDays} دن مفت اپنی فہرست کے ساتھ چلا کر دیکھ لیں۔`,
    },
    links: ["pricing", "demo"], next: ["price", "excel", "setupTime"],
    strong: [w("small(?:er)? gyms?|chh?ot[aei] (?:sa )?gym|worth(?: it)?|fa[iy]da|do i (?:really )?need|new gym|naya gym"), /چھوٹ[اے] (?:سا )?جم|فائدہ|نیا جم/g],
  },
  easy: {
    ask: { en: "My staff aren't good with computers. Will they manage?", roman: "Staff ko computer nahi aata, chala lenge?", ur: "عملے کو کمپیوٹر نہیں آتا، کیا چلا لیں گے؟" },
    say: {
      en: "It runs on an ordinary phone, and the daily work is three things: record a payment, send the ready messages, confirm a receipt. The screens are in English. Let your receptionist try it during the free days. On the free setup visit our team trains the front desk at your gym.",
      roman: "Yeh aam phone par chalta hai, aur roz ka kaam teen cheezein hain: payment record karna, tayyar messages bhejna, receipt confirm karna. Screens English mein hain. Free dinon mein apne receptionist se chala kar dekh lein. Free setup visit par hamari team gym aa kar front desk ko sikhati hai.",
      ur: "یہ عام فون پر چلتا ہے، اور روز کا کام تین چیزیں ہیں: ادائیگی درج کرنا، تیار میسج بھیجنا، رسید کی تصدیق کرنا۔ اسکرینیں انگریزی میں ہیں۔ مفت دنوں میں اپنے ریسیپشنسٹ سے چلا کر دیکھ لیں۔ مفت سیٹ اپ وزٹ پر ہماری ٹیم جم آ کر فرنٹ ڈیسک کو سکھاتی ہے۔",
    },
    links: ["film", "demo"], next: ["visit", "language", "staff"],
    strong: [w("good with (?:computers?|phones?|technology)|computer nahi (?:aata|aati|chala\\w*)|easy|difficult|hard to (?:use|learn)|mushkil|aasa+n|asaa?n|parh[ae] likh[ae]|(?:kaise )?seekh\\w*|learn"), /کمپیوٹر نہیں|مشکل|آسان|سیکھ|پڑھے لکھے/g],
    weak: [w("staff|computers?"), /عمل[ہے]|کمپیوٹر/g],
  },
  away: {
    ask: { en: "I'm not at the gym all day. Can I still see everything?", roman: "Owner gym par na ho to kaise pata chalega?", ur: "مالک جم پر نہ ہو تو کیسے پتہ چلے گا؟" },
    say: {
      en: "Yes. Sign in from your phone anywhere and you see fees, cash, check-ins and requests as they are now. When staff need a freeze or an exception they send a request, and you answer it from your phone. A summary is written for you every evening. There are no push alerts today, so you open Nafaro to look.",
      roman: "Apne phone se kahin se bhi login karein: fees, cash, check-ins aur requests usi waqt ki nazar aati hain. Staff ko freeze ya koi riayat chahiye ho to request bhejta hai, jawab aap phone se de dete hain. Har shaam aap ke liye summary likhi hoti hai. Phone par alert abhi nahi aata, Nafaro khol kar dekhna hota hai.",
      ur: "اپنے فون سے کہیں سے بھی لاگ اِن کریں: فیس، کیش، حاضری اور درخواستیں اسی وقت کی نظر آتی ہیں۔ عملے کو فریز یا کوئی چھوٹ چاہیے ہو تو درخواست بھیجتا ہے، جواب آپ فون سے دے دیتے ہیں۔ ہر شام آپ کے لیے خلاصہ لکھا ہوتا ہے۔ فون پر الرٹ ابھی نہیں آتا، نفارو کھول کر دیکھنا ہوتا ہے۔",
    },
    links: ["dashboard"], next: ["reports", "cash", "staff"],
    strong: [w("not (?:always )?(?:at|in) (?:the |my )?gym|gym (?:par |mein )?na(?:hi)? h[ou]\\w*|remote(?:ly)?|abroad|mulk se bahar|bahar (?:hota|hoon|hun|rehta)|from home|ghar (?:se|baith\\w*)|from anywhere|kahin se"), /جم پر ن|گھر (?:سے|بیٹھے)|ملک سے باہر|کہیں سے/g],
    weak: [w("owner|see|phone"), /مالک|پتہ/g],
  },
  compare: {
    ask: { en: "How is it different from other gym software?", roman: "Doosre gym software se kya farq hai?", ur: "دوسرے جم سافٹ ویئر سے کیا فرق ہے؟" },
    say: {
      en: "I won't judge other software, but these are good things to compare: fees in rupees and Raast, reminders in Urdu and Roman Urdu, checking payment screenshots, the fingerprint machine you already have, the price for your size, and getting your data out. Nafaro was built around these. Try both with your own members.",
      roman: "Doosre software ke baare mein yahan kuch nahi kahenge, lekin yeh cheezein zaroor compare karein: Raast aur rupay mein fees, Urdu aur Roman Urdu reminders, payment screenshot ka check, aap ki fingerprint machine, aap ke size ki price, aur apna data wapas lena. Nafaro inhi ke liye bana hai. Dono apne members ke saath chala kar dekh lein.",
      ur: "دوسرے سافٹ ویئر کے بارے میں یہاں کچھ نہیں کہیں گے، لیکن یہ چیزیں ضرور دیکھیں: راست اور روپے میں فیس، اردو اور رومن اردو یاد دہانی، ادائیگی کے اسکرین شاٹ کی جانچ، آپ کی فنگر پرنٹ مشین، آپ کے سائز کی قیمت، اور اپنا ڈیٹا واپس لینا۔ نفارو انہی کے لیے بنا ہے۔ دونوں اپنے ممبرز کے ساتھ چلا کر دیکھ لیں۔",
    },
    links: ["film", "demo"], next: ["excel", "price", "missing"],
    strong: [w("compar\\w*|differen(?:t|ce) (?:from|between)|better than|vs|versus|competitors?|other gym software|farq|behtar|doosre gym software|alternatives?"), /فرق|بہتر|مقابل/g],
  },
  switching: {
    ask: { en: "I already use another gym app. How do I switch?", roman: "Pehle se doosri app use kar rahe hain, Nafaro par kaise aayein?", ur: "پہلے سے دوسری ایپ استعمال کر رہے ہیں، نفارو پر کیسے آئیں؟" },
    say: {
      en: "Download your member list from the old app, save it as a CSV file and upload it. Due dates, plans, old balances and the numbers on your fingerprint machine can come along. Old payments and attendance don't, so keep a copy of those.",
      roman: "Purani app se members ki list download karein, CSV file bana kar Nafaro mein upload kar dein. Due dates, plans, purana baqaya aur fingerprint machine wale number saath aa sakte hain. Purani payments aur attendance nahi aati, is liye un ki copy apne paas rakhein.",
      ur: "پرانی ایپ سے ممبرز کی فہرست ڈاؤن لوڈ کریں، CSV فائل بنا کر نفارو میں اپ لوڈ کر دیں۔ فیس کی تاریخیں، پلان، پرانا بقایا اور فنگر پرنٹ مشین والے نمبر ساتھ آ سکتے ہیں۔ پرانی ادائیگیاں اور حاضری نہیں آتیں، اس لیے ان کی کاپی اپنے پاس رکھیں۔",
    },
    links: ["demo"], next: ["import", "setupTime", "leave"],
    strong: [w("switch(?:ing)?|(?:another|other|old|different|doosr[iae]|dusr[iae]|purani) (?:\\w+ )?(?:apps?|software|system|program)|already (?:use|using)|pehle se"), /دوسر[یا] (?:ایپ|سافٹ ویئر|سسٹم)|پرانی ایپ|پہلے سے/g],
    weak: [w("apps?|software"), /ایپ(?!س)/g],
  },
  tax: {
    ask: { en: "Does it make tax invoices or track expenses?", roman: "Kya tax invoice ya kharche ka hisaab bhi hota hai?", ur: "کیا ٹیکس انوائس یا اخراجات کا حساب بھی ہوتا ہے؟" },
    say: {
      en: "No. Nafaro gives numbered receipts and a payments file that your accountant can open in Excel. It doesn't make tax invoices, file anything with the FBR, or keep your rent, salaries and other expenses.",
      roman: "Nahi. Nafaro number wali receipts deta hai aur payments ki file jo aap ka accountant Excel mein khol sakta hai. Tax invoice, FBR ki filing, rent, salary aur doosre kharche is mein nahi hain.",
      ur: "نہیں۔ نفارو نمبر والی رسیدیں دیتا ہے اور ادائیگیوں کی فائل جو آپ کا اکاؤنٹنٹ ایکسل میں کھول سکتا ہے۔ ٹیکس انوائس، ایف بی آر کی فائلنگ، کرایہ، تنخواہ اور دوسرے اخراجات اس میں نہیں ہیں۔",
    },
    links: ["demo"], next: ["reports", "cash", "missing"],
    strong: [w("tax(?:es)?|fbr|gst|ntn|accountant|accounting|expenses?|kharch[aeo]\\w*|salar(?:y|ies)|tankhwa\\w*|profit"), /ٹیکس|ایف بی آر|تنخواہ|اخراجات|خرچ[ےہ]/g],
    weak: [w("invoices?|hisaa?b"), /انوائس|حساب/g],
  },
  numbers: {
    ask: { en: "Who can see my members' phone numbers?", roman: "Members ke number kaun dekh sakta hai?", ur: "ممبرز کے نمبر کون دیکھ سکتا ہے؟" },
    say: {
      en: "You, your manager and your receptionist. Trainers see only their own clients, without phone numbers or fees, and only you and your manager can download the list. We don't ask for CNIC numbers, fingerprints stay on your machine, and we don't sell anyone's data.",
      roman: "Aap, aap ka manager aur receptionist. Trainer ko sirf apne clients dikhte hain, phone number aur fees ke baghair, aur poori list sirf aap aur manager download kar sakte hain. Hum CNIC nahi maangte, fingerprints aap ki machine par hi rehte hain, aur hum kisi ka data nahi bechte.",
      ur: "آپ، آپ کا مینیجر اور ریسیپشنسٹ۔ ٹرینر کو صرف اپنے کلائنٹس دکھتے ہیں، فون نمبر اور فیس کے بغیر، اور پوری فہرست صرف آپ اور مینیجر ڈاؤن لوڈ کر سکتے ہیں۔ ہم شناختی کارڈ نمبر نہیں مانگتے، انگلیوں کے نشان آپ کی مشین پر ہی رہتے ہیں، اور ہم کسی کا ڈیٹا نہیں بیچتے۔",
    },
    links: ["security"], next: ["security", "staff", "ladies"],
    strong: [w("(?:phone|mobile|members?'?|women'?s) numbers|cnic|shanakhti|who (?:can |else )?sees?|kaun (?:kaun )?dekh\\w*"), /نمبر کون|کون دیکھ|شناختی/g],
    weak: [w("members?|number"), /ممبر|نمبر/g],
  },
  broadcast: {
    ask: { en: "Can I message all members at once?", roman: "Kya sab members ko ek saath message bhej sakte hain?", ur: "کیا سب ممبرز کو ایک ساتھ میسج بھیج سکتے ہیں؟" },
    say: {
      en: `Not today. Nafaro writes fee reminders and receipts, ${auto ? "and has" : "staff send them one by one with a tap, and there are"} no announcements or offers to everybody at once. For that, a WhatsApp broadcast from the gym's phone still works.`,
      roman: `Abhi nahi. Nafaro sirf fees ke reminders aur receipts likhta hai${auto ? "" : ", aur staff har message ek tap se bhejta hai"}. Sab ko ek saath elaan ya offer bhejna is mein nahi hai. Us ke liye gym ke phone se WhatsApp broadcast kar sakte hain.`,
      ur: `ابھی نہیں۔ نفارو صرف فیس کی یاد دہانی اور رسیدیں لکھتا ہے${auto ? "" : "، اور عملہ ہر میسج ایک ٹیپ سے بھیجتا ہے"}۔ سب کو ایک ساتھ اعلان یا آفر بھیجنا اس میں نہیں ہے۔ اس کے لیے جم کے فون سے واٹس ایپ براڈکاسٹ کر سکتے ہیں۔`,
    },
    links: ["how"], next: ["reminders", "language", "missing"],
    strong: [w("(?:all|everyone|everybody|sab) (?:my |the )?(?:members? )?(?:ko )?(?:ek saath|at once|together)|announce\\w*|elaan|broadcast\\w*|bulk|birthday\\w*"), /ایک ساتھ|اعلان|براڈکاسٹ/g],
    weak: [w("messages?|send|bhej\\w*|all|sab"), /میسج|پیغام|بھیج|سب/g],
  },
  missing: {
    ask: { en: "What can't Nafaro do today?", roman: "Nafaro mein abhi kya nahi hai?", ur: "نفارو میں ابھی کیا نہیں ہے؟" },
    say: {
      en: `Expenses and salaries, supplement sales and stock, class booking, member photos and an app for members aren't there today${auto ? "" : ", and WhatsApp messages still need a press of send"}. AI agents inside the dashboard are what we're building next, without a date. If one of these decides it for you, tell our team under Book a demo.`,
      roman: `Kharche aur salary, supplements ka stock, class booking, members ki photo aur members ki apni app abhi nahi hai${auto ? "" : ", aur WhatsApp message par send staff ko dabana hota hai"}. Dashboard ke andar AI agents par aage kaam ho raha hai, tareekh abhi tay nahi. In mein se koi cheez aap ke liye zaroori hai to Book a demo mein hamari team ko bata dein.`,
      ur: `اخراجات اور تنخواہیں، سپلیمنٹ کا اسٹاک، کلاس بکنگ، ممبرز کی تصویر اور ممبرز کی اپنی ایپ ابھی نہیں ہے${auto ? "" : "، اور واٹس ایپ میسج پر بھیجنے کا بٹن عملے کو دبانا ہوتا ہے"}۔ ڈیش بورڈ کے اندر اے آئی ایجنٹس پر آگے کام ہو رہا ہے، تاریخ ابھی طے نہیں۔ ان میں سے کوئی چیز آپ کے لیے ضروری ہے تو Book a demo میں ہماری ٹیم کو بتا دیں۔`,
    },
    links: ["demo", "ai"], next: ["agents", "reminders", "tax"],
    strong: [w("photos?|tasveer\\w*|staff (?:ki )?(?:attendance|haa?zri)|missing|limitations?|what can'?t|what (?:doesn'?t|does it not)|inventory|stock|supplements?|class(?:es)? (?:booking|schedule)|lockers?|(?:abhi )?kya nahi(?: hai| karta)?|kami|coming soon|roadmap"), /کیا نہیں|کمی|تصویر|اسٹاک|سپلیمنٹ/g],
    weak: [w("nafaro|today|abhi"), /ابھی/g],
  },
  who: {
    ask: { en: "Who is behind Nafaro?", roman: "Nafaro kis ne banaya hai?", ur: "نفارو کس نے بنایا ہے؟" },
    say: {
      en: `${COMPANY.brand}, an ${COMPANY.role} in Lahore. Nafaro is new, and built for gyms in Pakistan. Write to ${COMPANY.email}, or book a demo and talk to the team. We're also on Instagram, Facebook, TikTok, YouTube, LinkedIn, X and Pinterest: the links are at the bottom of the page.`,
      roman: `${COMPANY.brand} ne, Lahore mein, as an ${COMPANY.role}. Nafaro naya hai aur Pakistan ke gyms ke liye bana hai. ${COMPANY.email} par likhein, ya demo book kar ke team se baat karein. Instagram, Facebook, TikTok, YouTube, LinkedIn, X aur Pinterest ke links page ke neeche hain.`,
      ur: `${COMPANY.brand} نے، لاہور میں، بطور اے آئی پروڈکٹ ڈویلپر۔ نفارو نیا ہے اور پاکستان کے جمز کے لیے بنا ہے۔ ${COMPANY.email} پر لکھیں، یا ڈیمو بک کر کے ٹیم سے بات کریں۔ انسٹاگرام، فیس بک، ٹک ٹاک، یوٹیوب، لنکڈ اِن، ایکس اور پنٹرسٹ کے لنک صفحے کے نیچے ہیں۔`,
    },
    links: ["demo"], next: ["demo", "price", "security"],
    strong: [w("who (?:is behind|made|makes|built|owns|runs)|company|kis ne ban\\w*|kis ki (?:company|app)|instagram|facebook|linkedin|tiktok|youtube|pinterest|social media|(?:which|how many|kitne|kaun ?se) gyms|customers in|reviews?"), /کس نے بنا|کمپنی|انسٹاگرام|فیس بک/g],
    weak: [w("nafaro"), /نفارو/g],
  },
  setupTime: {
    ask: { en: "How long does it take to get going?", roman: "Shuru karne mein kitna waqt lagta hai?", ur: "شروع کرنے میں کتنا وقت لگتا ہے؟" },
    say: {
      en: "It depends on your member list. A clean Excel sheet can go in on the first day. A paper register has to be typed first, by you or by us on the free setup visit. Add your plans and Raast ID, and you can record payments. Keep the old register beside it until the numbers match.",
      roman: "Yeh aap ki members ki list par hai. Saaf Excel sheet pehle hi din andar aa sakti hai. Kaghaz ka register pehle type karna hota hai, aap khud karein ya free setup visit par hum. Phir plans aur Raast ID daalein aur payments record karna shuru. Jab tak hisaab mil na jaye, purana register saath rakhein.",
      ur: "یہ آپ کی ممبرز کی فہرست پر ہے۔ صاف ایکسل شیٹ پہلے ہی دن اندر آ سکتی ہے۔ کاغذ کا رجسٹر پہلے ٹائپ کرنا ہوتا ہے، آپ خود کریں یا مفت سیٹ اپ وزٹ پر ہم۔ پھر پلان اور راست آئی ڈی ڈالیں اور ادائیگیاں درج کرنا شروع۔ جب تک حساب مل نہ جائے، پرانا رجسٹر ساتھ رکھیں۔",
    },
    links: ["demo"], next: ["import", "visit", "easy"],
    strong: [w("how long|how (?:much time|soon|fast|quickly)|kitn[aei] (?:waqt|time|din|der)"), /کتنا (?:وقت|ٹائم)|کتن[ےی] (?:دن|دیر)/g],
  },
  demo: {
    ask: { en: "What happens in a demo?", roman: "Demo mein kya hota hai?", ur: "ڈیمو میں کیا ہوتا ہے؟" },
    say: {
      en: `Our team shows you around the dashboard, answers your questions and, if you like it, starts your ${trialDays} free days. Fill in the Book a demo form and we'll get back to you by phone or email to agree a time. It helps to know your number of active members and the model of your fingerprint machine.`,
      roman: `Hamari team aap ko dashboard dikhati hai, sawalon ke jawab deti hai, aur pasand aaye to aap ke ${trialDays} free din shuru kar deti hai. Book a demo ka form bhar dein, hum phone ya email par time tay kar lenge. Active members ki tadaad aur fingerprint machine ka model pata ho to acha hai.`,
      ur: `ہماری ٹیم آپ کو ڈیش بورڈ دکھاتی ہے، سوالوں کے جواب دیتی ہے، اور پسند آئے تو آپ کے ${trialDays} مفت دن شروع کر دیتی ہے۔ Book a demo کا فارم بھر دیں، ہم فون یا ای میل پر وقت طے کر لیں گے۔ ایکٹو ممبرز کی تعداد اور فنگر پرنٹ مشین کا ماڈل پتہ ہو تو اچھا ہے۔`,
    },
    links: ["demo", "film"], next: ["trial", "price", "setupTime"],
    strong: [w("demos?|show me|get(?:ting)? started|how (?:do|can) i (?:start|begin|sign ?up|join|buy)|(?:want to|like to) (?:buy|start|try)|interested|khar[ei]+dna|buy it|sign ?up|(?:kaise|kese) (?:shuru|start|lein|kharid\\w*)|shuru kaise|account bana\\w*"), /ڈیمو|کیسے (?:شروع|لیں|خرید)|شروع کیسے|اکاؤنٹ بنا/g],
  },
} satisfies Record<string, TopicDef>;
