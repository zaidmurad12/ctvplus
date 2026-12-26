import React, { useEffect, useRef } from "react";
import { Animated, Dimensions, Easing, StyleSheet, Text, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { Check, type LucideIcon } from "lucide-react-native";
import { font } from "../theme";
import { blackFade } from "../fades";
import { s, fs } from "../scale";

// The list popping out of a sidebar icon: Sections (Films / Series, v278) and Settings (its parts,
// v283). v305: no box - the sidebar itself seems to widen: a tall black shade melts into the page, the
// name on top and every option under it in plain large text, and a white bar slides to the one the
// remote is on (v303's boxed panel with a chip and a hint line per option looked crowded). Opened with
// OK on the icon; Sidebar takes the keys. Nothing in here is focusable, and every view keeps its
// background for good (only opacity / position change).

export interface WheelOption {
  key: string;
  label: string;
  Icon: LucideIcon;
}

interface Props {
  visible: boolean;
  title: string;
  options: WheelOption[];
  index: number;
  // The option already open (ticked).
  current: number;
  // The icon's vertical middle on screen - the options are centred on it where there is room.
  anchorY: number;
}

const LEFT = s(88); // the sidebar's own column
const WIDTH = s(300);
const HEAD_H = s(62);
const ROW_H = s(56);
const EDGE = s(32);
// Only behind the options; the rest of the page keeps its own light (v306: it used to dim all of it).
const SHADE = blackFade(0.92, 0, 0.13, 0.42);

function SidebarWheel({ visible, title, options, index, current, anchorY }: Props) {
  const appear = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(appear, { toValue: visible ? 1 : 0, duration: visible ? 220 : 140, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [visible, appear]);
  // The white bar: already in place when the list opens, then slides from option to option.
  const barY = useRef(new Animated.Value(0)).current;
  const wasVisible = useRef(false);
  useEffect(() => {
    if (!visible) {
      wasVisible.current = false;
      return;
    }
    if (wasVisible.current) {
      Animated.timing(barY, { toValue: index * ROW_H, duration: 170, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    } else {
      barY.setValue(index * ROW_H);
      wasVisible.current = true;
    }
  }, [visible, index, barY]);

  if (!options.length) return null;
  const listH = options.length * ROW_H;
  const height = HEAD_H + listH;
  const top = Math.max(EDGE, Math.min(anchorY - listH / 2 - HEAD_H, Dimensions.get("window").height - height - EDGE));
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View style={[styles.shade, { opacity: appear }]}>
        <LinearGradient colors={SHADE.colors} locations={SHADE.locations} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View
        style={[styles.list, { top, height, opacity: appear, transform: [{ translateX: appear.interpolate({ inputRange: [0, 1], outputRange: [-s(20), 0] }) }] }]}
      >
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <View>
          <Animated.View style={[styles.bar, { transform: [{ translateY: barY }] }]} />
          {options.map((o, i) => {
            const on = i === index;
            const { Icon } = o;
            const tint = on ? "#000" : "#fff";
            return (
              <View key={o.key} style={styles.row}>
                <Icon size={s(21)} color={tint} strokeWidth={2.1} />
                <Text style={[styles.label, { color: tint }, on && styles.labelOn]} numberOfLines={1}>
                  {o.label}
                </Text>
                {i === current && <Check size={s(17)} color={tint} strokeWidth={2.8} />}
              </View>
            );
          })}
        </View>
      </Animated.View>
    </View>
  );
}

export default React.memo(SidebarWheel);

const styles = StyleSheet.create({
  shade: { position: "absolute", left: LEFT, right: 0, top: 0, bottom: 0 },
  list: { position: "absolute", left: LEFT + s(8), width: WIDTH },
  title: { textAlign: "left", height: HEAD_H, lineHeight: s(46), paddingHorizontal: s(18), color: "#fff", fontSize: fs(26), fontFamily: font.extraBold, includeFontPadding: false },
  bar: { position: "absolute", left: 0, right: 0, top: s(2), height: ROW_H - s(4), borderRadius: s(14), backgroundColor: "#fff" },
  row: { height: ROW_H, flexDirection: "row", alignItems: "center", gap: s(15), paddingHorizontal: s(18) },
  label: { flex: 1, textAlign: "left", fontSize: fs(17), lineHeight: fs(28), fontFamily: font.semiBold, includeFontPadding: false },
  labelOn: { fontFamily: font.bold },
});
