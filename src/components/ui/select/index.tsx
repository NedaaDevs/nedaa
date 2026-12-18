import React, { useState, useMemo, useRef, useCallback } from "react";
import { Modal, ScrollView, TouchableOpacity, View, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/components/ui/theme-color";
import { Text } from "@/components/ui/text";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { Pressable } from "@/components/ui/pressable";
import { useRTL } from "@/contexts/RTLContext";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { sidePadding } from "@/utils/safeArea";

type SelectItem = {
  label: string;
  value: string;
};

type SelectGroup = {
  label?: string;
  items: SelectItem[];
};

type SelectProps = {
  /** What the control sets; a reader hears it before the chosen value. */
  accessibilityLabel: string;
  selectedValue?: string;
  placeholder?: string;
  onValueChange?: (value: string) => void;
  items?: SelectItem[];
  groups?: SelectGroup[];
  disabled?: boolean;
  groupedRow?: boolean;
};

const ITEM_HEIGHT = 44;

const Select: React.FC<SelectProps> = ({
  accessibilityLabel,
  selectedValue,
  placeholder,
  onValueChange,
  items,
  groups,
  disabled,
  groupedRow = false,
}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { direction, isRTL } = useRTL();
  const allItems = useMemo(() => items ?? groups?.flatMap((g) => g.items) ?? [], [items, groups]);

  const selectedLabel = useMemo(
    () => allItems.find((item) => item.value === selectedValue)?.label,
    [allItems, selectedValue]
  );

  const selectedIndex = useMemo(
    () => allItems.findIndex((item) => item.value === selectedValue),
    [allItems, selectedValue]
  );

  const scrollToSelected = useCallback(() => {
    if (selectedIndex > 0) {
      const offset = Math.max(0, selectedIndex * ITEM_HEIGHT - ITEM_HEIGHT * 2);
      scrollRef.current?.scrollTo({ y: offset, animated: false });
    }
  }, [selectedIndex]);

  const handleOpen = () => setOpen(true);

  const handleSelect = (value: string) => {
    onValueChange?.(value);
    setOpen(false);
  };

  return (
    <>
      {groupedRow ? (
        <ListRow
          variant={LIST_ROW_VARIANT.GROUPED}
          title={accessibilityLabel}
          value={selectedLabel ?? placeholder}
          expanded={open}
          disabled={disabled}
          onPress={handleOpen}
        />
      ) : (
        <Pressable
          disabled={disabled}
          onPress={handleOpen}
          borderColor="$hairline"
          borderWidth={1}
          borderRadius="$control"
          backgroundColor="$raised"
          minHeight="$target"
          paddingHorizontal="$stack"
          justifyContent="center"
          opacity={disabled ? 0.5 : 1}
          accessibilityRole="combobox"
          accessibilityLabel={
            selectedLabel
              ? t("a11y.join", { first: accessibilityLabel, second: selectedLabel })
              : accessibilityLabel
          }
          accessibilityState={{ expanded: open }}>
          <Text color={selectedLabel ? "$fg" : "$muted"}>{selectedLabel ?? placeholder}</Text>
        </Pressable>
      )}

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        {/* A native modal hosts its children outside the root frame's direction and side padding. */}
        <View style={[styles.modalContainer, { direction }, sidePadding(insets, isRTL)]}>
          {/* Stays readable: a screen reader has no swipe to dismiss the sheet. */}
          <TouchableOpacity
            style={styles.backdrop}
            activeOpacity={1}
            accessibilityRole="button"
            accessibilityLabel={t("a11y.dismiss")}
            onPress={() => setOpen(false)}
          />
          <View
            style={[
              styles.sheetContainer,
              {
                backgroundColor: theme.bg.val,
                paddingBottom: insets.bottom || 16,
              },
            ]}>
            <View style={[styles.handle, { backgroundColor: theme.hairline.val }]} />
            <ScrollView
              ref={scrollRef}
              bounces={false}
              overScrollMode="never"
              showsVerticalScrollIndicator={false}
              onLayout={scrollToSelected}
              style={styles.scrollView}>
              <View accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel}>
                {groups
                  ? groups.map((group, gi) => (
                      <View key={gi}>
                        {group.label && (
                          <Text
                            color="$muted"
                            fontSize="$2"
                            fontWeight="600"
                            paddingHorizontal="$group"
                            paddingVertical="$inline">
                            {group.label}
                          </Text>
                        )}
                        {group.items.map((item) => (
                          <SelectOption
                            key={item.value}
                            item={item}
                            isSelected={item.value === selectedValue}
                            onSelect={handleSelect}
                          />
                        ))}
                      </View>
                    ))
                  : allItems.map((item) => (
                      <SelectOption
                        key={item.value}
                        item={item}
                        isSelected={item.value === selectedValue}
                        onSelect={handleSelect}
                      />
                    ))}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
};
Select.displayName = "Select";

const SelectOption: React.FC<{
  item: SelectItem;
  isSelected: boolean;
  onSelect: (value: string) => void;
}> = ({ item, isSelected, onSelect }) => (
  <Pressable
    onPress={() => onSelect(item.value)}
    paddingHorizontal="$group"
    paddingVertical="$stack"
    backgroundColor={isSelected ? "$quietTint" : "transparent"}
    minHeight="$target"
    accessibilityRole="radio"
    accessibilityState={{ selected: isSelected }}
    accessibilityLabel={item.label}>
    <Text color="$fg" fontWeight={isSelected ? "600" : "400"}>
      {item.label}
    </Text>
  </Pressable>
);

const styles = StyleSheet.create({
  modalContainer: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  sheetContainer: {
    maxHeight: "80%",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginTop: 8,
    marginBottom: 8,
  },
  scrollView: {
    flexGrow: 0,
  },
});

export { Select };
export type { SelectProps, SelectItem, SelectGroup };
