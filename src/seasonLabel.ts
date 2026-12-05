import type { Season } from "./api";
import { Lang, pickText } from "./i18n";

// The season's own name when it has a real one ("Book One: Water"), otherwise "موسم 2" /
// "Season 2" in the app's language - catalog names are often just a generic "Season 2" or
// "الموسم 2" in one language, which read wrong once the app's language was switched.
const GENERIC_SEASON_NAME = /^\s*(season|series|specials|الموسم|موسم)\s*\d*\s*$/i;
export function seasonLabel(season: Season, lang: Lang): string {
  const name = pickText(season.titleAr, season.titleEn, lang)?.trim();
  if (name && !GENERIC_SEASON_NAME.test(name) && !/^\d+$/.test(name)) return name;
  if (season.number === 0) return lang === "ar" ? "حلقات خاصة" : "Specials";
  return `${lang === "ar" ? "موسم" : "Season"} ${season.number}`;
}
