import { test, expect, basket, cleanStart, importBasket, editSupplier, files, applyImport,
  supplierField, lineField, downloadFile, screenshot, expectNoOverflow } from './helpers.mjs';

const panel = page => page.getByTestId('threshold-budget');
const comparison = page => page.getByRole('button', { name: 'Comparison', exact: true }).click();
function tiny() {
  return { version:1,title:'Synthetic threshold / Порог',currency:'RUB',lang:'en',demo:false,
    items:[{id:'part',name:'Part T',spec:'T, grade1',quantity:'1',unit:'pcs'}],
    suppliers:['north','budget'].map((id,index)=>({id,name:id,currency:'RUB',shipping:index?'':'0',fees:'0',discount:'0',minimum:'0',
      lead:'',terms:'',costsConfirmed:true,lines:{part:{price:index?'1':'1.0050',basis:'unit',pack:'1',moq:'0',available:'',unit:'pcs',spec:'T, grade1',confirmed:true}}})) };
}

test('conditional threshold92: real91.99/tie92/92.01/unknown transitions and rounded fee/discount formula', async ({ page }, info) => {
  await cleanStart(page); await importBasket(page);
  await expect(panel(page)).toHaveAttribute('data-threshold-kind','positive');
  await expect(panel(page).getByTestId('threshold-max')).toHaveText('91.99 RUB');
  await expect(panel(page).getByTestId('threshold-tie')).toHaveText('92.00 RUB');
  await expect(panel(page)).toContainText('North Supply, 360.00 RUB');
  await expect(page.getByTestId('offer-budget')).toContainText('Full total unknown');
  await expect(page.getByTestId('offer-budget')).toContainText('Not ranked');
  await expect(page.getByTestId('best-total')).toHaveText('360.00 RUB');
  for(const [shipping,total] of [['91.99','359.99 RUB'],['92','360.00 RUB'],['92.01','360.00 RUB'],['','360.00 RUB']]) {
    await editSupplier(page,'budget'); await supplierField(page,'budget','shipping').fill(shipping); await comparison(page);
    await expect(page.getByTestId('best-total')).toHaveText(total);
    if(shipping==='92') await expect(page.getByTestId('cost-explanation')).toContainText('Tie: North Supply, Budget Works');
    if(shipping==='92.01') await expect(page.getByTestId('total-budget')).toHaveText('360.01 RUB');
    await expect(panel(page)).toHaveCount(shipping===''?1:0);
  }
  await editSupplier(page,'north'); await supplierField(page,'north','fees').fill('1.23'); await supplierField(page,'north','discount').fill('10.01');
  await editSupplier(page,'budget'); await supplierField(page,'budget','fees').fill('4.56'); await supplierField(page,'budget','discount').fill('10.01');
  await comparison(page);
  await expect(panel(page).getByTestId('threshold-tie')).toHaveText('80.46 RUB');
  await expect(panel(page).getByTestId('threshold-max')).toHaveText('80.45 RUB');
  await expect(panel(page).getByTestId('threshold-formula')).toHaveText('T = 326.19 RUB − (268.00 RUB − 26.83 RUB + 4.56 RUB) = 80.46 RUB');
  await panel(page).scrollIntoViewIfNeeded(); await screenshot(page,info,'threshold-rounded-desktop-en.png');
});

test('one-cent, zero, negative, several unknowns, mismatches, no benchmark and beyond-cap states never invent a winner', async ({ page }, info) => {
  await cleanStart(page); await importBasket(page,tiny());
  await expect(panel(page).getByTestId('threshold-max')).toHaveText('0.00 RUB');
  await expect(panel(page).getByTestId('threshold-tie')).toHaveText('0.01 RUB');
  await expect(panel(page)).toContainText('the only complete quote');
  await expect(page.getByTestId('best-total')).toHaveText('—');
  await editSupplier(page,'budget'); await lineField(page,'budget','part','price').fill('1.0050'); await comparison(page);
  await expect(panel(page)).toHaveAttribute('data-threshold-kind','zero');
  await expect(panel(page)).toContainText('Free delivery would only tie');
  await editSupplier(page,'budget'); await lineField(page,'budget','part','price').fill('1.0150'); await comparison(page);
  await expect(panel(page)).toHaveAttribute('data-threshold-kind','already-higher');
  await expect(panel(page)).toContainText('0.01 RUB above the benchmark');
  await expect(panel(page).getByTestId('threshold-max')).toHaveCount(0);
  for(const [field,invalid,valid] of [['fees','','0'],['discount','','0'],['shipping','-1','']]) {
    await editSupplier(page,'budget'); await supplierField(page,'budget',field).fill(invalid); await comparison(page);
    await expect(panel(page)).toHaveAttribute('data-threshold-kind','unavailable');
    await expect(panel(page).getByTestId('threshold-formula')).toHaveCount(0);
    await editSupplier(page,'budget'); await supplierField(page,'budget',field).fill(valid);
  }
  await supplierField(page,'budget','currency').selectOption('USD'); await comparison(page);
  await expect(panel(page)).toHaveAttribute('data-threshold-kind','unavailable');
  await editSupplier(page,'budget'); await supplierField(page,'budget','currency').selectOption('RUB');
  await lineField(page,'budget','part','unit').selectOption('pair'); await comparison(page);
  await expect(panel(page)).toHaveAttribute('data-threshold-kind','unavailable');
  await editSupplier(page,'budget'); await lineField(page,'budget','part','unit').selectOption('pcs');
  await expect(lineField(page,'budget','part','confirmed')).not.toBeChecked();
  await comparison(page); await expect(panel(page)).toHaveAttribute('data-threshold-kind','unavailable');
  await editSupplier(page,'budget'); await lineField(page,'budget','part','confirmed').check();
  await editSupplier(page,'north'); await supplierField(page,'north','shipping').fill(''); await comparison(page);
  await expect(panel(page)).toContainText('no complete comparable quote');
  await expect(page.getByTestId('threshold-north')).toContainText('no complete comparable quote');
  const cap=tiny(); cap.items[0].quantity='2'; cap.suppliers[0].lines.part.price='100000000'; cap.suppliers[1].lines.part.price='0';
  await importBasket(page,cap); await page.setViewportSize({width:390,height:844});
  await expect(panel(page)).toHaveAttribute('data-threshold-kind','beyond-limit');
  await expect(panel(page)).toContainText('200,000,000.00 RUB is beyond');
  await expectNoOverflow(page); await panel(page).scrollIntoViewIfNeeded(); await screenshot(page,info,'threshold-beyond-cap-mobile.png');
});

