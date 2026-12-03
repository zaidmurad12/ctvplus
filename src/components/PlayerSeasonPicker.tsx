import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { ChevronDown, ChevronUp } from "lucide-react-native";
import type { Season } from "../api";
import { seasonLabel } from "./SeasonButtonFace";
import type { Lang } from "../i18n";
import { button, colors, font, radius } from "../theme";
import { s, fs } from "../scale";

// The season button in the player's episode row - no dropdown: the choice happens inside the button
// itself. A plain pill ("Season 2  ⌄") that turns white when the D-pad reaches it; OK makes it
// active (arrows above and below, a 2 / 5 counter), up/down change the season shown in it, OK
// switches to that season, Back cancels. Driven entirely by VideoPlayer's JS state.
export default function PlayerSeasonPicker({
  season,
  seasons,
  pickIndex,
  lang,
  focused,
  open,
}: {
  season: Season;
  seasons: Season[];
  pickIndex: number;
  lang: Lang;
  focused: boolean;
  open: boolean;
}) {
  const single = seasons.length < 2;
  const index = Math.max(0, Math.min(pickIndex, seasons.length - 1));
  const shown = open && !single ? seasons[index] ?? season : season;
  const canUp = index > 0;
  const canDown = index < seasons.length - 1;
  return (
    <View style={styles.wrap}>
      {open && !single && (
        <View style={[styles.arrow, styles.arrowUp, !canUp && styles.arrowOff]}>
          <ChevronUp size={s(18)} color="#fff" strokeWidth={2.6} />
        </View>
      )}
      <View style={[styles.button, focused && !open && styles.buttonFocused, open && styles.buttonOpen]}>
        <Text style={[styles.label, focused && !open && styles.labelFocused, open && styles.labelOpen]}>{seasonLabel(shown, lang)}</Text>
        {!single && (
          <>
            <View style={[styles.divider, focused && !open && styles.dividerFocused, open && styles.dividerOpen]} />
            {open ? (
              <Text style={styles.counter}>{`${index + 1} / ${seasons.length}`}</Text>
            ) : (
              <ChevronDown size={s(16)} color={focused ? "#000" : colors.textSecondary} strokeWidth={2.4} />
            )}
          </>
        )}
      </View>
      {open && !single && (
        <View style={[styles.arrow, styles.arrowDown, !canDown && styles.arrowOff]}>
          <ChevronDown size={s(18)} color="#fff" strokeWidth={2.6} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", alignSelf: "flex-start" },
  // Outside the button's own layout (absolute), so starting to choose never moves the cards.
  arrow: { position: "absolute", left: 0, right: 0, height: s(18), alignItems: "center", justifyContent: "center" },
  arrowUp: { top: -s(20) },
  arrowDown: { bottom: -s(18) },
  arrowOff: { opacity: 0.2 },
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: s(12),
    height: s(44),
    minWidth: s(150),
    justifyContent: "center",
    paddingHorizontal: s(20),
    borderRadius: radius.button,
    backgroundColor: button.rest,
    borderWidth: 2,
    borderColor: "transparent",
  },
  buttonFocused: { backgroundColor: button.focused, borderColor: button.focused },
  // Choosing: white outline, black fill - clearly "active" yet different from merely focused.
  buttonOpen: { backgroundColor: "#000", borderColor: "#fff", borderWidth: 2 },
  label: { color: "#fff", fontSize: fs(15), fontFamily: font.semiBold, includeFontPadding: false },
  labelFocused: { color: "#000" },
  labelOpen: { color: "#fff" },
  divider: { width: 1, height: s(18), backgroundColor: "rgba(255,255,255,0.25)" },
  dividerFocused: { backgroundColor: "rgba(0,0,0,0.2)" },
  dividerOpen: { backgroundColor: "rgba(255,255,255,0.35)" },
  counter: { color: colors.textSecondary, fontSize: fs(12.5), fontFamily: font.semiBold, includeFontPadding: false },
});
