import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Animated, Easing, NativeEventEmitter, NativeModules, StyleSheet, Text, View } from "react-native";
import { Check, ChevronLeft, ChevronRight, MonitorPlay, Scissors, Subtitles } from "lucide-react-native";
import { button, colors, font, radius } from "../theme";
import { s, fs } from "../scale";
import type { Lang } from "../i18n";
import { SUBTITLE_SIZES, type SubtitleSettings } from "../subtitleSettings";
import Toggle from "./Toggle";

// v261: the player's settings as a compact drop-down from the settings button: a column of icons
// (quality / subtitles / family filter) down one side, the highlighted icon's options on the
// other. Opens with the cursor on the current quality; the arrow toward the icons goes to them
// (UP/DOWN there switch section, the options follow at once), the other arrow or OK goes back in. Back from the
// options returns to the icons, Back from the icons closes the menu.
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
  const language = settings.language ?? "ar";
  const sizeIndex = Math.max(0, SUBTITLE_SIZES.findIndex((sz) => sz.key === settings.size));

  const sections = useMemo(() => {
    const list: { key: SectionKey; Icon: typeof Subtitles; title: string }[] = [];
    if (qualityOptions.length) list.push({ key: "quality", Icon: MonitorPlay, title: ar ? "الجودة" : "Quality" });
    list.push({ key: "subtitles", Icon: Subtitles, title: ar ? "الترجمة" : "Subtitles" });
    if (familyAvailable) list.push({ key: "family", Icon: Scissors, title: ar ? "الفلتر العائلي" : "Family filter" });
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
  const startRow = (key: SectionKey) =>
    key === "quality" ? Math.max(0, qualityOptions.findIndex((o) => o.serverIndex === currentQualityIndex)) : 0;

  const [tab, setTab] = useState(0);
  const [inOptions, setInOptions] = useState(true);
  const [row, setRow] = useState(() => startRow(sections[0].key));
  const section = sections[Math.min(tab, sections.length - 1)];
  const rows = rowsOf(section.key);
  const safeRow = Math.min(row, rows.length - 1);

  // Everything the key listener needs, read live (it subscribes once).
  const live = useRef({ sections, tab, inOptions, row: safeRow, rows, settings, sizeIndex, language });
  live.current = { sections, tab, inOptions, row: safeRow, rows, settings, sizeIndex, language };
  // The icons are always on the left (under the settings button): RIGHT goes into the options.
  const intoOptions: "left" | "right" = "right";
  const actions = useRef({ onChangeSettings, onSelectQuality, onToggleFamily, onActivity, startRow, intoOptions });
  actions.current = { onChangeSettings, onSelectQuality, onToggleFamily, onActivity, startRow, intoOptions };

  useImperativeHandle(ref, () => ({
    handleBack: () => {
      if (live.current.inOptions) {
        setInOptions(false);
        return true;
      }
      return false;
    },
  }));

  useEffect(() => {
    const emitter = new NativeEventEmitter(NativeModules.KeyEventBridge);
    const step = (r: Row, direction: "left" | "right") => {
      if (r.kind !== "stepper") return;
      const { settings: st, sizeIndex: si, language: lg } = live.current;
      if (r.key === "subLang") actions.current.onChangeSettings({ ...st, language: lg === "ar" ? "en" : "ar" });
      else {
        const next = Math.max(0, Math.min(SUBTITLE_SIZES.length - 1, si + (direction === "right" ? 1 : -1)));
        if (next !== si) actions.current.onChangeSettings({ ...st, size: SUBTITLE_SIZES[next].key });
      }
    };
    const activate = (r: Row) => {
      const { settings: st } = live.current;
      if (r.kind === "quality") actions.current.onSelectQuality(r.option.serverIndex);
      else if (r.kind === "stepper") step(r, "right");
      else if (r.key === "subOn") actions.current.onChangeSettings({ ...st, enabled: !st.enabled });
      else if (r.key === "subShade") actions.current.onChangeSettings({ ...st, background: !st.background });
      else actions.current.onToggleFamily();
    };
    const goTab = (next: number) => {
      const { sections: secs } = live.current;
      setTab(next);
      setRow(actions.current.startRow(secs[next].key));
    };
    const nav = emitter.addListener("onNavKey", (event: any) => {
      const { direction, action } = event as { direction: "up" | "down" | "left" | "right"; action: "down" | "up" };
      if (action !== "down") return;
      actions.current.onActivity?.();
      const { inOptions: inOpt, tab: tb, row: rw, rows: rs, sections: secs } = live.current;
      if (!inOpt) {
        if (direction === "up") goTab(Math.max(0, tb - 1));
        else if (direction === "down") goTab(Math.min(secs.length - 1, tb + 1));
        else if (direction === actions.current.intoOptions) setInOptions(true);
        return;
      }
      const r = rs[rw];
      if (direction === "up") setRow(Math.max(0, rw - 1));
      else if (direction === "down") setRow(Math.min(rs.length - 1, rw + 1));
      else if (r?.kind === "stepper") step(r, direction);
      else if (direction !== actions.current.intoOptions) setInOptions(false);
    });
    const ok = emitter.addListener("onOkKey", (event: any) => {
      const { action } = event as { action: "down" | "up" };
      if (action !== "down") return;
      actions.current.onActivity?.();
      const { inOptions: inOpt, row: rw, rows: rs } = live.current;
      if (!inOpt) setInOptions(true);
      else if (rs[rw]) activate(rs[rw]);
    });
    return () => {
      nav.remove();
      ok.remove();
    };
  }, []);

  // Drops down from the button.
  const appear = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(appear, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [appear]);
  // Switching section cross-fades the options.
  const swap = useRef(new Animated.Value(1)).current;
  const firstTab = useRef(true);
  useEffect(() => {
    if (firstTab.current) {
      firstTab.current = false;
      return;
    }
    swap.setValue(0.25);
    Animated.timing(swap, { toValue: 1, duration: 160, useNativeDriver: true }).start();
  }, [tab, swap]);

  // Text runs from the reading side: label on the right in Arabic, value / switch at the far end.
  const rowDir = ar ? styles.rowRtl : null;
  const textAlign = ar ? styles.textRight : null;
  const renderRow = (r: Row, i: number) => {
    const lit = inOptions && i === safeRow;
    // Where the cursor rests while the icons are active - a faint fill, not the white one.
    const resting = !inOptions && i === safeRow;
    let label: string;
    let sub: string | null = null;
    let end: React.ReactNode;
    if (r.kind === "quality") {
      label = r.option.label;
      sub = qualityHint(r.option.label, ar) || null;
      end = r.option.serverIndex === currentQualityIndex ? <Check size={s(14)} color={lit ? "#000" : "#fff"} strokeWidth={3} /> : null;
    } else if (r.kind === "toggle") {
      label = r.key === "subOn" ? (ar ? "عرض الترجمة" : "Show subtitles") : r.key === "subShade" ? (ar ? "تظليل الخلفية" : "Background shade") : ar ? "تخطي المشاهد غير المناسبة" : "Skip unsuitable scenes";
      const value = r.key === "subOn" ? settings.enabled : r.key === "subShade" ? settings.background : familyOn;
      end = <Toggle value={value} focused={lit} small />;
    } else {
      const isLang = r.key === "subLang";
      label = isLang ? (ar ? "لغة الترجمة" : "Language") : ar ? "حجم الخط" : "Text size";
      const value = isLang ? (language === "ar" ? "العربية" : "English") : `${SUBTITLE_SIZES[sizeIndex].percent}%`;
      const canDec = isLang || sizeIndex > 0;
      const canInc = isLang || sizeIndex < SUBTITLE_SIZES.length - 1;
      const tint = lit ? "#000" : "#fff";
      end = (
        <View style={[styles.stepper, lit && styles.stepperLit]}>
          <ChevronLeft size={s(12)} color={tint} strokeWidth={2.6} style={!canDec ? styles.off : undefined} />
          <Text style={[styles.stepValue, lit && styles.textLit]}>{value}</Text>
          <ChevronRight size={s(12)} color={tint} strokeWidth={2.6} style={!canInc ? styles.off : undefined} />
        </View>
      );
    }
    return (
      <View key={i} style={[styles.row, rowDir, lit && styles.rowLit, resting && styles.rowResting]}>
        <View style={[styles.labelCol, ar && styles.alignEnd]}>
          <Text numberOfLines={1} style={[styles.rowText, r.kind === "quality" && styles.qualityText, textAlign, lit && styles.textLit]}>
            {label}
          </Text>
          {!!sub && <Text style={[styles.sub, textAlign, lit && styles.subLit]}>{sub}</Text>}
        </View>
        <View style={styles.endSlot}>{end}</View>
      </View>
    );
  };

  const iconColumn = (
    <View style={styles.icons}>
      {sections.map((sec, i) => {
        const current = i === tab;
        const lit = current && !inOptions;
        return (
          <View key={sec.key} style={[styles.iconBtn, current && styles.iconBtnCurrent, lit && styles.iconBtnLit]}>
            <sec.Icon size={s(17)} color={lit ? "#000" : current ? "#fff" : "rgba(255,255,255,0.55)"} strokeWidth={2.2} />
          </View>
        );
      })}
    </View>
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View
        style={[
          styles.card,
          {
            opacity: appear,
            transform: [{ translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [-s(12), 0] }) }],
          },
        ]}
      >
        {iconColumn}
        <View style={styles.sep} />
        <Animated.View style={[styles.options, { opacity: swap }]}>
          <View style={[styles.titleRow, rowDir]}>
            <Text style={styles.title}>{section.title}</Text>
            {!inOptions && <Text style={styles.titleHint}>{ar ? "يمين للدخول" : "Right to enter"}</Text>}
          </View>
          {rows.map(renderRow)}
        </Animated.View>
      </Animated.View>
    </View>
  );
});

