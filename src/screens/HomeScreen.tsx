import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, Animated, Easing, NativeModules, findNodeHandle } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import type { Category, Movie } from "../api";
import { COMING_SOON_CATEGORY_ID, HOME_ROW_MAX_ITEMS, TOP_TEN_CATEGORY_ID } from "../api";
import Focusable from "../components/Focusable";
import MovieCard, { ExpandedPanel, WideCard, type ResumeInfo } from "../components/MovieCard";
import Clock from "../components/Clock";
import FocusRing from "../components/FocusRing";
import HomeHero, { HERO_HEIGHT, FIRST_ROW_TOP } from "../components/HomeHero";
import { colors, font, spacing, SIDEBAR_LOGO } from "../theme";
import { s, fs } from "../scale";
import { Lang, pickText } from "../i18n";
import { useSidebarHomeHandle, registerHomeEntry, moreCardFocus } from "../focusRefs";
import { useFocusClamp } from "../useFocusClamp";
import { useProgressiveReveal } from "../useProgressiveReveal";
import { buildContinueItems, continueLeft, continueWhere, type ContinueItem } from "../continueWatching";
import { loadWatchProgressMap } from "../watchProgress";
import { useSeasonArt } from "../seasonArt";

// The server names this specific category "recent" (see server.ts's categories array) - kept
// first in the row order below.
const RECENT_CATEGORY_ID = "recent";
// v300: what was started and not finished, right after "Coming soon" (v302 - it was the first row).
// Built on the TV (see continueWatching.ts), so it isn't one of the server's categories.
const CONTINUE_CATEGORY_ID = "continue-watching";
const CONTINUE_MAX = 12;
// Every row below is styled to this same fixed height, title included - kept only so every row
// looks visually consistent regardless of its own title length/content, *not* relied on for the
// scroll math anymore (see rowOffsets/scrollToRow's own comment on why: an assumed height fed
// straight into an arithmetic offset, unlike a real per-row onLayout measurement, has no way to
// self-correct if that assumption is even slightly off, and that error compounds by one row's
// worth with every row scrolled past - reported as row-to-row navigation feeling imprecise/not
// smooth, exactly the class of bug BrowseScreen's own rows deliberately measure their way around
// instead of computing).
// Lowered significantly (was 320) - per explicit request. This is a fixed height per row
// (rowBlock below), not a shrink-wrap to content, so the gap between consecutive rows was
// whatever slack sat between each row's own actual content (title + strip) and this number - the
// tighter this is to that real content height, the less empty space shows between rows.
// Poster rows: title + strip (poster + its title/meta underneath).
const ROW_HEIGHT = s(336);
// A row further than this from the currently-focused row doesn't render its own card Images yet
// (see revealImages's own use below) - the same lever BrowseScreen's own IMAGE_REVEAL_RADIUS uses
// for the same reason, just a smaller radius: unlike that screen's grid, only one row here is ever
// even visible at a time, so only the current row and its immediate neighbors (the only ones a
// single up/down press could actually reach next) are worth keeping image-ready.
// Was 2 (5 rows' worth, up to ~100 resident backdrop images across rows of up to 20 cards each) -
// reported as stutter while scrolling between rows, the same class of concurrent-decode cost
// BrowseScreen's own IMAGE_REVEAL_RADIUS was just tightened for. 1 still keeps both neighbors a
// single up/down press could reach ready ahead of time, just without the second ring beyond that.
const ROW_REVEAL_RADIUS = 1;
// Each row builds its first ROW_WINDOW_START cards and adds
// ROW_WINDOW_STEP more as focus comes within ROW_WINDOW_AHEAD of the last built one - about 40
// cards on Home instead of all 100 at once (5 rows x 20). Proven behind the experimental switch
// (v180): Home went from 343-711 to 612-763 frames per 20s on the TV.
const ROW_WINDOW_START = 10;
// v265: about 5 posters / 3 wide cards fit on screen - building 14 of each up front was mostly
// off-screen work (each card is a Focusable + image + gradient + text). More are still built ahead
// as focus moves along (ROW_WINDOW_AHEAD).
const WIDE_WINDOW_START = 6;
const ROW_WINDOW_STEP = 6;
const ROW_WINDOW_AHEAD = 7;
// Every card in a row is a live view (Focusable + gradient + text + image), so this is the single biggest
// lever on how smooth moving between cards feels: 40 per row (tried for long imported lists) made
// navigation visibly heavier than the original 20.
// Imported from api.ts (not defined here) - sectionsToCategories there needs the exact same
// number to decide whether a row's own "View more" card should appear at all.
const ROW_MAX_ITEMS = HOME_ROW_MAX_ITEMS;
const INITIAL_ROWS = 3;
// Home rows show portrait posters; the focused one turns into a landscape panel in its place (the
// portrait poster is covered), and the posters after it slide right to make room.
const RAIL_POSTER_W = s(160);
const RAIL_POSTER_H = Math.round(RAIL_POSTER_W * 1.5);
const RAIL_CARD_MARGIN = s(8); // MovieCard's own side margin
const RAIL_STEP = RAIL_POSTER_W + 2 * RAIL_CARD_MARGIN;
const RAIL_PANEL_W = Math.round((RAIL_POSTER_H * 16) / 9);
const RAIL_PAD_TOP = s(16);
const STRIP_PAD_RIGHT = s(24);
const RAIL_EXPAND_DELAY_MS = 420;
// v286: the focused row no longer grows (v279-v285) - scaling a whole row of pictures was heavy on
// the TV, softened the posters, and its geometry is what sent the outline off screen.
// The first row (v255, Apple TV style): wide 16:9 cards drawn over the slider's faded bottom.
const WIDE_W = s(330);
const WIDE_H = Math.round((WIDE_W * 9) / 16);
const WIDE_STEP = WIDE_W + 2 * RAIL_CARD_MARGIN;
// v300: the top ten row - a big numeral stands before each poster, its edge tucked behind it. The
// numeral's box is placed by the font's own ascent (1.303 em) so its foot sits on the poster's.
const RANK_LEAD = s(96);
const RANK_BOX_W = RANK_LEAD + RAIL_CARD_MARGIN + s(16);
const RANK_SIZE = s(170);
const RANK_SIZE_TEN = s(104);
const RANK_ASCENT = 1.303;
// Title + strip padding + card + its two text lines under it.
const WIDE_ROW_HEIGHT = s(304);
// Where a row's title lands when focus moves into it: just under the logo line, with the bottom of
// the row above still showing - the slider has scrolled away by then.
const ROW_TOP_INSET = s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height + s(34);
// v290: once focus is in the rows, the screen's top edge (the logo's line, above where a focused
// row's title lands) is painted over in the background colour, fading out just above that title -
// posters of the rows scrolled up no longer show half-cut behind the logo. Only the edge is covered:
// at the last rows (where the list can't scroll further) the rows above stay visible. (v289 hid every
// row above the focused one instead, which left the screen black at the bottom of the list.)
const TOP_EDGE_HEIGHT = ROW_TOP_INSET - s(6);
const TOP_EDGE_COLORS = [colors.bg, colors.bg, "rgba(0,0,0,0)"];
const TOP_EDGE_STOPS = [0, 0.72, 1];
// Debounce for committing the current row (image reveal) after focus settles - see onRowFocusChange.
const ROW_SETTLE_MS = 320;

