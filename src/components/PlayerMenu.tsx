import React, { useEffect, useImperativeHandle, useRef, useState } from "react";
import { Animated, Easing, NativeEventEmitter, NativeModules, StyleSheet, Text, View } from "react-native";
import { Check, ChevronLeft, ChevronRight, Contrast, MonitorPlay, Scissors, Subtitles, Type } from "lucide-react-native";
import { font } from "../theme";
import Toggle from "./Toggle";
import { s, fs } from "../scale";
import type { Lang } from "../i18n";
import { SUBTITLE_SIZES, type SubtitleSettings } from "../subtitleSettings";

// v267: the player's settings as a wheel under the settings button. The current setting is a white
// card - its value flips inside with the arrows, and all its choices show in a strip under it; the two
// settings before and after it peek above and below, smaller and fainter. A rail on the side shows
// where in the list it is.
//   UP/DOWN turn the wheel, LEFT/RIGHT change the value (quality: OK applies - a reload), Back closes.
//
// Driven entirely by the remote keys the player already captures (onNavKey / onOkKey) - NOT by
// Android focus: moving focus from JS (.focus()) does nothing on the test TV. Nothing in here is
// focusable. Every slot keeps its background for good (only contents change), and the picked mark is
// an always-present layer whose opacity flips: on the TV a background that changes after the view is
// created can draw square.

export interface QualityOption {
  serverIndex: number;
  label: string;
}

export interface PlayerMenuHandle {
  // Back key: true when the menu used it, false when the caller should close the menu.
  handleBack: () => boolean;
}

interface Props {
  lang: Lang;
  settings: SubtitleSettings;
  onChangeSettings: (settings: SubtitleSettings) => void;
  // Empty for a YouTube-sourced video (no servers of our own): the quality row is left out.
  qualityOptions: QualityOption[];
  currentQualityIndex: number;
  onSelectQuality: (serverIndex: number) => void;
  familyAvailable: boolean;
  familyOn: boolean;
  onToggleFamily: () => void;
  // Any key press inside the menu - keeps the player awake.
  onActivity?: () => void;
}

type RowKey = "quality" | "subs" | "shade" | "size" | "family";
type SubsMode = "off" | "ar" | "en";
const SUBS_MODES: SubsMode[] = ["off", "ar", "en"];

