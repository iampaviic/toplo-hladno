import { dailyAnswer, randomAnswer } from "../game/answer";
import { BANDS, SOLVED_LINE, SOLVED_WASH, bandFill, fillFor, heatBand, lineFor } from "../game/colour";
import { addDays, dayKey, formatDay, formatDayLong, formatDayShort, formatDayStamp, puzzleNumber, secondsUntilNextDay } from "../game/dates";
import { cluesFor } from "../game/clues";
import { answerOn, collected, honours, newHonours } from "../game/collection";
import { TOWARD, compass8 } from "../game/direction";
import { formatKm } from "../game/distance";
import { MODES, type ModeDef, type ModeItem, type ModeKey } from "../game/modes";
import { CLUE_AFTER, CLUE_COSTS, MISS_COST, MIN_POINTS, START_POINTS, clueReady, points } from "../game/score";
import { shareOrCopy, shareText } from "../game/share";
import { averageGuesses, averagePoints, backfillHistory, liveStreak, recentDays, recordDay, recordWin } from "../game/stats";
import { emptyStats, storage, type History, type Settings } from "../game/storage";
import { bodova, tragova } from "../game/words";
import { $, h, toast } from "./dom";
import { GameMap, countrySilhouette, type MapMark } from "./map";
import { needleHtml, outlineSvg } from "./marks";
import { Modal } from "./modal";
import { renderPassport } from "./passport";
import { Sound } from "./sound";

interface Session {
  mode: ModeDef;
  practice: boolean;
  day: string;
  answer: string;
  guesses: string[];
  won: boolean;
  /** For each opened clue, how many guesses had been made when it was opened. */
  clues: number[];
}

const MODE_KEYS = Object.keys(MODES) as ModeKey[];
const INK = "#38271c";
const HATCH_CSS = "repeating-linear-gradient(45deg, var(--ink) 0 2px, var(--paper) 2px 5px)";

/** An HTML string as a node. */
const node = (html: string) => h("span", { html }).firstElementChild as HTMLElement;

const fmtNum = (n: number) => n.toLocaleString("hr-HR", { maximumFractionDigits: 1 });
const daysWord = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? "dan" : "dana");
const clock = (s: number) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};

export class App {
  private settings: Settings = storage.loadSettings();
  private history: History = storage.loadHistory();
  private s!: Session;
  private map: GameMap;
  private modal = new Modal();
  private sortByDistance = true;
  private suggestIndex = -1;
  private suggestionItems: ModeItem[] = [];
  private countdownTimer?: number;
  private sound = new Sound(this.settings.sound);
  private stopPassport?: () => void;

  private input = $<HTMLInputElement>("#guess-input");
  private suggestions = $<HTMLUListElement>("#suggestions");
  private message = $("#message");

  constructor() {
    // Players from before the history existed keep their current streak on the 14-day strip.
    let history = this.history;
    for (const k of MODE_KEYS) history = backfillHistory(history, k, storage.loadStats(k));
    if (history !== this.history) storage.saveHistory((this.history = history));

    this.map = new GameMap($("#map"), $("#tooltip"), document.querySelector<SVGSVGElement>("#legend-scale")!);
    $("#zoom-reset").innerHTML = `<svg viewBox="0 0 26 22" aria-hidden="true"><path d="${countrySilhouette(26, 22)}"/></svg>`;
    this.applyTheme();
    this.bind();
    this.route(false);
    window.setInterval(() => this.checkNewDay(), 30_000);
    document.addEventListener("visibilitychange", () => this.checkNewDay());
  }

  // ---------------------------------------------------------------- game flow

  /** `byUser`: the player navigated (sounds allowed), as opposed to the first load. */
  private route(byUser: boolean): void {
    if (location.hash.includes("putovnica")) return this.showPassport(byUser);
    const key: ModeKey = location.hash.includes("zupanija") ? "zupanija" : "grad";
    const fromPassport = this.hidePassport();
    // Back from the passport to the same game: keep it as it was, practice included.
    if (this.s && this.s.mode.key === key && (fromPassport || !this.s.practice)) return;
    this.startDaily(key);
  }

  private showPassport(byUser: boolean): void {
    this.closeSuggestions();
    this.stopPassport?.();
    const host = $("#passport");
    $("main.layout").hidden = true;
    host.hidden = false;
    document.documentElement.dataset.view = "putovnica";
    $("#lnk-passport").setAttribute("aria-current", "page");
    this.stopPassport = renderPassport(host, this.history, {
      onDay: (day) => this.openDay(day),
      back: `#/${this.s?.mode.key ?? "grad"}`,
    });
    window.scrollTo(0, 0);
    host.querySelector<HTMLElement>("h1")?.focus();
    if (byUser) this.sound.play("page");
  }

  /** Returns whether the passport was open. */
  private hidePassport(): boolean {
    const host = $("#passport");
    if (host.hidden) return false;
    this.stopPassport?.();
    this.stopPassport = undefined;
    host.hidden = true;
    host.replaceChildren();
    $("main.layout").hidden = false;
    delete document.documentElement.dataset.view;
    $("#lnk-passport").removeAttribute("aria-current");
    window.scrollTo(0, 0);
    return true;
  }

  private dailyAnswerId(mode: ModeDef, day: string): string {
    return dailyAnswer(mode.items, mode.seed, day).id;
  }

