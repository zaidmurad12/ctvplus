import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Animated, Easing, NativeEventEmitter, NativeModules, StyleSheet, Text, View } from "react-native";
import { Check, ChevronLeft, ChevronRight, MonitorPlay, ShieldCheck, Subtitles } from "lucide-react-native";
import LinearGradient from "react-native-linear-gradient";
import { button, colors, font } from "../theme";
import { s, fs } from "../scale";
import type { Lang } from "../i18n";
import { SUBTITLE_SIZES, type SubtitleSettings } from "../subtitleSettings";
import Toggle from "./Toggle";

// v259: the player's settings as a column of side icons (quality / subtitles / family viewing when
// the title has it); OK or RIGHT on an icon opens that section's list beside it, LEFT or Back goes
// back to the icons, Back again closes the menu.
//
// Driven entirely by the remote keys the player already captures (onNavKey / onOkKey) - NOT by
// Android focus. Moving Android focus from JS (.focus()) does nothing on the test TV, which is why
// v257/v258's focus-based menu opened but could not be controlled. Nothing in here is focusable;
// the highlight is plain state, the same way the player's episode row works.

export interface QualityOption {
  serverIndex: number;
  label: string;
}

export interface PlayerMenuHandle {
  // Back key: returns true when the menu used it (closed a section), false when the caller
  // should close the whole menu.
  handleBack: () => boolean;
}

interface Props {
  lang: Lang;
  settings: SubtitleSettings;
  onChangeSettings: (settings: SubtitleSettings) => void;
  // Empty for a YouTube-sourced video (no servers of our own): the quality section is left out.
  qualityOptions: QualityOption[];
  currentQualityIndex: number;
  onSelectQuality: (serverIndex: number) => void;
  familyAvailable: boolean;
  familyOn: boolean;
  onToggleFamily: () => void;
  // Any key press inside the menu - keeps the player awake.
  onActivity?: () => void;
}

type SectionKey = "quality" | "subtitles" | "family";
type Row =
  | { kind: "quality"; option: QualityOption }
  | { kind: "toggle"; key: "subOn" | "subShade" | "family" }
  | { kind: "stepper"; key: "subLang" | "subSize" };

function qualityHint(label: string, ar: boolean): string {
  if (label === "4K") return "Ultra HD";
  const n = parseInt(label, 10);
  if (n >= 1080) return "Full HD";
  if (n >= 720) return "HD";
  if (n > 0) return ar ? "عادية" : "SD";
  return "";
}