const PlayerMenu = React.forwardRef<PlayerMenuHandle, Props>(function PlayerMenu(
  { lang, settings, onChangeSettings, qualityOptions, currentQualityIndex, onSelectQuality, familyAvailable, familyOn, onToggleFamily, onActivity },
  ref
) {
  const ar = lang === "ar";
  const rows: RowKey[] = [...(qualityOptions.length ? (["quality"] as RowKey[]) : []), "subs", "shade", "size", ...(familyAvailable ? (["family"] as RowKey[]) : [])];
  const [cursor, setCursor] = useState(0);
  const safeCursor = Math.min(cursor, rows.length - 1);

  const currentQualityPos = Math.max(0, qualityOptions.findIndex((o) => o.serverIndex === currentQualityIndex));
  // The quality being chosen (applied with OK); follows the real one until the arrows move it.
  const [qualityPick, setQualityPick] = useState(currentQualityPos);
  useEffect(() => setQualityPick(currentQualityPos), [currentQualityPos]);
  // Leaving the quality row without OK drops the unapplied choice.
  const onQualityRow = rows[safeCursor] === "quality";
  useEffect(() => {
    if (!onQualityRow) setQualityPick(currentQualityPos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onQualityRow]);

  const subsMode: SubsMode = !settings.enabled ? "off" : (settings.language ?? "ar") === "en" ? "en" : "ar";
  const sizeIndex = Math.max(0, SUBTITLE_SIZES.findIndex((sz) => sz.key === settings.size));

  const live = useRef({ rows, cursor: safeCursor, qualityPick, subsMode, sizeIndex, settings, qualityOptions, currentQualityPos });
  live.current = { rows, cursor: safeCursor, qualityPick, subsMode, sizeIndex, settings, qualityOptions, currentQualityPos };
  const actions = useRef({ onChangeSettings, onSelectQuality, onToggleFamily, onActivity });
  actions.current = { onChangeSettings, onSelectQuality, onToggleFamily, onActivity };

  useImperativeHandle(ref, () => ({ handleBack: () => false }));

  useEffect(() => {
    const emitter = new NativeEventEmitter(NativeModules.KeyEventBridge);
    const flip = (key: RowKey, dir: 1 | -1) => {
      const L = live.current;
      const A = actions.current;
      if (key === "quality") {
        setQualityPick(Math.max(0, Math.min(L.qualityOptions.length - 1, L.qualityPick + dir)));
      } else if (key === "subs") {
        const next = SUBS_MODES[(SUBS_MODES.indexOf(L.subsMode) + dir + SUBS_MODES.length) % SUBS_MODES.length];
        A.onChangeSettings(next === "off" ? { ...L.settings, enabled: false } : { ...L.settings, enabled: true, language: next });
      } else if (key === "shade") {
        A.onChangeSettings({ ...L.settings, background: !L.settings.background });
      } else if (key === "size") {
        const next = Math.max(0, Math.min(SUBTITLE_SIZES.length - 1, L.sizeIndex + dir));
        if (next !== L.sizeIndex) A.onChangeSettings({ ...L.settings, size: SUBTITLE_SIZES[next].key });
      } else {
        A.onToggleFamily();
      }
    };
    const nav = emitter.addListener("onNavKey", (event: any) => {
      const { direction, action } = event as { direction: "up" | "down" | "left" | "right"; action: "down" | "up" };
      if (action !== "down") return;
      actions.current.onActivity?.();
      const { rows: rs, cursor: c } = live.current;
      if (direction === "up") setCursor(Math.max(0, c - 1));
      else if (direction === "down") setCursor(Math.min(rs.length - 1, c + 1));
      else flip(rs[c], direction === "right" ? 1 : -1);
    });
    const ok = emitter.addListener("onOkKey", (event: any) => {
      const { action } = event as { action: "down" | "up" };
      if (action !== "down") return;
      actions.current.onActivity?.();
      const L = live.current;
      const key = L.rows[L.cursor];
      if (key === "quality") {
        const option = L.qualityOptions[L.qualityPick];
        if (option && L.qualityPick !== L.currentQualityPos) actions.current.onSelectQuality(option.serverIndex);
      } else if (key) flip(key, 1);
    });
    return () => {
      nav.remove();
      ok.remove();
    };
  }, []);

  const appear = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(appear, { toValue: 1, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [appear]);

  type Choice = { label: string; picked: boolean; current?: boolean };
  type RowView = {
    Icon: typeof Type;
    label: string;
    value: string;
    choices: Choice[];
    toggle?: boolean;
    first?: boolean;
    last?: boolean;
    pending?: boolean;
  };
  const onOffChoices = (v: boolean): Choice[] => [
    { label: ar ? "إيقاف" : "Off", picked: !v },
    { label: ar ? "تشغيل" : "On", picked: v },
  ];
  const describe = (key: RowKey): RowView => {
    switch (key) {
      case "quality":
        return {
          Icon: MonitorPlay,
          label: ar ? "الجودة" : "Quality",
          value: qualityOptions[qualityPick]?.label ?? "",
          choices: qualityOptions.map((o, i) => ({ label: o.label, picked: i === qualityPick, current: i === currentQualityPos })),
          first: qualityPick <= 0,
          last: qualityPick >= qualityOptions.length - 1,
          pending: qualityPick !== currentQualityPos,
        };
      case "subs": {
        const labels: Record<SubsMode, string> = { off: ar ? "إيقاف" : "Off", ar: "العربية", en: "English" };
        return {
          Icon: Subtitles,
          label: ar ? "الترجمة" : "Subtitles",
          value: labels[subsMode],
          choices: SUBS_MODES.map((m) => ({ label: labels[m], picked: m === subsMode })),
        };
      }
      case "shade":
        return { Icon: Contrast, label: ar ? "التظليل" : "Background", value: "", toggle: settings.background, choices: onOffChoices(settings.background) };
      case "size":
        return {
          Icon: Type,
          label: ar ? "حجم الخط" : "Text size",
          value: `${SUBTITLE_SIZES[sizeIndex].percent}%`,
          choices: SUBTITLE_SIZES.map((sz, i) => ({ label: `${sz.percent}%`, picked: i === sizeIndex })),
          first: sizeIndex <= 0,
          last: sizeIndex >= SUBTITLE_SIZES.length - 1,
        };
      default:
        return { Icon: Scissors, label: ar ? "الفلتر العائلي" : "Family filter", value: "", toggle: familyOn, choices: onOffChoices(familyOn) };
    }
  };

  const current = describe(rows[safeCursor]);

  // A neighbour of the current setting, smaller and fainter the further it is. The wheel starts at
  // the top: nothing is drawn above the first setting, and only the one setting just passed stays
  // above the card (small) - the ones before it are gone, so the card stays near the button.
  const renderSide = (offset: number) => {
    const key = rows[safeCursor + offset];
    const far = offset !== 1;
    const box = far ? styles.sideFar : styles.sideNear;
    if (!key) return null;
    const d = describe(key);
    return (
      <View key={offset} style={[styles.side, box]}>
        <d.Icon size={far ? s(13) : s(15)} color="#fff" strokeWidth={2.2} />
        <Text numberOfLines={1} style={[styles.sideLabel, far && styles.sideLabelFar]}>{d.label}</Text>
        {d.toggle != null ? <Toggle value={d.toggle} /> : <Text numberOfLines={1} style={[styles.sideValue, far && styles.sideLabelFar]}>{d.value}</Text>}
      </View>
    );
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View
        style={[styles.wrap, { opacity: appear, transform: [{ translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [-s(10), 0] }) }] }]}
      >
        <View style={styles.rail}>
          <View style={[styles.railMark, { top: `${(safeCursor / rows.length) * 100}%`, height: `${100 / rows.length}%` }]} />
        </View>
        <View style={styles.wheel}>
          {renderSide(-1)}
          <View style={styles.card}>
            <View style={styles.cardTop}>
              <current.Icon size={s(19)} color="#000" strokeWidth={2.2} />
              <Text numberOfLines={1} style={styles.cardLabel}>{current.label}</Text>
              {current.pending && (
                <View style={styles.okChip}>
                  <Text style={styles.okText}>OK</Text>
                </View>
              )}
              {current.toggle != null ? (
                <Toggle value={current.toggle} focused />
              ) : (
                <View style={styles.flip}>
                  <ChevronLeft size={s(15)} color="#000" strokeWidth={2.8} style={current.first ? styles.off : undefined} />
                  <Text numberOfLines={1} style={styles.cardValue}>{current.value}</Text>
                  <ChevronRight size={s(15)} color="#000" strokeWidth={2.8} style={current.last ? styles.off : undefined} />
                </View>
              )}
            </View>
            <View style={styles.choices}>
              {current.choices.map((c, i) => (
                <View key={i} style={styles.choice}>
                  <View style={[styles.choiceLayer, { opacity: c.picked ? 1 : 0 }]} />
                  <Text numberOfLines={1} style={[styles.choiceText, c.picked && styles.choiceTextPicked]}>{c.label}</Text>
                  {c.current && !c.picked && <Check size={s(11)} color="#1f9d47" strokeWidth={3.5} />}
                </View>
              ))}
            </View>
          </View>
          {renderSide(1)}
          {renderSide(2)}
        </View>
      </Animated.View>
    </View>
  );
});

