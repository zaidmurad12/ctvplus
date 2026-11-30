import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, findNodeHandle } from "react-native";
import type { Movie } from "../api";
import { fetchMoviesPage } from "../api";
import OpenCardRow, { useOpenCell } from "../components/OpenCardRow";
import { FilterBar } from "./BrowseScreen";
import { colors, font, spacing, SIDEBAR_LOGO, PAGE_TITLE_LEFT } from "../theme";
import { s, fs } from "../scale";
import { Lang, languageName } from "../i18n";
import { OnlyAvailableContext } from "../availability";
import { useSidebarHomeHandle } from "../focusRefs";

// The Movies / Series pages: the filters on top (genre and order - the same up/down steppers as
// before, no language filter any more) and, below, one open-ended row per language (English first,
// then Arabic, ...). Each row slides sideways keeping the focused title at its start, loads in small
// pages as you move along it, and rows far down only load once you get near them. A language with
// nothing for the current filters simply doesn't show.

type Kind = "movie" | "series";
type SortKey = "newest" | "views" | "rating";
const SORT_TO_BACKEND: Record<SortKey, "releaseDate" | "popularity" | "rating"> = {
  newest: "releaseDate",
  views: "popularity",
  rating: "rating",
};

// The catalog keeps TMDB's English genre names, and TMDB names some TV genres differently - each
// genre says what to ask for per kind; null = that kind has no such genre (then it isn't offered).
const GENRES: { key: string; ar: string; en: string; movie: string | null; tv: string | null }[] = [
  { key: "action", ar: "أكشن", en: "Action", movie: "Action", tv: "Action & Adventure" },
  { key: "drama", ar: "دراما", en: "Drama", movie: "Drama", tv: "Drama" },
  { key: "comedy", ar: "كوميديا", en: "Comedy", movie: "Comedy", tv: "Comedy" },
  { key: "crime", ar: "جريمة", en: "Crime", movie: "Crime", tv: "Crime" },
  { key: "thriller", ar: "تشويق", en: "Thriller", movie: "Thriller", tv: null },
  { key: "horror", ar: "رعب", en: "Horror", movie: "Horror", tv: null },
  { key: "mystery", ar: "غموض", en: "Mystery", movie: "Mystery", tv: "Mystery" },
  { key: "scifi", ar: "خيال علمي", en: "Sci-Fi", movie: "Science Fiction", tv: "Sci-Fi & Fantasy" },
  { key: "fantasy", ar: "فانتازيا", en: "Fantasy", movie: "Fantasy", tv: null },
  { key: "adventure", ar: "مغامرة", en: "Adventure", movie: "Adventure", tv: null },
  { key: "animation", ar: "رسوم متحركة", en: "Animation", movie: "Animation", tv: "Animation" },
  { key: "family", ar: "عائلي", en: "Family", movie: "Family", tv: "Family" },
  { key: "kids", ar: "أطفال", en: "Kids", movie: null, tv: "Kids" },
  { key: "romance", ar: "رومانسي", en: "Romance", movie: "Romance", tv: null },
  { key: "history", ar: "تاريخي", en: "History", movie: "History", tv: null },
  { key: "war", ar: "حرب", en: "War", movie: "War", tv: "War & Politics" },
  { key: "documentary", ar: "وثائقي", en: "Documentary", movie: "Documentary", tv: "Documentary" },
  { key: "music", ar: "موسيقى", en: "Music", movie: "Music", tv: null },
  { key: "western", ar: "وسترن", en: "Western", movie: "Western", tv: "Western" },
];

const LANGUAGES = ["en", "ar", "tr", "ko", "hi", "ja", "es", "fr", "zh", "ru", "it", "de", "fa"];

const PAGE_SIZE = 20;
const POSTER_W = s(150);
const STEP = POSTER_W + 2 * s(8);
const LOAD_AHEAD_ROWS = 2;
const LOAD_MORE_WHEN_LEFT = 6;
const RAIL_PAD_LEFT = spacing.contentStart - spacing.sidebarWidth;
const RAIL_PAD_TOP = s(14);

