import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { Globe, Delete, ChevronLeft, ChevronRight } from "lucide-react-native";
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
}

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
const AR_FLAT = AR_LOGICAL_ROWS.flat();
const EN_FLAT = EN_ROWS.flat();
const SYMBOL_FLAT = SYMBOL_ROWS.flat();

// Three separate bordered grids with a gap between them - digits on top, letters in the middle, the
// control row (symbols / language / space / delete) at the bottom. Only the keyboard's OUTER corners
// are rounded (the top corners of the digit grid at 1 and 0, the bottom corners of the control grid);
// the letter grid stays square.
const BLOCK_GAP = s(10);
// Each key is its own rounded tile inside a cell the same size the grid cells used to be - the
// small gutter comes out of the cell, so the keyboard keeps exactly its old footprint.
const KEY_GUTTER = s(2.5);
const KEY_RADIUS = s(8);
// Key heights (were 40 / 48) - a little taller for easier reading and aiming.
const KEY_H = s(46);
const KEY_H_TALL = s(52);

// The system's own on-screen keyboard is what a focused TextInput would normally bring up -
// built as a real in-app D-pad-navigable keyboard instead so both Arabic and English are
// always available from the remote regardless of which one the OS keyboard defaults to, and
// regardless of the app's own current UI language (the toggle here is independent of it).
// Memoized: typing changes the search query, and without this every key press re-rendered all of
// the keyboard's ~45 keys - slow on the TV, and each re-render could re-apply the first key's
// preferred focus, pulling focus back to it mid-typing ("control lost while typing").
export default React.memo(VirtualKeyboard);

function VirtualKeyboard({ onKey, onBackspace, onSpace, columns = COLUMNS, mode = "search", onCursor }: Props) {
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
    if (columns === COLUMNS) return showSymbols ? SYMBOL_ROWS : kbLang === "ar" ? AR_ROWS : EN_ROWS;
    if (showSymbols) return chunk(SYMBOL_FLAT, columns);
    // Arabic rows read right-to-left, so each wrapped row is mirrored like the 9-wide ones.
    return kbLang === "ar" ? chunk(AR_FLAT, columns).map((r) => [...r].reverse()) : chunk(EN_FLAT, columns);
  }, [columns, showSymbols, kbLang, login, caps]);
  // The full-width keyboard keeps all ten digits on one row (as it always had); only the narrow one wraps.
  const numberRows = React.useMemo(() => (columns >= COLUMNS ? [NUMBER_ROW] : chunk(NUMBER_ROW, columns)), [columns]);
  const rtl = !showSymbols && kbLang === "ar";
  const preferredKey = showSymbols ? "." : kbLang === "ar" ? "ا" : login && !caps ? "a" : "A";
  // The English keys are drawn in capitals but typed as lowercase (search is case-insensitive); the
  // sign-in keyboard types exactly what it shows.
  // The capital key covers ONE letter, then the keys go back to small letters.
  const typeKey = (ch: string) => {
    if (!login) return onKey(/^[A-Z]+$/.test(ch) ? ch.toLowerCase() : ch);
    onKey(ch);
    if (caps && /^[A-Z]$/.test(ch)) setCaps(false);
  };
  const loginControls = login ? 1 + (!showSymbols && kbLang === "en" ? 1 : 0) + (!showSymbols ? 1 : 0) + 1 + 2 + 1 : 0;

  return (
    <View style={styles.panel}>
      {/* The narrow (wrapped) layout has no digit rows - the remote's own number keys type digits. */}
      {columns >= COLUMNS && (
      <View style={[styles.block, styles.blockTop]}>
        {numberRows.map((nums, i) => (
          <Row key={`n${i}`} keys={nums} onKey={typeKey} lastRow={i === numberRows.length - 1} tone="digit" columns={Math.max(columns, nums.length)} />
        ))}
      </View>
      )}

      <View style={styles.block}>
        {rows.map((row, ri) => (
          <Row
            key={`${showSymbols}-${kbLang}-${ri}`}
            keys={row}
            onKey={typeKey}
            rtl={rtl}
            lastRow={ri === rows.length - 1}
            columns={columns}
            preferredKey={ri === 0 && claimFocus ? preferredKey : undefined}
          />
        ))}
      </View>

      <View style={[styles.block, styles.blockBottom]}>
        <View style={styles.row}>
          <Key
            label={showSymbols ? (kbLang === "ar" ? "أب" : "ABC") : "#+="}
            flexGrow={1}
            tall
            tone="control"
            lastRow
            large
            onPress={() => setShowSymbols((v) => !v)}
          />
          {login && !showSymbols && kbLang === "en" && (
            <Key label={caps ? "ABC" : "abc"} flexGrow={1} tall tone="control" lastRow large onPress={() => setCaps((v) => !v)} />
          )}
          {!showSymbols && (
            <Key
              // The language the key switches TO, next to the globe (Apple TV shows the globe alone,
              // which left it unclear what pressing it would do).
              label={kbLang === "ar" ? "EN" : "ع"}
              icon={Globe}
              flexGrow={1}
              tall
              tone="control"
              lastRow
              onPress={() => setKbLang((l) => (l === "ar" ? "en" : "ar"))}
            />
          )}
          {login && <Key label=".com" flexGrow={1} tall lastRow large tone="control" onPress={() => onKey(".com")} />}
          {login && <Key label="" icon={ChevronLeft} flexGrow={1} tall lastRow tone="control" onPress={() => onCursor?.(-1)} />}
          {login && <Key label="" icon={ChevronRight} flexGrow={1} tall lastRow tone="control" onPress={() => onCursor?.(1)} />}
          <Key
            label={kbLang === "ar" ? "مسافة" : "space"}
            flexGrow={login ? Math.max(1, columns - loginControls) : showSymbols ? columns - 2 : columns - 3}
            tall
            lastRow
            large
            tone="control"
            onPress={onSpace}
          />
          <Key label="" icon={Delete} flexGrow={1} tall lastRow lastCol tone="control" onPress={onBackspace} />
        </View>
      </View>
    </View>
  );
}

