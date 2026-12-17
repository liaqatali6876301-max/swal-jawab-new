import crypto from "crypto";
import fs from "fs";
import path from "path";
import { pathToFileURL } from "url";
import {
  buildBaharDataFromText,
  type BaharPassageEntry,
  type BaharTopicEntry,
} from "./buildBaharData.ts";
import {
  cleanQuestionText,
  expandTokenVariants,
  isFuzzyTokenMatch,
  normalizeUrdu,
  tokenizeUrdu,
} from "./urduText.ts";

export { cleanQuestionText, normalizeUrdu, tokenizeUrdu };

export const MAX_PDF_FOLDERS = 5;

export interface FolderSlotMeta {
  slot: number;
  label: string;
  fileName: string | null;
  fileType: "pdf" | "txt" | "builtin" | null;
  passageCount: number;
  isDefault: boolean;
  uploadedAt: string | null;
}

interface StoredFolderPayload {
  slot: number;
  fileName: string;
  fileType: "pdf" | "txt";
  uploadedAt: string;
  passages: BaharPassageEntry[];
}

interface IndexedChunk extends BaharPassageEntry {
  folderSlot: number;
  folderFileName: string;
  normText: string;
  headingNorm: string;
  length: number;
  tf: Map<string, number>;
}

export interface LocalAnswerMatch {
  found: true;
  questionId: string;
  questionText: string;
  normalizedKey: string;
  topicId: number;
  topicTitle: string;
  hissaNumber: number;
  folderSlot: number;
  answerSummary: string;
  quranVerse: string;
  hadithRef: string;
  sourceLine: string;
}

export interface LocalAnswerNotFound {
  found: false;
  message: string;
  pendingRecord: {
    questionId: string;
    questionText: string;
    normalizedKey: string;
    topicId: number;
    topicTitle: string;
    hissaNumber: number;
    answerSummary: string;
    quranVerse: string;
    hadithRef: string;
    sourceLine: string;
  };
}

export type LocalAnswerResult = LocalAnswerMatch | LocalAnswerNotFound;

export const PENDING_SAVE_MESSAGE =
  "یہ سوال جمع کر لیا گیا ہے، جلد جواب آ جائے گا";

function formatBookParagraph(text: string): string {
  return text
    .replace(/\n+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([،۔؟!])/g, "$1")
    .trim();
}

function splitUrduSentences(text: string): string[] {
  const cleaned = formatBookParagraph(text);
  return cleaned
    .split(/(?<=[۔؟!])\s+|\s*(?=(?:مسئلہ|عقیدہ|فائدہ)\s*[(\[۰-۹0-9:])/g)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);
}

function extractQuranVerse(passages: IndexedChunk[]): string {
  for (const chunk of passages) {
    const clean = formatBookParagraph(chunk.text);

    const bracketMatch = clean.match(/﴾[^﴿]{4,350}﴿(?:\s*[^۔]{0,220}۔)?/);
    if (bracketMatch) {
      return bracketMatch[0].trim();
    }

    const sentences = splitUrduSentences(clean);
    for (const s of sentences) {
      if (
        /(?:اللہ\s+(?:عزوجل|تعالیٰ)\s+فرماتا\s+ہے|فرمانِ\s*الٰہی|قرآنِ\s*(?:مجید|عظیم|کریم)\s+میں|ارشادِ\s*باری|سورۂ|سورۃ)/i.test(
          s
        )
      ) {
        return s.slice(0, 650);
      }
    }
  }
  return "";
}

function extractHadithRef(passages: IndexedChunk[]): string {
  for (const chunk of passages) {
    const clean = formatBookParagraph(chunk.text);
    const sentences = splitUrduSentences(clean);

    for (let i = 0; i < sentences.length; i++) {
      const s = sentences[i];
      if (
        /(?:\(\([^)]{4,280}\)\)|حدیث\s+میں|صحیح\s+(?:مسلم|بخاری)|امام\s+(?:بخاری|مسلم|احمد|مالک)|ترمذی|ابو\s*داؤد|نسائی|ابن\s*ماجہ|طبرانی|بزار|بیہقی|رسول\s+اللہ\s+صلی\s+اللہ|حضور\s+(?:اقدس|سیدِ\s*عالم|صلی\s+اللہ)|نبی\s+کریم)/.test(
          s
        )
      ) {
        if (
          /^مسئلہ\s*[۰-۹0-9]*\s*:/.test(s) &&
          !/حدیث|رسول|نبی|حضور|بخاری|مسلم/.test(s)
        ) {
          continue;
        }
        const next = sentences[i + 1];
        const combined =
          next && s.length < 180 && !s.endsWith("۔") ? `${s} ${next}` : s;
        return combined.slice(0, 750);
      }
    }
  }
  return "";
}

