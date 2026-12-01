import { cardContractMigrationAlias } from "../../src/webserver/generated/card_contract";
import { parseRawButtonConfig, parseRawSubpageConfig } from "../../src/webserver/model";
import { NativePanelConfigController } from "../../src/webserver/controllers/native_panel_config_controller";
import { createNativePageTransfersFeature, validatePageTransferCards } from "../../src/webserver/application/native_page_transfers";
import { initializeAppState, state } from "../../src/webserver/state/app_instance";
import { initializeDeviceConfig } from "../../src/webserver/device_config";
import { encodePanelPageDocument, decodePanelPageDocument, decodePanelPageSnapshot } from "../../src/webserver/model/panel_config_conversion";
import type { PanelConfigDocument } from "../../src/webserver/model/panel_config";
import { capturePageCards, planPageCardPaste, planPageCardDelete } from "../../src/webserver/model/page_card_transfer";
import type { ApplicationLayoutState } from "../../src/webserver/application/application_context";
import type { NativePageEditorLoader } from "../../src/webserver/features/page_editor";

function check(value: unknown, message: string): void { if (!value) throw new Error(message); }
const snapshot = (): PanelConfigDocument => ({ deviceProfile: "test", buttons: { 1: ";Root;;;;;subpage" },
  subpages: { 1: "~B,1|G,,Child", 33: "~B=Root:ABCDEF,1|,light.leaf,Leaf" }, settings: { button_order: "1", opaque: "🌡️" } });

