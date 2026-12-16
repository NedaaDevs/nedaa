let cold = true;

/** Whether this process has yet to show its first screen. */
export const isColdStart = (): boolean => cold;

export const endColdStart = (): void => {
  cold = false;
};
