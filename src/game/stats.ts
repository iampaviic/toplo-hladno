import { daysBetween } from "./dates";
import type { Stats } from "./storage";

/** Record a daily win (once per day). A missed day resets the streak to 1. */
export function recordWin(stats: Stats, today: string, guessCount: number): Stats {
  if (stats.lastWin === today) return stats;
  const continued = daysBetween(stats.lastWin, today) === 1;
  const currentStreak = continued ? stats.currentStreak + 1 : 1;
  return {
    gamesWon: stats.gamesWon + 1,
    lastWin: today,
    currentStreak,
    maxStreak: Math.max(currentStreak, stats.maxStreak),
    usedGuesses: [...stats.usedGuesses, guessCount],
  };
}

/** The streak still alive today: won today or yesterday, otherwise it's broken (0). */
export function liveStreak(stats: Stats, today: string): number {
  const gap = daysBetween(stats.lastWin, today);
  return gap === 0 || gap === 1 ? stats.currentStreak : 0;
}

export function averageGuesses(stats: Stats): number {
  if (!stats.usedGuesses.length) return 0;
  const avg = stats.usedGuesses.reduce((a, b) => a + b, 0) / stats.usedGuesses.length;
  return Math.round(avg * 100) / 100;
}
