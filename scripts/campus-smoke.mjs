import { chromium } from 'playwright-core';
import { preview } from 'vite';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const server = await preview({
  preview: { host: '127.0.0.1', port: 4185, strictPort: true, open: false },
});
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.CAMPUS_BROWSER || 'msedge',
    headless: true,
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1200, height: 780 } });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  page.on('console', (e) => {
    if (e.type() === 'error') console.error(e.text().slice(0, 350));
  });
  await page.route('**/*', (route) =>
    route.request().url().startsWith('http://127.0.0.1:4185/') ? route.continue() : route.abort(),
  );
  await page.goto('http://127.0.0.1:4185');
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click();
  const shot = async (name) => {
    await page.waitForTimeout(1800);
    const path = join(tmpdir(), 'studyhub-test-' + name + '.png');
    await page.screenshot({ path });
    console.log(path);
  };
  await page.getByText('Continue as guest').or(page.getByRole('navigation')).first().waitFor();
  if (await page.getByText('Continue as guest').isVisible())
    await page.getByText('Continue as guest').click();
  await click('Campus');
  await page.locator('.campus canvas').waitFor();
  await shot('plaza');
  await click('Rooms');
  await click('Preview');
  await page.getByText('Relax · Solo').waitFor();
  await shot('relax');
  await click('Phone');
  for (let n = 1; n <= 9; n++) await click(String(n));
  await page.getByText(/Finished in/).waitFor();
  await click('Close');
  await page.keyboard.down('w');
  await page.getByRole('button', { name: /Relax · E/ }).waitFor();
  await page.keyboard.up('w');
  await page.keyboard.press('e');
  await click('Stand up');
  await page.keyboard.down('s');
  await page.getByRole('button', { name: /Exit to campus/ }).waitFor();
  await page.keyboard.up('s');
  await page.keyboard.press('e');
  await page.getByText('Central Plaza').waitFor();
  await page.keyboard.down('w');
  await page.getByRole('button', { name: /Enter Relax Room/ }).waitFor();
  await page.keyboard.up('w');
  await page.setViewportSize({ width: 390, height: 820 });
  await click('Rooms');
  await shot('mobile');
  await click('Enter');
  await page.getByText('Shared 3D Study Library').waitFor();
  await page.locator('.library-fullscreen-shell canvas').first().waitFor();
  await page.waitForTimeout(1200);
  await page.keyboard.down('w');
  await page.getByText('Central Plaza').waitFor();
  await page.keyboard.up('w');
  await page.getByText('Central Plaza').waitFor();
  assert.deepEqual(errors, []);
  console.log('Guest smoke passed');
} finally {
  await browser?.close();
  server.httpServer.close();
}
