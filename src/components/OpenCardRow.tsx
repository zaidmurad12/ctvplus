import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, View, findNodeHandle } from "react-native";
import type { Movie } from "../api";
import MovieCard, { ExpandedPanel } from "./MovieCard";
import { s } from "../scale";
import type { Lang } from "../i18n";

// The "open card" used across the app's poster rows: once focus rests on a poster, a landscape panel
// (backdrop + logo/title + facts) takes its place and the row's other posters slide aside to make
// room. Transforms only (native-driven), nothing re-ordered, no zIndex - so D-pad focus is never
// disturbed (see the ctv zIndex lesson: toggling zIndex threw focus off the card).
//
// Which card is open is ONE value per screen (useOpenCell), so focusing anything else - another row
// included - closes the open one straight away.

const OPEN_DELAY_MS = 380;
const CARD_MARGIN = s(8); // MovieCard's own side margin

export function useOpenCell() {
  const [openCell, setOpenCell] = useState<{ row: number; col: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const onCardFocus = useCallback((row: number, col: number, focused: boolean) => {
    if (timer.current) clearTimeout(timer.current);
    if (!focused) {
      setOpenCell((c) => (c && c.row === row && c.col === col ? null : c));
      return;
    }
    setOpenCell((c) => (c && (c.row !== row || c.col !== col) ? null : c));
    timer.current = setTimeout(() => setOpenCell({ row, col }), OPEN_DELAY_MS);
  }, []);
  return { openCell, onCardFocus };
}

export default function OpenCardRow({
  items,
  row,
  openCol,
  onCardFocus,
  onFocusIndex,
  cardWidth,
  originX = 0,
  originY = 0,
  openLeftFrom = Infinity,
  lang,
  onSelect,
  showImage = true,
  visibleImages = Infinity,
  cardRef,
  firstCardLeft,
  firstCardUp,
  trapLastRight = true,
  preferFirst,
}: {
  items: Movie[];
  row: number;
  openCol: number | null;
  onCardFocus: (row: number, col: number, focused: boolean) => void;
  // Extra per-card focus work the screen needs (scrolling, loading more...).
  onFocusIndex?: (index: number) => void;
  cardWidth: number;
  // x of the first card's outer edge inside the parent (e.g. a ScrollView's left padding).
  originX?: number;
  // y of the cards' top inside the parent (e.g. a ScrollView's top padding).
  originY?: number;
  // Columns from this index on open their panel towards the left (grids); rails always open right.
  openLeftFrom?: number;
  lang: Lang;
  onSelect: (movie: Movie) => void;
  showImage?: boolean;
  // Only this many of the first pictures are loaded (see useProgressiveReveal).
  visibleImages?: number;
  cardRef?: (index: number, node: View | null) => void;
  firstCardLeft?: number;
  firstCardUp?: number;
  trapLastRight?: boolean;
  preferFirst?: boolean;
}) {
  const posterH = Math.round(cardWidth * 1.5);
  const panelW = Math.round((posterH * 16) / 9);
  const step = cardWidth + 2 * CARD_MARGIN;
  const extra = panelW - cardWidth;

  const shifts = useRef<Animated.Value[]>([]);
  if (shifts.current.length !== items.length) shifts.current = items.map((_, i) => shifts.current[i] ?? new Animated.Value(0));
  const opacity = useRef(new Animated.Value(0)).current;
  const [panelCol, setPanelCol] = useState<number | null>(null);
  const pending = useRef<number | null>(null);

  const animateTo = useCallback(
    (col: number | null, done?: () => void) => {
      const toLeft = col != null && col >= openLeftFrom;
      Animated.parallel([
        ...shifts.current.map((v, i) =>
          Animated.timing(v, {
            toValue: col == null ? 0 : toLeft ? (i < col ? -extra : 0) : i > col ? extra : 0,
            duration: col == null ? 220 : 300,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: true,
          })
        ),
        Animated.timing(opacity, { toValue: col == null ? 0 : 1, duration: col == null ? 140 : 240, useNativeDriver: true }),
      ]).start(({ finished }) => finished && done?.());
    },
    [extra, opacity, openLeftFrom]
  );
  const startOpen = useCallback(() => {
    const col = pending.current;
    if (col == null) return;
    pending.current = null;
    animateTo(col);
  }, [animateTo]);
  useEffect(() => {
    if (openCol == null) {
      pending.current = null;
      animateTo(null, () => setPanelCol(null));
      return;
    }
    opacity.setValue(0);
    setPanelCol(openCol);
    pending.current = openCol;
    const fallback = setTimeout(startOpen, 600);
    return () => clearTimeout(fallback);
  }, [openCol, animateTo, startOpen, opacity]);

  const onFocusIndexRef = useRef(onFocusIndex);
  onFocusIndexRef.current = onFocusIndex;
  const handlers = useMemo(
    () =>
      items.map((_, i) => (focused: boolean) => {
        onCardFocus(row, i, focused);
        if (focused) onFocusIndexRef.current?.(i);
      }),
    [items, row, onCardFocus]
  );
  // Every card's LEFT/RIGHT points explicitly at its neighbour in THIS row (first card: the given
  // left target, e.g. the sidebar; last card: itself) - nothing is left to Android's geometric guess,
  // which from a scrolled row could land in another row.
  const nodes = useRef<Array<View | null>>([]);
  const [handles, setHandles] = useState<Array<number | undefined>>([]);
  const cardRefRef = useRef(cardRef);
  cardRefRef.current = cardRef;
  const refFns = useMemo(
    () =>
      items.map((_, i) => (node: View | null) => {
        nodes.current[i] = node;
        cardRefRef.current?.(i, node);
      }),
    [items]
  );
  useEffect(() => {
    const t = setTimeout(() => setHandles(items.map((_, i) => (nodes.current[i] ? findNodeHandle(nodes.current[i]) ?? undefined : undefined))), 0);
    return () => clearTimeout(t);
  }, [items]);

  const openMovie = panelCol != null ? items[panelCol] : undefined;
  const left =
    panelCol == null
      ? 0
      : panelCol >= openLeftFrom
        ? originX + panelCol * step + CARD_MARGIN + cardWidth - panelW
        : originX + panelCol * step + CARD_MARGIN;

  return (
    <>
      {items.map((movie, i) => (
        <Animated.View key={movie.id} style={{ transform: [{ translateX: shifts.current[i] }] }}>
          <MovieCard
            ref={refFns[i]}
            movie={movie}
            lang={lang}
            width={cardWidth}
            showImage={showImage && i < visibleImages}
            onSelect={onSelect}
            onFocusChange={handlers[i]}
            ringHidden={panelCol === i}
            nextFocusLeft={i === 0 ? firstCardLeft : handles[i - 1]}
            nextFocusRight={i < items.length - 1 ? handles[i + 1] : undefined}
            nextFocusUp={firstCardUp}
            hasTVPreferredFocus={!!preferFirst && i === 0}
            trapRight={trapLastRight && i === items.length - 1}
          />
        </Animated.View>
      ))}
      {!!openMovie && <ExpandedPanel movie={openMovie} lang={lang} width={panelW} height={posterH} left={left} top={originY} opacity={opacity} onReady={startOpen} />}
    </>
  );
}
