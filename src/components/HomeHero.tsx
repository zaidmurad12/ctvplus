import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, Image, StyleSheet, Animated, Dimensions, Easing, NativeModules, NativeEventEmitter, findNodeHandle } from "react-native";
import { sidebarFocus } from "../focusRefs";
import LinearGradient from "react-native-linear-gradient";
import { Info, Play, Plus, Check, ChevronLeft, ChevronRight } from "lucide-react-native";
import type { Movie } from "../api";
import { posterUrl } from "../api";
import Focusable from "./Focusable";
import TitleInfo from "./TitleInfo";
import { SIDE_FADE, SIDE_FADE_AT, BOTTOM_FADE, BOTTOM_FADE_AT } from "../fades";
import { pushBackHandler } from "../backStack";
import { colors, font, spacing } from "../theme";
import { s, fs } from "../scale";
import { Lang, t } from "../i18n";

// Home's big slider (the whole page's background, replaced by the spotlight once focus moves down into the rows): the
// featured title's wide picture filling most of the screen, its logo, facts and story on the left,
// and its buttons. It moves to the next title every ROTATE_MS - or by hand (v304): RIGHT past the last
// button lands on the slide picker at the far end of the buttons' line, where left/right change the
// slide, OK opens it, UP / Back (or LEFT on the first slide) go back to the buttons and DOWN goes on to
// the rows.
//
// Sized from the screen itself (not s()), so it fills the same share of any TV.
//
// v304: it stays put and Home's rows move in a box over its faded bottom (see RowsPane). That box is
// one poster row tall, so a focused row always sits right under the slider / spotlight.
const WINDOW = Dimensions.get("window");
export const HERO_HEIGHT = WINDOW.height;
// Where the focused row's title starts, from the top of the screen: high enough for a whole poster row,
// but never above the middle - with a large UI size the posters shrink instead (see HomeScreen).
export const HOME_ROW_HEIGHT = s(392);
export const FIRST_ROW_TOP = Math.round(Math.max(WINDOW.height * 0.56, Math.min(WINDOW.height * 0.655, WINDOW.height - HOME_ROW_HEIGHT)));
const PICTURE_W = WINDOW.width;
const PICTURE_H = Math.max(HERO_HEIGHT, Math.round((PICTURE_W * 9) / 16));
const ROTATE_MS = 8000;
const MAX_SLIDES = 8;
const DOT = s(8);
const DOT_ACTIVE_W = s(34);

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

type HeroButton = "play" | "details" | "save" | "pager";
// A held key flips slides at this pace, not at the remote's repeat rate.
const FLIP_MS = 260;

