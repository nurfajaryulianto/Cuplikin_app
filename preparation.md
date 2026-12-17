# Preparation Guide — Menjalankan Cuplikin App di PC Rumah (Home Server Rp 0)

Panduan siap eksekusi untuk menjadikan **PC di rumah** sebagai server pribadi **Cuplikin App** (PostgreSQL + Redis + API + FFmpeg Worker + Face Service) yang tetap bisa diakses dari **HP di luar rumah** lewat 4G/5G secara gratis menggunakan **Tailscale**.

---

## 1. Arsitektur Home Server (Rp 0 Server)

```text
[HP Anda di Luar Rumah (4G/5G)]
        │  (Jaringan privat terenkripsi Tailscale)
        ▼
[PC Rumah — Docker Compose (restart: unless-stopped)]
  ├─ API Fastify      : port 3000
  ├─ PostgreSQL 16    : port 5432 (volume postgres_data)
  ├─ Redis 7 / BullMQ : port 6379 (volume redis_data)
  ├─ Worker FFmpeg    : render 1080x1920 + ASS + STT + Gemini
  └─ Face Service     : port 8001 (Python 3.11 MediaPipe)
```

- **Repository GitHub:** `https://github.com/nurfajaryulianto/Cuplikin_app` (branch `main`)
- **Keuntungan:** Rp 0 biaya VPS/database bulanan, render FFmpeg jauh lebih cepat memakai CPU PC, dan semua file sementara terhapus otomatis setelah 48 jam.

---

## 2. Persiapan PC Rumah agar Stabil 24/7

### A. Pasang Software Wajib di PC Rumah
1. **Git:** https://git-scm.com/downloads
2. **Node.js 20 LTS atau 24+:** https://nodejs.org/
3. **Docker Desktop** (aktifkan backend WSL2 di Windows): https://www.docker.com/products/docker-desktop/
4. **Tailscale** (untuk akses dari HP di luar rumah): https://tailscale.com/download
5. *(Opsional — hanya jika ingin debug Python `face-service` di luar Docker)* **Python 3.11** (WAJIB 3.11 karena `mediapipe==0.10.21`).

### B. Setting Windows agar PC Tidak Sleep
Buka **PowerShell (Run as Administrator)** di PC rumah, lalu jalankan:

```powershell
# Matikan sleep & hibernate saat dicolok listrik
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0

# Izinkan port 3000 untuk API Cuplikin (diperlukan agar HP via Tailscale/Wi-Fi bisa terhubung)
New-NetFirewallRule -DisplayName "Cuplikin API 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow
```

Di aplikasi **Docker Desktop -> Settings -> General**, centang:
- `Start Docker Desktop when you sign in to your computer`

> Karena semua container di `infra/docker-compose.yml` sudah memakai `restart: unless-stopped`, layanan akan otomatis menyala kembali setelah PC restart.

---

## 3. Setup Tailscale (Agar Bisa Dipakai di Luar Rumah)

1. Buat akun gratis di https://tailscale.com/ (bisa login pakai akun Google).
2. Login akun yang sama di **Tailscale PC Rumah**.
3. Pasang aplikasi **Tailscale** di **HP Anda** (Play Store / App Store) lalu login dengan akun yang sama dan aktifkan toggle VPN Tailscale.
4. Di PC Rumah, cek IP Tailscale Anda (format `100.x.y.z`):
   ```powershell
   tailscale ip -4
   ```
5. Catat IP tersebut (contoh: `100.88.12.34`) -> nanti dipakai di `.env` sebagai `EXPO_PUBLIC_API_URL=http://100.88.12.34:3000`.

---

## 4. Clone Repository & Install Dependensi

Buka **PowerShell** di PC rumah:
> Catatan: jika PowerShell menolak `npm` karena ExecutionPolicy, selalu pakai `npm.cmd`.

```powershell
git clone https://github.com/nurfajaryulianto/Cuplikin_app.git
cd Cuplikin_app
npm.cmd install
```

*(Opsional jika ingin dev `face-service` di luar Docker):*
```powershell
py install -y 3.11
py -3.11 -m venv apps/face-service/.venv
apps\face-service\.venv\Scripts\python.exe -m pip install --upgrade pip
apps\face-service\.venv\Scripts\python.exe -m pip install -r apps/face-service/requirements.txt
```

---

## 5. Setup File `.env` dan Secret

File `.env` dan file Service Account JSON **tidak tersimpan di GitHub**.

