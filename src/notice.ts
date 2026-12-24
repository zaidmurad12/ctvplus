import { ToastAndroid } from "react-native";
import type { Lang } from "./i18n";

// Pressing Watch (or an episode) used to do nothing at all when no source had a link just then - the
// spinner stopped and the viewer was left guessing. A system toast: it takes no focus and adds no view.
export function noticeCannotPlay(lang: Lang): void {
  ToastAndroid.show(
    lang === "ar" ? "تعذّر التشغيل الآن، حاول بعد قليل" : "Can't play this right now, try again shortly",
    ToastAndroid.LONG
  );
}
