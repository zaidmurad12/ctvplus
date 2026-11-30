import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, findNodeHandle } from "react-native";
import { Swords, Drama, Popcorn, FingerprintPattern, Zap, Skull, Eye, Rocket, WandSparkles, Compass, Palette, Users, Baby, Heart, Landmark, Shield, Clapperboard, Music, Sun, Film, Tv, Clock, Flame, Star } from "lucide-react-native";
import type { Movie } from "../api";
import { fetchMoviesPage } from "../api";
import Focusable from "../components/Focusable";
import OpenCardRow, { useOpenCell } from "../components/OpenCardRow";
import { colors, font, spacing, SIDEBAR_LOGO } from "../theme";
import { s, fs } from "../scale";
import { Lang, languageName } from "../i18n";
import { OnlyAvailableContext } from "../availability";
import { useSidebarHomeHandle } from "../focusRefs";

// "Categories": a second, narrow menu beside the app's sidebar - type (movies/series), order
// (newest / most watched / top rated) and the genres - and, beside it, the chosen genre as one
// open-ended row per language (English first, then Arabic, ...). Up/down walk the menu, OK picks,
// RIGHT goes into the rows, LEFT from a row's first card comes back to the menu. Rows load in small
// pages as you move along them, and rows far down only load once you get near them.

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
const POSTER_W = s(146);
const STEP = POSTER_W + 2 * s(8);
const LOAD_AHEAD_ROWS = 2;
const LOAD_MORE_WHEN_LEFT = 6;
const MENU_W = s(230);
const RAIL_PAD_LEFT = s(20);
const RAIL_PAD_TOP = s(14);

export default function GenresScreen({ lang, onSelect }: { lang: Lang; onSelect: (movie: Movie) => void }) {
  const [genreKey, setGenreKey] = useState(GENRES[0].key);
  const [kind, setKind] = useState<Kind>("movie");
  const [sort, setSort] = useState<SortKey>("newest");
  const availableOnly = useContext(OnlyAvailableContext);
  const genre = GENRES.find((g) => g.key === genreKey) ?? GENRES[0];
  const genreValue = kind === "movie" ? genre.movie : genre.tv;
  const ar = lang === "ar";
  const homeHandle = useSidebarHomeHandle() ?? undefined;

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

  // LEFT from a row's first card returns to the menu's selected genre.
  const [selectedHandle, setSelectedHandle] = useState<number | undefined>(undefined);
  const selectedRef = useCallback((node: View | null) => {
    if (node) setSelectedHandle(findNodeHandle(node) ?? undefined);
  }, []);

  const sortLabel =
    sort === "newest" ? (ar ? "الأحدث" : "Newest") : sort === "views" ? (ar ? "الأكثر مشاهدة" : "Most watched") : ar ? "الأعلى تقييمًا" : "Top rated";
  const kindLabel = kind === "movie" ? (ar ? "أفلام" : "Movies") : ar ? "مسلسلات" : "Series";

  return (
    <View style={styles.root}>
      <View style={styles.menu}>
        <View style={styles.titleRow}>
          <View style={styles.titleBar} />
          <Text style={styles.title}>{ar ? "الأقسام" : "Categories"}</Text>
        </View>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.menuContent}>
          <Text style={styles.menuHeading}>{ar ? "النوع" : "Type"}</Text>
          <View style={styles.segment}>
            {([
              { key: "movie", label: ar ? "أفلام" : "Movies", Icon: Film },
              { key: "series", label: ar ? "مسلسلات" : "Series", Icon: Tv },
            ] as const).map((o, i) => (
              <Focusable
                key={o.key}
                onPress={() => setKind(o.key)}
                scaleTo={1}
                focusRadius={s(10)}
                hasTVPreferredFocus={i === 0}
                nextFocusLeft={i === 0 ? homeHandle : undefined}
                style={styles.segmentItemTouch}
              >
                {(focused: boolean) => (
                  <View style={[styles.segmentItem, kind === o.key && !focused && styles.segmentItemOn, focused && styles.itemFocused]}>
                    <o.Icon size={s(15)} color={focused ? "#000" : kind === o.key ? "#fff" : colors.textMuted} strokeWidth={2.2} />
                    <Text style={[styles.segmentText, kind === o.key && styles.textOn, focused && styles.textFocused]}>{o.label}</Text>
                  </View>
                )}
              </Focusable>
            ))}
          </View>

          <Text style={styles.menuHeading}>{ar ? "الترتيب" : "Order"}</Text>
          {([
            { key: "newest", label: ar ? "الأحدث" : "Newest", Icon: Clock },
            { key: "views", label: ar ? "الأكثر مشاهدة" : "Most watched", Icon: Flame },
            { key: "rating", label: ar ? "الأعلى تقييمًا" : "Top rated", Icon: Star },
          ] as const).map((o) => (
            <MenuItem key={o.key} label={o.label} Icon={o.Icon} selected={sort === o.key} onPress={() => setSort(o.key)} leftHandle={homeHandle} />
          ))}

          <Text style={styles.menuHeading}>{ar ? "التصنيفات" : "Genres"}</Text>
          {GENRES.map((g) => (
            <MenuItem
              key={g.key}
              label={ar ? g.ar : g.en}
              Icon={g.Icon}
              selected={g.key === genreKey}
              dim={(kind === "movie" ? g.movie : g.tv) == null}
              onPress={() => setGenreKey(g.key)}
              leftHandle={homeHandle}
              setRef={g.key === genreKey ? selectedRef : undefined}
            />
          ))}
        </ScrollView>
      </View>

      <View style={styles.content}>
        <View style={styles.contentHeader}>
          <genre.Icon size={s(20)} color="#fff" strokeWidth={2.2} />
          <Text style={styles.contentTitle}>{ar ? genre.ar : genre.en}</Text>
          <Text style={styles.contentSub}>{`${kindLabel}  •  ${sortLabel}`}</Text>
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
                menuHandle={selectedHandle}
                lang={lang}
                onSelect={onSelect}
                onFocusRow={onRowFocus}
                onLayoutRow={onRowLayout}
              />
            ))}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

