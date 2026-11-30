import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, Image, ScrollView, StyleSheet, ActivityIndicator, findNodeHandle } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { Swords, Drama, Popcorn, FingerprintPattern, Zap, Skull, Eye, Rocket, WandSparkles, Compass, Palette, Users, Baby, Heart, Landmark, Shield, Clapperboard, Music, Sun } from "lucide-react-native";
import type { Movie } from "../api";
import { fetchMoviesPage, posterUrl } from "../api";
import Focusable from "../components/Focusable";
import FocusRing from "../components/FocusRing";
import OpenCardRow, { useOpenCell } from "../components/OpenCardRow";
import { FilterBar } from "./BrowseScreen";
import { colors, font, spacing, SIDEBAR_LOGO } from "../theme";
import { s, fs } from "../scale";
import { Lang, languageName } from "../i18n";
import { OnlyAvailableContext } from "../availability";
import { useSidebarHomeHandle } from "../focusRefs";

// "Categories": pick a genre (picture cards), then browse it as one open-ended row per language
// (English first, then Arabic, ...), films or series, sorted by newest / most watched / top rated -
// chosen with the same up/down steppers as the Movies/Series pages. Rows load in small pages as you
// move along them, and rows far down the page only load once you get near them.

type Kind = "movie" | "series";
type SortKey = "newest" | "views" | "rating";
const SORT_TO_BACKEND: Record<SortKey, "releaseDate" | "popularity" | "rating"> = {
  newest: "releaseDate",
  views: "popularity",
  rating: "rating",
};

// The catalog keeps TMDB's English genre names, and TMDB names some TV genres differently - each
// category says what to ask for per kind; null = that kind has no such genre.
const GENRES: { key: string; ar: string; en: string; movie: string | null; tv: string | null; Icon: typeof Swords }[] = [
  { key: "action", ar: "أكشن", en: "Action", movie: "Action", tv: "Action & Adventure", Icon: Swords },
  { key: "drama", ar: "دراما", en: "Drama", movie: "Drama", tv: "Drama", Icon: Drama },
  { key: "comedy", ar: "كوميديا", en: "Comedy", movie: "Comedy", tv: "Comedy", Icon: Popcorn },
  { key: "crime", ar: "جريمة", en: "Crime", movie: "Crime", tv: "Crime", Icon: FingerprintPattern },
  { key: "thriller", ar: "تشويق", en: "Thriller", movie: "Thriller", tv: null, Icon: Zap },
  { key: "horror", ar: "رعب", en: "Horror", movie: "Horror", tv: null, Icon: Skull },
  { key: "mystery", ar: "غموض", en: "Mystery", movie: "Mystery", tv: "Mystery", Icon: Eye },
  { key: "scifi", ar: "خيال علمي", en: "Sci-Fi", movie: "Science Fiction", tv: "Sci-Fi & Fantasy", Icon: Rocket },
  { key: "fantasy", ar: "فانتازيا", en: "Fantasy", movie: "Fantasy", tv: "Sci-Fi & Fantasy", Icon: WandSparkles },
  { key: "adventure", ar: "مغامرة", en: "Adventure", movie: "Adventure", tv: "Action & Adventure", Icon: Compass },
  { key: "animation", ar: "رسوم متحركة", en: "Animation", movie: "Animation", tv: "Animation", Icon: Palette },
  { key: "family", ar: "عائلي", en: "Family", movie: "Family", tv: "Family", Icon: Users },
  { key: "kids", ar: "أطفال", en: "Kids", movie: null, tv: "Kids", Icon: Baby },
  { key: "romance", ar: "رومانسي", en: "Romance", movie: "Romance", tv: null, Icon: Heart },
  { key: "history", ar: "تاريخي", en: "History", movie: "History", tv: null, Icon: Landmark },
  { key: "war", ar: "حرب", en: "War", movie: "War", tv: "War & Politics", Icon: Shield },
  { key: "documentary", ar: "وثائقي", en: "Documentary", movie: "Documentary", tv: "Documentary", Icon: Clapperboard },
  { key: "music", ar: "موسيقى", en: "Music", movie: "Music", tv: null, Icon: Music },
  { key: "western", ar: "وسترن", en: "Western", movie: "Western", tv: "Western", Icon: Sun },
];

const LANGUAGES = ["en", "ar", "tr", "ko", "hi", "ja", "es", "fr", "zh", "ru", "it", "de", "fa"];

const PAGE_SIZE = 20;
const POSTER_W = s(150);
const STEP = POSTER_W + 2 * s(8);
const LOAD_AHEAD_ROWS = 2;
const LOAD_MORE_WHEN_LEFT = 6;
const GENRE_CARD_W = s(224);
const GENRE_CARD_H = Math.round((GENRE_CARD_W * 9) / 16);
const RAIL_PAD_LEFT = spacing.contentStart - spacing.sidebarWidth;
const RAIL_PAD_TOP = s(14);

