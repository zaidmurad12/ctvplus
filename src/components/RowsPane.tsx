import React, { useImperativeHandle, useRef } from "react";
import { Animated, Easing, StyleProp, StyleSheet, View, ViewStyle } from "react-native";

// v304: the part of a page its rows move in, under the spotlight. A plain clipped box whose content
// is moved by one native animation - not a ScrollView: Android's own scroll-to-focus and D-pad paging
// work from the box's height, and in a box one row tall they fight the page's own scroll (the same
// reasoning as Home's horizontal strips, v286).
export interface RowsPaneHandle {
  scrollTo: (y: number, animated?: boolean) => void;
}

const RowsPane = React.forwardRef<RowsPaneHandle, { top: number; style?: StyleProp<ViewStyle>; children: React.ReactNode }>(function RowsPane(
  { top, style, children },
  ref
) {
  const y = useRef(new Animated.Value(0)).current;
  useImperativeHandle(
    ref,
    () => ({
      scrollTo: (to, animated = true) => {
        if (!animated) {
          y.stopAnimation();
          y.setValue(-to);
          return;
        }
        Animated.timing(y, { toValue: -to, duration: 320, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true }).start();
      },
    }),
    [y]
  );
  return (
    <View style={[styles.pane, { top }]}>
      <Animated.View style={[styles.content, style, { transform: [{ translateY: y }] }]}>{children}</Animated.View>
    </View>
  );
});

export default RowsPane;

const styles = StyleSheet.create({
  pane: { position: "absolute", left: 0, right: 0, bottom: 0, overflow: "hidden" },
  // As tall as its rows, not squeezed into the pane.
  content: { position: "absolute", left: 0, right: 0, top: 0 },
});
