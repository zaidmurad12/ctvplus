import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, Animated, Easing, findNodeHandle } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import type { Category, Movie } from "../api";
import { posterUrl, HOME_ROW_MAX_ITEMS } from "../api";
import Focusable from "../components/Focusable";
import MovieCard, { ExpandedPanel } from "../components/MovieCard";
import FocusRing from "../components/FocusRing";
import HomeHero from "../components/HomeHero";
import { colors, font, spacing, SIDEBAR_LOGO } from "../theme";
import { s, fs } from "../scale";
import { Lang, pickText } from "../i18n";
import { useSidebarHomeHandle } from "../focusRefs";
import { useFocusClamp } from "../useFocusClamp";
import { useProgressiveReveal } from "../useProgressiveReveal";

// The server names this specific category "recent" (see server.ts's categories array) - kept
// first in the row order below, matching the emphasis it had as this screen's own hero before.
const RECENT_CATEGORY_ID = "recent";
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
const ROW_WINDOW_START = 14;
const ROW_WINDOW_STEP = 6;
const ROW_WINDOW_AHEAD = 3;
// Every card in a row is a live view (Focusable + gradient + text + image), so this is the single biggest
// lever on how smooth moving between cards feels: 40 per row (tried for long imported lists) made
// navigation visibly heavier than the original 20.
// Imported from api.ts (not defined here) - sectionsToCategories there needs the exact same
// number to decide whether a row's own "View more" card should appear at all.
const ROW_MAX_ITEMS = HOME_ROW_MAX_ITEMS;
const INITIAL_ROWS = 3;
// One card's footprint along a row: recentCard's width plus its two side margins.
// Home rows show portrait posters; the focused one turns into a landscape panel in its place (the
// portrait poster is covered), and the posters after it slide right to make room.
const RAIL_POSTER_W = s(160);
const RAIL_POSTER_H = Math.round(RAIL_POSTER_W * 1.5);
const RAIL_CARD_MARGIN = s(8); // MovieCard's own side margin
const RAIL_STEP = RAIL_POSTER_W + 2 * RAIL_CARD_MARGIN;
const RAIL_PANEL_GAP = s(10);
const RAIL_PANEL_W = Math.round((RAIL_POSTER_H * 16) / 9);
const RAIL_PAD_TOP = s(16);
const RAIL_EXPAND_DELAY_MS = 420;
// Where a row's title lands when focus moves into it: just under the logo line, with the bottom of
// the row above still showing (dimmed by the top shade) - the slider has scrolled away by then.
const ROW_TOP_INSET = s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height + s(34);
// Debounce for committing the current row (image reveal) after focus settles - see onRowFocusChange.
const ROW_SETTLE_MS = 320;

