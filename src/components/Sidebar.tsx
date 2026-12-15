import React, { useEffect, useRef, useState } from "react";
import { View, StyleSheet, findNodeHandle, NativeModules, NativeEventEmitter } from "react-native";
import { House, Search, LayoutGrid, Library, Settings } from "lucide-react-native";
import Focusable from "./Focusable";
import Logo from "./Logo";
import { SIDEBAR_LOGO, LOGO_SLOT, LOGO_WIDTH } from "../theme";
import { s } from "../scale";
import { registerSidebarHome, registerSidebarSections, useSettingsEntryHandle, useLibraryEntryHandle, useHomeEntryHandle, useSectionsEntryHandle, getSectionsEntryHandle } from "../focusRefs";
import { pushBackHandler } from "../backStack";
import type { SectionKind } from "../genres";

// "favorites" (Watch Later) and "history" (Watch History) used to be two separate icons/
// screens here - merged into one "library" entry/screen since they're both just "things this
// viewer has already engaged with", and having them side by side in one place is more useful
// than hunting between two icons for the same viewing session.
export type Section = "home" | "sections" | "library" | "search" | "settings";

// v265: clearer icons - a house, a clapperboard for films, a TV for series, shelves for the library.
const ITEMS: { section: Section; Icon: typeof House }[] = [
  { section: "home", Icon: House },
  { section: "search", Icon: Search },
  // v278: Films and Series became one "Sections" page; which of the two pops out of this icon
  // (SectionsWheel, drawn by App). It sits in the middle of the five, level with the screen's middle.
  { section: "sections", Icon: LayoutGrid },
  { section: "library", Icon: Library },
  { section: "settings", Icon: Settings },
];

interface Props {
  active: Section;
  onSelect: (s: Section) => void;
  sectionsKind: SectionKind;
  onSectionsKind: (k: SectionKind) => void;
  // The Sections icon has focus (the wheel shows) / the wheel is being turned (UP/DOWN switch).
  onSectionsWheel: (state: { visible: boolean; active: boolean }) => void;
}

