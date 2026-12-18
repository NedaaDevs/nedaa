import { useState } from "react";
import { ScrollView } from "react-native";
import { useTranslation } from "react-i18next";

import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";

/** How much of the log the preview shows; the whole log is sent. */
export const LOG_PREVIEW_CHARS = 8000;

/** The bounded preview's height, where it scrolls inside its host. */
const SCROLL_HEIGHT = 200;

type Props = {
  /** The log exactly as it will be sent; unset until it is built. */
  body: string | undefined;
  /** Builds the log on the first open; a failed build leaves it closed. */
  onOpen?: () => Promise<unknown>;
  /** Scrolls the text in its own box; unset, it flows in the host's scroll. */
  bounded?: boolean;
  expanded?: boolean;
};

/** A Preview toggle that shows the start of the log a report carries. */
export const LogPreview = ({ body, onOpen, bounded = false, expanded = false }: Props) => {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  const label = t(shown ? "feedback.logs.hidePreview" : "feedback.logs.preview");

  const toggle = async () => {
    if (shown) return setShown(false);
    // Closed until the log exists, so a second tap tries the build again.
    if (body === undefined && onOpen) {
      const built = await onOpen().then(
        () => true,
        () => false
      );
      if (!built) return;
    }
    setShown(true);
  };

  const text =
    (expanded || shown) && body !== undefined ? (
      <Text size="xs" color="$typographySecondary">
        {expanded ? body : body.slice(0, LOG_PREVIEW_CHARS)}
      </Text>
    ) : null;

  return (
    <>
      {!expanded ? (
        <Pressable
          onPress={toggle}
          accessibilityRole="button"
          accessibilityState={{ expanded: shown }}
          accessibilityLabel={label}
          alignSelf="flex-start"
          minHeight="$target"
          justifyContent="center">
          <Text size="xs" color="$accentPrimary">
            {label}
          </Text>
        </Pressable>
      ) : null}
      {text && bounded ? (
        <ScrollView
          style={{ maxHeight: SCROLL_HEIGHT }}
          nestedScrollEnabled
          showsVerticalScrollIndicator>
          {text}
        </ScrollView>
      ) : (
        text
      )}
    </>
  );
};
