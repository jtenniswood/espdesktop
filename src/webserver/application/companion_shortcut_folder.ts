import { cardContractDefaultConfig } from "../generated/card_contract";
import { preserveGeneratedCardExclusions } from "../model/generated_page_cards";
import { COMPANION_SHORTCUT_APPS as BUNDLED_SHORTCUT_APPS, SHORTCUT_CATALOGUE_STARTER_ONLY } from "../generated/app_shortcuts";
import { bundledExpandedShortcuts, SCOPED_SHORTCUT_PREFIX } from "./companion_shortcut_data";
import type { AppShortcutApplication } from "../generated/app_shortcuts";
export { SCOPED_SHORTCUT_PREFIX } from "./companion_shortcut_data";
export const COMPANION_SHORTCUT_APPS: AppShortcutApplication[] = [...BUNDLED_SHORTCUT_APPS];

function normalizeShortcutApplication(
    { extendedShortcuts, additionalShortcuts, claudeShortcuts, safariShortcuts, ...app }: AppShortcutApplication,
): AppShortcutApplication {
    if (app.appId === CODEX_BUNDLE_ID && !app.catalog && Array.isArray(additionalShortcuts)) {
        const additional = additionalShortcuts.filter((item) => {
            const action = COMPANION_SHORTCUT_PREFIX + item?.shortcut;
            return companionShortcutActionIdValid(action) && !isBooksExtendedShortcut(action) &&
                !isSafariUnmodifiedShortcut(action) && !isClaudeScopedShortcut(action);
        });
        return { ...app, shortcuts: [...app.shortcuts, ...additional] };
    }
    const safari = safariShortcuts ?? extendedShortcuts;
    if ((app.appId === SAFARI_BUNDLE_ID || app.appId === SAFARI_WEB_APP_TEMPLATE) && Array.isArray(safari)) {
        const extended = safari.filter((item) =>
            isSafariUnmodifiedShortcut(COMPANION_SHORTCUT_PREFIX + item?.shortcut));
        return { ...app, shortcuts: [...app.shortcuts, ...extended] };
    }
    if (app.appId === CLAUDE_DESKTOP_BUNDLE_ID && !app.catalog && Array.isArray(claudeShortcuts)) {
        const additional = claudeShortcuts.filter((item) => {
            const action = COMPANION_SHORTCUT_PREFIX + item?.shortcut;
            return companionShortcutActionIdValid(action) && !isBooksExtendedShortcut(action) &&
                !isSafariUnmodifiedShortcut(action) && action !== CHATGPT_CLEAR_UNREADS_ACTION;
        });
        return { ...app, shortcuts: [...app.shortcuts, ...additional] };
    }
    if (app.appId !== "com.apple.iBooksX" || app.catalog || !Array.isArray(extendedShortcuts)) return app;
    const extended = extendedShortcuts.filter((item) => isBooksExtendedShortcut(COMPANION_SHORTCUT_PREFIX + item?.shortcut));
    return { ...app, shortcuts: [...extended, ...app.shortcuts] };
}

const liveShortcutApps = new Map<string, AppShortcutApplication>();

export function applyCompanionShortcutApplication(app: AppShortcutApplication): boolean {
    const normalized = normalizeShortcutApplication(app);
    const moreShortcuts = normalized.moreShortcuts?.filter(validExpandedShortcut);
    const definition = { ...normalized, ...(moreShortcuts ? { moreShortcuts } : {}) };
    const previous = liveShortcutApps.get(app.appId);
    if (JSON.stringify(previous) === JSON.stringify(definition)) return false;
    liveShortcutApps.delete(app.appId);
    liveShortcutApps.set(app.appId, definition);
    if (liveShortcutApps.size > 8) liveShortcutApps.delete(liveShortcutApps.keys().next().value!);
    return true;
}

function validExpandedShortcut(item: NonNullable<AppShortcutApplication["moreShortcuts"]>[number]): boolean {
    return typeof item?.id === "string" && /^(0|[1-9][0-9]{0,2})$/.test(item.id) &&
        typeof item.label === "string" && typeof item.icon === "string" && typeof item.shortcut === "string" &&
        companionShortcutActionIdValid(COMPANION_SHORTCUT_PREFIX + item.shortcut);
}

export function replaceCompanionDefinitions(apps: readonly AppShortcutApplication[]): boolean {
    const normalized = apps.map(normalizeShortcutApplication);
    // Keep the bundled catalogue available when the Mac supplies fewer definitions.
    const byAppId = new Map(BUNDLED_SHORTCUT_APPS.map((app) => [app.appId, app]));
    for (const indexed of normalized) {
        const bundled = byAppId.get(indexed.appId);
        const app = bundled && !indexed.shortcuts.length ? { ...bundled, label: indexed.label } : indexed;
        const more = new Map(bundled?.moreShortcuts?.map(item => [item.id, item]));
        if (Array.isArray(app.moreShortcuts)) {
            for (const item of app.moreShortcuts) {
                if (validExpandedShortcut(item)) {
                    more.set(item.id, item);
                }
            }
        }
        const { moreShortcuts: _remote, ...starter } = app;
        const template = SAFARI_WEB_APP_BUNDLE_ID.test(app.appId) && app.label === "Athena"
            ? byAppId.get(ATHENA_TEMPLATE_APP_ID) : bundled;
        if (template?.defaultShortcutIds) starter.defaultShortcutIds ??= template.defaultShortcutIds;
        byAppId.set(app.appId, more.size ? { ...starter, moreShortcuts: [...more.values()] } : starter);
    }
    const definitions = [...byAppId.values()];
    const shortcutChanged = JSON.stringify(COMPANION_SHORTCUT_APPS) !== JSON.stringify(definitions);
    if (shortcutChanged) COMPANION_SHORTCUT_APPS.splice(0, COMPANION_SHORTCUT_APPS.length, ...definitions);
    return shortcutChanged;
}