export default function CatalogRowsScreen({ title, type, lang, onSelect }: { title: string; type: Kind; lang: Lang; onSelect: (movie: Movie) => void }) {
  const [genreKey, setGenreKey] = useState("all");
  const [sort, setSort] = useState<SortKey>("newest");
  const availableOnly = useContext(OnlyAvailableContext);
  const ar = lang === "ar";
  const genre = GENRES.find((g) => g.key === genreKey);
  const genreValue = genre ? (type === "movie" ? genre.movie : genre.tv) ?? undefined : undefined;
  const homeHandle = useSidebarHomeHandle() ?? undefined;

  const [loadUpTo, setLoadUpTo] = useState(LOAD_AHEAD_ROWS);
  const filterKey = `${type}|${genreKey}|${sort}|${availableOnly ? 1 : 0}`;
  const scrollRef = useRef<any>(null);
  const rowOffsets = useRef<number[]>([]);
  const lastRowRef = useRef<number | null>(null);
  // Which rows have titles (an empty language hides itself) - the first of them is where the
  // filters hand focus down to, and where UP leads back to the filters.
  const [filledRows, setFilledRows] = useState<number[]>([]);
  const firstCards = useRef<Record<number, View | null>>({});
  useEffect(() => {
    setLoadUpTo(LOAD_AHEAD_ROWS);
    setFilledRows([]);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    lastRowRef.current = null;
  }, [filterKey]);
  const onRowFilled = useCallback((row: number) => {
    setFilledRows((prev) => (prev.includes(row) ? prev : [...prev, row].sort((a, b) => a - b)));
  }, []);
  const firstRow = filledRows[0];
  // The row holding focus. Every other row slides back to its start the moment focus leaves it, so
  // coming back to a row always lands on its first title - and LEFT from there is the sidebar.
  const [currentRow, setCurrentRow] = useState<number | null>(null);
  const onRowFocus = useCallback((row: number) => {
    setCurrentRow(row);
    setLoadUpTo((n) => Math.max(n, row + LOAD_AHEAD_ROWS));
    if (lastRowRef.current === row) return;
    lastRowRef.current = row;
    const y = rowOffsets.current[row];
    if (y != null) scrollRef.current?.scrollTo({ y: Math.max(0, y - s(6)), animated: true });
  }, []);
  const onRowLayout = useCallback((row: number, y: number) => {
    rowOffsets.current[row] = y;
  }, []);
  const { openCell, onCardFocus } = useOpenCell();
  // The page opens with focus on the first card (hasTVPreferredFocus), but that initial focus doesn't
  // report a focus event on this TV - so that card never opened until the D-pad moved. Once the first
  // row arrives (only on entering the page, not after a filter change - focus is on the filters then),
  // it is opened as if it had just been focused.
  const autoOpenedRef = useRef(false);
  useEffect(() => {
    if (autoOpenedRef.current || firstRow == null) return;
    autoOpenedRef.current = true;
    onCardFocus(firstRow, 0, true);
  }, [firstRow, onCardFocus]);

  const [filterBarHandle, setFilterBarHandle] = useState<number | undefined>(undefined);
  const setFilterBarRef = useCallback((node: View | null) => {
    if (node) setFilterBarHandle(findNodeHandle(node) ?? undefined);
  }, []);
  const registerFirstCard = useCallback((row: number, node: View | null) => {
    firstCards.current[row] = node;
  }, []);

  const steppers = useMemo(
    () => [
      {
        key: "genre",
        label: ar ? "التصنيف" : "Genre",
        options: [
          { key: "all", label: ar ? "الكل" : "All" },
          ...GENRES.filter((g) => (type === "movie" ? g.movie : g.tv) != null).map((g) => ({ key: g.key, label: ar ? g.ar : g.en })),
        ],
        selectedKey: genreKey,
        onChange: (k: string) => setGenreKey(k),
      },
      {
        key: "sort",
        label: ar ? "الترتيب" : "Order",
        options: [
          { key: "newest", label: ar ? "الأحدث" : "Newest" },
          { key: "views", label: ar ? "الأكثر مشاهدة" : "Most watched" },
          { key: "rating", label: ar ? "الأعلى تقييمًا" : "Top rated" },
        ],
        selectedKey: sort,
        onChange: (k: string) => setSort(k as SortKey),
      },
    ],
    [ar, type, genreKey, sort]
  );

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <View style={styles.titleBar} />
          <Text style={styles.title}>{title}</Text>
        </View>
        <FilterBar
          ref={setFilterBarRef}
          steppers={steppers}
          onEscapeDown={() => {
            const node = firstRow != null ? firstCards.current[firstRow] : null;
            [40, 160, 360].forEach((ms) => setTimeout(() => (node as any)?.focus?.(), ms));
          }}
        />
      </View>

      <ScrollView ref={scrollRef} style={styles.rows} contentContainerStyle={styles.rowsContent} showsVerticalScrollIndicator={false} scrollsChildToFocus={false}>
        {LANGUAGES.map((code, row) => (
          <LanguageRow
            key={`${filterKey}|${code}`}
            row={row}
            language={code}
            kind={type}
            genre={genreValue}
            sort={sort}
            availableOnly={availableOnly}
            canLoad={row <= loadUpTo}
            isCurrent={currentRow === row}
            openCol={openCell && openCell.row === row ? openCell.col : null}
            onCardFocus={onCardFocus}
            leftHandle={homeHandle}
            upHandle={row === firstRow ? filterBarHandle : undefined}
            preferFirst={row === firstRow}
            onFilled={onRowFilled}
            registerFirstCard={registerFirstCard}
            lang={lang}
            onSelect={onSelect}
            onFocusRow={onRowFocus}
            onLayoutRow={onRowLayout}
          />
        ))}
        {filledRows.length === 0 && loadUpTo >= LANGUAGES.length - 1 && (
          <Text style={styles.empty}>{ar ? "لا توجد أعمال بهذه الفلاتر." : "Nothing matches these filters."}</Text>
        )}
      </ScrollView>
    </View>
  );
}

