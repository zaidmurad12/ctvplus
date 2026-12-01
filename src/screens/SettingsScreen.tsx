import React, { useEffect, useRef, useState } from "react";
import { View, Text, Image, ScrollView, StyleSheet, findNodeHandle, NativeEventEmitter, NativeModules, Linking, ActivityIndicator } from "react-native";
import { Check, Settings as SettingsIcon, Captions, ChevronLeft, Download, RefreshCw, Clapperboard, UserRound, Trash2 } from "lucide-react-native";
import AccountPanel from "../components/AccountPanel";
import Focusable from "../components/Focusable";
import { useFocusClamp } from "../useFocusClamp";
import { colors, font, focusShadowTight, radius, spacing, SIDEBAR_LOGO, PAGE_TITLE_LEFT } from "../theme";
import { s, fs, UI_SCALE_OPTIONS } from "../scale";
import { Lang, t } from "../i18n";
import { registerSettingsEntry, useSidebarHomeHandle } from "../focusRefs";
import { pushBackHandler } from "../backStack";
import { fetchAppUpdate, AppUpdateInfo, fetchMoviesPage, posterUrl } from "../api";
import LinearGradient from "react-native-linear-gradient";
import ColorWheel from "../components/ColorWheel";
import { CURRENT_VERSION_CODE, CURRENT_VERSION_NAME } from "../appVersion";
import { downloadAndInstallApk, isApkUpdaterAvailable, subscribeApkUpdaterEvents } from "../apkUpdater";
import {
  SUBTITLE_FONTS,
  SUBTITLE_SIZES,
  SUBTITLE_COLORS,
  SubtitleSettings,
  SubtitleFontKey,
  SubtitleSizeKey,
  subtitleFontFamily,
  subtitleFontWeight,
  subtitleFontSize,
  availableWeights,
  resolveWeight,
  SUBTITLE_WEIGHTS,
  SubtitleWeightKey,
  SubtitleLanguage,
} from "../subtitleSettings";

type Tab = "system" | "content" | "subtitles" | "account";

interface Props {
  lang: Lang;
  onChangeLang: (lang: Lang) => void;
  subtitleSettings: SubtitleSettings;
  onChangeSubtitleSettings: (settings: SubtitleSettings) => void;
  uiScale: number;
  onChangeUiScale: (scale: number) => void;
  onlyAvailable: boolean;
  onChangeOnlyAvailable: (on: boolean) => void;
  familyFilter: boolean;
  onChangeFamilyFilter: (on: boolean) => void;
  // Deletes the whole watch history (App.tsx clearHistory) - My List stays.
  onClearHistory: () => void;
  onBack: () => void;
  // True only while `section === "settings"` in App.tsx - this component actually stays mounted
  // (hidden via style, never unmounted) for as long as a video isn't playing, the same "keep it
  // warm" treatment Library gets, for the exact reason documented at that render site: switching
  // back to Settings used to mean a full remount every time. The one thing that treatment doesn't
  // account for on its own is *this* screen's own back-handler push effect below - see its own
  // comment for why `active` has to gate it directly.
  active: boolean;
}

// A handful of *named*, fixed focus targets (not a variable-length list, so useFocusClamp's
// index-based version doesn't fit) - same "collect native handles once every ref has mounted,
// force one extra render" pattern Sidebar and useFocusClamp both already use. Used to wire an
// explicit up/down chain between rows/nav items and an explicit self-referencing left/right
// clamp, instead of trusting Android's geometric guess - which is what let a press escape to
// the wrong place (or find nothing at all) throughout this screen.
function useHandleGroup<K extends string>(keys: readonly K[]) {
  const nodes = useRef<Partial<Record<K, View | null>>>({});
  const [, setBump] = useState(0);
  const triggeredForRef = useRef<View | null>(null);

  const setRefFns = useRef<Partial<Record<K, (node: View | null) => void>> | null>(null);
  if (setRefFns.current === null) {
    const fns: Partial<Record<K, (node: View | null) => void>> = {};
    keys.forEach((key, i) => {
      fns[key] = (node: View | null) => {
        nodes.current[key] = node;
        // One extra render whenever the group's last view is a *new* view - first mount, or a
        // remount (switching between the System and Subtitles tabs rebuilds each tab's rows from
        // scratch), so every nextFocus* picks up the new views' handles instead of pointing at
        // gone ones (reported as DOWN from UI size jumping left instead of reaching the update
        // row). Keyed on the view itself, never on a detach: an inline ref callback (the color
        // swatches) is detached and re-attached to the *same* view on every render, and re-arming
        // on that detach looped forever ("Maximum update depth exceeded", the subtitle tab crash).
        if (i === keys.length - 1 && node && node !== triggeredForRef.current) {
          triggeredForRef.current = node;
          setBump((b) => b + 1);
        }
      };
    });
    setRefFns.current = fns;
  }

  return {
    setRef: (key: K) => setRefFns.current![key]!,
    focus: (key: K) => (nodes.current[key] as unknown as { focus?: () => void } | null | undefined)?.focus?.(),
    handleOf: (key: K): number | undefined => {
      const node = nodes.current[key];
      return node ? findNodeHandle(node) ?? undefined : undefined;
    },
  };
}

const NAV_KEYS = ["system", "content", "subtitles", "account"] as const;
const SYSTEM_KEYS = ["lang", "uiSize", "update"] as const;
const CONTENT_KEYS = ["onlyAvailable", "familyFilter", "clearHistory"] as const;
const SUBTITLE_KEYS = ["language", "font", "weight", "size", "color", "background"] as const;
const ACCOUNT_KEYS = ["first"] as const;

