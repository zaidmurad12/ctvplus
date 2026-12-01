import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { font, PAGE_TITLE_LEFT } from "../theme";
import { s, fs } from "../scale";

// Every page's name, drawn the same way on every page: on the logo's line, right after the logo, a
// thin vertical line and then the name. `offsetLeft` is how far from the screen's left edge the
// parent row already starts, so the block lands at the same place whatever the page's own layout.
// Anything passed as children (a count, a spinner) follows the name.
export default function PageTitle({ title, offsetLeft = 0, children }: { title: string; offsetLeft?: number; children?: React.ReactNode }) {
  return (
    <View style={[styles.row, { marginLeft: Math.max(0, PAGE_TITLE_LEFT - offsetLeft) }]}>
      <View style={styles.line} />
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: s(14) },
  line: { width: 1, height: s(22), backgroundColor: "#3f3f46" },
  title: { color: "#fff", fontSize: fs(19), fontFamily: font.semiBold, includeFontPadding: false },
});
