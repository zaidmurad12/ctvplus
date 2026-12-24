import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, NativeScrollEvent, NativeSyntheticEvent, findNodeHandle, NativeModules } from "react-native";
import { fetchMoviesPage, type Movie } from "../api";
import OpenCardRow, { useOpenCell } from "../components/OpenCardRow";
import { FilterBar } from "../components/FilterBar";
import PageTitle from "../components/PageTitle";
import { colors, font, SIDEBAR_LOGO, PAGE_TITLE_LEFT } from "../theme";
import { GRID_START, NUM_COLUMNS, CARD_WIDTH_FILL } from "../gridLayout";
import { registerSectionsEntry, useSidebarSectionsHandle } from "../focusRefs";
import { s, fs } from "../scale";
import { Lang, languageName } from "../i18n";
import { pushBackHandler } from "../backStack";
import { OnlyAvailableContext, useAvailableOnly } from "../availability";
import { FILTER_LANGUAGES, SORT_TO_BACKEND, genreQuery, type Genre, type SectionKind, type SortKey } from "../genres";

// v278: one genre's titles (films or series), newest first by default (v280: an order picker too). v280: the page's name and the genre stay
// pinned on the logo's line, with the language picker (the up/down stepper the old Movies/Series
// pages had) in the top corner on that same line; only the grid under them scrolls. Pages of
// PAGE_SIZE are fetched as the viewer nears the end.

const PAGE_SIZE = 48;
const ROW_GAP = s(26);
const IMAGE_REVEAL_RADIUS = 3;
const SCROLL_END_THRESHOLD = 1200;
const FIRST_PAGE_RETRY_MS = 6000;

interface Props {
  genre: Genre;
  kind: SectionKind;
  lang: Lang;
  onSelectMovie: (movie: Movie) => void;
  onBack: () => void;
}

