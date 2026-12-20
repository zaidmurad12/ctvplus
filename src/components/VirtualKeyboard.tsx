import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { Globe, Delete, ChevronLeft, ChevronRight, Space, Eraser } from "lucide-react-native";
import Focusable from "./Focusable";
import { font } from "../theme";
import { s, fs } from "../scale";

// Nine keys per row, every row full (no short last row), with the digits on top. Letters are in plain
// alphabetical order - the quickest layout for a remote control, where you scan by knowing the alphabet
// rather than by remembering where a typist's keys sit. Arabic reads right-to-left, so each Arabic row is
// mirrored: ا sits at the right edge and the run continues leftwards. English runs left to right, and its
// last row's ninth key is the "TH" digraph.
//
// Arabic uses all 36 keys of the 4x9 grid: the 28 letters, ى ة ء, and the hamza forms أ إ آ ؤ ئ. Plain ا
// leads the first row (it is the most common letter and is what "ال" needs); "لا" has no key of its own
// since it is just ل then ا.
const COLUMNS = 9;
const AR_LOGICAL_ROWS: string[][] = [
  ["ا", "أ", "ب", "ت", "ث", "ج", "ح", "خ", "د"],
  ["ذ", "ر", "ز", "س", "ش", "ص", "ض", "ط", "ظ"],
  ["ع", "غ", "ف", "ق", "ك", "ل", "م", "ن", "ه"],
  ["و", "ي", "ة", "ى", "ء", "إ", "آ", "ؤ", "ئ"],
];
const AR_ROWS: string[][] = AR_LOGICAL_ROWS.map((row) => [...row].reverse());
const EN_ROWS: string[][] = [
  Array.from("ABCDEFGHI"),
  Array.from("JKLMNOPQR"),
  [...Array.from("STUVWXYZ"), "TH"],
];
// Latin letters and digits sit visibly smaller than Arabic glyphs at the same font size, so they get a
// larger one to fill the key.
const LATIN_LETTER = /^[a-z]$/i;
const DIGIT = /^[0-9]$/;
const ARABIC_LETTER = /[؀-ۿ]/;
const NUMBER_ROW = Array.from("1234567890");
const SYMBOL_ROWS: string[][] = (() => {
  const chars = Array.from(".,-_@'!?/():;\"");
  const rows: string[][] = [];
  for (let i = 0; i < chars.length; i += COLUMNS) rows.push(chars.slice(i, i + COLUMNS));
  return rows;
})();
// Sign-in (Settings > Cinemana account): passwords can use more symbols than a search ever needs.
const LOGIN_SYMBOL_ROWS: string[][] = (() => {
  const chars = Array.from(".@-_!#$%&*+=?/:;~^()[]{}<>,'\"|\`");
  const rows: string[][] = [];
  for (let i = 0; i < chars.length; i += COLUMNS) rows.push(chars.slice(i, i + COLUMNS));
  return rows;
})();

interface Props {
  onKey: (ch: string) => void;
  onBackspace: () => void;
  onSpace: () => void;
  // Keys per row (default 9). The letters keep their alphabetical order and simply wrap at this
  // width - Search's narrow column uses 6.
  columns?: number;
  // "login": English first; a one-letter capital key (passwords are case-sensitive, search isn't),
  // Arabic still a press away, ".com", cursor keys and the extra password symbols.
  mode?: "search" | "login";
  // Login mode: move the text cursor one character (-1 left / +1 right).
  onCursor?: (step: -1 | 1) => void;
  // Search: empties the whole query in one press (a "clear" key next to delete).
  onClear?: () => void;
}

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
const AR_FLAT = AR_LOGICAL_ROWS.flat();
// v294: the search keyboard shows English in small letters (what it types anyway).
const EN_ROWS_LOWER: string[][] = EN_ROWS.map((row) => row.map((k) => k.toLowerCase()));
const EN_FLAT = EN_ROWS_LOWER.flat();
const SYMBOL_FLAT = SYMBOL_ROWS.flat();

