export function $<T extends HTMLElement = HTMLElement>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Missing element ${selector}`);
  return el;
}

type Child = Node | string | number | false | null | undefined;
type Attrs = Record<string, string | number | boolean | EventListener | undefined>;

/** Tiny hyperscript: h("p", { class: "x", onclick: fn }, "text", child). */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = String(v);
    else if (k === "html") el.innerHTML = String(v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children) if (c !== false && c !== null && c !== undefined) el.append(c instanceof Node ? c : String(c));
  return el;
}

let toastTimer: number | undefined;

export function toast(text: string): void {
  const el = $("#toast");
  el.textContent = text;
  // A popover sits in the top layer, so it also shows above an open <dialog>.
  const popover = typeof el.showPopover === "function";
  if (popover) {
    if (el.matches(":popover-open")) el.hidePopover();
    el.showPopover();
  } else {
    el.style.display = "block";
  }
  el.classList.remove("show");
  void el.offsetWidth;
  el.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (popover ? el.hidePopover() : (el.style.display = "none")), 2400);
}

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
