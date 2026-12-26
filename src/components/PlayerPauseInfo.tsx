import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import type { Episode, Movie, Season } from "../api";
import { Lang, countryName, genreName, pickText } from "../i18n";
import { durationText } from "../playTime";
import { episodeName } from "../nextEpisode";
import { blackFade } from "../fades";
import { font } from "../theme";
import { s, fs } from "../scale";
import { useContentLang } from "../contentLang";
import TitleMarks, { hasMarks } from "./TitleMarks";

// What's playing, shown above the seek bar while the video is paused, over a soft black fade: the name,
// the episode, the facts, the story. It fades + rises in on pause, fades + sinks out on resume, and stays
// mounted until that fade-out has finished. v308: no "paused" label, the boxless marks (see TitleMarks)
// and a fade without steps - the layout is the owner's to keep (a version with the poster was turned down).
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
  const name = episode ? episodeName(episode, clang) : "";
  const episodeLine = episode
    ? [season ? `${ar ? "الموسم" : "Season"} ${season.number}` : "", `${ar ? "الحلقة" : "Episode"} ${episode.number}`, name].filter(Boolean)
    : [];
  const facts = [
    movie.year ? String(movie.year) : "",
    durationText(episode?.duration || movie.duration, lang) ?? "",
    ...(movie.genres ?? []).slice(0, 3).map((g) => genreName(g, lang)),
    movie.country ? countryName(movie.country, lang) : "",
  ].filter(Boolean);
  const story = pickText(episode?.storyAr || movie.storyAr, episode?.storyEn || movie.storyEn, clang);
  const textAlign = { textAlign: ar ? ("right" as const) : ("left" as const) };
  const rise = progress.interpolate({ inputRange: [0, 1], outputRange: [s(18), 0] });

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: progress }]}>
        <LinearGradient colors={FOOT.colors} locations={FOOT.locations} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View
        style={[styles.content, ar ? styles.alignEnd : styles.alignStart, { bottom: bottomOffset + s(4), opacity: progress, transform: [{ translateY: rise }] }]}
      >
        <Text style={[styles.title, textAlign]} numberOfLines={2}>
          {pickText(movie.titleAr, movie.titleEn, clang)}
        </Text>
        {episodeLine.length > 0 && (
          <Text style={[styles.episode, textAlign]} numberOfLines={1}>
            {episodeLine.join("  ·  ")}
          </Text>
        )}
        <View style={[styles.factsRow, ar && styles.rowReverse]}>
          <TitleMarks movie={movie} lang={lang} size={15} reverse={ar} />
          {facts.map((fact, i) => (
            // One Text per fact: joined into one string, Arabic and Latin facts reorder (bidi).
            <React.Fragment key={i}>
              {(i > 0 || hasMarks(movie)) && <View style={styles.dot} />}
              <Text style={styles.fact}>{fact}</Text>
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

const FOOT = blackFade(0, 0.92, 0.22, 0.85);

const styles = StyleSheet.create({
  content: { position: "absolute", left: s(48), right: s(48), gap: s(8) },
  rowReverse: { flexDirection: "row-reverse" },
  alignEnd: { alignItems: "flex-end" },
  alignStart: { alignItems: "flex-start" },
  title: { color: "#fff", fontSize: fs(38), lineHeight: fs(54), fontFamily: font.bold, includeFontPadding: false, maxWidth: "80%" },
  episode: { color: "rgba(255,255,255,0.92)", fontSize: fs(19), lineHeight: fs(30), fontFamily: font.semiBold, includeFontPadding: false, maxWidth: "80%" },
  factsRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: s(10) },
  dot: { width: s(3), height: s(3), borderRadius: s(2), backgroundColor: "rgba(255,255,255,0.45)" },
  fact: { color: "rgba(255,255,255,0.82)", fontSize: fs(15), lineHeight: fs(25), fontFamily: font.regular, includeFontPadding: false },
  story: { color: "rgba(255,255,255,0.76)", fontSize: fs(15.5), lineHeight: fs(27), fontFamily: font.regular, maxWidth: "62%" },
});
