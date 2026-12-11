import { emojiFor } from "./colour";
import type { ModeDef } from "./modes";

export interface ShareInput {
  mode: ModeDef;
  puzzle: number;
  dateLabel: string;
  guesses: string[];
  answer: string;
  streak: number;
  average: number;
  url?: string;
}

/** Emoji squares, 8 per line, like Globle. */
export function emojiRows(mode: ModeDef, guesses: string[], answer: string): string {
  const squares = guesses.map((g) => emojiFor(mode.distanceKm(g, answer), mode.maxKm, g === answer));
  const lines: string[] = [];
  for (let i = 0; i < squares.length; i += 8) lines.push(squares.slice(i, i + 8).join(""));
  return lines.join("\n");
}

export function shareText(s: ShareInput): string {
  const avg = s.average.toLocaleString("hr-HR", { maximumFractionDigits: 2 });
  return [
    `🌡️ Toplo-Hladno · ${s.mode.tab} #${s.puzzle}`,
    `📅 ${s.dateLabel}`,
    `🔥 ${s.streak} | Prosjek: ${avg}`,
    `${emojiRows(s.mode, s.guesses, s.answer)} = ${s.guesses.length}`,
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
