import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { ChevronDown, ChevronUp } from "lucide-react-native";
import type { Season } from "../api";
import { seasonLabel } from "../seasonLabel";
import type { Lang } from "../i18n";
import { button, colors, font, radius } from "../theme";
import { s, fs } from "../scale";

// The season button in the player's episode row (v263): no icon and no list - the season changes
// inside the button itself. Closed: "Season 2 · 10 episodes" with small up/down arrows inside it;
// it turns white when the D-pad reaches it. OK makes it active (outlined): up/down flip the season
// shown in the button (with a 2 / 5 counter), OK switches to it, Back cancels. Driven entirely by
// VideoPlayer's JS state (nothing here is focusable).
export default function PlayerSeasonPicker({
  season,
  seasons,
  pickIndex,
  lang,
  focused,
  open,
  height,
}: {
  // The details page's buttons are a little taller than the player's.
  height?: number;
  season: Season;
  seasons: Season[];
  pickIndex: number;
  lang: Lang;
  focused: boolean;
  open: boolean;
}) {
  const ar = lang === "ar";
  const single = seasons.length < 2;
  const index = Math.max(0, Math.min(pickIndex, seasons.length - 1));
  const shown = open && !single ? seasons[index] ?? season : season;
  const count = shown.episodes.length;
  const lit = focused && !open;
  const canUp = open ? index > 0 : true;
  const canDown = open ? index < seasons.length - 1 : true;
  const tint = lit ? "#000" : "#fff";

  // The label slides a little in the direction of the change while choosing.
  const slide = useRef(new Animated.Value(0)).current;
  const prevIndex = useRef(index);
  useEffect(() => {
    if (prevIndex.current === index) return;
    const dir = index > prevIndex.current ? 1 : -1;
    prevIndex.current = index;
    slide.setValue(dir * s(8));
    Animated.timing(slide, { toValue: 0, duration: 160, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [index, slide]);

  return (
    <View style={[styles.button, height != null && { height }, lit && styles.buttonLit, open && styles.buttonOpen, ar && styles.rowRtl]}>
      {!single && (
        <View style={styles.arrows}>
          <ChevronUp size={s(13)} color={tint} strokeWidth={2.8} style={!canUp ? styles.off : undefined} />
          <ChevronDown size={s(13)} color={tint} strokeWidth={2.8} style={!canDown ? styles.off : undefined} />
        </View>
      )}
      <Animated.View style={[styles.labelRow, ar && styles.rowRtl, { transform: [{ translateY: slide }] }]}>
        <Text style={[styles.label, lit && styles.labelLit]}>{seasonLabel(shown, lang)}</Text>
        {count > 0 && <Text style={[styles.count, lit && styles.countLit]}>{ar ? `${count} حلقة` : `${count} episodes`}</Text>}
      </Animated.View>
      {open && !single && <Text style={styles.counter}>{`${index + 1} / ${seasons.length}`}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  rowRtl: { flexDirection: "row-reverse" },
  button: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: s(12),
    height: s(44),
    paddingHorizontal: s(14),
    borderRadius: radius.button,
    backgroundColor: button.rest,
    borderWidth: 2,
    borderColor: "transparent",
  },
  buttonLit: { backgroundColor: button.focused, borderColor: button.focused },
  // Choosing: outlined, so it reads as "active" and differs from merely focused.
  buttonOpen: { backgroundColor: "rgba(0,0,0,0.6)", borderColor: "#fff" },
  arrows: { alignItems: "center", justifyContent: "center", marginVertical: -s(2) },
  off: { opacity: 0.25 },
  labelRow: { flexDirection: "row", alignItems: "center", gap: s(10) },
  label: { color: "#fff", fontSize: fs(15), fontFamily: font.semiBold, includeFontPadding: false },
  labelLit: { color: "#000" },
  count: { color: colors.textSecondary, fontSize: fs(13), fontFamily: font.regular, includeFontPadding: false },
  countLit: { color: "rgba(0,0,0,0.55)" },
  counter: { color: colors.textMuted, fontSize: fs(12), fontFamily: font.semiBold, includeFontPadding: false },
});
