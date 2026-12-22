import { useLocalSearchParams } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { authClient } from "@/api/auth";
import { Button, Muted } from "@/components/ui";
import { WEB_URL } from "@/lib/config";
import { colors, fonts, space } from "@/lib/theme";

const MIN_PASSWORD = 8; // the API's Better Auth minimum

const RESET_REDIRECT = `${WEB_URL}/reset-password`;
/** The address waiting to be confirmed, so it's filled in when the link brings them back. */
const PENDING_EMAIL_KEY = "rlo.pendingEmail";

/** Email + password sign-in and sign-up (DESIGN.md §8.5). Google comes later. */
export default function SignInScreen() {
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [notice, setNotice] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Set once a confirmation email is on its way; swaps the form for "check your email". */
  const [sentTo, setSentTo] = useState<{ email: string; unconfirmed: boolean } | null>(null);
  const { confirmed } = useLocalSearchParams<{ confirmed?: string }>();

  // Back from the link in the email.
  useEffect(() => {
    if (!confirmed) return;
    setSentTo(null);
    setMode("signin");
    setError(null);
    setNotice("Email confirmed. Sign in to get started.");
    void SecureStore.getItemAsync(PENDING_EMAIL_KEY).then((saved) => {
      if (saved) setEmail((current) => current || saved);
    });
  }, [confirmed]);

  const signingUp = mode === "signup";
  const forgot = mode === "forgot";

  function switchTo(next: typeof mode) {
    setError(null);
    setNotice(null);
    setMode(next);
  }

  /** Signing up and signing in unconfirmed both send the link. */
  function linkSent(unconfirmed: boolean) {
    void SecureStore.setItemAsync(PENDING_EMAIL_KEY, email);
    setSentTo({ email, unconfirmed });
  }

  async function submit() {
    setError(null);
    setNotice(null);
    setBusy(true);
    if (forgot) {
      const result = await authClient.requestPasswordReset({ email, redirectTo: RESET_REDIRECT });
      setBusy(false);
      if (result.error) setError(result.error.message ?? "Couldn't send the email");
      else {
        setMode("signin");
        setNotice(`If ${email} has an account, a reset link is on its way.`);
      }
      return;
    }
    // No callbackURL: with one, Better Auth opens a browser after signing in. The API points the
    // app's confirmation links at the page that opens this screen again.
    const result = signingUp
      ? await authClient.signUp.email({
          name: name.trim() || email,
          email,
          password,
        })
      : await authClient.signIn.email({ email, password });
    setBusy(false);
    if (result.error?.code === "EMAIL_NOT_VERIFIED") {
      linkSent(true);
    } else if (result.error) {
      setError(result.error.message ?? "Sign in failed");
    } else if (signingUp) {
      linkSent(false);
    } else {
      void SecureStore.deleteItemAsync(PENDING_EMAIL_KEY);
    }
  }

  if (sentTo) {
    return (
      <CheckEmail
        {...sentTo}
        onSignIn={() => {
          setSentTo(null);
          switchTo("signin");
        }}
        onBack={() => {
          setSentTo(null);
          setEmail("");
          switchTo("signup");
        }}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior="padding" style={styles.container}>
        <View style={styles.brand}>
          <Text style={styles.title}>Real Life Overall</Text>
          <Muted>
            {signingUp ? "Create your player." : forgot ? "Reset your password." : "Welcome back."}
          </Muted>
        </View>

        {signingUp && (
          <TextInput
            style={styles.input}
            placeholder="Name"
            placeholderTextColor={colors.court500}
            textContentType="name"
            value={name}
            onChangeText={setName}
          />
        )}
        <TextInput
          style={styles.input}
          placeholder="Email"
          placeholderTextColor={colors.court500}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          value={email}
          onChangeText={setEmail}
        />
        {!forgot && (
          <TextInput
            style={styles.input}
            placeholder={signingUp ? `Password (${MIN_PASSWORD}+ characters)` : "Password"}
            placeholderTextColor={colors.court500}
            secureTextEntry
            textContentType={signingUp ? "newPassword" : "password"}
            value={password}
            onChangeText={setPassword}
            onSubmitEditing={submit}
          />
        )}
        {notice && <Text style={styles.notice}>{notice}</Text>}
        {error && <Text style={styles.error}>{error}</Text>}

        <Button
          title={signingUp ? "Create account" : forgot ? "Send reset link" : "Sign in"}
          onPress={submit}
          busy={busy}
          disabled={!email || (!forgot && password.length < (signingUp ? MIN_PASSWORD : 1))}
        />
        <Button
          variant="ghost"
          title={signingUp || forgot ? "I have an account" : "Create an account"}
          onPress={() => switchTo(signingUp || forgot ? "signin" : "signup")}
        />
        {mode === "signin" && (
          <Button variant="ghost" title="Forgot password?" onPress={() => switchTo("forgot")} />
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** After sign-up (or an unconfirmed sign-in): the link is in their inbox. */
function CheckEmail({
  email,
  unconfirmed,
  onSignIn,
  onBack,
}: {
  email: string;
  unconfirmed: boolean;
  onSignIn: () => void;
  onBack: () => void;
}) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const resend = async () => {
    setState("sending");
    setError(null);
    const result = await authClient.sendVerificationEmail({ email });
    if (result.error) setError(result.error.message ?? "Couldn't send the email");
    setState(result.error ? "idle" : "sent");
  };
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <Text accessibilityRole="header" style={styles.title}>
          Check your email
        </Text>
        <Text style={styles.body}>
          {unconfirmed ? "Confirm your email before signing in. " : ""}We sent a link to{" "}
          <Text style={styles.address}>{email}</Text>. Tap it and it brings you back here to sign
          in.
        </Text>
        <Muted>Nothing there? Check your spam folder. The link works for 24 hours.</Muted>
        {error && <Text style={styles.error}>{error}</Text>}
        <Button
          title={state === "sent" ? "Sent again" : "Resend link"}
          onPress={resend}
          busy={state === "sending"}
          disabled={state === "sent"}
        />
        <Button variant="ghost" title="I've confirmed, sign in" onPress={onSignIn} />
        <Button variant="ghost" title="Use a different email" onPress={onBack} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.court950 },
  container: { flex: 1, justifyContent: "center", padding: space.xl, gap: space.md },
  brand: { gap: space.xs, marginBottom: space.xl },
  title: {
    color: colors.neon,
    fontFamily: fonts.heavy,
    fontSize: 40,
    textTransform: "uppercase",
  },
  input: {
    backgroundColor: colors.court900,
    borderColor: colors.court700,
    borderWidth: 1,
    borderRadius: 10,
    color: colors.court100,
    fontSize: 16,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
  },
  body: { color: colors.court100, fontSize: 17, lineHeight: 25 },
  address: { color: colors.neon },
  error: { color: colors.flare, fontSize: 14 },
  notice: { color: colors.neon, fontSize: 14 },
});
