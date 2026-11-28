import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { QueryDocumentSnapshot } from 'firebase/firestore';

import { Button } from '@/components/ngulik/button';
import { Screen } from '@/components/ngulik/screen';
import { Text } from '@/components/ngulik/text';
import { TextField } from '@/components/ngulik/text-field';
import { Colors, Radius, Spacing } from '@/constants/theme';
import type { QuestionType } from '@/data/curriculum';
import { LEVEL_CATALOG } from '@/data/level-catalog';
import { errorMessage } from '@/lib/errors';
import {
  ANSWER_SEPARATOR, draftFromForm, emptyForm, formFromQuestion, type QuestionForm,
} from '@/lib/admin-question';
import {
  addQuestion, deleteQuestion, listQuestions, listStudentAttempts, listStudents, updateQuestion,
  type AdminAttempt, type AdminLevel, type AdminQuestion, type AdminStudent,
} from '@/services/admin';

type FieldHelp = { label: string; hint: string; placeholder?: string };
type TypeInfo = { label: string; example: string; code?: FieldHelp & { required: boolean }; options?: FieldHelp; answer: FieldHelp };

/** Keterangan pengisian per jenis soal. */
const TYPES: Record<QuestionType, TypeInfo> = {
  choice: {
    label: 'Pilihan ganda',
    example: 'Judul: "Pilihan Ganda: Tipe Data Kelas" · Pilihan (satu per baris): int, float, str, bool · Kunci: str',
    code: { label: 'Kode pendukung (opsional)', hint: 'Isi hanya bila pertanyaan merujuk ke potongan kode.', required: false },
    options: { label: 'Pilihan jawaban', hint: '2–8 pilihan, satu pilihan per baris. Semua pilihan harus berbeda.', placeholder: 'int\nfloat\nstr\nbool' },
    answer: { label: 'Kunci jawaban', hint: 'Salin persis salah satu pilihan di atas, termasuk huruf besar/kecil, spasi, dan tanda kutip.', placeholder: 'str' },
  },
  blank: {
    label: 'Isi bagian kosong',
    example: 'Kode: print(___) · Chip (satu per baris): nama, "nama", Nama · Kunci: nama',
    code: { label: 'Kode dengan bagian kosong', hint: 'Wajib. Tulis kode lengkap lalu ganti bagian yang harus diisi siswa dengan ___ (tiga garis bawah).', placeholder: 'nama = "Rani"\nprint(___)', required: true },
    options: { label: 'Pilihan chip', hint: '2–12 chip, satu per baris. Siswa memilih satu chip untuk mengisi ___.', placeholder: 'nama\n"nama"\nNama' },
    answer: { label: 'Chip yang benar', hint: 'Salin persis salah satu chip di atas.', placeholder: 'nama' },
  },
  order: {
    label: 'Susun kode / langkah',
    example: 'Baris benar: ambil sikat → beri pasta → sikat gigi → berkumur (satu per baris)',
    answer: { label: 'Baris dalam urutan BENAR', hint: '2–20 baris, satu langkah atau satu baris kode per baris, dari pertama sampai terakhir. Spasi indentasi dipertahankan. Aplikasi mengacak urutannya sendiri untuk siswa.', placeholder: 'umur = 15\nif umur >= 13:\n    print("Remaja")' },
  },
  output: {
    label: 'Tebak output',
    example: 'Kode: print(2 + 3 * 4) · Pilihan: 20 / 14 / 24 · Kunci: 14',
    code: { label: 'Kode yang ditebak hasilnya', hint: 'Wajib. Kode Python yang dijalankan; siswa menebak apa yang tampil di layar.', placeholder: 'x = 5\nprint(x * 2)', required: true },
    options: { label: 'Pilihan hasil', hint: '2–8 kemungkinan hasil, satu per baris. Hasil beberapa baris belum didukung.', placeholder: '10\n52\nx * 2' },
    answer: { label: 'Hasil yang benar', hint: 'Salin persis salah satu pilihan hasil.', placeholder: '10' },
  },
  write: {
    label: 'Tulis kode',
    example: 'Pertanyaan: "Tampilkan Selamat pagi!" · Kunci: print("Selamat pagi!")',
    code: { label: 'Kode awal / petunjuk (opsional)', hint: 'Ditampilkan di atas kolom jawaban siswa.', required: false },
    answer: {
      label: 'Kunci kode',
      hint: `Kode Python yang benar. Saat dinilai, nama variabel dan jenis tanda kutip boleh berbeda, tetapi teks, urutan, dan indentasi harus sama. Untuk beberapa jawaban yang diterima, pisahkan dengan baris berisi ${ANSWER_SEPARATOR} saja. Hindari pemanggilan method seperti .upper().`,
      placeholder: `print("Selamat pagi!")\n${ANSWER_SEPARATOR}\nprint('Selamat pagi!')`,
    },
  },
};

