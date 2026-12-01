import type { CardConfig } from "../contracts/types";
import { cloneCardConfig } from "../model/card";
import { pageDepth } from "../model/page_keys";
import type { ConfigCodecFeature } from "./config_codec";
import { state } from "../state/app_instance";
import type { SettingsDraft } from "../state/types";
import { createClipboardEntry } from "../features/clipboard";
import { captureNativePageCards, deleteNativePageCards, pasteNativePageCards, PageTransferConflict,
  type PageCardClipboard, type PageTransferCard, type PageTransferOrigin } from "../model/page_card_transfer";
import type { NativeLayoutDraft } from "../model/native_layout_draft";
import type { NativePanelConfigController } from "../controllers/native_panel_config_controller";
import type { NativePageEditorLoader } from "../features/page_editor";
import type { ApplicationLayoutState } from "./application_context";
import type { ApplicationApiFeature } from "./api";
import type { GridFeature } from "./grid";
import type { ControlsShellFeature } from "./controls_shell";

class UnconfirmedTransferError extends Error {}

export interface NativePageTransfersFeature {
  available(): boolean;
  capture(slots: readonly number[]): Promise<PageCardClipboard | null>;
  copy(slots: readonly number[], cut?: boolean): Promise<boolean>;
  paste(position: number, page?: number, entries?: readonly PageTransferCard[]): Promise<{ ok: boolean; resized: number }>;
  duplicate(selection: number | readonly number[]): Promise<boolean>;
  delete(slots: readonly number[]): Promise<boolean>;
  rename(slot: number, label: string): Promise<boolean>;
  place(order: string): Promise<boolean>;
  saveGenerated(edits: ReadonlyMap<number, CardConfig>, order: string): Promise<boolean>;
  saveGeneratedDraft(edit: SettingsDraft, order: string): Promise<boolean>;
  hideGenerated(id: string): Promise<boolean>;
}
/** Validate normalized temporary views, preserving the raw transfer payload. */
export function validatePageTransferCards(
  entries: readonly PageTransferCard[], target: number,
  codec: Pick<ConfigCodecFeature, "normalizeButtonConfig" | "parseSubpageConfig">,
  validate: (button: CardConfig, inSubpage: boolean) => void,
): void {
  const check = (button: CardConfig, inSubpage: boolean) =>
    validate(codec.normalizeButtonConfig(cloneCardConfig(button)), inSubpage);
  for (const entry of entries) {
    check(entry.button, pageDepth(target) > 0);
    if (entry.nativeTree !== undefined) {
      const tree = entry.nativeTree;
      if (tree) for (const page of [tree.page, ...Object.values(tree.children)]) {
        if (page) for (const button of page.cards) check(button, true);
      }
    } else if (entry.subtree) {
      for (const raw of [entry.subtree.configuration, ...Object.values(entry.subtree.children)]) {
        if (raw !== null) for (const button of codec.parseSubpageConfig(raw, true).buttons) check(button, true);
      }
    }
  }
}

