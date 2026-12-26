import React from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { Check, Play } from "lucide-react-native";
import type { Episode } from "../api";
import EpisodeArtwork from "./EpisodeArtwork";
import { colors, font } from "../theme";
import { fs, s } from "../scale";
import { Lang, upcomingLabel } from "../i18n";
import { durationText } from "../playTime";

// What an episode's card shows, the same on the series page and in the player (v304): the picture,
// the episode's number in one bottom corner and its length in the other - plain white text over a
// soft shade, no boxes. The name is not on the card: it is shown with the story, under the row, for
// the episode being looked at.
interface Props {
  ep: Episode;
  lang: Lang;
  backdrop?: string;
  poster?: string;
  showImage?: boolean;
  focused: boolean;
  watched: boolean;
  // 0..1 when it was stopped part-way: a white bar along the picture's foot.
  fraction?: number;
  resolving: boolean;
  // The player: the episode on screen now.
  playingNow?: boolean;
}

export default function EpisodeCardFace({ ep, lang, backdrop, poster, showImage = true, focused, watched, fraction, resolving, playingNow = false }: Props) {
  const above = fraction != null && styles.aboveBar;
  return (
    <>
      {showImage && <EpisodeArtwork thumbnail={ep.thumbnail} backdrop={backdrop} poster={poster} />}
      {watched && !focused && !playingNow && <View style={styles.dim} />}
      <LinearGradient colors={SHADE} style={styles.shade} pointerEvents="none" />
      {watched && !playingNow && (
        <View style={styles.watched}>
          <Check size={s(13)} color="#000" strokeWidth={3.5} />
        </View>
      )}
      {!ep.hasPlayableStream && !playingNow && (
        <View style={styles.soon}>
          <Text style={styles.soonText}>{upcomingLabel(ep.airDate, lang) ?? (lang === "ar" ? "قريبًا" : "Coming Soon")}</Text>
        </View>
      )}
      {resolving ? (
        <View style={styles.overlay}>
          <ActivityIndicator color="#fff" />
        </View>
      ) : (
        focused &&
        !playingNow &&
        ep.hasPlayableStream && (
          <View style={styles.overlay}>
            <Play size={s(26)} color="#fff" fill="#fff" />
          </View>
        )
      )}
      {/* Over the focused card's veil, so they stay bright. */}
      <Text allowFontScaling={false} style={[styles.number, above]}>{ep.number}</Text>
      {!!ep.duration && <Text style={[styles.duration, above]}>{durationText(ep.duration, lang)}</Text>}
      {fraction != null && (
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.max(3, Math.min(100, Math.round(fraction * 100)))}%` }]} />
        </View>
      )}
      {playingNow && (
        <View style={styles.now} pointerEvents="none">
          <Play size={s(11)} color="#000" fill="#000" />
          <Text style={styles.nowText}>{lang === "ar" ? "تُعرض الآن" : "Now playing"}</Text>
        </View>
      )}
    </>
  );
}

const SHADE = ["rgba(0,0,0,0)", "rgba(0,0,0,0.78)"];
const LINE = s(40);
const styles = StyleSheet.create({
  dim: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.5)" },
  shade: { position: "absolute", left: 0, right: 0, bottom: 0, height: "50%" },
  number: {
    position: "absolute",
    left: s(13),
    bottom: s(6),
    height: LINE,
    lineHeight: LINE,
    color: "#fff",
    fontSize: fs(34),
    fontFamily: font.black,
    includeFontPadding: false,
    textShadowColor: "rgba(0,0,0,0.55)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 5,
  },
  duration: {
    position: "absolute",
    right: s(13),
    bottom: s(8),
    color: "#fff",
    fontSize: fs(14),
    lineHeight: fs(24),
    fontFamily: font.bold,
    includeFontPadding: false,
    textShadowColor: "rgba(0,0,0,0.55)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  aboveBar: { bottom: s(19) },
  track: { position: "absolute", left: s(13), right: s(13), bottom: s(11), height: s(5), borderRadius: s(3), overflow: "hidden", backgroundColor: "rgba(255,255,255,0.35)" },
  fill: { height: "100%", borderRadius: s(3), backgroundColor: "#fff" },
  // A filled white disc, so the black tick reads over any picture.
  watched: { position: "absolute", top: s(8), right: s(8), width: s(22), height: s(22), borderRadius: s(11), backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  soon: { position: "absolute", top: s(8), left: s(8), backgroundColor: "rgba(0,0,0,0.75)", borderRadius: s(5), paddingHorizontal: s(8), paddingVertical: s(2) },
  soonText: { color: colors.textSecondary, fontSize: fs(11), fontFamily: font.bold },
  overlay: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.3)" },
  now: { position: "absolute", top: s(8), left: s(8), flexDirection: "row", alignItems: "center", gap: s(6), height: s(24), paddingHorizontal: s(9), borderRadius: s(12), backgroundColor: "#fff" },
  nowText: { color: "#000", fontSize: fs(11.5), fontFamily: font.bold, includeFontPadding: false },
});
