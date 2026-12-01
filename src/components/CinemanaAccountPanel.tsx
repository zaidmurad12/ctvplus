import React, { useEffect, useRef, useState } from "react";
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, NativeModules, NativeEventEmitter } from "react-native";
import { LogIn, LogOut, Eye, EyeOff, UserRound, KeyRound } from "lucide-react-native";
import Focusable from "./Focusable";
import VirtualKeyboard from "./VirtualKeyboard";
import { colors, font } from "../theme";
import { s, fs } from "../scale";
import { Lang } from "../i18n";
import { pushBackHandler } from "../backStack";
import { CinemanaAccount, getCinemanaAccount, loginCinemana, logoutCinemana, subscribeCinemanaAccount, LoginError } from "../providers/cinemanaAuth";

// Settings > Account: the Cinemana account. Signed out it is one button; pressing it opens a sign-in
// form (two fields + the on-screen keyboard, plus whatever the remote can type). Signed in it shows
// the account and sign-out.

interface Props {
  lang: Lang;
  // Settings screen visible (the screen stays mounted while hidden) - gates the back handler.
  active: boolean;
  // The nav rail item, for LEFT; and the ref the nav rail's RIGHT lands on.
  navHandle?: number;
  firstRowRef: (node: View | null) => void;
}

type Field = "username" | "password";
interface FieldText {
  value: string;
  // Cursor position, 0..value.length - typing, delete and the cursor keys act here.
  cursor: number;
}
const MAX_LEN = 120;

