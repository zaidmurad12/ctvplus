import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import type { Category, Movie } from "../api";
import { COMING_SOON_CATEGORY_ID } from "../api";
import OpenCardRow, { useOpenCell } from "../components/OpenCardRow";
import { colors, font, SIDEBAR_LOGO, PAGE_TITLE_LEFT } from "../theme";
import PageTitle from "../components/PageTitle";
import { GRID_START, NUM_COLUMNS, CARD_WIDTH_FILL } from "../gridLayout";
import { useSidebarHomeHandle, registerCategoryEntry } from "../focusRefs";
import { s, fs } from "../scale";
import { Lang, pickText } from "../i18n";
import { pushBackHandler } from "../backStack";
import { useAvailableOnly } from "../availability";

// Same grid as Movies/Series (gridLayout.ts): same column count and card size, filling the row.
const ROW_GAP = s(26);
// Only the rows near the focused one decode their poster (the grid itself keeps every row mounted so
// D-pad navigation stays exact - see PersonScreen/BrowseScreen for why the scroll container is never virtualised).
const IMAGE_REVEAL_RADIUS = 3;
// See renderedRowCount's own comment below - same fix, same reasoning as BrowseScreen's identical constants.
const INITIAL_ROWS = 6;
const ROWS_PER_BATCH = 6;
const SCROLL_END_THRESHOLD = 1200;

interface Props {
  category: Category;
  lang: Lang;
  onSelectMovie: (movie: Movie) => void;
  onBack: () => void;
}