// v293: three groups on one rounded panel - the digits on a slimmer row of their own, a hairline,
// the letters, and the control row (symbols / language / space / delete / clear) whose keys carry an
// icon and a word. Each key is its own rounded tile; the small gutter comes out of its cell.
const KEY_GUTTER = s(3);
// v294: less rounded (was radius.button s(12)) and shorter keys, so the panel reads wider than tall.
const KEY_RADIUS = s(6);
const KEY_H = s(40);
const KEY_H_DIGIT = s(34);
const KEY_H_TALL = s(44);

// The system's own on-screen keyboard is what a focused TextInput would normally bring up -
// built as a real in-app D-pad-navigable keyboard instead so both Arabic and English are
// always available from the remote regardless of which one the OS keyboard defaults to, and
// regardless of the app's own current UI language (the toggle here is independent of it).
// Memoized: typing changes the search query, and without this every key press re-rendered all of
// the keyboard's ~45 keys - slow on the TV, and each re-render could re-apply the first key's
// preferred focus, pulling focus back to it mid-typing ("control lost while typing").
export default React.memo(VirtualKeyboard);

function VirtualKeyboard({ onKey, onBackspace, onSpace, columns = COLUMNS, mode = "search", onCursor, onClear }: Props) {
  const login = mode === "login";
  const [kbLang, setKbLang] = useState<"ar" | "en">(login ? "en" : "ar");
  const [showSymbols, setShowSymbols] = useState(false);
  const [caps, setCaps] = useState(false);
  // The first key asks for focus only briefly - when the keyboard first appears or its layout
  // switches (the key that had focus is gone then) - never again while typing.
  const [claimFocus, setClaimFocus] = useState(true);
  useEffect(() => {
    setClaimFocus(true);
    const timer = setTimeout(() => setClaimFocus(false), 700);
    return () => clearTimeout(timer);
  }, [kbLang, showSymbols]);
  const rows = React.useMemo(() => {
    if (login) {
      if (showSymbols) return LOGIN_SYMBOL_ROWS;
      if (kbLang === "ar") return AR_ROWS;
      const letters = EN_ROWS.map((row) => row.filter((k) => k !== "TH"));
      return caps ? letters : letters.map((row) => row.map((k) => k.toLowerCase()));
    }
    if (columns === COLUMNS) return showSymbols ? SYMBOL_ROWS : kbLang === "ar" ? AR_ROWS : EN_ROWS_LOWER;
    if (showSymbols) return chunk(SYMBOL_FLAT, columns);
    // Arabic rows read right-to-left, so each wrapped row is mirrored like the 9-wide ones.
    return kbLang === "ar" ? chunk(AR_FLAT, columns).map((r) => [...r].reverse()) : chunk(EN_FLAT, columns);
  }, [columns, showSymbols, kbLang, login, caps]);
  // The full-width keyboard keeps all ten digits on one row (as it always had); only the narrow one wraps.
  const numberRows = React.useMemo(() => (columns >= COLUMNS ? [NUMBER_ROW] : chunk(NUMBER_ROW, columns)), [columns]);
  const rtl = !showSymbols && kbLang === "ar";
  const preferredKey = showSymbols ? "." : kbLang === "ar" ? "ا" : login && caps ? "A" : "a";
  // The English keys are drawn in capitals but typed as lowercase (search is case-insensitive); the
  // sign-in keyboard types exactly what it shows.
  // The capital key covers ONE letter, then the keys go back to small letters.
  const typeKey = (ch: string) => {
    if (!login) return onKey(/^[A-Z]+$/.test(ch) ? ch.toLowerCase() : ch);
    onKey(ch);
    if (caps && /^[A-Z]$/.test(ch)) setCaps(false);
  };
  const loginControls = login ? 1 + (!showSymbols && kbLang === "en" ? 1 : 0) + (!showSymbols ? 1 : 0) + 1 + 2 + 1 : 0;

  const ar = kbLang === "ar";
  // Search's control row: symbols 1.5, language 1 (the globe alone), delete 1.25, clear 1.25 - space
  // takes the rest.
  const clearKey = !login && !!onClear;
  const searchSpace = columns - 1.5 - (showSymbols ? 0 : 1) - 1.25 - (clearKey ? 1.25 : 0);

  return (
    <View style={styles.panel}>
      {/* The narrow (wrapped) layout has no digit rows - the remote's own number keys type digits. */}
      {columns >= COLUMNS && (
        <>
          {numberRows.map((nums, i) => (
            <Row key={`n${i}`} keys={nums} onKey={typeKey} tone="digit" columns={Math.max(columns, nums.length)} />
          ))}
          <View style={styles.hairline} />
        </>
      )}

      {rows.map((row, ri) => (
        <Row
          key={`${showSymbols}-${kbLang}-${ri}`}
          keys={row}
          onKey={typeKey}
          rtl={rtl}
          columns={columns}
          preferredKey={ri === 0 && claimFocus ? preferredKey : undefined}
        />
      ))}

      <View style={[styles.row, styles.controlRow]}>
        <Key
          label={showSymbols ? (ar ? "أ ب ت" : "ABC") : "#+="}
          flexGrow={login ? 1 : 1.5}
          tall
          tone="control"
          onPress={() => setShowSymbols((v) => !v)}
        />
        {login && !showSymbols && kbLang === "en" && (
          <Key label={caps ? "ABC" : "abc"} flexGrow={1} tall tone="control" onPress={() => setCaps((v) => !v)} />
        )}
        {!showSymbols && (
          <Key
            // Search: the globe alone (v294); sign-in: the language it switches TO next to it.
            label={login ? (ar ? "EN" : "ع") : ""}
            icon={Globe}
            flexGrow={1}
            tall
            tone="control"
            onPress={() => setKbLang((l) => (l === "ar" ? "en" : "ar"))}
          />
        )}
        {login && <Key label=".com" flexGrow={1} tall tone="control" onPress={() => onKey(".com")} />}
        {login && <Key label="" icon={ChevronLeft} flexGrow={1} tall tone="control" onPress={() => onCursor?.(-1)} />}
        {login && <Key label="" icon={ChevronRight} flexGrow={1} tall tone="control" onPress={() => onCursor?.(1)} />}
        <Key
          label={ar ? "مسافة" : "Space"}
          icon={Space}
          flexGrow={login ? Math.max(1, columns - loginControls) : searchSpace}
          tall
          tone="control"
          onPress={onSpace}
        />
        <Key label="" icon={Delete} flexGrow={login ? 1 : 1.25} tall tone="control" onPress={onBackspace} />
        {clearKey && <Key label="" icon={Eraser} flexGrow={1.25} tall tone="control" onPress={onClear!} />}
      </View>
    </View>
  );
}

