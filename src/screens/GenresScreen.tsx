import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, ScrollView, StyleSheet, ActivityIndicator } from "react-native";
import type { Movie } from "../api";
import { fetchMoviesPage } from "../api";
import MovieCard from "../components/MovieCard";
import Focusable from "../components/Focusable";
import { colors, font, spacing, SIDEBAR_LOGO } from "../theme";
import { s, fs } from "../scale";
import { Lang, languageName } from "../i18n";
import { OnlyAvailableContext } from "../availability";

// "Categories": pick a genre, then browse it as one open-ended row per language (English first, then
// Arabic, ...), films or series, sorted by newest / most watched / top rated. Every row loads in
// small pages as you move along it, and rows far down the page only load once you get near them.

type Kind = "movie" | "series";
type SortKey = "newest" | "views" | "rating";
const SORT_TO_BACKEND: Record<SortKey, "releaseDate" | "popularity" | "rating"> = {
  newest: "releaseDate",
  views: "popularity",
  rating: "rating",
};

// The catalog keeps TMDB's English genre names, and TMDB names some TV genres differently
// ("Action & Adventure", "Sci-Fi & Fantasy") - each category says what to ask for per kind; null =
// that kind has no such genre.
const GENRES: { key: string; ar: string; en: string; movie: string | null; tv: string | null }[] = [
  { key: "action", ar: "أكشن", en: "Action", movie: "Action", tv: "Action & Adventure" },
  { key: "drama", ar: "دراما", en: "Drama", movie: "Drama", tv: "Drama" },
  { key: "comedy", ar: "كوميديا", en: "Comedy", movie: "Comedy", tv: "Comedy" },
  { key: "crime", ar: "جريمة", en: "Crime", movie: "Crime", tv: "Crime" },
  { key: "thriller", ar: "تشويق", en: "Thriller", movie: "Thriller", tv: null },
  { key: "horror", ar: "رعب", en: "Horror", movie: "Horror", tv: null },
  { key: "mystery", ar: "غموض", en: "Mystery", movie: "Mystery", tv: "Mystery" },
  { key: "scifi", ar: "خيال علمي", en: "Sci-Fi", movie: "Science Fiction", tv: "Sci-Fi & Fantasy" },
  { key: "fantasy", ar: "فانتازيا", en: "Fantasy", movie: "Fantasy", tv: "Sci-Fi & Fantasy" },
  { key: "adventure", ar: "مغامرة", en: "Adventure", movie: "Adventure", tv: "Action & Adventure" },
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

// One row per language, in this order.
const LANGUAGES = ["en", "ar", "tr", "ko", "hi", "ja", "es", "fr", "zh", "ru", "it", "de", "fa"];

const PAGE_SIZE = 20;
const POSTER_W = s(132);
const CARD_MARGIN = s(8);
const STEP = POSTER_W + 2 * CARD_MARGIN;
// Rows load once focus is within this many rows of them.
const LOAD_AHEAD_ROWS = 2;
const LOAD_MORE_WHEN_LEFT = 6;

export default function GenresScreen({ lang, onSelect }: { lang: Lang; onSelect: (movie: Movie) => void }) {
  const [genreKey, setGenreKey] = useState(GENRES[0].key);
  const [kind, setKind] = useState<Kind>("movie");
  const [sort, setSort] = useState<SortKey>("newest");
  const availableOnly = useContext(OnlyAvailableContext);
  const genre = GENRES.find((g) => g.key === genreKey) ?? GENRES[0];
  const genreValue = kind === "movie" ? genre.movie : genre.tv;
  const ar = lang === "ar";

  // Which rows may load: the first few, then two past wherever focus has been.
  const [loadUpTo, setLoadUpTo] = useState(LOAD_AHEAD_ROWS);
  const filterKey = `${genreKey}|${kind}|${sort}|${availableOnly ? 1 : 0}`;
  useEffect(() => {
    setLoadUpTo(LOAD_AHEAD_ROWS);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    lastRowRef.current = null;
  }, [filterKey]);

  const scrollRef = useRef<any>(null);
  const rowOffsets = useRef<number[]>([]);
  const lastRowRef = useRef<number | null>(null);
  const onRowFocus = useCallback((row: number) => {
    setLoadUpTo((n) => Math.max(n, row + LOAD_AHEAD_ROWS));
    if (lastRowRef.current === row) return;
    lastRowRef.current = row;
    const y = rowOffsets.current[row];
    if (y != null) scrollRef.current?.scrollTo({ y: Math.max(0, y - s(10)), animated: true });
  }, []);
  const onRowLayout = useCallback((row: number, y: number) => {
    rowOffsets.current[row] = y;
  }, []);

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <View style={styles.titleBar} />
          <Text style={styles.title}>{ar ? "الأقسام" : "Categories"}</Text>
        </View>
        <View style={styles.controls}>
          <PillGroup
            options={[
              { key: "movie", label: ar ? "أفلام" : "Movies" },
              { key: "series", label: ar ? "مسلسلات" : "Series" },
            ]}
            value={kind}
            onChange={(k) => setKind(k as Kind)}
          />
          <View style={styles.controlsDivider} />
          <PillGroup
            options={[
              { key: "newest", label: ar ? "الأحدث" : "Newest" },
              { key: "views", label: ar ? "الأكثر مشاهدة" : "Most watched" },
              { key: "rating", label: ar ? "الأعلى تقييمًا" : "Top rated" },
            ]}
            value={sort}
            onChange={(k) => setSort(k as SortKey)}
          />
        </View>
      </View>

      <View style={styles.genreClip}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.genreStrip}>
          {GENRES.map((g, i) => {
            const selected = g.key === genreKey;
            return (
              <Focusable key={g.key} onPress={() => setGenreKey(g.key)} scaleTo={1.05} focusRadius={s(20)} hasTVPreferredFocus={i === 0}>
                {(focused: boolean) => (
                  <View style={[styles.genreChip, selected && !focused && styles.genreChipSelected, focused && styles.genreChipFocused]}>
                    <Text style={[styles.genreChipText, selected && styles.genreChipTextSelected, focused && styles.genreChipTextFocused]}>
                      {ar ? g.ar : g.en}
                    </Text>
                  </View>
                )}
              </Focusable>
            );
          })}
        </ScrollView>
      </View>

      {genreValue == null ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>
            {ar
              ? `لا يوجد تصنيف «${genre.ar}» ${kind === "movie" ? "للأفلام" : "للمسلسلات"} - جرّب ${kind === "movie" ? "المسلسلات" : "الأفلام"}.`
              : `There is no "${genre.en}" category for ${kind === "movie" ? "movies" : "series"} - try ${kind === "movie" ? "series" : "movies"}.`}
          </Text>
        </View>
      ) : (
        <ScrollView ref={scrollRef} style={styles.rows} contentContainerStyle={styles.rowsContent} showsVerticalScrollIndicator={false} scrollsChildToFocus={false}>
          {LANGUAGES.map((code, row) => (
            <LanguageRow
              key={`${filterKey}|${code}`}
              row={row}
              language={code}
              kind={kind}
              genre={genreValue}
              sort={sort}
              availableOnly={availableOnly}
              canLoad={row <= loadUpTo}
              lang={lang}
              onSelect={onSelect}
              onFocusRow={onRowFocus}
              onLayoutRow={onRowLayout}
            />
          ))}
        </ScrollView>
      )}
    </View>
  );
}

