# PRD: ClipForge (nama kerja) - Aplikasi AI Clipper

Dokumen ini ditulis agar bisa langsung dipakai sebagai instruksi untuk AI coding agent. Kerjakan berurutan per Fase (bagian 14). Jangan lompat fase. Setelah tiap fase, jalankan test dan laporkan hasilnya.

## 1. Ringkasan Produk

ClipForge adalah aplikasi mobile (Android + iOS) yang mengubah video panjang (podcast, live, webinar) menjadi banyak klip pendek vertikal 9:16 siap upload ke TikTok, Reels, dan YouTube Shorts. AI memilih momen terbaik, menulis headline hook, membuat subtitle karaoke per kata, dan menulis caption + hashtag.

- **Target pengguna:** clipper Indonesia (pemula sampai semi-pro), termasuk yang ikut program clipper berbayar dengan brief wajib.
- **Bahasa UI:** Bahasa Indonesia (default). Siapkan i18n agar bisa tambah Inggris.
- **Metrik sukses MVP:**
  1. Waktu dari upload sampai klip jadi kurang dari 0,5x durasi video
  2. Minimal 60% klip yang disarankan AI dipakai user
  3. Kegagalan proses di bawah 3%

## 2. Tech Stack (WAJIB diikuti)

| Lapisan | Pilihan |
| --- | --- |
| Mobile app | React Native + Expo (managed, dev client), TypeScript strict, Expo Router |
| State & data | Zustand (state lokal), TanStack Query (server state), react-hook-form + zod |
| UI | NativeWind (Tailwind) atau StyleSheet; tema gelap default |
| Video player | `expo-video` |
| Backend API | Node.js 20 + Fastify + TypeScript |
| Database & Auth | PostgreSQL (Supabase) atau Firebase; pilih satu, abstraksikan lewat repository layer |
| Queue | BullMQ + Redis |
| Video worker | Node worker + FFmpeg (container Docker terpisah dari API) |
| Face tracking | Python microservice (MediaPipe Face Detection) atau OpenCV; dipanggil worker |
| Storage | Google Cloud Storage (signed URL, lifecycle delete 48 jam) |
| AI (semua dari Google) | Gemini API (model lewat env `GEMINI_MODEL`, default model Flash terbaru yang mendukung video/audio); Google Cloud Speech-to-Text v2 untuk transkrip dengan timestamp per kata |
| Push notif | Expo Notifications (FCM/APNs) |
| Monitoring | Sentry (app + backend), log terstruktur (`pino`) |
| Deploy | API + worker di Google Cloud Run atau VPS Docker; CI GitHub Actions |

**Aturan penting:** semua proses berat (download video, transkrip, analisis AI, face tracking, render FFmpeg) berjalan di **SERVER**. Aplikasi React Native hanya untuk upload, kontrol, preview, dan download. API key Gemini/Google **TIDAK BOLEH** ada di bundle/storage lokal aplikasi mobile maupun dipanggil langsung dari mobile; jika user memasukkan API key sendiri (BYOK), key dikirim sekali lewat HTTPS ke backend untuk dienkripsi dan disimpan di server, dan semua panggilan AI tetap lewat backend/worker.

## 3. Scope

- **MVP (Fase 1-4):** auth, upload/link Drive, Auto Klip AI, Potong Klip manual, subtitle karaoke, headline, caption, bingkai 9:16 (face-follow, podcast 2 orang, blur, warna), preview + edit sebelum render, download/share, retensi 48 jam.
- **Fase 2:** Mode Brief, brand kit/preset gaya, notifikasi.
- **Di luar scope (jangan dibuat):** editor timeline penuh, posting otomatis ke sosmed, fitur kolaborasi tim, sistem pembayaran/kredit, referral/promo, admin panel (aplikasi ini untuk pemakaian pribadi), download video dari YouTube/TikTok via scraper (risiko hak cipta dan melanggar ToS).

## 4. Fitur Detail dan Acceptance Criteria