const LanguageRow = React.memo(function LanguageRow({
  row,
  language,
  kind,
  genre,
  sort,
  availableOnly,
  canLoad,
  isCurrent,
  openCol,
  onCardFocus,
  leftHandle,
  upHandle,
  preferFirst,
  onFilled,
  registerFirstCard,
  lang,
  onSelect,
  onFocusRow,
  onLayoutRow,
}: {
  row: number;
  language: string;
  kind: Kind;
  genre?: string;
  sort: SortKey;
  availableOnly: boolean;
  canLoad: boolean;
  isCurrent: boolean;
  openCol: number | null;
  onCardFocus: (row: number, col: number, focused: boolean) => void;
  leftHandle?: number;
  upHandle?: number;
  preferFirst: boolean;
  onFilled: (row: number) => void;
  registerFirstCard: (row: number, node: View | null) => void;
  lang: Lang;
  onSelect: (movie: Movie) => void;
  onFocusRow: (row: number) => void;
  onLayoutRow: (row: number, y: number) => void;
}) {
  const [items, setItems] = useState<Movie[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const pageRef = useRef(0);
  const hasMoreRef = useRef(true);
  const busyRef = useRef(false);
  const aliveRef = useRef(true);
  useEffect(() => () => {
    aliveRef.current = false;
  }, []);

  const loadNext = useCallback(async () => {
    if (busyRef.current || !hasMoreRef.current) return;
    busyRef.current = true;
    setLoading(true);
    try {
      const page = pageRef.current + 1;
      const res = await fetchMoviesPage(kind, page, PAGE_SIZE, SORT_TO_BACKEND[sort], language, genre, availableOnly);
      if (!aliveRef.current) return;
      pageRef.current = page;
      hasMoreRef.current = res.hasMore;
      setTotal(res.total);
      setItems((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        return [...prev, ...res.items.filter((m) => !seen.has(m.id))];
      });
      if (res.items.length > 0) onFilled(row);
    } catch (err) {
      console.error("[Catalog] row load failed:", language, err);
      hasMoreRef.current = false;
    } finally {
      busyRef.current = false;
      if (aliveRef.current) {
        setLoading(false);
        setLoaded(true);
      }
    }
  }, [kind, sort, language, genre, availableOnly, onFilled, row]);

  useEffect(() => {
    if (canLoad && pageRef.current === 0) loadNext();
  }, [canLoad, loadNext]);

  const hScrollRef = useRef<any>(null);
  useEffect(() => {
    if (!isCurrent) hScrollRef.current?.scrollTo({ x: 0, animated: false });
  }, [isCurrent]);
  const itemsLenRef = useRef(0);
  itemsLenRef.current = items.length;
  const onFocusIndex = useCallback(
    (i: number) => {
      onFocusRow(row);
      // The focused title stays at the row's start; the row slides under it.
      hScrollRef.current?.scrollTo({ x: Math.max(0, i * STEP), animated: true });
      if (i >= itemsLenRef.current - LOAD_MORE_WHEN_LEFT) loadNext();
    },
    [row, onFocusRow, loadNext]
  );
  const cardRef = useCallback((i: number, node: View | null) => {
    if (i === 0) registerFirstCard(row, node);
  }, [row, registerFirstCard]);

  if (loaded && items.length === 0) return null;
  return (
    <View style={styles.rowBlock} onLayout={(e) => onLayoutRow(row, e.nativeEvent.layout.y)}>
      <View style={styles.rowTitleRow}>
        <View style={styles.rowTitleBar} />
        <Text style={styles.rowTitle}>{languageName(language, lang)}</Text>
        {total != null && total > 0 && <Text style={styles.rowCount}>{total}</Text>}
      </View>
      {!loaded ? (
        <View style={styles.rowPlaceholder}>{canLoad && <ActivityIndicator color={colors.textMuted} />}</View>
      ) : (
        <View style={styles.railClip}>
          <ScrollView ref={hScrollRef} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.railContent} scrollsChildToFocus={false}>
            <OpenCardRow
              items={items}
              row={row}
              openCol={openCol}
              onCardFocus={onCardFocus}
              onFocusIndex={onFocusIndex}
              cardWidth={POSTER_W}
              originX={RAIL_PAD_LEFT}
              originY={RAIL_PAD_TOP}
              firstCardLeft={leftHandle}
              firstCardUp={upHandle}
              preferFirst={preferFirst}
              cardRef={cardRef}
              lang={lang}
              onSelect={onSelect}
            />
            {loading && (
              <View style={styles.moreSpinner}>
                <ActivityIndicator color={colors.textMuted} />
              </View>
            )}
          </ScrollView>
        </View>
      )}
    </View>
  );
});

