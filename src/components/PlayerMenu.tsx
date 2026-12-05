import React, { useEffect, useImperativeHandle, useRef, useState } from "react";
import { Animated, Easing, NativeEventEmitter, NativeModules, StyleSheet, Text, View } from "react-native";
import { ChevronLeft, ChevronRight, Contrast, MonitorPlay, Scissors, Subtitles, Type } from "lucide-react-native";
import { colors, font } from "../theme";
import { s, fs } from "../scale";
import type { Lang } from "../i18n";
import { SUBTITLE_SIZES, type SubtitleSettings } from "../subtitleSettings";

// v266: the player's settings as a short list under the settings button, every setting one row in
// the season button's style - its value flips inside the row with the arrows in it:
//   [icon] Quality        < 1080p >      LEFT/RIGHT choose, OK applies (a reload - not on every step)
//   [icon] Subtitles      < Arabic >     Off / Arabic / English, applied at once
//   [icon] Background     < On >
//   [icon] Text size      < 100% >
//   [icon] Family filter  < On >         only when the title has marked scenes
// UP/DOWN move between rows, Back closes.
//
// Driven entirely by the remote keys the player already captures (onNavKey / onOkKey) - NOT by
// Android focus: moving focus from JS (.focus()) does nothing on the test TV. Nothing in here is
// focusable; the highlight is plain state, like the player's episode row.
//
// The highlight is two always-present rounded layers (glass and white) whose opacity flips: on the
// TV a view whose backgroundColor changes after it is created can draw that background square.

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

  const onOff = (v: boolean) => (v ? (ar ? "تشغيل" : "On") : ar ? "إيقاف" : "Off");
  type RowView = { Icon: typeof Type; label: string; value: string; first?: boolean; last?: boolean; pending?: boolean };
  const describe = (key: RowKey): RowView => {
    switch (key) {
      case "quality":
        return {
          Icon: MonitorPlay,
          label: ar ? "الجودة" : "Quality",
          value: qualityOptions[qualityPick]?.label ?? "",
          first: qualityPick <= 0,
          last: qualityPick >= qualityOptions.length - 1,
          pending: qualityPick !== currentQualityPos,
        };
      case "subs":
        return { Icon: Subtitles, label: ar ? "الترجمة" : "Subtitles", value: subsMode === "off" ? onOff(false) : subsMode === "ar" ? "العربية" : "English" };
      case "shade":
        return { Icon: Contrast, label: ar ? "التظليل" : "Background", value: onOff(settings.background) };
      case "size":
        return {
          Icon: Type,
          label: ar ? "حجم الخط" : "Text size",
          value: `${SUBTITLE_SIZES[sizeIndex].percent}%`,
          first: sizeIndex <= 0,
          last: sizeIndex >= SUBTITLE_SIZES.length - 1,
        };
      default:
        return { Icon: Scissors, label: ar ? "الفلتر العائلي" : "Family filter", value: onOff(familyOn) };
    }
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View
        style={[styles.card, { opacity: appear, transform: [{ translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [-s(10), 0] }) }] }]}
      >
        {rows.map((key, i) => {
          const d = describe(key);
          const lit = i === safeCursor;
          const ink = lit ? "#000" : "#fff";
          return (
            <View key={key} style={styles.row}>
              <View style={[styles.layer, styles.layerRest, { opacity: lit ? 0 : 1 }]} />
              <View style={[styles.layer, styles.layerLit, { opacity: lit ? 1 : 0 }]} />
              <d.Icon size={s(15)} color={lit ? "#000" : "rgba(255,255,255,0.7)"} strokeWidth={2.2} />
              <Text numberOfLines={1} style={[styles.label, lit && styles.inkLit]}>{d.label}</Text>
              <View style={styles.flip}>
                <ChevronLeft size={s(13)} color={ink} strokeWidth={2.8} style={d.first ? styles.off : undefined} />
                <Text numberOfLines={1} style={[styles.value, lit && styles.inkLit]}>{d.value}</Text>
                <ChevronRight size={s(13)} color={ink} strokeWidth={2.8} style={d.last ? styles.off : undefined} />
              </View>
              {d.pending && (
                <View style={[styles.okChip, lit && styles.okChipLit]}>
                  <Text style={[styles.okText, lit && styles.okTextLit]}>OK</Text>
                </View>
              )}
            </View>
          );
        })}
      </Animated.View>
    </View>
  );
});

export default PlayerMenu;

// Under the top bar's settings button (bar padding s(32), button s(52)), which stays on screen.
const MENU_TOP = s(32) + s(52) + s(8);
const ROW_RADIUS = s(10);

const styles = StyleSheet.create({
  card: {
    position: "absolute",
    left: s(32),
    top: MENU_TOP,
    width: s(290),
    gap: s(4),
    padding: s(6),
    backgroundColor: "rgba(20,20,22,0.94)",
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  row: { height: s(38), flexDirection: "row", alignItems: "center", gap: s(9), paddingHorizontal: s(11) },
  layer: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, borderRadius: ROW_RADIUS },
  layerRest: { backgroundColor: "rgba(255,255,255,0.06)" },
  layerLit: { backgroundColor: "#fff" },
  // Next to its icon in both languages (Arabic would otherwise right-align across the row).
  label: { flex: 1, textAlign: "left", color: "rgba(255,255,255,0.9)", fontSize: fs(12.5), fontFamily: font.regular, includeFontPadding: false },
  inkLit: { color: "#000" },
  flip: { flexDirection: "row", alignItems: "center", gap: s(2) },
  value: { minWidth: s(62), textAlign: "center", color: "#fff", fontSize: fs(12.5), fontFamily: font.semiBold, includeFontPadding: false },
  off: { opacity: 0.25 },
  okChip: { paddingHorizontal: s(5), height: s(17), borderRadius: s(4), borderWidth: 1, borderColor: "rgba(255,255,255,0.5)", justifyContent: "center" },
  okChipLit: { borderColor: "rgba(0,0,0,0.5)" },
  okText: { color: colors.textSecondary, fontSize: fs(9), fontFamily: font.bold, includeFontPadding: false },
  okTextLit: { color: "#000" },
});