function buildReadableAnswerSummary(
  passages: IndexedChunk[],
  searchRoots: string[]
): string {
  const allSentences: Array<{ text: string; score: number; order: number }> =
    [];
  let order = 0;

  for (let pIdx = 0; pIdx < Math.min(2, passages.length); pIdx++) {
    const sentences = splitUrduSentences(passages[pIdx].text);
    for (let sIdx = 0; sIdx < sentences.length; sIdx++) {
      const s = sentences[sIdx];
      const norm = normalizeUrdu(s);
      let hits = 0;
      for (const root of searchRoots) {
        if (root.length >= 2 && norm.includes(root)) hits++;
      }
      if (/^(?:مسئلہ|عقیدہ)/.test(s)) hits += 0.6;
      if (
        /(?:چار فرض|تین فرض|پانچ فرض|چھ فرض|سات فرض|سات چیزیں فرض|فرایض نماز|واجبات|شرایط|فرایض یہ ہیں|درج ذیل)/.test(
          norm
        )
      ) {
        hits += 2.2;
      }
      const score = hits * 3 + (pIdx === 0 ? 1.2 : 0);
      allSentences.push({ text: s, score, order: order++ });
    }
  }

  if (allSentences.length === 0) {
    return formatBookParagraph(passages[0].text).slice(0, 900);
  }

  let bestIdx = 0;
  for (let i = 1; i < allSentences.length; i++) {
    if (allSentences[i].score > allSentences[bestIdx].score) {
      bestIdx = i;
    }
  }

  const chosenIndices = new Set<number>();
  const start =
    bestIdx > 0 && allSentences[bestIdx - 1].score > 1.5
      ? bestIdx - 1
      : bestIdx;
  for (let i = start; i < allSentences.length && chosenIndices.size < 4; i++) {
    if (i === bestIdx || allSentences[i].score > 0 || chosenIndices.size < 2) {
      chosenIndices.add(i);
    }
  }

  let totalChars = 0;
  const ordered = Array.from(chosenIndices).sort((a, b) => a - b);
  const picked: string[] = [];
  for (const idx of ordered) {
    const txt = allSentences[idx].text;
    if (totalChars + txt.length > 1050 && picked.length >= 1) break;
    picked.push(txt);
    totalChars += txt.length;
  }

  return (
    picked.join(" ").trim() ||
    formatBookParagraph(passages[0].text).slice(0, 900)
  );
}

class LocalBookIndex {
  private topics: BaharTopicEntry[] = [];
  private chunks: IndexedChunk[] = [];
  private foldersMeta: FolderSlotMeta[] = [];
  private invertedIndex = new Map<string, number[]>();
  private docFreq = new Map<string, number>();
  private vocabTerms: string[] = [];
  private avgDocLen = 1;
  private loaded = false;

  private resolveDataJsPath(): string {
    return path.resolve(process.cwd(), "bahar-e-shariat-data.js");
  }

  private resolveFoldersDir(): string {
    return path.resolve(process.cwd(), "server/data/folders");
  }

  private resolveSlotPath(slot: number): string {
    return path.resolve(this.resolveFoldersDir(), `slot_${slot}.json`);
  }

  getFolders(): FolderSlotMeta[] {
    return this.foldersMeta;
  }

