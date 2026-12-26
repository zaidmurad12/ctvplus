import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Dimensions, NativeModules, StyleSheet, View } from "react-native";
import type { Movie } from "../api";
import MovieCard from "./MovieCard";
import RowsPane, { type RowsPaneHandle } from "./RowsPane";
import Spotlight, { type SpotlightHandle } from "./Spotlight";
import { CARD_WIDTH_FILL, GRID_START, NUM_COLUMNS } from "../gridLayout";
import { useRowHandles } from "../useRowHandles";
import { s } from "../scale";
import type { Lang } from "../i18n";

// v304: a full page of posters under a spotlight - a genre's films or series, and Home's "View more".
// The title focus is on is shown large at the top, where Home's slider is, and the rows move under it
// one at a time. The page's own header (title, filters) is drawn over it by the page.
const { width: WINDOW_W, height: WINDOW_H } = Dimensions.get("window");
const CARD_H = Math.round(CARD_WIDTH_FILL * 1.5) + s(42); // poster, then its title's line
const ROW_GAP = s(18);
const PAD_TOP = s(10);
const PAD_LEFT = GRID_START + s(4);
const CARD_MARGIN = s(8); // each side (MovieCard)
// One whole row, and the top of the next as a hint that there is more - never past the middle.
export const GRID_TOP = Math.round(Math.max(WINDOW_H * 0.48, WINDOW_H - CARD_H - ROW_GAP - PAD_TOP - s(44)));
// The line the spotlight's text ends on, just above the posters; `controls` stand on its other side.
const INFO_BOTTOM = WINDOW_H - GRID_TOP + s(18);
const LAST_CARD_RIGHT = WINDOW_W - (PAD_LEFT + NUM_COLUMNS * (CARD_WIDTH_FILL + CARD_MARGIN * 2) - CARD_MARGIN);
// Only the rows near the focused one load their posters (all stay mounted, so D-pad moves are exact).
const IMAGE_REVEAL_RADIUS = 2;
// A long list builds its rows a few at a time as focus gets near the end of the built ones: mounting
// 100 cards at once froze the TV.
const ROWS_START = 4;
const ROWS_STEP = 4;
const ROWS_AHEAD = 2;

export interface PosterGridHandle {
  // Back to the first row (a new language, order...).
  reset: () => void;
  // From the controls down to the first-row title focus went up from; false if there is none.
  focusRows: () => boolean;
}

interface Props {
  items: Movie[];
  lang: Lang;
  onSelect: (movie: Movie) => void;
  // LEFT from the first column, and UP from the first row.
  leftHandle?: number;
  upHandle?: number;
  onFirstCard?: (node: View | null) => void;
  // Focus is near the last row: the page can fetch more.
  onNearEnd?: () => void;
  // Buttons just above the posters, over the last columns (a genre's filters).
  controls?: React.ReactNode;
  // Shown in the rows' place while there are none.
  empty?: React.ReactNode;
}

