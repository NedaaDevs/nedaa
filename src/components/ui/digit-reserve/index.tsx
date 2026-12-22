import type { ComponentProps, ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { Text } from "@/components/ui/text";
import { resolveFontSize, sizeValuesOf } from "@/components/ui/text/sizing";
import { HIDDEN_FROM_READER } from "@/constants/Accessibility";
import { NARROW_SLOT_RATIO } from "@/constants/Countdown";

export type DigitTextProps = Omit<ComponentProps<typeof Text>, "children">;

const LATIN_DIGITS = "0123456789";
/** The digits of each script a figure may use: Latin, Arabic, Persian, Urdu. */
const DIGIT_SETS = [LATIN_DIGITS, "٠١٢٣٤٥٦٧٨٩", "۰۱۲۳۴۵۶۷۸۹"] as const;

export const DIGIT_SPILL_TEST_ID = "digit-spill";

/** The digits of `character`'s script; undefined if it is not a digit. */
export const digitsOf = (character: string) => DIGIT_SETS.find((set) => set.includes(character));

type SizerProps = { digits: string; textProps: DigitTextProps; testID?: string };

/** Every digit of its script in a column, which is as wide as the widest. */
export const DigitSizer = ({ digits, textProps, testID }: SizerProps) => (
  <View testID={testID} {...HIDDEN_FROM_READER} style={styles.sizer}>
    {[...digits].map((digit) => (
      <Text key={digit} {...textProps}>
        {digit}
      </Text>
    ))}
  </View>
);

type BoxProps = {
  /** The digit set of the box's content; undefined for other text. */
  digits: string | undefined;
  textProps: DigitTextProps;
  sizerTestID?: string;
  children: ReactNode;
};

/** `textProps` at the size whose widest digit is as wide as a narrowed slot. */
const narrowed = (textProps: DigitTextProps): DigitTextProps => ({
  ...textProps,
  fontSize:
    (resolveFontSize(textProps.fontSize) ?? sizeValuesOf(textProps.size ?? "md").fontSize) *
    NARROW_SLOT_RATIO,
});

/**
 * A fixed slot for its content. Latin digits share one width, so their slot is
 * as wide as they are. Other scripts get a narrower slot, and a wide digit
 * spills evenly past both sides of it.
 */
export const DigitBox = ({ digits, textProps, sizerTestID, children }: BoxProps) => {
  if (!digits || digits === LATIN_DIGITS) {
    return (
      <View style={styles.slot}>
        {digits && <DigitSizer digits={digits} textProps={textProps} testID={sizerTestID} />}
        {children}
      </View>
    );
  }
  return (
    <View style={styles.narrowSlot}>
      <DigitSizer digits={digits} textProps={narrowed(textProps)} testID={sizerTestID} />
      {/* The line's height; a space is narrower than any slot. */}
      <Text {...textProps} {...HIDDEN_FROM_READER}>
        {" "}
      </Text>
      <View testID={DIGIT_SPILL_TEST_ID} style={styles.spill}>
        {children}
      </View>
    </View>
  );
};

type SlotProps = { text: string; textProps: DigitTextProps; sizerTestID?: string };

/** A digit in its slot, or a run of other text as it is. */
export const DigitSlot = ({ text, textProps, sizerTestID }: SlotProps) => (
  <DigitBox digits={digitsOf(text)} textProps={textProps} sizerTestID={sizerTestID}>
    <Text {...textProps}>{text}</Text>
  </DigitBox>
);

const styles = StyleSheet.create({
  slot: { alignItems: "center", overflow: "hidden" },
  narrowSlot: { alignItems: "center" },
  // Twice the slot's width and centred on it, clipping only above and below.
  spill: {
    position: "absolute",
    top: 0,
    bottom: 0,
    start: "-50%",
    end: "-50%",
    alignItems: "center",
    overflow: "hidden",
  },
  // As wide as its widest digit, and no height, so it sizes only the width.
  sizer: { height: 0, overflow: "hidden" },
});
