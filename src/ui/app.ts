import { interpolateBuPu, interpolateGreys, interpolateOrRd } from "d3-scale-chromatic";
import { dailyAnswer, randomAnswer } from "../game/answer";
import { CORRECT_COLOUR, emojiFor, fillFor } from "../game/colour";
import { dayKey, formatDay, formatDayShort, puzzleNumber, secondsUntilNextDay } from "../game/dates";
import { formatKm } from "../game/distance";
import { MODES, type ModeDef, type ModeItem, type ModeKey } from "../game/modes";
import { shareOrCopy, shareText } from "../game/share";
import { averageGuesses, liveStreak, recordWin } from "../game/stats";
import { emptyStats, storage, type Settings } from "../game/storage";
import { $, h, toast } from "./dom";
import { GameMap, type MapLabel } from "./map";
import { Modal } from "./modal";

interface Session {
  mode: ModeDef;
  practice: boolean;
  day: string;
  answer: string;
  guesses: string[];
  won: boolean;
}

const HEAT_WORDS: Record<string, string> = {
  "⬜": "🥶 Hladno.",
  "🟨": "😐 Mlako.",
  "🟧": "🙂 Toplo!",
  "🟥": "🔥 Vruće!",
};

export class App {
  private settings: Settings = storage.loadSettings();
  private s!: Session;
  private map: GameMap;
  private modal = new Modal();
  private sortByDistance = true;
  private suggestIndex = -1;
  private suggestionItems: ModeItem[] = [];
  private winTimer?: number;

  private input = $<HTMLInputElement>("#guess-input");
  private suggestions = $<HTMLUListElement>("#suggestions");
  private message = $("#message");

  constructor() {
    this.map = new GameMap($("#map"), $("#tooltip"));
    this.applyTheme();
    this.bind();
    this.route();
    if (!this.settings.seenHelp) {
      this.openHelp();
      this.updateSettings({ seenHelp: true });
    }
    window.setInterval(() => this.checkNewDay(), 30_000);
    document.addEventListener("visibilitychange", () => this.checkNewDay());
  }

  // ---------------------------------------------------------------- game flow

