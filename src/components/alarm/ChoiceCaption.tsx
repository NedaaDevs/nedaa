import { Text } from "@/components/ui/text";

/** A choice group's caption; readable, since VoiceOver skips a group's name. */
export const ChoiceCaption = ({ children }: { children: string }) => (
  <Text size="xs" fontWeight="600" color="$muted">
    {children}
  </Text>
);