const PosterGrid = React.forwardRef<PosterGridHandle, Props>(function PosterGrid({ items, lang, onSelect, leftHandle, upHandle, onFirstCard, onNearEnd, controls, empty }, ref) {
  const pane = useRef<RowsPaneHandle>(null);
  const spotlight = useRef<SpotlightHandle>(null);
  const offsets = useRef<number[]>([]);
  const lastRow = useRef(0);
  const lastTopCard = useRef<number | undefined>(undefined);
  const [focusedRow, setFocusedRow] = useState(0);
  const [built, setBuilt] = useState(ROWS_START);

  const rows = useMemo(() => {
    const out: Movie[][] = [];
    for (let i = 0; i < items.length; i += NUM_COLUMNS) out.push(items.slice(i, i + NUM_COLUMNS));
    return out;
  }, [items]);
  const live = useRef({ count: rows.length, onNearEnd });
  live.current = { count: rows.length, onNearEnd };

  useImperativeHandle(
    ref,
    () => ({
      reset: () => {
        lastRow.current = 0;
        lastTopCard.current = undefined;
        setFocusedRow(0);
        setBuilt(ROWS_START);
        pane.current?.scrollTo(0, false);
      },
      focusRows: () => {
        if (lastTopCard.current == null || !NativeModules.KeyEventBridge?.focusView) return false;
        NativeModules.KeyEventBridge.focusView(lastTopCard.current);
        return true;
      },
    }),
    []
  );

  // The list's first title until focus reaches a card.
  const first = items[0];
  useEffect(() => {
    if (first && lastRow.current === 0) spotlight.current?.show(first, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when another title leads the list
  }, [first?.id]);

  const onCardFocus = useCallback((row: number, movie: Movie, handle?: number) => {
    if (row === 0) lastTopCard.current = handle;
    spotlight.current?.show(movie);
    if (row >= live.current.count - ROWS_AHEAD) live.current.onNearEnd?.();
    if (lastRow.current === row) return;
    lastRow.current = row;
    setFocusedRow(row);
    setBuilt((n) => (row >= n - ROWS_AHEAD ? n + ROWS_STEP : n));
    const y = offsets.current[row];
    if (y != null) pane.current?.scrollTo(Math.max(0, y - PAD_TOP));
  }, []);
  const onRowLayout = useCallback((row: number, y: number) => {
    offsets.current[row] = y;
  }, []);

  return (
    <>
      <Spotlight ref={spotlight} lang={lang} visible={items.length > 0} active left={GRID_START + s(12)} bottom={INFO_BOTTOM} />
      <RowsPane ref={pane} top={GRID_TOP} style={styles.rows}>
        {rows.length === 0 && empty}
        {rows.slice(0, built).map((rowItems, i) => (
          <Row
            key={i}
            row={i}
            items={rowItems}
            lang={lang}
            onSelect={onSelect}
            onCardFocus={onCardFocus}
            onRowLayout={onRowLayout}
            showImages={Math.abs(i - focusedRow) <= IMAGE_REVEAL_RADIUS}
            leftHandle={leftHandle}
            upHandle={i === 0 ? upHandle : undefined}
            onFirstCard={i === 0 ? onFirstCard : undefined}
          />
        ))}
      </RowsPane>
      {!!controls && <View style={styles.controls}>{controls}</View>}
    </>
  );
});

export default PosterGrid;

const Row = React.memo(function Row({
  row,
  items,
  lang,
  onSelect,
  onCardFocus,
  onRowLayout,
  showImages,
  leftHandle,
  upHandle,
  onFirstCard,
}: {
  row: number;
  items: Movie[];
  lang: Lang;
  onSelect: (movie: Movie) => void;
  onCardFocus: (row: number, movie: Movie, handle?: number) => void;
  onRowLayout: (row: number, y: number) => void;
  showImages: boolean;
  leftHandle?: number;
  upHandle?: number;
  onFirstCard?: (node: View | null) => void;
}) {
  const cardRef = useCallback((index: number, node: View | null) => {
    if (index === 0) onFirstCard?.(node);
  }, [onFirstCard]);
  const { handles, refFns } = useRowHandles(items, cardRef);
  const focusHandlers = useMemo(() => items.map((movie, i) => (f: boolean) => f && onCardFocus(row, movie, handles[i])), [items, row, onCardFocus, handles]);
  return (
    <View style={styles.row} onLayout={(e) => onRowLayout(row, e.nativeEvent.layout.y)}>
      {items.map((movie, i) => (
        <MovieCard
          key={movie.id}
          ref={refFns[i]}
          movie={movie}
          lang={lang}
          width={CARD_WIDTH_FILL}
          showImage={showImages}
          onSelect={onSelect}
          onFocusChange={focusHandlers[i]}
          nextFocusLeft={i === 0 ? leftHandle : handles[i - 1]}
          nextFocusRight={i < items.length - 1 ? handles[i + 1] : undefined}
          nextFocusUp={upHandle}
          hasTVPreferredFocus={row === 0 && i === 0}
          trapRight={i === items.length - 1}
        />
      ))}
    </View>
  );
});

// The first page on its way: the grid's own shape instead of an empty one.
export function GridPlaceholder() {
  return (
    <>
      {[0, 1].map((row) => (
        <View key={row} style={styles.row}>
          {Array.from({ length: NUM_COLUMNS }, (_, i) => (
            <View key={i} style={styles.placeholder} />
          ))}
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  rows: { paddingLeft: PAD_LEFT, paddingTop: PAD_TOP },
  controls: { position: "absolute", right: LAST_CARD_RIGHT, bottom: INFO_BOTTOM },
  row: { flexDirection: "row", marginBottom: ROW_GAP },
  placeholder: { width: CARD_WIDTH_FILL, height: Math.round(CARD_WIDTH_FILL * 1.5), marginHorizontal: CARD_MARGIN, borderRadius: s(8), backgroundColor: "#141414" },
});
