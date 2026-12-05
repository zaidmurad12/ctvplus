import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, NativeEventEmitter, NativeModules, StyleSheet, Text, View, findNodeHandle } from "react-native";
import { Check, ChevronLeft, ChevronRight, MonitorPlay, ShieldCheck, Subtitles, SlidersHorizontal } from "lucide-react-native";
import Focusable from "./Focusable";
import { button, colors, font } from "../theme";
import { s, fs } from "../scale";
import type { Lang } from "../i18n";
import { SUBTITLE_SIZES, type SubtitleSettings } from "../subtitleSettings";

// v257: the player's one settings menu - quality, subtitles and family viewing used to be three
// separate buttons with two separate panels. It drops down from the player's settings button.
//
// Navigation is ordinary Android focus (the player turns its own key capture off while this is
// open), but every move is pinned with explicit nextFocus* handles: the menu is a list of LINES,
// each line one or more focusable items. Up/down go to the line above/below (same column, clamped),
// left/right walk a line's items, and every edge points back at the item itself so focus can never
// fall out of the menu onto the video. Back closes it (the player's back handler).

export interface QualityOption {
  serverIndex: number;
  label: string;
}

interface Props {
  lang: Lang;
  settings: SubtitleSettings;
  onChangeSettings: (settings: SubtitleSettings) => void;
  // Empty for a YouTube-sourced video (no servers of our own): the quality section is left out.
  qualityOptions: QualityOption[];
  currentQualityIndex: number;
  onSelectQuality: (serverIndex: number) => void;
  // Only titles whose source marks scenes get the family-viewing section.
  familyAvailable: boolean;
  familyOn: boolean;
  onToggleFamily: () => void;
  // Called on focus changes inside the menu so the player keeps its controls awake.
  onActivity?: () => void;
}

type LineKey = "quality" | "subOn" | "subLang" | "subShade" | "subSize" | "family";

function retryFocus(getNode: () => View | null, attempts = 6, firstDelay = 50, step = 150): () => void {
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const tryFocus = () => {
    attempt += 1;
    (getNode() as any)?.focus?.();
    if (attempt < attempts) timer = setTimeout(tryFocus, attempt * step);
  };
  timer = setTimeout(tryFocus, firstDelay);
  return () => {
    if (timer) clearTimeout(timer);
  };
}