### F1. Autentikasi dan Akun
- Daftar/login dengan Google Sign-In atau email+password sebagai default MVP untuk pemakaian pribadi; nomor WhatsApp + OTP opsional lewat env (`FEATURE_WA_OTP`).
- Aturan satu akun aktif di satu perangkat (login baru mencabut refresh token lama) dibuat opsional lewat env (`SINGLE_DEVICE_SESSION`) agar fleksibel saat pemakaian pribadi/testing.
- Manajemen **Gemini API Key (BYOK)** di layar Pengaturan: user dapat menambah, mengganti, menguji, atau menghapus key pribadi; backend memvalidasi ke Gemini API, mengenkripsi dengan AES-256-GCM (`ENCRYPTION_KEY` di env server), menyimpan di database, dan hanya mengembalikan status aktif plus 4 karakter akhir ke mobile (tidak pernah mengembalikan plaintext key).
- Hapus akun + hapus semua data (kepatuhan UU PDP), termasuk kredensial API key terenkripsi.
- **AC:** token JWT access 15 menit + refresh token rotasi; password di-hash argon2/bcrypt; rate limit login 5x per menit per IP; API key BYOK tidak pernah disimpan di device atau dikembalikan dalam plaintext.

### F2. Input Video
- Upload dari galeri (resumable upload langsung ke GCS via signed URL berumur pendek, chunked, bisa lanjut jika putus). Validasi ringan metadata di HP (MIME, maks 180 menit, maks 4 GB) sebelum upload tanpa transcode/downscale di HP.
- Tempel link Google Drive (akses 'Siapa saja yang memiliki link'). Backend memvalidasi akses dan mengunduh memakai Google Drive API v3 (`alt=media`) streaming langsung ke GCS agar file besar tidak gagal karena halaman virus-scan gate.
- Batas: maksimal 180 menit dan 4 GB per video. Tolak format tidak didukung dengan pesan jelas.
- Checkbox wajib: `'Saya punya izin memotong video ini'` (disimpan sebagai consent log).
- **AC:** progress upload tampil, bisa dibatalkan, bisa dilanjutkan setelah koneksi putus.

### F3. Auto Klip AI
1. Worker ekstrak audio (FFmpeg, mono 16 kHz) dan transkrip via Google Speech-to-Text v2 (bahasa Indonesia default, auto-detect opsional) dengan word time offsets dan diarization (pembicara). Untuk video panjang (> 20 menit), audio dipecah per chunk 15-20 menit (overlap 30-60 detik) lalu diproses paralel dan digabung.
2. Kirim transkrip + metadata per chunk ke Gemini untuk memilih momen (lihat prompt di bagian 9), lalu deduplikasi hasil antar-chunk. Untuk video pendek (di bawah 60 menit) bila butuh konteks visual, kirim audio atau proxy video resolusi rendah (360p) via Gemini Files API agar tidak mengunggah ulang file mentah berukuran GB.
3. Hasil: 5-20 kandidat klip, masing-masing: `start`, `end`, `headline`, `caption`, `hashtag`, skor viral 0-100, alasan singkat.
4. User melihat daftar kandidat, bisa centang, ubah headline, geser start/end, atau tambah momen sendiri, lalu tekan **Buat Klip**.
- **AC:** durasi klip 15-90 detik (bisa diatur), tidak memotong di tengah kalimat (snap ke batas kalimat dari transkrip), kandidat tidak saling tumpang tindih lebih dari 10%.

### F4. Potong Klip (manual)
- User isi jam mulai dan selesai, atau geser di pemutar. Beri headline (atau minta AI buatkan).

### F5. Mode Brief (Fase 2)
- Upload foto/PDF/teks brief program clipper. Gemini (multimodal) mengekstrak aturan terstruktur: durasi min/max, rasio, teks wajib, hashtag/mention wajib, kata terlarang, sumber video wajib.
- Tampilkan hasil ekstraksi agar user bisa koreksi, lalu terapkan ke semua klip.
- Setiap klip dicek otomatis (checklist lulus/gagal per aturan) sebelum diekspor.

