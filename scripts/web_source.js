#!/usr/bin/env node
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const childProcess = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const outputDirectories = new Map();

function freshWebOutputDir(options = {}) {
  const testHooks = options.testHooks !== false;
  const key = testHooks ? "test" : "production";
  if (outputDirectories.has(key)) return outputDirectories.get(key);
  const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), `espdesktop-web-${key}-`));
  const args = [path.join(ROOT, "scripts", "build.py"), "www", "--temporary-output", outputDir];
  if (testHooks) args.push("--test-hooks");
  const env = { ...process.env };
  delete env.ESPDESKTOP_LEGACY_WEB_MANIFEST;
  const result = childProcess.spawnSync(process.platform === "win32" ? "python" : "python3", args, { cwd: ROOT, encoding: "utf8", env });
  if (result.status !== 0) {
    fs.rmSync(outputDir, { recursive: true, force: true });
    throw new Error(result.stderr || result.stdout || "Fresh web bundle build failed");
  }
  outputDirectories.set(key, outputDir);
  process.once("exit", () => fs.rmSync(outputDir, { recursive: true, force: true }));
  return outputDir;
}

function loadBuiltWebSource() {
  const outputDir = freshWebOutputDir();
  const manifest = JSON.parse(fs.readFileSync(path.join(outputDir, "web-assets.json"), "utf8"));
  return fs.readFileSync(path.join(outputDir, manifest.bundles[0].path), "utf8");
}

module.exports = { freshWebOutputDir, loadBuiltWebSource };
