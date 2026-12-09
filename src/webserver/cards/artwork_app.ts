import { launchableCompanionApplications, type CompanionAction } from "../api/companion_catalogue";
import { artworkApplication, setConfigOptionValue, validArtworkApplicationId } from "../model/config_primitives";
import type { CardConfig } from "../contracts/types";

interface IconSettingsFields {
    idPrefix: string;
    fieldWithControl(label: string, id: string | null, control: HTMLElement): HTMLElement;
    iconPickerField(pickerId: string, inputId: string, icon: string, selectIcon: (icon: string) => void,
        label: string, showLabel: boolean): HTMLElement;
    segmentControl(choices: [string, string][], selected: string, select: (value: "app" | "custom") => void):
        { segment: HTMLElement; buttons: Record<"app" | "custom", HTMLButtonElement> };
}

export function renderIconModeSettings(panel: HTMLElement, helpers: IconSettingsFields, appLabel: string,
    useAppIcon: boolean, customIcon: string, selectAppIcon: (enabled: boolean) => void,
    selectCustomIcon: (icon: string) => void, renderPreview: () => void,
    appField?: HTMLElement): void {
    const picker = helpers.iconPickerField(
        helpers.idPrefix + "icon-picker", helpers.idPrefix + "icon", customIcon,
        selectCustomIcon, "Choose an icon", false,
    );
    const control = helpers.segmentControl([
        ["app", appLabel], ["custom", "Custom Icon"],
    ], useAppIcon ? "app" : "custom", (value: "app" | "custom") => {
        const enabled = value === "app";
        selectAppIcon(enabled);
        syncIconControls(enabled);
        renderPreview();
    });
    function syncIconControls(enabled: boolean): void {
        control.buttons.app.setAttribute("aria-pressed", String(enabled));
        control.buttons.custom.setAttribute("aria-pressed", String(!enabled));
        picker.style.display = enabled ? "none" : "";
        if (appField) appField.style.display = enabled ? "" : "none";
    }
    control.segment.setAttribute("role", "group");
    control.segment.setAttribute("aria-label", "Icon");
    syncIconControls(useAppIcon);
    panel.appendChild(helpers.fieldWithControl("Icon", null, control.segment));
    if (appField) {
        const pickerField = panel.ownerDocument.createElement("div");
        pickerField.className = "sp-field sp-icon-mode-picker";
        pickerField.appendChild(picker);
        pickerField.appendChild(appField);
        panel.appendChild(pickerField);
    } else {
        panel.appendChild(picker);
    }
}

export function renderArtworkIconSettings(panel: HTMLElement, card: CardConfig,
    helpers: IconSettingsFields & { saveField(field: string, value: string): void },
    loadActions: () => Promise<readonly CompanionAction[]>, renderPreview: () => void,
    defaultAppIcon?: { enabled: boolean; setEnabled(enabled: boolean): void }): void {
    const document = panel.ownerDocument;
    const select = document.createElement("select");
    select.className = "sp-select";
    select.id = helpers.idPrefix + "artwork-app";
    const field = helpers.fieldWithControl("Artwork app", select.id, select);
    let selected = artworkApplication(card.options);
    const populate = (actions: readonly CompanionAction[]) => {
        const apps = launchableCompanionApplications(actions).filter(app => validArtworkApplicationId(app.id));
        if (selected && !apps.some(app => app.id === selected)) apps.push({ id: selected, label: selected });
        select.textContent = "";
        for (const item of [{ id: "", label: "Default icon" }, ...apps]) {
            const option = document.createElement("option");
            option.value = item.id;
            option.textContent = item.label;
            select.appendChild(option);
        }
        select.value = selected;
    };
    const saveArtwork = (id: string) => {
        card.options = setConfigOptionValue(card.options, "artwork_app", id);
        helpers.saveField("options", card.options);
    };
    populate([]);
    select.addEventListener("change", () => {
        selected = select.value;
        saveArtwork(selected);
        renderPreview();
    });
    renderIconModeSettings(panel, helpers, "App Icon", Boolean(selected || defaultAppIcon?.enabled), card.icon,
        enabled => {
            defaultAppIcon?.setEnabled(enabled);
            saveArtwork(enabled ? selected : "");
        }, icon => {
            card.icon = icon;
            helpers.saveField("icon", icon);
        }, renderPreview, field);
    void loadActions().then(populate).catch(() => {});
}
