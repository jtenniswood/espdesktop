import { screenSchedulePreferencesFromState } from "./model/screen_schedule_preferences";
import { displayThemePreferencesFromState } from "./model/display_theme_preferences";
import { createFirstRunSetup } from "./application/first_run_setup";
import { reviewEspDesktopDraft } from "./application/espdesktop_mcp_review";
import { resetAwareFetch } from "./api/reset_session";
import type { CardConfig } from "./contracts/types";
import * as DeviceConfig from "./device_config";
import * as Model from "./model";
import { createDeviceApi } from "./api/device_api";
import { companionFocusRegistrationValues, createCompanionCatalogue } from "./api/companion_catalogue";
import type { CompanionAction } from "./api/companion_catalogue";
import { NTP_SERVER_DEFAULTS, defaultTimezoneOptionsForDevice } from "./state/app_state";
import * as AppInstance from "./state/app_instance";
import { state } from "./state/app_instance";
import { textSpan } from "./application/ui_primitives";
import { createCoreFeature } from "./application/core";
import {
  createApplicationContext,
  createApplicationLayoutState,
  type ApplicationContext,
  type ApplicationDomServices,
} from "./application/application_context";
import { createCardRegistry } from "./application/card_registry";
import { createWebStyles } from "./application/styles";
import { createUiRuntimeState } from "./application/state";
import { createEnvironmentStateFeature } from "./application/environment_state";
import { createScreenRotationFeature } from "./application/screen_rotation_state";
import { createScreenScheduleStateFeature } from "./application/screen_schedule_state";
import { createAppearanceFeature } from "./application/appearance_state";
import { createFirmwareVersionFeature } from "./application/firmware_version_state";
import { createEntityStateFeature } from "./application/entity_state";
import { createClockBarFeature, type ClockBarFeature } from "./application/clock_bar_state";
import { createFirmwareUpdateFeature, type FirmwareUpdateFeature } from "./application/firmware_update_state";
import { createScreensaverTimeoutFeature } from "./application/screensaver_timeout";
import { createC6FirmwareFeature, type C6FirmwareFeature } from "./application/c6_firmware_ui";
import { createGridFeature } from "./application/grid";
import {
  createApplicationApiFeature,
  type ApplicationApiFeature,
} from "./application/api";
import { createFirmwareUpdatePostApiFeature, type FirmwareUpdatePostApiFeature } from "./application/firmware_update_post_api";
import { createPublicFirmwareInstallFeature, type PublicFirmwareInstallFeature } from "./application/public_firmware_install";
import { createConfigMediaOptionsFeature } from "./application/config_media_options";
import { createConfigImageOptionsFeature } from "./application/config_image_options";
import { createConfigWeatherOptionsFeature } from "./application/config_weather_options";
import { createConfigRobotCardOptionsFeature } from "./application/config_robot_card_options";
import { createConfigLockOptionsFeature } from "./application/config_lock_options";
import { createConfigModalTabOptionsFeature } from "./application/config_modal_tab_options";
import { createConfigSensorOptionsFeature } from "./application/config_sensor_options";
import { createConfigConfirmationOptionsFeature } from "./application/config_confirmation_options";
import { createConfigAccessClimateAlarmOptionsFeature } from "./application/config_access_climate_alarm_options";
import { createConfigCodecFeature } from "./application/config_codec";
import { createNativePanelConfigMigrationController } from "./application/native_panel_config_migration";
import { createConfigPersistenceFeature } from "./application/config_post_api";
import { createStateLoaderFeature, type StateLoaderFeature } from "./application/state_loader_api";
import { createGridMigrationFeature } from "./application/grid_migration";
import { createScreenSchedulePostApiFeature } from "./application/screen_schedule_post_api";
import { createClockBarPostApiFeature } from "./application/clock_bar_post_api";
import { createControlsShellFeature, renderPanelBrand } from "./application/controls_shell";
import { createSettingsPageHelpersFeature, type SettingsPageHelpersFeature } from "./application/settings_page_helpers";
import { createSettingsScheduleSectionFeature } from "./application/settings_schedule_section";
import { buildHomeAssistantSettings } from "./application/settings_home_assistant";
import { createSettingsSystemSectionFeature } from "./application/settings_system_section";
import { createSettingsCompanionSectionFeature } from "./application/settings_companion_section";
import { createConnectorsPageFeature, type ConnectorsPageFeature } from "./application/connectors_page";
import { createSettingsPageFeature, type SettingsPageFeature } from "./application/settings_page";
import { createControlsFieldsFeature, type ControlsFieldsFeature } from "./application/controls_fields";
import { createPreviewRenderFeature, type PreviewRenderFeature } from "./application/preview_render";
import { createButtonSettingsSelectionFeature, type ButtonSettingsSelectionFeature } from "./application/button_settings_selection";
import { createButtonSettingsRenderQueueFeature } from "./application/button_settings_render_queue";
import { createButtonSettingsIconPickerFeature } from "./application/button_settings_icon_picker";
import { createButtonSettingsFeature, type ButtonSettingsFeature } from "./application/button_settings";
import { createPreviewGridPlacementFeature } from "./application/preview_grid_placement";
import { createPreviewContextMenuFeature, type PreviewContextMenuFeature } from "./application/preview_context_menu";
import { createPreviewClipboardFeature } from "./application/preview_clipboard";
import { createNativePageTransfersFeature, validatePageTransferCards } from "./application/native_page_transfers";
import { pageDepth } from "./model/page_keys";
import { panelPageDocumentDepth } from "./model/panel_config_conversion";
import { createPreviewInteractionsFeature, type PreviewInteractionsFeature } from "./application/preview_interactions";
import { createCardEditorDraftController } from "./features/card_editor_draft_controller";
import { createCardEditorValidationController } from "./features/card_editor_validation_controller";
import { createCardEditorSaveController } from "./features/card_editor_save_controller";
import { createPreviewPlacementController } from "./features/preview_placement_controller";
import { createClockBarController } from "./features/clock_bar_controller";

import { createScreenScheduleController } from "./features/screen_schedule_controller";
import { createSettingsUiFeature } from "./features/settings";