export default function PlayerMenu({
  lang,
  settings,
  onChangeSettings,
  qualityOptions,
  currentQualityIndex,
  onSelectQuality,
  familyAvailable,
  familyOn,
  onToggleFamily,
  onActivity,
}: Props) {
  const ar = lang === "ar";

  // Drops in: a short fade plus a small slide down from the settings button.
  const appear = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(appear, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [appear]);

  // The lines, top to bottom, and how many items each holds.
  const lines = useMemo(() => {
    const list: { key: LineKey; count: number }[] = [];
    if (qualityOptions.length) list.push({ key: "quality", count: qualityOptions.length });
    list.push({ key: "subOn", count: 1 }, { key: "subLang", count: 2 }, { key: "subShade", count: 1 }, { key: "subSize", count: 1 });
    if (familyAvailable) list.push({ key: "family", count: 1 });
    return list;
  }, [qualityOptions.length, familyAvailable]);

  const nodes = useRef<Record<string, View | null>>({});
  const refFor = (line: LineKey, i: number) => (node: View | null) => {
    nodes.current[`${line}:${i}`] = node;
  };
  // Handles exist only after mount; resolved twice (now and once layout has settled).
  const [bump, setBump] = useState(0);
  useEffect(() => {
    setBump(1);
    const timer = setTimeout(() => setBump(2), 300);
    return () => clearTimeout(timer);
  }, [lines]);
  const handle = (line: LineKey, i: number) => {
    const node = nodes.current[`${line}:${i}`];
    return node ? findNodeHandle(node) ?? undefined : undefined;
  };
  const nav = useMemo(() => {
    const map: Record<string, { up?: number; down?: number; left?: number; right?: number }> = {};
    lines.forEach((line, li) => {
      for (let i = 0; i < line.count; i++) {
        const self = handle(line.key, i);
        const prev = lines[li - 1];
        const next = lines[li + 1];
        map[`${line.key}:${i}`] = {
          up: prev ? handle(prev.key, Math.min(i, prev.count - 1)) : self,
          down: next ? handle(next.key, Math.min(i, next.count - 1)) : self,
          left: i > 0 ? handle(line.key, i - 1) : self,
          right: i < line.count - 1 ? handle(line.key, i + 1) : self,
        };
      }
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recomputed when handles are (re)resolved
  }, [bump, lines]);
  const navOf = (line: LineKey, i: number) => {
    const n = nav[`${line}:${i}`] ?? {};
    return { nextFocusUp: n.up, nextFocusDown: n.down, nextFocusLeft: n.left, nextFocusRight: n.right };
  };

  // Focus lands on the current quality (or the first subtitle line) as the menu opens.
  const firstLine = lines[0];
  const firstIndex = firstLine.key === "quality" ? Math.max(0, qualityOptions.findIndex((o) => o.serverIndex === currentQualityIndex)) : 0;
  useEffect(() => retryFocus(() => nodes.current[`${firstLine.key}:${firstIndex}`] ?? null), [firstLine.key, firstIndex]);

  const sizeIndex = Math.max(0, SUBTITLE_SIZES.findIndex((sz) => sz.key === settings.size));
  const setSize = (direction: "left" | "right") => {
    const next = Math.max(0, Math.min(SUBTITLE_SIZES.length - 1, sizeIndex + (direction === "right" ? 1 : -1)));
    if (next !== sizeIndex) onChangeSettings({ ...settings, size: SUBTITLE_SIZES[next].key });
  };
  const language = settings.language ?? "ar";

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <Animated.View
        style={[
          styles.card,
          { opacity: appear, transform: [{ translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [-s(12), 0] }) }] },
        ]}
      >
        <View style={styles.header}>
          <SlidersHorizontal size={s(17)} color="#fff" strokeWidth={2.2} />
          <Text style={styles.headerText}>{ar ? "إعدادات التشغيل" : "Playback settings"}</Text>
        </View>

        {qualityOptions.length > 0 && (
          <Section Icon={MonitorPlay} title={ar ? "جودة الصورة" : "Quality"}>
            <View style={styles.chips}>
              {qualityOptions.map((option, i) => (
                <Chip
                  key={option.serverIndex}
                  ref={refFor("quality", i)}
                  {...navOf("quality", i)}
                  label={option.label}
                  selected={option.serverIndex === currentQualityIndex}
                  showCheck
                  onPress={() => onSelectQuality(option.serverIndex)}
                  onFocus={onActivity}
                />
              ))}
            </View>
          </Section>
        )}

        <Section Icon={Subtitles} title={ar ? "الترجمة" : "Subtitles"} divider={qualityOptions.length > 0}>
          <ToggleRow
            ref={refFor("subOn", 0)}
            {...navOf("subOn", 0)}
            label={ar ? "عرض الترجمة" : "Show subtitles"}
            value={settings.enabled}
            onChange={(v) => onChangeSettings({ ...settings, enabled: v })}
            onFocus={onActivity}
          />
          <View style={styles.chips}>
            {([
              { key: "ar", label: "العربية" },
              { key: "en", label: "English" },
            ] as const).map((o, i) => (
              <Chip
                key={o.key}
                ref={refFor("subLang", i)}
                {...navOf("subLang", i)}
                label={o.label}
                selected={language === o.key}
                onPress={() => onChangeSettings({ ...settings, language: o.key })}
                onFocus={onActivity}
              />
            ))}
          </View>
          <ToggleRow
            ref={refFor("subShade", 0)}
            {...navOf("subShade", 0)}
            label={ar ? "تظليل خلف الترجمة" : "Shade behind subtitles"}
            value={settings.background}
            onChange={(v) => onChangeSettings({ ...settings, background: v })}
            onFocus={onActivity}
          />
          <StepperRow
            ref={refFor("subSize", 0)}
            {...navOf("subSize", 0)}
            label={ar ? "حجم الخط" : "Text size"}
            value={`${SUBTITLE_SIZES[sizeIndex].percent}%`}
            canDecrease={sizeIndex > 0}
            canIncrease={sizeIndex < SUBTITLE_SIZES.length - 1}
            onStep={setSize}
            onFocus={onActivity}
          />
        </Section>

        {familyAvailable && (
          <Section Icon={ShieldCheck} title={ar ? "المشاهدة العائلية" : "Family viewing"} divider>
            <ToggleRow
              ref={refFor("family", 0)}
              {...navOf("family", 0)}
              label={ar ? "تخطي المشاهد غير المناسبة" : "Skip unsuitable scenes"}
              value={familyOn}
              onChange={() => onToggleFamily()}
              onFocus={onActivity}
            />
          </Section>
        )}
      </Animated.View>
    </View>
  );
}

