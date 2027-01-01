import { copyTextToClipboard } from "../features/browser_clipboard";
import type { NativePanelConfigController } from "../controllers/native_panel_config_controller";
import { buildDiagnosticsCard } from "./settings_diagnostics";
import { buildResetSettings } from "./settings_reset_section";
import { createCardImageStorageBanner, syncCardImageStorageBanner } from "./card_image_storage_banner";
import type { CardImageService } from "./card_image_service";
import { state } from "../state/app_instance";
import type { UiRuntimeState } from "./state";
import {
    firmwareInfoFromPublicManifest,
    firmwareInfosFromPublicVersions,
    publicFirmwareManifestUrl,
    publicFirmwareVersionsUrl,
} from "./firmware_metadata";
import type { FirmwareVersionFeature } from "./firmware_version_state";
import type { FirmwareUpdateFeature } from "./firmware_update_state";
import type { C6FirmwareFeature } from "./c6_firmware_ui";
import type { ControlsShellFeature } from "./controls_shell";
import type { ApplicationApiFeature } from "./api";
import type { StateLoaderFeature } from "./state_loader_api";
import type { FirmwareUpdatePostApiFeature } from "./firmware_update_post_api";
import type { PublicFirmwareInstallFeature } from "./public_firmware_install";
import type { ControlsFieldsFeature } from "./controls_fields";
import { type SettingsPageHelpersFeature } from "./settings_page_helpers";

const MCP_SETUP_GUIDE = "https://espdesktop.com/settings/ai-layout";

export interface SettingsSystemSectionActions {
    nativePanelConfig: Pick<NativePanelConfigController, "writeAiLayoutAccess">;
    cardImages: Pick<CardImageService, "list" | "info">;
    buildIdentityCard?(): HTMLElement;
    exportBackup(): void;
    importBackup(): void;
}

export interface SettingsSystemSectionFeature {
    buildSystemSettingsCards(...args: any[]): any;
}

