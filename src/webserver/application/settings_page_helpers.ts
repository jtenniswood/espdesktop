import { state } from "../state/app_instance";
import {

    normalizeBrightnessMode,
    normalizeHour,
    normalizeTimeOfDay,
} from "../model/settings";
import type { SettingsUiFeature } from "../features/settings";

import type { ScreensaverController } from "../features/screensaver_controller";
import type { ConfigCodecFeature } from "./config_codec";
import type { UiRuntimeState } from "./state";
import type { ScreenScheduleStateFeature } from "./screen_schedule_state";
import type { ClockBarFeature } from "./clock_bar_state";
import type { EntityStateFeature } from "./entity_state";
import type { ControlsShellFeature } from "./controls_shell";
import type { ApplicationApiFeature } from "./api";
import type { AppStatusPreviewFeature } from "./app_status_preview";
import type { ClockBarPostApiFeature } from "./clock_bar_post_api";
import type { ControlsFieldsFeature } from "./controls_fields";

export interface SettingsPageHelpersControllers {
    readonly settingsUiFeature: SettingsUiFeature;

    readonly screensaver: ScreensaverController;
    readonly codec: Pick<ConfigCodecFeature, "bindTextPost">;
    readonly runtime: UiRuntimeState;
    readonly screenScheduleState: ScreenScheduleStateFeature;
    readonly clockBar: Pick<ClockBarFeature, "syncUi">;
    readonly entityState: Pick<EntityStateFeature, "entityInput" | "entityName">;
    readonly shell: Pick<ControlsShellFeature, "isConfigLocked" | "switchTab">;
    readonly requestApi: Pick<ApplicationApiFeature, "postScreensaverDimmedBrightness" | "postScreensaverDimmedBrightnessDay" | "postScreensaverDimmedBrightnessNight" | "postSwitch">;
    readonly statusPreview: Pick<AppStatusPreviewFeature, "syncInput">;
    readonly clockBarPostApi: Pick<ClockBarPostApiFeature, "postClockDate">;
    readonly fields: Pick<ControlsFieldsFeature, "condField" | "createRangeSlider" | "fieldLabel" | "makeCollapsibleCard" | "toggleRow">;
}

export interface SettingsPageHelpersFeature {
    settingsStatusHeader(...args: any[]): any;
    appendSettingsSection(...args: any[]): any;

    infoPanel(...args: any[]): any;
    statusBadge(...args: any[]): any;
    disclosureBadge(...args: any[]): any;
    inlineDisclosure(...args: any[]): any;
    syncClockScreensaverControls(...args: any[]): any;
    createCompanionDimBrightnessControls(): HTMLElement;
    createScheduleClockDateToggle(): HTMLElement;
    createHourSelect(...args: any[]): any;
    createTimeInput(...args: any[]): any;
    createEntityToggleSection(...args: any[]): any;
}

export function formatHomeAssistantArtworkEndpointStatus(status: string): string {
    const normalized = String(status || "").trim();
    return normalized || "Discovering";
}