import { createBackupImportController } from "./features/backup_import_controller";
import { createBackupExportController } from "./features/backup_export_controller";
import { createBackupFileController } from "./features/backup_file_controller";
import { createBackupRestoreController } from "./features/backup_restore_controller";
import { createBackupFeature } from "./features/backup";
import { createBackupContractFeature } from "./application/backup_contract";
import { createAppBackupFeature } from "./application/app_backup";
import { createAppStatusPreviewFeature, type AppStatusPreviewFeature } from "./application/app_status_preview";
import { createPanelIdentityFeature } from "./application/panel_identity";
import { createAppTitleFeature } from "./application/app_title";
import { createAppConfigEventsFeature } from "./application/app_config_events";
import { createAppStateEventHandlersFeature } from "./application/app_state_event_handlers";
import { createAppEventsFeature, type AppEventsFeature } from "./application/app_events";
import { createAppFeature, type AppFeature } from "./application/app";
import { startApp } from "./application/app_start";
import { createNativePageEditorFeature } from "./application/native_page_editor";
import { createReconnectController } from "./features/reconnect";
import { registerTimerCardTypes } from "./cards/timer";
import { registerAlarmCardTypes } from "./cards/alarm";
import { registerCompanionCardTypes } from "./cards/companion";
import { registerClimateCardTypes } from "./cards/climate";
import { createCoverLikeCardRegistration } from "./cards/cover_like_card";
import { registerDoorWindowCardTypes } from "./cards/door_window";
import { registerFanCardTypes } from "./cards/fan";
import { registerGarageCardTypes } from "./cards/garage";
import { registerGateCardTypes } from "./cards/gate";
import { registerImageCardTypes } from "./cards/image";
import { registerLawnMowerCardTypes } from "./cards/lawn_mower";
import { registerLightTemperatureCardTypes } from "./cards/light_temperature";
import { registerLockCardTypes } from "./cards/lock";
import { registerMediaCardTypes } from "./cards/media";
import { registerPresenceCardTypes } from "./cards/presence";
import { registerPushCardTypes } from "./cards/push";
import { registerSliderCardTypes } from "./cards/slider";
import { registerSubpageCardTypes } from "./cards/subpage";
import { registerSwitchCardTypes } from "./cards/switch";
import { registerVacuumCardTypes } from "./cards/vacuum";
import { registerWeatherCardTypes } from "./cards/weather";
import { registerWeatherForecastCardTypes } from "./cards/weather_forecast";
import { createAppTestHookRegistrar } from "./testing/app_test_hooks";
import { installAppTestHooksConfig } from "./testing/app_test_hooks_config";
import { installAppTestHooksPreview } from "./testing/app_test_hooks_preview";
import { installAppTestHooksBackup } from "./testing/app_test_hooks_backup";
import { installAppTestHooksSettings } from "./testing/app_test_hooks_settings";

declare const __ESPDESKTOP_TEST_HOOKS_ENABLED__: boolean;

const startupState = globalThis as typeof globalThis & {
  __ESPDESKTOP_START_EMBEDDED__?: () => void;
  __ESPDESKTOP_RELOAD_EMBEDDED__?: () => void;
  __ESPDESKTOP_UI_STARTED__?: boolean;
  __ESPDESKTOP_UI_STARTING__?: boolean;
};

function registerCards(
  context: ApplicationContext,
  publishGeneratedActions: (folders: readonly CompanionAction[]) => boolean,
) {
  const registry = context.cards;
  const fields = context.controllers.fields;
  const cardUi = {
    renderPreview: () => context.controllers.preview.render(),
    renderButtonSettings: (force?: boolean) => context.controllers.buttonSettings.render(force),
  };
  const coverLikeCards = createCoverLikeCardRegistration(registry, context.controllers.renderQueue, fields, cardUi);
  registerAlarmCardTypes(registry, context.configuration.accessClimateAlarm, context.controllers.renderQueue, fields, cardUi);
  registerTimerCardTypes(registry);
  const companionCards = registerCompanionCardTypes(
    registry,
    !!context.device.profile.features?.companion,
    context.dom.document,
    context.dom.fetch,
    fields,
    cardUi,
    context.configuration.modalTabs,
    context.configuration.codec,
    context.controllers.selection,
    context.layout.numSlots,
    context.controllers.connectorsPage,
    publishGeneratedActions,
    context.controllers.settingsUi,
  );
  registerClimateCardTypes(
    registry,
    context.configuration.modalTabs,
    context.configuration.accessClimateAlarm,
    context.controllers.renderQueue,
    fields,
  );
  registerDoorWindowCardTypes(registry, context.configuration.options, fields);
  registerFanCardTypes(registry, context.configuration.modalTabs, fields, cardUi);
  registerGarageCardTypes(
    coverLikeCards.register,
    context.configuration.accessClimateAlarm,
    context.configuration.confirmationOptions,
  );
  registerGateCardTypes(
    coverLikeCards.register,
    context.configuration.accessClimateAlarm,
  );
  registerImageCardTypes(
    registry,
    context.configuration.imageOptions,
  );
  registerLawnMowerCardTypes(registry, context.configuration.robotOptions, fields, cardUi);
  const lightCards = registerLightTemperatureCardTypes(registry, context.configuration.modalTabs, fields, cardUi);
  registerLockCardTypes(registry, context.configuration.lockOptions, fields, cardUi);
  registerMediaCardTypes(registry, context.configuration.mediaOptions, context.device.id, fields);
  registerPresenceCardTypes(registry, context.configuration.options, fields);
  registerPushCardTypes(registry, fields);
  registerSliderCardTypes(
    registry,
    context.configuration.modalTabs,
    lightCards,
    fields,
    context.controllers.settingsUi,
    !!context.device.profile.features?.companion,
    cardUi,
    context.dom.fetch,
  );
  const subpageCatalogue = createCompanionCatalogue(context.dom.fetch);
  registerSubpageCardTypes(registry, context.configuration.codec, context.core, context.controllers.selection,
    fields, cardUi, context.configuration.modalTabs, () => subpageCatalogue.load(true), companionCards);
  registerSwitchCardTypes(registry, context.configuration.confirmationOptions, lightCards, fields);
  registerVacuumCardTypes(registry, context.configuration.robotOptions, fields, cardUi);
  const weatherCards = registerWeatherCardTypes(registry, context.configuration.weatherOptions, fields, cardUi);
  registerWeatherForecastCardTypes(registry, weatherCards, fields);
  return lightCards;
}

function installTestHooks(context: ApplicationContext, lightCards: ReturnType<typeof registerLightTemperatureCardTypes>): void {
  const register = createAppTestHookRegistrar();
  installAppTestHooksConfig(
    context.cards,
    context.configuration.options,
    context.configuration.mediaOptions,
    context.configuration.imageOptions,
    context.configuration.weatherOptions,
    context.configuration.lockOptions,
    context.configuration.modalTabs,
    context.configuration.accessClimateAlarm,
    context.configuration.confirmationOptions,
    context.configuration.codec,
    lightCards,
    context.core,
    context.layout,
    context.configuration.persistence,
    context.controllers.preview,
    context.controllers.clipboard,
    context.controllers.contextMenu,
    context.controllers.fields,
    register,
  );
  installAppTestHooksPreview(context.cards, context.configuration.codec, context.runtime, context.core, context.layout, context.controllers.screenRotation, context.controllers.firmwareVersion, context.controllers.statusPreview, context.controllers.grid, register);
  installAppTestHooksBackup(context.layout, context.backup.contract, context.backup.application, register);
  installAppTestHooksSettings(
    () => defaultTimezoneOptionsForDevice(context.device.profile),
    context.controllers.environment,
    context.controllers.screensaverTimeout,
    context.controllers.firmwareVersion,
    context.controllers.firmwareUpdate,
    context.controllers.entityState,
    context.controllers.requestApi,
    context.controllers.statusPreview,
    context.controllers.publicFirmwareInstall,
    register,
  );
}