import { APPLE_SHORTCUT_PREFIX, COMPANION_FOLDER_PREFIX, companionSavedCardMode, obsConfirmableToggle } from "../model/companion_card_codec";
import type { CompanionAction } from "../api/companion_catalogue";
import {
    configOptionEnabled,
    configOptionValue,
    setConfigOption,
    setConfigOptionValue,
    preserveCardColorOptions,
} from "../model/config_primitives";
import { cardTransferOwnsSubpage } from "../model/card_transfer";
import { APPLE_SHORTCUT_CUSTOM_ICON_OPTION, APPLE_SHORTCUTS_APP_ID, APPLE_SHORTCUTS_HIDDEN_OPTION, appShortcutPageOwner, isAppleShortcutsPage } from "../model/companion_shortcut_page";
import type { CardConfig } from "../contracts/types";
import { isBackOrderToken } from "../model/subpage";
import type { SubpageConfig } from "../contracts/types";

export const COMPANION_APP_SHORTCUTS_OPTION = "app_shortcuts";
export const COMPANION_APP_SHORTCUTS_TABS_OPTION = "app_shortcuts_tabs";
export const COMPANION_URL_OPEN_BEHAVIOR = "url_open_behavior";
export const FINDER_OPEN_BEHAVIOR_OPTION = "finder_open_behavior";
export const FINDER_OPEN_OVERRIDE_OPTION = "finder_open_override";
export const COMPANION_SHORTCUT_PRESET_OPTION = "app_shortcut_preset";
export const COMPANION_SHORTCUT_APP_ICON_OPTION = "shortcut_app_icon";
const COMPANION_SHORTCUT_CUSTOM_PRESET = "custom";
export const SAFARI_BUNDLE_ID = "com.apple.Safari";
const CLAUDE_DESKTOP_BUNDLE_ID = "com.anthropic.claudefordesktop";
const SAFARI_WEB_APP_TEMPLATE = "com.apple.Safari.WebApp";
const SAFARI_WEB_APP_BUNDLE_ID = /^com\.apple\.Safari\.WebApp\.[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}$/;
const ATHENA_TEMPLATE_APP_ID = "io.github.jtenniswood.athena";
const INSTALLED_WEB_APP_TEMPLATE_IDS = new Set([
    ATHENA_TEMPLATE_APP_ID, "tv.twitch.web-app", "com.google.meet.web-app",
]);
const CHATGPT_CLASSIC_BUNDLE_ID = "com.openai.chat";
export const CODEX_BUNDLE_ID = "com.openai.codex";
export const CHATGPT_CLEAR_UNREADS_ACTION = "shortcut.shift+escape";
const LAST_LEGACY_CHATGPT_PRESET_ID = 18;
export const SLACK_BUNDLE_ID = "com.tinyspeck.slackmacgap";
export const COMPANION_SHORTCUT_PREFIX = "shortcut.";
const COMPANION_SHORTCUT_MODIFIERS = new Set(["command", "control", "option", "shift"]);
const COMPANION_SHORTCUT_KEYS = new Set([
    "space", "enter", "tab", "escape", "delete", "forwarddelete",
    "left", "right", "up", "down", "home", "end", "pageup", "pagedown",
    "keycomma", "keyperiod", "keyslash", "keysemicolon", "keyquote", "keybackslash",
    "keyminus", "keyequal", "keybracketleft", "keybracketright", "keybackquote",
]);

export interface CompanionShortcutPresetCard {
    entity: string;
    label: string;
    icon: string;
    icon_on: string;
    sensor: string;
    unit: string;
    type: string;
    precision: string;
    options: string;
    group?: string;
}

export interface CompanionShortcutTabDefinition {
    value: string;
    label: string;
}

export function companionShortcutFolderAppLabel(bundleIdentifier: unknown): string {
    if (bundleIdentifier === "com.apple.finder") return "Finder";
    if (bundleIdentifier === APPLE_SHORTCUTS_APP_ID) return "Shortcuts";
    if (typeof bundleIdentifier !== "string") return "";
    return companionShortcutApp(bundleIdentifier)?.label || (appTokenUsageService(bundleIdentifier) === "antigravity" ? "Google Antigravity" : "");
}

function companionShortcutApp(bundleIdentifier: string): AppShortcutApplication | undefined {
    const exact = liveShortcutApps.get(bundleIdentifier) ??
        COMPANION_SHORTCUT_APPS.find((app) => app.appId === bundleIdentifier);
    if (SAFARI_WEB_APP_BUNDLE_ID.test(bundleIdentifier)) {
        const fallback = COMPANION_SHORTCUT_APPS.find((app) => app.appId === SAFARI_WEB_APP_TEMPLATE);
        if (!exact || !fallback) return exact ?? fallback;
        // Keep the generic presets available for already-saved Safari web app cards.
        const ids = new Set(exact.shortcuts.map((shortcut) => shortcut.id));
        return { ...exact, shortcuts: [...exact.shortcuts, ...fallback.shortcuts.filter(shortcut => !ids.has(shortcut.id))] };
    }
    return exact ?? COMPANION_SHORTCUT_APPS.find((app) => app.appId === "com.adobe.PremierePro" &&
        /^com\.adobe\.PremierePro\.\d+$/.test(bundleIdentifier));
}

export function companionAppShortcutFolderEnabled(card: any): boolean {
    return !!appShortcutPageOwner(card) && !!companionShortcutFolderAppLabel(card.entity);
}

export function editableAppShortcutPage(card?: CardConfig): boolean {
    if (isAppleShortcutsPage(card)) return true;
    const app = appShortcutPageOwner(card);
    return !!app && app !== "com.apple.finder";
}