### F6. Subtitle Otomatis
- Dari word timestamps. Kata yang sedang diucapkan menyala (karaoke). 4 gaya: karaoke 1 baris, 2 baris, satu kata besar, kotak/highlight.
- User bisa edit teks subtitle (koreksi salah dengar) di editor sebelum render; perubahan kata otomatis mendistribusikan ulang timestamp kata secara proporsional agar karaoke ASS (`libass`) tetap sinkron.
- Dukungan emoji opsional, sensor kata kasar opsional (toggle).

### F7. Headline Hook dan Watermark
- Headline di awal klip (3-5 detik atau sepanjang klip, pilihan), kata kunci disorot warna.
- Watermark nama akun (atas headline atau bawah video) dan teks Sumber video (nama channel asli).
- Opsi **Safe Zone Guide** di editor untuk menampilkan area aman tombol UI TikTok/Reels/Shorts agar teks tidak tertutup.

### F8. Bingkai 9:16
- **Face-follow:** crop 9:16 mengikuti wajah pembicara aktif dengan deteksi gerak bibir/VAD serta smoothing agar tidak goyang atau loncat ke pendengar diam.
- **Mode podcast 2 orang:** dua pembicara ditumpuk atas-bawah, otomatis deteksi dua wajah dengan lock posisi (hysteresis) agar tidak bertukar mendadak.
- **Blur:** video asli di tengah, latar blur.
- **Warna:** video di tengah, latar warna polos.
- **Fallback:** jika wajah tidak terdeteksi, pakai center crop atau blur.
- **Optimasi:** `face-service` hanya menganalisis rentang segmen klip terpilih pada sampling 2-5 fps lalu diinterpolasi ke 30 fps.

### F9. Gaya (Preset) dan Brand Kit
- 3 preset bawaan. User ubah font, warna, posisi, ukuran lalu simpan sebagai gaya sendiri (maks 10).
- Brand kit disimpan per profil akun/niche (lihat di bawah).
- Profil akun/niche: satu profil = satu niche dengan satu set akun (TikTok, Instagram, YouTube Shorts). Maksimal 10 profil.
- Isi profil: nama profil, niche, handle tiap platform, watermark, gaya default, sumber video default, hashtag default, warna, font, logo kecil.
- Saat membuat proyek, user memilih profil; semua klip otomatis memakai brand kit profil itu (watermark, gaya, hashtag) agar tampilan konsisten per niche.
- Caption dan hashtag yang dihasilkan AI menyesuaikan niche profil.
- **AC:** mengganti profil pada proyek mengubah default watermark, gaya, dan hashtag; profil bisa dibuat, diubah, dan dihapus.

### F10. Caption Siap Tempel
- Caption + hashtag (jumlah bisa diatur), versi TikTok, Reels, Shorts. Tombol salin satu ketuk.
- Hashtag/mention wajib dari brief ditambahkan otomatis.

### F11. Preview dan Edit Sebelum Render (TAMBAHAN)
- Server membuat proxy video 360p polos satu kali per proyek/segmen; subtitle karaoke, headline, watermark, dan safe-zone guide dirender ringan secara real-time di client RN selama editing agar cepat dan tidak boros render server.
- Edit: trim start/end, ganti gaya, ganti bingkai, edit headline/subtitle.
- Render final di server 1080x1920, 30 fps, H.264 + AAC, bitrate 6-8 Mbps (FFmpeg + `libass`).

### F12. Download dan Bagikan
- Simpan ke galeri (`expo-media-library`) dan share sheet ke TikTok, Instagram, WhatsApp beserta caption (disalin ke clipboard).
- Unduh semua klip sekaligus.
- Klip tersedia 48 jam, tampilkan countdown dan notifikasi pengingat 6 jam sebelum hapus.

