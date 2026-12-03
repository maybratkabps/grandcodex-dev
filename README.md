# GrandCodex — front end · back end · database

Hasil pemisahan `GrandCodex (5).html` (satu berkas, data di `localStorage`) menjadi tiga bagian.

```
grandcodex/
├── package.json         skrip pintasan: npm start · npm run start:wifi · npm run build · npm run check
├── frontend/
│   ├── public/          semua yang disajikan ke browser (hanya folder ini yang dilayani server)
│   │   ├── index.html   kerangka halaman utama
│   │   ├── login.html   halaman login
│   │   ├── css/         tampilan, satu berkas per fitur: base.css (dasar & komponen bersama, dimuat pertama),
│   │   │                tema, beranda, surat-tugas-*, laporan-perjalanan, pratinjau, rab, pok, rpd, tup, revisi, nomor-surat,
│   │   │                honor, database, pengaturan, pengguna, login, paperpillar
│   │   ├── js/          app.js (hasil build dari src/, jangan disunting langsung) · login.js
│   │   ├── vendor/      pustaka pihak ketiga: JSZip, docx-preview, SheetJS (xlsx), pdf.js + worker
│   │   ├── fonts/       Inter (woff2) + lisensinya
│   │   └── assets/      favicon.svg
│   ├── src/*.ts         sumber TypeScript
│   └── package.json, tsconfig.json, build.mjs
├── backend/
│   ├── src/server.js    API penyimpanan + penyaji frontend/public/ (Node, tanpa dependensi)
│   └── package.json
├── database/
│   ├── schema.sql       skema SQLite: tabel master, output, pengaturan
│   ├── seed/            data bawaan, dibagi per kategori
│   │   ├── master/      pegawai.json, kampung.json, tarif.json, kode-klasifikasi.json, pok-<tahun>.json
│   │   ├── output/      surat-tugas.json (data surat), rincian-biaya.json (rincian biaya tiap surat)
│   │   └── template/    surat_tugas.docx, rincian_biaya.docx, permintaan_tup.docx, laporan_perjalanan(_kolektif).docx
│   └── grandcodex.db    basis data (dibuat otomatis saat server pertama kali jalan)
├── scripts/
│   ├── jalankan-wifi.sh          jalankan server agar bisa dibuka dari perangkat lain di Wi-Fi/LAN
│   ├── uicons.py                 buat ulang sprite ikon Uicons di index.html & login.html
│   └── perbaiki_rincian_biaya.py rapikan tata letak template rincian_biaya.docx
└── docs/
    └── DESIGN.md        panduan desain (warna, huruf, komponen)
```

## Menjalankan

Butuh Node.js ≥ 22.13 (memakai `node:sqlite` bawaan; tidak perlu `npm install`).

```
npm start                 # dari folder grandcodex/, lalu buka http://127.0.0.1:3000
npm run start:wifi        # sama, tetapi bisa dibuka dari perangkat lain di jaringan
```

Pengaturan lewat variabel lingkungan: `PORT` (3000), `HOST` (`127.0.0.1`; `0.0.0.0` agar bisa dibuka
dari komputer lain di jaringan), `GC_DB` (lokasi berkas basis data).

## Login & hak akses (RBAC)

- Aplikasi dibuka lewat halaman login (`frontend/public/login.html`). Akun awal: **admin / admin** — dibuat otomatis saat tabel
  `users` masih kosong; segera ganti password-nya (ikon kunci di bilah samping).
- **Peran**: Admin (semua menu & aksi, kelola user) · PPK / Bendahara · Pengawas (PML) · Petugas (PCL) · Kustom.
  Memilih peran mencentang templat hak; tiap hak tetap bisa disesuaikan.
- **Hak per menu & aksi** (Manajemen User): *Lihat*, *Buat*, *Ubah*, *Setujui / Kunci* (status revisi, finalisasi RPD / TUP / UP,
  kunci laporan), *Ekspor* (unduh .docx / .xlsx). Disimpan di `users.akses_fitur` sebagai `"menu:aksi"`; kode menu tanpa aksi
  (format lama) berarti semua aksi.
- Menu tanpa hak Buat/Ubah tampil **mode lihat saja**. Server ikut memeriksa: perubahan data ditolak (HTTP 403) bila user tidak
  punya hak Buat/Ubah/Setujui di menu pemilik data itu (aturan `TULIS` di `backend/src/server.js`). Data anggaran (RAB, RPD, TUP,
  UP, Revisi) saling mengisi, jadi dijaga per kelompok.
- Setiap kunci data hanya boleh ada di satu tabel (master / output / pengaturan). Saat server mulai, kunci yang tersimpan di tabel
  yang salah (ditulis server versi lama) dipindah ke tabel kategorinya; bila ada di dua tabel, salinan terbaru yang dipertahankan.
- Tabel `users` lama (role Admin/User) dimigrasi otomatis saat server dijalankan; salinan sebelumnya disimpan sebagai
  `database/grandcodex.cadangan-sebelum-rbac.db`.
- Sesi login ada di tabel `sessions` (kuki `gc_sid`, berakhir setelah 12 jam tidak dipakai). Lupa password admin satu-satunya:
  hentikan server, hapus barisnya (`DELETE FROM users;`), jalankan lagi — akun admin / admin dibuat ulang.

## Alur data

1. `index.html` memuat `api/seed.js` (data bawaan + template .docx dari `database/seed/`) dan
   `api/state.js` (seluruh isi basis data), baru kemudian `js/app.js` (semua di `frontend/public/`).
2. Aplikasi membaca data dari salinan di memori; setiap perubahan dikirim ke
   `PUT /api/kv/<kunci>` (atau `DELETE`) di latar belakang, dan diulang otomatis bila server tidak terjangkau.
3. Back end menyimpannya sebagai satu dokumen JSON per kunci, di tabel menurut kategorinya:
   `master` (data rujukan: pegawai, kampung, tarif, kode, POK, template), `output` (hasil kerja: surat tugas dan
   rincian biayanya — `st.records` dan `st.rincian` —, honor, nomor surat, RAB, RPD, TUP, revisi) dan `pengaturan` (sisanya). Daftar kunci ada di
   `database/schema.sql`; lihat semuanya dengan `SELECT * FROM semua`.
   Basis data lama (satu tabel `kv`) dipindahkan otomatis saat server dijalankan; salinan sebelum
   pemindahan disimpan sebagai `database/grandcodex.cadangan-sebelum-dibagi.db`.

Pengaturan tampilan (tema, huruf, bilah samping) tetap disimpan per-browser.

## Mengubah front end

```
cd frontend && npm install # sekali saja: TypeScript + tipe pustaka
cd .. && npm run build    # tsc (strict) → frontend/public/js/app.js
```

## Memindahkan data dari versi satu berkas

Data lama ada di `localStorage` browser dan tidak ikut pindah otomatis. Di berkas HTML lama pakai
**Unduh cadangan (.json)**, lalu pulihkan cadangan itu di versi ini.

## Laporan Perjalanan Dinas

Menu **Surat Tugas › Laporan Perjalanan** (atau tombol *Laporan* di Daftar Surat Tugas) membuat laporan per pelaksana
dari sebuah surat tugas. Identitas, tanggal, dan daftar hari diisi dari surat tugas; uraian per hari diketik dengan format
sederhana — baris biasa = paragraf, `1. …` = sub-judul (tebal, bergaris bawah), `- Label: isi` = butir dengan label tebal.

