// Check the exact flashing dependency resolved from ESP Web Tools. No USB writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { hash } = require('node:crypto');
const path = require('node:path');
const { createRequire } = require('node:module');
const { buildSync } = require('esbuild');

const root = path.resolve(__dirname, '..');
const installerRequire = createRequire(require.resolve('esp-web-tools'));
const p4Path = installerRequire.resolve('esptool-js/lib/targets/esp32p4.js');
const compiled = buildSync({ entryPoints: [p4Path], bundle: true, platform: 'node', format: 'cjs', write: false });
const loaded = { exports: {} };
new Function('module', 'exports', 'require', compiled.outputFiles[0].text)(loaded, loaded.exports, require);
const { ESP32P4ROM } = loaded.exports;

async function checkFlashPower(revision, romPowered = false) {
  const chip = new ESP32P4ROM();
  chip.getChipRevision = async () => revision;
  chip.usesUsbOtg = async () => false;
  chip.disableWatchdogs = async () => {};
  const registers = new Map([
    [chip.EFUSE_RD_REPEAT_DATA1_REG, romPowered ? chip.EFUSE_DOWNLOAD_MODE_XPD_ON_MASK : 0],
    [chip.PMU_DATE_REG, 0x103],
  ]);
  const writes = [];
  await chip.postConnect({
    usesUsbOtg: async () => false,
    IS_STUB: false,
    secureDownloadMode: false,
    readReg: async address => registers.get(address) || 0,
    writeReg: async (address, value) => { writes.push([address, value]); registers.set(address, value); },
  });
  if (revision < 301) {
    assert.equal(writes.length, 0, 'Older P4 chips must not use the new flash power sequence');
  } else if (romPowered) {
    assert.deepEqual(writes, [[chip.PMU_DATE_REG, 0x100]], 'ECO7 must release ROM flash force-on without powering up twice');
  } else {
    assert(writes.some(([address, value]) => address === chip.LP_SYSTEM_REG_ANA_XPD_PAD_GROUP_REG && value === 1),
      `P4 revision ${revision}: postConnect must power on flash before attachment (esptool-js#268)`);
  }
}

