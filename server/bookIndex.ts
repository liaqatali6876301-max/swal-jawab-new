import fs from "fs";
import path from "path";
import { TOPICS } from "./topics.ts";

const URDU_STOPWORDS = new Set([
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
  "بارے",
  "متعلق",
  "کسے",
  "کہتے",
  "کس",
]);

const STEM_EQUIVALENTS: Record<string, string[]> = {
  فرایض: ["فرض", "فرایض"],
  فرض: ["فرایض", "فرضیت"],
  فرضیت: ["فرض", "فرایض"],
  شرایط: ["شرط", "شرایط"],
  شرط: ["شرایط"],
  واجبات: ["واجب", "واجبات"],
  واجب: ["واجبات"],
  سنن: ["سنت", "سنن"],
  سنت: ["سنن"],
  نوافل: ["نفل", "نوافل"],
  نفل: ["نوافل"],
  مکروہات: ["مکروہ", "مکروہات"],
  مکروہ: ["مکروہات"],
  مفسدات: ["فاسد", "مفسد"],
  فاسد: ["مفسدات", "مفسد"],
  نواقض: ["ٹوٹ", "توڑ", "ناقض"],
  فضایل: ["فضیلت", "فضایل"],
  فضیلت: ["فضایل"],
  احکام: ["حکم", "احکام"],
  حکم: ["احکام"],
  اداب: ["ادب", "اداب"],
  اقسام: ["قسم", "اقسام"],
  علامات: ["علامت", "نشانی"],
  حقوق: ["حق", "حقوق"],
  ملایکہ: ["فرشت", "ملایکہ"],
  فرشتے: ["ملایکہ", "فرشت"],
  قربانی: ["اضحیہ", "قربانی"],
  روزہ: ["صوم", "روزہ"],
  نماز: ["صلو", "نماز"],
  جنایات: ["جنایت", "کفار"],
  نجاستوں: ["نجاست", "ناپاک"],
  نجاست: ["نجاستوں", "ناپاک"],
  کفارہ: ["کفار", "فدیہ"],
  وراثت: ["میراث", "ورثہ", "ترکہ"],
  میراث: ["وراثت", "ورثہ", "ترکہ"],
};

