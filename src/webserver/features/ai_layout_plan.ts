import { parseRawButtonConfig } from "../model/card";
import { coveredCells, parseGridOrder, serializeGridOrder, sizeFromToken } from "../model/grid";
import type { PanelConfigDocument } from "../model/panel_config";
import { canPlaceSlotAt, placeSlotAt } from "./preview_grid";

export interface VisibleLayout {
  order: string;
  columns: number;
  cells: number;
  configuredSlots: number;
}

export function inspectLayoutForGrid(document: PanelConfigDocument, { order, columns, cells }: VisibleLayout) {
  const { grid, sizes } = parseGridOrder(order, cells, columns);
  const cards = grid.slice(0, cells).flatMap((slot, position) => {
    if (slot <= 0) return [];
    const card = parseRawButtonConfig(document.buttons[slot]);
    const privateCard = card.type === "wifi_qr" || card.type === "wifi_qr_card";
    const entityLabel = /^[a-z_]+\.[a-z0-9_]+$/.test(card.entity) ? card.entity : "";
    return [{
      slot, position: position + 1, size: sizes[slot] ?? 1,
      type: card.type || "switch",
      label: privateCard ? "Wi-Fi Sharing" : card.label || entityLabel || `Card ${slot}`,
    }];
  });
  return { columns, cells, grid, sizes, cards };
}

export type LayoutChange = { slot: number; position: number; size?: number | undefined };

export function planLayoutForGrid(document: PanelConfigDocument, changes: LayoutChange[], layout: VisibleLayout) {
  const before = inspectLayoutForGrid(document, layout);
  const malformed = () => new Error("The saved home screen has conflicting placements. Review it in the panel editor first.");
  const visibleOrder = serializeGridOrder(before.grid, before.sizes);
  if (visibleOrder !== layout.order.replace(/,+$/, "")) throw malformed();

  const savedTokens = (document.settings.button_order ?? "").split(",");
  const compactedPortrait = layout.cells < layout.configuredSlots &&
    savedTokens.slice(0, layout.cells).join(",").replace(/,+$/, "") !== visibleOrder;
  const saved = new Map<number, string>();
  const inactive = Array<string>(layout.configuredSlots - layout.cells).fill("");
  const displaced: string[] = [];
  // Keep inactive card tokens intact. A portrait edit writes the reviewed
  // arrangement into the active cells, so hidden entries there move to the tail.
  for (const [index, value] of savedTokens.entries()) {
    const token = value.trim();
    if (!token) continue;
    const match = /^(\d+)([dwbtxqhvplu]?)$/.exec(token);
    const slot = Number(match?.[1]);
    if (!match || !slot || slot > layout.configuredSlots || index >= layout.configuredSlots || saved.has(slot))
      throw malformed();
    saved.set(slot, match[2]!);
    if (slot <= layout.cells) continue;
    if (index < layout.cells) displaced.push(token);
    else inactive[index - layout.cells] = token;
  }
  for (const token of displaced) {
    const index = inactive.indexOf("");
    if (index < 0) throw malformed();
    inactive[index] = token;
  }

  const proposedSizes = new Map(changes.map(change => [change.slot, change.size]));
  for (const [slot, token] of saved) {
    if (slot > layout.cells) continue;
    const card = before.cards.find(item => item.slot === slot);
    if (!card) throw malformed();
    if (card.size !== sizeFromToken(token) && proposedSizes.get(slot) === undefined)
      throw new Error(`Card ${slot} uses a different saved size. Resize it explicitly or use the layout editor.`);
  }
  const { grid, sizes } = before;
  for (const change of changes) {
    const card = before.cards.find(card => card.slot === change.slot);
    if (!card) throw new Error(`Card ${change.slot} is not on the home screen.`);
    if (!Number.isInteger(change.position) || change.position < 1 || change.position > before.cells) {
      throw new Error(`Choose a cell from 1 to ${before.cells}.`);
    }
    const currentSize = sizes[change.slot] ?? 1;
    const size = change.size ?? currentSize;
    if (change.size !== undefined && (!Number.isInteger(size) || size < 1 || size > 7)) {
      throw new Error("Choose a size from 1 to 7.");
    }
    if (size !== currentSize && ["wifi_qr", "wifi_qr_card"].includes(card.type)) {
      throw new Error("Resize Wi-Fi Sharing from the panel editor.");
    }
    const oldPosition = grid.indexOf(change.slot);
    for (const cell of coveredCells(oldPosition, currentSize, before.cells, before.columns, true)) grid[cell] = 0;
    const position = change.position - 1;
    if (!canPlaceSlotAt(grid, position, size, before.cells, before.columns)) {
      throw new Error(`Card ${change.slot} does not fit in cell ${change.position}. Clear the destination first.`);
    }
    placeSlotAt(grid, change.slot, position, size, before.columns);
    sizes[change.slot] = size;
  }
  const activeOrder = serializeGridOrder(grid, sizes);
  if (activeOrder === visibleOrder) throw new Error("The draft has no changes.");
  const parts = activeOrder.split(",");
  while (parts.length < layout.cells) parts.push("");
  const order = [...parts, ...inactive].join(",").replace(/,+$/, "");
  return {
    document: { ...document, settings: { ...document.settings, button_order: order } },
    compactedPortrait,
    before: before.cards,
    after: inspectLayoutForGrid(document, { ...layout, order: activeOrder }).cards,
  };
}
