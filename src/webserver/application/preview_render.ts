import { generatedCardElements, generatedCardExclusions, generatedCardKey, generatedPageCard } from "../model/generated_page_cards";
import { obsSubpageKind, orderedOBSTiles, obsSubpageCatalogue } from "../model/obs_live_subpage";
import { removeRetiredCards } from "../features/retired_cards";
import { cardContractTypeRetired } from "../generated/card_contract";
import { cardRequiresHomeAssistant } from "../model/legacy_home_assistant";
import { state } from "../state/app_instance";
import { cardContractCard } from "../generated/card_contract";
import { WEB_UI_COLORS } from "../state/ui_tokens";
import { COMPANION_APP_ICON_SIDE } from "../generated/companion_capabilities";
import { appIconArtworkBounds, appIconFitSide } from "../model/app_icon_layout";
import { PREVIEW_THEME_COLORS, defaultCardBackgroundColor, previewEffectiveTheme } from "../state/preview_theme";
import { configOptionValue, cardActiveColor } from "../model/config_primitives";
import { PANEL_CONFIG_MAX_SLOT_COUNT } from "../model/panel_config";
import { escHtml, iconSlug } from "./ui_primitives";
import { companionCardDefaultIcon } from "../model/companion_card";
import { APPLE_SHORTCUT_PREFIX } from "../model/companion_card_codec";
import { APPLE_SHORTCUTS_APP_ID, appleShortcutBackgroundColor, appShortcutPageBackIcon, appShortcutPageOwner,
    hiddenAppleShortcuts, isAppleShortcutsPage, previewSubpageOwner } from "../model/companion_shortcut_page";
import { appleShortcutPreview, finderFolderPreview, liveSubpagePreview, scenePageControls } from "../model/finder_folder_preview";
import { CARD_SIZE_SINGLE, CARD_SIZE_WIDE } from "../model/grid";
import type { CompanionAction } from "../api/companion_catalogue";
import { createWeatherDailyPreviewLayout } from "./weather_daily_preview";
import {
    buttonConfigDisabledForDevice as isButtonConfigDisabledForDevice,
    cardPreviewTextColor,
    cardProgressColor,
    applySliderPreviewTextContrast,
    cardPatternHighlightColor,
    cardTypePickerDetails,
    cardTypePickerOptions,
    defaultCardTypeForPicker,
    infoOnlyCardVisible,
    previewValue,
    registryValue,
} from "../features/preview";
import type { CardPickerConnector } from "../features/preview";
import type { ApplicationLayoutState } from "./application_context";
import type { CardRegistry } from "./card_registry";
import type { ConfigConfirmationOptionsFeature } from "./config_confirmation_options";
import type { ConfigCodecFeature } from "./config_codec";
import type { UiRuntimeState } from "./state";
import type { ScreenRotationFeature } from "./screen_rotation_state";
import type { ControlsShellFeature } from "./controls_shell";
import type { GridFeature } from "./grid";
import type { ButtonSettingsSelectionFeature } from "./button_settings_selection";
import { cardBackgroundImage, cardBackgroundSupported, cardImageUrl } from "./config_option_core";
export interface PreviewRenderDependencies {
    readonly displayDemo?: boolean;
    readonly updateClockBarItemUi: () => void;
    readonly document: Document;
    readonly layout: ApplicationLayoutState;
    readonly cards: CardRegistry;
    readonly confirmationOptions: ConfigConfirmationOptionsFeature;
    readonly codec: ConfigCodecFeature;
    readonly runtime: UiRuntimeState;
    readonly screenRotation: ScreenRotationFeature;
    readonly shell: Pick<ControlsShellFeature, "isPreviewReadOnly">;
    readonly grid: Pick<GridFeature, "ctx" | "resolveIcon" | "sizeClass">;
    readonly selection: Pick<ButtonSettingsSelectionFeature, "renderSelectionBar" | "updatePreviewHint">;
    readonly homeAssistantSupported: () => boolean;
    readonly windowsCompanionConnected: () => boolean;
    readonly liveGeneratedActions: () => readonly CompanionAction[];
}
export interface PreviewRenderFeature {
    render(): void;
    registryValue(typeDefinition?: any, key?: any, fallback?: any): any;
    configDisabled(button?: any): boolean;
    defaultTypeForPicker(key?: any): any;
    pickerOptions(isSubpage?: any, selectedTypeKey?: any, connector?: CardPickerConnector): any[];
    pickerKeys(isSubpage?: any, selectedTypeKey?: any, connector?: CardPickerConnector): any[];
    typeVisibleInPicker(key?: any, isSubpage?: any): boolean;
}

interface CompanionAppIconPreview {
    dataUrl: string;
    defaultColor: string;
    activeColor: string;
    online: boolean;
    insetLeftPercent: number;
    insetTopPercent: number;
    artworkWidthFraction: number;
    artworkHeightFraction: number;
}

const APP_ICON_STORAGE_KEY = "espdesktop:app-icon-previews:v1";
const APP_ICON_CACHE_LIMIT = 64;
interface CachedAppIcon {
    expiresAt: number;
    value: CompanionAppIconPreview | null;
}
const companionAppIconCache = new Map<string, CachedAppIcon>();
const companionAppIconRequests = new Map<string, Promise<CompanionAppIconPreview | null>>();
let appIconContexts: Record<string, string> = {};
let appIconCacheLoaded = false;
let appIconCacheGeneration = 0;