export default PlayerMenu;

// Under the top bar's settings button (bar padding s(32), button s(52)), which stays on screen.
const MENU_TOP = s(32) + s(52) + s(8);
// A background colour from the very first frame (fully transparent, but not "none"): on Android a
// view that only gets its background later can draw it with square corners (v262's highlight did).
const CLEAR = "rgba(255,255,255,0)";

const styles = StyleSheet.create({
  card: {
    position: "absolute",
    left: s(32),
    top: MENU_TOP,
    flexDirection: "row",
    backgroundColor: "rgba(20,20,22,0.96)",
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    padding: s(6),
  },
  rowRtl: { flexDirection: "row-reverse" },
  alignEnd: { alignItems: "flex-end" },
  textRight: { textAlign: "right" },
  // Same look as the app's buttons: glass when chosen, white with a black icon when highlighted.
  icons: { gap: s(4) },
  iconBtn: { width: s(38), height: s(38), borderRadius: s(10), alignItems: "center", justifyContent: "center", backgroundColor: CLEAR },
  iconBtnCurrent: { backgroundColor: button.rest },
  iconBtnLit: { backgroundColor: button.focused },
  sep: { width: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.12)", marginHorizontal: s(6), marginVertical: s(2) },
  options: { width: s(214) },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: s(9), height: s(26) },
  title: { color: "#fff", fontSize: fs(12), fontFamily: font.bold, includeFontPadding: false },
  titleHint: { color: colors.textMuted, fontSize: fs(10), fontFamily: font.regular, includeFontPadding: false },
  row: {
    minHeight: s(34),
    paddingVertical: s(4),
    borderRadius: s(9),
    paddingHorizontal: s(9),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: s(8),
    marginTop: s(2),
    backgroundColor: CLEAR,
  },
  rowLit: { backgroundColor: button.focused },
  rowResting: { backgroundColor: "rgba(255,255,255,0.07)" },
  labelCol: { flex: 1, justifyContent: "center" },
  rowText: { color: "rgba(255,255,255,0.92)", fontSize: fs(12.5), fontFamily: font.regular, includeFontPadding: false },
  qualityText: { fontFamily: font.semiBold, fontSize: fs(13) },
  textLit: { color: "#000" },
  sub: { color: colors.textMuted, fontSize: fs(10), fontFamily: font.regular, marginTop: s(1), includeFontPadding: false },
  subLit: { color: "rgba(0,0,0,0.55)" },
  endSlot: { minWidth: s(16), alignItems: "center", justifyContent: "center" },
  stepper: { flexDirection: "row", alignItems: "center", gap: s(2), height: s(24), paddingHorizontal: s(4), borderRadius: s(7), backgroundColor: "rgba(255,255,255,0.1)" },
  stepperLit: { backgroundColor: "rgba(0,0,0,0.08)" },
  stepValue: { color: "#fff", fontSize: fs(11.5), fontFamily: font.semiBold, minWidth: s(48), textAlign: "center", includeFontPadding: false },
  off: { opacity: 0.3 },
});
