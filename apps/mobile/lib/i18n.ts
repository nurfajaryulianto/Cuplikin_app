export type Locale = "id" | "en";

const dictionary = {
  id: {
    appName: "Cuplikin App",
    tagline: "Ubah video panjang menjadi klip vertikal 9:16 siap unggah.",
    statusFondasi: "Fondasi monorepo siap untuk Fase 1."
  },
  en: {
    appName: "Cuplikin App",
    tagline: "Turn long videos into upload-ready 9:16 vertical clips.",
    statusFondasi: "Monorepo foundation ready for Phase 1."
  }
} as const;

export function t(key: keyof typeof dictionary.id, locale: Locale = "id"): string {
  return dictionary[locale][key];
}