export function normalizeCompanionAppShortcutOptions(card: any): string {
    if (!card || card.type !== "companion") return "";
    const finish = (options: string): string => preserveCardColorOptions(card.options, options);
    const presetMarker = configOptionValue(card.options, COMPANION_SHORTCUT_PRESET_OPTION);
    if (presetMarker === COMPANION_SHORTCUT_CUSTOM_PRESET && companionShortcutActionIdValid(card.entity)) {
        return finish(setConfigOptionValue("", COMPANION_SHORTCUT_PRESET_OPTION, presetMarker));
    }
    const presetIdentity = companionShortcutPresetIdentity(card, true);
    if (presetIdentity && companionShortcutActionIdValid(card.entity)) {
        const options = setConfigOptionValue("", COMPANION_SHORTCUT_PRESET_OPTION, presetIdentity);
        return finish(setConfigOption(options, COMPANION_SHORTCUT_APP_ICON_OPTION,
            configOptionEnabled(card.options, COMPANION_SHORTCUT_APP_ICON_OPTION)));
    }
    if (!companionShortcutFolderAppLabel(card.entity)) {
        const identifier = typeof card.entity === "string" ? card.entity : "";
        const mayBeRemoteApplication = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+$/.test(identifier);
        // A remote definition may arrive after saved cards have been parsed.
        // Keep its options intact so startup cannot migrate them away.
        return finish(mayBeRemoteApplication ? String(card.options || "") : "");
    }
    if (card.sensor) return finish("");
    const behavior = configOptionValue(card.options, FINDER_OPEN_BEHAVIOR_OPTION);
    let options = card.entity === "com.apple.finder" &&
        (behavior === "same_window" || behavior === "new_window")
        ? setConfigOptionValue("", FINDER_OPEN_BEHAVIOR_OPTION, behavior) : "";
    options = setConfigOption(
        options,
        COMPANION_APP_SHORTCUTS_OPTION,
        configOptionEnabled(card.options, COMPANION_APP_SHORTCUTS_OPTION),
    );
    if (!configOptionEnabled(options, COMPANION_APP_SHORTCUTS_OPTION)) return finish(options);
    if (card.entity === APPLE_SHORTCUTS_APP_ID)
        return finish(setConfigOptionValue(options, APPLE_SHORTCUTS_HIDDEN_OPTION,
            configOptionValue(card.options, APPLE_SHORTCUTS_HIDDEN_OPTION)));
    // The app index can arrive before its shortcuts. Keep the default selection implicit.
    if (!configOptionValue(card.options, COMPANION_APP_SHORTCUTS_TABS_OPTION)) return finish(options);
    const tabs = companionShortcutTabs(card);
    const defaults = companionShortcutDefaultTabs(card.entity);
    const value = tabs.length === 0 ? "none" :
        tabs.join("|") === defaults.join("|") ? "" : tabs.join("|");
    return finish(setConfigOptionValue(options, COMPANION_APP_SHORTCUTS_TABS_OPTION, value));
}

/** Normalize the saved options owned by each Companion card mode. */
export function normalizeCompanionCardOptions(card: any): string {
    if (!card || card.type !== "companion") return "";
    const mode = companionSavedCardMode(card);
    if (mode === "apple_shortcut") {
        return preserveCardColorOptions(card.options, setConfigOption("", APPLE_SHORTCUT_CUSTOM_ICON_OPTION,
            configOptionEnabled(card.options, APPLE_SHORTCUT_CUSTOM_ICON_OPTION)));
    }
    if (mode === "url") {
        const behavior = configOptionValue(card.options, COMPANION_URL_OPEN_BEHAVIOR);
        return preserveCardColorOptions(card.options, setConfigOptionValue("", COMPANION_URL_OPEN_BEHAVIOR,
            behavior === "new_window" ? behavior : ""));
    }
    let options = normalizeCompanionAppShortcutOptions(card);
    if (card.entity === "com.apple.finder") options = preserveGeneratedCardExclusions(card.options, options);
    const obsToggle = obsConfirmableToggle(card.entity);
    if (mode === "obs_output" || obsToggle) {
        const confirmation = configOptionValue(card.options, "obs_confirm");
        if (["on", "off", "none"].includes(confirmation) || (obsToggle && confirmation === "both"))
            options = setConfigOptionValue(options, "obs_confirm", confirmation);
        for (const key of ["confirm_message", "confirm_yes", "confirm_no"])
            options = setConfigOptionValue(options, key, configOptionValue(card.options, key));
    }
    if (mode !== "app") return options;

    // App launch cards now always use the Mac app icon. Drop the legacy opt-out
    // token while preserving other saved app appearance settings.
    options = setConfigOption(options, "custom_icon", false);
    for (const legacySize of ["app_icon_fill", "app_icon_medium", "app_icon_cover"])
        options = setConfigOption(options, legacySize, false);
    const customColor = configOptionValue(card.options, "app_bg_color");
    if (/^[0-9a-f]{6}$/i.test(customColor))
        options = setConfigOptionValue(options, "app_bg_color", customColor.toUpperCase());
    if (!card.sensor) {
        options = setConfigOption(options, "app_hide_label", configOptionEnabled(card.options, "app_hide_label"));
    }
    return options;
}

export function setCompanionAppShortcutFolderEnabled(card: any, enabled: boolean): void {
    if (!card) return;
    const valid = enabled && card.type === "companion" &&
        !!companionShortcutFolderAppLabel(card.entity) && !card.sensor;
    let options = setConfigOption(
        card.options,
        COMPANION_APP_SHORTCUTS_OPTION,
        valid,
    );
    // Remove the retired flag from cards saved before app subpages became automatic.
    options = setConfigOption(options, "app_shortcuts_auto_switch", false);
    if (!valid) {
        options = setConfigOptionValue(options, COMPANION_APP_SHORTCUTS_TABS_OPTION, "");
    }
    card.options = options;
}

export type FinderOpenBehavior = "new_window" | "same_window";

export function finderOpenBehavior(card: any): FinderOpenBehavior {
    return configOptionValue(card?.options, FINDER_OPEN_BEHAVIOR_OPTION) === "same_window"
        ? "same_window" : "new_window";
}

export function setFinderOpenBehavior(card: any, behavior: FinderOpenBehavior, override: boolean): void {
    if (!card) return;
    let options = setConfigOptionValue(card.options, FINDER_OPEN_BEHAVIOR_OPTION, behavior);
    options = setConfigOption(options, FINDER_OPEN_OVERRIDE_OPTION, override);
    card.options = options;
}

export function inheritFinderOpenBehaviorForCard(card: any, behavior: FinderOpenBehavior): boolean {
    if (!card || configOptionEnabled(card.options, FINDER_OPEN_OVERRIDE_OPTION) ||
        configOptionValue(card.options, FINDER_OPEN_BEHAVIOR_OPTION) === behavior) return false;
    setFinderOpenBehavior(card, behavior, false);
    return true;
}

export function syncInheritedFinderOpenBehavior(subpage: any, behavior: FinderOpenBehavior): void {
    if (!subpage || !Array.isArray(subpage.buttons)) return;
    for (const button of subpage.buttons) {
        if (button?.type !== "companion" || !String(button.entity || "").startsWith("folder.")) continue;
        if (configOptionEnabled(button.options, FINDER_OPEN_OVERRIDE_OPTION)) continue;
        setFinderOpenBehavior(button, behavior, false);
    }
}