function Row({
  keys,
  onKey,
  preferredKey,
  rtl,
  tone,
  columns = COLUMNS,
}: {
  columns?: number;
  keys: string[];
  onKey: (ch: string) => void;
  preferredKey?: string;
  rtl?: boolean;
  tone?: "letter" | "digit" | "control";
}) {
  // Empty cells keep a short row's keys the same width as a full row's; an Arabic row starts at the
  // right edge, so its filler goes on the left.
  const pads = Array.from({ length: Math.max(0, columns - keys.length) }, (_, i) => <View key={`pad${i}`} style={styles.padCell} />);
  return (
    <View style={styles.row}>
      {rtl && pads}
      {keys.map((ch, i) => (
        <Key
          // By position, not by character: the sign-in keyboard's capital key relabels the same keys
          // (a -> A and back), and keying on the character remounted the focused key - focus lost.
          key={i}
          label={ch}
          flexGrow={1}
          onPress={() => onKey(ch)}
          hasTVPreferredFocus={ch === preferredKey}
          tone={tone}
        />
      ))}
      {!rtl && pads}
    </View>
  );
}

function Key({
  label,
  onPress,
  flexGrow,
  icon: Icon,
  hasTVPreferredFocus,
  tall,
  tone = "letter",
}: {
  label: string;
  onPress: () => void;
  flexGrow: number;
  icon?: typeof Globe;
  hasTVPreferredFocus?: boolean;
  tall?: boolean;
  // Digits, letters and the control keys each get their own shade, so the three groups read apart.
  tone?: "letter" | "digit" | "control";
}) {
  // A plain flex-grow View does the row-sharing (Focusable's `style` only reaches its inner view);
  // Focusable inside it just fills that space.
  return (
    <View style={[styles.cell, tone === "digit" && styles.cellDigit, tall && styles.cellTall, { flexGrow, flexBasis: 0 }]}>
      <Focusable onPress={onPress} scaleTo={1} hasTVPreferredFocus={hasTVPreferredFocus} style={styles.keyTouch} focusRadius={KEY_RADIUS}>
        {(focused: boolean) => (
          <View style={[styles.key, tone === "digit" && styles.keyDigit, tone === "control" && styles.keyControl, focused && styles.keyFocused]}>
            {Icon ? (
              <View style={styles.iconKey}>
                <Icon size={s(20)} strokeWidth={2.2} color={focused ? "#000" : "#e4e4e7"} />
                {!!label && <Text style={[styles.iconKeyLabel, focused && styles.keyTextFocused]}>{label}</Text>}
              </View>
            ) : (
              <Text
                style={[
                  styles.keyText,
                  tone === "control" && styles.keyTextControl,
                  LATIN_LETTER.test(label) && styles.keyTextLatin,
                  DIGIT.test(label) && styles.keyTextDigit,
                  ARABIC_LETTER.test(label) && tone !== "control" && styles.keyTextArabic,
                  focused && styles.keyTextFocused,
                ]}
              >
                {label}
              </Text>
            )}
          </View>
        )}
      </Focusable>
    </View>
  );
}

