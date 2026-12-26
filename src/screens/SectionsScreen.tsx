import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Dimensions, ScrollView, StyleSheet, Text, View, findNodeHandle } from "react-native";
import { Clapperboard, TvMinimal } from "lucide-react-native";
import LinearGradient from "react-native-linear-gradient";
import Focusable from "../components/Focusable";
import FocusRing from "../components/FocusRing";
import PageTitle from "../components/PageTitle";
import { button, colors, font, radius, SIDEBAR_LOGO, PAGE_TITLE_LEFT } from "../theme";
import { GRID_START } from "../gridLayout";
import { registerSectionsEntry, useSidebarSectionsHandle } from "../focusRefs";
import { s, fs } from "../scale";
import type { Lang } from "../i18n";
import { genresFor, type Genre, type SectionKind } from "../genres";

// The Sections page - one coloured tile per genre, for films or series. v303: wide tiles, five to a
// row, sized so all twenty show at once without scrolling; the kind is switched right here (Films |
// Series, beside the page's name) as well as from the list at the sidebar's icon. The tile the remote
// is on shows its colours in full and the rest rest a step darker, plus the white ring every card
// uses; nothing grows. The jewel colours and icons are the owner's pick (see genres.ts).

const COLUMNS = 5;
const ROWS = 4;
const GAP = s(16);
// Room kept clear at the screen's right edge (v282: the tiles came too close to it).
const EDGE = s(56);
const RADIUS = s(16);

interface Props {
  kind: SectionKind;
  lang: Lang;
  onKind: (kind: SectionKind) => void;
  onOpenGenre: (genre: Genre) => void;
  // The focused tile's native tag - App puts focus back on it when the genre page closes.
  onTileFocus: (tag: number) => void;
  // A genre page sits on top: its first title is then RIGHT's target from the sidebar; once it
  // closes, the first tile is again.
  covered: boolean;
}

