import type { SpokenExpense } from "@workspace/api-client-react";

/**
 * Works out expenses from speech without an AI service. It handles plain lists
 * like "বাজার ৫০০ টাকা রিকশা ৬০ টাকা" and is the fallback for when the AI can't
 * be reached, so the person can still finish; they check every row either way.
 */

/** One form for letters like য় that have two encodings. */
const clean = (text: string) => text.normalize("NFC").toLowerCase();
const words = (list: string) => clean(list).trim().split(/\s+/);

// 1 to 99 in order
const COUNT_WORDS = words(`
  এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ
  এগারো বারো তেরো চৌদ্দ পনেরো ষোলো সতেরো আঠারো উনিশ বিশ
  একুশ বাইশ তেইশ চব্বিশ পঁচিশ ছাব্বিশ সাতাশ আটাশ ঊনত্রিশ ত্রিশ
  একত্রিশ বত্রিশ তেত্রিশ চৌত্রিশ পঁয়ত্রিশ ছত্রিশ সাঁইত্রিশ আটত্রিশ ঊনচল্লিশ চল্লিশ
  একচল্লিশ বিয়াল্লিশ তেতাল্লিশ চুয়াল্লিশ পঁয়তাল্লিশ ছেচল্লিশ সাতচল্লিশ আটচল্লিশ ঊনপঞ্চাশ পঞ্চাশ
  একান্ন বায়ান্ন তিপ্পান্ন চুয়ান্ন পঞ্চান্ন ছাপ্পান্ন সাতান্ন আটান্ন ঊনষাট ষাট
  একষট্টি বাষট্টি তেষট্টি চৌষট্টি পঁয়ষট্টি ছেষট্টি সাতষট্টি আটষট্টি ঊনসত্তর সত্তর
  একাত্তর বাহাত্তর তিয়াত্তর চুয়াত্তর পঁচাত্তর ছিয়াত্তর সাতাত্তর আটাত্তর ঊনআশি আশি
  একাশি বিরাশি তিরাশি চুরাশি পঁচাশি ছিয়াশি সাতাশি আটাশি ঊননব্বই নব্বই
  একানব্বই বিরানব্বই তিরানব্বই চুরানব্বই পঁচানব্বই ছিয়ানব্বই সাতানব্বই আটানব্বই নিরানব্বই
`);
const NUMBERS = new Map<string, number>([
  ...COUNT_WORDS.map((word, i): [string, number] => [word, i + 1]),
  ...(
    [["দু", 2], ["পাচ", 5], ["ছ", 6], ["পনের", 15], ["ষোল", 16], ["তিরিশ", 30], ["পঁচিশ", 25], ["দেড়", 1.5], ["আড়াই", 2.5]] as const
  ).map(([word, n]): [string, number] => [clean(word), n]),
]);
const SCALES = new Map<string, number>(
  (
    [["শ", 100], ["শো", 100], ["শত", 100], ["হাজার", 1000], ["লাখ", 100_000], ["লক্ষ", 100_000],
     ["hundred", 100], ["thousand", 1000], ["lakh", 100_000]] as const
  ).map(([word, n]) => [clean(word), n]),
);

const CURRENCY = new Set(words("টাকা টাকার টাকায় টাকাই টাকাতে টাকাটা টকা ৳ taka takar tk bdt"));
const JOINERS = new Set(words("আর এবং ও তারপর তারপরে এরপর and then plus"));
/** A number before one of these is a quantity, not a price. */
const UNITS = new Set(
  words(`কেজি কিলো গ্রাম লিটার মিলি পিস পিছ টা টি টার খানা হালি ডজন জন জনের প্যাকেট বোতল কাপ প্লেট বার দিন
    তারিখ তারিখে ঘণ্টা মিনিট মাস মাসের kg kilo gram grams g litre liter litres liters pcs piece pieces
    dozen pack packs packet bottle bottles cup cups plate plates people person days day hours minutes am pm`),
);
/** Said around a purchase, but not part of what was bought. */
const FILLERS = new Set(
  words(`আজ আজকে আজকের গতকাল গতকালকে গতকালকের কাল কালকে পরশু পরশুদিন আমি আমার আমরা একটা একটি কিছু মোট মাত্র
    কিনছি কিনেছি কিনলাম কিনসি কেনা কিনে করছি করেছি করলাম করসি খরচ হয়েছে হইছে হলো হল দিয়ে দিয়েছি দিছি দিলাম দিয়া
    লাগছে লেগেছে লাগলো গেছে গেল নিছি নিয়েছি নিলাম খেয়েছি খাইছি খেলাম জন্য বাবদ মতো মত
    i we my a an the some bought buy purchased got spent spend paid pay cost costs for on of at in was is
    today yesterday worth total`),
);
const YESTERDAY = new Set(words("গতকাল গতকালকে গতকালকের কাল কালকে yesterday"));
const DAY_BEFORE = new Set(words("পরশু পরশুদিন"));
const TODAY = new Set(words("আজ আজকে আজকের today"));

