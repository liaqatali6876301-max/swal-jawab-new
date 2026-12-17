import React, { useCallback, useEffect, useRef, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { BookOpen, FolderLock, Loader2, Mic, Search, Square } from "lucide-react";
import { auth } from "./lib/firebase";
import { recordQuestionInFirestore } from "./lib/questionsService";
import { AnswerView } from "./components/AnswerView";
import { AdminPanel } from "./components/AdminPanel";
import type { AnswerPayload, AskApiResult } from "./types";

type PageView = "home" | "answer";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export default function App() {
  const [page, setPage] = useState<PageView>("home");
  const [queryText, setQueryText] = useState("");
  const [submittedQuestion, setSubmittedQuestion] = useState("");
  const [answer, setAnswer] = useState<AnswerPayload | null>(null);
  const [notFoundMessage, setNotFoundMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [adminOpen, setAdminOpen] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const speechRecRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
    });
    return unsub;
  }, []);

  const askQuestion = useCallback(
    async (raw: string, pushHistory = true) => {
      const trimmed = raw.trim();
      if (!trimmed) return;

      setSubmittedQuestion(trimmed);
      setPage("answer");
      if (pushHistory) {
        window.history.pushState(
          { page: "answer", question: trimmed },
          "",
          `?q=${encodeURIComponent(trimmed)}`
        );
      }
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });

      setLoading(true);
      setError(null);
      setAnswer(null);
      setNotFoundMessage(null);

      try {
        const res = await fetch("/api/ask", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question: trimmed }),
        });

        const payload = (await res.json()) as AskApiResult & { error?: string };
        if (!res.ok) {
          throw new Error(
            payload.error ||
              "سوال کا جواب تیار کرتے وقت خرابی پیش آئی۔ براہِ کرم دوبارہ کوشش کریں۔"
          );
        }

        if (!payload.found) {
          setNotFoundMessage(payload.message);
          return;
        }

        setAnswer(payload);

        try {
          await recordQuestionInFirestore(payload);
        } catch {
          // Keep answer visible even if Firestore write hits temporary issue
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "جواب حاصل کرنے میں خرابی پیش آئی۔"
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get("q")?.trim();
    if (q) {
      setQueryText(q);
      void askQuestion(q, false);
    }

    const onPopState = () => {
      const nextParams = new URLSearchParams(window.location.search);
      const nextQ = nextParams.get("q")?.trim();
      if (nextQ) {
        setQueryText(nextQ);
        void askQuestion(nextQ, false);
      } else {
        setPage("home");
      }
    };

    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [askQuestion]);

  const goHome = useCallback(() => {
    setPage("home");
    setAnswer(null);
    setNotFoundMessage(null);
    setError(null);
    setMicError(null);
    setQueryText("");
    if (window.location.search) {
      window.history.pushState({ page: "home" }, "", "/");
    }
    window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 60);
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void askQuestion(queryText);
  };

  const stopMediaTracks = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (speechRecRef.current) {
        try {
          speechRecRef.current.stop();
        } catch {
          // Ignore
        }
      }
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        mediaRecorderRef.current.stop();
      }
      stopMediaTracks();
    };
  }, [stopMediaTracks]);

  const startMediaRecorderFallback = async () => {
    if (
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function" ||
      typeof MediaRecorder === "undefined"
    ) {
      setMicError("آپ کے براؤزر میں مائیکروفون ریکارڈنگ کی سہولت دستیاب نہیں ہے۔");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg",
      ];
      const supportedType = preferredTypes.find((t) =>
        MediaRecorder.isTypeSupported(t)
      );
      const recorder = supportedType
        ? new MediaRecorder(stream, { mimeType: supportedType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stopMediaTracks();
        const mimeType = recorder.mimeType || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        audioChunksRef.current = [];

        if (blob.size < 400) {
          setMicError("آواز بہت مختصر تھی۔ براہِ کرم مائیک دبا کر واضح سوال بولیں۔");
          return;
        }

        setIsTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const result = String(reader.result ?? "");
              const comma = result.indexOf(",");
              if (comma === -1) {
                reject(new Error("آڈیو پڑھنے میں خرابی ہوئی۔"));
                return;
              }
              resolve(result.slice(comma + 1));
            };
            reader.onerror = () => reject(new Error("آڈیو پڑھنے میں خرابی ہوئی۔"));
            reader.readAsDataURL(blob);
          });

          const res = await fetch("/api/transcribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ audioBase64: base64, mimeType }),
          });
          const payload = (await res.json()) as { text?: string; error?: string };
          if (!res.ok || !payload.text) {
            throw new Error(
              payload.error || "آواز کو تحریر میں بدلنے میں دشواری پیش آئی۔"
            );
          }

          setQueryText(payload.text);
          void askQuestion(payload.text);
        } catch (err) {
          setMicError(
            err instanceof Error
              ? err.message
              : "آواز کو تحریر میں بدلنے میں دشواری پیش آئی۔"
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setIsRecording(true);
    } catch {
      stopMediaTracks();
      setIsRecording(false);
      setMicError("مائیکروفون کی اجازت نہیں ملی۔ براہِ کرم براؤزر میں مائیک کی اجازت دیں۔");
    }
  };

  const handleToggleMic = async () => {
    setMicError(null);

    if (isRecording) {
      if (speechRecRef.current) {
        try {
          speechRecRef.current.stop();
        } catch {
          // Ignore
        }
        speechRecRef.current = null;
      }
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        recorder.stop();
      }
      setIsRecording(false);
      return;
    }

    const SpeechCtor = getSpeechRecognitionCtor();
    if (SpeechCtor) {
      try {
        const rec = new SpeechCtor();
        rec.lang = "ur-PK";
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        rec.continuous = false;
        speechRecRef.current = rec;

        rec.onresult = (event) => {
          const transcript = String(
            event.results?.[0]?.[0]?.transcript ?? ""
          ).trim();
          if (transcript) {
            setIsRecording(false);
            speechRecRef.current = null;
            setQueryText(transcript);
            void askQuestion(transcript);
          }
        };

        rec.onerror = (event) => {
          speechRecRef.current = null;
          setIsRecording(false);
          const code = event?.error;
          if (code === "not-allowed" || code === "audio-capture") {
            setMicError(
              "مائیکروفون کی اجازت نہیں ملی۔ براہِ کرم براؤزر میں مائیک کی اجازت دیں۔"
            );
            return;
          }
          if (
            code === "network" ||
            code === "service-not-allowed" ||
            code === "language-not-supported"
          ) {
            void startMediaRecorderFallback();
            return;
          }
          if (code !== "aborted") {
            setMicError("آواز واضح سنائی نہیں دی۔ براہِ کرم دوبارہ بولیں۔");
          }
        };

        rec.onend = () => {
          speechRecRef.current = null;
          setIsRecording(false);
        };

        rec.start();
        setIsRecording(true);
        return;
      } catch {
        speechRecRef.current = null;
      }
    }

    await startMediaRecorderFallback();
  };

  return (
    <div className="min-h-screen w-full bg-[#FBF9F5] text-[#1C1917] flex flex-col">
      <header className="w-full bg-[#0F5132] text-white border-b-2 border-[#B4832C]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={goHome}
            className="flex items-center gap-2.5 text-right whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BookOpen className="w-5 h-5 text-[#E5C158] shrink-0" aria-hidden="true" />
            <span className="font-urdu-display text-xl sm:text-2xl font-bold leading-[1.9]">
              سوال جواب
            </span>
          </button>

          <button
            type="button"
            onClick={() => setAdminOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#B4832C] hover:bg-[#996D22] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
          >
            <FolderLock className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Admin</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full px-4 sm:px-6 pt-8 pb-12 sm:pt-12">
        {page === "home" && (
          <section className="w-full max-w-3xl mx-auto text-center">
            <h1 className="font-urdu-display text-4xl sm:text-5xl font-bold text-[#0F5132] leading-[2.1] text-balance">
              سوال جواب
            </h1>
            <p className="mt-1 text-base sm:text-lg text-[#57534E] font-medium leading-[1.9]">
              اپنا سوال لکھیں اور جواب پائیں
            </p>

            <form
              onSubmit={handleSubmit}
              className="mt-5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-white border border-[#D6CEBE] rounded-2xl shadow-sm p-2 focus-within:border-[#0F5132] focus-within:ring-2 focus-within:ring-[#0F5132]/15 transition-all"
            >
              <div className="flex items-center flex-1 min-w-0">
                <div className="pr-3 pl-2 text-stone-400 shrink-0" aria-hidden="true">
                  <Search className="w-5 h-5" />
                </div>
                <input
                  ref={searchInputRef}
                  type="text"
                  value={queryText}
                  onChange={(e) => {
                    setQueryText(e.target.value);
                    if (micError) setMicError(null);
                  }}
                  placeholder={
                    isRecording
                      ? "بولیں، آپ کی آواز سنی جا رہی ہے..."
                      : isTranscribing
                      ? "آواز کو تحریر میں بدلا جا رہا ہے..."
                      : "اپنا سوال یہاں لکھیں..."
                  }
                  aria-label="اپنا سوال یہاں لکھیں"
                  className="w-full min-h-[48px] bg-transparent text-base sm:text-lg text-[#1C1917] placeholder:text-stone-400 focus:outline-none text-right px-2"
                />

                <button
                  type="button"
                  onClick={() => void handleToggleMic()}
                  disabled={isTranscribing || loading}
                  aria-label={isRecording ? "ریکارڈنگ بند کریں" : "مائیک سے سوال بولیں"}
                  title={isRecording ? "ریکارڈنگ بند کریں" : "مائیک سے سوال بولیں"}
                  className={`ml-1.5 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                    isRecording
                      ? "bg-red-600 hover:bg-red-700 text-white"
                      : "bg-[#FBF9F5] hover:bg-[#E7E2D8] text-[#0F5132] border border-[#D6CEBE]"
                  } disabled:opacity-50 disabled:cursor-not-allowed`}
                >
                  {isTranscribing ? (
                    <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                  ) : isRecording ? (
                    <Square className="w-4 h-4 fill-current" aria-hidden="true" />
                  ) : (
                    <Mic className="w-5 h-5" aria-hidden="true" />
                  )}
                </button>
              </div>

              <button
                type="submit"
                disabled={loading || isRecording || isTranscribing || !queryText.trim()}
                className="min-h-[48px] px-7 py-2.5 rounded-xl bg-[#0F5132] hover:bg-[#0B3D25] disabled:bg-stone-300 disabled:cursor-not-allowed text-white text-base font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                جواب حاصل کریں
              </button>
            </form>

            <p className="mt-3 text-xs sm:text-sm text-[#57534E] leading-relaxed">
              اوپر ایڈمن فولڈر موجود ہے، اور یہاں سے براہِ راست اپنا سوال لکھ کر یا بول کر جواب پائیں — انٹرنیٹ کا ہونا لازمی ہے۔
            </p>

            {isRecording && (
              <p className="mt-3 text-sm text-red-700 font-medium">
                آپ کی آواز ریکارڈ ہو رہی ہے — بول کر ریکارڈنگ بند کریں
              </p>
            )}

            {micError && (
              <p className="mt-3 text-sm text-red-700">{micError}</p>
            )}
          </section>
        )}

        {page === "answer" && (
          <AnswerView
            submittedQuestion={submittedQuestion}
            answer={answer}
            notFoundMessage={notFoundMessage}
            loading={loading}
            error={error}
            onRetry={() => void askQuestion(submittedQuestion, false)}
            onClear={goHome}
          />
        )}
      </main>

      <AdminPanel
        open={adminOpen}
        onClose={() => setAdminOpen(false)}
        firebaseUser={firebaseUser}
      />
    </div>
  );
}
