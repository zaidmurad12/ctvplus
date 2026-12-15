import React, { useCallback, useMemo, useRef } from "react";
import { Dimensions, ScrollView, StyleSheet, Text, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import Focusable from "../components/Focusable";
import PageTitle from "../components/PageTitle";
import { colors, font, SIDEBAR_LOGO, PAGE_TITLE_LEFT } from "../theme";
import { GRID_START, GRID_END_PADDING } from "../gridLayout";
import { registerSectionsEntry, useSidebarSectionsHandle } from "../focusRefs";
import { s, fs } from "../scale";
import type { Lang } from "../i18n";
import { genresFor, type Genre, type SectionKind } from "../genres";

// v278: the Sections page - one coloured tile per genre, for films or series (the choice pops out of
// the sidebar's Sections icon, see SectionsWheel). OK on a tile opens that genre (GenreScreen).

const COLUMNS = 4;
const GAP = s(16);
const TILE_H = s(132);

interface Props {
  kind: SectionKind;
  lang: Lang;
  onOpenGenre: (genre: Genre) => void;
  // The focused tile's native tag - App puts focus back on it when the genre page closes.
  onTileFocus: (tag: number) => void;
}

export default function SectionsScreen({ kind, lang, onOpenGenre, onTileFocus }: Props) {
  const genres = useMemo(() => genresFor(kind), [kind]);
  const sidebarHandle = useSidebarSectionsHandle();
  const tileW = Math.floor((Dimensions.get("window").width - GRID_START - GRID_END_PADDING - s(8) - GAP * (COLUMNS - 1)) / COLUMNS);
  const scrollRef = useRef<any>(null);
  const onRowFocus = useCallback((row: number, tag: number) => {
    onTileFocus(tag);
    scrollRef.current?.scrollTo({ y: Math.max(0, row * (TILE_H + GAP) - GAP), animated: true });
  }, [onTileFocus]);

  const ar = lang === "ar";
  const title = kind === "movie" ? (ar ? "تصنيفات الأفلام" : "Film genres") : ar ? "تصنيفات المسلسلات" : "Series genres";

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <PageTitle title={title} offsetLeft={GRID_START} />
      </View>
      <ScrollView ref={scrollRef} contentContainerStyle={styles.grid} showsVerticalScrollIndicator={false}>
        {genres.map((g, i) => (
          <GenreTile
            key={`${kind}-${g.key}`}
            genre={g}
            lang={lang}
            width={tileW}
            first={i === 0}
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
  first,
  leftHandle,
  onFocusRow,
  onPress,
}: {
  genre: Genre;
  lang: Lang;
  width: number;
  first: boolean;
  leftHandle?: number;
  onFocusRow: (tag: number) => void;
  onPress: () => void;
}) {
  const { Icon } = genre;
  const main = lang === "ar" ? genre.ar : genre.en;
  const sub = lang === "ar" ? genre.en.toUpperCase() : genre.ar;
  return (
    <Focusable
      ref={first ? registerSectionsEntry : undefined}
      scaleTo={1.04}
      onPress={onPress}
      onFocus={(e: any) => onFocusRow(e?.nativeEvent?.target)}
      nextFocusLeft={leftHandle}
      style={[styles.tile, { width }]}
      focusRadius={s(16)}
      clipFocusOverflow
    >
      {(focused: boolean) => (
        <View style={styles.tileInner}>
          <LinearGradient colors={[genre.mid, genre.deep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          {/* A soft glow from the top-right corner. */}
          <LinearGradient
            colors={[`${genre.glow}88`, `${genre.glow}00`]}
            start={{ x: 1, y: 0 }}
            end={{ x: 0.35, y: 0.75 }}
            style={StyleSheet.absoluteFill}
          />
          {/* The genre's icon again, big and faint, behind everything. */}
          <View style={styles.bigIcon}>
            <Icon size={s(118)} color="#fff" strokeWidth={1.4} />
          </View>
          <LinearGradient colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.38)"]} style={styles.bottomShade} />
          <View style={[styles.badge, { backgroundColor: `${genre.glow}40` }]}>
            <Icon size={s(22)} color="#fff" strokeWidth={2.2} />
          </View>
          <View style={styles.names}>
            <Text style={styles.sub} numberOfLines={1}>
              {sub}
            </Text>
            <Text style={styles.main} numberOfLines={1}>
              {main}
            </Text>
          </View>
          {/* The focus ring - always there, only its colour changes. */}
          <View style={[styles.ring, { borderColor: focused ? "#fff" : "rgba(255,255,255,0.08)" }]} />
        </View>
      )}
    </Focusable>
  );
});

const HEADER_H = s(64);

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingLeft: GRID_START },
  header: {
    height: HEADER_H,
    justifyContent: "center",
    marginTop: s(14) + s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height / 2 - HEADER_H / 2,
    marginLeft: Math.max(0, PAGE_TITLE_LEFT - GRID_START),
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: GAP,
    paddingLeft: s(4),
    paddingRight: GRID_END_PADDING,
    paddingTop: s(12),
    paddingBottom: s(48),
  },
  tile: { height: TILE_H, borderRadius: s(16) },
  tileInner: { flex: 1, borderRadius: s(16), overflow: "hidden", backgroundColor: "#111" },
  bigIcon: { position: "absolute", left: -s(18), top: -s(16), opacity: 0.16, transform: [{ rotate: "-14deg" }] },
  bottomShade: { position: "absolute", left: 0, right: 0, bottom: 0, height: "60%" },
  badge: {
    position: "absolute",
    top: s(14),
    right: s(14),
    width: s(44),
    height: s(44),
    borderRadius: s(13),
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
    alignItems: "center",
    justifyContent: "center",
  },
  names: { position: "absolute", right: s(16), bottom: s(13), left: s(16), alignItems: "flex-end" },
  sub: { color: "rgba(255,255,255,0.72)", fontSize: fs(10), fontFamily: font.bold, letterSpacing: 1.6, includeFontPadding: false, marginBottom: s(3) },
  main: { color: "#fff", fontSize: fs(22), fontFamily: font.extraBold, includeFontPadding: false },
  ring: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, borderRadius: s(16), borderWidth: s(3) },
});
