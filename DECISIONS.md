# Catatan Keputusan Teknis (DECISIONS.md)

## Fase 0 - Fondasi
1. **Nama Aplikasi & Ruang Kerja Monorepo:**
   - Aplikasi dinamai **Cuplikin App** (slug `cuplikin-app`, scope paket `@cuplikin/*`) menggantikan nama kerja `ClipForge`, menggunakan folder root workspace langsung (`apps/`, `packages/`, `infra/`) tanpa sub-folder `clipforge/` tambahan.
2. **Package Manager (`npm workspaces`):**
   - Lingkungan lokal memakai Node.js 24 (`npm` 11.16.0) dan belum terpasang `pnpm`. Dipilih **npm workspaces** (`npm.cmd` di Windows) agar monorepo berjalan native tanpa tool tambahan.
3. **Database & Abstraksi Repository:**
   - Dipilih **PostgreSQL** dengan driver `pg` dan migrasi SQL murni di `infra/db/migrations/` (dibanding ORM berat atau Firebase) agar seluruh akses data terabstraksi lewat repository layer dan mudah diaudit.
4. **Testing Framework:**
   - Dipilih **Vitest** untuk unit/integration test TypeScript di `packages/shared`, `apps/api`, dan `apps/worker` karena cepat dan mendukung ESM/TypeScript tanpa konfigurasi rumit.
5. **Docker & Python Lokal:**
   - `docker` dan `python` belum tersedia di PATH host saat Fase 0. Konfigurasi `infra/docker-compose.yml`, Dockerfile, dan kerangka `apps/face-service` tetap dibuat lengkap agar siap dijalankan di environment Docker/CI.

## Fase 1-5 - Implementasi & Integrasi
6. **Hashing Password (`bcryptjs`):**
   - Dipilih `bcryptjs` (cost 12) dibanding native `argon2` agar tidak membutuhkan kompilasi C++ (`node-gyp`) di Windows maupun Docker Alpine, sambil tetap mematuhi standar hashing aman di PRD.
7. **BYOK Gemini API Key & Server Fallback:**
   - Key BYOK user dienkripsi AES-256-GCM menggunakan `ENCRYPTION_KEY` di server dan didekripsi hanya saat runtime di API (`geminiCopy`/`geminiBrief`) atau worker (`ingestAndAnalyze`), tidak pernah disimpan di mobile maupun payload BullMQ/Redis.
8. **Preview 360p & Safe Zone:**
   - Worker membuat proxy 360p polos satu kali per proyek saat ingest; overlay subtitle, headline, watermark, dan safe-zone TikTok/Reels/Shorts dirender ringan di client RN sehingga editing instan sebelum render final FFmpeg 1080x1920.
9. **Cek Kepatuhan Brief (Hybrid):**
   - Aturan terstruktur (`durasi_min/max`, `hashtag_wajib`, `mention_wajib`, `kata_terlarang`, `sumber_wajib`) dicek secara deterministik terlebih dahulu, lalu dilengkapi pengecekan semantik Gemini untuk `teks_wajib` dan `catatan_lain`.