function Section({ Icon, title, divider, children }: { Icon: typeof Subtitles; title: string; divider?: boolean; children: React.ReactNode }) {
  return (
    <View style={[styles.section, divider && styles.sectionDivider]}>
      <View style={styles.sectionTitleRow}>
        <Icon size={s(14)} color={colors.textMuted} strokeWidth={2.2} />
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

interface NavProps {
  nextFocusUp?: number;
  nextFocusDown?: number;
  nextFocusLeft?: number;
  nextFocusRight?: number;
  onFocus?: () => void;
}

// One option of a choice (a quality, a subtitle language): white when focused, a lighter fill when
// it is the chosen one.
const Chip = React.forwardRef<View, NavProps & { label: string; selected: boolean; showCheck?: boolean; onPress: () => void }>(function Chip(
  { label, selected, showCheck, onPress, onFocus, ...nav },
  ref
) {
  return (
    <View style={styles.chipWrap}>
      <Focusable ref={ref} {...nav} onPress={onPress} onFocusChange={(f) => f && onFocus?.()} style={styles.chipTouch} scaleTo={1} focusRadius={s(10)} clipFocusOverflow>
        {(focused: boolean) => (
          <View style={[styles.chip, selected && styles.chipSelected, focused && styles.chipFocused]}>
            {showCheck && selected && <Check size={s(13)} color={focused ? "#000" : "#fff"} strokeWidth={3} />}
            <Text numberOfLines={1} style={[styles.chipText, selected && styles.chipTextSelected, focused && styles.chipTextFocused]}>
              {label}
            </Text>
          </View>
        )}
      </Focusable>
    </View>
  );
});

// A whole-width row with a switch at its end - the row itself is the press target.
const ToggleRow = React.forwardRef<View, NavProps & { label: string; value: boolean; onChange: (v: boolean) => void }>(function ToggleRow(
  { label, value, onChange, onFocus, ...nav },
  ref
) {
  return (
    <Focusable ref={ref} {...nav} onPress={() => onChange(!value)} onFocusChange={(f) => f && onFocus?.()} style={styles.rowTouch} scaleTo={1} focusRadius={s(10)} clipFocusOverflow>
      {(focused: boolean) => (
        <View style={[styles.row, focused && styles.rowFocused]}>
          <Text style={[styles.rowText, focused && styles.rowTextFocused]}>{label}</Text>
          <View style={[styles.switchTrack, value && styles.switchTrackOn, focused && (value ? styles.switchTrackOnFocused : styles.switchTrackOffFocused)]}>
            <View style={[styles.switchKnob, value && styles.switchKnobOn, focused && value && styles.switchKnobOnFocused]} />
          </View>
        </View>
      )}
    </Focusable>
  );
});

// A row whose value changes with LEFT/RIGHT while it is focused (captured natively, like the
// player's own seek keys) - no separate +/- buttons to reach.
const StepperRow = React.forwardRef<
  View,
  NavProps & { label: string; value: string; canDecrease: boolean; canIncrease: boolean; onStep: (direction: "left" | "right") => void }
>(function StepperRow({ label, value, canDecrease, canIncrease, onStep, onFocus, ...nav }, ref) {
  const [focused, setFocused] = useState(false);
  const onStepRef = useRef(onStep);
  onStepRef.current = onStep;
  useEffect(() => {
    if (!focused) return;
    const { KeyEventBridge } = NativeModules;
    KeyEventBridge?.setLeftRightSeekActive(true);
    const sub = new NativeEventEmitter(KeyEventBridge).addListener("onSeekKey", (event: any) => {
      const { direction, action } = event as { direction: "left" | "right"; action: "down" | "up" };
      if (action === "down") onStepRef.current(direction);
    });
    return () => {
      sub.remove();
      KeyEventBridge?.setLeftRightSeekActive(false);
    };
  }, [focused]);
  return (
    <Focusable
      ref={ref}
      {...nav}
      onFocusChange={(f) => {
        setFocused(f);
        if (f) onFocus?.();
      }}
      style={styles.rowTouch}
      scaleTo={1}
      focusRadius={s(10)}
      clipFocusOverflow
    >
      {(isFocused: boolean) => {
        const tint = isFocused ? "#000" : "#fff";
        return (
          <View style={[styles.row, isFocused && styles.rowFocused]}>
            <Text style={[styles.rowText, isFocused && styles.rowTextFocused]}>{label}</Text>
            <View style={styles.stepper}>
              <ChevronLeft size={s(16)} color={tint} strokeWidth={2.6} style={!canDecrease ? styles.stepperOff : undefined} />
              <Text style={[styles.stepperValue, isFocused && styles.rowTextFocused]}>{value}</Text>
              <ChevronRight size={s(16)} color={tint} strokeWidth={2.6} style={!canIncrease ? styles.stepperOff : undefined} />
            </View>
          </View>
        );
      }}
    </Focusable>
  );
});

const styles = StyleSheet.create({
  // Under the settings button at the top-left of the player.
  wrap: { position: "absolute", left: s(32), top: s(100) },
  card: {
    width: s(380),
    backgroundColor: "rgba(16,16,18,0.94)",
    borderRadius: s(18),
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    paddingHorizontal: s(14),
    paddingTop: s(14),
    paddingBottom: s(8),
  },
  header: { flexDirection: "row", alignItems: "center", gap: s(9), paddingHorizontal: s(6), paddingBottom: s(10) },
  headerText: { color: "#fff", fontSize: fs(16), fontFamily: font.bold },
  section: { paddingVertical: s(8) },
  sectionDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.14)" },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", gap: s(7), paddingHorizontal: s(6), marginBottom: s(6) },
  sectionTitle: { color: colors.textMuted, fontSize: fs(12), fontFamily: font.semiBold, letterSpacing: 0.3 },
  sectionBody: { gap: s(4) },
  chips: { flexDirection: "row", gap: s(6), backgroundColor: "rgba(255,255,255,0.05)", borderRadius: s(12), padding: s(4) },
  chipWrap: { flex: 1 },
  chipTouch: { width: "100%" },
  chip: { height: s(36), borderRadius: s(9), flexDirection: "row", alignItems: "center", justifyContent: "center", gap: s(5) },
  chipSelected: { backgroundColor: button.selected },
  chipFocused: { backgroundColor: button.focused },
  chipText: { color: colors.textSecondary, fontSize: fs(13), fontFamily: font.regular, includeFontPadding: false },
  chipTextSelected: { color: "#fff", fontFamily: font.semiBold },
  chipTextFocused: { color: "#000" },
  rowTouch: { width: "100%" },
  row: {
    height: s(42),
    borderRadius: s(10),
    paddingHorizontal: s(12),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  rowFocused: { backgroundColor: button.focused },
  rowText: { color: "#fff", fontSize: fs(13.5), fontFamily: font.regular, includeFontPadding: false },
  rowTextFocused: { color: "#000" },
  switchTrack: { width: s(38), height: s(22), borderRadius: s(11), padding: s(3), backgroundColor: "rgba(255,255,255,0.2)", justifyContent: "center" },
  switchTrackOn: { backgroundColor: "#fff" },
  switchTrackOnFocused: { backgroundColor: "#000" },
  switchTrackOffFocused: { backgroundColor: "rgba(0,0,0,0.18)" },
  switchKnob: { width: s(16), height: s(16), borderRadius: s(8), backgroundColor: "#fff", alignSelf: "flex-start" },
  switchKnobOn: { backgroundColor: "#000", alignSelf: "flex-end" },
  switchKnobOnFocused: { backgroundColor: "#fff" },
  stepper: { flexDirection: "row", alignItems: "center", gap: s(6) },
  stepperOff: { opacity: 0.3 },
  stepperValue: { color: "#fff", fontSize: fs(13.5), fontFamily: font.semiBold, minWidth: s(44), textAlign: "center", includeFontPadding: false },
});