function SectionsScreen({ kind, lang, onKind, onOpenGenre, onTileFocus, covered }: Props) {
  const genres = useMemo(() => genresFor(kind), [kind]);
  const sidebarHandle = useSidebarSectionsHandle();
  const { width, height } = Dimensions.get("window");
  const tileW = Math.floor((width - GRID_START - EDGE - s(8) - GAP * (COLUMNS - 1)) / COLUMNS);
  const roomForRows = height - HEADER_TOP - HEADER_H - GRID_TOP - s(30) - GAP * (ROWS - 1);
  const tileH = Math.min(Math.round(tileW * 0.66), Math.floor(roomForRows / ROWS));
  const scrollRef = useRef<any>(null);
  const firstTile = useRef<any>(null);
  const [firstHandle, setFirstHandle] = useState<number | undefined>(undefined);
  const setFirstTile = useCallback((node: any) => {
    firstTile.current = node;
    registerSectionsEntry(node);
    if (node) setFirstHandle(findNodeHandle(node) ?? undefined);
  }, []);
  // Films | Series: UP from the first row reaches the one that is open, DOWN goes back to the tiles.
  const [tabHandles, setTabHandles] = useState<Partial<Record<SectionKind, number>>>({});
  const tabRefs = useMemo(() => {
    const refFor = (k: SectionKind) => (node: View | null) => {
      const tag = node ? findNodeHandle(node) ?? undefined : undefined;
      if (tag != null) setTabHandles((h) => (h[k] === tag ? h : { ...h, [k]: tag }));
    };
    return { movie: refFor("movie"), series: refFor("series") };
  }, []);
  useEffect(() => {
    if (!covered && firstTile.current) registerSectionsEntry(firstTile.current);
  }, [covered]);
  const onRowFocus = useCallback(
    (row: number, tag: number) => {
      onTileFocus(tag);
      scrollRef.current?.scrollTo({ y: Math.max(0, row * (tileH + GAP) - GAP), animated: true });
    },
    [onTileFocus, tileH]
  );

  const ar = lang === "ar";
  const title = ar ? "الأقسام" : "Sections";

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <PageTitle title={title} offsetLeft={GRID_START}>
          <View style={styles.tabs}>
            {(["movie", "series"] as const).map((k) => {
              const picked = k === kind;
              const TabIcon = k === "movie" ? Clapperboard : TvMinimal;
              return (
                <Focusable
                  key={k}
                  ref={tabRefs[k]}
                  scaleTo={1}
                  onPress={() => k !== kind && onKind(k)}
                  nextFocusUp={tabHandles[k]}
                  nextFocusDown={firstHandle}
                  nextFocusLeft={k === "movie" ? sidebarHandle ?? undefined : tabHandles.movie}
                  nextFocusRight={tabHandles.series}
                  focusRadius={radius.button}
                >
                  {(focused: boolean) => (
                    <View style={[styles.tab, picked && styles.tabPicked, focused && styles.tabFocused]}>
                      <TabIcon size={s(17)} color={focused ? "#000" : picked ? "#fff" : colors.textMuted} strokeWidth={2.2} />
                      <Text style={[styles.tabText, picked && styles.tabTextPicked, focused && styles.tabTextFocused]}>
                        {k === "movie" ? (ar ? "أفلام" : "Films") : ar ? "مسلسلات" : "Series"}
                      </Text>
                    </View>
                  )}
                </Focusable>
              );
            })}
          </View>
        </PageTitle>
      </View>
      <ScrollView ref={scrollRef} style={styles.scroll} contentContainerStyle={[styles.grid, { width: s(8) + COLUMNS * tileW + GAP * (COLUMNS - 1) + EDGE + 1 }]} showsVerticalScrollIndicator={false}>
        {genres.map((g, i) => (
          <GenreTile
            key={`${kind}-${g.key}`}
            genre={g}
            lang={lang}
            width={tileW}
            height={tileH}
            upHandle={i < COLUMNS ? tabHandles[kind] : undefined}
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
  width,
  height,
  upHandle,
  tileRef,
  leftHandle,
  onFocusRow,
  onPress,
}: {
  genre: Genre;
  lang: Lang;
  width: number;
  height: number;
  upHandle?: number;
  tileRef?: (node: any) => void;
  leftHandle?: number;
  onFocusRow: (tag: number) => void;
  onPress: () => void;
}) {
  const { Icon } = genre;
  const ar = lang === "ar";
  const main = ar ? genre.ar : genre.en;
  return (
    <Focusable
      ref={tileRef}
      scaleTo={1}
      onPress={onPress}
      onFocus={(e: any) => onFocusRow(e?.nativeEvent?.target)}
      nextFocusLeft={leftHandle}
      nextFocusUp={upHandle}
      style={{ width, height }}
      focusRadius={RADIUS}
    >
      {(focused: boolean) => (
        <View style={styles.fill}>
          {/* The genre's colours, its icon alone in the middle (no circle, no faint copy behind) and
              the name under it. */}
          <View style={styles.tileInner}>
            <LinearGradient
              colors={[genre.glow, genre.mid, genre.deep]}
              locations={[0, 0.5, 1]}
              start={{ x: ar ? 1 : 0, y: 0 }}
              end={{ x: ar ? 0 : 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <View style={[styles.rest, focused && styles.restLit]} />
            <View style={styles.center}>
              <Icon size={Math.round(height * 0.32)} color="#fff" strokeWidth={2} />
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
const HEADER_TOP = s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height / 2 - HEADER_H / 2;
const GRID_TOP = s(18);

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingLeft: GRID_START },
  // Pinned on the logo's line; only the tiles under it scroll.
  header: {
    height: HEADER_H,
    justifyContent: "center",
    marginTop: HEADER_TOP,
    marginLeft: Math.max(0, PAGE_TITLE_LEFT - GRID_START),
  },
  tabs: { flexDirection: "row", gap: s(8), marginLeft: s(6) },
  tab: { flexDirection: "row", alignItems: "center", gap: s(8), height: s(42), paddingHorizontal: s(18), borderRadius: radius.button, backgroundColor: "#141414" },
  tabPicked: { backgroundColor: button.selected },
  tabFocused: { backgroundColor: button.focused },
  tabText: { color: colors.textMuted, fontSize: fs(15), fontFamily: font.semiBold, includeFontPadding: false },
  tabTextPicked: { color: "#fff" },
  tabTextFocused: { color: "#000" },
  scroll: { flex: 1 },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: GAP,
    paddingLeft: s(8),
    paddingRight: EDGE,
    paddingTop: GRID_TOP,
    paddingBottom: s(30),
  },
  fill: { flex: 1 },
  tileInner: { flex: 1, borderRadius: RADIUS, overflow: "hidden", backgroundColor: "#111" },
  // A shade over the tiles the remote isn't on.
  rest: { ...StyleSheet.absoluteFill, backgroundColor: "#000", opacity: 0.3 },
  restLit: { opacity: 0 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: s(8) },
  main: {
    marginTop: s(8),
    color: "#fff",
    fontSize: fs(18),
    lineHeight: fs(28),
    textAlign: "center",
    fontFamily: font.extraBold,
    includeFontPadding: false,
    textShadowColor: "rgba(0,0,0,0.45)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
});

// v288: App re-renders on every app-level change (a sidebar list move, a page switch) - memo keeps
// this screen (often mounted but hidden) out of it unless its own props changed.
export default React.memo(SectionsScreen);
