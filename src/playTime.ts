import type { Lang } from "./i18n";

// "2h 53m" / "47m" (how the catalog's runtimes are written, see api.ts formatRuntime) in minutes.
export function durationMinutes(duration?: string): number | null {
  const match = duration?.trim().match(/^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?$/i);
  if (!match || (!match[1] && !match[2])) return null;
  return Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0);
}

// "2:02" from an hour up; "47 د" / "47m" below it, where "0:47" would read as seconds.
export function durationText(duration: string | undefined, lang: Lang): string | undefined {
  const total = durationMinutes(duration);
  if (total == null) return duration;
  const hours = Math.floor(total / 60);
  if (hours) return `${hours}:${String(total % 60).padStart(2, "0")}`;
  return lang === "ar" ? `${total} د` : `${total}m`;
}

export function clockTime(date: Date): string {
  return `${date.getHours() % 12 || 12}:${String(date.getMinutes()).padStart(2, "0")}`;
}

// "ص" / "م"
export function periodText(date: Date, lang: Lang): string {
  const morning = date.getHours() < 12;
  return lang === "ar" ? (morning ? "ص" : "م") : morning ? "AM" : "PM";
}

const DAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const DAYS_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function dayText(date: Date, lang: Lang): { weekday: string; date: string } {
  const ar = lang === "ar";
  return { weekday: (ar ? DAYS_AR : DAYS_EN)[date.getDay()], date: `${date.getDate()} ${(ar ? MONTHS_AR : MONTHS_EN)[date.getMonth()]}` };
}

export function clockTimeLong(date: Date, lang: Lang): string {
  const morning = date.getHours() < 12;
  return `${clockTime(date)} ${lang === "ar" ? (morning ? "صباحًا" : "مساءً") : morning ? "AM" : "PM"}`;
}

export function positionText(totalSeconds: number): string {
  const total = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

// "8 ثوانٍ" / "11 ثانية"
export function secondsText(n: number, lang: Lang): string {
  if (lang !== "ar") return `${n} ${n === 1 ? "second" : "seconds"}`;
  if (n === 1) return "ثانية";
  if (n === 2) return "ثانيتين";
  return n <= 10 ? `${n} ثوانٍ` : `${n} ثانية`;
}