function HomeHero({ movies, lang, active, onOpen, onPlay, savedIds, onToggleSave, buttonRef, nextFocusLeft, nextFocusDown, hasTVPreferredFocus, onFocusChange, shown }: Props) {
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
  const browsing = focusedButton === "pager";
  const rotating = active && shown && slides.length > 1 && !browsing;
  const focusPager = useCallback((f: boolean) => onButtonFocus("pager", f), [onButtonFocus]);
  const [pagerHandle, setPagerHandle] = useState<number | undefined>(undefined);
  const setPager = useCallback((node: View | null) => setPagerHandle(node ? findNodeHandle(node) ?? undefined : undefined), []);
  const saveRef = useRef<View | null>(null);
  // Which way the last change went (1: to the next slide) - the new slide comes in from that side.
  const direction = useRef(1);

  // The picture crossfades once the next one has loaded (the old one stays underneath until then).
  const uriOf = (m?: Movie) => (m ? posterUrl(m.backdrop || m.poster, "w1280") : "");
  const uri = uriOf(movie);
  const [prevUri, setPrevUri] = useState<string | null>(null);
  const fade = useRef(new Animated.Value(1)).current;
  const contentIn = useRef(new Animated.Value(1)).current;
  const lastUri = useRef(uri);
  const fadePending = useRef(false);
  // The picture and the text drift in from the side the slide comes from (v304).
  const drift = useRef(new Animated.Value(0)).current;
  const startFade = useCallback(() => {
    if (!fadePending.current) return;
    fadePending.current = false;
    Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 520, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(drift, { toValue: 0, duration: 620, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start(({ finished }) => finished && setPrevUri(null));
  }, [fade, drift]);
  useEffect(() => {
    if (uri === lastUri.current) return;
    const previous = lastUri.current;
    lastUri.current = uri;
    setPrevUri(previous || null);
    fade.setValue(0);
    drift.setValue(direction.current * s(70));
    fadePending.current = true;
    // The text doesn't wait for the picture: flipping by hand always answers at once.
    contentIn.setValue(0);
    Animated.timing(contentIn, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    const fallback = setTimeout(startFade, 3000);
    return () => clearTimeout(fallback);
  }, [uri, fade, drift, contentIn, startFade]);

  // The next slide's picture is downloaded ahead (disk only), so a change never waits on the network.
  useEffect(() => {
    if (slides.length < 2) return;
    // While flipping by hand, the one before it too.
    for (const step of browsing ? [1, -1] : [1]) {
      const near = uriOf(slides[(index + step + slides.length) % slides.length]);
      if (near) Image.prefetch(near).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, slides.length, browsing]);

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

  // The slide picker owns the arrows while it has focus.
  const picker = useRef({ index, count: slides.length, down: nextFocusDown });
  picker.current = { index, count: slides.length, down: nextFocusDown };
  useEffect(() => {
    const { KeyEventBridge } = NativeModules;
    if (!browsing || !active || !shown || !KeyEventBridge?.setDpadNavActive) return;
    const leave = (tag: number | null | undefined) => {
      if (tag == null) return;
      KeyEventBridge.setDpadNavActive(false);
      KeyEventBridge.focusView?.(tag);
    };
    const toButtons = () => leave(saveRef.current ? findNodeHandle(saveRef.current) : null);
    let lastFlip = 0;
    let held = false;
    const flip = (step: 1 | -1) => {
      const now = Date.now();
      if (now - lastFlip < FLIP_MS) return;
      lastFlip = now;
      direction.current = step;
      setIndex((i) => (i + step + picker.current.count) % picker.current.count);
    };
    KeyEventBridge.setDpadNavActive(true);
    const sub = new NativeEventEmitter(KeyEventBridge).addListener("onNavKey", (e: { direction?: string; action?: string }) => {
      const repeat = held;
      held = e.action === "down";
      if (!held) return;
      if (e.direction === "right") flip(1);
      else if (e.direction === "left") {
        // A held LEFT stops on the first slide; only a fresh press leaves for the buttons.
        if (picker.current.index > 0) flip(-1);
        else if (!repeat) toButtons();
      } else if (e.direction === "up") toButtons();
      else if (e.direction === "down") leave(picker.current.down);
    });
    const removeBack = pushBackHandler(() => {
      toButtons();
      return true;
    }, "HomeHeroPicker");
    return () => {
      sub.remove();
      removeBack();
      KeyEventBridge.setDpadNavActive(false);
    };
  }, [browsing, active, shown]);

  // Auto-advance, with the active dot filling up as the time runs.
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    progress.stopAnimation();
    progress.setValue(0);
    if (!rotating) return;
    const run = Animated.timing(progress, { toValue: 1, duration: ROTATE_MS, easing: Easing.linear, useNativeDriver: true });
    run.start(({ finished }) => {
      if (!finished) return;
      direction.current = 1;
      setIndex((i) => (i + 1) % slides.length);
    });
    return () => run.stop();
  }, [rotating, index, slides.length, progress]);

  if (!movie) return <View style={styles.root} />;


  const isSeries = movie.type === "series";
  const saved = savedIds.has(movie.id);

  return (
    <Animated.View style={[styles.root, { opacity: visible }]}>
      <View style={styles.pictureBox} pointerEvents="none">
        {!!prevUri && <Image source={{ uri: prevUri }} style={styles.picture} resizeMode="cover" fadeDuration={0} />}
        <Animated.Image
          source={{ uri }}
          style={[styles.picture, { opacity: fade, transform: [{ translateX: drift }] }]}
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
      <Animated.View
        style={{ opacity: contentIn, transform: [{ translateX: contentIn.interpolate({ inputRange: [0, 1], outputRange: [direction.current * s(26), 0] }) }] }}
      >
        <TitleInfo movie={movie} lang={lang} logoHeight={s(118)} />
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
          ref={saveRef}
          onPress={() => onToggleSave(movie)}
          onFocusChange={focusSave}
          nextFocusDown={nextFocusDown}
          // RIGHT goes on to the slide picker at the end of this line.
          nextFocusRight={pagerHandle}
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
      {/* The slide picker, on the buttons' line at the far end: dots at rest, a white pill with arrows
          while it has focus. */}
      {slides.length > 1 && (
        <View style={styles.pager}>
          <Focusable
            ref={setPager}
            onPress={() => onOpen(movie)}
            onFocusChange={focusPager}
            nextFocusDown={nextFocusDown}
            trapRight
            scaleTo={1}
            focusRadius={s(26)}
            clipFocusOverflow
          >
            {(isFocused: boolean) => (
              <View style={[styles.pagerPill, isFocused && styles.pagerPillFocused]}>
                <ChevronLeft size={s(20)} color={isFocused ? "#000" : "rgba(255,255,255,0.6)"} strokeWidth={2.6} />
                <View style={styles.dots}>
                  {slides.map((m, i) =>
                    i === index ? (
                      <View key={m.id} style={[styles.dotActive, isFocused && styles.dotDark]}>
                        <Animated.View
                          style={[
                            styles.dotFill,
                            isFocused && styles.dotFillDark,
                            rotating
                              ? { transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-DOT_ACTIVE_W, 0] }) }] }
                              : null,
                          ]}
                        />
                      </View>
                    ) : (
                      <View key={m.id} style={[styles.dot, isFocused && styles.dotDark]} />
                    )
                  )}
                </View>
                <ChevronRight size={s(20)} color={isFocused ? "#000" : "rgba(255,255,255,0.6)"} strokeWidth={2.6} />
              </View>
            )}
          </Focusable>
        </View>
      )}
    </Animated.View>
  );
}