function composeApplicationContext(liveGeneratedActions: () => readonly CompanionAction[]): ApplicationContext {
  const fetchService: typeof fetch = typeof fetch === "function"
    ? resetAwareFetch
    : (() => Promise.reject(new Error("Fetch is not available"))) as typeof fetch;
  const dom: ApplicationDomServices = {
    document,
    window,
    fetch: fetchService,
    createEventSource: () => new EventSource("/events", { withCredentials: true }),
    schedule: ((callback: TimerHandler, delay?: number) => window.setTimeout(callback, delay)) as typeof setTimeout,
  };
  const displayDemo = dom.document.documentElement?.hasAttribute("data-espdesktop-display-demo") === true;
  const deviceApi = createDeviceApi((url, init) =>
    dom.fetch(url, init as RequestInit));
  const identity = createPanelIdentityFeature({
    document: dom.document, fetch: dom.fetch,
    changed: () => {
      pageTitle.applyPageTitle();
      const brand = dom.document.querySelector(".sp-brand");
      if (brand) renderPanelBrand(brand, dom.document, identity.current()?.name);
    },
    restart: async () => {
      const response = await requestApi.postButtonPress("Apply Configuration");
      if (!response?.ok) throw new Error("Name saved, but the panel could not restart. Try again.");
    },
    beforeSave: async () => {
      if (shell.isConfigLocked()) throw new Error("Wait for the current panel operation to finish before renaming.");
      await requestApi.postQueue;
      if (requestApi.postQueueError) throw new Error("Some configuration changes failed. Reload the page before renaming.");
    },
    makeCard: (title, body) => fields.makeCollapsibleCard(title, body, true),
    infoPanel: (id, text) => settingsUi.infoPanel(id, text),
  });
  const pageTitle = createAppTitleFeature({
    panelIdentity: identity.current,
    document: dom.document,
    eventStreamEnabled: () => {
      try { return new URLSearchParams(dom.window.location.search).get("events") === "1"; }
      catch (_) { return false; }
    },
    eventSourceAvailable: () => typeof EventSource === "function",
    createEventSource: dom.createEventSource,
  });
  const layout = createApplicationLayoutState(
    DeviceConfig.deviceId,
    DeviceConfig.deviceConfig,
  );
  const runtime = createUiRuntimeState(layout, dom.document);
  let requestApi: ApplicationApiFeature;
  let stateLoader: StateLoaderFeature;
  let appEvents: AppEventsFeature;
  let selection: ButtonSettingsSelectionFeature;
  let preview: PreviewRenderFeature;
  let contextMenu: PreviewContextMenuFeature;
  let interactions: PreviewInteractionsFeature;
  let fields: ControlsFieldsFeature;
  let settingsHelpers: SettingsPageHelpersFeature;
  let settingsPage: SettingsPageFeature;
  let connectorsPage: ConnectorsPageFeature;
  let buttonSettings: ButtonSettingsFeature;
  let app: AppFeature;
  const shell = createControlsShellFeature(runtime, {
    displayDemo,
    document: dom.document,
    panelName: () => identity.current()?.name,
    state: AppInstance.state,
    schedule: dom.schedule,
    cancelSchedule: (handle) => { dom.window.clearTimeout(handle); },
    buildSettingsPage: (parent) => { settingsPage.buildSettingsPage(parent); },
    closeSettings: () => { selection.closeSettings(); },
    postButtonPress: (name) => requestApi.postButtonPress(name),
    waitForReboot: () => { stateLoader.waitForReboot(); },
    hideContextMenu: () => { contextMenu.hide(); },
    hideSettingsOverlay: () => { selection.hideSettingsOverlay(); },
    clearPlaceholder: () => { interactions.clearPlaceholder(); },
    updatePreviewHint: () => { selection.updatePreviewHint(); },
    renderPreview: () => { preview.render(); },
    screenKeys: () => Object.keys(AppInstance.state.subpages).map(Number)
      .filter((key) => key > layout.numSlots && key <= 32).sort((a, b) => a - b),
    enterScreen: (key) => {
      AppInstance.state.editingSubpage = key;
      AppInstance.state.subpageSelectedSlots = [];
      AppInstance.state.subpageLastClicked = -1;
      if (key != null) configurationCodec.buildSubpageGrid(configurationCodec.getSubpage(key));
      preview.render();
      buttonSettings.render();
    },
    addScreen: async () => {
      const used = new Set(shell.screenKeys());
      let key = layout.numSlots + 1;
      while (key <= 32 && used.has(key)) key++;
      if (key > 32) return false;
      const result = await nativePanelConfig.writeSubpage(key, "B");
      if (result !== "saved" && result !== "mirror-failed") return false;
      configurationCodec.getSubpage(key);
      shell.enterScreen(key);
      return true;
    },
    removeScreen: async (key) => {
      const result = await nativePanelConfig.writeSubpage(key, "");
      if (result !== "saved" && result !== "mirror-failed") return false;
      delete AppInstance.state.subpages[key];
      if (AppInstance.state.editingSubpage === key) shell.enterScreen(null);
      preview.render();
      return true;
    },
    renameScreen: async (key, name) => {
      const page = configurationCodec.getSubpage(key);
      if (!page) return false;
      const previous = page.title;
      page.title = String(name || "").trim();
      const result = await configurationPersistence.saveSubpageEntity(key);
      if (result !== "saved" && result !== "mirror-failed" && result !== true) {
        if (previous === undefined) delete page.title;
        else page.title = previous;
        return false;
      }
      preview.render();
      buttonSettings.render();
      return true;
    },
    moveScreen: async (key, targetIndex) => {
      const keys = shell.screenKeys().slice();
      const from = keys.indexOf(key);
      if (from < 0 || targetIndex < 0 || targetIndex >= keys.length || from === targetIndex) return false;
      const order = keys.slice();
      const moved = order[from]!;
      order.splice(from, 1);
      order.splice(targetIndex, 0, moved);
      const atomic = nativePanelConfig.beginAtomicEdit();
      if (!atomic) return false;
      const pages = new Map(keys.map(k => [k, AppInstance.state.subpages[k]]));
      const editing = AppInstance.state.editingSubpage;
      for (let index = 0; index < keys.length; index++)
        AppInstance.state.subpages[keys[index]!] = pages.get(order[index]!)!;
      if (editing != null) {
        const movedTo = order.indexOf(editing);
        if (movedTo >= 0) AppInstance.state.editingSubpage = keys[movedTo]!;
      }
      let saved = false;
      try {
        const results = await Promise.all(keys.map(k => configurationPersistence.saveSubpageEntity(k)));
        saved = await atomic.finish(results.every(result => result === "saved" || result === "mirror-failed" || result === true));
      } finally {
        atomic.cancel();
        if (!saved) {
          for (const [slot, page] of pages) AppInstance.state.subpages[slot] = page!;
          AppInstance.state.editingSubpage = editing;
        }
        preview.render();
        buttonSettings.render();
      }
      return saved;
    },
  });
  let confirmationOptions: ReturnType<typeof createConfigConfirmationOptionsFeature>;
  let clockBarState: ClockBarFeature;
  let statusPreview: AppStatusPreviewFeature;
  const entityState = createEntityStateFeature({
    actionCardStateEntity: (button) => confirmationOptions.actionCardStateEntity(button),
    totalSlots: () => layout.totalSlots,

    textInput: (id, value, placeholder) => fields.textInput(id, value, placeholder),
  });
  const screenRotation = createScreenRotationFeature(runtime, layout, {
    applyButtonOrder: (value, skipSpanNormalization) => grid.applyButtonOrderValue(value, skipSpanNormalization),
    postNormalizedOrder: (value) => requestApi.postText(entityState.entityName("button_order"), value),
    renderPreview: () => preview.render(),
  });
  const appearance = createAppearanceFeature(runtime, {
    renderPreview: () => preview.render(),
    postOnColor: (value) => requestApi.postText(entityState.entityName("button_on_color"), value),
  });
  let firmwareUpdate: FirmwareUpdateFeature;
  let firmwarePostApi: FirmwareUpdatePostApiFeature;
  let publicFirmwareInstall: PublicFirmwareInstallFeature;
  let c6Firmware: C6FirmwareFeature;
  const firmwareVersion = createFirmwareVersionFeature(runtime, {
    syncVersionSelect: () => firmwareUpdate.syncVersionSelect(),
    renderUpdateStatus: () => firmwareUpdate.renderStatus(),
    stopInstallRefreshIfComplete: () => firmwareUpdate.stopInstallRefreshIfComplete(),
  });
  firmwareUpdate = createFirmwareUpdateFeature(runtime, layout.deviceId, firmwareVersion, {
    postInstall: () => firmwarePostApi.postFirmwareUpdateInstall(),
    refreshVersion: () => stateLoader.refreshFirmwareVersion(),
    installViaWebOta: (info) => { void publicFirmwareInstall.installPublicFirmwareViaWebOta(info); },
    c6UpdateKnownAvailable: () => c6Firmware.updateKnownAvailable(),
  });
  c6Firmware = createC6FirmwareFeature(runtime, firmwareUpdate);

  const environment = createEnvironmentStateFeature(
    () => defaultTimezoneOptionsForDevice(layout.config),
  );
  dom.document.addEventListener("espdesktop-reset-stale", () => {
    shell.setConfigLocked(true, "Device reset — reload this page before editing.");
    shell.showBanner("The device was reset. Reload this page before making changes.", "error");
  });
  const nativePanelConfig = createNativePanelConfigMigrationController({
    deviceProfile: () => layout.deviceId,
    slotCount: () => layout.numSlots,
    presetPageGeometry: () => ({ columns: layout.gridCols, slots: layout.previewSlots }),
    entityName: (name) => entityState.entityName(name),
    entityNameForSlot: (name, slot) => entityState.entityNameForSlot(name, slot),
    normalizeHexColor: (value, fallback) => Model.normalizeHexColor(value, fallback),
    showBanner: shell.showBanner,
    delay: (callback, milliseconds) => dom.schedule(callback, milliseconds),
    saved: document => {
      state.nativeHasNestedPages = panelPageDocumentDepth(document) > 1;
      state.nativePanelDocument = { ...document, buttons: { ...document.buttons }, subpages: { ...document.subpages }, settings: { ...document.settings } };
      runtime.els.syncAppSubpageMode?.();
      runtime.els.syncCompanionScreenSleep?.();
    },
  }, dom.fetch);
  const configurationPersistence = createConfigPersistenceFeature(nativePanelConfig, runtime, layout, entityState, shell);
  const cards = createCardRegistry();
  const iconPicker = createButtonSettingsIconPickerFeature(dom.document, () => preview.render());
  const renderQueue = createButtonSettingsRenderQueueFeature(runtime, {
    document: dom.document,
    requestFrame: (callback) => requestAnimationFrame(callback),
    renderPreview: () => preview.render(),
    renderButtonSettings: () => buttonSettings.render(),
    closeSettings: () => selection.closeSettings(),
  });
  const configurationOptions = createConfigSensorOptionsFeature(cards);
  const mediaConfigurationOptions = createConfigMediaOptionsFeature(layout.config);
  const imageConfigurationOptions = createConfigImageOptionsFeature({
    layout,
    mediaOptions: mediaConfigurationOptions,
    showBanner: shell.showBanner,
  });
  const weatherConfigurationOptions = createConfigWeatherOptionsFeature(layout.config);
  const robotConfigurationOptions = createConfigRobotCardOptionsFeature();
  const lockConfigurationOptions = createConfigLockOptionsFeature();
  let configurationCodec: ReturnType<typeof createConfigCodecFeature>;
  const core = createCoreFeature(
    layout,
    (subpage) => configurationCodec.serializeSubpageGrid(subpage),
    runtime,
    {
      state: AppInstance.state,
      document: dom.document,
      clockBarVisibleInPreview: () => clockBarState.visibleInPreview(),
      postButtonOrder: (value) => requestApi.postText(entityState.entityName("button_order"), value),
      saveSubpage: (homeSlot) => configurationPersistence.saveSubpageEntity(Number(homeSlot)),
    },
  );
  const modalTabOptions = createConfigModalTabOptionsFeature({
    document: dom.document,
    renderButtonSettings: () => buttonSettings.render(),
  });
  const accessClimateAlarmOptions = createConfigAccessClimateAlarmOptionsFeature(modalTabOptions);
  confirmationOptions = createConfigConfirmationOptionsFeature(accessClimateAlarmOptions);
  configurationCodec = createConfigCodecFeature(
    cards,
    configurationOptions,
    mediaConfigurationOptions,
    imageConfigurationOptions,
    weatherConfigurationOptions,
    robotConfigurationOptions,
    lockConfigurationOptions,
    modalTabOptions,
    accessClimateAlarmOptions,
    confirmationOptions,
    layout,
    configurationPersistence,
    renderQueue,
    {
      renderPreview: () => preview.render(),
      renderButtonSettings: (force) => buttonSettings.render(force),
    },
  );
  configurationPersistence.connectCodec(configurationCodec);
  const cardEditorDraft = createCardEditorDraftController({
    cloneCard: (button) => Model.cloneCardConfig(button),
    emptyCard: () => Model.emptyCardConfig(),
  });
  const cardEditorSave = createCardEditorSaveController({
    emptyCard: () => Model.emptyCardConfig(),
    copyCard: (target, source) => {
      Model.copyCardConfig(target, source);
      configurationCodec.normalizeButtonConfig(target);
    },
  });
  const cardEditorValidation = createCardEditorValidationController();
  const previewPlacement = createPreviewPlacementController();
  const screenSchedule = createScreenScheduleController({
    trigger: (value, enabled) => Model.normalizeScheduleTrigger(value, enabled),
    sensorActivation: (value) => Model.normalizeScheduleSensorActivation(value),
    hour: (value, fallback) => Model.normalizeHour(value, fallback),
    mode: (value) => Model.normalizeScheduleMode(value),
    wakeTimeout: (value) => Model.normalizeScheduleWakeTimeout(value),
    wakeBrightness: (value) => Model.normalizeScheduleWakeBrightness(value),
    dimmedBrightness: (value) => Model.normalizeScheduleDimmedBrightness(value),
    clockBrightness: (value) => Model.normalizeScheduleClockBrightness(value),
  });
  const screenScheduleState = createScreenScheduleStateFeature(
    screenSchedule,
    runtime,
    {
      syncClockScreensaverControls: () => settingsHelpers.syncClockScreensaverControls(),
      updateSunInfo: () => statusPreview.updateSunInfo(),
    },
  );
  const screensaverTimeout = createScreensaverTimeoutFeature(runtime, screenScheduleState);
  requestApi = createApplicationApiFeature(
    nativePanelConfig,
    deviceApi,
    entityState,
    screensaverTimeout,
    shell,
  );
  firmwarePostApi = createFirmwareUpdatePostApiFeature(entityState, requestApi);
  const schedulePostApi = createScreenSchedulePostApiFeature(entityState, requestApi, async (patch, legacy) => {
    try {
      await stateLoader.waitForInitialState();
      const current = screenSchedulePreferencesFromState(state);
      const availability = await nativePanelConfig.waitForDiscovery();
      if (availability === "legacy-fallback" ||
          (availability === true && !nativePanelConfig.client?.supportsScreenSchedulePreferences())) {
        legacy();
        return true;
      } else if (availability === true) {
        return await nativePanelConfig.writeScreenSchedulePreference(patch, current) === "saved";
      } else {
        shell.showBanner("Could not save the night schedule. Check the display’s connection and try again.", "error");
      }
    } catch {
      shell.showBanner("Could not read the current night schedule. Check the display’s connection and try again.", "error");
    }
    return false;
  });
  const clockBarPostApi = createClockBarPostApiFeature(entityState, requestApi);
  configurationPersistence.connectRequestApi(requestApi);
  configurationCodec.connectRequestApi(requestApi);
  const grid = createGridFeature(configurationCodec, runtime, layout, entityState, requestApi, renderQueue, () => nativePanelConfig.markLocalEdit());
  fields = createControlsFieldsFeature(cards, configurationOptions, shell, requestApi);
  const placement = createPreviewGridPlacementFeature({
    controller: previewPlacement,
    layout,
    codec: configurationCodec,
    grid,
  });
  const gridMigration = createGridMigrationFeature(runtime, layout, {
    renderPreview: () => preview.render(),
    renderButtonSettings: () => buttonSettings.render(),
    postOrder: (value) => { void requestApi.postText(entityState.entityName("button_order"), value); },
  });
  const focusTargetCatalogue = createCompanionCatalogue(dom.fetch);
  configurationPersistence.connectFocusRegistrationPublisher(() => {
    void focusTargetCatalogue.saveFocusRegistrations(
      companionFocusRegistrationValues(state.buttons, state.subpages),
    ).catch(() => { /* Keep card editing available when Companion is offline. */ });
  });
  stateLoader = createStateLoaderFeature(
    runtime,
    layout,
    screensaverTimeout,
    firmwareVersion,
    firmwareUpdate,
    c6Firmware,
    entityState,
    shell,
    requestApi,
    gridMigration,
    {
      subpageEntityKeys: configurationPersistence.subpageEntityKeys,
      connectEvents: () => appEvents.connect(),
      publishCompanionURLTargets: () => {
        void focusTargetCatalogue.saveFocusRegistrations(
          companionFocusRegistrationValues(state.buttons, state.subpages),
        ).catch(() => { /* Keep saved card editing available when Companion is offline. */ });
      },
    },
  );
  const clockBar = createClockBarController();
  clockBarState = createClockBarFeature(clockBar, runtime, core, {
    hideSettingsOverlay: () => selection.hideSettingsOverlay(),

    updateItemUi: () => statusPreview.updateClockBarItemUi(),

    postTime: (value) => clockBarPostApi.postClockBarTime(value),

    postNetworkStatus: (value) => clockBarPostApi.postNetworkStatusIcon(value),
    renderSelectionBar: () => selection.renderSelectionBar(grid.ctx()),
    updateNetworkPreview: () => statusPreview.updateNetworkPreview(),

  });
  statusPreview = createAppStatusPreviewFeature(runtime, core, layout, environment, clockBarState);
  const settingsUi = createSettingsUiFeature({
    document: dom.document,
    textSpan: (text, className) => textSpan(text, className),
    createDisclosureChevron: shell.createDisclosureChevron,
  });

  settingsHelpers = createSettingsPageHelpersFeature({
    settingsUiFeature: settingsUi,

    codec: configurationCodec,
    runtime,
    screenScheduleState,
    clockBar: clockBarState,
    entityState,
    shell,
    requestApi,
    statusPreview,
    clockBarPostApi,
    fields,

  });
  selection = createButtonSettingsSelectionFeature(
    runtime,
    clockBarState,
    entityState,
    shell,
    statusPreview,
    grid,
    renderQueue,
    {
      document: dom.document,
      fields,
      renderPreview: () => preview.render(),
      renderButtonSettings: (force) => buttonSettings.render(force),
      showSelectionMenu: (event) => contextMenu.showSelection(event),
      contextMenuContains: (target) => contextMenu.contains(target),

    },
  );
  preview = createPreviewRenderFeature({
    displayDemo,
    updateClockBarItemUi: statusPreview.updateClockBarItemUi,
    document: dom.document,
    layout,
    cards,
    confirmationOptions,
    codec: configurationCodec,
    runtime,
    screenRotation,
    shell,
    grid,
    selection,
    homeAssistantSupported: () => nativePanelConfig.homeAssistantSupportEnabled(),
    windowsCompanionConnected: () => connectorsPage?.windowsCompanionConnected() ?? false,
    liveGeneratedActions,
  });
  const nativeTransfers = createNativePageTransfersFeature({
    native: nativePanelConfig, editor: () => nativePages, layout, api: requestApi, grid, shell,
    validate: (entries, target, moving) => {
      let images = 0;
      const checkCard = (button: CardConfig, inSubpage: boolean) => {
        const definition = cards.definitions[button.type || ""];
        if (!definition || preview.configDisabled(button) || (inSubpage && !preview.registryValue(definition, "allowInSubpage", false)))
          throw new Error("A copied card is not supported on this page.");
        if (imageConfigurationOptions.isImageCard(button)) ++images;
      };
      validatePageTransferCards(entries, target, configurationCodec, checkCard);
      if (!moving && !imageConfigurationOptions.canAddImageCards(images))
        throw new Error(imageConfigurationOptions.imageSlotCapacityMessage());
    },
  });
  const clipboard = createPreviewClipboardFeature({
    homeAssistantSupported: () => nativePanelConfig.homeAssistantSupportEnabled(),
    nativeTransfers,
    configPersistence: configurationPersistence,
    document: dom.document,
    layout,
    cards,
    imageOptions: imageConfigurationOptions,
    sensorOptions: configurationOptions,
    codec: configurationCodec,
    entityState,
    shell,
    requestApi,
    grid,
    preview,
    placement,
    deleteSlot: (slot) => interactions.deleteSlot(slot),
    deleteButtons: (slots) => interactions.deleteButtons(slots),
    emptyButtonConfig: () => interactions.emptyButtonConfig(),
  });
  contextMenu = createPreviewContextMenuFeature({
    configPersistence: configurationPersistence,
    document: dom.document,
    window: dom.window,
    layout,
    cards,
    codec: configurationCodec,
    clockBar: clockBarState,
    shell,
    statusPreview,
    grid,
    selection,
    preview,
    clipboard,
    renderPreview: () => preview.render(),
    renderButtonSettings: () => buttonSettings.render(),
    openCardSettings: (slot) => buttonSettings.openCardSettings(slot),
    openAppShortcutSettings: () => buttonSettings.openAppShortcutSettings(),

    addSlot: (position) => interactions.addSlot(position),
    addSubpageSlot: (position) => interactions.addSubpageSlot(position),
    duplicateButton: (slot) => interactions.duplicateButton(slot),
    duplicateSubpageButton: (slot) => interactions.duplicateSubpageButton(slot),
    deleteSlot: (slot) => interactions.deleteSlot(slot),
    deleteButtons: (slots) => interactions.deleteButtons(slots),
  });
  interactions = createPreviewInteractionsFeature({
    homeAssistantSupported: () => nativePanelConfig.homeAssistantSupportEnabled(),
    nativeTransfers,
    cardEditorDraft,
    configPersistence: configurationPersistence,
    layout,
    window: dom.window,
    imageOptions: imageConfigurationOptions,
    codec: configurationCodec,
    runtime,
    entityState,
    shell,
    requestApi,
    grid,
    selection,
    placement,
    contextMenu,
    renderPreview: () => preview.render(),
    renderButtonSettings: (force) => buttonSettings.render(force),
  });
  buttonSettings = createButtonSettingsFeature(
    cardEditorDraft, cardEditorValidation, cardEditorSave,
    configurationPersistence, cards, imageConfigurationOptions,
    confirmationOptions, configurationCodec, layout, runtime, entityState,
    shell, requestApi, grid, iconPicker, selection, preview, interactions, fields,
    {
      homeAssistantEnabled: () => connectorsPage
        ? connectorsPage.homeAssistantCardPickerEnabled()
        : true,
      homeAssistantConfigured: () => connectorsPage
        ? connectorsPage.homeAssistantConfigured()
        : true,
      companionPlatform: () => connectorsPage?.companionPlatform(),
    },
  );
  const configEvents = createAppConfigEventsFeature(configurationPersistence, configurationCodec, layout, renderQueue);
  const nativePages = createNativePageEditorFeature({ native: nativePanelConfig, codec: configurationCodec, layout, runtime,
    document: dom.document, shell, closeSettings: selection.closeSettings, displayDemo,
    render: () => { preview.render(); buttonSettings.render(); appearance.syncColorUi(); },
    canApply: () => !grid.hasPendingMainGridSave(),
  });
  configurationCodec.connectNativePageRefresh(() => nativePages.refresh());
  const stateEventHandlers = createAppStateEventHandlersFeature(
    runtime,
    core,
    environment,
    screenScheduleState,
    screensaverTimeout,
    screenRotation,
    appearance,
    firmwareVersion,
    firmwareUpdate,
    c6Firmware,
    clockBarState,
    statusPreview,
    grid,
    settingsHelpers,
    preview,
  );
  const backupModel = createBackupFeature({
    deviceId: layout.deviceId,
    gridCols: layout.gridCols,
    numSlots: layout.numSlots,
    normalizeButtonConfig: (button) => configurationCodec.normalizeButtonConfig(button),
    parseSubpageConfig: (value) => configurationCodec.parseSubpageConfig(value),
    serializeSubpageConfig: (subpage) => configurationCodec.serializeSubpageConfig(subpage),
    buildSubpageGrid: (subpage) => {
      configurationCodec.buildSubpageGridAndNormalizeOrder(subpage);
      return subpage.grid || [];
    },
  });
  const backupContract = createBackupContractFeature(backupModel, configurationCodec, cards, layout);
  const normalizeImportedPanelSettings = (settings: any) => {
    if (!settings) return null;
    return Model.normalizeBackupPanelSettings(settings, {
      timezone: state.timezone,
      language: state.language,
      clockFormat: state.clockFormat,
      clockFormatOptions: state.clockFormatOptions,
      ntpDefaults: NTP_SERVER_DEFAULTS,
      ntpServer1: state.ntpServer1,
      ntpServer2: state.ntpServer2,
      ntpServer3: state.ntpServer3,
      autoUpdate: state.autoUpdate,
      updateFrequency: state.updateFrequency,
      updateFrequencyOptions: state.updateFreqOptions,
      screenRotationOptions: screenRotation.allOptions(),
      screenRotationDefault: layout.config.features?.screenRotationDefault ?? "0",
    });
  };
  const gridColsForImportedSettings = (importedSettings: any): number => {
    const rotation = importedSettings ? importedSettings.screenRotation : state.screenRotation;
    const profile = core.isPortraitRotation(rotation) && layout.config.portrait
      ? layout.config.portrait
      : layout.config;
    return profile.cols || layout.config.cols;
  };
  const backupExport = createBackupExportController({
    serializeButtonConfig: (button) => configurationCodec.serializeButtonConfig(button),
    serializeSubpageConfig: (subpage) => configurationCodec.serializeSubpageConfig(subpage),
  });
  const backupImport = createBackupImportController<any, any, any, any>({
    normalizeBackup: (data) => backupContract.normalizeBackupConfig(data),
    normalizeSettings: normalizeImportedPanelSettings,
    gridColsForSettings: gridColsForImportedSettings,
    getGridCols: () => layout.gridCols,
    setGridCols: (gridCols) => { layout.gridCols = gridCols; },
    planBackupImport: (data, target) => backupContract.planBackupImport(data, target),
  });
  const backupRestore = createBackupRestoreController<any, any>({
    plan: backupImport.plan,
    warnings: (plannedImport) => plannedImport.backupPlan.warnings,
    showBanner: shell.showBanner,
    setPostThrottle: (milliseconds) => requestApi.setPostThrottle(milliseconds),
    resetPostQueueError: () => requestApi.resetPostQueueError(),
    postQueueIdle: () => requestApi.postQueueIdle(),
    postQueueHadError: () => requestApi.postQueueHadError(),
  });
  const backupFile = createBackupFileController({
    transport: {
      download(content, filename) {
        const blob = new Blob([content], { type: "application/json" });
        const usbExport = (window as Window & { espdesktopUSBExportBackup?: (blob: Blob, filename: string) => Promise<void> }).espdesktopUSBExportBackup;
        if (window.location.protocol === "espdesktop-usb:" && usbExport) {
          void usbExport(blob, filename);
          return;
        }
        const url = URL.createObjectURL(blob);
        const link = dom.document.createElement("a");
        link.href = url;
        link.download = filename;
        dom.document.body.appendChild(link);
        link.click();
        dom.document.body.removeChild(link);
        URL.revokeObjectURL(url);
      },
      chooseJsonFile(onText, onError) {
        const input = dom.document.createElement("input");
        input.type = "file";
        input.accept = ".json";
        input.style.display = "none";
        const cleanupInput = () => {
          if (input.parentNode) input.parentNode.removeChild(input);
        };
        input.addEventListener("cancel", cleanupInput);
        input.addEventListener("change", () => {
          if (!input.files || !input.files[0]) {
            cleanupInput();
            return;
          }
          const reader = new FileReader();
          reader.onerror = () => {
            cleanupInput();
            onError();
          };
          reader.onload = () => {
            cleanupInput();
            onText(String(reader.result || ""));
          };
          reader.readAsText(input.files[0]);
        });
        dom.document.body.appendChild(input);
        input.click();
      },
    },
    showBanner: shell.showBanner,
  });
  const backupApplication = createAppBackupFeature({
    identity,
    waitForInitialState: () => stateLoader.waitForInitialState(),
    layout,
    backupExport,
    backupImport,
    backupRestore,
    backupFile,
    normalizeImportedPanelSettings,
    gridColsForImportedSettings,
    nativePanelConfig,
    codec: configurationCodec,
    configPersistence: configurationPersistence,
    backupContract,
    runtime,
    core,
    screenScheduleState,
    screensaverTimeout,
    firmwareUpdate,
    clockBar: clockBarState,
    entityState,
    shell,
    requestApi,
    statusPreview,
    grid,
    schedulePostApi,
    clockBarPostApi,
    settingsHelpers,
    preview,
    buttonSettings,
  });
  const usbEditor = !!dom.document.querySelector?.('meta[name="espdesktop-transport"][content="usb"]');
  if (usbEditor) Object.assign(dom.window, { espdesktopSerializeUnsavedLayout: backupApplication.serializeUnsavedLayout });
  const reconnect = createReconnectController<unknown>({
    eventStreamEnabled: stateLoader.eventStreamEnabled,
    loadInitialState: stateLoader.loadInitialState,
    createEventSource: dom.createEventSource,
    getActiveSource: () => runtime.eventSource,
    setActiveSource: (source) => { runtime.eventSource = source; },
    schedule: (callback, delayMs) => dom.schedule(callback, delayMs),
  });
  appEvents = createAppEventsFeature(
    reconnect,
    stateEventHandlers,
    configEvents,
    runtime,
    pageTitle,
    firmwareVersion,
    firmwareUpdate,
    c6Firmware,
    entityState,
    shell,
    stateLoader,
    gridMigration,
    nativePages,
    usbEditor,
  );
  publicFirmwareInstall = createPublicFirmwareInstallFeature(
    deviceApi,
    layout.deviceId,
    firmwareUpdate,
    shell,
    requestApi,
    appEvents,
  );
  const scheduleSection = createSettingsScheduleSectionFeature(
    runtime, screenScheduleState, schedulePostApi, fields, settingsHelpers,
  );
  const systemSection = createSettingsSystemSectionFeature({
    nativePanelConfig,
    buildIdentityCard: identity.buildCard,
    exportBackup: backupApplication.exportConfig,
    importBackup: backupApplication.importConfig,
  }, runtime, firmwareVersion, firmwareUpdate, c6Firmware, shell, requestApi,
  stateLoader, firmwarePostApi, publicFirmwareInstall, fields,
  settingsHelpers);
  const companionSection = createSettingsCompanionSectionFeature(dom, shell, fields);
  connectorsPage = createConnectorsPageFeature(
    dom, companionSection, !!layout.config.features?.companion,
    () => buildHomeAssistantSettings(
      fields.makeCollapsibleCard, fields.toggleRow, settingsUi,
    ),
    settingsUi,
  );
  let pickerHomeAssistantEnabled = connectorsPage.homeAssistantCardPickerEnabled();
  let pickerHomeAssistantConfigured = connectorsPage.homeAssistantConfigured();
  let pickerCompanionPlatform = connectorsPage.companionPlatform();
  connectorsPage.onStatusChange(() => {
    const enabled = connectorsPage.homeAssistantCardPickerEnabled();
    const configured = connectorsPage.homeAssistantConfigured();
    const platform = connectorsPage.companionPlatform();
    if (enabled === pickerHomeAssistantEnabled && configured === pickerHomeAssistantConfigured &&
      platform === pickerCompanionPlatform) return;
    pickerHomeAssistantEnabled = enabled;
    pickerHomeAssistantConfigured = configured;
    const windowsChanged = (platform === "windows") !== (pickerCompanionPlatform === "windows");
    pickerCompanionPlatform = platform;
    if (windowsChanged) preview.render();
    buttonSettings.render();
  });
  settingsPage = createSettingsPageFeature(
    configurationCodec, runtime, core, layout, environment, screenScheduleState,
    screenRotation, appearance, clockBarState, entityState,
    shell, requestApi, statusPreview, schedulePostApi,
    clockBarPostApi, fields, settingsHelpers, scheduleSection,
    systemSection, preview, connectorsPage, () => firstRunSetup.open(),
    nativePanelConfig,
    async (patch, legacySave) => {
      try {
        await stateLoader.waitForInitialState();
      } catch {
        shell.showBanner("Could not read the current theme. Check the display’s connection and try again.", "error");
        return;
      }
      const fallback = displayThemePreferencesFromState(state);
      const availability = await nativePanelConfig.waitForDiscovery();
      if (availability === "legacy-fallback" ||
          (availability === true && !nativePanelConfig.client?.supportsDisplayThemePreferences())) {
        legacySave();
      } else if (availability === true) {
        await nativePanelConfig.writeDisplayThemePreference(patch, fallback);
      } else {
        shell.showBanner("Could not save the theme. Check the display’s connection and try again.", "error");
      }
    },
  );
  const firstRunSetup = createFirstRunSetup({
    ...dom, capacity: layout.numSlots, deviceProfile: layout.deviceId, supported: !!layout.config.features?.companion,
    native: nativePanelConfig, connectors: connectorsPage, fields, shell,
    autoSwitchEnabled: () => state.autoOpenAppSubpages,
    onSaved: (mirrorFailed) => {
      shell.switchTab("screen");
      nativePages.invalidate();
      void nativePages.refresh();
      if (!mirrorFailed) {
        shell.showBanner("Setup saved.", "success");
      }
    },
  });
  app = createAppFeature(
    pageTitle, createWebStyles(layout.config.dragAnimation), core, screenRotation,
    clockBarState, shell, appEvents, statusPreview, selection, contextMenu,
    interactions, preview, buttonSettings, connectorsPage, firstRunSetup,
  );
  requestApi.connectReconnect(appEvents.connect);
  dom.schedule(() => { void identity.load().catch(() => {}); }, 0);
  return createApplicationContext({
    layout,
    model: Model,
    state: AppInstance.state,
    runtime,
    core,
    api: deviceApi,
    nativeConfiguration: nativePanelConfig,
    configurationPersistence,
    configurationOptions,
    mediaConfigurationOptions,
    imageConfigurationOptions,
    weatherConfigurationOptions,
    robotConfigurationOptions,
    lockConfigurationOptions,
    modalTabOptions,
    accessClimateAlarmOptions,
    confirmationOptions,
    configurationCodec,
    backupContract,
    backupExport,
    backupFile,
    backupImport,
    backupRestore,
    backupApplication,
    appearance,
    firmwareVersion,
    firmwareUpdate,
    firmwarePostApi,
    schedulePostApi,
    clockBarPostApi,
    publicFirmwareInstall,
    c6Firmware,
    clockBarState,
    entityState,
    shell,
    requestApi,
    stateLoader,
    gridMigration,
    configEvents,
    stateEventHandlers,
    appEvents,
    statusPreview,
    grid,

    cardEditorDraft,
    cardEditorSave,
    cardEditorValidation,
    clockBar,
    pageTitle,
    previewPlacement,
    reconnect,
    screenSchedule,
    screenScheduleState,
    screenRotation,
    screensaverTimeout,
    settingsUi,

    environment,
    iconPicker,
    renderQueue,
    fields,
    selection,
    preview,
    placement,
    clipboard,
    contextMenu,
    interactions,
    buttonSettings,
    connectorsPage,
    app,
    dom,
    cards,
  });
}