export function createSettingsPageHelpersFeature(
    controllers: SettingsPageHelpersControllers,
): SettingsPageHelpersFeature {
    const { entityInput, entityName } = controllers.entityState;
    const { isConfigLocked, switchTab } = controllers.shell;
    const { bindTextPost } = controllers.codec;
    const { syncInput } = controllers.statusPreview;
    const { condField, createRangeSlider, fieldLabel, makeCollapsibleCard, toggleRow } = controllers.fields;
    const {
        postClockDate,

    } = controllers.clockBarPostApi;
    const {
        postScreensaverDimmedBrightness,
        postScreensaverDimmedBrightnessDay,
        postScreensaverDimmedBrightnessNight,
        postSwitch,
    } = controllers.requestApi;
    const els = controllers.runtime.els;
    const { formatHour } = controllers.screenScheduleState;
    const { syncUi: syncClockBarUi } = controllers.clockBar;
    // ── Settings Page Helpers ──────────────────────────────────────────
    // ── Settings UI helpers ─────────────────────────────────────────────
    const _settingsUiFeature: SettingsUiFeature = controllers.settingsUiFeature;

    const _screensaverController: ScreensaverController = controllers.screensaver;

    function screensaverState(this: any) {
        return {
            action: state.screensaverAction,
            clockBrightnessDay: state.clockBrightnessDay,
            clockBrightnessNight: state.clockBrightnessNight,
            dimBrightness: state.screensaverDimmedBrightness,
            dimBrightnessDay: state.screensaverDimmedBrightnessDay,
            dimBrightnessNight: state.screensaverDimmedBrightnessNight,
        };
    }
    function applyScreensaverState(this: any, next?: any) {
        state.screensaverAction = next.action;
        state.clockBrightnessDay = next.clockBrightnessDay;
        state.clockBrightnessNight = next.clockBrightnessNight;
        state.screensaverDimmedBrightness = next.dimBrightness;
        state.screensaverDimmedBrightnessDay = next.dimBrightnessDay;
        state.screensaverDimmedBrightnessNight = next.dimBrightnessNight;
        state.clockScreensaverOn = next.action === "clock";
    }
    function settingsStatusHeader(this: any, title?: any) {
        return _settingsUiFeature.settingsStatusHeader(title);
    }
    function appendSettingsSection(this: any, parent?: any, title?: any, cards?: any) {
        _settingsUiFeature.appendSettingsSection(parent, title, cards);
    }

    function infoPanel(this: any, id?: any, text?: any) {
        return _settingsUiFeature.infoPanel(id, text);
    }
    function statusBadge(this: any, label?: any, text?: any) {
        return _settingsUiFeature.statusBadge(label, text);
    }
    function disclosureBadge(this: any, text?: any, label?: any) {
        return _settingsUiFeature.disclosureBadge(text, label);
    }
    function inlineDisclosure(this: any, title?: any, bodyElement?: any, defaultOpen?: any, badgeElement?: any) {
        return _settingsUiFeature.inlineDisclosure(title, bodyElement, defaultOpen, badgeElement);
    }
    // ── Settings sync helpers ───────────────────────────────────────────
    function syncClockScreensaverControls(this: any) {
        syncClockBarUi();
        if (els.setClockDateToggle) {
            els.setClockDateToggle.checked = state.clockDateOn;
            els.setClockDateToggle.closest(".sp-toggle-row").style.display = state.clockDateSupported ? "" : "none";
        }
        if (!els.setManualDimBrightnessField) return;

        const automaticBrightness = normalizeBrightnessMode(state.brightnessMode) !== "manual";
        els.setManualDimBrightnessField.style.display = automaticBrightness ? "none" : "";
        els.setAutomaticDimBrightnessField.style.display = automaticBrightness ? "" : "none";
        const controls = _screensaverController.uiState(screensaverState());
        els.setDimBrightness.value = state.screensaverDimmedBrightness;
        els.setDimBrightnessVal.textContent = controls.dimBrightnessLabel;
        els.setDimBrightnessDay.value = state.screensaverDimmedBrightnessDay;
        els.setDimBrightnessDayVal.textContent = controls.dimBrightnessDayLabel;
        els.setDimBrightnessNight.value = state.screensaverDimmedBrightnessNight;
        els.setDimBrightnessNightVal.textContent = controls.dimBrightnessNightLabel;
    }
    function createCompanionDimBrightnessControls() {
        const dimBrightnessField = document.createElement("div");
        const fieldPrefix = "sp-set-";
        var manualDimBrightnessField: any = document.createElement("div");
        var dimSlider: any = createRangeSlider("Dimmed Screen Brightness", state.screensaverDimmedBrightness, postScreensaverDimmedBrightness);
        dimSlider.range.id = fieldPrefix + "dimmed-brightness";
        dimSlider.range.min = "1";
        dimSlider.range.step = "1";
        dimSlider.range.addEventListener("input", function (this: any) {
            applyScreensaverState(_screensaverController.setDimBrightness(screensaverState(), this.value));
            syncClockScreensaverControls();
        });
        manualDimBrightnessField.appendChild(dimSlider.wrap);
        dimBrightnessField.appendChild(manualDimBrightnessField);
        var automaticDimBrightnessField: any = document.createElement("div");
        var dimDaySlider: any = createRangeSlider("Daytime Dimmed Screen Brightness", state.screensaverDimmedBrightnessDay, postScreensaverDimmedBrightnessDay);
        dimDaySlider.range.id = fieldPrefix + "daytime-dimmed-brightness";
        dimDaySlider.range.min = "1";
        dimDaySlider.range.step = "1";
        dimDaySlider.range.addEventListener("input", function (this: any) {
            applyScreensaverState(_screensaverController.setDimBrightnessByPeriod(screensaverState(), "dimBrightnessDay", this.value));
            syncClockScreensaverControls();
        });
        automaticDimBrightnessField.appendChild(dimDaySlider.wrap);
        var dimNightSlider: any = createRangeSlider("Nighttime Dimmed Screen Brightness", state.screensaverDimmedBrightnessNight, postScreensaverDimmedBrightnessNight);
        dimNightSlider.range.id = fieldPrefix + "nighttime-dimmed-brightness";
        dimNightSlider.range.min = "1";
        dimNightSlider.range.step = "1";
        dimNightSlider.range.addEventListener("input", function (this: any) {
            applyScreensaverState(_screensaverController.setDimBrightnessByPeriod(screensaverState(), "dimBrightnessNight", this.value));
            syncClockScreensaverControls();
        });
        automaticDimBrightnessField.appendChild(dimNightSlider.wrap);
        dimBrightnessField.appendChild(automaticDimBrightnessField);
        els.setManualDimBrightnessField = manualDimBrightnessField;
        els.setAutomaticDimBrightnessField = automaticDimBrightnessField;
        els.setDimBrightness = dimSlider.range;
        els.setDimBrightnessVal = dimSlider.val;
        els.setDimBrightnessDay = dimDaySlider.range;
        els.setDimBrightnessDayVal = dimDaySlider.val;
        els.setDimBrightnessNight = dimNightSlider.range;
        els.setDimBrightnessNightVal = dimNightSlider.val;
        return dimBrightnessField;
    }
    function createScheduleClockDateToggle() {
        const dateToggle = toggleRow("Show date", "sp-set-clock-date", state.clockDateOn);
        dateToggle.row.style.display = state.clockDateSupported ? "" : "none";
        dateToggle.input.addEventListener("change", function (this: HTMLInputElement) {
            state.clockDateOn = this.checked;
            postClockDate(state.clockDateOn);
        });
        els.setClockDateToggle = dateToggle.input;
        return dateToggle.row;
    }
    function createHourSelect(this: any, label?: any, id?: any, initial?: any, onChange?: any) {
        var wrap: any = document.createElement("div");
        wrap.className = "sp-field";
        wrap.appendChild(fieldLabel(label, id));
        var select: any = document.createElement("select");
        select.className = "sp-select";
        select.id = id;
        for (var h: any = 0; h < 24; h++) {
            var o: any = document.createElement("option");
            o.value = String(h);
            o.textContent = formatHour(h);
            select.appendChild(o);
        }
        select.value = String(normalizeHour(initial, 0));
        select.addEventListener("change", function (this: any) {
            onChange(normalizeHour(this.value, 0));
        });
        wrap.appendChild(select);
        return { wrap: wrap, select: select };
    }
    function createTimeInput(this: any, label?: any, id?: any, initial?: any, fallback?: any, onChange?: any) {
        var wrap: any = document.createElement("div");
        wrap.className = "sp-field";
        wrap.appendChild(fieldLabel(label, id));
        var input: any = document.createElement("input");
        input.type = "time";
        input.className = "sp-input";
        input.id = id;
        input.step = "60";
        input.value = normalizeTimeOfDay(initial, fallback);
        input.addEventListener("change", function (this: any) {
            var value: any = normalizeTimeOfDay(this.value, fallback);
            this.value = value;
            onChange(value);
        });
        wrap.appendChild(input);
        return { wrap: wrap, input: input };
    }
    function createEntityToggleSection(this: any, label?: any, id?: any, checked?: any, switchName?: any, entityLabel?: any, entityPostName?: any, placeholder?: any) {
        var toggle: any = toggleRow(label, id, checked);
        var field: any = condField();
        var inp: any = entityInput("", "", placeholder, ["sensor"]);
        field.appendChild(inp);
        toggle.input.addEventListener("change", function (this: any) { postSwitch(switchName, this.checked); });
        bindTextPost(inp, entityPostName, {});
        return { toggle: toggle, field: field, input: inp };
    }
    return {
        settingsStatusHeader, appendSettingsSection,
        infoPanel, statusBadge, disclosureBadge, inlineDisclosure,
        syncClockScreensaverControls,
        createCompanionDimBrightnessControls, createScheduleClockDateToggle, createHourSelect, createTimeInput,
        createEntityToggleSection,
    };
}
