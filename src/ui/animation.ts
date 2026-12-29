/** Longest prefix of the test string that is stepped through; matching itself has no limit. */
export const MAX_ANIMATED = 1000;

export const animatedInput = (input: string) => input.slice(0, MAX_ANIMATED);
