import fs from "fs";
import path from "path";
import { TOPICS, type BookTopic } from "./topics.ts";
import {
  expandTokenVariants,
  normalizeUrdu,
  tokenizeUrdu,
  unstickGluedUrdu,
} from "./urduText.ts";

export interface BaharTopicEntry extends BookTopic {
  normTitle: string;
  keywords: string[];
}

export interface BaharPassageEntry {
  id: number;
  topicId: number;
  hissa: number;
  heading: string;
  text: string;
}

const TOPIC_KEYWORDS_EXTRA: Record<number, string[]> = {
  1: ["توحید", "اللہ", "ایک", "وحدانیت", "شریک"],
  2: ["ذات", "اللہ", "واجب الوجود", "قدیم", "ازلی", "ابدی"],
  3: ["صفات", "کلام", "سمع", "بصر", "قدرت", "علم"],
  4: ["رسالت", "نبوت", "نبی", "رسول", "معجزہ", "ختم نبوت"],
  5: ["کتب", "آسمانی کتابیں", "تورات", "زبور", "انجیل", "قرآن"],
  6: ["ملائکہ", "فرشتے", "جبرائیل", "میکائیل", "اسرافیل", "عزرائیل"],
  7: ["جن", "جنات", "ابلیس", "شیاطین"],
  9: ["برزخ", "قبر", "منکر نکیر", "روح"],
  10: ["عذاب قبر", "قبر", "ثواب"],
  13: ["قیامت", "نشانی", "دجال", "مہدی", "یاجوج ماجوج", "عیسی"],
  16: ["ایمان", "اسلام", "تکفیر", "عقیدہ"],
  17: ["کفر", "شرک", "گمراہ", "مرتد"],
  27: ["وضو", "فرائض", "سنتیں", "مسح", "کلی", "ناک", "چہرہ", "ہاتھ", "پاؤں"],
  28: ["نواقض وضو", "وضو ٹوٹنا", "ٹوٹ", "خون", "نیند", "ہوا", "قے"],
  29: ["غسل", "فرائض", "سنتیں", "جنابت", "نہانا"],
  33: ["تیمم", "مٹی", "مسح", "پانی نہ ملنا"],
  34: ["موزوں", "جرابوں", "مسح", "خفین"],
  35: ["جبیرہ", "پٹی", "زخم", "مسح"],
  40: ["نجاست", "غلیظہ", "خفیفہ", "ناپاک", "پاک"],
  41: ["پاک", "طہارت", "دھونا", "نجاست"],
  44: ["نماز", "فرضیت", "پانچ وقت", "رکعت"],
  50: ["شرائط نماز", "شرایط", "طہارت", "ستر عورت", "استقبال قبلہ", "نیت", "وقت"],
  51: ["فرائض نماز", "ارکان نماز", "ارکان", "رکن", "تکبیر تحریمہ", "قیام", "قراءت", "رکوع", "سجدہ", "قعدہ اخیرہ"],
  52: ["واجبات نماز", "فاتحہ", "سورت", "تشہد", "وتر", "قنوت"],
  53: ["نماز کا طریقہ", "طریق", "پڑھنے کا طریقہ", "رکعت"],
  56: ["امامت", "امام", "مقتدی", "قراءت"],
  57: ["جماعت", "صف", "تکبیر اولی"],
  60: ["نماز فاسد", "نماز ٹوٹنا", "ہنسنا", "بات کرنا"],
  61: ["مکروہات نماز", "انگلیاں چٹخانا", "ادھر ادھر دیکھنا"],
  63: ["وتر", "دعائے قنوت", "تین رکعت"],
  66: ["تراویح", "بیس رکعت", "رمضان"],
  67: ["سجدہ سہو", "بھول", "واجب ترک"],
  68: ["سجدہ تلاوت", "آیت سجدہ"],
  69: ["قضا نماز", "فوت شدہ نماز", "فدیہ"],
  70: ["مسافر", "قصر", "سفر", "شرعی مسافت"],
  72: ["جمعہ", "خطبہ", "جمعہ کی نماز"],
  73: ["عید", "عیدین", "عید الفطر", "عید الاضحی", "تکبیرات"],
  78: ["جنازہ", "میت", "نماز جنازہ", "چوتھی تکبیر"],
  81: ["زکوۃ", "زکات", "فرضیت", "نصاب", "ڈھائی فیصد"],
  82: ["نصاب", "سونا", "چاندی", "ساڑھے سات تولہ", "ساڑھے باون تولہ"],
  83: ["مصارف زکوۃ", "مستحق", "فقیر", "مسکین"],
  84: ["صدقہ فطر", "فطرانہ", "عید الفطر"],
  86: ["روزہ", "رمضان", "صوم", "سحری", "افطار"],
  90: ["مفسدات روزہ", "روزہ ٹوٹنا", "کھانا پینا", "قضا", "کفارہ"],
  91: ["کفارہ", "ساٹھ مسکین", "ساٹھ روزے"],
  92: ["اعتکاف", "مسجد", "آخری عشرہ"],
  93: ["حج", "بیت اللہ", "مکہ", "استطاعت"],
  113: ["نکاح", "شادی", "گواہ", "ایجاب و قبول"],
  120: ["مہر", "حق مہر", "مہر مثل"],
  124: ["حقوق زوجین", "شوہر", "بیوی"],
  125: ["طلاق", "تین طلاق", "بائن", "رجعی"],
  141: ["عدت", "طلاق کی عدت", "وفات کی عدت", "چار ماہ دس دن"],
  188: ["سود", "ربا", "قرض"],
  226: ["قربانی", "اضحیہ", "بکرا", "گائے", "اونٹ", "ذبح"],
  227: ["عقیقہ", "بچہ", "بال منڈوانا"],
  294: ["وراثت", "میراث", "ترکہ", "حصے"],
};

