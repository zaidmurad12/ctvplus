import { Captions, Clapperboard, Settings as SettingsIcon, UserRound } from "lucide-react-native";

// v283: the Settings parts, picked from the wheel at the sidebar's Settings icon (the page no longer
// has its own list of them).
export type SettingsTab = "system" | "content" | "subtitles" | "account";

export const SETTINGS_TABS: { key: SettingsTab; ar: string; en: string; arHint: string; enHint: string; Icon: typeof SettingsIcon }[] = [
  { key: "system", ar: "إعدادات النظام", en: "System Settings", arHint: "اللغة وحجم الواجهة والتحديث", enHint: "Language, interface size, updates", Icon: SettingsIcon },
  { key: "content", ar: "إعدادات المحتوى", en: "Content Settings", arHint: "المتوفر والعائلي وسجل المشاهدة", enHint: "Availability, family, watch history", Icon: Clapperboard },
  { key: "subtitles", ar: "إعدادات الترجمة", en: "Subtitle Settings", arHint: "اللغة والخط والحجم واللون", enHint: "Language, font, size, colour", Icon: Captions },
  { key: "account", ar: "الحساب", en: "Account", arHint: "قائمتي وسجلك على كل جهاز", enHint: "Your list and history on any TV", Icon: UserRound },
];
