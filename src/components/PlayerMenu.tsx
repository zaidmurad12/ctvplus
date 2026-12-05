import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Animated, Easing, NativeEventEmitter, NativeModules, StyleSheet, Text, View } from "react-native";
import { Check, ChevronDown, ChevronLeft, ChevronRight, MonitorPlay, ShieldCheck, SlidersHorizontal, Subtitles } from "lucide-react-native";
import { colors, font } from "../theme";
import { s, fs } from "../scale";
import type { Lang } from "../i18n";
import { SUBTITLE_SIZES, type SubtitleSettings } from "../subtitleSettings";
import Toggle from "./Toggle";

// v260: the player's settings as a drop-down from the settings button (top-left): one card with a
// section per setting group, an accordion - picture quality starts open, DOWN walks past its
// options to the next section's header, OK on a header opens that section (and closes the other).
// Each header shows its current value, so the closed sections still say what is set.
//
// Driven entirely by the remote keys the player already captures (onNavKey / onOkKey) - NOT by
// Android focus: moving focus from JS (.focus()) does nothing on the test TV. Nothing in here is
// focusable; the highlight is plain state, like the player's episode row.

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
type Item =
  | { kind: "header"; section: SectionKey }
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
  const language = settings.language ?? "ar";
  const sizeIndex = Math.max(0, SUBTITLE_SIZES.findIndex((sz) => sz.key === settings.size));

  const sections = useMemo(() => {
    const list: SectionKey[] = [];
    if (qualityOptions.length) list.push("quality");
    list.push("subtitles");
    if (familyAvailable) list.push("family");
    return list;
  }, [qualityOptions.length, familyAvailable]);

  // Picture quality starts open (subtitles when there is no quality choice).
  const [expanded, setExpanded] = useState<SectionKey>(sections[0]);

  // The visible lines, top to bottom - what UP/DOWN walk through.
  const items = useMemo(() => {
    const out: Item[] = [];
    for (const sec of sections) {
      out.push({ kind: "header", section: sec });
      if (sec !== expanded) continue;
      if (sec === "quality") qualityOptions.forEach((option) => out.push({ kind: "quality", option }));
      else if (sec === "subtitles")
        out.push({ kind: "toggle", key: "subOn" }, { kind: "stepper", key: "subLang" }, { kind: "toggle", key: "subShade" }, { kind: "stepper", key: "subSize" });
      else out.push({ kind: "toggle", key: "family" });
    }
    return out;
  }, [sections, expanded, qualityOptions]);

  // Opens on the quality now playing.
  const [cursor, setCursor] = useState(() => {
    if (!qualityOptions.length) return 1;
    return 1 + Math.max(0, qualityOptions.findIndex((o) => o.serverIndex === currentQualityIndex));
  });
  const safeCursor = Math.min(cursor, items.length - 1);

  // Everything the key listener needs, read live (it subscribes once).
  const live = useRef({ items, cursor: safeCursor, settings, sizeIndex, language });
  live.current = { items, cursor: safeCursor, settings, sizeIndex, language };
  const actions = useRef({ onChangeSettings, onSelectQuality, onToggleFamily, onActivity });
  actions.current = { onChangeSettings, onSelectQuality, onToggleFamily, onActivity };

  useImperativeHandle(ref, () => ({ handleBack: () => false }));

  useEffect(() => {
    const emitter = new NativeEventEmitter(NativeModules.KeyEventBridge);
    const step = (item: Item, direction: "left" | "right") => {
      if (item.kind !== "stepper") return;
      const { settings: st, sizeIndex: si, language: lg } = live.current;
      if (item.key === "subLang") actions.current.onChangeSettings({ ...st, language: lg === "ar" ? "en" : "ar" });
      else {
        const next = Math.max(0, Math.min(SUBTITLE_SIZES.length - 1, si + (direction === "right" ? 1 : -1)));
        if (next !== si) actions.current.onChangeSettings({ ...st, size: SUBTITLE_SIZES[next].key });
      }
    };
    const activate = (item: Item) => {
      const { settings: st, items: list } = live.current;
      if (item.kind === "header") {
        // Opening a section keeps the cursor on its header (the lines above it don't change -
        // only sections *below* an open one would shift, and the open one closes).
        const newIndexOfHeader = (() => {
          let idx = 0;
          for (const it of list) {
            if (it.kind === "header" && it.section === item.section) return idx;
            if (it.kind === "header") idx += 1;
          }
          return idx;
        })();
        setExpanded(item.section);
        setCursor(newIndexOfHeader);
      } else if (item.kind === "quality") actions.current.onSelectQuality(item.option.serverIndex);
      else if (item.kind === "stepper") step(item, "right");
      else if (item.key === "subOn") actions.current.onChangeSettings({ ...st, enabled: !st.enabled });
      else if (item.key === "subShade") actions.current.onChangeSettings({ ...st, background: !st.background });
      else actions.current.onToggleFamily();
    };
    const nav = emitter.addListener("onNavKey", (event: any) => {
      const { direction, action } = event as { direction: "up" | "down" | "left" | "right"; action: "down" | "up" };
      if (action !== "down") return;
      actions.current.onActivity?.();
      const { items: list, cursor: c } = live.current;
      if (direction === "up") setCursor(Math.max(0, c - 1));
      else if (direction === "down") setCursor(Math.min(list.length - 1, c + 1));
      else if (list[c]) step(list[c], direction);
    });
    const ok = emitter.addListener("onOkKey", (event: any) => {
      const { action } = event as { action: "down" | "up" };
      if (action !== "down") return;
      actions.current.onActivity?.();
      const { items: list, cursor: c } = live.current;
      if (list[c]) activate(list[c]);
    });
    return () => {
      nav.remove();
      ok.remove();
    };
  }, []);

  // Drops down from the button: fade + a short slide + a slight vertical grow from the top.
  const appear = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(appear, { toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [appear]);
  // A freshly opened section's lines fade in.
  const bodyAnim = useRef(new Animated.Value(1)).current;
  const firstExpand = useRef(true);
  useEffect(() => {
    if (firstExpand.current) {
      firstExpand.current = false;
      return;
    }
    bodyAnim.setValue(0);
    Animated.timing(bodyAnim, { toValue: 1, duration: 200, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [expanded, bodyAnim]);

  const rowDir = ar ? styles.rowRtl : null;
  const currentQuality = qualityOptions.find((o) => o.serverIndex === currentQualityIndex);
  const meta: Record<SectionKey, { Icon: typeof Subtitles; title: string; value: string }> = {
    quality: { Icon: MonitorPlay, title: ar ? "جودة الصورة" : "Picture quality", value: currentQuality?.label ?? "" },
    subtitles: {
      Icon: Subtitles,
      title: ar ? "الترجمة" : "Subtitles",
      value: settings.enabled ? (language === "ar" ? "العربية" : "English") : ar ? "متوقفة" : "Off",
    },
    family: { Icon: ShieldCheck, title: ar ? "المشاهدة العائلية" : "Family viewing", value: familyOn ? (ar ? "مفعّلة" : "On") : ar ? "متوقفة" : "Off" },
  };

  const renderItem = (item: Item, i: number) => {
    const focused = i === safeCursor;
    if (item.kind === "header") {
      const m = meta[item.section];
      const open = item.section === expanded;
      return (
        <View key={`h-${item.section}`} style={[styles.header, i > 0 && styles.headerSpaced, focused && styles.rowFocused]}>
          <View style={[styles.rowInner, rowDir]}>
            <View style={[styles.headerLeft, rowDir]}>
              <View style={[styles.headerIcon, focused && styles.headerIconFocused]}>
                <m.Icon size={s(17)} color="#fff" strokeWidth={2.2} />
              </View>
              <Text style={[styles.headerTitle, focused && styles.textFocused]}>{m.title}</Text>
            </View>
            <View style={[styles.headerLeft, rowDir]}>
              {!open && !!m.value && <Text style={[styles.headerValue, focused && styles.textFocusedSoft]}>{m.value}</Text>}
              <ChevronDown
                size={s(18)}
                color={focused ? "#000" : colors.textMuted}
                strokeWidth={2.4}
                style={open ? styles.chevronOpen : undefined}
              />
            </View>
          </View>
        </View>
      );
    }
    let content: React.ReactNode;
    if (item.kind === "quality") {
      const selected = item.option.serverIndex === currentQualityIndex;
      const hint = qualityHint(item.option.label, ar);
      content = (
        <>
          <View style={[styles.headerLeft, rowDir]}>
            <Text style={[styles.rowText, styles.qualityText, focused && styles.textFocused]}>{item.option.label}</Text>
            {!!hint && (
              <View style={[styles.hintBadge, focused && styles.hintBadgeFocused]}>
                <Text style={[styles.hintText, focused && styles.textFocused]}>{hint}</Text>
              </View>
            )}
          </View>
          <View style={styles.checkSlot}>{selected && <Check size={s(18)} color={focused ? "#000" : "#fff"} strokeWidth={3} />}</View>
        </>
      );
    } else if (item.kind === "toggle") {
      const label =
        item.key === "subOn" ? (ar ? "عرض الترجمة" : "Show subtitles") : item.key === "subShade" ? (ar ? "تظليل خلف الترجمة" : "Background shade") : ar ? "تخطي المشاهد غير المناسبة" : "Skip unsuitable scenes";
      const value = item.key === "subOn" ? settings.enabled : item.key === "subShade" ? settings.background : familyOn;
      content = (
        <>
          <Text style={[styles.rowText, focused && styles.textFocused]}>{label}</Text>
          <Toggle value={value} focused={focused} />
        </>
      );
    } else {
      const isLang = item.key === "subLang";
      const label = isLang ? (ar ? "لغة الترجمة" : "Language") : ar ? "حجم الخط" : "Text size";
      const value = isLang ? (language === "ar" ? "العربية" : "English") : `${SUBTITLE_SIZES[sizeIndex].percent}%`;
      const canDec = isLang || sizeIndex > 0;
      const canInc = isLang || sizeIndex < SUBTITLE_SIZES.length - 1;
      const tint = focused ? "#000" : "#fff";
      content = (
        <>
          <Text style={[styles.rowText, focused && styles.textFocused]}>{label}</Text>
          <View style={styles.stepper}>
            <ChevronLeft size={s(16)} color={tint} strokeWidth={2.6} style={!canDec ? styles.stepperOff : undefined} />
            <Text style={[styles.stepperValue, focused && styles.textFocused]}>{value}</Text>
            <ChevronRight size={s(16)} color={tint} strokeWidth={2.6} style={!canInc ? styles.stepperOff : undefined} />
          </View>
        </>
      );
    }
    return (
      <Animated.View key={`r-${i}`} style={[styles.row, ar ? styles.rowIndentRtl : styles.rowIndent, focused && styles.rowFocused, { opacity: bodyAnim }]}>
        <View style={[styles.rowInner, rowDir]}>{content}</View>
      </Animated.View>
    );
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View
        style={[
          styles.card,
          {
            opacity: appear,
            transform: [
              { translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [-s(14), 0] }) },
              { scale: appear.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) },
            ],
          },
        ]}
      >
        {/* The settings button, drawn "pressed" at the top of the card it opened. */}
        <View style={[styles.titleRow, rowDir]}>
          <View style={styles.titleBtn}>
            <SlidersHorizontal size={s(20)} color="#000" strokeWidth={2.3} />
          </View>
          <View style={ar ? styles.alignEnd : null}>
            <Text style={styles.titleText}>{ar ? "إعدادات التشغيل" : "Playback settings"}</Text>
            <Text style={styles.titleHint}>{ar ? "رجوع للإغلاق" : "Back to close"}</Text>
          </View>
        </View>
        <View style={styles.divider} />
        {items.map(renderItem)}
      </Animated.View>
    </View>
  );
});

