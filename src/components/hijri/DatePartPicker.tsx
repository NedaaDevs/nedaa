import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { Stepper, STEPPER_ORIENTATION } from "@/components/ui/stepper";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { HIDDEN_FROM_READER } from "@/constants/Accessibility";
import { HIJRI_CONVERTER_TEST_ID, type DatePart } from "@/constants/HijriConverter";

export type DatePartColumn = {
  part: DatePart;
  label: string;
  value: number;
  min: number;
  max: number;
  /** The value as drawn. */
  shown: string;
  /** The value as a screen reader says it. */
  spoken: string;
  /** Steps past either end come round to the other. */
  wrap: boolean;
  /** The column's share of the row. */
  flex: number;
};

type Props = {
  columns: DatePartColumn[];
  onChange: (part: DatePart, value: number) => void;
  /** A line under the columns, such as a day moved to the month's end. */
  note?: string | null;
};

/** A date set one part at a time, each part a column of up, value, down. */
export const DatePartPicker = ({ columns, onChange, note }: Props) => {
  return (
    <VStack gap="$stack">
      <HStack gap="$tight">
        {columns.map((column) => (
          <VStack
            key={column.part}
            testID={HIJRI_CONVERTER_TEST_ID.COLUMN[column.part]}
            flex={column.flex}
            gap="$tight">
            {/* The stepper names itself; the reader skips the drawn label. */}
            <Text
              {...HIDDEN_FROM_READER}
              size="sm"
              fontWeight="600"
              color="$muted"
              textAlign="center">
              {column.label}
            </Text>
            <Stepper
              orientation={STEPPER_ORIENTATION.VERTICAL}
              wrap={column.wrap}
              value={column.value}
              min={column.min}
              max={column.max}
              accessibilityLabel={column.label}
              valueText={column.spoken}
              onChange={(next) => onChange(column.part, next)}>
              <Box
                alignSelf="stretch"
                minHeight="$target"
                justifyContent="center"
                paddingHorizontal="$tight"
                borderRadius="$control"
                backgroundColor="$bg"
                borderWidth={1.5}
                borderColor="$border">
                <Text
                  size="lg"
                  fontWeight="600"
                  color="$fg"
                  textAlign="center"
                  numberOfLines={1}
                  adjustsFontSizeToFit>
                  {column.shown}
                </Text>
              </Box>
            </Stepper>
          </VStack>
        ))}
      </HStack>
      {note && (
        <Text size="helper" color="$muted">
          {note}
        </Text>
      )}
    </VStack>
  );
};