  getStatus(): { source: string; chunkCount: number; activeFolders: number } {
    const customCount = this.foldersMeta.filter(
      (f) => f.fileName && !f.isDefault
    ).length;
    const activeFolders = this.foldersMeta.filter(
      (f) => f.passageCount > 0
    ).length;
    return {
      source: customCount > 0 ? "uploaded" : "builtin",
      chunkCount: this.chunks.length,
      activeFolders,
    };
  }

  async saveFolderFromText(
    slot: number,
    fileName: string,
    fileType: "pdf" | "txt",
    rawText: string
  ): Promise<FolderSlotMeta> {
    if (slot < 1 || slot > MAX_PDF_FOLDERS) {
      throw new Error("فولڈر نمبر 1 سے 5 کے درمیان ہونا چاہیے۔");
    }

    const { passages } = buildBaharDataFromText(rawText);
    if (passages.length === 0) {
      throw new Error("فائل میں پڑھنے کے قابل متن موجود نہیں ہے۔");
    }

    const foldersDir = this.resolveFoldersDir();
    if (!fs.existsSync(foldersDir)) {
      fs.mkdirSync(foldersDir, { recursive: true });
    }

    const payload: StoredFolderPayload = {
      slot,
      fileName,
      fileType,
      uploadedAt: new Date().toISOString(),
      passages,
    };

    fs.writeFileSync(
      this.resolveSlotPath(slot),
      JSON.stringify(payload),
      "utf8"
    );

    await this.reload();
    return (
      this.foldersMeta.find((f) => f.slot === slot) ?? {
        slot,
        label: `فولڈر ${slot}`,
        fileName,
        fileType,
        passageCount: passages.length,
        isDefault: false,
        uploadedAt: payload.uploadedAt,
      }
    );
  }

  async clearFolderSlot(slot: number): Promise<void> {
    if (slot < 1 || slot > MAX_PDF_FOLDERS) {
      throw new Error("غلط فولڈر نمبر۔");
    }
    const slotFile = this.resolveSlotPath(slot);
    if (fs.existsSync(slotFile)) {
      fs.unlinkSync(slotFile);
    }
    await this.reload();
  }

  async reload(): Promise<void> {
    this.loaded = false;
    this.topics = [];
    this.chunks = [];
    this.foldersMeta = [];
    this.invertedIndex.clear();
    this.docFreq.clear();
    this.vocabTerms = [];
    this.avgDocLen = 1;
    await this.ensureLoaded();
  }

