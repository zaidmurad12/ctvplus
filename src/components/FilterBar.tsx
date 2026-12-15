import React, { useEffect, useRef, useState } from "react";
import { Animated, NativeEventEmitter, NativeModules, StyleSheet, Text, View } from "react-native";
import { ChevronUp, ChevronDown } from "lucide-react-native";
import Focusable from "./Focusable";
import { button, colors, font, radius } from "../theme";
import { s, fs } from "../scale";

// The language filter on a genre page (GenreScreen) - the up/down stepper the old Movies/Series
// pages had (restored in v280 for the Sections genre page).

const ACTIVATED_SCALE = 1.06;

// Replaces the old per-stepper open/close dropdown, then a later per-stepper cycling design,
// entirely - this is now ONE single native Focusable spanning the whole filter row, with which
// stepper is "active" (genre/language/sort) tracked as plain JS state instead of as real Android
// focus on N separate Pressables. The previous per-stepper design still moved real focus *between*
// steppers via imperative leftRef/rightRef.focus() calls - the exact mechanism the video player's
// own KeyEventBridgeModule.kt doc comment already flags as unreliable on this hardware ("real
// Android focus... has proven unreliable... in every shape it's been tried"), and reported here as
// "pressing a filter button loses control of the page completely." With only one real Pressable in
// the whole row, switching steppers can never lose real focus to a `.focus()` call that silently
// didn't land - there's nothing to hand off to, only a plain index in state. The one real,
// unavoidable focus handoff left - leaving the row downward into the grid - is a single, one-time
// boundary call (see onEscapeDown/firstCellRef in BrowseScreen), not a repeated one between equally
// valid siblings, which is a far safer shape for the same primitive.
//
// The chevrons are decorative only (pointerEvents="none", exactly like EpisodeRow's own
// seasonIndicator) - per explicit request, this is controlled purely through the remote's own
// up/down, never by navigating onto a separate arrow. Stock RN exposes no JS-level way to tell a
// bare focus-move apart from an actual key press, so this reuses the exact same native bridge
// (KeyEventBridgeModule.dpadNavActive/onNavKey) VideoPlayer.tsx's own controls already rely on
// for the same reason. dpadNavActive is on for as long as this row is focused at all (not just
// once `activated`) - left/right needs to move the JS-tracked active stepper even before OK is
// pressed, since there's no second real Pressable for Android's own focus search to find. up/down
// while merely focused (not activated) are what actually leave the row: down escapes to the grid
// in one press, up is a no-op (nothing sits above this row). Once `activated` (an OK press), up/
// down instead cycle a *local preview* of the active stepper's value (see previewKey) rather than
// calling its real onChange immediately - cycling used to commit (and reload the grid) on every
// single up/down press while just browsing options, which is both a lot of unnecessary reloading
// and, combined with the "load everything remaining" effect a genre/language/sort change kicks
// off, exactly what made rapid cycling feel like it lost control. Only a second OK press (turning
// `activated` back off) actually commits the preview and applies it; leaving the stepper any other
// way (left/right to a sibling, escaping down, losing focus) discards it instead.
export const FilterBar = React.forwardRef<
  View,
  {
    steppers: { key: string; label: string; options: { key: string; label: string }[]; selectedKey: string; onChange: (key: string) => void }[];
    onEscapeDown: () => void;
    // LEFT from the first stepper (when not choosing) - e.g. back to the sidebar.
    onEscapeLeft?: () => void;
  }