export default function CinemanaAccountPanel({ lang, active, navHandle, firstRowRef }: Props) {
  const ar = lang === "ar";
  const [account, setAccount] = useState<CinemanaAccount | null>(null);
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState(false);
  // Set right after signing in or out, so the row that replaces the pressed one takes focus.
  const [justChanged, setJustChanged] = useState(false);

  useEffect(() => {
    getCinemanaAccount().then((a) => {
      setAccount(a);
      setReady(true);
    });
    return subscribeCinemanaAccount(setAccount);
  }, []);

  useEffect(() => {
    if (!active || !editing) return;
    return pushBackHandler(() => {
      setEditing(false);
      setJustChanged(true);
      return true;
    }, "CinemanaAccountPanel");
  }, [active, editing]);

  if (!ready) return null;

  if (editing && !account) {
    return (
      <LoginForm
        lang={lang}
        active={active}
        navHandle={navHandle}
        firstRowRef={firstRowRef}
        onDone={() => {
          setEditing(false);
          setJustChanged(true);
        }}
      />
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>{ar ? "حساب سينمانا" : "Cinemana account"}</Text>
        <Text style={styles.cardDescription}>
          {account
            ? ar
              ? `مسجّل الدخول باسم ${account.displayName || account.username}. مستوى المحتوى في الحساب: ${account.level}.`
              : `Signed in as ${account.displayName || account.username}. Account content level: ${account.level}.`
            : ar
              ? "سجّل الدخول بحسابك في سينمانا (شبكتي) لتظهر الأعمال التي لا يعرضها المصدر إلا للحسابات المسجّلة. كلمة المرور تُرسل إلى سينمانا مباشرة ولا تُحفظ على الجهاز، ولا تمر بخادمنا. بدون حساب يعمل التطبيق كما هو."
              : "Sign in with your Cinemana (Shabakaty) account to see titles the source only shows to signed-in accounts. The password goes straight to Cinemana, is not kept on this TV and never passes through our server. Without an account the app works as before."}
        </Text>
      </View>

      {account ? (
        <ActionRow
          ref={firstRowRef}
          icon={LogOut}
          label={ar ? "تسجيل الخروج" : "Sign out"}
          status={ar ? "يعود التطبيق للعمل بدون حساب" : "The app goes back to working without an account"}
          onPress={() => {
            logoutCinemana().then(() => setJustChanged(true));
          }}
          hasTVPreferredFocus={justChanged}
          nextFocusLeft={navHandle}
        />
      ) : (
        <ActionRow
          ref={firstRowRef}
          icon={LogIn}
          label={ar ? "تسجيل الدخول" : "Sign in"}
          status={ar ? "اضغط لإدخال البريد أو اسم المستخدم وكلمة المرور" : "Press to enter your email or username and password"}
          onPress={() => setEditing(true)}
          hasTVPreferredFocus={justChanged}
          nextFocusLeft={navHandle}
        />
      )}
    </ScrollView>
  );
}

function LoginForm({
  lang,
  active,
  navHandle,
  firstRowRef,
  onDone,
}: {
  lang: Lang;
  active: boolean;
  navHandle?: number;
  firstRowRef: (node: View | null) => void;
  onDone: () => void;
}) {
  const ar = lang === "ar";
  const [field, setField] = useState<Field>("username");
  const [texts, setTexts] = useState<Record<Field, FieldText>>({ username: { value: "", cursor: 0 }, password: { value: "", cursor: 0 } });
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<LoginError | "empty" | null>(null);
  // The keyboard's callbacks stay the same across renders (it is memoized - see VirtualKeyboard);
  // they read the field being typed into from here.
  const fieldRef = useRef<Field>("username");
  fieldRef.current = field;

  const edit = React.useCallback((fn: (t: FieldText) => FieldText) => {
    setError(null);
    const f = fieldRef.current;
    setTexts((all) => ({ ...all, [f]: fn(all[f]) }));
  }, []);
  const insert = React.useCallback(
    (text: string) =>
      edit(({ value, cursor }) => {
        const room = MAX_LEN - value.length;
        if (room <= 0) return { value, cursor };
        const add = text.slice(0, room);
        return { value: value.slice(0, cursor) + add + value.slice(cursor), cursor: cursor + add.length };
      }),
    [edit]
  );
  const backspace = React.useCallback(
    () => edit(({ value, cursor }) => (cursor > 0 ? { value: value.slice(0, cursor - 1) + value.slice(cursor), cursor: cursor - 1 } : { value, cursor })),
    [edit]
  );
  const deleteForward = React.useCallback(
    () => edit(({ value, cursor }) => ({ value: value.slice(0, cursor) + value.slice(cursor + 1), cursor })),
    [edit]
  );
  const moveCursor = React.useCallback(
    (step: -1 | 1) => edit(({ value, cursor }) => ({ value, cursor: Math.min(value.length, Math.max(0, cursor + step)) })),
    [edit]
  );
  const space = React.useCallback(() => insert(" "), [insert]);

  // The remote's own keys type into the selected field: number keys, letters on remotes/keyboards
  // that have them, delete, and rewind/forward (or channel -/+) move the cursor. See
  // KeyEventBridge.textCaptureActive.
  useEffect(() => {
    const { KeyEventBridge } = NativeModules;
    if (!KeyEventBridge?.setTextCaptureActive || !active) return;
    KeyEventBridge.setTextCaptureActive(true);
    const emitter = new NativeEventEmitter(KeyEventBridge);
    const sub = emitter.addListener("onTextKey", (event: { kind?: string; text?: string }) => {
      if (event.kind === "char" && event.text) insert(event.text);
      else if (event.kind === "backspace") backspace();
      else if (event.kind === "delete") deleteForward();
      else if (event.kind === "left") moveCursor(-1);
      else if (event.kind === "right") moveCursor(1);
    });
    return () => {
      sub.remove();
      KeyEventBridge.setTextCaptureActive(false);
    };
  }, [active, insert, backspace, deleteForward, moveCursor]);

  const submit = async () => {
    if (busy) return;
    const username = texts.username.value;
    const password = texts.password.value;
    if (!username.trim() || !password) {
      setError("empty");
      return;
    }
    setBusy(true);
    setError(null);
    const res = await loginCinemana(username, password, lang);
    setBusy(false);
    if (res.ok) {
      setTexts((all) => ({ ...all, password: { value: "", cursor: 0 } }));
      onDone();
    } else setError(res.error);
  };

  const errorText =
    error === "empty"
      ? ar
        ? "أدخل اسم المستخدم وكلمة المرور"
        : "Enter the username and password"
      : error === "credentials"
        ? ar
          ? "اسم المستخدم أو كلمة المرور غير صحيحة"
          : "Wrong username or password"
        : error === "network"
          ? ar
            ? "تعذّر الاتصال بسينمانا - تأكد من الإنترنت"
            : "Couldn't reach Cinemana - check the connection"
          : error
            ? ar
              ? "رفضت سينمانا الطلب، حاول لاحقًا"
              : "Cinemana refused the request, try later"
            : null;

  const pw = texts.password;
  return (
    <View style={styles.formRoot}>
      <View style={styles.formFields}>
        <Text style={styles.cardTitle}>{ar ? "تسجيل الدخول إلى سينمانا" : "Sign in to Cinemana"}</Text>
        <FieldRow
          ref={firstRowRef}
          icon={UserRound}
          label={ar ? "البريد أو اسم المستخدم" : "Email or username"}
          text={texts.username}
          selected={field === "username"}
          onPress={() => setField("username")}
          hasTVPreferredFocus
          nextFocusLeft={navHandle}
        />
        <FieldRow
          icon={KeyRound}
          label={ar ? "كلمة المرور" : "Password"}
          text={showPassword ? pw : { value: "•".repeat(pw.value.length), cursor: pw.cursor }}
          selected={field === "password"}
          onPress={() => setField("password")}
          nextFocusLeft={navHandle}
        />
        <ActionRow
          icon={showPassword ? EyeOff : Eye}
          label={showPassword ? (ar ? "إخفاء كلمة المرور" : "Hide password") : ar ? "إظهار كلمة المرور" : "Show password"}
          compact
          onPress={() => setShowPassword((v) => !v)}
          nextFocusLeft={navHandle}
        />
        <ActionRow
          icon={LogIn}
          label={ar ? "دخول" : "Sign in"}
          status={busy ? (ar ? "جارٍ تسجيل الدخول..." : "Signing in...") : errorText ?? undefined}
          statusError={!!errorText && !busy}
          busy={busy}
          onPress={submit}
          nextFocusLeft={navHandle}
        />
        <Text style={styles.hint}>
          {ar
            ? "اختر الخانة ثم اكتب. الأسهم ‹ › تحرّك مؤشر الكتابة داخل النص لتعديله أو الحذف منه. زر abc يكتب الحرف التالي كبيرًا، و #+= للرموز، والكرة الأرضية للعربية. أزرار الأرقام في الريموت تكتب مباشرة، وزر الرجوع يلغي."
            : "Pick a field, then type. The ‹ › keys move the cursor inside the text to edit or delete. abc makes the next letter a capital, #+= the symbols, the globe Arabic. The remote's number keys type directly; Back cancels."}
        </Text>
      </View>
      <View style={styles.formKeyboard}>
        <VirtualKeyboard mode="login" onKey={insert} onBackspace={backspace} onSpace={space} onCursor={moveCursor} />
      </View>
    </View>
  );
}

const FieldRow = React.forwardRef<
  View,
  { icon: typeof LogIn; label: string; text: FieldText; selected: boolean; onPress: () => void; hasTVPreferredFocus?: boolean; nextFocusLeft?: number }
>(function FieldRow({ icon: Icon, label, text, selected, onPress, hasTVPreferredFocus, nextFocusLeft }, ref) {
  const before = text.value.slice(0, text.cursor);
  const after = text.value.slice(text.cursor);
  return (
    <Focusable ref={ref} onPress={onPress} hasTVPreferredFocus={hasTVPreferredFocus} nextFocusLeft={nextFocusLeft} scaleTo={1} focusRadius={s(14)} clipFocusOverflow>
      {(focused: boolean) => (
        <View style={[styles.field, selected && styles.fieldSelected, focused && styles.rowFocused]}>
          <Icon size={s(18)} color={focused ? "#000" : selected ? "#fff" : colors.textMuted} strokeWidth={2.1} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowStatus, focused && styles.textFocusedMuted]}>{label}</Text>
            {/* Cut from the start when too long, so the end being typed (and the cursor) stays in view. */}
            <Text style={[styles.fieldValue, focused && styles.textFocused]} numberOfLines={1} ellipsizeMode="head">
              {before}
              {selected ? <Text style={[styles.cursor, focused && styles.cursorFocused]}>|</Text> : null}
              {after}
              {!text.value && !selected ? " " : ""}
            </Text>
          </View>
        </View>
      )}
    </Focusable>
  );
});

