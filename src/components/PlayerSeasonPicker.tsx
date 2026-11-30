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
          <View style={styles.listHeader}>
            <Text style={styles.listTitle}>{lang === "ar" ? "المواسم" : "Seasons"}</Text>
            <Text style={styles.listCount}>{`${index + 1} / ${seasons.length}`}</Text>
          </View>
          {start > 0 && <ChevronUp size={s(14)} color={colors.textFaint} style={styles.more} />}
          {shown.map((sn) => {
            const current = sn.number === season.number;
            return (
              <View key={sn.id} style={[styles.item, current && styles.itemCurrent]}>
                <View style={styles.itemCheck}>{current && <Check size={s(14)} color="#000" strokeWidth={3} />}</View>
                <Text numberOfLines={1} style={[styles.itemText, current && styles.itemTextCurrent]}>
                  {seasonLabel(sn, lang)}
                </Text>
                <Text style={[styles.itemMeta, current && styles.itemMetaCurrent]}>
                  {lang === "ar" ? `${sn.episodes.length} حلقة` : `${sn.episodes.length} ep`}
                </Text>
              </View>
            );
          })}
          {start + VISIBLE < seasons.length && <ChevronDown size={s(14)} color={colors.textFaint} style={styles.more} />}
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
    marginBottom: s(12),
    width: s(280),
    paddingHorizontal: s(8),
    paddingTop: s(10),
    paddingBottom: s(8),
    gap: s(2),
    borderRadius: s(16),
    backgroundColor: "rgba(16,16,18,0.96)",
    borderWidth: 1,
    borderColor: "#2a2a2e",
  },
  listHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: s(12),
    paddingBottom: s(8),
    marginBottom: s(4),
    borderBottomWidth: 1,
    borderBottomColor: "#26262a",
  },
  listTitle: { color: "#fff", fontSize: fs(14), fontFamily: font.semiBold },
  listCount: { color: colors.textFaint, fontSize: fs(12), fontFamily: font.regular },
  more: { alignSelf: "center", marginVertical: s(2) },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: s(10),
    height: s(42),
    paddingHorizontal: s(12),
    borderRadius: s(21),
  },
  itemCurrent: { backgroundColor: "#fff" },
  itemCheck: { width: s(16), alignItems: "center" },
  itemText: { flex: 1, color: colors.textSecondary, fontSize: fs(14), fontFamily: font.semiBold },
  itemTextCurrent: { color: "#000" },
  itemMeta: { color: colors.textFaint, fontSize: fs(12), fontFamily: font.regular },
  itemMetaCurrent: { color: "rgba(0,0,0,0.55)" },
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