export function companionShortcutTabDefinitions(
    bundleIdentifier: string, subpage?: Pick<SubpageConfig, "buttons"> | null,
): CompanionShortcutTabDefinition[] {
    const definitions = new Map(companionShortcutChoices(bundleIdentifier).map(item =>
        [item.id, { value: item.id, label: item.label }]));
    for (const card of subpage?.buttons ?? []) {
        const value = savedCompanionShortcutId(bundleIdentifier, card);
        if (value && !definitions.has(value)) definitions.set(value, { value, label: card.label || "Saved shortcut" });
    }
    return [...definitions.values()];
}

export function companionShortcutDefaultTabs(bundleIdentifier: string): string[] {
    if (bundleIdentifier === "com.apple.finder") return [];
    const app = companionShortcutApp(bundleIdentifier);
    if (!app) return [];
    if (bundleIdentifier.startsWith("windows.")) {
        return companionShortcutChoices(bundleIdentifier).slice(0, 7).map(item => item.id);
    }
    if (Array.isArray(app.defaultShortcutIds)) {
        const available = new Set(companionShortcutChoices(bundleIdentifier).map(item => item.id));
        const defaults = [...new Set(app.defaultShortcutIds)].filter(id => available.has(id));
        if (defaults.length) return defaults;
    }
    return app.shortcuts.map(item => item.id);
}

export function companionShortcutTabs(card: any): string[] {
    const defaults = companionShortcutDefaultTabs(card?.entity || "");
    const raw = configOptionValue(card?.options, COMPANION_APP_SHORTCUTS_TABS_OPTION);
    if (!raw) return defaults;
    if (raw === "none") return [];
    const tabs: string[] = [];
    raw.split("|").forEach(function (value) {
        if (/^(0|[1-9][0-9]{0,2})$/.test(value) && !tabs.includes(value)) tabs.push(value);
    });
    return tabs;
}

export function setCompanionShortcutTabs(
    card: any, tabs: readonly string[], subpage?: Pick<SubpageConfig, "buttons"> | null,
): string {
    if (!card) return "";
    const defaults = companionShortcutDefaultTabs(card.entity);
    const valid = new Set([
        ...companionShortcutTabs(card),
        ...companionShortcutTabDefinitions(card.entity, subpage).map(item => item.value),
    ]);
    const normalized: string[] = [];
    (tabs || []).forEach(function (value) {
        if (valid.has(value) && normalized.indexOf(value) < 0) normalized.push(value);
    });
    const value = normalized.length === 0 ? "none" :
        normalized.join("|") === defaults.join("|") ? "" : normalized.join("|");
    card.options = setConfigOptionValue(card.options, COMPANION_APP_SHORTCUTS_TABS_OPTION, value);
    return card.options;
}

export function resetCompanionShortcutTabs(card: any): void {
    if (!card) return;
    card.options = setConfigOptionValue(card.options, COMPANION_APP_SHORTCUTS_TABS_OPTION, "");
}

export function cardOwnsSubpage(card: any): boolean {
    return !!card && cardTransferOwnsSubpage(card);
}

export function companionShortcutFolderEditorAvailable(draftCard: any, savedCard: any): boolean {
    return companionAppShortcutFolderEnabled(draftCard) && companionAppShortcutFolderEnabled(savedCard);
}

export function companionShortcutSelectionMatchesSavedParent(draftCard: any, savedCard: any): boolean {
    return companionAppShortcutFolderEnabled(draftCard) &&
        !!savedCard && savedCard.type === "companion" && !savedCard.sensor &&
        draftCard.entity === savedCard.entity;
}

const CLAUDE_SCOPED_SHORTCUT_PATTERN = /^shortcut\.(?:f6|shift\+f6|claude-escape|escape-twice|up|down|[1-9])$/;

export function isClaudeScopedShortcut(actionId: string): boolean {
    return CLAUDE_SCOPED_SHORTCUT_PATTERN.test(actionId);
}

export function isSafariUnmodifiedShortcut(actionId: string): boolean {
    return actionId === "shortcut.tab" || actionId === "shortcut.escape";
}

export function isBooksExtendedShortcut(actionId: string): boolean {
    return actionId === "shortcut.left" || actionId === "shortcut.right" ||
        actionId === "shortcut.space" || actionId === "shortcut.function+f";
}

function shortcutKeyValid(key: string, scoped = false): boolean {
    return /^[a-z0-9]$/.test(key) || COMPANION_SHORTCUT_KEYS.has(key) ||
        /^f(?:[1-9]|1[0-9]|20)$/.test(key) ||
        (scoped && (key === "insert" || /^keypad(?:[0-9]|plus|minus|multiply|divide|decimal|equal|enter|clear)$/.test(key)));
}

export function companionShortcutActionIdValid(actionId: unknown): boolean {
    if (typeof actionId !== "string" || !actionId.startsWith(COMPANION_SHORTCUT_PREFIX) || actionId.length > 96) return false;
    if (actionId.startsWith(SCOPED_SHORTCUT_PREFIX)) {
        const strokes = actionId.slice(SCOPED_SHORTCUT_PREFIX.length).split("~");
        return strokes.length <= 3 && strokes.every(stroke => {
            const parts = stroke.split("+");
            const key = parts.pop() || "";
            return new Set(parts).size === parts.length &&
                parts.every(part => part === "function" || COMPANION_SHORTCUT_MODIFIERS.has(part)) &&
                shortcutKeyValid(key, true);
        });
    }
    if (isSafariUnmodifiedShortcut(actionId) || isClaudeScopedShortcut(actionId)) return true;
    if (isBooksExtendedShortcut(actionId) || actionId === CHATGPT_CLEAR_UNREADS_ACTION) return true;
    const parts = actionId.slice(COMPANION_SHORTCUT_PREFIX.length).split("+");
    if (parts.length < 2 || parts.length > 5) return false;
    const key = parts.pop() || "";
    const modifiers = parts;
    if (new Set(modifiers).size !== modifiers.length ||
        modifiers.some((modifier) => !COMPANION_SHORTCUT_MODIFIERS.has(modifier)) ||
        !modifiers.some((modifier) => modifier === "command" || modifier === "control" || modifier === "option")) {
        return false;
    }
    return shortcutKeyValid(key);
}

