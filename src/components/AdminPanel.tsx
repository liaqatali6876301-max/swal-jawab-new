import React, { useEffect, useMemo, useState } from "react";
import { signInWithPopup, signOut, type User } from "firebase/auth";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Folder,
  Loader2,
  Lock,
  LogOut,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { auth, googleProvider } from "../lib/firebase";
import {
  deleteQuestionRecord,
  fetchAllQuestionsForAdmin,
  setQuestionApproval,
} from "../lib/questionsService";
import type {
  AdminStatusResponse,
  BookStatus,
  FolderSlotMeta,
  QuestionRecord,
  TopicItem,
} from "../types";

interface AdminPanelProps {
  open: boolean;
  onClose: () => void;
  firebaseUser: User | null;
}

function formatShortDate(ms: number): string {
  if (!ms) return "—";
  try {
    return new Intl.DateTimeFormat("ur-PK", {
      year: "numeric",
      month: "short",
      day: "numeric",
    }).format(new Date(ms));
  } catch {
    return "—";
  }
}

export function AdminPanel({ open, onClose, firebaseUser }: AdminPanelProps) {
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [passcode, setPasscode] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [bookStatus, setBookStatus] = useState<BookStatus | null>(null);
  const [folders, setFolders] = useState<FolderSlotMeta[]>([]);
  const [uploadingSlot, setUploadingSlot] = useState<number | null>(null);
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);

  const [questions, setQuestions] = useState<QuestionRecord[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [questionsError, setQuestionsError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [topics, setTopics] = useState<TopicItem[]>([]);
  const [showTopicsList, setShowTopicsList] = useState(false);
  const [topicFilter, setTopicFilter] = useState("");

  useEffect(() => {
    if (!open) return;
    let active = true;

    async function checkStatus() {
      try {
        const res = await fetch("/api/admin/status", {
          headers: adminToken
            ? { Authorization: `Bearer ${adminToken}` }
            : undefined,
        });
        const data = (await res.json()) as AdminStatusResponse;
        if (!active) return;
        setNeedsSetup(Boolean(data.needsSetup));
        if (data.authenticated && data.bookStatus) {
          setBookStatus(data.bookStatus);
        }
        if (data.authenticated && Array.isArray(data.folders)) {
          setFolders(data.folders);
        }
      } catch {
        // Ignore transient status fetch failure
      }
    }

    void checkStatus();
    return () => {
      active = false;
    };
  }, [open, adminToken]);

  const loadQuestions = async () => {
    if (!firebaseUser) return;
    setLoadingQuestions(true);
    setQuestionsError(null);
    try {
      const list = await fetchAllQuestionsForAdmin();
      setQuestions(list);
    } catch {
      setQuestionsError(
        "سوالات لوڈ نہیں ہو سکے۔ یقینی بنائیں کہ آپ مالک (Owner) کے گوگل اکاؤنٹ سے لاگ ان ہیں۔"
      );
    } finally {
      setLoadingQuestions(false);
    }
  };

  useEffect(() => {
    if (open && adminToken && firebaseUser) {
      void loadQuestions();
    }
  }, [open, adminToken, firebaseUser]);

  useEffect(() => {
    if (!open || !adminToken) return;
    let active = true;
    fetch("/api/admin/topics", {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
      .then((res) => res.json())
      .then((data: { topics?: TopicItem[] }) => {
        if (active && Array.isArray(data.topics)) {
          setTopics(data.topics);
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [open, adminToken]);

  const filteredTopics = useMemo(() => {
    const q = topicFilter.trim();
    if (!q) return topics;
    return topics.filter((t) => t.title.includes(q) || String(t.id) === q);
  }, [topics, topicFilter]);

  const groupedByTopic = useMemo(() => {
    const map = new Map<
      number,
      { topicId: number; topicTitle: string; items: QuestionRecord[] }
    >();
    for (const q of questions) {
      const group = map.get(q.topicId);
      if (group) {
        group.items.push(q);
      } else {
        map.set(q.topicId, {
          topicId: q.topicId,
          topicTitle: q.topicTitle,
          items: [q],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.topicId - b.topicId);
  }, [questions]);

  if (!open) return null;

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) return;
    setAuthLoading(true);
    setAuthError(null);

    try {
      const endpoint = needsSetup ? "/api/admin/setup" : "/api/admin/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const payload = (await res.json()) as {
        token?: string;
        bookStatus?: BookStatus;
        folders?: FolderSlotMeta[];
        error?: string;
        needsSetup?: boolean;
      };

      if (!res.ok || !payload.token) {
        if (payload.needsSetup) setNeedsSetup(true);
        throw new Error(payload.error || "لاگ ان ناکام رہا۔");
      }

      setAdminToken(payload.token);
      setNeedsSetup(false);
      setPasscode("");
      if (payload.bookStatus) setBookStatus(payload.bookStatus);
      if (Array.isArray(payload.folders)) setFolders(payload.folders);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "لاگ ان ناکام رہا۔");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    if (adminToken) {
      await fetch("/api/admin/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => undefined);
    }
    setAdminToken(null);
    setQuestions([]);
    setFolders([]);
    setUploadMessage(null);
  };

  const handleFolderFileChange = async (
    slot: number,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !adminToken) return;

    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".pdf") && !lower.endsWith(".txt")) {
      setUploadMessage("براہِ کرم صرف .pdf یا .txt فائل منتخب کریں۔");
      return;
    }

    setUploadingSlot(slot);
    setUploadMessage(null);

    try {
      const contentType = lower.endsWith(".pdf")
        ? "application/pdf"
        : "text/plain";
      const res = await fetch(`/api/admin/upload-folder?slot=${slot}`, {
        method: "POST",
        headers: {
          "Content-Type": contentType,
          "X-File-Name": encodeURIComponent(file.name),
          "X-Folder-Slot": String(slot),
          Authorization: `Bearer ${adminToken}`,
        },
        body: file,
      });

      const payload = (await res.json()) as {
        ok?: boolean;
        bookStatus?: BookStatus;
        folders?: FolderSlotMeta[];
        error?: string;
      };

      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || "فائل اپ لوڈ نہیں ہو سکی۔");
      }

      if (payload.bookStatus) setBookStatus(payload.bookStatus);
      if (Array.isArray(payload.folders)) setFolders(payload.folders);
      setUploadMessage(
        `فولڈر ${slot} میں "${file.name}" کامیابی سے محفوظ اور فعال ہو گئی۔`
      );
    } catch (err) {
      setUploadMessage(
        err instanceof Error ? err.message : "فائل اپ لوڈ کرنے میں خرابی ہوئی۔"
      );
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleClearFolder = async (slot: number) => {
    if (!adminToken) return;
    setUploadingSlot(slot);
    setUploadMessage(null);
    try {
      const res = await fetch(`/api/admin/folder/${slot}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const payload = (await res.json()) as {
        ok?: boolean;
        bookStatus?: BookStatus;
        folders?: FolderSlotMeta[];
        error?: string;
      };
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || "فولڈر صاف نہیں ہو سکا۔");
      }
      if (payload.bookStatus) setBookStatus(payload.bookStatus);
      if (Array.isArray(payload.folders)) setFolders(payload.folders);
      setUploadMessage(`فولڈر ${slot} صاف کر دیا گیا ہے۔`);
    } catch (err) {
      setUploadMessage(
        err instanceof Error ? err.message : "فولڈر صاف کرنے میں خرابی ہوئی۔"
      );
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleGoogleSignIn = async () => {
    setQuestionsError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch {
      setQuestionsError("گوگل اکاؤنٹ سے لاگ ان مکمل نہیں ہو سکا۔");
    }
  };

  const handleToggleApprove = async (q: QuestionRecord) => {
    setBusyId(q.id);
    try {
      await setQuestionApproval(q.id, !q.approved);
      setQuestions((prev) =>
        prev.map((item) =>
          item.id === q.id ? { ...item, approved: !q.approved } : item
        )
      );
    } catch {
      setQuestionsError("سوال کی منظوری تبدیل کرنے میں دشواری ہوئی۔");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (qId: string) => {
    setBusyId(qId);
    try {
      await deleteQuestionRecord(qId);
      setQuestions((prev) => prev.filter((item) => item.id !== qId));
    } catch {
      setQuestionsError("سوال حذف کرنے میں دشواری ہوئی۔");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ایڈمن پینل"
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-4xl bg-[#FBF9F5] border border-[#D6CEBE] rounded-2xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="bg-[#0F5132] text-white px-6 py-4 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-[#E5C158]" aria-hidden="true" />
            <h2 className="text-lg font-bold">ایڈمن پینل</h2>
          </div>
          <div className="flex items-center gap-3">
            {adminToken && (
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs sm:text-sm text-white transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>لاگ آؤٹ</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="بند کریں"
              className="p-1.5 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto space-y-8 flex-1">
          {!adminToken ? (
            <form
              onSubmit={handlePasscodeSubmit}
              className="max-w-md mx-auto bg-white border border-[#E7E2D8] rounded-xl p-6 space-y-4"
            >
              <h3 className="text-lg font-bold text-[#1C1917]">
                {needsSetup
                  ? "پہلی بار ایڈمن پاسورڈ مقرر کریں"
                  : "ایڈمن پاسورڈ درج کریں"}
              </h3>
              <p className="text-sm text-[#57534E] leading-relaxed">
                {needsSetup
                  ? "ایڈمن پینل کھولنے کے لیے اپنا ایڈمن پاسورڈ (مثلاً admin123) مقرر کریں۔"
                  : "کتاب کی ٹیکسٹ فائل اپ لوڈ کرنے اور سوالات کی منظوری کے لیے پاسورڈ درج کریں۔"}
              </p>

              <input
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="پاسورڈ لکھیں..."
                aria-label="ایڈمن پاسورڈ"
                autoFocus
                className="w-full min-h-[44px] px-4 py-2 border border-stone-300 rounded-lg text-base text-[#1C1917] focus:outline-none focus:border-[#0F5132] focus:ring-2 focus:ring-[#0F5132]/15"
              />

              {authError && (
                <p className="text-sm text-red-700">{authError}</p>
              )}

              <button
                type="submit"
                disabled={authLoading || !passcode.trim()}
                className="w-full min-h-[44px] px-5 py-2.5 rounded-lg bg-[#0F5132] hover:bg-[#0B3D25] disabled:bg-stone-300 text-white text-sm font-medium transition-colors cursor-pointer"
              >
                {authLoading
                  ? "تصدیق ہو رہی ہے..."
                  : needsSetup
                  ? "پاسورڈ مقرر کریں اور داخل ہوں"
                  : "داخل ہوں"}
              </button>
            </form>
          ) : (
            <>
              <section className="bg-white border border-[#E7E2D8] rounded-xl p-5 sm:p-6 space-y-5">
                <div>
                  <h3 className="text-lg font-bold text-[#0F5132]">
                    ۵ پی ڈی ایف / کتاب فولڈرز (PDF Folders)
                  </h3>
                  <p className="text-sm text-[#57534E] mt-1 leading-relaxed">
                    ان ۵ فولڈرز میں الگ الگ PDF یا ٹیکسٹ فائلیں محفوظ کی جا سکتی ہیں۔ صارف جب سوال پوچھے گا تو نظام ان ۵ میں سے جس فولڈر میں بھی سب سے درست جواب ہوگا وہاں سے جواب تلاش کر کے دے گا۔
                  </p>
                  {bookStatus && (
                    <p className="text-xs text-[#855E1A] mt-2 tabular-nums">
                      فعال فولڈرز: {bookStatus.activeFolders ?? 1} / 5 · کل دستیاب حصے: {bookStatus.chunkCount}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3">
                  {(folders.length > 0
                    ? folders
                    : [1, 2, 3, 4, 5].map((slot) => ({
                        slot,
                        label: `فولڈر ${slot}`,
                        fileName: null,
                        fileType: null,
                        passageCount: 0,
                        isDefault: false,
                        uploadedAt: null,
                      }))
                  ).map((folder) => {
                    const isBusy = uploadingSlot === folder.slot;
                    const hasFile = Boolean(folder.fileName);

                    return (
                      <div
                        key={folder.slot}
                        className="border border-stone-200 rounded-xl p-4 bg-[#FBF9F5] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-lg bg-[#0F5132] text-white flex items-center justify-center shrink-0">
                            {hasFile ? (
                              <FileText className="w-5 h-5 text-[#E5C158]" aria-hidden="true" />
                            ) : (
                              <Folder className="w-5 h-5 text-white/80" aria-hidden="true" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-sm sm:text-base text-[#1C1917]">
                                {folder.label}
                              </span>
                              <span
                                className={`text-xs px-2 py-0.5 rounded-md ${
                                  hasFile
                                    ? "bg-[#0F5132]/10 text-[#0F5132] font-medium"
                                    : "bg-stone-200/70 text-[#57534E]"
                                }`}
                              >
                                {hasFile ? "فعال" : "خالی"}
                              </span>
                            </div>
                            <p className="text-xs sm:text-sm text-[#57534E] mt-0.5 truncate">
                              {folder.fileName
                                ? `${folder.fileName} (${folder.passageCount} حصے)`
                                : "کوئی PDF یا فائل اپ لوڈ نہیں کی گئی"}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <label className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F5132] hover:bg-[#0B3D25] text-white text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer min-h-[38px]">
                            {isBusy ? (
                              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                            ) : (
                              <Upload className="w-4 h-4" aria-hidden="true" />
                            )}
                            <span>
                              {isBusy
                                ? "اپ لوڈ ہو رہا ہے..."
                                : hasFile
                                ? "فائل بدلیں (PDF / TXT)"
                                : "PDF / TXT اپ لوڈ کریں"}
                            </span>
                            <input
                              type="file"
                              accept=".pdf,.txt,application/pdf,text/plain"
                              onChange={(e) => void handleFolderFileChange(folder.slot, e)}
                              disabled={uploadingSlot !== null}
                              className="sr-only"
                            />
                          </label>

                          {hasFile && !folder.isDefault && (
                            <button
                              type="button"
                              onClick={() => void handleClearFolder(folder.slot)}
                              disabled={uploadingSlot !== null}
                              title="فولڈر صاف کریں"
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-medium transition-colors cursor-pointer min-h-[38px]"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>حذف</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {uploadMessage && (
                  <p className="text-sm font-medium text-[#0F5132]">
                    {uploadMessage}
                  </p>
                )}
              </section>

              <section className="bg-white border border-[#E7E2D8] rounded-xl p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="text-lg font-bold text-[#0F5132]">
                      جمع شدہ سوالات (موضوع کے حساب سے)
                    </h3>
                    <p className="text-sm text-[#57534E] mt-1">
                      عوام کے پوچھے گئے سوالات یہاں محفوظ ہوتے ہیں۔ آپ کسی بھی سوال کو منظور (Approve) یا حذف (Delete) کر سکتے ہیں۔
                    </p>
                  </div>

                  {firebaseUser ? (
                    <div className="flex items-center gap-3 text-xs text-[#57534E]">
                      <span>{firebaseUser.email}</span>
                      <button
                        type="button"
                        onClick={() => void signOut(auth)}
                        className="text-[#0F5132] hover:underline cursor-pointer"
                      >
                        گوگل لاگ آؤٹ
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleGoogleSignIn()}
                      className="px-4 py-2 rounded-lg bg-[#B4832C] hover:bg-[#996D22] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
                    >
                      ڈیٹا بیس دیکھنے کے لیے گوگل لاگ ان کریں
                    </button>
                  )}
                </div>

                {questionsError && (
                  <p className="text-sm text-red-700">{questionsError}</p>
                )}

                {firebaseUser && loadingQuestions && (
                  <div className="py-8 flex items-center justify-center gap-2 text-sm text-[#57534E]">
                    <Loader2 className="w-4 h-4 animate-spin text-[#0F5132]" />
                    <span>جمع شدہ سوالات لوڈ ہو رہے ہیں...</span>
                  </div>
                )}

                {firebaseUser &&
                  !loadingQuestions &&
                  groupedByTopic.length === 0 && (
                    <p className="py-6 text-center text-sm text-[#57534E]">
                      ابھی تک کوئی سوال جمع نہیں ہوا ہے۔
                    </p>
                  )}

                {firebaseUser &&
                  !loadingQuestions &&
                  groupedByTopic.length > 0 && (
                    <div className="space-y-6">
                      {groupedByTopic.map((group) => (
                        <div
                          key={group.topicId}
                          className="border border-stone-200 rounded-xl overflow-hidden"
                        >
                          <div className="bg-[#FBF9F5] px-4 py-2.5 border-b border-stone-200 flex items-center justify-between gap-4">
                            <span className="font-bold text-sm text-[#0F5132]">
                              {group.topicId === 0
                                ? "نئے / زیرِ غور سوالات (جواب باقی)"
                                : `موضوع ${group.topicId}: ${group.topicTitle}`}
                            </span>
                            <span className="text-xs text-[#855E1A] tabular-nums">
                              سوالات: {group.items.length}
                            </span>
                          </div>

                          <div className="divide-y divide-stone-200">
                            {group.items.map((q) => (
                              <div
                                key={q.id}
                                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                              >
                                <div className="space-y-1 flex-1 min-w-0">
                                  <p className="text-base font-medium text-[#1C1917] leading-relaxed">
                                    {q.questionText}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#57534E] tabular-nums">
                                    <span>
                                      حالت:{" "}
                                      {q.approved ? "منظور شدہ" : "زیرِ نظر"}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span>پوچھا گیا: {q.askCount} مرتبہ</span>
                                    <span aria-hidden="true">·</span>
                                    <span>
                                      تاریخ: {formatShortDate(q.lastAskedAtMs)}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span>حصہ: {q.hissaNumber}</span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={busyId === q.id}
                                    onClick={() => void handleToggleApprove(q)}
                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer min-h-[36px] ${
                                      q.approved
                                        ? "border border-stone-300 bg-white hover:bg-stone-50 text-[#1C1917]"
                                        : "bg-[#0F5132] hover:bg-[#0B3D25] text-white"
                                    }`}
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>
                                      {q.approved
                                        ? "منظوری ختم کریں"
                                        : "Approve"}
                                    </span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={busyId === q.id}
                                    onClick={() => void handleDelete(q.id)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-medium transition-colors cursor-pointer min-h-[36px]"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Delete</span>
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
              </section>

              <section className="bg-white border border-[#E7E2D8] rounded-xl p-5 sm:p-6 space-y-4">
                <button
                  type="button"
                  onClick={() => setShowTopicsList((prev) => !prev)}
                  className="w-full flex items-center justify-between gap-4 text-right cursor-pointer"
                >
                  <div>
                    <h3 className="text-lg font-bold text-[#0F5132]">
                      خفیہ ۳۰۴ موضوعات کی مکمل فہرست ({topics.length})
                    </h3>
                    <p className="text-sm text-[#57534E] mt-0.5">
                      یہ فہرست اور کتاب کے تمام کوائف صرف ایڈمن کے لیے محفوظ ہیں
                    </p>
                  </div>
                  {showTopicsList ? (
                    <ChevronUp className="w-5 h-5 text-[#0F5132] shrink-0" />
                  ) : (
                    <ChevronDown className="w-5 h-5 text-stone-400 shrink-0" />
                  )}
                </button>

                {showTopicsList && (
                  <div className="pt-4 border-t border-stone-200 space-y-4">
                    <div className="relative max-w-sm">
                      <Search
                        className="w-4 h-4 text-stone-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={topicFilter}
                        onChange={(e) => setTopicFilter(e.target.value)}
                        placeholder="موضوع تلاش کریں..."
                        aria-label="خفیہ موضوعات میں تلاش کریں"
                        className="w-full min-h-[40px] bg-[#FBF9F5] border border-stone-300 rounded-lg pr-9 pl-3 py-1.5 text-sm text-[#1C1917] focus:outline-none focus:border-[#0F5132]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-72 overflow-y-auto pr-1">
                      {filteredTopics.map((t) => (
                        <div
                          key={t.id}
                          className="px-3 py-2 rounded-lg border border-stone-200 bg-[#FBF9F5] flex items-center justify-between gap-2 text-sm"
                        >
                          <span className="text-[#1C1917] truncate">
                            {t.id}. {t.title}
                          </span>
                          <span className="text-xs text-[#855E1A] tabular-nums shrink-0">
                            حصہ {t.hissa}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
