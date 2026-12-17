import type { DimensionValue, ViewStyle } from "react-native";
import {
  Align,
  Direction,
  Edge,
  Errata,
  FlexDirection,
  Gutter,
  PositionType,
  loadYoga,
  Wrap,
} from "yoga-layout/load";

import { AppDirection } from "@/enums/app";
import { type HostElement, styleOf } from "@/test-helpers/text";

type Yoga = Awaited<ReturnType<typeof loadYoga>>;
type YogaNode = ReturnType<Yoga["Node"]["create"]>;
type YogaConfig = ReturnType<Yoga["Config"]["create"]>;

/** Yoga's spec layout, and the errata React Native lays a screen out with. */
export const YOGA_ERRATA = { SPEC: Errata.None, REACT_NATIVE: Errata.All } as const;
export type YogaErrata = (typeof YOGA_ERRATA)[keyof typeof YOGA_ERRATA];

/** A view as Yoga sees it: its style and the views inside it. */
export type YogaBox = { style: ViewStyle; children?: YogaBox[] };

/** A view's horizontal span, in points from the root's physical left. */
export type Span = { left: number; width: number };

/** A view's vertical place, in points from the root's top. */
export type Rows = { top: number; height: number };

// Physical edges stay put; logical ones resolve by the inherited direction.
const INSETS = [
  ["left", Edge.Left],
  ["right", Edge.Right],
  ["start", Edge.Start],
  ["end", Edge.End],
] as const;
const MARGINS = [
  ["marginLeft", Edge.Left],
  ["marginRight", Edge.Right],
  ["marginStart", Edge.Start],
  ["marginEnd", Edge.End],
] as const;
const PADDINGS = [
  ["padding", Edge.All],
  ["paddingHorizontal", Edge.Horizontal],
  ["paddingLeft", Edge.Left],
  ["paddingRight", Edge.Right],
  ["paddingStart", Edge.Start],
  ["paddingEnd", Edge.End],
] as const;
const GAPS = [
  ["gap", Gutter.All],
  ["columnGap", Gutter.Column],
] as const;

// The vertical edges, read only by `layOutHostRows`.
const ROW_MARGINS = [
  ["marginTop", Edge.Top],
  ["marginBottom", Edge.Bottom],
] as const;
const ROW_PADDINGS = [
  ["paddingVertical", Edge.Vertical],
  ["paddingTop", Edge.Top],
  ["paddingBottom", Edge.Bottom],
] as const;

const ALIGN: Record<NonNullable<ViewStyle["alignSelf"]>, Align> = {
  auto: Align.Auto,
  "flex-start": Align.FlexStart,
  "flex-end": Align.FlexEnd,
  center: Align.Center,
  stretch: Align.Stretch,
  baseline: Align.Baseline,
};

const FLEX_DIRECTION: Record<NonNullable<ViewStyle["flexDirection"]>, FlexDirection> = {
  row: FlexDirection.Row,
  "row-reverse": FlexDirection.RowReverse,
  column: FlexDirection.Column,
  "column-reverse": FlexDirection.ColumnReverse,
};

const DIRECTION: Record<AppDirection, Direction> = {
  [AppDirection.LTR]: Direction.LTR,
  [AppDirection.RTL]: Direction.RTL,
};

const FLEX_WRAP: Record<NonNullable<ViewStyle["flexWrap"]>, Wrap> = {
  wrap: Wrap.Wrap,
  nowrap: Wrap.NoWrap,
  "wrap-reverse": Wrap.WrapReverse,
};

const STYLE_DIRECTION: Record<NonNullable<ViewStyle["direction"]>, Direction> = {
  inherit: Direction.Inherit,
  ltr: Direction.LTR,
  rtl: Direction.RTL,
};

// The host type React Native measures as one leaf.
const HOST_TEXT = "Text";

const isPercent = (value: string): value is `${number}%` => value.endsWith("%");

const length = (value: DimensionValue | string | undefined) =>
  typeof value === "number" || (typeof value === "string" && isPercent(value)) ? value : undefined;

let yoga: Promise<Yoga> | undefined;