interface Props {
  heroMovies: Movie[];
  categories: Category[];
  // For the "continue watching" row (see continueWatching.ts).
  history: Movie[];
  lastEpisodes: Record<string, string>;
  lang: Lang;
  onSelectMovie: (movie: Movie) => void;
  // The slider's Play button (films): opens the title's page and starts playback there.
  onPlayMovie: (movie: Movie) => void;
  // The slider's "+" button (Watch Later).
  savedIds: Set<string>;
  onToggleSave: (movie: Movie) => void;
  // The "View more" card at the end of a row: opens that row's full list.
  onOpenCategory: (category: Category) => void;
  // False whenever Home is mounted but not what the viewer is looking at (another section, a details
  // page, a person page) - it stays mounted underneath, hidden, so its slider's rotation must stop or
  // it keeps decoding a full-size backdrop every few seconds behind whatever they are actually using.
  active: boolean;
  // True while another screen (a title's details page) covers Home. The card rows are then taken out
  // of the screen's drawing tree (display:none - React keeps them, so nothing is rebuilt). Kept
  // attached but merely transparent, every frame drawn on the details page - each focus animation -
  // still walked all of Home's hundreds of cards and images underneath: measured on the TV as the
  // UI thread congested for the whole time a details page was open.
  detached?: boolean;
}

export interface HomeScreenHandle {
  scrollToTop: () => void;
}

