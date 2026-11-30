import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, TextInput, ScrollView, Dimensions, ActivityIndicator, StyleSheet, NativeModules, NativeEventEmitter } from "react-native";
import { Search as SearchIcon, SearchX, History } from "lucide-react-native";
import type { Movie } from "../api";
import { searchMovies } from "../api";
import MovieCard, { CARD_TOTAL_WIDTH } from "../components/MovieCard";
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
const SEARCH_BAR_WIDTH = KEYBOARD_COL_WIDTH;
const GRID_END_PADDING = s(24);
const GRID_GAP = s(32);
// Shared height of the search field and the All/Movies/Series buttons.
const CONTROL_H = s(48);
// body's own `gap` now separates three children (keyboardCol, the divider line, resultsCol),
// not two - it applies twice, plus the divider's own 1px width, so both have to come off here
// too or the grid's column count would be computed one column too generous.
const NUM_COLUMNS = Math.max(
  2,
  Math.floor((Dimensions.get("window").width - spacing.contentStart - KEYBOARD_COL_WIDTH - GRID_GAP * 2 - GRID_END_PADDING) / CARD_TOTAL_WIDTH)
);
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
          {/* Field and keyboard in one panel - one input surface. */}
          <View style={styles.inputPanel}>
          <View style={styles.searchBar}>
            <SearchIcon size={s(20)} color={colors.textMuted} strokeWidth={2.2} />
            {/* showSoftInputOnFocus=false: the custom VirtualKeyboard below drives `query`; this
                TextInput is only a styled display of it (with a real blinking caret). */}
            <TextInput
              value={query}
              editable={false}
              showSoftInputOnFocus={false}
              placeholder={t("searchPlaceholder", lang)}
              placeholderTextColor={colors.textFaint}
              style={styles.input}
            />
          </View>
          <VirtualKeyboard onKey={typeChar} onSpace={typeSpace} onBackspace={deleteChar} />
          </View>
        </View>

        <View style={styles.resultsCol}>
          <View style={styles.resultsHeader}>
            <View style={styles.filterRow}>
              {(["all", "movie", "series"] as TypeFilter[]).map((k) => (
                <Focusable key={k} onPress={() => setTypeFilter(k)} scaleTo={1.04} focusRadius={CONTROL_H / 2}>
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
            {!!trimmed && !loading && totalMatches > 0 && (
              <Text style={styles.resultsCount}>{ar ? `${totalMatches} نتيجة` : `${totalMatches} results`}</Text>
            )}
          </View>

          {loading && filtered.length === 0 && (
            <View style={styles.stateBox}>
              <ActivityIndicator color="#fff" />
              <Text style={styles.stateTitle}>{t("searching", lang)}</Text>
            </View>
          )}

          {!loading && !trimmed && (
            recent.length > 0 ? (
              <View style={styles.recentBox}>
                <View style={styles.recentHeader}>
                  <History size={s(16)} color={colors.textMuted} strokeWidth={2} />
                  <Text style={styles.recentTitle}>{ar ? "عمليات البحث الأخيرة" : "Recent searches"}</Text>
                </View>
                <View style={styles.recentChips}>
                  {recent.map((q) => (
                    <Focusable key={q} onPress={() => setQuery(q)} scaleTo={1.04} focusRadius={s(20)}>
                      {(focused: boolean) => (
                        <View style={[styles.chip, focused && styles.chipFocused]}>
                          <Text numberOfLines={1} style={[styles.chipText, focused && styles.chipTextFocused]}>{q}</Text>
                        </View>
                      )}
                    </Focusable>
                  ))}
                </View>
              </View>
            ) : (
              <View style={styles.stateBox}>
                <View style={styles.stateIcon}>
                  <SearchIcon size={s(24)} color={colors.textMuted} strokeWidth={1.8} />
                </View>
                <Text style={styles.stateTitle}>{t("searchHint", lang)}</Text>
                <Text style={styles.stateHint}>{ar ? "اكتب اسم فيلم أو مسلسل بالعربية أو الإنجليزية." : "Type a movie or series name in Arabic or English."}</Text>
              </View>
            )
          )}

          {!loading && !!trimmed && filtered.length === 0 && (
            <View style={styles.stateBox}>
              <View style={styles.stateIcon}>
                <SearchX size={s(24)} color={colors.textMuted} strokeWidth={1.8} />
              </View>
              <Text style={styles.stateTitle}>{t("searchEmpty", lang)}</Text>
              <Text style={styles.stateHint}>{ar ? "جرّب كتابة الاسم بطريقة أخرى أو بالإنجليزية." : "Try another spelling, or the English title."}</Text>
            </View>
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
      {items.map((movie) => (
        <MovieCard key={movie.id} movie={movie} lang={lang} onSelect={onSelect} onFocusChange={(f) => onCardFocusChange(rowIndex, f)} />
      ))}
    </View>
  );
});

const ROOT_PADDING_TOP = s(30);
const TITLE_ROW_H = fs(19) * 1.8;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingLeft: spacing.contentStart, paddingTop: ROOT_PADDING_TOP },
  body: { flex: 1, flexDirection: "row", gap: GRID_GAP * 2 },
  keyboardCol: { width: KEYBOARD_COL_WIDTH },
  resultsCol: { flex: 1, paddingRight: GRID_END_PADDING },
  // Same title placement as every other page (centred on the sidebar logo).
  titleRow: {
    height: TITLE_ROW_H,
    marginTop: s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height / 2 - TITLE_ROW_H / 2 - ROOT_PADDING_TOP,
    marginBottom: s(16),
    flexDirection: "row",
    alignItems: "center",
    gap: s(10),
  },
  titleBar: { width: s(4), height: s(18), borderRadius: 3, backgroundColor: "#fff" },
  title: { color: "#fff", fontSize: fs(19), fontFamily: font.semiBold, includeFontPadding: false },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: s(12),
    height: CONTROL_H,
    borderRadius: CONTROL_H / 2,
    paddingHorizontal: s(20),
    alignSelf: "stretch",
    backgroundColor: "#0b0b0d",
    borderWidth: 1,
    borderColor: "#2b2b31",
  },
  inputPanel: {
    padding: s(14),
    paddingBottom: s(16),
    borderRadius: s(22),
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: "#1f1f1f",
  },
  input: { flex: 1, color: "#fff", fontSize: fs(18), fontFamily: font.semiBold, padding: 0, includeFontPadding: false },
  // Lined up with the search field on the left (same top as it).
  resultsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height / 2 - TITLE_ROW_H / 2 - ROOT_PADDING_TOP + TITLE_ROW_H + s(16) + s(14),
    height: CONTROL_H,
    marginBottom: s(8),
  },
  filterRow: { flexDirection: "row", gap: s(10) },
  filterPill: {
    height: CONTROL_H,
    minWidth: s(108),
    paddingHorizontal: s(24),
    borderRadius: CONTROL_H / 2,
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
  recentBox: { marginTop: s(24), gap: s(14) },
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