- Data laporan: kunci `st.lapdin` (tabel `output`).
- Foto dokumentasi: diperkecil di browser (maks. 1600 px, JPEG) lalu disimpan di tabel `berkas` lewat
  `/api/foto/lapdin-<laporan>-<foto>` — tidak ikut `api/state.js`, jadi halaman tetap ringan.
- Grup menu **Laporan** dengan tiga menu terpisah: **Laporan Perjalanan** (pilih ST & sunting), **KAK**, dan **Daftar Laporan** (daftar laporan perjalanan & KAK). Hak akses diatur per menu; akun lama yang hanya punya hak Laporan Perjalanan otomatis mewarisinya untuk KAK & Daftar Laporan sampai Admin mengaturnya sendiri.
- Laporan Perjadin: pilih Surat Tugas lalu pelaksana dari daftar — Nama, NIP / Sobat ID, Jabatan, No. ST, tanggal, maksud,
  dan tujuan tampil sebagai **ringkasan hanya-baca** yang selalu mengikuti ST (tidak bisa diubah manual). NIP & Jabatan ikut tercetak di .docx.
- **ST kolektif** (pelaksana *Terlampir*, ada daftar lampiran, atau lebih dari satu pelaksana): hanya **satu laporan** untuk semua
  petugas. Identitas tiap petugas (Nama, NIP / Sobat ID, Jabatan, Wilayah / Kampung) diambil dari daftar lampiran, tiap orang sekali;
  .docx berbasis format *SPJ Konsul dan Rekon*: tabel identitas 3 kolom (Nama = Terlampir), tabel *Daftar Pelaksana Perjalanan
  Dinas* bernomor (No, Nama, NIP / Sobat ID, Jabatan, Golongan / Unit; judul kolom berulang tiap halaman, baris tidak terpotong),
  uraian, lalu blok tanda tangan 2 kolom tanpa garis (ruang tanda tangan, nama, NIP) yang tidak terpotong antarhalaman.
  Laporan perorangan: tanda tangan di kolom kanan tabel identitas (45% lebar) di bawah tanggal laporan, dengan NIP di bawah nama.
- **Asisten Gemini**: tombol *Gemini* per hari mengirim draf uraian (+ judul & kegiatan) ke Google Gemini lewat
  server (`/api/ai/gemini`). API key **hanya** di `GEMINI_API_KEY` (model: `GEMINI_MODEL`, bawaan alias `gemini-flash-latest`):
  variabel lingkungan sistem, atau berkas **`.env`** di root proyek (salin dari `.env.example`; dibaca saat server start, tidak menimpa variabel
  sistem; lokasi lain lewat `GC_ENV`). Admin juga bisa mengisi / mematikannya di Manajemen User — aplikasi menulis baris `GEMINI_API_KEY=` ke `.env`
  (izin 600, sudah di `.gitignore`), bukan ke basis data; bila key diatur sebagai variabel sistem, kotak itu terkunci. Key lama di tabel `berkas`
  dipindahkan otomatis ke `.env` sekali saat server start. Key tidak pernah dikirim ke browser. Hasil bisa diurungkan.
- **Tanggal laporan** (tempat, tanggal di blok tanda tangan) dihitung otomatis dan hanya-baca: tanggal pulang ST + 3 hari;
  bila jatuh di Sabtu/Minggu maju ke Senin (hari libur nasional bisa ditambahkan di `LAP_LIBUR`, `87_lapdin.ts`).
- **Tanggal perjalanan** dikunci: hari-hari uraian selalu mengikuti tanggal berangkat–kembali di Surat Tugas (isi yang sudah ditulis tetap).
- **Pratinjau** laporan menampilkan dokumen lengkap termasuk tanda tangan, sama dengan berkas unduhan. Dialog pratinjau (ST, Rincian Biaya, Laporan, KAK) memuat tiap halaman selebar jendela — halaman lanskap diperkecil sendiri — tanpa geser mendatar; tombol −/+ untuk zoom manual.
- **Daftar Laporan** punya dua tab: *Daftar Laporan Perjalanan Dinas* dan *Daftar KAK*.
- **Kunci laporan** (hak Setujui): laporan terkunci tidak bisa diubah sampai dibuka lagi.
- Template dipilih menurut jumlah petugas (setelah nama ganda digabung):
  - **1 petugas** → `database/seed/template/laporan_perjalanan.docx` (format *Laporan Perjalanan Dinas KONSER*): 3 tabel —
    identitas (6 baris, 4 kolom), uraian (judul, (1)/(2), lalu baris contoh per hari), dokumentasi (2 kolom).
  - **> 1 petugas (ST Terlampir)** → `database/seed/template/laporan_perjalanan_kolektif.docx` (format *SPJ Konsul dan Rekon*):
    tabel identitas 5 baris (kolom tanda tangan template dibuang aplikasi), tabel uraian (judul, (1)/(2), baris tanggal + baris isi),
    paragraf "Lampiran Dokumentasi". Dibuat ulang dengan
    `python3 scripts/bersihkan_template_lapdin_kolektif.py "<SPJ Konsul dan Rekon.docx>" database/seed/template/laporan_perjalanan_kolektif.docx`
    (foto contoh/SmartArt dibuang).
  Template boleh diganti (logo, kop, huruf) asalkan struktur tabelnya sama. Server perlu dijalankan ulang setelah template diganti.

## Upload Laporan FA 16 → realisasi RPD

Menu **Pengaturan › Upload Laporan FA 16**: pilih satu atau beberapa laporan SAKTI *FA Detail (16 Segmen)* (.xlsx / .xls) sekaligus.
Tiap berkas dibaca terpisah: bulan dari judul ("Periode Maret 2026", cadangan: nama berkas), kolom **Periode Ini** dicari dari judulnya,
lalu tiap item ("000449. Konsumsi FGD") dicocokkan ke detil POK lewat MAK (kegiatan.KRO.RO.komponen.subkomponen.akun) + uraian
(uraian terpotong dicocokkan dari awalnya). Antrean menampilkan berkas, periode, jumlah baris, detil cocok, dan status.
**Proses & Sinkronkan ke RPD** menulis nilai > 0 ke bulan itu di RPD T.A. aktif (bulan lain tidak berubah); opsi mengisi 0 untuk
detil tanpa realisasi. Dua berkas bulan sama → yang terakhir dipilih yang dipakai. Berkas T.A. lain ditolak (ganti T.A. dulu).

## RAB PPIS & Belanja Dukman

**Petugas berperan Kepala** (flag di Pegawai) pada Perjadin non-Lokal mendapat isian **Penginapan Kepala / malam** yang bisa diubah sendiri; kosong = tarif inap RAB. Nominalnya menggantikan tarif inap per malam di perhitungan biaya perjalanan itu.

**Bentrok petugas di RAB Perjadin** (ditandai ✕ di baris + banner merah, dan menghalangi pembuatan surat tugasnya): (1) orang yang sama tidak boleh punya dua perjalanan dengan tanggal beririsan;
(2) dua orang berbeda tidak boleh berada di kampung yang sama pada hari yang sama, **kecuali pengawas dengan petugas yang dibawahinya (kolom Pengawas), dan sesama petugas di bawah pengawas yang sama** — pengawas dan semua petugas itu menjadi **satu ST Terlampir**;
(3) petugas tidak boleh sudah punya surat tugas lain di rentang tanggal itu (surat yang dibuat dari RAB itu sendiri tidak dihitung). Tombol Simpan RAB tetap menyimpan tetapi mengingatkan bila masih ada yang bentrok.

