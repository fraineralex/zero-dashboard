"use client";
import { useEffect, useSyncExternalStore } from "react";
import { browserLocale, translate, type Locale } from "./locale";

const subscribe = (notify: () => void) => { window.addEventListener("zero-language", notify); window.addEventListener("languagechange", notify); window.addEventListener("storage", notify); return () => { window.removeEventListener("zero-language", notify); window.removeEventListener("languagechange", notify); window.removeEventListener("storage", notify); }; };
let sessionChoice: Locale | undefined;
export function currentLocale(): Locale {
  if (typeof window === "undefined") return "es";
  let saved: string | null = null;
  try { saved = localStorage.getItem("zero-language"); } catch { /* Browser preference still works when storage is disabled. */ }
  if (sessionChoice) return sessionChoice;
  if (saved === "es" || saved === "en") return saved;
  return browserLocale(navigator.language || document.documentElement.lang || "es");
}
export function setLocale(locale: Locale) {
  sessionChoice = locale;
  try { localStorage.setItem("zero-language", locale); } catch { /* Session fallback. */ }
  document.documentElement.lang = locale;
  window.dispatchEvent(new Event("zero-language"));
}
export function useLocale() {
  const locale = useSyncExternalStore(subscribe, currentLocale, () => "es" as const);
  useEffect(() => { document.documentElement.lang = locale; document.title = `Zero Dash — ${translate("Un dashboard sin dashboard", locale)}`; }, [locale]);
  return { locale, t: (text: string) => translate(text, locale), setLocale };
}
