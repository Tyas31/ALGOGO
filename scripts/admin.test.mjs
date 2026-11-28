import assert from 'node:assert/strict';
import test from 'node:test';
import { loadService } from './load-typescript.mjs';
import { preserveAdminQuestions } from './preserve-admin-questions.mjs';
const { validateQuestionDraft } = loadService('lib/admin-question');
const { finishLevel, initialProgress } = loadService('lib/progress-state');
const valid = { type: 'choice', title: 'Algoritma', prompt: 'Pilih jawaban', options: ['A', 'B'], correctAnswer: 'A', explanation: { correct: 'A benar', wrong: 'A benar' } };

test('admin question validation rejects incomplete keys and retains duplicate ordering lines', () => {
  assert.equal(validateQuestionDraft(valid), valid);
  assert.throws(() => validateQuestionDraft({ ...valid, correctAnswer: 'C' }));
  assert.throws(() => validateQuestionDraft({ ...valid, options: ['A', 'A'] }));
  const order = { ...valid, type: 'order', stepItems: ['print(a)', 'a = 1', 'print(a)'], correctOrder: ['a = 1', 'print(a)', 'print(a)'] };
  assert.equal(validateQuestionDraft(order), order);
  assert.throws(() => validateQuestionDraft({ ...order, correctOrder: ['a = 1', 'a = 1', 'print(a)'] }));
  const write = { ...valid, type: 'write', options: undefined, correctAnswer: 'nama = input()\nprint("Halo", nama)' };
  assert.equal(validateQuestionDraft(write), write);
  // Kunci yang tidak bisa dinilai otomatis akan membuat soal mustahil dijawab benar.
  assert.throws(() => validateQuestionDraft({ ...write, correctAnswer: 'print(nama.upper())' }), /dinilai otomatis/);
  assert.throws(() => validateQuestionDraft({ ...write, correctAnswer: 'print("belum ditutup)' }), /dinilai otomatis/);
});

test('quiz completion uses the current server count after an admin adds a question', () => {
  const state = initialProgress();
  assert.equal(finishLevel(state, 1, { totalQuestions: 6, correctCount: 5 }, new Date(), 6).xpAwarded, 50);
  assert.throws(() => finishLevel(state, 1, { totalQuestions: 5, correctCount: 5 }, new Date(), 6));
});

test('curriculum seed preserves admin questions and recomputes counts without duplication', () => {
  const documents = [{ path: 'levels/1', data: { questionCount: 5 } }];
  const existing = [{ path: 'levels/1', data: { questionCount: 6, nextAdminQuestionId: 1000 } }, { path: 'levels/1/questions/1000', data: { id: 1000, source: 'admin' } }];
  const result = preserveAdminQuestions(documents, existing);
  assert.equal(result[0].data.questionCount, 6);
  assert.equal(result[0].data.nextAdminQuestionId, 1000);
  assert.deepEqual(preserveAdminQuestions(documents, existing), result);
});

test('seed keeps questions edited or deleted by an admin', () => {
  const documents = [
    { path: 'levels/2', data: { questionCount: 3 } },
    { path: 'levels/2/questions/1', data: { id: 1, title: 'MD 1' } },
    { path: 'levels/2/questions/2', data: { id: 2, title: 'MD 2' } },
    { path: 'levels/2/questions/3', data: { id: 3, title: 'MD 3' } },
  ];
  const existing = [
    { path: 'levels/2', data: { questionCount: 3, deletedQuestionIds: [3], nextAdminQuestionId: 1000 } },
    { path: 'levels/2/questions/1', data: { id: 1, title: 'MD 1' } },
    { path: 'levels/2/questions/2', data: { id: 2, title: 'Diubah admin', source: 'admin' } },
    { path: 'levels/2/questions/1000', data: { id: 1000, title: 'Baru', source: 'admin' } },
  ];
  const result = preserveAdminQuestions(documents, existing);
  assert.deepEqual(result.map((item) => item.path), ['levels/2', 'levels/2/questions/1']);
  assert.equal(result[0].data.questionCount, 3); // MD 1 + soal diubah + soal baru; soal 3 tetap terhapus
  assert.deepEqual(result[0].data.deletedQuestionIds, [3]);
  assert.equal(result[0].data.nextAdminQuestionId, 1000);
});

test('admin form round-trips existing questions and builds valid drafts', () => {
  const { formFromQuestion, draftFromForm, emptyForm } = loadService('lib/admin-question');
  const { CURRICULUM } = loadService('data/curriculum');
  for (const level of CURRICULUM) for (const question of level.questions) {
    const draft = draftFromForm(formFromQuestion(question), question);
    assert.equal(validateQuestionDraft(draft), draft, `${level.id}/${question.id}`);
    if (question.type === 'order') assert.deepEqual(draft.stepItems, question.stepItems);
    if (question.type === 'write') assert.deepEqual(draft.acceptedAnswers ?? [draft.correctAnswer], question.acceptedAnswers ?? [question.correctAnswer]);
    assert.deepEqual(draft.explanation, question.explanation);
  }
  const order = draftFromForm({ ...emptyForm('order'), title: 'T', prompt: 'P', answer: 'a = 1\nprint(a)\nprint(a)', explanationCorrect: 'ok' });
  assert.deepEqual([...order.stepItems].sort(), ['a = 1', 'print(a)', 'print(a)']);
  assert.throws(() => validateQuestionDraft({ ...valid, type: 'output', codeSnippet: undefined }), /tebak output/);
});
