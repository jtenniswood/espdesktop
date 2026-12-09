"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const domino = require("@mixmark-io/domino");
const { loadTypescriptTest } = require("./helpers/load_typescript_test");
const { renderArtworkIconSettings } = loadTypescriptTest("src/webserver/cards/artwork_app.ts");
const { companionShortcutCatalogSelection, normalizeCompanionCard, registerCompanionCardTypes } = loadTypescriptTest("src/webserver/cards/companion.ts");
const { companionShortcutPresetCards } = loadTypescriptTest("src/webserver/application/companion_shortcut_folder.ts");
const { registerSubpageCardTypes } = loadTypescriptTest("src/webserver/cards/subpage.ts");
const { normalizeSubpageOptions } = loadTypescriptTest("src/webserver/application/config_subpage_options.ts");
const { artworkApplication, setConfigOptionValue } = loadTypescriptTest("src/webserver/model/config_primitives.ts");

const art = "com.example.Editor";
const option = "artwork_app=" + art;
const base = {
  type: "companion", label: "Control", entity: "", sensor: "", icon: "Auto",
  icon_on: "Auto", unit: "", precision: "", options: "",
};
const shortcut = { ...base, entity: "shortcut.option+space", options: "app_shortcut_preset=custom" };
const website = {
  ...base, entity: "system.default_browser", sensor: "url.https%3A%2F%2Fexample.com%2F",
  options: "url_open_behavior=new_window",
};
const folder = { ...base, type: "subpage" };

test("custom shortcut artwork is kept and legacy website artwork uses the browser", () => {
  const card = { ...shortcut, options: shortcut.options + "," + option };
  normalizeCompanionCard(card);
  normalizeCompanionCard(card);
  assert.equal(card.entity, shortcut.entity);
  assert.equal(card.sensor, shortcut.sensor);
  assert.equal(card.options, shortcut.options + "," + option);
  const oldWebsite = { ...website, options: website.options + "," + option };
  normalizeCompanionCard(oldWebsite);
  assert.equal(oldWebsite.entity, website.entity);
  assert.equal(oldWebsite.sensor, website.sensor);
  assert.equal(oldWebsite.options, website.options + ",artwork_app=system.default_browser");
  assert.ok(normalizeSubpageOptions("card_off_color=ABCDEF," + option).includes(option));
  assert.equal(artworkApplication(normalizeSubpageOptions("artwork_app=not%2Fa%2Fbundle")), "");
});

test("reopening a shortcut with legacy artwork restores its genuine catalogue preset", () => {
  const appId = "com.apple.Safari";
  const [preset] = companionShortcutPresetCards(appId);
  assert.ok(preset);
  const card = { ...base, ...preset, options: preset.options + "," + option, label: "My label" };
  normalizeCompanionCard(card);
  assert.deepEqual(companionShortcutCatalogSelection(card), { ...preset, appId });
  assert.equal(artworkApplication(card.options), "");
});

test("the artwork picker retains offline selections and respects Default while loading the catalogue", async () => {
  const document = domino.createDocument();
  const panel = document.createElement("section");
  const card = { ...base, options: option };
  let resolve, saved;
  const ready = new Promise(done => { resolve = done; });
  renderArtworkIconSettings(panel, card, {
    idPrefix: "test-",
    fieldWithControl(_label, _id, control) {
      const field = document.createElement("div");
      field.appendChild(control);
      return field;
    },
    iconPickerField() { return document.createElement("div"); },
    segmentControl() {
      return {
        segment: document.createElement("div"),
        buttons: { app: document.createElement("button"), custom: document.createElement("button") },
      };
    },
    saveField(key, value) { saved = [key, value]; },
  }, () => ready, () => {});
  const select = panel.querySelector("select");
  assert.equal(select.value, art);
  select.value = "";
  const event = document.createEvent("HTMLEvents");
  event.initEvent("change", true, false);
  select.dispatchEvent(event);
  assert.deepEqual(saved, ["options", ""]);
  resolve([{ id: art, label: "Approved Editor" }, { id: "folder.example", label: "Folder" }]);
  await ready;
  await Promise.resolve();
  assert.equal(select.value, "");
  assert.equal(select.options.length, 2);
  assert.equal(select.options[1].textContent, "Approved Editor");
});

test("previews use custom artwork, the preset target, or the default browser as appropriate", () => {
  const definitions = {};
  const registry = { definitions, register(key, value) { return definitions[key] = value; } };
  const document = domino.createDocument();
  const fields = {
    cardBadgePreview(_card, _helpers, options) {
      return { iconHtml: '<span class="sp-btn-icon mdi"></span>', labelHtml: options.label };
    },
  };
  registerCompanionCardTypes(registry, false, document, fetch, fields, {}, {}, {}, {}, 9,
    { companionPlatform() { return "macos"; } }, () => false, {});
  registerSubpageCardTypes(registry, {}, {}, {}, {}, {}, () => false, async () => []);
  const helpers = { escHtml: String, subpageBadgeLabelHtml: (_helpers, value) => value };
  for (const original of [website, folder]) {
    const card = { ...original, options: setConfigOptionValue(original.options, "artwork_app", art) };
    const preview = definitions[card.type].renderPreview(card, helpers);
    const expectedIcon = original === website ? "system.default_browser" : art;
    assert.equal(preview.appIconId, expectedIcon);
    assert.equal(preview.appIconSize, "small");
    assert.match(preview.iconHtml, /sp-companion-app-icon-fallback/);
    assert.equal(card.entity, original.entity);
    assert.equal(card.sensor, original.sensor);
    card.options = original.options;
    assert.equal(definitions[card.type].renderPreview(card, helpers).appIconId, undefined);
  }
  const customWithArtwork = { ...shortcut, options: shortcut.options + "," + option };
  assert.equal(definitions.companion.renderPreview(customWithArtwork, helpers).appIconId, art);
  const scoped = { ...shortcut, options: shortcut.options + ",shortcut_app_icon" };
  assert.equal(definitions.companion.renderPreview(scoped, helpers).appIconId, undefined);
  const subpage = { ...helpers, shortcutOwner: "com.apple.Notes" };
  assert.equal(definitions.companion.renderPreview(scoped, subpage).appIconId, "com.apple.Notes");
  assert.equal(definitions.companion.renderPreview(customWithArtwork, subpage).appIconId, art);
  const [preset] = companionShortcutPresetCards("com.apple.Safari");
  const appShortcut = { ...base, ...preset, options: preset.options + ",shortcut_app_icon," + option };
  assert.equal(definitions.companion.renderPreview(appShortcut, subpage).appIconId, "com.apple.Safari");
  const explicitBrowser = { ...website, options: website.options + ",url_browser=com.google.Chrome," + option };
  normalizeCompanionCard(explicitBrowser);
  assert.equal(explicitBrowser.entity, website.entity);
  assert.equal(explicitBrowser.sensor, website.sensor);
  assert.equal(explicitBrowser.options, website.options + ",url_browser=com.google.Chrome,artwork_app=com.google.Chrome");
  assert.equal(definitions.companion.renderPreview(explicitBrowser, helpers).appIconId, "com.google.Chrome");
  const unencryptedWebsite = { ...website, sensor: "url.http%3A%2F%2Fexample.com%2F", options: option };
  assert.equal(definitions.companion.renderPreview(unencryptedWebsite, helpers).appIconId, "system.default_browser.http");
});