function shortcutCard(entity: string, label: string, icon: string): CompanionShortcutPresetCard {
    return {
        entity,
        label,
        icon,
        icon_on: "Auto",
        sensor: "",
        unit: "",
        type: "companion",
        precision: "",
        options: "",
    };
}

function companionShortcutChoices(bundleIdentifier: string) {
    const app = companionShortcutApp(bundleIdentifier);
    if (!app) return [];
    const more = new Map<string, ReturnType<typeof bundledExpandedShortcuts>[number]>();
    const merge = (source: AppShortcutApplication) => {
        for (const item of bundledExpandedShortcuts(source.appId)) more.set(item.id, item);
        for (const item of source.moreShortcuts ?? []) more.set(item.id, item);
    };
    if (SAFARI_WEB_APP_BUNDLE_ID.test(bundleIdentifier)) {
        const fallback = COMPANION_SHORTCUT_APPS.find(item => item.appId === SAFARI_WEB_APP_TEMPLATE);
        if (fallback) merge(fallback);
    }
    merge(app);
    for (const item of app.shortcuts) more.delete(item.id);
    return [...app.shortcuts, ...more.values()];
}

function companionShortcutPresetIdentity(card: any, preserveUnavailablePreset = false): string {
    const raw = configOptionValue(card?.options, COMPANION_SHORTCUT_PRESET_OPTION);
    const match = raw.match(/^(.*):(\d+)$/);
    if (!match) return "";
    const [, bundleIdentifier = "", id = ""] = match;
    // A saved preset may come from definitions the Mac has yet to send.
    if (preserveUnavailablePreset && bundleIdentifier.length <= 96 &&
        /^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(bundleIdentifier) &&
        /^(0|[1-9][0-9]{0,2})$/.test(id)) return raw;
    return companionShortcutChoices(bundleIdentifier).some(item => item.id === id) ? raw : "";
}

export function companionShortcutAppIconId(card: any): string {
    if (!configOptionEnabled(card.options, COMPANION_SHORTCUT_APP_ICON_OPTION) ||
        !companionShortcutActionIdValid(card.entity)) return "";
    const preset = companionShortcutPresetIdentity(card, true);
    return preset.slice(0, preset.lastIndexOf(":"));
}

export function reconnectAthenaShortcutSubpage(
    page: SubpageConfig | undefined, previous: string | undefined, replacement: string,
): SubpageConfig | null {
    if (!page || !previous || previous === replacement || !SAFARI_WEB_APP_BUNDLE_ID.test(previous) ||
        !SAFARI_WEB_APP_BUNDLE_ID.test(replacement)) return null;
    const athena = BUNDLED_SHORTCUT_APPS.find(app => app.appId === ATHENA_TEMPLATE_APP_ID);
    const target = COMPANION_SHORTCUT_APPS.find(app => app.appId === replacement);
    if (!athena || !target) return null;
    const athenaTabs = new Set([...athena.shortcuts, ...bundledExpandedShortcuts(ATHENA_TEMPLATE_APP_ID)]
        .map(shortcut => shortcut.id));
    const preset = (card: { options: string }) => configOptionValue(card.options, COMPANION_SHORTCUT_PRESET_OPTION);
    const wasAthena = page.buttons.some(card => {
        const [id, tab] = preset(card).split(":");
        return id === previous && tab !== undefined && athenaTabs.has(tab);
    });
    if (!wasAthena || !companionShortcutChoices(target.appId).some(shortcut => athenaTabs.has(shortcut.id))) return null;

    const availableTabs = new Set(companionShortcutTabDefinitions(replacement).map(tab => tab.value));
    return {
        ...page,
        buttons: page.buttons.map(card => {
            const [id, tab] = preset(card).split(":");
            return id === previous && tab && availableTabs.has(tab) ? {
                ...card,
                options: setConfigOptionValue(card.options, COMPANION_SHORTCUT_PRESET_OPTION, replacement + ":" + tab),
            } : { ...card };
        }),
    };
}

export function safariShortcutPresetCards(): CompanionShortcutPresetCard[] {
    return companionShortcutPresetCards(SAFARI_BUNDLE_ID);
}

export function codexShortcutPresetCards(): CompanionShortcutPresetCard[] {
    return companionShortcutPresetCards(CODEX_BUNDLE_ID);
}

export function slackShortcutPresetCards(): CompanionShortcutPresetCard[] {
    return companionShortcutPresetCards(SLACK_BUNDLE_ID);
}

export function companionShortcutCatalogApps(
    { approvedApps = [], savedAppId, windows }: {
        approvedApps?: readonly CompanionAction[]; savedAppId?: string; windows?: boolean | undefined;
    } = {},
): AppShortcutApplication[] {
    const apps: AppShortcutApplication[] = [];
    for (const { id: appId, label } of approvedApps) {
        if (appId.startsWith("windows.") !== (windows === true) || INSTALLED_WEB_APP_TEMPLATE_IDS.has(appId) || appId === CHATGPT_CLASSIC_BUNDLE_ID) continue;
        const definition = COMPANION_SHORTCUT_APPS.find(app => app.appId === appId) ??
            (windows ? undefined : companionShortcutApp(appId));
        if (definition) apps.push({
            ...definition, appId,
            label: appId === CODEX_BUNDLE_ID ? "ChatGPT" : definition.appId === appId ? definition.label : label,
        });
    }
    // A saved card can still be edited when its preset or target app is unavailable.
    if (savedAppId && (windows === undefined || savedAppId.startsWith("windows.") === windows) &&
        !INSTALLED_WEB_APP_TEMPLATE_IDS.has(savedAppId) &&
        !apps.some(app => app.appId === savedAppId) && /^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(savedAppId)) {
        const definition = companionShortcutApp(savedAppId);
        apps.push(definition ? { ...definition, appId: savedAppId } :
            { appId: savedAppId, version: 1, label: savedAppId, catalog: false, shortcuts: [] });
    }
    return apps;
}

export function companionShortcutPresetCards(bundleIdentifier: string): CompanionShortcutPresetCard[] {
    return companionShortcutChoices(bundleIdentifier).map(item => ({
        ...shortcutCard(COMPANION_SHORTCUT_PREFIX + item.shortcut, item.label, item.icon),
        options: setConfigOptionValue("", COMPANION_SHORTCUT_PRESET_OPTION, bundleIdentifier + ":" + item.id),
        ...(typeof item.group === "string" && item.group.trim() ? { group: item.group.trim() } : {}),
    }));
}

