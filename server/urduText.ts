export const URDU_STOPWORDS = new Set([
  "کا",
  "کے",
  "کی",
  "کو",
  "میں",
  "سے",
  "پر",
  "اور",
  "یا",
  "ہے",
  "ہیں",
  "تھا",
  "تھی",
  "تھے",
  "ہو",
  "ہوا",
  "ہوئی",
  "ہوئے",
  "ہوتا",
  "ہوتی",
  "ہوتے",
  "کر",
  "کرنا",
  "کرنے",
  "کیا",
  "کرتا",
  "کرتی",
  "کرتے",
  "گیا",
  "گئی",
  "گئے",
  "اس",
  "اُس",
  "ان",
  "اُن",
  "یہ",
  "وہ",
  "جو",
  "جس",
  "جن",
  "تو",
  "بھی",
  "نہ",
  "نہیں",
  "اگر",
  "مگر",
  "لیکن",
  "کہ",
  "یعنی",
  "مثلا",
  "وغیرہ",
  "سب",
  "ایک",
  "دو",
  "تین",
  "چار",
  "پانچ",
  "مسئلہ",
  "عقیدہ",
  "بیان",
  "احکام",
  "کیوں",
  "کیسے",
  "کب",
  "کتنے",
  "کتنی",
  "کتنا",
  "کون",
  "بتائیں",
  "بتاؤ",
  "بارے",
  "متعلق",
  "کسے",
  "کہتے",
  "کس",
  "والا",
  "والی",
  "والے",
  "لیے",
  "لئے",
  "پاس",
  "اپنا",
  "اپنی",
  "اپنے",
  "طرح",
  "جائے",
  "جائےگا",
  "پڑھیں",
  "پڑھنا",
  "کریں",
  "ہوگا",
  "ہوگی",
  "ہونگے",
  "ہوں",
  "چاہیے",
  "سکتا",
  "سکتی",
  "سکتے",
  "شروع",
  "اج",
  "کل",
]);

export const STEM_EQUIVALENTS: Record<string, string[]> = {
  فرایض: ["فرض", "فرایض", "فرضیت", "ارکان"],
  فرض: ["فرایض", "فرضیت", "ارکان", "رکن"],
  فرضیت: ["فرض", "فرایض"],
  ارکان: ["فرض", "فرایض", "رکن", "ارکان"],
  رکن: ["فرض", "فرایض", "ارکان", "رکن"],
  شرایط: ["شرط", "شرایط"],
  شرط: ["شرایط"],
  واجبات: ["واجب", "واجبات"],
  واجب: ["واجبات"],
  سنن: ["سنت", "سنن"],
  سنت: ["سنن", "سنتیں"],
  سنتیں: ["سنت", "سنن"],
  نوافل: ["نفل", "نوافل"],
  نفل: ["نوافل"],
  مکروہات: ["مکروہ", "مکروہات"],
  مکروہ: ["مکروہات"],
  مفسدات: ["فاسد", "مفسد", "ٹوٹ"],
  فاسد: ["مفسدات", "مفسد"],
  نواقض: ["ٹوٹ", "توڑ", "ناقض"],
  ٹوٹ: ["نواقض", "توڑ", "فاسد"],
  توڑ: ["نواقض", "ٹوٹ"],
  فضایل: ["فضیلت", "فضایل"],
  فضیلت: ["فضایل"],
  احکام: ["حکم", "احکام"],
  حکم: ["احکام"],
  اداب: ["ادب", "اداب"],
  اقسام: ["قسم", "اقسام"],
  علامات: ["علامت", "نشانی"],
  حقوق: ["حق", "حقوق"],
  ملایکہ: ["فرشت", "فرشتے", "ملایکہ"],
  فرشتے: ["ملایکہ", "فرشت"],
  قربانی: ["اضحیہ", "قربانی"],
  اضحیہ: ["قربانی"],
  روزہ: ["صوم", "روزہ", "روزے"],
  روزے: ["روزہ", "صوم"],
  نماز: ["صلو", "نماز", "نمازیں"],
  زکوہ: ["زکات", "زکوہ", "زکواہ"],
  زکات: ["زکوہ", "زکواہ"],
  جنایات: ["جنایت", "کفار"],
  نجاستوں: ["نجاست", "ناپاک"],
  نجاست: ["نجاستوں", "ناپاک"],
  کفارہ: ["کفار", "فدیہ"],
  وراثت: ["میراث", "ورثہ", "ترکہ"],
  میراث: ["وراثت", "ورثہ", "ترکہ"],
  طریقہ: ["طریق", "ارکان", "کیفیت"],
  سجدہ: ["سجد", "سجود"],
  سہو: ["سہو", "بھول"],
  مسافر: ["سفر", "قصر", "مسافر"],
  مریض: ["بیمار", "بیماری", "مریض"],
  جنازہ: ["میت", "تدفین", "کفن", "جنازہ"],
  میت: ["جنازہ", "کفن", "تدفین"],
  تیمم: ["مٹی", "پاک مٹی", "تیمم"],
  مسح: ["موزوں", "جبیرہ", "مسح"],
  شادی: ["نکاح", "شادی"],
  نکاح: ["شادی", "ایجاب", "قبول"],
  دودھ: ["رضاعت", "دودھ"],
  رضاعت: ["دودھ"],
  منت: ["نذر", "منت"],
  نذر: ["منت"],
  سود: ["ربا", "سود"],
  تحفہ: ["ہبہ", "تحفہ"],
  ہبہ: ["تحفہ", "بخشش"],
  کرایہ: ["اجارہ", "کرایہ"],
  گواہی: ["شہادت", "گواہ", "گواہی"],
  شہادت: ["گواہی", "گواہ"],
};