export function createSettingsSystemSectionFeature(
    actions: SettingsSystemSectionActions,
    runtime: UiRuntimeState,
    firmwareVersion: FirmwareVersionFeature,
    firmwareUpdate: FirmwareUpdateFeature,
    c6Firmware: C6FirmwareFeature,
    shell: Pick<ControlsShellFeature, "createActionButton">,
    requestApi: Pick<ApplicationApiFeature, "getJsonQuietly" | "postFirmwareAutoUpdate" | "postFirmwareUpdateFrequency" | "postC6FirmwareAutoUpdate" | "postSwitch">,
    stateLoader: Pick<StateLoaderFeature, "refreshFirmwareVersion">,
    firmwarePostApi: FirmwareUpdatePostApiFeature,
    publicFirmwareInstall: Pick<PublicFirmwareInstallFeature, "installPublicFirmwareViaWebOta">,
    fields: Pick<ControlsFieldsFeature, "fieldLabel" | "makeCollapsibleCard" | "toggleRow">,
    helpers: Pick<SettingsPageHelpersFeature, "disclosureBadge" | "inlineDisclosure" | "statusBadge" | "infoPanel">,
): SettingsSystemSectionFeature {
    const { fieldLabel, makeCollapsibleCard, toggleRow } = fields;
    const { disclosureBadge, inlineDisclosure, statusBadge, infoPanel } = helpers;
    const { createActionButton } = shell;
    const els = runtime.els;
    const { render: renderFirmwareVersion } = firmwareVersion;
    const {
        controlsVisible: firmwareUpdateControlsVisible,
        latestInstallAction: latestFirmwareInstallAction,
        latestInfo: latestFirmwareInfo,
        renderStatus: renderFirmwareUpdateStatus,
        clearWebOtaFallback: clearFirmwareWebOtaFallback,
        startInstallRefresh: startFirmwareInstallRefresh,
        scheduleWebOtaFallback: scheduleFirmwareWebOtaFallback,
        setPublicInfo: setPublicFirmwareInfo,
        setPublicVersions: setPublicFirmwareVersions,
        syncUi: syncFirmwareUpdateUi,
        syncPreviousUi: syncPreviousFirmwareUi,
        selectedPreviousInfo: selectedPreviousFirmwareInfo,
        syncVersionSelect: syncFirmwareVersionSelect,
    } = firmwareUpdate;
    const { updateKnownAvailable: c6FirmwareUpdateKnownAvailable, syncUi: syncC6FirmwareUi } = c6Firmware;
    const {
        postFirmwareUpdateInstall,
        postFirmwareUpdateCheck,
        postC6FirmwareUpdateInstall,
        postC6FirmwareUpdateCheck,
    } = firmwarePostApi;
    const { installPublicFirmwareViaWebOta } = publicFirmwareInstall;

    // ── Settings System Section ────────────────────────────────────────
    function buildAiLayoutAccessCard(): HTMLElement {
        const badge: HTMLElement = statusBadge("MCP server on");
        badge.className = "sp-card-badge";
        badge.classList.add("sp-hidden");
        const body = document.createElement("div");
        const { row, input } = toggleRow("Allow AI layout access", "sp-set-ai-layout-access", false);
        const description = infoPanel(
            "sp-ai-layout-access-description",
            "Turn on access to arrange your display with your AI assistant.",
        );
        const instruction: HTMLElement = description.lastElementChild;
        input.setAttribute("aria-describedby", description.id);
        input.disabled = true;
        const status = document.createElement("p");
        status.className = "sp-mcp-status";
        status.setAttribute("role", "status");

        const guide = document.createElement("a");
        guide.id = "sp-mcp-guide";
        guide.href = MCP_SETUP_GUIDE;
        guide.target = "_blank";
        guide.rel = "noopener noreferrer";
        guide.textContent = "Setup guide";

        const connection = document.createElement("div");
        connection.className = "sp-mcp-setup";

        const address = new URL("/api/v1/espdesktop/mcp", window.location.href).href;
        const url = document.createElement("input");
        url.id = "sp-mcp-url";
        url.className = "sp-input";
        url.readOnly = true;
        url.value = address;
        const urlLabel = fieldLabel("Server URL", url.id);
        const urlRow = document.createElement("div");
        urlRow.className = "sp-mcp-field";
        const copyUrl = createActionButton("sp-action-btn sp-cancel-btn", "Copy URL");
        urlRow.append(url, copyUrl);
        const manualFields = document.createElement("div");
        manualFields.append(urlLabel, urlRow);
        const manual = inlineDisclosure("Manual setup", manualFields, false);
        manual.hidden = true;

        const prompt = document.createElement("textarea");
        prompt.id = "sp-mcp-prompt";
        prompt.className = "sp-input sp-textarea";
        prompt.readOnly = true;
        prompt.spellcheck = false;
        prompt.rows = 3;
        prompt.setAttribute("aria-label", "Setup prompt");
        prompt.value = `Help me connect my EspDesktop display using MCP at ${address}.`;
        const copyPrompt = createActionButton("sp-action-btn sp-save-btn", "Copy prompt");
        const promptField = document.createElement("div");
        promptField.className = "sp-mcp-prompt";
        promptField.append(prompt, copyPrompt);
        const promptPanel = inlineDisclosure("Setup prompt", promptField, false);
        promptPanel.hidden = true;

        async function copyField(field: HTMLInputElement | HTMLTextAreaElement, label: string) {
            const value = field.value;
            if (!value) return;
            try {
                await copyTextToClipboard(document, window.navigator, value);
                status.textContent = `${label} copied.`;
            } catch {
                if (input.checked && field.value === value) {
                    field.focus();
                    field.select();
                    status.textContent = `Use your browser’s Copy command to copy the selected ${label.toLowerCase()}.`;
                }
            }
        }
        copyUrl.addEventListener("click", () => void copyField(url, "Server URL"));
        copyPrompt.addEventListener("click", () => void copyField(prompt, "Setup prompt"));

        connection.append(promptPanel, manual, guide, status);
        body.append(row, description, connection);

        function showConnection(enabled: boolean) {
            promptPanel.hidden = !enabled;
            manual.hidden = !enabled;
            instruction.textContent = enabled
                ? "Open Setup prompt, then copy and paste it into your AI assistant."
                : "Turn on access to arrange your display with your AI assistant.";
        }

        let refreshing = false;
        let saving = false;
        async function refresh(): Promise<void> {
            if (refreshing || saving) return;
            refreshing = true;
            input.disabled = true;
            showConnection(false);
            badge.classList.add("sp-hidden");
            try {
                if (window.location.protocol === "espdesktop-usb:" ||
                    window.location.hostname.endsWith(".espdesktop.invalid")) {
                    status.textContent = "Open the display’s local address in your browser to use the MCP server.";
                    return;
                }
                const response = await fetch("/api/v1/espdesktop/mcp/status", { cache: "no-store", credentials: "include" });
                if (!response.ok || !response.headers.get("Content-Type")?.startsWith("application/json")) {
                    showConnection(false);
                    status.textContent = "This firmware does not support AI layout access.";
                    return;
                }
                const { enabled } = await response.json();
                if (typeof enabled !== "boolean") throw new Error("Invalid MCP status");
                input.checked = enabled;
                badge.classList.toggle("sp-hidden", !enabled);
                showConnection(enabled);
                input.disabled = false;
            } catch {
                status.textContent = "Could not read this setting. Close and reopen it to try again.";
            } finally {
                refreshing = false;
            }
        }

        input.addEventListener("change", async () => {
            if (input.disabled) return;
            saving = true;
            input.disabled = true;
            try {
                const saved = await actions.nativePanelConfig.writeAiLayoutAccess(input.checked);
                status.textContent = saved === "saved" || saved === "mirror-failed"
                    ? "" : "Could not save AI layout access.";
            } catch {
                status.textContent = "Could not save AI layout access.";
            } finally {
                saving = false;
            }
            await refresh();
        });
        const card: HTMLElement = makeCollapsibleCard("MCP Server", body, true, badge);
        // Collapsible cards update their class before this click listener runs.
        const header = card.querySelector<HTMLElement>(".card-header")!;
        header.setAttribute("role", "button");
        header.setAttribute("aria-expanded", "false");
        header.tabIndex = 0;
        header.addEventListener("keydown", event => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            header.click();
        });
        header.addEventListener("click", () => {
            const expanded = !card.classList.contains("collapsed");
            header.setAttribute("aria-expanded", String(expanded));
            if (expanded) {
                status.textContent = "";
                void refresh();
            }
        });
        return card;
    }

    function buildSystemSettingsCards(this: any) {
        var backupBody: any = document.createElement("div");
        const imageStorageBanner = createCardImageStorageBanner();
        backupBody.appendChild(imageStorageBanner);
        const syncImageStorage = () => syncCardImageStorageBanner(imageStorageBanner, actions.cardImages.info());
        syncImageStorage();
        void actions.cardImages.list().then(syncImageStorage).catch(syncImageStorage);
        var backupRow: any = document.createElement("div");
        backupRow.className = "sp-backup-btns";
        var exportBtn: any = createActionButton("sp-backup-btn", "Export", "download");
        exportBtn.addEventListener("click", actions.exportBackup);
        backupRow.appendChild(exportBtn);
        var importBtn: any = createActionButton("sp-backup-btn", "Import", "upload");
        importBtn.addEventListener("click", actions.importBackup);
        backupRow.appendChild(importBtn);
        backupBody.appendChild(backupRow);
        var backupCard: any = makeCollapsibleCard("Backup", backupBody, true);
        var fwBody: any = document.createElement("div");
        var fwOverview: any = document.createElement("div");
        fwOverview.className = "sp-fw-overview";
        var fwCurrentRow: any = document.createElement("div");
        fwCurrentRow.className = "sp-fw-row sp-fw-info-row";
        var fwCurrentLabel: any = document.createElement("span");
        fwCurrentLabel.className = "sp-fw-label";
        fwCurrentLabel.textContent = "Current version";
        var fwVersionLabel: any = document.createElement("span");
        fwVersionLabel.className = "sp-fw-version";
        fwCurrentRow.appendChild(fwCurrentLabel);
        fwCurrentRow.appendChild(fwVersionLabel);
        els.fwVersionLabel = fwVersionLabel;
        renderFirmwareVersion();
        var fwLatestRow: any = document.createElement("div");
        fwLatestRow.className = "sp-fw-row sp-fw-info-row";
        var fwLatestLabel: any = document.createElement("span");
        fwLatestLabel.className = "sp-fw-label";
        fwLatestLabel.textContent = "Available version";
        var fwLatestValue: any = document.createElement("span");
        fwLatestValue.className = "sp-fw-version";
        fwLatestRow.appendChild(fwLatestLabel);
        fwLatestRow.appendChild(fwLatestValue);
        els.fwLatestVersion = fwLatestValue;
        fwOverview.appendChild(fwCurrentRow);
        fwOverview.appendChild(fwLatestRow);
        var fwActions: any = document.createElement("div");
        fwActions.className = "sp-fw-actions sp-fw-actions-full";
        els.fwActions = fwActions;
        var fwStatus: any = document.createElement("div");
        fwStatus.className = "sp-fw-status";
        fwStatus.id = "sp-fw-status";
        fwStatus.setAttribute("aria-live", "polite");
        els.fwStatus = fwStatus;
        var fwCheckBtn: any = createActionButton("sp-fw-btn", "Check for Update");
        fwCheckBtn.addEventListener("click", function (this: any) {
            if (!firmwareUpdateControlsVisible())
                return;
            fwOverview.appendChild(fwStatus);
            state.firmwareInstallError = "";
            state.firmwareInstallStatus = "";
            var installAction: any = latestFirmwareInstallAction();
            if (installAction !== "check") {
                var latestInfo: any = latestFirmwareInfo();
                state.firmwareInstallTargetVersion = latestInfo && latestInfo.latest_version ?
                    latestInfo.latest_version :
                    state.firmwareLatestVersion;
                state.firmwareInstallPostPending = installAction === "check_then_install";
                state.firmwareChecking = false;
                if (installAction === "install") {
                    state.firmwareUpdateState = "INSTALLING";
                    renderFirmwareUpdateStatus();
                    clearFirmwareWebOtaFallback();
                    postFirmwareUpdateInstall();
                    startFirmwareInstallRefresh();
                }
                else {
                    state.firmwareUpdateState = "INSTALLING";
                    state.firmwareInstallStatus = "Checking update before install\u2026";
                    renderFirmwareUpdateStatus();
                    postFirmwareUpdateCheck();
                    scheduleFirmwareWebOtaFallback();
                    startFirmwareInstallRefresh();
                }
                return;
            }
            state.firmwareChecking = true;
            renderFirmwareUpdateStatus();
            postFirmwareUpdateCheck();
            requestApi.getJsonQuietly(publicFirmwareManifestUrl(), function (this: any, d?: any) {
                setPublicFirmwareInfo(firmwareInfoFromPublicManifest(d));
            }, { credentials: "omit" });
            requestApi.getJsonQuietly(publicFirmwareVersionsUrl(), function (this: any, d?: any) {
                setPublicFirmwareVersions(firmwareInfosFromPublicVersions(d));
            }, { credentials: "omit" });
            setTimeout(function (this: any) {
                state.firmwareChecking = false;
                stateLoader.refreshFirmwareVersion();
                renderFirmwareUpdateStatus();
            }, 10000);
        });
        fwActions.appendChild(fwCheckBtn);
        els.fwCheckBtn = fwCheckBtn;
        fwOverview.appendChild(fwActions);
        fwOverview.appendChild(fwStatus);
        renderFirmwareUpdateStatus();
        var firmwareSubpanels: any = document.createElement("div");
        firmwareSubpanels.className = "sp-fw-subpanels";
        var firmwareUpdatesBadge: any = disclosureBadge("Update available", "Firmware update available");
        var firmwareUpdatesPanel: any = inlineDisclosure("Firmware updates", fwOverview, false, firmwareUpdatesBadge);
        firmwareUpdatesPanel.id = "sp-fw-updates-panel";
        els.firmwareUpdatesBadge = firmwareUpdatesBadge;
        firmwareSubpanels.appendChild(firmwareUpdatesPanel);
        var autoUpdateBody: any = document.createElement("div");
        var autoUpdateToggle: any = toggleRow("Auto Update", "sp-set-auto-update", state.autoUpdate);
        autoUpdateBody.appendChild(autoUpdateToggle.row);
        autoUpdateToggle.input.addEventListener("change", function (this: any) {
            if (!firmwareUpdateControlsVisible()) {
                syncFirmwareUpdateUi();
                return;
            }
            state.autoUpdate = this.checked;
            requestApi.postFirmwareAutoUpdate(state.autoUpdate);
            syncFirmwareUpdateUi();
        });
        els.setAutoUpdateRow = autoUpdateToggle.row;
        els.setAutoUpdate = autoUpdateToggle.input;
        var freqWrap: any = document.createElement("div");
        freqWrap.className = "sp-field";
        freqWrap.style.display = state.autoUpdate ? "" : "none";
        freqWrap.appendChild(fieldLabel("Update Frequency", "sp-set-update-freq"));
        var freqSelect: any = document.createElement("select");
        freqSelect.className = "sp-select";
        freqSelect.id = "sp-set-update-freq";
        state.updateFreqOptions.forEach(function (this: any, opt?: any) {
            var o: any = document.createElement("option");
            o.value = opt;
            o.textContent = opt;
            freqSelect.appendChild(o);
        });
        freqSelect.value = state.updateFrequency;
        freqSelect.addEventListener("change", function (this: any) {
            if (!firmwareUpdateControlsVisible())
                return;
            state.updateFrequency = this.value;
            requestApi.postFirmwareUpdateFrequency(state.updateFrequency);
        });
        freqWrap.appendChild(freqSelect);
        autoUpdateBody.appendChild(freqWrap);
        els.updateFreqWrap = freqWrap;
        els.setUpdateFreq = freqSelect;
        var autoUpdateBadge: any = disclosureBadge("On", "Automatic firmware updates on");
        var autoUpdatePanel: any = inlineDisclosure("Auto updates", autoUpdateBody, false, autoUpdateBadge);
        autoUpdatePanel.id = "sp-fw-auto-panel";
        els.autoUpdateBadge = autoUpdateBadge;
        els.autoUpdatePanel = autoUpdatePanel;
        firmwareSubpanels.appendChild(autoUpdatePanel);
        var wifiFirmwareBody: any = document.createElement("div");
        var c6CurrentRow: any = document.createElement("div");
        c6CurrentRow.className = "sp-fw-row sp-fw-info-row";
        var c6CurrentLabel: any = document.createElement("span");
        c6CurrentLabel.className = "sp-fw-label";
        c6CurrentLabel.textContent = "Current";
        var c6CurrentValue: any = document.createElement("span");
        c6CurrentValue.className = "sp-fw-version";
        c6CurrentRow.appendChild(c6CurrentLabel);
        c6CurrentRow.appendChild(c6CurrentValue);
        wifiFirmwareBody.appendChild(c6CurrentRow);
        els.c6FirmwareCurrent = c6CurrentValue;
        var c6LatestRow: any = document.createElement("div");
        c6LatestRow.className = "sp-fw-row sp-fw-info-row";
        var c6LatestLabel: any = document.createElement("span");
        c6LatestLabel.className = "sp-fw-label";
        c6LatestLabel.textContent = "Available";
        var c6LatestValue: any = document.createElement("span");
        c6LatestValue.className = "sp-fw-version";
        c6LatestRow.appendChild(c6LatestLabel);
        c6LatestRow.appendChild(c6LatestValue);
        wifiFirmwareBody.appendChild(c6LatestRow);
        els.c6FirmwareLatest = c6LatestValue;
        var c6AutoUpdateToggle: any = toggleRow("Auto Update", "sp-set-c6-auto-update", state.c6FirmwareAutoUpdate);
        c6AutoUpdateToggle.input.addEventListener("change", function (this: any) {
            if (!state.c6FirmwareAutoUpdateSupported) {
                syncC6FirmwareUi();
                return;
            }
            state.c6FirmwareAutoUpdate = this.checked;
            requestApi.postC6FirmwareAutoUpdate(state.c6FirmwareAutoUpdate);
            syncC6FirmwareUi();
        });
        wifiFirmwareBody.appendChild(c6AutoUpdateToggle.row);
        els.c6FirmwareAutoUpdateRow = c6AutoUpdateToggle.row;
        els.c6FirmwareAutoUpdate = c6AutoUpdateToggle.input;
        var c6Actions: any = document.createElement("div");
        c6Actions.className = "sp-fw-actions sp-fw-actions-full";
        var c6UpdateBtn: any = createActionButton("sp-fw-btn", "Check for Update");
        c6UpdateBtn.addEventListener("click", function (this: any) {
            if (!state.c6FirmwareUpdateControlsSupported)
                return;
            if (c6FirmwareUpdateKnownAvailable() && state.c6FirmwareInstallControlsSupported) {
                state.c6FirmwareInstalling = true;
                state.c6FirmwareChecking = false;
                syncC6FirmwareUi();
                postC6FirmwareUpdateInstall();
                setTimeout(function (this: any) {
                    stateLoader.refreshFirmwareVersion();
                }, 5000);
                return;
            }
            state.c6FirmwareChecking = true;
            syncC6FirmwareUi();
            postC6FirmwareUpdateCheck();
            setTimeout(function (this: any) {
                state.c6FirmwareChecking = false;
                stateLoader.refreshFirmwareVersion();
                syncC6FirmwareUi();
            }, 10000);
        });
        c6Actions.appendChild(c6UpdateBtn);
        wifiFirmwareBody.appendChild(c6Actions);
        els.c6FirmwareUpdateBtn = c6UpdateBtn;
        var c6Status: any = document.createElement("div");
        c6Status.className = "sp-fw-status";
        wifiFirmwareBody.appendChild(c6Status);
        els.c6FirmwareStatus = c6Status;
        var c6Badge: any = disclosureBadge("Update available", "WiFi firmware update available");
        var wifiFirmwarePanel: any = inlineDisclosure("WiFi firmware", wifiFirmwareBody, false, c6Badge);
        wifiFirmwarePanel.id = "sp-fw-wifi-panel";
        els.c6FirmwareBadge = c6Badge;
        els.c6FirmwareCard = wifiFirmwarePanel;
        firmwareSubpanels.appendChild(wifiFirmwarePanel);
        var previousFirmwareBody: any = document.createElement("div");
        var fwVersionField: any = document.createElement("div");
        fwVersionField.className = "sp-field sp-fw-version-field";
        fwVersionField.appendChild(fieldLabel("Version", "sp-set-firmware-version"));
        var fwVersionSelect: any = document.createElement("select");
        fwVersionSelect.className = "sp-select";
        fwVersionSelect.id = "sp-set-firmware-version";
        fwVersionSelect.addEventListener("change", function (this: any) {
            state.firmwareSelectedVersion = this.value;
            syncPreviousFirmwareUi();
        });
        fwVersionField.appendChild(fwVersionSelect);
        previousFirmwareBody.appendChild(fwVersionField);
        els.fwVersionField = fwVersionField;
        els.fwVersionSelect = fwVersionSelect;
        var previousFirmwareActions: any = document.createElement("div");
        previousFirmwareActions.className = "sp-fw-previous-actions";
        var previousFirmwareInstallBtn: any = createActionButton("sp-fw-btn", "Install");
        previousFirmwareInstallBtn.addEventListener("click", function (this: any) {
            var info: any = selectedPreviousFirmwareInfo();
            if (!info || !firmwareUpdateControlsVisible())
                return;
            if (!window.confirm("Install older firmware " + info.latest_version + "? The display will restart during installation.")) {
                return;
            }
            previousFirmwareBody.appendChild(fwStatus);
            installPublicFirmwareViaWebOta(info);
        });
        previousFirmwareActions.appendChild(previousFirmwareInstallBtn);
        previousFirmwareBody.appendChild(previousFirmwareActions);
        els.fwPreviousInstallBtn = previousFirmwareInstallBtn;
        var previousFirmwarePanel: any = inlineDisclosure("Previous firmware", previousFirmwareBody, false);
        previousFirmwarePanel.id = "sp-fw-previous-panel";
        els.fwPreviousPanel = previousFirmwarePanel;
        firmwareSubpanels.appendChild(previousFirmwarePanel);
        fwBody.appendChild(firmwareSubpanels);
        var firmwareCardBadge: any = statusBadge("Firmware update available", "Update available");
        firmwareCardBadge.className = "sp-card-badge sp-hidden";
        els.firmwareCardBadge = firmwareCardBadge;
        var firmwareCard: any = makeCollapsibleCard("Firmware", fwBody, true, firmwareCardBadge);
        syncFirmwareVersionSelect();
        syncFirmwareUpdateUi();
        syncC6FirmwareUi();
        stateLoader.refreshFirmwareVersion();
        return {
            identityCard: actions.buildIdentityCard?.(),
            backupCard: backupCard,
            aiLayoutAccessCard: buildAiLayoutAccessCard(),
            diagnosticsCard: buildDiagnosticsCard(makeCollapsibleCard, createActionButton, toggleRow, requestApi.postSwitch),
            resetCard: window.location.protocol === "espdesktop-usb:"
                ? undefined
                : buildResetSettings(actions.exportBackup, makeCollapsibleCard, infoPanel),
            firmwareCard: firmwareCard,
        };
    }
    return {
        buildSystemSettingsCards,
    };
}
