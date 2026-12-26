import React from "react";
import { StyleSheet, View } from "react-native";
import { s } from "../scale";

// The app's one on/off switch: a white track with a black knob on the end when on, a faint track when
// off (v303 - it was green). `focused` = drawn on a white focused row, where the two swap.
function Toggle({ value, focused }: { value: boolean; focused?: boolean }) {
  const track = value ? (focused ? styles.trackOnFocused : styles.trackOn) : focused ? styles.trackOffFocused : null;
  return (
    <View style={[styles.track, track]}>
      <View style={[styles.knob, value && styles.knobOn, value && !focused && styles.knobDark]} />
    </View>
  );
}

export default React.memo(Toggle);

const styles = StyleSheet.create({
  track: { width: s(46), height: s(26), borderRadius: s(13), padding: s(4), backgroundColor: "#454545", justifyContent: "center" },
  trackOn: { backgroundColor: "#fff" },
  trackOnFocused: { backgroundColor: "#000" },
  trackOffFocused: { backgroundColor: "#b5b5b5" },
  knob: { width: s(18), height: s(18), borderRadius: s(9), backgroundColor: "#fff", alignSelf: "flex-start" },
  knobOn: { alignSelf: "flex-end" },
  knobDark: { backgroundColor: "#000" },
});
