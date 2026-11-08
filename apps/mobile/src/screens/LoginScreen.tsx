import {
  BUSINESS_NAME_MAX_LENGTH, OTP_LENGTH, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH,
  createBusinessSchema, loginPasswordSchema, normalizeLoginPhone, otpCodeSchema,
  passwordSchema, phoneSchema, stateCodeInputSchema, type AuthMethod, type SessionResponse,
} from "@pos/contracts";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { createFirstBusiness, getAuthConfig, needsBusinessSetup, registerWithPassword, requestOtp, requestRegistrationOtp, signInWithPassword, signOut, verifyOtp } from "../auth/session";
import { newId } from "../lib/ids";

export default function LoginScreen({ onSignedIn }: { onSignedIn: () => void }) {
  const [method, setMethod] = useState<AuthMethod>("password");
  const [registrationEnabled, setRegistrationEnabled] = useState(false);
  const [register, setRegister] = useState(false);
  const [stage, setStage] = useState<"credentials" | "code" | "business">("credentials");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [businessName, setBusinessName] = useState("");
  const businessId = useRef<string | null>(null);
  const [stateCode, setStateCode] = useState("");
  const [busy, setBusy] = useState(true);
  const running = useRef(false);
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
  const signingUp = method === "password" && register;
  const validBusinessName = createBusinessSchema.shape.name.safeParse(businessName.trim()).success;
  const ready = stage === "business"
    ? parsedState.success && validBusinessName
    : stage === "code" ? otpCodeSchema.safeParse(code).success
    : phoneSchema.safeParse(e164).success && (method === "otp" || (signingUp
      ? passwordSchema.safeParse(password).success && validBusinessName && (!stateCode || parsedState.success)
      : loginPasswordSchema.safeParse(password).success));
  let submitLabel = method === "otp" || signingUp ? "Send code" : "Sign in";
  if (stage === "business") submitLabel = "Create business";
  if (stage === "code") submitLabel = signingUp ? "Create account" : "Verify code";

  function signedIn(session: SessionResponse) {
    setPassword("");
    setCode("");
    if (session.businessId === null) setStage("business");
    else onSignedIn();
  }

  async function run(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true); setError(null);
    try { await action(); }
    catch (e) { setError(e instanceof Error ? e.message : "Something went wrong"); }
    finally { running.current = false; setBusy(false); }
  }

  return (
    <View style={s.page}>
      <Text style={s.title}>{stage === "business" ? "Set up your business" : register ? "Create account" : "Sign in"}</Text>
      <Text style={s.subtitle}>
        {stage === "business" ? "Add your first business to start billing."
          : stage === "code" ? `Enter the code for ${e164}`
          : method === "password" ? "Use your phone number and password." : "Request a sign-in code for your phone."}
      </Text>
      {stage === "code" ? (
        <TextInput style={s.input} value={code} onChangeText={setCode} placeholder="6-digit code" keyboardType="number-pad" maxLength={OTP_LENGTH} accessibilityLabel="Sign-in code" />
      ) : stage === "credentials" ? (
        <>
          <TextInput style={s.input} value={phone} onChangeText={setPhone} placeholder="Phone number" keyboardType="phone-pad" maxLength={20} accessibilityLabel="Phone number" />
          {method === "password" ? <TextInput style={s.input} value={password} onChangeText={setPassword} placeholder={register ? `Password (at least ${PASSWORD_MIN_LENGTH} characters)` : "Password"} secureTextEntry autoCapitalize="none" autoCorrect={false} maxLength={PASSWORD_MAX_LENGTH} accessibilityLabel="Password" /> : null}
        </>
      ) : null}
      {stage === "business" || (stage === "credentials" && signingUp) ? (
        <>
          <TextInput style={s.input} value={businessName} onChangeText={setBusinessName} placeholder="Business name" maxLength={BUSINESS_NAME_MAX_LENGTH} accessibilityLabel="Business name" />
          <TextInput style={s.input} value={stateCode} onChangeText={setStateCode} placeholder={signingUp ? "GST state code (optional)" : "GST state code, e.g. 29"} keyboardType="number-pad" maxLength={2} accessibilityLabel="GST state code" />
        </>
      ) : null}
      {error ? <Text style={s.error}>{error}</Text> : null}
      <Pressable style={[s.button, (busy || !ready) && s.buttonOff]} disabled={busy || !ready}
        onPress={() => run(async () => {
          if (stage === "business") signedIn(await createFirstBusiness(businessName.trim(), state));
          else if (stage === "code" && signingUp) {
            businessId.current ??= newId();
            signedIn(await registerWithPassword({ phone: e164, password, code,
              business: { id: businessId.current, name: businessName.trim(), ...(parsedState.success ? { stateCode: state } : {}) } }));
          } else if (stage === "code") signedIn(await verifyOtp(e164, code));
          else if (signingUp) { await requestRegistrationOtp(e164); setStage("code"); }
          else if (method === "otp") { await requestOtp(e164); setStage("code"); }
          else signedIn(await signInWithPassword(e164, password));
        })}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.buttonText}>{submitLabel}</Text>}
      </Pressable>
      {stage === "credentials" && method === "password" && registrationEnabled ? (
        <Pressable disabled={busy} onPress={() => { setRegister(!register); setPassword(""); setError(null); }}>
          <Text style={s.link}>{register ? "Already have an account? Sign in" : "New here? Create an account"}</Text>
        </Pressable>
      ) : null}
      {stage === "code" && signingUp ? <Pressable disabled={busy} onPress={() => run(async () => {
        await requestRegistrationOtp(e164);
        setCode("");
      })}><Text style={s.link}>Resend code</Text></Pressable> : null}
      {stage !== "credentials" ? <Pressable disabled={busy} onPress={() => run(async () => {
        if (stage === "business") await signOut();
        setStage("credentials"); setCode(""); setError(null); businessId.current = null;
      })}><Text style={s.link}>{signingUp ? "Back to account details" : "Back to sign in"}</Text></Pressable> : null}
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