  private startDaily(key: ModeKey): void {
    const mode = MODES[key];
    const day = dayKey();
    const saved = storage.loadGame(key, day);
    const known = new Set(mode.items.map((i) => i.id));
    this.s = {
      mode,
      practice: false,
      day,
      answer: this.dailyAnswerId(mode, day),
      guesses: saved.guesses.filter((g) => known.has(g)),
      won: saved.won,
      clues: (saved.clues ?? []).filter((n) => Number.isInteger(n)).slice(0, CLUE_COSTS.length),
    };
    this.enterGame();
  }

  private startPractice(): void {
    const mode = this.s.mode;
    const day = dayKey();
    const daily = mode.items.find((i) => i.id === this.dailyAnswerId(mode, day));
    const answer = randomAnswer(mode.items, daily).id;
    this.s = { mode, practice: true, day, answer, guesses: [], won: false, clues: [] };
    this.enterGame();
    this.input.focus();
  }

  private enterGame(): void {
    document.documentElement.dataset.mode = this.s.mode.key;
    this.map.setMode(this.s.mode.key);
    this.say("");
    this.closeSuggestions();
    this.input.value = "";
    this.render();
    if (this.s.won) this.frameWin();
    else if (this.s.guesses.length) this.map.frame(this.s.guesses, this.frameZoom());
    else this.map.reset(false);
  }

  private checkNewDay(): void {
    if (document.visibilityState === "hidden" || !this.s || this.s.practice) return;
    if (dayKey() !== this.s.day) {
      this.startDaily(this.s.mode.key);
      toast("Stigla je nova zagonetka.");
    }
  }

  private submit(raw: string): void {
    const text = raw.trim();
    if (!text || this.s.won) return;
    const { mode } = this.s;
    const item = mode.matcher.find(text);
    if (!item) {
      this.notFound(text);
      this.shake();
      this.sound.play("miss");
      return;
    }
    if (this.s.guesses.includes(item.id)) {
      this.say(`${item.name} je već u kazalu.`, "error");
      this.renderList(item.id);
      this.shake();
      this.sound.play("miss");
      return;
    }

    this.s.guesses.push(item.id);
    this.input.value = "";
    this.closeSuggestions();
    this.say("");
    if (item.id === this.s.answer) this.s.won = true;

    this.persist();
    this.render(item.id);
    if (this.s.won) this.onWin();
    else {
      this.map.frame(this.s.guesses, this.frameZoom());
      this.sound.play(heatBand(mode.distanceKm(item.id, this.s.answer), mode.maxKm));
    }
  }

  private onWin(): void {
    const { mode, practice, day, guesses, clues } = this.s;
    let honoured = false;
    if (!practice) {
      const score = this.points();
      storage.saveStats(mode.key, recordWin(storage.loadStats(mode.key), day, guesses.length, score));
      const before = this.history;
      this.history = recordDay(this.history, mode.key, day, guesses, { points: score, clues: clues.length });
      storage.saveHistory(this.history);
      honoured = newHonours(before, this.history).length > 0;
      this.renderTabs();
    }
    this.sound.win(honoured);
    this.renderResult(true);
    this.frameWin();
    $("#result").focus();
  }

  /** After a win: the answer and the warm guesses around it. */
  private frameWin(): void {
    const { mode, answer, guesses } = this.s;
    const near = guesses.filter((g) => g !== answer && mode.distanceKm(g, answer) <= mode.maxKm * 0.25);
    this.map.frame([answer, ...near], mode.key === "grad" ? 6 : 3);
  }

  private frameZoom(): number {
    return this.s.mode.key === "grad" ? 4 : 1.8;
  }

  private points(): number {
    return points(this.s.guesses.length, this.s.won, this.s.clues.length);
  }

  /** Open the next clue, if one is ready. */
  private openClue(): void {
    const { guesses, clues, won } = this.s;
    if (!clueReady(guesses.length, clues.length, won)) return;
    clues.push(guesses.length);
    this.persist();
    this.sound.play("page");
    this.renderFeedback(true);
    this.renderClues(true);
    $("#clues").querySelector<HTMLElement>(".clue-next")?.focus();
  }

  private persist(): void {
    if (this.s.practice) return;
    storage.saveGame(this.s.mode.key, { day: this.s.day, guesses: this.s.guesses, won: this.s.won, clues: this.s.clues });
  }

  // ---------------------------------------------------------------- colours

  private fillOf(id: string): string {
    const { mode, answer } = this.s;
    if (id === answer) return this.settings.highContrast ? "url(#hatch)" : SOLVED_WASH;
    return fillFor(mode.distanceKm(id, answer), mode.maxKm, this.settings);
  }

  private lineOf(id: string): string {
    if (id === this.s.answer) return this.settings.highContrast ? INK : SOLVED_LINE;
    return lineFor(this.fillOf(id));
  }

  /** CSS background for a swatch (hatching can't come from an SVG pattern there). */
  private swatchOf(id: string): string {
    return id === this.s.answer && this.settings.highContrast ? HATCH_CSS : this.fillOf(id);
  }

  private wordOf(id: string): string {
    const { mode, answer } = this.s;
    return id === answer ? "pogodak" : heatBand(mode.distanceKm(id, answer), mode.maxKm);
  }

  private swatch(background: string): HTMLElement {
    return h("span", { class: "swatch", style: `--c:${background}`, "aria-hidden": "true" });
  }

  // ---------------------------------------------------------------- rendering

