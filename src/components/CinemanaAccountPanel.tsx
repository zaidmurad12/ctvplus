import React, { useEffect, useState } from "react";
import { View, Text, ScrollView, StyleSheet, ActivityIndicator } from "react-native";
import { LogIn, LogOut, SearchCheck, Eye, EyeOff, UserRound, KeyRound } from "lucide-react-native";
import Focusable from "./Focusable";
import VirtualKeyboard from "./VirtualKeyboard";
import { colors, font } from "../theme";
import { s, fs } from "../scale";
import { Lang } from "../i18n";
import { pushBackHandler } from "../backStack";
import { CinemanaAccount, getCinemanaAccount, loginCinemana, logoutCinemana, subscribeCinemanaAccount, LoginError } from "../providers/cinemanaAuth";
import { runCinemanaAccountCheck, AccountCheckResult } from "../cinemanaAccountCheck";

// Settings > Cinemana account (optional). Signed out it is one button; pressing it opens a sign-in
// form (two fields + the on-screen keyboard). Signed in it shows the account, the "what does the
// account unlock" check (see cinemanaAccountCheck.ts) and sign-out.

interface Props {
  lang: Lang;
  // Settings screen visible (the screen stays mounted while hidden) - gates the back handler.
  active: boolean;
  // The nav rail item, for LEFT; and the ref the nav rail's RIGHT lands on.
  navHandle?: number;
  firstRowRef: (node: View | null) => void;
}

type Field = "username" | "password";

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
        <Text style={styles.cardTitle}>{ar ? "حساب سينمانا (اختياري)" : "Cinemana account (optional)"}</Text>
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
        <SignedIn lang={lang} navHandle={navHandle} firstRowRef={firstRowRef} focusFirst={justChanged} onSignedOut={() => setJustChanged(true)} />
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

function SignedIn({
  lang,
  navHandle,
  firstRowRef,
  focusFirst,
  onSignedOut,
}: {
  lang: Lang;
  navHandle?: number;
  firstRowRef: (node: View | null) => void;
  focusFirst: boolean;
  onSignedOut: () => void;
}) {
  const ar = lang === "ar";
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<AccountCheckResult | null>(null);

  const check = async () => {
    if (checking) return;
    setChecking(true);
    setResult(null);
    try {
      setResult(await runCinemanaAccountCheck(lang));
    } catch {
      setResult({ level: "?", anonymousCount: 0, accountCount: 0, onlyWithAccount: [], control: [], filesLocked: 0, failed: "error" });
    } finally {
      setChecking(false);
    }
  };

  const status = checking
    ? ar
      ? "جارٍ الفحص... قد يستغرق دقيقة"
      : "Checking... this can take a minute"
    : result
      ? summary(result, ar)
      : ar
        ? "يقارن ما تعرضه سينمانا للزائر بما تعرضه لحسابك (أحدث الأفلام والمسلسلات وملفات التشغيل)"
        : "Compares what Cinemana shows a visitor with what it shows your account (newest films, series and video files)";

  return (
    <>
      <ActionRow
        ref={firstRowRef}
        icon={SearchCheck}
        label={ar ? "فحص ما يفتحه الحساب" : "Check what the account unlocks"}
        status={status}
        busy={checking}
        onPress={check}
        hasTVPreferredFocus={focusFirst}
        nextFocusLeft={navHandle}
      />
      {!!result && !result.failed && result.onlyWithAccount.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{ar ? "أعمال تظهر للحساب فقط" : "Titles shown to the account only"}</Text>
          {result.onlyWithAccount.slice(0, 12).map((t) => (
            <Text key={t.nb} style={styles.listLine} numberOfLines={1}>
              {`${t.kind === "series" ? (ar ? "مسلسل" : "Series") : ar ? "فيلم" : "Film"} · ${t.title || t.nb}${
                t.filesAccount != null
                  ? ar
                    ? ` · ملفات: زائر ${t.filesAnonymous}، حساب ${t.filesAccount}`
                    : ` · files: visitor ${t.filesAnonymous}, account ${t.filesAccount}`
                  : ""
              }`}
            </Text>
          ))}
        </View>
      )}
      <ActionRow
        icon={LogOut}
        label={ar ? "تسجيل الخروج" : "Sign out"}
        status={ar ? "يعود التطبيق للعمل بدون حساب" : "The app goes back to working without an account"}
        onPress={() => {
          logoutCinemana().then(onSignedOut);
        }}
        nextFocusLeft={navHandle}
      />
    </>
  );
}

