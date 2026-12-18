const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { loadTypescriptTest: load } = require("./helpers/load_typescript_test");
const model = load("src/webserver/model/index.ts");
const native = load("src/webserver/model/native_config_backup.ts");
const graph = load("src/webserver/model/panel_config_conversion.ts");
const { createBackupFeature } = load("src/webserver/features/backup.ts");
const { createBackupExportController } = load("src/webserver/features/backup_export_controller.ts");
const { createBackupContractFeature } = load("src/webserver/application/backup_contract.ts");
const contract = load("src/webserver/generated/card_contract.ts");
const parse = raw => model.parseRawSubpageConfig(raw, contract.cardContractSubpageTypeFromCode);
const fixture = JSON.parse(fs.readFileSync("compatibility/fixtures/companion_nested_pages.json", "utf8")).document;
for (const version of [1, 2]) for (const outerSpecial of [false, true]) {
  test(`application export/import round trip accepts native v${version}, outer Special Page ${outerSpecial}`, () => {
    const document = structuredClone(fixture);
    if (version === 1) document.subpages = { 1: "~B,1|companion,shortcut.command%2Bl,Address" };
    document.buttons[2] = "media.output_volume;Saved volume;Auto;Auto;;;slider;;";
    document.settings.button_order = "1,2";
    document.subpages[1] = document.subpages[1].replace("~B,1|", "~B,1,2|") + "|slider,media.input_volume,Saved mic";
    const bytes = version === 1 ? model.encodePanelConfig(document) : graph.encodePanelPageDocument(document);
    const feature = createBackupFeature({ deviceId: document.deviceProfile, gridCols: 3, numSlots: 9,
      normalizeButtonConfig: model.cloneCardConfig, parseSubpageConfig: parse,
      serializeSubpageConfig: () => "", buildSubpageGrid: sp => model.buildSubpageGrid(sp, 9, 3).grid });
    const buttons = Array.from({ length: 9 }, (_, index) => model.parseRawButtonConfig(document.buttons[index + 1]));
    const outer = feature.createBackupConfig({ buttons, subpages: { 1: parse(document.subpages[1]) }, button_order: "1,2" });
    const exporter = createBackupExportController({ serializeButtonConfig: () => "", serializeSubpageConfig: () => "" });
    const exported = exporter.addNativeConfig(outer, { deviceProfile: document.deviceProfile, buttons,
      subpages: {}, nativeDocumentBytes: bytes });
    const wrapper = createBackupContractFeature(feature, { parseSubpageConfig: parse },
      { definitions: {} }, { config: { disabledCardTypes: [] } });
    const planned = wrapper.planBackupImport(exported, { device: document.deviceProfile, slots: 9 });
    assert.equal(planned.config.native_config.document_version, version);
    assert.deepEqual(native.decodeNativeConfigBackupPayload(planned.config.native_config), bytes);
    const restored = native.decodeNativeConfigDocument(native.decodeNativeConfigBackupPayload(planned.config.native_config));
    assert.deepEqual(JSON.parse(JSON.stringify(restored)), document);
    const { createAppBackupFeature } = load("src/webserver/application/app_backup.ts");
    const controllers = Object.fromEntries([
      "settingsHelpers", "preview", "buttonSettings", "configPersistence", "entityState",
      "shell", "requestApi", "statusPreview", "grid", "schedulePostApi", "clockBarPostApi",
      "core", "screenScheduleState", "screensaverTimeout", "firmwareUpdate", "clockBar",
    ].map(name => [name, {}]));
    const application = createAppBackupFeature({
      ...controllers,
      runtime: { els: {} },
      layout: { deviceId: document.deviceProfile, numSlots: 9, gridCols: 3 },
      codec: { parseButtonConfig: model.parseRawButtonConfig, parseSubpageConfig: parse },
      backupContract: wrapper,
      backupExport: exporter,
    });
    const draftBackup = JSON.parse(application.serializeUnsavedLayout(Buffer.from(bytes).toString("base64")));
    const draft = wrapper.planBackupImport(draftBackup, { device: document.deviceProfile, slots: 9 });
    assert.equal(draft.settings, null, "leave display settings out of a draft restore");
    assert.equal(draft.screen, null, "leave screen preferences out of a draft restore");
    assert.equal(draft.config.native_config.document_version, version);
    assert.deepEqual(native.decodeNativeConfigBackupPayload(draft.config.native_config), bytes);
    assert(draft.config.buttons.some(card => card.label === "Saved volume"), "retain readable layout in the backup");
    const restricted = createBackupContractFeature(feature, { parseSubpageConfig: parse },
      { definitions: {} }, { config: { disabledCardTypes: ["companion"] } });
    assert.throws(() => restricted.planBackupImport(exported, { device: document.deviceProfile, slots: 9 }), /does not support the companion/);
  });
}