export function normalizeUrdu(input: string): string {
  return input
    .replace(/[\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[يیىئ]/g, "ی")
    .replace(/[كک]/g, "ک")
    .replace(/[ةۀہ]/g, "ہ")
    .replace(/ؤ/g, "و")
    .replace(/[0-9۰-۹،۔؟؛:!"'«»()\[\]{}*\-–—_/\\﴿﴾]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function cleanQuestionText(input: string): string {
  return input
    .replace(/[؟?!۔.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function unstickGluedUrdu(text: string): string {
  return text.replace(
    /(فرض|واجب|سنت|نفل|مکروہ|حرام|حلال|جائز|ناجائز|فاسد|باطل|صحیح|لازم|ضروری|پاک|ناپاک)(ہیں|ہے|ہوگا|ہوگی|نہیں)/g,
    "$1 $2"
  );
}

export function tokenizeUrdu(input: string): string[] {
  const norm = normalizeUrdu(input);
  if (!norm) return [];
  return norm
    .split(" ")
    .filter((w) => w.length >= 2 && !URDU_STOPWORDS.has(w));
}

export function expandTokenVariants(tokens: string[]): string[] {
  const out = new Set<string>();
  for (const t of tokens) {
    out.add(t);
    const alts = STEM_EQUIVALENTS[t];
    if (alts) {
      for (const a of alts) out.add(a);
    }
  }
  return Array.from(out);
}

/**
 * Bounded Damerau-Levenshtein-like distance for tolerating minor Urdu typos
 * and character swaps (e.g. وزو -> وضو, زکات -> زکوہ, شرایت -> شرایط).
 */
export function editDistance(a: string, b: string): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 2) return 3;
  const dp: number[][] = Array.from({ length: la + 1 }, () =>
    new Array<number>(lb + 1).fill(0)
  );
  for (let i = 0; i <= la; i++) dp[i][0] = i;
  for (let j = 0; j <= lb; j++) dp[0][j] = j;

  for (let i = 1; i <= la; i++) {
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[la][lb];
}

export function isFuzzyTokenMatch(queryToken: string, candidateToken: string): boolean {
  if (queryToken === candidateToken) return true;
  if (queryToken.length < 3 || candidateToken.length < 3) return false;
  if (
    candidateToken.includes(queryToken) ||
    queryToken.includes(candidateToken)
  ) {
    return Math.min(queryToken.length, candidateToken.length) >= 3;
  }
  const maxDist = Math.min(queryToken.length, candidateToken.length) >= 5 ? 2 : 1;
  return editDistance(queryToken, candidateToken) <= maxDist;
}
