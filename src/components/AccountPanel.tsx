import React, { useEffect, useRef, useState } from "react";
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, NativeModules, NativeEventEmitter } from "react-native";
import { LogIn, LogOut, UserPlus, UserRound, KeyRound } from "lucide-react-native";
import Focusable from "./Focusable";
import VirtualKeyboard from "./VirtualKeyboard";
import { button, colors, font } from "../theme";
import { s, fs } from "../scale";
import { Lang } from "../i18n";
import { pushBackHandler } from "../backStack";
import { AccountError, getViewerAccount, loginViewer, logoutViewer, registerViewer, subscribeViewerAccount, ViewerAccount } from "../viewerAccount";

// Settings > Account: the app's own account - a username and a 4-digit PIN (see viewerAccount.ts).
// Signed out: "sign in" and "create account", each opening the same form (two fields + the on-screen
// keyboard, plus whatever the remote can type). Signed in: who, and sign-out.

interface Props {
  lang: Lang;
  // Settings screen visible (the screen stays mounted while hidden) - gates the back handler.
  active: boolean;
  // The nav rail item, for LEFT; and the ref the nav rail's RIGHT lands on.
  navHandle?: number;
  firstRowRef: (node: View | null) => void;
}

type FormKind = "login" | "register";
type Field = "username" | "pin";
interface FieldText {
  value: string;
  // Cursor position, 0..value.length - typing, delete and the cursor keys act here.
  cursor: number;
}
const MAX_USERNAME = 24;

export default function AccountPanel({ lang, active, navHandle, firstRowRef }: Props) {
  const ar = lang === "ar";
  const [account, setAccount] = useState<ViewerAccount | null>(null);
  const [ready, setReady] = useState(false);
  const [form, setForm] = useState<FormKind | null>(null);
  // Set right after signing in or out (or leaving the form), so the row that replaces the pressed one
  // takes focus.
  const [justChanged, setJustChanged] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);

  useEffect(() => {
    getViewerAccount().then((a) => {
      setAccount(a);
      setReady(true);
    });
    return subscribeViewerAccount(setAccount);
  }, []);

  useEffect(() => {
    if (!active || !form) return;
    return pushBackHandler(() => {
      setForm(null);
      setJustChanged(true);
      return true;
    }, "AccountPanel");
  }, [active, form]);

  if (!ready) return null;

  if (form && !account) {
    return (
      <AccountForm
        kind={form}
        lang={lang}
        active={active}
        navHandle={navHandle}
        firstRowRef={firstRowRef}
        onDone={() => {
          setForm(null);
          setJustChanged(true);
        }}
      />
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.card}>
        <View style={styles.avatar}>
          {account ? <Text style={styles.avatarText}>{account.username.slice(0, 1).toUpperCase()}</Text> : <UserRound size={s(30)} color="#000" strokeWidth={2} />}
        </View>
        <View style={styles.cardTexts}>
        <Text style={styles.cardTitle}>{account ? account.username : ar ? "احفظ قائمتك وسجلك" : "Keep your list and history"}</Text>
        <Text style={styles.cardDescription}>
          {account
            ? ar
              ? "قائمتي وسجل المشاهدة وأماكن التوقف محفوظة في حسابك، وتعود عند تسجيل الدخول على أي جهاز أو بعد إعادة تثبيت التطبيق."
              : "My List, watch history and resume points are saved in your account and come back when you sign in on any TV or after reinstalling the app."
            : ar
              ? "أنشئ حسابًا باسم مستخدم ورمز من 4 أرقام لتُحفظ قائمتي وسجل المشاهدة وأماكن التوقف، وتعود على أي جهاز أو بعد إعادة تثبيت التطبيق. ما شاهدته على هذا الجهاز يُنقل إلى الحساب الجديد."
              : "Create an account with a username and a 4-digit PIN to keep My List, watch history and resume points - they come back on any TV or after reinstalling the app. What you've watched on this TV moves into the new account."}
        </Text>
        </View>
      </View>

      {account ? (
        <ActionRow
          ref={firstRowRef}
          icon={LogOut}
          label={confirmLogout ? (ar ? "اضغط مرة أخرى لتسجيل الخروج" : "Press again to sign out") : ar ? "تسجيل الخروج" : "Sign out"}
          status={
            ar
              ? "تُزال قائمتي وسجل المشاهدة من هذا الجهاز فقط، وتبقى محفوظة في حسابك."
              : "My List and the watch history are removed from this TV only - they stay saved in your account."
          }
          statusError={confirmLogout}
          onPress={() => {
            if (!confirmLogout) {
              setConfirmLogout(true);
              return;
            }
            setConfirmLogout(false);
            logoutViewer().then(() => setJustChanged(true));
          }}
          onFocusChange={(f) => !f && setConfirmLogout(false)}
          hasTVPreferredFocus={justChanged}
          nextFocusLeft={navHandle}
        />
      ) : (
        <>
          <ActionRow
            ref={firstRowRef}
            icon={LogIn}
            label={ar ? "تسجيل الدخول" : "Sign in"}
            status={ar ? "لديك حساب؟ أدخل اسم المستخدم والرمز" : "Have an account? Enter the username and PIN"}
            onPress={() => setForm("login")}
            hasTVPreferredFocus={justChanged}
            nextFocusLeft={navHandle}
          />
          <ActionRow
            icon={UserPlus}
            label={ar ? "إنشاء حساب" : "Create account"}
            status={ar ? "اختر اسم مستخدم ورمزًا من 4 أرقام" : "Pick a username and a 4-digit PIN"}
            onPress={() => setForm("register")}
            nextFocusLeft={navHandle}
          />
        </>
      )}
    </ScrollView>
  );
}