async function checkBrowser() {
  const { chromium } = require('playwright');
  const { createServer } = require('node:http');
  const dist = path.join(root, 'docs/.vitepress/dist');
  const server = createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const relative = pathname.slice(1) || 'index.html';
    let file = path.resolve(dist, relative);
    if (!file.startsWith(dist + path.sep)) { response.writeHead(404).end(); return; }
    if (!path.extname(file)) file += '.html';
    if (!fs.existsSync(file)) { response.writeHead(404).end(); return; }
    response.setHeader('Content-Type', ({
      '.html': 'text/html',
      '.js': 'text/javascript',
      '.css': 'text/css',
      '.json': 'application/json',
      '.svg': 'image/svg+xml',
      '.jpg': 'image/jpeg',
      '.png': 'image/png',
    })[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(response);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage();
    page.setDefaultTimeout(15_000);
    const errors = [];
    const externalScripts = [];
    const manifests = [];
    const demoRequests = [];
    const s3Manifest = '/firmware/guition-esp32-s3-4848s040/manifest.json';
    page.on('pageerror', error => errors.push(`${page.url()}: ${error.stack}`));
    await page.route('**/*', route => {
      const request = route.request();
      if (!request.url().startsWith(base)) {
        if (request.resourceType() === 'script') externalScripts.push(request.url());
        return route.abort();
      }
      if (request.url().includes('/firmware/')) {
        manifests.push(request.url());
        return route.fulfill({ json: { name: 'EspDesktop', version: 'test', builds: [] } });
      }
      // Website demos must work even when the release editor is unavailable.
      if (request.url().startsWith(`${base}/editor/`)) demoRequests.push(request.url());
      if (new URL(request.url()).pathname.startsWith('/webserver/')) return route.abort();
      return route.continue();
    });
    await page.addInitScript(() => {
      // A cancelled port selection loads the real dialog without touching hardware.
      Object.defineProperty(navigator, 'serial', { value: { requestPort: async () => {
        throw new DOMException('Port selection canceled', 'NotFoundError');
      } } });
    });
    async function assertSupportedInstaller(expected) {
      await page.waitForFunction(() => !!customElements.get('esp-web-install-button'));
      const install = page.locator('esp-web-install-button');
      await install.waitFor();
      assert.equal(await install.count(), 1);
      assert.equal(await install.getAttribute('manifest'), expected);
      assert.equal(await page.locator('.esp-install-selector').count(), 0);
      await install.locator('button[slot="activate"]').click();
      const canceled = page.locator('ewt-no-port-picked-dialog');
      await canceled.getByText('No port selected', { exact: true }).waitFor({ state: 'visible' });
      await canceled.getByText('Cancel', { exact: true }).click();
      await canceled.waitFor({ state: 'detached' });
    }
    async function assertSetupLayout() {
      const steps = page.locator('.display-setup-step');
      assert.equal(await steps.count(), 4);
      assert.equal(await steps.locator('img').count(), 4);
      for (const width of [320, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
          `Display setup must fit a ${width}px viewport`);
      }
      for (const step of await steps.all()) {
        const copy = await step.locator('.display-setup-copy').boundingBox();
        const photo = await step.locator('img').boundingBox();
        assert(copy.x + copy.width <= photo.x, 'Desktop setup images must appear to the right of the instructions');
      }
      await page.setViewportSize({ width: 390, height: 844 });
      for (const step of await steps.all()) {
        const copy = await step.locator('.display-setup-copy').boundingBox();
        const photo = await step.locator('img').boundingBox();
        assert(copy.y + copy.height <= photo.y, 'Phone setup images must appear below the instructions');
      }
      await page.setViewportSize({ width: 1440, height: 900 });
    }
    const launcherApps = ['Finder', 'Safari', 'Calendar', 'Mail', 'Slack', 'Notes', 'Athena', 'ChatGPT', 'Claude'];
    async function checkLauncher(scope, touchscreen = false) {
      const grid = scope.locator('.sp-main[aria-disabled="false"]');
      await grid.waitFor();
      await scope.locator('.sp-topbar').waitFor({ state: 'hidden' });
      const apps = touchscreen ? launcherApps : launcherApps.slice(0, 8);
      await grid.locator(`[data-slot="${apps.length}"]`).waitFor();
      assert.equal(await grid.locator('[data-slot]').count(), apps.length);
      return Promise.all(apps.map(async (name, index) => {
        const tile = grid.locator(`[data-slot="${index + 1}"]`);
        if (touchscreen) assert.equal(await tile.getAttribute('aria-label'), name);
        const artwork = tile.locator('img.sp-companion-app-icon');
        await artwork.waitFor();
        assert.equal(await tile.getAttribute('data-icon-size'), 'large');
        assert.equal(await tile.locator('.sp-btn-label:visible').count(), 0, `${name} should show only its icon`);
        const src = await artwork.evaluate(async image => {
          await image.decode();
          return image.src;
        });
        return hash('sha256', src);
      }));
    }
    let touchscreenIcons;
    const home = `${base}/`;
    const heroActions = page.locator('.homepage-hero .homepage-action');
    const setup = heroActions.getByRole('link', { name: 'See what you need', exact: true });
    const tryDemo = heroActions.getByRole('link', { name: 'Try the demo', exact: true });
    const demoSelector = '.homepage-demo iframe';
    const demo = page.locator(demoSelector);
    const demoSection = page.locator('.homepage-editor');
    const demoPanel = demoSection.locator('.homepage-demo');
    const frame = page.frameLocator(demoSelector);
    const chooser = '/getting-started/choose-a-display';
    for (const [width, height, colorScheme] of [
      [320, 640, 'light'],
      [390, 844, 'dark'],
      [768, 900, 'light'],
      [1440, 900, 'dark'],
      [1920, 1080, 'dark'],
    ]) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme });
      demoRequests.length = 0;
      await page.goto(home);
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1);
      const headlineLines = await page.locator('.homepage-hero h1').evaluate(heading =>
        Math.round(heading.offsetHeight / parseFloat(getComputedStyle(heading).lineHeight)));
      assert.equal(headlineLines, 2, `The headline should fit two lines at ${width}px`);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        `Homepage must fit a ${width}px viewport`);
      assert.equal(await heroActions.getByRole('link').count(), 2);
      assert.equal(await setup.getAttribute('href'), '#setup');
      assert.equal(await tryDemo.getAttribute('href'), '#a-look-at-the-web-editor');
      assert.equal(await page.locator('.homepage-steps ol > li').count(), 3);
      for (const link of [setup, tryDemo]) {
        const action = await link.boundingBox();
        assert(action && action.y >= 0 && action.y + action.height <= height,
          `Hero actions must be visible on the first screen at ${width}px`);
      }
      const illustration = page.locator('.homepage-hero img');
      await illustration.scrollIntoViewIfNeeded();
      await illustration.evaluate(img => img.decode());
      assert.match(await illustration.evaluate(img => img.currentSrc), /espdesktop-desk-(480|960)\.avif$/);

      const placeholder = await demoPanel.boundingBox();
      if (width >= 768) {
        const copy = await demoSection.getByRole('heading').boundingBox();
        assert(copy && placeholder && copy.x + copy.width <= placeholder.x,
          'Homepage demo and copy must fit side by side on larger screens');
      }
      assert.deepEqual(demoRequests, [], 'The homepage must not fetch the demo on initial load');
      await setup.press('Enter');
      await page.waitForURL(`${home}#setup`);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'setup');
      if (width === 390) {
        await demoPanel.scrollIntoViewIfNeeded();
      } else {
        await tryDemo.press('Enter');
        await page.waitForURL(`${home}#a-look-at-the-web-editor`);
        assert(await demoSection.evaluate(section => section === document.activeElement));
      }
      assert.equal(await demo.getAttribute('src'), './editor/index.html');
      const slack = frame.getByRole('button', { name: 'Slack', exact: true });
      await slack.waitFor();
      const panel = await demoPanel.boundingBox();
      assert(placeholder && panel && Math.abs(panel.height - placeholder.height) < 1,
        'Loading the touchscreen must not shift the setup steps');
      assert.equal(demoRequests.filter(url => url === `${home}editor/index.html`).length, 1);
      touchscreenIcons = await checkLauncher(frame, true);
      const frameScheme = await demo.evaluate(iframe => getComputedStyle(iframe).colorScheme);
      const demoScheme = await frame.locator('html').evaluate(html => getComputedStyle(html).colorScheme);
      assert.equal(frameScheme, demoScheme, 'Matching color schemes keep the iframe canvas transparent');
      assert.equal(await frame.locator('body').evaluate(body => getComputedStyle(body).backgroundColor),
        'rgba(0, 0, 0, 0)');
      await slack.click();
      await frame.getByRole('button', { name: 'New Message', exact: true }).waitFor();
      await frame.locator('button.sp-back-btn').click();
      await slack.waitFor();
      assert(await slack.evaluate(tile => tile.classList.contains('demo-app-on')),
        'The active app stays on after Back');
      const calendar = frame.getByRole('button', { name: 'Calendar', exact: true });
      await calendar.click();
      assert.equal(await frame.locator('button.demo-app-on').count(), 1);
      assert(await calendar.evaluate(tile => tile.classList.contains('demo-app-on')),
        'Tapping another app transfers the on state');
    }
    assert.equal(await demoSection.getByRole('button').count(), 0, 'The app demo opens directly without a layout selector');

    assert.equal(await page.locator('.testimonial').count(), 6);
    assert(await page.locator('.docs-faq details').count() >= 12);
    const question = page.locator('.docs-faq details').filter({ hasText: 'Do I need Home Assistant?' });
    await question.locator('summary').click();
    await question.getByText(/put the display on 2.4 GHz Wi-Fi/).waitFor();

    await page.getByRole('link', { name: 'Try the layout editor', exact: true }).click();
    const editorUrl = `${home}editor-demo/index.html`;
    await page.waitForURL(editorUrl);
    await page.getByRole('tab', { name: 'Layout', exact: true }).waitFor();
    for (const tab of ['Layout', 'Screen', 'System']) {
      assert(await page.getByRole('tab', { name: tab, exact: true }).isVisible());
    }
    const editorGrid = page.locator('.sp-main');
    const editorIcons = touchscreenIcons.slice(0, 8);
    const ninthCell = editorGrid.locator('.sp-empty-cell[data-pos="8"]');
    const ninthOutline = ninthCell.locator('.sp-card-outline > :is(path, rect)');
    assert.deepEqual(await checkLauncher(page), editorIcons, 'The first eight cards use the same artwork in both demos');
    await ninthOutline.waitFor();
    assert.notEqual(await ninthOutline.evaluate(shape => getComputedStyle(shape).strokeDasharray), 'none');
    const appTile = editorGrid.locator('[data-slot="3"]');
    const applicationPicker = page.getByRole('combobox', { name: 'Application', exact: true });
    const editApplication = async () => {
      await appTile.click();
      await page.getByRole('button', { name: 'Edit', exact: true }).click();
      await applicationPicker.locator('option[value="demo.web.calendar"]').waitFor({ state: 'attached' });
      assert.deepEqual(await applicationPicker.locator('option').allTextContents(),
        ['Select', ...launcherApps.toSorted((a, b) => a.localeCompare(b))]);
    };
    await editApplication();
    await applicationPicker.selectOption('com.apple.Notes');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.locator('.sp-settings-overlay.sp-visible').waitFor({ state: 'hidden' });
    await page.reload();
    await editApplication();
    assert.equal(await applicationPicker.inputValue(), 'com.apple.Notes');

    await page.getByRole('button', { name: 'Close settings' }).click();
    await appTile.click({ button: 'right' });
    await page.locator('.sp-ctx-item').getByText('Delete', { exact: true }).click();
    await editorGrid.locator('.sp-empty-cell[data-pos="2"]').waitFor();
    await ninthCell.click();
    await page.locator('[data-card-type="companion_folder"]').click();
    await page.getByRole('button', { name: 'Open a folder card type', exact: true }).click();
    const folderPicker = page.getByRole('combobox', { name: 'Folder', exact: true });
    await folderPicker.locator('option[value="folder.downloads"]').waitFor({ state: 'attached' });
    assert.deepEqual(await folderPicker.locator('option').allTextContents(),
      ['Select', 'Camera Uploads', 'Desktop', 'Documents', 'Downloads', 'Git', 'Projects']);
    await folderPicker.selectOption('folder.downloads');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.locator('.sp-settings-overlay.sp-visible').waitFor({ state: 'hidden' });
    await page.reload();
    await editorGrid.getByText('Downloads', { exact: true }).waitFor();
    await editorGrid.getByRole('button', { name: 'Rename card' }).filter({ hasText: 'Downloads' }).click();
    const cardName = page.getByRole('textbox', { name: 'Card name', exact: true });
    await cardName.fill('My Downloads');
    await cardName.press('Enter');
    await editorGrid.getByText('My Downloads', { exact: true }).waitFor();

    const openBacklight = async () => {
      await page.getByRole('tab', { name: 'Screen', exact: true }).click();
      await page.getByRole('heading', { name: 'Backlight', exact: true }).click();
    };
    await openBacklight();
    await page.getByRole('button', { name: 'Manual', exact: true }).click();
    const brightnessField = page.locator('.sp-field').filter({ has: page.getByText('Brightness', { exact: true }) });
    const brightness = brightnessField.getByRole('slider');
    await brightness.fill('65');
    await page.waitForFunction(async () => {
      const response = await fetch('/light/Display%20Backlight');
      return (await response.json()).brightness === Math.round(65 * 2.55);
    });
    await page.reload();
    await openBacklight();
    await brightnessField.getByText('65%', { exact: true }).waitFor();
    assert.equal(await brightness.inputValue(), '65');

    await page.goto(`${home}editor/index.html`);
    assert.deepEqual(await checkLauncher(page, true), touchscreenIcons);
    assert.equal(await page.getByRole('tab').count(), 0, 'The touchscreen demo stays read-only');
    const shortcutPages = {
      Finder: ['Camera Uploads', 'Desktop', 'Downloads', 'Git'],
      Safari: ['Reload', 'Search Bar', 'Tab Overview', 'Previous Tab', 'Next Tab'],
      Slack: ['New Message', 'Search', 'Browse DMs', 'Jump Unread', 'All Unread', 'Search chat', 'Shortcuts', 'Previous Unread'],
      Notes: ['New Note', 'New Folder', 'Search Notes', 'Checklist', 'Cell Paragraph'],
      ChatGPT: ['Command Menu', 'New Chat', 'Find Text', 'Next Tab', 'Previous Tab', 'Recent Chat 1', 'Keyboard Shortcuts'],
      Claude: ['Quick Entry', 'Code Shortcuts', 'New Session', 'Next Session'],
    };
    for (const [app, expectedTiles] of Object.entries(shortcutPages)) {
      const appTile = page.getByRole('button', { name: app, exact: true });
      await appTile.click();
      const back = page.getByRole('button', { name: 'Back — Home', exact: true });
      const backIcon = back.locator('img.sp-companion-app-icon');
      await backIcon.waitFor();
      const icon = await backIcon.evaluate(image => image.src);
      assert.equal(hash('sha256', icon), touchscreenIcons[launcherApps.indexOf(app)], app + ' Back tile artwork');
      const shortcutTiles = page.locator('.sp-main button.sp-btn:not(.sp-back-btn)');
      assert.deepEqual(await shortcutTiles.evaluateAll(tiles => tiles.map(tile => tile.getAttribute('aria-label'))),
        expectedTiles, app + ' subpage tile order');
      await shortcutTiles.first().click();
      assert(await back.isVisible(), app + ' shortcuts should stay on the subpage');
      await back.click();
      await appTile.waitFor();
      assert(await appTile.evaluate(tile => tile.classList.contains('demo-app-on')), app + ' stays active after Back');
    }

    await page.goto(editorUrl);
    await editorGrid.getByText('My Downloads', { exact: true }).waitFor();
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'Reset demo', exact: true }).click();
    assert.deepEqual(await checkLauncher(page), editorIcons);
    await ninthOutline.waitFor();
    console.log('The separate editor saves and resets its own layout without changing the touchscreen demo.');

    const backToWebsite = page.getByRole('link', { name: 'Back to website', exact: true });
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(editorUrl);
      await page.getByRole('tab', { name: 'Layout', exact: true }).waitFor();
      const exit = await backToWebsite.boundingBox();
      assert(exit && exit.x >= 0 && exit.x + exit.width <= width && exit.y + exit.height <= 900,
        `The editor exit must fit a ${width}px viewport`);
      await backToWebsite.press('Enter');
      await page.waitForURL(`${home}#a-look-at-the-web-editor`);
      await frame.getByRole('button', { name: 'Finder', exact: true }).waitFor();
    }

    const docsHeadingId = 'supported-display-4-inch-guition-4848s040';
    const docsUrl = `${base}/screens/4848s040#${docsHeadingId}`;
    assert.equal((await page.request.get(`${base}/docs`)).status(), 404);

    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(home);
      if (width < 768) await page.getByRole('button', { name: 'mobile navigation' }).click();
      const nav = page.locator(width < 768 ? '.VPNavScreen' : '.VPNavBarMenu');
      const docs = nav.getByRole('link', { name: 'Docs', exact: true });
      const link = await docs.boundingBox();
      assert(link && link.x >= 0 && link.x + link.width <= width,
        `Docs must be visible in the navigation at ${width}px`);
      await docs.click();
      await page.waitForURL(docsUrl);
      await page.getByRole('heading', { name: '4-inch Guition 4848S040', level: 1 })
        .and(page.locator(`#${docsHeadingId}`)).waitFor();
    }
    await page.goto(home);
    await setup.press('Enter');
    await page.waitForURL(`${home}#setup`);
    const buyGuide = page.locator('.homepage-steps').getByRole('link', { name: 'Where to buy', exact: true });
    await buyGuide.press('Enter');
    const displayGuideUrl = `${home}screens/4848s040#where-to-buy`;
    await page.waitForURL(displayGuideUrl);
    const platformActions = page.locator('section[aria-labelledby="download"] .display-setup-actions');
    const macSetupLink = platformActions.getByRole('link', { name: 'Mac', exact: true });
    assert.equal(await macSetupLink.getAttribute('href'), '/macos');
    assert.equal(await page.locator('.VPSidebar').getByRole('link', { name: 'macOS setup', exact: true }).getAttribute('href'), '/macos');
    await platformActions.getByRole('link', { name: 'Windows', exact: true }).click();
    await page.waitForURL(`${home}windows`);
    await page.getByRole('heading', { name: 'Windows setup', level: 1 }).waitFor();
    assert.equal(await page.locator('.VPSidebar').getByRole('link', { name: 'Windows setup', exact: true }).getAttribute('href'), '/windows');
    await page.goBack();
    await page.waitForURL(displayGuideUrl);
    await page.goto(`${base}${chooser}`);
    const fourInch = page.getByRole('link', { name: 'Choose 4-inch', exact: true });
    const sevenInch = page.getByRole('link', { name: 'Choose 7-inch', exact: true });
    const tenInch = page.getByRole('link', { name: 'Choose 10.1-inch', exact: true });
    assert.equal(await fourInch.getAttribute('href'), '/screens/4848s040');
    assert.equal(await sevenInch.getAttribute('href'), '/screens/jc1060p470-v3');
    assert.equal(await tenInch.getAttribute('href'), '/screens/jc8012p4a1-v3');
    await page.setViewportSize({ width: 320, height: 640 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      'Display choices must fit a phone viewport');
    await page.setViewportSize({ width: 1440, height: 900 });
    await tenInch.click();
    await page.waitForURL(`${home}screens/jc8012p4a1-v3`);
    await page.getByRole('heading', { name: 'Install firmware over USB' }).waitFor();
    await page.goBack();
    await fourInch.click();
    await page.waitForURL(`${home}screens/4848s040`);
    console.log('Homepage and display chooser checks passed.');
    await assertSupportedInstaller(s3Manifest);
    const wizard = page.locator('.display-setup-step a.docs-primary-action').getByText('View setup wizard', { exact: true });
    assert.equal(await wizard.getAttribute('href'), '/features/first-run');
    const setupPage = `${base}/screens/4848s040`;
    const v3Page = `${base}/screens/jc1060p470-v3`;
    const gettingStarted = page.locator('.VPNavBarMenu .VPFlyout').filter({
      has: page.getByRole('button', { name: 'Getting started', exact: true }),
    });
    const gettingStartedButton = gettingStarted.getByRole('button', { name: 'Getting started', exact: true });
    await gettingStartedButton.hover();
    await gettingStarted.getByRole('link', { name: 'Install 4-inch', exact: true }).click();
    await page.waitForURL(`${setupPage}#install`);
    await gettingStartedButton.hover();
    const requestedBeforeV3 = manifests.length;
    await gettingStarted.getByRole('link', { name: 'Install 7-inch', exact: true }).click();
    await page.waitForURL(`${v3Page}#install`);
    const manualSetup = page.getByRole('link', { name: 'Install manually with ESPHome' });
    await manualSetup.waitFor();
    assert.equal(await page.locator('esp-web-install-button').count(), 0);
    assert.equal(manifests.length, requestedBeforeV3, 'The manual guide must not request a web installer manifest');
    await assertSetupLayout();
    await manualSetup.click();
    await page.waitForURL(`${v3Page}#esphome-manual-setup`);
    await gettingStartedButton.hover();
    await gettingStarted.getByRole('link', { name: 'Buy', exact: true }).click();
    await page.waitForURL(`${base}${chooser}`);
    await gettingStartedButton.hover();
    await gettingStarted.getByRole('link', { name: 'Download', exact: true }).click();
    await page.waitForURL(`${base}/download`);
    await page.getByRole('heading', { name: 'Download EspDesktop', level: 1 }).waitFor();
    const windowsX64Download = page.getByRole('link', { name: 'Download for Intel and AMD PCs (x64)', exact: true });
    assert.equal(await windowsX64Download.getAttribute('href'),
      'https://github.com/jtenniswood/espdesktop/releases/latest/download/EspDesktop-Windows-x64-Setup.exe');
    const windowsArm64Download = page.getByRole('link', { name: 'Download for Windows on Arm (Arm64)', exact: true });
    assert.equal(await windowsArm64Download.getAttribute('href'),
      'https://github.com/jtenniswood/espdesktop/releases/latest/download/EspDesktop-Windows-arm64-Setup.exe');
    const windowsSetupGuide = page.getByRole('link', { name: 'Install the app and pair your display', exact: true });
    assert.equal(await windowsSetupGuide.getAttribute('href'), '/windows#install-espdesktop');
    const download = page.locator('.mac-app-download a');
    await download.waitFor();
    assert.match(await download.getAttribute('href'),
      /^https:\/\/github\.com\/jtenniswood\/espdesktop\/releases(?:\/latest\/download\/EspDesktop-latest\.dmg)?$/);
    const officialDownloadHref = await download.getAttribute('href');
    await page.getByText('Apple silicon and macOS 13 or newer', { exact: true }).waitFor();
    await page.getByRole('link', { name: 'Install and pair the Mac app', exact: true }).click();
    await page.waitForURL(`${base}/macos`);
    await page.getByRole('heading', { name: 'macOS setup', level: 1 }).waitFor();
    assert.equal(await page.locator('.VPSidebar a[href="/getting-started/mac-app"]').count(), 0);
    assert.equal(await page.locator('main .mac-app-download a').getAttribute('href'), officialDownloadHref);
    await page.locator('main #pair-your-display').waitFor();
    await page.goto(`${base}/screens/4848s040#where-to-buy`);
    const buySection = page.locator('section[aria-labelledby="where-to-buy"]');
    await buySection.getByRole('link', { name: 'AliExpress (US)', exact: true }).waitFor();
    await buySection.getByRole('link', { name: 'AliExpress (Global)', exact: true }).waitFor();
    assert.equal(await buySection.getByRole('link', { name: 'Check Mac requirements' }).count(), 0);
    assert.equal(await page.locator('h2[id="_3-configure-your-cards"]').count(), 0);
    await assertSetupLayout();
    const canonicalSetup = 'https://espdesktop.com/screens/4848s040';
    const canonicalMacSetup = 'https://espdesktop.com/macos';
    // Intercept canonical redirect targets without contacting production.
    await page.route(canonicalSetup, route => route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><title>EspDesktop setup destination</title>',
    }));
    await page.route(canonicalMacSetup, route => route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><title>EspDesktop macOS setup destination</title>',
    }));
    await page.goto(`${base}/getting-started/install`);
    await page.waitForURL(`${canonicalSetup}#install`);
    await page.goto(`${base}/getting-started/install#connect-the-display-to-wifi`);
    await page.waitForURL(`${canonicalSetup}#connect-the-display-to-wifi`);
    await page.goto(`${base}/getting-started/mac-app`);
    await page.waitForURL(canonicalMacSetup);
    await page.goto(`${base}/getting-started/mac-app#pair-the-display`);
    await page.waitForURL(`${canonicalMacSetup}#pair-your-display`);
    for (const [suffix, section] of [
      ['', '#connect-obs-studio'],
      ['/studio-controls', '#replay-buffer'],
      ['/scene-control-and-mixing', '#preview-a-scene-and-take-it-live'],
      ['/audio-controls', '#add-an-audio-control'],
    ]) {
      const target = `https://espdesktop.com/obs-studio${suffix}`;
      await page.route(target, route => route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>EspDesktop OBS guide destination</title>',
      }));
      await page.goto(`${base}/mac-controls/obs-studio${suffix}${section}`);
      await page.waitForURL(target + section);
    }
    const beforeRetired = manifests.length;
    const recovery = 'https://jtenniswood.github.io/espcontrol/getting-started/troubleshooting';
    await page.route(recovery, route => route.fulfill({ contentType: 'text/html', body: 'EspControl recovery guide' }));
    await page.goto(`${base}/getting-started/c6-recovery`);
    await page.waitForURL(`${recovery}#a-p4-panel-has-unreliable-wifi`);
    assert.equal(await page.locator('esp-web-install-button').count(), 0);
    assert.equal(manifests.length, beforeRetired, 'Retired P4 setup must not offer an installer');
    const immich = 'https://jtenniswood.github.io/espcontrol/immich/';
    await page.route(immich, route => route.fulfill({ contentType: 'text/html', body: 'EspControl Immich guide' }));
    await page.goto(`${base}/immich/installation`);
    await page.waitForURL(`${immich}#installation`);
    await page.goto(`${base}/immich/installation#manual-installation`);
    await page.waitForURL(`${immich}#manual-installation`);

    await page.goto(`${base}/features/setup#add-a-mac-control`);
    await page.waitForURL(`${base}/features/home#add-a-card`);
    assert.deepEqual(errors, []);
    assert.deepEqual(externalScripts, [], 'USB installer must work without third-party scripts');
    console.log('Built-site installer checks passed (mocked Web Serial, no physical flashing).');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

(async () => {
  for (const revision of [100, 300, 301, 302]) await checkFlashPower(revision);
  await checkFlashPower(302, true);
  console.log('P4 flash-power regression checks passed for the resolved installer dependency.');
  if (process.argv.includes('--browser')) await checkBrowser();
})().catch(error => { console.error(error); process.exitCode = 1; });