const sourceLabel = (question: AdminQuestion) => question.source !== 'admin' ? 'Bawaan materi' : question.id >= 1000 ? 'Tambahan admin' : 'Diubah admin';

export default function AdminScreen() {
  const [pane, setPane] = useState<'questions' | 'grades'>('questions');
  return <Screen header={<View style={styles.header}>
    <Pressable accessibilityRole="button" onPress={() => router.back()}><Text color="primaryDepth">‹ Kembali</Text></Pressable>
    <Text variant="headline">Panel Admin</Text>
    <View style={styles.row}>
      <Chip label="Bank Soal" active={pane === 'questions'} onPress={() => setPane('questions')} />
      <Chip label="Nilai Peserta" active={pane === 'grades'} onPress={() => setPane('grades')} />
    </View>
  </View>}>
    {pane === 'questions' ? <QuestionBank /> : <Grades />}
  </Screen>;
}

function QuestionBank() {
  const [levelId, setLevelId] = useState(1);
  const [level, setLevel] = useState<AdminLevel | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [editing, setEditing] = useState<{ question?: AdminQuestion } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listQuestions(levelId).then((data) => {
      if (!cancelled) { setLevel(data); setError(''); setLoading(false); }
    }).catch((failure) => {
      if (!cancelled) { setLevel(null); setError(errorMessage(failure)); setLoading(false); }
    });
    return () => { cancelled = true; };
  }, [levelId, reload]);

  const refresh = () => { setLoading(true); setConfirmDelete(null); setReload((value) => value + 1); };

  const move = (step: number) => {
    setMessage('');
    setEditing(null);
    setConfirmDelete(null);
    setLoading(true);
    setLevelId((id) => Math.min(LEVEL_CATALOG.length, Math.max(1, id + step)));
  };

  const remove = async (question: AdminQuestion) => {
    if (confirmDelete !== question.id) { setConfirmDelete(question.id); return; }
    setBusy(true); setError(''); setMessage('');
    try {
      await deleteQuestion(levelId, question.id);
      setMessage(`Soal "${question.title}" dihapus.`);
      refresh();
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); setConfirmDelete(null); }
  };

  if (editing) {
    return <QuestionEditor
      levelId={levelId}
      isExam={!!level?.isExam}
      question={editing.question}
      onCancel={() => setEditing(null)}
      onSaved={(text) => { setEditing(null); setMessage(text); refresh(); }}
    />;
  }

  const catalog = LEVEL_CATALOG.find((item) => item.id === levelId);
  const canDelete = !!level && level.questionCount > level.minQuestions;
  return <View style={styles.stack}>
    <View style={styles.levelBar}>
      <Pressable accessibilityRole="button" accessibilityLabel="Level sebelumnya" disabled={levelId === 1} onPress={() => move(-1)} style={[styles.arrow, levelId === 1 && styles.dim]}><Text variant="headline">‹</Text></Pressable>
      <View style={styles.levelText}>
        <Text variant="label" color="inkSoft">LEVEL {levelId} DARI {LEVEL_CATALOG.length}</Text>
        <Text variant="bodyStrong" numberOfLines={2}>{catalog?.title}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Level berikutnya" disabled={levelId === LEVEL_CATALOG.length} onPress={() => move(1)} style={[styles.arrow, levelId === LEVEL_CATALOG.length && styles.dim]}><Text variant="headline">›</Text></Pressable>
    </View>
    {level && <Text color="inkSoft">{level.questionCount} soal di level ini{level.isExam ? ` · ujian, minimal ${level.minQuestions} soal` : ''}. Perubahan langsung dipakai di kuis siswa.</Text>}
    {!!message && <Text accessibilityRole="alert" color="primaryDepth">{message}</Text>}
    {!!error && <Text accessibilityRole="alert" color="danger">{error}</Text>}
    <Button label="+ Tambah Soal Baru" disabled={loading || !level} onPress={() => { setMessage(''); setEditing({}); }} />
    {loading && <Text>Memuat soal...</Text>}
    {!loading && level?.questions.map((question, index) => <View key={question.id} style={styles.card}>
      <View style={styles.cardTop}>
        <Text variant="label" color="primaryDepth">#{index + 1} · {TYPES[question.type]?.label ?? question.type}</Text>
        <Text variant="caption" color="inkSoft" style={styles.badge}>{sourceLabel(question)}</Text>
      </View>
      <Text variant="bodyStrong">{question.title}</Text>
      <Text variant="caption" color="inkSoft" numberOfLines={2}>{question.prompt}</Text>
      <View style={styles.row}>
        <Chip label="Ubah" onPress={() => { setMessage(''); setEditing({ question }); }} disabled={busy} />
        <Chip
          label={confirmDelete === question.id ? 'Ketuk lagi untuk hapus' : 'Hapus'}
          danger
          disabled={busy || !canDelete}
          onPress={() => remove(question)}
        />
      </View>
    </View>)}
    {level && !canDelete && <Text variant="caption" color="inkSoft">Soal tidak bisa dihapus lagi karena level ini minimal harus punya {level.minQuestions} soal. Soal masih bisa diubah.</Text>}
  </View>;
}

