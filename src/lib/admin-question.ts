import type { QuestionData } from '@/data/curriculum';
import { normalizedPython } from '@/lib/quiz-answers';

export type QuestionDraft = Omit<QuestionData, 'id'>;

export function validateQuestionDraft(draft: QuestionDraft) {
  const text = (value: unknown, max = 10000): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
  const list = (value: unknown, min: number, max: number): value is string[] =>
    Array.isArray(value) && value.length >= min && value.length <= max && value.every((item) => text(item, 2000));
  if (!text(draft.title, 200) || !text(draft.prompt) || !text(draft.explanation?.correct) || !text(draft.explanation?.wrong)) {
    throw new Error('Lengkapi judul, pertanyaan, dan pembahasan soal.');
  }
  if (draft.codeSnippet && draft.codeSnippet.length > 10000) throw new Error('Contoh kode terlalu panjang.');
  if (draft.type === 'output' && !text(draft.codeSnippet)) throw new Error('Soal tebak output wajib berisi kode yang hasilnya ditebak siswa.');
  if (draft.type === 'choice' || draft.type === 'output') {
    if (!list(draft.options, 2, 8) || new Set(draft.options).size !== draft.options.length || !draft.options.includes(draft.correctAnswer)) {
      throw new Error('Isi 2–8 pilihan yang berbeda dan pastikan kunci jawaban sama dengan salah satu pilihan.');
    }
  } else if (draft.type === 'blank') {
    if (!list(draft.chips, 2, 12) || !draft.chips.includes(draft.correctAnswer) || !text(draft.codeTemplate) || !/_{3,}/.test(draft.codeTemplate)) {
      throw new Error('Isi pilihan, kunci jawaban, dan kode dengan bagian kosong berupa ___.');
    }
  } else if (draft.type === 'order') {
    if (!list(draft.stepItems, 2, 20) || !list(draft.correctOrder, 2, 20) ||
        JSON.stringify([...draft.stepItems].sort()) !== JSON.stringify([...draft.correctOrder].sort())) {
      throw new Error('Urutan jawaban harus memuat semua baris kode, termasuk baris yang berulang.');
    }
  } else if (draft.type === 'write') {
    if (!text(draft.correctAnswer)) throw new Error('Isi contoh kode jawaban yang benar.');
    // Jawaban yang tidak bisa dibaca penilai otomatis membuat soal mustahil dijawab benar.
    if ([draft.correctAnswer, ...(draft.acceptedAnswers ?? [])].some((code) => normalizedPython(code) === null)) {
      throw new Error('Kode jawaban belum bisa dinilai otomatis. Periksa tanda kutip, kurung, dan indentasi, '
        + 'serta hindari pemanggilan method seperti .upper().');
    }
  } else throw new Error('Jenis soal tidak dikenal.');
  if (draft.acceptedAnswers && !list(draft.acceptedAnswers, 1, 12)) throw new Error('Variasi jawaban tidak valid.');
  if (draft.reviewLevelIds && (!Array.isArray(draft.reviewLevelIds) || draft.reviewLevelIds.length > 30 ||
      draft.reviewLevelIds.some((id) => !Number.isInteger(id) || id < 1 || id > 30))) throw new Error('Level ulasan harus berada di antara 1 dan 30.');
  return draft;
}

/** Isi formulir Panel Admin (semua berupa teks). */
export type QuestionForm = {
  type: QuestionData['type'];
  title: string;
  prompt: string;
  code: string;
  options: string;
  answer: string;
  explanationCorrect: string;
  explanationWrong: string;
  review: string;
};

export const ANSWER_SEPARATOR = '---';
const lines = (value: string) => value.split('\n').map((line) => line.trimEnd()).filter((line) => line.trim());

export function emptyForm(type: QuestionData['type'] = 'choice'): QuestionForm {
  return { type, title: '', prompt: '', code: '', options: '', answer: '', explanationCorrect: '', explanationWrong: '', review: '' };
}

/** Soal yang sudah ada → isi formulir untuk diubah. */
export function formFromQuestion(question: QuestionData): QuestionForm {
  const answers = question.type === 'write' ? question.acceptedAnswers ?? [question.correctAnswer] : [];
  return {
    type: question.type,
    title: question.title,
    prompt: question.prompt,
    code: question.type === 'blank' ? question.codeTemplate ?? '' : question.codeSnippet ?? '',
    options: (question.type === 'blank' ? question.chips ?? [] : question.options ?? []).join('\n'),
    answer: question.type === 'order' ? (question.correctOrder ?? []).join('\n')
      : question.type === 'write' ? answers.join(`\n${ANSWER_SEPARATOR}\n`) : question.correctAnswer,
    explanationCorrect: question.explanation.correct,
    explanationWrong: question.explanation.wrong,
    review: (question.reviewLevelIds ?? []).join(', '),
  };
}

function shuffled(items: string[]) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  // Jangan biarkan hasil acakan sama dengan jawaban benar.
  if (result.length > 1 && result.every((item, index) => item === items[index])) result.push(result.shift()!);
  return result;
}

/** Isi formulir → draf soal siap disimpan. previous dipakai agar urutan acak soal susun tidak berubah tanpa perlu. */
export function draftFromForm(form: QuestionForm, previous?: QuestionData): QuestionDraft {
  const code = form.code.replace(/\s+$/, '');
  const draft: QuestionDraft = {
    type: form.type,
    title: form.title.trim(),
    prompt: form.prompt.trim(),
    correctAnswer: form.answer.trim(),
    explanation: { correct: form.explanationCorrect.trim(), wrong: (form.explanationWrong.trim() || form.explanationCorrect.trim()) },
  };
  if (form.review.trim()) draft.reviewLevelIds = form.review.split(',').map((value) => Number(value.trim()));
  if (form.type === 'choice' || form.type === 'output') {
    draft.options = lines(form.options).map((line) => line.trim());
    if (code) draft.codeSnippet = code;
  } else if (form.type === 'blank') {
    draft.chips = lines(form.options).map((line) => line.trim());
    draft.codeTemplate = code;
  } else if (form.type === 'order') {
    draft.correctOrder = lines(form.answer);
    draft.correctAnswer = draft.correctOrder.join('\n');
    const same = previous?.stepItems && JSON.stringify([...previous.stepItems].sort()) === JSON.stringify([...draft.correctOrder].sort());
    draft.stepItems = same ? [...previous!.stepItems!] : shuffled(draft.correctOrder);
  } else if (form.type === 'write') {
    const answers = form.answer.split(new RegExp(`^\\s*${ANSWER_SEPARATOR}\\s*$`, 'm')).map((value) => value.replace(/^\n+|\s+$/g, '')).filter(Boolean);
    draft.correctAnswer = answers[0] ?? '';
    if (answers.length > 1) draft.acceptedAnswers = answers;
    if (code) draft.codeSnippet = code;
  }
  return draft;
}