/** Publish the complete native transaction before changing the visible editor. */
export function createNativePageTransfersFeature(options: {
  native: NativePanelConfigController;
  editor: () => NativePageEditorLoader;
  layout: ApplicationLayoutState;
  api: Pick<ApplicationApiFeature, "postQueueIdle" | "postQueueHadError">;
  grid: Pick<GridFeature, "flushMainGridSave" | "ctx">;
  shell: Pick<ControlsShellFeature, "isConfigLocked" | "syncConfigLockUi" | "showBanner">;
  validate(entries: readonly PageTransferCard[], page: number, moving: boolean): void;
}): NativePageTransfersFeature {
  const currentLayout = () => ({ slots: options.layout.previewSlots, columns: options.layout.gridCols });
  let busy = false;
  let unappliedSaveAttempt: number | null = null;
  const available = () => state.editingSubpage !== -1 && options.native.writableNavigationDepth() === 2;
  const page = () => state.editingSubpage ?? 0;
  async function run(action: (layout: ReturnType<typeof currentLayout>) => Promise<void>, editorDraft?: SettingsDraft): Promise<boolean> {
    if (!available() || busy || options.shell.isConfigLocked()) return false;
    if (state.settingsDraft !== editorDraft && (state.settingsDraft?.dirty ||
        (state.settingsDraft?.isNew && !state.settingsDraft.generated))) {
      options.shell.showBanner("Save or cancel the open card before transferring cards.", "warning"); return false;
    }
    busy = true;
    state.nativeTransferActive = true;
    options.editor().invalidate(true);
    options.native.markLocalEdit();
    options.shell.syncConfigLockUi();
    try {
      options.grid.flushMainGridSave();
      await options.api.postQueueIdle();
      const previous = await options.native.saveQueue;
      if (options.api.postQueueHadError() || (previous !== "saved" && previous !== "mirror-failed" && options.native.saveAttemptId !== unappliedSaveAttempt))
        throw new Error("The previous change did not save. Retry it or reload before transferring cards.");
      if (state.configLocked) throw new Error("The connection changed. Try again after reconnecting.");
      await action(currentLayout());
      return true;
    } catch (error) {
      options.shell.showBanner(error instanceof Error ? error.message : "The cards could not be transferred.", "error");
      return false;
    } finally {
      busy = false; state.nativeTransferActive = false; options.shell.syncConfigLockUi();
    }
  }
  function savedCards(page: number, slots: readonly number[], grid: ReturnType<typeof currentLayout>): PageCardClipboard {
    const client = options.native.client;
    const document = client?.lastDocument();
    if (!document) throw new Error("Reload the saved pages before transferring cards.");
    return captureNativePageCards(document, client?.lastLayout(), page, slots, grid);
  }
  async function readCards(page: number, slots: readonly number[], grid: ReturnType<typeof currentLayout>): Promise<PageCardClipboard> {
    const expected = savedCards(page, slots, grid).origin;
    const snapshot = await options.native.readSnapshot();
    if (!snapshot) throw new Error("Could not read the saved cards.");
    const captured = captureNativePageCards(snapshot.document, snapshot.layout, page, slots, grid);
    if (captured.origin.fingerprint !== expected.fingerprint)
      throw new PageTransferConflict("The selected cards changed. Reload before trying again.");
    return captured;
  }
  async function save(plan: (draft: NativeLayoutDraft) => void, checkAcceptedLayout = false): Promise<void> {
    let planningFailed = false, planningError: unknown;
    const pending = options.native.schedule(Object.assign(
      () => { throw new Error("Card transfers require the native layout."); },
      { checkAcceptedLayout, editNative(draft: NativeLayoutDraft) {
        try { plan(draft); }
        catch (error) { planningFailed = true; planningError = error; throw error; }
      } },
    ), checkAcceptedLayout);
    const attempt = options.native.saveAttemptId;
    const result = await pending;
    // A failed connection may lose the acknowledgement after publication.
    // Local planning errors occur before PUT; explicit server rejections also
    // leave storage unchanged. Reads preserve eligibility for that attempt.
    unappliedSaveAttempt = pending && (planningFailed || result !== "failed" && result !== "legacy-fallback") ? attempt : null;
    if (planningFailed) throw planningError;
    if (result === "failed") throw new UnconfirmedTransferError("Could not confirm the transfer. Reload the saved pages before trying again.");
    const client = options.native.client;
    const committed = client?.lastDocument();
    if ((result !== "saved" && result !== "mirror-failed") || !committed)
      throw new Error(result === "conflict"
        ? checkAcceptedLayout
          ? "Configuration changed in another browser. Reload before saving again."
          : "The saved pages changed. Reload before trying again."
        : "The cards did not save. No transfer was applied.");
    unappliedSaveAttempt = null;
    // A disconnected panel will refresh itself on reconnect. Do not overwrite
    // its connection state with the candidate from this now-obsolete session.
    if (!state.configLocked) options.editor().replace(committed, client?.lastLayout(), checkAcceptedLayout);
  }
  async function capture(slots: readonly number[]): Promise<PageCardClipboard | null> {
    const sourcePage = page();
    let captured: PageCardClipboard | null = null;
    await run(async layout => {
      captured = await readCards(sourcePage, slots, layout);
    });
    return captured;
  }
  async function copy(slots: readonly number[], cut = false): Promise<boolean> {
    const sourcePage = page();
    return run(async layout => {
      const captured = await readCards(sourcePage, slots, layout);
      const clipboard = { buttons: captured.entries.map(entry => createClipboardEntry(entry.button, entry.size, entry.subtree?.configuration ?? null)),
        native: { ...captured, cut } };
      // A lost acknowledgement may follow a committed deletion. Keep a recovery
      // copy in that case; confirmed rejections preserve the previous clipboard.
      if (cut) {
        try { await save(draft => deleteNativePageCards(draft, captured.origin, layout)); }
        catch (error) {
          if (error instanceof UnconfirmedTransferError) state.clipboard = clipboard;
          throw error;
        }
      }
      state.clipboard = clipboard;
    });
  }
  async function paste(position: number, target = page(), supplied?: readonly PageTransferCard[]): Promise<{ ok: boolean; resized: number }> {
    const clipboard = state.clipboard;
    const entries = supplied ?? clipboard?.native?.entries ?? clipboard?.buttons.map(entry => ({ button: entry, size: entry.size,
      subtree: entry.subpageConfig === null ? null : { configuration: entry.subpageConfig, children: {} } }));
    if (!entries) return { ok: false, resized: 0 };
    let resized = 0;
    const ok = await run(async layout => {
      options.validate(entries, target, false);
      await save(draft => {
        resized = pasteNativePageCards(draft, target, position, entries, layout, undefined, !supplied && !!clipboard?.native?.cut).resized;
      });
      if (!supplied && state.clipboard === clipboard) state.clipboard = null;
    });
    if (ok && resized && !supplied) options.shell.showBanner("Cards pasted. Some were resized to fit.", "warning");
    return { ok, resized: ok ? resized : 0 };
  }
  async function duplicate(selection: number | readonly number[]): Promise<boolean> {
    const slots = typeof selection === "number" ? [selection] : selection;
    const sourcePage = page(), pos = options.grid.ctx().grid.indexOf(slots[0]);
    let resized = 0;
    const ok = await run(async layout => {
      const captured = savedCards(sourcePage, slots, layout);
      options.validate(captured.entries, sourcePage, false);
      await save(draft => {
        resized = pasteNativePageCards(draft, sourcePage, (pos + 1) % layout.slots, captured.entries, layout, captured.origin).resized;
      });
    });
    if (ok && resized && slots.length > 1)
      options.shell.showBanner("Cards duplicated. Some were resized to fit.", "warning");
    return ok;
  }
  async function remove(slots: readonly number[]): Promise<boolean> {
    const sourcePage = page();
    return run(async layout => {
      const { origin } = savedCards(sourcePage, slots, layout);
      await save(draft => deleteNativePageCards(draft, origin, layout));
    });
  }
  async function rename(slot: number, label: string): Promise<boolean> {
    const targetPage = page();
    return run(() => save(draft => draft.renameCard(targetPage, slot, label), true));
  }
  async function place(order: string): Promise<boolean> {
    const targetPage = page();
    return run(() => save(draft => draft.writePageOrder(targetPage, order), true));
  }
  async function saveGenerated(edits: ReadonlyMap<number, CardConfig>, order: string): Promise<boolean> {
    const targetPage = page();
    return run(() => save(draft => draft.saveGeneratedCards(targetPage, edits, order), true));
  }
  async function saveGeneratedDraft(edit: SettingsDraft, order: string): Promise<boolean> {
    const id = edit.generated?.id;
    const targetPage = page();
    if (!id || state.settingsDraft !== edit || edit.homeSlot !== targetPage) return false;
    const edits = new Map([[edit.slot, cloneCardConfig(edit.button)]]);
    return run(() => save(draft => draft.saveGeneratedCards(targetPage, edits, order, [id]), true), edit);
  }
  async function hideGenerated(id: string): Promise<boolean> {
    const targetPage = page();
    return run(() => save(draft => draft.saveGeneratedCards(targetPage, new Map(), undefined, [id]), true));
  }
  return { available, capture, copy, paste, duplicate, delete: remove, rename, place, saveGenerated, saveGeneratedDraft, hideGenerated };
}