  private route(): void {
    const key: ModeKey = location.hash.includes("zupanija") ? "zupanija" : "grad";
    if (this.s && this.s.mode.key === key && !this.s.practice) return;
    this.startDaily(key);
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
    };
    this.enterGame();
  }

  private startPractice(): void {
    const mode = this.s.mode;
    const day = dayKey();
    const daily = mode.items.find((i) => i.id === this.dailyAnswerId(mode, day));
    const answer = randomAnswer(mode.items, daily).id;
    this.s = { mode, practice: true, day, answer, guesses: [], won: false };
    this.enterGame();
    this.input.focus();
  }

  private enterGame(): void {
    window.clearTimeout(this.winTimer);
    this.map.setMode(this.s.mode.key);
    this.map.reset(false);
    this.say("");
    this.closeSuggestions();
    this.input.value = "";
    this.render();
    if (this.s.won) this.map.zoomTo(this.s.answer, 4);
  }

  private checkNewDay(): void {
    if (document.visibilityState === "hidden" || !this.s || this.s.practice) return;
    if (dayKey() !== this.s.day) {
      this.startDaily(this.s.mode.key);
      toast("Stigla je nova zagonetka!");
    }
  }

  private submit(raw: string): void {
    const text = raw.trim();
    if (!text || this.s.won) return;
    const { mode } = this.s;
    const item = mode.matcher.find(text);
    if (!item) {
      this.say(mode.notFound(text), "error");
      this.shake();
      return;
    }
    if (this.s.guesses.includes(item.id)) {
      this.say(`${item.name} je već na popisu.`, "warn");
      this.shake();
      return;
    }

    this.s.guesses.push(item.id);
    this.input.value = "";
    this.closeSuggestions();

    if (item.id === this.s.answer) {
      this.s.won = true;
      this.say("");
    } else {
      const km = mode.distanceKm(item.id, this.s.answer);
      const word = mode.key === "zupanija" && km === 0 ? "🔥 Vruće! Graniči s traženom." : HEAT_WORDS[emojiFor(km, mode.maxKm)];
      this.say(`${item.name}: ${word}`);
    }

    this.persist();
    this.render(item.id);
    this.map.flash(item.id);
    if (this.s.won) this.onWin();
  }

  private onWin(): void {
    const { mode, practice, day, guesses } = this.s;
    if (!practice) {
      const stats = recordWin(storage.loadStats(mode.key), day, guesses.length);
      storage.saveStats(mode.key, stats);
    }
    this.map.zoomTo(this.s.answer, 4);
    if (!practice) this.winTimer = window.setTimeout(() => this.openStats(), 3000);
  }

  private persist(): void {
    if (this.s.practice) return;
    storage.saveGame(this.s.mode.key, { day: this.s.day, guesses: this.s.guesses, won: this.s.won });
  }

  // ---------------------------------------------------------------- rendering

  private colourFor(id: string): string {
    const { mode, answer } = this.s;
    if (id === answer) return CORRECT_COLOUR;
    return fillFor(mode.distanceKm(id, answer), mode.maxKm, this.settings);
  }

  private render(newest?: string): void {
    const { mode, practice, day, won } = this.s;

    for (const tab of document.querySelectorAll<HTMLAnchorElement>(".tab")) {
      const active = tab.dataset.mode === mode.key;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
    }
    $("#practice-banner").hidden = !practice;
    $("#prompt").innerHTML = practice
      ? `<strong>${mode.prompt}</strong> <span class="muted">· vježba</span>`
      : `<strong>${mode.prompt}</strong> <span class="muted">#${puzzleNumber(day)} · ${formatDay(day)}</span>`;

    this.input.placeholder = won ? "Pogođeno! 🎉" : mode.placeholder;
    this.input.disabled = won;
    $<HTMLButtonElement>("#btn-guess").disabled = won;

    this.renderList(newest);
    this.renderWin();

    const fills = new Map(this.s.guesses.map((id) => [id, this.colourFor(id)]));
    const labels: MapLabel[] = this.s.guesses.map((id) => {
      const item = mode.items.find((i) => i.id === id)!;
      return {
        id,
        text: mode.key === "zupanija" ? item.aliases[0] : item.name,
        colour: fills.get(id)!,
        answer: id === this.s.answer,
      };
    });
    this.map.paint(fills, labels);
  }

  private renderList(newest?: string): void {
    const { mode, answer, guesses, won } = this.s;
    const rows = guesses.map((id, order) => ({
      id,
      order,
      item: mode.items.find((i) => i.id === id)!,
      km: id === answer ? -1 : mode.distanceKm(id, answer),
    }));
    if (this.sortByDistance) rows.sort((a, b) => a.km - b.km || a.order - b.order);

    const list = $("#guess-list");
    list.replaceChildren(
      ...rows.map((r) =>
        h(
          "li",
          { class: `guess${r.id === newest ? " new" : ""}${r.id === answer ? " correct" : ""}` },
          h(
            "button",
            { type: "button", title: "Prikaži na karti", onclick: () => this.map.zoomTo(r.id) },
            h("span", { class: "swatch", style: `background:${this.colourFor(r.id)}` }),
            h("span", { class: "guess-name" }, r.item.name),
            h("span", { class: "guess-detail" }, r.item.detail),
          ),
        ),
      ),
    );

    const misses = rows.filter((r) => r.id !== answer);
    const closest = misses.reduce((m, r) => Math.min(m, r.km), Infinity);
    const closestEl = $("#closest");
    if (won) {
      closestEl.innerHTML = `Odgovor: <strong>${mode.items.find((i) => i.id === answer)!.name}</strong>`;
    } else if (misses.length) {
      const text = mode.key === "zupanija" && closest === 0 ? "graniči (0 km)" : formatKm(closest);
      closestEl.innerHTML = `Najbliže: <strong>${text}</strong>`;
    } else {
      closestEl.textContent = "";
    }

    const sortBtn = $("#btn-sort");
    sortBtn.hidden = guesses.length < 2;
    sortBtn.textContent = this.sortByDistance ? "Poredaj po redoslijedu" : "Poredaj po udaljenosti";
    document.querySelector<HTMLElement>(".guesses-head")!.hidden = guesses.length === 0;
    const empty = $("#empty-hint");
    empty.hidden = guesses.length > 0;
    empty.textContent = mode.emptyHint;
  }

  private renderWin(): void {
    const box = $("#win");
    const { mode, practice, won, answer, guesses } = this.s;
    box.hidden = !won;
    if (!won) return;
    const item = mode.items.find((i) => i.id === answer)!;
    const other: ModeKey = mode.key === "grad" ? "zupanija" : "grad";
    const otherWon = storage.loadGame(other, dayKey()).won;

    const actions = practice
      ? [
          h("button", { type: "button", class: "btn btn-primary", onclick: () => this.startPractice() }, "Nova vježba"),
          h("button", { type: "button", class: "btn", onclick: () => this.startDaily(mode.key) }, "Dnevna igra"),
        ]
      : [
          h("button", { type: "button", class: "btn btn-primary", onclick: () => void this.share() }, "Podijeli"),
          h("button", { type: "button", class: "btn", onclick: () => this.openStats() }, "Statistika"),
          !otherWon && h("a", { class: "btn", href: `#/${other}` }, `${MODES[other].tab} →`),
        ];

    box.replaceChildren(
      h("p", { class: "win-title" }, "🎉 Bravo!"),
      h("p", {}, `${mode.mysteryNom} je `, h("strong", {}, item.name), "."),
      h("p", { class: "muted" }, mode.facts(answer)),
      h("p", {}, guesses.length === 1 ? "Pogođeno iz prve! Nevjerojatno." : `Pogođeno iz ${guesses.length}. pokušaja.`),
      h("div", { class: "win-actions" }, ...actions),
    );
  }

  private say(text: string, kind: "info" | "error" | "warn" = "info"): void {
    this.message.textContent = text;
    this.message.dataset.kind = kind;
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
            onpointerdown: (e: Event) => {
              e.preventDefault();
              this.submit(item.name);
            },
          },
          h("span", {}, item.name),
          h("span", { class: "muted" }, item.detail),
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
    [...this.suggestions.children].forEach((li, i) => li.setAttribute("aria-selected", String(i === this.suggestIndex)));
    if (this.suggestIndex >= 0) this.input.setAttribute("aria-activedescendant", `sugg-${this.suggestIndex}`);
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

    window.addEventListener("hashchange", () => this.route());
    $("#btn-sort").addEventListener("click", () => {
      this.sortByDistance = !this.sortByDistance;
      this.renderList();
    });
    $("#btn-help").addEventListener("click", () => this.openHelp());
    $("#btn-stats").addEventListener("click", () => this.openStats());
    $("#btn-settings").addEventListener("click", () => this.openSettings());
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
    this.applyTheme();
    if (this.s) this.render();
  }

  private applyTheme(): void {
    const root = document.documentElement;
    root.dataset.theme = this.settings.night ? "night" : "day";
    root.dataset.contrast = this.settings.highContrast ? "high" : "normal";
    const interp = this.settings.highContrast ? interpolateGreys : this.settings.night ? interpolateBuPu : interpolateOrRd;
    const stops = [0, 0.25, 0.5, 0.75, 1].map((t) => interp(0.18 + 0.82 * t));
    $("#legend-bar").style.background = `linear-gradient(90deg, ${stops.join(",")})`;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", this.settings.night ? "#12161d" : "#f5f1e8");
  }

  // ---------------------------------------------------------------- share

  private async share(key: ModeKey = this.s.mode.key): Promise<void> {
    const mode = MODES[key];
    const day = dayKey();
    const game = storage.loadGame(mode.key, day);
    if (!game.won) return;
    const stats = storage.loadStats(mode.key);
    const text = shareText({
      mode,
      puzzle: puzzleNumber(day),
      dateLabel: formatDay(day),
      guesses: game.guesses,
      answer: this.dailyAnswerId(mode, day),
      streak: liveStreak(stats, day),
      average: averageGuesses(stats),
      url: location.href.split("#")[0],
    });
    const result = await shareOrCopy(text);
    if (result === "copied") toast("Rezultat je kopiran. Zalijepi ga prijateljima!");
    else if (result === "failed") toast("Kopiranje nije uspjelo.");
  }

  // ---------------------------------------------------------------- modals

  private openHelp(): void {
    const swatch = (km: number, max: number) =>
      h("span", { class: "swatch", style: `background:${fillFor(km, max, this.settings)}` });
    const max = MODES.grad.maxKm;
    this.modal.open(
      "Kako se igra",
      h(
        "div",
        { class: "prose" },
        h("p", {}, "Svaki dan te čekaju ", h("strong", {}, "novi tajanstveni grad"), " i ", h("strong", {}, "nova tajanstvena županija"), ". Pogodi ih u što manje pokušaja!"),
        h(
          "ul",
          {},
          h("li", {}, "Upiši bilo koji od 128 gradova Hrvatske, odnosno bilo koju od 21 županije."),
          h("li", {}, "Nakon svakog pokušaja to se područje oboji na karti. ", h("strong", {}, "Što je boja toplija, to si bliže"), "."),
          h("li", {}, "Broj pokušaja nije ograničen."),
          h("li", {}, h("strong", {}, "Grad dana:"), " udaljenost se mjeri od središta do središta grada."),
          h("li", {}, h("strong", {}, "Županija dana:"), " udaljenost se mjeri od granice do granice, pa susjedne županije imaju 0 km."),
          h("li", {}, "Nova zagonetka stiže svaki dan u ponoć po hrvatskom vremenu."),
        ),
        h("h3", {}, "Primjer"),
        h("p", {}, "Tajanstveni grad je ", h("strong", {}, "Pazin"), "."),
        h(
          "ul",
          { class: "example" },
          h("li", {}, swatch(380, max), h("span", {}, "Osijek: jako daleko, blijeda boja")),
          h("li", {}, swatch(120, max), h("span", {}, "Zadar: toplije")),
          h("li", {}, swatch(45, max), h("span", {}, "Rijeka: toplo")),
          h("li", {}, swatch(5, max), h("span", {}, "Pula: vruće, skoro si tamo!")),
          h("li", {}, h("span", { class: "swatch", style: `background:${CORRECT_COLOUR}` }), h("span", {}, "Pazin: pogodak!")),
        ),
        h("p", { class: "muted" }, "Kartu možeš povećavati kotačićem miša, prstima ili gumbima +/−. Klik na pokušaj na popisu pokazuje ga na karti."),
        h("div", { class: "modal-actions" }, h("button", { type: "button", class: "btn btn-primary", onclick: () => this.modal.close() }, "Igraj!")),
      ),
    );
  }

  private openStats(viewMode?: ModeKey): void {
    window.clearTimeout(this.winTimer);
    const key = viewMode ?? this.s.mode.key;
    const mode = MODES[key];
    const today = dayKey();
    const stats = storage.loadStats(key);
    const game = storage.loadGame(key, today);
    const fmtNum = (n: number) => n.toLocaleString("hr-HR", { maximumFractionDigits: 2 });

    const cell = (label: string, value: string | number) =>
      h("div", { class: "stat" }, h("div", { class: "stat-value" }, String(value)), h("div", { class: "stat-label" }, label));

    const countdown = h("strong", {}, "");
    const tick = () => {
      const s = secondsUntilNextDay();
      const pad = (n: number) => String(n).padStart(2, "0");
      countdown.textContent = `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
    };
    tick();
    const timer = window.setInterval(tick, 1000);

    const switcher = h(
      "div",
      { class: "segmented", role: "tablist" },
      ...(Object.keys(MODES) as ModeKey[]).map((k) =>
        h(
          "button",
          {
            type: "button",
            role: "tab",
            class: k === key ? "active" : "",
            "aria-selected": String(k === key),
            onclick: () => this.openStats(k),
          },
          MODES[k].tab,
        ),
      ),
    );

    const body = h(
      "div",
      {},
      switcher,
      h(
        "div",
        { class: "stats-grid" },
        cell("Zadnja pobjeda", stats.lastWin > "2000" ? formatDayShort(stats.lastWin) : "–"),
        cell("Današnji pokušaji", game.won ? game.guesses.length : "–"),
        cell("Pobjede", stats.gamesWon),
        cell("Trenutni niz", liveStreak(stats, today)),
        cell("Najduži niz", stats.maxStreak),
        cell("Prosjek pokušaja", stats.usedGuesses.length ? fmtNum(averageGuesses(stats)) : "–"),
      ),
      h("p", { class: "countdown" }, `${mode.nextLabel} za `, countdown),
      h(
        "div",
        { class: "modal-actions" },
        h(
          "button",
          {
            type: "button",
            class: "btn btn-primary",
            disabled: !game.won,
            title: game.won ? "" : "Prvo riješi današnju zagonetku",
            onclick: () => void this.share(key),
          },
          "Podijeli rezultat",
        ),
        h(
          "button",
          {
            type: "button",
            class: "btn btn-danger-ghost",
            onclick: () => {
              if (confirm(`Obrisati statistiku za „${mode.tab}”? Ovo se ne može poništiti.`)) {
                storage.saveStats(key, emptyStats());
                this.openStats(key);
              }
            },
          },
          "Resetiraj",
        ),
      ),
    );
    this.modal.open(`Statistika`, body, () => window.clearInterval(timer));
  }

  private openSettings(): void {
    const toggle = (label: string, hint: string, key: "night" | "highContrast" | "suggestions") =>
      h(
        "label",
        { class: "setting" },
        h("span", {}, h("span", { class: "setting-label" }, label), h("span", { class: "setting-hint" }, hint)),
        h("input", {
          type: "checkbox",
          role: "switch",
          checked: this.settings[key],
          onchange: (e: Event) => this.updateSettings({ [key]: (e.target as HTMLInputElement).checked }),
        }),
      );
    const mode = this.s.mode;
    this.modal.open(
      "Postavke",
      h(
        "div",
        {},
        toggle("Noćni način", "Tamna pozadina i ljubičasta skala boja.", "night"),
        toggle("Visoki kontrast", "Sive nijanse umjesto crvenih, za lakše razlikovanje.", "highContrast"),
        toggle("Prijedlozi pri upisu", "Popis gradova/županija dok tipkaš.", "suggestions"),
        h("h3", {}, "Vježba"),
        h("p", { class: "muted" }, "Nasumična zagonetka koja se ne broji u statistiku. Igraj koliko želiš."),
        h(
          "div",
          { class: "modal-actions" },
          h(
            "button",
            {
              type: "button",
              class: "btn btn-primary",
              onclick: () => {
                this.modal.close();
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
        h("p", {}, h("strong", {}, "Toplo-Hladno"), " je dnevna geografska igra o Hrvatskoj. Inspirirana je igrom Globle (globle-game.com), u kojoj se pogađaju države svijeta."),
        h("h3", {}, "Izvori podataka"),
        h(
          "ul",
          {},
          h("li", {}, "Granice gradova i općina: Eurostat GISCO, LAU 2021, © EuroGeographics za administrativne granice."),
          h("li", {}, "Granice susjednih država: Eurostat GISCO, © EuroGeographics."),
          h("li", {}, "Pripadnost županijama: geoBoundaries, © OpenStreetMap suradnici (ODbL)."),
          h("li", {}, "Središta gradova i broj stanovnika (popis 2021.): Wikidata (CC0)."),
        ),
        h("p", { class: "muted" }, "Udaljenosti su zaokružene. Granice su pojednostavljene za prikaz na karti."),
      ),
    );
  }
}