interface Props {
  heroMovies: Movie[];
  categories: Category[];
  lang: Lang;
  onSelectMovie: (movie: Movie) => void;
  // The "View more" card at the end of a row: opens that row's full list.
  onOpenCategory: (category: Category) => void;
  // False whenever Home is mounted but not what the viewer is looking at (another section, a details
  // page, a person page) - it stays mounted underneath, hidden, so its hero auto-rotation must stop or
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

// Redesign, per explicit request: every category's own row - "recent" included, no longer a
// special case with its own bigger backdrop+story treatment - is now the exact same landscape-card
// presentation (RecentCard below). A fixed hero above (driven by whichever card most recently
// gained real focus, across any row - see focusedMovie's own comment) sits above a plain
// scrollable list of these rows, matching the request that the rows *below* the current one stay
// visible rather than being clipped away - an earlier version of this redesign clipped to one row
// at a time, reverted per explicit follow-up.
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
  { heroMovies, categories, lang, onSelectMovie, onOpenCategory, active, detached = false },
  ref
) {
  const homeHandle = useSidebarHomeHandle();

  // "recent" kept first (matching the emphasis it had as this screen's own hero before), every
  // other category following in whatever order the server sent them. Falls back to a single
  // synthetic "featured" row built from heroMovies only if the server sent no categories at all -
  // an edge case (a totally empty catalog), not the normal shape, but one this screen's own props
  // still need to degrade into something rather than rendering nothing.
  const rows = useMemo(() => {
    const recent = categories.find((c) => c.id === RECENT_CATEGORY_ID);
    const rest = categories.filter((c) => c.id !== RECENT_CATEGORY_ID);
    const ordered = recent ? [recent, ...rest] : rest;
    if (!ordered.length && heroMovies.length) {
      return [
        {
          id: "featured",
          titleAr: "مميز",
          titleEn: "Featured",
          items: heroMovies,
        } as Category,
      ];
    }
    return ordered;
  }, [categories, heroMovies]);
  const rowItems = useMemo(() => rows.map((cat) => (cat.items || []).slice(0, ROW_MAX_ITEMS)), [rows]);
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
  // native scrollTo call, competing with this same transition's own state updates (the hero
  // banner swapping to a new backdrop Image, revealImages/currentRowIndex changing) for the same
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
    (index: number, _movie: Movie) => {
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
  }, []);
  const [firstCardHandle, setFirstCardHandle] = useState<number | undefined>(undefined);
  const setFirstCard = useCallback((node: View | null) => {
    firstCardRef.current = node;
    const handle = node ? findNodeHandle(node) ?? undefined : undefined;
    setFirstCardHandle((h) => (h === handle ? h : handle));
  }, []);
  const hasHero = heroMovies.length > 0;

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


  // App.tsx no longer waits for the catalog fetch to resolve before letting a guest reach this
  // screen (see its own comment on why) - this is the gap that closes: a real loading state
  // instead of rendering nothing at all while `data` is still in flight. Once it arrives, `rows`
  // populates and this branch stops matching on its own, no extra state needed here to track it.
  if (!rows.length) {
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
            buttonRef={setHeroButton}
            nextFocusLeft={homeHandle ?? undefined}
            nextFocusDown={firstCardHandle}
            hasTVPreferredFocus
            onFocusChange={onHeroFocus}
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
            firstCardRef={index === 0 ? setFirstCard : undefined}
            upHandle={index === 0 ? heroButtonHandle : undefined}
            preferFirst={index === 0 && !hasHero}
            isCurrent={index === railRow}
            windowed
            detached={detached || (reattachRadius != null && Math.abs(index - currentRowIndex) > reattachRadius)}
          />
        ))}
      </ScrollView>
      {/* The row above the current one shows its bottom edge under the logo - shaded so the logo and
          the current row's title stay clear. Last child, untouchable: draws on top, takes no focus. */}
      <LinearGradient
        colors={["rgba(0,0,0,0.96)", "rgba(0,0,0,0.82)", "rgba(0,0,0,0)"]}
        locations={[0, 0.55, 1]}
        style={styles.topShade}
        pointerEvents="none"
      />
    </View>
  );
});