const appUsageDefaults = {
    "com.openai.codex": "codex",
    "com.openai.chat": "codex",
    "com.anthropic.claudefordesktop": "claude",
    "com.todesktop.230313mzl4w4u92": "cursor",
    "ai.opencode.desktop": "opencode-go",
    "com.google.antigravity": "antigravity",
    "com.google.antigravity-ide": "antigravity",
} as const;
type AppTokenUsageService = typeof appUsageDefaults[keyof typeof appUsageDefaults];

export function appTokenUsageService(bundleIdentifier: string): AppTokenUsageService | undefined {
    return Object.hasOwn(appUsageDefaults, bundleIdentifier)
        ? appUsageDefaults[bundleIdentifier as keyof typeof appUsageDefaults] : undefined;
}

function appPageDefaultCards(bundleIdentifier: string): CompanionShortcutPresetCard[] {
    const service = appTokenUsageService(bundleIdentifier);
    return service ? [{ ...cardContractDefaultConfig("token_usage"),
        options: service === "codex" ? "" : "services=" + service }] : [];
}

export function subpageHasAppTokenUsage(page: any, service: AppTokenUsageService): boolean {
    return page?.buttons?.some((card: any) => card.type === "token_usage" &&
        (configOptionValue(card.options, "services") || "codex") === service) ?? false;
}

export function addAppTokenUsageCard(bundleIdentifier: string, page: any, maxSlots: number): boolean {
    const service = appTokenUsageService(bundleIdentifier);
    if (!service || subpageHasAppTokenUsage(page, service)) return false;

    const order = [...page.order];
    if (!order.some(isBackOrderToken)) order.unshift("B");
    const firstShortcut = order.findIndex(token => {
        const index = subpageOrderButtonIndex(token);
        return index >= 0 && page.buttons[index]?.type === "companion" &&
            page.buttons[index].entity?.startsWith(COMPANION_SHORTCUT_PREFIX);
    });
    const afterBack = order.findIndex(isBackOrderToken) + 1;
    const start = firstShortcut < 0 || page.grid[afterBack] === 0 ? afterBack : firstShortcut;
    // Shift only consecutive one-cell shortcuts starting at the first shortcut.
    // Preserve custom layouts if another tile or span blocks the available space.
    const legacyPresets = legacyCompanionShortcutPresetKeys(bundleIdentifier, companionShortcutPresetCards(bundleIdentifier));
    let end = start;
    while (end < maxSlots && page.grid[end] > 0) {
        const token = order[end];
        const card = page.buttons[subpageOrderButtonIndex(token)];
        if (subpageOrderButtonSuffix(token) || !card) return false;
        const marker = configOptionValue(card.options, COMPANION_SHORTCUT_PRESET_OPTION);
        const managed = marker ? companionShortcutPresetIdentity(card).startsWith(bundleIdentifier + ":")
            : card.type === "companion" && legacyPresets.has(card.entity);
        if (!managed) return false;
        end += 1;
    }
    if (end >= maxSlots || page.grid[end] !== 0 || page.buttons.length >= maxSlots - 1) return false;
    for (let position = end; position > start; position -= 1) order[position] = order[position - 1];
    order[start] = String(page.buttons.push(...appPageDefaultCards(bundleIdentifier)));
    page.order = order;
    return true;
}

export function createCompanionShortcutSubpage(bundleIdentifier: string, tabs?: readonly string[]) {
    const presets = companionShortcutPresetCards(bundleIdentifier);
    const selected = tabs == null ? companionShortcutDefaultTabs(bundleIdentifier) : tabs;
    const shortcuts = selected.map(function (value) {
        return presets.find((preset) => companionShortcutPresetIdentity(preset) === bundleIdentifier + ":" + value);
    }).filter(preset => preset !== undefined);
    return createShortcutPage([...appPageDefaultCards(bundleIdentifier), ...shortcuts]);
}

function createShortcutPage(buttons: CompanionShortcutPresetCard[]) {
    return {
        order: ["B"].concat(buttons.map((_button, index) => String(index + 1))),
        buttons,
        grid: [],
        sizes: {},
        backLabel: "Back",
    };
}

export function companionShortcutTabsForCapacity(tabs: readonly string[], maxSlots: number, bundleIdentifier?: string): string[] {
    const reserved = 1 + (bundleIdentifier ? appPageDefaultCards(bundleIdentifier).length : 0);
    return tabs.slice(0, Math.max(0, maxSlots - reserved));
}

export function finderFolderTabs(subpage: any): string[] {
    return companionActionPageTabs(subpage, COMPANION_FOLDER_PREFIX);
}

export function appleShortcutPageActions(actions: readonly CompanionAction[]): CompanionAction[] {
    return [...new Map(actions.filter(action => action.id.startsWith(APPLE_SHORTCUT_PREFIX))
        .map(action => [action.id, action])).values()].sort((a, b) => a.label.localeCompare(b.label));
}

export function createAppleShortcutSubpage(actions: readonly CompanionAction[], maxSlots: number) {
    const buttons = defaultAppleShortcutActions(actions, maxSlots).map(action => shortcutCard(action.id, action.label, "Flash"));
    return createShortcutPage(buttons);
}

export function defaultAppleShortcutActions(actions: readonly CompanionAction[], maxSlots: number): readonly CompanionAction[] {
    return actions.slice(0, Math.min(8, Math.max(0, maxSlots - 1)));
}

export function appleShortcutPageTabs(subpage: any): string[] {
    return companionActionPageTabs(subpage, APPLE_SHORTCUT_PREFIX);
}

function companionActionPageTabs(subpage: any, prefix: string): string[] {
    const tokens = subpage?.grid?.length ? subpage.grid : (subpage?.order || []);
    const selected: string[] = [];
    for (const token of tokens) {
        const index = Number.parseInt(String(token), 10) - 1;
        const card = subpage?.buttons?.[index];
        if (card?.type === "companion" && card.entity?.startsWith(prefix) && !selected.includes(card.entity)) {
            selected.push(card.entity);
        }
    }
    return selected;
}