const ActionRow = React.forwardRef<
  View,
  {
    icon: typeof LogIn;
    label: string;
    status?: string;
    statusError?: boolean;
    busy?: boolean;
    compact?: boolean;
    onPress: () => void;
    hasTVPreferredFocus?: boolean;
    nextFocusLeft?: number;
  }
>(function ActionRow({ icon: Icon, label, status, statusError, busy, compact, onPress, hasTVPreferredFocus, nextFocusLeft }, ref) {
  return (
    <Focusable ref={ref} onPress={onPress} hasTVPreferredFocus={hasTVPreferredFocus} nextFocusLeft={nextFocusLeft} scaleTo={1} focusRadius={s(14)} clipFocusOverflow>
      {(focused: boolean) => (
        <View style={[styles.row, compact && styles.rowCompact, focused && styles.rowFocused]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowLabel, focused && styles.textFocused]}>{label}</Text>
            {!!status && <Text style={[styles.rowStatus, statusError && styles.statusError, focused && styles.textFocusedMuted]}>{status}</Text>}
          </View>
          {busy ? <ActivityIndicator color={focused ? "#000" : "#fff"} size="small" /> : <Icon size={s(18)} color={focused ? "#000" : colors.textMuted} strokeWidth={2.2} />}
        </View>
      )}
    </Focusable>
  );
});