function summary(r: AccountCheckResult, ar: boolean): string {
  if (r.failed) return ar ? "تعذّر الفحص - لم تُجب سينمانا. حاول مرة أخرى." : "The check failed - Cinemana didn't answer. Try again.";
  const lines = ar
    ? [
        `مستوى الحساب ${r.level}. أحدث الأعمال: ${r.anonymousCount} للزائر، ${r.accountCount} للحساب.`,
        r.onlyWithAccount.length ? `${r.onlyWithAccount.length} عمل يظهر للحساب فقط.` : "لا توجد أعمال إضافية للحساب في أحدث القوائم.",
        r.filesLocked ? `${r.filesLocked} عمل لا تُعطى ملفاته للزائر وتُعطى للحساب.` : "ملفات التشغيل نفسها للزائر والحساب في العينة المفحوصة.",
        "أُرسلت نسخة من النتيجة إلى سجل الخادم.",
      ]
    : [
        `Account level ${r.level}. Newest titles: ${r.anonymousCount} for a visitor, ${r.accountCount} for the account.`,
        r.onlyWithAccount.length ? `${r.onlyWithAccount.length} titles are shown to the account only.` : "No extra titles for the account in the newest lists.",
        r.filesLocked ? `${r.filesLocked} titles give their files to the account but not a visitor.` : "Same video files for visitor and account in the sample.",
        "A copy of the result was sent to the server log.",
      ];
  return lines.join("\n");
}

function LoginForm({ lang, navHandle, firstRowRef, onDone }: { lang: Lang; navHandle?: number; firstRowRef: (node: View | null) => void; onDone: () => void }) {
  const ar = lang === "ar";
  const [field, setField] = useState<Field>("username");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<LoginError | "empty" | null>(null);

  const edit = (fn: (v: string) => string) => {
    setError(null);
    if (field === "username") setUsername((v) => fn(v).slice(0, 120));
    else setPassword((v) => fn(v).slice(0, 120));
  };
  const onKey = React.useCallback((ch: string) => edit((v) => v + ch), [field]); // eslint-disable-line react-hooks/exhaustive-deps
  const onBackspace = React.useCallback(() => edit((v) => v.slice(0, -1)), [field]); // eslint-disable-line react-hooks/exhaustive-deps
  const onSpace = React.useCallback(() => edit((v) => v + " "), [field]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (busy) return;
    if (!username.trim() || !password) {
      setError("empty");
      return;
    }
    setBusy(true);
    setError(null);
    const res = await loginCinemana(username, password, lang);
    setBusy(false);
    if (res.ok) {
      setPassword("");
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

  return (
    <View style={styles.formRoot}>
      <View style={styles.formFields}>
        <Text style={styles.cardTitle}>{ar ? "تسجيل الدخول إلى سينمانا" : "Sign in to Cinemana"}</Text>
        <FieldRow
          ref={firstRowRef}
          icon={UserRound}
          label={ar ? "البريد أو اسم المستخدم" : "Email or username"}
          value={username}
          selected={field === "username"}
          onPress={() => setField("username")}
          hasTVPreferredFocus
          nextFocusLeft={navHandle}
        />
        <FieldRow
          icon={KeyRound}
          label={ar ? "كلمة المرور" : "Password"}
          value={showPassword ? password : "•".repeat(password.length)}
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
            ? "اختر الحقل ثم اكتب بلوحة المفاتيح. زر abc يبدّل بين الأحرف الصغيرة والكبيرة، و #+= للرموز. زر الرجوع يلغي."
            : "Pick a field, then type on the keyboard. abc switches lower/upper case, #+= the symbols. Back cancels."}
        </Text>
      </View>
      <View style={styles.formKeyboard}>
        <VirtualKeyboard mode="login" onKey={onKey} onBackspace={onBackspace} onSpace={onSpace} />
      </View>
    </View>
  );
}

const FieldRow = React.forwardRef<
  View,
  { icon: typeof LogIn; label: string; value: string; selected: boolean; onPress: () => void; hasTVPreferredFocus?: boolean; nextFocusLeft?: number }
>(function FieldRow({ icon: Icon, label, value, selected, onPress, hasTVPreferredFocus, nextFocusLeft }, ref) {
  return (
    <Focusable ref={ref} onPress={onPress} hasTVPreferredFocus={hasTVPreferredFocus} nextFocusLeft={nextFocusLeft} scaleTo={1} focusRadius={s(14)} clipFocusOverflow>
      {(focused: boolean) => (
        <View style={[styles.field, selected && styles.fieldSelected, focused && styles.rowFocused]}>
          <Icon size={s(18)} color={focused ? "#000" : selected ? "#fff" : colors.textMuted} strokeWidth={2.1} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowStatus, focused && styles.textFocusedMuted]}>{label}</Text>
            <Text style={[styles.fieldValue, focused && styles.textFocused]} numberOfLines={1}>
              {value || " "}
              {selected ? "|" : ""}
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
  listLine: { color: "#d4d4d8", fontSize: fs(12.5), lineHeight: fs(21), fontFamily: font.regular },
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
  hint: { color: colors.textFaint, fontSize: fs(11.5), lineHeight: fs(19), fontFamily: font.regular, marginTop: s(4) },
});