export function syncFinderFolderSelection(
    source: any, folders: readonly { id: string; label: string }[], selected: readonly string[],
    maxSlots: number, buildGrid: (page: any) => unknown,
): any | null {
    return syncCompanionActionSelection(source, folders, selected, maxSlots, buildGrid,
        COMPANION_FOLDER_PREFIX, "Folder Outline");
}

export function syncAppleShortcutSelection(
    source: any, actions: readonly CompanionAction[], selected: readonly string[],
    maxSlots: number, buildGrid: (page: any) => unknown,
): any | null {
    return syncCompanionActionSelection(source, actions, selected, maxSlots, buildGrid,
        APPLE_SHORTCUT_PREFIX, "Flash");
}

function syncCompanionActionSelection(
    source: any, actions: readonly { id: string; label: string }[], selected: readonly string[],
    maxSlots: number, buildGrid: (page: any) => unknown, prefix: string, icon: string,
): any | null {
    const page = JSON.parse(JSON.stringify(source));
    const managed = (card: any) => card?.type === "companion" && card.entity?.startsWith(prefix);
    const sizes = { ...(page.sizes || {}) };
    const pinned = companionActionPageTabs(page, prefix);
    const existing = pinned.filter(id => selected.includes(id));
    const reordered = existing.some((id, index) => selected[index] !== id);
    const suffixes = new Map<string, string>();
    page.order = (page.order || []).map((token: string) => {
        const index = Number.parseInt(String(token), 10) - 1;
        const card = page.buttons[index];
        if (!managed(card)) return token;
        suffixes.set(card.entity, String(token).replace(/^\d+/, ""));
        return !reordered && selected.includes(card.entity) ? token : "";
    });
    page.sizes = {};
    buildGrid(page);
    for (const id of selected) {
        if (!reordered && existing.includes(id)) continue;
        let index = page.buttons.findIndex((card: any) => managed(card) && card.entity === id);
        if (index < 0) {
            const action = actions.find(action => action.id === id);
            if (!action) return null;
            index = page.buttons.findIndex((card: any) => managed(card) &&
                !selected.includes(card.entity) && !pinned.includes(card.entity));
            if (index < 0) index = page.buttons.length;
            page.buttons[index] = shortcutCard(action.id, action.label, icon);
        }
        const suffix = suffixes.get(id) || "";
        const size = sizes[String(index + 1)] || 1;
        let placed = false;
        for (let position = 0; position < maxSlots; position++) {
            if (page.grid[position]) continue;
            const trial = JSON.parse(JSON.stringify(page));
            while (trial.order.length <= position) trial.order.push("");
            trial.order[position] = String(index + 1) + suffix;
            buildGrid(trial);
            if ((trial.sizes[String(index + 1)] || 1) !== size ||
                page.grid.some((cell: number, i: number) => cell !== 0 && trial.grid[i] !== cell)) continue;
            page.order = trial.order;
            page.grid = trial.grid;
            page.sizes = trial.sizes;
            placed = true;
            break;
        }
        if (!placed) return null;
    }
    return page;
}

function subpageOrderButtonIndex(token: unknown): number {
    const match = String(token || "").match(/^(\d+)/);
    return match ? Number.parseInt(match[1] || "0", 10) - 1 : -1;
}

function subpageOrderButtonSuffix(token: unknown): string {
    const match = String(token || "").match(/^\d+(.*)$/);
    return match ? (match[1] || "") : "";
}

function cardHasContent(card: any): boolean {
    return !!card && ["entity", "label", "sensor", "unit", "type", "precision", "options"].some(function (field) {
        return !!card[field];
    });
}

function savedCompanionShortcutId(bundleIdentifier: string, card?: Partial<CardConfig>): string {
    const identity = companionShortcutPresetIdentity(card, true);
    if (!identity.startsWith(bundleIdentifier + ":") || !companionShortcutActionIdValid(card?.entity || "")) return "";
    const id = identity.slice(bundleIdentifier.length + 1);
    const hasFullCatalogue = liveShortcutApps.has(bundleIdentifier) ||
        (!SHORTCUT_CATALOGUE_STARTER_ONLY && BUNDLED_SHORTCUT_APPS.some(app => app.appId === bundleIdentifier));
    // A removed preset remains a custom tile when the full catalogue is known.
    return !hasFullCatalogue || companionShortcutChoices(bundleIdentifier).some(item => item.id === id) ? id : "";
}

export function companionShortcutTabsFromSubpage(
    bundleIdentifier: string,
    subpage: any,
): string[] {
    const presets = companionShortcutPresetCards(bundleIdentifier);
    const presetIndex = new Map(companionShortcutChoices(bundleIdentifier).map(item =>
        [bundleIdentifier + ":" + item.id, item.id] as const));
    const legacyPresetKeys = legacyCompanionShortcutPresetKeys(bundleIdentifier, presets);
    const tabs: string[] = [];
    const visited = new Set<number>();
    (subpage?.grid?.length ? subpage.grid : subpage?.order || []).forEach(function (token: unknown) {
        const index = subpageOrderButtonIndex(token);
        if (index < 0 || visited.has(index)) return;
        visited.add(index);
        const card = subpage?.buttons?.[index];
        const marker = configOptionValue(card?.options, COMPANION_SHORTCUT_PRESET_OPTION);
        const value = savedCompanionShortcutId(bundleIdentifier, card) ||
            (marker ? undefined : presetIndex.get(legacyPresetKeys.get(card?.entity) || ""));
        if (value != null && tabs.indexOf(value) < 0) tabs.push(value);
    });
    return tabs;
}

function legacyCompanionShortcutPresetKeys(
    bundleIdentifier: string,
    presets: readonly CompanionShortcutPresetCard[],
): Map<string, string> {
    const keys = new Map<string, string>();
    const safariPresetIDs = SAFARI_WEB_APP_BUNDLE_ID.test(bundleIdentifier)
        ? new Set(COMPANION_SHORTCUT_APPS.find((app) => app.appId === SAFARI_WEB_APP_TEMPLATE)?.shortcuts.map((item) => item.id))
        : undefined;
    const starterIDs = bundleIdentifier === "com.apple.finder" ? new Set<string>()
        : new Set(companionShortcutApp(bundleIdentifier)?.shortcuts.map(item => item.id));
    presets.forEach(card => {
        const key = configOptionValue(card.options, COMPANION_SHORTCUT_PRESET_OPTION);
        const id = key.slice(bundleIdentifier.length + 1);
        // New app-specific presets already save an ID. Keep older custom tiles
        // with the same keys separate from those presets.
        if (!starterIDs.has(id) || (safariPresetIDs && !safariPresetIDs.has(id))) return;
        if (bundleIdentifier !== CODEX_BUNDLE_ID || Number(id) <= LAST_LEGACY_CHATGPT_PRESET_ID) {
            keys.set(card.entity, key);
        }
    });
    return keys;
}

