import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";

import { isSignedIn } from "./auth/session";
import { migrate } from "./db/client";
import LoginScreen from "./screens/LoginScreen";
import QuickBillScreen from "./screens/QuickBillScreen";

export default function App() {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        // The local database must exist before any screen reads from it.
        migrate();
        setSignedIn(await isSignedIn());
        setReady(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);

  const onSignedIn = useCallback(() => setSignedIn(true), []);

  if (error) {
    return (
      <View style={s.center}>
        <Text style={s.error}>Could not start</Text>
        <Text style={s.errorDetail}>{error}</Text>
      </View>
    );
  }

  if (!ready) return <View style={s.center} />;

  return (
    <>
      <StatusBar style="dark" />
      {signedIn ? <QuickBillScreen /> : <LoginScreen onSignedIn={onSignedIn} />}
    </>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 8 },
  error: { fontSize: 16, fontWeight: "700", color: "#9e2b1e" },
  errorDetail: { fontSize: 13, color: "#6b7280", textAlign: "center" },
});