interface Topic {
  /** Category names this topic may go by. */
  names: string[];
  keywords: string[];
}
const TOPICS: Topic[] = [
  {
    names: words("transport travel যাতায়াত transportation"),
    keywords: words(`রিকশা রিক্সা রিকসা সিএনজি বাস ট্রেন ভাড়া উবার পাঠাও মেট্রো অটো তেলপাম্প পেট্রোল অকটেন
      rickshaw cng bus train uber pathao metro fare taxi petrol fuel`),
  },
  {
    names: words("utilities utility bills বিল"),
    keywords: words(`বিদ্যুৎ কারেন্ট গ্যাস পানির ইন্টারনেট ওয়াইফাই রিচার্জ মোবাইল বিল
      electricity gas internet wifi recharge bill`),
  },
  {
    names: words("health medical স্বাস্থ্য চিকিৎসা"),
    keywords: words("ওষুধ ঔষধ ডাক্তার হাসপাতাল টেস্ট medicine doctor hospital pharmacy"),
  },
  {
    names: words("food খাবার খাওয়া dining"),
    keywords: words(`চা কফি নাস্তা খাবার লাঞ্চ ডিনার বার্গার পিজ্জা বিরিয়ানি সিঙ্গারা রেস্টুরেন্ট হোটেল
      tea coffee breakfast lunch dinner snack snacks burger pizza biryani restaurant food`),
  },
  {
    names: words("bazar bazaar groceries grocery বাজার"),
    keywords: words(`বাজার চাল ডাল মাছ মাংস মুরগি গরু সবজি শাক আলু পেঁয়াজ পিয়াজ রসুন আদা মরিচ তেল ডিম দুধ চিনি লবণ আটা ফল
      bazar grocery groceries rice fish meat chicken beef vegetable vegetables potato potatoes onion onions oil egg eggs milk sugar fruit`),
  },
];
/** Endings Bangla adds to a noun, so বাজারের still matches বাজার but চাল never matches চা. */
const ENDINGS = new Set(["", ...words("র ের এর ে য় তে টা টি গুলা গুলো")]);

const matches = (word: string, keyword: string) =>
  word.startsWith(keyword) && ENDINGS.has(word.slice(keyword.length));

function categoryFor(title: string, categories: string[]): string {
  const said = clean(title).split(/\s+/);
  const named = categories.find((name) => said.includes(clean(name)));
  if (named) return named;
  for (const topic of TOPICS) {
    if (!said.some((word) => topic.keywords.some((keyword) => matches(word, keyword)))) continue;
    const category = categories.find((name) =>
      clean(name).split(/\W+(?=\w)|\s+/).some((part) => topic.names.includes(part)),
    );
    if (category) return category;
  }
  return "";
}

type Token = { word: string } | { price: number } | { stop: true };

/** "৫০০", "1,200.50", "৫০০টাকা" or "২৫০৳". */
const DIGITS = /^৳?(\d+(?:\.\d+)?)(.*)$/;

