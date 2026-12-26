import React, { useEffect, useRef } from "react";
import { Animated, Dimensions, Easing, StyleSheet, Text, View } from "react-native";
import { Check, type LucideIcon } from "lucide-react-native";
import { colors, font } from "../theme";
import { s, fs } from "../scale";

// The list popping out of a sidebar icon: Sections (Films / Series, v278) and Settings (its parts,
// v283). v303: a panel showing every option at once, each with a line saying what is in it, and a
// white card that slides to the one the remote is on (it was a wheel showing one card and faint
// neighbours). Opened with OK on the icon; Sidebar takes the keys. Nothing in here is focusable, and
// every view keeps its background for good (only opacity / position change).

export interface WheelOption {
  key: string;
  label: string;
  hint: string;
  Icon: LucideIcon;
}

interface Props {
  visible: boolean;
  title: string;
  options: WheelOption[];
  index: number;
  // The option already open (ticked).
  current: number;
  // The icon's vertical middle on screen - the panel is centred on it where there is room.
  anchorY: number;
}

const WIDTH = s(356);
const PAD = s(10);
const HEAD_H = s(46);
const ROW_H = s(70);
const TIP = s(16);
const EDGE = s(28);

function SidebarWheel({ visible, title, options, index, current, anchorY }: Props) {
  const appear = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(appear, { toValue: visible ? 1 : 0, duration: visible ? 180 : 120, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [visible, appear]);
  // The white card: already in place when the panel opens, then slides from option to option.
  const cardY = useRef(new Animated.Value(0)).current;
  const wasVisible = useRef(false);
  useEffect(() => {
    if (!visible) {
      wasVisible.current = false;
      return;
    }
    if (wasVisible.current) {
      Animated.timing(cardY, { toValue: index * ROW_H, duration: 170, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    } else {
      cardY.setValue(index * ROW_H);
      wasVisible.current = true;
    }
  }, [visible, index, cardY]);

  if (!options.length) return null;
  const height = HEAD_H + options.length * ROW_H + PAD;
  const top = Math.max(EDGE, Math.min(anchorY - height / 2, Dimensions.get("window").height - height - EDGE));
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* The page behind dims while the list is open. */}
      <Animated.View style={[styles.dim, { opacity: appear.interpolate({ inputRange: [0, 1], outputRange: [0, 0.72] }) }]} />
      <Animated.View
        style={[
          styles.panel,
          { top, height, opacity: appear, transform: [{ translateX: appear.interpolate({ inputRange: [0, 1], outputRange: [-s(16), 0] }) }] },
        ]}
      >
        <View style={[styles.tip, { top: anchorY - top - TIP / 2 }]} />
        <View style={styles.body}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <View>
            <Animated.View style={[styles.card, { transform: [{ translateY: cardY }] }]} />
            {options.map((o, i) => {
              const on = i === index;
              const { Icon } = o;
              return (
                <View key={o.key} style={styles.row}>
                  <View style={[styles.chip, on && styles.chipOn]}>
                    <Icon size={s(20)} color="#fff" strokeWidth={2.1} />
                  </View>
                  <View style={styles.texts}>
                    <Text style={[styles.label, on && styles.labelOn]} numberOfLines={1}>
                      {o.label}
                    </Text>
                    <Text style={[styles.hint, on && styles.hintOn]} numberOfLines={1}>
                      {o.hint}
                    </Text>
                  </View>
                  {i === current && <Check size={s(18)} color={on ? "#000" : "#fff"} strokeWidth={2.6} />}
                </View>
              );
            })}
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

export default React.memo(SidebarWheel);

const styles = StyleSheet.create({
  dim: { position: "absolute", left: s(88), right: 0, top: 0, bottom: 0, backgroundColor: "#000" },
  panel: { position: "absolute", left: s(90), width: WIDTH },
  // The little tip pointing back at the icon, half hidden under the panel's edge.
  tip: { position: "absolute", left: -TIP / 2 + 1, width: TIP, height: TIP, backgroundColor: "#1b1b1b", borderRadius: s(3), transform: [{ rotate: "45deg" }] },
  body: { flex: 1, borderRadius: s(22), backgroundColor: "#1b1b1b", paddingHorizontal: PAD },
  title: { textAlign: "left", height: HEAD_H, lineHeight: HEAD_H, paddingHorizontal: s(12), color: colors.textMuted, fontSize: fs(14), fontFamily: font.semiBold, includeFontPadding: false },
  card: { position: "absolute", left: 0, right: 0, top: 0, height: ROW_H, borderRadius: s(15), backgroundColor: "#fff" },
  row: { height: ROW_H, flexDirection: "row", alignItems: "center", gap: s(14), paddingHorizontal: s(12) },
  chip: { width: s(44), height: s(44), borderRadius: s(12), backgroundColor: "#2e2e2e", alignItems: "center", justifyContent: "center" },
  chipOn: { backgroundColor: "#000" },
  texts: { flex: 1 },
  label: { color: "#fff", textAlign: "left", fontSize: fs(17), lineHeight: fs(27), fontFamily: font.bold, includeFontPadding: false },
  labelOn: { color: "#000" },
  hint: { color: colors.textMuted, textAlign: "left", fontSize: fs(12), lineHeight: fs(20), fontFamily: font.regular, includeFontPadding: false },
  hintOn: { color: "rgba(0,0,0,0.62)" },
});
