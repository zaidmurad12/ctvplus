import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, Image, StyleSheet, Animated, Dimensions, Easing, NativeModules, NativeEventEmitter } from "react-native";
import { sidebarFocus } from "../focusRefs";
import LinearGradient from "react-native-linear-gradient";
import ComingSoonBadge from "./ComingSoonBadge";
import { Info, Play, Plus, Check } from "lucide-react-native";
import type { Movie } from "../api";
import { posterUrl } from "../api";
import Focusable from "./Focusable";
import LogoImage from "./LogoImage";
import { colors, font, spacing } from "../theme";
import { s, fs } from "../scale";
import { Lang, genreName, pickText, t } from "../i18n";
import { useContentLang } from "../contentLang";

// Home's big slider (the top of the page, scrolled away once focus moves down into the rows): the
// featured title's wide picture filling most of the screen, its logo, facts and story on the left,
// and one button - "عرض التفاصيل" - that opens its page. It moves to the next title every
// ROTATE_MS, only while its button has focus (hidden, it would keep decoding full-size pictures
// behind the rows).
//
// Sized from the screen itself (not s()), so it fills the same share of any TV.
//
// v255 (Apple TV style): the picture fills the whole screen, and Home pulls its first row UP onto
// the picture's faded bottom (a negative margin on that row - see HomeScreen), so the row sits
// right under the buttons instead of starting below a tall slider.
const WINDOW = Dimensions.get("window");
export const HERO_HEIGHT = WINDOW.height;
// Where the first row's title starts, from the top of the screen.
export const FIRST_ROW_TOP = Math.round(WINDOW.height * 0.655);
const PICTURE_W = WINDOW.width;
const PICTURE_H = Math.max(HERO_HEIGHT, Math.round((PICTURE_W * 9) / 16));
const ROTATE_MS = 8000;
const MAX_SLIDES = 8;
const DOT = s(8);
const DOT_ACTIVE_W = s(34);

// Flat-ended "smootherstep" fades - a few straight segments read as visible steps on a TV panel.
const SIDE_FADE = [
  "rgba(0,0,0,1)", "rgba(0,0,0,0.997)", "rgba(0,0,0,0.977)", "rgba(0,0,0,0.931)", "rgba(0,0,0,0.855)", "rgba(0,0,0,0.754)",
  "rgba(0,0,0,0.632)", "rgba(0,0,0,0.5)", "rgba(0,0,0,0.368)", "rgba(0,0,0,0.246)", "rgba(0,0,0,0.145)", "rgba(0,0,0,0.069)",
  "rgba(0,0,0,0.023)", "rgba(0,0,0,0.003)", "rgba(0,0,0,0)", "rgba(0,0,0,0)",
];
const SIDE_FADE_AT = [0, 0.04, 0.08, 0.12, 0.16, 0.2, 0.24, 0.28, 0.32, 0.36, 0.4, 0.44, 0.48, 0.52, 0.56, 1];
const BOTTOM_FADE = [...SIDE_FADE].reverse();
const BOTTOM_FADE_AT = [0, 0.4, 0.44, 0.48, 0.52, 0.56, 0.6, 0.64, 0.68, 0.72, 0.76, 0.8, 0.83, 0.86, 0.88, 1];

// Transparent -> about 30% black over ~s(150) above the first row, then holding to the bottom edge.
const ROW_SHADE = ["rgba(0,0,0,0)", "rgba(0,0,0,0.06)", "rgba(0,0,0,0.16)", "rgba(0,0,0,0.26)", "rgba(0,0,0,0.3)"];
const ROW_SHADE_RAMP = s(150);
const ROW_SHADE_H = HERO_HEIGHT - FIRST_ROW_TOP + ROW_SHADE_RAMP;
const ramp = ROW_SHADE_RAMP / ROW_SHADE_H;
const ROW_SHADE_AT = [0, ramp * 0.25, ramp * 0.5, ramp * 0.75, ramp];

