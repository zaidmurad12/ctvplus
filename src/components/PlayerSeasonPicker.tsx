import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { Check, ChevronUp, Layers } from "lucide-react-native";
import type { Season } from "../api";
import { seasonLabel } from "./SeasonButtonFace";
import type { Lang } from "../i18n";
import { button, colors, font, radius } from "../theme";
import { s, fs } from "../scale";

// The season button in the player's episode row. Closed: "[layers] Season 2 · 10 episodes ⌃" - a
// glass pill that turns white when the D-pad reaches it. OK opens (v261) a list of every season
// rising above the button; up/down move through it, OK switches, Back cancels. Driven entirely by
// VideoPlayer's JS state (nothing here is focusable).
const MAX_VISIBLE = 7;

export default function PlayerSeasonPicker({
  season,
  seasons,
  pickIndex,
  lang,
  focused,
  open,
}: {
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
  const count = season.episodes.length;
  const lit = focused && !open;

  const appear = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!open) {
      appear.setValue(0);
      return;
    }
    Animated.timing(appear, { toValue: 1, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [open, appear]);

  // A window of the list around the highlighted season when there are many.
  const start = Math.max(0, Math.min(index - Math.floor(MAX_VISIBLE / 2), seasons.length - MAX_VISIBLE));
  const visible = seasons.slice(start, start + MAX_VISIBLE);

  return (
    <View style={styles.wrap}>
      {open && !single && (
        <Animated.View
          style={[
            styles.list,
            { opacity: appear, transform: [{ translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [s(10), 0] }) }] },
          ]}
        >
          {start > 0 && <Text style={styles.more}>⋯</Text>}
          {visible.map((sn, i) => {
            const hi = start + i === index;
            const playing = sn.number === season.number;
            return (
              <View key={sn.id ?? sn.number} style={[styles.item, hi && styles.itemLit, ar && styles.rowRtl]}>
                <Text style={[styles.itemText, hi && styles.itemTextLit]}>{seasonLabel(sn, lang)}</Text>
                <View style={[styles.itemEnd, ar && styles.rowRtl]}>
                  <Text style={[styles.itemCount, hi && styles.itemCountLit]}>
                    {ar ? `${sn.episodes.length} حلقة` : `${sn.episodes.length} ep`}
                  </Text>
                  <View style={styles.checkSlot}>{playing && <Check size={s(15)} color={hi ? "#000" : "#fff"} strokeWidth={3} />}</View>
                </View>
              </View>
            );
          })}
          {start + MAX_VISIBLE < seasons.length && <Text style={styles.more}>⋯</Text>}
        </Animated.View>
      )}
      <View style={[styles.button, lit && styles.buttonLit, open && styles.buttonOpen, ar && styles.rowRtl]}>
        <Layers size={s(17)} color={lit ? "#000" : "#fff"} strokeWidth={2.2} />
        <Text style={[styles.label, lit && styles.labelLit]}>{seasonLabel(season, lang)}</Text>
        {count > 0 && (
          <Text style={[styles.count, lit && styles.countLit]}>{ar ? `${count} حلقة` : `${count} episodes`}</Text>
        )}
        {!single && (
          <ChevronUp size={s(16)} color={lit ? "#000" : colors.textSecondary} strokeWidth={2.4} style={!open ? styles.chevronClosed : undefined} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: "flex-start" },
  rowRtl: { flexDirection: "row-reverse" },
  // Rises above the button, outside its layout - opening never moves the cards.
  list: {
    position: "absolute",
    left: 0,
    bottom: s(54),
    minWidth: s(260),
    padding: s(6),
    borderRadius: s(16),
    backgroundColor: "rgba(22,22,24,0.97)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.09)",
  },
  item: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: s(18), height: s(42), paddingHorizontal: s(14), borderRadius: s(10) },
  itemLit: { backgroundColor: "#fff" },
  itemText: { color: "#fff", fontSize: fs(14.5), fontFamily: font.semiBold, includeFontPadding: false },
  itemTextLit: { color: "#000" },
  itemEnd: { flexDirection: "row", alignItems: "center", gap: s(8) },
  itemCount: { color: colors.textMuted, fontSize: fs(12.5), fontFamily: font.regular, includeFontPadding: false },
  itemCountLit: { color: "rgba(0,0,0,0.55)" },
  checkSlot: { width: s(16), alignItems: "center" },
  more: { color: colors.textMuted, textAlign: "center", fontSize: fs(14), lineHeight: fs(16) },
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: s(10),
    height: s(44),
    paddingHorizontal: s(18),
    borderRadius: radius.button,
    backgroundColor: button.rest,
  },
  buttonLit: { backgroundColor: button.focused },
  buttonOpen: { backgroundColor: "rgba(255,255,255,0.28)" },
  label: { color: "#fff", fontSize: fs(15), fontFamily: font.semiBold, includeFontPadding: false },
  labelLit: { color: "#000" },
  count: { color: colors.textSecondary, fontSize: fs(13), fontFamily: font.regular, includeFontPadding: false },
  countLit: { color: "rgba(0,0,0,0.55)" },
  chevronClosed: { transform: [{ rotate: "0deg" }] },
});