  private render(newest?: string): void {
    const { mode, practice, day, won } = this.s;
    this.renderTabs();
    $("#practice").hidden = !practice;
    $("#title").textContent = mode.prompt;
    $("#meta").innerHTML = practice ? "vježba, bez statistike" : `br. ${puzzleNumber(day)}<span class="gap"></span>${formatDayLong(day)}`;
    this.input.placeholder = mode.placeholder;
    $("#dock").hidden = won;

    this.renderFeedback(!!newest);
    this.renderClues();
    this.renderList(newest);
    this.renderResult(false);

    const marks: MapMark[] = this.s.guesses.map((id) => {
      const item = mode.items.find((i) => i.id === id)!;
      return {
        id,
        label: mode.key === "zupanija" ? item.aliases[0] : item.name,
        fill: this.fillOf(id),
        line: this.lineOf(id),
        answer: id === this.s.answer,
      };
    });
    this.map.paint(marks, newest);
  }

  private renderTabs(): void {
    const today = dayKey();
    for (const a of document.querySelectorAll<HTMLAnchorElement>(".modes a")) {
      const key = a.dataset.mode as ModeKey;
      if (key === this.s.mode.key) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
      a.querySelector<HTMLElement>(".done")!.hidden = !storage.loadGame(key, today).won;
    }
  }

  /** Distance as the guess list says it: "~120 km", "< 10 km", or "graniči" for neighbouring županije. */
  private kmText(km: number): string {
    return this.s.mode.key === "zupanija" && km === 0 ? "graniči" : formatKm(km);
  }

  /** Which of the eight compass points leads from a guess to the answer. */
  private pointOf(id: string): number {
    return compass8(this.s.mode.bearing(id, this.s.answer));
  }

  /** The last guess in words (place, heat, distance and direction), then the closest so far and the points. */
  private renderFeedback(changed = false): void {
    const { mode, answer, guesses, won } = this.s;
    const feedback = $("#feedback");
    const closest = $("#closest");
    const misses = guesses.filter((g) => g !== answer);
    const last = guesses.at(-1);
    if (won) {
      feedback.replaceChildren();
      closest.replaceChildren();
      return;
    }
    if (last) {
      const item = mode.items.find((i) => i.id === last)!;
      const km = mode.distanceKm(last, answer);
      const point = this.pointOf(last);
      const where = mode.key === "zupanija" && km === 0 ? `graniči s traženom, koja je ${TOWARD[point]}` : `${formatKm(km)} ${TOWARD[point]}`;
      feedback.replaceChildren(
        h("span", { class: "place" }, item.name),
        h("span", { class: "heat" }, this.swatch(this.swatchOf(last)), this.wordOf(last)),
        h("span", { class: "dir" }, node(needleHtml(point)), where),
      );
    } else feedback.replaceChildren();

    const pts = this.points();
    const parts: (Node | false)[] = [];
    if (misses.length) {
      const min = Math.min(...misses.map((g) => mode.distanceKm(g, answer)));
      const text = mode.key === "zupanija" && min === 0 ? "0 km, susjedna" : formatKm(min);
      parts.push(h("span", { class: "near" }, "Najbliže dosad ", h("b", {}, text)));
    }
    if (clueReady(guesses.length, this.s.clues.length, won)) {
      parts.push(
        h(
          "button",
          { type: "button", class: "text-btn clue-jump", onclick: () => $("#clues").scrollIntoView({ behavior: "smooth", block: "center" }) },
          "Trag",
        ),
      );
    }
    parts.push(
      h(
        "span",
        {
          class: `tally${changed && pts < START_POINTS ? " drop" : ""}`,
          title: `Promašaj −${MISS_COST}, trag od −${CLUE_COSTS[0]} do −${CLUE_COSTS[CLUE_COSTS.length - 1]}. Najmanje ${MIN_POINTS}.`,
        },
        h("b", {}, pts.toLocaleString("hr-HR")),
        " bodova",
      ),
    );
    closest.replaceChildren(...parts.filter((p): p is Node => !!p));
  }

  /** Tragovi: opened clues, then the next one with its price, or when the first one opens. */
  private renderClues(fresh = false): void {
    const box = $("#clues");
    const { mode, answer, guesses, clues, won } = this.s;
    box.hidden = won || guesses.length === 0;
    if (box.hidden) return box.replaceChildren();
    const all = cluesFor(mode.key, answer);
    const opened = all.slice(0, clues.length);
    const next = all[clues.length];
    const ready = clueReady(guesses.length, clues.length, won);
    const left = CLUE_AFTER - guesses.length;
    box.replaceChildren(
      h("header", {}, h("h2", { id: "clues-title" }, "Tragovi"), h("span", { class: "clues-count" }, `${clues.length} od ${all.length}`)),
      ...(opened.length
        ? [
            h(
              "dl",
              { class: "clue-list" },
              ...opened.map((c, i) =>
                h(
                  "div",
                  { class: `clue${c.kind === "outline" ? " shape" : ""}${fresh && i === opened.length - 1 ? " fresh" : ""}` },
                  h("dt", {}, c.label),
                  h("dd", {}, c.kind === "outline" ? node(outlineSvg(mode.key, answer)) : c.text),
                ),
              ),
            ),
          ]
        : []),
      next
        ? ready
          ? h(
              "button",
              { type: "button", class: "clue-next", onclick: () => this.openClue() },
              h("span", {}, "Otvori trag: ", h("b", {}, next.label)),
              h("span", { class: "cost" }, `−${next.cost}`),
            )
          : h("p", { class: "clue-wait" }, `Prvi trag možeš otvoriti ${left === 1 ? "nakon još jednog pokušaja" : `nakon još ${left} pokušaja`}. Svaki trag košta bodove.`)
        : h("p", { class: "clue-wait" }, "Svi tragovi su otvoreni."),
    );
  }