**RencanaPengawas / RencanaPetugas**: di kolom Petugas Perjadin, pilihan ini dipakai bila petugasnya belum ditentukan. Biayanya tetap dihitung, tetapi baris Rencana **tidak dapat dijadikan surat tugas**
(muncul sebagai error saat Jadikan Surat Tugas; ganti dengan petugas sebenarnya dulu). RencanaPengawas boleh sekampung dengan petugas mana pun di bagiannya.

**RAB → Surat Tugas** (tanpa pop up): satu tombol **Jadikan Surat Tugas** di dasar tiap bagian Perjadin (hanya untuk bagian yang sedang dibuka; tidak ada tombol serupa di Rekap). Tabel Perjadin tidak punya kolom Jenis: Lokal / Remote dihitung otomatis dari label kampung
lebih dulu memeriksa bentrok tanggal petugas — saat menyusun RAB, petugas yang bentrok dengan surat tugas lain **tidak** diperingatkan — lalu menampilkan pop up **Maksud / tujuan perjalanan** (wajib diisi; dipakai sebagai maksud semua surat), lalu langsung membuat surat dan menambahkannya ke **Daftar Surat Tugas**, per MAK. Petugas dengan kampung, tanggal berangkat, dan lama hari yang sama persis
otomatis digabung jadi **satu ST Terlampir** (Pelaksana = Terlampir; pengawas dan pendata di lampiran); selain itu satu surat per orang (beberapa surat sekaligus
= kolektif). Nomor berurutan, tanggal terbit hari ini, rincian biaya dibuat lewat Daftar → Edit. Surat yang bentrok / tidak lolos validasi atau sudah pernah dibuat
menampilkan dialog **error saat klik** (petugas yang sudah punya surat tugas di rentang tanggal itu beserta nomor ST-nya; surat itu tidak dibuat, dan bila ada surat lain yang bisa dibuat tersedia tombol *Lanjut*), jadi klik ulang tidak membuat surat ganda. Judul kegiatan/maksud dibersihkan dari penanda "Remote" / "Lokal" (`rabCleanTitle`).

Tombol **Simpan RAB** (di kepala editor, kedua menu) menulis RAB ke server dan menunggu konfirmasinya; hasilnya tampil di sebelah
tombol ("✓ Tersimpan 12.34 · Rp …"). Perubahan tetap tersimpan otomatis tiap kali mengisi. Bulan pelaksanaan diatur **kolektif per bagian** (Honor, Pelatihan & Bahan, tiap Perjadin), bukan per detil dan bukan di kepala RAB: di dasar tiap bagian ada
**Bulan Mulai** dan **Bulan Selesai** yang berlaku untuk semua baris bagian itu. Otomatis dari tanggal berangkat & lama hari perjalanan bagian itu
(bagian tanpa perjalanan memakai rentang semua perjalanan RAB); bisa diubah sendiri, tombol ↺ mengembalikannya ke otomatis. Rentang gabungan semua bagian
dipakai Daftar RAB & filter bulan, dan tombol *Masukkan ke RPD* membagi tiap bagian ke bulan bagiannya. RAB lama yang bulannya diisi di kepala RAB dimigrasi
menjadi bulan semua bagiannya.

Menu **Rencana › RAB PPIS** untuk semua RO **kecuali 2886**; menu **Rencana › Belanja Dukman** khusus RO **2886** (Dukungan
Manajemen). Keduanya memakai editor yang sama; Daftar RAB menandai tiap RAB dan membukanya di menu yang sesuai. Hak akses
Belanja Dukman mewarisi hak RAB sampai Admin mengaturnya sendiri.

Perjalanan dinas: **Pendata boleh tanpa pengawas**. Bila pengawas dan pendata punya **kampung tujuan dan tanggal yang sama
persis** (bagian sama, tanggal berangkat & lama hari sama): (1) saat dibuat dari RAB keduanya otomatis jadi **satu Surat Tugas
Terlampir**; (2) bila perjalanan memakai mobil (tarif SK di atas batas, mis. > Rp 2.000.000), **semua biaya mobil** — Transport Mobil, Lintasan Mobil, dan Inap Mobil — hanya untuk pengawas; pendata di ST Terlampir yang sama hanya mendapat **uang harian dan inap biasa** ("ditanggung pengawas"). Pendata yang tidak sekampung/setanggal dengan pengawas tidak terpengaruh.

**Biaya Perjadin**: isian **Hotel × malam** dan **Tiket / transport** hanya ada di **Perjadin Luar Kota**; bagian Perjadin lain tidak punya isian Hotel dan tidak ada lagi "Transport lain" (nilai lama di bagian itu tidak dihitung).
Sel **Biaya** hanya menampilkan total dan ikon **!** — rincian (transport / UH / inap / hotel), catatan Terlampir, dan peringatan / bentrok muncul saat mouse didekatkan; ikon **merah** bila ada error.
Pada **Lintasan & biaya transport**, tombol ↑↓ menukar posisi dua lintasan (keterangan + harga ikut pindah utuh) **dan urutan kampung tujuan di atas ikut berubah** mengikuti urutan baru
(tujuan tiap baris Transport / Lintasan menurut urutan baris; lintasan otomatis tersusun ulang dari SK). Menukar dengan baris yang tidak mengubah rute (transport pulang, inap) hanya memindahkan posisi baris.

**Perjadin Luar Kota**: tidak ada pengawas (hanya Pelaksana) dan semua petugas harus **pegawai**, bukan mitra (pilihan petugas hanya pegawai + RencanaPetugas; mitra ditolak / ditandai error).

## KAK (Kerangka Acuan Kerja)

Menu **Laporan › KAK**: pilih **Rincian Output (RO)** dari POK tahun anggaran → judul, program/aktivitas/KRO/RO/komponen,
sasaran keluaran, dan kebutuhan anggaran (pagu POK per MAK subkomponen, tanpa blokir) terisi otomatis — tidak lagi bergantung pada RAB.
Waktu dan petugas diisi sendiri. Tombol *Isi ulang dari RO* menyegarkan identitas & anggaran dari POK. *Maksud dan Tujuan* serta *Keluaran* bisa disusun
dengan tombol *Gemini* (`/api/ai/gemini`). Unduh **.docx** (template `database/seed/template/kak.docx`) atau **.doc** (HTML Word).
Data: kunci `st.lapdin.kak`.

Template KAK dibuat dari KAK Word asli dengan `scripts/bersihkan_template_kak.py`: **gambar tanda tangan dibuang** (dokumen
ditandatangani basah) dan font tersemat dibuang agar ringan. Untuk mengganti template, jalankan skrip itu pada KAK baru.

## Pratinjau & simpan (grup Laporan)

Editor Laporan Perjalanan dan KAK punya tombol **Pratinjau** (menampilkan .docx yang sama persis dengan unduhan, lewat dialog
pratinjau Surat Tugas) dan **Simpan**. Isian tetap tersimpan otomatis ±1 detik setelah diketik; *Simpan* mengirim sekarang dan
menunggu konfirmasi server (`Remote.idle()`), lalu memberi tahu bila server tidak terjangkau. Daftar Laporan juga punya tombol
pratinjau di tiap baris.

## Navigasi menu: buka baru & peringatan belum disimpan

