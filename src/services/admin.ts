import {
  collection, doc, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, startAfter,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';

import type { QuestionData } from '@/data/curriculum';
import { LEVEL_PASSING_COUNTS } from '@/lib/progress-state';

import { getFirebaseAuth } from '@/lib/firebase-auth';
import { getDatabase } from '@/lib/firebase';
import { validateQuestionDraft, type QuestionDraft } from '@/lib/admin-question';
import { invalidateLevel } from '@/services/firestore';

async function requireAdmin() {
  const user = getFirebaseAuth().currentUser;
  if (!user || (await user.getIdTokenResult()).claims.role !== 'admin') throw new Error('Fitur ini hanya tersedia untuk admin.');
  return user;
}

/** Hapus field kosong; Firestore menolak nilai undefined. */
function clean(draft: QuestionDraft) {
  return Object.fromEntries(Object.entries(draft).filter(([, value]) => value !== undefined));
}

export type AdminQuestion = QuestionData & { order: number; source?: string };
export type AdminLevel = { id: number; title: string; questionCount: number; isExam: boolean; minQuestions: number; questions: AdminQuestion[] };

/** Semua soal di satu level, termasuk bawaan MD dan tambahan/ubahan admin. */
export async function listQuestions(levelId: number): Promise<AdminLevel> {
  await requireAdmin();
  const levelRef = doc(getDatabase(), 'levels', String(levelId));
  const [level, questions] = await Promise.all([
    getDoc(levelRef),
    getDocs(query(collection(levelRef, 'questions'), orderBy('order'))),
  ]);
  if (!level.exists()) throw new Error('Level tidak ditemukan. Pastikan materi sudah diunggah.');
  return {
    id: levelId,
    title: String(level.data().title),
    questionCount: Number(level.data().questionCount),
    isExam: !!level.data().examIntro,
    minQuestions: Math.max(1, LEVEL_PASSING_COUNTS[levelId - 1] ?? 0),
    questions: questions.docs.map((entry) => entry.data() as AdminQuestion),
  };
}

export async function addQuestion(levelId: number, draft: QuestionDraft) {
  const user = await requireAdmin();
  validateQuestionDraft(draft);
  const db = getDatabase();
  const levelRef = doc(db, 'levels', String(levelId));
  const existing = await getDocs(query(collection(levelRef, 'questions'), orderBy('order', 'desc'), limit(1)));
  const order = Number(existing.docs[0]?.data().order ?? 0) + 1;
  const id = await runTransaction(db, async (transaction) => {
    const level = await transaction.get(levelRef);
    if (!level.exists()) throw new Error('Level tidak ditemukan.');
    const data = level.data();
    if (data.examIntro && !draft.reviewLevelIds?.length) throw new Error('Isi level ulasan untuk soal ujian.');
    const nextId = Number(data.nextAdminQuestionId ?? 999) + 1;
    const questionRef = doc(collection(levelRef, 'questions'), String(nextId));
    if ((await transaction.get(questionRef)).exists()) throw new Error('Nomor soal sudah digunakan. Muat ulang level.');
    transaction.set(questionRef, {
      ...clean(draft), id: nextId, order, source: 'admin', createdBy: user.uid, createdAt: serverTimestamp(),
    });
    transaction.update(levelRef, { questionCount: Number(data.questionCount) + 1, nextAdminQuestionId: nextId });
    return nextId;
  });
  invalidateLevel(levelId);
  return id;
}

/** Ubah soal yang sudah ada. Soal bawaan MD yang diubah ditandai source: 'admin' agar seed tidak menimpanya. */
export async function updateQuestion(levelId: number, questionId: number, draft: QuestionDraft) {
  const user = await requireAdmin();
  validateQuestionDraft(draft);
  const db = getDatabase();
  const levelRef = doc(db, 'levels', String(levelId));
  const questionRef = doc(collection(levelRef, 'questions'), String(questionId));
  await runTransaction(db, async (transaction) => {
    const [level, question] = await Promise.all([transaction.get(levelRef), transaction.get(questionRef)]);
    if (!level.exists() || !question.exists()) throw new Error('Soal tidak ditemukan. Muat ulang daftar soal.');
    if (level.data().examIntro && !draft.reviewLevelIds?.length) throw new Error('Isi level ulasan untuk soal ujian.');
    const old = question.data();
    transaction.set(questionRef, {
      ...clean(draft), id: questionId, order: Number(old.order), source: 'admin',
      ...(old.createdBy ? { createdBy: old.createdBy, createdAt: old.createdAt } : {}),
      updatedBy: user.uid, updatedAt: serverTimestamp(),
    });
  });
  invalidateLevel(levelId);
}

/** Hapus soal. Jumlah soal tidak boleh kurang dari 1 (latihan) atau batas lulus (ujian). */
export async function deleteQuestion(levelId: number, questionId: number) {
  await requireAdmin();
  const db = getDatabase();
  const levelRef = doc(db, 'levels', String(levelId));
  const questionRef = doc(collection(levelRef, 'questions'), String(questionId));
  await runTransaction(db, async (transaction) => {
    const [level, question] = await Promise.all([transaction.get(levelRef), transaction.get(questionRef)]);
    if (!level.exists() || !question.exists()) throw new Error('Soal tidak ditemukan. Muat ulang daftar soal.');
    const questionCount = Number(level.data().questionCount) - 1;
    const minimum = Math.max(1, LEVEL_PASSING_COUNTS[levelId - 1] ?? 0);
    if (questionCount < minimum) throw new Error(`Level ini minimal harus punya ${minimum} soal.`);
    const deletedQuestionIds = [...((level.data().deletedQuestionIds as number[] | undefined) ?? []), questionId];
    transaction.delete(questionRef);
    transaction.update(levelRef, { questionCount, deletedQuestionIds });
  });
  invalidateLevel(levelId);
}

export type AdminStudent = { uid: string; name: string; email: string };
export async function listStudents(): Promise<AdminStudent[]> {
  const admin = await requireAdmin();
  const snapshots = await getDocs(collection(getDatabase(), 'users'));
  return snapshots.docs.filter((entry) => entry.id !== admin.uid).map((entry) => ({
    uid: entry.id, name: String(entry.data().displayName), email: String(entry.data().email),
  })).sort((a, b) => a.name.localeCompare(b.name));
}

export type AdminAttempt = { id: string; levelId: number; score: number; correctCount: number; totalQuestions: number; completedAt: number | null };
export async function listStudentAttempts(uid: string, after?: QueryDocumentSnapshot) {
  await requireAdmin();
  const base = collection(getDatabase(), 'users', uid, 'attempts');
  const snapshots = await getDocs(query(base, orderBy('completedAt', 'desc'), ...(after ? [startAfter(after)] : []), limit(30)));
  return {
    attempts: snapshots.docs.map((entry): AdminAttempt => ({
      id: entry.id, levelId: Number(entry.data().levelId), score: Number(entry.data().score),
      correctCount: Number(entry.data().correctCount), totalQuestions: Number(entry.data().totalQuestions),
      completedAt: entry.data().completedAt?.toMillis?.() ?? null,
    })),
    cursor: snapshots.docs.length === 30 ? snapshots.docs.at(-1) : undefined,
  };
}
