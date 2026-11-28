// Seed tidak boleh menimpa perubahan dari Panel Admin:
// - soal bertanda source: 'admin' (soal baru, atau soal bawaan MD yang diubah admin) dipertahankan;
// - soal bawaan yang dihapus admin (tercatat di deletedQuestionIds level) tidak dibuat ulang.
// Soal bawaan MD memakai ID di bawah 1000; soal baru admin memakai ID mulai 1000.
export function preserveAdminQuestions(documents, existing) {
  const byPath = new Map(existing.map((item) => [item.path, item.data]));
  const isLevel = (path) => path.split('/').length === 2;
  const skipped = new Map();
  const kept = documents.filter((item) => {
    const match = item.path.match(/^levels\/(\d+)\/questions\/(\d+)$/);
    if (!match) return true;
    const level = byPath.get(`levels/${match[1]}`);
    const deleted = (level?.deletedQuestionIds ?? []).includes(Number(match[2]));
    const editedByAdmin = byPath.get(item.path)?.source === 'admin';
    if (!deleted && !editedByAdmin) return true;
    skipped.set(`levels/${match[1]}`, (skipped.get(`levels/${match[1]}`) ?? 0) + 1);
    return false;
  });
  return kept.map((item) => {
    if (!isLevel(item.path)) return item;
    const metadata = byPath.get(item.path);
    const adminQuestions = existing.filter((extra) => extra.path.startsWith(`${item.path}/questions/`) && extra.data.source === 'admin');
    const deletedQuestionIds = metadata?.deletedQuestionIds ?? [];
    if (!adminQuestions.length && !deletedQuestionIds.length) return item;
    const data = { ...item.data, questionCount: item.data.questionCount - (skipped.get(item.path) ?? 0) + adminQuestions.length };
    const newIds = adminQuestions.map((question) => question.data.id).filter((id) => id >= 1000);
    if (metadata?.nextAdminQuestionId !== undefined || newIds.length) data.nextAdminQuestionId = Math.max(metadata?.nextAdminQuestionId ?? 999, ...newIds);
    if (deletedQuestionIds.length) data.deletedQuestionIds = deletedQuestionIds;
    return { ...item, data };
  });
}
