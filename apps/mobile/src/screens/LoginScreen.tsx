import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { requestOtp, verifyOtp } from "../auth/session";

export default function LoginScreen({ onSignedIn }: { onSignedIn: () => void }) {
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The API expects E.164. Accept what people actually type and normalise here.
  const e164 = `+91${phone.replace(/\D/g, "").slice(-10)}`;
  const phoneReady = /^\+91\d{10}$/.test(e164);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={s.page}>
      <Text style={s.title}>Sign in</Text>
      <Text style={s.subtitle}>
        {step === "phone"
          ? "We'll send a 6-digit code to your phone."
          : `Code sent to ${e164}`}
      </Text>

      {step === "phone" ? (
        <TextInput
          style={s.input}
          value={phone}
          onChangeText={setPhone}
          placeholder="98765 43210"
          keyboardType="phone-pad"
          autoFocus
          maxLength={14}
        />
      ) : (
        <TextInput
          style={[s.input, s.code]}
          value={code}
          onChangeText={setCode}
          placeholder="------"
          keyboardType="number-pad"
          autoFocus
          maxLength={6}
        />
      )}

      {error ? <Text style={s.error}>{error}</Text> : null}

      <Pressable
        style={[s.button, (busy || (step === "phone" ? !phoneReady : code.length !== 6)) && s.buttonOff]}
        disabled={busy || (step === "phone" ? !phoneReady : code.length !== 6)}
        onPress={() =>
          run(async () => {
            if (step === "phone") {
              await requestOtp(e164);
              setStep("code");
            } else {
              await verifyOtp(e164, code);
              onSignedIn();
            }
          })
        }
      >
        {busy ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={s.buttonText}>{step === "phone" ? "Send code" : "Verify"}</Text>
        )}
      </Pressable>

      {step === "code" ? (
        <Text
          style={s.link}
          onPress={() => {
            setStep("phone");
            setCode("");
            setError(null);
          }}
        >
          Change number
        </Text>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, padding: 24, paddingTop: 96, gap: 12 },
  title: { fontSize: 30, fontWeight: "700", color: "#16213a" },
  subtitle: { fontSize: 14, color: "#6b7280", marginBottom: 12 },
  input: {
    borderWidth: 1,
    borderColor: "#d9dce3",
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 18,
    color: "#16213a",
  },
  code: { letterSpacing: 10, textAlign: "center", fontVariant: ["tabular-nums"] },
  button: {
    backgroundColor: "#16213a",
    borderRadius: 10,
    paddingVertical: 15,
    alignItems: "center",
    marginTop: 4,
  },
  buttonOff: { opacity: 0.4 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  error: { color: "#9e2b1e", fontSize: 13 },
  link: { color: "#6b7280", fontSize: 13, textAlign: "center", marginTop: 8 },
});
