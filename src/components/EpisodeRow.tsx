import React, { useEffect, useRef, useState } from "react";
import { View, Text, ScrollView, ActivityIndicator, Pressable, StyleSheet, Animated, useWindowDimensions } from "react-native";
import { Check, Play } from "lucide-react-native";
import type { Episode, Season } from "../api";
import EpisodeArtwork from "./EpisodeArtwork";
import FocusRing from "./FocusRing";
import { button, colors, font, radius } from "../theme";
import { seasonLabel } from "../seasonLabel";
import { numberedEpisodeName, watchedCountText } from "../nextEpisode";
import { durationText } from "../playTime";
import { loadWatchProgressMap, type WatchProgressEntry } from "../watchProgress";
import { s, fs } from "../scale";
import { Lang, formatDate, pickText, upcomingLabel } from "../i18n";
import { useContentLang } from "../contentLang";

// v302: the season tabs above the cards (left/right switches season), or the cards.
export type EpisodeRowZone = "cards" | "seasons";

interface Props {
  season: Season;
  // Every season of the show: the tabs above the cards.
  seasons: Season[];
  // The highlighted tab (index into `seasons`) - the season shown follows it a moment later.
  seasonPickIndex: number;
  backdrop?: string;
  poster?: string;
  // Which card is highlighted - driven entirely by the parent's own JS state (VideoPlayer's
  // dpadNavActive-routed left/right, same philosophy as the player's other three controls), not
  // real Android focus. There is nothing else in this row for Android's own focus engine to find
  // at all - see the screen-level comment on why that's deliberate.
  activeIndex: number;
  // Where the D-pad is inside the row (see VideoPlayer's onNavKey).
  focusZone: EpisodeRowZone;
  // Fades with the rest of the player's bars (see barsHidden) while open, and unmounts outright
  // on close (select/back) - see VideoPlayerScreen's own closeEpisodeRow.
  hidden: boolean;
  currentEpisodeId?: string;
  resolvingEpisodeId: string | null;
  isEpisodeWatched: (seasonNumber: number, episodeNumber: number) => boolean;
  lang: Lang;
  onSelectEpisode: (episode: Episode) => void;
  // Reports this row's own rendered height once measured, so VideoPlayerScreen can size the
  // shared dark scrim to match instead of guessing a fixed value.
  onHeightChange?: (height: number) => void;
}

const CARD_WIDTH = 286;
const CARD_GAP = 14;
// Widened (was 24) - a focused card's own border had nowhere to grow into right at either edge
// of this row, reading as the highlight getting clipped there (the same fix already applied to
// MovieDetailsScreen's own season/episode/cast rows, which don't share this component).
const LIST_PADDING = 36;
// How far the incoming season's content starts offset (then animates to 0) when switching
// seasons - large enough to read as a deliberate slide, not just a fade.
const SEASON_SLIDE_DISTANCE = 36;
// Only the cards around the highlighted one are built - a long season has hundreds, and building
// them all is what made opening the row and switching seasons slow.
const WINDOW_BEFORE = 6;
const WINDOW_AFTER = 8;

