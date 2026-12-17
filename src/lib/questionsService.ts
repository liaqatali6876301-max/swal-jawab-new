import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "./firebase";
import type { AnswerPayload, QuestionRecord } from "../types";

function toDateMillis(ts: Timestamp | undefined | null): number {
  if (!ts || typeof ts.toMillis !== "function") return 0;
  return ts.toMillis();
}

function mapDocToRecord(
  id: string,
  data: Record<string, unknown>
): QuestionRecord {
  return {
    id,
    questionId: id,
    questionText: String(data.questionText ?? ""),
    normalizedKey: String(data.normalizedKey ?? ""),
    topicId: Number(data.topicId ?? 0),
    topicTitle: String(data.topicTitle ?? ""),
    hissaNumber: Number(data.hissaNumber ?? 1),
    answerSummary: String(data.answerSummary ?? ""),
    quranVerse: String(data.quranVerse ?? ""),
    hadithRef: String(data.hadithRef ?? ""),
    sourceLine: String(data.sourceLine ?? ""),
    askCount: Number(data.askCount ?? 1),
    approved: Boolean(data.approved),
    createdAtMs: toDateMillis(data.createdAt as Timestamp | undefined),
    lastAskedAtMs: toDateMillis(data.lastAskedAt as Timestamp | undefined),
  };
}

export async function recordQuestionInFirestore(
  payload: AnswerPayload
): Promise<{ askCount: number; approved: boolean }> {
  const path = `questions/${payload.questionId}`;
  const docRef = doc(db, "questions", payload.questionId);

  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const existingData = snap.data();
      const prevCount = Number(existingData.askCount ?? 1);
      await updateDoc(docRef, {
        askCount: increment(1),
        lastAskedAt: serverTimestamp(),
      });
      return {
        askCount: prevCount + 1,
        approved: Boolean(existingData.approved),
      };
    }

    await setDoc(docRef, {
      questionText: payload.questionText.slice(0, 500),
      normalizedKey: payload.normalizedKey.slice(0, 500),
      topicId: payload.topicId,
      topicTitle: payload.topicTitle.slice(0, 120),
      hissaNumber: payload.hissaNumber,
      answerSummary: payload.answerSummary.slice(0, 4000),
      quranVerse: payload.quranVerse.slice(0, 1500),
      hadithRef: payload.hadithRef.slice(0, 2000),
      sourceLine: payload.sourceLine.slice(0, 200),
      askCount: 1,
      approved: false,
      createdAt: serverTimestamp(),
      lastAskedAt: serverTimestamp(),
    });

    return { askCount: 1, approved: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchApprovedQuestionsByTopic(
  topicId: number
): Promise<QuestionRecord[]> {
  const path = "questions";
  try {
    const q = query(
      collection(db, path),
      where("topicId", "==", topicId),
      where("approved", "==", true),
      limit(100)
    );
    const snapshot = await getDocs(q);
    const list = snapshot.docs.map((d) =>
      mapDocToRecord(d.id, d.data() as Record<string, unknown>)
    );
    return list.sort((a, b) => {
      if (b.askCount !== a.askCount) return b.askCount - a.askCount;
      return b.lastAskedAtMs - a.lastAskedAtMs;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllQuestionsForAdmin(): Promise<QuestionRecord[]> {
  const path = "questions";
  try {
    const q = query(collection(db, path), limit(300));
    const snapshot = await getDocs(q);
    const list = snapshot.docs.map((d) =>
      mapDocToRecord(d.id, d.data() as Record<string, unknown>)
    );
    return list.sort((a, b) => {
      if (b.askCount !== a.askCount) return b.askCount - a.askCount;
      return b.lastAskedAtMs - a.lastAskedAtMs;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function setQuestionApproval(
  questionId: string,
  approved: boolean
): Promise<void> {
  const path = `questions/${questionId}`;
  try {
    await updateDoc(doc(db, "questions", questionId), { approved });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteQuestionRecord(questionId: string): Promise<void> {
  const path = `questions/${questionId}`;
  try {
    await deleteDoc(doc(db, "questions", questionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
