import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { ChevronDown, ChevronUp, Clapperboard, TvMinimal } from "lucide-react-native";
import { font } from "../theme";
import { s, fs } from "../scale";
import type { Lang } from "../i18n";
import type { SectionKind } from "../genres";

// v278: "Films / Series" popping out of the sidebar's Sections icon - the same look as the player's
// settings wheel (PlayerMenu): the current choice is a white card (with a small tip pointing at the
// icon), the other one a smaller, fainter pill above or below it. Shown while the icon has focus;
// `active` (OK on the icon) is when UP/DOWN switch it (Sidebar captures the keys). Nothing in here is
// focusable, and every view keeps its background for good (only opacity/contents change).

interface Props {
  visible: boolean;
  active: boolean;
  kind: SectionKind;
  lang: Lang;
}

const CARD_H = s(58);

export default function SectionsWheel({ visible, active, kind, lang }: Props) {
  const appear = useRef(new Animated.Value(0)).current;
  const dim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(appear, { toValue: visible ? 1 : 0, duration: visible ? 170 : 120, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [visible, appear]);
  useEffect(() => {
    Animated.timing(dim, { toValue: active ? 1 : 0, duration: 160, useNativeDriver: true }).start();
  }, [active, dim]);

  // Switching between the two slides the card in from the side it came from.
  const slide = useRef(new Animated.Value(0)).current;
  const lastKind = useRef(kind);
  useEffect(() => {
    if (lastKind.current === kind) return;
    slide.setValue(kind === "series" ? s(14) : -s(14));
    lastKind.current = kind;
    Animated.timing(slide, { toValue: 0, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [kind, slide]);

  const ar = lang === "ar";
  const series = kind === "series";
  const label = (k: SectionKind) => (k === "movie" ? (ar ? "أفلام" : "Films") : ar ? "مسلسلات" : "Series");
  const IconOf = (k: SectionKind) => (k === "movie" ? Clapperboard : TvMinimal);
  const Current = IconOf(kind);
  const other: SectionKind = series ? "movie" : "series";
  const Other = IconOf(other);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* The page behind dims while the wheel is being turned. */}
      <Animated.View style={[styles.dim, { opacity: dim.interpolate({ inputRange: [0, 1], outputRange: [0, 0.6] }) }]} />
      <Animated.View
        style={[
          styles.wrap,
          { opacity: appear, transform: [{ translateX: appear.interpolate({ inputRange: [0, 1], outputRange: [-s(12), 0] }) }] },
        ]}
      >
        <View style={styles.anchor}>
          <View style={[styles.side, series ? styles.sideAbove : styles.sideBelow]}>
            <Other size={s(15)} color="#fff" strokeWidth={2.2} />
            <Text style={styles.sideText}>{label(other)}</Text>
          </View>
          <Animated.View style={[styles.card, { transform: [{ translateY: slide }] }]}>
            <View style={styles.tip} />
            <Current size={s(22)} color="#000" strokeWidth={2.2} />
            <Text style={styles.cardText}>{label(kind)}</Text>
            <View style={styles.arrows}>
              <ChevronUp size={s(14)} color="#000" strokeWidth={3} style={!series ? styles.off : undefined} />
              <ChevronDown size={s(14)} color="#000" strokeWidth={3} style={series ? styles.off : undefined} />
            </View>
          </Animated.View>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  dim: { position: "absolute", left: s(88), right: 0, top: 0, bottom: 0, backgroundColor: "#000" },
  // Level with the Sections icon - the middle of the sidebar's five, so the middle of the screen.
  wrap: { position: "absolute", left: s(78), top: 0, bottom: 0, justifyContent: "center" },
  anchor: { width: s(230), height: CARD_H },
  card: {
    width: s(230),
    height: CARD_H,
    borderRadius: s(16),
    backgroundColor: "#fff",
    flexDirection: "row",
    alignItems: "center",
    gap: s(11),
    paddingHorizontal: s(16),
  },
  // The little tip pointing back at the icon.
  tip: { position: "absolute", left: -s(6), top: CARD_H / 2 - s(7), width: s(14), height: s(14), backgroundColor: "#fff", borderRadius: s(2), transform: [{ rotate: "45deg" }] },
  cardText: { flex: 1, color: "#000", fontSize: fs(18), fontFamily: font.extraBold, includeFontPadding: false },
  arrows: { alignItems: "center", marginVertical: -s(2) },
  off: { opacity: 0.25 },
  side: {
    position: "absolute",
    left: s(10),
    width: s(196),
    height: s(42),
    borderRadius: s(12),
    backgroundColor: "rgba(20,20,22,0.85)",
    opacity: 0.8,
    flexDirection: "row",
    alignItems: "center",
    gap: s(9),
    paddingHorizontal: s(14),
  },
  sideBelow: { top: CARD_H + s(8) },
  sideAbove: { bottom: CARD_H + s(8) },
  sideText: { color: "#fff", fontSize: fs(14), fontFamily: font.semiBold, includeFontPadding: false },
});
