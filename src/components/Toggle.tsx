import React from "react";
import { StyleSheet, View } from "react-native";
import { s } from "../scale";

// "On", wherever the app says it (owner's pick - v303's white switch was dropped in v307).
export const ON_GREEN = "#34C759";

// The app's one on/off switch: green with the knob at the end when on, grey when off. Both read on a
// black page, on the player menu's grey card and on a white focused row alike.
function Toggle({ value }: { value: boolean }) {
  return (
    <View style={[styles.track, value && styles.trackOn]}>
      <View style={[styles.knob, value && styles.knobOn]} />
    </View>
  );
}

export default React.memo(Toggle);

const styles = StyleSheet.create({
  track: { width: s(46), height: s(26), borderRadius: s(13), padding: s(4), backgroundColor: "#77777c", justifyContent: "center" },
  trackOn: { backgroundColor: ON_GREEN },
  knob: { width: s(18), height: s(18), borderRadius: s(9), backgroundColor: "#fff", alignSelf: "flex-start" },
  knobOn: { alignSelf: "flex-end" },
});