function MenuItem({
  label,
  Icon,
  selected,
  dim,
  onPress,
  leftHandle,
  setRef,
}: {
  label: string;
  Icon: typeof Swords;
  selected: boolean;
  dim?: boolean;
  onPress: () => void;
  leftHandle?: number;
  setRef?: (node: View | null) => void;
}) {
  return (
    <Focusable ref={setRef} onPress={onPress} scaleTo={1} focusRadius={s(10)} nextFocusLeft={leftHandle}>
      {(focused: boolean) => (
        <View style={[styles.item, selected && !focused && styles.itemOn, focused && styles.itemFocused, dim && !focused && styles.itemDim]}>
          {selected && !focused && <View style={styles.itemMark} />}
          <Icon size={s(16)} color={focused ? "#000" : selected ? "#fff" : colors.textMuted} strokeWidth={2.1} />
          <Text numberOfLines={1} style={[styles.itemText, selected && styles.textOn, focused && styles.textFocused]}>{label}</Text>
        </View>
      )}
    </Focusable>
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
  menuHandle,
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
  openCol: number | null;
  onCardFocus: (row: number, col: number, focused: boolean) => void;
  menuHandle?: number;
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
        <Text style={styles.rowTitle}>{languageName(language, lang)}</Text>
        {total != null && total > 0 && <Text style={styles.rowCount}>{total}</Text>}
      </View>
      {!loaded ? (
        <View style={styles.rowPlaceholder}>{canLoad && <ActivityIndicator color={colors.textMuted} />}</View>
      ) : (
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
            firstCardLeft={menuHandle}
            lang={lang}
            onSelect={onSelect}
          />
          {loading && (
            <View style={styles.moreSpinner}>
              <ActivityIndicator color={colors.textMuted} />
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
});

const ROOT_PADDING_TOP = s(30);
const TITLE_ROW_H = fs(19) * 1.8;
const POSTER_H = Math.round(POSTER_W * 1.5);

const styles = StyleSheet.create({
  root: { flex: 1, flexDirection: "row", backgroundColor: colors.bg, paddingTop: ROOT_PADDING_TOP, paddingLeft: spacing.sidebarWidth + s(12) },
  // The second menu, right beside the app sidebar.
  menu: {
    width: MENU_W,
    marginBottom: s(20),
    paddingHorizontal: s(12),
    borderRadius: s(20),
    backgroundColor: "#0c0c0e",
    borderWidth: 1,
    borderColor: "#1a1a1e",
  },
  titleRow: {
    height: TITLE_ROW_H,
    marginTop: s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height / 2 - TITLE_ROW_H / 2 - ROOT_PADDING_TOP,
    flexDirection: "row",
    alignItems: "center",
    gap: s(10),
    paddingHorizontal: s(6),
  },
  titleBar: { width: s(4), height: s(18), borderRadius: 3, backgroundColor: "#fff" },
  title: { color: "#fff", fontSize: fs(19), fontFamily: font.semiBold, includeFontPadding: false },
  menuContent: { paddingBottom: s(20), gap: s(3) },
  menuHeading: { color: colors.textFaint, fontSize: fs(12), fontFamily: font.semiBold, marginTop: s(14), marginBottom: s(4), paddingHorizontal: s(8) },
  segment: { flexDirection: "row", gap: s(6) },
  segmentItemTouch: { flex: 1 },
  segmentItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: s(6),
    height: s(40),
    borderRadius: s(10),
    backgroundColor: "#16161a",
  },
  segmentItemOn: { backgroundColor: "#2a2a30" },
  segmentText: { color: colors.textMuted, fontSize: fs(13.5), fontFamily: font.semiBold, includeFontPadding: false },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: s(12),
    height: s(40),
    paddingHorizontal: s(12),
    borderRadius: s(10),
  },
  itemOn: { backgroundColor: "#1f1f24" },
  itemFocused: { backgroundColor: "#fff" },
  itemDim: { opacity: 0.45 },
  itemMark: { position: "absolute", left: 0, top: s(10), bottom: s(10), width: s(3), borderRadius: 2, backgroundColor: "#fff" },
  itemText: { flex: 1, color: colors.textSecondary, fontSize: fs(14), fontFamily: font.semiBold, includeFontPadding: false },
  textOn: { color: "#fff" },
  textFocused: { color: "#000" },
  // Beside the menu: the chosen genre's rows.
  content: { flex: 1 },
  contentHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: s(10),
    height: TITLE_ROW_H,
    marginTop: s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height / 2 - TITLE_ROW_H / 2 - ROOT_PADDING_TOP,
    paddingLeft: RAIL_PAD_LEFT + s(8),
  },
  contentTitle: { color: "#fff", fontSize: fs(19), fontFamily: font.semiBold, includeFontPadding: false },
  contentSub: { color: colors.textMuted, fontSize: fs(13), fontFamily: font.regular, marginLeft: s(6) },
  notice: { marginTop: s(40), paddingLeft: RAIL_PAD_LEFT + s(8) },
  noticeText: { color: colors.textMuted, fontSize: fs(14), fontFamily: font.regular },
  rows: { flex: 1 },
  rowsContent: { paddingBottom: s(60) },
  rowBlock: { marginBottom: s(2) },
  rowTitleRow: { flexDirection: "row", alignItems: "center", gap: s(10), paddingLeft: RAIL_PAD_LEFT + s(8), marginTop: s(8) },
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
  rowPlaceholder: { height: POSTER_H + s(60), justifyContent: "center", paddingLeft: RAIL_PAD_LEFT + s(8) },
  railContent: { paddingLeft: RAIL_PAD_LEFT, paddingRight: s(32), paddingTop: RAIL_PAD_TOP, paddingBottom: s(10) },
  moreSpinner: { width: STEP, height: POSTER_H, alignItems: "center", justifyContent: "center" },
});