const styles = StyleSheet.create({
  // One deep panel with a faint edge; solid colours, not rgba (see theme.ts on why).
  panel: {
    marginTop: s(14),
    padding: s(10),
    borderRadius: s(12),
    backgroundColor: "#0e0e11",
    borderWidth: 1,
    borderColor: "#1c1c21",
  },
  row: { flexDirection: "row" },
  controlRow: { marginTop: s(6) },
  hairline: { height: 1, marginHorizontal: s(6), marginVertical: s(6), backgroundColor: "#1f1f25" },
  padCell: { flexGrow: 1, flexBasis: 0, height: KEY_H },
  cell: { height: KEY_H, padding: KEY_GUTTER },
  cellDigit: { height: KEY_H_DIGIT },
  cellTall: { height: KEY_H_TALL },
  keyTouch: { width: "100%", height: "100%" },
  // Every key is a rounded tile filled from the first frame, so its corners stay round when focus
  // turns it white.
  key: { flex: 1, borderRadius: KEY_RADIUS, alignItems: "center", justifyContent: "center", backgroundColor: "#1c1c21" },
  keyDigit: { backgroundColor: "#141418" },
  keyControl: { backgroundColor: "#2a2a31" },
  keyFocused: { backgroundColor: "#fff" },
  // No font padding and vertically centred - the glyph sits in the middle of the key, not high in it.
  keyText: { color: "#f4f4f5", fontSize: fs(15), fontFamily: font.semiBold, includeFontPadding: false, textAlignVertical: "center", textAlign: "center" },
  keyTextControl: { color: "#e4e4e7", fontSize: fs(15), fontFamily: font.bold },
  // Latin letters and digits sit visibly smaller than Arabic glyphs at the same size.
  keyTextLatin: { fontSize: fs(19) },
  keyTextDigit: { fontSize: fs(16), color: "#a1a1aa" },
  keyTextArabic: { fontSize: fs(20) },
  keyTextFocused: { color: "#000" },
  iconKey: { flexDirection: "row", alignItems: "center", gap: s(8) },
  iconKeyLabel: { color: "#e4e4e7", fontSize: fs(14), fontFamily: font.bold, includeFontPadding: false },
});
