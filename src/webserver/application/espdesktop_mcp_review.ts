import type { NativePanelConfigController } from "../controllers/native_panel_config_controller";
import { PageTransferConflict } from "../model/page_card_transfer";
import { aiLayoutAccessEnabled } from "../model/ai_layout_access";
import { cardSizeDefinition } from "../model/grid";
import { planLayoutForGrid, type LayoutChange, type VisibleLayout } from "../features/ai_layout_plan";
import type { ApplicationContext } from "./application_context";

export async function reviewEspDesktopDraft(context: ApplicationContext, id: string): Promise<void> {
  const { document, window, fetch } = context.dom;
  const native: NativePanelConfigController = context.configuration.native;
  document.querySelector<HTMLDialogElement>(".sp-mcp-review[open]")?.close();
  const dialog = document.createElement("dialog");
  dialog.className = "sp-mcp-review";
  dialog.setAttribute("aria-labelledby", "sp-mcp-review-title");
  const title = document.createElement("h2");
  title.id = "sp-mcp-review-title";
  title.textContent = "Review AI layout";
  const details = document.createElement("div");
  details.setAttribute("role", "status");
  details.textContent = "Loading the draft…";
  const apply = document.createElement("button");
  apply.textContent = "Apply layout";
  apply.disabled = true;
  const close = document.createElement("button");
  close.textContent = "Close";
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => dialog.remove());
  dialog.append(title, details, apply, close);
  document.body.append(dialog);
  dialog.showModal();
  const url = new URL(window.location.href);
  url.hash = "";
  window.history.replaceState(null, "", url);

  try {
    const fetchDraft = () => fetch("/api/v1/espdesktop/draft", {
      headers: { "X-EspDesktop-Draft": id }, cache: "no-store", credentials: "include",
    });
    const response = await fetchDraft();
    if (!response.ok) throw new Error("This draft is no longer valid. Ask for a new draft.");
    const draft = await response.json() as VisibleLayout & { generation: number; changes: LayoutChange[] };
    const snapshot = await native.readSnapshot();
    if (!snapshot || !aiLayoutAccessEnabled(snapshot.document) ||
        !/^"(?:v2-)?\d+"$/.test(snapshot.etag) ||
        Number(snapshot.etag.replace(/^"(?:v2-)?|"$/g, "")) !== draft.generation) {
      throw new Error("The saved layout changed. Ask for a new draft.");
    }
    const { totalSlots } = context.layout;
    if (draft.configuredSlots !== totalSlots || !Number.isInteger(draft.cells) ||
        !Number.isInteger(draft.columns) || draft.columns < 1 ||
        draft.cells < draft.columns || draft.cells > draft.configuredSlots || typeof draft.order !== "string") {
      throw new Error("This draft uses an unsupported display layout.");
    }
    const { document: proposed, compactedPortrait, before: current, after: changed } = planLayoutForGrid(snapshot.document, draft.changes, draft);
    const list = document.createElement("ul");
    for (const after of changed) {
      const before = current.find(card => card.slot === after.slot)!;
      if (before.position === after.position && before.size === after.size) continue;
      const item = document.createElement("li");
      const size = cardSizeDefinition(after.size);
      item.textContent = `${after.label}: cell ${before.position} → ${after.position}, ${size.colSpan} × ${size.rowSpan}`;
      list.append(item);
    }
    if (!list.childElementCount) throw new Error("The draft has no changes.");
    details.replaceChildren(list);
    if (compactedPortrait) {
      const note = document.createElement("p");
      note.textContent = "Applying this portrait layout can also move cards in landscape. Hidden cards are kept.";
      details.append(note);
    }
    apply.disabled = false;
    apply.addEventListener("click", async () => {
      apply.disabled = true;
      try {
        if ((await native.readSnapshot())?.etag !== snapshot.etag || !(await fetchDraft()).ok)
          throw new PageTransferConflict("The draft expired or the layout or rotation changed after review.");
        const result = await native.schedule(current => {
          if (!aiLayoutAccessEnabled(current) || JSON.stringify(current) !== JSON.stringify(snapshot.document))
            throw new PageTransferConflict("The layout changed after review.");
          return proposed;
        });
        if (result === "saved" || result === "mirror-failed") {
          details.textContent = "Layout saved. Reloading the editor…";
          window.location.reload();
        } else {
          details.textContent = "The layout could not be saved. Make sure AI layout access is enabled and request a new draft.";
        }
      } catch {
        details.textContent = "The layout could not be saved. Ask for a new draft.";
      }
    }, { once: true });
  } catch (error) {
    details.textContent = error instanceof Error ? error.message : "Could not review this draft.";
  }
}
