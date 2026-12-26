import React, { useEffect, useMemo, useState } from "react";
import { View, Text, Image, StyleSheet, Animated } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import LogoImage from "./LogoImage";
import ComingSoonBadge from "./ComingSoonBadge";
import type { Movie } from "../api";
import { posterUrl } from "../api";
import { durationText } from "../playTime";
import Focusable from "./Focusable";
import FocusRing from "./FocusRing";
import { colors, font } from "../theme";
import { s, fs } from "../scale";
import { Lang, genreName, seasonCountLabel, pickText, t } from "../i18n";
import { useContentLang } from "../contentLang";

const CARD_WIDTH = s(144);

// Card width + its own horizontal margins - grids that need to know how many columns fit a
// given row width (BrowseScreen, SearchScreen) import this instead of guessing/duplicating it.
export const CARD_TOTAL_WIDTH = CARD_WIDTH + s(16);
// The smallest card the full-page grids (Movies/Series, Library) use - see gridLayout.ts, which
// widens it further to fill each row exactly and passes the result in as `width`.
const CARD_WIDTH_LARGE = s(170);
export const CARD_TOTAL_WIDTH_LARGE = CARD_WIDTH_LARGE + s(16);

interface Props {
  movie: Movie;
  lang?: Lang;
  onSelect: (movie: Movie) => void;
  onFocusChange?: (focused: boolean) => void;
  nextFocusLeft?: number;
  nextFocusRight?: number;
  nextFocusUp?: number;
  nextFocusDown?: number;
  // Lets a long row (see useProgressiveReveal) hold this card's spot - frame, border, focus
  // routing, everything - without yet firing its Image's own network request. Defaults to true
  // so every other call site (grids, single cards) is unaffected.
  showImage?: boolean;
  hasTVPreferredFocus?: boolean;
  // Exact card width - lets a grid size its cards to fill a row exactly (see gridLayout.ts)
  // instead of leaving the leftover width empty at the end. These bigger cards also get bigger
  // title/meta text, so the text doesn't look undersized next to the poster.
  width?: number;
  // The Home rows draw one outline around the poster AND its open panel instead (see HomeScreen).
  ringHidden?: boolean;
  // Last card of its row - RIGHT stops here (see Focusable's trapRight).
  trapRight?: boolean;
}

const MovieCard = React.forwardRef<View, Props>(function MovieCard(
  { movie, lang = "ar", onSelect, onFocusChange, nextFocusLeft, nextFocusRight, nextFocusUp, nextFocusDown, showImage = true, hasTVPreferredFocus, width, ringHidden, trapRight },
  ref
) {
  const clang = useContentLang();
  const cardStyle = useMemo(() => (width ? [styles.card, { width }] : styles.card), [width]);
  const big = !!width;
  return (
    <Focusable
      ref={ref}
      onPress={() => onSelect(movie)}
      onFocusChange={onFocusChange}
      nextFocusLeft={nextFocusLeft}
      nextFocusRight={nextFocusRight}
      nextFocusUp={nextFocusUp}
      nextFocusDown={nextFocusDown}
      hasTVPreferredFocus={hasTVPreferredFocus}
      trapRight={trapRight}
      style={cardStyle}
      // No scale-on-focus (was 1.045) - per explicit request, to cut the animation work this
      // fires on every single focus change while browsing a grid/rail. posterFrameFocused's own
      // white border (below) already carries the focus indicator on its own, same reasoning
      // HomeScreen's own RecentCard already uses for dropping its scale.
      scaleTo={1}
      focusRadius={s(8)}
    >
      {(focused: boolean) => (
        <>
          {/* Border lives on a frame with no clipping of its own - a border drawn on the
              same view as overflow:hidden + borderRadius, combined with the focus scale
              transform, was rendering with one edge missing on some devices (the side the
              transform's rounding happened to shortchange). The image's own rounded clip is
              now a separate inner view that only masks the image, never the border. */}
          <View style={styles.posterFrame}>
            <FocusRing visible={focused && !ringHidden} radius={s(8)} />
            <View style={styles.posterClip}>
              {showImage && (
                <Image source={{ uri: posterUrl(movie.poster || movie.backdrop, "w342") }} style={styles.poster} fadeDuration={0} resizeMethod="resize" />
              )}
              {!!movie.partNumber && (
                <View style={styles.partBadge}>
                  <Text style={styles.partBadgeText}>{movie.partNumber}</Text>
                </View>
              )}
              {!!movie.comingSoon && <ComingSoonBadge lang={lang} variant="corner" />}
            </View>
          </View>
          {/* Just the title under the poster - year and rating show on the open card. */}
          <Text numberOfLines={1} style={[styles.title, big && styles.titleBig, focused && styles.titleFocused]}>
            {pickText(movie.titleAr, movie.titleEn, clang)}
          </Text>
        </>
      )}
    </Focusable>
  );
});


