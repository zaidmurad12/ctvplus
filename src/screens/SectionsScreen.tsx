import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Dimensions, Image, ScrollView, StyleSheet, Text, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import Focusable from "../components/Focusable";
import FocusRing from "../components/FocusRing";
import PageTitle from "../components/PageTitle";
import { colors, font, SIDEBAR_LOGO, PAGE_TITLE_LEFT } from "../theme";
import { GRID_START } from "../gridLayout";
import { registerSectionsEntry, useSidebarSectionsHandle } from "../focusRefs";
import { s, fs } from "../scale";
import type { Lang } from "../i18n";
import { genresFor, genreQuery, type Genre, type SectionKind } from "../genres";
import { fetchMoviesPage, posterUrl } from "../api";
import { OnlyAvailableContext } from "../availability";

// Each tile's background: the poster of the genre's newest title, under the genre's own colours.
// Fetched once per kind/genre for the life of the app, a few at a time.
const posterCache = new Map<string, string | null>();
function useGenrePosters(kind: SectionKind, genres: Genre[], availableOnly: boolean): Record<string, string | null> {
  const keyOf = useCallback((g: Genre) => `${kind}|${g.key}|${availableOnly ? 1 : 0}`, [kind, availableOnly]);
  const [, bump] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const todo = genres.filter((g) => !posterCache.has(keyOf(g)));
    let next = 0;
    const worker = async () => {
      while (!cancelled && next < todo.length) {
        const g = todo[next++];
        try {
          const res = await fetchMoviesPage(kind, 1, 3, "releaseDate", undefined, genreQuery(g, kind), availableOnly);
          const m = res.items.find((x) => !x.comingSoon && (x.poster || x.backdrop));
          posterCache.set(keyOf(g), m ? posterUrl(m.poster || m.backdrop, "w342") : null);
        } catch {
          // Left out of the cache: tried again next time the page opens.
        }
        if (!cancelled) bump((n) => n + 1);
      }
    };
    Promise.all([worker(), worker(), worker()]);
    return () => {
      cancelled = true;
    };
  }, [kind, genres, availableOnly, keyOf]);
  const out: Record<string, string | null> = {};
  for (const g of genres) out[g.key] = posterCache.get(keyOf(g)) ?? null;
  return out;
}

// v278: the Sections page - one coloured tile per genre, for films or series (picked from the wheel at
// the sidebar's Sections icon, see SectionsWheel). OK on a tile opens that genre (GenreScreen).
// v280: square tiles, six to a row - the genre's colours run corner to corner, two soft circles for
// depth, its icon in the middle and the name under it. Behind it all, the genre's newest poster,
// tinted by its colours. Focus is the same white ring
// the title cards use, and nothing grows (scaleTo 1), like them.

// v288: seven to a row (smaller tiles, per request) - the 20 genres fill exactly three rows.
const COLUMNS = 7;
const GAP = s(16);
// Room kept clear at the screen's right edge (v282: the tiles came too close to it).
const EDGE = s(76);
const RADIUS = s(16);
// v291: tiles a little smaller again (per request) - still seven to a row, the spare width left at
// the row's end.
const TILE_SCALE = 0.86;

interface Props {
  kind: SectionKind;
  lang: Lang;
  onOpenGenre: (genre: Genre) => void;
  // The focused tile's native tag - App puts focus back on it when the genre page closes.
  onTileFocus: (tag: number) => void;
  // A genre page sits on top: its first title is then RIGHT's target from the sidebar; once it
  // closes, the first tile is again.
  covered: boolean;
}

