import React from "react";
import { StyleSheet, Text, View } from "react-native";
import type { Movie } from "../api";
import { posterUrl } from "../api";
import ComingSoonBadge from "./ComingSoonBadge";
import LogoImage from "./LogoImage";
import { colors, font } from "../theme";
import { s, fs } from "../scale";
import { Lang, genreName, pickText, seasonCountLabel, t } from "../i18n";
import { useContentLang } from "../contentLang";
import { durationText } from "../playTime";

// A title's logo (or name), facts and story over its wide picture - Home's slider and the spotlight
// above the rows (see Spotlight) show the very same block, so going from one to the other reads as
// one place.
export default function TitleInfo({ movie, lang, logoHeight, storyLines = 2 }: { movie: Movie; lang: Lang; logoHeight: number; storyLines?: number }) {
  const clang = useContentLang();
  const facts = [
    movie.type === "series" ? (movie.seasonCount ? seasonCountLabel(movie.seasonCount, lang) : t("series", lang)) : t("movies", lang),
    movie.year,
    durationText(movie.duration, lang),
    ...(movie.genres ?? []).slice(0, 2).map((g) => genreName(g, lang)),
  ].filter(Boolean) as Array<string | number>;
  const story = pickText(movie.storyAr, movie.storyEn, clang);
  const logo = movie.logoUrl || movie.titleLogo;
  return (
    <View style={styles.root}>
      {/* Only the trailer is out yet (the sources list it as "... - قريباً"). */}
      {!!movie.comingSoon && <ComingSoonBadge lang={lang} variant="large" />}
      {logo ? (
        <LogoImage uri={posterUrl(logo, "w780")} height={logoHeight} maxWidth={logoHeight * 4} />
      ) : (
        <Text style={[styles.title, { fontSize: Math.round(logoHeight * 0.48), lineHeight: Math.round(logoHeight * 0.6) }]} numberOfLines={2}>
          {pickText(movie.titleAr, movie.titleEn, clang)}
        </Text>
      )}
      <View style={styles.metaRow}>
        {facts.map((fact, i) => (
          // One Text per fact: joined into one string, Arabic and Latin facts reorder each other (bidi).
          <React.Fragment key={i}>
            {i > 0 && <View style={styles.metaDot} />}
            <Text style={styles.metaText} numberOfLines={1}>
              {String(fact)}
            </Text>
          </React.Fragment>
        ))}
        {!!movie.rating && (
          <>
            <View style={styles.metaDot} />
            <View style={styles.imdb}>
              <Text style={styles.imdbText}>IMDb</Text>
            </View>
            <Text style={styles.rating}>{movie.rating.toFixed(1)}</Text>
          </>
        )}
      </View>
      {!!story && (
        <Text style={styles.story} numberOfLines={storyLines}>
          {story}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: s(12) },
  title: {
    color: "#fff",
    fontFamily: font.black,
    textTransform: "uppercase",
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowOffset: { width: 0, height: 3 },
    textShadowRadius: 10,
  },
  metaRow: { flexDirection: "row", alignItems: "center", gap: s(10), marginTop: s(4) },
  metaText: { color: "rgba(255,255,255,0.85)", fontSize: fs(16), fontFamily: font.semiBold },
  metaDot: { width: s(4), height: s(4), borderRadius: s(2), backgroundColor: "rgba(255,255,255,0.5)" },
  imdb: { backgroundColor: colors.imdbYellow, borderRadius: 4, paddingHorizontal: s(6), paddingVertical: 1 },
  imdbText: { color: "#000", fontSize: fs(11), fontFamily: font.black },
  rating: { color: "#fff", fontSize: fs(16), fontFamily: font.black },
  story: { color: "rgba(255,255,255,0.8)", fontSize: fs(16), lineHeight: fs(27), fontFamily: font.regular },
});
