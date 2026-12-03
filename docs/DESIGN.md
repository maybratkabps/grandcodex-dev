# DESIGN.md — GrandCodex

Sistem tampilan GrandCodex. Setiap halaman memakai token di bawah lewat **nama** (`var(--…)`), bukan angka/warna mentah.

**Arah:** tenang, hangat, dan rapi untuk kerja harian kantor — latar batu krem, kartu putih bersudut besar, hijau hutan,
pastel sage. Dasarnya dua desain Figma yang dipilih: *Property Management Dashboard UI Kit (Paperpillar)* untuk aplikasi
dan *Login Page Design* untuk halaman login. (Belum dibandingkan dengan situs nyata lewat UXKIN.)

**Letak token**

| Berkas | Isi |
|---|---|
| `frontend/css/paperpillar.css` (`:root`) | semua token: warna, grafik, radius, tipografi, jarak, bayangan. Dimuat paling akhir. |
| `frontend/src/90_beranda.ts` (`SCHEMES.sage`) | salinan 15 warna inti untuk skema bawaan di menu **Tema** — JS memasangnya sebagai style inline. **Ubah keduanya bersamaan.** |
| `frontend/css/login.css` (`.login-page`) | token khusus login `--lg-*` (kaca, kartu, aksen dari wallpaper) |
| `frontend/css/beranda.css` (`#v-home`) | alias `--hd-*` ke token global; jangan isi warna mentah di sini |

## Warna

Satu warna utama (hijau), satu netral gelap untuk aksi utama, tiga warna status. Kontras teks ≥ 4,5 : 1 sudah diukur di
halaman Beranda, Daftar, formulir, RPD, Manajemen User — terang dan gelap.

| Token | Terang | Gelap | Peran |
|---|---|---|---|
| `--bg` | `#eae9e3` | `#121311` | latar halaman |
| `--card` | `#ffffff` | `#1c1d1a` | kartu, sidebar, dialog |
| `--side-on` / `--ro` | `#f2f1ec` / `#f5f4ef` | `#272925` / `#232521` | hover menu; ubin kecil, kolom hanya-baca |
| `--field` | `#ffffff` | `#161714` | isi input |
| `--line` | `#e6e4dd` | `#2c2e29` | garis & tepi |
| `--ink` | `#201f23` | `#ecebe6` | teks utama; **latar tombol utama, menu & tab aktif** |
| `--muted` | `#646368` | `#9b9a94` | teks kedua, label kecil, placeholder |
| `--accent` | `#4c6c5a` | `#9cc2a8` | merek: logo, tautan, fokus, pilihan, kartu Anggaran, garis grafik |
| `--accent-soft` | `#e6efea` | `#23302a` | latar terpilih, tag biasa |
| `--ok` / `--ok-soft` | `#43692f` / `#eaf1e4` | `#a9cf8f` / `#1f2b1c` | berhasil, naik, "berlangsung" |
| `--warn` / `--warn-soft` | `#85590c` / `#f6eedc` | `#e3bf73` / `#2e2717` | perlu perhatian ("belum ada rincian") |
| `--danger` / `--danger-soft` | `#c03636` / `#fff0f0` | `#f08a8a` / `#301a1a` | galat, hapus, turun |
| `--ring` | aksen 28 % | aksen 28 % | cincin fokus 4 px |

**Grafik & ikon pastel** — pasangan kuat + lembut, dipakai berurutan:

| Seri | Kuat (garis, teks) | Lembut (latar, batang) |
|---|---|---|
| 1 | `--chart-1` = aksen | `--pp-sage-s` `#e6efea` |
| 2 | `--chart-2` `#7d5f2c` · gelap `#d2b37c` | `--pp-beige-s` `#f1e8d6` |
| 3 | `--chart-3` `#3c6f74` · gelap `#8cc3c7` | `--pp-blue-s` `#e3eeef` |
| 4 | `--chart-4` `#545b8c` · gelap `#a9b0dc` | `--pp-lav-s` `#e3e4ee` |

Pastel penuh (`--pp-sage` `#a4c8ae`, `--pp-beige` `#e5d6b8`, `--pp-blue` `#c1d8da`, `--pp-lav` `#b8bed5`) hanya untuk isian
grafik dan latar dekoratif, **tidak untuk teks**.

## Tipografi

Satu keluarga: **Inter Variable**, disimpan lokal di `frontend/public/fonts/` (jalan tanpa internet). Pengguna bisa
mengganti huruf & ukuran di menu Tema (ukuran: `--zoom`).

| Token | Ukuran | Dipakai untuk |
|---|---|---|
| `--fs-xs` | 11.5 px | tag, pil, inisial ikon |
| `--fs-sm` | 12.5 px | keterangan, petunjuk, label kecil, kepala tabel |
| `--fs-base` | 14 px | teks isi, tombol, input, menu |
| `--fs-lg` | 17 px | judul kartu, judul dialog |
| `--fs-xl` | 20 px | judul halaman di topbar |
| `--fs-2xl` | 26 px | angka KPI |
| `--fs-3xl` | 32 px | sapaan Beranda |
| `--fs-display` | 44 px | angka besar Beranda, judul "Masuk" |

Ketebalan: `--fw-regular` 400 (isi) · `--fw-medium` 500 (tombol, label, angka besar) · `--fw-semibold` 550 (judul,
penekanan) · `--fw-bold` 700 (hanya judul login). Tinggi baris: `--lh-tight` 1.1 (angka besar) · `--lh-snug` 1.3 (judul)
· `--lh-base` 1.5 (isi). Angka uang memakai `font-variant-numeric: tabular-nums` agar lurus di tabel.

## Jarak