function enrichTopic(t: BookTopic): BaharTopicEntry {
  const normTitle = normalizeUrdu(t.title);
  const titleTokens = tokenizeUrdu(t.title);
  const extras = (TOPIC_KEYWORDS_EXTRA[t.id] ?? []).flatMap((item) =>
    tokenizeUrdu(item)
  );
  const expanded = expandTokenVariants([...titleTokens, ...extras]);
  return {
    id: t.id,
    title: t.title,
    hissa: t.hissa,
    normTitle,
    keywords: Array.from(new Set(expanded)),
  };
}

function cleanBookRaw(raw: string): string {
  const normalized = raw
    .replace(/===\s*صفحہ\s*[\d۰-۹]+\s*===/g, "\n")
    .replace(/\bNO page number\b/gi, "\n")
    .replace(/\r\n/g, "\n");
  return unstickGluedUrdu(normalized);
}

function hasWholeWords(haystackNorm: string, needleNorm: string): boolean {
  const hayTokens = new Set(haystackNorm.split(" ").filter(Boolean));
  const needleTokens = needleNorm.split(" ").filter(Boolean);
  if (needleTokens.length === 0) return false;
  return needleTokens.every((nt) => hayTokens.has(nt));
}

function detectTopicHeadingMatch(
  rawLine: string,
  lineNorm: string,
  currentTopic: BaharTopicEntry,
  enrichedTopics: BaharTopicEntry[]
): BaharTopicEntry | null {
  if (!lineNorm || lineNorm.length > 75) return null;
  if (/^[۰-۹0-9]+\s*[۔.)]/.test(rawLine)) return null;
  if (rawLine.endsWith("۔") && lineNorm.split(" ").length <= 2) return null;

  let best: BaharTopicEntry | null = null;
  let bestScore = 0;

  for (const t of enrichedTopics) {
    // Keep sequential volume progression: never jump more than 2 volumes forward or far backward
    if (t.hissa + 1 < currentTopic.hissa) continue;
    if (t.hissa > currentTopic.hissa + 2) continue;

    const cleanTitle = t.normTitle
      .replace(/ کا بیان$| کی فرضیت$| کی فضیلت$/g, "")
      .trim();

    if (lineNorm === t.normTitle) {
      return t;
    }

    if (
      (lineNorm.endsWith("کا بیان") ||
        lineNorm.endsWith("کی فرضیت") ||
        lineNorm.endsWith("کی فضیلت") ||
        lineNorm.endsWith("کی شرایط") ||
        lineNorm.endsWith("کے فرایض") ||
        lineNorm.endsWith("کے واجبات") ||
        lineNorm.endsWith("کے احکام") ||
        lineNorm.endsWith("کے اداب") ||
        lineNorm.endsWith("کی اقسام") ||
        lineNorm.startsWith("عقاید متعلقہ")) &&
      cleanTitle.length >= 3 &&
      hasWholeWords(lineNorm, cleanTitle)
    ) {
      const score = cleanTitle.length * 2 - Math.abs(t.hissa - currentTopic.hissa);
      if (score > bestScore) {
        bestScore = score;
        best = t;
      }
    }
  }

  return best;
}

