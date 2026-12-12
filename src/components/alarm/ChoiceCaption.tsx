import { Text } from "@/components/ui/text";

type ChoiceCaptionProps = {
  children: string;
  /** Hide it from readers when the group already speaks it. */
  hidden?: boolean;
};

/** A choice group's caption; readable, since VoiceOver skips a group's name. */
export const ChoiceCaption = ({ children, hidden = false }: ChoiceCaptionProps) => (
  <Text
    size="helper"
    fontWeight="600"
    typography="helper"
    color="$muted"
    accessibilityElementsHidden={hidden}
    importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}>
    {children}
  </Text>
);