function tokenize(text: string): Token[] {
  const parts = text
    .normalize("NFC")
    .replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6))
    .replace(/(\d),(?=\d)/g, "$1")
    .replace(/৳\s+(?=\d)/g, "৳")
    .replace(/\.(?!\d)|[,;।!?\n]/g, " | ")
    .replace(/-/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const found: ({ word: string } | { number: number; marked: boolean } | { stop: true })[] = [];

  for (let i = 0; i < parts.length; ) {
    const part = clean(parts[i]);
    if (part === "|") {
      found.push({ stop: true });
      i += 1;
      continue;
    }

    // Read as many number words as belong together: "এক হাজার দুইশো পঞ্চাশ"
    let total = 0;
    let current: number | null = null;
    let suffix = "";
    let marked = false;
    let next = i;
    while (next < parts.length && suffix === "") {
      const word = clean(parts[next]);
      const digits = DIGITS.exec(word);
      const scale = SCALES.get(word);
      const joined = [...SCALES].find(([name]) => word.endsWith(name) && NUMBERS.has(word.slice(0, -name.length)));
      const plain = NUMBERS.get(word);
      if (digits && current === null) {
        current = Number(digits[1]);
        marked ||= word.startsWith("৳");
        const ending = SCALES.get(digits[2]);
        if (ending) {
          total += current * ending;
          current = null;
        } else suffix = digits[2];
      } else if (scale && (current !== null || next === i)) {
        // "হাজার টাকা" alone means one thousand
        total += (current ?? 1) * scale;
        current = null;
      } else if (joined && current === null) {
        total += NUMBERS.get(word.slice(0, -joined[0].length))! * joined[1];
      } else if (plain !== undefined && current === null) {
        current = plain;
      } else break;
      next += 1;
    }

    if (next === i) {
      found.push({ word: parts[i] });
      i += 1;
      continue;
    }
    if (suffix === "" && next < parts.length && CURRENCY.has(clean(parts[next]))) {
      marked = true;
      next += 1;
    } else if (CURRENCY.has(suffix)) marked = true;

    const unitAfter = suffix !== "" ? !marked : next < parts.length && UNITS.has(clean(parts[next]));
    if (!marked && unitAfter) parts.slice(i, next).forEach((word) => found.push({ word }));
    else found.push({ number: total + (current ?? 0), marked });
    i = next;
  }

  // Once anything is said in taka, a bare number is not a price
  const anyMarked = found.some((token) => "marked" in token && token.marked);
  return found.map((token) =>
    "number" in token
      ? token.number > 0 && (token.marked || !anyMarked)
        ? { price: token.number }
        : { word: String(token.number) }
      : token,
  );
}

function shiftDay(day: string, by: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + by);
  return date.toISOString().slice(0, 10);
}

export function readWithoutAi(text: string, categories: string[], today: string): SpokenExpense[] {
  const items: SpokenExpense[] = [];
  let day = today;
  let said: string[] = [];
  let price: number | null = null;
  // "৫০ টাকার চা": the price came first, so the words after it belong to it
  let priceFirst = false;

  const isNoun = (word: string) => !FILLERS.has(clean(word)) && !JOINERS.has(clean(word));
  const finish = () => {
    if (price !== null) {
      while (said.length && JOINERS.has(clean(said[said.length - 1]))) said.pop();
      while (said.length && JOINERS.has(clean(said[0]))) said.shift();
      const title = said.join(" ").slice(0, 120);
      items.push({ title, amount: price, category: categoryFor(title, categories), day });
      said = [];
    }
    price = null;
    priceFirst = false;
  };

  for (const token of tokenize(text)) {
    if ("stop" in token) {
      finish();
    } else if ("price" in token) {
      finish();
      price = token.price;
      priceFirst = !said.some(isNoun);
      if (!priceFirst) finish();
    } else {
      const word = clean(token.word);
      if (JOINERS.has(word) && price !== null && said.some(isNoun)) finish();
      if (YESTERDAY.has(word)) day = shiftDay(today, -1);
      else if (DAY_BEFORE.has(word)) day = shiftDay(today, -2);
      else if (TODAY.has(word)) day = today;
      if (JOINERS.has(word) ? said.length > 0 : !FILLERS.has(word)) said.push(token.word);
    }
  }
  finish();
  // Something named last without a price still gets a row, unless it is only
  // closing words such as "that was all"
  if (said.some(isNoun)) {
    const title = said.join(" ").slice(0, 120);
    const category = categoryFor(title, categories);
    if (category || items.length === 0) items.push({ title, amount: null, category, day });
  }
  return items;
}
