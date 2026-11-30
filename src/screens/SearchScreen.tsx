import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, TextInput, ScrollView, Dimensions, ActivityIndicator, StyleSheet, NativeModules, NativeEventEmitter } from "react-native";
import { Search as SearchIcon, SearchX, History } from "lucide-react-native";
import type { Movie } from "../api";
import { searchMovies, fetchMoviesPage } from "../api";
import MovieCard, { CARD_TOTAL_WIDTH } from "../components/MovieCard";
import OpenCardRow, { useOpenCell } from "../components/OpenCardRow";
import VirtualKeyboard from "../components/VirtualKeyboard";
import Focusable from "../components/Focusable";
import { colors, font, radius, spacing } from "../theme";
import { s, fs } from "../scale";
import { Lang, t } from "../i18n";
import { useAvailableOnly } from "../availability";
import { loadJson, saveJson, storageKeys } from "../storage";
import { SIDEBAR_LOGO } from "../theme";

// Matches the search bar's own width above it (see searchBar.maxWidth) - sharing one constant
// makes that alignment deliberate instead of coincidental. The results grid gets whatever width
// is left, not the other way around, since the keyboard's own layout is fixed while the grid's
// column count already adapts to any width.
// Rows are 10 keys wide (see VirtualKeyboard), the whole keyboard 36% of the screen. The search bar above is exactly as wide as the keyboard under
// it, so the two read as one block.
const KEYBOARD_COL_WIDTH = Math.round(Dimensions.get("window").width * 0.36);
// The input panel's inner padding (the keyboard sits inside it).
const PANEL_PAD = s(20);
const SEARCH_BAR_WIDTH = KEYBOARD_COL_WIDTH;
const GRID_END_PADDING = s(24);
const GRID_GAP = s(32);
// Shared height of the search field and the All/Movies/Series buttons.
const CONTROL_H = s(48);
// body's own `gap` now separates three children (keyboardCol, the divider line, resultsCol),
// not two - it applies twice, plus the divider's own 1px width, so both have to come off here
// too or the grid's column count would be computed one column too generous.
// Results fill their column exactly: as many ~150-wide posters as fit, widened to use the leftover.
const RESULTS_W = Dimensions.get("window").width - spacing.contentStart - KEYBOARD_COL_WIDTH - GRID_GAP - GRID_END_PADDING - s(4);
const NUM_COLUMNS = Math.max(3, Math.floor(RESULTS_W / (s(150) + s(16))));
const RESULT_CARD_W = Math.floor(RESULTS_W / NUM_COLUMNS) - s(16);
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
const MAX_RECENT = 8;

