import {
  test, expect, basket, cleanStart, importBasket, files, applyImport,
  supplierField, lineField, downloadFile, expectNoOverflow, screenshot,
} from './helpers.mjs';
import { copyFile } from 'node:fs/promises';

const panel = page => page.getByTestId('quote-review');
const group = page => page.locator('[data-review-supplier="budget"]');
async function openGroup(page) { await group(page).locator('summary').click(); }
const jump = (page, code) => group(page).locator(`[data-review-code="${code}"]`).getByRole('button');
async function comparison(page) { await page.getByRole('button', { name: 'Comparison', exact: true }).click(); }
async function checklist(page, info, name, button = 'Download review TXT') {
  const file = await downloadFile(page, info, button, 'quotelens-review.txt');
  // Repeated downloads share the browser filename. Keep each actual file under
  // a unique evidence path before the next download can replace that filename.
  const path = info.outputPath(name); await copyFile(file.path, path);
  await info.attach(name, { path, contentType: 'text/plain' });
  return { ...file, path };
}

test('all blockers, escaped input and precise field jumps; reviewing never confirms or repairs data', async ({ page }, info) => {
  await cleanStart(page);
  const value = structuredClone(basket), s = value.suppliers[2];
  Object.assign(s, { name: 'Пример <img src=x onerror=alert(1)>', fees: '', minimum: '', discount: '101', costsConfirmed: false });
  Object.assign(s.lines.notebook, { price: '', confirmed: false });
  Object.assign(s.lines.pen, { unit: 'pair', confirmed: false });
  await importBasket(page, value);
  await expect(page.getByTestId('review-count')).toHaveText('Checks to review: 9. These quotes remain excluded.');
  await openGroup(page);
  await expect(group(page).locator('li')).toHaveCount(9);
  await expect(group(page).locator('summary')).toContainText(s.name);
  await expect(panel(page).locator('img')).toHaveCount(0);
  await jump(page, 'fees').click();
  await expect(supplierField(page, 'budget', 'fees')).toBeFocused();
  await expect(supplierField(page, 'budget', 'fees')).toHaveValue('');
  await expect(supplierField(page, 'budget', 'costsConfirmed')).not.toBeChecked();
  await supplierField(page, 'budget', 'fees').fill('0');
  await comparison(page); await expect(page.getByTestId('review-count')).toHaveText('Checks to review: 8. These quotes remain excluded.');
  await openGroup(page); await jump(page, 'lineNumbers').click();
  await expect(lineField(page, 'budget', 'notebook', 'price')).toBeFocused();
  await expect(lineField(page, 'budget', 'notebook', 'price')).toHaveValue('');
  await lineField(page, 'budget', 'notebook', 'price').fill('0');
  await expect(lineField(page, 'budget', 'notebook', 'confirmed')).not.toBeChecked();
  await lineField(page, 'budget', 'notebook', 'pack').fill('0');
  await comparison(page); await openGroup(page); await jump(page, 'lineNumbers').click();
  await expect(lineField(page, 'budget', 'notebook', 'pack')).toBeFocused();
  await lineField(page, 'budget', 'notebook', 'pack').fill('1');
  await comparison(page); await openGroup(page);
  await expect(group(page).locator('[data-review-code="lineNumbers"]')).toHaveCount(0);
  await expect(page.getByTestId('offer-budget')).toContainText('Not ranked');
  await panel(page).scrollIntoViewIfNeeded(); await screenshot(page, info, 'review-blockers-desktop-en.png');
});