### F13. Status Job dan Notifikasi (TAMBAHAN)
- Layar progres: Mengunggah, Transkrip, Analisis AI, Menunggu pilihan, Render, Selesai. Persentase dan estimasi sisa waktu via SSE (Redis Pub/Sub) dengan polling sebagai fallback.
- Push notification saat kandidat siap dan saat klip selesai (app boleh ditutup).
- Tombol coba ulang jika gagal; error ramah pengguna.

### F14. Riwayat Proyek (TAMBAHAN)
- Daftar proyek, status, jumlah klip, sisa waktu retensi. Hapus manual kapan saja.

### F15. Onboarding, Bantuan, Legal (TAMBAHAN)
- Onboarding 3 layar, video tutorial singkat, FAQ, tombol hubungi WhatsApp admin.
- Syarat & Ketentuan, Kebijakan Privasi, penegasan hanya untuk video yang berizin.

## 5. Alur Pengguna Utama

1. Buka app, login, onboarding.
2. Beranda: pilih Auto Klip AI / Klip Sesuai Brief / Potong Klip.
3. Pilih video (galeri atau link Drive), centang izin, mulai.
4. Tunggu progres (boleh tutup app, dapat notifikasi).
5. Pilih kandidat momen, edit headline/subtitle/gaya/bingkai, lihat preview.
6. Tekan **Buat Klip**, tunggu render, notifikasi selesai.
7. Unduh atau bagikan klip + salin caption.

## 6. Daftar Layar (React Native)

- Splash
- Onboarding
- Login/Daftar
- Beranda
- Pilih Mode
- Input Video
- Progres Job
- Daftar Kandidat Momen
- Editor Klip (preview, trim, subtitle, headline, gaya, bingkai)
- Hasil Klip
- Riwayat Proyek
- Gaya Saya
- Profil Akun/Niche (Brand Kit)
- Pengaturan
- Bantuan
- Syarat/Privasi

## 7. Arsitektur dan Pipeline

```text
Mobile (RN) -> API (Fastify) -> Queue (BullMQ/Redis) -> Worker
   |                |                                   |
   |-- signed URL --> GCS <---- download/upload ---------|
   |                |-- Postgres (users, jobs, clips)
   |                |-- Push notif (FCM/APNs)

Worker: ingest -> extract audio -> Speech-to-Text -> Gemini (pilih momen)
        -> [user pilih] -> face tracking -> FFmpeg render (crop+subtitle ASS+headline) -> GCS
```

### Catatan implementasi
- Subtitle dirender via file ASS (`libass`) agar karaoke per kata presisi; font di-bundle di container worker.
- Render tiap klip = satu job kecil (paralel, concurrency dibatasi) dengan FFmpeg fast input seeking (`-ss` sebelum `-i`) dan opsi akselerasi GPU/NVENC pada worker VPS bila tersedia.
- Komunikasi worker ke `face-service` memakai path volume bersama atau GCS signed URL (jangan kirim payload video besar lewat body HTTP).
- Job idempotent, ada retry (maks 3, exponential backoff), dan timeout per tahap.
- Cleanup: cron/lifecycle menghapus file dan baris klip setelah 48 jam.
- Batasi konkurensi per user (maks 2 job aktif) untuk mencegah abuse.

## 8. Model Data (tabel utama)

- `users`: `id`, `name`, `email`, `phone`, `auth_provider`, `device_id`, `created_at`, `deleted_at`
- `user_ai_credentials`: `user_id`, `provider` (`gemini`), `encrypted_key`, `iv`, `auth_tag`, `key_last4`, `updated_at`
- `sessions`: `id`, `user_id`, `refresh_token_hash`, `device_id`, `revoked_at`
- `projects`: `id`, `user_id`, `profile_id`, `title`, `source_type` (`upload`/`drive`), `source_uri`, `duration_sec`, `language`, `status`, `expires_at`
- `transcripts`: `project_id`, `words` (`jsonb`: `word`, `start`, `end`, `speaker`), `full_text`
- `moments`: `id`, `project_id`, `start`, `end`, `headline`, `caption`, `hashtags`, `viral_score`, `reason`, `selected`
- `clips`: `id`, `moment_id`, `style_id`, `framing`, `status`, `output_uri`, `duration_sec`, `expires_at`
- `styles`: `id`, `user_id` (`null` = bawaan), `name`, `config` (`jsonb`)
- `account_profiles`: `id`, `user_id`, `name`, `niche`, `handles` (`jsonb` per platform), `brand_kit` (`jsonb`), `default_style_id`, `default_hashtags`
- `briefs`: `id`, `project_id`, `raw_file_uri`, `rules` (`jsonb`), `check_results` (`jsonb`)
- `consents`: `user_id`, `project_id`, `text_version`, `accepted_at`
- `jobs`: `id`, `project_id`, `type`, `status`, `progress`, `error_code`, `attempts`