function inferTopicForText(
  text: string,
  fallbackTopic: BaharTopicEntry,
  enrichedTopics: BaharTopicEntry[]
): BaharTopicEntry {
  const tokens = new Set(tokenizeUrdu(text.slice(0, 260)));
  if (tokens.size === 0) return fallbackTopic;

  let best = fallbackTopic;
  let bestScore = 0;

  for (const t of enrichedTopics) {
    if (Math.abs(t.hissa - fallbackTopic.hissa) > 1) continue;
    let hits = 0;
    for (const kw of t.keywords) {
      if (tokens.has(kw)) hits++;
    }
    if (hits > bestScore && hits >= 2) {
      bestScore = hits;
      best = t;
    }
  }
  return best;
}

export function buildBaharDataFromText(rawBookText: string): {
  topics: BaharTopicEntry[];
  passages: BaharPassageEntry[];
} {
  const enrichedTopics = TOPICS.map(enrichTopic);
  const cleaned = cleanBookRaw(rawBookText);
  const lines = cleaned.split("\n");

  let currentTopic: BaharTopicEntry = enrichedTopics[0];
  let currentHeading = currentTopic.title;
  let buffer = "";

  const rawPassages: Array<{
    topicId: number;
    hissa: number;
    heading: string;
    text: string;
  }> = [];

  const flushBuffer = () => {
    const trimmed = buffer.trim();
    if (!trimmed || trimmed.length < 30) {
      buffer = "";
      return;
    }
    const inferred = inferTopicForText(trimmed, currentTopic, enrichedTopics);
    rawPassages.push({
      topicId: inferred.id,
      hissa: inferred.hissa,
      heading: currentHeading,
      text: trimmed,
    });
    buffer = "";
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed.length <= 75) {
      const lineNorm = normalizeUrdu(trimmed);
      const matchedTopic = detectTopicHeadingMatch(
        trimmed,
        lineNorm,
        currentTopic,
        enrichedTopics
      );
      if (matchedTopic) {
        if (buffer.trim().length >= 220) {
          flushBuffer();
        }
        currentTopic = matchedTopic;
        currentHeading = trimmed;
      }
    }

    const startsNewMasla =
      /^(مسئلہ|عقیدہ|فائدہ|تنبیہ|قاعدہ)\s*[(\[۰-۹0-9:]/.test(trimmed);

    if (
      (startsNewMasla && buffer.length >= 450) ||
      (buffer.length + trimmed.length + 1 > 1050 && buffer.length >= 350)
    ) {
      flushBuffer();
      buffer = trimmed;
    } else {
      buffer = buffer ? `${buffer}\n${trimmed}` : trimmed;
    }
  }
  flushBuffer();

  const passages: BaharPassageEntry[] = [];
  for (const item of rawPassages) {
    if (item.text.length <= 1500) {
      passages.push({
        id: passages.length,
        ...item,
      });
      continue;
    }

    const sentences = item.text.split("۔");
    let sub = "";
    for (const s of sentences) {
      const piece = s.trim();
      if (!piece) continue;
      if (sub.length + piece.length > 1050 && sub.length >= 280) {
        passages.push({
          id: passages.length,
          topicId: item.topicId,
          hissa: item.hissa,
          heading: item.heading,
          text: `${sub}۔`,
        });
        sub = piece;
      } else {
        sub = sub ? `${sub}۔ ${piece}` : piece;
      }
    }
    if (sub.trim()) {
      passages.push({
        id: passages.length,
        topicId: item.topicId,
        hissa: item.hissa,
        heading: item.heading,
        text: sub,
      });
    }
  }

  return { topics: enrichedTopics, passages };
}

export function writeBaharDataJsFile(
  rawBookText: string,
  targetPath = path.resolve(process.cwd(), "bahar-e-shariat-data.js")
): { topicCount: number; passageCount: number } {
  const { topics, passages } = buildBaharDataFromText(rawBookText);
  const content = [
    "// Auto-generated local jurisprudence dataset for offline zero-API lookup",
    `export const BAHAR_E_SHARIAT_TOPICS = ${JSON.stringify(topics)};`,
    `export const BAHAR_E_SHARIAT_PASSAGES = ${JSON.stringify(passages)};`,
    "",
  ].join("\n");

  fs.writeFileSync(targetPath, content, "utf8");
  return { topicCount: topics.length, passageCount: passages.length };
}