function GenreScreen({ genre, kind, lang, onSelectMovie, onBack }: Props) {
  const ar = lang === "ar";
  const availableOnly = useContext(OnlyAvailableContext);
  const [language, setLanguage] = useState("all");
  const [sort, setSort] = useState<SortKey>("newest");
  const [items, setItems] = useState<Movie[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadMoreRef = useRef<() => void>(() => {});
  const [focusedRow, setFocusedRow] = useState(0);
  const sidebarHandle = useSidebarSectionsHandle();
  const page = useRef({ next: 1, hasMore: true, busy: false, token: 0 });
  const gridScrollRef = useRef<any>(null);
  const rowOffsets = useRef<number[]>([]);
  const lastScrolledRow = useRef<number | null>(null);
  const firstCard = useRef<View | null>(null);

  useEffect(() => {
    return pushBackHandler(() => {
      onBack();
      return true;
    }, "GenreScreen");
  }, [onBack]);

  const loadMore = useCallback(() => {
    const p = page.current;
    if (p.busy || !p.hasMore) return;
    p.busy = true;
    const token = p.token;
    setLoading(true);
    fetchMoviesPage(kind, p.next, PAGE_SIZE, SORT_TO_BACKEND[sort], language === "all" ? undefined : language, genreQuery(genre, kind), availableOnly)
      .then((res) => {
        if (token !== page.current.token) return;
        setFailed(false);
        p.next += 1;
        p.hasMore = res.hasMore;
        setTotal(res.total ?? null);
        setItems((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          return [...prev, ...res.items.filter((m) => !seen.has(m.id) && !m.comingSoon)];
        });
      })
      .catch((err) => {
        console.error("[GenreScreen] load failed:", err);
        // Later pages are asked for again as focus moves; an empty page has no card to focus, so it
        // tries again by itself instead of staying blank.
        if (token !== page.current.token || p.next !== 1) return;
        setFailed(true);
        retryTimer.current = setTimeout(() => loadMoreRef.current(), FIRST_PAGE_RETRY_MS);
      })
      .finally(() => {
        if (token !== page.current.token) return;
        p.busy = false;
        setLoading(false);
      });
  }, [kind, language, sort, genre, availableOnly]);

  // A new language (or kind / genre) starts over from page 1.
  useEffect(() => {
    page.current = { next: 1, hasMore: true, busy: false, token: page.current.token + 1 };
    setItems([]);
    setTotal(null);
    rowOffsets.current = [];
    lastScrolledRow.current = null;
    gridScrollRef.current?.scrollTo({ y: 0, animated: false });
    setFailed(false);
    loadMoreRef.current = loadMore;
    loadMore();
    return () => {
      // Whatever is still on its way belongs to the old list (or a closed page).
      page.current.token += 1;
      if (retryTimer.current) clearTimeout(retryTimer.current);
    };
  }, [loadMore]);

  const scrollToRow = useCallback((row: number) => {
    if (lastScrolledRow.current === row) return;
    lastScrolledRow.current = row;
    setFocusedRow(row);
    const y = rowOffsets.current[row];
    if (y != null) gridScrollRef.current?.scrollTo({ y: Math.max(0, y - s(10)), animated: true });
  }, []);
  const onRowLayout = useCallback((rowIndex: number, e: { nativeEvent: { layout: { y: number } } }) => {
    rowOffsets.current[rowIndex] = e.nativeEvent.layout.y;
  }, []);
  // v291: the next page is also asked for when focus reaches the last two rows - the scroll event
  // alone did not always fire at the end on the TV, so a long genre could stop early.
  const rowCountRef = useRef(0);
  const handleCardFocusChange = useCallback(
    (rowIndex: number, focused: boolean) => {
      if (!focused) return;
      scrollToRow(rowIndex);
      if (rowIndex >= rowCountRef.current - 2) loadMore();
    },
    [scrollToRow, loadMore]
  );
  const onCardRef = useCallback((index: number, node: View | null) => {
    if (index !== 0) return;
    firstCard.current = node;
    // RIGHT from the sidebar lands on the first title.
    registerSectionsEntry(node);
  }, []);

  const shownItems = useAvailableOnly(items);
  const rows = useMemo(() => {
    const out: Movie[][] = [];
    for (let i = 0; i < shownItems.length; i += NUM_COLUMNS) out.push(shownItems.slice(i, i + NUM_COLUMNS));
    return out;
  }, [shownItems]);
  rowCountRef.current = rows.length;

  const onGridScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
      if (contentOffset.y + layoutMeasurement.height < contentSize.height - SCROLL_END_THRESHOLD) return;
      loadMore();
    },
    [loadMore]
  );

  const [filterHandle, setFilterHandle] = useState<number | undefined>(undefined);
  const setFilterRef = useCallback((node: View | null) => {
    if (node) setFilterHandle(findNodeHandle(node) ?? undefined);
  }, []);
  const steppers = useMemo(
    () => [
      {
        key: "language",
        label: ar ? "اللغة" : "Language",
        options: [{ key: "all", label: ar ? "الكل" : "All" }, ...FILTER_LANGUAGES.map((c) => ({ key: c, label: languageName(c, lang) }))],
        selectedKey: language,
        onChange: (k: string) => setLanguage(k),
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
    [ar, lang, language, sort]
  );
  const escapeDown = useCallback(() => {
    [40, 160, 360].forEach((ms) => setTimeout(() => (firstCard.current as any)?.focus?.(), ms));
  }, []);

  const kindLabel = kind === "movie" ? (ar ? "أفلام" : "Films") : ar ? "مسلسلات" : "Series";
  const { openCell, onCardFocus } = useOpenCell();
  const { Icon } = genre;

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <PageTitle title={ar ? "الأقسام" : "Sections"} offsetLeft={GRID_START}>
          <View style={[styles.genreTag, { backgroundColor: genre.mid }]}>
            <Icon size={s(15)} color="#fff" strokeWidth={2.4} />
            <Text style={styles.genreTagText}>{ar ? genre.ar : genre.en}</Text>
          </View>
          <Text style={styles.kind}>{kindLabel}</Text>
          {total != null && <Text style={styles.count}>{ar ? `${total} عمل` : `${total} titles`}</Text>}
          {loading && <ActivityIndicator color="#fff" size="small" />}
        </PageTitle>
        <FilterBar
          ref={setFilterRef}
          steppers={steppers}
          onEscapeDown={escapeDown}
          onEscapeLeft={() => sidebarHandle != null && NativeModules.KeyEventBridge?.focusView?.(sidebarHandle)}
        />
      </View>
      <ScrollView
        ref={gridScrollRef}
        style={styles.grid}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        onScroll={onGridScroll}
        scrollEventThrottle={100}
      >
        {!loading && rows.length === 0 && (
          <Text style={styles.empty}>{failed ? (ar ? "تعذّر الاتصال بالخادم، نعيد المحاولة..." : "Can't reach the server, trying again...") : ar ? "لا توجد أعمال بهذه اللغة في هذا التصنيف" : "No titles in this language yet"}</Text>
        )}
        {rows.map((rowItems, rowIndex) => (
          <Row
            key={rowIndex}
            items={rowItems}
            rowIndex={rowIndex}
            lang={lang}
            onSelect={onSelectMovie}
            onCardFocusChange={handleCardFocusChange}
            onRowLayout={onRowLayout}
            openCol={openCell && openCell.row === rowIndex ? openCell.col : null}
            onCardFocus={onCardFocus}
            revealImages={Math.abs(rowIndex - focusedRow) <= IMAGE_REVEAL_RADIUS}
            firstRow={rowIndex === 0}
            leftHandle={sidebarHandle}
            upHandle={rowIndex === 0 ? filterHandle : undefined}
            cardRef={rowIndex === 0 ? onCardRef : undefined}
          />
        ))}
      </ScrollView>
    </View>
  );
}

