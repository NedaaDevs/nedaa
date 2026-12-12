/** The option nearest `value`; the earlier of two at equal distance. */
export const nearestOption = <V extends number>(options: readonly V[], value: number): V =>
  options.reduce((best, option) =>
    Math.abs(option - value) < Math.abs(best - value) ? option : best
  );
