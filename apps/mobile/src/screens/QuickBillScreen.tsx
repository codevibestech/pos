import { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { calcInvoice, formatINR, parseScaledDecimal, type SupplyType } from "@pos/domain";
import { NativeTextInput } from "../components/NativeTextInput";

/**
 * A deliberately small screen that exercises the whole shared-code path:
 * `@pos/domain` resolving through the workspace, running on device, and
 * producing the same paise the server will compute when this bill syncs.
 *
 * If the numbers here match the server's, the monorepo wiring is correct.
 */
export default function QuickBillScreen() {
  const [qty, setQty] = useState("3");
  const [rate, setRate] = useState("333.61");
  const [gst, setGst] = useState("18");
  const [supply, setSupply] = useState<SupplyType>("intra");

  const invoice = useMemo(() => {
    // Parse at the edge, then stay in integers for every calculation.
    const qtyMilli = parseScaledDecimal(qty, 3) ?? 0;
    const ratePaise = parseScaledDecimal(rate, 2) ?? 0;
    const gstRateBp = parseScaledDecimal(gst, 2) ?? 0;

    return calcInvoice([{ qtyMilli, ratePaise, gstRateBp }], supply);
  }, [qty, rate, gst, supply]);

  return (
    <ScrollView contentContainerStyle={s.page}>
      <Text style={s.title}>Quick bill</Text>
      <Text style={s.subtitle}>Totals computed by @pos/domain</Text>

      <Field label="Quantity" value={qty} onChange={setQty} />
      <Field label="Rate (₹)" value={rate} onChange={setRate} />
      <Field label="GST %" value={gst} onChange={setGst} />

      <View style={s.toggleRow}>
        {(["intra", "inter"] as const).map((type) => (
          <Text
            key={type}
            onPress={() => setSupply(type)}
            style={[s.toggle, supply === type && s.toggleOn]}
          >
            {type === "intra" ? "Same state" : "Other state"}
          </Text>
        ))}
      </View>

      <View style={s.card}>
        <Row label="Taxable" value={formatINR(invoice.taxablePaise)} />
        {supply === "intra" ? (
          <>
            <Row label="CGST" value={formatINR(invoice.cgstPaise)} />
            <Row label="SGST" value={formatINR(invoice.sgstPaise)} />
          </>
        ) : (
          <Row label="IGST" value={formatINR(invoice.igstPaise)} />
        )}
        <Row label="Round off" value={formatINR(invoice.roundOffPaise)} />
        <View style={s.divider} />
        <Row label="Total" value={formatINR(invoice.totalPaise)} strong />
      </View>

      <Text style={s.note}>
        Money never leaves integer paise. {invoice.totalPaise} paise is the stored
        value; the rupee string above exists only to be looked at.
      </Text>
    </ScrollView>
  );
}

function Field(props: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <View style={s.field}>
      <Text style={s.label}>{props.label}</Text>
      <NativeTextInput
        style={s.input}
        value={props.value}
        onChangeText={props.onChange}
        keyboardType="decimal-pad"
      />
    </View>
  );
}

function Row(props: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={s.row}>
      <Text style={[s.rowLabel, props.strong && s.strong]}>{props.label}</Text>
      <Text style={[s.rowValue, props.strong && s.strong]}>{props.value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  page: { padding: 20, paddingTop: 64, gap: 12 },
  title: { fontSize: 28, fontWeight: "700", color: "#16213a" },
  subtitle: { fontSize: 13, color: "#6b7280", marginBottom: 8 },
  field: { gap: 6 },
  label: { fontSize: 12, fontWeight: "600", color: "#6b7280" },
  input: {
    borderWidth: 1,
    borderColor: "#d9dce3",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: "#16213a",
  },
  toggleRow: { flexDirection: "row", gap: 8, marginVertical: 4 },
  toggle: {
    flex: 1,
    textAlign: "center",
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#d9dce3",
    color: "#6b7280",
    overflow: "hidden",
  },
  toggleOn: { backgroundColor: "#16213a", color: "#fff", borderColor: "#16213a" },
  card: {
    marginTop: 12,
    padding: 16,
    borderRadius: 12,
    backgroundColor: "#f6f3ee",
    borderWidth: 1,
    borderColor: "#e6dfd4",
    gap: 8,
  },
  row: { flexDirection: "row", justifyContent: "space-between" },
  rowLabel: { fontSize: 14, color: "#6b7280" },
  rowValue: { fontSize: 14, color: "#16213a", fontVariant: ["tabular-nums"] },
  divider: { height: 1, backgroundColor: "#e6dfd4", marginVertical: 4 },
  strong: { fontSize: 17, fontWeight: "700", color: "#16213a" },
  note: { fontSize: 12, color: "#8a8880", lineHeight: 18, marginTop: 8 },
});