  async ensureLoaded(): Promise<void> {
    if (this.loaded) return;

    const dataPath = this.resolveDataJsPath();
    let defaultTopics: BaharTopicEntry[] = [];
    let defaultPassages: BaharPassageEntry[] = [];

    if (fs.existsSync(dataPath)) {
      const stat = fs.statSync(dataPath);
      const moduleUrl = `${pathToFileURL(dataPath).href}?t=${stat.mtimeMs}`;
      const mod = (await import(moduleUrl)) as {
        BAHAR_E_SHARIAT_TOPICS?: BaharTopicEntry[];
        BAHAR_E_SHARIAT_PASSAGES?: BaharPassageEntry[];
      };
      defaultTopics = Array.isArray(mod.BAHAR_E_SHARIAT_TOPICS)
        ? mod.BAHAR_E_SHARIAT_TOPICS
        : [];
      defaultPassages = Array.isArray(mod.BAHAR_E_SHARIAT_PASSAGES)
        ? mod.BAHAR_E_SHARIAT_PASSAGES
        : [];
    }

    this.topics = defaultTopics;
    this.chunks = [];
    this.foldersMeta = [];
    this.invertedIndex.clear();
    this.docFreq.clear();

    let totalLen = 0;

    const appendPassages = (
      passages: BaharPassageEntry[],
      folderSlot: number,
      folderFileName: string
    ) => {
      for (const p of passages) {
        const docIdx = this.chunks.length;
        const normText = normalizeUrdu(p.text);
        const headingNorm = normalizeUrdu(p.heading || "");
        const tokens = tokenizeUrdu(p.text);
        const tf = new Map<string, number>();

        for (const token of tokens) {
          tf.set(token, (tf.get(token) ?? 0) + 1);
        }

        for (const term of tf.keys()) {
          const posting = this.invertedIndex.get(term);
          if (posting) {
            posting.push(docIdx);
          } else {
            this.invertedIndex.set(term, [docIdx]);
          }
          this.docFreq.set(term, (this.docFreq.get(term) ?? 0) + 1);
        }

        totalLen += tokens.length;
        this.chunks.push({
          ...p,
          id: docIdx,
          folderSlot,
          folderFileName,
          normText,
          headingNorm,
          length: tokens.length || 1,
          tf,
        });
      }
    };

    for (let slot = 1; slot <= MAX_PDF_FOLDERS; slot++) {
      const slotFile = this.resolveSlotPath(slot);
      if (fs.existsSync(slotFile)) {
        try {
          const stored = JSON.parse(
            fs.readFileSync(slotFile, "utf8")
          ) as StoredFolderPayload;
          const passages = Array.isArray(stored.passages)
            ? stored.passages
            : [];
          appendPassages(passages, slot, stored.fileName);
          this.foldersMeta.push({
            slot,
            label: `فولڈر ${slot}`,
            fileName: stored.fileName,
            fileType: stored.fileType,
            passageCount: passages.length,
            isDefault: false,
            uploadedAt: stored.uploadedAt,
          });
          continue;
        } catch (err) {
          console.error(`Failed to parse folder slot ${slot}:`, err);
        }
      }

      if (slot === 1 && defaultPassages.length > 0) {
        const defaultName = "مرکزی کتاب (ڈیفالٹ)";
        appendPassages(defaultPassages, 1, defaultName);
        this.foldersMeta.push({
          slot: 1,
          label: "فولڈر 1",
          fileName: defaultName,
          fileType: "builtin",
          passageCount: defaultPassages.length,
          isDefault: true,
          uploadedAt: null,
        });
      } else {
        this.foldersMeta.push({
          slot,
          label: `فولڈر ${slot}`,
          fileName: null,
          fileType: null,
          passageCount: 0,
          isDefault: false,
          uploadedAt: null,
        });
      }
    }

    this.vocabTerms = Array.from(this.docFreq.keys());
    this.avgDocLen = totalLen / Math.max(1, this.chunks.length);
    this.loaded = true;
  }

  getTopics(): Array<{ id: number; title: string; hissa: number }> {
    return this.topics.map((t) => ({
      id: t.id,
      title: t.title,
      hissa: t.hissa,
    }));
  }

