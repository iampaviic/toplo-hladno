/** Every puzzle starts with this many points. */
export const START_POINTS = 1000;
/** Each wrong guess costs this much. */
export const MISS_COST = 50;
/** A solved puzzle is always worth at least this much. */
export const MIN_POINTS = 100;
/** The clues open in order; each costs more than the last. */
export const CLUE_COSTS = [100, 150, 150, 200] as const;
/** How many guesses before the first clue can be opened. */
export const CLUE_AFTER = 3;

export function cluesCost(opened: number): number {
  return CLUE_COSTS.slice(0, opened).reduce((a, b) => a + b, 0);
}

/**
 * Points for a game so far. While playing every guess is a miss; once won, the last guess isn't.
 * Never below MIN_POINTS.
 */
export function points(guesses: number, won: boolean, clues: number): number {
  const misses = won ? Math.max(guesses - 1, 0) : guesses;
  return Math.max(MIN_POINTS, START_POINTS - MISS_COST * misses - cluesCost(clues));
}

/** Whether the next clue can be opened now. */
export function clueReady(guesses: number, opened: number, won: boolean): boolean {
  return !won && guesses >= CLUE_AFTER && opened < CLUE_COSTS.length;
}