export default function SearchScreen({ lang, onSelect: onSelectProp }: Props) {
  const [query, setQuery] = useState("");
  // Searches that led to opening a title - offered as one-press chips while the field is empty.
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    loadJson<string[]>(storageKeys.recentSearches, []).then((list) => setRecent(Array.isArray(list) ? list : []));
  }, []);
  const queryRef = useRef(query);
  queryRef.current = query;
  const onSelect = useCallback(
    (movie: Movie) => {
      const q = queryRef.current.trim();
      if (q.length >= 2) {
        setRecent((prev) => {
          const next = [q, ...prev.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, MAX_RECENT);
          saveJson(storageKeys.recentSearches, next);
          return next;
        });
      }
      onSelectProp(movie);
    },
    [onSelectProp]
  );
  // Stable, so the memoized keyboard doesn't re-render on every key press.
  const typeChar = useCallback((ch: string) => setQuery((q) => q + ch), []);
  const typeSpace = useCallback(() => setQuery((q) => q + " "), []);
  const deleteChar = useCallback(() => setQuery((q) => q.slice(0, -1)), []);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [results, setResults] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(false);
  const [visibleCount, setVisibleCount] = useState(FIRST_PAINT_COUNT);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestId = useRef(0);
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
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    debounceRef.current = setTimeout(async () => {
      const myId = ++requestId.current;
      try {
        const items = await searchMovies(trimmed);
        if (myId === requestId.current) {
          // A transition, so committing a big result list never pre-empts the next key press.
          startTransition(() => {
            setVisibleCount(FIRST_PAINT_COUNT);
            setResults(items.slice(0, MAX_RESULTS));
          });
        }
      } catch (err) {
        console.error("[Search] failed:", err);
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

  const filterLabels: Record<TypeFilter, string> = {
    all: lang === "ar" ? "الكل" : "All",
    movie: t("movies", lang),
    series: t("series", lang),
  };

  // Before anything is typed, the page offers the most watched titles instead of an empty column.
  const [popular, setPopular] = useState<Movie[]>([]);
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchMoviesPage("movie", 1, NUM_COLUMNS, "popularity").catch(() => null),
      fetchMoviesPage("series", 1, NUM_COLUMNS, "popularity").catch(() => null),
    ]).then(([movies, shows]) => {
      if (cancelled) return;
      const a = movies?.items ?? [];
      const b = shows?.items ?? [];
      const mixed: Movie[] = [];
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        if (a[i]) mixed.push(a[i]);
        if (b[i]) mixed.push(b[i]);
      }
      setPopular(mixed.slice(0, NUM_COLUMNS * 2));
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const availablePopular = useAvailableOnly(popular);
  const showingPopular = !query.trim();
  const gridItems = showingPopular ? availablePopular : filtered;

  // Chunked into rows once here - see BrowseScreen's own identical `rows` for why.
  const rows = useMemo(() => {
    const out: Movie[][] = [];
    for (let i = 0; i < gridItems.length; i += NUM_COLUMNS) out.push(gridItems.slice(i, i + NUM_COLUMNS));
    return out;
  }, [gridItems]);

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

  const { openCell, onCardFocus } = useOpenCell();
  const trimmed = query.trim();
  const totalMatches = typeFilter === "all" ? availableResults.length : availableResults.filter((m) => m.type === typeFilter).length;
  const ar = lang === "ar";
  return (
    <View style={styles.root}>
      <View style={styles.body}>
        <View style={styles.keyboardCol}>
          <View style={styles.titleRow}>
            <View style={styles.titleBar} />
            <Text style={styles.title}>{ar ? "البحث" : "Search"}</Text>
          </View>
          {/* What's typed, large, on a thin line - no box. The keyboard below types into it. */}
          <View style={styles.queryRow}>
            <SearchIcon size={s(22)} color={trimmed ? "#fff" : colors.textFaint} strokeWidth={2.2} />
            <Text numberOfLines={1} style={[styles.queryText, !query && styles.queryPlaceholder]}>
              {query || t("searchPlaceholder", lang)}
            </Text>
            {!!query && <View style={styles.caret} />}
          </View>
          <View style={[styles.queryLine, !!trimmed && styles.queryLineActive]} />
          <VirtualKeyboard onKey={typeChar} onSpace={typeSpace} onBackspace={deleteChar} />
          <Text style={styles.panelHint}>
            {ar ? "يمكنك أيضًا الكتابة بأزرار الأرقام في الريموت." : "You can also type with the remote's number keys."}
          </Text>
        </View>

        <View style={styles.resultsCol}>
          <View style={styles.resultsHeader}>
            <View style={styles.headingCol}>
              <Text numberOfLines={1} style={styles.heading}>
                {showingPopular ? (ar ? "الأكثر شعبية" : "Popular now") : ar ? `نتائج «${trimmed}»` : `Results for "${trimmed}"`}
              </Text>
              {!showingPopular && !loading && totalMatches > 0 && (
                <Text style={styles.resultsCount}>{ar ? `${totalMatches} نتيجة` : `${totalMatches} results`}</Text>
              )}
            </View>
            {!showingPopular && (
              <View style={styles.filterRow}>
                {(["all", "movie", "series"] as TypeFilter[]).map((k) => (
                  <Focusable key={k} onPress={() => setTypeFilter(k)} scaleTo={1.04} focusRadius={CONTROL_H / 2} trapRight={k === "series"}>
                    {(focused: boolean) => (
                      <View style={[styles.filterPill, typeFilter === k && !focused && styles.filterPillActive, focused && styles.filterPillFocused]}>
                        <Text style={[styles.filterPillText, typeFilter === k && styles.filterPillTextActive, focused && styles.filterPillTextFocused]}>
                          {filterLabels[k]}
                        </Text>
                      </View>
                    )}
                  </Focusable>
                ))}
              </View>
            )}
          </View>

          {showingPopular && recent.length > 0 && (
            <View style={styles.recentBox}>
              <View style={styles.recentHeader}>
                <History size={s(15)} color={colors.textMuted} strokeWidth={2} />
                <Text style={styles.recentTitle}>{ar ? "عمليات البحث الأخيرة" : "Recent searches"}</Text>
              </View>
              <View style={styles.recentChips}>
                {recent.map((q, i) => (
                  <Focusable key={q} onPress={() => setQuery(q)} scaleTo={1.04} focusRadius={s(18)} trapRight={i === recent.length - 1}>
                    {(focused: boolean) => (
                      <View style={[styles.chip, focused && styles.chipFocused]}>
                        <Text numberOfLines={1} style={[styles.chipText, focused && styles.chipTextFocused]}>{q}</Text>
                      </View>
                    )}
                  </Focusable>
                ))}
              </View>
            </View>
          )}

          {!showingPopular && loading && filtered.length === 0 && (
            <View style={styles.stateBox}>
              <ActivityIndicator color="#fff" />
              <Text style={styles.stateTitle}>{t("searching", lang)}</Text>
            </View>
          )}

          {!showingPopular && !loading && filtered.length === 0 && (
            <View style={styles.stateBox}>
              <View style={styles.stateIcon}>
                <SearchX size={s(24)} color={colors.textMuted} strokeWidth={1.8} />
              </View>
              <Text style={styles.stateTitle}>{t("searchEmpty", lang)}</Text>
              <Text style={styles.stateHint}>{ar ? "جرّب كتابة الاسم بطريقة أخرى أو بالإنجليزية." : "Try another spelling, or the English title."}</Text>
            </View>
          )}

          {gridItems.length > 0 && (
            <ScrollView
              ref={gridScrollRef}
              contentContainerStyle={styles.grid}
              showsVerticalScrollIndicator={false}
              scrollsChildToFocus={false}
              style={!showingPopular && loading ? styles.gridLoading : undefined}
            >
              {rows.map((rowItems, rowIndex) => (
                <Row
                  key={`${showingPopular ? "p" : "r"}${rowIndex}`}
                  items={rowItems}
                  rowIndex={rowIndex}
                  lang={lang}
                  onSelect={onSelect}
                  onCardFocusChange={handleCardFocusChange}
                  onRowLayout={onRowLayout}
                  openCol={openCell && openCell.row === rowIndex ? openCell.col : null}
                  onCardFocus={onCardFocus}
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
  openCol,
  onCardFocus,
}: {
  // The open card in this row (see OpenCardRow), and the screen-wide handler that opens it.
  openCol: number | null;
  onCardFocus: (row: number, col: number, focused: boolean) => void;
  items: Movie[];
  rowIndex: number;
  lang: Lang;
  onSelect: (movie: Movie) => void;
  onCardFocusChange: (rowIndex: number, focused: boolean) => void;
  onRowLayout: (rowIndex: number, e: { nativeEvent: { layout: { y: number } } }) => void;
}) {
  return (
    <View style={styles.row} onLayout={(e) => onRowLayout(rowIndex, e)}>
      <OpenCardRow
        items={items}
        row={rowIndex}
        openCol={openCol}
        onCardFocus={onCardFocus}
        onFocusIndex={() => onCardFocusChange(rowIndex, true)}
        cardWidth={RESULT_CARD_W}
        openLeftFrom={Math.ceil(NUM_COLUMNS / 2)}
        lang={lang}
        onSelect={onSelect}
      />
    </View>
  );
});

const ROOT_PADDING_TOP = s(30);
const TITLE_ROW_H = fs(19) * 1.8;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingLeft: spacing.contentStart, paddingTop: ROOT_PADDING_TOP },
  body: { flex: 1, flexDirection: "row", gap: GRID_GAP },
  // One rounded panel, top to bottom: title, what's typed, keyboard.
  keyboardCol: {
    width: KEYBOARD_COL_WIDTH,
    marginBottom: s(24),
    paddingHorizontal: PANEL_PAD,
    paddingBottom: PANEL_PAD,
    borderRadius: s(24),
    backgroundColor: "#0e0e11",
    borderWidth: 1,
    borderColor: "#1c1c21",
  },
  panelHint: { color: colors.textFaint, fontSize: fs(12), fontFamily: font.regular, marginTop: s(14), textAlign: "center" },
  resultsCol: { flex: 1, paddingRight: GRID_END_PADDING },
  // Same title height as every other page (centred on the sidebar logo), inside the panel.
  titleRow: {
    height: TITLE_ROW_H,
    marginTop: s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height / 2 - TITLE_ROW_H / 2 - ROOT_PADDING_TOP,
    marginBottom: s(14),
    flexDirection: "row",
    alignItems: "center",
    gap: s(10),
  },
  titleBar: { width: s(4), height: s(18), borderRadius: 3, backgroundColor: "#fff" },
  title: { color: "#fff", fontSize: fs(19), fontFamily: font.semiBold, includeFontPadding: false },
  queryRow: { flexDirection: "row", alignItems: "center", gap: s(12), height: s(46), paddingHorizontal: s(4) },
  queryText: { flexShrink: 1, color: "#fff", fontSize: fs(22), fontFamily: font.semiBold, includeFontPadding: false },
  queryPlaceholder: { color: colors.textFaint, fontFamily: font.regular, fontSize: fs(20) },
  caret: { width: 2, height: s(26), backgroundColor: "#fff", marginLeft: -s(6) },
  queryLine: { height: 2, borderRadius: 1, backgroundColor: "#2b2b31", marginTop: s(6), marginBottom: s(4) },
  queryLineActive: { backgroundColor: "#fff" },
  resultsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: s(16),
    marginTop: s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height / 2 - TITLE_ROW_H / 2 - ROOT_PADDING_TOP,
    minHeight: TITLE_ROW_H,
    marginBottom: s(10),
  },
  headingCol: { flexShrink: 1, flexDirection: "row", alignItems: "baseline", gap: s(12) },
  heading: { flexShrink: 1, color: "#fff", fontSize: fs(19), fontFamily: font.semiBold },
  filterRow: { flexDirection: "row", gap: s(10) },
  filterPill: {
    height: s(40),
    minWidth: s(90),
    paddingHorizontal: s(20),
    borderRadius: s(20),
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#141417",
    borderWidth: 1,
    borderColor: "#2b2b31",
  },
  filterPillActive: { backgroundColor: "#2a2a30", borderColor: "#45454d" },
  filterPillFocused: { backgroundColor: "#fff", borderColor: "#fff" },
  filterPillText: { color: colors.textMuted, fontSize: fs(14), fontFamily: font.semiBold, includeFontPadding: false },
  filterPillTextActive: { color: "#fff" },
  filterPillTextFocused: { color: "#000" },
  resultsCount: { color: colors.textMuted, fontSize: fs(13), fontFamily: font.regular },
  // States (searching / nothing typed / no results)
  stateBox: { marginTop: s(70), alignItems: "center", gap: s(8), paddingHorizontal: s(40) },
  stateIcon: {
    width: s(56),
    height: s(56),
    borderRadius: s(28),
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: "#1f1f1f",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: s(6),
  },
  stateTitle: { color: "#fff", fontSize: fs(15), fontFamily: font.semiBold, textAlign: "center" },
  stateHint: { color: colors.textMuted, fontSize: fs(13), fontFamily: font.regular, textAlign: "center" },
  // Recent searches
  recentBox: { marginBottom: s(14), gap: s(10) },
  recentHeader: { flexDirection: "row", alignItems: "center", gap: s(8) },
  recentTitle: { color: colors.textSecondary, fontSize: fs(14), fontFamily: font.semiBold },
  recentChips: { flexDirection: "row", flexWrap: "wrap", gap: s(10) },
  chip: {
    height: s(40),
    maxWidth: s(260),
    paddingHorizontal: s(18),
    borderRadius: s(20),
    justifyContent: "center",
    backgroundColor: "#141417",
    borderWidth: 1,
    borderColor: "#2b2b31",
  },
  chipFocused: { backgroundColor: "#fff", borderColor: "#fff" },
  chipText: { color: colors.textSecondary, fontSize: fs(13.5), fontFamily: font.semiBold, includeFontPadding: false },
  chipTextFocused: { color: "#000" },
  grid: { paddingLeft: s(4), paddingBottom: s(40), paddingTop: s(14) },
  gridLoading: { opacity: 0.55 },
  row: { flexDirection: "row", marginBottom: ROW_GAP },
});
