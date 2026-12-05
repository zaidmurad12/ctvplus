import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Animated, Easing, NativeEventEmitter, NativeModules, StyleSheet, Text, View } from "react-native";
import { Check, ChevronLeft, ChevronRight, MonitorPlay, Scissors, Subtitles } from "lucide-react-native";
import { colors, font } from "../theme";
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
  // The icons sit on the left in English and on the right in Arabic: the arrow that goes from the
  // icons into the options follows that.
  const intoOptions: "left" | "right" = ar ? "left" : "right";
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

  const rowDir = ar ? styles.rowRtl : null;
  const renderRow = (r: Row, i: number) => {
    const lit = inOptions && i === safeRow;
    // Where the cursor rests while the icons are active - a faint mark, not the white fill.
    const resting = !inOptions && i === safeRow;
    let content: React.ReactNode;
    if (r.kind === "quality") {
      const selected = r.option.serverIndex === currentQualityIndex;
      const hint = qualityHint(r.option.label, ar);
      content = (
        <>
          <View style={[styles.inline, rowDir]}>
            <Text style={[styles.rowText, styles.qualityText, lit && styles.textLit]}>{r.option.label}</Text>
            {!!hint && <Text style={[styles.hint, lit && styles.hintLit]}>{hint}</Text>}
          </View>
          <View style={styles.checkSlot}>{selected && <Check size={s(16)} color={lit ? "#000" : "#fff"} strokeWidth={3} />}</View>
        </>
      );
    } else if (r.kind === "toggle") {
      const label =
        r.key === "subOn" ? (ar ? "عرض الترجمة" : "Subtitles") : r.key === "subShade" ? (ar ? "التظليل" : "Background") : ar ? "تخطي المشاهد" : "Skip scenes";
      const value = r.key === "subOn" ? settings.enabled : r.key === "subShade" ? settings.background : familyOn;
      content = (
        <>
          <Text style={[styles.rowText, lit && styles.textLit]}>{label}</Text>
          <Toggle value={value} focused={lit} />
        </>
      );
    } else {
      const isLang = r.key === "subLang";
      const label = isLang ? (ar ? "اللغة" : "Language") : ar ? "الحجم" : "Size";
      const value = isLang ? (language === "ar" ? "العربية" : "English") : `${SUBTITLE_SIZES[sizeIndex].percent}%`;
      const canDec = isLang || sizeIndex > 0;
      const canInc = isLang || sizeIndex < SUBTITLE_SIZES.length - 1;
      const tint = lit ? "#000" : "#fff";
      content = (
        <>
          <Text style={[styles.rowText, lit && styles.textLit]}>{label}</Text>
          <View style={styles.inline}>
            <ChevronLeft size={s(14)} color={tint} strokeWidth={2.6} style={!canDec ? styles.off : undefined} />
            <Text style={[styles.stepValue, lit && styles.textLit]}>{value}</Text>
            <ChevronRight size={s(14)} color={tint} strokeWidth={2.6} style={!canInc ? styles.off : undefined} />
          </View>
        </>
      );
    }
    return (
      <View key={i} style={[styles.row, rowDir, lit && styles.rowLit, resting && styles.rowResting]}>
        {content}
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
            <sec.Icon size={s(19)} color={lit ? "#000" : current ? "#fff" : "rgba(255,255,255,0.6)"} strokeWidth={2.2} />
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
          ar ? styles.rowRtl : null,
          {
            opacity: appear,
            transform: [{ translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [-s(12), 0] }) }],
          },
        ]}
      >
        {iconColumn}
        <View style={styles.sep} />
        <Animated.View style={[styles.options, { opacity: swap }]}>
          <Text style={[styles.title, ar && styles.titleRtl]}>{section.title}</Text>
          {rows.map(renderRow)}
        </Animated.View>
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
    flexDirection: "row",
    backgroundColor: "rgba(20,20,22,0.96)",
    borderRadius: s(18),
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    padding: s(8),
  },
  rowRtl: { flexDirection: "row-reverse" },
  icons: { gap: s(6) },
  iconBtn: { width: s(44), height: s(44), borderRadius: s(12), alignItems: "center", justifyContent: "center" },
  iconBtnCurrent: { backgroundColor: "rgba(255,255,255,0.12)" },
  iconBtnLit: { backgroundColor: "#fff" },
  sep: { width: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.12)", marginHorizontal: s(8), marginVertical: s(4) },
  options: { width: s(236) },
  title: { color: colors.textMuted, fontSize: fs(12), fontFamily: font.semiBold, letterSpacing: 0.3, paddingHorizontal: s(10), paddingTop: s(4), paddingBottom: s(6), includeFontPadding: false },
  titleRtl: { textAlign: "right" },
  row: { height: s(40), borderRadius: s(10), paddingHorizontal: s(10), flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: s(2) },
  rowLit: { backgroundColor: "#fff" },
  rowResting: { backgroundColor: "rgba(255,255,255,0.07)" },
  inline: { flexDirection: "row", alignItems: "center", gap: s(8) },
  rowText: { color: "rgba(255,255,255,0.92)", fontSize: fs(13.5), fontFamily: font.regular, includeFontPadding: false },
  textLit: { color: "#000" },
  qualityText: { fontFamily: font.semiBold, fontSize: fs(14.5) },
  hint: { color: colors.textMuted, fontSize: fs(11), fontFamily: font.regular, includeFontPadding: false },
  hintLit: { color: "rgba(0,0,0,0.55)" },
  checkSlot: { width: s(18), alignItems: "center" },
  stepValue: { color: "#fff", fontSize: fs(13), fontFamily: font.semiBold, minWidth: s(54), textAlign: "center", includeFontPadding: false },
  off: { opacity: 0.3 },
});
