import { ActivityIndicator, type ActivityIndicatorProps } from "react-native";

export function NativeSpinner({ color }: Pick<ActivityIndicatorProps, "color">) {
  return <ActivityIndicator color={color} />;
}
