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

export interface BookStatus {
  source: string;
  chunkCount: number;
}

export interface AdminStatusResponse {
  authenticated: boolean;
  needsSetup: boolean;
  bookStatus?: BookStatus;
}
