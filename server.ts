import "dotenv/config";
import crypto from "crypto";
import express from "express";
import fs from "fs";
import path from "path";
import { bookIndex, cleanQuestionText } from "./server/bookIndex.ts";
import { writeBaharDataJsFile } from "./server/buildBaharData.ts";
import { TOPICS } from "./server/topics.ts";

const PORT = 3000;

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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  // Block public direct access to raw book text and local data files
  app.use("/assets/aistudio", (_req, res) => {
    res.status(403).json({ error: "کتاب کی اصل فائل تک رسائی کی اجازت نہیں ہے۔" });
  });
  app.use("/bahar-e-shariat-data.js", (_req, res) => {
    res.status(403).json({ error: "اس فائل تک براہِ راست رسائی کی اجازت نہیں ہے۔" });
  });
  app.use("/server", (_req, res) => {
    res.status(403).json({ error: "اس فولڈر تک براہِ راست رسائی کی اجازت نہیں ہے۔" });
  });

  try {
    await bookIndex.ensureLoaded();
  } catch (err) {
    console.error("Failed to load local bahar-e-shariat-data.js:", err);
  }

  app.post("/api/ask", async (req, res) => {
    const rawQuestion = String(req.body?.question ?? "").trim();
    const cleanedQuestion = cleanQuestionText(rawQuestion);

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

    try {
      const result = await bookIndex.answerQuestion(cleanedQuestion);
      res.json(result);
    } catch (err) {
      console.error("Error processing local question:", err);
      res.status(500).json({
        error: "سوال تلاش کرتے وقت خرابی پیش آئی۔ براہِ کرم دوبارہ کوشش کریں۔",
      });
    }
  });

  app.get("/api/admin/status", async (req, res) => {
    const authenticated = isValidAdminToken(req.headers.authorization);
    if (authenticated) {
      try {
        await bookIndex.ensureLoaded();
      } catch {
        // Ignore load error here
      }
    }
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
    const loadedTopics = bookIndex.getTopics();
    res.json({ topics: loadedTopics.length > 0 ? loadedTopics : TOPICS });
  });

  app.post("/api/admin/setup", async (req, res) => {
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
      await bookIndex.ensureLoaded();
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

  app.post("/api/admin/login", async (req, res) => {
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

    await bookIndex.ensureLoaded();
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

  app.post("/api/admin/upload-book", async (req, res) => {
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
      writeBaharDataJsFile(content);
      await bookIndex.reload();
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