  private renderList(fresh?: string): void {
    const { mode, answer, guesses } = this.s;
    const rows = guesses.map((id, order) => ({
      id,
      order,
      item: mode.items.find((i) => i.id === id)!,
      km: id === answer ? -1 : mode.distanceKm(id, answer),
    }));
    if (this.sortByDistance) rows.sort((a, b) => a.km - b.km || a.order - b.order);

    $("#guess-list").replaceChildren(
      ...rows.map((r) => {
        const word = this.wordOf(r.id);
        const isAnswer = r.id === answer;
        const point = isAnswer ? 0 : this.pointOf(r.id);
        const said = isAnswer ? word : `${word}, ${this.kmText(r.km)}, ${TOWARD[point]}`;
        return h(
          "li",
          { class: `gaz-row${isAnswer ? " answer" : ""}${r.id === fresh ? " fresh" : ""}` },
          h(
            "button",
            { type: "button", "aria-label": `${r.item.name}, ${said}. Prikaži na karti.`, onclick: () => this.map.zoomTo(r.id) },
            this.swatch(this.swatchOf(r.id)),
            h("span", { class: "nm" }, r.item.name, h("small", {}, r.item.detail)),
            h("span", { class: "lead" }),
            isAnswer
              ? h("span", { class: "hw" }, word)
              : h("span", { class: "hw" }, h("span", { class: "km" }, this.kmText(r.km)), node(needleHtml(point)), h("span", { class: "word" }, word)),
          ),
        );
      }),
    );

    const sort = $("#btn-sort");
    sort.hidden = guesses.length < 2;
    sort.textContent = this.sortByDistance ? "po redu upisa" : "po udaljenosti";
    sort.setAttribute("aria-label", this.sortByDistance ? "Poredaj po redu upisa" : "Poredaj po udaljenosti");
    const empty = $("#empty-hint");
    empty.hidden = guesses.length > 0;
    empty.textContent = mode.emptyHint;
  }

  /** The win cartouche: answer, facts, a stamped seal, the logbook and what to do next. */
  private renderResult(fresh: boolean): void {
    const box = $("#result");
    window.clearInterval(this.countdownTimer);
    const { mode, practice, won, answer, guesses, day } = this.s;
    box.hidden = !won;
    if (!won) return box.replaceChildren();

    const item = mode.items.find((i) => i.id === answer)!;
    // The kicker already says "županija", so the county shows its short name.
    const title = mode.key === "zupanija" ? item.aliases[0] : item.name;
    const n = guesses.length;
    const pts = this.points();
    const kicker = practice ? `${mode.mysteryNom}, vježba` : `${mode.mysteryNom} br. ${puzzleNumber(day)}`;
    const facts = mode.facts(answer).split(" · ");
    const seal = node(sealSvg(pts, practice ? "VJEŽBA" : formatDayStamp(day), fresh));

    const parts: (Node | false)[] = [
      h("p", { class: "result-kicker" }, kicker),
      h("h2", { class: `result-name${title.length > 11 ? " long" : ""}` }, title),
      h("p", { class: "result-facts" }, ...facts.flatMap((f, i) => (i ? [h("br"), f] : [f]))),
      seal,
    ];

    if (practice) {
      parts.push(
        h("p", { class: "result-facts" }, n === 1 ? "Iz prve" : `Pogođeno iz ${n}. pokušaja`, `, ${bodova(pts)}.`),
        h(
          "div",
          { class: "actions" },
          h("button", { type: "button", class: "btn btn-ink", onclick: () => this.startPractice() }, "Nova vježba"),
          h("button", { type: "button", class: "btn btn-line", onclick: () => this.startDaily(mode.key) }, "Dnevna igra"),
        ),
      );
      return box.replaceChildren(...parts.filter((p): p is Node => !!p));
    }

    const stats = storage.loadStats(mode.key);
    const streak = liveStreak(stats, day);
    const other: ModeKey = mode.key === "grad" ? "zupanija" : "grad";
    const otherWon = storage.loadGame(other, day).won;
    const countdown = h("b", {}, clock(secondsUntilNextDay()));
    this.countdownTimer = window.setInterval(() => (countdown.textContent = clock(secondsUntilNextDay())), 1000);

    parts.push(
      h(
        "dl",
        { class: "logbook" },
        h("div", {}, h("dt", {}, "pokušaja"), h("dd", {}, n)),
        h("div", {}, h("dt", {}, "niz"), h("dd", {}, `${streak} ${daysWord(streak)}`)),
        h("div", {}, h("dt", {}, "najduži niz"), h("dd", {}, stats.maxStreak)),
        h("div", {}, h("dt", {}, "prosjek"), h("dd", { title: "Prosječni bodovi" }, averagePoints(stats) || "–")),
      ),
      this.dayStrip(mode.key, day),
      this.collectionNote(mode.key, answer, day),
      h(
        "div",
        { class: "actions" },
        h("button", { type: "button", class: "btn btn-ink", onclick: () => void this.share() }, "Podijeli rezultat"),
        otherWon
          ? h("button", { type: "button", class: "btn btn-line", onclick: () => this.openStats() }, "Statistika")
          : h("a", { class: "btn btn-line", href: `#/${other}` }, MODES[other].tab),
      ),
      h("p", { class: "next" }, `${mode.nextLabel} za `, countdown),
    );
    box.replaceChildren(...parts.filter((p): p is Node => !!p));
  }