const PlayerMenu = React.forwardRef<PlayerMenuHandle, Props>(function PlayerMenu(
  { lang, settings, onChangeSettings, qualityOptions, currentQualityIndex, onSelectQuality, familyAvailable, familyOn, onToggleFamily, onActivity },
  ref
) {
  const ar = lang === "ar";

  const sections = useMemo(() => {
    const list: { key: SectionKey; Icon: typeof Subtitles; title: string }[] = [];
    if (qualityOptions.length) list.push({ key: "quality", Icon: MonitorPlay, title: ar ? "جودة الصورة" : "Picture quality" });
    list.push({ key: "subtitles", Icon: Subtitles, title: ar ? "الترجمة" : "Subtitles" });
    if (familyAvailable) list.push({ key: "family", Icon: ShieldCheck, title: ar ? "المشاهدة العائلية" : "Family viewing" });
    return list;
  }, [qualityOptions.length, familyAvailable, ar]);

  const rowsOf = (key: SectionKey): Row[] => {
    if (key === "quality") return qualityOptions.map((option) => ({ kind: "quality", option }));
    if (key === "subtitles")
      return [
        { kind: "toggle", key: "subOn" },
        { kind: "stepper", key: "subLang" },
        { kind: "toggle", key: "subShade" },
        { kind: "stepper", key: "subSize" },
      ];
    return [{ kind: "toggle", key: "family" }];
  };

  const [railIndex, setRailIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [rowIndex, setRowIndex] = useState(0);
  const section = sections[Math.min(railIndex, sections.length - 1)];
  const rows = rowsOf(section.key);

  const sizeIndex = Math.max(0, SUBTITLE_SIZES.findIndex((sz) => sz.key === settings.size));
  const language = settings.language ?? "ar";

  // Everything the key listener needs, read live (it subscribes once).
  const live = useRef({ sections, railIndex, open, rowIndex, rows, settings, sizeIndex, language, currentQualityIndex, familyOn });
  live.current = { sections, railIndex, open, rowIndex, rows, settings, sizeIndex, language, currentQualityIndex, familyOn };
  const actions = useRef({ onChangeSettings, onSelectQuality, onToggleFamily, onActivity });
  actions.current = { onChangeSettings, onSelectQuality, onToggleFamily, onActivity };

  const openSection = (index: number) => {
    const key = live.current.sections[index].key;
    const startRow = key === "quality" ? Math.max(0, qualityOptions.findIndex((o) => o.serverIndex === live.current.currentQualityIndex)) : 0;
    setRowIndex(startRow);
    setOpen(true);
  };

  useImperativeHandle(ref, () => ({
    handleBack: () => {
      if (live.current.open) {
        setOpen(false);
        return true;
      }
      return false;
    },
  }));

  useEffect(() => {
    const emitter = new NativeEventEmitter(NativeModules.KeyEventBridge);
    const step = (row: Row, direction: "left" | "right") => {
      const { settings: st, sizeIndex: si, language: lg } = live.current;
      if (row.kind !== "stepper") return;
      if (row.key === "subLang") actions.current.onChangeSettings({ ...st, language: lg === "ar" ? "en" : "ar" });
      else {
        const next = Math.max(0, Math.min(SUBTITLE_SIZES.length - 1, si + (direction === "right" ? 1 : -1)));
        if (next !== si) actions.current.onChangeSettings({ ...st, size: SUBTITLE_SIZES[next].key });
      }
    };
    const activate = (row: Row) => {
      const { settings: st } = live.current;
      if (row.kind === "quality") actions.current.onSelectQuality(row.option.serverIndex);
      else if (row.kind === "stepper") step(row, "right");
      else if (row.key === "subOn") actions.current.onChangeSettings({ ...st, enabled: !st.enabled });
      else if (row.key === "subShade") actions.current.onChangeSettings({ ...st, background: !st.background });
      else actions.current.onToggleFamily();
    };
    const nav = emitter.addListener("onNavKey", (event: any) => {
      const { direction, action } = event as { direction: "up" | "down" | "left" | "right"; action: "down" | "up" };
      if (action !== "down") return;
      actions.current.onActivity?.();
      const { open: isOpen, railIndex: ri, rowIndex: wi, rows: rs, sections: secs } = live.current;
      if (!isOpen) {
        if (direction === "up") setRailIndex(Math.max(0, ri - 1));
        else if (direction === "down") setRailIndex(Math.min(secs.length - 1, ri + 1));
        else if (direction === "right") openSection(ri);
        return;
      }
      const row = rs[wi];
      if (direction === "up") setRowIndex(Math.max(0, wi - 1));
      else if (direction === "down") setRowIndex(Math.min(rs.length - 1, wi + 1));
      else if (row?.kind === "stepper") step(row, direction);
      else if (direction === "left") setOpen(false);
    });
    const ok = emitter.addListener("onOkKey", (event: any) => {
      const { action } = event as { action: "down" | "up" };
      if (action !== "down") return;
      actions.current.onActivity?.();
      const { open: isOpen, railIndex: ri, rowIndex: wi, rows: rs } = live.current;
      if (!isOpen) openSection(ri);
      else if (rs[wi]) activate(rs[wi]);
    });
    return () => {
      nav.remove();
      ok.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The icons slide in from the edge; a section's list fades/slides in beside them on opening.
  const appear = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(appear, { toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [appear]);
  const panelAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    panelAnim.setValue(0);
    if (open) Animated.timing(panelAnim, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [open, railIndex, panelAnim]);

  const rowDir = ar ? styles.rowRtl : null;
  const renderRow = (row: Row, i: number) => {
    const focused = open && i === rowIndex;
    const textStyle = [styles.rowText, focused && styles.textFocused];
    let content: React.ReactNode;
    if (row.kind === "quality") {
      const selected = row.option.serverIndex === currentQualityIndex;
      const hint = qualityHint(row.option.label, ar);
      content = (
        <>
          <View style={[styles.qualityLabel, rowDir]}>
            <Text style={[...textStyle, styles.qualityText]}>{row.option.label}</Text>
            {!!hint && (
              <View style={[styles.hintBadge, focused && styles.hintBadgeFocused]}>
                <Text style={[styles.hintText, focused && styles.textFocused]}>{hint}</Text>
              </View>
            )}
          </View>
          <View style={styles.checkSlot}>{selected && <Check size={s(19)} color={focused ? "#000" : "#fff"} strokeWidth={3} />}</View>
        </>
      );
    } else if (row.kind === "toggle") {
      const label =
        row.key === "subOn" ? (ar ? "عرض الترجمة" : "Show subtitles") : row.key === "subShade" ? (ar ? "تظليل خلف الترجمة" : "Background shade") : ar ? "تخطي المشاهد غير المناسبة" : "Skip unsuitable scenes";
      const value = row.key === "subOn" ? settings.enabled : row.key === "subShade" ? settings.background : familyOn;
      content = (
        <>
          <Text style={textStyle}>{label}</Text>
          <Toggle value={value} focused={focused} />
        </>
      );
    } else {
      const isLang = row.key === "subLang";
      const label = isLang ? (ar ? "لغة الترجمة" : "Language") : ar ? "حجم الخط" : "Text size";
      const value = isLang ? (language === "ar" ? "العربية" : "English") : `${SUBTITLE_SIZES[sizeIndex].percent}%`;
      const canDec = isLang || sizeIndex > 0;
      const canInc = isLang || sizeIndex < SUBTITLE_SIZES.length - 1;
      const tint = focused ? "#000" : "#fff";
      content = (
        <>
          <Text style={textStyle}>{label}</Text>
          <View style={styles.stepper}>
            <ChevronLeft size={s(17)} color={tint} strokeWidth={2.6} style={!canDec ? styles.stepperOff : undefined} />
            <Text style={[styles.stepperValue, focused && styles.textFocused]}>{value}</Text>
            <ChevronRight size={s(17)} color={tint} strokeWidth={2.6} style={!canInc ? styles.stepperOff : undefined} />
          </View>
        </>
      );
    }
    return (
      <View key={i} style={[styles.row, focused && styles.rowFocused]}>
        <View style={[styles.rowInner, rowDir]}>{content}</View>
      </View>
    );
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: appear }]}>
        <LinearGradient
          colors={["rgba(0,0,0,0.7)", "rgba(0,0,0,0.3)", "transparent"]}
          locations={[0, 0.5, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      <View style={styles.stage}>
        <Animated.View
          style={[styles.rail, { opacity: appear, transform: [{ translateX: appear.interpolate({ inputRange: [0, 1], outputRange: [-s(30), 0] }) }] }]}
        >
          {sections.map((sec, i) => {
            const current = i === railIndex;
            const lit = current && !open;
            return (
              <View key={sec.key} style={[styles.railBtn, current && open && styles.railBtnCurrent, lit && styles.railBtnLit]}>
                <sec.Icon size={s(22)} color={lit ? "#000" : "#fff"} strokeWidth={2.2} />
              </View>
            );
          })}
        </Animated.View>

        {open ? (
          <Animated.View
            style={[
              styles.panel,
              { opacity: panelAnim, transform: [{ translateX: panelAnim.interpolate({ inputRange: [0, 1], outputRange: [-s(16), 0] }) }] },
            ]}
          >
            <View style={[styles.panelHeader, rowDir]}>
              <section.Icon size={s(17)} color={colors.textMuted} strokeWidth={2.2} />
              <Text style={styles.panelTitle}>{section.title}</Text>
            </View>
            {rows.map(renderRow)}
          </Animated.View>
        ) : (
          // Closed: just the name of the highlighted icon beside the column.
          <View style={styles.labelCol}>
            {sections.map((sec, i) => (
              <View key={sec.key} style={styles.labelSlot}>
                {i === railIndex && (
                  <View style={styles.labelPill}>
                    <Text style={styles.labelText}>{sec.title}</Text>
                  </View>
                )}
              </View>
            ))}
          </View>
        )}
      </View>
    </View>
  );
});

export default PlayerMenu;

const RAIL_BTN = s(56);
const RAIL_GAP = s(10);

const styles = StyleSheet.create({
  stage: { position: "absolute", left: s(32), top: 0, bottom: 0, flexDirection: "row", alignItems: "center", gap: s(14) },
  rail: {
    padding: s(8),
    gap: RAIL_GAP,
    borderRadius: s(22),
    backgroundColor: "rgba(20,20,22,0.92)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  railBtn: { width: RAIL_BTN, height: RAIL_BTN, borderRadius: s(15), alignItems: "center", justifyContent: "center" },
  railBtnCurrent: { backgroundColor: button.selected },
  railBtnLit: { backgroundColor: "#fff" },
  labelCol: { gap: RAIL_GAP, paddingVertical: s(8) },
  labelSlot: { height: RAIL_BTN, justifyContent: "center" },
  labelPill: { backgroundColor: "rgba(20,20,22,0.92)", borderRadius: s(10), paddingHorizontal: s(14), paddingVertical: s(7) },
  labelText: { color: "#fff", fontSize: fs(14.5), fontFamily: font.semiBold, includeFontPadding: false },
  panel: {
    width: s(380),
    backgroundColor: "rgba(18,18,20,0.96)",
    borderRadius: s(20),
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    padding: s(12),
    paddingTop: s(14),
  },
  panelHeader: { flexDirection: "row", alignItems: "center", gap: s(8), paddingHorizontal: s(10), marginBottom: s(8) },
  panelTitle: { color: colors.textMuted, fontSize: fs(14), fontFamily: font.semiBold, includeFontPadding: false },
  rowRtl: { flexDirection: "row-reverse" },
  row: { height: s(50), borderRadius: s(12), paddingHorizontal: s(14), justifyContent: "center", marginBottom: s(3) },
  rowFocused: { backgroundColor: "#fff" },
  rowInner: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  rowText: { color: "#fff", fontSize: fs(15), fontFamily: font.regular, includeFontPadding: false },
  textFocused: { color: "#000" },
  qualityLabel: { flexDirection: "row", alignItems: "center", gap: s(10) },
  qualityText: { fontFamily: font.semiBold, fontSize: fs(16) },
  hintBadge: { borderWidth: 1, borderColor: "rgba(255,255,255,0.35)", borderRadius: s(5), paddingHorizontal: s(6), paddingVertical: s(1) },
  hintBadgeFocused: { borderColor: "rgba(0,0,0,0.45)" },
  hintText: { color: "rgba(255,255,255,0.75)", fontSize: fs(10.5), fontFamily: font.semiBold, includeFontPadding: false },
  checkSlot: { width: s(22), alignItems: "center" },
  stepper: { flexDirection: "row", alignItems: "center", gap: s(6) },
  stepperOff: { opacity: 0.3 },
  stepperValue: { color: "#fff", fontSize: fs(14.5), fontFamily: font.semiBold, minWidth: s(60), textAlign: "center", includeFontPadding: false },
});