export default PlayerMenu;

// Under the top bar's settings button (bar padding s(32), button s(52)), which stays on screen.
const MENU_TOP = s(32) + s(52) + s(10);
const WHEEL_W = s(330);

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: s(32), top: MENU_TOP, flexDirection: "row", gap: s(12) },
  rail: { width: s(3), borderRadius: s(2), backgroundColor: "rgba(255,255,255,0.18)", marginVertical: s(4) },
  railMark: { position: "absolute", left: 0, right: 0, borderRadius: s(2), backgroundColor: "#fff" },
  wheel: { width: WHEEL_W, alignItems: "center", gap: s(7) },
  side: { flexDirection: "row", alignItems: "center", gap: s(8), paddingHorizontal: s(12), backgroundColor: "rgba(20,20,22,0.72)" },
  sideNear: { width: WHEEL_W - s(24), height: s(38), borderRadius: s(11), opacity: 0.8 },
  sideFar: { width: WHEEL_W - s(52), height: s(33), borderRadius: s(10), opacity: 0.5 },
  sideLabel: { flex: 1, textAlign: "left", color: "#fff", fontSize: fs(12.5), fontFamily: font.semiBold, includeFontPadding: false },
  sideLabelFar: { fontSize: fs(11.5) },
  sideValue: { color: "#fff", fontSize: fs(12.5), fontFamily: font.bold, includeFontPadding: false },
  card: { width: WHEEL_W, padding: s(11), gap: s(9), borderRadius: s(15), backgroundColor: "#fff" },
  cardTop: { flexDirection: "row", alignItems: "center", gap: s(9), height: s(26) },
  cardLabel: { flex: 1, textAlign: "left", color: "#000", fontSize: fs(15), fontFamily: font.extraBold, includeFontPadding: false },
  flip: { flexDirection: "row", alignItems: "center", gap: s(2) },
  cardValue: { minWidth: s(66), textAlign: "center", color: "#000", fontSize: fs(15), fontFamily: font.extraBold, includeFontPadding: false },
  off: { opacity: 0.25 },
  okChip: { paddingHorizontal: s(5), height: s(18), borderRadius: s(4), backgroundColor: "#000", justifyContent: "center" },
  okText: { color: "#fff", fontSize: fs(9.5), fontFamily: font.bold, includeFontPadding: false },
  choices: { flexDirection: "row", gap: s(3), padding: s(3), borderRadius: s(9), backgroundColor: "rgba(0,0,0,0.07)" },
  choice: { flex: 1, height: s(26), flexDirection: "row", alignItems: "center", justifyContent: "center", gap: s(3) },
  // The picked mark: an always-present black layer whose opacity flips (keeps its rounded corners on the TV).
  choiceLayer: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, borderRadius: s(7), backgroundColor: "#000" },
  choiceText: { color: "rgba(0,0,0,0.55)", fontSize: fs(11.5), fontFamily: font.bold, includeFontPadding: false },
  choiceTextPicked: { color: "#fff" },
});
