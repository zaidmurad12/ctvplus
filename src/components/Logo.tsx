import React from "react";
import { Image } from "react-native";

// The CTV logo (assets/logo-ctv.png): the owner's glass "Ctv" mark, trimmed to its own edges with a
// transparent background, shown as it is on the app's black. `height` sets the size; the width
// follows the artwork's own proportions.
const ASPECT = 900 / 448;

export default function Logo({ height }: { height: number }) {
  return <Image source={require("../assets/logo-ctv.png")} style={{ width: height * ASPECT, height }} resizeMode="contain" fadeDuration={0} />;
}