function QuestionEditor({ levelId, isExam, question, onCancel, onSaved }: {
  levelId: number; isExam: boolean; question?: AdminQuestion; onCancel: () => void; onSaved: (message: string) => void;
}) {
  const [form, setForm] = useState<QuestionForm>(() => question ? formFromQuestion(question) : emptyForm());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const info = TYPES[form.type];
  const set = (key: keyof QuestionForm) => (value: string) => setForm((previous) => ({ ...previous, [key]: value }));

  const save = async () => {
    if (saving.current) return;
    saving.current = true; setBusy(true); setError('');
    try {
      if (info.code?.required && !form.code.trim()) throw new Error(`${info.code.label} wajib diisi.`);
      const draft = draftFromForm(form, question);
      if (question) {
        await updateQuestion(levelId, question.id, draft);
        onSaved(`Soal "${draft.title}" diperbarui.`);
      } else {
        await addQuestion(levelId, draft);
        onSaved(`Soal "${draft.title}" ditambahkan ke Level ${levelId}.`);
      }
    } catch (failure) { setError(errorMessage(failure)); }
    finally { saving.current = false; setBusy(false); }
  };

  return <View style={styles.stack}>
    <Text variant="headline">{question ? 'Ubah Soal' : 'Tambah Soal'} · Level {levelId}</Text>
    {question
      ? <Text color="inkSoft">Jenis soal: {info.label}. Jenis tidak bisa diganti; hapus lalu buat soal baru bila perlu.</Text>
      : <>
        <Text variant="label" color="inkSoft">Jenis soal</Text>
        <View style={styles.row}>{(Object.keys(TYPES) as QuestionType[]).map((type) =>
          <Chip key={type} label={TYPES[type].label} active={form.type === type} disabled={busy}
            onPress={() => setForm((previous) => ({ ...previous, type, options: '', answer: '', code: '' }))} />)}</View>
      </>}
    <View style={styles.example}>
      <Text variant="label" color="primaryDepth">Contoh pengisian {info.label.toLowerCase()}</Text>
      <Text variant="caption" color="inkSoft">{info.example}</Text>
    </View>

    <Field label="Judul soal" hint='Maks. 200 karakter. Awali dengan jenis soal agar mudah dicari, mis. "Pilihan Ganda: Tipe Data".' value={form.title} onChange={set('title')} busy={busy} placeholder="Pilihan Ganda: …" />
    <Field label="Pertanyaan" hint="Kalimat yang dibaca siswa. Jelaskan dengan jelas apa yang harus dilakukan." value={form.prompt} onChange={set('prompt')} busy={busy} multiline />
    {info.code && <Field label={info.code.label} hint={info.code.hint} value={form.code} onChange={set('code')} busy={busy} multiline code placeholder={info.code.placeholder} />}
    {info.options && <Field label={info.options.label} hint={info.options.hint} value={form.options} onChange={set('options')} busy={busy} multiline code placeholder={info.options.placeholder} />}
    <Field label={info.answer.label} hint={info.answer.hint} value={form.answer} onChange={set('answer')} busy={busy} multiline={form.type === 'order' || form.type === 'write'} code placeholder={info.answer.placeholder} />
    <Field label="Pembahasan jika benar" hint="Muncul di kartu hijau setelah siswa menjawab benar." value={form.explanationCorrect} onChange={set('explanationCorrect')} busy={busy} multiline />
    <Field label="Pembahasan jika salah" hint="Muncul di kartu merah. Jelaskan letak kesalahannya. Boleh dikosongkan bila sama dengan pembahasan benar." value={form.explanationWrong} onChange={set('explanationWrong')} busy={busy} multiline />
    {isExam && <Field label="Level ulasan" hint="Wajib untuk ujian. Nomor level 1–30 yang disarankan untuk diulas bila soal ini salah, pisahkan dengan koma." value={form.review} onChange={set('review')} busy={busy} placeholder="7, 8" />}

    {!!error && <Text accessibilityRole="alert" color="danger">{error}</Text>}
    <Button label={busy ? 'Menyimpan...' : question ? 'Simpan Perubahan' : 'Simpan Soal'} disabled={busy} onPress={save} />
    <Pressable accessibilityRole="button" disabled={busy} onPress={onCancel} style={styles.cancel}><Text color="inkSoft">Batal</Text></Pressable>
  </View>;
}

