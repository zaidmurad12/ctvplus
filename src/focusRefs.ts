import { useEffect, useState } from "react";
import { findNodeHandle } from "react-native";

// Holds the Sidebar's "Home" button native node handle once Sidebar mounts, so any screen's
// leftmost-column focusable (hero buttons, a rail's first card, a grid's first column) can
// set nextFocusLeft={sidebarFocus.homeHandle} and reliably land on Home when the user
// presses left/back toward the sidebar - instead of Android's geometric nearest-neighbor
// guess, which was picking whichever icon happened to sit closest to wherever focus already
// was, unpredictably.
export const sidebarFocus: { homeHandle: number | null; homeNode: { focus?: () => void } | null } = { homeHandle: null, homeNode: null };

export function registerSidebarHome(instance: unknown) {
  sidebarFocus.homeHandle = findNodeHandle(instance as any) ?? null;
  // The view itself too, for an imperative focus() where nextFocusLeft isn't honoured (HomeHero).
  sidebarFocus.homeNode = (instance as { focus?: () => void } | null) ?? null;
}

// Sidebar and the screen consuming this both mount in the same commit, so
// sidebarFocus.homeHandle is still null on a consumer's first render. A single 50ms retry used
// to be enough to pick up the handle Sidebar's own ref callback set in the meantime, but under
// real-world load (whatever else is happening on the JS thread right after a screen switch) that
// one attempt can still find it null and this hook never tries again - permanently leaving every
// nextFocusLeft on that screen unset for the rest of its mounted lifetime, silently falling back
// to Android's own unreliable geometric guess (reported as home rows "still linked to each other
// from the left" - LEFT was reaching a neighboring row instead of the sidebar). Retrying several
// times with a real gap between attempts covers a slow mount without waiting forever if the
// sidebar genuinely never registers one.
export function useSidebarHomeHandle(): number | null {
  const [, rerender] = useState(0);
  useEffect(() => {
    if (sidebarFocus.homeHandle != null) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // No attempt cap - giving up after a fixed window traded one failure mode (a slow-to-
    // register sidebar) for another (nextFocusLeft permanently unset for the rest of this
    // screen's mounted lifetime, silently falling back to Android's geometric guess - reported
    // as rows escaping into whichever other row happens to sit nearest). Sidebar and this screen
    // are separate lazy-loaded modules resolving on their own schedules; polling costs nothing
    // once the value is found (the timer just stops), so there's no real downside to trying
    // indefinitely instead of guessing how long is "enough".
    const tryAgain = () => {
      if (sidebarFocus.homeHandle != null) {
        rerender((t) => t + 1);
        return;
      }
      timer = setTimeout(tryAgain, 100);
    };
    timer = setTimeout(tryAgain, 100);
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, []);
  return sidebarFocus.homeHandle;
}

// Settings' first nav item ("إعدادات النظام") - RIGHT from the sidebar's Settings icon goes here.
// That icon sits low in the sidebar, level with Settings' last row, so Android's geometric guess
// picked that row (the available-titles toggle) instead of the top of the page.
export const settingsFocus: { entryHandle: number | null } = { entryHandle: null };
const settingsListeners = new Set<() => void>();
export function registerSettingsEntry(instance: unknown) {
  const handle = instance ? findNodeHandle(instance as any) ?? null : null;
  if (handle === settingsFocus.entryHandle) return;
  settingsFocus.entryHandle = handle;
  settingsListeners.forEach((fn) => fn());
}
export function useSettingsEntryHandle(): number | null {
  const [, rerender] = useState(0);
  useEffect(() => {
    const fn = () => rerender((t) => t + 1);
    settingsListeners.add(fn);
    return () => {
      settingsListeners.delete(fn);
    };
  }, []);
  return settingsFocus.entryHandle;
}

// My List's first card ("continue watching", else the first favourite) - RIGHT from the sidebar
// lands there while My List is open. Without it Android picked the favourites (level with the
// sidebar icon), and "continue watching" above them was out of reach.
const libraryFocus: { entryHandle: number | null } = { entryHandle: null };
const libraryListeners = new Set<() => void>();
export function registerLibraryEntry(instance: unknown) {
  const handle = instance ? findNodeHandle(instance as any) ?? null : null;
  if (handle === libraryFocus.entryHandle) return;
  libraryFocus.entryHandle = handle;
  libraryListeners.forEach((fn) => fn());
}
export function useLibraryEntryHandle(): number | null {
  const [, rerender] = useState(0);
  useEffect(() => {
    const fn = () => rerender((t) => t + 1);
    libraryListeners.add(fn);
    return () => {
      libraryListeners.delete(fn);
    };
  }, []);
  return libraryFocus.entryHandle;
}

// Home's slider button - the sidebar's Home icon sends focus here (OK or RIGHT) while Home is open.
const homeEntryFocus: { handle: number | null } = { handle: null };
const homeEntryListeners = new Set<() => void>();
export function registerHomeEntry(instance: unknown) {
  const handle = instance ? findNodeHandle(instance as any) ?? null : null;
  if (handle === homeEntryFocus.handle) return;
  homeEntryFocus.handle = handle;
  homeEntryListeners.forEach((fn) => fn());
}
export function useHomeEntryHandle(): number | null {
  const [, rerender] = useState(0);
  useEffect(() => {
    const fn = () => rerender((t) => t + 1);
    homeEntryListeners.add(fn);
    return () => {
      homeEntryListeners.delete(fn);
    };
  }, []);
  return homeEntryFocus.handle;
}

// v287: a home row's "View more" page covers Home while it's open - RIGHT from the sidebar lands on
// its first title (Home's own slider button is hidden under it then, and focusing it lost control).
const categoryEntryFocus: { handle: number | null } = { handle: null };
const categoryEntryListeners = new Set<() => void>();
export function registerCategoryEntry(instance: unknown) {
  const handle = instance ? findNodeHandle(instance as any) ?? null : null;
  if (handle === categoryEntryFocus.handle) return;
  categoryEntryFocus.handle = handle;
  categoryEntryListeners.forEach((fn) => fn());
}
export function useCategoryEntryHandle(): number | null {
  const [, rerender] = useState(0);
  useEffect(() => {
    const fn = () => rerender((t) => t + 1);
    categoryEntryListeners.add(fn);
    return () => {
      categoryEntryListeners.delete(fn);
    };
  }, []);
  return categoryEntryFocus.handle;
}
// The "View more" card the page was opened from - closing the page puts focus back on it.
export const moreCardFocus: { handle: number | null } = { handle: null };

// v278: the Sections page's first tile (or, on a genre's page, its first language chip) - RIGHT
// from the sidebar lands there while Sections is open.
const sectionsFocus: { entryHandle: number | null } = { entryHandle: null };
const sectionsListeners = new Set<() => void>();
export function registerSectionsEntry(instance: unknown) {
  const handle = instance ? findNodeHandle(instance as any) ?? null : null;
  if (handle === sectionsFocus.entryHandle) return;
  sectionsFocus.entryHandle = handle;
  sectionsListeners.forEach((fn) => fn());
}
export function getSectionsEntryHandle(): number | null {
  return sectionsFocus.entryHandle;
}
export function useSectionsEntryHandle(): number | null {
  const [, rerender] = useState(0);
  useEffect(() => {
    const fn = () => rerender((t) => t + 1);
    sectionsListeners.add(fn);
    return () => {
      sectionsListeners.delete(fn);
    };
  }, []);
  return sectionsFocus.entryHandle;
}

// The sidebar's Sections icon - LEFT from the Sections pages' first column goes back to it.
const sidebarSections: { handle: number | null } = { handle: null };
const sidebarSectionsListeners = new Set<() => void>();
export function registerSidebarSections(instance: unknown) {
  const handle = instance ? findNodeHandle(instance as any) ?? null : null;
  if (handle === sidebarSections.handle) return;
  sidebarSections.handle = handle;
  sidebarSectionsListeners.forEach((fn) => fn());
}
export function useSidebarSectionsHandle(): number | null {
  const [, rerender] = useState(0);
  useEffect(() => {
    const fn = () => rerender((t) => t + 1);
    sidebarSectionsListeners.add(fn);
    return () => {
      sidebarSectionsListeners.delete(fn);
    };
  }, []);
  return sidebarSections.handle;
}

// v283: the sidebar's Settings icon - LEFT from the Settings page's rows goes back to it.
const sidebarSettings: { handle: number | null } = { handle: null };
const sidebarSettingsListeners = new Set<() => void>();
export function registerSidebarSettings(instance: unknown) {
  const handle = instance ? findNodeHandle(instance as any) ?? null : null;
  if (handle === sidebarSettings.handle) return;
  sidebarSettings.handle = handle;
  sidebarSettingsListeners.forEach((fn) => fn());
}
export function useSidebarSettingsHandle(): number | null {
  const [, rerender] = useState(0);
  useEffect(() => {
    const fn = () => rerender((t) => t + 1);
    sidebarSettingsListeners.add(fn);
    return () => {
      sidebarSettingsListeners.delete(fn);
    };
  }, []);
  return sidebarSettings.handle;
}
export function getSettingsEntryHandle(): number | null {
  return settingsFocus.entryHandle;
}