Mengklik menu di bilah samping (termasuk mengklik ulang menu yang sedang dibuka) membuka editornya dalam keadaan **baru / bersih**:
Surat Tugas Personal (form kosong), Kolektif, RAB (RAB baru — RAB lama hanya dibuka dari *Daftar RAB*), Honor (kembali ke daftar),
Permintaan Revisi, Nomor Surat, Laporan Perjalanan, dan KAK. Bila menu yang sedang dibuka masih punya isian yang belum disimpan,
muncul pop-up **Simpan & lanjut / Buang perubahan / Batal** (simpan yang gagal, mis. kolom wajib kosong, tetap di halaman itu).
Membuka data tertentu dari daftar (Daftar Surat Tugas, Daftar RAB, Daftar Laporan) tetap membuka data itu. Aturannya terkumpul di
`NAV_ED` (`frontend/src/95_init.ts`).

## Kalender

Kolom tanggal memakai kalender sendiri (bukan picker bawaan browser) yang tampil di lapisan teratas lewat Popover API — di
dalam dialog modal ia ditempel ke dialog itu (di luar dialog modal semua elemen tidak bisa diklik), saat layar penuh ke elemen
layar penuh. Posisi dibatasi tepi layar: membalik ke atas bila ruang di bawah kurang. Dropdown pencarian (`#acBox`) sama.

## Batasan

- Hak akses fitur berlaku pada menu/tampilan. Di sisi server, semua data hanya bisa dibaca dan diubah oleh
  yang sudah login dan kelola user hanya oleh Admin, tetapi data tidak disaring per fitur: user yang login
  tetap menerima seluruh data aplikasi di browsernya.
- Sambungan memakai HTTP biasa; password dan kuki sesi tidak terenkripsi di jaringan. Jangan pakai
  `HOST=0.0.0.0` di jaringan yang tidak dipercaya tanpa HTTPS (mis. lewat reverse proxy).
- Bila dua orang menyunting kumpulan data yang sama bersamaan, simpanan terakhir yang menang
  (tiap kumpulan disimpan utuh, bukan per baris).
- Cadangan basis data: salin `database/grandcodex.db` saat server berhenti.