export default HomeScreen;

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
  firstCardRef,
  upHandle,
  preferFirst,
  isCurrent,
  detached,
  windowed,
  openIndex,
  onCardOpenFocus,
}: {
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
  onRowFocusChange: (rowIndex: number, movie: Movie) => void;
  onRowLayout: (rowIndex: number, e: { nativeEvent: { layout: { y: number } } }) => void;
  // See ROW_REVEAL_RADIUS's own comment - every row stays mounted regardless (needed for
  // reliable navigation, matching BrowseScreen's own identical reasoning), only each row's own
  // Image is deferred while it's far from the currently-focused row.
  revealImages: boolean;
  firstCardRef?: (node: View | null) => void;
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
    if (category) onOpenCategory(category);
  }, [category, onOpenCategory]);
  const hScrollRef = useRef<any>(null);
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
    if (!isCurrent) hScrollRef.current?.scrollTo({ x: 0, animated: false });
  }, [isCurrent]);
  const [builtCards, setBuiltCards] = useState(() => (windowed ? Math.min(items.length, ROW_WINDOW_START) : items.length));
  useEffect(() => {
    setBuiltCards(windowed ? Math.min(items.length, ROW_WINDOW_START) : items.length);
  }, [windowed, items.length]);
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
  const animateOpen = useCallback(
    (index: number | null, done?: () => void) => {
      Animated.parallel([
        ...shifts.current.map((v, i) =>
          Animated.timing(v, {
            toValue: index != null && i > index ? RAIL_PANEL_W - RAIL_POSTER_W : 0,
            duration: index == null ? 220 : 300,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: true,
          })
        ),
        Animated.timing(panelOpacity, { toValue: index == null ? 0 : 1, duration: index == null ? 140 : 240, useNativeDriver: true }),
      ]).start(({ finished }) => finished && done?.());
    },
    [panelOpacity]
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
    setPanelIndex(openIndex);
    pendingOpenRef.current = openIndex;
    const fallback = setTimeout(startOpen, 600);
    return () => clearTimeout(fallback);
  }, [openIndex, animateOpen, startOpen, panelOpacity]);
  const panelMovie = panelIndex != null ? items[panelIndex] : undefined;

  const handleCardFocusChange = useCallback(
    (index: number, focused: boolean) => {
      onCardOpenFocus(rowIndex, index, focused);
      if (!focused) return;
      // One smooth, animated scroll that keeps the focused card at the row's start - in place of
      // Android's own instant jump to the focused child (scrollsChildToFocus is off below), the
      // same fix the vertical list already has; the jump-then-settle was what made moving along a
      // row feel choppy.
      hScrollRef.current?.scrollTo({ x: Math.max(0, index * RAIL_STEP), animated: true });
      onRowFocusChange(rowIndex, items[index]);
      if (index >= builtCardsRef.current - ROW_WINDOW_AHEAD) {
        setBuiltCards((n) => Math.min(items.length, n + ROW_WINDOW_STEP));
      }
    },
    [onRowFocusChange, onCardOpenFocus, rowIndex, items]
  );

  const cardFocusHandlers = useMemo(
    () => items.map((_, i) => (f: boolean) => handleCardFocusChange(i, f)),
    [items, handleCardFocusChange]
  );

  return (
    <View style={styles.rowBlock} onLayout={(e) => onRowLayout(rowIndex, e)}>
      {/* Back to stacked (was side by side: title beside the strip) - per explicit follow-up
          request. */}
      <View style={styles.railTitleRow}>
        <View style={styles.railTitleBar} />
        <Text style={styles.railTitle}>{title}</Text>
      </View>
      <View
        style={[styles.railClip, detached && stripHeight.current > 0 && { height: stripHeight.current }]}
        onLayout={(e) => {
          if (!detached) stripHeight.current = e.nativeEvent.layout.height;
        }}
      >
        <ScrollView
          ref={hScrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.recentStripContent}
          scrollsChildToFocus={false}
          style={detached && stripHeight.current > 0 ? styles.detachedStrip : undefined}
        >
          {items.slice(0, builtCards).map((movie, i) => (
            <Animated.View key={movie.id} style={{ transform: [{ translateX: shifts.current[i] }] }}>
            <MovieCard
              ref={(node: View | null) => {
                clamp.setRef(i)(node);
                if (i === 0 && firstCardRef) firstCardRef(node);
              }}
              movie={movie}
              lang={lang}
              width={RAIL_POSTER_W}
              showImage={revealImages && i < visibleImages}
              onSelect={onSelect}
              hasTVPreferredFocus={!!preferFirst && i === 0}
              nextFocusUp={upHandle}
              onFocusChange={cardFocusHandlers[i]}
              ringHidden={panelIndex === i}
              // Explicit neighbours in this row only (first card: the sidebar) - never another row.
              nextFocusLeft={i === 0 ? homeHandle ?? undefined : clamp.handleOf(i - 1)}
              nextFocusRight={i === items.length - 1 && !hasMore ? clamp.clampRight() : i < builtCards - 1 || (hasMore && i === items.length - 1) ? clamp.handleOf(i + 1) : undefined}
              // RIGHT stops at the last card built so far (more are built as you approach), so a held
              // key can never run past it into the row below; only the real end hands over to "more".
              trapRight={i === builtCards - 1 && !(hasMore && builtCards >= items.length)}
            />
            </Animated.View>
          ))}
          {hasMore && builtCards >= items.length && (
            <Animated.View style={{ transform: [{ translateX: shifts.current[items.length] }] }}>
            <Focusable
              ref={clamp.setRef(items.length)}
              onPress={handleOpenMore}
              onFocusChange={(f) => f && hScrollRef.current?.scrollTo({ x: items.length * RAIL_STEP, animated: true })}
              nextFocusRight={clamp.clampRight()}
              style={styles.morePoster}
              scaleTo={1}
              focusRadius={s(8)}
            >
              {(focused: boolean) => (
                <View style={[styles.recentFrame, styles.moreFrame]}>
                  <FocusRing visible={focused} radius={s(8)} />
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
              left={spacing.contentStart - spacing.sidebarWidth + panelIndex * RAIL_STEP + RAIL_CARD_MARGIN}
              top={RAIL_PAD_TOP}
              opacity={panelOpacity}
              onReady={startOpen}
            />
          )}
        </ScrollView>
      </View>
    </View>
  );
});


