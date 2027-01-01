import { companionPresetPageKind } from "../model/companion_preset_page";
import { sameCardAction, setCardExposure } from "../model/home_assistant_cards";
import { childPageKey, pageOwnerSlot, parentPageKey } from "../model/page_keys";
import { companionSavedCardMode } from "../model/companion_card_codec";
import { APPLE_SHORTCUTS_APP_ID, APPLE_SHORTCUTS_HIDDEN_OPTION, isAppleShortcutsCard, isAppleShortcutsPage, previewSubpageOwner } from "../model/companion_shortcut_page";
import { state } from "../state/app_instance";
import * as EspDesktopModel from "../model";
import { OBS_FADER_PREFIX } from "../model/card";
import { setConfigOptionValue, configOptionValue, setCardColor, cardActiveColorMode, cardActiveColor, setCardActiveColor, withoutCardColorOptions, preserveCardColorOptions } from "../model/config_primitives";
import { createColorSwatches } from "../components/color_swatches";
import { defaultCardBackgroundColor } from "../state/preview_theme";
import { cardBackgroundImage } from "./config_option_core";
import { applySpans, CARD_SIZE_SINGLE, clearSpans } from "../model/grid";
import { iconSlug, mdiIcon, textSpan } from "./ui_primitives";
import type { CardEditorDraftController } from "../features/card_editor_draft_controller";
import type { CardEditorValidationController } from "../features/card_editor_validation_controller";
import type { CardEditorSaveController } from "../features/card_editor_save_controller";
import type { ConfigPersistenceFeature } from "./config_post_api";
import type { CardRegistry } from "./card_registry";
import type { ConfigImageOptionsFeature } from "./config_image_options";
import type { ConfigConfirmationOptionsFeature } from "./config_confirmation_options";
import type { ConfigCodecFeature } from "./config_codec";
import type { ApplicationLayoutState } from "./application_context";
import type { UiRuntimeState } from "./state";
import type { EntityStateFeature } from "./entity_state";
import type { ControlsShellFeature } from "./controls_shell";
import type { ApplicationApiFeature } from "./api";
import type { GridFeature } from "./grid";
import type { ButtonSettingsIconPickerFeature } from "./button_settings_icon_picker";
import type { ButtonSettingsSelectionFeature } from "./button_settings_selection";
import { companionAppIconPreviewData, type PreviewRenderFeature } from "./preview_render";
import { cardPickerConnectors, type CardPickerConnector, type CardPickerOption } from "../features/preview";
import type { PreviewInteractionsFeature } from "./preview_interactions";
import type { ControlsFieldsFeature } from "./controls_fields";
import { cardOwnsSubpage, COMPANION_APP_SHORTCUTS_TABS_OPTION, editableAppShortcutPage,
    reconnectAthenaShortcutSubpage } from "./companion_shortcut_folder";

export function entityMatchesDomains(entityId?: any, domains?: any): boolean {
    var value: any = String(entityId || "").trim();
    var dot: any = value.indexOf(".");
    return dot > 0 && !!domains && domains.indexOf(value.slice(0, dot)) >= 0;
}

export interface ButtonSettingsFeature {
    openCardSettings(...args: any[]): any;
    openAppShortcutSettings(): void;
    renderBackButtonSettings(...args: any[]): any;
    render(...args: any[]): any;
}

export interface CardPickerConnectorState {
    homeAssistantEnabled(): boolean;
    homeAssistantConfigured(): boolean;
    companionPlatform(): "macos" | "windows" | null | undefined;
}

const MAC_ONLY_CARD_TYPES = new Set([
    "companion_apple_shortcut", "companion_apple_shortcuts", "companion_dictation",
]);