function SectionsScreen({ kind, lang, onOpenGenre, onTileFocus, covered }: Props) {
  const genres = useMemo(() => genresFor(kind), [kind]);
  const posters = useGenrePosters(kind, genres, useContext(OnlyAvailableContext));
  const sidebarHandle = useSidebarSectionsHandle();
  const tile = Math.floor(((Dimensions.get("window").width - GRID_START - EDGE - s(8) - GAP * (COLUMNS - 1)) / COLUMNS) * TILE_SCALE);
  const scrollRef = useRef<any>(null);
  const firstTile = useRef<any>(null);
  const setFirstTile = useCallback((node: any) => {
    firstTile.current = node;
    registerSectionsEntry(node);
  }, []);
  useEffect(() => {
    if (!covered && firstTile.current) registerSectionsEntry(firstTile.current);
  }, [covered]);
  const onRowFocus = useCallback(
    (row: number, tag: number) => {
      onTileFocus(tag);
      scrollRef.current?.scrollTo({ y: Math.max(0, row * (tile + GAP) - GAP), animated: true });
    },
    [onTileFocus, tile]
  );

  const ar = lang === "ar";
  const title = ar ? "الأقسام" : "Sections";
  const kindLabel = kind === "movie" ? (ar ? "تصنيفات الأفلام" : "Film genres") : ar ? "تصنيفات المسلسلات" : "Series genres";

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <PageTitle title={title} offsetLeft={GRID_START}>
          <Text style={styles.kind}>{kindLabel}</Text>
        </PageTitle>
      </View>
      <ScrollView ref={scrollRef} style={styles.scroll} contentContainerStyle={[styles.grid, { width: s(8) + COLUMNS * tile + GAP * (COLUMNS - 1) + EDGE + 1 }]} showsVerticalScrollIndicator={false}>
        {genres.map((g, i) => (
          <GenreTile
            key={`${kind}-${g.key}`}
            genre={g}
            lang={lang}
            size={tile}
            poster={posters[g.key]}
            tileRef={i === 0 ? setFirstTile : undefined}
            leftHandle={i % COLUMNS === 0 ? sidebarHandle ?? undefined : undefined}
            onFocusRow={(tag) => onRowFocus(Math.floor(i / COLUMNS), tag)}
            onPress={() => onOpenGenre(g)}
          />
        ))}
      </ScrollView>
    </View>
  );
}

const GenreTile = React.memo(function GenreTile({
  genre,
  lang,
  size,
  poster,
  tileRef,
  leftHandle,
  onFocusRow,
  onPress,
}: {
  genre: Genre;
  lang: Lang;
  size: number;
  poster: string | null;
  tileRef?: (node: any) => void;
  leftHandle?: number;
  onFocusRow: (tag: number) => void;
  onPress: () => void;
}) {
  const { Icon } = genre;
  const main = lang === "ar" ? genre.ar : genre.en;
  const iconSize = Math.round(size * 0.34);
  return (
    <Focusable
      ref={tileRef}
      scaleTo={1}
      onPress={onPress}
      onFocus={(e: any) => onFocusRow(e?.nativeEvent?.target)}
      nextFocusLeft={leftHandle}
      style={{ width: size, height: size }}
      focusRadius={RADIUS}
    >
      {(focused: boolean) => (
        <View style={styles.fill}>
          <View style={styles.tileInner}>
            {!!poster && <Image source={{ uri: poster }} style={StyleSheet.absoluteFill} resizeMode="cover" resizeMethod="resize" fadeDuration={0} />}
            {/* The genre's colours over the poster - strong enough that the colour leads, the poster
                only showing through. */}
            <LinearGradient
              colors={[`${genre.glow}B3`, `${genre.mid}D9`, `${genre.deep}F2`]}
              locations={[0, 0.5, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            {/* A ring off the top-right corner for depth. */}
            <View
              style={[
                styles.ring,
                { width: size * 1.05, height: size * 1.05, borderRadius: size, top: -size * 0.42, right: -size * 0.42 },
              ]}
            />
            <View style={styles.center}>
              <Icon size={iconSize} color="#fff" strokeWidth={1.8} />
              <Text style={styles.main} numberOfLines={1}>
                {main}
              </Text>
            </View>
          </View>
          {/* The same ring the title cards show - outside the tile, so it isn't clipped. */}
          <FocusRing visible={focused} radius={RADIUS} />
        </View>
      )}
    </Focusable>
  );
});

const HEADER_H = s(64);

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingLeft: GRID_START },
  // Pinned on the logo's line; only the tiles under it scroll.
  header: {
    height: HEADER_H,
    justifyContent: "center",
    marginTop: s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height / 2 - HEADER_H / 2,
    marginLeft: Math.max(0, PAGE_TITLE_LEFT - GRID_START),
  },
  kind: { color: colors.textSecondary, fontSize: fs(15), fontFamily: font.semiBold },
  scroll: { flex: 1 },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: GAP,
    paddingLeft: s(8),
    paddingRight: EDGE,
    paddingTop: s(18),
    paddingBottom: s(48),
  },
  fill: { flex: 1 },
  tileInner: { flex: 1, borderRadius: RADIUS, overflow: "hidden", backgroundColor: "#111" },
  ring: { position: "absolute", borderWidth: s(2), borderColor: "rgba(255,255,255,0.2)" },
  center: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center", paddingHorizontal: s(8) },
  main: { marginTop: s(8), color: "#fff", fontSize: fs(15), fontFamily: font.extraBold, includeFontPadding: false },
});

// v288: App re-renders on every app-level change (a sidebar list move, a page switch) - memo keeps
// this screen (often mounted but hidden) out of it unless its own props changed.
export default React.memo(SectionsScreen);
