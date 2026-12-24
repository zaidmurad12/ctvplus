import React, { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import type { Episode, Movie } from "../api";
import EpisodeArtwork from "./EpisodeArtwork";
import { font } from "../theme";
import { fs, s } from "../scale";
import type { Lang } from "../i18n";
import { clockTime, secondsText } from "../playTime";
import { episodeName } from "../nextEpisode";

// v301: the time, and when what's playing will end - beside the play button, under the seek bar's
// total time. The player re-renders it with its own progress; while paused (when the end keeps moving
// away) it ticks by itself.
export function PlayerClock({ remaining, ticking, series, lang }: { remaining: number | null; ticking: boolean; series: boolean; lang: Lang }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setTick((n) => n + 1), 15000);
    return () => clearInterval(timer);
  }, [ticking]);
  const now = new Date();
  const ends = remaining != null && remaining > 0 ? clockTime(new Date(now.getTime() + remaining * 1000)) : null;
  return (
    <View style={styles.clock} pointerEvents="none">
      <Text style={styles.clockTime}>{clockTime(now)}</Text>
      {!!ends && <Text style={styles.clockEnds}>{lang === "ar" ? `${series ? "تنتهي" : "ينتهي"} في ${ends}` : `Ends at ${ends}`}</Text>}
    </View>
  );
}

export const NEXT_CARD_SECONDS = 20;

// v301: over the last seconds of an episode - the one that follows, counting down to it. Holds no focus:
// the player's own key handling starts it on OK while the controls are hidden (as with "skip intro").
export function NextEpisodeCard({ episode, movie, seconds, busy, showHint, lang, contentLang, bottom }: {
  episode: Episode;
  movie: Movie;
  seconds: number;
  busy: boolean;
  showHint: boolean;
  lang: Lang;
  contentLang: Lang;
  bottom: number;
}) {
  const ar = lang === "ar";
  const name = episodeName(episode, contentLang);
  const align = { textAlign: ar ? ("right" as const) : ("left" as const) };
  return (
    <View style={[styles.card, { bottom }]} pointerEvents="none">
      <View style={styles.cardPicture}>
        <EpisodeArtwork thumbnail={episode.thumbnail} backdrop={movie.backdrop} poster={movie.poster} />
      </View>
      <View style={styles.cardText}>
        <Text style={[styles.cardSmall, align]} numberOfLines={1}>
          {ar ? `الحلقة التالية بعد ${secondsText(seconds, lang)}` : `Next episode in ${secondsText(seconds, lang)}`}
        </Text>
        <Text style={[styles.cardTitle, align]} numberOfLines={1}>
          {name ? `${episode.number}. ${name}` : `${ar ? "الحلقة" : "Episode"} ${episode.number}`}
        </Text>
        {busy ? (
          <ActivityIndicator size="small" color="#000" style={ar ? styles.busyEnd : styles.busyStart} />
        ) : showHint ? (
          <Text style={[styles.cardSmall, align]} numberOfLines={1}>{ar ? "اضغط OK للبدء الآن" : "Press OK to start now"}</Text>
        ) : null}
      </View>
      <View style={[styles.cardBar, { width: `${Math.round((1 - seconds / NEXT_CARD_SECONDS) * 100)}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  clock: { position: "absolute", right: 0, top: 0, bottom: 0, justifyContent: "center", alignItems: "flex-end" },
  clockTime: { color: "#fff", fontSize: fs(18), fontFamily: font.bold, includeFontPadding: false },
  clockEnds: { color: "rgba(255,255,255,0.75)", fontSize: fs(14), fontFamily: font.semiBold, includeFontPadding: false },
  card: { position: "absolute", right: s(48), width: s(440), height: s(124), flexDirection: "row", borderRadius: s(14), overflow: "hidden", backgroundColor: "#fff" },
  cardPicture: { width: s(190), height: "100%", backgroundColor: "#d4d4d8" },
  cardText: { flex: 1, justifyContent: "center", paddingHorizontal: s(16) },
  cardSmall: { color: "#55555c", fontSize: fs(13.5), fontFamily: font.semiBold, includeFontPadding: false },
  cardTitle: { color: "#000", fontSize: fs(19), fontFamily: font.black, includeFontPadding: false },
  busyEnd: { alignSelf: "flex-end" },
  busyStart: { alignSelf: "flex-start" },
  cardBar: { position: "absolute", left: 0, bottom: 0, height: s(5), backgroundColor: "#3f3f46" },
});
