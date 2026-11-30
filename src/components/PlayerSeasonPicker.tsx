import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { ChevronDown, ChevronUp } from "lucide-react-native";
import type { Season } from "../api";
import { seasonLabel } from "./SeasonButtonFace";
import type { Lang } from "../i18n";
import { colors, font } from "../theme";
import { s, fs } from "../scale";

// How many seasons the open list shows at once, around the highlighted one.
const VISIBLE = 6;

// The season button in the player's episode row. A plain pill ("Season 2  ⌄") that turns white when
// the D-pad reaches it. OK opens the list above it: up/down move the highlight (the white row), OK
// switches to that season, Back closes the list without changing anything. The season being shown
// now keeps a small dot. Driven entirely by VideoPlayer's JS state, like every player control.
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
  const highlight = Math.max(0, Math.min(pickIndex, seasons.length - 1));
  const start = Math.max(0, Math.min(highlight - Math.floor(VISIBLE / 2), seasons.length - VISIBLE));
  const shown = seasons.slice(start, start + VISIBLE);
  const single = seasons.length < 2;
  const ar = lang === "ar";
  return (
    <View style={styles.wrap}>
      {open && !single && (
        <View style={styles.list}>
          <View style={styles.listHeader}>
            <Text style={styles.listTitle}>{ar ? "اختر الموسم" : "Choose a season"}</Text>
            <Text style={styles.listCount}>{`${highlight + 1} / ${seasons.length}`}</Text>
          </View>
          <View style={[styles.moreSlot, start === 0 && styles.hiddenSlot]}>
            <ChevronUp size={s(16)} color={colors.textMuted} strokeWidth={2.4} />
          </View>
          {shown.map((sn, i) => {
            const isHighlight = start + i === highlight;
            const isCurrent = sn.number === season.number;
            return (
              <View key={sn.id} style={[styles.item, isHighlight && styles.itemHighlight]}>
                <View style={[styles.currentDot, isCurrent && (isHighlight ? styles.currentDotDark : styles.currentDotOn)]} />
                <Text numberOfLines={1} style={[styles.itemText, isCurrent && styles.itemTextCurrent, isHighlight && styles.itemTextHighlight]}>
                  {seasonLabel(sn, lang)}
                </Text>
                <Text style={[styles.itemMeta, isHighlight && styles.itemMetaHighlight]}>
                  {ar ? `${sn.episodes.length} حلقة` : `${sn.episodes.length} ep`}
                </Text>
              </View>
            );
          })}
          <View style={[styles.moreSlot, start + VISIBLE >= seasons.length && styles.hiddenSlot]}>
            <ChevronDown size={s(16)} color={colors.textMuted} strokeWidth={2.4} />
          </View>
          <Text style={styles.footer}>{ar ? "OK للاختيار  •  رجوع للإلغاء" : "OK to choose  •  Back to cancel"}</Text>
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
    width: s(300),
    paddingHorizontal: s(10),
    paddingTop: s(14),
    paddingBottom: s(10),
    borderRadius: s(18),
    backgroundColor: "rgba(14,14,16,0.97)",
    borderWidth: 1,
    borderColor: "#2a2a2e",
  },
  listHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: s(10),
    marginBottom: s(4),
  },
  listTitle: { color: "#fff", fontSize: fs(15), fontFamily: font.semiBold },
  listCount: { color: colors.textMuted, fontSize: fs(12.5), fontFamily: font.semiBold },
  moreSlot: { height: s(18), alignItems: "center", justifyContent: "center" },
  hiddenSlot: { opacity: 0 },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: s(12),
    height: s(46),
    paddingHorizontal: s(14),
    borderRadius: s(23),
    marginVertical: s(1),
  },
  itemHighlight: { backgroundColor: "#fff" },
  currentDot: { width: s(7), height: s(7), borderRadius: s(4), backgroundColor: "transparent" },
  currentDotOn: { backgroundColor: "#fff" },
  currentDotDark: { backgroundColor: "#000" },
  itemText: { flex: 1, color: colors.textSecondary, fontSize: fs(15), fontFamily: font.semiBold, includeFontPadding: false },
  itemTextCurrent: { color: "#fff" },
  itemTextHighlight: { color: "#000" },
  itemMeta: { color: colors.textFaint, fontSize: fs(12.5), fontFamily: font.regular },
  itemMetaHighlight: { color: "rgba(0,0,0,0.55)" },
  footer: { color: colors.textFaint, fontSize: fs(11.5), fontFamily: font.regular, textAlign: "center", marginTop: s(6) },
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
