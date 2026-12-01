import { state } from "../state/app_instance";
import {

    normalizeScreensaverDimmedBrightness,
    normalizeHour,
    normalizeTimeOfDay,
} from "../model/settings";
import type { SettingsUiFeature } from "../features/settings";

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

    readonly codec: Pick<ConfigCodecFeature, "bindTextPost">;
    readonly runtime: UiRuntimeState;
    readonly screenScheduleState: ScreenScheduleStateFeature;
    readonly clockBar: Pick<ClockBarFeature, "syncUi">;
    readonly entityState: Pick<EntityStateFeature, "entityInput" | "entityName">;
    readonly shell: Pick<ControlsShellFeature, "isConfigLocked" | "switchTab">;
    readonly requestApi: Pick<ApplicationApiFeature, "postScreensaverDimmedBrightness" | "postSwitch">;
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
    createCompanionDimBrightnessControl(): HTMLElement;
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
        postSwitch,
    } = controllers.requestApi;
    const els = controllers.runtime.els;
    const { formatHour } = controllers.screenScheduleState;
    const { syncUi: syncClockBarUi } = controllers.clockBar;
    // ── Settings Page Helpers ──────────────────────────────────────────
    // ── Settings UI helpers ─────────────────────────────────────────────
    const _settingsUiFeature: SettingsUiFeature = controllers.settingsUiFeature;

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
        if (els.setDimBrightness) {
            els.setDimBrightness.value = String(state.screensaverDimmedBrightness);
            els.setDimBrightnessVal.textContent = state.screensaverDimmedBrightness + "%";
        }
    }
    function createCompanionDimBrightnessControl() {
        const { range, val, wrap } = createRangeSlider(
            "Dimmed Screen Brightness", state.screensaverDimmedBrightness, postScreensaverDimmedBrightness,
        );
        range.id = "sp-set-dimmed-brightness";
        range.min = "1";
        range.step = "1";
        wrap.querySelector("label")?.setAttribute("for", range.id);
        range.addEventListener("input", () => {
            state.screensaverDimmedBrightness = normalizeScreensaverDimmedBrightness(range.value);
        });
        els.setDimBrightness = range;
        els.setDimBrightnessVal = val;
        return wrap;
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
        createCompanionDimBrightnessControl, createScheduleClockDateToggle, createHourSelect, createTimeInput,
        createEntityToggleSection,
    };
}
