import React from "react";
import Svg, { Circle, G, Path } from "react-native-svg";

// The family-viewing mark: a shield (protection) with small scissors inside (scenes are cut) - drawn
// in the same 24-unit line style as the app's lucide icons, so it sits naturally beside them. Takes
// the same size/color/strokeWidth props as a lucide icon (fill is accepted and ignored), so it can be
// passed anywhere a lucide icon component is.
export default function FamilyFilterIcon({
  size = 24,
  color = "#fff",
  strokeWidth = 1.9,
}: {
  size?: number;
  color?: string;
  strokeWidth?: number;
  fill?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      {/* lucide's scissors at half size, centred in the shield (stroke doubled to match after scaling). */}
      <G transform="translate(6 6.4) scale(0.5)" strokeWidth={strokeWidth * 1.9}>
        <Circle cx={6} cy={6} r={3} />
        <Path d="M8.12 8.12 12 12" />
        <Path d="M20 4 8.12 15.88" />
        <Circle cx={6} cy={18} r={3} />
        <Path d="M14.8 14.8 20 20" />
      </G>
    </Svg>
  );
}
