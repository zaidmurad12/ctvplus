import React from "react";
import { StyleSheet, View } from "react-native";
import { s } from "../scale";

// The app's one on/off switch (v259: the player menu's look, used everywhere): green track with
// the knob on the end when on, a faint track when off. `focused` = drawn on a white focused row.
function Toggle({ value, focused }: { value: boolean; focused?: boolean }) {
  return (
    <View style={[styles.track, value ? styles.trackOn : focused ? styles.trackOffFocused : null]}>
      <View style={[styles.knob, value && styles.knobOn]} />
    </View>
  );
}

export default React.memo(Toggle);

const styles = StyleSheet.create({
  track: { width: s(42), height: s(24), borderRadius: s(12), padding: s(3), backgroundColor: "rgba(255,255,255,0.2)", justifyContent: "center" },
  trackOn: { backgroundColor: "#34C759" },
  trackOffFocused: { backgroundColor: "rgba(0,0,0,0.2)" },
  knob: { width: s(18), height: s(18), borderRadius: s(9), backgroundColor: "#fff", alignSelf: "flex-start" },
  knobOn: { alignSelf: "flex-end" },
});