Kelipatan 4 px: `--sp-1` 4 · `--sp-2` 8 · `--sp-3` 12 · `--sp-4` 16 · `--sp-5` 20 · `--sp-6` 24 · `--sp-8` 32 ·
`--sp-12` 48. Antar kartu 16 px; isi kartu 22–24 px (ponsel 16 px); lebar isi mengikuti layar (bisa dibatasi di Tema).

## Bentuk & kedalaman

| Token | Nilai | Dipakai untuk |
|---|---|---|
| `--r-xs` | 4 px | batang grafik kecil, tanda mini |
| `--r-sm` | 8 px | ikon kecil, chip tabel |
| `--r` | 12 px | input, dropdown saran, peringatan |
| `--r-lg` | 20 px | kartu, ubin KPI, tabel, toast |
| `--r-xl` | 24 px | sidebar, dialog, panel login |
| `--pill` | 999 px | tombol, tab, tag, pencarian |

Bayangan: hampir datar. `--sh` (1 px, kartu) dan `--sh-lg` (melayang: dialog, toast, popup Tema, menu ponsel).
Kartu **tanpa garis tepi**; pemisah memakai `--line`.

## Komponen

- **Tombol** (`.btn`, pil, tinggi 40 px; `.btn.sm` 32 px):
  - *utama* `.btn.pri` — latar `--ink`, teks `--card`. Satu per area.
  - *biasa* `.btn` — putih bertepi `--line`.
  - *senyap* `.ib` — ikon bulat tanpa tepi.
  - *bahaya* `.btn.del` — teks `--danger`.
  - Hover: latar `--ro` / tepi lebih gelap. Fokus: cincin `--ring` 4 px. Nonaktif: opasitas .45.
- **Tautan** — `button.lnk`, warna `--accent`, garis bawah saat hover.
- **Input** — tinggi 42 px, `--r`, tepi `--line`; fokus: tepi `--accent` + `--ring`; hanya-baca: latar `--ro` tanpa tepi;
  kolom tanggal kalender (`.tgl-ro`) tetap putih karena bisa diklik. Placeholder `--muted`.
- **Kartu** — `.card`: `--card`, `--r-lg`, `--sh`, judul `--fs-lg`.
- **Tag** — pil, latar *-soft* + teks warna kuat (`.tag`, `.tag.ok`, `.tag.warn`).
- **Tab** — `.subtabs button`: pil putih; yang aktif `--ink`.
- **Navigasi** — sidebar panel putih melayang (`--r-xl`); menu aktif pil `--ink`; sub-menu bergaris putus-putus. Topbar
  transparen di atas `--bg`, tombol bulat putih. Ponsel (≤ 900 px): sidebar jadi laci. Tombol **"Langsung ke isi halaman"**
  muncul pada Tab pertama.
- **Tabel** — `.tblwrap` bertepi `--line`, `--r-lg`; kepala `--muted` `--fs-sm`. Ponsel (≤ 640 px): Daftar Surat Tugas
  tampil sebagai kartu per surat.
- **Dialog** `--r-xl`, toast `--r-lg`, popup Tema `--r-lg` — semuanya `--sh-lg`.
- **Kartu perhatian** — kartu putih secara bawaan; berubah kuning (`--warn-soft`, tepi & garis atas `--warn`) **hanya** bila
  datanya perlu ditindak (mis. pagu perjalanan ≥ 90 %, RPD bulan berjalan kosong setelah tgl 10). Baris yang bermasalah
  diberi pil `--warn` pekat. Hal yang perlu dikerjakan dikumpulkan di kartu **Perlu tindakan**; tiap baris membuka daftar
  yang sudah difilter (chip "Hanya: …" dengan tombol ×).
- **Status tidak hanya lewat warna** — kalender: garis = berlangsung, titik = akan datang, cincin = selesai; pil
  perubahan menyebut pembandingnya ("+60% vs Okt 1–18").
- **Halaman login** — satu-satunya tempat efek kaca. Aksen (`--lg-accent`) diambil dari wallpaper yang diunggah Admin
  (digelapkan sampai kontras ≥ 4,5 : 1 dengan teks putih); tanpa wallpaper memakai `--accent`.

## Gambar & ikon

- Ikon garis (viewBox 24, `stroke: currentColor`, tebal 1.6–2, ujung bulat), digambar langsung sebagai SVG. **Tanpa emoji.**
- Ikon ringkas di kartu memakai inisial (ST, Rp, HO, NS) dalam lingkaran pastel seri 1–4.
- Wallpaper login: JPEG/PNG/WebP lanskap ≥ 1600 px; diperkecil otomatis ke ≤ 2400 px. Tanpa wallpaper: gradasi pastel.
- Grafik: garis `--chart-1` di atas batang `--pp-sage-s`; batang periode berjalan diarsir `--accent`.

## Aturan

- Komponen baru memakai token. Kalau butuh nilai yang belum ada, tambahkan token di `paperpillar.css` dulu.
- Hanya satu tombol `.btn.pri` per kelompok aksi; hijau `--accent` bukan untuk tombol, kecuali tombol Masuk di login.
- Efek kaca, gradasi, dan blur hanya di halaman login.
- Setiap warna teks baru dicek kontrasnya (≥ 4,5 : 1; teks ≥ 24 px cukup 3 : 1) di mode terang **dan** gelap.

## Belum dimigrasi

Berkas CSS fitur lama (`base.css`, `rpd.css`, `tup.css`, `rab.css`, `honor.css`, …) masih memakai angka px mentah untuk
ukuran huruf, jarak, dan radius. Tampilannya sudah diselaraskan lewat `paperpillar.css`; pindahkan ke token saat berkas itu
disunting berikutnya.
