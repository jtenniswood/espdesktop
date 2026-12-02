import { emptyCardConfig } from "./card";
import { configOptionValue } from "./config_primitives";
import { OBS_STUDIO_CONTROL_PAGE } from "../generated/companion_capabilities";

export const STUDIO_CONTROL_PAGE = "obs_studio_control";

export const WINDOW_MANAGEMENT_PAGE = "window_management";

export function companionPresetPageKind(options?: string) {
  const kind = configOptionValue(options, "subpage_kind");
  return kind === STUDIO_CONTROL_PAGE || kind === WINDOW_MANAGEMENT_PAGE ? kind : undefined;
}

export function studioControlPage(columns: number, slots: number) {
  const cards = OBS_STUDIO_CONTROL_PAGE.map(({ id: entity, icon }) => ({ ...emptyCardConfig(), type: "companion", entity, icon }));

  if (columns < 3 || slots < columns * 2 + 3) return { cards, order: "B,1,2,3,5,4" };
  const order = Array<string>(columns * 2 + 1).fill("");
  order[0] = "B";
  order[1] = "1";
  order[2] = "2";
  order[columns] = "3";
  order[columns + 1] = "4b";
  order[columns * 2] = "5";
  return { cards, order: order.join(",") };
}

export function windowManagementPage(columns: number, slots: number) {
  const actions: readonly [string, string][] = [
    ["window.top", "Dock Top"],
    ["window.windows.snap-layouts", "View Grid"],
    ["window.left", "Dock Left"],
    ["window.windows.maximize", "Fit to Screen"],
    ["window.right", "Dock Right"],
    ["window.bottom", "Dock Bottom"],
    ["window.restore", "Window Restore"],
  ];
  const cards = actions.map(([entity, icon]) => ({ ...emptyCardConfig(), type: "companion", entity, icon }));

  if (columns < 3 || slots < columns * 2 + 3) {
    const compactCards = [4, 3, 5, 2, 7, 1, 6].slice(0, Math.max(0, slots - 1)).map(slot => cards[slot - 1]!);
    return { cards: compactCards, order: ["B", ...compactCards.map((_, index) => index + 1)].join(",") };
  }

  const order = Array<string>(columns * 2 + 3).fill("");
  order[0] = "B";
  order[1] = "1";
  order[2] = "2";
  order[columns] = "3";
  order[columns + 1] = "4";
  order[columns + 2] = "5";
  order[columns * 2 + 1] = "6";
  order[columns * 2 + 2] = "7";
  return { cards, order: order.join(",") };
}
