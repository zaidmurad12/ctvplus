import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, NativeEventEmitter, NativeModules, ScrollView, StyleSheet, Text, View, findNodeHandle } from "react-native";
import { Check, ChevronLeft, ChevronRight, MonitorPlay, ShieldCheck, Subtitles } from "lucide-react-native";
import LinearGradient from "react-native-linear-gradient";
import Focusable from "./Focusable";
import { colors, font } from "../theme";
import { s, fs } from "../scale";
import type { Lang } from "../i18n";
import { SUBTITLE_SIZES, type SubtitleSettings } from "../subtitleSettings";

// v258: the player's settings as a side panel (Apple TV style) - one vertical list, grouped under
// section titles. Every row is a full-width line, so navigation is just UP/DOWN (v257's grid of
// chips needed left/right between items and was hard to move through). Each row pins its
// nextFocus* handles: up/down to its neighbours, left/right (and the two ends) back to itself, so
// focus can never fall out of the panel onto the video. Back closes it (the player's back handler).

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

const PANEL_W = s(400);

function qualityHint(label: string, ar: boolean): string {
  if (label === "4K") return "Ultra HD";
  const n = parseInt(label, 10);
  if (n >= 1080) return "Full HD";
  if (n >= 720) return "HD";
  if (n > 0) return ar ? "جودة عادية" : "SD";
  return "";
}