- **Satu gulir vertikal di seluruh halaman**: tabel di semua halaman tidak lagi punya gulir vertikal sendiri (`.view .tblwrap` di `tanpa-geser.css`); hanya halaman yang bergulir. Tabel di dalam dialog tetap bergulir sendiri.
- **Detil POK perjadin sekali pilih**: di tiap bagian Perjadin, "Dibebankan pada" dipilih satu kali di baris paling bawah tabel untuk semua perjalanan; nama, kampung, uraian (textarea `.wrapin`) dan Honor › Nama boleh dua baris.
- **Rencana bernomor & bisa ditautkan**: memilih RencanaPengawas / RencanaPetugas di RAB otomatis menjadi RencanaPengawas1, RencanaPengawas2, RencanaPetugas1, … (unik per RAB). RencanaPengawasN muncul di kolom Pengawas petugas sehingga petugas bisa ditautkan; bila pengawas kemudian diganti orang sungguhan, tautan petugas ikut pindah (`rabLink`, `rabRencanaNama`, `rabUniqRencana`).
- **Kampung pengawas dicentang, bukan diketik**: baris Pengawas di RAB tidak punya isian kampung; dengan petugas tertaut → centang kampung petugas bawahannya (jadwal disusun ulang), tanpa petugas tertaut → centang dari kampung tujuan semua Pendata di bagian itu (`data-kpick2`).
- **Kampung sesuai label**: di RAB, Perjadin Lokal (dan jenis Translok+Uhar) hanya menampilkan & menerima kampung berlabel Lokal; Perjadin Remote menyembunyikan & menolak kampung berlabel Lokal (`rabKamFilter`, `data-kf` pada pencarian `kamm`).
- **Pengawas Perjadin Lokal multi-kampung per hari**: jadwal otomatis pengawas (Perjadin Lokal / jenis Lokal) memuat semua kampung petugas pada tanggal yang sama; `plan` per hari boleh berisi beberapa kampung (dipisah `RAB_PSEP`).
- **Biaya pengawas Lokal multi-kampung**: bila pengawas Perjadin Lokal mendatangi beberapa kampung pada tanggal yang sama, semua kampung yang diawasi hari itu dibayar (tiap kampung 1 hari × tarif SK); hari dihitung per tanggal jadwal (`rabTripRec`).
- **Jenis Kegiatan RAB**: kolom *Jenis Kegiatan* di kepala RAB — SEMESTER/TAHUNAN (bawaan) atau BLN/TW/SUB (`doc.jk = "rutin"`). BLN/TW/SUB: tiap bagian Perjadin punya isian *Banyak Rutinan Setahun* di bawah tabel (sebelum Cek pagu); Total Anggaran = rutinan × Total RAB Perjadin, dipakai untuk cek pagu, revisi otomatis, Rekap & RPD (`rabMul`, `rabSecBase`, `rabSecTot`). Bulan pelaksanaan tiap bagian kini satu kolom dengan pop up: TAHUNAN = Bulan Mulai–Selesai; BLN/TW/SUB = centang beberapa bulan (boleh terpisah, `blnSec[sec].mons`), lalu Total Anggaran dibagi rata ke bulan terpilih saat dimasukkan ke RPD.
- **BLN/TW/SUB tanpa tanggal di RAB**: kolom Berangkat tidak ada di tabel Perjadin (tanggal lama dikosongkan saat beralih ke BLN/TW/SUB); tanggal berangkat diisi di pop up *Jadikan Surat Tugas* (`#rmTgl`, wajib), dipasang sementara ke semua perjalanan bagian itu selama surat dibuat (`rabWithTgl`), RAB tetap tanpa tanggal. Pengawas tanpa tanggal: kampung = yang dicentang.
- **Ikon tanggal memakai kalender GrandCodex**: tombol ikon tanggal di samping kolom teks (Tanggal terbit ST, Tanggal pergi, Tanggal kuitansi, dll. — `input[type=date]` yang dilewati `skipDate`) kini membuka kalender sendiri (`openPick`, di lapisan teratas & dibatasi tepi layar), bukan picker bawaan browser yang terpotong pada mode layar penuh.
- **Pop up rapi & tidak memenuhi layar**: `css/dialog-rapi.css` (dimuat paling akhir) — lebar tiap pop up mengikuti batasnya sendiri (tanpa batas → maks. 560px; TUP & pratinjau honor maks. 1040px), tinggi maks. 86% layar, judul & tombol tetap dengan isi saja yang bergulir, tabel di pop up tanpa gulir bertingkat dan judul kolom turun per kata. Aturan lama `dialog{max-width:calc(100vw - 16px) !important}` di `tanpa-geser.css` (yang membuat semua pop up selebar layar) dihapus. Pratinjau dokumen (#dPrev) tidak terpengaruh.
- **Margin pop up seragam**: semua pop up memakai margin kiri-kanan 24px untuk judul, isi & tombol (`--dlg-x`, termasuk yang dibungkus `<form>` dan Rincian pajak); judul & tombol di tengah; tulisan rata kiri, kecuali pop up pesan singkat (#dRabStErr, #dSaved, #dHoSaved, #dUnsaved) yang rata tengah; bilah gulir tipis.
- **SEMESTER/TAHUNAN satu bulan RPD**: pop up bulan pelaksanaan tiap bagian hanya memilih satu bulan (*Bulan RPD*); seluruh total bagian (baris biaya & perjalanan) masuk ke RPD bulan itu. Otomatis = bulan berangkat perjalanan paling awal; RAB lama yang berupa rentang memakai bulan mulainya.
- **Detil POK bisa dicari**: kolom *Dibebankan pada* di RAB (baris Honor/Pelatihan & Bahan dan baris bawah Perjadin) kini kolom pencarian — ketik huruf atau angka (uraian, MAK, kode akun, nama akun), pilih dari daftar (menampilkan pagu & sisa). Teks yang tidak cocok dikembalikan ke detil sebelumnya (`rabDetQ`, `rabDetResolve`, autocomplete `rabdet`).
- **Database › POK & Anggaran: layout Rincian Kertas Kerja Satker (RKKS)**. Baris induk bertingkat Satker → Kegiatan → RO → Komponen → Sub komponen, lalu baris akun dan baris detil (–). Detil diblokir ditandai `*`. Kolom: Kode, Uraian, Jumlah Biaya, Terpakai ST, Sisa, Pakai; volume, satuan, harga satuan, dan SD/CP tidak ditampilkan. Jumlah di baris induk = pagu akun yang tampil (ikut filter). Centang *Tampilkan detil* membuka atau menutup semua detil, dan klik baris akun membalik satu akun. Pembagian halaman dihitung per akun: baris induk `data-lv` tidak ikut dihitung dan tetap tampil bila ada akun di kelompoknya pada halaman itu (`ldPager`).
- **Ekspor Excel (RKKS)** di POK & Anggaran (`pokXlsx`): POK T.A. aktif diunduh utuh (tanpa filter tampilan) sebagai `POK RKKS T.A. <tahun>.xlsx` dengan susunan Rincian Kertas Kerja Satker. Isinya: kepala (Kemen/Lemb, Unit Org, Unit Kerja, Alokasi), kolom (1)–(6) KODE, Uraian, Volume, Harga Satuan, Jumlah Biaya, SD/CP, lalu baris Kegiatan → RO → Komponen → Sub komponen → Akun → detil "-" (`*` = blokir). Posisi kolom sama dengan unduhan SAKTI, jadi berkas ini bisa diimpor kembali dengan hasil identik.
- **Database › Klasifikasi Arsip** (menu sendiri, `#v-arsip`): tabel kode klasifikasi arsip untuk nomor surat tugas, dipindah dari menu Tarif Transport. Hak menu `arsip`: akun yang belum diatur mewarisi hak menu POK (`rbAsal`). Data `st.kode` boleh diubah oleh pemilik hak `arsip` atau `pok` (server & klien). Perlu restart server setelah pembaruan ini.
- **Total UP setahun** (Pengaturan › Tarif bawaan): satu nilai untuk **semua tahun anggaran**, disimpan di `st.upTotal` dengan kunci `"*"`, dan menjadi batas Catat UP di T.A. mana pun. Data lama yang disimpan per tahun tetap terbaca: dipakai nilai tahun itu, atau bila tidak ada, nilai tahun terakhir yang pernah diisi (`upTotal`).
- **Belanja Modal** (`rabModalHtml`, `rabPajak`): kolom No, Uraian (volume, satuan & harga satuan di bawahnya), Jumlah, DPP, PPN, PPh, Total bayar. Satu isian *Dibebankan pada* di bawah tabel berlaku untuk semua baris (`data-skl`). Rumus: Jumlah = volume × harga (bruto termasuk PPN, dipakai untuk pagu); DPP = Jumlah × 100/(100+PPN); PPN 11% (12% × DPP nilai lain 11/12) atau tanpa PPN; PPh = DPP × tarif; Total bayar = Jumlah − PPN − PPh. Pilihan PPh (`RAB_PPH`): tanpa, final UMKM 0,5%, PPh 22 1,5% / 3%, PPh 23 2% / 4%, PPh 4(2) konstruksi 1,75% / 2,65% / 4%, konsultansi 3,5% / 6%, sewa tanah/bangunan 10%. Disimpan di `RabLine.ppn` / `RabLine.pph`; ikut diekspor ke Excel RAB.
- **KAK › Rincian Output (RO)**: dropdown diganti kolom pencarian (`#kakRoQ`, `data-ac="kakro"`; `#kakRo` tetap ada tersembunyi sebagai nilai). Kode RO boleh diketik dengan atau tanpa titik (`2902.BMA.006`, `2902 BMA 006`, `2902bma006`, `BMA 004`), atau dicari lewat huruf: nama RO, komponen, akun, maupun uraian detil POK (mis. "susenas"). Daftar menandai RO yang **KAK sudah ada**. Mengetik kode lengkap lalu keluar dari kolom (tanpa memilih) juga langsung memilih RO itu (`kakRoResolve`).
- **Laporan › Daftar: dropdown tahun** (`#ldYear`, `ldTahun`/`ldThOk`): keenam daftar (Laporan Perjalanan, KAK, Daftar Hadir, Undangan, Laporan Instruktur, Laporan Pelatihan) hanya menampilkan dokumen tahun terpilih, dan angka di setiap tab ikut tahun itu. Tahun dokumen = tahun Surat Tugas sumbernya; KAK memakai T.A.-nya; dokumen tanpa Surat Tugas memakai tahun dibuat. Pilihan kembali ke tahun komputer setiap menu Daftar dibuka.
- **Pemilih Surat Tugas** (grup Laporan dan Pemeriksaan SPJ): mengklik kolom pencarian tanpa mengetik langsung membuka daftar **5 surat tugas yang paling akhir dibuat** (urutan simpan, mengikuti tahun yang dipilih; `stPkOpen`, `STPK_BARU`). Mengetik beralih ke hasil pencarian, dan daftar tertutup lagi bila fokus keluar dari pemilih tanpa ketikan.
- **Upload Laporan FA 16** (Pengaturan, `81_fa16.ts`): bulan **dan tahun** dibaca dari judul / nama berkas, antrean dikelompokkan per tahun anggaran, dan setiap tahun dicocokkan ke POK tahun itu lalu ditulis ke RPD tahun itu (`fa16DiTahun` memuat data anggaran tahun tersebut tanpa mengganti T.A. aktif di layar). Berkas yang tahunnya tidak terbaca, atau POK tahunnya belum diimpor, ditandai dan dilewati.
- **Arsip › Pemeriksaan SPJ** (`89_spj.ts`, data `st.spj` di tabel output, hak menu `spj`; akun yang belum diatur mewarisi hak Catat TUP, dan data juga boleh diubah pemegang hak `tup`). Dicatat **per surat tugas** (tidak dikelompokkan per kegiatan; surat tugas baru di atas). Satu baris induk surat tugas (`tr.spj-st`: no, tanggal berangkat–kembali, maksud, tanda **Terlampir · N petugas** / Personal, jumlah selesai, hapus seluruhnya) lalu semua petugasnya di bawahnya (`tr.items`, dikelompokkan oleh `spjGrp`: Surat Tugas tertaut, atau kegiatan + no + tgl untuk data impor). Bilah halaman menghitung per surat tugas. Nama, no & tgl surat tugas **hanya rekap**, tidak bisa diubah (`spjStInfo` membaca dari Surat Tugas tertaut). No plat berpetunjuk contoh `PB2889H` dan dirapikan menjadi huruf besar tanpa spasi.
  - Kolom: Nama Petugas, No & Tgl surat tugas; **SIM & motor** sebagai daftar (`sims[]`: nama di SIM, masa berlaku SIM, no plat, masa berlaku STNK; masa berlaku diketik `MM/YYYY`, disimpan `YYYY-MM`), dengan SIM 1 = Pergi, SIM 2 = Pulang, dan tombol **+ Tambah SIM** untuk SIM ke-3 dan seterusnya (× untuk menghapusnya); lalu Kuitansi, Foto pemutakhiran vs pendataan, Keterangan, Selesai. Baris format lama (`simP`/`simQ`…) dikonversi otomatis saat dimuat (`spjMigrate`).
  - Baris ditambah dari Surat Tugas lewat pemilih ST bersama (`data-stpk="spj"`, satu baris per pelaksana, tanggal = rentang berangkat–kembali).
  - **Impor Excel** membaca berkas lembar kerja lama (setiap sheet dengan kolom B "No surtug"; nama sheet disimpan sebagai keterangan kegiatan). Baris tanpa nama & no surat yang berisi SIM digabung sebagai SIM tambahan ke baris sebelumnya, dan baris yang sama dilewati. **Ekspor Excel** menulis satu sheet: kolom lembar kerja (Pergi, Pulang) + SIM tambahan, Status, Hasil pemeriksaan otomatis, Kegiatan (impor).
  - No surat tugas ditampilkan ringkas, bagian depan + tahun (`spjNoPendek`: B-556/BPS/ST/9204/VS.300/2026 → **B-556/2026**; nomor lengkap muncul saat disorot, dan ekspor tetap memakai nomor lengkap). **Dropdown tahun** (`#spjYear`, `spjTahun`: tahun Surat Tugas tertaut → tanggal → tahun di akhir nomor → "Tanpa tahun") hanya menampilkan surat tugas tahun terpilih, dan **kembali ke tahun komputer setiap menu dibuka**.
  - Centang **Selesai** terkunci selama baris masih punya eror (tanda "masih eror"; dipaksa → ditolak dengan pesan). Baris yang sudah selesai tetap bisa dilepas centangnya.
  - **Simpan** per surat tugas (`spjSimpan`): tetap bisa disimpan walau ada eror. Eror otomatis ditulis ke Keterangan sebagai baris "⚠ … — harus ganti SIM/plat" (STNK: "harus ganti STNK/motor"); baris ⚠ lama diganti, catatan sendiri tetap. Sesudah disimpan, daftar petugasnya **tertutup**; tombol Buka/Tutup atau klik baris surat tugas untuk membukanya lagi (`spjBuka`).
  - Pemeriksaan otomatis (`spjCek`, indeks `spjIdx`): SIM/STNK habis berlaku sebelum tanggal berangkat. **Rentang**: nama di SIM atau no plat yang sama tidak boleh dipakai orang lain pada rentang surat tugas yang bertumpang-tindih untuk perjalanan sejenis (pergi ↔ pergi, pulang ↔ pulang, tambahan ↔ tambahan). Satu orang boleh memakai SIM/plat yang sama untuk pergi & pulang, dan SIM/plat pergi petugas A boleh sama dengan pulang petugas B. **Pasangan**: pasangan SIM–plat yang paling dulu disimpan menjadi acuan; SIM itu dengan plat lain, atau plat itu dengan SIM lain, langsung eror di baris mana pun. Rentang dihitung dari Surat Tugas tertaut atau tanggal dd/mm/yyyy; bila tidak diketahui, dianggap sama hanya jika no surat tugasnya sama. Isian bermasalah berwarna merah dan alasannya ditulis di bawah Keterangan.
  - Di layar < 1100 px setiap baris tampil sebagai kartu bertumpuk.
- **Logo**: lambang BPS (`frontend/public/assets/logo-bps.svg`, dari Wikimedia Commons *File:Lambang_Badan_Pusat_Statistik_(BPS)_Indonesia.svg*, hanya berisi elemen path tanpa skrip) dipakai sebagai logo di sidebar, halaman login, dan favicon, dengan latar lingkaran putih agar warnanya tetap terlihat di tema gelap.
- **Pajak di Pelatihan & Bahan dan Belanja Kantor** (`rabPajakHtml`, `RAB_PAJAK_SEC`): kolom dan rumus sama dengan Belanja Modal, tetapi *Dibebankan pada* tetap per baris (di bawah uraian) dan bawaannya tanpa pajak. **Wajib pajak otomatis** (`rabWajibPajak`, `rabPjVal`): baris berakun 521211 (Belanja Bahan) atau 521811 (Barang Persediaan Barang Konsumsi) dengan Jumlah > Rp 2.000.000 otomatis memakai PPN 11% dan PPh 22 1,5%, ditandai "wajib pajak", dan pilihan 0%/Tanpa dikunci (tarif PPh lain boleh dipilih). Bila harga diketik melewati Rp 2 juta, baris langsung digambar ulang.
- **Belanja Lembur** (`rabLemburHtml`): satu baris per pegawai dengan kolom No, Nama pegawai (hanya pegawai, bukan mitra; `data-ac="organik"`, disimpan di `RabLine.nama`), Uraian, Volume, Satuan (selalu **Jam**), Harga satuan, dan Jumlah. Kolom *Dibebankan pada* ditiadakan: semua baris otomatis dibebankan ke detil lembur pertama di RO itu (`rabLemburFix`), karena akun lembur hanya punya satu detil. Ekspor Excel RAB ikut memuat lembar Belanja Lembur dengan nama pegawai.
- **Bagian RAB Belanja Dukman** (RO 2886) berbeda dari RAB PPIS: **Belanja Lembur** (bawaan akun 512211 Uang Lembur), **Belanja Modal** (semua akun 53…; bagian ini juga ada di RAB PPIS), **Belanja Kantor** (semua akun 52… di RO 2886). Semuanya berupa baris biaya (uraian × volume × harga), dengan tombol *Tambah cepat* sendiri. RAB PPIS tetap memakai Honor, Pelatihan & Bahan, dan Perjadin. Bagian lama yang sudah berisi data pada RAB Dukman lama tetap tampil (`RabSecDef.mode`, `rabSecsMode`).
- **Pengaturan › Akun POK tiap bagian RAB**: dibagi dua tab, **RAB PPIS** dan **Belanja Dukman** (RO 2886), masing-masing dengan daftar akun sendiri; satu baris per bagian RAB (Honor, Pelatihan & Bahan, tiap Perjadin) — chip akun terpilih (× untuk melepas, minimal 1) dan isian “+ akun” (ketik kode 6 digit / awalan mis. 524 lalu Enter, atau pilih dari daftar akun 52… di POK); ↺ kembali ke bawaan. Disimpan di `st.rabAkun` sebagai `{ppis, dukman}` (format lama disalin ke keduanya; hak menu Pengaturan, server & klien), berlaku untuk pilihan *Dibebankan pada* sesuai RO RAB (`RAB_AKUN0`, `rabAkOk`, `rabAkMoOf`). Perlu restart server setelah pembaruan ini.
- **Semua template Word di Pengaturan**: kartu *Template Word* kini memuat 6 template — Surat Tugas, Rincian Biaya, Laporan Perjalanan (perorangan), Laporan Perjalanan (kolektif), KAK, Permintaan TUP — masing-masing Ekspor / Impor / Bawaan. Template tambahan disimpan di `st.tpl.<jenis>` (`lapdin`, `lapdinKol`, `kak`, `tupreq`; hak menu Pengaturan, server & klien) dan dipakai lewat `tplOf()`; kosong = template bawaan `database/seed/template/`. Perlu restart server.
- **Template Excel di Pengaturan**: kartu *Template Excel* berisi format impor data — Surat Tugas Kolektif, Honor Petugas, Pegawai & Mitra, Tarif Transport — masing-masing Unduh / Ganti (.xlsx) / Bawaan. File pengganti diperiksa: judul kolom wajib (Pelaksana / Nama / NAMA LENGKAP / Kampung) harus ada di 15 baris teratas. Disimpan di `st.xtpl.<jenis>` (hak menu Pengaturan); tombol unduh template di halaman Kolektif & Honor ikut memakai file pengganti (`xtplSave`). Perlu restart server.
- **Rekap petugas (RAB Perjadin)**: tombol *Rekap petugas* di samping + Pengawas / + Pendata membuka pop up hanya-lihat (`#dRabRekap`, `rabRekapPetugas`): kolom No · Pengawas (+ tanggal) · Kampung pengawas · Petugas · Kampung petugas, satu baris per petugas (sel pengawas digabung), petugas tanpa pengawas di akhir; ringkasan jumlah. Tombol *Salin* menyalin rekap sebagai tabel (teks bertab + HTML) untuk ditempel ke Excel / Word / WhatsApp.
- **Pengaturan digabung ke Database**: menu *Pengaturan* kini sub-menu grup Database (Pegawai & Mitra · Tarif Transport · POK & Anggaran · Pengaturan), tidak lagi menu tersendiri. Fungsi redundan dihapus: (1) kartu *Impor data awal dari Excel lama* (isinya sudah ada di impor Pegawai, impor Tarif, Impor Excel Daftar Surat Tugas, dan Cadangan .json); (2) tombol Unduh / Unggah / Kembali ke bawaan di editor teks template (sudah ada di Pengaturan › Template Word). Editor teks template (`#v-tpl`) sebelumnya tidak punya pintu masuk; kini dibuka lewat tombol *Edit teks* di Template Word (`data-nav="tpl"`), dan *Kelola file template →* kembali ke Pengaturan.
- **Margin A4 kecil**: semua keluaran A4 memakai margin 1,27 cm (Word "Sempit") — `.docx` Surat Tugas, SPD, Lampiran, Rincian Biaya, Laporan Perjalanan, KAK, Permintaan TUP lewat `a4Fit` (`A4.mar = 720`), plus pratinjau HTML, cetak, dan KAK `.doc`. Tabel yang dulu selebar area isi lama (170 mm) ikut dilebarkan ke 184,6 mm.
- **Hotel (dengan bukti) per anggota Terlampir**: di *Rincian Biaya › E · Rincian per anggota tim*, tombol **Rinci** pada kolom Hotel membuka isian khusus orang itu — nama hotel pertama (malam × tarif tetap di kolom Hotel), hotel / penginapan tambahan (+ Tambah, ×, subtotal langsung), dan *Samakan hotel dengan rincian utama*. Disimpan di `_perOrang[kode].HOTEL_TEMPAT` / `.hotel2`; `personRec` memakainya untuk dokumen Rincian Biaya orang itu dan malam tanpa bukti otomatis ikut menyesuaikan (petunjuk angka di kolom Penginapan riil ikut berubah).
- **Logo tidak terpotong dengan margin kecil**: `a4Fit(doc, hdr)` menaikkan margin atas section yang punya logo mengambang di atas teks — logo di header (`a4Hdr(zip)`: `positionV relativeFrom="margin"` negatif, mis. logo Sensus Ekonomi di Surat Tugas & SPD) atau di paragraf teratas (mis. logo BPS) — sehingga logo tetap ≥ 5 mm dari tepi kertas. Halaman lain tetap 1,27 cm. Berlaku untuk semua dokumen (ST, Rincian Biaya, Laporan, KAK, Permintaan TUP) dan template impor.
- **Laporan › Daftar Hadir**: menu baru di grup Laporan (daftar juga di *Daftar Laporan › Daftar Hadir*). **Terintegrasi dengan Surat Tugas jenis Pelatihan**: daftar hadir dibuat dengan memilih ST Pelatihan (menu Daftar Hadir, atau tombol ✓ di baris ST Pelatihan pada *Surat Tugas › Daftar*); kegiatan, tempat & tanggal terisi dari ST, peserta = petugas ST dan selalu disinkronkan (tidak bisa diketik / ditempel sendiri; jabatan boleh disesuaikan). Satu daftar hadir bisa memuat beberapa ST Pelatihan (gelombang / kelas); satu ST hanya di satu daftar hadir (`recs`). Penanda tangan Mengetahui (Kepala) & Pembuat daftar. **Unduh (.xlsx)** mengisi `database/seed/template/daftar_hadir.xlsx` langsung di XML (`89_hadir.ts`, `dhXlsx`) — kop, logo, gaya, area & judul cetak tetap; baris peserta sebanyak jumlah peserta (nomor tanda tangan kiri/kanan bergantian), blok tanda tangan ikut bergeser. Template bisa diganti di *Pengaturan › Template Excel* (`st.xtpl.dhadir`). Data: `st.lapdin.hadir`, hak menu `dhadir` (mewarisi hak Laporan Perjalanan bila belum diatur). Perlu restart server.
- **Laporan › Undangan**: menu baru di grup Laporan (daftar juga di *Daftar Laporan › Undangan*). **Terintegrasi dengan Surat Tugas jenis Pelatihan** (seperti Daftar Hadir): undangan dibuat dengan memilih ST Pelatihan (menu Undangan, atau tombol kalender di baris ST Pelatihan pada *Surat Tugas › Daftar*); kegiatan (tanpa awalan "Pelatihan Petugas" karena sudah ada di template), tanggal pergi–pulang & tempat terisi dari ST, petugas = petugas ST dan selalu disinkronkan (tidak bisa diketik / ditempel; jabatan boleh disesuaikan); bisa beberapa ST Pelatihan per undangan. Lengkapi nomor surat (bisa dipilih dari register Nomor Surat), tanggal surat, penerima, waktu, dan Kepala penanda tangan. **Unduh (.docx)** & **Pratinjau** mengisi `database/seed/template/undangan.docx` (`89_undangan.ts`, `undDocx`): isian `[…]` diganti (warna merah penanda dibuang), "Lampiran" = 1 (satu) berkas bila ada petugas, petugas jadi tabel No / Nama / Jabatan di halaman *Lampiran 1 · Daftar Petugas* (tanpa petugas halaman itu dibuang). Gambar tanda tangan & stempel Kepala **dibuang** dari template bawaan (`scripts/bersihkan_template_kak.py`) dan juga saat dokumen dibuat (template impor). Template bisa diganti di *Pengaturan › Template Word*. Data: `st.lapdin.undangan`, hak menu `undangan` (mewarisi hak Laporan Perjalanan bila belum diatur). Perlu restart server.
- **Simpan & daftar di menu Daftar Hadir / Undangan**: editor punya tombol **Simpan** (mengirim langsung ke server dan menunggu konfirmasi; isian tetap tersimpan otomatis saat diketik). Daftar yang telah dibuat ada di menu *Laporan › Daftar* (dulu "Daftar Laporan"), tab Daftar Hadir / Undangan: buka, unduh, hapus.
- **Pemilih Surat Tugas bersama di grup Laporan** (Laporan Perjalanan, Daftar Hadir, Undangan): satu kotak *Cari & pilih Surat Tugas* = pilihan **tahun** (bawaan = T.A. aktif; ada "Semua tahun") + ketik **nama petugas / nomor surat / maksud / tujuan** → daftar hasil (baru muncul setelah mengetik; sebelum itu hanya jumlah surat tugas; maks. 30 terbaru, jumlah cocok ditampilkan) dengan tombol aksi langsung: per pelaksana / kolektif (Laporan Perjalanan), Buat / Buka daftar hadir atau undangan (hanya ST jenis Pelatihan). Menggantikan dropdown & kolom cari terpisah (`renderStPick` di `87_lapdin.ts`, `[data-stpk]`).
- **Satu tombol Gemini** (Laporan Perjalanan per hari & KAK di Maksud dan Tujuan, Waktu, Petugas, Keluaran — menggantikan *Rapikan* / *Susun draf* / *Saran Gemini*): satu permintaan `/api/ai/gemini` mengembangkan **kata kunci / catatan singkat menjadi tulisan esai** (2–4 paragraf naratif, tanpa poin / nomor / sub-judul) — panel berisi **Versi esai** (atau **Draf esai** bila kosong) dengan tombol *Pakai versi ini*, plus maks. 3 **saran penulisan** singkat (±15 kata, contoh 1 kalimat) — dilipat di "Saran penulisan (n)", satu baris per saran dengan *Sisipkan*. Isian tidak berubah sampai dipilih; keduanya bisa *Urungkan*. Gemini dilarang mengarang fakta — informasi yang belum ada ditulis `[ … ]`, juga di contoh saran. Model bawaan alias `gemini-flash-latest`; nama model tidak sah (mis. "Gemini") diabaikan; bila model dipensiunkan / sedang sibuk / habis waktu, server otomatis mencoba `gemini-flash-latest` lalu `gemini-flash-lite-latest` (bila semua sibuk: pesan "coba lagi beberapa saat"). Diuji tersambung ke API Gemini sungguhan (±13–50 detik per permintaan).
- **Laporan › Laporan Instruktur** & **Laporan › Laporan Pelatihan** (`89_pelatihan.ts`, tab sendiri juga di *Laporan › Daftar*): dibuat dari **Surat Tugas jenis Pelatihan** lewat kotak *Cari & pilih Surat Tugas*.
  - *Laporan Instruktur* (`st.lapdin.instr`, template `laporan_instruktur.docx` dibuat dari contoh terisi "9106_Laporan Inda SKP.docx" oleh `scripts/buat_template_instruktur.py` — data & foto contoh dibuang, diganti penanda `[…]`): satu laporan per instruktur (klik nama petugas ST — hanya yang berstatus **pegawai**; mitra tidak ditampilkan, ST pelatihan tanpa pegawai tidak muncul di pemilih; `insPegawai`). Otomatis: kegiatan, tempat, waktu, nama & NIP instruktur, **Lampiran 1** biodata peserta (dari Daftar Hadir ST bila ada, selain itu petugas ST; NIP & unit untuk pegawai, "-" untuk mitra), nama di **Lampiran 2** nilai, hari-hari **Lampiran 4** jadwal, kelompok **Lampiran 5** "HARI EFEKTIF PERTAMA, KEDUA, …". Diisi sendiri: JK, nilai, **Lampiran 3** masalah & pemecahan, acara jadwal per hari, foto dokumentasi (unggah, diperkecil otomatis, disimpan seperti foto Laporan Perjalanan `api/foto/lapdin-<laporan>-<foto>`), ringkasan opsional (tombol Gemini). Tabel lampiran di .docx dibangun dari baris contoh terakhir di template (jadwal: baris hari + baris acara); Lampiran 5 dari paragraf `[Judul Hari]` + paragraf gambar sesudahnya.
  - *Laporan Pelatihan* (`st.lapdin.lpel`, template `laporan_pelatihan.docx` dari "Laporan kegiatan Pelatihan Petugas Sensus Survei BPS.docx"): judul, tanggal & jumlah peserta (dari Daftar Hadir bila ada, selain itu petugas ST) otomatis; isian 1–13 (panitia 4a–d, metode, JP, fasilitator per baris, evaluasi, tindak lanjut) ditulis ke kolom nilai tabel dicari dari labelnya; lampiran A–J dicentang = "Terlampir", tidak = "-".
  - Kedua template dibersihkan dari font tersemat (laporan pelatihan: `scripts/bersihkan_template_kak.py`, ±10 MB → ±18 KB) dan bisa diganti di *Pengaturan › Template Word*. Hak menu `linstr` / `lpel` (mewarisi hak Laporan Perjalanan bila belum diatur). Perlu restart server.
- **Jumlah baris per halaman (bawaan 10)**: bilah *Tampilkan 10 / 20 / 30 / 50 / 100 / Semua baris* + ‹ Hal. x / y › di bawah daftar: **Surat Tugas › Daftar** (menggantikan "Tampilkan 200 lagi"; hanya baris halaman aktif yang dirender; cari / tahun / filter kembali ke halaman 1; `st.nav.listPg`, `60_list.ts`), serta **Laporan › Daftar** (tiap tab), **Database** (Pegawai & Mitra, kampung & tarif, kode klasifikasi, POK — rincian akun POK ikut akun induknya), **Daftar RAB**, **Catat UP / TUP** (daftar baris `.trow`), **Permintaan Revisi** (`ldPager` di `87_lapdin.ts`, pilihan per daftar di `st.nav.pager`). Batas 400 baris kode klasifikasi dihapus karena sudah berhalaman. Klik menu di sidebar atau tab lain (sub-tab, bulan TUP/UP) mengembalikan semua daftar ke halaman 1 dan 10 baris per halaman.
- **Dropdown pilihan di kolom isian grup Laporan**: kolom teks di Laporan Perjalanan (judul hari, keterangan foto), KAK (K/L, jabatan penanggung jawab), Daftar Hadir, Undangan (nomor surat dari register Nomor Surat, kepada, waktu, tempat), Laporan Instruktur (kegiatan, tempat, kota, kepada, unit, JK, jam & acara jadwal, judul hari dokumentasi) dan Laporan Pelatihan (judul, penanggung jawab, tim = nama pegawai, jumlah kelas, JP) membuka daftar pilihan begitu diklik; bisa disaring dengan mengetik dan tetap boleh diisi bebas. Pilihan = data aplikasi (pegawai, jabatan, kampung, surat tugas pelatihan) + isian yang pernah dipakai, tanpa duplikat (`data-ac="opsi:<grup>"`, `lapOpsi` / `lapAcPasang` di `89_pelatihan.ts`, memakai kotak saran `#acBox`).
- **Kop surat tetap di tengah**: kotak teks mengambang yang posisinya angka tetap dari margin (kop "BADAN PUSAT STATISTIK / KABUPATEN MAYBRAT" dan alamat di Surat Tugas) dulu di tengah area isi margin 2,54 cm; `a4Fit` kini memusatkannya ulang di area isi margin 1,27 cm (juga cadangan VML). Objek yang tidak di tengah tetap di posisi yang sama di kertas.
- **Rincian Biaya .docx tanpa kolom Keterangan**: `dropKet` (`30_docx.ts`, hanya bagian biaya) membuang kolom "Keterangan" dari tabel Daftar Pengeluaran Riil dan Rincian Perhitungan; lebarnya dipakai untuk kolom "Rp." (± 1,45 cm, `noWrap`) dan kolom nilai, sehingga "Rp." tidak lagi patah ke bawah. Kolom "Rp." di Kuitansi ikut dilebarkan dari kolom nilai. Berlaku juga untuk template Rincian Biaya hasil impor.
# grandcodex-dev
