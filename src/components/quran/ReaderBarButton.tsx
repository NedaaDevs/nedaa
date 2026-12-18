import type { ReactNode, Ref } from "react";

import type { ViewInstance } from "react-native";

import { Pressable } from "@/components/ui/pressable";

type Props = { onPress: () => void; label: string; children: ReactNode; ref?: Ref<ViewInstance> };

/** A reader top-bar control: its icon centred in a `$target` square. */
const ReaderBarButton = ({ onPress, label, children, ref }: Props) => (
  <Pressable
    ref={ref}
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={label}
    alignItems="center"
    justifyContent="center">
    {children}
  </Pressable>
);

export default ReaderBarButton;