// The page is one vertical list: the slider (HomeHero - the featured titles, with a "View details"
// button) at the top, then one row per category, every row the same: portrait posters, the focused
// one opening into a landscape card at the row's start while the row slides along under it. Moving
// down from the slider scrolls it away; each row then lands just under the logo (ROW_TOP_INSET).
//
// Deliberately reuses the exact navigation mechanism the previous design (and BrowseScreen's own
// rows) already proved reliable rather than inventing a new one: real Android focus search moves
// between rows (every row stays permanently mounted, nothing is swapped in/out), and a plain
// reactive, animated scrollTo follows whichever row's card just gained focus, targeting that row's
// own *measured* position (via its own onLayout, exactly like BrowseScreen's own rows) rather than
// a computed one - the same mechanism that's already smooth everywhere else it's used in this app,
// satisfying "the transition between rows should be a smooth slide" without a bespoke animation of
// its own to get wrong.
const HomeScreen = React.forwardRef<HomeScreenHandle, Props>(function HomeScreen(
  { heroMovies, categories, history, lastEpisodes, lang, onSelectMovie, onPlayMovie, savedIds, onToggleSave, onOpenCategory, active, detached = false },
  ref
) {
  const homeHandle = useSidebarHomeHandle();

  // v300: "continue watching" - worked out again each time Home comes back on screen, never while
  // it is covered (the player saves progress every half minute). null until first read.
  const [continueItems, setContinueItems] = useState<ContinueItem[] | null>(null);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    loadWatchProgressMap()
      .catch(() => ({}))
      .then((map) => {
        if (!alive) return;
        const next = buildContinueItems(history, map, lastEpisodes, CONTINUE_MAX);
        setContinueItems((prev) => (prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      });
    return () => {
      alive = false;
    };
  }, [active, history, lastEpisodes]);
  const continueSeasons = useMemo(() => {
    const out: Record<string, number> = {};
    for (const item of continueItems ?? []) if (item.movie.type === "series" && item.season) out[item.movie.id] = item.season;
    return out;
  }, [continueItems]);
  const seasonArt = useSeasonArt(continueSeasons);
  const resumeInfo = useMemo<ResumeInfo[]>(
    () =>
      (continueItems ?? []).map((item) => ({
        fraction: item.fraction,
        where: continueWhere(item, lang),
        left: continueLeft(item, lang),
        backdrop: seasonArt[item.movie.id]?.backdrop,
      })),
    [continueItems, seasonArt, lang]
  );
  const hasContinue = !!continueItems?.length && heroMovies.length > 0;
  const continueRow = useMemo<Category | null>(
    () => (hasContinue ? { id: CONTINUE_CATEGORY_ID, titleAr: "متابعة المشاهدة", titleEn: "Continue watching", items: continueItems!.map((c) => c.movie) } : null),
    [hasContinue, continueItems]
  );

  // "recent" kept first, every
  // other category following in whatever order the server sent them. Falls back to a single
  // synthetic "featured" row built from heroMovies only if the server sent no categories at all -
  // an edge case (a totally empty catalog), not the normal shape, but one this screen's own props
  // still need to degrade into something rather than rendering nothing.
  const rows = useMemo(() => {
    const soon = categories.find((c) => c.id === COMING_SOON_CATEGORY_ID);
    const recent = categories.find((c) => c.id === RECENT_CATEGORY_ID);
    const rest = categories.filter((c) => c.id !== RECENT_CATEGORY_ID && c.id !== COMING_SOON_CATEGORY_ID);
    // v276: "Coming soon" sits above Newest.
    const ordered = [...(recent ? [recent] : []), ...rest];
    const resume = continueRow ? [continueRow] : [];
    if (!ordered.length && !soon && heroMovies.length) {
      return [
        ...resume,
        {
          id: "featured",
          titleAr: "مميز",
          titleEn: "Featured",
          items: heroMovies,
        } as Category,
      ];
    }
    return [...(soon ? [soon] : []), ...resume, ...ordered];
  }, [categories, heroMovies, continueRow]);
  // "Coming soon" titles (only a trailer so far) appear in the slider and their own row only.
  const rowItems = useMemo(
    () =>
      rows.map((cat) =>
        (cat.items || []).filter((m) => cat.id === COMING_SOON_CATEGORY_ID || cat.id === CONTINUE_CATEGORY_ID || !m.comingSoon).slice(0, ROW_MAX_ITEMS)
      ),
    [rows]
  );
  // Built a few rows at a time: mounting every row's cards in one go took seconds on the TV, and
  // Home is rebuilt after every playback (it's unmounted during it, for memory). The first rows -
  // all that's on screen - come in the first pass, the rest in small batches right after.
  const [builtRows, setBuiltRows] = useState(INITIAL_ROWS);
  useEffect(() => {
    if (builtRows >= rows.length) return;
    const timer = setTimeout(() => setBuiltRows((n) => n + 2), 80);
    return () => clearTimeout(timer);
  }, [builtRows, rows.length]);

  // Populated once, on the very first row's very first card - the sidebar's own Home icon
  // (useImperativeHandle below) imperatively refocuses this the same one-shot way BrowseScreen's
  // own filter-bar transitions do (see retryFocus's own comment), since scrolling back to the top
  // alone doesn't also move real focus back there on its own.
  const firstCardRef = useRef<View | null>(null);

  // Which row is current, for revealImages below - a separate piece of *state* (not just the
  // lastScrolledTo ref, which exists purely to guard against redundant scrollTo calls and isn't
  // itself something a render can react to).
  const [currentRowIndex, setCurrentRowIndex] = useState(0);
  // The row focus is in RIGHT NOW (currentRowIndex above is debounced for the heavier work) - the
  // row focus just left slides back to its start immediately, so coming back lands on its first card.
  // -1 while the slider's button has focus.
  const [railRow, setRailRow] = useState(-1);
  const [reattachRadius, setReattachRadius] = useState<number | null>(null);
  useEffect(() => {
    if (detached) {
      setReattachRadius(0);
      return;
    }
    if (reattachRadius == null) return;
    if (reattachRadius > rows.length) {
      setReattachRadius(null);
      return;
    }
    const timer = setTimeout(() => setReattachRadius((r) => (r == null ? null : r + 1)), 60);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rows.length only bounds the steps
  }, [detached, reattachRadius]);

  const scrollRef = useRef<any>(null);
  const lastScrolledTo = useRef<number | null>(null);
  // Populated via onLayout on each row below (see CategoryRow's own onRowLayout prop) - real
  // measured y-offsets *inside this ScrollView's own content*, exactly what scrollTo({y}) expects.
  // See ROW_HEIGHT's own comment for why this replaced a computed (index * ROW_HEIGHT) offset.
  const rowOffsets = useRef<number[]>([]);
  // A custom easing was tried here once (an Animated.Value ticked on the JS thread, with a
  // listener calling the imperative, non-animated scrollTo on every frame - useNativeDriver:false
  // is unavoidable for a ScrollView's own contentOffset) to get a duration/curve plain
  // scrollTo({animated:true}) doesn't expose any control over. Reported as choppier, not smoother
  // - every one of those per-frame ticks runs on the JS thread and crosses the bridge into a real
  // native scrollTo call, competing with this same transition's own state updates
  // (revealImages/currentRowIndex changing) for the same
  // thread right when it matters most. Reverted back to plain native animated scrollTo - Android's
  // own UI-thread-driven smooth scroll, the same mechanism this app already trusts everywhere
  // else - rather than keep tuning an approach that made this measurably worse.
  const scrollToRow = useCallback((index: number) => {
    if (lastScrolledTo.current === index) return;
    lastScrolledTo.current = index;
    if (index < 0) {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    const y = rowOffsets.current[index];
    if (y != null) scrollRef.current?.scrollTo({ y: Math.max(0, y - ROW_TOP_INSET), animated: true });
  }, []);
  const onRowLayout = useCallback((index: number, e: { nativeEvent: { layout: { y: number } } }) => {
    rowOffsets.current[index] = e.nativeEvent.layout.y;
  }, []);
  // One shared callback for every row (its own behavior never depends on *which* row, only "did
  // one of its cards just gain focus") - stable via useCallback, same reasoning as every other
  // screen's own identically-shaped callback (see BrowseScreen's own handleCardFocusChange).
  //

  const heroUpdateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The card focus was last on in the rows (null: the slider) - see the continue-row effect below.
  const focusedCell = useRef<{ row: number; card: number } | null>(null);

  // Which card is open - one value for the whole page (see BrowseScreen's openCell for why).
  const [openCell, setOpenCell] = useState<{ row: number; index: number } | null>(null);
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (openTimerRef.current) clearTimeout(openTimerRef.current);
  }, []);
  const onCardOpenFocus = useCallback((row: number, index: number, focused: boolean) => {
    if (openTimerRef.current) clearTimeout(openTimerRef.current);
    if (!focused) {
      setOpenCell((c) => (c && c.row === row && c.index === index ? null : c));
      return;
    }
    setOpenCell((c) => (c && (c.row !== row || c.index !== index) ? null : c));
    openTimerRef.current = setTimeout(() => setOpenCell({ row, index }), RAIL_EXPAND_DELAY_MS);
  }, []);
  // The cards no longer drive a banner (the slider shows its own titles), so a card focus only moves
  // the page; the current row (image reveal) is committed once focus has settled - a re-render landing
  // mid scroll animation is what made moving between rows stutter.
  const onRowFocusChange = useCallback(
    (index: number, _movie: Movie, card: number) => {
      focusedCell.current = { row: index, card };
      setRailRow(index);
      scrollToRow(index);
      if (heroUpdateTimerRef.current) clearTimeout(heroUpdateTimerRef.current);
      heroUpdateTimerRef.current = setTimeout(() => setCurrentRowIndex(index), ROW_SETTLE_MS);
    },
    [scrollToRow]
  );
  const onHeroFocus = useCallback(
    (focused: boolean) => {
      if (!focused) return;
      focusedCell.current = null;
      setRailRow(-1);
      scrollToRow(-1);
      if (heroUpdateTimerRef.current) clearTimeout(heroUpdateTimerRef.current);
      heroUpdateTimerRef.current = setTimeout(() => setCurrentRowIndex(0), ROW_SETTLE_MS);
    },
    [scrollToRow]
  );
  // The slider's button and the first row's first card point at each other (UP / DOWN).
  const heroButtonRef = useRef<View | null>(null);
  const [heroButtonHandle, setHeroButtonHandle] = useState<number | undefined>(undefined);
  const setHeroButton = useCallback((node: View | null) => {
    heroButtonRef.current = node;
    setHeroButtonHandle(node ? findNodeHandle(node) ?? undefined : undefined);
    registerHomeEntry(node);
  }, []);
  const [firstCardHandle, setFirstCardHandle] = useState<number | undefined>(undefined);
  const setFirstCard = useCallback((node: View | null) => {
    firstCardRef.current = node;
    const handle = node ? findNodeHandle(node) ?? undefined : undefined;
    setFirstCardHandle((h) => (h === handle ? h : handle));
  }, []);
  const hasHero = heroMovies.length > 0;
  // v285: every row's first card - DOWN / UP from anywhere in a row lands on the next / previous
  // row's FIRST card (Android's own guess landed under the focused card, deep into the other row,
  // and LEFT from there then wandered between rows instead of reaching the sidebar).
  const [rowFirstHandles, setRowFirstHandles] = useState<(number | undefined)[]>([]);
  const onRowFirstCard = useCallback(
    (row: number, node: View | null) => {
      if (row === 0) setFirstCard(node);
      const handle = node ? findNodeHandle(node) ?? undefined : undefined;
      setRowFirstHandles((prev) => {
        if (prev[row] === handle) return prev;
        const next = prev.slice();
        next[row] = handle;
        return next;
      });
    },
    [setFirstCard]
  );

  // See VideoPlayer.tsx's/BrowseScreen.tsx's own identical helper (word-for-word) for the full
  // reasoning - only used here for the sidebar's own Home icon (below), a single one-shot
  // "re-establish focus at the top" transition, not a hook into continuous navigation.
  const retryFocusRef = useRef<(() => void) | null>(null);
  const retryFocus = (r: React.RefObject<any>, attempts = 5, firstDelay = 40, step = 120) => {
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tryFocus = () => {
      attempt += 1;
      (r.current as any)?.focus?.();
      if (attempt < attempts) timer = setTimeout(tryFocus, attempt * step);
    };
    timer = setTimeout(tryFocus, firstDelay);
    return () => {
      if (timer) clearTimeout(timer);
    };
  };

  // Home staying mounted (never remounted when leaving/returning to it - see App.tsx) means its
  // scroll position genuinely persists across visits, which is only wanted when returning from a
  // movie/person/the player mid-scroll - pressing the sidebar's own Home icon should still always
  // land back on row 0 with real focus there, not wherever the screen happened to be left.
  useImperativeHandle(ref, () => ({
    scrollToTop: () => {
      lastScrolledTo.current = -1;
      setRailRow(-1);
      // The top rows are the ones on screen now - their images are revealed around currentRowIndex,
      // which still pointed at whatever row had focus before (a row far down), so the top rows came
      // back as black cards until focus moved into them.
      if (heroUpdateTimerRef.current) clearTimeout(heroUpdateTimerRef.current);
      setCurrentRowIndex(0);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      retryFocusRef.current?.();
      retryFocusRef.current = retryFocus(heroButtonRef);
    },
  }));


  // The "continue watching" row appearing, going away, or losing the card focus was on (a film watched
  // to its end leaves the list) moves or removes the focused card - focus then goes back up to the
  // slider's button (natively: JS focus() is unreliable on the TV) instead of being left nowhere.
  const continueCount = hasContinue ? continueItems!.length : 0;
  const continueAt = rows[0]?.id === COMING_SOON_CATEGORY_ID ? 1 : 0;
  const lastContinueCount = useRef<number | null>(null);
  useEffect(() => {
    if (continueItems == null) return;
    const before = lastContinueCount.current;
    lastContinueCount.current = continueCount;
    const cell = focusedCell.current;
    if (before == null || cell == null) return;
    // Rows above it don't move; the ones from its place down do when it comes or goes.
    const rowMoved = before > 0 !== continueCount > 0 && cell.row >= continueAt;
    if (!rowMoved && !(cell.row === continueAt && cell.card >= continueCount && continueCount > 0)) return;
    focusedCell.current = null;
    lastScrolledTo.current = -1;
    setRailRow(-1);
    setCurrentRowIndex(0);
    setOpenCell(null);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    const timers = [60, 250, 500].map((ms) =>
      setTimeout(() => {
        const tag = heroButtonRef.current ? findNodeHandle(heroButtonRef.current) : null;
        if (tag != null && focusedCell.current == null) NativeModules.KeyEventBridge?.focusView?.(tag);
      }, ms)
    );
    return () => timers.forEach(clearTimeout);
  }, [continueItems, continueCount, continueAt]);

  // App.tsx no longer waits for the catalog fetch to resolve before letting a guest reach this
  // screen (see its own comment on why) - this is the gap that closes: a real loading state
  // instead of rendering nothing at all while `data` is still in flight. Once it arrives, `rows`
  // populates and this branch stops matching on its own, no extra state needed here to track it.
  // (Saved progress is read first too - a few ms - so the first row doesn't change right after it shows.)
  if (!rows.length || continueItems == null) {
    return (
      <View style={styles.loadingRoot}>
        <ActivityIndicator size="large" color="#fff" />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {/* Root cause of the choppy vertical scrolling: on focus, Android's own ScrollView (RN's
          ReactScrollView.requestChildFocus -> scrollToChild -> scrollBy) INSTANTLY jumps to reveal the
          newly focused card, and then this screen's own animated scrollTo (see scrollToRow) starts a second
          scroll from that jumped position - a jump followed by a re-animation is exactly the stutter seen
          between rows. scrollsChildToFocus={false} removes the native jump so the one animated scroll is
          the only thing that moves. */}
      <ScrollView ref={scrollRef} style={styles.rowsScroll} showsVerticalScrollIndicator={false} scrollsChildToFocus={false}>
        {hasHero && (
          <HomeHero
            movies={heroMovies}
            lang={lang}
            active={active && !detached}
            onOpen={onSelectMovie}
            onPlay={onPlayMovie}
            savedIds={savedIds}
            onToggleSave={onToggleSave}
            buttonRef={setHeroButton}
            nextFocusLeft={homeHandle ?? undefined}
            nextFocusDown={firstCardHandle}
            hasTVPreferredFocus
            onFocusChange={onHeroFocus}
            shown={railRow < 0}
          />
        )}
        {rows.slice(0, builtRows).map((cat, index) => (
          <CategoryRow
            key={cat.id}
            title={pickText(cat.titleAr, cat.titleEn, lang)}
            openIndex={openCell && openCell.row === index ? openCell.index : null}
            onCardOpenFocus={onCardOpenFocus}
            items={rowItems[index]}
            // A row shows a head of ROW_MAX_ITEMS; the card at its end opens the rest. `cat.loadAll` is
            // only ever set when there's actually more to fetch - see api.ts's sectionsToCategories.
            category={cat.loadAll ? cat : undefined}
            resume={cat.id === CONTINUE_CATEGORY_ID ? resumeInfo : undefined}
            ranked={cat.id === TOP_TEN_CATEGORY_ID}
            lang={lang}
            homeHandle={homeHandle}
            onSelect={onSelectMovie}
            onOpenCategory={onOpenCategory}
            rowIndex={index}
            onRowFocusChange={onRowFocusChange}
            onRowLayout={onRowLayout}
            // While Home sits hidden under a details/person page, only its current row keeps its bitmaps -
            // the rest are released, which cuts peak memory exactly when the heavier page is on screen.
            revealImages={Math.abs(index - currentRowIndex) <= (active ? ROW_REVEAL_RADIUS : 0)}
            onFirstCard={onRowFirstCard}
            upHandle={index === 0 ? heroButtonHandle : rowFirstHandles[index - 1]}
            downHandle={rowFirstHandles[index + 1]}
            preferFirst={index === 0 && !hasHero}
            isCurrent={index === railRow}
            // The first row sits on the slider's picture as wide cards (see FIRST_ROW_TOP);
            // "continue watching" has the same cards wherever it is.
            wide={(index === 0 && hasHero) || cat.id === CONTINUE_CATEGORY_ID}
            overHero={index === 0 && hasHero}
            windowed
            detached={detached || (reattachRadius != null && Math.abs(index - currentRowIndex) > reattachRadius)}
          />
        ))}
      </ScrollView>
      {railRow >= 0 && (
        <LinearGradient pointerEvents="none" colors={TOP_EDGE_COLORS} locations={TOP_EDGE_STOPS} style={styles.topEdge} />
      )}
      <Clock lang={lang} active={active} />
    </View>
  );
});

