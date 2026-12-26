import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Animated, Dimensions, Easing, StyleSheet, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import type { Movie } from "../api";
import { posterUrl } from "../api";
import CrossfadeImage from "./CrossfadeImage";
import TitleInfo from "./TitleInfo";
import type { ResumeInfo } from "./MovieCard";
import { SIDE_FADE, SIDE_FADE_AT, BOTTOM_FADE, BOTTOM_FADE_AT } from "../fades";
import { s } from "../scale";
import type { Lang } from "../i18n";

// v304: the title focus is on, shown large at the top of the page while moving through the rows
// below it: its wide picture, logo, facts and story - the slider's look, but still. It replaces the
// cards that opened in place. Used by Home, a genre's page and "View more".
//
// It changes once focus has rested on a card for a moment: running along a row changes nothing (and
// loads nothing) until it stops. The page calls show() rather than passing the title down, so a
// focus move re-renders this block only, never the rows.
//
// The picture fills most of the width instead of all of it: its foot stays above the rows, and there is
// a third less to paint on every frame while the rows slide in front of it.
const SETTLE_MS = 180;
const WINDOW = Dimensions.get("window");
const PICTURE_W = Math.round(WINDOW.width * 0.8);
const PICTURE_H = Math.round((PICTURE_W * 9) / 16);

export interface SpotlightHandle {
  // `now`: without waiting for focus to rest (entering the rows from somewhere else).
  // `resume`: a "continue watching" title - its season's picture, facts and how far it got.
  show: (movie: Movie, now?: boolean, resume?: ResumeInfo) => void;
}

interface Props {
  lang: Lang;
  // Faded out while false (Home: the slider is showing instead).
  visible: boolean;
  // False while another page covers this one: the full-size picture is let go.
  active: boolean;
  // Where the text starts, from the screen's left edge, and where it ends, from the bottom edge.
  left: number;
  bottom: number;
}

const Spotlight = React.forwardRef<SpotlightHandle, Props>(function Spotlight({ lang, visible, active, left, bottom }, ref) {
  const [shown, setShown] = useState<{ movie: Movie; resume?: ResumeInfo } | null>(null);
  const movie = shown?.movie ?? null;
  const resume = shown?.resume;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => cancel, []);
  useImperativeHandle(
    ref,
    () => ({
      show: (next, now, nextResume) => {
        cancel();
        const value = { movie: next, resume: nextResume };
        if (now) setShown(value);
        else timer.current = setTimeout(() => setShown(value), SETTLE_MS);
      },
    }),
    []
  );

  const opacity = useRef(new Animated.Value(visible ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(opacity, { toValue: visible ? 1 : 0, duration: visible ? 320 : 220, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [visible, opacity]);

  // The text of a new title fades in with a small rise; the picture crossfades by itself.
  const text = useRef(new Animated.Value(1)).current;
  const lastId = useRef<string | null>(null);
  const id = movie?.id ?? null;
  const enter = useCallback(() => {
    text.setValue(0);
    Animated.timing(text, { toValue: 1, duration: 360, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [text]);
  React.useLayoutEffect(() => {
    if (lastId.current !== id && lastId.current != null) enter();
    lastId.current = id;
  }, [id, enter]);

  const picture = movie && active ? posterUrl(resume?.backdrop || movie.backdrop || movie.poster, "w1280") : undefined;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity }]} pointerEvents="none">
      <View style={styles.pictureBox}>
        <CrossfadeImage uri={picture} style={StyleSheet.absoluteFill} duration={420} />
        <LinearGradient colors={SIDE_FADE} locations={SIDE_FADE_AT} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
        <LinearGradient colors={BOTTOM_FADE} locations={BOTTOM_FADE_AT} style={StyleSheet.absoluteFill} />
      </View>
      {!!movie && (
        <Animated.View
          style={[
            styles.info,
            { left, bottom, opacity: text, transform: [{ translateY: text.interpolate({ inputRange: [0, 1], outputRange: [s(10), 0] }) }] },
          ]}
        >
          <TitleInfo movie={movie} lang={lang} logoHeight={s(100)} storyLines={resume ? 2 : 3} resume={resume} />
        </Animated.View>
      )}
    </Animated.View>
  );
});

export default React.memo(Spotlight);

const styles = StyleSheet.create({
  pictureBox: { position: "absolute", top: 0, right: 0, width: PICTURE_W, height: PICTURE_H, overflow: "hidden" },
  info: { position: "absolute", width: Math.round(WINDOW.width * 0.42) },
});