  /** What this win added to the passport, with a way there. */
  private collectionNote(key: ModeKey, answer: string, day: string): HTMLElement | false {
    const mine = collected(this.history, key);
    const bits: string[] = [];
    if (mine.get(answer) === day) bits.push(key === "zupanija" ? "Novi pečat u putovnici." : `Novi grad u tvom atlasu, ${mine.size} od 128.`);
    for (const x of honours(this.history)) if (x.day === day) bits.push(`Novo odličje: ${x.name}.`);
    if (!bits.length) return false;
    return h("p", { class: "result-note" }, bits.join(" "), " ", h("a", { class: "text-btn", href: "#/putovnica" }, "Otvori putovnicu"));
  }

  private dayStrip(key: ModeKey, today: string, caption = "zadnjih 14 dana"): HTMLElement {
    const cells = recentDays(this.history, key, today).map(({ day, count }) =>
      h(
        "li",
        {
          class: count === null ? "" : day === today ? "won today" : "won",
          title: `${formatDayShort(day)}: ${count === null ? "nije riješeno" : `${count} ${count === 1 ? "pokušaj" : "pokušaja"}`}`,
        },
        count ?? "",
      ),
    );
    return h("div", { class: "days" }, h("p", {}, caption), h("ol", { "aria-label": `${caption}, broj pokušaja po danu` }, ...cells));
  }

  private say(text: string, kind: "info" | "error" = "info"): void {
    this.message.replaceChildren(text);
    this.message.dataset.kind = kind;
  }

  /** "Nema grada „Zagrebb”. Možda Zagreb?" with the suggestion as a button. */
  private notFound(text: string): void {
    const { mode } = this.s;
    const maybe = mode.matcher.didYouMean(text, new Set(this.s.guesses));
    this.message.dataset.kind = "error";
    if (!maybe) return this.message.replaceChildren(mode.notFound(text));
    this.message.replaceChildren(
      mode.notFound(text),
      " ",
      h(
          "button",
          {
            type: "button",
            class: "text-btn",
            onclick: () => {
              this.submit(maybe.name);
              this.input.focus();
            },
          },
          `Možda ${maybe.name}?`,
        ),
    );
  }

  private shake(): void {
    const form = $("#guess-form");
    form.classList.remove("shake");
    void form.offsetWidth;
    form.classList.add("shake");
  }

  // ---------------------------------------------------------------- autocomplete

  private updateSuggestions(): void {
    if (!this.settings.suggestions || this.s.won) return this.closeSuggestions();
    this.suggestionItems = this.s.mode.matcher.suggest(this.input.value, 6, new Set(this.s.guesses));
    this.suggestIndex = -1;
    if (!this.suggestionItems.length) return this.closeSuggestions();
    this.suggestions.replaceChildren(
      ...this.suggestionItems.map((item, i) =>
        h(
          "li",
          {
            role: "option",
            id: `sugg-${i}`,
            "aria-selected": "false",
            onpointerdown: (e: Event) => {
              e.preventDefault();
              this.submit(item.name);
            },
          },
          h("span", { class: "s-name" }, item.name),
          h("span", { class: "s-detail" }, item.detail),
        ),
      ),
    );
    this.suggestions.hidden = false;
    this.input.setAttribute("aria-expanded", "true");
  }

  private moveSuggestion(delta: number): void {
    const n = this.suggestionItems.length;
    if (!n || this.suggestions.hidden) return;
    // Cycle through -1 (typed text) and 0..n-1 (suggestions).
    let i = this.suggestIndex + delta;
    if (i < -1) i = n - 1;
    if (i >= n) i = -1;
    this.suggestIndex = i;
    [...this.suggestions.children].forEach((li, j) => li.setAttribute("aria-selected", String(j === i)));
    if (i >= 0) this.input.setAttribute("aria-activedescendant", `sugg-${i}`);
    else this.input.removeAttribute("aria-activedescendant");
  }

  private closeSuggestions(): void {
    this.suggestions.hidden = true;
    this.suggestions.replaceChildren();
    this.suggestionItems = [];
    this.suggestIndex = -1;
    this.input.setAttribute("aria-expanded", "false");
    this.input.removeAttribute("aria-activedescendant");
  }

  // ---------------------------------------------------------------- events

