import React from "react";
import { Image, PixelRatio, View } from "react-native";

// The CTVPLUS wordmark - white on transparent, trimmed to its letters. It is very wide (about 6.9 : 1),
// so it is sized by the space it is given: `height` is the slot's height (the logo sits centred in it,
// never taller) and `maxWidth` caps its width - in the sidebar that is the sidebar column, so the logo
// never spills outside its place.
//
// Two copies of the owner's original: the full-resolution one for big uses (splash) and one pre-scaled
// (high-quality filter) for the small sidebar logo - letting the TV shrink a 3000px image down to a
// sliver is what made the small logo look soft and jagged.
const FULL = require("../assets/logo-ctvplus.png");
const SMALL = require("../assets/logo-ctvplus-sm.png");
const SMALL_PX = 512;
const ASPECT = 3056 / 444;

export default function Logo({ height, maxWidth }: { height: number; maxWidth?: number }) {
  const width = Math.min(maxWidth ?? height * ASPECT, height * ASPECT);
  const source = PixelRatio.getPixelSizeForLayoutSize(width) <= SMALL_PX ? SMALL : FULL;
  return (
    <View style={{ height, justifyContent: "center", alignItems: "center" }}>
      <Image source={source} style={{ width, height: width / ASPECT }} resizeMode="contain" fadeDuration={0} />
    </View>
  );
}
