import React, { useEffect, useRef, useState } from "react";
import { View, StyleSheet, findNodeHandle, NativeModules, NativeEventEmitter } from "react-native";
import { House, Search, LayoutGrid, Library, Settings, Clapperboard, TvMinimal } from "lucide-react-native";
import Focusable from "./Focusable";
import Logo from "./Logo";
import { SIDEBAR_LOGO, LOGO_SLOT, LOGO_WIDTH } from "../theme";
import { s } from "../scale";
import {
  registerSidebarHome,
  registerSidebarSections,
  registerSidebarSettings,
  useLibraryEntryHandle,
  useHomeEntryHandle,
  useCategoryEntryHandle,
  useSectionsEntryHandle,
  useSettingsEntryHandle,
  getSectionsEntryHandle,
  getSettingsEntryHandle,
} from "../focusRefs";
import { pushBackHandler } from "../backStack";
import type { SectionKind } from "../genres";
import { SETTINGS_TABS, type SettingsTab } from "../settingsTabs";
import type { WheelOption } from "./SidebarWheel";
import type { Lang } from "../i18n";

// "favorites" (Watch Later) and "history" (Watch History) used to be two separate icons/
// screens here - merged into one "library" entry/screen since they're both just "things this
// viewer has already engaged with", and having them side by side in one place is more useful
// than hunting between two icons for the same viewing session.
export type Section = "home" | "sections" | "library" | "search" | "settings";

// v265: clearer icons - a house, shelves for the library. v278: Films and Series became one
// "Sections" page; v283: Settings opens a list too (v285: back in the icon stack, last). Both open a
// short list next to the icon (SidebarWheel, drawn by App) to pick what to show.
const ITEMS: { section: Section; Icon: typeof House }[] = [
  { section: "home", Icon: House },
  { section: "search", Icon: Search },
  { section: "sections", Icon: LayoutGrid },
  { section: "library", Icon: Library },
  { section: "settings", Icon: Settings },
];
const BTN = s(46);

type WheelKind = "sections" | "settings";
export interface WheelState {
  kind: WheelKind | null;
  title: string;
  // The option already open.
  current: number;
  options: WheelOption[];
  index: number;
  anchorY: number;
}

interface Props {
  active: Section;
  lang: Lang;
  onSelect: (s: Section) => void;
  sectionsKind: SectionKind;
  onSectionsKind: (k: SectionKind) => void;
  settingsTab: SettingsTab;
  onSettingsTab: (t: SettingsTab) => void;
  // What the pop-out list shows (kind null = closed).
  onWheel: (state: WheelState) => void;
  // v287: a home row's "View more" page is open over Home.
  homeCovered?: boolean;
}

