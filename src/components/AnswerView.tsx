import { useState } from "react";
import { Check, Copy, Loader2, RotateCcw } from "lucide-react";
import type { AnswerPayload } from "../types";

interface AnswerViewProps {
  submittedQuestion: string;
  answer: AnswerPayload | null;
  notFoundMessage: string | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onClear: () => void;
}

export function AnswerView({
  submittedQuestion,
  answer,
  notFoundMessage,
  loading,
  error,
  onRetry,
  onClear,
}: AnswerViewProps) {
  const [copied, setCopied] = useState(false);

  if (!loading && !error && !answer && !notFoundMessage) {
    return null;
  }

  const handleCopy = async () => {
    if (!answer) return;
    const parts = [
      `سوال: ${answer.questionText}`,
      "",
      `۱۔ مسئلے کی وضاحت:\n${answer.answerSummary}`,
    ];
    if (answer.quranVerse) {
      parts.push("", `۲۔ قرآنِ مجید کی آیت:\n${answer.quranVerse}`);
    }
    if (answer.hadithRef) {
      parts.push("", `۳۔ حدیثِ نبوی کا حوالہ:\n${answer.hadithRef}`);
    }

    try {
      await navigator.clipboard.writeText(parts.join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <section
      aria-live="polite"
      className="w-full max-w-3xl mx-auto"
    >
      <div className="mb-4 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onClear}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#D6CEBE] bg-white hover:bg-stone-50 text-sm font-medium text-[#0F5132] transition-colors cursor-pointer min-h-[40px]"
        >
          <span>نیا سوال پوچھیں / واپس</span>
        </button>
      </div>

      <div className="bg-white border border-[#D6CEBE] rounded-2xl shadow-sm overflow-hidden">
      <div className="h-1 w-full bg-gradient-to-l from-[#0F5132] via-[#B4832C] to-[#0F5132]" />

      <div className="p-6 sm:p-8">
        {loading && (
          <div className="py-10 flex flex-col items-center justify-center text-center">
            <Loader2
              className="w-7 h-7 text-[#0F5132] animate-spin mb-4"
              aria-hidden="true"
            />
            <p className="text-lg font-medium text-[#1C1917] leading-relaxed">
              جواب تلاش کیا جا رہا ہے...
            </p>
            <p className="mt-2 text-sm text-[#57534E] max-w-xl">
              {submittedQuestion}
            </p>
          </div>
        )}

        {!loading && error && (
          <div className="py-6 text-center">
            <p className="text-base sm:text-lg font-medium text-[#1C1917] leading-relaxed">
              {error}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F5132] hover:bg-[#0B3D25] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[42px]"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>دوبارہ کوشش کریں</span>
              </button>
              <button
                type="button"
                onClick={onClear}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-[#1C1917] text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[42px]"
              >
                <span>بند کریں</span>
              </button>
            </div>
          </div>
        )}

        {!loading && !error && notFoundMessage && (
          <div className="py-6 text-center">
            <p className="text-lg sm:text-xl font-semibold text-[#1C1917] leading-[2.0]">
              {notFoundMessage}
            </p>
            <p className="mt-2 text-sm text-[#57534E]">
              سوال: {submittedQuestion}
            </p>
            <button
              type="button"
              onClick={onClear}
              className="mt-5 px-5 py-2 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-sm font-medium text-[#1C1917] transition-colors cursor-pointer min-h-[40px]"
            >
              نیا سوال لکھیں
            </button>
          </div>
        )}

        {!loading && !error && answer && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex-1 min-w-0">
                <h2 className="text-xl sm:text-2xl font-bold text-[#1C1917] leading-[2.0]">
                  سوال: {answer.questionText}
                </h2>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-xs sm:text-sm text-[#57534E] hover:text-[#1C1917] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#0F5132]" aria-hidden="true" />
                      <span>کاپی ہو گیا</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>کاپی کریں</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="border-b border-stone-200" />

            <div className="space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-[#0F5132] mb-2">
                  جواب
                </h3>
                <p className="text-[17px] sm:text-[18px] text-[#292524] leading-[2.15] whitespace-pre-line">
                  {answer.answerSummary}
                </p>
              </div>

              {answer.quranVerse && (
                <div className="pt-4 border-t border-stone-100">
                  <h3 className="text-sm font-semibold text-[#0F5132] mb-2">
                    قرآنِ مجید کی آیت
                  </h3>
                  <p className="text-[17px] sm:text-[18px] text-[#1C1917] bg-[#FBF9F5] border border-[#E7E2D8] rounded-xl p-4 leading-[2.1] whitespace-pre-line">
                    {answer.quranVerse}
                  </p>
                </div>
              )}

              {answer.hadithRef && (
                <div className="pt-4 border-t border-stone-100">
                  <h3 className="text-sm font-semibold text-[#0F5132] mb-2">
                    حدیثِ نبوی کا حوالہ
                  </h3>
                  <p className="text-[17px] sm:text-[18px] text-[#1C1917] bg-[#FBF9F5] border border-[#E7E2D8] rounded-xl p-4 leading-[2.1] whitespace-pre-line">
                    {answer.hadithRef}
                  </p>
                </div>
              )}

              <div className="pt-4 border-t border-[#E7E2D8] flex flex-wrap items-center justify-end gap-4">
                <button
                  type="button"
                  onClick={onClear}
                  className="text-sm font-medium text-[#0F5132] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  نیا سوال پوچھیں
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      </div>
    </section>
  );
}