const styles = StyleSheet.create({
  // Pinned to the poster's top edge, as tall as the poster, so it never reaches the row below.
  panel: { position: "absolute", top: 0, borderRadius: s(10), backgroundColor: colors.cardBg },
  panelClip: { flex: 1, borderRadius: s(10), overflow: "hidden" },
  panelImage: { ...StyleSheet.absoluteFill, width: "100%", height: "100%" },
  panelInfo: { position: "absolute", left: 0, right: 0, bottom: 0, padding: s(16), gap: s(7) },
  panelTitle: { color: "#fff", fontSize: fs(24), fontFamily: font.bold, textTransform: "uppercase" },
  panelMeta: { flexDirection: "row", alignItems: "center", gap: s(8), overflow: "hidden" },
  panelRating: { color: "#fff", fontSize: fs(13), fontFamily: font.bold },
  panelAge: { borderWidth: 1.5, borderColor: "rgba(255,255,255,0.6)", borderRadius: 4, paddingHorizontal: s(5) },
  panelAgeText: { color: "#fff", fontSize: fs(10), fontFamily: font.bold },
  panelDot: { width: s(3), height: s(3), borderRadius: s(2), backgroundColor: "rgba(255,255,255,0.55)" },
  panelFacts: { flexShrink: 1, color: "rgba(255,255,255,0.82)", fontSize: fs(12.5), fontFamily: font.semiBold },
  // Split evenly (not marginRight-only) so the *first* card in a row also gets a buffer on
  // its own leading edge, not just a gap after it - a scaled-up focused card sitting flush
  // against x=0 with zero margin of its own had nowhere to grow into on that side and read
  // as clipped exactly there, consistently, on every screen with a horizontal card row
  // (rails, grids, filmography). Two adjacent cards' margins don't collapse in RN flexbox
  // the way CSS block margins do, so the *visible gap between* cards is unchanged (8+8=16,
  // same as the old marginRight: 16) - only the outer edges gained breathing room.
  card: { width: CARD_WIDTH, marginHorizontal: s(8) },
  posterFrame: {
    width: "100%",
    aspectRatio: 2 / 3,
    borderRadius: s(8),
    borderWidth: 2,
    borderColor: "#0d0d0d",
    backgroundColor: colors.cardBg,
  },
  posterClip: { flex: 1, borderRadius: s(6), overflow: "hidden" },
  poster: { width: "100%", height: "100%" },
  // Just the numeral, not a wordy "Part N" pill - that read as clutter on a poster this small.
  // A solid accent-red floating circle (an earlier revision of this exact badge) read as loud
  // and cartoonish rather than "elegant" as explicitly asked for - clashing with accentRed's own
  // established meaning elsewhere (the favorite heart's active state) and sitting oddly detached
  // from the poster itself. A flush corner tag instead - zero-offset into the actual corner,
  // sharing posterClip's own radius on the two outer corners so it reads as part of the image's
  // own frame, not an unrelated sticker floating on top of it - with a neutral dark glass fill
  // (works over any poster's own colors) and only a hairline top+right border to suggest a
  // corner-tag edge instead of a heavy full outline.
  partBadge: {
    position: "absolute",
    bottom: 0,
    left: 0,
    minWidth: s(22),
    paddingHorizontal: s(7),
    paddingVertical: s(3),
    borderTopRightRadius: s(9),
    borderBottomLeftRadius: s(6),
    backgroundColor: "rgba(0,0,0,0.82)",
    borderTopWidth: 1,
    borderRightWidth: 1,
    borderColor: "rgba(255,255,255,0.28)",
    alignItems: "center",
    justifyContent: "center",
  },
  partBadgeText: { color: "#fff", fontSize: fs(12), fontFamily: font.black, letterSpacing: 0.2 },
  title: { color: colors.textSecondary, fontSize: fs(13), fontFamily: font.semiBold, marginTop: s(8) },
  titleFocused: { color: "#fff" },
  titleBig: { fontSize: fs(16) },
  // paddingVertical: 1 previously made this read as tall/bulky relative to its own text.
  imdbBadge: { backgroundColor: colors.imdbYellow, borderRadius: 3, paddingHorizontal: s(4), paddingVertical: 0 },
  imdbBadgeText: { color: "#000", fontSize: fs(8), fontFamily: font.black, letterSpacing: 0.2, lineHeight: fs(11) },
  imdbBadgeTextBig: { fontSize: fs(10), lineHeight: fs(13) },});


