import React, { startTransition, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, ScrollView, Dimensions, ActivityIndicator, StyleSheet, NativeModules, NativeEventEmitter } from "react-native";
import { Search as SearchIcon, LayoutGrid, Film, Tv, SearchX } from "lucide-react-native";
import type { Movie } from "../api";
import { searchMovies } from "../api";
import MovieCard, { CARD_TOTAL_WIDTH } from "../components/MovieCard";
import VirtualKeyboard from "../components/VirtualKeyboard";
import PageTitle from "../components/PageTitle";
import Focusable from "../components/Focusable";
import { SIDEBAR_LOGO, button, colors, font, spacing } from "../theme";
import { s, fs } from "../scale";
import { Lang, t } from "../i18n";
import { OnlyAvailableContext, isAvailable, useAvailableOnly } from "../availability";

// Matches the search bar's own width above it (see searchBar.maxWidth) - sharing one constant
// makes that alignment deliberate instead of coincidental. The results grid gets whatever width
// is left, not the other way around, since the keyboard's own layout is fixed while the grid's
// column count already adapts to any width.
// Rows are 10 keys wide (see VirtualKeyboard), the whole keyboard 36% of the screen. The search bar above is exactly as wide as the keyboard under
// it, so the two read as one block.
const KEYBOARD_COL_WIDTH = Math.round(Dimensions.get("window").width * 0.36);
const SEARCH_BAR_WIDTH = KEYBOARD_COL_WIDTH;
const GRID_END_PADDING = s(24);
const GRID_GAP = s(32);
// body's own `gap` now separates three children (keyboardCol, the divider line, resultsCol),
// not two - it applies twice, plus the divider's own 1px width, so both have to come off here
// too or the grid's column count would be computed one column too generous.
const GRID_W = Dimensions.get("window").width - spacing.contentStart - KEYBOARD_COL_WIDTH - GRID_GAP * 2 - 1 - GRID_END_PADDING;
const NUM_COLUMNS = Math.max(2, Math.floor(GRID_W / CARD_TOTAL_WIDTH));
// Each card widened so the row ends exactly at the edge (s(16): its own side margins).
const RESULT_CARD_W = Math.floor(GRID_W / NUM_COLUMNS) - s(16);
const ROW_GAP = s(30);

type TypeFilter = "all" | "movie" | "series";

// A one/two-letter query matches a huge slice of the catalog; mounting every match at once (each a
// full poster card) is what froze the D-pad after typing a character or two. Only the first
// screenful renders immediately, the rest of a capped list follows a moment later, so focus and
// key presses stay responsive while results appear.
const MAX_RESULTS = 60;
// Results come in a row at a time (a row every RESULT_ROW_STEP_MS): committing a whole screenful of
// cards in one go held the JS thread long enough that the keyboard stopped answering the remote.
const FIRST_PAINT_COUNT = NUM_COLUMNS;
const RESULT_ROW_STEP_MS = 90;

interface Props {
  lang: Lang;
  onSelect: (movie: Movie) => void;
}