export async function runNativePageTransferTests(): Promise<void> {
  const globals = globalThis as any;
  globals.__ESPDESKTOP_DEFAULT_DEVICE_ID__ = "test";
  globals.__ESPDESKTOP_DEVICE_PROFILES__ = { test: { slots: 9 } };
  globals.__ESPDESKTOP_TIMEZONE_OPTIONS__ = [];
  initializeDeviceConfig();
  initializeAppState();
  let persisted = snapshot(), visible = persisted, writes = 0, published = 0, rejected = false, conflict = false, lostAck = false;
  const banners: string[] = [];
  const native = new NativePanelConfigController({
    deviceProfile: () => "test", slotCount: () => 9, entityName: name => name,
    entityNameForSlot: (name, slot) => `${name}_${slot}`, normalizeHexColor: value => value,
    showBanner: message => banners.push(message), delay: callback => callback(),
    saved: () => { ++published; },
    fetch: async (path, request) => {
      let status = 200;
      if (request?.method === "PUT") {
        ++writes;
        if (rejected) { rejected = false; status = 422; }
        else if (conflict) {
          conflict = false; status = 409;
          persisted = { ...persisted, buttons: { ...persisted.buttons, 1: ";External edit;;;;;subpage" } };
        } else {
          persisted = decodePanelPageDocument(request.body!); status = 204;
          if (lostAck) { lostAck = false; throw new Error("Connection lost after commit"); }
        }
      }
      return { ok: status < 300, status, headers: { get: name => name === "ETag" ? '"v2-7"' : name === "X-Panel-Config-Version" ? "2" : null },
        json: async () => ({ configuration: { read: true, write: true, document_versions: [1, 2], max_record_body_bytes: 4096,
          max_navigation_depth: 2, writable_navigation_depth: 2, durable_document_version: 2 } }),
        arrayBuffer: async () => new Uint8Array(encodePanelPageDocument(persisted)).buffer as ArrayBuffer };
    },
  });
  await native.begin(); native.client!.acceptSnapshot(persisted);
  state.configLocked = false; state.nativeConfigLoading = false; state.settingsDraft = null; state.editingSubpage = null; state.clipboard = null;
  const clipboard = () => state.clipboard;
  const layout = { previewSlots: 9, gridCols: 5 } as ApplicationLayoutState;
  const feature = createNativePageTransfersFeature({ native,
    editor: () => ({ invalidate(preserve?: boolean) { check(preserve === true, "transfers retain interrupted external refreshes"); }, replace(document: PanelConfigDocument) { visible = document; } }) as NativePageEditorLoader,
    layout,
    api: { postQueueIdle: async () => { check(state.nativeTransferActive && !state.nativeConfigLoading, "transfers own an independent lock"); }, postQueueHadError: () => false },
    grid: { flushMainGridSave() {}, ctx: () => ({ grid: [1, 0, 0, 0, 0, 0, 0, 0, 0] }) },
    shell: { isConfigLocked: () => state.configLocked || state.nativeConfigLoading || state.nativeTransferActive, syncConfigLockUi() {}, showBanner: message => banners.push(message) },
    validate() {},
  });
  layout.gridCols = 3; // Orientation changes after application composition.
  check(await feature.copy([1], true), "cut captures the whole saved tree");
  check(writes === 1 && published === 1 && clipboard()?.native?.cut, "cut immediately saves deletion and keeps its clipboard");
  check(!persisted.subpages[1] && !persisted.subpages[33] && !persisted.settings.button_order?.includes("1"),
    "cut removes the card and its descendants from saved storage before paste");
  check(JSON.stringify(visible) === JSON.stringify(persisted), "cut immediately updates the visible layout");
  check(clipboard()?.native?.entries[0]?.subtree?.children[1]?.includes("light.leaf"), "clipboard retains nested pages");
  const before = JSON.stringify(persisted); rejected = true;
  check(!(await feature.paste(2)).ok, "rejected PUT fails the transfer");
  check(JSON.stringify(persisted) === before && JSON.stringify(visible) === before && published === 1,
    "rejection changes neither storage nor visible state and cannot announce a successful save");
  check(clipboard()?.native?.cut && !state.nativeConfigLoading && !state.nativeTransferActive, "rejection retains the cut clipboard and unlocks retry");
  check(!await feature.capture([1]), "a cut card is already absent when reading the saved source");
  await native.readSnapshot();
  await native.readForBackup().catch(() => null);
  check(await native.saveQueue === "nested-pages-unavailable", "read-only operations preserve the rejected outcome");
  check((await feature.paste(2)).ok, "retry succeeds without silently resetting the previous failure outcome");
  check(writes === 3 && published === 2 && !state.clipboard, "retry has exactly one successful whole-document transaction");
  check(persisted.subpages[1]?.includes("Child") && persisted.subpages[33]?.includes("light.leaf"), "paste restores the complete cut tree");
  check(JSON.stringify(visible) === JSON.stringify(persisted), "editor applies the complete committed document only after success");
  persisted = snapshot(); visible = persisted; native.client!.acceptSnapshot(persisted);
  conflict = true;
  check(!await feature.delete([1]), "concurrent source change rejects deletion");
  check(writes === 4 && persisted.buttons[1]!.includes("External edit") && persisted.subpages[33]!.includes("light.leaf"),
    "stale retry cannot erase a newly changed folder or descendants");
  check(JSON.stringify(visible) === JSON.stringify(snapshot()), "conflict cannot publish the discarded candidate");
  check(banners.some(message => message.includes("changed")), "conflict is explained");
  const cached = native.client!.lastDocument();
  await native.readSnapshot();
  check(native.client!.lastDocument() === cached, "an unapplied background read cannot replace the editor's accepted source");
  persisted = snapshot(); visible = persisted; native.client!.acceptSnapshot(persisted);
  native.saveQueue = Promise.resolve("saved"); lostAck = true;
  check(!await feature.duplicate(1), "lost acknowledgement is an uncertain save");
  check(writes === 5 && persisted.subpages[65] && JSON.stringify(visible) === JSON.stringify(snapshot()),
    "server may have published even though the editor could not confirm the transfer");
  await native.readSnapshot();
  await native.readForBackup().catch(() => null);
  check(!await feature.duplicate(1) && writes === 5, "uncertain publication cannot be retried into an accidental duplicate");
  check(banners.some(message => message.includes("Could not confirm")), "uncertain publication requires a saved-state reload");
  persisted = snapshot();
  for (let slot = 2; slot <= 8; ++slot) persisted.buttons[slot] = `light.existing_${slot};Existing`;
  persisted.settings.button_order = "1,2,3,4,5,6,7,8";
  visible = persisted; native.client!.acceptSnapshot(persisted); native.saveQueue = Promise.resolve("saved");
  const copied = await feature.capture([1]);
  check(!!copied, "resize fixture captures its source");
  const pasted = await feature.paste(8, 0, [{ ...copied!.entries[0]!, size: 4 }]);
  check(pasted.ok && pasted.resized === 1 && writes === 6, "paste reports the successful size adjustment so its caller can explain it");
  // A wide unrelated card at a portrait row boundary exposes stale columns:
  // startup geometry would retain a two-cell span across the wrong row.
  persisted = snapshot(); persisted.buttons[2] = "light.wide;Wide";
  persisted.settings.button_order = "1,,,2w";
  visible = persisted; native.client!.acceptSnapshot(persisted); native.saveQueue = Promise.resolve("saved");
  layout.gridCols = 2;
  const geometry = { slots: 9, columns: 2 };
  const expectedCapture = capturePageCards(persisted, 0, [2], geometry);
  const rotatedCapture = await feature.capture([2]);
  check(rotatedCapture?.entries[0]?.size === expectedCapture.entries[0]?.size &&
    rotatedCapture?.entries[0]?.button.entity === expectedCapture.entries[0]?.button.entity, "capture reads the rotated geometry");
  const layoutOf = (document: PanelConfigDocument) =>
    JSON.stringify(decodePanelPageSnapshot(encodePanelPageDocument(document)).layout);
  const expectedPaste = planPageCardPaste(persisted, 0, 7, expectedCapture.entries, geometry).document;
  check((await feature.paste(7, 0, expectedCapture.entries)).ok, "paste after rotation succeeds");
  check(layoutOf(persisted) === layoutOf(expectedPaste), "paste preserves unrelated cards using current columns");
  const expectedDelete = planPageCardDelete(persisted, capturePageCards(persisted, 0, [2], geometry).origin, geometry);
  check(await feature.delete([2]), "delete after rotation succeeds");
  check(layoutOf(persisted) === layoutOf(expectedDelete), "delete uses the current layout");

  layout.gridCols = 3;
  persisted = snapshot();
  for (let slot = 2; slot <= 9; ++slot) persisted.buttons[slot] = `light.existing_${slot};Existing`;
  persisted.settings.button_order = "1,2,3,4,5,6,7,8,9";
  visible = persisted; native.client!.acceptSnapshot(persisted); native.saveQueue = Promise.resolve("saved");
  const fullGrid = JSON.stringify(persisted), beforeLocalFailure = writes;
  check(!await feature.duplicate(1), "full-grid duplication is rejected locally");
  check(writes === beforeLocalFailure && JSON.stringify(persisted) === fullGrid, "local planning failure sends no PUT");
  check(banners.at(-1)?.includes("room"), "local planning failure retains its useful explanation");
  await native.readSnapshot();
  check(await feature.delete([2]), "a locally rejected duplicate must allow deleting a card to make room");
  check(await feature.duplicate(1), "duplicate succeeds after making room");
  check(writes === beforeLocalFailure + 2, "only the two valid edits are written");

  persisted = snapshot();
  for (let slot = 2; slot <= 8; ++slot) persisted.buttons[slot] = `light.existing_${slot};Existing`;
  persisted.settings.button_order = "1,2,3,4,5,6,7,8";
  visible = persisted; native.client!.acceptSnapshot(persisted); native.saveQueue = Promise.resolve("saved");
  const beforeBulkDuplicate = JSON.stringify(persisted), beforeBulkWrites = writes;
  const previousClipboard = { buttons: [] };
  state.clipboard = previousClipboard;
  check(!await feature.duplicate([1, 2]), "duplication needs space for every selected card");
  check(writes === beforeBulkWrites && JSON.stringify(persisted) === beforeBulkDuplicate && JSON.stringify(visible) === beforeBulkDuplicate,
    "a batch that partially fits leaves the saved and visible layout intact");
  check(await feature.delete([8]), "a card can be removed to make enough space");
  check(await feature.duplicate([1, 2]), "multiple cards can be duplicated together");
  const configAt = (slot: number) => JSON.stringify(parseRawButtonConfig(persisted.buttons[slot]));
  check(writes === beforeBulkWrites + 2 && configAt(8) === configAt(1) && configAt(9) === configAt(2),
    "the whole selection is saved in one write with its original settings");
  check(persisted.subpages[257]?.includes("light.leaf") && persisted.subpages[33]?.includes("light.leaf"),
    "duplicating a folder in a batch copies its nested pages and keeps the original");
  check(state.clipboard === previousClipboard, "duplication leaves the clipboard untouched");

  persisted = snapshot(); visible = persisted; native.client!.acceptSnapshot(persisted); native.saveQueue = Promise.resolve("saved");
  const oldClipboard = state.clipboard, beforeRejectedCut = JSON.stringify(persisted);
  rejected = true;
  check(!await feature.copy([1], true), "a rejected cut reports failure");
  check(JSON.stringify(persisted) === beforeRejectedCut && JSON.stringify(visible) === beforeRejectedCut && state.clipboard === oldClipboard,
    "failed cut preserves the saved layout and previous clipboard");
  check(await feature.copy([1], true), "cut can be retried after an explicit rejection");
  persisted = { ...persisted, buttons: { ...persisted.buttons, 1: "light.replacement;Replacement" },
    settings: { ...persisted.settings, button_order: "1" } };
  native.client!.acceptSnapshot(persisted);
  check((await feature.paste(2)).ok && persisted.buttons[1] === "light.replacement;Replacement",
    "paste does not delete a replacement card in the original slot");
  check(Object.values(persisted.subpages).some(raw => raw.includes("light.leaf")), "paste retains descendants after the original slot is reused");

  persisted = snapshot(); visible = persisted; native.client!.acceptSnapshot(persisted); native.saveQueue = Promise.resolve("saved");
  state.editingSubpage = 1;
  check(await feature.copy([1], true), "a folder can be cut from inside a subpage");
  check(!persisted.subpages[33] && !persisted.subpages[1]?.includes("Child"), "nested cut immediately removes its card and owned page");
  state.editingSubpage = null;
  check((await feature.paste(2)).ok && Object.values(persisted.subpages).some(raw => raw.includes("light.leaf")),
    "a nested cut can be pasted onto the home page with its contents");

  persisted = snapshot(); visible = persisted; native.client!.acceptSnapshot(persisted); native.saveQueue = Promise.resolve("saved");
  lostAck = true;
  check(!await feature.copy([1], true), "cut reports an unconfirmed save when its acknowledgement is lost");
  check(!persisted.subpages[1] && !persisted.subpages[33], "the server may already have deleted the cut tree");
  check(clipboard()?.native?.entries[0]?.subtree?.children[1]?.includes("light.leaf"),
    "an unconfirmed cut retains the entire captured tree for recovery");
  const uncertainCutWrites = writes;
  check(!(await feature.paste(2)).ok && writes === uncertainCutWrites, "uncertain cut requires saved-state reconciliation before pasting");
  native.client!.acceptSnapshot(persisted); native.saveQueue = Promise.resolve("saved");
  check((await feature.paste(2)).ok && persisted.subpages[33]?.includes("light.leaf"),
    "the retained clipboard restores a cut tree after reconciliation");

  persisted = snapshot(); persisted.buttons[2] = "light.other;Other"; persisted.settings.button_order = "1,2";
  visible = persisted; native.client!.acceptSnapshot(persisted); native.saveQueue = Promise.resolve("saved");
  check(await feature.copy([1, 2], true), "multiple cards can be cut together");
  check(!persisted.settings.button_order?.includes("1") && !persisted.settings.button_order?.includes("2") && Object.keys(persisted.subpages).length === 0,
    "unpasted cuts remain deleted with their descendants");
  state.clipboard = null;
  check(!persisted.settings.button_order?.includes("1"), "discarding the clipboard cannot restore a cut card");

  persisted = snapshot(); native.client!.acceptSnapshot(persisted); native.saveQueue = Promise.resolve("saved");
  rejected = true;
  check(!await feature.duplicate(1), "transfer retry fixture is explicitly rejected");
  rejected = true;
  await native.schedule(current => current);
  const writesBeforeBlockedRetry = writes;
  check(!await feature.duplicate(1) && writes === writesBeforeBlockedRetry,
    "a later unrelated failed save cannot inherit the transfer's retry permission");
}

