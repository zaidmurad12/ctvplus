import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { font } from "../theme";
import { fs, s } from "../scale";
import type { Lang } from "../i18n";

const DAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const DAYS_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function clockTime(date: Date): string {
  return `${date.getHours() % 12 || 12}:${String(date.getMinutes()).padStart(2, "0")}`;
}

// The time and day in Home's top corner. Re-renders only itself, once a minute, on the minute - and
// not at all while Home isn't what's on screen.
function Clock({ lang, active }: { lang: Lang; active: boolean }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      setNow(new Date());
      timer = setTimeout(tick, 60000 - (Date.now() % 60000) + 50);
    };
    tick();
    return () => clearTimeout(timer);
  }, [active]);
  const ar = lang === "ar";
  const day = `${(ar ? DAYS_AR : DAYS_EN)[now.getDay()]} ${now.getDate()} ${(ar ? MONTHS_AR : MONTHS_EN)[now.getMonth()]}`;
  return (
    <View style={styles.root} pointerEvents="none">
      <Text style={styles.time}>{clockTime(now)}</Text>
      <Text style={styles.day}>{day}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { position: "absolute", top: s(28), right: s(44), alignItems: "flex-end" },
  time: { color: "#fff", fontSize: fs(22), fontFamily: font.bold, includeFontPadding: false, textShadowColor: "rgba(0,0,0,0.6)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  day: { color: "rgba(255,255,255,0.7)", fontSize: fs(13), fontFamily: font.semiBold, includeFontPadding: false, textShadowColor: "rgba(0,0,0,0.6)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
});

export default React.memo(Clock);