  private bind(): void {
    $("#guess-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const picked = this.suggestIndex >= 0 ? this.suggestionItems[this.suggestIndex] : undefined;
      this.submit(picked ? picked.name : this.input.value);
    });
    this.input.addEventListener("input", () => this.updateSuggestions());
    this.input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        this.moveSuggestion(1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        this.moveSuggestion(-1);
      } else if (e.key === "Escape") {
        this.closeSuggestions();
      }
    });
    this.input.addEventListener("blur", () => window.setTimeout(() => this.closeSuggestions(), 100));

    window.addEventListener("hashchange", () => this.route(true));
    $("#btn-sort").addEventListener("click", () => {
      this.sortByDistance = !this.sortByDistance;
      this.renderList();
    });

    // Header: plain text links on desktop, a small menu on phones.
    const menu = $("#head-links");
    const menuBtn = $("#btn-menu");
    const setMenu = (open: boolean) => {
      menu.classList.toggle("open", open);
      menuBtn.setAttribute("aria-expanded", String(open));
    };
    menuBtn.addEventListener("click", () => setMenu(!menu.classList.contains("open")));
    document.addEventListener("click", (e) => {
      if (!(e.target as Element).closest(".running-head")) setMenu(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") setMenu(false);
    });
    const item = (id: string, fn: () => void) =>
      $(id).addEventListener("click", () => {
        setMenu(false);
        fn();
      });
    item("#btn-help", () => this.openHelp());
    item("#btn-stats", () => this.openStats());
    item("#btn-settings", () => this.openSettings());
    $("#lnk-passport").addEventListener("click", () => setMenu(false));

    $("#btn-info").addEventListener("click", () => this.openInfo());
    $("#btn-new-practice").addEventListener("click", () => this.startPractice());
    $("#btn-exit-practice").addEventListener("click", () => this.startDaily(this.s.mode.key));
    $("#zoom-in").addEventListener("click", () => this.map.zoomBy(1.8));
    $("#zoom-out").addEventListener("click", () => this.map.zoomBy(1 / 1.8));
    $("#zoom-reset").addEventListener("click", () => this.map.reset());
  }

  // ---------------------------------------------------------------- settings & theme

  private updateSettings(patch: Partial<Settings>): void {
    this.settings = { ...this.settings, ...patch };
    storage.saveSettings(this.settings);
    this.sound.enabled = this.settings.sound;
    // Turning sound on plays a sample, so the player knows what to expect and how loud.
    if (patch.sound) this.sound.play("toplo");
    this.applyTheme();
    if (this.s) this.render();
  }

  private applyTheme(): void {
    document.documentElement.dataset.contrast = this.settings.highContrast ? "high" : "normal";
    const solved = this.settings.highContrast ? HATCH_CSS : SOLVED_WASH;
    $("#legend-ramp").replaceChildren(
      ...BANDS.map((b) => h("i", { style: `--c:${bandFill(b, this.settings)}` })),
      h("i", { style: `--c:${solved}` }),
    );
  }

  // ---------------------------------------------------------------- share

  private async share(key: ModeKey = this.s.mode.key): Promise<void> {
    const mode = MODES[key];
    const day = dayKey();
    const game = storage.loadGame(mode.key, day);
    if (!game.won) return;
    const stats = storage.loadStats(mode.key);
    const cluesAt = game.clues ?? [];
    const text = shareText({
      mode,
      puzzle: puzzleNumber(day),
      dateLabel: formatDay(day),
      guesses: game.guesses,
      answer: this.dailyAnswerId(mode, day),
      streak: liveStreak(stats, day),
      points: points(game.guesses.length, true, cluesAt.length),
      cluesAt,
      url: location.href.split("#")[0],
    });
    const result = await shareOrCopy(text);
    if (result === "copied") toast("Rezultat je kopiran.");
    else if (result === "failed") toast("Kopiranje nije uspjelo.");
  }

  // ---------------------------------------------------------------- modals

  /** One guess as a static row: swatch, name, heat word (rules example, day records). */
  private heatRow(mode: ModeDef, id: string, answer: string): HTMLElement {
    const item = mode.items.find((i) => i.id === id)!;
    const isAnswer = id === answer;
    const km = mode.distanceKm(id, answer);
    const fill = isAnswer ? (this.settings.highContrast ? HATCH_CSS : SOLVED_WASH) : fillFor(km, mode.maxKm, this.settings);
    return h(
      "li",
      { class: isAnswer ? "answer" : "" },
      this.swatch(fill),
      h("span", { class: "nm" }, item.name),
      h("span", { class: "lead" }),
      isAnswer
        ? h("span", { class: "hw" }, "pogodak")
        : h(
            "span",
            { class: "hw" },
            h("span", { class: "km" }, mode.key === "zupanija" && km === 0 ? "graniči" : formatKm(km)),
            node(needleHtml(compass8(mode.bearing(id, answer)))),
            h("span", { class: "word" }, heatBand(km, mode.maxKm)),
          ),
    );
  }

  /** The record of one solved day: answers, attempts and the guesses in order. */
  private openDay(day: string): void {
    const sections = MODE_KEYS.flatMap((k) => {
      const rec = this.history[day]?.[k];
      const answer = answerOn(this.history, k, day);
      if (!rec || !answer) return [];
      const mode = MODES[k];
      const item = mode.items.find((i) => i.id === answer)!;
      return [
        h(
          "section",
          { class: "day-entry" },
          h("h3", {}, `${mode.tab} br. ${puzzleNumber(day)}`),
          h(
            "p",
            {},
            h("b", {}, item.name),
            rec.count === 1 ? ", iz prve" : `, pogođeno iz ${rec.count}. pokušaja`,
            rec.points === undefined ? "." : `, ${bodova(rec.points)}${rec.clues ? ` (${tragova(rec.clues)})` : ""}.`,
          ),
          rec.guesses
            ? h("ol", { class: "example" }, ...rec.guesses.map((id) => this.heatRow(mode, id, answer)))
            : h("p", { class: "muted" }, "Popis pokušaja za ovaj dan nije sačuvan."),
        ),
      ];
    });
    const earned = honours(this.history)
      .filter((x) => x.day === day)
      .map((x) => x.name);
    const title = formatDayLong(day);
    this.modal.open(
      title[0].toUpperCase() + title.slice(1),
      h(
        "div",
        {},
        ...sections,
        earned.length > 0 && h("p", { class: "muted" }, `${earned.length === 1 ? "Odličje" : "Odličja"} tog dana: ${earned.join(", ")}.`),
      ),
    );
  }

  private openHelp(): void {
    const grad = MODES.grad;
    const example = (id: string) => this.heatRow(grad, id, "pazin");
    this.modal.open(
      "Pravila",
      h(
        "div",
        { class: "prose" },
        h("p", {}, "Svaki dan te čekaju novi tajanstveni grad i nova tajanstvena županija. Pogodi ih sa što više bodova."),
        h(
          "ul",
          {},
          h("li", {}, "Upiši bilo koji od 128 gradova Hrvatske, odnosno bilo koju od 21 županije."),
          h("li", {}, "Svaki pokušaj se oboji na karti. Što je boja toplija, to si bliže."),
          h("li", {}, "Kazalo uz svaki pokušaj piše koliko je daleko traženo mjesto, a igla pokazuje smjer prema njemu."),
          h("li", {}, `Počinješ s ${START_POINTS} bodova. Svaki promašaj oduzima ${MISS_COST} bodova. Rezultat nikad ne pada ispod ${MIN_POINTS}.`),
          h(
            "li",
            {},
            `Nakon ${CLUE_AFTER}. pokušaja možeš otvarati tragove, jedan po jedan. Koštaju redom ${CLUE_COSTS.join(", ")} bodova.`,
          ),
          h("li", {}, "Grad dana: udaljenost i smjer mjere se od središta do središta grada."),
          h("li", {}, "Županija dana: udaljenost se mjeri od granice do granice, pa su susjedne županije 0 km daleko. Smjer se mjeri od sredine do sredine županije."),
          h("li", {}, "Nova zagonetka stiže u ponoć po hrvatskom vremenu."),
        ),
        h("h3", {}, "Primjer"),
        h("p", {}, "Tajanstveni grad je Pazin. Četiri promašaja i pogodak: 800 bodova."),
        h("ol", { class: "example" }, ...["osijek", "zadar", "senj", "rijeka", "pazin"].map(example)),
        h("p", { class: "muted" }, "Kartu povećavaš kotačićem miša, prstima ili gumbima + i −. Klik na mjesto u kazalu pokazuje ga na karti."),
      ),
    );
  }

  private openStats(): void {
    const today = dayKey();
    const cols = MODE_KEYS.map((k) => ({ k, stats: storage.loadStats(k) }));
    const row = (label: string, value: (c: (typeof cols)[number]) => string | number) =>
      h("tr", {}, h("th", { scope: "row" }, label), ...cols.map((c) => h("td", {}, value(c))));

    const reset = (k: ModeKey) => {
      if (!confirm(`Obrisati statistiku za „${MODES[k].tab}”? Ovo se ne može poništiti.`)) return;
      storage.saveStats(k, emptyStats());
      const history: History = {};
      for (const [day, rec] of Object.entries(this.history)) {
        const rest = { ...rec };
        delete rest[k];
        if (Object.keys(rest).length) history[day] = rest;
      }
      storage.saveHistory((this.history = history));
      if (this.s) this.render();
      if (!$("#passport").hidden) this.showPassport(false);
      this.openStats();
    };

    const countdown = h("b", {}, clock(secondsUntilNextDay()));
    const timer = window.setInterval(() => (countdown.textContent = clock(secondsUntilNextDay())), 1000);

    const table = h(
      "table",
      { class: "ledger" },
      h("thead", {}, h("tr", {}, h("td", {}), ...cols.map((c) => h("th", { scope: "col" }, MODES[c.k].tab)))),
      h(
        "tbody",
        {},
        row("Pobjede", (c) => c.stats.gamesWon),
        row("Trenutni niz", (c) => liveStreak(c.stats, today)),
        row("Najduži niz", (c) => c.stats.maxStreak),
        row("Prosjek bodova", (c) => ((c.stats.scores ?? []).length ? averagePoints(c.stats) : "–")),
        row("Prosjek pokušaja", (c) => (c.stats.usedGuesses.length ? fmtNum(averageGuesses(c.stats)) : "0")),
        row("Zadnja pobjeda", (c) =>
          !c.stats.gamesWon
            ? "još nema"
            : c.stats.lastWin === today
              ? "danas"
              : c.stats.lastWin === addDays(today, -1)
                ? "jučer"
                : formatDayShort(c.stats.lastWin),
        ),
      ),
      h(
        "tfoot",
        {},
        h(
          "tr",
          {},
          h("td", {}),
          ...cols.map((c) =>
            h("td", {}, h("button", { type: "button", class: "text-btn", onclick: () => reset(c.k), "aria-label": `Obriši statistiku: ${MODES[c.k].tab}` }, "obriši")),
          ),
        ),
      ),
    );

    // Dnevnik: the last solved days, one row each, every row opens that day's record.
    const solvedDays = Object.keys(this.history)
      .filter((d) => MODE_KEYS.some((k) => this.history[d][k]))
      .sort()
      .reverse()
      .slice(0, 10);
    const cell = (d: string, k: ModeKey) => {
      const rec = this.history[d][k];
      const answer = answerOn(this.history, k, d);
      if (!rec || !answer) return h("td", { class: "none" }, "nije riješeno");
      const item = MODES[k].items.find((i) => i.id === answer)!;
      return h("td", {}, k === "zupanija" ? item.aliases[0] : item.name, h("span", { class: "n" }, String(rec.count)));
    };
    const diary =
      solvedDays.length > 0 &&
      h(
        "table",
        { class: "diary" },
        h("caption", {}, "Dnevnik"),
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Dan"), ...MODE_KEYS.map((k) => h("th", { scope: "col" }, MODES[k].tab)))),
        h(
          "tbody",
          {},
          ...solvedDays.map((d) =>
            h(
              "tr",
              {},
              h(
                "th",
                { scope: "row" },
                h("button", { type: "button", class: "text-btn", onclick: () => this.openDay(d), "aria-label": `${formatDayLong(d)}: prikaži dan` }, formatDayShort(d)),
              ),
              ...MODE_KEYS.map((k) => cell(d, k)),
            ),
          ),
        ),
      );

    this.modal.open(
      "Statistika",
      h(
        "div",
        {},
        table,
        ...MODE_KEYS.map((k) => this.dayStrip(k, today, `${MODES[k].tab}, zadnjih 14 dana`)),
        diary,
        h("p", { class: "countdown" }, "Nova zagonetka za ", countdown),
      ),
      () => window.clearInterval(timer),
    );
  }

  private openSettings(): void {
    const toggle = (label: string, hint: string, key: "highContrast" | "suggestions" | "sound") =>
      h(
        "label",
        { class: "setting" },
        h("input", {
          type: "checkbox",
          checked: this.settings[key],
          onchange: (e: Event) => this.updateSettings({ [key]: (e.target as HTMLInputElement).checked }),
        }),
        h("span", { class: "setting-label" }, label),
        h("span", { class: "setting-hint" }, hint),
      );
    const mode = this.s?.mode ?? MODES.grad;
    this.modal.open(
      "Postavke",
      h(
        "div",
        {},
        toggle("Visoki kontrast", "Sive nijanse i šrafura umjesto boja, za lakše razlikovanje.", "highContrast"),
        toggle("Prijedlozi pri upisu", "Popis gradova ili županija dok tipkaš.", "suggestions"),
        toggle("Zvukovi", "Kratki zvukovi za pokušaje, pečat i odličja.", "sound"),
        h("h3", {}, "Vježba"),
        h("p", { class: "muted" }, "Nasumična zagonetka koja se ne broji u statistiku. Igraj koliko želiš."),
        h(
          "div",
          { class: "modal-actions" },
          h(
            "button",
            {
              type: "button",
              class: "btn btn-ink",
              onclick: () => {
                this.modal.close();
                if (!this.s || !$("#passport").hidden) {
                  // Leave the passport without a hashchange, so the practice game isn't replaced by the daily one.
                  history.pushState(null, "", `#/${mode.key}`);
                  this.route(true);
                }
                this.startPractice();
              },
            },
            `Vježbaj: ${mode.tab}`,
          ),
        ),
      ),
    );
  }

  private openInfo(): void {
    this.modal.open(
      "O igri",
      h(
        "div",
        { class: "prose" },
        h("p", {}, "Toplo-Hladno je dnevna geografska igra o Hrvatskoj. Inspirirana je igrom Globle (globle-game.com), u kojoj se pogađaju države svijeta."),
        h("h3", {}, "Izvori podataka"),
        h(
          "ul",
          {},
          h("li", {}, "Granice gradova i općina: Eurostat GISCO, LAU 2021, © EuroGeographics za administrativne granice."),
          h("li", {}, "Granice susjednih država: Eurostat GISCO, © EuroGeographics."),
          h("li", {}, "Pripadnost županijama: geoBoundaries, © OpenStreetMap suradnici (ODbL)."),
          h("li", {}, "Središta gradova i broj stanovnika (popis 2021.): Wikidata (CC0)."),
          h("li", {}, "Slova: Alegreya i Alegreya Sans, Juan Pablo del Peral (SIL Open Font License)."),
        ),
        h("p", { class: "muted" }, "Udaljenosti su zaokružene. Granice su pojednostavljene za prikaz na karti."),
      ),
    );
  }
}