>(function FilterBar({ steppers, onEscapeDown, onEscapeLeft }, ref) {
  const [focused, setFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [activated, setActivated] = useState(false);
  // Only meaningful while activated - the option the active stepper would show/commit if OK were
  // pressed right now, independent of its real (committed) selectedKey until that actually
  // happens.
  const [previewKey, setPreviewKey] = useState<string | null>(null);

  // The language stepper can appear/disappear as the catalog loads (only shown once more than one
  // language is present) - clamps the active index back onto whatever's left if it was pointing
  // past the end.
  useEffect(() => {
    if (activeIndex >= steppers.length) setActiveIndex(Math.max(0, steppers.length - 1));
  }, [steppers.length, activeIndex]);

  // Losing real focus entirely (BACK, or the escape-down call itself) shouldn't leave this
  // silently armed for whenever focus happens to land back on the row later, and any pending
  // preview along with it is abandoned, not committed.
  useEffect(() => {
    if (!focused) {
      setActivated(false);
      setPreviewKey(null);
    }
  }, [focused]);

  const stateRef = useRef({ activeIndex, activated, steppers, previewKey });
  useEffect(() => {
    stateRef.current = { activeIndex, activated, steppers, previewKey };
  });

  const cyclePreview = (delta: number) => {
    const { activeIndex: i, steppers: st, previewKey: preview } = stateRef.current;
    const stepper = st[i];
    if (!stepper || stepper.options.length === 0) return;
    const currentKey = preview ?? stepper.selectedKey;
    const optIndex = Math.max(0, stepper.options.findIndex((o) => o.key === currentKey));
    const next = (optIndex + delta + stepper.options.length) % stepper.options.length;
    setPreviewKey(stepper.options[next].key);
  };

  // OK toggles activation - opening it seeds the preview from the real committed value, closing
  // it commits whatever the preview ended up on (only actually calling onChange, and so only
  // actually reloading anything, if it differs from what's already applied).
  const toggleActivated = () => {
    const { activeIndex: i, activated: on, steppers: st, previewKey: preview } = stateRef.current;
    if (on) {
      const stepper = st[i];
      if (stepper && preview != null && preview !== stepper.selectedKey) {
        stepper.onChange(preview);
      }
      setPreviewKey(null);
      setActivated(false);
    } else {
      setPreviewKey(st[i]?.selectedKey ?? null);
      setActivated(true);
    }
  };

  useEffect(() => {
    if (!focused) return;
    const { KeyEventBridge } = NativeModules;
    KeyEventBridge?.setDpadNavActive(true);
    const emitter = new NativeEventEmitter(KeyEventBridge);
    const sub = emitter.addListener("onNavKey", (event: any) => {
      const { direction, action } = event as { direction: "up" | "down" | "left" | "right"; action: "down" | "up" };
      if (action !== "down") return;
      const { activeIndex: i, activated: on, steppers: st } = stateRef.current;
      if (on) {
        if (direction === "up") cyclePreview(-1);
        else if (direction === "down") cyclePreview(1);
        else if (direction === "left") {
          // Leaving without a second OK press abandons the preview, doesn't commit it.
          setPreviewKey(null);
          setActivated(false);
          setActiveIndex(Math.max(0, i - 1));
        } else if (direction === "right") {
          setPreviewKey(null);
          setActivated(false);
          setActiveIndex(Math.min(st.length - 1, i + 1));
        }
      } else {
        if (direction === "left") {
          if (i === 0 && onEscapeLeft) {
            KeyEventBridge?.setDpadNavActive(false);
            onEscapeLeft();
          } else setActiveIndex(Math.max(0, i - 1));
        } else if (direction === "right") setActiveIndex(Math.min(st.length - 1, i + 1));
        else if (direction === "down") {
          // The one real focus handoff this row ever makes - see this component's own top
          // comment on why a single boundary call here is safe where per-stepper hops weren't.
          KeyEventBridge?.setDpadNavActive(false);
          onEscapeDown();
        }
        // up: nothing above this row to escape to - swallowed.
      }
    });
    return () => {
      sub.remove();
      KeyEventBridge?.setDpadNavActive(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused]);

  return (
    <Focusable ref={ref} onFocusChange={setFocused} onPress={toggleActivated} style={fbStyles.filters} scaleTo={1}>
      {() => (
        <>
          {steppers.map((stepper, i) => {
            const isActiveStepper = i === activeIndex;
            const displayKey = isActiveStepper && activated && previewKey != null ? previewKey : stepper.selectedKey;
            return (
              <FilterStepperView
                key={stepper.key}
                label={stepper.label}
                value={stepper.options.find((o) => o.key === displayKey)?.label ?? ""}
                isActive={focused && isActiveStepper}
                isActivated={focused && activated && isActiveStepper}
              />
            );
          })}
        </>
      )}
    </Focusable>
  );
});

// Purely presentational - no Focusable/Pressable of its own, just paints whichever stepper
// FilterBar above currently considers active/activated. `isActivated` going from false to true is
// what plays the chevron bounce below (moving, not just changing color, is what was explicitly
// asked for as confirmation "control has become available" for this stepper specifically).
function FilterStepperView({
  label,
  value,
  isActive,
  isActivated,
}: {
  label: string;
  value: string;
  isActive: boolean;
  isActivated: boolean;
}) {
  const upBounce = useRef(new Animated.Value(0)).current;
  const downBounce = useRef(new Animated.Value(0)).current;
  const wasActivated = useRef(isActivated);
  useEffect(() => {
    if (isActivated && !wasActivated.current) {
      upBounce.setValue(0);
      downBounce.setValue(0);
      Animated.sequence([
        Animated.timing(upBounce, { toValue: 1, duration: 130, useNativeDriver: true }),
        Animated.spring(upBounce, { toValue: 0, useNativeDriver: true, speed: 18, bounciness: 10 }),
      ]).start();
      Animated.sequence([
        Animated.timing(downBounce, { toValue: 1, duration: 130, useNativeDriver: true }),
        Animated.spring(downBounce, { toValue: 0, useNativeDriver: true, speed: 18, bounciness: 10 }),
      ]).start();
    }
    wasActivated.current = isActivated;
  }, [isActivated, upBounce, downBounce]);
  // Only the pressed (activated) stepper's value + chevrons grow, per request - scaled rather than
  // re-laid-out, so the header row and the grid under it never shift when it happens.
  const grow = useRef(new Animated.Value(isActivated ? ACTIVATED_SCALE : 1)).current;
  useEffect(() => {
    Animated.spring(grow, { toValue: isActivated ? ACTIVATED_SCALE : 1, useNativeDriver: true, speed: 20, bounciness: 6 }).start();
  }, [isActivated, grow]);

  // A pill: label | value, with small up/down arrows - outlined white when it's the one the D-pad is
  // on, filled white while choosing (up/down then change the value, OK keeps it).
  // The app-wide button look: the stepper the D-pad is on turns white with black text (like a focused
  // button); while choosing it also grows and its arrows bounce.
  const tint = isActive || isActivated ? "#000" : colors.textMuted;

  return (
    <Animated.View style={[fbStyles.stepperPill, isActive && fbStyles.stepperPillActive, isActivated && fbStyles.stepperPillChoosing, { transform: [{ scale: grow }] }]}>
      <Text style={[fbStyles.stepperCategoryLabel, (isActive || isActivated) && fbStyles.stepperLabelChoosing]}>{label}</Text>
      <View style={[fbStyles.stepperDivider, (isActive || isActivated) && fbStyles.stepperDividerChoosing]} />
      <Text numberOfLines={1} style={[fbStyles.stepperValue, isActive && fbStyles.stepperValueFocused, isActivated && fbStyles.stepperValueChoosing]}>
        {value}
      </Text>
      <View style={fbStyles.stepperArrows}>
        <Animated.View style={{ transform: [{ translateY: upBounce.interpolate({ inputRange: [0, 1], outputRange: [0, -s(3)] }) }] }}>
          <ChevronUp size={s(11)} color={tint} strokeWidth={2.6} />
        </Animated.View>
        <Animated.View style={{ transform: [{ translateY: downBounce.interpolate({ inputRange: [0, 1], outputRange: [0, s(3)] }) }] }}>
          <ChevronDown size={s(11)} color={tint} strokeWidth={2.6} />
        </Animated.View>
      </View>
    </Animated.View>
  );
}


const fbStyles = StyleSheet.create({
  filters: { flexDirection: "row", gap: s(12) },
  stepperPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: s(10),
    height: s(44),
    paddingLeft: s(18),
    paddingRight: s(14),
    borderRadius: radius.button,
    backgroundColor: button.restSolid,
  },
  stepperPillActive: { backgroundColor: button.focused },
  stepperPillChoosing: { backgroundColor: button.focused },
  stepperDivider: { width: 1, height: s(16), backgroundColor: "#4a4a50" },
  stepperDividerChoosing: { backgroundColor: "rgba(0,0,0,0.2)" },
  stepperArrows: { alignItems: "center", gap: -s(2) },
  stepperLabelChoosing: { color: "rgba(0,0,0,0.6)" },
  stepperValueChoosing: { color: button.textFocused },
  stepperCategoryLabel: { color: colors.textMuted, fontSize: fs(12.5), fontFamily: font.regular, includeFontPadding: false },
  stepperValue: { color: colors.textSecondary, fontSize: fs(14), fontFamily: font.semiBold, textAlign: "center", includeFontPadding: false },
  stepperValueFocused: { color: button.textFocused },
});
