import { useSyncExternalStore } from "react";
import type { Lang } from "./i18n";

// The language titles, stories and episode names are shown in - chosen apart from the app's own
// menus (Settings > Language > Content language): English menus with Arabic titles, or the other
// way round. "auto" follows the menus. App.tsx keeps this in step with the saved choice; any
// component showing catalog text reads it with useContentLang(), so a change re-renders exactly
// those components (memoized cards included) without threading another prop through every screen.

export type ContentLangPref = "auto" | Lang;

let current: Lang = "ar";
const listeners = new Set<() => void>();

export function setContentLang(next: Lang): void {
  if (next === current) return;
  current = next;
  listeners.forEach((l) => l());
}

export function getContentLang(): Lang {
  return current;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useContentLang(): Lang {
  return useSyncExternalStore(subscribe, getContentLang);
}
