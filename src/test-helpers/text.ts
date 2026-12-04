import { screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import type { TextSize } from "@/components/ui/text";
import { sizeValuesOf } from "@/components/ui/text/sizing";

export type HostElement = ReturnType<typeof screen.getByText>;

/** The font size a size name renders at the default text preset. */
export const fontSizeOf = (size: TextSize): number => sizeValuesOf(size).fontSize;

/** A rendered element's style, flattened from RN's array-or-object form. */
export const styleOf = (element: HostElement) => StyleSheet.flatten(element.props.style);

/** An element and every host element under it, in tree order. */
export const hostNodesIn = (element: HostElement): HostElement[] => [
  element,
  ...element.children.flatMap((child) => (typeof child === "string" ? [] : hostNodesIn(child))),
];

/** The room an element has at its end, as Android adds it to running text. */
export const endRoomOf = (element: HostElement): number => {
  const room = styleOf(element)?.paddingEnd;
  return typeof room === "number" ? room : 0;
};

/** Room a field has for its line: a pinned row's inside, else the field's own floor. */
export const lineRoomOf = (field: HostElement): number => {
  const row = field.parent ? styleOf(field.parent) : undefined;
  if (row?.height === undefined) return Number(styleOf(field)?.minHeight);
  const padding = (side: unknown) => Number(side ?? row.paddingVertical ?? row.padding ?? 0);
  const border = (side: unknown) => Number(side ?? row.borderWidth ?? 0);

  return (
    Number(row.height) -
    padding(row.paddingTop) -
    padding(row.paddingBottom) -
    border(row.borderTopWidth) -
    border(row.borderBottomWidth)
  );
};

/** A rendered text's line box as a multiple of its font size. */
export const lineRatioOf = (element: HostElement): number => {
  const { fontSize, lineHeight } = styleOf(element) ?? {};
  return Number(lineHeight) / Number(fontSize);
};
