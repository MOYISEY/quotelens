import { readFile } from 'node:fs/promises';
import { test, expect, cleanStart, importBasket, applyImport, files, editSupplier, lineField, screenshot, downloadFile, expectNoOverflow } from './helpers.mjs';

const reference = JSON.parse(await readFile(new URL('../../examples/reference-20-units.json', import.meta.url), 'utf8'));
function stockBasket() {
  const value = structuredClone(reference);
  value.lang = 'en'; value.title = 'Synthetic pack-stock input check';
  value.suppliers[2].lines.part.available = '20';
  return value;
}

test('known stock: pack purchase must explain the exact shortage beside the entered line', async ({ page }, info) => {
  await cleanStart(page); await importBasket(page, stockBasket());
  await expect(page.getByTestId('offer-C')).toContainText('Not ranked');
  await editSupplier(page, 'C');
  const preview = page.getByTestId('preview:C:part');
  const available = lineField(page, 'C', 'part', 'available');
  const hint = preview.locator('.stock-check');
  await expect(available).toHaveValue('20');
  await expect(preview).toContainText('Buy 4 packs × 6 = 24 pcs');
  await expect(hint).toContainText('Available: 20 pcs. To buy: 24 pcs. Short by: 4 pcs.');
  for (const value of ['24', '20', '24']) {
    await available.fill(value); await expect(available).toBeFocused();
    await expect(hint).toHaveAttribute('data-stock', value === '24' ? 'sufficient' : 'short');
  }
  await available.fill('0'); await expect(hint).toContainText('Short by: 24 pcs.');
  await available.fill(''); await expect(hint).toHaveAttribute('data-stock', 'unchecked');
  for (const value of ['-1', '1.5', '1e2', ' ', '1000001']) {
    await available.fill(value); await expect(available).toBeFocused();
    await expect(hint).toHaveAttribute('data-stock', 'invalid');
    await expect(hint).not.toContainText('Short by:');
  }
  await available.fill('20');
  const price = lineField(page, 'C', 'part', 'price');
  await price.fill(''); await expect(hint).toHaveAttribute('data-stock', 'pending');
  await expect(preview).not.toContainText('Exact line cost');
  await expect(hint).not.toContainText('Short by:');
  await price.fill('92000');
  const moq = lineField(page, 'C', 'part', 'moq');
  await moq.fill('25'); await expect(hint).toContainText('To buy: 30 pcs. Short by: 10 pcs.');
  await available.fill('29'); await expect(hint).toContainText('Short by: 1 pcs.');
  await moq.fill('0'); await available.fill('20');
  await preview.scrollIntoViewIfNeeded(); await screenshot(page, info, 'pack-stock-input-check.png');
  await page.getByRole('button', { name: 'Comparison', exact: true }).click();
  await expect(page.getByTestId('offer-C')).toContainText('Not ranked');
});

test.describe('390px stock check', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('keyboard, RU/EN, unknown delivery and actual JSON/CSV restoration', async ({ page }, info) => {
    const value = stockBasket(); value.suppliers[2].shipping = '';
    await cleanStart(page); await importBasket(page, value); await editSupplier(page, 'C');
    const preview = page.getByTestId('preview:C:part'), hint = preview.locator('.stock-check');
    const available = lineField(page, 'C', 'part', 'available');
    expect(await available.getAttribute('aria-describedby')).toBe('preview:C:part');
    await available.focus(); await page.keyboard.press('ControlOrMeta+A'); await page.keyboard.type('23');
    await expect(available).toBeFocused(); await expect(hint).toContainText('Short by: 1 pcs.');
    await page.keyboard.press('Tab'); await expect(lineField(page, 'C', 'part', 'spec')).toBeFocused();
    await available.fill('24'); await expect(hint).toHaveAttribute('data-stock', 'sufficient');
    await page.getByRole('button', { name: 'Comparison', exact: true }).click();
    await expect(page.getByTestId('offer-C')).toContainText('Full total unknown');
    await expect(page.getByTestId('offer-C')).toContainText('Not ranked');
    await editSupplier(page, 'C'); await available.fill('20');
    await page.getByRole('button', { name: 'RU', exact: true }).click();
    await expect(hint).toContainText('Доступно: 20 шт. К покупке: 24 шт. Не хватает: 4 шт.');
    await expectNoOverflow(page); await preview.scrollIntoViewIfNeeded();
    await screenshot(page, info, 'mobile-stock-shortage-ru.png');
    await page.getByRole('button', { name: 'EN', exact: true }).click();
    await expect(hint).toContainText('Available: 20 pcs. To buy: 24 pcs. Short by: 4 pcs.');
    await expectNoOverflow(page); await preview.scrollIntoViewIfNeeded();
    await screenshot(page, info, 'mobile-stock-shortage-en.png');

    await files(page);
    const json = await downloadFile(page, info, 'Download JSON', 'quotelens-backup.json');
    expect(JSON.parse(json.text)).toEqual(value);
    const report = JSON.parse((await downloadFile(page, info, 'Calculation JSON', 'quotelens-calculation.json')).text);
    expect(report.calculation.offers[2]).toMatchObject({ eligible: false, shipping: null, total: null });
    const csv = await downloadFile(page, info, 'Download CSV template', 'quotelens-input.csv');
    const discarded = structuredClone(value);
    discarded.suppliers[2].lines.part.available = '24'; discarded.suppliers[2].shipping = '0';
    await page.locator('#file-input').setInputFiles({ name: 'cancelled-synthetic-stock.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(discarded)) });
    await expect(page.getByText('Ready to replace the basket', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Apply import', exact: true })).toHaveCount(0);
    await editSupplier(page, 'C'); await expect(available).toHaveValue('20'); await expect(hint).toContainText('Short by: 4 pcs.');
    await page.getByRole('button', { name: 'Comparison', exact: true }).click();
    await expect(page.getByTestId('offer-C')).toContainText('Full total unknown');
    await page.getByRole('button', { name: 'New basket', exact: true }).click();
    await files(page); await page.locator('#file-input').setInputFiles(json.path); await applyImport(page); await page.reload();
    await editSupplier(page, 'C'); await expect(available).toHaveValue('20'); await expect(hint).toContainText('Short by: 4 pcs.');
    await expect(lineField(page, 'C', 'part', 'price')).toHaveValue('92000');
    await files(page); await page.locator('#file-input').setInputFiles(csv.path); await applyImport(page);
    await expect(page.getByTestId('explained-delta')).toHaveCount(0);
    await editSupplier(page, 'C'); await expect(hint).toHaveAttribute('data-stock', 'short');
    await expect(lineField(page, 'C', 'part', 'confirmed')).not.toBeChecked();
    await files(page); await page.getByRole('button', { name: '↶ Restore basket before last replacement', exact: true }).click();
    await page.reload(); await editSupplier(page, 'C'); await expect(hint).toContainText('Short by: 4 pcs.');
    await expect(available).toHaveValue('20');
  });
});
