import {
  BUSINESS_NAME_MAX_LENGTH, OTP_LENGTH, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH,
  createBusinessSchema, loginPasswordSchema, normalizeLoginPhone, otpCodeSchema,
  passwordSchema, phoneSchema, stateCodeInputSchema, type AuthMethod, type SessionResponse,
} from "@pos/contracts";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { createFirstBusiness, getAuthConfig, needsBusinessSetup, requestOtp, signInWithPassword, signOut, verifyOtp } from "../auth/session";

export default function LoginScreen({ onSignedIn }: { onSignedIn: () => void }) {
  const [method, setMethod] = useState<AuthMethod>("password");
  const [registrationEnabled, setRegistrationEnabled] = useState(false);
  const [register, setRegister] = useState(false);
  const [stage, setStage] = useState<"credentials" | "code" | "business">("credentials");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [stateCode, setStateCode] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([getAuthConfig(), needsBusinessSetup()]).then(([config, pending]) => {
      if (!active) return;
      setMethod(config.method);
      setRegistrationEnabled(config.registrationEnabled);
      if (pending) setStage("business");
    }).catch((e) => { if (active) setError(e instanceof Error ? e.message : "Could not load sign-in options"); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, []);

  const e164 = normalizeLoginPhone(phone);
  const parsedState = stateCodeInputSchema.safeParse(stateCode);
  const state = parsedState.success ? parsedState.data : 0;
  const ready = stage === "business"
    ? parsedState.success && createBusinessSchema.pick({ name: true, stateCode: true }).safeParse({ name: businessName.trim(), stateCode: state }).success
    : stage === "code" ? otpCodeSchema.safeParse(code).success
    : phoneSchema.safeParse(e164).success && (method === "otp" || (register ? passwordSchema : loginPasswordSchema).safeParse(password).success);

  function signedIn(session: SessionResponse) {
    setPassword("");
    setCode("");
    if (session.businessId === null) setStage("business");
    else onSignedIn();
  }

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await action(); }
    catch (e) { setError(e instanceof Error ? e.message : "Something went wrong"); }
    finally { setBusy(false); }
  }

  return (
    <View style={s.page}>
      <Text style={s.title}>{stage === "business" ? "Set up your business" : register ? "Create account" : "Sign in"}</Text>
      <Text style={s.subtitle}>
        {stage === "business" ? "Add your first business to start billing."
          : stage === "code" ? `Enter the code for ${e164}`
          : method === "password" ? "Use your phone number and password." : "Request a sign-in code for your phone."}
      </Text>
      {stage === "business" ? (
        <>
          <TextInput style={s.input} value={businessName} onChangeText={setBusinessName} placeholder="Business name" maxLength={BUSINESS_NAME_MAX_LENGTH} accessibilityLabel="Business name" />
          <TextInput style={s.input} value={stateCode} onChangeText={setStateCode} placeholder="GST state code, e.g. 29" keyboardType="number-pad" maxLength={2} accessibilityLabel="GST state code" />
        </>
      ) : stage === "code" ? (
        <TextInput style={s.input} value={code} onChangeText={setCode} placeholder="6-digit code" keyboardType="number-pad" maxLength={OTP_LENGTH} accessibilityLabel="Sign-in code" />
      ) : (
        <>
          <TextInput style={s.input} value={phone} onChangeText={setPhone} placeholder="Phone number" keyboardType="phone-pad" maxLength={20} accessibilityLabel="Phone number" />
          {method === "password" ? <TextInput style={s.input} value={password} onChangeText={setPassword} placeholder={register ? `Password (at least ${PASSWORD_MIN_LENGTH} characters)` : "Password"} secureTextEntry autoCapitalize="none" autoCorrect={false} maxLength={PASSWORD_MAX_LENGTH} accessibilityLabel="Password" /> : null}
        </>
      )}
      {error ? <Text style={s.error}>{error}</Text> : null}
      <Pressable style={[s.button, (busy || !ready) && s.buttonOff]} disabled={busy || !ready}
        onPress={() => run(async () => {
          if (stage === "business") signedIn(await createFirstBusiness(businessName.trim(), state));
          else if (stage === "code") signedIn(await verifyOtp(e164, code));
          else if (method === "otp") { await requestOtp(e164); setStage("code"); }
          else signedIn(await signInWithPassword(e164, password, register));
        })}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.buttonText}>
          {stage === "business" ? "Create business" : stage === "code" ? "Verify code" : method === "otp" ? "Send code" : register ? "Create account" : "Sign in"}
        </Text>}
      </Pressable>
      {stage === "credentials" && method === "password" && registrationEnabled ? (
        <Pressable disabled={busy} onPress={() => { setRegister(!register); setPassword(""); setError(null); }}>
          <Text style={s.link}>{register ? "Already have an account? Sign in" : "New here? Create an account"}</Text>
        </Pressable>
      ) : null}
      {stage !== "credentials" ? <Pressable disabled={busy} onPress={() => run(async () => {
        if (stage === "business") await signOut();
        setStage("credentials"); setCode(""); setError(null);
      })}><Text style={s.link}>Back to sign in</Text></Pressable> : null}
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, padding: 24, paddingTop: 96, gap: 12 },
  title: { fontSize: 30, fontWeight: "700", color: "#16213a" },
  subtitle: { fontSize: 14, color: "#6b7280", marginBottom: 12 },
  input: { borderWidth: 1, borderColor: "#d9dce3", borderRadius: 10, paddingHorizontal: 16, paddingVertical: 14, fontSize: 18, color: "#16213a" },
  button: { backgroundColor: "#16213a", borderRadius: 10, paddingVertical: 15, alignItems: "center", marginTop: 4 },
  buttonOff: { opacity: 0.4 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  error: { color: "#9e2b1e", fontSize: 13 },
  link: { color: "#6b7280", fontSize: 13, textAlign: "center", marginTop: 8 },
});
