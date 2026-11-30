import React from "react";
import { Image, View } from "react-native";

// The CTVPLUS wordmark (assets/logo-ctvplus.png - white on transparent, trimmed to its letters). It
// is very wide (about 6.9 : 1), so it is sized by the space it is given: `height` is the slot's height
// (the logo sits centred in it, never taller) and `maxWidth` caps its width - in the sidebar that is the
// sidebar column itself, so the logo never spills outside its place.
const ASPECT = 1200 / 174;

export default function Logo({ height, maxWidth }: { height: number; maxWidth?: number }) {
  const width = Math.min(maxWidth ?? height * ASPECT, height * ASPECT);
  return (
    <View style={{ height, justifyContent: "center", alignItems: "center" }}>
      <Image source={require("../assets/logo-ctvplus.png")} style={{ width, height: width / ASPECT }} resizeMode="contain" fadeDuration={0} />
    </View>
  );
}