## 9. Integrasi Gemini (backend saja)

### Panggilan 1 - Pilih Momen
- **Input:** transkrip ber-timestamp per kalimat, durasi, bahasa, min/max durasi klip, jumlah kandidat. Gunakan structured output (response schema JSON) agar hasil selalu valid.
- **Instruksi sistem (Bahasa Indonesia):**
  > Kamu adalah editor konten short-form untuk TikTok/Reels/Shorts. Dari transkrip berikut, pilih momen yang paling berpotensi viral: hook kuat di 3 detik pertama, punya konflik/opini/fakta mengejutkan/cerita lengkap, bisa dipahami tanpa konteks video penuh. Batasan: durasi `{min}`-`{max}` detik, mulai dan berakhir di batas kalimat, tidak tumpang tindih. Untuk tiap momen berikan: `start_sec`, `end_sec`, `headline` (maks 12 kata, bahasa gaul sopan, bikin penasaran), `caption` (maks 3 kalimat), `hashtags` (5-8), `viral_score` (0-100), `reason` (1 kalimat). Jangan mengarang isi yang tidak ada di transkrip.
- **Schema respons:** array `moments` berisi objek dengan field di atas (tipe `number` untuk detik dan skor, `string` untuk teks, array `string` untuk hashtags).

### Panggilan 2 - Ekstrak Brief (Fase 2)
- Kirim gambar/PDF brief ke Gemini multimodal; minta JSON: `durasi_min`, `durasi_max`, `rasio`, `teks_wajib`, `hashtag_wajib`, `mention_wajib`, `kata_terlarang`, `sumber_wajib`, `catatan_lain`.

### Panggilan 3 - Cek Kepatuhan Brief
- **Input:** aturan + metadata klip (durasi, teks, caption).
- **Output:** daftar aturan dengan status lulus/gagal dan saran perbaikan.

### Panggilan 4 - Regenerasi Headline/Caption
- Per klip (tombol `'Buat ulang'`).

**Praktik wajib:** validasi output dengan `zod`, retry jika JSON invalid, timeout terpisah (120 detik untuk analisis momen per chunk, 60 detik untuk regenerasi/cek brief), catat penggunaan token per job, gunakan key BYOK user yang didekripsi di worker saat runtime (fallback ke `GEMINI_API_KEY` server env jika diizinkan), jangan taruh raw API key di payload job BullMQ/Redis, dan jangan pernah log API key.

## 10. Endpoint API (ringkas)

