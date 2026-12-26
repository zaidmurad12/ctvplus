import React from "react";
import { StyleSheet, Text, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { font } from "../theme";
import { fs, s } from "../scale";
import { airDateParts, type Lang } from "../i18n";

// When something not out yet airs (the owner's pick of five designs, v308): the day's number in very
// large plain text with the month and weekday beside it, no boxes. Without a known date: "Coming soon".

interface Props {
  airDate?: string | null;
  lang: Lang;
}

function DateLine({ airDate, lang, z }: Props & { z: ReturnType<typeof sized> }) {
  const parts = airDateParts(airDate, lang);
  const ar = lang === "ar";
  if (!parts) return <Text style={[styles.strong, z.month]}>{ar ? "قريبًا" : "Coming soon"}</Text>;
  return (
    <View style={[styles.row, ar && styles.rowAr]}>
      <Text allowFontScaling={false} style={[styles.day, z.day]}>{parts.day}</Text>
      <View style={ar ? styles.sideAr : styles.side}>
        <Text allowFontScaling={false} numberOfLines={1} style={[styles.strong, z.month]}>{parts.month}</Text>
        <Text allowFontScaling={false} numberOfLines={1} style={[styles.soft, z.weekday]}>{parts.weekday}</Text>
      </View>
    </View>
  );
}

// Over an episode's picture: black melting in from the right, the date on it, how far off at the foot
// (where a playable episode shows its length).
export function UpcomingOverlay({ airDate, lang }: Props) {
  const away = airDateParts(airDate, lang)?.away;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient colors={FADE} locations={FADE_AT} start={{ x: 1, y: 0.5 }} end={{ x: 0, y: 0.5 }} style={StyleSheet.absoluteFill} />
      <View style={styles.corner}>
        <DateLine airDate={airDate} lang={lang} z={small} />
      </View>
      {!!away && <Text allowFontScaling={false} style={styles.away}>{away}</Text>}
    </View>
  );
}

// Where a season that hasn't started would list its episodes.
export default function UpcomingDate({ airDate, lang }: Props) {
  const away = airDateParts(airDate, lang)?.away;
  return (
    <View style={styles.block}>
      <DateLine airDate={airDate} lang={lang} z={big} />
      {!!away && <Text style={styles.awayBig}>{away}</Text>}
    </View>
  );
}

const FADE = ["rgba(0,0,0,0.97)", "rgba(0,0,0,0.9)", "rgba(0,0,0,0.72)", "rgba(0,0,0,0.42)", "rgba(0,0,0,0.15)", "rgba(0,0,0,0)"];
const FADE_AT = [0, 0.28, 0.46, 0.63, 0.78, 0.92];

function sized(k: number) {
  return StyleSheet.create({
    day: { fontSize: fs(48 * k), lineHeight: fs(56 * k) },
    month: { fontSize: fs(17 * k), lineHeight: fs(26 * k) },
    weekday: { fontSize: fs(13 * k), lineHeight: fs(20 * k) },
  });
}
const small = sized(1);
const big = sized(1.5);

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: s(9) },
  rowAr: { flexDirection: "row-reverse" },
  side: { alignItems: "flex-start" },
  sideAr: { alignItems: "flex-end" },
  day: { color: "#fff", fontFamily: font.black, includeFontPadding: false },
  strong: { color: "#fff", fontFamily: font.extraBold, includeFontPadding: false },
  soft: { color: "#cfcfd3", fontFamily: font.semiBold, includeFontPadding: false },
  corner: { position: "absolute", right: s(13), top: s(18), height: fs(56), justifyContent: "center" },
  away: { position: "absolute", right: s(13), bottom: s(8), color: "#fff", fontSize: fs(13), lineHeight: fs(24), fontFamily: font.bold, includeFontPadding: false },
  block: { alignItems: "center", gap: s(4) },
  awayBig: { color: "#cfcfd3", fontSize: fs(16), lineHeight: fs(26), fontFamily: font.bold, includeFontPadding: false },
});