function loadAppIconCache(): void {
    if (appIconCacheLoaded) return;
    appIconCacheLoaded = true;
    try {
        const stored = JSON.parse(localStorage.getItem(APP_ICON_STORAGE_KEY) || "{}");
        if (!stored || !Array.isArray(stored.entries)) return;
        appIconContexts = stored.contexts || {};
        for (const [key, entry] of stored.entries.slice(-APP_ICON_CACHE_LIMIT)) {
            if (typeof key === "string" && entry?.expiresAt > Date.now() &&
                entry.value?.dataUrl?.startsWith("data:image/png;base64,"))
                companionAppIconCache.set(key, entry);
        }
    } catch { /* Storage can be unavailable or contain an older/corrupt entry. */ }
}

function saveAppIconCache(): void {
    try {
        localStorage.setItem(APP_ICON_STORAGE_KEY, JSON.stringify({
            contexts: appIconContexts,
            entries: Array.from(companionAppIconCache).filter(([, entry]) =>
                entry.value && entry.expiresAt > Date.now()),
        }));
    } catch { /* Memory caching still works when browser storage is full/disabled. */ }
}

// Catalogue and connection snapshots let a page reload reuse unchanged artwork.
// A manual clear has no context and always removes browser copies too.
export function clearCompanionAppIconPreviewCache(context?: { name: string; value: string }): boolean {
    loadAppIconCache();
    if (context && appIconContexts[context.name] === context.value) return false;
    if (context?.name === "catalogue") {
        try {
            const previous = new Map<string, string>(JSON.parse(appIconContexts.catalogue || "[]"));
            const incoming = new Map<string, string>(JSON.parse(context.value));
            const changed = new Set<string>();
            for (const [id, hash] of incoming) {
                // Missing hashes mean an icon fell out of the panel's small flash
                // cache, not that its artwork changed. Keep the browser's copy.
                if (hash && hash !== previous.get(id)) changed.add(id);
                if (!hash) incoming.set(id, previous.get(id) || "");
            }
            for (const id of previous.keys()) if (!incoming.has(id)) changed.add(id);
            appIconContexts.catalogue = JSON.stringify(Array.from(incoming).sort());
            if (changed.size > 0) {
                appIconCacheGeneration++;
                companionAppIconRequests.clear();
                for (const key of companionAppIconCache.keys()) {
                    const [id] = JSON.parse(key) as [string, string];
                    if (changed.has(id)) companionAppIconCache.delete(key);
                }
            }
            saveAppIconCache();
            return changed.size > 0;
        } catch { /* A malformed older snapshot falls back to a full clear. */ }
    }
    appIconContexts = context ? { ...appIconContexts, [context.name]: context.value } : {};
    appIconCacheGeneration++;
    companionAppIconCache.clear();
    companionAppIconRequests.clear();
    saveAppIconCache();
    return true;
}

function cachedAppIcon(cacheKey: string): CachedAppIcon | undefined {
    loadAppIconCache();
    const cached = companionAppIconCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached;
    companionAppIconCache.delete(cacheKey);
    return undefined;
}

export function companionAppIconPreviewData(applicationId: string, backgroundColor: string, document: Document): Promise<CompanionAppIconPreview | null> {
    const cacheKey = JSON.stringify([applicationId, backgroundColor]);
    const cached = cachedAppIcon(cacheKey);
    if (cached) return Promise.resolve(cached.value);
    const pending = companionAppIconRequests.get(cacheKey);
    if (pending) return pending;
    const generation = appIconCacheGeneration;
    if (typeof fetch !== "function") return Promise.resolve(null);
    const query = "appId=" + encodeURIComponent(applicationId) +
        (backgroundColor ? "&background=" + encodeURIComponent(backgroundColor) : "");
    const result = fetch("/companion/app-icon?" + query, {
        credentials: "same-origin",
        cache: "no-store",
    }).then(async function (response) {
        if (!response.ok) return null;
        const bytes = new Uint8Array(await response.arrayBuffer());
        const pixelCount = COMPANION_APP_ICON_SIDE * COMPANION_APP_ICON_SIDE;
        if (bytes.length !== pixelCount * 3) return null;
        const canvas = document.createElement("canvas");
        canvas.width = COMPANION_APP_ICON_SIDE;
        canvas.height = COMPANION_APP_ICON_SIDE;
        const context = canvas.getContext("2d");
        if (!context) return null;
        const image = context.createImageData(COMPANION_APP_ICON_SIDE, COMPANION_APP_ICON_SIDE);
        const online = response.headers.get("X-EspDesktop-Companion-Online") === "true";
        for (let index = 0; index < pixelCount; index++) {
            const packed = (bytes[index * 2] ?? 0) | ((bytes[index * 2 + 1] ?? 0) << 8);
            const red = (packed >> 11) & 0x1f;
            const green = (packed >> 5) & 0x3f;
            const blue = packed & 0x1f;
            const output = index * 4;
            const sourceRed = (red << 3) | (red >> 2);
            const sourceGreen = (green << 2) | (green >> 4);
            const sourceBlue = (blue << 3) | (blue >> 2);
            if (online) {
                image.data[output] = sourceRed;
                image.data[output + 1] = sourceGreen;
                image.data[output + 2] = sourceBlue;
            } else {
                const gray = (sourceRed * 54 + sourceGreen * 183 + sourceBlue * 19) >> 8;
                image.data[output] = gray;
                image.data[output + 1] = gray;
                image.data[output + 2] = gray;
            }
            image.data[output + 3] = bytes[pixelCount * 2 + index] ?? 0;
        }
        context.putImageData(image, 0, 0);
        const insets = appIconArtworkBounds(bytes.subarray(pixelCount * 2), COMPANION_APP_ICON_SIDE);
        const palette = (response.headers.get("X-EspDesktop-App-Icon-Palette") || "").split(",");
        const legacyDefaultColor = response.headers.get("X-EspDesktop-App-Icon-Default") || "";
        const legacyActiveColor = response.headers.get("X-EspDesktop-App-Icon-Active") || "";
        const defaultColor = palette[0] || legacyDefaultColor;
        const activeColor = palette[1] || legacyActiveColor;
        const validDefaultColor = backgroundColor && /^[0-9a-f]{6}$/i.test(defaultColor)
            ? defaultColor : "";
        const validActiveColor = backgroundColor && /^[0-9a-f]{6}$/i.test(activeColor)
            ? activeColor : validDefaultColor;
        return {
            dataUrl: canvas.toDataURL("image/png"),
            defaultColor: validDefaultColor,
            activeColor: validActiveColor,
            online,
            insetLeftPercent: insets.left * 100 / COMPANION_APP_ICON_SIDE,
            insetTopPercent: insets.top * 100 / COMPANION_APP_ICON_SIDE,
            artworkWidthFraction: (COMPANION_APP_ICON_SIDE - insets.left - insets.right) / COMPANION_APP_ICON_SIDE,
            artworkHeightFraction: (COMPANION_APP_ICON_SIDE - insets.top - insets.bottom) / COMPANION_APP_ICON_SIDE,
        };
    }).catch(function () { return null; }).then(function (value) {
        if (generation === appIconCacheGeneration) {
            companionAppIconRequests.delete(cacheKey);
            companionAppIconCache.delete(cacheKey);
            companionAppIconCache.set(cacheKey, {
                expiresAt: Date.now() + (value ? (value.online ? 24 * 60 * 60 * 1000 : 30000) : 5000),
                value,
            });
            while (companionAppIconCache.size > APP_ICON_CACHE_LIMIT)
                companionAppIconCache.delete(companionAppIconCache.keys().next().value!);
            saveAppIconCache();
        }
        return value;
    });
    companionAppIconRequests.set(cacheKey, result);
    return result;
}

