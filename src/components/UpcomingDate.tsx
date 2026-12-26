import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { CalendarDays } from "lucide-react-native";
import { font } from "../theme";
import { fs, s } from "../scale";
import { airDateParts, type Lang } from "../i18n";

// "Coming on <date>" (v307): a calendar mark, the day in large text and how far off it is - centred on
// an episode's darkened picture, or larger where a season that hasn't started would list its episodes.
// Without a known date: just "Coming soon".
export default function UpcomingDate({ airDate, lang, large = false }: { airDate?: string | null; lang: Lang; large?: boolean }) {
  const parts = airDateParts(airDate, lang);
  const ar = lang === "ar";
  return (
    <View style={styles.root}>
      <View style={styles.top}>
        <CalendarDays size={large ? s(19) : s(14)} color="rgba(255,255,255,0.75)" strokeWidth={2.2} />
        <Text style={[styles.label, large && styles.labelLarge]}>{parts ? (ar ? "موعد العرض" : "Airs on") : ar ? "قريبًا" : "Coming soon"}</Text>
      </View>
      {parts && (
        <>
          <Text style={[styles.date, large && styles.dateLarge]} numberOfLines={1}>{parts.date}</Text>
          <View style={[styles.pill, large && styles.pillLarge]}>
            <Text style={[styles.away, large && styles.awayLarge]}>{parts.away}</Text>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: "center" },
  top: { flexDirection: "row", alignItems: "center", gap: s(6) },
  label: { color: "rgba(255,255,255,0.8)", fontSize: fs(12.5), lineHeight: fs(20), fontFamily: font.semiBold, includeFontPadding: false },
  labelLarge: { fontSize: fs(16), lineHeight: fs(26) },
  date: { color: "#fff", fontSize: fs(21), lineHeight: fs(33), fontFamily: font.extraBold, includeFontPadding: false },
  dateLarge: { fontSize: fs(34), lineHeight: fs(54) },
  pill: { marginTop: s(2), height: s(22), justifyContent: "center", paddingHorizontal: s(10), borderRadius: s(11), backgroundColor: "rgba(255,255,255,0.2)" },
  pillLarge: { height: s(30), paddingHorizontal: s(15), borderRadius: s(15) },
  away: { color: "#fff", fontSize: fs(11.5), lineHeight: fs(18), fontFamily: font.bold, includeFontPadding: false },
  awayLarge: { fontSize: fs(14.5), lineHeight: fs(23) },
});