export default React.memo(HomeHero);

const CONTENT_LEFT = spacing.contentStart + s(6);
const COLUMN_BOTTOM = HERO_HEIGHT - FIRST_ROW_TOP + s(24);

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, overflow: "hidden", backgroundColor: colors.bg },
  pictureBox: { position: "absolute", top: 0, right: 0, width: PICTURE_W, height: PICTURE_H },
  picture: { position: "absolute", top: 0, left: 0, width: PICTURE_W, height: PICTURE_H },
  column: { position: "absolute", left: CONTENT_LEFT, bottom: COLUMN_BOTTOM, width: Math.round(WINDOW.width * 0.42), gap: s(22) },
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
  pager: { position: "absolute", right: s(44), bottom: COLUMN_BOTTOM },
  pagerPill: { flexDirection: "row", alignItems: "center", gap: s(12), height: s(52), paddingHorizontal: s(14), borderRadius: s(26), backgroundColor: "rgba(255,255,255,0.001)" },
  pagerPillFocused: { backgroundColor: "#fff" },
  dots: { flexDirection: "row", alignItems: "center", gap: s(9) },
  dotDark: { backgroundColor: "rgba(0,0,0,0.25)" },
  dotFillDark: { backgroundColor: "#000" },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: "rgba(255,255,255,0.35)" },
  dotActive: { width: DOT_ACTIVE_W, height: DOT, borderRadius: DOT / 2, backgroundColor: "rgba(255,255,255,0.3)", overflow: "hidden" },
  dotFill: { width: DOT_ACTIVE_W, height: "100%", borderRadius: DOT / 2, backgroundColor: "#fff" },
});