export function runNativeTransferValidationTests(): void {
  const codec = {
    normalizeButtonConfig(button: any) { Object.assign(button, cardContractMigrationAlias(button.type) || {}); return button; },
    parseSubpageConfig(raw: string) { return parseRawSubpageConfig(raw, value => value); },
  } as any;
  for (const alias of ["weather_forecast"]) {
    const button = { ...parseRawButtonConfig(""), type: alias, label: "Saved label", options: "future=value" };
    const entries = [{ button, size: 1, subtree: null }];
    const before = JSON.stringify(entries), seen: any[] = [];
    validatePageTransferCards(entries, 1, codec, (normalized, subpage) => {
      check(normalized.type === "weather" && subpage, "legacy weather is checked using its supported type"); seen.push(normalized);
    });
    check(seen.length === 1 && JSON.stringify(entries) === before && button.type === alias,
      "validation cannot rewrite the original card or saved values");
  }
  const folder = [{ button: { ...parseRawButtonConfig(""), type: "subpage" }, size: 1,
    subtree: { configuration: "~B,1|weather_forecast,,Legacy", children: { 1: "~B,1|weather_forecast,,Forecast" } } }];
  const before = JSON.stringify(folder), types: string[] = [];
  validatePageTransferCards(folder, 0, codec, (button, subpage) => {
    check(button.type === (subpage ? "weather" : "subpage"), "descendant aliases use normalized validation too"); types.push(button.type);
  });
  check(types.join() === "subpage,weather,weather" && JSON.stringify(folder) === before,
    "folder validation preserves both levels of original serialized data");
}