  private rankTopicsForQuestion(
    baseTokens: string[],
    expandedTokens: string[]
  ): Array<{ topic: BaharTopicEntry; score: number }> {
    const scored: Array<{ topic: BaharTopicEntry; score: number }> = [];

    for (const topic of this.topics) {
      let score = 0;
      const matched = new Set<string>();

      for (const qt of baseTokens) {
        for (const kw of topic.keywords) {
          if (qt === kw) {
            score += 4.5;
            matched.add(qt);
            break;
          }
          if (isFuzzyTokenMatch(qt, kw)) {
            score += 2.5;
            matched.add(qt);
            break;
          }
        }
      }

      for (const et of expandedTokens) {
        if (matched.has(et)) continue;
        if (topic.keywords.includes(et)) {
          score += 2.0;
        }
      }

      if (score > 0) {
        scored.push({ topic, score });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored;
  }

  async answerQuestion(rawQuestion: string): Promise<LocalAnswerResult> {
    await this.ensureLoaded();

    const cleanedQuestion = cleanQuestionText(rawQuestion);
    const normalizedKey = normalizeUrdu(cleanedQuestion) || cleanedQuestion;
    const questionId = crypto
      .createHash("sha256")
      .update(normalizedKey)
      .digest("hex")
      .slice(0, 32);

    const makeNotFound = (): LocalAnswerNotFound => ({
      found: false,
      message: PENDING_SAVE_MESSAGE,
      pendingRecord: {
        questionId,
        questionText: cleanedQuestion,
        normalizedKey,
        topicId: 0,
        topicTitle: "نیا / زیرِ غور سوال",
        hissaNumber: 1,
        answerSummary: PENDING_SAVE_MESSAGE,
        quranVerse: "",
        hadithRef: "",
        sourceLine: "زیرِ غور سوال",
      },
    });

    const baseTokens = tokenizeUrdu(cleanedQuestion);
    if (baseTokens.length === 0 || this.chunks.length === 0) {
      return makeNotFound();
    }

    // 1. Expand with stem equivalents + conservative fuzzy matches
    const expandedSet = new Set(expandTokenVariants(baseTokens));
    for (const token of baseTokens) {
      if (!this.invertedIndex.has(token) && token.length >= 4) {
        let added = 0;
        for (const vocab of this.vocabTerms) {
          if (
            Math.abs(vocab.length - token.length) <= 1 &&
            isFuzzyTokenMatch(token, vocab)
          ) {
            expandedSet.add(vocab);
            added++;
            if (added >= 3) break;
          }
        }
      }
    }
    const expandedTerms = Array.from(expandedSet);

    // 2. Match against 304 topics
    const rankedTopics = this.rankTopicsForQuestion(baseTokens, expandedTerms);
    const topTopic = rankedTopics[0];
    const topTopicScoreMap = new Map<number, number>();
    for (const item of rankedTopics.slice(0, 8)) {
      topTopicScoreMap.set(item.topic.id, item.score);
    }

    // 3. Score passages across all active PDF/Book folders (1..5)
    const N = this.chunks.length;
    const k1 = 1.4;
    const b = 0.75;
    const bm25Scores = new Map<number, number>();

    for (const term of expandedTerms) {
      const postings = this.invertedIndex.get(term);
      if (!postings) continue;

      const df = this.docFreq.get(term) ?? 1;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      const isBase = baseTokens.includes(term);
      const weight = isBase ? 1.2 : 0.75;

      for (const docId of postings) {
        const chunk = this.chunks[docId];
        const freq = chunk.tf.get(term) ?? 0;
        const denom =
          freq + k1 * (1 - b + b * (chunk.length / this.avgDocLen));
        const bm25 = weight * idf * ((freq * (k1 + 1)) / denom);
        bm25Scores.set(docId, (bm25Scores.get(docId) ?? 0) + bm25);
      }
    }

    const coreRoots = expandedTerms.filter((t) => t.length >= 3);
    const baseRoots = baseTokens.filter((t) => t.length >= 3);
    const primaryTopicTokens = topTopic
      ? tokenizeUrdu(topTopic.topic.title)
      : [];

    const scoredPassages: Array<{
      chunk: IndexedChunk;
      score: number;
      matchedRoots: number;
      matchedBaseCount: number;
    }> = [];

    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i];
      let score = bm25Scores.get(i) ?? 0;
      let matchedRoots = 0;
      let matchedBaseCount = 0;
      let headingMatches = 0;

      for (const root of coreRoots) {
        if (chunk.normText.includes(root)) {
          matchedRoots++;
          if (score === 0) score += 1.6;
        }
        if (chunk.headingNorm && chunk.headingNorm.includes(root)) {
          headingMatches++;
        }
      }

      for (const bt of baseRoots) {
        const variants = expandTokenVariants([bt]);
        if (variants.some((v) => chunk.normText.includes(v))) {
          matchedBaseCount++;
        }
      }

      const topicAffinity = topTopicScoreMap.get(chunk.topicId) ?? 0;
      const isPrimaryTopic = Boolean(
        topTopic && chunk.topicId === topTopic.topic.id
      );
      const mentionsPrimaryTopicWord =
        primaryTopicTokens.length > 0 &&
        primaryTopicTokens.some(
          (pt) => pt.length >= 3 && chunk.normText.includes(pt)
        );

      if (score === 0 && matchedRoots === 0 && topicAffinity === 0) continue;

      const coverageBoost = 1 + matchedRoots * 1.1 + matchedBaseCount * 1.4;
      const headingBoost = headingMatches * 6.0;
      const topicBoost = isPrimaryTopic
        ? matchedRoots > 0
          ? topicAffinity * 4.5 + (mentionsPrimaryTopicWord ? 14.0 : 0)
          : topicAffinity * 0.8
        : matchedRoots > 0
        ? topicAffinity * 1.3 + (mentionsPrimaryTopicWord ? 4.0 : 0)
        : topicAffinity * 0.2;

      let bonus = 0;
      if (chunk.normText.includes("اس کتاب میں درج ذیل موضوعات")) {
        bonus -= 40;
      }
      if (matchedBaseCount === baseRoots.length && baseRoots.length >= 2) {
        bonus += 18;
        const firstToken = expandTokenVariants([baseRoots[0]]).find((v) =>
          chunk.normText.includes(v)
        );
        const secondToken = expandTokenVariants([baseRoots[1]]).find((v) =>
          chunk.normText.includes(v)
        );
        if (firstToken && secondToken) {
          const idx1 = chunk.normText.indexOf(firstToken);
          const idx2 = chunk.normText.indexOf(secondToken);
          if (idx1 !== -1 && idx2 !== -1 && Math.abs(idx1 - idx2) <= 90) {
            bonus += 24;
          }
        }
      }
      if (
        /(?:تین فرض|چار فرض|پانچ فرض|چھ فرض|سات فرض|فرایض یہ ہیں)/.test(
          chunk.normText
        ) &&
        baseRoots.some((r) => /فرض|فرایض/.test(r))
      ) {
        bonus += 22;
      }

      const totalScore = score * coverageBoost + headingBoost + topicBoost + bonus;
      scoredPassages.push({
        chunk,
        score: totalScore,
        matchedRoots,
        matchedBaseCount,
      });
    }

    scoredPassages.sort((a, b) => b.score - a.score);

    const best = scoredPassages[0];
    const hasTopicMatch = Boolean(topTopic && topTopic.score >= 3.0);
    const minScoreThreshold = hasTopicMatch ? 8.0 : 16.0;
    const requiredBaseMatches = baseRoots.length >= 2 && !hasTopicMatch ? 2 : 1;

    if (
      !best ||
      best.score < minScoreThreshold ||
      best.matchedRoots < 1 ||
      best.matchedBaseCount < requiredBaseMatches
    ) {
      return makeNotFound();
    }

    // Prioritize chunks from the winning folder so the answer stays cohesive
    const winningFolderSlot = best.chunk.folderSlot;
    const sameFolderChunks = scoredPassages
      .filter((s) => s.chunk.folderSlot === winningFolderSlot)
      .slice(0, 3)
      .map((s) => s.chunk);
    const topChunks =
      sameFolderChunks.length > 0
        ? sameFolderChunks
        : scoredPassages.slice(0, 3).map((s) => s.chunk);

    const resolvedTopicId =
      rankedTopics[0] && rankedTopics[0].score >= 4.0
        ? rankedTopics[0].topic.id
        : best.chunk.topicId;

    const resolvedTopic =
      this.topics.find((t) => t.id === resolvedTopicId) ??
      this.topics.find((t) => t.id === best.chunk.topicId) ??
      this.topics[0];

    const answerSummary = buildReadableAnswerSummary(topChunks, coreRoots);
    const quranVerse = extractQuranVerse(topChunks);
    const hadithRef = extractHadithRef(topChunks);
    const hissaNumber = resolvedTopic?.hissa ?? best.chunk.hissa ?? 1;
    const topicId = resolvedTopic?.id ?? best.chunk.topicId ?? 1;
    const topicTitle =
      resolvedTopic?.title ?? best.chunk.heading ?? "عمومی مسئلہ";

    return {
      found: true,
      questionId,
      questionText: cleanedQuestion,
      normalizedKey,
      topicId,
      topicTitle,
      hissaNumber,
      folderSlot: winningFolderSlot,
      answerSummary,
      quranVerse,
      hadithRef,
      sourceLine: `ماخذ: فولڈر ${winningFolderSlot} · موضوع نمبر ${topicId} (${topicTitle}) اور حصہ نمبر ${hissaNumber}`,
    };
  }
}

export const bookIndex = new LocalBookIndex();
