# Cuplikin App

Aplikasi mobile AI Clipper (Android + iOS) untuk mengubah video panjang menjadi klip vertikal 9:16 siap unggah ke TikTok, Reels, dan YouTube Shorts.

## Prasyarat Komputer Baru

- **Git** & **Node.js 20+** (`npm` workspaces)
- **Docker Desktop** (untuk PostgreSQL 16, Redis 7, FFmpeg worker, dan Face Service)
- **Python 3.11** (hanya jika menjalankan `apps/face-service` lokal di luar Docker)
- **Android Studio / Xcode / Akun EAS** (untuk build Expo Dev Client `apps/mobile`)

## Setup Cepat

1. Clone repository & install paket Node.js:
   ```bash
   git clone https://github.com/nurfajaryulianto/Cuplikin_app.git
   cd Cuplikin_app
   npm install
   ```
   *(Di Windows PowerShell jika `npm.ps1` diblokir policy, gunakan `npm.cmd install`.)*

2. Siapkan file environment:
   - Salin `.env.example` menjadi `.env`.
   - Isi `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ENCRYPTION_KEY` (64 karakter hex).
   - Isi `EXPO_PUBLIC_API_URL` dengan IP LAN / domain server API.

3. Setup Google Cloud (manual di GCP Console):
   - Aktifkan **Cloud Storage**, **Cloud Speech-to-Text v2**, dan **Google Drive API v3**.
   - Buat bucket `GCS_BUCKET_NAME` + lifecycle rule hapus otomatis setelah **2 hari (48 jam)**.
   - Unduh Service Account JSON ke path `GOOGLE_APPLICATION_CREDENTIALS` dan isi `GCS_PROJECT_ID` + `GOOGLE_DRIVE_API_KEY`.
   - Isi `GEMINI_API_KEY` di `.env` (fallback server) atau masukkan langsung melalui menu **Pengaturan** di aplikasi (BYOK).

4. Jalankan infrastruktur Docker & migrasi database:
   ```bash
   docker compose -f infra/docker-compose.yml up -d --build
   npm run db:migrate
   ```

5. Setup `apps/face-service` lokal tanpa Docker (opsional):
   Lihat instruksi lengkap di `apps/face-service/requirements.txt`.

## Verifikasi & Development

```bash
npm run build
npm run lint
npm run typecheck
npm test
```

Menjalankan service secara terpisah saat development:

```bash
npm run dev:api
npm run dev:worker
npm run dev:mobile
```