interface Props {
  movies: Movie[];
  lang: Lang;
  // Home is what's on screen (another section or page isn't covering it).
  active: boolean;
  onOpen: (movie: Movie) => void;
  // "Play" (films): opens the title's page and starts it there (see App's autoPlayId).
  onPlay: (movie: Movie) => void;
  // The "+" button: Watch Later.
  savedIds: Set<string>;
  onToggleSave: (movie: Movie) => void;
  // The first button (Play): Home's first focus target, and where UP from the first row lands.
  buttonRef: (node: View | null) => void;
  nextFocusLeft?: number;
  nextFocusDown?: number;
  hasTVPreferredFocus?: boolean;
  onFocusChange: (focused: boolean) => void;
  // False while focus is down in the rows: the slider fades out completely (its bottom edge used to
  // stay on screen above the first row).
  shown: boolean;
}

type HeroButton = "play" | "details" | "save";

function HomeHero({ movies, lang, active, onOpen, onPlay, savedIds, onToggleSave, buttonRef, nextFocusLeft, nextFocusDown, hasTVPreferredFocus, onFocusChange, shown }: Props) {
  const clang = useContentLang();
  const visible = useRef(new Animated.Value(shown ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(visible, { toValue: shown ? 1 : 0, duration: shown ? 320 : 220, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [shown, visible]);
  const slides = movies.slice(0, MAX_SLIDES);
  const [index, setIndex] = useState(0);
  // Which of the three buttons has focus (null: none) - the slider rotates while any of them does.
  const [focusedButton, setFocusedButton] = useState<HeroButton | null>(null);
  const onButtonFocus = useCallback(
    (button: HeroButton, f: boolean) => {
      setFocusedButton((cur) => (f ? button : cur === button ? null : cur));
      onFocusChange(f);
    },
    [onFocusChange]
  );
  const focusPlay = useCallback((f: boolean) => onButtonFocus("play", f), [onButtonFocus]);
  const focusDetails = useCallback((f: boolean) => onButtonFocus("details", f), [onButtonFocus]);
  const focusSave = useCallback((f: boolean) => onButtonFocus("save", f), [onButtonFocus]);
  const movie = slides[Math.min(index, slides.length - 1)];
  // v261: rotates whenever the slider is on screen (was only while its buttons had focus - it
  // stood still with the focus on the sidebar).
  const rotating = active && shown && slides.length > 1;

  // The picture crossfades once the next one has loaded (the old one stays underneath until then).
  const uriOf = (m?: Movie) => (m ? posterUrl(m.backdrop || m.poster, "w1280") : "");
  const uri = uriOf(movie);
  const [prevUri, setPrevUri] = useState<string | null>(null);
  const fade = useRef(new Animated.Value(1)).current;
  const contentIn = useRef(new Animated.Value(1)).current;
  const lastUri = useRef(uri);
  const fadePending = useRef(false);
  const startFade = useCallback(() => {
    if (!fadePending.current) return;
    fadePending.current = false;
    Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 650, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(contentIn, { toValue: 1, duration: 420, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]).start(({ finished }) => finished && setPrevUri(null));
  }, [fade, contentIn]);
  useEffect(() => {
    if (uri === lastUri.current) return;
    const previous = lastUri.current;
    lastUri.current = uri;
    setPrevUri(previous || null);
    fade.setValue(0);
    contentIn.setValue(0);
    fadePending.current = true;
    const fallback = setTimeout(startFade, 3000);
    return () => clearTimeout(fallback);
  }, [uri, fade, contentIn, startFade]);

  // The next slide's picture is downloaded ahead (disk only), so a change never waits on the network.
  useEffect(() => {
    if (slides.length < 2) return;
    const next = uriOf(slides[(index + 1) % slides.length]);
    if (next) Image.prefetch(next).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, slides.length]);

  // LEFT from the button goes to the sidebar - caught natively while the button has focus (see
  // KeyEventBridge.leftEscapeActive); the nextFocusLeft link alone was ignored on the TV.
  useEffect(() => {
    const { KeyEventBridge } = NativeModules;
    if (focusedButton !== "play" || !active || !KeyEventBridge?.setLeftEscapeActive) return;
    KeyEventBridge.setLeftEscapeActive(true);
    const sub = new NativeEventEmitter(KeyEventBridge).addListener("onNavKey", (e: { direction?: string; action?: string }) => {
      if (e.direction !== "left" || e.action !== "down") return;
      if (sidebarFocus.homeHandle != null && KeyEventBridge.focusView) KeyEventBridge.focusView(sidebarFocus.homeHandle);
      else sidebarFocus.homeNode?.focus?.();
    });
    return () => {
      sub.remove();
      KeyEventBridge.setLeftEscapeActive(false);
    };
  }, [focusedButton, active]);

  // Auto-advance, with the active dot filling up as the time runs.
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    progress.stopAnimation();
    progress.setValue(0);
    if (!rotating) return;
    const run = Animated.timing(progress, { toValue: 1, duration: ROTATE_MS, easing: Easing.linear, useNativeDriver: true });
    run.start(({ finished }) => {
      if (finished) setIndex((i) => (i + 1) % slides.length);
    });
    return () => run.stop();
  }, [rotating, index, slides.length, progress]);

  if (!movie) return <View style={styles.root} />;


  const facts = [
    movie.type === "series" ? t("series", lang) : t("movies", lang),
    movie.year,
    movie.duration,
    ...(movie.genres ?? []).slice(0, 2).map((g) => genreName(g, lang)),
  ].filter(Boolean) as Array<string | number>;
  const story = pickText(movie.storyAr, movie.storyEn, clang);
  const logo = movie.logoUrl || movie.titleLogo;
  const isSeries = movie.type === "series";
  const saved = savedIds.has(movie.id);

  return (
    <Animated.View style={[styles.root, { opacity: visible }]}>
      <View style={styles.pictureBox} pointerEvents="none">
        {!!prevUri && <Image source={{ uri: prevUri }} style={styles.picture} resizeMode="cover" fadeDuration={0} />}
        <Animated.Image
          source={{ uri }}
          style={[styles.picture, { opacity: fade }]}
          resizeMode="cover"
          fadeDuration={0}
          onLoad={startFade}
          onError={startFade}
        />
        <LinearGradient colors={SIDE_FADE} locations={SIDE_FADE_AT} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
      </View>
      <LinearGradient colors={BOTTOM_FADE} locations={BOTTOM_FADE_AT} style={StyleSheet.absoluteFill} pointerEvents="none" />
      {/* A very light extra shade just above the first row, fading in gently, so the cards stand a
          little apart from the picture (v256, per request - kept deliberately faint). */}
      <LinearGradient colors={ROW_SHADE} locations={ROW_SHADE_AT} style={styles.rowShade} pointerEvents="none" />

      {/* One column anchored to the bottom: details grow upwards, the button and dots stay put. */}
      <View style={styles.column}>
      <Animated.View style={[styles.content, { opacity: contentIn }]}>
        {/* Only the trailer is out yet (the sources list it as "... - قريباً"). */}
        {!!movie.comingSoon && <ComingSoonBadge lang={lang} variant="large" />}
        {logo ? (
          <LogoImage uri={posterUrl(logo, "w780")} height={s(118)} maxWidth={s(470)} />
        ) : (
          <Text style={styles.title} numberOfLines={2}>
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
              <Text style={styles.rating}>{movie.rating}</Text>
            </>
          )}
        </View>
        {!!story && (
          <Text style={styles.story} numberOfLines={2}>
            {story}
          </Text>
        )}
      </Animated.View>

      {/* Outside the fading content: the focused button never fades or moves with a slide change. */}
      <View style={styles.actions}>
        <Focusable
          ref={buttonRef}
          onPress={() => (isSeries ? onOpen(movie) : onPlay(movie))}
          onFocusChange={focusPlay}
          hasTVPreferredFocus={hasTVPreferredFocus}
          nextFocusLeft={nextFocusLeft}
          nextFocusDown={nextFocusDown}
          scaleTo={1}
          focusRadius={s(12)}
          clipFocusOverflow
        >
          {(isFocused: boolean) => (
            <View style={[styles.button, isFocused && styles.buttonFocused]}>
              <Play size={s(18)} color={isFocused ? "#000" : "#fff"} fill={isFocused ? "#000" : "#fff"} strokeWidth={2} />
              <Text style={[styles.buttonText, isFocused && styles.buttonTextFocused]}>
                {isSeries ? (lang === "ar" ? "الحلقات" : "Episodes") : movie.comingSoon ? t("watchTrailer", lang) : lang === "ar" ? "تشغيل" : "Play"}
              </Text>
            </View>
          )}
        </Focusable>
        {!isSeries && (
          <Focusable
            onPress={() => onOpen(movie)}
            onFocusChange={focusDetails}
            nextFocusDown={nextFocusDown}
            scaleTo={1}
            focusRadius={s(12)}
            clipFocusOverflow
          >
            {(isFocused: boolean) => (
              <View style={[styles.button, isFocused && styles.buttonFocused]}>
                <Info size={s(18)} color={isFocused ? "#000" : "#fff"} strokeWidth={2.3} />
                <Text style={[styles.buttonText, isFocused && styles.buttonTextFocused]}>{lang === "ar" ? "التفاصيل" : "Details"}</Text>
              </View>
            )}
          </Focusable>
        )}
        <Focusable
          onPress={() => onToggleSave(movie)}
          onFocusChange={focusSave}
          nextFocusDown={nextFocusDown}
          // RIGHT and UP have nowhere to go from here - they stay on the button.
          trapRight
          scaleTo={1}
          focusRadius={s(12)}
          clipFocusOverflow
        >
          {(isFocused: boolean) => (
            <View style={[styles.button, styles.iconButton, isFocused && styles.buttonFocused]}>
              {saved ? (
                <Check size={s(22)} color={isFocused ? "#000" : "#fff"} strokeWidth={2.4} />
              ) : (
                <Plus size={s(22)} color={isFocused ? "#000" : "#fff"} strokeWidth={2.4} />
              )}
            </View>
          )}
        </Focusable>
      </View>
      </View>
      {/* Slide dots on the opposite side, level with the button. */}
      {slides.length > 1 && (
        <View style={styles.dots} pointerEvents="none">
          {slides.map((m, i) =>
            i === index ? (
              <View key={m.id} style={styles.dotActive}>
                <Animated.View
                  style={[
                    styles.dotFill,
                    rotating
                      ? { transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-DOT_ACTIVE_W, 0] }) }] }
                      : null,
                  ]}
                />
              </View>
            ) : (
              <View key={m.id} style={styles.dot} />
            )
          )}
        </View>
      )}
    </Animated.View>
  );
}