test.describe('390px conditional scenario',()=>{
  test.use({viewport:{width:390,height:844}});
  test('RU/EN, unconfirmed costs, actual exports/reload/cancel/CSV undo and native keyboard keep unknown data',async({page},info)=>{
    await cleanStart(page); const value=structuredClone(basket); value.suppliers[2].costsConfirmed=false;
    await importBasket(page,value);
    await expect(panel(page).getByTestId('threshold-unconfirmed')).toBeVisible();
    await expect(page.getByTestId('offer-budget')).toContainText('Not ranked');
    await page.getByRole('button',{name:'RU',exact:true}).click();
    await expect(panel(page).getByTestId('threshold-max')).toHaveText('91,99 RUB');
    await expect(panel(page)).toContainText('Полнота остальных расходов не подтверждена');
    await expectNoOverflow(page); await panel(page).scrollIntoViewIfNeeded(); await screenshot(page,info,'threshold-mobile-ru.png');
    await page.getByRole('button',{name:'EN',exact:true}).click();
    await expectNoOverflow(page); await panel(page).scrollIntoViewIfNeeded(); await screenshot(page,info,'threshold-mobile-en.png');
    const edit=page.getByTestId('offer-budget').getByRole('button',{name:'Edit quote',exact:true});
    await edit.focus(); await page.keyboard.press('Enter');
    await expect(supplierField(page,'budget','name')).toBeFocused();
    await supplierField(page,'budget','shipping').focus(); await page.keyboard.press('Tab');
    await expect(supplierField(page,'budget','fees')).toBeFocused();
    await supplierField(page,'budget','shipping').fill('0'); await comparison(page);
    await expect(panel(page)).toHaveCount(0); await expect(page.getByTestId('offer-budget')).toContainText('Not ranked');
    await expect(page.getByTestId('best-total')).toHaveText('360.00 RUB');
    await editSupplier(page,'budget'); await supplierField(page,'budget','shipping').fill('');
    await files(page);
    const backup=await downloadFile(page,info,'Download JSON','quotelens-backup.json'); expect(JSON.parse(backup.text)).toEqual(value);
    const calculation=JSON.parse((await downloadFile(page,info,'Calculation JSON','quotelens-calculation.json')).text);
    expect(calculation.input).toEqual(value); expect(calculation.calculation.offers[2]).toMatchObject({shipping:null,total:null,eligible:false,delta:null});
    const csv=await downloadFile(page,info,'Download CSV template','quotelens-input.csv');
    const discarded=structuredClone(value); discarded.suppliers[2].shipping='92';
    await page.locator('#file-input').setInputFiles({name:'cancelled-threshold.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(discarded))});
    await expect(page.getByText('Ready to replace the basket',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Cancel',exact:true}).click(); await comparison(page);
    await expect(panel(page).getByTestId('threshold-tie')).toHaveText('92.00 RUB');
    await page.getByRole('button',{name:'New basket',exact:true}).click(); await files(page);
    await page.locator('#file-input').setInputFiles(backup.path); await applyImport(page); await page.reload();
    await expect(panel(page).getByTestId('threshold-tie')).toHaveText('92.00 RUB');
    await expect(panel(page).getByTestId('threshold-unconfirmed')).toBeVisible();
    await files(page); await page.locator('#file-input').setInputFiles(csv.path); await applyImport(page);
    await expect(panel(page)).toHaveAttribute('data-threshold-kind','unavailable');
    await files(page); await page.getByRole('button',{name:'↶ Restore basket before last replacement',exact:true}).click(); await page.reload();
    await expect(panel(page).getByTestId('threshold-tie')).toHaveText('92.00 RUB');
    await expect(page.getByTestId('offer-budget')).toContainText('Full total unknown');
  });
});
