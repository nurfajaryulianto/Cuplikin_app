export type Locale = "id" | "en";

const dictionary = {
  id: {
    appName: "Cuplikin App",
    tagline: "Ubah video panjang menjadi klip vertikal 9:16 siap unggah.",
    loginTitle: "Masuk ke Cuplikin App",
    registerTitle: "Daftar Akun Baru",
    emailLabel: "Email",
    passwordLabel: "Kata Sandi",
    nameLabel: "Nama Lengkap",
    loginBtn: "Masuk",
    registerBtn: "Daftar",
    homeTitle: "Beranda",
    chooseMode: "Pilih Mode Klip",
    modeAuto: "Auto Klip AI",
    modeAutoDesc: "AI pilih momen viral, hook, dan subtitle karaoke otomatis.",
    modeBrief: "Klip Sesuai Brief",
    modeBriefDesc: "Ekstrak aturan brief clipper lalu cek kepatuhan otomatis.",
    modeManual: "Potong Klip Manual",
    modeManualDesc: "Tentukan jam mulai & selesai sendiri dengan headline AI.",
    projectsTitle: "Riwayat Proyek",
    settingsTitle: "Pengaturan",
    geminiKeyTitle: "Gemini API Key (BYOK)",
    geminiKeyHint: "Disimpan terenkripsi di server, tidak pernah ada di perangkat.",
    saveKeyBtn: "Simpan & Uji Key",
    deleteKeyBtn: "Hapus Key",
    consentText: "Saya punya izin memotong video ini",
    startProcessBtn: "Mulai Proses",
    uploadGallery: "Pilih Video dari Galeri",
    driveLinkLabel: "Tautan Google Drive (Akses Publik)",
    helpTitle: "Bantuan & FAQ",
    legalTitle: "Syarat, Ketentuan & Privasi",
    deleteAccountBtn: "Hapus Akun & Semua Data",
    logoutBtn: "Keluar"
  },
  en: {
    appName: "Cuplikin App",
    tagline: "Turn long videos into upload-ready 9:16 vertical clips.",
    loginTitle: "Sign in to Cuplikin App",
    registerTitle: "Create Account",
    emailLabel: "Email",
    passwordLabel: "Password",
    nameLabel: "Full Name",
    loginBtn: "Sign In",
    registerBtn: "Register",
    homeTitle: "Home",
    chooseMode: "Choose Clip Mode",
    modeAuto: "Auto Clip AI",
    modeAutoDesc: "AI picks viral moments, hooks, and karaoke subtitles.",
    modeBrief: "Brief Compliance Mode",
    modeBriefDesc: "Extract clipper brief rules and verify every clip.",
    modeManual: "Manual Clip Cut",
    modeManualDesc: "Pick start & end times manually with AI headlines.",
    projectsTitle: "Project History",
    settingsTitle: "Settings",
    geminiKeyTitle: "Gemini API Key (BYOK)",
    geminiKeyHint: "Encrypted at rest on server, never stored on device.",
    saveKeyBtn: "Save & Verify Key",
    deleteKeyBtn: "Remove Key",
    consentText: "I have permission to clip this video",
    startProcessBtn: "Start Processing",
    uploadGallery: "Pick Video from Gallery",
    driveLinkLabel: "Google Drive Link (Anyone with link)",
    helpTitle: "Help & FAQ",
    legalTitle: "Terms & Privacy Policy",
    deleteAccountBtn: "Delete Account & All Data",
    logoutBtn: "Sign Out"
  }
} as const;

export type I18nKey = keyof typeof dictionary.id;

export function t(key: I18nKey, locale: Locale = "id"): string {
  return dictionary[locale][key];
}
