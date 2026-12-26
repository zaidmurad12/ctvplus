import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import type { Episode, Movie, Season } from "../api";
import { Lang, countryName, genreName, pickText } from "../i18n";
import { durationText } from "../playTime";
import { font } from "../theme";
import { s, fs } from "../scale";
import { useContentLang } from "../contentLang";

const GENERIC_EPISODE_TITLE = /^\s*(episode|الحلقة|حلقة)\s*\d*\s*$/i;

// What's playing, shown above the seek bar while the video is paused, over a soft black fade.
// v257: lighter type (it used to be all black/bold weights), a small "paused" label, and it fades +
// rises in on pause and fades + sinks out on resume (it used to vanish in one frame) - it stays
// mounted until the fade-out has finished.
function PlayerPauseInfo({
  visible,
  movie,
  season,
  episode,
  lang,
  bottomOffset,
}: {
  visible: boolean;
  movie: Movie;
  season?: Season;
  episode?: Episode;
  lang: Lang;
  bottomOffset: number;
}) {
  const clang = useContentLang();
  const [mounted, setMounted] = useState(visible);
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (visible) setMounted(true);
  }, [visible]);
  useEffect(() => {
    if (!mounted) return;
    const anim = Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: visible ? 380 : 260,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.quad),
      useNativeDriver: true,
    });
    anim.start(({ finished }) => {
      if (finished && !visible) setMounted(false);
    });
    return () => anim.stop();
  }, [visible, mounted, progress]);
  if (!mounted) return null;

  const ar = lang === "ar";
  const episodeTitle = episode ? pickText(episode.titleAr, episode.titleEn, clang)?.trim() : "";
  const episodeLine = episode
    ? [
        season ? `${ar ? "الموسم" : "Season"} ${season.number}` : "",
        `${ar ? "الحلقة" : "Episode"} ${episode.number}`,
        episodeTitle && !GENERIC_EPISODE_TITLE.test(episodeTitle) ? episodeTitle : "",
      ]
        .filter(Boolean)
        .join("  ·  ")
    : "";
  const facts = [
    movie.year ? String(movie.year) : "",
    durationText(episode?.duration || movie.duration, lang) ?? "",
    movie.genres?.length ? movie.genres.slice(0, 3).map((g) => genreName(g, lang)).join("، ") : "",
    movie.country ? countryName(movie.country, lang) : "",
  ].filter(Boolean);
  const story = pickText(episode?.storyAr || movie.storyAr, episode?.storyEn || movie.storyEn, clang);
  const align = ar ? styles.alignEnd : styles.alignStart;
  const textAlign = { textAlign: ar ? ("right" as const) : ("left" as const) };
  const rise = progress.interpolate({ inputRange: [0, 1], outputRange: [s(18), 0] });

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View style={[styles.fade, { opacity: progress }]}>
        <LinearGradient
          colors={["transparent", "rgba(0,0,0,0.45)", "rgba(0,0,0,0.8)", "rgba(0,0,0,0.92)"]}
          locations={[0, 0.35, 0.7, 1]}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Animated.View style={[styles.content, align, { bottom: bottomOffset, opacity: progress, transform: [{ translateY: rise }] }]}>
        <View style={[styles.pausedRow, ar && styles.rowReverse]}>
          <View style={styles.pausedBars}>
            <View style={styles.pausedBar} />
            <View style={styles.pausedBar} />
          </View>
          <Text style={styles.pausedText}>{ar ? "متوقف مؤقتاً" : "Paused"}</Text>
        </View>
        <Text style={[styles.title, textAlign]} numberOfLines={2}>
          {pickText(movie.titleAr, movie.titleEn, clang)}
        </Text>
        {!!episodeLine && (
          <Text style={[styles.episode, textAlign]} numberOfLines={1}>
            {episodeLine}
          </Text>
        )}
        <View style={[styles.factsRow, ar && styles.factsRowEnd]}>
          {!!movie.ageRating && (
            <View style={styles.ageBadge}>
              <Text style={styles.ageText}>{movie.ageRating}</Text>
            </View>
          )}
          {movie.rating ? (
            <View style={styles.ratingRow}>
              <View style={styles.imdbBadge}>
                <Text style={styles.imdbText}>IMDb</Text>
              </View>
              <Text style={styles.rating}>{movie.rating.toFixed(1)}</Text>
            </View>
          ) : null}
          {facts.map((fact, i) => (
            // One Text per fact: joined into one string, Arabic and Latin facts reorder (bidi).
            <React.Fragment key={i}>
              {(i > 0 || !!movie.ageRating || !!movie.rating) && <View style={styles.factDot} />}
              <Text style={styles.facts}>{fact}</Text>
            </React.Fragment>
          ))}
        </View>
        {!!story && (
          <Text style={[styles.story, textAlign]} numberOfLines={3}>
            {story}
          </Text>
        )}
      </Animated.View>
    </View>
  );
}

export default React.memo(PlayerPauseInfo);

const styles = StyleSheet.create({
  fade: { position: "absolute", left: 0, right: 0, bottom: 0, height: "80%" },
  content: { position: "absolute", left: s(64), right: s(64), gap: s(10) },
  alignEnd: { alignItems: "flex-end" },
  alignStart: { alignItems: "flex-start" },
  rowReverse: { flexDirection: "row-reverse" },
  pausedRow: { flexDirection: "row", alignItems: "center", gap: s(8), marginBottom: s(2) },
  pausedBars: { flexDirection: "row", gap: s(3) },
  pausedBar: { width: s(3), height: s(12), borderRadius: 1, backgroundColor: "rgba(255,255,255,0.7)" },
  pausedText: { color: "rgba(255,255,255,0.7)", fontSize: fs(13), fontFamily: font.regular, letterSpacing: 0.4 },
  title: { color: "#fff", fontSize: fs(38), lineHeight: fs(52), fontFamily: font.bold, maxWidth: "80%" },
  episode: { color: "rgba(255,255,255,0.92)", fontSize: fs(19), lineHeight: fs(28), fontFamily: font.semiBold, maxWidth: "80%" },
  factsRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: s(10) },
  factsRowEnd: { justifyContent: "flex-end" },
  factDot: { width: s(3), height: s(3), borderRadius: s(2), backgroundColor: "rgba(255,255,255,0.45)" },
  facts: { color: "rgba(255,255,255,0.78)", fontSize: fs(15), fontFamily: font.regular },
  ageBadge: { borderWidth: 1, borderColor: "rgba(255,255,255,0.55)", borderRadius: s(4), paddingHorizontal: s(7) },
  ageText: { color: "#fff", fontSize: fs(12.5), fontFamily: font.semiBold },
  ratingRow: { flexDirection: "row", alignItems: "center", gap: s(6) },
  imdbBadge: { backgroundColor: "#F5C518", borderRadius: s(3), paddingHorizontal: s(5) },
  imdbText: { color: "#000", fontSize: fs(11), fontFamily: font.bold },
  rating: { color: "#fff", fontSize: fs(15), fontFamily: font.semiBold },
  story: { color: "rgba(255,255,255,0.72)", fontSize: fs(15.5), lineHeight: fs(27), fontFamily: font.regular, maxWidth: "62%" },
});
