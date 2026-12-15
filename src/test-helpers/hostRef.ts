/** The test id of the host view a ref holds, or undefined while it is empty. */
export const refTestID = (node: unknown): string | undefined =>
  (node as { props?: { testID?: string } } | null)?.props?.testID;