// The Movies/Series grid's open card: the title's landscape picture with its details over it, drawn
// by the row on top of its cards (see BrowseScreen's Row - it is the row's last child, so it sits
// above the cards without any zIndex: changing zIndex re-orders native views, which threw focus
// off the card).
export const ExpandedPanel = React.memo(function ExpandedPanel({
  movie,
  lang,
  width,
  height,
  left,
  top = 0,
  opacity,
  onReady,
  ring = true,
}: {
  movie: Movie;
  lang: Lang;
  width: number;
  height: number;
  left: number;
  top?: number;
  opacity: Animated.Value;
  // Called once the picture has loaded (or failed) - the opening animation waits for it.
  onReady?: () => void;
  // False where the caller draws the outline itself (Home: around poster + panel together).
  ring?: boolean;
}) {
  const clang = useContentLang();
  // v287: the backdrop sometimes hadn't loaded when the card opened (the opening waits 600 ms at
  // most), or never did (a dead link) - the card opened empty. The card's own poster, already
  // loaded at that size, now sits under it, and stays if the backdrop fails.
  const [backdropFailed, setBackdropFailed] = useState(false);
  useEffect(() => setBackdropFailed(false), [movie.id]);
  const poster = movie.poster || movie.backdrop;
  const backdrop = movie.backdrop && !backdropFailed ? movie.backdrop : null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.panel, { width, height, left, top, opacity }]}
    >
      <FocusRing visible={ring} radius={s(10)} />
      <View style={styles.panelClip}>
        {!!poster && (
          <Image
            source={{ uri: posterUrl(poster, "w342") }}
            style={styles.panelImage}
            resizeMode="cover"
            resizeMethod="resize"
            fadeDuration={0}
            onLoad={backdrop ? undefined : onReady}
            onError={backdrop ? undefined : onReady}
          />
        )}
        {!!backdrop && (
          <Image
            source={{ uri: posterUrl(backdrop, "w780") }}
            style={styles.panelImage}
            resizeMode="cover"
            resizeMethod="resize"
            fadeDuration={0}
            onLoad={onReady}
            onError={() => {
              setBackdropFailed(true);
              onReady?.();
            }}
          />
        )}
        <LinearGradient
          colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.35)", "rgba(0,0,0,0.92)"]}
          locations={[0, 0.45, 1]}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.panelInfo}>
          {movie.logoUrl || movie.titleLogo ? (
            <LogoImage uri={posterUrl(movie.logoUrl || movie.titleLogo, "w342")} height={s(46)} maxWidth={width * 0.55} />
          ) : (
            <Text numberOfLines={1} style={styles.panelTitle}>{pickText(movie.titleAr, movie.titleEn, clang)}</Text>
          )}
          <View style={styles.panelMeta}>
            {!!movie.comingSoon && <ComingSoonBadge lang={lang} />}
            {!!movie.rating && (
              <>
                <View style={styles.imdbBadge}>
                  <Text style={[styles.imdbBadgeText, styles.imdbBadgeTextBig]}>IMDb</Text>
                </View>
                <Text style={styles.panelRating}>{movie.rating}</Text>
              </>
            )}
            {!!movie.ageRating && (
              <View style={styles.panelAge}>
                <Text style={styles.panelAgeText}>{movie.ageRating}</Text>
              </View>
            )}
            {/* One Text per fact with a dot between - joined into one string, Arabic and Latin
                facts reorder each other (bidi) into an unreadable line. */}
            {[
              movie.type === "series" ? (movie.seasonCount ? seasonCountLabel(movie.seasonCount, lang) : t("series", lang)) : t("movies", lang),
              movie.year,
              durationText(movie.duration, lang),
              ...(movie.genres ?? []).slice(0, 2).map((g) => genreName(g, lang)),
            ]
              .filter(Boolean)
              .map((fact, i) => (
                <React.Fragment key={i}>
                  {i > 0 && <View style={styles.panelDot} />}
                  <Text numberOfLines={1} style={styles.panelFacts}>{String(fact)}</Text>
                </React.Fragment>
              ))}
          </View>
        </View>
      </View>
    </Animated.View>
  );
});