export function normalizeUrdu(input: string): string {
  return input
    .replace(/[\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[يیىئ]/g, "ی")
    .replace(/[كک]/g, "ک")
    .replace(/[ةۀہ]/g, "ہ")
    .replace(/ؤ/g, "و")
    .replace(/[0-9۰-۹،۔؟؛:!"'«»()\[\]{}*\-–—_/\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function cleanQuestionText(input: string): string {
  return input
    .replace(/[؟?!۔.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenizeUrdu(input: string): string[] {
  const norm = normalizeUrdu(input);
  if (!norm) return [];
  return norm
    .split(" ")
    .filter((w) => w.length >= 2 && !URDU_STOPWORDS.has(w));
}

function expandTokenVariants(tokens: string[]): string[] {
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

function prepareBookText(raw: string): string {
  // Keep Quranic verses, Hadith, and [حوالہ: ...] intact; only clean === صفحہ N === markers
  return raw
    .replace(/===\s*صفحہ\s*[\d۰-۹]+\s*===/g, "\n")
    .replace(/\r\n/g, "\n");
}

interface IndexedChunk {
  id: number;
  text: string;
  normText: string;
  headingNorm: string;
  length: number;
  tf: Map<string, number>;
}

const NORMALIZED_TOPIC_TITLES = TOPICS.map((t) => normalizeUrdu(t.title)).filter(
  (t) => t.length >= 3
);

function detectSectionHeading(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 75) return null;
  const norm = normalizeUrdu(trimmed);
  if (
    norm.endsWith("کا بیان") ||
    norm.endsWith("کی فرضیت") ||
    norm.endsWith("کی شرایط") ||
    norm.endsWith("کے فرایض") ||
    norm.endsWith("کے واجبات") ||
    norm.endsWith("کے احکام") ||
    norm.endsWith("کے اداب") ||
    norm.endsWith("کی اقسام") ||
    norm.startsWith("عقاید متعلقہ") ||
    NORMALIZED_TOPIC_TITLES.includes(norm)
  ) {
    return norm;
  }
  return null;
}

class BookSearchIndex {
  private chunks: IndexedChunk[] = [];
  private invertedIndex = new Map<string, number[]>();
  private docFreq = new Map<string, number>();
  private avgDocLen = 1;
  private loaded = false;
  private activeSourceLabel = "builtin";

  private resolveBookPath(): string {
    const uploadedPath = path.resolve(
      process.cwd(),
      "server/data/uploaded_book.txt"
    );
    if (fs.existsSync(uploadedPath)) {
      this.activeSourceLabel = "uploaded";
      return uploadedPath;
    }
    this.activeSourceLabel = "builtin";
    return path.resolve(
      process.cwd(),
      "public/assets/aistudio/20jildall__1__706105e6.txt"
    );
  }

  getStatus(): { source: string; chunkCount: number } {
    this.ensureLoaded();
    return {
      source: this.activeSourceLabel,
      chunkCount: this.chunks.length,
    };
  }

  reload(): void {
    this.loaded = false;
    this.chunks = [];
    this.invertedIndex.clear();
    this.docFreq.clear();
    this.avgDocLen = 1;
    this.ensureLoaded();
  }

  ensureLoaded(): void {
    if (this.loaded) return;
    const filePath = this.resolveBookPath();

    if (!fs.existsSync(filePath)) {
      throw new Error("Book source file not found.");
    }

    const raw = fs.readFileSync(filePath, "utf8");
    const cleaned = prepareBookText(raw);

    const lines = cleaned.split("\n");
    let buffer = "";
    let currentHeading = "";
    const rawChunks: Array<{ text: string; headingNorm: string }> = [];

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      const maybeHeading = detectSectionHeading(trimmed);
      if (maybeHeading) {
        if (buffer.trim().length >= 250) {
          rawChunks.push({ text: buffer, headingNorm: currentHeading });
          buffer = "";
        }
        currentHeading = maybeHeading;
      }

      if (buffer.length + trimmed.length + 1 > 1100 && buffer.length >= 350) {
        rawChunks.push({ text: buffer, headingNorm: currentHeading });
        const lastPeriod = buffer.lastIndexOf("۔");
        const tail =
          lastPeriod > buffer.length - 180 && lastPeriod > 0
            ? buffer.slice(lastPeriod + 1).trim()
            : "";
        buffer = tail ? `${tail}\n${trimmed}` : trimmed;
      } else {
        buffer = buffer ? `${buffer}\n${trimmed}` : trimmed;
      }
    }
    if (buffer.trim()) {
      rawChunks.push({ text: buffer, headingNorm: currentHeading });
    }

    const finalChunks: Array<{ text: string; headingNorm: string }> = [];
    for (const item of rawChunks) {
      if (item.text.length <= 1650) {
        finalChunks.push(item);
        continue;
      }
      const sentences = item.text.split("۔");
      let sub = "";
      for (const s of sentences) {
        const piece = s.trim();
        if (!piece) continue;
        if (sub.length + piece.length > 1100 && sub.length >= 300) {
          finalChunks.push({
            text: sub + "۔",
            headingNorm: item.headingNorm,
          });
          sub = piece;
        } else {
          sub = sub ? `${sub}۔ ${piece}` : piece;
        }
      }
      if (sub.trim()) {
        finalChunks.push({ text: sub, headingNorm: item.headingNorm });
      }
    }

    let totalLen = 0;
    for (let i = 0; i < finalChunks.length; i++) {
      const { text, headingNorm } = finalChunks[i];
      const normText = normalizeUrdu(text);
      const tokens = tokenizeUrdu(text);
      const tf = new Map<string, number>();

      for (const token of tokens) {
        tf.set(token, (tf.get(token) ?? 0) + 1);
      }

      for (const term of tf.keys()) {
        const posting = this.invertedIndex.get(term);
        if (posting) {
          posting.push(i);
        } else {
          this.invertedIndex.set(term, [i]);
        }
        this.docFreq.set(term, (this.docFreq.get(term) ?? 0) + 1);
      }

      totalLen += tokens.length;
      this.chunks.push({
        id: i,
        text,
        normText,
        headingNorm,
        length: tokens.length || 1,
        tf,
      });
    }

    this.avgDocLen = totalLen / Math.max(1, this.chunks.length);
    this.loaded = true;
  }

  search(
    queryTerms: string[],
    topicTitle?: string,
    topK = 10
  ): string[] {
    this.ensureLoaded();

    const topicTokens = topicTitle ? tokenizeUrdu(topicTitle) : [];
    const baseTerms = Array.from(
      new Set([...queryTerms, ...topicTokens].filter(Boolean))
    );
    if (baseTerms.length === 0) return [];
    const expandedTerms = expandTokenVariants(baseTerms);
    const topicNorm = topicTitle ? normalizeUrdu(topicTitle) : "";

    const N = this.chunks.length;
    const k1 = 1.4;
    const b = 0.75;
    const bm25Scores = new Map<number, number>();

    for (const term of expandedTerms) {
      const postings = this.invertedIndex.get(term);
      if (!postings) continue;

      const df = this.docFreq.get(term) ?? 1;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      const isBase = baseTerms.includes(term);
      const weight = isBase ? 1.0 : 0.7;

      for (const docId of postings) {
        const chunk = this.chunks[docId];
        const freq = chunk.tf.get(term) ?? 0;
        const denom =
          freq + k1 * (1 - b + b * (chunk.length / this.avgDocLen));
        const bm25 = weight * idf * ((freq * (k1 + 1)) / denom);
        bm25Scores.set(docId, (bm25Scores.get(docId) ?? 0) + bm25);
      }
    }

    const coreSearchRoots = expandedTerms.filter((t) => t.length >= 3);
    const finalScores: Array<{ id: number; score: number }> = [];

    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i];
      let score = bm25Scores.get(i) ?? 0;
      let matchedRoots = 0;
      let headingMatches = 0;

      for (const root of coreSearchRoots) {
        if (chunk.normText.includes(root)) {
          matchedRoots++;
          if (score === 0) score += 1.5;
        }
        if (chunk.headingNorm && chunk.headingNorm.includes(root)) {
          headingMatches++;
        }
      }

      if (
        topicNorm &&
        chunk.headingNorm &&
        (chunk.headingNorm.includes(topicNorm) ||
          topicNorm.includes(chunk.headingNorm))
      ) {
        headingMatches += 3;
      }

      if (score === 0 && matchedRoots === 0 && headingMatches === 0) continue;

      const coverageBoost = 1 + matchedRoots * 0.85;
      const headingBoost = headingMatches * 6.5;
      finalScores.push({
        id: i,
        score: score * coverageBoost + headingBoost,
      });
    }

    finalScores.sort((a, b) => b.score - a.score);
    return finalScores.slice(0, topK).map((entry) => this.chunks[entry.id].text);
  }
}

export const bookIndex = new BookSearchIndex();
