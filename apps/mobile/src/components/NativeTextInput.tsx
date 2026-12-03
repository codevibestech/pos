import { TextInput } from "react-native";
import type { ComponentPropsWithRef } from "react";

export function NativeTextInput(props: ComponentPropsWithRef<typeof TextInput>) {
  return <TextInput {...props} />;
}