export function syncCompanionShortcutSubpage(
    bundleIdentifier: string,
    tabs: readonly string[],
    subpage: any,
    maxSlots = Number.POSITIVE_INFINITY,
): any {
    if (!subpage) return createCompanionShortcutSubpage(bundleIdentifier, tabs);
    const presets = companionShortcutPresetCards(bundleIdentifier);
    const presetKeyByEntity = legacyCompanionShortcutPresetKeys(bundleIdentifier, presets);
    function presetKey(card: any): string {
        const marker = configOptionValue(card?.options, COMPANION_SHORTCUT_PRESET_OPTION);
        const id = savedCompanionShortcutId(bundleIdentifier, card);
        if (id) return bundleIdentifier + ":" + id;
        if (marker) return "";
        return presetKeyByEntity.get(card?.entity) || "";
    }
    const existingByKey = new Map<string, any>();
    (subpage.buttons || []).forEach(function (card: any) {
        const key = presetKey(card);
        if (key && !existingByKey.has(key)) {
            card.options = setConfigOptionValue(card.options, COMPANION_SHORTCUT_PRESET_OPTION, key);
            existingByKey.set(key, card);
        } else if (key && companionShortcutPresetIdentity(card)) {
            card.options = setConfigOptionValue(
                card.options,
                COMPANION_SHORTCUT_PRESET_OPTION,
                COMPANION_SHORTCUT_CUSTOM_PRESET,
            );
        }
    });
    function managedPresetKey(card: any): string {
        const key = presetKey(card);
        return key && existingByKey.get(key) === card ? key : "";
    }
    const desired = tabs.map(function (value) {
        const key = bundleIdentifier + ":" + value;
        const card = existingByKey.get(key) || presets.find((preset) => companionShortcutPresetIdentity(preset) === key);
        return card ? { key, card } : null;
    }).filter(Boolean);
    const suffixByKey = new Map<string, string>();
    (subpage.order || []).forEach(function (token: unknown) {
        const index = subpageOrderButtonIndex(token);
        const key = index >= 0 ? managedPresetKey(subpage.buttons?.[index]) : "";
        if (key && !suffixByKey.has(key)) suffixByKey.set(key, subpageOrderButtonSuffix(token));
    });
    const newButtons: any[] = [];
    const newOrder: string[] = [];
    const visited = new Set<number>();
    let desiredIndex = 0;
    (subpage.order || []).forEach(function (token: unknown) {
        const rawToken = String(token || "");
        if (isBackOrderToken(rawToken) || !rawToken) {
            newOrder.push(rawToken);
            return;
        }
        const index = subpageOrderButtonIndex(token);
        if (index < 0) {
            newOrder.push(rawToken);
            return;
        }
        visited.add(index);
        const card = subpage.buttons?.[index];
        if (!cardHasContent(card)) {
            newOrder.push("");
            return;
        }
        if (managedPresetKey(card)) {
            if (desiredIndex < desired.length) {
                const entry: any = desired[desiredIndex++];
                newButtons.push(entry.card);
                newOrder.push(String(newButtons.length) + (suffixByKey.get(entry.key) || ""));
            } else {
                newOrder.push("");
            }
            return;
        }
        newButtons.push(card);
        newOrder.push(String(newButtons.length) + subpageOrderButtonSuffix(token));
    });
    (subpage.buttons || []).forEach(function (card: any, index: number) {
        if (visited.has(index) || !cardHasContent(card) || managedPresetKey(card)) return;
        newButtons.push(card);
        newOrder.push(String(newButtons.length));
    });
    for (let index = 0; index < newOrder.length && index < maxSlots && desiredIndex < desired.length; index += 1) {
        if (newOrder[index] || (subpage.grid?.length && subpage.grid[index] !== 0)) continue;
        const entry: any = desired[desiredIndex++];
        newButtons.push(entry.card);
        newOrder[index] = String(newButtons.length) + (suffixByKey.get(entry.key) || "");
    }
    while (desiredIndex < desired.length && newOrder.length < maxSlots) {
        const entry: any = desired[desiredIndex++];
        newButtons.push(entry.card);
        newOrder.push(String(newButtons.length) + (suffixByKey.get(entry.key) || ""));
    }
    if (!newOrder.some(function (token) { return isBackOrderToken(token); })) newOrder.unshift("B");
    subpage.buttons = newButtons;
    subpage.order = newOrder;
    subpage.sizes = {};
    // Button IDs and positions have changed. Until the grid is rebuilt, read
    // shortcut selections from the new order rather than the old cached grid.
    subpage.grid = [];
    return subpage;
}

export function companionShortcutTabsFitSubpage(
    bundleIdentifier: string,
    tabs: readonly string[],
    subpage: any,
    maxSlots: number,
): boolean {
    if (!subpage) return companionShortcutTabsForCapacity(tabs, maxSlots, bundleIdentifier).length === tabs.length;
    const source = {
        ...subpage,
        order: (subpage.order || []).slice(),
        buttons: (subpage.buttons || []).map(function (button: any) { return { ...button }; }),
        grid: (subpage.grid || []).slice(),
        sizes: { ...(subpage.sizes || {}) },
    };
    syncCompanionShortcutSubpage(bundleIdentifier, tabs, source, maxSlots);
    return companionShortcutTabsFromSubpage(bundleIdentifier, source).join("|") === tabs.join("|");
}

export function createSafariShortcutSubpage(): any {
    return createCompanionShortcutSubpage(SAFARI_BUNDLE_ID);
}

export function createCodexShortcutSubpage(): any {
    return createCompanionShortcutSubpage(CODEX_BUNDLE_ID);
}

export function createSlackShortcutSubpage(): any {
    return createCompanionShortcutSubpage(SLACK_BUNDLE_ID);
}