/** A round rubber seal: POGOĐENO on top, the date below, the points in the middle. */
function sealSvg(pts: number, date: string, fresh: boolean): string {
  return `<svg class="seal${fresh ? " fresh" : ""}" viewBox="0 0 132 132" role="img" aria-label="Pečat: pogođeno, ${pts} bodova">
    <defs>
      <path id="seal-top" d="M 20 66 A 46 46 0 0 1 112 66" />
      <path id="seal-bot" d="M 12 66 A 54 54 0 0 0 120 66" />
    </defs>
    <g filter="url(#ink)">
      <circle cx="66" cy="66" r="62" fill="none" stroke="currentColor" stroke-width="3.2" />
      <circle cx="66" cy="66" r="57" fill="none" stroke="currentColor" stroke-width="1.1" />
      <circle cx="66" cy="66" r="35" fill="none" stroke="currentColor" stroke-width="1.1" />
      <text font-family="Alegreya Sans SC" font-weight="700" font-size="12.5" letter-spacing="2.6"><textPath href="#seal-top" startOffset="50%" text-anchor="middle">POGOĐENO</textPath></text>
      <text font-family="Alegreya Sans SC" font-weight="700" font-size="10.5" letter-spacing="1.6"><textPath href="#seal-bot" startOffset="50%" text-anchor="middle">${date}</textPath></text>
      <text x="66" y="73" text-anchor="middle" font-family="Alegreya" font-weight="800" font-size="${pts >= 1000 ? 24 : 30}">${pts}</text>
      <text x="66" y="88" text-anchor="middle" font-family="Alegreya Sans SC" font-weight="700" font-size="9.5" letter-spacing="1">BODOVA</text>
    </g>
  </svg>`;
}
