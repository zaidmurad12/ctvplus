import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, Image, ScrollView, StyleSheet, findNodeHandle, NativeModules } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { Plus, History, Play, Pencil, Check, X } from "lucide-react-native";
import type { Movie } from "../api";
import { posterUrl } from "../api";
import LogoImage from "../components/LogoImage";
import OpenCardRow, { useOpenCell } from "../components/OpenCardRow";
import Focusable from "../components/Focusable";
import FocusRing from "../components/FocusRing";
import { CARD_WIDTH_FILL } from "../gridLayout";
import { button, colors, font, radius, spacing, SIDEBAR_LOGO } from "../theme";
import PageTitle from "../components/PageTitle";
import { s, fs } from "../scale";
import { Lang, pickText, t } from "../i18n";
import { loadWatchProgressMap, type WatchProgressEntry } from "../watchProgress";
import { useSeasonArt } from "../seasonArt";
import { useSidebarHomeHandle, registerLibraryEntry } from "../focusRefs";
import { useContentLang } from "../contentLang";

interface Props {
  lang: Lang;
  watchLater: Movie[];
  history: Movie[];
  // Series id -> "season:episode" last played (App's lastEpisodes).
  lastEpisodes: Record<string, string>;
  // True while the Library is the visible section - progress is re-read each time it opens.
  active: boolean;
  onSelect: (movie: Movie) => void;
  // v259: titles are removed from here (an "Edit" mode), not from the title's own page.
  onRemoveFromHistory: (movieId: string) => void;
  onRemoveFromList: (movie: Movie) => void;
}

interface ContinueItem {
  movie: Movie;
  fraction: number | null;
  remainingMin: number | null;
  season?: number;
  episode?: number;
}

const CONTINUE_W = s(340);

