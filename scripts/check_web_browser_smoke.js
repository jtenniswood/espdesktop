#!/usr/bin/env node
"use strict";

const assert = require("assert");
const fs = require("fs");
const { createHash } = require("node:crypto");
const os = require("os");
const path = require("path");
const { chromium, webkit } = require("playwright");
const { loadTypeScriptModule } = require("./load_typescript_module");
const { freshWebOutputDir } = require("./web_source");

const ROOT = path.resolve(__dirname, "..");
const {
  createPanelConfigBackupPayload,
  decodePanelConfig,
  encodePanelConfig,
  activeCardColor,
  decodeConfigField,
  parseRawButtonConfig,
  setConfigOptionValue,
} = loadTypeScriptModule(path.join(ROOT, "src", "webserver", "model", "index.ts"));
const { encodePanelPageDocument, decodePanelPageSnapshot } = loadTypeScriptModule("src/webserver/model/panel_config_conversion.ts");
const { readStoredZip } = loadTypeScriptModule("src/webserver/features/backup_file_controller.ts");
const MANIFEST_PATH = path.join(ROOT, "devices", "manifest.json");
const WEB_OUTPUT_DIR = freshWebOutputDir();
const FAILURE_DIR = path.join(ROOT, ".cache", "web-browser-smoke");

function readManifest() {
  return JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
}

function parseAspect(aspect) {
  const parts = String(aspect || "").split("/");
  assert.strictEqual(parts.length, 2, `invalid web screen aspect: ${aspect}`);
  const width = Number(parts[0]);
  const height = Number(parts[1]);
  assert(width > 0 && height > 0, `invalid web screen aspect: ${aspect}`);
  return { width, height, ratio: width / height };
}

function orientationFor(ratio) {
  if (Math.abs(ratio - 1) < 0.05) return "square";
  return ratio > 1 ? "landscape" : "portrait";
}

function viewportFor(ratio) {
  const orientation = orientationFor(ratio);
  if (orientation === "square") return { width: 1000, height: 900 };
  if (orientation === "portrait") return { width: 1100, height: 1000 };
  return { width: 1280, height: 900 };
}

function casesFromManifest() {
  const manifest = readManifest();
  const sharedFourInchSquareSlugs = new Set([
    "esp32-p4-86",
    "guition-esp32-s3-4848s040",
  ]);
  const releaseDevices = new Set(require("../product/release_devices.json").devices);
  const profiles = Object.entries(manifest.devices || {});
  profiles.sort(([left], [right]) => Number(releaseDevices.has(right)) - Number(releaseDevices.has(left)));
  return profiles.map(([slug, device]) => {
    const aspect = parseAspect(
      device.web && device.web.screen && device.web.screen.aspect,
    );
    const orientation = orientationFor(aspect.ratio);
    return {
      name: `${orientation}-${slug}`,
      slug,
      slots: device.slots,
      viewport: viewportFor(aspect.ratio),
      companionSupported: !!(device.capabilities && device.capabilities.companion),
      mediaCoverArtSupported: !(
        device.web &&
        Array.isArray(device.web.disabledCardTypes) &&
        device.web.disabledCardTypes.includes("media_cover_art")
      ),
      minVisibleCards: device.web && device.web.infoOnly ? 1 : 4,
      exerciseInteractions: slug === "guition-esp32-p4-jc8012p4a1",
      exerciseDeviceMocks: sharedFourInchSquareSlugs.has(slug),
    };
  });
}

const CASES = casesFromManifest();
const ACTIVE_CASES = process.env.ESPDESKTOP_BROWSER_PROFILE
  ? CASES.filter((testCase) => testCase.slug === process.env.ESPDESKTOP_BROWSER_PROFILE)
  : CASES;
assert(
  ACTIVE_CASES.length > 0,
  `Unknown browser profile: ${process.env.ESPDESKTOP_BROWSER_PROFILE || "(none)"}`,
);

const BUTTON_FIXTURES = [
  "light.kitchen;Kitchen;Lightbulb;Lightbulb",
  "sensor.energy;Energy;Gauge;Auto;sensor.energy;W;sensor;0",
  "climate.hall;Hall;Thermostat;Auto;;;climate;;",
  "media_player.living;Living Artwork;Auto;Auto;cover_art;;media;;cover_art_details",
  "cover.office_blind;Blind;Blinds Open;Blinds;modal;;cover;;cover_tabs=controls%7Cposition%7Ctilt",
  "alarm_control_panel.house;Alarm;Security;Auto;;;alarm;;",
];

const COPY_SHORTCUT = "shortcut.command+c;Copy;Shortcut Command;Auto;;;companion";

function nativeConfigState(slug) {
  const buttons = {};
  BUTTON_FIXTURES.forEach((value, index) => { buttons[index + 1] = value; });
  buttons[2] = COPY_SHORTCUT;
  buttons[3] = ";Rooms;Home;Auto;;;subpage";
  return {
    document: {
      deviceProfile: slug,
      buttons,
      subpages: {
        3: "~B,1|,light.kitchen,Kitchen,Lightbulb,Lightbulb",
      },
      settings: { button_order: "1,2,3w,4,5,6" },
    },
    generation: 1,
    puts: [],
    requests: [],
  };
}

async function assertSubpageBackCard(page, label, nativeState) {
  await page.locator('.sp-main [data-slot="3"] .sp-subpage-badge').click();
  await page.waitForSelector(".sp-back-btn");
  assert(await page.locator(".sp-topbar").evaluate(el => el.classList.contains("sp-hidden")),
    `${label}: subpages have no clock bar`);
  assert.strictEqual(await page.locator(".sp-clockbar-subpage-title").count(), 0,
    `${label}: subpages have no top label`);
  assert.strictEqual(await page.locator(".sp-back-btn .mdi-chevron-left").count(), 1,
    `${label}: regular subpages retain their Back arrow`);
  const initialColor = await page.locator(".sp-back-btn").evaluate(el => getComputedStyle(el).backgroundColor);
  await page.locator(".sp-back-btn").click({ position: { x: (await page.locator(".sp-back-btn").boundingBox()).width - 2, y: (await page.locator(".sp-back-btn").boundingBox()).height / 2 } });
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("button", { name: /^(Custom Colours|Background)$/ }).click();
  await page.getByRole("button", { name: "Set colour to yellow", exact: true }).click();
  await page.waitForFunction(() => {
    const back = document.querySelector(".sp-back-btn");
    return getComputedStyle(back).backgroundColor === "rgb(238, 209, 70)" &&
      getComputedStyle(back.querySelector(".sp-btn-label")).color === "rgb(33, 33, 33)" &&
      getComputedStyle(back.querySelector(".sp-btn-icon")).color === "rgb(33, 33, 33)";
  });
  await waitForNativeState(nativeState,
    () => nativeState.document.subpages[3].includes("B=:EED146"), `${label}: save back colour`);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.locator(".sp-back-btn .sp-back-hit").click();
  await page.locator('.sp-main [data-slot="3"] .sp-subpage-badge').click();
  assert.strictEqual(await page.locator(".sp-back-btn").evaluate(el => getComputedStyle(el).backgroundColor),
    "rgb(238, 209, 70)", `${label}: reopening subpage preserves its back colour`);
  await page.locator(".sp-back-btn").click({ position: { x: (await page.locator(".sp-back-btn").boundingBox()).width - 2, y: (await page.locator(".sp-back-btn").boundingBox()).height / 2 } });
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("button", { name: /^(Custom Colours|Background)$/ }).click();
  const custom = page.locator(".sp-settings-modal").getByLabel("Choose custom colour", { exact: true });
  await custom.evaluate(input => {
    input.value = "#123abc";
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await waitForNativeState(nativeState,
    () => nativeState.document.subpages[3].includes("B=:123ABC"), `${label}: save custom back colour`);
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".sp-back-btn")).backgroundColor === "rgb(18, 58, 188)");
  await page.getByRole("button", { name: "Reset colours to defaults", exact: true }).click();
  await waitForNativeState(nativeState,
    () => !nativeState.document.subpages[3].includes("B=:"), `${label}: reset back colour`);
  assert.strictEqual(await page.locator(".sp-back-btn").evaluate(el => getComputedStyle(el).backgroundColor),
    initialColor, `${label}: reset restores the theme colour`);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.locator(".sp-back-btn .sp-back-hit").click();
  await page.waitForSelector(".sp-clockbar-subpage-title", { state: "detached" });
}

function htmlFor(slug, embeddedFallback = false) {
  const scripts = embeddedFallback
    ? [
        `<script src="/webserver/embedded/www.js?device=${slug}"></script>`,
        `<script src="/webserver/www.js?device=${slug}&v=v2.8.0"></script>`,
      ]
    : [`<script src="/webserver/www.js?device=${slug}"></script>`];
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    `<title>${slug}</title>`,
    "</head>",
    "<body>",
    "<esp-app></esp-app>",
    ...scripts,
    "</body>",
    "</html>",
  ].join("");
}

function routeContentType(url) {
  const pathname = typeof url === "string" ? url : url.pathname;
  if (
    typeof url !== "string" &&
    url.hostname === "fonts.googleapis.com" &&
    pathname === "/css2"
  )
    return "text/css";
  if (/\.css(?:$|\?)/.test(pathname)) return "text/css";
  if (/\.(?:png|jpg|jpeg|gif|webp|svg)(?:$|\?)/.test(pathname))
    return "image/svg+xml";
  return "text/plain";
}

function publicFirmwareManifest(slug) {
  return {
    version: "v1.13.0",
    builds: [{
      ota: {
        path: `${slug}.ota.bin`,
        md5: "0123456789abcdef0123456789abcdef",
      },
    }],
  };
}

function publicFirmwareVersions(slug) {
  return {
    device: slug,
    versions: ["v1.13.0", "v1.12.0", "v1.11.0"].map((version, index) => ({
      version,
      ota: {
        path: index === 0 ? `${slug}.ota.bin` : `versions/${version}/${slug}.ota.bin`,
        md5: "0123456789abcdef0123456789abcdef",
      },
    })),
  };
}

async function installRoutes(context, slug, options = {}) {
  const nativeState = options.nativeState || null;
  const connectorsStatus = options.connectorsStatus || null;
  const offlineFallback = options.offlineFallback === true;
  const legacyTextState = options.legacyTextState || {};
  const truncateLegacyText = options.truncateLegacyText || "";
  const scriptPath = path.join(WEB_OUTPUT_DIR, "www.js");
  const webAssetManifestPath = path.join(WEB_OUTPUT_DIR, "web-assets.json");
  assert(
    fs.existsSync(scriptPath),
    `${slug}: generated web UI does not exist at ${scriptPath}`,
  );
  const webAssetManifest = JSON.parse(fs.readFileSync(webAssetManifestPath, "utf8"));
  const immutableBundlePath = path.join(
    WEB_OUTPUT_DIR,
    webAssetManifest.bundles[0].path,
  );

  await context.route("**/*", async (route) => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.hostname === "espdesktop.test" && requestUrl.pathname === "/api/v1/reset") {
      const reset = options.resetState;
      if (!reset) { await route.abort("connectionclosed"); throw new Error("Legacy firmware must never receive a reset status request"); }
      if (route.request().method() === "POST") {
        assert.strictEqual(route.request().headers()["x-espdesktop-request"], "reset");
        assert.strictEqual(route.request().headers()["x-espdesktop-epoch"], String(reset.epoch));
        reset.requests.push(JSON.parse(route.request().postData()));
        reset.pending = true;
        reset.epoch++;
        await route.fulfill({ status: 202, contentType: "application/json", body: '{"status":"restarting"}' });
      } else {
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ modes: ["customization", "factory"], epoch: reset.epoch, pending: reset.pending }) });
      }
      return;
    }
    if (
      connectorsStatus &&
      requestUrl.hostname === "espdesktop.test" &&
      requestUrl.pathname === "/connectors/status"
    ) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(connectorsStatus),
      });
      return;
    }
    const legacyTextMatch = requestUrl.hostname === "espdesktop.test" &&
      requestUrl.pathname.match(/^\/text\/([^/]+)(?:\/set)?$/);
    if (legacyTextMatch) {
      const name = decodeURIComponent(legacyTextMatch[1]);
      const objectId = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
      if (route.request().method() === "POST") {
        const value = requestUrl.searchParams.get("value") || "";
        const storedValue = objectId === truncateLegacyText ? "" : value;
        legacyTextState[name] = storedValue;
        legacyTextState[objectId] = storedValue;
        await route.fulfill({ status: 200, contentType: "text/plain", body: "" });
        return;
      }
      if (route.request().method() === "GET") {
        const value = Object.prototype.hasOwnProperty.call(legacyTextState, name)
          ? legacyTextState[name]
          : legacyTextState[objectId];
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ value: value || "" }),
        });
        return;
      }
    }
    if (requestUrl.hostname === "espdesktop.test" && requestUrl.pathname === "/api/card-images") {
      await route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({ available: true, images: [] }) });
      return;
    }
    if (requestUrl.hostname === "espdesktop.test" && requestUrl.pathname === "/api/v1/identity") {
      const identity = options.identityState;
      if (!identity) {
        // Old firmware does not implement this endpoint. A plain 204 is not a
        // valid discovery response for a JSON endpoint.
        await route.fulfill({ status: 404, body: "Not found" });
        return;
      }
      if (route.request().method() === "GET" && identity.failLoad) {
        await route.fulfill({ status: 503, body: "Starting up" });
        return;
      }
      if (route.request().method() === "POST") {
        identity.posts.push(route.request().postDataJSON());
        if (identity.failSave) {
          await route.fulfill({ status: 500, body: "Save failed" });
          return;
        }
        identity.info.name = route.request().postDataJSON().name;
        identity.info.friendly_name = identity.info.name || "Original panel";
        identity.info.hostname = require("./load_typescript_module").loadTypeScriptModule(
          path.join(ROOT, "src/webserver/model/panel_identity.ts")
        ).panelHostname(identity.info.name, identity.info.mac_suffix);
        identity.info.restart_required = true;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(identity.info) });
      return;
    }
    if (requestUrl.hostname === "espdesktop.test" && requestUrl.pathname === "/api/v1/screensaver-pin") {
      const pin = options.screensaverPinState;
      if (!pin) { await route.fulfill({ status: 404, body: "Not found" }); return; }
      if (route.request().method() === "POST") {
        if (options.resetState && route.request().headers()["x-espdesktop-epoch"] !== String(options.resetState.epoch)) {
          await route.fulfill({ status: 428, contentType: "application/json", body: '{"error":"Reload the page before changing settings"}' });
          return;
        }
        const settings = route.request().postDataJSON();
        pin.posts.push(settings);
        pin.enabled = settings.enabled;
        if (typeof settings.pin === "string") pin.pin = settings.pin;
      }
      await route.fulfill({ status: 200, contentType: "application/json",
        body: JSON.stringify({ enabled: pin.enabled, has_pin: !!pin.pin }) });
      return;
    }
    if (nativeState && requestUrl.pathname.startsWith("/api/v1/")) {
      const suppliedGeneration = route.request().headers()["if-match"];
      nativeState.requests.push(
        `${route.request().method()} ${requestUrl.pathname}` +
        (suppliedGeneration ? ` if-match=${suppliedGeneration}` : ""),
      );
    }
    if (
      nativeState &&
      requestUrl.hostname === "espdesktop.test" &&
      requestUrl.pathname === "/api/v1/capabilities"
    ) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          api: { version: 1 },
          home_assistant_support: options.homeAssistantSupport === true,
          reset: options.resetState ? { modes: ["customization", "factory"], status: "/api/v1/reset" } : undefined,
          identity: options.identityState ? { version: 1 } : undefined,
          screensaver_pin: options.screensaverPinState ? { version: 1 } : undefined,
          configuration: { read: true, write: true, document_versions: options.nativeV2 ? [1, 2] : [1],
            durable_document_version: options.nativeV2 ? 2 : 1,
            max_navigation_depth: options.nativeV2 ? 2 : 1, writable_navigation_depth: options.nativeV2 ? 2 : 1,
            max_v2_document_bytes: 524288, preserves_inactive_records: true,
            companion_auto_open_app_subpages: options.nativeAppSubpagePreference === true,
            companion_app_subpage_mode: options.nativeAppSubpageMode === true,
            max_record_body_bytes: nativeState.maxRecordBodyBytes },
          web_assets: { versions: [1] },
        }),
      });
      return;
    }
    if (
      !nativeState &&
      requestUrl.hostname === "espdesktop.test" &&
      requestUrl.pathname === "/api/v1/capabilities"
    ) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          api: { version: 1 },
          home_assistant_support: options.homeAssistantSupport === true,
          reset: options.resetState ? { modes: ["customization", "factory"], status: "/api/v1/reset" } : undefined,
          identity: options.identityState ? { version: 1 } : undefined,
          screensaver_pin: options.screensaverPinState ? { version: 1 } : undefined,
          configuration: { read: false, write: false, document_versions: [] },
        }),
      });
      return;
    }
    if (
      nativeState &&
      requestUrl.hostname === "espdesktop.test" &&
      (requestUrl.pathname === "/api/v1/config" || /^\/api\/v1\/config\/generation\/\d+$/.test(requestUrl.pathname))
    ) {
      if (route.request().method() === "PUT") {
        const expected = `"${nativeState.generation}"`;
        const generationMatch = requestUrl.pathname.match(/\/generation\/(\d+)$/);
        const supplied = generationMatch ? `"${generationMatch[1]}"` : route.request().headers()["if-match"];
        if (generationMatch) assert.strictEqual(route.request().headers()["x-panel-config-generation"], generationMatch[1]);
        if (supplied !== expected) {
          await route.fulfill({ status: 409, body: "generation conflict" });
          return;
        }
        const body = route.request().postDataBuffer();
        assert(body, `${slug}: native configuration PUT has a binary body`);
        const input = new Uint8Array(body);
        const graph = options.nativeV2 ? decodePanelPageSnapshot(input) : undefined;
        nativeState.document = graph?.document ?? decodePanelConfig(input);
        nativeState.generation += 1;
        nativeState.puts.push({
          generation: nativeState.generation,
          document: JSON.parse(JSON.stringify(nativeState.document)),
          layout: graph?.layout,
        });
        if (nativeState.loseWriteResponse) {
          await route.abort("connectionreset");
          return;
        }
        await route.fulfill({
          status: nativeState.writeStatus ?? 204,
          headers: { ETag: `"${nativeState.generation}"`, "X-Panel-Config-Version": options.nativeV2 ? "2" : "1" },
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/vnd.espdesktop.panel-config",
        headers: { ETag: `"${nativeState.generation}"`, "X-Panel-Config-Version": options.nativeV2 ? "2" : "1" },
        body: Buffer.from((options.nativeV2 ? encodePanelPageDocument : encodePanelConfig)(nativeState.document)),
      });
      return;
    }
    if (
      requestUrl.hostname === "espdesktop.test" &&
      requestUrl.pathname === `/${slug}`
    ) {
      await route.fulfill({
        status: 200,
        contentType: "text/html",
        body: htmlFor(slug, offlineFallback),
      });
      return;
    }
    if (
      requestUrl.hostname === "espdesktop.test" &&
      requestUrl.pathname === "/webserver/www.js"
    ) {
      await route.fulfill({
        status: 200,
        contentType: "application/javascript",
        body: fs.readFileSync(scriptPath, "utf8"),
      });
      return;
    }
    if (
      requestUrl.hostname === "espdesktop.test" &&
      requestUrl.pathname === "/webserver/embedded/www.js"
    ) {
      await route.fulfill({
        status: 200,
        contentType: "application/javascript",
        body: fs.readFileSync(path.join(WEB_OUTPUT_DIR, "embedded", "www.js"), "utf8"),
      });
      return;
    }
    if (
      requestUrl.hostname === "espdesktop.test" &&
      requestUrl.pathname === "/webserver/web-assets.json"
    ) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(webAssetManifest),
      });
      return;
    }
    if (
      requestUrl.hostname === "espdesktop.test" &&
      requestUrl.pathname === `/webserver/${webAssetManifest.bundles[0].path}`
    ) {
      if (offlineFallback) {
        await route.abort("failed");
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/javascript",
        body: fs.readFileSync(immutableBundlePath, "utf8"),
      });
      return;
    }
    if (requestUrl.hostname === "espdesktop.test" && route.request().method() === "GET" && /^\/(text|text_sensor|select|number|switch|sensor|binary_sensor|button|update|light)\//.test(requestUrl.pathname)) {
      const parts = requestUrl.pathname.split("/").filter(Boolean);
      const domain = parts[0], name = decodeURIComponent(parts[1] || "");
      const normalized = value => String(value).toLowerCase().replace(/[^a-z0-9]/g, "");
      const events = nativeState ? nativeDocumentEvents(nativeState.document) : seededEvents();
      const event = events.find(event => normalized(event.id) === normalized(domain + "-" + name));
      await route.fulfill(event ? { status: 200, contentType: "application/json", body: JSON.stringify(event) } : { status: 404, body: "Entity absent from this fixture" });
      return;
    }
    if (requestUrl.hostname === "espdesktop.test") {
      await route.fulfill({ status: 204, contentType: "text/plain", body: "" });
      return;
    }
    if (requestUrl.origin === "https://espdesktop.com" && requestUrl.pathname.startsWith("/firmware/")) {
      if (requestUrl.pathname.endsWith("/manifest.json")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: { "Access-Control-Allow-Origin": "*" },
          body: JSON.stringify(publicFirmwareManifest(slug)),
        });
        return;
      }
      if (requestUrl.pathname.endsWith("/versions.json")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: { "Access-Control-Allow-Origin": "*" },
          body: JSON.stringify(publicFirmwareVersions(slug)),
        });
        return;
      }
    }
    await route.fulfill({
      status: 200,
      contentType: routeContentType(requestUrl),
      body: "",
    });
  });
}

async function installFakeEventSource(page) {
  await page.addInitScript(() => {
    window.__eventSources = [];
    window.__seedEspState = function (events) {
      if (!window.__eventSources.length)
        throw new Error("No EventSource instance was created");
      var source = window.__eventSources[window.__eventSources.length - 1];
      events.forEach(function (event) {
        source.dispatch("state", { data: JSON.stringify(event) });
      });
    };
    window.__disconnectEsp = function () {
      if (!window.__eventSources.length)
        throw new Error("No EventSource instance was created");
      var source = window.__eventSources[window.__eventSources.length - 1];
      source.readyState = 2;
      source.dispatch("error", {});
    };
    window.__seedEspPing = function (payload) {
      if (!window.__eventSources.length)
        throw new Error("No EventSource instance was created");
      window.__eventSources[0].dispatch("ping", {
        data: typeof payload === "string" ? payload : JSON.stringify(payload),
      });
    };

    window.EventSource = class FakeEventSource {
      constructor(url) {
        this.url = url;
        this.readyState = 0;
        this.listeners = {};
        window.__eventSources.push(this);
        setTimeout(() => {
          this.readyState = 1;
          this.dispatch("open", {});
        }, 0);
      }

      addEventListener(type, listener) {
        if (!this.listeners[type]) this.listeners[type] = [];
        this.listeners[type].push(listener);
      }

      close() {
        this.readyState = 2;
      }

      dispatch(type, event) {
        (this.listeners[type] || []).forEach((listener) => listener(event));
      }
    };
  });
}

function seededEvents() {
  const events = [
    { id: "text-button_order", state: "1,2,3w,4,5,6" },
    { id: "text-button_on_color", state: "0073FF" },
    { id: "text-button_off_color", state: "CECECE" },
    { id: "text-sensor_card_color", state: "DEDEDE" },
    { id: "switch-screen__clock_bar", state: "ON", value: true },
    { id: "switch-screen__clock_bar_time", state: "ON", value: true },
    { id: "switch-screen__network_status_icon", state: "ON", value: true },
    { id: "switch-indoor_temp_enable", state: "ON", value: true },
    { id: "switch-outdoor_temp_enable", state: "ON", value: true },
    { id: "text-indoor_temp_entity", state: "sensor.indoor_temperature" },
    { id: "text-outdoor_temp_entity", state: "sensor.outdoor_temperature" },
    {
      id: "select-screen__temperature_unit",
      state: "Auto",
      value: "Auto",
      option: ["Auto", "°C", "°F"],
    },
    {
      id: "switch-screen__temperature_degree_symbol",
      state: "ON",
      value: true,
    },
    {
      id: "select-screen__timezone",
      state: "Europe/London (GMT+0)",
      value: "Europe/London (GMT+0)",
      option: ["Europe/London (GMT+0)", "America/New_York (GMT-5)"],
    },
    { id: "select-screen__language", state: "en", value: "en", option: ["en"] },
    {
      id: "select-home_assistant_artwork_endpoint_mode",
      state: "Automatic",
      value: "Automatic",
      option: ["Automatic", "Manual"],
    },
    {
      id: "text_sensor-home_assistant_artwork_endpoint_status",
      state: "Automatic — http://192.0.2.10",
    },
    {
      id: "select-home_assistant_artwork_protocol",
      state: "http",
      value: "http",
      option: ["http", "https"],
    },
    {
      id: "number-home_assistant_artwork_port",
      state: "8123",
      value: 8123,
      min: 1,
      max: 65535,
    },
    { id: "text-home_assistant_artwork_host", state: "" },
    { id: "switch-firmware__auto_update", state: "ON", value: true },
    { id: "text_sensor-firmware__version", state: "v1.12.0" },
    {
      id: "update-firmware__update",
      state: "UPDATE AVAILABLE",
      current_version: "v1.12.0",
      latest_version: "v1.13.0",
    },
    {
      id: "select-firmware__update_frequency",
      state: "Daily",
      value: "Daily",
      option: ["Hourly", "Daily", "Weekly", "Monthly"],
    },
    {
      id: "select-screen__clock_format",
      state: "24h",
      value: "24h",
      option: ["12h", "24h"],
    },
    {
      id: "select-screen__rotation",
      state: "0",
      value: "0",
      option: ["0", "90", "180", "270"],
    },
    {
      id: "number-screensaver_timeout",
      state: "300",
      value: 300,
      min: 10,
      max: 3600,
    },
    {
      id: "text-subpage_6_config",
      state: "1,B|media_player.living:Living:Speaker:Auto:play_pause::media",
    },
  ];
  BUTTON_FIXTURES.forEach((state, index) => {
    events.push({ id: `text-button_${index + 1}_config`, state });
  });
  return events;
}

function nativeDocumentEvents(document) {
  const events = seededEvents().filter((event) =>
    event.id !== "text-button_order" &&
    !/^text-button_\d+_config$/.test(event.id),
  );
  events.push({
    id: "text-button_order",
    state: document.settings.button_order || "",
  });
  Object.entries(document.buttons).forEach(([slot, state]) => {
    events.push({ id: `text-button_${slot}_config`, state });
  });
  Object.entries(document.subpages).forEach(([slot, state]) => {
    events.push({ id: `text-subpage_${slot}_config`, state });
  });
  return events;
}

function rotationStartupBaseEvents(includeRotation = true, fixtureCount = BUTTON_FIXTURES.length) {
  const events = [
    { id: "text-button_on_color", state: "0073FF" },
    { id: "text-button_off_color", state: "CECECE" },
    { id: "text-sensor_card_color", state: "DEDEDE" },
  ];
  if (includeRotation) {
    events.push({
      id: "select-screen__rotation",
      state: "90",
      value: "90",
      option: ["0", "90", "180", "270"],
    });
  }
  BUTTON_FIXTURES.slice(0, fixtureCount).forEach((state, index) => {
    events.push({ id: `text-button_${index + 1}_config`, state: index === 1 ? COPY_SHORTCUT : state });
  });
  return events;
}

function assertNoLayoutBreaks(result, label, options = {}) {
  const minVisibleCards = options.minVisibleCards || BUTTON_FIXTURES.length;
  assert(result.appVisible, `${label}: #sp-app should be visible`);
  assert(result.screenVisible, `${label}: .sp-screen should be visible`);
  assert(result.mainVisible, `${label}: .sp-main should be visible`);
  assert(result.gridChildren > 0, `${label}: grid should render cells`);
  assert(
    result.visibleGridChildren > 0,
    `${label}: grid cells should have visible size`,
  );
  assert(
    result.visibleCards >= minVisibleCards,
    `${label}: seeded cards should render`,
  );
  assert.strictEqual(
    result.outsideGrid.length,
    0,
    `${label}: grid children overflowed the preview: ${result.outsideGrid.join(", ")}`,
  );
  assert.strictEqual(
    result.overlaps.length,
    0,
    `${label}: grid children overlapped: ${result.overlaps.join(", ")}`,
  );
  assert(
    result.documentScrollWidth <= result.documentClientWidth + 1,
    `${label}: page has horizontal overflow (${result.documentScrollWidth}px > ${result.documentClientWidth}px)`,
  );
}

async function measureCoreLayout(page) {
  return page.evaluate(() => {
    function rectFor(el) {
      if (!el) return null;
      var r = el.getBoundingClientRect();
      return {
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
      };
    }
    function visible(rect) {
      return !!rect && rect.width > 1 && rect.height > 1;
    }
    function overlap(a, b) {
      var width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      var height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      return width > 1 && height > 1;
    }

    var app = document.querySelector("#sp-app");
    var screen = document.querySelector(".sp-screen");
    var main = document.querySelector(".sp-main");
    var mainRect = rectFor(main);
    var children = Array.from(document.querySelectorAll(".sp-main > *")).map(
      function (el, index) {
        return { index: index, className: el.className, rect: rectFor(el) };
      },
    );
    var visibleChildren = children.filter(function (child) {
      return visible(child.rect);
    });
    var outsideGrid = visibleChildren
      .filter(function (child) {
        var r = child.rect;
        return (
          r.left < mainRect.left - 1 ||
          r.top < mainRect.top - 1 ||
          r.right > mainRect.right + 1 ||
          r.bottom > mainRect.bottom + 1
        );
      })
      .map(function (child) {
        return String(child.index);
      });
    var overlaps = [];
    for (var i = 0; i < visibleChildren.length; i++) {
      for (var j = i + 1; j < visibleChildren.length; j++) {
        if (overlap(visibleChildren[i].rect, visibleChildren[j].rect)) {
          overlaps.push(
            visibleChildren[i].index + "/" + visibleChildren[j].index,
          );
        }
      }
    }

    return {
      appVisible: visible(rectFor(app)),
      screenVisible: visible(rectFor(screen)),
      mainVisible: visible(mainRect),
      gridChildren: children.length,
      visibleGridChildren: visibleChildren.length,
      visibleCards: document.querySelectorAll(".sp-main > .sp-btn").length,
      outsideGrid: outsideGrid,
      overlaps: overlaps,
      documentClientWidth: document.documentElement.clientWidth,
      documentScrollWidth: document.documentElement.scrollWidth,
      windowWidth: window.innerWidth,
    };
  });
}

async function measureRotationStartupLayout(page) {
  return page.evaluate(() => {
    var screen = document.querySelector(".sp-screen");
    var main = document.querySelector(".sp-main");
    var screenRect = screen ? screen.getBoundingClientRect() : null;
    var style = main ? getComputedStyle(main) : null;
    return {
      loading: !!main && main.classList.contains("sp-grid-loading"),
      busy: main ? main.getAttribute("aria-busy") : null,
      gridHidden: !!style && style.visibility === "hidden",
      visibleCards: document.querySelectorAll(".sp-main > .sp-btn").length,
      screenWidth: screenRect ? screenRect.width : 0,
      screenHeight: screenRect ? screenRect.height : 0,
      gridTemplateColumns: style ? style.gridTemplateColumns : "",
      gridTemplateRows: style ? style.gridTemplateRows : "",
    };
  });
}

function gridTrackCount(value) {
  value = String(value || "").trim();
  if (!value) return 0;
  return value.split(/\s+/).length;
}

function assertPortraitGridLayout(result, label, options = {}) {
  assert(
    !result.loading,
    `${label}: grid should no longer be waiting for startup rotation`,
  );
  assert.strictEqual(
    result.busy,
    null,
    `${label}: grid should not remain aria-busy`,
  );
  assert.strictEqual(
    result.gridHidden,
    false,
    `${label}: grid should be visible after startup rotation is known`,
  );
  assert(
    result.visibleCards >= (options.minVisibleCards || BUTTON_FIXTURES.length),
    `${label}: saved cards should render`,
  );
  assert(
    result.screenHeight > result.screenWidth,
    `${label}: preview should end in portrait orientation`,
  );
  assert.strictEqual(
    gridTrackCount(result.gridTemplateColumns),
    3,
    `${label}: portrait grid should use 3 columns`,
  );
  assert.strictEqual(
    gridTrackCount(result.gridTemplateRows),
    5,
    `${label}: portrait grid should use 5 rows`,
  );
}

async function assertPageTitleEvents(browser) {
  const slug = "guition-esp32-p4-jc1060p470";
  const context = await browser.newContext({
    viewport: { width: 1100, height: 1000 },
  });
  await installRoutes(context, slug);
  const page = await context.newPage();
  await installFakeEventSource(page);
  try {
    await page.goto(`http://espdesktop.test/${slug}?events=1`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForSelector("#sp-app");
    await page.waitForFunction(
      () => window.__eventSources && window.__eventSources.length > 0,
    );

    assert.strictEqual(
      await page.title(),
      "EspDesktop",
      "page should start with EspDesktop fallback title",
    );

    await page.evaluate(() =>
      window.__seedEspPing({ title: "Guition ESP32-S3-4848S040 f45c6c" }),
    );
    assert.strictEqual(
      await page.title(),
      "EspDesktop - 5c6c",
      "ping title should set browser title",
    );

    await page.evaluate(() => window.__seedEspPing({ uptime: 12 }));
    assert.strictEqual(
      await page.title(),
      "EspDesktop - 5c6c",
      "keepalive ping should preserve browser title",
    );

    await page.evaluate(() => window.__seedEspPing({ title: "   " }));
    assert.strictEqual(
      await page.title(),
      "EspDesktop",
      "blank ping title should restore fallback title",
    );

    await page.evaluate(() =>
      window.__seedEspPing({ title: "Guition ESP32-S3-4848S040 f45c6c" }),
    );
    await page.evaluate(() => window.__seedEspPing({}));
    assert.strictEqual(
      await page.title(),
      "EspDesktop - 5c6c",
      "missing ping title should preserve current title",
    );

    await page.evaluate(() => window.__seedEspPing("not-json"));
    assert.strictEqual(
      await page.title(),
      "EspDesktop",
      "malformed ping payload should not break title fallback",
    );
  } finally {
    await context.close();
  }

  const normalContext = await browser.newContext({
    viewport: { width: 1100, height: 1000 },
  });
  await installRoutes(normalContext, slug);
  const normalPage = await normalContext.newPage();
  await installFakeEventSource(normalPage);
  try {
    await normalPage.goto(`http://espdesktop.test/${slug}`, {
      waitUntil: "domcontentloaded",
    });
    await normalPage.waitForSelector("#sp-app");
    await normalPage.waitForFunction(
      () => window.__eventSources && window.__eventSources.length > 0,
    );
    await normalPage.evaluate(() =>
      window.__seedEspPing({ title: "Workshop" }),
    );
    assert.strictEqual(
      await normalPage.title(),
      "EspDesktop - Workshop",
      "normal page should read title from one-shot event stream",
    );
    assert.strictEqual(
      await normalPage.evaluate(() => window.__eventSources[0].readyState),
      2,
      "normal page title probe should close event stream after title ping",
    );
  } finally {
    await normalContext.close();
  }
}

async function assertRotationStartupOrdering(browser) {
  const slug = "guition-esp32-p4-jc1060p470";
  const context = await browser.newContext({
    viewport: { width: 1100, height: 1000 },
  });
  await installRoutes(context, slug);
  const page = await context.newPage();
  await installFakeEventSource(page);
  try {
    await page.goto(`http://espdesktop.test/${slug}?events=1`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForSelector("#sp-app");
    await page.waitForFunction(
      () => window.__eventSources && window.__eventSources.length > 0,
    );

    await page.evaluate(
      (events) => window.__seedEspState(events),
      [{ id: "text-button_order", state: "1,2,3w,4,5" }].concat(
        rotationStartupBaseEvents(false, 5),
      ),
    );
    let layout = await measureRotationStartupLayout(page);
    assert(
      layout.loading,
      "button_order before rotation: grid should stay in startup loading state",
    );
    assert.strictEqual(
      layout.busy,
      "true",
      "button_order before rotation: grid should be marked busy",
    );
    assert(
      layout.gridHidden,
      "button_order before rotation: grid should be hidden until rotation arrives",
    );
    assert.strictEqual(
      layout.visibleCards,
      0,
      "button_order before rotation: cards should not render in the default layout first",
    );

    await page.evaluate(() =>
      window.__seedEspState([
        {
          id: "select-screen__rotation",
          state: "90",
          value: "90",
          option: ["0", "90", "180", "270"],
        },
      ]),
    );
    await page.waitForSelector(".sp-main > .sp-btn");
    layout = await measureRotationStartupLayout(page);
    assertPortraitGridLayout(layout, "button_order before rotation", {
      minVisibleCards: 5,
    });
  } finally {
    await context.close();
  }

  const reverseContext = await browser.newContext({
    viewport: { width: 1100, height: 1000 },
  });
  await installRoutes(reverseContext, slug);
  const reversePage = await reverseContext.newPage();
  await installFakeEventSource(reversePage);
  try {
    await reversePage.goto(`http://espdesktop.test/${slug}?events=1`, {
      waitUntil: "domcontentloaded",
    });
    await reversePage.waitForSelector("#sp-app");
    await reversePage.waitForFunction(
      () => window.__eventSources && window.__eventSources.length > 0,
    );
    await reversePage.evaluate(
      (events) => window.__seedEspState(events),
      rotationStartupBaseEvents(true, 5).concat([
        { id: "text-button_order", state: "1,2,3w,4,5" },
      ]),
    );
    await reversePage.waitForSelector(".sp-main > .sp-btn");
    assertPortraitGridLayout(
      await measureRotationStartupLayout(reversePage),
      "rotation before button_order",
      { minVisibleCards: 5 },
    );
  } finally {
    await reverseContext.close();
  }

  const fallbackContext = await browser.newContext({
    viewport: { width: 1100, height: 1000 },
  });
  await installRoutes(fallbackContext, slug);
  const fallbackPage = await fallbackContext.newPage();
  const fallbackPosts = [];
  fallbackPage.on("request", (request) => {
    if (request.method() === "POST") fallbackPosts.push(request.url());
  });
  await installFakeEventSource(fallbackPage);
  try {
    await fallbackPage.goto(`http://espdesktop.test/${slug}?events=1`, {
      waitUntil: "domcontentloaded",
    });
    await fallbackPage.waitForSelector("#sp-app");
    await fallbackPage.waitForFunction(
      () => window.__eventSources && window.__eventSources.length > 0,
    );
    await fallbackPage.evaluate(
      (events) => window.__seedEspState(events),
      [{ id: "text-button_order", state: "1,,,,,,,,,,,,2,3,4" }].concat(
        rotationStartupBaseEvents(false, 4),
      ),
    );
    let layout = await measureRotationStartupLayout(fallbackPage);
    assert(
      layout.loading,
      "rotation fallback: grid should wait briefly when rotation support exists but no value has arrived",
    );
    await fallbackPage.waitForFunction(
      () => {
        var main = document.querySelector(".sp-main");
        return (
          main &&
          !main.classList.contains("sp-grid-loading") &&
          document.querySelectorAll(".sp-main > .sp-btn").length >= 4
        );
      },
      null,
      { timeout: 3000 },
    );
    layout = await measureRotationStartupLayout(fallbackPage);
    assert(
      !layout.loading,
      "rotation fallback: grid should appear after fallback timeout",
    );
    assert.strictEqual(
      layout.gridHidden,
      false,
      "rotation fallback: grid should be visible after fallback timeout",
    );
    assert(
      layout.visibleCards >= 4,
      "rotation fallback: saved cards should render after fallback timeout",
    );

    await fallbackPage.evaluate(() =>
      window.__seedEspState([
        {
          id: "select-screen__rotation",
          state: "90",
          value: "90",
          option: ["0", "90", "180", "270"],
        },
      ]),
    );
    await fallbackPage.waitForFunction(() => {
      var main = document.querySelector(".sp-main");
      return main && getComputedStyle(main).gridTemplateColumns.split(" ").length === 3;
    });
    assertPortraitGridLayout(
      await measureRotationStartupLayout(fallbackPage),
      "rotation after fallback",
      { minVisibleCards: 4 },
    );
    assert.deepStrictEqual(
      fallbackPosts.filter((url) => /\/text\/button_order\//.test(url)),
      [],
      "rotation fallback: an unconfirmed startup orientation must not overwrite the saved layout",
    );
  } finally {
    await fallbackContext.close();
  }
}

async function assertSettingsPage(page, label, options = {}, posts = []) {
  await page.getByRole("tab", { name: "Screen" }).click();
  await page.waitForSelector("#sp-settings.sp-page.active");
  const settingsVisible = await page.locator("#sp-settings").isVisible();
  const appearanceVisible = await page
    .locator("text=Appearance")
    .first()
    .isVisible();
  if (!(await page.locator("#sp-set-on-color").isVisible())) {
    await page.getByRole("heading", { name: "Active Colour", exact: true }).click();
  }
  const onColorVisible = await page.locator("#sp-set-on-color").isVisible();
  assert(settingsVisible, `${label}: settings page should be visible`);
  assert(appearanceVisible, `${label}: settings content should render`);
  assert.strictEqual(
    onColorVisible,
    true,
    `${label}: color controls should be visible`,
  );
  if (options.exerciseInteractions) {
    const picker = page.locator('#sp-set-on-color input[type="color"]');
    const originalColour = await picker.inputValue();
    const colourPosts = () => posts.filter(post => post.domain === "text" && post.name === "button_on_color");
    const savesBefore = colourPosts().length;
    await picker.evaluate(input => {
      for (const hex of ["#112233", "#223344", "#123abc"]) {
        input.value = hex;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    await page.waitForTimeout(100);
    assert.strictEqual(colourPosts().length, savesBefore,
      `${label}: dragging the native picker must not save intermediate colours`);
    const committed = page.waitForRequest(request => request.method() === "POST" &&
      postRecord(request.url()).name === "button_on_color");
    await picker.dispatchEvent("change");
    await committed;
    assert.strictEqual(colourPosts().length, savesBefore + 1,
      `${label}: confirming the native picker saves exactly once`);
    assert.strictEqual(colourPosts().at(-1).value, "123ABC",
      `${label}: the committed colour is saved as uppercase hex`);
    await picker.dispatchEvent("change");
    await page.waitForTimeout(100);
    assert.strictEqual(colourPosts().length, savesBefore + 1,
      `${label}: repeated confirmation of the same colour does not save again`);
    const customSwatch = page.locator("#sp-set-on-color .sp-card-color-custom");
    assert.strictEqual(await customSwatch.evaluate(el => getComputedStyle(el).borderTopStyle), "solid",
      `${label}: choosing a custom colour fills its swatch with a solid border`);
    const presetSaved = page.waitForRequest(request => request.method() === "POST" &&
      postRecord(request.url()).name === "button_on_color");
    await page.locator('#sp-set-on-color [data-color="FF8C00"]').click();
    await presetSaved;
    assert.strictEqual(colourPosts().at(-1).value, "FF8C00", `${label}: preset selection still saves its colour`);
    assert.strictEqual(await customSwatch.getAttribute("data-selected"), "false");
    assert.strictEqual(await customSwatch.evaluate(el => getComputedStyle(el).backgroundColor), "rgb(18, 58, 188)",
      `${label}: selecting a preset retains the custom swatch colour`);
    assert.strictEqual(await customSwatch.evaluate(el => getComputedStyle(el).borderTopStyle), "solid");
    assert.strictEqual(await picker.inputValue(), "#123abc");
    const customSaved = page.waitForRequest(request => request.method() === "POST" &&
      postRecord(request.url()).name === "button_on_color");
    await picker.dispatchEvent("click");
    await customSaved;
    assert.strictEqual(colourPosts().at(-1).value, "123ABC", `${label}: clicking the custom swatch restores its retained colour`);
    assert.strictEqual(await customSwatch.getAttribute("data-selected"), "true");
    await picker.fill(originalColour);
  }
  const themeModes = page.locator("#sp-set-theme-mode");
  if (!(await themeModes.isVisible())) await page.getByRole("heading", { name: "Theme", exact: true }).click();
  assert.deepStrictEqual(await themeModes.locator("button").allTextContents(),
    ["Dark", "Light", "Automatic"], `${label}: theme modes render`);
  await themeModes.getByRole("button", { name: "Automatic" }).click();
  assert(await page.locator("#sp-set-theme-auto-method").isVisible(),
    `${label}: Auto exposes its method`);
  assert(await page.locator("#sp-set-theme-light-start").isVisible(),
    `${label}: Time exposes Light start`);
  assert(await page.locator("#sp-set-theme-dark-start").isVisible(),
    `${label}: Time exposes Dark start`);
  await page.locator("#sp-set-theme-auto-method").getByRole("button", { name: "Sunrise & Sunset", exact: true }).click();
  assert.strictEqual(await page.locator("#sp-set-theme-sunrise-offset").count(), 0,
    `${label}: solar method does not expose sunrise offset control`);
  assert.strictEqual(await page.locator("#sp-set-theme-sunset-offset").count(), 0,
    `${label}: solar method does not expose sunset offset control`);
  assert(!(await page.locator("#sp-set-theme-light-start").isVisible()),
    `${label}: solar method hides time inputs`);
  await themeModes.getByRole("button", { name: "Light" }).click();
  const lightPreview = await page.locator(".sp-screen").evaluate((screen) => {
    // Some layouts occupy every slot, so exercise the preview-only empty slot
    // style with a temporary element under the same themed screen.
    const placeholder = document.createElement("div");
    placeholder.className = "sp-empty-cell";
    placeholder.innerHTML = '<span class="sp-add-icon"></span>';
    screen.appendChild(placeholder);
    const result = {
      background: getComputedStyle(screen).backgroundColor,
      outline: getComputedStyle(placeholder).borderTopColor,
      foreground: getComputedStyle(placeholder.querySelector(".sp-add-icon")).color,
      card: getComputedStyle(screen).getPropertyValue("--preview-surface-card").trim(),
      sensor: getComputedStyle(screen).getPropertyValue("--preview-surface-sensor").trim(),
    };
    placeholder.remove();
    return result;
  });
  assert.strictEqual(lightPreview.background, "rgb(227, 227, 227)", `${label}: preview uses Light background`);
  assert.strictEqual(lightPreview.card, "#FFFFFF", `${label}: Light cards retain their separate white fill`);
  assert.strictEqual(lightPreview.sensor, "#F5F5F5", `${label}: Light sensors retain their separate grey fill`);
  assert.notStrictEqual(lightPreview.outline, lightPreview.background,
    `${label}: Light placeholder dashed outline separates from its background`);
  assert.strictEqual(lightPreview.foreground, "rgb(51, 51, 51)",
    `${label}: Light placeholder icon uses semantic foreground`);
  await page.evaluate(() => window.__seedEspState([{
    id: "text_sensor-screen__active_theme", state: "Light", value: "Light",
  }]));
  await themeModes.getByRole("button", { name: "Automatic" }).click();
  assert(await page.locator(".sp-screen").evaluate((screen) => screen.classList.contains("sp-theme-light")),
    `${label}: Auto preview follows Active Theme`);
  await themeModes.getByRole("button", { name: "Dark" }).click();
  const darkPreview = await page.locator(".sp-screen").evaluate((screen) => ({
    background: getComputedStyle(screen).backgroundColor,
    card: getComputedStyle(screen).getPropertyValue("--preview-surface-card").trim(),
    sensor: getComputedStyle(screen).getPropertyValue("--preview-surface-sensor").trim(),
  }));
  assert.strictEqual(darkPreview.background, "rgb(0, 0, 0)", `${label}: Dark restores the main background`);
  assert.strictEqual(darkPreview.card, "#313131", `${label}: Dark restores the main card fill`);
  assert.strictEqual(darkPreview.sensor, "#212121", `${label}: Dark restores the main sensor fill`);
  assert(!(await page.locator("#sp-set-theme-light-start").isVisible()),
    `${label}: manual theme hides Auto inputs`);
  assert.deepStrictEqual(
    await page
      .locator("#sp-settings .sp-settings-status-title")
      .evaluateAll((nodes) => nodes.map((node) => node.textContent)),
    ["Appearance", "Display", "Sleep & Schedule"],
    `${label}: settings groups should be ordered by purpose`,
  );
  const settingsPlacement = await page.locator("#sp-settings .sp-config").evaluate((config) => {
    let section = "";
    const placement = {};
    Array.from(config.children).forEach((child) => {
      if (child.classList.contains("sp-settings-status-header")) {
        section = child.querySelector(".sp-settings-status-title")?.textContent || "";
        return;
      }
      const title = child.querySelector(":scope > .card-header h3")?.textContent || "";
      if (title) placement[title] = section;
    });
    return placement;
  });
  assert(!Object.hasOwn(settingsPlacement, "Cover Art Screen Saver"),
    `${label}: the retired cover art settings are absent`);
  assert(!Object.hasOwn(settingsPlacement, "Idle"), `${label}: Screen settings omit the retired Idle card`);
  assert.strictEqual(settingsPlacement["Clock Bar"], "Appearance",
    `${label}: clock bar settings should be grouped with appearance controls`);
  assert.strictEqual(settingsPlacement["Image Library"]?.section, "Appearance");
  assert.strictEqual(settingsPlacement["Image Library"]?.index, settingsPlacement["Clock Bar"]?.index + 1);
  assert.deepStrictEqual(await page.locator(".sp-nav [role='tab']").allTextContents(),
    ["Layout", "Screen", "System"], `${label}: primary navigation follows the current tab order`);
  await page.getByRole("tab", { name: "System", exact: true }).click();
  await page.waitForSelector("#sp-device.sp-page.active");
  assert(!(await page.locator("#sp-settings").isVisible()), `${label}: System hides Screen`);
  assert.strictEqual(await page.getByRole("tab", { name: "System", exact: true }).getAttribute("aria-selected"), "true");
  assert.deepStrictEqual(await page.locator("#sp-device .sp-settings-status-title").allTextContents(),
    ["Connectors", "Preferences", "System"], `${label}: system groups should be ordered by purpose`);
  const devicePlacement = await page.locator("#sp-device .sp-config").evaluate(config => {
    let section = "";
    const placement = {};
    for (const child of config.children) {
      if (child.classList.contains("sp-settings-status-header")) {
        section = child.querySelector(".sp-settings-status-title").textContent;
      } else {
        const title = child.querySelector(":scope > .card-header h3")?.textContent;
        if (title) placement[title] = section;
      }
    }
    return placement;
  });
  assert.strictEqual(settingsPlacement.Backlight, "Display", `${label}: Backlight is under Screen > Display`);
  if (settingsPlacement.Rotation) {
    assert.strictEqual(settingsPlacement.Rotation, "Display", `${label}: Rotation is under Screen > Display`);
    if (options.slug === "guition-esp32-s3-4848s040") {
      const rotation = page.locator("#sp-set-screen-rotation");
      for (const angle of ["90", "270"]) {
        await page.evaluate(value => window.__seedEspState([{
          id: "select-screen__rotation", state: value, value, option: ["0", "90", "180", "270"],
        }]), angle);
        assert.deepStrictEqual(await rotation.locator("option").allTextContents(), ["0 deg", "180 deg"]);
        assert.strictEqual(await rotation.inputValue(), "180", "old S3 rotations display as upright");
      }
    }
  }
  assert(!devicePlacement.Backlight && !devicePlacement.Rotation, `${label}: System does not duplicate display controls`);
  assert.strictEqual(devicePlacement.Language, "Preferences", `${label}: Language is under System > Preferences`);
  assert.strictEqual(devicePlacement.Firmware, "System", `${label}: Firmware is under System > System`);
  assert(await page.locator("#sp-device .sp-apply-btn").isVisible(), `${label}: System has Apply Configuration`);
  if (options.slug === "guition-esp32-p4-jc8012p4a1") {
    assert.strictEqual(
      devicePlacement.Battery,
      "System",
      `${label}: battery settings should be grouped with system controls`,
    );
    assert.strictEqual(
      await page.locator("label[for='sp-set-battery-status']").textContent(),
      "Enable battery support",
      `${label}: battery support should use its stable settings label`,
    );
  }
  const firmwareCard = page
    .locator("#sp-device .card")
    .filter({
      has: page.locator(".card-header h3", { hasText: /^Firmware$/ }),
    })
    .first();
  assert(
    await firmwareCard.isVisible(),
    `${label}: firmware settings card should render`,
  );
  if (options.exerciseInteractions) {
    await firmwareCard.locator(":scope > .card-header").click();
    await page.waitForSelector("#sp-fw-updates-panel", { state: "visible" });
    assert.deepStrictEqual(
      await firmwareCard
        .locator(".sp-fw-subpanels > .sp-disclosure")
        .evaluateAll((nodes) => nodes.map((node) => node.id)),
      ["sp-fw-updates-panel", "sp-fw-auto-panel", "sp-fw-wifi-panel", "sp-fw-previous-panel"],
      `${label}: firmware sub-panels should use the requested order`,
    );
    assert.strictEqual(
      await page.locator("#sp-fw-updates-panel .sp-disclosure-button > span").first().innerText(),
      "Firmware updates",
      `${label}: firmware update details should have a clear panel title`,
    );
    assert.strictEqual(
      await page.locator("#sp-fw-updates-panel .sp-disclosure-button").getAttribute("aria-expanded"),
      "false",
      `${label}: firmware updates should start closed`,
    );
    assert(
      await page.locator("#sp-fw-updates-panel .sp-disclosure-badge").isVisible(),
      `${label}: available firmware should show an update badge while closed`,
    );
    await page.locator("#sp-fw-updates-panel .sp-disclosure-button").click();
    assert(
      await page.locator("#sp-fw-updates-panel .sp-fw-overview").isVisible(),
      `${label}: firmware update details should render inside the panel`,
    );
    assert.strictEqual(
      await page.locator("#sp-fw-updates-panel .sp-disclosure-badge").isVisible(),
      false,
      `${label}: firmware update badge should hide while open`,
    );
    assert.strictEqual(
      await page.locator("#sp-fw-auto-panel").getAttribute("class"),
      "sp-disclosure",
      `${label}: auto updates should start closed`,
    );
    assert(
      await page.locator("#sp-fw-auto-panel .sp-disclosure-badge").isVisible(),
      `${label}: enabled auto updates should show an On badge while closed`,
    );
    await page.locator("#sp-fw-auto-panel .sp-disclosure-button").click();
    assert.strictEqual(
      await page.locator("#sp-fw-auto-panel .sp-disclosure-button").getAttribute("aria-expanded"),
      "true",
      `${label}: auto updates should expose its expanded state`,
    );
    assert.strictEqual(
      await page.locator("#sp-fw-auto-panel .sp-disclosure-badge").isVisible(),
      false,
      `${label}: auto-update badge should hide while open`,
    );
    assert(
      await page.locator("#sp-set-update-freq").isVisible(),
      `${label}: enabled auto updates should show frequency inside the panel`,
    );
    assert.deepStrictEqual(
      await firmwareCard
        .locator(
          ".sp-fw-label, .sp-fw-version, .sp-disclosure-button, .sp-toggle-label, .sp-select, .sp-fw-btn",
        )
        .evaluateAll((nodes) => [
          ...new Set(nodes.map((node) => getComputedStyle(node).fontSize)),
        ]),
      ["14px"],
      `${label}: firmware labels, values, headings, fields, and actions should use one primary font size`,
    );
    assert.strictEqual(
      await page.locator("#sp-fw-previous-panel .sp-disclosure-button").getAttribute("aria-expanded"),
      "false",
      `${label}: previous firmware should start closed`,
    );
    await page.locator("#sp-fw-previous-panel .sp-disclosure-button").click();
    assert.deepStrictEqual(
      await page.locator("#sp-set-firmware-version option").evaluateAll(
        (options) => options.map((option) => option.value),
      ),
      ["v1.11.0"],
      `${label}: previous firmware should exclude latest and installed versions`,
    );
    assert.strictEqual(
      await page.locator("#sp-fw-previous-panel .sp-fw-btn").isEnabled(),
      true,
      `${label}: a previous firmware selection should enable Install`,
    );
    const confirmPromise = page.waitForEvent("dialog");
    const installClick = page.locator("#sp-fw-previous-panel .sp-fw-btn").click();
    const confirmDialog = await confirmPromise;
    assert.strictEqual(
      confirmDialog.message(),
      "Install older firmware v1.11.0? The display will restart during installation.",
      `${label}: previous firmware installation should require confirmation`,
    );
    await confirmDialog.dismiss();
    await installClick;
    assert.strictEqual(
      await page
        .locator("#sp-device .card-header h3")
        .filter({ hasText: /^WiFi$/ })
        .count(),
      0,
      `${label}: WiFi firmware should not remain a standalone settings card`,
    );
    await page.evaluate(() => window.__seedEspState([
      { id: "text_sensor-esp32_c6__current_firmware", state: "2.12.8" },
      { id: "text_sensor-esp32_c6__latest_firmware", state: "2.12.9" },
      { id: "switch-wifi_firmware__auto_update", state: "ON", value: true },
      { id: "button-firmware_esp32_c6__install_update", state: "" },
    ]));
    const wifiPanel = page.locator("#sp-fw-wifi-panel");
    assert(await wifiPanel.isVisible(), `${label}: supported WiFi firmware panel should render`);
    assert(
      await wifiPanel.locator(".sp-disclosure-badge").isVisible(),
      `${label}: WiFi update badge should show while the closed panel has an update`,
    );
    await wifiPanel.locator(".sp-disclosure-button").click();
    assert.strictEqual(
      await wifiPanel.locator(".sp-disclosure-badge").isVisible(),
      false,
      `${label}: WiFi update badge should hide while open`,
    );
    assert.deepStrictEqual(
      await wifiPanel.locator(".sp-fw-version").evaluateAll(
        (nodes) => nodes.map((node) => node.textContent),
      ),
      ["2.12.8", "2.12.9"],
      `${label}: WiFi panel should show current and available versions`,
    );
    assert.strictEqual(
      await wifiPanel.locator("#sp-set-c6-auto-update").isChecked(),
      true,
      `${label}: WiFi automatic updates should be enabled by default`,
    );
    assert(
      await firmwareCard
        .locator(".sp-fw-overview .sp-fw-actions")
        .evaluate((node) => ["flex-end", "flow-end"].includes(getComputedStyle(node).justifyContent)),
      `${label}: firmware actions should align with the version values`,
    );
    await page.evaluate(() => window.__seedEspState([{
      id: "update-firmware__update",
      state: "INSTALLING",
      current_version: "v1.12.0",
      latest_version: "v1.13.0",
    }]));
    assert.strictEqual(
      await firmwareCard.locator(".sp-fw-overview .sp-fw-btn").innerText(),
      "Installing…",
      `${label}: the action button should indicate installation is in progress`,
    );
    assert.strictEqual(
      await firmwareCard.locator("#sp-fw-updates-panel #sp-fw-status.sp-update-installing").innerText(),
      "Installing on the display. It may briefly disconnect while restarting.",
      `${label}: install progress should explain what is happening beside the action`,
    );
  }
  await page.getByRole("tab", { name: "Screen", exact: true }).click();
  const clockBarCard = page
    .locator("#sp-settings .card")
    .filter({ hasText: "Clock Bar" })
    .first();
  const clockBarText = await clockBarCard.textContent();
  const voiceServicesCard = page
    .locator("#sp-settings .card")
    .filter({
      has: page.locator(".card-header h3", { hasText: /^Voice Services$/ }),
    })
    .first();
  const alarmDelayAudioCard = page
    .locator("#sp-settings .card")
    .filter({
      has: page.locator(".card-header h3", { hasText: /^Alarm Audio$/ }),
    })
    .first();
  assert(!clockBarText.includes("Voice Services"), `${label}: voice services are removed`);
  assert.strictEqual(await voiceServicesCard.count(), 0, `${label}: voice settings are not shown`);
  assert.strictEqual(await alarmDelayAudioCard.count(), 0, `${label}: alarm audio settings are not shown`);
  const nightScheduleCard = page
    .locator("#sp-settings .card")
    .filter({
      has: page.locator(".card-header h3", { hasText: /^Night Schedule$/ }),
    })
    .first();
  const brightnessCard = page
    .locator("#sp-settings .card")
    .filter({
      has: page.locator(".card-header h3", { hasText: /^Backlight$/ }),
    })
    .first();
  const screensaverCard = page
    .locator("#sp-settings .card")
    .filter({
      has: page.locator(".card-header h3", { hasText: /^Screen Saver$/ }),
    })
    .first();
  assert(await brightnessCard.isVisible(), `${label}: backlight settings should render`);
  await brightnessCard.locator(".card-header").click();
  assert(await screensaverCard.isVisible(), `${label}: screensaver settings should render`);
  await screensaverCard.locator(".card-header").click();
  assert.strictEqual(await screensaverCard.getByLabel("Dim screen after", { exact: true }).inputValue(), "30",
    `${label}: companion screen dim defaults to 30 seconds`);
  assert.strictEqual(await screensaverCard.getByLabel("Turn screen off after", { exact: true }).inputValue(), "60",
    `${label}: companion screen off defaults to one minute`);
  assert.strictEqual(await screensaverCard.getByRole("button", { name: "Timer", exact: true }).count(), 0,
    `${label}: retired timer mode is absent`);
  const dimmedBrightness = screensaverCard.getByRole("slider", { name: "Dimmed Screen Brightness", exact: true });
  for (const mode of ["Manual", "Automatic", "Timed"]) {
    await brightnessCard.getByRole("button", { name: mode, exact: true }).click();
    assert(await dimmedBrightness.isVisible(), label + ": " + mode + " shows the same dimmed brightness slider");
    assert.strictEqual(await screensaverCard.getByRole("slider").count(), 1);
  }
  const dimmedBrightnessPostStart = posts.length;
  await dimmedBrightness.fill("30");
  await waitForPost(
    posts,
    { domain: "number", name: "screen_saver__dimmed_brightness", action: "set", value: "30" },
    label + ": saves the shared dimmed brightness",
    dimmedBrightnessPostStart,
  );
  assert(
    await nightScheduleCard.isVisible(),
    `${label}: night schedule settings card should render`,
  );
  await nightScheduleCard.locator(".card-header").click();
  const scheduleOnHour = nightScheduleCard.locator("#sp-set-schedule-on-hour");
  assert.strictEqual(await scheduleOnHour.isVisible(), false,
    `${label}: Night Schedule starts disabled and hides time fields`);
  await nightScheduleCard.getByRole("button", { name: "Time", exact: true }).click();
  assert(await scheduleOnHour.isVisible(), `${label}: enabling Night Schedule shows time fields`);
  await nightScheduleCard.getByRole("button", { name: "Disabled", exact: true }).click();
  assert.strictEqual(await scheduleOnHour.isVisible(), false,
    `${label}: disabled night schedule hides time fields`);
  await nightScheduleCard.getByRole("button", { name: "Time", exact: true }).click();
  assert(await scheduleOnHour.isVisible(), `${label}: re-enabled Night Schedule shows time fields`);
  assert.strictEqual(await nightScheduleCard.getByRole("button", { name: "Home Assistant", exact: true }).count(), 0,
    `${label}: retired night schedule mode is absent`);
  await page.getByRole("tab", { name: "System", exact: true }).click();
  assert.strictEqual(await page.getByRole("heading", { name: "Home Assistant Settings", exact: true }).count(), 0,
    `${label}: retired connector settings are absent`);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  assert(!overflow, `${label}: settings page has horizontal overflow`);
  await page.getByRole("tab", { name: "Layout" }).click();
  await page.waitForSelector("#sp-screen.sp-page.active");
  await assertVoiceClockBarPreview(page, label);
}

async function assertVoiceClockBarPreview(page, label) {
  const voiceItem = page.locator('[data-clockbar-item="voice"]');
  assert.strictEqual(await voiceItem.count(), 0, `${label}: voice clock bar item is removed`);
}

async function assertClockBarTypographyAndIconLayout(page, label) {
  assert.deepStrictEqual(
    await page.locator("[data-clockbar-item]").evaluateAll(items => items.map(item => [
      item.getAttribute("data-clockbar-item"), item.getAttribute("data-clockbar-section"),
    ])),
    [["time", "left"], ["network", "right"]],
    `${label}: home clock bar contains the left clock and right connectivity indicator`,
  );
  const metrics = await page.evaluate(() => {
    const cardLabel = document.querySelector(".sp-main .sp-btn-label");
    const clock = document.querySelector(".sp-clock");
    const networkIcon = document.querySelector(".sp-network-preview");
    const topbar = document.querySelector(".sp-topbar");
    if (!cardLabel || !clock || !networkIcon || !topbar)
      return null;
    const cardStyle = getComputedStyle(cardLabel);
    const clockStyle = getComputedStyle(clock);
    const networkStyle = getComputedStyle(networkIcon);
    const networkGlyphStyle = getComputedStyle(networkIcon, "::before");
    const iconRect = networkIcon.getBoundingClientRect();
    const clockRect = clock.getBoundingClientRect();
    const topbarRect = topbar.getBoundingClientRect();
    return {
      cardFontSize: cardStyle.fontSize,
      cardFontWeight: cardStyle.fontWeight,
      clockFontSize: clockStyle.fontSize,
      clockFontWeight: clockStyle.fontWeight,
      iconFontSize: networkStyle.fontSize,
      glyphFontSize: networkGlyphStyle.fontSize,
      iconHeight: iconRect.height,
      topbarHeight: topbarRect.height,
      iconCenterY: iconRect.y + iconRect.height / 2,
      clockCenterY: clockRect.y + clockRect.height / 2,
    };
  });
  assert(metrics, `${label}: clock bar typography is measurable`);
  assert.strictEqual(
    metrics.clockFontSize,
    metrics.cardFontSize,
    `${label}: clock font size matches card labels`,
  );
  assert.strictEqual(
    metrics.clockFontWeight,
    metrics.cardFontWeight,
    `${label}: clock font weight matches card labels`,
  );
  assert.strictEqual(
    metrics.iconFontSize,
    metrics.cardFontSize,
    `${label}: connectivity icon scales with the device label size`,
  );
  assert.strictEqual(
    metrics.glyphFontSize,
    metrics.iconFontSize,
    `${label}: icon-font defaults do not override connectivity sizing`,
  );
  assert(
    metrics.iconHeight <= metrics.topbarHeight,
    `${label}: connectivity icon fits inside the clock bar`,
  );
  assert(
    Math.abs(metrics.iconCenterY - metrics.clockCenterY) <= 1,
    `${label}: connectivity icon is vertically aligned with the clock (${JSON.stringify(metrics)})`,
  );
}

async function assertMobileTabLayout(page, label, restoreViewport) {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.waitForTimeout(100);
  await page.getByRole("tab", { name: "Layout" }).click();
  await page.waitForSelector("#sp-screen.sp-page.active");
  let mobile = await page.evaluate(() => {
    var support = document.querySelector(".sp-support-btn");
    var supportStyle = support ? getComputedStyle(support) : null;
    var screen = document.querySelector(".sp-screen").getBoundingClientRect();
    return {
      tab: document.querySelector("#sp-app").getAttribute("data-active-tab"),
      supportDismissControl: !!document.querySelector(".sp-support-dismiss"),
      viewportMeta:
        document.querySelector('meta[name="viewport"]') &&
        document.querySelector('meta[name="viewport"]').getAttribute("content"),
      supportVisible:
        !!support &&
        supportStyle.display !== "none" &&
        support.getBoundingClientRect().width > 1,
      screenWidth: screen.width,
      documentClientWidth: document.documentElement.clientWidth,
      documentScrollWidth: document.documentElement.scrollWidth,
      windowWidth: window.innerWidth,
    };
  });
  assert.strictEqual(
    mobile.tab,
    "screen",
    `${label}: screen tab is marked active on mobile`,
  );
  assert.strictEqual(
    mobile.viewportMeta,
    "width=device-width,initial-scale=1",
    `${label}: web app should provide mobile viewport metadata`,
  );
  assert.strictEqual(
    mobile.supportDismissControl,
    false,
    `${label}: support button should not have a dismiss control`,
  );
  assert(
    mobile.supportVisible,
    `${label}: support button remains visible on the screen tab`,
  );
  assert(
    mobile.screenWidth <= mobile.windowWidth + 1,
    `${label}: mobile screen preview fits viewport`,
  );
  assert(
    mobile.documentScrollWidth <= mobile.documentClientWidth + 1,
    `${label}: mobile screen tab has horizontal overflow`,
  );
  await page.locator('.sp-main [data-slot="1"] .sp-btn-icon').click();
  await page.waitForSelector(".sp-selection-bar.sp-visible");
  mobile = await page.evaluate(() => {
    var header = document.querySelector(".sp-header");
    var bar = document.querySelector(".sp-selection-bar");
    var label = document.querySelector(".sp-selection-label");
    var actions = document.querySelector(".sp-selection-actions");
    var headerRect = header ? header.getBoundingClientRect() : null;
    var barRect = bar ? bar.getBoundingClientRect() : null;
    var labelRect = label ? label.getBoundingClientRect() : null;
    var actionsRect = actions ? actions.getBoundingClientRect() : null;
    return {
      selectionBarVisible: !!barRect && barRect.width > 1 && barRect.height > 1,
      selectionBarMatchesHeader:
        !!headerRect &&
        !!barRect &&
        Math.abs(barRect.left - headerRect.left) <= 1 &&
        Math.abs(barRect.right - headerRect.right) <= 1,
      selectionBarWithinViewport:
        !!barRect &&
        barRect.left >= -1 &&
        barRect.right <= document.documentElement.clientWidth + 1,
      selectionLabelFits:
        !!labelRect &&
        !!actionsRect &&
        labelRect.left >= barRect.left - 1 &&
        labelRect.right <= actionsRect.left + 1,
      selectionActionsWithinViewport:
        !!actionsRect &&
        actionsRect.right <= document.documentElement.clientWidth + 1,
      documentClientWidth: document.documentElement.clientWidth,
      documentScrollWidth: document.documentElement.scrollWidth,
      windowWidth: window.innerWidth,
    };
  });
  assert(
    mobile.selectionBarVisible,
    `${label}: mobile card selection bar should be visible after selecting a card`,
  );
  assert(
    mobile.selectionBarMatchesHeader,
    `${label}: mobile card selection bar should match header width`,
  );
  assert(
    mobile.selectionBarWithinViewport,
    `${label}: mobile card selection bar should fit viewport`,
  );
  assert(
    mobile.selectionLabelFits,
    `${label}: mobile card selection label should shrink before action buttons`,
  );
  assert(
    mobile.selectionActionsWithinViewport,
    `${label}: mobile card selection actions should fit viewport`,
  );
  assert(
    mobile.documentScrollWidth <= mobile.documentClientWidth + 1,
    `${label}: mobile card selection bar has horizontal overflow`,
  );

  await page.getByRole("tab", { name: "Screen" }).click();
  await page.waitForSelector("#sp-settings.sp-page.active");
  const nightScheduleCard = page
    .locator("#sp-settings .card")
    .filter({ hasText: "Night Schedule" })
    .first();
  await nightScheduleCard.locator(".card-header").click();
  mobile = await page.evaluate(() => {
    var support = document.querySelector(".sp-support-btn");
    var supportStyle = support ? getComputedStyle(support) : null;
    var activeCard = Array.from(
      document.querySelectorAll("#sp-settings .card"),
    ).find(function (card) {
      return !card.classList.contains("collapsed");
    });
    var activeCardRect = activeCard ? activeCard.getBoundingClientRect() : null;
    var headers = Array.from(
      document.querySelectorAll("#sp-settings .card-header"),
    ).map(function (header) {
      var rect = header.getBoundingClientRect();
      return { width: rect.width, left: rect.left, right: rect.right };
    });
    return {
      tab: document.querySelector("#sp-app").getAttribute("data-active-tab"),
      supportVisible:
        !!support &&
        supportStyle.display !== "none" &&
        support.getBoundingClientRect().width > 1,
      activeCardVisible:
        !!activeCardRect &&
        activeCardRect.width > 1 &&
        activeCardRect.height > 1,
      activeCardWithinViewport:
        !!activeCardRect &&
        activeCardRect.left >= -1 &&
        activeCardRect.right <= window.innerWidth + 1,
      headersWithinViewport: headers.every(function (rect) {
        return rect.left >= -1 && rect.right <= window.innerWidth + 1;
      }),
      documentScrollWidth: document.documentElement.scrollWidth,
      windowWidth: window.innerWidth,
    };
  });
  assert.strictEqual(
    mobile.tab,
    "settings",
    `${label}: settings tab is marked active on mobile`,
  );
  assert(
    mobile.supportVisible,
    `${label}: support button remains visible on the settings tab`,
  );
  assert(
    mobile.activeCardVisible,
    `${label}: expanded mobile settings card should be visible`,
  );
  assert(
    mobile.activeCardWithinViewport,
    `${label}: expanded mobile settings card should fit viewport`,
  );
  assert(
    mobile.headersWithinViewport,
    `${label}: mobile settings headers should fit viewport`,
  );
  assert(
    mobile.documentScrollWidth <= mobile.windowWidth + 1,
    `${label}: mobile settings tab has horizontal overflow`,
  );
  await page.setViewportSize(restoreViewport);
  await page.getByRole("tab", { name: "Layout" }).click();
  await page.waitForSelector("#sp-screen.sp-page.active");
  await page.waitForTimeout(100);
}

async function assertMobileDeviceViewport(browser, testCase) {
  const context = await browser.newContext({
    viewport: { width: 360, height: 740 },
    deviceScaleFactor: 3,
    hasTouch: true,
    isMobile: true,
  });
  await installRoutes(context, testCase.slug);
  const page = await context.newPage();
  await installFakeEventSource(page);
  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForSelector("#sp-app");
    await page.waitForFunction(
      () => window.__eventSources && window.__eventSources.length > 0,
    );
    await page.evaluate(
      (events) => window.__seedEspState(events),
      seededEvents(),
    );
    await page.waitForSelector(".sp-main > .sp-btn");
    await page.getByRole("tab", { name: "Screen" }).click();
    await page.waitForSelector("#sp-settings.sp-page.active");
    const mobile = await page.evaluate(() => {
      var support = document.querySelector(".sp-support-btn");
      var supportStyle = support ? getComputedStyle(support) : null;
      return {
        viewportMeta:
          document.querySelector('meta[name="viewport"]') &&
          document
            .querySelector('meta[name="viewport"]')
            .getAttribute("content"),
        windowWidth: window.innerWidth,
        documentScrollWidth: document.documentElement.scrollWidth,
        supportVisible:
          !!support &&
          supportStyle.display !== "none" &&
          support.getBoundingClientRect().width > 1,
      };
    });
    assert.strictEqual(
      mobile.viewportMeta,
      "width=device-width,initial-scale=1",
      `${testCase.name}: mobile browser should receive device-width viewport metadata`,
    );
    assert(
      mobile.windowWidth <= 380,
      `${testCase.name}: mobile browser should not render with a desktop layout viewport (${mobile.windowWidth}px)`,
    );
    assert(
      mobile.documentScrollWidth <= mobile.windowWidth + 1,
      `${testCase.name}: mobile device settings tab has horizontal overflow`,
    );
    assert(
      mobile.supportVisible,
      `${testCase.name}: support button remains visible on settings on mobile devices`,
    );
    for (const width of [360, 320]) {
      await page.setViewportSize({ width, height: 740 });
      for (const { label, id } of [
        { label: "System", id: "device" },
        { label: "Screen", id: "settings" },
        { label: "Layout", id: "screen" },
      ]) {
        await page.getByRole("tab", { name: label, exact: true }).click();
        assert(await page.locator(`#sp-${id}.active`).isVisible(),
          `${testCase.name}: ${label} opens at ${width}px`);
        assert.strictEqual(await page.locator(".sp-page.active").count(), 1,
          `${testCase.name}: only the selected page is shown`);
        assert(await page.locator(".sp-nav").evaluate(nav => {
          const rect = nav.getBoundingClientRect();
          return rect.left >= 0 && rect.right <= innerWidth + 1 &&
            document.documentElement.scrollWidth <= innerWidth + 1;
        }), `${testCase.name}: navigation fits ${width}px`);
        assert(await page.locator(".sp-brand").evaluate(brand => {
          const text = document.createRange();
          text.selectNodeContents(brand);
          return text.getBoundingClientRect().right <= brand.getBoundingClientRect().right + 1;
        }),
          `${testCase.name}: EspDesktop title fits beside navigation at ${width}px`);
      }
    }
  } catch (error) {
    fs.mkdirSync(FAILURE_DIR, { recursive: true });
    await page.screenshot({
      path: path.join(
        FAILURE_DIR,
        `${testCase.name}-${testCase.slug}-mobile.png`,
      ),
      fullPage: true,
    });
    throw error;
  } finally {
    await context.close();
  }
}

async function assertEmptyCellSettings(page, posts, label) {
  const emptyCell = page
    .locator(".sp-empty-cell:not(.sp-info-only-hidden)")
    .first();
  if ((await emptyCell.count()) === 0) return;
  assert.strictEqual(
    await page.locator(".sp-btn .sp-add-pill").count(),
    0,
    `${label}: configured slots do not show add controls`,
  );
  const addPill = emptyCell.locator(".sp-add-pill");
  await page.mouse.move(0, 0);
  assert.strictEqual(
    await addPill.evaluate((el) => getComputedStyle(el).opacity),
    "0",
    `${label}: empty-slot add control is hidden until hover`,
  );
  await emptyCell.hover();
  await page.waitForFunction(
    (el) => parseFloat(getComputedStyle(el).opacity) > 0.9,
    await addPill.elementHandle(),
  );
  const pos = await emptyCell.getAttribute("data-pos");
  const before = posts.length;
  await emptyCell.click();
  await page.waitForSelector(".sp-settings-overlay.sp-visible");
  await page.waitForTimeout(100);
  assert.strictEqual(
    posts.length,
    before,
    `${label}: opening a new card draft should not post immediately`,
  );
  assert(
    await page.locator("#sp-card-type-picker").isVisible(),
    `${label}: new card draft shows the card type grid`,
  );
  assert.strictEqual(
    await page.locator(".sp-card-type-source, [data-card-connector], .sp-card-type-connector").count(),
    0,
    `${label}: card choices do not display connector source labels`,
  );
  for (const retired of ["Webhook", "Switch", "Trigger", "Action"]) {
    assert.strictEqual(await page.getByRole("button", { name: `${retired} card type`, exact: true }).count(), 0,
      `${label}: retired ${retired} is absent from the picker`);
  }
  assert.strictEqual(
    await page.locator("#sp-inp-type").count(),
    0,
    `${label}: new card draft does not show the compact type dropdown before selection`,
  );
  assert.strictEqual(
    await page.locator(".sp-settings-modal .sp-save-btn").count(),
    0,
    `${label}: new card draft hides Save until a type is selected`,
  );
  assert.strictEqual(
    await page.locator(".sp-settings-modal .sp-delete-btn").count(),
    0,
    `${label}: new card draft hides Delete before save`,
  );
  const modalLayout = await page.evaluate(() => {
    var modal = document.querySelector(".sp-settings-modal");
    var rect = modal.getBoundingClientRect();
    return {
      visible: rect.width > 1 && rect.height > 1,
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
      windowWidth: window.innerWidth,
      windowHeight: window.innerHeight,
      documentScrollWidth: document.documentElement.scrollWidth,
    };
  });
  assert(
    modalLayout.visible,
    `${label}: card settings modal should be visible`,
  );
  assert(
    modalLayout.left >= -1 && modalLayout.right <= modalLayout.windowWidth + 1,
    `${label}: card settings modal overflows horizontally`,
  );
  assert(
    modalLayout.top < modalLayout.windowHeight && modalLayout.bottom > 0,
    `${label}: card settings modal is outside the viewport`,
  );
  assert(
    modalLayout.documentScrollWidth <= modalLayout.windowWidth + 1,
    `${label}: card settings modal introduced horizontal overflow`,
  );
  const closeControl = await page.evaluate(() => {
    var button = document.querySelector(".sp-settings-close");
    var icon = button && button.querySelector(".sp-settings-close-icon path");
    if (!button) return { visible: false };
    var rect = button.getBoundingClientRect();
    var styles = getComputedStyle(button);
    return {
      visible: rect.width > 1 && rect.height > 1,
      hasCloseIcon: !!icon,
      usesInlineIcon: !!icon && icon.tagName.toLowerCase() === "path",
      width: rect.width,
      height: rect.height,
      radius: parseFloat(styles.borderRadius),
      borderWidth: parseFloat(styles.borderTopWidth),
    };
  });
  assert(
    closeControl.visible,
    `${label}: settings modal close control is visible`,
  );
  assert(
    closeControl.hasCloseIcon,
    `${label}: settings modal close control uses a close icon`,
  );
  assert(
    closeControl.usesInlineIcon,
    `${label}: settings modal close control icon does not depend on external icon fonts`,
  );
  assert(
    Math.abs(closeControl.width - closeControl.height) <= 1,
    `${label}: settings modal close control is circular`,
  );
  assert(
    closeControl.radius >= closeControl.width / 2 - 1,
    `${label}: settings modal close control has a circle container`,
  );
  assert(
    closeControl.borderWidth >= 1,
    `${label}: settings modal close control has a visible container border`,
  );
  await page.locator(".sp-settings-close").click();
  await page.waitForFunction(() => {
    var overlay = document.querySelector(".sp-settings-overlay");
    return overlay && !overlay.classList.contains("sp-visible");
  });
  assert.strictEqual(
    posts.length,
    before,
    `${label}: closing a new card draft before choosing a type should not post`,
  );
  await page
    .locator(`.sp-main [data-pos="${pos}"].sp-empty-cell`)
    .waitFor({ state: "visible" });

  await page.locator(`.sp-main [data-pos="${pos}"]`).click();
  await page.waitForSelector(".sp-settings-overlay.sp-visible");
  await chooseCardType(page, "Subpage");
  const folderName = page.getByPlaceholder("e.g. Folder Name", { exact: true });
  if (!(await folderName.isVisible())) {
    await page.getByRole("button", { name: "Card Settings", exact: true }).click();
  }
  await folderName.fill("Local folder");
  await page.getByRole("button", { name: "Save" }).click();
  await page.locator(`.sp-main [data-pos="${pos}"][data-slot]`).waitFor();
  const slot = await page
    .locator(`.sp-main [data-pos="${pos}"]`)
    .getAttribute("data-slot");
  await waitForPost(
    posts,
    { domain: "text", name: "button_order", action: "set" },
    `${label}: saving a Subpage posts button order`,
    before,
  );
  await waitForAnyPost(
    posts,
    [
      { domain: "text", name: `button_${slot}_config`, action: "set" },
      { domain: "text", name: `Button ${slot} Config`, action: "set" },
    ],
    `${label}: saving a Subpage posts card config`,
    before,
  );
}

async function assertConnectorsManagement(page, testCase) {
  await page.getByRole("tab", { name: "System", exact: true }).click();
  await page.waitForSelector("#sp-device.sp-page.active #sp-connectors");
  const homeAssistantHeading = page
    .locator("#sp-connectors")
    .getByRole("heading", { name: "Home Assistant", exact: true });
  assert.strictEqual(await homeAssistantHeading.count(), 0,
    `${testCase.name}: retired Home Assistant connector is absent`);
  if (testCase.companionSupported) {
    assert(
      await page.locator("#sp-connectors").getByRole("heading", { name: "Companion", exact: true }).count() > 0,
      `${testCase.name}: Mac Companion remains available`,
    );
  } else {
    assert(
      await page.locator("#sp-connectors").getByRole("heading", { name: "Companion", exact: true }).count() === 0,
      `${testCase.name}: unsupported profiles hide Mac Companion setup`,
    );
  }
  assert.strictEqual(
    await page.locator("#sp-connectors .sp-card-type-source, #sp-connectors [data-card-connector]").count(),
    0,
    `${testCase.name}: connector cards do not expose card-source badges`,
  );
  await page.getByRole("tab", { name: "Layout" }).click();
  await page.waitForSelector("#sp-screen.sp-page.active");
}

async function chooseCardType(page, label) {
  const option = page.getByRole("button", { name: `${label} card type` });
  await option.waitFor({ state: "visible" });
  await option.click();
  await page.waitForSelector(".sp-settings-modal");
  assert.strictEqual(
    await page.locator("#sp-inp-type").count(),
    0,
    `${label}: selected card does not expose a card type dropdown`,
  );
}

async function assertAutomaticAppIcons(browser, testCase) {
  if (!testCase.companionSupported) return;
  for (const native of [false, true]) {
    const fixture = nativeConfigState(testCase.slug);
    fixture.document.buttons[1] = "com.apple.Safari;Safari;Auto;Auto;;;companion;;card_off_color=123ABC";
    fixture.document.buttons[2] = "com.apple.finder;Finder;Auto;Auto;;;companion;;app_shortcuts,icon_size=small";
    fixture.document.subpages[2] = "~B,1|companion,com.apple.Safari,Safari,Auto,Auto,,,,icon_size=medium";
    const context = await browser.newContext({ viewport: testCase.viewport });
    await installRoutes(context, testCase.slug, { nativeState: native ? fixture : null });
    const { COMPANION_APP_ICON_SIDE: iconSide } = loadTypeScriptModule("src/webserver/generated/companion_capabilities.ts");
    const iconBytes = Buffer.alloc(iconSide * iconSide * 3);
    for (let y = iconSide / 8; y < iconSide * 7 / 8; y++)
      for (let x = iconSide / 8; x < iconSide * 7 / 8; x++) {
        const index = y * iconSide + x;
        iconBytes.writeUInt16LE(0x07e0, index * 2);
        iconBytes[iconSide * iconSide * 2 + index] = 255;
      }
    let iconRequests = 0;
    let iconsReady = Promise.resolve();
    await context.route("**/companion/app-icon?*", async route => {
      iconRequests++;
      await iconsReady;
      return route.fulfill({
        status: 200, contentType: "application/octet-stream",
        headers: { "X-EspDesktop-Companion-Online": "true" }, body: iconBytes,
      });
    });
    const page = await context.newPage();
    await installFakeEventSource(page);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const card = slot => page.locator(`.sp-main [data-slot="${slot}"]`);
    async function assertLargeApp(slot) {
      await card(slot).locator(".sp-companion-app-icon").waitFor();
      assert.strictEqual(await card(slot).getAttribute("data-icon-size"), "large");
      assert(!(await card(slot).locator(".sp-btn-label").isVisible()), "app artwork hides its label");
    }
    try {
      await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.__eventSources?.length > 0);
      await seedNativeDocument(page, fixture);
      await page.getByRole("tab", { name: "Layout" }).click();
      await card(1).locator(".sp-companion-app-icon").waitFor();
      await card(2).locator(".sp-companion-app-icon").waitFor();
      const initialIconRequests = iconRequests;
      await assertLargeApp(1);
      await assertLargeApp(2);
      const layout = await page.waitForFunction(() => {
        const tile = document.querySelector('.sp-main [data-slot="2"]');
        const icon = tile?.querySelector(".sp-companion-app-icon");
        const badge = tile?.querySelector(".sp-subpage-badge");
        if (!icon?.naturalWidth || !badge) return null;
        const bounds = tile.getBoundingClientRect();
        const arrow = badge.getBoundingClientRect();
        const badgeStyle = getComputedStyle(badge);
        const style = getComputedStyle(tile);
        const available = Math.min(tile.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
          tile.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom));
        return { available, imageWidth: parseFloat(icon.style.width), arrowLeft: arrow.x - bounds.x,
          tileWidth: bounds.width, background: badgeStyle.backgroundColor, shadow: badgeStyle.textShadow };
      });
      const { available, imageWidth, arrowLeft, tileWidth, background, shadow } = await layout.jsonValue();
      assert.strictEqual(background, "rgba(0, 0, 0, 0)", "chevron has no background");
      assert.notStrictEqual(shadow, "none", "the chevron glyph has a shadow over artwork");
      assert(arrowLeft < tileWidth / 3, "hidden-label chevron sits on the left");
      assert(Math.abs(imageWidth * 0.75 - available) < 2, "Large artwork fills the content box");
      await page.getByRole("tab", { name: "System", exact: true }).click();
      await page.getByRole("tab", { name: "Layout", exact: true }).click();
      await card(1).locator(".sp-companion-app-icon").waitFor();
      assert.strictEqual(iconRequests, initialIconRequests, "tab navigation reuses cached images");
      await card(2).locator(".sp-subpage-badge").click();
      await page.locator(".sp-back-btn").waitFor();
      const backAppIcon = page.locator(".sp-back-btn img.sp-back-hit");
      await backAppIcon.waitFor();
      assert.strictEqual(await page.locator(".sp-back-btn").getAttribute("data-icon-size"), "large");
      assert(!(await page.locator(".sp-back-btn .sp-btn-label").isVisible()), "app Back card hides its label");
      assert(await page.locator(".sp-back-btn .sp-back-badge.mdi-chevron-left").isVisible(),
        "app Back card shows the opposite chevron to the subpage link");
      assert.strictEqual(await page.locator(".sp-clockbar-subpage-title").count(), 0,
        "app subpage identity moves from the clock bar to the return-home card");
      if (process.env.ESPDESKTOP_APP_BACK_SCREENSHOT) {
        await page.locator(".sp-screen").screenshot({ path: process.env.ESPDESKTOP_APP_BACK_SCREENSHOT });
      }
      await page.locator(".sp-back-btn .sp-back-badge").click();
      await card(2).locator(".sp-subpage-badge").waitFor();
      await card(2).locator(".sp-subpage-badge").click();
      await assertLargeApp(1);
      const requestsBeforeReload = iconRequests;
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.__eventSources?.length > 0);
      await seedNativeDocument(page, fixture);
      await page.getByRole("tab", { name: "Layout", exact: true }).click();
      await card(1).locator(".sp-companion-app-icon").waitFor();
      await card(2).locator(".sp-companion-app-icon").waitFor();
      assert.strictEqual(iconRequests, requestsBeforeReload, "browser reload reuses locally stored images");
      await page.addStyleTag({ content: ".sp-btn{--card-active-color:#ff00ff!important}" });
      await card(1).hover();
      await page.mouse.down();
      try {
        await assertPreviewOutlinePixels(page, '.sp-main > .sp-btn[data-slot="1"]:active',
          `${testCase.slug}/${native ? "native" : "legacy"}/pressed app icon`, 3);
      } finally {
        await page.mouse.up();
      }

      const empty = page.locator(".sp-main .sp-empty-cell:not(.sp-info-only-hidden)").first();
      const cell = await empty.elementHandle();
      const artwork = await card(1).locator("img.sp-companion-app-icon").elementHandle();
      const originalSource = await artwork.getAttribute("src");
      let finishIcons;
      iconsReady = new Promise(resolve => { finishIcons = resolve; });
      await empty.hover();
      await page.mouse.down();
      try {
        const refreshRequest = page.waitForRequest("**/companion/app-icon?*");
        await page.evaluate(() => {
          document.dispatchEvent(new Event("espdesktop:app-icon-cache-cleared"));
          window.__seedEspState([{ id: "switch-screen__subpage_chevron", state: "ON", value: true }]);
        });
        await refreshRequest;
        assert(await cell.evaluate(el => el.isConnected && el.matches(":hover")),
          "refresh preserves the hovered add button and its click target");
        assert(await artwork.evaluate(image => image.isConnected),
          "previous artwork stays visible while icons are requested again");
        iconBytes.writeUInt16LE(0xf800, (iconSide * (iconSide / 2) + iconSide / 2) * 2);
        finishIcons();
        await page.waitForFunction(({ image, src }) => image.isConnected && image.getAttribute("src") !== src,
          { image: artwork, src: originalSource });
      } finally {
        finishIcons();
        await page.mouse.up();
      }
      await page.locator(".sp-card-type-picker-field").waitFor();
      assert.deepStrictEqual(errors, []);
    } finally { await context.close(); }
  }
}

async function assertCardBoxSelection(page, label) {
  const selectedSlots = () => page.locator(".sp-main .sp-btn.sp-selected").evaluateAll(cards =>
    cards.map(card => Number(card.dataset.slot)));
  const box = page.locator(".sp-selection-box");
  const dragFromAbove = async (fromSlot, toSlot) => {
    // Device updates can replace the card elements. Read all bounds in one frame.
    const points = await page.waitForFunction(([fromSlot, toSlot]) => {
      const wrap = document.querySelector(".sp-wrap")?.getBoundingClientRect();
      const from = document.querySelector(`.sp-main [data-slot="${fromSlot}"]`)?.getBoundingClientRect();
      const to = document.querySelector(`.sp-main [data-slot="${toSlot}"]`)?.getBoundingClientRect();
      if (!wrap?.height || !from?.height || !to?.height) return null;
      return {
        start: [from.x + from.width * 0.75, wrap.y + 8],
        end: [to.x + to.width * 0.25, to.y + to.height * 0.4],
      };
    }, [fromSlot, toSlot]);
    const { start, end } = await points.jsonValue();
    await points.dispose();
    await page.mouse.move(...start);
    await page.mouse.down();
    await page.mouse.move(...end, { steps: 8 });
    await box.waitFor();
  };

  assert.deepStrictEqual(await selectedSlots(), [1], `${label}: starting selection`);
  await dragFromAbove(2, 1);
  assert.deepStrictEqual(await selectedSlots(), [1, 2], `${label}: cards highlight before release`);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  assert.strictEqual(await box.count(), 0);
  assert.deepStrictEqual(await selectedSlots(), [1], `${label}: Escape restores the previous selection`);

  await dragFromAbove(2, 2);
  await page.mouse.up();
  assert.deepStrictEqual(await selectedSlots(), [2], `${label}: drag replaces the previous selection`);
  await page.keyboard.down("Shift");
  await dragFromAbove(1, 1);
  await page.mouse.up();
  await page.keyboard.up("Shift");
  assert.deepStrictEqual(await selectedSlots(), [1, 2], `${label}: Shift adds to the previous selection`);

  const toggleKey = process.platform === "darwin" ? "Meta" : "Control";
  await page.keyboard.down(toggleKey);
  await dragFromAbove(1, 1);
  await page.mouse.up();
  await page.keyboard.up(toggleKey);
  assert.deepStrictEqual(await selectedSlots(), [2], `${label}: Command/Ctrl toggles cards inside the box`);

  await dragFromAbove(2, 1);
  await page.mouse.up();
  assert.deepStrictEqual(await selectedSlots(), [1, 2], `${label}: drag commits the cards within the box`);
  assert.strictEqual(await box.count(), 0);
  assert.strictEqual(await page.locator(".sp-selection-label").textContent(), "2 cards selected");

  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 1440, height: 1800 });
  try {
    const points = await page.evaluate(() => {
      const app = document.querySelector("#sp-app").getBoundingClientRect();
      const wrap = document.querySelector(".sp-wrap").getBoundingClientRect();
      const hint = document.querySelector("#sp-screen .sp-hint").getBoundingClientRect();
      const card = document.querySelector('.sp-main [data-slot="1"]').getBoundingClientRect();
      const end = [card.left + card.width / 2, card.top + card.height / 2];
      return {
        end,
        starts: {
          "left of": [app.left - 16, end[1]],
          "right of": [app.right + 16, end[1]],
          above: [app.left - 16, wrap.top - 8],
          below: [end[0], Math.max(wrap.bottom, hint.bottom) + 16],
        },
      };
    });
    for (const [edge, start] of Object.entries(points.starts)) {
      await page.mouse.move(...start);
      await page.mouse.down();
      await page.mouse.move(...points.end, { steps: 8 });
      assert.strictEqual(await box.count(), 1, `${label}: drag starts in blank space ${edge} the preview`);
      await page.keyboard.press("Escape");
      await page.mouse.up();
      assert.deepStrictEqual(await selectedSlots(), [1, 2], `${label}: Escape restores the selection after dragging from ${edge} the preview`);
    }
  } finally {
    await page.setViewportSize(viewport);
  }
}

async function assertKeyboardCardDeletion(browser, testCase) {
  for (const native of [false, true]) {
    const fixture = nativeConfigState(testCase.slug);
    const context = await browser.newContext({ viewport: testCase.viewport });
    await installRoutes(context, testCase.slug, { nativeState: native ? fixture : null, legacyTextState: {} });
    const page = await context.newPage();
    await installFakeEventSource(page);
    const card = slot => page.locator(`.sp-main [data-slot="${slot}"]`);
    try {
      await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.__eventSources?.length > 0);
      await seedNativeDocument(page, fixture);

      await card(1).locator(".sp-editable-title").click();
      const name = page.locator(".sp-card-name-input");
      await name.fill("Test");
      await name.press("End");
      await name.press("Backspace");
      assert.strictEqual(await name.inputValue(), "Tes");
      await name.press("Escape");
      assert(await card(1).isVisible());

      await page.locator(".sp-brand").click();
      await card(3).locator(".sp-subpage-badge").click();
      const back = page.locator(".sp-back-btn");
      const selectionPoint = await page.waitForFunction(() => {
        const bounds = document.querySelector(".sp-back-btn")?.getBoundingClientRect();
        return bounds?.width && bounds.height
          ? { x: bounds.width - 2, y: bounds.height / 2 }
          : null;
      });
      await back.click({ position: await selectionPoint.jsonValue() });
      const selection = page.locator(".sp-selection-label");
      assert.strictEqual(await selection.textContent(), "Back button selected");
      await page.keyboard.press("Backspace");
      assert.strictEqual(await selection.textContent(), "Back button selected");
      assert(await card(1).isVisible());
      await card(1).click({ modifiers: ["ControlOrMeta"], position: { x: 12, y: 12 } });
      await page.keyboard.press("Delete");
      await card(1).waitFor({ state: "detached" });
      assert(await back.isVisible());

      await back.locator(".sp-back-hit").click();
      await card(1).click({ position: { x: 12, y: 12 } });
      await assertCardBoxSelection(page, testCase.name);
      await page.keyboard.press("Backspace");
      await card(1).waitFor({ state: "detached" });
      await card(2).waitFor({ state: "detached" });
      assert(await card(3).isVisible());
    } finally {
      await context.close();
    }
  }
}

async function assertDuplicateSelectedCards(browser, testCase) {
  for (const native of [false, true]) {
    const fixture = nativeConfigState(testCase.slug);
    fixture.document.subpages[3] = "~B,1,2|,light.kitchen,Kitchen,Lightbulb,Lightbulb|,light.hall,Hall,Lightbulb,Lightbulb";
    const legacyTextState = {};
    const context = await browser.newContext({ viewport: testCase.viewport });
    await installRoutes(context, testCase.slug, { nativeState: native ? fixture : null, nativeV2: native, legacyTextState, homeAssistantSupport: true });
    const page = await context.newPage();
    await installFakeEventSource(page);
    const card = slot => page.locator(`.sp-main [data-slot="${slot}"]`);
    const label = `${testCase.name}/${native ? "native" : "legacy"}`;
    try {
      await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
      await seedNativeDocument(page, fixture);
      await card(3).locator(".sp-subpage-badge").click();
      await card(2).click({ position: { x: 12, y: 12 } });
      await card(1).click({ modifiers: ["ControlOrMeta"], position: { x: 12, y: 12 } });
      await card(1).click({ button: "right" });
      await page.locator(".sp-ctx-menu").getByText("Duplicate 2 Cards", { exact: true }).click();
      await card(4).waitFor();
      const cardLabel = slot => card(slot).locator(".sp-editable-title").textContent();
      assert.strictEqual(await cardLabel(3), await cardLabel(1), `${label}: first copy follows grid order`);
      assert.strictEqual(await cardLabel(4), await cardLabel(2), `${label}: second copy keeps its label`);
      assert(await page.locator(".sp-back-btn").isVisible(), `${label}: subpage keeps its Back button`);
      const saved = () => native ? fixture.document.subpages[3] : legacyTextState.subpage_3_config;
      const containsCopies = () => (saved()?.match(/light\.(kitchen|hall)/g) || []).length === 4;
      if (native) {
        await waitForNativeState(fixture, containsCopies, `${label}: save both copies`);
      } else {
        const deadline = Date.now() + 10000;
        while (!containsCopies() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 25));
        assert(containsCopies(), `${label}: saves both copies`);
      }
    } finally {
      await context.close();
    }
  }
}

async function assertContextColourPicker(browser, testCase) {
  for (const native of [false, true]) {
    const fixture = nativeConfigState(testCase.slug);
    fixture.maxRecordBodyBytes = 4096;
    fixture.document.buttons[1] += ";;;;;card_active_color=custom,card_on_color=FFFFFF";
    fixture.document.buttons[2] = COPY_SHORTCUT + ";;card_off_color=DA5125";
    const legacyTextState = {};
    const context = await browser.newContext({ viewport: testCase.viewport });
    await installRoutes(context, testCase.slug, { nativeState: native ? fixture : null, legacyTextState });
    const page = await context.newPage();
    await page.addInitScript(() => { window.__ESPDESKTOP_TEST_HOOKS__ = {}; });
    const errors = [];
    const configurationWrites = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => {
      const url = new URL(request.url());
      if ((request.method() === "POST" && url.pathname.startsWith("/text/")) ||
          (request.method() === "PUT" && url.pathname === "/api/v1/config")) configurationWrites.push(request.url());
    });
    await installFakeEventSource(page);
    const label = `${testCase.name}/${native ? "native" : "legacy"}`;
    const storedButton = slot => native ? fixture.document.buttons[slot] : legacyTextState[`button_${slot}_config`];
    const subpageChunkNames = ["subpage_3_config", "subpage_3_config_ext", ...Array.from({ length: 6 }, (_, i) => `subpage_3_config_ext_${i + 2}`)];
    const storedSubpage = () => native ? fixture.document.subpages[3] : subpageChunkNames.map(name => legacyTextState[name] || "").join("");
    const waitForSaved = async predicate => {
      const deadline = Date.now() + 10000;
      while (!predicate() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 25));
      assert(predicate(), `${label}: colour change persisted`);
    };
    const card = slot => page.locator(`.sp-main [data-slot="${slot}"]`);
    const menu = page.locator(".sp-ctx-menu");
    const openPicker = async target => {
      await target.click({ button: "right" });
      const trigger = menu.getByRole("button", { name: "Card Colour", exact: true });
      await trigger.hover();
      await menu.getByRole("group", { name: "Card colour presets", exact: true }).waitFor();
      assert.strictEqual(await trigger.getAttribute("aria-expanded"), "true");
      assert.strictEqual(await trigger.locator(".mdi-palette").count(), 1, `${label}: Card Colour uses the palette icon`);
      assert.strictEqual(await menu.locator(".sp-ctx-submenu.sp-ctx-colours").getByText(/^Card Colours?$/, { exact: true }).count(), 0,
        `${label}: the colour panel has no redundant title`);
      assert(await trigger.evaluate(async el => {
        const chevron = getComputedStyle(el, "::after");
        const palette = getComputedStyle(el.querySelector(".mdi-palette"));
        if (["none", "normal", '""'].includes(chevron.content) || chevron.fontFamily !== palette.fontFamily) return false;
        const faces = await document.fonts.load(`${chevron.fontSize} ${chevron.fontFamily}`, chevron.content.slice(1, -1));
        return faces.some(face => face.status === "loaded");
      }), `${label}: the submenu chevron uses the bundled icon font`);
      assert(await menu.locator(":scope > .sp-ctx-item").count() > 0,
        `${label}: the original menu remains alongside the palette`);
      assert.strictEqual(await page.locator(".sp-settings-overlay.sp-visible").count(), 0,
        `${label}: quick colour picker does not open card settings`);
    };
    try {
      await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.__eventSources?.length > 0);
      await seedNativeDocument(page, fixture);
      await openPicker(card(1));
      const submenu = menu.locator(".sp-ctx-submenu.sp-ctx-colours");
      const trigger = menu.getByRole("button", { name: "Card Colour", exact: true });
      let menuBounds = await menu.boundingBox();
      let paletteBounds = await submenu.boundingBox();
      assert(paletteBounds.x >= menuBounds.x + menuBounds.width - 1,
        `${label}: the palette pops out to the right when space allows`);
      await menu.getByText("Duplicate", { exact: true }).hover();
      await submenu.waitFor({ state: "hidden" });
      assert.strictEqual(await submenu.isVisible(), false, `${label}: leaving the row closes its submenu`);
      await trigger.click();
      assert(await submenu.isVisible(), `${label}: clicking also opens the submenu`);
      await trigger.focus();
      await page.keyboard.press("ArrowRight");
      assert(await submenu.locator("button").first().evaluate(el => el === document.activeElement),
        `${label}: keyboard navigation enters the palette`);
      await page.keyboard.press("ArrowLeft");
      assert.strictEqual(await submenu.isVisible(), false);
      assert(await trigger.evaluate(el => el === document.activeElement));
      await trigger.click();
      await menu.locator('[data-color="6036B2"]').click();
      await waitForSaved(() => storedButton(1)?.includes("card_off_color=6036B2"));
      assert(storedButton(1).includes("card_on_color=FFFFFF"), `${label}: separate active colour survives`);
      await openPicker(card(1));
      assert.strictEqual(await menu.locator('[data-color="6036B2"]').getAttribute("aria-pressed"), "true");
      const picker = menu.getByLabel("Choose custom colour");
      await picker.dispatchEvent("click");
      assert.strictEqual(await menu.count(), 1, `${label}: native picker stays attached after click`);
      await picker.fill("#123abc");
      await waitForSaved(() => storedButton(1)?.includes("card_off_color=123ABC"));
      await openPicker(card(1));
      assert.strictEqual(await menu.locator(".sp-card-color-custom").getAttribute("data-selected"), "true");
      if (process.env.ESPDESKTOP_CONTEXT_COLOUR_SCREENSHOT && native) {
        await page.screenshot({ path: process.env.ESPDESKTOP_CONTEXT_COLOUR_SCREENSHOT });
      }
      await menu.getByText("Reset Colour", { exact: true }).click();
      await waitForSaved(() => !storedButton(1)?.includes("card_off_color="));
      assert(storedButton(1).includes("card_on_color=FFFFFF"));

      await assertCardBoxSelection(page, label);
      await openPicker(card(1));
      assert.strictEqual(await menu.locator('.sp-card-color-preset[aria-pressed="true"]').count(), 0,
        `${label}: mixed card backgrounds leave all presets unselected`);
      await menu.locator('[data-color="64AD54"]').click();
      await waitForSaved(() => [1, 2].every(slot => storedButton(slot)?.includes("card_off_color=64AD54")));
      assert(storedButton(2).includes("shortcut.command+c"), `${label}: bulk recolour keeps card configuration`);
      await page.locator(".sp-brand").click();
      await page.locator('.sp-main [data-slot="3"] .sp-subpage-badge').click();
      await page.locator(".sp-back-btn").waitFor();
      await openPicker(card(1));
      await menu.locator('[data-color="DA5125"]').click();
      await waitForSaved(() => storedSubpage()?.includes("card_off_color=DA5125"));
      await page.locator(".sp-brand").click();
      await openPicker(page.locator(".sp-back-btn"));
      await menu.locator('[data-color="3C64DE"]').click();
      await waitForSaved(() => storedSubpage()?.includes(":3C64DE"));
      await openPicker(page.locator(".sp-back-btn"));
      await menu.getByText("Reset Colour", { exact: true }).click();
      await waitForSaved(() => !storedSubpage()?.includes(":3C64DE"));
      await page.locator(".sp-back-btn .sp-back-hit").click();
      await card(1).click({ button: "right" });
      await menu.getByText("Card Colour", { exact: true }).click();
      await page.keyboard.press("Escape");
      assert.strictEqual(await menu.count(), 0, `${label}: Escape dismisses the picker`);
      await openPicker(card(1));
      await page.locator(".sp-brand").click();
      assert.strictEqual(await menu.count(), 0, `${label}: clicking outside dismisses the picker`);
      await card(1).evaluate((el, viewport) => el.dispatchEvent(new MouseEvent("contextmenu", {
        bubbles: true, cancelable: true, clientX: viewport.width - 5, clientY: viewport.height - 5,
      })), testCase.viewport);
      await trigger.hover();
      menuBounds = await menu.boundingBox();
      paletteBounds = await submenu.boundingBox();
      assert(paletteBounds.x + paletteBounds.width <= menuBounds.x + 1,
        `${label}: the submenu flips left near the right edge`);
      assert(paletteBounds.x >= 4 && paletteBounds.y >= 4 &&
        paletteBounds.x + paletteBounds.width <= testCase.viewport.width - 4 &&
        paletteBounds.y + paletteBounds.height <= testCase.viewport.height - 4,
        `${label}: the complete palette remains within the viewport`);
      await submenu.locator('[data-color="6036B2"]').hover();
      assert(await submenu.isVisible(), `${label}: moving across to the palette keeps it open`);
      await page.keyboard.press("Escape");
      const chunkCount = readManifest().devices[testCase.slug].firmware.package.subpageConfigChunks || 8;
      const subpageByteLimit = native ? fixture.maxRecordBodyBytes - 1 : chunkCount * 255;
      const subpageLimits = await page.evaluate(({ byteLimit, native }) => {
        const codec = window.__ESPDESKTOP_TEST_HOOKS__.config;
        return ["card", "back", "both"].flatMap(target => [0, 1].map(overflow => {
          const original = codec.parseSubpageConfig("~B,1|,light.kitchen,Capacity,Lightbulb,Lightbulb");
          codec.buildSubpageGrid(original);
          const proposed = { ...original, buttons: original.buttons.map(button => ({ ...button, label: "" })) };
          if (target !== "back") proposed.buttons[0].options = "card_off_color=6036B2";
          if (target !== "card") proposed.backColor = "6036B2";
          proposed.order = codec.serializeSubpageGrid(proposed);
          const labelBytes = byteLimit + overflow - new TextEncoder().encode(codec.serializeSubpageConfig(proposed)).length;
          proposed.buttons[0].label = native
            ? "é".repeat(Math.floor(labelBytes / 2)) + "L".repeat(labelBytes % 2)
            : "L".repeat(labelBytes);
          original.buttons[0].label = proposed.buttons[0].label;
          return { target, overflow, before: codec.serializeSubpageConfig(original), after: codec.serializeSubpageConfig(proposed) };
        }));
      }, { byteLimit: subpageByteLimit, native });
      async function seedSubpage(full) {
        await page.evaluate(({ full, chunkCount, names, native }) => {
          const chunks = native ? [full] : window.__ESPDESKTOP_TEST_HOOKS__.config.splitSubpageConfigChunks(full, chunkCount, 255);
          window.__seedEspState(names.map((name, index) => ({ id: "text-" + name, state: chunks[index] || "" })));
        }, { full, chunkCount, names: subpageChunkNames, native });
      }
      await seedSubpage(storedSubpage());
      for (const limit of subpageLimits) {
        assert(Buffer.byteLength(limit.before) <= subpageByteLimit);
        assert.strictEqual(Buffer.byteLength(limit.after), subpageByteLimit + limit.overflow);
        fixture.document.subpages[3] = limit.before;
        await seedSubpage(limit.before);
        await page.locator('.sp-main [data-slot="3"] .sp-subpage-badge').click();
        const back = page.locator(".sp-back-btn");
        await back.waitFor();
        if (limit.target === "both") {
          const bounds = await back.boundingBox();
          await back.click({ position: { x: bounds.width - 12, y: 12 } });
          await card(1).click({ modifiers: ["ControlOrMeta"] });
        }
        const originals = await Promise.all([back, card(1)].map(el => el.evaluate(el => el.style.backgroundColor)));
        const writesBefore = configurationWrites.length;
        await openPicker(limit.target === "back" ? back : card(1));
        await menu.locator('[data-color="6036B2"]').click();
        if (!limit.overflow) {
          await waitForSaved(() => storedSubpage() === limit.after);
          // Acknowledge the saved chunks before seeding the next device state.
          await seedSubpage(limit.after);
        } else {
          await page.getByText("Subpage is too large to save. Shorten labels or entity IDs.", { exact: true })
            .waitFor({ state: "visible", timeout: 2000 });
          await page.waitForTimeout(500);
          assert.strictEqual(configurationWrites.length, writesBefore, `${label}: oversized ${limit.target} subpage recolouring sends no write`);
          assert.deepStrictEqual(await Promise.all([back, card(1)].map(el => el.evaluate(el => el.style.backgroundColor))), originals,
            `${label}: oversized ${limit.target} subpage recolouring leaves card and Back colours unchanged`);
          await openPicker(limit.target === "back" ? back : card(1));
          assert.strictEqual(await menu.locator('[data-color="6036B2"]').getAttribute("aria-pressed"), "false",
            `${label}: rejected subpage colours do not change local settings`);
          await page.keyboard.press("Escape");
        }
        await page.locator(".sp-brand").click();
        await page.locator(".sp-back-btn .sp-back-hit").click();
      }
      const buttonByteLimit = native ? fixture.maxRecordBodyBytes - 1 : 255;
      const limitConfigs = await page.evaluate(byteLimit => {
        const codec = window.__ESPDESKTOP_TEST_HOOKS__.config;
        return [byteLimit, byteLimit + 1].map(length => {
          const button = codec.parseButtonConfig("light.kitchen;Large;Lightbulb;Lightbulb");
          button.options = "card_off_color=6036B2";
          const labelBytes = length - new TextEncoder().encode(codec.serializeButtonConfig({ ...button, label: "" })).length;
          button.label = "é".repeat(Math.floor(labelBytes / 2)) + "L".repeat(labelBytes % 2);
          return {
            before: codec.serializeButtonConfig({ ...button, options: "" }),
            after: codec.serializeButtonConfig(button),
          };
        });
      }, buttonByteLimit);
      assert.strictEqual(Buffer.byteLength(limitConfigs[0].after), buttonByteLimit);
      assert.strictEqual(Buffer.byteLength(limitConfigs[1].after), buttonByteLimit + 1);
      for (const [index, limitConfig] of limitConfigs.entries()) {
        fixture.document.buttons[1] = limitConfig.before;
        await seedNativeDocument(page, fixture);
        await page.locator(".sp-brand").click();
        const originalBackground = await card(1).evaluate(el => el.style.backgroundColor);
        const writesBefore = configurationWrites.length;
        await openPicker(card(1));
        await menu.locator('[data-color="6036B2"]').click();
        if (index === 0) {
          await waitForSaved(() => storedButton(1) === limitConfig.after);
        } else {
          await page.getByText("Card settings are too large to save. Shorten confirmation text, labels, or entity IDs.", { exact: true })
            .waitFor({ state: "visible", timeout: 2000 });
          // Allow the normal save debounce to pass before asserting no request was queued.
          await page.waitForTimeout(500);
          assert.strictEqual(configurationWrites.length, writesBefore, `${label}: an oversized colour change sends no write`);
          assert.strictEqual(await card(1).evaluate(el => el.style.backgroundColor), originalBackground,
            `${label}: a rejected colour does not change the preview`);
          await openPicker(card(1));
          assert.strictEqual(await menu.locator('[data-color="6036B2"]').getAttribute("aria-pressed"), "false",
            `${label}: a rejected colour does not change local card settings`);
          await page.keyboard.press("Escape");
        }
      }
      // The first selected card fits; the later card would exceed the limit.
      fixture.document.buttons[1] = BUTTON_FIXTURES[0];
      fixture.document.buttons[2] = limitConfigs[1].before;
      await seedNativeDocument(page, fixture);
      await page.locator(".sp-brand").click();
      await card(1).click({ position: { x: 12, y: 12 } });
      await card(2).click({ modifiers: ["ControlOrMeta"] });
      const originalBackgrounds = await Promise.all([1, 2].map(slot => card(slot).evaluate(el => el.style.backgroundColor)));
      const writesBeforeBulk = configurationWrites.length;
      await openPicker(card(1));
      await menu.locator('[data-color="6036B2"]').click();
      await page.getByText("Card settings are too large to save. Shorten confirmation text, labels, or entity IDs.", { exact: true })
        .waitFor({ state: "visible", timeout: 2000 });
      await page.waitForTimeout(500);
      assert.strictEqual(configurationWrites.length, writesBeforeBulk, `${label}: oversized bulk recolouring sends no partial write`);
      assert.deepStrictEqual(await Promise.all([1, 2].map(slot => card(slot).evaluate(el => el.style.backgroundColor))), originalBackgrounds,
        `${label}: oversized bulk recolouring leaves every selected card unchanged`);
      await page.locator(".sp-brand").click();
      for (const type of ["image"]) {
        await page.evaluate(type => window.__seedEspState([
          { id: "text-button_1_config", state: `camera.garden;Fixed Background;Auto;Auto;;;${type}` },
        ]), type);
        await card(1).click({ button: "right" });
        assert.strictEqual(await menu.getByText("Card Colour", { exact: true }).count(), 0,
          `${label}: ${type} keeps its fixed background`);
        await page.keyboard.press("Escape");
      }
      if (native) {
        fixture.document.buttons[1] = BUTTON_FIXTURES[0];
        fixture.document.buttons[2] = COPY_SHORTCUT;
        await seedNativeDocument(page, fixture);
        await page.locator(".sp-brand").click();
        let rejectAfter = 0;
        await page.route("**/api/v1/config{,/**}", async route => {
          if (route.request().method() !== "PUT") return route.fallback();
          if (rejectAfter-- <= 0) return route.fulfill({ status: 409, body: "generation conflict" });
          return route.fallback();
        });
        const failedMessage = "Could not save the colour. Reload the configuration and try again.";
        const beforeFailure = await card(1).evaluate(el => el.style.backgroundColor);
        await openPicker(card(1));
        await menu.locator('[data-color="6036B2"]').click();
        await page.getByText(failedMessage, { exact: true }).waitFor();
        assert.strictEqual(await card(1).evaluate(el => el.style.backgroundColor), beforeFailure,
          `${label}: a native conflict restores the original preview`);
        assert(!fixture.document.buttons[1].includes("card_off_color=6036B2"));
        await page.locator(".sp-brand").click();
        await card(1).click({ position: { x: 12, y: 12 } });
        await card(2).click({ modifiers: ["ControlOrMeta"] });
        const secondBackground = await card(2).evaluate(el => el.style.backgroundColor);
        rejectAfter = 1;
        await openPicker(card(1));
        await menu.locator('[data-color="6036B2"]').click();
        await page.getByText("Some colours saved. Reload the configuration before retrying the remaining cards.", { exact: true }).waitFor();
        assert(fixture.document.buttons[1].includes("card_off_color=6036B2"));
        assert(!fixture.document.buttons[2].includes("card_off_color=6036B2"));
        assert.strictEqual(await card(2).evaluate(el => el.style.backgroundColor), secondBackground,
          `${label}: a failed later save retains only confirmed colours`);
        await page.locator(".sp-brand").click();
        await page.locator('.sp-main [data-slot="3"] .sp-subpage-badge').click();
        const backBefore = await page.locator(".sp-back-btn").evaluate(el => el.style.backgroundColor);
        const savedSubpage = fixture.document.subpages[3];
        await openPicker(page.locator(".sp-back-btn"));
        await menu.locator('[data-color="6036B2"]').click();
        await page.getByText(failedMessage, { exact: true }).waitFor();
        assert.strictEqual(await page.locator(".sp-back-btn").evaluate(el => el.style.backgroundColor), backBefore,
          `${label}: a failed Back colour restores the subpage preview`);
        assert.strictEqual(fixture.document.subpages[3], savedSubpage);
        // A 202 has durable native data but no compatible older-firmware copy.
        // Keep the saved colour and the controller's downgrade warning.
        await page.route("**/api/v1/config{,/**}", async route => {
          if (route.request().method() !== "PUT") return route.fallback();
          fixture.document = decodePanelConfig(new Uint8Array(route.request().postDataBuffer()));
          fixture.generation++;
          await route.fulfill({ status: 202, body: "legacy mirror unavailable" });
        });
        await openPicker(page.locator(".sp-back-btn"));
        await menu.locator('[data-color="6036B2"]').click();
        await page.getByText("The configuration saved, but the copy for older firmware could not be confirmed. Do not downgrade this panel yet.", { exact: true }).waitFor();
        assert(fixture.document.subpages[3].includes(":6036B2"));
        await openPicker(page.locator(".sp-back-btn"));
        assert.strictEqual(await menu.locator('[data-color="6036B2"]').getAttribute("aria-pressed"), "true",
          `${label}: durable native saves retain their colour when the legacy mirror cannot fit`);
        await page.keyboard.press("Escape");

      }
      assert.deepStrictEqual(errors, [], `${label}: colour menu has no browser errors`);
    } catch (error) {
      console.error(`${label}: browser errors`, errors);
      throw error;
    } finally { await context.close(); }
  }
}

async function assertCardActiveColourControls(page, posts, label) {
  await page.getByRole("tab", { name: "Layout" }).click();
  const card = page.locator('.sp-main [data-slot="1"]');
  await card.click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("button", { name: "Background", exact: true }).click();
  const controls = page.locator(".sp-card-color-editor");
  const tabs = controls.getByRole("group", { name: "Active state colour", exact: true });
  const background = controls.getByRole("group", { name: "Card colour presets", exact: true });
  const active = controls.getByRole("group", { name: "Active state colour presets", exact: true });
  assert.deepStrictEqual(await tabs.locator("button").allTextContents(), ["Matching", "Global", "Custom"]);
  assert.strictEqual(await active.isVisible(), false, `${label}: Matching hides the active picker`);
  const before = posts.length;
  await background.locator('[data-color="6036B2"]').click();
  assert.strictEqual(await card.evaluate(el => el.style.getPropertyValue("--card-active-color")), "#A086D1");
  await tabs.getByRole("button", { name: "Global", exact: true }).click();
  assert.strictEqual(await active.isVisible(), false, `${label}: Global hides the active picker`);
  const themePicker = page.locator('#sp-set-on-color input[type="color"]');
  const themeColor = (await themePicker.inputValue()).slice(1).toUpperCase();
  assert.strictEqual(await card.evaluate(el => el.style.getPropertyValue("--card-active-color")), "#" + themeColor);
  await tabs.getByRole("button", { name: "Custom", exact: true }).click();
  assert(await active.isVisible(), `${label}: Custom shows another picker`);
  assert.strictEqual(await active.locator('[data-color="A086D1"]').getAttribute("aria-pressed"), "true",
    `${label}: entering Custom from Global starts with Matching's shade selected`);
  await background.locator('[data-color="64AD54"]').click();
  assert.strictEqual(await card.evaluate(el => el.style.getPropertyValue("--card-active-color")), "#A2CE98",
    `${label}: Custom follows the background until an alternative is chosen`);
  assert.strictEqual(await active.locator('[data-color="A2CE98"]').getAttribute("aria-pressed"), "true");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForSelector(".sp-settings-overlay.sp-visible", { state: "hidden" });
  await card.click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("button", { name: "Background", exact: true }).click();
  await background.locator('[data-color="6036B2"]').click();
  assert.strictEqual(await active.locator('[data-color="A086D1"]').getAttribute("aria-pressed"), "true",
    `${label}: automatic matching survives saving and reopening Custom`);
  const afterDefaultSave = posts.length;
  const backgroundPresets = await background.locator("button[data-color]").evaluateAll(buttons => buttons.map(button => button.dataset.color));
  const activePresets = await active.locator("button[data-color]").evaluateAll(buttons => buttons.map(button => button.dataset.color));
  assert.deepStrictEqual(activePresets, backgroundPresets.map(activeCardColor),
    `${label}: active presets use Matching's shades`);
  await active.locator('[data-color="FFBA66"]').click();
  assert.strictEqual(await card.evaluate(el => el.style.getPropertyValue("--card-active-color")), "#FFBA66",
    `${label}: selecting a matching swatch uses its displayed colour`);
  assert.strictEqual(await active.locator('[data-color="FFBA66"]').getAttribute("aria-pressed"), "true");
  assert.strictEqual(await active.locator(".sp-card-color-custom").getAttribute("data-selected"), "false");
  await active.locator('input[type="color"]').fill("#ffffff");
  assert.strictEqual(await card.evaluate(el => el.style.getPropertyValue("--card-active-color")), "#FFFFFF");
  const customSwatch = active.locator(".sp-card-color-custom");
  assert.strictEqual(await customSwatch.evaluate(el => getComputedStyle(el).borderTopStyle), "solid",
    `${label}: a picked custom colour has no dotted border`);
  await active.locator('[data-color="FFBA66"]').click();
  assert.strictEqual(await customSwatch.getAttribute("data-selected"), "false");
  assert.strictEqual(await customSwatch.evaluate(el => getComputedStyle(el).backgroundColor), "rgb(255, 255, 255)",
    `${label}: picking a preset retains the custom swatch's colour`);
  assert.strictEqual(await active.locator('input[type="color"]').inputValue(), "#ffffff");
  assert.strictEqual(await customSwatch.evaluate(el => getComputedStyle(el).borderTopStyle), "solid");
  await active.locator('input[type="color"]').dispatchEvent("click");
  assert.strictEqual(await card.evaluate(el => el.style.getPropertyValue("--card-active-color")), "#FFFFFF",
    `${label}: the retained custom colour can be selected again`);
  await background.locator('[data-color="212121"]').click();
  assert.strictEqual(await card.evaluate(el => el.style.getPropertyValue("--card-active-color")), "#FFFFFF",
    `${label}: changing the background retains a separate active colour`);
  await tabs.getByRole("button", { name: "Matching", exact: true }).click();
  await tabs.getByRole("button", { name: "Custom", exact: true }).click();
  assert.strictEqual(await active.locator('input[type="color"]').inputValue(), "#ffffff");
  assert(posts.length > before, `${label}: saving the matching default persists the draft`);
  assert.strictEqual(posts.length, afterDefaultSave, `${label}: colour edits stay in the draft until Save`);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForSelector(".sp-settings-overlay.sp-visible", { state: "hidden" });
  await card.click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("button", { name: "Background", exact: true }).click();
  assert.strictEqual(await tabs.getByRole("button", { name: "Custom", exact: true }).getAttribute("aria-pressed"), "true");
  assert.strictEqual(await active.locator('input[type="color"]').inputValue(), "#ffffff");
  if (process.env.ESPDESKTOP_ACTIVE_COLOUR_SCREENSHOT) {
    await page.screenshot({ path: process.env.ESPDESKTOP_ACTIVE_COLOUR_SCREENSHOT, fullPage: true });
  }
  await page.getByRole("button", { name: "Reset colours to defaults", exact: true }).click();
  assert.strictEqual(await active.isVisible(), false);
  assert.strictEqual(await tabs.getByRole("button", { name: "Matching", exact: true }).getAttribute("aria-pressed"), "true");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForSelector(".sp-settings-overlay.sp-visible", { state: "hidden" });
}

async function assertSliderActiveColours(page, label) {
  const sliders = [
    ["companion_input_volume", "media.input_volume", "Audio Input", "Microphone", "64AD54"],
    ["companion_output_volume", "media.output_volume", "Audio Output", "Volume High", "429471"],
    ["companion_app_volume", "app.volume.com.spotify.client", "Spotify", "Volume High", "6633B9"],
    ["slider", "obs.level.69da3f8f-7f62-4abe-a594-4e40dd579858", "OBS Mic", "Microphone", "FFFFFF"],
  ];
  const matchingFills = ["#A2CE98", "#8EBFAA", "#A385D5", "#BFBFBF"];
  const offColours = ["rgb(100, 173, 84)", "rgb(66, 148, 113)", "rgb(102, 51, 185)", "rgb(255, 255, 255)"];
  for (const theme of ["Dark", "Light"]) {
    for (const mode of ["matching", "theme", "custom"]) for (const renderWhileHidden of [false, true]) {
      const events = [
        { id: "text-button_on_color", state: "FFFFFF" },
        { id: "select-screen__theme_mode", state: theme, value: theme },
        ...sliders.map(([type, entity, name, icon, colour], index) => ({
          id: `text-button_${index + 1}_config`,
          state: `${entity};${name};${icon};Auto;;;${type};;card_off_color=${colour},card_active_color=${mode},card_on_color=F5F5F5`,
        })),
        { id: "text-button_order", state: "1,2,3,4" },
      ];
      if (renderWhileHidden) {
        await page.getByRole("tab", { name: "Screen", exact: true }).click();
        assert.strictEqual(await page.locator("#sp-screen").isVisible(), false);
      }
      await page.evaluate(events => window.__seedEspState(events), events);
      await page.getByRole("tab", { name: "Layout" }).click();
      const cards = page.locator(".sp-main > .sp-btn");
      await cards.last().locator(".sp-slider-fill").waitFor({ state: "visible" });
      const rendered = await cards.evaluateAll(cards => cards.map(card => ({
        slot: card.dataset.slot,
        background: getComputedStyle(card).backgroundColor,
        fill: card.style.getPropertyValue("--card-slider-fill-color"),
        active: card.style.getPropertyValue("--card-active-color"),
        fillBottom: card.querySelector(".sp-slider-fill").getBoundingClientRect().bottom,
        trackBottom: card.querySelector(".sp-slider-track").getBoundingClientRect().bottom,
        texts: Array.from(card.querySelectorAll(".sp-btn-icon,.sp-btn-label")).map(label => ({
          gradient: label.style.backgroundImage,
          clip: getComputedStyle(label).backgroundClip,
        })),
      })));
      assert.deepEqual(rendered.map(card => card.slot), ["1", "2", "3", "4"],
        `${label}: expected four mock sliders, got slots ${rendered.map(card => card.slot).join(",")}`);
      for (const [index, card] of rendered.entries()) {
        const name = `${label}: ${theme}/${sliders[index][2]}/${mode}`;
        assert.equal(card.background, offColours[index], name + " uses its off-state colour");
        assert.equal(card.fill, mode === "matching" ? matchingFills[index] : mode === "theme" ? "#FFFFFF" : "#F5F5F5", name + " fill colour");
        assert.equal(card.fill, card.active, name + " uses its on-state colour");
        assert(Math.abs(card.fillBottom - card.trackBottom) < .1, name + " fill grows from the bottom");
        if (mode !== "matching" ? index < sliders.length - 1 : index === 0) {
          assert(card.texts.every(text => text.clip === "text" && text.gradient.includes("rgb(33, 33, 33)")),
            name + " text contrasts with the pale fill");
          assert(card.texts.every(text => text.gradient.startsWith("linear-gradient(rgb(255, 255, 255)")),
            name + " text contrast follows the fill direction");
        }
      }
      if (mode === "matching" && theme === "Dark" && !renderWhileHidden && process.env.ESPDESKTOP_SLIDER_COLOUR_SCREENSHOT) {
        await page.screenshot({ path: process.env.ESPDESKTOP_SLIDER_COLOUR_SCREENSHOT, fullPage: true });
      }
    }
  }
}

async function assertCameraRefreshSettings(page, posts, label) {
  await page.getByRole("tab", { name: "Layout" }).click();
  const before = posts.length;
  await page.locator(".sp-empty-cell:not(.sp-info-only-hidden)").first().click();
  await page.waitForSelector(".sp-settings-overlay.sp-visible");
  assert.strictEqual(await page.getByRole("button", { name: "Camera Card card type", exact: true }).count(), 0,
    `${label}: retired camera cards must not appear in the picker`);
  assert.strictEqual(posts.length, before, `${label}: checking retired picker entries must not save`);
  await page.locator(".sp-settings-close").click();
  await page.waitForFunction(() => !document.querySelector(".sp-settings-overlay").classList.contains("sp-visible"));
}

function postRecord(requestUrl) {
  const url = new URL(requestUrl);
  const parts = url.pathname
    .split("/")
    .filter(Boolean)
    .map((part) => decodeURIComponent(part));
  return {
    time: Date.now(),
    domain: parts[0] || "",
    name: parts[1] || "",
    action: parts.slice(2).join("/"),
    value: url.searchParams.get("value"),
    option: url.searchParams.get("option"),
    path: decodeURIComponent(url.pathname) + url.search,
  };
}

function postMatches(post, expected) {
  return Object.keys(expected).every((key) => post[key] === expected[key]);
}

async function waitForPost(posts, expected, label, startIndex = 0) {
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    if (posts.slice(startIndex).some((post) => postMatches(post, expected)))
      return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(
    `${label}: expected POST ${JSON.stringify(expected)}, got ${JSON.stringify(posts.slice(startIndex), null, 2)}`,
  );
}

async function waitForAnyPost(posts, expectedList, label, startIndex = 0) {
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    if (
      posts
        .slice(startIndex)
        .some((post) =>
          expectedList.some((expected) => postMatches(post, expected)),
        )
    )
      return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(
    `${label}: expected one of ${JSON.stringify(expectedList)}, got ${JSON.stringify(posts.slice(startIndex), null, 2)}`,
  );
}

function backupButtons(count) {
  const buttons = Array.from({ length: count }, () => ({}));
  buttons[0] = {
    entity: "light.kitchen",
    label: "Kitchen",
    icon: "Lightbulb",
    icon_on: "Lightbulb",
  };
  buttons[1] = {
    entity: "sensor.energy",
    label: "Energy",
    icon: "Gauge",
    sensor: "sensor.energy",
    unit: "W",
    type: "sensor",
    precision: "0",
  };
  buttons[2] = { label: "Rooms", icon: "Home", type: "subpage" };
  buttons[3] = {
    entity: "media_player.living",
    label: "Media",
    type: "media",
    sensor: "play_pause",
  };
  return buttons;
}

function backupFixture(device, slots, nativeProfile = null) {
  const backup = {
    version: 2,
    format: "espdesktop.backup",
    device,
    source: { device, slots },
    exported_at: "2026-05-24T12:00:00.000Z",
    button_order: "1,2,3w,4",
    button_on_color: "AA5500",
    button_off_color: "101010",
    sensor_card_color: "202020",
    buttons: backupButtons(slots),
    subpages: {
      3: "~B,1,2,6,5,3,4,7|,switch.office_filament_heater_893b,Heater,Movie Roll,,sensor.office_filament_heater_sensor_humidity,%25,,confirm_off%2Cconfirm_on|,switch.office_3d_printer_power,Printer,Printer 3D,,sensor.centauri_carbon_percent_complete_helper,%25|,switch.battery_charger,Battery,Battery 30%25,Battery Charging|H,climate.central_heating,Heating|C,cover.office_blind,Blind,Blinds Open,Blinds,modal,,,cover_tabs=controls%257Cposition%257Ctilt|Y,alarm_control_panel.alarmo,Alarm,Security|H,climate.office_air_conditioner,Aircon",
    },
    settings: {
      indoor_temp_enable: true,
      outdoor_temp_enable: false,
      indoor_temp_entity: "sensor.indoor_temperature",
      outdoor_temp_entity: "sensor.outdoor_temperature",
      temperature_unit: "°C",
      clock_bar: true,
      clock_bar_time: true,
      network_status_icon: true,
      temperature_degree_symbol: true,
      timezone: "Europe/London (GMT+0)",
      language: "en",
      clock_format: "24h",
      ntp_server_1: "pool.ntp.org",
      ntp_server_2: "time.nist.gov",
      ntp_server_3: "time.cloudflare.com",
      screensaver_mode: "timer",
      presence_sensor_entity: "binary_sensor.office_presence",
      cover_art_screensaver: true,
      cover_art_source: "Mac Companion",
      cover_art_delay: 30,
      cover_art_track_overlay_duration: 10,
      media_player_sleep_prevention: true,
      home_assistant_artwork_protocol: "https",
      home_assistant_artwork_port: 9443,
      firmware_auto_update: false,
      firmware_update_frequency: "Weekly",
      screensaver_action: "dim",
      clock_brightness_day: 44,
      clock_brightness_night: 22,
      screensaver_dimmed_brightness: 15,
      screensaver_dimmed_brightness_day: 30,
      screensaver_dimmed_brightness_night: 5,
      screensaver_timeout: 60,
      home_screen_timeout: 120,
      screen_rotation: "90",
    },
    screen: {
      brightness_day: 88,
      brightness_night: 55,
      brightness_mode: "fixed_times",
      manual_brightness: 62,
      schedule_enabled: true,
      schedule_sensor_activation: "on",
      schedule_sensor_entity: "binary_sensor.night_schedule",
      schedule_on_hour: 7,
      schedule_off_hour: 22,
      schedule_mode: "clock",
      schedule_wake_timeout: 30,
      schedule_wake_brightness: 70,
      schedule_dimmed_brightness: 12,
      schedule_clock_brightness: 40,
    },
  };
  if (nativeProfile) {
    backup.native_config = createPanelConfigBackupPayload(
      encodePanelConfig({
        deviceProfile: nativeProfile,
        buttons: { 1: "light.kitchen;Kitchen;Lightbulb;Lightbulb" },
        subpages: {},
        settings: { button_order: "1,2,3w,4", button_on_color: "AA5500" },
      }),
    );
  }
  return backup;
}

function writeJsonFixture(name, value) {
  fs.mkdirSync(FAILURE_DIR, { recursive: true });
  const file = path.join(
    os.tmpdir(),
    `${name}-${process.pid}-${Date.now()}.json`,
  );
  fs.writeFileSync(
    file,
    typeof value === "string" ? value : JSON.stringify(value, null, 2),
  );
  return file;
}

async function openBackupControls(page) {
  await page.getByRole("tab", { name: "System" }).click();
  await page.waitForSelector("#sp-device.sp-page.active");
  if (!(await page.getByRole("button", { name: "Import" }).isVisible())) {
    await page.getByText("Backup", { exact: true }).click();
  }
  await page
    .getByRole("button", { name: "Import" })
    .waitFor({ state: "visible" });
}

async function importBackup(page, data, name) {
  const file = writeJsonFixture(name, data);
  // An earlier export or import can leave a success banner visible. Waiters
  // below must observe this import's completion rather than the previous one.
  await page.locator(".sp-banner").evaluate(node => node.classList.remove("sp-success"));
  await openBackupControls(page);
  const chooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import" }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles(file);
}

async function startBannerCapture(page) {
  await page.evaluate(() => {
    window.__bannerMessages = [];
    if (!window.__bannerTextCaptureInstalled) {
      var descriptor = Object.getOwnPropertyDescriptor(
        Node.prototype,
        "textContent",
      );
      if (descriptor && descriptor.set && descriptor.get) {
        Object.defineProperty(Node.prototype, "textContent", {
          get: function () {
            return descriptor.get.call(this);
          },
          set: function (value) {
            if (this.classList && this.classList.contains("sp-banner")) {
              window.__bannerMessages = window.__bannerMessages || [];
              window.__bannerMessages.push({
                className: this.className || "",
                text: String(value || ""),
              });
            }
            return descriptor.set.call(this, value);
          },
          configurable: true,
        });
        window.__bannerTextCaptureInstalled = true;
      }
    }
    if (window.__bannerObserver) window.__bannerObserver.disconnect();
    var banner = document.querySelector(".sp-banner");
    if (!banner) return;
    function record() {
      window.__bannerMessages.push({
        className: banner.className,
        text: banner.textContent || "",
      });
    }
    window.__bannerObserver = new MutationObserver(record);
    window.__bannerObserver.observe(banner, {
      attributes: true,
      childList: true,
      subtree: true,
    });
    record();
  });
}

async function assertBackupImportSmoke(page, posts, testCase) {
  const before = posts.length;
  await importBackup(
    page,
    backupFixture(testCase.slug, testCase.slots),
    "same-device-backup",
  );
  await page.locator(".sp-banner").filter({ hasText: "Configuration imported successfully" }).waitFor({ timeout: 30000 });
  assert(
    (await page.locator(".sp-banner").textContent()).includes(
      "Configuration imported successfully",
    ),
    "same-device import succeeds",
  );
  assert(!posts.slice(before).some(post => /cover_art|track_overlay_duration|media_player_sleep_prevention/.test(post.name)),
    "restoring an older backup ignores retired cover art settings");
  await waitForPost(
    posts,
    { domain: "text", name: "button_on_color", action: "set", value: "AA5500" },
    "backup color import",
    before,
  );
  await waitForPost(
    posts,
    { domain: "text", name: "button_3_config", action: "set" },
    "backup subpage button config",
    before,
  );
  await waitForPost(
    posts,
    { domain: "text", name: "Subpage 3 Config", action: "set" },
    "backup subpage config",
    before,
  );
  await waitForPost(
    posts,
    { domain: "text", name: "Subpage 3 Config Ext", action: "set" },
    "backup subpage config extension",
    before,
  );
  await waitForPost(
    posts,
    {
      domain: "select",
      name: "screen__timezone",
      action: "set",
      option: "Europe/London (GMT+0)",
    },
    "backup timezone import",
    before,
  );
  await waitForPost(
    posts,
    { domain: "select", name: "screen__language", action: "set", option: "en" },
    "backup language import",
    before,
  );
  await waitForPost(
    posts,
    { domain: "switch", name: "screen__clock_bar_time", action: "turn_on" },
    "backup clock bar time reset",
    before,
  );
  const screensaverImportPosts = [
    [
      { domain: "text", name: "screensaver_mode", action: "set", value: "timer" },
      "backup screensaver mode import",
    ],
    [
      {
        domain: "switch",
        name: "firmware__auto_update",
        action: "turn_off",
      },
      "backup firmware auto-update import",
    ],
    [
      {
        domain: "select",
        name: "firmware__update_frequency",
        action: "set",
        option: "Weekly",
      },
      "backup firmware update frequency import",
    ],
    [
      {
        domain: "select",
        name: "screen_saver__action",
        action: "set",
        option: "Screen Dimmed",
      },
      "backup screensaver action import",
    ],
    [
      { domain: "switch", name: "screen_saver__clock", action: "turn_off" },
      "backup clock screensaver switch import",
    ],
    [
      {
        domain: "number",
        name: "screen_saver__dimmed_brightness",
        action: "set",
        value: "15",
      },
      "backup dimmed screensaver brightness import",
    ],
    [
      {
        domain: "number",
        name: "screen_saver__daytime_dimmed_brightness",
        action: "set",
        value: "30",
      },
      "backup daytime dimmed screensaver brightness import",
    ],
    [
      {
        domain: "number",
        name: "screen_saver__nighttime_dimmed_brightness",
        action: "set",
        value: "5",
      },
      "backup nighttime dimmed screensaver brightness import",
    ],
    [
      { domain: "number", name: "screensaver_timeout", action: "set", value: "60" },
      "backup screensaver timeout import",
    ],
  ];
  for (const [expected, label] of screensaverImportPosts) {
    await waitForPost(posts, expected, label, before);
  }
  await waitForPost(
    posts,
    {
      domain: "number",
      name: "Screen: Daytime Brightness",
      action: "set",
      value: "88",
    },
    "backup brightness import",
    before,
  );
  await waitForPost(
    posts,
    { domain: "select", name: "screen__rotation", action: "set",
      option: testCase.slug === "guition-esp32-s3-4848s040" ? "180" : "90" },
    "backup rotation import",
    before,
  );
  const importPosts = posts.slice(before);
  assert(!importPosts.some(post => /home_screen_timeout|Home Screen Timeout/.test(post.name)),
    "restore ignores the retired home screen timeout");
  assert(!importPosts.some(post => /home_assistant_artwork|presence_sensor|screen_schedule_sensor/.test(post.name)),
    "restore skips retired Home Assistant settings");
  assert(
    importPosts.length >= 3 && importPosts[1].time - importPosts[0].time >= 40,
    `backup import posts should be throttled for device stability: ${JSON.stringify(importPosts.slice(0, 3), null, 2)}`,
  );

  await importBackup(page, "{", "invalid-backup");
  await page.waitForSelector(".sp-banner.sp-error");
  assert(
    (await page.locator(".sp-banner").textContent()).includes(
      "could not parse JSON",
    ),
    "invalid JSON shows an error",
  );

  await startBannerCapture(page);
  await importBackup(
    page,
    backupFixture("different-panel", 3),
    "cross-device-backup",
  );
  await page.locator(".sp-banner").filter({ hasText: "Configuration imported successfully" }).waitFor({ timeout: 30000 });
  const warnings = await page.evaluate(() => window.__bannerMessages || []);
  assert(
    warnings.some(
      (entry) =>
        entry.className.includes("sp-warning") &&
        (entry.text.includes("different panel") ||
          entry.text.includes("slots")),
    ),
    `cross-device import shows an adaptation warning: ${JSON.stringify(warnings)}`,
  );

  if (testCase.slug === "guition-esp32-p4-jc8012p4a1") {
    const expectedNativeWarning =
      "This backup was taken from guition-esp32-p4-jc8012p4a1-v2; this device is guition-esp32-p4-jc8012p4a1. Layout will be restored, but the native configuration will be skipped.";
    const expectedSlotWarning = "Backup has 19 slots, current config has 20 - adapting";
    await startBannerCapture(page);
    await page.evaluate(() => {
      window.__bannerMessages = [];
    });
    await importBackup(
      page,
      backupFixture(
        "guition-esp32-p4-jc8012p4a1-v2",
        testCase.slots - 1,
        "guition-esp32-p4-jc8012p4a1-v2",
      ),
      "cross-profile-native-backup",
    );
    await page.waitForFunction(
      (expected) =>
        (window.__bannerMessages || []).some(
          (entry) =>
            entry.className.includes("sp-warning") &&
            entry.text.includes(expected) &&
            entry.text.includes("Backup has 19 slots, current config has 20 - adapting"),
        ),
      expectedNativeWarning,
    );
    await page.waitForFunction(() =>
      (window.__bannerMessages || []).some(
        (entry) =>
          entry.text.includes("Configuration imported successfully"),
      ),
      null,
      { timeout: 30000 },
    );
    const nativeWarnings = await page.evaluate(() => window.__bannerMessages || []);
    const nativeWarningIndex = nativeWarnings.findIndex(
      (entry) =>
        entry.className.includes("sp-warning") &&
        entry.text.includes(expectedNativeWarning) &&
        entry.text.includes(expectedSlotWarning),
    );
    const successIndex = nativeWarnings.findIndex(
      (entry) =>
        entry.text.includes("Configuration imported successfully"),
    );
    assert.strictEqual(
      nativeWarnings[nativeWarningIndex]?.text.includes(expectedNativeWarning),
      true,
      `cross-profile native import shows the specific warning: ${JSON.stringify(nativeWarnings)}`,
    );
    assert(
      nativeWarnings[nativeWarningIndex]?.text.includes(expectedSlotWarning),
      `cross-profile native import retains the slot adaptation warning: ${JSON.stringify(nativeWarnings)}`,
    );
    assert(
      successIndex >= 0,
      `cross-profile native import succeeds: ${JSON.stringify(nativeWarnings)}`,
    );
    assert(
      nativeWarningIndex >= 0 && nativeWarningIndex < successIndex,
      "cross-profile native warning appears before import completion",
    );
  }
}

async function assertApplySmoke(page, posts, errors) {
  const before = posts.length;
  await page.getByRole("tab", { name: "System", exact: true }).click();
  await page.locator("#sp-device").getByRole("button", { name: "Apply Configuration" }).click();
  await waitForPost(
    posts,
    {
      domain: "button",
      name: "Apply Configuration",
      action: "press",
    },
    "apply configuration",
    before,
  );
  assert.deepStrictEqual(
    errors,
    [],
    "browser errors were reported during edit interactions",
  );
}

async function openPasteCardCodeDialog(page) {
  const emptyCell = page.locator(".sp-main .sp-empty-cell").first();
  assert(await emptyCell.isVisible(), "card transfer test requires an empty destination cell");
  const pos = await emptyCell.getAttribute("data-pos");
  await emptyCell.click({ button: "right", force: true });
  const menu = page.locator(".sp-ctx-menu");
  await menu.waitFor({ state: "visible" });
  const menuLabels = await menu.locator(":scope > .sp-ctx-item").allTextContents();
  assert.strictEqual(menuLabels[0].trim(), "Create Card", "empty-slot menu starts with Create Card");
  const createSubpageIndex = menuLabels.findIndex((text) => text.trim() === "Create Subpage");
  assert.strictEqual(createSubpageIndex, 1, "home empty-slot menu shows Create Subpage second");
  assert.strictEqual(menuLabels.at(-1).trim(), "Paste Code", "empty-slot menu ends with Paste Code");
  const trailingMenuStructure = await menu.locator(":scope > *").evaluateAll((elements) =>
    elements.slice(-2).map((element) =>
      element.classList.contains("sp-ctx-divider") ? "divider" : element.textContent.trim(),
    ),
  );
  assert.deepStrictEqual(
    trailingMenuStructure,
    ["divider", "Paste Code"],
    "empty-slot menu separates Paste Code from the actions above it",
  );
  await menu.getByText("Paste Code", { exact: true }).click();
  await page.locator(".sp-transfer-dialog").waitFor({ state: "visible" });
  const dialog = page.locator(".sp-transfer-dialog");
  assert.strictEqual(
    await dialog.getByRole("heading", { name: "Paste Code", exact: true }).count(),
    1,
    "paste dialog uses the concise title",
  );
  const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
  const paste = dialog.getByRole("button", { name: "Paste", exact: true });
  assert(
    await cancel.evaluate((button) =>
      button.classList.contains("sp-action-btn") && button.classList.contains("sp-cancel-btn"),
    ),
    "paste dialog cancel action uses the standard modal button style",
  );
  assert(
    await paste.evaluate((button) =>
      button.classList.contains("sp-action-btn") && button.classList.contains("sp-save-btn"),
    ),
    "paste dialog primary action uses the standard modal button style",
  );
  return { dialog, pos };
}

async function assertCardTransferSmoke(page, posts, label) {
  await page.getByRole("tab", { name: "Layout" }).click();
  const sourceCard = page.locator('.sp-main [data-slot="1"]');
  await sourceCard.click({ button: "right" });
  await page.locator(".sp-ctx-menu").waitFor({ state: "visible" });
  assert(
    await page.locator(".sp-ctx-menu").getByText("Copy Code", { exact: true }).isVisible(),
    `${label}: card context menu exposes transfer-code copying`,
  );
  let code;
  for (const mode of ["modern", "http", "denied", "blocked"]) {
    await page.evaluate((mode) => {
      window.__copyTestOriginalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
      window.__copyTestOriginalExec = document.execCommand;
      window.__copiedCode = null;
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: mode === "http" ? undefined : {
        writeText: async (value) => {
          if (mode !== "modern") throw new Error("Clipboard permission denied");
          window.__copiedCode = value;
        },
      } });
      document.execCommand = (command) => {
        if (command !== "copy" || mode === "blocked") return false;
        const textarea = document.querySelector("body > textarea[readonly]");
        window.__copiedCode = textarea.value.slice(textarea.selectionStart, textarea.selectionEnd);
        return true;
      };
      document.querySelector(".sp-banner").textContent = "";
    }, mode);
    if (mode !== "modern") {
      // The toast viewport check can redraw the card before the next copy.
      await sourceCard.click({ button: "right" });
      await page.locator(".sp-ctx-menu").waitFor({ state: "visible" });
    }
    await page.locator(".sp-ctx-menu").getByText("Copy Code", { exact: true }).click();
    await page.waitForFunction(() => !!document.querySelector(".sp-banner").textContent);
    assert.strictEqual(await page.locator(".sp-transfer-dialog").count(), 0,
      `${label}: Copy Code copies directly without a modal`);
    assert.strictEqual(await page.locator("body > textarea[readonly]").count(), 0,
      `${label}: copying cleans up its temporary field`);
    const copied = await page.evaluate(() => window.__copiedCode);
    if (mode === "blocked") {
      assert.strictEqual(copied, null, `${label}: blocked copying does not claim success`);
      assert(await page.locator(".sp-banner.sp-error").isVisible(), `${label}: blocked copying shows an error toast`);
      assert((await page.locator(".sp-banner").textContent()).includes("Could not copy card code"));
    } else {
      if (!code) code = copied;
      assert.strictEqual(copied, code, `${label}: ${mode} copies the exact card code`);
      assert(await page.locator(".sp-banner.sp-success").isVisible(), `${label}: copying shows a success toast`);
      const toast = page.locator(".sp-banner.sp-success");
      assert.strictEqual(await toast.textContent(), "Card code copied to clipboard.");
      if (mode === "modern") {
        const desktopViewport = page.viewportSize();
        for (const viewport of [desktopViewport, { width: 320, height: 640 }]) {
          await page.setViewportSize(viewport);
          const position = await toast.evaluate((node) => ({
            fixed: getComputedStyle(node).position === "fixed",
            left: node.offsetLeft,
            right: node.offsetLeft + node.offsetWidth,
            bottom: node.offsetTop + node.offsetHeight,
            supportTop: document.querySelector(".sp-support-btn").getBoundingClientRect().top,
          }));
          const lowerEdge = viewport.width === desktopViewport.width ? viewport.height : position.supportTop;
          const gap = lowerEdge - position.bottom;
          assert(position.fixed && position.left >= 10 && position.left <= 24 &&
            gap >= 10 && gap <= 24 && position.right <= viewport.width - 10,
          `${label}: the notification fits in the bottom-left corner at ${viewport.width}px`);
        }
        await page.setViewportSize(desktopViewport);
      }
    }
    await page.evaluate(() => {
      if (window.__copyTestOriginalClipboard) Object.defineProperty(navigator, "clipboard", window.__copyTestOriginalClipboard);
      else delete navigator.clipboard;
      document.execCommand = window.__copyTestOriginalExec;
      delete window.__copyTestOriginalClipboard;
      delete window.__copyTestOriginalExec;
      delete window.__copiedCode;
    });
  }
  const envelope = JSON.parse(code);
  assert.strictEqual(envelope.format, "espdesktop.cards", `${label}: copied card code has the format marker`);
  assert.strictEqual(envelope.version, 1, `${label}: copied card code uses version 1`);
  assert.strictEqual(envelope.cards.length, 1, `${label}: single-card code contains one card`);
  assert(String(envelope.cards[0].entity || "").includes("."), `${label}: copied code preserves the configured entity`);

  const beforePaste = posts.length;
  const destination = await openPasteCardCodeDialog(page);
  await destination.dialog.locator("textarea").fill(code);
  await destination.dialog.getByRole("button", { name: "Paste", exact: true }).click();
  await page.locator(`.sp-main [data-pos="${destination.pos}"][data-slot]`).waitFor({ state: "visible" });
  const pastedSlot = await page
    .locator(`.sp-main [data-pos="${destination.pos}"]`)
    .getAttribute("data-slot");
  await waitForAnyPost(
    posts,
    [
      { domain: "text", name: `button_${pastedSlot}_config`, action: "set" },
      { domain: "text", name: `Button ${pastedSlot} Config`, action: "set" },
    ],
    `${label}: transferred card is saved`,
    beforePaste,
  );
  assert(
    (await page.locator(".sp-banner").textContent()).includes("Card pasted"),
    `${label}: successful transfer is reported`,
  );

  const noRoom = JSON.parse(code);
  noRoom.cards = Array.from({ length: 20 }, () => ({ ...noRoom.cards[0] }));
  await page.waitForTimeout(500);
  const beforeNoRoom = posts.length;
  const noRoomDialog = await openPasteCardCodeDialog(page);
  await noRoomDialog.dialog.locator("textarea").fill(JSON.stringify(noRoom));
  await noRoomDialog.dialog.getByRole("button", { name: "Paste", exact: true }).click();
  await page.waitForFunction(() => {
    const error = document.querySelector(".sp-transfer-error");
    return error && /not enough room/.test(error.textContent || "");
  });
  assert.strictEqual(posts.length, beforeNoRoom, `${label}: an impossible bulk paste writes nothing`);

  const unknown = JSON.parse(code);
  unknown.cards[0].type = "not_a_real_card";
  await noRoomDialog.dialog.locator("textarea").fill(JSON.stringify(unknown));
  await noRoomDialog.dialog.getByRole("button", { name: "Paste", exact: true }).click();
  await page.waitForFunction(() => {
    const error = document.querySelector(".sp-transfer-error");
    return error && /does not support/.test(error.textContent || "");
  });
  assert.strictEqual(posts.length, beforeNoRoom, `${label}: an unknown card type writes nothing`);

  const oversized = JSON.parse(code);
  oversized.cards[0].label = "x".repeat(300);
  await noRoomDialog.dialog.locator("textarea").fill(JSON.stringify(oversized));
  await noRoomDialog.dialog.getByRole("button", { name: "Paste", exact: true }).click();
  await page.waitForFunction(() => {
    const error = document.querySelector(".sp-transfer-error");
    return error && /settings are too large/.test(error.textContent || "");
  });
  assert.strictEqual(posts.length, beforeNoRoom, `${label}: an oversized card config writes nothing`);
  await noRoomDialog.dialog.getByRole("button", { name: "Cancel" }).click();

  const local = JSON.parse(code);
  local.cards[0] = {
    ...local.cards[0],
    entity: "local_action_key",
    type: "action",
    sensor: "local",
    options: "",
  };
  const localDialog = await openPasteCardCodeDialog(page);
  await localDialog.dialog.locator("textarea").fill(JSON.stringify(local));
  await localDialog.dialog.getByRole("button", { name: "Paste", exact: true }).click();
  await localDialog.dialog.locator(".sp-transfer-error").getByText(/does not support/).waitFor();
  assert.strictEqual(posts.length, beforeNoRoom, `${label}: a retired Action paste writes nothing`);
  await localDialog.dialog.getByRole("button", { name: "Cancel" }).click();

  const subpage = JSON.parse(code);
  subpage.cards[0] = {
    entity: "",
    label: "Transferred Page",
    icon: "Folder",
    icon_on: "Auto",
    sensor: "generic",
    unit: "",
    type: "subpage",
    precision: "",
    options: "",
    size: 3,
    subpage: {
      order: ["B", "1"],
      back_label: "Return",
      buttons: [{
        entity: "switch.transferred",
        label: "Transferred Switch",
        icon: "Toggle Switch",
        icon_on: "Toggle Switch",
        sensor: "",
        unit: "",
        type: "",
        precision: "",
        options: "",
      }],
    },
  };
  const beforeSubpage = posts.length;
  const subpageDialog = await openPasteCardCodeDialog(page);
  await subpageDialog.dialog.locator("textarea").fill(JSON.stringify(subpage));
  await subpageDialog.dialog.getByRole("button", { name: "Paste", exact: true }).click();
  const transferredSubpage = page
    .locator(".sp-main [data-slot]")
    .filter({ hasText: "Transferred Page" })
    .first();
  await transferredSubpage.waitFor({ state: "visible" });
  const subpageSlot = await transferredSubpage.getAttribute("data-slot");
  await waitForPost(
    posts,
    { domain: "text", name: `Subpage ${subpageSlot} Config`, action: "set" },
    `${label}: transferred subpage configuration is saved`,
    beforeSubpage,
  );
}

async function assertClockBarEditorSmoke(page, posts, label) {
  await page.getByRole("tab", { name: "Layout" }).click();
  await page.waitForSelector("#sp-screen.sp-page.active");

  async function openClockBarContextMenu(item, expectedAction) {
    await page
      .locator(`[data-clockbar-item="${item}"]`)
      .click({ button: "right", force: true });
    await page.locator(".sp-ctx-menu").waitFor({ state: "visible" });
    assert(
      await page
        .locator(".sp-ctx-menu")
        .getByText(expectedAction, { exact: true })
        .isVisible(),
      `${label}: right click menu for ${item} shows ${expectedAction}`,
    );
  }

  const fixedItems = [
    { selector: '[data-clockbar-item="time"]', section: "left" },
    { selector: '[data-clockbar-item="network"]', section: "right" },
  ];
  for (const item of fixedItems) {
    const selector = `${item.selector}[data-clockbar-section="${item.section}"]`;
    const box = await page.locator(selector).boundingBox();
    assert(box, `${label}: ${selector} remains visible in the fixed clock bar`);
  }

  assert.strictEqual(
    await page.locator("[data-clockbar-add]").count(),
    0,
    `${label}: clock bar add controls are removed`,
  );
  assert.strictEqual(
    await page.locator("#sp-clockbar-add-type").count(),
    0,
    `${label}: add-item selector is not present`,
  );
  assert.strictEqual(
    await page.locator("#sp-clockbar-weather-entity").count(),
    0,
    `${label}: clock bar weather editor is not present`,
  );
  assert.strictEqual(
    await page.locator("#sp-clockbar-temperature-entity-0").count(),
    0,
    `${label}: clock bar temperature editor is not present`,
  );

  const before = posts.length;
  await page
    .locator('.sp-clockbar-section[data-clockbar-section="left"]')
    .hover();
  await page.locator('[data-clockbar-item="time"]').click({ force: true });
  assert.strictEqual(
    await page
      .locator('[data-clockbar-item="time"]')
      .getAttribute("data-clockbar-section"),
    "left",
    `${label}: clock bar time remains in the fixed left section`,
  );
  assert.strictEqual(
    await page.locator(".sp-selection-bar.sp-visible").count(),
    1,
    `${label}: clicking clock bar selects an item`,
  );
  assert(
    (await page.locator(".sp-selection-bar").textContent()).includes(
      "Clock selected",
    ),
    `${label}: clock selection is labelled`,
  );
  assert.strictEqual(
    await page.getByRole("button", { name: "Edit", exact: true }).count(),
    0,
    `${label}: clock selection has no Edit button`,
  );
  assert.strictEqual(
    await page
      .getByRole("button", { name: "Clock bar actions", exact: true })
      .count(),
    0,
    `${label}: clock selection does not expose redundant actions menu button`,
  );
  const selectedClockItem = page.locator('[data-clockbar-item="time"]');
  const readSelectedClockStyle = () => page.evaluate(() => {
    const item = document.querySelector('[data-clockbar-item="time"]');
    if (!item) return null;
    const style = getComputedStyle(item);
    return {
      borderColor: style.borderTopColor,
      backgroundColor: style.backgroundColor,
    };
  });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(250);
  const selectedClockStyle = await readSelectedClockStyle();
  await selectedClockItem.hover();
  await page.waitForTimeout(250);
  const hoveredSelectedClockStyle = await readSelectedClockStyle();
  assert(selectedClockStyle?.borderColor, `${label}: selected clock bar item is rendered`);
  assert.notStrictEqual(
    selectedClockStyle.borderColor,
    "rgba(0, 0, 0, 0)",
    `${label}: selected clock bar item has a visible border`,
  );
  assert.deepStrictEqual(
    hoveredSelectedClockStyle,
    selectedClockStyle,
    `${label}: selected clock bar item keeps its selected styling while hovered`,
  );
  await openClockBarContextMenu("time", "Hide Clock");
  await page
    .locator(".sp-ctx-menu")
    .getByText("Hide Clock", { exact: true })
    .click();
  await waitForPost(
    posts,
    { domain: "switch", name: "screen__clock_bar_time", action: "turn_off" },
    `${label}: hiding clock posts clock switch`,
    before,
  );
  assert(
    (
      await page.locator('[data-clockbar-item="time"]').getAttribute("class")
    ).includes("sp-clockbar-hidden"),
    `${label}: hidden clock is greyed in preview`,
  );
  await openClockBarContextMenu("time", "Show Clock");
  await page
    .locator(".sp-ctx-menu")
    .getByText("Show Clock", { exact: true })
    .click();
  await waitForPost(
    posts,
    { domain: "switch", name: "screen__clock_bar_time", action: "turn_on" },
    `${label}: showing clock posts clock switch`,
    before,
  );

  await openClockBarContextMenu("network", "Hide Connectivity");
  assert(
    (await page.locator(".sp-selection-bar").textContent()).includes(
      "Connectivity selected",
    ),
    `${label}: connectivity selection is labelled`,
  );
  assert.strictEqual(
    await page.getByRole("button", { name: "Edit", exact: true }).count(),
    0,
    `${label}: connectivity selection has no Edit button`,
  );
  await page
    .locator(".sp-ctx-menu")
    .getByText("Hide Connectivity", { exact: true })
    .click();
  await waitForPost(
    posts,
    {
      domain: "switch",
      name: "screen__network_status_icon",
      action: "turn_off",
    },
    `${label}: hiding connectivity posts network switch`,
    before,
  );
  assert(
    (
      await page.locator('[data-clockbar-item="network"]').getAttribute("class")
    ).includes("sp-clockbar-hidden"),
    `${label}: hidden connectivity is greyed in preview`,
  );
  const hiddenNetworkPreview = await page
    .locator('[data-clockbar-item="network"] .sp-network-preview')
    .evaluate((el) => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return {
        className: el.className,
        opacity: style.opacity,
        width: rect.width,
        height: rect.height,
      };
    });
  assert(
    hiddenNetworkPreview.className.includes("sp-visible"),
    `${label}: hidden connectivity keeps the preview icon visible`,
  );
  assert.strictEqual(
    hiddenNetworkPreview.opacity,
    "1",
    `${label}: hidden connectivity icon is not faded out by its own style`,
  );
  assert(
    hiddenNetworkPreview.width > 0 && hiddenNetworkPreview.height > 0,
    `${label}: hidden connectivity icon remains measurable`,
  );
  await openClockBarContextMenu("network", "Show Connectivity");
  await page
    .locator(".sp-ctx-menu")
    .getByText("Show Connectivity", { exact: true })
    .click();
  await waitForPost(
    posts,
    {
      domain: "switch",
      name: "screen__network_status_icon",
      action: "turn_on",
    },
    `${label}: showing connectivity posts network switch`,
    before,
  );

  assert.strictEqual(
    await page.locator('[data-clockbar-item="temperature"]').count(),
    0,
    `${label}: the clock bar contains only clock and connectivity controls`,
  );
  const leftSectionBox = await page.locator('.sp-clockbar-section[data-clockbar-section="left"]').boundingBox();
  const timeBox = await page.locator('[data-clockbar-item="time"]').boundingBox();
  assert(leftSectionBox && timeBox, `${label}: left clock bar time is measurable`);
  assert(Math.abs(timeBox.x - leftSectionBox.x) <= 1,
    `${label}: clock remains aligned to the left section`);

  const topbarBox = await page.locator(".sp-topbar").boundingBox();
  const networkBox = await page
    .locator('[data-clockbar-item="network"][data-clockbar-section="right"]')
    .boundingBox();
  const firstCardBox = await page.locator(".sp-main > *").first().boundingBox();
  assert(
    topbarBox && networkBox,
    `${label}: network status has a visible bounded area`,
  );
  assert(
    networkBox.y > topbarBox.y,
    `${label}: network status does not touch the top of the clock bar`,
  );
  assert(
    networkBox.y + networkBox.height < topbarBox.y + topbarBox.height,
    `${label}: network status does not touch the bottom of the clock bar`,
  );
  assert(firstCardBox, `${label}: first card has a visible bounded area`);
  assert(
    networkBox.y + networkBox.height < firstCardBox.y,
    `${label}: network status stays clear of the first card row`,
  );

  await page.getByRole("tab", { name: "System", exact: true }).click();
  await page.waitForSelector("#sp-device.sp-page.active");
  const timeSettingsCard = page
    .locator("#sp-device .card")
    .filter({
      has: page.locator(".card-header h3", { hasText: /^Time$/ }),
    })
    .first();
  assert(await timeSettingsCard.isVisible(), `${label}: Time is visible on the System tab`);
  const timeSettingsText = await timeSettingsCard.textContent();
  assert(
    timeSettingsText.includes("Timezone"),
    `${label}: timezone remains in global time settings`,
  );
  assert(
    timeSettingsText.includes("Clock Format"),
    `${label}: clock format remains in global time settings`,
  );
  await page.getByRole("tab", { name: "Screen", exact: true }).click();
  await page.waitForSelector("#sp-settings.sp-page.active");
  const clockBarCard = page
    .locator("#sp-settings .card")
    .filter({ hasText: "Clock Bar" })
    .first();
  assert(await clockBarCard.isVisible(), `${label}: Clock Bar is visible on the Screen tab`);
  const clockBarText = await clockBarCard.textContent();
  assert(
    clockBarText.includes("Show Clock Bar"),
    `${label}: clock bar settings keep the master toggle`,
  );
  assert(
    !clockBarText.includes("Show Network Status Icon"),
    `${label}: network toggle moved out of clock bar settings`,
  );
  assert(
    !clockBarText.includes("Outdoor Temperature"),
    `${label}: outdoor controls moved out of clock bar settings`,
  );
  assert(
    !clockBarText.includes("Indoor Temperature"),
    `${label}: indoor controls moved out of clock bar settings`,
  );
  assert(
    !clockBarText.includes("Show Degree Symbol"),
    `${label}: degree-symbol control moved out of clock bar settings`,
  );
  await page.getByRole("tab", { name: "Layout" }).click();
}

function panelConfigLabel(document, slot) {
  return String(document.buttons[slot] || "").split(";")[1] || "";
}

async function waitForNativeState(nativeState, predicate, label, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  let stableSince = 0;
  let stablePutCount = -1;
  while (Date.now() < deadline) {
    const putCount = nativeState.puts.length;
    if (predicate()) {
      if (stablePutCount !== putCount) {
        stablePutCount = putCount;
        stableSince = Date.now();
      } else if (Date.now() - stableSince >= 250) {
        return;
      }
    } else {
      stableSince = 0;
      stablePutCount = -1;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail(`${label}: native state did not settle (${nativeState.requests.join(", ")})`);
}

async function seedNativeDocument(page, nativeState) {
  await page.waitForFunction(() => window.__eventSources?.length > 0);
  await page.evaluate(
    (events) => window.__seedEspState(events),
    nativeDocumentEvents(nativeState.document),
  );
  await page.waitForSelector('.sp-main [data-slot="2"]');
  await page.waitForFunction(() => document.querySelector(".sp-main")?.getAttribute("aria-disabled") === "false");
}

async function assertInlineCardNames(page, nativeState, label) {
  const title = page.locator('.sp-main [data-slot="1"] .sp-editable-title');
  const input = page.getByRole("textbox", { name: "Card name", exact: true });
  const fields = value => value.startsWith("~") ? value.slice(1).split(",").map(decodeConfigField) : value.split(";");
  const original = nativeState.document.buttons[1];
  const originalLabel = panelConfigLabel(nativeState.document, 1);
  await title.click();
  assert.strictEqual(await input.inputValue(), originalLabel, `${label}: starts with the saved name`);
  assert.strictEqual(await page.locator(".sp-settings-overlay.sp-visible").count(), 0);
  await input.fill('Kitchen <&> "; café');
  assert.strictEqual(nativeState.document.buttons[1], original, `${label}: typing does not save`);
  // A device update must not discard the editor, value, focus, or text selection.
  await input.evaluate(el => el.setSelectionRange(2, 5));
  await seedNativeDocument(page, nativeState);
  await page.waitForFunction(() => {
    const el = document.querySelector(".sp-card-name-input");
    return el === document.activeElement && el.selectionStart === 2 && el.selectionEnd === 5;
  });
  assert.strictEqual(await input.inputValue(), 'Kitchen <&> "; café');
  await input.press("Enter");
  await waitForNativeState(nativeState,
    () => fields(nativeState.document.buttons[1])[1] === 'Kitchen <&> "; café', `${label}: Enter saves`);
  assert.strictEqual(await title.textContent(), 'Kitchen <&> "; café', `${label}: names render as text`);
  assert.strictEqual(await input.count(), 0);
  const renamed = nativeState.document.buttons[1];
  assert.deepStrictEqual(fields(renamed).filter((_, i) => i !== 1),
    fields(original).filter((_, i) => i !== 1), `${label}: only the label changes`);
  await title.press("Enter");
  await input.fill("Cancelled");
  await input.press("Escape");
  assert.strictEqual(nativeState.document.buttons[1], renamed, `${label}: Escape cancels`);
  await title.click();
  await input.fill("Also cancelled");
  await page.locator(".sp-brand").click();
  await page.waitForFunction(() => !document.querySelector(".sp-card-name-input"));
  assert.strictEqual(nativeState.document.buttons[1], renamed, `${label}: clicking away cancels`);
  await title.click();
  await input.fill("   ");
  await input.press("Enter");
  await waitForNativeState(nativeState, () => fields(nativeState.document.buttons[1])[1] === "", `${label}: empty name restores fallback`);
  await title.click();
  await input.fill(originalLabel);
  await input.dispatchEvent("keydown", { key: "Enter", isComposing: true, bubbles: true });
  assert.strictEqual(await input.count(), 1, `${label}: composition Enter does not save`);
  assert.strictEqual(await page.locator('.sp-main [data-slot="1"]').getAttribute("draggable"), "false");
  await input.press("Enter");
  await waitForNativeState(nativeState, () => nativeState.document.buttons[1] === original, `${label}: restore main name`);
  await title.click({ modifiers: ["Control"] });
  assert.strictEqual(await input.count(), 0, `${label}: modified clicks still select`);
  await page.locator('.sp-main [data-slot="3"] .sp-subpage-badge').click();
  await title.click();
  await input.fill("Subpage lamp");
  await input.press("Enter");
  await waitForNativeState(nativeState, () => nativeState.document.subpages[3].includes("Subpage lamp"), `${label}: save subpage card name`);
  assert.strictEqual(nativeState.document.buttons[1], original, `${label}: subpage rename leaves main alone`);
  await title.click();
  await input.fill("Kitchen");
  await input.press("Enter");
  await waitForNativeState(nativeState, () => nativeState.document.subpages[3].includes("Kitchen") && !nativeState.document.subpages[3].includes("Subpage lamp"), `${label}: restore subpage name`);
  const back = page.locator('.sp-back-btn .sp-editable-title');
  await back.click();
  await input.fill("Return home");
  await input.press("Enter");
  await waitForNativeState(nativeState, () => nativeState.document.subpages[3].includes("Return home"), `${label}: save Back name`);
  assert.strictEqual(await back.textContent(), "Return home");
  await back.click();
  await input.fill("Back");
  await input.press("Enter");
  await waitForNativeState(nativeState, () => !nativeState.document.subpages[3].includes("Return home"), `${label}: restore Back name`);
  await page.locator(".sp-back-btn .sp-back-hit").click();
  nativeState.document.buttons[1] = "camera.garden;Garden;Auto;Auto;;;image;;image_label";
  await seedNativeDocument(page, nativeState);
  await title.click();
  await input.fill("Garden camera");
  const box = await input.boundingBox();
  assert(box.width > 20 && box.height > 10, `${label}: image name editor is visible`);
  await input.press("Enter");
  await waitForNativeState(nativeState, () => fields(nativeState.document.buttons[1])[1] === "Garden camera", `${label}: image title saves`);
  assert.strictEqual(await title.locator(".sp-image-label-main").textContent(), "Garden camera");
  for (const [type, config] of [
    ["climate status", "climate.hall;Hidden name;Thermostat;Auto;;;climate;;label_display=status"],
    ["climate actual", "climate.hall;Hidden name;Thermostat;Auto;;;climate;;label_display=actual"],
    ["climate target", "climate.hall;Hidden name;Thermostat;Auto;;;climate;;label_display=target"],
    ["climate status with icon", "climate.hall;Hidden name;Thermostat;Auto;;;climate;;label_display=status,number_display=icon"],
    ["sensor text", ";Hidden name;Cog;Auto;sensor.machine;;sensor;text"],
    ["local sensor text", "room_temp;Hidden name;Cog;Auto;local;;sensor;text"],
    ["media play status", "media_player.living;Hidden name;Auto;Auto;play_pause;;media;state"],
    ["media position status", "media_player.living;Hidden name;Auto;Auto;position;;media;state"],
    ["media controls status", "media_player.living;Hidden name;Auto;Auto;control_modal;;media;;label_display=status"],
    ["media controls default status", "media_player.living;Hidden name;Auto;Auto;control_modal;;media"],
    ["media track details", "media_player.living;Hidden name;Auto;Auto;now_playing;;media"],
    ["alarm status", "alarm_control_panel.home;Hidden name;Security;Auto;;;alarm;;label_display=status"],
    ["garage status", "cover.garage;Hidden name;Garage;Auto;;;garage;;label_display=status"],
    ["gate status", "cover.gate;Hidden name;Gate;Auto;;;gate;;label_display=status"],
    ["weather condition", "weather.home;Hidden name;Auto;Auto;;;weather"],
    ["legacy weather forecast", "weather.home;Hidden name;Auto;Auto;;;weather_forecast"],
  ]) {
    nativeState.document.buttons[1] = config;
    await seedNativeDocument(page, nativeState);
    const card = page.locator('.sp-main [data-slot="1"]');
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.strictEqual(await card.locator(".sp-editable-title").count(), 0,
      `${label}: ${type} does not offer renaming for generated text`);
    const generatedLabel = card.locator(".sp-btn-label");
    if (await generatedLabel.count()) {
      assert.strictEqual(await generatedLabel.getAttribute("tabindex"), null);
      await page.locator(".sp-brand").click();
      await generatedLabel.click();
      assert(await card.evaluate(el => el.classList.contains("sp-selected")),
        `${label}: clicking ${type} text still selects its card`);
      assert.strictEqual(await input.count(), 0);
    }
  }
  // The same families must still rename and persist when they display the name.
  for (const [type, config] of [
    ["climate", "climate.hall;Custom name;Thermostat;Auto;;;climate;;label_display=label"],
    ["climate icon", "climate.hall;Custom name;Thermostat;Auto;;;climate;;label_display=label,number_display=icon"],
    ["subpage", ";Custom name;Home;Auto;;;subpage"],
    ["media controls", "media_player.living;Custom name;Auto;Auto;control_modal;;media;;label_display=label"],
    ["media playback", "media_player.living;Custom name;Auto;Auto;play_pause;;media"],
    ["media position", "media_player.living;Custom name;Auto;Auto;position;;media"],
    ["alarm", "alarm_control_panel.home;Custom name;Security;Auto;;;alarm;;label_display=name"],
    ["garage", "cover.garage;Custom name;Garage;Auto;;;garage;;label_display=label"],
    ["gate", "cover.gate;Custom name;Gate;Auto;;;gate;;label_display=label"],
  ]) {
    nativeState.document.buttons[1] = config;
    await seedNativeDocument(page, nativeState);
    await page.waitForFunction(() => document.querySelector('.sp-main [data-slot="1"] .sp-editable-title')?.textContent === "Custom name");
    await title.click();
    const renamed = "Renamed " + type;
    await input.fill(renamed);
    await input.press("Enter");
    await waitForNativeState(nativeState, () => fields(nativeState.document.buttons[1])[1] === renamed,
      `${label}: ${type} name mode persists the rename`);
    await seedNativeDocument(page, nativeState);
    await page.waitForFunction(value => document.querySelector('.sp-main [data-slot="1"] .sp-editable-title')?.textContent === value, renamed);
  }
  nativeState.document.buttons[1] = original;
  await seedNativeDocument(page, nativeState);
}

async function assertNativeProfileJourney(browser, testCase) {
  const nativeState = nativeConfigState(testCase.slug);
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, {
    nativeState,
    homeAssistantSupport: true,
    connectorsStatus: {
      onboarding_complete: true,
      home_assistant: { available: true, configured: true, connected: true, actions_confirmed: true },
      mac_companion: testCase.companionSupported
        ? { available: true, configured: true, paired: true, connected: true }
        : { available: false, configured: false, paired: false, connected: false },
    },
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await installFakeEventSource(page);
  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForSelector("#sp-app");
    await page.waitForFunction(
      () => window.__eventSources && window.__eventSources.length > 0,
    );
    await seedNativeDocument(page, nativeState);

    await assertInlineCardNames(page, nativeState, testCase.name);
    await assertSubpageBackCard(page, testCase.name, nativeState);
    nativeState.document.buttons[1] = ";Kitchen;Folder;Auto;;;subpage";
    await seedNativeDocument(page, nativeState);

    const card = page.locator('.sp-main [data-slot="1"]');
    assert(
      (await card.textContent()).includes("Kitchen"),
      `${testCase.name}: card preview renders before editing`,
    );
    if (!(await card.evaluate(node => node.classList.contains("sp-selected")))) {
      await card.locator(".sp-btn-icon").click();
    }
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await page.waitForSelector(".sp-settings-overlay.sp-visible");
    if (!(await page.locator("#sp-inp-label").isVisible())) {
      await page
        .locator(".sp-settings-modal .sp-disclosure")
        .filter({ hasText: "Card Settings" })
        .first()
        .locator(".sp-disclosure-button")
        .click();
    }
    await page.locator("#sp-inp-label").waitFor({ state: "visible" });
    const editedLabel = `Accepted ${testCase.slug}`;
    await page.locator("#sp-inp-label").fill(editedLabel);
    const beforeSave = nativeState.puts.length;
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.waitForFunction(
      (label) => document.querySelector('.sp-main [data-slot="1"]')?.textContent?.includes(label),
      editedLabel,
    );
    await waitForNativeState(
      nativeState,
      () => nativeState.puts.length > beforeSave &&
        panelConfigLabel(nativeState.document, 1) === editedLabel,
      `${testCase.name}: native card save`,
    );
    assert.strictEqual(
      panelConfigLabel(nativeState.document, 1),
      editedLabel,
      `${testCase.name}: card edit saves through native PanelConfig ` +
        `(PUT labels: ${nativeState.puts.map((put) => panelConfigLabel(put.document, 1)).join(" -> ")})`,
    );

    const sourceCount = await page.evaluate(() => window.__eventSources.length);
    await page.evaluate(() => window.__disconnectEsp());
    await page.waitForFunction(
      (count) => window.__eventSources.length > count,
      sourceCount,
      // Production retries after five seconds; allow scheduling headroom in
      // the full nine-profile suite and poll independently of animation frames.
      { timeout: 15000, polling: 100 },
    );
    await seedNativeDocument(page, nativeState);
    assert(
      (await page.locator('.sp-main [data-slot="1"]').textContent()).includes(editedLabel),
      `${testCase.name}: reconnect reloads the saved card`,
    );

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector("#sp-app");
    await page.waitForFunction(
      () => window.__eventSources && window.__eventSources.length > 0,
    );
    await seedNativeDocument(page, nativeState);
    assert(
      (await page.locator('.sp-main [data-slot="1"]').textContent()).includes(editedLabel),
      `${testCase.name}: reload retains the native card edit`,
    );

    await openBackupControls(page);
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export", exact: true }).click();
    const download = await downloadPromise;
    const downloadPath = await download.path();
    assert(downloadPath, `${testCase.name}: backup export creates a file`);
    const archive = readStoredZip(new Uint8Array(fs.readFileSync(downloadPath)));
    const backup = JSON.parse(Buffer.from(archive["backup.json"]).toString("utf8"));
    assert.strictEqual(backup.version, 2, `${testCase.name}: backup export uses v2`);
    assert.strictEqual(
      backup.native_config.device_profile,
      testCase.slug,
      `${testCase.name}: backup includes the native device profile`,
    );

    const restoredLabel = `Restored ${testCase.slug}`;
    const restoredDocument = JSON.parse(JSON.stringify(nativeState.document));
    const restoredFields = restoredDocument.buttons[2].split(";");
    restoredFields[1] = restoredLabel;
    restoredDocument.buttons[2] = restoredFields.join(";");
    restoredDocument.settings.future_native_setting = `native-${testCase.slug}`;
    backup.buttons[1].label = `Readable ${testCase.slug}`;
    backup.native_config = createPanelConfigBackupPayload(
      encodePanelConfig(restoredDocument),
    );
    const beforeRestore = nativeState.puts.length;
    await importBackup(page, backup, `native-restore-${testCase.slug}`);
    await page.locator(".sp-banner").filter({ hasText: "Configuration imported successfully" }).waitFor({ timeout: 15000 });
    await waitForNativeState(
      nativeState,
      () => nativeState.puts.length > beforeRestore &&
        panelConfigLabel(nativeState.document, 2) === restoredLabel,
      `${testCase.name}: native backup restore`,
    );
    assert.strictEqual(
      panelConfigLabel(nativeState.document, 2),
      restoredLabel,
      `${testCase.name}: backup restore writes the native document`,
    );
    assert.strictEqual(
      nativeState.document.settings.future_native_setting,
      `native-${testCase.slug}`,
      `${testCase.name}: backup restore retains native-only settings`,
    );
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector("#sp-app");
    await page.waitForFunction(
      () => window.__eventSources && window.__eventSources.length > 0,
    );
    await seedNativeDocument(page, nativeState);
    assert(
      (await page.locator('.sp-main [data-slot="2"]').textContent()).includes(restoredLabel),
      `${testCase.name}: restored backup survives a reload`,
    );
    assert.deepStrictEqual(errors, [], `${testCase.name}: native journey has no browser errors`);
  } finally {
    await context.close();
  }
}

async function chooseOBSCard(page, label, section) {
  await page.getByRole("button", { name: "OBS Studio card type", exact: true }).click();
  const picker = section ? page.getByRole("region", { name: section, exact: true }) : page;
  await picker.getByRole("button", { name: label + " card type", exact: true }).click();
}

async function assertAppVolumeCard(browser) {
  const testCase = CASES.find(item => item.slug === "guition-esp32-s3-4848s040");
  const nativeState = nativeConfigState(testCase.slug);
  nativeState.document.buttons = {};
  nativeState.document.subpages = {};
  nativeState.document.settings.button_order = "";
  const context = await browser.newContext({ viewport: testCase.viewport });
  const connectorsStatus = {
    onboarding_complete: true,
    mac_companion: { available: true, configured: true, paired: true, connected: true },
  };
  await installRoutes(context, testCase.slug, { nativeState, connectorsStatus });
  const coughID = "obs.cough.69da3f8f-7f62-4abe-a594-4e40dd579858";
  await context.route("**/companion/actions", route => route.fulfill({
    status: 200,
    json: [
      ...(connectorsStatus.mac_companion.platform === "windows" ? [
        { id: "windows.spotify", label: "Spotify for Windows" },
      ] : [
        { id: "com.spotify.client", label: "Spotify" },
        { id: "com.google.Chrome", label: "Chrome" },
        { id: "io.espdesktop.launcher." + "b".repeat(64), label: "Steam launcher" },
      ]),
      { id: "folder.music", label: "Music folder" },
      { id: coughID, label: "OBS Desk Mic" },
      { id: coughID.replace("obs.cough.", "obs.mute."), label: "Muted · OBS Desk Mic" },
      { id: "input.level." + "a".repeat(64), label: "USB Microphone" },
    ],
  }));
  try {
    const page = await context.newPage();
    await installFakeEventSource(page);
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await page.getByRole("tab", { name: "Layout", exact: true }).click();
    await page.evaluate(events => window.__seedEspState(events), nativeDocumentEvents(nativeState.document));
    await page.locator(".sp-main .sp-empty-cell").first().click();
    assert.equal(await page.getByRole("button", { name: /^(Input|Output) card type$/ }).count(), 0);
    await page.getByRole("button", { name: "Sound card type", exact: true }).click();
    const subtype = page.locator('select[id$="audio-type"]');
    assert.deepEqual(await subtype.locator("option").allTextContents(),
      ["Audio Output", "Output Mute", "Output per application",
        "Audio Input", "Input State", "Input Cough", "Input per device level"]);
    await subtype.selectOption("companion_app_volume");
    const application = page.getByLabel("Application", { exact: true });
    await application.locator('option[value="app.volume.com.spotify.client"]').waitFor({ state: "attached" });
    assert.deepEqual(await application.locator("option").allTextContents(), ["Select", "Chrome", "Spotify"]);
    await application.selectOption("app.volume.com.spotify.client");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(nativeState, () =>
      nativeState.document.buttons[1] === "app.volume.com.spotify.client;Spotify;Volume High;Auto;;;companion_app_volume",
    "App Volume saves the selected app and its label");
    const card = page.locator('.sp-main [data-slot="1"]');
    await card.locator(".sp-slider-preview").waitFor();
    await card.click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await application.locator('option[value="app.volume.com.spotify.client"]').waitFor({ state: "attached" });
    assert.equal(await application.inputValue(), "app.volume.com.spotify.client");

    connectorsStatus.mac_companion.platform = "windows";
    assert.equal(await subtype.inputValue(), "companion_app_volume");
    assert.equal(await application.inputValue(), "app.volume.com.spotify.client");
    await application.locator('option[value="app.volume.windows.spotify"]').waitFor({ state: "attached" });
    await application.selectOption("app.volume.windows.spotify");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(nativeState, () =>
      nativeState.document.buttons[1] === "app.volume.windows.spotify;Spotify;Volume High;Auto;;;companion_app_volume",
    "Windows App Volume saves the selected Windows app and retains the existing card label");
    const deviceAudio = [
      ["Cough", "cough", "Microphone", false],
      ["Volume", "output_volume", "Volume High", true],
      ["Volume", "input_volume", "Microphone", true],
      ["Mute", "output_mute", "Volume High", false],
      ["Input State", "input_mute", "Microphone", false],
    ];
    for (const [label, control, icon, slider] of deviceAudio) {
      await page.locator(".sp-main .sp-empty-cell").first().click();
      await page.getByRole("button", { name: "Sound card type", exact: true }).click();
      await subtype.selectOption("companion_" + control);
      await page.getByRole("button", { name: "Save", exact: true }).click();
      const entity = control === "cough" ? "" : "media." + control;
      const expected = `${entity};${label};${icon};Auto;;;companion_${control}`;
      await waitForNativeState(nativeState, () => Object.values(nativeState.document.buttons).includes(expected),
        label + " saves its own control");
      const slot = Object.keys(nativeState.document.buttons).find(key => nativeState.document.buttons[key] === expected);
      const preview = page.locator(`.sp-main [data-slot="${slot}"]`);
      assert.equal(await preview.locator(".sp-btn-label").textContent(), label);
      assert.equal(await preview.locator(".sp-slider-preview").count(), slider ? 1 : 0, label);
      if (control === "cough") {
        await preview.click({ position: { x: 12, y: 12 } });
        await page.keyboard.press("Delete");
        await waitForNativeState(nativeState, () => !Object.values(nativeState.document.buttons).includes(expected),
          "free the Input Cough slot for the remaining card checks");
      }
    }
    await page.locator(".sp-main .sp-empty-cell").first().click();
    await page.getByRole("button", { name: "Sound card type", exact: true }).click();
    await subtype.selectOption("companion_input_device");
    const input = page.getByLabel("Input device", { exact: true });
    const inputID = "input.level." + "a".repeat(64);
    await input.locator('option[value="' + inputID + '"]').waitFor({ state: "attached" });
    await input.selectOption(inputID);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(nativeState, () => Object.values(nativeState.document.buttons)
      .includes(inputID + ";USB Microphone;Microphone;Auto;;;companion_input_device"),
    "Input per device saves the chosen microphone");
    await page.locator(".sp-main .sp-empty-cell").first().click();
    await chooseOBSCard(page, "Audio Controls");
    const obsAudioType = page.locator('select[id$="obs-audio-type"]');
    await obsAudioType.selectOption({ label: "Cough" });
    const cough = page.locator('select[id$="obs-cough"]');
    await cough.getByRole("option", { name: "OBS Desk Mic" }).waitFor({ state: "attached" });
    assert.equal(await cough.getByRole("option", { name: "USB Microphone" }).count(), 0);
    await cough.selectOption(coughID);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(nativeState, () => Object.values(nativeState.document.buttons)
      .includes(coughID + ";Cough;Microphone;Auto;;;companion_obs_cough"),
    "OBS Cough saves the selected mixer input");
    const coughSlot = Object.keys(nativeState.document.buttons).find(key => nativeState.document.buttons[key].startsWith(coughID));
    const coughTile = page.locator(`.sp-main [data-slot="${coughSlot}"]`);
    await coughTile.getByText("Cough", { exact: true }).waitFor();
    await coughTile.locator(".mdi-microphone").waitFor();
    assert.equal(await coughTile.evaluate(tile => tile.style.backgroundColor),
      await card.evaluate(tile => tile.style.backgroundColor), "Cough preview stays off when the OBS input is muted");
    await coughTile.click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await cough.getByRole("option", { name: "OBS Desk Mic" }).waitFor({ state: "attached" });
    assert.equal(await cough.inputValue(), coughID);
    assert.equal(await obsAudioType.inputValue(), "companion_obs_cough");
    await page.keyboard.press("Escape");
    await page.locator(".sp-main .sp-empty-cell").first().click();
    await chooseOBSCard(page, "Output Controls");
    const output = page.locator('select[id$="obs-output"]');
    assert.equal(await output.inputValue(), "obs.output.stream");
    await page.getByRole("button", { name: "Confirmation", exact: true }).click();
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(nativeState, () => Object.values(nativeState.document.buttons)
      .some(card => card.startsWith("obs.output.stream;") && card.includes("obs_confirm=off")),
    "The streaming Stop option saves the existing stop-only setting");
    const outputSlot = Object.keys(nativeState.document.buttons).find(key =>
      nativeState.document.buttons[key].startsWith("obs.output.stream;"));
    await page.locator(`.sp-main [data-slot="${outputSlot}"]`).click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    assert.equal(await output.inputValue(), "obs.output.stream");
    await page.keyboard.press("Escape");
    await page.locator(".sp-main .sp-empty-cell").first().click();
    await chooseOBSCard(page, "Break");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(nativeState, () => Object.values(nativeState.document.buttons)
      .some(card => card.startsWith("obs.brb;") && card.endsWith(";companion")),
    "OBS BRB saves a stable action without the current break token");
    await page.evaluate(events => window.__seedEspState(events), [
      { id: "text-button_order", state: "1,2,3" },
      { id: "select-screen__theme_mode", state: "Dark", value: "Dark" },
      { id: "text-button_1_config", state: "media.input_volume;Green;Microphone;Auto;;;companion_input_volume;;card_off_color=64AD54" },
      { id: "text-button_2_config", state: "media.input_volume;White;Microphone;Auto;;;companion_input_volume;;card_off_color=FFFFFF" },
      { id: "text-button_3_config", state: "media.input_mute;Mute;Microphone;Auto;;;companion_input_mute;;card_off_color=64AD54" },
    ]);
    await page.locator('.sp-main [data-slot="1"]').getByText("Green", { exact: true }).waitFor();
    const audioColours = () => page.locator(".sp-main > .sp-btn").evaluateAll(cards => cards.map(tile => {
      const fill = tile.querySelector(".sp-slider-fill");
      return [tile.style.backgroundColor, fill ? getComputedStyle(fill).backgroundColor : null];
    }));
    const expectedAudioColours = [
      ["rgb(100, 173, 84)", "rgb(162, 206, 152)"],
      ["rgb(255, 255, 255)", "rgb(191, 191, 191)"],
      ["rgb(100, 173, 84)", null],
    ];
    assert.deepEqual(await audioColours(), expectedAudioColours);
    await page.evaluate(() => window.__seedEspState([
      { id: "select-screen__theme_mode", state: "Light", value: "Light" },
    ]));
    assert.deepEqual(await audioColours(), expectedAudioColours);
    console.log("Mac and Windows Sound subtypes and guarded OBS cards passed picker and save checks.");
  } finally { await context.close(); }
}

async function assertMacLockCard(browser) {
  const testCase = CASES.find(item => item.slug === "guition-esp32-s3-4848s040");
  const nativeState = nativeConfigState(testCase.slug);
  nativeState.document.buttons = {
    1: "shortcut.command+control+q;Mac Lock;Lock;Auto;;;companion",
    2: "shortcut.command+control+q;Mac Lock;Lock;Auto;;;companion;;app_shortcut_preset=custom",
  };
  nativeState.document.settings.button_order = "1,2";
  nativeState.document.subpages = {};
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { nativeState });
  const page = await context.newPage();
  await installFakeEventSource(page);
  const modal = page.locator(".sp-settings-overlay.sp-visible .sp-settings-modal");
  const assertLockEditor = async () => {
    await modal.getByText("Lock Machine", { exact: true }).first().waitFor();
    assert.strictEqual(await modal.locator('[id$="shortcut-type"], [id$="shortcut-panel"], #sp-card-type-picker').count(), 0);
    await modal.getByRole("button", { name: "Card Settings", exact: true }).waitFor();
    await modal.getByRole("button", { name: "Background", exact: true }).waitFor();
  };
  const editCard = async slot => {
    await page.locator('.sp-main [data-slot="' + slot + '"]').click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
  };
  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await page.getByRole("tab", { name: "Layout", exact: true }).click();
    await seedNativeDocument(page, nativeState);
    await page.locator(".sp-main .sp-empty-cell").first().click();
    const shortcutOption = page.getByRole("button", { name: "Keyboard Shortcut card type", exact: true });
    await shortcutOption.locator(".mdi-keyboard-outline").waitFor();
    await page.getByRole("button", { name: "Lock Machine card type", exact: true }).click();
    await assertLockEditor();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(nativeState, () =>
      nativeState.document.buttons[3] === "shortcut.command+control+q;Lock Machine;Lock;Auto;;;companion_mac_lock",
    "Lock Machine saves as a dedicated card type");
    await editCard(1);
    await assertLockEditor();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.reload();
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await page.getByRole("tab", { name: "Layout", exact: true }).click();
    await seedNativeDocument(page, nativeState);
    await page.locator('.sp-main [data-slot="3"] .sp-btn-icon.mdi-lock').waitFor();
    await editCard(3);
    await assertLockEditor();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await editCard(2);
    await modal.getByRole("tablist", { name: "Keyboard shortcut type" }).waitFor();
    console.log("Lock Machine creation, legacy editing, reload and independent keyboard shortcuts passed.");
  } finally {
    await context.close();
  }
}

async function assertOnDemandShortcutSettings(browser, testCase) {
  if (testCase.slug !== "guition-esp32-s3-4848s040") return;
  const appId = "org.example.RemoteEditor";
  const finalCutId = "com.apple.FinalCut";
  const nativeState = nativeConfigState(testCase.slug);
  nativeState.document.buttons[1] = "shortcut.command+a;;Shortcut Command;Auto;;;companion;;";
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { nativeState, offlineFallback: true });
  const requests = [];
  let finishFinalCut;
  const finalCutPageReady = new Promise(resolve => { finishFinalCut = resolve; });
  let online = true;
  await context.route("**/connectors/status", route => route.fulfill({ json: {
    mac_companion: { available: true, configured: true, paired: true, connected: online },
  } }));
  await context.route("**/companion/actions", route => route.fulfill({ json: online ? [
    { id: appId, label: "Remote Editor" }, { id: finalCutId, label: "Final Cut Pro" },
  ] : [] }));
  await context.route(url => url.pathname === "/companion/shortcut-page", async route => {
    if (!online) return route.fulfill({ status: 404 });
    const { searchParams } = new URL(route.request().url());
    const id = searchParams.get("appId");
    const page = Number(searchParams.get("page"));
    requests.push([id, page]);
    assert(id === "index" || id === appId || id === finalCutId);
    if (id === finalCutId && page === 1) await finalCutPageReady;
    const application = id === "index" ? {
      applications: [{ appId, label: "Remote Editor" }, { appId: finalCutId, label: "Final Cut Pro" }],
    } : page === 0 ? {
      appId: id, label: id === appId ? "Remote Editor" : "Final Cut Pro", version: 1, catalog: false,
      shortcuts: [{ id: "0", label: "Open", shortcut: "command+o", icon: "Open File" }],
    } : {
      appId: id, shortcuts: [],
      moreShortcuts: [{ id: "72", label: "Focus next item", shortcut: "scoped.tab", icon: "Arrow Right" }],
    };
    return route.fulfill({ json: { catalogueVersion: 1, page, complete: id === "index" || page === 1, application } });
  });
  const page = await context.newPage();
  await installFakeEventSource(page);
  async function openCard() {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1&espdesktop_fallback=1`);
    await page.waitForFunction(() => window.__eventSources?.length > 0 && window.__ESPDESKTOP_USING_EMBEDDED__);
    await seedNativeDocument(page, nativeState);
    await page.locator('.sp-main [data-slot="1"]').click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
  }
  try {
    await openCard();
    await page.getByRole("tab", { name: "Application", exact: true }).click();
    const apps = page.locator('[id$="shortcut-catalog-app"]');
    await apps.locator(`option[value="${appId}"]`).waitFor({ state: "attached" });
    assert.deepEqual(requests, [["index", 0]]);
    const expandedPage = page.waitForRequest(request => {
      const { searchParams } = new URL(request.url());
      return searchParams.get("appId") === finalCutId && searchParams.get("page") === "1";
    });
    await apps.selectOption(finalCutId);
    await expandedPage;
    const loading = page.getByRole("status").filter({ hasText: "Loading keyboard shortcuts…" });
    await loading.waitFor();
    assert.equal(await page.getByRole("radiogroup", { name: "Keyboard shortcuts" }).getByRole("radio").count(), 0);
    finishFinalCut();
    await page.getByRole("radio", { name: /Focus next item/ }).waitFor();
    await loading.waitFor({ state: "hidden" });
    assert(await apps.evaluate(select => select === document.activeElement), "loading keeps focus on the app picker");
    await apps.selectOption(appId);
    const preset = page.getByRole("radio", { name: /Focus next item/ });
    await preset.check();
    assert.deepEqual(requests, [["index", 0], [finalCutId, 0], [finalCutId, 1], [appId, 0], [appId, 1]]);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(nativeState, () => String(nativeState.document.buttons[1]).includes("shortcut.scoped.tab"),
      "remote shortcut saves its actual keys");
    online = false;
    await openCard();
    assert.equal(await apps.inputValue(), appId);
    assert(await page.getByRole("radio", { name: /Focus next item/ }).isChecked());
    console.log("On-demand app discovery, shortcut loading and offline reopening passed.");
  } finally {
    finishFinalCut();
    await context.close();
  }
}

async function assertOBSAppCard(browser) {
  const testCase = CASES.find(item => item.slug === "guition-esp32-s3-4848s040");
  const fixture = nativeConfigState(testCase.slug);
  fixture.document.buttons = { 2: COPY_SHORTCUT };
  fixture.document.subpages = {};
  fixture.document.settings = { button_order: "2", web_onboarding_complete: "1" };
  const appId = "com.obsproject.obs-studio";
  const unsupportedAppId = "com.example.NoShortcuts";
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { nativeState: fixture });
  await context.route("**/companion/actions", route => route.fulfill({
    json: [{ id: appId, label: "OBS Studio" }, { id: unsupportedAppId, label: "No Shortcuts" }],
  }));
  await mockCompanionAppIcon(context, appId);
  try {
    const page = await context.newPage();
    await installFakeEventSource(page);
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
    await seedNativeDocument(page, fixture);
    await page.locator(".sp-main .sp-empty-cell").first().click();
    await chooseCardType(page, "OBS Studio");
    await page.getByRole("button", { name: "Open the OBS Studio App card type", exact: true })
      .locator("img.sp-card-type-app-icon").waitFor();
    await chooseCardType(page, "Open the OBS Studio App");
    const application = page.getByRole("combobox", { name: "Application", exact: true });
    await application.getByRole("option", { name: "OBS Studio", exact: true }).waitFor({ state: "attached" });
    assert.equal(await application.inputValue(), appId);
    const appSubpage = page.locator(".sp-app-subpage-settings");
    assert.equal(await appSubpage.getByRole("button", { name: "App Subpage", exact: true }).getAttribute("aria-expanded"), "true");
    assert.equal(await appSubpage.getByText("Add app subpage", { exact: true }).count(), 0);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    const { parseRawButtonConfig } = loadTypeScriptModule("src/webserver/model/card.ts");
    const savedApp = () => parseRawButtonConfig(fixture.document.buttons[1] || "");
    await waitForNativeState(fixture, () => savedApp().entity === appId &&
      fixture.document.subpages[1]?.includes("Edit Transform"), "save the OBS app and its default shortcuts");
    assert.equal(savedApp().type, "companion");
    assert.match(savedApp().options, /(?:^|,)app_shortcuts(?:,|$)/);
    await page.locator('.sp-main [data-slot="1"] .sp-subpage-badge').click();
    await page.locator(".sp-main").getByText("Edit Transform", { exact: true }).waitFor();
    await page.locator(".sp-main .sp-back-btn").click();
    const editSavedApp = async () => {
      await page.locator('.sp-main [data-slot="1"]').click({ button: "right" });
      await page.locator(".sp-ctx-menu").getByText("Edit Card", { exact: true }).click();
    };
    const save = page.getByRole("button", { name: "Save", exact: true });
    await editSavedApp();
    await application.selectOption(unsupportedAppId);
    assert.equal(await appSubpage.isVisible(), false);
    await save.click();
    await waitForNativeState(fixture, () => savedApp().entity === unsupportedAppId &&
      !fixture.document.subpages[1], "changing to an app without shortcuts saves a launcher only");
    assert.doesNotMatch(savedApp().options, /(?:^|,)app_shortcuts(?:,|$)/);

    await editSavedApp();
    await application.selectOption(appId);
    await save.click();
    await waitForNativeState(fixture, () => savedApp().entity === appId &&
      fixture.document.subpages[1]?.includes("Edit Transform"), "selecting a supported app adds its subpage automatically");
    console.log("The OBS app launcher, automatic shortcut subpage, and plain launcher checks passed.");
  } finally { await context.close(); }
}

async function assertOBSSceneCard(browser) {
  const testCase = CASES.find(item => item.slug === "guition-esp32-s3-4848s040");
  const fixture = nativeConfigState(testCase.slug);
  fixture.document.buttons = {
    1: "obs.replay.buffer;;Repeat;Auto;;;companion",
    2: "obs.status.program;;Monitor;Auto;;;companion",
  };
  fixture.document.settings.button_order = "1,2";
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { nativeState: fixture });
  const sceneUUID = "a51e30ff-0c88-418f-ac5a-fd2e33963c2b";
  const id = "obs.target." + sceneUUID;
  const mic = "obs.mute.69da3f8f-7f62-4abe-a594-4e40dd579858";
  const fader = "obs.level.69da3f8f-7f62-4abe-a594-4e40dd579858";
  let connectedToOBS = true;
  let studioModeOn = false;
  let replayBufferOn = false;
  let replaySave = "replay_ready";
  let recordingState = "Idle";
  let virtualCameraOn = false;
  let transitionName = "Fade";
  let takeOnProgram = false;
  const fadeTransition = "obs.transition.select." + "a".repeat(32);
  const cutTransition = "obs.transition.select." + "b".repeat(32);
  await context.route("**/companion/actions", route => route.fulfill({
    json: connectedToOBS ? [
      { id: (studioModeOn ? "obs.preview." : "obs.scene.") + sceneUUID, label: "Gameplay" },
      { id: id + "." + (studioModeOn ? "719a4778-fada-4bb3-aef6-1904669efae7" : "9ea47782-fada-4bb3-aef6-1904669efae7"), label: "Gameplay" },
      { id: mic, label: "Muted · Desk Mic" },
      { id: "obs.mute.45f44c62-1c70-4706-8930-f3ec000db026", label: "Unmuted · Master" },
      { id: fader, label: "Desk Mic" },
      takeOnProgram
        ? { id: "obs.take", label: "Take Live · Already on Program", obsState: "take_same_scene", obsAvailable: false }
        : { id: "obs.take.9ea47782-fada-4bb3-aef6-1904669efae7", label: "Take Live · Setup" },
      { id: "obs.studio.9ea47782-fada-4bb3-aef6-1904669efae7", label: studioModeOn ? "On" : "Off" },
      { id: "obs.multiview", label: "Multiview" },
      { id: "obs.transition.9ea47782-fada-4bb3-aef6-1904669efae7", label: transitionName },
      { id: fadeTransition + ".9ea47782-fada-4bb3-aef6-1904669efae7", label: "Fade" },
      { id: cutTransition + ".9ea47782-fada-4bb3-aef6-1904669efae7", label: "Cut" },
      { id: "obs.transition.selected", label: transitionName === "Fade" ? fadeTransition : cutTransition },
      { id: "obs.replay.buffer.9ea47782-fada-4bb3-aef6-1904669efae7", label: replayBufferOn ? "On" : "Off" },
      ...(replayBufferOn ? [{ id: "obs.replay", label: "Save Replay", obsState: replaySave }] : []),
      { id: "obs.status.record", label: "Recording · " + recordingState },
      { id: "obs.status.virtualcam", label: "Virtual Camera", obsState: virtualCameraOn ? "output_active" : "output_idle" },
      { id: "obs.status.program", label: "Program · Gameplay" },
    ] : [],
  }));
  const page = await context.newPage();
  await installFakeEventSource(page);
  try {
    await page.goto("http://espdesktop.test/" + testCase.slug + "?events=1");
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await page.getByRole("tab", { name: "Layout", exact: true }).click();
    await seedNativeDocument(page, fixture);
    const studioPicker = page.locator("select[id$='obs-studio']");
    const replayBufferTile = page.locator('.sp-main [data-slot="1"]');
    const programTile = page.locator('.sp-main [data-slot="2"]');
    const confirmation = page.locator("input[id$='obs-confirm-toggle']");
    const confirmationPanel = page.getByRole("button", { name: "Confirmation", exact: true });
    const confirmationDirection = page.locator(".sp-segment")
      .filter({ has: page.getByRole("button", { name: "Both", exact: true }) }).locator("button.active");
    const openConfirmation = async () => {
      assert.equal(await page.getByRole("button", { name: "Card Settings", exact: true }).getAttribute("aria-expanded"), "false");
      assert.equal(await confirmationPanel.getAttribute("aria-expanded"), "false");
      await confirmationPanel.click();
      await page.getByText("Confirmation Required", { exact: true }).waitFor();
    };
    const editCard = async tile => {
      await tile.click({ button: "right" });
      await page.locator(".sp-ctx-menu").getByText("Edit Card", { exact: true }).click();
    };
    await editCard(replayBufferTile);
    await openConfirmation();
    assert(await confirmation.isChecked());
    assert.equal(await confirmationDirection.textContent(), "Stop");
    await page.getByRole("button", { name: "Both", exact: true }).click();
    await page.getByLabel("Confirm Button", { exact: true }).fill("Proceed");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[1]?.includes("obs_confirm=both") &&
      fixture.document.buttons[1]?.includes("confirm_yes=Proceed"),
      "Replay Buffer saves confirmation for both directions and a custom button label");
    await programTile.getByText("Program", { exact: true }).waitFor();
    await editCard(programTile);
    assert.equal(await studioPicker.inputValue(), "obs.status.program", "existing Program cards reopen in Studio Mode");
    assert.equal(await page.getByLabel("Type", { exact: true }).inputValue(), "obs.status.program");
    assert.deepEqual(await studioPicker.locator("option").allTextContents(),
      ["Studio Mode", "Program scene", "Take Live", "Open Multiview"]);
    await page.keyboard.press("Escape");
    await page.locator(".sp-main .sp-empty-cell").first().click();
    const obsGroup = page.getByRole("button", { name: "OBS Studio card type", exact: true });
    const obsCards = page.locator('#sp-card-type-picker [data-card-type^="companion_obs"]');
    await obsGroup.waitFor();
    assert.equal(await obsCards.count(), 0, "individual OBS cards are absent from the top level");
    await obsGroup.click();
    const obsSections = page.locator("#sp-card-type-picker > section");
    assert.deepEqual(await obsSections.getByRole("heading").allTextContents(), ["Card types", "Grouped pages"]);
    const cardLabels = section => page.getByRole("region", { name: section, exact: true })
      .getByRole("button").evaluateAll(cards => cards.map(card => card.getAttribute("aria-label")));
    assert.deepEqual(await cardLabels("Card types"),
      ["Audio Controls", "Break", "Output Controls", "Replay Buffer", "Scene", "Studio Mode", "Transitions",
        "Open the OBS Studio App"]
        .map(label => label + " card type"));
    assert.deepEqual(await cardLabels("Grouped pages"),
      ["Audio", "Scenes", "Studio Control", "Transitions"].map(label => label + " card type"));
    assert((await obsCards.allTextContents()).every(copy => !/\bOBS\b/.test(copy)));
    assert.match(await page.getByRole("button", { name: "Output Controls card type", exact: true }).innerText(),
      /Control streaming, recording, and the virtual camera\./);
    assert.equal(await page.getByRole("button", { name: "Sound card type", exact: true }).count(), 0);
    await page.getByRole("button", { name: "Back to card types", exact: true }).click();
    assert.equal(await obsGroup.evaluate(group => document.activeElement === group), true);
    await chooseOBSCard(page, "Scene");
    const picker = page.locator("select[id$='obs-scene']");
    await picker.getByRole("option", { name: "Gameplay", exact: true }).waitFor({ state: "attached" });
    await programTile.getByText("Gameplay", { exact: true }).waitFor();
    await replayBufferTile.getByText("Replay Buffer", { exact: true }).waitFor();
    await replayBufferTile.getByText("Off", { exact: true }).waitFor();
    const replayBufferOff = await replayBufferTile.evaluate(tile => tile.style.backgroundColor);
    await picker.selectOption(id);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[3]?.startsWith(id + ";"),
      "The OBS scene saves under its mode-independent UUID without the action token");
    await page.locator('.sp-main [data-slot="3"] .mdi-image').waitFor();

    await page.locator(".sp-main .sp-empty-cell").first().click();
    await chooseOBSCard(page, "Audio Controls");
    const obsAudioType = page.locator('select[id$="obs-audio-type"]');
    assert.deepEqual(await obsAudioType.locator("option").allTextContents(), ["Level", "Input State", "Cough"]);
    await obsAudioType.selectOption({ label: "Input State" });
    const micPicker = page.locator("select[id$='obs-mic']");
    await micPicker.getByRole("option", { name: "Desk Mic", exact: true }).waitFor({ state: "attached" });
    assert.deepEqual(await micPicker.locator("option").allTextContents(), ["Select", "Desk Mic", "Master"]);
    await micPicker.selectOption(mic);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[4]?.startsWith(mic + ";"),
      "The OBS mic UUID saves as a Companion card");
    await page.locator('.sp-main [data-slot="4"] .mdi-microphone-off').waitFor();
    await page.locator(".sp-main .sp-empty-cell").first().click();
    await chooseOBSCard(page, "Studio Mode");
    await studioPicker.selectOption("obs.status.program");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[5]?.startsWith("obs.status.program;;Monitor;"),
      "A new Program indicator saves from the Studio Mode group");
    await editCard(page.locator('.sp-main [data-slot="5"]'));
    await studioPicker.selectOption("obs.take");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[5]?.startsWith("obs.take;;Arrow Right;"),
      "The Take Live card saves its default icon and stays free of transient tokens");
    const takeTile = page.locator('.sp-main [data-slot="5"]');
    await takeTile.getByText("Take Setup", { exact: true }).waitFor();
    await takeTile.getByText("Fade", { exact: true }).waitFor();

    await page.locator(".sp-main .sp-empty-cell").first().click();
    await chooseOBSCard(page, "Output Controls");
    const outputPicker = page.locator("select[id$='obs-output']");
    assert.deepEqual(await outputPicker.locator("option").allTextContents(), ["Streaming", "Recording", "Virtual Camera"]);
    await outputPicker.selectOption("obs.output.record");
    assert.equal(await outputPicker.inputValue(), "obs.output.record");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[6]?.startsWith("obs.output.record;"),
      "Recording Control saves the output ID");
    const recordingControl = page.locator('.sp-main [data-slot="6"]');
    await recordingControl.getByText("Record", { exact: true }).waitFor();
    await recordingControl.getByText("Idle", { exact: true }).waitFor();
    await recordingControl.locator(".mdi-stop-circle").waitFor();
    const recordingIdle = await recordingControl.evaluate(tile => getComputedStyle(tile).backgroundColor);
    await page.locator(".sp-main .sp-empty-cell").first().click();
    await chooseOBSCard(page, "Replay Buffer");
    const replayType = page.locator('select[id$="obs-replay-type"]');
    assert.equal(await replayType.inputValue(), "obs.replay");
    await replayType.selectOption("obs.replay.buffer");
    assert.equal(await replayType.inputValue(), "obs.replay.buffer");
    await replayType.selectOption("obs.replay");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[7]?.startsWith("obs.replay;"),
      "The OBS replay card saves a stable ID");
    const replayTile = page.locator('.sp-main [data-slot="7"]');
    await replayTile.getByText("Save Replay", { exact: true }).waitFor();
    await replayTile.getByText("Start Replay Buffer", { exact: true }).waitFor();

    await page.locator(".sp-main .sp-empty-cell").first().click();
    await chooseOBSCard(page, "Audio Controls");
    assert.equal(await obsAudioType.inputValue(), "companion_obs_fader");
    const faderPicker = page.locator("select[id$='obs-level']");
    await faderPicker.getByRole("option", { name: "Desk Mic", exact: true }).waitFor({ state: "attached" });
    await faderPicker.selectOption(fader);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[8]?.startsWith(fader + ";Desk Mic;"),
      "The OBS fader saves the selected input UUID and its unprefixed name");
    await editCard(page.locator('.sp-main [data-slot="8"]'));
    await faderPicker.getByRole("option", { name: "Desk Mic", exact: true }).waitFor({ state: "attached" });
    assert.equal(await faderPicker.inputValue(), fader);
    assert.equal(await obsAudioType.inputValue(), "companion_obs_fader");
    await page.locator(".sp-settings-overlay.sp-visible .sp-settings-close").click();

    await page.locator(".sp-main .sp-empty-cell").first().click();
    await chooseOBSCard(page, "Studio Mode");
    await openConfirmation();
    assert(await confirmation.isChecked());
    assert.equal(await confirmationDirection.textContent(), "Off");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[9]?.startsWith("obs.studio;"),
      "Studio Mode saves without the ephemeral OBS token");
    const studioTile = page.locator('.sp-main [data-slot="9"]');
    await studioTile.getByText("Studio Mode", { exact: true }).waitFor();
    await studioTile.getByText("Off", { exact: true }).waitFor();
    const studioOff = await studioTile.evaluate(tile => tile.style.backgroundColor);
    studioModeOn = true;
    replayBufferOn = true;
    await editCard(page.locator('.sp-main [data-slot="3"]'));
    await picker.getByRole("option", { name: "Gameplay", exact: true }).waitFor({ state: "attached" });
    assert.equal(await picker.inputValue(), id);
    await studioTile.getByText("On", { exact: true }).waitFor();
    assert.notEqual(await studioTile.evaluate(tile => tile.style.backgroundColor), studioOff);
    await replayBufferTile.getByText("On", { exact: true }).waitFor();
    assert.notEqual(await replayBufferTile.evaluate(tile => tile.style.backgroundColor), replayBufferOff);
    await replayTile.getByText("Ready", { exact: true }).waitFor();
    const replayReadyColor = await replayTile.evaluate(tile => tile.style.backgroundColor);
    await page.locator(".sp-settings-overlay.sp-visible .sp-settings-close").click();
    await studioTile.click({ button: "right" });
    await page.locator(".sp-ctx-menu").getByText("Delete", { exact: true }).click();
    await studioTile.waitFor({ state: "detached" });
    await page.locator(".sp-main .sp-empty-cell").first().click();
    await chooseOBSCard(page, "Transitions", "Card types");
    const transitionType = page.locator("select[id$='obs-transition-type']");
    assert.deepEqual(await transitionType.locator("option").allTextContents(), ["Cycle transitions", "Select a transition"]);
    assert.equal(await transitionType.inputValue(), "obs.transition");
    await confirmationPanel.waitFor({ state: "detached" });
    const transitionTitle = studioTile.locator(".sp-btn-label");
    const transitionDetail = studioTile.locator(".sp-obs-detail");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[9]?.startsWith("obs.transition;;Flip Horizontal;"),
      "Transition saves its own stable card and default icon");
    await studioTile.locator(".mdi-flip-horizontal").waitFor();
    assert.equal(await transitionTitle.innerText(), "Transition");
    assert.equal(await transitionDetail.innerText(), "Fade");
    transitionName = "Cut";
    takeOnProgram = true;
    replaySave = "replay_saving";
    recordingState = "Paused";
    await editCard(page.locator('.sp-main [data-slot="3"]'));
    await studioTile.getByText("Cut", { exact: true }).waitFor();
    await takeTile.getByText("Currently Live", { exact: true }).waitFor();
    assert.equal(await takeTile.locator(".sp-obs-detail").textContent(), "");
    assert.match(await takeTile.getAttribute("class"), /sp-obs-unavailable/);
    assert.equal(await transitionTitle.innerText(), "Transition");
    await replayTile.getByText("Saving", { exact: true }).waitFor();
    await recordingControl.getByText("Paused", { exact: true }).waitFor();
    await recordingControl.locator(".mdi-pause").waitFor();
    assert.notEqual(await recordingControl.evaluate(tile => getComputedStyle(tile).backgroundColor), recordingIdle);
    assert.equal(await replayTile.evaluate(tile => tile.style.backgroundColor), replayReadyColor);
    await page.locator(".sp-settings-overlay.sp-visible .sp-settings-close").click();
    replaySave = "replay_saved";
    await editCard(studioTile);
    await transitionType.selectOption("obs.transition.select.");
    const transitionPicker = page.getByLabel("OBS transition", { exact: true });
    await transitionPicker.getByRole("option", { name: "Fade", exact: true }).waitFor({ state: "attached" });
    await replayTile.getByText("Saved", { exact: true }).waitFor();
    assert.equal(await replayTile.evaluate(tile => tile.style.backgroundColor), replayReadyColor);
    assert.deepEqual(await transitionPicker.locator("option").allTextContents(), ["Select", "Fade", "Cut"]);
    await transitionPicker.selectOption(fadeTransition);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[9]?.startsWith(fadeTransition + ";Fade;"),
      "Dedicated transition card saves the selected transition without the action token");
    await studioTile.getByText("Fade", { exact: true }).waitFor();
    const transitionOffColor = await studioTile.evaluate(tile => tile.style.backgroundColor);
    transitionName = "Fade";
    replaySave = "replay_ready";
    await editCard(studioTile);
    await transitionPicker.getByRole("option", { name: "Fade", exact: true }).waitFor({ state: "attached" });
    await replayTile.getByText("Ready", { exact: true }).waitFor();
    assert.equal(await transitionPicker.inputValue(), fadeTransition);
    await page.waitForFunction(offColor =>
      document.querySelector('.sp-main [data-slot="9"]')?.style.backgroundColor !== offColor, transitionOffColor);
    await page.locator(".sp-settings-overlay.sp-visible .sp-settings-close").click();
    await editCard(recordingControl);
    await outputPicker.selectOption("obs.output.virtualcam");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[6]?.startsWith("obs.output.virtualcam;"),
      "Virtual Camera saves as an output control");
    await recordingControl.getByText("Virtual Camera", { exact: true }).waitFor();
    await recordingControl.getByText("Idle", { exact: true }).waitFor();
    await recordingControl.locator(".mdi-video-off").waitFor();
    const virtualCameraIdle = await recordingControl.evaluate(tile => getComputedStyle(tile).backgroundColor);
    virtualCameraOn = true;
    await editCard(page.locator('.sp-main [data-slot="3"]'));
    await recordingControl.getByText("Active", { exact: true }).waitFor();
    await recordingControl.locator(".mdi-video").waitFor();
    assert.notEqual(await recordingControl.evaluate(tile => getComputedStyle(tile).backgroundColor), virtualCameraIdle);
    await page.locator(".sp-settings-overlay.sp-visible .sp-settings-close").click();
    await editCard(programTile);
    await studioPicker.selectOption("obs.multiview");
    await confirmationPanel.waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[2]?.startsWith("obs.multiview;"),
      "Multiview saves as a Studio Mode action");
    await programTile.getByText("Multiview", { exact: true }).waitFor();
    await programTile.locator(".mdi-view-grid").waitFor();
    connectedToOBS = false;
    await editCard(page.locator('.sp-main [data-slot="3"]'));
    await picker.getByRole("option", { name: "Saved scene (unavailable)" }).waitFor({ state: "attached" });
    assert.equal(await picker.inputValue(), id);
    await replayBufferTile.getByText("Unavailable", { exact: true }).waitFor();
    assert.equal(await replayBufferTile.evaluate(tile => tile.style.backgroundColor), replayBufferOff);
    console.log("OBS scene, microphone, Take Live, status, replay, and fader card checks passed.");
  } finally {
    await context.close();
  }
}

async function assertWindowsShortcutSettings(browser, testCase) {
  if (testCase.slug !== "guition-esp32-s3-4848s040") return;
  const appId = "windows.abc123";
  const racingId = "windows.def456";
  const connectorsStatus = { onboarding_complete: true, mac_companion: {
    available: true, configured: true, paired: true, connected: true, platform: "windows",
  } };
  const nativeState = nativeConfigState(testCase.slug);
  nativeState.document.buttons[1] = "shortcut.command+enter;;Shortcut Command;Auto;;;companion";
  nativeState.document.buttons[3] = racingId + ";iRacing;Auto;Auto;;;companion;;app_shortcuts";
  nativeState.document.subpages[3] =
    "~B,1|companion,shortcut.scoped.f3,Relative,Bullet List,,,,,app_shortcut_preset=windows.def456%3A2";
  const context = await browser.newContext({ viewport: testCase.viewport });
  try {
    await installRoutes(context, testCase.slug, { nativeState, connectorsStatus });
    await context.route("**/companion/actions", route => route.fulfill({ json:
      connectorsStatus.mac_companion.platform === "windows" ? [
        { id: appId, label: "Google Chrome" },
        { id: racingId, label: "iRacing" },
        { id: "windows.no-presets", label: "No Presets" },
      ] : [{ id: "com.apple.Safari", label: "Safari" }],
    }));
    await context.route(url => url.pathname === "/companion/shortcut-page", route => route.fulfill({ status: 204 }));
    await context.route(url => url.pathname === "/companion/definitions", route => route.fulfill({
      json: { page: 0, hasMore: false, shortcutPlatform: "windows", definitions: [
        { kind: "application", definition: {
          appId: "windows.unapproved", label: "Unapproved App", version: 1, catalog: false,
          shortcuts: [{ id: "0", label: "Open", shortcut: "control+o", icon: "Open File" }],
        } },
        { kind: "application", definition: {
          appId, label: "Google Chrome", version: 1, catalog: false,
          shortcuts: [
            { id: "0", label: "New Tab", shortcut: "control+t", icon: "New Tab" },
            { id: "1", label: "Find", shortcut: "control+f", icon: "Search" },
          ],
        } },
        { kind: "application", definition: {
          appId: racingId, label: "iRacing", version: 1, catalog: false,
          shortcuts: [{ id: "2", label: "Relative", shortcut: "scoped.f3", icon: "Bullet List", group: "General / In-Car" }],
          moreShortcuts: [
            { id: "45", label: "Stop Replay", shortcut: "scoped.keypaddecimal", icon: "Stop", group: "Replay Controls" },
            { id: "116", label: "Add Camera", shortcut: "scoped.control+shift+insert", icon: "Plus", group: "Camera Editor" },
          ],
        } },
      ] },
    }));
    const page = await context.newPage();
    await installFakeEventSource(page);
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await seedNativeDocument(page, nativeState);
    const openShortcut = async () => {
      await page.locator('.sp-main [data-slot="1"]').click();
      await page.getByRole("button", { name: "Edit", exact: true }).click();
    };
    await openShortcut();
    const ctrl = page.getByRole("button", { name: "Ctrl", exact: true });
    await ctrl.waitFor();
    assert.strictEqual(await ctrl.getAttribute("aria-pressed"), "true");
    const key = page.locator('[id$="shortcut-key"]');
    assert.strictEqual(await key.inputValue(), "enter");
    assert.strictEqual(await key.locator(":checked").textContent(), "Enter");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    assert.match(nativeState.document.buttons[1], /^shortcut\.command\+enter;/);

    await openShortcut();
    await page.getByRole("tab", { name: "Application", exact: true }).click();
    const app = page.locator('[id$="shortcut-catalog-app"]');
    await app.locator(`option[value="${appId}"]`).waitFor({ state: "attached" });
    assert.deepStrictEqual(await app.locator("option").allTextContents(), ["Select", "Google Chrome", "iRacing"]);
    await app.selectOption(appId);
    assert.equal(await page.locator(".sp-shortcut-catalog-group").count(), 0, "Chrome keeps its flat picker");
    const preset = page.locator(".sp-light-tab-row").filter({ hasText: "New Tab" });
    assert.strictEqual(await preset.locator(".sp-shortcut-catalog-keys").textContent(), "Ctrl+T");
    assert.strictEqual(await preset.getByRole("radio").isVisible(), true);
    assert.strictEqual(await preset.locator(".sp-toggle").count(), 0);
    const find = page.getByRole("radio", { name: "Find Ctrl+F", exact: true });
    await find.check();
    await preset.click();
    assert.strictEqual(await find.isChecked(), false);
    assert.strictEqual(await preset.getByRole("radio").isChecked(), true);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(nativeState, () => nativeState.document.buttons[1].startsWith("shortcut.control+t;"),
      "Windows shortcut preset save");
    assert.match(nativeState.document.buttons[1], /app_shortcut_preset=windows\.abc123(?::|%3A)0/i);
    await page.locator('.sp-main [data-slot="3"] .sp-subpage-badge').click();
    await openShortcut();
    assert.equal(await page.getByRole("tab", { name: "Application", exact: true }).getAttribute("aria-selected"), "true");
    const groups = page.locator(".sp-shortcut-catalog-group");
    await groups.first().waitFor();
    assert.deepEqual(await groups.locator("h3").allTextContents(), ["General / In-Car", "Replay Controls", "Camera Editor"]);
    assert(await groups.nth(0).getByRole("radio", { name: "Relative F3", exact: true }).isChecked());
    const stopReplay = groups.nth(1).locator(".sp-light-tab-row").filter({ hasText: "Stop Replay" });
    const addCamera = groups.nth(2).locator(".sp-light-tab-row").filter({ hasText: "Add Camera" });
    assert.equal(await stopReplay.locator(".sp-shortcut-catalog-keys").textContent(), "Keypad .");
    assert.equal(await addCamera.locator(".sp-shortcut-catalog-keys").textContent(), "Ctrl+Shift+Insert");
    const search = page.locator('[id$="shortcut-catalog-search"]');
    await search.fill("Replay Controls");
    assert.deepEqual(await page.locator(".sp-shortcut-catalog-group:visible h3").allTextContents(), ["Replay Controls"]);
    await search.fill("Ctrl+Shift+Insert");
    assert.deepEqual(await page.locator(".sp-shortcut-catalog-group:visible h3").allTextContents(), ["Camera Editor"]);
    await search.clear();
    await page.getByRole("tab", { name: "Custom", exact: true }).click();
    assert.equal(await key.inputValue(), "f3");
    await key.selectOption("keypaddecimal");
    await page.getByRole("button", { name: "Shift", exact: true }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(nativeState, () => {
      const saved = decodeURIComponent(nativeState.document.subpages[3]);
      return saved.includes("shortcut.scoped.shift+keypaddecimal") && saved.includes("app_shortcut_preset=custom");
    }, "iRacing custom binding keeps its Windows application scope");
    await openShortcut();
    assert.equal(await key.inputValue(), "keypaddecimal");
    await page.locator(".sp-settings-close").click();
    await page.locator(".sp-back-btn .sp-back-hit").click();
    await openShortcut();
    await app.locator(`option[value="${appId}"]`).waitFor({ state: "attached" });
    delete connectorsStatus.mac_companion.platform;
    await app.locator('option[value="com.apple.Safari"]').waitFor({ state: "attached" });
    assert.strictEqual(await app.locator(`option[value="${appId}"]`).count(), 0,
      "a Mac connection hides even the saved Windows preset while its old catalogue is cached");
    assert.match(nativeState.document.buttons[1], /app_shortcut_preset=windows\.abc123(?::|%3A)0/i);
    console.log("Windows shortcut labels, saved Command alias, and filtering after a platform switch passed.");
  } finally {
    await context.close();
  }
}

async function assertDictationCard(browser, testCase) {
  if (testCase.slug !== "guition-esp32-s3-4848s040") return;
  const nativeState = nativeConfigState(testCase.slug);
  nativeState.document.buttons = { 2: COPY_SHORTCUT };
  nativeState.document.settings.button_order = "2";
  nativeState.document.subpages = {};
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { nativeState });
  const page = await context.newPage();
  await installFakeEventSource(page);
  const provider = page.getByLabel("Dictation app", { exact: true });
  const save = page.getByRole("button", { name: "Save", exact: true });
  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await page.getByRole("tab", { name: "Layout", exact: true }).click();
    await seedNativeDocument(page, nativeState);
    await page.locator(".sp-main .sp-empty-cell").first().click();
    await chooseCardType(page, "Dictate");
    assert.deepEqual(await provider.locator("option").allTextContents(), ["Choose an app", "Superwhisper", "Yogurt"]);
    await provider.selectOption("so.yogurt.app");
    await save.click();
    const savedDictation = () => Object.entries(nativeState.document.buttons)
      .find(([, card]) => card.includes("dictation_card"));
    await waitForNativeState(nativeState, () => /^shortcut\.global\.command\+shift\+space;Dictate;Microphone;/.test(
      savedDictation()?.[1] || ""), "Yogurt Dictation saves as a system-wide shortcut");
    const [slot] = savedDictation();
    const tile = page.locator(`.sp-main [data-slot="${slot}"]`);
    await tile.locator(".sp-btn-label").filter({ hasText: /^Dictate$/ }).waitFor();
    await tile.locator(".sp-btn-sublabel").filter({ hasText: /^Off$/ }).waitFor();
    await tile.click({ button: "right" });
    await page.locator(".sp-ctx-menu").getByText("Edit Card", { exact: true }).click();
    assert.equal(await provider.inputValue(), "so.yogurt.app");
    const behaviour = page.getByLabel("Button behaviour", { exact: true });
    assert.equal(await behaviour.inputValue(), "toggle");
    const key = page.getByLabel("Key", { exact: true });
    const control = page.getByRole("button", { name: "⌃ Control", exact: true });
    assert.equal(await key.inputValue(), "automatic");
    await control.click();
    await key.selectOption("d");
    await save.click();
    await waitForNativeState(nativeState, () => savedDictation()?.[1].startsWith("shortcut.global.yogurt.control+d;"),
      "Yogurt Dictation saves the custom shortcut");
    await tile.click({ button: "right" });
    await page.locator(".sp-ctx-menu").getByText("Edit Card", { exact: true }).click();
    assert.equal(await key.inputValue(), "d");
    assert.equal(await control.getAttribute("aria-pressed"), "true");
    await behaviour.selectOption("hold");
    await key.selectOption("fn");
    await save.click();
    await waitForNativeState(nativeState, () => savedDictation()?.[1].startsWith("shortcut.global.yogurt.fn;") &&
      savedDictation()[1].includes("dictation_hold"), "Yogurt Hold to talk saves Fn");
    await tile.click({ button: "right" });
    await page.locator(".sp-ctx-menu").getByText("Edit Card", { exact: true }).click();
    assert.equal(await key.inputValue(), "fn");
    await behaviour.selectOption("hold");
    await provider.selectOption("com.superduper.superwhisper");
    assert.equal(await behaviour.inputValue(), "hold");
    await save.click();
    await waitForNativeState(nativeState, () => /^shortcut\.global\.option\+space;Dictate;Microphone;/.test(
      savedDictation()?.[1] || "") && savedDictation()?.[0] === slot && savedDictation()[1].includes("dictation_hold"),
    "Editing the Dictation card keeps its type and saves Hold to talk with Superwhisper");
    await tile.locator(".sp-btn-sublabel").filter({ hasText: /^Push$/ }).waitFor();
  } finally {
    await context.close();
  }
}

async function assertShortcutIconSettings(browser, testCase) {
  if (testCase.slug !== "guition-esp32-s3-4848s040") return;
  const nativeState = nativeConfigState(testCase.slug);
  nativeState.document.buttons[1] = "shortcut.command+r;Reload;Refresh;Auto;;;companion;;app_shortcut_preset=com.apple.Safari%3A2";
  nativeState.document.buttons[4] = "com.apple.Safari;Safari;Auto;Auto;;;companion;;app_shortcuts";
  nativeState.document.subpages[4] = "~B,1|companion,shortcut.command%2Bl,Address,Keyboard";
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { nativeState });
  await context.route("**/connectors/status", route => route.fulfill({ json: {
    mac_companion: { available: true, configured: true, paired: true, connected: true },
  } }));
  await context.route("**/companion/actions", route => route.fulfill({ json: [
    { id: "com.apple.Safari", label: "Safari" },
  ] }));
  await mockCompanionAppIcon(context, "com.apple.Safari");
  const page = await context.newPage();
  await installFakeEventSource(page);

  const app = page.locator('[id$="shortcut-catalog-app"]');
  const cardSettings = page.getByRole("button", { name: "Card Settings", exact: true });
  const iconMode = page.getByRole("group", { name: "Icon", exact: true });
  const appIcon = iconMode.getByRole("button", { name: "App Icon", exact: true });
  const customIcon = iconMode.getByRole("button", { name: "Custom Icon", exact: true });
  const picker = page.getByRole("textbox", { name: "Choose an icon", exact: true });

  async function openIconSettings() {
    if (await cardSettings.getAttribute("aria-expanded") !== "true") await cardSettings.click();
  }
  async function editTile(tile) {
    await tile.click({ button: "right" });
    await page.locator(".sp-ctx-menu").getByText("Edit Card", { exact: true }).click();
    await openIconSettings();
  }
  async function selectShortcut(label) {
    await page.getByRole("searchbox", { name: "Find a keyboard shortcut…" }).fill(label);
    await page.getByRole("radio", { name: new RegExp("^" + label + " ") }).check();
    await openIconSettings();
  }
  async function addReaderShortcut() {
    await page.locator(".sp-main .sp-empty-cell").first().click();
    await chooseCardType(page, "Keyboard Shortcut");
    if (!await app.inputValue()) await app.selectOption("com.apple.Safari");
    await selectShortcut("Open Reader");
  }
  async function saveCard() {
    const before = nativeState.puts.length;
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(nativeState, () => nativeState.puts.length > before, "save shortcut appearance");
    await page.locator(".sp-settings-overlay").waitFor({ state: "hidden" });
  }
  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#sp-app");
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await seedNativeDocument(page, nativeState);

    await editTile(page.locator('.sp-main [data-slot="1"]'));
    assert.equal(await customIcon.getAttribute("aria-pressed"), "true", "existing presets keep their glyph");
    await page.locator(".sp-settings-close").click();

    await addReaderShortcut();
    assert.equal(await appIcon.getAttribute("aria-pressed"), "true", "standalone presets start with app artwork");
    assert.equal(await picker.isVisible(), false);
    await customIcon.click();
    await picker.fill("Timer");
    await page.locator(".sp-icon-option").getByText("Timer", { exact: true }).click();
    await selectShortcut("Reload");
    assert.equal(await customIcon.getAttribute("aria-pressed"), "true", "changing presets keeps the custom mode");
    assert.equal(await picker.inputValue(), "Timer");
    await appIcon.click();
    await selectShortcut("Open Reader");
    assert.equal(await appIcon.getAttribute("aria-pressed"), "true", "changing presets keeps the app mode");
    assert.equal(await picker.isVisible(), false);
    await saveCard();

    const standalone = page.locator(".sp-main [data-slot]").filter({
      has: page.getByText("Open Reader", { exact: true }),
    });
    await standalone.locator("img.sp-companion-app-icon").waitFor();
    assert.equal(await standalone.getAttribute("data-icon-size"), "small");
    await editTile(standalone);
    assert.equal(await appIcon.getAttribute("aria-pressed"), "true", "saved app artwork is restored");
    await customIcon.click();
    assert.equal(await picker.inputValue(), "Timer", "the custom glyph survives saving app artwork");
    await saveCard();
    await standalone.locator(".sp-btn-icon.mdi-timer-outline").waitFor();
    assert.equal(await standalone.locator("img.sp-companion-app-icon").count(), 0);

    await page.locator('.sp-main [data-slot="4"] .sp-subpage-badge').click();
    await addReaderShortcut();
    assert.equal(await customIcon.getAttribute("aria-pressed"), "true", "app subpage presets start with the glyph");
    assert.equal(await picker.isVisible(), true);
    await appIcon.click();
    assert.equal(await picker.isVisible(), false);
    await saveCard();
    await standalone.locator("img.sp-companion-app-icon").waitFor();
  } finally {
    await context.close();
  }
}

async function assertShortcutCatalogSettings(browser, testCase) {
  if (testCase.slug !== "guition-esp32-s3-4848s040") return;
  const nativeState = nativeConfigState(testCase.slug);
  nativeState.document.buttons[1] = "shortcut.command+a;;Shortcut Command;Auto;;;companion;;";
  nativeState.document.buttons[4] = "com.apple.Safari;Safari;Auto;Auto;;;companion;;app_shortcuts";
  nativeState.document.subpages[4] = "~B,1|companion,shortcut.command%2Bl,Address,Keyboard";
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { nativeState });
  await context.route("**/connectors/status", route => route.fulfill({ json: {
    mac_companion: { available: true, configured: true, paired: true, connected: true },
  } }));
  await context.route("**/companion/actions", route => route.fulfill({ json: [
    { id: "com.apple.Safari", label: "Safari" },
    { id: "com.apple.FinalCut", label: "Final Cut Pro" },
    { id: "com.tinyspeck.slackmacgap", label: "Slack" },
    { id: "com.openai.codex", label: "ChatGPT" },
    { id: "com.example.NoShortcuts", label: "No Shortcuts" },
  ] }));
  const page = await context.newPage();
  await installFakeEventSource(page);
  const toggles = ["Keyboard Shortcut", "Card Settings", /^(Custom Colours|Background)$/].map(name => page.getByRole("button", { name, exact: true }));
  const [shortcutToggle, settingsToggle, coloursToggle] = toggles;
  const panels = toggles.map(toggle => page.locator(".sp-disclosure").filter({ has: toggle }));
  const [shortcutPanel, settingsPanel, coloursPanel] = panels;
  async function openCard() {
    await page.locator('.sp-main [data-slot="1"]').click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await page.waitForSelector(".sp-settings-overlay.sp-visible");
  }
  async function saveCard() {
    const before = nativeState.puts.length;
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(nativeState, () => nativeState.puts.length > before, "shortcut card save");
  }
  async function assertPanelSpacing() {
    const [shortcut, settings, colours] = await Promise.all(panels.map(panel => panel.boundingBox()));
    const shortcutGap = settings.y - shortcut.y - shortcut.height;
    const coloursGap = colours.y - settings.y - settings.height;
    assert.ok(Math.abs(shortcutGap - 14) < 1 && Math.abs(coloursGap - 14) < 1,
      `Expected 14px shortcut panel gaps, got ${shortcutGap}px and ${coloursGap}px`);
  }
  async function assertPanelBottomPadding(panel, control, label) {
    const [box, field] = await Promise.all([panel.boundingBox(), control.boundingBox()]);
    const gap = box.y + box.height - field.y - field.height;
    assert.ok(Math.abs(gap - 25) < 1, `${label} should have 24px of bottom padding plus the border, got ${gap}px`);
  }
  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#sp-app");
    await page.waitForFunction(() => window.__eventSources && window.__eventSources.length > 0);
    await seedNativeDocument(page, nativeState);
    // The grid can replace the icon while loading the saved layout.
    await page.waitForFunction(expectedGlyph => {
      const icons = document.querySelectorAll('.sp-main [data-slot="1"] .mdi-apple-keyboard-command');
      return icons.length === 1 && getComputedStyle(icons[0], "::before").content.includes(expectedGlyph);
    }, String.fromCodePoint(0xF0633));
    await openCard();
    const type = page.getByRole("tablist", { name: "Keyboard shortcut type" });
    const custom = type.getByRole("tab", { name: "Custom", exact: true });
    const application = type.getByRole("tab", { name: "Application", exact: true });
    const app = page.locator('[id$="shortcut-catalog-app"]');
    const action = page.locator('[id$="shortcut-catalog-action"]');
    const search = page.getByRole("searchbox", { name: "Find a keyboard shortcut…" });
    const rows = action.getByRole("radio");
    const selected = action.getByRole("radio", { checked: true });
    const preset = value => action.locator(`input[value="${value}"]`);
    async function selectPreset(value) {
      await preset(value).check();
      assert.strictEqual(await selected.count(), 1, "only one shortcut is selected");
      assert.strictEqual(await selected.inputValue(), value);
    }
    assert.deepStrictEqual(await type.getByRole("tab").allTextContents(), ["Application", "Custom"]);
    assert.strictEqual(await custom.getAttribute("aria-selected"), "true", "existing custom shortcuts open the Custom tab");
    assert.strictEqual(await page.locator('[id$="companion-shortcut"]').count(), 0, "the recording field is removed");
    await custom.press("ArrowLeft");
    assert.strictEqual(await application.getAttribute("aria-selected"), "true");
    assert(await application.evaluate(tab => tab === document.activeElement), "arrow keys focus the selected tab");
    assert(await page.getByRole("tabpanel", { name: "Application" }).isVisible());
    assert.strictEqual(await shortcutPanel.locator('[id$="shortcut-catalog-app"]').count(), 1);
    await shortcutToggle.click();
    assert.strictEqual(await app.isVisible(), false);
    assert.strictEqual(await action.isVisible(), false);
    await assertPanelSpacing();
    await shortcutToggle.click();
    await assertPanelBottomPadding(shortcutPanel, app, "Application app field");
    await assertPanelSpacing();
    assert.strictEqual(await action.isVisible(), false, "choose an app first");
    assert.strictEqual(await search.isVisible(), false, "search appears after choosing an app");
    await app.locator('option[value="com.apple.Safari"]').waitFor({ state: "attached" });
    assert.deepStrictEqual(await app.locator("option").allTextContents(),
      ["Select", "ChatGPT", "Final Cut Pro", "Safari", "Slack"],
      "the Mac picker lists only enabled apps with presets");
    await app.selectOption("com.apple.Safari");
    assert.strictEqual(await shortcutPanel.locator('[id$="shortcut-catalog-action"]').count(), 1);
    const safariTemplate = JSON.parse(fs.readFileSync(
      path.join(ROOT, "product", "v2", "app_shortcuts", "safari.json"),
      "utf8",
    ));
    const safariShortcutCount = safariTemplate.shortcuts.length + (safariTemplate.safariShortcuts?.length || 0) + (safariTemplate.moreShortcuts?.length || 0);
    await rows.first().waitFor();
    assert.strictEqual(await rows.count(), safariShortcutCount, "all Safari shortcuts are listed");
    await assertPanelBottomPadding(shortcutPanel, action, "Application Shortcut list");
    const reloadPreset = "app_shortcut_preset=com.apple.Safari%3A2";
    for (const query of ["reload", "Cmd+R", "⌘R"]) {
      await search.fill(query);
      assert((await rows.count()) < safariShortcutCount);
      assert(await action.getByRole("radio", { name: "Reload ⌘R", exact: true }).isVisible(), query);
    }
    await search.fill("ctrl shift tab");
    assert(await action.getByRole("radio", { name: "Previous Tab ⌃⇧Tab", exact: true }).isVisible());
    await search.fill("tab");
    assert(await action.getByRole("radio", { name: "Next Field Tab", exact: true }).isVisible());
    await search.fill("zzzz");
    await page.getByRole("status").filter({ hasText: "No matching keyboard shortcuts" }).waitFor();
    assert.strictEqual(await rows.count(), 0);
    const beforeInvalidSave = nativeState.puts.length;
    await page.getByRole("button", { name: "Save", exact: true }).click();
    assert.strictEqual(nativeState.puts.length, beforeInvalidSave, "incomplete catalog choice cannot save");
    await search.fill("reload");
    await selectPreset(reloadPreset);
    assert(await preset(reloadPreset).evaluate(input => input === document.activeElement),
      "choosing a shortcut retains keyboard focus");
    assert.strictEqual(await search.inputValue(), "reload", "choosing a shortcut keeps the filter");
    await search.fill("zzzz");
    assert.strictEqual(await rows.count(), 0, "nonmatching rows are hidden");
    await search.fill("");
    assert.strictEqual(await selected.inputValue(), reloadPreset, "filtering keeps the selected shortcut");
    assert.strictEqual(await rows.count(), safariShortcutCount);
    const newTab = action.getByRole("radio", { name: "New Tab ⌘T", exact: true });
    await newTab.press("Space");
    assert(await newTab.isChecked(), "keyboard selection activates the new shortcut");
    assert(await newTab.evaluate(input => {
      const list = input.closest(".sp-shortcut-catalog-list");
      const style = getComputedStyle(input);
      const outlineOutset = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
      const clipLeft = list.getBoundingClientRect().left + list.clientLeft;
      const radio = input.getBoundingClientRect();
      return input === document.activeElement && style.outlineStyle !== "none" &&
        radio.left - outlineOutset >= clipLeft && radio.right + outlineOutset <= clipLeft + list.clientWidth;
    }), "the focused shortcut radio's outline fits inside the scrolling list");
    assert.strictEqual(await preset(reloadPreset).isChecked(), false, "selecting a new shortcut clears the previous one");
    await selectPreset(reloadPreset);
    await saveCard();
    assert(String(nativeState.document.buttons[1]).includes("app_shortcut_preset=com.apple.Safari%3A2"));
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector("#sp-app");
    await page.waitForFunction(() => window.__eventSources && window.__eventSources.length > 0);
    await seedNativeDocument(page, nativeState);
    await openCard();
    assert.strictEqual(await application.getAttribute("aria-selected"), "true", "saved presets open the Application tab");
    await application.click();
    assert.strictEqual(await app.inputValue(), "com.apple.Safari");
    assert.strictEqual(await selected.inputValue(), reloadPreset);
    const slack = require("../product/v2/app_shortcuts/slack.json");
    const slackPreset = "app_shortcut_preset=" + slack.appId + "%3A" + slack.shortcuts[0].id;
    await app.selectOption("com.apple.FinalCut");
    await rows.first().waitFor();
    assert((await rows.count()) > 350, "Final Cut Pro has a large catalog");
    await search.fill("blade at playhead");
    assert.strictEqual(await rows.count(), 1);
    assert(await action.getByRole("radio", { name: "Blade at Playhead ⌘B", exact: true }).isVisible());
    await search.fill("Cmd+B");
    assert(await action.getByRole("radio", { name: "Blade at Playhead ⌘B", exact: true }).isVisible());
    await search.fill("reload");
    await app.selectOption(slack.appId);
    assert.strictEqual(await search.inputValue(), "", "switching apps clears the filter");
    assert.strictEqual(await application.getAttribute("aria-selected"), "true", "changing apps keeps the Application tab selected");
    await selectPreset(slackPreset);
    await saveCard();
    assert(String(nativeState.document.buttons[1]).includes(slackPreset));
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector("#sp-app");
    await page.waitForFunction(() => window.__eventSources && window.__eventSources.length > 0);
    await seedNativeDocument(page, nativeState);
    await openCard();
    assert.strictEqual(await application.getAttribute("aria-selected"), "true");
    assert.strictEqual(await app.inputValue(), slack.appId);
    assert.strictEqual(await selected.inputValue(), slackPreset);
    await custom.click();
    assert(await page.getByRole("tabpanel", { name: "Custom" }).isVisible());
    await page.locator('[id$="shortcut-key"]').selectOption("a");
    await saveCard();
    await openCard();
    assert.strictEqual(await custom.getAttribute("aria-selected"), "true", "Custom tab selection survives save");
    assert.strictEqual(await page.locator('[id$="shortcut-key"]').inputValue(), "a");
    assert.strictEqual(await shortcutPanel.locator('[id$="shortcut-key"]').count(), 1, "key is inside Shortcut panel");
    assert.strictEqual(await shortcutPanel.getByRole("group", { name: "Keyboard shortcut modifiers" }).count(), 1, "modifiers are inside Shortcut panel");
    await shortcutToggle.click();
    assert.strictEqual(await shortcutPanel.locator('[id$="shortcut-key"]').isVisible(), false);
    await assertPanelSpacing();
    await shortcutToggle.click();
    const modifiers = page.getByRole("group", { name: "Keyboard shortcut modifiers" });
    const command = modifiers.getByRole("button", { name: "⌘ Command", exact: true });
    const shift = modifiers.getByRole("button", { name: "⇧ Shift", exact: true });
    const control = modifiers.getByRole("button", { name: "⌃ Control", exact: true });
    const key = page.locator('[id$="shortcut-key"]');
    await settingsToggle.click();
    const icon = settingsPanel.getByRole("textbox", { name: "Icon", exact: true });
    await coloursToggle.click();
    const activeColour = coloursPanel.getByRole("group", { name: "Active state colour", exact: true });
    const swatches = coloursPanel.getByRole("group", { name: "Active state colour presets", exact: true });
    await assertPanelBottomPadding(coloursPanel, activeColour, "Matching active colour");
    await activeColour.getByRole("button", { name: "Custom", exact: true }).click();
    for (const viewport of [testCase.viewport, { width: 360, height: 740 }]) {
      await page.setViewportSize(viewport);
      await assertPanelSpacing();
      await assertPanelBottomPadding(shortcutPanel, key, "Key field");
      await assertPanelBottomPadding(settingsPanel, icon, "Icon field");
      await assertPanelBottomPadding(coloursPanel, swatches, "Custom active colour swatches");
      const [modifierBounds, keyBounds] = await Promise.all([modifiers.boundingBox(), key.boundingBox()]);
      assert.ok(Math.abs(modifierBounds.x - keyBounds.x) < 1, "Modifier buttons and the Key field align");
    }
    await page.setViewportSize(testCase.viewport);
    await activeColour.getByRole("button", { name: "Matching", exact: true }).click();
    await coloursToggle.click();
    assert.strictEqual(await command.getAttribute("aria-pressed"), "true", "saved shortcut restores modifier buttons");
    assert.strictEqual(await key.inputValue(), "a", "saved shortcut restores key selector");
    await key.selectOption("w");
    assert.strictEqual(await key.inputValue(), "w");
    await saveCard();
    await openCard();
    assert.strictEqual(await key.inputValue(), "w", "click-built Command-W survives save");
    assert.strictEqual(await command.getAttribute("aria-pressed"), "true");
    await command.click();
    await shift.click();
    const beforeInvalidCustomSave = nativeState.puts.length;
    await page.getByRole("button", { name: "Save", exact: true }).click();
    assert.strictEqual(nativeState.puts.length, beforeInvalidCustomSave, "Shift-only combinations cannot save");
    await control.click();
    await key.selectOption("tab");
    assert.strictEqual(await key.inputValue(), "tab");
    await key.selectOption("keybracketleft");
    assert.strictEqual(await key.inputValue(), "keybracketleft");
    await key.selectOption("f12");
    await saveCard();
    await openCard();
    assert.strictEqual(await key.inputValue(), "f12");
    assert.strictEqual(await control.getAttribute("aria-pressed"), "true");
    assert.strictEqual(await shift.getAttribute("aria-pressed"), "true");
    await key.selectOption("");
    const beforeMissingKeySave = nativeState.puts.length;
    await page.getByRole("button", { name: "Save", exact: true }).click();
    assert.strictEqual(nativeState.puts.length, beforeMissingKeySave, "a modifier without a key cannot save");

    await page.locator(".sp-settings-close").click();
    await page.getByRole("tab", { name: "Layout", exact: true }).click();
    const addShortcut = async () => {
      await page.locator(".sp-main .sp-empty-cell").first().click();
      await chooseCardType(page, "Keyboard Shortcut");
    };
    await addShortcut();
    assert.strictEqual(await application.getAttribute("aria-selected"), "true", "new shortcuts start on Application");
    assert.strictEqual(await app.inputValue(), "", "new shortcuts on the main grid start without an app");
    await page.locator(".sp-settings-close").click();
    await page.locator('.sp-main [data-slot="4"] .sp-subpage-badge').click();
    await addShortcut();
    assert.strictEqual(await application.getAttribute("aria-selected"), "true");
    assert.strictEqual(await app.inputValue(), "com.apple.Safari", "new shortcuts start with the page's app");
    assert.strictEqual(await selected.count(), 0, "the user still chooses a shortcut");
    await rows.first().waitFor();
    assert.strictEqual(await rows.count(), safariShortcutCount);
    await search.fill("new tab");
    assert(await action.getByRole("radio", { name: "New Tab ⌘T", exact: true }).isVisible());
    await app.selectOption("");
    assert.strictEqual(await app.inputValue(), "", "the app selection can be cleared");
    await app.selectOption(slack.appId);
    await custom.click();
    assert(await page.getByRole("tabpanel", { name: "Custom" }).isVisible());
    await application.click();
    assert.strictEqual(await app.inputValue(), slack.appId, "switching tabs retains the user's app choice");
    await selectPreset(slackPreset);
    await saveCard();
    const savedSubpage = nativeState.document.subpages[4];
    assert(decodeURIComponent(savedSubpage).includes(slackPreset), "the saved shortcut keeps the selected preset");
    await addShortcut();
    assert.strictEqual(await app.inputValue(), "com.apple.Safari", "each new card starts with the page's app");
    await page.locator(".sp-settings-close").click();
    await page.locator(".sp-back-btn .sp-back-hit").click();
    await page.locator('.sp-main [data-slot="3"] .sp-subpage-badge').click();
    await addShortcut();
    assert.strictEqual(await application.getAttribute("aria-selected"), "true", "generic subpages start on Application too");
    assert.strictEqual(await app.inputValue(), "", "generic subpages start without an app");

  } finally {
    await context.close();
  }
}

async function assertCompanionShortcutSettings(browser, testCase) {
  if (testCase.slug !== "guition-esp32-s3-4848s040") return;
  const nativeState = nativeConfigState(testCase.slug);
  nativeState.document.buttons[1] =
    "com.apple.Safari;Safari;Shortcut Command;Auto;;;companion;;app_shortcuts";
  nativeState.document.subpages[1] = "~B,1,2,3,4,5,6,7,8|" +
    require("../product/v2/app_shortcuts/safari.json").shortcuts.slice(0, 8).map(shortcut =>
      ["companion", "shortcut." + shortcut.shortcut, shortcut.label, shortcut.icon].join(",")
    ).join("|");
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { nativeState });
  const page = await context.newPage();
  await installFakeEventSource(page);
  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForSelector("#sp-app");
    await page.waitForFunction(
      () => window.__eventSources && window.__eventSources.length > 0,
    );
    await seedNativeDocument(page, nativeState);
    const commandIcon = page.locator('.sp-main [data-slot="1"] .mdi-apple-keyboard-command');
    await commandIcon.waitFor({ state: "visible" });
    await page.waitForFunction(() => {
      const element = document.querySelector('.sp-main [data-slot="1"] .mdi-apple-keyboard-command');
      return element && getComputedStyle(element, "::before").content === '"' + String.fromCodePoint(0xF0633) + '"';
    });
    assert.strictEqual(
      await page.evaluate(() => getComputedStyle(document.querySelector('.sp-main [data-slot="1"] .mdi-apple-keyboard-command'), "::before").content),
      '"' + String.fromCodePoint(0xF0633) + '"',
      "saved Command cards render the bundled MDI glyph",
    );
    const appCard = page.locator('.sp-main [data-slot="1"]');
    await appCard.click({ button: "right" });
    const menu = page.locator(".sp-ctx-menu");
    assert.strictEqual(await menu.getByText("Keyboard Shortcut List", { exact: true }).count(), 0,
      "the shortcut editor is available inside app subpages");
    await menu.getByText("Edit Card", { exact: true }).click();
    await page.waitForSelector(".sp-settings-overlay.sp-visible");

    const cardSettings = page.locator(".sp-settings-modal .sp-disclosure").filter({
      has: page.locator(".sp-disclosure-button", { hasText: "Card Settings" }),
    }).first();
    if (await cardSettings.locator(".sp-disclosure-button").first().getAttribute("aria-expanded") !== "true") {
      await cardSettings.locator(".sp-disclosure-button").first().click();
    }
    assert.strictEqual(await cardSettings.locator(".sp-icon-picker-preview").count(), 0,
      `${testCase.name}: Mac app cards use app artwork instead of an icon picker`);
    assert.strictEqual(await cardSettings.getByRole("combobox", { name: "Mac app icon size", exact: true }).count(), 0,
      `${testCase.name}: automatic app icons have no manual size control`);

    const panels = page.locator(".sp-settings-modal .sp-panel > .sp-disclosure");
    const panelLabels = await panels.locator(".sp-disclosure-button > span:first-child").allTextContents();
    assert(
      panelLabels.includes("Card Settings") && panelLabels.includes("App Subpage"),
      `${testCase.name}: App Subpage should be a separate panel beside Card Settings`,
    );
    const appSubpage = panels.filter({ hasText: "App Subpage" }).first();
    await appSubpage.locator(".sp-disclosure-button").click();
    const rows = appSubpage.locator(".sp-light-tab-row");
    const safariTemplate = JSON.parse(fs.readFileSync(
      path.join(ROOT, "product", "v2", "app_shortcuts", "safari.json"),
      "utf8",
    ));
    const safariShortcuts = [...safariTemplate.shortcuts, ...(safariTemplate.safariShortcuts ?? []), ...(safariTemplate.moreShortcuts ?? [])];
    const safariShortcutLabel = (id) =>
      safariShortcuts.find((shortcut) => shortcut.id === String(id)).label;
    const toggleList = appSubpage.getByRole("button", { name: /Show (all|fewer) keyboard shortcuts/ });
    const toggleActions = appSubpage.locator(".sp-app-subpage-shortcut-actions");
    const visibleRows = appSubpage.locator(".sp-light-tab-row:visible");
    assert.strictEqual(await visibleRows.count(), 20);
    assert.strictEqual(await toggleList.getAttribute("aria-expanded"), "false");
    const assertToggleBelowRows = async () => {
      assert.strictEqual(await visibleRows.last().evaluate(row => getComputedStyle(row).borderBottomWidth), "0px");
      assert.strictEqual(await visibleRows.first().evaluate(row => getComputedStyle(row).borderBottomWidth), "1px");
      assert.strictEqual(await toggleActions.evaluate(el => getComputedStyle(el).borderTopWidth), "1px");
      const lastRow = await visibleRows.last().boundingBox();
      const actions = await toggleActions.boundingBox();
      const toggle = await toggleList.boundingBox();
      assert(actions.y >= lastRow.y + lastRow.height && toggle.y > actions.y,
        "the divider separates the visible rows from the button");
      assert(actions.y + actions.height > toggle.y + toggle.height, "the button has space below it");
    };
    await assertToggleBelowRows();
    const filter = appSubpage.getByRole("searchbox", { name: "Find a keyboard shortcut…" });
    const lastShortcut = safariShortcuts.at(-1);
    await filter.fill(lastShortcut.label);
    assert(!(await toggleActions.isVisible()), "search hides the button and its divider");
    assert(await rows.filter({ has: page.getByText(lastShortcut.label, { exact: true }) }).last().isVisible(),
      "search includes shortcuts beyond the first 20");
    await filter.clear();
    assert.strictEqual(await visibleRows.count(), 20);
    await toggleList.click();
    assert.strictEqual(await visibleRows.count(), safariShortcuts.length);
    assert.strictEqual(await toggleList.getAttribute("aria-expanded"), "true");
    await assertToggleBelowRows();
    await toggleList.click();
    assert.strictEqual(await visibleRows.count(), 20);
    await toggleList.click();

    const modal = page.locator(".sp-settings-modal");
    const body = modal.locator(".sp-config > .sp-panel");
    const footer = modal.locator(".sp-btn-row--save");
    for (const viewport of [testCase.viewport, { width: 360, height: 640 }]) {
      await page.setViewportSize(viewport);
      await body.evaluate(el => { el.scrollTop = 0; });
      assert(await body.evaluate(el => {
        const modal = el.closest(".sp-settings-modal");
        const bounds = el.getBoundingClientRect();
        const style = getComputedStyle(modal);
        const edges = modal.getBoundingClientRect();
        return getComputedStyle(el).borderRadius === "0px" &&
          Math.abs(bounds.left - edges.left - parseFloat(style.borderLeftWidth)) < 1 &&
          Math.abs(edges.right - bounds.right - parseFloat(style.borderRightWidth)) < 1;
      }), "the square scrolling area extends to the modal's inside edges");
      const beforeScroll = await footer.boundingBox();
      await body.evaluate(el => { el.scrollTop = el.scrollHeight; });
      assert(await body.evaluate(el => el.scrollTop) > 0, "the settings body scrolls");
      const lastSection = body.locator(".sp-disclosure").last();
      const panelBounds = await body.boundingBox();
      const lastBounds = await lastSection.boundingBox();
      assert(panelBounds.y + panelBounds.height - (lastBounds.y + lastBounds.height) >= 11,
        "the last section scrolls fully into view with space below it");
      assert.deepStrictEqual(await footer.boundingBox(), beforeScroll, "the action row stays fixed while settings scroll");
      for (const control of [".sp-delete-btn", ".sp-edit-subpage-btn", ".sp-save-btn"]) {
        assert(await footer.locator(control).evaluate(el => {
          const bounds = el.getBoundingClientRect();
          return bounds.top >= 0 && bounds.bottom <= window.innerHeight &&
            el.contains(document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2));
        }), control + " is visible and clickable while the body is scrolled");
      }
    }
    await page.setViewportSize(testCase.viewport);
    await body.evaluate(el => { el.scrollTop = 0; });

    assert.deepStrictEqual(
      await rows.locator(".sp-light-tab-label").allTextContents(),
      safariShortcuts.map((shortcut) => shortcut.label),
      `${testCase.name}: Safari should expose its reorderable shortcut list`,
    );
    await filter.fill("Reload");
    assert(await rows.filter({ hasText: safariShortcutLabel(2) }).first().isVisible());
    assert(!(await rows.filter({ hasText: safariShortcutLabel(3) }).first().isVisible()));
    assert.strictEqual(await visibleRows.last().evaluate(row => getComputedStyle(row).borderBottomWidth), "0px",
      "the last filtered shortcut has no trailing divider");
    await filter.clear();
    assert.strictEqual(await rows.locator(".sp-light-tab-move").count(), 0, "shortcuts use drag handles to reorder");
    const drag = rows.locator('[aria-label="Drag ' + safariShortcutLabel(3) + '"]').first();
    assert.strictEqual(await drag.getAttribute("tabindex"), "0", "the drag handle is keyboard accessible");
    await drag.press("ArrowUp");
    assert.strictEqual(await rows.nth(2).getAttribute("data-tab"), "3", "Arrow Up reorders the shortcut");
    assert(await drag.evaluate(handle => handle === document.activeElement), "the moved handle retains focus");
    await page.keyboard.press("ArrowDown");
    assert.strictEqual(await rows.nth(3).getAttribute("data-tab"), "3", "Arrow Down reorders the shortcut");
    await drag.dragTo(appSubpage.locator('.sp-light-tab-row[data-tab="2"]'), {
      targetPosition: { x: 16, y: 6 },
    });
    assert.strictEqual(
      await appSubpage.locator(".sp-disclosure-button").getAttribute("aria-expanded"),
      "true",
      `${testCase.name}: App subpage stays open after reordering`,
    );
    await page.locator("#sp-inp-companion-shortcut-1").evaluate((input) => input.click());
    assert.strictEqual(
      await appSubpage.locator(".sp-disclosure-button").getAttribute("aria-expanded"),
      "true",
      `${testCase.name}: App subpage stays open after toggling a shortcut`,
    );
    assert.strictEqual(await toggleList.getAttribute("aria-expanded"), "true", "expanded list stays open after edits");
    const enabledOrder = ["0", "3", "2", "4", "5", "6", "7"];
    const disabledLabels = safariShortcuts.filter(shortcut => !enabledOrder.includes(shortcut.id))
      .map(shortcut => shortcut.label);
    assert.deepStrictEqual(
      await appSubpage.locator(".sp-light-tab-label").allTextContents(),
      [...enabledOrder.map(safariShortcutLabel), ...disabledLabels],
      `${testCase.name}: disabled shortcuts should follow enabled shortcuts after rerender`,
    );
    const beforeSave = nativeState.puts.length;
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(
      nativeState,
      () => nativeState.puts.length > beforeSave &&
        String(nativeState.document.buttons[1] || "").includes("app_shortcuts_tabs=0%7C3%7C2%7C4%7C5%7C6%7C7"),
      `${testCase.name}: shortcut selection save`,
    );
    const subpage = String(nativeState.document.subpages && nativeState.document.subpages[1] || "");
    assert(
      subpage.includes("shortcut.command+keybracketleft") &&
        subpage.includes("shortcut.command+t") &&
        subpage.includes("shortcut.command+r") &&
        subpage.includes("shortcut.command+w") &&
        subpage.includes("shortcut.command+f") &&
        subpage.includes("shortcut.command+l") &&
        subpage.includes("shortcut.command+shift+keybackslash") &&
        !subpage.includes("shortcut.command+keybracketright"),
      `${testCase.name}: saving should generate only enabled shortcuts`,
    );
    const appWithoutShortcutSelection = (value) => {
      const card = parseRawButtonConfig(value);
      return { ...card, options: setConfigOptionValue(card.options, "app_shortcuts_tabs", "") };
    };
    const parentBefore = appWithoutShortcutSelection(nativeState.document.buttons[1]);
    await appCard.locator(".sp-subpage-badge").click();
    const shortcutCard = page.locator('.sp-main [data-slot="1"]');
    const dialog = page.locator(".sp-settings-modal");
    const showShortcuts = async (target = shortcutCard) => {
      await target.click({ button: "right" });
      await menu.getByText("Keyboard Shortcut List", { exact: true }).click();
      await dialog.getByText("Edit Keyboard Shortcuts", { exact: true }).waitFor();
    };
    await showShortcuts();
    const dialogRows = dialog.locator(".sp-light-tab-row:visible");
    assert.strictEqual(await dialogRows.count(), safariShortcuts.length, "the standalone editor shows every shortcut");
    assert.strictEqual(await dialog.getByRole("button", { name: /Show (all|fewer) keyboard shortcuts/ }).count(), 0);
    const dialogSearch = dialog.getByRole("searchbox", { name: "Find a keyboard shortcut…" });
    await dialogSearch.fill(safariShortcutLabel(0));
    assert(await dialogRows.count() < safariShortcuts.length, "search still filters the standalone list");
    await dialogSearch.clear();
    assert.strictEqual(await dialogRows.count(), safariShortcuts.length, "clearing search restores the full list");
    assert.strictEqual(await dialog.getByText("Card Settings", { exact: true }).count(), 0);
    assert.strictEqual(await dialog.getByText("Add app subpage", { exact: true }).count(), 0);
    const back = dialog.getByRole("checkbox", { name: safariShortcutLabel(0), exact: true });
    assert(await back.isChecked(), "the shortcut editor reads the existing page selection");
    await back.evaluate(input => input.click());
    const beforeCancel = nativeState.puts.length;
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    assert.strictEqual(nativeState.puts.length, beforeCancel, "cancelling discards shortcut changes");
    await showShortcuts();
    assert(await back.isChecked(), "reopening after cancellation restores the saved selection");
    await back.evaluate(input => input.click());
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(nativeState, () =>
      !nativeState.document.subpages[1].includes("shortcut.command+keybracketleft"),
    "save shortcuts from inside the app page");
    assert.deepStrictEqual(appWithoutShortcutSelection(nativeState.document.buttons[1]), parentBefore,
      "only the parent app's shortcut option changes");
    const backCard = page.locator(".sp-main .sp-back-btn");
    assert(await backCard.isVisible(), "Save stays on the app subpage");
    await showShortcuts(backCard);
    assert(!(await back.isChecked()), "reopening shows the updated selection");
  } finally {
    await context.close();
  }
}

async function assertCompanionURLOpenBehavior(browser, testCase) {
  if (!testCase.companionSupported) return;
  const nativeState = nativeConfigState(testCase.slug);
  nativeState.document.buttons[2] =
    "~system.default_browser,Bookmark,Bookmark,Auto,url.https%253A%252F%252Fexample.com%252F,,companion";
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { nativeState });
  const page = await context.newPage();
  await installFakeEventSource(page);
  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await seedNativeDocument(page, nativeState);
    const urlMode = page.getByRole("combobox", { name: "Open in", exact: true });
    async function openURLCard() {
      await page.locator('.sp-main [data-slot="2"]').click();
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      await urlMode.waitFor({ state: "visible" });
    }
    await openURLCard();
    assert.strictEqual(await urlMode.inputValue(), "new_tab", "existing URL cards default to a new tab");
    const urlInput = page.getByRole("textbox", { name: "URL", exact: true });
    await urlInput.fill("www.example.com/dashboard");
    await urlInput.press("Tab");
    assert.strictEqual(await urlInput.inputValue(), "https://www.example.com/dashboard",
      "Open URL adds HTTPS when leaving the field");
    await urlMode.selectOption("new_window");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(nativeState, () => nativeState.document.buttons[2].includes("url_open_behavior=new_window"),
      "Open URL saves the new window option");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await seedNativeDocument(page, nativeState);
    await openURLCard();
    assert.strictEqual(await urlMode.inputValue(), "new_window", "the new window choice survives reload");
    assert.strictEqual(await urlInput.inputValue(), "https://www.example.com/dashboard",
      "Open URL keeps the HTTPS address after saving and reloading");
    await urlMode.selectOption("new_tab");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(nativeState, () => !nativeState.document.buttons[2].includes("url_open_behavior"),
      "Open URL removes the override when switching back to a new tab");
  } finally {
    await context.close();
  }
}

async function assertAppSubpageCapacity(browser, testCase) {
  if (testCase.slug !== "guition-esp32-s3-4848s040") return;
  const shortcuts = loadTypeScriptModule("src/webserver/application/companion_shortcut_folder.ts");
  const { encodeConfigField, setConfigOptionValue } = loadTypeScriptModule("src/webserver/model/config_primitives.ts");
  const appId = shortcuts.CODEX_BUNDLE_ID;
  const application = shortcuts.COMPANION_SHORTCUT_APPS.find(app => app.appId === appId);
  assert(application, "the bundled ChatGPT shortcut catalogue is available");
  const customShortcut = "command+shift+f12";
  // Capacity depends on distinct cards, regardless of which presets the catalogue offers.
  const distinctPresets = new Map(application.shortcuts
    .filter(preset => preset.shortcut !== customShortcut)
    .map(preset => [preset.shortcut, preset]));
  const presets = [...distinctPresets.values()];
  assert(presets.length >= 7, "the capacity fixture needs seven distinct presets");
  const initialTabs = presets.slice(0, 4).map(preset => preset.id);
  const additionalShortcuts = presets.slice(4, 7);
  const appOptions = setConfigOptionValue("app_shortcuts", shortcuts.COMPANION_APP_SHORTCUTS_TABS_OPTION, initialTabs.join("|"));
  for (const native of [false, true]) {
    const fixture = nativeConfigState(testCase.slug);
    fixture.document.buttons[1] = appId + ";Codex;Auto;Auto;;;companion;;" + appOptions;
    const subpage = shortcuts.createCompanionShortcutSubpage(appId, initialTabs);
    subpage.buttons.push({
      type: "companion",
      entity: shortcuts.COMPANION_SHORTCUT_PREFIX + customShortcut,
      label: "Custom shortcut",
      icon: "Application",
      icon_on: "Auto",
      options: setConfigOptionValue("", shortcuts.COMPANION_SHORTCUT_PRESET_OPTION, "custom"),
    });
    subpage.order.push("5", "", "", "");
    fixture.document.subpages[1] = "~" + subpage.order.join(",") + "|" + subpage.buttons.map(card =>
      [card.type, card.entity, card.label, card.icon, card.icon_on, card.sensor, card.unit, card.precision, card.options]
        .map(encodeConfigField).join(",")).join("|");
    const legacyTextState = {};
    const context = await browser.newContext({ viewport: testCase.viewport });
    await installRoutes(context, testCase.slug, { nativeState: native ? fixture : null, legacyTextState });
    const page = await context.newPage();
    await installFakeEventSource(page);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    async function openAppSettings() {
      await page.locator('.sp-main [data-slot="1"]').click();
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      const app = page.locator(".sp-settings-modal .sp-app-subpage-settings");
      if (await app.locator(".sp-disclosure-button").getAttribute("aria-expanded") !== "true")
        await app.locator(".sp-disclosure-button").click();
      return app;
    }
    try {
      await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.__eventSources?.length > 0);
      await seedNativeDocument(page, fixture);
      await page.getByRole("tab", { name: "Layout", exact: true }).click();
      // Four managed shortcuts, one custom card and Back leave three cells.
      await page.locator('.sp-main [data-slot="1"] .sp-subpage-badge').click();
      assert.strictEqual(await page.locator(".sp-main .sp-empty-cell").count(), 3);
      await page.locator(".sp-back-btn .sp-back-hit").click();
      let app = await openAppSettings();
      for (const { id } of additionalShortcuts) {
        await page.locator("#sp-inp-companion-shortcut-" + id).evaluate(input => input.click());
        assert(await page.locator("#sp-inp-companion-shortcut-" + id).isChecked(), "available shortcut enables");
        assert.strictEqual(await app.getByText(/No free subpage space/).count(), 0, "three empty cells do not produce a full-page warning");
      }
      await page.getByRole("button", { name: "Save", exact: true }).click();
      const saved = () => native ? fixture.document.subpages[1] : Object.entries(legacyTextState)
        .filter(([key]) => key.includes("subpage_1")).map(([,value]) => value).join("");
      const deadline = Date.now() + 10000;
      const hasAddedShortcuts = () => {
        const value = saved();
        return additionalShortcuts.every(({ shortcut }) =>
          value?.includes("," + encodeConfigField(shortcuts.COMPANION_SHORTCUT_PREFIX + shortcut) + ","));
      };
      while (!hasAddedShortcuts() && Date.now() < deadline)
        await new Promise(resolve => setTimeout(resolve, 25));
      assert(hasAddedShortcuts(), "all three added shortcuts are saved");
      assert(saved().includes("Custom shortcut"), "the existing custom card is retained");
      app = await openAppSettings();
      for (const { id } of additionalShortcuts)
        assert(await page.locator("#sp-inp-companion-shortcut-" + id).isChecked(), "saved shortcut remains enabled when reopened");
      assert.deepStrictEqual(errors, []);
    } finally { await context.close(); }
  }
}

async function assertCompanionStorageSettings(browser, testCase) {
  if (testCase.slug !== "guition-esp32-s3-4848s040") return;
  for (const type of ["companion", "subpage"]) {
    const nativeState = nativeConfigState(testCase.slug);
    nativeState.document.buttons[1] = type === "companion"
      ? "stat.storage;Storage;HardDrive;Auto;;%;companion;0;"
      : "stat.storage;Storage;HardDrive;Auto;indicator;%;subpage;;subpage_kind=companion_stat";
    const context = await browser.newContext({ viewport: testCase.viewport });
    await installRoutes(context, testCase.slug, { nativeState });
    let devices = [{ id: "external-volume", label: "External drive" }];
    await context.route("**/companion/storage", (route) => route.fulfill({
      contentType: "application/json", body: JSON.stringify(devices),
    }));
    const page = await context.newPage();
    await installFakeEventSource(page);
    const openSettings = async () => {
      await page.locator('.sp-main [data-slot="1"]').click({ position: { x: 70, y: 25 } });
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      await page.waitForSelector(".sp-settings-overlay.sp-visible");
      const field = page.locator('[id$="storage-device"]');
      if (!(await field.isVisible())) {
        await page.locator(".sp-disclosure").filter({ has: field }).last().locator(".sp-disclosure-button").first().click();
      }
    };
    try {
      await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("#sp-app");
      await seedNativeDocument(page, nativeState);
      await openSettings();
      const selector = page.locator('[id$="storage-device"]');
      await selector.locator('option[value="external-volume"]').waitFor({ state: "attached" });
      await selector.selectOption("external-volume");
      await page.locator(type === "companion" ? '[id$="metric-display"]' : '[id$="companion-stat-display"]').selectOption("free");
      assert.strictEqual(await selector.inputValue(), "external-volume", `${type}: used/free keeps the drive`);
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await waitForNativeState(nativeState, () => String(nativeState.document.buttons[1]).startsWith("stat.storage_free:external-volume;"), `${type}: saves selected drive`);
      devices = [];
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForSelector("#sp-app");
      await seedNativeDocument(page, nativeState);
      await openSettings();
      assert.strictEqual(await selector.inputValue(), "external-volume", `${type}: offline reload keeps selected drive`);
      assert.strictEqual(await selector.locator('option:checked').textContent(), "Saved device (unavailable)");
    } finally { await context.close(); }
  }
}

async function assertCompanionOnlyCardPicker(browser, testCase) {
  if (testCase.slug !== "guition-esp32-s3-4848s040") return;
  const context = await browser.newContext({ viewport: testCase.viewport });
  const connectorStatus = {
    onboarding_complete: true,
    home_assistant: {
      available: true,
      configured: true,
      connected: false,
      actions_confirmed: true,
    },
    mac_companion: {
      available: true,
      configured: true,
      paired: true,
      connected: false,
    },
  };
  await installRoutes(context, testCase.slug, {
    connectorsStatus: connectorStatus,
    homeAssistantSupport: true,
  });
  const page = await context.newPage();
  await installFakeEventSource(page);
  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForSelector("#sp-app");
    await page.waitForFunction(
      () => window.__eventSources && window.__eventSources.length > 0,
    );
    await page.evaluate((events) => window.__seedEspState(events), seededEvents());
    const emptyCell = page.locator(".sp-empty-cell:not(.sp-info-only-hidden)").first();
    await emptyCell.click();
    await page.waitForSelector("#sp-card-type-picker");
    assert.strictEqual(
      await page.getByRole("tab", { name: "Home Assistant" }).count(),
      0,
      `${testCase.name}: Companion-only picker hides the Home Assistant tab`,
    );
    assert.strictEqual(
      await page.locator('[data-card-type="calendar"]').count(),
      0,
      `${testCase.name}: Date & Time is absent from the Companion picker`,
    );
    assert.strictEqual(
      await page.locator('[data-card-type="companion_webapp"]').count(),
      0,
      `${testCase.name}: Web App is unavailable when adding a new card`,
    );
    assert(await page.locator('[data-card-type="companion_url"]').isVisible(),
      `${testCase.name}: Open URL remains available`);
    const applications = page.locator('[data-card-type="companion_app"]');
    assert(
      await applications.isVisible(),
      `${testCase.name}: Companion-only picker opens on Mac Companion card types`,
    );
    await applications.hover();
    const hoverBounds = await applications.evaluate(async (tile) => {
      await Promise.all(tile.getAnimations().map((animation) => animation.finished));
      return {
        tileTop: tile.getBoundingClientRect().top,
        panelTop: tile.closest(".sp-panel").getBoundingClientRect().top,
      };
    });
    assert(
      hoverBounds.tileTop >= hoverBounds.panelTop,
      `${testCase.name}: hovering the first card keeps its top border inside the picker`,
    );
    assert.strictEqual(
      await page.locator('[data-card-type="companion_stats"]').count(),
      0,
      `${testCase.name}: Stats is unavailable when adding a new card`,
    );
    const appleShortcuts = page.locator('[data-card-type="apple_shortcuts_group"]');
    await appleShortcuts.waitFor();
    connectorStatus.mac_companion.connected = true;
    connectorStatus.mac_companion.platform = "windows";
    await appleShortcuts.waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Folders card type", exact: true }).click();
    await page.getByRole("button", { name: "Open File Explorer card type", exact: true }).waitFor();
    await page.getByRole("button", { name: "Back to card types", exact: true }).click();
    await page.locator('[data-card-type="obs_group"]').waitFor();
    connectorStatus.mac_companion.connected = false;
    await appleShortcuts.waitFor();
  } finally {
    await context.close();
  }
}

async function assertLegacyProfileFallback(browser, testCase) {
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug);
  const page = await context.newPage();
  const posts = [];
  page.on("request", (request) => {
    const requestUrl = new URL(request.url());
    if (request.method() === "POST" && requestUrl.hostname === "espdesktop.test") {
      posts.push(postRecord(request.url()));
    }
  });
  await installFakeEventSource(page);
  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForSelector("#sp-app");
    await page.waitForFunction(
      () => window.__eventSources && window.__eventSources.length > 0,
    );
    const fixture = nativeConfigState(testCase.slug);
    fixture.document.buttons[1] = ";Kitchen;Folder;Auto;;;subpage";
    await seedNativeDocument(page, fixture);
    await page.waitForSelector('.sp-main [data-slot="1"]');
    await page.locator('.sp-main [data-slot="1"]').click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const cardSettings = page
      .locator(".sp-settings-modal .sp-disclosure")
      .filter({ hasText: "Card Settings" })
      .first();
    if (!(await page.locator("#sp-inp-label").isVisible())) {
      await cardSettings.locator(".sp-disclosure-button").click();
    }
    await page.locator("#sp-inp-label").fill(`Legacy ${testCase.slug}`);
    const before = posts.length;
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForAnyPost(
      posts,
      [
        { domain: "text", name: "button_1_config", action: "set" },
        { domain: "text", name: "Button 1 Config", action: "set" },
      ],
      `${testCase.name}: unsupported native API falls back to legacy save`,
      before,
    );
  } finally {
    await context.close();
  }
}

async function assertLegacyRestoreVerificationFailure(browser, testCase) {
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { truncateLegacyText: "button_16_config" });
  const page = await context.newPage();
  await installFakeEventSource(page);
  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#sp-app");
    await page.waitForFunction(() => window.__eventSources && window.__eventSources.length > 0);
    await page.evaluate((events) => window.__seedEspState(events), seededEvents());
    await importBackup(page, backupFixture(testCase.slug, testCase.slots), "truncated-legacy-backup");
    await page.waitForSelector(".sp-banner.sp-error", { timeout: 30000 });
    const message = await page.locator(".sp-banner").textContent();
    assert(message.includes("Button 16 Config"), "legacy verification identifies a truncated slot");
    assert(!message.includes("successfully"), "legacy verification failure suppresses import success");
  } finally {
    await context.close();
  }
}

async function assertOfflineProfileFallback(browser, testCase) {
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { offlineFallback: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await installFakeEventSource(page);
  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForSelector("#sp-app", { timeout: 5000 });
    await page.waitForFunction(
      () => window.__eventSources && window.__eventSources.length > 0,
    );
    await page.evaluate((events) => window.__seedEspState(events), seededEvents());
    await page.waitForSelector(".sp-main > .sp-btn");
    assert.strictEqual(
      await page.evaluate(() => globalThis.__ESPDESKTOP_USING_EMBEDDED__),
      true,
      `${testCase.name}: failed remote bundle starts the embedded editor`,
    );
    assert.deepStrictEqual(
      errors,
      [],
      `${testCase.name}: embedded offline fallback has no browser errors`,
    );
  } finally {
    await context.close();
  }
}

async function assertMediaCoverArtCompactPreview(page, label) {
  const layout = await page.evaluate(() => {
    const card = document.querySelector('.sp-main [data-slot="4"]');
    const artist = card.querySelector(".sp-media-now-artist");
    const standardLabel = document.querySelector('.sp-main [data-slot="1"] .sp-btn-label');
    const artistStyle = getComputedStyle(artist);
    const standardStyle = getComputedStyle(standardLabel);
    const largeCard = card.cloneNode(true);
    largeCard.classList.remove("sp-media-cover-details-single");
    largeCard.classList.add("sp-btn-big");
    largeCard.style.cssText = "position:fixed;left:-1000px;top:0;width:400px;height:400px";
    // Keep container-relative typography scoped to the device preview. Moving
    // these samples to body makes cqw units use the browser viewport instead.
    card.parentElement.appendChild(largeCard);
    const largeTitleRect = largeCard.querySelector(".sp-media-cover-details-title").getBoundingClientRect();
    const largeArtistRow = largeCard.querySelector(".sp-media-cover-details-row");
    const largeArtistRect = largeArtistRow.querySelector(".sp-media-now-artist").getBoundingClientRect();
    const largeArtistMarginTop = parseFloat(getComputedStyle(largeArtistRow).marginTop);
    const extraLargeCard = card.cloneNode(true);
    extraLargeCard.classList.remove("sp-media-cover-details-single");
    extraLargeCard.classList.add("sp-btn-extra-large");
    extraLargeCard.style.cssText = "position:fixed;left:-1000px;top:0;width:600px;height:600px";
    card.parentElement.appendChild(extraLargeCard);
    const extraLargeTitleLineClamp = getComputedStyle(
      extraLargeCard.querySelector(".sp-media-cover-details-title"),
    ).webkitLineClamp;
    const extraLargeArtistFontWeight = getComputedStyle(
      extraLargeCard.querySelector(".sp-media-now-artist"),
    ).fontWeight;
    const result = {
      compactClass: card.classList.contains("sp-media-cover-details-single"),
      whiteSpace: artistStyle.whiteSpace,
      textOverflow: artistStyle.textOverflow,
      fontFamily: artistStyle.fontFamily,
      fontSize: artistStyle.fontSize,
      fontWeight: artistStyle.fontWeight,
      standardFontFamily: standardStyle.fontFamily,
      standardFontSize: standardStyle.fontSize,
      standardFontWeight: standardStyle.fontWeight,
      hasTypeBadge: Boolean(card.querySelector(".sp-type-badge")),
      largeArtistMarginTop,
      largeArtistFontSize: getComputedStyle(largeArtistRow.querySelector(".sp-media-now-artist")).fontSize,
      largeTitleArtistGap: largeArtistRect.top - largeTitleRect.bottom,
      extraLargeTitleLineClamp,
      extraLargeArtistFontWeight,
    };
    largeCard.remove();
    extraLargeCard.remove();
    return result;
  });

  assert(layout.compactClass, `${label}: 1x1 Cover Art details preview uses its compact layout`);
  assert.strictEqual(layout.whiteSpace, "nowrap", `${label}: 1x1 Cover Art artist stays on one line`);
  assert.strictEqual(layout.textOverflow, "ellipsis", `${label}: long 1x1 Cover Art artists truncate cleanly`);
  assert.strictEqual(layout.fontFamily, layout.standardFontFamily, `${label}: Cover Art artist uses the card-label font`);
  assert.strictEqual(layout.fontSize, layout.standardFontSize, `${label}: Cover Art artist uses the card-label size`);
  assert.strictEqual(layout.fontWeight, layout.standardFontWeight, `${label}: Cover Art artist uses the card-label weight`);
  assert.strictEqual(layout.hasTypeBadge, false, `${label}: 1x1 Cover Art omits the card-type icon`);
  assert.strictEqual(layout.largeArtistFontSize, layout.fontSize, `${label}: 2x2 Cover Art sample keeps device-preview text scaling`);
  assert(layout.largeArtistMarginTop > 0, `${label}: 2x2 Cover Art artist has extra top spacing`);
  assert(layout.largeTitleArtistGap >= layout.largeArtistMarginTop - 1, `${label}: 2x2 Cover Art title and artist remain separated`);
  assert.strictEqual(layout.extraLargeTitleLineClamp, "5", `${label}: 3x3 Cover Art title is limited to five lines`);
  assert.strictEqual(layout.extraLargeArtistFontWeight, "300", `${label}: 3x3 Cover Art artist uses a light font weight`);
}

async function assertCardIconsTopLeft(page, label) {
  const icons = await page.evaluate(() =>
    Array.from(document.querySelectorAll(
      ".sp-main > .sp-btn .sp-btn-icon, .sp-main > .sp-btn .sp-image-preview-icon",
    )).map((icon) => {
      const card = icon.closest(".sp-btn");
      const cardRect = card.getBoundingClientRect();
      const iconRect = icon.getBoundingClientRect();
      const iconStyle = getComputedStyle(icon);
      const sliderPreview = card.querySelector(".sp-slider-preview");
      return {
        visible: iconRect.width > 0 && iconRect.height > 0,
        leftGap: iconRect.left - cardRect.left,
        topGap: iconRect.top - cardRect.top,
        leftInset: parseFloat(iconStyle.left) || 0,
        topInset: parseFloat(iconStyle.top) || 0,
        iconZIndex: parseInt(iconStyle.zIndex, 10) || 0,
        sliderZIndex: sliderPreview
          ? (parseInt(getComputedStyle(sliderPreview).zIndex, 10) || 0)
          : null,
      };
    }).filter((measurement) => measurement.visible),
  );
  assert(icons.length > 0, `${label}: preview contains visible card icons`);
  for (const icon of icons) {
    assert(
      Math.abs(icon.leftGap - icon.leftInset) <= 3,
      `${label}: card icon is inset from the left edge by the shared card padding (${JSON.stringify(icon)})`,
    );
    assert(
      Math.abs(icon.topGap - icon.topInset) <= 3,
      `${label}: card icon is inset from the top edge by the shared card padding (${JSON.stringify(icon)})`,
    );
    if (icon.sliderZIndex !== null) {
      assert(
        icon.iconZIndex > icon.sliderZIndex,
        `${label}: slider card icon stays above its fill overlay (${JSON.stringify(icon)})`,
      );
    }
  }
}

async function runCase(browser, testCase) {
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, {
    homeAssistantSupport: true,
    connectorsStatus: {
      onboarding_complete: true,
      home_assistant: { available: true, configured: true, connected: true, actions_confirmed: true },
      mac_companion: testCase.companionSupported
        ? { available: true, configured: true, paired: true, connected: true }
        : { available: false, configured: false, paired: false, connected: false },
    },
  });
  const page = await context.newPage();
  const errors = [];
  const posts = [];
  const thirdPartyAssetRequests = [];

  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() !== "error" && message.type() !== "warning") return;
    const url = message.location().url;
    // Legacy devices can omit these discovery endpoints. Keep unexpected browser errors.
    if (/\b404\b/.test(message.text()) &&
        /^http:\/\/espdesktop\.test\/(?:api\/v1\/identity|(?:text|text_sensor|select|number|switch|sensor|binary_sensor|button|update|light)\/)/.test(url)) return;
    errors.push(`[${message.type()}] ${message.text()} (${url})`);
  });
  page.on("request", (request) => {
    const requestUrl = new URL(request.url());
    if (
      ["cdn.jsdelivr.net", "fonts.googleapis.com", "cdn.buymeacoffee.com"].includes(
        requestUrl.hostname,
      )
    ) {
      thirdPartyAssetRequests.push(requestUrl.href);
    }
    if (
      request.method() === "POST" &&
      requestUrl.hostname === "espdesktop.test"
    ) {
      posts.push(postRecord(request.url()));
    }
  });
  await installFakeEventSource(page);

  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForSelector("#sp-app");
    await page.waitForFunction(
      () => window.__eventSources && window.__eventSources.length > 0,
    );
    await page.evaluate(
      (events) => window.__seedEspState(events),
      seededEvents(),
    );
    await page.waitForSelector(".sp-main > .sp-btn");
    await page.waitForTimeout(100);

    if (process.env.ESPDESKTOP_CARD_TRANSFER_ONLY === "1") {
      await assertCardTransferSmoke(page, posts, testCase.name);
      console.log(`${testCase.name}: direct clipboard, toast, failure and Paste Code checks passed.`);
      return;
    }
    assert.deepStrictEqual(
      errors,
      [],
      `${testCase.name}: browser errors were reported`,
    );
    assert.deepStrictEqual(
      thirdPartyAssetRequests,
      [],
      `${testCase.name}: the editor should not need third-party CDN assets`,
    );
    const iconStyle = await page.evaluate(() => {
      const style = document.getElementById("espdesktop-local-web-assets");
      return style ? style.textContent || "" : "";
    });
    assert(
      iconStyle.includes(".mdi-cog::before{content:'\\F0493'}"),
      `${testCase.name}: the local icon stylesheet should use a CSS codepoint escape`,
    );
    assert(
      !iconStyle.includes("@font-face{font-family:'Inter'"),
      `${testCase.name}: the local stylesheet should omit the unused interface font`,
    );
    assert.strictEqual(
      await page.locator(".sp-support-link").textContent(),
      "Buy me a coffee",
      `${testCase.name}: the support button should retain its recognised label`,
    );
    assertNoLayoutBreaks(
      await measureCoreLayout(page),
      testCase.name,
      testCase,
    );
    await assertCardIconsTopLeft(page, testCase.name);
    await assertClockBarTypographyAndIconLayout(page, testCase.name);
    if (testCase.mediaCoverArtSupported) {
      await assertMediaCoverArtCompactPreview(page, testCase.name);
    }
    await assertConnectorsManagement(page, testCase);
    await assertSettingsPage(page, testCase.name, testCase, posts);
    assertNoLayoutBreaks(
      await measureCoreLayout(page),
      `${testCase.name} after settings`,
      testCase,
    );
    if (testCase.exerciseInteractions) {
      await assertKeyboardCardDeletion(browser, testCase);
      await assertDuplicateSelectedCards(browser, testCase);
      await assertContextColourPicker(browser, testCase);
      await assertAutomaticAppIcons(browser, testCase);
      await assertCardActiveColourControls(page, posts, testCase.name);
      await assertMobileTabLayout(page, testCase.name, testCase.viewport);
      await assertCameraRefreshSettings(page, posts, testCase.name);
    }
    await assertEmptyCellSettings(page, posts, testCase.name);
    if (testCase.exerciseInteractions) {
      await assertClockBarEditorSmoke(page, posts, testCase.name);
      await assertBackupImportSmoke(page, posts, testCase);
      await assertCardTransferSmoke(page, posts, testCase.name);
      await assertApplySmoke(page, posts, errors);
    } else if (testCase.exerciseDeviceMocks) {
      await assertBackupImportSmoke(page, posts, testCase);
    }
  } catch (error) {
    fs.mkdirSync(FAILURE_DIR, { recursive: true });
    try {
      await page.screenshot({
        path: path.join(FAILURE_DIR, `${testCase.name}-${testCase.slug}.png`),
        fullPage: true,
        timeout: 5000,
      });
    } catch (screenshotError) {
      console.error(`${testCase.name}: could not capture failure screenshot: ${screenshotError.message}`);
    }
    throw error;
  } finally {
    await context.close();
  }
}

async function assertEditorRefresh(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await installRoutes(context, "esp32-p4-86");
  const page = await context.newPage();
  await installFakeEventSource(page);
  try {
    await page.goto("http://espdesktop.test/esp32-p4-86?events=1", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#sp-app");
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await page.evaluate(events => window.__seedEspState(events), seededEvents());
    await page.getByRole("tab", { name: "Screen" }).click();
    assert.equal(await page.locator("#sp-set-voice-services").count(), 0, "removed voice services have no settings toggle");
    assert.equal(await page.locator("#sp-set-alarm-delay-audio").count(), 0, "removed alarm audio has no settings toggle");
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const metrics = await page.evaluate(() => {
        const app = getComputedStyle(document.querySelector("#sp-app"));
        const section = getComputedStyle(document.querySelectorAll(".sp-settings-status-header")[1]);
        return { maxWidth: app.maxWidth, font: app.fontFamily, gap: section.marginTop,
          overflow: document.documentElement.scrollWidth > innerWidth };
      });
      assert.strictEqual(metrics.maxWidth, width > 600 ? "1080px" : "100%");
      assert(!metrics.font.includes("Inter"));
      assert.strictEqual(metrics.gap, width > 600 ? "48px" : "40px");
      assert(!metrics.overflow, "editor must fit the viewport");
    }
    await page.screenshot({ path: "/tmp/espdesktop-editor-mobile.png", fullPage: true });
  } finally { await context.close(); }
}

async function assertHostedCompatibility(browser) {
  const testCase = CASES.find(item => item.slug === "guition-esp32-p4-jc8012p4a1-v2");
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { nativeState: nativeConfigState(testCase.slug) });
  const versions = publicFirmwareVersions(testCase.slug);
  versions.versions = versions.versions.filter(entry => entry.version !== "v1.12.0");
  await context.route("https://espdesktop.com/firmware/**/versions.json", route => route.fulfill({
    headers: { "Access-Control-Allow-Origin": "*" },
    json: versions,
  }));
  const firmwareBody = "test firmware download";
  let releaseDownload;
  const downloadReady = new Promise(resolve => { releaseDownload = resolve; });
  await context.route("https://espdesktop.com/firmware/**/*.ota.bin", async route => {
    await downloadReady;
    return route.fulfill({
      status: 200,
      contentType: "application/octet-stream",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: firmwareBody,
    });
  });
  const uploads = [];
  context.on("request", request => {
    if (new URL(request.url()).pathname === "/update") uploads.push(request);
  });
  await context.addInitScript(() => {
    const transport = window.fetch.bind(window);
    window.__compatRequests = [];
    window.fetch = async (input, init) => {
      const request = new Request(new URL(String(input), location.href), init);
      const record = { url: request.url, credentials: request.credentials, status: 0 };
      window.__compatRequests.push(record);
      const response = await transport(input, init);
      record.status = response.status;
      return response;
    };
  });
  const page = await context.newPage();
  await installFakeEventSource(page);
  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
    await page.waitForSelector("#sp-app");
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await page.evaluate(events => window.__seedEspState([
      ...events, { id: "text_sensor-firmware__version", state: "v1.13.0" },
    ]), seededEvents());
    await page.waitForFunction(() => ["manifest.json", "versions.json"].every(name =>
      window.__compatRequests.some(item => item.url.startsWith("https://espdesktop.com/firmware/") && item.url.endsWith(name) && item.status === 200)));
    const requests = await page.evaluate(() => window.__compatRequests);
    for (const request of requests.filter(item => item.url.startsWith("https://espdesktop.com/firmware/"))) {
      assert.equal(request.credentials, "omit", "public metadata must not include browser credentials");
    }
    assert(requests.some(item => item.url.endsWith("/espdesktop/version") && item.credentials === "include"), "device state requests retain authentication");
    await page.getByRole("tab", { name: "System" }).click();
    await page.evaluate(() => window.__seedEspState([
      { id: "select/Home Assistant Artwork Connection", state: "Manual" },
      { id: "text_sensor/Home Assistant Artwork Endpoint", state: "Manual — http://ha.test:8123" },
      { id: "text_sensor/Home Assistant Artwork Connection Health", state: "Manual connection" },
    ]));
    assert.equal(await page.locator("#sp-set-ha-artwork-endpoint-mode, #sp-ha-artwork-endpoint-status, #sp-ha-artwork-endpoint-health").count(), 0,
      "stale artwork events cannot restore removed Home Assistant settings");
    const firmwareCard = page.locator(".card").filter({ has: page.locator(".card-header h3", { hasText: /^Firmware$/ }) });
    await firmwareCard.locator(":scope > .card-header").click();
    await page.locator("#sp-fw-previous-panel .sp-disclosure-button").click();
    page.once("dialog", dialog => dialog.accept());
    await page.locator("#sp-fw-previous-panel .sp-fw-btn").click();
    await page.waitForFunction(() => window.__compatRequests.some(item => item.url.endsWith(".ota.bin")));
    const download = await page.evaluate(() => window.__compatRequests.find(item => item.url.endsWith(".ota.bin")));
    assert.equal(download.credentials, "omit", "public firmware downloads must not include browser credentials");
    assert.equal(download.url, `https://espdesktop.com/firmware/${testCase.slug}/versions/v1.11.0/${testCase.slug}.ota.bin`,
      "rollback downloads the selected version directly from the firmware host");
    await page.evaluate(() => window.__seedEspState([
      { id: "update-firmware__update", state: "NO UPDATE", current_version: "v1.13.0", latest_version: "v1.13.0" },
    ]));
    assert.equal(await page.locator("#sp-fw-previous-panel .sp-fw-btn").innerText(), "Installing…", "routine status must not cancel a pending download");
    assert(await page.locator("#sp-fw-previous-panel .sp-fw-btn").isDisabled(), "duplicate uploads stay disabled");
    await page.locator("#sp-fw-previous-panel #sp-fw-status").getByText("Downloading firmware…", { exact: true }).waitFor();
    releaseDownload();
    await page.waitForFunction(() => window.__compatRequests.some(item => item.url.endsWith("/update") && item.status === 204));
    const upload = await page.evaluate(() => window.__compatRequests.find(item => item.url.endsWith("/update")));
    assert.equal(upload.credentials, "include", "firmware uploads retain device authentication");
    assert.equal(uploads.length, 1, "previous firmware is uploaded once");
    assert.equal(uploads[0].method(), "POST");
    assert(uploads[0].postData().includes(firmwareBody), "the downloaded firmware reaches the device upload");
    assert(uploads[0].postData().includes(`${testCase.slug}.ota.bin`), "the upload retains the device firmware filename");
    await page.getByText("Firmware uploaded. Waiting for device to restart…", { exact: true }).waitFor();
    await page.locator("#sp-fw-previous-panel #sp-fw-status").getByText("Firmware sent. Waiting for the display to restart and reconnect…", { exact: true }).waitFor();
    await page.evaluate(() => window.__seedEspState([
      { id: "text_sensor-firmware__version", state: "v1.11.0" },
    ]));
    await page.locator("#sp-fw-previous-panel").waitFor({ state: "hidden" });
    await firmwareCard.getByText("Firmware v1.11.0 installed.", { exact: true }).waitFor();
  } finally { await context.close(); }
}

async function assertFirmwareRetryFeedback(browser) {
  for (const action of ["check", "install", "check_then_install"]) {
    const slug = action === "install" ? "guition-esp32-s3-4848s040" : "guition-esp32-p4-jc8012p4a1-v2";
    const testCase = CASES.find(item => item.slug === slug);
    const context = await browser.newContext({ viewport: testCase.viewport });
    await installRoutes(context, testCase.slug, { nativeState: nativeConfigState(testCase.slug) });
    await context.route("https://espdesktop.com/firmware/**/*.ota.bin", route => route.fulfill({
      status: 503, headers: { "Access-Control-Allow-Origin": "*" }, body: "Unavailable",
    }));
    const page = await context.newPage();
    await installFakeEventSource(page);
    try {
      await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
      await page.waitForSelector("#sp-app");
      await page.waitForFunction(() => window.__eventSources?.length > 0);
      await page.evaluate(events => window.__seedEspState(events), seededEvents());
      await page.getByRole("tab", { name: "System" }).click();
      const card = page.locator(".card").filter({ has: page.locator(".card-header h3", { hasText: /^Firmware$/ }) });
      await card.locator(":scope > .card-header").click();
      await page.locator("#sp-fw-previous-panel .sp-disclosure-button").click();
      page.once("dialog", dialog => dialog.accept());
      await page.locator("#sp-fw-previous-panel .sp-fw-btn").click();
      const status = page.locator("#sp-fw-status");
      await page.waitForFunction(() => document.querySelector("#sp-fw-status")?.textContent.includes("Firmware update failed"));
      await page.evaluate(action => window.__seedEspState([{
        id: "update-firmware__update",
        state: action === "install" ? "UPDATE AVAILABLE" : "NO UPDATE",
        current_version: action === "check" ? "v1.13.0" : "v1.12.0",
        latest_version: "v1.13.0",
      }]), action);
      assert(await status.isVisible(), `${action}: rollback failure is visible with Firmware updates closed`);
      assert((await status.textContent()).includes("Firmware update failed"), `${action}: idle refresh preserves failure`);
      await page.locator("#sp-fw-updates-panel .sp-disclosure-button").click();
      await page.locator("#sp-fw-updates-panel .sp-fw-btn").click();
      assert(!(await status.textContent()).includes("Firmware update failed"), `${action}: new attempt clears previous failure`);
      assert.equal(await page.locator("#sp-fw-updates-panel .sp-fw-btn").innerText(), action === "check" ? "Checking…" : "Installing…");
      if (action === "install") {
        const activeStatus = page.locator("#sp-fw-updates-panel #sp-fw-status");
        await activeStatus.getByText("Installing on the display. It may briefly disconnect while restarting.", { exact: true }).waitFor();
        assert(await page.locator("#sp-fw-updates-panel .sp-fw-btn").isDisabled(), "install stays busy until its version is verified");
        await page.evaluate(() => window.__seedEspState([
          { id: "update-firmware__update", state: "INSTALLING", current_version: "v1.13.0", latest_version: "v1.13.0" },
        ]));
        await activeStatus.getByText("Firmware v1.13.0 installed.", { exact: true }).waitFor();
        assert(!/Installing/.test(await page.locator("#sp-fw-updates-panel .sp-fw-btn").innerText()), "confirmed install clears the busy button");
      }
    } finally { await context.close(); }
  }
}

async function assertResetControls(browser) {
  for (const mode of ["customization", "factory", "unsupported"]) {
    const testCase = CASES[0];
    const resetState = { epoch: 3, pending: false, requests: [] };
    const context = await browser.newContext({ viewport: testCase.viewport });
    await installRoutes(context, testCase.slug, { nativeState: nativeConfigState(testCase.slug), resetState: mode === "unsupported" ? null : resetState });
    const page = await context.newPage();
    await installFakeEventSource(page);
    try {
      await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
      await page.waitForSelector("#sp-app");
      await seedNativeDocument(page, nativeConfigState(testCase.slug));
      await page.getByRole("tab", { name: "System" }).click();
      const card = page.locator(".card").filter({ has: page.locator("h3", { hasText: /^Factory Reset$/ }) });
      if (mode === "unsupported") { assert(!(await card.isVisible())); continue; }
      await card.waitFor({ state: "visible" });
      await card.locator(".card-header").click();
      assert(await card.getByRole("button", { name: "Save backup", exact: true }).isVisible());
      const download = page.waitForEvent("download");
      await card.getByRole("button", { name: "Save backup", exact: true }).click();
      await download;
      const label = mode === "factory" ? "Complete reset" : "Partial reset";
      if (mode === "factory") {
        page.on("dialog", async dialog => {
          await dialog.dismiss();
          assert.fail("Complete reset must not open a browser prompt");
        });
        const confirmation = page.getByRole("dialog", { name: "Complete reset", exact: true });
        await card.getByRole("button", { name: label, exact: true }).click();
        assert(await confirmation.isVisible());
        if (process.env.ESPDESKTOP_RESET_SCREENSHOT) {
          await page.screenshot({ path: process.env.ESPDESKTOP_RESET_SCREENSHOT });
        }
        const confirmationInput = confirmation.getByRole("textbox", { name: "Type RESET to confirm", exact: true });
        const resetButton = confirmation.getByRole("button", { name: label, exact: true });
        assert(await confirmationInput.evaluate(el => el === document.activeElement));
        assert(await resetButton.isDisabled());
        assert(await confirmation.locator(".sp-reset-warning").isVisible());
        await page.setViewportSize({ width: 320, height: 700 });
        assert(await confirmation.evaluate(el => el.scrollWidth <= el.clientWidth), "confirmation must fit a narrow phone");
        await page.setViewportSize(testCase.viewport);
        assert((await confirmation.innerText()).includes("Saved Wi-Fi credentials and companion pairing will be erased."));
        for (const text of ["", "reset", " RESET", "RESET ", "RESE"]) {
          await confirmationInput.fill(text);
          await confirmationInput.press("Enter");
          assert(await resetButton.isDisabled());
          assert.strictEqual(resetState.requests.length, 0, "invalid typed confirmation must not reset");
        }
        assert.strictEqual(resetState.requests.length, 0, "opening confirmation must not reset");
        await confirmation.getByRole("button", { name: "Cancel", exact: true }).click();
        await confirmation.waitFor({ state: "detached" });
        assert.strictEqual(resetState.requests.length, 0, "cancel must not reset");
        await card.getByRole("button", { name: label, exact: true }).click();
        await page.keyboard.press("Escape");
        await confirmation.waitFor({ state: "detached" });
        assert.strictEqual(resetState.requests.length, 0, "Escape must not reset");
        await card.getByRole("button", { name: label, exact: true }).click();
        assert.strictEqual(await confirmationInput.inputValue(), "", "reopening must clear confirmation");
        await confirmationInput.fill("RESET");
        assert(await resetButton.isEnabled());
        await confirmationInput.fill("RESE");
        assert(await resetButton.isDisabled(), "editing confirmation must disable reset again");
        await confirmationInput.fill("RESET");
        await resetButton.click();
      } else {
        page.once("dialog", dialog => dialog.dismiss());
        await card.getByRole("button", { name: label, exact: true }).click();
        assert.strictEqual(resetState.requests.length, 0, "cancel must not reset");
        page.once("dialog", dialog => dialog.accept());
        await card.getByRole("button", { name: label, exact: true }).click();
      }
      await page.waitForFunction(() => document.querySelector(".sp-reset-dialog")?.textContent?.includes("restarting") || document.querySelector(".sp-reset-dialog")?.textContent?.includes("Restarting"));
      assert.deepStrictEqual(resetState.requests, [{ mode }]);
      assert(await page.locator(".sp-reset-dialog").isVisible());
    } finally { await context.close(); }
  }
}

async function assertNamingOfflineBackups(browser) {
  const testCase = ACTIVE_CASES[0];
  const context = await browser.newContext({ viewport: testCase.viewport });
  const identityState = { posts: [], failLoad: true, info: {} };
  await installRoutes(context, testCase.slug, { identityState });
  const page = await context.newPage();
  const restartRequests = [];
  page.on("request", request => {
    if (request.method() === "POST" && request.url().includes("/button/")) restartRequests.push(request.url());
  });
  await installFakeEventSource(page);
  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#sp-app");
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await page.evaluate(events => window.__seedEspState(events), seededEvents());
    await openBackupControls(page);
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export", exact: true }).click();
    const download = await downloadPromise;
    const archive = readStoredZip(new Uint8Array(fs.readFileSync(await download.path())));
    const exported = JSON.parse(Buffer.from(archive["backup.json"]).toString("utf8"));
    for (const key of ["voice_services", "alarm_delay_audio", "alarm_delay_tts",
      "alarm_delay_entry_announcement", "alarm_delay_exit_announcement",
      "alarm_delay_beep_volume", "alarm_delay_final_countdown"]) {
      assert(!Object.hasOwn(exported.settings, key), `new backup omits retired audio setting ${key}`);
    }
    assert(!Object.hasOwn(exported.settings, "home_screen_timeout"), "new backup omits the retired home screen timeout");
    assert(!Object.hasOwn(exported, "identity"), "naming outage omits optional metadata");
    assert(exported.native_config, "naming outage still exports configuration");
    await page.getByText("Backup exported without the panel name because naming is unavailable.").waitFor();
    const offlineBackup = backupFixture(testCase.slug, testCase.slots);
    offlineBackup.identity = { version: 1, name: "Other panel", hostname: "other-panel-ffffff", mac_suffix: "ffffff" };
    await importBackup(page, offlineBackup, "identity-offline-restore");
    await page.locator(".sp-banner.sp-warning").filter({ hasText: "Configuration imported successfully" }).waitFor();
    assert.match(await page.locator(".sp-banner.sp-warning").innerText(), /Home Assistant, which is unavailable/,
      "offline restore retains its unavailable-card warning in the final result");
    assert.strictEqual(identityState.posts.length, 0, "offline restore cannot rename the destination");
    assert.strictEqual(restartRequests.length, 0, "offline restore cannot restart for naming");
    assert.strictEqual(await page.locator("dialog[open]").count(), 0, "offline restore skips the optional name dialog");
  } finally { await context.close(); }
}

async function assertPanelNaming(browser) {
  const testCase = ACTIVE_CASES[0];
  const context = await browser.newContext({ viewport: testCase.viewport });
  const identityState = { posts: [], failLoad: true, failSave: false, info: {
    name: "Kitchen", friendly_name: "Kitchen", hostname: "kitchen-b2c3",
    mac_suffix: "b2c3", ip_address: "192.168.1.25", restart_required: false,
  } };
  await installRoutes(context, testCase.slug, { identityState, nativeState: nativeConfigState(testCase.slug) });
  const page = await context.newPage();
  const errors = [];
  const restartRequests = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => {
    if (request.method() === "POST" && request.url().includes("/button/")) restartRequests.push(request.url());
  });
  await installFakeEventSource(page);
  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#sp-app");
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await page.evaluate(events => window.__seedEspState(events), seededEvents());
    await page.getByRole("tab", { name: "System" }).click();
    const card = page.locator(".card").filter({ has: page.locator(".card-header", { hasText: "Device Name" }) });
    await card.locator(".card-header").click();
    await card.getByText("Could not read the panel name. Check the connection and try again.").waitFor();
    identityState.failLoad = false;
    await card.getByRole("button", { name: "Try again", exact: true }).click();
    await page.waitForFunction(() => document.title === "EspDesktop - Kitchen");
    assert.strictEqual(await page.locator(".sp-brand").textContent(), "EspDesktop Kitchen");
    const save = card.getByRole("button", { name: "Save & Restart", exact: true });
    assert(await save.isDisabled(), "unchanged names cannot be saved");
    await page.locator("#sp-panel-name").fill("Office");
    assert((await card.textContent()).includes("office-b2c3.local"));
    if (process.env.ESPDESKTOP_NAMING_SCREENSHOT) await page.screenshot({ path: process.env.ESPDESKTOP_NAMING_SCREENSHOT, fullPage: true });
    identityState.failSave = true;
    await save.click();
    await card.getByRole("status").filter({ hasText: "Could not save" }).waitFor();
    assert.strictEqual(restartRequests.length, 0, "failed save must not restart");
    assert.strictEqual(await page.title(), "EspDesktop - Kitchen");
    identityState.failSave = false;
    await save.click();
    await page.waitForSelector("dialog[open]");
    await page.waitForFunction(() => document.title === "EspDesktop - Office");
    assert.strictEqual(await page.locator("dialog a").first().getAttribute("href"), "http://office-b2c3.local/");
    await page.waitForTimeout(500);
    assert.strictEqual(restartRequests.length, 1, "successful save requests one restart");
    await page.getByRole("button", { name: "Close", exact: true }).click();
    const backup = backupFixture(testCase.slug, testCase.slots, testCase.slug);
    backup.identity = { version: 1, name: "Bedroom", hostname: "espdesktop-bedroom-ffffff", mac_suffix: "ffffff" };
    // Inspect the optional import before doing any configuration writes.
    await importBackup(page, backup, "named-backup");
    await page.waitForSelector("dialog[open]");
    const choice = page.getByRole("checkbox", { name: "Also restore panel name" });
    assert(!await choice.isChecked(), "name restore defaults off");
    assert((await page.locator("dialog").textContent()).includes("bedroom-b2c3.local"), "restore uses destination MAC");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    assert.strictEqual(identityState.posts.length, 2, "cancel import cannot rename");
    await importBackup(page, backup, "keep-destination-name");
    await page.getByRole("button", { name: "Restore", exact: true }).click();
    await page.locator(".sp-banner").filter({ hasText: "Configuration imported successfully" }).waitFor();
    assert.strictEqual(identityState.posts.length, 2, "unchecked name restore preserves identity");
    await importBackup(page, backup, "restore-source-name");
    await page.getByRole("checkbox", { name: "Also restore panel name" }).check();
    await page.getByRole("button", { name: "Restore", exact: true }).click();
    await page.waitForFunction(() => document.title === "EspDesktop - Bedroom");
    assert.strictEqual(identityState.info.hostname, "bedroom-b2c3", "selected name restore keeps destination suffix");
    assert.strictEqual(identityState.posts.length, 3, "name written once after successful restore");
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page.getByRole("tab", { name: "System" }).click();
    const header = card.locator(".card-header");
    if (await card.evaluate(element => element.classList.contains("collapsed"))) await header.click();
    const nameInput = page.locator("#sp-panel-name");
    await page.waitForFunction(() => {
      const input = document.querySelector("#sp-panel-name");
      return input?.value === "Bedroom" && !input.disabled;
    });
    await nameInput.fill("");
    await save.click();
    await page.waitForFunction(() => document.title === "EspDesktop - b2c3");
    assert.deepStrictEqual(errors, [], "naming journey has no browser errors");
  } finally { await context.close(); }
}

async function assertHomeAssistantConnectorLayout(browser) {
  for (const testCase of ACTIVE_CASES) {
    const context = await browser.newContext({ viewport: testCase.viewport });
    const connectorStatus = {
      onboarding_complete: true,
      home_assistant: {
        available: true,
        configured: true,
        connected: true,
        actions_confirmed: true,
      },
      mac_companion: {
        available: !!testCase.companionSupported,
        configured: !!testCase.companionSupported,
        paired: !!testCase.companionSupported,
        connected: !!testCase.companionSupported,
      },
    };
    await installRoutes(context, testCase.slug, { connectorsStatus: connectorStatus });
    const pairingState = {
      available: true, active: true, paired: false, connected: false,
      pairing_code: "ABCD",
    };
    let requestedResync = false;
    let esphomeEnabled = true;
    if (testCase.companionSupported) {
      await context.route(/\/companion\/pairing(?:\?.*)?$/, route => route.fulfill({ json: pairingState }));
      await context.route(/\/api\/v1\/home-assistant(?:\?.*)?$/, route => {
        const request = route.request();
        if (request.method() === "POST") {
          const operation = request.headers()["x-espdesktop-request"];
          if (operation === "resync-buttons") requestedResync = true;
          else if (operation === "disable-esphome") esphomeEnabled = false;
          else return route.fulfill({ status: 400 });
        }
        return route.fulfill({ json: { enabled: esphomeEnabled } });
      });
    }
    const page = await context.newPage();
    await installFakeEventSource(page);
    try {
      await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("#sp-app");
      await page.getByRole("tab", { name: "System", exact: true }).click();
      const connectors = page.locator("#sp-connectors");
      assert.deepStrictEqual(await page.locator(".sp-nav [role='tab']").allTextContents(),
        ["Layout", "Screen", "System"], `${testCase.name}: separate Connectors tab is removed`);
      assert(await page.locator("#sp-device > .sp-config > :first-child").evaluate(
        element => element.id === "sp-connectors"), `${testCase.name}: connectors come first in System`);
      assert.strictEqual(await page.locator(".sp-page.active").count(), 1);
      for (const width of [testCase.viewport.width, 360, 320]) {
        await page.setViewportSize({ width, height: 740 });
        await page.getByRole("tab", { name: "Screen", exact: true }).click();
        const screenTopGap = await page.locator("#sp-settings > .sp-config").evaluate(config =>
          config.firstElementChild.getBoundingClientRect().top - config.getBoundingClientRect().top);
        await page.getByRole("tab", { name: "System", exact: true }).click();
        const connectorsTopGap = await page.locator("#sp-device > .sp-config").evaluate(config =>
          config.querySelector(".sp-connectors-heading").getBoundingClientRect().top - config.getBoundingClientRect().top);
        assert(Math.abs(connectorsTopGap - screenTopGap) < 0.5,
          `${testCase.name}: Connectors and Screen have matching top spacing at ${width}px`);
        assert(await connectors.isVisible(), `${testCase.name}: connectors visible at ${width}px`);
        if (testCase.companionSupported) {
          await connectors.getByRole("heading", { name: "Home Assistant", exact: true }).waitFor();
          const gaps = await page.locator("#sp-device > .sp-config").evaluate(config => {
            const gap = (first, second) => second.getBoundingClientRect().top - first.getBoundingClientRect().bottom;
            const [companion, homeAssistant] = config.querySelectorAll("#sp-connectors > .card");
            const [language, time] = Array.from(config.querySelectorAll(":scope > .card"));
            return [gap(companion, homeAssistant), gap(language, time)];
          });
          assert(Math.abs(gaps[0] - gaps[1]) < 0.5,
            `${testCase.name}: connector and preference cards have matching gaps at ${width}px`);
        }
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          `${testCase.name}: System fits at ${width}px`);
      }
      assert.strictEqual(
        await connectors.getByRole("heading", { name: "Home Assistant", exact: true }).count(),
        testCase.companionSupported ? 1 : 0,
        `${testCase.name}: the native ESPHome settings card is shown on supported displays`,
      );
      assert.strictEqual(
        await connectors.getByRole("button", { name: "I’ve enabled actions" }).count(),
        0,
        `${testCase.name}: Home Assistant action confirmation is unavailable`,
      );
      if (testCase.companionSupported) {
        const homeAssistantHeading = connectors.getByRole("heading", { name: "Home Assistant", exact: true });
        const badge = connectors.getByLabel("ESPHome API enabled", { exact: true });
        await badge.waitFor({ state: "visible" });
        assert.strictEqual(await badge.textContent(), "ON");
        await homeAssistantHeading.click();
        await connectors.getByRole("button", { name: "Resync buttons", exact: true }).click();
        await connectors.getByText("Button refresh requested. Home Assistant will reconnect shortly.", { exact: true }).waitFor();
        assert(requestedResync, `${testCase.name}: resync sends a request to the display`);
        await connectors.locator("label[for='sp-enable-esphome-api']").click();
        await connectors.getByText("Setting saved. The display is restarting.", { exact: true }).waitFor();
        await homeAssistantHeading.click();
        assert(!(await badge.isVisible()), `${testCase.name}: disabled ESPHome has no On badge`);
        assert(
          await connectors.getByRole("heading", { name: "Companion", exact: true }).count() > 0,
          `${testCase.name}: Mac Companion setup remains available`,
        );
      } else {
        const banner = connectors.getByRole("note").filter({
          hasText: "Use the EspDesktop companion app to pair a compatible display.",
        });
        const guide = banner.getByRole("link", { name: "Download and setup guide", exact: true });
        assert(await guide.isVisible(), `${testCase.name}: unsupported profiles show the Mac app setup guide`);
        assert.strictEqual(await guide.getAttribute("href"), "https://espdesktop.com/screens/4848s040#download");
        assert(await banner.evaluate(element => element.classList.contains("sp-info-panel")),
          `${testCase.name}: the connector note uses the shared info banner style`);
      }
      for (const query of ["tab=connectors", "tab=connectors&connector=mac_companion", "tab=device&connector=mac_companion"]) {
        await page.goto(`http://espdesktop.test/${testCase.slug}?events=1&${query}`, { waitUntil: "domcontentloaded" });
        await page.waitForSelector("#sp-device.active #sp-connectors");
        if (testCase.companionSupported) {
          const card = connectors.locator(".card").filter({ hasText: "Companion" });
          if (await card.evaluate(element => element.classList.contains("collapsed"))) {
            await card.getByRole("heading", { name: "Companion", exact: true }).click();
          }
          await connectors.getByText("Choose this display in the companion app and enter the code.", { exact: true }).waitFor();
        }
      }
      if (testCase.companionSupported) {
        const companion = connectors.locator(".card").filter({ hasText: "Companion" });
        const code = companion.locator(".sp-companion-code");
        await code.waitFor({ state: "visible" });
        assert.deepEqual(await code.locator(".sp-companion-code-letter").allTextContents(), [..."ABCD"]);
        assert.equal(await code.textContent(), "ABCD", "the boxes preserve the complete code for selection");
        const copy = companion.getByRole("button", { name: "Copy pairing code" });
        await copy.waitFor({ state: "visible" });
        await page.setViewportSize({ width: 320, height: 740 });
        assert(await code.evaluate(element => {
          const codeBounds = element.getBoundingClientRect();
          const letters = [...element.querySelectorAll(".sp-companion-code-letter")];
          return codeBounds.right <= innerWidth && letters.every(letter =>
            letter.getBoundingClientRect().top === letters[0].getBoundingClientRect().top);
        }), `${testCase.name}: all code boxes fit on one line at phone width`);
        assert.equal(await companion.getByText("Ready to pair", { exact: true }).isVisible(), false);
        assert.equal(await companion.getByRole("button", { name: "Clear downloaded app icons" }).isVisible(), false);

        Object.assign(pairingState, { active: false, paired: true, pairing_code: "" });
        await companion.getByText("Computer paired, but not connected", { exact: true }).waitFor({ state: "visible" });
        pairingState.connected = true;
        await companion.locator(".card-body").waitFor({ state: "hidden" });

        await companion.getByRole("heading", { name: "Companion", exact: true }).click();
        const clearIcons = companion.getByRole("button", { name: "Clear downloaded app icons" });
        const reset = companion.getByRole("button", { name: "Reset Companion pairing" });
        await clearIcons.waitFor({ state: "visible" });
        await reset.waitFor({ state: "visible" });
        await page.setViewportSize(testCase.viewport);
        const [clearBox, resetBox] = await Promise.all([clearIcons.boundingBox(), reset.boundingBox()]);
        assert(resetBox.x >= clearBox.x + clearBox.width + 8,
          `${testCase.name}: maintenance buttons have a visible gap`);
        assert.strictEqual(await clearIcons.evaluate(button => getComputedStyle(button).backgroundColor),
          "rgb(46, 46, 50)", `${testCase.name}: clear icons uses the dark secondary button style`);

        await page.setViewportSize({ width: 320, height: 740 });
        await page.waitForResponse(response => new URL(response.url()).pathname === "/companion/pairing");
        assert(await clearIcons.isVisible() && await reset.isVisible(),
          `${testCase.name}: maintenance buttons remain accessible after reopening and polling`);
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          `${testCase.name}: maintenance buttons fit on a narrow screen`);
      }
    } finally {
      await context.close();
    }
  }
}

async function assertColourSwatches(browser) {
  const testCase = CASES.find(item => item.slug === "guition-esp32-s3-4848s040");
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { homeAssistantSupport: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await installFakeEventSource(page);
  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
    await page.waitForFunction(() => window.__eventSources && window.__eventSources.length > 0);
    await page.evaluate(events => window.__seedEspState(events), seededEvents());
    await page.getByRole("tab", { name: "System" }).click();
    assert.strictEqual(await page.getByRole("heading", { name: "App icon colours", exact: true }).count(), 0,
      "System settings no longer contain global app icon colour switches");
    await page.getByRole("tab", { name: "Screen" }).click();
    const primary = page.locator("#sp-set-on-color");
    if (!await primary.isVisible()) await page.getByRole("heading", { name: "Active Colour", exact: true }).click();
    await primary.waitFor({ state: "visible" });
    async function assertPalette(group, label) {
      assert.strictEqual(await group.locator("button[data-color]").count(), 19, `${label}: 19 preset buttons`);
      assert.strictEqual(await group.locator(".sp-card-color-preset").count(), 20, `${label}: presets plus one custom swatch`);
      assert.strictEqual(await group.locator("label.sp-card-color-custom").count(), 1, `${label}: native picker is label-backed`);
      assert(await group.locator("label.sp-card-color-custom").isVisible(), `${label}: custom swatch is visible`);
      assert.strictEqual(await group.getByLabel("Choose custom colour", { exact: true }).getAttribute("type"), "color");
    }
    await assertPalette(primary, "Appearance");
    const primaryCustom = primary.locator(".sp-card-color-custom");
    const primaryPicker = primary.getByLabel("Choose custom colour", { exact: true });
    assert.strictEqual(await primaryPicker.inputValue(), "#0073ff");
    assert.strictEqual(await primaryCustom.getAttribute("data-selected"), "true", "existing non-preset theme colour selects the custom swatch");
    await primaryPicker.fill("#123abc");
    assert.strictEqual(await primaryCustom.getAttribute("data-selected"), "true");
    assert.strictEqual(await primaryCustom.getAttribute("data-has-color"), "true");
    assert.strictEqual(await primaryCustom.evaluate(el => getComputedStyle(el).backgroundColor), "rgb(18, 58, 188)");
    await primary.locator('[data-color="54B7C8"]').click();
    assert.strictEqual(await primary.locator('[data-color="54B7C8"]').getAttribute("aria-pressed"), "true");
    assert.strictEqual(await primaryCustom.getAttribute("data-selected"), "false");
    assert.strictEqual(await primaryPicker.inputValue(), "#123abc", "preset selection retains the native custom choice");
    await page.getByRole("tab", { name: "Layout" }).click();
    await page.locator('.sp-main [data-slot="1"]').click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await page.getByRole("button", { name: "Background", exact: true }).click();
    const colours = page.locator('.sp-settings-modal').getByRole("group", { name: "Card colour presets", exact: true });
    await assertPalette(colours, "Card background");
    const defaultPreset = await colours.locator('[aria-pressed="true"]').getAttribute("data-color");
    await colours.locator('[data-color="6036B2"]').click();
    assert.strictEqual(await colours.locator('[data-color="6036B2"]').getAttribute("aria-pressed"), "true");
    await colours.getByLabel("Choose custom colour", { exact: true }).fill("#abcdef");
    assert.strictEqual(await colours.locator('.sp-card-color-custom').getAttribute("data-selected"), "true");
    assert.strictEqual(await colours.locator('[aria-pressed="true"]').count(), 0);
    await page.getByRole("button", { name: "Reset colours to defaults", exact: true }).click();
    assert.strictEqual(await colours.locator('[aria-pressed="true"]').getAttribute("data-color"), defaultPreset,
      "reset selects the original default background swatch");
    assert.strictEqual(await colours.locator('.sp-card-color-custom').getAttribute("data-selected"), "false");
    assert.deepStrictEqual(errors, []);
  } finally { await context.close(); }
}

async function assertScreensaverPinRemoval(browser) {
  const testCase = ACTIVE_CASES[0];
  const context = await browser.newContext({ viewport: testCase.viewport });
  const pin = { enabled: true, pin: "2468", posts: [] };
  const resetState = { epoch: 3, pending: false, requests: [] };
  await installRoutes(context, testCase.slug, { screensaverPinState: pin, resetState, nativeState: nativeConfigState(testCase.slug) });
  const page = await context.newPage();
  await installFakeEventSource(page);
  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#sp-app");
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await page.evaluate(events => window.__seedEspState(events), seededEvents());
    await page.getByRole("tab", { name: "Screen" }).click();
    await page.locator("#sp-settings .card-header").getByText("Screen Saver", { exact: true }).waitFor();
    assert.strictEqual(await page.getByText("Pin Protection", { exact: true }).count(), 0);
    assert.strictEqual(await page.locator("#sp-set-screensaver-pin").count(), 0);
    assert.strictEqual(pin.posts.length, 0, "opening settings leaves old firmware untouched");

    await importBackup(page, backupFixture(testCase.slug, testCase.slots, testCase.slug), "screensaver-pin-restore");
    await page.locator(".sp-banner").filter({ hasText: "Configuration imported successfully" }).waitFor();
    assert.deepStrictEqual(pin.posts, [{ enabled: false, pin: "" }]);
    assert.strictEqual(pin.pin, "");
    assert.strictEqual(pin.enabled, false);
  } finally { await context.close(); }
}

async function assertFixedCardCorners(browser, testCase) {
  const context = await browser.newContext({ viewport: testCase.viewport });
  try {
    await installRoutes(context, testCase.slug);
    const page = await context.newPage();
    await installFakeEventSource(page);
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await page.evaluate(events => window.__seedEspState(events), [
      ...seededEvents(),
      { id: "select-screen__rotation", state: "0", value: "0", option: ["0", "90", "180", "270"] },
      { id: "select-screen__card_curve", state: "Small", value: "Small" }, // Older firmware.
    ]);
    await page.getByRole("tab", { name: "Screen", exact: true }).click();
    assert.strictEqual(await page.getByRole("heading", { name: "Card Style", exact: true }).count(), 0);
    assert.strictEqual(await page.getByRole("group", { name: "Card curve", exact: true }).count(), 0);
    assert.deepStrictEqual(await page.locator("#sp-settings .card-header h3").allTextContents().then(titles => titles.slice(0, 4)),
      ["Active Colour", "App Subpages", "Theme", "Clock Bar"]);
    assert.strictEqual(await page.locator("#sp-set-wallpaper, #sp-set-card-transparency, #sp-set-active-card-transparency").count(), 0,
      "wallpaper controls belong exclusively to the wallpaper PR");

    const profile = readManifest().devices[testCase.slug];
    const substitutions = profile.firmware.package.substitutions;
    const width = Number(substitutions.screen_width.replaceAll('"', ""));
    const expected = Number(substitutions.radius.replace("px", ""));
    if (/^guition-esp32-p4-jc8012p4a1(?:-v[23])?$/.test(testCase.slug)) {
      assert.strictEqual(expected, 32, `${testCase.slug}: the 10.1-inch firmware profile uses 32px corners`);
    }
    const radius = await page.evaluate(logicalWidth => parseFloat(document.documentElement.style.getPropertyValue("--btn-r")) * logicalWidth / 100, width);
    assert(Math.abs(radius - expected) < .001, `${testCase.slug}: the preview must retain the Large radius of ${expected}px`);

    await openBackupControls(page);
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export", exact: true }).click();
    const download = await downloadPromise;
    const archive = readStoredZip(new Uint8Array(fs.readFileSync(await download.path())));
    const backup = JSON.parse(Buffer.from(archive["backup.json"]).toString("utf8"));
    assert(!Object.hasOwn(backup.screen, "card_curve"), "New backups omit the retired preference");
  } finally { await context.close(); }
}

// Read the actual rasterized border so covered outlines and thin clipped
// corners fail even when the CSS reports the expected selection state.
async function assertPreviewOutlinePixels(page, selector, label, expectedWidth = 2) {
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  // Measure and capture in viewport coordinates. A full-page capture can
  // reflow the preview and leave its responsive SVG out of sync with the pixels.
  const ready = await page.waitForFunction(selector => {
    // A preview redraw replaces the card. Query the live card and its outline
    // on each frame instead of waiting for an old element to stabilize.
    const card = document.querySelector(selector);
    const outline = card?.querySelector(":scope > .sp-card-outline");
    if (!outline?.firstElementChild) return null;
    const bounds = card.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    if (bounds.left < 0 || bounds.top < 0 || bounds.right > innerWidth || bounds.bottom > innerHeight) {
      card.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      return null;
    }
    const style = getComputedStyle(card);
    const radiusName = card.classList.contains("sp-empty-cell") ? "--empty-r" : "--btn-r";
    return { width: bounds.width, height: bounds.height, left: bounds.left, top: bounds.top, scale: window.devicePixelRatio,
      radius: parseFloat(getComputedStyle(document.documentElement).getPropertyValue(radiusName)) * document.querySelector(".sp-screen").clientWidth / 100,
      continuous: style.clipPath.startsWith("path("), dashed: card.classList.contains("sp-empty-cell") };
  }, selector);
  const geometry = await ready.jsonValue();
  await ready.dispose();
  const png = await page.screenshot({ animations: "disabled", scale: "device" });

  const thicknesses = await page.evaluate(async ({ geometry: g, png }) => {
    const image = new Image(); image.src = png; await image.decode();
    const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
    const ctx = canvas.getContext("2d"); ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
    const ink = (x, y) => {
      // Interpolate pixel centers to avoid diagonal sampling bias at low DPI.
      x = (x + g.left) * g.scale - .5; y = (y + g.top) * g.scale - .5;
      const px = Math.floor(x), py = Math.floor(y), fx = x - px, fy = y - py;
      const sample = (sx, sy) => {
        if (sx < 0 || sy < 0 || sx >= image.width || sy >= image.height) return 0;
        const i = (sy * image.width + sx) * 4;
        return Math.max(0, Math.min(1, (Math.min(pixels[i], pixels[i + 2]) - pixels[i + 1]) / 255));
      };
      return sample(px, py) * (1 - fx) * (1 - fy) + sample(px + 1, py) * fx * (1 - fy) +
        sample(px, py + 1) * (1 - fx) * fy + sample(px + 1, py + 1) * fx * fy;
    };
    const thickness = (x, y, nx, ny) => {
      let total = 0;
      // Include antialiased pixels immediately outside the mathematical edge.
      for (let d = -1; d < 5; d += .25) total += ink(x + nx * d, y + ny * d) * .25;
      return total;
    };
    const groups = [[], [], [], [], []];
    for (let i = 6; i <= 26; ++i) {
      const a = i * Math.PI / 64, c = Math.cos(a), s = Math.sin(a);
      const x = g.continuous ? g.radius * 2 * (1 - Math.sqrt(c)) : g.radius * (1 - c);
      const y = g.continuous ? g.radius * 2 * (1 - Math.sqrt(s)) : g.radius * (1 - s);
      const gx = g.continuous ? c ** 1.5 : c, gy = g.continuous ? s ** 1.5 : s;
      const length = Math.hypot(gx, gy), nx = gx / length, ny = gy / length;
      groups[0].push(thickness(x, y, nx, ny));
      groups[1].push(thickness(g.width - x, y, -nx, ny));
      groups[2].push(thickness(x, g.height - y, nx, -ny));
      groups[3].push(thickness(g.width - x, g.height - y, -nx, -ny));
      const edge = g.width / 2 + i - 16;
      groups[4].push(thickness(edge, 0, 0, 1), thickness(edge, g.height, 0, -1));
    }
    return groups.map(group => {
      const inked = g.dashed ? group.filter(value => value > 1) : group;
      return { samples: inked.length, width: inked.reduce((sum, value) => sum + value, 0) / inked.length };
    });
  }, { geometry, png: `data:image/png;base64,${png.toString("base64")}` });
  for (const [index, measurement] of thicknesses.entries()) {
    assert(measurement.samples >= 3 && Math.abs(measurement.width - expectedWidth) < .8,
      `${label}: ${index < 4 ? "corner " + index : "straight sides"} must show an even ${expectedWidth}px outline: ${JSON.stringify(thicknesses)}`);
  }
  // Average opposing corners to cancel pixel-phase differences when card
  // bounds land between device pixels. Each corner still has its own limit.
  const cornerWidth = thicknesses.slice(0, 4).reduce((sum, value) => sum + value.width, 0) / 4;
  assert(Math.abs(cornerWidth - thicknesses[4].width) < .65,
    `${label}: corner thickness must match the sides: ${JSON.stringify(thicknesses)}`);
}

async function assertPreviewOutlines(browser, testCase, exhaustive = false) {
  const context = await browser.newContext({ viewport: testCase.viewport, deviceScaleFactor: 2 });
  try {
    await installRoutes(context, testCase.slug);
    const page = await context.newPage();
    await installFakeEventSource(page);
    await page.addInitScript(() => { window.__ESPDESKTOP_TEST_HOOKS__ = {}; });
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await page.evaluate(events => window.__seedEspState(events), seededEvents());
    await page.locator('.sp-main > .sp-btn[data-slot="1"]').click();
    await page.waitForSelector('.sp-main > .sp-btn[data-slot="1"].sp-selected');
    const outlineStyle = await page.addStyleTag({ content: ".sp-btn,.sp-empty-cell{transition:none!important;--accent:#ff00ff!important;--card-outline-color:#ff00ff!important}" });
    // Keep the normal smoke run bounded: cover plain, image, artwork, slider
    // and QR content. The opt-in sweep covers every card type.
    const fixtures = await page.evaluate(exhaustive => {
      const hooks = window.__ESPDESKTOP_TEST_HOOKS__.config;
      const keys = exhaustive
        ? [...new Set([...hooks.cardContractCardKeys(), ...hooks.buttonTypePickerKeysFor(false), "media_cover_art"])]
        : ["weather", "image", "media_cover_art", "light_brightness"];
      return keys.map(key => {
        const config = hooks.buttonTypeDefaultConfig(key);
        return config ? { key, config: hooks.serializeButtonConfig(config) } : null;
      }).filter(Boolean);
    }, exhaustive);
    assert(fixtures.some(fixture => fixture.key === "image"), "outline sweep must include image cards");
    if (testCase.mediaCoverArtSupported) assert(fixtures.some(fixture => fixture.key === "media_cover_art"), "outline sweep must include Cover Art");
    for (const fixture of fixtures) {
      await page.evaluate(config => window.__seedEspState([
        { id: "text-button_order", state: "1" }, { id: "text-button_1_config", state: config },
      ]), fixture.config);
      const card = page.locator('.sp-main > .sp-btn[data-slot="1"]');
      // Info-only profiles deliberately hide unsupported cards.
      if (!(await card.count())) continue;
      await assertPreviewOutlinePixels(page, '.sp-main > .sp-btn[data-slot="1"].sp-selected', `${testCase.slug}/${fixture.key}`);
    }
    const empty = ".sp-main > .sp-empty-cell:not(.sp-info-only-hidden)";
    await page.locator(empty).first().hover();
    await assertPreviewOutlinePixels(page, empty, `${testCase.slug}/empty`);
    if (testCase.slug === "guition-esp32-s3-4848s040") {
      await page.evaluate(() => window.__seedEspState([
        { id: "text-button_order", state: "1,2" },
        { id: "text-button_2_config", state: "media_player.living;Speakers;Auto;Auto;speaker_group;;media" },
      ]));
      await assertPreviewOutlinePixels(page, '.sp-main > .sp-media-group-active[data-slot="2"]:not(.sp-selected)',
        `${testCase.slug}/speaker group`, 3);
    }
    // A resized, large artwork card exercises mask regeneration as well as layering.
    if (testCase.mediaCoverArtSupported) {
      const art = fixtures.find(fixture => fixture.key === "media_cover_art");
      await page.evaluate(config => window.__seedEspState([
        { id: "text-button_order", state: "1b" }, { id: "text-button_1_config", state: config },
      ]), art.config);
      await page.setViewportSize({ width: 700, height: 900 });
      const card = page.locator('.sp-main > .sp-btn[data-slot="1"]');
      if (!(await card.evaluate(card => card.classList.contains("sp-selected")))) await card.click();
      // Move away from the card so its resize handle does not cover the measured corner.
      await page.mouse.move(0, 0);
      await assertPreviewOutlinePixels(page, '.sp-main > .sp-btn[data-slot="1"].sp-selected', `${testCase.slug}/resized artwork`);
    }
    await outlineStyle.evaluate(style => style.remove());
    if (process.env.ESPDESKTOP_OUTLINE_SCREENSHOT) await page.locator(".sp-screen").screenshot({ path: process.env.ESPDESKTOP_OUTLINE_SCREENSHOT });
  } finally { await context.close(); }
}

async function assertContinuousPreview(browser, testCase) {
  const context = await browser.newContext({ viewport: testCase.viewport });
  try {
    await installRoutes(context, testCase.slug);
    const page = await context.newPage();
    await installFakeEventSource(page);
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await page.evaluate(events => window.__seedEspState(events), seededEvents());
    const checkShape = async (previousClip = "") => {
      // Resizing may replace the card node. Read its path and geometry together
      // from the live grid after the replacement has received its new outline.
      const result = await page.waitForFunction(old => {
        const card = document.querySelector(".sp-main > .sp-btn");
        const screen = document.querySelector(".sp-screen");
        if (!card || !screen) return null;
        const { clipPath: clip, width, height } = getComputedStyle(card);
        if (!clip.startsWith("path(") || clip === old || !parseFloat(width) || !parseFloat(height)) return null;
        const radius = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--btn-r")) * screen.clientWidth / 100;
        const path = new Path2D(clip.slice(6, -2));
        const ctx = document.createElement("canvas").getContext("2d");
        return { clip, radius, width, height,
          edgeClear: !ctx.isPointInPath(path, radius, radius * .02),
          interiorSolid: ctx.isPointInPath(path, radius, radius * .1),
          cornerClear: !ctx.isPointInPath(path, 0, 0),
          centerSolid: ctx.isPointInPath(path, parseFloat(width) / 2, parseFloat(height) / 2) };
      }, previousClip);
      const { clip, ...geometry } = await result.jsonValue();
      await result.dispose();
      assert(geometry.edgeClear && geometry.interiorSolid && geometry.cornerClear && geometry.centerSolid,
        `${testCase.slug}: the clip path follows the firmware curve (${JSON.stringify(geometry)})`);
      return clip;
    };
    const before = await checkShape();
    await page.setViewportSize({ width: 700, height: 900 });
    await checkShape(before);
    const gaps = await page.locator(".sp-main").evaluate(grid => ({
      row: parseFloat(getComputedStyle(grid).rowGap),
      column: parseFloat(getComputedStyle(grid).columnGap),
      expected: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--grid-gap")) * document.querySelector(".sp-screen").clientWidth / 100,
    }));
    assert(Math.abs(gaps.row - gaps.expected) < .05 && Math.abs(gaps.column - gaps.expected) < .05,
      "preview card gaps must retain the configured scale after resizing");
    const frame = await page.locator(".sp-screen").evaluate(screen => ({
      gridWidth: screen.clientWidth,
      previewWidth: screen.offsetWidth,
    }));
    assert.equal(frame.gridWidth, frame.previewWidth, "the editor frame stays outside the display area");
  } finally { await context.close(); }
}

async function assertWeatherWidthScaling(browser) {
  const { createWebStyles } = loadTypeScriptModule(path.join(ROOT, "src/webserver/application/styles.ts"));
  const layoutScript = require("esbuild").buildSync({entryPoints:[path.join(ROOT,"src/webserver/application/weather_daily_preview.ts")],bundle:true,write:false,format:"iife",globalName:"WeatherPreview"}).outputFiles[0].text;
  const page = await browser.newPage();
  try {
    await page.setContent('<style>' + createWebStyles(false) + '</style><div id="weather" class="sp-btn sp-weather-daily-card" style="position:relative;width:120px;height:120px;--btn-label:16px;--btn-icon:32px;--btn-pad:8px;--r:8px"><span class="sp-weather-days">' +
      Array.from({ length: 8 }, (_, i) => '<span class="sp-weather-day"><span class="mdi">☀</span><span>' + (i ? 'Tues' : 'Today') + '</span><span class="sp-weather-temperature-high">18°/2°</span></span>').join('') + '</span></div>');
    const firstDayRows = await page.locator('.sp-weather-day').first().evaluate(day => Array.from(day.children).map(child => child.textContent));
    assert.deepStrictEqual(firstDayRows, ['☀', 'Today', '18°/2°'], 'Daily preview matches the device order and omits a separate low temperature row.');
    await page.addScriptTag({content:layoutScript});
    await page.evaluate(() => {
      window.weatherLayout = WeatherPreview.createWeatherDailyPreviewLayout(document, { displayWidth: 480, displayHeight: 480 }, () => false);
      window.weatherLayout.observe(document.querySelector('#weather'));
    });
    const counts = [];
    for (const width of [120, 240, 420, 900]) {
      await page.locator('#weather').evaluate((card, value) => { card.style.width = value + 'px'; card.getBoundingClientRect(); }, width);
      await page.waitForFunction(value => Math.abs(document.querySelector("#weather").getBoundingClientRect().width - value) < 1, width);
      await page.evaluate(() => new Promise(requestAnimationFrame));
      counts.push(await page.locator('.sp-weather-day').evaluateAll(days => days.filter(day => getComputedStyle(day).display !== 'none').length));
      const fill = await page.locator('.sp-weather-days').evaluate(row => {
        const columns = Array.from(row.children).filter(day => !day.hidden).map(day => day.getBoundingClientRect());
        const bounds = row.getBoundingClientRect();
        return {left: columns[0].left - bounds.left, right: bounds.right - columns[columns.length - 1].right,
          widths: columns.map(column => column.width)};
      });
      assert(Math.abs(fill.left) < 1 && Math.abs(fill.right) < 1,
        'Visible forecast days fill the row at every card width, including when all eight fit: ' + JSON.stringify(fill));
      assert(Math.max(...fill.widths) - Math.min(...fill.widths) < 1, 'Forecast panels share the remaining space equally.');

    }
    assert(counts[0] === 1 && counts[3] === 8 && counts.every((count, i) => i === 0 || count > counts[i - 1]),
      'Daily forecast preview adds complete day columns as its width increases: ' + counts.join(','));
    await page.locator('#weather').evaluate(card => { card.style.width = '420px'; card.getBoundingClientRect(); });
    const columnGap = await page.locator('.sp-weather-day').evaluateAll(days => {
      const visible = days.filter(day => getComputedStyle(day).display !== 'none');
      return visible[1].getBoundingClientRect().left - visible[0].getBoundingClientRect().right;
    });
    assert(columnGap >= 19, 'Daily forecast preview matches the wider device gap between columns: ' + columnGap);
    for (const [height, expectedRows] of [[120, 1], [160, 1], [240, 2]]) {
      await page.locator('#weather').evaluate((card, value) => { card.style.height = value + 'px'; }, height);
      await page.waitForFunction(value => Math.abs(document.querySelector('#weather').getBoundingClientRect().height - value) < 1, height);
      // ResizeObserver updates the row plan after layout. Measure the settled
      // result rather than racing the change from a single row to a grid.
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.strictEqual(Number(await page.locator('#weather').getAttribute('data-weather-rows')), expectedRows,
        `Forecast height ${height}px uses ${expectedRows} row(s).`);
      const columns = await page.locator('.sp-weather-day').evaluateAll(days => days
        .filter(day => getComputedStyle(day).display !== 'none').map(day => {
          const column = day.getBoundingClientRect();
          const [icon, weekday, temperature] = Array.from(day.children).map(child => child.getBoundingClientRect());
          return { left: column.left, top: column.top, bottom: column.bottom,
            iconLeft: icon.left, iconTop: icon.top, iconBottom: icon.bottom,
            dayLeft: weekday.left, dayTop: weekday.top,
            temperatureLeft: temperature.left, temperatureBottom: temperature.bottom };
        }));
      for (const column of columns) {
        assert([column.iconLeft, column.dayLeft, column.temperatureLeft].every(left => Math.abs(left - column.left) < 1),
          'Each forecast day aligns its icon and text to the left.');
        if (expectedRows === 1) {
          assert(Math.abs(column.iconTop - column.top) < 1 && Math.abs(column.temperatureBottom - column.bottom) < 1,
            'Single-row forecasts keep icons at the top and temperatures at the bottom as the card height changes.');
          assert(column.dayTop - column.iconBottom > 10, 'Single-row forecast text has open space above it.');
        } else {
          assert(column.iconTop >= column.top && column.temperatureBottom <= column.bottom &&
            Math.abs((column.iconTop - column.top) - (column.bottom - column.temperatureBottom)) < 1,
            'Grid forecasts centre each complete icon and temperature group within its row.');
          assert(column.dayTop - column.iconBottom >= 5, 'Grid forecast text keeps its compact icon gap.');
        }
      }
    }
    console.log('Daily forecast browser scaling passed: ' + counts.join(',') + ' complete columns.');
    await page.evaluate(() => window.weatherLayout.disconnect());
    const profile = readManifest().devices['guition-esp32-s3-4848s040'].web;
    const vars = { '--screen-w': '480px', '--screen-aspect': '1/1', '--grid-cols': 'repeat(3,1fr)', '--grid-rows': 'repeat(3,1fr)' };
    for (const [key, value] of Object.entries(profile.grid)) {
      if (typeof value === 'number') vars['--grid-' + key] = value + 'cqw';
    }
    for (const [key, variable] of [['padding', '--btn-pad'], ['radius', '--btn-r'], ['labelSize', '--btn-label'], ['iconSize', '--btn-icon'], ['smallTextSize', '--btn-small-text']]) {
      vars[variable] = profile.btn[key] + 'cqw';
    }
    const roboto = fs.readFileSync(path.join(ROOT, 'common/assets/fonts/roboto-latin.woff2')).toString('base64');
    await page.setContent('<style>@font-face{font-family:Roboto;src:url(data:font/woff2;base64,' + roboto + ')}' + createWebStyles(false) + '</style>' +
      '<div class="sp-screen" style="' + Object.entries(vars).map(([key, value]) => key + ':' + value).join(';') + '"><div class="sp-main">' +
      '<div id="weather" class="sp-btn sp-weather-daily-card" style="grid-column:span 3"><span class="sp-weather-days">' +
      ['Today','Tues','Weds','Thurs','Fri','Sat','Sun','Mon'].map(day => '<span class="sp-weather-day"><span class="mdi">☀</span><span>' + day + '</span><span class="sp-weather-temperature-high">18°/2°</span></span>').join('') + '</span></div></div></div>');
    await page.evaluate(() => document.fonts.ready);
    await page.addScriptTag({content:layoutScript});
    await page.evaluate(() => {
      window.weatherLayout = WeatherPreview.createWeatherDailyPreviewLayout(document, { displayWidth: 480, displayHeight: 480 }, () => false);
      window.weatherLayout.observe(document.querySelector('#weather'));
    });
    for (const width of [360, 480, 960]) {
      await page.locator('.sp-screen').evaluate((screen, value) => screen.style.setProperty('--screen-w', value + 'px'), width);
      for (const [span, expected] of [[1, 1], [2, 2], [3, 4]]) {
        await page.locator('#weather').evaluate((card, value) => card.style.gridColumn = 'span ' + value, span);
        await page.waitForFunction(count => Array.from(document.querySelectorAll('.sp-weather-day')).filter(day => !day.hidden).length === count, expected, { timeout: 5000 }).catch(async error => {
          const geometry = await page.locator('#weather').evaluate(card => {
            const context = document.createElement('canvas').getContext('2d');
            context.font = getComputedStyle(card.querySelector('.sp-weather-day')).font;
            const scale = card.closest('.sp-screen').clientWidth / 480;
            return { width: card.clientWidth, screen: card.closest('.sp-screen').clientWidth,
              padding: getComputedStyle(card).paddingLeft, font: context.font,
              glyphs: Array.from('-18.8°').map(glyph => context.measureText(glyph).width / scale),
              gap: card.querySelector('.sp-weather-days').style.gap,
              days: Array.from(card.querySelectorAll('.sp-weather-day')).filter(day => !day.hidden).length };
          });
          throw new Error('S3 forecast mismatch at preview width ' + width + ', span ' + span + ': ' + JSON.stringify(geometry), { cause: error });
        });
        await page.waitForFunction(() => {
          const day = document.querySelector('.sp-weather-day');
          return getComputedStyle(day).fontSize === getComputedStyle(day.parentElement.parentElement).fontSize;
        });
        const typography = await page.locator('.sp-weather-day').first().evaluate(day => ({ day: getComputedStyle(day).fontSize, card: getComputedStyle(day.parentElement.parentElement).fontSize }));
        assert.strictEqual(typography.day, typography.card, 'Daily text keeps the device font size instead of scaling against its own card.');
        if (span === 3) {
          const spacing = await page.locator('#weather').evaluate(card => {
            const days = Array.from(card.querySelectorAll('.sp-weather-day')).filter(day => !day.hidden);
            const scale = card.closest('.sp-screen').clientWidth / 480;
            const row = card.querySelector('.sp-weather-days').getBoundingClientRect();
            const bounds = days.map(day => day.getBoundingClientRect());
            return { widths: bounds.map(day => day.width / scale),
              gap: (bounds[1].left - bounds[0].right) / scale,
              unused: (row.right - bounds[bounds.length - 1].right) / scale };
          });
          assert(Math.abs(spacing.unused) < 1 && Math.max(...spacing.widths) - Math.min(...spacing.widths) < 1,
            'S3 forecast panels stretch equally to fill the row at every preview scale: ' + JSON.stringify(spacing));
          assert(spacing.widths.every(width => width >= 80) && spacing.gap >= 24,
            'S3 forecast days retain readable minimum widths and gaps: ' + JSON.stringify(spacing));
        }
      }
    }
    for(const previewWidth of [360,480,960]) {
      await page.locator('.sp-screen').evaluate((screen,value)=>screen.style.setProperty('--screen-w',value+'px'),previewWidth);
      for(const [wide,tall,columns,rows,list] of [[1,1,1,1,false],[2,1,2,1,false],[3,1,4,1,false],
        [1,2,1,2,false],[2,2,2,2,false],[3,2,4,2,false],[1,3,1,3,false],[2,3,2,3,false],[3,3,3,3,false]]) {
        await page.locator('#weather').evaluate((card,span)=>{card.style.gridColumn='span '+span[0];card.style.gridRow='span '+span[1];},[wide,tall]);
        await page.waitForFunction(expected=>{
          const card=document.querySelector('#weather');
          const days=[...card.querySelectorAll('.sp-weather-day')].filter(day=>!day.hidden);
          return Number(card.dataset.weatherColumns)===expected[0] && Number(card.dataset.weatherRows)===expected[1]
            && days.length===Math.min(8,expected[0]*expected[1]) && card.querySelector('.sp-weather-days').classList.contains('sp-weather-list')===expected[2];
        },[columns,rows,list],{timeout:5000});
        const bounds=await page.locator('#weather').evaluate(card=>{
          const area=card.querySelector('.sp-weather-days').getBoundingClientRect();
          return [...card.querySelectorAll('.sp-weather-day:not([hidden])')].every(day=>[...day.children].every(label=>{
            const r=label.getBoundingClientRect();return r.left>=area.left-1 && r.top>=area.top-1 && r.right<=area.right+1 && r.bottom<=area.bottom+1;
          }));
        });
        assert(bounds,`${wide}w ${tall}h forecast content fits at preview width ${previewWidth}`);
        if(wide===1 && tall>1){
          assert.deepEqual(await page.locator('#weather .sp-weather-day:not([hidden])>span:nth-child(2)').allTextContents(),
            ['Today','Tues','Weds'].slice(0,rows),'Narrow stacked cards show consecutive days without skipping entries');
        }
        if(rows>1 && !list){
          const spacing=await page.locator('#weather').evaluate((card,columns)=>{
            const scale=card.closest('.sp-screen').clientWidth/480;
            const days=[...card.querySelectorAll('.sp-weather-day:not([hidden])')];
            return days.map((day,index)=>{
              const [icon,label,temperature]=[...day.children].map(child=>child.getBoundingClientRect());
              const previous=index>=columns?days[index-columns].lastElementChild.getBoundingClientRect():null;
              return {iconGap:(label.top-icon.bottom)/scale,
                rowGap:previous?(icon.top-previous.bottom)/scale:null};
            });
          },columns);
          assert(spacing.every(day=>day.iconGap>=7 && day.iconGap<=9),
            'Grid icons have a visible gap before the day at every preview scale: '+JSON.stringify(spacing));
          assert(spacing.every(day=>day.rowGap===null || day.rowGap>=13),
            'Grid rows have more separation than icon/data lines: '+JSON.stringify(spacing));
        }
      }
    }
    console.log('All nine S3 forecast spans reflow into stacked rows and grids at three preview scales; 3w2h shows eight days.');
    await page.locator('.sp-screen').screenshot({ path: '/tmp/weather-preview-s3-after.png' });
    console.log('S3 forecast preview matches device spans 1×1, 2×1, 3×1: 1,2,4 days at three preview scales.');
  } finally { await page.close(); }
}

// Check the visible layout: Chromium may serialize flex-start as flow-start.
async function assertForecastLeftAlignment(day) {
  const offsets = await day.evaluate(element => {
    const left = element.getBoundingClientRect().left;
    return Array.from(element.querySelectorAll(':scope > span'))
      .map(span => span.getBoundingClientRect().left - left);
  });
  assert(offsets.length > 0 && offsets.every(offset => Math.abs(offset) < 1),
    `Forecast icon and labels must align to the left edge: ${offsets}`);
}

async function assertS3ForecastEditorLayout(browser) {
  const slug = 'guition-esp32-s3-4848s040';
  const nativeState = nativeConfigState(slug);
  nativeState.document.buttons[1] = 'weather.home;;Auto;Auto;;;weather;daily';
  nativeState.document.settings.button_order = '1x,2,3w,4,5,6';
  const context = await browser.newContext({ viewport: { width: 1000, height: 900 } });
  await installRoutes(context, slug, { nativeState });
  const page = await context.newPage();
  await installFakeEventSource(page);
  try {
    await page.goto('http://espdesktop.test/' + slug + '?events=1');
    await page.waitForSelector('#sp-app');
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await seedNativeDocument(page, nativeState);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [1000, 1400]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.waitForFunction(() => document.querySelectorAll('.sp-weather-daily-card .sp-weather-day:not([hidden])').length === 4);
      const day = page.locator('.sp-weather-day:not([hidden])').first();
      await assertForecastLeftAlignment(day);
    }
    await page.locator('.sp-screen').screenshot({ path: '/tmp/weather-preview-s3-editor-after.png' });
    console.log('S3 editor integration: 3×1 forecast shows four left-aligned days before and after resizing.');
    await assertRetiredWeatherEditor(page);

    for (const [mode, label] of [["today", "Today"], ["tomorrow", "Tomorrow"]]) {
      nativeState.document.buttons[1] = `weather.home;;Auto;Auto;;;weather;${mode}`;
      await page.reload();
      await seedNativeDocument(page, nativeState);
      const days = page.locator('.sp-main [data-slot="1"] .sp-weather-day:not([hidden])');
      await days.filter({ hasText: label }).waitFor();
      assert.strictEqual(await days.count(), 1);
      const geometry = await days.first().evaluate(day => {
        const spans = day.querySelectorAll(':scope > span');
        return {icon: spans[0].getBoundingClientRect().top,
          text: spans[1].getBoundingClientRect().top, high: spans[2].textContent};
      });
      await assertForecastLeftAlignment(days.first());
      assert(geometry.icon < geometry.text && /^\d+°\/\d+°$/.test(geometry.high),
        'Single-day forecasts keep the icon above the day and show the high/low pair.');
      await page.setViewportSize({width: 1000, height: 1000});
      assert.strictEqual(await days.count(), 1, 'Single-day mode stays one day on a 3×1 card after resizing.');
      await assertRetiredWeatherEditor(page);
    }
    console.log('Saved Today/Tomorrow forecasts each show one day and retain the retired editor.');

  } finally { await context.close(); }
}

async function assertCompanionScreenSleep(browser, testCase) {
  const context = await browser.newContext({ viewport: testCase.viewport });
  const nativeState = nativeConfigState(testCase.slug);
  await installRoutes(context, testCase.slug, { nativeState });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await installFakeEventSource(page);
  const openSleepSettings = async () => {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#sp-app");
    await page.evaluate(events => window.__seedEspState(events), seededEvents());
    await page.getByRole("tab", { name: "Screen", exact: true }).click();
    await page.getByText("Screen Saver", { exact: true }).click();
  };
  try {
    await openSleepSettings();
    const sleep = page.locator("#sp-settings .card").filter({
      has: page.getByRole("heading", { name: "Screen Saver", exact: true }),
    });
    const brightness = sleep.getByRole("slider", { name: "Dimmed Screen Brightness", exact: true });
    await page.evaluate(() => window.__seedEspState([
      { id: "number-screen_saver__dimmed_brightness", state: "17 %", value: 17 },
      { id: "number-screen_saver__daytime_dimmed_brightness", state: "31 %", value: 31 },
      { id: "number-screen_saver__nighttime_dimmed_brightness", state: "3 %", value: 3 },
    ]));
    assert.strictEqual(await sleep.getByRole("slider").count(), 1);
    assert.strictEqual(await brightness.inputValue(), "17", "saved companion level is used in every brightness mode");

    const dim = page.getByLabel("Dim screen after", { exact: true });
    const off = page.getByLabel("Turn screen off after", { exact: true });
    await page.waitForFunction(() => !document.getElementById("sp-set-companion-dim-delay")?.disabled);
    assert.strictEqual(await dim.inputValue(), "30");
    assert.strictEqual(await off.inputValue(), "60");
    await dim.selectOption("120");
    await waitForNativeState(nativeState, () => nativeState.document.settings.companion_screen_dim_delay === "120",
      "companion dim delay is saved");
    await off.selectOption({ label: "Never" });
    await waitForNativeState(nativeState, () => nativeState.document.settings.companion_screen_off_delay === "0",
      "companion off delay is saved independently");
    await openSleepSettings();
    await page.waitForFunction(() => document.getElementById("sp-set-companion-off-delay")?.value === "0");
    assert.strictEqual(await dim.inputValue(), "120");

    const schedule = page.locator("#sp-settings .card").filter({ has: page.getByRole("heading", { name: "Night Schedule", exact: true }) });
    await schedule.locator(".card-header").click();
    await schedule.getByRole("button", { name: "Time", exact: true }).click();
    await schedule.getByLabel("At Night Time").selectOption("clock");
    const date = schedule.getByLabel("Show date", { exact: true });
    const dateRow = schedule.locator(".sp-toggle-row").filter({ has: page.locator("#sp-set-clock-date") });
    assert.strictEqual(await dateRow.isVisible(), false);
    await page.evaluate(() => window.__seedEspState([{ id: "switch-screen_saver__show_date", state: "OFF", value: false }]));
    await dateRow.waitFor({ state: "visible" });
    assert.strictEqual(await date.isChecked(), false);
    await page.evaluate(() => window.__seedEspState([{ id: "switch-clock_screensaver_show_date", state: "ON", value: true }]));
    assert.strictEqual(await date.isChecked(), true);
    assert.deepStrictEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function assertFixedAppIconControls(browser, testCase) {
  if (!testCase.companionSupported) return;
  for (const native of [false, true]) {
    const fixture = nativeConfigState(testCase.slug);
    fixture.document.buttons[1] = "com.apple.finder;Finder;Monitor;Auto;;;companion;;";
    fixture.document.buttons[2] = "com.apple.Safari;Safari;Monitor;Auto;;;companion;;icon_size=small";
    const context = await browser.newContext({ viewport: testCase.viewport });
    await installRoutes(context, testCase.slug, { nativeState: native ? fixture : null });
    const page = await context.newPage();
    await installFakeEventSource(page);
    const errors = [];
    const retiredSettingRequests = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => {
      const path = decodeURIComponent(new URL(request.url()).pathname).toLowerCase().replace(/ +/g, "_");
      if (path.includes("default_icon_size")) retiredSettingRequests.push(path);
    });
    try {
      await page.goto("http://espdesktop.test/" + testCase.slug + "?events=1", { waitUntil: "domcontentloaded" });
      await seedNativeDocument(page, fixture);
      await page.getByRole("tab", { name: "Screen", exact: true }).click();
      await page.getByRole("heading", { name: "Active Colour", exact: true }).waitFor();
      assert.strictEqual(await page.getByRole("group", { name: "Default app icon size", exact: true, includeHidden: true }).count(), 0);
      await page.getByRole("tab", { name: "Layout", exact: true }).click();
      await page.evaluate(() => window.__seedEspState([
        { id: "select-screen__default_icon_size", state: "Small", value: "Small" },
      ]));
      for (const slot of [1, 2]) {
        const card = page.locator('.sp-main [data-slot="' + slot + '"]');
        assert.strictEqual(await card.getAttribute("data-icon-size"), "large");
        assert(!(await card.locator(".sp-btn-label").isVisible()));
      }
      const card = page.locator('.sp-main [data-slot="2"]');
      await card.click({ button: "right" });
      const menu = page.locator(".sp-ctx-menu");
      assert.strictEqual(await menu.getByRole("button", { name: "App Icon Size", exact: true }).count(), 0);
      await menu.getByText("Edit Card", { exact: true }).click();
      const settings = page.locator(".sp-settings-modal");
      await settings.waitFor({ state: "visible" });
      assert.strictEqual(await settings.getByRole("group", { name: "App icon size", exact: true, includeHidden: true }).count(), 0);
      assert.deepStrictEqual(retiredSettingRequests, []);
      assert.deepStrictEqual(errors, []);
    } finally { await context.close(); }
  }
}

async function assertStandardIconSizes(browser, testCase) {
  for (const native of [true, false]) {
    console.log(`Checking fixed non-app icons: ${testCase.name}/${native ? "native" : "legacy"}`);
    const fixture = nativeConfigState(testCase.slug);
    fixture.document.buttons[1] = "light.kitchen;Kitchen;Lightbulb;Auto;;;;;icon_size=large";
    fixture.document.buttons[2] = "stats;Stats;Gauge;;;;companion;;icon_size=medium";
    fixture.document.buttons[3] = ";Monitor;Monitor;;;;subpage;;icon_size=large";
    fixture.document.subpages[3] = "~B,1|,light.kitchen,Kitchen,Lightbulb,Auto,,,,icon_size=large";
    const legacyTextState = {};
    const context = await browser.newContext({ viewport: testCase.viewport });
    await installRoutes(context, testCase.slug, { nativeState: native ? fixture : null, legacyTextState });
    const page = await context.newPage();
    await installFakeEventSource(page);
    async function assertFixed(slot) {
      const card = page.locator(`.sp-main [data-slot="${slot}"]`);
      assert.strictEqual(await card.getAttribute("data-icon-size"), "small", "ordinary icons ignore global and saved sizes");
      assert(await card.locator(".sp-btn-label").isVisible(), "ordinary icons retain their label");
      await card.click({ button: "right" });
      assert.strictEqual(await page.locator(".sp-ctx-menu").getByRole("button", { name: /Icon Size/ }).count(), 0,
        "ordinary icons have no size context menu");
      await page.locator(".sp-ctx-menu").getByText("Edit Card", { exact: true }).click();
      assert.strictEqual(await page.locator(".sp-settings-modal").getByRole("group", { name: /icon size/i }).count(), 0,
        "ordinary icons have no size editor");
      await page.keyboard.press("Escape");
    }
    try {
      await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.__eventSources?.length > 0);
      await seedNativeDocument(page, fixture);
      await page.evaluate(() => window.__seedEspState([
        { id: "select-screen__default_icon_size", state: "Large", value: "Large" },
      ]));
      await page.getByRole("tab", { name: "Layout" }).click();
      for (const slot of [1, 2, 3]) await assertFixed(slot);
      await page.locator('.sp-main [data-slot="3"] .sp-subpage-badge').click();
      await page.locator(".sp-back-btn").waitFor();
      await assertFixed(1);
    } finally { await context.close(); }
  }
}

async function assertRetiredWeatherEditor(page) {
  await page.locator('.sp-main [data-slot="1"]').click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const modal = page.locator(".sp-settings-overlay.sp-visible .sp-settings-modal");
  const notice = modal.getByText(/configuration has been kept/);
  if (!(await notice.isVisible())) {
    await modal.getByRole("button", { name: "Card Settings", exact: true }).click();
  }
  await notice.waitFor();
  assert.strictEqual(await modal.locator(
    '[id$="wind-source"], [id$="wind-direction"], [id$="wind-speed"], [id$="rainfall-source"], [id$="entity"], [id$="weather-display"]',
  ).count(), 0, "retired Weather cards have no source or mode controls");
}

async function assertSavedWeatherCard(browser, config, valueSelector, label) {
  const slug = "guition-esp32-p4-jc1060p470";
  const nativeState = nativeConfigState(slug);
  nativeState.document.buttons[1] = config;
  nativeState.document.buttons[2] = "weather.home;;Auto;Auto;;;weather;today";
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await installRoutes(context, slug, { nativeState });
  const page = await context.newPage();
  await installFakeEventSource(page);
  try {
    await page.goto(`http://espdesktop.test/${slug}?events=1`);
    await seedNativeDocument(page, nativeState);
    const value = page.locator(`.sp-main [data-slot="1"] ${valueSelector}`);
    const geometry = await value.evaluate(element => {
      const card = element.closest(".sp-btn").getBoundingClientRect();
      const rect = element.getBoundingClientRect();
      return { left: rect.left - card.left, bottom: card.bottom - rect.bottom };
    });
    assert(geometry.left >= 10 && geometry.bottom >= 10, `${label} preview retains card padding`);
    const secondaryTextStyle = element => {
      const css = getComputedStyle(element);
      return ["fontFamily", "fontSize", "fontWeight", "color", "opacity"].map(key => css[key]);
    };
    const forecast = page.locator('.sp-main [data-slot="2"] .sp-weather-temperature-high');
    assert.deepStrictEqual(await value.evaluate(secondaryTextStyle), await forecast.evaluate(secondaryTextStyle),
      `${label} secondary text matches forecast temperatures`);

    await assertRetiredWeatherEditor(page);
    await page.reload();
    await seedNativeDocument(page, nativeState);
    await value.waitFor();
    await assertRetiredWeatherEditor(page);
    assert.strictEqual(nativeState.document.buttons[1], config, `${label} retains its saved sources`);
    console.log(`${label} preview and retired editor preserve its saved configuration.`);
  } finally {
    await context.close();
  }
}

async function assertWindSensorEditor(browser) {
  await assertSavedWeatherCard(browser,
    "sensor.wind_direction;;Auto;Auto;sensor.wind_speed;;weather;wind;wind_source=sensors",
    ".sp-weather-wind-speed", "Wind");
}

async function assertRainfallEditor(browser) {
  await assertSavedWeatherCard(browser,
    "sensor.rainfall_today;;Auto;Auto;;;weather;rainfall",
    ".sp-rainfall-value", "Rainfall");
}

async function assertAppSubpageOpeningPreference(browser) {
  const testCase = ACTIVE_CASES[0];
  const fixture = nativeConfigState(testCase.slug);
  const context = await browser.newContext({ viewport: testCase.viewport });
  const routes = { nativeState: fixture, nativeAppSubpagePreference: true, nativeAppSubpageMode: true };
  await installRoutes(context, testCase.slug, routes);
  let finishConnectorStatus;
  const connectorStatus = new Promise(resolve => { finishConnectorStatus = resolve; });
  await context.route("**/connectors/status**", async route => {
    await connectorStatus;
    await route.fallback();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await installFakeEventSource(page);
  async function open() {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await seedNativeDocument(page, fixture);
    for (const name of ["Layout", "Screen", "System"])
      await page.getByRole("tab", { name, exact: true }).waitFor();
    assert.equal(await page.getByRole("tab", { name: "Layout", exact: true }).getAttribute("aria-selected"), "true");
    finishConnectorStatus();
    await page.getByRole("tab", { name: "Screen", exact: true }).click();
    const card = page.locator("#sp-settings .card").filter({ has: page.locator("#sp-set-app-subpage-mode") });
    assert.strictEqual(await card.locator(".card-header h3").textContent(), "App Subpages");
    assert.strictEqual(await card.evaluate(element => element.previousElementSibling.querySelector(".card-header h3").textContent), "Active Colour",
      "App Subpages appears directly below Active Colour on the Screen tab");
    if (await card.evaluate(element => element.classList.contains("collapsed"))) await card.locator(".card-header").click();
  }
  try {
    await open();
    const mode = page.getByRole("combobox", { name: "Open app subpages", exact: true });
    await page.waitForFunction(() => !document.querySelector("#sp-set-app-subpage-mode").disabled);
    assert.equal(await mode.inputValue(), "card", "new displays default to a single card press");
    for (const value of ["manual", "focus", "card"]) {
      await mode.selectOption(value);
      await waitForNativeState(fixture, () => fixture.document.settings.companion_app_subpage_mode === value,
        "save the opening mode with the layout");
    }
    await open();
    await page.waitForFunction(() => !document.querySelector("#sp-set-app-subpage-mode").disabled);
    assert.equal(await mode.inputValue(), "card");
    const modern = backupFixture(testCase.slug, testCase.slots);
    const modernLayout = structuredClone(fixture.document);
    modernLayout.settings.companion_app_subpage_mode = "focus";
    modern.native_config = createPanelConfigBackupPayload(encodePanelConfig(modernLayout));
    await importBackup(page, modern, "restore-app-subpage-mode");
    await page.locator(".sp-banner").filter({ hasText: "Configuration imported successfully" }).waitFor();
    assert.equal(fixture.document.settings.companion_app_subpage_mode, "focus");
    assert.equal(await page.locator("#sp-set-app-subpage-mode").inputValue(), "focus");
    const backup = backupFixture(testCase.slug, testCase.slots);
    backup.settings = { auto_open_app_subpages: false };
    delete backup.screen;
    const backupLayout = structuredClone(fixture.document);
    delete backupLayout.settings.companion_auto_open_app_subpages;
    delete backupLayout.settings.companion_app_subpage_mode;
    backup.native_config = createPanelConfigBackupPayload(encodePanelConfig(backupLayout));
    await importBackup(page, backup, "restore-app-switching");
    await page.locator(".sp-banner").filter({ hasText: "Configuration imported successfully" }).waitFor();
    await waitForNativeState(fixture, () => fixture.document.settings.companion_auto_open_app_subpages === "0",
      "older backup restores switching with the layout");
    await page.waitForFunction(() => document.querySelector("#sp-set-app-subpage-mode").value === "manual");
    routes.nativeAppSubpageMode = false;
    await open();
    await page.waitForFunction(() => !document.querySelector("#sp-set-app-subpage-mode").disabled);
    assert.equal(await mode.locator('option[value="card"]').count(), 0, "older firmware offers its two supported choices");
    const before = fixture.puts.length;
    await importBackup(page, modern, "restore-app-subpage-mode-requires-update");
    await page.locator(".sp-banner").filter({ hasText: "Update the panel firmware to restore the app subpage opening mode" }).waitFor();
    routes.nativeAppSubpagePreference = false;
    await open();
    await importBackup(page, backup, "restore-app-switching-requires-update");
    await page.locator(".sp-banner").filter({ hasText: "Update the panel firmware before restoring the automatic app switching setting" }).waitFor();
    assert.equal(fixture.puts.length, before, "an incompatible backup leaves the saved layout alone");

    assert.deepStrictEqual(errors, [], "the setting and device events cause no browser errors");
    console.log("Global app subpage preference browser checks passed.");
  } finally { await context.close(); }
}

async function assertSubpageTitleBarSetting(browser, testCase) {
  const fixture = nativeConfigState(testCase.slug);
  fixture.document.buttons[1] = "com.apple.Safari;Safari;Auto;Auto;;;companion;;app_shortcuts";
  fixture.document.subpages[1] = "~B,1|companion,shortcut.command+r,Reload,Refresh,Auto";
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { nativeState: fixture });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await installFakeEventSource(page);
  async function seed(clockOn, savedTitle) {
    await page.evaluate(({ clockOn, savedTitle }) => window.__seedEspState([
      { id: "switch-screen__clock_bar", state: clockOn ? "ON" : "OFF", value: clockOn },
      { id: "switch-subpage_title_bar_enabled", state: savedTitle ? "ON" : "OFF", value: savedTitle },
    ]), { clockOn, savedTitle });
    await page.waitForFunction(on => document.querySelector(".sp-topbar").classList.contains("sp-hidden") === !on, clockOn);
  }
  async function checkSubpage(compactTop) {
    await page.locator(".sp-back-btn").waitFor();
    assert(await page.locator(".sp-topbar").evaluate(el => el.classList.contains("sp-hidden")), "every subpage hides the entire bar");
    assert.strictEqual(await page.locator(".sp-clockbar-subpage-title,.sp-clock").count(), 0, "subpages have no title or clock");
    assert.strictEqual(await page.evaluate(() => document.documentElement.style.getPropertyValue("--grid-top")), compactTop,
      "subpages reclaim all header space even when Clock Bar is enabled");
    const bounds = await page.locator(".sp-back-btn .sp-back-hit:not([hidden])").boundingBox();
    await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await page.locator('.sp-main [data-slot="3"]').waitFor();
  }
  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
    await page.waitForSelector("#sp-app");
    await seedNativeDocument(page, fixture);
    await page.getByRole("tab", { name: "Screen", exact: true }).click();
    assert.strictEqual(await page.locator("#sp-set-subpage-title-bar").count(), 0, "obsolete title-bar control is removed");
    await page.getByRole("tab", { name: "Layout", exact: true }).click();
    await seed(false, true);
    const compactTop = await page.evaluate(() => document.documentElement.style.getPropertyValue("--grid-top"));
    for (const clockOn of [false, true]) {
      for (const savedTitle of [false, true]) {
        await seed(clockOn, savedTitle);
        for (const slot of [3, ...(testCase.companionSupported ? [1] : [])]) {
          await page.locator(`.sp-main [data-slot="${slot}"] .sp-subpage-badge`).dispatchEvent("click");
          await checkSubpage(compactTop);
          assert.strictEqual(await page.locator(".sp-topbar").evaluate(el => el.classList.contains("sp-hidden")), !clockOn,
            "returning home restores its own Clock Bar setting");
        }
      }
    }
    assert.deepStrictEqual(errors, []);
    console.log(`${testCase.name}: all subpages hide titles and bars, use compact spacing, and preserve the home setting.`);
  } finally { await context.close(); }
}

async function assertSubpageClockBar(browser, testCase) {
  await assertSubpageTitleBarSetting(browser, testCase);
}

async function assertWindowManagementCard(browser) {
  const testCase = CASES.find(item => item.slug === "guition-esp32-s3-4848s040");
  for (const [platform, action, unavailable] of [
    ["macos", "window.split.left", "window.windows.snap-layouts"],
    ["windows", "window.windows.snap-layouts", "window.split.left"],
  ]) {
    const fixture = nativeConfigState(testCase.slug);
    const legacyAction = "window.windows.browser-fullscreen";
    fixture.document.buttons = platform === "windows"
      ? { 1: legacyAction + ";Saved Browser Full Screen;Full Screen;Auto;;;companion" }
      : {};
    fixture.document.subpages = {};
    fixture.document.settings = { button_order: platform === "windows" ? "1" : "", web_onboarding_complete: "1" };
    const connectorsStatus = { onboarding_complete: true, mac_companion: {
      available: true, configured: true, paired: true, connected: true, platform,
    } };
    const context = await browser.newContext({ viewport: testCase.viewport });
    try {
      await installRoutes(context, testCase.slug, { nativeState: fixture, connectorsStatus, nativeV2: true });
      const page = await context.newPage();
      await installFakeEventSource(page);
      await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
      await page.waitForFunction(() => window.__eventSources?.at(-1)?.readyState === 1);
      await page.waitForLoadState("networkidle");
      await page.evaluate(events => window.__seedEspState(events), nativeDocumentEvents(fixture.document));
      await page.locator('.sp-main[aria-disabled="false"] .sp-empty-cell').first().click();
      await chooseCardType(page, "Window Management");
      const groupedPages = page.getByRole("region", { name: "Grouped pages" });
      const template = groupedPages.getByRole("button", { name: "Window Management card type" });
      await template.waitFor();
      assert.equal(await template.count(), 1, "only the paired platform's template is offered");
      assert.equal(await template.getAttribute("data-card-type"),
        platform === "windows" ? "companion_window_subpage" : "companion_mac_window_subpage");
      await chooseCardType(page, "Window Action");
      const selector = page.getByRole("combobox", { name: "Window action", exact: true });
      await selector.waitFor();
      assert.equal(await selector.locator(`option[value="${unavailable}"]`).count(), 0);
      const legacyOption = selector.locator(`option[value="${legacyAction}"]`);
      assert.equal(await legacyOption.count(), 0, "new Window Management tiles cannot select browser full screen");
      assert.equal(await selector.locator('option[value="window.restore"]').textContent(), "Return to Previous Size");
      await selector.selectOption(action);
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await waitForNativeState(fixture, () => Object.values(fixture.document.buttons)
        .some(value => value.startsWith("~" + action + ",") || value.startsWith(action + ";")),
        `${platform} Window Management action is saved`);
      if (platform === "windows") {
        await page.locator('.sp-main [data-slot="1"]').click();
        await page.getByRole("button", { name: "Edit", exact: true }).click();
        assert.equal(await selector.inputValue(), legacyAction, "a saved browser tile keeps its action");
        assert.equal(await legacyOption.isEnabled(), true, "the saved action can still be edited");
        await page.locator(".sp-settings-close").click();

      }

      await page.locator('.sp-main[aria-disabled="false"] .sp-empty-cell').first().click();
      await chooseCardType(page, "Window Management");
      await template.click();
      await page.getByRole("button", { name: "Save", exact: true }).click();
      const order = platform === "windows" ? "B,1,2,3,4,5,6,7," : "B,1,2,3,4,5,6,7,8";
      const findPage = () => fixture.puts.at(-1)?.layout?.pages.find(group => group.order === order);
      await waitForNativeState(fixture, findPage, `${platform} Window Management creates its default editable subpage`);
      const savedPage = findPage();
      assert.deepEqual(savedPage.cards.map(card => card.config.entity), platform === "windows" ? [
        "window.top", "window.windows.snap-layouts", "window.left", "window.restore",
        "window.right", "window.windows.maximize", "window.bottom",
      ] : [
        "window.top", "window.fullscreen", "window.left", "window.fill",
        "window.right", "window.hide", "window.bottom", "window.restore",
      ]);
      const folder = page.locator(`.sp-main [data-slot="${savedPage.key}"]`);
      await folder.getByText("Window", { exact: true }).waitFor();
      await folder.locator(".sp-subpage-badge").click();
      const labels = platform === "windows"
        ? [[4, "Return to Previous Size"], [6, "Maximise"], [7, "Bottom"]]
        : [[2, "Toggle Full Screen"], [4, "Fill Desktop"], [6, "Hide App"], [8, "Return to Previous Size"]];
      if (platform === "windows") await page.locator('.sp-main .sp-empty-cell[data-pos="8"]').waitFor();
      for (const [position, label] of labels) {
        await page.locator(`.sp-main [data-pos="${position}"]`).getByText(label, { exact: true }).waitFor();
      }
    } finally {
      await context.close();
    }
  }
  console.log("Window Management card picker and save checks passed for Mac and Windows.");
}

async function assertRetiredCardRemoval(browser) {
  const contract = JSON.parse(fs.readFileSync(path.join(ROOT, "product/v2/card_contract.json"), "utf8"));
  const types = [...Object.keys(contract.releaseAvailability.preview), ...contract.retiredCardTypes, ...contract.retiredSubpageTypeCodes];
  const testCase = ACTIVE_CASES[0];
  const compactDateTypes = Object.entries(contract.subpageTypeCodes)
    .filter(([type]) => ["calendar", "clock", "timezone"].includes(type));
  const cases = [
    ...types.map(type => ({ type, subpageType: type === "companion_webapp" ? "companion" : type, nativeV2: false })),
    ...compactDateTypes.map(([type, code]) => ({ type, subpageType: code, nativeV2: true })),
    { type: "companion_webapp", subpageType: "companion", nativeV2: true },
  ];
  for (const { type: savedType, subpageType, nativeV2 } of cases) {
    const isWebApp = savedType === "companion_webapp";
    const type = isWebApp ? "companion" : savedType;
    const entity = isWebApp ? "webapp.google-docs" : "old.entity";
    const nativeState = nativeConfigState(testCase.slug);
    nativeState.document.buttons = {
      1: `${entity};Retired;Gauge;Auto;sensor.old;C;${type};1;old=value`,
      2: "light.lamp;Neighbour;Lightbulb;Auto",
      3: ";Room;Folder;Auto;;;subpage",
    };
    nativeState.document.settings.button_order = "1,2,3";
    nativeState.document.subpages = {
      3: `~B,1w,,2|${subpageType},${entity},Retired,Gauge,,sensor.old,C,1,old%3Dvalue|,light.lamp,Neighbour,Lightbulb`,
    };
    if (isWebApp && nativeV2) {
      nativeState.document.buttons[1] = "webapp.google-docs;Docs;Web;Auto;;;companion;;app_shortcuts";
      nativeState.document.subpages[1] = "~B,1|companion,shortcut.command%2Bb,Bold";
      nativeState.document.subpages[97] = "~B,1|companion,shortcut.command%2Bb,Bold";
    }
    const context = await browser.newContext({ viewport: testCase.viewport });
    await installRoutes(context, testCase.slug, { nativeState, nativeV2, homeAssistantSupport: true });
    const page = await context.newPage();
    await installFakeEventSource(page);
    try {
      await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("#sp-app");
      await seedNativeDocument(page, nativeState);
      assert.equal(await page.locator('.sp-main [data-slot="1"]').count(), 0, `${type}: old main tile is removed`);
      if (isWebApp) {
        await waitForNativeState(nativeState, () => nativeState.puts.length > 0 &&
          !nativeState.document.buttons[1] && !nativeState.document.subpages[3].includes("webapp."),
          "retired Web App migration saved");
        assert(!nativeState.document.buttons[1], "retired Web App is removed from saved home layout");
        assert(!nativeState.document.subpages[3].includes("webapp."), "retired Web App is removed from saved subpage");
        assert(!nativeState.document.subpages[1] && !nativeState.document.subpages[97], "Web App subpages are removed with their cards");
      }
      assert(await page.locator('.sp-main .sp-empty-cell:not(.sp-info-only-hidden)').count(), `${type}: removed space is available`);
      await page.locator('.sp-main [data-slot="3"] .sp-subpage-badge').click();
      await page.waitForSelector('.sp-main [data-slot="-2"]');
      assert.equal(await page.locator('.sp-main [data-slot="1"]').count(), 0, `${type}: old subpage tile is removed`);
      assert.equal(await page.locator('.sp-main [data-slot="2"]').count(), 1, `${type}: neighbouring card is preserved`);
      await page.locator('.sp-back-btn .sp-back-hit').click();
      await page.locator('.sp-main [data-slot="3"] .sp-subpage-badge').click();
      await page.waitForSelector('.sp-main [data-slot="-2"]');
      assert.equal(await page.locator('.sp-main [data-slot="1"]').count(), 0, `${type}: retired span stays free after reopening`);
      assert.equal(await page.locator('.sp-main [data-slot="2"]').count(), 1, `${type}: reopening preserves the neighbouring card`);

    } finally { await context.close(); }
  }
  for (const testCase of ACTIVE_CASES) {
    const nativeState = nativeConfigState(testCase.slug);
    nativeState.document.buttons = {
      1: "https://example.test;Webhook;Web;Auto;;;webhook",
      2: "shortcut.command+c;Copy;Shortcut Command;Auto;;;companion",
    };
    nativeState.document.subpages = {};
    nativeState.document.settings.button_order = "1,2";
    const context = await browser.newContext({ viewport: testCase.viewport });
    // Even a stale device capability cannot restore the retired connector/cards.
    await installRoutes(context, testCase.slug, { nativeState, homeAssistantSupport: true });
    const page = await context.newPage();
    await installFakeEventSource(page);
    try {
      await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
      await page.waitForSelector("#sp-app");
      await seedNativeDocument(page, nativeState);
      assert.strictEqual(await page.locator('.sp-main [data-slot="1"]').count(), 0,
        `${testCase.name}: retired Webhook card is removed`);
      await page.locator(".sp-empty-cell:not(.sp-info-only-hidden)").first().click();
      await page.waitForSelector(".sp-settings-modal");
      assert.strictEqual(await page.getByRole("button", { name: "Date & Time card type", exact: true }).count(), 0);
      assert.strictEqual(await page.getByRole("button", { name: "Action card type", exact: true }).count(), 0);
      assert.strictEqual(await page.getByRole("button", { name: "Local Action card type", exact: true }).count(), 0);
      assert.strictEqual(await page.getByRole("button", { name: "Subpage card type", exact: true }).count(), 1,
        `${testCase.name}: the picker offers one shared Subpage choice`);
      assert(!/Home Assistant/i.test(await page.locator(".sp-settings-modal").innerText()),
        `${testCase.name}: new-card picker offers no HA integration or wording`);
      await page.getByRole("button", { name: "Subpage card type", exact: true }).click();
      await page.getByPlaceholder("e.g. Folder Name", { exact: true }).waitFor({ state: "attached" });
      await page.locator(".sp-settings-modal .sp-save-btn").waitFor({ state: "visible" });
    } finally { await context.close(); }
  }
  console.log(`Action/HA picker absence passed for ${ACTIVE_CASES.length} layouts.`);
  console.log(`Retired-card browser checks passed for ${cases.length} saved layouts.`);
}

async function assertRetiredSettingsStayUnavailable(browser, testCase) {
  const context = await browser.newContext({ viewport: testCase.viewport });
  const nativeState = nativeConfigState(testCase.slug);
  await installRoutes(context, testCase.slug, { nativeState });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await installFakeEventSource(page);
  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
    await page.waitForSelector("#sp-app");
    await seedNativeDocument(page, nativeState);
    await page.evaluate(() => window.__seedEspState([
      { id: "switch-voice_services", state: "ON", value: true },
      { id: "switch-alarm_delay__audio", state: "ON", value: true },
      { id: "switch-indoor_temp_enable", state: "ON", value: true },
      { id: "select-temperature_unit", state: "°F", value: "°F" },
    ]));
    await page.getByRole("tab", { name: "Screen", exact: true }).click();
    assert.strictEqual(await page.locator("#sp-set-voice-services,#sp-set-alarm-delay-audio,#sp-set-temperature-unit,.sp-clockbar-voice").count(), 0,
      `${testCase.name}: retired events cannot recreate HA settings or clock-bar items`);
    const headers = await page.locator("#sp-settings .card-header h3").allTextContents();
    for (const retired of ["Voice Services", "Alarm Audio", "Alarm Delay Audio", "Temperature", "Idle"]) {
      assert(!headers.includes(retired), `${testCase.name}: retired ${retired} settings are absent`);
    }
    assert(headers.includes("Clock Bar"), `${testCase.name}: local clock-bar settings remain`);
    assert.deepStrictEqual(errors, [], `${testCase.name}: browser composition and retired events raise no errors`);
    console.log(`${testCase.name}: retired settings remain unavailable; local Clock Bar is available.`);
  } finally { await context.close(); }
}

async function assertReorderAfterDelete(browser) {
  const testCase = CASES.find(item => item.slug === "guition-esp32-s3-4848s040");
  const fixture = nativeConfigState(testCase.slug);
  fixture.document.buttons = { 1: COPY_SHORTCUT, 2: "shortcut.command+v;Paste;Shortcut Command;Auto;;;companion" };
  fixture.document.subpages = {};
  fixture.document.settings.button_order = "1,2";
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { nativeState: fixture, nativeV2: true });
  const page = await context.newPage();
  await installFakeEventSource(page);
  try {
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
    await seedNativeDocument(page, fixture);
    const grid = page.locator(".sp-main");
    const deleted = grid.locator('[data-slot="1"]');
    const remaining = grid.locator('[data-slot="2"]');
    await deleted.click({ button: "right" });
    await page.locator(".sp-ctx-menu").getByText("Delete", { exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.settings.button_order === ",2", "save the deletion");
    await deleted.waitFor({ state: "detached" });
    await page.locator('.sp-main[aria-disabled="false"]').waitFor();
    assert.strictEqual(await remaining.getAttribute("draggable"), "true",
      "the remaining card can be dragged once deletion finishes");
    const moveToFirstCell = async () => {
      const source = await remaining.boundingBox();
      const target = await grid.locator('.sp-empty-cell[data-pos="0"]').boundingBox();
      const targetX = target.x + target.width / 2;
      const targetY = target.y + target.height / 2;
      await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
      await page.mouse.down();
      await page.mouse.move(targetX, targetY, { steps: 10 });
      await grid.locator('.sp-drop-placeholder[data-pos="0"]').waitFor();
      await page.mouse.up();
    };
    const beforeRejectedMove = fixture.puts.length;
    await page.route("**/api/v1/config", async route => {
      if (route.request().method() === "PUT") {
        return route.fulfill({ status: 413, body: "Rejected move" });
      }
      return route.fallback();
    });
    const rejected = page.waitForResponse(response => response.url().endsWith("/api/v1/config") && response.status() === 413);
    await moveToFirstCell();
    await rejected;
    await page.locator('.sp-main[aria-disabled="false"]').waitFor();
    assert.equal(await remaining.getAttribute("data-pos"), "1", "a rejected move leaves the preview unchanged");
    assert.equal(fixture.puts.length, beforeRejectedMove);
    await page.unroute("**/api/v1/config");
    await moveToFirstCell();
    await waitForNativeState(fixture, () => fixture.document.settings.button_order.split(",")[0] === "2",
      "save the new position without reloading");
    await grid.locator('[data-slot="2"][data-pos="0"]').waitFor();
    console.log("Card deletion and drag-and-drop without reloading passed.");
  } finally { await context.close(); }
}

async function mockCompanionAppIcon(context, appId) {
  const { COMPANION_APP_ICON_SIDE: side } = loadTypeScriptModule("src/webserver/generated/companion_capabilities.ts");
  const pixels = Buffer.alloc(side * side * 3, 255);
  await context.route(url => url.pathname === "/companion/app-icon" && url.searchParams.get("appId") === appId,
    route => route.fulfill({
      contentType: "application/octet-stream", body: pixels,
    }));
}

async function assertAppleShortcutCard(browser) {
  const testCase = CASES.find(item => item.slug === "guition-esp32-s3-4848s040");
  const fixture = nativeConfigState(testCase.slug);
  fixture.document.settings.web_onboarding_complete = "1";
  const connectorsStatus = { onboarding_complete: true, mac_companion: {
    available: true, configured: true, paired: true, connected: true,
  } };
  const id = "appleshortcut.727ed9bf-de97-42ed-b661-8967497b122c";
  const replacementId = "appleshortcut.74e95dc0-0244-410f-b466-07aa47b8f1e5";
  let workflows = [{ id, label: "Start Design Session", shortcutColor: 0xFF6363 }];
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { nativeState: fixture, connectorsStatus, nativeV2: true });
  await context.route("**/companion/actions", route => route.fulfill({
    json: [{ id: "com.apple.shortcuts", label: "Shortcuts" }, ...workflows],
  }));
  await mockCompanionAppIcon(context, "com.apple.shortcuts");
  try {
    const page = await context.newPage();
    await installFakeEventSource(page);
    async function open() {
      await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
      await page.waitForSelector("#sp-app");
      await page.waitForFunction(() => window.__eventSources?.length > 0);
      await page.waitForLoadState("networkidle");
      await page.evaluate(events => window.__seedEspState(events), nativeDocumentEvents(fixture.document));
      await page.locator('.sp-main[aria-disabled="false"]').waitFor();
    }
    await open();
    await page.locator(".sp-main .sp-empty-cell").first().click();
    const shortcutsGroup = page.getByRole("button", { name: "Apple Shortcuts card type", exact: true });
    await shortcutsGroup.locator(".sp-card-type-icon.mdi-flash").waitFor();
    assert.equal(await page.getByRole("button", { name: "Run a shortcut card type" }).count(), 0);
    await shortcutsGroup.click();
    const back = page.getByRole("button", { name: "Back to card types", exact: true });
    assert.equal(await back.evaluate(button => button === document.activeElement), true);
    assert.deepEqual(await page.locator("#sp-card-type-picker button").evaluateAll(
      buttons => buttons.map(button => button.getAttribute("aria-label"))),
      ["Create a list of shortcuts card type", "Run a shortcut card type", "Open the Shortcuts App card type"]);
    await back.click();
    assert.equal(await shortcutsGroup.evaluate(button => button === document.activeElement), true);
    await shortcutsGroup.click();
    await page.getByRole("button", { name: "Run a shortcut card type" })
      .locator(".sp-card-type-icon.mdi-flash").waitFor();
    await page.getByRole("button", { name: "Open the Shortcuts App card type" })
      .locator("img.sp-card-type-app-icon").waitFor();
    await chooseCardType(page, "Run a shortcut");
    const picker = page.getByLabel("Apple Shortcut", { exact: true });
    await picker.locator(`option[value="${id}"]`).waitFor({ state: "attached" });
    await picker.selectOption(id);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.puts.length > 0, "save an approved Apple Shortcut");
    const slot = Object.keys(fixture.document.buttons).find(key => fixture.document.buttons[key].startsWith("~" + id + ","));
    assert(slot, "the saved card keeps its Apple Shortcut identifier");
    assert(fixture.document.buttons[slot].startsWith("~" + id + ",Start Design Session,"));
    assert(!fixture.document.buttons[slot].includes("FF6363"), "the inherited colour is not saved as an override");
    await page.locator(`.sp-main [data-slot="${slot}"]`).waitFor();
    await page.waitForFunction(slot =>
      document.querySelector(`.sp-main [data-slot="${slot}"]`)?.style.backgroundColor === "rgb(255, 99, 99)", slot);

    const shortcutTile = page.locator(`.sp-main [data-slot="${slot}"]`);
    const appIconMode = page.getByRole("button", { name: "Shortcuts App Icon", exact: true });
    const customIconMode = page.getByRole("button", { name: "Custom Icon", exact: true });
    const customIconPicker = page.getByRole("textbox", { name: "Choose an icon", exact: true });
    async function editShortcutAppearance() {
      await shortcutTile.click({ button: "right" });
      await page.locator(".sp-ctx-menu").getByText("Edit Card", { exact: true }).click();
      const settings = page.getByRole("button", { name: "Card Settings", exact: true });
      if (await settings.getAttribute("aria-expanded") !== "true") await settings.click();
    }
    await shortcutTile.locator("img.sp-companion-app-icon").waitFor();
    await editShortcutAppearance();
    assert.equal(await appIconMode.getAttribute("aria-pressed"), "true");
    assert.equal(await customIconPicker.isVisible(), false);
    await customIconMode.click();
    await customIconPicker.fill("Timer");
    await page.locator(".sp-icon-option").getByText("Timer", { exact: true }).click();
    await shortcutTile.locator(".sp-btn-icon.mdi-timer-outline").waitFor();
    assert.equal(await shortcutTile.locator("img.sp-companion-app-icon").count(), 0);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[slot].includes("custom_icon") &&
      fixture.document.buttons[slot].includes(",Timer,"), "save the custom shortcut icon");
    await page.locator(".sp-settings-modal").waitFor({ state: "hidden" });
    await editShortcutAppearance();
    assert.equal(await customIconMode.getAttribute("aria-pressed"), "true");
    assert.equal(await customIconPicker.inputValue(), "Timer");
    await appIconMode.click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => !fixture.document.buttons[slot].includes("custom_icon"),
      "restore the Shortcuts app icon");
    await page.locator(".sp-settings-modal").waitFor({ state: "hidden" });
    await shortcutTile.locator("img.sp-companion-app-icon").waitFor();

    await page.locator(`.sp-main [data-slot="${slot}"]`).click({ button: "right" });
    await page.locator(".sp-ctx-menu").getByText("Edit Card", { exact: true }).click();
    await page.getByRole("button", { name: /^(Custom Colours|Background)$/ }).click();
    await page.getByRole("button", { name: "Set colour to yellow", exact: true }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[slot].includes("EED146"), "save the colour override");
    await page.waitForFunction(slot =>
      document.querySelector(`.sp-main [data-slot="${slot}"]`)?.style.backgroundColor === "rgb(238, 209, 70)", slot);
    workflows = [];
    connectorsStatus.mac_companion.connected = false;
    // Reopen the saved record in a known visible cell after a fresh load.
    fixture.document.buttons[1] = fixture.document.buttons[slot];
    delete fixture.document.buttons[slot];
    await open();
    const savedCard = page.locator('.sp-main [data-slot="1"]');
    await savedCard.getByText("Start Design Session", { exact: true }).waitFor();
    await savedCard.locator("img.sp-companion-app-icon").waitFor();
    assert.equal(await savedCard.getAttribute("data-icon-size"), "small");
    await savedCard.click({ button: "right" });
    await page.locator(".sp-ctx-menu").getByText("Edit Card", { exact: true }).click();
    await picker.locator(`option[value="${id}"]`).waitFor({ state: "attached" });
    assert.equal(await picker.inputValue(), id);
    assert.equal(await picker.locator("option:checked").textContent(), "Start Design Session (unavailable)");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.locator(".sp-settings-modal").waitFor({ state: "hidden" });
    assert(fixture.document.buttons[1].startsWith("~" + id + ","));

    connectorsStatus.mac_companion.connected = true;
    workflows = [{ id: replacementId, label: "Stop Distractions" }];
    await open();
    await savedCard.click({ button: "right" });
    await page.locator(".sp-ctx-menu").getByText("Edit Card", { exact: true }).click();
    await picker.selectOption(replacementId);
    const label = page.locator("#sp-inp-label");
    if (!(await label.isVisible())) {
      await page.getByRole("button", { name: "Card Settings", exact: true }).click();
    }
    assert.equal(await label.inputValue(), "Stop Distractions");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[1].startsWith(
      "~" + replacementId + ",Stop Distractions,"
    ), "save the replacement Apple Shortcut with its label");
    await savedCard.getByText("Stop Distractions", { exact: true }).waitFor();
    await page.locator(".sp-main .sp-empty-cell").first().click();
    await shortcutsGroup.click();
    await chooseCardType(page, "Open the Shortcuts App");
    const application = page.getByRole("combobox", { name: "Application", exact: true });
    await application.getByRole("option", { name: "Shortcuts", exact: true }).waitFor({ state: "attached" });
    assert.equal(await application.inputValue(), "com.apple.shortcuts");
    const appSubpage = page.locator(".sp-app-subpage-settings");
    assert.equal(await appSubpage.getByRole("button", { name: "App Subpage", exact: true }).getAttribute("aria-expanded"), "true");
    assert.equal(await appSubpage.getByText("Add app subpage", { exact: true }).count(), 0);
    await appSubpage.getByText("Stop Distractions", { exact: true }).waitFor();
    assert.equal(await appSubpage.getByRole("button", { name: "Apple Shortcuts", exact: true }).count(), 0);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    const { parseRawButtonConfig } = loadTypeScriptModule("src/webserver/model/card.ts");
    const pinnedAppSlot = () => Object.keys(fixture.document.buttons).find(slot =>
      parseRawButtonConfig(fixture.document.buttons[slot]).entity === "com.apple.shortcuts");
    await waitForNativeState(fixture, () => fixture.document.subpages[pinnedAppSlot()]?.includes(replacementId),
      "save the preselected Shortcuts app card and its default workflow subpage");
    const pinnedApp = () => parseRawButtonConfig(fixture.document.buttons[pinnedAppSlot()]);
    assert.equal(pinnedApp().type, "companion");
    assert.equal(pinnedApp().sensor, "");
    assert.match(pinnedApp().options, /(?:^|,)app_shortcuts(?:,|$)/);
    await page.locator(".sp-settings-modal").waitFor({ state: "hidden" });
    await page.locator(`.sp-main [data-slot="${pinnedAppSlot()}"]`).click({ button: "right" });
    await page.locator(".sp-ctx-menu").getByText("Edit Card", { exact: true }).click();
    const disclosure = appSubpage.getByRole("button", { name: "App Subpage", exact: true });
    if (await disclosure.getAttribute("aria-expanded") !== "true") await disclosure.click();
    const savedPage = fixture.document.subpages[pinnedAppSlot()];
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.locator(".sp-settings-modal").waitFor({ state: "hidden" });
    assert.equal(fixture.document.subpages[pinnedAppSlot()], savedPage, "resaving keeps the existing app subpage");
    console.log("The grouped Apple Shortcuts picker, Back button, workflow card, and pinned app passed.");
  } finally { await context.close(); }
}

async function assertAppleShortcutSubpage(browser, directCard = false) {
  const testCase = CASES.find(item => item.slug === "guition-esp32-s3-4848s040");
  const fixture = nativeConfigState(testCase.slug);
  fixture.maxRecordBodyBytes = 4096;
  fixture.document.buttons = directCard ? {} : { 1: "com.apple.shortcuts;Shortcuts;Auto;Auto;;;companion;;" };
  fixture.document.subpages = {};
  fixture.document.settings = { button_order: directCard ? "" : "1", web_onboarding_complete: "1" };
  const workflows = Array.from({ length: directCard ? 256 : 255 }, (_, index) => {
    const number = String(index + 1).padStart(2, "0");
    const uuidSuffix = String(index + 1).padStart(12, "0");
    return { id: "appleshortcut.727ed9bf-de97-42ed-b661-" + uuidSuffix, label: "Workflow " + number };
  });
  let available = [...workflows].reverse();
  const connectorsStatus = { onboarding_complete: true, mac_companion: {
    available: true, configured: true, paired: true, connected: true,
  } };
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { nativeState: fixture, connectorsStatus, nativeV2: true });
  await context.route("**/companion/actions", route => route.fulfill({
    json: directCard ? available : [{ id: "com.apple.shortcuts", label: "Shortcuts" }, ...available],
  }));
  if (directCard) await mockCompanionAppIcon(context, "com.apple.shortcuts");
  try {
    const page = await context.newPage();
    await installFakeEventSource(page);
    async function open() {
      await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
      await page.waitForFunction(() => window.__eventSources?.length > 0);
      await page.waitForLoadState("networkidle");
      await page.evaluate(events => window.__seedEspState(events), nativeDocumentEvents(fixture.document));
      await page.getByRole("tab", { name: "Layout", exact: true }).click();
    }
    const app = page.locator('.sp-main [data-slot="1"]');
    const modal = page.locator(".sp-settings-modal");
    const row = workflow => modal.locator(`.sp-light-tab-row[data-tab="${workflow.id}"] input`);
    await open();
    await page.locator('.sp-main[aria-disabled="false"]').waitFor();
    const subpage = directCard ? modal : modal.locator(".sp-app-subpage-settings");
    if (directCard) {
      await page.locator(".sp-main .sp-empty-cell").first().click();
      await page.getByRole("button", { name: "Apple Shortcuts card type", exact: true }).click();
      await page.getByRole("button", { name: "Create a list of shortcuts card type", exact: true })
        .locator(".sp-card-type-icon.mdi-flash").waitFor();
      await chooseCardType(page, "Create a list of shortcuts");
    } else {
      await app.click({ button: "right" });
      await page.locator(".sp-ctx-menu").getByText("Edit Card", { exact: true }).click();
      const disclosure = subpage.getByRole("button", { name: "App Subpage", exact: true });
      if (await disclosure.getAttribute("aria-expanded") !== "true") await disclosure.click();
      assert.equal(await subpage.getByText("Add app subpage", { exact: true }).count(), 0);
      assert.equal(await subpage.getByRole("button", { name: "Apple Shortcuts", exact: true }).count(), 0);
    }
    await row(workflows[21]).waitFor({ state: "attached" });
    assert.equal(await subpage.locator(".sp-light-tab-row:visible").count(), workflows.length);
    if (directCard) {
      const spacing = await modal.evaluate(dialog => {
        const headers = [...dialog.querySelectorAll(".sp-disclosure-button")];
        const panel = title => headers.find(header => typeof title === "string"
          ? header.textContent.trim() === title : title.test(header.textContent.trim())).closest(".sp-disclosure");
        const shortcuts = panel("Apple Shortcuts");
        const cardSettings = panel("Card Settings").getBoundingClientRect();
        const customColours = panel(/^(Custom Colours|Background)$/).getBoundingClientRect();
        const shortcutBounds = shortcuts.getBoundingClientRect();
        const listBounds = shortcuts.querySelector(".sp-light-tab-list").getBoundingClientRect();
        return {
          bottomPadding: shortcutBounds.bottom - listBounds.bottom,
          afterShortcuts: cardSettings.top - shortcutBounds.bottom,
          afterCardSettings: customColours.top - cardSettings.bottom,
        };
      });
      assert.ok(spacing.bottomPadding <= 12, "The shortcuts list has compact bottom padding");
      assert.ok(spacing.afterShortcuts >= 12 && Math.abs(spacing.afterShortcuts - spacing.afterCardSettings) < 1,
        "The settings panels have consistent spacing");
    }
    assert.deepEqual(await subpage.locator(".sp-light-tab-row:has(input:checked)").evaluateAll(rows =>
      rows.map(item => item.getAttribute("data-tab"))), workflows.slice(0, 8).map(workflow => workflow.id));
    await modal.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.subpages[1]?.includes(workflows[7].id),
      "save the first eight workflows and Back");
    if (directCard) {
      const { parseRawButtonConfig } = loadTypeScriptModule("src/webserver/model/card.ts");
      const owner = parseRawButtonConfig(fixture.document.buttons[1]);
      assert.equal(owner.type, "subpage");
      assert.equal(owner.label, "Shortcut List");
      assert.equal(owner.entity, "", "navigation card has no Mac action");
      assert.match(owner.options, /subpage_kind=apple_shortcuts/);
    }
    await modal.waitFor({ state: "hidden" });
    await open();
    if (directCard) {
      await app.locator(".sp-companion-app-icon").waitFor();
      assert.equal(await app.getAttribute("data-icon-size"), "small");
      for (const hover of [false, true]) {
        if (hover) await app.hover();
        const { gap, padding } = await app.evaluate(card => {
          const tile = card.getBoundingClientRect();
          const label = card.querySelector(".sp-btn-label").getBoundingClientRect();
          const scale = tile.height / card.offsetHeight;
          return {
            gap: (tile.bottom - label.bottom) / scale,
            padding: parseFloat(getComputedStyle(card).paddingBottom),
          };
        });
        assert.ok(Math.abs(gap - padding) < 1,
          `The Apple Shortcuts label sits at the bottom with ${hover ? "a visible" : "a hidden"} chevron (gap ${gap}, padding ${padding})`);
      }
    }
    async function editFromSubpage() {
      await app.click({ button: "right" });
      await page.locator(".sp-ctx-menu").getByText("Edit Subpage", { exact: true }).click();
      await page.locator(".sp-main").getByText("Workflow 02", { exact: true }).click({ button: "right" });
      await page.locator(".sp-ctx-menu").getByText("Apple Shortcut List", { exact: true }).click();
      await modal.getByText("Edit Apple Shortcuts", { exact: true }).waitFor();
      await row(workflows[21]).waitFor({ state: "attached" });
    }
    await editFromSubpage();
    const shortcutList = modal.getByRole("button", { name: "Apple Shortcuts", exact: true });
    assert.equal(await shortcutList.getAttribute("aria-expanded"), "true");
    const firstWorkflow = modal.locator(`.sp-light-tab-row[data-tab="${workflows[0].id}"]`);
    await shortcutList.click();
    await firstWorkflow.waitFor({ state: "hidden" });
    await shortcutList.click();
    await firstWorkflow.waitFor({ state: "visible" });
    await row(workflows[0]).evaluate(input => input.click());
    await row(workflows[21]).evaluate(input => input.click());
    await modal.getByRole("button", { name: "Drag Workflow 22", exact: true }).press("ArrowUp");
    await modal.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.subpages[1]?.includes(workflows[21].id),
      "save a replacement workflow from the complete list");
    available = available.filter(workflow => workflow.id !== workflows[21].id);
    await open();
    await editFromSubpage();
    assert.equal(await row(workflows[0]).isChecked(), false);
    assert.equal(await row(workflows[21]).isChecked(), true);
    await modal.getByText("Workflow 22 (unavailable)", { exact: true }).waitFor();
    const selected = await modal.locator(".sp-light-tab-row:has(input:checked)").evaluateAll(rows =>
      rows.map(item => item.getAttribute("data-tab")));
    assert.deepEqual(selected, [...workflows.slice(1, 7), workflows[21], workflows[7]].map(workflow => workflow.id));
    await modal.locator(".sp-settings-close").click();
    const deleted = page.locator(".sp-main").getByText("Workflow 02", { exact: true });
    await deleted.click({ button: "right" });
    await page.locator(".sp-ctx-menu").getByText("Delete", { exact: true }).click();
    const { parseRawButtonConfig } = loadTypeScriptModule("src/webserver/model/card.ts");
    const { appleShortcutExclusionKey, hiddenAppleShortcuts } = loadTypeScriptModule("src/webserver/model/companion_shortcut_page.ts");
    const savedExclusions = () => hiddenAppleShortcuts(parseRawButtonConfig(fixture.document.buttons[1]).options);
    await waitForNativeState(fixture, () => !fixture.document.subpages[1]?.includes(workflows[1].id) &&
      savedExclusions().has(appleShortcutExclusionKey(workflows[1].id)),
      "save the deletion and hide the workflow from automatic placement");
    assert(savedExclusions().has(appleShortcutExclusionKey(workflows[0].id)), "preserve the previously hidden workflow");
    assert(savedExclusions().has(appleShortcutExclusionKey(workflows.at(-1).id)), "exclude workflows at the end of a full catalogue");
    const newlyAvailable = {
      id: "appleshortcut.727ed9bf-de97-42ed-b661-8967497b1224", label: "Newly Available Workflow", shortcutColor: 0x198FFD,
    };
    available = [...workflows.slice(0, 9), newlyAvailable];
    await open();
    await app.click({ button: "right" });
    await page.locator(".sp-ctx-menu").getByText("Edit Subpage", { exact: true }).click();
    const generatedTile = page.locator(".sp-main .sp-empty-cell").filter({ hasText: newlyAvailable.label });
    await generatedTile.waitFor();
    assert.equal(await generatedTile.evaluate(tile => tile.style.backgroundColor), "rgb(25, 143, 253)");
    assert.equal(await page.locator(".sp-main").getByText("Workflow 09", { exact: true }).count(), 0,
      "an already unchecked workflow stays hidden when a space opens");
    assert.equal(await deleted.count(), 0, "the deleted workflow stays hidden after reload");
    console.log(`${directCard ? "Apple Shortcuts navigation card" : "Shortcuts app subpage"} defaults, reordering, and persistent deletion passed.`);

    if (directCard) {
      // A native clipboard transfer can nest a saved Apple Shortcuts card
      // even though the picker offers it only on Home.
      const { childPageKey } = loadTypeScriptModule("src/webserver/model/page_keys.ts");
      const nestedPage = childPageKey(2, 1);
      const homeWorkflows = fixture.document.subpages[1];
      fixture.document.buttons[2] = ";Outer Folder;Folder Outline;Auto;;;subpage";
      fixture.document.settings.button_order = "1,2";
      fixture.document.subpages[2] = "B,1|:Nested Workflows:Flash:Auto:::subpage::subpage_connector=mac_companion,subpage_kind=apple_shortcuts";
      fixture.document.subpages[nestedPage] = `~B,1|companion,${workflows[0].id},Workflow%2001,Flash`;
      fixture.generation++;
      await open();
      await page.locator('.sp-main [data-slot="2"]').click({ button: "right" });
      await page.locator(".sp-ctx-menu").getByText("Edit Subpage", { exact: true }).click();
      await page.locator(".sp-main").getByText("Nested Workflows", { exact: true }).click({ button: "right" });
      await page.locator(".sp-ctx-menu").getByText("Edit Card", { exact: true }).click();
      await row(workflows[0]).waitFor({ state: "attached" });
      assert.equal(await row(workflows[0]).isChecked(), true, "load the nested workflow selection");
      assert.equal(await row(workflows[1]).isChecked(), true, "fill a free space in the nested page");
      await row(workflows[0]).evaluate(input => input.click());
      await modal.getByRole("button", { name: "Save", exact: true }).click();
      await waitForNativeState(fixture, () => fixture.document.subpages[nestedPage]?.includes(workflows[1].id),
        "save the replacement workflow to the nested owner");
      assert.equal(fixture.document.subpages[1], homeWorkflows, "the unrelated Home subpage keeps its workflows");
      assert.match(fixture.document.subpages[2], /apple_shortcuts_hidden/, "remember explicitly removed workflows");
      const newWorkflow = { id: "appleshortcut.727ed9bf-de97-42ed-b661-8967497b1223", label: "New Workflow" };
      available = [...workflows.slice(0, 8), newWorkflow];
      await open();
      await page.locator('.sp-main [data-slot="2"]').click({ button: "right" });
      await page.locator(".sp-ctx-menu").getByText("Edit Subpage", { exact: true }).click();
      await page.locator(".sp-main").getByText("Nested Workflows", { exact: true }).click({ button: "right" });
      await page.locator(".sp-ctx-menu").getByText("Edit Subpage", { exact: true }).click();
      const newWorkflowTile = page.locator(".sp-main .sp-live-folder-preview").filter({ hasText: "New Workflow" });
      await newWorkflowTile.locator("img.sp-companion-app-icon").waitFor();
      assert.equal(await page.locator(".sp-main").getByText("Workflow 01", { exact: true }).count(), 0);
      console.log("Editing nested Apple Shortcuts saves to its own subpage.");
    }
  } finally { await context.close(); }
}

async function assertFileFolderCardPicker(browser) {
  const testCase = CASES.find(item => item.slug === "guition-esp32-s3-4848s040");
  const fixture = nativeConfigState(testCase.slug);
  fixture.document.buttons = {};
  fixture.document.subpages = {};
  fixture.document.settings = { button_order: "", web_onboarding_complete: "1" };
  const connectorsStatus = { onboarding_complete: true, mac_companion: {
    available: true, configured: true, paired: true, connected: true,
  } };
  const folderId = "folder.00000000-0000-0000-0000-000000000001";
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { nativeState: fixture, connectorsStatus, nativeV2: true });
  await context.route("**/companion/actions", route => route.fulfill({
    json: [{ id: "com.apple.finder", label: "Finder" }, { id: folderId, label: "Projects" }],
  }));
  await mockCompanionAppIcon(context, "com.apple.finder");
  try {
    const page = await context.newPage();
    await installFakeEventSource(page);
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
    // The connection and initial layout reads can reset the selected slot.
    await page.waitForFunction(() => window.__eventSources?.at(-1)?.readyState === 1);
    await page.waitForLoadState("networkidle");
    await page.evaluate(events => window.__seedEspState(events), nativeDocumentEvents(fixture.document));
    await page.locator('.sp-main[aria-disabled="false"]').waitFor();
    const emptyCell = page.locator(".sp-main .sp-empty-cell").first();
    const group = page.getByRole("button", { name: "File Folder card type", exact: true });
    const back = page.getByRole("button", { name: "Back to card types", exact: true });
    const save = page.getByRole("button", { name: "Save", exact: true });
    await emptyCell.click();
    await group.click();
    assert.equal(await page.locator(".sp-section-title").filter({ hasText: /^File Folder$/ }).count(), 1);
    assert.equal(await back.evaluate(button => button === document.activeElement), true);
    assert.deepEqual(await page.locator("#sp-card-type-picker button").evaluateAll(
      buttons => buttons.map(button => button.getAttribute("aria-label"))),
      ["Open folder subpage card type", "Open a folder card type"]);
    await back.click();
    assert.equal(await group.evaluate(button => button === document.activeElement), true);
    await group.click();
    await page.getByRole("button", { name: "Open folder subpage card type", exact: true })
      .locator("img.sp-card-type-app-icon").waitFor();
    await chooseCardType(page, "Open folder subpage");
    const application = page.getByRole("combobox", { name: "Application", exact: true });
    await application.getByRole("option", { name: "Finder", exact: true }).waitFor({ state: "attached" });
    assert.equal(await application.inputValue(), "com.apple.finder");
    const appSubpage = page.locator(".sp-app-subpage-settings");
    const disclosure = appSubpage.getByRole("button", { name: "App Subpage", exact: true });
    assert.equal(await disclosure.getAttribute("aria-expanded"), "true");
    assert.equal(await appSubpage.getByText("Add app subpage", { exact: true }).count(), 0);
    await save.click();

    const slotFor = entity => Object.keys(fixture.document.buttons).find(slot =>
      parseRawButtonConfig(fixture.document.buttons[slot]).entity === entity);
    await waitForNativeState(fixture, () => !!fixture.document.subpages[slotFor("com.apple.finder")],
      "save the Finder application card with its subpage");
    const finderSlot = slotFor("com.apple.finder");
    const finderCard = parseRawButtonConfig(fixture.document.buttons[finderSlot]);
    assert.equal(finderCard.type, "companion");
    assert.equal(finderCard.label, "File Folder");
    assert.equal(finderCard.sensor, "");
    assert.match(finderCard.options, /(?:^|,)app_shortcuts(?:,|$)/);
    await page.locator(`.sp-main [data-slot="${finderSlot}"] .sp-subpage-badge`).click();
    await page.locator(".sp-main [data-generated-card]").getByText("Projects", { exact: true }).waitFor();
    await page.locator(".sp-main .sp-back-btn").click();

    await emptyCell.click();
    await group.click();
    await chooseCardType(page, "Open a folder");
    const folder = page.getByRole("combobox", { name: "Folder", exact: true });
    await folder.locator(`option[value="${folderId}"]`).waitFor({ state: "attached" });
    await folder.selectOption(folderId);
    await save.click();
    await waitForNativeState(fixture, () => !!slotFor(folderId), "save the single folder shortcut");
    const folderSlot = slotFor(folderId);
    assert.equal(parseRawButtonConfig(fixture.document.buttons[folderSlot]).label, "Projects");
    assert.equal(fixture.document.subpages[folderSlot], undefined);
    console.log("File Folder picker, Back button, folder subpage, and single folder shortcut passed.");
  } finally { await context.close(); }
}

async function assertLiveFinderPreview(browser) {
  const testCase = CASES.find(item => item.slug === "guition-esp32-s3-4848s040");
  const fixture = nativeConfigState(testCase.slug);
  const [fixtureExample] = require("../compatibility/fixtures/finder_folder_preview.json");
  const example = structuredClone(fixtureExample);
  const ids = new Map(example.expected.map(([, id], i) => [id, "folder.00000000-0000-0000-0000-" + String(i + 1).padStart(12, "0")]));
  example.catalogue = example.catalogue.map(([id, label]) => [ids.get(id) || id, label]);
  example.expected = example.expected.map(([pos, id, label]) => [pos, ids.get(id), label]);
  fixture.document.buttons = { 1: "com.apple.finder;Finder;Auto;Auto;;;companion;;app_shortcuts" };
  const tiles = example.buttons.map((id, index) => `companion,${id},Saved ${index + 1},Auto,Auto`);
  fixture.document.subpages = { 1: `~${example.order}|${tiles.join("|")}` };
  fixture.document.settings = { button_order: "1", web_onboarding_complete: "1" };
  const connectorsStatus = { onboarding_complete: true, mac_companion: {
    available: true, configured: true, paired: true, connected: true,
  } };
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { nativeState: fixture, connectorsStatus, nativeV2: true });
  await context.route("**/companion/actions", route => route.fulfill({
    status: 200, json: example.catalogue.map(([id, label]) => ({ id, label })),
  }));
  try {
    const page = await context.newPage();
    await installFakeEventSource(page);
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await page.evaluate(events => window.__seedEspState(events), nativeDocumentEvents(fixture.document));
    await page.locator('.sp-main [data-slot="1"] .sp-subpage-badge').click();
    const live = page.locator(".sp-main [data-generated-card]");
    await live.first().waitFor();
    async function assertProjectedTiles() {
      const values = await live.evaluateAll(tiles => tiles.map(tile =>
        [Number(tile.dataset.pos), tile.querySelector(".sp-btn-label").textContent, tile.hasAttribute("data-slot")]));
      assert.deepEqual(values, example.expected.map(([position, , label]) => [position, label, false]));
      assert.equal(await page.locator('.sp-main [data-slot="1"] .sp-btn-label').textContent(), "Saved 1");
      assert.equal(await page.locator(".sp-main .sp-back-btn").count(), 1);
    }
    await assertProjectedTiles();
    connectorsStatus.mac_companion.connected = false;
    await live.first().waitFor({ state: "detached" });
    connectorsStatus.mac_companion.connected = true;
    await live.first().waitFor();
    await assertProjectedTiles();
    assert.equal(fixture.puts.length, 0, "live Finder activity never writes saved pages");
    const [position, id, name] = example.expected[0];
    await live.filter({ hasText: name }).click({ button: "right" });
    await page.locator(".sp-ctx-menu").getByText("Delete", { exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[1].includes(id.slice("folder.".length).replace(/-/g, "")) &&
      !fixture.puts.at(-1)?.layout?.pages.find(group => group.key === 1)?.cards.some(card => card.config.entity === id),
      "Deleting an automatic Finder card keeps its exclusion");
    await page.locator(`.sp-main [data-pos="${position}"]`).first().waitFor();
    assert.equal(await page.locator(".sp-main").getByText(name, { exact: true }).count(), 0);
    console.log("Live Finder placement, reconnect, and deletion checks passed.");
  } finally { await context.close(); }
}

async function assertAppShortcutPreview(browser) {
  const testCase = CASES.find(item => item.slug === "guition-esp32-s3-4848s040");
  const fixture = nativeConfigState(testCase.slug);
  fixture.document = structuredClone(require("../compatibility/fixtures/companion_nested_pages.json").document);
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { nativeState: fixture, nativeV2: true });
  const status = {
    onboarding_complete: true,
    mac_companion: { available: true, configured: true, paired: true, connected: true, shortcut_page_ready: false },
  };
  await context.route("**/connectors/status**", route => route.fulfill({ status: 200, json: status }));
  await context.route("**/companion/actions", route => route.fulfill({
    json: [{ id: "com.apple.Safari", label: "Safari" }],
  }));
  try {
    const page = await context.newPage();
    await installFakeEventSource(page);
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await page.evaluate(events => window.__seedEspState(events), nativeDocumentEvents(fixture.document));
    await page.locator('.sp-main [data-slot="1"] .sp-subpage-badge').click();
    await page.locator('.sp-main [data-slot="1"] .sp-subpage-badge').click();
    await page.locator('.sp-back-btn .sp-app-back-icon.mdi-monitor').waitFor();
    const shortcut = page.locator('.sp-main [data-slot="1"][data-pos="1"]');
    await shortcut.waitFor();
    async function assertEnabledAfterStatusPoll() {
      const response = await page.waitForResponse(response => new URL(response.url()).pathname === "/connectors/status");
      await response.finished();
      const [cardColor, iconColor, labelColor] = await shortcut.evaluate(card =>
        [card, card.querySelector(".sp-btn-icon"), card.querySelector(".sp-btn-label")]
          .map(element => getComputedStyle(element).color));
      assert.deepEqual([iconColor, labelColor], [cardColor, cardColor],
        "shortcut labels and icons use the regular card color");
    }
    await assertEnabledAfterStatusPoll();
    status.mac_companion.shortcut_page_ready = true;
    await assertEnabledAfterStatusPoll();
    status.mac_companion.connected = false;
    status.mac_companion.shortcut_page_ready = false;
    await assertEnabledAfterStatusPoll();
    assert.equal(await shortcut.locator(".sp-btn-label").textContent(), "Address");
    await shortcut.click();
    await page.getByRole("button", { name: "Edit", exact: true }).waitFor();
    assert.equal(await shortcut.getAttribute("draggable"), "true");
    assert.equal(fixture.puts.length, 0, "connector status changes never save or move cards");
    console.log("App shortcut preview keeps cards enabled and editable through focus and connection changes.");
  } finally { await context.close(); }
}

async function assertNestedCompanionPages(browser) {
  const testCase = CASES.find(item => item.slug === "guition-esp32-s3-4848s040"), fixture = nativeConfigState(testCase.slug);
  fixture.document = JSON.parse(fs.readFileSync(path.join(ROOT, "compatibility/fixtures/companion_nested_pages.json"))).document;
  fixture.document.deviceProfile = testCase.slug;
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, { nativeState: fixture, nativeV2: true });
  await context.route("**/connectors/status", route => route.fulfill({ json: {
    onboarding_complete: true,
    mac_companion: { available: true, configured: true, paired: true, connected: true },
  } }));
  await context.route("**/companion/actions", route => route.fulfill({
    json: [{ id: "com.apple.Safari", label: "Safari" }],
  }));
  const page = await context.newPage(), errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await installFakeEventSource(page);
  try {
    const open = async (tab = page, expectedName = "Address") => {
      await tab.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
      await tab.waitForFunction(() => window.__eventSources?.length > 0);
      await tab.evaluate(events => window.__seedEspState(events), nativeDocumentEvents(fixture.document));
      await tab.getByRole("tab", { name: "Layout", exact: true }).click();
      await tab.locator('.sp-main [data-slot="1"] .sp-subpage-badge').click();
      await tab.locator('.sp-main [data-slot="1"] .sp-subpage-badge').click();
      await tab.getByText(expectedName, { exact: true }).first().waitFor();
    };
    // Create a new app shortcut page while its app is already inside a folder.
    const existing = structuredClone(fixture.document);
    delete fixture.document.subpages[33];
    fixture.document.subpages[1] = fixture.document.subpages[1].replace("app_shortcuts", "");
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await page.evaluate(events => window.__seedEspState(events), nativeDocumentEvents(fixture.document));
    await page.locator('.sp-main [data-slot="1"] .sp-subpage-badge').click();
    const folderAppCard = page.locator('.sp-main [data-slot="1"]');
    await folderAppCard.click({ button: "right" });
    assert.strictEqual(await page.locator(".sp-ctx-menu").getByText("Keyboard Shortcut List", { exact: true }).count(), 0,
      "ordinary folders do not have a shortcut editor");
    await page.locator(".sp-ctx-menu").getByText("Edit Card", { exact: true }).click();
    const creation = page.locator(".sp-settings-modal .sp-app-subpage-settings");
    if (await creation.locator(".sp-disclosure-button").getAttribute("aria-expanded") !== "true") await creation.locator(".sp-disclosure-button").click();
    assert.equal(await creation.getByText("Add app subpage", { exact: true }).count(), 0);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.puts.length === 1 && !!fixture.document.subpages[33], "create a nested app page atomically");
    assert(fixture.document.subpages[1].includes("app_shortcuts"));
    assert(fixture.document.subpages[33].includes("shortcut."));
    // Start the independent edit/reload scenario with a custom existing card.
    fixture.document = existing; fixture.generation++; fixture.puts = [];
    await open();
    await page.locator(".sp-main .sp-empty-cell").first().click();
    await chooseCardType(page, "Keyboard Shortcut");
    assert.strictEqual(await page.getByRole("tab", { name: "Application", exact: true }).getAttribute("aria-selected"), "true");
    await page.locator('[id$="shortcut-catalog-app"] option[value="com.apple.Safari"]').waitFor({ state: "attached" });
    assert.strictEqual(await page.locator('[id$="shortcut-catalog-app"]').inputValue(), "com.apple.Safari",
      "a nested app page uses the app that owns the inner page");
    await page.locator(".sp-settings-close").click();
    await page.locator('.sp-main [data-slot="1"]').click({ button: "right" });
    await page.locator(".sp-ctx-menu").getByText("Keyboard Shortcut List", { exact: true }).click();
    await page.locator(".sp-settings-modal").getByText("Edit Keyboard Shortcuts", { exact: true }).waitFor();
    await page.locator('[id$="companion-shortcut-1"]').evaluate(input => input.click());
    let rejectNext = true;
    await page.route("**/api/v1/config", async route => {
      if (route.request().method() === "PUT" && rejectNext) {
        rejectNext = false; return route.fulfill({ status: 500, body: "Save failed" });
      }
      return route.fallback();
    });
    const beforeRetry = fixture.document.subpages[1];
    const failed = page.waitForResponse(response => response.url().endsWith("/api/v1/config") && response.status() === 500);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await failed;
    await page.waitForFunction(() => {
      const save = [...document.querySelectorAll(".sp-settings-modal button")].find(button => button.textContent === "Save");
      return save && !save.disabled;
    });
    assert.equal(fixture.puts.length, 0);
    assert.equal(fixture.document.subpages[1], beforeRetry);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.puts.length === 1, "one atomic nested app save");
    assert(fixture.document.subpages[33].includes("Address"), "existing shortcut survives app preset change");
    assert(fixture.document.subpages[33].includes("shortcut."), "app shortcuts persist under nested key");
    const parsed = loadTypeScriptModule("src/webserver/model/subpage.ts").parseRawSubpageConfig(fixture.document.subpages[33], code => code);
    const back = JSON.parse(fs.readFileSync(path.join(ROOT, "product/v2/app_shortcuts/safari.json"))).shortcuts.find(shortcut => shortcut.id === "1");
    assert(parsed.buttons.some(card => card.entity === "shortcut." + back.shortcut), "retry in the same dialog saves the newly selected shortcut");
    assert(await page.locator(".sp-main").getByText("Address", { exact: true }).isVisible(),
      "saving the nested shortcut list stays on that page");
    await open();

    const stale = await context.newPage();
    await installFakeEventSource(stale);
    await open(stale);
    const name = async (tab, label, slot = 1) => {
      await tab.locator(`.sp-main [data-slot="${slot}"] .sp-editable-title`).click();
      const input = tab.getByRole("textbox", { name: "Card name", exact: true });
      await input.fill(label);
      return input;
    };
    const parallelInput = await name(stale, "Address from stale tab");
    await (await name(page, "Neighbour edit", 2)).press("Enter");
    await waitForNativeState(fixture, () => fixture.puts.length === 2, "save the neighbouring card");
    await parallelInput.press("Enter");
    await waitForNativeState(fixture, () => fixture.puts.length === 3, "save the independent edit");
    assert(fixture.document.subpages[33].includes("Neighbour edit"), "a stale tab preserves its neighbour");
    assert(fixture.document.subpages[33].includes("Address from stale tab"));
    await open(page, "Address from stale tab");
    await open(stale, "Address from stale tab");

    const staleInput = await name(stale, "Second browser");
    const firstInput = await name(page, "First browser");
    await firstInput.press("Enter");
    await waitForNativeState(fixture, () => fixture.puts.length === 4, "save the first tab's edit");
    assert(fixture.document.subpages[33].includes("First browser"));
    await staleInput.press("Enter");
    await stale.getByText("Configuration changed in another browser. Reload before saving again.", { exact: true }).waitFor();
    assert.equal(fixture.puts.length, 4, "the second tab's stale edit never reaches the panel");
    assert(fixture.document.subpages[33].includes("First browser"));
    assert.deepStrictEqual(errors, []);
    console.log("Nested Companion shortcut creation, editing, failed-save retry, reload, Back and two-tab conflict checks passed.");
  } catch(error) { await page.screenshot({ path: "/tmp/nested-browser.png" }); fs.writeFileSync("/tmp/nested-browser.html", await page.content()); throw error; } finally { await context.close(); }
}

async function assertSavedOBSLayout(browser) {
  const testCase = CASES.find(item => item.slug === "guition-esp32-s3-4848s040");
  const fixture = nativeConfigState(testCase.slug);
  const main = "11111111-1111-1111-1111-111111111111";
  const away = "22222222-2222-2222-2222-222222222222";
  const mic = "33333333-3333-3333-3333-333333333333";
  fixture.document = {
    deviceProfile: testCase.slug,
    buttons: {
      1: "com.apple.Safari;Safari;Monitor;Auto;;;companion",
      2: "~,OBS Studio,Monitor,Auto,,,subpage,,subpage_connector=mac_companion",
      3: "obs.output.record;;Record;Auto;;;companion",
    },
    subpages: {
      2: ["~B,1,2,3,4,5", "G,,Switching,Image,,,,,subpage_connector=mac_companion",
        "G,,Audio,Microphone,,,,,subpage_connector=mac_companion",
        "G,,Outputs,Broadcast,,,,,subpage_connector=mac_companion",
        "CP,obs.status.program,,Monitor", "CP,obs.brb,,Coffee to Go"].join("|"),
      65: ["B,1,2,3,4,5", `obs.target.${main}::Image Card Loading::::companion`,
        `obs.target.${away}::Image Card Loading::::companion`, "obs.studio::Split Vertical::::companion",
        "obs.take::Arrow Right::::companion", "obs.transition::Flip Horizontal::::companion"].join("|"),
      66: ["B,1,2,3", `obs.mute.${mic}::Microphone::::companion`,
        `obs.level.${mic}:Mic level:Microphone::::slider`,
        `obs.cough.${mic}::Microphone Off::::companion_obs_cough`].join("|"),
      67: ["B,1,2,3,4", "obs.output.stream::Broadcast::::companion", "obs.output.record::Record::::companion",
        "obs.replay.buffer::Repeat::::companion", "obs.replay::History::::companion"].join("|"),
    },
    settings: { button_order: "1,2,3", web_onboarding_complete: "1" },
  };
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, {
    nativeState: fixture, nativeV2: true, nativeAppSubpagePreference: true,
    connectorsStatus: {
      onboarding_complete: true,
      mac_companion: { available: true, configured: true, paired: true, connected: true },
    },
  });
  const token = "44444444-4444-4444-4444-444444444444";
  let recording = false;
  let stopping = false;
  let muted = true;
  let streaming = false;
  let onBreak = false;
  let studioProgram = "";
  let selectedScene = "";
  let scenes = [[main, "Gameplay"], [away, "Break Room"]];
  const fade = "a".repeat(32), cut = "b".repeat(32), slide = "c".repeat(32), wipe = "d".repeat(32);
  let transitions = [[fade, "Fade"], [cut, "Cut"], [wipe, "Wipe"]];
  const desktop = "55555555-5555-5555-5555-555555555555";
  const music = "66666666-6666-6666-6666-666666666666";
  const gameAudio = "77777777-7777-7777-7777-777777777777";
  let mixerInputs = [[mic, "Desk Mic"], [desktop, "Desktop Audio"], [music, "Music"]];
  let servePanelProjection = true;
  await context.route("**/companion/page-preview", route => {
    const request = route.request().postDataJSON();
    if (!servePanelProjection || request.kind !== "obs_scenes") return route.fulfill({ status: 503 });
    assert.deepEqual([request.columns, request.slots, request.order], [3, 9, "B"]);
    assert.deepEqual(request.entities, []);
    return route.fulfill({ json: [
      { position: 1, width: 1, id: `obs.target.${away}`, label: "Break Room" },
      { position: 2, width: 1, id: `obs.target.${main}`, label: "Gameplay" },
      { position: 4, width: 1, id: "obs.brb", label: "Break" },
      { position: 6, width: 1, id: "obs.transition", label: "Transition" },
      { position: 7, width: 2, id: "obs.take", label: "Take Live" },
    ] });
  });
  await context.route("**/companion/actions", route => route.fulfill({ json: [
    ...scenes.map(([id, label]) => ({ id: `obs.target.${id}.${token}`, label })),
    { id: `obs.selected.${selectedScene || (studioProgram ? away : main)}`, label: "Selected OBS scene" },
    ...(studioProgram ? [{ id: `obs.program.${studioProgram}`, label: "OBS Program scene" }] : []),
    { id: "obs.studio." + token, label: studioProgram ? "On" : "Off" },
    { id: `obs.mute.${mic}`, label: (muted ? "Muted" : "Unmuted") + " · Desk Mic" },
    { id: "obs.take", label: "Take Live · Enable Studio Mode" },
    { id: "obs.status.stream", label: streaming ? "Stream · Live" : "Stream · Idle" },
    { id: "obs.status.record", label: recording ? "Recording · Active" : "Recording · Idle" },
    { id: "obs.brb." + token, label: onBreak ? "Resume" : "BRB · Break Room" },
    ...mixerInputs.map(([id, label]) => ({ id: `obs.level.${id}`, label })),
    { id: `obs.mute.${music}`, label: "Muted · Music" },
    { id: `obs.cough.${mic}`, label: "Desk Mic" },
    { id: `obs.replay.buffer.${token}`, label: "Off" },
    { id: `obs.transition.${token}`, label: "Fade" },
    ...transitions.map(([hash, name]) => ({ id: `obs.transition.select.${hash}.${token}`, label: name })),
    ...(recording ? [{ id: "obs.record.active", label: "Recording" }] : []),
    ...(stopping ? [{ id: "obs.output.record", label: "Stopping" }] : []),
  ] }));
  const page = await context.newPage();
  await page.clock.install();
  await installFakeEventSource(page);
  try {
    await page.goto("http://espdesktop.test/" + testCase.slug + "?events=1");
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await page.evaluate(events => window.__seedEspState(events), nativeDocumentEvents(fixture.document));
    await page.getByRole("tab", { name: "Layout", exact: true }).click();
    await page.locator('.sp-main[aria-disabled="false"]').getByText("OBS Studio", { exact: true }).waitFor();
    const editCard = async tile => {
      await tile.click({ button: "right" });
      await page.getByText("Edit Card", { exact: true }).click();
    };
    const recordTile = page.locator('.sp-main [data-slot="3"]');
    await editCard(recordTile);
    await page.getByRole("button", { name: "Confirmation", exact: true }).click();
    const confirmation = page.locator("input[id$='obs-confirm-toggle']");
    await page.getByText("Confirmation Required", { exact: true }).waitFor();
    assert(await confirmation.isChecked(), "saved OBS output cards confirm both directions by default");
    assert.equal(await page.getByText("Off means stopping the output. On means starting it.", { exact: true }).count(), 0);
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await page.getByLabel("Message", { exact: true }).fill("Record a local clip?");
    await page.getByLabel("Confirm Button", { exact: true }).fill("Record");
    await page.getByLabel("Cancel Button", { exact: true }).fill("Back");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[3]?.includes("obs_confirm=on") &&
      fixture.document.buttons[3].includes("confirm_yes=Record") && fixture.document.buttons[3].includes("confirm_no=Back"),
      "OBS output confirmation choices persist");
    await recordTile.getByText("Record", { exact: true }).waitFor();
    const idleColor = await recordTile.evaluate(tile => getComputedStyle(tile).backgroundColor);
    const editFolder = async label => {
      await page.locator(".sp-main").getByText(label, { exact: true }).click({ button: "right" });
      await page.getByText("Edit Subpage", { exact: true }).click();
    };
    const goBack = () => page.locator(".sp-back-btn .sp-back-hit").click();
    const closeSettings = page.locator(".sp-settings-overlay.sp-visible .sp-settings-close");
    await editFolder("OBS Studio");
    const brbTile = page.locator('.sp-main [data-slot="5"]');
    await brbTile.locator(".mdi-coffee-to-go").waitFor();
    await brbTile.getByText("Start", { exact: true }).waitFor();
    await editFolder("Audio");
    const micTile = page.locator('.sp-main [data-slot="1"]');
    await micTile.locator(".mdi-microphone-off").waitFor();
    const fader = page.locator(".sp-main .sp-slider-fill");
    const fillColor = () => fader.evaluate(fill => getComputedStyle(fill).backgroundColor);
    const mutedFill = await fillColor();
    const sliderUsesActiveColour = fill => fill.evaluate(element => {
      const card = element.closest(".sp-btn");
      return card.style.getPropertyValue("--card-slider-fill-color") ===
        card.style.getPropertyValue("--card-active-color");
    });
    assert(await sliderUsesActiveColour(fader), "the muted mic slider uses its ON colour");
    await goBack();
    await editFolder("Outputs");
    const streamTile = page.locator('.sp-main [data-slot="1"]');
    await streamTile.locator(".mdi-broadcast-off").waitFor();
    await streamTile.getByText("Idle", { exact: true }).waitFor();
    await page.locator(".sp-main").getByText("Replay Buffer", { exact: true }).waitFor();
    await page.locator(".sp-main").getByText("Save Replay", { exact: true }).waitFor();
    await goBack();
    await editFolder("Switching");
    const mainTile = page.locator('.sp-main [data-slot="1"]');
    const breakTile = page.locator('.sp-main [data-slot="2"]');
    await mainTile.locator(".mdi-image").waitFor();
    await breakTile.locator(".mdi-image").waitFor();
    await mainTile.getByText("Gameplay", { exact: true }).waitFor();
    await breakTile.getByText("Break Room", { exact: true }).waitFor();
    const colour = tile => tile.evaluate(card => getComputedStyle(card).backgroundColor);
    const onColor = await colour(mainTile);
    const offColor = await colour(breakTile);
    assert.notEqual(onColor, offColor);
    assert.equal(await mainTile.locator(".sp-obs-detail").innerText(), "Scene");
    assert.equal(await breakTile.locator(".sp-obs-detail").innerText(), "Scene");
    await page.locator(".sp-main").getByText("Enable Studio Mode", { exact: true }).waitFor();
    await editCard(mainTile);
    const scene = page.locator('select[id$="obs-scene"]');
    await scene.locator(`option[value="obs.target.${main}"]`).waitFor({ state: "attached" });
    assert.equal(await scene.inputValue(), "obs.target." + main);
    await page.getByRole("button", { name: "Card Settings", exact: true }).click();
    const sceneLabel = page.getByRole("textbox", { name: "Label", exact: true });
    assert.equal(await sceneLabel.inputValue(), "Gameplay");
    await scene.selectOption("obs.target." + away);
    assert.equal(await sceneLabel.inputValue(), "Break Room");
    await sceneLabel.fill("Custom scene label");
    await scene.selectOption("obs.target." + main);
    assert.equal(await sceneLabel.inputValue(), "Custom scene label");
    await sceneLabel.fill("");
    await closeSettings.click();
    muted = false;
    streaming = true;
    recording = true;
    onBreak = true;
    studioProgram = main;
    await editCard(mainTile);
    await page.waitForFunction(offColor =>
      getComputedStyle(document.querySelector('.sp-main [data-slot="1"]')).backgroundColor === offColor, offColor);
    assert.equal(await mainTile.locator(".sp-obs-detail").innerText(), "Scene");
    assert.equal(await colour(mainTile), offColor);
    assert.equal(await colour(breakTile), onColor);
    await page.getByRole("button", { name: /^(Custom Colours|Background)$/ }).click();
    await page.getByRole("group", { name: "Active state colour", exact: true }).getByRole("button", { name: "Custom", exact: true }).click();
    await page.getByRole("group", { name: "Active state colour presets", exact: true }).locator('input[type="color"]').fill("#64ad54");
    assert.equal(await colour(mainTile), offColor);
    await closeSettings.click();
    studioProgram = away;
    await editCard(mainTile);
    await scene.locator(`option[value="obs.target.${main}"]`).waitFor({ state: "attached" });
    await breakTile.getByText("Scene", { exact: true }).waitFor();
    await breakTile.locator(".mdi-image").waitFor();
    await mainTile.locator(".mdi-image").waitFor();
    assert.equal(await mainTile.locator(".sp-obs-detail").innerText(), "Scene");
    await page.waitForFunction(onColor => {
      const tile = document.querySelector('.sp-main [data-slot="2"]');
      return tile && getComputedStyle(tile).backgroundColor === onColor;
    }, onColor);
    await closeSettings.click();
    await goBack();
    await brbTile.getByText("Resume", { exact: true }).waitFor();
    assert.equal(await colour(brbTile), onColor);
    await editFolder("Audio");
    await micTile.locator(".mdi-microphone").waitFor();
    assert.equal(await fillColor(), mutedFill, "unmuting keeps the same fill colour");
    await goBack();
    await editFolder("Outputs");
    await streamTile.getByText("Live", { exact: true }).waitFor();
    assert.equal(await colour(streamTile), onColor);
    await goBack();
    await goBack();
    await recordTile.getByText("Recording", { exact: true }).waitFor({ timeout: 12000 });
    assert.notEqual(await colour(recordTile), idleColor);
    stopping = true;
    await editCard(recordTile);
    await recordTile.getByText("Stopping", { exact: true }).waitFor();
    assert.notEqual(await colour(recordTile), idleColor);
    await closeSettings.click();
    await page.locator(".sp-main .sp-empty-cell").first().click();
    await chooseOBSCard(page, "Transitions", "Grouped pages");
    const modal = page.locator(".sp-settings-modal");
    const transitionsList = modal.getByRole("button", { name: "Transitions", exact: true });
    async function assertTransitionSettingsSpacing() {
      const gaps = await modal.evaluate(dialog => {
        const headers = [...dialog.querySelectorAll(".sp-disclosure-button")];
        const bounds = title => headers.find(header => typeof title === "string"
          ? header.textContent.trim() === title : title.test(header.textContent.trim()))
          .closest(".sp-disclosure").getBoundingClientRect();
        const cardSettings = bounds("Card Settings");
        return [cardSettings.top - bounds("Transitions").bottom, bounds(/^(Custom Colours|Background)$/).top - cardSettings.bottom];
      });
      assert.ok(gaps[0] >= 12 && Math.abs(gaps[0] - gaps[1]) < 1,
        `Transitions and Card Settings should have matching gaps below them (got ${gaps.join("px and ")}px)`);
    }
    assert.equal(await transitionsList.getAttribute("aria-expanded"), "false");
    await assertTransitionSettingsSpacing();
    await transitionsList.click();
    const fadeToggle = page.getByRole("checkbox", { name: "Fade", exact: true });
    const fadeRow = page.locator(".sp-light-tab-row").filter({ has: fadeToggle });
    await fadeRow.waitFor();
    await assertTransitionSettingsSpacing();
    assert(await fadeToggle.isChecked());
    await fadeRow.locator(".sp-light-tab-label").click();
    await page.getByRole("button", { name: "Move Wipe up", exact: true }).click();
    assert.equal(await transitionsList.getAttribute("aria-expanded"), "true");
    await transitionsList.click();
    assert.equal(await transitionsList.getAttribute("aria-expanded"), "false");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[4]?.includes("obs_transition_order") &&
      fixture.puts.at(-1)?.layout?.pages.some(group => group.key === 4 && group.order === "B"),
      "Automatic Transitions page saves its visibility settings and Back button");
    await editFolder("Transitions");
    const automaticTiles = page.locator(".sp-main [data-generated-card]");
    await automaticTiles.getByText("Cut", { exact: true }).waitFor();
    assert.deepEqual(await automaticTiles.locator(".sp-btn-label").allTextContents(), ["Wipe", "Cut"]);
    const savedCount = fixture.puts.length;
    transitions = [[slide, "Slide"], [fade, "Fade"], [wipe, "Wipe"]];
    await page.clock.fastForward(30_000);
    await automaticTiles.getByText("Slide", { exact: true }).waitFor();
    assert.deepEqual(await automaticTiles.locator(".sp-btn-label").allTextContents(), ["Wipe", "Slide"]);
    assert.equal(fixture.puts.length, savedCount, "New transition catalogue states never rewrite the saved layout");
    await goBack();
    await page.locator(".sp-main .sp-empty-cell").first().click();
    await chooseOBSCard(page, "Audio");
    const desktopRow = page.locator(".sp-light-tab-row").filter({
      has: page.getByRole("checkbox", { name: "Desktop Audio", exact: true }),
    });
    await desktopRow.locator(".sp-light-tab-label").click();
    await page.getByRole("button", { name: "Move Music up", exact: true }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[5]?.includes("obs_audio_order"),
      "Audio subpage saves the hidden and reordered faders");
    await editFolder("Audio");
    await automaticTiles.getByText("Desk Mic", { exact: true }).waitFor();
    assert.deepEqual(await automaticTiles.locator(".sp-btn-label").allTextContents(), ["Music", "Desk Mic"]);
    const musicTile = automaticTiles.filter({ hasText: "Music" });
    assert(await sliderUsesActiveColour(musicTile.locator(".sp-slider-fill")),
      "a muted slider on the automatic Audio page uses its ON colour");
    assert.equal(await automaticTiles.locator(".sp-slider-fill").count(), 2);
    const beforeAudioChange = fixture.puts.length;
    mixerInputs = [[desktop, "Desktop Audio"], [music, "Music"], [gameAudio, "Game Audio"]];
    await page.clock.fastForward(30_000);
    await automaticTiles.getByText("Game Audio", { exact: true }).waitFor();
    assert.deepEqual(await automaticTiles.locator(".sp-btn-label").allTextContents(), ["Music", "Game Audio"]);
    assert.equal(fixture.puts.length, beforeAudioChange);
    const wrap = "88888888-8888-8888-8888-888888888888";
    const welcome = "99999999-9999-9999-9999-999999999999";
    scenes = [...scenes, [wrap, "Wrap Up"]];
    const originalScenes = scenes;
    studioProgram = main;
    await goBack();
    await page.locator(".sp-main .sp-empty-cell").first().click();
    await chooseOBSCard(page, "Scenes");
    const wrapRow = page.locator(".sp-light-tab-row").filter({
      has: page.getByRole("checkbox", { name: "Wrap Up", exact: true }),
    });
    await wrapRow.locator(".sp-light-tab-label").click();
    await page.getByRole("button", { name: "Move Break Room up", exact: true }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[6]?.includes("obs_scene_order"),
      "Scenes saves the hidden and reordered scene buttons");
    await editFolder("Scenes");
    await automaticTiles.getByText("Gameplay", { exact: true }).waitFor();
    const sceneCards = automaticTiles.filter({ has: page.locator(".sp-obs-detail").filter({ hasText: /^Scene$/ }) });
    const sceneNames = () => sceneCards.locator(".sp-btn-label").allTextContents();
    const automaticTake = automaticTiles.filter({ has: page.getByText("Take Live", { exact: true }) });
    assert.equal(await automaticTake.getAttribute("data-pos"), "7");
    assert.match(await automaticTake.getAttribute("class"), /sp-btn-wide/);
    await automaticTiles.filter({ has: page.getByText("Transition", { exact: true }) }).waitFor();
    await automaticTiles.filter({ has: page.getByText("Break", { exact: true }) }).waitFor();
    await page.locator('.sp-main [data-generated-card][data-pos="4"]').getByText("Break", { exact: true }).waitFor();
    servePanelProjection = false;
    assert.deepEqual(await sceneNames(), ["Break Room", "Gameplay"]);
    const generatedProgram = automaticTiles.filter({ hasText: "Gameplay" });
    const generatedPreview = automaticTiles.filter({ hasText: "Break Room" });
    await page.clock.fastForward(30_000);
    await generatedProgram.getByText("Scene", { exact: true }).waitFor();
    await generatedPreview.getByText("Scene", { exact: true }).waitFor();
    await generatedProgram.locator(".mdi-image").waitFor();
    await generatedPreview.locator(".mdi-image").waitFor();
    await page.waitForFunction(({ onColor, offColor }) => {
      const colours = new Map(Array.from(document.querySelectorAll(".sp-main [data-generated-card]"), tile =>
        [tile.querySelector(".sp-btn-label")?.textContent, getComputedStyle(tile).backgroundColor]));
      return colours.get("Gameplay") === offColor && colours.get("Break Room") === onColor;
    }, { onColor, offColor });
    assert.notEqual(await colour(generatedProgram), await colour(generatedPreview));
    const beforeCollectionChange = fixture.puts.length;
    scenes = [[welcome, "Welcome"]];
    selectedScene = welcome;
    studioProgram = "";
    await page.clock.fastForward(30_000);
    await automaticTiles.getByText("Welcome", { exact: true }).waitFor();
    assert.deepEqual(await sceneNames(), ["Welcome"]);
    scenes = originalScenes;
    selectedScene = "";
    await page.clock.fastForward(30_000);
    await automaticTiles.getByText("Gameplay", { exact: true }).waitFor();
    assert.deepEqual(await sceneNames(), ["Break Room", "Gameplay"]);
    assert.equal(fixture.puts.length, beforeCollectionChange);
    await generatedProgram.click();
    assert.equal(fixture.puts.length, beforeCollectionChange, "Selecting an automatic scene does not save it");
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await page.getByLabel("OBS scene", { exact: true }).waitFor();
    await closeSettings.click();
    assert.equal(fixture.puts.length, beforeCollectionChange, "Cancelling an automatic scene edit leaves the layout untouched");
    const empty = page.locator(".sp-main .sp-empty-cell").first();
    const destination = await empty.getAttribute("data-pos");
    const from = await generatedProgram.boundingBox();
    const to = await empty.boundingBox();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
    await page.locator(`.sp-main .sp-drop-placeholder[data-pos="${destination}"]`).waitFor();
    await page.mouse.up();
    const movedScene = page.locator(`.sp-main .sp-btn[data-slot][data-pos="${destination}"]`)
      .filter({ hasText: "Gameplay" });
    await movedScene.waitFor();
    await movedScene.click({ button: "right" });
    await page.getByText("Edit Card", { exact: true }).click();
    await page.getByRole("button", { name: "Card Settings", exact: true }).click();
    await page.getByRole("textbox", { name: "Label", exact: true }).fill("Custom Scene");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    const renamed = page.locator(".sp-main .sp-btn[data-slot]").filter({ hasText: "Custom Scene" });
    await renamed.waitFor();
    await renamed.click({ button: "right" });
    await page.locator(".sp-ctx-menu").getByText("Delete", { exact: true }).click();
    await waitForNativeState(fixture, () => fixture.document.buttons[6].includes("generated_card_exclusions") &&
      !fixture.puts.at(-1)?.layout?.pages.find(group => group.key === 6)?.cards.some(card => card.config.entity === "obs.target." + main),
      "The deleted scene stays excluded from automatic projection");
    await renamed.waitFor({ state: "detached" });
    assert.equal(await page.locator(".sp-main").getByText("Gameplay", { exact: true }).count(), 0);
    const beforeTakeEdit = fixture.puts.length;
    await automaticTake.click({ button: "right" });
    await page.locator(".sp-ctx-menu").getByText("Edit Card", { exact: true }).click();
    assert.equal(await page.getByLabel("Type", { exact: true }).inputValue(), "obs.take");
    assert.equal(fixture.puts.length, beforeTakeEdit, "Opening Take Live settings does not save it");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    const savedTake = page.locator('.sp-main .sp-btn-wide[data-pos="7"][data-slot]');
    await savedTake.getByText("Take Live", { exact: true }).waitFor();
    await savedTake.click({ button: "right" });
    await page.locator(".sp-ctx-menu").getByText("Edit Card", { exact: true }).click();
    await page.getByRole("button", { name: "Card Settings", exact: true }).click();
    await page.getByRole("textbox", { name: "Label", exact: true }).fill("Send to Program");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await savedTake.getByText("Send to Program", { exact: true }).waitFor();
    await savedTake.getByText("Enable Studio Mode", { exact: true }).waitFor();
    await waitForNativeState(fixture, () => fixture.puts.at(-1)?.layout?.pages
      .find(group => group.key === 6)?.cards.some(card =>
        card.config.entity === "obs.take" && card.config.label === "Send to Program"),
    "The renamed Take Live card saves its label and OBS action");
    console.log("OBS automatic Scenes controls and editable generated cards passed.");
  } finally {
    await context.close();
  }
}

async function assertStudioControlPage(browser) {
  const testCase = CASES.find(item => item.slug === "guition-esp32-s3-4848s040");
  const fixture = nativeConfigState(testCase.slug);
  fixture.document.settings.web_onboarding_complete = "1";
  const context = await browser.newContext({ viewport: testCase.viewport });
  await installRoutes(context, testCase.slug, {
    nativeState: fixture, nativeV2: true,
    connectorsStatus: {
      onboarding_complete: true,
      mac_companion: { available: true, configured: true, paired: true, connected: true },
    },
  });
  try {
    const page = await context.newPage();
    await installFakeEventSource(page);
    await page.goto(`http://espdesktop.test/${testCase.slug}`);
    // Start from the native snapshot. The bulk legacy reads enabled by
    // events=1 can trigger layout refreshes while the card picker is open.
    await page.waitForFunction(() => window.__eventSources?.some(source => source.readyState === 1));
    await page.locator('.sp-main[aria-disabled="false"] [data-slot="2"]')
      .getByText("Copy", { exact: true }).waitFor();
    await page.locator(".sp-main .sp-empty-cell").first().click();
    await chooseOBSCard(page, "Studio Control");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await waitForNativeState(fixture, () => Object.values(fixture.document.buttons).some(card => card.includes("Studio Control")),
      "Studio Control saves the parent card");
    const slot = Number(Object.entries(fixture.document.buttons).find(([, card]) => card.includes("Studio Control"))[0]);
    assert.match(fixture.document.buttons[slot], /Movie/);
    const savedPage = fixture.puts.at(-1)?.layout?.pages.find(group => group.key === slot);
    assert.equal(savedPage?.order, "B,1,2,3,4b,,5");
    assert.deepEqual(savedPage?.cards.map(card => card.config.entity),
      ["obs.output.record", "obs.output.stream", "obs.studio", "obs.replay", "obs.replay.buffer"]);
    const studioCard = name => page.locator(".sp-main .sp-btn[data-slot]")
      .filter({ has: page.getByText(name, { exact: true }) });
    const studioButton = studioCard("Studio Control");
    await studioButton.locator(".mdi-movie").waitFor();
    const chevron = studioButton.locator(".sp-subpage-badge");
    const chevronOpacity = () => chevron.evaluate(badge => getComputedStyle(badge).opacity);
    await page.mouse.move(0, 0);
    assert.equal(await chevronOpacity(), "0", "idle folder cards match the device");
    await studioButton.hover();
    assert.equal(await chevronOpacity(), "1", "hover reveals the editor navigation control");
    const enter = async button => {
      await button.click({ button: "right" });
      await page.getByText("Edit Subpage", { exact: true }).click();
    };
    await enter(studioButton);
    for (const [pos, label] of [[1, "Record"], [2, "Stream"], [3, "Studio Mode"], [4, "Save Replay"], [6, "Replay Buffer"]]) {
      await page.locator(`.sp-main [data-pos="${pos}"][data-slot]`).getByText(label, { exact: true }).waitFor();
    }
    const replay = page.locator('.sp-main [data-pos="4"].sp-btn-big');
    await replay.waitFor();
    await page.locator(".sp-back-btn .sp-back-hit").click();
    await studioButton.click({ button: "right" });
    await page.getByText("Edit Card", { exact: true }).click();
    await page.getByRole("button", { name: "Card Settings", exact: true }).click();
    await page.locator("#sp-inp-label").fill("My Studio");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await enter(studioCard("My Studio"));
    await replay.getByText("Save Replay", { exact: true }).waitFor();
    console.log("Studio Control created with Movie icon and 2×2 Save Replay, and kept its cards after renaming.");
  } finally { await context.close(); }
}

async function assertFirstRunSetup(browser, testCase) {
  const fixture = nativeConfigState(testCase.slug);
  fixture.document = { deviceProfile: testCase.slug, buttons: {}, subpages: {}, settings: {} };
  const status = {
    onboarding_complete: true,
    home_assistant: { available: false, configured: false, connected: false, actions_confirmed: false },
    mac_companion: { available: true, configured: true, paired: true, connected: true },
  };
  const context = await browser.newContext({ viewport: { width: 900, height: 800 } });
  await installRoutes(context, testCase.slug, {
    nativeState: fixture, connectorsStatus: status, nativeV2: true,
    nativeAppSubpagePreference: true, nativeAppSubpageMode: true,
  });
  let pairingUnavailable = false;
  const pairingState = {
    available: true, active: false, paired: true, connected: true, pairing_code: "",
  };
  let displayCodeRequests = 0;
  await context.route(/\/companion\/pairing(?:\?.*)?$/, route => {
    if (new URL(route.request().url()).searchParams.get("show_on_display") === "1") displayCodeRequests++;
    return pairingUnavailable ? route.fulfill({ status: 503, body: "" }) : route.fulfill({ json: pairingState });
  });
  const lateApp = { id: "org.example.zenith", label: "Zenith Studio" };
  const actions = [
    { id: "com.apple.Safari", label: "Safari" },
    { id: "com.apple.Notes", label: "Notes" },
    ...Array.from({ length: 517 }, (_, i) => ({ id: `org.example.app${i}`, label: `App ${i}` })),
    lateApp,
  ];
  let catalogueReady = false;
  await context.route("**/companion/actions", route => route.fulfill({ status: 200, json: catalogueReady ? actions : [] }));
  // Model readable firmware metadata instead of the generic empty HTTP response.
  await context.route("**/text_sensor/**", route => route.fulfill({ status: 200, json: { state: "" } }));
  await context.route("**/button/**", route => route.request().method() === "GET"
    ? route.fulfill({ status: 200, json: {} }) : route.fallback());
  const switches = [];
  let failLayout = false;
  await context.route(/\/api\/v1\/config(?:\/.*)?$/, route => {
    if (!failLayout || route.request().method() !== "PUT") return route.fallback();
    return route.abort("connectionreset");
  });
  await context.route("**/switch/**", route => {
    if (route.request().method() === "GET") return route.fulfill({ status: 200, json: { state: "ON", value: true } });
    if (!/auto.*open.*app.*subpages/i.test(decodeURIComponent(route.request().url()))) return route.fallback();
    switches.push(new URL(route.request().url()).pathname.split("/").pop());
    return route.fulfill({ status: 200, body: "" });
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await installFakeEventSource(page);
  const open = async (search = "") => {
    await page.waitForLoadState("networkidle");
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1${search}`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await page.evaluate(() => window.__seedEspState([{ id: "text-button_order", state: "" }]));
  };
  try {
    await open();
    const dialog = page.getByRole("dialog");
    const appLimit = ({
      "guition-esp32-p4-jc8012p4a1-v3": 20,
      "guition-esp32-p4-jc1060p470-v3": 15,
    })[testCase.slug] ?? Math.min(8, testCase.slots - 1);
    await dialog.getByText("No apps available. Check app access in the companion app.", { exact: true }).waitFor();
    assert(await dialog.getByText("Step 1 of 2", { exact: true }).isVisible(),
      "an already connected Mac starts at app selection");
    assert.equal(await dialog.getByRole("button", { name: "Set up OBS Studio", exact: true }).count(), 0);
    const title = dialog.getByRole("heading", { name: "Choose your apps", exact: true });
    assert(await title.evaluate(node => node === document.activeElement && getComputedStyle(node).outlineStyle === "none"),
      "the wizard heading receives focus without a visible outline");
    const close = dialog.getByRole("button", { name: "Close setup", exact: true });
    // WebKit on macOS uses Option-Tab to include buttons in the tab order.
    const macWebKit = process.platform === "darwin" && browser.browserType().name() === "webkit";
    await page.keyboard.press(macWebKit ? "Alt+Tab" : "Tab");
    assert(await close.evaluate(node => node.matches(":focus-visible") && getComputedStyle(node).boxShadow !== "none"),
      "the wizard controls retain a visible keyboard focus indicator");
    await close.click();
    await dialog.waitFor({ state: "detached" });
    assert.equal(fixture.puts.length, 0, "closing setup leaves it available on reload");
    await open("&setup=1");
    await title.waitFor();
    assert(await dialog.getByRole("button", { name: "Skip setup", exact: true }).isVisible(),
      "the Mac setup link on an empty display opens first-time setup");
    const setChecked = async (input, checked) => {
      const track = input.locator("..").locator(".sp-toggle-track");
      await track.waitFor();
      if (await input.isChecked() !== checked) await track.click();
      assert.equal(await input.isChecked(), checked);
    };
    await dialog.getByText("No apps available. Check app access in the companion app.", { exact: true }).waitFor();
    catalogueReady = true;
    const addPages = dialog.getByRole("radio", { name: "Add keyboard shortcut pages", exact: true });
    const launchOnly = dialog.getByRole("radio", { name: "Launch apps only", exact: true });
    const search = dialog.getByRole("searchbox", { name: "Search apps" });
    await search.fill("zenith");
    const zenith = dialog.getByLabel(lateApp.label, { exact: true });
    await setChecked(zenith, true);
    assert.equal(await dialog.getByLabel("App 0", { exact: true }).count(), 0);
    await dialog.getByRole("button", { name: "Next", exact: true }).click();
    assert(await addPages.isDisabled(), "apps without presets cannot add shortcut pages");
    assert(await launchOnly.isChecked(), "setup falls back to launch-only when no selected apps have presets");
    await dialog.getByRole("button", { name: "Back", exact: true }).click();
    await search.fill("zenith");
    await setChecked(zenith, false);
    await search.clear();
    await setChecked(dialog.getByLabel("Safari", { exact: true }), true);
    // The selection cap disables remaining apps while allowing deselection.
    for (let i = 0; i < appLimit - 1; i++) await setChecked(dialog.getByLabel(`App ${i}`, { exact: true }), true);
    assert(await dialog.getByLabel("Notes", { exact: true }).isDisabled());
    await setChecked(dialog.getByLabel("App 0", { exact: true }), false);
    assert(await dialog.getByLabel("Notes", { exact: true }).isEnabled());
    await setChecked(dialog.getByLabel("Notes", { exact: true }), true);
    await dialog.getByRole("button", { name: "Next", exact: true }).click();
    assert.equal(await dialog.getByRole("radio").count(), 2, "step two offers two exclusive modes");
    assert(await addPages.isChecked(), "fresh setup adds shortcut pages by default for supported apps");
    await dialog.getByRole("button", { name: "Back", exact: true }).click();
    assert(await dialog.getByLabel("Safari", { exact: true }).isChecked(), "Back keeps selected apps");
    await dialog.getByRole("button", { name: "Next", exact: true }).click();
    assert(await addPages.isChecked(), "Back keeps the global shortcut choice");
    await dialog.getByRole("button", { name: "Next", exact: true }).click();
    assert(await dialog.getByRole("radio", { name: "On app card press (default)", exact: true }).isChecked());
    await dialog.getByRole("radio", { name: "On a second app card press", exact: true }).check();
    await page.setViewportSize({ width: 375, height: 650 });
    fs.mkdirSync(FAILURE_DIR, { recursive: true });
    await page.screenshot({ path: path.join(FAILURE_DIR, "first-run-mobile.png") });
    const bounds = await dialog.boundingBox();
    assert(bounds.x >= 0 && bounds.x + bounds.width <= 375, "setup fits a phone viewport");
    const saveBounds = await dialog.getByRole("button", { name: "Save setup", exact: true }).boundingBox();
    assert(saveBounds.y + saveBounds.height <= 650, "save remains visible without scrolling the dialog");
    const beforeInitialSave = JSON.stringify(fixture.document);
    failLayout = true;
    await dialog.getByRole("button", { name: "Save setup", exact: true }).click();
    await dialog.getByRole("alert").waitFor({ timeout: 10000 }).catch(async error => {
      console.log("Setup diagnostic", await page.locator("body").innerText(), switches, fixture.puts);
      fs.mkdirSync(FAILURE_DIR, { recursive: true });
      await page.screenshot({ path: path.join(FAILURE_DIR, "first-run-failure.png") });
      throw error;
    });
    assert.equal(fixture.puts.length, 0, "an interrupted save must not complete setup");
    assert.equal(JSON.stringify(fixture.document), beforeInitialSave);
    failLayout = false;
    await dialog.getByRole("button", { name: "Save setup", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
    await page.getByText("Setup saved.", { exact: true }).waitFor();
    assert.equal(Object.keys(fixture.document.buttons).length, appLimit);
    assert.equal(fixture.document.buttons[appLimit + 1], undefined, "setup stops at the app limit");
    assert.equal(fixture.document.settings.web_onboarding_complete, "1");
    const { rootCards, pages } = fixture.puts[0].layout;
    const safari = rootCards.find(({ config }) => config.entity === "com.apple.Safari");
    const notes = rootCards.find(({ config }) => config.entity === "com.apple.Notes");
    assert.match(safari.config.options, /app_shortcuts/);
    assert(pages.find(page => page.key === safari.slot).cards.some(({ config }) => config.entity.startsWith("shortcut.")));
    assert(pages.find(page => page.key === notes.slot).cards.some(({ config }) => config.entity.startsWith("shortcut.")),
      "the global choice also adds a page for Notes");
    assert.equal(pages.length, 2, "unsupported apps remain launch cards");
    assert.equal(fixture.puts.length, 1);
    assert.equal(fixture.document.settings.companion_app_subpage_mode, "manual");
    assert.deepEqual(switches, [], "setup uses only the layout PUT");
    await open();
    await page.waitForTimeout(200);
    assert.equal(await dialog.count(), 0, "completion survives page reload");
    await page.setViewportSize({ width: 900, height: 800 });
    await page.getByRole("tab", { name: "Layout", exact: true }).click();
    // The setup limit can fill the display, so check the picker on a saved app card.
    await page.locator(`.sp-main [data-slot="${safari.slot}"]`).click({ button: "right" });
    await page.locator(".sp-ctx-menu").getByText("Edit Card", { exact: true }).click();
    const application = page.getByRole("combobox", { name: "Application", exact: true });
    const lateOption = application.getByRole("option", { name: lateApp.label, exact: true });
    await lateOption.waitFor({ state: "attached" });
    await application.selectOption(lateApp.id);
    await application.locator(`option[value="${lateApp.id}"]:checked`).waitFor({ state: "attached" });
    await page.locator(".sp-settings-modal .sp-settings-close").click();
    const beforeSetupLink = JSON.stringify(fixture.document);
    await open("&setup=1");
    await title.waitFor();
    await dialog.getByText(/Saving setup replaces the current Home layout/).waitFor();
    await dialog.getByLabel("Safari", { exact: true }).waitFor({ state: "attached" });
    assert(await dialog.getByLabel("Safari", { exact: true }).isChecked(), "the Mac setup link restores existing app selections");
    assert.equal(await dialog.getByRole("button", { name: "Skip setup", exact: true }).count(), 0);
    await close.click();
    await dialog.waitFor({ state: "detached" });
    assert.equal(JSON.stringify(fixture.document), beforeSetupLink, "opening and closing the Mac setup link preserves the layout");
    assert.equal(fixture.puts.length, 1, "the setup link never saves automatically");
    // A second browser sees the same completion marker on the display.
    const second = await context.newPage();
    await second.goto(`http://espdesktop.test/${testCase.slug}`);
    await second.waitForTimeout(200);
    assert.equal(await second.getByRole("dialog").count(), 0);
    await second.close();
    await seedNativeDocument(page, fixture);
    await page.evaluate(() => window.__seedEspState([
      { id: "switch-companion_auto_open_app_subpages_enabled", state: "OFF", value: false },
    ]));
    await page.getByRole("tab", { name: "Screen", exact: true }).click();
    const settingsCard = page.locator("#sp-settings .card").filter({ has: page.locator("#sp-set-app-subpage-mode") });
    if (await settingsCard.evaluate(node => node.classList.contains("collapsed"))) await settingsCard.locator(".card-header").click();
    const mode = page.getByRole("combobox", { name: "Open app subpages", exact: true });
    await mode.selectOption("focus");
    await waitForNativeState(fixture, () => fixture.document.settings.companion_app_subpage_mode === "focus",
      "save the editor selection through native configuration");
    await mode.selectOption("manual");
    await waitForNativeState(fixture, () => fixture.document.settings.companion_app_subpage_mode === "manual",
      "restore the two-press mode through native configuration");
    assert.deepEqual(switches, []);
    assert.equal(await settingsCard.getByRole("button", { name: "Add OBS starter page", exact: true }).count(), 0);
    await page.getByRole("button", { name: "Setup Again", exact: true }).click();
    await dialog.getByLabel("Safari", { exact: true }).waitFor({ state: "attached" });
    assert(await dialog.getByLabel("Safari", { exact: true }).isChecked(), "settings restores home apps");
    const beforeClose = JSON.stringify(fixture.document);
    await dialog.getByRole("button", { name: "Close setup", exact: true }).click();
    assert.equal(JSON.stringify(fixture.document), beforeClose, "closing setup preserves the layout");
    await page.getByRole("button", { name: "Setup Again", exact: true }).click();
    await dialog.getByLabel("Safari", { exact: true }).waitFor({ state: "attached" });
    await dialog.getByRole("button", { name: "Next", exact: true }).click();
    assert(await addPages.isChecked(), "settings restores the global shortcut choice");
    await dialog.getByRole("button", { name: "Next", exact: true }).click();
    const followApp = dialog.getByRole("radio", { name: "When the app gains focus", exact: true });
    assert.equal(await followApp.isChecked(), false);
    await followApp.check();
    failLayout = true;
    const beforeFailure = JSON.stringify(fixture.document);
    await dialog.getByRole("button", { name: "Done", exact: true }).click();
    await dialog.getByRole("alert").waitFor();
    assert.deepEqual(switches, []);
    assert.equal(JSON.stringify(fixture.document), beforeFailure, "failed replacement keeps the saved layout");
    failLayout = false;
    fixture.writeStatus = 202;
    await dialog.getByRole("button", { name: "Done", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
    assert(fixture.puts.length >= 2, "the committed replacement finishes setup");
    assert.equal(fixture.document.settings.companion_app_subpage_mode, "focus");
    assert.deepEqual(switches, []);
    await page.getByText("The configuration saved, but the copy for older firmware could not be confirmed. Do not downgrade this panel yet.", { exact: true }).waitFor();
    fixture.writeStatus = 204;
    await page.getByRole("tab", { name: "Screen", exact: true }).click();
    if (await settingsCard.evaluate(node => node.classList.contains("collapsed"))) await settingsCard.locator(".card-header").click();
    await page.getByRole("button", { name: "Setup Again", exact: true }).click();
    await dialog.getByRole("button", { name: "Next", exact: true }).click();
    await launchOnly.check();
    fixture.loseWriteResponse = true;
    await dialog.getByRole("button", { name: "Done", exact: true }).click();
    await dialog.getByRole("alert").waitFor();
    fixture.loseWriteResponse = false;
    assert.equal(fixture.document.settings.companion_app_subpage_mode, "focus",
      "launch-only setup keeps the previous opening mode even when the response is lost");
    assert.deepEqual(switches, []);
    await open();
    await dialog.waitFor({ state: "detached" });
    await page.getByRole("tab", { name: "Screen", exact: true }).click();
    if (await settingsCard.evaluate(node => node.classList.contains("collapsed"))) await settingsCard.locator(".card-header").click();
    await page.getByRole("button", { name: "Setup Again", exact: true }).click();
    await dialog.getByRole("button", { name: "Next", exact: true }).click();
    assert(await launchOnly.isChecked(), "setup again restores a saved launch-only layout");
    await dialog.getByRole("button", { name: "Close setup", exact: true }).click();
    assert.equal(Object.keys(fixture.document.subpages).length, 0, "Done saves launch-only cards directly from step two");
    // A fresh display offers download and pairing in the same wizard.
    await page.setViewportSize({ width: 900, height: 800 });
    fixture.document = { deviceProfile: testCase.slug, buttons: {}, subpages: {}, settings: {} };
    Object.assign(status.mac_companion, { configured: false, paired: false, connected: false });
    Object.assign(pairingState, {
      active: true, paired: false, connected: false, pairing_code: "ABCD-EFGH",
    });
    pairingUnavailable = true;
    await open();
    const pairingTitle = dialog.getByRole("heading", { name: "Connect your computer", exact: true });
    await pairingTitle.waitFor();
    assert(await dialog.getByText("Step 1 of 3", { exact: true }).isVisible());
    const openApp = dialog.getByRole("link", { name: "Open EspDesktop", exact: true });
    assert.equal(await openApp.getAttribute("href"), "espdesktop://open");
    const download = dialog.getByRole("link", { name: "Download EspDesktop" });
    assert.equal(await download.getAttribute("href"), "https://github.com/jtenniswood/espdesktop/releases/latest");
    assert.equal(await download.getAttribute("target"), "_blank");
    const next = dialog.getByRole("button", { name: "Next", exact: true });
    const rePair = dialog.getByRole("button", { name: "Re-pair device", exact: true });
    assert(await next.isDisabled(), "the wizard waits for the Mac connection");
    await dialog.getByText("Could not load the pairing code. Retrying…", { exact: true }).waitFor();
    const desktopBounds = await dialog.boundingBox();
    assert(desktopBounds.height < 440, "the connection step fits its content instead of reserving space for the app list");
    assert.equal((await openApp.boundingBox()).y, (await download.boundingBox()).y, "desktop actions sit side by side");
    const desktopViewport = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 640 });
    assert((await download.boundingBox()).y > (await openApp.boundingBox()).y, "mobile actions stack");
    const mobileFooter = await next.boundingBox();
    assert(mobileFooter.y >= 0 && mobileFooter.y + mobileFooter.height <= 640, "the mobile footer is reachable");
    await page.setViewportSize(desktopViewport);
    pairingUnavailable = false;
    await dialog.getByText("ABCD-EFGH", { exact: true }).waitFor();
    assert.equal(await rePair.count(), 0, "unpaired displays show the code without a reset option");
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { value: undefined });
      document.execCommand = command => {
        const field = document.activeElement;
        return command === "copy" && field instanceof HTMLTextAreaElement &&
          !!field.closest("dialog[open]") &&
          field.value.slice(field.selectionStart, field.selectionEnd) === "ABCD-EFGH";
      };
    });
    await dialog.getByRole("button", { name: "Copy pairing code" }).click();
    await dialog.getByText("Copied", { exact: true }).waitFor();
    pairingState.pairing_code = "JKLM-NPQR";
    await dialog.getByText("JKLM-NPQR", { exact: true }).waitFor();
    assert.equal(await dialog.getByText("ABCD-EFGH", { exact: true }).count(), 0, "the old code is cleared");
    Object.assign(status.mac_companion, { configured: true, paired: true });
    Object.assign(pairingState, { active: false, paired: true, pairing_code: "" });
    await dialog.getByText("Waiting for your computer to reconnect.", { exact: true }).waitFor();
    assert(await openApp.isVisible(), "the launch link stays available when reconnecting");
    assert(await download.isVisible(), "the download link stays available when reconnecting");
    assert(await next.isDisabled(), "a saved pairing still needs a live connection");
    assert.equal(await dialog.getByRole("button", { name: "Copy pairing code" }).count(), 0);
    assert.equal(displayCodeRequests, 0, "setup waits for the user to request a reset");
    await rePair.click();
    await dialog.getByText("Confirm Reset pairing on the touchscreen.", { exact: true }).waitFor();
    assert.equal(displayCodeRequests, 1, "re-pair only requests the touchscreen confirmation");
    assert.equal(await dialog.getByRole("button", { name: "Copy pairing code" }).count(), 0,
      "the existing pairing remains in place while confirmation is pending");
    Object.assign(status.mac_companion, { configured: false, paired: false });
    Object.assign(pairingState, { active: true, paired: false, pairing_code: "QWRT" });
    await dialog.getByText("QWRT", { exact: true }).waitFor();
    assert.equal(await rePair.count(), 0, "the reset option is replaced by the fresh code after confirmation");
    Object.assign(status.mac_companion, { configured: true, paired: true });
    Object.assign(pairingState, { active: false, paired: true, pairing_code: "" });
    status.mac_companion.connected = pairingState.connected = true;
    await dialog.getByText("Computer connected. Choose Next.", { exact: true }).waitFor();
    await next.click();
    await title.waitFor();
    assert(await dialog.getByText("Step 2 of 3", { exact: true }).isVisible());
    await dialog.getByLabel("Safari", { exact: true }).waitFor({ state: "attached" });
    await dialog.getByRole("button", { name: "Back", exact: true }).click();
    await pairingTitle.waitFor();

    // Pairing links remain usable before connecting; connection offers setup.
    assert.equal(displayCodeRequests, 1, "opening the normal editor and wizard does not show a code on the display");
    status.mac_companion.connected = pairingState.connected = false;
    const showCode = page.waitForResponse(response => new URL(response.url()).searchParams.get("show_on_display") === "1");
    await open("&connector=mac_companion");
    await showCode;
    await page.getByText("Confirm Reset pairing on the touchscreen.", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Copy pairing code" }).count(), 0,
      "an already paired display requires confirmation before exposing a code");
    await page.waitForResponse(response => {
      const url = new URL(response.url());
      return url.pathname === "/companion/pairing" && !url.search;
    });
    assert.equal(displayCodeRequests, 2, "the pairing link shows the code once and subsequent polling leaves the display alone");
    await page.waitForTimeout(200);
    assert.equal(await dialog.count(), 0, "pairing page must remain accessible");
    Object.assign(status.mac_companion, { configured: false, paired: false });
    Object.assign(pairingState, { active: true, paired: false, pairing_code: "STUV-WXYZ" });
    await page.getByText("STUV-WXYZ", { exact: true }).waitFor();
    Object.assign(status.mac_companion, { configured: true, paired: true });
    Object.assign(pairingState, { active: false, paired: true, pairing_code: "" });
    status.mac_companion.connected = pairingState.connected = true;
    await dialog.waitFor();
    await dialog.getByRole("button", { name: "Skip setup", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
    assert.equal(Object.keys(fixture.document.buttons).length, 0);
    assert.equal(fixture.document.settings.web_onboarding_complete, "1");
    await page.getByRole("tab", { name: "Screen", exact: true }).click();
    if (await settingsCard.evaluate(node => node.classList.contains("collapsed"))) await settingsCard.locator(".card-header").click();
    await page.getByRole("button", { name: "Setup Again", exact: true }).click();
    await setChecked(dialog.getByLabel("Safari", { exact: true }), true);
    await dialog.getByRole("button", { name: "Next", exact: true }).click();
    assert(await addPages.isChecked(), "setup again defaults to shortcut pages when setup was skipped");
    assert.deepEqual(errors, []);
    console.log("First-run setup with interrupted and confirmed layout saves passed.");
  } finally { await context.close(); }
}

async function assertLayoutMcp(browser, testCase, nativeV2 = false) {
  const fixture = nativeConfigState(testCase.slug);
  const portrait = testCase.slug === "guition-esp32-p4-jc8012p4a1-v3";
  if (portrait) fixture.document.buttons[19] = "url;Hidden Card;Open In New;Auto;;;url";
  const initialOrder = portrait ? ["19", "2", ...Array(16).fill(""), "1"].join(",") : "1,2";
  fixture.document.settings.button_order = initialOrder;
  const profile = readManifest().devices[testCase.slug];
  const grid = portrait ? { order: "2,1", columns: 3, cells: 18, configuredSlots: 24 }
    : { order: initialOrder, columns: profile.layout.cols,
        cells: testCase.slots, configuredSlots: testCase.slots };
  const target = 4 % grid.columns === 0 ? 3 : 4;
  const expectedMove = `Copy: cell ${portrait ? 1 : 2} → ${target}, 2 × 1`;
  const savedOrder = portrait ? ["", "1", "", "2w", ...Array(14).fill(""), "19"].join(",")
    : ["1", ...Array(target - 2).fill(""), "2w"].join(",");
  const context = await browser.newContext({ viewport: { width: 450, height: 810 } });
  await installRoutes(context, testCase.slug, { nativeState: fixture, nativeV2 });
  const page = await context.newPage();
  await installFakeEventSource(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined });
    document.execCommand = command => {
      if (command !== "copy") return false;
      window.copiedText = document.querySelector("textarea[readonly]:focus")?.value ??
        [...document.querySelectorAll("textarea")].at(-1)?.value;
      return true;
    };
  });
  const id = "1234567890abcdef".repeat(2);
  const url = `http://espdesktop.test/${testCase.slug}?events=1`;
  let draftGeneration = 0;
  let draftAvailable = true;
  let changes = [{ slot: 2, position: target, size: 3 }];
  await page.route("**/api/v1/espdesktop/mcp/status", route =>
    route.fulfill({ json: { enabled: fixture.document.settings.ai_layout_access === "1" } }));
  await page.route("**/api/v1/espdesktop/draft", route => {
    assert.strictEqual(route.request().headers()["x-espdesktop-draft"], id);
    return draftAvailable && fixture.document.settings.ai_layout_access === "1"
      ? route.fulfill({ json: { generation: draftGeneration, ...grid, changes } })
      : route.fulfill({ status: 404 });
  });

  try {
    await page.goto(url);
    async function openSetup() {
      await page.getByRole("tab", { name: "System", exact: true }).click();
      await page.getByRole("heading", { name: "MCP Server", exact: true }).click();
      await page.waitForFunction(() => !document.querySelector("#sp-set-ai-layout-access")?.disabled);
    }
    await openSetup();
    const toggle = page.getByLabel("Allow AI layout access");
    const track = page.locator("#sp-set-ai-layout-access + .sp-toggle-track");
    assert.strictEqual(await toggle.isChecked(), false);
    assert.strictEqual(await page.getByLabel("Server URL").isVisible(), false);
    assert.strictEqual(fixture.puts.length, 0);

    await track.click();
    await waitForNativeState(fixture, () => fixture.document.settings.ai_layout_access === "1", "opt in to layout access");
    await page.getByRole("button", { name: "Manual setup" }).click();
    const serverUrl = "http://espdesktop.test/api/v1/espdesktop/mcp";
    assert.strictEqual(await page.getByLabel("Server URL").inputValue(), serverUrl);
    await page.getByRole("button", { name: "Copy URL" }).click();
    assert.strictEqual(await page.evaluate(() => window.copiedText), serverUrl);

    draftGeneration = fixture.generation;
    await page.goto(`${url}#layout-draft=${id}`);
    const review = page.getByRole("dialog", { name: "Review AI layout" });
    const apply = review.getByRole("button", { name: "Apply layout" });
    await review.getByText(expectedMove).waitFor();
    assert.strictEqual(fixture.document.settings.button_order, initialOrder, "review never applies a draft itself");
    if (portrait) assert(await review.getByText("Applying this portrait layout can also move cards in landscape.").isVisible());
    assert.strictEqual(new URL(page.url()).hash, "", "the draft token is cleared from the address");
    draftAvailable = false;
    await apply.click();
    await review.getByText("The layout could not be saved. Ask for a new draft.").waitFor();
    assert.strictEqual(fixture.document.settings.button_order, initialOrder, "expired drafts cannot be applied");

    draftAvailable = true;
    await page.goto(`${url}#layout-draft=${id}`);
    await review.getByText(expectedMove).waitFor();
    await apply.click();
    await waitForNativeState(fixture, () => fixture.document.settings.button_order === savedOrder, "apply the reviewed order");
    await review.waitFor({ state: "hidden" });
    if (!portrait) {
      await page.waitForFunction(() => document.readyState === "complete");
      grid.order = savedOrder;
      draftGeneration = fixture.generation;
      changes = [{ slot: 1, position: target, size: 1 }, { slot: 2, position: 1, size: 3 }];
      await page.goto(`${url}#layout-draft=${id}`);
      await review.getByText(`Copy: cell ${target} → 1, 2 × 1`).waitFor();
      assert.strictEqual(fixture.document.settings.button_order, savedOrder, "review never applies a swap itself");
      await apply.click();
      const swapped = ["2w", ...Array(target - 2).fill(""), "1"].join(",");
      await waitForNativeState(fixture, () => fixture.document.settings.button_order === swapped, "apply the reviewed swap");
      await review.waitFor({ state: "hidden" });
    }
    await openSetup();
    assert.strictEqual(await toggle.isChecked(), true);
    await track.click();
    await waitForNativeState(fixture, () => !("ai_layout_access" in fixture.document.settings), "revoke layout access");
    await page.goto(`${url}#layout-draft=${id}`);
    await review.getByText("This draft is no longer valid. Ask for a new draft.").waitFor();
    assert.strictEqual(await apply.isEnabled(), false);
    console.log(`${testCase.slug}: MCP opt-in, setup, draft review, expiry and revocation passed.`);
  } finally {
    await context.close();
  }
}

async function assertDisplayDiagnostics(browser, testCase) {
  const context = await browser.newContext({ viewport: { width: 480, height: 800 } });
  await installRoutes(context, testCase.slug, { nativeState: nativeConfigState(testCase.slug) });
  const page = await context.newPage();
  await page.route(/^blob:/, route => route.continue());
  await installFakeEventSource(page);
  let enabled = false;
  let supported = true;
  let badFrame = true;
  await page.route("**/api/v1/diagnostics/tools", route => supported
    ? route.fulfill({ json: { screen_capture: true, log_export: true, enabled } })
    : route.fulfill({ status: 404 }));
  await page.route(/\/switch\/diagnostics\/turn_(on|off)$/i, route => {
    assert.strictEqual(route.request().method(), "POST");
    enabled = route.request().url().endsWith("turn_on");
    return route.fulfill({ status: 200 });
  });
  await page.route("**/display-test/frame", route => {
    assert(enabled, "capture must follow explicit enablement");
    return badFrame
      ? route.fulfill({ status: 503, contentType: "text/plain", body: "Wake the panel and try again." })
      : route.fulfill({
          contentType: "application/octet-stream",
          headers: { "X-Frame-Geometry": "2,1,90" },
          body: Buffer.from([0xf8, 0, 0, 0x1f]),
        });
  });
  const logText = "[I][test] Display is ready.\n";
  await page.route("**/api/v1/diagnostics/logs", route => {
    assert(enabled, "log export must follow explicit enablement");
    return route.fulfill({ contentType: "text/plain; charset=utf-8", body: logText });
  });

  try {
    const url = `http://espdesktop.test/${testCase.slug}?events=1#diagnostics`;
    await page.goto(url);
    const card = page.locator("#sp-diagnostics-card");
    const toggle = card.getByLabel("Enable Diagnostics");
    const capture = card.getByRole("button", { name: "Capture current frame" });
    const toggleTrack = card.locator(".sp-toggle-track");
    await toggleTrack.waitFor();
    assert.strictEqual(await toggle.isChecked(), false);
    assert.strictEqual(await capture.isVisible(), false);
    await toggleTrack.click();
    await card.getByText("Wake the panel and open the view you want to capture.").waitFor();
    await capture.click();
    await card.getByText("Wake the panel and try again.").waitFor();
    badFrame = false;
    await capture.click();
    const image = card.getByRole("img", { name: "Captured panel screen" });
    await card.getByText("1 × 2 pixels").waitFor();
    await page.waitForFunction(() => document.querySelector("#sp-diagnostics-card img")?.naturalWidth === 1);
    assert.deepStrictEqual(await image.evaluate(img => [img.naturalWidth, img.naturalHeight]), [1, 2]);

    const save = card.getByRole("link", { name: "Download capture" });
    assert.strictEqual(await save.getAttribute("href"), await image.getAttribute("src"));
    const [png] = await Promise.all([page.waitForEvent("download"), save.click()]);
    assert.strictEqual(png.suggestedFilename(), "espdesktop-screen.png");
    assert.strictEqual(fs.readFileSync(await png.path()).subarray(1, 4).toString(), "PNG");
    const [logs] = await Promise.all([
      page.waitForEvent("download"), card.getByRole("button", { name: "Export device logs" }).click(),
    ]);
    assert.strictEqual(logs.suggestedFilename(), "espdesktop-device-logs.txt");
    assert.strictEqual(fs.readFileSync(await logs.path(), "utf8"), logText);

    await toggleTrack.click();
    await capture.waitFor({ state: "hidden" });
    assert.strictEqual(enabled, false);
    assert.strictEqual(await image.isVisible(), false);

    supported = false;
    await page.reload();
    await card.getByText("Update the display firmware to use Diagnostics.").waitFor();
    assert.strictEqual(await toggleTrack.isVisible(), false);
    console.log("Display Diagnostics opt-in, PNG capture, log export, and firmware fallback passed.");
  } finally { await context.close(); }
}

async function assertImageLibrarySettings(browser, testCase) {
  const context = await browser.newContext({ viewport: testCase.viewport });
  const nativeState = nativeConfigState(testCase.slug);
  nativeState.document.buttons[1] = "light.kitchen;Kitchen;Auto;Auto;;;;;bg_image=library-image";
  let images = [{ id: "library-image", name: "Living room", size: 1024 }];
  let mode = "ready";
  let renameFails = false;
  let holdRename = false;
  let releaseRename;
  const requests = [];
  try {
    await installRoutes(context, testCase.slug, { nativeState });
    await context.route("**/api/card-images**", async route => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();
      requests.push(`${method} ${url.pathname}`);
      if (method === "GET") {
        if (mode === "error") { await route.fulfill({ status: 503, body: "offline" }); return; }
        await route.fulfill({ contentType: "application/json", body: JSON.stringify({
          available: mode !== "unavailable", requires_usb_flash: mode === "unavailable",
          reference_transactions: true, max_active_backgrounds: 9,
          images: mode === "unavailable" ? [] : images,
        }) });
      } else if (method === "POST" && url.pathname.endsWith("/rename")) {
        if (holdRename) await new Promise(resolve => { releaseRename = resolve; });
        if (renameFails) { await route.fulfill({ status: 503, body: 'Rename failed' }); return; }
        const image = images.find(image => url.pathname.includes('/' + image.id + '/'));
        image.name = new URLSearchParams(request.postData()).get("name");
        await route.fulfill({ contentType: "application/json", body: JSON.stringify(image) });
      } else if (method === "POST") {
        assert.strictEqual(request.headers()['content-type'], 'image/jpeg');
        assert(request.postDataBuffer().length > 0);
        const image = { id: "uploaded-image", name: "uploaded-image", size: request.postDataBuffer().length };
        images.push(image);
        await route.fulfill({ contentType: "application/json", body: JSON.stringify(image) });
      } else if (method === "DELETE") {
        const id = url.pathname.split('/').pop();
        images = images.filter(image => image.id !== id);
        nativeState.document.buttons[1] = nativeState.document.buttons[1].replace(`bg_image=${id}`, '');
        await route.fulfill({ contentType: "application/json", body: '{}' });
      } else throw new Error(`Unexpected image request: ${method} ${url.pathname}`);
    });
    await context.route("**/card-images/*.jpg", route => route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="navy"/></svg>',
    }));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await installFakeEventSource(page);
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await seedNativeDocument(page, nativeState);
    await page.getByRole('tab', { name: 'Screen', exact: true }).click();
    const library = page.locator('#sp-image-library');
    const placement = await library.evaluate(card => {
      let section = card.previousElementSibling;
      while (section && !section.classList.contains('sp-settings-status-header')) section = section.previousElementSibling;
      return { previous: card.previousElementSibling.querySelector('h3')?.textContent,
        section: section?.querySelector('.sp-settings-status-title')?.textContent };
    });
    assert.deepStrictEqual(placement, { previous: 'Clock Bar', section: 'Appearance' });
    assert.strictEqual(await page.locator('#sp-device #sp-image-library').count(), 0);
    await library.locator('.card-header').click();
    await library.getByRole('button', { name: 'Upload', exact: true }).waitFor({ state: 'visible' });
    let row = library.getByRole('group', { name: 'Living room', exact: true });
    const renameButton = row.getByRole('button', { name: 'Rename', exact: true });
    assert.strictEqual((await renameButton.textContent()).trim(), '', 'Rename is icon-only');
    assert.strictEqual(await renameButton.getAttribute('title'), 'Rename');
    assert.strictEqual(await renameButton.locator('.mdi-pencil').count(), 1);
    assert(await row.getByText('Used by 1 card', { exact: true }).isVisible());
    // Returning from Layout refreshes an already expanded library.
    await page.getByRole('tab', { name: 'Layout', exact: true }).click();
    images.push({ id: 'external-image', name: 'Added in Layout', size: 64 });
    await page.getByRole('tab', { name: 'Screen', exact: true }).click();
    await library.getByRole('group', { name: 'Added in Layout', exact: true }).waitFor();
    images = images.filter(image => image.id !== 'external-image');
    await page.getByRole('tab', { name: 'Layout', exact: true }).click();
    await page.getByRole('tab', { name: 'Screen', exact: true }).click();
    await library.getByRole('group', { name: 'Added in Layout', exact: true }).waitFor({ state: 'hidden' });

    await row.scrollIntoViewIfNeeded();
    await row.locator('img').evaluate(image => image.decode());
    const originalName = await row.locator('.sp-image-library-name').textContent();
    await row.locator('.sp-image-library-name').evaluate(el => { el.textContent = '00000000-1111-4222-8333-444444444444'; });
    const bounds = () => row.evaluate(el => {
      const rect = selector => {
        const { left, right, top, bottom } = el.querySelector(selector).getBoundingClientRect();
        return { left, right, top, bottom };
      };
      const { left, right } = el.getBoundingClientRect();
      return { left, right, info: rect('.sp-image-library-info'), actions: rect('.sp-image-library-actions'),
        overflow: document.documentElement.scrollWidth > window.innerWidth };
    });
    let layout = await bounds();
    assert(layout.actions.left >= layout.info.right, 'wide image rows place controls to the right of the details');
    assert(Math.abs((layout.info.top + layout.info.bottom) - (layout.actions.top + layout.actions.bottom)) < 2,
      'wide image rows vertically centre the controls');
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await row.scrollIntoViewIfNeeded();
      layout = await bounds();
      assert(layout.actions.top >= layout.info.bottom, 'narrow image rows wrap controls below the details');
      assert(layout.actions.left >= layout.left && layout.actions.right <= layout.right, 'wrapped controls remain inside the row');
      assert.strictEqual(layout.overflow, false, 'long image names do not cause horizontal page overflow');
    }
    await page.setViewportSize(testCase.viewport);
    await row.locator('.sp-image-library-name').evaluate((el, name) => { el.textContent = name; }, originalName);
    if (process.env.ESPDESKTOP_IMAGE_LIBRARY_SCREENSHOT) {
      await library.screenshot({ path: process.env.ESPDESKTOP_IMAGE_LIBRARY_SCREENSHOT, animations: 'disabled', style: '.sp-support-btn{visibility:hidden!important}' });
    }
    await row.getByRole('button', { name: 'Rename', exact: true }).click();
    const renameDialog = page.getByRole('dialog', { name: 'Rename image', exact: true });
    const nameInput = renameDialog.getByRole('textbox', { name: 'Image name', exact: true });
    const saveName = renameDialog.getByRole('button', { name: 'Save', exact: true });
    assert.strictEqual(await nameInput.inputValue(), 'Living room');
    assert(await nameInput.evaluate(el => document.activeElement === el && el.selectionStart === 0 && el.selectionEnd === el.value.length));
    assert(await saveName.isDisabled(), 'unchanged names cannot be saved');
    if (process.env.ESPDESKTOP_RENAME_MODAL_SCREENSHOT_DIR) {
      fs.mkdirSync(process.env.ESPDESKTOP_RENAME_MODAL_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: path.join(process.env.ESPDESKTOP_RENAME_MODAL_SCREENSHOT_DIR, 'wide.png'), animations: 'disabled' });
    }
    await nameInput.fill('   ');
    assert(await saveName.isDisabled(), 'blank names cannot be saved');
    await nameInput.fill('Cancelled name');
    await nameInput.press('Tab');
    assert(await renameDialog.getByRole('button', { name: 'Cancel', exact: true }).evaluate(el => document.activeElement === el));
    await page.keyboard.press('Shift+Tab');
    assert(await nameInput.evaluate(el => document.activeElement === el));
    await library.getByRole('button', { name: 'Upload', exact: true }).evaluate(el => el.focus());
    assert(await renameDialog.evaluate(el => el.matches(':modal') && el.contains(document.activeElement)), 'background controls are inert while the dialog is open');
    await renameDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await renameDialog.waitFor({ state: 'detached' });
    assert.strictEqual(requests.filter(request => request.endsWith('/rename')).length, 0, 'Cancel sends no rename');
    assert(await row.getByRole('button', { name: 'Rename', exact: true }).evaluate(el => document.activeElement === el));
    await row.getByRole('button', { name: 'Rename', exact: true }).click();
    await nameInput.fill('Escape name');
    await page.keyboard.press('Escape');
    await renameDialog.waitFor({ state: 'detached' });
    assert.strictEqual(requests.filter(request => request.endsWith('/rename')).length, 0, 'Escape sends no rename');
    await row.getByRole('button', { name: 'Rename', exact: true }).click();
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 700 });
      assert(await renameDialog.evaluate(el => {
        const rect = el.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight && el.scrollWidth <= el.clientWidth;
      }), 'rename modal fits narrow windows');
      if (process.env.ESPDESKTOP_RENAME_MODAL_SCREENSHOT_DIR) {
        await page.screenshot({ path: path.join(process.env.ESPDESKTOP_RENAME_MODAL_SCREENSHOT_DIR, `${width}.png`), animations: 'disabled' });
      }
    }
    await page.setViewportSize(testCase.viewport);
    await nameInput.fill('Kitchen picture');
    renameFails = true;
    await saveName.click();
    await renameDialog.getByRole('alert').waitFor({ state: 'visible' });
    assert.strictEqual(await nameInput.inputValue(), 'Kitchen picture', 'failed rename keeps the entered name');
    assert(await saveName.isEnabled(), 'failed rename can be retried');
    renameFails = false;
    holdRename = true;
    await nameInput.press('Enter');
    await page.waitForFunction(() => document.querySelector('dialog[aria-busy="true"]'));
    assert(await renameDialog.getByRole('button', { name: 'Cancel', exact: true }).isDisabled());
    await page.keyboard.press('Escape');
    assert(await renameDialog.isVisible(), 'in-flight rename stays open');
    const renameRequestCount = requests.filter(request => request.endsWith('/rename')).length;
    await nameInput.press('Enter');
    assert.strictEqual(requests.filter(request => request.endsWith('/rename')).length, renameRequestCount, 'duplicate submits do not send a second rename');
    await waitForNativeState(nativeState, () => typeof releaseRename === 'function', 'rename request started');
    releaseRename();
    holdRename = false;
    await renameDialog.waitFor({ state: 'detached' });
    row = library.getByRole('group', { name: 'Kitchen picture', exact: true });
    await row.waitFor({ state: 'visible' });
    assert(await row.getByRole('button', { name: 'Rename', exact: true }).evaluate(el => document.activeElement === el), 'save restores focus to the refreshed row');
    assert(nativeState.document.buttons[1].includes('bg_image=library-image'), 'renaming keeps the card reference stable');
    await library.locator('input[type="file"]').setInputFiles({
      name: 'test.png', mimeType: 'image/png', buffer: await page.screenshot(),
    });
    await library.getByRole('group', { name: 'uploaded-image', exact: true }).waitFor({ state: 'visible' });
    assert(nativeState.document.buttons[1].includes('bg_image=library-image'), 'library uploads do not reassign existing cards');
    await row.getByRole('button', { name: 'Delete image', exact: true }).waitFor({ state: 'visible' });
    page.once('dialog', dialog => dialog.dismiss());
    await row.getByRole('button', { name: 'Delete image', exact: true }).click();
    assert.strictEqual(requests.filter(request => request.startsWith('DELETE')).length, 0, 'cancel preserves the image');
    page.once('dialog', dialog => {
      assert(dialog.message().includes('1 card'));
      return dialog.accept();
    });
    await row.getByRole('button', { name: 'Delete image', exact: true }).click();
    await row.waitFor({ state: 'detached' });
    assert(!nativeState.document.buttons[1].includes('bg_image='), 'safe deletion clears saved card references');
    const uploaded = library.getByRole('group', { name: 'uploaded-image', exact: true });
    await uploaded.getByRole('button', { name: 'Delete image', exact: true }).waitFor({ state: 'visible' });
    page.once('dialog', dialog => dialog.accept());
    await uploaded.getByRole('button', { name: 'Delete image', exact: true }).click();
    await library.getByText('No images uploaded yet.', { exact: true }).waitFor({ state: 'visible' });
    await library.getByRole('button', { name: 'Upload', exact: true }).waitFor({ state: 'visible' });
    mode = 'error';
    await library.locator('.card-header').click();
    await library.locator('.card-header').click();
    await library.getByRole('button', { name: 'Retry', exact: true }).waitFor({ state: 'visible' });
    assert.strictEqual(await library.getByRole('button', { name: 'Upload', exact: true }).count(), 0);
    mode = 'ready';
    await library.getByRole('button', { name: 'Retry', exact: true }).click();
    await library.getByRole('button', { name: 'Upload', exact: true }).waitFor({ state: 'visible' });
    mode = 'unavailable';
    await library.locator('.card-header').click();
    await library.locator('.card-header').click();
    await library.getByRole('link', { name: 'Image setup guide', exact: true }).waitFor({ state: 'visible' });
    assert.strictEqual(await library.getByRole('button').count(), 0, 'unavailable storage hides management actions');
    assert.deepStrictEqual(errors, []);
    console.log('Image Library passed: Screen/Appearance placement, upload, rename, safe delete/cancel, empty state, retry and unavailable storage.');
  } finally { await context.close(); }
}

async function assertCardBackgroundTabs(browser, testCase) {
  const notepad = "windows." + createHash("sha256")
    .update("MICROSOFT.WINDOWSNOTEPAD_8WEKYB3D8BBWE!APP").digest("hex").slice(0, 32);
  for (const scenario of [
    { subpage: false, companion: false }, { subpage: true, companion: false },
    { subpage: false, companion: true }, { subpage: true, companion: true },
    { subpage: false, companion: true, windows: true }, { subpage: true, companion: true, windows: true },
  ]) {
    const { subpage, companion, windows } = scenario;
    const context = await browser.newContext({ viewport: testCase.viewport });
    const nativeState = nativeConfigState(testCase.slug);
    const fields = ["light.kitchen", "Kitchen", "Lightbulb", "Lightbulb", "", "", "", "",
      "bg_image=test-image,card_off_color=3F51B5"];
    if (companion) {
      fields[0] = windows ? notepad : "com.apple.finder";
      fields[1] = windows ? "Notepad" : "Finder";
      fields[2] = fields[3] = "Auto";
      fields[6] = "companion";
    }
    if (subpage) nativeState.document.subpages[3] = "B,1|" + fields.join(":");
    else nativeState.document.buttons[1] = fields.join(";");
    const saved = () => subpage ? nativeState.document.subpages[3] : nativeState.document.buttons[1];
    try {
      const connectorsStatus = windows ? { onboarding_complete: true, mac_companion: {
        available: true, configured: true, paired: true, connected: true, platform: "windows",
      } } : null;
      await installRoutes(context, testCase.slug, { nativeState, connectorsStatus });
      if (windows) await context.route("**/companion/actions",
        route => route.fulfill({ json: [{ id: notepad, label: "Notepad" }] }));
      await context.route("**/api/card-images", route => route.fulfill({ contentType: "application/json",
        body: JSON.stringify({ available: true, max_active_backgrounds: 9,
          images: [{ id: "test-image", name: "Living room", size: 4 }] }) }));
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await installFakeEventSource(page);
      await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
      await page.waitForSelector("#sp-app");
      await seedNativeDocument(page, nativeState);
      if (subpage) await page.locator('.sp-main [data-slot="3"] .sp-subpage-badge').click();
      const card = page.locator('.sp-main [data-slot="1"]');
      const colourMenu = page.locator('.sp-ctx-menu').getByRole("button", { name: "Card Colour", exact: true });
      const open = async () => {
        await card.click({ button: "right" });
        await page.locator(".sp-ctx-menu").getByText("Edit Card", { exact: true }).click();
        await page.getByRole("button", { name: "Background", exact: true }).click();
      };
      const tabs = page.getByRole("tablist", { name: "Card background", exact: true });
      const colour = tabs.getByRole("tab", { name: "Colour", exact: true });
      const image = tabs.getByRole("tab", { name: "Image", exact: true });
      const palette = page.locator('.sp-card-color-editor');
      const images = page.locator('.sp-card-bg-field');
      const reset = page.getByRole("button", { name: "Reset colours to defaults", exact: true });
      await card.click({ button: "right" });
      assert.strictEqual(await colourMenu.count(), 0, "image-backed cards hide the right-click colour picker");
      await page.keyboard.press("Escape");
      await open();
      assert.deepStrictEqual(await tabs.getByRole("tab").allTextContents(), ["Colour", "Image"]);
      assert.strictEqual(await image.getAttribute("aria-selected"), "true", "saved image opens its own tab");
      assert(await images.isVisible());
      assert.strictEqual(await images.getByRole("button", { name: "Rename", exact: true }).count(), 0);
      await images.getByRole("button", { name: "Upload", exact: true }).waitFor({ state: "visible" });
      assert(await images.getByRole("button", { name: "Delete image", exact: true }).isVisible());
      const colourOf = locator => locator.evaluate(element => getComputedStyle(element).backgroundColor);
      assert.strictEqual(await colourOf(images.getByRole("button", { name: "Upload", exact: true })),
        await colourOf(page.getByRole("button", { name: "Save", exact: true })), "Upload uses the primary button colour");
      assert.strictEqual(await colourOf(images.getByRole("button", { name: "Delete image", exact: true })),
        await colourOf(page.locator('.sp-btn-row--save .sp-delete-btn')), "image deletion uses the secondary button colour");
      assert.strictEqual(await palette.isVisible(), false);
      assert.strictEqual(await reset.isVisible(), false);
      await colour.click();
      assert(await palette.isVisible());
      assert(await reset.isVisible());
      assert.strictEqual(await images.isVisible(), false);
      assert(saved().includes("test-image"), "switching tabs only changes the editor draft");
      await page.getByRole("button", { name: "Close settings", exact: true }).click();
      await open();
      assert.strictEqual(await image.getAttribute("aria-selected"), "true", "cancel preserves the image assignment");
      await colour.click();
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await page.waitForSelector('.sp-settings-overlay.sp-visible', { state: "hidden" });
      await waitForNativeState(nativeState, () => !saved().includes("test-image"), "Colour removes only the saved image assignment");
      assert(saved().includes("3F51B5"), "the existing colour survives switching modes");
      await card.click({ button: "right" });
      assert(await colourMenu.isVisible(), "solid backgrounds retain the right-click colour picker");
      await page.keyboard.press("Escape");
      await open();
      assert.strictEqual(await colour.getAttribute("aria-selected"), "true");
      if (!subpage && process.env.ESPDESKTOP_BACKGROUND_SCREENSHOT_DIR) {
        fs.mkdirSync(process.env.ESPDESKTOP_BACKGROUND_SCREENSHOT_DIR, { recursive: true });
        await page.locator('.sp-settings-modal').screenshot({ animations: "disabled", path: path.join(process.env.ESPDESKTOP_BACKGROUND_SCREENSHOT_DIR, "colour.png") });
      }
      await image.click();
      assert.strictEqual(await palette.isVisible(), false);
      assert.strictEqual(await reset.isVisible(), false);
      assert.strictEqual(await images.getByRole("button", { name: "Delete image", exact: true }).count(), 0,
        "the delete action is hidden when no image is selected");
      assert.deepStrictEqual(await images.getByRole("button").allTextContents(), ["Upload"]);
      await images.getByRole("combobox").selectOption("test-image");
      if (!subpage && process.env.ESPDESKTOP_BACKGROUND_SCREENSHOT_DIR) {
        await page.locator('.sp-settings-modal').screenshot({ animations: "disabled", path: path.join(process.env.ESPDESKTOP_BACKGROUND_SCREENSHOT_DIR, "image.png") });
      }
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await page.waitForSelector('.sp-settings-overlay.sp-visible', { state: "hidden" });
      await waitForNativeState(nativeState, () => saved().includes("test-image"), "image selection survives saving");
      await card.click({ button: "right" });
      assert.strictEqual(await colourMenu.count(), 0);
      await page.keyboard.press("Escape");
      await open();
      await image.focus();
      await page.keyboard.press("Home");
      assert.strictEqual(await colour.getAttribute("aria-selected"), "true", "tabs support keyboard selection");
      assert(await palette.isVisible());
      await page.getByRole("button", { name: "Close settings", exact: true }).click();
      assert.deepStrictEqual(errors, [], "background tabs have no browser errors");
    } finally { await context.close(); }
  }
  console.log("Background tabs passed: Colour/Image visibility, draft cancellation, persistence, keyboard navigation and context menus on home and subpages.");
}

async function assertAllImageCardText(browser, testCase) {
  const inventory = JSON.parse(fs.readFileSync(path.join(ROOT, 'common/config/card_runtime_inventory.json'), 'utf8'));
  const { cardBackgroundSupported } = loadTypeScriptModule(path.join(ROOT, 'src/webserver/application/config_option_core.ts'));
  const cases = Object.entries(inventory.types).flatMap(([type, spec]) => spec.modes.map(mode =>
    ({ name: `${type || 'toggle'}/${mode.name}`, config: { type, ...mode.config } })))
    .concat([
      { name: 'companion/app', config: { type: 'companion', entity: 'com.apple.finder', label: 'Finder' } },
      { name: 'companion/windows-app', config: { type: 'companion', entity: 'windows.abc123', label: 'Notepad' } },
      { name: 'companion/statistics', config: { type: 'companion', entity: 'stat.cpu', label: 'CPU', unit: '%' } },
      { name: 'companion/shortcut', config: { type: 'companion', entity: 'shortcut.test', label: 'Shortcut' } },
    ])
    .filter(item => cardBackgroundSupported(item.config));
  const context = await browser.newContext({ viewport: testCase.viewport });
  const nativeState = nativeConfigState(testCase.slug);
  const fields = ['entity', 'label', 'icon', 'icon_on', 'sensor', 'unit', 'type', 'precision', 'options'];
  try {
    await installRoutes(context, testCase.slug, { nativeState });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await installFakeEventSource(page);
    for (let start = 0; start < cases.length; start += 4) {
      const batch = cases.slice(start, start + 4);
      nativeState.document.buttons = {};
      nativeState.document.settings.button_order = '1,2,3,4,5,6,7,8';
      batch.forEach((item, index) => {
        for (const image of [true, false]) {
          const config = { label: 'Example', icon: 'Auto', icon_on: 'Auto', ...item.config };
          config.options = [config.options, 'card_off_color=FFFFFF', image ? 'bg_image=test-image' : ''].filter(Boolean).join(',');
          nativeState.document.buttons[index * 2 + (image ? 1 : 2)] = fields.map(key => config[key] || '').join(';');
        }
      });
      await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
      await page.waitForFunction(() => window.__eventSources?.length > 0);
      await seedNativeDocument(page, nativeState);
      for (const [index, item] of batch.entries()) {
        for (const image of [true, false]) {
          const card = page.locator(`.sp-main [data-slot="${index * 2 + (image ? 1 : 2)}"]`);
          assert.strictEqual(await card.count(), 1, item.name + ' renders a card');
          assert.strictEqual(await card.evaluate(el => el.classList.contains('sp-btn-has-bg')), image, item.name);
          const styles = await card.locator('.sp-btn-icon,.sp-btn-label,.sp-sensor-badge,.sp-subpage-badge,.sp-sensor-preview,.sp-sensor-value,.sp-sensor-unit,.sp-weather-day>span,.sp-weather-wind-speed,.sp-rainfall-value,.sp-media-now-title,.sp-media-now-artist').evaluateAll(nodes =>
            nodes.filter(el => el.getClientRects().length).map(el => {
              const css = getComputedStyle(el);
              return { className: el.className, color: css.color, opacity: css.opacity, shadow: css.textShadow };
            }).filter(style => style.opacity !== '0'));
          for (const style of styles) {
            if (image) {
              assert.strictEqual(style.color, 'rgb(255, 255, 255)', item.name + ' ' + style.className);
              assert.strictEqual(style.opacity, '1', item.name + ' ' + style.className);
              assert.notStrictEqual(style.shadow, 'none', item.name + ' ' + style.className);
            } else assert.strictEqual(style.shadow, style.className.includes('sp-subpage-badge')
              ? 'rgba(0, 0, 0, 0.9) 0px 1px 3px, rgba(0, 0, 0, 0.65) 0px 0px 2px' : 'none',
              item.name + ' preserves solid-card styling, including the existing subpage chevron shadow');
          }
        }
      }
    }
    assert.deepStrictEqual(errors, []);
    console.log(`All image card text passed: ${cases.length} inventory modes, including paired solid-background controls.`);
  } finally { await context.close(); }
}

async function assertForecastImageText(browser, testCase) {
  const context = await browser.newContext({ viewport: testCase.viewport });
  const nativeState = nativeConfigState(testCase.slug);
  for (let slot = 1; slot <= 4; slot++) {
    nativeState.document.buttons[slot] = 'weather.home;;Auto;Auto;;;weather;' +
      (slot <= 2 ? 'today' : 'daily') + ';' + (slot % 2 ? 'bg_image=test-image' : '');
  }
  try {
    await installRoutes(context, testCase.slug, { nativeState });
    const page = await context.newPage();
    await installFakeEventSource(page);
    await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`);
    await page.waitForFunction(() => window.__eventSources?.length > 0);
    await seedNativeDocument(page, nativeState);
    for (let slot = 1; slot <= 4; slot++) {
      const card = page.locator(`.sp-main [data-slot="${slot}"].sp-weather-daily-card`);
      const image = slot % 2 === 1;
      assert.strictEqual(await card.evaluate(el => el.classList.contains('sp-btn-has-bg')), image);
      const style = await card.locator('.sp-weather-day').first().evaluate(day => {
        const temperature = getComputedStyle(day.querySelector('.sp-weather-temperature-high'));
        const date = getComputedStyle(day.children[1]);
        return { opacity: temperature.opacity, color: temperature.color,
          dateColor: date.color, shadow: date.textShadow, temperatureShadow: temperature.textShadow };
      });
      assert.strictEqual(style.opacity, image ? '1' : '0.7');
      if (image) {
        assert.strictEqual(style.color, 'rgb(255, 255, 255)');
        assert.strictEqual(style.dateColor, style.color);
        assert.notStrictEqual(style.shadow, 'none');
        assert.strictEqual(style.temperatureShadow, style.shadow);
      } else assert.strictEqual(style.shadow, 'none');
    }
    console.log('Forecast image text passed: solid temperature opacity and shadows on both lines, with muted solid-card text preserved.');
  } finally { await context.close(); }
}

(async function main() {
  const browser = await (process.env.ESPDESKTOP_BROWSER_ENGINE === "webkit" ? webkit : chromium).launch();
  const acceptanceOnly = process.env.ESPDESKTOP_BROWSER_ACCEPTANCE_ONLY === "1";
  try {
    if (process.env.ESPDESKTOP_LAYOUT_MCP_ONLY === "1") {
      await assertLayoutMcp(browser, ACTIVE_CASES[0], process.env.ESPDESKTOP_LAYOUT_MCP_V2 === "1");
      return;
    }
    if (process.env.ESPDESKTOP_DIAGNOSTICS_ONLY === "1") {
      await assertDisplayDiagnostics(browser, ACTIVE_CASES[0]);
      return;
    }
    if (process.env.ESPDESKTOP_FIRMWARE_FEEDBACK_ONLY === "1") {
      await assertHostedCompatibility(browser);
      await assertFirmwareRetryFeedback(browser);
      console.log("Firmware installation feedback checks passed.");
      return;
    }
    if (process.env.ESPDESKTOP_IMAGE_CARD_TEXT_ONLY === "1") {
      const testCase = CASES.find(item => item.slug === "guition-esp32-s3-4848s040");
      await assertAllImageCardText(browser, testCase);
      await assertForecastImageText(browser, testCase);
      return;
    }
    if (process.env.ESPDESKTOP_IMAGE_LIBRARY_ONLY === "1" || process.env.ESPDESKTOP_BACKGROUND_ONLY === "1") {
      await assertImageLibrarySettings(browser, ACTIVE_CASES[0]);
      if (process.env.ESPDESKTOP_BACKGROUND_ONLY === "1") await assertCardBackgroundTabs(browser, ACTIVE_CASES[0]);
      return;
    }
    if (process.env.ESPDESKTOP_COMPANION_SLEEP_ONLY === "1") {
      for (const testCase of ACTIVE_CASES) await assertCompanionScreenSleep(browser, testCase);
      console.log(`Companion screen sleep browser checks passed for ${ACTIVE_CASES.length} layouts.`);
      return;
    }
    if (process.env.ESPDESKTOP_APP_SUBPAGE_OPENING_ONLY === "1") {
      await assertAppSubpageOpeningPreference(browser);
      return;
    }
    if (process.env.ESPDESKTOP_KEYBOARD_DELETE_ONLY === "1") {
      for (const testCase of ACTIVE_CASES) {
        await assertKeyboardCardDeletion(browser, testCase);
        await assertDuplicateSelectedCards(browser, testCase);
      }
      console.log(`Keyboard card deletion and multi-card duplication passed for ${ACTIVE_CASES.length} layouts, native and legacy saves.`);
      return;
    }
    if (process.env.ESPDESKTOP_CONTEXT_COLOUR_ONLY === "1") {
      for (const testCase of ACTIVE_CASES) await assertContextColourPicker(browser, testCase);
      console.log(`Drag selection and context colour checks passed for ${ACTIVE_CASES.length} layouts, native and legacy saves.`);
      return;
    }
    if (process.env.ESPDESKTOP_NAMING_ONLY === "1") {
      await assertPageTitleEvents(browser);
      await assertNamingOfflineBackups(browser);
      await assertPanelNaming(browser);
      console.log("Panel naming browser checks passed.");
      return;
    }
    if (process.env.ESPDESKTOP_CARD_REORDER_ONLY === "1") {
      await assertReorderAfterDelete(browser);
      return;
    }
    if (process.env.ESPDESKTOP_LIVE_FINDER_ONLY === "1") {
      await assertFileFolderCardPicker(browser);
      await assertLiveFinderPreview(browser);
      return;
    }
    if (process.env.ESPDESKTOP_OBS_STUDIO_CONTROL_ONLY === "1") {
      await assertStudioControlPage(browser);
      return;
    }
    if (process.env.ESPDESKTOP_OBS_LAYOUT_ONLY === "1") {
      await assertSavedOBSLayout(browser);
      return;
    }
    if (process.env.ESPDESKTOP_FIRST_RUN_ONLY === "1") {
      const firstRunCases = ACTIVE_CASES.filter(item => item.companionSupported);
      assert(firstRunCases.length > 0, "The first-run wizard needs a Mac Companion profile");
      for (const testCase of firstRunCases) {
        await assertFirstRunSetup(browser, testCase);
      }
      return;
    }
    if (process.env.ESPDESKTOP_APPLE_SHORTCUT_ONLY === "1") {
      await assertAppleShortcutCard(browser);
      await assertAppleShortcutSubpage(browser);
      await assertAppleShortcutSubpage(browser, true);
      return;
    }
    if (process.env.ESPDESKTOP_WINDOW_MANAGEMENT_ONLY === "1") {
      await assertWindowManagementCard(browser);
      return;
    }
    if (process.env.ESPDESKTOP_OBS_ONLY === "1") {
      await assertOBSAppCard(browser);
      await assertOBSSceneCard(browser);
      return;
    }
    if (process.env.ESPDESKTOP_APP_VOLUME_ONLY === "1") {
      await assertAppVolumeCard(browser);
      return;
    }
    if (process.env.ESPDESKTOP_MAC_LOCK_ONLY === "1") {
      await assertMacLockCard(browser);
      return;
    }
    if (process.env.ESPDESKTOP_ACTIVE_COLOUR_ONLY === "1") {
      const testCase = ACTIVE_CASES.find(item => item.slug === "guition-esp32-s3-4848s040") || ACTIVE_CASES[0];
      const context = await browser.newContext({ viewport: testCase.viewport });
      await installRoutes(context, testCase.slug);
      const page = await context.newPage();
      const posts = [];
      page.on("request", request => {
        if (request.method() === "POST") posts.push(postRecord(request.url()));
      });
      await installFakeEventSource(page);
      try {
        await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
        await page.waitForSelector("#sp-app");
        await page.waitForFunction(() => window.__eventSources?.length > 0);
        await page.evaluate(events => window.__seedEspState(events), [
          ...seededEvents(),
          { id: "text-button_order", state: "1" },
          { id: "text-button_1_config", state: COPY_SHORTCUT },
        ]);
        await page.waitForSelector(".sp-main > .sp-btn");
        await assertCardActiveColourControls(page, posts, testCase.name);
        await assertSliderActiveColours(page, testCase.name);
      } finally { await context.close(); }
      console.log("Card active colour browser checks passed.");
      return;
    }
    if (process.env.ESPDESKTOP_CARD_TRANSFER_ONLY === "1") {
      for (const testCase of ACTIVE_CASES) await runCase(browser, testCase);
      return;
    }
    if (process.env.ESPDESKTOP_GLOBAL_ICON_SIZE_ONLY === "1" || process.env.ESPDESKTOP_INITIAL_ICON_SIZE_ONLY === "1") {
      for (const testCase of ACTIVE_CASES) await assertFixedAppIconControls(browser, testCase);
      console.log("Large app icons and missing size controls passed for native and legacy configurations.");
      return;
    }
    if (process.env.ESPDESKTOP_STANDARD_ICON_SIZES_ONLY === "1") {
      for (const testCase of ACTIVE_CASES) await assertStandardIconSizes(browser, testCase);
      console.log("Fixed non-app icon layouts and missing size controls passed for native and legacy configurations.");
      return;
    }
    if (process.env.ESPDESKTOP_CONTEXT_ICON_SIZE_ONLY === "1") {
      for (const testCase of ACTIVE_CASES) await assertAutomaticAppIcons(browser, testCase);
      console.log("Large app icon artwork and chevrons passed for native and legacy configurations.");
      return;
    }
    await assertOBSAppCard(browser);
    await assertOBSSceneCard(browser);
    await assertSavedOBSLayout(browser);
    await assertStudioControlPage(browser);
    await assertAppleShortcutCard(browser);
    await assertAppleShortcutSubpage(browser);
    await assertAppleShortcutSubpage(browser, true);
    await assertFileFolderCardPicker(browser);
    await assertRetiredCardRemoval(browser);
    await assertWindowManagementCard(browser);
    if (process.env.ESPDESKTOP_RETIRED_CARDS_ONLY === "1") return;
    await assertMacLockCard(browser);
    await assertAppVolumeCard(browser);
    if (process.env.ESPDESKTOP_RETIRED_SETTINGS_ONLY === "1") {
      for (const testCase of ACTIVE_CASES) await assertRetiredSettingsStayUnavailable(browser, testCase);
      await assertNamingOfflineBackups(browser);
      console.log(`Retired HA settings and backup export checks passed for ${ACTIVE_CASES.length} layouts.`);
      return;
    }
    if (process.env.ESPDESKTOP_COMPANION_SHORTCUTS_ONLY === "1") {
      const testCase = CASES.find(item => item.slug === "guition-esp32-s3-4848s040");
      await assertCompanionURLOpenBehavior(browser, testCase);
      await assertCompanionShortcutSettings(browser, testCase);
      await assertAppSubpageCapacity(browser, testCase);
      await assertDictationCard(browser, testCase);
      await assertShortcutIconSettings(browser, testCase);
      await assertShortcutCatalogSettings(browser, testCase);
      await assertWindowsShortcutSettings(browser, testCase);
      await assertOnDemandShortcutSettings(browser, testCase);
      await assertCompanionStorageSettings(browser, testCase);
      console.log("Companion shortcut, capacity, catalogue and storage browser checks passed.");
      return;
    }
    if (process.env.ESPDESKTOP_NESTED_COMPANION_ONLY === "1") {
      await assertNestedCompanionPages(browser);
      await assertLiveFinderPreview(browser);
      await assertAppShortcutPreview(browser);
      return;
    }
    if (process.env.ESPDESKTOP_SUBPAGE_TITLE_SETTING_ONLY === "1") {
      for (const testCase of ACTIVE_CASES) await assertSubpageTitleBarSetting(browser, testCase);
      return;
    }
    if (process.env.ESPDESKTOP_SUBPAGE_CLOCK_BAR_ONLY === "1") {
      for (const testCase of ACTIVE_CASES) await assertSubpageClockBar(browser, testCase);
      return;
    }
    if (process.env.ESPDESKTOP_CONNECTOR_LAYOUT_ONLY === "1") {
      await assertHomeAssistantConnectorLayout(browser);
      console.log("System connector layout and pairing link browser checks passed.");
      return;
    }
    await assertImageLibrarySettings(browser, ACTIVE_CASES[0]);
    await assertCardBackgroundTabs(browser, ACTIVE_CASES[0]);
    if (process.env.ESPDESKTOP_APP_SUBPAGE_CAPACITY_ONLY === "1") {
      for (const testCase of ACTIVE_CASES) await assertAppSubpageCapacity(browser, testCase);
      console.log("App subpage free-slot selection and persistence checks passed.");
      return;
    }
    if (process.env.ESPDESKTOP_COLOURS_ONLY === "1") {
      await assertColourSwatches(browser);
      console.log("Card and Appearance colour swatch browser checks passed.");
      return;
    }
    await assertWindSensorEditor(browser);
    if (process.env.ESPDESKTOP_WIND_ONLY === "1") return;
    if (process.env.ESPDESKTOP_RAINFALL_ONLY === "1") { await assertRainfallEditor(browser); return; }
    if (process.env.ESPDESKTOP_SUBPAGE_BACK_ONLY === "1" || process.env.ESPDESKTOP_CARD_NAMES_ONLY === "1") {
      for (const testCase of ACTIVE_CASES) {
        const nativeState = nativeConfigState(testCase.slug);
        const context = await browser.newContext({ viewport: testCase.viewport });
        await installRoutes(context, testCase.slug, { nativeState });
        const page = await context.newPage();
        await installFakeEventSource(page);
        try {
          await page.goto(`http://espdesktop.test/${testCase.slug}?events=1`, { waitUntil: "domcontentloaded" });
          await page.waitForSelector("#sp-app");
          await seedNativeDocument(page, nativeState);
          if (process.env.ESPDESKTOP_CARD_NAMES_ONLY === "1") await assertInlineCardNames(page, nativeState, testCase.name);
          else await assertSubpageBackCard(page, testCase.name, nativeState);
        } finally { await context.close(); }
      }
      console.log(`Card title browser checks passed for ${ACTIVE_CASES.length} layouts.`);
      return;
    }
    if (process.env.ESPDESKTOP_OUTLINES_ONLY === "1") {
      for (const testCase of ACTIVE_CASES) await assertPreviewOutlines(browser, testCase, true);
      console.log(`Preview outline pixel checks passed for ${ACTIVE_CASES.length} generated layouts.`);
      return;
    }
    for (const testCase of ACTIVE_CASES) {
      await assertFixedCardCorners(browser, testCase);
      await assertContinuousPreview(browser, testCase);
      await assertPreviewOutlines(browser, testCase);
    }
    if (process.env.ESPDESKTOP_CORNERS_ONLY === "1") { console.log(`Continuous preview checks passed for ${ACTIVE_CASES.length} generated layouts.`); return; }
    await assertLayoutMcp(browser, ACTIVE_CASES[0]);
    await assertDisplayDiagnostics(browser, ACTIVE_CASES[0]);
    await assertScreensaverPinRemoval(browser);
    if (process.env.ESPDESKTOP_PIN_ONLY === "1") { console.log("PIN removal and legacy backup restore browser checks passed."); return; }

    await assertRainfallEditor(browser);
    await assertWeatherWidthScaling(browser);
    await assertS3ForecastEditorLayout(browser);
    if (process.env.ESPDESKTOP_RESET_ONLY === "1") {
      await assertResetControls(browser);
      console.log("Factory reset confirmation browser checks passed.");
      return;
    }
    if (process.env.ESPDESKTOP_CONNECTOR_STATUS_ONLY === "1") {
      const testCase = CASES.find((candidate) => candidate.slug === "guition-esp32-s3-4848s040");
      assert(testCase, "4-inch S3 browser profile is available");
      await assertCompanionOnlyCardPicker(browser, testCase);
      console.log("Home Assistant connection transition browser checks passed.");
      return;
    }
    if (process.env.ESPDESKTOP_HA_VISIBILITY_ONLY === "1") {
      const testCase = CASES.find(item => item.slug === "guition-esp32-s3-4848s040");
      await assertCompanionOnlyCardPicker(browser, testCase);
      console.log("Home Assistant visibility browser checks passed.");
      return;
    }
    await assertReorderAfterDelete(browser);
    await assertNestedCompanionPages(browser);
    await assertLiveFinderPreview(browser);
    await assertAppShortcutPreview(browser);
    for (const testCase of ACTIVE_CASES.filter(item => item.companionSupported)) {
      await assertFirstRunSetup(browser, testCase);
    }
    await assertAppSubpageOpeningPreference(browser);
    await assertEditorRefresh(browser);
    if (process.env.ESPDESKTOP_EDITOR_REFRESH_ONLY === "1") { console.log("Editor refresh browser checks passed."); return; }
    await assertHomeAssistantConnectorLayout(browser);
    await assertNamingOfflineBackups(browser);
    await assertPanelNaming(browser);
    if (!acceptanceOnly) {
      await assertPageTitleEvents(browser);
      await assertRotationStartupOrdering(browser);
    }
    await assertHostedCompatibility(browser);
    await assertFirmwareRetryFeedback(browser);
    await assertResetControls(browser);
    for (const testCase of ACTIVE_CASES) {
      console.log(`Checking browser journeys: ${testCase.name}`);
      await assertCompanionScreenSleep(browser, testCase);
      if (!acceptanceOnly) {
        await runCase(browser, testCase);
      }
      await assertNativeProfileJourney(browser, testCase);
      await assertStandardIconSizes(browser, testCase);
      await assertFixedAppIconControls(browser, testCase);
      await assertCompanionURLOpenBehavior(browser, testCase);
      await assertCompanionShortcutSettings(browser, testCase);
      await assertAppSubpageCapacity(browser, testCase);
      await assertDictationCard(browser, testCase);
      await assertShortcutIconSettings(browser, testCase);
      await assertShortcutCatalogSettings(browser, testCase);
      await assertWindowsShortcutSettings(browser, testCase);
      await assertOnDemandShortcutSettings(browser, testCase);
      await assertCompanionStorageSettings(browser, testCase);
      await assertCompanionOnlyCardPicker(browser, testCase);
      await assertLegacyProfileFallback(browser, testCase);
      if (testCase.exerciseInteractions) await assertLegacyRestoreVerificationFailure(browser, testCase);
      await assertOfflineProfileFallback(browser, testCase);
      if (!acceptanceOnly) await assertMobileDeviceViewport(browser, testCase);
    }
  } finally {
    await browser.close();
  }
  console.log(
    `Browser web smoke checks passed for ${ACTIVE_CASES.length} generated layouts.`,
  );
})().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});