// Each genre's card picture: the backdrop of its most watched title, looked up once per kind and
// kept for the session.
const genreArtCache = new Map<string, string | null>();
function useGenreArt(kind: Kind, availableOnly: boolean): Record<string, string | null> {
  const [art, setArt] = useState<Record<string, string | null>>({});
  useEffect(() => {
    let cancelled = false;
    const initial: Record<string, string | null> = {};
    GENRES.forEach((g) => {
      const key = `${kind}|${g.key}`;
      if (genreArtCache.has(key)) initial[g.key] = genreArtCache.get(key) ?? null;
    });
    setArt(initial);
    (async () => {
      for (const g of GENRES) {
        const key = `${kind}|${g.key}`;
        if (cancelled) return;
        if (genreArtCache.has(key)) continue;
        const genre = kind === "movie" ? g.movie : g.tv;
        if (!genre) {
          genreArtCache.set(key, null);
          continue;
        }
        try {
          // A few of its most watched titles, taking the first picture no other category already
          // shows (one blockbuster often tops several genres at once).
          const res = await fetchMoviesPage(kind, 1, 8, "popularity", undefined, genre, availableOnly);
          const used = new Set(Array.from(genreArtCache.entries()).filter(([k]) => k.startsWith(`${kind}|`)).map(([, v]) => v));
          const pick = res.items.find((m) => m.backdrop && !used.has(posterUrl(m.backdrop, "w780"))) ?? res.items.find((m) => m.backdrop) ?? res.items[0];
          const uri = pick ? posterUrl(pick.backdrop || pick.poster, "w780") || null : null;
          genreArtCache.set(key, uri);
          if (!cancelled) setArt((prev) => ({ ...prev, [g.key]: uri }));
        } catch {
          // A failed lookup just leaves the plain card - tried again next visit.
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [kind, availableOnly]);
  return art;
}

export default function GenresScreen({ lang, onSelect }: { lang: Lang; onSelect: (movie: Movie) => void }) {
  const [genreKey, setGenreKey] = useState(GENRES[0].key);
  const [kind, setKind] = useState<Kind>("movie");
  const [sort, setSort] = useState<SortKey>("newest");
  const availableOnly = useContext(OnlyAvailableContext);
  const genre = GENRES.find((g) => g.key === genreKey) ?? GENRES[0];
  const genreValue = kind === "movie" ? genre.movie : genre.tv;
  const art = useGenreArt(kind, availableOnly);
  const ar = lang === "ar";

  const [loadUpTo, setLoadUpTo] = useState(LOAD_AHEAD_ROWS);
  const filterKey = `${genreKey}|${kind}|${sort}|${availableOnly ? 1 : 0}`;
  const scrollRef = useRef<any>(null);
  const rowOffsets = useRef<number[]>([]);
  const lastRowRef = useRef<number | null>(null);
  useEffect(() => {
    setLoadUpTo(LOAD_AHEAD_ROWS);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    lastRowRef.current = null;
  }, [filterKey]);
  const onRowFocus = useCallback((row: number) => {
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
  // LEFT from the first card of any row goes straight to the sidebar (never into another row).
  const homeHandle = useSidebarHomeHandle() ?? undefined;

  // The steppers (same control as the Movies/Series pages) and the genre cards under them.
  const filterBarRef = useRef<View | null>(null);
  const [filterBarHandle, setFilterBarHandle] = useState<number | undefined>(undefined);
  const setFilterBarRef = useCallback((node: View | null) => {
    filterBarRef.current = node;
    if (node) setFilterBarHandle(findNodeHandle(node) ?? undefined);
  }, []);
  const firstGenreRef = useRef<View | null>(null);
  const genreScrollRef = useRef<any>(null);
  const steppers = useMemo(
    () => [
      {
        key: "kind",
        label: ar ? "النوع" : "Type",
        options: [
          { key: "movie", label: ar ? "أفلام" : "Movies" },
          { key: "series", label: ar ? "مسلسلات" : "Series" },
        ],
        selectedKey: kind,
        onChange: (k: string) => setKind(k as Kind),
      },
      {
        key: "sort",
        label: ar ? "الترتيب" : "Sort",
        options: [
          { key: "newest", label: ar ? "الأحدث" : "Newest" },
          { key: "views", label: ar ? "الأكثر مشاهدة" : "Most watched" },
          { key: "rating", label: ar ? "الأعلى تقييمًا" : "Top rated" },
        ],
        selectedKey: sort,
        onChange: (k: string) => setSort(k as SortKey),
      },
    ],
    [ar, kind, sort]
  );

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <View style={styles.titleBar} />
          <Text style={styles.title}>{ar ? "الأقسام" : "Categories"}</Text>
        </View>
        <FilterBar
          ref={setFilterBarRef}
          steppers={steppers}
          onEscapeDown={() => {
            const tries = [40, 160, 360];
            tries.forEach((ms) => setTimeout(() => (firstGenreRef.current as any)?.focus?.(), ms));
          }}
        />
      </View>

      <View style={styles.genreClip}>
        <ScrollView ref={genreScrollRef} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.genreStrip} scrollsChildToFocus={false}>
          {GENRES.map((g, i) => {
            const selected = g.key === genreKey;
            const uri = art[g.key];
            return (
              <Focusable
                key={g.key}
                ref={i === 0 ? (n: View | null) => { firstGenreRef.current = n; } : undefined}
                onPress={() => setGenreKey(g.key)}
                onFocusChange={(f) => f && genreScrollRef.current?.scrollTo({ x: Math.max(0, i * (GENRE_CARD_W + s(14)) - s(4)), animated: true })}
                hasTVPreferredFocus={i === 0}
                nextFocusUp={filterBarHandle}
                nextFocusLeft={i === 0 ? homeHandle : undefined}
                trapRight={i === GENRES.length - 1}
                scaleTo={1}
                focusRadius={s(12)}
              >
                {(focused: boolean) => (
                  <View style={styles.genreCard}>
                    <FocusRing visible={focused} radius={s(12)} />
                    <View style={[styles.genreClipBox, selected && styles.genreSelected]}>
                      {!!uri && <Image source={{ uri }} style={styles.genreImage} fadeDuration={0} />}
                      <LinearGradient
                        colors={["rgba(0,0,0,0.05)", "rgba(0,0,0,0.35)", "rgba(0,0,0,0.9)"]}
                        locations={[0, 0.45, 1]}
                        style={StyleSheet.absoluteFill}
                        pointerEvents="none"
                      />
                      <View style={styles.genreLabelRow}>
                        <View style={[styles.genreIcon, selected && styles.genreIconSelected]}>
                          <g.Icon size={s(15)} color={selected ? "#000" : "#fff"} strokeWidth={2.2} />
                        </View>
                        <Text numberOfLines={1} style={styles.genreName}>{ar ? g.ar : g.en}</Text>
                      </View>
                    </View>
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
              openCol={openCell && openCell.row === row ? openCell.col : null}
              onCardFocus={onCardFocus}
              homeHandle={homeHandle}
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

const LanguageRow = React.memo(function LanguageRow({
  row,
  language,
  kind,
  genre,
  sort,
  availableOnly,
  canLoad,
  openCol,
  onCardFocus,
  homeHandle,
  lang,
  onSelect,
  onFocusRow,
  onLayoutRow,
}: {
  homeHandle?: number;
  row: number;
  language: string;
  kind: Kind;
  genre: string;
  sort: SortKey;
  availableOnly: boolean;
  canLoad: boolean;
  openCol: number | null;
  onCardFocus: (row: number, col: number, focused: boolean) => void;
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
  const onFocusIndex = useCallback(
    (i: number) => {
      onFocusRow(row);
      hScrollRef.current?.scrollTo({ x: Math.max(0, i * STEP), animated: true });
      if (i >= itemsLenRef.current - LOAD_MORE_WHEN_LEFT) loadNext();
    },
    [row, onFocusRow, loadNext]
  );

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
              firstCardLeft={homeHandle}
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
    minHeight: TITLE_ROW_H,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: s(10) },
  titleBar: { width: s(4), height: s(18), borderRadius: 3, backgroundColor: "#fff" },
  title: { color: "#fff", fontSize: fs(19), fontFamily: font.semiBold, includeFontPadding: false },
  genreClip: { marginLeft: spacing.sidebarWidth, overflow: "hidden", marginTop: s(8) },
  genreStrip: { paddingLeft: RAIL_PAD_LEFT, paddingRight: s(32), paddingVertical: s(12), gap: s(14) },
  genreCard: { width: GENRE_CARD_W, height: GENRE_CARD_H, borderRadius: s(12) },
  genreClipBox: {
    flex: 1,
    borderRadius: s(12),
    overflow: "hidden",
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: "transparent",
    justifyContent: "flex-end",
  },
  genreSelected: { borderColor: "#fff", borderWidth: 2.5 },
  genreImage: { ...StyleSheet.absoluteFill, width: "100%", height: "100%" },
  genreLabelRow: { flexDirection: "row", alignItems: "center", gap: s(10), paddingHorizontal: s(12), paddingBottom: s(11) },
  genreIcon: {
    width: s(30),
    height: s(30),
    borderRadius: s(15),
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.45)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
  },
  genreIconSelected: { backgroundColor: "#fff", borderColor: "#fff" },
  genreName: { flexShrink: 1, color: "#fff", fontSize: fs(16.5), fontFamily: font.bold },
  notice: { marginTop: s(60), marginLeft: spacing.contentStart },
  noticeText: { color: colors.textMuted, fontSize: fs(14), fontFamily: font.regular },
  rows: { flex: 1 },
  rowsContent: { paddingBottom: s(60) },
  rowBlock: { marginBottom: s(4) },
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
  rowPlaceholder: { height: POSTER_H + s(60), justifyContent: "center", marginLeft: spacing.contentStart },
  railClip: { marginLeft: spacing.sidebarWidth, overflow: "hidden" },
  railContent: { paddingLeft: RAIL_PAD_LEFT, paddingRight: s(32), paddingTop: RAIL_PAD_TOP, paddingBottom: s(10) },
  moreSpinner: { width: STEP, height: POSTER_H, alignItems: "center", justifyContent: "center" },
});
