import { emojiFor } from "./colour";
import type { ModeDef } from "./modes";
import { bodova, pokusaja, tragova } from "./words";

export interface ShareInput {
  mode: ModeDef;
  puzzle: number;
  dateLabel: string;
  guesses: string[];
  answer: string;
  streak: number;
  points: number;
  /** For each opened clue, how many guesses had been made when it was opened. */
  cluesAt: number[];
  url?: string;
}

/** Emoji squares, 8 per line, like Globle; a 💡 marks where a clue was opened. */
export function emojiRows(mode: ModeDef, guesses: string[], answer: string, cluesAt: number[] = []): string {
  const marks: string[] = [];
  guesses.forEach((g, i) => {
    for (const c of cluesAt) if (c === i) marks.push("💡");
    marks.push(emojiFor(mode.distanceKm(g, answer), mode.maxKm, g === answer));
  });
  const lines: string[] = [];
  for (let i = 0; i < marks.length; i += 8) lines.push(marks.slice(i, i + 8).join(""));
  return lines.join("\n");
}

export function shareText(s: ShareInput): string {
  const clues = s.cluesAt.length ? `, ${tragova(s.cluesAt.length)}` : "";
  return [
    `🌡️ Toplo-Hladno · ${s.mode.tab} #${s.puzzle}`,
    `📅 ${s.dateLabel}`,
    `🏅 ${bodova(s.points)} (${pokusaja(s.guesses.length)}${clues})`,
    emojiRows(s.mode, s.guesses, s.answer, s.cluesAt),
    `🔥 Niz: ${s.streak}`,
    "",
    s.url ? `#ToploHladno ${s.url}` : "#ToploHladno",
  ].join("\n");
}

/** Native share sheet on phones, clipboard elsewhere. Resolves to what happened. */
export async function shareOrCopy(text: string): Promise<"shared" | "copied" | "failed"> {
  const mobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
  if (mobile && navigator.share) {
    try {
      await navigator.share({ text });
      return "shared";
    } catch {
      /* cancelled — fall back to clipboard */
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok ? "copied" : "failed";
  }
}
