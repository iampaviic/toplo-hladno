import { $ } from "./dom";

/** One shared <dialog>; content is swapped per use. Esc and backdrop click close it. */
export class Modal {
  private dialog = $<HTMLDialogElement>("#modal");
  private title = $("#modal-title");
  private body = $("#modal-body");
  private onClose?: () => void;

  constructor() {
    $("#modal-close").addEventListener("click", () => this.close());
    this.dialog.addEventListener("click", (e) => {
      if (e.target === this.dialog) this.close();
    });
    this.dialog.addEventListener("close", () => {
      this.onClose?.();
      this.onClose = undefined;
    });
  }

  open(title: string, content: Node, onClose?: () => void): void {
    this.onClose?.();
    this.onClose = onClose;
    this.title.textContent = title;
    this.body.replaceChildren(content);
    if (!this.dialog.open) this.dialog.showModal();
    this.body.scrollTop = 0;
  }

  close(): void {
    if (this.dialog.open) this.dialog.close();
  }
}