const styles = StyleSheet.create({
  content: { paddingTop: s(40), paddingBottom: s(56), paddingHorizontal: s(8) },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: "#1f1f1f",
    borderRadius: s(18),
    paddingHorizontal: s(28),
    paddingVertical: s(20),
    marginBottom: s(18),
    gap: s(6),
  },
  cardTitle: { color: "#fff", fontSize: fs(16.5), lineHeight: fs(26), fontFamily: font.semiBold },
  cardDescription: { color: colors.textMuted, fontSize: fs(12.5), lineHeight: fs(21), fontFamily: font.regular },
  row: {
    marginBottom: s(14),
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: "#1f1f1f",
    borderRadius: s(18),
    paddingHorizontal: s(28),
    paddingVertical: s(18),
    gap: s(16),
  },
  rowCompact: { paddingVertical: s(10) },
  rowFocused: { backgroundColor: "#fff", borderColor: "#fff" },
  rowLabel: { color: "#fff", fontSize: fs(15), lineHeight: fs(24), fontFamily: font.semiBold },
  rowStatus: { color: colors.textMuted, fontSize: fs(12), lineHeight: fs(19), fontFamily: font.regular },
  statusError: { color: "#f87171" },
  textFocused: { color: "#000" },
  textFocusedMuted: { color: "rgba(0,0,0,0.6)" },
  formRoot: { flex: 1, flexDirection: "row", paddingTop: s(40), gap: s(28) },
  formFields: { flex: 1, gap: s(4) },
  formKeyboard: { width: "52%" },
  field: {
    marginBottom: s(12),
    flexDirection: "row",
    alignItems: "center",
    gap: s(14),
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: "#1f1f1f",
    borderRadius: s(14),
    paddingHorizontal: s(20),
    paddingVertical: s(12),
  },
  fieldSelected: { borderColor: "#71717a" },
  fieldValue: { color: "#fff", fontSize: fs(16), lineHeight: fs(26), fontFamily: font.semiBold, writingDirection: "ltr", textAlign: "left" },
  cursor: { color: "#38bdf8" },
  cursorFocused: { color: "#0369a1" },
  hint: { color: colors.textFaint, fontSize: fs(11.5), lineHeight: fs(19), fontFamily: font.regular, marginTop: s(4) },
});