export default React.memo(HomeHero);

const CONTENT_LEFT = spacing.contentStart + s(6);
// The column ends a little above the first row, leaving room for the dots between them.
const COLUMN_BOTTOM = HERO_HEIGHT - FIRST_ROW_TOP + s(46);

const styles = StyleSheet.create({
  root: { height: HERO_HEIGHT, overflow: "hidden", backgroundColor: colors.bg },
  pictureBox: { position: "absolute", top: 0, right: 0, width: PICTURE_W, height: PICTURE_H },
  picture: { position: "absolute", top: 0, left: 0, width: PICTURE_W, height: PICTURE_H },
  column: { position: "absolute", left: CONTENT_LEFT, bottom: COLUMN_BOTTOM, width: Math.round(WINDOW.width * 0.42), gap: s(22) },
  content: { gap: s(12) },
  title: {
    color: "#fff",
    fontSize: fs(58),
    lineHeight: fs(66),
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
  actions: { flexDirection: "row", alignItems: "center", gap: s(14) },
  // Apple TV-style buttons: a soft glass fill at rest, solid white with black text on focus.
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: s(10),
    height: s(52),
    paddingHorizontal: s(28),
    borderRadius: s(12),
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  iconButton: { width: s(52), paddingHorizontal: 0 },
  buttonFocused: { backgroundColor: "#fff" },
  buttonText: { color: "#fff", fontSize: fs(17), fontFamily: font.bold, includeFontPadding: false },
  buttonTextFocused: { color: "#000" },
  rowShade: { position: "absolute", left: 0, right: 0, bottom: 0, height: ROW_SHADE_H },
  // Centred, just above the first row.
  dots: { position: "absolute", left: 0, right: 0, bottom: HERO_HEIGHT - FIRST_ROW_TOP + s(16), flexDirection: "row", justifyContent: "center", alignItems: "center", gap: s(9) },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: "rgba(255,255,255,0.35)" },
  dotActive: { width: DOT_ACTIVE_W, height: DOT, borderRadius: DOT / 2, backgroundColor: "rgba(255,255,255,0.3)", overflow: "hidden" },
  dotFill: { width: DOT_ACTIVE_W, height: "100%", borderRadius: DOT / 2, backgroundColor: "#fff" },
});
