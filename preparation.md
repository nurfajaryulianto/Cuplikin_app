# Preparation Guide — Melanjutkan Cuplikin App di Komputer Lain

Dokumen ini berisi panduan lengkap untuk meng-clone, menyiapkan environment, konfigurasi cloud/API, menjalankan stack lokal, hingga menguji **Cuplikin App** di komputer baru.

---

## 1. Informasi Repository & Arsitektur

- **GitHub Repository:** `https://github.com/nurfajaryulianto/Cuplikin_app`
- **Branch Utama:** `main`
- **Status Kode:** Fase 0–5 selesai (Auth + BYOK Gemini Key, Input Galeri/Drive/YouTube AI, Pipeline AI STT v2 `batchRecognize` + Gemini, Render FFmpeg 1080x1920 + ASS Karaoke + MediaPipe Face Service, SSE + Expo Push + Retensi 48 Jam, Mode Brief + Brand Kit/Preset Gaya).
- **Struktur Monorepo:**
  - `packages/shared` — Zod schema, konstanta, tipe TS, utilitas transkrip/YouTube/brief
  - `apps/api` — Fastify API, auth JWT rotasi, enkripsi AES-256-GCM BYOK, SSE progres, migrasi DB
  - `apps/worker` — BullMQ worker (FFmpeg, Google STT v2, Gemini API, cleanup 48 jam, Expo Push)
  - `apps/face-service` — Python 3.11 FastAPI + MediaPipe Face Detection (`face_follow` & `podcast_2_person`)
  - `apps/mobile` — React Native + Expo Router (tema gelap, i18n ID/EN)
  - `infra/` — `docker-compose.yml`, Dockerfile API/Worker, migrasi SQL `001`–`004`

---

## 2. Software Prasyarat di Komputer Baru

Pasang software berikut sebelum mulai:

1. **Git** (terbaru)
2. **Node.js 20 LTS atau 24+** (`npm` sudah termasuk; monorepo menggunakan `npm workspaces`)
3. **Docker Desktop** (direkomendasikan — otomatis menjalankan PostgreSQL 16, Redis 7, FFmpeg worker, dan `face-service`)
4. **Python 3.11** *(hanya jika ingin menjalankan atau mengembangkan `apps/face-service` secara lokal di luar Docker — WAJIB 3.11 karena `mediapipe==0.10.21` belum tersedia di Python 3.14)*
5. **Android Studio** (Android Emulator/SDK) atau **Xcode** (macOS) atau akun **Expo EAS** untuk build Expo Dev Client (`apps/mobile`)

---

## 3. Clone & Instalasi Dependensi

### Windows (PowerShell)
> Catatan: jika `npm` diblokir ExecutionPolicy Windows (`npm.ps1 cannot be loaded`), selalu gunakan `npm.cmd`.

```powershell
git clone https://github.com/nurfajaryulianto/Cuplikin_app.git
cd Cuplikin_app
npm.cmd install
```

Jika ingin menjalankan `apps/face-service` secara lokal (dan menghilangkan error import Python di IDE):

```powershell
py install -y 3.11
py -3.11 -m venv apps/face-service/.venv
apps\face-service\.venv\Scripts\python.exe -m pip install --upgrade pip
apps\face-service\.venv\Scripts\python.exe -m pip install -r apps/face-service/requirements.txt
```

### macOS / Linux

```bash
git clone https://github.com/nurfajaryulianto/Cuplikin_app.git
cd Cuplikin_app
npm install
```

Opsional lokal `face-service`:

```bash
python3.11 -m venv apps/face-service/.venv
apps/face-service/.venv/bin/python -m pip install --upgrade pip
apps/face-service/.venv/bin/python -m pip install -r apps/face-service/requirements.txt
```

---

## 4. Menyiapkan File `.env` dan Secret

File `.env` dan file Service Account JSON **tidak ikut di-push ke GitHub** demi keamanan.

1. Salin `.env.example` menjadi `.env`:
   - Windows: `Copy-Item .env.example .env`
   - macOS/Linux: `cp .env.example .env`