const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  loadingRoot: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  // A plain scrollable list below the hero now, not clipped to one row at a time - per explicit
  // request, the rows *below* the current one need to stay visible (a normal, familiar rail-list
  // feel), with the "smooth slide" ask covered by the scrollTo below already being animated. Each
  // row's own real position is measured via its own onLayout (see rowOffsets/scrollToRow above),
  // not computed from this fixed height - ROW_HEIGHT is only for consistent visual sizing.
  rowsScroll: { flex: 1 },
  topShade: { position: "absolute", top: 0, left: 0, right: 0, height: ROW_TOP_INSET + s(8) },
  // Back to a plain column (was a row: title beside the strip) - per explicit follow-up request.
  rowBlock: { height: ROW_HEIGHT },
  railTitleRow: { flexDirection: "row", alignItems: "center", gap: s(8), marginLeft: spacing.contentStart, marginBottom: s(6) },
  // Starts exactly where the sidebar's own column ends - anything a horizontal scroll would
  // have carried further left than this is now outside the ScrollView's box entirely, not
  // just behind extra padding, so it can't paint through the sidebar's transparent gaps.
  detachedStrip: { display: "none" },
  railClip: { marginLeft: spacing.sidebarWidth, overflow: "hidden" },
  railTitleBar: { width: s(4), height: s(17), borderRadius: 3, backgroundColor: "#fff" },
  railTitle: { color: "#fff", fontSize: fs(17), fontFamily: font.semiBold, letterSpacing: 0.2 },
  // paddingLeft here is contentStart *minus* the sidebarWidth railClip's own marginLeft above
  // already accounts for - without it the first card sits flush against this box's own x=0 with
  // no buffer of its own. paddingTop/Bottom trimmed down (was 20/20) as part of shrinking
  // ROW_HEIGHT overall - RecentCard doesn't scale on focus (scaleTo={1}, see its own comment on
  // why), so unlike a scaling card, there's no focus-grow headroom this vertical padding needs to
  // reserve for; it's purely breathing room now.
  recentStripContent: {
    paddingLeft: spacing.contentStart - spacing.sidebarWidth,
    paddingRight: s(24),
    paddingTop: RAIL_PAD_TOP,
    paddingBottom: RAIL_PAD_TOP,
  },
  imdbBadge: { backgroundColor: colors.imdbYellow, borderRadius: 3, paddingHorizontal: s(5), paddingVertical: 1 },
  imdbBadgeText: { color: "#000", fontSize: fs(9), fontFamily: font.black },
  // Was 280, then 360, then 400 (each per explicit request), settled at 360. marginHorizontal
  // brought down too (was 10) - per explicit request to bring the cards closer together.
  recentCard: { width: s(360), marginHorizontal: s(6) },
  // "View more" at the end of a poster row: poster-sized.
  morePoster: { width: RAIL_POSTER_W, marginHorizontal: RAIL_CARD_MARGIN },
  // No overflow:hidden on the frame itself, same reasoning as MovieCard's own posterFrame -
  // combined with borderRadius and the focus-scale transform, that previously rendered with
  // one edge of the border missing on some devices. The image's own rounded clip is a separate
  // inner view instead, so it never masks the border.
  // Unselected border much darker (was the gray colors.border) - it read as a visible gray outline.
  recentFrame: { width: "100%", borderRadius: s(10), borderWidth: 2, borderColor: "#0d0d0d", backgroundColor: colors.cardBg },
  recentFrameFocused: { borderColor: "#fff" },
  // Rounded on all four corners now (was top-only) - the info panel that used to sit below the
  // image, squaring off its bottom edge, is gone: this clip *is* the whole visible card now.
  recentImageClip: { width: "100%", aspectRatio: 16 / 9, borderRadius: s(9), overflow: "hidden" },
  recentImage: { width: "100%", height: "100%" },
  // The "View more" card: same footprint as a title card (16:9 inside the same framed border), so the row keeps its height.
  moreFrame: { aspectRatio: 2 / 3, alignItems: "center", justifyContent: "center", gap: s(4), backgroundColor: "rgba(255,255,255,0.06)" },
  morePlus: { color: "rgba(255,255,255,0.8)", fontSize: fs(44), fontFamily: font.black, lineHeight: fs(50) },
  moreText: { color: "rgba(255,255,255,0.8)", fontSize: fs(16), fontFamily: font.bold },
  moreTextFocused: { color: "#fff" },
  // Flush corner tag (matches MovieCard's own partBadge - see its own comment for why this
  // replaced an earlier solid accent-red floating circle) - zero-offset into the thumbnail's own
  // top-left corner, sharing recentImageClip's own radius on its two outer corners instead of
  // floating on top of the image as an unrelated sticker.
  partBadgeRecent: {
    position: "absolute",
    top: 0,
    left: 0,
    minWidth: s(24),
    paddingHorizontal: s(8),
    paddingVertical: s(4),
    borderTopLeftRadius: s(9),
    borderBottomRightRadius: s(10),
    backgroundColor: "rgba(0,0,0,0.82)",
    borderBottomWidth: 1,
    borderRightWidth: 1,
    borderColor: "rgba(255,255,255,0.28)",
    alignItems: "center",
    justifyContent: "center",
  },
  partBadgeRecentText: { color: "#fff", fontSize: fs(13), fontFamily: font.black, letterSpacing: 0.2 },
  // One combined row - age rating, IMDb, the numeric rating, and the year/country/genre/quality
  // facts that used to run on their own separate line underneath. recentMeta's own flex:1 is
  // what actually keeps this to one line: it soaks up whatever width the fixed-size items ahead
  // of it don't use, so a long facts string ellipsizes there instead of wrapping/overflowing.
  recentBadgeRow: { flexDirection: "row", alignItems: "center", gap: s(6) },
  recentAgeBadge: { borderWidth: 1.5, borderColor: "rgba(255,255,255,0.5)", borderRadius: 4, paddingHorizontal: s(6), paddingVertical: s(1) },
  recentAgeBadgeText: { color: "#fff", fontSize: fs(10), fontFamily: font.black },
  // Same border width/vertical padding/radius as recentAgeBadge above (just filled white with a
  // matching white border, instead of outlined) - what actually keeps the two badges the same
  // height, not just an eyeballed match.
  // Smaller (was fs(10), padding s(6)/s(1), border 1.5) - read as oversized on the card, per request.
  recentImdbBadge: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#fff", borderRadius: 3, paddingHorizontal: s(4), paddingVertical: 0 },
  recentImdbBadgeText: { color: "#000", fontSize: fs(8), fontFamily: font.black },
  recentRating: { color: "#fff", fontSize: fs(12), fontFamily: font.black },
  // Pinned to the image's own bottom edge (was a plain panel below it) - sits over the gradient
  // above, so it needs no background of its own.
  recentInfo: { position: "absolute", left: 0, right: 0, bottom: 0, padding: s(12), gap: s(12) },
  // Always white (was textSecondary/white on focus) - unlike a plain poster row's caption text,
  // this now sits on the artwork itself, over a dark gradient built to keep it readable
  // regardless of focus, so dimming it unfocused had nothing left to actually contrast against.
  // Stands in for a missing title logo (s(40) tall) - enlarged from fs(16), then 20, then 22, per request.
  // Nudged down (per request) - its line box sat it visibly higher than a logo in the same spot.
  recentTitle: { color: "#fff", fontSize: fs(30), fontFamily: font.black, textTransform: "uppercase", marginBottom: -s(8) },
  recentMeta: { flex: 1, color: "rgba(255,255,255,0.75)", fontSize: fs(12), fontFamily: font.semiBold },
});