export function createPreviewRenderFeature(dependencies: PreviewRenderDependencies): PreviewRenderFeature {
    const document = dependencies.document;
    const els = dependencies.runtime.els;
    const { cardOnPattern } = dependencies.confirmationOptions;
    const { getSubpage, serializeSubpageGrid } = dependencies.codec;
    const { gridPreviewBlocked: gridPreviewBlockedByRotationStartup } = dependencies.screenRotation;
    // Loading and saving block interactions, but the preview can render before those locks clear.
    const isPreviewReadOnly = () => dependencies.displayDemo || dependencies.shell.isPreviewReadOnly();
    const { ctx, resolveIcon, sizeClass } = dependencies.grid;
    const { renderSelectionBar, updatePreviewHint } = dependencies.selection;
    type LivePlacement = { position: number; width: number; id: string; label: string };
    let liveProjection: { key: string; tiles?: readonly LivePlacement[]; request: AbortController } | undefined;
    function panelLiveProjection(kind: string | undefined, options: string, c: any,
            catalogue: readonly CompanionAction[]): readonly LivePlacement[] | undefined {
        if (!kind || dependencies.displayDemo || document.documentElement.hasAttribute("data-espdesktop-editor-demo") ||
            !document.defaultView?.fetch) {
            liveProjection?.request.abort();
            liveProjection = undefined;
            return;
        }
        const columns = dependencies.layout.gridCols;
        const slots = c.maxSlots;
        const order = serializeSubpageGrid({ grid: c.grid, sizes: c.sizes }).join(",");
        const body = JSON.stringify({ kind, order, options, columns, slots,
            capacity: dependencies.layout.totalSlots, entities: c.buttons.map((card: { entity: string }) => card.entity) });
        const key = JSON.stringify([state.editingSubpage, body, catalogue.map(action => [action.id, action.label])]);
        if (liveProjection?.key === key) return liveProjection.tiles;
        liveProjection?.request.abort();
        const request = new AbortController();
        const projection = liveProjection = { key, request };
        void document.defaultView.fetch("/companion/page-preview", {
            method: "POST", credentials: "same-origin", cache: "no-store",
            headers: { "Content-Type": "application/json" }, body, signal: request.signal,
        }).then(async response => response.ok ? await response.json() : undefined).then((tiles: unknown) => {
            if (liveProjection !== projection || !Array.isArray(tiles)) return;
            const occupied = c.grid.slice(0, slots);
            for (const tile of tiles as LivePlacement[]) {
                const { position, width, id, label } = tile || {};
                if (!Number.isInteger(position) || position < 0 || position >= slots || occupied[position] !== 0 ||
                    (width !== 1 && width !== 2) || typeof id !== "string" || typeof label !== "string" ||
                    (width === 2 && (position + 1 >= slots || position % columns === columns - 1 || occupied[position + 1] !== 0))) return;
                occupied[position] = -1;
                if (width === 2) occupied[position + 1] = -1;
            }
            liveProjection.tiles = tiles;
            renderPreview();
        }).catch(() => { /* Older firmware and offline previews use the local projection. */ });
        return;
    }
    const appIconArtwork = new WeakMap<HTMLImageElement, { preview: CompanionAppIconPreview; centerVertically: boolean }>();
    // Use a single measured side for square images at every card aspect ratio.
    function resizeCardIcon(button: Element): void {
        const fallback = button.querySelector<HTMLElement>(".sp-app-back-icon");
        if (fallback && !fallback.hidden && document.defaultView) {
            const style = document.defaultView.getComputedStyle(button);
            const width = button.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
            const height = button.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
            const scale = Math.max(0.01, Math.min(width / Math.max(1, fallback.offsetWidth), height / Math.max(1, fallback.offsetHeight)));
            fallback.style.transformOrigin = "top left";
            fallback.style.transform = "scale(" + scale + ")";
            return;
        }
        const icon = button.querySelector<HTMLImageElement>(".sp-companion-app-icon");
        const view = document.defaultView;
        if (!icon || !view) return;
        const iconLayout = appIconArtwork.get(icon);
        if (!iconLayout) return;
        const { preview: artwork, centerVertically } = iconLayout;
        const style = view.getComputedStyle(button);
        const smallSide = parseFloat(view.getComputedStyle(icon).fontSize);
        const label = button.querySelector<HTMLElement>(".sp-btn-label");
        const labelHeight = label ? label.getBoundingClientRect().height : 0;
        const width = button.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        const height = button.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
        const gap = Math.max(3, smallSide / 4);
        const fitted = appIconFitSide(width, height, labelHeight, gap,
            artwork.artworkWidthFraction, artwork.artworkHeightFraction);
        const side = button.getAttribute("data-icon-size") === "small"
            ? Math.min(fitted, smallSide / artwork.artworkWidthFraction) : fitted;
        icon.style.width = side + "px";
        icon.style.height = side + "px";
        icon.style.left = (parseFloat(style.paddingLeft) - side * artwork.insetLeftPercent / 100) + "px";
        const freeHeight = height - labelHeight - (labelHeight > 0 ? gap : 0);
        const artworkHeight = side * artwork.artworkHeightFraction;
        const centerOffset = centerVertically ? Math.max(0, freeHeight - artworkHeight) / 2 : 0;
        icon.style.top = (parseFloat(style.paddingTop) - side * artwork.insetTopPercent / 100 + centerOffset) + "px";
    }
    const appIconResizeObserver = typeof ResizeObserver === "function"
        ? new ResizeObserver(entries => entries.forEach(entry => resizeCardIcon(entry.target.closest(".sp-btn") || entry.target))) : null;
    const refreshAppIcons = new WeakMap<Element, () => void>();
    function watchAppIcon(cell: HTMLElement, applicationId: string, backgroundColor: string,
                          applyIcon: (icon: CompanionAppIconPreview) => void, retry = false): void {
        let timeout: number | undefined;
        let request = 0;
        const refresh = () => {
            window.clearTimeout(timeout);
            const current = ++request;
            const load = (attempt: number) => {
                if (!cell.isConnected || current !== request) return;
                const cached = cachedAppIcon(JSON.stringify([applicationId, backgroundColor]));
                if (cached?.value) {
                    applyIcon(cached.value);
                    return;
                }
                void companionAppIconPreviewData(applicationId, backgroundColor, document).then(icon => {
                    if (!cell.isConnected || current !== request) return;
                    if (icon) applyIcon(icon);
                    else if (retry && attempt < 12) {
                        timeout = window.setTimeout(() => load(attempt + 1), Math.min(5000 * 2 ** Math.min(attempt, 3), 30000));
                    }
                });
            };
            load(0);
        };
        refreshAppIcons.set(cell, refresh);
        refresh();
    }
    function loadCardAppIcon(btn: HTMLElement, applicationId: string, backgroundColor: string,
                             fallbackIcon: HTMLElement | null, back = false): void {
        const appIcon = document.createElement("img");
        appIcon.className = "sp-btn-icon sp-companion-app-icon" + (back ? " sp-back-hit" : "");
        appIcon.alt = "";
        appIcon.setAttribute("aria-hidden", "true");
        const baseBackground = btn.style.backgroundColor;
        const baseTextColor = btn.style.getPropertyValue("--card-text-color");
        watchAppIcon(btn, applicationId, backgroundColor, previewIcon => {
            if (appIcon.src !== previewIcon.dataUrl) appIcon.src = previewIcon.dataUrl;
            const centerVertically = applicationId.startsWith("windows.") ||
                (applicationId === "com.apple.finder" && dependencies.windowsCompanionConnected());
            appIconArtwork.set(appIcon, { preview: previewIcon, centerVertically });
            if (!appIcon.isConnected) {
                btn.classList.add("sp-companion-app-icon-fit-card");
                btn.appendChild(appIcon);
                if (fallbackIcon) fallbackIcon.hidden = true;
                appIconResizeObserver?.observe(btn);
                const label = btn.querySelector(".sp-btn-label");
                if (label) appIconResizeObserver?.observe(label);
            }
            resizeCardIcon(btn);
            if (!back && previewIcon.online && previewIcon.defaultColor && previewIcon.activeColor) {
                btn.style.backgroundColor = "#" + previewIcon.defaultColor;
                btn.style.setProperty("--card-text-color", cardPreviewTextColor(previewIcon.defaultColor));
                btn.style.setProperty("--sp-companion-app-icon-active-text", cardPreviewTextColor(previewIcon.activeColor));
                btn.style.setProperty("--sp-companion-app-icon-active", "#" + previewIcon.activeColor);
                btn.classList.add("sp-companion-app-icon-card");
            } else if (btn.classList.contains("sp-companion-app-icon-card")) {
                btn.style.backgroundColor = baseBackground;
                btn.style.setProperty("--card-text-color", baseTextColor);
                btn.style.removeProperty("--sp-companion-app-icon-active-text");
                btn.style.removeProperty("--sp-companion-app-icon-active");
                btn.classList.remove("sp-companion-app-icon-card");
            }
        }, true);
    }
    const weatherLayout = createWeatherDailyPreviewLayout(document, dependencies.layout.config,
        () => state.screenRotation === "90" || state.screenRotation === "270");
    // ── Preview rendering (unified) ────────────────────────────────────────
    function previewHtmlValue(this: any, typePreview?: any, key?: any, fallback?: any) {
        return previewValue(typePreview, key, fallback);
    }
    function buttonTypeRegistryValue(this: any, typeDef?: any, key?: any, fallback?: any) {
        return registryValue(typeDef, key, fallback);
    }
    function buttonTypeDisabledForDevice(this: any, key?: any) {
        var disabled: any = dependencies.layout.config.disabledCardTypes || [];
        return disabled.indexOf(key || "") !== -1;
    }
    function buttonConfigDisabledForDevice(this: any, button?: any) {
        return isButtonConfigDisabledForDevice(
            dependencies.cards.definitions,
            dependencies.layout.config.disabledCardTypes || [],
            button,
        );
    }
    function buttonTypeInfoOnlyVisible(this: any, key?: any) {
        return infoOnlyCardVisible(key || "", !!dependencies.layout.config.infoOnly);
    }
    function defaultButtonTypeForPicker(this: any, key?: any) {
        return defaultCardTypeForPicker(key);
    }
    function buttonTypePickerDetails(this: any, key?: any, label?: any) {
        return cardTypePickerDetails(key || "", label || "");
    }
    function buttonTypePickerOptionList(this: any, isSub?: any, selectedTypeKey?: any, connector?: CardPickerConnector) {
        return cardTypePickerOptions(
            dependencies.cards.definitions,
            dependencies.layout.config.disabledCardTypes || [],
            !!dependencies.layout.config.infoOnly,
            !!isSub,
            selectedTypeKey,
            connector,
            dependencies.homeAssistantSupported(),
        );
    }
    function buttonTypePickerKeys(this: any, isSub?: any, selectedTypeKey?: any, connector?: CardPickerConnector) {
        return buttonTypePickerOptionList(!!isSub, selectedTypeKey, connector).map(function (this: any, opt?: any) {
            return opt.key;
        });
    }
    function buttonTypeVisibleInPicker(this: any, key?: any, isSub?: any) {
        return buttonTypePickerKeys(!!isSub, null).indexOf(key) >= 0;
    }
    function appendResizeHandle(card: HTMLElement) {
        if (isPreviewReadOnly()) return;
        const handle = document.createElement("button");
        handle.type = "button";
        handle.className = "sp-resize-handle";
        handle.setAttribute("aria-label", "Resize card");
        handle.title = "Drag to resize";
        handle.innerHTML = '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M 27 8 Q 24 24 8 27"/></svg>';
        card.appendChild(handle);
    }
    function makeTitleEditable(card: HTMLElement, image = false) {
        if (isPreviewReadOnly()) return;
        const title = card.querySelector<HTMLElement>(image ? ".sp-image-label-stack" : ".sp-btn-label:not(.sp-media-now-artist)");
        if (!title) return;
        title.classList.add("sp-editable-title");
        title.tabIndex = 0;
        title.setAttribute("role", "button");
        title.setAttribute("aria-label", "Rename card");
        title.title = "Click to rename; Enter to save";
    }
    const cellMarkup = new WeakMap<Element, string>();
    let renderedPage: typeof state.editingSubpage;
    function removeCell(cell: Element) {
        appIconResizeObserver?.unobserve(cell);
        const label = cell.querySelector(".sp-btn-label");
        if (label) appIconResizeObserver?.unobserve(label);
        weatherLayout.unobserve(cell);
        cell.remove();
    }
    function renderPreview(this: any) {
        const previewColors = PREVIEW_THEME_COLORS[previewEffectiveTheme(state)];
        dependencies.updateClockBarItemUi();
        const main = els.previewMain as HTMLElement;
        if (dependencies.displayDemo) {
            main.setAttribute("role", "group");
            main.setAttribute("aria-label", "Touchscreen cards");
            if (els.topbar) (els.topbar as HTMLElement).inert = true;
        }
        // Keep the active editor and its selection through device state refreshes.
        const editor = main.querySelector(".sp-card-name-input") as HTMLInputElement | null;
        const focused = editor && document.activeElement === editor;
        const selectionStart = editor?.selectionStart ?? null;
        const selectionEnd = editor?.selectionEnd ?? null;
        const editorSlot = editor?.closest("[data-slot]")?.getAttribute("data-slot");
        const pageKey = state.editingSubpage;
        const loading = gridPreviewBlockedByRotationStartup();
        if (loading || renderedPage !== pageKey) {
            for (const cell of Array.from(main.children)) removeCell(cell);
            renderedPage = pageKey;
        }
        main.classList.toggle("sp-hide-subpage-chevrons", !state.subpageChevronsOn);
        main.classList.toggle("sp-grid-loading", loading);
        if (loading) {
            main.setAttribute("aria-busy", "true");
            return;
        }
        main.removeAttribute("aria-busy");
        let next = main.firstElementChild;
        // Keep unchanged cells attached so a refresh cannot interrupt a click or reset hover.
        function placeCell(cell: HTMLElement, position: number, artworkKey = ""): HTMLElement {
            const markup = artworkKey + "\n" + cell.outerHTML;
            while (next && Number(next.getAttribute("data-pos")) < position) {
                const previous = next;
                next = next.nextElementSibling;
                removeCell(previous);
            }
            if (next && Number(next.getAttribute("data-pos")) === position) {
                const previous = next as HTMLElement;
                next = previous.nextElementSibling;
                const finishedEdit = previous.querySelector(".sp-editable-title:empty") &&
                    cell.querySelector(".sp-editable-title:not(:empty)");
                if (cellMarkup.get(previous) === markup && !finishedEdit) {
                    previous.classList.toggle("sp-selected", cell.classList.contains("sp-selected"));
                    return previous;
                }
                main.insertBefore(cell, previous);
                removeCell(previous);
            } else {
                main.insertBefore(cell, next);
            }
            cellMarkup.set(cell, markup);
            return cell;
        }
        var c: any = ctx();
        const removed = removeRetiredCards(c.grid, c.sizes, c.buttons, dependencies.layout.gridCols);
        if (c.isSub && removed.length) {
            const subpage = getSubpage(state.editingSubpage);
            subpage.order = serializeSubpageGrid(subpage);
        }
        for (const slot of removed) {
            const index = c.selected.indexOf(slot);
            if (index !== -1) c.selected.splice(index, 1);
        }
        updatePreviewHint(c);
        const subpage = pageKey ? getSubpage(pageKey) : null;
        const owner = previewSubpageOwner(pageKey, state.buttons, getSubpage);
        const shortcutOwner = appShortcutPageOwner(owner);
        const liveKind = obsSubpageKind(owner?.options);
        const projectionKind = subpage ? liveKind || (shortcutOwner === "com.apple.finder" ? "finder" : undefined) : undefined;
        const excluded = new Set(generatedCardExclusions(owner?.options));
        const catalogue = dependencies.liveGeneratedActions();
        const actionsForPage = projectionKind === "finder" ? catalogue.filter(action => action.id.startsWith("folder."))
            : projectionKind ? obsSubpageCatalogue(projectionKind, catalogue) : [];
        const liveActions = actionsForPage.filter(action => !excluded.has(generatedCardKey(action.id)));
        const projectionGrid: number[] = c.grid.slice(0, c.maxSlots);
        const panelTiles = panelLiveProjection(projectionKind, owner?.options || "", c, liveActions);
        const sceneControls = !panelTiles && liveKind === "obs_scenes"
            ? scenePageControls(projectionGrid, c.buttons, dependencies.layout.totalSlots, dependencies.layout.gridCols, excluded)
            : new Map<number, { action: CompanionAction; size: number }>();
        if (panelTiles) {
            for (const tile of panelTiles) {
                sceneControls.set(tile.position, { action: tile, size: tile.width === 2 ? CARD_SIZE_WIDE : CARD_SIZE_SINGLE });
                if (tile.width === 2) projectionGrid[tile.position + 1] = -1;
            }
        } else if (projectionKind) {
            const liveCards = projectionKind === "finder"
                ? finderFolderPreview(subpage?.order ?? [], c.grid, c.buttons, dependencies.layout.totalSlots, liveActions)
                : liveSubpagePreview(projectionGrid, c.buttons, dependencies.layout.totalSlots - sceneControls.size,
                    orderedOBSTiles(projectionKind, liveActions, owner?.options));
            for (const [position, action] of liveCards) sceneControls.set(position, { action, size: CARD_SIZE_SINGLE });
        }
        const liveAppleShortcuts = subpage && isAppleShortcutsPage(owner)
            ? appleShortcutPreview(subpage.order, projectionGrid, c.buttons,
                catalogue, hiddenAppleShortcuts(owner?.options))
            : undefined;
        for (var pos: any = 0; pos < c.maxSlots; pos++) {
            var slot: any = c.grid[pos];
            const control = sceneControls.get(pos);
            if (projectionGrid[pos] === -1 && !control)
                continue;
            if (slot === -2) {
                var backBtn: any = document.createElement(dependencies.displayDemo ? "button" : "div");
                if (dependencies.displayDemo) backBtn.type = "button";
                var bkSz: any = c.sizes[-2];
                var backLabel = subpage?.backLabel || "Back";
                if (dependencies.displayDemo) backBtn.setAttribute("aria-label", backLabel);
                var backColor = subpage?.backColor || previewColors.surfaceCard;
                backBtn.className = "sp-btn sp-back-btn" + sizeClass(bkSz) +
                    (c.selected.indexOf(-2) !== -1 ? " sp-selected" : "");
                backBtn.innerHTML =
                    '<span class="sp-btn-icon sp-back-hit mdi mdi-' + (shortcutOwner ? resolveIcon({ icon: appShortcutPageBackIcon(owner?.icon) }) + ' sp-app-back-icon' : 'chevron-left') + '"></span>' +
                        (shortcutOwner ? '<span class="sp-btn-label-row"><span class="sp-subpage-badge sp-back-badge mdi mdi-chevron-left" aria-hidden="true"></span></span>' : '') +
                        '<span class="sp-btn-label">' + escHtml(backLabel) + '</span>';
                backBtn.style.backgroundColor = "#" + backColor;
                backBtn.style.setProperty("--card-text-color", subpage?.backColor
                    ? cardPreviewTextColor(backColor) : "#" + previewColors.textPrimary);
                backBtn.style.cursor = "pointer";
                backBtn.setAttribute("data-pos", pos);
                backBtn.draggable = !isPreviewReadOnly();
                backBtn.setAttribute("data-slot", "-2");
                makeTitleEditable(backBtn);
                appendResizeHandle(backBtn);
                if (shortcutOwner) {
                    backBtn.setAttribute("data-icon-size", "large");
                    backBtn.setAttribute("aria-label", backLabel + " — Home");
                }
                const backArtwork = shortcutOwner ? JSON.stringify([shortcutOwner,
                    shortcutOwner === "com.apple.finder" && dependencies.windowsCompanionConnected()]) : "";
                if (placeCell(backBtn, pos, backArtwork) === backBtn && shortcutOwner) {
                    resizeCardIcon(backBtn);
                    appIconResizeObserver?.observe(backBtn);
                    loadCardAppIcon(backBtn, shortcutOwner, subpage?.backColor || "",
                        backBtn.querySelector(".sp-app-back-icon"), true);
                }
            }
            else if (slot > 0 || control) {
                const action = control?.action;
                const generated = action && generatedPageCard(action, liveKind, owner);
                const draft = state.settingsDraft;
                const selectedGenerated = generated && draft?.generated?.id === generated.entity &&
                    draft.pos === pos && draft.homeSlot === pageKey && c.selected.includes(draft.slot);
                if (!generated && (slot > PANEL_CONFIG_MAX_SLOT_COUNT || slot > c.buttons.length ||
                    (!c.isSub && slot > dependencies.layout.numSlots))) {
                    var unavailable: any = document.createElement("div");
                    unavailable.className = "sp-empty-cell";
                    unavailable.setAttribute("data-pos", pos);
                    placeCell(unavailable, pos);
                    continue;
                }
                var bIdx: any = slot - 1;
                var b: any = selectedGenerated && draft.dirty ? draft.button : generated || c.buttons[bIdx];
                if (state.settingsDraft &&
                    state.settingsDraft.slot === slot &&
                    state.settingsDraft.isSub === c.isSub &&
                    (!c.isSub || state.settingsDraft.homeSlot === state.editingSubpage)) {
                    b = state.settingsDraft.button;
                }
                if (cardContractTypeRetired(b.type) || !buttonTypeInfoOnlyVisible(b.type || "")) {
                    var hidden: any = document.createElement("div");
                    hidden.className = "sp-empty-cell sp-info-only-hidden";
                    hidden.setAttribute("data-pos", pos);
                    placeCell(hidden, pos);
                    continue;
                }
                var iconName: any = resolveIcon(b);
                var label: any = b.label || b.entity || "Configure";
                var color: any = defaultCardBackgroundColor(b.type || "", state);
                var previewTypeDef: any = dependencies.cards.definitions[b.type || ""] || null;
                if (previewTypeDef && c.isSub && !buttonTypeRegistryValue(previewTypeDef, "allowInSubpage", false)) {
                    previewTypeDef = null;
                }
                var slotSz: any = control?.size || c.sizes[slot];
                var cardOffColor: any = configOptionValue(b.options, "card_off_color").replace(/^#/, "").toUpperCase();
                if (!/^[0-9A-F]{6}$/.test(cardOffColor)) cardOffColor = "";
                if (!cardOffColor && b.type === "companion" && b.entity?.startsWith(APPLE_SHORTCUT_PREFIX)) {
                    cardOffColor = appleShortcutBackgroundColor(catalogue.find(item => item.id === b.entity)?.shortcutColor);
                }
                var cardOnColor: any = cardActiveColor(b.options, state.onColor || WEB_UI_COLORS.primary, cardOffColor);
                var typePreview: any = previewTypeDef && previewTypeDef.renderPreview
                    ? previewTypeDef.renderPreview(b, {
                        escHtml: escHtml, cardSize: slotSz || 1,
                        cardBackgroundColor: cardOffColor,
                        cardProgressColor: cardProgressColor(cardOffColor),
                        cardTextColor: cardOffColor ? cardPreviewTextColor(cardOffColor) : "#" + previewColors.textPrimary,
                    })
                    : null;
                const btn: any = document.createElement(dependencies.displayDemo ? "button" : "div");
                if (dependencies.displayDemo) btn.type = "button";
                btn.className = "sp-btn" +
                    (typePreview && typePreview.buttonClass ? " " + typePreview.buttonClass : "") +
                    sizeClass(slotSz) +
                    (selectedGenerated || c.selected.indexOf(slot) !== -1 ? " sp-selected" : "");
                const activeColor = cardOnColor || state.onColor || WEB_UI_COLORS.primary;
                var badgeIcon: any = b.sensor ? "gauge" : "swap-horizontal";
                var hasWhenOn: any = !typePreview && (b.sensor || (b.icon_on && b.icon_on !== "Auto"));
                var sensorBadge: any = hasWhenOn
                    ? '<span class="sp-sensor-badge mdi mdi-' + badgeIcon + '"></span>'
                    : '';
                var labelHtml: any = previewHtmlValue(typePreview, "labelHtml", '<span class="sp-btn-label">' + escHtml(label) + '</span>');
                var iconHtml: any = previewHtmlValue(typePreview, "iconHtml", '<span class="sp-btn-icon mdi mdi-' + iconName + '"></span>');
                btn.innerHTML = sensorBadge + iconHtml + labelHtml;
                const isSlider = b.type !== "media" && btn.querySelector(".sp-slider-fill");
                const sliderFillColor = isSlider ? activeColor : "";
                let contrastBackground = (typePreview?.isOn ? cardOnColor : cardOffColor) ||
                    (typePreview?.sensorSurface ? previewColors.surfaceSensor : color);
                btn.style.backgroundColor = "#" + contrastBackground;
                btn.style.setProperty("--card-active-color", "#" + activeColor);
                if (sliderFillColor) btn.style.setProperty("--card-slider-fill-color", "#" + sliderFillColor);
                btn.draggable = !isPreviewReadOnly();
                btn.setAttribute("data-pos", pos);
                if (generated) {
                    btn.dataset.generatedCard = "";
                } else btn.setAttribute("data-slot", slot);
                if (!typePreview && hasWhenOn && typeof cardOnPattern === "function" && cardOnPattern(b) === "stripes") {
                    var onColor: any = cardOnColor || (state.onColor && state.onColor.length === 6 ? state.onColor : WEB_UI_COLORS.primary);
                    contrastBackground = onColor;
                    btn.style.backgroundImage =
                        "repeating-linear-gradient(135deg,#" + onColor + " 0,#" + onColor +
                            " 12px,#" + cardPatternHighlightColor(onColor) + " 12px,#" + cardPatternHighlightColor(onColor) + " 20px)";
                }
                if (!btn.classList.contains("sp-image-card")) {
                    btn.style.setProperty("--card-text-color", cardOffColor || contrastBackground !== color
                        ? cardPreviewTextColor(contrastBackground) : "#" + previewColors.textPrimary);
                }
                var bgImage: any = cardBackgroundSupported(b) ? cardBackgroundImage(b) : "";
                if (bgImage) {
                    btn.className += " sp-btn-has-bg";
                    btn.style.setProperty("--card-text-color", "#fff");
                    btn.style.backgroundImage = "url('" + cardImageUrl(bgImage) + "')";
                    btn.style.backgroundSize = "cover";
                    btn.style.backgroundPosition = "center";
                }
                if (!dependencies.homeAssistantSupported() && cardRequiresHomeAssistant(b.type || "", b)) {
                    const warning = "Home Assistant unavailable. Saved configuration kept; replace or remove this card.";
                    btn.title = warning;
                    const badge = document.createElement("span");
                    badge.className = "sp-sensor-badge mdi mdi-alert";
                    badge.setAttribute("role", "img");
                    badge.setAttribute("aria-label", warning);
                    btn.appendChild(badge);
                }
                // Offer renaming only when the preview displays a name that can be saved.
                if (!generated && cardContractCard(b.type)?.normalization?.fields.label.policy !== "clear" &&
                    previewHtmlValue(typePreview, "labelEditable", true)) {
                    makeTitleEditable(btn, b.type === "image");
                }
                if (dependencies.displayDemo) {
                    const visibleLabel = btn.querySelector(".sp-btn-label")?.textContent?.trim();
                    btn.setAttribute("aria-label", visibleLabel || label);
                }
                if (!generated) appendResizeHandle(btn);
                btn.setAttribute("data-icon-size", typePreview?.appIconId ? typePreview.appIconSize || "large" : "small");
                const applicationId = typeof typePreview?.appIconId === "string" ? typePreview.appIconId : "";
                if (dependencies.displayDemo && applicationId) btn.dataset.demoAppId = applicationId;
                const appIconBackground = cardOffColor || (typeof typePreview?.appIconBackgroundColor === "string"
                    ? typePreview.appIconBackgroundColor : "");
                const artwork = applicationId ? JSON.stringify([applicationId, appIconBackground,
                    applicationId === "com.apple.finder" && dependencies.windowsCompanionConnected()]) : "";
                const card = placeCell(btn, pos, artwork);
                if (generated) generatedCardElements.set(card, { card: generated, size: slotSz || 1 });
                if (card === btn && applicationId) {
                    const fallbackIcon = btn.querySelector(".sp-companion-app-icon-fallback") as HTMLElement | null;
                    loadCardAppIcon(btn, applicationId, appIconBackground, fallbackIcon);
                }
                if (sliderFillColor) {
                    applySliderPreviewTextContrast(card, cardOffColor ? cardPreviewTextColor(cardOffColor) : "#" + previewColors.textPrimary, sliderFillColor);
                }
                if (card === btn && btn.classList.contains("sp-weather-daily-card")) weatherLayout.observe(btn);
            }
            else {
                var empty: any = document.createElement("div");
                empty.className = "sp-empty-cell";
                empty.setAttribute("data-pos", pos);
                empty.innerHTML = '<span class="sp-add-pill"><span class="sp-add-icon mdi mdi-plus"></span></span>';
                const action = liveAppleShortcuts?.get(pos);
                if (action) {
                    const tile = document.createElement("div");
                    tile.className = "sp-live-folder-preview";
                    tile.title = "Automatically added Apple Shortcut.";
                    const icon = document.createElement("span");
                    icon.className = "sp-btn-icon mdi mdi-" + iconSlug(companionCardDefaultIcon("apple_shortcut"));
                    icon.setAttribute("aria-hidden", "true");
                    const label = document.createElement("span");
                    label.className = "sp-btn-label";
                    label.textContent = action.label;
                    tile.append(icon, label);
                    const shortcutColor = appleShortcutBackgroundColor(action.shortcutColor);
                    empty.style.backgroundColor = "#" + (shortcutColor || defaultCardBackgroundColor("companion", state));
                    if (shortcutColor) {
                        tile.style.setProperty("--card-text-color", cardPreviewTextColor(shortcutColor));
                    }
                    empty.appendChild(tile);
                    if (placeCell(empty, pos) === empty) {
                        const image = document.createElement("img");
                        image.className = "sp-btn-icon sp-companion-app-icon";
                        image.alt = "";
                        watchAppIcon(empty, APPLE_SHORTCUTS_APP_ID, "", preview => {
                            if (image.src !== preview.dataUrl) image.src = preview.dataUrl;
                            if (icon.isConnected) icon.replaceWith(image);
                        });
                    }
                } else {
                    placeCell(empty, pos);
                }
            }
        }
        while (next) {
            const previous = next;
            next = next.nextElementSibling;
            removeCell(previous);
        }
        if (focused && editor && !editor.isConnected && editor.dataset.homeSlot === String(state.editingSubpage || "")) {
            const title = (main as HTMLElement).querySelector('[data-slot="' + editorSlot + '"] .sp-editable-title');
            if (title) {
                title.closest<HTMLElement>("[data-slot]")!.draggable = false;
                title.replaceChildren(editor);
                editor.focus();
                editor.setSelectionRange(selectionStart, selectionEnd);
            }
        }
        renderSelectionBar(c);
    }
    document.addEventListener("espdesktop:app-icon-cache-cleared", function (event) {
        const context = (event as CustomEvent<{ name: string; value: string }>).detail;
        if (clearCompanionAppIconPreviewCache(context)) {
            const main = els.previewMain as HTMLElement | undefined;
            if (main) for (const cell of main.children) refreshAppIcons.get(cell)?.();
        }
    });
    return {
        render: renderPreview,
        registryValue: buttonTypeRegistryValue,
        configDisabled: buttonConfigDisabledForDevice,
        defaultTypeForPicker: defaultButtonTypeForPicker,
        pickerOptions: buttonTypePickerOptionList,
        pickerKeys: buttonTypePickerKeys,
        typeVisibleInPicker: buttonTypeVisibleInPicker,
    };
}
