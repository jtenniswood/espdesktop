import { buildSubpageGrid } from "../../src/webserver/model/subpage";
import { decodeCompanionCard, encodeCompanionCard } from "../../src/webserver/model/companion_card_codec";
import {
  companionAppLabel,
  companionApplicationActions,
  companionApplicationActionIdCanSave,
  companionApplicationActionIdValid,
  companionCardMode,
  companionAppIconEnabled,
  normalizeCompanionAppOptions,
  companionFolderActionIdCanSave,
  companionFolderActions,
  companionEntityForMode,
  companionCardIsMetric,
  COMPANION_STATS_OPTIONS,
  companionLabelPlaceholder,
  companionMetricDisplayMode,
  companionMetricDescriptionEnabled,
  companionMetricDisplayLabel,
  companionMetricPreviewValue,
  companionGeneratedIcon,
  companionShortcutActionId,
  companionSubtypeDefaultIcon,
  companionSubtypeIcon,
  companionUrlConfig,
  companionUrlValue,
  COMPANION_WINDOW_ACTIONS,
  companionWindowActionLabel,
  formatCompanionShortcutActionId,
  normalizeCompanionCard,
  resetCompanionMetricPresentation,
} from "../../src/webserver/cards/companion";
import {
  normalizeSubpageConnector,
  normalizeSubpageKind,
  normalizeSubpageOptions,
  subpageConnector,
  subpageKindOptions,
} from "../../src/webserver/application/config_subpage_options";
import {
  COMPANION_INPUT_VOLUME_ID,
  COMPANION_OUTPUT_VOLUME_ID,
  companionSliderIcon,
  companionSliderMode,
} from "../../src/webserver/cards/slider";
import {
  companionAppShortcutFolderEnabled,
  companionShortcutActionIdValid,
  companionShortcutCatalogApps,
  companionShortcutFolderEditorAvailable,
  companionShortcutSelectionMatchesSavedParent,
  companionShortcutTabs,
  companionShortcutTabsForCapacity,
  companionShortcutFolderAppLabel,
  companionShortcutTabDefinitions,
  companionShortcutTabsFitSubpage,
  companionShortcutTabsFromSubpage,
  SAFARI_BUNDLE_ID,
  CODEX_BUNDLE_ID,
  SLACK_BUNDLE_ID,
  finderFolderTabs,
  syncFinderFolderSelection,
  reconnectAthenaShortcutSubpage,
  COMPANION_SHORTCUT_APPS,
  inheritFinderOpenBehaviorForCard,
  setFinderOpenBehavior,
  createCompanionShortcutSubpage,
  createSafariShortcutSubpage,
  createCodexShortcutSubpage,
  codexShortcutPresetCards,
  createSlackShortcutSubpage,
  slackShortcutPresetCards,
  normalizeCompanionAppShortcutOptions,
  safariShortcutPresetCards,
  setCompanionAppShortcutFolderEnabled,
  setCompanionShortcutTabs,
  syncCompanionShortcutSubpage,
} from "../../src/webserver/application/companion_shortcut_folder";
import { cardTransferOwnsSubpage } from "../../src/webserver/model/card_transfer";
import {
  companionCardDefaultIcon,
  companionCardModeOptions,
  companionCardModeValid,
} from "../../src/webserver/model/companion_card";
import { emptyCardConfig } from "../../src/webserver/model/card";
import { configOptionEnabled, configOptionValue } from "../../src/webserver/model/config_primitives";

function shortcutEvent(overrides: Partial<KeyboardEvent>): Pick<KeyboardEvent,
  "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey"> {
  return {
    code: "KeyA",
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    ...overrides,
  };
}