// The library: what you were watching (with how far you got), your favourites, and your history.
function LibraryScreen({ lang, watchLater, history, lastEpisodes, active, onSelect, onRemoveFromHistory, onRemoveFromList }: Props) {
  // Edit mode: pressing a card removes it instead of opening it. Turned off on leaving the page
  // and once there is nothing left to remove.
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!active) setEditing(false);
  }, [active]);
  // Saved by the player (see VideoPlayer's saveWatchProgress): movie id -> position, and
  // "series:<id>" -> the episode reached and the position in it.
  const [progress, setProgress] = useState<Record<string, WatchProgressEntry>>({});
  useEffect(() => {
    if (!active) return;
    // The player's in-memory copy (read from storage only once per app run); copied, since the
    // player keeps writing into that object.
    loadWatchProgressMap().then((map) => setProgress({ ...map }));
  }, [active]);

  const continueItems = useMemo<ContinueItem[]>(() => {
    const out: ContinueItem[] = [];
    for (const movie of history) {
      if (movie.type === "series") {
        const p = progress[`series:${movie.id}`];
        const last = lastEpisodes[movie.id];
        if (!p && !last) continue;
        const [seasonFromLast, episodeFromLast] = (last ?? "").split(":").map((n) => Number(n));
        const fraction = p && p.durationSeconds > 0 ? Math.min(1, p.positionSeconds / p.durationSeconds) : null;
        out.push({
          movie,
          fraction,
          remainingMin: p && p.durationSeconds > 0 ? Math.max(0, Math.round((p.durationSeconds - p.positionSeconds) / 60)) : null,
          season: p?.season ?? (Number.isFinite(seasonFromLast) ? seasonFromLast : undefined),
          episode: p?.episode ?? (Number.isFinite(episodeFromLast) ? episodeFromLast : undefined),
        });
      } else {
        const p = progress[movie.id];
        if (!p || !(p.durationSeconds > 0)) continue;
        out.push({
          movie,
          fraction: Math.min(1, p.positionSeconds / p.durationSeconds),
          remainingMin: Math.max(1, Math.round((p.durationSeconds - p.positionSeconds) / 60)),
        });
      }
      if (out.length >= 20) break;
    }
    return out;
  }, [history, progress, lastEpisodes]);

  // The season each series was left on: from "continue watching", else the last episode played.
  const seasonOf = useMemo(() => {
    const out: Record<string, number> = {};
    for (const movie of watchLater) {
      if (movie.type !== "series") continue;
      const season = Number((lastEpisodes[movie.id] ?? "").split(":")[0]);
      if (season > 0) out[movie.id] = season;
    }
    for (const item of continueItems) if (item.movie.type === "series" && item.season != null && item.season > 0) out[item.movie.id] = item.season;
    return out;
  }, [watchLater, continueItems, lastEpisodes]);
  const seasonArt = useSeasonArt(seasonOf);
  // My List with each series showing its season's poster. The pages opened from here still get the
  // saved title itself (selectSaved), so the season picture never replaces the series' own.
  const listItems = useMemo(
    () => watchLater.map((m) => (seasonArt[m.id]?.poster ? { ...m, poster: seasonArt[m.id].poster } : m)),
    [watchLater, seasonArt]
  );
  const savedById = useMemo(() => new Map(watchLater.map((m) => [m.id, m])), [watchLater]);

  const { openCell, onCardFocus } = useOpenCell();
  // Entering the Library puts focus on its first thing: the first "continue watching" card (or the
  // first favourite when there's nothing to continue) - not wherever Android's guess from the
  // sidebar would land (often the favourites, leaving "continue watching" out of reach).
  const firstContinueRef = useRef<View | null>(null);
  const firstFavouriteRef = useRef<View | null>(null);
  // Explicit UP/DOWN between the two rails (Android's own guess between them wasn't reliable).
  const [continueHandle, setContinueHandle] = useState<number | undefined>(undefined);
  const [favouriteHandle, setFavouriteHandle] = useState<number | undefined>(undefined);
  const setFirstContinue = useCallback((node: View | null) => {
    firstContinueRef.current = node;
    setContinueHandle(node ? findNodeHandle(node) ?? undefined : undefined);
  }, []);
  const setFirstFavourite = useCallback((i: number, node: View | null) => {
    if (i !== 0) return;
    firstFavouriteRef.current = node;
    setFavouriteHandle(node ? findNodeHandle(node) ?? undefined : undefined);
  }, []);
  // On entering - and again once "continue watching" has loaded (it reads saved progress first, so
  // it can appear a moment after the page) - focus goes to its first card.
  const hasContinue = continueItems.length > 0;
  useEffect(() => {
    if (!hasContinue && watchLater.length === 0) setEditing(false);
  }, [hasContinue, watchLater.length]);
  const [editHandle, setEditHandle] = useState<number | undefined>(undefined);
  const setEditNode = useCallback((node: View | null) => {
    setEditHandle(node ? findNodeHandle(node) ?? undefined : undefined);
  }, []);
  // The removed card was the focused view - put focus back on the Edit button (native requestFocus:
  // JS focus() is unreliable on this TV) so the remote is never left with nothing focused.
  const editHandleRef = useRef<number | undefined>(undefined);
  editHandleRef.current = editHandle;
  const refocusEdit = () => {
    setTimeout(() => {
      const tag = editHandleRef.current;
      if (tag != null) NativeModules.KeyEventBridge?.focusView?.(tag);
    }, 80);
  };
  const selectSaved = useCallback((movie: Movie) => onSelect(savedById.get(movie.id) ?? movie), [onSelect, savedById]);
  const removeFromList = useCallback(
    (movie: Movie) => {
      onRemoveFromList(savedById.get(movie.id) ?? movie);
      refocusEdit();
    },
    [onRemoveFromList, savedById]
  );
  const removeContinue = useCallback(
    (movie: Movie) => {
      refocusEdit();
      setProgress((prev) => {
        const next = { ...prev };
        delete next[movie.id];
        delete next[`series:${movie.id}`];
        return next;
      });
      onRemoveFromHistory(movie.id);
    },
    [onRemoveFromHistory]
  );
  // RIGHT from the sidebar lands on the same first card (see registerLibraryEntry).
  useEffect(() => {
    registerLibraryEntry(hasContinue ? firstContinueRef.current : firstFavouriteRef.current);
  }, [hasContinue, continueHandle, favouriteHandle]);
  useEffect(() => {
    if (!active) return;
    const timers = [80, 250, 500].map((ms) =>
      setTimeout(() => ((firstContinueRef.current ?? firstFavouriteRef.current) as any)?.focus?.(), ms)
    );
    return () => timers.forEach(clearTimeout);
  }, [active, hasContinue]);
  // LEFT from the first card of a row goes straight to the sidebar.
  const homeHandle = useSidebarHomeHandle() ?? undefined;
  const ar = lang === "ar";
  return (
    // A fixed page (no vertical scrolling) - the title stays beside the sidebar logo; only the two
    // rails scroll, sideways.
    <View style={[styles.root, styles.content]}>
      <View style={[styles.pageTitleRow, styles.pageTitleRowEdit]}>
        <PageTitle title={t("library", lang)} />
        {(hasContinue || watchLater.length > 0) && (
          <Focusable
            ref={setEditNode}
            onPress={() => setEditing((e) => !e)}
            nextFocusDown={hasContinue ? continueHandle : favouriteHandle}
            nextFocusLeft={homeHandle}
            trapRight
            scaleTo={1}
            focusRadius={radius.button}
            clipFocusOverflow
            style={styles.editTouch}
          >
            {(focused: boolean) => (
              <View style={[styles.editBtn, editing && styles.editBtnOn, focused && styles.editBtnFocused]}>
                {editing ? (
                  <Check size={s(16)} color={focused ? "#000" : "#fff"} strokeWidth={2.6} />
                ) : (
                  <Pencil size={s(15)} color={focused ? "#000" : "#fff"} strokeWidth={2.4} />
                )}
                <Text style={[styles.editText, focused && styles.editTextFocused]}>
                  {editing ? (ar ? "تم" : "Done") : ar ? "تعديل" : "Edit"}
                </Text>
              </View>
            )}
          </Focusable>
        )}
      </View>
      {editing && (
        <Text style={styles.editHint}>
          {ar ? "اضغط على أي عمل لإزالته من المكتبة" : "Press any title to remove it from your library"}
        </Text>
      )}

      {continueItems.length > 0 && (
        <View style={styles.railBlock}>
          <RailTitle title={ar ? "متابعة المشاهدة" : "Continue watching"} count={continueItems.length} />
          <View style={styles.railClip}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.railContent}>
              {continueItems.map((item) => (
                <ContinueCard key={item.movie.id} item={item} backdrop={seasonArt[item.movie.id]?.backdrop} lang={lang} onSelect={editing ? removeContinue : onSelect} editing={editing} upHandle={editHandle} last={item === continueItems[continueItems.length - 1]} leftHandle={item === continueItems[0] ? homeHandle : undefined} setRef={item === continueItems[0] ? setFirstContinue : undefined} downHandle={favouriteHandle} />
              ))}
            </ScrollView>
          </View>
        </View>
      )}

      <Rail
        title={t("favorites", lang)}
        icon="favorites"
        items={listItems}
        emptyLabel={t("emptyWatchLater", lang)}
        emptyHint={ar ? "اضغط زر الإضافة في صفحة أي عمل ليظهر هنا." : "Press the save button on any title's page to add it here."}
        lang={lang}
        onSelect={editing ? removeFromList : selectSaved}
        openCol={openCell && openCell.row === 1 ? openCell.col : null}
        onCardFocus={onCardFocus}
        homeHandle={homeHandle}
        cardRef={setFirstFavourite}
        upHandle={hasContinue ? continueHandle : editHandle}
      />
    </View>
  );
}

