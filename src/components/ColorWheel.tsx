import React, { useEffect, useMemo, useRef, useState } from "react";
import { NativeEventEmitter, NativeModules, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import Focusable from "./Focusable";
import FocusRing from "./FocusRing";
import { colors, font } from "../theme";
import { s, fs } from "../scale";
import type { Lang } from "../i18n";

// A colour wheel for the subtitle colour, driven by the remote: OK starts editing, left/right go round
// the hues, up/down move between the rings (white at the centre -> full colour at the edge), OK again
// keeps the colour. While editing, all four directions are captured (KeyEventBridge.dpadNavActive,
// the same mechanism the player's controls use), so focus never leaves the wheel mid-choice.
const HUES = 24;
const RINGS = 4; // ring 0 = the white centre, 1..3 = increasing saturation
const SIZE = s(150);

function hsvToHex(h: number, sat: number, v = 1): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * sat * Math.max(0, Math.min(k, 4 - k, 1));
  };
  const to = (x: number) => Math.round(x * 255).toString(16).padStart(2, "0");
  return `#${to(f(5))}${to(f(3))}${to(f(1))}`;
}
function hexToHsv(hex: string): { h: number; s: number } {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return { h: 0, s: 0 };
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max ? d / max : 0 };
}
const ringSat = (ring: number) => ring / (RINGS - 1);
export function wheelColor(hue: number, ring: number): string {
  return ring === 0 ? "#ffffff" : hsvToHex((hue * 360) / HUES, ringSat(ring));
}

function sector(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): string {
  const p = (r: number, a: number) => `${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)}`;
  return `M ${p(r0, a0)} L ${p(r1, a0)} A ${r1} ${r1} 0 0 1 ${p(r1, a1)} L ${p(r0, a1)} A ${r0} ${r0} 0 0 0 ${p(r0, a0)} Z`;
}

export default function ColorWheel({
  value,
  onChange,
  lang,
  nextFocusUp,
  nextFocusDown,
  nextFocusLeft,
  setRef,
}: {
  value: string;
  onChange: (hex: string) => void;
  lang: Lang;
  nextFocusUp?: number;
  nextFocusDown?: number;
  nextFocusLeft?: number;
  setRef?: (node: View | null) => void;
}) {
  const initial = useMemo(() => {
    const { h, s: sat } = hexToHsv(value);
    return { hue: Math.round((h / 360) * HUES) % HUES, ring: sat < 0.15 ? 0 : Math.max(1, Math.round(sat * (RINGS - 1))) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [hue, setHue] = useState(initial.hue);
  const [ring, setRing] = useState(initial.ring);
  const [editing, setEditing] = useState(false);
  const [focused, setFocused] = useState(false);
  const stateRef = useRef({ hue, ring });
  stateRef.current = { hue, ring };
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!focused) setEditing(false);
  }, [focused]);
  useEffect(() => {
    if (!editing) return;
    const { KeyEventBridge } = NativeModules;
    KeyEventBridge?.setDpadNavActive(true);
    const emitter = new NativeEventEmitter(KeyEventBridge);
    const sub = emitter.addListener("onNavKey", (event: any) => {
      const { direction, action } = event as { direction: "up" | "down" | "left" | "right"; action: "down" | "up" };
      if (action !== "down") return;
      let { hue: h, ring: r } = stateRef.current;
      if (direction === "left") h = (h + HUES - 1) % HUES;
      else if (direction === "right") h = (h + 1) % HUES;
      else if (direction === "up") r = Math.min(RINGS - 1, r + 1);
      else r = Math.max(0, r - 1);
      setHue(h);
      setRing(r);
      onChangeRef.current(wheelColor(h, r)); // live - the preview above follows as you move
    });
    return () => {
      sub.remove();
      KeyEventBridge?.setDpadNavActive(false);
    };
  }, [editing]);

  const c = SIZE / 2;
  const ringW = (c - s(4)) / RINGS;
  const paths = useMemo(() => {
    const out: { d: string; fill: string }[] = [];
    for (let r = 1; r < RINGS; r++) {
      for (let i = 0; i < HUES; i++) {
        const a0 = ((i - 0.5) / HUES) * Math.PI * 2 - Math.PI / 2;
        const a1 = ((i + 0.5) / HUES) * Math.PI * 2 - Math.PI / 2;
        out.push({ d: sector(c, c, r * ringW, (r + 1) * ringW, a0, a1), fill: wheelColor(i, r) });
      }
    }
    return out;
  }, [c, ringW]);
  const markerAngle = (hue / HUES) * Math.PI * 2 - Math.PI / 2;
  const markerR = ring === 0 ? 0 : (ring + 0.5) * ringW;
  const mx = c + markerR * Math.cos(markerAngle);
  const my = c + markerR * Math.sin(markerAngle);
  const current = wheelColor(hue, ring);
  const ar = lang === "ar";

  return (
    <Focusable
      ref={setRef}
      onPress={() => setEditing((e) => !e)}
      onFocusChange={setFocused}
      nextFocusUp={nextFocusUp}
      nextFocusDown={nextFocusDown}
      nextFocusLeft={nextFocusLeft}
      scaleTo={1}
      focusRadius={SIZE / 2}
    >
      {(isFocused: boolean) => (
        <View style={styles.row}>
          <View style={styles.wheelBox}>
            <FocusRing visible={isFocused} radius={SIZE / 2} round />
            <Svg width={SIZE} height={SIZE}>
              {paths.map((p, i) => (
                <Path key={i} d={p.d} fill={p.fill} />
              ))}
              <Circle cx={c} cy={c} r={ringW} fill="#ffffff" />
              <Circle cx={mx} cy={my} r={s(9)} fill={current} stroke={editing ? "#000" : "#111"} strokeWidth={3} />
              <Circle cx={mx} cy={my} r={s(12)} fill="none" stroke="#fff" strokeWidth={2} />
            </Svg>
          </View>
          <View style={styles.side}>
            <View style={[styles.swatch, { backgroundColor: current }]} />
            <Text style={[styles.hint, editing && styles.hintEditing]}>
              {editing
                ? ar ? "الأسهم لتغيير اللون، ثم OK للحفظ" : "Arrows change the colour, OK keeps it"
                : ar ? "اضغط OK لاختيار اللون" : "Press OK to pick a colour"}
            </Text>
          </View>
        </View>
      )}
    </Focusable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: s(18), padding: s(4) },
  wheelBox: { width: SIZE, height: SIZE, borderRadius: SIZE / 2 },
  side: { alignItems: "center", gap: s(10), width: s(120) },
  swatch: { width: s(40), height: s(40), borderRadius: s(20), borderWidth: 2, borderColor: "#333" },
  hint: { color: colors.textMuted, fontSize: fs(12), fontFamily: font.regular, textAlign: "center" },
  hintEditing: { color: "#fff" },
});
