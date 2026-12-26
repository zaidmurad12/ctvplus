// Custom-rendered subtitles (see VideoPlayer.tsx) instead of react-native-video's built-in
// textTrack pipeline, which hands rendering off to the OS's own subtitle view - a fixed
// white-on-black style with no font/color/size hook exposed through react-native-video's own
// props in the first place. Owning the rendering ourselves is what makes any of this
// selectable at all.

export type SubtitleFontKey = "cairo" | "amiri" | "tajawal" | "system";
export type SubtitleSizeKey = "small" | "medium" | "large";
export type SubtitleWeightKey = "regular" | "semibold" | "bold" | "black";

// The weights each font actually ships with (the bundled font files) - Settings only offers these.
// The device's own default font has regular and bold.
const FONT_WEIGHT_FILES: Record<SubtitleFontKey, Partial<Record<SubtitleWeightKey, string | undefined>>> = {
  cairo: { regular: "Cairo-Regular", semibold: "Cairo-SemiBold", bold: "Cairo-Bold", black: "Cairo-Black" },
  tajawal: { regular: "Tajawal-Regular", bold: "Tajawal-Bold", black: "Tajawal-Black" },
  amiri: { regular: "Amiri-Regular", bold: "Amiri-Bold" },
  system: { regular: undefined, bold: undefined },
};
export const SUBTITLE_WEIGHTS: { key: SubtitleWeightKey; labelAr: string; labelEn: string }[] = [
  { key: "regular", labelAr: "عادي", labelEn: "Regular" },
  { key: "semibold", labelAr: "متوسط", labelEn: "Medium" },
  { key: "bold", labelAr: "عريض", labelEn: "Bold" },
  { key: "black", labelAr: "ثقيل", labelEn: "Heavy" },
];
export function availableWeights(font: SubtitleFontKey): SubtitleWeightKey[] {
  return SUBTITLE_WEIGHTS.map((w) => w.key).filter((k) => k in FONT_WEIGHT_FILES[font]);
}
// A weight the chosen font doesn't have falls back to the nearest lighter one it does.
export function resolveWeight(font: SubtitleFontKey, weight: SubtitleWeightKey | undefined): SubtitleWeightKey {
  const order: SubtitleWeightKey[] = ["regular", "semibold", "bold", "black"];
  const have = availableWeights(font);
  let i = order.indexOf(weight ?? "regular");
  while (i > 0 && !have.includes(order[i])) i--;
  return have.includes(order[i]) ? order[i] : "regular";
}

// Regular weight, not Bold - subtitles read as too thick/heavy on screen at full bold,
// especially at the larger sizes below.
export const SUBTITLE_FONTS: { key: SubtitleFontKey; family: string | undefined; labelAr: string; labelEn: string }[] = [
  { key: "cairo", family: "Cairo-Regular", labelAr: "كايرو", labelEn: "Cairo" },
  { key: "amiri", family: "Amiri-Regular", labelAr: "أميري", labelEn: "Amiri" },
  { key: "tajawal", family: "Tajawal-Regular", labelAr: "تجوال", labelEn: "Tajawal" },
  // undefined = platform default font - a safe, always-available fourth option that needs no
  // bundled file at all.
  { key: "system", family: undefined, labelAr: "افتراضي", labelEn: "Default" },
];

// `percent` is display-only (the in-player panel's size slider shows it the way a real
// percentage-based size control would, e.g. "100%") - medium is the baseline 100%, small/large
// are its actual fontSize ratio rounded to the nearest 10.
export const SUBTITLE_SIZES: { key: SubtitleSizeKey; fontSize: number; percent: number; labelAr: string; labelEn: string }[] = [
  { key: "small", fontSize: 16, percent: 70, labelAr: "صغير", labelEn: "Small" },
  { key: "medium", fontSize: 22, percent: 100, labelAr: "متوسط", labelEn: "Medium" },
  { key: "large", fontSize: 28, percent: 130, labelAr: "كبير", labelEn: "Large" },
];

export type SubtitleLanguage = "ar" | "en";

export interface SubtitleSettings {
  enabled: boolean;
  font: SubtitleFontKey;
  size: SubtitleSizeKey;
  color: string;
  background: boolean;
  // Which language of subtitle to prefer when a title carries both (the other one is used only when
  // the preferred one is missing).
  language: SubtitleLanguage;
  // The font's weight (Settings only) - see availableWeights.
  weight?: SubtitleWeightKey;
}

export const DEFAULT_SUBTITLE_SETTINGS: SubtitleSettings = {
  enabled: true,
  font: "cairo",
  size: "medium",
  color: "#ffffff",
  background: false,
  language: "ar",
  weight: "regular",
};

export function subtitleFontFamily(key: SubtitleFontKey, weight?: SubtitleWeightKey): string | undefined {
  if (!weight) return SUBTITLE_FONTS.find((f) => f.key === key)?.family;
  return FONT_WEIGHT_FILES[key]?.[resolveWeight(key, weight)];
}
// Only the device's default font takes a fontWeight; bundled fonts get their weight from the file.
export function subtitleFontWeight(key: SubtitleFontKey, weight?: SubtitleWeightKey): "normal" | "bold" | undefined {
  if (key !== "system") return undefined;
  return resolveWeight(key, weight) === "bold" ? "bold" : "normal";
}

export function subtitleFontSize(key: SubtitleSizeKey): number {
  return SUBTITLE_SIZES.find((s) => s.key === key)?.fontSize ?? 22;
}

// Sources label a track however they like ("ar", "Arabic", "العربية", "English", ...) - this reads the
// two languages we care about out of any of those spellings.
function subtitleTrackLanguage(label: string | undefined): SubtitleLanguage | null {
  const value = (label ?? "").trim().toLowerCase();
  if (!value) return null;
  if (value === "ar" || value.startsWith("ar-") || value.includes("arab") || value.includes("عرب")) return "ar";
  if (value === "en" || value.startsWith("en-") || value.includes("engl") || value.includes("انج") || value.includes("إنج")) return "en";
  return null;
}

// The track to show: the preferred language if the title has it, else the other of the two, else
// whatever single track exists.
//
// A language usually comes as several files (srt and vtt): `chosen` is every file of the language to
// show, `others` the rest - so one file that won't download isn't the end of it (see subtitleLoader).
export function subtitleTracksInOrder<T extends { language: string }>(tracks: T[] | undefined, preferred: SubtitleLanguage | undefined): { chosen: T[]; others: T[] } {
  if (!tracks?.length) return { chosen: [], others: [] };
  const want = preferred ?? "ar";
  const other: SubtitleLanguage = want === "ar" ? "en" : "ar";
  const of = (language: SubtitleLanguage) => tracks.filter((t) => subtitleTrackLanguage(t.language) === language);
  const chosen = [of(want), of(other)].find((list) => list.length) ?? tracks;
  return { chosen, others: tracks.filter((t) => !chosen.includes(t)) };
}
