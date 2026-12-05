import { s } from "./scale";

// Design tokens mirrored from the original WebView app (src/index.css, tailwind.config.js)
// so the native rebuild reads as the same product, not a re-skin.
export const colors = {
  // Pure black (was a bluish #090b11) - per explicit request, every screen background and every fade
  // into it (gradients that end in colors.bg) is now true black.
  bg: "#000000",
  cardBg: "#050505",
  cardBgAlt: "#000000",
  border: "#27272a",
  borderLight: "rgba(255,255,255,0.12)",
  textPrimary: "#ffffff",
  textSecondary: "#d4d4d8",
  textMuted: "#a1a1aa",
  textFaint: "#71717a",
  accentRed: "#ef4444",
  imdbYellow: "#F5C518",
  overlayDark: "rgba(0,0,0,0.85)",
  // Solid fills for a resting (unfocused) button/panel/card surface - was rgba(255,255,255,0.0X)
  // over the black background almost everywhere this kind of "gray box" appears (settings rows,
  // nav items, the episode card frame, ...). An alpha blend's actual rendered color depends on
  // how that specific panel/TV processes color underneath it (gamma, dynamic contrast, dithering)
  // - reported as "looks light gray on some TVs, barely different from black on others," the same
  // box looking different depending purely on the hardware it's shown on. A fixed hex has nothing
  // left to blend, so it renders identically everywhere. Two tones, not one: `surface` for the
  // base resting fill, `surfaceActive` a shade up for an "active but not focused right now" state
  // (was rgba(...,0.08-0.14) at those same call sites) - kept a step apart from each other and
  // from `surfaceFocused`, which stays solid white (unchanged, unaffected by this issue).
  surface: "#141414",
  surfaceActive: "#232323",
};

// v257: IBM Plex Sans Arabic (was Cairo) - one family drawn for Arabic and Latin together, so
// English text no longer looks like an afterthought, with tighter vertical metrics (text sits
// centred in buttons and beside icons; Cairo's tall ascent/descent pushed it off-centre). Each
// role is also one step lighter than before (Cairo's ExtraBold/Black read heavy on a TV).
// Cairo's files stay bundled: it is still one of the subtitle font choices.
export const font = {
  regular: "IBMPlexSansArabic-Regular",
  semiBold: "IBMPlexSansArabic-Medium",
  bold: "IBMPlexSansArabic-SemiBold",
  extraBold: "IBMPlexSansArabic-Bold",
  black: "IBMPlexSansArabic-Bold",
};

export const spacing = {
  sidebarWidth: s(88),
  contentStart: s(94), // was 104 - the gap between the sidebar and page content read as too wide on some TVs
};

// Pill radius for every CTA-style button across the app (hero/details actions, settings
// options, control-bar buttons) - half of a typical button's own height, so it always reads
// as a full stadium/pill shape regardless of that button's own padding.
export const radius = {
  pill: 999,
  // v256: every button in the app uses the Home slider's (Apple TV style) shape.
  button: s(12),
};

// v256: the one button look for the whole app (taken from Home's slider): a soft fill at rest,
// solid white with black text/icon on focus, no outline. `rest` is see-through (over pictures);
// `restSolid` is the same tone as a fixed color for plain black pages (an alpha blend renders
// differently from TV to TV - see `surface` above). `selected` marks a chosen-but-unfocused option.
export const button = {
  rest: "rgba(255,255,255,0.18)",
  restSolid: "#2e2e2e",
  selected: "#4a4a4f",
  focused: "#ffffff",
  text: "#ffffff",
  textFocused: "#000000",
};

// Retired. This was a shadowColor/shadowOpacity/shadowRadius "glow" meant to ring a focused
// element - already known to be trouble (see the removed `elevation` mitigation this comment
// used to describe, for the "distorted halo" it drew behind non-white buttons), and repeatedly
// reported since as a visible diagonal hatch/crosshatch artifact instead of a smooth glow on real
// device hardware, worst on elements that also turn solid white on focus (where the glow is
// redundant anyway). Rather than keep chasing which specific combination of fill/shape/GPU
// triggers it, every call site's `focused && focusShadow(Tight)` now just spreads an empty
// object - harmless everywhere it's still referenced, and guarantees the effect can't resurface
// anywhere it's added back to in the future. The focused-state color/border/scale changes at each
// call site (already the primary focus indicator everywhere) are what actually communicate focus
// now.
export const focusShadow = {};
export const focusShadowTight = {};

export const cardShadow = {
  shadowColor: "#000000",
  shadowOffset: { width: 0, height: 6 },
  shadowOpacity: 0.4,
  shadowRadius: 10,
  elevation: 6,
};

// The sidebar's "ctv" logo badge, in raw (unscaled) units - top goes through s() at the use site,
// height is used as-is (see Sidebar's own logo style comment). Shared so a screen title can sit
// level with it (SettingsScreen's pageTitle). Height was 32 - reduced a little per request.
export const SIDEBAR_LOGO = { top: 40, height: 28 };
// The CTVPLUS logo's place at the top-left: a little in from the screen edge and wider than the
// sidebar column, so it can be a readable size. Page titles on the same line start after it
// (PAGE_TITLE_LEFT) instead of overlapping it.
// Width was 136, then 120 - a little smaller each time per request.
export const LOGO_SLOT = { left: 8, width: 106 };
// The logo's real on-screen width: its slot width, unless the slot's height (SIDEBAR_LOGO.height)
// caps it first (the wordmark is about 6.9 : 1). Titles start a small gap after the logo itself.
export const LOGO_WIDTH = Math.min(s(LOGO_SLOT.width), SIDEBAR_LOGO.height * (3056 / 444));
// Where every page's title block (components/PageTitle: a thin line, then the name) starts.
export const PAGE_TITLE_LEFT = s(LOGO_SLOT.left) + LOGO_WIDTH + s(14);