export default function Sidebar({ active, onSelect, sectionsKind, onSectionsKind, onSectionsWheel }: Props) {
  const itemRefs = useRef<Array<View | null>>([]);
  // Refs aren't known until after the first mount, so nextFocusUp/Down (which need a real
  // node handle, not a ref object) can't be set on that first render - this just forces one
  // extra render once every icon has mounted, so the second render has real handles to give.
  const [, forceRerender] = useState(0);
  const hasTriggeredRerender = useRef(false);

  // `ref={(node) => ...}` written inline would build a brand-new function every render,
  // and React detaches+reattaches a ref whenever its identity changes - on *every* render,
  // not just mount. That called forceRerender on every single render unconditionally,
  // which is an infinite render loop: the crash-on-launch this replaces (Sidebar mounts the
  // instant "continue as guest" is pressed, so it happened almost immediately). Building
  // each callback once and reusing the same function identity every render means React only
  // calls it on genuine mount/unmount, and the trigger-once guard makes the extra render
  // fire exactly once even then.
  const setRefFns = useRef<Array<(node: View | null) => void> | null>(null);
  if (setRefFns.current === null) {
    setRefFns.current = ITEMS.map((_, i) => (node: View | null) => {
      itemRefs.current[i] = node;
      if (i === 0) registerSidebarHome(node);
      if (ITEMS[i].section === "sections") registerSidebarSections(node);
      if (i === ITEMS.length - 1 && node && !hasTriggeredRerender.current) {
        hasTriggeredRerender.current = true;
        forceRerender((t) => t + 1);
      }
    });
  }

  const settingsEntry = useSettingsEntryHandle();
  const libraryEntry = useLibraryEntryHandle();
  const homeEntry = useHomeEntryHandle();
  const sectionsEntry = useSectionsEntryHandle();

  // The Films/Series wheel: shown while the Sections icon has focus; OK on the icon turns it on,
  // then UP/DOWN switch (live) and OK / RIGHT go into the page, LEFT / BACK just stop.
  const [wheelVisible, setWheelVisible] = useState(false);
  const [wheelActive, setWheelActive] = useState(false);
  const kindRef = useRef(sectionsKind);
  kindRef.current = sectionsKind;
  useEffect(() => {
    onSectionsWheel({ visible: wheelVisible, active: wheelActive && wheelVisible });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wheelVisible, wheelActive]);
  const enterPage = () => {
    setWheelActive(false);
    // After the page has drawn the chosen kind's tiles.
    setTimeout(() => {
      const h = getSectionsEntryHandle();
      if (h != null) NativeModules.KeyEventBridge?.focusView?.(h);
    }, 60);
  };
  useEffect(() => {
    if (!wheelActive || !wheelVisible) return;
    const { KeyEventBridge } = NativeModules;
    KeyEventBridge?.setDpadNavActive(true);
    const sub = new NativeEventEmitter(KeyEventBridge).addListener("onNavKey", (event: any) => {
      const { direction, action } = event as { direction: "up" | "down" | "left" | "right"; action: "down" | "up" };
      if (action !== "down") return;
      if (direction === "up") {
        if (kindRef.current !== "movie") onSectionsKind("movie");
      } else if (direction === "down") {
        if (kindRef.current !== "series") onSectionsKind("series");
      } else if (direction === "right") {
        KeyEventBridge?.setDpadNavActive(false);
        enterPage();
      } else setWheelActive(false);
    });
    const popBack = pushBackHandler(() => {
      setWheelActive(false);
      return true;
    }, "SectionsWheel");
    return () => {
      sub.remove();
      popBack();
      KeyEventBridge?.setDpadNavActive(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wheelActive, wheelVisible]);
  const handleOf = (i: number) => {
    const node = itemRefs.current[i];
    return node ? findNodeHandle(node) ?? undefined : undefined;
  };

  return (
    <View style={styles.root} pointerEvents="box-none">
      <View style={styles.logo}>
        {/* Its own slot at the top-left (LOGO_SLOT) - page titles on this line start after it. */}
        <Logo height={SIDEBAR_LOGO.height} maxWidth={LOGO_WIDTH} />
      </View>
      <View style={styles.iconsWrap}>
        {ITEMS.map(({ section, Icon }, i) => (
          <Focusable
            key={section}
            ref={setRefFns.current![i]}
            scaleTo={1.12}
            onFocusChange={section === "sections" ? (f: boolean) => {
              setWheelVisible(f);
              if (!f) setWheelActive(false);
            } : undefined}
            onPress={() => {
              if (section === "sections") {
                if (wheelActive) enterPage();
                else {
                  // Opens the page (or goes back to its tiles from a genre) and turns the wheel on.
                  onSelect("sections");
                  setWheelActive(true);
                }
                return;
              }
              // v261: Home's icon while Home is already open takes focus to the slider's button
              // (native requestFocus - JS focus() is unreliable on the TV).
              if (section === "home" && active === "home" && homeEntry != null) {
                NativeModules.KeyEventBridge?.focusView?.(homeEntry);
                return;
              }
              onSelect(section);
            }}
            style={styles.btn}
            // Explicit vertical routing instead of Android's geometric guess - the sidebar's
            // 6 icons are close enough together that nearest-neighbor sometimes picked a
            // non-adjacent one (reported as "up" from the 2nd icon landing on the last one).
            // Clamped at both ends (self-reference) so up from the top / down from the bottom
            // is a no-op instead of wrapping around.
            nextFocusUp={i > 0 ? handleOf(i - 1) : handleOf(0)}
            nextFocusDown={i < ITEMS.length - 1 ? handleOf(i + 1) : handleOf(ITEMS.length - 1)}
            nextFocusRight={
              section === "settings" && active === "settings"
                ? settingsEntry ?? undefined
                : active === "home"
                  ? homeEntry ?? undefined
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
              // No focusShadowTight - btnFocused already turns this solid white, and a white
              // glow behind an already-white fill is redundant at best (rendered as a visible
              // hatch artifact on at least one real device).
              <View
                style={[
                  styles.btnInner,
                  active === section && !focused && styles.btnActiveInner,
                  focused && styles.btnFocused,
                ]}
              >
                <Icon size={s(21)} color={focused ? "#000" : active === section ? "#fff" : "rgba(255,255,255,0.55)"} strokeWidth={active === section || focused ? 2.3 : 2} />
                {/* The open section: a short white line under its icon. */}
                {active === section && !focused && <View style={styles.activeMark} />}
              </View>
            )}
          </Focusable>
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
  btn: { width: s(46), height: s(46) },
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