- `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `DELETE /me`
- `GET /me/gemini-key` (status + `key_last4`), `PUT /me/gemini-key` (validasi + simpan terenkripsi), `DELETE /me/gemini-key`
- `POST /uploads/init` (signed URL), `POST /uploads/complete`, `POST /projects` (dari link Drive)
- `GET /projects`, `GET /projects/:id`, `DELETE /projects/:id`
- `POST /projects/:id/analyze` (mulai Auto Klip), `GET /projects/:id/moments`
- `PATCH /moments/:id`, `POST /projects/:id/moments` (tambah manual)
- `POST /projects/:id/preview`, `POST /projects/:id/render`
- `GET /clips/:id`, `GET /clips/:id/download`
- `GET/POST/PATCH/DELETE /styles`
- `GET/POST/PATCH/DELETE /profiles`
- `POST /briefs`, `GET /briefs/:id`
- `GET /jobs/:id/events` (SSE via Redis Pub/Sub untuk progres real-time) dan `GET /jobs/:id` (polling fallback)

## 11. Persyaratan Non-Fungsional

- **Keamanan:** semua endpoint butuh auth; signed URL berumur pendek; validasi file (MIME, ukuran); rate limit; tidak menyimpan password asli; API key BYOK dienkripsi AES-256-GCM at rest dan tidak pernah dikirim ke Redis/log/response client.
- **Privasi:** video dan klip dihapus otomatis 48 jam; data pribadi minimal; patuhi UU PDP.
- **Performa:** render paralel; target proses video 60 menit selesai kurang dari 20 menit.
- **Reliabilitas:** retry otomatis.
- **Aksesibilitas dan UX:** ukuran sentuh minimal 44pt, kontras tinggi, mode gelap, pesan error berbahasa Indonesia.
- **Biaya:** pantau biaya dan kuota Gemini/Speech-to-Text per menit video; batasi panjang video dan jumlah kandidat.
- **Hak cipta:** consent checkbox, T&C, mekanisme takedown, watermark sumber video.

## 12. Struktur Folder yang Diminta

```text
clipforge/
  apps/mobile/            # Expo RN (app/, components/, features/, lib/, store/)
  apps/api/               # Fastify (routes/, services/, repositories/, plugins/)
  apps/worker/            # BullMQ worker (pipelines/, ffmpeg/, ai/)
  apps/face-service/      # Python MediaPipe (opsional)
  packages/shared/        # tipe TypeScript, zod schema, konstanta
  infra/                  # Dockerfile, docker-compose, CI
```

## 13. Risiko dan Mitigasi

| Risiko | Mitigasi |
| --- | --- |
| Biaya AI/render membengkak | Batas durasi, estimasi biaya di awal, cache transkrip |
| Hak cipta video | Consent, T&C, sumber video di klip, takedown |
| Timestamp kata meleset | Gunakan STT dengan word offsets, bukan timestamp dari LLM |
| Face tracking salah | Fallback blur/center crop, user bisa ganti bingkai |
| Upload besar putus | Resumable upload |

## 14. Rencana Pengerjaan untuk AI Agent (urut)

- **Fase 0 - Fondasi:** monorepo, TypeScript, lint, Docker compose (Postgres, Redis), skema DB + migrasi, CI.
- **Fase 1 - Akun dan Input:** F1 (termasuk BYOK Gemini API Key di Pengaturan), F2, F14 dasar. Selesai jika user bisa login, simpan/uji Gemini API Key di server, upload video resumable, dan melihat proyek.
- **Fase 2 - Pipeline AI:** ekstrak audio, Speech-to-Text, Gemini pilih momen, F3 + F4, layar kandidat. Selesai jika video uji 30 menit menghasilkan kandidat valid.
- **Fase 3 - Render:** FFmpeg + ASS subtitle, bingkai (blur, warna, center crop dulu, lalu face-follow dan podcast), headline, watermark, preview (F6-F8, F11, F12).
- **Fase 4 - Penyelesaian:** retensi 48 jam, notifikasi, status job (F12, F13).
- **Fase 5 - Pendalaman:** Mode Brief, brand kit/preset (F5, F9).

**Aturan untuk agent:** tulis test untuk parsing output Gemini dan pipeline render; gunakan `.env.example`; jangan commit secret; commit kecil per fitur; setelah tiap fase buat ringkasan yang sudah selesai, yang belum, dan asumsi yang diambil. Jika ada keputusan yang ambigu, pilih opsi paling sederhana dan catat di `DECISIONS.md`.

## 15. Kriteria Selesai MVP

- User baru bisa daftar, upload video 30 menit, memilih momen, dan mengunduh klip 9:16 dengan subtitle karaoke dan headline.
- File terhapus otomatis setelah 48 jam.
- Tidak ada API key di bundle aplikasi.
