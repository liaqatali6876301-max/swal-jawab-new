import "dotenv/config";
import crypto from "crypto";
import express from "express";
import fs from "fs";
import path from "path";
import { GoogleGenAI } from "@google/genai";
import {
  bookIndex,
  cleanQuestionText,
  normalizeUrdu,
  tokenizeUrdu,
} from "./server/bookIndex.ts";
import { TOPICS } from "./server/topics.ts";

const PORT = 3000;
const NOT_FOUND_MESSAGE = "اس سوال کا جواب موجود نہیں ہے";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const DATA_DIR = path.resolve(process.cwd(), "server/data");
const ADMIN_AUTH_FILE = path.resolve(DATA_DIR, "admin_auth.json");
const UPLOADED_BOOK_FILE = path.resolve(DATA_DIR, "uploaded_book.txt");

// In-memory admin sessions: token -> expiry timestamp
const adminSessions = new Map<string, number>();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function getEnvPasscode(): string {
  return String(process.env.ADMIN_PASSCODE ?? "").trim();
}

function hasClaimedAuthFile(): boolean {
  return fs.existsSync(ADMIN_AUTH_FILE);
}

function needsAdminSetup(): boolean {
  return !getEnvPasscode() && !hasClaimedAuthFile();
}

function verifyPasscode(candidate: string): boolean {
  const envPass = getEnvPasscode();
  if (envPass) {
    const a = crypto.createHash("sha256").update(candidate).digest();
    const b = crypto.createHash("sha256").update(envPass).digest();
    return crypto.timingSafeEqual(a, b);
  }

  if (!fs.existsSync(ADMIN_AUTH_FILE)) return false;
  try {
    const raw = fs.readFileSync(ADMIN_AUTH_FILE, "utf8");
    const parsed = JSON.parse(raw) as { salt?: string; hash?: string };
    if (!parsed.salt || !parsed.hash) return false;
    const derived = crypto.scryptSync(candidate, parsed.salt, 64);
    const stored = Buffer.from(parsed.hash, "hex");
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

function createAdminSession(): string {
  const token = crypto.randomBytes(32).toString("hex");
  adminSessions.set(token, Date.now() + SESSION_TTL_MS);
  return token;
}

function isValidAdminToken(authHeader: string | undefined): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false;
  const token = authHeader.slice(7).trim();
  const expiresAt = adminSessions.get(token);
  if (!expiresAt) return false;
  if (Date.now() > expiresAt) {
    adminSessions.delete(token);
    return false;
  }
  return true;
}

const COMPACT_TOPIC_LIST = TOPICS.map((t) => `${t.id}. ${t.title}`).join("\n");

async function identifyTopicForQuestion(question: string): Promise<{
  belongsToBook: boolean;
  topicId: number;
  keywords: string[];
}> {
  const interaction = await ai.interactions.create({
    model: "gemini-4-hydrogen",
    system_instruction: `آپ اسلامی فقہ اور عقائد کی کتاب کے موضوعات کی درجہ بندی کرنے والے ماہر ہیں۔
صارف کے اردو سوال کو پڑھ کر فیصلہ کریں کہ آیا یہ سوال نیچے دیے گئے ۳۰۴ موضوعات میں سے کسی موضوع سے متعلق ہے یا نہیں۔
اگر سوال غیر متعلقہ ہو (جیسے موسم، کھیل، سیاست، پروگرامنگ، ذاتی گپ شپ وغیرہ) یا ان ۳۰۴ موضوعات میں نہ آتا ہو تو belongsToBook کو false رکھیں اور topicId کو 0 رکھیں۔
اگر متعلقہ ہو تو سب سے درست topicId (1 سے 304) اور اس موضوع کے ۳ سے ۶ اہم اردو/فقہی الفاظ keywords میں دیں۔`,
    input: `۳۰۴ موضوعات کی فہرست:
${COMPACT_TOPIC_LIST}

سوال: ${question}`,
    generation_config: { thinking_level: "low" },
    store: false,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          belongsToBook: { type: "boolean" },
          topicId: { type: "integer" },
          keywords: {
            type: "array",
            items: { type: "string" },
          },
        },
        required: ["belongsToBook", "topicId", "keywords"],
      },
    },
  });

  const parsed = JSON.parse(interaction.output_text || "{}") as {
    belongsToBook?: boolean;
    topicId?: number;
    keywords?: string[];
  };

  return {
    belongsToBook: Boolean(parsed.belongsToBook),
    topicId: Number(parsed.topicId ?? 0),
    keywords: Array.isArray(parsed.keywords)
      ? parsed.keywords.map((k) => String(k))
      : [],
  };
}