const ROOT_PADDING_TOP = s(30);
const HEADER_H = s(64);
const POSTER_H = Math.round(POSTER_W * 1.5);

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingTop: ROOT_PADDING_TOP },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginLeft: PAGE_TITLE_LEFT,
    marginRight: s(32),
    height: HEADER_H,
    marginTop: s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height / 2 - HEADER_H / 2 - ROOT_PADDING_TOP,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: s(10) },
  titleBar: { width: s(4), height: s(18), borderRadius: 3, backgroundColor: "#fff" },
  title: { color: "#fff", fontSize: fs(19), fontFamily: font.semiBold, includeFontPadding: false },
  rows: { flex: 1 },
  rowsContent: { paddingBottom: s(60) },
  rowBlock: { marginBottom: s(2) },
  rowTitleRow: { flexDirection: "row", alignItems: "center", gap: s(10), marginLeft: spacing.contentStart, marginTop: s(8) },
  rowTitleBar: { width: s(4), height: s(16), borderRadius: 3, backgroundColor: "#fff" },
  rowTitle: { color: "#fff", fontSize: fs(16), fontFamily: font.semiBold },
  rowCount: {
    color: colors.textMuted,
    fontSize: fs(12),
    fontFamily: font.semiBold,
    backgroundColor: colors.surfaceActive,
    borderRadius: s(10),
    paddingHorizontal: s(8),
    overflow: "hidden",
  },
  rowPlaceholder: { height: POSTER_H + s(50), justifyContent: "center", marginLeft: spacing.contentStart },
  railClip: { marginLeft: spacing.sidebarWidth, overflow: "hidden" },
  railContent: { paddingLeft: RAIL_PAD_LEFT, paddingRight: s(32), paddingTop: RAIL_PAD_TOP, paddingBottom: s(10) },
  moreSpinner: { width: STEP, height: POSTER_H, alignItems: "center", justifyContent: "center" },
  empty: { color: colors.textMuted, fontSize: fs(14), fontFamily: font.regular, marginTop: s(40), marginLeft: spacing.contentStart },
});