// Two-pane layout (a fixed nav rail + a scrollable content panel) instead of pill tabs across
// the top - closer to how an actual TV settings app (or System Preferences) is organized, and
// gives the tab list room to grow past two entries without crowding a single row.
export default function SettingsScreen({ lang, onChangeLang, subtitleSettings, onChangeSubtitleSettings, uiScale, onChangeUiScale, onlyAvailable, onChangeOnlyAvailable, familyFilter, onChangeFamilyFilter, onClearHistory, onBack, active }: Props) {
  const [tab, setTab] = useState<Tab>("system");
  // The subtitle preview sits on a real film still (a popular title's backdrop) - the bundled
  // picture stays as the fallback (offline, or if the fetch fails).
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  useEffect(() => {
    if (tab !== "subtitles" || previewUri) return;
    let cancelled = false;
    fetchMoviesPage("movie", 1, 6, "popularity")
      .then((res) => {
        const m = res.items.find((x) => x.backdrop);
        const uri = m ? posterUrl(m.backdrop, "w780") : "";
        if (!cancelled && uri) setPreviewUri(uri);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  const patch = (partial: Partial<SubtitleSettings>) => onChangeSubtitleSettings({ ...subtitleSettings, ...partial });

  // LEFT reaches the nav rail (system/subtitles) from anywhere in the content panel below - see
  // each control's own nextFocusLeft - and from the nav rail itself reaches the app's outer
  // sidebar (still mounted behind this screen), the same as any other screen's leftmost column.
  // The hardware back button remains a second, always-available way out regardless of where
  // focus happens to be.
  // Pushed onto the shared backStack (see src/backStack.ts's own top comment) instead of calling
  // BackHandler.addEventListener directly - same reasoning as MovieDetailsScreen's identical
  // handler. Explicitly gated on `active` (NOT just mount/unmount) - this screen actually stays
  // mounted (hidden via style) for as long as a video isn't playing, regardless of which section
  // is showing (see App.tsx's own "keep it warm" comment at its render site), so a plain
  // mount-time push here would re-register on *every* play/exit round trip no matter which
  // section the viewer was actually looking at, landing back on top of whatever real screen (e.g.
  // MovieDetailsScreen) is still mounted underneath it. Reported as "back does nothing after
  // playing a movie, works fine after visiting a cast member instead" - a cast member's own
  // PersonScreen never touches `playing` at all, so this remount (and the stale re-push) never
  // happened on that path, which is exactly why the two cases behaved differently. A previous fix
  // already solved the closely related "Settings intercepts back *during* playback" bug (by
  // unmounting this screen for the duration of `playing`, see App.tsx) but didn't cover this
  // one - unmounting for playback and remounting after doesn't by itself know whether Settings is
  // the section actually being returned to.
  useEffect(() => {
    if (!active) return;
    return pushBackHandler(() => {
      onBack();
      return true;
    }, "SettingsScreen");
  }, [onBack, active]);

  const homeHandle = useSidebarHomeHandle();
  const nav = useHandleGroup(NAV_KEYS);
  const system = useHandleGroup(SYSTEM_KEYS);
  const subtitle = useHandleGroup(SUBTITLE_KEYS);
  const content = useHandleGroup(CONTENT_KEYS);
  const accountRows = useHandleGroup(ACCOUNT_KEYS);
  // Same fix as SegmentedControl/StopsSlider above, just for the color swatch row specifically
  // (a plain row of same-sized buttons at this call site, not its own reusable component) -
  // every swatch gets an explicit handle to its neighbor instead of only the first one.
  const swatchClamp = useFocusClamp(SUBTITLE_COLORS.length);
  // RIGHT from the nav rail always lands on the open tab's first row (was left to Android's
  // nearest-neighbor guess, which picked whichever row happened to sit level with the nav item).
  const firstRowHandle =
    tab === "system"
      ? system.handleOf("lang")
      : tab === "content"
        ? content.handleOf("onlyAvailable")
        : tab === "account"
          ? accountRows.handleOf("first")
          : subtitle.handleOf("language");
  // RIGHT from the nav rail still landed on the System tab's last row (the available-titles toggle)
  // on the TV, despite the explicit nextFocusRight. Backstop: a row other than the first that takes
  // focus straight from the nav rail hands it on to the first row.
  const systemNavRef = useRef((node: View | null) => {
    nav.setRef("system")(node);
    registerSettingsEntry(node);
  }).current;
  const navLeftAt = useRef(0);
  const onNavFocusChange = (focused: boolean) => {
    if (!focused) navLeftAt.current = Date.now();
  };
  const toFirstRowIfFromNav = (focused: boolean) => {
    if (focused && Date.now() - navLeftAt.current < 400) {
      navLeftAt.current = 0;
      system.focus("lang");
    }
  };
  const toFirstContentRowIfFromNav = (focused: boolean) => {
    if (focused && Date.now() - navLeftAt.current < 400) {
      navLeftAt.current = 0;
      content.focus("onlyAvailable");
    }
  };

  // Entering Settings always starts on the first tab with focus on it. This screen stays mounted
  // (hidden) between visits, so the nav item's hasTVPreferredFocus only ever took effect on the
  // very first one - later entries landed wherever Android's nearest-neighbor guess put focus
  // coming from the sidebar (reported as starting on the second tab).
  useEffect(() => {
    if (!active) return;
    setTab("system");
    const timers = [60, 200, 450].map((ms) => setTimeout(() => nav.focus("system"), ms));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on entering (active -> true)
  }, [active]);

  return (
    <View style={styles.root}>
      <View style={styles.nav}>
        <View style={styles.pageTitleRow}>
          <Text style={styles.pageTitle}>{t("settings", lang)}</Text>
        </View>
        <NavItem
          ref={systemNavRef}
          label={t("settingsTabSystem", lang)}
          Icon={SettingsIcon}
          active={tab === "system"}
          onPress={() => setTab("system")}
          onFocusChange={onNavFocusChange}
          hasTVPreferredFocus
          nextFocusUp={nav.handleOf("system")}
          nextFocusDown={nav.handleOf("content")}
          nextFocusLeft={homeHandle ?? undefined}
          nextFocusRight={firstRowHandle}
        />
        <NavItem
          ref={nav.setRef("content")}
          label={lang === "ar" ? "إعدادات المحتوى" : "Content Settings"}
          Icon={Clapperboard}
          active={tab === "content"}
          onPress={() => setTab("content")}
          onFocusChange={onNavFocusChange}
          nextFocusUp={nav.handleOf("system")}
          nextFocusDown={nav.handleOf("subtitles")}
          nextFocusLeft={homeHandle ?? undefined}
          nextFocusRight={firstRowHandle}
        />
        <NavItem
          ref={nav.setRef("subtitles")}
          label={t("settingsTabSubtitles", lang)}
          Icon={Captions}
          active={tab === "subtitles"}
          onPress={() => setTab("subtitles")}
          onFocusChange={onNavFocusChange}
          nextFocusUp={nav.handleOf("content")}
          nextFocusDown={nav.handleOf("account")}
          nextFocusLeft={homeHandle ?? undefined}
          nextFocusRight={firstRowHandle}
        />
        <NavItem
          ref={nav.setRef("account")}
          label={lang === "ar" ? "الحساب" : "Account"}
          Icon={UserRound}
          active={tab === "account"}
          onPress={() => setTab("account")}
          onFocusChange={onNavFocusChange}
          nextFocusUp={nav.handleOf("subtitles")}
          nextFocusDown={nav.handleOf("account")}
          nextFocusLeft={homeHandle ?? undefined}
          nextFocusRight={firstRowHandle}
        />
      </View>

      <View style={styles.panel}>
        {tab === "system" ? (
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <SettingsCard title={t("settingsLanguage", lang)} description={t("settingsLanguageDesc", lang)}>
              <SettingsRow>
                <SegmentedControl
                  ref={system.setRef("lang")}
                  options={[
                    { key: "ar", label: t("settingsArabic", lang) },
                    { key: "en", label: t("settingsEnglish", lang) },
                  ]}
                  value={lang}
                  onChange={onChangeLang}
                  nextFocusUp={system.handleOf("lang")}
                  nextFocusDown={system.handleOf("uiSize")}
                  nextFocusLeft={nav.handleOf("system")}
                />
              </SettingsRow>
            </SettingsCard>

            {/* Three automatic per-device size formulas each got some real device wrong in a
                different way - this hands the choice to the viewer instead. It can't apply
                live (every screen's styles are computed once, the moment that screen is first
                opened - see scale.ts) so the note below is doing real work, not just being
                cautious: silently doing nothing until a reopen would read as a broken button. */}
            <SettingsCard title={t("settingsUiSize", lang)} description={t("settingsUiSizeDesc", lang)}>
              <SettingsRow>
                <StopsSlider
                  ref={system.setRef("uiSize")}
                  count={UI_SCALE_OPTIONS.length}
                  index={Math.max(0, UI_SCALE_OPTIONS.indexOf(uiScale))}
                  onChange={(i) => onChangeUiScale(UI_SCALE_OPTIONS[i])}
                  valueLabel={`${Math.round(uiScale * 100)}%`}
                  confirm
                  labelFor={(i) => `${Math.round(UI_SCALE_OPTIONS[i] * 100)}%`}
                  onFocusChange={toFirstRowIfFromNav}
                  nextFocusUp={system.handleOf("lang")}
                  nextFocusDown={system.handleOf("update")}
                  nextFocusLeft={nav.handleOf("system")}
                />
              </SettingsRow>
            </SettingsCard>
            <Text style={styles.uiScaleNote}>
              {lang === "ar"
                ? "اضغط OK على الشريط لتعديل الحجم، ثم يمين ويسار، ثم OK للتطبيق. يعيد التطبيق التشغيل تلقائيًا عند الخروج من الإعدادات لتطبيق الحجم الجديد."
                : "Press OK on the bar to adjust, then left/right, then OK to apply. The app restarts automatically when you leave Settings to apply the new size."}
            </Text>

            <UpdateRow
              ref={system.setRef("update")}
              lang={lang}
              onFocusChange={toFirstRowIfFromNav}
              nextFocusUp={system.handleOf("uiSize")}
              // Last row of this tab: down stays here (Android's own guess jumped out to the sidebar).
              nextFocusDown={system.handleOf("update")}
              nextFocusLeft={nav.handleOf("system")}
            />

          </ScrollView>
        ) : tab === "account" ? (
          <AccountPanel lang={lang} active={active} navHandle={nav.handleOf("account")} firstRowRef={accountRows.setRef("first")} />
        ) : tab === "content" ? (
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <SettingsCard
              title={lang === "ar" ? "عرض الأعمال المتوفرة فقط" : "Show available titles only"}
              description={
                lang === "ar"
                  ? "يخفي من كل القوائم الأعمال غير المتوفرة على مصادر التشغيل (حسب فحص التوافق في لوحة التحكم)."
                  : "Hides titles that aren't on the playback sources from every list (per the admin panel's compatibility check)."
              }
            >
              <SettingsRow>
                <ToggleSwitch
                  ref={content.setRef("onlyAvailable")}
                  value={onlyAvailable}
                  onChange={onChangeOnlyAvailable}
                  onFocusChange={toFirstContentRowIfFromNav}
                  nextFocusUp={content.handleOf("onlyAvailable")}
                  nextFocusDown={content.handleOf("familyFilter")}
                  nextFocusLeft={nav.handleOf("content")}
                />
              </SettingsRow>
            </SettingsCard>

            <SettingsCard
              title={lang === "ar" ? "المشاهدة العائلية" : "Family viewing"}
              description={
                lang === "ar"
                  ? "يتخطى تلقائيًا المشاهد غير اللائقة التي يحددها مصدر التشغيل (سينمانا وسي). يمكن إيقافه مؤقتًا من زر الدرع داخل المشغل، ويعود للعمل مع كل عمل جديد."
                  : "Automatically skips the inappropriate scenes marked by the playback source (Cinemana and CEE). It can be paused from the shield button in the player and turns back on with every new title."
              }
            >
              <SettingsRow>
                <ToggleSwitch
                  ref={content.setRef("familyFilter")}
                  value={familyFilter}
                  onChange={onChangeFamilyFilter}
                  onFocusChange={toFirstContentRowIfFromNav}
                  nextFocusUp={content.handleOf("onlyAvailable")}
                  nextFocusDown={content.handleOf("clearHistory")}
                  nextFocusLeft={nav.handleOf("content")}
                />
              </SettingsRow>
            </SettingsCard>

            <ClearHistoryRow
              ref={content.setRef("clearHistory")}
              lang={lang}
              onConfirm={onClearHistory}
              onFocusChange={toFirstContentRowIfFromNav}
              nextFocusUp={content.handleOf("familyFilter")}
              // Last row: down stays here (Android's own nearest-neighbor search jumped out to the
              // sidebar). Only LEFT leaves the panel.
              nextFocusDown={content.handleOf("clearHistory")}
              nextFocusLeft={nav.handleOf("content")}
            />
          </ScrollView>
        ) : (
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <View style={styles.previewBox}>
              <View style={styles.previewFrame}>
                <Image
                  source={previewUri ? { uri: previewUri } : SUBTITLE_PREVIEW_IMAGE}
                  style={styles.previewImage}
                  resizeMode="cover"
                  fadeDuration={0}
                  onError={() => setPreviewUri(null)}
                />
                <LinearGradient
                  colors={["rgba(0,0,0,0)", "rgba(0,0,0,0)", "rgba(0,0,0,0.55)"]}
                  locations={[0, 0.55, 1]}
                  style={StyleSheet.absoluteFill}
                  pointerEvents="none"
                />
                <View style={styles.previewBadge}>
                  <Text style={styles.previewBadgeText}>{t("subtitlePreview", lang)}</Text>
                </View>
                <Text
                  style={[
                    styles.previewText,
                    {
                      fontFamily: subtitleFontFamily(subtitleSettings.font, subtitleSettings.weight),
                      fontWeight: subtitleFontWeight(subtitleSettings.font, subtitleSettings.weight),
                      fontSize: subtitleFontSize(subtitleSettings.size),
                      color: subtitleSettings.color,
                      backgroundColor: subtitleSettings.background ? "rgba(0,0,0,0.6)" : "transparent",
                    },
                  ]}
                >
                  {/* Follows the chosen subtitle language, not the app's own UI language - picking
                      English should show what an English subtitle actually looks like. */}
                  {t("subtitlePreview", subtitleSettings.language ?? "ar")}
                </Text>
              </View>
            </View>

            <SettingsCard title={t("settingsTabSubtitles", lang)} description={t("subtitleGroupDesc", lang)}>
              <SettingsRow title={t("subtitleLanguage", lang)} description={t("subtitleLanguageDesc", lang)}>
                <SegmentedControl
                  ref={subtitle.setRef("language")}
                  options={[
                    { key: "ar", label: "العربية" },
                    { key: "en", label: "English" },
                  ]}
                  value={subtitleSettings.language ?? "ar"}
                  onChange={(key) => patch({ language: key as SubtitleLanguage })}
                  nextFocusUp={subtitle.handleOf("language")}
                  nextFocusDown={subtitle.handleOf("font")}
                  nextFocusLeft={nav.handleOf("subtitles")}
                />
              </SettingsRow>

              <SettingsRow title={t("subtitleFont", lang)} description={t("subtitleFontDesc", lang)}>
                <SegmentedControl
                  ref={subtitle.setRef("font")}
                  options={SUBTITLE_FONTS.map((f) => ({ key: f.key, label: lang === "ar" ? f.labelAr : f.labelEn, fontFamily: f.family }))}
                  value={subtitleSettings.font}
                  // Switching font also moves the weight to one this font has (never leaves a weight
                  // the new font lacks saved - that state crashed the settings page).
                  onChange={(key) => patch({ font: key as SubtitleFontKey, weight: resolveWeight(key as SubtitleFontKey, subtitleSettings.weight) })}
                  nextFocusUp={subtitle.handleOf("language")}
                  nextFocusDown={subtitle.handleOf("weight")}
                  nextFocusLeft={nav.handleOf("subtitles")}
                />
              </SettingsRow>

              {/* Only the weights the chosen font actually has (its bundled files). */}
              <SettingsRow title={lang === "ar" ? "وزن الخط" : "Font weight"} description={lang === "ar" ? "سماكة حروف الترجمة - حسب الأوزان المتوفرة للخط المختار." : "How thick the subtitle letters are - the weights the chosen font has."}>
                <SegmentedControl
                  // Rebuilt for each font (its option count changes) instead of re-shaped in place.
                  key={subtitleSettings.font}
                  ref={subtitle.setRef("weight")}
                  options={SUBTITLE_WEIGHTS.filter((w) => availableWeights(subtitleSettings.font).includes(w.key)).map((w) => ({
                    key: w.key,
                    label: lang === "ar" ? w.labelAr : w.labelEn,
                  }))}
                  value={availableWeights(subtitleSettings.font).includes(subtitleSettings.weight ?? "regular") ? subtitleSettings.weight ?? "regular" : "regular"}
                  onChange={(key) => patch({ weight: key as SubtitleWeightKey })}
                  nextFocusUp={subtitle.handleOf("font")}
                  nextFocusDown={subtitle.handleOf("size")}
                  nextFocusLeft={nav.handleOf("subtitles")}
                />
              </SettingsRow>


              <SettingsRow title={t("subtitleSize", lang)} description={t("subtitleSizeDesc", lang)}>
                <StopsSlider
                  ref={subtitle.setRef("size")}
                  count={SUBTITLE_SIZES.length}
                  index={Math.max(0, SUBTITLE_SIZES.findIndex((sz) => sz.key === subtitleSettings.size))}
                  onChange={(i) => patch({ size: SUBTITLE_SIZES[i].key as SubtitleSizeKey })}
                  valueLabel={lang === "ar" ? SUBTITLE_SIZES.find((sz) => sz.key === subtitleSettings.size)?.labelAr ?? "" : SUBTITLE_SIZES.find((sz) => sz.key === subtitleSettings.size)?.labelEn ?? ""}
                  nextFocusUp={subtitle.handleOf("weight")}
                  nextFocusDown={subtitle.handleOf("color")}
                  nextFocusLeft={nav.handleOf("subtitles")}
                />
              </SettingsRow>


              <SettingsRow title={t("subtitleColor", lang)} description={t("subtitleColorDesc", lang)}>
                <ColorWheel
                  setRef={subtitle.setRef("color")}
                  value={subtitleSettings.color}
                  onChange={(hex) => patch({ color: hex })}
                  lang={lang}
                  nextFocusUp={subtitle.handleOf("size")}
                  nextFocusDown={subtitle.handleOf("background")}
                  nextFocusLeft={nav.handleOf("subtitles")}
                />
              </SettingsRow>

              <SettingsRow title={t("subtitleBackgroundTitle", lang)} description={t("subtitleBackground", lang)}>
                <ToggleSwitch
                  ref={subtitle.setRef("background")}
                  value={subtitleSettings.background}
                  onChange={(v) => patch({ background: v })}
                  nextFocusUp={subtitle.handleOf("color")}
                  nextFocusDown={subtitle.handleOf("background")}
                  nextFocusLeft={nav.handleOf("subtitles")}
                />
              </SettingsRow>
            </SettingsCard>
          </ScrollView>
        )}
      </View>
    </View>
  );
}

const NavItem = React.forwardRef<
  View,
  {
    label: string;
    Icon: typeof SettingsIcon;
    active: boolean;
    onPress: () => void;
    hasTVPreferredFocus?: boolean;
    nextFocusUp?: number;
    nextFocusDown?: number;
    nextFocusLeft?: number;
    nextFocusRight?: number;
    onFocusChange?: (focused: boolean) => void;
  }
>(function NavItem({ label, Icon, active, onPress, hasTVPreferredFocus, nextFocusUp, nextFocusDown, nextFocusLeft, nextFocusRight, onFocusChange }, ref) {
  return (
    <Focusable
      ref={ref}
      onPress={onPress}
      onFocusChange={onFocusChange}
      hasTVPreferredFocus={hasTVPreferredFocus}
      nextFocusUp={nextFocusUp}
      nextFocusDown={nextFocusDown}
      nextFocusLeft={nextFocusLeft}
      nextFocusRight={nextFocusRight}
      scaleTo={1.02}
      focusRadius={s(10)}
      clipFocusOverflow
    >
      {(focused: boolean) => (
        // No focusShadowTight here - navItemFocused already turns this solid white, so a white
        // glow behind an already-white fill is invisible at best and, on at least one real
        // device, rendered as a visible diagonal hatch artifact instead of a smooth glow
        // (reported as "the highlight is a plain white square with straight edges"). The glow
        // is only ever meaningful against a fill that *isn't* already the same color as it.
        <View style={[styles.navItem, active && !focused && styles.navItemActive, focused && styles.navItemFocused]}>
          {/* A leading accent bar instead of a filled pill for the active-but-unfocused state -
              reads as "this is the open section" without competing visually with the white
              filled state a focused row also uses. */}
          <View style={[styles.navItemAccent, active && styles.navItemAccentActive]} />
          <View style={[styles.navItemIconWrap, active && styles.navItemIconWrapActive, focused && styles.navItemIconWrapFocused]}>
            <Icon size={s(17)} color={focused ? "#000" : active ? "#fff" : colors.textMuted} strokeWidth={2.1} />
          </View>
          <Text style={[styles.navItemText, active && styles.navItemTextActive, focused && styles.navItemTextFocused]} numberOfLines={1}>
            {label}
          </Text>
          <ChevronLeft
            size={s(15)}
            color={focused ? "#000" : active ? "#fff" : "transparent"}
            style={styles.navItemChevron}
          />
        </View>
      )}
    </Focusable>
  );
});

type UpdateState = "idle" | "checking" | "upToDate" | "available" | "downloading" | "installPrompted" | "error";

// A single row, not a separate "check" button plus a separate "download" button - one Focusable
// with one focus handle to wire, matching every other single-control row on this screen (see this
// file's own top comment on why explicit nextFocus* chains are used at all here). Pressing it
// means whatever it currently says: "check for update" while idle, "download vX" once a newer
// build is confirmed available. Manual-only (no check on app launch) - this screen already has a
// documented history of startup-timing bugs (see App.tsx's own dataReady comment) not worth
// risking for a background check nothing is currently waiting on.
const UpdateRow = React.forwardRef<
  View,
  { lang: Lang; nextFocusUp?: number; nextFocusDown?: number; nextFocusLeft?: number; onFocusChange?: (focused: boolean) => void }
>(function UpdateRow({ lang, nextFocusUp, nextFocusDown, nextFocusLeft, onFocusChange }, ref) {
  const [state, setState] = useState<UpdateState>("idle");
  const [info, setInfo] = useState<AppUpdateInfo | null>(null);
  const [progress, setProgress] = useState(0);
  // Cleared on unmount and on every fresh download attempt - see download()'s own watchdog
  // comment for why this exists at all.
  const stallTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearStallTimer = () => {
    if (stallTimerRef.current) clearTimeout(stallTimerRef.current);
    stallTimerRef.current = null;
  };
  useEffect(() => clearStallTimer, []);

  const check = async () => {
    setState("checking");
    try {
      const result = await fetchAppUpdate();
      setInfo(result);
      setState(result.versionCode > CURRENT_VERSION_CODE ? "available" : "upToDate");
    } catch {
      setState("error");
    }
  };

  // Opens the browser instead - used both as the very first attempt on a device with no
  // ApkUpdater module (shouldn't happen on a build that includes it, but costs nothing to guard)
  // and as the fallback if the native download/install path itself fails partway through.
  const openInBrowser = (url: string) => {
    Linking.openURL(url).catch(() => {});
  };

  const download = (targetInfo: AppUpdateInfo) => {
    if (!isApkUpdaterAvailable()) {
      openInBrowser(targetInfo.url);
      return;
    }
    setState("downloading");
    setProgress(0);
    // A download that genuinely fails (dead link, DownloadManager rejecting the request outright)
    // fires the native side's own "error" event, already handled below - but a download that gets
    // silently stuck (queued/paused and never actually transferring a single byte, seen on some TV
    // boxes' own restricted DownloadManager) fires nothing at all: no error, just a progress bar
    // that never moves, with no way out but force-closing the app. This watchdog is what actually
    // ends that: any real forward progress (a "progress" event reporting more bytes than last time)
    // pushes the deadline back out; if STALL_TIMEOUT_MS ever passes with zero forward progress
    // since the download started (or since it last moved), it's treated as failed and falls back
    // to the browser exactly like a real error would.
    const STALL_TIMEOUT_MS = 15000;
    let lastDownloaded = 0;
    const armStallTimer = () => {
      clearStallTimer();
      stallTimerRef.current = setTimeout(() => {
        unsubscribe();
        openInBrowser(targetInfo.url);
      }, STALL_TIMEOUT_MS);
    };
    armStallTimer();
    const unsubscribe = subscribeApkUpdaterEvents((event) => {
      if (event.type === "progress") {
        if (event.total > 0) setProgress(event.downloaded / event.total);
        if (event.downloaded > lastDownloaded) {
          lastDownloaded = event.downloaded;
          armStallTimer();
        }
      } else if (event.type === "installPrompted") {
        clearStallTimer();
        setState("installPrompted");
        unsubscribe();
      } else if (event.type === "error") {
        // The download itself failed (network, blocked DownloadManager on this device, etc.) -
        // the browser is the one path that has to work regardless of what's wrong with the
        // native one, so it's the fallback rather than just showing an error dead end. The real
        // message is surfaced too (not just a generic "failed") - the native side's own error
        // used to vanish the instant this silently jumped to the browser, so a device where
        // *neither* path works had nothing concrete left to report back.
        clearStallTimer();
        unsubscribe();
        openInBrowser(targetInfo.url);
      }
    });
    downloadAndInstallApk(targetInfo.url, "ctv-plus-update.apk").catch((err) => {
      clearStallTimer();
      unsubscribe();
      openInBrowser(targetInfo.url);
    });
  };

  const handlePress = () => {
    if (state === "checking" || state === "downloading") return;
    if (state === "installPrompted") {
      // Pressing again after the installer already opened once just re-offers it - the installer
      // screen itself may have been backed out of by accident, or the APK simply isn't installed
      // yet because the viewer hasn't acted on that prompt.
      if (info) download(info);
      return;
    }
    if (state === "available" && info) {
      download(info);
      return;
    }
    check();
  };

  const notes = lang === "ar" ? info?.notesAr : info?.notesEn;
  const statusText = (() => {
    switch (state) {
      case "checking":
        return lang === "ar" ? "جارٍ التحقق..." : "Checking...";
      case "upToDate":
        return lang === "ar" ? "التطبيق محدّث لآخر إصدار" : "You're on the latest version";
      case "available":
        return lang === "ar" ? `إصدار جديد متاح: v${info?.versionName}` : `New version available: v${info?.versionName}`;
      case "downloading":
        return lang === "ar" ? `جارٍ التنزيل... ${Math.round(progress * 100)}%` : `Downloading... ${Math.round(progress * 100)}%`;
      case "installPrompted":
        return lang === "ar" ? "اكتمل التنزيل - تابع التثبيت من النافذة التي ظهرت" : "Download complete - continue from the install prompt";
      case "error":
        return lang === "ar" ? "تعذّر التحقق من التحديثات" : "Couldn't check for updates";
      default:
        return lang === "ar" ? "اضغط للتحقق من وجود تحديث جديد" : "Press to check for a new update";
    }
  })();

  return (
    <Focusable
      ref={ref}
      onPress={handlePress}
      onFocusChange={onFocusChange}
      nextFocusUp={nextFocusUp}
      nextFocusDown={nextFocusDown}
      nextFocusLeft={nextFocusLeft}
      scaleTo={1}
      focusRadius={s(14)}
      clipFocusOverflow
    >
      {(focused: boolean) => (
        <View style={[styles.versionCard, focused && styles.versionCardFocused]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.versionLabel, focused && styles.versionLabelFocused]}>
              {lang === "ar" ? "الإصدار الحالي" : "Current version"} · v{CURRENT_VERSION_NAME}
            </Text>
            <Text
              style={[
                styles.versionValue,
                focused && styles.versionValueFocused,
                (state === "available" || state === "installPrompted") && styles.versionValueAvailable,
              ]}
            >
              {statusText}
            </Text>
            {state === "downloading" && (
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${Math.max(4, Math.round(progress * 100))}%` }]} />
              </View>
            )}
            {state === "available" && !!notes && (
              <Text style={[styles.versionNotes, focused && styles.versionValueFocused]} numberOfLines={2}>
                {notes}
              </Text>
            )}
          </View>
          {state === "checking" || state === "downloading" ? (
            <ActivityIndicator color={focused ? "#000" : "#fff"} size="small" />
          ) : state === "available" || state === "installPrompted" ? (
            <Download size={s(18)} color={focused ? "#000" : "#fff"} strokeWidth={2.2} />
          ) : (
            <RefreshCw size={s(16)} color={focused ? "#000" : colors.textMuted} strokeWidth={2.2} />
          )}
        </View>
      )}
    </Focusable>
  );
});

// Settings > Content: deletes the whole watch history. The first press only asks ("press again to
// delete"); a second press within a few seconds deletes. Moving away cancels.
const ClearHistoryRow = React.forwardRef<
  View,
  { lang: Lang; onConfirm: () => void; nextFocusUp?: number; nextFocusDown?: number; nextFocusLeft?: number; onFocusChange?: (focused: boolean) => void }
>(function ClearHistoryRow({ lang, onConfirm, nextFocusUp, nextFocusDown, nextFocusLeft, onFocusChange }, ref) {
  const [state, setState] = useState<"idle" | "confirm" | "done">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const ar = lang === "ar";
  const press = () => {
    if (timer.current) clearTimeout(timer.current);
    if (state === "confirm") {
      onConfirm();
      setState("done");
      timer.current = setTimeout(() => setState("idle"), 4000);
    } else {
      setState("confirm");
      timer.current = setTimeout(() => setState("idle"), 6000);
    }
  };
  const status =
    state === "confirm"
      ? ar ? "اضغط مرة أخرى لتأكيد الحذف" : "Press again to confirm"
      : state === "done"
        ? ar ? "تم حذف سجل المشاهدة" : "Watch history deleted"
        : ar ? "يحذف متابعة المشاهدة والحلقات المشاهدة وأماكن التوقف. قائمتي لا تتأثر." : "Deletes continue watching, watched episodes and resume points. My List is kept.";
  return (
    <Focusable
      ref={ref}
      onPress={press}
      onFocusChange={(f) => {
        onFocusChange?.(f);
        if (!f && state === "confirm") setState("idle");
      }}
      nextFocusUp={nextFocusUp}
      nextFocusDown={nextFocusDown}
      nextFocusLeft={nextFocusLeft}
      scaleTo={1}
      focusRadius={s(14)}
      clipFocusOverflow
    >
      {(focused: boolean) => (
        <View style={[styles.versionCard, focused && styles.versionCardFocused]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.versionValue, focused && styles.versionValueFocused, state === "confirm" && styles.dangerText]}>
              {ar ? "حذف سجل المشاهدة بالكامل" : "Delete all watch history"}
            </Text>
            <Text style={[styles.versionLabel, focused && styles.versionLabelFocused, state === "confirm" && styles.dangerText]}>{status}</Text>
          </View>
          {state === "done" ? (
            <Check size={s(18)} color={focused ? "#000" : "#4ade80"} strokeWidth={2.4} />
          ) : (
            <Trash2 size={s(18)} color={state === "confirm" ? "#dc2626" : focused ? "#000" : colors.textMuted} strokeWidth={2.2} />
          )}
        </View>
      )}
    </Focusable>
  );
});

// One card per settings group - a bold title + gray description at the top (matches the
// referenced subtitle-settings design), then each individual setting as its own row below,
// separated by a hairline divider instead of every control living in its own boxed section.
function SettingsCard({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  const rows = React.Children.toArray(children);
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>{title}</Text>
        {!!description && <Text style={styles.cardDescription}>{description}</Text>}
      </View>
      {rows.map((row, i) => (
        <View key={i} style={[styles.settingsRow, i === rows.length - 1 && styles.settingsRowLast]}>
          {row}
        </View>
      ))}
    </View>
  );
}

// A row's own title+description is optional - the language/UI-size cards above only have one
// setting each, so their own row skips a second, redundant label and just holds the control.
function SettingsRow({ title, description, children }: { title?: string; description?: string; children: React.ReactNode }) {
  return (
    <>
      {!!title && (
        <View style={styles.settingsRowText}>
          <Text style={styles.settingsRowTitle}>{title}</Text>
          {!!description && <Text style={styles.settingsRowDesc}>{description}</Text>}
        </View>
      )}
      <View style={styles.settingsRowControl}>{children}</View>
    </>
  );
}

interface SegmentedControlProps<T extends string> {
  options: { key: T; label: string; fontFamily?: string }[];
  value: T;
  onChange: (key: T) => void;
  nextFocusUp?: number;
  nextFocusDown?: number;
  nextFocusLeft?: number;
}
// React.forwardRef's own type declaration can't express a generic <T> - this is the standard
// workaround (a plain forwardRef call, cast to a generic function type), needed since the same
// component renders both the 2-option language row and the 4-option font row.
//
// Same fix as StopsSlider just above: every option now gets an explicit handle to its immediate
// neighbor instead of only option 0 having any wiring at all (and even that never covered
// right) - previously left/right between options past the first relied entirely on Android's
// geometric guess.
const SegmentedControl = React.forwardRef(function SegmentedControl<T extends string>(
  { options, value, onChange, nextFocusUp, nextFocusDown, nextFocusLeft }: SegmentedControlProps<T>,
  ref: React.Ref<View>
) {
  const optionRefs = useRef<Array<View | null>>([]);
  const [, setBump] = useState(0);
  const triggeredRef = useRef(false);
  const setOptionRefFns = useRef<Array<(node: View | null) => void> | null>(null);
  if (setOptionRefFns.current === null || setOptionRefFns.current.length !== options.length) {
    triggeredRef.current = false;
    setOptionRefFns.current = options.map((_, i) => (node: View | null) => {
      optionRefs.current[i] = node;
      if (i === options.length - 1 && node && !triggeredRef.current) {
        triggeredRef.current = true;
        setBump((b) => b + 1);
      }
    });
  }
  const optionHandleOf = (i: number): number | undefined => {
    const node = optionRefs.current[i];
    return node ? findNodeHandle(node) ?? undefined : undefined;
  };

  return (
    <View style={styles.segmented}>
      {options.map((opt, i) => (
        <Focusable
          key={opt.key}
          ref={(node) => {
            setOptionRefFns.current![i](node);
            if (i === 0 && typeof ref === "function") ref(node);
            else if (i === 0 && ref && "current" in ref) (ref as React.MutableRefObject<View | null>).current = node;
          }}
          onPress={() => onChange(opt.key)}
          // No hasTVPreferredFocus here (was set on each control's selected option): every
          // segmented control on the page asked for focus on mount, so the last one mounted won -
          // opening the Subtitles tab landed on the font row instead of its first row, language.
          // Where focus starts is decided by the nav rail (see its nextFocusRight).
          nextFocusUp={nextFocusUp}
          nextFocusDown={nextFocusDown}
          nextFocusLeft={i === 0 ? nextFocusLeft : optionHandleOf(i - 1)}
          nextFocusRight={i === options.length - 1 ? optionHandleOf(i) : optionHandleOf(i + 1)}
          scaleTo={1.04}
          focusRadius={radius.pill}
          clipFocusOverflow
        >
          {(focused: boolean) => (
            // See navItem's own comment above - segmentItemFocused already turns this solid
            // white, so the glow is redundant (and was the actual cause of the reported
            // artifact on this exact language-toggle pill).
            <View style={[styles.segmentItem, value === opt.key && !focused && styles.segmentItemActive, focused && styles.segmentItemFocused]}>
              <Text
                style={[
                  styles.segmentText,
                  value === opt.key && styles.segmentTextActive,
                  focused && styles.segmentTextFocused,
                  opt.fontFamily ? { fontFamily: opt.fontFamily } : null,
                ]}
                numberOfLines={1}
              >
                {opt.label}
              </Text>
            </View>
          )}
        </Focusable>
      ))}
    </View>
  );
}) as <T extends string>(props: SegmentedControlProps<T> & { ref?: React.Ref<View> }) => React.ReactElement;

// A slider look for a genuinely discrete set of options (subtitle size, UI scale) - real
// continuous dragging isn't reachable from a D-pad at all on this RN version (see VideoPlayer's
// SeekBar for the full explanation).
//
// This used to be a row of up to 8 tiny (22px) invisible focusable "stops," moved between via
// explicit nextFocusLeft/Right wiring on each one - reported as "control is bad" even after that
// wiring was made complete, because landing D-pad focus precisely on one small target among many
// is inherently fragile on Android TV, and every hop in an N-stop chain is one more place for a
// stale handle or a geometry quirk to lose the thread. This is now a *single* focusable control
// (trivial to land on, same as any other row) - held focus captures raw left/right the same way
// VideoPlayer's seek bar does (via KeyEventBridgeModule/MainActivity.kt, since stock React
// Native has no JS-level way to tell a directional press apart from ordinary focus movement) and
// steps the value directly, with no focus hop - and thus no broken-chain risk - involved at all.
const StopsSlider = React.forwardRef<
  View,
  {
    count: number;
    index: number;
    onChange: (i: number) => void;
    valueLabel: string;
    nextFocusUp?: number;
    nextFocusDown?: number;
    nextFocusLeft?: number;
    // Confirm mode (the interface size): left/right do nothing until OK is pressed; then they move a
    // pending value, and OK again applies it (leaving the slider cancels). A size change restarts
    // the app, so it shouldn't happen just by moving past the slider.
    confirm?: boolean;
    labelFor?: (i: number) => string;
    onFocusChange?: (focused: boolean) => void;
  }
>(function StopsSlider({ count, index, onChange, valueLabel, nextFocusUp, nextFocusDown, nextFocusLeft, confirm, labelFor, onFocusChange }, ref) {
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(index);
  const shown = confirm && editing ? pending : index;
  const pct = count > 1 ? (shown / (count - 1)) * 100 : 0;
  const indexRef = useRef(index);
  useEffect(() => {
    indexRef.current = confirm && editing ? pending : index;
  }, [index, pending, editing, confirm]);
  const countRef = useRef(count);
  useEffect(() => {
    countRef.current = count;
  }, [count]);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setEditing(false);
  }, [focused]);
  const capturing = focused && (!confirm || editing);
  useEffect(() => {
    if (!capturing) return;
    const { KeyEventBridge } = NativeModules;
    // Renamed on the native side (see KeyEventBridgeModule.kt) when VideoPlayer's own left/right
    // capture became conditional on which of its controls is focused - this call site only ever
    // needed the left/right half of what used to be one combined flag, never OK/select.
    KeyEventBridge?.setLeftRightSeekActive(true);
    const emitter = new NativeEventEmitter(KeyEventBridge);
    const sub = emitter.addListener("onSeekKey", (event: any) => {
      const { direction, action } = event as { direction: "left" | "right"; action: "down" | "up" };
      if (action !== "down") return;
      const delta = direction === "right" ? 1 : -1;
      const next = Math.max(0, Math.min(countRef.current - 1, indexRef.current + delta));
      if (next === indexRef.current) return;
      if (confirmRef.current) {
        indexRef.current = next;
        setPending(next);
      } else {
        onChangeRef.current(next);
      }
    });
    return () => {
      sub.remove();
      KeyEventBridge?.setLeftRightSeekActive(false);
    };
    // Deliberately only depends on `focused` - the ref mirrors above keep this listener reading
    // the latest index/count/onChange without needing to tear it down and resubscribe on every
    // value change, which held-repeat presses would otherwise do many times a second.
  }, [capturing]);
  const confirmRef = useRef(confirm);
  confirmRef.current = confirm;

  return (
    <Focusable
      ref={ref}
      onFocusChange={(f) => {
        setFocused(f);
        onFocusChange?.(f);
      }}
      onPress={
        confirm
          ? () => {
              if (!editing) {
                setPending(index);
                setEditing(true);
              } else {
                setEditing(false);
                if (pending !== index) onChange(pending);
              }
            }
          : undefined
      }
      nextFocusUp={nextFocusUp}
      nextFocusDown={nextFocusDown}
      nextFocusLeft={nextFocusLeft}
      nextFocusRight={undefined}
      scaleTo={1.02}
    >
      {(visualFocused: boolean) => (
        <View style={styles.sliderRow}>
          <Text style={styles.sliderValue}>{confirm && editing && labelFor ? labelFor(pending) : valueLabel}</Text>
          <View style={styles.sliderTrack}>
            <View style={styles.sliderTrackBg} pointerEvents="none" />
            <View style={[styles.sliderTrackFill, visualFocused && styles.sliderTrackFillFocused, { width: `${pct}%` }]} pointerEvents="none" />
            <View style={[styles.sliderThumb, visualFocused && styles.sliderThumbFocused, { left: `${pct}%` }]} pointerEvents="none" />
          </View>
        </View>
      )}
    </Focusable>
  );
});

const ToggleSwitch = React.forwardRef<
  View,
  { value: boolean; onChange: (v: boolean) => void; nextFocusUp?: number; nextFocusDown?: number; nextFocusLeft?: number; onFocusChange?: (focused: boolean) => void }
>(function ToggleSwitch({ value, onChange, nextFocusUp, nextFocusDown, nextFocusLeft, onFocusChange }, ref) {
  return (
    <Focusable
      ref={ref}
      onPress={() => onChange(!value)}
      onFocusChange={onFocusChange}
      nextFocusUp={nextFocusUp}
      nextFocusDown={nextFocusDown}
      nextFocusLeft={nextFocusLeft}
      scaleTo={1.04}
      focusRadius={s(13)}
    >
      {(focused: boolean) => (
        <View style={[styles.toggleFocusRing, focused && styles.toggleFocusRingFocused]}>
          <View style={[styles.toggleTrack, value && styles.toggleTrackActive]}>
            <View style={[styles.toggleKnob, value && styles.toggleKnobActive]} />
          </View>
        </View>
      )}
    </Focusable>
  );
});

const ColorSwatch = React.forwardRef<
  View,
  { color: string; active: boolean; onPress: () => void; nextFocusUp?: number; nextFocusDown?: number; nextFocusLeft?: number; nextFocusRight?: number }
>(function ColorSwatch({ color, active, onPress, nextFocusUp, nextFocusDown, nextFocusLeft, nextFocusRight }, ref) {
  return (
    <Focusable
      ref={ref}
      onPress={onPress}
      nextFocusUp={nextFocusUp}
      nextFocusDown={nextFocusDown}
      nextFocusLeft={nextFocusLeft}
      nextFocusRight={nextFocusRight}
      scaleTo={1.1}
      focusRadius={s(14)}
    >
      {(focused: boolean) => (
        <View style={[styles.swatch, { backgroundColor: color }, focused && focusShadowTight, focused && styles.swatchFocused]}>
          {active && <Check size={s(13)} color="#000" strokeWidth={3.5} />}
        </View>
      )}
    </Focusable>
  );
});

// A real movie still (bottom fade band cropped off, 960x450) behind the subtitle preview instead
// of a plain black box - shows how the chosen style reads over an actual picture. Bundled, so it
// shows offline too.
const SUBTITLE_PREVIEW_IMAGE = require("../assets/subtitle-preview.jpg");

const ROOT_PADDING_TOP = s(30);
// Tall enough for the Cairo title's glyphs at any UI scale, so centering it never clips them.
const PAGE_TITLE_ROW_H = fs(19) * 1.8;

const styles = StyleSheet.create({
  // paddingTop lowered (was 40) - per explicit request, to match BrowseScreen's own headerRow
  // level (see its own comment) - keeps every sidebar-adjacent screen's title at the same height.
  root: { flex: 1, flexDirection: "row", backgroundColor: colors.bg, paddingTop: ROOT_PADDING_TOP },
  // Was 220 - with paddingLeft already eating spacing.contentStart (~94) to clear the sidebar,
  // that left barely ~110 of real width for icon+label+chevron combined, so "إعدادات النظام"/
  // "إعدادات الترجمة" (and their English equivalents) never actually fit and silently truncated
  // to a couple of characters plus an ellipsis - reported as "dots right after the icon". Widened
  // enough for the longer label ("Subtitle Settings"/"إعدادات الترجمة") to render on one full line
  // with room to spare, in either language.
  // Wider (was 370) so every section name fits on any screen, and a little further in from the sidebar.
  nav: { width: s(440), paddingLeft: spacing.contentStart + s(24), paddingRight: s(24), gap: s(8) },
  // Centered on the sidebar logo's vertical center (it used to sit above the logo, right under
  // root's paddingTop): the row's middle lands on logo top + half the logo's height.
  pageTitleRow: {
    height: PAGE_TITLE_ROW_H,
    marginTop: s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height / 2 - PAGE_TITLE_ROW_H / 2 - ROOT_PADDING_TOP,
    marginBottom: s(12),
    // The nav column starts at contentStart + 10; the title moves on to clear the logo.
    marginLeft: Math.max(0, PAGE_TITLE_LEFT - (spacing.contentStart + s(24))),
    justifyContent: "center",
  },
  pageTitle: { color: "#fff", fontSize: fs(19), fontFamily: font.semiBold, includeFontPadding: false },
  navItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: s(12),
    paddingHorizontal: s(16),
    paddingVertical: s(12),
    borderRadius: s(12),
    backgroundColor: "transparent",
  },
  navItemAccent: { width: s(3), height: s(18), borderRadius: 2, backgroundColor: "transparent" },
  navItemAccentActive: { backgroundColor: "rgba(255,255,255,0.5)" },
  navItemFocused: { backgroundColor: "#fff" },
  navItemActive: { backgroundColor: colors.surfaceActive },
  // A soft round backdrop behind the icon itself (was a bare icon floating in the row) - gives
  // each tab a real anchor point instead of the label doing all the visual work, closer to how a
  // real TV settings app (Android TV Settings, Apple TV) treats its own nav icons.
  navItemIconWrap: {
    width: s(34),
    height: s(34),
    borderRadius: s(10),
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  navItemIconWrapActive: { backgroundColor: colors.surfaceActive },
  navItemIconWrapFocused: { backgroundColor: "transparent" },
  navItemText: { flex: 1, color: colors.textMuted, fontSize: fs(14), lineHeight: fs(22), fontFamily: font.semiBold },
  navItemTextActive: { color: "#fff" },
  navItemTextFocused: { color: "#000" },
  navItemChevron: { transform: [{ scaleX: -1 }] },
  // A visually distinct panel (not just the bare background) for the content side - this,
  // more than any individual control, is what separates "a screen with some settings on it"
  // from a page that reads as an actual settings app.
  panel: { flex: 1, marginRight: s(32) },
  // Fills the space beside the menu (it was capped, leaving a wide empty strip on big screens).
  content: { paddingTop: s(40), paddingBottom: s(56), paddingHorizontal: s(8) },
  previewBox: { marginBottom: s(20) },
  previewLabel: { color: colors.textMuted, fontSize: fs(12.5), lineHeight: fs(20), fontFamily: font.regular, marginBottom: s(10) },
  // Taller (was s(84)) now that it shows a real still, with the line near the bottom the way the
  // player places subtitles.
  // A small strip again (the full-height picture was too big), showing only the image's bottom
  // part - previewImage is sized to the whole picture and pinned to the bottom, so the rest is
  // clipped off the top by overflow:hidden.
  // A whole 16:9 "screen" with the line where the player puts subtitles (near the bottom).
  // A wide, short strip (as before) showing the lower part of the still, where subtitles sit.
  previewFrame: {
    width: "100%",
    height: s(170),
    borderRadius: s(16),
    backgroundColor: "#000",
    alignItems: "center",
    justifyContent: "flex-end",
    paddingBottom: s(22),
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#262626",
  },
  previewImage: { position: "absolute", left: 0, right: 0, bottom: 0, width: "100%", aspectRatio: 16 / 9 },
  previewBadge: {
    position: "absolute",
    top: s(12),
    left: s(12),
    paddingHorizontal: s(10),
    paddingVertical: s(3),
    borderRadius: s(8),
    backgroundColor: "rgba(0,0,0,0.6)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
  },
  previewBadgeText: { color: "#fff", fontSize: fs(11.5), fontFamily: font.semiBold },
  previewText: { textAlign: "center", paddingHorizontal: s(12), paddingVertical: s(4), textShadowColor: "rgba(0,0,0,0.9)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  // Each settings group now reads as its own card (subtle fill + hairline border) instead of
  // floating options directly on the black background - grouping via a bounded surface rather
  // than spacing alone is what makes a settings screen read as "designed" vs "a stack of rows".
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: "#1f1f1f",
    borderRadius: s(18),
    paddingVertical: s(22),
    paddingHorizontal: s(28),
    marginBottom: s(18),
  },
  cardHeader: { marginBottom: s(8), gap: s(4) },
  cardTitle: { color: "#fff", fontSize: fs(16.5), lineHeight: fs(26), fontFamily: font.semiBold },
  cardDescription: { color: colors.textMuted, fontSize: fs(12.5), lineHeight: fs(21), fontFamily: font.regular },
  // One row per individual setting - title+description on one side, its control on the other,
  // with a hairline divider between rows instead of each control living in its own boxed
  // section. The last row in a card skips the divider (settingsRowLast).
  settingsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: s(28),
    paddingVertical: s(16),
    borderBottomWidth: 1,
    borderBottomColor: "#202020",
  },
  settingsRowLast: { borderBottomWidth: 0, paddingBottom: 0 },
  settingsRowText: { flex: 1, gap: s(2) },
  settingsRowTitle: { color: "#fff", fontSize: fs(14.5), lineHeight: fs(23), fontFamily: font.semiBold },
  settingsRowDesc: { color: colors.textMuted, fontSize: fs(12), lineHeight: fs(19), fontFamily: font.regular },
  settingsRowControl: { alignItems: "flex-end" },
  segmented: {
    flexDirection: "row",
    backgroundColor: "#0b0b0b",
    borderWidth: 1,
    borderColor: "#262626",
    borderRadius: radius.pill,
    padding: s(4),
    gap: s(4),
  },
  // A fixed height (not just vertical padding) - the four font options each render their own
  // label in *that* font, and different font files disagree enough on line-height/metrics at
  // the same point size that padding-only sizing produced visibly uneven pill heights across
  // the row. alignItems/justifyContent center the (now-clipped-if-needed) label inside it.
  segmentItem: { height: s(36), minWidth: s(84), paddingHorizontal: s(20), borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  segmentItemActive: { backgroundColor: colors.surfaceActive },
  segmentItemFocused: { backgroundColor: "#fff" },
  segmentText: { color: colors.textMuted, fontSize: fs(13), fontFamily: font.semiBold },
  segmentTextActive: { color: "#fff" },
  segmentTextFocused: { color: "#000" },
  sliderRow: { flexDirection: "row", alignItems: "center", gap: s(16), width: s(300), paddingVertical: s(6) },
  sliderValue: { color: "#fff", fontSize: fs(13), fontFamily: font.semiBold, minWidth: s(56), textAlign: "center" },
  sliderTrack: { flex: 1, height: s(20), justifyContent: "center" },
  sliderTrackBg: { position: "absolute", left: 0, right: 0, height: s(4), borderRadius: 2, backgroundColor: "#333" },
  sliderTrackFill: { position: "absolute", left: 0, height: s(4), borderRadius: 2, backgroundColor: "#fff" },
  // Track thickens and the thumb grows a bit while the slider itself has focus - the only visual
  // cue (there's no separate stop to land on anymore) that D-pad left/right will step this.
  sliderTrackFillFocused: { height: s(6), shadowColor: "#fff", shadowOpacity: 0.6, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } },
  sliderThumb: {
    position: "absolute",
    top: "50%",
    marginTop: -s(7),
    marginLeft: -s(7),
    width: s(14),
    height: s(14),
    borderRadius: s(7),
    backgroundColor: "#fff",
  },
  sliderThumbFocused: {
    marginTop: -s(9),
    marginLeft: -s(9),
    width: s(18),
    height: s(18),
    borderRadius: s(9),
  },
  // A ring *around* the track (not a border on the track itself) - the track's own fill turns
  // solid white when active (see toggleTrackActive), and focusShadowTight (a no-op, see theme.ts)
  // used to be the only focus feedback here, so a focused-but-on toggle looked identical to an
  // unfocused one. Drawn on this screen's own dark background instead, the ring stays visible
  // regardless of whether the toggle is on or off.
  toggleFocusRing: { borderRadius: s(19), borderWidth: 2, borderColor: "transparent", padding: s(3) },
  toggleFocusRingFocused: { borderColor: "#fff" },
  toggleTrack: {
    width: s(52),
    height: s(30),
    borderRadius: s(15),
    backgroundColor: "#333",
    padding: s(3),
    justifyContent: "center",
  },
  toggleTrackActive: { backgroundColor: "#fff" },
  toggleKnob: {
    width: s(24),
    height: s(24),
    borderRadius: s(12),
    backgroundColor: "#bdbdbd",
    alignSelf: "flex-start",
  },
  toggleKnobActive: { backgroundColor: "#000", alignSelf: "flex-end" },
  swatchRow: { flexDirection: "row", gap: s(12) },
  swatch: {
    width: s(32),
    height: s(32),
    borderRadius: s(16),
    borderWidth: 2,
    borderColor: "#3a3a3a",
    alignItems: "center",
    justifyContent: "center",
  },
  swatchFocused: { borderColor: "#fff", transform: [{ scale: 1.1 }] },
  versionCard: {
    marginBottom: s(18),
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: "#1f1f1f",
    borderRadius: s(18),
    paddingHorizontal: s(28),
    paddingVertical: s(20),
    gap: s(16),
  },
  versionCardFocused: { backgroundColor: "#fff", borderColor: "#fff" },
  versionLabel: { color: colors.textMuted, fontSize: fs(12), lineHeight: fs(19), fontFamily: font.regular, marginBottom: s(2) },
  versionLabelFocused: { color: "rgba(0,0,0,0.6)" },
  versionValue: { color: "#fff", fontSize: fs(15), lineHeight: fs(24), fontFamily: font.semiBold },
  versionValueAvailable: { color: "#4ade80" },
  versionValueFocused: { color: "#000" },
  dangerText: { color: "#dc2626" },
  versionNotes: { color: colors.textMuted, fontSize: fs(12), lineHeight: fs(19), fontFamily: font.regular, marginTop: s(4) },
  progressTrack: { height: s(4), borderRadius: 2, backgroundColor: "rgba(255,255,255,0.15)", marginTop: s(8), overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 2, backgroundColor: colors.accentRed },
  uiScaleNote: { color: colors.textFaint, fontSize: fs(12), lineHeight: fs(19), fontFamily: font.regular, marginTop: -s(8), marginBottom: s(18), paddingHorizontal: s(8) },
});