function AccountForm({
  kind,
  lang,
  active,
  navHandle,
  firstRowRef,
  onDone,
}: {
  kind: FormKind;
  lang: Lang;
  active: boolean;
  navHandle?: number;
  firstRowRef: (node: View | null) => void;
  onDone: () => void;
}) {
  const ar = lang === "ar";
  const [field, setField] = useState<Field>("username");
  const [texts, setTexts] = useState<Record<Field, FieldText>>({ username: { value: "", cursor: 0 }, pin: { value: "", cursor: 0 } });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AccountError | "empty" | null>(null);
  // The keyboard's callbacks stay the same across renders (it is memoized - see VirtualKeyboard);
  // they read the field being typed into from here.
  const fieldRef = useRef<Field>("username");
  fieldRef.current = field;

  const edit = React.useCallback((fn: (t: FieldText, f: Field) => FieldText) => {
    setError(null);
    const f = fieldRef.current;
    setTexts((all) => ({ ...all, [f]: fn(all[f], f) }));
  }, []);
  const insert = React.useCallback(
    (text: string) =>
      edit(({ value, cursor }, f) => {
        // The PIN takes digits only, 4 of them; the username no spaces.
        const clean = f === "pin" ? text.replace(/\D/g, "") : text.replace(/\s/g, "");
        const room = (f === "pin" ? 4 : MAX_USERNAME) - value.length;
        const add = clean.slice(0, Math.max(0, room));
        if (!add) return { value, cursor };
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
  const space = React.useCallback(() => {}, []);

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
    const pin = texts.pin.value;
    if (!username.trim() || pin.length !== 4) {
      setError("empty");
      return;
    }
    setBusy(true);
    setError(null);
    const res = await (kind === "register" ? registerViewer : loginViewer)(username, pin);
    setBusy(false);
    if (res.ok) onDone();
    else setError(res.error);
  };

  const errorText = (() => {
    switch (error) {
      case "empty":
        return ar ? "أدخل اسم المستخدم والرمز المكوّن من 4 أرقام" : "Enter the username and the 4-digit PIN";
      case "taken":
        return ar ? "اسم المستخدم مستخدم من قبل، اختر اسمًا آخر" : "That username is taken, pick another";
      case "wrong":
        return ar ? "اسم المستخدم أو الرمز غير صحيح" : "Wrong username or PIN";
      case "locked":
        return ar ? "محاولات خاطئة كثيرة - حاول بعد 15 دقيقة" : "Too many wrong tries - try again in 15 minutes";
      case "busy":
        return ar ? "محاولات كثيرة - انتظر دقيقة" : "Too many tries - wait a minute";
      case "invalidUsername":
        return ar ? "اسم المستخدم من 3 إلى 24 حرفًا أو رقمًا، بدون مسافات" : "The username is 3-24 letters or digits, no spaces";
      case "invalidPin":
        return ar ? "الرمز 4 أرقام" : "The PIN is 4 digits";
      case "network":
        return ar ? "تعذّر الاتصال بالخادم - حاول مرة أخرى" : "Couldn't reach the server - try again";
      default:
        return null;
    }
  })();

  const pin = texts.pin;
  return (
    <View style={styles.formRoot}>
      <View style={styles.formFields}>
        <Text style={styles.cardTitle}>{kind === "register" ? (ar ? "إنشاء حساب" : "Create account") : ar ? "تسجيل الدخول" : "Sign in"}</Text>
        <FieldRow
          ref={firstRowRef}
          icon={UserRound}
          label={ar ? "اسم المستخدم" : "Username"}
          text={texts.username}
          selected={field === "username"}
          onPress={() => setField("username")}
          hasTVPreferredFocus
          nextFocusLeft={navHandle}
        />
        <FieldRow
          icon={KeyRound}
          label={ar ? "الرمز (4 أرقام)" : "PIN (4 digits)"}
          text={{ value: "•".repeat(pin.value.length), cursor: pin.cursor }}
          selected={field === "pin"}
          onPress={() => setField("pin")}
          nextFocusLeft={navHandle}
        />
        <ActionRow
          icon={kind === "register" ? UserPlus : LogIn}
          label={kind === "register" ? (ar ? "إنشاء الحساب" : "Create the account") : ar ? "دخول" : "Sign in"}
          status={busy ? (ar ? "جارٍ الاتصال... قد يستغرق حتى دقيقة" : "Connecting... can take up to a minute") : errorText ?? undefined}
          statusError={!!errorText && !busy}
          busy={busy}
          onPress={submit}
          nextFocusLeft={navHandle}
        />
        <Text style={styles.hint}>
          {ar
            ? "اختر الخانة ثم اكتب. في خانة الرمز اكتب 4 أرقام بأزرار الريموت أو من لوحة المفاتيح. الأسهم ‹ › تحرّك مؤشر الكتابة. زر الرجوع يلغي."
            : "Pick a field, then type. For the PIN type 4 digits with the remote's number keys or the keyboard. ‹ › move the cursor. Back cancels."}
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
    onPress: () => void;
    onFocusChange?: (focused: boolean) => void;
    hasTVPreferredFocus?: boolean;
    nextFocusLeft?: number;
  }
>(function ActionRow({ icon: Icon, label, status, statusError, busy, onPress, onFocusChange, hasTVPreferredFocus, nextFocusLeft }, ref) {
  return (
    <Focusable
      ref={ref}
      onPress={onPress}
      onFocusChange={onFocusChange}
      hasTVPreferredFocus={hasTVPreferredFocus}
      nextFocusLeft={nextFocusLeft}
      scaleTo={1}
      focusRadius={s(14)}
      clipFocusOverflow
    >
      {(focused: boolean) => (
        <View style={[styles.row, focused && styles.rowFocused]}>
          <View style={[styles.chip, focused && styles.chipFocused]}>
            <Icon size={s(19)} color="#fff" strokeWidth={2.1} />
          </View>
          <View style={styles.rowTexts}>
            <Text style={[styles.rowLabel, focused && styles.textFocused]}>{label}</Text>
            {!!status && <Text style={[styles.rowStatus, focused && styles.textFocusedMuted, statusError && (focused ? styles.statusErrorFocused : styles.statusError)]}>{status}</Text>}
          </View>
          {busy && <ActivityIndicator color={focused ? "#000" : "#fff"} size="small" />}
        </View>
      )}
    </Focusable>
  );
});

const styles = StyleSheet.create({
  // Same width as the other Settings sections (SettingsScreen content.maxWidth); the form is wider for the keyboard.
  content: { paddingTop: s(28), paddingBottom: s(56), paddingHorizontal: s(8), maxWidth: s(1040) },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: s(22),
    backgroundColor: colors.surface,
    borderRadius: s(20),
    paddingHorizontal: s(26),
    paddingVertical: s(24),
    marginBottom: s(20),
  },
  cardTexts: { flex: 1, gap: s(4) },
  avatar: { width: s(68), height: s(68), borderRadius: s(34), backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#000", fontSize: fs(30), fontFamily: font.bold, includeFontPadding: false },
  cardTitle: { color: "#fff", textAlign: "left", fontSize: fs(19), lineHeight: fs(30), fontFamily: font.bold },
  cardDescription: { color: colors.textMuted, textAlign: "left", fontSize: fs(12.5), lineHeight: fs(21), fontFamily: font.regular },
  row: {
    marginBottom: s(12),
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: button.restSolid,
    borderWidth: 1,
    borderColor: button.restSolid,
    borderRadius: s(14),
    paddingHorizontal: s(18),
    paddingVertical: s(14),
    gap: s(16),
  },
  rowTexts: { flex: 1 },
  chip: { width: s(44), height: s(44), borderRadius: s(12), backgroundColor: "#454545", alignItems: "center", justifyContent: "center" },
  chipFocused: { backgroundColor: "#000" },
  rowFocused: { backgroundColor: "#fff", borderColor: "#fff" },
  rowLabel: { color: "#fff", textAlign: "left", fontSize: fs(15), lineHeight: fs(24), fontFamily: font.semiBold, includeFontPadding: false },
  rowStatus: { color: colors.textMuted, textAlign: "left", fontSize: fs(12), lineHeight: fs(19), fontFamily: font.regular },
  statusError: { color: "#fff", fontFamily: font.bold },
  statusErrorFocused: { color: "#000", fontFamily: font.bold },
  textFocused: { color: "#000" },
  textFocusedMuted: { color: "rgba(0,0,0,0.6)" },
  formRoot: { flex: 1, flexDirection: "row", paddingTop: s(40), gap: s(28), maxWidth: s(1180) },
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
  cursor: { color: "#fff" },
  cursorFocused: { color: "#000" },
  hint: { color: colors.textFaint, fontSize: fs(11.5), lineHeight: fs(19), fontFamily: font.regular, marginTop: s(4) },
});