export default function Sidebar({ active, lang, onSelect, sectionsKind, onSectionsKind, settingsTab, onSettingsTab, onWheel, homeCovered = false }: Props) {
  const itemRefs = useRef<Array<View | null>>([]);
  // Refs aren't known until after the first mount, so nextFocusUp/Down (which need a real
  // node handle, not a ref object) can't be set on that first render - this just forces one
  // extra render once every icon has mounted, so the second render has real handles to give.
  const [, forceRerender] = useState(0);
  const hasTriggeredRerender = useRef(false);

  // `ref={(node) => ...}` written inline would build a brand-new function every render,
  // and React detaches+reattaches a ref whenever its identity changes - on *every* render,
  // not just mount. Building each callback once means React only calls it on genuine
  // mount/unmount, and the trigger-once guard makes the extra render fire exactly once.
  const setRefFns = useRef<Array<(node: View | null) => void> | null>(null);
  if (setRefFns.current === null) {
    setRefFns.current = ITEMS.map((_, i) => (node: View | null) => {
      itemRefs.current[i] = node;
      if (i === 0) registerSidebarHome(node);
      if (ITEMS[i].section === "sections") registerSidebarSections(node);
      if (ITEMS[i].section === "settings") registerSidebarSettings(node);
      if (i === ITEMS.length - 1 && node && !hasTriggeredRerender.current) {
        hasTriggeredRerender.current = true;
        forceRerender((t) => t + 1);
      }
    });
  }

  const settingsEntry = useSettingsEntryHandle();
  const libraryEntry = useLibraryEntryHandle();
  const homeEntry = useHomeEntryHandle();
  const categoryEntry = useCategoryEntryHandle();
  const sectionsEntry = useSectionsEntryHandle();

  // Where each icon's middle sits on screen (the list is centred on it).
  const iconY = useRef<number[]>([]);

  const ar = lang === "ar";
  const optionsFor = (kind: WheelKind): WheelOption[] =>
    kind === "sections"
      ? [
          { key: "movie", label: ar ? "أفلام" : "Films", hint: ar ? "كل الأفلام حسب التصنيف" : "Every film by genre", Icon: Clapperboard },
          { key: "series", label: ar ? "مسلسلات" : "Series", hint: ar ? "كل المسلسلات حسب التصنيف" : "Every series by genre", Icon: TvMinimal },
        ]
      : SETTINGS_TABS.map((t) => ({ key: t.key, label: ar ? t.ar : t.en, hint: ar ? t.arHint : t.enHint, Icon: t.Icon }));

  // v280/v283: OK on the Sections or Settings icon opens its list; UP/DOWN move through it right
  // away (only the list changes), RIGHT or OK opens the option it is on; LEFT / BACK close it.
  const currentOf = (kind: WheelKind) =>
    kind === "sections" ? (sectionsKind === "series" ? 1 : 0) : Math.max(0, SETTINGS_TABS.findIndex((t) => t.key === settingsTab));
  const [wheel, setWheel] = useState<WheelKind | null>(null);
  const [pick, setPick] = useState(0);
  const stateRef = useRef({ wheel, pick });
  stateRef.current = { wheel, pick };
  useEffect(() => {
    const options = wheel ? optionsFor(wheel) : [];
    const i = wheel ? ITEMS.findIndex((it) => it.section === wheel) : -1;
    const title = wheel === "sections" ? (ar ? "الأقسام" : "Sections") : ar ? "الإعدادات" : "Settings";
    onWheel({ kind: wheel, title, current: wheel ? currentOf(wheel) : 0, options, index: pick, anchorY: i >= 0 ? iconY.current[i] ?? 0 : 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wheel, pick, lang]);
  const openWheel = (kind: WheelKind) => {
    setPick(currentOf(kind));
    setWheel(kind);
  };
  const enterPage = () => {
    const { wheel: kind, pick: i } = stateRef.current;
    if (!kind) return;
    setWheel(null);
    if (kind === "sections") onSectionsKind(i === 1 ? "series" : "movie");
    else onSettingsTab(SETTINGS_TABS[i].key);
    onSelect(kind);
    // Once the page has drawn what was picked (the first visit also loads the page itself).
    const entry = kind === "sections" ? getSectionsEntryHandle : getSettingsEntryHandle;
    let tries = 0;
    const tryFocus = () => {
      const h = entry();
      if (h != null) NativeModules.KeyEventBridge?.focusView?.(h);
      else if (++tries < 8) setTimeout(tryFocus, 120);
    };
    setTimeout(tryFocus, 120);
  };
  useEffect(() => {
    if (!wheel) return;
    const count = optionsFor(wheel).length;
    const { KeyEventBridge } = NativeModules;
    KeyEventBridge?.setDpadNavActive(true);
    const sub = new NativeEventEmitter(KeyEventBridge).addListener("onNavKey", (event: any) => {
      const { direction, action } = event as { direction: "up" | "down" | "left" | "right"; action: "down" | "up" };
      if (action !== "down") return;
      if (direction === "up") setPick((p) => Math.max(0, p - 1));
      else if (direction === "down") setPick((p) => Math.min(count - 1, p + 1));
      else if (direction === "right") {
        KeyEventBridge?.setDpadNavActive(false);
        enterPage();
      } else setWheel(null);
    });
    const popBack = pushBackHandler(() => {
      setWheel(null);
      return true;
    }, "SidebarWheel");
    return () => {
      sub.remove();
      popBack();
      KeyEventBridge?.setDpadNavActive(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wheel]);
  const handleOf = (i: number) => {
    const node = itemRefs.current[i];
    return node ? findNodeHandle(node) ?? undefined : undefined;
  };

  const renderItem = (i: number) => {
    const { section, Icon } = ITEMS[i];
    const hasWheel = section === "sections" || section === "settings";
    return (
      <Focusable
        key={section}
        ref={setRefFns.current![i]}
        scaleTo={1.12}
        onFocusChange={
          hasWheel
            ? (f: boolean) => {
                if (!f && stateRef.current.wheel === section) setWheel(null);
              }
            : undefined
        }
        onPress={() => {
          if (hasWheel) {
            if (wheel === section) enterPage();
            else openWheel(section as WheelKind);
            return;
          }
          // v261: Home's icon while Home is already open takes focus to the slider's button
          // (native requestFocus - JS focus() is unreliable on the TV).
          if (section === "home" && active === "home" && homeEntry != null) {
            // v287: with "View more" open, Home's slider is hidden under it - focusing it lost
            // control. Close the page first (onSelect), then go to the slider once Home shows.
            if (homeCovered) {
              onSelect("home");
              [80, 250, 500].forEach((ms) => setTimeout(() => NativeModules.KeyEventBridge?.focusView?.(homeEntry), ms));
              return;
            }
            NativeModules.KeyEventBridge?.focusView?.(homeEntry);
            return;
          }
          onSelect(section);
        }}
        style={styles.btn}
        // Explicit vertical routing instead of Android's geometric guess, clamped at both ends.
        nextFocusUp={i > 0 ? handleOf(i - 1) : handleOf(0)}
        nextFocusDown={i < ITEMS.length - 1 ? handleOf(i + 1) : handleOf(ITEMS.length - 1)}
        nextFocusRight={
          active === "settings"
            ? settingsEntry ?? undefined
            : active === "home"
              ? (homeCovered ? categoryEntry : homeEntry) ?? undefined
              : active === "library"
                ? libraryEntry ?? undefined
                : active === "sections"
                  ? sectionsEntry ?? undefined
                  : undefined
        }
        focusRadius={s(12)}
        clipFocusOverflow
      >
        {(focused: boolean) => (
          <View style={[styles.btnInner, active === section && !focused && styles.btnActiveInner, focused && styles.btnFocused]}>
            <Icon size={s(21)} color={focused ? "#000" : active === section ? "#fff" : "rgba(255,255,255,0.55)"} strokeWidth={active === section || focused ? 2.3 : 2} />
            {/* The open section: a short white line under its icon. */}
            {active === section && !focused && <View style={styles.activeMark} />}
          </View>
        )}
      </Focusable>
    );
  };

  return (
    <View style={styles.root} pointerEvents="box-none">
      <View style={styles.logo}>
        {/* Its own slot at the top-left (LOGO_SLOT) - page titles on this line start after it. */}
        <Logo height={SIDEBAR_LOGO.height} maxWidth={LOGO_WIDTH} />
      </View>
      <View style={styles.iconsWrap}>
        {ITEMS.map((_, i) => (
          <View
            key={ITEMS[i].section}
            onLayout={(e) => {
              iconY.current[i] = e.nativeEvent.layout.y + BTN / 2;
            }}
          >
            {renderItem(i)}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    width: s(88),
    zIndex: 40,
    alignItems: "center",
  },
  // Fixed at the top of the sidebar's own column, independent of the icon stack below - the
  // icons stay centered on the full column height exactly as before; this doesn't compete
  // with that centering for space. Lowered (was 24, then 36) - per explicit follow-up request,
  // to land level with "أفلام"/"مسلسلات"/"إعدادات" 's own title (and the filter row beside it on
  // that same line), which sit at paddingTop 40-44 across every sidebar-adjacent screen (see
  // BrowseScreen's own headerRow comment) - this Logo's own fixed 32px height (unlike everything
  // else here, not run through s()) means its exact centered position shifts slightly relative to
  // scaled text as the UI-scale setting changes, so this may need one more nudge at a different
  // scale than the default (0.9) this was tuned against.
  logo: { position: "absolute", top: s(SIDEBAR_LOGO.top), left: s(LOGO_SLOT.left), width: s(LOGO_SLOT.width), alignItems: "flex-start" },
  iconsWrap: { flex: 1, alignItems: "center", justifyContent: "center", gap: s(16) },
  btn: { width: BTN, height: BTN },
  // A background from the first frame (transparent): one set only later drew square on Android.
  btnInner: {
    width: s(46),
    height: s(46),
    borderRadius: s(12),
    backgroundColor: "rgba(255,255,255,0)",
    alignItems: "center",
    justifyContent: "center",
  },
  btnActiveInner: { backgroundColor: "rgba(255,255,255,0.12)" },
  btnFocused: { backgroundColor: "#fff" },
  activeMark: { position: "absolute", bottom: s(4), width: s(12), height: s(2), borderRadius: s(1), backgroundColor: "#fff" },
});