// v288: kept out of App's re-renders unless its own props changed (it stays mounted under every page).
export default React.memo(HomeScreen);

// One category's own row - a real component (not inlined in HomeScreen's own .map()) so
// React.memo has stable props to compare (a full re-render audit this app relied on elsewhere
// found a fresh renderItem/closure per row forcing every other mounted row to re-render on every
// single focus change - the same reasoning applies here). Every row is the exact same landscape
// card treatment "recent" alone used to get - see ROW_HEIGHT's own comment for why every row also
// needs to render at the exact same height.
const CategoryRow = React.memo(function CategoryRow({
  title,
  items,
  category,
  lang,
  homeHandle,
  onSelect,
  onOpenCategory,
  rowIndex,
  onRowFocusChange,
  onRowLayout,
  revealImages,
  onFirstCard,
  upHandle,
  downHandle,
  preferFirst,
  isCurrent,
  detached,
  windowed,
  wide = false,
  overHero = false,
  openIndex,
  onCardOpenFocus,
  resume,
  ranked = false,
}: {
  wide?: boolean;
  // Pulled up onto the slider's picture (the first row).
  overHero?: boolean;
  // The "continue watching" row: how far each item got, by position.
  resume?: ResumeInfo[];
  // The top ten row: a big numeral before each poster.
  ranked?: boolean;

  openIndex: number | null;
  onCardOpenFocus: (row: number, index: number, focused: boolean) => void;
  title: string;
  items: Movie[];
  // Set only when this row has a "View more" card at its end.
  category?: Category;
  lang: Lang;
  homeHandle?: number | null;
  onSelect: (movie: Movie) => void;
  onOpenCategory: (category: Category) => void;
  rowIndex: number;
  onRowFocusChange: (rowIndex: number, movie: Movie, card: number) => void;
  onRowLayout: (rowIndex: number, e: { nativeEvent: { layout: { y: number } } }) => void;
  // See ROW_REVEAL_RADIUS's own comment - every row stays mounted regardless (needed for
  // reliable navigation, matching BrowseScreen's own identical reasoning), only each row's own
  // Image is deferred while it's far from the currently-focused row.
  revealImages: boolean;
  onFirstCard: (row: number, node: View | null) => void;
  // The next row's first card (DOWN from any card here).
  downHandle?: number;
  // First row only: UP goes to the slider's button.
  upHandle?: number;
  // The first card takes the initial focus (only when there's no slider).
  preferFirst?: boolean;
  // Whether this is the row real focus is currently on - used only to snap this row's own
  // horizontal scroll back to column 0 the moment focus leaves it (see hScrollRef's own effect
  // below), never to gate rendering/reveal (that's revealImages' job).
  isCurrent: boolean;
  detached: boolean;
  windowed: boolean;
}) {
  // The strip's own height, kept while it's detached so the page doesn't reflow (row offsets and
  // the scroll position stay exactly where they were).
  const stripHeight = useRef(0);
  const hasMore = !!category;
  // The "View more" card counts as the row's last focus target, so the right-edge clamp lands on it.
  const clamp = useFocusClamp(items.length + (hasMore ? 1 : 0));
  const visibleImages = useProgressiveReveal(items.length);
  const handleOpenMore = useCallback(() => {
    if (!category) return;
    // Back from the page returns focus here (see App's closeCategory).
    moreCardFocus.handle = clamp.handleOf(items.length) ?? null;
    onOpenCategory(category);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clamp is stable
  }, [category, onOpenCategory, items.length]);
  const stripX = useRef(new Animated.Value(0)).current;
  // On-device diagnostic (see HomeScreen's own debugPos comment) confirmed real focus landing on
  // *whichever card in a scrolled-away row currently sits leftmost on screen* when pressing left
  // from a different row's own real column 0 toward the sidebar - e.g. this row scrolled to show
  // column 14, focus escaping left from the row below landed on this row's column 11 (its
  // then-leftmost *visible* card), not the sidebar at all. That confirms the explicit "jump
  // straight to the sidebar" routing (nextFocusLeft on column 0, see below) is being silently
  // skipped by Android specifically right after a vertical row change - a real limitation of that
  // mechanism on this renderer already documented elsewhere in this app (see focusRefs.ts and this
  // file's own git history), not something fixable by tuning the same routing yet again. Snapping
  // a row back to column 0 the instant it's no longer the current one means that when this
  // Android-level fallback does misfire, it lands on this row's real column 0 - immediately
  // adjacent to the sidebar - instead of a confusing, seemingly-random column far into whatever the
  // row happened to be scrolled to. Doesn't guarantee a single-press escape from every position,
  // but turns the failure mode from "jumps somewhere unrelated" into "one extra, predictable press
  // right next to where you're trying to go."
  useEffect(() => {
    if (!isCurrent) stripX.setValue(0);
  }, [isCurrent, stripX]);
  const windowStart = wide ? WIDE_WINDOW_START : ROW_WINDOW_START;
  const [builtCards, setBuiltCards] = useState(() => (windowed ? Math.min(items.length, windowStart) : items.length));
  useEffect(() => {
    // Never fewer than already built: the row's list can grow or shrink by one while focus is far
    // along it (continue watching), and dropping the focused card would lose focus.
    setBuiltCards((n) => (windowed ? Math.min(items.length, Math.max(n, windowStart)) : items.length));
  }, [windowed, items.length, windowStart]);
  const builtCardsRef = useRef(builtCards);
  builtCardsRef.current = builtCards;
  // The open card: a bigger copy of the card (picture + details) drawn over the strip as its last
  // child, the cards after it sliding right to make room - transforms only, native-driven, started
  // once the bigger picture has loaded (see BrowseScreen's Row for the same reasoning).
  const shifts = useRef<Animated.Value[]>([]);
  const shiftCount = items.length + 1;
  if (shifts.current.length !== shiftCount) shifts.current = Array.from({ length: shiftCount }, (_, i) => shifts.current[i] ?? new Animated.Value(0));
  const panelOpacity = useRef(new Animated.Value(0)).current;
  const [panelIndex, setPanelIndex] = useState<number | null>(null);
  const pendingOpenRef = useRef<number | null>(null);
  // Only the cards that actually move are animated - those after the card opening, or after the one
  // that was open (every card before both stays at 0). It used to start one animation per card in the
  // row (20+) on every open and close.
  // v282: the row's end is worked out from its full length (cards + "View more"), not from what
  // is built so far - the strip builds its cards a few at a time, and measuring the built part
  // made the outline leave the row's start long before the real end.
  const viewW = useRef(0);
  const lead = ranked ? RANK_LEAD : 0;
  const step = wide ? WIDE_STEP : RAIL_STEP + lead;
  const cardCount = items.length + (hasMore ? 1 : 0);
  const maxScrollX = useCallback(
    () => Math.max(0, spacing.contentStart - spacing.sidebarWidth + cardCount * step + STRIP_PAD_RIGHT - viewW.current),
    [cardCount, step]
  );
  // Where a card puts the strip (x) and the outline (frame, from the row's start) when it has focus:
  // the card sits at the row's start while there is more row to come, after that the strip stops
  // and the outline moves on.
  const place = useCallback(
    (index: number) => {
      const target = index * step;
      if (viewW.current <= 0) return { x: target, frame: 0 };
      let x = Math.min(target, maxScrollX());
      // Never let the outline (and the card under it) run past the screen's right edge.
      const cardW = wide ? WIDE_W : RAIL_POSTER_W;
      const maxFrame = Math.max(0, viewW.current - (spacing.contentStart - spacing.sidebarWidth + RAIL_CARD_MARGIN + lead) - cardW - s(12));
      if (target - x > maxFrame) x = target - maxFrame;
      return { x, frame: target - x };
    },
    [step, maxScrollX, wide, lead]
  );
  // At the row's end a card opens to the LEFT - the cards before it slide left and everything after
  // it, "View more" included, stays where it is - but only when the outline has moved far enough
  // from the row's start for the wider card to fit on that side; otherwise it opens to the right.
  const opensLeft = useCallback((index: number) => place(index).frame >= RAIL_PANEL_W - RAIL_POSTER_W, [place]);
  const [panelLeft, setPanelLeft] = useState(false);
  // Where each card is headed, so only the ones that actually change get an animation.
  const shiftTargets = useRef<number[]>([]);
  const animateOpen = useCallback(
    (index: number | null, done?: () => void) => {
      const delta = RAIL_PANEL_W - RAIL_POSTER_W;
      const left = index != null && opensLeft(index);
      const anims: Animated.CompositeAnimation[] = [];
      shifts.current.forEach((v, k) => {
        const to = index == null ? 0 : left ? (k < index ? -delta : 0) : k > index ? delta : 0;
        if ((shiftTargets.current[k] ?? 0) === to) return;
        shiftTargets.current[k] = to;
        anims.push(
          Animated.timing(v, { toValue: to, duration: index == null ? 160 : 300, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true })
        );
      });
      anims.push(Animated.timing(panelOpacity, { toValue: index == null ? 0 : 1, duration: index == null ? 140 : 240, useNativeDriver: true }));
      Animated.parallel(anims).start(({ finished }) => finished && done?.());
    },
    [panelOpacity, opensLeft]
  );
  const startOpen = useCallback(() => {
    const index = pendingOpenRef.current;
    if (index == null) return;
    pendingOpenRef.current = null;
    animateOpen(index);
  }, [animateOpen]);
  useEffect(() => {
    if (openIndex == null) {
      pendingOpenRef.current = null;
      animateOpen(null, () => setPanelIndex(null));
      return;
    }
    panelOpacity.setValue(0);
    setPanelLeft(opensLeft(openIndex));
    setPanelIndex(openIndex);
    pendingOpenRef.current = openIndex;
    const fallback = setTimeout(startOpen, 600);
    return () => clearTimeout(fallback);
  }, [openIndex, animateOpen, startOpen, panelOpacity, opensLeft]);
  const panelMovie = panelIndex != null ? items[panelIndex] : undefined;

  // v281: the selection outline stays put at the row's start (next to the sidebar) and the cards
  // slide under it; only once the row can't scroll any further (its last cards) does the outline
  // move right onto them. One outline per row, drawn over the strip - the cards' own rings are off.
  // v285: only whether focus is in this row is state (the outline shows) - which card it is on is a
  // ref, so moving along a row no longer re-renders the whole row on every press. A blur followed at
  // once by the next card's focus doesn't flicker the outline off and on.
  const [rowFocused, setRowFocused] = useState(false);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (blurTimer.current) clearTimeout(blurTimer.current);
  }, []);
  const noteFocus = useCallback((focused: boolean) => {
    if (blurTimer.current) clearTimeout(blurTimer.current);
    blurTimer.current = null;
    if (focused) setRowFocused(true);
    else
      blurTimer.current = setTimeout(() => {
        setRowFocused(false);
        counterRef.current?.(null);
      }, 60);
  }, []);
  const focusIdxRef = useRef<number | null>(null);
  const counterRef = useRef<((position: number | null) => void) | null>(null);
  const lastFrameX = useRef(0);
  const lastStripX = useRef(0);

  const frameX = useRef(new Animated.Value(0)).current;
  // A row focus has left slides back to its start (see hScrollRef's effect) - the outline too.
  useEffect(() => {
    if (isCurrent) return;
    frameX.setValue(0);
    lastFrameX.current = 0;
    lastStripX.current = 0;
  }, [isCurrent, frameX]);
  const followFocus = useCallback(
    (index: number) => {
      const { x, frame } = place(index);
      if (lastFrameX.current === frame && lastStripX.current === x) return;
      lastFrameX.current = frame;
      lastStripX.current = x;
      const ease = Easing.bezier(0.22, 1, 0.36, 1);
      Animated.parallel([
        Animated.timing(stripX, { toValue: -x, duration: 240, easing: ease, useNativeDriver: true }),
        Animated.timing(frameX, { toValue: frame, duration: 240, easing: ease, useNativeDriver: true }),
      ]).start();
    },
    [frameX, stripX, place]
  );
  const posterRingOpacity = useMemo(() => panelOpacity.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), [panelOpacity]);

  const handleCardFocusChange = useCallback(
    (index: number, focused: boolean) => {
      // Wide cards are already landscape - they never open into a panel.
      if (!wide) onCardOpenFocus(rowIndex, index, focused);
      noteFocus(focused);
      if (focused) focusIdxRef.current = index;
      if (!focused) return;
      counterRef.current?.(index + 1);
      // One smooth, animated scroll that keeps the focused card at the row's start - in place of
      // Android's own instant jump to the focused child (scrollsChildToFocus is off below), the
      // same fix the vertical list already has; the jump-then-settle was what made moving along a
      // row feel choppy.
      followFocus(index);
      onRowFocusChange(rowIndex, items[index], index);
      if (index >= builtCardsRef.current - ROW_WINDOW_AHEAD) {
        setBuiltCards((n) => Math.min(items.length, n + ROW_WINDOW_STEP));
      }
    },
    [onRowFocusChange, onCardOpenFocus, rowIndex, items, wide, followFocus, noteFocus]
  );

  const cardFocusHandlers = useMemo(
    () => items.map((_, i) => (f: boolean) => handleCardFocusChange(i, f)),
    [items, handleCardFocusChange]
  );
  // Stable per card: an inline ref callback is a new function on every row render (each card focus
  // re-renders the row), which made React detach and re-attach every card's ref each time.
  const cardRefs = useMemo(
    () =>
      items.map((_, i) => (node: View | null) => {
        clamp.setRef(i)(node);
        if (i === 0) onFirstCard(rowIndex, node);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clamp is stable
    [items, onFirstCard, rowIndex]
  );

  return (
    <View
      style={[wide ? styles.wideRowBlock : styles.rowBlock, overHero && styles.rowOverHero]}
      onLayout={(e) => onRowLayout(rowIndex, e)}
    >
      {/* Back to stacked (was side by side: title beside the strip) - per explicit follow-up
          request. */}
      <View style={styles.railTitleRow}>
        <Text style={styles.railTitle}>{title}</Text>
        <RowCounter setterRef={counterRef} total={items.length} lang={lang} />
      </View>
      <View
        style={[styles.railClip, detached && stripHeight.current > 0 && { height: stripHeight.current }]}
        onLayout={(e) => {
          viewW.current = e.nativeEvent.layout.width;
          if (!detached) stripHeight.current = e.nativeEvent.layout.height;
        }}
      >
        {/* v286: the strip is a plain row moved by one native animation (stripX) - the same one that
            places the outline - so the card under the outline and the outline itself can't drift apart.
            (A horizontal ScrollView's own smooth scroll ran on its own clock, stopped short whenever
            more cards were built, and clamped to what was built so far.) Every focus move in the row
            is explicit (nextFocusLeft/Right/Up/Down), so nothing relies on a scroll container. */}
        <Animated.View
          style={[styles.recentStripContent, styles.strip, detached && stripHeight.current > 0 && styles.detachedStrip, { transform: [{ translateX: stripX }] }]}
        >
          {items.slice(0, builtCards).map((movie, i) => (
            wide ? (
              <WideCard
                // By position in "continue watching": its order changes after every play, and moving the
                // focused card's native view would drop focus - the views stay, their titles change.
                key={resume ? `slot${i}` : movie.id}
                resume={resume?.[i]}
                ref={cardRefs[i]}
                movie={movie}
                lang={lang}
                width={WIDE_W}
                height={WIDE_H}
                showImage={revealImages && i < visibleImages}
                onSelect={onSelect}
                hasTVPreferredFocus={!!preferFirst && i === 0}
                nextFocusUp={upHandle}
                nextFocusDown={downHandle}
                onFocusChange={cardFocusHandlers[i]}
                nextFocusLeft={i === 0 ? homeHandle ?? undefined : clamp.handleOf(i - 1)}
                nextFocusRight={i === items.length - 1 && !hasMore ? clamp.clampRight() : i < builtCards - 1 || (hasMore && i === items.length - 1) ? clamp.handleOf(i + 1) : undefined}
                trapRight={i === builtCards - 1 && !(hasMore && builtCards >= items.length)}
                ringHidden
              />
            ) : (
            <Animated.View key={movie.id} style={[ranked && styles.rankedCard, { transform: [{ translateX: shifts.current[i] }] }]}>
            {ranked && (
              <Text allowFontScaling={false} numberOfLines={1} style={[styles.rank, i === 0 && styles.rankFirst, i >= 9 && styles.rankTen]}>
                {i + 1}
              </Text>
            )}
            <MovieCard
              ref={cardRefs[i]}
              movie={movie}
              lang={lang}
              width={RAIL_POSTER_W}
              showImage={revealImages && i < visibleImages}
              onSelect={onSelect}
              hasTVPreferredFocus={!!preferFirst && i === 0}
              nextFocusUp={upHandle}
              nextFocusDown={downHandle}
              onFocusChange={cardFocusHandlers[i]}
              ringHidden
              // Explicit neighbours in this row only (first card: the sidebar) - never another row.
              nextFocusLeft={i === 0 ? homeHandle ?? undefined : clamp.handleOf(i - 1)}
              nextFocusRight={i === items.length - 1 && !hasMore ? clamp.clampRight() : i < builtCards - 1 || (hasMore && i === items.length - 1) ? clamp.handleOf(i + 1) : undefined}
              // RIGHT stops at the last card built so far (more are built as you approach), so a held
              // key can never run past it into the row below; only the real end hands over to "more".
              trapRight={i === builtCards - 1 && !(hasMore && builtCards >= items.length)}
            />
            </Animated.View>
            )
          ))}
          {hasMore && builtCards >= items.length && (
            <Animated.View style={{ transform: [{ translateX: shifts.current[items.length] }] }}>
            <Focusable
              ref={clamp.setRef(items.length)}
              nextFocusUp={upHandle}
              nextFocusDown={downHandle}
              onPress={handleOpenMore}
              onFocusChange={(f) => {
                noteFocus(f);
                if (f) counterRef.current?.(null);
                if (f) focusIdxRef.current = items.length;
                if (f) followFocus(items.length);
              }}
              nextFocusRight={clamp.clampRight()}
              style={wide ? styles.moreWide : styles.morePoster}
              scaleTo={1}
              focusRadius={s(8)}
            >
              {(focused: boolean) => (
                <View style={[styles.recentFrame, styles.moreFrame, wide && styles.moreFrameWide, focused && styles.moreFrameFocused]}>
                  <Text style={[styles.morePlus, focused && styles.moreTextFocused]}>+</Text>
                  <Text style={[styles.moreText, focused && styles.moreTextFocused]}>{lang === "ar" ? "عرض المزيد" : "View more"}</Text>
                </View>
              )}
            </Focusable>
            </Animated.View>
          )}
          {!!panelMovie && panelIndex != null && (
            <ExpandedPanel
              movie={panelMovie}
              lang={lang}
              width={RAIL_PANEL_W}
              height={RAIL_POSTER_H}
              left={spacing.contentStart - spacing.sidebarWidth + panelIndex * step + lead + RAIL_CARD_MARGIN - (panelLeft ? RAIL_PANEL_W - RAIL_POSTER_W : 0)}
              top={RAIL_PAD_TOP}
              opacity={panelOpacity}
              onReady={startOpen}
              ring={false}
            />
          )}
        </Animated.View>
        {rowFocused && !detached && (
          <Animated.View pointerEvents="none" style={[styles.frameSlot, ranked && styles.frameSlotRanked, { transform: [{ translateX: frameX }] }]}>
            {wide ? (
              <View style={{ width: WIDE_W, height: WIDE_H }}>
                <FocusRing visible radius={s(14)} />
              </View>
            ) : (
              <>
                <Animated.View style={[styles.posterSlot, { opacity: panelIndex != null && panelIndex === focusIdxRef.current ? posterRingOpacity : 1 }]}>
                  <FocusRing visible radius={s(8)} />
                </Animated.View>
                {panelIndex != null && panelIndex === focusIdxRef.current && (
                  <Animated.View style={[styles.panelSlot, panelLeft && styles.panelSlotLeft, { opacity: panelOpacity }]}>
                    <FocusRing visible radius={s(10)} />
                  </Animated.View>
                )}
              </>
            )}
          </Animated.View>
        )}
      </View>
    </View>
  );
});

