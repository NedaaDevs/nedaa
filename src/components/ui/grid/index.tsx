import { createContext, use, useState, type ReactNode } from "react";
import {
  PixelRatio,
  View,
  type DimensionValue,
  type LayoutChangeEvent,
  type ViewStyle,
} from "react-native";
import Animated, { Easing, LinearTransition } from "react-native-reanimated";
import { getTokenValue, type SpaceTokens } from "tamagui";

import { useReducedMotion } from "@/hooks/useReducedMotion";

/** Test ids for the grid and its items. */
export const GRID_PART = { ROOT: "grid", ITEM: "grid-item" } as const;

/** A moved item glides to its new place and width, then settles. */
const GLIDE = LinearTransition.duration(420).easing(Easing.out(Easing.cubic));

type Columns = { column?: number; full?: number; share: DimensionValue; animate: boolean };

const GridContext = createContext<Columns>({ share: "50%", animate: false });

/** A space token by name; a raw number would bypass the scale. */
type SpaceName = Extract<SpaceTokens, `$${string}`>;

/** The columns for a grid `width` wide with `gap` between cells. */
export type ColumnRule = (room: { width: number; gap: number }) => number;

/**
 * One row of `count` cells when each keeps `minCell`, else the most equal rows
 * the count allows.
 */
export const columnsToFit = (
  count: number,
  { width, gap }: { width: number; gap: number },
  minCell: number
) => ((width - gap * (count - 1)) / count >= minCell ? count : Math.ceil(count / 2));

type GridProps = { columns: number | ColumnRule; gap: SpaceName; children: ReactNode };

/**
 * Equal columns, items wrapping row by row; a wide item takes a whole row. A rule
 * chooses the columns from the width the grid measures; the cells are not drawn
 * until it has one, so a layout is never drawn and then changed.
 */
const GridRoot = ({ columns: wanted, gap, children }: GridProps) => {
  const reduced = useReducedMotion();
  const [width, setWidth] = useState<number>();
  const space = Number(getTokenValue(gap, "space"));
  const held = typeof wanted !== "number" && width === undefined;
  const columns =
    typeof wanted === "number" ? wanted : width === undefined ? 1 : wanted({ width, gap: space });
  const column = width === undefined ? undefined : (width - space * (columns - 1)) / columns;

  return (
    <View
      testID={GRID_PART.ROOT}
      onLayout={({ nativeEvent }: LayoutChangeEvent) => setWidth(nativeEvent.layout.width)}
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        columnGap: space,
        rowGap: space,
      }}>
      <GridContext
        value={{
          column,
          full: width,
          share: `${100 / columns - 2}%`,
          animate: !reduced,
        }}>
        {held ? null : children}
      </GridContext>
    </View>
  );
};

type Cell = Omit<Columns, "animate"> & { wide?: boolean; hairline: number };

// A measured width is pixel-rounded and Yoga wraps on any overflow, so a
// column cell starts one hairline short and grows back to at most a column.
export const gridCellStyle = ({ wide, column, full, share, hairline }: Cell): ViewStyle => {
  if (wide) return { width: full ?? "100%" };
  if (column === undefined) return { width: share };
  return { flexBasis: column - hairline, flexGrow: 1, maxWidth: column };
};

/** One cell; `wide` spans the row. */
const GridItem = ({ wide, children }: { wide?: boolean; children: ReactNode }) => {
  const { animate, ...columns } = use(GridContext);
  const style = gridCellStyle({ ...columns, wide, hairline: 1 / PixelRatio.get() });

  return (
    <Animated.View testID={GRID_PART.ITEM} layout={animate ? GLIDE : undefined} style={style}>
      {children}
    </Animated.View>
  );
};

export const Grid = Object.assign(GridRoot, { Item: GridItem });