async function generateGroundedAnswer(
  question: string,
  topicId: number,
  topicTitle: string,
  defaultHissa: number,
  passages: string[]
): Promise<{
  foundInText: boolean;
  easyExplanation: string;
  quranVerse: string;
  hadithRef: string;
  hissaNumber: number;
}> {
  const contextText = passages.join("\n\n---\n\n");

  const interaction = await ai.interactions.create({
    model: "gemini-4-hydrogen",
    system_instruction: `آپ کا کام صرف اور صرف نیچے دیے گئے کتاب کے اصل ٹیکسٹ سے جواب دینا ہے۔

سخت قوانین:
۱۔ جواب صرف اور صرف دیے گئے کتابی متن کی بنیاد پر دیں۔ اگر اس سوال کا جواب دیے گئے کتابی متن میں موجود نہ ہو تو foundInText کو false کر دیں اور کوئی اندازہ یا اپنی طرف سے جواب ہرگز نہ بنائیں۔
۲۔ اگر جواب کتابی متن میں موجود ہو تو درج ذیل ترتیب کے مطابق فیلڈز بھریں:
   - easyExplanation: پہلے مسئلہ انتہائی آسان، صاف اور عام فہم اردو میں سمجھائیں۔
   - quranVerse: اگر دیے گئے کتابی متن میں اس مسئلے سے متعلق کوئی قرآنی آیت (یا اس کا ترجمہ) واقعی موجود ہو تو وہی آیت اور ترجمہ لکھیں؛ اگر متن میں آیت نہ ہو تو اسے بالکل خالی "" رکھیں۔ اپنی طرف سے کوئی آیت ہرگز نہ بنائیں۔
   - hadithRef: اگر دیے گئے کتابی متن میں اس مسئلے سے متعلق کوئی حدیث یا اس کا حوالہ (راوی یا کتاب کے نام سمیت جیسا متن میں ہو) واقعی موجود ہو تو وہ لکھیں؛ اگر متن میں حدیث نہ ہو تو اسے بالکل خالی "" رکھیں۔ اپنی طرف سے کوئی حدیث ہرگز نہ بنائیں۔
   - hissaNumber: حصہ نمبر (1 سے 20 کے درمیان؛ اگر متن میں واضح حصہ نمبر نظر آئے تو وہ، ورنہ ${defaultHissa})۔`,
    input: `موضوع نمبر: ${topicId} (${topicTitle})
صارف کا سوال: ${question}

کتابی متن:
${contextText}`,
    generation_config: { thinking_level: "low" },
    store: false,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          foundInText: { type: "boolean" },
          easyExplanation: { type: "string" },
          quranVerse: { type: "string" },
          hadithRef: { type: "string" },
          hissaNumber: { type: "integer" },
        },
        required: [
          "foundInText",
          "easyExplanation",
          "quranVerse",
          "hadithRef",
          "hissaNumber",
        ],
      },
    },
  });

  const parsed = JSON.parse(interaction.output_text || "{}") as {
    foundInText?: boolean;
    easyExplanation?: string;
    quranVerse?: string;
    hadithRef?: string;
    hissaNumber?: number;
  };

  const hissaNum = Number(parsed.hissaNumber);
  const validHissa =
    Number.isInteger(hissaNum) && hissaNum >= 1 && hissaNum <= 20
      ? hissaNum
      : defaultHissa;

  return {
    foundInText: Boolean(parsed.foundInText),
    easyExplanation: String(parsed.easyExplanation ?? "").trim(),
    quranVerse: String(parsed.quranVerse ?? "").trim(),
    hadithRef: String(parsed.hadithRef ?? "").trim(),
    hissaNumber: validHissa,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  // Block public direct access to raw book text assets
  app.use("/assets/aistudio", (_req, res) => {
    res.status(403).json({ error: "کتاب کی اصل فائل تک رسائی کی اجازت نہیں ہے۔" });
  });

  try {
    bookIndex.ensureLoaded();
  } catch (err) {
    console.error("Failed to load book index:", err);
  }

  app.post("/api/ask", async (req, res) => {
    const rawQuestion = String(req.body?.question ?? "").trim();
    const cleanedQuestion = cleanQuestionText(rawQuestion);
    const normalizedKey = normalizeUrdu(cleanedQuestion);

    if (!cleanedQuestion || cleanedQuestion.length < 2) {
      res.status(400).json({ error: "براہِ کرم اپنا سوال تحریر کریں۔" });
      return;
    }

    if (cleanedQuestion.length > 500) {
      res
        .status(400)
        .json({ error: "سوال زیادہ طویل ہے۔ براہِ کرم مختصر سوال لکھیں۔" });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: "سرور پر API کلید دستیاب نہیں ہے۔ براہِ کرم ترتیبات چیک کریں۔",
      });
      return;
    }

    try {
      const classification = await identifyTopicForQuestion(cleanedQuestion);
      if (
        !classification.belongsToBook ||
        classification.topicId < 1 ||
        classification.topicId > 304
      ) {
        res.json({ found: false, message: NOT_FOUND_MESSAGE });
        return;
      }

      const topic = TOPICS.find((t) => t.id === classification.topicId);
      if (!topic) {
        res.json({ found: false, message: NOT_FOUND_MESSAGE });
        return;
      }

      const searchTerms = [
        ...tokenizeUrdu(cleanedQuestion),
        ...classification.keywords.flatMap((k) => tokenizeUrdu(k)),
      ];
      const passages = bookIndex.search(searchTerms, topic.title, 10);

      if (passages.length === 0) {
        res.json({ found: false, message: NOT_FOUND_MESSAGE });
        return;
      }

      const grounded = await generateGroundedAnswer(
        cleanedQuestion,
        topic.id,
        topic.title,
        topic.hissa,
        passages
      );

      if (!grounded.foundInText || !grounded.easyExplanation) {
        res.json({ found: false, message: NOT_FOUND_MESSAGE });
        return;
      }

      const questionId = crypto
        .createHash("sha256")
        .update(normalizedKey || cleanedQuestion)
        .digest("hex")
        .slice(0, 32);

      const sourceLine = `ماخذ: موضوع نمبر ${topic.id} (${topic.title}) اور حصہ نمبر ${grounded.hissaNumber}`;

      res.json({
        found: true,
        questionId,
        questionText: cleanedQuestion,
        normalizedKey: normalizedKey || cleanedQuestion,
        topicId: topic.id,
        topicTitle: topic.title,
        hissaNumber: grounded.hissaNumber,
        answerSummary: grounded.easyExplanation,
        quranVerse: grounded.quranVerse,
        hadithRef: grounded.hadithRef,
        sourceLine,
      });
    } catch (err) {
      console.error("Error processing question:", err);
      res.status(500).json({
        error: "سوال کا جواب تیار کرتے وقت خرابی پیش آئی۔ براہِ کرم دوبارہ کوشش کریں۔",
      });
    }
  });

  app.post("/api/transcribe", async (req, res) => {
    const audioBase64 =
      typeof req.body?.audioBase64 === "string" ? req.body.audioBase64.trim() : "";
    const rawMime =
      typeof req.body?.mimeType === "string" ? req.body.mimeType.trim() : "";
    const cleanMime = rawMime.split(";")[0]?.trim() || "audio/webm";

    if (!audioBase64 || audioBase64.length < 32) {
      res.status(400).json({ error: "آواز ریکارڈ نہیں ہو سکی۔ براہِ کرم دوبارہ کوشش کریں۔" });
      return;
    }

    if (!cleanMime.startsWith("audio/")) {
      res.status(400).json({ error: "غلط آڈیو فارمیٹ۔" });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: "سرور پر API کلید دستیاب نہیں ہے۔ براہِ کرم ترتیبات چیک کریں۔",
      });
      return;
    }

    try {
      const interaction = await audioAi.interactions.create({
        model: "gemini-3.5-transcribe",
        input: [
          {
            type: "audio",
            data: audioBase64,
            mime_type: cleanMime,
          },
          {
            type: "text",
            text: "Transcribe this Urdu spoken question accurately into standard Urdu script (اردو رسم الخط). Return only the spoken question text without any explanation.",
          },
        ],
        store: false,
      });

      const transcribed = String(interaction.output_text ?? "").trim();
      if (!transcribed) {
        res.status(422).json({
          error: "آواز واضح سنائی نہیں دی۔ براہِ کرم دوبارہ بولیں۔",
        });
        return;
      }

      res.json({ text: transcribed });
    } catch (err) {
      console.error("Audio transcription error:", err);
      res.status(500).json({
        error: "آواز کو تحریر میں بدلنے میں دشواری پیش آئی۔ براہِ کرم دوبارہ کوشش کریں۔",
      });
    }
  });

  app.get("/api/admin/status", (req, res) => {
    const authenticated = isValidAdminToken(req.headers.authorization);
    res.json({
      authenticated,
      needsSetup: needsAdminSetup(),
      bookStatus: authenticated ? bookIndex.getStatus() : undefined,
    });
  });

  app.get("/api/admin/topics", (req, res) => {
    if (!isValidAdminToken(req.headers.authorization)) {
      res.status(401).json({ error: "صرف ایڈمن کو اس فہرست تک رسائی حاصل ہے۔" });
      return;
    }
    res.json({ topics: TOPICS });
  });

  app.post("/api/admin/setup", (req, res) => {
    if (!needsAdminSetup()) {
      res.status(409).json({
        error: "ایڈمن پاسورڈ پہلے ہی مقرر کیا جا چکا ہے۔",
      });
      return;
    }

    const passcode = String(req.body?.passcode ?? "").trim();
    if (passcode.length < 4 || passcode.length > 128) {
      res.status(400).json({
        error: "پاسورڈ کم از کم ۴ حروف کا ہونا ضروری ہے۔",
      });
      return;
    }

    try {
      ensureDataDir();
      const salt = crypto.randomBytes(16).toString("hex");
      const hash = crypto.scryptSync(passcode, salt, 64).toString("hex");
      fs.writeFileSync(
        ADMIN_AUTH_FILE,
        JSON.stringify({ salt, hash }),
        { encoding: "utf8", flag: "wx" }
      );
      const token = createAdminSession();
      res.json({
        token,
        bookStatus: bookIndex.getStatus(),
      });
    } catch (err) {
      console.error("Admin setup error:", err);
      res.status(409).json({
        error: "ایڈمن پاسورڈ پہلے ہی مقرر کیا جا چکا ہے۔",
      });
    }
  });

  app.post("/api/admin/login", (req, res) => {
    if (needsAdminSetup()) {
      res.status(400).json({
        error: "پہلے ایڈمن پاسورڈ مقرر کریں۔",
        needsSetup: true,
      });
      return;
    }

    const passcode = String(req.body?.passcode ?? "").trim();
    if (!passcode || !verifyPasscode(passcode)) {
      res.status(401).json({ error: "غلط پاسورڈ۔ براہِ کرم درست پاسورڈ درج کریں۔" });
      return;
    }

    const token = createAdminSession();
    res.json({
      token,
      bookStatus: bookIndex.getStatus(),
    });
  });

  app.post("/api/admin/logout", (req, res) => {
    const auth = req.headers.authorization;
    if (auth && auth.startsWith("Bearer ")) {
      adminSessions.delete(auth.slice(7).trim());
    }
    res.json({ ok: true });
  });

  app.post("/api/admin/upload-book", (req, res) => {
    if (!isValidAdminToken(req.headers.authorization)) {
      res.status(401).json({ error: "صرف ایڈمن کتاب کی فائل اپ لوڈ کر سکتا ہے۔" });
      return;
    }

    const content = typeof req.body?.content === "string" ? req.body.content : "";
    if (content.trim().length < 200) {
      res.status(400).json({
        error: "اپ لوڈ کی گئی ٹیکسٹ فائل خالی یا نامکمل ہے۔",
      });
      return;
    }

    try {
      ensureDataDir();
      fs.writeFileSync(UPLOADED_BOOK_FILE, content, "utf8");
      bookIndex.reload();
      res.json({
        ok: true,
        bookStatus: bookIndex.getStatus(),
      });
    } catch (err) {
      console.error("Failed to save uploaded book:", err);
      res.status(500).json({ error: "کتاب کی فائل محفوظ کرنے میں خرابی ہوئی۔" });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build output not found.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer();
