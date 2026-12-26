import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Scissors } from "lucide-react-native";
import type { Movie } from "../api";
import { ageLimitText, type Lang } from "../i18n";
import { colors, font } from "../theme";
import { s, fs } from "../scale";

// A title's IMDb rating, age limit, best quality, family-filter scissors and place in its franchise
// (v308, the owner's pick of five designs): plain text and icons with thin lines between, no boxes -
// only the small yellow IMDb mark keeps its colour. The same everywhere a title is described; lists use
// ImdbRating alone. `reverse`: read from the right.

export function ImdbRating({ rating, size = 16 }: { rating: number; size?: number }) {
  return (
    <View style={[styles.imdb, { gap: s(size * 0.45) }]}>
      <View style={[styles.logo, { height: s(size * 1.25), borderRadius: s(size * 0.3), paddingHorizontal: s(size * 0.4) }]}>
        <Text allowFontScaling={false} style={[styles.logoText, { fontSize: fs(size * 0.76), lineHeight: s(size * 1.25) }]}>IMDb</Text>
      </View>
      <Text allowFontScaling={false} style={[styles.text, { fontSize: fs(size * 1.08), lineHeight: fs(size * 1.7) }]}>{rating.toFixed(1)}</Text>
    </View>
  );
}

export const hasMarks = (movie: Movie) => !!(movie.rating || movie.ageRating || movie.quality || movie.hasFamilyFilter || movie.partNumber);

export default function TitleMarks({ movie, lang, size = 16, reverse }: { movie: Movie; lang: Lang; size?: number; reverse?: boolean }) {
  const text = (value: string) => (
    <Text allowFontScaling={false} style={[styles.text, { fontSize: fs(size), lineHeight: fs(size * 1.7) }]}>{value}</Text>
  );
  const marks: React.ReactNode[] = [];
  if (movie.rating) marks.push(<ImdbRating rating={movie.rating} size={size} />);
  if (movie.ageRating) marks.push(text(ageLimitText(movie.ageRating, lang)));
  if (movie.quality) marks.push(text(movie.quality));
  // The source marks scenes it skips for family viewing.
  if (movie.hasFamilyFilter) marks.push(<Scissors size={s(size * 1.15)} color="#fff" strokeWidth={2.4} />);
  if (movie.partNumber) marks.push(text(lang === "ar" ? `الجزء ${movie.partNumber}` : `Part ${movie.partNumber}`));
  if (!marks.length) return null;
  return (
    <View style={[styles.row, reverse && styles.reverse, { gap: s(size * 0.65) }]}>
      {marks.map((mark, i) => (
        <React.Fragment key={i}>
          {i > 0 && <View style={[styles.line, { height: s(size) }]} />}
          {mark}
        </React.Fragment>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  reverse: { flexDirection: "row-reverse" },
  line: { width: s(1.5), backgroundColor: "rgba(255,255,255,0.38)" },
  imdb: { flexDirection: "row", alignItems: "center" },
  logo: { justifyContent: "center", backgroundColor: colors.imdbYellow },
  logoText: { color: "#000", fontFamily: font.black, letterSpacing: -0.3, includeFontPadding: false },
  text: { color: "#fff", fontFamily: font.extraBold, includeFontPadding: false },
});