const Row = React.memo(function Row({
  items,
  rowIndex,
  lang,
  onSelect,
  onCardFocusChange,
  onRowLayout,
  revealImages,
  firstRow,
  leftHandle,
  upHandle,
  cardRef,
  openCol,
  onCardFocus,
}: {
  openCol: number | null;
  onCardFocus: (row: number, col: number, focused: boolean) => void;
  items: Movie[];
  rowIndex: number;
  lang: Lang;
  onSelect: (movie: Movie) => void;
  onCardFocusChange: (rowIndex: number, focused: boolean) => void;
  onRowLayout: (rowIndex: number, e: { nativeEvent: { layout: { y: number } } }) => void;
  revealImages: boolean;
  firstRow: boolean;
  leftHandle: number | null;
  upHandle?: number;
  cardRef?: (index: number, node: View | null) => void;
}) {
  return (
    <View style={styles.row} onLayout={(e) => onRowLayout(rowIndex, e)}>
      <OpenCardRow
        items={items}
        row={rowIndex}
        openCol={openCol}
        onCardFocus={onCardFocus}
        onFocusIndex={() => onCardFocusChange(rowIndex, true)}
        cardWidth={CARD_WIDTH_FILL}
        openLeftFrom={Math.ceil(NUM_COLUMNS / 2)}
        lang={lang}
        onSelect={onSelect}
        showImage={revealImages}
        preferFirst={firstRow}
        firstCardLeft={leftHandle ?? undefined}
        firstCardUp={upHandle}
        cardRef={cardRef}
      />
    </View>
  );
});

const HEADER_H = s(64);

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingLeft: GRID_START },
  // Pinned on the logo's line: the page name + genre on one side, the language picker in the corner.
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: HEADER_H,
    marginTop: s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height / 2 - HEADER_H / 2,
    marginLeft: Math.max(0, PAGE_TITLE_LEFT - GRID_START),
    marginRight: s(32),
  },
  genreTag: { flexDirection: "row", alignItems: "center", gap: s(6), height: s(30), paddingHorizontal: s(12), borderRadius: s(15) },
  genreTagText: { color: "#fff", fontSize: fs(15), fontFamily: font.bold, includeFontPadding: false },
  kind: { color: colors.textSecondary, fontSize: fs(15), fontFamily: font.semiBold },
  count: { color: colors.textMuted, fontSize: fs(13), fontFamily: font.bold },
  grid: { flex: 1 },
  listContent: { paddingLeft: s(4), paddingRight: s(24), paddingBottom: s(40), paddingTop: s(14) },
  empty: { color: colors.textMuted, fontSize: fs(15), fontFamily: font.semiBold, marginTop: s(30) },
  row: { flexDirection: "row", marginBottom: ROW_GAP },
});

// v288: App re-renders on every app-level change (a sidebar list move, a page switch) - memo keeps
// this screen (often mounted but hidden) out of it unless its own props changed.
export default React.memo(GenreScreen);
