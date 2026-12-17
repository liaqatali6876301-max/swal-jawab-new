export interface TopicItem {
  id: number;
  title: string;
  hissa: number;
}

export interface AnswerPayload {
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
}

export type AskApiResult =
  | ({ found: true } & AnswerPayload)
  | { found: false; message: string; pendingRecord?: AnswerPayload };

export interface QuestionRecord extends AnswerPayload {
  id: string;
  askCount: number;
  approved: boolean;
  createdAtMs: number;
  lastAskedAtMs: number;
}

export interface FolderSlotMeta {
  slot: number;
  label: string;
  fileName: string | null;
  fileType: "pdf" | "txt" | "builtin" | null;
  passageCount: number;
  isDefault: boolean;
  uploadedAt: string | null;
}

export interface BookStatus {
  source: string;
  chunkCount: number;
  activeFolders?: number;
}

export interface AdminStatusResponse {
  authenticated: boolean;
  needsSetup: boolean;
  bookStatus?: BookStatus;
  folders?: FolderSlotMeta[];
}
