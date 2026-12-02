import { emptyCardConfig } from "./card";
import { configOptionValue } from "./config_primitives";
import { OBS_STUDIO_CONTROL_PAGE } from "../generated/companion_capabilities";

export const STUDIO_CONTROL_PAGE = "obs_studio_control";

export const WINDOW_MANAGEMENT_PAGE = "window_management";
export const MAC_WINDOW_MANAGEMENT_PAGE = "window_management_mac";

export function companionPresetPageKind(options?: string) {
  const kind = configOptionValue(options, "subpage_kind");
  return kind === STUDIO_CONTROL_PAGE || kind === WINDOW_MANAGEMENT_PAGE ||
    kind === MAC_WINDOW_MANAGEMENT_PAGE ? kind : undefined;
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

export function windowManagementPage(platform: "macos" | "windows", columns: number, slots: number) {
  const mac = platform === "macos";
  const layout: readonly (readonly [string, string] | null)[] = [
    ["window.top", "Dock Top"],
    mac ? ["window.fullscreen", "Full Screen"] : ["window.windows.snap-layouts", "View Grid"],
    ["window.left", "Dock Left"],
    mac ? ["window.fill", "Fit to Screen"] : ["window.restore", "Window Restore"],
    ["window.right", "Dock Right"],
    mac ? ["window.hide", "Eye Off"] : ["window.windows.maximize", "Fit to Screen"],
    ["window.bottom", "Dock Bottom"],
    mac ? ["window.restore", "Window Restore"] : null,
  ];
  const compact = columns < 3 || slots < columns * 2 + 3;
  const compactPositions = mac ? [3, 2, 4, 1, 7, 0, 6, 5] : [5, 2, 4, 1, 3, 0, 6];
  const positions = compact ? compactPositions : layout.map((_, index) => index);
  const tiles = positions.flatMap((index) => {
    const action = layout[index];
    return action ? [{ action, position: index + 1 }] : [];
  }).slice(0, slots - 1);
  const cards = tiles.map(({ action: [entity, icon] }) => ({ ...emptyCardConfig(), type: "companion", entity, icon }));
  if (compact) return { cards, order: ["B", ...cards.map((_, index) => index + 1)].join(",") };

  const order = Array<string>(columns * 2 + 3).fill("");
  order[0] = "B";
  tiles.forEach(({ position }, index) => {
    order[Math.floor(position / 3) * columns + position % 3] = String(index + 1);
  });
  return { cards, order: order.join(",") };
}
