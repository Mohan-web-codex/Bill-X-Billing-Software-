import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_URL = process.env.WEB_URL || 'http://localhost:3000';
const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:5000';

function findChromeExecutable() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const localAppData = process.env.LOCALAPPDATA || '';
  const msPlaywrightDir = path.join(localAppData, 'ms-playwright');
  if (fs.existsSync(msPlaywrightDir)) {
    const entries = fs
      .readdirSync(msPlaywrightDir)
      .filter((d) => d.startsWith('chromium-'))
      .sort()
      .reverse();
    for (const dir of entries) {
      const candidate = path.join(msPlaywrightDir, dir, 'chrome-win64', 'chrome.exe');
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  const standardCandidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ];
  for (const c of standardCandidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error('Could not find Chrome/Chromium binary. Set CHROME_PATH env var.');
}

async function assertNoHorizontalOverflow(page, routeLabel, viewportLabel) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert.ok(
    scrollWidth <= innerWidth + 2,
    `Horizontal overflow on ${routeLabel} (${viewportLabel}): scrollWidth=${scrollWidth} > innerWidth=${innerWidth}`,
  );
}

async function main() {
  const executablePath = findChromeExecutable();
  console.log(`Using Chromium: ${executablePath}`);

  // Readiness probe (allow brief Neon pooler wake if needed)
  let readyOk = false;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const healthRes = await fetch(`${BACKEND_URL}/api/health/ready`);
    if (healthRes.status === 200) {
      readyOk = true;
      break;
    }
  }
  assert.equal(readyOk, true, 'Backend /api/health/ready must return 200');
  const webRes = await fetch(`${WEB_URL}/`);
  assert.equal(webRes.status, 200, 'Web / must return 200');

  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  const consoleErrors = [];
  const pageErrors = [];
  const server5xx = [];
  const hydrationWarnings = [];

  const attachObservers = (page) => {
    page.on('console', (msg) => {
      const text = msg.text();
      if (/hydration|did not match|Text content does not match/i.test(text)) {
        hydrationWarnings.push(text);
      }
      if (msg.type() === 'error') {
        // Ignore expected 400/401/403 network logs when intentionally testing validation/auth
        if (/Failed to load resource: the server responded with a status of 40[013]/i.test(text)) {
          return;
        }
        consoleErrors.push(text);
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('response', (res) => {
      if (res.status() >= 500) {
        server5xx.push(`${res.status()} ${res.url()}`);
      }
    });
  };

  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    });
    const page = await context.newPage();
    attachObservers(page);

    // 1. Public routes check at desktop (1440x900) and tablet (1024x768)
    for (const route of ['/', '/login', '/signup', '/forgot-password', '/reset-password']) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${WEB_URL}${route}`, { waitUntil: 'networkidle' });
      await assertNoHorizontalOverflow(page, route, '1440x900');

      await page.setViewportSize({ width: 1024, height: 768 });
      await assertNoHorizontalOverflow(page, route, '1024x768');
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    console.log('[PASS] Public routes verified at 1440x900 and 1024x768');

    // 2. Signup fresh test owner
    const testEmail = `e2e.${Date.now()}@billix.test`;
    await page.goto(`${WEB_URL}/signup`, { waitUntil: 'networkidle' });
    await page.fill('#signup-name', 'E2E Mart Owner');
    await page.fill('#signup-email', testEmail);
    await page.fill('#signup-password', 'Billix@2026!');
    await page.click('button[type="submit"]');

    await page.waitForSelector('text=Save Your Recovery Codes', { timeout: 60000 });
    await page.click('button:has-text("I Have Saved My Codes")');
    await page.waitForURL('**/onboarding', { timeout: 30000 });
    await page.waitForSelector('#ob-name', { timeout: 30000 });
    await assertNoHorizontalOverflow(page, '/onboarding', '1440x900');
    console.log('[PASS] Signup + Recovery Codes -> /onboarding');

    // 3. Onboarding inline validation: 9-digit phone shows inline error directly under Phone
    await page.fill('#ob-name', 'E2E Super Mart');
    await page.fill('#ob-address', '42 Anna Salai, Chennai');
    await page.fill('#ob-phone', '123456789');
    await page.fill('#ob-upi', 'e2emart@okaxis');
    await page.click('button[type="submit"]');

    const phoneErr = page.locator('#ob-phone-err');
    await phoneErr.waitFor({ state: 'visible', timeout: 5000 });
    const errText = await phoneErr.innerText();
    assert.ok(
      errText.includes('Enter a valid 10-digit mobile number starting with 6–9'),
      `Expected inline phone error, got "${errText}"`,
    );

    // Fix phone to 10 digits with blank optional GSTIN -> succeeds and opens /dashboard
    await page.fill('#ob-phone', '9876543210');
    await page.fill('#ob-gstin', '');
    await page.click('button[type="submit"]');
    await page.waitForURL('**/dashboard', { timeout: 60000 });
    await page.waitForSelector('text=E2E Super Mart', { timeout: 30000 });
    console.log('[PASS] Onboarding inline validation + blank GSTIN -> /dashboard');

    // 4. Settings: Manager PIN (2580), 58mm/80mm & Tamil/Hindi/English bill preview
    await page.goto(`${WEB_URL}/settings`, { waitUntil: 'networkidle' });
    await assertNoHorizontalOverflow(page, '/settings', '1440x900');
    await page.click('button[role="tab"]:has-text("Staff & PIN")');
    await page.fill('input[placeholder*="numeric PIN"]', '2580');
    await page.click('button:has-text("Update Manager PIN")');
    await page.waitForSelector('text=Manager PIN updated', { timeout: 25000 });

    await page.click('button[role="tab"]:has-text("Bill Template")');
    await page.click('button:has-text("58mm Thermal Roll")');
    await page.waitForSelector('text=Live 58mm Bill Preview', { timeout: 5000 });
    const selects = page.locator('select');
    await selects.nth(1).selectOption('ta');
    await page.waitForSelector('text=Live 58mm Bill Preview (TA)', { timeout: 5000 });
    await selects.nth(1).selectOption('hi');
    await page.waitForSelector('text=Live 58mm Bill Preview (HI)', { timeout: 5000 });
    await selects.nth(1).selectOption('en');
    await page.click('button:has-text("80mm Thermal Roll")');
    await page.click('button:has-text("Save Template & Languages")');
    await page.waitForSelector('text=Bill template & language preferences saved', { timeout: 25000 });
    console.log('[PASS] Settings Manager PIN + 58mm/80mm + ta/hi/en preview');

    // 5. Inventory: Create Category + Product + Stock Ledger + Barcode Sticker
    await page.goto(`${WEB_URL}/inventory`, { waitUntil: 'networkidle' });
    await assertNoHorizontalOverflow(page, '/inventory', '1440x900');

    await page.click('button:has-text("+ Category")');
    const catDialog = page.locator('[role="dialog"]');
    await catDialog.locator('input').nth(0).fill('E2E Staples');
    await catDialog.locator('button[type="submit"]').click();
    await page.waitForSelector('text=Category "E2E Staples" created', { timeout: 25000 });

    await page.click('button:has-text("Add Product")');
    const prodDialog = page.locator('[role="dialog"]');
    const inputs = prodDialog.locator('input');
    await inputs.nth(0).fill('E2E Basmati Rice 1kg');
    await inputs.nth(1).fill('E2E-RICE-1');
    await inputs.nth(2).fill('8901999000011');
    await inputs.nth(4).fill('100');
    await inputs.nth(5).fill('135');
    await inputs.nth(6).fill('145');
    await inputs.nth(7).fill('1006');
    await inputs.nth(9).fill('20');
    await prodDialog.locator('button[type="submit"]').click();
    await page.waitForSelector('text=E2E Basmati Rice 1kg', { timeout: 30000 });

    await page.click('button[title="Stock Ledger History"]');
    await page.waitForSelector('text=Stock Ledger Timeline', { timeout: 25000 });
    await page.keyboard.press('Escape');

    await page.click('button[title="Barcode Sticker"]');
    await page.waitForSelector('text=Printable Barcode Sticker Sheet', { timeout: 15000 });
    await page.keyboard.press('Escape');
    console.log('[PASS] Inventory CRUD + Stock Ledger + Barcode sheet');

    // 6. Billing: Hold, Cash, QR Modal (Confirm & Print), zero split-payment UI
    await page.goto(`${WEB_URL}/billing`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('button:has-text("Add to Order")', { timeout: 30000 });
    await assertNoHorizontalOverflow(page, '/billing', '1440x900');
    const billingText = await page.locator('body').innerText();
    assert.ok(
      !/split payment|change due|tendered amount/i.test(billingText),
      'Billing must not show split payment or change calculator UI',
    );

    await page.click('button:has-text("Add to Order")');
    await page.fill('input[placeholder="Park note (optional)"]', 'E2E Hold #1');
    await page.click('button:has-text("Hold Bill")');
    await page.waitForSelector('text=Held Bills (1)', { timeout: 25000 });

    await page.click('button:has-text("Held Bills")');
    await page.click('button:has-text("Resume")');
    await page.waitForSelector('text=₹135.00', { timeout: 5000 });

    // Cash checkout (suppress window.print popup)
    await page.evaluate(() => {
      window.open = () => null;
    });
    await page.click('button:has-text("Cash")');
    await page.waitForSelector('text=finalized', { timeout: 30000 });

    // QR checkout -> Confirm & Print Bill modal
    await page.click('button:has-text("Add to Order")');
    await page.click('button:has-text("QR (Online)")');
    await page.waitForSelector('text=Scan & Pay via UPI', { timeout: 30000 });
    await page.click('button:has-text("Confirm & Print Bill")');
    console.log('[PASS] Billing Hold, Cash, and QR (Online) Confirm & Print');

    // 7. Transactions: Preview Drawer + PIN Void
    await page.goto(`${WEB_URL}/transactions`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('button:has-text("E2E Basmati Rice 1kg")', { timeout: 30000 });
    await assertNoHorizontalOverflow(page, '/transactions', '1440x900');
    await page.click('button:has-text("E2E Basmati Rice 1kg")');
    await page.waitForSelector('text=Tax & Line Summary', { timeout: 15000 });
    await page.click('button:has-text("Void Invoice (PIN)")');
    const voidModal = page.locator('[role="dialog"]');
    await voidModal.locator('input').nth(0).fill('E2E audit void');
    await voidModal.locator('input').nth(1).fill('2580');
    await voidModal.locator('button[type="submit"]').click();
    await page.waitForSelector('text=VOIDED', { timeout: 30000 });
    console.log('[PASS] Transactions preview + PIN Void');

    // 8. Operations: Shift Z-Report + Khata customer
    await page.goto(`${WEB_URL}/operations`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('button:has-text("Open Shift on Terminal")', { timeout: 30000 });
    await assertNoHorizontalOverflow(page, '/operations', '1440x900');
    await page.click('button:has-text("Open Shift on Terminal")');
    await page.waitForSelector('text=Active Shift Summary', { timeout: 30000 });
    await page.fill('input[placeholder="0.00"]', '1135');
    await page.click('button:has-text("Close Shift & Print Z-Report")');
    await page.waitForSelector('text=End-of-Shift Z-Report', { timeout: 30000 });
    await page.keyboard.press('Escape');

    await page.click('button[role="tab"]:has-text("Customer Khata")');
    await page.click('button:has-text("Add Customer")');
    const custDialog = page.locator('[role="dialog"]');
    await custDialog.locator('input').nth(0).fill('Ramesh E2E');
    await custDialog.locator('input').nth(1).fill('9840012345');
    await custDialog.locator('button[type="submit"]').click();
    await page.waitForSelector('text=Ramesh E2E', { timeout: 25000 });
    console.log('[PASS] Operations Shift Z-Report + Khata customer');

    // 9. Dashboard: Analytics + PDF download + tablet viewport check across all POS routes
    await page.goto(`${WEB_URL}/dashboard`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('button:has-text("Export PDF")', { timeout: 30000 });
    await assertNoHorizontalOverflow(page, '/dashboard', '1440x900');
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 15000 }),
      page.click('button:has-text("Export PDF")'),
    ]);
    assert.ok(download.suggestedFilename().endsWith('.pdf'), 'Expected PDF export filename');

    await page.setViewportSize({ width: 1024, height: 768 });
    for (const posRoute of ['/dashboard', '/billing', '/inventory', '/transactions', '/operations', '/settings']) {
      await page.goto(`${WEB_URL}${posRoute}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('main', { timeout: 20000 });
      await page.waitForTimeout(400);
      await assertNoHorizontalOverflow(page, posRoute, '1024x768');
    }
    console.log('[PASS] Analytics PDF export + Tablet 1024x768 overflow checks');

    // 10. Offline Standalone Mode check
    const offlineContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const offlinePage = await offlineContext.newPage();
    attachObservers(offlinePage);
    await offlinePage.goto(`${WEB_URL}/login`, { waitUntil: 'networkidle' });
    await offlinePage.click('button:has-text("Offline Mode")');
    await offlinePage.waitForURL('**/billing', { timeout: 15000 });
    await offlinePage.waitForSelector('text=India Gate Basmati Rice 1kg', { timeout: 15000 });
    await offlinePage.evaluate(() => {
      window.open = () => null;
    });
    await offlinePage.locator('button:has-text("Add to Order")').first().click();
    await offlinePage.click('button:has-text("Cash")');
    await offlinePage.waitForSelector('text=finalized', { timeout: 10000 });
    await offlineContext.close();
    console.log('[PASS] Offline Standalone Mode catalog + Dexie checkout');

    assert.equal(consoleErrors.length, 0, `Console errors found:\n${consoleErrors.join('\n')}`);
    assert.equal(hydrationWarnings.length, 0, `Hydration warnings found:\n${hydrationWarnings.join('\n')}`);
    assert.equal(pageErrors.length, 0, `Uncaught page errors found:\n${pageErrors.join('\n')}`);
    assert.equal(server5xx.length, 0, `5xx responses found:\n${server5xx.join('\n')}`);

    console.log('\n=== E2E VERIFICATION PASSED (0 console errors, 0 hydration warnings, 0 5xx) ===');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('[FAIL] E2E verification failed:', err);
  process.exit(1);
});