// Side-by-side layout (keyboard fixed on one side, results scrolling beside it) instead of
// everything stacked in one column - the keyboard and search bar stay in place; only the
// results themselves ever scroll, in their own FlatList, not the page as a whole.
function SearchScreen({ lang, onSelect }: Props) {
  const [query, setQuery] = useState("");
  // Stable, so the memoized keyboard doesn't re-render on every key press.
  const typeChar = useCallback((ch: string) => setQuery((q) => q + ch), []);
  const typeSpace = useCallback(() => setQuery((q) => q + " "), []);
  const deleteChar = useCallback(() => setQuery((q) => q.slice(0, -1)), []);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [results, setResults] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [visibleCount, setVisibleCount] = useState(FIRST_PAINT_COUNT);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestId = useRef(0);
  const onlyAvailableRef = useRef(false);
  onlyAvailableRef.current = useContext(OnlyAvailableContext);
  // See BrowseScreen's own identical rebuild for the full reasoning - rebuilt on the same proven
  // shape HomeScreen's own rails use (plain ScrollView, each row's absolute position measured
  // directly via its own onLayout, reactive scrollTo, no interception of up/down at all) instead
  // of a FlatList in numColumns mode with a reactive scrollToOffset correction or explicit
  // nextFocusUp routing, both of which left up/down between rows needing an extra press.
  const gridScrollRef = useRef<any>(null);
  const rowOffsets = useRef<number[]>([]);
  const lastScrolledRow = useRef<number | null>(null);
  const scrollToRow = useCallback((row: number) => {
    if (lastScrolledRow.current === row) return;
    lastScrolledRow.current = row;
    const y = rowOffsets.current[row];
    if (y != null) gridScrollRef.current?.scrollTo({ y: Math.max(0, y - ROW_GAP), animated: true });
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    // Counted on every change, not when the search starts: an answer still on its way used to land
    // after the text had been changed or cleared.
    const myId = ++requestId.current;
    const trimmed = query.trim();
    setFailed(false);
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    debounceRef.current = setTimeout(async () => {
      let shownEarly = false;
      const show = (items: Movie[]) => {
        // A new list starts from its top.
        lastScrolledRow.current = null;
        gridScrollRef.current?.scrollTo({ y: 0, animated: false });
        // A transition, so committing a big result list never pre-empts the next key press.
        startTransition(() => {
          setVisibleCount(FIRST_PAINT_COUNT);
          setResults(items.slice(0, MAX_RESULTS));
        });
      };
      try {
        const items = await searchMovies(trimmed, (early) => {
          if (myId !== requestId.current) return;
          // In "available only" mode the sources may be what makes a title show: with nothing to show
          // yet, keep searching rather than say there are no results.
          if (onlyAvailableRef.current && !early.some(isAvailable)) return;
          shownEarly = true;
          show(early);
          setLoading(false);
        });
        if (myId === requestId.current) {
          if (!shownEarly) show(items);
          // Same titles, now with their sources. Left alone once the viewer is among the cards:
          // in "available only" mode it can add titles, which would move the focused card.
          else if (lastScrolledRow.current === null) startTransition(() => setResults(items.slice(0, MAX_RESULTS)));
        }
      } catch (err) {
        console.error("[Search] failed:", err);
        if (myId === requestId.current) {
          setResults([]);
          setFailed(true);
        }
      } finally {
        if (myId === requestId.current) setLoading(false);
      }
    }, 550);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  useEffect(() => {
    if (visibleCount >= Math.min(results.length, MAX_RESULTS)) return;
    const timer = setTimeout(() => setVisibleCount((n) => n + NUM_COLUMNS), RESULT_ROW_STEP_MS);
    return () => clearTimeout(timer);
  }, [results, visibleCount]);

  // The remote's number keys type digits straight into the search (see KeyEventBridge.onDigitKey).
  useEffect(() => {
    const { KeyEventBridge } = NativeModules;
    if (!KeyEventBridge) return;
    KeyEventBridge.setDigitCaptureActive(true);
    const emitter = new NativeEventEmitter(KeyEventBridge);
    const sub = emitter.addListener("onDigitKey", (event: any) => {
      setQuery((q) => q + String(event.digit));
    });
    return () => {
      sub.remove();
      KeyEventBridge.setDigitCaptureActive(false);
    };
  }, []);

  const availableResults = useAvailableOnly(results);
  const filtered = useMemo(() => {
    const list = typeFilter === "all" ? availableResults : availableResults.filter((m) => m.type === typeFilter);
    return list.slice(0, visibleCount);
  }, [availableResults, typeFilter, visibleCount]);

  // How many of each kind - counted once per result list, not once per pill per render.
  const counts = useMemo(() => {
    const out: Record<TypeFilter, number> = { all: availableResults.length, movie: 0, series: 0 };
    for (const m of availableResults) if (m.type === "movie" || m.type === "series") out[m.type] += 1;
    return out;
  }, [availableResults]);

  const filterLabels: Record<TypeFilter, string> = {
    all: lang === "ar" ? "الكل" : "All",
    movie: t("movies", lang),
    series: t("series", lang),
  };

  // Chunked into rows once here - see BrowseScreen's own identical `rows` for why.
  const rows = useMemo(() => {
    const out: Movie[][] = [];
    for (let i = 0; i < filtered.length; i += NUM_COLUMNS) out.push(filtered.slice(i, i + NUM_COLUMNS));
    return out;
  }, [filtered]);

  const handleCardFocusChange = useCallback(
    (rowIndex: number, focused: boolean) => {
      if (!focused) return;
      scrollToRow(rowIndex);
    },
    [scrollToRow]
  );
  const onRowLayout = useCallback((rowIndex: number, e: { nativeEvent: { layout: { y: number } } }) => {
    rowOffsets.current[rowIndex] = e.nativeEvent.layout.y;
  }, []);

  return (
    <View style={styles.root}>
      {/* v288: the page's name on the logo's line, like every other page (it had none). */}
      <View style={styles.header} pointerEvents="none">
        <PageTitle title={lang === "ar" ? "البحث" : "Search"} />
      </View>
      <View style={styles.topRow}>
      {/* v291 (Apple TV style): a filled rounded field. The in-app VirtualKeyboard drives `query`
          (the OS keyboard has no dependable Arabic/remote layout), so this is a plain display of it:
          the typed text (its end stays in view when long) and a caret after it. */}
      {/* v293: the field lights up while there is text (brighter edge, the icon in a white disc) and
          says how many titles were found at its far end. */}
      <View style={[styles.searchBar, !!query && styles.searchBarActive]}>
        <View style={[styles.searchIconDisc, !!query && styles.searchIconDiscActive]}>
          <SearchIcon size={s(15)} color={query ? "#000" : colors.textMuted} strokeWidth={2.6} />
        </View>
        <View style={styles.inputLine}>
          {query ? (
            <Text style={styles.input} numberOfLines={1} ellipsizeMode="head">
              {query}
            </Text>
          ) : (
            <Text style={[styles.input, styles.inputPlaceholder]} numberOfLines={1}>
              {t("searchPlaceholder", lang)}
            </Text>
          )}
          {!!query && <View style={styles.caret} />}
        </View>
        {!!query.trim() && (loading ? (
          <ActivityIndicator color={colors.textMuted} size="small" />
        ) : (
          <Text style={styles.resultCount}>
            {lang === "ar" ? `${availableResults.length} نتيجة` : `${availableResults.length} found`}
          </Text>
        ))}
      </View>
        {/* v261: one segmented control - icon + name + how many results of that kind. */}
        <View style={styles.filterRow}>
          {(["all", "movie", "series"] as TypeFilter[]).map((k) => {
            const Icon = k === "all" ? LayoutGrid : k === "movie" ? Film : Tv;
            const count = counts[k];
            const selected = typeFilter === k;
            return (
              <Focusable key={k} onPress={() => setTypeFilter(k)} scaleTo={1} focusRadius={s(7)} clipFocusOverflow>
                {(focused: boolean) => (
                  <View style={[styles.filterPill, selected && styles.filterPillActive, focused && styles.filterPillFocused]}>
                    <Icon size={s(15)} color={focused ? "#000" : selected ? "#fff" : colors.textMuted} strokeWidth={2.2} />
                    <Text style={[styles.filterPillText, selected && styles.filterPillTextActive, focused && styles.filterPillTextFocused]}>
                      {filterLabels[k]}
                    </Text>
                    {query.trim().length > 0 && count > 0 && (
                      <Text style={[styles.filterCount, focused && styles.filterCountFocused]}>{count}</Text>
                    )}
                  </View>
                )}
              </Focusable>
            );
          })}
        </View>

      </View>

      <View style={styles.body}>
        <View style={styles.keyboardCol}>
          <VirtualKeyboard onKey={typeChar} onSpace={typeSpace} onBackspace={deleteChar} />
        </View>

        {/* Thin line between the keyboard and the results. */}
        <View style={styles.divider} />

        <View style={styles.resultsCol}>
          {loading && filtered.length === 0 && (
            <View style={styles.centerBox}>
              <ActivityIndicator color="#fff" />
              <Text style={styles.hintText}>{t("searching", lang)}</Text>
            </View>
          )}

          {!loading && query.trim().length === 0 && (
            <View style={styles.centerBox}>
              <View style={styles.hintBadge}>
                <SearchIcon size={s(30)} color={colors.textSecondary} strokeWidth={2} />
              </View>
              <Text style={styles.hintTitle}>{lang === "ar" ? "ابحث في CTV Plus" : "Search CTV Plus"}</Text>
              <Text style={styles.hintText}>{t("searchHint", lang)}</Text>
            </View>
          )}

          {!loading && query.trim().length > 0 && filtered.length === 0 && (
            <View style={styles.centerBox}>
              <View style={styles.hintBadge}>
                <SearchX size={s(30)} color={colors.textSecondary} strokeWidth={2} />
              </View>
              <Text style={styles.hintTitle}>{failed ? (lang === "ar" ? "تعذّر الاتصال بالخادم" : "Can't reach the server") : t("searchEmpty", lang)}</Text>
              <Text style={styles.hintText}>
                {failed ? (lang === "ar" ? "تحقق من الإنترنت ثم أعد البحث" : "Check the internet, then search again") : lang === "ar" ? "جرّب اسماً آخر أو اكتبه بالإنجليزية" : "Try another name, or type it in Arabic"}
              </Text>
            </View>
          )}

          {filtered.length > 0 && (
            <Text style={styles.resultsTitle}>
              {lang === "ar" ? "أفضل النتائج" : "Top results"}
            </Text>
          )}

          {filtered.length > 0 && (
            <ScrollView
              ref={gridScrollRef}
              contentContainerStyle={styles.grid}
              showsVerticalScrollIndicator={false}
              scrollsChildToFocus={false}
              style={loading ? styles.gridLoading : undefined}
            >
              {rows.map((rowItems, rowIndex) => (
                <Row
                  key={rowIndex}
                  items={rowItems}
                  rowIndex={rowIndex}
                  lang={lang}
                  onSelect={onSelect}
                  onCardFocusChange={handleCardFocusChange}
                  onRowLayout={onRowLayout}
                />
              ))}
            </ScrollView>
          )}
        </View>
      </View>
    </View>
  );
}

// See BrowseScreen's own identical Row component for the full reasoning.
const Row = React.memo(function Row({
  items,
  rowIndex,
  lang,
  onSelect,
  onCardFocusChange,
  onRowLayout,
}: {
  items: Movie[];
  rowIndex: number;
  lang: Lang;
  onSelect: (movie: Movie) => void;
  onCardFocusChange: (rowIndex: number, focused: boolean) => void;
  onRowLayout: (rowIndex: number, e: { nativeEvent: { layout: { y: number } } }) => void;
}) {
  return (
    <View style={styles.row} onLayout={(e) => onRowLayout(rowIndex, e)}>
      {items.map((movie, i) => (
        <MovieCard key={movie.id} width={RESULT_CARD_W} movie={movie} lang={lang} onSelect={onSelect} onFocusChange={(f) => onCardFocusChange(rowIndex, f)} trapRight={i === items.length - 1} />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  // paddingTop lowered (was 40) - per explicit request, to match BrowseScreen's own headerRow
  // level (see its own comment) - keeps every sidebar-adjacent screen's title at the same height.
  // Starts below the logo's line (its field and buttons used to sit right on it).
  root: { flex: 1, backgroundColor: colors.bg, paddingLeft: spacing.contentStart, paddingTop: s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height + s(18) },
  header: {
    position: "absolute",
    left: 0,
    top: s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height / 2 - s(32),
    height: s(64),
    flexDirection: "row",
    alignItems: "center",
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: s(12),
    borderRadius: s(10),
    paddingLeft: s(8),
    paddingRight: s(18),
    height: s(48),
    width: SEARCH_BAR_WIDTH,
    backgroundColor: "#16161a",
    borderWidth: 1,
    borderColor: "#25252b",
  },
  searchBarActive: { backgroundColor: "#1c1c21", borderColor: "#4a4a52" },
  searchIconDisc: { width: s(32), height: s(32), borderRadius: s(16), alignItems: "center", justifyContent: "center", backgroundColor: "#24242a" },
  searchIconDiscActive: { backgroundColor: "#fff" },
  resultCount: { color: colors.textMuted, fontSize: fs(13), fontFamily: font.semiBold, includeFontPadding: false },
  inputLine: { flex: 1, flexDirection: "row", alignItems: "center" },
  // Bigger per request - easier to read what's been typed from the couch.
  input: { flexShrink: 1, color: "#fff", fontSize: fs(20), fontFamily: font.bold, padding: 0, includeFontPadding: false },
  inputPlaceholder: { fontFamily: font.regular, color: colors.textFaint, fontSize: fs(17) },
  caret: { width: s(2), height: fs(24), marginLeft: s(3), borderRadius: s(1), backgroundColor: "#ffffff" },
  // The keyboard column has a fixed width and never scrolls; only resultsCol's own FlatList
  // does - flex:1 on this row plus flex:1 on resultsCol is what lets that FlatList size itself
  // to (and scroll within) the remaining space instead of pushing the whole page taller.
  // gap on each side of the divider - together the same space the two columns had before.
  body: { flex: 1, flexDirection: "row", marginTop: s(8), gap: GRID_GAP },
  divider: { width: 1, backgroundColor: "#222226" },
  keyboardCol: { width: KEYBOARD_COL_WIDTH },
  resultsCol: { flex: 1, paddingRight: GRID_END_PADDING },
  topRow: { flexDirection: "row", alignItems: "center" },
  // Same level as the search bar; the left margin lines the pills up with the results column below.
  filterRow: {
    flexDirection: "row",
    gap: s(4),
    marginLeft: GRID_GAP * 2,
    padding: s(4),
    borderRadius: s(10),
    backgroundColor: "#111114",
    borderWidth: 1,
    borderColor: "#1f1f25",
  },
  filterPill: { flexDirection: "row", alignItems: "center", gap: s(8), paddingHorizontal: s(18), height: s(38), borderRadius: s(7), backgroundColor: "rgba(255,255,255,0)" },
  filterPillActive: { backgroundColor: "#2e2e35" },
  filterPillFocused: { backgroundColor: button.focused },
  filterPillText: { color: colors.textMuted, fontSize: fs(13), fontFamily: font.semiBold, includeFontPadding: false },
  filterPillTextActive: { color: "#fff" },
  filterPillTextFocused: { color: "#000" },
  filterCount: { color: colors.textMuted, fontSize: fs(11.5), fontFamily: font.regular, includeFontPadding: false },
  filterCountFocused: { color: "rgba(0,0,0,0.55)" },
  centerBox: { marginTop: s(60), alignItems: "center", gap: s(8) },
  hintBadge: {
    width: s(72),
    height: s(72),
    borderRadius: s(36),
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1c1c1f",
    marginBottom: s(8),
  },
  hintTitle: { color: "#fff", fontSize: fs(19), fontFamily: font.bold, includeFontPadding: false },
  hintText: { color: colors.textFaint, fontSize: fs(14), fontFamily: font.semiBold, includeFontPadding: false },
  resultsTitle: { color: "#fff", fontSize: fs(17), fontFamily: font.bold, includeFontPadding: false, marginTop: s(2), marginLeft: s(4) },
  grid: { paddingLeft: s(4), paddingBottom: s(40), paddingTop: s(14) },
  gridLoading: { opacity: 0.55 },
  row: { flexDirection: "row", marginBottom: ROW_GAP },
});

// v288: App re-renders on every app-level change (a sidebar list move, a page switch) - memo keeps
// this screen (often mounted but hidden) out of it unless its own props changed.
export default React.memo(SearchScreen);