1. Salin template `.env.example` menjadi `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Generate secret acak (salin hasilnya ke `.env`):
   ```powershell
   node -e "const c=require('crypto'); console.log('JWT_ACCESS_SECRET='+c.randomBytes(32).toString('hex')); console.log('JWT_REFRESH_SECRET='+c.randomBytes(32).toString('hex')); console.log('ENCRYPTION_KEY='+c.randomBytes(32).toString('hex'));"
   ```
3. Buka `.env` dan pastikan variabel wajib terisi:

| Variabel | Contoh / Keterangan |
| --- | --- |
| `DATABASE_URL` | Biarkan default Docker: `postgresql://cuplikin:cuplikin_dev@localhost:5432/cuplikin` |
| `REDIS_URL` | Biarkan default Docker: `redis://localhost:6379` |
| `JWT_ACCESS_SECRET` | Hasil generator 64 karakter hex |
| `JWT_REFRESH_SECRET` | Hasil generator 64 karakter hex (berbeda) |
| `ENCRYPTION_KEY` | Hasil generator tepat 64 karakter hex (AES-256-GCM untuk BYOK Gemini Key) |
| `GCS_BUCKET_NAME` | Nama bucket Google Cloud Storage Anda |
| `GCS_PROJECT_ID` | Project ID Google Cloud Anda |
| `GOOGLE_APPLICATION_CREDENTIALS` | Path file Service Account JSON GCP (untuk Docker, mount atau letakkan di folder aman yang terbaca container) |
| `GOOGLE_DRIVE_API_KEY` | API Key Google Drive API v3 (untuk import link Drive publik) |
| `GEMINI_MODEL` | `gemini-2.5-flash` (default) |
| `GEMINI_API_KEY` | Opsional (fallback server); bisa dikosongkan dan input langsung dari menu **Pengaturan** di HP |
| `EXPO_PUBLIC_API_URL` | `http://<IP_TAILSCALE_PC>:3000` (contoh `http://100.88.12.34:3000`) |
| `EXPO_ACCESS_TOKEN` | Opsional — untuk push notification Expo ke HP |
| `SENTRY_DSN` | Opsional — untuk error tracking |

---

## 6. Setup Google Cloud Platform & Gemini (Manual)

1. Buka https://console.cloud.google.com/ -> buat Project baru (catat **Project ID** -> `GCS_PROJECT_ID`).
2. Aktifkan 3 API di **APIs & Services -> Library**:
   - **Cloud Storage API**
   - **Cloud Speech-to-Text API** (v2)
   - **Google Drive API** (v3)
3. Buat **Cloud Storage Bucket** (`GCS_BUCKET_NAME`):
   - **Lifecycle Rule:** hapus objek otomatis saat `Age >= 2 days` (retensi 48 jam).
   - **CORS Rule:** izinkan method `PUT, POST, GET, OPTIONS` dan header `Content-Type, Range, Location` agar resumable upload dari HP lancar.
4. Buat **Service Account** di **IAM & Admin -> Service Accounts**:
   - Role: **Storage Object Admin** dan **Cloud Speech Client**.
   - Unduh key **JSON** -> simpan di PC rumah (jangan di-commit ke Git).
5. Buat **API Key** di **APIs & Services -> Credentials** (batasi hanya ke Google Drive API) -> isi ke `GOOGLE_DRIVE_API_KEY`.
6. Ambil **Gemini API Key** gratis di https://aistudio.google.com/ -> masukkan dari menu **Pengaturan** aplikasi (BYOK terenkripsi di Postgres) atau di `.env`.

---

## 7. Jalankan Home Server & Migrasi Database

Pastikan **Docker Desktop** sudah menyala di PC rumah, lalu jalankan:

```powershell
docker compose -f infra/docker-compose.yml up -d --build
```

Tunggu semua container berstatus `running` / `healthy`:
```powershell
docker compose -f infra/docker-compose.yml ps
```

Jalankan migrasi database PostgreSQL (`001` sampai `004`):
```powershell
npm.cmd run db:migrate
```

Verifikasi koneksi dari PC rumah:
- Buka `http://localhost:3000/health` -> harus tampil `{"status":"ok","app":"Cuplikin App",...}`
- Buka `http://localhost:8001/health` -> harus tampil `{"status":"ok","service":"face-service"}`

Verifikasi koneksi dari **HP di luar rumah** (nyalakan 4G/5G + Tailscale ON):
- Buka browser HP -> kunjungi `http://<IP_TAILSCALE_PC>:3000/health` -> harus tampil `{"status":"ok","app":"Cuplikin App",...}`.

---

## 8. Build & Jalankan Aplikasi Mobile di HP

1. Pastikan `.env` memiliki `EXPO_PUBLIC_API_URL=http://<IP_TAILSCALE_PC>:3000`.
2. Build Expo Dev Client (Android USB debugging atau EAS Cloud Build):
   ```powershell
   cd apps/mobile
   npx.cmd expo run:android
   ```
   *(Atau pakai EAS Build gratis untuk menghasilkan file `.apk` yang bisa langsung di-install di HP: `npx.cmd eas build -p android --profile preview`.)*
3. Checklist uji pertama di HP:
   - Daftar akun baru -> buka **Pengaturan** -> simpan & uji **Gemini API Key**.
   - Uji **Link Google Drive** atau **Galeri** (video 2–5 menit) -> centang izin -> pantau progres SSE -> pilih momen -> preview 360p -> klik **Buat Klip Final (1080x1920)** -> klik **Simpan** ke galeri HP.
   - Uji **Link YouTube AI** -> analisis momen via Gemini API -> lampirkan file video berizin via Galeri/Drive saat siap render.

---

## 9. Perawatan & Troubleshooting

- **Update kode terbaru dari GitHub di PC rumah:**
  ```powershell
  git pull origin main
  docker compose -f infra/docker-compose.yml up -d --build
  npm.cmd run db:migrate
  ```
- **Lihat log error API atau Worker:**
  ```powershell
  docker compose -f infra/docker-compose.yml logs -f api worker
  ```
- **Backup database PostgreSQL secara berkala:**
  ```powershell
  docker exec cuplikin-postgres pg_dump -U cuplikin cuplikin > backup-cuplikin.sql
  ```
- **HP tidak bisa connect ke `http://<IP_TAILSCALE_PC>:3000`:** pastikan Tailscale aktif di PC dan HP, serta rule firewall port `3000` di langkah 2B sudah dijalankan.
- **Upload galeri gagal dengan error CORS:** periksa CORS rule bucket GCS pada langkah 6.
