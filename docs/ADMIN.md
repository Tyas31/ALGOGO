# Admin ALGOGO

Admin memiliki dua fitur: menambahkan soal ke level yang sudah ada dan melihat
riwayat nilai peserta yang sudah pernah masuk ke aplikasi. Akses tersedia melalui
**Profil → Panel Admin**, di web maupun aplikasi mobile.

## Menetapkan akun admin

Peran berasal dari custom claim Firebase Authentication `role: 'admin'`. Pengguna
tanpa claim tersebut diperlakukan sebagai pengguna biasa. Role tidak ditentukan
oleh kolom formulir, alamat email yang di-hardcode, atau field profil yang dapat
diubah pengguna. SQL baru menjadi referensi konsep admin/user; aplikasi tetap
memakai Firebase Authentication dan Firestore.

Pemilik proyek menjalankan script menggunakan kredensial pengelola tepercaya:

```powershell
npm run admin:grant -- --email akun-yang-sudah-terdaftar@example.com
npm run admin:grant -- --email akun-yang-sudah-terdaftar@example.com --apply
```

Tanpa `--apply`, script hanya menampilkan akun dan peran saat ini. Saat diterapkan,
claim sebelumnya dicadangkan di `.expo/verification/admin/`, claim lain tetap
dipertahankan, lalu hasil pemberian peran diperiksa kembali. Akun harus sudah
terdaftar dan tidak sedang dinonaktifkan. Kredensial pengelola tidak dimasukkan
ke aplikasi atau Git. Muat ulang aplikasi atau login kembali setelah perubahan role.

## Bank Soal (lihat, tambah, ubah, hapus)

Tab **Bank Soal** menampilkan semua soal pada satu level, baik soal bawaan dari
`Materi-Soal-Algogo.md` maupun soal tambahan admin. Pindah level dengan tombol ‹ ›.
Setiap kartu menunjukkan nomor, jenis, judul, cuplikan pertanyaan, dan label
**Bawaan materi**, **Diubah admin**, atau **Tambahan admin**.

- **Tambah Soal Baru**: pilih jenis soal, lalu isi formulir. Setiap kolom punya
  keterangan pengisian dan contoh sesuai jenis soal.
- **Ubah**: membuka formulir berisi data soal. Jenis soal tidak dapat diganti.
- **Hapus**: ketuk dua kali untuk konfirmasi. Level latihan minimal 1 soal; ujian minimal
  sebanyak batas lulus (7, 7, dan 11 soal).

Aturan pengisian:

| Jenis | Kolom wajib |
| --- | --- |
| Pilihan ganda | 2–8 pilihan (satu per baris); kunci sama persis dengan salah satu pilihan |
| Isi bagian kosong | Kode dengan `___`; 2–12 chip; kunci sama persis dengan salah satu chip |
| Susun kode | Baris dalam urutan benar (2–20 baris); aplikasi mengacaknya sendiri |
| Tebak output | Kode yang ditebak; 2–8 pilihan hasil; kunci sama persis dengan salah satu pilihan |
| Tulis kode | Kunci kode yang dapat dinilai otomatis; beberapa jawaban dipisah baris `---` |

Semua jenis membutuhkan judul (≤ 200 karakter), pertanyaan, dan pembahasan jika benar.
Pembahasan jika salah boleh kosong (memakai pembahasan benar). Soal ujian juga membutuhkan
level ulasan (1–30, dipisah koma).

Penyimpanan memakai transaksi Firestore. Soal baru memakai ID mulai 1000 dan menambah
`questionCount`. Soal yang diubah ditandai `source: 'admin'`. Soal yang dihapus mengurangi
`questionCount` dan ID-nya dicatat di `deletedQuestionIds` level. Firestore Rules memeriksa
claim admin, isi soal, dan pasangan perubahan soal/metadata level.

Perubahan langsung dipakai pada kuis level tersebut. XP per level dan batas lulus ujian tetap
mengikuti kurikulum. Siswa yang sedang mengerjakan kuis lama perlu memulai kuis kembali.

`firebase:seed` tidak menimpa perubahan admin: soal bertanda `source: 'admin'` dipertahankan,
soal di `deletedQuestionIds` tidak dibuat ulang, dan `questionCount` dihitung ulang.

## Melihat nilai

Daftar peserta berasal dari profil yang dibuat saat pengguna masuk. Admin dapat
mencari peserta berdasarkan nama/email, lalu membaca riwayat di
`users/{uid}/attempts`. Setiap baris menampilkan level, nilai persentase, jumlah
jawaban benar, jumlah soal pada percobaan tersebut, dan waktu pengerjaan Jakarta.
Riwayat dimuat 30 percobaan per halaman. Peserta tanpa percobaan ditandai belum
menyelesaikan kuis. Daftar ini menunjukkan pengguna yang pernah masuk, bukan status
sedang online.

Izin admin hanya menambahkan soal serta membaca profil dan hasil latihan. Admin
tidak mendapat izin mengubah nilai percobaan, XP/progres peserta lain, materi MD,
atau akun Authentication dari aplikasi. Penilaian jawaban tetap memakai mekanisme
aplikasi yang dijelaskan pada `FIRESTORE.md`.

## Verifikasi

`npm test` mencakup validasi soal, jumlah soal dinamis, dan perlindungan soal admin
saat seed. Dengan kredensial pemilik, `npm run test:admin` membuat dua akun sementara,
menguji penolakan pengguna biasa, penambahan soal di level 30, penyimpanan nilai
dengan jumlah soal tambahan, dan pembacaan hasil oleh admin. Soal, metadata level,
akun, serta hasil latihan uji dipulihkan/dibersihkan dalam `finally`.
