import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Image, ImageResizeMode, StyleProp, StyleSheet, View, ViewStyle } from "react-native";

// A picture that changes smoothly: when `uri` changes, the old picture stays on screen until the
// new one has loaded, then the new one fades in over it (opacity on the native driver - no layout
// work, nothing re-rendered per frame). Used by the details page, whose landscape picture and
// poster change with the picked season (v274).
//
// An empty `uri` shows nothing and lets both pictures go (the details page empties it while the
// player covers the page, to free their memory).
export default function CrossfadeImage({
  uri,
  style,
  radius,
  resizeMode = "cover",
  duration = 450,
}: {
  uri?: string;
  // Size and position of the picture's box.
  style: StyleProp<ViewStyle>;
  radius?: number;
  resizeMode?: ImageResizeMode;
  duration?: number;
}) {
  // What is fully shown underneath, and what is fading in on top of it.
  const [shown, setShown] = useState(uri);
  const [incoming, setIncoming] = useState<string | undefined>(undefined);
  const fade = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!uri) {
      setShown(undefined);
      setIncoming(undefined);
      return;
    }
    // First picture, or back from an empty one: shown at once, no fade.
    if (!shown) {
      setShown(uri);
      return;
    }
    if (uri !== shown) {
      fade.setValue(0);
      setIncoming(uri);
    } else {
      setIncoming(undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri]);

  const startFade = () => {
    const target = incoming;
    Animated.timing(fade, { toValue: 1, duration, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(({ finished }) => {
      // The new picture becomes the one underneath; the fading layer goes away.
      if (finished && target) {
        setShown(target);
        setIncoming((current) => (current === target ? undefined : current));
      }
    });
  };

  const round = radius != null ? { borderRadius: radius } : null;
  return (
    <View style={style} pointerEvents="none">
      {!!shown && <Image source={{ uri: shown }} style={[StyleSheet.absoluteFill, round]} resizeMode={resizeMode} fadeDuration={0} />}
      {!!incoming && (
        <Animated.Image
          key={incoming}
          source={{ uri: incoming }}
          style={[StyleSheet.absoluteFill, round, { opacity: fade }]}
          resizeMode={resizeMode}
          fadeDuration={0}
          onLoad={startFade}
          onError={startFade}
        />
      )}
    </View>
  );
}
