import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { font } from "../theme";
import { fs, s } from "../scale";
import type { Lang } from "../i18n";
import { clockTime, dayText, periodText } from "../playTime";

// v304: the app's one clock face, on Home and in the player - the time large and light, a thin line,
// then two small lines beside it (Home: the weekday and the date; the player: the date and when what's
// playing ends).
export function ClockFace({ now, top, bottom, lang }: { now: Date; top: string; bottom?: string | null; lang: Lang }) {
  const period = <Text style={styles.period}>{periodText(now, lang)}</Text>;
  return (
    <View style={styles.face}>
      <View style={styles.lines}>
        <Text style={styles.top} numberOfLines={1}>{top}</Text>
        {!!bottom && <Text style={styles.bottom} numberOfLines={1}>{bottom}</Text>}
      </View>
      <View style={styles.rule} />
      {/* Separate texts, in reading order: in one string the digits and the Arabic letter swap sides. */}
      <View style={styles.timeRow}>
        {lang === "ar" && period}
        <Text style={styles.time}>{clockTime(now)}</Text>
        {lang !== "ar" && period}
      </View>
    </View>
  );
}

// Home's top corner. Re-renders only itself, once a minute, on the minute - and not at all while Home
// isn't what's on screen.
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
  const { weekday, date } = dayText(now, lang);
  return (
    <View style={styles.strip} pointerEvents="none">
      {/* Bright pictures reach the top edge: a soft shade there keeps the clock (and the logo) readable. */}
      <LinearGradient colors={["rgba(0,0,0,0.55)", "rgba(0,0,0,0.28)", "rgba(0,0,0,0)"]} locations={[0, 0.5, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.home}>
        <ClockFace now={now} top={weekday} bottom={date} lang={lang} />
      </View>
    </View>
  );
}

const shadow = { textShadowColor: "rgba(0,0,0,0.55)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 5 };
const styles = StyleSheet.create({
  strip: { position: "absolute", top: 0, left: 0, right: 0, height: s(150) },
  home: { position: "absolute", top: s(26), right: s(44) },
  face: { flexDirection: "row", alignItems: "center", gap: s(14) },
  lines: { alignItems: "flex-end" },
  top: { color: "#fff", fontSize: fs(14), lineHeight: fs(22), marginBottom: -fs(3), fontFamily: font.bold, includeFontPadding: false, ...shadow },
  bottom: { color: "rgba(255,255,255,0.72)", fontSize: fs(13), lineHeight: fs(21), marginTop: -fs(3), fontFamily: font.semiBold, includeFontPadding: false, ...shadow },
  rule: { width: 1, height: s(34), backgroundColor: "rgba(255,255,255,0.4)" },
  timeRow: { flexDirection: "row", alignItems: "baseline", gap: s(5) },
  time: { color: "#fff", fontSize: fs(38), lineHeight: fs(46), fontFamily: font.semiBold, includeFontPadding: false, letterSpacing: -0.5, ...shadow },
  period: { color: "rgba(255,255,255,0.72)", fontSize: fs(15), fontFamily: font.bold, includeFontPadding: false, ...shadow },
});

export default React.memo(Clock);
