import React, { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, findNodeHandle } from "react-native";
import { LogOut, Undo2 } from "lucide-react-native";
import Focusable from "./Focusable";
import { pushBackHandler } from "../backStack";
import { colors, font } from "../theme";
import { s, fs } from "../scale";
import type { Lang } from "../i18n";

interface Props {
  lang: Lang;
  onConfirm: () => void;
  onCancel: () => void;
}

// Back on the app's root asks before leaving instead of the old "press back again" toast. Everything
// behind it is focus-blocked by App (see focusBlocked there), so these two buttons are the only
// things the D-pad can reach; back again simply closes it.
export default function ExitDialog({ lang, onConfirm, onCancel }: Props) {
  const stayRef = useRef<View | null>(null);
  const exitRef = useRef<View | null>(null);
  const [handles, setHandles] = useState<{ stay?: number; exit?: number }>({});

  useEffect(() => pushBackHandler(() => {
    onCancel();
    return true;
  }, "ExitDialog"), [onCancel]);

  useEffect(() => {
    setHandles({ stay: findNodeHandle(stayRef.current) ?? undefined, exit: findNodeHandle(exitRef.current) ?? undefined });
    // "Stay" is the safe default - focus is pinned there a few times while Android settles.
    const timers = [30, 150, 400].map((ms) => setTimeout(() => (stayRef.current as any)?.focus?.(), ms));
    return () => timers.forEach(clearTimeout);
  }, []);

  const ar = lang === "ar";
  return (
    <View style={styles.backdrop}>
      <View style={styles.card}>
        <View style={styles.iconCircle}>
          <LogOut size={s(30)} color="#fff" />
        </View>
        <Text style={styles.title}>{ar ? "الخروج من التطبيق" : "Exit the app"}</Text>
        <Text style={styles.body}>{ar ? "هل تريد الخروج من CTV Plus؟" : "Do you want to leave CTV Plus?"}</Text>
        <View style={styles.buttons}>
          <Focusable
            ref={exitRef}
            onPress={onConfirm}
            scaleTo={1.05}
            focusRadius={s(12)}
            nextFocusLeft={handles.stay}
            nextFocusRight={handles.stay}
            nextFocusUp={handles.exit}
            nextFocusDown={handles.exit}
          >
            {(focused: boolean) => (
              <View style={[styles.btn, focused ? styles.btnExitFocused : styles.btnIdle]}>
                <LogOut size={s(20)} color="#fff" />
                <Text style={styles.btnText}>{ar ? "خروج" : "Exit"}</Text>
              </View>
            )}
          </Focusable>
          <Focusable
            ref={stayRef}
            onPress={onCancel}
            hasTVPreferredFocus
            scaleTo={1.05}
            focusRadius={s(12)}
            nextFocusLeft={handles.exit}
            nextFocusRight={handles.exit}
            nextFocusUp={handles.stay}
            nextFocusDown={handles.stay}
          >
            {(focused: boolean) => (
              <View style={[styles.btn, focused ? styles.btnStayFocused : styles.btnIdle]}>
                <Undo2 size={s(20)} color={focused ? "#000" : "#fff"} />
                <Text style={[styles.btnText, focused && styles.btnTextDark]}>{ar ? "رجوع" : "Stay"}</Text>
              </View>
            )}
          </Focusable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.72)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
  },
  card: {
    width: s(460),
    paddingVertical: s(34),
    paddingHorizontal: s(36),
    borderRadius: s(22),
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    alignItems: "center",
  },
  iconCircle: {
    width: s(64),
    height: s(64),
    borderRadius: s(32),
    backgroundColor: colors.accentRed,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: s(16),
  },
  title: { color: "#fff", fontSize: fs(22), fontFamily: font.bold, marginBottom: s(6) },
  body: { color: "rgba(255,255,255,0.7)", fontSize: fs(15), fontFamily: font.regular, marginBottom: s(26), textAlign: "center" },
  buttons: { flexDirection: "row", gap: s(16) },
  btn: {
    minWidth: s(160),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: s(10),
    paddingVertical: s(13),
    paddingHorizontal: s(22),
    borderRadius: s(12),
    borderWidth: 2,
  },
  btnIdle: { backgroundColor: colors.surfaceActive, borderColor: colors.surfaceActive },
  btnExitFocused: { backgroundColor: colors.accentRed, borderColor: colors.accentRed },
  btnStayFocused: { backgroundColor: "#fff", borderColor: "#fff" },
  btnText: { color: "#fff", fontSize: fs(16), fontFamily: font.semiBold },
  btnTextDark: { color: "#000" },
});