test.describe('390px review workflow', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('TXT repeat, cancellation, actual JSON/CSV restore, unknown/zero and native keyboard', async ({ page }, info) => {
    await cleanStart(page); await importBasket(page);
    const first = await checklist(page, info, 'review-first.txt');
    expect(first.text).toContain('Delivery is unknown or invalid');
    expect(first.text).toContain('Nothing has been sent to suppliers.');
    expect(first.text).not.toContain('268.00');
    const repeat = await checklist(page, info, 'review-repeat.txt');
    expect(repeat.text).toBe(first.text);
    await page.getByRole('button', { name: 'RU', exact: true }).click();
    await expect(panel(page).getByRole('heading')).toHaveText('Что ещё проверить');
    await openGroup(page); await expectNoOverflow(page);
    await panel(page).scrollIntoViewIfNeeded(); await screenshot(page, info, 'review-mobile-ru.png');
    const ru = await checklist(page, info, 'review-ru.txt', 'Скачать проверку TXT');
    expect(ru.text).toContain('Доставка неизвестна');
    await page.getByRole('button', { name: 'EN', exact: true }).click();

    await files(page);
    const backup = await downloadFile(page, info, 'Download JSON', 'quotelens-backup.json');
    expect(JSON.parse(backup.text)).toEqual(basket);
    const csv = await downloadFile(page, info, 'Download CSV template', 'quotelens-input.csv');
    const discarded = structuredClone(basket); discarded.suppliers[2].shipping = '0';
    await page.locator('#file-input').setInputFiles({ name: 'cancelled-review.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(discarded)) });
    await expect(page.getByText('Ready to replace the basket', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await comparison(page); await expect(page.getByTestId('review-count')).toHaveText('Checks to review: 1. These quotes remain excluded.');
    await files(page); await page.locator('#file-input').setInputFiles(csv.path); await applyImport(page);
    await expect(page.getByTestId('explained-delta')).toHaveCount(0);
    await openGroup(page); await expect(group(page).locator('[data-review-code="costs"]')).toBeVisible();
    await page.reload(); await expect(page.getByTestId('explained-delta')).toHaveCount(0);
    await files(page); await page.locator('#file-input').setInputFiles(backup.path); await applyImport(page); await page.reload();
    await expect(page.getByTestId('review-count')).toHaveText('Checks to review: 1. These quotes remain excluded.');
    expect((await checklist(page, info, 'review-restored.txt')).text).toBe(first.text);

    await openGroup(page); await jump(page, 'shipping').focus(); await page.keyboard.press('Enter');
    await expect(supplierField(page, 'budget', 'shipping')).toBeFocused();
    await expect(supplierField(page, 'budget', 'shipping')).toHaveValue('');
    await page.keyboard.type('0'); await page.keyboard.press('Tab');
    await comparison(page); await expect(panel(page)).toHaveCount(0);
    await expect(page.getByTestId('best-total')).toHaveText('268.00 RUB');
    await files(page);
    const clear = await checklist(page, info, 'review-clear.txt');
    expect(clear.text).toContain('No blocking checks remain.'); expect(clear.text).not.toContain('[ ]');
    await page.reload(); await comparison(page); await expect(panel(page)).toHaveCount(0);
    await page.getByTestId('offer-budget').getByRole('button', { name: 'Edit quote', exact: true }).click();
    await supplierField(page, 'budget', 'shipping').fill('');
    await comparison(page); await expect(page.getByTestId('review-count')).toHaveText('Checks to review: 1. These quotes remain excluded.');
    await expect(page.getByTestId('best-total')).toHaveText('360.00 RUB');
    await expectNoOverflow(page);
  });
});

test('shared basket jump is single and readonly tab can export checklist without writes', async ({ page, context }, info) => {
  await cleanStart(page);
  const value = structuredClone(basket); value.items[0].spec = '';
  await importBasket(page, value);
  await expect(page.locator('[data-review-basket] li')).toHaveCount(1);
  await page.locator('[data-review-basket]').getByRole('button').click();
  await expect(page.locator('[data-scope="item"][data-id="notebook"][data-field="spec"]')).toBeFocused();
  await expect(page.locator('[data-scope="item"][data-id="notebook"][data-field="spec"]')).toHaveValue('');
  await comparison(page);
  const before = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
  expect(JSON.parse(before['quotelens.v1'])).toEqual(value);
  const other = await context.newPage(); await other.goto('/');
  await expect(other.getByTestId('save-status')).toHaveAttribute('data-mode', 'readonly');
  await expect(other.locator('[data-review-basket]').getByRole('button')).toBeDisabled();
  const txt = await checklist(other, info, 'review-readonly.txt');
  expect(txt.text).toContain('Review the shared basket first');
  expect(txt.text).toContain('Correct the shared basket above first.');
  expect(await page.evaluate(() => Object.fromEntries(Object.entries(localStorage)))).toEqual(before);
  await other.close();
});

for (const width of [1280, 390]) {
  test(`${width}px: preserve open and closed review groups through TXT and RU/EN`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await cleanStart(page);
    const value = structuredClone(basket); value.items[0].spec = ''; value.suppliers[0].fees = '';
    await importBasket(page, value);
    const shared = page.locator('[data-review-basket]');
    const north = page.locator('[data-review-supplier="north"]');
    const budget = group(page);
    async function flags(sharedOpen, northOpen, budgetOpen) {
      await expect(shared, 'Shared basket disclosure retains its chosen state').toHaveJSProperty('open', sharedOpen);
      await expect(north, 'North supplier disclosure retains its chosen state').toHaveJSProperty('open', northOpen);
      await expect(budget, 'Budget supplier disclosure retains its chosen state').toHaveJSProperty('open', budgetOpen);
    }
    await flags(true, false, false);
    await north.locator('summary').focus(); await page.keyboard.press('Enter');
    await shared.locator('summary').click();
    await flags(false, true, false);
    const first = await checklist(page, info, `disclosure-${width}-first.txt`);
    await flags(false, true, false);
    for (const lang of ['ru', 'en']) {
      await page.getByRole('button', { name: lang.toUpperCase(), exact: true }).click();
      await flags(false, true, false);
      for (let repeat = 0; repeat < 2; repeat++) {
        const downloaded = await checklist(page, info, `disclosure-${width}-${lang}-${repeat}.txt`, lang === 'ru' ? 'Скачать проверку TXT' : 'Download review TXT');
        expect(downloaded.text).toContain(lang === 'ru' ? 'Проверка предложений' : 'Quote review');
        if (lang === 'en') expect(downloaded.text).toBe(first.text);
        await flags(false, true, false);
      }
    }
    // Remember explicitly closed groups too, not only a set of open groups.
    await north.locator('summary').click(); await budget.locator('summary').click(); await shared.locator('summary').click();
    await flags(true, false, true);
    await checklist(page, info, `disclosure-${width}-reversed.txt`);
    await page.getByRole('button', { name: 'RU', exact: true }).click(); await flags(true, false, true);
    await page.getByRole('button', { name: 'EN', exact: true }).click(); await flags(true, false, true);
    await expectNoOverflow(page); await panel(page).scrollIntoViewIfNeeded();
    await screenshot(page, info, `disclosure-${width}-preserved.png`);
    // Disclosure is UI-only: no new backup/storage field, and a fresh page uses defaults.
    expect(JSON.parse(await page.evaluate(() => localStorage.getItem('quotelens.v1')))).toEqual(value);
    await page.reload(); await flags(true, false, false);
  });
}
