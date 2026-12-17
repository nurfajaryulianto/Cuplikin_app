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
