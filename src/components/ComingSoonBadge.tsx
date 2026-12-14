import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { font } from "../theme";
import { s, fs } from "../scale";
import { Lang, t } from "../i18n";

// "قريباً" on a title whose source entries are only the trailer so far (the sources name them
// "... - قريباً"; the server sends it as Movie.comingSoon). Same amber in both forms so it reads as
// one mark everywhere: `corner` sits flush in a poster's top corner, `pill` sits in a row of facts.
export default function ComingSoonBadge({ lang = "ar", variant = "pill" }: { lang?: Lang; variant?: "corner" | "pill" }) {
  return (
    <View style={variant === "corner" ? styles.corner : styles.pill} pointerEvents="none">
      <Text style={variant === "corner" ? styles.cornerText : styles.pillText}>{t("comingSoon", lang)}</Text>
    </View>
  );
}

const AMBER = "#f5a524";

const styles = StyleSheet.create({
  corner: {
    position: "absolute",
    top: 0,
    right: 0,
    paddingHorizontal: s(8),
    paddingVertical: s(3),
    borderBottomLeftRadius: s(9),
    borderTopRightRadius: s(6),
    backgroundColor: AMBER,
  },
  cornerText: { color: "#000", fontSize: fs(11), fontFamily: font.black },
  pill: { backgroundColor: AMBER, borderRadius: s(5), paddingHorizontal: s(8), paddingVertical: s(2) },
  pillText: { color: "#000", fontSize: fs(12), fontFamily: font.black },
});
