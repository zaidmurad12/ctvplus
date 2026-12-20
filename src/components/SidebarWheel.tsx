import React, { useEffect, useRef } from "react";
import { Animated, Dimensions, Easing, StyleSheet, Text, View } from "react-native";
import { type LucideIcon } from "lucide-react-native";
import { font } from "../theme";
import { s, fs } from "../scale";

// A short list popping out of a sidebar icon - Sections (Films / Series) and Settings (its parts) both
// use it. Opened with OK on the icon; Sidebar takes the keys. Nothing in here is focusable, and every
// view keeps its background for good (only opacity / position change).
// v295: one dark floating panel holding every option (there are at most four), with a white highlight
// that slides to the picked one and a small tip pointing back at the icon - it used to be a white card
// with fainter loose pills above and below it.

export interface WheelOption {
  key: string;
  label: string;
  Icon: LucideIcon;
}

interface Props {
  visible: boolean;
  options: WheelOption[];
  index: number;
  // The icon's vertical middle on screen - the panel is centred on it (kept on screen).
  anchorY: number;
}

const PANEL_W = s(250);
const ROW_H = s(46);
const PAD = s(6);
const EDGE = s(16);

export default function SidebarWheel({ visible, options, index, anchorY }: Props) {
  const appear = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(appear, { toValue: visible ? 1 : 0, duration: visible ? 170 : 120, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [visible, appear]);
  // The highlight glides to the picked row.
  const highlightY = useRef(new Animated.Value(index * ROW_H)).current;
  useEffect(() => {
    Animated.timing(highlightY, { toValue: index * ROW_H, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [index, highlightY]);

  if (!options[index]) return null;
  const panelH = options.length * ROW_H + PAD * 2;
  const screenH = Dimensions.get("window").height;
  const top = Math.max(EDGE, Math.min(screenH - EDGE - panelH, anchorY - panelH / 2));
  // The tip stays on the icon's line even when the panel had to shift to stay on screen.
  const tipTop = Math.max(s(14), Math.min(panelH - s(28), anchorY - top - s(7)));
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* The page behind dims while the list is open. */}
      <Animated.View style={[styles.dim, { opacity: appear.interpolate({ inputRange: [0, 1], outputRange: [0, 0.6] }) }]} />
      <Animated.View
        style={[
          styles.panel,
          { top, height: panelH },
          { opacity: appear, transform: [{ translateX: appear.interpolate({ inputRange: [0, 1], outputRange: [-s(12), 0] }) }] },
        ]}
      >
        <View style={[styles.tip, { top: tipTop }]} />
        <Animated.View style={[styles.highlight, { transform: [{ translateY: highlightY }] }]} />
        {options.map((o, j) => {
          const on = j === index;
          const Icon = o.Icon;
          return (
            <View key={o.key} style={styles.row}>
              <Icon size={s(18)} color={on ? "#000" : "#a1a1aa"} strokeWidth={2.2} />
              <Text style={[styles.label, on && styles.labelOn]} numberOfLines={1}>
                {o.label}
              </Text>
            </View>
          );
        })}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  dim: { position: "absolute", left: s(88), right: 0, top: 0, bottom: 0, backgroundColor: "#000" },
  panel: {
    position: "absolute",
    left: s(80),
    width: PANEL_W,
    padding: PAD,
    borderRadius: s(16),
    backgroundColor: "#16161a",
    borderWidth: 1,
    borderColor: "#2a2a30",
  },
  // The little tip pointing back at the icon, in the panel's own colour.
  tip: {
    position: "absolute",
    left: -s(7),
    width: s(14),
    height: s(14),
    borderRadius: s(2),
    backgroundColor: "#16161a",
    borderLeftWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#2a2a30",
    transform: [{ rotate: "45deg" }],
  },
  highlight: { position: "absolute", left: PAD, right: PAD, top: PAD, height: ROW_H, borderRadius: s(10), backgroundColor: "#fff" },
  row: { height: ROW_H, flexDirection: "row", alignItems: "center", gap: s(12), paddingHorizontal: s(14) },
  label: { flex: 1, color: "#d4d4d8", fontSize: fs(15), fontFamily: font.semiBold, includeFontPadding: false },
  labelOn: { color: "#000", fontFamily: font.extraBold },
});