// "3 من 20" beside a row's title while focus is in it. Its own state, so a press along the row redraws
// this one line and not the row.
function RowCounter({ setterRef, total, lang }: { setterRef: React.MutableRefObject<((position: number | null) => void) | null>; total: number; lang: Lang }) {
  const [position, setPosition] = useState<number | null>(null);
  useEffect(() => {
    setterRef.current = setPosition;
    return () => {
      setterRef.current = null;
    };
  }, [setterRef]);
  if (position == null || position > total) return null;
  return <Text style={styles.railCounter}>{lang === "ar" ? `${position} من ${total}` : `${position} of ${total}`}</Text>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  loadingRoot: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  // One scrollable list (slider, then the rows), not clipped to one row at a time - per explicit
  // request, the rows *below* the current one need to stay visible (a normal, familiar rail-list
  // feel), with the "smooth slide" ask covered by the scrollTo below already being animated. Each
  // row's own real position is measured via its own onLayout (see rowOffsets/scrollToRow above),
  // not computed from this fixed height - ROW_HEIGHT is only for consistent visual sizing.
  rowsScroll: { flex: 1 },
  // Back to a plain column (was a row: title beside the strip) - per explicit follow-up request.
  rowBlock: { height: ROW_HEIGHT },
  // Pulled up from the bottom of the (full-screen) slider onto its picture - drawn after the
  // slider, so it paints on top of it without any zIndex.
  // v290: the strip at the top of the screen (the logo's line) - see the TOP_EDGE comment.
  topEdge: { position: "absolute", top: 0, left: 0, right: 0, height: TOP_EDGE_HEIGHT },
  wideRowBlock: { height: WIDE_ROW_HEIGHT },
  rowOverHero: { marginTop: FIRST_ROW_TOP - HERO_HEIGHT },
  railTitleRow: { flexDirection: "row", alignItems: "center", gap: s(8), marginLeft: spacing.contentStart, marginBottom: s(6) },
  // Starts exactly where the sidebar's own column ends - anything a horizontal scroll would
  // have carried further left than this is now outside the ScrollView's box entirely, not
  // just behind extra padding, so it can't paint through the sidebar's transparent gaps.
  detachedStrip: { display: "none" },
  // Sized by its cards (wider than the screen), not stretched to railClip.
  strip: { flexDirection: "row", alignSelf: "flex-start" },
  railClip: { marginLeft: spacing.sidebarWidth, overflow: "hidden" },
  // Where the row's first card sits inside railClip - the fixed outline's home (see followFocus).
  frameSlot: { position: "absolute", left: spacing.contentStart - spacing.sidebarWidth + RAIL_CARD_MARGIN, top: RAIL_PAD_TOP },
  posterSlot: { position: "absolute", left: 0, top: 0, width: RAIL_POSTER_W, height: RAIL_POSTER_H },
  panelSlot: { position: "absolute", left: 0, top: 0, width: RAIL_PANEL_W, height: RAIL_POSTER_H },
  frameSlotRanked: { left: spacing.contentStart - spacing.sidebarWidth + RAIL_CARD_MARGIN + RANK_LEAD },
  rankedCard: { paddingLeft: RANK_LEAD },
  rank: {
    position: "absolute",
    left: 0,
    top: Math.round(RAIL_POSTER_H - RANK_ASCENT * RANK_SIZE) - s(4),
    width: RANK_BOX_W,
    textAlign: "right",
    color: "#4b4b53",
    fontSize: RANK_SIZE,
    fontFamily: font.black,
    includeFontPadding: false,
  },
  rankFirst: { color: "#fff" },
  rankTen: { fontSize: RANK_SIZE_TEN, top: Math.round(RAIL_POSTER_H - RANK_ASCENT * RANK_SIZE_TEN) - s(4) },
  railCounter: { color: "rgba(255,255,255,0.5)", fontSize: fs(14), fontFamily: font.semiBold, marginLeft: s(4) },
  panelSlotLeft: { left: RAIL_POSTER_W - RAIL_PANEL_W },
  railTitle: { color: "#fff", fontSize: fs(20), fontFamily: font.bold, letterSpacing: 0.2 },
  // paddingLeft here is contentStart *minus* the sidebarWidth railClip's own marginLeft above
  // already accounts for - without it the first card sits flush against this box's own x=0 with
  // no buffer of its own. paddingTop/Bottom trimmed down (was 20/20) as part of shrinking
  // ROW_HEIGHT overall - the cards don't scale on focus (scaleTo={1}, see its own comment on
  // why), so unlike a scaling card, there's no focus-grow headroom this vertical padding needs to
  // reserve for; it's purely breathing room now.
  recentStripContent: {
    paddingLeft: spacing.contentStart - spacing.sidebarWidth,
    paddingRight: STRIP_PAD_RIGHT,
    paddingTop: RAIL_PAD_TOP,
    paddingBottom: RAIL_PAD_TOP,
  },
  // "View more" at the end of a poster row: poster-sized.
  morePoster: { width: RAIL_POSTER_W, marginHorizontal: RAIL_CARD_MARGIN },
  moreWide: { width: WIDE_W, marginHorizontal: RAIL_CARD_MARGIN },
  moreFrameWide: { aspectRatio: 16 / 9, borderRadius: s(14) },
  // No overflow:hidden on the frame itself, same reasoning as MovieCard's own posterFrame -
  // combined with borderRadius and the focus-scale transform, that previously rendered with
  // one edge of the border missing on some devices. The image's own rounded clip is a separate
  // inner view instead, so it never masks the border.
  // Unselected border much darker (was the gray colors.border) - it read as a visible gray outline.
  recentFrame: { width: "100%", borderRadius: s(10), borderWidth: 2, borderColor: "#0d0d0d", backgroundColor: colors.cardBg },
  // The "View more" card: same footprint as a title card (16:9 inside the same framed border), so the row keeps its height.
  moreFrame: { aspectRatio: 2 / 3, alignItems: "center", justifyContent: "center", gap: s(4), backgroundColor: "rgba(255,255,255,0.06)" },
  morePlus: { color: "rgba(255,255,255,0.8)", fontSize: fs(44), fontFamily: font.black, lineHeight: fs(50) },
  moreText: { color: "rgba(255,255,255,0.8)", fontSize: fs(16), fontFamily: font.bold },
  // v287: the focused "View more" card turns white (dark text), like the sidebar's focused icon.
  moreFrameFocused: { backgroundColor: "#fff", borderColor: "#fff" },
  moreTextFocused: { color: "#000" },
});