function PillGroup({ options, value, onChange }: { options: { key: string; label: string }[]; value: string; onChange: (key: string) => void }) {
  return (
    <View style={styles.pillGroup}>
      {options.map((o) => (
        <Focusable key={o.key} onPress={() => onChange(o.key)} scaleTo={1.04} focusRadius={s(20)}>
          {(focused: boolean) => (
            <View style={[styles.pill, value === o.key && !focused && styles.pillActive, focused && styles.pillFocused]}>
              <Text style={[styles.pillText, value === o.key && styles.pillTextActive, focused && styles.pillTextFocused]}>{o.label}</Text>
            </View>
          )}
        </Focusable>
      ))}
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
  lang,
  onSelect,
  onFocusRow,
  onLayoutRow,
}: {
  row: number;
  language: string;
  kind: Kind;
  genre: string;
  sort: SortKey;
  availableOnly: boolean;
  canLoad: boolean;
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
    } catch (err) {
      console.error("[Genres] row load failed:", language, err);
      hasMoreRef.current = false;
    } finally {
      busyRef.current = false;
      if (aliveRef.current) {
        setLoading(false);
        setLoaded(true);
      }
    }
  }, [kind, sort, language, genre, availableOnly]);

  useEffect(() => {
    if (canLoad && pageRef.current === 0) loadNext();
  }, [canLoad, loadNext]);

  const hScrollRef = useRef<any>(null);
  const itemsLenRef = useRef(0);
  itemsLenRef.current = items.length;
  const handlers = useMemo(
    () =>
      items.map((_, i) => (focused: boolean) => {
        if (!focused) return;
        onFocusRow(row);
        hScrollRef.current?.scrollTo({ x: Math.max(0, i * STEP), animated: true });
        if (i >= itemsLenRef.current - LOAD_MORE_WHEN_LEFT) loadNext();
      }),
    [items, row, onFocusRow, loadNext]
  );

  // A language with nothing in this category disappears once its first page comes back empty.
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
            {items.map((movie, i) => (
              <MovieCard key={movie.id} movie={movie} lang={lang} width={POSTER_W} onSelect={onSelect} onFocusChange={handlers[i]} />
            ))}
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
const TITLE_ROW_H = fs(19) * 1.8;
const POSTER_H = Math.round(POSTER_W * 1.5);

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingTop: ROOT_PADDING_TOP },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginLeft: spacing.contentStart,
    marginRight: s(32),
    marginTop: s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height / 2 - TITLE_ROW_H / 2 - ROOT_PADDING_TOP,
    height: TITLE_ROW_H,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: s(10) },
  titleBar: { width: s(4), height: s(18), borderRadius: 3, backgroundColor: "#fff" },
  title: { color: "#fff", fontSize: fs(19), fontFamily: font.semiBold, includeFontPadding: false },
  controls: { flexDirection: "row", alignItems: "center", gap: s(14) },
  controlsDivider: { width: 1, height: s(22), backgroundColor: "#2b2b31" },
  pillGroup: { flexDirection: "row", gap: s(8) },
  pill: {
    height: s(40),
    paddingHorizontal: s(18),
    borderRadius: s(20),
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#141417",
    borderWidth: 1,
    borderColor: "#2b2b31",
  },
  pillActive: { backgroundColor: "#2a2a30", borderColor: "#45454d" },
  pillFocused: { backgroundColor: "#fff", borderColor: "#fff" },
  pillText: { color: colors.textMuted, fontSize: fs(13.5), fontFamily: font.semiBold, includeFontPadding: false },
  pillTextActive: { color: "#fff" },
  pillTextFocused: { color: "#000" },
  genreClip: { marginLeft: spacing.sidebarWidth, overflow: "hidden", marginTop: s(10) },
  genreStrip: { paddingLeft: spacing.contentStart - spacing.sidebarWidth, paddingRight: s(32), paddingVertical: s(8), gap: s(10) },
  genreChip: {
    height: s(40),
    paddingHorizontal: s(20),
    borderRadius: s(20),
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#141417",
    borderWidth: 1,
    borderColor: "#2b2b31",
  },
  genreChipSelected: { backgroundColor: "#2a2a30", borderColor: "#fff" },
  genreChipFocused: { backgroundColor: "#fff", borderColor: "#fff" },
  genreChipText: { color: colors.textMuted, fontSize: fs(14), fontFamily: font.semiBold, includeFontPadding: false },
  genreChipTextSelected: { color: "#fff" },
  genreChipTextFocused: { color: "#000" },
  notice: { marginTop: s(60), marginLeft: spacing.contentStart },
  noticeText: { color: colors.textMuted, fontSize: fs(14), fontFamily: font.regular },
  rows: { flex: 1, marginTop: s(6) },
  rowsContent: { paddingBottom: s(60) },
  rowBlock: { marginBottom: s(6) },
  rowTitleRow: { flexDirection: "row", alignItems: "center", gap: s(10), marginLeft: spacing.contentStart, marginTop: s(10) },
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
  rowPlaceholder: { height: POSTER_H + s(60), justifyContent: "center", marginLeft: spacing.contentStart },
  railClip: { marginLeft: spacing.sidebarWidth, overflow: "hidden" },
  railContent: { paddingLeft: spacing.contentStart - spacing.sidebarWidth, paddingRight: s(32), paddingTop: s(14), paddingBottom: s(10) },
  moreSpinner: { width: STEP, height: POSTER_H, alignItems: "center", justifyContent: "center" },
});