function Field({ label, hint, value, onChange, busy, multiline, code, placeholder }: {
  label: string; hint: string; value: string; onChange: (value: string) => void; busy: boolean; multiline?: boolean; code?: boolean; placeholder?: string;
}) {
  return <View style={styles.field}>
    <TextField label={label} value={value} onChangeText={onChange} editable={!busy} multiline={multiline} placeholder={placeholder}
      autoCapitalize={code ? 'none' : 'sentences'} autoCorrect={!code} style={multiline ? styles.multiline : undefined} />
    <Text variant="caption" color="inkSoft">{hint}</Text>
  </View>;
}

function Grades() {
  const [students, setStudents] = useState<AdminStudent[]>([]);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<AdminStudent | null>(null);
  const [attempts, setAttempts] = useState<AdminAttempt[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const gradeRequest = useRef(0);

  useEffect(() => {
    let cancelled = false;
    listStudents().then((items) => { if (!cancelled) setStudents(items); })
      .catch((failure) => { if (!cancelled) setError(errorMessage(failure)); });
    return () => { cancelled = true; };
  }, []);

  const showGrades = async (student: AdminStudent, more = false) => {
    const request = ++gradeRequest.current;
    setSelected(student); setLoading(true); setError('');
    if (!more) { setAttempts([]); setCursor(undefined); }
    try {
      const page = await listStudentAttempts(student.uid, more ? cursor : undefined);
      if (request !== gradeRequest.current) return;
      setAttempts((previous) => more ? [...previous, ...page.attempts] : page.attempts);
      setCursor(page.cursor);
    } catch (failure) { if (request === gradeRequest.current) setError(errorMessage(failure)); }
    finally { if (request === gradeRequest.current) setLoading(false); }
  };

  return <View style={styles.stack}>
    <Text color="inkSoft">Peserta yang sudah pernah masuk ke aplikasi. Pilih peserta untuk melihat riwayat nilainya.</Text>
    {!!error && <Text accessibilityRole="alert" color="danger">{error}</Text>}
    <TextField label="Cari peserta (nama atau email)" value={search} onChangeText={setSearch} autoCapitalize="none" />
    {students.filter((student) => `${student.name} ${student.email}`.toLowerCase().includes(search.toLowerCase())).map((student) =>
      <Pressable accessibilityRole="button" key={student.uid} accessibilityLabel={`Lihat nilai ${student.name}`} onPress={() => showGrades(student)} style={[styles.card, selected?.uid === student.uid && styles.selected]}>
        <Text variant="bodyStrong">{student.name}</Text><Text variant="caption" color="inkSoft">{student.email}</Text>
      </Pressable>)}
    {selected && <Text variant="headline">Nilai {selected.name}</Text>}
    {loading && <Text>Memuat nilai...</Text>}
    {selected && !loading && !attempts.length && <Text color="inkSoft">Peserta ini belum menyelesaikan kuis.</Text>}
    {attempts.map((attempt) => <View key={attempt.id} style={styles.card}>
      <Text variant="bodyStrong">Level {attempt.levelId} · Nilai {attempt.score}</Text>
      <Text>{attempt.correctCount}/{attempt.totalQuestions} jawaban benar</Text>
      <Text variant="caption" color="inkSoft">{attempt.completedAt ? new Date(attempt.completedAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) : 'Waktu belum tersedia'}</Text>
    </View>)}
    {selected && cursor && <Button label="Muat nilai sebelumnya" disabled={loading} onPress={() => showGrades(selected, true)} />}
  </View>;
}

function Chip({ label, active, disabled, danger, onPress }: { label: string; active?: boolean; disabled?: boolean; danger?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: !!active, disabled }} disabled={disabled} onPress={onPress}
    style={[styles.chip, active && styles.selected, danger && styles.danger, disabled && styles.dim]}>
    <Text variant="label" color={danger ? 'danger' : 'ink'}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  header: { gap: Spacing[2] },
  stack: { gap: Spacing[3] },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing[2] },
  chip: { paddingVertical: Spacing[2], paddingHorizontal: Spacing[3], borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, backgroundColor: Colors.surfaceRaised },
  selected: { borderColor: Colors.primary, backgroundColor: 'rgba(154, 103, 232, 0.1)' },
  danger: { borderColor: Colors.danger },
  dim: { opacity: 0.4 },
  card: { padding: Spacing[3], borderWidth: 1, borderColor: Colors.line, borderRadius: Radius.md, gap: Spacing[1], backgroundColor: Colors.surfaceRaised },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing[2] },
  badge: { paddingHorizontal: Spacing[2], paddingVertical: 2, borderRadius: Radius.full, backgroundColor: Colors.surface, overflow: 'hidden' },
  levelBar: { flexDirection: 'row', alignItems: 'center', gap: Spacing[2], padding: Spacing[2], borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.line, backgroundColor: Colors.surfaceRaised },
  levelText: { flex: 1, gap: 2 },
  arrow: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.md, backgroundColor: Colors.surface },
  example: { padding: Spacing[3], borderRadius: Radius.md, backgroundColor: 'rgba(154, 103, 232, 0.08)', borderLeftWidth: 4, borderLeftColor: Colors.primary, gap: Spacing[1] },
  field: { gap: Spacing[1] },
  multiline: { height: 112, textAlignVertical: 'top', paddingVertical: Spacing[3] },
  cancel: { alignSelf: 'center', paddingVertical: Spacing[2] },
});