2. Generate secret acak untuk `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, dan `ENCRYPTION_KEY` (64 karakter hex untuk AES-256-GCM):
   ```bash
   node -e "const c=require('crypto'); console.log('JWT_ACCESS_SECRET='+c.randomBytes(32).toString('hex')); console.log('JWT_REFRESH_SECRET='+c.randomBytes(32).toString('hex')); console.log('ENCRYPTION_KEY='+c.randomBytes(32).toString('hex'));"
   ```
3. Isi variabel berikut di `.env`:

| Variabel | Status | Keterangan |
| --- | --- | --- |
| `DATABASE_URL` | Wajib | Default Docker: `postgresql://cuplikin:cuplikin_dev@localhost:5432/cuplikin` |
| `REDIS_URL` | Wajib | Default Docker: `redis://localhost:6379` |
| `JWT_ACCESS_SECRET` | Wajib | Minimal 32 karakter acak (hasil generator di atas) |
| `JWT_REFRESH_SECRET` | Wajib | Minimal 32 karakter acak berbeda |
| `ENCRYPTION_KEY` | Wajib | Tepat 64 karakter hex (untuk enkripsi BYOK Gemini Key di Postgres) |
| `GCS_BUCKET_NAME` | Wajib | Nama bucket Google Cloud Storage Anda |
| `GCS_PROJECT_ID` | Wajib | Project ID Google Cloud (dipakai GCS & Speech-to-Text v2) |
| `GOOGLE_APPLICATION_CREDENTIALS` | Wajib | Path absolut ke file Service Account JSON GCP |
| `GEMINI_MODEL` | Wajib | Default `gemini-2.5-flash` (ubah via env bila ada Flash terbaru) |
| `GEMINI_API_KEY` | Opsional* | Fallback server; bisa dikosongkan jika user selalu input BYOK di Pengaturan app |
| `GOOGLE_DRIVE_API_KEY` | Wajib utk Drive | API Key Google Drive API v3 (untuk import link Drive publik) |
| `EXPO_PUBLIC_API_URL` | Wajib utk HP | Ganti `localhost` dengan IP LAN PC (misal `http://192.168.1.10:3000`) saat uji di HP fisik |
| `EXPO_ACCESS_TOKEN` | Opsional | Token Expo untuk push notification FCM/APNs |
| `SENTRY_DSN` | Opsional | DSN Sentry untuk error tracking production |
| `FEATURE_GOOGLE_SIGNIN` & `GOOGLE_CLIENT_ID` | Opsional | Aktifkan `true` jika ingin login Google Sign-In |
| `FEATURE_WA_OTP`, `WA_OTP_WEBHOOK_URL`, `WA_OTP_WEBHOOK_TOKEN` | Opsional | Aktifkan `true` jika menyambungkan gateway WhatsApp OTP |
| `SINGLE_DEVICE_SESSION` | Opsional | `false` (default nyaman pribadi) atau `true` (1 device aktif saja) |

---

## 5. Setup Google Cloud Platform (Manual)