export function createButtonSettingsFeature(
    cardEditorDraftController: CardEditorDraftController,
    cardEditorValidationController: CardEditorValidationController,
    cardEditorSaveController: CardEditorSaveController,
    configPersistence: ConfigPersistenceFeature,
    cardRegistry: CardRegistry,
    imageOptions: ConfigImageOptionsFeature,
    confirmationOptions: ConfigConfirmationOptionsFeature,
    codec: ConfigCodecFeature,
    layout: ApplicationLayoutState,
    runtime: UiRuntimeState,
    entityState: Pick<EntityStateFeature, "entityName" | "entityInput">,
    shell: Pick<ControlsShellFeature, "isConfigLocked" | "createActionButton" | "showBanner">,
    requestApi: Pick<ApplicationApiFeature, "postText">,
    grid: Pick<GridFeature, "ctx" | "serializeGrid">,
    iconPicker: ButtonSettingsIconPickerFeature,
    selection: Pick<ButtonSettingsSelectionFeature, "closeSettings" | "hideSettingsOverlay">,
    preview: Pick<PreviewRenderFeature, "defaultTypeForPicker" | "pickerOptions" | "registryValue" | "render">,
    interactions: Pick<PreviewInteractionsFeature, "deleteSlot" | "emptyButtonConfig" | "saveGeneratedDraft">,
    fields: ControlsFieldsFeature,
    connectorState: CardPickerConnectorState,
): ButtonSettingsFeature {
    const { entityName, entityInput } = entityState;
    const { isConfigLocked, createActionButton, showBanner } = shell;
    const els = runtime.els;
    const { ctx, serializeGrid } = grid;
    const { closeSettings, hideSettingsOverlay } = selection;
    const { defaultTypeForPicker: defaultButtonTypeForPicker, pickerOptions: buttonTypePickerOptionList, registryValue: buttonTypeRegistryValue, render: renderPreview } = preview;
    const { deleteSlot, emptyButtonConfig } = interactions;
    const {
        applyCardMetadataFields, condField, disclosureSection, fieldLabel, fieldWithControl,
        groupCardSettingsFields, markCardPrimaryField, renderBasicCardFields,
        renderCardActiveColorToggle, renderCardEntityField, renderCardIconPair,
        renderCardIconPicker, renderCardLargeNumbersToggle, renderCardModeSelector,
        renderCardNumberField, renderCardOptionToggle, renderCardSegmentControl,
        renderCardTextField, renderCardBackgroundControl, segmentControl, selectField, syncCardLargeNumbersToggle,
        textInput, toggleRow,
    } = fields;

    function cardSettingsTitle(this: any, typeDefinition?: any, button?: any): string {
        if (isAppleShortcutsCard(button)) return "Apple Shortcuts";
        var label: any = buttonTypeRegistryValue(typeDefinition, "label", "Card");
        var mode: any = typeDefinition && typeDefinition.cardMetadata && typeDefinition.cardMetadata.mode;
        var options: any = mode && (typeof mode.options === "function" ? mode.options(button) : mode.options);
        if (Array.isArray(options) && typeof mode.value === "function") {
            var selectedMode: any = mode.value(button);
            var selectedOption: any = options.find(function (this: any, option?: any) {
                return option && option[0] === selectedMode;
            });
            if (selectedOption && selectedOption[1])
                label = selectedOption[1];
        }
        label = String(label || "Card").replace(/\b[a-z]/g, function (character?: any) {
            return character.toUpperCase();
        });
        return label;
    }

    const {
        imageSlotCapacity,
        imageCardCountWithCandidate,
        showImageCardLimitBanner,
        cardBackgroundImageLimit,
        cardBackgroundImageCountWithCandidate,
        showCardBackgroundImageLimitBanner,
    } = imageOptions;
    const { cardOnPattern, setCardOnPattern } = confirmationOptions;
    const {
        normalizeCardSizeForConfig,
        serializeButtonConfig,
        getSubpage,
        saveSubpageConfig,
    } = codec;
    // ── Button settings panel (unified) ────────────────────────────────────
    function openCardSettings(this: any, slot?: any) {
        if (isConfigLocked())
            return;
        if (state.settingsDraft?.appShortcutPage) state.settingsDraft = null;
        var c: any = ctx();
        if ((slot > 0 || (slot === -2 && c.isSub)) && c.selected.indexOf(slot) === -1) {
            c.setSelected([slot]);
            c.setLastClicked(slot);
            renderPreview();
        }
        renderButtonSettings(true);
    }
    function openAppShortcutSettings(): void {
        const page = state.editingSubpage;
        if (!page || isConfigLocked()) return;
        const owner = previewSubpageOwner(page, state.buttons, key => state.subpages[key]);
        const homeSlot = parentPageKey(page) || null;
        if (!owner || !editableAppShortcutPage(owner) || !codec.canCreateSubpage(homeSlot)) return;
        const location = { slot: pageOwnerSlot(page), homeSlot, isSub: homeSlot !== null };
        state.settingsDraft = {
            ...cardEditorDraftController.ensureExistingDraft(null, location, owner),
            appShortcutPage: page,
        };
        renderButtonSettings(true);
    }
    function renderColourSettings(panel: HTMLElement, idPrefix: string, value: () => string, onChange: (hex: string) => void, onReset?: () => void) {
        var cardAppearance: any = disclosureSection("Custom Colours", idPrefix + "card-colours", true);
        var cardColorEditor: any = document.createElement("div");
        cardColorEditor.className = "sp-card-color-editor";
        function saveCardColor(this: any, hex?: any) {
            onChange(hex);
            presetGrid._syncColor();
        }
        var presetGrid = createColorSwatches(value,
            saveCardColor, "Card colour presets");
        els.cardColorPresets = presetGrid;
        cardColorEditor.appendChild(presetGrid);
        var resetCardColors: any = createActionButton("sp-icon-button sp-card-header-action", "", "restore", "Reset colours to defaults");
        resetCardColors.title = "Reset colours";
        resetCardColors.addEventListener("click", function () {
            if (onReset) {
                onReset();
                presetGrid._syncColor();
            } else saveCardColor("");
        });
        var cardColorHeader: any = document.createElement("div");
        cardColorHeader.className = "sp-card-color-header";
        cardAppearance.panel.replaceChild(cardColorHeader, cardAppearance.button);
        cardColorHeader.appendChild(cardAppearance.button);
        cardColorHeader.appendChild(resetCardColors);
        var cardColorLabel: any = document.createElement("p");
        cardColorLabel.className = "sp-setting-note";
        cardColorLabel.textContent = "Card colour";
        cardAppearance.section.appendChild(cardColorLabel);
        cardAppearance.section.appendChild(cardColorEditor);
        panel.appendChild(cardAppearance.panel);
        return { panel: cardAppearance.panel, section: cardAppearance.section,
            button: cardAppearance.button, reset: resetCardColors,
            editor: cardColorEditor, presets: presetGrid };
    }
    function renderBackButtonSettings(this: any, container?: any, c?: any) {
        if (!c.isSub || c.selected[0] !== -2)
            return false;
        if (els.settingsOverlay)
            els.settingsOverlay.classList.add("sp-visible");
        var sp: any = getSubpage(state.editingSubpage);
        var title: any = document.createElement("div");
        title.className = "sp-section-title";
        const defaultLabel = "Back";
        title.textContent = defaultLabel + " Button";
        container.appendChild(title);
        var panel: any = document.createElement("div");
        panel.className = "sp-panel";
        var lf: any = document.createElement("div");
        lf.className = "sp-field";
        lf.appendChild(fieldLabel("Label", "sp-sp-inp-back-label"));
        var labelInp: any = textInput("sp-sp-inp-back-label", sp.backLabel || defaultLabel, defaultLabel);
        lf.appendChild(labelInp);
        panel.appendChild(lf);
        function saveBackLabel(this: any) {
            sp.backLabel = labelInp.value || defaultLabel;
            saveSubpageConfig(state.editingSubpage);
            renderPreview();
        }
        labelInp.addEventListener("input", saveBackLabel);
        labelInp.addEventListener("change", saveBackLabel);
        labelInp.addEventListener("blur", saveBackLabel);
        labelInp.addEventListener("keydown", function (this: any, e?: any) {
            if (e.key === "Enter") {
                saveBackLabel();
                this.blur();
            }
        });
        renderColourSettings(panel, "sp-sp-back-", () =>
            sp.backColor || defaultCardBackgroundColor("", state), (hex: string) => {
                sp.backColor = hex;
                saveSubpageConfig(state.editingSubpage);
                renderPreview();
            });
        var doneRow: any = document.createElement("div");
        doneRow.className = "sp-btn-row sp-btn-row--save";
        var doneBtn: any = createActionButton("sp-action-btn sp-save-btn", "Done");
        doneBtn.addEventListener("click", closeSettings);
        doneRow.appendChild(doneBtn);
        container.append(panel, doneRow);
        return true;
    }
    function renderButtonSettings(this: any, forceOpen?: any) {
        els.cardColorPresets = null;
        var container: any = els.buttonSettings;
        const scrollTop = forceOpen ? 0 : container.querySelector(".sp-panel")?.scrollTop ?? 0;
        var openDisclosureIds: any = {};
        container.querySelectorAll(".sp-disclosure.sp-open").forEach(function (this: any, disclosure?: any) {
            var button: any = disclosure.querySelector(".sp-disclosure-button");
            if (button && button.id) openDisclosureIds[button.id] = true;
        });
        container.innerHTML = "";
        var settingsModal: any = els.settingsOverlay ? els.settingsOverlay.querySelector(".sp-settings-modal") : null;
        if (settingsModal)
            settingsModal.classList.remove("sp-card-type-picker-open");
        const shortcutDraft = state.settingsDraft?.appShortcutPage ? state.settingsDraft : null;
        const shortcutPage = shortcutDraft?.appShortcutPage;
        const companionPlatform = connectorState.companionPlatform();
        const windowsCompanion = companionPlatform === "windows";
        const windowSubpageKey = windowsCompanion ? "companion_window_subpage"
            : companionPlatform === "macos" ? "companion_mac_window_subpage" : null;
        const homeSlot = shortcutDraft ? shortcutDraft.homeSlot : state.editingSubpage;
        var c: any = ctx(homeSlot);
        if (shortcutPage && shortcutPage !== state.editingSubpage) {
            closeSettings();
            return;
        }
        if (isConfigLocked() || (!shortcutDraft && c.selected.length !== 1) ||
            (!forceOpen && !runtime.isSettingsOpen())) {
            hideSettingsOverlay();
            return;
        }
        if (els.settingsOverlay)
            els.settingsOverlay.classList.add("sp-visible");
        if (!shortcutDraft && renderBackButtonSettings(container, c))
            return;
        var slot: any = shortcutDraft?.slot ?? c.selected[0];
        var bIdx: any = slot - 1;
        var location: any = { slot: slot, homeSlot: homeSlot, isSub: c.isSub };
        var pendingNewDraft: any = cardEditorDraftController.matchesNewDraft(state.settingsDraft, location);
        if (bIdx < 0 || (!pendingNewDraft && bIdx >= c.buttons.length)) {
            if (shortcutDraft) closeSettings();
            return;
        }
        var liveButton: any = pendingNewDraft ? null : c.buttons[bIdx];
        var draftKey: any = pendingNewDraft ? state.settingsDraft!.key : cardEditorDraftController.keyFor(location);
        function cloneButtonConfig(this: any, src?: any) {
            return EspDesktopModel.cloneCardConfig(src);
        }
        if (!pendingNewDraft)
            state.settingsDraft = cardEditorDraftController.ensureExistingDraft(state.settingsDraft, location, liveButton);
        var b: any = state.settingsDraft!.button;
        const obsAudioType = b.type === "companion_obs_cough" ? "companion_obs_cough"
            : b.type === "slider" && b.entity.startsWith(OBS_FADER_PREFIX) ? "companion_obs_fader"
            : b.type === "companion" && b.entity.startsWith("obs.mute.") ? "companion_obs_mic" : "";
        var isNewDraft: any = !!state.settingsDraft!.isNew;
        var title: any = document.createElement("div");
        title.className = "sp-section-title";
        title.textContent = "Choose Card";
        container.appendChild(title);
        var panel: any = document.createElement("div");
        panel.className = "sp-panel";
        var idPrefix: any = c.isSub ? "sp-sp-inp-" : "sp-inp-";
        var requiredFields: any = [];
        function markDraftDirty(this: any) {
            cardEditorDraftController.markDirty(state.settingsDraft, draftKey);
        }
        function saveField(this: any, field?: any, val?: any) {
            markDraftDirty();
        }
        function fieldContainer(this: any, input?: any) {
            return input && input.closest ? input.closest(".sp-field") : null;
        }
        function clearFieldError(this: any, input?: any) {
            if (!input)
                return;
            input.classList.remove("sp-input-error");
            input.removeAttribute("aria-invalid");
            input.removeAttribute("aria-describedby");
            var field: any = fieldContainer(input);
            if (field)
                field.classList.remove("sp-field-invalid");
            var existing: any = field ? field.querySelector(".sp-field-error") : null;
            if (existing && existing.parentNode)
                existing.parentNode.removeChild(existing);
        }
        function showFieldError(this: any, input?: any, message?: any) {
            if (!input)
                return;
            var field: any = fieldContainer(input);
            input.classList.add("sp-input-error");
            input.setAttribute("aria-invalid", "true");
            if (field)
                field.classList.add("sp-field-invalid");
            var existing: any = field ? field.querySelector(".sp-field-error") : null;
            if (!existing && field) {
                existing = document.createElement("div");
                existing.className = "sp-field-error";
                existing.id = (input.id || "sp-field") + "-error";
                field.appendChild(existing);
            }
            if (existing) {
                existing.textContent = message || "Add an entity before saving.";
                input.setAttribute("aria-describedby", existing.id);
            }
        }
        function requireField(this: any, input?: any, message?: any, isActive?: any, hasValue?: any) {
            if (!input)
                return;
            requiredFields.push({
                input: input,
                message: message || "Add an entity before saving.",
                isActive: isActive || function (this: any) { return true; },
                hasValue: hasValue,
            });
            function fieldHasValue(this: any) {
                return hasValue ? hasValue(input.value) : Boolean(String(input.value || "").trim());
            }
            function maybeClearError(this: any) {
                if (!isActive || isActive()) {
                    if (fieldHasValue())
                        clearFieldError(input);
                }
                else {
                    clearFieldError(input);
                }
            }
            input.addEventListener("input", maybeClearError);
            input.addEventListener("change", maybeClearError);
        }
        function requireEntityDomain(this: any, input?: any, domains?: any, message?: any, isActive?: any) {
            if (!input || !domains || !domains.length)
                return;
            requiredFields.push({
                input: input,
                message: message || "Choose a compatible entity before saving.",
                isActive: isActive || function (this: any) { return true; },
                allowEmpty: true,
                isValid: function (this: any, value?: any) {
                    return entityMatchesDomains(value, domains);
                },
            });
            function maybeClearError(this: any) {
                var value: any = String(input.value || "").trim();
                if ((!isActive || isActive()) && value) {
                    if (entityMatchesDomains(value, domains))
                        clearFieldError(input);
                }
                else if (isActive && !isActive()) {
                    clearFieldError(input);
                }
            }
            input.addEventListener("input", maybeClearError);
            input.addEventListener("change", maybeClearError);
        }
        function validateSettingsDraft(this: any) {
            var validation: any = cardEditorValidationController.validateRequiredFields(requiredFields.map(function (this: any, rule?: any) {
                var value: any = String(rule.input.value || "").trim();
                return {
                    value: rule.input.value,
                    active: !rule.isActive || rule.isActive(),
                    present: rule.allowEmpty && !value
                        ? true
                        : rule.hasValue
                            ? Boolean(rule.hasValue(rule.input.value))
                            : rule.isValid
                                ? Boolean(value && rule.isValid(value))
                                : undefined,
                };
            }));
            var firstInvalid: any = validation.firstInvalidIndex >= 0 ? requiredFields[validation.firstInvalidIndex].input : null;
            for (var i: any = 0; i < requiredFields.length; i++) {
                var rule: any = requiredFields[i];
                if (rule.isActive && !rule.isActive()) {
                    clearFieldError(rule.input);
                    continue;
                }
                var value: any = String(rule.input.value || "").trim();
                if (!value && rule.allowEmpty)
                    continue;
                var isPresent: any = rule.hasValue
                    ? rule.hasValue(rule.input.value)
                    : Boolean(value);
                if (isPresent && (!rule.isValid || rule.isValid(value))) {
                    clearFieldError(rule.input);
                    continue;
                }
                showFieldError(rule.input, rule.message);
            }
            for (var j: any = 0; j < requiredFields.length; j++) {
                var validityRule: any = requiredFields[j];
                if (validityRule.isActive && !validityRule.isActive()) continue;
                if (validityRule.input.checkValidity && !validityRule.input.checkValidity()) {
                    showFieldError(validityRule.input, validityRule.input.validationMessage);
                    if (!firstInvalid) firstInvalid = validityRule.input;
                }
            }
            if (!firstInvalid)
                return true;
            openDisclosureForField(firstInvalid);
            firstInvalid.focus();
            return false;
        }
        function openDisclosureForField(this: any, input?: any) {
            if (!input || !input.closest)
                return;
            var disclosure: any = input.closest(".sp-disclosure");
            if (!disclosure)
                return;
            disclosure.classList.add("sp-open");
            var button: any = disclosure.querySelector(".sp-disclosure-button");
            if (button)
                button.setAttribute("aria-expanded", "true");
        }
        function validateConfigSize(this: any) {
            return validateSaveLimits().reason !== "config-size";
        }
        function validateImageCardLimit(this: any) {
            var count: any = imageCardCountWithCandidate({
                isSub: c.isSub,
                homeSlot: homeSlot,
                slot: slot,
                button: b,
            });
            var validation: any = cardEditorValidationController.validateSave({
                fields: [], isSubpage: c.isSub, serializedConfigLength: 0,
                imageCardCount: count, imageCardCapacity: imageSlotCapacity(),
            });
            if (validation.reason !== "image-limit")
                return true;
            showImageCardLimitBanner();
            return false;
        }
        function validateCardBackgroundImageLimit(this: any) {
            var count: any = cardBackgroundImageCountWithCandidate({
                isSub: c.isSub,
                homeSlot: state.editingSubpage,
                slot: slot,
                button: b,
            });
            if (count <= cardBackgroundImageLimit())
                return true;
            showCardBackgroundImageLimitBanner();
            return false;
        }
        function validateSaveLimits(this: any) {
            var validation: any = cardEditorValidationController.validateSave({
                fields: [], isSubpage: c.isSub, serializedConfigLength: new TextEncoder().encode(serializeButtonConfig(b)).length,
                configByteLimit: configPersistence.buttonConfigByteLimit(),
                imageCardCount: 0, imageCardCapacity: imageSlotCapacity(),
            });
            if (validation.reason === "config-size") {
                showBanner("Card settings are too large to save. Shorten confirmation text, labels, or entity IDs.", "error");
            }
            return validation;
        }
        function applyCardSizeConstraint(this: any, savedButton?: any) {
            var currentSize: any = c.sizes[slot] || CARD_SIZE_SINGLE;
            var nextSize: any = normalizeCardSizeForConfig(savedButton, currentSize);
            if (nextSize === currentSize)
                return false;
            if (nextSize === CARD_SIZE_SINGLE)
                delete c.sizes[slot];
            else
                c.sizes[slot] = nextSize;
            clearSpans(c.grid, c.maxSlots);
            applySpans(c.grid, c.sizes, c.maxSlots, layout.gridCols, c.maxSlotId);
            return true;
        }
        function saveResultSucceeded(this: any, result?: any) {
            return typeof result === "string" ? result === "saved" || result === "mirror-failed" : result !== false;
        }
        function applySettingsDraft(this: any) {
            if (isConfigLocked() || !state.settingsDraft || state.settingsDraft.key !== draftKey)
                return Promise.resolve(false);
            var draft: any = state.settingsDraft;
            if (draft.button.type === "subpage" && !codec.canCreateSubpage(homeSlot)) {
                showBanner("Subpages are not available at this level on this firmware.", "error");
                return Promise.resolve(false);
            }
            if (draft.generated) return interactions.saveGeneratedDraft(draft);
            const previous = c.buttons[bIdx];
            if (!draft.isNew && previous && !sameCardAction(previous, draft.button)) {
                draft.button.options = setCardExposure(draft.button.options, "", false);
            }
            const originalPages = structuredClone(state.subpages);
            const originalPending = { ...state.subpageSavePending };
            var originalGrid: any = c.grid.slice();
            var originalButtons: any = c.buttons.map(cloneButtonConfig);
            var originalSizes: any = Object.assign({}, c.sizes || {});
            var subpageHomeSlot: any = homeSlot;
            var originalMainSubpage: any = !c.isSub ? state.subpages[slot] : undefined;
            var originalSubpageOrder: any = c.isSub
                ? (getSubpage(subpageHomeSlot).order || []).slice() : null;
            var originalSubpagePending: any = c.isSub
                ? state.subpageSavePending[subpageHomeSlot] : undefined;
            function restoreDraftState(this: any) {
                c.grid.splice.apply(c.grid, [0, c.grid.length].concat(originalGrid));
                c.buttons.splice.apply(c.buttons, [0, c.buttons.length].concat(originalButtons));
                Object.keys(c.sizes || {}).forEach(function (key) { delete c.sizes[key]; });
                Object.assign(c.sizes, originalSizes);
                if (c.isSub) {
                    getSubpage(subpageHomeSlot).order = originalSubpageOrder;
                    if (originalSubpagePending === undefined)
                        delete state.subpageSavePending[subpageHomeSlot];
                    else
                        state.subpageSavePending[subpageHomeSlot] = originalSubpagePending;
                } else if (originalMainSubpage === undefined) {
                    delete state.subpages[slot];
                } else {
                    state.subpages[slot] = originalMainSubpage;
                }
                state.subpages = originalPages;
                state.subpageSavePending = originalPending;
                // Rollback replaces page objects; keep this open dialog bound
                // to the restored live arrays when the user retries Save.
                c = ctx(homeSlot);
                state.settingsDraft = draft;
                renderPreview();
            }
            var saved: any = cardEditorSaveController.apply(draft, {
                slot: slot, maxSlots: c.maxSlots, isSubpage: c.isSub,
                grid: c.grid, buttons: c.buttons,
            });
            if (!saved.accepted) {
                if (draft.isNew)
                    showBanner("That grid space is no longer available. Close this window and try again.", "error");
                return Promise.resolve(false);
            }
            var savedButton: any = saved.button;
            var originalSubpageOwner: any = originalButtons[slot - 1];
            const reconnectedSubpage = savedButton.type === "companion" && !savedButton.sensor &&
                cardOwnsSubpage(savedButton)
                ? reconnectAthenaShortcutSubpage(
                    state.subpages[childPageKey(c.isSub ? subpageHomeSlot : 0, slot)],
                    originalSubpageOwner?.entity, savedButton.entity)
                : null;
            var replacedFolderOwner: any = !c.isSub &&
                cardOwnsSubpage(originalSubpageOwner) &&
                !(isAppleShortcutsCard(originalSubpageOwner) && isAppleShortcutsCard(savedButton)) &&
                (!cardOwnsSubpage(savedButton) || originalSubpageOwner.type !== savedButton.type ||
                    originalSubpageOwner.entity !== savedButton.entity);
            var sizeChanged: any = !shortcutPage && applyCardSizeConstraint(savedButton);
            var orderChanged: any = !saved.saveSubpage && (saved.saveGrid || sizeChanged);
            const atomicEdit = configPersistence.beginAtomicEdit?.();
            var persistence: any;
            if (saved.saveSubpage)
                persistence = saveSubpageConfig(subpageHomeSlot);
            else if (saved.saveButton && orderChanged)
                persistence = configPersistence.saveButtonConfigAndOrder(slot, serializeGrid(state.grid));
            else if (saved.saveButton)
                persistence = configPersistence.saveButtonConfig(slot);
            else if (orderChanged)
                persistence = requestApi.postText(entityName("button_order"), serializeGrid(state.grid));
            else
                persistence = Promise.resolve("saved");
            return Promise.resolve(persistence).then(function (result: any) {
                if (!saveResultSucceeded(result)) {
                    restoreDraftState();
                    return false;
                }
                var cleanup: any = Promise.resolve("saved");
                if (replacedFolderOwner && !reconnectedSubpage) {
                    delete state.subpages[slot];
                    Object.keys(state.subpages).forEach(key => {
                        if (Number(key) > 32 && parentPageKey(Number(key)) === Number(slot)) delete state.subpages[Number(key)];
                    });
                    cleanup = configPersistence.saveSubpageEntity(slot);
                }
                return Promise.resolve(cleanup).then(function (cleanupResult: any) {
                    if (!saveResultSucceeded(cleanupResult)) {
                        restoreDraftState();
                        return false;
                    }
                    var savedTypeDef: any = cardRegistry.definitions[savedButton.type || ""];
                    var afterSave: any = savedTypeDef && savedTypeDef.afterSave
                        ? savedTypeDef.afterSave(savedButton, slot, { isSub: c.isSub, page: subpageHomeSlot, reconnectedSubpage })
                        : "saved";
                    return Promise.resolve(afterSave).then(function (afterSaveResult: any) {
                        if (!saveResultSucceeded(afterSaveResult)) {
                            restoreDraftState();
                            return false;
                        }
                        state.settingsDraft = null;
                        renderPreview();
                        return true;
                    });
                });
            }).then(async (ok: boolean) => {
                const committed = atomicEdit ? await atomicEdit.finish(ok) : ok;
                if (!committed) restoreDraftState();
                else if (draft.isNew && companionPresetPageKind(savedButton.options)) await codec.refreshNativePages();
                return committed;
            }).catch(function () {
                atomicEdit?.cancel();
                restoreDraftState();
                showBanner("Could not save the configuration. Check the connection and try again.", "error");
                return false;
            });
        }
        function bindField(this: any, input?: any, field?: any, rerender?: any) {
            function syncValue(this: any) {
                if (b[field] === input.value)
                    return;
                b[field] = input.value;
                markDraftDirty();
                if (rerender)
                    renderPreview();
            }
            input.addEventListener("input", function (this: any) {
                syncValue();
            });
            input.addEventListener("change", syncValue);
            input.addEventListener("blur", syncValue);
            input.addEventListener("keydown", function (this: any, e?: any) {
                if (e.key === "Enter") {
                    syncValue();
                    this.blur();
                }
            });
        }
        function makeIconPicker(this: any, pickerId?: any, inputId?: any, currentVal?: any, onSelect?: any, labelText?: any, includeAuto = true) {
            var icf: any = document.createElement("div");
            icf.className = "sp-field";
            if (labelText === "On Icon")
                icf.classList.add("sp-icon-on-field");
            icf.appendChild(fieldLabel(labelText || "Icon", inputId));
            var picker: any = document.createElement("div");
            picker.className = "sp-icon-picker";
            if (pickerId)
                picker.id = pickerId;
            picker.appendChild(mdiIcon(currentVal, "sp-icon-picker-preview mdi"));
            var input: any = document.createElement("input");
            input.className = "sp-icon-picker-input";
            if (inputId)
                input.id = inputId;
            input.type = "text";
            input.placeholder = "Search icons\u2026";
            input.value = currentVal || "";
            input.autocomplete = "off";
            picker.appendChild(input);
            var dropdown: any = document.createElement("div");
            dropdown.className = "sp-icon-dropdown";
            picker.appendChild(dropdown);
            icf.appendChild(picker);
            iconPicker.init(picker, currentVal, onSelect, includeAuto);
            return icf;
        }
        function entityField(this: any, labelText?: any, inputId?: any, value?: any, placeholder?: any, domains?: any, bindName?: any, rerender?: any, requiredMessage?: any) {
            var input: any = entityInput(inputId, value, placeholder, domains);
            var field: any = fieldWithControl(labelText, inputId, input);
            if (bindName)
                bindField(input, bindName, rerender);
            if (requiredMessage)
                requireField(input, requiredMessage);
            return {
                field: field,
                input: input,
            };
        }
        function textField(this: any, labelText?: any, inputId?: any, value?: any, placeholder?: any, bindName?: any, rerender?: any) {
            var input: any = textInput(inputId, value, placeholder);
            var field: any = fieldWithControl(labelText, inputId, input);
            if (bindName)
                bindField(input, bindName, rerender);
            return {
                field: field,
                input: input,
            };
        }
        function toggleSection(this: any, labelText?: any, inputId?: any, checked?: any) {
            return {
                toggle: toggleRow(labelText, inputId, checked),
                section: condField(),
            };
        }
        function precisionField(this: any, inputId?: any, value?: any, onChange?: any) {
            return selectField("Unit Precision", inputId, [
                ["0", "10"],
                ["1", "10.2"],
                ["2", "10.21"],
            ], value || "0", onChange);
        }
        function clearAutomaticTypeDefaults(this: any) {
            var draft: any = state.settingsDraft;
            var automatic: any = draft && draft.key === draftKey && draft.autoSelectedButton;
            if (!isNewDraft || !automatic)
                return;
            var empty: any = emptyButtonConfig();
            ["entity", "label", "icon", "icon_on", "sensor", "unit", "precision", "options"].forEach(function (this: any, field?: any) {
                if (b[field] === automatic[field])
                    b[field] = empty[field];
            });
            draft.autoSelectedButton = null;
        }
        function selectCardType(this: any, newType?: any, applicationPreset?: { id: string; label: string }) {
            var previousCardOptions = b.options;
            var pickerType: any = newType;
            newType = defaultButtonTypeForPicker(newType);
            var wasNewDraftWithoutType: any = isNewDraft && state.settingsDraft &&
                state.settingsDraft.key === draftKey && !state.settingsDraft.typeSelected;
            var keepMediaEntity: any = pickerType === "media_control" && b.type === "media";
            clearAutomaticTypeDefaults();
            if (isNewDraft && b.type === "action" && newType !== "action") {
                b.sensor = "";
                b.unit = "";
                b.precision = "";
                b.options = "";
            }
            b.type = newType;
            if (state.settingsDraft && state.settingsDraft.key === draftKey) {
                state.settingsDraft.typeSelected = true;
            }
            var td: any = cardRegistry.definitions[newType];
            if (td && td.onSelect && !keepMediaEntity)
                td.onSelect(b);
            var pickerDefinition: any = cardRegistry.definitions[pickerType];
            if (pickerDefinition && pickerDefinition !== td && pickerDefinition.onSelect && !keepMediaEntity)
                pickerDefinition.onSelect(b);
            if (pickerType === "media_control") {
                b.sensor = "cover_art";
                b.label = "Cover Art";
                b.icon = "Auto";
                b.icon_on = "Auto";
                b.unit = "";
                b.precision = "";
                b.options = "";
            }
            if (applicationPreset) {
                b.entity = applicationPreset.id;
                b.label = applicationPreset.label;
                if (codec.canCreateSubpage(homeSlot)) b._modalSettingsOpen = true;
            }
            b.options = preserveCardColorOptions(previousCardOptions, b.options);
            if (wasNewDraftWithoutType && state.settingsDraft && state.settingsDraft.key === draftKey) {
                state.settingsDraft.autoSelectedButton = cloneButtonConfig(b);
            }
            saveField("type", b.type);
            renderButtonSettings();
        }
        function renderCardTypeGrid(this: any, isSub?: any, selectedTypeKey?: any) {
            var field: any = document.createElement("div");
            field.className = "sp-field sp-card-type-picker-field";
            var hasCompanion: any = !!layout.config.features?.companion;
            var hasHomeAssistant: any = connectorState.homeAssistantEnabled();
            var availableConnectors: Array<[CardPickerConnector, string]> =
                cardPickerConnectors(hasHomeAssistant, hasCompanion);
            var activeConnector: CardPickerConnector = hasHomeAssistant || !hasCompanion
                ? "home_assistant"
                : "mac_companion";
            if (availableConnectors.length > 1) {
                var tabs: any = document.createElement("div");
                tabs.className = "sp-card-type-tabs";
                tabs.setAttribute("role", "tablist");
                availableConnectors.forEach(function (this: any, tabDef?: any) {
                    var tab: any = document.createElement("button");
                    tab.type = "button";
                    tab.className = "sp-card-type-tab";
                    tab.textContent = tabDef[1];
                    tab.setAttribute("role", "tab");
                    tab.setAttribute("aria-selected", tabDef[0] === activeConnector ? "true" : "false");
                    tab.addEventListener("click", function (this: any) {
                        activeConnector = tabDef[0];
                        tabs.querySelectorAll(".sp-card-type-tab").forEach(function (this: any, other?: any) {
                            other.setAttribute("aria-selected", other === tab ? "true" : "false");
                        });
                        renderOptions();
                    });
                    tabs.appendChild(tab);
                });
                field.appendChild(tabs);
            }
            const picker = document.createElement("div");
            picker.id = "sp-card-type-picker";
            const mainTitle = title.textContent;
            type PickerGroup = "obs_group" | "apple_shortcuts_group" | "companion_folder" | "companion_window";
            let openGroup: PickerGroup | null = null;
            const isShortcutOption = (key: string) => key === "companion_apple_shortcuts" || key === "companion_apple_shortcut";
            type PickerOption = CardPickerOption & { applicationPreset?: { id: string; label: string } };
            function pickerButton(o: PickerOption, select: () => void) {
                const item = document.createElement("button");
                item.type = "button";
                item.className = "sp-card-type-option";
                item.disabled = o.disabled;
                item.setAttribute("data-card-type", o.key);
                item.setAttribute("aria-label", o.label + " card type");
                const icon = mdiIcon(o.icon, "sp-card-type-icon mdi");
                item.appendChild(icon);
                if (o.applicationPreset) {
                    void companionAppIconPreviewData(o.applicationPreset.id, "", document).then(preview => {
                        if (!preview || !item.isConnected) return;
                        const image = document.createElement("img");
                        image.className = "sp-card-type-icon sp-card-type-app-icon";
                        image.src = preview.dataUrl;
                        image.alt = "";
                        icon.replaceWith(image);
                    });
                }
                const copy = document.createElement("span");
                copy.className = "sp-card-type-copy";
                copy.appendChild(textSpan(o.label, "sp-card-type-title"));
                copy.appendChild(textSpan(o.description, "sp-card-type-description"));
                item.appendChild(copy);
                item.addEventListener("click", select);
                return item;
            }
            const back = createActionButton("sp-action-btn sp-cancel-btn sp-card-type-back", "Back to card types", "chevron-left");
            back.addEventListener("click", () => {
                const previousGroup = openGroup;
                openGroup = null;
                renderOptions();
                picker.querySelector<HTMLElement>(`[data-card-type="${previousGroup}"]`)?.focus();
            });
            function openPickerGroup(group: PickerGroup) {
                openGroup = group;
                renderOptions();
                back.focus();
            }
            function renderGrid(options: readonly PickerOption[], heading?: string) {
                const grid = document.createElement("div");
                grid.className = "sp-card-type-grid";
                for (const option of options) {
                    grid.appendChild(pickerButton(option, () => {
                        if (!openGroup && (option.key === "companion_folder" ||
                            (windowSubpageKey && option.key === "companion_window"))) {
                            openPickerGroup(option.key);
                        } else {
                            selectCardType(option.applicationPreset ? "companion_app" : option.key, option.applicationPreset);
                        }
                    }));
                }
                if (heading) {
                    const section = document.createElement("section");
                    section.setAttribute("aria-label", heading);
                    const label = document.createElement("h3");
                    label.className = "sp-card-type-heading";
                    label.textContent = heading;
                    section.append(label, grid);
                    picker.appendChild(section);
                } else {
                    picker.appendChild(grid);
                }
                return grid;
            }
            function renderOptions() {
                picker.replaceChildren();
                title.textContent = openGroup === "obs_group" ? "OBS Studio" :
                    openGroup === "apple_shortcuts_group" ? "Apple Shortcuts" :
                    openGroup === "companion_window" ? "Window Management" :
                    openGroup === "companion_folder" ? windowsCompanion ? "File Explorer" : "File Folder" : mainTitle;
                const options: CardPickerOption[] = buttonTypePickerOptionList(!!isSub, selectedTypeKey, activeConnector)
                    .filter(option => !windowsCompanion || !MAC_ONLY_CARD_TYPES.has(option.key));
                const obsOptions = options.filter(option => option.key.startsWith("companion_obs"));
                const shortcutOptions: PickerOption[] = options.filter(option => isShortcutOption(option.key));
                const appOption = options.find(option => option.key === "companion_app");
                if (openGroup === "apple_shortcuts_group") {
                    picker.before(back);
                    if (appOption) shortcutOptions.push({
                        ...appOption, key: "apple_shortcuts_open_app", label: "Open the Shortcuts App",
                        description: "Add an Applications card that opens the Shortcuts app.",
                        applicationPreset: { id: APPLE_SHORTCUTS_APP_ID, label: "Shortcuts" },
                    });
                    renderGrid(shortcutOptions);
                    return;
                }
                if (openGroup === "companion_folder") {
                    picker.before(back);
                    const folderOption = options.find(option => option.key === "companion_folder");
                    const folderOptions: PickerOption[] = [];
                    const canAddSubpage = codec.canCreateSubpage(homeSlot);
                    if (appOption) folderOptions.push({
                        ...appOption, key: "finder_open_app", label: windowsCompanion ? "Open File Explorer" : "Open folder subpage",
                        description: canAddSubpage ? "Add a card with a subpage of approved folders."
                            : "This page can’t contain another subpage.",
                        disabled: appOption.disabled || !canAddSubpage,
                        applicationPreset: { id: "com.apple.finder", label: windowsCompanion ? "File Explorer" : "File Folder" },
                    });
                    if (folderOption) folderOptions.push({
                        ...folderOption, label: "Open a folder",
                        description: "Add a shortcut to a single approved folder.",
                    });
                    renderGrid(folderOptions);
                    return;
                }
                if (openGroup === "companion_window") {
                    picker.before(back);
                    const action = options.find(option => option.key === "companion_window");
                    const subpage = options.find(option => option.key === windowSubpageKey);
                    if (action) renderGrid([{ ...action, label: "Window Action" }], "Card types");
                    if (subpage) renderGrid([subpage], "Grouped pages");
                    return;
                }
                if (openGroup === "obs_group") {
                    picker.before(back);
                    const isPage = (option: CardPickerOption) => defaultButtonTypeForPicker(option.key) === "subpage";
                    const cards: PickerOption[] = obsOptions.filter(option => !isPage(option));
                    if (appOption && !windowsCompanion) cards.push({
                        ...appOption, key: "obs_open_app", label: "Open the OBS Studio App",
                        description: "Add an Applications card that opens OBS Studio.",
                        applicationPreset: { id: "com.obsproject.obs-studio", label: "OBS Studio" },
                    });
                    renderGrid(cards, "Card types");
                    const pages = obsOptions.filter(isPage);
                    if (pages.length) renderGrid(pages, "Grouped pages");
                    return;
                }
                back.remove();
                const windowsDescriptions: Record<string, string> = {
                    companion_app: "Launch a Windows app and set up a subpage for its keyboard shortcuts.",
                    companion_folder: "Open File Explorer or an approved folder.",
                    companion_output_volume: "Control speaker and microphone levels.",
                    companion_output_mute: "Mute or unmute Windows sound output.",
                    companion_input_mute: "Mute or unmute the Windows microphone.",
                    companion_mac_lock: "Lock the paired Windows PC.",
                    companion_shortcut: "Run a keyboard shortcut on Windows.",
                    companion_subpage: "Open a nested page of Companion cards.",
                    companion_url: "Open a URL on the paired Windows PC.",
                };
                const grid = renderGrid(options.filter(option => !option.key.startsWith("companion_obs") &&
                    !isShortcutOption(option.key) && option.key !== "companion_window_subpage" &&
                    option.key !== "companion_mac_window_subpage").map(option => windowsCompanion
                        ? { ...option, label: option.key === "companion_folder" ? "Folders" : option.label,
                            description: windowsDescriptions[option.key] ?? option.description } : option));
                const groupButton = (key: "obs_group" | "apple_shortcuts_group", label: string, icon: string, description: string) =>
                    pickerButton({ key, label, icon, description, disabled: false, connector: "mac_companion" },
                        () => openPickerGroup(key));
                if (shortcutOptions.length) {
                    grid.prepend(groupButton("apple_shortcuts_group", "Apple Shortcuts", "flash",
                        "Add a shortcut, a page of shortcuts, or a card that opens the app."));
                }
                if (obsOptions.length) {
                    grid.appendChild(groupButton("obs_group", "OBS Studio", "monitor-multiple", "Add scene, audio, and broadcast controls."));
                }
            }
            field.appendChild(picker);
            renderOptions();
            return field;
        }
        function renderActiveDisplaySettings(this: any, panel?: any, button?: any, idPrefix?: any) {
            var hasIconOn: any = button.icon_on && button.icon_on !== "Auto";
            var hasSensor: any = !!button.sensor;
            var activeEnabled: any = hasIconOn || hasSensor || !!button._whenOnActive;
            var activeMode: any = button._whenOnMode || (hasSensor ? "sensor" : "icon");
            var activeToggle: any = toggleRow("Active Display", idPrefix + "whenon-toggle", activeEnabled);
            panel.appendChild(activeToggle.row);
            var activeFields: any = condField();
            if (activeEnabled)
                activeFields.classList.add("sp-visible");
            var modeControl: any = segmentControl([
                ["icon", "On Icon"],
                ["sensor", "Numeric"],
            ], activeMode, function (this: any, mode?: any) {
                setActiveDisplayMode(mode);
            });
            activeFields.appendChild(modeControl.segment);
            var iconSection: any = condField();
            if (activeMode === "icon")
                iconSection.classList.add("sp-visible");
            var iconOnPicker: any = makeIconPicker(idPrefix + "icon-on-picker", idPrefix + "icon-on", hasIconOn ? button.icon_on : "Auto", function (this: any, opt?: any) {
                button.icon_on = opt;
                saveField("icon_on", opt);
            }, "On Icon");
            iconSection.appendChild(iconOnPicker);
            activeFields.appendChild(iconSection);
            var sensorSection: any = condField();
            if (activeMode === "sensor")
                sensorSection.classList.add("sp-visible");
            var sensorField: any = entityField("Sensor Entity", idPrefix + "sensor", button.sensor, "e.g. sensor.printer_percent_complete", ["sensor", "binary_sensor", "text_sensor"], "sensor", true);
            sensorSection.appendChild(sensorField.field);
            var unitField: any = textField("Unit", idPrefix + "unit", button.unit, "e.g. %", "unit", false);
            sensorSection.appendChild(unitField.field);
            var precision: any = precisionField(idPrefix + "precision", button.precision || "0", function (this: any) {
                button.precision = this.value === "0" ? "" : this.value;
                saveField("precision", button.precision);
            });
            sensorSection.appendChild(precision.field);
            activeFields.appendChild(sensorSection);
            panel.appendChild(activeFields);
            function syncIconPicker(this: any, value?: any) {
                if (value === "Auto") {
                    var autoPreview: any = iconOnPicker.querySelector(".sp-icon-picker-preview");
                    if (autoPreview)
                        autoPreview.className = "sp-icon-picker-preview mdi mdi-cog";
                    var autoInput: any = iconOnPicker.querySelector(".sp-icon-picker-input");
                    if (autoInput)
                        autoInput.value = "Auto";
                    return;
                }
                var picker: any = iconOnPicker.querySelector(".sp-icon-picker");
                if (picker && picker._setIcon) {
                    picker._setIcon(value);
                    return;
                }
                var preview: any = iconOnPicker.querySelector(".sp-icon-picker-preview");
                if (preview)
                    preview.className = "sp-icon-picker-preview mdi mdi-" + iconSlug(value);
                var input: any = iconOnPicker.querySelector(".sp-icon-picker-input");
                if (input)
                    input.value = value;
            }
            function resetSensorFields(this: any) {
                sensorField.input.value = "";
                unitField.input.value = "";
                precision.select.value = "0";
                button.sensor = "";
                button.unit = "";
                button.precision = "";
                saveField("sensor", "");
                saveField("unit", "");
                saveField("precision", "");
            }
            function setActiveDisplayMode(this: any, mode?: any) {
                activeMode = mode;
                button._whenOnActive = true;
                button._whenOnMode = mode;
                modeControl.buttons.icon.classList.toggle("active", mode === "icon");
                modeControl.buttons.sensor.classList.toggle("active", mode === "sensor");
                iconSection.classList.toggle("sp-visible", mode === "icon");
                sensorSection.classList.toggle("sp-visible", mode === "sensor");
                if (mode === "icon") {
                    resetSensorFields();
                }
                else {
                    button.icon_on = "Auto";
                    saveField("icon_on", "Auto");
                    syncIconPicker("Auto");
                }
            }
            activeToggle.input.addEventListener("change", function (this: any) {
                if (this.checked) {
                    button._whenOnActive = true;
                    activeFields.classList.add("sp-visible");
                }
                else {
                    button._whenOnActive = false;
                    button._whenOnMode = null;
                    activeFields.classList.remove("sp-visible");
                    resetSensorFields();
                    button.icon_on = "Auto";
                    saveField("icon_on", "Auto");
                    syncIconPicker("Auto");
                }
            });
        }
        function settingsSaveButton(): HTMLButtonElement {
            const saveBtn = createActionButton("sp-action-btn sp-save-btn", "Save");
            saveBtn.addEventListener("click", async () => {
                if (saveBtn.disabled || isConfigLocked() || state.settingsDraft?.button !== b) return;
                if (shortcutPage) {
                    if (!state.settingsDraft?.dirty) {
                        closeSettings();
                        return;
                    }
                    c = ctx(homeSlot);
                    const owner = c.buttons[slot - 1];
                    if (state.editingSubpage !== shortcutPage || !editableAppShortcutPage(owner) ||
                        owner.entity !== b.entity || owner.type !== b.type || !codec.canCreateSubpage(homeSlot)) {
                        showBanner("This app subpage has changed. Reopen its shortcut settings to try again.", "error");
                        return;
                    }
                    const selectionOption = isAppleShortcutsPage(owner) ? APPLE_SHORTCUTS_HIDDEN_OPTION : COMPANION_APP_SHORTCUTS_TABS_OPTION;
                    const options = setConfigOptionValue(owner.options, selectionOption, configOptionValue(b.options, selectionOption));
                    EspDesktopModel.copyCardConfig(b, {
                        ...owner, options, _appleShortcutTabs: b._appleShortcutTabs, _appShortcutSelectionChanged: true,
                    });
                }
                if (!validateSettingsDraft() || !validateImageCardLimit() || !validateConfigSize()) return;
                saveBtn.disabled = true;
                if (await applySettingsDraft()) {
                    closeSettings();
                    return;
                }
                saveBtn.disabled = false;
            });
            return saveBtn;
        }
        if (shortcutPage) {
            const renderShortcuts = cardRegistry.definitions.companion?.renderAppShortcutSettings;
            if (!renderShortcuts || !editableAppShortcutPage(liveButton) || liveButton.entity !== b.entity || liveButton.type !== b.type) {
                closeSettings();
                return;
            }
            title.textContent = isAppleShortcutsPage(b) ? "Edit Apple Shortcuts" : "Edit Keyboard Shortcuts";
            if (windowsCompanion && isAppleShortcutsPage(b)) {
                const note = document.createElement("p");
                note.className = "sp-setting-note";
                note.textContent = "This page requires the macOS companion.";
                panel.appendChild(note);
            }
            panel.classList.add("sp-app-subpage-settings");
            renderShortcuts(panel, b, shortcutPage, { idPrefix, saveField }, true);
            const footer = document.createElement("div");
            footer.className = "sp-btn-row sp-btn-row--save";
            const cancel = createActionButton("sp-action-btn sp-cancel-btn", "Cancel");
            cancel.addEventListener("click", closeSettings);
            footer.append(cancel, settingsSaveButton());
            container.append(panel, footer);
            panel.scrollTop = scrollTop;
            return;
        }
        var isNewDraftWithoutType: any = isNewDraft && !state.settingsDraft?.typeSelected;
        var rawTypeDef: any = isNewDraftWithoutType ? null : (cardRegistry.definitions[b.type || ""] || cardRegistry.definitions[""]);
        var typeDef: any = rawTypeDef;
        {
            var selectedTypeKey: any = isNewDraftWithoutType
                ? null
                : buttonTypeRegistryValue(rawTypeDef, "pickerKey", "") || (b.type || "");
            if (isNewDraftWithoutType) {
                if (settingsModal)
                    settingsModal.classList.add("sp-card-type-picker-open");
                panel.appendChild(renderCardTypeGrid(c.isSub, selectedTypeKey));
                container.appendChild(panel);
                return;
            }
            title.textContent = obsAudioType ? "Audio Controls" : cardSettingsTitle(rawTypeDef, b);
        }
        const soundType = (buttonTypeRegistryValue(rawTypeDef, "pickerKey", "") || b.type) === "companion_output_volume";
        if (windowsCompanion && (MAC_ONLY_CARD_TYPES.has(b.type) || isAppleShortcutsCard(b) || isAppleShortcutsPage(b) ||
            b.entity === APPLE_SHORTCUTS_APP_ID || (b.type === "companion" && companionSavedCardMode(b) === "dictation"))) {
            const macOnlyNotice = document.createElement("p");
            macOnlyNotice.className = "sp-setting-note";
            macOnlyNotice.textContent = "This card requires the macOS companion.";
            panel.appendChild(macOnlyNotice);
        }
        var typeHelpers: any = {
            makeIconPicker: makeIconPicker,
            iconPickerField: makeIconPicker,
            fieldWithControl: fieldWithControl,
            selectField: selectField,
            entityField: entityField,
            textField: textField,
            segmentControl: segmentControl,
            toggleSection: toggleSection,
            disclosureSection: disclosureSection,
            markCardPrimaryField: markCardPrimaryField,
            precisionField: precisionField,
            fieldLabel: fieldLabel,
            textInput: textInput,
            entityInput: entityInput,
            bindField: bindField,
            saveField: saveField,
            applyCardMetadataFields: applyCardMetadataFields,
            renderCardModeSelector: renderCardModeSelector,
            renderCardLargeNumbersToggle: renderCardLargeNumbersToggle,
            syncCardLargeNumbersToggle: syncCardLargeNumbersToggle,
            renderCardEntityField: renderCardEntityField,
            renderCardTextField: renderCardTextField,
            renderCardNumberField: renderCardNumberField,
            renderCardIconPicker: renderCardIconPicker,
            renderCardIconPair: renderCardIconPair,
            renderCardOptionToggle: renderCardOptionToggle,
            renderCardActiveColorToggle: renderCardActiveColorToggle,
            renderBasicCardFields: renderBasicCardFields,
            renderCardSegmentControl: renderCardSegmentControl,
            renderCardBackgroundControl: renderCardBackgroundControl,
            requireField: requireField,
            requireEntityDomain: requireEntityDomain,
            clearFieldError: clearFieldError,
            toggleRow: toggleRow,
            cardSize: c.sizes[slot] || 1,
            idPrefix: idPrefix,
            isSub: c.isSub,
            homeAssistantEnabled: connectorState.homeAssistantEnabled,
            homeAssistantConfigured: connectorState.homeAssistantConfigured,
        };
        if (obsAudioType) {
            const subtype = selectField("Type", idPrefix + "obs-audio-type", [
                ["companion_obs_fader", "Level"],
                ["companion_obs_mic", "Input State"],
                ["companion_obs_cough", "Cough"],
            ], obsAudioType, (event: Event) => selectCardType((event.currentTarget as HTMLSelectElement).value));
            panel.appendChild(subtype.field);
            markCardPrimaryField(subtype.field, "type");
        } else if (soundType) {
            const audioSubtypes: [string, string][] = [
                ["companion_output_volume", "Audio Output"],
                ["companion_output_mute", "Output Mute"],
                ["companion_app_volume", "Output per application"],
                ["companion_input_volume", "Audio Input"],
                ["companion_input_mute", "Input State"],
                ["companion_cough", "Input Cough"],
                ["companion_input_device", "Input per device level"],
            ];
            const subtype = selectField("Type", idPrefix + "audio-type", audioSubtypes, b.type,
                (event: Event) => selectCardType((event.currentTarget as HTMLSelectElement).value));
            panel.appendChild(subtype.field);
            markCardPrimaryField(subtype.field, "type");
        }
        if (typeDef && typeDef.renderSettingsBeforeLabel &&
            (!c.isSub || buttonTypeRegistryValue(typeDef, "allowInSubpage", false))) {
            typeDef.renderSettingsBeforeLabel(panel, b, slot, typeHelpers);
        }
        if (!typeDef || !typeDef.hideLabel) {
            var lf: any = document.createElement("div");
            lf.className = "sp-field";
            lf.appendChild(fieldLabel("Label", idPrefix + "label"));
            var labelPlaceholder: any = (typeDef && typeDef.labelPlaceholder) || "e.g. Kitchen";
            var labelInp: any = textInput(idPrefix + "label", b.label, labelPlaceholder);
            lf.appendChild(labelInp);
            panel.appendChild(lf);
            bindField(labelInp, "label", true);
        }
        if (typeDef && typeDef.renderSettings &&
            (!c.isSub || buttonTypeRegistryValue(typeDef, "allowInSubpage", false))) {
            typeDef.renderSettings(panel, b, slot, typeHelpers);
        }
        else {
            // Toggle fallback: entity, icons, sensor data
            var ef: any = document.createElement("div");
            ef.className = "sp-field";
            ef.appendChild(fieldLabel("Entity", idPrefix + "entity"));
            var entityInp: any = entityInput(idPrefix + "entity", b.entity, "e.g. light.kitchen", [
                "light", "switch", "input_boolean", "fan"
            ]);
            ef.appendChild(entityInp);
            panel.appendChild(ef);
            markCardPrimaryField(ef, "entity");
            bindField(entityInp, "entity", true);
            requireField(entityInp, "Add an entity before saving.");
            panel.appendChild(makeIconPicker(idPrefix + "icon-picker", idPrefix + "icon", b.icon || "Auto", function (this: any, opt?: any) {
                b.icon = opt;
                saveField("icon", opt);
            }, "Off Icon"));
            renderActiveDisplaySettings(panel, b, idPrefix);
            var patternField: any = selectField("On State Pattern", idPrefix + "on-pattern", [
                ["", "Solid"],
                ["stripes", "Stripes"],
            ], cardOnPattern(b), function (this: any) {
                setCardOnPattern(b, this.value);
                saveField("options", b.options);
                renderPreview();
            });
            panel.appendChild(patternField.field);
        }
        let colourControls: ReturnType<typeof renderColourSettings> | undefined;
        if (b.type !== "image" && b.type !== "wifi_qr_card") {
            colourControls = renderColourSettings(panel, idPrefix, () =>
                configOptionValue(b.options, "card_off_color") || defaultCardBackgroundColor(b.type || "", state),
                (hex: string) => {
                    b.options = setCardColor(b.options, hex);
                    activeColorPicker._syncColor();
                    saveField("options", b.options);
                    renderPreview();
                }, () => {
                    b.options = setCardColor(withoutCardColorOptions(b.options), "");
                    customActiveColor = "";
                    syncActiveColorControls();
                    saveField("options", b.options);
                    renderPreview();
                });
            var activeColorField = document.createElement("div");
            activeColorField.className = "sp-field";
            activeColorField.appendChild(fieldLabel("Active state colour", idPrefix + "active-colour"));
            var customActiveColor = configOptionValue(b.options, "card_on_color");
            var activeColorTabs = segmentControl([
                ["matching", "Matching"], ["theme", "Global"], ["custom", "Custom"],
            ], cardActiveColorMode(b.options), function (mode: "matching" | "theme" | "custom") {
                b.options = setCardActiveColor(b.options, mode, customActiveColor);
                syncActiveColorControls();
                saveField("options", b.options);
                renderPreview();
            });
            activeColorTabs.segment.id = idPrefix + "active-colour";
            activeColorTabs.segment.setAttribute("role", "group");
            activeColorTabs.segment.setAttribute("aria-label", "Active state colour");
            activeColorField.appendChild(activeColorTabs.segment);
            var activeColorPicker = createColorSwatches(() => customActiveColor || cardActiveColor(b.options, state.onColor), function (hex) {
                customActiveColor = hex;
                b.options = setCardActiveColor(b.options, "custom", hex);
                saveField("options", b.options);
                renderPreview();
            }, "Active state colour presets", "active");
            activeColorField.appendChild(activeColorPicker);
            function syncActiveColorControls() {
                var mode = cardActiveColorMode(b.options);
                for (var key in activeColorTabs.buttons) {
                    activeColorTabs.buttons[key].classList.toggle("active", key === mode);
                    activeColorTabs.buttons[key].setAttribute("aria-pressed", String(key === mode));
                }
                activeColorPicker.style.display = mode === "custom" ? "" : "none";
                activeColorPicker._syncColor();
            }
            syncActiveColorControls();
            colourControls.editor.appendChild(activeColorField);
            var unavailableField = document.createElement("div");
            unavailableField.className = "sp-field";
            unavailableField.appendChild(fieldLabel("When unavailable", idPrefix + "unavailable-colour"));
            var unavailableColor = configOptionValue(b.options, "card_unavailable_color");
            var unavailablePicker = createColorSwatches(
                () => unavailableColor || "3A3A3A",
                (hex: string) => {
                    unavailableColor = hex;
                    b.options = setConfigOptionValue(b.options, "card_unavailable_color", hex);
                    saveField("options", b.options);
                    renderPreview();
                }, "Unavailable colour presets", "standard");
            unavailableField.appendChild(unavailablePicker);
            var unavailableNote: any = document.createElement("p");
            unavailableNote.className = "sp-setting-note";
            unavailableNote.textContent = "Used when the companion or entity is unavailable.";
            unavailableField.appendChild(unavailableNote);
            colourControls.editor.appendChild(unavailableField);
        }
        groupCardSettingsFields(panel, idPrefix);
        if (colourControls) {
            const backgroundColour = colourControls;
            var backgroundTabs: ReturnType<typeof segmentControl>;
            function showBackgroundMode(mode: string) {
                backgroundColour.editor.hidden = mode !== "colour";
                backgroundColour.reset.hidden = mode !== "colour";
                imageControls.field.hidden = mode !== "image";
                for (const key of ["colour", "image"]) {
                    const tab = backgroundTabs.buttons[key];
                    tab.classList.toggle("active", key === mode);
                    tab.setAttribute("aria-selected", String(key === mode));
                    tab.tabIndex = key === mode ? 0 : -1;
                }
            }
            var imageControls = renderCardBackgroundControl(backgroundColour.section, b, {
                ...typeHelpers,
                onBackgroundChange() {
                    showBackgroundMode(cardBackgroundImage(b) ? "image" : "colour");
                },
            });
            if (imageControls) {
                backgroundColour.button.querySelector("span").textContent = "Background";
                backgroundTabs = segmentControl([["colour", "Colour"], ["image", "Image"]], "colour", (mode: string) => {
                    if (mode === "colour" && cardBackgroundImage(b)) imageControls.clear();
                    showBackgroundMode(mode);
                });
                backgroundTabs.segment.setAttribute("role", "tablist");
                backgroundTabs.segment.setAttribute("aria-label", "Card background");
                for (const key of ["colour", "image"]) {
                    const tab = backgroundTabs.buttons[key];
                    const content = key === "colour" ? backgroundColour.editor : imageControls.field;
                    tab.id = idPrefix + "background-" + key + "-tab";
                    tab.setAttribute("role", "tab");
                    content.id = idPrefix + "background-" + key + "-panel";
                    content.setAttribute("role", "tabpanel");
                    content.setAttribute("aria-labelledby", tab.id);
                    tab.setAttribute("aria-controls", content.id);
                }
                backgroundTabs.segment.addEventListener("keydown", (event: KeyboardEvent) => {
                    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                    event.preventDefault();
                    const key = event.key === "Home" ? "colour" : event.key === "End" ? "image"
                        : event.target === backgroundTabs.buttons.colour ? "image" : "colour";
                    backgroundTabs.buttons[key].click();
                    backgroundTabs.buttons[key].focus();
                });
                backgroundColour.section.insertBefore(backgroundTabs.segment, backgroundColour.editor);
                showBackgroundMode(cardBackgroundImage(b) ? "image" : "colour");
            }
        }
        Object.keys(openDisclosureIds).forEach(function (this: any, id?: any) {
            var disclosureButton: any = document.getElementById(id);
            if (!disclosureButton || !container.contains(disclosureButton)) return;
            var disclosure: any = disclosureButton.closest(".sp-disclosure");
            if (!disclosure) return;
            disclosure.classList.add("sp-open");
            disclosureButton.setAttribute("aria-expanded", "true");
        });
        var saveRow: any = document.createElement("div");
        saveRow.className = "sp-btn-row sp-btn-row--save";
        if (!isNewDraft) {
            var delBtn: any = createActionButton("sp-action-btn sp-delete-btn", "", "trash-can-outline");
            delBtn.addEventListener("click", function (this: any) {
                state.settingsDraft = null;
                deleteSlot(slot);
            });
            saveRow.appendChild(delBtn);
            saveRow.classList.add("sp-has-delete");
        }
        var rightGroup: any = document.createElement("div");
        rightGroup.className = "sp-btn-group-right";
        var editSubBtn: any = panel.querySelector(".sp-edit-subpage-btn");
        if (editSubBtn && isNewDraft && editSubBtn.parentNode) {
            editSubBtn.parentNode.removeChild(editSubBtn);
        }
        else if (editSubBtn) {
            rightGroup.appendChild(editSubBtn);
        }
        rightGroup.appendChild(settingsSaveButton());
        saveRow.appendChild(rightGroup);
        container.append(panel, saveRow);
        panel.scrollTop = scrollTop;
    }
    return {
        openCardSettings,
        openAppShortcutSettings,
        renderBackButtonSettings,
        render: renderButtonSettings,
    };
}
