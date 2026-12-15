import type { HostElement } from "@/test-helpers/text";

/** The nearest element around a node that keeps a screen reader inside it. */
export const modalAround = (node: HostElement | null): HostElement | null =>
  !node ? null : node.props.accessibilityViewIsModal ? node : modalAround(node.parent);