function RailTitle({ title, count }: { title: string; count: number }) {
  return (
    <View style={styles.railTitleRow}>
      <View style={styles.railTitleBar} />
      <Text style={styles.railTitle}>{title}</Text>
      {count > 0 && <Text style={styles.railCount}>{count}</Text>}
    </View>
  );
}

const ContinueCard = React.memo(function ContinueCard({
  item,
  lang,
  onSelect,
  backdrop,
  last,
  leftHandle,
  setRef,
  downHandle,
  editing,
  upHandle,
}: {
  editing?: boolean;
  upHandle?: number;
  downHandle?: number;
  setRef?: (node: View | null) => void;
  leftHandle?: number;
  item: ContinueItem;
  lang: Lang;
  onSelect: (movie: Movie) => void;
  // The wide picture of the season reached (series), when known.
  backdrop?: string;
  last?: boolean;
}) {
  const clang = useContentLang();
  const { movie, fraction, remainingMin, season, episode } = item;
  const ar = lang === "ar";
  const where =
    season != null && episode != null ? (ar ? `الموسم ${season} • الحلقة ${episode}` : `Season ${season} • Episode ${episode}`) : null;
  const left =
    fraction != null && fraction >= 0.98
      ? ar ? "شوهدت" : "Watched"
      : remainingMin != null
        ? ar ? `متبقي ${remainingMin} د` : `${remainingMin} min left`
        : null;
  return (
    <Focusable ref={setRef} nextFocusDown={downHandle} nextFocusUp={upHandle} onPress={() => onSelect(movie)} trapRight={last} nextFocusLeft={leftHandle} style={styles.continueCard} scaleTo={1} focusRadius={s(12)}>
      {(focused: boolean) => (
        <View>
          <View style={styles.continueFrame}>
            <FocusRing visible={focused} radius={s(12)} />
            <View style={styles.continueClip}>
              <Image source={{ uri: posterUrl(backdrop || movie.backdrop || movie.poster, "w342") }} style={styles.continueImage} fadeDuration={0} resizeMethod="resize" />
              <LinearGradient
                colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.25)", "rgba(0,0,0,0.85)"]}
                locations={[0, 0.45, 1]}
                style={StyleSheet.absoluteFill}
                pointerEvents="none"
              />
              {editing ? (
                <View style={[styles.continuePlay, styles.removeBadge, focused && styles.removeBadgeFocused]} pointerEvents="none">
                  <X size={s(18)} color="#fff" strokeWidth={3} />
                </View>
              ) : focused ? (
                <View style={styles.continuePlay} pointerEvents="none">
                  <Play size={s(18)} color="#000" fill="#000" />
                </View>
              ) : null}
              <View style={styles.continueInfo} pointerEvents="none">
                {movie.logoUrl || movie.titleLogo ? (
                  <LogoImage uri={posterUrl(movie.logoUrl || movie.titleLogo, "w342")} height={s(34)} maxWidth={s(200)} />
                ) : (
                  <Text numberOfLines={1} style={styles.continueTitle}>{pickText(movie.titleAr, movie.titleEn, clang)}</Text>
                )}
              </View>
              {fraction != null && (
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${Math.max(3, Math.round(fraction * 100))}%` }]} />
                </View>
              )}
            </View>
          </View>
          <View style={styles.continueMetaRow}>
            {!!where && <Text numberOfLines={1} style={[styles.continueWhere, focused && styles.textFocused]}>{where}</Text>}
            {!!where && !!left && <View style={styles.metaDot} />}
            {!!left && <Text numberOfLines={1} style={styles.continueLeft}>{left}</Text>}
          </View>
        </View>
      )}
    </Focusable>
  );
});

function Rail({
  title,
  icon,
  items,
  emptyLabel,
  emptyHint,
  lang,
  onSelect,
  openCol,
  onCardFocus,
  homeHandle,
  cardRef,
  upHandle,
}: {
  upHandle?: number;
  cardRef?: (index: number, node: View | null) => void;
  homeHandle?: number;
  openCol: number | null;
  onCardFocus: (row: number, col: number, focused: boolean) => void;
  title: string;
  icon: "favorites" | "history";
  items: Movie[];
  emptyLabel: string;
  emptyHint: string;
  lang: Lang;
  onSelect: (movie: Movie) => void;
}) {
  const Icon = icon === "favorites" ? Plus : History;
  return (
    <View style={styles.railBlock}>
      <RailTitle title={title} count={items.length} />
      {items.length === 0 ? (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <Icon size={s(20)} color={colors.textMuted} strokeWidth={1.8} />
          </View>
          <View style={styles.emptyTextCol}>
            <Text style={styles.emptyText}>{emptyLabel}</Text>
            <Text style={styles.emptyHint}>{emptyHint}</Text>
          </View>
        </View>
      ) : (
        <View style={styles.railClip}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.railContent}>
            <OpenCardRow
              items={items}
              row={1}
              openCol={openCol}
              onCardFocus={onCardFocus}
              cardWidth={CARD_WIDTH_FILL}
              originX={spacing.contentStart - spacing.sidebarWidth}
              originY={s(16)}
              firstCardLeft={homeHandle}
              firstCardUp={upHandle}
              cardRef={cardRef}
              lang={lang}
              onSelect={onSelect}
            />
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const CONTENT_PADDING_TOP = s(30);
const PAGE_TITLE_ROW_H = fs(19) * 1.8;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingTop: CONTENT_PADDING_TOP, paddingBottom: s(48) },
  pageTitleRow: {
    height: PAGE_TITLE_ROW_H,
    marginTop: s(SIDEBAR_LOGO.top) + SIDEBAR_LOGO.height / 2 - PAGE_TITLE_ROW_H / 2 - CONTENT_PADDING_TOP,
    marginBottom: s(16),
    justifyContent: "center",
  },
  pageTitleRowEdit: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingRight: s(40) },
  editTouch: {},
  editBtn: { flexDirection: "row", alignItems: "center", gap: s(8), height: s(40), paddingHorizontal: s(18), borderRadius: radius.button, backgroundColor: button.rest },
  editBtnOn: { backgroundColor: "#e50914" },
  editBtnFocused: { backgroundColor: button.focused },
  editText: { color: "#fff", fontSize: fs(14), fontFamily: font.semiBold, includeFontPadding: false },
  editTextFocused: { color: "#000" },
  editHint: { color: colors.textMuted, fontSize: fs(13), fontFamily: font.regular, marginLeft: spacing.contentStart, marginTop: -s(8), marginBottom: s(8) },
  removeBadge: { backgroundColor: "rgba(229,9,20,0.85)" },
  removeBadgeFocused: { backgroundColor: "#e50914", transform: [{ scale: 1.1 }] },
  railBlock: { marginBottom: s(22) },
  railTitleRow: { flexDirection: "row", alignItems: "center", gap: s(10), marginLeft: spacing.contentStart, marginBottom: s(2) },
  railTitleBar: { width: s(4), height: s(17), borderRadius: 3, backgroundColor: "#fff" },
  railTitle: { color: "#fff", fontSize: fs(17), fontFamily: font.semiBold },
  railCount: {
    color: colors.textMuted,
    fontSize: fs(12),
    fontFamily: font.semiBold,
    backgroundColor: colors.surfaceActive,
    borderRadius: s(10),
    paddingHorizontal: s(8),
    overflow: "hidden",
  },
  railClip: { marginLeft: spacing.sidebarWidth, overflow: "hidden" },
  railContent: { paddingLeft: spacing.contentStart - spacing.sidebarWidth, paddingRight: s(24), paddingVertical: s(16) },
  // Continue watching
  continueCard: { width: CONTINUE_W, marginHorizontal: s(8) },
  continueFrame: { width: "100%", aspectRatio: 16 / 9, borderRadius: s(12), backgroundColor: colors.cardBg },
  continueClip: { flex: 1, borderRadius: s(12), overflow: "hidden" },
  continueImage: { width: "100%", height: "100%" },
  continuePlay: {
    position: "absolute",
    top: s(12),
    right: s(12),
    width: s(36),
    height: s(36),
    borderRadius: s(18),
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  continueInfo: { position: "absolute", left: s(14), right: s(14), bottom: s(16) },
  continueTitle: { color: "#fff", fontSize: fs(20), fontFamily: font.bold, textTransform: "uppercase" },
  progressTrack: { position: "absolute", left: 0, right: 0, bottom: 0, height: s(4), backgroundColor: "rgba(255,255,255,0.22)" },
  progressFill: { height: "100%", backgroundColor: "#fff" },
  continueMetaRow: { flexDirection: "row", alignItems: "center", gap: s(8), marginTop: s(10), paddingHorizontal: s(2) },
  continueWhere: { color: colors.textSecondary, fontSize: fs(13), fontFamily: font.semiBold },
  continueLeft: { color: colors.textMuted, fontSize: fs(12.5), fontFamily: font.regular },
  metaDot: { width: s(3), height: s(3), borderRadius: s(2), backgroundColor: colors.textFaint },
  textFocused: { color: "#fff" },
  // Empty state
  empty: {
    flexDirection: "row",
    alignItems: "center",
    gap: s(14),
    marginLeft: spacing.contentStart,
    marginTop: s(14),
    marginBottom: s(8),
    paddingVertical: s(16),
    paddingHorizontal: s(18),
    borderRadius: s(14),
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: "#1f1f1f",
    alignSelf: "flex-start",
  },
  emptyIcon: {
    width: s(40),
    height: s(40),
    borderRadius: s(20),
    backgroundColor: colors.surfaceActive,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTextCol: { gap: s(2) },
  emptyText: { color: "#fff", fontSize: fs(14), fontFamily: font.semiBold },
  emptyHint: { color: colors.textMuted, fontSize: fs(12.5), fontFamily: font.regular },
});

// v288: App re-renders on every app-level change (a sidebar list move, a page switch) - memo keeps
// this screen (often mounted but hidden) out of it unless its own props changed.
export default React.memo(LibraryScreen);