// Home's first row (v255, Apple TV style): a wide 16:9 card - the title's landscape picture with
// its name over a dark fade, and its kind and year underneath. Focus: the same white ring as every
// other card (no scale - see MovieCard).
// v300: in "continue watching" it also carries how far the title got (a white bar along its foot) and,
// underneath, the episode and the time left.
export interface ResumeInfo {
  fraction: number | null;
  where: string | null;
  left: string | null;
  // The wide picture of the season reached (series), when known.
  backdrop?: string;
  // That season's own facts, for the spotlight above the rows.
  year?: number;
  episodes?: number;
}
export const WideCard = React.memo(
  React.forwardRef<View, Omit<Props, "width"> & { width: number; height: number; resume?: ResumeInfo }>(function WideCard(
    { resume, movie, lang = "ar", onSelect, onFocusChange, nextFocusLeft, nextFocusRight, nextFocusUp, nextFocusDown, showImage = true, hasTVPreferredFocus, width, height, trapRight, ringHidden },
    ref
  ) {
    const clang = useContentLang();
    const bar = resume?.fraction != null;
    const meta = (
      resume
        ? [resume.where ?? movie.year, resume.left]
        : [movie.type === "series" ? t("series", lang) : t("movies", lang), movie.year, ...(movie.genres ?? []).slice(0, 1).map((g) => genreName(g, lang))]
    )
      .filter(Boolean)
      .map(String);
    const logo = movie.logoUrl || movie.titleLogo;
    return (
      <Focusable
        ref={ref}
        onPress={() => onSelect(movie)}
        onFocusChange={onFocusChange}
        nextFocusLeft={nextFocusLeft}
        nextFocusRight={nextFocusRight}
        nextFocusUp={nextFocusUp}
        nextFocusDown={nextFocusDown}
        hasTVPreferredFocus={hasTVPreferredFocus}
        trapRight={trapRight}
        style={{ width, marginHorizontal: s(8) }}
        scaleTo={1}
        focusRadius={s(14)}
      >
        {(focused: boolean) => (
          <>
            <View style={[wideStyles.frame, { height }]}>
              <FocusRing visible={focused && !ringHidden} radius={s(14)} />
              <View style={wideStyles.clip}>
                {showImage && (
                  <Image
                    source={{ uri: posterUrl(resume?.backdrop || movie.backdrop || movie.poster, "w500") }}
                    style={wideStyles.image}
                    resizeMode="cover"
                    resizeMethod="resize"
                    fadeDuration={0}
                  />
                )}
                <LinearGradient colors={WIDE_FADE} locations={WIDE_FADE_AT} style={wideStyles.fade} />
                {!!movie.comingSoon && <ComingSoonBadge lang={lang} variant="corner" />}
                {/* The title's logo when it has one (v256), else its name. */}
                {logo ? (
                  showImage && (
                    <View style={[wideStyles.logoBox, bar && wideStyles.aboveBar]}>
                      <LogoImage uri={posterUrl(logo, "w342")} height={Math.round(height * 0.22)} maxWidth={Math.round(width * 0.55)} />
                    </View>
                  )
                ) : (
                  <Text numberOfLines={1} style={[wideStyles.title, bar && wideStyles.aboveBar]}>
                    {pickText(movie.titleAr, movie.titleEn, clang)}
                  </Text>
                )}
                {bar && (
                  <View style={wideStyles.track}>
                    <View style={[wideStyles.fill, { width: `${Math.max(3, Math.round(resume!.fraction! * 100))}%` }]} />
                  </View>
                )}
              </View>
            </View>
            {/* One Text per fact: joined into one string, Arabic and Latin facts reorder (bidi). */}
            <View style={wideStyles.metaRow}>
              {meta.map((fact, i) => (
                <React.Fragment key={i}>
                  {i > 0 && <View style={wideStyles.metaDot} />}
                  <Text numberOfLines={1} style={[wideStyles.meta, focused && wideStyles.metaFocused]}>
                    {fact}
                  </Text>
                </React.Fragment>
              ))}
            </View>
          </>
        )}
      </Focusable>
    );
  })
);

const WIDE_FADE = ["rgba(0,0,0,0)", "rgba(0,0,0,0.35)", "rgba(0,0,0,0.85)"];
const WIDE_FADE_AT = [0, 0.4, 1];
const wideStyles = StyleSheet.create({
  frame: { width: "100%", borderRadius: s(14), backgroundColor: colors.cardBg },
  clip: { flex: 1, borderRadius: s(14), overflow: "hidden" },
  image: { width: "100%", height: "100%" },
  fade: { position: "absolute", left: 0, right: 0, bottom: 0, height: "55%" },
  logoBox: { position: "absolute", left: s(14), bottom: s(12) },
  aboveBar: { bottom: s(28) },
  track: { position: "absolute", left: s(14), right: s(14), bottom: s(13), height: s(5), borderRadius: s(3), overflow: "hidden", backgroundColor: "rgba(255,255,255,0.35)" },
  fill: { height: "100%", borderRadius: s(3), backgroundColor: "#fff" },
  title: {
    position: "absolute",
    left: s(14),
    right: s(14),
    bottom: s(10),
    color: "#fff",
    fontSize: fs(19),
    fontFamily: font.black,
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  metaRow: { flexDirection: "row", alignItems: "center", gap: s(7), marginTop: s(9), overflow: "hidden" },
  metaDot: { width: s(3), height: s(3), borderRadius: s(2), backgroundColor: "rgba(255,255,255,0.45)" },
  meta: { color: "rgba(255,255,255,0.55)", fontSize: fs(13), fontFamily: font.semiBold },
  metaFocused: { color: "#fff" },
});

export default React.memo(MovieCard);
