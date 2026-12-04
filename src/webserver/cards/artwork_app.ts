import { launchableCompanionApplications, type CompanionAction } from "../api/companion_catalogue";
import { artworkApplication, setConfigOptionValue, validArtworkApplicationId } from "../model/config_primitives";
import type { CardConfig } from "../contracts/types";

/** Pick artwork separately from the card action. Keep the selected ID available offline. */
export function renderArtworkAppField(panel: HTMLElement, card: CardConfig,
    helpers: { idPrefix: string; saveField(field: string, value: string): void },
    loadActions: () => Promise<readonly CompanionAction[]>): void {
    const document = panel.ownerDocument;
    const field = document.createElement("div");
    field.className = "sp-field";
    const label = document.createElement("label");
    label.textContent = "Artwork app";
    const select = document.createElement("select");
    select.className = "sp-select";
    select.id = helpers.idPrefix + "artwork-app";
    label.htmlFor = select.id;
    const populate = (actions: readonly CompanionAction[]) => {
        const apps = launchableCompanionApplications(actions).filter(app => validArtworkApplicationId(app.id));
        const selected = artworkApplication(card.options);
        if (selected && !apps.some(app => app.id === selected)) apps.push({id: selected, label: selected});
        select.textContent = "";
        for (const item of [{id: "", label: "Default icon"}, ...apps]) {
            const option = document.createElement("option");
            option.value = item.id;
            option.textContent = item.label;
            select.appendChild(option);
        }
        select.value = selected;
    };
    populate([]);
    select.addEventListener("change", () => {
        card.options = setConfigOptionValue(card.options, "artwork_app", select.value);
        helpers.saveField("options", card.options);
    });
    field.appendChild(label);
    field.appendChild(select);
    panel.appendChild(field);
    void loadActions().then(populate).catch(() => {});
}