function startEspDesktop(): void {
  if (startupState.__ESPDESKTOP_UI_STARTED__ || startupState.__ESPDESKTOP_UI_STARTING__) return;
  AppInstance.initializeAppState();

  let liveGeneratedActions: readonly CompanionAction[] = [];
  const context = composeApplicationContext(() => liveGeneratedActions);

  const lightCards = registerCards(context, actions => {
    const changed = actions.length !== liveGeneratedActions.length ||
      actions.some((action, index) => action.id !== liveGeneratedActions[index]?.id ||
        action.label !== liveGeneratedActions[index]?.label ||
        action.shortcutColor !== liveGeneratedActions[index]?.shortcutColor);
    if (changed) liveGeneratedActions = actions;
    return changed;
  });
  if (__ESPDESKTOP_TEST_HOOKS_ENABLED__) {
    installTestHooks(context, lightCards);
  }
  startApp(context.controllers.app);

  // Native configuration is initialized after the display on P4 devices, so
  // the first capabilities request can legitimately receive a temporary 503.
  // Retry after the UI has started and redraw an open card picker once support
  // is confirmed after the API becomes available.
  const discoverNativeCards = () => {
    void context.configuration.native.waitForDiscovery().then((result) => {
      if (result === true) {
        void context.configuration.codec.refreshNativePages();
        context.controllers.buttonSettings.render();
        const openLayoutDraft = () => {
          const id = /^#layout-draft=([a-f0-9]{32})$/.exec(context.dom.window.location.hash)?.[1];
          if (id) void reviewEspDesktopDraft(context, id);
        };
        context.dom.window.addEventListener("hashchange", openLayoutDraft);
        openLayoutDraft();
      }
    });
  };
  if (context.dom.document.readyState === "loading") {
    context.dom.document.addEventListener("DOMContentLoaded", discoverNativeCards, { once: true });
  } else {
    discoverNativeCards();
  }
}

function startEmbeddedFallback(error: unknown): void {
  console.error("Unable to start EspDesktop", error);
  startupState.__ESPDESKTOP_UI_STARTED__ = false;
  startupState.__ESPDESKTOP_UI_STARTING__ = false;
  const reload = startupState.__ESPDESKTOP_RELOAD_EMBEDDED__;
  if (typeof reload === "function") {
    reload();
    return;
  }
  const start = startupState.__ESPDESKTOP_START_EMBEDDED__;
  if (typeof start === "function") start();
}

const deviceConfigReady = DeviceConfig.initializeDeviceConfig();
if (deviceConfigReady) {
  void deviceConfigReady.then(startEspDesktop).catch(startEmbeddedFallback);
} else {
  try {
    startEspDesktop();
  } catch (error) {
    startEmbeddedFallback(error);
  }
}