const EpisodeCard = React.memo(function EpisodeCard({
  ep,
  left,
  backdrop,
  poster,
  isActive,
  isPlayingNow,
  watched,
  fraction,
  resolving,
  lang,
  onSelect,
}: {
  // How far it got, when stopped part-way (a white bar along the picture's foot).
  fraction?: number;
  ep: Episode;
  left: number;
  backdrop?: string;
  poster?: string;
  isActive: boolean;
  isPlayingNow: boolean;
  watched: boolean;
  resolving: boolean;
  lang: Lang;
  onSelect: (episode: Episode) => void;
}) {
  const name = numberedEpisodeName(ep, useContentLang(), lang);
  return (
    <Pressable style={[styles.cardSlot, { left }]} onPress={() => onSelect(ep)}>
      <View style={styles.frame}>
        <FocusRing visible={isActive} radius={s(10)} />
        <View style={styles.thumbBox}>
          <EpisodeArtwork thumbnail={ep.thumbnail} backdrop={backdrop} poster={poster} />
          {watched && !isActive && !isPlayingNow && <View style={styles.dim} />}
          {watched && !isPlayingNow && (
            <View style={styles.watchedBadge}>
              <Check size={s(13)} color="#000" strokeWidth={3.5} />
            </View>
          )}
          {fraction != null && (
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${Math.max(3, Math.min(100, Math.round(fraction * 100)))}%` }]} />
            </View>
          )}
          {!!ep.duration && (
            <View style={[styles.durationBadge, fraction != null && styles.durationAboveBar]}>
              <Text style={styles.durationText}>{durationText(ep.duration, lang)}</Text>
            </View>
          )}
          {!ep.hasPlayableStream && (
            <View style={styles.comingSoonBadge}>
              <Text style={styles.comingSoonText}>{upcomingLabel(ep.airDate, lang) ?? (lang === "ar" ? "قريبًا" : "Coming Soon")}</Text>
            </View>
          )}
          {/* Keyed off which episode is actually resolving, not the highlighted one: a tapped card
              isn't necessarily the D-pad-highlighted one. */}
          {resolving ? (
            <View style={styles.playOverlay}>
              <ActivityIndicator color="#fff" />
            </View>
          ) : (
            !isPlayingNow &&
            isActive &&
            ep.hasPlayableStream && (
              <View style={styles.playOverlay}>
                <Play size={s(26)} color="#fff" fill="#fff" />
              </View>
            )
          )}
          {isPlayingNow && (
            <View style={styles.nowPill} pointerEvents="none">
              <Play size={s(11)} color="#000" fill="#000" />
              <Text style={styles.nowText}>{lang === "ar" ? "تُعرض الآن" : "Now playing"}</Text>
            </View>
          )}
        </View>
      </View>
      <View style={styles.line}>
        <Text numberOfLines={1} style={[styles.name, (isActive || isPlayingNow) && styles.nameLit]}>
          {name}
        </Text>
      </View>
    </Pressable>
  );
});

// One season at a time, replaced wholesale when the viewer picks another with the season button
// above the cards. The darkening behind this is drawn centrally by VideoPlayerScreen (see its own
// bottomScrim comment). Wrapped in React.memo below: nothing about the list changes on the
// player's own periodic re-renders.
function EpisodeRow({
  season,
  seasons,
  seasonPickIndex,
  backdrop,
  poster,
  activeIndex,
  focusZone,
  hidden,
  currentEpisodeId,
  resolvingEpisodeId,
  isEpisodeWatched,
  lang,
  onSelectEpisode,
  onHeightChange,
}: Props) {
  const clang = useContentLang();
  // Read once as the row opens: where each episode was stopped.
  const [progress, setProgress] = useState<Record<string, WatchProgressEntry>>({});
  useEffect(() => {
    let alive = true;
    loadWatchProgressMap().then((map) => alive && setProgress({ ...map }));
    return () => {
      alive = false;
    };
  }, []);
  // The highlighted tab is kept in view when the seasons are wider than the screen.
  const tabsRef = useRef<any>(null);
  const tabX = useRef<number[]>([]);
  useEffect(() => {
    tabsRef.current?.scrollTo({ x: Math.max(0, (tabX.current[seasonPickIndex] ?? 0) - viewportWidth / 3), animated: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follows the tab only
  }, [seasonPickIndex]);
  const scrollRef = useRef<any>(null);
  const scrollXRef = useRef(0);
  const previousSeasonIdRef = useRef(season.id);
  const { width: viewportWidth } = useWindowDimensions();

  useEffect(() => {
    if (previousSeasonIdRef.current !== season.id) {
      previousSeasonIdRef.current = season.id;
      scrollXRef.current = 0;
      scrollRef.current?.scrollTo({ x: 0, animated: false });
      return;
    }

    const cardLeft = s(LIST_PADDING) + activeIndex * (s(CARD_WIDTH) + s(CARD_GAP));
    const cardRight = cardLeft + s(CARD_WIDTH);
    const visibleLeft = scrollXRef.current + s(LIST_PADDING);
    const visibleRight = scrollXRef.current + viewportWidth - s(LIST_PADDING);
    let nextX = scrollXRef.current;
    if (cardLeft < visibleLeft) nextX = Math.max(0, cardLeft - s(LIST_PADDING));
    else if (cardRight > visibleRight) nextX = cardRight - viewportWidth + s(LIST_PADDING);

    // Keep focus movement inside the visible cards free of scroll animation. Only scroll at the
    // row edges, so held D-pad input doesn't queue a separate full-card animation per press.
    if (nextX !== scrollXRef.current) {
      scrollXRef.current = nextX;
      scrollRef.current?.scrollTo({ x: nextX, animated: true });
    }
  }, [activeIndex, season.id, viewportWidth]);

  // Slides the whole card row in from below (moving to a later/"down" season) or from above
  // (moving to an earlier/"up" one) instead of just hard-cutting to the new season's cards -
  // requested as a smooth, directional transition between seasons.
  const slideAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const prevSeasonNumberRef = useRef(season.number);
  useEffect(() => {
    const prev = prevSeasonNumberRef.current;
    prevSeasonNumberRef.current = season.number;
    if (prev === season.number) return;
    const direction = season.number > prev ? 1 : -1;
    slideAnim.setValue(direction * s(SEASON_SLIDE_DISTANCE));
    fadeAnim.setValue(0.3);
    Animated.parallel([
      Animated.timing(slideAnim, { toValue: 0, duration: 280, useNativeDriver: true }),
      Animated.timing(fadeAnim, { toValue: 1, duration: 220, useNativeDriver: true }),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [season.number]);

  const count = season.episodes.length;
  const shownEpisode = season.episodes[Math.min(Math.max(activeIndex, 0), Math.max(count - 1, 0))];
  const shownDate = shownEpisode?.airDate ? formatDate(shownEpisode.airDate, lang) : null;
  const shownStory = shownEpisode ? pickText(shownEpisode.storyAr, shownEpisode.storyEn, clang) : "";
  const watchedCount = season.episodes.filter((ep) => isEpisodeWatched(season.number, ep.number) && !progress[ep.id]).length;
  const step = s(CARD_WIDTH) + s(CARD_GAP);
  const windowStart = Math.max(0, activeIndex - WINDOW_BEFORE);
  const windowEnd = Math.min(count, activeIndex + WINDOW_AFTER + 1);

  return (
    <View
      style={[styles.wrap, hidden && styles.hiddenWrap]}
      pointerEvents={hidden ? "none" : "box-none"}
      onLayout={(e) => onHeightChange?.(e.nativeEvent.layout.height)}
    >
      <View style={styles.tabsRow} pointerEvents="none">
        {seasons.length > 1 ? (
          <ScrollView ref={tabsRef} horizontal scrollEnabled={false} showsHorizontalScrollIndicator={false} style={styles.tabsScroll} contentContainerStyle={styles.tabs}>
            {seasons.map((item, i) => {
              const picked = i === seasonPickIndex;
              const lit = picked && focusZone === "seasons";
              return (
                <View key={item.id} onLayout={(e) => (tabX.current[i] = e.nativeEvent.layout.x)} style={[styles.tab, picked && styles.tabPicked, lit && styles.tabLit]}>
                  <Text style={[styles.tabText, picked && styles.tabTextPicked, lit && styles.tabTextLit]}>{seasonLabel(item, lang)}</Text>
                </View>
              );
            })}
          </ScrollView>
        ) : (
          <Text style={styles.onlySeason}>{seasonLabel(season, lang)}</Text>
        )}
        {count > 0 && <Text style={styles.watchedCount}>{watchedCountText(watchedCount, count, lang)}</Text>}
      </View>
      <Animated.View style={{ transform: [{ translateY: slideAnim }], opacity: fadeAnim }}>
        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          scrollEnabled={false}
          contentContainerStyle={styles.list}
        >
          <View style={[styles.track, { width: Math.max(0, count * step - s(CARD_GAP)) }]}>
            {season.episodes.slice(windowStart, windowEnd).map((ep, offset) => {
              const i = windowStart + offset;
              return (
                <EpisodeCard
                  key={ep.id}
                  ep={ep}
                  left={i * step}
                  backdrop={backdrop}
                  poster={poster}
                  isActive={i === activeIndex && focusZone === "cards"}
                  isPlayingNow={ep.id === currentEpisodeId}
                  watched={isEpisodeWatched(season.number, ep.number) && !progress[ep.id]}
                  fraction={progress[ep.id]?.durationSeconds > 0 ? progress[ep.id].positionSeconds / progress[ep.id].durationSeconds : undefined}
                  resolving={resolvingEpisodeId === ep.id}
                  lang={lang}
                  onSelect={onSelectEpisode}
                />
              );
            })}
          </View>
        </ScrollView>
      </Animated.View>

      {/* The highlighted episode's name, release date and story. A fixed height, so moving between episodes with short and
          long ones never shifts the cards. */}
      <View style={styles.infoBlock} pointerEvents="none">
        {!!shownEpisode && (
          <View style={styles.infoHead}>
            <Text numberOfLines={1} style={styles.infoTitle}>{numberedEpisodeName(shownEpisode, clang, lang)}</Text>
            {!!shownDate && <View style={styles.infoDot} />}
            {!!shownDate && <Text style={styles.infoDate}>{shownDate}</Text>}
          </View>
        )}
        {!!shownStory && (
          <Text numberOfLines={2} style={styles.infoStory}>
            {shownStory}
          </Text>
        )}
      </View>
    </View>
  );
}

export default React.memo(EpisodeRow);

const thumbHeight = Math.round((s(CARD_WIDTH) * 9) / 16);
const LINE_HEIGHT = fs(24);
const LINE_GAP = s(9);

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, bottom: s(22), paddingBottom: s(18), paddingTop: s(28) },
  hiddenWrap: { opacity: 0 },
  tabsRow: { flexDirection: "row", alignItems: "center", gap: s(16), height: s(42), marginHorizontal: s(LIST_PADDING), marginBottom: s(4) },
  tabsScroll: { flexGrow: 0, flexShrink: 1 },
  tabs: { gap: s(8), alignItems: "center" },
  tab: { height: s(42), paddingHorizontal: s(18), borderRadius: radius.button, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.001)" },
  tabPicked: { backgroundColor: button.rest },
  tabLit: { backgroundColor: button.focused },
  tabText: { color: colors.textMuted, fontSize: fs(15), fontFamily: font.bold, includeFontPadding: false },
  tabTextPicked: { color: "#fff" },
  tabTextLit: { color: "#000" },
  onlySeason: { color: "#fff", fontSize: fs(16), fontFamily: font.bold, includeFontPadding: false },
  watchedCount: { color: colors.textMuted, fontSize: fs(13), fontFamily: font.semiBold, includeFontPadding: false },
  infoBlock: { marginTop: s(2), marginHorizontal: s(LIST_PADDING), maxWidth: "72%", height: fs(30) + 2 * fs(23), overflow: "hidden" },
  infoHead: { flexDirection: "row", alignItems: "center", gap: s(10), height: fs(30) },
  infoTitle: { flexShrink: 1, color: "#fff", fontSize: fs(18), lineHeight: fs(30), fontFamily: font.bold },
  infoDot: { width: s(4), height: s(4), borderRadius: s(2), backgroundColor: colors.textMuted },
  infoDate: { color: colors.textMuted, fontSize: fs(14), lineHeight: fs(30), fontFamily: font.semiBold },
  infoStory: { color: colors.textSecondary, fontSize: fs(14.5), lineHeight: fs(23), fontFamily: font.semiBold },
  // Vertical room so the highlight ring outside the card isn't clipped by the scroll view.
  list: { paddingHorizontal: s(LIST_PADDING), paddingVertical: s(12) },
  track: { height: thumbHeight + LINE_GAP + LINE_HEIGHT },
  cardSlot: { position: "absolute", top: 0, width: s(CARD_WIDTH) },
  frame: { width: s(CARD_WIDTH), height: thumbHeight, borderRadius: s(10), backgroundColor: "#000" },
  thumbBox: { flex: 1, borderRadius: s(10), overflow: "hidden", backgroundColor: "#000" },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.5)" },
  watchedBadge: {
    position: "absolute",
    top: s(6),
    right: s(6),
    width: s(22),
    height: s(22),
    borderRadius: s(11),
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  progressTrack: { position: "absolute", left: s(12), right: s(12), bottom: s(11), height: s(5), borderRadius: s(3), overflow: "hidden", backgroundColor: "rgba(255,255,255,0.35)" },
  progressFill: { height: "100%", borderRadius: s(3), backgroundColor: "#fff" },
  line: { flexDirection: "row", alignItems: "center", gap: s(10), marginTop: LINE_GAP, paddingHorizontal: s(3) },
  name: { flex: 1, color: colors.textSecondary, fontSize: fs(14), lineHeight: LINE_HEIGHT, fontFamily: font.bold, textAlign: "left" },
  nameLit: { color: "#fff" },
  // How long it is, on the picture's corner - above the progress bar when there is one.
  durationBadge: { position: "absolute", bottom: s(6), right: s(6), backgroundColor: "rgba(0,0,0,0.75)", borderRadius: 4, paddingHorizontal: s(6), paddingVertical: s(2) },
  durationAboveBar: { bottom: s(22) },
  durationText: { color: "#fff", fontSize: fs(12.5), fontFamily: font.bold },
  comingSoonBadge: {
    position: "absolute",
    left: s(6),
    bottom: s(6),
    backgroundColor: "rgba(0,0,0,0.75)",
    borderRadius: 4,
    paddingHorizontal: s(6),
    paddingVertical: s(2),
  },
  comingSoonText: { color: colors.textSecondary, fontSize: fs(10), fontFamily: font.bold },
  playOverlay: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.35)" },
  // The episode playing now.
  nowPill: {
    position: "absolute",
    top: s(8),
    left: s(8),
    flexDirection: "row",
    alignItems: "center",
    gap: s(6),
    height: s(24),
    paddingHorizontal: s(9),
    borderRadius: s(12),
    backgroundColor: "#fff",
  },
  nowText: { color: "#000", fontSize: fs(11.5), fontFamily: font.bold, includeFontPadding: false },
});