/** Only the horizontal layout unless `vertical`: heights stay unset. */
const build = (
  engine: Yoga,
  config: YogaConfig,
  { style, children = [] }: YogaBox,
  vertical: boolean
): YogaNode => {
  const node = engine.Node.create(config);
  if (style.direction) node.setDirection(STYLE_DIRECTION[style.direction]);
  if (style.position === "absolute") node.setPositionType(PositionType.Absolute);
  if (style.flexDirection) node.setFlexDirection(FLEX_DIRECTION[style.flexDirection]);
  if (style.alignItems) node.setAlignItems(ALIGN[style.alignItems]);
  if (style.alignSelf) node.setAlignSelf(ALIGN[style.alignSelf]);
  if (style.flexWrap) node.setFlexWrap(FLEX_WRAP[style.flexWrap]);
  node.setFlex(style.flex);
  node.setFlexGrow(style.flexGrow);
  node.setFlexShrink(style.flexShrink);
  node.setFlexBasis(length(style.flexBasis));
  node.setWidth(length(style.width));
  node.setMinWidth(length(style.minWidth));
  node.setMaxWidth(length(style.maxWidth));
  INSETS.forEach(([key, edge]) => node.setPosition(edge, length(style[key])));
  MARGINS.forEach(([key, edge]) => node.setMargin(edge, length(style[key])));
  PADDINGS.forEach(([key, edge]) => node.setPadding(edge, length(style[key])));
  GAPS.forEach(([key, gutter]) => node.setGap(gutter, length(style[key])));
  if (vertical) {
    node.setHeight(length(style.height));
    node.setMinHeight(length(style.minHeight));
    ROW_MARGINS.forEach(([key, edge]) => node.setMargin(edge, length(style[key])));
    ROW_PADDINGS.forEach(([key, edge]) => node.setPadding(edge, length(style[key])));
    node.setGap(Gutter.Row, length(style.rowGap));
  }
  children.forEach((child, index) =>
    node.insertChild(build(engine, config, child, vertical), index)
  );
  return node;
};

type Place = { span: Span; content: Span; rows: Rows };

/** Each node's span, the span inside its padding, and its rows, in tree order. */
const boxes = (node: YogaNode, parentLeft = 0, parentTop = 0): Place[] => {
  const left = parentLeft + node.getComputedLeft();
  const top = parentTop + node.getComputedTop();
  const width = node.getComputedWidth();
  const start = node.getComputedPadding(Edge.Left);
  const end = node.getComputedPadding(Edge.Right);
  const children = Array.from({ length: node.getChildCount() }, (_, index) =>
    boxes(node.getChild(index), left, top)
  );
  return [
    {
      span: { left, width },
      content: { left: left + start, width: width - start - end },
      rows: { top, height: node.getComputedHeight() },
    },
    ...children.flat(),
  ];
};

const layOut = async (
  root: YogaBox,
  direction: AppDirection,
  errata: YogaErrata,
  vertical = false
) => {
  yoga ??= loadYoga();
  const engine = await yoga;
  const config = engine.Config.create();
  config.setErrata(errata);
  const node = build(engine, config, root, vertical);
  node.calculateLayout(undefined, undefined, DIRECTION[direction]);
  const result = boxes(node);
  node.freeRecursive();
  config.free();
  return result;
};

/** Lays the tree out in `direction`; spans list the root, then tree order. */
export const layOutSpans = async (root: YogaBox, direction: AppDirection): Promise<Span[]> =>
  (await layOut(root, direction, YOGA_ERRATA.SPEC)).map(({ span }) => span);

const hostChildren = (element: HostElement): HostElement[] =>
  element.type === HOST_TEXT
    ? []
    : element.children.filter((child): child is HostElement => typeof child !== "string");

const hostBox = (element: HostElement): YogaBox => ({
  style: styleOf(element) ?? {},
  children: hostChildren(element).map(hostBox),
});

const treeOrder = (element: HostElement): HostElement[] => [
  element,
  ...hostChildren(element).flatMap(treeOrder),
];

/** A text stands one line tall, since Yoga cannot measure its glyphs. */
const lineTall = (box: YogaBox, element: HostElement): YogaBox => ({
  style:
    element.type === HOST_TEXT
      ? { ...box.style, height: box.style.height ?? styleOf(element)?.lineHeight }
      : box.style,
  children: hostChildren(element).map((child) => lineTall(hostBox(child), child)),
});

type HostLayout = { width: number; direction: AppDirection; errata: YogaErrata };

const placeHost = async (
  element: HostElement,
  box: YogaBox,
  { width, direction, errata }: HostLayout,
  vertical?: boolean
) => {
  const laid = await layOut(
    { ...box, style: { ...box.style, width } },
    direction,
    errata,
    vertical
  );
  const order = treeOrder(element);
  return (view: HostElement) => {
    const index = order.indexOf(view);
    if (index < 0) throw new Error("the view is outside the laid-out tree");
    return laid[index];
  };
};

/** Where each rendered view lands when `element` is laid out `width` wide. */
export const layOutHost = async (element: HostElement, layout: HostLayout) => {
  const at = await placeHost(element, hostBox(element), layout);
  return {
    /** The view's own span. */
    span: (view: HostElement) => at(view).span,
    /** The span inside the view's padding. */
    content: (view: HostElement) => at(view).content,
  };
};

/** Each rendered view's top and height, with every text one line tall. */
export const layOutHostRows = async (element: HostElement, layout: HostLayout) => {
  const at = await placeHost(element, lineTall(hostBox(element), element), layout, true);
  return (view: HostElement): Rows => at(view).rows;
};