export function runCompanionShortcutFeatureTests(): void {
  const finder = { ...emptyCardConfig("companion"), entity: "com.apple.finder", options: "app_shortcuts,app_shortcuts_auto_switch" };
  if (!companionAppShortcutFolderEnabled(finder) || !cardTransferOwnsSubpage(finder)) {
    throw new Error("Finder must own an optional app subpage");
  }
  const finderPage = createCompanionShortcutSubpage(finder.entity);
  if (finderPage.buttons.length || finderPage.order.join() !== "B") {
    throw new Error("Finder should start with an empty editable folder page");
  }
  if (companionShortcutFolderAppLabel("com.adobe.PremierePro.25") !== "Adobe Premiere Pro" ||
      companionShortcutTabDefinitions("com.adobe.PremierePro.25").length <= 64 ||
      companionShortcutFolderAppLabel("com.adobe.PremierePro.beta") !== "") {
    throw new Error("Premiere Pro app versions must match only numeric bundle ID suffixes");
  }
  if (companionShortcutTabsForCapacity(["0", "1", "2", "3"], 3).join() !== "0,1" ||
      companionShortcutTabsForCapacity(["0"], 1).length !== 0) {
    throw new Error("Shortcut defaults must leave one subpage slot for Back");
  }
  const inheritedFolder = { ...emptyCardConfig("companion"), entity: "folder.projects" };
  if (!inheritFinderOpenBehaviorForCard(inheritedFolder, "same_window") ||
      configOptionValue(inheritedFolder.options, "finder_open_behavior") !== "same_window" ||
      configOptionEnabled(inheritedFolder.options, "finder_open_override")) {
    throw new Error("New folder cards must persist the Finder subpage behavior when inheriting it");
  }
  const overriddenFolder = { ...emptyCardConfig("companion"), entity: "folder.archive" };
  setFinderOpenBehavior(overriddenFolder, "new_window", true);
  if (inheritFinderOpenBehaviorForCard(overriddenFolder, "same_window") ||
      configOptionValue(overriddenFolder.options, "finder_open_behavior") !== "new_window" ||
      !configOptionEnabled(overriddenFolder.options, "finder_open_override")) {
    throw new Error("Inherited Finder behavior must preserve a folder card's explicit override");
  }
  finderPage.buttons.push({ ...emptyCardConfig("companion"), entity: "folder.projects", label: "Projects" });
  finderPage.order.push("1");
  const restoredPage = JSON.parse(JSON.stringify(finderPage));
  syncCompanionShortcutSubpage(finder.entity, [], restoredPage);
  if (restoredPage.buttons[0]?.entity !== "folder.projects" || restoredPage.order.join() !== "B,1") {
    throw new Error("Saving Finder settings must preserve configured directory cards");
  }
  const folderTiles = [{ id: "folder.projects", label: "Projects renamed" }, { id: "folder.downloads", label: "Downloads" }];
  const buildFinderGrid = (page: any) => Object.assign(page, buildSubpageGrid(page, 9, 3));
  const untouched = JSON.stringify(restoredPage);
  const pinned = syncFinderFolderSelection(restoredPage, folderTiles,
    ["folder.projects", "folder.downloads"], 9, buildFinderGrid);
  if (!pinned || pinned.buttons.length !== 2 || pinned.buttons[0].label !== "Projects" ||
      finderFolderTabs(pinned).join() !== "folder.projects,folder.downloads" || JSON.stringify(restoredPage) !== untouched) {
    throw new Error("Pinning one live folder must preserve the saved layout and labels until the edit is saved");
  }
  const reorderedPin = syncFinderFolderSelection(restoredPage, folderTiles,
    ["folder.downloads", "folder.projects"], 9, buildFinderGrid);
  if (!reorderedPin || finderFolderTabs(reorderedPin).join() !== "folder.downloads,folder.projects") {
    throw new Error("A new pin moved above an existing folder must keep the chosen order");
  }
  const empty = createCompanionShortcutSubpage("com.apple.finder");
  if (syncFinderFolderSelection(empty, folderTiles, folderTiles.map(folder => folder.id), 2, buildFinderGrid)) {
    throw new Error("Pinning folders must reserve Back and respect display capacity");
  }
  const unpinned = syncFinderFolderSelection(pinned, folderTiles, ["folder.downloads"], 9, buildFinderGrid);
  if (!unpinned || finderFolderTabs(unpinned).join() !== "folder.downloads" || unpinned.grid[2] !== pinned.grid[2]) {
    throw new Error("Unpinning a folder must leave other saved tiles in place");
  }
  const reconnected = syncFinderFolderSelection(unpinned, [], ["folder.downloads"], 9, buildFinderGrid);
  if (!reconnected || finderFolderTabs(reconnected).join() !== "folder.downloads") {
    throw new Error("Pinned folders must survive loss of the approved catalogue");
  }
  const restored = syncFinderFolderSelection(unpinned, folderTiles, ["folder.downloads", "folder.projects"], 9, buildFinderGrid);
  if (restored.buttons[0].label !== "Projects" || finderFolderTabs(restored).length !== 2) {
    throw new Error("Repinning a folder should recover its saved label");
  }
  const previousAthena = "com.apple.Safari.WebApp.27234284-164C-41C9-97DD-7189CD41B456";
  const replacementAthena = "com.apple.Safari.WebApp.0B4CC478-908F-49C5-B3B9-45EED7371A3A";
  const athenaTemplate = COMPANION_SHORTCUT_APPS.find(app => app.appId === "io.github.jtenniswood.athena");
  if (!athenaTemplate) throw new Error("Expected the offered Athena template");
  const savedAthena = { order: ["B", "", "1"], buttons: [{
    ...emptyCardConfig("companion"), entity: "shortcut.control+command+n",
    label: "My New Chat", options: "app_shortcut_preset=" + previousAthena + ":100",
  }] };
  if (reconnectAthenaShortcutSubpage(savedAthena, previousAthena, replacementAthena)) {
    throw new Error("A missing replacement must leave saved Athena cards untouched");
  }
  COMPANION_SHORTCUT_APPS.push({ ...athenaTemplate, appId: replacementAthena });
  try {
    const reconnected = reconnectAthenaShortcutSubpage(savedAthena, previousAthena, replacementAthena);
    if (!reconnected || reconnected.order.join() !== "B,,1" || reconnected.buttons[0]?.label !== "My New Chat" ||
        configOptionValue(reconnected.buttons[0].options, "app_shortcut_preset") !== replacementAthena + ":100" ||
        reconnectAthenaShortcutSubpage(savedAthena, "com.apple.finder", replacementAthena)) {
      throw new Error("Choosing a replacement for the original Athena card should preserve its saved layout");
    }
    const fullAthena = { order: ["B", "1", "2"], buttons: [...savedAthena.buttons, {
      ...emptyCardConfig("companion"), entity: "shortcut.command+shift+f",
      label: "Search Chats", options: "app_shortcut_preset=" + previousAthena + ":101",
    }] };
    const fullReconnected = reconnectAthenaShortcutSubpage(fullAthena, previousAthena, replacementAthena);
    if (!fullReconnected || !companionShortcutTabsFitSubpage(replacementAthena, ["101"], fullReconnected, 3) ||
        companionShortcutTabsFitSubpage(replacementAthena, ["101"], fullAthena, 3)) {
      throw new Error("Capacity checks must use the reconnected page when a full Athena subpage is edited");
    }
    const updated = syncCompanionShortcutSubpage(replacementAthena, ["101"], reconnected);
    if (companionShortcutTabsFromSubpage(replacementAthena, updated).join() !== "101") {
      throw new Error("Shortcut selection edits in the same save must apply to the reconnected page");
    }
  } finally {
    COMPANION_SHORTCUT_APPS.pop();
  }
  const companionModes = companionCardModeOptions();
  if (companionModes.map(([mode]) => mode).join() !== "app,shortcut,url,folder,obs,obs_mic,obs_studio,obs_take,obs_transition,obs_status,obs_replay,obs_replay_buffer,obs_output,obs_brb,apple_shortcut,stats,system,window" ||
      !companionCardModeValid("window") || companionCardModeValid("webapp") || companionCardModeValid("home_assistant") ||
      companionCardDefaultIcon("shortcut") !== "Keyboard") {
    throw new Error("Companion card modes must come from the generated product contract");
  }
  const appleShortcutID = "appleshortcut.00000000-0000-0000-0000-000000000001";
  const appleShortcutCard = { ...emptyCardConfig("companion"), entity: appleShortcutID, label: "Start Design Session" };
  const appleShortcutModel = decodeCompanionCard(appleShortcutCard);
  if (appleShortcutModel.mode !== "apple_shortcut" || appleShortcutModel.actionId !== appleShortcutID ||
      encodeCompanionCard(appleShortcutModel, appleShortcutCard).entity !== appleShortcutID ||
      companionApplicationActions([{ id: appleShortcutID, label: "Start Design Session" }]).length !== 0) {
    throw new Error("Apple Shortcut cards must preserve their ID offline and stay separate from app launch cards");
  }
  if (decodeCompanionCard({ ...emptyCardConfig("companion"), entity: "system.default_browser", sensor: "url.https%3A%2F%2Fexample.com" }).mode !== "url") {
    throw new Error("Mac screen actions must not hide the URL editor for default-browser cards");
  }
  for (const entity of ["system.brightness_up", "system.brightness_down"]) {
    const card = { ...emptyCardConfig("companion"), entity };
    normalizeCompanionCard(card);
    if (decodeCompanionCard(card).mode !== "system" || companionAppIconEnabled(card)) {
      throw new Error("Mac screen buttons must survive normalization without application artwork");
    }
  }
  if (companionSliderMode({ entity: "display.brightness" }) !== "display_brightness" ||
      companionSliderIcon("Microphone", "mac_input", "display_brightness") !== "Weather Sunny" ||
      companionSliderIcon("Palette", "display_brightness", "mac_input") !== "Palette") {
    throw new Error("Mac brightness sliders must use the correct mode and preserve custom icons");
  }
  const storageCard = { ...emptyCardConfig("companion"), entity: "stat.storage_free:external-volume" };
  const legacyOBSStatus = { ...emptyCardConfig("companion"), entity: "obs.status.record",
    options: "obs_confirm=none,card_off_color=123456" };
  normalizeCompanionCard(legacyOBSStatus);
  if (legacyOBSStatus.entity !== "obs.output.record" || legacyOBSStatus.options !== "card_off_color=123456") {
    throw new Error("A read-only OBS status must become a control with default confirmations and saved colours");
  }
  normalizeCompanionCard(storageCard);
  if (decodeCompanionCard(storageCard).mode !== "stats" || companionMetricDisplayMode(storageCard) !== "free" ||
      storageCard.entity !== "stat.storage_free:external-volume") throw new Error("Selected storage device must survive normalization");

  const typedCard = decodeCompanionCard(emptyCardConfig("companion"), "app");
  if (typedCard.mode !== "app" || typedCard.applicationId !== "") {
    throw new Error("Companion cards must have a typed in-memory model without changing saved config");
  }
  for (const entity of ["com.example.Offline", "shortcut.command+a", "folder.saved-id", "media.play_pause", "window.left", "stat.memory_free", "stat.storage:external-volume", "stat.storage_free:external-volume"]) {
    const saved = { ...emptyCardConfig("companion"), entity, label: "Keep", options: "future_option=keep", precision: "2", unit: "%" };
    if (JSON.stringify(encodeCompanionCard(decodeCompanionCard(saved), saved)) !== JSON.stringify(saved)) {
      throw new Error("Companion variants must round-trip offline cards and unknown options");
    }
  }
  if (normalizeSubpageKind("companion_stat") !== "companion_stat") {
    throw new Error("Legacy Companion Stat subpages must remain readable");
  }
  if (subpageKindOptions("home_assistant").some((option: any) => option[0] === "companion_stat") ||
      JSON.stringify(subpageKindOptions("mac_companion")) !== JSON.stringify([["", "Folder"]])) {
    throw new Error("Home Assistant and Companion subpage type options must remain separate");
  }
  if (normalizeSubpageConnector("mac_companion") !== "mac_companion" ||
      subpageConnector({ options: "subpage_connector=mac_companion" }) !== "mac_companion" ||
      normalizeSubpageOptions("subpage_connector=mac_companion", "", "") !== "subpage_connector=mac_companion") {
    throw new Error("Companion subpages must retain their connector marker");
  }
  if (companionCardMode({ entity: "stat.cpu", sensor: "" }) !== "stats") {
    throw new Error("Processor statistics must be grouped under the Stats Companion subtype");
  }
  const safariFolderCard = {
    type: "companion", entity: "com.apple.Safari", options: "", sensor: "", icon: "Monitor",
  };
  setCompanionAppShortcutFolderEnabled(safariFolderCard, true);
  if (!companionAppShortcutFolderEnabled(safariFolderCard) || safariFolderCard.options !== "app_shortcuts") {
    throw new Error("Safari launch cards must retain the shortcut-folder option");
  }
  safariFolderCard.options = "app_shortcuts,app_shortcuts_auto_switch";
  if (normalizeCompanionAppShortcutOptions(safariFolderCard) !== "app_shortcuts") {
    throw new Error("Legacy auto-switch settings must normalize to always-open app subpages");
  }
  safariFolderCard.options = "app_shortcuts,app_shortcuts_auto_switch";
  setCompanionAppShortcutFolderEnabled(safariFolderCard, false);
  if (companionAppShortcutFolderEnabled(safariFolderCard) || String(safariFolderCard.options) !== "") {
    throw new Error("Disabling app subpages must clear the subpage option");
  }
  setCompanionAppShortcutFolderEnabled(safariFolderCard, true);
  if (companionShortcutFolderEditorAvailable(safariFolderCard, { ...safariFolderCard, options: "" })) {
    throw new Error("The Safari shortcut editor must wait until the folder option is saved");
  }
  if (!companionShortcutFolderEditorAvailable(safariFolderCard, { ...safariFolderCard })) {
    throw new Error("Saved Safari app subpages must expose their editor");
  }
  if (!companionShortcutSelectionMatchesSavedParent(
      safariFolderCard, { ...safariFolderCard, options: "" })) {
    throw new Error("Re-enabled app subpages must restore their retained shortcut selection");
  }
  if (companionShortcutSelectionMatchesSavedParent(
      { ...safariFolderCard, entity: CODEX_BUNDLE_ID }, safariFolderCard)) {
    throw new Error("Switching apps must not inherit the previous app's shortcut selection");
  }
  const safariUrlFolderCard = {
    ...safariFolderCard,
    sensor: "url.https%3A%2F%2Fexample.com",
    options: "app_shortcuts",
  };
  if (normalizeCompanionAppShortcutOptions(safariUrlFolderCard) !== "" ||
      companionAppShortcutFolderEnabled(safariUrlFolderCard)) {
    throw new Error("Safari Open URL cards must not retain the shortcut-folder option");
  }
  const chromeFolderCard = {
    type: "companion", entity: "com.example.UnknownApp", options: "app_shortcuts",
  };
  if (normalizeCompanionAppShortcutOptions(chromeFolderCard) !== "app_shortcuts" ||
      companionAppShortcutFolderEnabled(chromeFolderCard)) {
    throw new Error("Unknown app options must stay dormant until its remote definition is loaded");
  }
  for (const entity of ["com.example.FutureEditor"]) {
    const remotelyDefinedCard = {
      type: "companion", entity, options: "app_shortcuts,app_shortcuts_tabs=0|1",
    };
    if (normalizeCompanionAppShortcutOptions(remotelyDefinedCard) !== remotelyDefinedCard.options) {
      throw new Error("Initial config parsing must preserve options for a remotely defined app");
    }
  }
  const legacyAutoSwitchCard = {
    ...safariFolderCard,
    options: "app_shortcuts,app_shortcuts_auto_switch",
  };
  if (normalizeCompanionAppShortcutOptions(legacyAutoSwitchCard) !== "app_shortcuts") {
    throw new Error("Legacy auto-switch settings must be removed while preserving the app subpage");
  }
  const codexFolderCard = {
    type: "companion", entity: CODEX_BUNDLE_ID, options: "",
  };
  setCompanionAppShortcutFolderEnabled(codexFolderCard, true);
  if (!companionAppShortcutFolderEnabled(codexFolderCard) ||
      normalizeCompanionAppShortcutOptions(codexFolderCard) !== "app_shortcuts") {
    throw new Error("Codex launch cards must support app subpages");
  }
  const codexUrlFolderCard = { ...codexFolderCard, sensor: "url.https%3A%2F%2Fexample.com" };
  if (normalizeCompanionAppShortcutOptions(codexUrlFolderCard) !== "" ||
      companionAppShortcutFolderEnabled(codexUrlFolderCard)) {
    throw new Error("Codex Open URL cards must not retain the shortcut-folder option");
  }
  const safariPreset = safariShortcutPresetCards();
  const expectedSafariShortcuts = [
    "shortcut.command+keybracketleft",
    "shortcut.command+keybracketright",
    "shortcut.command+r",
    "shortcut.command+t",
    "shortcut.command+w",
    "shortcut.command+f",
    "shortcut.command+l",
    "shortcut.command+shift+keybackslash",
    "shortcut.control+tab",
    "shortcut.control+shift+tab",
    "shortcut.option+tab",
    "shortcut.command+p",
    "shortcut.command+c",
    "shortcut.command+v",
    "shortcut.command+shift+h",
    "shortcut.command+keycomma",
    "shortcut.command+shift+keyequal",
    "shortcut.command+keyminus",
    "shortcut.command+keybackquote",
    "shortcut.command+shift+r",
    "shortcut.tab",
    "shortcut.escape",
  ];
  if (safariPreset.slice(0, expectedSafariShortcuts.length).map((card) => card.entity).join("|") !== expectedSafariShortcuts.join("|")) {
    throw new Error("Safari shortcut defaults changed");
  }
  if (!safariPreset.every((card) => card.type === "companion" && companionShortcutActionIdValid(card.entity))) {
    throw new Error("Safari presets must contain only Companion keyboard shortcuts");
  }
  if (!safariPreset.slice(0, expectedSafariShortcuts.length).every((card, index) =>
      card.options.includes("app_shortcut_preset=com.apple.Safari%3A" + index))) {
    throw new Error("Generated shortcuts must keep a stable preset identity");
  }
  const codexPreset = codexShortcutPresetCards();
  const expectedCodexShortcuts = [
    ["Chat Bar / Mini", "option+space"],
    ["New Chat", "command+n"],
    ["Quick Chat", "command+option+n"],
    ["Temporary Chat", "command+shift+n"],
    ["Find Text", "command+f"],
    ["Next Match", "command+g"],
    ["Previous Match", "command+shift+g"],
    ["Next Tab", "control+tab"],
    ["Previous Tab", "control+shift+tab"],
    ...[1, 2, 3, 4, 5, 6].map(slot => [`Recent Chat ${slot}`, `command+option+${slot}`]),
    ["Archive Chat", "command+shift+a"],
    ["Mark Unread", "command+shift+u"],
    ["Toggle Pin", "command+option+p"],
    ["Rename Chat", "command+option+r"],
    ["Copy Chat Link", "command+option+l"],
    ["Choose Model", "control+shift+m"],
    ["Voice Chat", "control+shift+v"],
    ["Toggle Sidebar", "command+b"],
    ["Toggle Sidebar", "command+shift+s"],
    ["Command Menu", "command+k"],
    ["Command Menu", "command+shift+p"],
    ["Settings", "command+keycomma"],
    ["Keyboard Shortcuts", "command+keyslash"],
    ["Restore Last Prompt", "scoped.up"],
  ].map(([label, keys]) => [label, "shortcut." + keys]);
  const actualCodexShortcuts = codexPreset.map(card => [card.label, card.entity]);
  if (JSON.stringify(actualCodexShortcuts) !== JSON.stringify(expectedCodexShortcuts)) {
    throw new Error("ChatGPT Desktop presets should match the curated shortcut list");
  }
  if (!codexPreset.every(card => card.type === "companion" && companionShortcutActionIdValid(card.entity))) {
    throw new Error("ChatGPT Desktop presets must contain only Companion keyboard shortcuts");
  }
  const slackFolderCard = {
    type: "companion", entity: SLACK_BUNDLE_ID, options: "",
  };
  setCompanionAppShortcutFolderEnabled(slackFolderCard, true);
  if (!companionAppShortcutFolderEnabled(slackFolderCard) ||
      normalizeCompanionAppShortcutOptions(slackFolderCard) !== "app_shortcuts") {
    throw new Error("Slack launch cards must support app subpages");
  }
  const slackPreset = slackShortcutPresetCards();
  const expectedSlackShortcuts = [
    "shortcut.command+n",
    "shortcut.command+g",
    "shortcut.command+shift+k",
    "shortcut.command+j",
    "shortcut.command+shift+a",
    "shortcut.command+f",
    "shortcut.command+keyslash",
    "shortcut.option+shift+up",
    "shortcut.option+shift+down",
    "shortcut.command+k",
  ];
  if (slackPreset.slice(0, expectedSlackShortcuts.length).map((card) => card.entity).join("|") !== expectedSlackShortcuts.join("|")) {
    throw new Error("Slack starter presets changed");
  }
  if (!slackPreset.every((card) => card.type === "companion" && companionShortcutActionIdValid(card.entity))) {
    throw new Error("Slack presets must contain only Companion keyboard shortcuts");
  }
  if (slackPreset[0]?.icon !== "Chat Plus") {
    throw new Error("The Slack New Message preset should use the compose icon");
  }
  const expectedSlackLabels = [
    "New Message", "Search", "Browse DMs", "Jump Unread", "All Unread",
    "Search chat", "Shortcuts", "Previous Unread", "Next Unread", "Quick Switch",
  ];
  if (slackPreset.slice(0, expectedSlackLabels.length).map((card) => card.label).join("|") !== expectedSlackLabels.join("|")) {
    throw new Error("Slack shortcut labels should stay short");
  }
  if (companionShortcutActionIdValid("shortcut.") ||
      companionShortcutActionIdValid("shortcut.shift+a") ||
      companionShortcutActionIdValid("shortcut.command+command+a")) {
    throw new Error("Incomplete or invalid shortcuts must not be accepted in Safari app subpages");
  }
  for (const app of ["com.apple.Safari", CODEX_BUNDLE_ID, SLACK_BUNDLE_ID]) {
    if (!cardTransferOwnsSubpage({
      type: "companion", entity: app, sensor: "", options: "app_shortcuts",
    })) {
      throw new Error("Companion app subpages must remain transferable for every supported app");
    }
  }
  const safariSubpage = createSafariShortcutSubpage();
  const expectedSafariOrder = ["B", ...expectedSafariShortcuts.slice(0, 8).map((_shortcut, index) => String(index + 1))];
  if (safariSubpage.backLabel !== "Back" || safariSubpage.order.join("|") !== expectedSafariOrder.join("|")) {
    throw new Error("Safari app subpage layout changed");
  }
  setCompanionShortcutTabs(safariFolderCard, ["3", "0"]);
  if (companionShortcutTabs(safariFolderCard).join("|") !== "3|0" ||
      !String(safariFolderCard.options).includes("app_shortcuts_tabs=3%7C0")) {
    throw new Error("App subpage shortcut choices must retain their enabled order");
  }
  const selectedSafariSubpage = createSafariShortcutSubpage();
  syncCompanionShortcutSubpage(SAFARI_BUNDLE_ID, ["0", "1", "2", "3", "4"], selectedSafariSubpage);
  selectedSafariSubpage.order = ["B", "1", "2", "3", "4", "5"];
  selectedSafariSubpage.buttons[0].label = "Previous";
  selectedSafariSubpage.buttons.push({
    ...selectedSafariSubpage.buttons[0], entity: "shortcut.command+l", label: "Custom",
  });
  selectedSafariSubpage.order.push("6");
  syncCompanionShortcutSubpage(SAFARI_BUNDLE_ID, ["3", "0"], selectedSafariSubpage);
  if (selectedSafariSubpage.buttons.map((card: any) => card.label).join("|") !== "New Tab|Previous|Custom" ||
      selectedSafariSubpage.order.join("|") !== "B|1|2||||3" ||
      companionShortcutTabsFromSubpage(SAFARI_BUNDLE_ID, selectedSafariSubpage).join("|") !== "3|0") {
    throw new Error("Changing shortcut choices must preserve custom cards and edited preset cards: " +
      JSON.stringify(selectedSafariSubpage));
  }
  const customizedSafariSubpage = createSafariShortcutSubpage();
  customizedSafariSubpage.buttons[0].entity = "shortcut.command+left";
  customizedSafariSubpage.order = ["1", "", "B", "2w", "3", "4", "5"];
  syncCompanionShortcutSubpage(SAFARI_BUNDLE_ID, ["1", "0"], customizedSafariSubpage);
  if (customizedSafariSubpage.buttons.map((card: any) => card.entity).join("|") !==
      "shortcut.command+keybracketright|shortcut.command+left" ||
      customizedSafariSubpage.order.join("|") !== "1w||B|2|||" ||
      companionShortcutTabsFromSubpage(SAFARI_BUNDLE_ID, customizedSafariSubpage).join("|") !== "1|0") {
    throw new Error("Shortcut identity, size, Back position, and empty cells must survive reordering");
  }
  syncCompanionShortcutSubpage(SAFARI_BUNDLE_ID, ["1"], customizedSafariSubpage);
  syncCompanionShortcutSubpage(SAFARI_BUNDLE_ID, ["1", "0"], customizedSafariSubpage);
  if (customizedSafariSubpage.buttons.filter((card: any) =>
      card.options.includes("app_shortcut_preset=com.apple.Safari%3A0")).length !== 1 ||
      customizedSafariSubpage.buttons.some((card: any) => card.entity === "shortcut.command+left") ||
      customizedSafariSubpage.order.length !== 7 || customizedSafariSubpage.order[1] !== "2") {
    throw new Error("Turning an edited shortcut off and on must not create a duplicate preset");
  }
  const crossAppSubpage = createSafariShortcutSubpage();
  syncCompanionShortcutSubpage(SAFARI_BUNDLE_ID, ["0", "1", "2", "3", "4"], crossAppSubpage);
  crossAppSubpage.order = ["B", "1", "2", "3", "4", "5"];
  crossAppSubpage.buttons.push({
    ...codexPreset[0], entity: "shortcut.command+2", label: "Pasted Tab 2", icon: "Tab",
    options: "app_shortcut_preset=com.openai.codex%3A49",
  });
  crossAppSubpage.order.push("6");
  syncCompanionShortcutSubpage(SAFARI_BUNDLE_ID, ["0"], crossAppSubpage);
  if (!crossAppSubpage.buttons.some((card: any) =>
      card.options.includes("app_shortcut_preset=com.openai.codex%3A49") && card.label === "Pasted Tab 2") ||
      companionShortcutTabsFromSubpage(SAFARI_BUNDLE_ID, crossAppSubpage).join("|") !== "0") {
    throw new Error("Shortcut cards pasted from another app must remain custom content");
  }
  const duplicatedPresetSubpage = createSafariShortcutSubpage();
  syncCompanionShortcutSubpage(SAFARI_BUNDLE_ID, ["0", "1", "2", "3", "4"], duplicatedPresetSubpage);
  duplicatedPresetSubpage.order = ["B", "1", "2", "3", "4", "5"];
  duplicatedPresetSubpage.buttons.push({ ...duplicatedPresetSubpage.buttons[0], label: "Copied Back" });
  duplicatedPresetSubpage.order.push("6");
  syncCompanionShortcutSubpage(SAFARI_BUNDLE_ID, ["1", "2", "3", "4"], duplicatedPresetSubpage);
  if (!duplicatedPresetSubpage.buttons.some((card: any) =>
      card.label === "Copied Back" && card.options.includes("app_shortcut_preset=custom")) ||
      companionShortcutTabsFromSubpage(SAFARI_BUNDLE_ID, duplicatedPresetSubpage).includes("0")) {
    throw new Error("A duplicated preset must become a custom shortcut without re-enabling its source preset");
  }
  const movedSafari = createSafariShortcutSubpage();
  movedSafari.grid = [-2, 4, 3, 5, 0, 0, 0, 0, 0];
  if (companionShortcutTabsFromSubpage(SAFARI_BUNDLE_ID, movedSafari).join("|") !== "3|2|4") {
    throw new Error("App options must follow visible tile order and leave unplaced cards disabled");
  }
  movedSafari.grid = [];
  movedSafari.order = ["B", "5", "3"];
  if (companionShortcutTabsFromSubpage(SAFARI_BUNDLE_ID, movedSafari).join("|") !== "4|2") {
    throw new Error("Saved subpage order must determine app option enablement after reload");
  }
  const fullSafariSubpage = createSafariShortcutSubpage();
  syncCompanionShortcutSubpage(SAFARI_BUNDLE_ID, ["0", "1", "2", "3"], fullSafariSubpage);
  for (let index = 0; index < 4; index += 1) {
    fullSafariSubpage.buttons.push({
      ...safariPreset[0],
      entity: "shortcut.command+" + String(index),
      label: "Custom " + String(index),
      options: "",
    });
  }
  fullSafariSubpage.order = ["B", "1", "2", "3", "4", "5", "6", "7", "8"];
  if (companionShortcutTabsFitSubpage(
      SAFARI_BUNDLE_ID, ["0", "1", "2", "3", "4"], fullSafariSubpage, 9)) {
    throw new Error("A shortcut must not be enabled beyond the physical subpage grid");
  }
  setCompanionShortcutTabs(safariFolderCard, []);
  if (companionShortcutTabs(safariFolderCard).length !== 0 ||
      !String(safariFolderCard.options).includes("app_shortcuts_tabs=none")) {
    throw new Error("Users must be able to turn off every preset shortcut");
  }
  const codexSubpage = createCodexShortcutSubpage();
  const codexDefaults = [
    "shortcut.command+n", "shortcut.command+k", "shortcut.command+f", "shortcut.control+shift+m",
    "shortcut.command+b", "shortcut.control+shift+v", "shortcut.command+keyslash", "shortcut.command+option+l",
  ];
  if (codexSubpage.backLabel !== "Back" || codexSubpage.order.length !== codexDefaults.length + 1 ||
      codexSubpage.order[0] !== "B" ||
      codexSubpage.buttons.map((card: any) => card.entity).join("|") !== codexDefaults.join("|")) {
    throw new Error("Codex app subpage layout changed");
  }
  const savedApprove = {
    ...codexPreset[0], entity: "shortcut.command+enter", label: "Approve", icon: "Check",
    options: "app_shortcut_preset=com.openai.codex%3A1",
  };
  const existingCodexSubpage = { ...codexSubpage, buttons: [savedApprove], order: ["B", "1"] };
  syncCompanionShortcutSubpage(CODEX_BUNDLE_ID, ["7"], existingCodexSubpage, 9);
  if (existingCodexSubpage.buttons[0] !== savedApprove ||
      existingCodexSubpage.buttons[1]?.entity !== "shortcut.command+n") {
    throw new Error("Adding New Chat must preserve a previously saved Approve card");
  }
  const slackSubpage = createSlackShortcutSubpage();
  const slackDefaults = [
    "shortcut.command+k", "shortcut.command+g", "shortcut.command+n", "shortcut.command+shift+a",
    "shortcut.scoped.command+shift+space", "shortcut.scoped.command+shift+t", "shortcut.command+f",
    "shortcut.command+shift+k",
  ];
  if (slackSubpage.backLabel !== "Back" || slackSubpage.order.join("|") !== "B|1|2|3|4|5|6|7|8" ||
      slackSubpage.buttons.map((card: any) => card.entity).join("|") !== slackDefaults.join("|")) {
    throw new Error("Slack app subpage layout changed");
  }
  const ipCard: any = { type: "companion", entity: "stat.ip_address:en1", icon: "Auto" };
  normalizeCompanionCard(ipCard);
  if (ipCard.entity !== "stat.ip_address:en1" || ipCard.icon !== "Laptop" ||
      decodeCompanionCard(ipCard).mode !== "stats") {
    throw new Error("Mac IP cards must preserve their selected network device and use a laptop icon");
  }
  if (!companionCardIsMetric({ entity: "stat.memory" }) ||
      !companionCardIsMetric({ entity: "stat.memory_free" }) ||
      companionCardIsMetric({ entity: "sensor.memory_use" })) {
    throw new Error("Companion statistics must remain separate from Home Assistant sensors");
  }
  if (companionMetricDisplayMode({ entity: "stat.memory" }) !== "used" ||
      companionMetricDisplayMode({ entity: "stat.memory_free" }) !== "free" ||
      companionMetricDisplayMode({ entity: "stat.storage_free" }) !== "free") {
    throw new Error("Memory and storage statistics must retain their Used or Free display choice");
  }
  if (!companionMetricDescriptionEnabled({ entity: "stat.memory" }) ||
      companionMetricDescriptionEnabled({ entity: "stat.memory", options: "stat_labels_off" }) ||
      companionMetricDisplayLabel({ entity: "stat.memory", options: "stat_labels_off" }, "24", "%") !== "24%" ||
      companionMetricDisplayLabel({ entity: "stat.memory" }, "24", "%") !== "24% used" ||
      companionMetricDisplayMode({ entity: "stat.battery_used" }) !== "free" ||
      companionMetricDisplayLabel({ entity: "stat.battery_used" }, "31", "%") !== "31% used") {
    throw new Error("Companion statistic description toggle must control the used/free wording");
  }
  if (companionLabelPlaceholder({ entity: "stat.network_throughput" }) !== "e.g. Network") {
    throw new Error("Network throughput must use Network as its default label");
  }
  if (companionLabelPlaceholder({ entity: "folder." }) !== "e.g. Folder Name") {
    throw new Error("Open folder cards must use Folder Name as their empty label placeholder");
  }
  if (JSON.stringify(COMPANION_STATS_OPTIONS) !== JSON.stringify([
    ["battery", "Battery"],
    ["ip_address", "IP address"],
    ["memory_usage", "Memory"],
    ["network_throughput", "Network"],
    ["processor", "Processor"],
    ["storage", "Storage"],
  ])) {
    throw new Error("Companion statistic choices must use concise alphabetical labels");
  }
  if (companionLabelPlaceholder({ entity: "stat.cpu" }) !== "e.g. Processor" ||
      companionLabelPlaceholder({ entity: "com.apple.Safari" }) !== "e.g. Safari or Select all") {
    throw new Error("Companion cards must use one mode-appropriate label field");
  }
  if (companionMetricPreviewValue("0", 0.4) !== "42" ||
      companionMetricPreviewValue("1", 0.4) !== "42.0" ||
      companionMetricPreviewValue("2", 0.4) !== "42.00" ||
      companionMetricPreviewValue("0", 0.1) === companionMetricPreviewValue("0", 0.9)) {
    throw new Error("Companion statistic previews must randomize while matching the selected precision");
  }
  const generatedMetricCard: any = { entity: "stat.cpu", label: "", icon: "Auto" };
  normalizeCompanionCard(generatedMetricCard);
  if (generatedMetricCard.label !== "" || generatedMetricCard.precision !== "0") {
    throw new Error("Companion statistics must leave generated labels empty and use whole-number precision");
  }
  const customMetricCard = {
    entity: "stat.memory", label: "Mac RAM", icon: "Auto", precision: "1",
  };
  normalizeCompanionCard(customMetricCard);
  if (customMetricCard.label !== "Mac RAM" || customMetricCard.precision !== "1") {
    throw new Error("Companion statistics must preserve custom labels and precision");
  }
  const networkCard: any = { entity: "stat.network_throughput", label: "", icon: "Auto" };
  normalizeCompanionCard(networkCard);
  if (networkCard.label !== "" || networkCard.unit !== "MB/s") {
    throw new Error("Network throughput must use its rate label and unit");
  }
  const legacyNetworkCard: any = { entity: "stat.network_throughput", unit: "KB/s" };
  normalizeCompanionCard(legacyNetworkCard);
  if (legacyNetworkCard.unit !== "MB/s") {
    throw new Error("Network throughput cards must migrate to MB/s");
  }
  if (companionCardMode({ entity: "media.thirdparty.app", sensor: "" }) !== "app") {
    throw new Error("Installed apps beginning with media. must remain app actions");
  }
  const emptyFolderEntity = companionEntityForMode("folder");
  if (emptyFolderEntity !== "folder." ||
      companionCardMode({ entity: emptyFolderEntity, sensor: "" }) !== "folder") {
    throw new Error("Open folder must retain its subtype while waiting for a folder selection");
  }
  if (companionEntityForMode("stats") !== "stat.cpu" ||
      companionEntityForMode("processor") !== "stat.cpu" ||
      companionEntityForMode("memory_usage") !== "stat.memory" ||
      companionEntityForMode("network_throughput") !== "stat.network_throughput") {
    throw new Error("System statistic subtypes must select their Companion metric entities");
  }
  if (companionSubtypeDefaultIcon("url") !== "Web" ||
      companionSubtypeDefaultIcon("folder") !== "Folder Outline" ||
      companionSubtypeDefaultIcon("stats") !== "Gauge" ||
      companionSubtypeDefaultIcon("shortcut") !== "Keyboard") {
    throw new Error("Companion subtypes must use their requested default icons");
  }
  if (companionSubtypeIcon("Keyboard", "shortcut", "url") !== "Web") {
    throw new Error("Changing Companion subtypes must refresh a generated default icon");
  }
  if (companionSubtypeIcon("Star", "shortcut", "url") !== "Star") {
    throw new Error("Changing Companion subtypes must preserve a custom icon");
  }
  const folderAction = "folder.00000000-0000-0000-0000-000000000001";
  if (companionCardMode({ entity: folderAction, sensor: "" }) !== "folder" ||
      companionCardMode({ entity: "com.apple.finder", sensor: "" }) !== "app") {
    throw new Error("Folder actions must use the folder subtype and Finder must use the app subtype");
  }
  const appIconCard: any = { entity: "com.apple.finder", sensor: "", options: "" };
  normalizeCompanionCard(appIconCard);
  if (!companionAppIconEnabled(appIconCard)) {
    throw new Error("Companion app cards must default to the enabled app icon");
  }
  appIconCard.options = "custom_icon";
  normalizeCompanionCard(appIconCard);
  if (!companionAppIconEnabled(appIconCard) || appIconCard.options.includes("custom_icon")) {
    throw new Error("Legacy custom-icon settings must normalize to the Mac app icon");
  }
  appIconCard.entity = "com.google.Chrome";
  appIconCard.options = normalizeCompanionAppOptions(appIconCard);
  if (!companionAppIconEnabled(appIconCard) || appIconCard.options.includes("custom_icon")) {
    throw new Error("Changing apps must continue using the Mac app icon");
  }
  const catalogue = [
    { id: "com.apple.Safari", label: "Safari" },
    { id: "com.google.Chrome", label: "Google Chrome" },
    { id: "com.apple.finder", label: "Finder" },
    { id: folderAction, label: "Projects" },
    { id: "folder.00000000-0000-0000-0000-000000000002", label: "Archive" },
    { id: "media.play_pause", label: "Media Play/Pause" },
  ];
  if (companionApplicationActions(catalogue).map((action) => action.id).join() !== "com.apple.finder,com.google.Chrome,com.apple.Safari") {
    throw new Error("Finder must appear in the alphabetized application list without folder actions");
  }
  if (!companionApplicationActionIdValid(catalogue, "com.apple.Safari") ||
      !companionApplicationActionIdValid(catalogue, "com.apple.finder") ||
      companionApplicationActionIdValid([], "com.apple.Safari")) {
    throw new Error("Companion app selections require an available application action");
  }
  if (companionFolderActions(catalogue).map((action) => action.label).join() !== "Archive,Projects") {
    throw new Error("Approved folders must appear alphabetically in the folder list");
  }
  if (companionSliderMode({ entity: COMPANION_OUTPUT_VOLUME_ID }) !== "mac_output") {
    throw new Error("Output volume must be available as a Slider control");
  }
  if (companionSliderMode({ entity: COMPANION_INPUT_VOLUME_ID }) !== "mac_input") {
    throw new Error("Input volume must be available as a Slider control");
  }
  if (companionSliderMode({ entity: "light.office" }) !== "home_assistant") {
    throw new Error("Existing Home Assistant sliders must remain unchanged");
  }
  if (companionSliderIcon("Volume High", "mac_output", "mac_input") !== "Microphone") {
    throw new Error("Changing volume controls must refresh generated slider icons");
  }
  if (companionSliderIcon("Palette", "mac_output", "mac_input") !== "Palette") {
    throw new Error("Changing volume controls must preserve custom slider icons");
  }
  if (companionSliderIcon("Microphone", "mac_input", "home_assistant") !== "Auto") {
    throw new Error("Leaving a volume control must clear its generated slider icon");
  }
  if (companionAppLabel("", "", "Safari") !== "Safari") {
    throw new Error("Selecting a Companion app must prefill an empty card label");
  }
  if (companionAppLabel("Safari", "Safari", "Google Chrome") !== "Google Chrome") {
    throw new Error("Changing a Companion app must refresh its generated label");
  }
  if (companionAppLabel("Work browser", "Safari", "Google Chrome") !== "Work browser") {
    throw new Error("Changing a Companion app must preserve a custom card label");
  }
  if (companionGeneratedIcon("Play Pause", "Play Pause", "Skip Next") !== "Skip Next") {
    throw new Error("Changing media actions must refresh a generated icon");
  }
  if (companionGeneratedIcon("Music", "Play Pause", "Skip Next") !== "Music") {
    throw new Error("Changing media actions must preserve a custom icon");
  }
  const metricCard = {
    entity: "stat.cpu", label: "Processor", icon: "Monitor", sensor: "ignored",
    unit: "", precision: "", options: "large_numbers,active_color,stat_labels_off", icon_on: "Auto",
  };
  normalizeCompanionCard(metricCard);
  if (metricCard.sensor !== "" || metricCard.unit !== "%" || metricCard.precision !== "0" ||
      metricCard.options !== "large_numbers,stat_labels_off") {
    throw new Error("Companion statistics must normalize their own sensor-style fields");
  }
  resetCompanionMetricPresentation(metricCard, "app");
  if (metricCard.label !== "" || String(metricCard.unit) !== "" || String(metricCard.precision) !== "" ||
      String(metricCard.options) !== "") {
    throw new Error("Leaving a generated statistic card must clear its generated presentation");
  }

  if (COMPANION_WINDOW_ACTIONS.length !== 33) {
    throw new Error("Companion window controls must expose the complete approved preset list");
  }
  const windowIds = new Set(COMPANION_WINDOW_ACTIONS.map((action) => action.id));
  const additionalWindowIds = [
    "window.top-left", "window.top-right", "window.bottom-left", "window.bottom-right",
    "window.arrange.quarters", "window.fullscreen.enter", "window.fullscreen.exit",
    "window.split.left", "window.split.right",
    "window.windows.snap-layouts", "window.windows.maximize",
    "window.windows.monitor-left", "window.windows.monitor-right", "window.windows.browser-fullscreen",
  ];
  if (windowIds.size !== COMPANION_WINDOW_ACTIONS.length || !windowIds.has("window.close")
      || !windowIds.has("window.arrange.bottom-quarters")
      || additionalWindowIds.some((id) => !windowIds.has(id))) {
    throw new Error("Companion window action identifiers must be unique and complete");
  }
  if (companionCardMode({ entity: "window.left", sensor: "" }) !== "window") {
    throw new Error("Window actions must restore as the Window controls subtype");
  }
  if (companionWindowActionLabel("window.center") !== "Centre"
      || companionWindowActionLabel("window.unknown") !== "") {
    throw new Error("Window actions must use allow-listed display labels");
  }
  const offlineSavedApp = "com.apple.Safari";
  if (!companionApplicationActionIdCanSave([], offlineSavedApp, offlineSavedApp)
      || companionApplicationActionIdCanSave([], "com.apple.TextEdit", offlineSavedApp)) {
    throw new Error("Offline app editing must preserve only the card's existing app identifier");
  }
  if (companionFolderActionIdCanSave([], "folder.", "folder.")) {
    throw new Error("An empty folder placeholder must not be saved as an unavailable folder");
  }
  const offlineSavedFolder = "folder.approved-documents";
  if (!companionFolderActionIdCanSave([], offlineSavedFolder, offlineSavedFolder)
      || companionFolderActionIdCanSave([], "folder.unapproved", offlineSavedFolder)) {
    throw new Error("Offline folder editing must preserve only the card's existing folder identifier");
  }
  if (companionAppLabel("Centre", "Centre", "Left") !== "Left"
      || companionAppLabel("Work layout", "Centre", "Left") !== "Work layout") {
    throw new Error("Window preset changes must update generated labels and preserve custom labels");
  }

  const selectAll = companionShortcutActionId(shortcutEvent({ metaKey: true }));
  if (selectAll !== "shortcut.command+a") throw new Error("Command-A shortcut encoding changed");
  if (formatCompanionShortcutActionId(selectAll) !== "⌘A") throw new Error("Command-A shortcut label changed");

  const previousTab = companionShortcutActionId(shortcutEvent({
    code: "Tab",
    ctrlKey: true,
    shiftKey: true,
  }));
  if (previousTab !== "shortcut.control+shift+tab") throw new Error("Control-Shift-Tab shortcut encoding changed");
  if (formatCompanionShortcutActionId(previousTab) !== "⌃⇧Tab") throw new Error("Control-Shift-Tab shortcut label changed");

  if (formatCompanionShortcutActionId(selectAll, true) !== "Ctrl+A" ||
      formatCompanionShortcutActionId("shortcut.scoped.control+shift+t", true) !== "Ctrl+Shift+T" ||
      formatCompanionShortcutActionId("shortcut.command+control+option+enter", true) !== "Ctrl+Alt+Enter" ||
      formatCompanionShortcutActionId("shortcut.control+delete", true) !== "Ctrl+Backspace") {
    throw new Error("Windows labels must reflect the delivered keys and preserve the legacy Command alias");
  }
  const windowsApp = { version: 1 as const, appId: "windows.abc123", label: "Browser", catalog: false, shortcuts: [] };
  COMPANION_SHORTCUT_APPS.push(windowsApp);
  try {
    const approvedApps = [
      { id: windowsApp.appId, label: windowsApp.label },
      { id: "com.google.Chrome", label: "Google Chrome" },
      { id: "com.example.NoShortcuts", label: "No Shortcuts" },
    ];
    if (companionShortcutCatalogApps({ windows: true, approvedApps }).map(app => app.appId).join() !== windowsApp.appId ||
        companionShortcutCatalogApps({ windows: false, approvedApps }).map(app => app.appId).join() !== "com.google.Chrome" ||
        companionShortcutCatalogApps({ windows: true }).length !== 0 ||
        companionShortcutCatalogApps({ windows: false, savedAppId: windowsApp.appId }).length !== 0 ||
        companionShortcutCatalogApps({ windows: true, savedAppId: "com.google.Chrome" }).length !== 0 ||
        !companionShortcutCatalogApps({ savedAppId: windowsApp.appId }).some(app => app.appId === windowsApp.appId)) {
      throw new Error("List only approved apps with presets for the paired platform and preserve saved cards");
    }
  } finally { COMPANION_SHORTCUT_APPS.pop(); }

  if (companionShortcutActionId(shortcutEvent({ shiftKey: true })) !== "") {
    throw new Error("Shift-only key presses must not become remote shortcuts");
  }
  if (companionShortcutActionId(shortcutEvent({ code: "AudioVolumeUp", metaKey: true })) !== "") {
    throw new Error("Unsupported keys must not become remote shortcuts");
  }

  const urlConfig = companionUrlConfig("https://example.com/dashboard?room=office");
  if (!urlConfig.startsWith("url.https%3A%2F%2Fexample.com%2Fdashboard")) {
    throw new Error("HTTPS Companion URLs must use the encoded URL card format");
  }
  if (companionUrlValue(urlConfig) !== "https://example.com/dashboard?room=office") {
    throw new Error("Companion URL card values must round-trip");
  }
  const bareUrl = "www.example.com:8443/dashboard?room=office#lights";
  if (companionUrlValue(companionUrlConfig(" " + bareUrl + " ")) !== "https://" + bareUrl) {
    throw new Error("Bare Companion URL domains must default to HTTPS and retain the port and path");
  }
  const httpUrl = "http://example.com/dashboard";
  if (companionUrlValue(companionUrlConfig(httpUrl)) !== httpUrl) {
    throw new Error("Companion URL cards must preserve an explicit HTTP scheme");
  }
  if (companionUrlConfig("/example.com") !== "") {
    throw new Error("Companion URL cards must reject relative paths");
  }
  if (companionUrlConfig("file:///Applications/Calculator.app") !== "") {
    throw new Error("Companion URL cards must reject non-web schemes");
  }
  if (companionUrlConfig("https://user:password@example.com") !== "") {
    throw new Error("Companion URL cards must reject embedded credentials");
  }
  if (companionUrlConfig("https://example.com/" + "a".repeat(200)) !== "") {
    throw new Error("Companion URL cards must stay within the main-grid storage limit");
  }
  const urlCard = { entity: "com.apple.Safari", sensor: urlConfig, icon: "Monitor", options: "" };
  normalizeCompanionCard(urlCard);
  if (urlCard.sensor !== urlConfig) throw new Error("Companion URL configuration must survive card normalization");
  if (urlCard.icon !== "Web") throw new Error("Existing URL cards must adopt the Web default icon");
  if (urlCard.options !== "") throw new Error("Existing URL cards must default to a new tab");
  const windowUrlCard = { ...urlCard, options: "url_open_behavior=new_window,app_shortcuts" };
  normalizeCompanionCard(windowUrlCard);
  if (windowUrlCard.options !== "url_open_behavior=new_window") {
    throw new Error("URL cards must retain their new-window setting and drop app subpage options");
  }
  const shortcutCard = { entity: "shortcut.command+a", sensor: "", icon: "Monitor" };
  normalizeCompanionCard(shortcutCard);
  if (shortcutCard.icon !== "Keyboard") {
    throw new Error("Existing shortcut cards must adopt the keyboard default icon");
  }
  const folderCard = { entity: folderAction, sensor: "", icon: "Folder" };
  normalizeCompanionCard(folderCard);
  if (folderCard.icon !== "Folder Outline") {
    throw new Error("Existing folder cards must adopt the Folder Outline default icon");
  }
  const statsCard = { entity: "stat.cpu", sensor: "", icon: "Monitor" };
  normalizeCompanionCard(statsCard);
  if (statsCard.icon !== "Gauge") throw new Error("Existing stats cards must adopt the Gauge default icon");

}