// The "View more" screen behind a home row: every title in that list, as a grid. Built exactly like
// PersonScreen's filmography grid - a plain ScrollView of measured rows, a scrollTo that follows focus,
// and no interception of the D-pad at all.
function CategoryScreen({ category, lang, onSelectMovie, onBack }: Props) {
  // A row that already carries all its items shows them at once; a built-in row starts from the head it
  // already has and swaps in the fuller list once that arrives.
  const [items, setItems] = useState<Movie[]>(category.items);
  const [loading, setLoading] = useState(!!category.loadAll);
  const [focusedRow, setFocusedRow] = useState(0);
  // The sidebar stays visible next to this page now (see App.tsx) - LEFT from the first column
  // goes to it, same as Movies/Series.
  const homeHandle = useSidebarHomeHandle();

  useEffect(() => {
    if (!category.loadAll) return;
    let cancelled = false;
    category
      .loadAll()
      .then((all) => {
        if (!cancelled && all.length > 0) setItems(all);
      })
      .catch((err) => console.error("[CategoryScreen] loadAll failed:", err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [category]);

  useEffect(() => {
    return pushBackHandler(() => {
      onBack();
      return true;
    }, "CategoryScreen");
  }, [onBack]);

  const gridScrollRef = useRef<any>(null);
  const rowOffsets = useRef<number[]>([]);
  const lastScrolledRow = useRef<number | null>(null);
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
  // v291: more rows are also built when focus reaches the last two built rows. Growing only from the
  // scroll event stopped at 6 rows (48 titles) on the TV - a 100-title list showed 48.
  const growNearRef = useRef<(row: number) => void>(() => {});
  const handleCardFocusChange = useCallback(
    (rowIndex: number, focused: boolean) => {
      if (!focused) return;
      scrollToRow(rowIndex);
      growNearRef.current(rowIndex);
    },
    [scrollToRow]
  );

  // v275: "coming soon" titles are shown in Home's slider only.
  const readyItems = useMemo(
    () => (category.id === COMING_SOON_CATEGORY_ID ? items : items.filter((m) => !m.comingSoon)),
    [items, category.id]
  );
  const shownItems = useAvailableOnly(readyItems);
  const rows = useMemo(() => {
    const out: Movie[][] = [];
    for (let i = 0; i < shownItems.length; i += NUM_COLUMNS) out.push(shownItems.slice(i, i + NUM_COLUMNS));
    return out;
  }, [shownItems]);

  // `items` can jump from a short head (~20) to the full list (up to 100) in one synchronous state
  // update the instant loadAll() resolves - up to ~17 rows' worth of real MovieCard components
  // (Focusable + gradient + Image each) mounting all at once, reported as the app freezing and
  // exiting outright right after this screen was added. Same fix, same reasoning as BrowseScreen's
  // own renderedRowCount: cap how many rows actually mount at first, growing in batches as the
  // viewer scrolls further - it only ever grows, never shrinks, so a row already mounted (and thus
  // already measured via its own onLayout) is never later unmounted from under scrollToRow.
  const [renderedRowCount, setRenderedRowCount] = useState(INITIAL_ROWS);
  useEffect(() => {
    setRenderedRowCount(INITIAL_ROWS);
  }, [category.id]);
  const renderedRows = rows.length > renderedRowCount ? rows.slice(0, renderedRowCount) : rows;
  growNearRef.current = (row: number) => {
    if (row >= renderedRowCount - 2 && renderedRowCount < rows.length) {
      setRenderedRowCount((n) => (row >= n - 2 && n < rows.length ? n + ROWS_PER_BATCH : n));
    }
  };
  const onGridScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    if (contentOffset.y + layoutMeasurement.height < contentSize.height - SCROLL_END_THRESHOLD) return;
    setRenderedRowCount((n) => (n < rows.length ? n + ROWS_PER_BATCH : n));
  }, [rows.length]);

  // RIGHT from the sidebar lands on the first title (see Sidebar's homeCovered).
  const onCardRef = useCallback((index: number, node: View | null) => {
    if (index === 0) registerCategoryEntry(node);
  }, []);
  useEffect(() => () => registerCategoryEntry(null), []);

  const { openCell, onCardFocus } = useOpenCell();
  // v287: the title stays pinned on the logo's line and only the grid under it scrolls - the
  // titles used to scroll up to the top of the screen, over where the logo sits.
  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <PageTitle title={pickText(category.titleAr, category.titleEn, lang)} offsetLeft={PAGE_TITLE_LEFT}>
          <Text style={styles.count}>{lang === "ar" ? `${readyItems.length} عمل` : `${readyItems.length} titles`}</Text>
          {loading && <ActivityIndicator color="#fff" size="small" />}
        </PageTitle>
      </View>
      <ScrollView
        ref={gridScrollRef}
        style={styles.grid}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        onScroll={onGridScroll}
        scrollEventThrottle={100}
      >
        {renderedRows.map((rowItems, rowIndex) => (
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
            homeHandle={homeHandle}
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
  homeHandle,
  openCol,
  onCardFocus,
  cardRef,
}: {
  cardRef?: (index: number, node: View | null) => void;
  // The open card in this row (see OpenCardRow), and the screen-wide handler that opens it.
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
  homeHandle: number | null;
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
        firstCardLeft={homeHandle ?? undefined}
        cardRef={cardRef}
      />
    </View>
  );
});

const HEADER_H = s(64);

// Laid out like Movies/Series: content starts at GRID_START (clear of the sidebar), header centered
// on the sidebar logo, same title size.
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingLeft: GRID_START },
  // Pinned on the logo's line, same as a genre's page (GenreScreen).
  header: {
    flexDirection: "row",
    alignItems: "center",
    height: HEADER_H,
    marginTop: s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height / 2 - HEADER_H / 2,
    marginLeft: Math.max(0, PAGE_TITLE_LEFT - GRID_START),
    marginRight: s(32),
  },
  grid: { flex: 1 },
  listContent: { paddingLeft: s(4), paddingRight: s(24), paddingBottom: s(40), paddingTop: s(14) },
  count: { color: colors.textMuted, fontSize: fs(13), fontFamily: font.bold },
  row: { flexDirection: "row", marginBottom: ROW_GAP },
});

// v288: App re-renders on every app-level change (a sidebar list move, a page switch) - memo keeps
// this screen (often mounted but hidden) out of it unless its own props changed.
export default React.memo(CategoryScreen);
