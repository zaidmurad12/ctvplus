import React from "react";
import { View } from "react-native";
import { s } from "../scale";

// The one selection look for every card in the app: a thin white outline standing a little OUTSIDE
// the card (a gap between them), its corners following the card's own rounding. Drawn as an
// absolutely-positioned sibling inside the card's frame - the frame must not clip (no
// overflow:hidden on it), or the ring is cut off.
export const RING_GAP = s(5);
export const RING_WIDTH = 2;

export default function FocusRing({ visible, radius, gap = RING_GAP, round }: { visible: boolean; radius: number; gap?: number; round?: boolean }) {
  if (!visible) return null;
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: -gap,
        left: -gap,
        right: -gap,
        bottom: -gap,
        borderRadius: round ? 9999 : radius + gap,
        borderWidth: RING_WIDTH,
        borderColor: "#fff",
      }}
    />
  );
}