function Row({
  keys,
  onKey,
  preferredKey,
  rtl,
  lastRow,
  tone,
  columns = COLUMNS,
}: {
  columns?: number;
  keys: string[];
  onKey: (ch: string) => void;
  preferredKey?: string;
  rtl?: boolean;
  lastRow?: boolean;
  tone?: "letter" | "digit" | "control";
}) {
  // Empty cells keep a short row's keys the same width as a full row's; an Arabic row starts at the
  // right edge, so its filler goes on the left.
  const padCount = Math.max(0, columns - keys.length);
  const pads = Array.from({ length: padCount }, (_, i) => {
    // The right-most cell of the row carries no right rule (the block's own border is there).
    const isEdge = rtl ? false : i === padCount - 1;
    return <View key={`pad${i}`} style={[styles.padCell, isEdge && styles.noRight, lastRow && styles.noBottom]} />;
  });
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
          lastRow={lastRow}
          lastCol={!rtl ? padCount === 0 && i === keys.length - 1 : i === keys.length - 1}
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
  large,
  tone = "letter",
}: {
  label: string;
  onPress: () => void;
  flexGrow: number;
  icon?: typeof Globe;
  hasTVPreferredFocus?: boolean;
  lastRow?: boolean;
  lastCol?: boolean;
  tall?: boolean;
  large?: boolean;
  // Digits, letters and the control keys each get their own shade, so the three groups read apart.
  tone?: "letter" | "digit" | "control";
}) {
  // Focusable's own `style` prop only ever reaches its *inner* Animated.View, not the
  // Pressable wrapping it (the same issue the video player's seek-bar touch targets ran into)
  // - flexGrow passed straight to it has no sized parent within `row` to actually grow into,
  // since the Pressable itself shrink-wraps to content and never adopts that flexGrow. A plain
  // flex-grow View here does the row-sharing; Focusable inside it just fills that space.
  return (
    <View style={[styles.cell, tall && styles.cellTall, { flexGrow, flexBasis: 0 }]}>
      <Focusable onPress={onPress} scaleTo={1} hasTVPreferredFocus={hasTVPreferredFocus} style={styles.keyTouch} focusRadius={KEY_RADIUS}>
        {(focused: boolean) => (
          // No focusShadowTight - keyFocused already turns this solid white, and a white glow
          // behind an already-white fill is redundant at best (rendered as a visible hatch
          // artifact on at least one real device).
          <View
            style={[
              styles.key,
              tone === "digit" && styles.keyDigit,
              tone === "control" && styles.keyControl,
              focused && styles.keyFocused,
            ]}
          >
            {Icon ? (
              <View style={styles.iconKey}>
                <Icon size={s(22)} strokeWidth={2} color={focused ? "#000" : tone === "control" ? "#a1a1aa" : "#fff"} />
                {!!label && <Text style={[styles.iconKeyLabel, focused && styles.keyTextFocused]}>{label}</Text>}
              </View>
            ) : (
              <Text
                style={[
                  styles.keyText,
                  large && styles.keyTextLarge,
                  LATIN_LETTER.test(label) && styles.keyTextLatin,
                  DIGIT.test(label) && styles.keyTextDigit,
                  ARABIC_LETTER.test(label) && styles.keyTextArabic,
                  tone === "control" && styles.keyTextControl,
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
  // v291 (Apple TV style): the keys sit on one rounded dark panel, like the tvOS keyboard. The letters
  // stay plain characters (the owner's "simple" design) - the focused key is a white rounded square;
  // only the control keys (symbols / language / space / delete) get soft chip fills. Solid colours, not
  // rgba (see theme.ts on why).
  panel: {
    marginTop: s(18),
    gap: BLOCK_GAP,
    padding: s(10),
    borderRadius: s(22),
    backgroundColor: "#111113",
    borderWidth: 1,
    borderColor: "#1d1d21",
  },
  block: {},
  blockTop: { borderBottomWidth: 1, borderBottomColor: "#1f1f23", paddingBottom: s(6) },
  blockBottom: { paddingTop: s(2) },
  row: { flexDirection: "row" },
  padCell: { flexGrow: 1, flexBasis: 0, height: KEY_H },
  noRight: {},
  noBottom: {},
  cell: { height: KEY_H, padding: KEY_GUTTER },
  cellTall: { height: KEY_H_TALL },
  keyTouch: { width: "100%", height: "100%" },
  // Solid fills (not rgba over black - see theme.ts on why those render differently per TV), with a
  // darker bottom edge that gives each key a little depth without any shadow/GPU layer.
  key: {
    flex: 1,
    borderRadius: s(10),
    alignItems: "center",
    justifyContent: "center",
    // A (transparent) fill from the first frame keeps the corners round when focus turns it white.
    backgroundColor: "rgba(255,255,255,0)",
  },
  keyDigit: {},
  keyControl: { backgroundColor: "#222226" },
  keyFocused: { backgroundColor: "#fff" },
  keyTextControl: { color: "#a1a1aa" },
  // No font padding and vertically centred - the glyph sits in the middle of the key, not high in it.
  keyText: { color: "#d9d9de", fontSize: fs(14), fontFamily: font.bold, includeFontPadding: false, textAlignVertical: "center", textAlign: "center" },
  keyTextLarge: { fontSize: fs(17) },
  keyTextLatin: { fontSize: fs(20) },
  keyTextDigit: { fontSize: fs(17), color: "#8f8f97" },
  // Arabic glyphs are drawn lower/smaller than Latin ones at the same size - brought up to read about the same.
  keyTextArabic: { fontSize: fs(19) },
  keyTextFocused: { color: "#000" },
  iconKey: { flexDirection: "row", alignItems: "center", gap: s(6) },
  iconKeyLabel: { color: "#a1a1aa", fontSize: fs(13), fontFamily: font.bold, includeFontPadding: false },
});
