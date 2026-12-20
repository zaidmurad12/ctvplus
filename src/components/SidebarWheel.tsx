import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { ChevronDown, ChevronUp, type LucideIcon } from "lucide-react-native";
import { font } from "../theme";
import { s, fs } from "../scale";

// A short list popping out of a sidebar icon - the same look as the player's settings wheel
// (PlayerMenu): the option it is on is a white card (with a small tip pointing back at the icon),
// the others fainter pills above and below it. Sections (Films / Series, v278) and Settings (its
// parts, v283) both use it. Opened with OK on the icon; Sidebar takes the keys. Nothing in here is
// focusable, and every view keeps its background for good (only opacity / position change).

export interface WheelOption {
  key: string;
  label: string;
  Icon: LucideIcon;
}

interface Props {
  visible: boolean;
  options: WheelOption[];
  index: number;
  // The icon's vertical middle on screen - the white card is centred on it.
  anchorY: number;
}

const CARD_H = s(58);
const CARD_W = s(250);
const PILL_H = s(42);
const PILL_GAP = s(8);

export default function SidebarWheel({ visible, options, index, anchorY }: Props) {
  const appear = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(appear, { toValue: visible ? 1 : 0, duration: visible ? 170 : 120, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [visible, appear]);
  // Moving to the next option slides the card in from the side it came from.
  const slide = useRef(new Animated.Value(0)).current;
  const lastIndex = useRef(index);
  useEffect(() => {
    if (lastIndex.current === index) return;
    slide.setValue(index > lastIndex.current ? s(14) : -s(14));
    lastIndex.current = index;
    Animated.timing(slide, { toValue: 0, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [index, slide]);

  const current = options[index];
  if (!current) return null;
  const Current = current.Icon;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* The page behind dims while the list is open. */}
      <Animated.View style={[styles.dim, { opacity: appear.interpolate({ inputRange: [0, 1], outputRange: [0, 0.6] }) }]} />
      <Animated.View
        style={[
          styles.anchor,
          { top: anchorY - CARD_H / 2 },
          { opacity: appear, transform: [{ translateX: appear.interpolate({ inputRange: [0, 1], outputRange: [-s(12), 0] }) }] },
        ]}
      >
        {options.map((o, j) => {
          const d = j - index;
          if (d === 0 || Math.abs(d) > 2) return null;
          const far = Math.abs(d) === 2;
          const Icon = o.Icon;
          const offset = CARD_H / 2 + PILL_GAP + (Math.abs(d) - 1) * (PILL_H + PILL_GAP);
          return (
            <View
              key={o.key}
              style={[
                styles.side,
                far && styles.sideFar,
                d < 0 ? { bottom: offset + (far ? PILL_H * 0.1 : 0) + CARD_H / 2 } : { top: offset + CARD_H / 2 },
              ]}
            >
              <Icon size={s(15)} color="#fff" strokeWidth={2.2} />
              <Text style={styles.sideText} numberOfLines={1}>
                {o.label}
              </Text>
            </View>
          );
        })}
        <Animated.View style={[styles.card, { transform: [{ translateY: slide }] }]}>
          <View style={styles.tip} />
          <Current size={s(22)} color="#000" strokeWidth={2.2} />
          <Text style={styles.cardText} numberOfLines={1}>
            {current.label}
          </Text>
          <View style={styles.arrows}>
            <ChevronUp size={s(14)} color="#000" strokeWidth={3} style={index === 0 ? styles.off : undefined} />
            <ChevronDown size={s(14)} color="#000" strokeWidth={3} style={index === options.length - 1 ? styles.off : undefined} />
          </View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  dim: { position: "absolute", left: s(88), right: 0, top: 0, bottom: 0, backgroundColor: "#000" },
  anchor: { position: "absolute", left: s(78), width: CARD_W, height: CARD_H },
  card: {
    width: CARD_W,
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
  cardText: { flex: 1, color: "#000", fontSize: fs(17), fontFamily: font.extraBold, includeFontPadding: false },
  arrows: { alignItems: "center", marginVertical: -s(2) },
  off: { opacity: 0.25 },
  side: {
    position: "absolute",
    left: s(10),
    width: CARD_W - s(34),
    height: PILL_H,
    borderRadius: s(12),
    backgroundColor: "rgba(20,20,22,0.85)",
    opacity: 0.85,
    flexDirection: "row",
    alignItems: "center",
    gap: s(9),
    paddingHorizontal: s(14),
  },
  sideFar: { left: s(22), width: CARD_W - s(58), height: PILL_H * 0.82, opacity: 0.5 },
  sideText: { flex: 1, color: "#fff", fontSize: fs(14), fontFamily: font.semiBold, includeFontPadding: false },
});