function retryFocus(getNode: () => View | null, attempts = 6, firstDelay = 60, step = 150): () => void {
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

  // Slides in from the side edge with a fade.
  const appear = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(appear, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [appear]);

  // Row order, top to bottom - the focus chain follows it.
  const rowKeys: string[] = [
    ...qualityOptions.map((o) => `q${o.serverIndex}`),
    "subOn",
    "subLang",
    "subShade",
    "subSize",
    ...(familyAvailable ? ["family"] : []),
  ];
  const nodes = useRef<Record<string, View | null>>({});
  const refFor = (key: string) => (node: View | null) => {
    nodes.current[key] = node;
  };
  // Handles exist only after mount: resolve them once now and once more after layout settles.
  const [, setBump] = useState(0);
  const rowsSig = rowKeys.join(",");
  useEffect(() => {
    setBump((b) => b + 1);
    const timer = setTimeout(() => setBump((b) => b + 1), 300);
    return () => clearTimeout(timer);
  }, [rowsSig]);
  const handleOf = (key: string | undefined) => {
    const node = key ? nodes.current[key] : null;
    return node ? findNodeHandle(node) ?? undefined : undefined;
  };
  const navOf = (key: string) => {
    const i = rowKeys.indexOf(key);
    const self = handleOf(key);
    return {
      nextFocusUp: i > 0 ? handleOf(rowKeys[i - 1]) : self,
      nextFocusDown: i < rowKeys.length - 1 ? handleOf(rowKeys[i + 1]) : self,
      nextFocusLeft: self,
      nextFocusRight: self,
    };
  };

  // Focus lands on the quality now playing (or the first subtitle row) as the panel opens.
  const firstKey = qualityOptions.some((o) => o.serverIndex === currentQualityIndex) ? `q${currentQualityIndex}` : rowKeys[0];
  useEffect(() => retryFocus(() => nodes.current[firstKey] ?? null), [firstKey]);

  const sizeIndex = Math.max(0, SUBTITLE_SIZES.findIndex((sz) => sz.key === settings.size));
  const stepSize = (direction: "left" | "right") => {
    const next = Math.max(0, Math.min(SUBTITLE_SIZES.length - 1, sizeIndex + (direction === "right" ? 1 : -1)));
    if (next !== sizeIndex) onChangeSettings({ ...settings, size: SUBTITLE_SIZES[next].key });
  };
  const language = settings.language ?? "ar";
  const toggleLanguage = () => onChangeSettings({ ...settings, language: language === "ar" ? "en" : "ar" });

  const slide = appear.interpolate({ inputRange: [0, 1], outputRange: [-s(40), 0] });
  const rowDir = ar ? styles.rowRtl : null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* Dims the video a little so the panel reads as on top of it. */}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: appear }]} pointerEvents="none">
        <LinearGradient
          colors={["rgba(0,0,0,0.72)", "rgba(0,0,0,0.35)", "transparent"]}
          locations={[0, 0.45, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Animated.View style={[styles.panel, { opacity: appear, transform: [{ translateX: slide }] }]}>
        <View style={[styles.header, ar && styles.alignEnd]}>
          <Text style={styles.headerTitle}>{ar ? "إعدادات التشغيل" : "Playback settings"}</Text>
          <Text style={styles.headerHint}>{ar ? "اضغط رجوع للإغلاق" : "Press Back to close"}</Text>
        </View>

        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {qualityOptions.length > 0 && (
            <>
              <SectionTitle Icon={MonitorPlay} title={ar ? "جودة الصورة" : "Picture quality"} ar={ar} />
              {qualityOptions.map((option) => {
                const key = `q${option.serverIndex}`;
                const selected = option.serverIndex === currentQualityIndex;
                const hint = qualityHint(option.label, ar);
                return (
                  <MenuRow key={key} ref={refFor(key)} {...navOf(key)} onPress={() => onSelectQuality(option.serverIndex)} onFocus={onActivity}>
                    {(focused) => (
                      <View style={[styles.rowInner, rowDir]}>
                        <View style={[styles.qualityLabel, rowDir]}>
                          <Text style={[styles.rowText, styles.qualityText, focused && styles.textFocused]}>{option.label}</Text>
                          {!!hint && (
                            <View style={[styles.hintBadge, focused && styles.hintBadgeFocused]}>
                              <Text style={[styles.hintText, focused && styles.hintTextFocused]}>{hint}</Text>
                            </View>
                          )}
                        </View>
                        <View style={styles.checkSlot}>
                          {selected && <Check size={s(19)} color={focused ? "#000" : "#fff"} strokeWidth={3} />}
                        </View>
                      </View>
                    )}
                  </MenuRow>
                );
              })}
            </>
          )}

          <SectionTitle Icon={Subtitles} title={ar ? "الترجمة" : "Subtitles"} ar={ar} spaced={qualityOptions.length > 0} />
          <MenuRow ref={refFor("subOn")} {...navOf("subOn")} onPress={() => onChangeSettings({ ...settings, enabled: !settings.enabled })} onFocus={onActivity}>
            {(focused) => (
              <View style={[styles.rowInner, rowDir]}>
                <Text style={[styles.rowText, focused && styles.textFocused]}>{ar ? "عرض الترجمة" : "Show subtitles"}</Text>
                <Switch value={settings.enabled} focused={focused} />
              </View>
            )}
          </MenuRow>
          <StepperRow
            ref={refFor("subLang")}
            {...navOf("subLang")}
            ar={ar}
            label={ar ? "لغة الترجمة" : "Language"}
            value={language === "ar" ? "العربية" : "English"}
            canDecrease
            canIncrease
            onStep={toggleLanguage}
            onPress={toggleLanguage}
            onFocus={onActivity}
          />
          <MenuRow ref={refFor("subShade")} {...navOf("subShade")} onPress={() => onChangeSettings({ ...settings, background: !settings.background })} onFocus={onActivity}>
            {(focused) => (
              <View style={[styles.rowInner, rowDir]}>
                <Text style={[styles.rowText, focused && styles.textFocused]}>{ar ? "تظليل خلف الترجمة" : "Background shade"}</Text>
                <Switch value={settings.background} focused={focused} />
              </View>
            )}
          </MenuRow>
          <StepperRow
            ref={refFor("subSize")}
            {...navOf("subSize")}
            ar={ar}
            label={ar ? "حجم الخط" : "Text size"}
            value={`${SUBTITLE_SIZES[sizeIndex].percent}%`}
            canDecrease={sizeIndex > 0}
            canIncrease={sizeIndex < SUBTITLE_SIZES.length - 1}
            onStep={stepSize}
            onFocus={onActivity}
          />

          {familyAvailable && (
            <>
              <SectionTitle Icon={ShieldCheck} title={ar ? "المشاهدة العائلية" : "Family viewing"} ar={ar} spaced />
              <MenuRow ref={refFor("family")} {...navOf("family")} onPress={onToggleFamily} onFocus={onActivity}>
                {(focused) => (
                  <View style={[styles.rowInner, rowDir]}>
                    <Text style={[styles.rowText, focused && styles.textFocused]}>{ar ? "تخطي المشاهد غير المناسبة" : "Skip unsuitable scenes"}</Text>
                    <Switch value={familyOn} focused={focused} />
                  </View>
                )}
              </MenuRow>
            </>
          )}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

function SectionTitle({ Icon, title, ar, spaced }: { Icon: typeof Subtitles; title: string; ar: boolean; spaced?: boolean }) {
  return (
    <View style={[styles.sectionTitleRow, ar && styles.rowRtl, spaced && styles.sectionSpaced]}>
      <Icon size={s(15)} color={colors.textMuted} strokeWidth={2.2} />
      <Text style={styles.sectionTitle}>{title}</Text>
    </View>
  );
}

function Switch({ value, focused }: { value: boolean; focused: boolean }) {
  return (
    <View style={[styles.switchTrack, value && styles.switchTrackOn, focused && (value ? styles.switchTrackOnFocused : styles.switchTrackOffFocused)]}>
      <View style={[styles.switchKnob, value && styles.switchKnobOn, focused && value && styles.switchKnobOnFocused]} />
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

// One full-width line of the list: transparent at rest, white when focused.
const MenuRow = React.forwardRef<View, NavProps & { onPress?: () => void; onFocusChange?: (f: boolean) => void; children: (focused: boolean) => React.ReactNode }>(
  function MenuRow({ onPress, onFocus, onFocusChange, children, ...nav }, ref) {
    return (
      <Focusable
        ref={ref}
        {...nav}
        onPress={onPress}
        onFocusChange={(f) => {
          onFocusChange?.(f);
          if (f) onFocus?.();
        }}
        style={styles.rowTouch}
        scaleTo={1}
        focusRadius={s(12)}
        clipFocusOverflow
      >
        {(focused: boolean) => <View style={[styles.row, focused && styles.rowFocused]}>{children(focused)}</View>}
      </Focusable>
    );
  }
);

// A row whose value changes with LEFT/RIGHT while it is focused (captured natively, like the
// player's own seek keys) - no separate +/- buttons to reach.
const StepperRow = React.forwardRef<
  View,
  NavProps & {
    ar: boolean;
    label: string;
    value: string;
    canDecrease: boolean;
    canIncrease: boolean;
    onStep: (direction: "left" | "right") => void;
    onPress?: () => void;
  }
>(function StepperRow({ ar, label, value, canDecrease, canIncrease, onStep, onPress, ...nav }, ref) {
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
    <MenuRow ref={ref} {...nav} onPress={onPress} onFocusChange={setFocused}>
      {(isFocused) => {
        const tint = isFocused ? "#000" : "#fff";
        return (
          <View style={[styles.rowInner, ar && styles.rowRtl]}>
            <Text style={[styles.rowText, isFocused && styles.textFocused]}>{label}</Text>
            <View style={styles.stepper}>
              <ChevronLeft size={s(17)} color={tint} strokeWidth={2.6} style={!canDecrease ? styles.stepperOff : undefined} />
              <Text style={[styles.stepperValue, isFocused && styles.textFocused]}>{value}</Text>
              <ChevronRight size={s(17)} color={tint} strokeWidth={2.6} style={!canIncrease ? styles.stepperOff : undefined} />
            </View>
          </View>
        );
      }}
    </MenuRow>
  );
});

const styles = StyleSheet.create({
  // Full-height panel at the screen's left edge, under the settings button.
  panel: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: PANEL_W,
    backgroundColor: "rgba(18,18,20,0.97)",
    borderRightWidth: 1,
    borderRightColor: "rgba(255,255,255,0.07)",
    paddingTop: s(36),
  },
  header: { paddingHorizontal: s(30), paddingBottom: s(16), gap: s(4) },
  alignEnd: { alignItems: "flex-end" },
  headerTitle: { color: "#fff", fontSize: fs(22), fontFamily: font.bold, includeFontPadding: false },
  headerHint: { color: colors.textMuted, fontSize: fs(12.5), fontFamily: font.regular, includeFontPadding: false },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: s(16), paddingBottom: s(36) },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", gap: s(8), paddingHorizontal: s(14), marginBottom: s(6), marginTop: s(4) },
  sectionSpaced: { marginTop: s(20) },
  sectionTitle: { color: colors.textMuted, fontSize: fs(13), fontFamily: font.semiBold, letterSpacing: 0.3, includeFontPadding: false },
  rowRtl: { flexDirection: "row-reverse" },
  rowTouch: { width: "100%", marginBottom: s(3) },
  row: { height: s(50), borderRadius: s(12), paddingHorizontal: s(14), justifyContent: "center" },
  rowFocused: { backgroundColor: "#fff" },
  rowInner: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  rowText: { color: "#fff", fontSize: fs(15), fontFamily: font.regular, includeFontPadding: false },
  textFocused: { color: "#000" },
  qualityLabel: { flexDirection: "row", alignItems: "center", gap: s(10) },
  qualityText: { fontFamily: font.semiBold, fontSize: fs(16) },
  hintBadge: { borderWidth: 1, borderColor: "rgba(255,255,255,0.35)", borderRadius: s(5), paddingHorizontal: s(6), paddingVertical: s(1) },
  hintBadgeFocused: { borderColor: "rgba(0,0,0,0.45)" },
  hintText: { color: "rgba(255,255,255,0.75)", fontSize: fs(10.5), fontFamily: font.semiBold, includeFontPadding: false },
  hintTextFocused: { color: "#000" },
  checkSlot: { width: s(22), alignItems: "center" },
  switchTrack: { width: s(42), height: s(24), borderRadius: s(12), padding: s(3), backgroundColor: "rgba(255,255,255,0.2)", justifyContent: "center" },
  switchTrackOn: { backgroundColor: "#34C759" },
  switchTrackOnFocused: { backgroundColor: "#34C759" },
  switchTrackOffFocused: { backgroundColor: "rgba(0,0,0,0.18)" },
  switchKnob: { width: s(18), height: s(18), borderRadius: s(9), backgroundColor: "#fff", alignSelf: "flex-start" },
  switchKnobOn: { alignSelf: "flex-end" },
  switchKnobOnFocused: { backgroundColor: "#fff" },
  stepper: { flexDirection: "row", alignItems: "center", gap: s(6) },
  stepperOff: { opacity: 0.3 },
  stepperValue: { color: "#fff", fontSize: fs(14.5), fontFamily: font.semiBold, minWidth: s(60), textAlign: "center", includeFontPadding: false },
});
