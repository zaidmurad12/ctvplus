import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Check, ChevronDown, ChevronUp } from "lucide-react-native";
import type { Season } from "../api";
import { seasonLabel } from "./SeasonButtonFace";
import type { Lang } from "../i18n";
import { colors, font } from "../theme";
import { s, fs } from "../scale";

// How many seasons the open list shows at once, around the current one.
const VISIBLE = 5;

// The season button in the player's episode row. A plain pill ("Season 2  ⌄") that turns white
// when the D-pad reaches it; pressing OK opens a short list of the seasons above it (the current one
// checked), and up/down move through that list - the episodes below follow right away. Driven
// entirely by VideoPlayer's JS state, like every other control in the player.
export default function PlayerSeasonPicker({
  season,
  seasons,
  lang,
  focused,
  open,
}: {
  season: Season;
  seasons: Season[];
  lang: Lang;
  focused: boolean;
  open: boolean;
}) {
  const index = Math.max(0, seasons.findIndex((sn) => sn.number === season.number));
  const start = Math.max(0, Math.min(index - Math.floor(VISIBLE / 2), seasons.length - VISIBLE));
  const shown = seasons.slice(start, start + VISIBLE);
  const single = seasons.length < 2;
  return (
    <View style={styles.wrap}>
      {open && !single && (
        <View style={styles.list}>
          {start > 0 && <ChevronUp size={s(14)} color={colors.textMuted} style={styles.more} />}
          {shown.map((sn) => {
            const current = sn.number === season.number;
            return (
              <View key={sn.id} style={[styles.item, current && styles.itemCurrent]}>
                <Text numberOfLines={1} style={[styles.itemText, current && styles.itemTextCurrent]}>
                  {seasonLabel(sn, lang)}
                </Text>
                {current && <Check size={s(14)} color="#000" strokeWidth={3} />}
              </View>
            );
          })}
          {start + VISIBLE < seasons.length && <ChevronDown size={s(14)} color={colors.textMuted} style={styles.more} />}
        </View>
      )}
      <View style={[styles.button, focused && !open && styles.buttonFocused, open && styles.buttonOpen]}>
        <Text style={[styles.label, focused && !open && styles.labelFocused]}>{seasonLabel(season, lang)}</Text>
        {!single && (
          <>
            <View style={[styles.divider, focused && !open && styles.dividerFocused]} />
            {open ? (
              <ChevronUp size={s(16)} color="#fff" strokeWidth={2.4} />
            ) : (
              <ChevronDown size={s(16)} color={focused ? "#000" : colors.textSecondary} strokeWidth={2.4} />
            )}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "flex-start" },
  // Opens upward over the video, so the episode cards below never move.
  list: {
    position: "absolute",
    bottom: "100%",
    left: 0,
    marginBottom: s(10),
    minWidth: s(200),
    padding: s(6),
    gap: s(4),
    borderRadius: s(14),
    backgroundColor: "#141414",
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  more: { alignSelf: "center" },
  item: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: s(16),
    paddingHorizontal: s(14),
    paddingVertical: s(8),
    borderRadius: s(10),
  },
  itemCurrent: { backgroundColor: "#fff" },
  itemText: { color: colors.textSecondary, fontSize: fs(14), fontFamily: font.semiBold },
  itemTextCurrent: { color: "#000" },
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: s(12),
    height: s(44),
    paddingHorizontal: s(20),
    borderRadius: s(22),
    backgroundColor: "rgba(20,20,20,0.85)",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.22)",
  },
  buttonFocused: { backgroundColor: "#fff", borderColor: "#fff" },
  buttonOpen: { borderColor: "#fff" },
  label: { color: "#fff", fontSize: fs(15), fontFamily: font.semiBold, includeFontPadding: false },
  labelFocused: { color: "#000" },
  divider: { width: 1, height: s(18), backgroundColor: "rgba(255,255,255,0.25)" },
  dividerFocused: { backgroundColor: "rgba(0,0,0,0.2)" },
});
