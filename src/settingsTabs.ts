import { Captions, Clapperboard, Settings as SettingsIcon, UserRound } from "lucide-react-native";

// v283: the Settings parts, picked from the wheel at the sidebar's Settings icon (the page no longer
// has its own list of them).
export type SettingsTab = "system" | "content" | "subtitles" | "account";

export const SETTINGS_TABS: { key: SettingsTab; ar: string; en: string; Icon: typeof SettingsIcon }[] = [
  { key: "system", ar: "إعدادات النظام", en: "System Settings", Icon: SettingsIcon },
  { key: "content", ar: "إعدادات المحتوى", en: "Content Settings", Icon: Clapperboard },
  { key: "subtitles", ar: "إعدادات الترجمة", en: "Subtitle Settings", Icon: Captions },
  { key: "account", ar: "الحساب", en: "Account", Icon: UserRound },
];