1. Buka [Google Cloud Console](https://console.cloud.google.com/) dan buat Project baru (catat **Project ID** -> `GCS_PROJECT_ID`).
2. Aktifkan 3 API berikut di menu **APIs & Services -> Library**:
   - **Cloud Storage API**
   - **Cloud Speech-to-Text API** (v2)
   - **Google Drive API** (v3)
3. Buat **Cloud Storage Bucket** (`GCS_BUCKET_NAME`):
   - Tambahkan **Lifecycle Rule**: `Delete object` saat `Age >= 2 days` (retensi 48 jam).
   - Tambahkan **CORS Rule** pada bucket agar resumable upload dari mobile/web lancar (`method: ["PUT", "POST", "GET", "OPTIONS"]`, `responseHeader: ["Content-Type", "Range", "Location"]`).
4. Buat **Service Account** di **IAM & Admin -> Service Accounts**:
   - Beri role **Storage Object Admin** (pada bucket) dan **Cloud Speech Client**.
   - Buat & unduh key **JSON**, simpan di folder aman (jangan commit ke git), lalu arahkan path-nya ke `GOOGLE_APPLICATION_CREDENTIALS`.
5. Buat **API Key** di **APIs & Services -> Credentials** (batasi hanya ke Google Drive API) -> isi ke `GOOGLE_DRIVE_API_KEY`.
6. Buka [Google AI Studio](https://aistudio.google.com/) untuk membuat **Gemini API Key** -> masukkan di menu **Pengaturan** dalam aplikasi (BYOK terenkripsi di server) atau di `GEMINI_API_KEY` `.env`.

---

## 6. Menjalankan Infrastruktur & Migrasi Database

### Opsi A — Menggunakan Docker Compose (Paling Mudah)

```bash
docker compose -f infra/docker-compose.yml up -d --build
```

Jalankan migrasi database (`001` sampai `004`):

```bash
npm run db:migrate
# Windows PowerShell: npm.cmd run db:migrate
```

Cek service aktif:
- API Health: `http://localhost:3000/health`
- Face Service Health: `http://localhost:8001/health`

### Opsi B — Development Terpisah (Infra Docker + App Lokal)

Jalankan Postgres & Redis saja via Docker:

```bash
docker compose -f infra/docker-compose.yml up -d postgres redis face-service
npm run db:migrate
```

Lalu jalankan di 3 terminal terpisah:

```bash
npm run dev:api
npm run dev:worker
npm run dev:mobile
```

---

## 7. Verifikasi Kode & Uji End-to-End Pertama

Jalankan seluruh pengecekan otomatis untuk memastikan environment komputer baru bersih:

```bash
npm run build
npm run lint
npm run typecheck
npm test
```

Uji Python `face-service` (bila memakai `.venv` lokal):

```powershell
apps\face-service\.venv\Scripts\python.exe -m unittest discover -s apps/face-service -p "test_*.py" -v
```

### Checklist Uji E2E Pertama (Video Nyata)
1. Buka aplikasi mobile (`npx expo run:android` / dev client).
2. Daftar akun baru (`Email + Password`), masuk ke **Pengaturan**, simpan & uji **Gemini API Key**.
3. Uji alur 1 (**Link Google Drive** atau **Galeri**): unggah video pendek 2–5 menit, centang izin, pantau progres SSE hingga kandidat momen muncul.
4. Uji alur 2 (**Link YouTube AI**): tempel link YouTube publik, verifikasi momen muncul via Gemini API, lalu lampirkan video via Galeri/Drive untuk render.
5. Buka **Editor Klip**: cek preview proxy 360p, karaoke highlight, Safe Zone Guide, pilih gaya & bingkai (`blur` / `face_follow`), tekan **Buat Klip Final (1080x1920)**.
6. Unduh hasil klip ke galeri & salin caption siap tempel.

---

## 8. Troubleshooting Umum

- **PowerShell menolak `npm`:** gunakan `npm.cmd` dan `npx.cmd`.
- **`mediapipe` gagal install di Python 3.14:** wajib pakai Python 3.11 (`py -3.11`). Di IDE VS Code/Cursor, pilih interpreter `apps/face-service/.venv/Scripts/python.exe`.
- **HP fisik tidak bisa mengakses `localhost:3000`:** pastikan HP dan PC di Wi-Fi yang sama, ubah `EXPO_PUBLIC_API_URL` ke `http://<IP_LAN_PC>:3000`, dan buka port `3000` di Windows Defender Firewall.
- **`face-service` tidak menemukan file video saat Docker:** pastikan volume bersama `shared_media:/tmp/cuplikin` aktif di `infra/docker-compose.yml` dan env `SHARED_MEDIA_DIR=/tmp/cuplikin` sesuai.
- **Upload resumable galeri ditolak GCS (CORS):** pastikan konfigurasi CORS bucket GCS sudah mengizinkan method `PUT` dan header `Content-Type` serta `Range`.