export default PlayerMenu;

const styles = StyleSheet.create({
  // Where the top bar's settings button sits (topBar padding s(32)).
  card: {
    position: "absolute",
    left: s(32),
    top: s(32),
    width: s(420),
    backgroundColor: "rgba(22,22,24,0.97)",
    borderRadius: s(20),
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.09)",
    padding: s(10),
    paddingBottom: s(12),
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: s(12), padding: s(4) },
  titleBtn: { width: s(46), height: s(46), borderRadius: s(12), backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  alignEnd: { alignItems: "flex-end" },
  titleText: { color: "#fff", fontSize: fs(17), fontFamily: font.bold, includeFontPadding: false },
  titleHint: { color: colors.textMuted, fontSize: fs(11.5), fontFamily: font.regular, marginTop: s(2), includeFontPadding: false },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.14)", marginVertical: s(10), marginHorizontal: s(4) },
  rowRtl: { flexDirection: "row-reverse" },
  header: { height: s(52), borderRadius: s(12), paddingHorizontal: s(10), justifyContent: "center" },
  headerSpaced: { marginTop: s(4) },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: s(10) },
  headerIcon: { width: s(32), height: s(32), borderRadius: s(9), backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" },
  headerIconFocused: { backgroundColor: "#000" },
  headerTitle: { color: "#fff", fontSize: fs(15.5), fontFamily: font.semiBold, includeFontPadding: false },
  headerValue: { color: colors.textMuted, fontSize: fs(13.5), fontFamily: font.regular, includeFontPadding: false },
  chevronOpen: { transform: [{ rotate: "180deg" }] },
  row: { height: s(46), borderRadius: s(11), paddingHorizontal: s(14), marginTop: s(2), justifyContent: "center" },
  rowIndent: { marginLeft: s(18) },
  rowIndentRtl: { marginRight: s(18) },
  rowFocused: { backgroundColor: "#fff" },
  rowInner: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  rowText: { color: "rgba(255,255,255,0.92)", fontSize: fs(14.5), fontFamily: font.regular, includeFontPadding: false },
  textFocused: { color: "#000" },
  textFocusedSoft: { color: "rgba(0,0,0,0.6)" },
  qualityText: { fontFamily: font.semiBold, fontSize: fs(15.5) },
  hintBadge: { borderWidth: 1, borderColor: "rgba(255,255,255,0.35)", borderRadius: s(5), paddingHorizontal: s(6), paddingVertical: s(1) },
  hintBadgeFocused: { borderColor: "rgba(0,0,0,0.45)" },
  hintText: { color: "rgba(255,255,255,0.75)", fontSize: fs(10.5), fontFamily: font.semiBold, includeFontPadding: false },
  checkSlot: { width: s(22), alignItems: "center" },
  stepper: { flexDirection: "row", alignItems: "center", gap: s(6) },
  stepperOff: { opacity: 0.3 },
  stepperValue: { color: "#fff", fontSize: fs(14), fontFamily: font.semiBold, minWidth: s(60), textAlign: "center", includeFontPadding: false },
});
